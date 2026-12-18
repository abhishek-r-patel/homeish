-- Provide repeatable synthetic parcel fixtures only through the guarded demo system.
CREATE OR REPLACE FUNCTION private.demo_delivery_custody_seed(
  p_society_id uuid,
  p_created_by uuid
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_unit_id uuid;
  v_resident_id uuid;
  v_occupancy_id uuid;
  v_guard_id uuid;
  v_entry_id uuid;
  v_desk_id uuid;
  v_shelf_id uuid;
BEGIN
  SELECT unit.id, membership.user_id, occupant.id
  INTO v_unit_id, v_resident_id, v_occupancy_id
  FROM public.units AS unit
  JOIN public.unit_occupants AS occupant ON occupant.unit_id = unit.id
  JOIN public.memberships AS membership ON membership.id = occupant.membership_id
  WHERE unit.society_id = p_society_id
    AND occupant.status = 'active' AND membership.status = 'active'
  ORDER BY unit.number, occupant.created_at
  LIMIT 1;
  IF v_unit_id IS NULL OR v_resident_id IS NULL THEN RETURN 0; END IF;
  SELECT guard.id INTO v_guard_id FROM public.guard_roster AS guard
  WHERE guard.society_id = p_society_id AND guard.active
  ORDER BY guard.created_at LIMIT 1;
  IF v_guard_id IS NULL THEN RETURN 0; END IF;
  INSERT INTO public.delivery_custody_cutovers (society_id, activated_by)
  VALUES (p_society_id, p_created_by)
  ON CONFLICT (society_id) DO NOTHING;
  INSERT INTO public.delivery_desks (society_id, name)
  VALUES (p_society_id, 'Main Gate')
  ON CONFLICT (society_id, lower(btrim(name))) WHERE archived_at IS NULL
  DO UPDATE SET updated_at = excluded.updated_at
  RETURNING id INTO v_desk_id;
  INSERT INTO public.delivery_shelves (society_id, desk_id, name)
  VALUES (p_society_id, v_desk_id, 'General')
  ON CONFLICT (society_id, desk_id, lower(btrim(name))) WHERE archived_at IS NULL
  DO UPDATE SET updated_at = excluded.updated_at
  RETURNING id INTO v_shelf_id;
  INSERT INTO public.delivery_entries (
    society_id, created_by, updated_by, unit_id, company, delivery_type,
    status, client_request_id, decision_source, decided_at,
    handled_by_guard_id, received_at, current_desk_id, current_shelf_id,
    receiving_guard_id, physical_reference, received_condition,
    custody_format_version, custody_version
  ) VALUES (
    p_society_id, p_created_by, p_created_by, v_unit_id, 'Demo Parcel Co',
    'parcel', 'left_at_gate', gen_random_uuid(), 'preference', now(),
    v_guard_id, now() - interval '4 hours', v_desk_id, v_shelf_id, v_guard_id,
    'DEMO-' || upper(substr(gen_random_uuid()::text, 1, 6)), 'Sealed',
    1, 2
  ) RETURNING id INTO v_entry_id;
  PERFORM private.delivery_snapshot_household(p_society_id, v_entry_id);
  INSERT INTO public.delivery_pickups (
    entry_id, society_id, pickup_number
  ) VALUES (
    v_entry_id, p_society_id,
    lpad((100000 + floor(random() * 899999))::integer::text, 6, '0')
  );
  RETURN 1;
END;
$$;
REVOKE ALL ON FUNCTION private.demo_delivery_custody_seed(uuid, uuid)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.demo_delivery_custody_seed(uuid, uuid)
  TO service_role;

ALTER FUNCTION public.demo_seed_apply(date, text) SET SCHEMA private;
ALTER FUNCTION private.demo_seed_apply(date, text)
  RENAME TO demo_seed_apply_before_delivery_custody;

CREATE OR REPLACE FUNCTION private.demo_seed_delivery_custody()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  demo_society record;
  seeded integer := 0;
BEGIN
  FOR demo_society IN
    SELECT id, created_by FROM public.societies
    WHERE is_demo AND slug IN ('green-meadows', 'gulmohar')
  LOOP
    seeded := seeded + private.demo_delivery_custody_seed(
      demo_society.id, demo_society.created_by
    );
  END LOOP;
  RETURN seeded;
END;
$$;
REVOKE ALL ON FUNCTION private.demo_seed_delivery_custody()
  FROM PUBLIC, anon, authenticated, service_role;
CREATE FUNCTION public.demo_seed_apply(
  p_reset_day date,
  p_request_trace text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE result jsonb;
BEGIN
  result := private.demo_seed_apply_before_delivery_custody(
    p_reset_day, p_request_trace
  );
  PERFORM private.demo_seed_delivery_custody();
  RETURN result;
END;
$$;
REVOKE ALL ON FUNCTION public.demo_seed_apply(date, text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.demo_seed_apply(date, text) TO service_role;
REVOKE ALL ON FUNCTION private.demo_seed_apply_before_delivery_custody(date, text)
  FROM PUBLIC, anon, authenticated, service_role;
