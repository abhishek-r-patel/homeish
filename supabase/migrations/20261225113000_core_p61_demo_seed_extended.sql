-- Add representative states for the additional resident and operations modules.
CREATE FUNCTION private.demo_seed_extended_records(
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
  account_id uuid;
  admin_id uuid;
  admin_membership_id uuid;
  anchor timestamptz := p_reset_day::timestamp AT TIME ZONE 'Asia/Kolkata';
  asset_category_id uuid;
  category_id uuid;
  committee_id uuid;
  committee_membership_id uuid;
  document_id uuid;
  folder_id uuid;
  guard_id uuid;
  guard_user_id uuid;
  meter_id uuid;
  parking_allocation_id uuid;
  parking_request_id uuid;
  parking_slot_id uuid;
  provider_id uuid;
  rate_id uuid;
  resident_id uuid;
  resident_membership_id uuid;
  society_id uuid := (p_society ->> 'societyId')::uuid;
  unit_id uuid := (p_society -> 'unitIds' ->> 0)::uuid;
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

  SELECT profile.id, membership.id
  INTO committee_id, committee_membership_id
  FROM public.profiles AS profile
  JOIN public.memberships AS membership
    ON membership.society_id = (society_id)
   AND membership.user_id = profile.id
  WHERE profile.email =
    'committee-1.green-meadows@demo.homeish.invalid'::extensions.citext;

  SELECT guard.id, membership.user_id
  INTO guard_id, guard_user_id
  FROM public.guard_roster AS guard
  JOIN public.memberships AS membership
    ON membership.society_id = guard.society_id
   AND membership.id = guard.membership_id
  WHERE guard.society_id = (society_id)
  ORDER BY guard.name
  LIMIT 1;

  INSERT INTO public.expense_accounts (
    society_id,
    name,
    account_type,
    opening_balance_paise,
    opening_on,
    created_by,
    updated_by
  )
  VALUES (
    society_id,
    'Demo Operations Bank',
    'bank',
    5000000,
    (anchor - interval '12 months')::date,
    admin_id,
    admin_id
  )
  RETURNING id INTO account_id;

  INSERT INTO public.expense_categories (
    society_id,
    name,
    created_by,
    updated_by
  )
  VALUES (
    society_id,
    'Demo Repairs',
    admin_id,
    admin_id
  )
  RETURNING id INTO category_id;

  INSERT INTO public.expenses (
    society_id,
    account_id,
    category_id,
    spent_on,
    payee,
    amount_paise,
    payment_mode,
    reference,
    description,
    approval_required,
    status,
    decided_by,
    decided_at,
    decision_note,
    client_request_id,
    created_by,
    updated_by
  )
  VALUES
    (
      society_id,
      account_id,
      category_id,
      (anchor - interval '3 days')::date,
      'Demo Repair Supplier',
      75000,
      'bank',
      'DEMOBANK001',
      'Synthetic pending repair payment.',
      true,
      'pending_approval',
      NULL,
      NULL,
      NULL,
      gen_random_uuid(),
      committee_id,
      committee_id
    ),
    (
      society_id,
      account_id,
      category_id,
      (anchor - interval '12 days')::date,
      'Demo Plumbing Supplier',
      125000,
      'upi',
      'DEMOUPIEXP2',
      'Synthetic posted repair payment.',
      true,
      'posted',
      admin_id,
      anchor - interval '10 days',
      'Synthetic approval',
      gen_random_uuid(),
      committee_id,
      committee_id
    ),
    (
      society_id,
      account_id,
      category_id,
      (anchor - interval '18 days')::date,
      'Demo Electrical Supplier',
      98000,
      'bank',
      'DEMOEXP003',
      'Synthetic rejected repair payment.',
      true,
      'rejected',
      admin_id,
      anchor - interval '17 days',
      'Synthetic receipt was incomplete',
      gen_random_uuid(),
      committee_id,
      committee_id
    );

  INSERT INTO public.document_folders (
    society_id,
    name,
    audience,
    sort_order,
    created_by,
    updated_by
  )
  VALUES (
    society_id,
    'Demo Committee Files',
    'committee_admins',
    10,
    admin_id,
    admin_id
  )
  RETURNING id INTO folder_id;

  INSERT INTO public.documents (
    society_id,
    folder_id,
    title,
    description,
    client_request_id,
    created_by,
    updated_by
  )
  VALUES (
    society_id,
    folder_id,
    'Demo private committee brief',
    'Synthetic private file visible only to committee and administrators.',
    gen_random_uuid(),
    admin_id,
    admin_id
  )
  RETURNING id INTO document_id;

  INSERT INTO public.document_versions (
    society_id,
    document_id,
    version_number,
    path,
    file_name,
    content_type,
    size_bytes,
    note,
    created_by
  )
  VALUES (
    society_id,
    document_id,
    1,
    society_id || '/documents/' || document_id || '/demo-private.pdf',
    'demo-private.pdf',
    'application/pdf',
    2048,
    'Synthetic placeholder PDF metadata',
    admin_id
  );

  INSERT INTO storage.objects (
    bucket_id,
    name,
    metadata
  )
  VALUES (
    'document-files',
    society_id || '/documents/' || document_id || '/demo-private.pdf',
    pg_catalog.jsonb_build_object(
      'mimetype',
      'application/pdf',
      'size',
      2048,
      'synthetic',
      true
    )
  );

  INSERT INTO public.parking_slots (
    society_id,
    label,
    slot_type,
    location_note,
    client_request_id,
    created_by,
    updated_by
  )
  VALUES (
    society_id,
    'Demo Car Slot 1',
    'car',
    'Synthetic basement P1',
    gen_random_uuid(),
    admin_id,
    admin_id
  )
  RETURNING id INTO parking_slot_id;

  INSERT INTO public.parking_requests (
    society_id,
    unit_id,
    slot_type,
    note,
    status,
    client_request_id,
    created_by,
    closed_at,
    closed_by
  )
  VALUES
    (
      society_id,
      unit_id,
      'car',
      'Synthetic waiting request',
      'waiting',
      gen_random_uuid(),
      resident_id,
      NULL,
      NULL
    ),
    (
      society_id,
      unit_id,
      'ev',
      'Synthetic cancelled request',
      'cancelled',
      gen_random_uuid(),
      resident_id,
      anchor - interval '2 days',
      resident_id
    )
  ;

  INSERT INTO public.parking_allocations (
    society_id,
    slot_id,
    unit_id,
    started_at,
    started_by
  )
  VALUES (
    society_id,
    parking_slot_id,
    unit_id,
    anchor - interval '30 days',
    admin_id
  )
  RETURNING id INTO parking_allocation_id;

  INSERT INTO public.parking_requests (
    society_id,
    unit_id,
    slot_type,
    note,
    status,
    allocation_id,
    client_request_id,
    created_by,
    closed_at,
    closed_by
  )
  VALUES (
    society_id,
    unit_id,
    'two_wheeler',
    'Synthetic fulfilled request',
    'fulfilled',
    parking_allocation_id,
    gen_random_uuid(),
    resident_id,
    anchor - interval '29 days',
    admin_id
  );

  INSERT INTO public.sos_contacts (
    society_id,
    label,
    phone,
    sort_order,
    created_by,
    updated_by
  )
  VALUES (
    society_id,
    'Demo gate desk',
    '9000000999',
    1,
    guard_user_id,
    admin_id
  );

  INSERT INTO public.sos_alerts (
    society_id,
    unit_id,
    category,
    note,
    status,
    raised_role,
    raised_at,
    raised_by,
    acknowledged_at,
    acknowledged_by,
    closed_at,
    closed_by,
    close_reason,
    close_note,
    client_request_id
  )
  VALUES
    (
      society_id,
      unit_id,
      'medical',
      'Synthetic raised alert',
      'raised',
      'resident',
      anchor - interval '1 hour',
      resident_id,
      NULL,
      NULL,
      NULL,
      NULL,
      NULL,
      NULL,
      gen_random_uuid()
    ),
    (
      society_id,
      NULL,
      'security',
      'Synthetic acknowledged alert',
      'acknowledged',
      'guard',
      anchor - interval '2 hours',
      guard_user_id,
      anchor - interval '1 hour 55 minutes',
      committee_id,
      NULL,
      NULL,
      NULL,
      NULL,
      gen_random_uuid()
    ),
    (
      society_id,
      NULL,
      'fire',
      'Synthetic resolved alert',
      'closed',
      'guard',
      anchor - interval '2 days',
      guard_user_id,
      anchor - interval '2 days' + interval '5 minutes',
      guard_user_id,
      anchor - interval '2 days' + interval '30 minutes',
      admin_id,
      'resolved',
      NULL,
      gen_random_uuid()
    ),
    (
      society_id,
      (p_society -> 'unitIds' ->> 1)::uuid,
      'other',
      'Synthetic cancelled alert',
      'cancelled',
      'resident',
      anchor - interval '3 days',
      resident_id,
      NULL,
      NULL,
      anchor - interval '3 days' + interval '5 minutes',
      resident_id,
      'raised_by_mistake',
      NULL,
      gen_random_uuid()
    );

  INSERT INTO public.metering_meters (
    society_id,
    meter_type,
    scope,
    unit_id,
    label,
    serial_number,
    initial_reading,
    client_request_id,
    created_by,
    updated_by
  )
  VALUES (
    society_id,
    'water',
    'unit',
    unit_id,
    'Demo Water Meter 1',
    'DEMO-MTR-001',
    1000,
    gen_random_uuid(),
    admin_id,
    admin_id
  )
  RETURNING id INTO meter_id;

  INSERT INTO public.metering_rates (
    society_id,
    meter_type,
    rate_paise,
    client_request_id,
    created_by
  )
  VALUES (
    society_id,
    'water',
    250,
    gen_random_uuid(),
    admin_id
  )
  RETURNING id INTO rate_id;

  INSERT INTO public.metering_readings (
    society_id,
    meter_id,
    unit_id,
    reading_value,
    reading_date,
    source,
    status,
    previous_value,
    consumption,
    reviewed_at,
    reviewed_by,
    client_request_id,
    created_by
  )
  VALUES (
    society_id,
    meter_id,
    unit_id,
    1025,
    (anchor - interval '1 day')::date,
    'guard',
    'approved',
    1000,
    25,
    anchor - interval '12 hours',
    admin_id,
    gen_random_uuid(),
    admin_id
  );

  INSERT INTO public.metering_readings (
    society_id,
    meter_id,
    unit_id,
    reading_value,
    reading_date,
    source,
    status,
    client_request_id,
    created_by
  )
  VALUES (
    society_id,
    meter_id,
    unit_id,
    1030,
    p_reset_day,
    'admin',
    'pending',
    gen_random_uuid(),
    admin_id
  );

  INSERT INTO public.metering_readings (
    society_id,
    meter_id,
    unit_id,
    reading_value,
    reading_date,
    source,
    status,
    photo_path,
    photo_content_type,
    photo_size_bytes,
    rejection_reason,
    reviewed_at,
    reviewed_by,
    client_request_id,
    created_by
  )
  VALUES (
    society_id,
    meter_id,
    unit_id,
    999,
    (anchor - interval '2 days')::date,
    'resident',
    'rejected',
    society_id || '/meter-readings/demo-rejected.jpg',
    'image/jpeg',
    1024,
    'Synthetic photo did not match the meter',
    anchor - interval '1 day',
    admin_id,
    gen_random_uuid(),
    resident_id
  );

  INSERT INTO public.asset_categories (
    society_id,
    name,
    client_request_id,
    created_by,
    updated_by
  )
  VALUES (
    society_id,
    'Demo Lifts',
    gen_random_uuid(),
    admin_id,
    admin_id
  )
  RETURNING id INTO asset_category_id;

  INSERT INTO public.assets (
    society_id,
    category_id,
    name,
    location,
    status,
    notes,
    client_request_id,
    created_by,
    updated_by
  )
  VALUES
    (
      society_id,
      asset_category_id,
      'Demo Lift Active',
      'Block A',
      'active',
      'Synthetic active asset',
      gen_random_uuid(),
      admin_id,
      admin_id
    ),
    (
      society_id,
      asset_category_id,
      'Demo Lift Repair',
      'Block B',
      'under_repair',
      'Synthetic repair asset',
      gen_random_uuid(),
      admin_id,
      admin_id
    ),
    (
      society_id,
      asset_category_id,
      'Demo Lift Retired',
      'Block C',
      'retired',
      'Synthetic retired asset',
      gen_random_uuid(),
      admin_id,
      admin_id
    );

  INSERT INTO public.home_services_providers (
    society_id,
    name,
    service_type,
    phone,
    area,
    notes,
    origin,
    status,
    review_reason,
    reviewed_at,
    reviewed_by,
    client_request_id,
    created_by,
    updated_by
  )
  VALUES
    (
      society_id,
      'Demo Approved Plumber',
      'plumber',
      '9000000904',
      'Bangalore',
      'Synthetic approved provider',
      'admin',
      'approved',
      NULL,
      NULL,
      NULL,
      gen_random_uuid(),
      admin_id,
      admin_id
    ),
    (
      society_id,
      'Demo Suggested Electrician',
      'electrician',
      '9000000905',
      'Bangalore',
      'Synthetic pending provider',
      'suggestion',
      'pending',
      NULL,
      NULL,
      NULL,
      gen_random_uuid(),
      resident_id,
      resident_id
    ),
    (
      society_id,
      'Demo Rejected Painter',
      'painter',
      '9000000906',
      'Bangalore',
      'Synthetic rejected provider',
      'suggestion',
      'rejected',
      'Synthetic verification failed',
      anchor - interval '2 days',
      admin_id,
      gen_random_uuid(),
      resident_id,
      resident_id
    );

  SELECT provider.id INTO provider_id
  FROM public.home_services_providers AS provider
  WHERE provider.society_id = (society_id)
    AND provider.status = 'approved'
  LIMIT 1;

  INSERT INTO public.home_services_ratings (
    society_id,
    provider_id,
    rated_by,
    stars,
    comment,
    comment_hidden_at,
    comment_hidden_by
  )
  VALUES (
    society_id,
    provider_id,
    resident_id,
    4,
    'Synthetic useful provider feedback.',
    anchor - interval '1 day',
    admin_id
  );
END;
$$;

REVOKE ALL ON FUNCTION private.demo_seed_extended_records(jsonb, date)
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
  PERFORM private.demo_seed_extended_records(green_meadows, p_reset_day);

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
