-- Complete programme lifecycle, statement reversal and dispute version safeguards.
CREATE TABLE public.amenity_hire_receipt_reversals (
  id uuid PRIMARY KEY DEFAULT extensions.gen_random_uuid(),
  society_id uuid NOT NULL,
  statement_id uuid NOT NULL,
  receipt_id uuid NOT NULL,
  expense_entry_id uuid NOT NULL,
  reversal_entry_id uuid NOT NULL,
  amount_paise bigint NOT NULL CHECK (amount_paise > 0),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  created_by uuid REFERENCES public.profiles (id) ON DELETE RESTRICT,
  CONSTRAINT amenity_hire_receipt_reversals_society_fkey
    FOREIGN KEY (society_id)
    REFERENCES public.societies (id) ON DELETE RESTRICT,
  CONSTRAINT amenity_hire_receipt_reversals_statement_fkey
    FOREIGN KEY (society_id, statement_id)
    REFERENCES public.amenity_venue_statements (society_id, id)
    ON DELETE RESTRICT,
  CONSTRAINT amenity_hire_receipt_reversals_entry_fkey
    FOREIGN KEY (society_id, expense_entry_id)
    REFERENCES public.expense_book_entries (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT amenity_hire_receipt_reversals_reversal_fkey
    FOREIGN KEY (society_id, reversal_entry_id)
    REFERENCES public.expense_book_entries (society_id, id) ON DELETE RESTRICT,
  UNIQUE (society_id, id)
);
ALTER TABLE public.amenity_hire_receipt_reversals ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.amenity_hire_receipt_reversals
  FROM PUBLIC, anon, authenticated, service_role;
CREATE POLICY amenity_hire_receipt_reversals_no_direct_access
  ON public.amenity_hire_receipt_reversals
  FOR ALL TO authenticated USING (false) WITH CHECK (false);
CREATE INDEX amenity_hire_receipt_reversals_statement_idx
  ON public.amenity_hire_receipt_reversals (
    society_id,
    statement_id,
    created_at
  );
CREATE TRIGGER amenity_hire_receipt_reversals_no_change
  BEFORE UPDATE OR DELETE ON public.amenity_hire_receipt_reversals
  FOR EACH ROW EXECUTE FUNCTION private.reject_append_only_mutation();
CREATE TRIGGER amenity_hire_receipt_reversals_no_truncate
  BEFORE TRUNCATE ON public.amenity_hire_receipt_reversals
  FOR EACH STATEMENT EXECUTE FUNCTION private.reject_append_only_mutation();

CREATE FUNCTION private.amenity_programme_agreement_mutation()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  agreement_id uuid;
  agreement_status text;
BEGIN
  IF TG_TABLE_NAME = 'amenity_batches' THEN
    agreement_id := NEW.agreement_id;
  ELSIF TG_TABLE_NAME = 'amenity_sessions' THEN
    SELECT batch.agreement_id INTO agreement_id
    FROM public.amenity_batches AS batch
    WHERE batch.society_id = NEW.society_id AND batch.id = NEW.batch_id;
  ELSE
    SELECT batch.agreement_id INTO agreement_id
    FROM public.amenity_batches AS batch
    WHERE batch.society_id = NEW.society_id AND batch.id = NEW.batch_id;
  END IF;
  SELECT agreement.status INTO agreement_status
  FROM public.amenity_hire_agreements AS agreement
  WHERE agreement.society_id = NEW.society_id
    AND agreement.id = agreement_id
  FOR SHARE;
  IF TG_TABLE_NAME = 'amenity_batches' THEN
    IF agreement_status NOT IN ('draft', 'active') THEN
      RAISE EXCEPTION 'The programme agreement is not available.'
        USING ERRCODE = '22023';
    END IF;
  ELSIF agreement_status IS DISTINCT FROM 'active' THEN
    RAISE EXCEPTION 'Activate the programme agreement before scheduling or enrolment.'
      USING ERRCODE = '22023';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER amenity_batches_agreement_guard
  BEFORE INSERT ON public.amenity_batches
  FOR EACH ROW EXECUTE FUNCTION private.amenity_programme_agreement_mutation();
CREATE TRIGGER amenity_sessions_agreement_guard
  BEFORE INSERT ON public.amenity_sessions
  FOR EACH ROW EXECUTE FUNCTION private.amenity_programme_agreement_mutation();
CREATE TRIGGER amenity_enrolments_agreement_guard
  BEFORE INSERT ON public.amenity_enrolments
  FOR EACH ROW EXECUTE FUNCTION private.amenity_programme_agreement_mutation();

CREATE FUNCTION private.amenity_hire_agreement_batch_sync()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NEW.status = 'suspended' THEN
    UPDATE public.amenity_batches
    SET
      status = 'suspended',
      suspended_at = clock_timestamp(),
      version = version + 1,
      updated_at = clock_timestamp(),
      updated_by = auth.uid()
    WHERE society_id = NEW.society_id
      AND agreement_id = NEW.id
      AND status IN ('draft', 'open');
  ELSIF NEW.status = 'active' AND OLD.status = 'suspended' THEN
    UPDATE public.amenity_batches
    SET
      status = 'open',
      suspended_at = NULL,
      version = version + 1,
      updated_at = clock_timestamp(),
      updated_by = auth.uid()
    WHERE society_id = NEW.society_id
      AND agreement_id = NEW.id
      AND status = 'suspended';
  ELSIF NEW.status = 'closed' THEN
    UPDATE public.amenity_batches
    SET
      status = 'closed',
      closed_at = clock_timestamp(),
      version = version + 1,
      updated_at = clock_timestamp(),
      updated_by = auth.uid()
    WHERE society_id = NEW.society_id
      AND agreement_id = NEW.id
      AND status <> 'closed';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER amenity_hire_agreement_batch_sync
  AFTER UPDATE OF status ON public.amenity_hire_agreements
  FOR EACH ROW
  WHEN (OLD.status IS DISTINCT FROM NEW.status)
  EXECUTE FUNCTION private.amenity_hire_agreement_batch_sync();

CREATE FUNCTION private.amenity_programme_session_notify()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  recipient record;
  message text;
BEGIN
  IF NEW.status NOT IN ('cancelled', 'scheduled')
    OR (
      NEW.status = 'scheduled'
      AND NEW.starts_at IS NOT DISTINCT FROM OLD.starts_at
      AND NEW.ends_at IS NOT DISTINCT FROM OLD.ends_at
    )
  THEN
    RETURN NEW;
  END IF;
  message := CASE
    WHEN NEW.status = 'cancelled'
      THEN 'The programme session was cancelled. Open Amenities to review capacity and any retained credit.'
    ELSE 'The programme session time changed. Open Amenities before attending.'
  END;
  FOR recipient IN
    SELECT DISTINCT membership.user_id
    FROM public.amenity_enrolments AS enrolment
    JOIN public.memberships AS membership
      ON membership.society_id = enrolment.society_id
      AND membership.id = enrolment.membership_id
      AND membership.status = 'active'
    JOIN public.unit_occupants AS occupant
      ON occupant.society_id = enrolment.society_id
      AND occupant.unit_id = enrolment.unit_id
      AND occupant.membership_id = enrolment.membership_id
      AND occupant.status = 'active'
    WHERE enrolment.society_id = NEW.society_id
      AND enrolment.batch_id = NEW.batch_id
      AND enrolment.status = 'active'
      AND (
        enrolment.session_id IS NULL
        OR enrolment.session_id = NEW.id
      )
  LOOP
    PERFORM private.create_notification(
      NEW.society_id,
      recipient.user_id,
      'amenity_update',
      'Programme session changed',
      message,
      'amenity_booking',
      NEW.id,
      NEW.id::text
    );
  END LOOP;
  RETURN NEW;
END;
$$;

CREATE TRIGGER amenity_programme_session_notify
  AFTER UPDATE OF status, starts_at, ends_at ON public.amenity_sessions
  FOR EACH ROW EXECUTE FUNCTION private.amenity_programme_session_notify();

CREATE FUNCTION private.amenity_hire_receipt_guard()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF TG_OP = 'DELETE'
    AND current_setting('homeish.amenity_hire_receipt_reversal', true) = 'on'
  THEN
    RETURN OLD;
  END IF;
  IF TG_OP = 'UPDATE'
    AND current_setting('homeish.amenity_hire_receipt_reversal', true) = 'on'
  THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'Hire receipt history is append-only.'
    USING ERRCODE = '42501';
END;
$$;

DROP TRIGGER amenity_hire_receipts_no_change ON public.amenity_hire_receipts;
CREATE TRIGGER amenity_hire_receipts_no_change
  BEFORE UPDATE OR DELETE ON public.amenity_hire_receipts
  FOR EACH ROW EXECUTE FUNCTION private.amenity_hire_receipt_guard();

CREATE FUNCTION private.amenity_hire_receipt_reversal()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  original public.expense_book_entries%ROWTYPE;
  receipt public.amenity_hire_receipts%ROWTYPE;
  statement public.amenity_venue_statements%ROWTYPE;
  next_paid bigint;
BEGIN
  SELECT * INTO original
  FROM public.expense_book_entries
  WHERE society_id = NEW.society_id AND id = NEW.reverses_entry_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Original Accounts receipt not found.'
      USING ERRCODE = 'P0002';
  END IF;
  FOR receipt IN
    SELECT *
    FROM public.amenity_hire_receipts
    WHERE society_id = NEW.society_id
      AND expense_entry_id = NEW.reverses_entry_id
    ORDER BY created_at, id
    FOR UPDATE
  LOOP
    INSERT INTO public.amenity_hire_receipt_reversals (
      society_id, statement_id, receipt_id, expense_entry_id,
      reversal_entry_id, amount_paise, created_by
    ) VALUES (
      receipt.society_id, receipt.statement_id, receipt.id,
      receipt.expense_entry_id, NEW.id, receipt.amount_paise, auth.uid()
    );
    SELECT * INTO statement
    FROM public.amenity_venue_statements
    WHERE society_id = receipt.society_id AND id = receipt.statement_id
    FOR UPDATE;
    next_paid := greatest(statement.paid_paise - receipt.amount_paise, 0);
    UPDATE public.amenity_venue_statements
    SET
      paid_paise = next_paid,
      status = CASE
        WHEN dispute_paise > 0 THEN 'disputed'
        WHEN next_paid = 0 THEN 'issued'
        WHEN next_paid >= amount_due_paise THEN 'settled'
        ELSE 'part_paid'
      END
    WHERE society_id = statement.society_id AND id = statement.id;
  END LOOP;
  PERFORM set_config('homeish.amenity_hire_receipt_reversal', 'on', true);
  DELETE FROM public.amenity_hire_receipts
  WHERE society_id = NEW.society_id
    AND expense_entry_id = NEW.reverses_entry_id;
  PERFORM set_config('homeish.amenity_hire_receipt_reversal', 'off', true);
  RETURN NEW;
END;
$$;

CREATE TRIGGER amenity_hire_receipt_reversal
  AFTER INSERT ON public.expense_book_entries
  FOR EACH ROW
  WHEN (NEW.source = 'reversal' AND NEW.reverses_entry_id IS NOT NULL)
  EXECUTE FUNCTION private.amenity_hire_receipt_reversal();

CREATE OR REPLACE FUNCTION public.amenity_hire_receipt_link(
  p_society_id uuid,
  p_statement_id uuid,
  p_expense_entry_id uuid,
  p_amount_paise bigint,
  p_client_request_id uuid,
  p_request_id text
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  statement public.amenity_venue_statements%ROWTYPE;
  entry public.expense_book_entries%ROWTYPE;
  linked bigint;
  statement_paid bigint;
  result_id uuid;
BEGIN
  PERFORM private.amenity_authorize(p_society_id, true, true);
  IF NOT private.module_enabled(p_society_id, 'expense') THEN
    RAISE EXCEPTION 'Accounts is unavailable.' USING ERRCODE = '42501';
  END IF;
  PERFORM pg_advisory_xact_lock(
    hashtextextended(
      p_society_id::text || ':' || p_client_request_id::text ||
      ':amenity.hire_receipt.link',
      0
    )
  );
  SELECT id INTO result_id
  FROM public.amenity_hire_receipts
  WHERE society_id = p_society_id
    AND created_by = auth.uid()
    AND client_request_id = p_client_request_id;
  IF result_id IS NOT NULL THEN
    RETURN result_id;
  END IF;
  SELECT * INTO entry
  FROM public.expense_book_entries
  WHERE society_id = p_society_id
    AND id = p_expense_entry_id
    AND direction = 'in'
    AND source IN ('income', 'billing_payment')
  FOR UPDATE;
  IF NOT FOUND OR EXISTS (
    SELECT 1
    FROM public.expense_book_entries AS reversal
    WHERE reversal.society_id = p_society_id
      AND reversal.source = 'reversal'
      AND reversal.reverses_entry_id = entry.id
  ) THEN
    RAISE EXCEPTION 'Choose an unreversed Accounts receipt.' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO statement
  FROM public.amenity_venue_statements
  WHERE society_id = p_society_id
    AND id = p_statement_id
    AND status IN ('issued', 'part_paid', 'disputed')
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Statement is unavailable.' USING ERRCODE = '40001';
  END IF;
  SELECT COALESCE(sum(link.amount_paise), 0) INTO linked
  FROM public.amenity_hire_receipts AS link
  WHERE link.society_id = p_society_id
    AND link.expense_entry_id = entry.id;
  SELECT COALESCE(sum(link.amount_paise), 0) INTO statement_paid
  FROM public.amenity_hire_receipts AS link
  WHERE link.society_id = p_society_id
    AND link.statement_id = statement.id;
  IF p_amount_paise < 1
    OR linked + p_amount_paise > entry.amount_paise
    OR statement_paid + p_amount_paise >
      greatest(statement.amount_due_paise - statement.dispute_paise, 0)
  THEN
    RAISE EXCEPTION 'The receipt or undisputed statement does not have that amount left.'
      USING ERRCODE = '22023';
  END IF;
  INSERT INTO public.amenity_hire_receipts (
    society_id, statement_id, expense_entry_id, amount_paise,
    client_request_id, created_by
  ) VALUES (
    p_society_id, statement.id, entry.id, p_amount_paise,
    p_client_request_id, auth.uid()
  )
  RETURNING id INTO result_id;
  statement_paid := statement_paid + p_amount_paise;
  UPDATE public.amenity_venue_statements
  SET
    paid_paise = statement_paid,
    status = CASE
      WHEN dispute_paise > 0 THEN 'disputed'
      WHEN statement_paid >= amount_due_paise THEN 'settled'
      ELSE 'part_paid'
    END
  WHERE society_id = p_society_id AND id = statement.id;
  INSERT INTO public.audit_logs (
    society_id, actor_id, actor_role, action, entity_type, entity_id,
    "after", request_id
  ) VALUES (
    p_society_id, auth.uid(), 'admin', 'amenity.hire_receipt.link',
    'amenity_hire_receipt', result_id::text,
    jsonb_build_object(
      'statement_id', statement.id,
      'expense_entry_id', entry.id,
      'amount_paise', p_amount_paise
    ),
    p_request_id
  );
  RETURN result_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.amenity_statement_dispute_resolve(
  p_society_id uuid,
  p_dispute_id uuid,
  p_decision text,
  p_resolution text,
  p_request_id text
) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  dispute public.amenity_statement_disputes%ROWTYPE;
  statement public.amenity_venue_statements%ROWTYPE;
  replacement public.amenity_venue_statements%ROWTYPE;
  remaining bigint;
  next_version integer;
BEGIN
  PERFORM private.amenity_authorize(p_society_id, true, true);
  PERFORM pg_advisory_xact_lock(
    hashtextextended(
      p_society_id::text || ':' || p_dispute_id::text || ':' ||
      auth.uid()::text || ':' || p_request_id,
      0
    )
  );
  IF EXISTS (
    SELECT 1
    FROM public.audit_logs
    WHERE society_id = p_society_id
      AND actor_id = auth.uid()
      AND action = 'amenity.statement_dispute.resolve'
      AND request_id = p_request_id
  ) THEN
    RETURN;
  END IF;
  SELECT * INTO dispute
  FROM public.amenity_statement_disputes
  WHERE society_id = p_society_id
    AND id = p_dispute_id
    AND status = 'open'
  FOR UPDATE;
  IF NOT FOUND OR p_decision NOT IN ('resolved', 'rejected')
    OR btrim(COALESCE(p_resolution, '')) = ''
  THEN
    RAISE EXCEPTION 'Dispute changed. Give a reasoned resolution.'
      USING ERRCODE = '40001';
  END IF;
  SELECT * INTO statement
  FROM public.amenity_venue_statements
  WHERE society_id = p_society_id AND id = dispute.statement_id
  FOR UPDATE;
  UPDATE public.amenity_statement_disputes
  SET
    status = p_decision,
    resolution = btrim(p_resolution),
    resolved_at = clock_timestamp(),
    resolved_by = auth.uid()
  WHERE society_id = p_society_id AND id = p_dispute_id;
  UPDATE public.amenity_venue_statements
  SET dispute_paise = greatest(0, dispute_paise - dispute.amount_paise)
  WHERE society_id = p_society_id AND id = statement.id;
  IF p_decision = 'resolved' AND dispute.amount_paise > 0 THEN
    SELECT max(version) + 1 INTO next_version
    FROM public.amenity_venue_statements
    WHERE society_id = p_society_id
      AND agreement_id = statement.agreement_id
      AND period_month = statement.period_month;
    INSERT INTO public.amenity_venue_statements (
      society_id, agreement_id, period_month, version, rate_snapshot,
      due_date, subtotal_paise, equipment_paise, credit_paise,
      amount_due_paise, paid_paise, dispute_paise, status, pdf_path,
      issued_by, request_id
    ) VALUES (
      p_society_id, statement.agreement_id, statement.period_month,
      next_version, statement.rate_snapshot, statement.due_date,
      statement.subtotal_paise, statement.equipment_paise,
      statement.credit_paise + dispute.amount_paise,
      greatest(statement.amount_due_paise - dispute.amount_paise, 0),
      statement.paid_paise, 0,
      CASE
        WHEN statement.paid_paise >=
          greatest(statement.amount_due_paise - dispute.amount_paise, 0)
          THEN 'settled'
        WHEN statement.paid_paise > 0 THEN 'part_paid'
        ELSE 'issued'
      END,
      NULL, auth.uid(), p_request_id
    )
    RETURNING * INTO replacement;
    INSERT INTO public.amenity_venue_statement_lines (
      society_id, statement_id, session_id, line_kind, description,
      basis, quantity, rate_paise, amount_paise
    )
    SELECT
      line.society_id, replacement.id, line.session_id, line.line_kind,
      line.description, line.basis, line.quantity, line.rate_paise,
      line.amount_paise
    FROM public.amenity_venue_statement_lines AS line
    WHERE line.society_id = statement.society_id
      AND line.statement_id = statement.id;
    INSERT INTO public.amenity_venue_statement_lines (
      society_id, statement_id, session_id, line_kind, description,
      basis, quantity, rate_paise, amount_paise
    ) VALUES (
      p_society_id, replacement.id, NULL, 'adjustment',
      'Accepted statement dispute: ' || btrim(p_resolution),
      'Reasoned dispute credit recorded separately', 1, 0, 0
    );
    PERFORM set_config('homeish.amenity_hire_receipt_reversal', 'on', true);
    UPDATE public.amenity_hire_receipts
    SET statement_id = replacement.id
    WHERE society_id = p_society_id
      AND statement_id = statement.id;
    PERFORM set_config('homeish.amenity_hire_receipt_reversal', 'off', true);
    UPDATE public.amenity_venue_statements
    SET
      status = 'superseded',
      superseded_at = clock_timestamp(),
      superseded_by = auth.uid()
    WHERE society_id = p_society_id AND id = statement.id;
  ELSE
    SELECT dispute_paise INTO remaining
    FROM public.amenity_venue_statements
    WHERE society_id = p_society_id AND id = statement.id;
    IF remaining = 0 THEN
      UPDATE public.amenity_venue_statements
      SET status = CASE
        WHEN paid_paise >= amount_due_paise THEN 'settled'
        WHEN paid_paise > 0 THEN 'part_paid'
        ELSE 'issued'
      END
      WHERE society_id = p_society_id AND id = statement.id;
    END IF;
  END IF;
  INSERT INTO public.audit_logs (
    society_id, actor_id, actor_role, action, entity_type, entity_id,
    "after", request_id
  ) VALUES (
    p_society_id, auth.uid(), 'admin', 'amenity.statement_dispute.resolve',
    'amenity_statement_dispute', p_dispute_id::text,
    jsonb_build_object(
      'decision', p_decision,
      'replacement_statement_id', replacement.id
    ),
    p_request_id
  );
END;
$$;

ALTER FUNCTION public.amenity_programmes_get(uuid) SET SCHEMA private;

CREATE FUNCTION public.amenity_programmes_get(p_society_id uuid)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  workspace jsonb;
  disputes jsonb;
BEGIN
  workspace := private.amenity_programmes_get(p_society_id);
  SELECT COALESCE(jsonb_agg(
    jsonb_build_object(
      'id', dispute.id,
      'statement_id', dispute.statement_id,
      'line_id', dispute.line_id,
      'amount_paise', dispute.amount_paise::text,
      'reason', dispute.reason,
      'status', dispute.status,
      'resolution', dispute.resolution,
      'opened_at', dispute.opened_at
    ) ORDER BY dispute.opened_at DESC, dispute.id
  ), '[]'::jsonb) INTO disputes
  FROM public.amenity_statement_disputes AS dispute
  WHERE dispute.society_id = p_society_id
    AND private.has_role(p_society_id, ARRAY['admin']::text[]);
  RETURN jsonb_set(workspace, '{disputes}', disputes, true);
END;
$$;

REVOKE ALL ON FUNCTION private.amenity_programme_agreement_mutation()
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.amenity_hire_agreement_batch_sync()
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.amenity_programme_session_notify()
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.amenity_hire_receipt_guard()
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.amenity_hire_receipt_reversal()
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.amenity_programmes_get(uuid)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.amenity_programmes_get(uuid)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.amenity_programmes_get(uuid)
  TO authenticated;
