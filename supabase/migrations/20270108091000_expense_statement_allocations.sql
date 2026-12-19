-- P78B explicit partial and grouped statement-to-book allocations.
ALTER TABLE public.expense_statement_items
  ADD CONSTRAINT expense_statement_items_account_id_key
    UNIQUE (society_id, account_id, id);

CREATE TABLE public.expense_statement_allocations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  society_id uuid NOT NULL,
  account_id uuid NOT NULL,
  statement_item_id uuid NOT NULL,
  book_entry_id uuid NOT NULL,
  amount_paise bigint NOT NULL
    CHECK (amount_paise BETWEEN 1 AND 9007199254740991),
  evidence_kind text NOT NULL DEFAULT 'ordinary'
    CHECK (evidence_kind IN ('ordinary', 'later_evidence')),
  client_request_id uuid NOT NULL,
  created_by uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  undone_by uuid REFERENCES public.profiles (id) ON DELETE RESTRICT,
  undone_at timestamptz,
  undo_reason text,
  CONSTRAINT expense_statement_allocations_item_fkey
    FOREIGN KEY (society_id, account_id, statement_item_id)
    REFERENCES public.expense_statement_items (
      society_id, account_id, id
    ) ON DELETE RESTRICT,
  CONSTRAINT expense_statement_allocations_entry_fkey
    FOREIGN KEY (society_id, account_id, book_entry_id)
    REFERENCES public.expense_book_entries (society_id, account_id, id)
    ON DELETE RESTRICT,
  CONSTRAINT expense_statement_allocations_undo_check
    CHECK (
      (
        undone_at IS NULL AND undone_by IS NULL AND undo_reason IS NULL
      ) OR (
        undone_at IS NOT NULL AND undone_by IS NOT NULL
        AND undo_reason = btrim(undo_reason)
        AND char_length(undo_reason) BETWEEN 1 AND 500
      )
    ),
  CONSTRAINT expense_statement_allocations_request_row_key
    UNIQUE (
      society_id, created_by, client_request_id,
      statement_item_id, book_entry_id
    ),
  CONSTRAINT expense_statement_allocations_society_id_id_key
    UNIQUE (society_id, id)
);
CREATE INDEX expense_statement_allocations_item_idx
  ON public.expense_statement_allocations (
    society_id, statement_item_id, created_at
  );
CREATE INDEX expense_statement_allocations_entry_idx
  ON public.expense_statement_allocations (
    society_id, book_entry_id, created_at
  );
ALTER TABLE public.expense_statement_allocations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.expense_statement_allocations
  FROM PUBLIC, anon, authenticated, service_role;
CREATE POLICY expense_statement_allocations_no_direct_access
  ON public.expense_statement_allocations FOR ALL TO authenticated
  USING (false) WITH CHECK (false);

ALTER TABLE public.expense_statement_items
  DROP CONSTRAINT expense_statement_items_state_check,
  ADD CONSTRAINT expense_statement_items_state_check CHECK (
    (
      status = 'unmatched' AND cancel_reason IS NULL
      AND matched_entry_id IS NULL AND decided_by IS NULL
      AND decided_at IS NULL
    )
    OR (
      status = 'matched' AND cancel_reason IS NULL
      AND decided_by IS NOT NULL AND decided_at IS NOT NULL
    )
    OR (
      status = 'cancelled' AND cancel_reason IS NOT NULL
      AND matched_entry_id IS NULL AND decided_by IS NOT NULL
      AND decided_at IS NOT NULL
    )
  );

INSERT INTO public.expense_statement_allocations (
  society_id, account_id, statement_item_id, book_entry_id,
  amount_paise, client_request_id, created_by, created_at
)
SELECT
  item.society_id, item.account_id, item.id, item.matched_entry_id,
  item.amount_paise, gen_random_uuid(), item.decided_by, item.decided_at
FROM public.expense_statement_items AS item
WHERE item.status = 'matched' AND item.matched_entry_id IS NOT NULL;

CREATE FUNCTION public.expense_statement_match_candidates(
  p_society_id uuid,
  p_account_id uuid
)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM private.expense_authorize(p_society_id, 'read');
  IF NOT EXISTS (
    SELECT 1 FROM public.expense_accounts
    WHERE society_id = p_society_id AND id = p_account_id
      AND account_type = 'bank'
  ) THEN
    RAISE EXCEPTION 'Choose a bank account.' USING ERRCODE = '22023';
  END IF;
  RETURN (
    WITH statement_totals AS (
      SELECT item.id,
        item.amount_paise - coalesce(sum(allocation.amount_paise)
          FILTER (WHERE allocation.undone_at IS NULL), 0)::bigint
          AS remaining_paise
      FROM public.expense_statement_items AS item
      LEFT JOIN public.expense_statement_allocations AS allocation
        ON allocation.society_id = item.society_id
        AND allocation.statement_item_id = item.id
      WHERE item.society_id = p_society_id
        AND item.account_id = p_account_id
        AND item.status <> 'cancelled'
      GROUP BY item.id, item.amount_paise
    ),
    entry_totals AS (
      SELECT entry.id,
        entry.amount_paise - coalesce(sum(allocation.amount_paise)
          FILTER (WHERE allocation.undone_at IS NULL), 0)::bigint
          AS remaining_paise
      FROM public.expense_book_entries AS entry
      LEFT JOIN public.expense_statement_allocations AS allocation
        ON allocation.society_id = entry.society_id
        AND allocation.book_entry_id = entry.id
      WHERE entry.society_id = p_society_id
        AND entry.account_id = p_account_id
      GROUP BY entry.id, entry.amount_paise
    )
    SELECT jsonb_build_object(
      'items', coalesce((
        SELECT jsonb_agg(row_data ORDER BY statement_date, id)
        FROM (
          SELECT item.id, item.statement_date,
            jsonb_build_object(
              'id', item.id, 'statement_date', item.statement_date,
              'direction', item.direction, 'amount_paise', item.amount_paise,
              'remaining_paise', totals.remaining_paise,
              'reference', item.reference, 'party', item.party,
              'is_old', item.statement_date <
                private.housekeeping_local_date(p_society_id) - 30,
              'state', CASE
                WHEN totals.remaining_paise = 0 THEN 'matched'
                WHEN totals.remaining_paise < item.amount_paise THEN 'partial'
                ELSE 'unmatched'
              END
            ) AS row_data
          FROM public.expense_statement_items AS item
          JOIN statement_totals totals ON totals.id = item.id
          WHERE totals.remaining_paise > 0
        ) item_rows
      ), '[]'::jsonb),
      'entries', coalesce((
        SELECT jsonb_agg(row_data ORDER BY entry_date, id)
        FROM (
          SELECT entry.id, entry.entry_date,
            jsonb_build_object(
              'id', entry.id, 'entry_date', entry.entry_date,
              'direction', entry.direction, 'amount_paise', entry.amount_paise,
              'remaining_paise', totals.remaining_paise,
              'reference', entry.reference, 'counterparty', entry.counterparty,
              'voucher_no', private.expense_voucher_label(
                voucher.voucher_type, voucher.financial_year, voucher.sequence
              ),
              'needs_review', reversal.id IS NOT NULL
            ) AS row_data
          FROM public.expense_book_entries AS entry
          JOIN entry_totals totals ON totals.id = entry.id
          JOIN public.expense_vouchers AS voucher
            ON voucher.society_id = entry.society_id
            AND voucher.entry_id = entry.id
          LEFT JOIN public.expense_book_entries AS reversal
            ON reversal.society_id = entry.society_id
            AND reversal.reverses_entry_id = entry.id
          WHERE totals.remaining_paise > 0
        ) entry_rows
      ), '[]'::jsonb),
      'allocations', coalesce((
        SELECT jsonb_agg(jsonb_build_object(
          'id', allocation.id,
          'statement_item_id', allocation.statement_item_id,
          'book_entry_id', allocation.book_entry_id,
          'amount_paise', allocation.amount_paise,
          'created_at', allocation.created_at,
          'evidence_kind', allocation.evidence_kind,
          'undone_at', allocation.undone_at,
          'undo_reason', allocation.undo_reason
        ) ORDER BY allocation.created_at DESC, allocation.id)
        FROM public.expense_statement_allocations AS allocation
        WHERE allocation.society_id = p_society_id
          AND allocation.account_id = p_account_id
      ), '[]'::jsonb)
    )
  );
END;
$$;

CREATE FUNCTION public.expense_statement_allocations_confirm(
  p_society_id uuid,
  p_account_id uuid,
  p_allocations jsonb,
  p_client_request_id uuid,
  p_request_trace text
)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  row_value jsonb;
  item public.expense_statement_items;
  entry public.expense_book_entries;
  prior_count integer;
  allocated bigint;
  saved_ids uuid[] := '{}';
  allocation_id uuid;
BEGIN
  PERFORM private.expense_authorize(p_society_id, 'manage');
  PERFORM private.expense_check_trace(p_request_trace);
  IF p_client_request_id IS NULL OR jsonb_typeof(p_allocations) <> 'array'
    OR jsonb_array_length(p_allocations) < 1
    OR jsonb_array_length(p_allocations) > 100
  THEN
    RAISE EXCEPTION 'Choose at least one allocation and at most one hundred.'
      USING ERRCODE = '22023';
  END IF;
  SELECT count(*) INTO prior_count
  FROM public.expense_statement_allocations
  WHERE society_id = p_society_id AND created_by = auth.uid()
    AND client_request_id = p_client_request_id;
  IF prior_count > 0 THEN
    IF prior_count <> jsonb_array_length(p_allocations) OR EXISTS (
      SELECT 1
      FROM jsonb_array_elements(p_allocations) requested(value)
      WHERE NOT EXISTS (
        SELECT 1 FROM public.expense_statement_allocations allocation
        WHERE allocation.society_id = p_society_id
          AND allocation.created_by = auth.uid()
          AND allocation.client_request_id = p_client_request_id
          AND allocation.statement_item_id =
            (requested.value->>'statement_item_id')::uuid
          AND allocation.book_entry_id =
            (requested.value->>'book_entry_id')::uuid
          AND allocation.amount_paise =
            (requested.value->>'amount_paise')::bigint
      )
    ) THEN
      RAISE EXCEPTION 'Allocation retry details changed.' USING ERRCODE = '23505';
    END IF;
    RETURN jsonb_build_object(
      'allocation_ids', coalesce((
        SELECT jsonb_agg(allocation.id ORDER BY allocation.id)
        FROM public.expense_statement_allocations AS allocation
        WHERE allocation.society_id = p_society_id
          AND allocation.created_by = auth.uid()
          AND allocation.client_request_id = p_client_request_id
      ), '[]'::jsonb),
      'replayed', true
    );
  END IF;
  FOR item IN
    SELECT target.*
    FROM public.expense_statement_items AS target
    WHERE target.society_id = p_society_id
      AND target.account_id = p_account_id
      AND target.id IN (
        SELECT (value->>'statement_item_id')::uuid
        FROM jsonb_array_elements(p_allocations)
      )
    ORDER BY target.id
    FOR UPDATE
  LOOP NULL; END LOOP;
  FOR entry IN
    SELECT target.*
    FROM public.expense_book_entries AS target
    WHERE target.society_id = p_society_id
      AND target.account_id = p_account_id
      AND target.id IN (
        SELECT (value->>'book_entry_id')::uuid
        FROM jsonb_array_elements(p_allocations)
      )
    ORDER BY target.id
    FOR UPDATE
  LOOP NULL; END LOOP;
  FOR row_value IN SELECT value FROM jsonb_array_elements(p_allocations)
  LOOP
    IF (row_value->>'amount_paise')::bigint NOT BETWEEN 1 AND 9007199254740991 THEN
      RAISE EXCEPTION 'Allocation amounts must be positive.' USING ERRCODE = '22023';
    END IF;
    SELECT * INTO item FROM public.expense_statement_items
    WHERE society_id = p_society_id AND account_id = p_account_id
      AND id = (row_value->>'statement_item_id')::uuid;
    IF NOT FOUND OR item.status = 'cancelled' THEN
      RAISE EXCEPTION 'The statement item is unavailable.' USING ERRCODE = '23514';
    END IF;
    SELECT * INTO entry FROM public.expense_book_entries
    WHERE society_id = p_society_id AND account_id = p_account_id
      AND id = (row_value->>'book_entry_id')::uuid;
    IF NOT FOUND OR item.direction <> entry.direction THEN
      RAISE EXCEPTION 'Match the same account and direction.' USING ERRCODE = '22023';
    END IF;
    SELECT item.amount_paise - coalesce(sum(allocation.amount_paise), 0)::bigint
      INTO allocated
    FROM public.expense_statement_allocations AS allocation
    WHERE allocation.society_id = p_society_id
      AND allocation.statement_item_id = item.id
      AND allocation.undone_at IS NULL;
    IF (row_value->>'amount_paise')::bigint > allocated THEN
      RAISE EXCEPTION 'The statement amount is already allocated.'
        USING ERRCODE = '23514';
    END IF;
    SELECT entry.amount_paise - coalesce(sum(allocation.amount_paise), 0)::bigint
      INTO allocated
    FROM public.expense_statement_allocations AS allocation
    WHERE allocation.society_id = p_society_id
      AND allocation.book_entry_id = entry.id
      AND allocation.undone_at IS NULL;
    IF (row_value->>'amount_paise')::bigint > allocated THEN
      RAISE EXCEPTION 'The book amount is already allocated.'
        USING ERRCODE = '23514';
    END IF;
    INSERT INTO public.expense_statement_allocations (
      society_id, account_id, statement_item_id, book_entry_id, amount_paise,
      client_request_id, created_by, evidence_kind
    ) VALUES (
      p_society_id, p_account_id, item.id, entry.id,
      (row_value->>'amount_paise')::bigint, p_client_request_id, auth.uid(),
      CASE WHEN private.expense_month_closed(p_society_id, item.statement_date)
        OR private.expense_month_closed(p_society_id, entry.entry_date)
        THEN 'later_evidence' ELSE 'ordinary' END
    ) RETURNING id INTO allocation_id;
    saved_ids := array_append(saved_ids, allocation_id);
  END LOOP;
  UPDATE public.expense_statement_items AS target_item
  SET status = CASE WHEN remaining = 0 THEN 'matched' ELSE 'unmatched' END,
      matched_entry_id = CASE
        WHEN remaining = 0 AND (
          SELECT count(DISTINCT allocation.book_entry_id)
          FROM public.expense_statement_allocations AS allocation
          WHERE allocation.society_id = p_society_id
            AND allocation.statement_item_id = target_item.id
            AND allocation.undone_at IS NULL
        ) = 1 AND (
          SELECT max(allocation.amount_paise)
          FROM public.expense_statement_allocations AS allocation
          WHERE allocation.society_id = p_society_id
            AND allocation.statement_item_id = target_item.id
            AND allocation.undone_at IS NULL
        ) = target_item.amount_paise THEN (
          SELECT allocation.book_entry_id
          FROM public.expense_statement_allocations AS allocation
          WHERE allocation.society_id = p_society_id
            AND allocation.statement_item_id = target_item.id
            AND allocation.undone_at IS NULL
          LIMIT 1
        ) ELSE NULL END,
      decided_by = CASE WHEN remaining = 0 THEN auth.uid() ELSE NULL END,
      decided_at = CASE WHEN remaining = 0 THEN clock_timestamp() ELSE NULL END
  FROM (
    SELECT target.id,
      target.amount_paise - coalesce(sum(allocation.amount_paise)
        FILTER (WHERE allocation.undone_at IS NULL), 0)::bigint AS remaining
    FROM public.expense_statement_items AS target
    LEFT JOIN public.expense_statement_allocations AS allocation
      ON allocation.society_id = target.society_id
      AND allocation.statement_item_id = target.id
    JOIN jsonb_array_elements(p_allocations) requested_row
      ON target.id = (requested_row->>'statement_item_id')::uuid
    WHERE target.society_id = p_society_id
    GROUP BY target.id, target.amount_paise
  ) balance
  WHERE target_item.id = balance.id;
  INSERT INTO public.audit_logs (
    society_id, actor_id, actor_role, action, entity_type, entity_id,
    "before", "after", request_id
  ) VALUES (
    p_society_id, auth.uid(), 'admin', 'expense.statement_allocations.confirm',
    'expense_statement_allocation', p_client_request_id::text, NULL,
    jsonb_build_object(
      'account_id', p_account_id, 'allocation_ids', saved_ids,
      'allocation_count', jsonb_array_length(p_allocations)
    ), p_request_trace
  );
  RETURN jsonb_build_object('allocation_ids', saved_ids, 'replayed', false);
END;
$$;

CREATE FUNCTION public.expense_statement_allocation_undo(
  p_society_id uuid,
  p_allocation_id uuid,
  p_reason text,
  p_request_trace text
)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  allocation public.expense_statement_allocations;
  clean_reason text := NULLIF(btrim(p_reason), '');
BEGIN
  PERFORM private.expense_authorize(p_society_id, 'manage');
  PERFORM private.expense_check_trace(p_request_trace);
  IF clean_reason IS NULL OR char_length(clean_reason) > 500 THEN
    RAISE EXCEPTION 'Give a reason for undoing the match.' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO allocation FROM public.expense_statement_allocations
  WHERE society_id = p_society_id AND id = p_allocation_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Allocation was not found.' USING ERRCODE = 'P0002';
  END IF;
  IF allocation.undone_at IS NOT NULL THEN
    IF allocation.undo_reason = clean_reason THEN RETURN; END IF;
    RAISE EXCEPTION 'This allocation is already undone.' USING ERRCODE = '23505';
  END IF;
  UPDATE public.expense_statement_allocations
  SET undone_at = clock_timestamp(), undone_by = auth.uid(),
      undo_reason = clean_reason
  WHERE id = allocation.id;
  UPDATE public.expense_statement_items
  SET status = CASE
      WHEN amount_paise - coalesce((
        SELECT sum(active.amount_paise)
        FROM public.expense_statement_allocations AS active
        WHERE active.statement_item_id = expense_statement_items.id
          AND active.undone_at IS NULL
      ), 0) = 0 THEN 'matched' ELSE 'unmatched' END,
      matched_entry_id = NULL, decided_by = NULL, decided_at = NULL
  WHERE society_id = p_society_id AND id = allocation.statement_item_id
    AND status <> 'cancelled';
  INSERT INTO public.audit_logs (
    society_id, actor_id, actor_role, action, entity_type, entity_id,
    "before", "after", request_id
  ) VALUES (
    p_society_id, auth.uid(), 'admin', 'expense.statement_allocation.undo',
    'expense_statement_allocation', allocation.id::text,
    jsonb_build_object('amount_paise', allocation.amount_paise),
    jsonb_build_object('reason', clean_reason), p_request_trace
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.expense_statement_item_match(
  p_society_id uuid,
  p_item_id uuid,
  p_entry_id uuid,
  p_request_trace text
)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  item public.expense_statement_items;
  entry public.expense_book_entries;
  result jsonb;
BEGIN
  PERFORM private.expense_authorize(p_society_id, 'manage');
  PERFORM private.expense_check_trace(p_request_trace);
  SELECT * INTO item FROM public.expense_statement_items
  WHERE society_id = p_society_id AND id = p_item_id;
  SELECT * INTO entry FROM public.expense_book_entries
  WHERE society_id = p_society_id AND id = p_entry_id;
  IF NOT FOUND OR item.id IS NULL THEN
    RAISE EXCEPTION 'Statement item or entry not found.' USING ERRCODE = 'P0002';
  END IF;
  IF item.status = 'matched' AND item.matched_entry_id = p_entry_id THEN RETURN; END IF;
  IF item.status <> 'unmatched' THEN
    RAISE EXCEPTION 'This statement item is already settled.'
      USING ERRCODE = '23505';
  END IF;
  IF item.amount_paise <> entry.amount_paise
    OR item.account_id <> entry.account_id OR item.direction <> entry.direction
  THEN
    RAISE EXCEPTION 'Match the same account, amount and direction.'
      USING ERRCODE = '22023';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.expense_statement_allocations allocation
    WHERE allocation.society_id = p_society_id
      AND allocation.book_entry_id = entry.id
      AND allocation.undone_at IS NULL
  ) THEN
    RAISE EXCEPTION 'This book entry is already matched.'
      USING ERRCODE = '23505';
  END IF;
  result := public.expense_statement_allocations_confirm(
    p_society_id, item.account_id,
    jsonb_build_array(jsonb_build_object(
      'statement_item_id', item.id, 'book_entry_id', entry.id,
      'amount_paise', item.amount_paise
    )), gen_random_uuid(), p_request_trace
  );
  UPDATE public.expense_statement_items
  SET matched_entry_id = p_entry_id
  WHERE society_id = p_society_id AND id = p_item_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.expense_statement_item_cancel(
  p_society_id uuid,
  p_item_id uuid,
  p_reason text,
  p_request_trace text
)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  item public.expense_statement_items;
  clean_reason text := NULLIF(btrim(p_reason), '');
BEGIN
  PERFORM private.expense_authorize(p_society_id, 'manage');
  PERFORM private.expense_check_trace(p_request_trace);
  IF clean_reason IS NULL OR char_length(clean_reason) > 1000 THEN
    RAISE EXCEPTION 'Give a reason for cancelling.' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO item FROM public.expense_statement_items
  WHERE society_id = p_society_id AND id = p_item_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Statement item not found.' USING ERRCODE = 'P0002';
  END IF;
  IF item.status = 'cancelled' AND item.cancel_reason = clean_reason THEN RETURN; END IF;
  IF item.status <> 'unmatched' THEN
    RAISE EXCEPTION 'This statement item is already settled.'
      USING ERRCODE = '23505';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.expense_statement_allocations AS allocation
    WHERE allocation.statement_item_id = item.id
      AND allocation.undone_at IS NULL
  ) THEN
    RAISE EXCEPTION 'Undo its matches before cancelling.' USING ERRCODE = '23514';
  END IF;
  UPDATE public.expense_statement_items
  SET status = 'cancelled', cancel_reason = clean_reason, decided_by = auth.uid(),
    decided_at = clock_timestamp()
  WHERE society_id = p_society_id AND id = p_item_id;
  INSERT INTO public.audit_logs (
    society_id, actor_id, actor_role, action, entity_type, entity_id,
    "before", "after", request_id
  ) VALUES (
    p_society_id, auth.uid(), 'admin', 'expense.statement_item.cancel',
    'expense_statement_item', p_item_id::text,
    jsonb_build_object('status', item.status),
    jsonb_build_object('status', 'cancelled', 'reason', clean_reason),
    p_request_trace
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.expense_reconciliation_page(
  p_society_id uuid, p_account_id uuid, p_limit integer, p_offset integer
)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  today date;
BEGIN
  PERFORM private.expense_authorize(p_society_id, 'read');
  IF p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 100
    OR p_offset IS NULL OR p_offset NOT BETWEEN 0 AND 1000000
  THEN
    RAISE EXCEPTION 'Check the page request.' USING ERRCODE = '22023';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.expense_accounts
    WHERE society_id = p_society_id AND id = p_account_id
      AND account_type = 'bank'
  ) THEN
    RAISE EXCEPTION 'Choose a bank account.' USING ERRCODE = '22023';
  END IF;
  today := private.housekeeping_local_date(p_society_id);
  RETURN jsonb_build_object(
    'today', today,
    'total', (
      SELECT count(*) FROM public.expense_statement_items
      WHERE society_id = p_society_id AND account_id = p_account_id
    ),
    'old_total', (
      SELECT count(*) FROM public.expense_statement_items AS item
      WHERE item.society_id = p_society_id AND item.account_id = p_account_id
        AND item.status <> 'cancelled' AND item.statement_date < today - 30
        AND item.amount_paise > coalesce((
          SELECT sum(allocation.amount_paise)
          FROM public.expense_statement_allocations AS allocation
          WHERE allocation.statement_item_id = item.id
            AND allocation.undone_at IS NULL
        ), 0)
    ),
    'items', coalesce((
      SELECT jsonb_agg(row_data ORDER BY sort_date DESC, sort_created DESC, sort_id)
      FROM (
        SELECT item.statement_date AS sort_date, item.created_at AS sort_created,
          item.id AS sort_id,
          jsonb_build_object(
            'id', item.id, 'statement_date', item.statement_date,
            'reference', item.reference, 'party', item.party,
            'direction', item.direction, 'amount_paise', item.amount_paise,
            'allocated_paise', coalesce(allocated.total, 0)::bigint,
            'remaining_paise', item.amount_paise - coalesce(allocated.total, 0)::bigint,
            'status', item.status, 'matched_entry_id', item.matched_entry_id,
            'matched_voucher_no', private.expense_voucher_label(
              voucher.voucher_type, voucher.financial_year, voucher.sequence
            ),
            'cancel_reason', item.cancel_reason,
            'decided_by_name', decider.full_name, 'decided_at', item.decided_at,
            'source_page', item.source_page, 'source_row', item.source_row,
            'is_old', item.status <> 'cancelled' AND item.statement_date < today - 30
              AND item.amount_paise > coalesce(allocated.total, 0)
          ) AS row_data
        FROM public.expense_statement_items AS item
        LEFT JOIN LATERAL (
          SELECT sum(allocation.amount_paise) AS total
          FROM public.expense_statement_allocations AS allocation
          WHERE allocation.statement_item_id = item.id
            AND allocation.undone_at IS NULL
        ) allocated ON true
        LEFT JOIN public.expense_vouchers AS voucher
          ON voucher.society_id = item.society_id
          AND voucher.entry_id = item.matched_entry_id
        LEFT JOIN public.profiles AS decider ON decider.id = item.decided_by
        WHERE item.society_id = p_society_id AND item.account_id = p_account_id
        ORDER BY item.statement_date DESC, item.created_at DESC, item.id
        LIMIT p_limit OFFSET p_offset
      ) page
    ), '[]'::jsonb),
    'unmatched_entries_total', (
      SELECT count(*) FROM public.expense_book_entries AS entry
      WHERE entry.society_id = p_society_id AND entry.account_id = p_account_id
        AND entry.amount_paise > coalesce((
          SELECT sum(allocation.amount_paise)
          FROM public.expense_statement_allocations AS allocation
          WHERE allocation.book_entry_id = entry.id
            AND allocation.undone_at IS NULL
        ), 0)
    ),
    'unmatched_entries', coalesce((
      SELECT jsonb_agg(row_data ORDER BY sort_date DESC, sort_created DESC, sort_id)
      FROM (
        SELECT entry.entry_date AS sort_date, entry.created_at AS sort_created,
          entry.id AS sort_id,
          jsonb_build_object(
            'id', entry.id, 'entry_date', entry.entry_date,
            'direction', entry.direction, 'amount_paise', entry.amount_paise,
            'allocated_paise', coalesce(allocated.total, 0)::bigint,
            'remaining_paise', entry.amount_paise - coalesce(allocated.total, 0)::bigint,
            'counterparty', entry.counterparty, 'reference', entry.reference,
            'voucher_no', private.expense_voucher_label(
              voucher.voucher_type, voucher.financial_year, voucher.sequence
            )
          ) AS row_data
        FROM public.expense_book_entries AS entry
        JOIN public.expense_vouchers AS voucher
          ON voucher.society_id = entry.society_id AND voucher.entry_id = entry.id
        LEFT JOIN LATERAL (
          SELECT sum(allocation.amount_paise) AS total
          FROM public.expense_statement_allocations AS allocation
          WHERE allocation.book_entry_id = entry.id
            AND allocation.undone_at IS NULL
        ) allocated ON true
        WHERE entry.society_id = p_society_id AND entry.account_id = p_account_id
          AND entry.amount_paise > coalesce(allocated.total, 0)
        ORDER BY entry.entry_date DESC, entry.created_at DESC, entry.id
        LIMIT 200
      ) page
    ), '[]'::jsonb)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.expense_statement_match_candidates(uuid, uuid)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.expense_statement_allocations_confirm(
  uuid, uuid, jsonb, uuid, text
) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.expense_statement_allocation_undo(
  uuid, uuid, text, text
) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.expense_statement_match_candidates(uuid, uuid)
  TO authenticated;
GRANT EXECUTE ON FUNCTION public.expense_statement_allocations_confirm(
  uuid, uuid, jsonb, uuid, text
) TO authenticated;
GRANT EXECUTE ON FUNCTION public.expense_statement_allocation_undo(
  uuid, uuid, text, text
) TO authenticated;
