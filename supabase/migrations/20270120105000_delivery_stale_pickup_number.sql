-- Keep the stale-number failure path distinct from the PL/pgSQL entry record.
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
        SELECT delivery_entry.id
        FROM public.delivery_entries AS delivery_entry
        WHERE delivery_entry.society_id = p_society_id
          AND delivery_entry.unit_id = p_unit_id
          AND (p_entry_id IS NULL OR delivery_entry.id = p_entry_id)
          AND delivery_entry.status = 'left_at_gate'
      );
    RETURN jsonb_build_object(
      'valid', false,
      'locked', EXISTS (
        SELECT 1 FROM public.delivery_pickups
        WHERE society_id = p_society_id
          AND entry_id IN (
            SELECT delivery_entry.id
            FROM public.delivery_entries AS delivery_entry
            WHERE delivery_entry.society_id = p_society_id
              AND delivery_entry.unit_id = p_unit_id
              AND (p_entry_id IS NULL OR delivery_entry.id = p_entry_id)
              AND delivery_entry.status = 'left_at_gate'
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

REVOKE ALL ON FUNCTION public.delivery_verify_pickup(
  uuid, uuid, text, uuid, uuid, uuid, text, uuid
) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.delivery_verify_pickup(
  uuid, uuid, text, uuid, uuid, uuid, text, uuid
) TO service_role;
