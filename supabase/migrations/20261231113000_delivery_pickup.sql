-- Protect and complete exactly one physical parcel handoff.
CREATE OR REPLACE FUNCTION private.delivery_rotate_number(p_entry_id uuid)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  target public.delivery_pickups;
  number_value text;
BEGIN
  SELECT * INTO target FROM public.delivery_pickups
  WHERE entry_id = p_entry_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'The pickup number was not found.' USING ERRCODE = 'P0002';
  END IF;
  LOOP
    number_value := lpad(
      ((('x' || encode(extensions.gen_random_bytes(4), 'hex'))::bit(32)::bigint)
       % 1000000)::text, 6, '0');
    EXIT WHEN NOT EXISTS (
      SELECT 1 FROM public.delivery_pickups
      WHERE society_id = target.society_id AND pickup_number = number_value
    ) AND NOT EXISTS (
      SELECT 1 FROM public.delivery_pickup_number_history
      WHERE entry_id = target.entry_id AND pickup_number = number_value
    );
  END LOOP;
  INSERT INTO public.delivery_pickup_number_history (
    society_id, entry_id, pickup_number, generation
  ) VALUES (
    target.society_id, target.entry_id, target.pickup_number, target.generation
  );
  UPDATE public.delivery_pickups
  SET pickup_number = number_value, generation = generation + 1,
      failure_count = 0, locked_at = NULL, updated_at = now()
  WHERE entry_id = p_entry_id;
  RETURN number_value;
END;
$$;
REVOKE ALL ON FUNCTION private.delivery_rotate_number(uuid)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.delivery_rotate_number(uuid) TO service_role;

CREATE OR REPLACE FUNCTION private.delivery_expire_helper(p_entry_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE pickup public.delivery_pickups;
BEGIN
  SELECT * INTO pickup FROM public.delivery_pickups
  WHERE entry_id = p_entry_id AND helper_ends_at <= now()
  FOR UPDATE;
  IF FOUND THEN
    PERFORM private.delivery_rotate_number(p_entry_id);
    UPDATE public.delivery_pickups
    SET helper_ends_at = NULL, updated_at = now()
    WHERE entry_id = p_entry_id;
    UPDATE public.delivery_entries
    SET helper_window_ends_at = NULL,
        custody_version = custody_version + 1,
        updated_by = NULL
    WHERE id = p_entry_id;
    INSERT INTO public.delivery_events (
      society_id, entry_id, action, entry_version, result_reference
    )
    SELECT society_id, id, 'helper_expired', custody_version, id::text
    FROM public.delivery_entries WHERE id = p_entry_id;
  END IF;
END;
$$;
REVOKE ALL ON FUNCTION private.delivery_expire_helper(uuid)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.delivery_expire_helper(uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.delivery_household_package(p_entry_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE result jsonb;
BEGIN
  PERFORM private.delivery_expire_helper(p_entry_id);
  SELECT jsonb_build_object(
    'id', entry.id, 'company', entry.company,
    'deliveryType', entry.delivery_type, 'status', entry.status,
    'reference', entry.physical_reference, 'receivedAt', entry.received_at,
    'deskId', entry.current_desk_id, 'shelfId', entry.current_shelf_id,
    'deskName', desk.name, 'shelfName', shelf.name,
    'pickupNumber', pickup.pickup_number,
    'generation', pickup.generation,
    'helperEndsAt', pickup.helper_ends_at,
    'collectedAt', entry.collected_at,
    'collectorName', entry.collector_name,
    'version', entry.custody_version,
    'cases', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'id', delivery_case.id, 'kind', delivery_case.kind,
        'state', delivery_case.state, 'version', delivery_case.version,
        'summary', delivery_case.summary,
        'damageFileId', (
          SELECT file.id FROM public.delivery_damage_files AS file
          WHERE file.case_id = delivery_case.id AND file.removed_at IS NULL
          ORDER BY file.created_at DESC LIMIT 1
        )
      ) ORDER BY delivery_case.opened_at)
      FROM public.delivery_cases AS delivery_case
      WHERE delivery_case.entry_id = entry.id
        AND delivery_case.state <> 'resolved'
    ), '[]'::jsonb)
  ) INTO result
  FROM public.delivery_entries AS entry
  JOIN public.delivery_household_members AS member
    ON member.entry_id = entry.id
    AND member.user_id = auth.uid()
    AND member.eligible
  JOIN public.memberships AS membership
    ON membership.id = member.membership_id
    AND membership.status = 'active'
    AND membership.user_id = auth.uid()
  LEFT JOIN public.delivery_pickups AS pickup ON pickup.entry_id = entry.id
  LEFT JOIN public.delivery_desks AS desk ON desk.id = entry.current_desk_id
  LEFT JOIN public.delivery_shelves AS shelf ON shelf.id = entry.current_shelf_id
  WHERE entry.id = p_entry_id
    AND entry.custody_format_version = 1
    AND private.module_enabled(entry.society_id, 'delivery');
  IF result IS NULL THEN
    RAISE EXCEPTION 'The package was not found.' USING ERRCODE = 'P0002';
  END IF;
  RETURN result;
END;
$$;

CREATE OR REPLACE FUNCTION public.delivery_household_packages()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  PERFORM private.delivery_expire_helper(member.entry_id)
  FROM public.delivery_household_members AS member
  JOIN public.delivery_pickups AS pickup ON pickup.entry_id = member.entry_id
  WHERE member.user_id = auth.uid()
    AND member.eligible AND pickup.helper_ends_at <= now();
  RETURN COALESCE((
    SELECT jsonb_agg(row_to_json(result))
    FROM (
      SELECT DISTINCT
        entry.id, entry.company, entry.delivery_type AS "deliveryType",
        entry.status, entry.physical_reference AS reference,
        entry.received_at AS "receivedAt",
        entry.current_desk_id AS "deskId",
        entry.current_shelf_id AS "shelfId",
        desk.name AS "deskName", shelf.name AS "shelfName",
        pickup.pickup_number AS "pickupNumber",
        pickup.generation, pickup.helper_ends_at AS "helperEndsAt",
        entry.collected_at AS "collectedAt",
        entry.collector_name AS "collectorName",
        entry.custody_version AS version,
        COALESCE((
          SELECT jsonb_agg(jsonb_build_object(
            'id', delivery_case.id, 'kind', delivery_case.kind,
            'state', delivery_case.state, 'version', delivery_case.version,
            'summary', delivery_case.summary,
            'damageFileId', (
              SELECT file.id FROM public.delivery_damage_files AS file
              WHERE file.case_id = delivery_case.id AND file.removed_at IS NULL
              ORDER BY file.created_at DESC LIMIT 1
            )
          ) ORDER BY delivery_case.opened_at)
          FROM public.delivery_cases AS delivery_case
          WHERE delivery_case.entry_id = entry.id
            AND delivery_case.state <> 'resolved'
        ), '[]'::jsonb) AS cases
      FROM public.delivery_entries AS entry
      JOIN public.delivery_household_members AS member
        ON member.entry_id = entry.id
        AND member.user_id = auth.uid()
        AND member.eligible
      JOIN public.memberships AS membership
        ON membership.id = member.membership_id
        AND membership.status = 'active'
        AND membership.user_id = auth.uid()
      LEFT JOIN public.delivery_pickups AS pickup ON pickup.entry_id = entry.id
      LEFT JOIN public.delivery_desks AS desk ON desk.id = entry.current_desk_id
      LEFT JOIN public.delivery_shelves AS shelf ON shelf.id = entry.current_shelf_id
      WHERE entry.custody_format_version = 1
        AND private.module_enabled(entry.society_id, 'delivery')
      ORDER BY entry.received_at DESC NULLS LAST, entry.id
    ) AS result
  ), '[]'::jsonb);
END;
$$;

CREATE OR REPLACE FUNCTION public.delivery_replace_number(
  p_entry_id uuid,
  p_request_id text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  entry public.delivery_entries;
  member public.delivery_household_members;
  replacement text;
BEGIN
  SELECT * INTO entry FROM public.delivery_entries
  WHERE id = p_entry_id AND custody_format_version = 1
    AND status = 'left_at_gate' FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'The package was not found.' USING ERRCODE = 'P0002';
  END IF;
  SELECT household.* INTO member
  FROM public.delivery_household_members AS household
  JOIN public.memberships AS membership ON membership.id = household.membership_id
  WHERE household.entry_id = p_entry_id AND household.user_id = auth.uid()
    AND household.eligible AND membership.status = 'active'
  FOR UPDATE;
  IF NOT FOUND OR NOT private.society_writable(entry.society_id) THEN
    RAISE EXCEPTION 'Household access is required.' USING ERRCODE = '42501';
  END IF;
  replacement := private.delivery_rotate_number(p_entry_id);
  UPDATE public.delivery_entries
  SET custody_version = custody_version + 1, updated_by = auth.uid()
  WHERE id = p_entry_id
  RETURNING * INTO entry;
  INSERT INTO public.delivery_events (
    society_id, entry_id, action, actor_id, entry_version, result_reference
  ) VALUES (
    entry.society_id, entry.id, 'number_rotated', auth.uid(),
    entry.custody_version, p_request_id
  );
  RETURN jsonb_build_object(
    'pickupNumber', replacement, 'generation', (
      SELECT generation FROM public.delivery_pickups WHERE entry_id = entry.id
    )
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.delivery_set_helper(
  p_entry_id uuid,
  p_ends_at timestamptz,
  p_request_id text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  entry public.delivery_entries;
  replacement text;
BEGIN
  SELECT * INTO entry FROM public.delivery_entries
  WHERE id = p_entry_id AND custody_format_version = 1
    AND status = 'left_at_gate' FOR UPDATE;
  IF NOT FOUND OR NOT EXISTS (
    SELECT 1 FROM public.delivery_household_members AS household
    JOIN public.memberships AS membership ON membership.id = household.membership_id
    WHERE household.entry_id = p_entry_id
      AND household.user_id = auth.uid()
      AND household.eligible AND membership.status = 'active'
  ) THEN
    RAISE EXCEPTION 'Household access is required.' USING ERRCODE = '42501';
  END IF;
  IF p_ends_at IS NOT NULL
     AND (p_ends_at <= now() OR p_ends_at > now() + interval '24 hours') THEN
    RAISE EXCEPTION 'Helper access must end within 24 hours.'
      USING ERRCODE = '22023';
  END IF;
  replacement := private.delivery_rotate_number(p_entry_id);
  UPDATE public.delivery_pickups
  SET helper_ends_at = p_ends_at, updated_at = now()
  WHERE entry_id = p_entry_id;
  UPDATE public.delivery_entries
  SET helper_window_ends_at = p_ends_at,
      custody_version = custody_version + 1, updated_by = auth.uid()
  WHERE id = p_entry_id;
  INSERT INTO public.delivery_events (
    society_id, entry_id, action, actor_id, entry_version, result_reference
  ) VALUES (
    entry.society_id, entry.id,
    CASE WHEN p_ends_at IS NULL THEN 'helper_cancelled' ELSE 'helper_opened' END,
    auth.uid(), entry.custody_version + 1, p_request_id
  );
  RETURN jsonb_build_object(
    'pickupNumber', replacement, 'helperEndsAt', p_ends_at
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.delivery_record_share(
  p_entry_id uuid,
  p_channel text,
  p_request_id text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE entry public.delivery_entries;
BEGIN
  PERFORM private.delivery_expire_helper(p_entry_id);
  SELECT * INTO entry FROM public.delivery_entries
  WHERE id = p_entry_id AND custody_format_version = 1
    AND status = 'left_at_gate' FOR UPDATE;
  IF NOT FOUND OR p_channel NOT IN ('native', 'copy')
     OR NOT EXISTS (
       SELECT 1 FROM public.delivery_household_members AS member
       JOIN public.memberships AS membership ON membership.id = member.membership_id
       JOIN public.delivery_pickups AS pickup ON pickup.entry_id = member.entry_id
       WHERE member.entry_id = entry.id
         AND member.user_id = auth.uid() AND member.eligible
         AND membership.status = 'active' AND pickup.helper_ends_at > now()
     ) THEN
    RAISE EXCEPTION 'Pickup sharing is not available.' USING ERRCODE = '42501';
  END IF;
  INSERT INTO public.delivery_events (
    society_id, entry_id, action, actor_id, entry_version, result_reference
  ) VALUES (
    entry.society_id, entry.id, 'share_opened', auth.uid(),
    entry.custody_version, p_request_id
  );
  RETURN jsonb_build_object('sharedAt', now(), 'channel', p_channel);
END;
$$;

CREATE OR REPLACE FUNCTION public.delivery_verify_pickup(
  p_actor_id uuid,
  p_guard_id uuid,
  p_session_digest text,
  p_society_id uuid,
  p_desk_id uuid,
  p_unit_id uuid,
  p_number text,
  p_entry_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  entry public.delivery_entries;
  pickup public.delivery_pickups;
  handle text;
BEGIN
  IF NOT private.delivery_guard_allowed(
    p_actor_id, p_society_id, p_guard_id
  ) OR char_length(COALESCE(p_session_digest, '')) < 32
    OR p_number !~ '^[0-9]{6}$' THEN
    RAISE EXCEPTION 'Pickup access is not available.' USING ERRCODE = '42501';
  END IF;
  SELECT delivery.*
  INTO entry
  FROM public.delivery_entries AS delivery
  JOIN public.delivery_pickups AS parcel ON parcel.entry_id = delivery.id
  WHERE delivery.society_id = p_society_id
    AND delivery.unit_id = p_unit_id
    AND delivery.current_desk_id = p_desk_id
    AND delivery.status = 'left_at_gate'
    AND (p_entry_id IS NULL OR delivery.id = p_entry_id)
    AND parcel.pickup_number = p_number
  FOR UPDATE OF delivery, parcel;
  IF NOT FOUND THEN
    UPDATE public.delivery_pickups
    SET failure_count = least(3, failure_count + 1),
        locked_at = CASE WHEN failure_count >= 2 THEN now() ELSE locked_at END,
        updated_at = now()
    WHERE society_id = p_society_id
      AND entry_id IN (
        SELECT entry.id FROM public.delivery_entries AS entry
        WHERE entry.society_id = p_society_id
          AND entry.unit_id = p_unit_id
          AND (p_entry_id IS NULL OR entry.id = p_entry_id)
          AND entry.status = 'left_at_gate'
      );
    RETURN jsonb_build_object(
      'valid', false,
      'locked', EXISTS (
        SELECT 1 FROM public.delivery_pickups
        WHERE society_id = p_society_id
          AND entry_id IN (
            SELECT entry.id FROM public.delivery_entries AS entry
            WHERE entry.society_id = p_society_id
              AND entry.unit_id = p_unit_id
              AND (p_entry_id IS NULL OR entry.id = p_entry_id)
              AND entry.status = 'left_at_gate'
          )
          AND failure_count >= 3
      )
    );
  END IF;
  SELECT * INTO pickup FROM public.delivery_pickups
  WHERE entry_id = entry.id FOR UPDATE;
  PERFORM private.delivery_expire_helper(entry.id);
  SELECT * INTO pickup FROM public.delivery_pickups WHERE entry_id = entry.id;
  IF pickup.failure_count >= 3 OR pickup.locked_at IS NOT NULL THEN
    RAISE EXCEPTION 'The package is locked; a household member must replace the number.'
      USING ERRCODE = '54000';
  END IF;
  IF NOT private.delivery_household_current(entry.id) THEN
    RAISE EXCEPTION 'Household access changed; refresh.' USING ERRCODE = '23514';
  END IF;
  handle := encode(extensions.gen_random_bytes(32), 'hex');
  INSERT INTO public.delivery_pickup_checks (
    society_id, entry_id, guard_id, session_digest, entry_version,
    generation, desk_id, handle_digest, expires_at
  ) VALUES (
    entry.society_id, entry.id, p_guard_id, p_session_digest,
    entry.custody_version, pickup.generation, p_desk_id,
    encode(extensions.digest(handle, 'sha256'), 'hex'), now() + interval '2 minutes'
  );
  RETURN jsonb_build_object(
    'valid', true,
    'entryId', entry.id,
    'unitId', entry.unit_id,
    'reference', entry.physical_reference,
    'shelfId', entry.current_shelf_id,
    'version', entry.custody_version,
    'generation', pickup.generation,
    'handle', handle,
    'expiresAt', now() + interval '2 minutes',
    'helperActive', pickup.helper_ends_at > now(),
    'members', (
      SELECT jsonb_agg(
        jsonb_build_object('id', member.user_id, 'name', profile.full_name)
        ORDER BY profile.full_name
      )
      FROM public.delivery_household_members AS member
      JOIN public.profiles AS profile ON profile.id = member.user_id
      JOIN public.unit_occupants AS occupant ON occupant.id = member.occupant_id
      WHERE member.entry_id = entry.id AND member.eligible
        AND occupant.status = 'active'
    )
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.delivery_confirm_pickup(
  p_actor_id uuid,
  p_guard_id uuid,
  p_session_digest text,
  p_handle text,
  p_reference_checked boolean,
  p_collector_id uuid,
  p_other_name text,
  p_client_request_id uuid,
  p_request_id text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  check_row public.delivery_pickup_checks;
  entry public.delivery_entries;
  pickup public.delivery_pickups;
  collector text;
  existing jsonb;
BEGIN
  SELECT jsonb_build_object(
    'entryId', event.entry_id, 'status', 'collected',
    'alreadyRecorded', true, 'recordedAt', event.created_at
  ) INTO existing
  FROM public.delivery_events AS event
  WHERE event.client_request_id = p_client_request_id
    AND event.action = 'collected';
  IF existing IS NOT NULL THEN RETURN existing; END IF;
  SELECT * INTO check_row FROM public.delivery_pickup_checks
  WHERE handle_digest = encode(
    extensions.digest(COALESCE(p_handle, ''), 'sha256'), 'hex'
  )
  FOR UPDATE;
  IF NOT FOUND OR check_row.consumed_at IS NOT NULL
     OR check_row.expires_at <= now()
     OR check_row.guard_id <> p_guard_id
     OR check_row.session_digest <> p_session_digest
     OR NOT private.delivery_guard_allowed(
       p_actor_id, check_row.society_id, p_guard_id
     ) THEN
    SELECT jsonb_build_object(
      'entryId', event.entry_id, 'status', 'collected',
      'alreadyRecorded', true, 'recordedAt', event.created_at
    ) INTO existing
    FROM public.delivery_events AS event
    WHERE event.client_request_id = p_client_request_id
      AND event.action = 'collected';
    IF existing IS NOT NULL THEN RETURN existing; END IF;
    RAISE EXCEPTION 'The pickup confirmation expired.' USING ERRCODE = '23514';
  END IF;
  SELECT * INTO entry FROM public.delivery_entries
  WHERE id = check_row.entry_id FOR UPDATE;
  SELECT * INTO pickup FROM public.delivery_pickups
  WHERE entry_id = check_row.entry_id FOR UPDATE;
  PERFORM private.delivery_expire_helper(check_row.entry_id);
  SELECT * INTO pickup FROM public.delivery_pickups
  WHERE entry_id = check_row.entry_id FOR UPDATE;
  SELECT * INTO entry FROM public.delivery_entries
  WHERE id = check_row.entry_id FOR UPDATE;
  IF p_reference_checked IS NOT TRUE
     OR entry.status <> 'left_at_gate'
     OR entry.custody_version <> check_row.entry_version
     OR entry.current_desk_id <> check_row.desk_id
     OR pickup.generation <> check_row.generation
     OR NOT private.delivery_household_current(entry.id)
     OR EXISTS (
       SELECT 1 FROM public.delivery_cases AS delivery_case
       WHERE delivery_case.entry_id = entry.id
         AND delivery_case.state <> 'resolved'
     ) THEN
    RAISE EXCEPTION 'The pickup changed; reload and verify again.'
      USING ERRCODE = '23514';
  END IF;
  IF p_collector_id IS NOT NULL THEN
    SELECT profile.full_name INTO collector
    FROM public.delivery_household_members AS member
    JOIN public.profiles AS profile ON profile.id = member.user_id
    JOIN public.unit_occupants AS occupant ON occupant.id = member.occupant_id
    WHERE member.entry_id = entry.id AND member.user_id = p_collector_id
      AND member.eligible AND occupant.status = 'active';
    IF collector IS NULL THEN
      RAISE EXCEPTION 'Choose an eligible collector.' USING ERRCODE = '22023';
    END IF;
  ELSIF pickup.helper_ends_at > now()
    AND char_length(btrim(COALESCE(p_other_name, ''))) BETWEEN 1 AND 120 THEN
    collector := btrim(p_other_name);
  ELSE
    RAISE EXCEPTION 'A collector is required.' USING ERRCODE = '22023';
  END IF;

  UPDATE public.delivery_pickup_checks
  SET consumed_at = now() WHERE id = check_row.id;
  UPDATE public.delivery_entries
  SET status = 'collected', collected_at = now(), collected_by = p_actor_id,
      collected_choice = CASE
        WHEN p_collector_id IS NULL THEN 'other' ELSE 'member' END,
      collector_name = collector, updated_by = p_actor_id,
      custody_version = custody_version + 1
  WHERE id = entry.id
  RETURNING * INTO entry;
  INSERT INTO public.delivery_events (
    society_id, entry_id, action, actor_id, guard_id, entry_version,
    client_request_id, result_reference
  ) VALUES (
    entry.society_id, entry.id, 'collected', p_actor_id, p_guard_id,
    entry.custody_version, p_client_request_id, p_request_id
  );
  DELETE FROM public.delivery_pickups WHERE entry_id = entry.id;
  DELETE FROM public.delivery_pickup_number_history WHERE entry_id = entry.id;
  RETURN jsonb_build_object(
    'entryId', entry.id, 'unitId', entry.unit_id,
    'reference', entry.physical_reference, 'status', entry.status,
    'collectorName', collector, 'collectedAt', entry.collected_at,
    'alreadyRecorded', false
  );
END;
$$;

REVOKE ALL ON FUNCTION public.delivery_household_package(uuid)
  FROM PUBLIC, anon, service_role;
REVOKE ALL ON FUNCTION public.delivery_household_packages()
  FROM PUBLIC, anon, service_role;
REVOKE ALL ON FUNCTION public.delivery_replace_number(uuid, text)
  FROM PUBLIC, anon, service_role;
REVOKE ALL ON FUNCTION public.delivery_set_helper(uuid, timestamptz, text)
  FROM PUBLIC, anon, service_role;
REVOKE ALL ON FUNCTION public.delivery_record_share(uuid, text, text)
  FROM PUBLIC, anon, service_role;
REVOKE ALL ON FUNCTION public.delivery_verify_pickup(
  uuid, uuid, text, uuid, uuid, uuid, text, uuid
) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.delivery_confirm_pickup(
  uuid, uuid, text, text, boolean, uuid, text, uuid, text
) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.delivery_household_package(uuid)
  TO authenticated;
GRANT EXECUTE ON FUNCTION public.delivery_household_packages()
  TO authenticated;
GRANT EXECUTE ON FUNCTION public.delivery_replace_number(uuid, text)
  TO authenticated;
GRANT EXECUTE ON FUNCTION public.delivery_set_helper(uuid, timestamptz, text)
  TO authenticated;
GRANT EXECUTE ON FUNCTION public.delivery_record_share(uuid, text, text)
  TO authenticated;
GRANT EXECUTE ON FUNCTION public.delivery_verify_pickup(
  uuid, uuid, text, uuid, uuid, uuid, text, uuid
) TO service_role;
GRANT EXECUTE ON FUNCTION public.delivery_confirm_pickup(
  uuid, uuid, text, text, boolean, uuid, text, uuid, text
) TO service_role;
