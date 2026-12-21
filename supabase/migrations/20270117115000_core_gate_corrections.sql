-- Append resident or guard flags and admin decisions without changing source facts.

CREATE TABLE public.gate_activity_corrections (
  id uuid PRIMARY KEY DEFAULT extensions.gen_random_uuid(),
  society_id uuid NOT NULL REFERENCES public.societies (id) ON DELETE RESTRICT,
  event_id uuid NOT NULL,
  unit_id uuid NOT NULL,
  reason text NOT NULL CHECK (char_length(btrim(reason)) BETWEEN 3 AND 1000),
  resolution text
    CHECK (resolution IS NULL OR char_length(btrim(resolution)) BETWEEN 3 AND 1000),
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'accepted', 'rejected')),
  flagged_by uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  resolved_by uuid REFERENCES public.profiles (id) ON DELETE RESTRICT,
  flagged_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  resolved_at timestamptz,
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  request_id text NOT NULL CHECK (char_length(request_id) BETWEEN 1 AND 128),
  CONSTRAINT gate_correction_event_fkey
    FOREIGN KEY (society_id, event_id)
    REFERENCES public.gate_activity_events (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT gate_correction_unit_fkey
    FOREIGN KEY (society_id, unit_id)
    REFERENCES public.units (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT gate_correction_resolution_check CHECK (
    status = 'pending' AND resolution IS NULL
      AND resolved_at IS NULL AND resolved_by IS NULL
    OR status <> 'pending' AND resolution IS NOT NULL
      AND resolved_at IS NOT NULL AND resolved_by IS NOT NULL
  )
);
CREATE INDEX gate_correction_society_status_idx
  ON public.gate_activity_corrections (
    society_id, status, flagged_at DESC, id
  );
CREATE INDEX gate_correction_event_idx
  ON public.gate_activity_corrections (society_id, event_id);
CREATE INDEX gate_correction_flagger_idx
  ON public.gate_activity_corrections (flagged_by);
CREATE INDEX gate_correction_resolver_idx
  ON public.gate_activity_corrections (resolved_by);

ALTER TABLE public.gate_activity_corrections ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.gate_activity_corrections
  FROM PUBLIC, anon, authenticated, service_role;
CREATE POLICY gate_correction_no_direct_access
  ON public.gate_activity_corrections
  FOR ALL TO authenticated USING (false) WITH CHECK (false);
CREATE FUNCTION public.gate_activity_correction_flag(
  p_society_id uuid,
  p_event_id uuid,
  p_reason text,
  p_request_id text
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  event public.gate_activity_events;
  result_id uuid;
BEGIN
  SELECT * INTO event
  FROM public.gate_activity_events
  WHERE society_id = p_society_id AND id = p_event_id;
  IF NOT FOUND
    OR char_length(btrim(COALESCE(p_reason, ''))) < 3
    OR NOT (
      EXISTS (
        SELECT 1
        FROM public.household_flat_eligibility_get(
          p_society_id, event.unit_id
        ) AS eligibility
        WHERE (eligibility ->> 'canRead')::boolean
      )
      OR EXISTS (
        SELECT 1
        FROM public.guard_roster AS guard
        JOIN public.memberships AS membership
          ON membership.society_id = guard.society_id
          AND membership.id = guard.membership_id
        WHERE guard.society_id = p_society_id
          AND guard.active
          AND membership.user_id = auth.uid()
          AND membership.status = 'active'
      )
    )
  THEN
    RAISE EXCEPTION 'Gate correction access is not available.'
      USING ERRCODE = '42501';
  END IF;
  INSERT INTO public.gate_activity_corrections (
    society_id, event_id, unit_id, reason, flagged_by, request_id
  ) VALUES (
    p_society_id, event.id, event.unit_id, btrim(p_reason),
    auth.uid(), p_request_id
  )
  RETURNING id INTO result_id;
  RETURN result_id;
END;
$$;
REVOKE ALL ON FUNCTION public.gate_activity_correction_flag(
  uuid, uuid, text, text
) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.gate_activity_correction_flag(
  uuid, uuid, text, text
) TO authenticated;

CREATE FUNCTION public.gate_activity_correction_decide(
  p_society_id uuid,
  p_correction_id uuid,
  p_accept boolean,
  p_resolution text,
  p_expected_version integer,
  p_request_id text
) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  correction public.gate_activity_corrections;
BEGIN
  PERFORM private.require_active_society_admin(p_society_id);
  SELECT * INTO correction
  FROM public.gate_activity_corrections
  WHERE society_id = p_society_id
    AND id = p_correction_id
    AND status = 'pending'
  FOR UPDATE;
  IF NOT FOUND OR correction.version IS DISTINCT FROM p_expected_version
    OR char_length(btrim(COALESCE(p_resolution, ''))) < 3
  THEN
    RAISE EXCEPTION 'Correction changed. Refresh before deciding.'
      USING ERRCODE = '40001';
  END IF;
  UPDATE public.gate_activity_corrections
  SET
    status = CASE WHEN p_accept THEN 'accepted' ELSE 'rejected' END,
    resolution = btrim(p_resolution),
    resolved_by = auth.uid(),
    resolved_at = clock_timestamp(),
    version = version + 1
  WHERE society_id = p_society_id AND id = p_correction_id;
  PERFORM private.create_notification(
    p_society_id, recipient.user_id, 'gate_correction_decision',
    'A gate fact correction was reviewed',
    'Open the flat timeline to see the original fact and appended reason.',
    'gate_activity_correction', NULL, p_request_id
  )
  FROM (
    SELECT correction.flagged_by AS user_id
    UNION
    SELECT membership.user_id
    FROM public.unit_occupants AS occupant
    JOIN public.memberships AS membership
      ON membership.society_id = occupant.society_id
      AND membership.id = occupant.membership_id
    WHERE occupant.society_id = p_society_id
      AND occupant.unit_id = correction.unit_id
      AND occupant.status = 'active'
      AND membership.status = 'active'
  ) AS recipient
  WHERE recipient.user_id IS NOT NULL
    AND recipient.user_id <> auth.uid();
END;
$$;
REVOKE ALL ON FUNCTION public.gate_activity_correction_decide(
  uuid, uuid, boolean, text, integer, text
) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.gate_activity_correction_decide(
  uuid, uuid, boolean, text, integer, text
) TO authenticated;

CREATE FUNCTION public.gate_activity_corrections_list(
  p_society_id uuid,
  p_unit_id uuid
) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NOT private.has_role(p_society_id, ARRAY['admin']::text[])
    AND (
      p_unit_id IS NULL OR NOT (
        SELECT COALESCE((eligibility ->> 'canRead')::boolean, false)
        FROM public.household_flat_eligibility_get(
          p_society_id, p_unit_id
        ) AS eligibility
      )
    )
  THEN
    RAISE EXCEPTION 'Gate correction access is not available.'
      USING ERRCODE = '42501';
  END IF;
  RETURN COALESCE((
    SELECT jsonb_agg(
      jsonb_build_object(
        'id', correction.id,
        'eventId', correction.event_id,
        'unitId', correction.unit_id,
        'reason', correction.reason,
        'resolution', correction.resolution,
        'status', correction.status,
        'version', correction.version
      ) ORDER BY correction.flagged_at DESC, correction.id
    )
    FROM public.gate_activity_corrections AS correction
    WHERE correction.society_id = p_society_id
      AND (p_unit_id IS NULL OR correction.unit_id = p_unit_id)
  ), '[]'::jsonb);
END;
$$;
REVOKE ALL ON FUNCTION public.gate_activity_corrections_list(uuid, uuid)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.gate_activity_corrections_list(uuid, uuid)
  TO authenticated;
