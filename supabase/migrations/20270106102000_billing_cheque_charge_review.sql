-- P76C: historical fee evidence, missed-charge review and day-seven follow-up.
DROP TRIGGER billing_cheque_coverage_append_only
  ON public.billing_cheque_coverage;
DROP TRIGGER billing_cheque_coverage_no_truncate
  ON public.billing_cheque_coverage;
CREATE FUNCTION private.billing_cheque_coverage_mutation_guard()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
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
CREATE TRIGGER billing_cheque_coverage_evidence_guard
  BEFORE UPDATE OR DELETE ON public.billing_cheque_coverage
  FOR EACH ROW EXECUTE FUNCTION private.billing_cheque_coverage_mutation_guard();

CREATE TABLE public.billing_charge_reviews (
  id uuid PRIMARY KEY DEFAULT extensions.gen_random_uuid(),
  society_id uuid NOT NULL REFERENCES public.societies (id) ON DELETE RESTRICT,
  cheque_id uuid NOT NULL,
  bill_id uuid NOT NULL,
  charge_kind text NOT NULL CHECK (charge_kind IN ('late_fee', 'interest')),
  source_period date NOT NULL,
  basis jsonb NOT NULL CHECK (jsonb_typeof(basis) = 'object'),
  missed_amount_paise bigint NOT NULL
    CHECK (missed_amount_paise BETWEEN 1 AND 9007199254740991),
  prior_amount_paise bigint NOT NULL DEFAULT 0 CHECK (prior_amount_paise >= 0),
  state text NOT NULL DEFAULT 'needs_review'
    CHECK (state IN ('needs_review', 'blocked', 'applied')),
  applied_bill_id uuid,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  confirmed_at timestamptz,
  confirmed_by uuid REFERENCES public.profiles (id) ON DELETE RESTRICT,
  client_request_id uuid,
  CONSTRAINT billing_charge_reviews_cheque_fkey
    FOREIGN KEY (society_id, cheque_id)
    REFERENCES public.billing_cheques (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT billing_charge_reviews_bill_fkey
    FOREIGN KEY (society_id, bill_id)
    REFERENCES public.billing_bills (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT billing_charge_reviews_applied_bill_fkey
    FOREIGN KEY (society_id, applied_bill_id)
    REFERENCES public.billing_bills (society_id, id) ON DELETE RESTRICT,
  UNIQUE (society_id, cheque_id, bill_id, charge_kind, source_period)
);

ALTER TABLE public.billing_charge_reviews ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.billing_charge_reviews
  FROM PUBLIC, anon, authenticated, service_role;
CREATE POLICY billing_charge_reviews_no_direct_access
  ON public.billing_charge_reviews FOR ALL TO authenticated USING (false) WITH CHECK (false);
CREATE TRIGGER billing_charge_reviews_append_only
  BEFORE DELETE ON public.billing_charge_reviews
  FOR EACH ROW EXECUTE FUNCTION private.reject_append_only_mutation();

ALTER TABLE public.billing_interest_rates
  ADD COLUMN society_decision_reference text
    CHECK (society_decision_reference IS NULL
      OR char_length(btrim(society_decision_reference)) BETWEEN 1 AND 200);

CREATE OR REPLACE FUNCTION public.billing_interest_rate_save(
  p_society_id uuid,
  p_mode text,
  p_rate_basis_points integer,
  p_effective_on date,
  p_client_request_id uuid,
  p_request_id text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  RAISE EXCEPTION 'A society decision reference is required for new interest rules.'
    USING ERRCODE = '22023';
END;
$$;
REVOKE ALL ON FUNCTION public.billing_interest_rate_save(
  uuid, text, integer, date, uuid, text
) FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION public.billing_interest_rate_save(
  p_society_id uuid,
  p_mode text,
  p_rate_basis_points integer,
  p_effective_on date,
  p_society_decision_reference text,
  p_client_request_id uuid,
  p_request_id text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  saved_id uuid;
  settings jsonb;
BEGIN
  IF NOT private.module_enabled(p_society_id, 'billing')
    OR NOT private.has_role(p_society_id, ARRAY['admin']::text[])
    OR NOT private.society_writable(p_society_id)
  THEN
    RAISE EXCEPTION 'Billing administrator access is required.'
      USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.billing_interest_acknowledgements
    WHERE society_id = p_society_id
  ) THEN
    RAISE EXCEPTION 'Acknowledge the interest warning before saving settings.'
      USING ERRCODE = '42501';
  END IF;
  IF p_mode IS NULL OR p_mode NOT IN ('late_fee', 'interest', 'both')
    OR (p_mode <> 'late_fee' AND p_rate_basis_points NOT BETWEEN 1 AND 2400)
    OR (p_mode = 'late_fee' AND p_rate_basis_points IS NOT NULL)
    OR char_length(btrim(p_society_decision_reference)) NOT BETWEEN 1 AND 200
    OR p_effective_on IS NULL OR p_client_request_id IS NULL
  THEN
    RAISE EXCEPTION 'Enter a valid rate and society decision reference.'
      USING ERRCODE = '22023';
  END IF;
  SELECT id INTO saved_id FROM public.billing_interest_rates
  WHERE society_id = p_society_id
    AND created_by = auth.uid()
    AND client_request_id = p_client_request_id;
  IF saved_id IS NOT NULL THEN RETURN saved_id; END IF;
  INSERT INTO public.billing_interest_rates (
    society_id, mode, rate_basis_points, effective_on,
    society_decision_reference, client_request_id, created_by
  ) VALUES (
    p_society_id, p_mode, p_rate_basis_points, p_effective_on,
    btrim(p_society_decision_reference), p_client_request_id, auth.uid()
  ) RETURNING id INTO saved_id;
  SELECT config.settings INTO settings FROM public.module_configs config
  WHERE config.society_id = p_society_id AND config.module_key = 'billing';
  INSERT INTO public.billing_fee_rule_history (
    society_id, effective_on, grace_days, mode, late_fee,
    interest_rate_basis_points, society_decision_reference, created_by
  ) VALUES (
    p_society_id, p_effective_on,
    coalesce((settings ->> 'grace_days')::integer, 5),
    p_mode, settings -> 'late_fee', p_rate_basis_points,
    btrim(p_society_decision_reference), auth.uid()
  );
  INSERT INTO public.audit_logs (
    society_id, actor_id, actor_role, action, entity_type, entity_id,
    "after", reason, request_id
  ) VALUES (
    p_society_id, auth.uid(), 'admin', 'billing.interest.rate.save',
    'billing_interest_rate', saved_id::text,
    jsonb_build_object(
      'mode', p_mode, 'rate_basis_points', p_rate_basis_points,
      'effective_on', p_effective_on,
      'society_decision_reference', btrim(p_society_decision_reference)
    ), btrim(p_society_decision_reference), p_request_id
  );
  RETURN saved_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.billing_interest_settings_get(p_society_id uuid)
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
  RETURN jsonb_build_object(
    'acknowledged_at', (
      SELECT acknowledged_at FROM public.billing_interest_acknowledgements
      WHERE society_id = p_society_id
    ),
    'can_manage', private.has_role(p_society_id, ARRAY['admin']::text[]),
    'current', (
      SELECT jsonb_build_object(
        'id', rate.id, 'mode', rate.mode,
        'rate_basis_points', rate.rate_basis_points,
        'effective_on', rate.effective_on,
        'society_decision_reference', rate.society_decision_reference
      )
      FROM public.billing_interest_rates rate
      WHERE rate.society_id = p_society_id
        AND rate.effective_on <= private.billing_society_today(p_society_id)
      ORDER BY rate.effective_on DESC, rate.created_at DESC LIMIT 1
    ),
    'history', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'id', rate.id, 'mode', rate.mode,
        'rate_basis_points', rate.rate_basis_points,
        'effective_on', rate.effective_on,
        'society_decision_reference', rate.society_decision_reference,
        'created_at', rate.created_at,
        'created_by_name', profile.full_name
      ) ORDER BY rate.effective_on DESC, rate.created_at DESC, rate.id)
      FROM public.billing_interest_rates rate
      JOIN public.profiles profile ON profile.id = rate.created_by
      WHERE rate.society_id = p_society_id
    ), '[]'::jsonb)
  );
END;
$$;

CREATE FUNCTION public.billing_cheque_preview_missed_charges(
  p_society_id uuid,
  p_cheque_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  cheque public.billing_cheques;
  result jsonb;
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
  SELECT jsonb_build_object(
    'cheque_id', cheque.id,
    'charges', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'bill_id', coverage.bill_id,
        'source_period', bill.period_start,
        'charge_kind', 'late_fee',
        'protected_paise', coverage.protected_paise,
        'fee_rule', coverage.fee_rule,
        'grace_days', coverage.grace_days,
        'prior_amount_paise', coalesce((
          SELECT sum(charge.total_paise)
          FROM public.billing_bills charge
          WHERE charge.society_id = coverage.society_id
            AND charge.related_bill_id = coverage.bill_id
            AND charge.kind = 'late_fee'
            AND charge.cancelled_at IS NULL
        ), 0)::bigint,
        'missed_amount_paise', greatest(
          0,
          CASE coverage.fee_rule ->> 'type'
            WHEN 'off' THEN 0
            WHEN 'flat' THEN (coverage.fee_rule ->> 'value')::bigint
            WHEN 'percent' THEN
              CASE coverage.fee_rule ->> 'rounding'
                WHEN 'paise' THEN round(
                  coverage.protected_paise::numeric
                  * (coverage.fee_rule ->> 'value')::numeric / 100
                )::bigint
                ELSE round(
                  coverage.protected_paise::numeric
                  * (coverage.fee_rule ->> 'value')::numeric / 100 / 100
                )::bigint * 100
              END
            ELSE 0
          END
          - coalesce((
            SELECT sum(charge.total_paise)
            FROM public.billing_bills charge
            WHERE charge.society_id = coverage.society_id
              AND charge.related_bill_id = coverage.bill_id
              AND charge.kind = 'late_fee'
              AND charge.cancelled_at IS NULL
          ), 0)
        )::bigint,
        'uncertain', coverage.fee_rule ->> 'type' IS NULL
      ) ORDER BY coverage.due_on, coverage.bill_id)
      FROM public.billing_cheque_coverage coverage
      JOIN public.billing_bills bill
        ON bill.society_id = coverage.society_id
        AND bill.id = coverage.bill_id
      WHERE coverage.society_id = p_society_id
        AND coverage.cheque_id = cheque.id
    ), '[]'::jsonb)
  ) INTO result;
  RETURN result;
END;
$$;

CREATE FUNCTION public.billing_cheque_confirm_missed_charge(
  p_society_id uuid,
  p_cheque_id uuid,
  p_bill_id uuid,
  p_expected_amount_paise bigint,
  p_expected_period date,
  p_evidence_reference text,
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
  charge jsonb;
  applied_bill public.billing_bills;
  review public.billing_charge_reviews;
  period date := date_trunc('month', p_expected_period)::date;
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
  IF cheque.state <> 'ended'
    OR NOT EXISTS (
      SELECT 1 FROM public.billing_cheque_events event
      WHERE event.society_id = p_society_id
        AND event.cheque_id = cheque.id
        AND event.event_type = 'returned'
        AND event.responsibility = 'payer'
    )
    OR char_length(btrim(p_evidence_reference)) NOT BETWEEN 1 AND 200
  THEN
    RAISE EXCEPTION 'A proven payer return is required before missed charges.'
      USING ERRCODE = '23505';
  END IF;
  preview := public.billing_cheque_preview_missed_charges(
    p_society_id, cheque.id
  );
  SELECT item INTO charge
  FROM jsonb_array_elements(preview -> 'charges') item
  WHERE item ->> 'bill_id' = p_bill_id::text;
  IF charge IS NULL
    OR (charge ->> 'uncertain')::boolean
    OR (charge ->> 'missed_amount_paise')::bigint <> p_expected_amount_paise
    OR charge ->> 'source_period' <> p_expected_period::text
    OR p_expected_amount_paise < 1
  THEN
    RAISE EXCEPTION 'The missed-charge preview changed or remains uncertain.'
      USING ERRCODE = '23505', HINT = 'stale_record';
  END IF;
  IF private.expense_month_closed(p_society_id, p_expected_period) THEN
    RAISE EXCEPTION 'Reopen the open adjustment period before posting charges.'
      USING ERRCODE = '23505';
  END IF;
  INSERT INTO public.billing_bills (
    society_id, unit_id, kind, title, period_start, due_date, total_paise,
    related_bill_id, created_by
  )
  SELECT p_society_id, cheque.unit_id, 'late_fee',
    'Late fee adjustment', period, private.billing_society_today(p_society_id),
    p_expected_amount_paise, p_bill_id, auth.uid()
  RETURNING * INTO applied_bill;
  INSERT INTO public.billing_bill_lines (
    society_id, bill_id, unit_id, period_start, charge_type_id,
    description, amount_paise, created_by
  ) VALUES (
    p_society_id, applied_bill.id, cheque.unit_id, period, NULL,
    'Reviewed missed late fee adjustment', p_expected_amount_paise, auth.uid()
  );
  INSERT INTO public.billing_ledger_entries (
    society_id, unit_id, kind, direction, amount_paise, bill_id, created_by
  ) VALUES (
    p_society_id, cheque.unit_id, 'bill', 'debit',
    p_expected_amount_paise, applied_bill.id, auth.uid()
  );
  INSERT INTO public.billing_charge_reviews (
    society_id, cheque_id, bill_id, charge_kind, source_period, basis,
    missed_amount_paise, prior_amount_paise, state, applied_bill_id,
    confirmed_at, confirmed_by, client_request_id
  ) VALUES (
    p_society_id, cheque.id, p_bill_id, 'late_fee', p_expected_period,
    charge, p_expected_amount_paise,
    (charge ->> 'prior_amount_paise')::bigint, 'applied',
    applied_bill.id, clock_timestamp(), auth.uid(), p_client_request_id
  ) RETURNING * INTO review;
  INSERT INTO public.audit_logs (
    society_id, actor_id, actor_role, action, entity_type, entity_id,
    "after", reason, request_id
  ) VALUES (
    p_society_id, auth.uid(), 'admin', 'billing.cheque.charge_confirm',
    'billing_charge_review', review.id::text,
    jsonb_build_object(
      'cheque_id', cheque.id, 'bill_id', p_bill_id,
      'applied_bill_id', applied_bill.id,
      'amount_paise', p_expected_amount_paise
    ), btrim(p_evidence_reference), p_request_id
  );
  RETURN jsonb_build_object(
    'charge_review_id', review.id,
    'applied_bill_id', applied_bill.id,
    'amount_paise', p_expected_amount_paise
  );
END;
$$;

CREATE FUNCTION public.billing_cheque_follow_up_run(
  p_society_id uuid,
  p_today date,
  p_request_id text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  item record;
  sent integer := 0;
BEGIN
  IF NOT private.module_enabled(p_society_id, 'billing')
    OR NOT private.society_writable(p_society_id)
  THEN
    RETURN jsonb_build_object('follow_up_count', 0);
  END IF;
  FOR item IN
    SELECT coverage.*
    FROM public.billing_cheque_coverage coverage
    JOIN public.billing_cheques cheque
      ON cheque.society_id = coverage.society_id
      AND cheque.id = coverage.cheque_id
    WHERE coverage.society_id = p_society_id
      AND coverage.follow_up_sent_at IS NULL
      AND coverage.ended_at IS NULL
      AND coverage.handover_on + 7 <= p_today
      AND cheque.state IN ('received', 'deposited', 'awaiting_bank_check')
    FOR UPDATE OF coverage
  LOOP
    UPDATE public.billing_cheque_coverage
    SET follow_up_sent_at = clock_timestamp()
    WHERE id = item.id;
    INSERT INTO public.billing_cheque_events (
      society_id, cheque_id, event_type, event_on, note
    ) VALUES (
      item.society_id, item.cheque_id, 'follow_up', p_today,
      'Day seven bank-statement follow-up.'
    );
    PERFORM private.create_notification(
      p_society_id, admin.user_id, 'billing_cheque_follow_up',
      'Check a cheque on the bank statement',
      'Seven days have passed since handover. Check the bank outcome without assuming a return.',
      'billing_cheque', item.cheque_id, p_request_id
    )
    FROM (
      SELECT distinct membership.user_id
      FROM public.memberships membership
      WHERE membership.society_id = p_society_id
        AND membership.status = 'active'
        AND membership.roles && ARRAY['admin']::text[]
        AND membership.user_id IS NOT NULL
    ) admin;
    sent := sent + 1;
  END LOOP;
  RETURN jsonb_build_object('follow_up_count', sent);
END;
$$;

CREATE OR REPLACE FUNCTION public.billing_late_fees_run(
  p_society_id uuid,
  p_today date,
  p_request_id text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  settings jsonb;
  fee jsonb;
  grace integer;
  rounding text;
  period date;
  candidate record;
  bill public.billing_bills;
  uncovered bigint;
  amount numeric;
  mode text;
  new_bill_id uuid;
  charged integer := 0;
  charged_total bigint := 0;
BEGIN
  IF NOT private.module_enabled(p_society_id, 'billing')
    OR NOT private.society_writable(p_society_id)
  THEN RETURN jsonb_build_object('charged_count', 0, 'total_paise', '0'); END IF;
  SELECT config.settings INTO settings FROM public.module_configs config
  WHERE config.society_id = p_society_id AND config.module_key = 'billing'
  FOR SHARE;
  fee := settings -> 'late_fee';
  IF fee IS NULL OR jsonb_typeof(fee) <> 'object' THEN
    RETURN jsonb_build_object('charged_count', 0, 'total_paise', '0');
  END IF;
  SELECT rate.mode INTO mode
  FROM public.billing_interest_rates rate
  WHERE rate.society_id = p_society_id
    AND rate.effective_on <= p_today
  ORDER BY rate.effective_on DESC, rate.created_at DESC
  LIMIT 1;
  IF mode = 'interest' THEN
    RETURN jsonb_build_object('charged_count', 0, 'total_paise', '0');
  END IF;
  grace := coalesce((settings ->> 'grace_days')::integer, 5);
  rounding := coalesce(settings ->> 'rounding', 'rupee');
  period := date_trunc('month', p_today)::date;
  FOR candidate IN
    SELECT current.id, current.unit_id
    FROM public.billing_bills current
    WHERE current.society_id = p_society_id
      AND current.kind IN ('regular', 'fine')
      AND current.cancelled_at IS NULL
      AND current.paid_paise + current.waived_paise < current.total_paise
      AND current.due_date + grace < p_today
      AND NOT EXISTS (
        SELECT 1 FROM public.billing_bills existing
        WHERE existing.society_id = current.society_id
          AND existing.related_bill_id = current.id
          AND existing.kind = 'late_fee'
          AND existing.period_start = period
      )
    ORDER BY current.unit_id, current.due_date, current.id
  LOOP
    SELECT * INTO bill FROM public.billing_bills
    WHERE society_id = p_society_id AND id = candidate.id FOR UPDATE;
    uncovered := bill.total_paise - bill.paid_paise - bill.waived_paise
      - private.billing_bill_cheque_protected(p_society_id, bill.id, p_today);
    CONTINUE WHEN uncovered <= 0;
    amount := CASE fee->>'type'
      WHEN 'flat' THEN (fee->>'value')::numeric
      ELSE round(uncovered * (fee->>'value')::numeric / 100)
    END;
    IF fee->>'type' = 'percent' AND rounding = 'rupee' THEN
      amount := round(amount / 100) * 100;
    END IF;
    CONTINUE WHEN amount < 1;
    INSERT INTO public.billing_bills (
      society_id, unit_id, kind, title, period_start, due_date, total_paise,
      related_bill_id, created_by
    ) VALUES (
      p_society_id, bill.unit_id, 'late_fee',
      btrim(left('Late fee - ' || bill.title, 160)),
      period, p_today, private.billing_checked_amount(amount), bill.id, NULL
    ) ON CONFLICT (society_id, related_bill_id, period_start)
      WHERE kind = 'late_fee'
    DO NOTHING RETURNING id INTO new_bill_id;
    CONTINUE WHEN new_bill_id IS NULL;
    INSERT INTO public.billing_bill_lines (
      society_id, bill_id, unit_id, period_start, charge_type_id,
      description, amount_paise, created_by
    ) VALUES (
      p_society_id, new_bill_id, bill.unit_id, period, NULL,
      btrim(left('Late fee - ' || bill.title, 160)), amount::bigint, NULL
    );
    INSERT INTO public.billing_ledger_entries (
      society_id, unit_id, kind, direction, amount_paise, bill_id, created_by
    ) VALUES (
      p_society_id, bill.unit_id, 'bill', 'debit', amount::bigint,
      new_bill_id, NULL
    );
    PERFORM private.billing_notify_unit(
      p_society_id, bill.unit_id, 'billing_late_fee_added',
      'A late fee was added',
      'A late fee was added because a bill is overdue. View Billing for details.',
      'billing_bill', new_bill_id, p_request_id
    );
    charged := charged + 1;
    charged_total := charged_total + amount::bigint;
  END LOOP;
  IF charged > 0 THEN
    INSERT INTO public.audit_logs (
      society_id, actor_id, actor_role, action, entity_type, entity_id,
      "before", "after", request_id
    ) VALUES (
      p_society_id, NULL, 'system', 'billing.late_fees.apply',
      'billing_late_fee_run', p_today::text, NULL,
      jsonb_build_object(
        'period_start', period, 'charged_count', charged,
        'total_paise', charged_total::text
      ), p_request_id
    );
  END IF;
  RETURN jsonb_build_object(
    'charged_count', charged, 'total_paise', charged_total::text
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.billing_reminders_run(
  p_society_id uuid, p_today date, p_request_id text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  settings jsonb;
  before_days integer;
  on_due boolean;
  overdue_every integer;
  item record;
  unit_count integer := 0;
  sent integer := 0;
BEGIN
  IF NOT private.module_enabled(p_society_id, 'billing')
    OR NOT private.society_writable(p_society_id)
  THEN
    RETURN jsonb_build_object('unit_count', 0, 'notification_count', 0);
  END IF;
  SELECT config.settings INTO settings FROM public.module_configs config
  WHERE config.society_id = p_society_id AND config.module_key = 'billing';
  before_days := coalesce((settings #>> '{reminders,before_due_days}')::integer, 3);
  on_due := coalesce((settings #>> '{reminders,on_due}')::boolean, true);
  overdue_every := coalesce(
    (settings #>> '{reminders,overdue_every_days}')::integer, 7
  );
  FOR item IN
    WITH open_bills AS (
      SELECT bill.id, bill.unit_id, bill.due_date,
        greatest(
          0,
          bill.total_paise - bill.paid_paise - bill.waived_paise
          - private.billing_bill_cheque_protected(
              p_society_id, bill.id, p_today
            )
        ) AS outstanding,
        CASE
          WHEN before_days > 0 AND bill.due_date - p_today = before_days
            THEN 'before_due'
          WHEN on_due AND bill.due_date = p_today THEN 'on_due'
          WHEN p_today > bill.due_date
            AND (p_today - bill.due_date) % overdue_every = 0
            THEN 'overdue'
        END AS reminder
      FROM public.billing_bills bill
      WHERE bill.society_id = p_society_id
        AND bill.cancelled_at IS NULL
        AND bill.paid_paise + bill.waived_paise < bill.total_paise
    )
    SELECT open_bills.unit_id, open_bills.reminder,
      sum(open_bills.outstanding) AS outstanding,
      min(open_bills.due_date) AS due_date,
      (array_agg(open_bills.id ORDER BY open_bills.due_date, open_bills.id))[1]
        AS bill_id
    FROM open_bills
    WHERE open_bills.reminder IS NOT NULL AND open_bills.outstanding > 0
    GROUP BY open_bills.unit_id, open_bills.reminder
    ORDER BY open_bills.unit_id, open_bills.reminder
  LOOP
    unit_count := unit_count + 1;
    sent := sent + private.billing_notify_unit(
      p_society_id, item.unit_id, 'billing_reminder_' || item.reminder,
      CASE item.reminder
        WHEN 'before_due' THEN 'Society dues are due soon'
        WHEN 'on_due' THEN 'Society dues are due today'
        ELSE 'Society dues are overdue'
      END,
      'Rs. ' || private.billing_rupees(item.outstanding)
        || ' is currently uncovered. Open Billing to pay.',
      'billing_bill', item.bill_id, p_request_id
    );
  END LOOP;
  RETURN jsonb_build_object(
    'unit_count', unit_count, 'notification_count', sent
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.billing_interest_run(
  p_society_id uuid,
  p_today date,
  p_request_id text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  period date := date_trunc('month', p_today)::date - interval '1 month';
  period_end date := period + interval '1 month - 1 day';
  grace integer;
  unit_item record;
  new_bill_id uuid;
  charged_count integer := 0;
  charged_total bigint := 0;
BEGIN
  IF NOT private.module_enabled(p_society_id, 'billing')
    OR NOT private.society_writable(p_society_id)
  THEN
    RETURN jsonb_build_object('charged_count', 0, 'total_paise', '0');
  END IF;
  SELECT coalesce((config.settings ->> 'grace_days')::integer, 5)
  INTO grace
  FROM public.module_configs config
  WHERE config.society_id = p_society_id AND config.module_key = 'billing';
  FOR unit_item IN
    WITH eligible_days AS (
      SELECT bill.unit_id, bill.id AS bill_id, day.day::date,
        greatest(
          0,
          bill.total_paise - bill.paid_paise - bill.waived_paise
          - private.billing_bill_cheque_protected(
              p_society_id, bill.id, day.day::date
            )
        ) AS principal_paise
      FROM public.billing_bills bill
      CROSS JOIN LATERAL generate_series(
        greatest(period, bill.due_date + grace + 1)::date,
        period_end, interval '1 day'
      ) day(day)
      WHERE bill.society_id = p_society_id
        AND bill.kind = 'regular'
        AND bill.cancelled_at IS NULL
        AND bill.paid_paise + bill.waived_paise < bill.total_paise
        AND bill.due_date + grace < period_end
    ),
    calculated AS (
      SELECT days.unit_id,
        days.principal_paise::numeric
          * rate.rate_basis_points::numeric / 10000 / 365 AS daily_interest
      FROM eligible_days days
      JOIN LATERAL (
        SELECT mode, rate_basis_points
        FROM public.billing_interest_rates rate
        WHERE rate.society_id = p_society_id
          AND rate.effective_on <= days.day
        ORDER BY rate.effective_on DESC, rate.created_at DESC
        LIMIT 1
      ) rate ON rate.mode IN ('interest', 'both')
        AND rate.rate_basis_points IS NOT NULL
      WHERE days.principal_paise > 0
    )
    SELECT unit_id, round(sum(daily_interest))::bigint AS amount_paise
    FROM calculated
    GROUP BY unit_id
    HAVING round(sum(daily_interest))::bigint > 0
  LOOP
    INSERT INTO public.billing_bills (
      society_id, unit_id, kind, title, period_start, due_date,
      total_paise, created_by
    ) VALUES (
      p_society_id, unit_item.unit_id, 'interest',
      'Interest - ' || to_char(period, 'Mon YYYY'),
      period, p_today, private.billing_checked_amount(unit_item.amount_paise), NULL
    )
    ON CONFLICT (society_id, unit_id, period_start)
      WHERE kind = 'interest' AND cancelled_at IS NULL
    DO NOTHING RETURNING id INTO new_bill_id;
    CONTINUE WHEN new_bill_id IS NULL;
    INSERT INTO public.billing_bill_lines (
      society_id, bill_id, unit_id, period_start, charge_type_id,
      description, amount_paise, created_by
    ) VALUES (
      p_society_id, new_bill_id, unit_item.unit_id, period, NULL,
      'Simple interest at recorded yearly rates', unit_item.amount_paise, NULL
    );
    INSERT INTO public.billing_ledger_entries (
      society_id, unit_id, kind, direction, amount_paise, bill_id, created_by
    ) VALUES (
      p_society_id, unit_item.unit_id, 'bill', 'debit',
      unit_item.amount_paise, new_bill_id, NULL
    );
    charged_count := charged_count + 1;
    charged_total := charged_total + unit_item.amount_paise;
  END LOOP;
  RETURN jsonb_build_object(
    'charged_count', charged_count, 'total_paise', charged_total::text
  );
END;
$$;

REVOKE ALL ON FUNCTION
  public.billing_interest_rate_save(uuid, text, integer, date, text, uuid, text),
  public.billing_cheque_preview_missed_charges(uuid, uuid),
  public.billing_cheque_confirm_missed_charge(
    uuid, uuid, uuid, bigint, date, text, uuid, text
  ),
  public.billing_cheque_follow_up_run(uuid, date, text),
  public.billing_late_fees_run(uuid, date, text),
  public.billing_reminders_run(uuid, date, text),
  public.billing_interest_run(uuid, date, text)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION
  public.billing_interest_rate_save(uuid, text, integer, date, text, uuid, text),
  public.billing_cheque_preview_missed_charges(uuid, uuid),
  public.billing_cheque_confirm_missed_charge(
    uuid, uuid, uuid, bigint, date, text, uuid, text
  )
  TO authenticated;
GRANT EXECUTE ON FUNCTION
  public.billing_cheque_follow_up_run(uuid, date, text),
  public.billing_late_fees_run(uuid, date, text),
  public.billing_reminders_run(uuid, date, text),
  public.billing_interest_run(uuid, date, text)
  TO service_role;
