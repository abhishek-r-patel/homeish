-- Keep the P67 domestic staff fixture linked to the named A-01B demo unit.

ALTER FUNCTION private.demo_repair_operations_records(jsonb)
  RENAME TO demo_repair_operations_records_before_gate_seed_fix;

REVOKE ALL ON FUNCTION private.demo_repair_operations_records_before_gate_seed_fix(
  jsonb
) FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION private.demo_repair_operations_records(
  p_society jsonb
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
#variable_conflict use_variable
DECLARE
  admin_id uuid;
  gate_staff_id uuid;
  target_unit_id uuid;
  society_id uuid := (p_society ->> 'societyId')::uuid;
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM public.societies AS society
    WHERE society.id = society_id
      AND society.is_demo
      AND society.slug = 'green-meadows'
  ) THEN
    RETURN;
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.staff_members AS staff
    WHERE staff.society_id = society_id
      AND (
        staff.staff_code = 'B1C2D3E4F5'
        OR (staff.staff_type = 'domestic' AND staff.phone = '9000000902')
      )
  ) THEN
    PERFORM private.demo_repair_operations_records_before_gate_seed_fix(
      p_society
    );
  END IF;

  SELECT profile.id
  INTO admin_id
  FROM public.profiles AS profile
  JOIN public.memberships AS membership
    ON membership.society_id = society_id
   AND membership.user_id = profile.id
  WHERE profile.email =
    'admin.green-meadows@demo.homeish.invalid'::extensions.citext
    AND membership.roles @> ARRAY['admin']::text[]
  LIMIT 1;

  SELECT staff.id
  INTO gate_staff_id
  FROM public.staff_members AS staff
  WHERE staff.society_id = society_id
    AND staff.staff_code = 'B1C2D3E4F5'
  LIMIT 1;

  SELECT unit.id
  INTO target_unit_id
  FROM public.units AS unit
  WHERE unit.society_id = society_id
    AND unit.number = 'A-01B'
    AND unit.active
  LIMIT 1;

  IF admin_id IS NULL OR gate_staff_id IS NULL OR target_unit_id IS NULL THEN
    RETURN;
  END IF;

  UPDATE public.staff_unit_links AS link
  SET status = 'inactive',
      decided_by = admin_id,
      decided_at = clock_timestamp()
  WHERE link.society_id = society_id
    AND link.staff_id = gate_staff_id
    AND link.unit_id <> target_unit_id
    AND link.status = 'active';

  UPDATE public.staff_unit_links AS link
  SET status = 'active',
      decided_by = admin_id,
      decided_at = clock_timestamp()
  WHERE link.society_id = society_id
    AND link.staff_id = gate_staff_id
    AND link.unit_id = target_unit_id
    AND link.status IS DISTINCT FROM 'active';

  IF NOT EXISTS (
    SELECT 1
    FROM public.staff_unit_links AS link
    WHERE link.society_id = society_id
      AND link.staff_id = gate_staff_id
      AND link.unit_id = target_unit_id
  ) THEN
    INSERT INTO public.staff_unit_links (
      society_id,
      staff_id,
      unit_id,
      status,
      created_by,
      decided_by,
      decided_at
    )
    VALUES (
      society_id,
      gate_staff_id,
      target_unit_id,
      'active',
      admin_id,
      admin_id,
      clock_timestamp()
    );
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION private.demo_repair_operations_records(jsonb)
  FROM PUBLIC, anon, authenticated, service_role;

DO $$
DECLARE
  demo_society record;
BEGIN
  FOR demo_society IN
    SELECT pg_catalog.jsonb_build_object(
      'societyId', society.id,
      'slug', society.slug
    ) AS value
    FROM public.societies AS society
    WHERE society.is_demo
  LOOP
    PERFORM private.demo_repair_operations_records(demo_society.value);
  END LOOP;
END;
$$;
