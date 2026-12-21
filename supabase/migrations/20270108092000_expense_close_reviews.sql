-- P78C immutable month and financial-year close review snapshots.
CREATE TABLE public.expense_close_reviews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  society_id uuid NOT NULL REFERENCES public.societies (id) ON DELETE RESTRICT,
  review_kind text NOT NULL CHECK (review_kind IN ('month', 'year')),
  period_start date NOT NULL,
  period_end date NOT NULL,
  financial_year_start date,
  revision integer NOT NULL CHECK (revision > 0),
  status text NOT NULL
    CHECK (status IN ('reviewed', 'reviewed_with_exceptions')),
  applicable_periods jsonb NOT NULL,
  source_versions jsonb NOT NULL,
  checks jsonb NOT NULL,
  exceptions jsonb NOT NULL,
  explanations jsonb NOT NULL,
  frozen_inputs jsonb NOT NULL,
  client_request_id uuid NOT NULL,
  reviewed_by uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  reviewed_at timestamptz NOT NULL DEFAULT now(),
  invalidated_by uuid REFERENCES public.profiles (id) ON DELETE RESTRICT,
  invalidated_at timestamptz,
  invalidation_reason text,
  CONSTRAINT expense_close_reviews_period_check
    CHECK (period_end >= period_start),
  CONSTRAINT expense_close_reviews_kind_check
    CHECK (
      (
        review_kind = 'month'
        AND extract(day FROM period_start) = 1
        AND period_end = (period_start + interval '1 month - 1 day')::date
        AND financial_year_start IS NULL
      )
      OR (
        review_kind = 'year'
        AND extract(day FROM period_start) = 1
        AND extract(month FROM period_start) = 4
        AND period_end = (period_start + interval '1 year - 1 day')::date
        AND financial_year_start = period_start
      )
    ),
  CONSTRAINT expense_close_reviews_invalidation_check
    CHECK (
      (
        invalidated_at IS NULL AND invalidated_by IS NULL
        AND invalidation_reason IS NULL
      ) OR (
        invalidated_at IS NOT NULL AND invalidated_by IS NOT NULL
        AND invalidation_reason = btrim(invalidation_reason)
        AND char_length(invalidation_reason) BETWEEN 1 AND 1000
      )
    ),
  CONSTRAINT expense_close_reviews_request_key
    UNIQUE (society_id, reviewed_by, client_request_id),
  CONSTRAINT expense_close_reviews_revision_key
    UNIQUE (society_id, review_kind, period_start, revision),
  CONSTRAINT expense_close_reviews_society_id_id_key
    UNIQUE (society_id, id)
);
CREATE INDEX expense_close_reviews_period_idx
  ON public.expense_close_reviews (
    society_id, review_kind, period_start, reviewed_at DESC
  );
CREATE UNIQUE INDEX expense_close_reviews_current_key
  ON public.expense_close_reviews (society_id, review_kind, period_start)
  WHERE invalidated_at IS NULL;
CREATE INDEX expense_close_reviews_actor_idx
  ON public.expense_close_reviews (society_id, reviewed_by, reviewed_at DESC);
ALTER TABLE public.expense_close_reviews ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.expense_close_reviews
  FROM PUBLIC, anon, authenticated, service_role;
CREATE POLICY expense_close_reviews_no_direct_access
  ON public.expense_close_reviews FOR ALL TO authenticated
  USING (false) WITH CHECK (false);

CREATE FUNCTION private.expense_close_review_guard()
RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF TG_OP = 'DELETE' OR TG_OP = 'TRUNCATE' OR old.id IS DISTINCT FROM new.id
    OR old.society_id IS DISTINCT FROM new.society_id
    OR old.review_kind IS DISTINCT FROM new.review_kind
    OR old.period_start IS DISTINCT FROM new.period_start
    OR old.period_end IS DISTINCT FROM new.period_end
    OR old.revision IS DISTINCT FROM new.revision
    OR old.status IS DISTINCT FROM new.status
    OR old.applicable_periods IS DISTINCT FROM new.applicable_periods
    OR old.source_versions IS DISTINCT FROM new.source_versions
    OR old.checks IS DISTINCT FROM new.checks
    OR old.exceptions IS DISTINCT FROM new.exceptions
    OR old.explanations IS DISTINCT FROM new.explanations
    OR old.frozen_inputs IS DISTINCT FROM new.frozen_inputs
  THEN
    RAISE EXCEPTION 'Close review snapshots are immutable.' USING ERRCODE = '55000';
  END IF;
  RETURN new;
END;
$$;
REVOKE ALL ON FUNCTION private.expense_close_review_guard()
  FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER expense_close_reviews_guard
  BEFORE UPDATE OR DELETE ON public.expense_close_reviews
  FOR EACH ROW EXECUTE FUNCTION private.expense_close_review_guard();
CREATE TRIGGER expense_close_reviews_no_truncate
  BEFORE TRUNCATE ON public.expense_close_reviews
  FOR EACH STATEMENT EXECUTE FUNCTION private.expense_close_review_guard();

CREATE FUNCTION public.expense_close_checks(
  p_society_id uuid,
  p_month date
)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  month_end date;
  vendor_enabled boolean := private.module_enabled(p_society_id, 'vendor');
  billing_enabled boolean := private.module_enabled(p_society_id, 'billing');
  funds_enabled boolean := private.module_enabled(p_society_id, 'expense')
    AND EXISTS (
      SELECT 1 FROM public.expense_fund_openings
      WHERE society_id = p_society_id
    );
BEGIN
  PERFORM private.expense_authorize(p_society_id, 'read');
  IF p_month IS NULL OR extract(day FROM p_month) <> 1
    OR p_month > date_trunc('month', private.housekeeping_local_date(p_society_id))::date
  THEN
    RAISE EXCEPTION 'Choose a valid close month.' USING ERRCODE = '22023';
  END IF;
  month_end := (p_month + interval '1 month - 1 day')::date;
  RETURN (
    WITH account_checks AS (
      SELECT account.id, account.name, account.account_type,
        CASE WHEN account.opening_on <= month_end THEN
          private.expense_balance(p_society_id, account.id, month_end)
        END AS book_balance_paise,
        (
          SELECT item.running_balance_paise
          FROM public.expense_statement_items AS item
          WHERE item.society_id = p_society_id
            AND item.account_id = account.id
            AND item.statement_date <= month_end
            AND item.running_balance_paise IS NOT NULL
          ORDER BY item.statement_date DESC, item.source_page DESC,
            item.source_row DESC, item.created_at DESC, item.id
          LIMIT 1
        ) AS bank_balance_paise
      FROM public.expense_accounts AS account
      WHERE account.society_id = p_society_id
        AND account.opening_on <= month_end
    ),
    opening_checks AS (
      SELECT account.id AS account_id, account.name,
        prior_balance.opening_paise AS previous_closing_paise,
        next_balance.opening_paise AS current_opening_paise
      FROM public.expense_accounts account
      LEFT JOIN LATERAL (
        SELECT batch.closing_balance_paise AS opening_paise
        FROM public.expense_statement_batches batch
        JOIN (
          SELECT item.batch_id, max(item.statement_date) AS last_date
          FROM public.expense_statement_items item
          WHERE item.society_id = p_society_id
            AND item.account_id = account.id
          GROUP BY item.batch_id
        ) period ON period.batch_id = batch.id
        WHERE batch.society_id = p_society_id
          AND batch.account_id = account.id
          AND batch.format = 'pdf'
          AND date_trunc('month', period.last_date)::date =
            (p_month - interval '1 month')::date
        ORDER BY batch.created_at DESC, batch.id
        LIMIT 1
      ) prior_balance ON true
      LEFT JOIN LATERAL (
        SELECT batch.opening_balance_paise AS opening_paise
        FROM public.expense_statement_batches batch
        JOIN (
          SELECT item.batch_id, min(item.statement_date) AS first_date
          FROM public.expense_statement_items item
          WHERE item.society_id = p_society_id
            AND item.account_id = account.id
          GROUP BY item.batch_id
        ) period ON period.batch_id = batch.id
        WHERE batch.society_id = p_society_id
          AND batch.account_id = account.id
          AND batch.format = 'pdf' AND period.first_date >= p_month
          AND date_trunc('month', period.first_date)::date = p_month
        ORDER BY batch.created_at, batch.id
        LIMIT 1
      ) next_balance ON true
      WHERE account.society_id = p_society_id
        AND account.account_type = 'bank'
        AND date_trunc('month', account.opening_on)::date < p_month
    ),
    exceptions AS (
      SELECT jsonb_build_object(
        'code', 'account_difference',
        'label', 'Account difference: ' || account.name,
        'account_id', account.id,
        'amount_paise', account.book_balance_paise - account.bank_balance_paise
      ) AS value
      FROM account_checks account
      WHERE account.account_type = 'bank'
        AND account.bank_balance_paise IS NOT NULL
        AND account.book_balance_paise <> account.bank_balance_paise
      UNION ALL
      SELECT jsonb_build_object(
        'code', 'account_unavailable',
        'label', 'Bank evidence unavailable: ' || account.name,
        'account_id', account.id
      )
      FROM account_checks account
      WHERE account.account_type = 'bank'
        AND account.bank_balance_paise IS NULL
      UNION ALL
      SELECT jsonb_build_object(
        'code', 'old_unmatched',
        'label', 'Old unmatched bank amount',
        'amount_paise', old_money.amount_paise
      )
      FROM (
        SELECT coalesce(sum(item.amount_paise - coalesce(allocation.total, 0)), 0)::bigint
          AS amount_paise
        FROM public.expense_statement_items AS item
        LEFT JOIN LATERAL (
          SELECT sum(active.amount_paise) AS total
          FROM public.expense_statement_allocations AS active
          WHERE active.statement_item_id = item.id
            AND active.undone_at IS NULL
        ) allocation ON true
        WHERE item.society_id = p_society_id
          AND item.status <> 'cancelled'
          AND item.statement_date < month_end - 30
          AND item.amount_paise > coalesce(allocation.total, 0)
      ) old_money
      WHERE old_money.amount_paise > 0
      UNION ALL
      SELECT jsonb_build_object(
        'code', 'cash_unavailable',
        'label', 'Cash count unavailable'
      )
      WHERE EXISTS (
        SELECT 1 FROM public.expense_accounts account
        WHERE account.society_id = p_society_id
          AND account.account_type = 'cash' AND account.opening_on <= month_end
      ) AND NOT EXISTS (
        SELECT 1 FROM public.expense_cash_counts count
        JOIN public.expense_accounts account
          ON account.society_id = count.society_id
          AND account.id = count.account_id
        WHERE count.society_id = p_society_id
          AND count.count_date <= month_end
          AND account.account_type = 'cash'
      )
      UNION ALL
      SELECT jsonb_build_object(
        'code', 'pending_expenses',
        'label', 'Expense approvals still outstanding',
        'count', pending.count
      )
      FROM (
        SELECT count(*)::integer AS count
        FROM public.expenses expense
        WHERE expense.society_id = p_society_id
          AND expense.status = 'pending_approval'
          AND expense.spent_on BETWEEN p_month AND month_end
      ) pending
      WHERE pending.count > 0
      UNION ALL
      SELECT jsonb_build_object(
        'code', 'opening_difference',
        'label', 'Opening difference: ' || opening.name,
        'account_id', opening.account_id,
        'amount_paise',
          opening.current_opening_paise - opening.previous_closing_paise
      )
      FROM opening_checks opening
      WHERE opening.previous_closing_paise IS NOT NULL
        AND opening.current_opening_paise IS NOT NULL
        AND opening.previous_closing_paise <> opening.current_opening_paise
      UNION ALL
      SELECT jsonb_build_object(
        'code', 'opening_unavailable',
        'label', 'Opening comparison unavailable: ' || opening.name,
        'account_id', opening.account_id
      )
      FROM opening_checks opening
      WHERE opening.previous_closing_paise IS NULL
        OR opening.current_opening_paise IS NULL
      UNION ALL
      SELECT jsonb_build_object(
        'code', 'advances_unavailable',
        'label', 'Billing advance balance unavailable for this cutoff'
      )
      WHERE billing_enabled
      UNION ALL
      SELECT jsonb_build_object(
        'code', 'held_deposits_unavailable',
        'label', 'Held deposit balance unavailable for this cutoff'
      )
      WHERE private.module_enabled(p_society_id, 'amenity')
    )
    SELECT jsonb_build_object(
      'month', p_month, 'month_end', month_end,
      'month_closed', private.expense_month_closed(p_society_id, p_month),
      'accounts', coalesce((
        SELECT jsonb_agg(jsonb_build_object(
          'account_id', account_check.id, 'account', account_check.name,
          'account_type', account_check.account_type,
          'book_balance_paise', account_check.book_balance_paise,
          'bank_balance_paise', account_check.bank_balance_paise,
          'difference_paise', CASE
            WHEN account_check.account_type = 'bank'
              AND account_check.bank_balance_paise IS NOT NULL
            THEN account_check.book_balance_paise
              - account_check.bank_balance_paise
          END,
          'availability', CASE
            WHEN account_check.account_type = 'bank'
              AND account_check.bank_balance_paise IS NULL
              THEN 'unavailable'
            ELSE 'available'
          END
        ) ORDER BY account_check.account_type, lower(account_check.name),
          account_check.id)
        FROM account_checks AS account_check
      ), '[]'::jsonb),
      'opening_checks', coalesce((
        SELECT jsonb_agg(jsonb_build_object(
          'account_id', opening.account_id,
          'account', opening.name,
          'previous_closing_paise', opening.previous_closing_paise,
          'current_opening_paise', opening.current_opening_paise,
          'difference_paise', CASE
            WHEN opening.previous_closing_paise IS NOT NULL
              AND opening.current_opening_paise IS NOT NULL
            THEN opening.current_opening_paise - opening.previous_closing_paise
          END
        ) ORDER BY lower(opening.name), opening.account_id)
        FROM opening_checks opening
      ), '[]'::jsonb),
      'cash', jsonb_build_object(
        'availability', CASE WHEN EXISTS (
          SELECT 1 FROM public.expense_cash_counts count
          WHERE count.society_id = p_society_id
            AND count.count_date <= month_end
        ) THEN 'available' ELSE 'unavailable' END,
        'latest_difference_paise', (
          SELECT count.counted_paise - count.book_paise
          FROM public.expense_cash_counts count
          WHERE count.society_id = p_society_id
            AND count.count_date <= month_end
          ORDER BY count.count_date DESC, count.created_at DESC, count.id
          LIMIT 1
        )
      ),
      'advances', jsonb_build_object(
        'availability', CASE WHEN billing_enabled THEN 'unavailable' ELSE 'disabled' END,
        'amount_paise', null
      ),
      'held_deposits', jsonb_build_object(
        'availability', CASE WHEN private.module_enabled(p_society_id, 'amenity')
          THEN 'unavailable' ELSE 'disabled' END,
        'amount_paise', null
      ),
      'funds', jsonb_build_object(
        'availability', CASE WHEN funds_enabled THEN 'available' ELSE 'disabled' END,
        'exception_count', CASE WHEN funds_enabled THEN jsonb_array_length(
          public.expense_fund_reconciliation(p_society_id, p_month)->'reasons'
        ) ELSE null END
      ),
      'unpaid_suppliers', jsonb_build_object(
        'availability', CASE WHEN vendor_enabled THEN 'available' ELSE 'disabled' END,
        'amount_paise', CASE WHEN vendor_enabled THEN coalesce((
          SELECT sum(greatest(
            bill.amount_paise - coalesce(payment.paid_paise, 0), 0
          ))
          FROM public.vendor_bills bill
          LEFT JOIN LATERAL (
            SELECT sum(active.amount_paise) AS paid_paise
            FROM public.vendor_bill_payments active
            WHERE active.society_id = bill.society_id
              AND active.bill_id = bill.id AND active.unlinked_at IS NULL
          ) payment ON true
          WHERE bill.society_id = p_society_id
            AND bill.cancelled_at IS NULL AND bill.invoice_date <= month_end
        ), 0)::bigint ELSE null END
      ),
      'exceptions', coalesce((
        SELECT jsonb_agg(value ORDER BY value->>'code', value->>'label')
        FROM exceptions
      ), '[]'::jsonb)
    )
  );
END;
$$;

CREATE FUNCTION public.expense_close_review_create(
  p_society_id uuid,
  p_month date,
  p_explanations jsonb,
  p_client_request_id uuid,
  p_request_trace text
)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  previous public.expense_close_reviews;
  checks jsonb;
  exception jsonb;
  code text;
  explanation text;
  revision integer;
  review_id uuid;
  exceptions jsonb;
BEGIN
  PERFORM private.expense_authorize(p_society_id, 'manage');
  PERFORM private.expense_check_trace(p_request_trace);
  IF p_month IS NULL OR extract(day FROM p_month) <> 1
    OR p_month >= date_trunc('month', private.housekeeping_local_date(p_society_id))::date
    OR p_explanations IS NULL OR jsonb_typeof(p_explanations) <> 'object'
    OR p_client_request_id IS NULL
  THEN
    RAISE EXCEPTION 'Choose a finished month and its review basis.'
      USING ERRCODE = '22023';
  END IF;
  SELECT * INTO previous FROM public.expense_close_reviews
  WHERE society_id = p_society_id AND reviewed_by = auth.uid()
    AND client_request_id = p_client_request_id;
  IF FOUND THEN
    IF previous.review_kind <> 'month' OR previous.period_start <> p_month
      OR previous.explanations IS DISTINCT FROM p_explanations
    THEN
      RAISE EXCEPTION 'Close review retry changed.' USING ERRCODE = '23505';
    END IF;
    RETURN previous.id;
  END IF;
  PERFORM private.expense_lock_books(p_society_id);
  checks := public.expense_close_checks(p_society_id, p_month);
  exceptions := checks->'exceptions';
  FOR exception IN SELECT value FROM jsonb_array_elements(exceptions)
  LOOP
    code := exception->>'code';
    IF code = 'pending_expenses' THEN
      RAISE EXCEPTION 'Decide pending expenses before closing the month.'
        USING ERRCODE = '23514';
    END IF;
    explanation := NULLIF(
      btrim(coalesce(p_explanations->>code, p_explanations->>'general')), ''
    );
    IF explanation IS NULL OR char_length(explanation) > 1000 THEN
      RAISE EXCEPTION 'Explain every unresolved close difference.'
        USING ERRCODE = '22023';
    END IF;
  END LOOP;
  IF NOT private.expense_month_closed(p_society_id, p_month) THEN
    PERFORM public.expense_month_close(p_society_id, p_month, p_request_trace);
  END IF;
  SELECT coalesce(max(old.revision), 0) + 1 INTO revision
  FROM public.expense_close_reviews AS old
  WHERE old.society_id = p_society_id AND old.review_kind = 'month'
    AND old.period_start = p_month;
  INSERT INTO public.expense_close_reviews (
    society_id, review_kind, period_start, period_end, revision, status,
    applicable_periods, source_versions, checks, exceptions, explanations,
    frozen_inputs, client_request_id, reviewed_by
  ) VALUES (
    p_society_id, 'month', p_month,
    (p_month + interval '1 month - 1 day')::date, revision,
    CASE WHEN jsonb_array_length(exceptions) = 0
      THEN 'reviewed' ELSE 'reviewed_with_exceptions' END,
    jsonb_build_array(p_month),
    jsonb_build_object(
      'closed_at', (
        SELECT lock.locked_at FROM public.expense_month_locks lock
        WHERE lock.society_id = p_society_id AND lock.month = p_month
      )
    ),
    checks, exceptions, p_explanations,
    checks || jsonb_build_object(
      'reviewed_at', clock_timestamp(), 'voucher_cutoff',
      coalesce((
        SELECT jsonb_agg(voucher.voucher_no ORDER BY voucher.voucher_no)
        FROM (
          SELECT private.expense_voucher_label(
            voucher.voucher_type, voucher.financial_year, voucher.sequence
          ) AS voucher_no
          FROM public.expense_book_entries AS entry
          JOIN public.expense_vouchers AS voucher
            ON voucher.society_id = entry.society_id
            AND voucher.entry_id = entry.id
          WHERE entry.society_id = p_society_id
            AND entry.entry_date BETWEEN p_month
              AND (p_month + interval '1 month - 1 day')::date
        ) voucher
      ), '[]'::jsonb)
    ), p_client_request_id, auth.uid()
  ) RETURNING id INTO review_id;
  INSERT INTO public.audit_logs (
    society_id, actor_id, actor_role, action, entity_type, entity_id,
    "before", "after", request_id
  ) VALUES (
    p_society_id, auth.uid(), 'admin', 'expense.close_review.create',
    'expense_close_review', review_id::text, NULL,
    jsonb_build_object(
      'review_kind', 'month', 'period_start', p_month, 'revision', revision,
      'exception_count', jsonb_array_length(exceptions)
    ), p_request_trace
  );
  RETURN review_id;
END;
$$;

CREATE FUNCTION public.expense_close_review_history(
  p_society_id uuid,
  p_period_start date DEFAULT NULL
)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM private.expense_authorize(p_society_id, 'read');
  RETURN coalesce((
    SELECT jsonb_agg(jsonb_build_object(
      'id', review.id, 'review_kind', review.review_kind,
      'period_start', review.period_start, 'period_end', review.period_end,
      'financial_year_start', review.financial_year_start,
      'revision', review.revision, 'status', review.status,
      'checks', CASE WHEN private.has_role(
        p_society_id, ARRAY['admin']::text[]
      ) THEN review.checks ELSE jsonb_build_object(
        'exception_count', jsonb_array_length(review.exceptions)
      ) END,
      'exceptions', review.exceptions,
      'explanations', CASE WHEN private.has_role(
        p_society_id, ARRAY['admin']::text[]
      ) THEN review.explanations ELSE '{}'::jsonb END,
      'frozen_inputs', CASE WHEN private.has_role(
        p_society_id, ARRAY['admin']::text[]
      ) THEN review.frozen_inputs ELSE '{}'::jsonb END,
      'reviewed_at', review.reviewed_at,
      'reviewed_by', reviewer.full_name,
      'invalidated_at', review.invalidated_at,
      'invalidation_reason', review.invalidation_reason
    ) ORDER BY review.period_start DESC, review.revision DESC, review.id)
    FROM public.expense_close_reviews AS review
    JOIN public.profiles AS reviewer ON reviewer.id = review.reviewed_by
    WHERE review.society_id = p_society_id
      AND (p_period_start IS NULL OR review.period_start = p_period_start)
  ), '[]'::jsonb);
END;
$$;

CREATE FUNCTION public.expense_year_review_create(
  p_society_id uuid,
  p_financial_year_start date,
  p_explanations jsonb,
  p_client_request_id uuid,
  p_request_trace text
)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  previous public.expense_close_reviews;
  year_end date;
  first_applicable date;
  last_applicable date;
  month date;
  missing_months jsonb := '[]'::jsonb;
  checks jsonb := '[]'::jsonb;
  month_check jsonb;
  exceptions jsonb;
  review_id uuid;
  revision integer;
  year_explanation text;
BEGIN
  PERFORM private.expense_authorize(p_society_id, 'manage');
  PERFORM private.expense_check_trace(p_request_trace);
  IF p_financial_year_start IS NULL OR extract(month FROM p_financial_year_start) <> 4
    OR extract(day FROM p_financial_year_start) <> 1
    OR p_explanations IS NULL OR jsonb_typeof(p_explanations) <> 'object'
    OR p_client_request_id IS NULL
  THEN
    RAISE EXCEPTION 'Choose an April financial year and explanations.'
      USING ERRCODE = '22023';
  END IF;
  SELECT * INTO previous FROM public.expense_close_reviews
  WHERE society_id = p_society_id AND reviewed_by = auth.uid()
    AND client_request_id = p_client_request_id;
  IF FOUND THEN
    IF previous.review_kind <> 'year'
      OR previous.period_start <> p_financial_year_start
      OR previous.explanations IS DISTINCT FROM p_explanations
    THEN
      RAISE EXCEPTION 'Year review retry changed.' USING ERRCODE = '23505';
    END IF;
    RETURN previous.id;
  END IF;
  year_end := (p_financial_year_start + interval '1 year - 1 day')::date;
  SELECT min(opening_on) INTO first_applicable
  FROM public.expense_accounts WHERE society_id = p_society_id;
  IF first_applicable IS NULL THEN
    RAISE EXCEPTION 'Add Accounts before reviewing a year.' USING ERRCODE = '23514';
  END IF;
  first_applicable := greatest(
    p_financial_year_start, date_trunc('month', first_applicable)::date
  );
  last_applicable := least(
    year_end,
    (date_trunc('month', private.housekeeping_local_date(p_society_id))
      - interval '1 day')::date
  );
  month := first_applicable;
  WHILE month <= last_applicable LOOP
    IF NOT private.expense_month_closed(p_society_id, month) THEN
      missing_months := missing_months || jsonb_build_array(month);
    ELSE
      month_check := public.expense_close_checks(p_society_id, month);
      checks := checks || jsonb_build_array(month_check);
    END IF;
    month := (month + interval '1 month')::date;
  END LOOP;
  IF jsonb_array_length(missing_months) > 0 THEN
    RAISE EXCEPTION 'Close every applicable month before reviewing the year.'
      USING ERRCODE = '23514';
  END IF;
  exceptions := coalesce((
    SELECT jsonb_agg(exception)
    FROM jsonb_array_elements(checks) AS month_checks(value),
      jsonb_array_elements(month_checks.value->'exceptions') AS entries(exception)
  ), '[]'::jsonb);
  year_explanation := NULLIF(btrim(p_explanations->>'year'), '');
  IF jsonb_array_length(exceptions) > 0
    AND (year_explanation IS NULL OR char_length(year_explanation) > 1000)
  THEN
    RAISE EXCEPTION 'Explain the remaining year exceptions.'
      USING ERRCODE = '22023';
  END IF;
  SELECT coalesce(max(old.revision), 0) + 1 INTO revision
  FROM public.expense_close_reviews AS old
  WHERE old.society_id = p_society_id AND old.review_kind = 'year'
    AND old.period_start = p_financial_year_start;
  INSERT INTO public.expense_close_reviews (
    society_id, review_kind, period_start, period_end, financial_year_start,
    revision, status, applicable_periods, source_versions, checks, exceptions,
    explanations, frozen_inputs, client_request_id, reviewed_by
  ) VALUES (
    p_society_id, 'year', p_financial_year_start, year_end,
    p_financial_year_start, revision,
    CASE WHEN jsonb_array_length(exceptions) = 0
      THEN 'reviewed' ELSE 'reviewed_with_exceptions' END,
    coalesce((
      SELECT jsonb_agg(period.month ORDER BY period.month)
      FROM generate_series(first_applicable, last_applicable, interval '1 month')
        AS period(month)
    ), '[]'::jsonb),
    jsonb_build_object(
      'first_month', first_applicable, 'last_month', last_applicable,
      'part_year', first_applicable > p_financial_year_start
        OR last_applicable < year_end
    ),
    jsonb_build_object('months', checks), exceptions, p_explanations,
    jsonb_build_object(
      'reviewed_at', clock_timestamp(),
      'part_year', first_applicable > p_financial_year_start
        OR last_applicable < year_end,
      'months', checks,
      'resident_totals', (
        SELECT jsonb_build_object(
          'receipts_paise', coalesce(sum(CASE WHEN entry.direction = 'in'
            THEN entry.amount_paise ELSE 0 END), 0)::bigint,
          'spending_paise', coalesce(sum(CASE WHEN entry.direction = 'out'
            THEN entry.amount_paise ELSE 0 END), 0)::bigint,
          'net_movement_paise', coalesce(sum(CASE entry.direction
            WHEN 'in' THEN entry.amount_paise ELSE -entry.amount_paise END), 0)::bigint
        )
        FROM public.expense_book_entries entry
        WHERE entry.society_id = p_society_id
          AND entry.entry_date BETWEEN p_financial_year_start AND year_end
      )
    ), p_client_request_id, auth.uid()
  ) RETURNING id INTO review_id;
  INSERT INTO public.audit_logs (
    society_id, actor_id, actor_role, action, entity_type, entity_id,
    "before", "after", request_id
  ) VALUES (
    p_society_id, auth.uid(), 'admin', 'expense.year_review.create',
    'expense_close_review', review_id::text, NULL,
    jsonb_build_object(
      'financial_year_start', p_financial_year_start, 'revision', revision,
      'exception_count', jsonb_array_length(exceptions)
    ), p_request_trace
  );
  RETURN review_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.expense_month_reopen(
  p_society_id uuid, p_month date, p_reason text, p_request_trace text
)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  clean_reason text := NULLIF(btrim(p_reason), '');
BEGIN
  PERFORM private.expense_authorize(p_society_id, 'manage');
  PERFORM private.expense_check_trace(p_request_trace);
  IF p_month IS NULL OR clean_reason IS NULL OR char_length(clean_reason) > 1000 THEN
    RAISE EXCEPTION 'A reason is required to reopen a month.' USING ERRCODE = '22023';
  END IF;
  PERFORM private.expense_lock_books(p_society_id);
  DELETE FROM public.expense_month_locks
  WHERE society_id = p_society_id AND month = p_month;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'The month is not closed.' USING ERRCODE = 'P0002';
  END IF;
  UPDATE public.expense_close_reviews
  SET invalidated_by = auth.uid(), invalidated_at = clock_timestamp(),
      invalidation_reason = clean_reason
  WHERE society_id = p_society_id AND invalidated_at IS NULL
    AND (
      review_kind = 'month' AND period_start = p_month
      OR review_kind = 'year'
        AND p_month BETWEEN period_start AND period_end
    );
  INSERT INTO public.audit_logs (
    society_id, actor_id, actor_role, action, entity_type, entity_id,
    "before", "after", request_id
  ) VALUES (
    p_society_id, auth.uid(), 'admin', 'expense.month.reopen', 'expense_month',
    p_month::text, jsonb_build_object('closed', true),
    jsonb_build_object('closed', false, 'reason', clean_reason), p_request_trace
  );
END;
$$;

REVOKE ALL ON FUNCTION public.expense_close_checks(uuid, date)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.expense_close_review_create(
  uuid, date, jsonb, uuid, text
) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.expense_close_review_history(uuid, date)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.expense_year_review_create(
  uuid, date, jsonb, uuid, text
) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.expense_close_checks(uuid, date) TO authenticated;
GRANT EXECUTE ON FUNCTION public.expense_close_review_create(
  uuid, date, jsonb, uuid, text
) TO authenticated;
GRANT EXECUTE ON FUNCTION public.expense_close_review_history(uuid, date)
  TO authenticated;
GRANT EXECUTE ON FUNCTION public.expense_year_review_create(
  uuid, date, jsonb, uuid, text
) TO authenticated;
