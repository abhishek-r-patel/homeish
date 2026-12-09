-- Complete P67 audit details and repair the synthetic operational acceptance seed.

ALTER FUNCTION public.amenity_workspace(uuid, date)
  RENAME TO amenity_workspace_before_p67;

REVOKE ALL ON FUNCTION public.amenity_workspace_before_p67(uuid, date)
  FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION public.amenity_workspace(
  p_society_id uuid,
  p_date date
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
#variable_conflict use_variable
DECLARE
  workspace jsonb := public.amenity_workspace_before_p67(
    p_society_id,
    p_date
  );
BEGIN
  RETURN pg_catalog.jsonb_set(
    workspace,
    '{bookings}',
    COALESCE((
      SELECT pg_catalog.jsonb_agg(
        item.booking ||
        pg_catalog.jsonb_build_object(
          'cancelled_at', audit_booking.cancelled_at,
          'cancelled_by_name', cancelled_by.full_name
        )
        ORDER BY item.ordinality
      )
      FROM pg_catalog.jsonb_array_elements(
        COALESCE(workspace -> 'bookings', '[]'::jsonb)
      ) WITH ORDINALITY AS item(booking, ordinality)
      LEFT JOIN public.amenity_bookings AS audit_booking
        ON audit_booking.id = (item.booking ->> 'id')::uuid
       AND audit_booking.society_id = p_society_id
      LEFT JOIN public.profiles AS cancelled_by
        ON cancelled_by.id = audit_booking.cancelled_by
    ), '[]'::jsonb)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.amenity_workspace(uuid, date)
  FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.amenity_workspace(uuid, date)
  TO authenticated;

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
  second_unit_id uuid;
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

  SELECT unit.id
  INTO second_unit_id
  FROM public.units AS unit
  WHERE unit.society_id = society_id
    AND unit.active
  ORDER BY unit.block_id, unit.number
  OFFSET 1
  LIMIT 1;

  IF admin_id IS NULL OR second_unit_id IS NULL THEN
    RETURN;
  END IF;

  SELECT staff.id
  INTO gate_staff_id
  FROM public.staff_members AS staff
  WHERE staff.society_id = society_id
    AND (
      staff.staff_code = 'B1C2D3E4F5'
      OR (staff.staff_type = 'domestic' AND staff.phone = '9000000902')
    )
  ORDER BY (staff.staff_code = 'B1C2D3E4F5') DESC, staff.id
  LIMIT 1;

  IF gate_staff_id IS NULL THEN
    INSERT INTO public.staff_members (
      society_id,
      staff_code,
      staff_type,
      full_name,
      phone,
      job_role,
      police_verified,
      status,
      created_by,
      updated_by
    )
    VALUES (
      society_id,
      'B1C2D3E4F5',
      'domestic',
      'Demo Gate Helper',
      '9000000902',
      'Domestic help',
      true,
      'active',
      admin_id,
      admin_id
    )
    RETURNING id INTO gate_staff_id;
  ELSE
    UPDATE public.staff_members
    SET staff_code = 'B1C2D3E4F5',
        staff_type = 'domestic',
        full_name = 'Demo Gate Helper',
        job_role = 'Domestic help',
        police_verified = true,
        status = 'active',
        department = NULL,
        designation = NULL,
        employment_type = NULL,
        joining_date = NULL,
        weekly_off = NULL,
        employment_status = 'active',
        exit_date = NULL,
        updated_by = admin_id
    WHERE id = gate_staff_id
      AND society_id = society_id;
  END IF;

  UPDATE public.staff_unit_links AS link
  SET status = 'active',
      decided_by = admin_id,
      decided_at = clock_timestamp()
  WHERE link.society_id = society_id
    AND link.staff_id = gate_staff_id
    AND link.unit_id = second_unit_id;

  IF NOT FOUND THEN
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
      second_unit_id,
      'active',
      admin_id,
      admin_id,
      clock_timestamp()
    );
  END IF;

  UPDATE public.amenity_slots AS slot
  SET weekday = (
    SELECT extract(
      dow FROM (booking.starts_at AT TIME ZONE 'Asia/Kolkata')
    )::smallint
    FROM public.amenity_bookings AS booking
    JOIN public.amenities AS amenity
      ON amenity.society_id = booking.society_id
     AND amenity.id = booking.amenity_id
    WHERE booking.society_id = society_id
      AND booking.slot_id = slot.id
      AND booking.status = 'confirmed'
      AND amenity.name = 'Demo Clubhouse'
    ORDER BY booking.starts_at, booking.id
    LIMIT 1
  )
  WHERE EXISTS (
    SELECT 1
    FROM public.amenity_bookings AS booking
    JOIN public.amenities AS amenity
      ON amenity.society_id = booking.society_id
     AND amenity.id = booking.amenity_id
    WHERE booking.society_id = society_id
      AND booking.slot_id = slot.id
      AND booking.status = 'confirmed'
      AND amenity.name = 'Demo Clubhouse'
  );
END;
$$;

REVOKE ALL ON FUNCTION private.demo_repair_operations_records(jsonb)
  FROM PUBLIC, anon, authenticated, service_role;

ALTER FUNCTION private.demo_seed_operations_records(jsonb, date)
  RENAME TO demo_seed_operations_records_before_p67;

REVOKE ALL ON FUNCTION private.demo_seed_operations_records_before_p67(
  jsonb,
  date
)
  FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION private.demo_seed_operations_records(
  p_society jsonb,
  p_reset_day date
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  PERFORM private.demo_seed_operations_records_before_p67(
    p_society,
    p_reset_day
  );
  PERFORM private.demo_repair_operations_records(p_society);
END;
$$;

REVOKE ALL ON FUNCTION private.demo_seed_operations_records(jsonb, date)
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
