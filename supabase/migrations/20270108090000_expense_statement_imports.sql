-- P78A local CSV/PDF statement selection, reusable layouts and confirmed batches.
CREATE TABLE public.expense_statement_layouts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  society_id uuid NOT NULL,
  account_id uuid NOT NULL,
  format text NOT NULL CHECK (format IN ('csv', 'pdf')),
  name text NOT NULL
    CHECK (name = btrim(name) AND char_length(name) BETWEEN 2 AND 120),
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  mapping jsonb NOT NULL,
  active boolean NOT NULL DEFAULT true,
  client_request_id uuid NOT NULL,
  created_by uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT expense_statement_layouts_account_fkey
    FOREIGN KEY (society_id, account_id)
    REFERENCES public.expense_accounts (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT expense_statement_layouts_society_id_id_key
    UNIQUE (society_id, id),
  CONSTRAINT expense_statement_layouts_request_key
    UNIQUE (society_id, created_by, client_request_id)
);
CREATE INDEX expense_statement_layouts_account_idx
  ON public.expense_statement_layouts (
    society_id, account_id, format, active, version DESC
  );
CREATE TRIGGER expense_statement_layouts_set_updated_at
  BEFORE UPDATE ON public.expense_statement_layouts
  FOR EACH ROW EXECUTE FUNCTION private.set_updated_at_and_actor();

CREATE TABLE public.expense_statement_batches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  society_id uuid NOT NULL,
  account_id uuid NOT NULL,
  layout_id uuid,
  format text NOT NULL CHECK (format IN ('csv', 'pdf')),
  file_fingerprint text NOT NULL
    CHECK (file_fingerprint ~ '^[a-f0-9]{64}$'),
  layout_version integer,
  page_count integer NOT NULL CHECK (page_count BETWEEN 0 AND 100),
  source_row_count integer NOT NULL CHECK (source_row_count BETWEEN 1 AND 2000),
  selected_row_count integer NOT NULL
    CHECK (selected_row_count BETWEEN 0 AND 2000),
  excluded_row_count integer NOT NULL
    CHECK (excluded_row_count BETWEEN 0 AND 2000),
  selected_in_paise bigint NOT NULL
    CHECK (selected_in_paise BETWEEN 0 AND 9007199254740991),
  selected_out_paise bigint NOT NULL
    CHECK (selected_out_paise BETWEEN 0 AND 9007199254740991),
  excluded_in_paise bigint NOT NULL
    CHECK (excluded_in_paise BETWEEN 0 AND 9007199254740991),
  excluded_out_paise bigint NOT NULL
    CHECK (excluded_out_paise BETWEEN 0 AND 9007199254740991),
  opening_balance_paise bigint,
  credit_control_paise bigint,
  debit_control_paise bigint,
  closing_balance_paise bigint,
  controls_verified boolean NOT NULL,
  client_request_id uuid NOT NULL,
  created_by uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT expense_statement_batches_account_fkey
    FOREIGN KEY (society_id, account_id)
    REFERENCES public.expense_accounts (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT expense_statement_batches_layout_fkey
    FOREIGN KEY (society_id, layout_id)
    REFERENCES public.expense_statement_layouts (society_id, id)
    ON DELETE RESTRICT,
  CONSTRAINT expense_statement_batches_counts_check
    CHECK (
      selected_row_count + excluded_row_count <= source_row_count
      AND selected_row_count <= source_row_count
    ),
  CONSTRAINT expense_statement_batches_controls_check
    CHECK (
      (
        format = 'pdf'
        AND page_count BETWEEN 1 AND 100
        AND opening_balance_paise IS NOT NULL
        AND credit_control_paise IS NOT NULL
        AND debit_control_paise IS NOT NULL
        AND closing_balance_paise IS NOT NULL
        AND controls_verified
      )
      OR (
        format = 'csv'
        AND page_count = 0
        AND controls_verified = false
        AND opening_balance_paise IS NULL
        AND credit_control_paise IS NULL
        AND debit_control_paise IS NULL
        AND closing_balance_paise IS NULL
      )
    ),
  CONSTRAINT expense_statement_batches_money_controls_check
    CHECK (
      opening_balance_paise BETWEEN -9007199254740991 AND 9007199254740991
      AND credit_control_paise BETWEEN 0 AND 9007199254740991
      AND debit_control_paise BETWEEN 0 AND 9007199254740991
      AND closing_balance_paise BETWEEN -9007199254740991 AND 9007199254740991
    ),
  CONSTRAINT expense_statement_batches_request_key
    UNIQUE (society_id, created_by, client_request_id),
  CONSTRAINT expense_statement_batches_society_id_id_key
    UNIQUE (society_id, id)
);
CREATE INDEX expense_statement_batches_account_file_idx
  ON public.expense_statement_batches (
    society_id, account_id, file_fingerprint, created_at DESC
  );

ALTER TABLE public.expense_statement_items
  ADD COLUMN batch_id uuid,
  ADD COLUMN source_page integer,
  ADD COLUMN source_row integer,
  ADD COLUMN source_file_fingerprint text,
  ADD COLUMN running_balance_paise bigint
    CHECK (
      running_balance_paise BETWEEN -9007199254740991 AND 9007199254740991
    ),
  ADD COLUMN row_fingerprint text,
  ADD COLUMN verified_transaction_id text,
  ADD COLUMN duplicate_reason text,
  ADD CONSTRAINT expense_statement_items_batch_fkey
    FOREIGN KEY (society_id, batch_id)
    REFERENCES public.expense_statement_batches (society_id, id)
    ON DELETE RESTRICT,
  ADD CONSTRAINT expense_statement_items_source_check
    CHECK (
      (
        batch_id IS NULL AND source_page IS NULL AND source_row IS NULL
        AND row_fingerprint IS NULL AND verified_transaction_id IS NULL
      )
      OR (
        batch_id IS NOT NULL AND source_page BETWEEN 0 AND 100
        AND source_row BETWEEN 1 AND 2000
        AND source_file_fingerprint ~ '^[a-f0-9]{64}$'
        AND row_fingerprint ~ '^[a-f0-9]{64}$'
      )
    ),
  ADD CONSTRAINT expense_statement_items_verified_id_check
    CHECK (
      verified_transaction_id IS NULL
      OR (
        verified_transaction_id = btrim(verified_transaction_id)
        AND char_length(verified_transaction_id) BETWEEN 1 AND 120
      )
    ),
  ADD CONSTRAINT expense_statement_items_duplicate_reason_check
    CHECK (
      duplicate_reason IS NULL
      OR (
        duplicate_reason = btrim(duplicate_reason)
        AND char_length(duplicate_reason) BETWEEN 1 AND 500
      )
    );
CREATE UNIQUE INDEX expense_statement_items_source_key
  ON public.expense_statement_items (
    society_id, account_id, batch_id, source_page, source_row
  ) WHERE batch_id IS NOT NULL;
CREATE UNIQUE INDEX expense_statement_items_file_position_key
  ON public.expense_statement_items (
    society_id, account_id, source_file_fingerprint, source_page, source_row
  ) WHERE batch_id IS NOT NULL;
CREATE UNIQUE INDEX expense_statement_items_verified_transaction_key
  ON public.expense_statement_items (
    society_id, account_id, lower(verified_transaction_id)
  ) WHERE verified_transaction_id IS NOT NULL AND batch_id IS NOT NULL;
CREATE INDEX expense_statement_items_batch_idx
  ON public.expense_statement_items (society_id, account_id, batch_id);

ALTER TABLE public.expense_statement_layouts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.expense_statement_batches ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.expense_statement_layouts,
  public.expense_statement_batches FROM PUBLIC, anon, authenticated, service_role;
CREATE POLICY expense_statement_layouts_no_direct_access
  ON public.expense_statement_layouts FOR ALL TO authenticated
  USING (false) WITH CHECK (false);
CREATE POLICY expense_statement_batches_no_direct_access
  ON public.expense_statement_batches FOR ALL TO authenticated
  USING (false) WITH CHECK (false);

CREATE FUNCTION public.expense_statement_layout_save(
  p_society_id uuid,
  p_account_id uuid,
  p_name text,
  p_format text,
  p_mapping jsonb,
  p_client_request_id uuid,
  p_request_trace text
)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  previous public.expense_statement_layouts;
  saved_id uuid;
  clean_name text := NULLIF(btrim(p_name), '');
BEGIN
  PERFORM private.expense_authorize(p_society_id, 'manage');
  PERFORM private.expense_check_trace(p_request_trace);
  IF clean_name IS NULL OR char_length(clean_name) > 120
    OR p_format NOT IN ('csv', 'pdf') OR p_mapping IS NULL
    OR jsonb_typeof(p_mapping) <> 'object' OR p_client_request_id IS NULL
  THEN
    RAISE EXCEPTION 'Check the statement layout.' USING ERRCODE = '22023';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.expense_accounts
    WHERE society_id = p_society_id AND id = p_account_id
      AND account_type = 'bank' AND active
  ) THEN
    RAISE EXCEPTION 'Choose an active bank account.' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO previous FROM public.expense_statement_layouts
  WHERE society_id = p_society_id AND created_by = auth.uid()
    AND client_request_id = p_client_request_id;
  IF FOUND THEN
    IF ROW(previous.account_id, previous.name, previous.format, previous.mapping)
      IS DISTINCT FROM ROW(p_account_id, clean_name, p_format, p_mapping)
    THEN
      RAISE EXCEPTION 'Statement layout retry changed.' USING ERRCODE = '23505';
    END IF;
    RETURN previous.id;
  END IF;
  INSERT INTO public.expense_statement_layouts (
    society_id, account_id, format, name, mapping, client_request_id, created_by
  ) VALUES (
    p_society_id, p_account_id, p_format, clean_name, p_mapping,
    p_client_request_id, auth.uid()
  ) RETURNING id INTO saved_id;
  INSERT INTO public.audit_logs (
    society_id, actor_id, actor_role, action, entity_type, entity_id,
    "before", "after", request_id
  ) VALUES (
    p_society_id, auth.uid(), 'admin', 'expense.statement_layout.save',
    'expense_statement_layout', saved_id::text, NULL,
    jsonb_build_object(
      'account_id', p_account_id, 'format', p_format, 'name', clean_name
    ), p_request_trace
  );
  RETURN saved_id;
END;
$$;

CREATE FUNCTION public.expense_statement_layouts_get(
  p_society_id uuid,
  p_account_id uuid
)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM private.expense_authorize(p_society_id, 'read');
  RETURN COALESCE((
    SELECT jsonb_agg(
      jsonb_build_object(
        'id', layout.id, 'name', layout.name, 'format', layout.format,
        'version', layout.version, 'mapping', layout.mapping
      ) ORDER BY layout.updated_at DESC, layout.id
    )
    FROM public.expense_statement_layouts AS layout
    WHERE layout.society_id = p_society_id
      AND layout.account_id = p_account_id AND layout.active
  ), '[]'::jsonb);
END;
$$;

CREATE FUNCTION public.expense_statement_rows_confirm(
  p_society_id uuid,
  p_account_id uuid,
  p_layout_id uuid,
  p_file_fingerprint text,
  p_format text,
  p_controls jsonb,
  p_rows jsonb,
  p_excluded_row_count integer,
  p_excluded_in_paise bigint,
  p_excluded_out_paise bigint,
  p_client_request_id uuid,
  p_request_trace text
)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  previous public.expense_statement_batches;
  account public.expense_accounts;
  layout public.expense_statement_layouts;
  batch_id uuid;
  row_value jsonb;
  row_date date;
  row_direction text;
  row_amount bigint;
  source_page integer;
  source_row integer;
  row_fingerprint text;
  verified_id text;
  duplicate_reason text;
  selected_in bigint := 0;
  selected_out bigint := 0;
  page_count integer;
  source_count integer;
  opening_balance bigint;
  credits bigint;
  debits bigint;
  closing_balance bigint;
BEGIN
  PERFORM private.expense_authorize(p_society_id, 'manage');
  PERFORM private.expense_check_trace(p_request_trace);
  IF p_account_id IS NULL OR p_file_fingerprint !~ '^[a-f0-9]{64}$'
    OR p_format NOT IN ('csv', 'pdf') OR jsonb_typeof(p_rows) <> 'array'
    OR jsonb_array_length(p_rows) > 2000
    OR p_excluded_row_count IS NULL
      OR p_excluded_row_count BETWEEN 0 AND 2000 IS FALSE
    OR p_excluded_in_paise IS NULL OR p_excluded_in_paise < 0
    OR p_excluded_out_paise IS NULL OR p_excluded_out_paise < 0
    OR p_client_request_id IS NULL OR p_controls IS NULL
      OR jsonb_typeof(p_controls) <> 'object'
  THEN
    RAISE EXCEPTION 'Check the reviewed statement selection.' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO account FROM public.expense_accounts
  WHERE society_id = p_society_id AND id = p_account_id
    AND account_type = 'bank' AND active FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Choose an active bank account.' USING ERRCODE = '22023';
  END IF;
  PERFORM private.expense_lock_books(p_society_id);
  SELECT * INTO previous FROM public.expense_statement_batches
  WHERE society_id = p_society_id AND created_by = auth.uid()
    AND client_request_id = p_client_request_id;
  IF FOUND THEN
    IF ROW(
      previous.account_id, previous.layout_id, previous.format,
      previous.file_fingerprint, previous.selected_row_count,
      previous.excluded_row_count, previous.excluded_in_paise,
      previous.excluded_out_paise
    ) IS DISTINCT FROM ROW(
      p_account_id, p_layout_id, p_format, p_file_fingerprint,
      jsonb_array_length(p_rows), p_excluded_row_count,
      p_excluded_in_paise, p_excluded_out_paise
    ) OR EXISTS (
      SELECT 1
      FROM jsonb_array_elements(p_rows) requested(value)
      WHERE NOT EXISTS (
        SELECT 1 FROM public.expense_statement_items item
        WHERE item.batch_id = previous.id
          AND item.source_page = (requested.value->>'source_page')::integer
          AND item.source_row = (requested.value->>'source_row')::integer
          AND item.row_fingerprint = requested.value->>'row_fingerprint'
          AND item.statement_date =
            (requested.value->>'statement_date')::date
          AND item.direction = requested.value->>'direction'
          AND item.amount_paise = (requested.value->>'amount_paise')::bigint
      )
    ) THEN
      RAISE EXCEPTION 'Statement retry details changed.' USING ERRCODE = '23505';
    END IF;
    RETURN jsonb_build_object(
      'batch_id', previous.id,
      'selected_row_count', previous.selected_row_count,
      'excluded_row_count', previous.excluded_row_count,
      'selected_in_paise', previous.selected_in_paise,
      'selected_out_paise', previous.selected_out_paise,
      'replayed', true
    );
  END IF;
  IF p_layout_id IS NOT NULL THEN
    SELECT * INTO layout FROM public.expense_statement_layouts
    WHERE society_id = p_society_id AND account_id = p_account_id
      AND id = p_layout_id AND active;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Refresh the statement layout.' USING ERRCODE = 'P0002';
    END IF;
    IF layout.format <> p_format THEN
      RAISE EXCEPTION 'The layout does not match this file.' USING ERRCODE = '22023';
    END IF;
  END IF;
  page_count := coalesce((p_controls->>'page_count')::integer, 0);
  source_count := coalesce((p_controls->>'source_row_count')::integer, 0);
  opening_balance := (p_controls->>'opening_balance_paise')::bigint;
  credits := (p_controls->>'credit_control_paise')::bigint;
  debits := (p_controls->>'debit_control_paise')::bigint;
  closing_balance := (p_controls->>'closing_balance_paise')::bigint;
  IF source_count < 1 OR source_count > 2000
    OR jsonb_array_length(p_rows) + p_excluded_row_count > source_count
  THEN
    RAISE EXCEPTION 'The statement row count is invalid.' USING ERRCODE = '22023';
  END IF;
  IF p_format = 'pdf' THEN
    IF page_count NOT BETWEEN 1 AND 100 OR opening_balance IS NULL
      OR credits IS NULL OR debits IS NULL OR closing_balance IS NULL
      OR opening_balance + credits - debits <> closing_balance
    THEN
      RAISE EXCEPTION 'Account for every PDF page and balance the controls.'
        USING ERRCODE = '22023';
    END IF;
  ELSIF page_count <> 0 OR opening_balance IS NOT NULL OR credits IS NOT NULL
    OR debits IS NOT NULL OR closing_balance IS NOT NULL
  THEN
    RAISE EXCEPTION 'CSV selections do not include PDF controls.'
      USING ERRCODE = '22023';
  END IF;
  FOR row_value IN SELECT value FROM jsonb_array_elements(p_rows)
  LOOP
    row_date := (row_value->>'statement_date')::date;
    row_direction := row_value->>'direction';
    row_amount := (row_value->>'amount_paise')::bigint;
    source_page := (row_value->>'source_page')::integer;
    source_row := (row_value->>'source_row')::integer;
    row_fingerprint := row_value->>'row_fingerprint';
    verified_id := NULLIF(btrim(row_value->>'verified_transaction_id'), '');
    duplicate_reason := NULLIF(btrim(row_value->>'duplicate_reason'), '');
    IF row_date IS NULL OR row_date > private.housekeeping_local_date(p_society_id)
      OR row_direction NOT IN ('in', 'out') OR row_amount NOT BETWEEN 1 AND 9007199254740991
      OR source_page NOT BETWEEN 0 AND 100 OR source_row NOT BETWEEN 1 AND 2000
      OR row_fingerprint IS NULL OR row_fingerprint !~ '^[a-f0-9]{64}$'
      OR (duplicate_reason IS NOT NULL AND char_length(duplicate_reason) > 500)
      OR (verified_id IS NOT NULL AND char_length(verified_id) > 120)
    THEN
      RAISE EXCEPTION 'Check the reviewed source row.' USING ERRCODE = '22023';
    END IF;
    IF private.expense_month_closed(p_society_id, row_date) THEN
      RAISE EXCEPTION 'Do not add statement rows to a closed month.'
        USING ERRCODE = '23514';
    END IF;
    IF row_direction = 'in' THEN
      selected_in := selected_in + row_amount;
    ELSE
      selected_out := selected_out + row_amount;
    END IF;
  END LOOP;
  INSERT INTO public.expense_statement_batches (
    society_id, account_id, layout_id, format, file_fingerprint, layout_version,
    page_count, source_row_count, selected_row_count, excluded_row_count,
    selected_in_paise, selected_out_paise, excluded_in_paise, excluded_out_paise,
    opening_balance_paise, credit_control_paise, debit_control_paise,
    closing_balance_paise, controls_verified, client_request_id, created_by
  ) VALUES (
    p_society_id, p_account_id, p_layout_id, p_format, p_file_fingerprint,
    layout.version, page_count, source_count, jsonb_array_length(p_rows),
    p_excluded_row_count, selected_in, selected_out,
    p_excluded_in_paise, p_excluded_out_paise, opening_balance,
    credits, debits, closing_balance, p_format = 'pdf',
    p_client_request_id, auth.uid()
  ) RETURNING id INTO batch_id;
  FOR row_value IN SELECT value FROM jsonb_array_elements(p_rows)
  LOOP
    row_direction := row_value->>'direction';
    row_date := (row_value->>'statement_date')::date;
    row_amount := (row_value->>'amount_paise')::bigint;
    INSERT INTO public.expense_statement_items (
      society_id, account_id, batch_id, statement_date, reference, party,
      direction, amount_paise, source_file_fingerprint, source_page, source_row,
      running_balance_paise, row_fingerprint, verified_transaction_id,
      duplicate_reason, client_request_id, created_by
    ) VALUES (
      p_society_id, p_account_id, batch_id, row_date,
      NULLIF(btrim(row_value->>'reference'), ''),
      NULLIF(btrim(row_value->>'party'), ''),
      row_direction, row_amount, p_file_fingerprint,
      (row_value->>'source_page')::integer,
      (row_value->>'source_row')::integer,
      (row_value->>'running_balance_paise')::bigint,
      row_value->>'row_fingerprint',
      NULLIF(btrim(row_value->>'verified_transaction_id'), ''),
      NULLIF(btrim(row_value->>'duplicate_reason'), ''),
      gen_random_uuid(), auth.uid()
    );
  END LOOP;
  INSERT INTO public.audit_logs (
    society_id, actor_id, actor_role, action, entity_type, entity_id,
    "before", "after", request_id
  ) VALUES (
    p_society_id, auth.uid(), 'admin', 'expense.statement_import.confirm',
    'expense_statement_batch', batch_id::text, NULL,
    jsonb_build_object(
      'account_id', p_account_id, 'format', p_format,
      'source_row_count', source_count,
      'selected_row_count', jsonb_array_length(p_rows),
      'excluded_row_count', p_excluded_row_count,
      'file_fingerprint', p_file_fingerprint
    ), p_request_trace
  );
  RETURN jsonb_build_object(
    'batch_id', batch_id,
    'selected_row_count', jsonb_array_length(p_rows),
    'excluded_row_count', p_excluded_row_count,
    'selected_in_paise', selected_in,
    'selected_out_paise', selected_out,
    'replayed', false
  );
END;
$$;

REVOKE ALL ON FUNCTION public.expense_statement_layout_save(
  uuid, uuid, text, text, jsonb, uuid, text
) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.expense_statement_layouts_get(uuid, uuid)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.expense_statement_rows_confirm(
  uuid, uuid, uuid, text, text, jsonb, jsonb, integer, bigint, bigint, uuid, text
) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.expense_statement_layout_save(
  uuid, uuid, text, text, jsonb, uuid, text
) TO authenticated;
GRANT EXECUTE ON FUNCTION public.expense_statement_layouts_get(uuid, uuid)
  TO authenticated;
GRANT EXECUTE ON FUNCTION public.expense_statement_rows_confirm(
  uuid, uuid, uuid, text, text, jsonb, jsonb, integer, bigint, bigint, uuid, text
) TO authenticated;
