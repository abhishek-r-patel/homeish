-- P76D: optional independent review around the existing waiver/cancellation.
CREATE OR REPLACE FUNCTION private.billing_settings_valid(p_settings jsonb)
RETURNS boolean
LANGUAGE plpgsql
IMMUTABLE
SET search_path = ''
AS $$
DECLARE
  item record;
  fee jsonb := p_settings->'late_fee';
  reminders jsonb := p_settings->'reminders';
BEGIN
  IF p_settings IS NULL OR jsonb_typeof(p_settings) <> 'object' THEN
    RETURN false;
  END IF;
  FOR item IN SELECT key, value FROM jsonb_each(p_settings) LOOP
    IF item.key = 'due_day_of_month' THEN
      IF NOT (
        (jsonb_typeof(item.value) = 'number'
          AND item.value::text ~ '^[0-9]+$'
          AND item.value::numeric BETWEEN 1 AND 31)
        OR item.value = '"last_day"'::jsonb
      ) THEN RETURN false; END IF;
    ELSIF item.key = 'rounding' THEN
      IF item.value NOT IN ('"rupee"'::jsonb, '"paise"'::jsonb) THEN
        RETURN false;
      END IF;
    ELSIF item.key IN ('grace_days', 'pending_confirmation_alert_days') THEN
      IF jsonb_typeof(item.value) <> 'number'
        OR item.value::text !~ '^[0-9]+$'
        OR item.value::numeric > 2147483647
        OR (item.key = 'pending_confirmation_alert_days'
          AND item.value::numeric < 1)
      THEN RETURN false; END IF;
    ELSIF item.key IN (
      'bill_email_on_publish', 'correction_committee_alert',
      'waiver_committee_approval'
    ) THEN
      IF jsonb_typeof(item.value) <> 'boolean' THEN RETURN false; END IF;
    ELSIF item.key NOT IN ('late_fee', 'reminders') THEN
      RETURN false;
    END IF;
  END LOOP;
  IF fee IS NOT NULL AND fee <> 'null'::jsonb THEN
    IF jsonb_typeof(fee) <> 'object'
      OR NOT (fee ?& ARRAY['type', 'value'])
      OR EXISTS (
        SELECT 1 FROM jsonb_object_keys(fee) AS property(key)
        WHERE key NOT IN ('type', 'value')
      )
      OR fee->>'type' NOT IN ('flat', 'percent')
      OR jsonb_typeof(fee->'value') <> 'number'
      OR (fee->>'value')::numeric <= 0
    THEN RETURN false; END IF;
    IF fee->>'type' = 'flat' AND (
      (fee->>'value') !~ '^[0-9]+$'
      OR (fee->>'value')::numeric > 9007199254740991
    ) THEN RETURN false; END IF;
    IF fee->>'type' = 'percent' AND (
      (fee->>'value')::numeric > 100
      OR (fee->>'value')::numeric * 100 <> trunc((fee->>'value')::numeric * 100)
    ) THEN RETURN false; END IF;
  END IF;
  IF reminders IS NOT NULL THEN
    IF jsonb_typeof(reminders) <> 'object'
      OR NOT (reminders ?& ARRAY['before_due_days', 'on_due', 'overdue_every_days'])
      OR EXISTS (
        SELECT 1 FROM jsonb_object_keys(reminders) AS property(key)
        WHERE key NOT IN ('before_due_days', 'on_due', 'overdue_every_days')
      )
      OR jsonb_typeof(reminders->'on_due') <> 'boolean'
    THEN RETURN false; END IF;
    FOR item IN
      SELECT key, value FROM jsonb_each(reminders) WHERE key <> 'on_due'
    LOOP
      IF jsonb_typeof(item.value) <> 'number'
        OR item.value::text !~ '^[0-9]+$'
        OR item.value::numeric > 2147483647
        OR (item.key = 'overdue_every_days' AND item.value::numeric < 1)
      THEN RETURN false; END IF;
    END LOOP;
  END IF;
  RETURN true;
END;
$$;
REVOKE ALL ON FUNCTION private.billing_settings_valid(jsonb)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.billing_settings_valid(jsonb)
  TO authenticated, service_role;

ALTER FUNCTION public.billing_bill_waive(uuid, uuid, bigint, text, boolean, text)
  RENAME TO billing_bill_waive_p38_direct;
ALTER FUNCTION public.billing_bill_waive_p38_direct(uuid, uuid, bigint, text, boolean, text)
  SET SCHEMA private;
REVOKE ALL ON FUNCTION private.billing_bill_waive_p38_direct(
  uuid, uuid, bigint, text, boolean, text
) FROM PUBLIC, anon, authenticated, service_role;

CREATE TABLE public.billing_waiver_requests (
  id uuid PRIMARY KEY DEFAULT extensions.gen_random_uuid(),
  society_id uuid NOT NULL REFERENCES public.societies (id) ON DELETE RESTRICT,
  bill_id uuid NOT NULL,
  kind text NOT NULL CHECK (kind IN ('waiver', 'cancel')),
  amount_paise bigint NOT NULL CHECK (amount_paise > 0),
  reason text NOT NULL
    CHECK (reason = btrim(reason) AND char_length(reason) BETWEEN 2 AND 500),
  outstanding_paise bigint NOT NULL CHECK (outstanding_paise > 0),
  paid_paise bigint NOT NULL CHECK (paid_paise >= 0),
  waived_paise bigint NOT NULL CHECK (waived_paise >= 0),
  state text NOT NULL DEFAULT 'pending'
    CHECK (state IN ('pending', 'approved', 'rejected', 'withdrawn')),
  proposer_id uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  decided_by uuid REFERENCES public.profiles (id) ON DELETE RESTRICT,
  decided_at timestamptz,
  decision_reason text,
  applied_at timestamptz,
  client_request_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CONSTRAINT billing_waiver_requests_bill_fkey
    FOREIGN KEY (society_id, bill_id)
    REFERENCES public.billing_bills (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT billing_waiver_requests_society_id_id_key
    UNIQUE (society_id, id),
  CONSTRAINT billing_waiver_requests_retry_key
    UNIQUE (society_id, proposer_id, client_request_id),
  CHECK (amount_paise <= outstanding_paise),
  CHECK (kind <> 'cancel' OR (amount_paise = outstanding_paise AND paid_paise = 0)),
  CHECK (
    (state = 'pending' AND decided_by IS NULL AND decided_at IS NULL
      AND decision_reason IS NULL AND applied_at IS NULL)
    OR (state = 'approved' AND decided_by IS NOT NULL AND decided_at IS NOT NULL
      AND applied_at IS NOT NULL)
    OR (state IN ('rejected', 'withdrawn')
      AND decided_by IS NOT NULL AND decided_at IS NOT NULL
      AND char_length(btrim(decision_reason)) BETWEEN 2 AND 500
      AND applied_at IS NULL)
  )
);

CREATE UNIQUE INDEX billing_waiver_requests_pending_bill_key
  ON public.billing_waiver_requests (society_id, bill_id)
  WHERE state = 'pending';
CREATE INDEX billing_waiver_requests_state_idx
  ON public.billing_waiver_requests (society_id, state, created_at);

ALTER TABLE public.billing_waiver_requests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.billing_waiver_requests
  FROM PUBLIC, anon, authenticated, service_role;
CREATE POLICY billing_waiver_requests_no_direct_access
  ON public.billing_waiver_requests FOR ALL TO authenticated
  USING (false) WITH CHECK (false);
CREATE TRIGGER billing_waiver_requests_no_delete
  BEFORE DELETE ON public.billing_waiver_requests
  FOR EACH ROW EXECUTE FUNCTION private.reject_append_only_mutation();

CREATE FUNCTION public.billing_waiver_request(
  p_society_id uuid,
  p_bill_id uuid,
  p_amount_paise bigint,
  p_reason text,
  p_cancel boolean,
  p_expected_outstanding_paise bigint,
  p_client_request_id uuid,
  p_request_id text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  bill public.billing_bills;
  approval_required boolean;
  existing public.billing_waiver_requests;
  saved public.billing_waiver_requests;
  amount bigint;
BEGIN
  IF NOT private.module_enabled(p_society_id, 'billing')
    OR NOT private.has_role(p_society_id, ARRAY['admin']::text[])
    OR NOT private.society_writable(p_society_id)
  THEN
    RAISE EXCEPTION 'Billing administrator access is required.'
      USING ERRCODE = '42501';
  END IF;
  SELECT * INTO existing FROM public.billing_waiver_requests
  WHERE society_id = p_society_id
    AND proposer_id = auth.uid()
    AND client_request_id = p_client_request_id;
  IF FOUND THEN RETURN to_jsonb(existing); END IF;
  SELECT * INTO bill FROM public.billing_bills
  WHERE society_id = p_society_id AND id = p_bill_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Bill not found.' USING ERRCODE = 'P0002'; END IF;
  amount := coalesce(
    p_amount_paise,
    bill.total_paise - bill.paid_paise - bill.waived_paise
  );
  IF p_expected_outstanding_paise IS DISTINCT FROM
      bill.total_paise - bill.paid_paise - bill.waived_paise
    OR amount < 1 OR amount > bill.total_paise - bill.paid_paise - bill.waived_paise
    OR char_length(btrim(p_reason)) NOT BETWEEN 2 AND 500
  THEN
    RAISE EXCEPTION 'The bill balance changed. Refresh the preview.'
      USING ERRCODE = '23505', HINT = 'stale_record';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.billing_waiver_requests request
    WHERE request.society_id = p_society_id
      AND request.bill_id = p_bill_id
      AND request.state = 'pending'
  ) THEN
    RAISE EXCEPTION 'A waiver request is already pending.'
      USING ERRCODE = '23505';
  END IF;
  SELECT coalesce((config.settings ->> 'waiver_committee_approval')::boolean, false)
  INTO approval_required
  FROM public.module_configs config
  WHERE config.society_id = p_society_id
    AND config.module_key = 'billing';
  IF NOT approval_required THEN
    RETURN jsonb_build_object(
      'mode', 'direct',
      'result', private.billing_bill_waive_p38_direct(
        p_society_id, p_bill_id, p_amount_paise, p_reason, p_cancel, p_request_id
      )
    );
  END IF;
  INSERT INTO public.billing_waiver_requests (
    society_id, bill_id, kind, amount_paise, reason, outstanding_paise,
    paid_paise, waived_paise, proposer_id, client_request_id
  ) VALUES (
    p_society_id, p_bill_id,
    CASE WHEN p_cancel THEN 'cancel' ELSE 'waiver' END,
    amount, btrim(p_reason),
    bill.total_paise - bill.paid_paise - bill.waived_paise,
    bill.paid_paise, bill.waived_paise, auth.uid(), p_client_request_id
  ) RETURNING * INTO saved;
  INSERT INTO public.audit_logs (
    society_id, actor_id, actor_role, action, entity_type, entity_id,
    "after", reason, request_id
  ) VALUES (
    p_society_id, auth.uid(), 'admin', 'billing.waiver.request',
    'billing_waiver_request', saved.id::text,
    jsonb_build_object(
      'bill_id', saved.bill_id, 'kind', saved.kind,
      'amount_paise', saved.amount_paise
    ), saved.reason, p_request_id
  );
  RETURN to_jsonb(saved) || jsonb_build_object('mode', 'approval_required');
END;
$$;

CREATE FUNCTION private.billing_waiver_apply(
  p_society_id uuid,
  p_request public.billing_waiver_requests,
  p_request_trace text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  bill public.billing_bills;
BEGIN
  SELECT * INTO bill FROM public.billing_bills
  WHERE society_id = p_society_id AND id = p_request.bill_id FOR UPDATE;
  IF bill.total_paise - bill.paid_paise - bill.waived_paise
      <> p_request.outstanding_paise
    OR bill.paid_paise <> p_request.paid_paise
    OR bill.waived_paise <> p_request.waived_paise
  THEN
    RAISE EXCEPTION 'The bill changed during waiver review.' USING ERRCODE = '23505';
  END IF;
  PERFORM set_config('homeish.billing_mutation', 'on', true);
  UPDATE public.billing_bills
  SET waived_paise = waived_paise + p_request.amount_paise,
      cancelled_at = CASE WHEN p_request.kind = 'cancel' THEN clock_timestamp()
        ELSE cancelled_at END,
      cancelled_by = CASE WHEN p_request.kind = 'cancel' THEN auth.uid()
        ELSE cancelled_by END,
      cancel_reason = CASE WHEN p_request.kind = 'cancel' THEN p_request.reason
        ELSE cancel_reason END
  WHERE society_id = p_society_id AND id = p_request.bill_id
  RETURNING * INTO bill;
  INSERT INTO public.billing_ledger_entries (
    society_id, unit_id, kind, direction, amount_paise, bill_id, reason, created_by
  ) VALUES (
    p_society_id, bill.unit_id, 'waiver', 'credit', p_request.amount_paise,
    bill.id, p_request.reason, auth.uid()
  );
  INSERT INTO public.audit_logs (
    society_id, actor_id, actor_role, action, entity_type, entity_id,
    "after", reason, request_id
  ) VALUES (
    p_society_id, auth.uid(), 'committee',
    CASE WHEN p_request.kind = 'cancel' THEN 'billing.bill.cancel.approve'
      ELSE 'billing.bill.waive.approve' END,
    'billing_bill', bill.id::text,
    jsonb_build_object('waiver_request_id', p_request.id,
      'amount_paise', p_request.amount_paise), p_request.reason, p_request_trace
  );
  PERFORM private.billing_notify_unit(
    p_society_id, bill.unit_id, 'billing_bill_waived',
    'A bill was waived',
    'A reviewed waiver or cancellation was applied. View Billing for details.',
    'billing_bill', bill.id, p_request_trace
  );
END;
$$;
REVOKE ALL ON FUNCTION private.billing_waiver_apply(
  uuid, public.billing_waiver_requests, text
) FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION public.billing_waiver_review(
  p_society_id uuid,
  p_request_id_uuid uuid,
  p_decision text,
  p_reason text,
  p_client_request_id uuid,
  p_request_id text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  request public.billing_waiver_requests;
  bill public.billing_bills;
  outstanding bigint;
BEGIN
  IF NOT private.module_enabled(p_society_id, 'billing')
    OR NOT private.has_role(p_society_id, ARRAY['committee']::text[])
    OR NOT private.society_writable(p_society_id)
  THEN
    RAISE EXCEPTION 'Active committee reviewer access is required.'
      USING ERRCODE = '42501';
  END IF;
  SELECT * INTO request FROM public.billing_waiver_requests
  WHERE society_id = p_society_id AND id = p_request_id_uuid FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Waiver request not found.' USING ERRCODE = 'P0002'; END IF;
  IF request.state <> 'pending' OR request.proposer_id = auth.uid()
    OR p_decision NOT IN ('approve', 'reject')
    OR (p_decision = 'reject'
      AND char_length(btrim(p_reason)) NOT BETWEEN 2 AND 500)
  THEN
    RAISE EXCEPTION 'A different reviewer must decide this pending request.'
      USING ERRCODE = '23505';
  END IF;
  SELECT * INTO bill FROM public.billing_bills
  WHERE society_id = p_society_id AND id = request.bill_id FOR UPDATE;
  outstanding := bill.total_paise - bill.paid_paise - bill.waived_paise;
  IF bill.paid_paise <> request.paid_paise
    OR bill.waived_paise <> request.waived_paise
    OR outstanding <> request.outstanding_paise
  THEN
    RAISE EXCEPTION 'The bill balance changed. Submit a fresh waiver request.'
      USING ERRCODE = '23505', HINT = 'stale_record';
  END IF;
  IF p_decision = 'reject' THEN
    UPDATE public.billing_waiver_requests
    SET state = 'rejected', decided_by = auth.uid(), decided_at = clock_timestamp(),
        decision_reason = btrim(p_reason)
    WHERE society_id = p_society_id AND id = request.id;
  ELSE
    PERFORM private.billing_waiver_apply(p_society_id, request, p_request_id);
    UPDATE public.billing_waiver_requests
    SET state = 'approved', decided_by = auth.uid(), decided_at = clock_timestamp(),
        applied_at = clock_timestamp()
    WHERE society_id = p_society_id AND id = request.id;
  END IF;
  SELECT * INTO request FROM public.billing_waiver_requests
  WHERE society_id = p_society_id AND id = p_request_id_uuid;
  RETURN to_jsonb(request);
END;
$$;

CREATE FUNCTION public.billing_waiver_withdraw(
  p_society_id uuid,
  p_request_id_uuid uuid,
  p_reason text,
  p_request_id text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  request public.billing_waiver_requests;
BEGIN
  IF NOT private.has_role(p_society_id, ARRAY['admin']::text[])
    OR NOT private.module_enabled(p_society_id, 'billing')
  THEN
    RAISE EXCEPTION 'Billing administrator access is required.'
      USING ERRCODE = '42501';
  END IF;
  SELECT * INTO request FROM public.billing_waiver_requests
  WHERE society_id = p_society_id AND id = p_request_id_uuid FOR UPDATE;
  IF request.state <> 'pending' OR request.proposer_id <> auth.uid() THEN
    RAISE EXCEPTION 'Only the proposing admin can withdraw this pending request.'
      USING ERRCODE = '23505';
  END IF;
  UPDATE public.billing_waiver_requests
  SET state = 'withdrawn', decided_by = auth.uid(), decided_at = clock_timestamp(),
      decision_reason = btrim(p_reason)
  WHERE society_id = p_society_id AND id = request.id
  RETURNING * INTO request;
  RETURN to_jsonb(request);
END;
$$;

CREATE FUNCTION public.billing_waiver_requests_list(
  p_society_id uuid,
  p_bill_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT private.module_enabled(p_society_id, 'billing')
    OR NOT private.has_role(p_society_id, ARRAY['admin', 'committee']::text[])
  THEN
    RAISE EXCEPTION 'Billing access is required.' USING ERRCODE = '42501';
  END IF;
  RETURN coalesce((
    SELECT jsonb_agg(jsonb_build_object(
      'id', request.id,
      'bill_id', request.bill_id,
      'kind', request.kind,
      'amount_paise', request.amount_paise,
      'reason', request.reason,
      'outstanding_paise', request.outstanding_paise,
      'state', request.state,
      'proposer_name', proposer.full_name,
      'decision_reason', request.decision_reason,
      'created_at', request.created_at
    ) ORDER BY request.created_at DESC, request.id)
    FROM public.billing_waiver_requests request
    JOIN public.profiles proposer ON proposer.id = request.proposer_id
    WHERE request.society_id = p_society_id
      AND request.bill_id = p_bill_id
  ), '[]'::jsonb);
END;
$$;

CREATE FUNCTION public.billing_bill_waive(
  p_society_id uuid,
  p_bill_id uuid,
  p_amount_paise bigint,
  p_reason text,
  p_cancel boolean,
  p_request_id text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM public.billing_waiver_requests request
    WHERE request.society_id = p_society_id
      AND request.bill_id = p_bill_id
      AND request.state = 'pending'
  ) THEN
    RAISE EXCEPTION 'A pending waiver review must be decided first.'
      USING ERRCODE = '23505';
  END IF;
  IF coalesce((
    SELECT (settings ->> 'waiver_committee_approval')::boolean
    FROM public.module_configs
    WHERE society_id = p_society_id AND module_key = 'billing'
  ), false) THEN
    RAISE EXCEPTION 'Submit this waiver for independent committee review.'
      USING ERRCODE = '42501';
  END IF;
  RETURN private.billing_bill_waive_p38_direct(
    p_society_id, p_bill_id, p_amount_paise, p_reason, p_cancel, p_request_id
  );
END;
$$;

CREATE FUNCTION public.billing_settings_update(
  p_society_id uuid,
  p_due_day text,
  p_rounding text,
  p_bill_email_on_publish boolean,
  p_correction_committee_alert boolean,
  p_waiver_committee_approval boolean,
  p_expected_updated_at timestamptz,
  p_request_id text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  previous public.module_configs;
  result public.module_configs;
  next_settings jsonb;
BEGIN
  IF NOT private.module_enabled(p_society_id, 'billing')
    OR NOT private.has_role(p_society_id, ARRAY['admin']::text[])
    OR NOT private.society_writable(p_society_id)
  THEN
    RAISE EXCEPTION 'Billing administrator access is required.'
      USING ERRCODE = '42501';
  END IF;
  SELECT * INTO previous FROM public.module_configs
  WHERE society_id = p_society_id AND module_key = 'billing' FOR UPDATE;
  IF previous.updated_at IS DISTINCT FROM p_expected_updated_at THEN
    RAISE EXCEPTION 'Billing settings changed. Refresh before saving.'
      USING ERRCODE = '23505';
  END IF;
  next_settings := previous.settings || jsonb_build_object(
    'due_day_of_month', CASE
      WHEN p_due_day = 'last_day' THEN '"last_day"'::jsonb
      ELSE to_jsonb(p_due_day::integer)
    END,
    'rounding', p_rounding,
    'bill_email_on_publish', p_bill_email_on_publish,
    'correction_committee_alert', p_correction_committee_alert,
    'waiver_committee_approval', p_waiver_committee_approval
  );
  IF NOT private.billing_settings_valid(next_settings) THEN
    RAISE EXCEPTION 'Billing settings are invalid.' USING ERRCODE = '22023';
  END IF;
  UPDATE public.module_configs SET settings = next_settings, updated_by = auth.uid()
  WHERE society_id = p_society_id AND module_key = 'billing'
  RETURNING * INTO result;
  INSERT INTO public.audit_logs (
    society_id, actor_id, actor_role, action, entity_type, entity_id,
    "before", "after", request_id
  ) VALUES (
    p_society_id, auth.uid(), 'admin', 'billing.settings.update',
    'module_config', p_society_id::text,
    jsonb_build_object('settings', previous.settings),
    jsonb_build_object('settings', result.settings), p_request_id
  );
  RETURN jsonb_build_object(
    'settings', result.settings, 'updated_at', result.updated_at
  );
END;
$$;

REVOKE ALL ON FUNCTION
  public.billing_waiver_request(uuid, uuid, bigint, text, boolean, bigint, uuid, text),
  public.billing_waiver_review(uuid, uuid, text, text, uuid, text),
  public.billing_waiver_withdraw(uuid, uuid, text, text),
  public.billing_waiver_requests_list(uuid, uuid),
  public.billing_bill_waive(uuid, uuid, bigint, text, boolean, text),
  public.billing_settings_update(
    uuid, text, text, boolean, boolean, boolean, timestamptz, text
  )
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION
  public.billing_waiver_request(uuid, uuid, bigint, text, boolean, bigint, uuid, text),
  public.billing_waiver_review(uuid, uuid, text, text, uuid, text),
  public.billing_waiver_withdraw(uuid, uuid, text, text),
  public.billing_waiver_requests_list(uuid, uuid),
  public.billing_bill_waive(uuid, uuid, bigint, text, boolean, text),
  public.billing_settings_update(
    uuid, text, text, boolean, boolean, boolean, timestamptz, text
  )
  TO authenticated;
