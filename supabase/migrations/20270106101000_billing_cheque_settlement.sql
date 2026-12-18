-- P76C: record deposit attempts, actual bank outcomes and one eventual clearance.
CREATE FUNCTION private.billing_cheque_payment_guard()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF NEW.mode = 'cheque'
    AND coalesce(current_setting('homeish.billing_cheque_clearance', true), '') <> 'on'
  THEN
    RAISE EXCEPTION 'New cheques must be received and cleared through the cheque workflow.'
      USING ERRCODE = '22023';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION private.billing_cheque_payment_guard()
  FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER billing_cheque_payment_cutover
  BEFORE INSERT ON public.billing_payments
  FOR EACH ROW EXECUTE FUNCTION private.billing_cheque_payment_guard();

CREATE FUNCTION public.billing_cheque_record_deposit(
  p_society_id uuid,
  p_cheque_id uuid,
  p_deposit_on date,
  p_previous_attempt_id uuid,
  p_expected_version integer,
  p_client_request_id uuid,
  p_request_id text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  cheque public.billing_cheques;
  deposit_event public.billing_cheque_events;
  previous public.billing_cheque_events;
  attempt integer;
BEGIN
  IF NOT private.module_enabled(p_society_id, 'billing')
    OR NOT private.has_role(p_society_id, ARRAY['admin']::text[])
    OR NOT private.society_writable(p_society_id)
  THEN
    RAISE EXCEPTION 'Billing administrator access is required.'
      USING ERRCODE = '42501';
  END IF;
  SELECT * INTO cheque FROM public.billing_cheques
  WHERE society_id = p_society_id AND id = p_cheque_id FOR UPDATE;
  IF cheque.version <> p_expected_version
    OR cheque.state NOT IN ('received', 'deposited', 'awaiting_bank_check')
    OR (p_deposit_on IS NOT NULL AND (
      p_deposit_on < cheque.handover_on
      OR p_deposit_on > private.billing_society_today(p_society_id)
    ))
  THEN
    RAISE EXCEPTION 'The cheque cannot be deposited in this state.'
      USING ERRCODE = '23505';
  END IF;
  IF p_previous_attempt_id IS NOT NULL THEN
    SELECT * INTO previous FROM public.billing_cheque_events
    WHERE society_id = p_society_id
      AND id = p_previous_attempt_id
      AND cheque_id = cheque.id
      AND event_type = 'deposit';
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Choose the previous failed deposit attempt.'
        USING ERRCODE = 'P0002';
    END IF;
  END IF;
  SELECT coalesce(max(attempt_event.attempt_no), 0) + 1 INTO attempt
  FROM public.billing_cheque_events attempt_event
  WHERE attempt_event.society_id = p_society_id
    AND attempt_event.cheque_id = cheque.id
    AND attempt_event.event_type = 'deposit';
  INSERT INTO public.billing_cheque_events (
    society_id, cheque_id, event_type, event_on, attempt_no,
    previous_attempt_id, actor_id, client_request_id
  ) VALUES (
    p_society_id, cheque.id, 'deposit', p_deposit_on, attempt,
    p_previous_attempt_id, auth.uid(), p_client_request_id
  ) RETURNING * INTO deposit_event;
  UPDATE public.billing_cheques
  SET state = 'deposited', version = version + 1
  WHERE society_id = p_society_id AND id = cheque.id
  RETURNING * INTO cheque;
  RETURN jsonb_build_object(
    'cheque', to_jsonb(cheque), 'deposit_attempt_id', deposit_event.id,
    'deposit_date_unknown', p_deposit_on IS NULL
  );
END;
$$;

CREATE FUNCTION public.billing_cheque_review_return(
  p_society_id uuid,
  p_cheque_id uuid,
  p_bank_return_on date,
  p_bank_reason text,
  p_bank_reason_code text,
  p_bank_reference text,
  p_responsibility text,
  p_admin_reason text,
  p_evidence_reference text,
  p_expected_version integer,
  p_client_request_id uuid,
  p_request_id text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  cheque public.billing_cheques;
BEGIN
  IF NOT private.module_enabled(p_society_id, 'billing')
    OR NOT private.has_role(p_society_id, ARRAY['admin']::text[])
    OR NOT private.society_writable(p_society_id)
    OR p_responsibility NOT IN ('payer', 'technical', 'society_delay', 'unclear')
  THEN
    RAISE EXCEPTION 'Billing administrator access is required.'
      USING ERRCODE = '42501';
  END IF;
  SELECT * INTO cheque FROM public.billing_cheques
  WHERE society_id = p_society_id AND id = p_cheque_id FOR UPDATE;
  IF cheque.version <> p_expected_version
    OR cheque.state NOT IN ('deposited', 'awaiting_bank_check')
    OR p_bank_return_on IS NULL
    OR p_bank_return_on < cheque.handover_on
    OR p_bank_return_on > private.billing_society_today(p_society_id)
    OR char_length(btrim(p_bank_reason)) NOT BETWEEN 2 AND 500
    OR char_length(btrim(p_admin_reason)) NOT BETWEEN 2 AND 1000
    OR char_length(btrim(p_evidence_reference)) NOT BETWEEN 1 AND 200
  THEN
    RAISE EXCEPTION 'Check the return evidence and responsibility.'
      USING ERRCODE = '23505';
  END IF;
  IF cheque.payment_id IS NOT NULL THEN
    RAISE EXCEPTION 'Use a payment correction for a cleared cheque return.'
      USING ERRCODE = '23505';
  END IF;
  INSERT INTO public.billing_cheque_events (
    society_id, cheque_id, event_type, event_on, bank_reason,
    bank_reason_code, bank_reference, responsibility, note,
    evidence_reference, actor_id, client_request_id
  ) VALUES (
    p_society_id, cheque.id, 'returned', p_bank_return_on,
    btrim(p_bank_reason), nullif(btrim(p_bank_reason_code), ''),
    nullif(btrim(p_bank_reference), ''), p_responsibility,
    btrim(p_admin_reason), btrim(p_evidence_reference), auth.uid(),
    p_client_request_id
  );
  UPDATE public.billing_cheques
  SET state = CASE
        WHEN p_responsibility IN ('technical', 'society_delay') THEN 'received'
        WHEN p_responsibility = 'unclear' THEN 'awaiting_bank_check'
        ELSE 'ended'
      END,
      outcome_reason = CASE
        WHEN p_responsibility = 'payer' THEN btrim(p_admin_reason)
        ELSE NULL
      END,
      outcome_evidence = btrim(p_evidence_reference),
      version = version + 1
  WHERE society_id = p_society_id AND id = cheque.id
  RETURNING * INTO cheque;
  IF p_responsibility = 'payer' THEN
    UPDATE public.billing_cheque_coverage
    SET ended_at = clock_timestamp()
    WHERE society_id = p_society_id AND cheque_id = cheque.id
      AND ended_at IS NULL;
  END IF;
  RETURN to_jsonb(cheque);
END;
$$;

CREATE FUNCTION public.billing_cheque_replacement_request(
  p_society_id uuid,
  p_cheque_id uuid,
  p_reason text,
  p_evidence_reference text,
  p_deadline date,
  p_expected_version integer,
  p_client_request_id uuid,
  p_request_id text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  cheque public.billing_cheques;
BEGIN
  IF NOT private.module_enabled(p_society_id, 'billing')
    OR NOT private.has_role(p_society_id, ARRAY['admin']::text[])
    OR NOT private.society_writable(p_society_id)
  THEN
    RAISE EXCEPTION 'Billing administrator access is required.'
      USING ERRCODE = '42501';
  END IF;
  SELECT * INTO cheque FROM public.billing_cheques
  WHERE society_id = p_society_id AND id = p_cheque_id FOR UPDATE;
  IF cheque.version <> p_expected_version
    OR cheque.state NOT IN ('received', 'awaiting_bank_check')
    OR p_deadline IS NULL
    OR p_deadline <= private.billing_society_today(p_society_id)
    OR char_length(btrim(p_reason)) NOT BETWEEN 2 AND 1000
    OR char_length(btrim(p_evidence_reference)) NOT BETWEEN 1 AND 200
  THEN
    RAISE EXCEPTION 'Enter a future replacement deadline and evidence.'
      USING ERRCODE = '22023';
  END IF;
  UPDATE public.billing_cheques
  SET replacement_deadline = p_deadline,
      replacement_notice_sent_at = clock_timestamp(),
      version = version + 1
  WHERE society_id = p_society_id AND id = cheque.id
  RETURNING * INTO cheque;
  INSERT INTO public.billing_cheque_events (
    society_id, cheque_id, event_type, event_on, responsibility,
    note, evidence_reference, actor_id, client_request_id
  ) VALUES (
    p_society_id, cheque.id, 'replacement_requested', p_deadline,
    'society_delay', btrim(p_reason), btrim(p_evidence_reference),
    auth.uid(), p_client_request_id
  );
  PERFORM private.billing_notify_unit(
    p_society_id, cheque.unit_id, 'billing_cheque_replacement',
    'Replacement cheque needed',
    'The society recorded a replacement deadline. View Billing for the protected amount.',
    'billing_cheque', cheque.id, p_request_id
  );
  RETURN to_jsonb(cheque);
END;
$$;

CREATE FUNCTION public.billing_cheque_clearance_preview(
  p_society_id uuid,
  p_cheque_id uuid,
  p_bank_credit_on date
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  cheque public.billing_cheques;
BEGIN
  IF NOT private.module_enabled(p_society_id, 'billing')
    OR NOT private.has_role(p_society_id, ARRAY['admin', 'committee']::text[])
  THEN
    RAISE EXCEPTION 'Billing review access is required.'
      USING ERRCODE = '42501';
  END IF;
  SELECT * INTO cheque FROM public.billing_cheques
  WHERE society_id = p_society_id AND id = p_cheque_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Cheque not found.' USING ERRCODE = 'P0002'; END IF;
  RETURN jsonb_build_object(
    'cheque_id', cheque.id,
    'version', cheque.version,
    'amount_paise', cheque.amount_paise,
    'bank_credit_on', p_bank_credit_on,
    'deposit_date_known', EXISTS (
      SELECT 1 FROM public.billing_cheque_events event
      WHERE event.society_id = cheque.society_id
        AND event.cheque_id = cheque.id
        AND event.event_type = 'deposit'
        AND event.event_on IS NOT NULL
    ),
    'can_clear', cheque.payment_id IS NULL
      AND cheque.state IN ('received', 'deposited', 'awaiting_bank_check')
      AND p_bank_credit_on IS NOT NULL
      AND p_bank_credit_on >= cheque.handover_on
      AND p_bank_credit_on <= private.billing_society_today(p_society_id),
    'overlapping_allocations', coalesce((
      SELECT sum(least(
        payment.amount_paise,
        bill.total_paise - bill.paid_paise - bill.waived_paise
      ))
      FROM public.billing_payments payment
      JOIN public.billing_payment_allocations allocation
        ON allocation.society_id = payment.society_id
        AND allocation.payment_id = payment.id
      JOIN public.billing_bills bill
        ON bill.society_id = allocation.society_id
        AND bill.id = allocation.bill_id
      WHERE payment.society_id = cheque.society_id
        AND payment.unit_id = cheque.unit_id
        AND payment.status = 'confirmed'
        AND payment.paid_on >= cheque.handover_on
    ), 0)::bigint,
    'coverage', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'bill_id', coverage.bill_id,
        'protected_paise', coverage.protected_paise,
        'due_on', coverage.due_on
      ) ORDER BY coverage.due_on, coverage.bill_id)
      FROM public.billing_cheque_coverage coverage
      WHERE coverage.society_id = cheque.society_id
        AND coverage.cheque_id = cheque.id
        AND coverage.ended_at IS NULL
    ), '[]'::jsonb)
  );
END;
$$;

CREATE FUNCTION public.billing_cheque_clear(
  p_society_id uuid,
  p_cheque_id uuid,
  p_bank_credit_on date,
  p_evidence_reference text,
  p_expected_version integer,
  p_client_request_id uuid,
  p_request_id text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  cheque public.billing_cheques;
  preview jsonb;
  payment public.billing_payments;
  result jsonb;
BEGIN
  IF NOT private.module_enabled(p_society_id, 'billing')
    OR NOT private.has_role(p_society_id, ARRAY['admin']::text[])
    OR NOT private.society_writable(p_society_id)
  THEN
    RAISE EXCEPTION 'Billing administrator access is required.'
      USING ERRCODE = '42501';
  END IF;
  IF char_length(btrim(p_evidence_reference)) NOT BETWEEN 1 AND 200 THEN
    RAISE EXCEPTION 'Enter the bank evidence reference.' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO cheque FROM public.billing_cheques
  WHERE society_id = p_society_id AND id = p_cheque_id FOR UPDATE;
  IF cheque.version <> p_expected_version THEN
    RAISE EXCEPTION 'The cheque changed.' USING ERRCODE = '23505';
  END IF;
  preview := public.billing_cheque_clearance_preview(
    p_society_id, p_cheque_id, p_bank_credit_on
  );
  IF (preview ->> 'can_clear')::boolean IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'The cheque is not ready for bank-confirmed clearance.'
      USING ERRCODE = '23505';
  END IF;
  PERFORM set_config('homeish.billing_cheque_clearance', 'on', true);
  INSERT INTO public.billing_payments (
    society_id, unit_id, amount_paise, mode, source, reference, paid_on,
    status, submitted_by, client_request_id, created_by
  ) VALUES (
    p_society_id, cheque.unit_id, cheque.amount_paise, 'cheque',
    'admin_recorded', upper(cheque.cheque_number), p_bank_credit_on,
    'awaiting_confirmation', auth.uid(), p_client_request_id, auth.uid()
  ) RETURNING * INTO payment;
  PERFORM set_config('homeish.billing_cheque_clearance', '', true);
  result := private.billing_payment_apply(
    p_society_id, payment.id, NULL, p_request_id
  );
  UPDATE public.billing_cheques
  SET state = 'cleared', payment_id = payment.id, version = version + 1
  WHERE society_id = p_society_id AND id = cheque.id
  RETURNING * INTO cheque;
  UPDATE public.billing_cheque_coverage
  SET ended_at = clock_timestamp()
  WHERE society_id = p_society_id AND cheque_id = cheque.id AND ended_at IS NULL;
  INSERT INTO public.billing_cheque_events (
    society_id, cheque_id, event_type, event_on, note,
    evidence_reference, actor_id, client_request_id
  ) VALUES (
    p_society_id, cheque.id, 'cleared', p_bank_credit_on,
    CASE WHEN (preview ->> 'deposit_date_known')::boolean
      THEN 'Bank credit confirmed.' ELSE 'Bank credit confirmed; deposit date needs follow-up.'
    END,
    btrim(p_evidence_reference), auth.uid(), p_client_request_id
  );
  RETURN jsonb_build_object('cheque', to_jsonb(cheque), 'payment', result);
END;
$$;

REVOKE ALL ON FUNCTION
  public.billing_cheque_record_deposit(uuid, uuid, date, uuid, integer, uuid, text),
  public.billing_cheque_review_return(uuid, uuid, date, text, text, text, text, text, text, integer, uuid, text),
  public.billing_cheque_replacement_request(uuid, uuid, text, text, date, integer, uuid, text),
  public.billing_cheque_clearance_preview(uuid, uuid, date),
  public.billing_cheque_clear(uuid, uuid, date, text, integer, uuid, text)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION
  public.billing_cheque_record_deposit(uuid, uuid, date, uuid, integer, uuid, text),
  public.billing_cheque_review_return(uuid, uuid, date, text, text, text, text, text, text, integer, uuid, text),
  public.billing_cheque_replacement_request(uuid, uuid, text, text, date, integer, uuid, text),
  public.billing_cheque_clearance_preview(uuid, uuid, date),
  public.billing_cheque_clear(uuid, uuid, date, text, integer, uuid, text)
  TO authenticated;
