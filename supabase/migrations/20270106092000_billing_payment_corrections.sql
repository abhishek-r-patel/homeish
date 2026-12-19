-- P76B: immutable correction chains and complete allocation reversal.
CREATE TABLE public.billing_payment_corrections (
  id uuid PRIMARY KEY DEFAULT extensions.gen_random_uuid(),
  society_id uuid NOT NULL REFERENCES public.societies (id) ON DELETE RESTRICT,
  payment_event_id uuid NOT NULL,
  original_payment_id uuid NOT NULL,
  replacement_payment_id uuid,
  original_unit_id uuid NOT NULL,
  replacement_unit_id uuid NOT NULL,
  original_amount_paise bigint NOT NULL CHECK (original_amount_paise > 0),
  replacement_amount_paise bigint NOT NULL CHECK (replacement_amount_paise > 0),
  effective_on date NOT NULL,
  reason text NOT NULL
    CHECK (reason = btrim(reason) AND char_length(reason) BETWEEN 2 AND 1000),
  evidence_reference text NOT NULL
    CHECK (evidence_reference = btrim(evidence_reference)
      AND char_length(evidence_reference) BETWEEN 1 AND 200),
  preview_hash text NOT NULL CHECK (preview_hash ~ '^[0-9a-f]{32}$'),
  client_request_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  created_by uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  CONSTRAINT billing_payment_corrections_society_id_id_key
    UNIQUE (society_id, id),
  CONSTRAINT billing_payment_corrections_event_fkey
    FOREIGN KEY (society_id, payment_event_id)
    REFERENCES public.billing_payment_events (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT billing_payment_corrections_original_fkey
    FOREIGN KEY (society_id, original_payment_id, original_unit_id)
    REFERENCES public.billing_payments (society_id, id, unit_id) ON DELETE RESTRICT,
  CONSTRAINT billing_payment_corrections_replacement_fkey
    FOREIGN KEY (society_id, replacement_payment_id, replacement_unit_id)
    REFERENCES public.billing_payments (society_id, id, unit_id) ON DELETE RESTRICT,
  CONSTRAINT billing_payment_corrections_original_key
    UNIQUE (society_id, original_payment_id),
  CONSTRAINT billing_payment_corrections_replacement_key
    UNIQUE (society_id, replacement_payment_id),
  CONSTRAINT billing_payment_corrections_retry_key
    UNIQUE (society_id, created_by, client_request_id)
);

CREATE INDEX billing_payment_corrections_event_idx
  ON public.billing_payment_corrections (society_id, payment_event_id, created_at);

CREATE TABLE public.billing_allocation_reversals (
  id uuid PRIMARY KEY DEFAULT extensions.gen_random_uuid(),
  society_id uuid NOT NULL,
  correction_id uuid NOT NULL,
  payment_id uuid NOT NULL,
  bill_id uuid NOT NULL,
  unit_id uuid NOT NULL,
  amount_paise bigint NOT NULL CHECK (amount_paise > 0),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CONSTRAINT billing_allocation_reversals_correction_fkey
    FOREIGN KEY (society_id, correction_id)
    REFERENCES public.billing_payment_corrections (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT billing_allocation_reversals_allocation_fkey
    FOREIGN KEY (payment_id, bill_id)
    REFERENCES public.billing_payment_allocations (payment_id, bill_id) ON DELETE RESTRICT,
  CONSTRAINT billing_allocation_reversals_unit_fkey
    FOREIGN KEY (society_id, unit_id)
    REFERENCES public.units (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT billing_allocation_reversals_once_key
    UNIQUE (society_id, payment_id, bill_id)
);

ALTER TABLE public.billing_payment_corrections ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.billing_allocation_reversals ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.billing_payment_corrections,
  public.billing_allocation_reversals
  FROM PUBLIC, anon, authenticated, service_role;
CREATE POLICY billing_payment_corrections_no_direct_access
  ON public.billing_payment_corrections FOR ALL TO authenticated
  USING (false) WITH CHECK (false);
CREATE POLICY billing_allocation_reversals_no_direct_access
  ON public.billing_allocation_reversals FOR ALL TO authenticated
  USING (false) WITH CHECK (false);
CREATE TRIGGER billing_payment_corrections_append_only
  BEFORE UPDATE OR DELETE ON public.billing_payment_corrections
  FOR EACH ROW EXECUTE FUNCTION private.reject_append_only_mutation();
CREATE TRIGGER billing_payment_corrections_no_truncate
  BEFORE TRUNCATE ON public.billing_payment_corrections
  FOR EACH STATEMENT EXECUTE FUNCTION private.reject_append_only_mutation();
CREATE TRIGGER billing_allocation_reversals_append_only
  BEFORE UPDATE OR DELETE ON public.billing_allocation_reversals
  FOR EACH ROW EXECUTE FUNCTION private.reject_append_only_mutation();
CREATE TRIGGER billing_allocation_reversals_no_truncate
  BEFORE TRUNCATE ON public.billing_allocation_reversals
  FOR EACH STATEMENT EXECUTE FUNCTION private.reject_append_only_mutation();

ALTER TABLE public.billing_payments
  DROP CONSTRAINT billing_payments_status_check,
  ADD CONSTRAINT billing_payments_status_check CHECK (
    (status = 'awaiting_confirmation'
      AND confirmed_by IS NULL AND confirmed_at IS NULL
      AND rejected_at IS NULL AND reject_reason IS NULL AND receipt_no IS NULL)
    OR (status IN ('confirmed', 'corrected')
      AND confirmed_by IS NOT NULL AND confirmed_at IS NOT NULL
      AND rejected_at IS NULL AND reject_reason IS NULL
      AND receipt_no IS NOT NULL
      AND receipt_no ~ '^R-[0-9]{4}-[0-9]{6}$')
    OR (status = 'rejected'
      AND source = 'resident_submitted'
      AND confirmed_by IS NULL AND confirmed_at IS NULL
      AND rejected_at IS NOT NULL AND reject_reason IS NOT NULL
      AND char_length(btrim(reject_reason)) BETWEEN 2 AND 500
      AND receipt_no IS NULL)
  );

CREATE OR REPLACE FUNCTION private.billing_payment_mutation_guard()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF private.demo_reset_delete_allowed(OLD.society_id) THEN
      RETURN OLD;
    END IF;
    RAISE EXCEPTION 'Payment history is immutable.' USING ERRCODE = '42501';
  END IF;
  IF OLD.status = 'confirmed' AND NEW.status = 'corrected'
    AND current_setting('homeish.billing_payment_correction', true) = 'on'
  THEN
    IF (NEW.id, NEW.society_id, NEW.unit_id, NEW.amount_paise, NEW.mode,
        NEW.source, NEW.reference, NEW.paid_on, NEW.proof_path,
        NEW.submitted_by, NEW.confirmed_by, NEW.confirmed_at, NEW.receipt_no,
        NEW.client_request_id, NEW.created_at, NEW.created_by)
      IS DISTINCT FROM
       (OLD.id, OLD.society_id, OLD.unit_id, OLD.amount_paise, OLD.mode,
        OLD.source, OLD.reference, OLD.paid_on, OLD.proof_path,
        OLD.submitted_by, OLD.confirmed_by, OLD.confirmed_at, OLD.receipt_no,
        OLD.client_request_id, OLD.created_at, OLD.created_by)
    THEN
      RAISE EXCEPTION 'Payment history is immutable.' USING ERRCODE = '42501';
    END IF;
    RETURN NEW;
  END IF;
  IF current_setting('homeish.billing_payment_mutation', true) IS DISTINCT FROM 'on'
    OR OLD.status <> 'awaiting_confirmation'
    OR NEW.status NOT IN ('confirmed', 'rejected')
    OR (NEW.id, NEW.society_id, NEW.unit_id, NEW.mode, NEW.source,
        NEW.reference, NEW.paid_on, NEW.proof_path, NEW.submitted_by,
        NEW.client_request_id, NEW.created_at, NEW.created_by)
       IS DISTINCT FROM
       (OLD.id, OLD.society_id, OLD.unit_id, OLD.mode, OLD.source,
        OLD.reference, OLD.paid_on, OLD.proof_path, OLD.submitted_by,
        OLD.client_request_id, OLD.created_at, OLD.created_by)
  THEN
    RAISE EXCEPTION 'Payment history is immutable.' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION private.billing_payment_mutation_guard()
  FROM PUBLIC, anon, authenticated, service_role;

DROP INDEX IF EXISTS public.billing_payments_active_upi_reference_key;

CREATE FUNCTION private.billing_payment_reference_guard()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF NEW.mode = 'upi'
    AND NEW.status IN ('awaiting_confirmation', 'confirmed')
    AND coalesce(current_setting('homeish.billing_reference_replay', true), '') <> 'on'
    AND EXISTS (
      SELECT 1
      FROM public.billing_payments payment
      WHERE payment.society_id = NEW.society_id
        AND payment.id <> NEW.id
        AND payment.mode = 'upi'
        AND payment.reference = NEW.reference
        AND payment.status IN ('awaiting_confirmation', 'confirmed')
        AND NOT EXISTS (
          SELECT 1
          FROM public.billing_payment_corrections correction
          WHERE correction.society_id = payment.society_id
            AND correction.original_payment_id = payment.id
        )
    )
  THEN
    RAISE EXCEPTION 'This UPI reference is already in use.'
      USING ERRCODE = '23505', HINT = 'duplicate_reference';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION private.billing_payment_reference_guard()
  FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER billing_payment_reference_guard
  BEFORE INSERT OR UPDATE OF reference, status ON public.billing_payments
  FOR EACH ROW EXECUTE FUNCTION private.billing_payment_reference_guard();

CREATE FUNCTION private.billing_payment_effective_allocated(p_payment_id uuid)
RETURNS bigint
LANGUAGE sql
STABLE
SET search_path = ''
AS $$
  SELECT coalesce(sum(allocation.amount_paise), 0)::bigint
  FROM public.billing_payment_allocations allocation
  LEFT JOIN public.billing_allocation_reversals reversal
    ON reversal.payment_id = allocation.payment_id
    AND reversal.bill_id = allocation.bill_id
  WHERE allocation.payment_id = p_payment_id
    AND reversal.id IS NULL
$$;

CREATE FUNCTION public.billing_payment_correction_preview(
  p_society_id uuid,
  p_payment_id uuid,
  p_replacement_unit_id uuid,
  p_replacement_amount_paise bigint,
  p_effective_on date
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  payment public.billing_payments;
  event public.billing_payment_events;
  allocated bigint;
  unused bigint;
  blockers jsonb := '[]'::jsonb;
  book record;
BEGIN
  IF NOT private.module_enabled(p_society_id, 'billing')
    OR NOT private.has_role(p_society_id, ARRAY['admin', 'committee']::text[])
  THEN
    RAISE EXCEPTION 'Billing review access is required.'
      USING ERRCODE = '42501';
  END IF;
  SELECT * INTO payment
  FROM public.billing_payments
  WHERE society_id = p_society_id AND id = p_payment_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Payment not found.' USING ERRCODE = 'P0002';
  END IF;
  SELECT * INTO event
  FROM public.billing_payment_events
  WHERE society_id = p_society_id AND original_payment_id = payment.id;
  IF event.id IS NULL OR payment.status <> 'confirmed' THEN
    blockers := blockers || jsonb_build_array('not_confirmed');
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.billing_payment_corrections correction
    WHERE correction.society_id = p_society_id
      AND correction.original_payment_id = payment.id
  ) THEN
    blockers := blockers || jsonb_build_array('already_corrected');
  END IF;
  IF p_replacement_unit_id IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.units unit
    WHERE unit.society_id = p_society_id
      AND unit.id = p_replacement_unit_id AND unit.active
  ) THEN
    blockers := blockers || jsonb_build_array('replacement_unit_unavailable');
  END IF;
  IF p_replacement_amount_paise IS NULL
    OR p_replacement_amount_paise NOT BETWEEN 1 AND 9007199254740991
  THEN
    blockers := blockers || jsonb_build_array('replacement_amount_invalid');
  END IF;
  IF p_effective_on IS NULL
    OR p_effective_on > private.billing_society_today(p_society_id)
  THEN
    blockers := blockers || jsonb_build_array('effective_date_invalid');
  END IF;
  IF private.expense_month_closed(p_society_id, p_effective_on) THEN
    blockers := blockers || jsonb_build_array('closed_effective_month');
  END IF;
  allocated := coalesce((
    SELECT sum(allocation.amount_paise)
    FROM public.billing_payment_allocations allocation
    WHERE allocation.society_id = p_society_id
      AND allocation.payment_id = payment.id
  ), 0)::bigint;
  unused := payment.amount_paise - allocated;
  IF unused < 0 OR NOT EXISTS (
    SELECT 1 FROM public.billing_ledger_entries ledger
    WHERE ledger.society_id = p_society_id
      AND ledger.payment_id = payment.id
      AND ledger.kind = 'payment'
      AND ledger.direction = 'credit'
      AND ledger.amount_paise = payment.amount_paise
  ) THEN
    blockers := blockers || jsonb_build_array('financial_trace_inconsistent');
  END IF;
  FOR book IN
    SELECT entry.*, (
      SELECT count(*) FROM public.expense_fund_entry_allocations allocation
      WHERE allocation.society_id = entry.society_id
        AND allocation.entry_id = entry.id
    ) AS fund_count
    FROM public.expense_book_entries entry
    WHERE entry.society_id = p_society_id
      AND entry.billing_payment_id = payment.id
  LOOP
    IF private.expense_month_closed(p_society_id, book.entry_date) THEN
      blockers := blockers || jsonb_build_array('closed_book_month');
    END IF;
    IF book.fund_count > 0
      AND (
        p_replacement_amount_paise <> payment.amount_paise
        OR p_replacement_unit_id <> payment.unit_id
      )
    THEN
      blockers := blockers || jsonb_build_array('fund_links_need_review');
    END IF;
  END LOOP;
  RETURN jsonb_build_object(
    'payment_id', payment.id,
    'event_id', event.id,
    'original_unit_id', payment.unit_id,
    'replacement_unit_id', p_replacement_unit_id,
    'original_amount_paise', payment.amount_paise,
    'replacement_amount_paise', p_replacement_amount_paise,
    'effective_on', p_effective_on,
    'allocated_paise', allocated,
    'unused_credit_paise', unused,
    'allocations', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'bill_id', allocation.bill_id,
        'amount_paise', allocation.amount_paise
      ) ORDER BY bill.due_date, bill.id)
      FROM public.billing_payment_allocations allocation
      JOIN public.billing_bills bill
        ON bill.society_id = allocation.society_id
        AND bill.id = allocation.bill_id
      WHERE allocation.society_id = p_society_id
        AND allocation.payment_id = payment.id
    ), '[]'::jsonb),
    'blockers', blockers,
    'preview_hash', md5(jsonb_build_object(
      'payment_id', payment.id,
      'replacement_unit_id', p_replacement_unit_id,
      'replacement_amount_paise', p_replacement_amount_paise,
      'effective_on', p_effective_on,
      'allocated_paise', allocated,
      'unused_credit_paise', unused,
      'blockers', blockers
    )::text)
  );
END;
$$;

CREATE FUNCTION public.billing_payment_correct(
  p_society_id uuid,
  p_payment_id uuid,
  p_replacement_unit_id uuid,
  p_replacement_amount_paise bigint,
  p_effective_on date,
  p_reason text,
  p_evidence_reference text,
  p_preview_hash text,
  p_client_request_id uuid,
  p_request_id text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  payment public.billing_payments;
  event public.billing_payment_events;
  preview jsonb;
  correction public.billing_payment_corrections;
  replacement public.billing_payments;
  result jsonb;
  allocation_row record;
  entry public.expense_book_entries;
  reversal_entry public.expense_book_entries;
BEGIN
  IF NOT private.module_enabled(p_society_id, 'billing')
    OR NOT private.has_role(p_society_id, ARRAY['admin']::text[])
    OR NOT private.society_writable(p_society_id)
  THEN
    RAISE EXCEPTION 'Billing administrator access is required.'
      USING ERRCODE = '42501';
  END IF;
  IF btrim(p_reason) IS NULL OR char_length(btrim(p_reason)) NOT BETWEEN 2 AND 1000
    OR btrim(p_evidence_reference) IS NULL
      OR char_length(btrim(p_evidence_reference)) NOT BETWEEN 1 AND 200
    OR p_client_request_id IS NULL
    OR p_request_id IS NULL OR char_length(p_request_id) NOT BETWEEN 1 AND 128
  THEN
    RAISE EXCEPTION 'Enter a reason and private evidence reference.'
      USING ERRCODE = '22023';
  END IF;
  SELECT * INTO correction
  FROM public.billing_payment_corrections
  WHERE society_id = p_society_id
    AND created_by = auth.uid()
    AND client_request_id = p_client_request_id;
  IF FOUND THEN RETURN jsonb_build_object('correction_id', correction.id,
    'replacement_payment_id', correction.replacement_payment_id); END IF;
  PERFORM private.expense_lock_books(p_society_id);
  PERFORM 1 FROM public.units unit
  WHERE unit.society_id = p_society_id
    AND unit.id IN (
      SELECT unit_id FROM public.billing_payments
      WHERE society_id = p_society_id AND id = p_payment_id
      UNION ALL SELECT p_replacement_unit_id
    )
  ORDER BY unit.id FOR UPDATE;
  SELECT * INTO payment
  FROM public.billing_payments
  WHERE society_id = p_society_id AND id = p_payment_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Payment not found.' USING ERRCODE = 'P0002'; END IF;
  SELECT * INTO event
  FROM public.billing_payment_events
  WHERE society_id = p_society_id AND original_payment_id = payment.id FOR UPDATE;
  preview := public.billing_payment_correction_preview(
    p_society_id, p_payment_id, p_replacement_unit_id,
    p_replacement_amount_paise, p_effective_on
  );
  IF jsonb_array_length(preview->'blockers') > 0
    OR preview->>'preview_hash' IS DISTINCT FROM p_preview_hash
  THEN
    RAISE EXCEPTION 'The payment correction preview is stale or blocked.'
      USING ERRCODE = '23505', HINT = 'stale_record';
  END IF;
  PERFORM set_config('homeish.billing_reference_replay', 'on', true);
  INSERT INTO public.billing_payments (
    society_id, unit_id, amount_paise, mode, source, reference, paid_on,
    proof_path, status, submitted_by, client_request_id, created_by
  ) VALUES (
    p_society_id, p_replacement_unit_id, p_replacement_amount_paise,
    payment.mode, 'admin_recorded', payment.reference, payment.paid_on,
    NULL, 'awaiting_confirmation', auth.uid(), p_client_request_id, auth.uid()
  ) RETURNING * INTO replacement;
  INSERT INTO public.billing_payment_corrections (
    society_id, payment_event_id, original_payment_id, replacement_payment_id,
    original_unit_id, replacement_unit_id, original_amount_paise,
    replacement_amount_paise, effective_on, reason, evidence_reference,
    preview_hash, client_request_id, created_by
  ) VALUES (
    p_society_id, event.id, payment.id, replacement.id,
    payment.unit_id, replacement.unit_id, payment.amount_paise,
    replacement.amount_paise, p_effective_on, btrim(p_reason),
    btrim(p_evidence_reference), p_preview_hash, p_client_request_id, auth.uid()
  ) RETURNING * INTO correction;
  FOR allocation_row IN
    SELECT payment_allocation.*, bill.paid_paise, bill.waived_paise
    FROM public.billing_payment_allocations payment_allocation
    JOIN public.billing_bills bill
      ON bill.society_id = payment_allocation.society_id
      AND bill.id = payment_allocation.bill_id
    WHERE payment_allocation.society_id = p_society_id
      AND payment_allocation.payment_id = payment.id
    ORDER BY bill.due_date, bill.id
    FOR UPDATE OF bill
  LOOP
    IF allocation_row.paid_paise < allocation_row.amount_paise THEN
      RAISE EXCEPTION 'Allocated bill state is inconsistent.'
        USING ERRCODE = '23514';
    END IF;
    INSERT INTO public.billing_allocation_reversals (
      society_id, correction_id, payment_id, bill_id, unit_id, amount_paise
    ) VALUES (
      p_society_id, correction.id, payment.id, allocation_row.bill_id,
      payment.unit_id, allocation_row.amount_paise
    );
    PERFORM set_config('homeish.billing_mutation', 'on', true);
    UPDATE public.billing_bills
    SET paid_paise = paid_paise - allocation_row.amount_paise
    WHERE society_id = p_society_id AND id = allocation_row.bill_id;
  END LOOP;
  INSERT INTO public.billing_ledger_entries (
    society_id, unit_id, kind, direction, amount_paise,
    bill_id, payment_id, reason, created_by
  ) VALUES (
    p_society_id, payment.unit_id, 'adjustment', 'debit', payment.amount_paise,
    NULL, NULL, 'Reverse corrected payment ' || coalesce(payment.receipt_no, payment.id::text),
    auth.uid()
  );
  PERFORM set_config('homeish.billing_payment_correction', 'on', true);
  UPDATE public.billing_payments
  SET status = 'corrected'
  WHERE society_id = p_society_id AND id = payment.id;
  PERFORM set_config('homeish.billing_payment_correction', '', true);
  FOR entry IN
    SELECT * FROM public.expense_book_entries
    WHERE society_id = p_society_id AND billing_payment_id = payment.id
    FOR UPDATE
  LOOP
    IF p_replacement_amount_paise <> payment.amount_paise THEN
      INSERT INTO public.expense_book_entries (
        society_id, account_id, entry_date, direction, amount_paise, source,
        reverses_entry_id, counterparty, reference, description, client_request_id,
        created_by
      ) VALUES (
        p_society_id, entry.account_id, p_effective_on, 'out',
        entry.amount_paise, 'reversal', entry.id, entry.counterparty,
        entry.reference, 'Corrected Billing payment', correction.id::uuid, auth.uid()
      ) RETURNING * INTO reversal_entry;
      PERFORM private.expense_fund_copy_allocation_version(
        entry.id, reversal_entry.id, auth.uid(), correction.id
      );
    END IF;
  END LOOP;
  PERFORM set_config('homeish.billing_skip_expense_post', 'on', true);
  result := private.billing_payment_apply(
    p_society_id, replacement.id, NULL, p_request_id
  );
  PERFORM set_config('homeish.billing_skip_expense_post', '', true);
  IF p_replacement_amount_paise <> payment.amount_paise AND entry.id IS NOT NULL THEN
    INSERT INTO public.expense_book_entries (
      society_id, account_id, entry_date, direction, amount_paise, source,
      billing_payment_id, counterparty, reference, created_by
    ) VALUES (
      p_society_id, entry.account_id, p_effective_on, 'in',
      p_replacement_amount_paise, 'billing_payment', replacement.id,
      'Maintenance collection', replacement.receipt_no, auth.uid()
    );
  END IF;
  INSERT INTO public.audit_logs (
    society_id, actor_id, actor_role, action, entity_type, entity_id,
    "before", "after", reason, request_id
  ) VALUES (
    p_society_id, auth.uid(), 'admin', 'billing.payment.correct',
    'billing_payment_correction', correction.id::text,
    jsonb_build_object(
      'payment_id', payment.id, 'unit_id', payment.unit_id,
      'amount_paise', payment.amount_paise
    ),
    jsonb_build_object(
      'replacement_payment_id', replacement.id,
      'unit_id', replacement.unit_id,
      'amount_paise', replacement.amount_paise,
      'effective_on', p_effective_on
    ), btrim(p_reason), p_request_id
  );
  PERFORM private.billing_notify_unit(
    p_society_id, replacement.unit_id, 'billing_payment_corrected',
    'A payment record was corrected',
    'A linked payment correction was recorded. View Billing for the new receipt.',
    'billing_payment', replacement.id, p_request_id
  );
  PERFORM private.billing_notify_unit(
    p_society_id, payment.unit_id, 'billing_payment_corrected',
    'A payment record was corrected',
    'A linked payment correction was recorded. Your original receipt remains in history.',
    'billing_payment', payment.id, p_request_id
  );
  IF coalesce((
    SELECT (config.settings ->> 'correction_committee_alert')::boolean
    FROM public.module_configs config
    WHERE config.society_id = p_society_id
      AND config.module_key = 'billing'
  ), false) THEN
    PERFORM private.create_notification(
      p_society_id, membership.user_id, 'billing_payment_correction_alert',
      'A payment correction was recorded',
      'Billing recorded a linked payment correction. Review the trace from the unit ledger.',
      'billing_payment_correction', correction.id, p_request_id
    )
    FROM public.memberships membership
    WHERE membership.society_id = p_society_id
      AND membership.status = 'active'
      AND membership.roles && ARRAY['committee']::text[]
      AND membership.user_id IS NOT NULL;
  END IF;
  RETURN to_jsonb(correction) || jsonb_build_object('replacement', result);
END;
$$;

REVOKE ALL ON FUNCTION private.billing_payment_effective_allocated(uuid),
  public.billing_payment_correction_preview(uuid, uuid, uuid, bigint, date),
  public.billing_payment_correct(
    uuid, uuid, uuid, bigint, date, text, text, text, uuid, text
  ) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION
  public.billing_payment_correction_preview(uuid, uuid, uuid, bigint, date),
  public.billing_payment_correct(
    uuid, uuid, uuid, bigint, date, text, text, text, uuid, text
  ) TO authenticated;
