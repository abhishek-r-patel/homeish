-- Add synthetic resident-operations records for the full Green Meadows demo.
CREATE FUNCTION private.demo_seed_operations_records(
  p_society jsonb,
  p_reset_day date
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
#variable_conflict use_variable
DECLARE
  admin_id uuid;
  admin_membership_id uuid;
  amenity_id uuid;
  anchor timestamptz := p_reset_day::timestamp AT TIME ZONE 'Asia/Kolkata';
  block_id uuid;
  contract_id uuid;
  first_guard_id uuid;
  first_unit_id uuid := (p_society -> 'unitIds' ->> 0)::uuid;
  hk_item_id uuid;
  notice_id uuid;
  resident_id uuid;
  resident_membership_id uuid;
  slot_id uuid;
  society_id uuid := (p_society ->> 'societyId')::uuid;
  society_slug text := p_society ->> 'slug';
  staff_id uuid;
  second_unit_id uuid := (p_society -> 'unitIds' ->> 1)::uuid;
BEGIN
  IF p_society ->> 'slug' <> 'green-meadows' THEN
    RETURN;
  END IF;

  SELECT profile.id, membership.id
  INTO admin_id, admin_membership_id
  FROM public.profiles AS profile
  JOIN public.memberships AS membership
    ON membership.society_id = (society_id)
   AND membership.user_id = profile.id
  WHERE profile.email =
    'admin.green-meadows@demo.homeish.invalid'::extensions.citext
    AND membership.roles @> ARRAY['admin']::text[];

  SELECT profile.id, membership.id
  INTO resident_id, resident_membership_id
  FROM public.profiles AS profile
  JOIN public.memberships AS membership
    ON membership.society_id = (society_id)
   AND membership.user_id = profile.id
  WHERE profile.email =
    'resident-owner.green-meadows@demo.homeish.invalid'::extensions.citext;

  SELECT guard.id INTO first_guard_id
  FROM public.guard_roster AS guard
  WHERE guard.society_id = (society_id)
  ORDER BY guard.name
  LIMIT 1;
  SELECT block.id INTO block_id
  FROM public.blocks AS block
  WHERE block.society_id = (society_id)
  ORDER BY block.name
  LIMIT 1;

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
  VALUES
    (
      society_id,
      'A0B1C2D3E4',
      'society',
      'Demo Maintenance Worker',
      '9000000900',
      'Maintenance',
      true,
      'active',
      admin_id,
      admin_id
    ),
    (
      society_id,
      'F5A6B7C8D9',
      'domestic',
      'Demo House Helper',
      '9000000901',
      'House help',
      false,
      'blocked',
      admin_id,
      admin_id
    );
    SELECT staff.id INTO staff_id
    FROM public.staff_members AS staff
    WHERE staff.society_id = (society_id)
      AND staff.full_name = 'Demo Maintenance Worker';

  INSERT INTO public.staff_unit_links (
    society_id,
    staff_id,
    unit_id,
    status,
    created_by,
    decided_by,
    decided_at
  )
  SELECT
    society_id,
    staff_id,
    unit.id,
    state.value,
    admin_id,
    CASE WHEN state.value = 'pending' THEN NULL ELSE admin_id END,
    CASE WHEN state.value = 'pending' THEN NULL
      ELSE anchor - interval '1 day' END
  FROM (VALUES
    ('pending', 'A-01A'),
    ('active', 'A-01B'),
    ('rejected', 'A-02A'),
    ('inactive', 'A-02B')
  ) AS state(value, unit_number)
  JOIN public.units AS unit
    ON unit.society_id = (society_id)
   AND unit.number = state.unit_number;

  INSERT INTO public.staff_shift_attendance (
    society_id,
    staff_id,
    attendance_date,
    status,
    marked_by
  )
  SELECT
    society_id,
    staff_id,
    (anchor - (attendance.day_offset || ' days')::interval)::date,
    attendance.status,
    admin_id
  FROM (VALUES
    (1, 'present'),
    (2, 'absent'),
    (3, 'leave')
  ) AS attendance(day_offset, status);

  INSERT INTO public.housekeeping_items (
    society_id,
    name,
    unit_of_measure,
    category,
    minimum_stock,
    active,
    created_by,
    updated_by
  )
  VALUES (
    society_id,
    'Demo Floor Cleaner',
    'litres',
    'cleaning',
    4,
    true,
    admin_id,
    admin_id
  )
  RETURNING id INTO hk_item_id;

  INSERT INTO public.housekeeping_items (
    society_id,
    name,
    unit_of_measure,
    category,
    minimum_stock,
    active,
    created_by,
    updated_by
  )
  VALUES (
    society_id,
    'Demo Retired Mop',
    'pieces',
    'tools',
    1,
    false,
    admin_id,
    admin_id
  );

  INSERT INTO public.housekeeping_transactions (
    society_id,
    item_id,
    kind,
    quantity,
    effective_date,
    vendor,
    purpose,
    cost_paise,
    created_by,
    client_request_id
  )
  VALUES
    (
      society_id,
      hk_item_id,
      'in',
      20,
      (anchor - interval '20 days')::date,
      'Demo Cleaning Supplies',
      NULL,
      24000,
      admin_id,
      gen_random_uuid()
    ),
    (
      society_id,
      hk_item_id,
      'out',
      -6,
      (anchor - interval '10 days')::date,
      NULL,
      'Synthetic weekly cleaning',
      NULL,
      admin_id,
      gen_random_uuid()
    ),
    (
      society_id,
      hk_item_id,
      'adjustment',
      -1,
      (anchor - interval '2 days')::date,
      NULL,
      'Synthetic damaged pack',
      NULL,
      admin_id,
      gen_random_uuid()
    );

  INSERT INTO public.amc_contracts (
    society_id,
    asset_label,
    vendor_name,
    vendor_contact,
    start_date,
    end_date,
    cost_paise,
    payment_terms,
    visit_frequency,
    created_by,
    updated_by,
    client_request_id
  )
  SELECT
    society_id,
    contract_label,
    'Demo Lift Services',
    'demo-vendor@homeish.invalid',
    (anchor + start_offset * interval '1 month')::date,
    (anchor + end_offset * interval '1 month')::date,
    180000,
    'Quarterly',
    'Monthly',
    admin_id,
    admin_id,
    gen_random_uuid()
  FROM (VALUES
    ('Expired demo lift', -14, -2),
    ('Current demo lift', -3, 9),
    ('Upcoming demo lift', 2, 14)
  ) AS item(contract_label, start_offset, end_offset);

  SELECT contract.id INTO contract_id
  FROM public.amc_contracts AS contract
  WHERE contract.society_id = (society_id)
    AND contract.asset_label = 'Current demo lift';

  INSERT INTO public.amc_visits (
    society_id,
    contract_id,
    visit_date,
    summary,
    technician,
    created_by,
    updated_by,
    client_request_id
  )
  VALUES (
    society_id,
    contract_id,
    (anchor - interval '15 days')::date,
    'Synthetic routine inspection completed.',
    'Demo Technician',
    admin_id,
    admin_id,
    gen_random_uuid()
  );

  INSERT INTO public.notices (
    society_id,
    created_at,
    created_by,
    updated_by,
    title,
    body,
    audience,
    pinned,
    expires_at,
    status,
    client_request_id
  )
  VALUES (
    society_id,
    anchor - interval '2 days',
    admin_id,
    admin_id,
    'Demo water-tank maintenance',
    'Synthetic notice for the scheduled maintenance window.',
    'all',
    true,
    anchor + interval '7 days',
    'published',
    gen_random_uuid()
  )
  RETURNING id INTO notice_id;

  INSERT INTO public.notice_reads (society_id, notice_id, user_id, read_at)
  VALUES (
    society_id,
    notice_id,
    resident_id,
    anchor - interval '1 day'
  );

  INSERT INTO public.notices (
    society_id,
    created_at,
    created_by,
    updated_by,
    title,
    body,
    audience,
    expires_at,
    status,
    withdrawn_at,
    withdrawn_by,
    client_request_id
  )
  VALUES (
    society_id,
    anchor - interval '20 days',
    admin_id,
    admin_id,
    'डेमो हटाई गई सूचना',
    'डेमो डेटा के लिए हटाई गई सूचना।',
    'blocks',
    anchor + interval '5 days',
    'withdrawn',
    anchor - interval '18 days',
    admin_id,
    gen_random_uuid()
  )
  RETURNING id INTO notice_id;

  INSERT INTO public.notice_blocks (society_id, notice_id, block_id)
  VALUES (society_id, notice_id, block_id);

  INSERT INTO public.amenities (
    society_id,
    name,
    capacity,
    fee_paise,
    rules,
    created_by,
    updated_by,
    client_request_id
  )
  VALUES (
    society_id,
    'Demo Clubhouse',
    60,
    0,
    'Leave the synthetic space as you found it.',
    admin_id,
    admin_id,
    gen_random_uuid()
  )
  RETURNING id INTO amenity_id;

  INSERT INTO public.amenity_slots (
    society_id,
    amenity_id,
    weekday,
    starts_local,
    ends_local
  )
  VALUES (
    society_id,
    amenity_id,
    extract(dow FROM anchor)::smallint,
    '18:00',
    '20:00'
  )
  RETURNING id INTO slot_id;

  INSERT INTO public.amenity_bookings (
    society_id,
    amenity_id,
    slot_id,
    unit_id,
    booked_by,
    starts_at,
    ends_at,
    amenity_name,
    capacity,
    guest_count,
    fee_paise,
    rules_snapshot,
    rules_accepted,
    status,
    cancelled_at,
    cancelled_by,
    cancel_reason,
    created_at,
    client_request_id
  )
  VALUES
    (
      society_id,
      amenity_id,
      slot_id,
      first_unit_id,
      resident_id,
      anchor + interval '3 days' + interval '18 hours',
      anchor + interval '3 days' + interval '20 hours',
      'Demo Clubhouse',
      60,
      12,
      0,
      'Leave the synthetic space as you found it.',
      true,
      'confirmed',
      NULL,
      NULL,
      NULL,
      anchor - interval '2 days',
      gen_random_uuid()
    ),
    (
      society_id,
      amenity_id,
      slot_id,
      second_unit_id,
      resident_id,
      anchor + interval '10 days' + interval '18 hours',
      anchor + interval '10 days' + interval '20 hours',
      'Demo Clubhouse',
      60,
      8,
      0,
      'Leave the synthetic space as you found it.',
      true,
      'cancelled',
      anchor - interval '1 day',
      resident_id,
      'Synthetic schedule change',
      anchor - interval '3 days',
      gen_random_uuid()
    );

  INSERT INTO public.directory_preferences (
    society_id,
    membership_id,
    name_visible,
    unit_visible,
    phone_visible,
    updated_by
  )
  VALUES (
    society_id,
    resident_membership_id,
    false,
    true,
    false,
    resident_id
  );

  INSERT INTO public.directory_vehicles (
    society_id,
    unit_id,
    membership_id,
    vehicle_type,
    registration_number,
    tag_number,
    status,
    verified_at,
    verified_by,
    client_request_id,
    created_by,
    updated_by
  )
  VALUES
    (
      society_id,
      first_unit_id,
      resident_membership_id,
      'car',
      'KADEMO0001',
      'D1',
      'active',
      anchor - interval '30 days',
      admin_id,
      gen_random_uuid(),
      resident_id,
      resident_id
    ),
    (
      society_id,
      first_unit_id,
      resident_membership_id,
      'two_wheeler',
      'KADEMO0002',
      'D2',
      'inactive',
      NULL,
      NULL,
      gen_random_uuid(),
      resident_id,
      resident_id
    );

  INSERT INTO public.directory_emergency_contacts (
    society_id,
    unit_id,
    membership_id,
    full_name,
    relationship,
    phone,
    status,
    client_request_id,
    created_by,
    updated_by
  )
  VALUES
    (
      society_id,
      first_unit_id,
      resident_membership_id,
      'Demo Emergency Contact',
      'Relative',
      '9000000902',
      'active',
      gen_random_uuid(),
      resident_id,
      resident_id
    ),
    (
      society_id,
      first_unit_id,
      resident_membership_id,
      'Demo Old Emergency Contact',
      'Friend',
      '9000000903',
      'inactive',
      gen_random_uuid(),
      resident_id,
      resident_id
    );
END;
$$;

REVOKE ALL ON FUNCTION private.demo_seed_operations_records(jsonb, date)
  FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.demo_seed_apply(
  p_reset_day date,
  p_request_trace text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  green_meadows jsonb;
  gulmohar jsonb;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'Demo seed requires service role.' USING ERRCODE = '42501';
  END IF;
  IF p_reset_day IS NULL
    OR p_request_trace IS NULL
    OR char_length(p_request_trace) NOT BETWEEN 1 AND 120
  THEN
    RAISE EXCEPTION 'A reset day and request trace are required.'
      USING ERRCODE = '22023';
  END IF;
  IF EXISTS (
    SELECT 1
    FROM public.societies
    WHERE is_demo
  ) THEN
    RAISE EXCEPTION 'Demo societies already exist; reset them before seeding.'
      USING ERRCODE = '23505';
  END IF;

  green_meadows := private.demo_seed_base_society(
    'Green Meadows Residency',
    'green-meadows',
    'Bangalore',
    50,
    true,
    'en',
    'individual',
    p_reset_day
  );
  gulmohar := private.demo_seed_base_society(
    'Gulmohar Apartments',
    'gulmohar',
    'Pune',
    30,
    false,
    'hi',
    'shared',
    p_reset_day
  );

  PERFORM private.demo_seed_mvp_records(green_meadows, p_reset_day);
  PERFORM private.demo_seed_mvp_records(gulmohar, p_reset_day);
  PERFORM private.demo_seed_operations_records(green_meadows, p_reset_day);

  RETURN pg_catalog.jsonb_build_object(
    'greenMeadows', green_meadows,
    'gulmohar', gulmohar,
    'resetDay', p_reset_day,
    'requestTrace', p_request_trace
  );
END;
$$;

REVOKE ALL ON FUNCTION public.demo_seed_apply(date, text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.demo_seed_apply(date, text)
  TO service_role;
