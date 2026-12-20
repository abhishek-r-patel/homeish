-- Add unreserved P82 requests and one-shot availability notifications without priority.

CREATE TABLE public.amenity_requests (
  id uuid PRIMARY KEY DEFAULT extensions.gen_random_uuid(),
  society_id uuid NOT NULL,
  amenity_id uuid NOT NULL,
  slot_id uuid NOT NULL,
  unit_id uuid NOT NULL,
  requested_by uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  local_date date NOT NULL,
  guest_count integer NOT NULL CHECK (guest_count BETWEEN 1 AND 10000),
  rules_accepted boolean NOT NULL CHECK (rules_accepted),
  status text NOT NULL
    CHECK (status IN ('pending', 'approved', 'rejected', 'cancelled'))
    DEFAULT 'pending',
  decision_reason text
    CHECK (
      decision_reason IS NULL
      OR (
        decision_reason = btrim(decision_reason)
        AND char_length(decision_reason) BETWEEN 1 AND 500
      )
    ),
  decided_at timestamptz,
  decided_by uuid REFERENCES public.profiles (id) ON DELETE RESTRICT,
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  client_request_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_by uuid REFERENCES public.profiles (id) ON DELETE RESTRICT,
  CONSTRAINT amenity_requests_slot_fkey
    FOREIGN KEY (society_id, amenity_id, slot_id)
    REFERENCES public.amenity_slots (society_id, amenity_id, id) ON DELETE RESTRICT,
  CONSTRAINT amenity_requests_unit_fkey
    FOREIGN KEY (society_id, unit_id)
    REFERENCES public.units (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT amenity_requests_decision_check
    CHECK (
      (status = 'pending'
        AND decision_reason IS NULL
        AND decided_at IS NULL
        AND decided_by IS NULL)
      OR (
        status <> 'pending'
        AND decided_at IS NOT NULL
        AND decided_by IS NOT NULL
      )
    ),
  UNIQUE (society_id, id),
  UNIQUE (society_id, requested_by, client_request_id)
);

CREATE INDEX amenity_requests_pending_idx
  ON public.amenity_requests (
    society_id,
    amenity_id,
    slot_id,
    local_date,
    status
  );

CREATE TABLE public.amenity_watches (
  id uuid PRIMARY KEY DEFAULT extensions.gen_random_uuid(),
  society_id uuid NOT NULL,
  unit_id uuid NOT NULL,
  watched_by uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  amenity_id uuid NOT NULL,
  slot_id uuid,
  local_date date NOT NULL,
  any_time boolean NOT NULL DEFAULT false,
  source_request_id uuid,
  active boolean NOT NULL DEFAULT true,
  notified_at timestamptz,
  client_request_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  ended_at timestamptz,
  CONSTRAINT amenity_watches_unit_fkey
    FOREIGN KEY (society_id, unit_id)
    REFERENCES public.units (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT amenity_watches_amenity_fkey
    FOREIGN KEY (society_id, amenity_id)
    REFERENCES public.amenities (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT amenity_watches_slot_fkey
    FOREIGN KEY (society_id, amenity_id, slot_id)
    REFERENCES public.amenity_slots (society_id, amenity_id, id) ON DELETE RESTRICT,
  CONSTRAINT amenity_watches_request_fkey
    FOREIGN KEY (society_id, source_request_id)
    REFERENCES public.amenity_requests (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT amenity_watches_scope_check
    CHECK (
      (any_time = true AND slot_id IS NULL)
      OR (any_time = false AND slot_id IS NOT NULL)
    ),
  CONSTRAINT amenity_watches_closed_check
    CHECK (
      (active = true AND ended_at IS NULL)
      OR (active = false AND ended_at IS NOT NULL)
    ),
  UNIQUE (society_id, watched_by, client_request_id),
  UNIQUE (society_id, id)
);

CREATE UNIQUE INDEX amenity_watches_active_scope_idx
  ON public.amenity_watches (
    society_id,
    watched_by,
    amenity_id,
    coalesce(slot_id, '00000000-0000-0000-0000-000000000000'::uuid),
    local_date,
    any_time
  )
  WHERE active;
CREATE INDEX amenity_watches_matching_idx
  ON public.amenity_watches (society_id, amenity_id, local_date, active);

ALTER TABLE public.amenity_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.amenity_watches ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.amenity_requests, public.amenity_watches
  FROM PUBLIC, anon, authenticated, service_role;
CREATE POLICY amenity_requests_no_direct_access
  ON public.amenity_requests FOR ALL TO authenticated
  USING (false) WITH CHECK (false);
CREATE POLICY amenity_watches_no_direct_access
  ON public.amenity_watches FOR ALL TO authenticated
  USING (false) WITH CHECK (false);

CREATE TRIGGER amenity_requests_set_updated_at
  BEFORE UPDATE ON public.amenity_requests
  FOR EACH ROW EXECUTE FUNCTION private.set_updated_at_and_actor();
CREATE TRIGGER amenity_requests_no_delete
  BEFORE DELETE ON public.amenity_requests
  FOR EACH ROW EXECUTE FUNCTION private.reject_append_only_mutation();

CREATE FUNCTION public.amenity_request_create(
  p_society_id uuid,
  p_amenity_id uuid,
  p_slot_id uuid,
  p_date date,
  p_unit_id uuid,
  p_guest_count integer,
  p_rules_accepted boolean,
  p_client_request_id uuid,
  p_request_id text
) RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  amenity public.amenities%ROWTYPE;
  slot public.amenity_slots%ROWTYPE;
  existing public.amenity_requests%ROWTYPE;
  request_id uuid;
BEGIN
  PERFORM private.amenity_authorize(p_society_id, false, true);
  IF NOT private.has_role(p_society_id, ARRAY['resident', 'admin']::text[])
    OR NOT private.occupies_unit(p_unit_id)
  THEN
    RAISE EXCEPTION 'Active unit occupancy is required.' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO existing
  FROM public.amenity_requests
  WHERE society_id = p_society_id
    AND requested_by = auth.uid()
    AND client_request_id = p_client_request_id;
  IF FOUND THEN
    RETURN existing.id;
  END IF;
  SELECT * INTO amenity
  FROM public.amenities
  WHERE society_id = p_society_id AND id = p_amenity_id AND active;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Amenity not found.' USING ERRCODE = 'P0002';
  END IF;
  SELECT * INTO slot
  FROM public.amenity_slots
  WHERE society_id = p_society_id
    AND amenity_id = p_amenity_id
    AND id = p_slot_id
    AND active;
  IF NOT FOUND
    OR extract(dow FROM p_date)::smallint <> slot.weekday
    OR p_guest_count NOT BETWEEN 1 AND amenity.capacity
    OR NOT p_rules_accepted
  THEN
    RAISE EXCEPTION 'Check the selected slot, guests and rules.'
      USING ERRCODE = '23514';
  END IF;
  INSERT INTO public.amenity_requests (
    society_id, amenity_id, slot_id, unit_id, requested_by,
    local_date, guest_count, rules_accepted, client_request_id, updated_by
  ) VALUES (
    p_society_id, p_amenity_id, p_slot_id, p_unit_id, auth.uid(),
    p_date, p_guest_count, p_rules_accepted, p_client_request_id, auth.uid()
  )
  RETURNING id INTO request_id;
  INSERT INTO public.audit_logs (
    society_id, actor_id, actor_role, action, entity_type, entity_id,
    "after", request_id
  ) VALUES (
    p_society_id, auth.uid(),
    CASE WHEN private.has_role(p_society_id, ARRAY['admin']::text[])
      THEN 'admin' ELSE 'resident' END,
    'amenity.request.create', 'amenity_request', request_id::text,
    jsonb_build_object(
      'amenity_id', p_amenity_id,
      'slot_id', p_slot_id,
      'local_date', p_date,
      'unit_id', p_unit_id
    ),
    p_request_id
  );
  PERFORM private.create_notification(
    p_society_id,
    membership.user_id,
    'amenity_request',
    'Amenity request waiting for review',
    'Review the unreserved request and confirm only currently available dates.',
    'amenity_admin',
    request_id,
    p_request_id
  )
  FROM public.memberships AS membership
  WHERE membership.society_id = p_society_id
    AND membership.status = 'active'
    AND membership.roles @> ARRAY['admin']::text[]
  GROUP BY membership.user_id;
  RETURN request_id;
END;
$$;

CREATE FUNCTION public.amenity_request_decide(
  p_society_id uuid,
  p_request_id uuid,
  p_decision text,
  p_reason text,
  p_expected_version integer,
  p_client_request_id uuid,
  p_trace_id text
) RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  request public.amenity_requests%ROWTYPE;
  clean_reason text;
BEGIN
  PERFORM private.amenity_authorize(p_society_id, true, true);
  IF p_decision NOT IN ('approved', 'rejected', 'cancelled') THEN
    RAISE EXCEPTION 'Choose a valid request decision.' USING ERRCODE = '22023';
  END IF;
  clean_reason := private.core_toolkit_clean_text(
    p_reason, 500, 'the decision reason', p_decision = 'rejected'
  );
  SELECT * INTO request
  FROM public.amenity_requests
  WHERE society_id = p_society_id AND id = p_request_id
  FOR UPDATE;
  IF NOT FOUND OR request.status <> 'pending'
    OR p_expected_version IS NULL
    OR request.version <> p_expected_version
  THEN
    RAISE EXCEPTION 'The request changed. Refresh before deciding.'
      USING ERRCODE = '40001';
  END IF;
  UPDATE public.amenity_requests
  SET
    status = p_decision,
    decision_reason = clean_reason,
    decided_at = clock_timestamp(),
    decided_by = auth.uid(),
    version = version + 1,
    updated_by = auth.uid()
  WHERE society_id = p_society_id AND id = request.id;
  PERFORM private.create_notification(
    p_society_id,
    request.requested_by,
    'amenity_request',
    CASE WHEN p_decision = 'approved'
      THEN 'Amenity request approved'
      WHEN p_decision = 'rejected'
        THEN 'Amenity request not available'
      ELSE 'Amenity request cancelled'
    END,
    CASE WHEN p_decision = 'approved'
      THEN 'Approval is not a reservation. Recheck and book the date now.'
      ELSE coalesce(clean_reason, 'The request is closed.')
    END,
    'amenity_request',
    request.id,
    p_trace_id
  );
  PERFORM private.core_toolkit_audit(
    p_society_id,
    'amenity_request_decide',
    'amenity_request',
    request.id::text,
    NULL,
    jsonb_build_object('decision', p_decision, 'reason', clean_reason),
    p_trace_id
  );
  RETURN request.id;
END;
$$;

CREATE FUNCTION public.amenity_watch_save(
  p_society_id uuid,
  p_amenity_id uuid,
  p_slot_id uuid,
  p_date date,
  p_unit_id uuid,
  p_any_time boolean,
  p_source_request_id uuid,
  p_client_request_id uuid
) RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  watch_id uuid;
BEGIN
  PERFORM private.amenity_authorize(p_society_id, false, true);
  IF NOT private.has_role(p_society_id, ARRAY['admin', 'resident']::text[])
    OR NOT private.occupies_unit(p_unit_id)
  THEN
    RAISE EXCEPTION 'Active unit occupancy is required.' USING ERRCODE = '42501';
  END IF;
  IF (p_any_time = true) <> (p_slot_id IS NULL) THEN
    RAISE EXCEPTION 'Choose one slot or any time on this date.'
      USING ERRCODE = '22023';
  END IF;
  IF p_date < private.housekeeping_local_date(p_society_id) THEN
    RAISE EXCEPTION 'Choose today or a future date.' USING ERRCODE = '22023';
  END IF;
  INSERT INTO public.amenity_watches (
    society_id, unit_id, watched_by, amenity_id, slot_id, local_date,
    any_time, source_request_id, client_request_id
  ) VALUES (
    p_society_id, p_unit_id, auth.uid(), p_amenity_id, p_slot_id, p_date,
    p_any_time, p_source_request_id, p_client_request_id
  )
  ON CONFLICT (
    society_id, watched_by, amenity_id,
    coalesce(slot_id, '00000000-0000-0000-0000-000000000000'::uuid),
    local_date, any_time
  ) WHERE active
  DO UPDATE SET ended_at = null
  RETURNING id INTO watch_id;
  RETURN watch_id;
END;
$$;

CREATE FUNCTION public.amenity_watch_stop(
  p_society_id uuid,
  p_watch_id uuid,
  p_request_id text
) RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  watch public.amenity_watches%ROWTYPE;
BEGIN
  PERFORM private.amenity_authorize(p_society_id, false, true);
  SELECT * INTO watch
  FROM public.amenity_watches
  WHERE society_id = p_society_id AND id = p_watch_id
  FOR UPDATE;
  IF NOT FOUND OR watch.watched_by <> auth.uid() THEN
    RAISE EXCEPTION 'Availability watch not found.' USING ERRCODE = 'P0002';
  END IF;
  UPDATE public.amenity_watches
  SET active = false, ended_at = clock_timestamp()
  WHERE society_id = p_society_id AND id = watch.id;
  RETURN watch.id;
END;
$$;

CREATE FUNCTION public.amenity_availability_alerts_run(
  p_society_id uuid,
  p_amenity_id uuid,
  p_slot_id uuid,
  p_date date,
  p_request_id text
) RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  watch public.amenity_watches%ROWTYPE;
  slot public.amenity_slots%ROWTYPE;
  zone text;
  start_at timestamptz;
  end_at timestamptz;
  conflict jsonb;
  sent integer := 0;
BEGIN
  PERFORM private.amenity_authorize(p_society_id, false, false);
  SELECT timezone INTO zone FROM public.societies WHERE id = p_society_id;
  SELECT * INTO slot
  FROM public.amenity_slots
  WHERE society_id = p_society_id
    AND amenity_id = p_amenity_id
    AND id = p_slot_id
    AND active;
  IF NOT FOUND THEN RETURN 0; END IF;
  start_at := (p_date + slot.starts_local) AT TIME ZONE zone;
  end_at := (p_date + slot.ends_local) AT TIME ZONE zone;
  FOR watch IN
    SELECT *
    FROM public.amenity_watches
    WHERE society_id = p_society_id
      AND amenity_id = p_amenity_id
      AND local_date = p_date
      AND active
      AND (any_time OR slot_id = p_slot_id)
    FOR UPDATE SKIP LOCKED
  LOOP
    conflict := private.amenity_reservation_conflict(
      p_society_id,
      p_amenity_id,
      start_at,
      end_at,
      1,
      NULL
    );
    IF conflict IS NULL THEN
      UPDATE public.amenity_watches
      SET active = false, ended_at = clock_timestamp(), notified_at = clock_timestamp()
      WHERE society_id = p_society_id AND id = watch.id;
      PERFORM private.create_notification(
        p_society_id,
        watch.watched_by,
        'amenity_available',
        'Facility availability opened',
        'The selected facility has matching availability. It is open to everyone; nothing was booked.',
        'amenity_booking',
        watch.amenity_id,
        p_request_id
      );
      sent := sent + 1;
    END IF;
  END LOOP;
  RETURN sent;
END;
$$;

CREATE FUNCTION private.amenity_availability_after_cancel()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  zone text;
BEGIN
  IF NEW.status <> 'cancelled' THEN
    RETURN NEW;
  END IF;
  SELECT timezone INTO zone
  FROM public.societies
  WHERE id = NEW.society_id;
  PERFORM public.amenity_availability_alerts_run(
    NEW.society_id,
    NEW.amenity_id,
    NEW.slot_id,
    (NEW.starts_at AT TIME ZONE zone)::date,
    'amenity-cancel-' || NEW.id::text
  );
  RETURN NEW;
END;
$$;

CREATE TRIGGER zz_amenity_availability_after_cancel
  AFTER UPDATE OF status ON public.amenity_bookings
  FOR EACH ROW
  WHEN (OLD.status IS DISTINCT FROM NEW.status)
  EXECUTE FUNCTION private.amenity_availability_after_cancel();

CREATE FUNCTION public.amenity_requests_get(p_society_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  PERFORM private.amenity_authorize(p_society_id, false, false);
  RETURN COALESCE((
    SELECT jsonb_agg(
      jsonb_build_object(
        'id', request.id,
        'amenity_id', request.amenity_id,
        'amenity_name', amenity.name,
        'slot_id', request.slot_id,
        'unit_id', request.unit_id,
        'local_date', request.local_date,
        'guest_count', request.guest_count,
        'status', request.status,
        'decision_reason', request.decision_reason,
        'version', request.version,
        'created_at', request.created_at
      ) ORDER BY request.created_at DESC, request.id
    )
    FROM public.amenity_requests AS request
    JOIN public.amenities AS amenity
      ON amenity.society_id = request.society_id
      AND amenity.id = request.amenity_id
    WHERE request.society_id = p_society_id
      AND (
        private.has_role(p_society_id, ARRAY['admin']::text[])
        OR request.requested_by = auth.uid()
      )
  ), '[]'::jsonb);
END;
$$;

CREATE FUNCTION public.amenity_watches_get(p_society_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  PERFORM private.amenity_authorize(p_society_id, false, false);
  RETURN COALESCE((
    SELECT jsonb_agg(
      jsonb_build_object(
        'id', watch.id,
        'amenity_id', watch.amenity_id,
        'amenity_name', amenity.name,
        'slot_id', watch.slot_id,
        'local_date', watch.local_date,
        'any_time', watch.any_time,
        'active', watch.active,
        'notified_at', watch.notified_at,
        'created_at', watch.created_at
      ) ORDER BY watch.created_at DESC, watch.id
    )
    FROM public.amenity_watches AS watch
    JOIN public.amenities AS amenity
      ON amenity.society_id = watch.society_id
      AND amenity.id = watch.amenity_id
    WHERE watch.society_id = p_society_id
      AND watch.watched_by = auth.uid()
  ), '[]'::jsonb);
END;
$$;

REVOKE ALL ON FUNCTION public.amenity_request_create(
  uuid, uuid, uuid, date, uuid, integer, boolean, uuid, text
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.amenity_request_create(
  uuid, uuid, uuid, date, uuid, integer, boolean, uuid, text
) TO authenticated;
REVOKE ALL ON FUNCTION public.amenity_request_decide(
  uuid, uuid, text, text, integer, uuid, text
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.amenity_request_decide(
  uuid, uuid, text, text, integer, uuid, text
) TO authenticated;
REVOKE ALL ON FUNCTION public.amenity_watch_save(
  uuid, uuid, uuid, date, uuid, boolean, uuid, uuid
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.amenity_watch_save(
  uuid, uuid, uuid, date, uuid, boolean, uuid, uuid
) TO authenticated;
REVOKE ALL ON FUNCTION public.amenity_watch_stop(
  uuid, uuid, text
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.amenity_watch_stop(
  uuid, uuid, text
) TO authenticated;
REVOKE ALL ON FUNCTION public.amenity_availability_alerts_run(
  uuid, uuid, uuid, date, text
) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.amenity_availability_alerts_run(
  uuid, uuid, uuid, date, text
) TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.amenity_requests_get(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.amenity_requests_get(uuid) TO authenticated;
REVOKE ALL ON FUNCTION public.amenity_watches_get(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.amenity_watches_get(uuid) TO authenticated;
