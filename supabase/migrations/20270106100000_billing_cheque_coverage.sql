-- P76C: snapshot protected eligible dues without crediting pending cheques.
CREATE TABLE public.billing_cheque_coverage (
  id uuid PRIMARY KEY DEFAULT extensions.gen_random_uuid(),
  society_id uuid NOT NULL REFERENCES public.societies (id) ON DELETE RESTRICT,
  cheque_id uuid NOT NULL,
  bill_id uuid NOT NULL,
  eligible_limit_paise bigint NOT NULL
    CHECK (eligible_limit_paise BETWEEN 1 AND 9007199254740991),
  protected_paise bigint NOT NULL
    CHECK (protected_paise BETWEEN 0 AND 9007199254740991),
  handover_on date NOT NULL,
  due_on date NOT NULL,
  grace_days integer NOT NULL CHECK (grace_days >= 0),
  fee_rule jsonb NOT NULL DEFAULT 'null'::jsonb,
  follow_up_sent_at timestamptz,
  ended_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CONSTRAINT billing_cheque_coverage_cheque_fkey
    FOREIGN KEY (society_id, cheque_id)
    REFERENCES public.billing_cheques (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT billing_cheque_coverage_bill_fkey
    FOREIGN KEY (society_id, bill_id)
    REFERENCES public.billing_bills (society_id, id) ON DELETE RESTRICT,
  UNIQUE (society_id, cheque_id, bill_id),
  CHECK (protected_paise <= eligible_limit_paise)
);

CREATE TABLE public.billing_fee_rule_history (
  id uuid PRIMARY KEY DEFAULT extensions.gen_random_uuid(),
  society_id uuid NOT NULL REFERENCES public.societies (id) ON DELETE RESTRICT,
  effective_on date NOT NULL,
  grace_days integer NOT NULL CHECK (grace_days >= 0),
  mode text NOT NULL CHECK (mode IN ('off', 'late_fee', 'interest', 'both')),
  late_fee jsonb,
  interest_rate_basis_points integer
    CHECK (interest_rate_basis_points IS NULL
      OR interest_rate_basis_points BETWEEN 1 AND 2400),
  society_decision_reference text
    CHECK (society_decision_reference IS NULL
      OR char_length(btrim(society_decision_reference)) BETWEEN 1 AND 200),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  created_by uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  UNIQUE (society_id, effective_on)
);

ALTER TABLE public.billing_cheque_coverage ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.billing_fee_rule_history ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.billing_cheque_coverage, public.billing_fee_rule_history
  FROM PUBLIC, anon, authenticated, service_role;
CREATE POLICY billing_cheque_coverage_no_direct_access
  ON public.billing_cheque_coverage FOR ALL TO authenticated
  USING (false) WITH CHECK (false);
CREATE POLICY billing_fee_rule_history_no_direct_access
  ON public.billing_fee_rule_history FOR ALL TO authenticated
  USING (false) WITH CHECK (false);
CREATE TRIGGER billing_cheque_coverage_append_only
  BEFORE UPDATE OR DELETE ON public.billing_cheque_coverage
  FOR EACH ROW EXECUTE FUNCTION private.reject_append_only_mutation();
CREATE TRIGGER billing_cheque_coverage_no_truncate
  BEFORE TRUNCATE ON public.billing_cheque_coverage
  FOR EACH STATEMENT EXECUTE FUNCTION private.reject_append_only_mutation();
CREATE TRIGGER billing_fee_rule_history_append_only
  BEFORE UPDATE OR DELETE ON public.billing_fee_rule_history
  FOR EACH ROW EXECUTE FUNCTION private.reject_append_only_mutation();

CREATE FUNCTION private.billing_cheque_snapshot_coverage()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  settings jsonb;
  grace integer;
  remaining bigint;
  bill record;
  protected_amount bigint;
BEGIN
  IF NEW.state <> 'received'
    OR (TG_OP = 'UPDATE' AND OLD.state = 'received')
  THEN
    RETURN NEW;
  END IF;
  SELECT config.settings INTO settings
  FROM public.module_configs config
  WHERE config.society_id = NEW.society_id
    AND config.module_key = 'billing' FOR SHARE;
  grace := coalesce((settings ->> 'grace_days')::integer, 5);
  remaining := NEW.amount_paise;
  FOR bill IN
    SELECT current.*
    FROM public.billing_bills current
    WHERE current.society_id = NEW.society_id
      AND current.unit_id = NEW.unit_id
      AND current.cancelled_at IS NULL
      AND current.paid_paise + current.waived_paise < current.total_paise
      AND NEW.cheque_date <= current.due_date
      AND NEW.handover_on <= current.due_date
    ORDER BY current.due_date, current.period_start, current.id
    FOR UPDATE
  LOOP
    EXIT WHEN remaining <= 0;
    protected_amount := least(
      remaining,
      bill.total_paise - bill.paid_paise - bill.waived_paise
    );
    IF protected_amount <= 0 THEN CONTINUE; END IF;
    INSERT INTO public.billing_cheque_coverage (
      society_id, cheque_id, bill_id, eligible_limit_paise,
      protected_paise, handover_on, due_on, grace_days, fee_rule
    ) VALUES (
      NEW.society_id, NEW.id, bill.id, protected_amount,
      protected_amount, NEW.handover_on, bill.due_date, grace,
      CASE
        WHEN settings -> 'late_fee' IS NULL
          OR settings -> 'late_fee' = 'null'::jsonb
          THEN jsonb_build_object('type', 'off', 'value', 0)
        ELSE (settings -> 'late_fee') || jsonb_build_object(
          'rounding', coalesce(settings ->> 'rounding', 'rupee')
        )
      END
    );
    remaining := remaining - protected_amount;
  END LOOP;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION private.billing_cheque_snapshot_coverage()
  FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER billing_cheques_snapshot_coverage
  AFTER INSERT OR UPDATE OF state ON public.billing_cheques
  FOR EACH ROW EXECUTE FUNCTION private.billing_cheque_snapshot_coverage();

CREATE FUNCTION private.billing_bill_cheque_protected(
  p_society_id uuid,
  p_bill_id uuid,
  p_today date
)
RETURNS bigint
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT coalesce(sum(least(
    coverage.protected_paise,
    greatest(
      0,
      bill.total_paise - bill.paid_paise - bill.waived_paise
    )
  )), 0)::bigint
  FROM public.billing_cheque_coverage coverage
  JOIN public.billing_cheques cheque
    ON cheque.society_id = coverage.society_id
    AND cheque.id = coverage.cheque_id
  JOIN public.billing_bills bill
    ON bill.society_id = coverage.society_id
    AND bill.id = coverage.bill_id
  WHERE coverage.society_id = p_society_id
    AND coverage.bill_id = p_bill_id
    AND coverage.ended_at IS NULL
    AND cheque.state IN (
      'received', 'deposited', 'awaiting_bank_check'
    )
    AND p_today >= coverage.handover_on
$$;
REVOKE ALL ON FUNCTION private.billing_bill_cheque_protected(uuid, uuid, date)
  FROM PUBLIC, anon, authenticated, service_role;

