-- Add complete synthetic MVP lifecycle states to each P61 demo society.
CREATE FUNCTION private.demo_seed_mvp_records(
  p_society jsonb,
  p_reset_day date
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  admin_id uuid;
  admin_membership_id uuid;
  anchor timestamptz := p_reset_day::timestamp AT TIME ZONE 'Asia/Kolkata';
  bill_id uuid;
  bill_status text;
  category_id uuid;
  committee_id uuid;
  committee_membership_id uuid;
  first_guard_id uuid;
  first_unit_id uuid := (p_society -> 'unitIds' ->> 0)::uuid;
  h_language text := p_society ->> 'language';
  payment_id uuid;
  request_id uuid;
  resident_id uuid;
  target_society_id uuid := (p_society ->> 'societyId')::uuid;
  society_slug text := p_society ->> 'slug';
  state_index integer := 0;
  status_value text;
BEGIN
  SELECT profile.id, membership.id
  INTO admin_id, admin_membership_id
  FROM public.profiles AS profile
  JOIN public.memberships AS membership
    ON membership.society_id = target_society_id
   AND membership.user_id = profile.id
   AND membership.roles @> ARRAY['admin']::text[]
  WHERE profile.email =
    ('admin.' || society_slug || '@demo.homeish.invalid')::extensions.citext;

  SELECT profile.id INTO resident_id
  FROM public.profiles AS profile
  JOIN public.memberships AS membership
    ON membership.society_id = target_society_id
   AND membership.user_id = profile.id
  WHERE profile.email = (
    'resident-owner.' || society_slug || '@demo.homeish.invalid'
  )::extensions.citext;

  SELECT profile.id, membership.id
  INTO committee_id, committee_membership_id
  FROM public.profiles AS profile
  JOIN public.memberships AS membership
    ON membership.society_id = target_society_id
   AND membership.user_id = profile.id
   AND membership.roles @> ARRAY['committee']::text[]
  WHERE profile.email = (
    'committee-1.' || society_slug || '@demo.homeish.invalid'
  )::extensions.citext;

  SELECT guard.id INTO first_guard_id
  FROM public.guard_roster AS guard
  WHERE guard.society_id = target_society_id
  ORDER BY guard.name
  LIMIT 1;

  INSERT INTO public.billing_payment_details (
    society_id,
    upi_id,
    payee_name,
    updated_by
  )
  VALUES (
    target_society_id,
    'demo-' || replace(society_slug, '-', '') || '@exampleupi',
    CASE
      WHEN h_language = 'hi' THEN 'डेमो आवास समिति'
      ELSE 'Demo Residency Association'
    END,
    admin_id
  );

  FOR status_value IN
    SELECT unnest(ARRAY[
      'pending',
      'approved',
      'denied',
      'expired',
      'checked_in',
      'checked_out'
    ]::text[])
  LOOP
    state_index := state_index + 1;
    INSERT INTO public.visitor_entries (
      society_id,
      created_at,
      created_by,
      unit_id,
      visitor_name,
      visitor_phone,
      purpose,
      vehicle_no,
      people_count,
      client_request_id,
      status,
      respond_by,
      decision_source,
      decided_by,
      decided_at,
      handled_by_guard_id,
      checked_in_at,
      checked_out_at,
      checked_out_by_guard_id
    )
    VALUES (
      target_society_id,
      anchor - (state_index || ' days')::interval,
      resident_id,
      first_unit_id,
      CASE
        WHEN h_language = 'hi' THEN 'डेमो आगंतुक ' || state_index
        ELSE 'Demo Visitor ' || state_index
      END,
      '910000' || lpad(state_index::text, 4, '0'),
      CASE state_index % 3
        WHEN 0 THEN 'service'
        WHEN 1 THEN 'guest'
        ELSE 'official'
      END,
      'KA-DEMO-' || lpad(state_index::text, 3, '0'),
      1 + (state_index % 2),
      gen_random_uuid(),
      status_value,
      CASE WHEN status_value = 'pending'
        THEN anchor + interval '20 minutes' ELSE NULL END,
      CASE
        WHEN status_value IN ('pending', 'expired') THEN NULL
        ELSE 'resident'
      END,
      CASE
        WHEN status_value IN ('pending', 'expired') THEN NULL
        ELSE resident_id
      END,
      CASE
        WHEN status_value IN ('pending', 'expired') THEN NULL
        ELSE anchor - (state_index || ' days')::interval + interval '5 minutes'
      END,
      first_guard_id,
      CASE
        WHEN status_value IN ('checked_in', 'checked_out')
          THEN anchor - (state_index || ' days')::interval + interval '10 minutes'
        ELSE NULL
      END,
      CASE
        WHEN status_value = 'checked_out'
          THEN anchor - (state_index || ' days')::interval + interval '2 hours'
        ELSE NULL
      END,
      CASE WHEN status_value = 'checked_out' THEN first_guard_id ELSE NULL END
    );
  END LOOP;

  FOR status_value IN
    SELECT unnest(ARRAY['active', 'used', 'cancelled']::text[])
  LOOP
    state_index := state_index + 1;
    INSERT INTO public.visitor_pre_approvals (
      society_id,
      created_at,
      created_by,
      unit_id,
      visitor_name,
      valid_from,
      valid_to,
      vehicle_no,
      code,
      status,
      used_at
    )
    VALUES (
      target_society_id,
      anchor - (state_index || ' days')::interval,
      resident_id,
      first_unit_id,
      CASE
        WHEN h_language = 'hi' THEN 'पूर्व स्वीकृत डेमो आगंतुक'
        ELSE 'Pre-approved Demo Visitor'
      END,
      anchor - interval '1 day',
      anchor + interval '2 days',
      'KA-DEMO-' || lpad((100 + state_index)::text, 3, '0'),
      (100000 + state_index)::text,
      status_value,
      CASE WHEN status_value = 'used'
        THEN anchor - interval '6 hours' ELSE NULL END
    );
  END LOOP;

  FOR status_value IN
    SELECT unnest(ARRAY[
      'pending_response',
      'allowed',
      'left_at_gate',
      'denied',
      'collected',
      'closed'
    ]::text[])
  LOOP
    state_index := state_index + 1;
    INSERT INTO public.delivery_entries (
      society_id,
      created_at,
      created_by,
      unit_id,
      company,
      delivery_person,
      delivery_type,
      status,
      client_request_id,
      respond_by,
      decision_source,
      decided_by,
      decided_at,
      override_reason,
      handled_by_guard_id,
      received_at,
      collected_at,
      collected_by
    )
    VALUES (
      target_society_id,
      anchor - (state_index || ' days')::interval,
      committee_id,
      first_unit_id,
      CASE
        WHEN h_language = 'hi' THEN 'डेमो डिलीवरी ' || state_index
        ELSE 'Demo Delivery ' || state_index
      END,
      NULL,
      CASE state_index % 4
        WHEN 0 THEN 'parcel'
        WHEN 1 THEN 'food'
        WHEN 2 THEN 'grocery'
        ELSE 'other'
      END,
      status_value,
      gen_random_uuid(),
      CASE WHEN status_value = 'pending_response'
        THEN anchor + interval '20 minutes' ELSE NULL END,
      CASE
        WHEN status_value = 'pending_response' THEN NULL
        WHEN status_value = 'closed' THEN 'guard_override'
        ELSE 'resident'
      END,
      CASE WHEN status_value = 'pending_response' THEN NULL
        ELSE resident_id END,
      CASE WHEN status_value = 'pending_response' THEN NULL
        ELSE anchor - (state_index || ' days')::interval + interval '5 minutes'
      END,
      CASE WHEN status_value = 'closed'
        THEN 'Synthetic closed delivery override' ELSE NULL END,
      first_guard_id,
      CASE WHEN status_value IN ('left_at_gate', 'collected')
        THEN anchor - (state_index || ' days')::interval + interval '10 minutes'
        ELSE NULL END,
      CASE WHEN status_value = 'collected'
        THEN anchor - (state_index || ' days')::interval + interval '2 hours'
        ELSE NULL END,
      CASE WHEN status_value = 'collected' THEN resident_id ELSE NULL END
    );
  END LOOP;

  FOR bill_status, state_index IN
    SELECT value, ordinality::integer
    FROM unnest(ARRAY[
      'due',
      'partially_paid',
      'paid',
      'waived',
      'cancelled'
    ]::text[]) WITH ORDINALITY AS item(value, ordinality)
  LOOP
    INSERT INTO public.billing_bills (
      society_id,
      unit_id,
      title,
      period_start,
      due_date,
      total_paise,
      paid_paise,
      waived_paise,
      cancelled_at,
      cancelled_by,
      cancel_reason,
      created_at,
      created_by
    )
    VALUES (
      target_society_id,
      first_unit_id,
      CASE
        WHEN h_language = 'hi' THEN 'डेमो रखरखाव ' || state_index
        ELSE 'Demo Maintenance ' || state_index
      END,
      date_trunc('month', anchor - (state_index - 1) * interval '1 month')::date,
      date_trunc('month', anchor - (state_index - 1) * interval '1 month')::date
        + 9,
      350000,
      CASE bill_status
        WHEN 'partially_paid' THEN 100000
        WHEN 'paid' THEN 350000
        ELSE 0
      END,
      CASE bill_status
        WHEN 'waived' THEN 350000
        WHEN 'cancelled' THEN 350000
        WHEN 'partially_paid' THEN 50000
        ELSE 0
      END,
      CASE WHEN bill_status = 'cancelled'
        THEN anchor - (state_index || ' days')::interval ELSE NULL END,
      CASE WHEN bill_status = 'cancelled' THEN admin_id ELSE NULL END,
      CASE WHEN bill_status = 'cancelled'
        THEN 'Synthetic duplicate bill' ELSE NULL END,
      anchor - (state_index || ' months')::interval,
      admin_id
    )
    RETURNING id INTO bill_id;

    INSERT INTO public.billing_bill_lines (
      society_id,
      bill_id,
      unit_id,
      period_start,
      description,
      amount_paise,
      created_at,
      created_by
    )
    VALUES (
      target_society_id,
      bill_id,
      first_unit_id,
      date_trunc('month', anchor - (state_index - 1) * interval '1 month')::date,
      CASE WHEN h_language = 'hi'
        THEN 'डेमो अनुरक्षण शुल्क' ELSE 'Demo maintenance charge' END,
      350000,
      anchor - (state_index || ' months')::interval,
      admin_id
    );
    INSERT INTO public.billing_ledger_entries (
      society_id,
      unit_id,
      kind,
      direction,
      amount_paise,
      bill_id,
      created_at,
      created_by
    )
    VALUES (
      target_society_id,
      first_unit_id,
      'bill',
      'debit',
      350000,
      bill_id,
      anchor - (state_index || ' months')::interval,
      admin_id
    );
  END LOOP;

  FOR status_value, state_index IN
    SELECT value, ordinality::integer
    FROM unnest(ARRAY[
      'awaiting_confirmation',
      'confirmed',
      'rejected'
    ]::text[]) WITH ORDINALITY AS item(value, ordinality)
  LOOP
    INSERT INTO public.billing_payments (
      society_id,
      unit_id,
      amount_paise,
      mode,
      source,
      reference,
      paid_on,
      status,
      submitted_by,
      confirmed_by,
      confirmed_at,
      rejected_at,
      reject_reason,
      receipt_no,
      client_request_id,
      created_at,
      created_by
    )
    VALUES (
      target_society_id,
      first_unit_id,
      100000,
      'upi',
      'resident_submitted',
      'DEMOUPI' || state_index,
      (anchor - (state_index || ' days')::interval)::date,
      status_value,
      resident_id,
      CASE WHEN status_value = 'confirmed' THEN admin_id ELSE NULL END,
      CASE WHEN status_value = 'confirmed'
        THEN anchor - interval '1 day' ELSE NULL END,
      CASE WHEN status_value = 'rejected'
        THEN anchor - interval '1 day' ELSE NULL END,
      CASE WHEN status_value = 'rejected'
        THEN 'Synthetic unreadable reference' ELSE NULL END,
      CASE WHEN status_value = 'confirmed'
        THEN 'R-' || extract(year FROM anchor)::text || '-' ||
          lpad(state_index::text, 6, '0')
        ELSE NULL END,
      gen_random_uuid(),
      anchor - (state_index || ' days')::interval,
      resident_id
    )
    RETURNING id INTO payment_id;

    IF status_value = 'confirmed' THEN
      SELECT bill.id INTO bill_id
      FROM public.billing_bills AS bill
      WHERE bill.society_id = target_society_id
        AND bill.unit_id = first_unit_id
        AND bill.status = 'partially_paid'
      LIMIT 1;
      INSERT INTO public.billing_payment_allocations (
        society_id,
        payment_id,
        bill_id,
        unit_id,
        amount_paise,
        created_at
      )
      VALUES (
        target_society_id,
        payment_id,
        bill_id,
        first_unit_id,
        100000,
        anchor - interval '1 day'
      );
      INSERT INTO public.billing_ledger_entries (
        society_id,
        unit_id,
        kind,
        direction,
        amount_paise,
        payment_id,
        created_at,
        created_by
      )
      VALUES (
        target_society_id,
        first_unit_id,
        'payment',
        'credit',
        100000,
        payment_id,
        anchor - interval '1 day',
        admin_id
      );
    END IF;
  END LOOP;

  INSERT INTO public.service_request_categories (
    society_id,
    name,
    sla_hours,
    sort_order,
    created_by
  )
  VALUES (
    target_society_id,
    CASE WHEN h_language = 'hi' THEN 'प्लंबिंग' ELSE 'Plumbing' END,
    24,
    1,
    admin_id
  )
  ON CONFLICT (society_id, name)
  DO UPDATE SET updated_by = excluded.updated_by
  RETURNING id INTO category_id;

  FOR status_value, state_index IN
    SELECT value, ordinality::integer
    FROM unnest(ARRAY[
      'open',
      'assigned',
      'in_progress',
      'resolved',
      'closed',
      'rejected',
      'reopened'
    ]::text[]) WITH ORDINALITY AS item(value, ordinality)
  LOOP
    INSERT INTO public.service_requests (
      society_id,
      created_at,
      created_by,
      category_id,
      location_type,
      unit_id,
      description,
      priority,
      status,
      assigned_membership_id,
      sla_due_at,
      resolved_at,
      closed_at,
      reject_reason,
      rating,
      rating_comment,
      client_request_id
    )
    VALUES (
      target_society_id,
      anchor - (state_index || ' days')::interval,
      resident_id,
      category_id,
      CASE WHEN state_index % 2 = 0 THEN 'common_area' ELSE 'unit' END,
      CASE WHEN state_index % 2 = 0 THEN NULL ELSE first_unit_id END,
      CASE
        WHEN h_language = 'hi'
          THEN 'डेमो सेवा अनुरोध ' || state_index
        ELSE 'Demo service request ' || state_index
      END,
      CASE WHEN state_index % 3 = 0 THEN 'high' ELSE 'medium' END,
      status_value,
      CASE WHEN status_value IN ('assigned', 'in_progress', 'resolved', 'closed')
        THEN committee_membership_id ELSE NULL END,
      anchor + (24 * state_index || ' hours')::interval,
      CASE WHEN status_value IN ('resolved', 'closed')
        THEN anchor - interval '1 day' ELSE NULL END,
      CASE WHEN status_value = 'closed'
        THEN anchor - interval '6 hours' ELSE NULL END,
      CASE WHEN status_value = 'rejected'
        THEN 'Synthetic request is outside the demo scope' ELSE NULL END,
      CASE WHEN status_value = 'closed' THEN 5 ELSE NULL END,
      CASE WHEN status_value = 'closed'
        THEN 'Synthetic helpful resolution' ELSE NULL END,
      gen_random_uuid()
    )
    RETURNING id INTO request_id;

    INSERT INTO public.service_request_events (
      society_id,
      created_at,
      created_by,
      request_id,
      event_type,
      to_status
    )
    VALUES (
      target_society_id,
      anchor - (state_index || ' days')::interval,
      resident_id,
      request_id,
      'created',
      status_value
    );
  END LOOP;
END;
$$;

REVOKE ALL ON FUNCTION private.demo_seed_mvp_records(jsonb, date)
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
