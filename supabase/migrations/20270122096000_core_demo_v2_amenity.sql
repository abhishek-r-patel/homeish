-- Homeish demo seed v2: amenity module group (Green Meadows only).
-- Helpers take one jsonb argument; key "b" carries the shared base
-- {soc, admin, hk, hkm, reset, now, billing, expense, account, opening}.

CREATE FUNCTION private.demo_v2_amenity_dow(p_day date, p_dow integer)
RETURNS date
LANGUAGE sql
IMMUTABLE
SET search_path = ''
AS $$
  SELECT p_day - ((extract(dow FROM p_day)::integer - p_dow + 7) % 7);
$$;

-- Posts one Accounts book entry on the seed account. Moves the date forward
-- past the opening day and closed months; returns NULL when that is impossible.
CREATE FUNCTION private.demo_v2_amenity_entry(p jsonb)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
#variable_conflict use_variable
DECLARE
  v_b jsonb := p->'b';
  v_soc uuid := (v_b->>'soc')::uuid;
  v_acc uuid := (v_b->>'account')::uuid;
  v_reset date := (v_b->>'reset')::date;
  v_want date := (p->>'date')::date;
  v_d date;
  v_id uuid;
BEGIN
  IF v_acc IS NULL THEN
    RETURN NULL;
  END IF;
  v_d := greatest(v_want, (v_b->>'opening')::date);
  WHILE v_d <= v_reset AND private.expense_month_closed(v_soc, v_d) LOOP
    v_d := (pg_catalog.date_trunc('month', v_d) + interval '1 month')::date;
  END LOOP;
  IF v_d > v_reset THEN
    RETURN NULL;
  END IF;
  INSERT INTO public.expense_book_entries (
    society_id, account_id, entry_date, direction, amount_paise, source,
    income_kind, reverses_entry_id, counterparty, reference, description,
    client_request_id, created_at, created_by
  ) VALUES (
    v_soc, v_acc, v_d, p->>'dir', (p->>'amount')::bigint, p->>'source',
    p->>'income_kind', (p->>'reverses')::uuid, left(p->>'cp', 120),
    p->>'ref', p->>'desc', extensions.gen_random_uuid(),
    CASE WHEN v_d = v_want AND p ? 'at' THEN (p->>'at')::timestamptz
      ELSE private.demo_v2_at(v_d, 0, '11:00') END,
    coalesce((p->>'by')::uuid, (v_b->>'admin')::uuid)
  )
  RETURNING id INTO v_id;
  RETURN v_id;
END;
$$;

-- Records one booking deposit event the way amenity_deposit_event_record does.
-- Keys: booking, kind, amount (default: rest of deposit / all held), date,
-- at, reason, reference, voids (event id). Returns the event id or NULL.
CREATE FUNCTION private.demo_v2_amenity_dep(p jsonb)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
#variable_conflict use_variable
DECLARE
  v_b jsonb := p->'b';
  v_soc uuid := (v_b->>'soc')::uuid;
  v_admin uuid := (v_b->>'admin')::uuid;
  v_kind text := p->>'kind';
  v_bk public.amenity_bookings;
  v_orig public.amenity_booking_deposit_events;
  v_dep public.amenity_booking_deposits;
  v_held bigint;
  v_rec bigint;
  v_amt bigint;
  v_d date := (p->>'date')::date;
  v_at timestamptz;
  v_entry uuid;
  v_unit text;
  v_cp text;
  v_ref text;
  v_id uuid := extensions.gen_random_uuid();
BEGIN
  IF NOT (v_b->>'expense')::boolean THEN
    RETURN NULL;
  END IF;
  SELECT * INTO v_bk FROM public.amenity_bookings
  WHERE society_id = v_soc AND id = (p->>'booking')::uuid;
  SELECT * INTO v_dep FROM public.amenity_booking_deposits
  WHERE society_id = v_soc AND booking_id = v_bk.id;
  IF v_dep.booking_id IS NULL THEN
    RETURN NULL;
  END IF;
  SELECT t.held_paise, t.received_paise INTO v_held, v_rec
  FROM private.amenity_deposit_totals(v_soc, v_bk.id) AS t;
  v_at := coalesce((p->>'at')::timestamptz, private.demo_v2_at(v_d, 0, '11:30'));

  IF v_kind = 'terms_change' THEN
    v_amt := (p->>'amount')::bigint;
    INSERT INTO public.amenity_booking_deposit_events (
      id, society_id, booking_id, kind, amount_paise, reason,
      client_request_id, created_at, created_by
    ) VALUES (
      v_id, v_soc, v_bk.id, 'terms_change', v_amt, p->>'reason',
      extensions.gen_random_uuid(), v_at, v_admin
    );
    UPDATE public.amenity_booking_deposits
    SET current_amount_paise = v_amt, version = version + 1,
      updated_at = v_at, updated_by = v_admin
    WHERE society_id = v_soc AND booking_id = v_bk.id;
    PERFORM private.demo_v2_audit(v_soc, v_admin, 'admin',
      'amenity.deposit.terms_change', 'amenity_booking', v_bk.id::text, v_at,
      jsonb_build_object('amount_paise', v_amt, 'reason', p->>'reason'),
      jsonb_build_object('amount_paise', v_dep.current_amount_paise));
    RETURN v_id;
  END IF;

  IF v_kind = 'void' THEN
    SELECT * INTO v_orig FROM public.amenity_booking_deposit_events
    WHERE society_id = v_soc AND id = (p->>'voids')::uuid;
    IF v_orig.book_entry_id IS NOT NULL THEN
      SELECT counterparty, reference INTO v_cp, v_ref
      FROM public.expense_book_entries
      WHERE society_id = v_soc AND id = v_orig.book_entry_id;
      v_entry := private.demo_v2_amenity_entry(jsonb_build_object(
        'b', v_b, 'date', v_d, 'at', v_at,
        'dir', CASE WHEN v_orig.kind = 'receipt' THEN 'out' ELSE 'in' END,
        'amount', v_orig.amount_paise, 'source', 'reversal',
        'reverses', v_orig.book_entry_id, 'cp', v_cp, 'ref', v_ref,
        'desc', 'Void amenity deposit event ' || v_orig.id::text));
      IF v_entry IS NULL THEN
        RETURN NULL;
      END IF;
    END IF;
    INSERT INTO public.amenity_booking_deposit_events (
      id, society_id, booking_id, kind, voids_event_id, reason,
      client_request_id, created_at, created_by
    ) VALUES (
      v_id, v_soc, v_bk.id, 'void', v_orig.id, p->>'reason',
      extensions.gen_random_uuid(), v_at, v_admin
    );
    PERFORM private.demo_v2_audit(v_soc, v_admin, 'admin',
      'amenity.deposit.void', 'amenity_booking', v_bk.id::text, v_at,
      jsonb_build_object('event_id', v_orig.id, 'void_id', v_id,
        'reason', p->>'reason', 'reversal_entry_id', v_entry));
    RETURN v_id;
  END IF;

  v_amt := coalesce((p->>'amount')::bigint, CASE v_kind
    WHEN 'receipt' THEN v_dep.current_amount_paise - v_rec
    ELSE v_held END);
  IF v_amt IS NULL OR v_amt <= 0
    OR (v_kind IN ('refund', 'deduction') AND v_amt > v_held)
  THEN
    RETURN NULL;
  END IF;

  IF v_kind IN ('receipt', 'refund') THEN
    SELECT number INTO v_unit FROM public.units
    WHERE society_id = v_soc AND id = v_bk.unit_id;
    v_entry := private.demo_v2_amenity_entry(jsonb_build_object(
      'b', v_b, 'date', v_d, 'at', v_at,
      'dir', CASE WHEN v_kind = 'receipt' THEN 'in' ELSE 'out' END,
      'amount', v_amt, 'source', 'amenity_deposit',
      'cp', CASE WHEN v_kind = 'receipt' THEN 'Amenity deposit: Unit ' || v_unit
        ELSE 'Amenity deposit refund: ' || v_bk.id::text END,
      'ref', p->>'reference',
      'desc', CASE WHEN v_kind = 'receipt'
        THEN 'Refundable deposit for ' || v_bk.amenity_name || ' booking ' || v_bk.id::text
        ELSE p->>'reason' END));
    IF v_entry IS NULL THEN
      RETURN NULL;
    END IF;
    SELECT entry_date, created_at INTO v_d, v_at
    FROM public.expense_book_entries WHERE society_id = v_soc AND id = v_entry;
  END IF;

  INSERT INTO public.amenity_booking_deposit_events (
    id, society_id, booking_id, kind, amount_paise, event_date, account_id,
    book_entry_id, evidence_path, reason, reference, client_request_id,
    created_at, created_by
  ) VALUES (
    v_id, v_soc, v_bk.id, v_kind, v_amt, v_d,
    CASE WHEN v_kind IN ('receipt', 'refund') THEN (v_b->>'account')::uuid END,
    v_entry,
    CASE WHEN v_kind = 'deduction' THEN coalesce(p->>'evidence',
      v_soc::text || '/amenity-deposits/' || v_bk.id::text || '/'
      || extensions.gen_random_uuid()::text || '.jpg') END,
    CASE WHEN v_kind IN ('refund', 'deduction') THEN p->>'reason' END,
    p->>'reference', extensions.gen_random_uuid(), v_at, v_admin
  );
  PERFORM private.demo_v2_audit(v_soc, v_admin, 'admin',
    'amenity.deposit.' || v_kind, 'amenity_booking', v_bk.id::text, v_at,
    jsonb_build_object('event_id', v_id, 'amount_paise', v_amt,
      'event_date', v_d,
      'account_id', CASE WHEN v_kind IN ('receipt', 'refund') THEN v_b->>'account' END,
      'has_evidence', v_kind = 'deduction'));
  RETURN v_id;
END;
$$;

-- Creates one booking in its final state with reservation, space, charge,
-- credit, deposit row, checks, activity and audit rows.
-- Keys: aid, u {id, number, primary}, user, date, t ('HH24:MI'), g, st
-- (awaiting_deposit|confirmed|used|no_show|cancelled), init, ca, charge_at,
-- cancel_by, cancel_at, cancel_reason, series, audit, sup, attendees.
CREATE FUNCTION private.demo_v2_amenity_book(p jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
#variable_conflict use_variable
DECLARE
  v_b jsonb := p->'b';
  v_soc uuid := (v_b->>'soc')::uuid;
  v_admin uuid := (v_b->>'admin')::uuid;
  v_now timestamptz := (v_b->>'now')::timestamptz;
  v_am public.amenities;
  v_slot public.amenity_slots;
  v_unit uuid := (p->'u'->>'id')::uuid;
  v_user uuid;
  v_role text;
  v_d date := (p->>'date')::date;
  v_st text := coalesce(p->>'st', 'confirmed');
  v_init text;
  v_s timestamptz;
  v_e timestamptz;
  v_ca timestamptz;
  v_cat timestamptz;
  v_cby uuid;
  v_bid uuid := extensions.gen_random_uuid();
  v_rid uuid := extensions.gen_random_uuid();
  v_charge bigint;
  v_credit bigint;
  v_g integer;
  v_att integer;
  v_rec uuid;
  v_sup boolean := coalesce((p->>'sup')::boolean, false);
BEGIN
  SELECT * INTO v_am FROM public.amenities
  WHERE society_id = v_soc AND id = (p->>'aid')::uuid;
  SELECT * INTO v_slot FROM public.amenity_slots
  WHERE society_id = v_soc AND amenity_id = v_am.id AND active
    AND weekday = extract(dow FROM v_d)::integer
    AND starts_local = (p->>'t')::time;
  IF v_slot.id IS NULL THEN
    RAISE EXCEPTION 'amenity seed: no slot for % on % at %', v_am.name, v_d, p->>'t';
  END IF;
  v_user := coalesce((p->>'user')::uuid, (p->'u'->'primary'->>'userId')::uuid, v_admin);
  v_role := CASE WHEN v_user = v_admin THEN 'admin' ELSE 'resident' END;
  v_s := (v_d + v_slot.starts_local) AT TIME ZONE 'Asia/Kolkata';
  v_e := (v_d + v_slot.ends_local) AT TIME ZONE 'Asia/Kolkata';
  v_g := least(coalesce((p->>'g')::integer, 4), v_am.capacity);
  v_init := coalesce(p->>'init', CASE
    WHEN v_st = 'awaiting_deposit' THEN 'awaiting_deposit'
    WHEN v_am.deposit_required_before_confirmation AND v_am.deposit_paise > 0
      AND (v_b->>'expense')::boolean THEN 'awaiting_deposit'
    ELSE 'confirmed' END);
  v_ca := coalesce((p->>'ca')::timestamptz,
    least(v_s - interval '6 days', v_now - interval '20 hours'));

  IF v_am.fee_paise > 0 AND (v_b->>'billing')::boolean
    AND v_st <> 'awaiting_deposit'
    AND NOT (v_st = 'cancelled' AND v_init = 'awaiting_deposit'
      AND NOT p ? 'charge_at')
  THEN
    INSERT INTO public.billing_ledger_entries (
      society_id, unit_id, kind, direction, amount_paise, reason,
      created_at, created_by
    ) VALUES (
      v_soc, v_unit, 'adjustment', 'debit', v_am.fee_paise,
      'Amenity booking ' || v_bid::text || ': ' || v_am.name,
      coalesce((p->>'charge_at')::timestamptz, v_ca),
      CASE WHEN v_init = 'confirmed' THEN v_user ELSE v_admin END
    ) RETURNING id INTO v_charge;
  END IF;

  IF v_st = 'cancelled' THEN
    v_cby := coalesce((p->>'cancel_by')::uuid, v_user);
    v_cat := least(coalesce((p->>'cancel_at')::timestamptz, v_ca + interval '2 days'),
      v_now - interval '2 hours');
    IF v_charge IS NOT NULL THEN
      INSERT INTO public.billing_ledger_entries (
        society_id, unit_id, kind, direction, amount_paise, reason,
        created_at, created_by
      ) VALUES (
        v_soc, v_unit, 'adjustment', 'credit', v_am.fee_paise,
        'Amenity cancellation ' || v_bid::text || ': ' || v_am.name, v_cat, v_cby
      ) RETURNING id INTO v_credit;
    END IF;
  END IF;

  INSERT INTO public.amenity_bookings (
    id, society_id, amenity_id, slot_id, unit_id, booked_by, starts_at,
    ends_at, amenity_name, capacity, guest_count, fee_paise, rules_snapshot,
    rules_accepted, status, charge_ledger_id, credit_ledger_id, cancelled_at,
    cancelled_by, cancel_reason, created_at, client_request_id
  ) VALUES (
    v_bid, v_soc, v_am.id, v_slot.id, v_unit, v_user, v_s, v_e, v_am.name,
    v_am.capacity, v_g, v_am.fee_paise, v_am.rules, true,
    CASE WHEN v_st IN ('cancelled', 'awaiting_deposit') THEN v_st ELSE 'confirmed' END,
    v_charge, v_credit, v_cat, v_cby,
    CASE WHEN v_st = 'cancelled' THEN coalesce(p->>'cancel_reason', 'Cancelled by resident') END,
    v_ca, extensions.gen_random_uuid()
  );

  v_att := CASE WHEN v_st = 'used' THEN coalesce((p->>'attendees')::integer, greatest(v_g - 1, 1))
    WHEN v_st = 'no_show' THEN 0 END;
  INSERT INTO public.amenity_reservations (
    id, society_id, amenity_id, booking_id, unit_id, booked_by, slot_id,
    actual_starts_at, actual_ends_at, setup_minutes, cleanup_minutes,
    reserved_starts_at, reserved_ends_at, guest_count, booking_mode, capacity,
    status, source_kind, series_id, created_at, client_request_id,
    assigned_supervisor_membership_id
  ) VALUES (
    v_rid, v_soc, v_am.id, v_bid, v_unit, v_user, v_slot.id, v_s, v_e,
    v_am.setup_minutes, v_am.cleanup_minutes,
    v_s - v_am.setup_minutes * interval '1 minute',
    v_e + v_am.cleanup_minutes * interval '1 minute',
    v_g, v_am.booking_mode, v_am.capacity, v_st, 'booking',
    (p->>'series')::uuid, v_ca, extensions.gen_random_uuid(),
    CASE WHEN v_sup THEN (v_b->>'hkm')::uuid END
  );
  INSERT INTO public.amenity_reservation_spaces (
    reservation_id, society_id, space_amenity_id, capacity, booking_mode
  ) VALUES (v_rid, v_soc, v_am.id, v_am.capacity, v_am.booking_mode);

  IF coalesce(v_am.deposit_paise, 0) > 0 AND (v_b->>'expense')::boolean THEN
    INSERT INTO public.amenity_booking_deposits (
      booking_id, society_id, original_amount_paise, current_amount_paise,
      required_before_confirmation, created_at, created_by, updated_at, updated_by
    ) VALUES (
      v_bid, v_soc, v_am.deposit_paise, v_am.deposit_paise,
      v_am.deposit_required_before_confirmation, v_ca, v_user, v_ca, v_user
    );
  END IF;

  IF coalesce((p->>'audit')::boolean, true) THEN
    PERFORM private.demo_v2_audit(v_soc, v_user, v_role, 'amenity.book',
      'amenity_booking', v_bid::text, v_ca, jsonb_build_object(
        'starts_at', v_s, 'unit_id', v_unit, 'fee_paise', v_am.fee_paise,
        'deposit_paise', CASE WHEN (v_b->>'expense')::boolean THEN v_am.deposit_paise END,
        'status', v_init, 'reservation_id', v_rid,
        'setup_minutes', v_am.setup_minutes, 'cleanup_minutes', v_am.cleanup_minutes));
  END IF;
  IF v_st = 'cancelled' THEN
    PERFORM private.demo_v2_audit(v_soc, v_cby,
      CASE WHEN v_cby = v_admin THEN 'admin' ELSE 'resident' END,
      'amenity.cancel', 'amenity_booking', v_bid::text, v_cat,
      jsonb_build_object('admin_cancel', v_cby = v_admin,
        'credit_paise', CASE WHEN v_credit IS NOT NULL THEN v_am.fee_paise ELSE 0 END,
        'status_before', v_init));
  END IF;
  IF v_sup THEN
    PERFORM private.demo_v2_audit(v_soc, v_admin, 'admin',
      'amenity.inspection.assign', 'amenity_reservation', v_rid::text,
      least(v_ca + interval '1 day', v_now - interval '3 hours'),
      jsonb_build_object('supervisor_membership_id', v_b->>'hkm'));
  END IF;

  IF v_st IN ('used', 'no_show') AND (v_am.fee_paise > 0 OR v_st = 'no_show') THEN
    v_rec := CASE WHEN v_sup THEN (v_b->>'hk')::uuid ELSE v_admin END;
    INSERT INTO public.amenity_checks (
      society_id, reservation_id, phase, attendee_count, note, recorded_at,
      recorded_by, client_request_id
    ) VALUES (
      v_soc, v_rid, 'before', NULL,
      'Venue clean and ready; lights, fans and fittings checked.',
      v_s - interval '30 minutes', v_rec, extensions.gen_random_uuid()
    ), (
      v_soc, v_rid, 'attendance', v_att,
      CASE WHEN v_st = 'no_show' THEN 'Nobody from the household arrived during the slot.'
        ELSE 'Guests arrived on time; count taken at the entrance.' END,
      v_s + interval '30 minutes', v_rec, extensions.gen_random_uuid()
    );
    IF v_st = 'used' THEN
      INSERT INTO public.amenity_checks (
        society_id, reservation_id, phase, attendee_count, note, recorded_at,
        recorded_by, client_request_id
      ) VALUES (
        v_soc, v_rid, 'after', NULL,
        coalesce(p->>'after_note', 'Venue handed back clean; no damage seen.'),
        v_e + interval '30 minutes', v_rec, extensions.gen_random_uuid()
      );
    END IF;
  END IF;

  IF v_st = 'used' THEN
    v_rec := extensions.gen_random_uuid();
    INSERT INTO public.amenity_activity_records (
      id, society_id, source_kind, amenity_booking_id, activity_kind, event_at,
      note, client_request_id, created_at, created_by
    ) VALUES (
      v_rec, v_soc, 'amenity_booking', v_bid, 'use', v_s + interval '5 minutes',
      NULL, extensions.gen_random_uuid(), v_e + interval '45 minutes', v_admin
    );
    PERFORM private.demo_v2_audit(v_soc, v_admin, 'admin',
      'amenity.activity.record', 'amenity_activity_record', v_rec::text,
      v_e + interval '45 minutes', jsonb_build_object(
        'source_kind', 'amenity_booking', 'source_id', v_bid,
        'activity_kind', 'use', 'event_at', v_s + interval '5 minutes'));
  END IF;

  RETURN jsonb_build_object('booking', v_bid, 'reservation', v_rid,
    'starts_at', v_s, 'ends_at', v_e, 'created_at', v_ca, 'unit', v_unit,
    'user', v_user, 'cancelled_at', v_cat);
END;
$$;

-- Adds linked equipment to a booking reservation in its final state.
-- Keys: bk (result of demo_v2_amenity_book), eq, qty, st, lost, cancel_at,
-- replaced (true when the household accepted an equivalent item).
CREATE FUNCTION private.demo_v2_amenity_item(p jsonb)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
#variable_conflict use_variable
DECLARE
  v_b jsonb := p->'b';
  v_soc uuid := (v_b->>'soc')::uuid;
  v_admin uuid := (v_b->>'admin')::uuid;
  v_now timestamptz := (v_b->>'now')::timestamptz;
  v_bk jsonb := p->'bk';
  v_eq public.amenity_equipment;
  v_qty integer := (p->>'qty')::integer;
  v_st text := coalesce(p->>'st', 'reserved');
  v_lost integer := coalesce((p->>'lost')::integer, 0);
  v_id uuid := extensions.gen_random_uuid();
  v_user uuid := (v_bk->>'user')::uuid;
  v_unit uuid := (v_bk->>'unit')::uuid;
  v_s timestamptz := (v_bk->>'starts_at')::timestamptz;
  v_e timestamptz := (v_bk->>'ends_at')::timestamptz;
  v_ca timestamptz := (v_bk->>'created_at')::timestamptz + interval '10 minutes';
  v_cat timestamptz;
  v_charge bigint;
  v_credit bigint;
  v_issued integer := 0;
  v_returned integer := 0;
  v_act uuid;
BEGIN
  SELECT * INTO v_eq FROM public.amenity_equipment
  WHERE society_id = v_soc AND id = (p->>'eq')::uuid;
  IF v_eq.fee_paise > 0 AND (v_b->>'billing')::boolean THEN
    INSERT INTO public.billing_ledger_entries (
      society_id, unit_id, kind, direction, amount_paise, reason, created_at, created_by
    ) VALUES (
      v_soc, v_unit, 'adjustment', 'debit', v_eq.fee_paise * v_qty,
      'Amenity equipment ' || v_eq.name || ': ' || v_qty, v_ca, v_user
    ) RETURNING id INTO v_charge;
  END IF;
  IF v_st = 'cancelled' THEN
    v_cat := least(coalesce((p->>'cancel_at')::timestamptz, v_ca + interval '1 day'),
      v_now - interval '2 hours');
    IF v_charge IS NOT NULL THEN
      INSERT INTO public.billing_ledger_entries (
        society_id, unit_id, kind, direction, amount_paise, reason, created_at, created_by
      ) VALUES (
        v_soc, v_unit, 'adjustment', 'credit', v_eq.fee_paise * v_qty,
        'Amenity equipment cancellation ' || v_id::text, v_cat, v_user
      ) RETURNING id INTO v_credit;
    END IF;
  END IF;
  IF v_st IN ('issued', 'returned', 'missing', 'damaged') THEN
    v_issued := v_qty;
  END IF;
  IF v_st = 'returned' THEN
    v_returned := v_qty;
  ELSIF v_st IN ('missing', 'damaged') THEN
    v_returned := v_qty - v_lost;
  END IF;

  INSERT INTO public.amenity_equipment_reservations (
    id, society_id, equipment_id, reservation_id, quantity, fee_paise,
    deposit_paise, issued_quantity, returned_quantity, status, version,
    client_request_id, created_at, created_by, updated_at, updated_by,
    charge_ledger_id, deposit_total_paise, fee_total_paise, unit_id,
    credit_ledger_id
  ) VALUES (
    v_id, v_soc, v_eq.id, (v_bk->>'reservation')::uuid, v_qty, v_eq.fee_paise,
    v_eq.deposit_paise, v_issued, v_returned, v_st,
    CASE v_st WHEN 'reserved' THEN 1 WHEN 'cancelled' THEN 2 WHEN 'issued' THEN 2 ELSE 3 END,
    extensions.gen_random_uuid(), v_ca, v_user,
    coalesce(v_cat, CASE WHEN v_st = 'issued' THEN v_s - interval '15 minutes'
      WHEN v_st IN ('returned', 'missing', 'damaged') THEN v_e + interval '20 minutes'
      ELSE v_ca END),
    CASE WHEN v_st IN ('reserved', 'cancelled') THEN v_user ELSE v_admin END,
    v_charge, v_eq.deposit_paise * v_qty, v_eq.fee_paise * v_qty, v_unit, v_credit
  );

  IF v_eq.deposit_paise > 0 AND (v_b->>'expense')::boolean THEN
    INSERT INTO public.amenity_booking_deposits AS d (
      booking_id, society_id, original_amount_paise, current_amount_paise,
      required_before_confirmation, created_at, created_by, updated_at, updated_by
    ) VALUES (
      (v_bk->>'booking')::uuid, v_soc, v_eq.deposit_paise * v_qty,
      v_eq.deposit_paise * v_qty, true, v_ca, v_user, v_ca, v_user
    )
    ON CONFLICT (booking_id) DO UPDATE
    SET original_amount_paise = d.original_amount_paise + excluded.original_amount_paise,
      current_amount_paise = d.current_amount_paise + excluded.current_amount_paise,
      required_before_confirmation = true,
      updated_at = excluded.updated_at, updated_by = excluded.updated_by;
  END IF;

  INSERT INTO public.amenity_equipment_events (
    society_id, equipment_reservation_id, action, quantity, note, changed_at,
    changed_by, request_id
  ) VALUES (
    v_soc, v_id, 'reserved', v_qty, 'Reserved for the linked facility booking',
    v_ca, v_user, 'demo-seed'
  );
  IF coalesce((p->>'replaced')::boolean, false) THEN
    INSERT INTO public.amenity_equipment_events (
      society_id, equipment_reservation_id, action, quantity, note, changed_at,
      changed_by, request_id
    ) VALUES (
      v_soc, v_id, 'replaced', v_qty,
      'Household accepted the offered equivalent at the original price.',
      v_ca, v_user, 'demo-seed'
    );
  END IF;
  IF v_issued > 0 THEN
    INSERT INTO public.amenity_equipment_events (
      society_id, equipment_reservation_id, action, quantity, note, changed_at,
      changed_by, request_id
    ) VALUES (
      v_soc, v_id, 'issued', v_qty, 'Handed over at the clubhouse store.',
      v_s - interval '15 minutes', v_admin, 'demo-seed'
    );
    v_act := extensions.gen_random_uuid();
    INSERT INTO public.amenity_activity_records (
      id, society_id, source_kind, amenity_booking_id, activity_kind, event_at,
      note, client_request_id, created_at, created_by
    ) VALUES (
      v_act, v_soc, 'amenity_booking', (v_bk->>'booking')::uuid, 'issue',
      v_s - interval '15 minutes', left(v_eq.name || ' x ' || v_qty || ' issued', 500),
      extensions.gen_random_uuid(), v_s - interval '10 minutes', v_admin
    );
    PERFORM private.demo_v2_audit(v_soc, v_admin, 'admin',
      'amenity.activity.record', 'amenity_activity_record', v_act::text,
      v_s - interval '10 minutes', jsonb_build_object(
        'source_kind', 'amenity_booking', 'source_id', v_bk->>'booking',
        'activity_kind', 'issue', 'event_at', v_s - interval '15 minutes'));
  END IF;
  IF v_st IN ('returned', 'missing', 'damaged') THEN
    INSERT INTO public.amenity_equipment_events (
      society_id, equipment_reservation_id, action, quantity, note,
      evidence_path, changed_at, changed_by, request_id
    ) VALUES (
      v_soc, v_id, v_st,
      CASE WHEN v_st = 'returned' THEN v_qty ELSE greatest(v_lost, 1) END,
      CASE v_st WHEN 'returned' THEN 'All items counted back into the store.'
        WHEN 'missing' THEN 'Items not found at the venue after the event.'
        ELSE 'Returned with visible damage; set aside for repair.' END,
      NULL, v_e + interval '20 minutes', v_admin, 'demo-seed'
    );
  END IF;
  IF v_st = 'cancelled' THEN
    INSERT INTO public.amenity_equipment_events (
      society_id, equipment_reservation_id, action, quantity, note, changed_at,
      changed_by, request_id
    ) VALUES (
      v_soc, v_id, 'cancelled', v_qty, 'Household no longer needs this item.',
      v_cat, v_user, 'demo-seed'
    );
  END IF;
  RETURN v_id;
END;
$$;

-- Opens a damage case and replays its lifecycle up to the final state.
-- Keys: bk, amount, reason, opened, resp (agree|dispute), resp_at, resp_note,
-- resolve_amount, resolution, resolved_at, settle_at.
CREATE FUNCTION private.demo_v2_amenity_damage(p jsonb)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
#variable_conflict use_variable
DECLARE
  v_b jsonb := p->'b';
  v_soc uuid := (v_b->>'soc')::uuid;
  v_admin uuid := (v_b->>'admin')::uuid;
  v_bk jsonb := p->'bk';
  v_bid uuid := (v_bk->>'booking')::uuid;
  v_unit uuid := (v_bk->>'unit')::uuid;
  v_user uuid := (v_bk->>'user')::uuid;
  v_id uuid := extensions.gen_random_uuid();
  v_open timestamptz := (p->>'opened')::timestamptz;
  v_t timestamptz;
  v_row jsonb;
  v_prev jsonb;
  v_ev jsonb := '[]'::jsonb;
  v_held bigint;
  v_ded bigint;
  v_fine bigint;
  v_dev uuid;
  v_fin boolean;
  v_x jsonb;
BEGIN
  v_row := jsonb_build_object(
    'id', v_id, 'society_id', v_soc, 'reservation_id', v_bk->>'reservation',
    'booking_id', v_bid, 'amount_paise', (p->>'amount')::bigint,
    'evidence_path', v_soc::text || '/amenity-deposits/' || v_bid::text || '/'
      || extensions.gen_random_uuid()::text || '.jpg',
    'reason', p->>'reason', 'status', 'awaiting_response',
    'response_deadline', v_open + interval '7 days', 'version', 1,
    'client_request_id', extensions.gen_random_uuid(), 'created_at', v_open,
    'created_by', v_admin, 'updated_at', v_open, 'updated_by', v_admin);
  v_ev := v_ev || jsonb_build_object('action', 'opened', 'before', NULL,
    'after', v_row, 'by', v_admin, 'at', v_open);

  IF p ? 'resp' THEN
    v_t := (p->>'resp_at')::timestamptz;
    v_row := v_row || jsonb_build_object(
      'status', CASE WHEN p->>'resp' = 'agree' THEN 'agreed' ELSE 'disputed' END,
      'household_response', p->>'resp', 'household_note', p->>'resp_note',
      'responded_at', v_t, 'responded_by', v_user,
      'version', (v_row->>'version')::integer + 1,
      'updated_at', v_t, 'updated_by', v_user);
    v_ev := v_ev || jsonb_build_object('action', 'responded',
      'before', jsonb_build_object('status', 'awaiting_response'),
      'after', v_row, 'by', v_user, 'at', v_t);
  END IF;

  IF p ? 'resolution' THEN
    v_t := (p->>'resolved_at')::timestamptz;
    v_prev := jsonb_build_object('status', 'disputed', 'amount_paise', v_row->'amount_paise');
    v_row := v_row || jsonb_build_object(
      'amount_paise', CASE WHEN (p->>'resolve_amount')::bigint = 0
        THEN (v_row->>'amount_paise')::bigint ELSE (p->>'resolve_amount')::bigint END,
      'status', CASE WHEN (p->>'resolve_amount')::bigint = 0 THEN 'cancelled' ELSE 'agreed' END,
      'resolution_note', p->>'resolution',
      'version', (v_row->>'version')::integer + 1,
      'updated_at', v_t, 'updated_by', v_admin);
    v_ev := v_ev || jsonb_build_object('action', 'resolved', 'before', v_prev,
      'after', v_row, 'by', v_admin, 'at', v_t);
  END IF;

  IF p ? 'settle_at' THEN
    v_t := (p->>'settle_at')::timestamptz;
    SELECT t.held_paise INTO v_held FROM private.amenity_deposit_totals(v_soc, v_bid) AS t;
    v_ded := least((v_row->>'amount_paise')::bigint, coalesce(v_held, 0));
    v_fine := (v_row->>'amount_paise')::bigint - v_ded;
    v_fin := (v_b->>'billing')::boolean AND EXISTS (
      SELECT 1 FROM public.unit_occupants AS o
      WHERE o.society_id = v_soc AND o.unit_id = v_unit AND o.status = 'active');
  END IF;
  -- Settling would raise a billing fine owned by another group; leave it agreed.
  IF p ? 'settle_at' AND NOT (v_fine > 0 AND v_fin) THEN
    IF v_fine = 0 AND v_ded > 0 THEN
      v_dev := private.demo_v2_amenity_dep(jsonb_build_object('b', v_b,
        'booking', v_bid, 'kind', 'deduction', 'amount', v_ded,
        'date', (v_t AT TIME ZONE 'Asia/Kolkata')::date, 'at', v_t,
        'reason', v_row->>'reason', 'evidence', v_row->>'evidence_path'));
    END IF;
    v_row := v_row || jsonb_build_object(
      'status', CASE WHEN v_fine > 0 THEN 'manual_required' ELSE 'settled' END,
      'settlement_mode', 'deposit_first', 'deduction_paise', v_ded,
      'fine_paise', v_fine, 'refund_paise', 0, 'deposit_event_id', v_dev,
      'settled_at', v_t, 'settled_by', v_admin,
      'version', (v_row->>'version')::integer + 1,
      'updated_at', v_t, 'updated_by', v_admin);
    v_ev := v_ev || jsonb_build_object(
      'action', CASE WHEN v_fine > 0 THEN 'held' ELSE 'settled' END,
      'before', NULL, 'after', v_row, 'by', v_admin, 'at', v_t);
  END IF;

  INSERT INTO public.amenity_damage_cases
  SELECT * FROM jsonb_populate_record(NULL::public.amenity_damage_cases, v_row);
  FOR v_x IN SELECT value FROM jsonb_array_elements(v_ev) LOOP
    INSERT INTO public.amenity_damage_events (
      society_id, case_id, action, before, after, changed_by, changed_at, request_id
    ) VALUES (
      v_soc, v_id, v_x->>'action', v_x->'before',
      jsonb_strip_nulls(v_x->'after') || jsonb_build_object('id', v_id),
      (v_x->>'by')::uuid, (v_x->>'at')::timestamptz, 'demo-seed'
    );
  END LOOP;
  RETURN v_id;
END;
$$;

-- Creates a standalone equipment hire in its final state, with charge,
-- optional cancellation credit and deposit events.
-- Keys: eq, u, s, e, qty, st, ca, cancel_at, sup, dep [{kind, amount, date, reason}].
CREATE FUNCTION private.demo_v2_amenity_hire(p jsonb)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
#variable_conflict use_variable
DECLARE
  v_b jsonb := p->'b';
  v_soc uuid := (v_b->>'soc')::uuid;
  v_admin uuid := (v_b->>'admin')::uuid;
  v_eq public.amenity_equipment;
  v_unit uuid := (p->'u'->>'id')::uuid;
  v_user uuid := coalesce((p->'u'->'primary'->>'userId')::uuid, v_admin);
  v_qty integer := coalesce((p->>'qty')::integer, 1);
  v_st text := p->>'st';
  v_ca timestamptz := (p->>'ca')::timestamptz;
  v_cat timestamptz := (p->>'cancel_at')::timestamptz;
  v_id uuid := extensions.gen_random_uuid();
  v_charge bigint;
  v_credit bigint;
  v_held bigint := 0;
  v_x jsonb;
BEGIN
  SELECT * INTO v_eq FROM public.amenity_equipment
  WHERE society_id = v_soc AND id = (p->>'eq')::uuid;
  IF v_eq.fee_paise > 0 AND (v_b->>'billing')::boolean THEN
    INSERT INTO public.billing_ledger_entries (
      society_id, unit_id, kind, direction, amount_paise, reason, created_at, created_by
    ) VALUES (
      v_soc, v_unit, 'adjustment', 'debit', v_eq.fee_paise * v_qty,
      'Standalone equipment ' || v_eq.name || ': ' || v_qty, v_ca, v_user
    ) RETURNING id INTO v_charge;
    IF v_st = 'cancelled' THEN
      INSERT INTO public.billing_ledger_entries (
        society_id, unit_id, kind, direction, amount_paise, reason, created_at, created_by
      ) VALUES (
        v_soc, v_unit, 'adjustment', 'credit', v_eq.fee_paise * v_qty,
        'Amenity equipment cancellation ' || v_id::text, v_cat, v_user
      ) RETURNING id INTO v_credit;
    END IF;
  END IF;
  SELECT coalesce(sum(CASE WHEN x->>'kind' = 'receipt' THEN (x->>'amount')::bigint
    ELSE -(x->>'amount')::bigint END), 0) INTO v_held
  FROM jsonb_array_elements(coalesce(p->'dep', '[]'::jsonb)) AS x;

  INSERT INTO public.amenity_equipment_hires (
    id, society_id, equipment_id, unit_id, booked_by, starts_at, ends_at,
    quantity, fee_total_paise, deposit_total_paise, deposit_held_paise,
    charge_ledger_id, assigned_supervisor_membership_id, status,
    client_request_id, version, created_at, created_by, updated_at,
    updated_by, credit_ledger_id
  ) VALUES (
    v_id, v_soc, v_eq.id, v_unit, v_user, (p->>'s')::timestamptz,
    (p->>'e')::timestamptz, v_qty, v_eq.fee_paise * v_qty,
    v_eq.deposit_paise * v_qty, v_held, v_charge,
    CASE WHEN coalesce((p->>'sup')::boolean, false) THEN (v_b->>'hkm')::uuid END,
    v_st, extensions.gen_random_uuid(),
    1 + jsonb_array_length(coalesce(p->'dep', '[]'::jsonb))
      + CASE WHEN v_st IN ('awaiting_deposit', 'confirmed') THEN 0 ELSE 1 END,
    v_ca, v_user, coalesce(v_cat, v_ca), v_user, v_credit
  );
  FOR v_x IN SELECT value FROM jsonb_array_elements(coalesce(p->'dep', '[]'::jsonb)) LOOP
    INSERT INTO public.amenity_equipment_hire_deposit_events (
      society_id, hire_id, kind, amount_paise, event_date, evidence_path,
      reason, created_at, created_by, request_id
    ) VALUES (
      v_soc, v_id, v_x->>'kind', (v_x->>'amount')::bigint, (v_x->>'date')::date,
      v_soc::text || '/amenity-hire-deposits/' || v_id::text || '/'
        || extensions.gen_random_uuid()::text || '.jpg',
      v_x->>'reason', private.demo_v2_at((v_x->>'date')::date, 0, '12:15'),
      v_admin, 'demo-seed'
    );
  END LOOP;
  RETURN v_id;
END;
$$;

-- Creates one programme session with its venue reservation and link rows.
-- Keys: batch, venue, s, e, seats, st (scheduled|delivered|cancelled|no_show),
-- fee (cancelled fee), at (created), cancel_at, eq, eq_qty.
CREATE FUNCTION private.demo_v2_amenity_sess(p jsonb)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
#variable_conflict use_variable
DECLARE
  v_b jsonb := p->'b';
  v_soc uuid := (v_b->>'soc')::uuid;
  v_admin uuid := (v_b->>'admin')::uuid;
  v_am public.amenities;
  v_s timestamptz := (p->>'s')::timestamptz;
  v_e timestamptz := (p->>'e')::timestamptz;
  v_st text := coalesce(p->>'st', 'scheduled');
  v_at timestamptz := (p->>'at')::timestamptz;
  v_t timestamptz;
  v_rid uuid := extensions.gen_random_uuid();
  v_id uuid := extensions.gen_random_uuid();
  v_seats integer := (p->>'seats')::integer;
BEGIN
  SELECT * INTO v_am FROM public.amenities
  WHERE society_id = v_soc AND id = (p->>'venue')::uuid;
  INSERT INTO public.amenity_reservations (
    id, society_id, amenity_id, booking_id, unit_id, booked_by, slot_id,
    actual_starts_at, actual_ends_at, setup_minutes, cleanup_minutes,
    reserved_starts_at, reserved_ends_at, guest_count, booking_mode, capacity,
    status, source_kind, created_at, client_request_id
  ) VALUES (
    v_rid, v_soc, v_am.id, NULL, NULL, v_admin, NULL, v_s, v_e,
    v_am.setup_minutes, v_am.cleanup_minutes,
    v_s - v_am.setup_minutes * interval '1 minute',
    v_e + v_am.cleanup_minutes * interval '1 minute',
    greatest(1, v_seats - 1), v_am.booking_mode, v_am.capacity,
    CASE v_st WHEN 'cancelled' THEN 'cancelled' WHEN 'no_show' THEN 'no_show'
      ELSE 'confirmed' END,
    'programme', v_at, extensions.gen_random_uuid()
  );
  INSERT INTO public.amenity_reservation_spaces (
    reservation_id, society_id, space_amenity_id, capacity, booking_mode
  ) VALUES (v_rid, v_soc, v_am.id, v_am.capacity, v_am.booking_mode);

  v_t := least(CASE v_st WHEN 'delivered' THEN v_e + interval '10 minutes'
    WHEN 'cancelled' THEN coalesce((p->>'cancel_at')::timestamptz, v_s - interval '1 day')
    WHEN 'no_show' THEN v_e + interval '15 minutes' END, (v_b->>'now')::timestamptz);
  INSERT INTO public.amenity_sessions (
    id, society_id, batch_id, primary_reservation_id, starts_at, ends_at,
    seat_capacity, organiser_guest_count, status, cancelled_fee_paise,
    delivered_minutes, delivered_at, version, client_request_id, created_at,
    created_by, updated_at, updated_by
  ) VALUES (
    v_id, v_soc, (p->>'batch')::uuid, v_rid, v_s, v_e, v_seats,
    coalesce((p->>'guests')::integer, 0), v_st,
    CASE WHEN v_st = 'cancelled' THEN coalesce((p->>'fee')::bigint, 0) ELSE 0 END,
    CASE WHEN v_st = 'delivered'
      THEN (extract(epoch FROM v_e - v_s) / 60)::integer END,
    CASE WHEN v_st = 'delivered' THEN v_t END,
    CASE WHEN v_st = 'scheduled' THEN 1 ELSE 2 END,
    extensions.gen_random_uuid(), v_at, v_admin, coalesce(v_t, v_at), v_admin
  );
  INSERT INTO public.amenity_session_reservations (society_id, session_id, reservation_id)
  VALUES (v_soc, v_id, v_rid);
  IF p ? 'eq' THEN
    INSERT INTO public.amenity_session_equipment (society_id, session_id, equipment_id, quantity)
    VALUES (v_soc, v_id, (p->>'eq')::uuid, coalesce((p->>'eq_qty')::integer, 1));
  END IF;
  PERFORM private.demo_v2_audit(v_soc, v_admin, 'admin',
    'amenity.programme_session.save', 'amenity_session', v_id::text, v_at,
    jsonb_build_object('amenity_ids', jsonb_build_array(v_am.id), 'seats', v_seats));
  IF v_st IN ('delivered', 'cancelled') THEN
    PERFORM private.demo_v2_audit(v_soc, v_admin, 'admin',
      'amenity.programme_session.transition', 'amenity_session', v_id::text, v_t,
      jsonb_build_object('action', CASE WHEN v_st = 'delivered' THEN 'delivered' ELSE 'cancel' END));
  END IF;
  RETURN v_id;
END;
$$;

-- Issues a venue statement from the app's own preview. Must run as an admin.
-- Keys: ag, month, at, version.
CREATE FUNCTION private.demo_v2_amenity_stmt(p jsonb)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
#variable_conflict use_variable
DECLARE
  v_b jsonb := p->'b';
  v_soc uuid := (v_b->>'soc')::uuid;
  v_admin uuid := (v_b->>'admin')::uuid;
  v_ag public.amenity_hire_agreements;
  v_m date := (p->>'month')::date;
  v_at timestamptz := (p->>'at')::timestamptz;
  v_pv jsonb;
  v_id uuid := extensions.gen_random_uuid();
  v_ver integer := coalesce((p->>'version')::integer, 1);
BEGIN
  SELECT * INTO v_ag FROM public.amenity_hire_agreements
  WHERE society_id = v_soc AND id = (p->>'ag')::uuid;
  v_pv := public.amenity_venue_statement_preview(v_soc, v_ag.id, v_m);
  INSERT INTO public.amenity_venue_statements (
    id, society_id, agreement_id, period_month, version, rate_snapshot,
    due_date, subtotal_paise, equipment_paise, credit_paise, amount_due_paise,
    paid_paise, dispute_paise, status, issued_at, issued_by, request_id
  ) VALUES (
    v_id, v_soc, v_ag.id, v_m, v_ver, coalesce(v_pv->'rate_snapshot', '{}'::jsonb),
    (v_m + interval '1 month')::date - 1 + v_ag.due_days,
    coalesce((v_pv->>'subtotal_paise')::bigint, 0),
    coalesce((v_pv->>'equipment_paise')::bigint, 0),
    coalesce((v_pv->>'credit_paise')::bigint, 0),
    coalesce((v_pv->>'amount_due_paise')::bigint, 0),
    0, 0, 'issued', v_at, v_admin, 'demo-seed-' || v_id::text
  );
  INSERT INTO public.amenity_venue_statement_lines (
    society_id, statement_id, session_id, line_kind, description, basis,
    quantity, rate_paise, amount_paise
  )
  SELECT v_soc, v_id, (l->>'session_id')::uuid, l->>'line_kind',
    l->>'description', l->>'basis', (l->>'quantity')::numeric,
    (l->>'rate_paise')::bigint, (l->>'amount_paise')::bigint
  FROM jsonb_array_elements(coalesce(v_pv->'lines', '[]'::jsonb)) AS l;
  PERFORM private.demo_v2_audit(v_soc, v_admin, 'admin',
    'amenity.venue_statement.issue', 'amenity_venue_statement', v_id::text, v_at,
    jsonb_build_object('period_month', v_m, 'version', v_ver));
  RETURN v_id;
END;
$$;

-- Records an Accounts income receipt and links it to a venue statement.
-- Keys: st, amount, date, ref. Returns the book entry id or NULL.
CREATE FUNCTION private.demo_v2_amenity_pay(p jsonb)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
#variable_conflict use_variable
DECLARE
  v_b jsonb := p->'b';
  v_soc uuid := (v_b->>'soc')::uuid;
  v_admin uuid := (v_b->>'admin')::uuid;
  v_stmt public.amenity_venue_statements;
  v_org text;
  v_amt bigint := (p->>'amount')::bigint;
  v_entry uuid;
  v_d date;
  v_at timestamptz;
  v_rc uuid := extensions.gen_random_uuid();
BEGIN
  IF NOT (v_b->>'expense')::boolean THEN
    RETURN NULL;
  END IF;
  SELECT * INTO v_stmt FROM public.amenity_venue_statements
  WHERE society_id = v_soc AND id = (p->>'st')::uuid;
  SELECT o.name INTO v_org
  FROM public.amenity_hire_agreements AS a
  JOIN public.amenity_organisers AS o ON o.society_id = a.society_id AND o.id = a.organiser_id
  WHERE a.society_id = v_soc AND a.id = v_stmt.agreement_id;
  v_entry := private.demo_v2_amenity_entry(jsonb_build_object('b', v_b,
    'date', p->>'date', 'at', private.demo_v2_at((p->>'date')::date, 0, '16:00'),
    'dir', 'in', 'amount', v_amt, 'source', 'income', 'income_kind', 'other',
    'cp', v_org, 'ref', p->>'ref',
    'desc', 'Venue hire for ' || to_char(v_stmt.period_month, 'FMMonth YYYY')));
  IF v_entry IS NULL THEN
    RETURN NULL;
  END IF;
  SELECT entry_date, created_at INTO v_d, v_at
  FROM public.expense_book_entries WHERE society_id = v_soc AND id = v_entry;
  INSERT INTO public.amenity_hire_receipts (
    id, society_id, statement_id, expense_entry_id, amount_paise,
    client_request_id, created_at, created_by
  ) VALUES (
    v_rc, v_soc, v_stmt.id, v_entry, v_amt, extensions.gen_random_uuid(),
    v_at + interval '5 minutes', v_admin
  );
  UPDATE public.amenity_venue_statements
  SET paid_paise = paid_paise + v_amt,
    status = CASE WHEN dispute_paise > 0 THEN 'disputed'
      WHEN paid_paise + v_amt >= amount_due_paise THEN 'settled'
      ELSE 'part_paid' END
  WHERE society_id = v_soc AND id = v_stmt.id;
  PERFORM private.demo_v2_audit(v_soc, v_admin, 'admin', 'expense.income.record',
    'expense_book_entry', v_entry::text, v_at, jsonb_build_object(
      'amount_paise', v_amt, 'entry_date', v_d, 'income_kind', 'other',
      'account_id', v_b->>'account'));
  PERFORM private.demo_v2_audit(v_soc, v_admin, 'admin', 'amenity.hire_receipt.link',
    'amenity_hire_receipt', v_rc::text, v_at + interval '5 minutes',
    jsonb_build_object('statement_id', v_stmt.id, 'expense_entry_id', v_entry,
      'amount_paise', v_amt));
  RETURN v_entry;
END;
$$;

-- Opens a statement dispute and optionally resolves or rejects it.
-- Keys: st, amount, reason, opened, decision, resolution, resolved_at.
-- Returns the statement that is current afterwards.
CREATE FUNCTION private.demo_v2_amenity_disp(p jsonb)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
#variable_conflict use_variable
DECLARE
  v_b jsonb := p->'b';
  v_soc uuid := (v_b->>'soc')::uuid;
  v_admin uuid := (v_b->>'admin')::uuid;
  v_stmt public.amenity_venue_statements;
  v_amt bigint := (p->>'amount')::bigint;
  v_id uuid := extensions.gen_random_uuid();
  v_new uuid;
  v_t timestamptz := (p->>'resolved_at')::timestamptz;
  v_dec text := p->>'decision';
BEGIN
  SELECT * INTO v_stmt FROM public.amenity_venue_statements
  WHERE society_id = v_soc AND id = (p->>'st')::uuid;
  v_amt := least(v_amt, v_stmt.amount_due_paise);
  INSERT INTO public.amenity_statement_disputes (
    id, society_id, statement_id, amount_paise, reason, status, resolution,
    opened_at, opened_by, resolved_at, resolved_by, client_request_id
  ) VALUES (
    v_id, v_soc, v_stmt.id, v_amt, p->>'reason', coalesce(v_dec, 'open'),
    p->>'resolution', (p->>'opened')::timestamptz, v_admin,
    v_t, CASE WHEN v_dec IS NOT NULL THEN v_admin END,
    extensions.gen_random_uuid()
  );
  PERFORM private.demo_v2_audit(v_soc, v_admin, 'admin',
    'amenity.statement_dispute.open', 'amenity_statement_dispute', v_id::text,
    (p->>'opened')::timestamptz, jsonb_build_object('amount_paise', v_amt));
  IF v_dec IS NULL THEN
    UPDATE public.amenity_venue_statements
    SET dispute_paise = dispute_paise + v_amt, status = 'disputed'
    WHERE society_id = v_soc AND id = v_stmt.id;
    RETURN v_stmt.id;
  END IF;

  IF v_dec = 'rejected' THEN
    UPDATE public.amenity_venue_statements
    SET status = CASE WHEN paid_paise = 0 THEN 'issued'
      WHEN paid_paise >= amount_due_paise THEN 'settled' ELSE 'part_paid' END
    WHERE society_id = v_soc AND id = v_stmt.id;
    v_new := v_stmt.id;
  ELSE
    v_new := extensions.gen_random_uuid();
    INSERT INTO public.amenity_venue_statements (
      id, society_id, agreement_id, period_month, version, rate_snapshot,
      due_date, subtotal_paise, equipment_paise, credit_paise, amount_due_paise,
      paid_paise, dispute_paise, status, issued_at, issued_by, request_id
    ) VALUES (
      v_new, v_soc, v_stmt.agreement_id, v_stmt.period_month, v_stmt.version + 1,
      v_stmt.rate_snapshot, v_stmt.due_date, v_stmt.subtotal_paise,
      v_stmt.equipment_paise, v_stmt.credit_paise + v_amt,
      v_stmt.amount_due_paise - v_amt, v_stmt.paid_paise, 0,
      CASE WHEN v_stmt.paid_paise = 0 THEN 'issued'
        WHEN v_stmt.paid_paise >= v_stmt.amount_due_paise - v_amt THEN 'settled'
        ELSE 'part_paid' END,
      v_t, v_admin, 'demo-seed-' || v_new::text
    );
    INSERT INTO public.amenity_venue_statement_lines (
      society_id, statement_id, session_id, line_kind, description, basis,
      quantity, rate_paise, amount_paise
    )
    SELECT v_soc, v_new, session_id, line_kind, description, basis, quantity,
      rate_paise, amount_paise
    FROM public.amenity_venue_statement_lines
    WHERE society_id = v_soc AND statement_id = v_stmt.id;
    INSERT INTO public.amenity_venue_statement_lines (
      society_id, statement_id, session_id, line_kind, description, basis,
      quantity, rate_paise, amount_paise
    ) VALUES (
      v_soc, v_new, NULL, 'adjustment',
      left('Accepted statement dispute: ' || (p->>'resolution'), 500),
      'Reasoned dispute credit recorded separately', 1, 0, 0
    );
    PERFORM pg_catalog.set_config('homeish.amenity_hire_receipt_reversal', 'on', true);
    UPDATE public.amenity_hire_receipts SET statement_id = v_new
    WHERE society_id = v_soc AND statement_id = v_stmt.id;
    PERFORM pg_catalog.set_config('homeish.amenity_hire_receipt_reversal', 'off', true);
    UPDATE public.amenity_venue_statements
    SET status = 'superseded', superseded_at = v_t, superseded_by = v_admin
    WHERE society_id = v_soc AND id = v_stmt.id;
  END IF;
  PERFORM private.demo_v2_audit(v_soc, v_admin, 'admin',
    'amenity.statement_dispute.resolve', 'amenity_statement_dispute', v_id::text,
    v_t, jsonb_build_object('decision', v_dec,
      'replacement_statement_id', CASE WHEN v_dec = 'resolved' THEN v_new END));
  RETURN v_new;
END;
$$;

-- Amenity settings, recurring slots, equipment master and closures.
-- Returns {equipment key: id}.
CREATE FUNCTION private.demo_v2_amenity_setup(p jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
#variable_conflict use_variable
DECLARE
  v_b jsonb := p->'b';
  v_soc uuid := (v_b->>'soc')::uuid;
  v_admin uuid := (v_b->>'admin')::uuid;
  v_reset date := (v_b->>'reset')::date;
  v_am jsonb := p->'am';
  v_at timestamptz := (p->>'settings_at')::timestamptz;
  v_row public.amenities;
  v_eqrow public.amenity_equipment;
  v_eq jsonb := '{}'::jsonb;
  v_x record;
  v_c date;
  v_i integer := 0;
BEGIN
  UPDATE public.module_configs
  SET settings = coalesce(settings, '{}'::jsonb)
      || '{"equipment_hire_enabled": true, "damage_mode": "deposit_first"}'::jsonb,
    updated_at = v_at, updated_by = v_admin
  WHERE society_id = v_soc AND module_key = 'amenity';
  PERFORM private.demo_v2_audit(v_soc, v_admin, 'admin',
    'amenity.facility_settings.update', 'module', 'amenity', v_at,
    '{"equipment_hire_enabled": true, "damage_mode": "deposit_first"}'::jsonb);

  FOR v_x IN
    SELECT * FROM (VALUES
      ('hall', ARRAY['Accessible washroom', 'Ramp access'], 2, 0, true),
      ('pool', ARRAY['Pool hoist', 'Step-free changing room'], NULL, 4, false),
      ('gym', ARRAY['Step-free entry'], NULL, 0, false),
      ('badminton', ARRAY[]::text[], 3, 0, false),
      ('theatre', ARRAY['Wheelchair space in front row'], 2, 0, false),
      ('yoga', ARRAY['Ground floor', 'Step-free entry'], NULL, 5, false)
    ) AS t(k, feats, peak, guests, dep_first)
  LOOP
    SELECT * INTO v_row FROM public.amenities
    WHERE society_id = v_soc AND id = (v_am->>v_x.k)::uuid;
    UPDATE public.amenities
    SET accessibility_features = v_x.feats, weekly_peak_limit = v_x.peak,
      programme_guest_limit = v_x.guests,
      deposit_required_before_confirmation = v_x.dep_first OR deposit_required_before_confirmation,
      updated_at = v_at, updated_by = v_admin
    WHERE society_id = v_soc AND id = v_row.id;
    PERFORM private.demo_v2_audit(v_soc, v_admin, 'admin', 'amenity.capacity.update',
      'amenity', v_row.id::text, v_at, jsonb_build_object(
        'parent_amenity_id', v_row.parent_amenity_id, 'booking_mode', v_row.booking_mode,
        'setup_minutes', v_row.setup_minutes, 'cleanup_minutes', v_row.cleanup_minutes,
        'lead_minutes', v_row.lead_minutes, 'accessibility_features', to_jsonb(v_x.feats)));
    IF v_x.guests > 0 THEN
      PERFORM private.demo_v2_audit(v_soc, v_admin, 'admin',
        'amenity.programme_guest_limit.set', 'amenity', v_row.id::text,
        v_at + interval '5 minutes', jsonb_build_object('limit', v_x.guests));
    END IF;
    IF v_x.dep_first AND (v_b->>'expense')::boolean THEN
      PERFORM private.demo_v2_audit(v_soc, v_admin, 'admin',
        'amenity.deposit_settings.update', 'amenity', v_row.id::text,
        v_at + interval '10 minutes',
        jsonb_build_object('deposit_paise', v_row.deposit_paise,
          'deposit_required_before_confirmation', true),
        jsonb_build_object('deposit_paise', v_row.deposit_paise,
          'deposit_required_before_confirmation', false));
    END IF;
  END LOOP;
  IF NOT (v_b->>'expense')::boolean THEN
    UPDATE public.amenities SET deposit_required_before_confirmation = false
    WHERE society_id = v_soc AND id = (v_am->>'hall')::uuid;
  END IF;

  WITH spec(k, days, win) AS (VALUES
    ('hall', ARRAY[0,1,2,3,4,5,6], ARRAY['09:00-13:00','14:00-18:00','18:30-22:30']),
    ('pool', ARRAY[0,2,3,4,5,6], ARRAY['06:00-08:00','08:00-10:00','16:00-18:00','18:00-20:00']),
    ('gym', ARRAY[0,1,2,3,4,5,6], ARRAY['05:30-08:30','08:30-11:30','17:00-20:00','20:00-22:00']),
    ('badminton', ARRAY[0,1,2,3,4,5,6], ARRAY['06:00-07:00','07:00-08:00','18:00-19:00','19:00-20:00','20:00-21:00']),
    ('tennis', ARRAY[0,1,2,3,4,5,6], ARRAY['06:00-07:00','07:00-08:00','17:00-18:00','18:00-19:00']),
    ('guest_room', ARRAY[0,1,2,3,4,5,6], ARRAY['12:00-22:00']),
    ('theatre', ARRAY[0,1,2,3,4,5,6], ARRAY['10:00-13:00','14:00-17:00','18:00-21:00']),
    ('yoga', ARRAY[0,1,2,3,4,5,6], ARRAY['06:00-07:00','07:00-08:00','18:00-19:00','19:00-20:00']),
    ('bbq', ARRAY[0,5,6], ARRAY['12:00-16:00','18:00-22:00'])
  )
  INSERT INTO public.amenity_slots (society_id, amenity_id, weekday, starts_local, ends_local, active)
  SELECT v_soc, (v_am->>spec.k)::uuid, d, split_part(w, '-', 1)::time, split_part(w, '-', 2)::time, true
  FROM spec, unnest(spec.days) AS d, unnest(spec.win) AS w;

  INSERT INTO public.audit_logs (
    society_id, actor_id, actor_role, action, entity_type, entity_id, "after",
    request_id, created_at
  )
  SELECT v_soc, v_admin, 'admin', 'amenity.save', 'amenity', a.id::text,
    jsonb_build_object('active', true, 'capacity', a.capacity, 'slots',
      (SELECT jsonb_agg(jsonb_build_object('weekday', s.weekday,
        'start', to_char(s.starts_local, 'HH24:MI'), 'end', to_char(s.ends_local, 'HH24:MI'))
        ORDER BY s.weekday, s.starts_local)
       FROM public.amenity_slots AS s WHERE s.society_id = v_soc AND s.amenity_id = a.id)),
    'demo-seed', v_at - interval '1 hour'
  FROM public.amenities AS a WHERE a.society_id = v_soc;

  FOR v_x IN
    SELECT * FROM (VALUES
      ('projector', 'Projector and screen', 'hall', 2, 50000, 100000, 0, true),
      ('chairs', 'Folding chairs', 'hall', 150, 1000, 0, 2, true),
      ('grill', 'BBQ grill', 'bbq', 2, 30000, 50000, 1, true),
      ('sound', 'Sound system', 'hall', 1, 80000, 200000, 1, true),
      ('pa', 'Portable PA speaker', NULL, 3, 40000, 150000, 2, true),
      ('spare_grill', 'Spare charcoal grill', 'bbq', 2, 30000, 50000, 0, true),
      ('racquets', 'Badminton racquet set', 'badminton', 4, 0, 0, 0, true),
      ('ball_machine', 'Tennis ball machine', 'tennis', 1, 20000, 0, 0, false)
    ) AS t(k, name, amenity, qty, fee, dep, unavail, active)
  LOOP
    v_i := v_i + 1;
    INSERT INTO public.amenity_equipment (
      society_id, amenity_id, name, quantity, fee_paise, deposit_paise, active,
      version, client_request_id, created_at, created_by, updated_at,
      updated_by, unavailable_quantity
    ) VALUES (
      v_soc, (v_am->>v_x.amenity)::uuid, v_x.name, v_x.qty, v_x.fee, v_x.dep,
      v_x.active, CASE WHEN v_x.unavail > 0 OR NOT v_x.active THEN 2 ELSE 1 END,
      extensions.gen_random_uuid(), v_at + v_i * interval '1 day', v_admin,
      v_at + v_i * interval '1 day', v_admin, v_x.unavail
    ) RETURNING * INTO v_eqrow;
    v_eq := v_eq || jsonb_build_object(v_x.k, v_eqrow.id);
    PERFORM private.demo_v2_audit(v_soc, v_admin, 'admin', 'core.amenity_equipment_save',
      'amenity_equipment', v_eqrow.id::text, v_at + v_i * interval '1 day', to_jsonb(v_eqrow));
  END LOOP;

  v_c := v_reset - 4 + CASE WHEN extract(dow FROM v_reset - 4) = 1 THEN 1 ELSE 0 END;
  INSERT INTO public.amenity_closures (
    society_id, amenity_id, starts_at, ends_at, closure_kind, reason, status,
    resolved_at, resolved_by, version, client_request_id, created_at,
    created_by, updated_at, updated_by
  ) VALUES
    (v_soc, (v_am->>'pool')::uuid, private.demo_v2_at(v_c, 0, '06:00'),
      private.demo_v2_at(v_c, -1, '14:00'), 'emergency',
      'Chlorine dosing pump failed; water being treated before reopening.',
      'resolved', private.demo_v2_at(v_c, -1, '13:30'), v_admin, 2,
      extensions.gen_random_uuid(), private.demo_v2_at(v_c, 0, '05:40'), v_admin,
      private.demo_v2_at(v_c, -1, '13:30'), v_admin),
    (v_soc, (v_am->>'pool')::uuid,
      private.demo_v2_at(private.demo_v2_amenity_dow(v_reset + 13, 1), 0, '06:00'),
      private.demo_v2_at(private.demo_v2_amenity_dow(v_reset + 13, 1), -1, '14:00'),
      'planned', 'Quarterly deep cleaning and filter backwash.', 'active', NULL, NULL, 1,
      extensions.gen_random_uuid(), private.demo_v2_at(v_reset, 3, '10:00'), v_admin,
      private.demo_v2_at(v_reset, 3, '10:00'), v_admin),
    (v_soc, (v_am->>'gym')::uuid, private.demo_v2_at(v_reset, 1, '05:00'),
      private.demo_v2_at(v_reset, -2, '22:00'), 'emergency',
      'Treadmill power circuit tripping; electrician checking the wiring.', 'active',
      NULL, NULL, 1, extensions.gen_random_uuid(), private.demo_v2_at(v_reset, 1, '05:10'),
      v_admin, private.demo_v2_at(v_reset, 1, '05:10'), v_admin),
    (v_soc, (v_am->>'tennis')::uuid, private.demo_v2_at(v_reset, -12, '06:00'),
      private.demo_v2_at(v_reset, -12, '19:00'), 'planned',
      'Court resurfacing; contractor has postponed the work.', 'cancelled',
      private.demo_v2_at(v_reset, 2, '17:00'), v_admin, 2,
      extensions.gen_random_uuid(), private.demo_v2_at(v_reset, 9, '11:00'), v_admin,
      private.demo_v2_at(v_reset, 2, '17:00'), v_admin),
    (v_soc, (v_am->>'hall')::uuid, private.demo_v2_at(v_reset, 40, '09:00'),
      private.demo_v2_at(v_reset, 40, '18:00'), 'planned',
      'Annual electrical safety audit of the clubhouse.', 'resolved',
      private.demo_v2_at(v_reset, 40, '17:15'), v_admin, 2,
      extensions.gen_random_uuid(), private.demo_v2_at(v_reset, 52, '10:00'), v_admin,
      private.demo_v2_at(v_reset, 40, '17:15'), v_admin);
  RETURN v_eq;
END;
$$;

-- One replacement-work row for linked or standalone equipment.
-- Keys: item | hire, orig, repl, unit, user, qty, s, e, fee, dep, st,
-- ca, offered_at, decided_at, decision.
CREATE FUNCTION private.demo_v2_amenity_work(p jsonb)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
#variable_conflict use_variable
DECLARE
  v_b jsonb := p->'b';
  v_soc uuid := (v_b->>'soc')::uuid;
  v_admin uuid := (v_b->>'admin')::uuid;
  v_st text := p->>'st';
  v_off boolean := v_st IN ('offered', 'accepted', 'replan_requested', 'cancelled');
  v_dec boolean := v_st IN ('accepted', 'replan_requested', 'cancelled');
  v_id uuid := extensions.gen_random_uuid();
  v_oat timestamptz := (p->>'offered_at')::timestamptz;
  v_dat timestamptz := (p->>'decided_at')::timestamptz;
  v_user uuid := (p->>'user')::uuid;
BEGIN
  INSERT INTO public.amenity_equipment_replacement_work (
    id, society_id, equipment_reservation_id, equipment_hire_id,
    original_equipment_id, replacement_equipment_id, unit_id, booked_by,
    quantity, starts_at, ends_at, original_fee_paise, original_deposit_paise,
    status, source_version_at_offer, reservation_version_at_offer,
    replacement_version_at_offer, offer_expected_version,
    offer_client_request_id, offered_by, offered_at, decision,
    decision_expected_version, decision_client_request_id, decided_by,
    decided_at, version, created_at, updated_at, updated_by
  ) VALUES (
    v_id, v_soc, (p->>'item')::uuid, (p->>'hire')::uuid, (p->>'orig')::uuid,
    CASE WHEN v_off THEN (p->>'repl')::uuid END, (p->>'unit')::uuid, v_user,
    (p->>'qty')::integer, (p->>'s')::timestamptz, (p->>'e')::timestamptz,
    coalesce((p->>'fee')::bigint, 0), coalesce((p->>'dep')::bigint, 0), v_st,
    CASE WHEN v_off THEN 1 END,
    CASE WHEN v_off AND p ? 'item' THEN 1 END,
    CASE WHEN v_off THEN 1 END, CASE WHEN v_off THEN 1 END,
    CASE WHEN v_off THEN extensions.gen_random_uuid() END,
    CASE WHEN v_off THEN v_admin END, CASE WHEN v_off THEN v_oat END,
    CASE WHEN v_dec THEN p->>'decision' END,
    CASE WHEN v_dec THEN 2 END,
    CASE WHEN v_dec THEN extensions.gen_random_uuid() END,
    CASE WHEN v_dec THEN v_user END, CASE WHEN v_dec THEN v_dat END,
    CASE WHEN v_dec THEN 3 WHEN v_off OR v_st = 'source_closed' THEN 2 ELSE 1 END,
    (p->>'ca')::timestamptz,
    coalesce(v_dat, v_oat, (p->>'closed_at')::timestamptz, (p->>'ca')::timestamptz),
    CASE WHEN v_dec THEN v_user ELSE v_admin END
  );
  IF v_off THEN
    PERFORM private.demo_v2_audit(v_soc, v_admin, 'admin', 'amenity.replacement_offer',
      'amenity_equipment_replacement_work', v_id::text, v_oat,
      jsonb_build_object('replacement_equipment_id', p->>'repl', 'quantity', (p->>'qty')::integer));
  END IF;
  IF v_dec THEN
    PERFORM private.demo_v2_audit(v_soc, v_user, 'resident', 'amenity.replacement_decision',
      'amenity_equipment_replacement_work', v_id::text, v_dat,
      jsonb_build_object('decision', p->>'decision'));
  END IF;
  RETURN v_id;
END;
$$;

-- Facility bookings with equipment, deposits, damage cases and replacements.
CREATE FUNCTION private.demo_v2_amenity_bookings(p jsonb)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
#variable_conflict use_variable
DECLARE
  v_b jsonb := p->'b';
  v_soc uuid := (v_b->>'soc')::uuid;
  v_admin uuid := (v_b->>'admin')::uuid;
  v_r date := (v_b->>'reset')::date;
  v_am jsonb := p->'am';
  v_eq jsonb := p->'eq';
  v_occ jsonb := p->'occ';
  v_pr jsonb := p->'priya';
  v_ra jsonb := p->'rahul';
  v_h jsonb;
  v_it uuid;
  v_ev uuid;
  v_d date;
  v_c date;
  v_f date;
BEGIN
  -- Hall bookings.
  v_h := private.demo_v2_amenity_book(jsonb_build_object('b', v_b, 'aid', v_am->>'hall',
    'u', v_occ->0, 'date', v_r - 26, 't', '18:30', 'g', 90, 'st', 'used', 'sup', true,
    'attendees', 84, 'ca', private.demo_v2_at(v_r, 36, '20:15'),
    'charge_at', private.demo_v2_at(v_r, 33, '11:30')));
  PERFORM private.demo_v2_amenity_item(jsonb_build_object('b', v_b, 'bk', v_h,
    'eq', v_eq->>'projector', 'qty', 1, 'st', 'returned'));
  PERFORM private.demo_v2_amenity_item(jsonb_build_object('b', v_b, 'bk', v_h,
    'eq', v_eq->>'chairs', 'qty', 60, 'st', 'returned'));
  PERFORM private.demo_v2_amenity_dep(jsonb_build_object('b', v_b, 'booking', v_h->>'booking',
    'kind', 'receipt', 'date', v_r - 33, 'reference', 'UPI 4417 2210 9931'));
  PERFORM private.demo_v2_amenity_dep(jsonb_build_object('b', v_b, 'booking', v_h->>'booking',
    'kind', 'refund', 'date', v_r - 24, 'reason', 'Hall check passed; full deposit returned.',
    'reference', 'NEFT GMR0418822'));

  v_h := private.demo_v2_amenity_book(jsonb_build_object('b', v_b, 'aid', v_am->>'hall',
    'u', v_occ->1, 'date', v_r - 19, 't', '09:00', 'g', 80, 'st', 'used',
    'attendees', 76, 'ca', private.demo_v2_at(v_r, 30, '18:40'),
    'charge_at', private.demo_v2_at(v_r, 26, '11:30'),
    'after_note', 'Two folding chairs missing; paint scraped on the wall near the stage.'));
  PERFORM private.demo_v2_amenity_item(jsonb_build_object('b', v_b, 'bk', v_h,
    'eq', v_eq->>'chairs', 'qty', 80, 'st', 'missing', 'lost', 2));
  PERFORM private.demo_v2_amenity_dep(jsonb_build_object('b', v_b, 'booking', v_h->>'booking',
    'kind', 'receipt', 'date', v_r - 26, 'reference', 'UPI 5521 0098 1174'));
  PERFORM private.demo_v2_amenity_damage(jsonb_build_object('b', v_b, 'bk', v_h,
    'amount', 180000, 'reason', 'Two folding chairs missing and wall paint scraped near the stage',
    'opened', private.demo_v2_at(v_r, 18, '10:00'), 'resp', 'agree',
    'resp_at', private.demo_v2_at(v_r, 17, '09:10'),
    'resp_note', 'We accept; the chairs went missing during the clean-up.',
    'settle_at', private.demo_v2_at(v_r, 16, '11:00')));
  PERFORM private.demo_v2_amenity_dep(jsonb_build_object('b', v_b, 'booking', v_h->>'booking',
    'kind', 'refund', 'date', v_r - 15,
    'reason', 'Balance deposit returned after the agreed damage deduction.'));

  v_h := private.demo_v2_amenity_book(jsonb_build_object('b', v_b, 'aid', v_am->>'hall',
    'u', v_occ->2, 'date', v_r - 12, 't', '14:00', 'g', 60, 'st', 'used',
    'ca', private.demo_v2_at(v_r, 22, '19:05'),
    'charge_at', private.demo_v2_at(v_r, 19, '11:30')));
  PERFORM private.demo_v2_amenity_dep(jsonb_build_object('b', v_b, 'booking', v_h->>'booking',
    'kind', 'receipt', 'date', v_r - 19, 'reference', 'Cheque 004512 HDFC'));
  PERFORM private.demo_v2_amenity_damage(jsonb_build_object('b', v_b, 'bk', v_h,
    'amount', 120000, 'reason', 'Stage curtain torn at the left edge',
    'opened', private.demo_v2_at(v_r, 11, '10:30'), 'resp', 'dispute',
    'resp_at', private.demo_v2_at(v_r, 10, '20:00'),
    'resp_note', 'The curtain was already frayed when we arrived; we have photos.',
    'resolve_amount', 80000,
    'resolution', 'Shared responsibility agreed after reviewing the before photos.',
    'resolved_at', private.demo_v2_at(v_r, 8, '12:00')));

  v_h := private.demo_v2_amenity_book(jsonb_build_object('b', v_b, 'aid', v_am->>'hall',
    'u', v_occ->3, 'date', v_r - 5, 't', '18:30', 'g', 45, 'st', 'used',
    'ca', private.demo_v2_at(v_r, 14, '21:10'),
    'charge_at', private.demo_v2_at(v_r, 9, '11:30')));
  PERFORM private.demo_v2_amenity_dep(jsonb_build_object('b', v_b, 'booking', v_h->>'booking',
    'kind', 'receipt', 'date', v_r - 9, 'reference', 'UPI 7730 6612 0045'));
  PERFORM private.demo_v2_amenity_damage(jsonb_build_object('b', v_b, 'bk', v_h,
    'amount', 60000, 'reason', 'Two glass tumblers broken and a table top stained',
    'opened', private.demo_v2_at(v_r, 4, '10:15')));

  v_h := private.demo_v2_amenity_book(jsonb_build_object('b', v_b, 'aid', v_am->>'hall',
    'u', v_ra, 'date', v_r - 16, 't', '09:00', 'g', 35, 'st', 'used',
    'ca', private.demo_v2_at(v_r, 27, '22:00'),
    'charge_at', private.demo_v2_at(v_r, 22, '11:30')));
  PERFORM private.demo_v2_amenity_dep(jsonb_build_object('b', v_b, 'booking', v_h->>'booking',
    'kind', 'receipt', 'date', v_r - 22, 'reference', 'UPI 9081 3345 2207'));
  PERFORM private.demo_v2_amenity_damage(jsonb_build_object('b', v_b, 'bk', v_h,
    'amount', 90000, 'reason', 'Kitchen counter chipped near the sink',
    'opened', private.demo_v2_at(v_r, 15, '11:00'), 'resp', 'dispute',
    'resp_at', private.demo_v2_at(v_r, 14, '19:30'),
    'resp_note', 'Our caterer used only the side table; the chip is old.'));

  v_h := private.demo_v2_amenity_book(jsonb_build_object('b', v_b, 'aid', v_am->>'hall',
    'u', p->'vac', 'user', v_admin, 'date', v_r - 22, 't', '14:00', 'g', 70, 'st', 'used',
    'ca', private.demo_v2_at(v_r, 32, '12:00'),
    'charge_at', private.demo_v2_at(v_r, 28, '11:30')));
  PERFORM private.demo_v2_amenity_item(jsonb_build_object('b', v_b, 'bk', v_h,
    'eq', v_eq->>'sound', 'qty', 1, 'st', 'damaged', 'lost', 1));
  PERFORM private.demo_v2_amenity_dep(jsonb_build_object('b', v_b, 'booking', v_h->>'booking',
    'kind', 'receipt', 'date', v_r - 28, 'reference', 'Cash receipt 0192'));
  PERFORM private.demo_v2_amenity_damage(jsonb_build_object('b', v_b, 'bk', v_h,
    'amount', 850000, 'reason', 'Sound system speaker cone torn and amplifier not powering on',
    'opened', private.demo_v2_at(v_r, 21, '10:00'),
    'settle_at', private.demo_v2_at(v_r, 13, '12:00')));

  PERFORM private.demo_v2_amenity_book(jsonb_build_object('b', v_b, 'aid', v_am->>'hall',
    'u', v_occ->4, 'date', v_r - 29, 't', '09:00', 'g', 40, 'st', 'cancelled',
    'ca', private.demo_v2_at(v_r, 40, '17:30'),
    'cancel_at', private.demo_v2_at(v_r, 38, '08:45'),
    'cancel_reason', 'Cancelled by resident'));

  v_h := private.demo_v2_amenity_book(jsonb_build_object('b', v_b, 'aid', v_am->>'hall',
    'u', v_occ->5, 'date', v_r - 6, 't', '09:00', 'g', 50, 'st', 'used',
    'ca', private.demo_v2_at(v_r, 15, '20:20'),
    'charge_at', private.demo_v2_at(v_r, 11, '11:30')));
  PERFORM private.demo_v2_amenity_item(jsonb_build_object('b', v_b, 'bk', v_h,
    'eq', v_eq->>'projector', 'qty', 1, 'st', 'returned'));
  v_ev := private.demo_v2_amenity_dep(jsonb_build_object('b', v_b, 'booking', v_h->>'booking',
    'kind', 'receipt', 'amount', 50000, 'date', v_r - 12, 'reference', 'Cheque 118204 SBI'));
  IF v_ev IS NOT NULL THEN
    PERFORM private.demo_v2_amenity_dep(jsonb_build_object('b', v_b, 'booking', v_h->>'booking',
      'kind', 'void', 'voids', v_ev, 'date', v_r - 11,
      'reason', 'Cheque was entered against the wrong booking.'));
  END IF;
  PERFORM private.demo_v2_amenity_dep(jsonb_build_object('b', v_b, 'booking', v_h->>'booking',
    'kind', 'receipt', 'date', v_r - 11, 'reference', 'UPI 6620 1187 4430'));
  PERFORM private.demo_v2_amenity_dep(jsonb_build_object('b', v_b, 'booking', v_h->>'booking',
    'kind', 'refund', 'date', v_r - 3, 'reason', 'Hall and projector returned in good order.'));

  v_h := private.demo_v2_amenity_book(jsonb_build_object('b', v_b, 'aid', v_am->>'hall',
    'u', v_pr, 'date', v_r + 4, 't', '18:30', 'g', 30, 'st', 'awaiting_deposit',
    'ca', private.demo_v2_at(v_r, 5, '19:40')));
  PERFORM private.demo_v2_amenity_dep(jsonb_build_object('b', v_b, 'booking', v_h->>'booking',
    'kind', 'terms_change', 'amount', 300000, 'at', private.demo_v2_at(v_r, 2, '10:30'),
    'reason', 'Committee approved a reduced deposit for a small family function.'));
  PERFORM private.demo_v2_amenity_dep(jsonb_build_object('b', v_b, 'booking', v_h->>'booking',
    'kind', 'receipt', 'amount', 100000, 'date', v_r - 1, 'reference', 'UPI 3390 4471 8806'));

  v_h := private.demo_v2_amenity_book(jsonb_build_object('b', v_b, 'aid', v_am->>'hall',
    'u', v_occ->6, 'date', v_r + 11, 't', '09:00', 'g', 100, 'st', 'confirmed', 'sup', true,
    'ca', private.demo_v2_at(v_r, 6, '18:00'),
    'charge_at', private.demo_v2_at(v_r, 2, '11:30')));
  PERFORM private.demo_v2_amenity_item(jsonb_build_object('b', v_b, 'bk', v_h,
    'eq', v_eq->>'projector', 'qty', 1, 'st', 'reserved'));
  v_it := private.demo_v2_amenity_item(jsonb_build_object('b', v_b, 'bk', v_h,
    'eq', v_eq->>'sound', 'qty', 1, 'st', 'reserved'));
  PERFORM private.demo_v2_amenity_dep(jsonb_build_object('b', v_b, 'booking', v_h->>'booking',
    'kind', 'receipt', 'date', v_r - 2, 'reference', 'NEFT HDFC0091273'));
  PERFORM private.demo_v2_amenity_work(jsonb_build_object('b', v_b, 'item', v_it,
    'orig', v_eq->>'sound', 'unit', v_h->>'unit', 'user', v_h->>'user', 'qty', 1,
    's', (v_h->>'starts_at')::timestamptz - interval '60 minutes',
    'e', (v_h->>'ends_at')::timestamptz + interval '60 minutes',
    'fee', 80000, 'dep', 200000, 'st', 'open', 'ca', private.demo_v2_at(v_r, 2, '12:00')));

  PERFORM private.demo_v2_amenity_book(jsonb_build_object('b', v_b, 'aid', v_am->>'hall',
    'u', v_occ->7, 'date', v_r + 18, 't', '14:00', 'g', 60, 'st', 'cancelled',
    'ca', private.demo_v2_at(v_r, 4, '20:30'),
    'cancel_at', private.demo_v2_at(v_r, 1, '09:15')));

  v_h := private.demo_v2_amenity_book(jsonb_build_object('b', v_b, 'aid', v_am->>'hall',
    'u', v_occ->8, 'date', v_r + 8, 't', '18:30', 'g', 110, 'st', 'cancelled',
    'init', 'awaiting_deposit', 'ca', private.demo_v2_at(v_r, 7, '21:00'),
    'charge_at', private.demo_v2_at(v_r, 5, '11:30'), 'cancel_by', v_admin,
    'cancel_at', private.demo_v2_at(v_r, 2, '16:00'),
    'cancel_reason', 'Hall needed for the society general body meeting'));
  PERFORM private.demo_v2_amenity_item(jsonb_build_object('b', v_b, 'bk', v_h,
    'eq', v_eq->>'projector', 'qty', 1, 'st', 'cancelled',
    'cancel_at', private.demo_v2_at(v_r, 3, '10:00')));
  PERFORM private.demo_v2_amenity_dep(jsonb_build_object('b', v_b, 'booking', v_h->>'booking',
    'kind', 'receipt', 'date', v_r - 5, 'reference', 'UPI 2209 7781 5530'));
  PERFORM private.demo_v2_amenity_dep(jsonb_build_object('b', v_b, 'booking', v_h->>'booking',
    'kind', 'refund', 'date', v_r - 2,
    'reason', 'Full deposit returned; booking cancelled by the society.'));

  -- Mini theatre.
  v_h := private.demo_v2_amenity_book(jsonb_build_object('b', v_b, 'aid', v_am->>'theatre',
    'u', v_occ->9, 'date', v_r - 20, 't', '18:00', 'g', 12, 'st', 'used',
    'ca', private.demo_v2_at(v_r, 25, '10:00')));
  PERFORM private.demo_v2_amenity_dep(jsonb_build_object('b', v_b, 'booking', v_h->>'booking',
    'kind', 'receipt', 'date', v_r - 21));
  PERFORM private.demo_v2_amenity_damage(jsonb_build_object('b', v_b, 'bk', v_h,
    'amount', 25000, 'reason', 'Seat armrest cracked in the second row',
    'opened', private.demo_v2_at(v_r, 20, '21:45'), 'resp', 'dispute',
    'resp_at', private.demo_v2_at(v_r, 19, '10:00'),
    'resp_note', 'Nobody sat in the second row during our screening.',
    'resolve_amount', 0,
    'resolution', 'CCTV shows the armrest was already cracked before this booking.',
    'resolved_at', private.demo_v2_at(v_r, 18, '12:00')));
  PERFORM private.demo_v2_amenity_dep(jsonb_build_object('b', v_b, 'booking', v_h->>'booking',
    'kind', 'refund', 'date', v_r - 17, 'reason', 'Damage report withdrawn; deposit returned.'));

  v_h := private.demo_v2_amenity_book(jsonb_build_object('b', v_b, 'aid', v_am->>'theatre',
    'u', v_occ->10, 'date', v_r - 13, 't', '14:00', 'g', 10, 'st', 'no_show',
    'ca', private.demo_v2_at(v_r, 18, '09:30')));
  PERFORM private.demo_v2_amenity_dep(jsonb_build_object('b', v_b, 'booking', v_h->>'booking',
    'kind', 'receipt', 'date', v_r - 15));
  PERFORM private.demo_v2_amenity_dep(jsonb_build_object('b', v_b, 'booking', v_h->>'booking',
    'kind', 'refund', 'date', v_r - 12, 'reason', 'Deposit returned; the theatre was not used.'));

  v_h := private.demo_v2_amenity_book(jsonb_build_object('b', v_b, 'aid', v_am->>'theatre',
    'u', v_pr, 'date', v_r - 3, 't', '18:00', 'g', 14, 'st', 'used',
    'ca', private.demo_v2_at(v_r, 8, '21:00')));
  PERFORM private.demo_v2_amenity_dep(jsonb_build_object('b', v_b, 'booking', v_h->>'booking',
    'kind', 'receipt', 'date', v_r - 4, 'reference', 'UPI 1178 5520 9934'));

  PERFORM private.demo_v2_amenity_book(jsonb_build_object('b', v_b, 'aid', v_am->>'theatre',
    'u', v_occ->11, 'date', v_r + 2, 't', '10:00', 'g', 8, 'st', 'confirmed',
    'ca', private.demo_v2_at(v_r, 3, '18:15')));
  PERFORM private.demo_v2_amenity_book(jsonb_build_object('b', v_b, 'aid', v_am->>'theatre',
    'u', v_occ->12, 'date', v_r - 7, 't', '14:00', 'g', 9, 'st', 'cancelled',
    'ca', private.demo_v2_at(v_r, 12, '19:00'),
    'cancel_at', private.demo_v2_at(v_r, 9, '08:30')));

  -- Guest room.
  v_h := private.demo_v2_amenity_book(jsonb_build_object('b', v_b, 'aid', v_am->>'guest_room',
    'u', v_occ->13, 'date', v_r - 24, 't', '12:00', 'g', 2, 'st', 'used',
    'ca', private.demo_v2_at(v_r, 30, '20:00')));
  PERFORM private.demo_v2_amenity_dep(jsonb_build_object('b', v_b, 'booking', v_h->>'booking',
    'kind', 'receipt', 'date', v_r - 25));
  PERFORM private.demo_v2_amenity_dep(jsonb_build_object('b', v_b, 'booking', v_h->>'booking',
    'kind', 'refund', 'date', v_r - 22, 'reason', 'Room checked after checkout; deposit returned.'));
  v_h := private.demo_v2_amenity_book(jsonb_build_object('b', v_b, 'aid', v_am->>'guest_room',
    'u', v_ra, 'date', v_r + 6, 't', '12:00', 'g', 2, 'st', 'confirmed',
    'ca', private.demo_v2_at(v_r, 2, '22:10')));
  PERFORM private.demo_v2_amenity_dep(jsonb_build_object('b', v_b, 'booking', v_h->>'booking',
    'kind', 'receipt', 'date', v_r - 1, 'reference', 'UPI 4410 2287 6613'));
  PERFORM private.demo_v2_amenity_book(jsonb_build_object('b', v_b, 'aid', v_am->>'guest_room',
    'u', v_occ->14, 'date', v_r - 10, 't', '12:00', 'g', 1, 'st', 'cancelled',
    'ca', private.demo_v2_at(v_r, 16, '18:00'), 'cancel_by', v_admin,
    'cancel_at', private.demo_v2_at(v_r, 12, '10:00'),
    'cancel_reason', 'Guest room bathroom under plumbing repair'));

  -- Barbecue terrace with grills and replacement offers.
  v_d := private.demo_v2_amenity_dow(v_r - 14, 6);
  v_h := private.demo_v2_amenity_book(jsonb_build_object('b', v_b, 'aid', v_am->>'bbq',
    'u', v_occ->15, 'date', v_d, 't', '18:00', 'g', 20, 'st', 'used',
    'ca', private.demo_v2_at(v_d, 8, '19:00')));
  PERFORM private.demo_v2_amenity_item(jsonb_build_object('b', v_b, 'bk', v_h,
    'eq', v_eq->>'grill', 'qty', 2, 'st', 'damaged', 'lost', 1));
  PERFORM private.demo_v2_amenity_dep(jsonb_build_object('b', v_b, 'booking', v_h->>'booking',
    'kind', 'receipt', 'date', v_d - 3));
  PERFORM private.demo_v2_amenity_dep(jsonb_build_object('b', v_b, 'booking', v_h->>'booking',
    'kind', 'deduction', 'amount', 50000, 'date', v_d + 1,
    'at', private.demo_v2_at(v_d, -1, '11:00'), 'reason', 'One grill grate warped from overheating.'));
  PERFORM private.demo_v2_amenity_dep(jsonb_build_object('b', v_b, 'booking', v_h->>'booking',
    'kind', 'refund', 'date', v_d + 2, 'reason', 'Balance returned after the grill deduction.'));

  v_d := private.demo_v2_amenity_dow(v_r - 7, 0);
  v_h := private.demo_v2_amenity_book(jsonb_build_object('b', v_b, 'aid', v_am->>'bbq',
    'u', v_occ->16, 'date', v_d, 't', '12:00', 'g', 15, 'st', 'used',
    'ca', private.demo_v2_at(v_d, 6, '20:00')));
  PERFORM private.demo_v2_amenity_dep(jsonb_build_object('b', v_b, 'booking', v_h->>'booking',
    'kind', 'receipt', 'date', v_d - 2));
  PERFORM private.demo_v2_amenity_dep(jsonb_build_object('b', v_b, 'booking', v_h->>'booking',
    'kind', 'refund', 'date', v_d + 1, 'reason', 'Terrace left clean; deposit returned.'));

  v_f := private.demo_v2_amenity_dow(v_r + 13, 5);
  v_h := private.demo_v2_amenity_book(jsonb_build_object('b', v_b, 'aid', v_am->>'bbq',
    'u', v_occ->17, 'date', v_f, 't', '18:00', 'g', 18, 'st', 'confirmed',
    'ca', private.demo_v2_at(v_r, 4, '20:00')));
  v_it := private.demo_v2_amenity_item(jsonb_build_object('b', v_b, 'bk', v_h,
    'eq', v_eq->>'grill', 'qty', 2, 'st', 'reserved'));
  PERFORM private.demo_v2_amenity_work(jsonb_build_object('b', v_b, 'item', v_it,
    'orig', v_eq->>'grill', 'repl', v_eq->>'spare_grill', 'unit', v_h->>'unit',
    'user', v_h->>'user', 'qty', 2,
    's', (v_h->>'starts_at')::timestamptz - interval '30 minutes',
    'e', (v_h->>'ends_at')::timestamptz + interval '60 minutes',
    'fee', 60000, 'dep', 100000, 'st', 'offered',
    'ca', private.demo_v2_at(v_r, 3, '09:00'), 'offered_at', private.demo_v2_at(v_r, 1, '11:00')));

  v_h := private.demo_v2_amenity_book(jsonb_build_object('b', v_b, 'aid', v_am->>'bbq',
    'u', v_occ->18, 'date', v_f + 1, 't', '12:00', 'g', 22, 'st', 'confirmed',
    'ca', private.demo_v2_at(v_r, 6, '19:30')));
  v_it := private.demo_v2_amenity_item(jsonb_build_object('b', v_b, 'bk', v_h,
    'eq', v_eq->>'spare_grill', 'qty', 2, 'st', 'reserved', 'replaced', true));
  PERFORM private.demo_v2_amenity_work(jsonb_build_object('b', v_b, 'item', v_it,
    'orig', v_eq->>'grill', 'repl', v_eq->>'spare_grill', 'unit', v_h->>'unit',
    'user', v_h->>'user', 'qty', 2,
    's', (v_h->>'starts_at')::timestamptz - interval '30 minutes',
    'e', (v_h->>'ends_at')::timestamptz + interval '60 minutes',
    'fee', 60000, 'dep', 100000, 'st', 'accepted', 'decision', 'accept',
    'ca', private.demo_v2_at(v_r, 5, '09:00'), 'offered_at', private.demo_v2_at(v_r, 4, '11:00'),
    'decided_at', private.demo_v2_at(v_r, 3, '19:45')));

  v_h := private.demo_v2_amenity_book(jsonb_build_object('b', v_b, 'aid', v_am->>'bbq',
    'u', v_occ->19, 'date', v_f + 2, 't', '18:00', 'g', 12, 'st', 'cancelled',
    'ca', private.demo_v2_at(v_r, 6, '21:00'),
    'cancel_at', private.demo_v2_at(v_r, 2, '20:05')));
  v_it := private.demo_v2_amenity_item(jsonb_build_object('b', v_b, 'bk', v_h,
    'eq', v_eq->>'grill', 'qty', 1, 'st', 'cancelled',
    'cancel_at', private.demo_v2_at(v_r, 2, '20:00')));
  PERFORM private.demo_v2_amenity_work(jsonb_build_object('b', v_b, 'item', v_it,
    'orig', v_eq->>'grill', 'repl', v_eq->>'spare_grill', 'unit', v_h->>'unit',
    'user', v_h->>'user', 'qty', 1,
    's', (v_h->>'starts_at')::timestamptz - interval '30 minutes',
    'e', (v_h->>'ends_at')::timestamptz + interval '60 minutes',
    'fee', 30000, 'dep', 50000, 'st', 'cancelled', 'decision', 'cancel',
    'ca', private.demo_v2_at(v_r, 5, '09:00'), 'offered_at', private.demo_v2_at(v_r, 4, '11:00'),
    'decided_at', private.demo_v2_at(v_r, 2, '20:00')));

  -- Swimming pool around the emergency closure.
  v_d := v_r - 2 - CASE WHEN extract(dow FROM v_r - 2) = 1 THEN 1 ELSE 0 END;
  PERFORM private.demo_v2_amenity_book(jsonb_build_object('b', v_b, 'aid', v_am->>'pool',
    'u', v_pr, 'date', v_d, 't', '06:00', 'g', 2, 'st', 'used'));
  v_d := v_r + 2 + CASE WHEN extract(dow FROM v_r + 2) = 1 THEN 1 ELSE 0 END;
  PERFORM private.demo_v2_amenity_book(jsonb_build_object('b', v_b, 'aid', v_am->>'pool',
    'u', v_ra, 'date', v_d, 't', '18:00', 'g', 3, 'st', 'confirmed'));
  v_c := v_r - 4 + CASE WHEN extract(dow FROM v_r - 4) = 1 THEN 1 ELSE 0 END;
  PERFORM private.demo_v2_amenity_book(jsonb_build_object('b', v_b, 'aid', v_am->>'pool',
    'u', v_occ->20, 'date', v_c, 't', '18:00', 'g', 4, 'st', 'cancelled',
    'ca', private.demo_v2_at(v_c, 3, '19:00'), 'cancel_by', v_admin,
    'cancel_at', private.demo_v2_at(v_c, 0, '06:30'),
    'cancel_reason', 'Pool closed for emergency water treatment'));
END;
$$;

-- Active slot id for an amenity on a local date at a start time.
CREATE FUNCTION private.demo_v2_amenity_slot(p_soc uuid, p_amenity uuid, p_day date, p_time time)
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT id FROM public.amenity_slots
  WHERE society_id = p_soc AND amenity_id = p_amenity AND active
    AND weekday = extract(dow FROM p_day)::integer AND starts_local = p_time
$$;

-- One repeat-booking series with its dates, booking rows and change events.
-- Keys: b, aid, u, t, pattern, dates [date], ca, g, status, cancel_at,
-- skip [index], cancel [index], move {index: new date}.
CREATE FUNCTION private.demo_v2_amenity_series(p jsonb)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
#variable_conflict use_variable
DECLARE
  v_b jsonb := p->'b';
  v_soc uuid := (v_b->>'soc')::uuid;
  v_r date := (v_b->>'reset')::date;
  v_user uuid := (p->'u'->'primary'->>'userId')::uuid;
  v_unit uuid := (p->'u'->>'id')::uuid;
  v_aid uuid := (p->>'aid')::uuid;
  v_ca timestamptz := (p->>'ca')::timestamptz;
  v_scat timestamptz := (p->>'cancel_at')::timestamptz;
  v_id uuid := extensions.gen_random_uuid();
  v_first date := (p->'dates'->>0)::date;
  v_i integer := 0;
  v_d date;
  v_new date;
  v_state text;
  v_st text;
  v_cat timestamptz;
  v_bk jsonb;
  v_did uuid;
  v_reason text;
BEGIN
  INSERT INTO public.amenity_series (
    id, society_id, amenity_id, slot_id, unit_id, booked_by, pattern,
    guest_count, rules_accepted, status, version, client_request_id,
    created_at, updated_at, updated_by
  ) VALUES (
    v_id, v_soc, v_aid,
    private.demo_v2_amenity_slot(v_soc, v_aid, v_first, (p->>'t')::time),
    v_unit, v_user, p->>'pattern', coalesce((p->>'g')::integer, 4), true,
    coalesce(p->>'status', 'active'),
    CASE WHEN coalesce(p->>'status', 'active') = 'active' THEN 1 ELSE 2 END,
    extensions.gen_random_uuid(), v_ca, coalesce(v_scat, v_ca), v_user
  );
  PERFORM private.demo_v2_audit(v_soc, v_user, 'resident', 'amenity.series.save',
    'amenity_series', v_id::text, v_ca, jsonb_build_object('pattern', p->>'pattern',
      'date_count', jsonb_array_length(p->'dates'), 'unit_id', v_unit));

  FOR v_d IN SELECT (x #>> '{}')::date FROM jsonb_array_elements(p->'dates') AS x LOOP
    v_new := coalesce((p->'move'->>v_i::text)::date, v_d);
    v_state := CASE
      WHEN p->'skip' @> to_jsonb(v_i) THEN 'skipped'
      WHEN p->'cancel' @> to_jsonb(v_i) THEN 'cancelled'
      WHEN v_scat IS NOT NULL AND v_d > (v_scat AT TIME ZONE 'Asia/Kolkata')::date THEN 'cancelled'
      WHEN p->'move' ? v_i::text THEN 'moved'
      ELSE 'confirmed' END;
    v_cat := CASE WHEN v_state IN ('skipped', 'cancelled')
      THEN coalesce(v_scat, private.demo_v2_at(v_d, 3, '21:00')) END;
    v_reason := CASE v_state
      WHEN 'skipped' THEN 'Skipped repeat in the selected series'
      WHEN 'cancelled' THEN CASE WHEN v_scat IS NOT NULL
        THEN 'Group stopped playing for the monsoon season' ELSE 'Travelling that week' END
      WHEN 'moved' THEN 'Court booked for the inter-block tournament that week' END;
    v_st := CASE WHEN v_state IN ('skipped', 'cancelled') THEN 'cancelled'
      WHEN v_new < v_r THEN 'used' ELSE 'confirmed' END;
    v_bk := private.demo_v2_amenity_book(jsonb_build_object('b', v_b, 'aid', v_aid,
      'u', p->'u', 'date', v_new, 't', p->>'t', 'g', coalesce((p->>'g')::integer, 4),
      'st', v_st, 'ca', v_ca, 'series', v_id, 'audit', false,
      'cancel_at', v_cat, 'cancel_reason', v_reason));
    v_did := extensions.gen_random_uuid();
    INSERT INTO public.amenity_series_dates (
      id, society_id, series_id, local_date, original_date, booking_id, state,
      version, created_at, updated_at, updated_by
    ) VALUES (
      v_did, v_soc, v_id, v_new, v_d, (v_bk->>'booking')::uuid, v_state,
      CASE WHEN v_state = 'confirmed' THEN 1 ELSE 2 END, v_ca,
      coalesce((v_bk->>'cancelled_at')::timestamptz,
        CASE WHEN v_state = 'moved' THEN private.demo_v2_at(v_d, 6, '19:30') END, v_ca),
      v_user
    );
    INSERT INTO public.amenity_series_events (
      society_id, series_date_id, action, next_booking_id, next_date,
      changed_at, changed_by, request_id
    ) VALUES (v_soc, v_did, 'created', (v_bk->>'booking')::uuid, v_d, v_ca, v_user, 'demo-seed');
    IF v_state <> 'confirmed' THEN
      INSERT INTO public.amenity_series_events (
        society_id, series_date_id, action, previous_booking_id, next_booking_id,
        previous_date, next_date, reason, changed_at, changed_by, request_id
      ) VALUES (
        v_soc, v_did, v_state, (v_bk->>'booking')::uuid,
        CASE WHEN v_state = 'moved' THEN (v_bk->>'booking')::uuid END, v_d,
        CASE WHEN v_state = 'moved' THEN v_new END,
        CASE WHEN v_state = 'skipped' THEN NULL ELSE v_reason END,
        coalesce((v_bk->>'cancelled_at')::timestamptz, private.demo_v2_at(v_d, 6, '19:30')),
        v_user, 'demo-seed'
      );
    END IF;
    v_i := v_i + 1;
  END LOOP;
  RETURN v_id;
END;
$$;

-- Everyday sports bookings, repeat series, multi-room requests and watches.
CREATE FUNCTION private.demo_v2_amenity_more(p jsonb)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
#variable_conflict use_variable
DECLARE
  v_b jsonb := p->'b';
  v_soc uuid := (v_b->>'soc')::uuid;
  v_admin uuid := (v_b->>'admin')::uuid;
  v_r date := (v_b->>'reset')::date;
  v_am jsonb := p->'am';
  v_occ jsonb := p->'occ';
  v_pr jsonb := p->'priya';
  v_ra jsonb := p->'rahul';
  v_o integer;
  v_k integer;
  v_d date;
  v_f date := private.demo_v2_amenity_dow(v_r + 13, 5);
  v_dates jsonb;
  v_req uuid;
  v_ca timestamptz;
  v_dec timestamptz;
  v_bk jsonb;
  v_u jsonb;
  v_upd timestamptz;
  v_x record;
BEGIN
  FOR v_o IN 1..30 LOOP
    PERFORM private.demo_v2_amenity_book(jsonb_build_object('b', v_b,
      'aid', v_am->>'badminton', 'u', v_occ->(21 + v_o % 10), 'date', v_r - v_o,
      't', '20:00', 'g', 2 + v_o % 3,
      'st', CASE WHEN v_o % 11 = 0 THEN 'cancelled' WHEN v_o % 9 = 0 THEN 'no_show' ELSE 'used' END));
    IF v_o % 2 = 0 THEN
      PERFORM private.demo_v2_amenity_book(jsonb_build_object('b', v_b,
        'aid', v_am->>'tennis', 'u', v_occ->(40 + v_o % 8), 'date', v_r - v_o,
        't', '18:00', 'g', 2, 'st', CASE WHEN v_o = 16 THEN 'no_show' ELSE 'used' END));
    END IF;
    IF v_o % 3 = 0 THEN
      PERFORM private.demo_v2_amenity_book(jsonb_build_object('b', v_b,
        'aid', v_am->>'gym', 'u', v_occ->(50 + v_o % 6), 'date', v_r - v_o,
        't', '17:00', 'g', 1, 'st', 'used'));
    END IF;
    IF v_o % 4 = 2 THEN
      PERFORM private.demo_v2_amenity_book(jsonb_build_object('b', v_b,
        'aid', v_am->>'yoga', 'u', v_occ->(60 + v_o % 5), 'date', v_r - v_o,
        't', '19:00', 'g', 2, 'st', CASE WHEN v_o = 14 THEN 'cancelled' ELSE 'used' END));
    END IF;
  END LOOP;
  FOR v_k IN 1..5 LOOP
    PERFORM private.demo_v2_amenity_book(jsonb_build_object('b', v_b,
      'aid', v_am->>'badminton', 'u', v_occ->(30 + v_k), 'date', v_r + v_k,
      't', '20:00', 'g', 2, 'st', 'confirmed'));
  END LOOP;
  PERFORM private.demo_v2_amenity_book(jsonb_build_object('b', v_b,
    'aid', v_am->>'gym', 'u', v_ra, 'date', v_r + 4, 't', '05:30', 'g', 1, 'st', 'confirmed'));
  PERFORM private.demo_v2_amenity_book(jsonb_build_object('b', v_b,
    'aid', v_am->>'tennis', 'u', v_pr, 'date', v_r + 1, 't', '07:00', 'g', 2, 'st', 'confirmed'));

  -- Weekly badminton group: one skip, one cancellation, last date moved a week.
  v_d := private.demo_v2_amenity_dow(v_r - 35, 4);
  SELECT jsonb_agg(v_d + 7 * g ORDER BY g) INTO v_dates FROM generate_series(0, 7) AS g;
  PERFORM private.demo_v2_amenity_series(jsonb_build_object('b', v_b,
    'aid', v_am->>'badminton', 'u', v_occ->70, 't', '18:00', 'pattern', 'weekly', 'g', 4,
    'dates', v_dates, 'ca', private.demo_v2_at(v_d, 4, '21:30'),
    'skip', '[2]'::jsonb, 'cancel', '[5]'::jsonb,
    'move', jsonb_build_object('7', v_d + 56)));
  v_d := private.demo_v2_amenity_dow(v_r - 28, 0);
  SELECT jsonb_agg(v_d + 14 * g ORDER BY g) INTO v_dates FROM generate_series(0, 3) AS g;
  PERFORM private.demo_v2_amenity_series(jsonb_build_object('b', v_b,
    'aid', v_am->>'tennis', 'u', v_occ->71, 't', '07:00', 'pattern', 'alternate_weekly',
    'g', 2, 'dates', v_dates, 'ca', private.demo_v2_at(v_d, 3, '08:15'),
    'status', 'cancelled', 'cancel_at', private.demo_v2_at(v_r, 6, '18:40')));
  PERFORM private.demo_v2_amenity_series(jsonb_build_object('b', v_b,
    'aid', v_am->>'yoga', 'u', v_occ->72, 't', '18:00', 'pattern', 'single_dates',
    'g', 3, 'dates', jsonb_build_array(v_r - 25, v_r - 18, v_r - 11),
    'ca', private.demo_v2_at(v_r, 29, '20:00'), 'status', 'completed'));

  -- Multi-room requests in every decision state.
  FOR v_x IN
    SELECT * FROM (VALUES
      (1, 'pending', 73, ARRAY['guest_room', 'guest_room'], ARRAY[20, 21], ARRAY['12:00', '12:00'], 2, NULL::text),
      (2, 'approved', 74, ARRAY['theatre'], ARRAY[14], ARRAY['14:00'], 10, NULL),
      (3, 'rejected', 75, ARRAY['hall'], ARRAY[11], ARRAY['18:30'], 60,
        'Hall already reserved for the society''s year-end function preparations'),
      (4, 'cancelled', -1, ARRAY['bbq'], ARRAY[0], ARRAY['18:00'], 12, 'Plans changed; family visit postponed')
    ) AS t(n, st, occ_i, keys, offs, times, g, reason)
  LOOP
    v_u := CASE WHEN v_x.occ_i < 0 THEN v_pr ELSE v_occ->v_x.occ_i END;
    v_ca := private.demo_v2_at(v_r, 3 + v_x.n, '20:30');
    v_dec := CASE v_x.st WHEN 'pending' THEN NULL ELSE private.demo_v2_at(v_r, 2, '11:00') END;
    v_d := CASE WHEN v_x.n = 4 THEN v_f + 1 ELSE v_r + v_x.offs[1] END;
    SELECT updated_at INTO v_upd FROM public.amenities
    WHERE society_id = v_soc AND id = (v_am->>v_x.keys[1])::uuid;
    v_req := extensions.gen_random_uuid();
    INSERT INTO public.amenity_requests (
      id, society_id, amenity_id, slot_id, unit_id, requested_by, local_date,
      guest_count, rules_accepted, status, decision_reason, decided_at,
      decided_by, version, client_request_id, created_at, updated_at, updated_by
    ) VALUES (
      v_req, v_soc, (v_am->>v_x.keys[1])::uuid,
      private.demo_v2_amenity_slot(v_soc, (v_am->>v_x.keys[1])::uuid, v_d, v_x.times[1]::time),
      (v_u->>'id')::uuid, (v_u->'primary'->>'userId')::uuid, v_d, v_x.g, true, v_x.st,
      v_x.reason, v_dec,
      CASE v_x.st WHEN 'pending' THEN NULL WHEN 'cancelled'
        THEN (v_u->'primary'->>'userId')::uuid ELSE v_admin END,
      CASE WHEN v_x.st = 'pending' THEN 1 ELSE 2 END, extensions.gen_random_uuid(),
      v_ca, coalesce(v_dec, v_ca),
      CASE WHEN v_x.st = 'approved' OR v_x.st = 'rejected' THEN v_admin
        ELSE (v_u->'primary'->>'userId')::uuid END
    );
    PERFORM private.demo_v2_audit(v_soc, (v_u->'primary'->>'userId')::uuid, 'resident',
      'amenity.request.create', 'amenity_request', v_req::text, v_ca, jsonb_build_object(
        'amenity_id', v_am->>v_x.keys[1], 'local_date', v_d, 'unit_id', v_u->>'id'));
    FOR v_k IN 1..array_length(v_x.keys, 1) LOOP
      v_d := CASE WHEN v_x.n = 4 THEN v_f + 1 ELSE v_r + v_x.offs[v_k] END;
      v_bk := NULL;
      IF v_x.st = 'approved' THEN
        v_bk := private.demo_v2_amenity_book(jsonb_build_object('b', v_b,
          'aid', v_am->>v_x.keys[v_k], 'u', v_u, 'date', v_d, 't', v_x.times[v_k],
          'g', v_x.g, 'st', 'confirmed', 'ca', v_dec));
      END IF;
      INSERT INTO public.amenity_request_items (
        society_id, request_id, amenity_id, slot_id, local_date, guest_count,
        expected_updated_at, status, booking_id, position
      ) VALUES (
        v_soc, v_req, (v_am->>v_x.keys[v_k])::uuid,
        private.demo_v2_amenity_slot(v_soc, (v_am->>v_x.keys[v_k])::uuid, v_d, v_x.times[v_k]::time),
        v_d, v_x.g, v_upd, v_x.st, (v_bk->>'booking')::uuid, v_k
      );
    END LOOP;
    IF v_x.st <> 'pending' THEN
      PERFORM private.demo_v2_audit(v_soc,
        CASE WHEN v_x.st = 'cancelled' THEN (v_u->'primary'->>'userId')::uuid ELSE v_admin END,
        CASE WHEN v_x.st = 'cancelled' THEN 'resident' ELSE 'admin' END,
        'core.amenity_request_decide', 'amenity_request', v_req::text, v_dec,
        jsonb_build_object('decision', v_x.st, 'reason', v_x.reason));
    END IF;
    IF v_x.st = 'rejected' THEN
      INSERT INTO public.amenity_watches (
        society_id, unit_id, watched_by, amenity_id, slot_id, local_date, any_time,
        source_request_id, active, client_request_id, created_at, guest_count
      ) VALUES (
        v_soc, (v_u->>'id')::uuid, (v_u->'primary'->>'userId')::uuid,
        (v_am->>'hall')::uuid,
        private.demo_v2_amenity_slot(v_soc, (v_am->>'hall')::uuid, v_d, '18:30'),
        v_d, false, v_req, true, extensions.gen_random_uuid(), v_dec, v_x.g
      );
    END IF;
  END LOOP;

  -- Availability watches set directly by households.
  INSERT INTO public.amenity_watches (
    society_id, unit_id, watched_by, amenity_id, slot_id, local_date, any_time,
    active, notified_at, client_request_id, created_at, ended_at, guest_count
  ) VALUES
    (v_soc, (v_ra->>'id')::uuid, (v_ra->'primary'->>'userId')::uuid,
      (v_am->>'tennis')::uuid, NULL, v_r + 3, true, true, NULL,
      extensions.gen_random_uuid(), private.demo_v2_at(v_r, 1, '21:10'), NULL, 2),
    (v_soc, (v_occ->76->>'id')::uuid, (v_occ->76->'primary'->>'userId')::uuid,
      (v_am->>'badminton')::uuid,
      private.demo_v2_amenity_slot(v_soc, (v_am->>'badminton')::uuid, v_r - 2, '20:00'),
      v_r - 2, false, false, private.demo_v2_at(v_r, 3, '20:40'),
      extensions.gen_random_uuid(), private.demo_v2_at(v_r, 5, '19:00'),
      private.demo_v2_at(v_r, 2, '21:00'), 2),
    (v_soc, (v_occ->77->>'id')::uuid, (v_occ->77->'primary'->>'userId')::uuid,
      (v_am->>'gym')::uuid, NULL, v_r + 1, true, false, NULL,
      extensions.gen_random_uuid(), private.demo_v2_at(v_r, 4, '07:30'),
      private.demo_v2_at(v_r, 1, '09:00'), 1);
END;
$$;

-- Standalone equipment hires (portable PA) and their replacement work.
CREATE FUNCTION private.demo_v2_amenity_hires(p jsonb)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
#variable_conflict use_variable
DECLARE
  v_b jsonb := p->'b';
  v_r date := (v_b->>'reset')::date;
  v_eq jsonb := p->'eq';
  v_occ jsonb := p->'occ';
  v_pa text := v_eq->>'pa';
  v_h uuid;
BEGIN
  PERFORM private.demo_v2_amenity_hire(jsonb_build_object('b', v_b, 'eq', v_pa,
    'u', v_occ->78, 's', private.demo_v2_at(v_r, 15, '10:00'),
    'e', private.demo_v2_at(v_r, 14, '10:00'), 'st', 'returned', 'sup', true,
    'ca', private.demo_v2_at(v_r, 18, '19:00'), 'dep', jsonb_build_array(
      jsonb_build_object('kind', 'receipt', 'amount', 150000, 'date', v_r - 16,
        'reason', 'Deposit collected at the clubhouse desk.'),
      jsonb_build_object('kind', 'refund', 'amount', 150000, 'date', v_r - 13,
        'reason', 'Speaker returned in working order.'))));
  PERFORM private.demo_v2_amenity_hire(jsonb_build_object('b', v_b, 'eq', v_pa,
    'u', v_occ->79, 's', private.demo_v2_at(v_r, 9, '09:00'),
    'e', private.demo_v2_at(v_r, 8, '21:00'), 'st', 'missing',
    'ca', private.demo_v2_at(v_r, 12, '18:20'), 'dep', jsonb_build_array(
      jsonb_build_object('kind', 'receipt', 'amount', 150000, 'date', v_r - 10,
        'reason', 'Deposit collected at the clubhouse desk.'),
      jsonb_build_object('kind', 'deduction', 'amount', 150000, 'date', v_r - 7,
        'reason', 'Speaker not returned after the event; full deposit kept towards a replacement.'))));
  PERFORM private.demo_v2_amenity_hire(jsonb_build_object('b', v_b, 'eq', v_pa,
    'u', v_occ->80, 's', private.demo_v2_at(v_r, 1, '17:00'),
    'e', private.demo_v2_at(v_r, -2, '12:00'), 'st', 'issued', 'sup', true,
    'ca', private.demo_v2_at(v_r, 3, '20:00'), 'dep', jsonb_build_array(
      jsonb_build_object('kind', 'receipt', 'amount', 150000, 'date', v_r - 2,
        'reason', 'Deposit paid by UPI before collection.'))));
  v_h := private.demo_v2_amenity_hire(jsonb_build_object('b', v_b, 'eq', v_pa,
    'u', v_occ->81, 's', private.demo_v2_at(v_r, -3, '16:00'),
    'e', private.demo_v2_at(v_r, -4, '12:00'), 'st', 'confirmed',
    'ca', private.demo_v2_at(v_r, 2, '19:15'), 'dep', jsonb_build_array(
      jsonb_build_object('kind', 'receipt', 'amount', 150000, 'date', v_r - 1,
        'reason', 'Deposit paid by UPI before collection.'))));
  PERFORM private.demo_v2_amenity_work(jsonb_build_object('b', v_b, 'hire', v_h,
    'orig', v_pa, 'repl', v_eq->>'sound', 'unit', v_occ->81->>'id',
    'user', v_occ->81->'primary'->>'userId', 'qty', 1,
    's', private.demo_v2_at(v_r, -3, '16:00'), 'e', private.demo_v2_at(v_r, -4, '12:00'),
    'fee', 40000, 'dep', 150000, 'st', 'replan_requested', 'decision', 'replan',
    'ca', private.demo_v2_at(v_r, 1, '09:30'), 'offered_at', private.demo_v2_at(v_r, 1, '10:00'),
    'decided_at', private.demo_v2_at(v_r, 0, '07:30')));
  PERFORM private.demo_v2_amenity_hire(jsonb_build_object('b', v_b, 'eq', v_pa,
    'u', v_occ->82, 's', private.demo_v2_at(v_r, -9, '10:00'),
    'e', private.demo_v2_at(v_r, -9, '22:00'), 'st', 'awaiting_deposit',
    'ca', private.demo_v2_at(v_r, 1, '22:05')));
  v_h := private.demo_v2_amenity_hire(jsonb_build_object('b', v_b, 'eq', v_pa,
    'u', p->'priya', 's', private.demo_v2_at(v_r, -12, '10:00'),
    'e', private.demo_v2_at(v_r, -12, '22:00'), 'st', 'cancelled',
    'ca', private.demo_v2_at(v_r, 3, '18:00'), 'cancel_at', private.demo_v2_at(v_r, 1, '12:40')));
  PERFORM private.demo_v2_amenity_work(jsonb_build_object('b', v_b, 'hire', v_h,
    'orig', v_pa, 'unit', p->'priya'->>'id', 'user', p->'priya'->'primary'->>'userId', 'qty', 1,
    's', private.demo_v2_at(v_r, -12, '10:00'), 'e', private.demo_v2_at(v_r, -12, '22:00'),
    'fee', 40000, 'dep', 150000, 'st', 'source_closed',
    'ca', private.demo_v2_at(v_r, 2, '09:00'), 'closed_at', private.demo_v2_at(v_r, 1, '12:40')));
  PERFORM private.demo_v2_amenity_hire(jsonb_build_object('b', v_b, 'eq', v_pa,
    'u', p->'rahul', 's', private.demo_v2_at(v_r, 4, '10:00'),
    'e', private.demo_v2_at(v_r, 4, '22:00'), 'st', 'damaged',
    'ca', private.demo_v2_at(v_r, 7, '21:30'), 'dep', jsonb_build_array(
      jsonb_build_object('kind', 'receipt', 'amount', 150000, 'date', v_r - 5,
        'reason', 'Deposit collected at the clubhouse desk.'),
      jsonb_build_object('kind', 'deduction', 'amount', 60000, 'date', v_r - 2,
        'reason', 'Speaker grille dented; repair estimate deducted.'),
      jsonb_build_object('kind', 'refund', 'amount', 90000, 'date', v_r - 2,
        'reason', 'Balance of the deposit returned after the repair estimate.'))));
END;
$$;

-- Creates a programme agreement as active and writes its save audit.
-- Keys: b, org, title, kind, basis, rate, bps, cfee, mode, dep, terms, at.
CREATE FUNCTION private.demo_v2_amenity_agree(p jsonb)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
#variable_conflict use_variable
DECLARE
  v_b jsonb := p->'b';
  v_soc uuid := (v_b->>'soc')::uuid;
  v_admin uuid := (v_b->>'admin')::uuid;
  v_r date := (v_b->>'reset')::date;
  v_at timestamptz := (p->>'at')::timestamptz;
  v_id uuid := extensions.gen_random_uuid();
  v_st text := coalesce(p->>'status', 'active');
BEGIN
  INSERT INTO public.amenity_hire_agreements (
    id, society_id, organiser_id, title, programme_kind, starts_on, ends_on,
    rate_basis, rate_paise, sales_rate_bps, cancellation_fee_paise,
    monthly_mode, due_days, deposit_paise, terms, status, version,
    client_request_id, created_at, created_by, updated_at, updated_by
  ) VALUES (
    v_id, v_soc, (p->>'org')::uuid, p->>'title', p->>'kind',
    coalesce((p->>'starts')::date, (v_at AT TIME ZONE 'Asia/Kolkata')::date + 3),
    coalesce((p->>'ends')::date, (date_trunc('month', v_r) + interval '9 months')::date - 1),
    p->>'basis', coalesce((p->>'rate')::bigint, 0), (p->>'bps')::integer,
    coalesce((p->>'cfee')::bigint, 0), coalesce(p->>'mode', 'active_days'), 15,
    coalesce((p->>'dep')::bigint, 0), p->>'terms', v_st, 1,
    extensions.gen_random_uuid(), v_at, v_admin, v_at, v_admin
  );
  PERFORM private.demo_v2_audit(v_soc, v_admin, 'admin', 'amenity.hire_agreement.save',
    'amenity_hire_agreement', v_id::text, v_at, jsonb_build_object(
      'programme_kind', p->>'kind', 'rate_basis', p->>'basis', 'active', v_st = 'active'));
  RETURN v_id;
END;
$$;

-- Creates a batch in its final state and writes its save audit.
-- Keys: b, ag, title, mode, seats, trial, st, at, closed_at.
CREATE FUNCTION private.demo_v2_amenity_batch(p jsonb)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
#variable_conflict use_variable
DECLARE
  v_b jsonb := p->'b';
  v_soc uuid := (v_b->>'soc')::uuid;
  v_admin uuid := (v_b->>'admin')::uuid;
  v_at timestamptz := (p->>'at')::timestamptz;
  v_st text := coalesce(p->>'st', 'open');
  v_id uuid := extensions.gen_random_uuid();
BEGIN
  INSERT INTO public.amenity_batches (
    id, society_id, agreement_id, title, booking_mode, seat_capacity,
    trial_enabled, status, closed_at, version, client_request_id, created_at,
    created_by, updated_at, updated_by
  ) VALUES (
    v_id, v_soc, (p->>'ag')::uuid, p->>'title', p->>'mode', (p->>'seats')::integer,
    coalesce((p->>'trial')::boolean, false), v_st,
    CASE WHEN v_st IN ('closed', 'cancelled') THEN (p->>'closed_at')::timestamptz END,
    CASE WHEN v_st IN ('closed', 'cancelled') THEN 2 ELSE 1 END,
    extensions.gen_random_uuid(), v_at, v_admin,
    coalesce((p->>'closed_at')::timestamptz, v_at), v_admin
  );
  PERFORM private.demo_v2_audit(v_soc, v_admin, 'admin', 'amenity.programme_batch.save',
    'amenity_batch', v_id::text, v_at, jsonb_build_object(
      'booking_mode', p->>'mode', 'seat_capacity', (p->>'seats')::integer));
  RETURN v_id;
END;
$$;

-- Schedules sessions for a batch on chosen weekdays between two dates.
-- Keys: b, batch, venue, from, to, dows [int], t1, t2, seats, at,
-- cancel [date], noshow [date], cfee, guests.
CREATE FUNCTION private.demo_v2_amenity_plan(p jsonb)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
#variable_conflict use_variable
DECLARE
  v_b jsonb := p->'b';
  v_now timestamptz := (v_b->>'now')::timestamptz;
  v_at timestamptz := (p->>'at')::timestamptz;
  v_d date;
  v_s timestamptz;
  v_e timestamptz;
  v_st text;
BEGIN
  FOR v_d IN SELECT g::date FROM generate_series((p->>'from')::date, (p->>'to')::date,
    interval '1 day') AS g
  LOOP
    CONTINUE WHEN NOT (p->'dows' @> to_jsonb(extract(dow FROM v_d)::integer));
    v_s := (v_d + (p->>'t1')::time) AT TIME ZONE 'Asia/Kolkata';
    v_e := (v_d + (p->>'t2')::time) AT TIME ZONE 'Asia/Kolkata';
    v_st := CASE
      WHEN coalesce(p->'cancel', '[]'::jsonb) @> to_jsonb(v_d) THEN 'cancelled'
      WHEN coalesce(p->'noshow', '[]'::jsonb) @> to_jsonb(v_d) THEN 'no_show'
      WHEN v_e <= v_now THEN 'delivered'
      ELSE 'scheduled' END;
    PERFORM private.demo_v2_amenity_sess(jsonb_build_object('b', v_b,
      'batch', p->>'batch', 'venue', p->>'venue', 's', v_s, 'e', v_e,
      'seats', (p->>'seats')::integer, 'st', v_st, 'fee', coalesce((p->>'cfee')::bigint, 0),
      'guests', coalesce((p->>'guests')::integer, 0),
      'at', greatest(v_at, least(v_s - interval '21 days', v_now - interval '1 day')),
      'cancel_at', least(v_s - interval '20 hours', v_now - interval '3 hours'))
      || CASE WHEN p ? 'eq' THEN jsonb_build_object('eq', p->>'eq',
        'eq_qty', coalesce((p->>'eq_qty')::integer, 1)) ELSE '{}'::jsonb END);
  END LOOP;
END;
$$;

-- One programme enrolment with its audit. Keys: b, batch, u, mode, res, dep,
-- guests, session, st, at, end_at.
CREATE FUNCTION private.demo_v2_amenity_enrol(p jsonb)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
#variable_conflict use_variable
DECLARE
  v_b jsonb := p->'b';
  v_soc uuid := (v_b->>'soc')::uuid;
  v_u jsonb := p->'u';
  v_user uuid := (v_u->'primary'->>'userId')::uuid;
  v_at timestamptz := (p->>'at')::timestamptz;
  v_dep integer := coalesce((p->>'dep')::integer, 0);
  v_res integer := coalesce((p->>'res')::integer, 0);
  v_g integer := coalesce((p->>'guests')::integer, 0);
  v_st text := coalesce(p->>'st', 'active');
  v_id uuid := extensions.gen_random_uuid();
BEGIN
  INSERT INTO public.amenity_enrolments (
    id, society_id, batch_id, session_id, membership_id, unit_id,
    dependent_seats, resident_seats, organiser_guest_seats,
    guardian_confirmed_at, guardian_confirmed_by, enrolment_mode, status,
    version, client_request_id, created_at, created_by, updated_at, updated_by
  ) VALUES (
    v_id, v_soc, (p->>'batch')::uuid, (p->>'session')::uuid,
    (v_u->'primary'->>'membershipId')::uuid, (v_u->>'id')::uuid, v_dep, v_res, v_g,
    CASE WHEN v_dep > 0 THEN v_at END, CASE WHEN v_dep > 0 THEN v_user END,
    p->>'mode', v_st, CASE WHEN v_st = 'active' THEN 1 ELSE 2 END,
    extensions.gen_random_uuid(), v_at, v_user,
    coalesce((p->>'end_at')::timestamptz, v_at), v_user
  );
  PERFORM private.demo_v2_audit(v_soc, v_user, 'resident', 'amenity.programme.enrol',
    'amenity_enrolment', v_id::text, v_at, jsonb_build_object('mode', p->>'mode',
      'resident_seats', v_res, 'dependent_seats', v_dep, 'guest_seats', v_g));
  RETURN v_id;
END;
$$;

-- Attendance for every delivered session of a batch in the last 30 days.
CREATE FUNCTION private.demo_v2_amenity_attend(p_b jsonb, p_batch uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
#variable_conflict use_variable
DECLARE
  v_soc uuid := (p_b->>'soc')::uuid;
  v_admin uuid := (p_b->>'admin')::uuid;
  v_now timestamptz := (p_b->>'now')::timestamptz;
  v_x record;
  v_id uuid;
  v_kind text;
  v_n integer := 0;
BEGIN
  FOR v_x IN
    SELECT s.id AS sid, s.starts_at, s.ends_at, e.id AS eid, e.seat_count,
      e.enrolment_mode, e.session_id, e.status, e.updated_at
    FROM public.amenity_sessions AS s
    JOIN public.amenity_enrolments AS e
      ON e.society_id = s.society_id AND e.batch_id = s.batch_id
    WHERE s.society_id = v_soc AND s.batch_id = p_batch AND s.status = 'delivered'
      AND s.starts_at > v_now - interval '30 days'
      AND (e.session_id IS NULL OR e.session_id = s.id)
      AND e.created_at < s.starts_at
      AND (e.status = 'active' OR e.updated_at > s.ends_at)
    ORDER BY s.starts_at, e.created_at
  LOOP
    v_n := v_n + 1;
    v_kind := CASE WHEN v_n % 7 = 3 THEN 'no_show' ELSE 'attended' END;
    v_id := extensions.gen_random_uuid();
    INSERT INTO public.amenity_attendance (
      id, society_id, session_id, enrolment_id, attendance_kind, attended_seats,
      note, recorded_at, recorded_by, client_request_id
    ) VALUES (
      v_id, v_soc, v_x.sid, v_x.eid, v_kind,
      CASE WHEN v_kind = 'attended' THEN v_x.seat_count ELSE 0 END,
      CASE WHEN v_kind = 'no_show' THEN 'Did not come; no message to the organiser.' END,
      least(v_x.ends_at + interval '10 minutes', v_now), v_admin, extensions.gen_random_uuid()
    );
    PERFORM private.demo_v2_audit(v_soc, v_admin, 'admin',
      'amenity.programme_attendance.record', 'amenity_attendance', v_id::text,
      least(v_x.ends_at + interval '10 minutes', v_now), jsonb_build_object('kind', v_kind,
        'attended_seats', CASE WHEN v_kind = 'attended' THEN v_x.seat_count ELSE 0 END));
  END LOOP;
END;
$$;

-- One deposit event on a hire agreement with its audit.
-- Keys: b, ag, kind, amount, date, reason, ref, evidence.
CREATE FUNCTION private.demo_v2_amenity_hdep(p jsonb)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
#variable_conflict use_variable
DECLARE
  v_b jsonb := p->'b';
  v_soc uuid := (v_b->>'soc')::uuid;
  v_admin uuid := (v_b->>'admin')::uuid;
  v_d date := (p->>'date')::date;
  v_at timestamptz := private.demo_v2_at((p->>'date')::date, 0, '12:30');
  v_id uuid := extensions.gen_random_uuid();
BEGIN
  IF v_d > (v_b->>'reset')::date THEN
    RETURN;
  END IF;
  INSERT INTO public.amenity_hire_deposit_events (
    id, society_id, agreement_id, event_kind, amount_paise, external_reference,
    evidence_reference, occurred_on, reason, client_request_id, created_at, created_by
  ) VALUES (
    v_id, v_soc, (p->>'ag')::uuid, p->>'kind', (p->>'amount')::bigint, p->>'ref',
    coalesce(p->>'evidence', 'Signed acknowledgement filed in the office'), v_d,
    p->>'reason', extensions.gen_random_uuid(), v_at, v_admin
  );
  PERFORM private.demo_v2_audit(v_soc, v_admin, 'admin', 'amenity.hire_deposit.record',
    'amenity_hire_deposit_event', v_id::text, v_at, jsonb_build_object(
      'event_kind', p->>'kind', 'amount_paise', (p->>'amount')::bigint));
END;
$$;

-- Organisers, hire agreements, batches, sessions, enrolments, attendance,
-- makeups and seat alerts. Returns {a1..a7, b4, b7} for the billing step.
CREATE FUNCTION private.demo_v2_amenity_programmes(p jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
#variable_conflict use_variable
DECLARE
  v_b jsonb := p->'b';
  v_soc uuid := (v_b->>'soc')::uuid;
  v_admin uuid := (v_b->>'admin')::uuid;
  v_r date := (v_b->>'reset')::date;
  v_now timestamptz := (v_b->>'now')::timestamptz;
  v_am jsonb := p->'am';
  v_eq jsonb := p->'eq';
  v_occ jsonb := p->'occ';
  v_pb integer := (p->>'phone')::integer;
  v_m0 date := date_trunc('month', (p->'b'->>'reset')::date)::date;
  v_m1 date;
  v_m2 date;
  v_m3 date;
  v_org jsonb := '{}'::jsonb;
  v_o jsonb;
  v_oid uuid;
  v_at timestamptz;
  v_a1 uuid; v_a2 uuid; v_a3 uuid; v_a4 uuid; v_a5 uuid; v_a6 uuid; v_a7 uuid;
  v_b1 uuid; v_b2 uuid; v_b3 uuid; v_b4 uuid; v_b5 uuid; v_b7 uuid;
  v_e jsonb := '{}'::jsonb;
  v_c date;
  v_d date;
  v_cancel jsonb := '[]'::jsonb;
  v_m date;
  v_i integer;
  v_x record;
  v_s uuid;
  v_id uuid;
  v_u jsonb;
  v_ws date;
BEGIN
  v_m1 := (v_m0 - interval '1 month')::date;
  v_m2 := (v_m0 - interval '2 months')::date;
  v_m3 := (v_m0 - interval '3 months')::date;
  v_at := private.demo_v2_at(v_m3 - 14, 0, '11:00');

  FOR v_o IN SELECT value FROM jsonb_array_elements(jsonb_build_array(
    jsonb_build_object('k', 'yoga', 'name', v_occ->36->'primary'->>'name', 'kind', 'resident',
      'contact', 'Flat ' || (v_occ->36->>'number'), 'active', true),
    jsonb_build_object('k', 'swim', 'name', 'AquaKids Swim Academy', 'kind', 'external',
      'contact', private.demo_v2_phone(v_pb + 3500), 'active', true),
    jsonb_build_object('k', 'dance', 'name', 'Nritya Kala Bharatanatyam School',
      'kind', 'external', 'contact', private.demo_v2_phone(v_pb + 3501), 'active', true),
    jsonb_build_object('k', 'society', 'name', 'Green Meadows Cultural Committee',
      'kind', 'society', 'contact', 'Clubhouse office', 'active', true),
    jsonb_build_object('k', 'market', 'name', 'Farm2Flat Organic Market', 'kind', 'external',
      'contact', private.demo_v2_phone(v_pb + 3502), 'active', true),
    jsonb_build_object('k', 'laugh', 'name', 'Morning Laughter Club', 'kind', 'resident',
      'contact', (v_occ->37->'primary'->>'name') || ', Flat ' || (v_occ->37->>'number'),
      'active', true),
    jsonb_build_object('k', 'chess', 'name', 'Chess Circle', 'kind', 'resident',
      'contact', 'Flat ' || (v_occ->38->>'number'), 'active', false)))
  LOOP
    v_oid := extensions.gen_random_uuid();
    INSERT INTO public.amenity_organisers (
      id, society_id, name, organiser_kind, contact_reference, active, version,
      client_request_id, created_at, created_by, updated_at, updated_by
    ) VALUES (
      v_oid, v_soc, v_o->>'name', v_o->>'kind', v_o->>'contact', (v_o->>'active')::boolean,
      CASE WHEN (v_o->>'active')::boolean THEN 1 ELSE 2 END,
      extensions.gen_random_uuid(), v_at, v_admin,
      CASE WHEN (v_o->>'active')::boolean THEN v_at ELSE v_now - interval '20 days' END,
      v_admin
    );
    PERFORM private.demo_v2_audit(v_soc, v_admin, 'admin', 'amenity.organiser.save',
      'amenity_organiser', v_oid::text, v_at, jsonb_build_object(
        'kind', v_o->>'kind', 'active', true));
    IF NOT (v_o->>'active')::boolean THEN
      PERFORM private.demo_v2_audit(v_soc, v_admin, 'admin', 'amenity.organiser.save',
        'amenity_organiser', v_oid::text, v_now - interval '20 days', jsonb_build_object(
          'kind', v_o->>'kind', 'active', false));
    END IF;
    v_org := v_org || jsonb_build_object(v_o->>'k', v_oid);
  END LOOP;

  -- A1: resident-led yoga, per-session fee, one cancelled Wednesday a month.
  v_a1 := private.demo_v2_amenity_agree(jsonb_build_object('b', v_b, 'org', v_org->>'yoga',
    'title', 'Morning Hatha Yoga', 'kind', 'class', 'basis', 'session', 'rate', 60000,
    'cfee', 30000, 'at', v_at, 'terms',
    'Mon, Wed and Fri 7:00-8:00 am in the yoga room. Participants bring their own mats. '
    || 'Sessions cancelled by the teacher at short notice carry a fee of Rs 300.'));
  v_b1 := private.demo_v2_amenity_batch(jsonb_build_object('b', v_b, 'ag', v_a1,
    'title', 'Morning Hatha Yoga - Mon/Wed/Fri', 'mode', 'whole_batch', 'seats', 15,
    'trial', true, 'at', v_at + interval '1 day'));
  PERFORM private.demo_v2_amenity_batch(jsonb_build_object('b', v_b, 'ag', v_a1,
    'title', 'Prenatal yoga', 'mode', 'whole_batch', 'seats', 8, 'st', 'cancelled',
    'at', v_at + interval '1 day', 'closed_at', private.demo_v2_at(v_m3 + 5, 0, '18:00')));
  FOREACH v_m IN ARRAY ARRAY[v_m3, v_m2, v_m1, v_m0] LOOP
    v_cancel := v_cancel || to_jsonb(private.demo_v2_amenity_dow(v_m + 15, 3));
  END LOOP;
  PERFORM private.demo_v2_amenity_plan(jsonb_build_object('b', v_b, 'batch', v_b1,
    'venue', v_am->>'yoga', 'from', v_m3, 'to', v_r + 14, 'dows', '[1,3,5]'::jsonb,
    't1', '07:00', 't2', '08:00', 'seats', 15, 'at', v_at + interval '2 days',
    'cancel', v_cancel, 'cfee', 30000));

  -- A2: swim coaching for children, hourly rate, refundable deposit.
  v_a2 := private.demo_v2_amenity_agree(jsonb_build_object('b', v_b, 'org', v_org->>'swim',
    'title', 'Junior swim coaching', 'kind', 'class', 'basis', 'hourly', 'rate', 80000,
    'cfee', 40000, 'dep', 1000000, 'at', v_at + interval '2 days', 'terms',
    'Tue and Thu 4:00-5:00 pm, children aged 6-12. A certified lifeguard coach must be '
    || 'present. A parent or guardian signs each child in at the pool gate.'));
  v_b2 := private.demo_v2_amenity_batch(jsonb_build_object('b', v_b, 'ag', v_a2,
    'title', 'Junior swim coaching (6-12 yrs)', 'mode', 'whole_batch', 'seats', 8,
    'at', v_at + interval '3 days'));
  v_c := v_r - 4 + CASE WHEN extract(dow FROM v_r - 4) = 1 THEN 1 ELSE 0 END;
  PERFORM private.demo_v2_amenity_plan(jsonb_build_object('b', v_b, 'batch', v_b2,
    'venue', v_am->>'pool', 'from', v_m3, 'to', v_r + 14, 'dows', '[2,4]'::jsonb,
    't1', '16:00', 't2', '17:00', 'seats', 8, 'at', v_at + interval '3 days',
    'cancel', jsonb_build_array(v_c, private.demo_v2_amenity_dow(v_m1 + 6, 4)),
    'cfee', 40000));
  PERFORM private.demo_v2_amenity_hdep(jsonb_build_object('b', v_b, 'ag', v_a2,
    'kind', 'receipt', 'amount', 1000000, 'date', v_m3 - 9, 'ref', 'NEFT AQK' || v_pb,
    'reason', 'Security deposit for the coaching agreement.'));

  -- A3: Bharatanatyam, full-month fee, two Sundays cancelled last month.
  v_a3 := private.demo_v2_amenity_agree(jsonb_build_object('b', v_b, 'org', v_org->>'dance',
    'title', 'Bharatanatyam classes', 'kind', 'class', 'basis', 'monthly', 'rate', 1200000,
    'mode', 'full_month', 'at', v_at + interval '1 day', 'terms',
    'Sat and Sun 4:00-5:30 pm in the yoga room. Ghungroo practice only on mats; no '
    || 'nails or tape on the wooden floor.'));
  v_b3 := private.demo_v2_amenity_batch(jsonb_build_object('b', v_b, 'ag', v_a3,
    'title', 'Bharatanatyam - beginners (7+ yrs)', 'mode', 'whole_batch', 'seats', 12,
    'at', v_at + interval '2 days'));
  v_d := private.demo_v2_amenity_dow(v_m1 + 6, 0);
  PERFORM private.demo_v2_amenity_plan(jsonb_build_object('b', v_b, 'batch', v_b3,
    'venue', v_am->>'yoga', 'from', v_m3, 'to', v_r + 14, 'dows', '[0,6]'::jsonb,
    't1', '16:00', 't2', '17:30', 'seats', 12, 'at', v_at + interval '2 days',
    'cancel', jsonb_build_array(v_d, v_d + 7)));

  -- A4: Sunday market, share of sales; suspended later in the billing step.
  v_a4 := private.demo_v2_amenity_agree(jsonb_build_object('b', v_b, 'org', v_org->>'market',
    'title', 'Sunday organic market', 'kind', 'recurring_hire', 'basis', 'sales_percentage',
    'bps', 1000, 'dep', 500000, 'at', v_at + interval '4 days', 'terms',
    'Sundays 8:00-11:00 am on the BBQ lawn. 10% of declared sales after refunds. Stalls '
    || 'clear all waste and crates by 11:30 am.'));
  v_b4 := private.demo_v2_amenity_batch(jsonb_build_object('b', v_b, 'ag', v_a4,
    'title', 'Sunday organic market', 'mode', 'drop_in', 'seats', 25,
    'at', v_at + interval '5 days'));
  PERFORM private.demo_v2_amenity_plan(jsonb_build_object('b', v_b, 'batch', v_b4,
    'venue', v_am->>'bbq', 'from', v_m3, 'to', v_r - 11, 'dows', '[0]'::jsonb,
    't1', '08:00', 't2', '11:00', 'seats', 25, 'at', v_at + interval '5 days',
    'noshow', jsonb_build_array(private.demo_v2_amenity_dow(v_m2 + 13, 0)),
    'eq', v_eq->>'chairs', 'eq_qty', 30));
  PERFORM private.demo_v2_amenity_hdep(jsonb_build_object('b', v_b, 'ag', v_a4,
    'kind', 'receipt', 'amount', 500000, 'date', v_m3 - 8, 'ref', 'UPI 4180' || v_pb,
    'reason', 'Refundable deposit for the lawn and power points.'));

  -- A5: free laughter club, drop-in.
  v_a5 := private.demo_v2_amenity_agree(jsonb_build_object('b', v_b, 'org', v_org->>'laugh',
    'title', 'Sunday laughter session', 'kind', 'free_group', 'basis', 'free',
    'at', v_at + interval '6 days', 'terms',
    'Open to all residents. Sundays 6:00-6:45 am; keep the noise low before 6:30 am.'));
  v_b5 := private.demo_v2_amenity_batch(jsonb_build_object('b', v_b, 'ag', v_a5,
    'title', 'Sunday laughter session', 'mode', 'drop_in', 'seats', 20,
    'at', v_at + interval '6 days'));
  PERFORM private.demo_v2_amenity_plan(jsonb_build_object('b', v_b, 'batch', v_b5,
    'venue', v_am->>'yoga', 'from', v_m2, 'to', v_r + 14, 'dows', '[0]'::jsonb,
    't1', '06:00', 't2', '06:45', 'seats', 20, 'at', v_at + interval '6 days'));

  -- A6: chess club still being drafted.
  v_a6 := private.demo_v2_amenity_agree(jsonb_build_object('b', v_b, 'org', v_org->>'chess',
    'title', 'Weekend chess for juniors', 'kind', 'class', 'basis', 'session', 'rate', 20000,
    'status', 'draft', 'at', v_now - interval '25 days', 'terms',
    'Saturday mornings in the theatre lobby; boards provided by the club.'));
  PERFORM private.demo_v2_amenity_batch(jsonb_build_object('b', v_b, 'ag', v_a6,
    'title', 'Junior chess - Saturdays', 'mode', 'whole_batch', 'seats', 10, 'st', 'draft',
    'at', v_now - interval '24 days'));

  -- A7: a one-off festive workshop; closed in the billing step.
  v_ws := private.demo_v2_amenity_dow(v_m2 + 6, 6);
  v_a7 := private.demo_v2_amenity_agree(jsonb_build_object('b', v_b, 'org', v_org->>'society',
    'title', 'Festive rangoli and diya workshop', 'kind', 'one_off_hire', 'basis', 'free',
    'at', private.demo_v2_at(v_ws - 20, 0, '18:00'), 'ends', v_ws, 'terms',
    'Clubhouse hall 5:00-9:00 pm. Diyas lit only on the terrace side; sand trays kept ready.'));
  v_b7 := private.demo_v2_amenity_batch(jsonb_build_object('b', v_b, 'ag', v_a7,
    'title', 'Festive rangoli and diya workshop', 'mode', 'drop_in', 'seats', 40,
    'at', private.demo_v2_at(v_ws - 18, 0, '18:00')));
  PERFORM private.demo_v2_amenity_plan(jsonb_build_object('b', v_b, 'batch', v_b7,
    'venue', v_am->>'hall', 'from', v_ws, 'to', v_ws, 'dows', jsonb_build_array(6),
    't1', '17:00', 't2', '21:00', 'seats', 40, 'guests', 2,
    'at', private.demo_v2_at(v_ws - 18, 0, '18:30')));

  -- Enrolments.
  v_at := private.demo_v2_at(v_m3 - 3, 0, '19:00');
  v_i := 0;
  FOR v_u IN SELECT value FROM jsonb_array_elements(jsonb_build_array(
    p->'priya', v_occ->10, v_occ->11, v_occ->12, v_occ->13))
  LOOP
    v_e := v_e || jsonb_build_object('y' || v_i, private.demo_v2_amenity_enrol(
      jsonb_build_object('b', v_b, 'batch', v_b1, 'u', v_u, 'mode', 'batch',
        'res', CASE WHEN v_i = 3 THEN 2 ELSE 1 END, 'at', v_at + v_i * interval '3 hours')));
    v_i := v_i + 1;
  END LOOP;
  PERFORM private.demo_v2_amenity_enrol(jsonb_build_object('b', v_b, 'batch', v_b1,
    'u', v_occ->14, 'mode', 'trial', 'res', 1, 'st', 'completed',
    'at', private.demo_v2_at(v_r, 24, '20:00'), 'end_at', private.demo_v2_at(v_r, 19, '08:15')));
  PERFORM private.demo_v2_amenity_enrol(jsonb_build_object('b', v_b, 'batch', v_b1,
    'u', v_occ->15, 'mode', 'batch', 'res', 1, 'st', 'withdrawn',
    'at', v_at + interval '1 day', 'end_at', private.demo_v2_at(v_m2 + 4, 0, '21:00')));

  v_i := 0;
  FOR v_u IN SELECT value FROM jsonb_array_elements(jsonb_build_array(
    p->'rahul', v_occ->16, v_occ->17, v_occ->18))
  LOOP
    PERFORM private.demo_v2_amenity_enrol(jsonb_build_object('b', v_b, 'batch', v_b2,
      'u', v_u, 'mode', 'batch', 'dep', CASE WHEN v_i = 1 THEN 2 ELSE 1 END,
      'at', v_at + interval '1 day' + v_i * interval '2 hours'));
    v_i := v_i + 1;
  END LOOP;

  v_i := 0;
  FOR v_u IN SELECT value FROM jsonb_array_elements(jsonb_build_array(
    v_occ->19, v_occ->20, v_occ->21, v_occ->22))
  LOOP
    PERFORM private.demo_v2_amenity_enrol(jsonb_build_object('b', v_b, 'batch', v_b3,
      'u', v_u, 'mode', 'batch', 'dep', CASE WHEN v_i = 2 THEN 2 ELSE 1 END,
      'at', v_at + v_i * interval '5 hours'));
    v_i := v_i + 1;
  END LOOP;
  PERFORM private.demo_v2_amenity_enrol(jsonb_build_object('b', v_b, 'batch', v_b3,
    'u', v_occ->23, 'mode', 'batch', 'dep', 1, 'st', 'cancelled',
    'at', v_at + interval '1 day', 'end_at', private.demo_v2_at(v_m2 + 2, 0, '10:00')));

  v_i := 0;
  FOR v_x IN
    SELECT id, starts_at, ends_at, status FROM public.amenity_sessions
    WHERE society_id = v_soc AND batch_id = v_b5
      AND starts_at > v_now - interval '35 days'
    ORDER BY starts_at LIMIT 6
  LOOP
    FOR v_u IN SELECT value FROM jsonb_array_elements(jsonb_build_array(
      v_occ->(39 + v_i % 3), v_occ->(42 + v_i % 2), v_occ->44))
    LOOP
      PERFORM private.demo_v2_amenity_enrol(jsonb_build_object('b', v_b, 'batch', v_b5,
        'u', v_u, 'mode', 'drop_in', 'session', v_x.id, 'res', 1 + v_i % 2,
        'st', CASE WHEN v_x.status = 'scheduled' THEN 'active' ELSE 'completed' END,
        'at', least(v_x.starts_at - interval '2 days', v_now - interval '2 hours'),
        'end_at', CASE WHEN v_x.status = 'scheduled' THEN NULL
          ELSE v_x.ends_at + interval '1 hour' END));
    END LOOP;
    v_i := v_i + 1;
  END LOOP;

  PERFORM private.demo_v2_amenity_attend(v_b, v_b1);
  PERFORM private.demo_v2_amenity_attend(v_b, v_b2);
  PERFORM private.demo_v2_amenity_attend(v_b, v_b3);
  PERFORM private.demo_v2_amenity_attend(v_b, v_b5);

  -- Makeups for cancelled yoga sessions: expired, used, then available + reserved.
  v_i := 0;
  FOR v_x IN
    SELECT s.id, s.starts_at FROM public.amenity_sessions AS s
    WHERE s.society_id = v_soc AND s.batch_id = v_b1 AND s.status = 'cancelled'
      AND s.starts_at < v_now
    ORDER BY s.starts_at LIMIT 3
  LOOP
    v_at := v_x.starts_at + interval '6 hours';
    v_d := (v_x.starts_at AT TIME ZONE 'Asia/Kolkata')::date;
    v_id := extensions.gen_random_uuid();
    IF v_i = 0 THEN
      INSERT INTO public.amenity_makeups (id, society_id, enrolment_id, original_session_id,
        seat_count, reason, expires_on, status, version, granted_at, granted_by,
        client_request_id)
      VALUES (v_id, v_soc, (v_e->>'y3')::uuid, v_x.id, 2,
        'Teacher unwell; session called off the evening before.', v_d + 30, 'expired', 2,
        v_at, v_admin, extensions.gen_random_uuid());
      PERFORM private.demo_v2_audit(v_soc, v_admin, 'admin', 'amenity.programme_makeup.grant',
        'amenity_makeup', v_id::text, v_at, jsonb_build_object('expires_on', v_d + 30));
    ELSIF v_i = 1 THEN
      SELECT id INTO v_s FROM public.amenity_sessions
      WHERE society_id = v_soc AND batch_id = v_b1 AND status = 'delivered'
        AND starts_at > v_x.starts_at + interval '3 days'
      ORDER BY starts_at LIMIT 1;
      INSERT INTO public.amenity_makeups (id, society_id, enrolment_id, original_session_id,
        replacement_session_id, seat_count, reason, expires_on, status, version,
        granted_at, granted_by, used_at, used_by, client_request_id)
      VALUES (v_id, v_soc, (v_e->>'y1')::uuid, v_x.id, v_s, 1,
        'Yoga room needed for the society AGM rehearsal.', v_d + 45, 'used', 3,
        v_at, v_admin, v_at + interval '1 day', (v_occ->10->'primary'->>'userId')::uuid,
        extensions.gen_random_uuid());
      PERFORM private.demo_v2_audit(v_soc, v_admin, 'admin', 'amenity.programme_makeup.grant',
        'amenity_makeup', v_id::text, v_at, jsonb_build_object('expires_on', v_d + 45));
      PERFORM private.demo_v2_audit(v_soc, (v_occ->10->'primary'->>'userId')::uuid,
        'resident', 'amenity.programme_makeup.redeem', 'amenity_makeup', v_id::text,
        v_at + interval '1 day', jsonb_build_object('replacement_session_id', v_s));
    ELSE
      INSERT INTO public.amenity_makeups (id, society_id, enrolment_id, original_session_id,
        seat_count, reason, expires_on, status, version, granted_at, granted_by,
        client_request_id)
      VALUES (v_id, v_soc, (v_e->>'y2')::uuid, v_x.id, 1,
        'Water leak in the yoga room; session cancelled.', v_r + 40, 'available', 1,
        v_at, v_admin, extensions.gen_random_uuid());
      PERFORM private.demo_v2_audit(v_soc, v_admin, 'admin', 'amenity.programme_makeup.grant',
        'amenity_makeup', v_id::text, v_at, jsonb_build_object('expires_on', v_r + 40));
      SELECT id INTO v_s FROM public.amenity_sessions
      WHERE society_id = v_soc AND batch_id = v_b1 AND status = 'scheduled'
      ORDER BY starts_at OFFSET 1 LIMIT 1;
      v_id := extensions.gen_random_uuid();
      INSERT INTO public.amenity_makeups (id, society_id, enrolment_id, original_session_id,
        replacement_session_id, seat_count, reason, expires_on, status, version,
        granted_at, granted_by, used_at, used_by, client_request_id)
      VALUES (v_id, v_soc, (v_e->>'y0')::uuid, v_x.id, v_s, 1,
        'Water leak in the yoga room; session cancelled.', v_r + 40, 'reserved', 2,
        v_at, v_admin, v_now - interval '1 day', (p->'priya'->'primary'->>'userId')::uuid,
        extensions.gen_random_uuid());
      PERFORM private.demo_v2_audit(v_soc, v_admin, 'admin', 'amenity.programme_makeup.grant',
        'amenity_makeup', v_id::text, v_at, jsonb_build_object('expires_on', v_r + 40));
      PERFORM private.demo_v2_audit(v_soc, (p->'priya'->'primary'->>'userId')::uuid,
        'resident', 'amenity.programme_makeup.redeem', 'amenity_makeup', v_id::text,
        v_now - interval '1 day', jsonb_build_object('replacement_session_id', v_s));
    END IF;
    v_i := v_i + 1;
  END LOOP;

  -- Seat alerts on the next Bharatanatyam class.
  SELECT id INTO v_s FROM public.amenity_sessions
  WHERE society_id = v_soc AND batch_id = v_b3 AND status = 'scheduled'
  ORDER BY starts_at LIMIT 1;
  v_i := 0;
  FOR v_u IN SELECT value FROM jsonb_array_elements(jsonb_build_array(
    v_occ->24, v_occ->25, v_occ->26))
  LOOP
    v_id := extensions.gen_random_uuid();
    v_at := v_now - interval '3 days' + v_i * interval '7 hours';
    INSERT INTO public.amenity_programme_alerts (id, society_id, session_id, membership_id,
      user_id, requested_seats, status, notified_at, client_request_id, created_at)
    VALUES (v_id, v_soc, v_s, (v_u->'primary'->>'membershipId')::uuid,
      (v_u->'primary'->>'userId')::uuid, 1 + v_i % 2,
      (ARRAY['watching', 'notified', 'stopped'])[v_i + 1],
      CASE WHEN v_i = 1 THEN v_now - interval '5 hours' END,
      extensions.gen_random_uuid(), v_at);
    PERFORM private.demo_v2_audit(v_soc, (v_u->'primary'->>'userId')::uuid, 'resident',
      'amenity.programme_alert.set', 'amenity_programme_alert', v_id::text, v_at,
      jsonb_build_object('stop', false, 'requested_seats', 1 + v_i % 2));
    IF v_i = 2 THEN
      PERFORM private.demo_v2_audit(v_soc, (v_u->'primary'->>'userId')::uuid, 'resident',
        'amenity.programme_alert.set', 'amenity_programme_alert', v_id::text,
        v_now - interval '20 hours', jsonb_build_object('stop', true, 'requested_seats', 1));
    END IF;
    v_i := v_i + 1;
  END LOOP;

  RETURN jsonb_build_object('a1', v_a1, 'a2', v_a2, 'a3', v_a3, 'a4', v_a4,
    'a7', v_a7, 'b7', v_b7, 'ws', v_ws);
END;
$$;

-- Market sales declarations, venue statements, receipts, a bounced cheque,
-- disputes, the market suspension and the workshop closure. Keys: b, ag, phone.
CREATE FUNCTION private.demo_v2_amenity_bills(p jsonb)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
#variable_conflict use_variable
DECLARE
  v_b jsonb := p->'b';
  v_soc uuid := (v_b->>'soc')::uuid;
  v_admin uuid := (v_b->>'admin')::uuid;
  v_r date := (v_b->>'reset')::date;
  v_now timestamptz := (v_b->>'now')::timestamptz;
  v_ag jsonb := p->'ag';
  v_pb integer := (p->>'phone')::integer % 10000;
  v_m0 date := date_trunc('month', (p->'b'->>'reset')::date)::date;
  v_m1 date;
  v_m2 date;
  v_m3 date;
  v_o jsonb;
  v_m date;
  v_d date;
  v_at timestamptz;
  v_id uuid;
  v_st uuid;
  v_amt bigint;
  v_entry uuid;
  v_rev uuid;
BEGIN
  v_m1 := (v_m0 - interval '1 month')::date;
  v_m2 := (v_m0 - interval '2 months')::date;
  v_m3 := (v_m0 - interval '3 months')::date;

  FOR v_o IN SELECT value FROM jsonb_array_elements(jsonb_build_array(
    jsonb_build_object('m', v_m3, 'v', 1, 'sales', 3850000, 'ref', 40000, 'st', 'confirmed'),
    jsonb_build_object('m', v_m2, 'v', 1, 'sales', 4120000, 'ref', 0, 'st', 'superseded'),
    jsonb_build_object('m', v_m2, 'v', 2, 'sales', 4210000, 'ref', 25000, 'st', 'confirmed'),
    jsonb_build_object('m', v_m1, 'v', 1, 'sales', 3600000, 'ref', 0, 'st', 'returned',
      'why', 'Refunds for the spoilt vegetable crates are missing; attach the stall bills.'),
    jsonb_build_object('m', v_m1, 'v', 2, 'sales', 3640000, 'ref', 60000, 'st', 'submitted')))
  LOOP
    v_m := (v_o->>'m')::date;
    v_at := private.demo_v2_at((v_m + interval '1 month')::date
      + (v_o->>'v')::integer * 2 - 2, 0, '11:30');
    IF v_at >= v_now - interval '3 hours' THEN
      v_at := v_now - interval '1 day' + (v_o->>'v')::integer * interval '2 hours';
    END IF;
    v_id := extensions.gen_random_uuid();
    INSERT INTO public.amenity_sales_declarations (id, society_id, agreement_id, period_month,
      collected_sales_paise, eligible_refunds_paise, reference, status, review_reason,
      reviewed_at, reviewed_by, version, client_request_id, created_at, created_by,
      updated_at, updated_by)
    VALUES (v_id, v_soc, (v_ag->>'a4')::uuid, v_m, (v_o->>'sales')::bigint,
      (v_o->>'ref')::bigint,
      'F2F sales sheet ' || to_char(v_m, 'Mon YYYY') || ' v' || (v_o->>'v'),
      v_o->>'st', v_o->>'why',
      CASE WHEN v_o->>'st' <> 'submitted' THEN v_at + interval '1 hour' END,
      CASE WHEN v_o->>'st' <> 'submitted' THEN v_admin END,
      (v_o->>'v')::integer, extensions.gen_random_uuid(), v_at, v_admin,
      CASE WHEN v_o->>'st' <> 'submitted' THEN v_at + interval '1 hour' ELSE v_at END, v_admin);
    PERFORM private.demo_v2_audit(v_soc, v_admin, 'admin', 'amenity.sales_declaration.save',
      'amenity_sales_declaration', v_id::text, v_at, jsonb_build_object(
        'period_month', v_m, 'collected_sales_paise', (v_o->>'sales')::bigint,
        'confirmed', false));
    IF v_o->>'st' IN ('confirmed', 'returned') THEN
      PERFORM private.demo_v2_audit(v_soc, v_admin, 'admin', 'amenity.sales_declaration.save',
        'amenity_sales_declaration', v_id::text, v_at + interval '1 hour', jsonb_build_object(
          'period_month', v_m, 'collected_sales_paise', (v_o->>'sales')::bigint,
          'confirmed', v_o->>'st' = 'confirmed'));
    END IF;
  END LOOP;

  FOR v_o IN SELECT value FROM jsonb_array_elements(jsonb_build_array(
    jsonb_build_object('ag', v_ag->>'a1', 'm', v_m3, 'plan', 'pay'),
    jsonb_build_object('ag', v_ag->>'a1', 'm', v_m2, 'plan', 'resolve'),
    jsonb_build_object('ag', v_ag->>'a1', 'm', v_m1, 'plan', 'issue'),
    jsonb_build_object('ag', v_ag->>'a2', 'm', v_m3, 'plan', 'pay'),
    jsonb_build_object('ag', v_ag->>'a2', 'm', v_m2, 'plan', 'pay'),
    jsonb_build_object('ag', v_ag->>'a2', 'm', v_m1, 'plan', 'bounce'),
    jsonb_build_object('ag', v_ag->>'a3', 'm', v_m3, 'plan', 'pay'),
    jsonb_build_object('ag', v_ag->>'a3', 'm', v_m2, 'plan', 'pay'),
    jsonb_build_object('ag', v_ag->>'a3', 'm', v_m1, 'plan', 'open'),
    jsonb_build_object('ag', v_ag->>'a4', 'm', v_m3, 'plan', 'reject'),
    jsonb_build_object('ag', v_ag->>'a4', 'm', v_m2, 'plan', 'issue')))
  LOOP
    v_m := (v_o->>'m')::date;
    v_d := (v_m + interval '1 month')::date;
    v_at := least(private.demo_v2_at(v_d + 1, 0, '10:00'), v_now - interval '2 hours');
    v_st := private.demo_v2_amenity_stmt(jsonb_build_object('b', v_b, 'ag', v_o->>'ag',
      'month', v_m, 'at', v_at));
    SELECT amount_due_paise INTO v_amt FROM public.amenity_venue_statements
    WHERE society_id = v_soc AND id = v_st;
    CONTINUE WHEN v_amt = 0 OR v_o->>'plan' = 'issue';
    IF v_o->>'plan' = 'resolve' THEN
      v_st := private.demo_v2_amenity_disp(jsonb_build_object('b', v_b, 'st', v_st,
        'amount', 30000, 'opened', v_at + interval '2 days',
        'reason', 'One Wednesday was called off by the society for tank cleaning, not by the teacher.',
        'decision', 'resolved', 'resolution', 'Agreed; the cancellation fee for that day is waived.',
        'resolved_at', least(v_at + interval '4 days', v_now - interval '1 hour')));
      SELECT amount_due_paise INTO v_amt FROM public.amenity_venue_statements
      WHERE society_id = v_soc AND id = v_st;
      IF v_d + 12 < v_r THEN
        PERFORM private.demo_v2_amenity_pay(jsonb_build_object('b', v_b, 'st', v_st,
          'amount', v_amt, 'date', v_d + 12, 'ref', 'UPI 5512' || v_pb));
      END IF;
    ELSIF v_o->>'plan' = 'reject' THEN
      PERFORM private.demo_v2_amenity_disp(jsonb_build_object('b', v_b, 'st', v_st,
        'amount', least(v_amt, 50000), 'opened', v_at + interval '1 day',
        'reason', 'Refunds for returned produce should lower the share for the month.',
        'decision', 'rejected',
        'resolution', 'Refunds were already deducted in the confirmed sales sheet.',
        'resolved_at', least(v_at + interval '3 days', v_now - interval '1 hour')));
      IF v_d + 9 < v_r THEN
        PERFORM private.demo_v2_amenity_pay(jsonb_build_object('b', v_b, 'st', v_st,
          'amount', v_amt, 'date', v_d + 9, 'ref', 'NEFT F2F' || v_pb));
      END IF;
    ELSIF v_o->>'plan' = 'open' THEN
      PERFORM private.demo_v2_amenity_disp(jsonb_build_object('b', v_b, 'st', v_st,
        'amount', least(v_amt, 300000),
        'opened', least(v_at + interval '3 days', v_now - interval '3 hours'),
        'reason', 'Two Sunday classes were cancelled for society events; the school asks for a pro-rata credit.'));
    ELSIF v_o->>'plan' = 'bounce' THEN
      IF v_d + 3 < v_r THEN
        v_entry := private.demo_v2_amenity_pay(jsonb_build_object('b', v_b, 'st', v_st,
          'amount', v_amt, 'date', v_d + 3, 'ref', 'Cheque 004417'));
      END IF;
      IF v_entry IS NOT NULL AND v_d + 6 < v_r THEN
        v_rev := private.demo_v2_amenity_entry(jsonb_build_object('b', v_b,
          'date', v_d + 6, 'at', private.demo_v2_at(v_d + 6, 0, '15:00'), 'dir', 'out',
          'amount', v_amt, 'source', 'reversal', 'income_kind', 'other', 'reverses', v_entry,
          'cp', 'AquaKids Swim Academy', 'desc', 'Cheque 004417 returned unpaid by the bank.'));
        IF v_rev IS NOT NULL THEN
          PERFORM private.demo_v2_audit(v_soc, v_admin, 'admin', 'expense.entry.reverse',
            'expense_book_entry', v_entry::text, private.demo_v2_at(v_d + 6, 0, '15:00'),
            jsonb_build_object('reversal_id', v_rev, 'entry_date', v_d + 6,
              'reason', 'Cheque 004417 returned unpaid by the bank.'));
          IF v_d + 8 < v_r THEN
            PERFORM private.demo_v2_amenity_pay(jsonb_build_object('b', v_b, 'st', v_st,
              'amount', v_amt / 2, 'date', v_d + 8, 'ref', 'UPI 7731' || v_pb));
          END IF;
        END IF;
      END IF;
    ELSIF v_d + 8 < v_r THEN
      PERFORM private.demo_v2_amenity_pay(jsonb_build_object('b', v_b, 'st', v_st,
        'amount', v_amt, 'date', v_d + 8, 'ref', 'NEFT ' || upper(left(v_st::text, 6))));
    END IF;
  END LOOP;

  -- Suspend the market after the lawn complaint and settle its deposit.
  v_at := private.demo_v2_at(v_r, 10, '18:00');
  UPDATE public.amenity_hire_agreements
  SET status = 'suspended', suspended_at = v_at, version = version + 1
  WHERE society_id = v_soc AND id = (v_ag->>'a4')::uuid;
  UPDATE public.amenity_batches SET suspended_at = v_at
  WHERE society_id = v_soc AND agreement_id = (v_ag->>'a4')::uuid AND status = 'suspended';
  PERFORM private.demo_v2_audit(v_soc, v_admin, 'admin', 'amenity.hire_agreement.state',
    'amenity_hire_agreement', v_ag->>'a4', v_at, jsonb_build_object('state', 'suspended',
      'reason', 'Waste and crates left on the lawn two Sundays running.'));
  PERFORM private.demo_v2_amenity_hdep(jsonb_build_object('b', v_b, 'ag', v_ag->>'a4',
    'kind', 'retained', 'amount', 200000, 'date', v_r - 10, 'ref', 'Office note HK/14',
    'evidence', 'Housekeeping photos of the lawn after the market',
    'reason', 'Cleaning charges for waste left on the lawn.'));
  PERFORM private.demo_v2_amenity_hdep(jsonb_build_object('b', v_b, 'ag', v_ag->>'a4',
    'kind', 'refund', 'amount', 300000, 'date', v_r - 8, 'ref', 'NEFT GMR' || v_pb,
    'reason', 'Balance of the deposit returned after the cleaning deduction.'));

  -- Close the one-off workshop agreement.
  v_at := private.demo_v2_at((v_ag->>'ws')::date + 3, 0, '12:00');
  UPDATE public.amenity_batches
  SET status = 'closed', closed_at = v_at, version = version + 1
  WHERE society_id = v_soc AND id = (v_ag->>'b7')::uuid;
  UPDATE public.amenity_hire_agreements
  SET status = 'closed', closed_at = v_at, version = version + 1
  WHERE society_id = v_soc AND id = (v_ag->>'a7')::uuid;
  PERFORM private.demo_v2_audit(v_soc, v_admin, 'admin', 'amenity.hire_agreement.state',
    'amenity_hire_agreement', v_ag->>'a7', v_at, jsonb_build_object('state', 'closed',
      'reason', 'Workshop held; hall handed back in good order.'));
END;
$$;

-- Entry point for the amenity group (Green Meadows only).
CREATE FUNCTION private.demo_v2_amenity(p_ctx jsonb, p_reset_day date)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
#variable_conflict use_variable
DECLARE
  v_soc uuid := (p_ctx->>'societyId')::uuid;
  v_admin uuid := (p_ctx->'admin'->>'userId')::uuid;
  v_acc uuid;
  v_open date;
  v_b jsonb;
  v_p jsonb;
  v_am jsonb;
  v_occ jsonb;
  v_vac jsonb;
  v_ro jsonb := p_ctx->'residentOwner';
  v_te jsonb := p_ctx->'tenant';
BEGIN
  IF NOT private.module_enabled(v_soc, 'amenity') THEN
    RETURN;
  END IF;
  IF private.module_enabled(v_soc, 'expense') THEN
    SELECT a.id, a.opening_on INTO v_acc, v_open
    FROM public.expense_accounts AS a
    WHERE a.society_id = v_soc AND a.active AND NOT a.is_petty_cash
    ORDER BY (a.account_type = 'bank') DESC, a.created_at, a.id
    LIMIT 1;
  END IF;
  v_b := jsonb_build_object('soc', v_soc, 'admin', v_admin,
    'hk', p_ctx->'housekeeping'->>'userId', 'hkm', p_ctx->'housekeeping'->>'membershipId',
    'reset', p_reset_day, 'now', private.demo_v2_at(p_reset_day, 0, '08:00'),
    'billing', private.module_enabled(v_soc, 'billing'),
    'expense', private.module_enabled(v_soc, 'expense'),
    'account', v_acc, 'opening', v_open);

  SELECT jsonb_object_agg(a->>'key', a->>'id') INTO v_am
  FROM jsonb_array_elements(p_ctx->'amenities') AS a;
  SELECT coalesce(jsonb_agg(u ORDER BY u->>'number'), '[]'::jsonb) INTO v_occ
  FROM jsonb_array_elements(p_ctx->'units') AS u
  WHERE jsonb_typeof(u->'primary') = 'object'
    AND u->>'id' NOT IN (v_ro->>'unitId', v_te->>'unitId');
  SELECT jsonb_build_object('id', u->>'id', 'number', u->>'number') INTO v_vac
  FROM jsonb_array_elements(p_ctx->'units') AS u
  WHERE jsonb_typeof(u->'primary') IS DISTINCT FROM 'object'
  ORDER BY u->>'number' LIMIT 1;

  v_p := jsonb_build_object('b', v_b, 'am', v_am, 'occ', v_occ, 'vac', v_vac,
    'phone', (p_ctx->>'phoneBase')::integer,
    'priya', jsonb_build_object('id', v_ro->>'unitId', 'number', v_ro->>'unitNumber',
      'primary', v_ro),
    'rahul', jsonb_build_object('id', v_te->>'unitId', 'number', v_te->>'unitNumber',
      'primary', v_te),
    'settings_at', ((p_ctx->>'onboardedAt')::date + 45));

  PERFORM private.demo_v2_act_as(v_admin);
  v_p := v_p || jsonb_build_object('eq', private.demo_v2_amenity_setup(v_p));
  PERFORM private.demo_v2_amenity_bookings(v_p);
  PERFORM private.demo_v2_amenity_more(v_p);
  PERFORM private.demo_v2_amenity_hires(v_p);
  v_p := v_p || jsonb_build_object('ag', private.demo_v2_amenity_programmes(v_p));
  PERFORM private.demo_v2_amenity_bills(v_p);
  PERFORM private.demo_v2_act_as_service();
END;
$$;

REVOKE ALL ON FUNCTION private.demo_v2_amenity_dow(date, integer) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.demo_v2_amenity_entry(jsonb) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.demo_v2_amenity_dep(jsonb) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.demo_v2_amenity_book(jsonb) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.demo_v2_amenity_item(jsonb) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.demo_v2_amenity_damage(jsonb) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.demo_v2_amenity_hire(jsonb) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.demo_v2_amenity_sess(jsonb) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.demo_v2_amenity_stmt(jsonb) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.demo_v2_amenity_pay(jsonb) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.demo_v2_amenity_disp(jsonb) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.demo_v2_amenity_setup(jsonb) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.demo_v2_amenity_work(jsonb) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.demo_v2_amenity_bookings(jsonb) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.demo_v2_amenity_slot(uuid, uuid, date, time) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.demo_v2_amenity_series(jsonb) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.demo_v2_amenity_more(jsonb) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.demo_v2_amenity_hires(jsonb) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.demo_v2_amenity_agree(jsonb) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.demo_v2_amenity_batch(jsonb) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.demo_v2_amenity_plan(jsonb) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.demo_v2_amenity_enrol(jsonb) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.demo_v2_amenity_attend(jsonb, uuid) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.demo_v2_amenity_hdep(jsonb) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.demo_v2_amenity_programmes(jsonb) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.demo_v2_amenity_bills(jsonb) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.demo_v2_amenity(jsonb, date) FROM PUBLIC, anon, authenticated, service_role;
