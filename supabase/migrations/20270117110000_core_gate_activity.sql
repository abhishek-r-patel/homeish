-- Store bounded, source-linked gate facts without codes, photos or private detail.

CREATE TABLE public.gate_activity_events (
  id uuid PRIMARY KEY DEFAULT extensions.gen_random_uuid(),
  society_id uuid NOT NULL REFERENCES public.societies (id) ON DELETE RESTRICT,
  unit_id uuid NOT NULL,
  source_kind text NOT NULL CHECK (source_kind IN ('visitor', 'delivery', 'staff', 'helper')),
  source_id uuid NOT NULL,
  fact_key text NOT NULL CHECK (char_length(fact_key) BETWEEN 1 AND 80),
  fact_kind text NOT NULL CHECK (fact_kind IN (
    'request', 'decision', 'entered', 'exited', 'left_without_entering',
    'received', 'refused', 'timeout', 'collected'
  )),
  outcome text NOT NULL CHECK (
    outcome IN (
      'pending', 'approved', 'denied', 'expired', 'entered', 'exited',
      'left_at_gate', 'received', 'collected', 'refused', 'not_recorded'
    )
  ),
  occurred_at timestamptz NOT NULL,
  recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  actor_user_id uuid REFERENCES public.profiles (id) ON DELETE RESTRICT,
  decision_maker_id uuid REFERENCES public.profiles (id) ON DELETE RESTRICT,
  guard_id uuid,
  request_id text CHECK (request_id IS NULL OR char_length(request_id) BETWEEN 1 AND 128),
  UNIQUE (society_id, id),
  CONSTRAINT gate_activity_unit_fkey
    FOREIGN KEY (society_id, unit_id)
    REFERENCES public.units (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT gate_activity_guard_fkey
    FOREIGN KEY (society_id, guard_id)
    REFERENCES public.guard_roster (society_id, id) ON DELETE RESTRICT,
  UNIQUE (society_id, source_kind, source_id, fact_key)
);
CREATE INDEX gate_activity_society_time_idx
  ON public.gate_activity_events (
    society_id, occurred_at DESC, id
  );
CREATE INDEX gate_activity_unit_time_idx
  ON public.gate_activity_events (
    society_id, unit_id, occurred_at DESC, id
  );
CREATE INDEX gate_activity_source_idx
  ON public.gate_activity_events (
    society_id, source_kind, source_id, occurred_at DESC
  );
CREATE INDEX gate_activity_actor_idx
  ON public.gate_activity_events (actor_user_id);
CREATE INDEX gate_activity_decider_idx
  ON public.gate_activity_events (decision_maker_id);
CREATE INDEX gate_activity_guard_idx
  ON public.gate_activity_events (guard_id);

ALTER TABLE public.gate_activity_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.gate_activity_events
  FROM PUBLIC, anon, authenticated, service_role;
CREATE POLICY gate_activity_no_direct_access
  ON public.gate_activity_events
  FOR ALL TO authenticated USING (false) WITH CHECK (false);
CREATE TRIGGER gate_activity_no_change
  BEFORE UPDATE OR DELETE ON public.gate_activity_events
  FOR EACH ROW EXECUTE FUNCTION private.reject_append_only_mutation();

CREATE FUNCTION private.gate_activity_record(
  p_society_id uuid,
  p_unit_id uuid,
  p_source_kind text,
  p_source_id uuid,
  p_fact_key text,
  p_fact_kind text,
  p_outcome text,
  p_occurred_at timestamptz,
  p_actor_user_id uuid,
  p_decision_maker_id uuid,
  p_guard_id uuid,
  p_request_id text
) RETURNS void
LANGUAGE sql SET search_path = '' AS $$
  INSERT INTO public.gate_activity_events (
    society_id, unit_id, source_kind, source_id, fact_key, fact_kind, outcome,
    occurred_at, actor_user_id, decision_maker_id, guard_id, request_id
  ) VALUES (
    p_society_id, p_unit_id, p_source_kind, p_source_id, p_fact_key, p_fact_kind,
    p_outcome, p_occurred_at, p_actor_user_id, p_decision_maker_id,
    p_guard_id, NULLIF(btrim(p_request_id), '')
  )
  ON CONFLICT (society_id, source_kind, source_id, fact_key) DO NOTHING
$$;
REVOKE ALL ON FUNCTION private.gate_activity_record(
  uuid, uuid, text, uuid, text, text, text, timestamptz, uuid, uuid, uuid, text
) FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION public.gate_activity_list(
  p_society_id uuid,
  p_unit_id uuid,
  p_from timestamptz,
  p_to timestamptz,
  p_source_kind text,
  p_limit integer,
  p_offset integer
) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  is_admin boolean := private.has_role(p_society_id, ARRAY['admin']::text[]);
  own_access boolean := false;
  own_from date;
  shared_access boolean := false;
BEGIN
  IF p_from IS NULL OR p_to IS NULL OR p_from > p_to
    OR p_to - p_from > interval '366 days'
    OR p_limit < 1 OR p_limit > 100
    OR p_offset < 0 OR p_offset > 10000
    OR p_source_kind IS NOT NULL
      AND p_source_kind NOT IN ('visitor', 'delivery', 'staff', 'helper')
  THEN
    RAISE EXCEPTION 'Choose a bounded gate-history range.' USING ERRCODE = '22023';
  END IF;
  IF p_unit_id IS NOT NULL THEN
    SELECT
      COALESCE((eligibility ->> 'canRead')::boolean, false),
      (eligibility ->> 'eligibleFrom')::date
    INTO own_access, own_from
    FROM public.household_flat_eligibility_get(
      p_society_id, p_unit_id
    ) AS eligibility;
    shared_access := EXISTS (
      SELECT 1
      FROM public.gate_activity_shares AS share
      JOIN public.memberships AS recipient
        ON recipient.society_id = share.society_id
        AND recipient.id = share.recipient_membership_id
      WHERE share.society_id = p_society_id
        AND share.unit_id = p_unit_id
        AND share.status = 'active'
        AND recipient.user_id = auth.uid()
        AND recipient.status = 'active'
        AND recipient.adult_declared_at IS NOT NULL
        AND share.starts_on <= p_to::date
        AND share.ends_on >= p_from::date
    );
  END IF;
  IF NOT is_admin AND (p_unit_id IS NULL OR NOT own_access AND NOT shared_access) THEN
    RAISE EXCEPTION 'Gate history access is not available.' USING ERRCODE = '42501';
  END IF;
  RETURN COALESCE((
    SELECT jsonb_agg(row_value ORDER BY row_value ->> 'occurredAt' DESC)
    FROM (
      SELECT jsonb_build_object(
        'id', event.id,
        'societyId', event.society_id,
        'unitId', event.unit_id,
        'unitNumber', unit.number,
        'sourceKind', event.source_kind,
        'sourceId', event.source_id,
        'factKind', event.fact_kind,
        'outcome', event.outcome,
        'occurredAt', event.occurred_at,
        'actorName', actor.full_name,
        'decisionMakerName', decision_maker.full_name,
        'guardName', guard.name,
        'subjectName', CASE event.source_kind
          WHEN 'visitor' THEN visitor.visitor_name
          WHEN 'delivery' THEN COALESCE(delivery.delivery_person, delivery.company)
          WHEN 'staff' THEN staff.full_name
        END
      ) AS row_value
      FROM public.gate_activity_events AS event
      JOIN public.units AS unit
        ON unit.society_id = event.society_id AND unit.id = event.unit_id
      LEFT JOIN public.profiles AS actor ON actor.id = event.actor_user_id
      LEFT JOIN public.profiles AS decision_maker
        ON decision_maker.id = event.decision_maker_id
      LEFT JOIN public.guard_roster AS guard
        ON guard.society_id = event.society_id AND guard.id = event.guard_id
      LEFT JOIN public.visitor_entries AS visitor
        ON visitor.society_id = event.society_id
        AND visitor.id = event.source_id
        AND event.source_kind = 'visitor'
      LEFT JOIN public.delivery_entries AS delivery
        ON delivery.society_id = event.society_id
        AND delivery.id = event.source_id
        AND event.source_kind = 'delivery'
      LEFT JOIN public.staff_attendance AS attendance
        ON attendance.society_id = event.society_id
        AND attendance.id = event.source_id
        AND event.source_kind = 'staff'
      LEFT JOIN public.staff_members AS staff
        ON staff.society_id = attendance.society_id
        AND staff.id = attendance.staff_id
      WHERE event.society_id = p_society_id
        AND (p_unit_id IS NULL OR event.unit_id = p_unit_id)
        AND event.occurred_at >= p_from
        AND event.occurred_at <= p_to
        AND (p_source_kind IS NULL OR event.source_kind = p_source_kind)
        AND (
          event.source_kind <> 'staff' OR NOT EXISTS (
            SELECT 1
            FROM public.staff_visit_audiences AS helper
            WHERE helper.society_id = event.society_id
              AND helper.attendance_id = event.source_id
          )
        )
        AND (
          is_admin OR own_access
            AND event.occurred_at::date >= own_from
          OR EXISTS (
            SELECT 1
            FROM public.gate_activity_shares AS share
            JOIN public.memberships AS recipient
              ON recipient.society_id = share.society_id
              AND recipient.id = share.recipient_membership_id
            WHERE share.society_id = event.society_id
              AND share.unit_id = event.unit_id
              AND share.status = 'active'
              AND recipient.user_id = auth.uid()
              AND recipient.status = 'active'
              AND recipient.adult_declared_at IS NOT NULL
              AND event.occurred_at::date BETWEEN share.starts_on AND share.ends_on
          )
        )
      ORDER BY event.occurred_at DESC, event.id
      LIMIT p_limit OFFSET p_offset
    ) AS rows
  ), '[]'::jsonb);
END;
$$;
REVOKE ALL ON FUNCTION public.gate_activity_list(
  uuid, uuid, timestamptz, timestamptz, text, integer, integer
) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.gate_activity_list(
  uuid, uuid, timestamptz, timestamptz, text, integer, integer
) TO authenticated;

CREATE FUNCTION public.gate_activity_movement_record(
  p_society_id uuid,
  p_source_kind text,
  p_source_id uuid,
  p_movement text,
  p_request_id text
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  guard public.guard_roster;
  visitor public.visitor_entries;
  result_id uuid;
BEGIN
  SELECT * INTO guard
  FROM public.guard_roster
  WHERE society_id = p_society_id
    AND active
    AND EXISTS (
      SELECT 1
      FROM public.memberships AS membership
      WHERE membership.society_id = p_society_id
        AND membership.id = guard_roster.membership_id
        AND membership.user_id = auth.uid()
        AND membership.status = 'active'
        AND 'guard' = ANY(membership.roles)
    );
  IF NOT FOUND OR p_source_kind <> 'visitor'
    OR p_movement NOT IN ('entered', 'exited', 'left_without_entering')
  THEN
    RAISE EXCEPTION 'Identified guard and a supported movement are required.'
      USING ERRCODE = '42501';
  END IF;
  SELECT * INTO visitor
  FROM public.visitor_entries
  WHERE society_id = p_society_id AND id = p_source_id
  FOR UPDATE;
  IF NOT FOUND OR p_movement = 'entered' AND visitor.status <> 'approved'
    OR p_movement = 'exited' AND visitor.status <> 'checked_in'
    OR p_movement = 'left_without_entering' AND visitor.status NOT IN ('approved', 'pending')
  THEN
    RAISE EXCEPTION 'The source state changed. Refresh the visitor.'
      USING ERRCODE = '40001';
  END IF;
  INSERT INTO public.gate_activity_events (
    society_id, unit_id, source_kind, source_id, fact_key, fact_kind, outcome,
    occurred_at, actor_user_id, guard_id, request_id
  ) VALUES (
    p_society_id, visitor.unit_id, 'visitor', visitor.id,
    'manual:' || p_movement, p_movement,
    CASE p_movement
      WHEN 'entered' THEN 'entered'
      WHEN 'exited' THEN 'exited'
      ELSE 'left_at_gate'
    END,
    clock_timestamp(), auth.uid(), guard.id, p_request_id
  )
  ON CONFLICT (society_id, source_kind, source_id, fact_key) DO NOTHING
  RETURNING id INTO result_id;
  IF result_id IS NULL THEN
    SELECT id INTO result_id
    FROM public.gate_activity_events
    WHERE society_id = p_society_id
      AND source_kind = 'visitor'
      AND source_id = p_source_id
      AND fact_key = 'manual:' || p_movement;
  END IF;
  RETURN result_id;
END;
$$;
REVOKE ALL ON FUNCTION public.gate_activity_movement_record(
  uuid, text, uuid, text, text
) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.gate_activity_movement_record(
  uuid, text, uuid, text, text
) TO authenticated;
