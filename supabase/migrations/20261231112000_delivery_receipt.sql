-- Separate a household desk instruction from the guard's physical receipt.
ALTER TABLE public.delivery_entries
  DROP CONSTRAINT delivery_entries_status_check,
  DROP CONSTRAINT delivery_entries_decision_source_required_check,
  DROP CONSTRAINT delivery_entries_decided_at_check,
  DROP CONSTRAINT delivery_entries_received_at_check,
  DROP CONSTRAINT delivery_entries_collected_check;

ALTER TABLE public.delivery_entries
  ADD CONSTRAINT delivery_entries_status_check CHECK (status IN (
    'pending_response', 'allowed', 'desk_requested', 'left_at_gate', 'denied',
    'refused', 'collected', 'returned', 'disposed', 'lost', 'closed'
  )),
  ADD CONSTRAINT delivery_entries_decision_source_required_check CHECK (
    (status IN ('allowed', 'desk_requested', 'left_at_gate', 'denied',
      'refused', 'collected', 'returned', 'disposed', 'lost')) =
      (decision_source IS NOT NULL)
    OR (status = 'closed' AND decision_source = 'guard_override')
  ),
  ADD CONSTRAINT delivery_entries_decided_at_check CHECK (
    status NOT IN ('allowed', 'desk_requested', 'left_at_gate', 'denied',
      'refused', 'collected', 'returned', 'disposed', 'lost', 'closed')
    OR decided_at IS NOT NULL
  ),
  ADD CONSTRAINT delivery_entries_received_at_check CHECK (
    (status IN ('left_at_gate', 'collected', 'returned', 'disposed', 'lost')) =
      (received_at IS NOT NULL)
  ),
  ADD CONSTRAINT delivery_entries_collected_check CHECK (
    (status = 'collected'
      AND collected_at IS NOT NULL AND collected_by IS NOT NULL)
    OR (status <> 'collected' AND collected_at IS NULL AND collected_by IS NULL)
  );

CREATE OR REPLACE FUNCTION private.delivery_snapshot_household(
  p_society_id uuid,
  p_entry_id uuid
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  INSERT INTO public.delivery_household_members (
    society_id, entry_id, occupant_id, membership_id, user_id
  )
  SELECT occupant.society_id, p_entry_id, occupant.id,
    occupant.membership_id, membership.user_id
  FROM public.delivery_entries AS entry
  JOIN public.unit_occupants AS occupant
    ON occupant.society_id = entry.society_id
    AND occupant.unit_id = entry.unit_id
    AND occupant.status = 'active'
  JOIN public.memberships AS membership
    ON membership.id = occupant.membership_id
    AND membership.status = 'active'
    AND membership.roles @> ARRAY['resident']::text[]
  WHERE entry.society_id = p_society_id AND entry.id = p_entry_id
  ON CONFLICT (entry_id, occupant_id) DO NOTHING;
  IF NOT EXISTS (
    SELECT 1 FROM public.delivery_household_members
    WHERE society_id = p_society_id AND entry_id = p_entry_id AND eligible
  ) THEN
    RAISE EXCEPTION 'The unit has no eligible household.' USING ERRCODE = '23514';
  END IF;
END;
$$;
REVOKE ALL ON FUNCTION private.delivery_snapshot_household(uuid, uuid)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.delivery_snapshot_household(uuid, uuid)
  TO service_role;

CREATE OR REPLACE FUNCTION private.delivery_household_current(
  p_entry_id uuid
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT NOT EXISTS (
    (
      SELECT member.occupant_id
      FROM public.delivery_household_members AS member
      WHERE member.entry_id = p_entry_id
      EXCEPT
      SELECT occupant.id
      FROM public.delivery_entries AS entry
      JOIN public.unit_occupants AS occupant
        ON occupant.society_id = entry.society_id
        AND occupant.unit_id = entry.unit_id
        AND occupant.status = 'active'
      JOIN public.memberships AS membership
        ON membership.id = occupant.membership_id
        AND membership.status = 'active'
        AND membership.roles @> ARRAY['resident']::text[]
      WHERE entry.id = p_entry_id
    )
    UNION
    (
      SELECT occupant.id
      FROM public.delivery_entries AS entry
      JOIN public.unit_occupants AS occupant
        ON occupant.society_id = entry.society_id
        AND occupant.unit_id = entry.unit_id
        AND occupant.status = 'active'
      JOIN public.memberships AS membership
        ON membership.id = occupant.membership_id
        AND membership.status = 'active'
        AND membership.roles @> ARRAY['resident']::text[]
      WHERE entry.id = p_entry_id
      EXCEPT
      SELECT member.occupant_id
      FROM public.delivery_household_members AS member
      WHERE member.entry_id = p_entry_id
    )
  )
$$;
REVOKE ALL ON FUNCTION private.delivery_household_current(uuid)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.delivery_household_current(uuid)
  TO service_role;

CREATE OR REPLACE FUNCTION public.delivery_custody_create_entry(
  p_actor_id uuid,
  p_society_id uuid,
  p_unit_id uuid,
  p_guard_id uuid,
  p_company text,
  p_delivery_person text,
  p_delivery_type text,
  p_photo_path text,
  p_client_request_id uuid,
  p_request_id text
)
RETURNS public.delivery_entries
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  saved public.delivery_entries;
  preference text := 'ask';
  timeout_minutes integer := 3;
  leave_enabled boolean := true;
  has_approver boolean;
  next_status text;
BEGIN
  IF NOT private.delivery_guard_allowed(
    p_actor_id, p_society_id, p_guard_id
  ) OR NOT private.module_enabled(p_society_id, 'delivery')
    OR NOT private.society_writable(p_society_id) THEN
    RAISE EXCEPTION 'An identified guard is required.' USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.delivery_custody_cutovers
    WHERE society_id = p_society_id
  ) THEN
    RAISE EXCEPTION 'Delivery custody has not been activated.'
      USING ERRCODE = '23514';
  END IF;
  SELECT * INTO saved FROM public.delivery_entries
  WHERE society_id = p_society_id
    AND created_by = p_actor_id
    AND client_request_id = p_client_request_id;
  IF FOUND THEN RETURN saved; END IF;

  SELECT occupant.present INTO has_approver
  FROM (
    SELECT EXISTS (
      SELECT 1 FROM public.unit_occupants AS unit_member
      JOIN public.memberships AS membership
        ON membership.id = unit_member.membership_id
        AND membership.status = 'active'
      WHERE unit_member.society_id = p_society_id
        AND unit_member.unit_id = p_unit_id
        AND unit_member.status = 'active'
        AND unit_member.is_approver
        AND membership.roles @> ARRAY['resident']::text[]
    ) AS present
  ) AS occupant;
  IF has_approver IS NOT TRUE THEN
    RAISE EXCEPTION 'The unit has no active delivery approver.'
      USING ERRCODE = '23514';
  END IF;
  SELECT delivery_preference.rule INTO preference
  FROM public.delivery_preferences AS delivery_preference
  WHERE delivery_preference.society_id = p_society_id
    AND delivery_preference.unit_id = p_unit_id;
  SELECT
    COALESCE((config.settings->>'response_timeout_minutes')::integer, 3),
    COALESCE((config.settings->>'leave_at_gate_enabled')::boolean, true)
  INTO timeout_minutes, leave_enabled
  FROM public.module_configs AS config
  WHERE config.society_id = p_society_id
    AND config.module_key = 'delivery';
  next_status := CASE
    WHEN preference = 'always_allow' THEN 'allowed'
    WHEN preference = 'always_leave_at_gate' AND leave_enabled
      THEN 'desk_requested'
    ELSE 'pending_response'
  END;

  INSERT INTO public.delivery_entries (
    society_id, created_by, updated_by, unit_id, company, delivery_person,
    delivery_type, photo_path, status, client_request_id,
    respond_by, decision_source, decided_at, handled_by_guard_id,
    custody_format_version
  ) VALUES (
    p_society_id, p_actor_id, p_actor_id, p_unit_id, btrim(p_company),
    NULLIF(btrim(p_delivery_person), ''), p_delivery_type, p_photo_path,
    next_status, p_client_request_id,
    CASE WHEN next_status = 'pending_response'
      THEN now() + make_interval(mins => timeout_minutes) END,
    CASE WHEN next_status = 'pending_response' THEN NULL ELSE 'preference' END,
    CASE WHEN next_status = 'pending_response' THEN NULL ELSE now() END,
    p_guard_id, 1
  ) RETURNING * INTO saved;

  IF next_status = 'desk_requested' THEN
    PERFORM private.delivery_snapshot_household(p_society_id, saved.id);
  END IF;
  INSERT INTO public.audit_logs (
    society_id, actor_id, actor_role, action, entity_type, entity_id,
    "after", request_id
  ) VALUES (
    p_society_id, p_actor_id, 'guard', 'delivery.createEntry',
    'delivery_entry', saved.id,
    jsonb_build_object('status', saved.status, 'custodyVersion', 1),
    p_request_id
  );
  INSERT INTO public.delivery_events (
    society_id, entry_id, action, actor_id, guard_id, entry_version,
    client_request_id, result_reference
  ) VALUES (
    p_society_id, saved.id, 'created', p_actor_id, p_guard_id, 0,
    p_client_request_id, p_request_id
  );
  RETURN saved;
END;
$$;

CREATE OR REPLACE FUNCTION public.delivery_custody_respond(
  p_entry_id uuid,
  p_decision text,
  p_request_id text
)
RETURNS public.delivery_entries
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  target public.delivery_entries;
BEGIN
  SELECT * INTO target FROM public.delivery_entries
  WHERE id = p_entry_id
    AND custody_format_version = 1
  FOR UPDATE;
  IF NOT FOUND OR NOT EXISTS (
    SELECT 1 FROM public.unit_occupants AS occupant
    JOIN public.memberships AS membership
      ON membership.id = occupant.membership_id
      AND membership.status = 'active'
      AND membership.user_id = auth.uid()
      AND membership.roles @> ARRAY['resident']::text[]
    WHERE occupant.society_id = target.society_id
      AND occupant.unit_id = target.unit_id
      AND occupant.status = 'active'
      AND occupant.is_approver
  ) THEN
    RAISE EXCEPTION 'The delivery was not found.' USING ERRCODE = 'P0002';
  END IF;
  IF NOT private.module_enabled(target.society_id, 'delivery')
     OR NOT private.society_writable(target.society_id)
     OR target.status <> 'pending_response'
     OR target.respond_by <= now()
     OR p_decision NOT IN ('allowed', 'left_at_gate', 'denied') THEN
    RAISE EXCEPTION 'The delivery cannot be changed.' USING ERRCODE = '23514';
  END IF;
  UPDATE public.delivery_entries
  SET status = CASE WHEN p_decision = 'left_at_gate'
      THEN 'desk_requested' ELSE p_decision END,
      decision_source = 'resident', decided_by = auth.uid(), decided_at = now(),
      respond_by = NULL, updated_by = auth.uid(),
      custody_version = custody_version + 1
  WHERE id = target.id
  RETURNING * INTO target;
  IF target.status = 'desk_requested' THEN
    PERFORM private.delivery_snapshot_household(target.society_id, target.id);
  END IF;
  INSERT INTO public.delivery_events (
    society_id, entry_id, action, actor_id, entry_version, result_reference
  ) VALUES (
    target.society_id, target.id, 'instruction', auth.uid(),
    target.custody_version, p_request_id
  );
  RETURN target;
END;
$$;

CREATE OR REPLACE FUNCTION public.delivery_custody_receive(
  p_actor_id uuid,
  p_entry_id uuid,
  p_guard_id uuid,
  p_reference text,
  p_condition text,
  p_desk_id uuid,
  p_shelf_id uuid,
  p_expected_version integer,
  p_request_id text
)
RETURNS public.delivery_entries
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  target public.delivery_entries;
  number_value text;
BEGIN
  SELECT * INTO target FROM public.delivery_entries
  WHERE id = p_entry_id
    AND custody_format_version = 1
  FOR UPDATE;
  IF NOT FOUND OR NOT private.delivery_guard_allowed(
    p_actor_id, target.society_id, p_guard_id
  ) OR NOT private.society_writable(target.society_id) THEN
    RAISE EXCEPTION 'The delivery was not found.' USING ERRCODE = 'P0002';
  END IF;
  IF target.status <> 'desk_requested'
     OR target.custody_version <> p_expected_version
     OR char_length(btrim(p_reference)) NOT BETWEEN 3 AND 24
     OR char_length(btrim(p_condition)) NOT BETWEEN 1 AND 120
     OR NOT private.delivery_household_current(target.id) THEN
    RAISE EXCEPTION 'The delivery changed; refresh before receiving.'
      USING ERRCODE = '23514';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.delivery_shelves AS shelf
    WHERE shelf.id = p_shelf_id AND shelf.society_id = target.society_id
      AND shelf.desk_id = p_desk_id AND shelf.archived_at IS NULL
  ) THEN
    RAISE EXCEPTION 'The shelf is not available.' USING ERRCODE = '23514';
  END IF;
  LOOP
    number_value := lpad(
      ((('x' || encode(extensions.gen_random_bytes(4), 'hex'))::bit(32)::bigint)
       % 1000000)::text, 6, '0');
    EXIT WHEN NOT EXISTS (
      SELECT 1 FROM public.delivery_pickups
      WHERE society_id = target.society_id AND pickup_number = number_value
    );
  END LOOP;

  UPDATE public.delivery_entries
  SET status = 'left_at_gate', physical_reference = btrim(p_reference),
      current_desk_id = p_desk_id, current_shelf_id = p_shelf_id,
      receiving_guard_id = p_guard_id, received_condition = btrim(p_condition),
      received_at = now(), updated_by = p_actor_id,
      custody_version = custody_version + 1
  WHERE id = target.id
  RETURNING * INTO target;
  INSERT INTO public.delivery_pickups (
    entry_id, society_id, pickup_number
  ) VALUES (target.id, target.society_id, number_value);
  INSERT INTO public.delivery_events (
    society_id, entry_id, action, actor_id, guard_id, after_location,
    entry_version, result_reference
  ) VALUES (
    target.society_id, target.id, 'received', p_actor_id, p_guard_id,
    jsonb_build_object('deskId', p_desk_id, 'shelfId', p_shelf_id),
    target.custody_version, p_request_id
  );
  RETURN target;
END;
$$;

CREATE OR REPLACE FUNCTION public.delivery_custody_override(
  p_actor_id uuid,
  p_entry_id uuid,
  p_guard_id uuid,
  p_decision text,
  p_reason text,
  p_request_id text
)
RETURNS public.delivery_entries
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE target public.delivery_entries;
BEGIN
  SELECT * INTO target FROM public.delivery_entries
  WHERE id = p_entry_id AND custody_format_version = 1 FOR UPDATE;
  IF NOT FOUND OR NOT private.delivery_guard_allowed(
    p_actor_id, target.society_id, p_guard_id
  ) OR target.status <> 'pending_response'
    OR target.respond_by > now()
    OR p_decision NOT IN ('allowed', 'left_at_gate', 'denied', 'closed')
    OR char_length(btrim(COALESCE(p_reason, ''))) NOT BETWEEN 1 AND 500 THEN
    RAISE EXCEPTION 'The delivery timeout cannot be overridden.'
      USING ERRCODE = '23514';
  END IF;
  UPDATE public.delivery_entries
  SET status = CASE WHEN p_decision = 'left_at_gate'
      THEN 'desk_requested' ELSE p_decision END,
      decision_source = 'guard_override', override_reason = btrim(p_reason),
      decided_at = now(), decided_by = p_actor_id, respond_by = NULL,
      updated_by = p_actor_id, custody_version = custody_version + 1
  WHERE id = target.id RETURNING * INTO target;
  IF target.status = 'desk_requested' THEN
    PERFORM private.delivery_snapshot_household(target.society_id, target.id);
  END IF;
  INSERT INTO public.delivery_events (
    society_id, entry_id, action, actor_id, guard_id,
    entry_version, result_reference
  ) VALUES (
    target.society_id, target.id, 'instruction', p_actor_id, p_guard_id,
    target.custody_version, p_request_id
  );
  RETURN target;
END;
$$;

CREATE OR REPLACE FUNCTION public.delivery_custody_refuse(
  p_actor_id uuid,
  p_entry_id uuid,
  p_guard_id uuid,
  p_reason text,
  p_expected_version integer,
  p_request_id text
)
RETURNS public.delivery_entries
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE target public.delivery_entries;
BEGIN
  SELECT * INTO target FROM public.delivery_entries
  WHERE id = p_entry_id AND custody_format_version = 1 FOR UPDATE;
  IF NOT FOUND OR NOT private.delivery_guard_allowed(
    p_actor_id, target.society_id, p_guard_id
  ) OR target.status <> 'desk_requested'
    OR target.custody_version <> p_expected_version
    OR char_length(btrim(COALESCE(p_reason, ''))) NOT BETWEEN 1 AND 500 THEN
    RAISE EXCEPTION 'The delivery cannot be refused.' USING ERRCODE = '23514';
  END IF;
  UPDATE public.delivery_entries
  SET status = 'refused', refusal_reason = btrim(p_reason),
      updated_by = p_actor_id, custody_version = custody_version + 1
  WHERE id = target.id
  RETURNING * INTO target;
  INSERT INTO public.delivery_events (
    society_id, entry_id, action, actor_id, guard_id,
    entry_version, result_reference
  ) VALUES (
    target.society_id, target.id, 'refused', p_actor_id, p_guard_id,
    target.custody_version, p_request_id
  );
  RETURN target;
END;
$$;

REVOKE ALL ON FUNCTION public.delivery_custody_create_entry(
  uuid, uuid, uuid, uuid, text, text, text, text, uuid, text
) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.delivery_custody_respond(uuid, text, text)
  FROM PUBLIC, anon, service_role;
REVOKE ALL ON FUNCTION public.delivery_custody_receive(
  uuid, uuid, uuid, text, text, uuid, uuid, integer, text
) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.delivery_custody_refuse(
  uuid, uuid, uuid, text, integer, text
) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.delivery_custody_override(
  uuid, uuid, uuid, text, text, text
) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.delivery_custody_create_entry(
  uuid, uuid, uuid, uuid, text, text, text, text, uuid, text
) TO service_role;
GRANT EXECUTE ON FUNCTION public.delivery_custody_respond(uuid, text, text)
  TO authenticated;
GRANT EXECUTE ON FUNCTION public.delivery_custody_receive(
  uuid, uuid, uuid, text, text, uuid, uuid, integer, text
) TO service_role;
GRANT EXECUTE ON FUNCTION public.delivery_custody_refuse(
  uuid, uuid, uuid, text, integer, text
) TO service_role;
GRANT EXECUTE ON FUNCTION public.delivery_custody_override(
  uuid, uuid, uuid, text, text, text
) TO service_role;
