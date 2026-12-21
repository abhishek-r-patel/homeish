-- Protect one ordinary visitor, delivery or completed staff row from cleanup.

CREATE TABLE public.preservation_holds (
  id uuid PRIMARY KEY DEFAULT extensions.gen_random_uuid(),
  society_id uuid NOT NULL REFERENCES public.societies (id) ON DELETE RESTRICT,
  source_kind text NOT NULL
    CHECK (source_kind IN ('visitor_entry', 'delivery_entry', 'staff_attendance')),
  source_id uuid NOT NULL,
  reason text NOT NULL
    CHECK (reason = btrim(reason) AND char_length(reason) BETWEEN 3 AND 1000),
  starts_on date NOT NULL,
  ends_on date NOT NULL CHECK (ends_on >= starts_on),
  extension_count integer NOT NULL DEFAULT 0 CHECK (extension_count BETWEEN 0 AND 1),
  status text NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'released', 'expired')),
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  client_request_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  created_by uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_by uuid REFERENCES public.profiles (id) ON DELETE RESTRICT,
  released_at timestamptz,
  released_by uuid REFERENCES public.profiles (id) ON DELETE RESTRICT,
  CONSTRAINT preservation_holds_state_check CHECK (
    (status = 'active' AND released_at IS NULL AND released_by IS NULL)
    OR (status IN ('released', 'expired') AND released_at IS NOT NULL AND released_by IS NOT NULL)
  ),
  UNIQUE (society_id, id),
  UNIQUE (society_id, created_by, client_request_id)
);
CREATE INDEX preservation_holds_source_idx
  ON public.preservation_holds (
    society_id, source_kind, source_id, status, ends_on
  );
CREATE INDEX preservation_holds_created_by_idx
  ON public.preservation_holds (created_by);
CREATE INDEX preservation_holds_updated_by_idx
  ON public.preservation_holds (updated_by);
CREATE INDEX preservation_holds_released_by_idx
  ON public.preservation_holds (released_by);

CREATE TABLE public.preservation_events (
  id uuid PRIMARY KEY DEFAULT extensions.gen_random_uuid(),
  society_id uuid NOT NULL,
  hold_id uuid NOT NULL,
  action text NOT NULL CHECK (action IN ('created', 'extended', 'released', 'expired')),
  previous_end_date date,
  next_end_date date,
  actor_id uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  request_id text NOT NULL CHECK (char_length(request_id) BETWEEN 1 AND 128),
  CONSTRAINT preservation_events_hold_fkey
    FOREIGN KEY (society_id, hold_id)
    REFERENCES public.preservation_holds (society_id, id) ON DELETE RESTRICT,
  UNIQUE (society_id, id),
  UNIQUE (society_id, actor_id, request_id)
);
CREATE INDEX preservation_events_hold_idx
  ON public.preservation_events (society_id, hold_id, created_at);
CREATE INDEX preservation_events_actor_idx ON public.preservation_events (actor_id);

ALTER TABLE public.preservation_holds ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.preservation_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.preservation_holds, public.preservation_events
  FROM PUBLIC, anon, authenticated, service_role;
CREATE POLICY preservation_holds_no_direct_access
  ON public.preservation_holds FOR ALL TO authenticated USING (false) WITH CHECK (false);
CREATE POLICY preservation_events_no_direct_access
  ON public.preservation_events FOR ALL TO authenticated USING (false) WITH CHECK (false);
CREATE TRIGGER preservation_holds_set_updated_at
  BEFORE UPDATE ON public.preservation_holds
  FOR EACH ROW EXECUTE FUNCTION private.set_updated_at_and_actor();
CREATE TRIGGER preservation_holds_no_delete
  BEFORE DELETE ON public.preservation_holds
  FOR EACH ROW EXECUTE FUNCTION private.reject_append_only_mutation();
CREATE TRIGGER preservation_events_no_change
  BEFORE UPDATE OR DELETE ON public.preservation_events
  FOR EACH ROW EXECUTE FUNCTION private.reject_append_only_mutation();

CREATE FUNCTION private.preservation_today(p_society_id uuid)
RETURNS date LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT (clock_timestamp() AT TIME ZONE society.timezone)::date
  FROM public.societies AS society
  WHERE society.id = p_society_id
$$;
REVOKE ALL ON FUNCTION private.preservation_today(uuid)
  FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION private.require_active_society_admin(p_society_id uuid)
RETURNS void LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF auth.uid() IS NULL
    OR NOT private.has_role(p_society_id, ARRAY['admin']::text[])
    OR NOT private.society_writable(p_society_id)
  THEN
    RAISE EXCEPTION 'Active society admin access is required.'
      USING ERRCODE = '42501';
  END IF;
END;
$$;
REVOKE ALL ON FUNCTION private.require_active_society_admin(uuid)
  FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION private.preservation_source_valid(
  p_society_id uuid,
  p_source_kind text,
  p_source_id uuid
) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT CASE p_source_kind
    WHEN 'visitor_entry' THEN EXISTS (
      SELECT 1 FROM public.visitor_entries
      WHERE society_id = p_society_id AND id = p_source_id
    )
    WHEN 'delivery_entry' THEN EXISTS (
      SELECT 1 FROM public.delivery_entries
      WHERE society_id = p_society_id AND id = p_source_id
    )
    WHEN 'staff_attendance' THEN EXISTS (
      SELECT 1 FROM public.staff_attendance
      WHERE society_id = p_society_id AND id = p_source_id
        AND checked_out_at IS NOT NULL
    )
    ELSE false
  END
$$;
REVOKE ALL ON FUNCTION private.preservation_source_valid(uuid, text, uuid)
  FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION private.preservation_active(
  p_society_id uuid,
  p_source_kind text,
  p_source_id uuid,
  p_on date
) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.preservation_holds
    WHERE society_id = p_society_id
      AND source_kind = p_source_kind
      AND source_id = p_source_id
      AND status = 'active'
      AND starts_on <= p_on
      AND ends_on >= p_on
  )
$$;
REVOKE ALL ON FUNCTION private.preservation_active(uuid, text, uuid, date)
  FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION public.preservation_hold_create(
  p_society_id uuid,
  p_source_kind text,
  p_source_id uuid,
  p_reason text,
  p_ends_on date,
  p_client_request_id uuid,
  p_request_id text
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  today date;
  result_id uuid;
BEGIN
  PERFORM private.require_active_society_admin(p_society_id);
  today := private.preservation_today(p_society_id);
  IF NOT private.preservation_source_valid(p_society_id, p_source_kind, p_source_id)
    OR p_ends_on IS NULL OR p_ends_on < today OR p_ends_on > today + 90
    OR EXISTS (
      SELECT 1 FROM public.preservation_holds
      WHERE society_id = p_society_id
        AND source_kind = p_source_kind
        AND source_id = p_source_id
        AND status = 'active'
        AND ends_on >= today
    )
  THEN
    RAISE EXCEPTION 'Choose one eligible record and an end date within 90 days.'
      USING ERRCODE = '22023';
  END IF;
  INSERT INTO public.preservation_holds (
    society_id, source_kind, source_id, reason, starts_on, ends_on,
    client_request_id, created_by, updated_by
  ) VALUES (
    p_society_id, p_source_kind, p_source_id, btrim(p_reason),
    today, p_ends_on, p_client_request_id, auth.uid(), auth.uid()
  )
  ON CONFLICT (society_id, created_by, client_request_id) DO NOTHING
  RETURNING id INTO result_id;
  IF result_id IS NULL THEN
    SELECT id INTO result_id
    FROM public.preservation_holds
    WHERE society_id = p_society_id
      AND created_by = auth.uid()
      AND client_request_id = p_client_request_id;
    RETURN result_id;
  END IF;
  INSERT INTO public.preservation_events (
    society_id, hold_id, action, next_end_date, actor_id, request_id
  ) VALUES (
    p_society_id, result_id, 'created', p_ends_on, auth.uid(), p_request_id
  );
  INSERT INTO public.audit_logs (
    society_id, actor_id, actor_role, action, entity_type, entity_id,
    "after", request_id
  ) VALUES (
    p_society_id, auth.uid(), 'admin', 'privacy.preservation_hold.create',
    'preservation_hold', result_id::text,
    jsonb_build_object(
      'source_kind', p_source_kind,
      'source_id', p_source_id,
      'ends_on', p_ends_on
    ),
    p_request_id
  );
  RETURN result_id;
END;
$$;
REVOKE ALL ON FUNCTION public.preservation_hold_create(
  uuid, text, uuid, text, date, uuid, text
) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.preservation_hold_create(
  uuid, text, uuid, text, date, uuid, text
) TO authenticated;

CREATE FUNCTION public.preservation_hold_extend(
  p_society_id uuid,
  p_hold_id uuid,
  p_new_end_date date,
  p_reason text,
  p_expected_version integer,
  p_request_id text
) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  hold public.preservation_holds;
BEGIN
  PERFORM private.require_active_society_admin(p_society_id);
  SELECT * INTO hold
  FROM public.preservation_holds
  WHERE society_id = p_society_id AND id = p_hold_id AND status = 'active'
  FOR UPDATE;
  IF NOT FOUND OR hold.version IS DISTINCT FROM p_expected_version
    OR hold.extension_count >= 1
    OR p_new_end_date <= hold.ends_on
    OR p_new_end_date > hold.starts_on + 180
  THEN
    RAISE EXCEPTION 'Only one extension and at most 180 cumulative days are allowed.'
      USING ERRCODE = '22023';
  END IF;
  UPDATE public.preservation_holds
  SET
    ends_on = p_new_end_date,
    extension_count = 1,
    version = version + 1,
    updated_at = clock_timestamp(),
    updated_by = auth.uid()
  WHERE society_id = p_society_id AND id = p_hold_id;
  INSERT INTO public.preservation_events (
    society_id, hold_id, action, previous_end_date, next_end_date, actor_id, request_id
  ) VALUES (
    p_society_id, p_hold_id, 'extended', hold.ends_on, p_new_end_date,
    auth.uid(), p_request_id
  );
  INSERT INTO public.audit_logs (
    society_id, actor_id, actor_role, action, entity_type, entity_id,
    "after", request_id
  ) VALUES (
    p_society_id, auth.uid(), 'admin', 'privacy.preservation_hold.extend',
    'preservation_hold', p_hold_id::text,
    jsonb_build_object('reason', btrim(p_reason), 'ends_on', p_new_end_date),
    p_request_id
  );
END;
$$;
REVOKE ALL ON FUNCTION public.preservation_hold_extend(
  uuid, uuid, date, text, integer, text
) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.preservation_hold_extend(
  uuid, uuid, date, text, integer, text
) TO authenticated;

CREATE FUNCTION public.preservation_holds_get(
  p_society_id uuid
) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM private.require_active_society_admin(p_society_id);
  RETURN COALESCE((
    SELECT jsonb_agg(
      jsonb_build_object(
        'id', hold.id,
        'source_kind', hold.source_kind,
        'source_id', hold.source_id,
        'reason', hold.reason,
        'starts_on', hold.starts_on,
        'ends_on', hold.ends_on,
        'extension_count', hold.extension_count,
        'status', hold.status,
        'version', hold.version
      ) ORDER BY hold.ends_on, hold.id
    )
    FROM public.preservation_holds AS hold
    WHERE hold.society_id = p_society_id
  ), '[]'::jsonb);
END;
$$;
REVOKE ALL ON FUNCTION public.preservation_holds_get(uuid)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.preservation_holds_get(uuid) TO authenticated;

CREATE FUNCTION public.preservation_active_files_get(
  p_today date
) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT COALESCE(jsonb_agg(
    jsonb_build_object(
      'bucket', CASE hold.source_kind
        WHEN 'visitor_entry' THEN 'visitor-photos'
        WHEN 'delivery_entry' THEN 'delivery-photos'
        ELSE NULL
      END,
      'path', CASE hold.source_kind
        WHEN 'visitor_entry' THEN visitor.photo_path
        WHEN 'delivery_entry' THEN delivery.photo_path
        ELSE NULL
      END
    )
  ), '[]'::jsonb)
  FROM public.preservation_holds AS hold
  LEFT JOIN public.visitor_entries AS visitor
    ON hold.source_kind = 'visitor_entry'
    AND visitor.society_id = hold.society_id AND visitor.id = hold.source_id
  LEFT JOIN public.delivery_entries AS delivery
    ON hold.source_kind = 'delivery_entry'
    AND delivery.society_id = hold.society_id AND delivery.id = hold.source_id
  WHERE hold.status = 'active'
    AND hold.starts_on <= p_today
    AND hold.ends_on >= p_today
    AND (
      (hold.source_kind = 'visitor_entry' AND visitor.photo_path IS NOT NULL)
      OR (hold.source_kind = 'delivery_entry' AND delivery.photo_path IS NOT NULL)
    )
$$;
REVOKE ALL ON FUNCTION public.preservation_active_files_get(date)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.preservation_active_files_get(date)
  TO service_role;

CREATE OR REPLACE FUNCTION public.staff_retention_run(
  p_today date,
  p_request_trace text
)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  retention_day timestamptz;
  attendance_count integer := 0;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'Service role required.' USING ERRCODE = '42501';
  END IF;
  IF p_today IS NULL OR p_request_trace IS NULL
    OR char_length(p_request_trace) NOT BETWEEN 1 AND 128
  THEN
    RAISE EXCEPTION 'Invalid staff retention arguments.' USING ERRCODE = '22023';
  END IF;
  retention_day := p_today::timestamp AT TIME ZONE 'Asia/Kolkata';
  DELETE FROM public.staff_attendance AS attendance
  WHERE attendance.checked_out_at IS NOT NULL
    AND attendance.checked_in_at < retention_day - interval '1 year'
    AND NOT private.preservation_active(
      attendance.society_id, 'staff_attendance', attendance.id, p_today
    );
  GET DIAGNOSTICS attendance_count = ROW_COUNT;
  IF attendance_count > 0 THEN
    INSERT INTO public.audit_logs (
      actor_role, action, entity_type, entity_id, "after", request_id
    ) VALUES (
      'service_role', 'staff.retention', 'retention_run', p_today::text,
      jsonb_build_object('staffAttendanceDeleted', attendance_count),
      p_request_trace
    );
  END IF;
  RETURN jsonb_build_object('staffAttendanceDeleted', attendance_count);
END;
$$;
REVOKE ALL ON FUNCTION public.staff_retention_run(date, text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.staff_retention_run(date, text)
  TO service_role;
