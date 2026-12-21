-- Let the demo reset remove protected history only inside its existing
-- demo-scoped reset context.

ALTER TABLE public.service_request_inspection_points
  DROP CONSTRAINT service_request_inspection_points_area_fkey;
ALTER TABLE public.service_request_inspection_points
  ADD CONSTRAINT service_request_inspection_points_area_fkey
  FOREIGN KEY (society_id, area_id)
  REFERENCES public.core_work_areas (society_id, id)
  ON DELETE SET NULL (area_id);

CREATE OR REPLACE FUNCTION private.billing_cheque_coverage_mutation_guard()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF TG_OP = 'DELETE'
    AND private.demo_reset_delete_allowed(OLD.society_id)
  THEN
    RETURN OLD;
  END IF;
  IF TG_OP = 'DELETE' OR (
    NEW.id, NEW.society_id, NEW.cheque_id, NEW.bill_id,
    NEW.eligible_limit_paise, NEW.handover_on, NEW.due_on, NEW.grace_days,
    NEW.fee_rule, NEW.created_at
  ) IS DISTINCT FROM (
    OLD.id, OLD.society_id, OLD.cheque_id, OLD.bill_id,
    OLD.eligible_limit_paise, OLD.handover_on, OLD.due_on, OLD.grace_days,
    OLD.fee_rule, OLD.created_at
  ) THEN
    RAISE EXCEPTION 'Cheque coverage evidence is immutable.'
      USING ERRCODE = '55000';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION private.billing_cheque_coverage_mutation_guard()
  FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION private.billing_interest_guard()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF TG_OP = 'DELETE'
    AND private.demo_reset_delete_allowed(OLD.society_id)
  THEN
    RETURN OLD;
  END IF;
  RAISE EXCEPTION 'Billing interest history is append-only.'
    USING ERRCODE = '55000';
END;
$$;
REVOKE ALL ON FUNCTION private.billing_interest_guard()
  FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION private.maintenance_scenario_append_only()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF TG_OP = 'DELETE'
    AND private.demo_reset_delete_allowed(OLD.society_id)
  THEN
    RETURN OLD;
  END IF;
  RAISE EXCEPTION 'Maintenance comparison versions are append-only.'
    USING ERRCODE = '55000';
END;
$$;
REVOKE ALL ON FUNCTION private.maintenance_scenario_append_only()
  FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION private.maintenance_schedule_append_only()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF TG_OP = 'DELETE'
    AND private.demo_reset_delete_allowed(OLD.society_id)
  THEN
    RETURN OLD;
  END IF;
  RAISE EXCEPTION 'Maintenance approval history is append-only.'
    USING ERRCODE = '55000';
END;
$$;
REVOKE ALL ON FUNCTION private.maintenance_schedule_append_only()
  FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION private.staff_shift_changes_reject()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF TG_OP = 'DELETE'
    AND private.demo_reset_delete_allowed(OLD.society_id)
  THEN
    RETURN OLD;
  END IF;
  IF COALESCE(current_setting('app.staff_retention', true), '') = 'true' THEN
    RETURN OLD;
  END IF;
  RAISE EXCEPTION 'Staff attendance history is append-only.'
    USING ERRCODE = '42501';
END;
$$;
REVOKE ALL ON FUNCTION private.staff_shift_changes_reject()
  FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION private.staff_statement_reject()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF TG_OP = 'DELETE'
    AND private.demo_reset_delete_allowed(OLD.society_id)
  THEN
    RETURN OLD;
  END IF;
  IF COALESCE(current_setting('app.staff_retention', true), '') = 'true' THEN
    RETURN OLD;
  END IF;
  RAISE EXCEPTION 'Signed staff statement lines are immutable.'
    USING ERRCODE = '42501';
END;
$$;
REVOKE ALL ON FUNCTION private.staff_statement_reject()
  FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION private.event_campaign_receipt_allocation_guard()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF TG_OP = 'DELETE' AND (
    current_setting('homeish.event_receipt_reversal', true) = 'on'
    OR private.demo_reset_delete_allowed(OLD.society_id)
  ) THEN
    RETURN OLD;
  END IF;
  RAISE EXCEPTION 'Campaign receipt allocation history is append-only.'
    USING ERRCODE = '42501';
END;
$$;
REVOKE ALL ON FUNCTION private.event_campaign_receipt_allocation_guard()
  FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION private.amenity_hire_receipt_guard()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF TG_OP = 'DELETE' AND (
    current_setting('homeish.amenity_hire_receipt_reversal', true) = 'on'
    OR private.demo_reset_delete_allowed(OLD.society_id)
  ) THEN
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
REVOKE ALL ON FUNCTION private.amenity_hire_receipt_guard()
  FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION private.poll_election_no_delete()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF TG_OP = 'DELETE'
    AND private.demo_reset_delete_allowed(OLD.society_id)
  THEN
    RETURN OLD;
  END IF;
  RAISE EXCEPTION 'Official election records are permanent.'
    USING ERRCODE = '55000';
END;
$$;
REVOKE ALL ON FUNCTION private.poll_election_no_delete()
  FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION private.poll_election_post_delete_guard()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF TG_OP = 'DELETE'
    AND private.demo_reset_delete_allowed(OLD.society_id)
  THEN
    RETURN OLD;
  END IF;
  IF current_setting('poll.allow_post_replace', true) IS DISTINCT FROM 'on'
    OR EXISTS (
      SELECT 1 FROM public.poll_elections
      WHERE society_id = OLD.society_id AND id = OLD.election_id
        AND stage <> 'planning'
    )
  THEN
    RAISE EXCEPTION 'Published election posts are permanent.'
      USING ERRCODE = '55000';
  END IF;
  RETURN OLD;
END;
$$;
REVOKE ALL ON FUNCTION private.poll_election_post_delete_guard()
  FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION private.poll_election_enabled_guard()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  target_society uuid;
BEGIN
  IF TG_OP = 'DELETE'
    AND private.demo_reset_delete_allowed(OLD.society_id)
  THEN
    RETURN OLD;
  END IF;
  target_society := CASE
    WHEN TG_OP = 'DELETE' THEN OLD.society_id
    ELSE NEW.society_id
  END;
  IF NOT private.poll_election_official_enabled(target_society) THEN
    IF TG_TABLE_NAME = 'poll_elections'
      AND TG_OP = 'UPDATE' AND OLD.stage IN ('declared', 'closed')
      AND NEW.stage = 'closed'
    THEN
      RETURN NEW;
    END IF;
    IF TG_TABLE_NAME IN (
      'poll_election_disputes', 'poll_election_dispute_events',
      'poll_election_officers'
    ) AND EXISTS (
      SELECT 1 FROM public.poll_elections
      WHERE society_id = target_society
        AND id = CASE
          WHEN TG_OP = 'DELETE' THEN OLD.election_id
          ELSE NEW.election_id
        END
        AND stage IN ('declared', 'closed')
    ) THEN
      RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
    END IF;
    RAISE EXCEPTION 'Official voting is not enabled.'
      USING ERRCODE = '42501';
  END IF;
  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END;
$$;
REVOKE ALL ON FUNCTION private.poll_election_enabled_guard()
  FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION private.expense_savings_no_delete()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF TG_OP = 'DELETE'
    AND private.demo_reset_delete_allowed(OLD.society_id)
  THEN
    RETURN OLD;
  END IF;
  RAISE EXCEPTION 'Savings records are retained permanently.'
    USING ERRCODE = '55000';
END;
$$;
REVOKE ALL ON FUNCTION private.expense_savings_no_delete()
  FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION private.expense_payee_mapping_guard()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF TG_OP = 'DELETE'
    AND private.demo_reset_delete_allowed(OLD.society_id)
  THEN
    RETURN OLD;
  END IF;
  IF TG_OP <> 'UPDATE' THEN
    RAISE EXCEPTION 'Payee mappings are retained; only one removal is allowed.'
      USING ERRCODE = '55000';
  END IF;
  IF OLD.removed_at IS NOT NULL
    OR NEW.removed_at IS NULL OR NEW.removed_by IS NULL
    OR NEW.removal_reason IS NULL
    OR NEW.society_id IS DISTINCT FROM OLD.society_id
    OR NEW.payee_key IS DISTINCT FROM OLD.payee_key
    OR NEW.vendor_id IS DISTINCT FROM OLD.vendor_id
    OR NEW.created_at IS DISTINCT FROM OLD.created_at
    OR NEW.created_by IS DISTINCT FROM OLD.created_by
  THEN
    RAISE EXCEPTION 'Payee mappings are retained; only one removal is allowed.'
      USING ERRCODE = '55000';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION private.expense_payee_mapping_guard()
  FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION private.expense_savings_evidence_guard()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF TG_OP = 'DELETE'
    AND private.demo_reset_delete_allowed(OLD.society_id)
  THEN
    RETURN OLD;
  END IF;
  IF TG_OP <> 'UPDATE' THEN
    RAISE EXCEPTION 'Savings evidence is retained; only one reasoned void is allowed.'
      USING ERRCODE = '55000';
  END IF;
  IF OLD.voided_at IS NOT NULL
    OR NEW.voided_at IS NULL OR NEW.voided_by IS NULL OR NEW.void_reason IS NULL
    OR to_jsonb(NEW) - ARRAY['voided_at', 'voided_by', 'void_reason']
      IS DISTINCT FROM to_jsonb(OLD) - ARRAY['voided_at', 'voided_by', 'void_reason']
  THEN
    RAISE EXCEPTION 'Savings evidence is retained; only one reasoned void is allowed.'
      USING ERRCODE = '55000';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION private.expense_savings_evidence_guard()
  FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION private.expense_statement_balance_delete_guard()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF TG_OP = 'DELETE'
    AND private.demo_reset_delete_allowed(OLD.society_id)
  THEN
    RETURN OLD;
  END IF;
  RAISE EXCEPTION 'Statement balances and their history are permanent.'
    USING ERRCODE = '55000';
END;
$$;
REVOKE ALL ON FUNCTION private.expense_statement_balance_delete_guard()
  FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION private.expense_close_review_guard()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF TG_OP = 'DELETE'
    AND private.demo_reset_delete_allowed(OLD.society_id)
  THEN
    RETURN OLD;
  END IF;
  IF TG_OP = 'DELETE' OR TG_OP = 'TRUNCATE'
    OR OLD.id IS DISTINCT FROM NEW.id
    OR OLD.society_id IS DISTINCT FROM NEW.society_id
    OR OLD.review_kind IS DISTINCT FROM NEW.review_kind
    OR OLD.period_start IS DISTINCT FROM NEW.period_start
    OR OLD.period_end IS DISTINCT FROM NEW.period_end
    OR OLD.revision IS DISTINCT FROM NEW.revision
    OR OLD.status IS DISTINCT FROM NEW.status
    OR OLD.applicable_periods IS DISTINCT FROM NEW.applicable_periods
    OR OLD.source_versions IS DISTINCT FROM NEW.source_versions
    OR OLD.checks IS DISTINCT FROM NEW.checks
    OR OLD.exceptions IS DISTINCT FROM NEW.exceptions
    OR OLD.explanations IS DISTINCT FROM NEW.explanations
    OR OLD.frozen_inputs IS DISTINCT FROM NEW.frozen_inputs
  THEN
    RAISE EXCEPTION 'Close review snapshots are immutable.'
      USING ERRCODE = '55000';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION private.expense_close_review_guard()
  FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION private.major_works_consent_event_guard()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF TG_OP = 'DELETE'
    AND private.demo_reset_delete_allowed(OLD.society_id)
  THEN
    RETURN OLD;
  END IF;
  IF current_setting('major_works.retention_delete', true) = 'on' THEN
    RETURN OLD;
  END IF;
  RAISE EXCEPTION 'Consent history is append-only.'
    USING ERRCODE = '55000';
END;
$$;
REVOKE ALL ON FUNCTION private.major_works_consent_event_guard()
  FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION private.vendor_bill_payments_guard()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF TG_OP = 'DELETE'
    AND private.demo_reset_delete_allowed(OLD.society_id)
  THEN
    RETURN OLD;
  END IF;
  IF TG_OP = 'UPDATE' AND OLD.unlinked_at IS NULL
    AND NEW.unlinked_at IS NOT NULL
    AND (to_jsonb(NEW) - ARRAY['unlinked_at', 'unlinked_by', 'unlink_reason'])
      = (to_jsonb(OLD) - ARRAY['unlinked_at', 'unlinked_by', 'unlink_reason'])
  THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'Payment links are permanent; unlink them instead.'
    USING ERRCODE = '55000';
END;
$$;
REVOKE ALL ON FUNCTION private.vendor_bill_payments_guard()
  FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION private.away_schedule_review_delete()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF TG_OP = 'DELETE' AND (
    current_setting('app.away_retention', true) = 'on'
    OR private.demo_reset_delete_allowed(OLD.society_id)
  ) THEN
    RETURN OLD;
  END IF;
  RETURN private.reject_append_only_mutation();
END;
$$;
REVOKE ALL ON FUNCTION private.away_schedule_review_delete()
  FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION private.away_source_decision_delete()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF TG_OP = 'DELETE' AND (
    current_setting('app.away_retention', true) = 'on'
    OR private.demo_reset_delete_allowed(OLD.society_id)
  ) THEN
    RETURN OLD;
  END IF;
  RETURN private.reject_append_only_mutation();
END;
$$;
REVOKE ALL ON FUNCTION private.away_source_decision_delete()
  FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION private.away_visit_preserve_mutation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF TG_OP = 'DELETE'
    AND private.demo_reset_delete_allowed(OLD.society_id)
  THEN
    RETURN OLD;
  END IF;
  IF current_setting('app.away_retention', true) IS DISTINCT FROM 'on'
  THEN
    RAISE EXCEPTION 'Away visit records are append-only.'
      USING ERRCODE = '42501';
  END IF;
  RETURN OLD;
END;
$$;
REVOKE ALL ON FUNCTION private.away_visit_preserve_mutation()
  FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION private.demo_v2_detach_major_works_quote()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF private.demo_reset_delete_allowed(OLD.society_id) THEN
    UPDATE public.major_works_projects
    SET chosen_quote_id = NULL,
        chosen_quote_reason = NULL
    WHERE society_id = OLD.society_id
      AND chosen_quote_id = OLD.id;
  END IF;
  RETURN OLD;
END;
$$;
REVOKE ALL ON FUNCTION private.demo_v2_detach_major_works_quote()
  FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER major_works_quotes_demo_reset_detach
  BEFORE DELETE ON public.major_works_quotes
  FOR EACH ROW EXECUTE FUNCTION private.demo_v2_detach_major_works_quote();
