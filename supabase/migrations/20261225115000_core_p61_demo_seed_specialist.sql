-- Add specialist vendor, tenancy and patrol histories to Green Meadows.
CREATE FUNCTION private.demo_seed_specialist_records(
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
  anchor timestamptz := p_reset_day::timestamp AT TIME ZONE 'Asia/Kolkata';
  checkpoint_id uuid;
  committee_id uuid;
  guard_user_id uuid;
  membership_id uuid;
  move_id uuid;
  occupancy_id uuid;
  request_id uuid;
  quote_id uuid;
  resident_id uuid;
  schedule_id uuid;
  society_id uuid := (p_society ->> 'societyId')::uuid;
  specialist_user_id uuid;
  state_index integer;
  status_value text;
  vendor_id uuid;
BEGIN
  IF p_society ->> 'slug' <> 'green-meadows' THEN
    RETURN;
  END IF;

  SELECT profile.id INTO admin_id
  FROM public.profiles AS profile
  WHERE profile.email =
    'admin.green-meadows@demo.homeish.invalid'::extensions.citext;
  SELECT profile.id INTO committee_id
  FROM public.profiles AS profile
  WHERE profile.email =
    'committee-1.green-meadows@demo.homeish.invalid'::extensions.citext;
  SELECT profile.id INTO resident_id
  FROM public.profiles AS profile
  WHERE profile.email =
    'resident-owner.green-meadows@demo.homeish.invalid'::extensions.citext;
  SELECT membership.user_id INTO guard_user_id
  FROM public.guard_roster AS guard
  JOIN public.memberships AS membership
    ON membership.society_id = guard.society_id
   AND membership.id = guard.membership_id
  WHERE guard.society_id = (society_id)
  ORDER BY guard.name
  LIMIT 1;

  INSERT INTO public.vendors (
    society_id,
    name,
    category,
    contact_person,
    phone,
    email,
    notes,
    client_request_id,
    created_by,
    updated_by
  )
  VALUES (
    society_id,
    'Demo Works Contractor',
    'Repairs',
    'Demo Contractor Contact',
    '9000000910',
    'vendor@demo.homeish.invalid',
    'Synthetic vendor used only in the demo.',
    gen_random_uuid(),
    admin_id,
    admin_id
  )
  RETURNING id INTO vendor_id;

  INSERT INTO public.vendor_documents (
    society_id,
    vendor_id,
    title,
    path,
    content_type,
    size_bytes,
    client_request_id,
    created_by
  )
  VALUES (
    society_id,
    vendor_id,
    'Demo contractor certificate',
    society_id || '/vendors/' || vendor_id || '/certificate.pdf',
    'application/pdf',
    3072,
    gen_random_uuid(),
    admin_id
  );

  INSERT INTO public.vendor_ratings (
    society_id,
    vendor_id,
    rater_id,
    stars,
    comment
  )
  VALUES (
    society_id,
    vendor_id,
    resident_id,
    4,
    'Synthetic dependable demo vendor.'
  );

  FOR status_value, state_index IN
    SELECT value, ordinality::integer
    FROM unnest(ARRAY[
      'draft',
      'submitted',
      'approved',
      'rejected',
      'cancelled'
    ]::text[]) WITH ORDINALITY AS item(value, ordinality)
  LOOP
    INSERT INTO public.vendor_purchase_requests (
      society_id,
      title,
      description,
      category,
      estimated_amount_paise,
      status,
      client_request_id,
      created_by,
      updated_by
    )
    VALUES (
      society_id,
      'Demo purchase ' || status_value,
      'Synthetic procurement lifecycle example.',
      'Repairs',
      500000 + state_index * 10000,
      'draft',
      gen_random_uuid(),
      admin_id,
      admin_id
    )
    RETURNING id INTO request_id;

    IF status_value <> 'draft' THEN
      INSERT INTO public.vendor_quotes (
        society_id,
        request_id,
        vendor_id,
        amount_paise,
        note,
        client_request_id,
        created_by
      )
      VALUES (
        society_id,
        request_id,
        vendor_id,
        480000 + state_index * 10000,
        'Synthetic vendor quotation.',
        gen_random_uuid(),
        admin_id
      )
      RETURNING id INTO quote_id;

      UPDATE public.vendor_purchase_requests
      SET status = status_value,
          selected_quote_id = CASE
            WHEN status_value IN ('submitted', 'approved') THEN quote_id
            ELSE NULL
          END,
          quotes_required = 1,
          approvals_required = 1,
          submitted_at = anchor - interval '2 days',
          submitted_by = admin_id,
          decided_at = CASE
            WHEN status_value IN ('approved', 'rejected')
              THEN anchor - interval '1 day' ELSE NULL END,
          decided_by = CASE
            WHEN status_value IN ('approved', 'rejected')
              THEN admin_id ELSE NULL END,
          rejection_reason = CASE
            WHEN status_value = 'rejected'
              THEN 'Synthetic price review failed' ELSE NULL END,
          cancelled_at = CASE
            WHEN status_value = 'cancelled'
              THEN anchor - interval '1 day' ELSE NULL END,
          cancelled_by = CASE
            WHEN status_value = 'cancelled'
              THEN admin_id ELSE NULL END,
          cancel_reason = CASE
            WHEN status_value = 'cancelled'
              THEN 'Synthetic request cancelled' ELSE NULL END,
          expense_draft_status = CASE
            WHEN status_value = 'approved'
              THEN 'skipped_disabled' ELSE NULL END,
          version = version + 1,
          updated_at = anchor - interval '1 day',
          updated_by = admin_id
      WHERE id = request_id;

      IF status_value = 'approved' THEN
        INSERT INTO public.vendor_approvals (
          society_id,
          request_id,
          approver_id,
          approver_role
        )
        VALUES (
          society_id,
          request_id,
          committee_id,
          'committee'
        );
      END IF;
    END IF;
  END LOOP;

  FOR status_value, state_index IN
    SELECT value, ordinality::integer
    FROM unnest(ARRAY[
      'awaiting_consent',
      'pending_review',
      'approved',
      'rejected',
      'cancelled'
    ]::text[]) WITH ORDINALITY AS item(value, ordinality)
  LOOP
    specialist_user_id := private.demo_seed_account(
      'move-' || state_index || '.green-meadows@demo.homeish.invalid',
      'Demo Move Tenant ' || state_index,
      'en',
      1000 + state_index,
      anchor - interval '4 months'
    );
    membership_id := private.demo_seed_membership(
      society_id,
      specialist_user_id,
      ARRAY['resident']::text[],
      anchor - interval '4 months'
    );
    INSERT INTO public.unit_occupants (
      society_id,
      unit_id,
      membership_id,
      relationship,
      is_primary,
      is_approver,
      status,
      started_at,
      created_by
    )
    VALUES (
      society_id,
      (p_society -> 'unitIds' ->> (43 + state_index))::uuid,
      membership_id,
      'tenant',
      true,
      false,
      'pending',
      (anchor - interval '4 months')::date,
      admin_id
    )
    RETURNING id INTO occupancy_id;

    INSERT INTO public.tenancy_moves (
      society_id,
      unit_id,
      tenant_membership_id,
      occupancy_id,
      kind,
      starts_at,
      ends_at,
      agreement_expires_on,
      status,
      approved_at,
      approved_by,
      client_request_id,
      created_at,
      created_by,
      updated_at,
      updated_by
    )
    VALUES (
      society_id,
      (p_society -> 'unitIds' ->> (43 + state_index))::uuid,
      membership_id,
      occupancy_id,
      'move_in',
      anchor - interval '3 months',
      anchor + interval '9 months',
      (anchor + interval '9 months')::date,
      status_value,
      CASE WHEN status_value = 'approved'
        THEN anchor - interval '1 day' ELSE NULL END,
      CASE WHEN status_value = 'approved' THEN admin_id ELSE NULL END,
      gen_random_uuid(),
      anchor - interval '3 months',
      admin_id,
      anchor - interval '3 months',
      admin_id
    )
    RETURNING id INTO move_id;

    INSERT INTO public.tenancy_events (
      society_id,
      move_id,
      action,
      status,
      created_at,
      created_by,
      request_id
    )
    VALUES (
      society_id,
      move_id,
      CASE status_value
        WHEN 'approved' THEN 'approved'
        WHEN 'rejected' THEN 'rejected'
        WHEN 'cancelled' THEN 'cancelled'
        ELSE 'created'
      END,
      status_value,
      anchor - interval '1 day',
      admin_id,
      'demo-tenancy-' || state_index
    );
  END LOOP;

  INSERT INTO public.patrol_checkpoints (
    society_id,
    code,
    name,
    location_note,
    client_request_id,
    created_by,
    updated_by
  )
  VALUES (
    society_id,
    'DEMG42',
    'Demo East Gate',
    'Synthetic checkpoint at the east gate.',
    gen_random_uuid(),
    admin_id,
    admin_id
  )
  RETURNING id INTO checkpoint_id;

  INSERT INTO public.patrol_schedules (
    society_id,
    name,
    shift_start,
    shift_end,
    interval_minutes,
    grace_minutes,
    client_request_id,
    created_by,
    updated_by
  )
  VALUES (
    society_id,
    'Demo Night Round',
    '20:00',
    '06:00',
    60,
    10,
    gen_random_uuid(),
    admin_id,
    admin_id
  )
  RETURNING id INTO schedule_id;

  INSERT INTO public.patrol_schedule_checkpoints (
    society_id,
    schedule_id,
    checkpoint_id,
    created_by
  )
  VALUES (
    society_id,
    schedule_id,
    checkpoint_id,
    admin_id
  );

  INSERT INTO public.patrol_scans (
    society_id,
    checkpoint_id,
    method,
    scanned_at,
    scanned_by,
    client_request_id
  )
  VALUES
    (
      society_id,
      checkpoint_id,
      'qr',
      anchor - interval '2 hours',
      guard_user_id,
      gen_random_uuid()
    ),
    (
      society_id,
      checkpoint_id,
      'typed',
      anchor - interval '1 hour',
      guard_user_id,
      gen_random_uuid()
    );

  INSERT INTO public.patrol_incidents (
    society_id,
    category,
    severity,
    description,
    location,
    status,
    resolution,
    closed_at,
    closed_by,
    client_request_id,
    created_by
  )
  VALUES
    (
      society_id,
      'suspicious_activity',
      'high',
      'Synthetic open patrol incident.',
      'East gate',
      'open',
      NULL,
      NULL,
      NULL,
      gen_random_uuid(),
      guard_user_id
    ),
    (
      society_id,
      'property_damage',
      'medium',
      'Synthetic closed patrol incident.',
      'Basement',
      'closed',
      'Synthetic repair follow-up completed.',
      anchor - interval '1 day',
      admin_id,
      gen_random_uuid(),
      guard_user_id
    );

  INSERT INTO public.patrol_handover_notes (
    society_id,
    body,
    acknowledged_at,
    acknowledged_by,
    client_request_id,
    created_by
  )
  VALUES (
    society_id,
    'Synthetic shift handover: check the east gate light.',
    anchor - interval '30 minutes',
    guard_user_id,
    gen_random_uuid(),
    admin_id
  );
END;
$$;

REVOKE ALL ON FUNCTION private.demo_seed_specialist_records(jsonb, date)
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
  PERFORM private.demo_seed_governance_records(green_meadows, p_reset_day);
  PERFORM private.demo_seed_specialist_records(green_meadows, p_reset_day);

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
