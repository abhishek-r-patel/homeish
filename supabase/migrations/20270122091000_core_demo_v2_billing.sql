-- Demo seed v2: billing group (charges, bills, payments, cheques, waivers, plans,
-- recovery, interest, metering and maintenance scenarios). Runs first; depends on
-- nothing outside the foundation. Simulates the last seven months day by day so
-- every derived row (allocations, ledger, coverage, late fees) matches app rules.

CREATE FUNCTION private.demo_v2_billing_ts(p_day date, p_time time)
RETURNS timestamptz
LANGUAGE sql
IMMUTABLE
SET search_path = ''
AS $$
  SELECT (p_day + p_time) AT TIME ZONE 'Asia/Kolkata'
$$;
REVOKE ALL ON FUNCTION private.demo_v2_billing_ts(date, time)
  FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION private.demo_v2_billing_h(p_text text)
RETURNS integer
LANGUAGE sql
IMMUTABLE
SET search_path = ''
AS $$
  SELECT ('x' || pg_catalog.substr(pg_catalog.md5(p_text), 1, 7))::bit(28)::integer
$$;
REVOKE ALL ON FUNCTION private.demo_v2_billing_h(text)
  FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION private.demo_v2_billing_next(p_key text)
RETURNS integer
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  v_n integer;
BEGIN
  INSERT INTO pg_temp.dvb_counter AS c (k, n) VALUES (p_key, 1)
  ON CONFLICT (k) DO UPDATE SET n = c.n + 1
  RETURNING c.n INTO v_n;
  RETURN v_n;
END;
$$;
REVOKE ALL ON FUNCTION private.demo_v2_billing_next(text)
  FROM PUBLIC, anon, authenticated, service_role;

-- One bill with its lines and ledger debit, as the generation RPCs write them.
CREATE FUNCTION private.demo_v2_billing_bill(
  p_soc uuid, p_unit uuid, p_kind text, p_title text, p_period date, p_due date,
  p_lines jsonb, p_related uuid, p_by uuid, p_at timestamptz
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
#variable_conflict use_variable
DECLARE
  v_id uuid;
  v_total bigint;
BEGIN
  SELECT sum((l ->> 'amount')::bigint) INTO v_total
  FROM pg_catalog.jsonb_array_elements(p_lines) AS l
  WHERE (l ->> 'amount')::bigint > 0;
  IF coalesce(v_total, 0) < 1 THEN
    RETURN NULL;
  END IF;
  INSERT INTO public.billing_bills (
    society_id, unit_id, kind, title, period_start, due_date, total_paise,
    related_bill_id, created_at, created_by
  ) VALUES (
    p_soc, p_unit, p_kind, p_title, p_period, p_due, v_total, p_related, p_at, p_by
  ) RETURNING id INTO v_id;
  INSERT INTO public.billing_bill_lines (
    society_id, bill_id, unit_id, period_start, charge_type_id, description,
    amount_paise, created_at, created_by
  )
  SELECT p_soc, v_id, p_unit, p_period, nullif(l ->> 'charge', '')::uuid, l ->> 'text',
    (l ->> 'amount')::bigint, p_at, p_by
  FROM pg_catalog.jsonb_array_elements(p_lines) WITH ORDINALITY AS x(l, o)
  WHERE (l ->> 'amount')::bigint > 0
  ORDER BY o;
  INSERT INTO public.billing_ledger_entries (
    society_id, unit_id, kind, direction, amount_paise, bill_id, created_at, created_by
  ) VALUES (
    p_soc, p_unit, 'bill', 'debit', v_total, v_id, p_at, p_by
  );
  RETURN v_id;
END;
$$;
REVOKE ALL ON FUNCTION private.demo_v2_billing_bill(uuid, uuid, text, text, date, date, jsonb, uuid, uuid, timestamptz)
  FROM PUBLIC, anon, authenticated, service_role;

-- Oldest-first allocation of a confirmed payment, matching billing_allocate_payment.
CREATE FUNCTION private.demo_v2_billing_allocate(
  p_soc uuid, p_unit uuid, p_payment uuid, p_amount bigint, p_at timestamptz
)
RETURNS bigint
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
#variable_conflict use_variable
DECLARE
  v_left bigint := p_amount;
  v_bill record;
  v_take bigint;
BEGIN
  FOR v_bill IN
    SELECT b.id, b.total_paise - b.paid_paise - b.waived_paise AS open_paise
    FROM public.billing_bills AS b
    WHERE b.society_id = p_soc AND b.unit_id = p_unit AND b.cancelled_at IS NULL
      AND b.paid_paise + b.waived_paise < b.total_paise
    ORDER BY b.due_date, b.period_start, b.created_at, b.id
  LOOP
    EXIT WHEN v_left <= 0;
    v_take := least(v_left, v_bill.open_paise);
    INSERT INTO public.billing_payment_allocations (
      society_id, payment_id, bill_id, unit_id, amount_paise, created_at
    ) VALUES (p_soc, p_payment, v_bill.id, p_unit, v_take, p_at);
    UPDATE public.billing_bills AS b SET paid_paise = b.paid_paise + v_take
    WHERE b.society_id = p_soc AND b.id = v_bill.id;
    v_left := v_left - v_take;
  END LOOP;
  RETURN v_left;
END;
$$;
REVOKE ALL ON FUNCTION private.demo_v2_billing_allocate(uuid, uuid, uuid, bigint, timestamptz)
  FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION private.demo_v2_billing_outstanding(p_soc uuid, p_unit uuid)
RETURNS bigint
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT coalesce(sum(b.total_paise - b.paid_paise - b.waived_paise), 0)::bigint
  FROM public.billing_bills AS b
  WHERE b.society_id = p_soc AND b.unit_id = p_unit AND b.cancelled_at IS NULL
$$;
REVOKE ALL ON FUNCTION private.demo_v2_billing_outstanding(uuid, uuid)
  FROM PUBLIC, anon, authenticated, service_role;

-- A payment through its whole review: resident submissions are confirmed the
-- next morning (left awaiting when that is after the cap), admin entries are
-- confirmed on entry. p_amount NULL pays everything outstanding.
CREATE FUNCTION private.demo_v2_billing_pay(
  p_soc uuid, p_unit uuid, p_amount bigint, p_mode text, p_source text,
  p_paid_on date, p_payer uuid, p_admin uuid, p_cap date,
  p_ref text DEFAULT NULL, p_reject text DEFAULT NULL, p_hold boolean DEFAULT false,
  p_confirm_on date DEFAULT NULL, p_event boolean DEFAULT true
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
#variable_conflict use_variable
DECLARE
  v_amt bigint;
  v_ref text;
  v_n integer;
  v_state text;
  v_sub timestamptz;
  v_dec date;
  v_dec_at timestamptz;
  v_receipt text;
  v_id uuid;
  v_payer uuid := CASE WHEN p_source = 'admin_recorded' THEN p_admin ELSE p_payer END;
BEGIN
  IF p_paid_on > p_cap THEN
    RETURN NULL;
  END IF;
  v_amt := coalesce(p_amount, private.demo_v2_billing_outstanding(p_soc, p_unit));
  IF v_amt IS NULL OR v_amt < 1 THEN
    RETURN NULL;
  END IF;
  v_n := private.demo_v2_billing_next('ref');
  v_ref := CASE
    WHEN p_mode = 'cash' THEN NULL
    WHEN p_ref IS NOT NULL THEN p_ref
    WHEN p_mode = 'upi' THEN '6' || pg_catalog.to_char(p_paid_on, 'YYMMDD')
      || pg_catalog.lpad(v_n::text, 5, '0')
    ELSE 'HDFCN' || pg_catalog.to_char(p_paid_on, 'YYMMDD') || pg_catalog.lpad(v_n::text, 6, '0')
  END;
  IF p_source = 'admin_recorded' THEN
    v_sub := private.demo_v2_billing_ts(p_paid_on, '11:00'::time + make_interval(mins => v_n % 300));
    v_dec := coalesce(p_confirm_on, p_paid_on);
  ELSE
    v_sub := private.demo_v2_billing_ts(p_paid_on, '19:00'::time + make_interval(mins => v_n % 200));
    v_dec := coalesce(p_confirm_on, p_paid_on + 1);
  END IF;
  v_dec_at := CASE WHEN v_dec = p_paid_on AND p_source = 'admin_recorded'
    THEN v_sub + interval '5 minutes'
    ELSE private.demo_v2_billing_ts(v_dec, '10:30'::time + make_interval(mins => v_n % 90)) END;
  v_state := CASE
    WHEN p_hold OR v_dec > p_cap THEN 'awaiting_confirmation'
    WHEN p_reject IS NOT NULL THEN 'rejected'
    ELSE 'confirmed'
  END;
  IF v_state = 'confirmed' THEN
    v_n := private.demo_v2_billing_next('receipt-' || p_soc::text || '-' || extract(year FROM v_dec)::text);
    v_receipt := 'R-' || extract(year FROM v_dec)::text || '-' || pg_catalog.lpad(v_n::text, 6, '0');
    INSERT INTO pg_temp.dvb_receipts AS r (society_id, year, last_no)
    VALUES (p_soc, extract(year FROM v_dec)::integer, v_n)
    ON CONFLICT (society_id, year) DO UPDATE SET last_no = greatest(r.last_no, excluded.last_no);
  END IF;
  INSERT INTO public.billing_payments (
    society_id, unit_id, amount_paise, mode, source, reference, paid_on, status,
    submitted_by, confirmed_by, confirmed_at, rejected_at, reject_reason, receipt_no,
    client_request_id, created_at, created_by
  ) VALUES (
    p_soc, p_unit, v_amt, p_mode, p_source, v_ref, p_paid_on, v_state,
    v_payer,
    CASE WHEN v_state = 'confirmed' THEN p_admin END,
    CASE WHEN v_state = 'confirmed' THEN v_dec_at END,
    CASE WHEN v_state = 'rejected' THEN v_dec_at END,
    CASE WHEN v_state = 'rejected' THEN p_reject END,
    v_receipt, pg_catalog.gen_random_uuid(), v_sub, v_payer
  ) RETURNING id INTO v_id;
  IF p_source = 'resident_submitted' THEN
    PERFORM private.demo_v2_audit(p_soc, v_payer, 'resident', 'billing.payment.submit',
      'billing_payment', v_id::text, v_sub,
      jsonb_build_object('status', 'awaiting_confirmation', 'amount_paise', v_amt));
  END IF;
  IF v_state = 'rejected' THEN
    PERFORM private.demo_v2_audit(p_soc, p_admin, 'admin', 'billing.payment.reject',
      'billing_payment', v_id::text, v_dec_at,
      jsonb_build_object('status', 'rejected', 'reason', p_reject),
      jsonb_build_object('status', 'awaiting_confirmation'));
  ELSIF v_state = 'confirmed' THEN
    IF p_event THEN
      INSERT INTO public.billing_payment_events (
        society_id, original_payment_id, mode, reference, amount_paise, occurred_on,
        created_at, created_by
      ) VALUES (p_soc, v_id, p_mode, v_ref, v_amt, p_paid_on, v_dec_at, p_admin);
    END IF;
    INSERT INTO public.billing_ledger_entries (
      society_id, unit_id, kind, direction, amount_paise, payment_id, created_at, created_by
    ) VALUES (
      p_soc, p_unit, 'payment', 'credit', v_amt, v_id, v_dec_at, p_admin
    );
    PERFORM private.demo_v2_billing_allocate(p_soc, p_unit, v_id, v_amt, v_dec_at);
    IF p_source = 'resident_submitted' THEN
      PERFORM private.demo_v2_audit(p_soc, p_admin, 'admin', 'billing.payment.confirm',
        'billing_payment', v_id::text, v_dec_at,
        jsonb_build_object('status', 'confirmed', 'receipt_no', v_receipt, 'amount_paise', v_amt));
    ELSE
      PERFORM private.demo_v2_audit(p_soc, p_admin, 'admin', 'billing.payment.record',
        'billing_payment', v_id::text, v_dec_at,
        jsonb_build_object('mode', p_mode, 'status', 'confirmed', 'amount_paise', v_amt));
    END IF;
  END IF;
  RETURN v_id;
END;
$$;
REVOKE ALL ON FUNCTION private.demo_v2_billing_pay(uuid, uuid, bigint, text, text, date, uuid, uuid, date, text, text, boolean, date, boolean)
  FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION private.demo_v2_billing_fine(
  p_soc uuid, p_unit uuid, p_admin uuid, p_day date, p_reason text, p_amount bigint
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
#variable_conflict use_variable
DECLARE
  v_at timestamptz := private.demo_v2_billing_ts(p_day, '16:20');
  v_id uuid;
BEGIN
  v_id := private.demo_v2_billing_bill(p_soc, p_unit, 'fine', p_reason,
    date_trunc('month', p_day)::date, p_day,
    jsonb_build_array(jsonb_build_object('text', p_reason, 'amount', p_amount)),
    NULL, p_admin, v_at);
  PERFORM private.demo_v2_audit(p_soc, p_admin, 'admin', 'billing.fine.add', 'billing_bill',
    v_id::text, v_at,
    jsonb_build_object('unit_id', p_unit, 'amount_paise', p_amount, 'fine_date', p_day),
    NULL, p_reason);
  RETURN v_id;
END;
$$;
REVOKE ALL ON FUNCTION private.demo_v2_billing_fine(uuid, uuid, uuid, date, text, bigint)
  FROM PUBLIC, anon, authenticated, service_role;

-- A waiver or cancel request and, when decided, its effect on the bill.
CREATE FUNCTION private.demo_v2_billing_waiver(
  p_soc uuid, p_bill uuid, p_kind text, p_reason text, p_admin uuid, p_day date,
  p_state text, p_decider uuid, p_decide_day date, p_decision text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
#variable_conflict use_variable
DECLARE
  v_bill public.billing_bills;
  v_open bigint;
  v_at timestamptz := private.demo_v2_billing_ts(p_day, '12:10');
  v_dec_at timestamptz := private.demo_v2_billing_ts(p_decide_day, '18:40');
  v_id uuid;
BEGIN
  SELECT * INTO v_bill FROM public.billing_bills AS b WHERE b.society_id = p_soc AND b.id = p_bill;
  v_open := v_bill.total_paise - v_bill.paid_paise - v_bill.waived_paise;
  IF v_open < 1 THEN
    RETURN NULL;
  END IF;
  INSERT INTO public.billing_waiver_requests (
    society_id, bill_id, kind, amount_paise, reason, outstanding_paise, paid_paise,
    waived_paise, state, proposer_id, decided_by, decided_at, decision_reason, applied_at,
    client_request_id, created_at
  ) VALUES (
    p_soc, p_bill, p_kind, v_open, p_reason, v_open, v_bill.paid_paise, v_bill.waived_paise,
    p_state, p_admin,
    CASE WHEN p_state <> 'pending' THEN p_decider END,
    CASE WHEN p_state <> 'pending' THEN v_dec_at END,
    CASE WHEN p_state IN ('rejected', 'withdrawn') THEN p_decision END,
    CASE WHEN p_state = 'approved' THEN v_dec_at END,
    pg_catalog.gen_random_uuid(), v_at
  ) RETURNING id INTO v_id;
  PERFORM private.demo_v2_audit(p_soc, p_admin, 'admin', 'billing.waiver.request',
    'billing_waiver_request', v_id::text, v_at,
    jsonb_build_object('bill_id', p_bill, 'kind', p_kind, 'amount_paise', v_open), NULL, p_reason);
  IF p_state = 'approved' THEN
    UPDATE public.billing_bills AS b SET
      waived_paise = b.waived_paise + v_open,
      cancelled_at = CASE WHEN p_kind = 'cancel' THEN v_dec_at END,
      cancelled_by = CASE WHEN p_kind = 'cancel' THEN p_decider END,
      cancel_reason = CASE WHEN p_kind = 'cancel' THEN p_reason END
    WHERE b.society_id = p_soc AND b.id = p_bill;
    INSERT INTO public.billing_ledger_entries (
      society_id, unit_id, kind, direction, amount_paise, bill_id, reason, created_at, created_by
    ) VALUES (
      p_soc, v_bill.unit_id, 'waiver', 'credit', v_open, p_bill,
      p_reason, v_dec_at, p_decider
    );
    PERFORM private.demo_v2_audit(p_soc, p_decider, 'committee',
      CASE WHEN p_kind = 'cancel' THEN 'billing.bill.cancel.approve' ELSE 'billing.bill.waive.approve' END,
      'billing_bill', p_bill::text, v_dec_at,
      jsonb_build_object('waiver_request_id', v_id, 'amount_paise', v_open), NULL, p_reason);
  END IF;
  RETURN v_id;
END;
$$;
REVOKE ALL ON FUNCTION private.demo_v2_billing_waiver(uuid, uuid, text, text, uuid, date, text, uuid, date, text)
  FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION private.demo_v2_billing_cq_event(
  p_soc uuid, p_cheque uuid, p_type text, p_on date, p_actor uuid, p_x jsonb DEFAULT '{}'::jsonb
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
#variable_conflict use_variable
DECLARE
  v_id uuid;
BEGIN
  INSERT INTO public.billing_cheque_events (
    society_id, cheque_id, event_type, event_on, attempt_no, previous_attempt_id, bank_reason,
    bank_reason_code, bank_reference, responsibility, note, evidence_reference, actor_id,
    created_at, client_request_id
  ) VALUES (
    p_soc, p_cheque, p_type, p_on, (p_x ->> 'attempt_no')::integer, NULL, p_x ->> 'bank_reason',
    p_x ->> 'bank_reason_code', p_x ->> 'bank_reference', p_x ->> 'responsibility',
    p_x ->> 'note', p_x ->> 'evidence',
    p_actor, private.demo_v2_billing_ts(coalesce((p_x ->> 'at')::date, p_on), '13:15'),
    pg_catalog.gen_random_uuid()
  ) RETURNING id INTO v_id;
  RETURN v_id;
END;
$$;
REVOKE ALL ON FUNCTION private.demo_v2_billing_cq_event(uuid, uuid, text, date, uuid, jsonb)
  FROM PUBLIC, anon, authenticated, service_role;

-- Monthly generation job: society charges for every occupied flat plus the
-- utility bills from pending water charges (metering_billing_post rules).
CREATE FUNCTION private.demo_v2_billing_generate(
  p_soc uuid, p_adm uuid, p_period date, p_k integer, p_meter boolean
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
#variable_conflict use_variable
DECLARE
  v_at timestamptz := private.demo_v2_billing_ts(p_period, '06:00');
  v_title text := 'Society charges - ' || pg_catalog.to_char(p_period, 'Mon YYYY');
  v_u record;
  v_c record;
  v_rate record;
  v_lines jsonb;
  v_parts jsonb;
  v_bill uuid;
  v_amt bigint;
  v_line bigint;
  v_bills integer := 0;
  v_line_count integer := 0;
  v_total bigint := 0;
  v_ubills integer := 0;
  v_ucharges integer := 0;
  v_unone integer := 0;
  v_upaise bigint := 0;
  v_job uuid;
  v_summary jsonb;
BEGIN
  FOR v_u IN
    SELECT u.* FROM pg_temp.dvb_u AS u WHERE u.occ <> 'vacant' ORDER BY u.num
  LOOP
    SELECT jsonb_agg(jsonb_build_object(
      'charge', c.id, 'text', c.name,
      'amount', CASE c.method
        WHEN 'fixed' THEN c.amount
        WHEN 'per_sqft' THEN round(c.amount * v_u.area / 100.0) * 100
        ELSE round(b.amount * c.bps / 10000.0 / 100) * 100 END) ORDER BY c.ord)
    INTO v_lines
    FROM pg_temp.dvb_ct AS c
    LEFT JOIN pg_temp.dvb_ct AS b ON b.code = c.base
    WHERE c.method <> 'custom'
      AND (c.min_k IS NULL OR p_k >= c.min_k)
      AND (c.elig = 'all' OR (c.elig = 'tenant' AND v_u.occ = 'tenant'
        AND p_period >= v_u.started));
    v_bill := private.demo_v2_billing_bill(p_soc, v_u.id, 'regular', v_title, p_period,
      p_period + 9, v_lines, NULL, p_adm, v_at);
    v_bills := v_bills + 1;
    v_line_count := v_line_count + jsonb_array_length(v_lines);
    SELECT v_total + b.total_paise INTO v_total FROM public.billing_bills AS b WHERE b.id = v_bill;
  END LOOP;

  IF p_meter THEN
    SELECT r.id, r.rate_paise INTO v_rate
    FROM public.metering_rates AS r
    WHERE r.society_id = p_soc AND r.meter_type = 'water' AND r.created_at <= v_at
    ORDER BY r.created_at DESC LIMIT 1;
    FOR v_u IN
      SELECT DISTINCT ch.unit_id FROM public.metering_charges AS ch
      WHERE ch.society_id = p_soc AND ch.status = 'pending' AND ch.reading_date < p_period
      ORDER BY ch.unit_id
    LOOP
      v_lines := '[]'::jsonb;
      v_parts := '[]'::jsonb;
      FOR v_c IN
        SELECT ch.id, ch.consumption, ch.reading_date, m.label
        FROM public.metering_charges AS ch
        JOIN public.metering_meters AS m ON m.id = ch.meter_id
        WHERE ch.society_id = p_soc AND ch.unit_id = v_u.unit_id AND ch.status = 'pending'
          AND ch.reading_date < p_period
        ORDER BY ch.reading_date, ch.id
      LOOP
        v_amt := round(v_c.consumption * v_rate.rate_paise)::bigint;
        v_line := (round(v_amt / 100.0) * 100)::bigint;
        IF v_line = 0 THEN
          UPDATE public.metering_charges AS ch SET status = 'no_charge', rate_id = v_rate.id,
            rate_paise = v_rate.rate_paise, amount_paise = v_amt, billed_paise = 0,
            billed_at = v_at, billed_by = p_adm
          WHERE ch.id = v_c.id;
          v_unone := v_unone + 1;
        ELSE
          v_lines := v_lines || jsonb_build_object('text', pg_catalog.format(
            'Water meter %s: %s kL at Rs %s/kL to %s', v_c.label, trim_scale(v_c.consumption),
            pg_catalog.to_char(v_rate.rate_paise / 100.0, 'FM99999990.00'),
            pg_catalog.to_char(v_c.reading_date, 'DD Mon YYYY')), 'amount', v_line);
          v_parts := v_parts || jsonb_build_object('id', v_c.id, 'amt', v_amt, 'line', v_line);
        END IF;
      END LOOP;
      IF jsonb_array_length(v_parts) > 0 THEN
        v_bill := private.demo_v2_billing_bill(p_soc, v_u.unit_id, 'regular',
          'Utility charges - ' || pg_catalog.to_char(p_period, 'Mon YYYY'), p_period,
          p_period + 9, v_lines, NULL, p_adm, v_at + interval '4 minutes');
        UPDATE public.metering_charges AS ch SET status = 'billed', rate_id = v_rate.id,
          rate_paise = v_rate.rate_paise, amount_paise = x.amt, billed_paise = x.line,
          bill_id = v_bill, billed_at = v_at + interval '4 minutes', billed_by = p_adm
        FROM jsonb_to_recordset(v_parts) AS x(id uuid, amt bigint, line bigint)
        WHERE ch.id = x.id;
        v_ubills := v_ubills + 1;
        v_ucharges := v_ucharges + jsonb_array_length(v_parts);
        SELECT v_upaise + sum(x.line) INTO v_upaise
        FROM jsonb_to_recordset(v_parts) AS x(id uuid, amt bigint, line bigint);
      END IF;
    END LOOP;
  END IF;

  v_summary := jsonb_build_object(
    'period_start', p_period, 'generated_bill_count', v_bills,
    'generated_line_count', v_line_count, 'already_generated_count', 0,
    'total_paise', v_total::text,
    'utility', jsonb_build_object('bills', v_ubills, 'charges', v_ucharges, 'has_more', false));
  INSERT INTO public.jobs (
    society_id, created_at, created_by, updated_at, updated_by, type, status, progress,
    summary, finished_at
  ) VALUES (
    p_soc, v_at, p_adm, v_at + interval '6 minutes', p_adm, 'bill_generation', 'succeeded',
    100, v_summary, v_at + interval '6 minutes'
  ) RETURNING id INTO v_job;
  PERFORM private.demo_v2_audit(p_soc, p_adm, 'admin', 'billing.bills.generate', 'billing_job',
    v_job::text, v_at, v_summary);
  IF p_meter THEN
    PERFORM private.demo_v2_audit(p_soc, p_adm, 'admin', 'metering.billing.generate', 'module',
      NULL, v_at + interval '4 minutes',
      jsonb_build_object('billing_enabled', true, 'bills_created', v_ubills,
        'charges_billed', v_ucharges, 'charges_no_charge', v_unone, 'charges_without_rate', 0,
        'billed_paise', v_upaise, 'has_more', false, 'period_start', p_period,
        'billing_job_id', v_job));
  END IF;
END;
$$;
REVOKE ALL ON FUNCTION private.demo_v2_billing_generate(uuid, uuid, date, integer, boolean)
  FROM PUBLIC, anon, authenticated, service_role;

-- Mirrors billing_late_fees_run for one run day (flat fee in paise).
CREATE FUNCTION private.demo_v2_billing_late_fees(p_soc uuid, p_day date, p_fee bigint)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
#variable_conflict use_variable
DECLARE
  v_period date := date_trunc('month', p_day)::date;
  v_at timestamptz := private.demo_v2_billing_ts(p_day, '02:00');
  v_b record;
  v_id uuid;
  v_count integer := 0;
  v_sum bigint := 0;
BEGIN
  FOR v_b IN
    SELECT b.id, b.unit_id, b.title, b.total_paise - b.paid_paise - b.waived_paise AS open_paise
    FROM public.billing_bills AS b
    WHERE b.society_id = p_soc AND b.kind IN ('regular', 'fine') AND b.cancelled_at IS NULL
      AND b.paid_paise + b.waived_paise < b.total_paise
      AND b.due_date + 5 < p_day
      AND NOT EXISTS (
        SELECT 1 FROM public.billing_bills AS e
        WHERE e.society_id = b.society_id AND e.related_bill_id = b.id AND e.kind = 'late_fee'
          AND e.period_start = v_period)
    ORDER BY b.unit_id, b.due_date, b.id
  LOOP
    CONTINUE WHEN v_b.open_paise
      - private.billing_bill_cheque_protected(p_soc, v_b.id, p_day) <= 0;
    v_id := private.demo_v2_billing_bill(p_soc, v_b.unit_id, 'late_fee',
      btrim(left('Late fee - ' || v_b.title, 160)), v_period, p_day,
      jsonb_build_array(jsonb_build_object('text', btrim(left('Late fee - ' || v_b.title, 160)),
        'amount', p_fee)), v_b.id, NULL, v_at);
    v_count := v_count + 1;
    v_sum := v_sum + p_fee;
  END LOOP;
  IF v_count > 0 THEN
    PERFORM private.demo_v2_audit(p_soc, NULL, 'system', 'billing.late_fees.apply',
      'billing_late_fee_run', p_day::text, v_at,
      jsonb_build_object('period_start', v_period, 'charged_count', v_count,
        'total_paise', v_sum::text));
  END IF;
END;
$$;
REVOKE ALL ON FUNCTION private.demo_v2_billing_late_fees(uuid, date, bigint)
  FROM PUBLIC, anon, authenticated, service_role;

-- Mirrors billing_interest_run: run on the 1st for the previous month.
CREATE FUNCTION private.demo_v2_billing_interest(p_soc uuid, p_day date)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
#variable_conflict use_variable
DECLARE
  v_period date := (date_trunc('month', p_day) - interval '1 month')::date;
  v_end date := (date_trunc('month', p_day) - interval '1 day')::date;
  v_at timestamptz := private.demo_v2_billing_ts(p_day, '02:30');
  v_u record;
  v_count integer := 0;
  v_sum bigint := 0;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.billing_interest_rates AS r
    WHERE r.society_id = p_soc AND r.effective_on <= p_day AND r.mode IN ('interest', 'both')
  ) THEN
    RETURN;
  END IF;
  FOR v_u IN
    WITH eligible_days AS (
      SELECT b.unit_id, b.total_paise - b.paid_paise - b.waived_paise AS principal_paise,
        d.day::date AS day
      FROM public.billing_bills AS b
      CROSS JOIN LATERAL generate_series(greatest(v_period, b.due_date + 6)::date, v_end,
        interval '1 day') AS d(day)
      WHERE b.society_id = p_soc AND b.kind = 'regular' AND b.cancelled_at IS NULL
        AND b.paid_paise + b.waived_paise < b.total_paise
        AND b.due_date >= (
          SELECT min(r.effective_on) FROM public.billing_interest_rates AS r
          WHERE r.society_id = p_soc AND r.mode IN ('interest', 'both'))
        AND b.due_date + 5 < v_end
    ), calculated AS (
      SELECT e.unit_id, e.principal_paise::numeric * rate.rate_basis_points::numeric
        / 10000 / 365 AS daily
      FROM eligible_days AS e
      JOIN LATERAL (
        SELECT r.mode, r.rate_basis_points FROM public.billing_interest_rates AS r
        WHERE r.society_id = p_soc AND r.effective_on <= e.day
        ORDER BY r.effective_on DESC, r.created_at DESC LIMIT 1
      ) AS rate ON rate.mode IN ('interest', 'both') AND rate.rate_basis_points IS NOT NULL
    )
    SELECT c.unit_id, round(sum(c.daily))::bigint AS amount_paise
    FROM calculated AS c GROUP BY c.unit_id
    HAVING round(sum(c.daily))::bigint > 0
    ORDER BY c.unit_id
  LOOP
    PERFORM private.demo_v2_billing_bill(p_soc, v_u.unit_id, 'interest',
      'Interest - ' || pg_catalog.to_char(v_period, 'Mon YYYY'), v_period, p_day,
      jsonb_build_array(jsonb_build_object('text', 'Simple interest at the recorded yearly rates',
        'amount', v_u.amount_paise)), NULL, NULL, v_at);
    v_count := v_count + 1;
    v_sum := v_sum + v_u.amount_paise;
  END LOOP;
  IF v_count > 0 THEN
    PERFORM private.demo_v2_audit(p_soc, NULL, 'system', 'billing.interest.apply',
      'billing_interest_run', v_period::text, v_at,
      jsonb_build_object('charged_count', v_count, 'total_paise', v_sum::text));
  END IF;
END;
$$;
REVOKE ALL ON FUNCTION private.demo_v2_billing_interest(uuid, date)
  FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION private.demo_v2_billing_role(p_role text)
RETURNS uuid
LANGUAGE plpgsql
STABLE
SET search_path = ''
AS $$
BEGIN
  RETURN (SELECT u.id FROM pg_temp.dvb_u AS u WHERE u.role = p_role ORDER BY u.num LIMIT 1);
END;
$$;
REVOKE ALL ON FUNCTION private.demo_v2_billing_role(text)
  FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION private.demo_v2_billing_payer(p_unit uuid)
RETURNS uuid
LANGUAGE plpgsql
STABLE
SET search_path = ''
AS $$
BEGIN
  RETURN (SELECT u.payer FROM pg_temp.dvb_u AS u WHERE u.id = p_unit);
END;
$$;
REVOKE ALL ON FUNCTION private.demo_v2_billing_payer(uuid)
  FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION private.demo_v2_billing_kv(p_key text)
RETURNS uuid
LANGUAGE plpgsql
STABLE
SET search_path = ''
AS $$
BEGIN
  RETURN (SELECT kv.v FROM pg_temp.dvb_kv AS kv WHERE kv.k = p_key);
END;
$$;
REVOKE ALL ON FUNCTION private.demo_v2_billing_kv(text)
  FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION private.demo_v2_billing_put(p_key text, p_value uuid)
RETURNS uuid
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  INSERT INTO pg_temp.dvb_kv (k, v) VALUES (p_key, p_value)
  ON CONFLICT (k) DO UPDATE SET v = excluded.v;
  RETURN p_value;
END;
$$;
REVOKE ALL ON FUNCTION private.demo_v2_billing_put(text, uuid)
  FROM PUBLIC, anon, authenticated, service_role;

-- Day in the month on which a household normally pays bill month k (NULL = skip).
-- Special households are paid by the scripted events in demo_v2_billing_events.
CREATE FUNCTION private.demo_v2_billing_pay_day(p_role text, p_h integer, p_k integer, p_period date)
RETURNS date
LANGUAGE sql
IMMUTABLE
SET search_path = ''
AS $$
  SELECT CASE
    WHEN p_role = 'D1' AND p_k <= 3 THEN NULL
    WHEN p_role IN ('D2', 'PL') AND p_k <= 4 THEN NULL
    WHEN p_role = 'CB' AND p_k = 1 THEN NULL
    WHEN p_role = 'CC' AND p_k = 2 THEN NULL
    WHEN p_role IN ('CU', 'CS') AND p_k <= 1 THEN NULL
    WHEN p_role IN ('L1', 'L2', 'CR') AND p_k = 0 THEN NULL
    WHEN p_role = 'Q' AND p_k = 1 THEN NULL
    WHEN p_role = 'CN' AND p_k = 1 THEN p_period + 20
    WHEN p_role = 'CW' AND p_k = 1 THEN p_period + 3
    WHEN p_role = 'W' AND p_k = 1 THEN p_period + 1
    WHEN p_role = 'OWNER' AND p_k IN (2, 0) THEN NULL
    WHEN p_role = 'TENANT' AND p_k <= 1 THEN NULL
    WHEN p_role = 'LATE' THEN p_period + 18 + p_h % 9
    WHEN p_role = 'VLATE' THEN CASE WHEN p_k < 6 THEN p_period + 3 END
    ELSE p_period + 1 + p_h % 8
  END
$$;
REVOKE ALL ON FUNCTION private.demo_v2_billing_pay_day(text, integer, integer, date)
  FROM PUBLIC, anon, authenticated, service_role;

-- Charge heads, settings, payment details, fee rules and household roles.
CREATE FUNCTION private.demo_v2_billing_setup(p_ctx jsonb, p_reset_day date)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
#variable_conflict use_variable
DECLARE
  v_s uuid := (p_ctx ->> 'societyId')::uuid;
  v_gm boolean := p_ctx ->> 'slug' = 'green-meadows';
  v_adm uuid := (p_ctx -> 'admin' ->> 'userId')::uuid;
  v_p0 date := date_trunc('month', p_reset_day)::date;
  v_p6 date := (date_trunc('month', p_reset_day) - interval '6 months')::date;
  v_setup date;
  v_at timestamptz;
  v_settings jsonb;
  v_fee bigint;
  v_ct record;
  v_id uuid;
  v_roles text[];
  v_occ record;
BEGIN
  v_setup := v_p6 - 12;
  v_at := private.demo_v2_billing_ts(v_setup, '11:15');
  v_fee := CASE WHEN v_gm THEN 10000 ELSE 5000 END;

  INSERT INTO pg_temp.dvb_ct (code, name, method, amount, bps, base, elig, min_k, ord)
  SELECT x.* FROM (VALUES
    ('maint', CASE WHEN v_gm THEN 'Maintenance' ELSE 'मासिक रखरखाव' END, 'fixed',
      CASE WHEN v_gm THEN 350000 ELSE 250000 END::bigint, NULL::integer, NULL::text, 'all', NULL::integer, 1),
    ('sink', CASE WHEN v_gm THEN 'Sinking fund' ELSE 'सिंकिंग फंड' END, 'per_sqft',
      CASE WHEN v_gm THEN 100 ELSE 50 END::bigint, NULL, NULL, 'all', NULL, 2),
    ('repair', CASE WHEN v_gm THEN 'Repair fund' ELSE 'मरम्मत निधि' END, 'percent_of_charge',
      NULL::bigint, 1000, 'maint', 'all', NULL, 3),
    ('nonocc', CASE WHEN v_gm THEN 'Non-occupancy charges' ELSE 'गैर-निवास शुल्क' END, 'fixed',
      CASE WHEN v_gm THEN 35000 ELSE 25000 END::bigint, NULL, NULL, 'tenant', NULL, 4),
    ('club', CASE WHEN v_gm THEN 'Clubhouse fee' ELSE 'सामुदायिक हॉल शुल्क' END, 'fixed',
      CASE WHEN v_gm THEN 50000 ELSE 30000 END::bigint, NULL, NULL, 'all', 5, 5),
    ('water', CASE WHEN v_gm THEN 'Water charges' ELSE 'पानी शुल्क' END, 'custom',
      NULL::bigint, NULL, NULL, 'all', NULL, 6)
  ) AS x(code, name, method, amount, bps, base, elig, min_k, ord);

  FOR v_ct IN SELECT c.* FROM pg_temp.dvb_ct AS c ORDER BY c.ord LOOP
    INSERT INTO public.billing_charge_types (
      society_id, name, method, amount_paise, active, created_at, created_by, updated_at,
      updated_by, base_charge_type_id, percent_basis_points, eligibility
    ) VALUES (
      v_s, v_ct.name, v_ct.method,
      CASE WHEN v_ct.code = 'sink' AND v_gm THEN 90 ELSE v_ct.amount END,
      true, v_at + make_interval(mins => v_ct.ord * 3), v_adm,
      v_at + make_interval(mins => v_ct.ord * 3), v_adm,
      (SELECT b.id FROM pg_temp.dvb_ct AS b WHERE b.code = v_ct.base), v_ct.bps, v_ct.elig
    ) RETURNING id INTO v_id;
    UPDATE pg_temp.dvb_ct AS c SET id = v_id WHERE c.code = v_ct.code;
    PERFORM private.demo_v2_audit(v_s, v_adm, 'admin', 'billing.charges.create',
      'billing_charge_type', v_id::text, v_at + make_interval(mins => v_ct.ord * 3),
      jsonb_build_object('name', v_ct.name, 'method', v_ct.method,
        'amount_paise', CASE WHEN v_ct.code = 'sink' AND v_gm THEN 90 ELSE v_ct.amount END,
        'active', true, 'eligibility', v_ct.elig,
        'base_charge_type_id', (SELECT b.id FROM pg_temp.dvb_ct AS b WHERE b.code = v_ct.base),
        'percent_basis_points', v_ct.bps));
  END LOOP;

  IF v_gm THEN
    -- The committee raised the sinking-fund rate before the first bill run.
    UPDATE public.billing_charge_types AS c SET amount_paise = 100
    WHERE c.id = (SELECT x.id FROM pg_temp.dvb_ct AS x WHERE x.code = 'sink');
    PERFORM private.demo_v2_audit(v_s, v_adm, 'admin', 'billing.charges.update',
      'billing_charge_type', (SELECT x.id FROM pg_temp.dvb_ct AS x WHERE x.code = 'sink')::text,
      private.demo_v2_billing_ts(v_p6 - 3, '17:40'),
      jsonb_build_object('name', 'Sinking fund', 'method', 'per_sqft', 'amount_paise', 100,
        'active', true),
      jsonb_build_object('name', 'Sinking fund', 'method', 'per_sqft', 'amount_paise', 90,
        'active', true));
  END IF;

  v_settings := jsonb_build_object(
    'due_day_of_month', 10, 'rounding', 'rupee', 'grace_days', 5,
    'late_fee', jsonb_build_object('type', 'flat', 'value', v_fee),
    'reminders', jsonb_build_object('before_due_days', 3, 'on_due', true, 'overdue_every_days', 7),
    'pending_confirmation_alert_days', 3, 'correction_committee_alert', true,
    'waiver_committee_approval', true, 'bill_email_on_publish', false);
  PERFORM private.demo_v2_act_as_service();
  UPDATE public.module_configs AS c SET settings = c.settings || v_settings
  WHERE c.society_id = v_s AND c.module_key = 'billing';
  PERFORM private.demo_v2_act_as(v_adm);
  PERFORM private.demo_v2_audit(v_s, v_adm, 'admin', 'billing.settings.update', 'module_config',
    v_s::text, v_at + interval '25 minutes', jsonb_build_object('settings', v_settings),
    jsonb_build_object('settings', '{}'::jsonb));

  INSERT INTO public.billing_payment_details (society_id, upi_id, payee_name, qr_path, updated_at, updated_by)
  VALUES (v_s, CASE WHEN v_gm THEN 'greenmeadows@okhdfcbank' ELSE 'gulmohar.chs@okicici' END,
    CASE WHEN v_gm THEN 'Green Meadows Co-operative Housing Society'
      ELSE 'गुलमोहर सहकारी गृह निर्माण संस्था' END,
    NULL, v_at + interval '30 minutes', v_adm);
  PERFORM private.demo_v2_audit(v_s, v_adm, 'admin', 'billing.paymentDetails.update',
    'billing_payment_details', v_s::text, v_at + interval '30 minutes',
    jsonb_build_object('upi_id', CASE WHEN v_gm THEN 'greenmeadows@okhdfcbank' ELSE 'gulmohar.chs@okicici' END,
      'has_qr', false));

  INSERT INTO public.billing_interest_rates (
    society_id, mode, rate_basis_points, effective_on, client_request_id, created_at, created_by,
    society_decision_reference
  ) VALUES (
    v_s, 'late_fee', NULL, v_setup, pg_catalog.gen_random_uuid(), v_at + interval '35 minutes', v_adm,
    CASE WHEN v_gm THEN 'Managing committee resolution MC-' || extract(year FROM v_setup) || '-14'
      ELSE 'प्रबंध समिति प्रस्ताव ' || extract(year FROM v_setup) || '/09' END
  ) RETURNING id INTO v_id;
  PERFORM private.demo_v2_audit(v_s, v_adm, 'admin', 'billing.interest.rate.save',
    'billing_interest_rate', v_id::text, v_at + interval '35 minutes',
    jsonb_build_object('mode', 'late_fee', 'rate_basis_points', NULL, 'effective_on', v_setup));
  INSERT INTO public.billing_fee_rule_history (
    society_id, effective_on, grace_days, mode, late_fee, interest_rate_basis_points,
    society_decision_reference, created_at, created_by
  ) VALUES (
    v_s, v_setup, 5, 'late_fee', jsonb_build_object('type', 'flat', 'value', v_fee), NULL,
    NULL, v_at + interval '35 minutes', v_adm
  );

  -- Tenants not confirmed through Tenancy need a billing move-in date.
  FOR v_occ IN
    SELECT o.id, (u ->> 'startedOn')::date AS started
    FROM jsonb_array_elements(p_ctx -> 'units') AS u
    JOIN public.unit_occupants AS o
      ON o.society_id = v_s AND o.id = (u -> 'primary' ->> 'occupantId')::uuid
    WHERE u ->> 'occupancy' = 'tenant' AND o.relationship = 'tenant'
      AND o.billing_confirmed_move_in_on IS NULL
      AND NOT EXISTS (
        SELECT 1 FROM public.tenancy_moves AS m
        WHERE m.society_id = v_s AND m.occupancy_id = o.id AND m.kind = 'move_in'
          AND m.status = 'completed')
    ORDER BY u ->> 'number'
  LOOP
    UPDATE public.unit_occupants AS o SET billing_confirmed_move_in_on = v_occ.started
    WHERE o.id = v_occ.id;
    PERFORM private.demo_v2_audit(v_s, v_adm, 'admin', 'billing.occupancy.confirmMoveIn',
      'unit_occupant', v_occ.id::text,
      private.demo_v2_billing_ts(greatest(v_occ.started, v_setup), '12:30'),
      jsonb_build_object('moveInOn', v_occ.started));
  END LOOP;

  INSERT INTO pg_temp.dvb_u (id, num, area, occ, started, payer, h, role)
  SELECT (u ->> 'id')::uuid, u ->> 'number', (u ->> 'area')::integer, u ->> 'occupancy',
    (u ->> 'startedOn')::date, (u -> 'primary' ->> 'userId')::uuid,
    private.demo_v2_billing_h(v_s::text || (u ->> 'number')), NULL
  FROM jsonb_array_elements(p_ctx -> 'units') AS u;
  UPDATE pg_temp.dvb_u AS u SET role = 'OWNER'
  WHERE u.id = (p_ctx -> 'residentOwner' ->> 'unitId')::uuid;
  UPDATE pg_temp.dvb_u AS u SET role = 'TENANT'
  WHERE u.id = (p_ctx -> 'tenant' ->> 'unitId')::uuid;
  UPDATE pg_temp.dvb_u AS u SET role = 'COMM'
  WHERE u.role IS NULL AND u.id IN (
    SELECT (c ->> 'unitId')::uuid FROM jsonb_array_elements(p_ctx -> 'committee') AS c);
  v_roles := CASE WHEN v_gm THEN ARRAY['D1', 'D2', 'PL', 'CB', 'CC', 'CU', 'CS', 'L1', 'L2', 'CR',
      'CW', 'CN', 'W', 'Q', 'F1', 'F2', 'F3', 'LATE', 'LATE', 'LATE', 'LATE', 'LATE', 'LATE',
      'LATE', 'LATE', 'LATE', 'LATE', 'VLATE', 'VLATE', 'VLATE']
    ELSE ARRAY['D1', 'CC', 'L1', 'F2', 'F3', 'LATE', 'LATE', 'LATE', 'LATE', 'VLATE'] END;
  UPDATE pg_temp.dvb_u AS u SET role = v_roles[x.rn]
  FROM (
    SELECT c.id, row_number() OVER (ORDER BY pg_catalog.md5(c.num)) AS rn
    FROM pg_temp.dvb_u AS c
    WHERE c.role IS NULL AND c.occ <> 'vacant' AND c.started <= v_p6
  ) AS x
  WHERE u.id = x.id AND x.rn <= cardinality(v_roles);
END;
$$;
REVOKE ALL ON FUNCTION private.demo_v2_billing_setup(jsonb, date)
  FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION private.demo_v2_billing_cheque(
  p_soc uuid, p_unit uuid, p_amount bigint, p_number text, p_day date, p_by uuid
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
#variable_conflict use_variable
DECLARE
  v_id uuid;
BEGIN
  INSERT INTO public.billing_cheques (
    society_id, unit_id, amount_paise, cheque_number, cheque_date, state, reported_by,
    created_at, updated_by, client_request_id
  ) VALUES (
    p_soc, p_unit, p_amount, p_number, p_day, 'reported', p_by,
    private.demo_v2_billing_ts(p_day, '09:20'), p_by, pg_catalog.gen_random_uuid()
  ) RETURNING id INTO v_id;
  PERFORM private.demo_v2_billing_cq_event(p_soc, v_id, 'reported', p_day, p_by);
  RETURN v_id;
END;
$$;
REVOKE ALL ON FUNCTION private.demo_v2_billing_cheque(uuid, uuid, bigint, text, date, uuid)
  FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION private.demo_v2_billing_cheque_move(
  p_soc uuid, p_cheque uuid, p_state text, p_day date, p_actor uuid,
  p_event text, p_x jsonb DEFAULT '{}'::jsonb
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
#variable_conflict use_variable
BEGIN
  UPDATE public.billing_cheques AS c SET
    state = p_state,
    handover_on = CASE WHEN p_state = 'received' AND c.handover_on IS NULL THEN p_day
      WHEN p_state IN ('withdrawn', 'not_received') THEN NULL ELSE c.handover_on END,
    outcome_reason = CASE WHEN p_state IN ('withdrawn', 'not_received', 'ended')
      THEN p_x ->> 'outcome' END,
    outcome_evidence = coalesce(p_x ->> 'evidence', c.outcome_evidence),
    payment_id = CASE WHEN p_state = 'cleared' THEN (p_x ->> 'payment_id')::uuid END,
    version = c.version + 1
  WHERE c.society_id = p_soc AND c.id = p_cheque;
  IF p_state IN ('ended', 'cleared') THEN
    UPDATE public.billing_cheque_coverage AS v
    SET ended_at = private.demo_v2_billing_ts(p_day, '13:15')
    WHERE v.society_id = p_soc AND v.cheque_id = p_cheque AND v.ended_at IS NULL;
  END IF;
  PERFORM private.demo_v2_billing_cq_event(p_soc, p_cheque, p_event, p_day, p_actor, p_x);
END;
$$;
REVOKE ALL ON FUNCTION private.demo_v2_billing_cheque_move(uuid, uuid, text, date, uuid, text, jsonb)
  FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION private.demo_v2_billing_recovery(
  p_soc uuid, p_unit uuid, p_adm uuid, p_day date, p_type text, p_outcome text,
  p_next date, p_close date
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
#variable_conflict use_variable
DECLARE
  v_id uuid;
  v_at timestamptz := private.demo_v2_billing_ts(p_day, '17:30');
  v_after jsonb;
BEGIN
  v_after := jsonb_build_object('action_date', p_day, 'action_type', p_type,
    'outcome', p_outcome, 'next_action_date', p_next, 'assigned_admin_user_id', p_adm,
    'status', 'open');
  INSERT INTO public.billing_recovery_actions (
    society_id, unit_id, action_date, action_type, outcome, next_action_date,
    assigned_admin_user_id, status, closed_at, created_at, created_by, updated_at, updated_by
  ) VALUES (
    p_soc, p_unit, p_day, p_type, p_outcome, p_next, p_adm,
    CASE WHEN p_close IS NULL THEN 'open' ELSE 'closed' END,
    private.demo_v2_billing_ts(p_close, '16:00'), v_at, p_adm,
    coalesce(private.demo_v2_billing_ts(p_close, '16:00'), v_at), p_adm
  ) RETURNING id INTO v_id;
  PERFORM private.demo_v2_audit(p_soc, p_adm, 'admin', 'billing.recoveryAction.create',
    'billing_recovery_action', v_id::text, v_at, v_after);
  IF p_close IS NOT NULL THEN
    PERFORM private.demo_v2_audit(p_soc, p_adm, 'admin', 'billing.recoveryAction.update',
      'billing_recovery_action', v_id::text, private.demo_v2_billing_ts(p_close, '16:00'),
      v_after || jsonb_build_object('status', 'closed'), v_after);
  END IF;
END;
$$;
REVOKE ALL ON FUNCTION private.demo_v2_billing_recovery(uuid, uuid, uuid, date, text, text, date, date)
  FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION private.demo_v2_billing_plan(
  p_soc uuid, p_unit uuid, p_adm uuid, p_day date, p_down bigint, p_count integer,
  p_first date, p_remarks text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
#variable_conflict use_variable
DECLARE
  v_id uuid;
  v_at timestamptz := private.demo_v2_billing_ts(p_day, '15:10');
BEGIN
  INSERT INTO public.billing_payment_plans (
    society_id, unit_id, plan_date, down_payment_paise, installment_count, first_due_date,
    remarks, status, created_at, created_by, updated_at, updated_by
  ) VALUES (
    p_soc, p_unit, p_day, p_down, p_count, p_first, p_remarks, 'active', v_at, p_adm, v_at, p_adm
  ) RETURNING id INTO v_id;
  INSERT INTO public.billing_payment_plan_bills (
    society_id, plan_id, bill_id, unit_id, snapshot_remaining_paise, created_at
  )
  SELECT p_soc, v_id, b.id, p_unit, b.total_paise - b.paid_paise - b.waived_paise, v_at
  FROM public.billing_bills AS b
  WHERE b.society_id = p_soc AND b.unit_id = p_unit AND b.cancelled_at IS NULL
    AND b.paid_paise + b.waived_paise < b.total_paise;
  PERFORM private.demo_v2_audit(p_soc, p_adm, 'admin', 'billing.paymentPlan.create',
    'billing_payment_plan', v_id::text, v_at,
    jsonb_build_object('down_payment_paise', p_down, 'installment_count', p_count,
      'first_due_date', p_first, 'remarks', p_remarks));
  RETURN v_id;
END;
$$;
REVOKE ALL ON FUNCTION private.demo_v2_billing_plan(uuid, uuid, uuid, date, bigint, integer, date, text)
  FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION private.demo_v2_billing_bill_of(p_soc uuid, p_unit uuid, p_kind text, p_period date)
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT b.id FROM public.billing_bills AS b
  WHERE b.society_id = p_soc AND b.unit_id = p_unit AND b.kind = p_kind
    AND b.period_start = p_period AND b.cancelled_at IS NULL
    AND (p_kind <> 'regular' OR b.title LIKE 'Society charges%')
  ORDER BY b.created_at DESC, b.id LIMIT 1
$$;
REVOKE ALL ON FUNCTION private.demo_v2_billing_bill_of(uuid, uuid, text, date)
  FROM PUBLIC, anon, authenticated, service_role;

-- Charge review row in the shape billing_cheque_preview_missed_charges returns.
CREATE FUNCTION private.demo_v2_billing_review(
  p_soc uuid, p_cheque uuid, p_bill uuid, p_state text, p_amount bigint, p_day date,
  p_adm uuid, p_applied uuid
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
#variable_conflict use_variable
DECLARE
  v_bill public.billing_bills;
  v_cov public.billing_cheque_coverage;
  v_prior bigint;
  v_basis jsonb;
  v_id uuid;
  v_at timestamptz := private.demo_v2_billing_ts(p_day, '15:45');
BEGIN
  SELECT * INTO v_bill FROM public.billing_bills AS b WHERE b.id = p_bill;
  SELECT * INTO v_cov FROM public.billing_cheque_coverage AS c
  WHERE c.society_id = p_soc AND c.cheque_id = p_cheque AND c.bill_id = p_bill;
  SELECT coalesce(sum(e.total_paise), 0) INTO v_prior FROM public.billing_bills AS e
  WHERE e.society_id = p_soc AND e.related_bill_id = p_bill AND e.kind = 'late_fee'
    AND e.cancelled_at IS NULL AND e.id IS DISTINCT FROM p_applied;
  v_basis := jsonb_build_object(
    'bill_id', p_bill, 'source_period', v_bill.period_start, 'charge_kind', 'late_fee',
    'protected_paise', coalesce(v_cov.protected_paise, 0),
    'fee_rule', coalesce(v_cov.fee_rule, 'null'::jsonb),
    'grace_days', coalesce(v_cov.grace_days, 5),
    'prior_amount_paise', v_prior, 'missed_amount_paise', p_amount,
    'uncertain', v_cov.id IS NULL OR v_cov.fee_rule ->> 'type' IS NULL);
  INSERT INTO public.billing_charge_reviews (
    society_id, cheque_id, bill_id, charge_kind, source_period, basis, missed_amount_paise,
    prior_amount_paise, state, applied_bill_id, created_at, confirmed_at, confirmed_by,
    client_request_id
  ) VALUES (
    p_soc, p_cheque, p_bill, 'late_fee', v_bill.period_start, v_basis, p_amount, v_prior,
    p_state, p_applied, v_at,
    CASE WHEN p_state = 'applied' THEN v_at END, CASE WHEN p_state = 'applied' THEN p_adm END,
    CASE WHEN p_state = 'applied' THEN pg_catalog.gen_random_uuid() END
  ) RETURNING id INTO v_id;
  IF p_state = 'applied' THEN
    PERFORM private.demo_v2_audit(p_soc, p_adm, 'admin', 'billing.cheque.charge_confirm',
      'billing_charge_review', v_id::text, v_at,
      jsonb_build_object('cheque_id', p_cheque, 'bill_id', p_bill, 'applied_bill_id', p_applied,
        'amount_paise', p_amount), NULL, 'Bank return memo filed with cheque register');
  END IF;
  RETURN v_id;
END;
$$;
REVOKE ALL ON FUNCTION private.demo_v2_billing_review(uuid, uuid, uuid, text, bigint, date, uuid, uuid)
  FROM PUBLIC, anon, authenticated, service_role;

-- Scripted household stories for one simulated day (before that day's routine payments).
CREATE FUNCTION private.demo_v2_billing_events(p_ctx jsonb, p_day date, p_reset date, p_cap date)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
#variable_conflict use_variable
DECLARE
  v_s uuid := (p_ctx ->> 'societyId')::uuid;
  v_gm boolean := p_ctx ->> 'slug' = 'green-meadows';
  v_adm uuid := (p_ctx -> 'admin' ->> 'userId')::uuid;
  v_pres uuid;
  v_tre uuid;
  v_fee bigint := CASE WHEN v_gm THEN 10000 ELSE 5000 END;
  v_p date[];
  v_d date := p_day;
  v_k integer;
  v_u uuid;
  v_q uuid;
  v_id uuid;
  v_x uuid;
  v_amt bigint;
  v_ref text;
  v_n integer;
  v_rcpt text;
  v_at timestamptz;
  v_cq public.billing_cheques;
  v_role text;
BEGIN
  SELECT (c ->> 'userId')::uuid INTO v_pres FROM jsonb_array_elements(p_ctx -> 'committee') AS c
  WHERE c ->> 'seat' = 'committee-2';
  SELECT (c ->> 'userId')::uuid INTO v_tre FROM jsonb_array_elements(p_ctx -> 'committee') AS c
  WHERE c ->> 'seat' = 'committee-3';
  FOR v_k IN 0..6 LOOP
    v_p[v_k] := (date_trunc('month', p_reset) - make_interval(months => v_k))::date;
  END LOOP;

  -- Fee rules: interest added from P4 after the accountant acknowledgement.
  IF v_gm AND v_d = v_p[4] - 10 THEN
    v_at := private.demo_v2_billing_ts(v_d, '18:05');
    INSERT INTO public.billing_interest_acknowledgements (
      society_id, acknowledged_by, acknowledged_at, statement_version, statement
    ) VALUES (v_s, v_adm, v_at, 1,
      'Interest is not legal, tax or accounting advice. Review the rate and treatment with an accountant before live use.');
    PERFORM private.demo_v2_audit(v_s, v_adm, 'admin', 'billing.interest.acknowledge',
      'billing_interest_acknowledgement', v_s::text, v_at,
      jsonb_build_object('statement_version', 1));
  END IF;
  IF v_gm AND v_d = v_p[4] - 9 THEN
    v_at := private.demo_v2_billing_ts(v_d, '18:20');
    INSERT INTO public.billing_interest_rates (
      society_id, mode, rate_basis_points, effective_on, client_request_id, created_at,
      created_by, society_decision_reference
    ) VALUES (v_s, 'both', 1800, v_p[4], pg_catalog.gen_random_uuid(), v_at, v_adm,
      'Special general body resolution SGM-' || extract(year FROM v_d) || '-03')
    RETURNING id INTO v_id;
    INSERT INTO public.billing_fee_rule_history (
      society_id, effective_on, grace_days, mode, late_fee, interest_rate_basis_points,
      society_decision_reference, created_at, created_by
    ) VALUES (v_s, v_p[4], 5, 'both', jsonb_build_object('type', 'flat', 'value', v_fee), 1800,
      'Special general body resolution SGM-' || extract(year FROM v_d) || '-03', v_at, v_adm);
    PERFORM private.demo_v2_audit(v_s, v_adm, 'admin', 'billing.interest.rate.save',
      'billing_interest_rate', v_id::text, v_at,
      jsonb_build_object('mode', 'both', 'rate_basis_points', 1800, 'effective_on', v_p[4]));
  END IF;

  -- The clubhouse levy ended after the two months the general body approved.
  IF v_d = v_p[5] + 20 THEN
    v_id := (SELECT c.id FROM pg_temp.dvb_ct AS c WHERE c.code = 'club');
    v_at := private.demo_v2_billing_ts(v_d, '17:10');
    UPDATE public.billing_charge_types AS c SET active = false WHERE c.id = v_id;
    PERFORM private.demo_v2_audit(v_s, v_adm, 'admin', 'billing.charges.deactivate',
      'billing_charge_type', v_id::text, v_at, jsonb_build_object('active', false),
      jsonb_build_object('active', true));
  END IF;

  -- D1: long-running defaulter.
  v_u := private.demo_v2_billing_role('D1');
  IF v_u IS NOT NULL THEN
    IF v_gm AND v_d = v_p[3] + 10 THEN
      PERFORM private.demo_v2_billing_put('fine-d1', private.demo_v2_billing_fine(v_s, v_u, v_adm, v_d,
        'Car parked in the fire lane after two written notices', 200000));
    END IF;
    IF v_gm AND v_d = v_p[3] + 14 THEN
      PERFORM private.demo_v2_billing_waiver(v_s, private.demo_v2_billing_kv('fine-d1'), 'waiver',
        'Owner says the car belonged to a visiting relative', v_adm, v_p[3] + 11, 'rejected',
        v_pres, v_d, 'Repeat violation recorded on CCTV; the committee upheld the fine.');
    END IF;
    IF v_d = v_p[2] + 3 THEN
      PERFORM private.demo_v2_billing_recovery(v_s, v_u, v_adm, v_d, 'phone_call', 'no_response',
        v_d + 7, v_p[1] + 1);
    END IF;
    IF v_gm AND v_d = v_p[1] + 5 THEN
      PERFORM private.demo_v2_billing_recovery(v_s, v_u, v_adm, v_d, 'in_person_discussion',
        'follow_up_needed', v_p[1] + 20, v_p[1] + 12);
    END IF;
    IF v_gm AND v_d = v_p[0] + 2 THEN
      PERFORM private.demo_v2_billing_recovery(v_s, v_u, v_adm, v_d, 'meeting', 'follow_up_needed',
        p_reset + 7, NULL);
    END IF;
    IF v_d = p_reset THEN
      v_id := (SELECT b.id FROM public.billing_bills AS b
        WHERE b.society_id = v_s AND b.unit_id = v_u AND b.kind = 'late_fee'
        ORDER BY b.created_at DESC, b.id LIMIT 1);
      IF v_id IS NOT NULL THEN
        PERFORM private.demo_v2_billing_waiver(v_s, v_id, 'waiver',
          CASE WHEN v_gm THEN 'Owner was hospitalised in the due week; discharge summary on file'
            ELSE 'मालिक देय सप्ताह में अस्पताल में भर्ती थे; डिस्चार्ज सारांश फ़ाइल में है' END,
          v_adm, v_d, 'pending', NULL, NULL, NULL);
      END IF;
    END IF;
  END IF;

  -- D2: payment plan that lapsed.
  v_u := private.demo_v2_billing_role('D2');
  IF v_u IS NOT NULL THEN
    IF v_d = v_p[3] + 6 THEN
      PERFORM private.demo_v2_billing_put('plan-d2', private.demo_v2_billing_plan(v_s, v_u, v_adm,
        v_d, 300000, 4, v_p[2] + 10, 'Job loss; agreed four monthly instalments after a down payment'));
    END IF;
    IF v_d = v_p[3] + 7 THEN
      PERFORM private.demo_v2_billing_pay(v_s, v_u, 300000, 'bank_transfer', 'resident_submitted',
        v_d, private.demo_v2_billing_payer(v_u), v_adm, p_cap);
    END IF;
    IF v_d = v_p[1] + 8 THEN
      v_id := private.demo_v2_billing_kv('plan-d2');
      v_at := private.demo_v2_billing_ts(v_d, '16:40');
      PERFORM set_config('homeish.billing_payment_plan_mutation', 'on', true);
      UPDATE public.billing_payment_plans AS p SET status = 'cancelled', cancelled_at = v_at,
        cancelled_by = v_adm, cancel_reason = 'No instalment received for two months',
        updated_at = v_at, updated_by = v_adm
      WHERE p.id = v_id;
      UPDATE public.billing_payment_plan_bills AS b SET released_at = v_at WHERE b.plan_id = v_id;
      PERFORM set_config('homeish.billing_payment_plan_mutation', '', true);
      PERFORM private.demo_v2_audit(v_s, v_adm, 'admin', 'billing.paymentPlan.cancel',
        'billing_payment_plan', v_id::text, v_at, jsonb_build_object('status', 'cancelled'),
        jsonb_build_object('status', 'active'), 'No instalment received for two months');
      PERFORM private.demo_v2_billing_recovery(v_s, v_u, v_adm, v_d, 'phone_call', 'reached',
        v_d + 7, v_d + 2);
    END IF;
  END IF;

  -- PL: active plan being honoured.
  v_u := private.demo_v2_billing_role('PL');
  IF v_u IS NOT NULL THEN
    IF v_d = v_p[2] + 4 THEN
      PERFORM private.demo_v2_billing_plan(v_s, v_u, v_adm, v_d, 500000, 3, v_p[1] + 5,
        'Medical expenses; three instalments of Rs 4,000 agreed with the treasurer');
    ELSIF v_d = v_p[2] + 5 THEN
      PERFORM private.demo_v2_billing_pay(v_s, v_u, 500000, 'upi', 'resident_submitted', v_d,
        private.demo_v2_billing_payer(v_u), v_adm, p_cap);
    ELSIF v_d IN (v_p[1] + 5, v_p[0] + 5) THEN
      PERFORM private.demo_v2_billing_pay(v_s, v_u, 400000, 'upi', 'resident_submitted', v_d,
        private.demo_v2_billing_payer(v_u), v_adm, p_cap);
    END IF;
  END IF;

  -- Resident owner: a rejected UPI claim, a corrected resubmission and one awaiting review.
  v_u := private.demo_v2_billing_role('OWNER');
  IF v_u IS NOT NULL THEN
    IF v_d = v_p[2] + 3 THEN
      PERFORM private.demo_v2_billing_pay(v_s, v_u, NULL, 'upi', 'resident_submitted', v_d,
        private.demo_v2_billing_payer(v_u), v_adm, p_cap, NULL,
        CASE WHEN v_gm THEN 'UTR does not match any credit in the bank statement; please recheck.'
          ELSE 'UTR बैंक विवरण में किसी जमा से मेल नहीं खाता; कृपया दोबारा जाँचें।' END);
    ELSIF v_d = v_p[2] + 4 THEN
      PERFORM private.demo_v2_billing_pay(v_s, v_u, NULL, 'upi', 'resident_submitted', v_d,
        private.demo_v2_billing_payer(v_u), v_adm, p_cap);
    ELSIF v_d = v_p[0] + 3 THEN
      PERFORM private.demo_v2_billing_pay(v_s, v_u, NULL, 'upi', 'resident_submitted', v_d,
        private.demo_v2_billing_payer(v_u), v_adm, p_cap, NULL, NULL, true);
    END IF;
  END IF;

  -- Tenant: part payment, then a late-fee waiver request the office withdrew.
  v_u := private.demo_v2_billing_role('TENANT');
  IF v_u IS NOT NULL THEN
    IF v_d = v_p[1] + 6 THEN
      PERFORM private.demo_v2_billing_pay(v_s, v_u, CASE WHEN v_gm THEN 300000 ELSE 200000 END,
        'upi', 'resident_submitted', v_d, private.demo_v2_billing_payer(v_u), v_adm, p_cap);
    END IF;
    IF v_gm AND v_d = v_p[1] + 18 THEN
      v_id := private.demo_v2_billing_bill_of(v_s, v_u, 'late_fee', v_p[1]);
      IF v_id IS NOT NULL THEN
        PERFORM private.demo_v2_billing_waiver(v_s, v_id, 'waiver',
          'Tenant paid part of the dues before the late-fee date', v_adm, v_p[1] + 16, 'withdrawn',
          v_adm, v_d, 'Resident agreed to pay the late fee with the next instalment.');
      END IF;
    END IF;
  END IF;

  -- Fines: one paid, one waived, one duplicate cancelled.
  v_u := private.demo_v2_billing_role('F1');
  IF v_u IS NOT NULL AND v_d = v_p[3] + 12 THEN
    PERFORM private.demo_v2_billing_fine(v_s, v_u, v_adm, v_d,
      'Lift cabin panel damaged during furniture shifting', 150000);
  END IF;
  v_u := private.demo_v2_billing_role('F2');
  IF v_u IS NOT NULL THEN
    IF v_d = v_p[2] + 10 THEN
      PERFORM private.demo_v2_billing_put('fine-f2', private.demo_v2_billing_fine(v_s, v_u, v_adm, v_d,
        CASE WHEN v_gm THEN 'Garbage bags left in the corridor overnight'
          ELSE 'गलियारे में रात भर कचरे की थैलियाँ छोड़ी गईं' END, 50000));
    ELSIF v_d = v_p[2] + 13 THEN
      PERFORM private.demo_v2_billing_waiver(v_s, private.demo_v2_billing_kv('fine-f2'), 'waiver',
        CASE WHEN v_gm THEN 'First offence; household cleaned the corridor the same morning'
          ELSE 'पहली गलती; परिवार ने उसी सुबह गलियारा साफ़ किया' END,
        v_adm, v_p[2] + 11, 'approved', v_tre, v_d, NULL);
    END IF;
  END IF;
  v_u := private.demo_v2_billing_role('F3');
  IF v_u IS NOT NULL THEN
    IF v_d = v_p[2] + 10 THEN
      PERFORM private.demo_v2_billing_fine(v_s, v_u, v_adm, v_d,
        CASE WHEN v_gm THEN 'Unauthorised banner on the balcony railing'
          ELSE 'बालकनी की रेलिंग पर अनधिकृत बैनर' END, 100000);
      PERFORM private.demo_v2_billing_put('fine-f3', private.demo_v2_billing_fine(v_s, v_u, v_adm, v_d,
        CASE WHEN v_gm THEN 'Unauthorised banner on the balcony railing'
          ELSE 'बालकनी की रेलिंग पर अनधिकृत बैनर' END, 100000));
    ELSIF v_d = v_p[2] + 12 THEN
      PERFORM private.demo_v2_billing_waiver(v_s, private.demo_v2_billing_kv('fine-f3'), 'cancel',
        CASE WHEN v_gm THEN 'Duplicate fine entered twice for the same notice'
          ELSE 'एक ही नोटिस के लिए दो बार दर्ज किया गया जुर्माना' END,
        v_adm, v_p[2] + 11, 'approved', v_pres, v_d, NULL);
    END IF;
  END IF;

  -- Cheques: report on the cheque date; the amount is what was due that day.
  FOREACH v_role IN ARRAY ARRAY['CC', 'CW', 'CN', 'CU', 'CB', 'CS', 'L1', 'L2', 'CR'] LOOP
    v_u := private.demo_v2_billing_role(v_role);
    CONTINUE WHEN v_u IS NULL;
    IF v_d = (CASE v_role WHEN 'CC' THEN v_p[2] + 3 WHEN 'CW' THEN v_p[1] + 2
        WHEN 'CN' THEN v_p[1] + 2 WHEN 'CU' THEN v_p[1] + 3 WHEN 'CB' THEN v_p[1] + 4
        WHEN 'CS' THEN v_p[1] + 10 WHEN 'L1' THEN v_p[0] + 2 WHEN 'L2' THEN v_p[0] + 2
        ELSE p_reset END)
    THEN
      v_amt := private.demo_v2_billing_outstanding(v_s, v_u);
      IF v_amt > 0 THEN
        PERFORM private.demo_v2_billing_put('cq-' || v_role, private.demo_v2_billing_cheque(v_s, v_u,
          v_amt, pg_catalog.lpad((100000 + private.demo_v2_billing_h(v_s::text || v_role) % 900000)::text,
            6, '0'), v_d, private.demo_v2_billing_payer(v_u)));
      END IF;
    END IF;
  END LOOP;
  IF v_d = v_p[2] + 4 THEN
    PERFORM private.demo_v2_billing_receive('cq-CC', v_s, v_d, v_adm);
  ELSIF v_d = v_p[2] + 6 THEN
    PERFORM private.demo_v2_billing_deposit('cq-CC', v_s, v_d, v_adm);
  ELSIF v_d = v_p[2] + 8 AND private.demo_v2_billing_kv('cq-CC') IS NOT NULL THEN
    SELECT * INTO v_cq FROM public.billing_cheques AS c WHERE c.id = private.demo_v2_billing_kv('cq-CC');
    PERFORM set_config('homeish.billing_cheque_clearance', 'on', true);
    v_id := private.demo_v2_billing_pay(v_s, v_cq.unit_id, v_cq.amount_paise, 'cheque',
      'admin_recorded', v_d, NULL, v_adm, p_cap, upper(v_cq.cheque_number));
    PERFORM set_config('homeish.billing_cheque_clearance', '', true);
    PERFORM private.demo_v2_billing_cheque_move(v_s, v_cq.id, 'cleared', v_d, v_adm, 'cleared',
      jsonb_build_object('payment_id', v_id, 'note', 'Bank credit confirmed.',
        'evidence', 'Bank statement credit ' || pg_catalog.to_char(v_d, 'DD Mon YYYY')));
  END IF;
  IF v_d = v_p[1] + 3 AND private.demo_v2_billing_kv('cq-CW') IS NOT NULL THEN
    PERFORM private.demo_v2_billing_cheque_move(v_s, private.demo_v2_billing_kv('cq-CW'), 'withdrawn',
      v_d, v_adm, 'withdrawn', jsonb_build_object('outcome', 'Withdrawn by resident; paying by UPI instead',
        'note', 'Withdrawn by resident; paying by UPI instead'));
  END IF;
  IF v_d = v_p[1] + 12 AND private.demo_v2_billing_kv('cq-CN') IS NOT NULL THEN
    PERFORM private.demo_v2_billing_cheque_move(v_s, private.demo_v2_billing_kv('cq-CN'), 'not_received',
      v_d, v_adm, 'not_received', jsonb_build_object('outcome', 'Cheque was never handed over at the office',
        'note', 'Cheque was never handed over at the office'));
  END IF;
  IF v_d = v_p[1] + 4 THEN
    PERFORM private.demo_v2_billing_receive('cq-CU', v_s, v_d, v_adm);
  ELSIF v_d = v_p[1] + 7 THEN
    PERFORM private.demo_v2_billing_deposit('cq-CU', v_s, v_d, v_adm);
  ELSIF v_d = v_p[1] + 11 AND private.demo_v2_billing_kv('cq-CU') IS NOT NULL THEN
    v_x := private.demo_v2_billing_kv('cq-CU');
    PERFORM private.demo_v2_billing_cheque_move(v_s, v_x, 'awaiting_bank_check', v_d, v_adm, 'returned',
      jsonb_build_object('attempt_no', 1, 'bank_reason', 'Return memo reason illegible',
        'bank_reference', 'RM' || pg_catalog.to_char(v_d, 'YYMMDD') || '31', 'responsibility', 'unclear',
        'note', 'Bank return memo unclear; branch asked to confirm the reason.',
        'evidence', 'Return memo RM' || pg_catalog.to_char(v_d, 'YYMMDD') || '31 (photo in office file)'));
    v_u := (SELECT c.unit_id FROM public.billing_cheques AS c WHERE c.id = v_x);
    v_id := private.demo_v2_billing_bill_of(v_s, v_u, 'regular', v_p[1]);
    IF v_id IS NOT NULL THEN
      PERFORM private.demo_v2_billing_review(v_s, v_x, v_id, 'needs_review', v_fee, v_d, v_adm, NULL);
    END IF;
  END IF;
  IF v_d = v_p[1] + 5 THEN
    PERFORM private.demo_v2_billing_receive('cq-CB', v_s, v_d, v_adm);
  ELSIF v_d = v_p[1] + 12 THEN
    PERFORM private.demo_v2_billing_deposit('cq-CB', v_s, v_d, v_adm);
    PERFORM private.demo_v2_billing_deposit('cq-CS', v_s, v_d, v_adm);
  ELSIF v_d = v_p[1] + 16 AND private.demo_v2_billing_kv('cq-CB') IS NOT NULL THEN
    PERFORM private.demo_v2_billing_cheque_move(v_s, private.demo_v2_billing_kv('cq-CB'), 'ended', v_d,
      v_adm, 'returned', jsonb_build_object('attempt_no', 1, 'bank_reason', 'Funds insufficient',
        'bank_reason_code', '01', 'bank_reference', 'RM' || pg_catalog.to_char(v_d, 'YYMMDD') || '07',
        'responsibility', 'payer', 'note', 'Returned unpaid for insufficient funds.',
        'outcome', 'Returned unpaid: funds insufficient',
        'evidence', 'Return memo RM' || pg_catalog.to_char(v_d, 'YYMMDD') || '07'));
  ELSIF v_d = v_p[1] + 17 AND private.demo_v2_billing_kv('cq-CB') IS NOT NULL THEN
    v_x := private.demo_v2_billing_kv('cq-CB');
    v_u := (SELECT c.unit_id FROM public.billing_cheques AS c WHERE c.id = v_x);
    v_q := private.demo_v2_billing_bill_of(v_s, v_u, 'regular', v_p[1]);
    IF v_q IS NOT NULL AND private.demo_v2_billing_bill_of(v_s, v_u, 'late_fee', v_p[1]) IS NULL THEN
      v_amt := coalesce((SELECT (c.fee_rule ->> 'value')::bigint FROM public.billing_cheque_coverage AS c
        WHERE c.cheque_id = v_x AND c.bill_id = v_q), v_fee);
      v_id := private.demo_v2_billing_bill(v_s, v_u, 'late_fee', 'Late fee adjustment', v_p[1], v_d,
        jsonb_build_array(jsonb_build_object('text', 'Reviewed missed late fee adjustment',
          'amount', v_amt)), v_q, v_adm, private.demo_v2_billing_ts(v_d, '15:44'));
      PERFORM private.demo_v2_billing_review(v_s, v_x, v_q, 'applied', v_amt, v_d, v_adm, v_id);
    END IF;
  END IF;
  IF v_d = v_p[1] + 11 THEN
    PERFORM private.demo_v2_billing_receive('cq-CS', v_s, v_d, v_adm);
  ELSIF v_d = v_p[1] + 14 AND private.demo_v2_billing_kv('cq-CS') IS NOT NULL THEN
    PERFORM private.demo_v2_billing_cheque_move(v_s, private.demo_v2_billing_kv('cq-CS'), 'received', v_d,
      v_adm, 'returned', jsonb_build_object('attempt_no', 1, 'bank_reason', 'Cheque presented after validity',
        'bank_reason_code', '17', 'bank_reference', 'RM' || pg_catalog.to_char(v_d, 'YYMMDD') || '12',
        'responsibility', 'society_delay', 'note', 'Office deposited the cheque after its validity window.',
        'evidence', 'Return memo RM' || pg_catalog.to_char(v_d, 'YYMMDD') || '12'));
  ELSIF v_d = v_p[1] + 16 AND private.demo_v2_billing_kv('cq-CS') IS NOT NULL THEN
    v_x := private.demo_v2_billing_kv('cq-CS');
    v_at := private.demo_v2_billing_ts(v_d, '11:20');
    UPDATE public.billing_cheques AS c SET
      replacement_deadline = greatest(p_reset, private.billing_society_today(v_s)) + 10,
      replacement_notice_sent_at = v_at, version = c.version + 1
    WHERE c.id = v_x;
    PERFORM private.demo_v2_billing_cq_event(v_s, v_x, 'replacement_requested', v_d, v_adm,
      jsonb_build_object('responsibility', 'society_delay',
        'note', 'Replacement cheque requested; no charges while the office delay is resolved.'));
    v_u := (SELECT c.unit_id FROM public.billing_cheques AS c WHERE c.id = v_x);
    v_id := private.demo_v2_billing_bill_of(v_s, v_u, 'regular', v_p[1]);
    IF v_id IS NOT NULL THEN
      PERFORM private.demo_v2_billing_review(v_s, v_x, v_id, 'blocked', v_fee, v_d, v_adm, NULL);
    END IF;
  END IF;
  IF v_d = v_p[0] + 2 THEN
    PERFORM private.demo_v2_billing_receive('cq-L2', v_s, v_d, v_adm);
  ELSIF v_d = v_p[0] + 3 THEN
    PERFORM private.demo_v2_billing_receive('cq-L1', v_s, v_d, v_adm);
  ELSIF v_d = v_p[0] + 4 THEN
    PERFORM private.demo_v2_billing_deposit('cq-L2', v_s, v_d, v_adm);
  END IF;

  -- W paid Q's dues into W's own account by mistake; corrected two days later.
  v_u := private.demo_v2_billing_role('W');
  v_q := private.demo_v2_billing_role('Q');
  IF v_u IS NOT NULL AND v_q IS NOT NULL AND v_d = v_p[1] + 6 THEN
    v_amt := private.demo_v2_billing_outstanding(v_s, v_q);
    IF v_amt > 0 THEN
      v_n := private.demo_v2_billing_next('ref');
      v_ref := 'HDFCN' || pg_catalog.to_char(v_d, 'YYMMDD') || pg_catalog.lpad(v_n::text, 6, '0');
      v_n := private.demo_v2_billing_next('receipt-' || v_s::text || '-' || extract(year FROM v_d)::text);
      v_rcpt := 'R-' || extract(year FROM v_d)::text || '-' || pg_catalog.lpad(v_n::text, 6, '0');
      INSERT INTO pg_temp.dvb_receipts AS r (society_id, year, last_no)
      VALUES (v_s, extract(year FROM v_d)::integer, v_n)
      ON CONFLICT (society_id, year) DO UPDATE SET last_no = greatest(r.last_no, excluded.last_no);
      v_at := private.demo_v2_billing_ts(v_d, '11:40');
      INSERT INTO public.billing_payments (
        society_id, unit_id, amount_paise, mode, source, reference, paid_on, status,
        submitted_by, confirmed_by, confirmed_at, receipt_no, client_request_id, created_at, created_by
      ) VALUES (
        v_s, v_u, v_amt, 'bank_transfer', 'admin_recorded', v_ref, v_d, 'corrected',
        v_adm, v_adm, v_at + interval '5 minutes', v_rcpt, pg_catalog.gen_random_uuid(), v_at, v_adm
      ) RETURNING id INTO v_id;
      PERFORM private.demo_v2_billing_put('pay-w', v_id);
      INSERT INTO public.billing_payment_events (
        society_id, original_payment_id, mode, reference, amount_paise, occurred_on, created_at, created_by
      ) VALUES (v_s, v_id, 'bank_transfer', v_ref, v_amt, v_d, v_at + interval '5 minutes', v_adm)
      RETURNING id INTO v_x;
      PERFORM private.demo_v2_billing_put('ev-w', v_x);
      INSERT INTO public.billing_ledger_entries (
        society_id, unit_id, kind, direction, amount_paise, payment_id, created_at, created_by
      ) VALUES (v_s, v_u, 'payment', 'credit', v_amt, v_id,
        v_at + interval '5 minutes', v_adm);
      PERFORM private.demo_v2_audit(v_s, v_adm, 'admin', 'billing.payment.record', 'billing_payment',
        v_id::text, v_at + interval '5 minutes',
        jsonb_build_object('mode', 'bank_transfer', 'status', 'confirmed', 'amount_paise', v_amt));
    END IF;
  END IF;
  IF v_u IS NOT NULL AND v_q IS NOT NULL AND v_d = v_p[1] + 8
    AND private.demo_v2_billing_kv('pay-w') IS NOT NULL
  THEN
    SELECT p.amount_paise, p.reference, p.receipt_no INTO v_amt, v_ref, v_rcpt
    FROM public.billing_payments AS p WHERE p.id = private.demo_v2_billing_kv('pay-w');
    PERFORM set_config('homeish.billing_reference_replay', 'on', true);
    v_id := private.demo_v2_billing_pay(v_s, v_q, v_amt, 'bank_transfer', 'admin_recorded', v_p[1] + 6,
      NULL, v_adm, p_cap, v_ref, NULL, false, v_d, false);
    PERFORM set_config('homeish.billing_reference_replay', '', true);
    v_at := private.demo_v2_billing_ts(v_d, '12:05');
    INSERT INTO public.billing_payment_corrections (
      society_id, payment_event_id, original_payment_id, replacement_payment_id, original_unit_id,
      replacement_unit_id, original_amount_paise, replacement_amount_paise, effective_on, reason,
      evidence_reference, preview_hash, client_request_id, created_at, created_by
    ) VALUES (
      v_s, private.demo_v2_billing_kv('ev-w'), private.demo_v2_billing_kv('pay-w'), v_id, v_u, v_q,
      v_amt, v_amt, v_d,
      'Transfer was for flat ' || (SELECT u.num FROM pg_temp.dvb_u AS u WHERE u.id = v_q)
        || '; payer confirmed by phone and email',
      'Bank statement line ' || v_ref, pg_catalog.md5(v_ref || v_amt::text),
      pg_catalog.gen_random_uuid(), v_at, v_adm
    ) RETURNING id INTO v_x;
    INSERT INTO public.billing_ledger_entries (
      society_id, unit_id, kind, direction, amount_paise, reason, created_at, created_by
    ) VALUES (v_s, v_u, 'adjustment', 'debit', v_amt,
      'Reverse corrected payment ' || v_rcpt, v_at, v_adm);
    PERFORM private.demo_v2_audit(v_s, v_adm, 'admin', 'billing.payment.correct',
      'billing_payment_correction', v_x::text, v_at,
      jsonb_build_object('replacement_payment_id', v_id, 'unit_id', v_q, 'amount_paise', v_amt,
        'effective_on', v_d),
      jsonb_build_object('payment_id', private.demo_v2_billing_kv('pay-w'), 'unit_id', v_u,
        'amount_paise', v_amt),
      'Transfer credited to the wrong flat');
  END IF;
END;
$$;
REVOKE ALL ON FUNCTION private.demo_v2_billing_events(jsonb, date, date, date)
  FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION private.demo_v2_billing_receive(p_key text, p_soc uuid, p_day date, p_adm uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF private.demo_v2_billing_kv(p_key) IS NOT NULL THEN
    PERFORM private.demo_v2_billing_cheque_move(p_soc, private.demo_v2_billing_kv(p_key), 'received',
      p_day, p_adm, 'received');
  END IF;
END;
$$;
REVOKE ALL ON FUNCTION private.demo_v2_billing_receive(text, uuid, date, uuid)
  FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION private.demo_v2_billing_deposit(p_key text, p_soc uuid, p_day date, p_adm uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF private.demo_v2_billing_kv(p_key) IS NOT NULL THEN
    PERFORM private.demo_v2_billing_cheque_move(p_soc, private.demo_v2_billing_kv(p_key), 'deposited',
      p_day, p_adm, 'deposit', jsonb_build_object('attempt_no', 1,
        'note', 'Deposited at HDFC Bank, society branch'));
  END IF;
END;
$$;
REVOKE ALL ON FUNCTION private.demo_v2_billing_deposit(text, uuid, date, uuid)
  FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION private.demo_v2_billing(p_ctx jsonb, p_reset_day date)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
#variable_conflict use_variable
DECLARE
  v_s uuid := (p_ctx ->> 'societyId')::uuid;
  v_gm boolean := p_ctx ->> 'slug' = 'green-meadows';
  v_adm uuid := (p_ctx -> 'admin' ->> 'userId')::uuid;
  v_meter boolean;
  v_cap date;
  v_p0 date := date_trunc('month', p_reset_day)::date;
  v_p6 date := (date_trunc('month', p_reset_day) - interval '6 months')::date;
  v_day date;
  v_per date;
  v_k integer;
  v_u record;
  v_amt bigint;
  v_mode text;
BEGIN
  DROP TABLE IF EXISTS pg_temp.dvb_ct, pg_temp.dvb_u, pg_temp.dvb_kv, pg_temp.dvb_receipts;
  CREATE TEMP TABLE IF NOT EXISTS dvb_counter (k text PRIMARY KEY, n integer NOT NULL);
  CREATE TEMP TABLE dvb_ct (
    code text PRIMARY KEY, id uuid, name text, method text, amount bigint, bps integer,
    base text, elig text, min_k integer, ord integer);
  CREATE TEMP TABLE dvb_u (
    id uuid PRIMARY KEY, num text, area integer, occ text, started date, payer uuid,
    h integer, role text);
  CREATE TEMP TABLE dvb_kv (k text PRIMARY KEY, v uuid);
  CREATE TEMP TABLE dvb_receipts (
    society_id uuid, year integer, last_no integer, PRIMARY KEY (society_id, year));

  PERFORM set_config('homeish.billing_mutation', 'on', true);
  PERFORM private.demo_v2_act_as(v_adm);
  -- Billing rules reject money events after the society's real today, so a future reset day
  -- (bench only) seeds the full story as of today instead of dropping its newest events.
  p_reset_day := least(p_reset_day, private.billing_society_today(v_s));
  v_cap := p_reset_day;
  v_p0 := date_trunc('month', p_reset_day)::date;
  v_p6 := (date_trunc('month', p_reset_day) - interval '6 months')::date;
  v_meter := EXISTS (SELECT 1 FROM public.module_configs AS c
    WHERE c.society_id = v_s AND c.module_key = 'metering' AND c.enabled);

  PERFORM private.demo_v2_billing_setup(p_ctx, p_reset_day);
  IF v_meter THEN
    PERFORM private.demo_v2_billing_metering(p_ctx, p_reset_day);
  END IF;

  v_day := v_p6;
  WHILE v_day <= p_reset_day LOOP
    v_per := date_trunc('month', v_day)::date;
    v_k := (extract(year FROM age(v_p0, v_per)) * 12 + extract(month FROM age(v_p0, v_per)))::integer;
    IF v_day = v_per THEN
      IF v_day > v_p6 THEN
        PERFORM private.demo_v2_billing_interest(v_s, v_day);
      END IF;
      PERFORM private.demo_v2_billing_generate(v_s, v_adm, v_per, v_k, v_meter);
    END IF;
    IF v_day <= v_cap THEN
      PERFORM private.demo_v2_billing_events(p_ctx, v_day, p_reset_day, v_cap);
      FOR v_u IN
        SELECT u.* FROM pg_temp.dvb_u AS u
        WHERE u.occ <> 'vacant'
          AND private.demo_v2_billing_pay_day(coalesce(u.role, ''), u.h, v_k, v_per) = v_day
        ORDER BY u.num
      LOOP
        v_amt := CASE WHEN v_u.role = 'VLATE' THEN (
            SELECT coalesce(sum(b.total_paise - b.paid_paise - b.waived_paise), 0)::bigint
            FROM public.billing_bills AS b
            WHERE b.society_id = v_s AND b.unit_id = v_u.id AND b.cancelled_at IS NULL
              AND b.period_start < v_per)
          ELSE private.demo_v2_billing_outstanding(v_s, v_u.id) END;
        CONTINUE WHEN v_amt < 1;
        IF v_u.started > v_day OR v_u.payer IS NULL THEN
          PERFORM private.demo_v2_billing_pay(v_s, v_u.id, v_amt, 'bank_transfer', 'admin_recorded',
            v_day, NULL, v_adm, v_cap);
        ELSE
          v_mode := CASE WHEN v_u.h % 10 < 6 THEN 'upi' WHEN v_u.h % 10 < 8 THEN 'bank_transfer'
            ELSE 'cash' END;
          PERFORM private.demo_v2_billing_pay(v_s, v_u.id, v_amt, v_mode,
            CASE WHEN v_mode = 'cash' THEN 'admin_recorded' ELSE 'resident_submitted' END,
            v_day, v_u.payer, v_adm, v_cap);
        END IF;
      END LOOP;
    END IF;
    IF v_day = v_per + 15 THEN
      PERFORM private.demo_v2_billing_late_fees(v_s, v_day, CASE WHEN v_gm THEN 10000 ELSE 5000 END);
    END IF;
    v_day := v_day + 1;
  END LOOP;

  INSERT INTO public.billing_receipt_counters AS c (society_id, year, last_no)
  SELECT r.society_id, r.year, r.last_no FROM pg_temp.dvb_receipts AS r
  ON CONFLICT (society_id, year) DO UPDATE SET last_no = greatest(c.last_no, excluded.last_no);

  IF v_gm THEN
    PERFORM private.demo_v2_billing_scenarios(p_ctx, p_reset_day);
  END IF;
  PERFORM set_config('homeish.billing_mutation', '', true);
  PERFORM private.demo_v2_act_as_service();
END;
$$;
REVOKE ALL ON FUNCTION private.demo_v2_billing(jsonb, date)
  FROM PUBLIC, anon, authenticated, service_role;

-- Metering (Green Meadows): one water meter per flat, monthly guard readings
-- with pending charges for the bill run, a few open items at the cap day, the
-- single rejected admin reading, and common-area resources with field logs,
-- seasonal checks and findings.
CREATE FUNCTION private.demo_v2_billing_metering(p_ctx jsonb, p_reset_day date)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
#variable_conflict use_variable
DECLARE
  v_s uuid := (p_ctx ->> 'societyId')::uuid;
  v_adm uuid := (p_ctx -> 'admin' ->> 'userId')::uuid;
  v_guard uuid := (p_ctx -> 'guards' -> 0 ->> 'userId')::uuid;
  v_hk uuid := (p_ctx -> 'housekeeping' ->> 'userId')::uuid;
  v_cap date;
  v_p0 date := date_trunc('month', p_reset_day)::date;
  v_p6 date := (date_trunc('month', p_reset_day) - interval '6 months')::date;
  v_last date;
  v_adm_day date;
  v_rej_day date;
  v_u record;
  v_m uuid;
  v_r uuid;
  v_prev uuid;
  v_val numeric(14,3);
  v_c numeric(14,3);
  v_d date;
  v_at timestamptz;
  v_k integer;
  v_n integer := 0;
  v_tank uuid;
  v_tanker uuid;
  v_dg uuid;
  v_log uuid;
  v_tpl jsonb := '{}'::jsonb;
  v_chk uuid;
  v_fnd uuid;
  v_x record;
BEGIN
  v_cap := least(p_reset_day, private.billing_society_today(v_s));
  v_last := (date_trunc('month', v_cap) - interval '1 day')::date;
  v_adm_day := CASE WHEN v_cap - 1 > v_last THEN v_cap - 1 ELSE v_cap END;
  v_rej_day := greatest(v_cap - 5, v_last + 1);

  CREATE TEMP TABLE IF NOT EXISTS dvb_meter (
    unit_id uuid PRIMARY KEY, meter_id uuid, last_id uuid, last_value numeric(14,3), pick text);
  TRUNCATE pg_temp.dvb_meter;

  INSERT INTO public.metering_rates (society_id, meter_type, rate_paise, client_request_id,
    created_at, created_by)
  VALUES
    (v_s, 'water', 5500, gen_random_uuid(), private.demo_v2_billing_ts(v_p6 - 20, '11:00'), v_adm),
    (v_s, 'water', 6000, gen_random_uuid(),
      private.demo_v2_billing_ts((v_p0 - interval '2 months')::date - 6, '11:00'), v_adm);

  FOR v_u IN SELECT u.* FROM pg_temp.dvb_u AS u ORDER BY u.num LOOP
    v_at := private.demo_v2_billing_ts(v_p6 - 25, '10:00') + (v_n || ' minutes')::interval;
    INSERT INTO public.metering_meters (society_id, meter_type, scope, unit_id, label,
      serial_number, initial_reading, client_request_id, created_at, created_by, updated_at,
      updated_by)
    VALUES (v_s, 'water', 'unit', v_u.id, 'WM-' || v_u.num,
      'AQ' || lpad((40000 + v_u.h % 50000)::text, 6, '0'), 1000 + v_u.h % 400,
      gen_random_uuid(), v_at, v_adm, v_at, v_adm)
    RETURNING id INTO v_m;
    INSERT INTO pg_temp.dvb_meter VALUES (v_u.id, v_m, NULL, 1000 + v_u.h % 400, NULL);
    v_n := v_n + 1;

    FOR v_k IN REVERSE 6..0 LOOP
      v_d := (v_p0 - make_interval(months => v_k))::date - 1;
      EXIT WHEN v_d > v_cap;
      v_c := CASE WHEN v_u.occ = 'vacant' THEN 0.006
        ELSE 12 + ((v_u.h + v_k * 3779) % 11000) / 1000.0 END;
      SELECT m.last_value, m.last_id INTO v_val, v_prev FROM pg_temp.dvb_meter AS m
      WHERE m.unit_id = v_u.id;
      v_at := private.demo_v2_billing_ts(v_d, '07:30') + ((v_u.h % 180) || ' minutes')::interval;
      INSERT INTO public.metering_readings (society_id, meter_id, unit_id, reading_value,
        reading_date, source, status, previous_reading_id, previous_value, consumption,
        reviewed_at, reviewed_by, client_request_id, created_at, created_by)
      VALUES (v_s, v_m, v_u.id, v_val + v_c, v_d, 'guard', 'approved', v_prev, v_val, v_c,
        v_at, v_guard, gen_random_uuid(), v_at, v_guard)
      RETURNING id INTO v_r;
      INSERT INTO public.metering_charges (society_id, reading_id, meter_id, unit_id, meter_type,
        consumption, reading_date, created_at)
      VALUES (v_s, v_r, v_m, v_u.id, 'water', v_c, v_d, v_at);
      UPDATE pg_temp.dvb_meter AS m SET last_id = v_r, last_value = v_val + v_c
      WHERE m.unit_id = v_u.id;
    END LOOP;
  END LOOP;

  -- Distinct occupied, non-scripted flats for the open items at the cap day.
  UPDATE pg_temp.dvb_meter AS m SET pick = x.pick
  FROM (
    SELECT u.id, CASE WHEN row_number() OVER w <= 5 THEN 'pending'
      WHEN row_number() OVER w <= 8 THEN 'admin' ELSE 'rejected' END AS pick
    FROM pg_temp.dvb_u AS u
    WHERE u.occ <> 'vacant' AND u.role IS NULL
    WINDOW w AS (ORDER BY pg_catalog.md5('meter' || u.num))
    ORDER BY pg_catalog.md5('meter' || u.num) LIMIT 9
  ) AS x
  WHERE m.unit_id = x.id;

  FOR v_x IN
    SELECT m.*, u.h, u.num FROM pg_temp.dvb_meter AS m JOIN pg_temp.dvb_u AS u ON u.id = m.unit_id
    WHERE m.pick IS NOT NULL ORDER BY u.num
  LOOP
    IF v_x.pick = 'pending' THEN
      v_at := private.demo_v2_billing_ts(v_cap, '08:10') + ((v_x.h % 90) || ' minutes')::interval;
      INSERT INTO public.metering_readings (society_id, meter_id, unit_id, reading_value,
        reading_date, source, status, client_request_id, created_at, created_by)
      VALUES (v_s, v_x.meter_id, v_x.unit_id, v_x.last_value + 4 + (v_x.h % 3000) / 1000.0,
        v_cap, 'guard', 'pending', gen_random_uuid(), v_at, v_guard);
    ELSIF v_x.pick = 'admin' THEN
      v_c := 6 + (v_x.h % 4000) / 1000.0;
      v_at := private.demo_v2_billing_ts(v_adm_day, '18:20') + ((v_x.h % 40) || ' minutes')::interval;
      INSERT INTO public.metering_readings (society_id, meter_id, unit_id, reading_value,
        reading_date, source, status, previous_reading_id, previous_value, consumption,
        reviewed_at, reviewed_by, client_request_id, created_at, created_by)
      VALUES (v_s, v_x.meter_id, v_x.unit_id, v_x.last_value + v_c, v_adm_day, 'admin',
        'approved', v_x.last_id, v_x.last_value, v_c, v_at, v_adm, gen_random_uuid(), v_at, v_adm)
      RETURNING id INTO v_r;
      INSERT INTO public.metering_charges (society_id, reading_id, meter_id, unit_id, meter_type,
        consumption, reading_date, created_at)
      VALUES (v_s, v_r, v_x.meter_id, v_x.unit_id, 'water', v_c, v_adm_day, v_at);
    ELSE
      v_at := private.demo_v2_billing_ts(v_rej_day, '19:05');
      INSERT INTO public.metering_readings (society_id, meter_id, unit_id, reading_value,
        reading_date, source, status, rejection_reason, reviewed_at, reviewed_by,
        client_request_id, created_at, created_by)
      VALUES (v_s, v_x.meter_id, v_x.unit_id, 102.000, v_rej_day, 'admin', 'rejected',
        'Reading lower than last month; meter photo needed for recheck.',
        v_at + interval '25 minutes', v_adm, gen_random_uuid(), v_at, v_adm);
    END IF;
  END LOOP;

  -- Common-area resources tracked by the guard and housekeeping supervisor.
  v_at := private.demo_v2_billing_ts(v_p6 - 18, '11:30');
  INSERT INTO public.metering_resources (society_id, label, site, resource_kind, source_kind, unit,
    tank_capacity, source_reference, client_request_id, created_at, created_by, updated_at,
    updated_by)
  VALUES (v_s, 'Overhead tank', 'Tower A terrace', 'water', 'meter', 'kilolitre', 60,
    'Level gauge at terrace door', gen_random_uuid(), v_at, v_adm, v_at, v_adm)
  RETURNING id INTO v_tank;
  INSERT INTO public.metering_resources (society_id, label, site, resource_kind, source_kind, unit,
    source_reference, client_request_id, created_at, created_by, updated_at, updated_by)
  VALUES (v_s, 'Water tanker deliveries', 'Main gate', 'tanker', 'supplier', 'kilolitre',
    'Shree Sai Water Suppliers', gen_random_uuid(), v_at + interval '5 minutes', v_adm,
    v_at + interval '5 minutes', v_adm)
  RETURNING id INTO v_tanker;
  INSERT INTO public.metering_resources (society_id, label, site, resource_kind, source_kind, unit,
    source_reference, client_request_id, created_at, created_by, updated_at, updated_by)
  VALUES (v_s, 'DG set diesel', 'Utility block', 'diesel', 'receipt', 'litre',
    'Fuel register at utility block', gen_random_uuid(), v_at + interval '10 minutes', v_adm,
    v_at + interval '10 minutes', v_adm)
  RETURNING id INTO v_dg;
  FOR v_x IN
    SELECT r.id, r.resource_kind, r.source_kind, r.unit, r.created_at
    FROM public.metering_resources AS r WHERE r.society_id = v_s ORDER BY r.created_at
  LOOP
    PERFORM private.demo_v2_audit(v_s, v_adm, 'admin', 'metering.resource.save',
      'metering_resource', v_x.id::text, v_x.created_at,
      jsonb_build_object('resource_kind', v_x.resource_kind, 'source_kind', v_x.source_kind,
        'unit', v_x.unit, 'active', true));
  END LOOP;

  INSERT INTO public.metering_resource_assignments (society_id, resource_id, assignee_id,
    scope_role, client_request_id, created_at, created_by, updated_at, updated_by)
  VALUES
    (v_s, v_tank, v_guard, 'guard', gen_random_uuid(), v_at + interval '20 minutes', v_adm,
      v_at + interval '20 minutes', v_adm),
    (v_s, v_tanker, v_guard, 'guard', gen_random_uuid(), v_at + interval '21 minutes', v_adm,
      v_at + interval '21 minutes', v_adm),
    (v_s, v_dg, v_hk, 'hk_supervisor', gen_random_uuid(), v_at + interval '22 minutes', v_adm,
      v_at + interval '22 minutes', v_adm);
  FOR v_x IN
    SELECT a.id, a.resource_id, a.assignee_id, a.created_at
    FROM public.metering_resource_assignments AS a WHERE a.society_id = v_s ORDER BY a.created_at
  LOOP
    PERFORM private.demo_v2_audit(v_s, v_adm, 'admin', 'metering.resource.assign',
      'metering_resource_assignment', v_x.id::text, v_x.created_at,
      jsonb_build_object('resource_id', v_x.resource_id, 'assignee_id', v_x.assignee_id,
        'active', true));
  END LOOP;

  -- Tanker receipts every ~3 weeks plus monthly tank levels; the newest is still
  -- waiting for review and one receipt was returned for a missing challan.
  v_n := 0;
  v_d := v_p6 + 4;
  WHILE v_d <= v_cap LOOP
    v_n := v_n + 1;
    FOR v_x IN
      SELECT * FROM (VALUES
        (v_tanker, 'receipt', 'event', 10.000 + (v_n % 3) * 2, '10:40'::time,
          'Challan ' || (4100 + v_n)::text),
        (v_tank, 'level', 'instant', 22.000 + (v_n * 7) % 30, '06:15'::time, NULL)
      ) AS t(res, kind, mode, qty, tm, ref)
    LOOP
      v_at := private.demo_v2_billing_ts(v_d, v_x.tm);
      INSERT INTO public.metering_resource_logs (society_id, resource_id, resource_unit,
        entry_kind, measurement_mode, quantity, occurred_at, local_date, status, reference,
        evidence_reference, reviewed_at, reviewed_by, review_version, client_request_id,
        created_at, created_by)
      VALUES (v_s, v_x.res, 'kilolitre', v_x.kind, v_x.mode, v_x.qty, v_at, v_d,
        CASE WHEN v_d + 21 > v_cap THEN 'submitted'
          WHEN v_n = 3 AND v_x.kind = 'receipt' THEN 'returned' ELSE 'confirmed' END,
        CASE WHEN v_n = 3 AND v_x.kind = 'receipt' THEN NULL ELSE v_x.ref END,
        'Guard register page ' || (20 + v_n)::text,
        CASE WHEN v_d + 21 <= v_cap AND NOT (v_n = 3 AND v_x.kind = 'receipt')
          THEN v_at + interval '1 day' END,
        CASE WHEN v_d + 21 <= v_cap AND NOT (v_n = 3 AND v_x.kind = 'receipt') THEN v_adm END,
        CASE WHEN v_d + 21 <= v_cap AND NOT (v_n = 3 AND v_x.kind = 'receipt') THEN 1 END,
        gen_random_uuid(), v_at + interval '5 minutes', v_guard)
      RETURNING id INTO v_log;
      PERFORM private.demo_v2_audit(v_s, v_guard, 'guard', 'metering.resource_log.save',
        'metering_resource_log', v_log::text, v_at + interval '5 minutes',
        jsonb_build_object('resource_id', v_x.res, 'entry_kind', v_x.kind, 'quantity', v_x.qty,
          'status', 'submitted'));
      IF v_d + 21 <= v_cap THEN
        INSERT INTO public.metering_resource_reviews (society_id, log_id, decision, reason,
          source_version, actor_id, created_at, request_id)
        VALUES (v_s, v_log,
          CASE WHEN v_n = 3 AND v_x.kind = 'receipt' THEN 'return' ELSE 'confirm' END,
          CASE WHEN v_n = 3 AND v_x.kind = 'receipt'
            THEN 'Challan number missing; attach the supplier slip.' END,
          0, v_adm, v_at + interval '1 day', 'demo-v2-mlog-' || v_log::text);
        PERFORM private.demo_v2_audit(v_s, v_adm, 'admin', 'metering.resource_log.review',
          'metering_resource_log', v_log::text, v_at + interval '1 day',
          jsonb_build_object('decision',
            CASE WHEN v_n = 3 AND v_x.kind = 'receipt' THEN 'return' ELSE 'confirm' END));
      END IF;
    END LOOP;
    v_d := v_d + 21;
  END LOOP;

  -- Seasonal templates, checks for the housekeeping supervisor, and findings.
  v_at := private.demo_v2_billing_ts(v_p6 - 15, '12:00');
  FOR v_x IN
    SELECT * FROM (VALUES
      ('monsoon', 'Pre-monsoon terrace and drain check',
        'Clear terrace outlets, check rain-water pipes and note any seepage near the lift shafts.'),
      ('tank', 'Overhead tank cleaning check',
        'Inspect the overhead tank for sediment, check the float valve and record the last cleaning date.'),
      ('summer', 'Summer water-saving check',
        'Check common taps, garden sprinklers and car-wash points for leaks before peak summer.'),
      ('safety', 'DG room safety check',
        'Confirm the fire extinguisher is in date, the room is dry and diesel is stored in closed cans.')
    ) AS t(kind, title, instr)
  LOOP
    INSERT INTO public.metering_seasonal_templates (society_id, template_kind, title,
      instructions, client_request_id, created_at, created_by, updated_at, updated_by)
    VALUES (v_s, v_x.kind, v_x.title, v_x.instr, gen_random_uuid(), v_at, v_adm, v_at, v_adm)
    RETURNING id INTO v_chk;
    v_tpl := v_tpl || jsonb_build_object(v_x.kind, v_chk);
    PERFORM private.demo_v2_audit(v_s, v_adm, 'admin', 'metering.seasonal_template.save',
      'metering_seasonal_template', v_chk::text, v_at,
      jsonb_build_object('template_kind', v_x.kind, 'active', true));
    v_at := v_at + interval '3 minutes';
  END LOOP;

  FOR v_x IN
    SELECT * FROM (VALUES
      ('monsoon', NULL::uuid, v_p6 + 10, v_p6 + 20, 'closed', 'clear',
        'All six terrace outlets cleared; no seepage seen near the lift shafts.',
        'Housekeeping register p. 14, photos 1-6', NULL::text),
      ('tank', v_tank, greatest(v_cap - 12, v_p6 + 30), greatest(v_cap - 5, v_p6 + 31), 'submitted',
        'needs_followup',
        'Sediment layer at the tank bottom and the float valve keeps dripping after the tank is full.',
        'Photos TK-1 to TK-4 shared on the committee group', NULL),
      ('summer', NULL, greatest(v_cap - 40, v_p6 + 25), greatest(v_cap - 30, v_p6 + 26), 'returned',
        'clear', 'Common taps checked; no leaks found.', 'Checklist sheet',
        'Tower B taps are not covered; please check them too.'),
      ('safety', v_dg, v_cap + 14, NULL, 'assigned', NULL, NULL, NULL, NULL),
      ('monsoon', NULL, v_p6 + 45, NULL, 'cancelled', NULL, NULL, NULL, NULL)
    ) AS t(kind, res, due, done, st, result, note, ev, reason)
  LOOP
    v_at := private.demo_v2_billing_ts(least(v_x.due - 10, v_cap), '10:15');
    INSERT INTO public.metering_seasonal_checks (society_id, template_id, resource_id,
      assignee_id, title, instructions, due_date, status, assigned_at, closed_at, version,
      client_request_id, created_by, updated_at, updated_by)
    SELECT v_s, t.id, v_x.res, v_hk, t.title, t.instructions, v_x.due, v_x.st, v_at,
      CASE WHEN v_x.st = 'closed' THEN private.demo_v2_billing_ts(v_x.done + 1, '16:00')
        WHEN v_x.st = 'cancelled' THEN v_at + interval '2 days' END,
      CASE v_x.st WHEN 'assigned' THEN 1 WHEN 'submitted' THEN 2 WHEN 'cancelled' THEN 2 ELSE 3 END,
      gen_random_uuid(), v_adm,
      CASE WHEN v_x.st = 'assigned' THEN v_at
        WHEN v_x.st = 'cancelled' THEN v_at + interval '2 days'
        WHEN v_x.st = 'submitted' THEN private.demo_v2_billing_ts(v_x.done, '15:00')
        ELSE private.demo_v2_billing_ts(v_x.done + 1, '16:00') END,
      CASE WHEN v_x.st = 'submitted' THEN v_hk ELSE v_adm END
    FROM public.metering_seasonal_templates AS t
    WHERE t.id = (v_tpl ->> v_x.kind)::uuid
    RETURNING id INTO v_chk;
    PERFORM private.demo_v2_audit(v_s, v_adm, 'admin', 'metering.seasonal_check.assign',
      'metering_seasonal_check', v_chk::text, v_at,
      jsonb_build_object('template_id', (v_tpl ->> v_x.kind)::uuid, 'assignee_id', v_hk,
        'due_date', v_x.due));
    IF v_x.result IS NOT NULL THEN
      INSERT INTO public.metering_findings (society_id, check_id, submitted_by, result, note,
        evidence_reference, status, review_reason, reviewed_at, reviewed_by, client_request_id,
        created_at)
      VALUES (v_s, v_chk, v_hk, v_x.result, v_x.note, v_x.ev,
        CASE v_x.st WHEN 'closed' THEN 'confirmed' WHEN 'returned' THEN 'returned'
          ELSE 'submitted' END,
        v_x.reason,
        CASE WHEN v_x.st <> 'submitted' THEN private.demo_v2_billing_ts(v_x.done + 1, '16:00') END,
        CASE WHEN v_x.st <> 'submitted' THEN v_adm END,
        gen_random_uuid(), private.demo_v2_billing_ts(v_x.done, '15:00'))
      RETURNING id INTO v_fnd;
      PERFORM private.demo_v2_audit(v_s, v_hk, 'hk_supervisor', 'metering.finding.submit',
        'metering_finding', v_fnd::text, private.demo_v2_billing_ts(v_x.done, '15:00'),
        jsonb_build_object('check_id', v_chk, 'result', v_x.result));
      IF v_x.st <> 'submitted' THEN
        PERFORM private.demo_v2_audit(v_s, v_adm, 'admin', 'metering.finding.review',
          'metering_finding', v_fnd::text, private.demo_v2_billing_ts(v_x.done + 1, '16:00'),
          jsonb_build_object('decision', CASE WHEN v_x.st = 'closed' THEN 'confirm' ELSE 'return' END));
      END IF;
    END IF;
  END LOOP;
END;
$$;
REVOKE ALL ON FUNCTION private.demo_v2_billing_metering(jsonb, date)
  FROM PUBLIC, anon, authenticated, service_role;

-- Maintenance planning for next financial year (Green Meadows): approved
-- budget, an adopted comparison carried through approval, dated rates,
-- communication and one explicit return, plus a second comparison with two
-- unapproved revisions. Uses the app RPCs so allocations match exactly.
CREATE FUNCTION private.demo_v2_billing_scenarios(p_ctx jsonb, p_reset_day date)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
#variable_conflict use_variable
DECLARE
  v_s uuid := (p_ctx ->> 'societyId')::uuid;
  v_adm uuid := (p_ctx -> 'admin' ->> 'userId')::uuid;
  v_today date;
  v_cap date;
  v_fy integer;
  v_lines jsonb;
  v_heads jsonb;
  v_months jsonb;
  v_budget uuid;
  v_bver integer;
  v_maint uuid := (SELECT c.id FROM pg_temp.dvb_ct AS c WHERE c.code = 'maint');
  v_sink uuid := (SELECT c.id FROM pg_temp.dvb_ct AS c WHERE c.code = 'sink');
  v_repair uuid := (SELECT c.id FROM pg_temp.dvb_ct AS c WHERE c.code = 'repair');
  v_v1 uuid;
  v_b1 uuid;
  v_b2 uuid;
  v_scn uuid;
  v_comm uuid;
  v_aud jsonb;
  v_units integer;
  v_house integer;
BEGIN
  v_today := private.billing_society_today(v_s);
  v_cap := least(p_reset_day, v_today);
  v_fy := extract(year FROM v_today)::integer
    - CASE WHEN extract(month FROM v_today) < 4 THEN 1 ELSE 0 END + 1;
  SELECT jsonb_agg(to_char(m, 'YYYY-MM-DD') ORDER BY m) INTO v_months
  FROM generate_series(make_date(v_fy, 4, 1), make_date(v_fy + 1, 3, 1), interval '1 month') AS m;

  SELECT jsonb_agg(jsonb_build_object('category_id', c.id::text, 'income_type', '',
      'phasing', CASE WHEN c.name IN ('Insurance & taxes', 'Events') THEN 'quarterly'
        ELSE 'equal_monthly' END,
      'annual_paise', x.rupees * 100, 'month_paise', to_jsonb(private.expense_budget_spread(
        x.rupees * 100, CASE WHEN c.name IN ('Insurance & taxes', 'Events') THEN 'quarterly'
          ELSE 'equal_monthly' END, NULL))) ORDER BY c.name),
    jsonb_agg(jsonb_build_object('category_id', c.id::text, 'income_type', NULL,
      'recovery', CASE c.name WHEN 'Other' THEN 'none' WHEN 'Events' THEN 'partial' ELSE 'full' END,
      'recoverable_paise', CASE WHEN c.name = 'Events' THEN 9000000 END) ORDER BY c.name)
  INTO v_lines, v_heads
  FROM public.expense_categories AS c
  JOIN (VALUES ('Repairs', 600000), ('Utilities', 960000), ('Staff', 1440000),
      ('Housekeeping', 720000), ('Security', 1080000), ('AMC', 360000),
      ('Insurance & taxes', 240000), ('Administration', 120000), ('Events', 180000),
      ('Other', 60000)) AS x(name, rupees) ON x.name = c.name
  WHERE c.society_id = v_s;
  IF v_lines IS NULL OR jsonb_array_length(v_lines) <> (
    SELECT count(*) FROM public.expense_categories AS c WHERE c.society_id = v_s
  ) THEN
    RAISE EXCEPTION 'demo_v2_billing_scenarios: expected the ten Green Meadows expense categories';
  END IF;

  v_budget := public.expense_budget_save_draft(v_s, v_fy, v_lines, NULL, NULL, NULL,
    gen_random_uuid(), 'demo-v2-budget-draft');
  SELECT b.version INTO v_bver FROM public.expense_budgets AS b WHERE b.id = v_budget;
  PERFORM public.expense_budget_approve(v_s, v_budget, 'general_body', v_cap - 6, NULL, NULL,
    'Adopted at the special general body meeting.', v_bver, gen_random_uuid(),
    'demo-v2-budget-approve');
  SELECT b.version INTO v_bver FROM public.expense_budgets AS b WHERE b.id = v_budget;

  -- Committee proposal: recovery 56,10,000 + reserve 5,00,000.
  v_v1 := public.maintenance_scenario_save(v_s, v_fy, jsonb_build_object(
    'budget_id', v_budget, 'expected_budget_version', v_bver,
    'name', 'Committee proposal ' || v_fy || '-' || right((v_fy + 1)::text, 2),
    'heads', v_heads, 'months', v_months,
    'reserve', jsonb_build_object('amount_paise', 50000000, 'reference', 'Lift replacement reserve'),
    'charges', jsonb_build_array(
      jsonb_build_object('charge_type_id', v_maint, 'method', 'equal', 'target_paise', 455000000,
        'gap_funding', jsonb_build_object('amount_paise', 0), 'exempt_unit_ids', '[]'::jsonb,
        'custom_amounts', '[]'::jsonb),
      jsonb_build_object('charge_type_id', v_sink, 'method', 'equal', 'target_paise', 96000000,
        'gap_funding', jsonb_build_object('amount_paise', 0), 'exempt_unit_ids', '[]'::jsonb,
        'custom_amounts', '[]'::jsonb),
      jsonb_build_object('charge_type_id', v_repair, 'method', 'equal', 'target_paise', 60000000,
        'gap_funding', jsonb_build_object('amount_paise', 0), 'exempt_unit_ids', '[]'::jsonb,
        'custom_amounts', '[]'::jsonb))
  ), NULL, gen_random_uuid(), 'demo-v2-maint-save-1');
  PERFORM public.expense_record_maintenance_approval(v_s, v_v1, v_cap - 4,
    'SGM resolution 4/' || v_fy, gen_random_uuid(), 'demo-v2-maint-approve-1');
  PERFORM public.billing_prepare_maintenance_schedule(v_s, v_v1, jsonb_build_array(
    jsonb_build_object('charge_type_id', v_maint, 'months', v_months),
    jsonb_build_object('charge_type_id', v_sink, 'months', v_months),
    jsonb_build_object('charge_type_id', v_repair, 'months', v_months)
  ), 'demo-v2-maint-prepare-1');

  BEGIN
    PERFORM public.billing_communicate_maintenance_schedule(v_s, v_v1, 'external', v_cap - 3,
      'Notice board circular MC/' || v_fy || '/14', gen_random_uuid(), 'demo-v2-maint-notice-1');
  EXCEPTION WHEN sqlstate '22023' THEN
    -- The RPC requires every active flat to have a household, so it always
    -- refuses while any flat is vacant; record the same row the RPC would write.
    SELECT coalesce(jsonb_agg(jsonb_build_object('unit_id', a.unit_id,
        'unit_number', a.unit_number, 'membership_id', a.membership_id, 'user_id', a.user_id)
        ORDER BY a.unit_number, a.unit_id, a.membership_id, a.user_id), '[]'::jsonb),
      count(DISTINCT a.unit_id)::integer, count(DISTINCT a.user_id)::integer
    INTO v_aud, v_units, v_house
    FROM (
      SELECT DISTINCT u.id AS unit_id, u.number AS unit_number, m.id AS membership_id, m.user_id
      FROM public.units AS u
      JOIN public.unit_occupants AS o ON o.society_id = u.society_id AND o.unit_id = u.id
        AND o.status = 'active'
      JOIN public.memberships AS m ON m.society_id = o.society_id AND m.id = o.membership_id
        AND m.status = 'active' AND m.user_id IS NOT NULL
      WHERE u.society_id = v_s AND u.active
    ) AS a;
    INSERT INTO public.billing_maintenance_communications (society_id, scenario_version_id,
      channel, announced_on, external_reference, audience, affected_unit_count, household_count,
      confirmed_by, client_request_id, request_id)
    VALUES (v_s, v_v1, 'external', v_cap - 3, 'Notice board circular MC/' || v_fy || '/14', v_aud,
      v_units, v_house, v_adm, gen_random_uuid(), 'demo-v2-maint-notice-1')
    RETURNING id INTO v_comm;
    UPDATE public.billing_maintenance_schedules AS s SET status = 'active', activated_at = now()
    WHERE s.society_id = v_s AND s.scenario_version_id = v_v1 AND s.status = 'prepared';
    INSERT INTO public.audit_logs (society_id, actor_id, actor_role, action, entity_type,
      entity_id, "after", request_id)
    VALUES (v_s, v_adm, 'admin', 'billing.maintenance.communicate',
      'billing_maintenance_communication', v_comm::text,
      jsonb_build_object('channel', 'external', 'affected_units', v_units, 'households', v_house),
      'demo-v2-maint-notice-1');
  END;

  PERFORM public.billing_return_maintenance_to_setup(v_s, v_v1, v_repair, 'external', v_cap - 1,
    'Committee kept the repair fund at 10% of maintenance', gen_random_uuid(),
    'demo-v2-maint-return-1');

  -- Alternative still under discussion: lower reserve, then Events not recovered.
  v_b1 := public.maintenance_scenario_save(v_s, v_fy, jsonb_build_object(
    'budget_id', v_budget, 'expected_budget_version', v_bver, 'name', 'Lower reserve option',
    'heads', v_heads, 'months', v_months,
    'reserve', jsonb_build_object('amount_paise', 20000000, 'reference', 'Lift replacement reserve'),
    'charges', jsonb_build_array(
      jsonb_build_object('charge_type_id', v_maint, 'method', 'equal', 'target_paise', 425000000,
        'gap_funding', jsonb_build_object('amount_paise', 0)),
      jsonb_build_object('charge_type_id', v_sink, 'method', 'equal', 'target_paise', 96000000,
        'gap_funding', jsonb_build_object('amount_paise', 0)),
      jsonb_build_object('charge_type_id', v_repair, 'method', 'equal', 'target_paise', 60000000,
        'gap_funding', jsonb_build_object('amount_paise', 0)))
  ), NULL, gen_random_uuid(), 'demo-v2-maint-save-2');
  SELECT v.scenario_id INTO v_scn FROM public.maintenance_scenario_versions AS v WHERE v.id = v_b1;
  v_b2 := public.maintenance_scenario_save(v_s, v_fy, jsonb_build_object(
    'scenario_id', v_scn,
    'budget_id', v_budget, 'expected_budget_version', v_bver, 'name', 'Lower reserve option',
    'heads', (SELECT jsonb_agg(CASE WHEN h ->> 'recovery' = 'partial'
        THEN h || jsonb_build_object('recovery', 'none', 'recoverable_paise', NULL) ELSE h END)
      FROM jsonb_array_elements(v_heads) AS h),
    'months', v_months,
    'reserve', jsonb_build_object('amount_paise', 20000000, 'reference', 'Lift replacement reserve'),
    'charges', jsonb_build_array(
      jsonb_build_object('charge_type_id', v_maint, 'method', 'equal', 'target_paise', 416000000,
        'gap_funding', jsonb_build_object('amount_paise', 0)),
      jsonb_build_object('charge_type_id', v_sink, 'method', 'equal', 'target_paise', 96000000,
        'gap_funding', jsonb_build_object('amount_paise', 0)),
      jsonb_build_object('charge_type_id', v_repair, 'method', 'equal', 'target_paise', 60000000,
        'gap_funding', jsonb_build_object('amount_paise', 0)))
  ), 1, gen_random_uuid(), 'demo-v2-maint-save-3');
END;
$$;
REVOKE ALL ON FUNCTION private.demo_v2_billing_scenarios(jsonb, date)
  FROM PUBLIC, anon, authenticated, service_role;
