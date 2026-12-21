-- Demo seed v2, finance group: Accounts (expense_*), vendor workflow
-- (vendor_*) and major works (major_works_*) for Green Meadows only.
-- Runs after billing; links to billing payments only when they exist.

CREATE FUNCTION private.demo_v2_finance_ts(p_d0 date, p_on date, p_time time)
RETURNS timestamptz
LANGUAGE sql
STABLE
SET search_path = ''
AS $$
  SELECT private.demo_v2_at(p_d0, p_d0 - p_on, p_time);
$$;

-- False while a table has a delete guard that ignores demo reset; seeding it
-- would make the nightly demo reset fail, so such rows are skipped until the
-- app guard gains the private.demo_reset_delete_allowed() exception.
CREATE FUNCTION private.demo_v2_finance_resettable(p_table text)
RETURNS boolean
LANGUAGE sql
STABLE
SET search_path = ''
AS $$
  SELECT NOT EXISTS (
    SELECT 1
    FROM pg_catalog.pg_trigger AS t
    JOIN pg_catalog.pg_proc AS p ON p.oid = t.tgfoid
    WHERE t.tgrelid = pg_catalog.to_regclass('public.' || p_table)
      AND NOT t.tgisinternal
      AND (t.tgtype & 8) = 8
      AND p.prosrc ~* 'raise'
      AND p.prosrc !~ 'demo_reset_delete_allowed'
  );
$$;

CREATE FUNCTION private.demo_v2_finance_reset_clears(p_column text)
RETURNS boolean
LANGUAGE sql
STABLE
SET search_path = ''
AS $$
  SELECT COALESCE(bool_or(p.prosrc ~ p_column), false)
      OR (
        p_column = 'chosen_quote_id'
        AND EXISTS (
          SELECT 1
          FROM pg_catalog.pg_trigger AS t
          WHERE t.tgname = 'major_works_quotes_demo_reset_detach'
            AND t.tgrelid = 'public.major_works_quotes'::regclass
            AND NOT t.tgisinternal
        )
      )
  FROM pg_catalog.pg_proc AS p
  WHERE p.proname = 'demo_reset_apply';
$$;

CREATE FUNCTION private.demo_v2_finance_vendor(p_ctx jsonb, p_key text)
RETURNS uuid
LANGUAGE sql
IMMUTABLE
SET search_path = ''
AS $$
  SELECT (v ->> 'id')::uuid
  FROM pg_catalog.jsonb_array_elements(p_ctx -> 'vendors') AS v
  WHERE v ->> 'key' = p_key
  LIMIT 1;
$$;

CREATE FUNCTION private.demo_v2_finance_vendor_name(p_ctx jsonb, p_key text)
RETURNS text
LANGUAGE sql
IMMUTABLE
SET search_path = ''
AS $$
  SELECT v ->> 'name'
  FROM pg_catalog.jsonb_array_elements(p_ctx -> 'vendors') AS v
  WHERE v ->> 'key' = p_key
  LIMIT 1;
$$;

-- Records one expense the way the expense RPCs do: the expense row, its
-- posted book entry (the voucher comes from the entry trigger) and audits.
CREATE FUNCTION private.demo_v2_finance_expense(
  p_society uuid,
  p_d0 date,
  p_account uuid,
  p_category uuid,
  p_on date,
  p_payee text,
  p_amount bigint,
  p_mode text,
  p_reference text,
  p_description text,
  p_status text,
  p_recorder uuid,
  p_decider uuid DEFAULT NULL,
  p_note text DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
#variable_conflict use_variable
DECLARE
  v_id uuid := extensions.gen_random_uuid();
  v_required boolean := p_status = 'pending_approval' OR p_decider IS NOT NULL;
  v_created timestamptz := private.demo_v2_finance_ts(p_d0, p_on, time '10:30');
  v_decided timestamptz;
BEGIN
  IF p_decider IS NOT NULL THEN
    v_decided := LEAST(
      private.demo_v2_finance_ts(p_d0, p_on + 1, time '19:15'),
      private.demo_v2_finance_ts(p_d0, p_d0, time '08:00')
    );
    IF v_decided <= v_created THEN
      v_decided := v_created + interval '2 hours';
    END IF;
  END IF;

  INSERT INTO public.expenses (
    id, society_id, account_id, category_id, spent_on, payee, amount_paise,
    payment_mode, reference, description, approval_required, status,
    decided_by, decided_at, decision_note, client_request_id,
    created_at, created_by, updated_at, updated_by
  )
  VALUES (
    v_id, p_society, p_account, p_category, p_on, p_payee, p_amount,
    p_mode, p_reference, p_description, v_required, p_status,
    p_decider, v_decided, p_note, extensions.gen_random_uuid(),
    v_created, p_recorder, COALESCE(v_decided, v_created),
    COALESCE(p_decider, p_recorder)
  );

  PERFORM private.demo_v2_audit(
    p_society, p_recorder, 'admin', 'expense.record', 'expense', v_id::text,
    v_created,
    pg_catalog.jsonb_build_object(
      'amount_paise', p_amount, 'spent_on', p_on, 'category_id', p_category,
      'account_id', p_account,
      'status', CASE WHEN v_required THEN 'pending_approval' ELSE 'posted' END
    )
  );

  IF p_decider IS NOT NULL THEN
    PERFORM private.demo_v2_audit(
      p_society, p_decider, 'committee', 'expense.decide', 'expense',
      v_id::text, v_decided,
      pg_catalog.jsonb_build_object('status', p_status, 'note', p_note),
      '{"status":"pending_approval"}'::jsonb
    );
  END IF;

  IF p_status = 'posted' THEN
    INSERT INTO public.expense_book_entries (
      society_id, account_id, entry_date, direction, amount_paise, source,
      expense_id, category_id, counterparty, reference, description,
      created_at, created_by
    )
    VALUES (
      p_society, p_account, p_on, 'out', p_amount, 'expense',
      v_id, p_category, p_payee, p_reference, p_description,
      COALESCE(v_decided, v_created), COALESCE(p_decider, p_recorder)
    );
  END IF;

  RETURN v_id;
END;
$$;

CREATE FUNCTION private.demo_v2_finance_entry_of(p_expense uuid)
RETURNS uuid
LANGUAGE sql
STABLE
SET search_path = ''
AS $$
  SELECT id FROM public.expense_book_entries WHERE expense_id = p_expense;
$$;

CREATE FUNCTION private.demo_v2_finance_income(
  p_society uuid,
  p_d0 date,
  p_account uuid,
  p_on date,
  p_amount bigint,
  p_kind text,
  p_payer text,
  p_reference text,
  p_description text,
  p_actor uuid
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
#variable_conflict use_variable
DECLARE
  v_id uuid := extensions.gen_random_uuid();
  v_at timestamptz := private.demo_v2_finance_ts(p_d0, p_on, time '11:45');
BEGIN
  INSERT INTO public.expense_book_entries (
    id, society_id, account_id, entry_date, direction, amount_paise, source,
    income_kind, counterparty, reference, description, client_request_id,
    created_at, created_by
  )
  VALUES (
    v_id, p_society, p_account, p_on, 'in', p_amount, 'income',
    p_kind, p_payer, p_reference, p_description, extensions.gen_random_uuid(),
    v_at, p_actor
  );
  PERFORM private.demo_v2_audit(
    p_society, p_actor, 'admin', 'expense.income.record', 'expense_book_entry',
    v_id::text, v_at,
    pg_catalog.jsonb_build_object(
      'amount_paise', p_amount, 'entry_date', p_on, 'income_kind', p_kind,
      'account_id', p_account
    )
  );
  RETURN v_id;
END;
$$;

-- Reverses a non-transfer entry as expense_entry_reverse does.
CREATE FUNCTION private.demo_v2_finance_reverse(
  p_society uuid,
  p_d0 date,
  p_entry uuid,
  p_on date,
  p_reason text,
  p_actor uuid
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
#variable_conflict use_variable
DECLARE
  v_id uuid := extensions.gen_random_uuid();
  v_at timestamptz := private.demo_v2_finance_ts(p_d0, p_on, time '16:20');
  v_entry public.expense_book_entries;
BEGIN
  SELECT * INTO v_entry FROM public.expense_book_entries WHERE id = p_entry;
  INSERT INTO public.expense_book_entries (
    id, society_id, account_id, entry_date, direction, amount_paise, source,
    category_id, income_kind, reverses_entry_id, counterparty, reference,
    description, client_request_id, created_at, created_by
  )
  VALUES (
    v_id, p_society, v_entry.account_id, p_on,
    CASE WHEN v_entry.direction = 'in' THEN 'out' ELSE 'in' END,
    v_entry.amount_paise, 'reversal', v_entry.category_id, v_entry.income_kind,
    v_entry.id, v_entry.counterparty, v_entry.reference, p_reason,
    extensions.gen_random_uuid(), v_at, p_actor
  );
  PERFORM private.demo_v2_audit(
    p_society, p_actor, 'admin', 'expense.entry.reverse', 'expense_book_entry',
    p_entry::text, v_at,
    pg_catalog.jsonb_build_object(
      'reversal_id', v_id, 'entry_date', p_on, 'reason', p_reason
    )
  );
  RETURN v_id;
END;
$$;

CREATE FUNCTION private.demo_v2_finance_transfer(
  p_society uuid,
  p_d0 date,
  p_from uuid,
  p_to uuid,
  p_on date,
  p_amount bigint,
  p_reference text,
  p_note text,
  p_actor uuid
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
#variable_conflict use_variable
DECLARE
  v_pair uuid := extensions.gen_random_uuid();
  v_request uuid := extensions.gen_random_uuid();
  v_at timestamptz := private.demo_v2_finance_ts(p_d0, p_on, time '12:10');
  v_from_name text;
  v_to_name text;
BEGIN
  SELECT name INTO v_from_name FROM public.expense_accounts WHERE id = p_from;
  SELECT name INTO v_to_name FROM public.expense_accounts WHERE id = p_to;
  INSERT INTO public.expense_book_entries (
    society_id, account_id, entry_date, direction, amount_paise, source,
    counterparty, reference, description, created_at, created_by,
    transfer_pair_id, transfer_request_id
  )
  VALUES
    (p_society, p_from, p_on, 'out', p_amount, 'transfer', v_to_name,
     p_reference, p_note, v_at, p_actor, v_pair, v_request),
    (p_society, p_to, p_on, 'in', p_amount, 'transfer', v_from_name,
     p_reference, p_note, v_at, p_actor, v_pair, v_request);
  PERFORM private.demo_v2_audit(
    p_society, p_actor, 'admin', 'expense.transfer.record', 'expense_transfer',
    v_pair::text, v_at,
    pg_catalog.jsonb_build_object(
      'from_account_id', p_from, 'to_account_id', p_to, 'entry_date', p_on,
      'amount_paise', p_amount, 'reference', p_reference, 'note', p_note
    )
  );
  RETURN v_pair;
END;
$$;

CREATE FUNCTION private.demo_v2_finance_transfer_reverse(
  p_society uuid,
  p_d0 date,
  p_pair uuid,
  p_on date,
  p_reason text,
  p_actor uuid
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
#variable_conflict use_variable
DECLARE
  v_request uuid := extensions.gen_random_uuid();
  v_at timestamptz := private.demo_v2_finance_ts(p_d0, p_on, time '15:40');
BEGIN
  INSERT INTO public.expense_book_entries (
    society_id, account_id, entry_date, direction, amount_paise, source,
    reverses_entry_id, counterparty, reference, description, created_at,
    created_by, transfer_pair_id, transfer_request_id
  )
  SELECT
    p_society, e.account_id, p_on,
    CASE WHEN e.direction = 'in' THEN 'out' ELSE 'in' END,
    e.amount_paise, 'reversal', e.id, e.counterparty, e.reference, p_reason,
    v_at, p_actor, p_pair, v_request
  FROM public.expense_book_entries AS e
  WHERE e.society_id = p_society
    AND e.transfer_pair_id = p_pair
    AND e.source = 'transfer'
  ORDER BY e.direction DESC;
  PERFORM private.demo_v2_audit(
    p_society, p_actor, 'admin', 'expense.transfer.reverse', 'expense_transfer',
    p_pair::text, v_at,
    pg_catalog.jsonb_build_object('entry_date', p_on, 'reason', p_reason)
  );
END;
$$;

-- Accounts, settings, category details and payee mappings.
CREATE FUNCTION private.demo_v2_finance_setup(p_ctx jsonb, p_d0 date)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
#variable_conflict use_variable
DECLARE
  s uuid := (p_ctx ->> 'societyId')::uuid;
  v_admin uuid := (p_ctx #>> '{admin,userId}')::uuid;
  v_deepa uuid := (p_ctx #>> '{committee,0,userId}')::uuid;
  v_harish uuid := (p_ctx #>> '{committee,1,userId}')::uuid;
  v_suresh uuid := (p_ctx #>> '{committee,2,userId}')::uuid;
  v_hs date := (pg_catalog.date_trunc('month', p_d0) - interval '26 months')::date;
  v_bank uuid := extensions.gen_random_uuid();
  v_cash uuid := extensions.gen_random_uuid();
  v_fd uuid := extensions.gen_random_uuid();
  v_at timestamptz := private.demo_v2_finance_ts(p_d0, v_hs - 4, time '17:30');
  v_old jsonb;
  v_new jsonb;
  v_cat record;
  v_map uuid;
  v_st jsonb;
BEGIN
  INSERT INTO public.expense_accounts (
    id, society_id, name, account_type, opening_balance_paise, opening_on,
    active, is_petty_cash, created_at, created_by, updated_at, updated_by
  )
  VALUES
    (v_bank, s, 'HDFC Bank current account', 'bank', 385000000, v_hs, true,
     false, v_at, v_admin, v_at, v_admin),
    (v_cash, s, 'Petty cash', 'cash', 500000, v_hs, true, true,
     v_at + interval '5 minutes', v_admin, v_at + interval '5 minutes', v_admin),
    (v_fd, s, 'Canara Bank fixed deposits', 'deposit', 250000000, v_hs, true,
     false, v_at + interval '9 minutes', v_admin, v_at + interval '9 minutes',
     v_admin);

  PERFORM private.demo_v2_audit(
    s, v_admin, 'admin', 'expense.account.save', 'expense_account', a.id::text,
    a.created_at,
    pg_catalog.jsonb_build_object(
      'name', a.name, 'account_type', a.account_type,
      'opening_balance_paise', a.opening_balance_paise,
      'opening_on', a.opening_on, 'active', a.active
    )
  )
  FROM public.expense_accounts AS a
  WHERE a.society_id = s;

  SELECT settings INTO v_old FROM public.module_configs
  WHERE society_id = s AND module_key = 'expense';
  v_new := COALESCE(v_old, '{}'::jsonb) || pg_catalog.jsonb_build_object(
    'approval_threshold_paise', 2500000,
    'billing_income_account_id', v_bank
  );
  UPDATE public.module_configs SET settings = v_new, updated_by = v_admin
  WHERE society_id = s AND module_key = 'expense';
  PERFORM private.demo_v2_audit(
    s, v_admin, 'admin', 'expense.settings.update', 'module_config', 'expense',
    v_at + interval '15 minutes',
    pg_catalog.jsonb_build_object('settings', v_new),
    pg_catalog.jsonb_build_object('settings', v_old)
  );

  SELECT settings INTO v_old FROM public.module_configs
  WHERE society_id = s AND module_key = 'vendor';
  v_new := COALESCE(v_old, '{}'::jsonb) || '{"quote_threshold_paise":5000000,"quotes_above_threshold":3,"approvals_required":2}'::jsonb;
  UPDATE public.module_configs SET settings = v_new, updated_by = v_admin
  WHERE society_id = s AND module_key = 'vendor';
  PERFORM private.demo_v2_audit(
    s, v_admin, 'admin', 'vendor.settings.update', 'module', NULL,
    v_at + interval '18 minutes', v_new, v_old
  );

  -- Category details: owner, cost nature and grouping for the big heads.
  FOR v_cat IN
    SELECT c.id, c.name, d.grp, d.nature, d.owner, d.descr
    FROM public.expense_categories AS c
    JOIN (VALUES
      ('Security', 'Contracted services', 'fixed', v_suresh, 'ShieldGuard guards, three shifts at both gates and the basement.'),
      ('Housekeeping', 'Contracted services', 'fixed', v_deepa, 'Common-area cleaning crew, garden upkeep and consumables.'),
      ('AMC', 'Contracted services', 'periodic', v_harish, 'Lift, STP, pool, fire and pest annual maintenance contracts.'),
      ('Utilities', 'Utilities', 'variable', v_suresh, 'BESCOM common-area power, BWSSB water, tankers and DG diesel.'),
      ('Repairs', 'Repairs and upkeep', 'variable', v_harish, NULL),
      ('Staff', 'People', 'fixed', v_deepa, 'Estate manager, electrician and plumber salaries.')
    ) AS d(name, grp, nature, owner, descr) ON d.name = c.name
    WHERE c.society_id = s
  LOOP
    INSERT INTO public.expense_category_detail_revisions (
      society_id, category_id, revision_number, created_at, created_by,
      client_request_id
    )
    SELECT s, v_cat.id, c.detail_version, v_at + interval '25 minutes', v_admin,
      extensions.gen_random_uuid()
    FROM public.expense_categories AS c WHERE c.id = v_cat.id;
    UPDATE public.expense_categories SET
      detail_group = v_cat.grp, cost_nature = v_cat.nature,
      owner_user_id = v_cat.owner, detail_description = v_cat.descr,
      detail_version = detail_version + 1, updated_by = v_admin
    WHERE id = v_cat.id;
    PERFORM private.demo_v2_audit(
      s, v_admin, 'admin', 'expense.category.details.update',
      'expense_category', v_cat.id::text, v_at + interval '25 minutes',
      pg_catalog.jsonb_build_object(
        'detail_group', v_cat.grp, 'cost_nature', v_cat.nature,
        'owner_user_id', v_cat.owner, 'detail_description', v_cat.descr
      ),
      pg_catalog.jsonb_build_object(
        'detail_group', NULL, 'cost_nature', NULL, 'owner_user_id', NULL,
        'detail_description', NULL
      )
    );
  END LOOP;

  v_st := pg_catalog.jsonb_build_object(
    's', s, 'admin', v_admin, 'deepa', v_deepa, 'harish', v_harish,
    'suresh', v_suresh, 'hs', v_hs, 'bank', v_bank, 'cash', v_cash, 'fd', v_fd
  );
  SELECT v_st || pg_catalog.jsonb_object_agg('cat_' || c.name, c.id)
  INTO v_st
  FROM public.expense_categories AS c WHERE c.society_id = s;

  IF NOT private.demo_v2_finance_resettable('expense_payee_vendor_mappings') THEN
    RETURN v_st;
  END IF;
  -- Payee mappings so vendor spend rolls up; one wrong mapping removed.
  INSERT INTO public.expense_payee_vendor_mappings (
    society_id, payee_key, vendor_id, created_at, created_by
  )
  SELECT s, private.expense_payee_key(v ->> 'name'), (v ->> 'id')::uuid,
    v_at + interval '40 minutes', v_admin
  FROM pg_catalog.jsonb_array_elements(p_ctx -> 'vendors') AS v
  WHERE NOT (v ->> 'blacklisted')::boolean;

  INSERT INTO public.expense_payee_vendor_mappings (
    society_id, payee_key, vendor_id, created_at, created_by, removed_at,
    removed_by, removal_reason
  )
  VALUES (
    s, 'kaveri water supply', private.demo_v2_finance_vendor(p_ctx, 'water'),
    v_at + interval '41 minutes', v_admin, v_at + interval '3 days', v_admin,
    'Mapped to the STP vendor by mistake; tankers come from Kaveri.'
  )
  RETURNING id INTO v_map;

  PERFORM private.demo_v2_audit(
    s, v_admin, 'admin', 'expense.payee_mapping.create',
    'expense_payee_mapping', m.id::text, m.created_at,
    pg_catalog.jsonb_build_object('payee_key', m.payee_key, 'vendor_id', m.vendor_id)
  )
  FROM public.expense_payee_vendor_mappings AS m WHERE m.society_id = s;
  PERFORM private.demo_v2_audit(
    s, v_admin, 'admin', 'expense.payee_mapping.remove',
    'expense_payee_mapping', v_map::text, v_at + interval '3 days',
    pg_catalog.jsonb_build_object('removed', true),
    NULL, 'Mapped to the STP vendor by mistake; tankers come from Kaveri.'
  );

  RETURN v_st;
END;
$$;

-- Posted spend in rupees; anything at or above Rs 25,000 goes through
-- Treasurer approval like the live threshold. Returns NULL for future dates.
CREATE FUNCTION private.demo_v2_finance_spend(
  p_st jsonb,
  p_d0 date,
  p_category text,
  p_on date,
  p_payee text,
  p_rupees numeric,
  p_mode text,
  p_reference text,
  p_description text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
#variable_conflict use_variable
DECLARE
  v_paise bigint := (pg_catalog.round(p_rupees) * 100)::bigint;
BEGIN
  IF p_on >= p_d0 OR p_on < (p_st ->> 'hs')::date THEN
    RETURN NULL;
  END IF;
  RETURN private.demo_v2_finance_expense(
    (p_st ->> 's')::uuid, p_d0,
    CASE WHEN p_mode = 'cash' THEN (p_st ->> 'cash')::uuid
      ELSE (p_st ->> 'bank')::uuid END,
    (p_st ->> ('cat_' || p_category))::uuid, p_on, p_payee, v_paise, p_mode,
    p_reference, p_description, 'posted', (p_st ->> 'admin')::uuid,
    CASE WHEN v_paise >= 2500000 THEN (p_st ->> 'suresh')::uuid END
  );
END;
$$;

CREATE FUNCTION private.demo_v2_finance_h(p_key text, p_mod integer)
RETURNS integer
LANGUAGE sql
IMMUTABLE
SET search_path = ''
AS $$
  SELECT (pg_catalog.abs(pg_catalog.hashtext(p_key)::bigint) % p_mod)::integer;
$$;

-- About 26 months of running books: contracts, utilities, AMCs, repairs,
-- festivals, petty cash, income and the edge cases admins actually hit.
CREATE FUNCTION private.demo_v2_finance_books(p_ctx jsonb, p_d0 date, p_st jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
#variable_conflict use_variable
DECLARE
  s uuid := (p_st ->> 's')::uuid;
  v_admin uuid := (p_st ->> 'admin')::uuid;
  v_suresh uuid := (p_st ->> 'suresh')::uuid;
  v_harish uuid := (p_st ->> 'harish')::uuid;
  v_bank uuid := (p_st ->> 'bank')::uuid;
  v_cash uuid := (p_st ->> 'cash')::uuid;
  v_fd uuid := (p_st ->> 'fd')::uuid;
  v_hs date := (p_st ->> 'hs')::date;
  v_m0 date := pg_catalog.date_trunc('month', p_d0)::date;
  m date;
  i integer;
  mo integer;
  k text;
  v_amt numeric;
  v_id uuid;
  v_pair uuid;
  v_paid integer;
  v_bp record;
  v_dup uuid;
  n_sg text := private.demo_v2_finance_vendor_name(p_ctx, 'security');
  n_hk text := private.demo_v2_finance_vendor_name(p_ctx, 'housekeeping');
  n_lift text := private.demo_v2_finance_vendor_name(p_ctx, 'lift');
  n_water text := private.demo_v2_finance_vendor_name(p_ctx, 'water');
  n_garden text := private.demo_v2_finance_vendor_name(p_ctx, 'garden');
  n_pool text := private.demo_v2_finance_vendor_name(p_ctx, 'pool');
  n_pest text := private.demo_v2_finance_vendor_name(p_ctx, 'pest');
  n_fire text := private.demo_v2_finance_vendor_name(p_ctx, 'fire');
  n_tanker text := private.demo_v2_finance_vendor_name(p_ctx, 'tanker');
  n_dg text := private.demo_v2_finance_vendor_name(p_ctx, 'dg');
  n_plumb text := private.demo_v2_finance_vendor_name(p_ctx, 'plumbing');
  n_elec text := private.demo_v2_finance_vendor_name(p_ctx, 'electrical');
BEGIN
  FOR i IN 0..26 LOOP
    m := (v_hs + pg_catalog.make_interval(months => i))::date;
    mo := EXTRACT(month FROM m)::integer;
    k := pg_catalog.to_char(m, 'YYYYMM');

    -- Petty cash float first so the cash book never runs negative.
    IF m + 2 < p_d0 THEN
      v_pair := private.demo_v2_finance_transfer(
        s, p_d0, v_bank, v_cash, m + 2, 800000, 'CHQ ' || (418200 + i)::text,
        'Petty cash top-up for ' || pg_catalog.to_char(m, 'FMMonth YYYY'),
        v_admin
      );
      IF i = 12 THEN
        PERFORM private.demo_v2_finance_transfer_reverse(
          s, p_d0, v_pair, m + 3,
          'Cheque returned unsigned; cash was not withdrawn.', v_admin
        );
        PERFORM private.demo_v2_finance_transfer(
          s, p_d0, v_bank, v_cash, m + 4, 800000, 'CHQ ' || (418200 + i)::text || 'A',
          'Petty cash top-up for ' || pg_catalog.to_char(m, 'FMMonth YYYY')
            || ' (reissued cheque)',
          v_admin
        );
      END IF;
    END IF;

    PERFORM private.demo_v2_finance_spend(p_st, p_d0, 'Staff', m, 'Estate staff payroll',
      62000 + (i / 12) * 3000, 'bank', 'SAL-' || k,
      'Salaries: estate manager, electrician and plumber for '
        || pg_catalog.to_char(m - 1, 'FMMonth YYYY'));
    IF mo IN (1, 4, 7, 10) THEN
      PERFORM private.demo_v2_finance_spend(p_st, p_d0, 'AMC', m + 4, n_lift, 84000,
        'bank', 'SSL/AMC/' || k, 'Quarterly lift AMC, 6 lifts in Towers A, B and C');
    END IF;
    PERFORM private.demo_v2_finance_spend(p_st, p_d0, 'Administration', m + 3,
      'Sapna Book House', 1200 + private.demo_v2_finance_h('stat' || k, 800), 'cash',
      NULL, 'Registers, receipt books and printer paper for the office');
    PERFORM private.demo_v2_finance_spend(p_st, p_d0, 'Security', m + 6, n_sg,
      CASE WHEN i < 15 THEN 145000 ELSE 152000 END, 'bank', 'SG/INV/' || k,
      'Security services: 9 guards and 1 supervisor across three shifts');
    PERFORM private.demo_v2_finance_spend(p_st, p_d0, 'Housekeeping', m + 7, n_hk,
      CASE WHEN i < 17 THEN 85000 ELSE 79000 END, 'bank', 'CS-' || k,
      'Housekeeping crew of 6 with consumables');
    IF i < 20 THEN
      PERFORM private.demo_v2_finance_spend(p_st, p_d0, 'Housekeeping', m + 8, n_garden,
        16000, 'bank', 'GL-' || k, 'Garden and lawn upkeep, two gardeners');
    ELSE
      PERFORM private.demo_v2_finance_spend(p_st, p_d0, 'Housekeeping', m + 8,
        'Manjunath (gardener)', 11000, 'upi', 'UPI-' || k || '09',
        'Garden upkeep by a directly engaged gardener after the agency contract ended');
    END IF;
    PERFORM private.demo_v2_finance_spend(p_st, p_d0, 'AMC', m + 9, n_water, 28000,
      'bank', 'AQ/' || k, 'STP and WTP operation and maintenance');
    PERFORM private.demo_v2_finance_spend(p_st, p_d0, 'AMC', m + 10, n_pool, 14500,
      'bank', 'BW-' || k, 'Pool cleaning, chemicals and lifeguard visits');
    v_amt := CASE WHEN mo IN (3, 4, 5) THEN 95000 WHEN mo IN (6, 7, 8, 9) THEN 72000
      ELSE 80000 END + private.demo_v2_finance_h('bes' || k, 6000);
    IF i >= 18 THEN
      v_amt := pg_catalog.round(v_amt * 0.82);
    END IF;
    PERFORM private.demo_v2_finance_spend(p_st, p_d0, 'Utilities', m + 11, 'BESCOM',
      v_amt, 'bank', 'BESCOM-' || pg_catalog.to_char(m, 'MonYY'),
      'Common-area electricity, two HT meters');
    IF mo IN (6, 12) THEN
      PERFORM private.demo_v2_finance_spend(p_st, p_d0, 'AMC', m + 13, n_fire, 38000,
        'bank', 'FS/' || k, 'Half-yearly fire alarm, hydrant and sprinkler AMC');
    END IF;
    v_id := private.demo_v2_finance_spend(p_st, p_d0, 'Utilities', m + 14, 'BWSSB',
      38000 + private.demo_v2_finance_h('bw' || k, 8000), 'bank',
      'BWSSB-' || pg_catalog.to_char(m, 'MonYY'), 'Cauvery water bill');
    IF i = 10 AND v_id IS NOT NULL THEN
      v_dup := private.demo_v2_finance_expense(
        s, p_d0, v_bank, (p_st ->> 'cat_Utilities')::uuid, m + 15, 'BWSSB',
        (SELECT amount_paise FROM public.expenses WHERE id = v_id), 'bank',
        'BWSSB-' || pg_catalog.to_char(m, 'MonYY'), 'Cauvery water bill', 'posted',
        v_admin, v_suresh
      );
      PERFORM private.demo_v2_finance_reverse(
        s, p_d0, private.demo_v2_finance_entry_of(v_dup), m + 16,
        'Duplicate of the BWSSB bill already recorded on '
          || pg_catalog.to_char(m + 14, 'DD Mon YYYY') || '.',
        v_admin
      );
    END IF;
    IF mo IN (2, 5, 8, 11) THEN
      PERFORM private.demo_v2_finance_spend(p_st, p_d0, 'AMC', m + 15, n_dg, 18000,
        'bank', 'PP/' || k, 'Quarterly DG set service, 250 kVA');
    END IF;
    PERFORM private.demo_v2_finance_spend(p_st, p_d0, 'Repairs', m + 16, n_plumb,
      4000 + private.demo_v2_finance_h('pl' || k, 14000), 'upi', 'FR-' || k,
      'Plumbing repairs: leaking valves, flush tanks and a basement drain');
    IF mo IN (3, 6, 9, 12) THEN
      PERFORM private.demo_v2_finance_spend(p_st, p_d0, 'AMC', m + 17, n_pest, 12500,
        'bank', 'PA/' || k, 'Quarterly pest and rodent control, all common areas');
    END IF;
    PERFORM private.demo_v2_finance_spend(p_st, p_d0, 'Housekeeping', m + 18,
      'Sri Venkateshwara Hardware', 2400 + private.demo_v2_finance_h('hw' || k, 1200),
      'cash', NULL, 'Phenyl, brooms, garbage bags and bulbs');
    IF mo IN (2, 3, 4, 5, 6) THEN
      PERFORM private.demo_v2_finance_spend(p_st, p_d0, 'Utilities', m + 19, n_tanker,
        CASE WHEN mo IN (3, 4, 5) THEN 42000 ELSE 18000 END
          + private.demo_v2_finance_h('tk' || k, 6000),
        'upi', 'KWT-' || k,
        'Water tanker loads during the summer shortfall');
    END IF;
    PERFORM private.demo_v2_finance_spend(p_st, p_d0, 'Utilities', m + 21,
      'Indian Oil, Sarjapur Road', 9000 + private.demo_v2_finance_h('dg' || k, 9000),
      'upi', 'IOC-' || k, 'Diesel for the DG set during power cuts');
    IF i % 2 = 1 THEN
      PERFORM private.demo_v2_finance_spend(p_st, p_d0, 'Repairs', m + 22, n_elec,
        6000 + private.demo_v2_finance_h('el' || k, 9000), 'upi', 'BL-' || k,
        'Electrical repairs: corridor lights, timers and a pump starter');
    END IF;
    PERFORM private.demo_v2_finance_spend(p_st, p_d0, 'Administration', m + 27,
      'HDFC Bank', 590, 'bank', NULL, 'Bank charges and GST on charges');

    IF mo = 8 THEN
      PERFORM private.demo_v2_finance_spend(p_st, p_d0, 'Insurance & taxes', m + 5,
        'New India Assurance', 145000, 'bank', 'NIA-POL-' || EXTRACT(year FROM m),
        'Society building, fire and public liability insurance renewal');
    ELSIF mo = 5 THEN
      PERFORM private.demo_v2_finance_spend(p_st, p_d0, 'Insurance & taxes', m + 24,
        'BBMP', 210000, 'bank', 'BBMP-PT-' || EXTRACT(year FROM m),
        'Property tax on common areas and clubhouse');
    ELSIF mo = 9 THEN
      PERFORM private.demo_v2_finance_spend(p_st, p_d0, 'Administration', m + 19,
        'Rao and Iyengar Chartered Accountants', 45000, 'bank', 'RI/' || k,
        'Statutory audit fee for the previous financial year');
      PERFORM private.demo_v2_finance_spend(p_st, p_d0, 'Events', m + 4,
        'Sri Ganesha Decorators', 38000, 'bank', 'SGD-' || k,
        'Ganesh Chaturthi pandal, idol and decorations');
    ELSIF mo = 10 THEN
      PERFORM private.demo_v2_finance_spend(p_st, p_d0, 'Events', m + 17,
        'Lakshmi Caterers', 55000, 'bank', 'LC-' || k,
        'Deepavali community dinner for about 260 residents');
    ELSIF mo = 12 THEN
      PERFORM private.demo_v2_finance_spend(p_st, p_d0, 'Events', m + 30,
        'Rhythm Events', 22000, 'upi', 'RE-' || k, 'New Year eve music and lighting');
    ELSIF mo = 1 THEN
      PERFORM private.demo_v2_finance_spend(p_st, p_d0, 'Events', m + 25,
        'Anand Sweets', 8000, 'cash', NULL, 'Republic Day flag hoisting and sweets');
    END IF;

    -- Income: billing receipts where billing seeded them, otherwise the
    -- consolidated monthly collection taken from the bank statement.
    v_paid := 0;
    FOR v_bp IN
      SELECT bp.id, bp.amount_paise, bp.paid_on, bp.receipt_no, bp.confirmed_by,
        bp.confirmed_at
      FROM public.billing_payments AS bp
      WHERE bp.society_id = s AND bp.status = 'confirmed'
        AND bp.paid_on >= m AND bp.paid_on < (m + interval '1 month')::date
        AND bp.paid_on < p_d0 AND bp.confirmed_by IS NOT NULL
    LOOP
      INSERT INTO public.expense_book_entries (
        society_id, account_id, entry_date, direction, amount_paise, source,
        billing_payment_id, counterparty, reference, created_at, created_by
      ) VALUES (
        s, v_bank, v_bp.paid_on, 'in', v_bp.amount_paise, 'billing_payment',
        v_bp.id, 'Maintenance collection', left(v_bp.receipt_no, 120),
        COALESCE(v_bp.confirmed_at, private.demo_v2_finance_ts(p_d0, v_bp.paid_on, time '18:00')),
        v_bp.confirmed_by
      )
      ON CONFLICT (society_id, billing_payment_id) DO NOTHING;
      v_paid := v_paid + 1;
    END LOOP;
    IF v_paid = 0 AND m + 9 < p_d0 THEN
      PERFORM private.demo_v2_finance_income(
        s, p_d0, v_bank, m + 9,
        (590000 + private.demo_v2_finance_h('inc' || k, 40000)::bigint) * 100,
        'other', 'Maintenance collections - members', 'MC-' || k,
        'Maintenance receipts for ' || pg_catalog.to_char(m, 'FMMonth YYYY')
          || ' consolidated from the bank statement',
        v_admin
      );
    END IF;
    IF mo IN (3, 6, 9, 12) AND m + 27 < p_d0 THEN
      PERFORM private.demo_v2_finance_income(
        s, p_d0, v_fd, m + 27, 4437500, 'interest', 'Canara Bank',
        'FD-INT-' || k, 'Quarterly interest on fixed deposits', v_admin
      );
    END IF;
    IF mo = 8 AND m + 26 < p_d0 THEN
      PERFORM private.demo_v2_finance_income(
        s, p_d0, v_bank, m + 26, 6500000, 'donation',
        'Members - Ganesh festival contributions', 'GF-' || k,
        'Voluntary contributions towards Ganesh Chaturthi', v_admin
      );
    END IF;
  END LOOP;

  -- Two rejected claims and three still waiting for the Treasurer.
  PERFORM private.demo_v2_finance_expense(
    s, p_d0, v_bank, (p_st ->> 'cat_Repairs')::uuid,
    (v_hs + interval '20 months')::date + 12, 'Royal Furnishers', 4800000, 'bank',
    'RF-Q118', 'Clubhouse sofa reupholstery', 'rejected', v_admin, v_suresh,
    'Get three quotes through the Vendor module before spending on this.'
  );
  PERFORM private.demo_v2_finance_expense(
    s, p_d0, v_bank, (p_st ->> 'cat_Events')::uuid, p_d0 - 26,
    'Rhythm Events', 3200000, 'bank', 'RE-Q77', 'Festive lighting upgrade for both gates',
    'rejected', v_admin, v_harish,
    'Over the events budget; reuse last year''s lights.'
  );
  PERFORM private.demo_v2_finance_expense(
    s, p_d0, v_bank, (p_st ->> 'cat_Repairs')::uuid, p_d0 - 1, n_elec, 3840000,
    'bank', 'BL-Q2291', 'Basement LED panel replacement, 24 fittings', 'pending_approval',
    v_admin
  );
  PERFORM private.demo_v2_finance_expense(
    s, p_d0, v_bank, (p_st ->> 'cat_Events')::uuid, p_d0 - 2, 'Lakshmi Caterers',
    2750000, 'bank', 'LC-Q19', 'Advance for the year-end community lunch',
    'pending_approval', v_admin
  );
  PERFORM private.demo_v2_finance_expense(
    s, p_d0, v_bank, (p_st ->> 'cat_Repairs')::uuid, p_d0 - 3, n_water, 3120000,
    'bank', 'AQ/R-0412', 'STP blower bearing replacement', 'pending_approval', v_admin
  );

  RETURN p_st;
END;
$$;

-- Vendor purchase workflow helpers. Dates are days before the reset day.
CREATE FUNCTION private.demo_v2_finance_pr(
  p_st jsonb, p_d0 date, p_title text, p_description text, p_category text,
  p_estimate bigint, p_ago integer
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
#variable_conflict use_variable
DECLARE
  v_id uuid := extensions.gen_random_uuid();
  v_at timestamptz := private.demo_v2_at(p_d0, p_ago, time '10:05');
BEGIN
  INSERT INTO public.vendor_purchase_requests (
    id, society_id, title, description, category, estimated_amount_paise,
    status, client_request_id, created_at, created_by, updated_at, updated_by
  )
  VALUES (
    v_id, (p_st ->> 's')::uuid, p_title, p_description, p_category, p_estimate,
    'draft', extensions.gen_random_uuid(), v_at, (p_st ->> 'admin')::uuid, v_at,
    (p_st ->> 'admin')::uuid
  );
  PERFORM private.demo_v2_audit(
    (p_st ->> 's')::uuid, (p_st ->> 'admin')::uuid, 'admin',
    'vendor.request.create', 'vendor_purchase_request', v_id::text, v_at,
    pg_catalog.jsonb_build_object('title', p_title, 'estimated_amount_paise', p_estimate)
  );
  RETURN v_id;
END;
$$;

CREATE FUNCTION private.demo_v2_finance_quote(
  p_st jsonb, p_d0 date, p_request uuid, p_vendor uuid, p_amount bigint,
  p_note text, p_ago integer
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
#variable_conflict use_variable
DECLARE
  v_id uuid := extensions.gen_random_uuid();
  v_at timestamptz := private.demo_v2_at(p_d0, p_ago, time '15:20');
BEGIN
  INSERT INTO public.vendor_quotes (
    id, society_id, request_id, vendor_id, amount_paise, note,
    client_request_id, created_at, created_by
  )
  VALUES (
    v_id, (p_st ->> 's')::uuid, p_request, p_vendor, p_amount, p_note,
    extensions.gen_random_uuid(), v_at, (p_st ->> 'admin')::uuid
  );
  PERFORM private.demo_v2_audit(
    (p_st ->> 's')::uuid, (p_st ->> 'admin')::uuid, 'admin', 'vendor.quote.add',
    'vendor_quote', v_id::text, v_at,
    pg_catalog.jsonb_build_object(
      'request_id', p_request, 'vendor_id', p_vendor, 'amount_paise', p_amount,
      'has_file', false
    )
  );
  RETURN v_id;
END;
$$;

CREATE FUNCTION private.demo_v2_finance_pr_submit(
  p_st jsonb, p_d0 date, p_request uuid, p_quote uuid, p_ago integer,
  p_override text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
#variable_conflict use_variable
DECLARE
  s uuid := (p_st ->> 's')::uuid;
  v_admin uuid := (p_st ->> 'admin')::uuid;
  v_at timestamptz := private.demo_v2_at(p_d0, p_ago, time '11:00');
  v_row public.vendor_purchase_requests;
  v_rule jsonb;
BEGIN
  UPDATE public.vendor_purchase_requests
  SET selected_quote_id = p_quote, version = version + 1
  WHERE id = p_request;
  PERFORM private.demo_v2_audit(
    s, v_admin, 'admin', 'vendor.quote.select', 'vendor_purchase_request',
    p_request::text, v_at - interval '20 minutes',
    pg_catalog.jsonb_build_object('quote_id', p_quote)
  );
  IF p_override IS NOT NULL THEN
    UPDATE public.vendor_purchase_requests
    SET quote_override_reason = p_override, quote_override_by = v_admin,
      quote_override_at = v_at - interval '10 minutes', version = version + 1
    WHERE id = p_request
    RETURNING * INTO v_row;
    PERFORM private.demo_v2_audit(
      s, v_admin, 'admin', 'vendor.quote_rule.override', 'vendor_purchase_request',
      p_request::text, v_at - interval '10 minutes',
      pg_catalog.jsonb_build_object('rule', private.vendor_quote_rule(v_row)),
      NULL, p_override
    );
  END IF;
  SELECT * INTO v_row FROM public.vendor_purchase_requests WHERE id = p_request;
  v_rule := private.vendor_quote_rule(v_row);
  UPDATE public.vendor_purchase_requests
  SET status = 'submitted', submitted_at = v_at, submitted_by = v_admin,
    quotes_required = (v_rule ->> 'quotes_required')::smallint,
    approvals_required = 2, version = version + 1, updated_at = v_at
  WHERE id = p_request;
  PERFORM private.demo_v2_audit(
    s, v_admin, 'admin', 'vendor.request.submit', 'vendor_purchase_request',
    p_request::text, v_at,
    pg_catalog.jsonb_build_object('rule', v_rule, 'approvals_required', 2)
  );
END;
$$;

CREATE FUNCTION private.demo_v2_finance_pr_approve(
  p_st jsonb, p_d0 date, p_request uuid, p_approver uuid, p_ago integer
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
#variable_conflict use_variable
DECLARE
  s uuid := (p_st ->> 's')::uuid;
  v_at timestamptz := private.demo_v2_at(p_d0, p_ago, time '20:10');
  v_count integer;
BEGIN
  INSERT INTO public.vendor_approvals (
    society_id, request_id, approver_id, approver_role, created_at
  )
  VALUES (s, p_request, p_approver, 'committee', v_at);
  SELECT count(*) INTO v_count FROM public.vendor_approvals
  WHERE society_id = s AND request_id = p_request;
  IF v_count >= 2 THEN
    PERFORM private.demo_v2_act_as(p_approver);
    UPDATE public.vendor_purchase_requests
    SET status = 'approved', decided_at = v_at, decided_by = p_approver,
      version = version + 1, updated_at = v_at
    WHERE id = p_request;
    PERFORM private.demo_v2_act_as((p_st ->> 'admin')::uuid);
  END IF;
  PERFORM private.demo_v2_audit(
    s, p_approver, 'committee', 'vendor.request.approve', 'vendor_purchase_request',
    p_request::text, v_at,
    pg_catalog.jsonb_build_object('approvals', v_count, 'approvals_required', 2)
  );
END;
$$;

-- Work order with a confirmed itemised line set. p_lines items:
-- {kind, description, unit, qty (thousandths), amount (paise)}.
CREATE FUNCTION private.demo_v2_finance_wo(
  p_st jsonb, p_d0 date, p_request uuid, p_vendor uuid, p_description text,
  p_issued_ago integer, p_due_ago integer, p_lines jsonb
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
#variable_conflict use_variable
DECLARE
  s uuid := (p_st ->> 's')::uuid;
  v_admin uuid := (p_st ->> 'admin')::uuid;
  v_id uuid := extensions.gen_random_uuid();
  v_set uuid := extensions.gen_random_uuid();
  v_issued date := p_d0 - p_issued_ago;
  v_at timestamptz := private.demo_v2_at(p_d0, p_issued_ago, time '12:30');
  v_year integer := EXTRACT(year FROM p_d0 - p_issued_ago)::integer;
  v_seq integer;
  v_total bigint;
  v_row public.vendor_work_orders;
BEGIN
  SELECT COALESCE(max(sequence), 0) + 1 INTO v_seq FROM public.vendor_work_orders
  WHERE society_id = s AND order_year = v_year;
  SELECT sum((l ->> 'amount')::bigint) INTO v_total
  FROM pg_catalog.jsonb_array_elements(p_lines) AS l;
  INSERT INTO public.vendor_work_orders (
    id, society_id, number, order_year, sequence, purchase_request_id, vendor_id,
    description, value_paise, issued_on, due_on, status, client_request_id,
    created_at, created_by, updated_at, updated_by
  )
  VALUES (
    v_id, s, 'WO-' || v_year || '-' || pg_catalog.lpad(v_seq::text, 4, '0'), v_year,
    v_seq, p_request, p_vendor, p_description, v_total, v_issued,
    p_d0 - p_due_ago, 'issued', extensions.gen_random_uuid(), v_at, v_admin, v_at,
    v_admin
  )
  RETURNING * INTO v_row;
  PERFORM private.demo_v2_audit(
    s, v_admin, 'admin', 'vendor.work_order.create', 'vendor_work_order',
    v_id::text, v_at, to_jsonb(v_row) - 'client_request_id'
  );
  INSERT INTO public.vendor_order_line_sets (
    id, society_id, work_order_id, revision, state, confirmed_at, confirmed_by,
    created_at, created_by, client_request_id
  )
  VALUES (
    v_set, s, v_id, 1, 'confirmed', v_at + interval '40 minutes', v_admin, v_at,
    v_admin, extensions.gen_random_uuid()
  );
  INSERT INTO public.vendor_order_lines (
    society_id, line_set_id, ordinal, kind, description, unit,
    quantity_thousandths, amount_paise
  )
  SELECT s, v_set, l.n::integer, l.v ->> 'kind', l.v ->> 'description', l.v ->> 'unit',
    (l.v ->> 'qty')::integer, (l.v ->> 'amount')::bigint
  FROM pg_catalog.jsonb_array_elements(p_lines) WITH ORDINALITY AS l(v, n);
  PERFORM private.demo_v2_audit(
    s, v_admin, 'admin', 'vendor.order_lines_save', 'vendor_order_line_set',
    v_set::text, v_at + interval '25 minutes',
    pg_catalog.jsonb_build_object(
      'work_order_id', v_id, 'line_count', pg_catalog.jsonb_array_length(p_lines),
      'total_paise', v_total
    )
  );
  PERFORM private.demo_v2_audit(
    s, v_admin, 'admin', 'vendor.order_lines_confirm', 'vendor_order_line_set',
    v_set::text, v_at + interval '40 minutes',
    pg_catalog.jsonb_build_object('work_order_id', v_id, 'total_paise', v_total)
  );
  RETURN v_id;
END;
$$;

CREATE FUNCTION private.demo_v2_finance_wo_status(
  p_st jsonb, p_d0 date, p_order uuid, p_status text, p_ago integer
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
#variable_conflict use_variable
DECLARE
  v_old text;
  v_done date := CASE WHEN p_status = 'completed' THEN p_d0 - p_ago END;
  v_at timestamptz := private.demo_v2_at(p_d0, p_ago, time '17:45');
BEGIN
  SELECT status INTO v_old FROM public.vendor_work_orders WHERE id = p_order;
  UPDATE public.vendor_work_orders
  SET status = p_status, completed_on = v_done, version = version + 1,
    updated_at = v_at
  WHERE id = p_order;
  PERFORM private.demo_v2_audit(
    (p_st ->> 's')::uuid, (p_st ->> 'admin')::uuid, 'admin',
    'vendor.work_order.status', 'vendor_work_order', p_order::text, v_at,
    pg_catalog.jsonb_build_object('status', p_status, 'completed_on', v_done),
    pg_catalog.jsonb_build_object('status', v_old)
  );
END;
$$;

CREATE FUNCTION private.demo_v2_finance_line(p_order uuid, p_ordinal integer)
RETURNS uuid
LANGUAGE sql
STABLE
SET search_path = ''
AS $$
  SELECT l.id FROM public.vendor_order_lines AS l
  JOIN public.vendor_order_line_sets AS ls ON ls.id = l.line_set_id
  WHERE ls.work_order_id = p_order AND l.ordinal = p_ordinal;
$$;

CREATE FUNCTION private.demo_v2_finance_goods(
  p_st jsonb, p_d0 date, p_line uuid, p_kind text, p_delivered integer,
  p_accepted integer, p_rejected integer, p_returned integer, p_parent uuid,
  p_reversal_of uuid, p_reason text, p_evidence text, p_ago integer
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
#variable_conflict use_variable
DECLARE
  v_id uuid := extensions.gen_random_uuid();
  v_at timestamptz := private.demo_v2_at(p_d0, p_ago, time '11:35');
BEGIN
  INSERT INTO public.vendor_receipt_events (
    id, society_id, line_id, event_kind, parent_event_id, reversal_of_event_id,
    delivered_thousandths, accepted_thousandths, rejected_thousandths,
    returned_thousandths, reason, evidence_reference, recorded_at, recorded_by,
    client_request_id
  )
  VALUES (
    v_id, (p_st ->> 's')::uuid, p_line, p_kind, p_parent, p_reversal_of,
    p_delivered, p_accepted, p_rejected, p_returned, p_reason, p_evidence, v_at,
    (p_st ->> 'admin')::uuid, extensions.gen_random_uuid()
  );
  PERFORM private.demo_v2_audit(
    (p_st ->> 's')::uuid, (p_st ->> 'admin')::uuid, 'admin',
    'vendor.receipt.' || p_kind, 'vendor_receipt_event', v_id::text, v_at,
    pg_catalog.jsonb_build_object(
      'line_id', p_line, 'event_kind', p_kind, 'delivered', p_delivered,
      'accepted', p_accepted, 'rejected', p_rejected, 'returned', p_returned,
      'parent_event_id', p_parent, 'reversal_of_event_id', p_reversal_of
    ),
    NULL, p_reason
  );
  RETURN v_id;
END;
$$;

CREATE FUNCTION private.demo_v2_finance_service(
  p_st jsonb, p_d0 date, p_line uuid, p_qty integer, p_evidence text,
  p_summary text, p_status text, p_reviewer uuid, p_reason text, p_ago integer
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
#variable_conflict use_variable
DECLARE
  s uuid := (p_st ->> 's')::uuid;
  v_admin uuid := (p_st ->> 'admin')::uuid;
  v_id uuid := extensions.gen_random_uuid();
  v_at timestamptz := private.demo_v2_at(p_d0, p_ago, time '16:00');
  v_rev timestamptz := CASE WHEN p_status <> 'pending'
    THEN private.demo_v2_at(p_d0, GREATEST(p_ago - 1, 0), time '10:20') END;
BEGIN
  INSERT INTO public.vendor_service_receipt_events (
    id, society_id, line_id, submitted_thousandths, evidence_reference, summary,
    status, submitted_at, submitted_by, reviewed_at, reviewed_by, review_reason,
    client_request_id
  )
  VALUES (
    v_id, s, p_line, p_qty, p_evidence, p_summary, p_status, v_at, v_admin, v_rev,
    CASE WHEN p_status <> 'pending' THEN p_reviewer END, p_reason,
    extensions.gen_random_uuid()
  );
  PERFORM private.demo_v2_audit(
    s, v_admin, 'admin', 'vendor.service_receipt_submit',
    'vendor_service_receipt_event', v_id::text, v_at,
    pg_catalog.jsonb_build_object('line_id', p_line, 'submitted_thousandths', p_qty)
  );
  IF p_status <> 'pending' THEN
    PERFORM private.demo_v2_audit(
      s, p_reviewer, 'admin', 'vendor.service_receipt_review',
      'vendor_service_receipt_event', v_id::text, v_rev,
      pg_catalog.jsonb_build_object(
        'decision', p_status, 'line_id', p_line, 'quantity_thousandths', p_qty
      ),
      NULL, p_reason
    );
  END IF;
  RETURN v_id;
END;
$$;

CREATE FUNCTION private.demo_v2_finance_bill(
  p_st jsonb, p_d0 date, p_vendor uuid, p_invoice text, p_ago integer,
  p_amount bigint, p_terms integer
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
#variable_conflict use_variable
DECLARE
  v_row public.vendor_bills;
  v_at timestamptz := private.demo_v2_at(p_d0, GREATEST(p_ago - 1, 0), time '12:15');
BEGIN
  INSERT INTO public.vendor_bills (
    society_id, vendor_id, invoice_number, invoice_date, amount_paise,
    effective_terms_days, due_date, client_request_id, created_at, created_by,
    updated_at, updated_by
  )
  VALUES (
    (p_st ->> 's')::uuid, p_vendor, p_invoice, p_d0 - p_ago, p_amount, p_terms,
    p_d0 - p_ago + p_terms, extensions.gen_random_uuid(), v_at,
    (p_st ->> 'admin')::uuid, v_at, (p_st ->> 'admin')::uuid
  )
  RETURNING * INTO v_row;
  PERFORM private.demo_v2_audit(
    (p_st ->> 's')::uuid, (p_st ->> 'admin')::uuid, 'admin', 'vendor.bill.create',
    'vendor_bill', v_row.id::text, v_at, to_jsonb(v_row) - 'client_request_id'
  );
  RETURN v_row.id;
END;
$$;

-- Saves a confirmed invoice split using the app's own comparison builder.
-- p_allocations uses the RPC input shape (kind, lineId, quantityThousandths...).
CREATE FUNCTION private.demo_v2_finance_split(
  p_st jsonb, p_d0 date, p_bill uuid, p_allocations jsonb, p_ago integer
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
#variable_conflict use_variable
DECLARE
  s uuid := (p_st ->> 's')::uuid;
  v_admin uuid := (p_st ->> 'admin')::uuid;
  v_id uuid := extensions.gen_random_uuid();
  v_bill public.vendor_bills;
  v_result jsonb;
  v_at timestamptz := private.demo_v2_at(p_d0, p_ago, time '14:40');
BEGIN
  SELECT * INTO v_bill FROM public.vendor_bills WHERE id = p_bill;
  v_result := private.vendor_invoice_build(s, p_bill, v_bill.version, p_allocations, NULL);
  INSERT INTO public.vendor_invoice_split_sets (
    id, society_id, bill_id, vendor_id, revision, state, bill_version,
    total_paise, has_differences, comparison, allocations, client_request_id,
    created_at, created_by
  )
  VALUES (
    v_id, s, p_bill, v_bill.vendor_id, 1, 'confirmed', v_bill.version,
    v_bill.amount_paise, (v_result ->> 'has_differences')::boolean,
    v_result || pg_catalog.jsonb_build_object(
      'split_set_id', v_id, 'state', 'confirmed', 'revision', 1),
    p_allocations, extensions.gen_random_uuid(), v_at, v_admin
  );
  INSERT INTO public.vendor_invoice_allocations (
    society_id, split_set_id, ordinal, kind, line_id, work_order_id,
    expected_order_version, expected_line_revision, description,
    quantity_thousandths, amount_paise
  )
  SELECT s, v_id, a.n::integer, a.v ->> 'kind', (a.v ->> 'lineId')::uuid,
    CASE WHEN a.v ->> 'kind' = 'order_line' THEN (r.v ->> 'work_order_id')::uuid END,
    (a.v ->> 'expectedOrderVersion')::integer, (a.v ->> 'expectedLineRevision')::integer,
    COALESCE(a.v ->> 'description', r.v ->> 'description'),
    (a.v ->> 'quantityThousandths')::integer, (a.v ->> 'amountPaise')::bigint
  FROM pg_catalog.jsonb_array_elements(p_allocations) WITH ORDINALITY AS a(v, n)
  JOIN pg_catalog.jsonb_array_elements(v_result -> 'allocations') WITH ORDINALITY AS r(v, n)
    ON r.n = a.n;
  PERFORM private.demo_v2_audit(
    s, v_admin, 'admin', 'vendor.invoice_split_save', 'vendor_invoice_split_set',
    v_id::text, v_at,
    pg_catalog.jsonb_build_object(
      'bill_id', p_bill, 'bill_version', v_bill.version, 'revision', 1,
      'total_paise', v_bill.amount_paise,
      'has_differences', (v_result ->> 'has_differences')::boolean
    )
  );
  RETURN v_id;
END;
$$;

CREATE FUNCTION private.demo_v2_finance_order_alloc(
  p_order uuid, p_ordinal integer, p_qty integer, p_amount bigint
)
RETURNS jsonb
LANGUAGE sql
STABLE
SET search_path = ''
AS $$
  SELECT pg_catalog.jsonb_build_object(
    'kind', 'order_line', 'lineId', l.id, 'quantityThousandths', p_qty,
    'amountPaise', p_amount, 'expectedOrderVersion', wo.version,
    'expectedLineRevision', ls.revision
  )
  FROM public.vendor_order_lines AS l
  JOIN public.vendor_order_line_sets AS ls ON ls.id = l.line_set_id
  JOIN public.vendor_work_orders AS wo ON wo.id = ls.work_order_id
  WHERE wo.id = p_order AND l.ordinal = p_ordinal;
$$;

-- Pays a bill: a posted expense from the bank plus the bill-payment link.
CREATE FUNCTION private.demo_v2_finance_pay(
  p_st jsonb, p_d0 date, p_bill uuid, p_category text, p_description text,
  p_ago integer, p_amount bigint DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
#variable_conflict use_variable
DECLARE
  s uuid := (p_st ->> 's')::uuid;
  v_bill public.vendor_bills;
  v_vendor text;
  v_expense uuid;
  v_entry uuid;
  v_payment uuid := extensions.gen_random_uuid();
  v_amount bigint;
  v_at timestamptz := private.demo_v2_at(p_d0, p_ago, time '19:30');
BEGIN
  SELECT * INTO v_bill FROM public.vendor_bills WHERE id = p_bill;
  SELECT name INTO v_vendor FROM public.vendors WHERE id = v_bill.vendor_id;
  v_amount := COALESCE(p_amount, v_bill.amount_paise);
  v_expense := private.demo_v2_finance_expense(
    s, p_d0, (p_st ->> 'bank')::uuid, (p_st ->> ('cat_' || p_category))::uuid,
    p_d0 - p_ago, v_vendor, v_amount, 'bank', v_bill.invoice_number, p_description,
    'posted', (p_st ->> 'admin')::uuid,
    CASE WHEN v_amount >= 2500000 THEN (p_st ->> 'suresh')::uuid END
  );
  v_entry := private.demo_v2_finance_entry_of(v_expense);
  IF NOT private.demo_v2_finance_resettable('vendor_bill_payments') THEN
    RETURN v_entry;
  END IF;
  INSERT INTO public.vendor_bill_payments (
    id, society_id, bill_id, entry_id, amount_paise, client_request_id,
    created_at, created_by
  )
  VALUES (
    v_payment, s, p_bill, v_entry, v_amount, extensions.gen_random_uuid(),
    v_at + interval '1 day', (p_st ->> 'admin')::uuid
  );
  PERFORM private.demo_v2_audit(
    s, (p_st ->> 'admin')::uuid, 'admin', 'vendor.bill.payment_link', 'vendor_bill',
    p_bill::text, v_at + interval '1 day',
    pg_catalog.jsonb_build_object(
      'payment_id', v_payment, 'entry_id', v_entry, 'amount_paise', v_amount
    )
  );
  RETURN v_entry;
END;
$$;

CREATE FUNCTION private.demo_v2_finance_vendor_flow(p_ctx jsonb, p_d0 date, p_st jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
#variable_conflict use_variable
DECLARE
  s uuid := (p_st ->> 's')::uuid;
  v_admin uuid := (p_st ->> 'admin')::uuid;
  v_deepa uuid := (p_st ->> 'deepa')::uuid;
  v_harish uuid := (p_st ->> 'harish')::uuid;
  v_suresh uuid := (p_st ->> 'suresh')::uuid;
  v_hs date := (p_st ->> 'hs')::date;
  v_m0 date := pg_catalog.date_trunc('month', p_d0)::date;
  vd_lift uuid := private.demo_v2_finance_vendor(p_ctx, 'lift');
  vd_elec uuid := private.demo_v2_finance_vendor(p_ctx, 'electrical');
  vd_water uuid := private.demo_v2_finance_vendor(p_ctx, 'water');
  vd_garden uuid := private.demo_v2_finance_vendor(p_ctx, 'garden');
  vd_sg uuid := private.demo_v2_finance_vendor(p_ctx, 'security');
  vd_hk uuid := private.demo_v2_finance_vendor(p_ctx, 'housekeeping');
  vd_plumb uuid := private.demo_v2_finance_vendor(p_ctx, 'plumbing');
  vd_hvac uuid := private.demo_v2_finance_vendor(p_ctx, 'hvac');
  vd_pest uuid := private.demo_v2_finance_vendor(p_ctx, 'pest');
  vd_fire uuid := private.demo_v2_finance_vendor(p_ctx, 'fire');
  vd_pool uuid := private.demo_v2_finance_vendor(p_ctx, 'pool');
  vd_paint uuid := private.demo_v2_finance_vendor(p_ctx, 'painting');
  vd_quick uuid := private.demo_v2_finance_vendor(p_ctx, 'quickfix');
  pr uuid;
  q uuid;
  q2 uuid;
  wo uuid;
  bill uuid;
  ev uuid;
  ev2 uuid;
  v_set uuid;
  v_entry uuid;
  v_pay uuid;
  v_c1 uuid := extensions.gen_random_uuid();
  v_c2 uuid := extensions.gen_random_uuid();
  v_garden uuid := extensions.gen_random_uuid();
  v_row public.vendor_contracts;
  v_old public.vendor_contracts;
  v_check public.vendor_staff_day_checks;
  v_out jsonb := p_st;
  i integer;
BEGIN
  -- PR10: sump and overhead tank re-lining (feeds the completed major work).
  pr := private.demo_v2_finance_pr(p_st, p_d0, 'Sump and overhead tank re-lining',
    'Epoxy re-lining of the 2 lakh litre sump and three overhead tanks after the leak survey.',
    'Civil', 38000000, 430);
  q := private.demo_v2_finance_quote(p_st, p_d0, pr, vd_paint, 36000000,
    'Food-grade epoxy, 2 coats, 10-year warranty', 428);
  PERFORM private.demo_v2_finance_quote(p_st, p_d0, pr, vd_plumb, 39500000, 'Includes tank cleaning', 427);
  PERFORM private.demo_v2_finance_quote(p_st, p_d0, pr, vd_water, 41000000, NULL, 425);
  PERFORM private.demo_v2_finance_pr_submit(p_st, p_d0, pr, q, 424);
  PERFORM private.demo_v2_finance_pr_approve(p_st, p_d0, pr, v_harish, 423);
  PERFORM private.demo_v2_finance_pr_approve(p_st, p_d0, pr, v_suresh, 422);
  wo := private.demo_v2_finance_wo(p_st, p_d0, pr, vd_paint,
    'Epoxy re-lining of sump and overhead tanks, Towers A to C', 420, 395,
    pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object(
      'kind', 'service', 'description', 'Tank re-lining, sump and 3 overhead tanks',
      'unit', 'job', 'qty', 1000, 'amount', 36000000)));
  PERFORM private.demo_v2_finance_wo_status(p_st, p_d0, wo, 'in_progress', 412);
  PERFORM private.demo_v2_finance_service(p_st, p_d0, private.demo_v2_finance_line(wo, 1),
    1000, 'Handover note HN-0418', 'All four tanks re-lined and water-tested for 48 hours.',
    'accepted', v_admin, NULL, 399);
  PERFORM private.demo_v2_finance_wo_status(p_st, p_d0, wo, 'completed', 398);
  bill := private.demo_v2_finance_bill(p_st, p_d0, vd_paint, 'OMS/TR/118', 397, 36000000, 30);
  PERFORM private.demo_v2_finance_split(p_st, p_d0, bill, pg_catalog.jsonb_build_array(
    private.demo_v2_finance_order_alloc(wo, 1, 1000, 36000000)), 396);
  v_entry := private.demo_v2_finance_pay(p_st, p_d0, bill, 'Repairs',
    'Tank re-lining, final bill', 380);
  v_out := v_out || pg_catalog.jsonb_build_object('pr_tank', pr, 'wo_tank', wo,
    'entry_tank', v_entry, 'quote_tank', q);

  -- PR1: booster pump, fully closed and paid.
  pr := private.demo_v2_finance_pr(p_st, p_d0, 'Replace Tower B booster pump',
    'The 2 HP booster pump on the Tower B terrace line has failed twice this quarter.',
    'Plumbing', 6200000, 150);
  q := private.demo_v2_finance_quote(p_st, p_d0, pr, vd_plumb, 5850000,
    'Grundfos 2 HP with installation', 149);
  PERFORM private.demo_v2_finance_quote(p_st, p_d0, pr, vd_elec, 6400000, NULL, 148);
  PERFORM private.demo_v2_finance_quote(p_st, p_d0, pr, vd_water, 7100000, 'Kirloskar pump', 148);
  PERFORM private.demo_v2_finance_pr_submit(p_st, p_d0, pr, q, 146);
  PERFORM private.demo_v2_finance_pr_approve(p_st, p_d0, pr, v_harish, 145);
  PERFORM private.demo_v2_finance_pr_approve(p_st, p_d0, pr, v_suresh, 144);
  wo := private.demo_v2_finance_wo(p_st, p_d0, pr, vd_plumb,
    'Supply and install a 2 HP booster pump on the Tower B terrace line', 143, 128,
    '[{"kind":"goods","description":"Grundfos booster pump, 2 HP","unit":"no","qty":1000,"amount":4600000},
      {"kind":"service","description":"Removal, installation and commissioning","unit":"job","qty":1000,"amount":1250000}]'::jsonb);
  PERFORM private.demo_v2_finance_goods(p_st, p_d0, private.demo_v2_finance_line(wo, 1),
    'goods_delivery', 1000, 1000, 0, 0, NULL, NULL, NULL, 'DC-FR-5512', 130);
  PERFORM private.demo_v2_finance_service(p_st, p_d0, private.demo_v2_finance_line(wo, 2),
    1000, 'Job card FR-JC-2291', 'Old pump removed, new pump installed and pressure tested.',
    'accepted', v_admin, NULL, 125);
  PERFORM private.demo_v2_finance_wo_status(p_st, p_d0, wo, 'completed', 124);
  bill := private.demo_v2_finance_bill(p_st, p_d0, vd_plumb, 'FR/INV/2291', 124, 5850000, 7);
  PERFORM private.demo_v2_finance_split(p_st, p_d0, bill, pg_catalog.jsonb_build_array(
    private.demo_v2_finance_order_alloc(wo, 1, 1000, 4600000),
    private.demo_v2_finance_order_alloc(wo, 2, 1000, 1250000)), 123);
  v_entry := private.demo_v2_finance_pay(p_st, p_d0, bill, 'Repairs',
    'Tower B booster pump replacement', 118);

  -- PR2: clubhouse AC service; the bill over-charges gas and stays disputed.
  pr := private.demo_v2_finance_pr(p_st, p_d0, 'Clubhouse AC service and gas top-up',
    'Four cassette units in the clubhouse hall are not cooling.', 'HVAC', 4200000, 95);
  q := private.demo_v2_finance_quote(p_st, p_d0, pr, vd_hvac, 4130000, NULL, 94);
  PERFORM private.demo_v2_finance_pr_submit(p_st, p_d0, pr, q, 92);
  PERFORM private.demo_v2_finance_pr_approve(p_st, p_d0, pr, v_harish, 91);
  PERFORM private.demo_v2_finance_pr_approve(p_st, p_d0, pr, v_deepa, 90);
  wo := private.demo_v2_finance_wo(p_st, p_d0, pr, vd_hvac,
    'Service four clubhouse cassette ACs and top up R32 gas', 88, 80,
    '[{"kind":"service","description":"Cassette AC deep service","unit":"unit","qty":4000,"amount":1680000},
      {"kind":"goods","description":"R32 refrigerant gas","unit":"kg","qty":4000,"amount":2450000}]'::jsonb);
  PERFORM private.demo_v2_finance_goods(p_st, p_d0, private.demo_v2_finance_line(wo, 2),
    'goods_delivery', 4000, 4000, 0, 0, NULL, NULL, NULL, 'Gas cylinder tag CB-R32-77', 82);
  PERFORM private.demo_v2_finance_service(p_st, p_d0, private.demo_v2_finance_line(wo, 1),
    4000, 'Service report CB-SR-1187', 'All four units serviced; outlet temperature 12 degrees.',
    'accepted', v_admin, NULL, 82);
  PERFORM private.demo_v2_finance_wo_status(p_st, p_d0, wo, 'completed', 81);
  bill := private.demo_v2_finance_bill(p_st, p_d0, vd_hvac, 'CB/1187', 80, 4690000, 30);
  PERFORM private.demo_v2_finance_split(p_st, p_d0, bill, pg_catalog.jsonb_build_array(
    private.demo_v2_finance_order_alloc(wo, 1, 4000, 1680000),
    private.demo_v2_finance_order_alloc(wo, 2, 5000, 2950000),
    '{"kind":"non_order","description":"Transport and ladder hire","amountPaise":60000}'::jsonb), 78);
  q2 := private.demo_v2_finance_bill(p_st, p_d0, vd_hvac, 'CB-1187', 79, 4690000, 30);
  UPDATE public.vendor_bills
  SET cancelled_at = private.demo_v2_at(p_d0, 78, time '12:00'), cancelled_by = v_admin,
    cancel_reason = 'Duplicate of CB/1187 sent again by email.', version = version + 1
  WHERE id = q2;
  PERFORM private.demo_v2_audit(s, v_admin, 'admin', 'vendor.bill.cancel', 'vendor_bill',
    q2::text, private.demo_v2_at(p_d0, 78, time '12:00'), '{"cancelled":true}'::jsonb,
    '{"cancelled":false}'::jsonb, 'Duplicate of CB/1187 sent again by email.');
  PERFORM private.demo_v2_audit(s, v_admin, 'admin', 'vendor.rating.save', 'vendor',
    vd_hvac::text, private.demo_v2_at(p_d0, 77, time '18:00'),
    '{"stars":2,"has_comment":true}'::jsonb);
  INSERT INTO public.vendor_ratings (society_id, vendor_id, rater_id, stars, comment, created_at, updated_at)
  VALUES (s, vd_hvac, v_admin, 2,
    'Billed 5 kg of gas against 4 kg delivered. Bill on hold until corrected.',
    private.demo_v2_at(p_d0, 77, time '18:00'), private.demo_v2_at(p_d0, 77, time '18:00'));

  -- PR3: fire extinguisher refills with a rejection, return and reversal.
  pr := private.demo_v2_finance_pr(p_st, p_d0, 'Annual refill of fire extinguishers',
    'Refill and pressure-test the 24 ABC extinguishers across the three towers.',
    'Fire safety', 3600000, 75);
  q := private.demo_v2_finance_quote(p_st, p_d0, pr, vd_fire, 3480000, 'Rs 1,450 per cylinder', 74);
  PERFORM private.demo_v2_finance_pr_submit(p_st, p_d0, pr, q, 73);
  PERFORM private.demo_v2_finance_pr_approve(p_st, p_d0, pr, v_suresh, 72);
  PERFORM private.demo_v2_finance_pr_approve(p_st, p_d0, pr, v_harish, 71);
  wo := private.demo_v2_finance_wo(p_st, p_d0, pr, vd_fire,
    'Refill and pressure-test 24 ABC extinguishers (6 kg)', 70, 55,
    '[{"kind":"goods","description":"ABC extinguisher refill, 6 kg","unit":"no","qty":24000,"amount":3480000}]'::jsonb);
  ev := private.demo_v2_finance_goods(p_st, p_d0, private.demo_v2_finance_line(wo, 1),
    'goods_delivery', 24000, 22000, 2000, 0, NULL, NULL,
    'Two cylinders showed pressure outside the green band.', 'DC-FS-3321', 60);
  PERFORM private.demo_v2_finance_goods(p_st, p_d0, private.demo_v2_finance_line(wo, 1),
    'goods_return', 0, 0, 0, 2000, ev, NULL,
    'Returned for re-filling: gauge outside the green band.', 'Gate pass GP-3321', 58);
  PERFORM private.demo_v2_finance_goods(p_st, p_d0, private.demo_v2_finance_line(wo, 1),
    'goods_delivery', 2000, 2000, 0, 0, NULL, NULL, NULL, 'DC-FS-3340', 50);
  ev2 := private.demo_v2_finance_goods(p_st, p_d0, private.demo_v2_finance_line(wo, 1),
    'goods_delivery', 2000, 2000, 0, 0, NULL, NULL, NULL, 'DC-FS-3340', 49);
  PERFORM private.demo_v2_finance_goods(p_st, p_d0, private.demo_v2_finance_line(wo, 1),
    'reversal', 0, 0, 0, 0, NULL, ev2,
    'Recorded twice; these are the same two cylinders as DC-FS-3340.', NULL, 48);
  PERFORM private.demo_v2_finance_wo_status(p_st, p_d0, wo, 'completed', 50);
  bill := private.demo_v2_finance_bill(p_st, p_d0, vd_fire, 'FS/7781', 47, 3540000, 45);
  v_set := private.demo_v2_finance_split(p_st, p_d0, bill, pg_catalog.jsonb_build_array(
    private.demo_v2_finance_order_alloc(wo, 1, 24000, 3540000)), 46);
  ev := extensions.gen_random_uuid();
  INSERT INTO public.vendor_invoice_match_reviews (
    id, society_id, bill_id, split_set_id, basis, reason, evidence_reference,
    client_request_id, created_at, created_by
  )
  VALUES (
    ev, s, bill, v_set, private.vendor_invoice_match_basis(s, v_set),
    'FireSafe added Rs 25 per cylinder for new tamper seals; the committee accepted the revised rate.',
    'FireSafe email dated ' || pg_catalog.to_char(p_d0 - 46, 'DD Mon YYYY'),
    extensions.gen_random_uuid(), private.demo_v2_at(p_d0, 45, time '11:00'), v_admin
  );
  PERFORM private.demo_v2_audit(s, v_admin, 'admin', 'vendor.invoice_difference_resolve',
    'vendor_invoice_match_review', ev::text, private.demo_v2_at(p_d0, 45, time '11:00'),
    pg_catalog.jsonb_build_object('bill_id', bill, 'split_set_id', v_set,
      'evidence_reference', 'FireSafe email dated ' || pg_catalog.to_char(p_d0 - 46, 'DD Mon YYYY')),
    NULL, 'FireSafe added Rs 25 per cylinder for new tamper seals; the committee accepted the revised rate.');
  -- Linked to the wrong bank entry first, then unlinked and paid properly.
  IF private.demo_v2_finance_resettable('vendor_bill_payments') THEN
  v_pay := extensions.gen_random_uuid();
  SELECT id INTO v_entry FROM public.expense_book_entries
  WHERE society_id = s AND source = 'expense' AND counterparty = (
      SELECT name FROM public.vendors WHERE id = vd_water)
    AND entry_date < p_d0 - 45
  ORDER BY entry_date DESC LIMIT 1;
  INSERT INTO public.vendor_bill_payments (
    id, society_id, bill_id, entry_id, amount_paise, client_request_id, created_at, created_by
  )
  VALUES (v_pay, s, bill, v_entry, 2800000, extensions.gen_random_uuid(),
    private.demo_v2_at(p_d0, 44, time '10:00'), v_admin);
  PERFORM private.demo_v2_audit(s, v_admin, 'admin', 'vendor.bill.payment_link', 'vendor_bill',
    bill::text, private.demo_v2_at(p_d0, 44, time '10:00'),
    pg_catalog.jsonb_build_object('payment_id', v_pay, 'entry_id', v_entry, 'amount_paise', 2800000));
  UPDATE public.vendor_bill_payments
  SET unlinked_at = private.demo_v2_at(p_d0, 44, time '15:30'), unlinked_by = v_admin,
    unlink_reason = 'Linked to the AquaPure STP payment by mistake.'
  WHERE id = v_pay;
  PERFORM private.demo_v2_audit(s, v_admin, 'admin', 'vendor.bill.payment_unlink', 'vendor_bill',
    bill::text, private.demo_v2_at(p_d0, 44, time '15:30'), NULL,
    pg_catalog.jsonb_build_object('payment_id', v_pay, 'entry_id', v_entry, 'amount_paise', 2800000),
    'Linked to the AquaPure STP payment by mistake.');
  END IF;
  PERFORM private.demo_v2_finance_pay(p_st, p_d0, bill, 'AMC', 'Fire extinguisher refills', 40);

  -- PR4: parking markings, waiting for the second approval.
  pr := private.demo_v2_finance_pr(p_st, p_d0, 'Repaint basement parking markings',
    'Bay numbers and arrows in both basements have faded; residents park across bays.',
    'Civil', 4500000, 20);
  q := private.demo_v2_finance_quote(p_st, p_d0, pr, vd_paint, 4400000,
    'Road-marking paint, 186 bays and arrows', 19);
  q2 := private.demo_v2_finance_quote(p_st, p_d0, pr, vd_quick, 3950000, NULL, 19);
  UPDATE public.vendor_quotes
  SET removed_at = private.demo_v2_at(p_d0, 18, time '10:00'), removed_by = v_admin
  WHERE id = q2;
  PERFORM private.demo_v2_audit(s, v_admin, 'admin', 'vendor.quote.remove', 'vendor_quote',
    q2::text, private.demo_v2_at(p_d0, 18, time '10:00'),
    pg_catalog.jsonb_build_object('request_id', pr, 'vendor_id', vd_quick));
  PERFORM private.demo_v2_finance_pr_submit(p_st, p_d0, pr, q, 17);
  PERFORM private.demo_v2_finance_pr_approve(p_st, p_d0, pr, v_harish, 15);

  -- PR5: pool filter replacement, rejected.
  pr := private.demo_v2_finance_pr(p_st, p_d0, 'Replace swimming pool sand filter and pump',
    'Pool water turns cloudy within two days of cleaning.', 'Pool', 12000000, 60);
  q := private.demo_v2_finance_quote(p_st, p_d0, pr, vd_pool, 11200000, NULL, 59);
  PERFORM private.demo_v2_finance_quote(p_st, p_d0, pr, vd_water, 12400000, NULL, 59);
  PERFORM private.demo_v2_finance_quote(p_st, p_d0, pr, vd_plumb, 11900000, NULL, 58);
  PERFORM private.demo_v2_finance_pr_submit(p_st, p_d0, pr, q, 57);
  PERFORM private.demo_v2_finance_pr_approve(p_st, p_d0, pr, v_harish, 56);
  PERFORM private.demo_v2_act_as(v_suresh);
  UPDATE public.vendor_purchase_requests
  SET status = 'rejected', decided_at = private.demo_v2_at(p_d0, 55, time '21:00'),
    decided_by = v_suresh, version = version + 1,
    rejection_reason = 'The pump is still under warranty; ask BlueWave to service it under the AMC.'
  WHERE id = pr;
  PERFORM private.demo_v2_act_as(v_admin);
  PERFORM private.demo_v2_audit(s, v_suresh, 'committee', 'vendor.request.reject',
    'vendor_purchase_request', pr::text, private.demo_v2_at(p_d0, 55, time '21:00'),
    '{"status":"rejected"}'::jsonb, NULL,
    'The pump is still under warranty; ask BlueWave to service it under the AMC.');

  -- PR6: CCTV additions, cancelled before submission.
  pr := private.demo_v2_finance_pr(p_st, p_d0, 'Add six CCTV cameras at the rear gate',
    NULL, 'Security', 8000000, 110);
  PERFORM private.demo_v2_finance_quote(p_st, p_d0, pr, vd_elec, 7800000, '6 IP cameras with NVR', 108);
  UPDATE public.vendor_purchase_requests
  SET status = 'cancelled', cancelled_at = private.demo_v2_at(p_d0, 100, time '12:00'),
    cancelled_by = v_admin, version = version + 1,
    cancel_reason = 'Covered by the security agency''s renewed contract.'
  WHERE id = pr;
  PERFORM private.demo_v2_audit(s, v_admin, 'admin', 'vendor.request.cancel',
    'vendor_purchase_request', pr::text, private.demo_v2_at(p_d0, 100, time '12:00'),
    '{"previous_status":"draft"}'::jsonb, NULL,
    'Covered by the security agency''s renewed contract.');

  -- PR7: draft idea.
  PERFORM private.demo_v2_finance_pr(p_st, p_d0, 'Solar water heater for the clubhouse showers',
    'Replace the electric geysers in the clubhouse changing rooms.', 'Electrical', 9500000, 12);

  -- PR8: lift ropes, single OEM quote with override; work under way.
  pr := private.demo_v2_finance_pr(p_st, p_d0, 'Replace hoist ropes, Tower B lift 2',
    'Rope wear flagged in the last two AMC visits.', 'Lifts', 24000000, 40);
  q := private.demo_v2_finance_quote(p_st, p_d0, pr, vd_lift, 24000000, 'OEM ropes with load test', 39);
  PERFORM private.demo_v2_finance_pr_submit(p_st, p_d0, pr, q, 37,
    'Only the lift maker''s authorised agency can replace ropes under the AMC terms.');
  PERFORM private.demo_v2_finance_pr_approve(p_st, p_d0, pr, v_harish, 36);
  PERFORM private.demo_v2_finance_pr_approve(p_st, p_d0, pr, v_suresh, 35);
  wo := private.demo_v2_finance_wo(p_st, p_d0, pr, vd_lift,
    'Replace six hoist ropes on Tower B lift 2 and load test', 33, -5,
    '[{"kind":"goods","description":"Steel hoist rope, 10 mm","unit":"no","qty":6000,"amount":16800000},
      {"kind":"service","description":"Rope replacement and load test","unit":"job","qty":1000,"amount":7200000}]'::jsonb);
  PERFORM private.demo_v2_finance_wo_status(p_st, p_d0, wo, 'in_progress', 32);
  PERFORM private.demo_v2_finance_goods(p_st, p_d0, private.demo_v2_finance_line(wo, 1),
    'goods_delivery', 6000, 6000, 0, 0, NULL, NULL, NULL, 'DC-SSL-0917', 25);
  PERFORM private.demo_v2_finance_service(p_st, p_d0, private.demo_v2_finance_line(wo, 2),
    1000, 'Load test certificate LT-2291', 'Ropes replaced; 125% load test passed.',
    'pending', NULL, NULL, 3);

  -- PR9: terrace waterproofing, ordered through Major works.
  pr := private.demo_v2_finance_pr(p_st, p_d0, 'Terrace waterproofing and repainting, Towers A and B',
    'General body approved the work; three bids compared in Major works.', 'Civil',
    184000000, 125);
  q := private.demo_v2_finance_quote(p_st, p_d0, pr, vd_paint, 184000000,
    'APP membrane, parapet repainting, 7-year warranty', 124);
  PERFORM private.demo_v2_finance_pr_submit(p_st, p_d0, pr, q, 123,
    'Three bids were compared in Major works; only Om Sai is a registered vendor.');
  PERFORM private.demo_v2_finance_pr_approve(p_st, p_d0, pr, v_harish, 122);
  PERFORM private.demo_v2_finance_pr_approve(p_st, p_d0, pr, v_suresh, 121);
  wo := private.demo_v2_finance_wo(p_st, p_d0, pr, vd_paint,
    'Terrace waterproofing (APP membrane) and parapet repainting, Towers A and B', 100, -40,
    '[{"kind":"service","description":"APP membrane waterproofing, Tower A and B terraces","unit":"sq m","qty":2600000,"amount":143000000},
      {"kind":"service","description":"Parapet and headroom repainting","unit":"lot","qty":1000,"amount":41000000}]'::jsonb);
  PERFORM private.demo_v2_finance_wo_status(p_st, p_d0, wo, 'in_progress', 98);
  PERFORM private.demo_v2_finance_service(p_st, p_d0, private.demo_v2_finance_line(wo, 1),
    1040000, 'Measurement sheet MS-01', 'Tower A terrace membrane laid and flood-tested.',
    'accepted', v_admin, NULL, 45);
  PERFORM private.demo_v2_finance_service(p_st, p_d0, private.demo_v2_finance_line(wo, 1),
    300000, 'Measurement sheet MS-02', 'Tower B duct area membrane.',
    'rejected', v_admin, 'Membrane overlap at the Tower B duct is short; recheck after rework.', 10);
  bill := private.demo_v2_finance_bill(p_st, p_d0, vd_paint, 'OMS/RA-01', 43, 57200000, 30);
  PERFORM private.demo_v2_finance_split(p_st, p_d0, bill, pg_catalog.jsonb_build_array(
    private.demo_v2_finance_order_alloc(wo, 1, 1040000, 57200000)), 42);
  v_entry := private.demo_v2_finance_pay(p_st, p_d0, bill, 'Repairs',
    'Terrace waterproofing, running bill 1', 30);
  v_out := v_out || pg_catalog.jsonb_build_object('pr_terrace', pr, 'wo_terrace', wo,
    'entry_terrace', v_entry, 'quote_terrace', q);

  -- Contracts: security renewed, garden terminated, the AMCs running.
  INSERT INTO public.vendor_contracts (
    id, society_id, vendor_id, scope, start_date, end_date, annual_value_paise,
    payment_frequency, auto_renew, notice_days, default_sanctioned_days,
    deduction_per_day_paise, predecessor_id, attendance_comparison_basis,
    client_request_id, created_at, created_by, updated_at, updated_by
  )
  VALUES
    (v_c1, s, vd_sg, '9 guards and 1 supervisor, three shifts, both gates and basements',
     v_hs, (v_hs + interval '12 months')::date - 1, 174000000, 'monthly', false, 60, 30,
     483300, NULL, 'worker_day', extensions.gen_random_uuid(),
     private.demo_v2_finance_ts(p_d0, v_hs - 6, time '11:00'), v_admin,
     private.demo_v2_finance_ts(p_d0, v_hs - 6, time '11:00'), v_admin),
    (v_c2, s, vd_sg, '9 guards and 1 supervisor, three shifts, both gates and basements; adds rear-gate CCTV monitoring',
     (v_hs + interval '12 months')::date, (v_hs + interval '36 months')::date - 1, 182400000,
     'monthly', false, 60, 30, 506700, v_c1, 'worker_day', extensions.gen_random_uuid(),
     private.demo_v2_finance_ts(p_d0, (v_hs + interval '12 months')::date - 9, time '11:00'), v_admin,
     private.demo_v2_finance_ts(p_d0, (v_hs + interval '12 months')::date - 9, time '11:00'), v_admin),
    (v_garden, s, vd_garden, 'Lawn, hedges and potted plants; two gardeners six days a week',
     v_hs, (v_hs + interval '24 months')::date - 1, 19200000, 'monthly', false, 30, NULL, NULL,
     NULL, 'worker_day', extensions.gen_random_uuid(),
     private.demo_v2_finance_ts(p_d0, v_hs - 6, time '11:20'), v_admin,
     private.demo_v2_finance_ts(p_d0, v_hs - 6, time '11:20'), v_admin),
    (extensions.gen_random_uuid(), s, vd_hk, 'Common-area housekeeping, 6 staff, consumables included',
     v_hs, (v_hs + interval '36 months')::date - 1, 100800000, 'monthly', true, 30, 26, NULL,
     NULL, 'worker_day', extensions.gen_random_uuid(),
     private.demo_v2_finance_ts(p_d0, v_hs - 5, time '11:00'), v_admin,
     private.demo_v2_finance_ts(p_d0, v_hs - 5, time '11:00'), v_admin),
    (extensions.gen_random_uuid(), s, vd_lift, 'Comprehensive AMC for 6 passenger lifts',
     (v_m0 - interval '11 months')::date, v_m0 + 30, 33600000, 'quarterly', true, 30, NULL, NULL,
     NULL, 'worker_day', extensions.gen_random_uuid(),
     private.demo_v2_finance_ts(p_d0, (v_m0 - interval '11 months')::date - 3, time '11:00'), v_admin,
     private.demo_v2_finance_ts(p_d0, (v_m0 - interval '11 months')::date - 3, time '11:00'), v_admin),
    (extensions.gen_random_uuid(), s, vd_water, 'STP and WTP operation with one operator on site',
     v_hs, (v_hs + interval '36 months')::date - 1, 33600000, 'monthly', true, 60, NULL, NULL,
     NULL, 'worker_day', extensions.gen_random_uuid(),
     private.demo_v2_finance_ts(p_d0, v_hs - 5, time '12:00'), v_admin,
     private.demo_v2_finance_ts(p_d0, v_hs - 5, time '12:00'), v_admin),
    (extensions.gen_random_uuid(), s, vd_fire, 'Fire alarm, hydrant and sprinkler AMC',
     v_hs, (v_hs + interval '36 months')::date - 1, 7600000, 'half_yearly', true, 30, NULL, NULL,
     NULL, 'worker_day', extensions.gen_random_uuid(),
     private.demo_v2_finance_ts(p_d0, v_hs - 4, time '11:00'), v_admin,
     private.demo_v2_finance_ts(p_d0, v_hs - 4, time '11:00'), v_admin),
    (extensions.gen_random_uuid(), s, vd_pest, 'Quarterly pest and rodent control',
     v_hs, (v_hs + interval '36 months')::date - 1, 5000000, 'quarterly', true, 15, NULL, NULL,
     NULL, 'worker_day', extensions.gen_random_uuid(),
     private.demo_v2_finance_ts(p_d0, v_hs - 4, time '12:00'), v_admin,
     private.demo_v2_finance_ts(p_d0, v_hs - 4, time '12:00'), v_admin),
    (extensions.gen_random_uuid(), s, vd_pool, 'Pool cleaning, chemicals and lifeguard visits',
     v_hs, (v_hs + interval '36 months')::date - 1, 17400000, 'monthly', true, 30, NULL, NULL,
     NULL, 'worker_day', extensions.gen_random_uuid(),
     private.demo_v2_finance_ts(p_d0, v_hs - 4, time '13:00'), v_admin,
     private.demo_v2_finance_ts(p_d0, v_hs - 4, time '13:00'), v_admin);

  FOR v_row IN SELECT * FROM public.vendor_contracts WHERE society_id = s ORDER BY created_at
  LOOP
    PERFORM private.demo_v2_audit(s, v_admin, 'admin',
      CASE WHEN v_row.predecessor_id IS NULL THEN 'vendor.contract.create'
        ELSE 'vendor.contract.renew' END,
      'vendor_contract', v_row.id::text, v_row.created_at, private.vendor_contract_json(v_row));
  END LOOP;
  PERFORM private.demo_v2_audit(s, v_admin, 'admin', 'vendor.attendance_basis.save',
    'vendor_contract', v_c2::text,
    private.demo_v2_finance_ts(p_d0, (v_hs + interval '12 months')::date - 8, time '10:00'),
    '{"comparison_basis":"worker_day"}'::jsonb);

  SELECT * INTO v_old FROM public.vendor_contracts WHERE id = v_garden;
  UPDATE public.vendor_contracts
  SET terminated_on = (v_hs + interval '20 months')::date - 1,
    termination_reason = 'Repeated no-shows; the lawn was not maintained through the monsoon.',
    terminated_by = v_admin,
    terminated_at = private.demo_v2_finance_ts(p_d0, (v_hs + interval '20 months')::date - 20, time '16:00'),
    version = version + 1
  WHERE id = v_garden
  RETURNING * INTO v_row;
  PERFORM private.demo_v2_audit(s, v_admin, 'admin', 'vendor.contract.terminate',
    'vendor_contract', v_garden::text, v_row.terminated_at,
    private.vendor_contract_json(v_row), private.vendor_contract_json(v_old),
    'Repeated no-shows; the lawn was not maintained through the monsoon.');

  -- Guard-day checks on the security contract for the last three months.
  FOR i IN 1..3 LOOP
    INSERT INTO public.vendor_staff_day_checks (
      society_id, contract_id, month, sanctioned_days, actual_days,
      contracted_amount_paise, rate_paise, manual_deduction_paise,
      manual_deduction_reason, bill_raised_paise, client_request_id,
      created_at, created_by, updated_at, updated_by
    )
    VALUES (
      s, v_c2, (v_m0 - pg_catalog.make_interval(months => i))::date, 30,
      CASE i WHEN 1 THEN 29 WHEN 2 THEN 30 ELSE 28 END, 15200000,
      CASE WHEN i <> 3 THEN 506700 END,
      CASE WHEN i = 3 THEN 1013400 END,
      CASE WHEN i = 3 THEN 'Two night-shift posts unmanned on festival days; deduction agreed with the supervisor.' END,
      CASE i WHEN 1 THEN 15200000 WHEN 2 THEN 15200000 ELSE 14186600 END,
      extensions.gen_random_uuid(),
      private.demo_v2_finance_ts(p_d0, LEAST((v_m0 - pg_catalog.make_interval(months => i - 1))::date + 2, p_d0 - 1), time '15:00'),
      v_admin,
      private.demo_v2_finance_ts(p_d0, LEAST((v_m0 - pg_catalog.make_interval(months => i - 1))::date + 2, p_d0 - 1), time '15:00'),
      v_admin
    )
    RETURNING * INTO v_check;
    PERFORM private.demo_v2_audit(s, v_admin, 'admin', 'vendor.staff_day_check.create',
        'vendor_staff_day_check', v_check.id::text, v_check.created_at,
        to_jsonb(v_check) - 'client_request_id');
  END LOOP;

  -- Ratings from the admin and committee.
  INSERT INTO public.vendor_ratings (society_id, vendor_id, rater_id, stars, comment, created_at, updated_at)
  VALUES
    (s, vd_plumb, v_admin, 5, 'Booster pump swapped in a day with no water cut beyond two hours.',
     private.demo_v2_at(p_d0, 117, time '18:00'), private.demo_v2_at(p_d0, 117, time '18:00')),
    (s, vd_sg, v_harish, 3, 'Night shift alertness has slipped; supervisor rounds help.',
     private.demo_v2_at(p_d0, 64, time '21:00'), private.demo_v2_at(p_d0, 64, time '21:00')),
    (s, vd_hk, v_deepa, 4, NULL,
     private.demo_v2_at(p_d0, 33, time '19:00'), private.demo_v2_at(p_d0, 33, time '19:00')),
    (s, vd_garden, v_deepa, 2, 'Gardeners skipped most of July and August.',
     private.demo_v2_finance_ts(p_d0, (v_hs + interval '20 months')::date - 25, time '19:00'),
     private.demo_v2_finance_ts(p_d0, (v_hs + interval '20 months')::date - 25, time '19:00')),
    (s, vd_quick, v_admin, 1, 'Left the lobby tiling half done and stopped answering calls.',
     private.demo_v2_at(p_d0, 300, time '18:00'), private.demo_v2_at(p_d0, 300, time '18:00')),
    (s, vd_paint, v_harish, 4, 'Neat tank work; terrace crew on schedule so far.',
     private.demo_v2_at(p_d0, 28, time '20:00'), private.demo_v2_at(p_d0, 28, time '20:00')),
    (s, vd_lift, v_suresh, 4, NULL,
     private.demo_v2_at(p_d0, 24, time '20:00'), private.demo_v2_at(p_d0, 24, time '20:00'));
  PERFORM private.demo_v2_audit(s, r.rater_id,
    CASE WHEN r.rater_id = v_admin THEN 'admin' ELSE 'committee' END,
    'vendor.rating.save', 'vendor', r.vendor_id::text, r.created_at,
    pg_catalog.jsonb_build_object('stars', r.stars, 'has_comment', r.comment IS NOT NULL))
  FROM public.vendor_ratings AS r
  WHERE r.society_id = s AND r.vendor_id <> vd_hvac;

  RETURN v_out;
END;
$$;

-- Writes one confirmed fund-allocation version for a book entry.
CREATE FUNCTION private.demo_v2_finance_alloc(
  p_st jsonb, p_entry uuid, p_allocations jsonb, p_at timestamptz,
  p_request uuid, p_reason text DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
#variable_conflict use_variable
DECLARE
  v_version uuid := extensions.gen_random_uuid();
BEGIN
  INSERT INTO public.expense_fund_entry_allocations (
    society_id, entry_id, allocation_version_id, fund_id, amount_paise,
    created_at, created_by, client_request_id, reason
  )
  SELECT (p_st ->> 's')::uuid, p_entry, v_version,
    NULLIF(a ->> 'fund_id', '')::uuid, (a ->> 'amount_paise')::bigint, p_at,
    (p_st ->> 'admin')::uuid, p_request, p_reason
  FROM pg_catalog.jsonb_array_elements(p_allocations) AS a;
  RETURN v_version;
END;
$$;

CREATE FUNCTION private.demo_v2_finance_funds(p_ctx jsonb, p_d0 date, p_st jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
#variable_conflict use_variable
DECLARE
  s uuid := (p_st ->> 's')::uuid;
  v_admin uuid := (p_st ->> 'admin')::uuid;
  v_hs date := (p_st ->> 'hs')::date;
  v_cut date := ((p_st ->> 'hs')::date + interval '12 months')::date;
  v_cut_at timestamptz;
  v_sink uuid := extensions.gen_random_uuid();
  v_repair uuid := extensions.gen_random_uuid();
  v_corpus uuid := extensions.gen_random_uuid();
  v_opening uuid := extensions.gen_random_uuid();
  v_total bigint;
  v_allocs jsonb;
  v_items jsonb := '[]'::jsonb;
  v_req uuid := extensions.gen_random_uuid();
  v_e record;
  v_fd1 uuid := extensions.gen_random_uuid();
  v_fd2 uuid := extensions.gen_random_uuid();
  v_fd3 uuid := extensions.gen_random_uuid();
  v_fd4 uuid := extensions.gen_random_uuid();
  v_fd uuid;
  v_id uuid;
  v_id2 uuid;
  v_rec uuid;
  v_entry uuid;
  v_amt bigint;
  v_gross bigint;
  v_unit jsonb;
  v_on date;
  v_at timestamptz;
  v_item public.expense_repair_forecast_items;
  v_prev jsonb;
  i integer := 0;
  v_warning constant text :=
    'Fund tracking allocates the existing Accounts total for reference. It does not move cash, create a bill or prove financial, legal or statutory authority.';
BEGIN
  v_cut_at := private.demo_v2_finance_ts(p_d0, v_cut + 4, time '11:30');

  -- Funds, created during the month before tracking went live.
  v_at := private.demo_v2_finance_ts(p_d0, v_cut - 20, time '10:00');
  INSERT INTO public.expense_funds (
    id, society_id, name, active, target_paise, target_date, created_at, created_by,
    updated_at, updated_by
  )
  VALUES
    (v_sink, s, 'Sinking fund', true, 6000000000, make_date(EXTRACT(year FROM v_cut)::integer + 4, 3, 31),
     v_at, v_admin, v_at, v_admin),
    (v_repair, s, 'Repair and maintenance fund', true, NULL, NULL,
     v_at + interval '5 minutes', v_admin, v_at + interval '5 minutes', v_admin),
    (v_corpus, s, 'Corpus fund', true, NULL, NULL,
     v_at + interval '10 minutes', v_admin, v_at + interval '10 minutes', v_admin);
  PERFORM private.demo_v2_audit(s, v_admin, 'admin', 'expense.fund.save', 'expense_fund',
    f.id::text, f.created_at, pg_catalog.jsonb_build_object('name', f.name, 'active', true))
  FROM public.expense_funds AS f WHERE f.society_id = s;
  PERFORM private.demo_v2_audit(s, v_admin, 'admin', 'expense.fund.target.save', 'expense_fund',
    v_sink::text, v_at + interval '15 minutes',
    pg_catalog.jsonb_build_object('target_paise', 6000000000,
      'target_date', make_date(EXTRACT(year FROM v_cut)::integer + 4, 3, 31)),
    '{"target_paise":null,"target_date":null}'::jsonb);

  -- Opening allocation of the Accounts total at the cutover.
  v_total := private.expense_accounts_total(s, v_cut - 1);
  v_allocs := pg_catalog.jsonb_build_array(
    pg_catalog.jsonb_build_object('fund_id', v_sink, 'amount_paise', (v_total * 40 / 100) / 10000 * 10000),
    pg_catalog.jsonb_build_object('fund_id', v_repair, 'amount_paise', (v_total * 22 / 100) / 10000 * 10000),
    pg_catalog.jsonb_build_object('fund_id', v_corpus, 'amount_paise', (v_total * 25 / 100) / 10000 * 10000));
  INSERT INTO public.expense_fund_openings (
    id, society_id, cutover_on, accounts_total_paise, allocated_total_paise,
    warning_acknowledged_text, activated_at, activated_by, client_request_id
  )
  SELECT v_opening, s, v_cut, v_total, sum((a ->> 'amount_paise')::bigint), v_warning,
    v_cut_at, v_admin, v_req
  FROM pg_catalog.jsonb_array_elements(v_allocs) AS a;
  INSERT INTO public.expense_fund_opening_allocations (
    society_id, opening_id, allocation_version_id, fund_id, amount_paise,
    accounts_total_paise, created_at, created_by, client_request_id
  )
  SELECT s, v_opening, v_opening, (a ->> 'fund_id')::uuid, (a ->> 'amount_paise')::bigint,
    v_total, v_cut_at, v_admin, v_req
  FROM pg_catalog.jsonb_array_elements(v_allocs) AS a;
  PERFORM private.demo_v2_audit(s, v_admin, 'admin', 'expense.funds.activate',
    'expense_fund_opening', v_opening::text, v_cut_at,
    pg_catalog.jsonb_build_object('cutover_on', v_cut, 'accounts_total_paise', v_total,
      'allocated_total_paise', o.allocated_total_paise,
      'unallocated_paise', v_total - o.allocated_total_paise, 'allocations', v_allocs,
      'warning_acknowledged_text', v_warning))
  FROM public.expense_fund_openings AS o WHERE o.id = v_opening;

  -- Suggestion mappings.
  v_at := v_cut_at + interval '20 minutes';
  INSERT INTO public.expense_fund_mappings (
    society_id, fund_id, source_kind, expense_category_id, income_kind,
    created_at, created_by, updated_at, updated_by
  )
  VALUES
    (s, v_repair, 'expense_category', (p_st ->> 'cat_Repairs')::uuid, NULL, v_at, v_admin, v_at, v_admin),
    (s, v_sink, 'income_kind', NULL, 'interest', v_at, v_admin, v_at, v_admin);
  PERFORM private.demo_v2_audit(s, v_admin, 'admin', 'expense.fund_mapping.save',
    'expense_fund_mapping', m.id::text, m.created_at,
    pg_catalog.jsonb_build_object('source_kind', m.source_kind,
      'expense_category_id', m.expense_category_id, 'income_kind', m.income_kind,
      'fund_id', m.fund_id))
  FROM public.expense_fund_mappings AS m WHERE m.society_id = s;

  -- Fixed deposits: a sinking-fund FD renewed twice and a corpus FD.
  INSERT INTO public.expense_fixed_deposits (
    id, society_id, fund_id, account_id, predecessor_id, bank_name, reference,
    principal_paise, quoted_rate, deposit_on, maturity_on, maturity_value_paise,
    created_at, created_by, updated_at, updated_by
  )
  VALUES
    (v_fd1, s, v_sink, (p_st ->> 'fd')::uuid, NULL, 'Canara Bank', 'CNRB-FD-0045821',
     1500000000, 7.10, v_hs - 45, v_hs + 320, 1609400000,
     v_cut_at + interval '1 hour', v_admin, v_cut_at + interval '1 hour', v_admin),
    (v_fd2, s, v_sink, (p_st ->> 'fd')::uuid, v_fd1, 'Canara Bank', 'CNRB-FD-0051177',
     1609400000, 7.25, v_hs + 320, v_hs + 685, 1728900000,
     private.demo_v2_finance_ts(p_d0, LEAST(v_hs + 321, p_d0 - 1), time '12:00'), v_admin,
     private.demo_v2_finance_ts(p_d0, LEAST(v_hs + 321, p_d0 - 1), time '12:00'), v_admin),
    (v_fd3, s, v_sink, (p_st ->> 'fd')::uuid, v_fd2, 'Canara Bank', 'CNRB-FD-0058904',
     1728900000, 6.90, v_hs + 685, v_hs + 1050, 1850300000,
     private.demo_v2_finance_ts(p_d0, LEAST(v_hs + 686, p_d0 - 1), time '12:00'), v_admin,
     private.demo_v2_finance_ts(p_d0, LEAST(v_hs + 686, p_d0 - 1), time '12:00'), v_admin),
    (v_fd4, s, v_corpus, (p_st ->> 'fd')::uuid, NULL, 'Canara Bank', 'CNRB-FD-0045822',
     1000000000, 7.00, v_hs - 45, v_hs + 1050, 1231000000,
     v_cut_at + interval '70 minutes', v_admin, v_cut_at + interval '70 minutes', v_admin);
  DELETE FROM public.expense_fixed_deposits
  WHERE id = v_fd3 AND deposit_on >= p_d0;
  PERFORM private.demo_v2_audit(s, v_admin, 'admin', 'expense.fixed_deposit.save',
    'expense_fixed_deposit', fd.id::text, fd.created_at,
    pg_catalog.jsonb_build_object('fund_id', fd.fund_id, 'account_id', fd.account_id,
      'bank_name', fd.bank_name, 'principal_paise', fd.principal_paise,
      'deposit_on', fd.deposit_on, 'maturity_on', fd.maturity_on,
      'predecessor_id', fd.predecessor_id))
  FROM public.expense_fixed_deposits AS fd WHERE fd.society_id = s;

  -- Allocate post-cutover entries: Repairs work of Rs 25k or more, interest, donations.
  FOR v_e IN
    SELECT e.id, e.amount_paise, e.entry_date, e.source, e.income_kind, e.description
    FROM public.expense_book_entries AS e
    WHERE e.society_id = s AND e.entry_date >= v_cut
      AND e.source IN ('expense', 'income')
      AND NOT EXISTS (SELECT 1 FROM public.expense_book_entries AS r
        WHERE r.reverses_entry_id = e.id)
      AND ((e.source = 'expense' AND e.category_id = (p_st ->> 'cat_Repairs')::uuid
          AND e.amount_paise >= 2500000)
        OR e.income_kind IN ('interest', 'donation'))
    ORDER BY e.entry_date
  LOOP
    v_allocs := CASE
      WHEN v_e.income_kind = 'interest' THEN pg_catalog.jsonb_build_array(
        pg_catalog.jsonb_build_object('fund_id', v_sink, 'amount_paise', v_e.amount_paise))
      WHEN v_e.income_kind = 'donation' THEN pg_catalog.jsonb_build_array(
        pg_catalog.jsonb_build_object('fund_id', NULL, 'amount_paise', v_e.amount_paise))
      WHEN v_e.id = (p_st ->> 'entry_terrace')::uuid THEN pg_catalog.jsonb_build_array(
        pg_catalog.jsonb_build_object('fund_id', v_sink, 'amount_paise', v_e.amount_paise * 70 / 100),
        pg_catalog.jsonb_build_object('fund_id', v_repair,
          'amount_paise', v_e.amount_paise - v_e.amount_paise * 70 / 100))
      ELSE pg_catalog.jsonb_build_array(
        pg_catalog.jsonb_build_object('fund_id', v_repair, 'amount_paise', v_e.amount_paise))
    END;
    PERFORM private.demo_v2_finance_alloc(p_st, v_e.id, v_allocs,
      private.demo_v2_finance_ts(p_d0, LEAST(v_e.entry_date + 3, p_d0 - 1), time '18:30'), v_req);
    v_items := v_items || pg_catalog.jsonb_build_array(
      pg_catalog.jsonb_build_object('entry_id', v_e.id, 'allocations', v_allocs));
  END LOOP;
  PERFORM private.demo_v2_audit(s, v_admin, 'admin', 'expense.fund_allocations.confirm',
    'expense_fund_allocations', v_req::text, private.demo_v2_at(p_d0, 1, time '18:45'),
    pg_catalog.jsonb_build_object('items', v_items,
      'confirmed_count', pg_catalog.jsonb_array_length(v_items), 'skipped', '[]'::jsonb));

  -- The tank re-lining was first booked to the repair fund, then moved to the sinking fund.
  v_entry := (p_st ->> 'entry_tank')::uuid;
  IF v_entry IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.expense_fund_entry_allocations WHERE entry_id = v_entry
  ) THEN
    SELECT amount_paise INTO v_amt FROM public.expense_book_entries WHERE id = v_entry;
    v_req := extensions.gen_random_uuid();
    v_at := private.demo_v2_at(p_d0, 300, time '17:10');
    v_id := private.expense_fund_latest_allocation_version(v_entry);
    PERFORM private.demo_v2_finance_alloc(p_st, v_entry,
      pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('fund_id', v_sink, 'amount_paise', v_amt)),
      v_at, v_req, 'Tank re-lining is a capital replacement; the AGM asked for it to be met from the sinking fund.');
    PERFORM private.demo_v2_audit(s, v_admin, 'admin', 'expense.fund_allocation.correct',
      'expense_fund_allocation', v_req::text, v_at,
      pg_catalog.jsonb_build_object('entry_id', v_entry,
        'allocation_version_id', private.expense_fund_latest_allocation_version(v_entry),
        'allocations', pg_catalog.jsonb_build_array(
          pg_catalog.jsonb_build_object('fund_id', v_sink, 'amount_paise', v_amt)),
        'reason', 'Tank re-lining is a capital replacement; the AGM asked for it to be met from the sinking fund.'),
      pg_catalog.jsonb_build_object('entry_id', v_entry, 'allocation_version_id', v_id,
        'allocations', pg_catalog.jsonb_build_array(
          pg_catalog.jsonb_build_object('fund_id', v_repair, 'amount_paise', v_amt))));
  END IF;

  -- Interest records for FD interest credited after the cutover.
  FOR v_e IN
    SELECT e.id, e.amount_paise, e.entry_date FROM public.expense_book_entries AS e
    WHERE e.society_id = s AND e.income_kind = 'interest' AND e.entry_date >= v_cut
      AND e.reverses_entry_id IS NULL
    ORDER BY e.entry_date
  LOOP
    SELECT fd.id INTO v_fd FROM public.expense_fixed_deposits AS fd
    WHERE fd.society_id = s AND fd.fund_id = v_sink
      AND v_e.entry_date BETWEEN fd.deposit_on AND fd.maturity_on
    ORDER BY fd.deposit_on DESC LIMIT 1;
    v_gross := v_e.amount_paise * 10 / 9;
    INSERT INTO public.expense_fund_interest_records (
      society_id, fund_id, fixed_deposit_id, income_entry_id, source_label,
      period_from, period_to, gross_interest_paise, tax_withheld_paise,
      actual_credit_paise, note, created_at, created_by, updated_at, updated_by
    )
    VALUES (
      s, v_sink, v_fd, v_e.id, 'Canara Bank FD quarterly interest',
      (v_e.entry_date - interval '3 months')::date + 1, v_e.entry_date, v_gross,
      v_gross - v_e.amount_paise, v_e.amount_paise,
      'TDS at 10% shown on the Canara Bank advice; Form 15G not applicable to the society.',
      private.demo_v2_finance_ts(p_d0, LEAST(v_e.entry_date + 2, p_d0 - 1), time '16:00'), v_admin,
      private.demo_v2_finance_ts(p_d0, LEAST(v_e.entry_date + 2, p_d0 - 1), time '16:00'), v_admin
    )
    RETURNING id INTO v_id;
    PERFORM private.demo_v2_audit(s, v_admin, 'admin', 'expense.fund_interest.save',
      'expense_fund_interest', v_id::text,
      private.demo_v2_finance_ts(p_d0, LEAST(v_e.entry_date + 2, p_d0 - 1), time '16:00'),
      pg_catalog.jsonb_build_object('fund_id', v_sink, 'fixed_deposit_id', v_fd,
        'income_entry_id', v_e.id, 'gross_interest_paise', v_gross,
        'tax_withheld_paise', v_gross - v_e.amount_paise, 'actual_credit_paise', v_e.amount_paise));
  END LOOP;

  -- Corpus contributions from flats sold during the year (resale transfer fee).
  FOR v_unit IN
    SELECT u FROM pg_catalog.jsonb_array_elements(p_ctx -> 'units') WITH ORDINALITY AS x(u, n)
    WHERE x.n IN (7, 23, 41, 66)
  LOOP
    i := i + 1;
    v_on := v_cut + 40 + i * 70;
    EXIT WHEN v_on >= p_d0 - 2;
    v_at := private.demo_v2_finance_ts(p_d0, v_on, time '12:00');
    INSERT INTO public.expense_fund_corpus_records (
      society_id, unit_id, unit_label_snapshot, fund_id, event_description, event_on,
      reported_amount_paise, concession_paise, concession_reason, decision_reference,
      created_at, created_by, updated_at, updated_by
    )
    VALUES (
      s, (v_unit ->> 'id')::uuid, 'Flat ' || (v_unit ->> 'number'), v_corpus,
      'Resale of flat ' || (v_unit ->> 'number') || '; corpus contribution from the incoming owner',
      v_on, 5000000, CASE WHEN i = 2 THEN 1000000 ELSE 0 END,
      CASE WHEN i = 2 THEN 'Transfer within the family (father to daughter); 20% concession under bye-law 38.' END,
      'MC resolution ' || i || '/' || EXTRACT(year FROM v_on), v_at, v_admin, v_at, v_admin
    )
    RETURNING id INTO v_rec;
    PERFORM private.demo_v2_audit(s, v_admin, 'admin', 'expense.fund_corpus.save',
      'expense_fund_corpus', v_rec::text, v_at,
      pg_catalog.jsonb_build_object('unit_id', v_unit ->> 'id',
        'unit_label_snapshot', 'Flat ' || (v_unit ->> 'number'), 'fund_id', v_corpus,
        'reported_amount_paise', 5000000, 'concession_paise', CASE WHEN i = 2 THEN 1000000 ELSE 0 END));
    v_amt := CASE WHEN i = 2 THEN 4000000 WHEN i = 3 THEN 2500000 ELSE 5000000 END;
    v_entry := private.demo_v2_finance_income(s, p_d0, (p_st ->> 'bank')::uuid, v_on + 1,
      v_amt, 'other', 'Owner of flat ' || (v_unit ->> 'number'), 'NEFT-CORPUS-' || (v_unit ->> 'number'),
      'Corpus contribution on resale, flat ' || (v_unit ->> 'number'), v_admin);
    v_req := extensions.gen_random_uuid();
    PERFORM private.demo_v2_finance_alloc(p_st, v_entry,
      pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('fund_id', v_corpus, 'amount_paise', v_amt)),
      v_at + interval '1 day 2 hours', v_req);
    PERFORM private.demo_v2_audit(s, v_admin, 'admin', 'expense.fund_allocations.confirm',
      'expense_fund_allocations', v_req::text, v_at + interval '1 day 2 hours',
      pg_catalog.jsonb_build_object('items', pg_catalog.jsonb_build_array(
        pg_catalog.jsonb_build_object('entry_id', v_entry, 'allocations', pg_catalog.jsonb_build_array(
          pg_catalog.jsonb_build_object('fund_id', v_corpus, 'amount_paise', v_amt)))),
        'confirmed_count', 1, 'skipped', '[]'::jsonb));
    INSERT INTO public.expense_fund_receipt_links (
      society_id, corpus_record_id, entry_id, amount_paise, created_at, created_by,
      client_request_id
    )
    VALUES (s, v_rec, v_entry, v_amt, v_at + interval '1 day 3 hours', v_admin,
      extensions.gen_random_uuid())
    RETURNING id INTO v_id;
    PERFORM private.demo_v2_audit(s, v_admin, 'admin', 'expense.fund_receipt.link',
      'expense_fund_receipt_link', v_id::text, v_at + interval '1 day 3 hours',
      pg_catalog.jsonb_build_object('corpus_record_id', v_rec, 'entry_id', v_entry,
        'amount_paise', v_amt, 'fund_id', v_corpus));
  END LOOP;

  -- Transfers between funds under a configured rule; one is reversed.
  v_at := v_cut_at + interval '2 hours';
  INSERT INTO public.expense_fund_transfer_rules (
    id, society_id, from_fund_id, to_fund_id, active, created_at, created_by, updated_at, updated_by
  )
  VALUES (extensions.gen_random_uuid(), s, v_sink, v_repair, true, v_at, v_admin, v_at, v_admin),
    (extensions.gen_random_uuid(), s, v_repair, v_sink, true, v_at, v_admin, v_at, v_admin);
  PERFORM private.demo_v2_audit(s, v_admin, 'admin', 'expense.fund_transfer_rule.save',
    'expense_fund_transfer_rule', r.id::text, r.created_at,
    pg_catalog.jsonb_build_object('from_fund_id', r.from_fund_id, 'to_fund_id', r.to_fund_id,
      'active', true))
  FROM public.expense_fund_transfer_rules AS r WHERE r.society_id = s;
  v_on := LEAST(v_cut + 160, p_d0 - 5);
  INSERT INTO public.expense_fund_transfers (
    id, society_id, from_fund_id, to_fund_id, transfer_on, amount_paise, reason,
    decision_reference, created_at, created_by, client_request_id
  )
  VALUES (extensions.gen_random_uuid(), s, v_sink, v_repair, v_on, 40000000,
    'Top up the repair fund for the monsoon leak repairs, as approved by the committee.',
    'MC minutes ' || pg_catalog.to_char(v_on, 'Mon YYYY') || ', item 4',
    private.demo_v2_finance_ts(p_d0, v_on, time '19:00'), v_admin, extensions.gen_random_uuid()),
    (extensions.gen_random_uuid(), s, v_sink, v_repair, v_on + 2, 15000000,
    'Additional top-up for lift rope replacement.',
    'MC minutes ' || pg_catalog.to_char(v_on, 'Mon YYYY') || ', item 5',
    private.demo_v2_finance_ts(p_d0, LEAST(v_on + 2, p_d0 - 1), time '19:00'), v_admin, extensions.gen_random_uuid());
  SELECT id INTO v_id FROM public.expense_fund_transfers
  WHERE society_id = s AND amount_paise = 15000000;
  v_id2 := extensions.gen_random_uuid();
  INSERT INTO public.expense_fund_transfers (
    id, society_id, from_fund_id, to_fund_id, transfer_on, amount_paise, reason,
    decision_reference, reverses_transfer_id, created_at, created_by, client_request_id
  )
  VALUES (v_id2, s, v_repair, v_sink, LEAST(v_on + 6, p_d0 - 1), 15000000,
    'Not needed: the lift rope work is covered by the existing repair fund balance.',
    'MC minutes ' || pg_catalog.to_char(v_on, 'Mon YYYY') || ', item 5', v_id,
    private.demo_v2_finance_ts(p_d0, LEAST(v_on + 6, p_d0 - 1), time '20:00'), v_admin,
    extensions.gen_random_uuid());
  PERFORM private.demo_v2_audit(s, v_admin, 'admin',
    CASE WHEN t.reverses_transfer_id IS NULL THEN 'expense.fund_transfer.record'
      ELSE 'expense.fund_transfer.reverse' END,
    'expense_fund_transfer', t.id::text, t.created_at,
    CASE WHEN t.reverses_transfer_id IS NULL THEN pg_catalog.jsonb_build_object(
        'from_fund_id', t.from_fund_id, 'to_fund_id', t.to_fund_id,
        'amount_paise', t.amount_paise, 'transfer_on', t.transfer_on, 'reason', t.reason,
        'decision_reference', t.decision_reference)
      ELSE pg_catalog.jsonb_build_object('reverses_transfer_id', t.reverses_transfer_id,
        'transfer_on', t.transfer_on, 'reason', t.reason) END)
  FROM public.expense_fund_transfers AS t WHERE t.society_id = s;

  -- Sanctioned works drawn from the funds.
  IF p_st ? 'entry_terrace' THEN
    v_at := private.demo_v2_at(p_d0, 126, time '11:00');
    INSERT INTO public.expense_fund_works (
      society_id, fund_id, title, sanctioned_amount_paise, sanctioned_on, valid_until,
      external_reference, created_at, created_by, updated_at, updated_by
    )
    VALUES (s, v_sink, 'Terrace waterproofing and repainting, Towers A and B', 130000000,
      p_d0 - 126, (p_d0 - 126) + 365, 'SGM resolution 2, ' || pg_catalog.to_char(p_d0 - 130, 'DD Mon YYYY'),
      v_at, v_admin, v_at, v_admin)
    RETURNING id INTO v_id;
    PERFORM private.demo_v2_audit(s, v_admin, 'admin', 'expense.fund_work.save',
      'expense_fund_work', v_id::text, v_at,
      pg_catalog.jsonb_build_object('fund_id', v_sink,
        'title', 'Terrace waterproofing and repainting, Towers A and B',
        'sanctioned_amount_paise', 130000000, 'sanctioned_on', p_d0 - 126,
        'valid_until', (p_d0 - 126) + 365));
    SELECT a.amount_paise INTO v_amt FROM public.expense_fund_entry_allocations AS a
    WHERE a.entry_id = (p_st ->> 'entry_terrace')::uuid AND a.fund_id = v_sink;
    IF v_amt IS NOT NULL THEN
      INSERT INTO public.expense_fund_work_links (
        society_id, work_id, entry_id, amount_paise, created_at, created_by, client_request_id
      )
      VALUES (s, v_id, (p_st ->> 'entry_terrace')::uuid, v_amt,
        private.demo_v2_at(p_d0, 28, time '12:00'), v_admin, extensions.gen_random_uuid())
      RETURNING id INTO v_id2;
      PERFORM private.demo_v2_audit(s, v_admin, 'admin', 'expense.fund_work.link',
        'expense_fund_work_link', v_id2::text, private.demo_v2_at(p_d0, 28, time '12:00'),
        pg_catalog.jsonb_build_object('work_id', v_id,
          'entry_id', (p_st ->> 'entry_terrace')::uuid, 'amount_paise', v_amt));
    END IF;
  END IF;
  v_at := private.demo_v2_at(p_d0, 40, time '11:00');
  INSERT INTO public.expense_fund_works (
    society_id, fund_id, title, sanctioned_amount_paise, sanctioned_on, valid_until,
    external_reference, created_at, created_by, updated_at, updated_by
  )
  VALUES (s, v_repair, 'Tower B lift 2 hoist rope replacement', 24000000, p_d0 - 40,
    p_d0 + 50, 'MC minutes ' || pg_catalog.to_char(p_d0 - 41, 'DD Mon YYYY') || ', item 3',
    v_at, v_admin, v_at, v_admin)
  RETURNING id INTO v_id;
  PERFORM private.demo_v2_audit(s, v_admin, 'admin', 'expense.fund_work.save',
    'expense_fund_work', v_id::text, v_at,
    pg_catalog.jsonb_build_object('fund_id', v_repair,
      'title', 'Tower B lift 2 hoist rope replacement', 'sanctioned_amount_paise', 24000000,
      'sanctioned_on', p_d0 - 40, 'valid_until', p_d0 + 50));

  -- Repair forecast register.
  v_at := private.demo_v2_at(p_d0, 150, time '16:30');
  INSERT INTO public.expense_repair_forecast_settings (
    society_id, gap_fund_id, version, client_request_id, updated_at, updated_by
  )
  VALUES (s, v_sink, 1, extensions.gen_random_uuid(), v_at, v_admin)
  ON CONFLICT (society_id) DO UPDATE SET gap_fund_id = EXCLUDED.gap_fund_id,
    updated_at = EXCLUDED.updated_at, updated_by = EXCLUDED.updated_by;
  PERFORM private.demo_v2_audit(s, v_admin, 'admin', 'expense.repair_forecast.fund_set',
    'expense_repair_forecast_settings', s::text, v_at,
    pg_catalog.jsonb_build_object('gap_fund_id', v_sink), '{"gap_fund_id":null}'::jsonb);
  INSERT INTO public.expense_repair_forecast_items (
    society_id, name, category, last_done_year, cycle_years, manual_next_due_year,
    current_cost_paise, inflation_bp, notes, client_request_id, created_at, created_by,
    updated_at, updated_by
  )
  SELECT s, x.name, x.category, x.last_done, x.cycle, x.manual, x.cost, x.bp, x.notes,
    extensions.gen_random_uuid(), v_at + x.n * interval '3 minutes', v_admin,
    v_at + x.n * interval '3 minutes', v_admin
  FROM (VALUES
    (1, 'Lift modernisation (6 lifts)', 'lifts', 2012, 20, NULL::integer, 9600000000::bigint, 600,
     'Controllers and drives; Sri Sai estimate Rs 16 lakh per lift.'),
    (2, 'External repainting, all towers', 'painting', 2019, 7, NULL, 2850000000, 700, NULL),
    (3, 'Terrace waterproofing, Towers A and B', 'waterproofing', 2016, 10, NULL, 1840000000, 650,
     'Being done now; update last-done year when complete.'),
    (4, 'Terrace waterproofing, Tower C', 'waterproofing', 2018, 10, NULL, 920000000, 650, NULL),
    (5, 'DG set overhaul (250 kVA)', 'electrical', NULL, 8, 2028, 650000000, 500, NULL),
    (6, 'Fire pump and hydrant line replacement', 'fire_safety', 2014, 15, NULL, 420000000, 500, NULL),
    (7, 'Sump and overhead tank re-lining', 'plumbing', 2015, 10, NULL, 360000000, 600, NULL),
    (8, 'Pool retiling', 'other', 2017, 12, NULL, 310000000, 600, NULL)
  ) AS x(n, name, category, last_done, cycle, manual, cost, bp, notes);
  FOR v_item IN SELECT * FROM public.expense_repair_forecast_items WHERE society_id = s ORDER BY created_at
  LOOP
    INSERT INTO public.expense_repair_forecast_item_revisions (
      society_id, item_id, action, previous_values, after_values, changed_at, changed_by,
      client_request_id
    )
    VALUES (s, v_item.id, 'create', NULL, private.expense_repair_forecast_item_values(v_item),
      v_item.created_at, v_admin, v_item.client_request_id);
    PERFORM private.demo_v2_audit(s, v_admin, 'admin', 'expense.repair_forecast.create',
      'expense_repair_forecast_item', v_item.id::text, v_item.created_at,
      private.expense_repair_forecast_item_values(v_item));
  END LOOP;
  -- Tank re-lining done this year; pool retiling dropped after the pool was re-done under AMC.
  FOR v_item IN SELECT * FROM public.expense_repair_forecast_items
    WHERE society_id = s AND name IN ('Sump and overhead tank re-lining', 'Pool retiling')
  LOOP
    v_prev := private.expense_repair_forecast_item_values(v_item);
    v_at := private.demo_v2_at(p_d0, 20, time '17:00');
    IF v_item.category = 'plumbing' THEN
      UPDATE public.expense_repair_forecast_items
      SET last_done_year = EXTRACT(year FROM p_d0 - 398)::integer, version = version + 1,
        updated_at = v_at, updated_by = v_admin
      WHERE id = v_item.id RETURNING * INTO v_item;
    ELSE
      UPDATE public.expense_repair_forecast_items
      SET archived_at = v_at, archived_by = v_admin, version = version + 1,
        archive_reason = 'Pool shell was retiled by BlueWave under the AMC warranty claim.',
        updated_at = v_at, updated_by = v_admin
      WHERE id = v_item.id RETURNING * INTO v_item;
    END IF;
    INSERT INTO public.expense_repair_forecast_item_revisions (
      society_id, item_id, action, previous_values, after_values, changed_at, changed_by,
      client_request_id
    )
    VALUES (s, v_item.id, CASE WHEN v_item.archived_at IS NULL THEN 'update' ELSE 'archive' END,
      v_prev, private.expense_repair_forecast_item_values(v_item), v_at, v_admin,
      extensions.gen_random_uuid());
    PERFORM private.demo_v2_audit(s, v_admin, 'admin',
      'expense.repair_forecast.' || CASE WHEN v_item.archived_at IS NULL THEN 'update' ELSE 'archive' END,
      'expense_repair_forecast_item', v_item.id::text, v_at,
      private.expense_repair_forecast_item_values(v_item), v_prev);
  END LOOP;

  RETURN p_st || pg_catalog.jsonb_build_object('fund_sink', v_sink, 'fund_repair', v_repair,
    'fund_corpus', v_corpus, 'fund_cut', v_cut);
END;
$$;

-- One project history step: the append-only event plus its audit row, with the
-- values the project had at that point (current values overlaid with p_after).
CREATE FUNCTION private.demo_v2_finance_mw_ev(
  p_st jsonb, p_project uuid, p_action text, p_at timestamptz,
  p_after jsonb, p_before jsonb, p_reason text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  s uuid := (p_st ->> 's')::uuid;
  v_admin uuid := (p_st ->> 'admin')::uuid;
  v_row public.major_works_projects;
  v_after jsonb;
  v_before jsonb;
BEGIN
  SELECT * INTO v_row FROM public.major_works_projects WHERE id = p_project;
  v_after := private.major_works_project_values(v_row) || COALESCE(p_after, '{}'::jsonb);
  v_before := CASE WHEN p_before IS NULL THEN NULL
    ELSE private.major_works_project_values(v_row) || p_before END;
  INSERT INTO public.major_works_project_events (
    society_id, project_id, action, previous_values, after_values, reason, actor_id,
    created_at, client_request_id
  )
  VALUES (s, p_project, p_action, v_before, v_after, p_reason, v_admin, p_at,
    extensions.gen_random_uuid());
  PERFORM private.demo_v2_audit(s, v_admin, 'admin', 'major_works.project.' || p_action,
    'major_works_project', p_project::text, p_at, v_after, v_before, p_reason);
END;
$$;

CREATE FUNCTION private.demo_v2_finance_mw_project(
  p_st jsonb, p_d0 date, p_title text, p_location text, p_category text, p_priority text,
  p_estimate bigint, p_created_ago integer, p_status text, p_extra jsonb
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  s uuid := (p_st ->> 's')::uuid;
  v_admin uuid := (p_st ->> 'admin')::uuid;
  v_at timestamptz := private.demo_v2_at(p_d0, p_created_ago, time '18:30');
  v_id uuid;
BEGIN
  INSERT INTO public.major_works_projects (
    society_id, title, location, category, priority, estimate_paise, planned_start_on,
    planned_end_on, actual_start_on, actual_end_on, progress_percent, notes, forecast_item_id,
    status, status_reason, resume_status, approval_body, approval_date, budget_source,
    typed_budget_paise, vendor_purchase_request_id, version, client_request_id, created_at,
    created_by, updated_at, updated_by
  )
  VALUES (s, p_title, p_location, p_category, p_priority, p_estimate,
    (p_extra ->> 'planned_start_on')::date, (p_extra ->> 'planned_end_on')::date,
    (p_extra ->> 'actual_start_on')::date, (p_extra ->> 'actual_end_on')::date,
    COALESCE((p_extra ->> 'progress')::integer, 0), p_extra ->> 'notes',
    (p_extra ->> 'forecast_item_id')::uuid, p_status, p_extra ->> 'status_reason',
    p_extra ->> 'resume_status', p_extra ->> 'approval_body',
    (p_extra ->> 'approval_date')::date, 'typed', COALESCE((p_extra ->> 'typed_budget')::bigint, 0),
    (p_extra ->> 'pr')::uuid, COALESCE((p_extra ->> 'version')::integer, 1),
    extensions.gen_random_uuid(), v_at, v_admin, v_at, v_admin)
  RETURNING id INTO v_id;
  -- Creation event shows the project as first saved: planned, nothing started.
  PERFORM private.demo_v2_finance_mw_ev(p_st, v_id, 'create', v_at,
    pg_catalog.jsonb_build_object('status', 'planned', 'status_reason', NULL,
      'resume_status', NULL, 'approval_body', NULL, 'approval_date', NULL,
      'actual_start_on', NULL, 'actual_end_on', NULL, 'progress_percent', 0,
      'budget_source', 'typed', 'typed_budget_paise', 0, 'linked_budget_paise', NULL,
      'fund_work_id', NULL, 'version', 1),
    NULL, NULL);
  RETURN v_id;
END;
$$;

-- Status step from p_from to p_to, p_days ago.
CREATE FUNCTION private.demo_v2_finance_mw_status(
  p_st jsonb, p_d0 date, p_project uuid, p_from text, p_to text, p_days integer,
  p_reason text, p_extra jsonb
)
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT private.demo_v2_finance_mw_ev(p_st, p_project, 'status',
    private.demo_v2_at(p_d0, p_days, time '19:00'),
    pg_catalog.jsonb_build_object('status', p_to, 'status_reason', p_reason,
      'resume_status', CASE WHEN p_to = 'on_hold' THEN p_from END) || COALESCE(p_extra, '{}'::jsonb),
    pg_catalog.jsonb_build_object('status', p_from, 'status_reason', NULL, 'resume_status', NULL),
    p_reason);
$$;

CREATE FUNCTION private.demo_v2_finance_mw_quote(
  p_st jsonb, p_d0 date, p_project uuid, p_vendor_quote uuid, p_vendor text, p_amount bigint,
  p_scope text, p_like boolean, p_days integer
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  s uuid := (p_st ->> 's')::uuid;
  v_admin uuid := (p_st ->> 'admin')::uuid;
  v_at timestamptz := private.demo_v2_at(p_d0, p_days, time '17:15');
  v_id uuid;
BEGIN
  INSERT INTO public.major_works_quotes (
    society_id, project_id, source, vendor_quote_id, vendor_name, amount_paise, scope_note,
    like_for_like, client_request_id, created_at, created_by
  )
  VALUES (s, p_project, CASE WHEN p_vendor_quote IS NULL THEN 'typed' ELSE 'vendor_quote' END,
    p_vendor_quote, p_vendor, p_amount, p_scope, p_like, extensions.gen_random_uuid(), v_at, v_admin)
  RETURNING id INTO v_id;
  PERFORM private.demo_v2_audit(s, v_admin, 'admin', 'major_works.quote.add',
    'major_works_quote', v_id::text, v_at,
    pg_catalog.jsonb_build_object('project_id', p_project, 'vendor_quote_id', p_vendor_quote,
      'vendor_name', p_vendor, 'amount_paise', p_amount, 'like_for_like', p_like));
  RETURN v_id;
END;
$$;

CREATE FUNCTION private.demo_v2_finance_mw_criteria(
  p_st jsonb, p_d0 date, p_project uuid, p_items jsonb, p_days integer
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  s uuid := (p_st ->> 's')::uuid;
  v_admin uuid := (p_st ->> 'admin')::uuid;
  v_at timestamptz := private.demo_v2_at(p_d0, p_days, time '17:40');
  v_req uuid := extensions.gen_random_uuid();
BEGIN
  INSERT INTO public.major_works_criteria (
    society_id, project_id, name, weight, position, client_request_id, created_at, created_by
  )
  SELECT s, p_project, i.value ->> 'name', (i.value ->> 'weight')::integer, i.ordinality::integer,
    v_req, v_at, v_admin
  FROM pg_catalog.jsonb_array_elements(p_items) WITH ORDINALITY AS i;
  PERFORM private.demo_v2_audit(s, v_admin, 'admin', 'major_works.criteria.save',
    'major_works_project', p_project::text, v_at, pg_catalog.jsonb_build_object('criteria', p_items));
END;
$$;

-- Scores each committee member gives: base score per quote and criterion plus a
-- small personal lean, kept within 0..10.
CREATE FUNCTION private.demo_v2_finance_mw_scores(
  p_st jsonb, p_d0 date, p_project uuid, p_base jsonb, p_days integer
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  s uuid := (p_st ->> 's')::uuid;
  v_scorer record;
  v_n integer;
BEGIN
  FOR v_scorer IN
    SELECT x.id, x.lean, x.n FROM (VALUES
      ((p_st ->> 'deepa')::uuid, 0, 0), ((p_st ->> 'harish')::uuid, -1, 1),
      ((p_st ->> 'suresh')::uuid, 1, 2)) AS x(id, lean, n)
  LOOP
    INSERT INTO public.major_works_scores (
      society_id, project_id, quote_id, criterion_id, scorer_id, score, updated_at
    )
    SELECT s, p_project, (b.value ->> 'quote')::uuid, c.id, v_scorer.id,
      GREATEST(0, LEAST(10, (b.value -> 'scores' ->> (c.position - 1))::integer
        + CASE WHEN (c.position + v_scorer.n) % 3 = 0 THEN v_scorer.lean ELSE 0 END)),
      private.demo_v2_at(p_d0, p_days - v_scorer.n, time '21:10')
    FROM pg_catalog.jsonb_array_elements(p_base) AS b
    JOIN public.major_works_criteria AS c ON c.project_id = p_project;
    GET DIAGNOSTICS v_n = ROW_COUNT;
    PERFORM private.demo_v2_audit(s, v_scorer.id, 'committee', 'major_works.scores.save',
      'major_works_project', p_project::text,
      private.demo_v2_at(p_d0, p_days - v_scorer.n, time '21:10'),
      pg_catalog.jsonb_build_object('score_count', v_n));
  END LOOP;
END;
$$;

CREATE FUNCTION private.demo_v2_finance_mw_commit(
  p_st jsonb, p_d0 date, p_link uuid, p_kind text, p_parent uuid, p_amount bigint,
  p_on date, p_evidence text, p_reason text, p_warranty_end date, p_obligation text,
  p_days integer
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  s uuid := (p_st ->> 's')::uuid;
  v_admin uuid := (p_st ->> 'admin')::uuid;
  v_link public.major_works_order_links;
  v_at timestamptz := private.demo_v2_at(p_d0, p_days, time '16:20');
  v_id uuid;
BEGIN
  SELECT * INTO v_link FROM public.major_works_order_links WHERE id = p_link;
  INSERT INTO public.major_works_commitment_events (
    society_id, project_id, work_order_id, order_link_id, event_kind, parent_event_id,
    amount_paise, event_on, evidence_reference, reason, warranty_end_on, obligation,
    client_request_id, recorded_at, recorded_by
  )
  VALUES (s, v_link.project_id, v_link.work_order_id, p_link, p_kind, p_parent, p_amount,
    p_on, p_evidence, p_reason, p_warranty_end, p_obligation, extensions.gen_random_uuid(),
    v_at, v_admin)
  RETURNING id INTO v_id;
  PERFORM private.demo_v2_audit(s, v_admin, 'admin',
    CASE WHEN p_kind = 'signed_variation' THEN 'major_works.signed_variation'
      ELSE 'major_works.commitment_event' END,
    'major_works_commitment_event', v_id::text, v_at,
    CASE WHEN p_kind = 'signed_variation'
      THEN pg_catalog.jsonb_build_object('order_link_id', p_link, 'amount_paise', p_amount)
      ELSE pg_catalog.jsonb_build_object('order_link_id', p_link, 'event_kind', p_kind,
        'amount_paise', p_amount) END,
    NULL, p_reason);
  RETURN v_id;
END;
$$;

CREATE FUNCTION private.demo_v2_finance_mw_link(
  p_st jsonb, p_d0 date, p_project uuid, p_order uuid, p_days integer
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  s uuid := (p_st ->> 's')::uuid;
  v_admin uuid := (p_st ->> 'admin')::uuid;
  v_at timestamptz := private.demo_v2_at(p_d0, p_days, time '15:05');
  v_id uuid;
BEGIN
  INSERT INTO public.major_works_order_links (
    society_id, project_id, work_order_id, client_request_id, created_at, created_by
  )
  VALUES (s, p_project, p_order, extensions.gen_random_uuid(), v_at, v_admin)
  RETURNING id INTO v_id;
  PERFORM private.demo_v2_audit(s, v_admin, 'admin', 'major_works.order_link',
    'major_works_order_link', v_id::text, v_at,
    pg_catalog.jsonb_build_object('project_id', p_project, 'work_order_id', p_order));
  RETURN v_id;
END;
$$;

CREATE FUNCTION private.demo_v2_finance_mw_tag(
  p_st jsonb, p_d0 date, p_project uuid, p_entry uuid, p_amount bigint, p_days integer
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  s uuid := (p_st ->> 's')::uuid;
  v_admin uuid := (p_st ->> 'admin')::uuid;
  v_at timestamptz := private.demo_v2_at(p_d0, p_days, time '12:40');
  v_id uuid;
BEGIN
  INSERT INTO public.major_works_spend_tags (
    society_id, project_id, entry_id, amount_paise, created_at, created_by, client_request_id
  )
  VALUES (s, p_project, p_entry, p_amount, v_at, v_admin, extensions.gen_random_uuid())
  RETURNING id INTO v_id;
  PERFORM private.demo_v2_audit(s, v_admin, 'admin', 'major_works.spend_tag.create',
    'major_works_spend_tag', v_id::text, v_at,
    pg_catalog.jsonb_build_object('project_id', p_project, 'entry_id', p_entry,
      'amount_paise', p_amount));
  RETURN v_id;
END;
$$;

CREATE FUNCTION private.demo_v2_finance_major_works(p_ctx jsonb, p_d0 date, p_st jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
#variable_conflict use_variable
DECLARE
  s uuid := (p_st ->> 's')::uuid;
  v_admin uuid := (p_st ->> 'admin')::uuid;
  v_deepa uuid := (p_st ->> 'deepa')::uuid;
  v_paint text := COALESCE(private.demo_v2_finance_vendor_name(p_ctx, 'painting'),
    'Om Sai Painting and Waterproofing');
  v_terrace uuid;
  v_tank uuid;
  v_p uuid;
  v_q1 uuid;
  v_q2 uuid;
  v_q3 uuid;
  v_q4 uuid;
  v_link uuid;
  v_cert uuid;
  v_hold uuid;
  v_work public.expense_fund_works;
  v_fc uuid;
  v_amt bigint;
  v_at timestamptz;
  v_id uuid;
  v_audit public.major_works_audits;
  v_prop public.major_works_proposals;
  v_c record;
  v_n integer := 0;
  v_tag uuid;
BEGIN
  -- Terrace waterproofing: the flagship project, bid out here and ordered through Vendors.
  v_terrace := private.demo_v2_finance_mw_project(p_st, p_d0,
    'Terrace waterproofing and repainting, Towers A and B', 'Tower A and Tower B terraces',
    'waterproofing', 'high', 184000000, 220, 'in_progress',
    pg_catalog.jsonb_build_object('planned_start_on', p_d0 - 100, 'planned_end_on', p_d0 + 40,
      'actual_start_on', p_d0 - 98, 'progress', 45,
      'notes', 'Leakage into top-floor flats A-1301, A-1304 and B-1302 since the 2025 monsoon. '
        || 'APP membrane over the old brickbat coba; parapets repainted in the same visit.',
      'approval_body', 'general_body', 'approval_date', p_d0 - 132,
      'typed_budget', 184000000, 'pr', p_st ->> 'pr_terrace', 'version', 9));
  PERFORM private.demo_v2_finance_mw_status(p_st, p_d0, v_terrace, 'planned', 'quoting', 200, NULL, NULL);
  v_q1 := private.demo_v2_finance_mw_quote(p_st, p_d0, v_terrace,
    CASE WHEN p_st ? 'quote_terrace' THEN (p_st ->> 'quote_terrace')::uuid END, v_paint,
    184000000, 'APP 4 mm membrane, parapet repainting, 7-year warranty', true, 190);
  v_q2 := private.demo_v2_finance_mw_quote(p_st, p_d0, v_terrace, NULL,
    'Shree Waterproofers', 169000000, 'APP 3 mm membrane, parapet repainting, 5-year warranty',
    true, 186);
  v_q3 := private.demo_v2_finance_mw_quote(p_st, p_d0, v_terrace, NULL,
    'Kumar Building Solutions', 212000000,
    'Remove brickbat coba, PU membrane, parapet repainting, 10-year warranty', true, 183);
  v_q4 := private.demo_v2_finance_mw_quote(p_st, p_d0, v_terrace, NULL,
    'Ace Roof Coatings', 98000000, 'Acrylic elastomeric coating only, no membrane', false, 181);
  v_at := private.demo_v2_at(p_d0, 176, time '18:00');
  UPDATE public.major_works_quotes SET excluded_at = v_at, excluded_by = v_admin,
    exclusion_reason = 'Coating only, not comparable with a membrane system.'
  WHERE id = v_q4;
  PERFORM private.demo_v2_audit(s, v_admin, 'admin', 'major_works.quote.exclude',
    'major_works_quote', v_q4::text, v_at, pg_catalog.jsonb_build_object('excluded', true,
      'reason', 'Coating only, not comparable with a membrane system.'));
  PERFORM private.demo_v2_finance_mw_criteria(p_st, p_d0, v_terrace,
    '[{"name":"Price","weight":40},{"name":"Warranty","weight":25},
      {"name":"Past work and references","weight":20},{"name":"Timeline","weight":15}]'::jsonb, 175);
  v_at := private.demo_v2_at(p_d0, 172, time '19:30');
  PERFORM private.demo_v2_audit(s, v_admin, 'admin', 'major_works.scoring.open',
    'major_works_project', v_terrace::text, v_at, '{"state":"open","reason":null}'::jsonb,
    '{"state":"setup"}'::jsonb);
  PERFORM private.demo_v2_finance_mw_scores(p_st, p_d0, v_terrace, pg_catalog.jsonb_build_array(
    pg_catalog.jsonb_build_object('quote', v_q1, 'scores', '[7,8,9,7]'::jsonb),
    pg_catalog.jsonb_build_object('quote', v_q2, 'scores', '[9,6,6,7]'::jsonb),
    pg_catalog.jsonb_build_object('quote', v_q3, 'scores', '[5,9,7,5]'::jsonb)), 165);
  v_at := private.demo_v2_at(p_d0, 150, time '20:00');
  PERFORM private.demo_v2_audit(s, v_admin, 'admin', 'major_works.scoring.close',
    'major_works_project', v_terrace::text, v_at, '{"state":"closed","reason":null}'::jsonb,
    '{"state":"open"}'::jsonb);
  UPDATE public.major_works_projects
  SET scoring_state = 'closed', scoring_opened_at = private.demo_v2_at(p_d0, 172, time '19:30'),
    scoring_opened_by = v_admin, scoring_closed_at = v_at, scoring_closed_by = v_admin
  WHERE id = v_terrace;
  -- The chosen quote and its project reference each other; skipped until the
  -- demo reset clears chosen_quote_id first, or the reset cannot break the loop.
  IF private.demo_v2_finance_reset_clears('chosen_quote_id') THEN
  UPDATE public.major_works_projects
  SET chosen_quote_id = v_q1,
    chosen_quote_reason = 'Highest weighted score; did the Tower C terrace in 2018 with no leaks since.'
  WHERE id = v_terrace;
  v_at := private.demo_v2_at(p_d0, 140, time '20:15');
  PERFORM private.demo_v2_audit(s, v_admin, 'admin', 'major_works.quote.choose',
    'major_works_project', v_terrace::text, v_at,
    pg_catalog.jsonb_build_object('quote_id', v_q1,
      'reason', 'Highest weighted score; did the Tower C terrace in 2018 with no leaks since.',
      'resolution_id', NULL), '{"quote_id":null}'::jsonb);
  END IF;
  PERFORM private.demo_v2_finance_mw_status(p_st, p_d0, v_terrace, 'quoting', 'approved', 132, NULL,
    pg_catalog.jsonb_build_object('approval_body', 'general_body', 'approval_date', p_d0 - 132));
  SELECT * INTO v_work FROM public.expense_fund_works
  WHERE society_id = s AND title = 'Terrace waterproofing and repainting, Towers A and B';
  IF FOUND THEN
    UPDATE public.major_works_projects
    SET budget_source = 'sanctioned_work', fund_work_id = v_work.id,
      linked_budget_paise = v_work.sanctioned_amount_paise
    WHERE id = v_terrace;
    PERFORM private.demo_v2_finance_mw_ev(p_st, v_terrace, 'budget',
      private.demo_v2_at(p_d0, 125, time '18:45'),
      pg_catalog.jsonb_build_object('status', 'approved'),
      pg_catalog.jsonb_build_object('status', 'approved', 'budget_source', 'typed',
        'fund_work_id', NULL, 'linked_budget_paise', NULL), NULL);
  END IF;
  PERFORM private.demo_v2_finance_mw_status(p_st, p_d0, v_terrace, 'approved', 'in_progress', 98,
    NULL, pg_catalog.jsonb_build_object('approval_body', 'general_body', 'approval_date', p_d0 - 132));
  PERFORM private.demo_v2_finance_mw_ev(p_st, v_terrace, 'update',
    private.demo_v2_at(p_d0, 12, time '19:20'), NULL,
    pg_catalog.jsonb_build_object('progress_percent', 30), NULL);
  INSERT INTO public.major_works_scenarios (
    society_id, project_id, name, amount_basis, typed_amount_paise, deduction_type,
    deduction_paise, fund_id, split, client_request_id, created_at, created_by, updated_at,
    updated_by
  )
  VALUES
    (s, v_terrace, 'Sinking fund covers sanctioned part', 'estimate', NULL, 'fund', NULL,
     (p_st ->> 'fund_sink')::uuid, 'area', extensions.gen_random_uuid(),
     private.demo_v2_at(p_d0, 138, time '21:00'), v_deepa,
     private.demo_v2_at(p_d0, 138, time '21:00'), v_deepa),
    (s, v_terrace, 'Full levy, equal per flat', 'typed', 184000000, 'none', NULL, NULL, 'equal',
     extensions.gen_random_uuid(), private.demo_v2_at(p_d0, 138, time '21:05'), v_deepa,
     private.demo_v2_at(p_d0, 138, time '21:05'), v_deepa),
    (s, v_terrace, 'Levy after Rs 13 lakh from funds', 'typed', 184000000, 'typed', 130000000,
     NULL, 'area', extensions.gen_random_uuid(), private.demo_v2_at(p_d0, 137, time '20:10'),
     v_admin, private.demo_v2_at(p_d0, 137, time '20:10'), v_admin);
  PERFORM private.demo_v2_audit(s, sc.created_by,
    CASE WHEN sc.created_by = v_admin THEN 'admin' ELSE 'committee' END,
    'major_works.scenario.save', 'major_works_scenario', sc.id::text, sc.created_at,
    pg_catalog.jsonb_build_object('name', sc.name, 'amount_basis', sc.amount_basis,
      'deduction_type', sc.deduction_type, 'split', sc.split))
  FROM public.major_works_scenarios AS sc WHERE sc.project_id = v_terrace;
  IF p_st ? 'wo_terrace' THEN
    v_link := private.demo_v2_finance_mw_link(p_st, p_d0, v_terrace,
      (p_st ->> 'wo_terrace')::uuid, 97);
    PERFORM private.demo_v2_finance_mw_commit(p_st, p_d0, v_link, 'signed_variation', NULL,
      4200000, p_d0 - 52, 'Variation order VO-01 signed by Om Sai and the secretary',
      'Extra crack stitching on the Tower A parapet found after the old coat came off.',
      NULL, NULL, 52);
    SELECT LEAST(57200000, COALESCE(private.major_works_order_accepted_value(s,
      (p_st ->> 'wo_terrace')::uuid), 0)) INTO v_amt;
    IF v_amt > 0 THEN
      v_cert := private.demo_v2_finance_mw_commit(p_st, p_d0, v_link, 'certificate', NULL,
        v_amt, p_d0 - 44, 'Engineer certificate EC-01 (measurement sheet MS-01)',
        'Tower A terrace membrane certified after the 48-hour flood test.', NULL, NULL, 44);
      v_hold := private.demo_v2_finance_mw_commit(p_st, p_d0, v_link, 'hold', v_cert,
        v_amt / 20, p_d0 - 44, 'Contract clause 9.2', 'Five per cent retention until the first monsoon.',
        NULL, NULL, 44);
      PERFORM private.demo_v2_finance_mw_commit(p_st, p_d0, v_link, 'warranty', NULL, 0, NULL,
        'Om Sai warranty letter OMS/W/118', NULL, ((p_d0 - 44) + interval '7 years')::date,
        'Free repair of any leak through the Tower A membrane, including the parapet joints.', 43);
    END IF;
  END IF;
  IF p_st ? 'entry_terrace' THEN
    SELECT e.amount_paise INTO v_amt FROM public.expense_book_entries AS e
    WHERE e.id = (p_st ->> 'entry_terrace')::uuid;
    PERFORM private.demo_v2_finance_mw_tag(p_st, p_d0, v_terrace,
      (p_st ->> 'entry_terrace')::uuid, v_amt, 28);
  END IF;

  -- Tank re-lining: completed last year, linked to its paid order.
  v_tank := private.demo_v2_finance_mw_project(p_st, p_d0, 'Sump and overhead tank re-lining',
    'Main sump and the three overhead tanks', 'plumbing', 'urgent', 36000000, 470, 'completed',
    pg_catalog.jsonb_build_object('planned_start_on', p_d0 - 440, 'planned_end_on', p_d0 - 410,
      'actual_start_on', p_d0 - 436, 'actual_end_on', p_d0 - 404, 'progress', 100,
      'notes', 'Epoxy food-grade lining after the 2025 audit found seepage and flaking.',
      'approval_body', 'committee', 'approval_date', p_d0 - 445, 'typed_budget', 36000000,
      'pr', p_st ->> 'pr_tank', 'version', 6));
  UPDATE public.major_works_projects SET scoring_state = 'not_scored',
    not_scored_reason = 'Urgent repair; committee compared three quotes in the Vendors request.'
  WHERE id = v_tank;
  PERFORM private.demo_v2_finance_mw_status(p_st, p_d0, v_tank, 'planned', 'quoting', 462, NULL, NULL);
  PERFORM private.demo_v2_finance_mw_status(p_st, p_d0, v_tank, 'quoting', 'approved', 445, NULL,
    pg_catalog.jsonb_build_object('approval_body', 'committee', 'approval_date', p_d0 - 445));
  PERFORM private.demo_v2_finance_mw_status(p_st, p_d0, v_tank, 'approved', 'in_progress', 436, NULL,
    pg_catalog.jsonb_build_object('approval_body', 'committee', 'approval_date', p_d0 - 445));
  PERFORM private.demo_v2_finance_mw_status(p_st, p_d0, v_tank, 'in_progress', 'completed', 403, NULL,
    pg_catalog.jsonb_build_object('approval_body', 'committee', 'approval_date', p_d0 - 445));
  IF p_st ? 'quote_tank' THEN
    PERFORM private.demo_v2_finance_mw_quote(p_st, p_d0, v_tank, (p_st ->> 'quote_tank')::uuid,
      v_paint, 36000000, 'Epoxy lining, sump and three overhead tanks', true, 455);
  END IF;
  IF p_st ? 'wo_tank' THEN
    v_link := private.demo_v2_finance_mw_link(p_st, p_d0, v_tank, (p_st ->> 'wo_tank')::uuid, 430);
  END IF;
  IF p_st ? 'entry_tank' THEN
    SELECT e.amount_paise INTO v_amt FROM public.expense_book_entries AS e
    WHERE e.id = (p_st ->> 'entry_tank')::uuid;
    PERFORM private.demo_v2_finance_mw_tag(p_st, p_d0, v_tank, (p_st ->> 'entry_tank')::uuid,
      v_amt, 400);
    -- A first tag went on the wrong project and was taken off.
    v_tag := private.demo_v2_finance_mw_tag(p_st, p_d0, v_terrace, (p_st ->> 'entry_tank')::uuid,
      v_amt / 2, 27);
    v_at := private.demo_v2_at(p_d0, 27, time '12:55');
    UPDATE public.major_works_spend_tags SET removed_at = v_at, removed_by = v_admin,
      removal_reason = 'Tank bill tagged to the terrace project by mistake.',
      removal_client_request_id = extensions.gen_random_uuid()
    WHERE id = v_tag;
    PERFORM private.demo_v2_audit(s, v_admin, 'admin', 'major_works.spend_tag.remove',
      'major_works_spend_tag', v_tag::text, v_at,
      pg_catalog.jsonb_build_object('removed', true), NULL,
      'Tank bill tagged to the terrace project by mistake.');
  END IF;

  -- The rest of the register, one per remaining status.
  SELECT id INTO v_fc FROM public.expense_repair_forecast_items
  WHERE society_id = s AND name = 'Lift modernisation (6 lifts)';
  v_p := private.demo_v2_finance_mw_project(p_st, p_d0, 'Lift modernisation, all towers',
    'Six passenger lifts, Towers A to C', 'lifts', 'medium', 9600000000, 45, 'planned',
    pg_catalog.jsonb_build_object('planned_start_on', p_d0 + 400, 'planned_end_on', p_d0 + 640,
      'forecast_item_id', v_fc,
      'notes', 'Controllers and drives are 14 years old; Sri Sai says spares end in 2028.'));

  v_p := private.demo_v2_finance_mw_project(p_st, p_d0, 'Basement drainage and ramp regrading',
    'Basement 1 and the Tower C ramp', 'structure', 'high', 680000000, 70, 'quoting',
    pg_catalog.jsonb_build_object('planned_start_on', p_d0 + 60, 'planned_end_on', p_d0 + 100,
      'notes', 'Ramp water floods B1 parking in heavy rain; add a trench drain and regrade.',
      'version', 2));
  PERFORM private.demo_v2_finance_mw_status(p_st, p_d0, v_p, 'planned', 'quoting', 55, NULL, NULL);
  v_q1 := private.demo_v2_finance_mw_quote(p_st, p_d0, v_p, NULL, 'Kumar Building Solutions',
    720000000, 'Trench drain, regrading and sump pump', true, 30);
  v_q2 := private.demo_v2_finance_mw_quote(p_st, p_d0, v_p, NULL, 'Venkatesh Civil Works',
    615000000, 'Trench drain and regrading, no pump', false, 22);
  v_q3 := private.demo_v2_finance_mw_quote(p_st, p_d0, v_p, NULL, 'Venkatesh Civil Works',
    615000000, 'Trench drain and regrading, no pump', false, 21);
  v_at := private.demo_v2_at(p_d0, 21, time '18:30');
  UPDATE public.major_works_quotes SET removed_at = v_at, removed_by = v_admin,
    removal_reason = 'Same quote entered twice.'
  WHERE id = v_q3;
  PERFORM private.demo_v2_audit(s, v_admin, 'admin', 'major_works.quote.remove',
    'major_works_quote', v_q3::text, v_at,
    '{"excluded":false,"reason":"Same quote entered twice."}'::jsonb);
  PERFORM private.demo_v2_finance_mw_criteria(p_st, p_d0, v_p,
    '[{"name":"Price","weight":50},{"name":"Scope","weight":30},{"name":"Timeline","weight":20}]'::jsonb,
    20);
  v_at := private.demo_v2_at(p_d0, 18, time '19:30');
  UPDATE public.major_works_projects SET scoring_state = 'open', scoring_opened_at = v_at,
    scoring_opened_by = v_admin
  WHERE id = v_p;
  PERFORM private.demo_v2_audit(s, v_admin, 'admin', 'major_works.scoring.open',
    'major_works_project', v_p::text, v_at, '{"state":"open","reason":null}'::jsonb,
    '{"state":"setup"}'::jsonb);
  INSERT INTO public.major_works_scores (
    society_id, project_id, quote_id, criterion_id, scorer_id, score, updated_at
  )
  SELECT s, v_p, q.id, c.id, v_deepa,
    CASE WHEN q.id = v_q1 THEN 6 + c.position % 3 ELSE 8 - c.position END,
    private.demo_v2_at(p_d0, 9, time '22:00')
  FROM public.major_works_criteria AS c
  CROSS JOIN public.major_works_quotes AS q
  WHERE c.project_id = v_p AND q.id IN (v_q1, v_q2);
  PERFORM private.demo_v2_audit(s, v_deepa, 'committee', 'major_works.scores.save',
    'major_works_project', v_p::text, private.demo_v2_at(p_d0, 9, time '22:00'),
    '{"score_count":6}'::jsonb);

  v_p := private.demo_v2_finance_mw_project(p_st, p_d0, 'Fire hydrant ring main replacement',
    'Podium hydrant ring and Tower B riser', 'fire_safety', 'urgent', 420000000, 120, 'approved',
    pg_catalog.jsonb_build_object('planned_start_on', p_d0 + 15, 'planned_end_on', p_d0 + 45,
      'notes', 'Fire NOC renewal flagged corroded GI sections at two hydrant points.',
      'approval_body', 'committee', 'approval_date', p_d0 - 16, 'typed_budget', 450000000,
      'version', 4));
  UPDATE public.major_works_projects SET scoring_state = 'not_scored',
    not_scored_reason = 'Only the fire-safety AMC vendor can certify the line for the NOC.'
  WHERE id = v_p;
  PERFORM private.demo_v2_finance_mw_status(p_st, p_d0, v_p, 'planned', 'quoting', 100, NULL, NULL);
  PERFORM private.demo_v2_finance_mw_quote(p_st, p_d0, v_p, NULL,
    COALESCE(private.demo_v2_finance_vendor_name(p_ctx, 'fire'), 'FireSafe Systems'), 420000000,
    'MS ring main, 2 hydrant valves, pressure test and NOC paperwork', true, 60);
  PERFORM private.demo_v2_finance_mw_ev(p_st, v_p, 'budget', private.demo_v2_at(p_d0, 20, time '20:00'),
    pg_catalog.jsonb_build_object('status', 'quoting', 'approval_body', NULL, 'approval_date', NULL),
    pg_catalog.jsonb_build_object('status', 'quoting', 'approval_body', NULL, 'approval_date', NULL,
      'typed_budget_paise', 0), NULL);
  PERFORM private.demo_v2_finance_mw_status(p_st, p_d0, v_p, 'quoting', 'approved', 16, NULL,
    pg_catalog.jsonb_build_object('approval_body', 'committee', 'approval_date', p_d0 - 16));

  v_p := private.demo_v2_finance_mw_project(p_st, p_d0, 'External repainting, Tower C',
    'Tower C facade', 'painting', 'medium', 980000000, 160, 'on_hold',
    pg_catalog.jsonb_build_object('planned_start_on', p_d0 + 90, 'planned_end_on', p_d0 + 150,
      'status_reason', 'Waiting until after the monsoon and the terrace job, to reuse the scaffolding contractor.',
      'resume_status', 'quoting', 'version', 3));
  PERFORM private.demo_v2_finance_mw_status(p_st, p_d0, v_p, 'planned', 'quoting', 150, NULL, NULL);
  PERFORM private.demo_v2_finance_mw_quote(p_st, p_d0, v_p, NULL, v_paint, 980000000,
    'Two coats exterior emulsion with crack filling', true, 140);
  PERFORM private.demo_v2_finance_mw_status(p_st, p_d0, v_p, 'quoting', 'on_hold', 110,
    'Waiting until after the monsoon and the terrace job, to reuse the scaffolding contractor.', NULL);

  v_p := private.demo_v2_finance_mw_project(p_st, p_d0, 'Clubhouse roof sheet replacement',
    'Clubhouse', 'structure', 'low', 140000000, 300, 'cancelled',
    pg_catalog.jsonb_build_object(
      'status_reason', 'Insurer paid for the storm damage and replaced the sheets under the claim.',
      'version', 3));
  PERFORM private.demo_v2_finance_mw_status(p_st, p_d0, v_p, 'planned', 'quoting', 290, NULL, NULL);
  PERFORM private.demo_v2_finance_mw_status(p_st, p_d0, v_p, 'quoting', 'cancelled', 250,
    'Insurer paid for the storm damage and replaced the sheets under the claim.', NULL);

  -- Structural audits: last year's full audit, a lift inspection, and a duplicate voided.
  FOR v_c IN
    SELECT * FROM (VALUES
      (1, 480, 'Dr. K. Ramaswamy, structural consultant',
       'Seepage at both terraces, flaking lining in the sump, hairline cracks on Tower A parapet. Columns and beams sound.',
       'major_repairs', 'in_progress', 730, 'audit'),
      (2, 75, 'Karnataka Lift Inspectorate',
       'Tower B lift 2 hoist ropes worn beyond limit; other lifts fit for use.',
       'minor_repairs', 'in_progress', 365, 'lift'),
      (3, 74, 'Karnataka Lift Inspectorate',
       'Tower B lift 2 hoist ropes worn beyond limit; other lifts fit for use.',
       'minor_repairs', 'pending', 365, 'dup')
    ) AS x(n, ago, auditor, findings, rating, repair, due_days, kind)
  LOOP
    v_at := private.demo_v2_at(p_d0, v_c.ago - 1, time '17:00');
    INSERT INTO public.major_works_audits (
      society_id, audit_on, auditor_name, findings, rating, repair_status, next_due_on,
      client_request_id, created_at, created_by, updated_at, updated_by
    )
    VALUES (s, p_d0 - v_c.ago, v_c.auditor, v_c.findings, v_c.rating, v_c.repair,
      CASE WHEN v_c.kind = 'audit' THEN p_d0 - v_c.ago + 730 ELSE p_d0 - v_c.ago + 365 END,
      extensions.gen_random_uuid(), v_at, v_admin, v_at, v_admin)
    RETURNING * INTO v_audit;
    IF v_c.kind = 'audit' THEN
      INSERT INTO public.major_works_audit_projects (society_id, audit_id, project_id)
      VALUES (s, v_audit.id, v_terrace), (s, v_audit.id, v_tank);
    END IF;
    INSERT INTO public.major_works_audit_events (
      society_id, audit_id, action, previous_values, after_values, project_ids, actor_id,
      created_at, client_request_id
    )
    VALUES (s, v_audit.id, 'create', NULL, private.major_works_audit_values(v_audit),
      CASE WHEN v_c.kind = 'audit' THEN pg_catalog.jsonb_build_array(v_terrace, v_tank)
        ELSE '[]'::jsonb END, v_admin, v_at, v_audit.client_request_id);
    PERFORM private.demo_v2_audit(s, v_admin, 'admin', 'major_works.audit.create',
      'major_works_audit', v_audit.id::text, v_at, private.major_works_audit_values(v_audit));
    IF v_c.kind = 'dup' THEN
      v_at := private.demo_v2_at(p_d0, 73, time '10:00');
      UPDATE public.major_works_audits SET voided_at = v_at, voided_by = v_admin,
        void_reason = 'Entered twice; keep the earlier record.', version = 2, updated_at = v_at
      WHERE id = v_audit.id RETURNING * INTO v_audit;
      INSERT INTO public.major_works_audit_events (
        society_id, audit_id, action, previous_values, after_values, project_ids, actor_id,
        created_at, client_request_id
      )
      VALUES (s, v_audit.id, 'void', private.major_works_audit_values(v_audit)
          || '{"voided_at":null,"void_reason":null,"version":1}'::jsonb,
        private.major_works_audit_values(v_audit), '[]'::jsonb, v_admin, v_at,
        extensions.gen_random_uuid());
      PERFORM private.demo_v2_audit(s, v_admin, 'admin', 'major_works.audit.void',
        'major_works_audit', v_audit.id::text, v_at, private.major_works_audit_values(v_audit),
        NULL, 'Entered twice; keep the earlier record.');
    END IF;
  END LOOP;

  -- Redevelopment: one developer offer under review with consents coming in, one turned down.
  v_at := private.demo_v2_at(p_d0, 75, time '11:00');
  INSERT INTO public.major_works_proposals (
    society_id, developer_name, received_on, stage, decision_due_on, extra_area_bp,
    monthly_rent_paise, corpus_paise, timeline_months, bank_guarantee_paise, other_terms,
    version, client_request_id, created_at, created_by, updated_at, updated_by
  )
  VALUES (s, 'Northstar Habitats', p_d0 - 76, 'under_review', p_d0 + 120, 3500, 4500000,
    150000000, 42, 2500000000,
    'Rent from vacating date; one extra covered parking per flat; club house rebuilt.',
    2, extensions.gen_random_uuid(), v_at, v_admin, private.demo_v2_at(p_d0, 60, time '19:00'), v_admin)
  RETURNING * INTO v_prop;
  INSERT INTO public.major_works_proposal_events (
    society_id, proposal_id, action, previous_values, after_values, actor_id, created_at,
    client_request_id
  )
  VALUES
    (s, v_prop.id, 'create', NULL, private.major_works_proposal_values(v_prop)
       || '{"stage":"received","version":1}'::jsonb, v_admin, v_at, v_prop.client_request_id),
    (s, v_prop.id, 'stage', private.major_works_proposal_values(v_prop)
       || '{"stage":"received","version":1}'::jsonb, private.major_works_proposal_values(v_prop),
     v_admin, private.demo_v2_at(p_d0, 60, time '19:00'), extensions.gen_random_uuid());
  PERFORM private.demo_v2_audit(s, v_admin, 'admin', 'major_works.proposal.create',
    'major_works_proposal', v_prop.id::text, v_at,
    private.major_works_proposal_values(v_prop) || '{"stage":"received","version":1}'::jsonb);
  PERFORM private.demo_v2_audit(s, v_admin, 'admin', 'major_works.proposal.stage',
    'major_works_proposal', v_prop.id::text, private.demo_v2_at(p_d0, 60, time '19:00'),
    private.major_works_proposal_values(v_prop),
    private.major_works_proposal_values(v_prop) || '{"stage":"received","version":1}'::jsonb);
  INSERT INTO public.major_works_milestones (
    society_id, proposal_id, title, planned_on, actual_on, status, note, position,
    client_request_id, created_at, created_by, updated_at, updated_by
  )
  SELECT s, v_prop.id, m.title, p_d0 + m.planned, CASE WHEN m.status = 'done' THEN p_d0 + m.actual END,
    m.status, m.note, m.n, extensions.gen_random_uuid(), private.demo_v2_at(p_d0, 58, time '20:00'),
    v_admin, private.demo_v2_at(p_d0, 58, time '20:00'), v_admin
  FROM (VALUES
    (1, 'Title and FSI report from society lawyer', -30, -26, 'done', 'Clear title; 2.5 FSI available.'),
    (2, 'Independent PMC appointed', -20, -18, 'done', NULL),
    (3, 'Special general body to discuss the offer', 25, NULL::integer, 'todo', NULL),
    (4, 'Soil test', 40, NULL, 'not_needed', 'Developer will do this after selection.'),
    (5, 'Collect member consents (70% needed)', 90, NULL, 'todo', NULL)
  ) AS m(n, title, planned, actual, status, note);
  PERFORM private.demo_v2_audit(s, v_admin, 'admin', 'major_works.milestone.save',
    'major_works_milestone', m.id::text, m.created_at,
    pg_catalog.jsonb_build_object('proposal_id', m.proposal_id, 'title', m.title,
      'status', m.status, 'position', m.position))
  FROM public.major_works_milestones AS m WHERE m.proposal_id = v_prop.id;
  -- Admin-recorded responses from the first owners who replied.
  FOR v_c IN
    SELECT c.unit_id, u.number, row_number() OVER (ORDER BY u.number) AS n
    FROM public.major_works_consents AS c
    JOIN public.units AS u ON u.id = c.unit_id
    WHERE c.proposal_id = v_prop.id
      AND private.demo_v2_finance_resettable('major_works_consent_events')
    ORDER BY u.number
    LIMIT 24
  LOOP
    v_at := private.demo_v2_at(p_d0, 50 - (v_c.n::integer), time '18:00');
    UPDATE public.major_works_consents
    SET status = CASE WHEN v_c.n % 4 = 0 THEN 'does_not_consent' ELSE 'consents' END,
      method = 'admin', recorded_on = v_at::date, recorded_by = v_admin, version = 2
    WHERE proposal_id = v_prop.id AND unit_id = v_c.unit_id;
    INSERT INTO public.major_works_consent_events (
      society_id, proposal_id, unit_id, previous_values, after_values, actor_id, created_at,
      client_request_id
    )
    VALUES (s, v_prop.id, v_c.unit_id,
      '{"status":"pending","method":null,"signed_form_path":null,"version":1}'::jsonb,
      pg_catalog.jsonb_build_object('status',
        CASE WHEN v_c.n % 4 = 0 THEN 'does_not_consent' ELSE 'consents' END,
        'method', 'admin', 'signed_form_path', NULL),
      v_admin, v_at, extensions.gen_random_uuid());
    PERFORM private.demo_v2_audit(s, v_admin, 'admin', 'major_works.consent.record',
      'major_works_consent', v_prop.id::text || ':' || v_c.unit_id::text, v_at,
      pg_catalog.jsonb_build_object('status',
        CASE WHEN v_c.n % 4 = 0 THEN 'does_not_consent' ELSE 'consents' END, 'method', 'admin'),
      '{"status":"pending","method":null,"signed_form_path":null,"version":1}'::jsonb);
    v_n := v_n + 1;
  END LOOP;

  v_at := private.demo_v2_at(p_d0, 150, time '11:30');
  INSERT INTO public.major_works_proposals (
    society_id, developer_name, received_on, stage, stage_reason, extra_area_bp,
    monthly_rent_paise, corpus_paise, timeline_months, other_terms, archived_at, archived_by,
    purge_at, version, client_request_id, created_at, created_by, updated_at, updated_by
  )
  VALUES (s, 'Vasudha Infra Projects', p_d0 - 151, 'rejected',
    'Offer gave only 15% extra area and no bank guarantee; the general body voted it down.',
    1500, 2800000, NULL, 60, 'Rent for 36 months only.',
    private.demo_v2_at(p_d0, 95, time '12:00'), v_admin,
    private.demo_v2_at(p_d0, 95, time '12:00') + interval '8 years', 3,
    extensions.gen_random_uuid(), v_at, v_admin, private.demo_v2_at(p_d0, 95, time '12:00'), v_admin)
  RETURNING * INTO v_prop;
  INSERT INTO public.major_works_proposal_events (
    society_id, proposal_id, action, previous_values, after_values, actor_id, created_at,
    client_request_id
  )
  VALUES
    (s, v_prop.id, 'create', NULL, private.major_works_proposal_values(v_prop)
       || '{"stage":"received","stage_reason":null,"archived_at":null,"purge_at":null,"version":1}'::jsonb,
     v_admin, v_at, v_prop.client_request_id),
    (s, v_prop.id, 'stage', private.major_works_proposal_values(v_prop)
       || '{"stage":"received","stage_reason":null,"archived_at":null,"purge_at":null,"version":1}'::jsonb,
     private.major_works_proposal_values(v_prop) || '{"archived_at":null,"purge_at":null,"version":2}'::jsonb,
     v_admin, private.demo_v2_at(p_d0, 100, time '20:30'), extensions.gen_random_uuid()),
    (s, v_prop.id, 'archive', private.major_works_proposal_values(v_prop)
       || '{"archived_at":null,"purge_at":null,"version":2}'::jsonb,
     private.major_works_proposal_values(v_prop), v_admin,
     private.demo_v2_at(p_d0, 95, time '12:00'), extensions.gen_random_uuid());
  PERFORM private.demo_v2_audit(s, v_admin, 'admin', 'major_works.' || x.action,
    'major_works_proposal', v_prop.id::text, x.at, x.after, x.before)
  FROM (VALUES
    ('proposal.create', v_at, private.major_works_proposal_values(v_prop)
       || '{"stage":"received","stage_reason":null,"archived_at":null,"purge_at":null,"version":1}'::jsonb,
     NULL::jsonb),
    ('proposal.stage', private.demo_v2_at(p_d0, 100, time '20:30'),
     private.major_works_proposal_values(v_prop) || '{"archived_at":null,"purge_at":null,"version":2}'::jsonb,
     private.major_works_proposal_values(v_prop)
       || '{"stage":"received","stage_reason":null,"archived_at":null,"purge_at":null,"version":1}'::jsonb),
    ('proposal.archive', private.demo_v2_at(p_d0, 95, time '12:00'),
     private.major_works_proposal_values(v_prop),
     private.major_works_proposal_values(v_prop) || '{"archived_at":null,"purge_at":null,"version":2}'::jsonb)
  ) AS x(action, at, after, before);

  RETURN p_st || pg_catalog.jsonb_build_object('mw_terrace', v_terrace, 'mw_tank', v_tank);
END;
$$;

-- One savings status change with its event row and audit.
CREATE FUNCTION private.demo_v2_finance_sv_status(
  p_society uuid,
  p_actor uuid,
  p_initiative uuid,
  p_from text,
  p_to text,
  p_at timestamptz,
  p_reason text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  INSERT INTO public.expense_savings_status_events (
    society_id, initiative_id, from_status, to_status, reason, created_at,
    created_by, client_request_id
  ) VALUES (
    p_society, p_initiative, p_from, p_to, p_reason, p_at, p_actor,
    extensions.gen_random_uuid()
  );
  UPDATE public.expense_savings_initiatives
  SET status = p_to, version = version + 1, updated_by = p_actor
  WHERE id = p_initiative;
  PERFORM private.demo_v2_audit(
    p_society, p_actor, 'admin', 'expense.savings.status_change',
    'expense_savings_initiative', p_initiative::text, p_at,
    pg_catalog.jsonb_build_object('status', p_to, 'reason', p_reason),
    pg_catalog.jsonb_build_object('status', p_from)
  );
END;
$$;

-- One savings evidence row (optionally voided a day later) with audits.
CREATE FUNCTION private.demo_v2_finance_sv_evidence(
  p_society uuid,
  p_actor uuid,
  p_d0 date,
  p_initiative uuid,
  p_amount bigint,
  p_days integer,
  p_note text,
  p_entry uuid,
  p_contract uuid,
  p_void_reason text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_id uuid := extensions.gen_random_uuid();
  v_on date := LEAST(p_d0 - p_days, CURRENT_DATE);
  v_at timestamptz := private.demo_v2_at(p_d0, p_days, time '18:15');
  v_void_at timestamptz := private.demo_v2_at(p_d0, p_days - 1, time '09:30');
BEGIN
  INSERT INTO public.expense_savings_evidence (
    id, society_id, initiative_id, amount_paise, evidenced_on, note,
    entry_id, vendor_contract_id, voided_at, voided_by, void_reason,
    client_request_id, created_at, created_by
  ) VALUES (
    v_id, p_society, p_initiative, p_amount, v_on, p_note, p_entry, p_contract,
    CASE WHEN p_void_reason IS NOT NULL THEN v_void_at END,
    CASE WHEN p_void_reason IS NOT NULL THEN p_actor END,
    p_void_reason, extensions.gen_random_uuid(), v_at, p_actor
  );
  PERFORM private.demo_v2_audit(
    p_society, p_actor, 'admin', 'expense.savings_evidence.create',
    'expense_savings_evidence', v_id::text, v_at,
    pg_catalog.jsonb_build_object(
      'initiative_id', p_initiative, 'amount_paise', p_amount,
      'evidenced_on', v_on, 'file_path', NULL
    )
  );
  IF p_void_reason IS NOT NULL THEN
    PERFORM private.demo_v2_audit(
      p_society, p_actor, 'admin', 'expense.savings_evidence.void',
      'expense_savings_evidence', v_id::text, v_void_at,
      pg_catalog.jsonb_build_object('reason', p_void_reason)
    );
  END IF;
END;
$$;

CREATE FUNCTION private.demo_v2_finance_savings(p_ctx jsonb, p_d0 date, p_st jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
#variable_conflict use_variable
DECLARE
  s uuid := (p_st ->> 's')::uuid;
  v_admin uuid := (p_st ->> 'admin')::uuid;
  v_lift uuid := private.demo_v2_finance_vendor(p_ctx, 'lift');
  v_contract uuid;
  v_lift_entry uuid;
  v_garden_entry uuid;
  v_ids jsonb := '{}'::jsonb;
  v_id uuid;
  r record;
BEGIN
  SELECT id INTO v_contract FROM public.vendor_contracts
  WHERE society_id = s AND vendor_id = v_lift
  ORDER BY start_date DESC LIMIT 1;
  SELECT private.demo_v2_finance_entry_of(e.id) INTO v_lift_entry
  FROM public.expenses e
  WHERE e.society_id = s AND e.status = 'posted'
    AND e.payee = private.demo_v2_finance_vendor_name(p_ctx, 'lift')
    AND e.spent_on <= p_d0 - 30
  ORDER BY e.spent_on DESC LIMIT 1;
  SELECT private.demo_v2_finance_entry_of(e.id) INTO v_garden_entry
  FROM public.expenses e
  WHERE e.society_id = s AND e.status = 'posted'
    AND e.payee = 'Manjunath (gardener)' AND e.spent_on <= p_d0 - 5
  ORDER BY e.spent_on DESC LIMIT 1;

  FOR r IN SELECT * FROM (VALUES
    ('lift', 'Renegotiate the lift AMC',
     'The old comprehensive AMC for six lifts cost Rs 4.2 lakh a year. Ask Sri Sai Lift Services to match the two competing quotes at renewal.',
     'renegotiation', 'deepa', 'AMC', 'lift', 42000000::bigint, 8400000::bigint, 420),
    ('garden', 'Move gardening in-house',
     'Replace the landscaping contract with a directly employed gardener and buy manure and saplings ourselves.',
     'vendor_change', 'harish', 'Housekeeping', 'garden', 19200000, 6000000, 260),
    ('led', 'LED retrofit of common-area lights',
     'Replace 310 tube lights and 64 sodium lamps in corridors, basements and the driveway with LED fittings and timers.',
     'energy_saving', 'suresh', 'Utilities', NULL, 114000000, 18000000, 150),
    ('tanker', 'Cut summer tanker orders with borewell recharge',
     'Add two recharge pits near Tower B so the borewell lasts longer in April and May.',
     'reduced_consumption', NULL, 'Utilities', 'tanker', 48000000, 12000000, 40),
    ('pest', 'Switch the pest control vendor',
     'A new vendor quoted 20% less for the same quarterly schedule.',
     'vendor_change', 'deepa', 'AMC', 'pest', 5000000, 1000000, 300)
  ) AS x(k, title, description, kind, owner, cat, vendor, base, expected, days)
  LOOP
    v_id := extensions.gen_random_uuid();
    v_ids := v_ids || pg_catalog.jsonb_build_object(r.k, v_id);
    INSERT INTO public.expense_savings_initiatives (
      id, society_id, title, description, kind, owner_user_id, category_id,
      vendor_id, baseline_annual_paise, expected_annual_paise, status,
      client_request_id, created_at, created_by, updated_at, updated_by
    ) VALUES (
      v_id, s, r.title, r.description, r.kind, (p_st ->> r.owner)::uuid,
      (p_st ->> ('cat_' || r.cat))::uuid,
      private.demo_v2_finance_vendor(p_ctx, r.vendor),
      r.base, r.expected, 'idea', extensions.gen_random_uuid(),
      private.demo_v2_at(p_d0, r.days, time '11:20'), v_admin,
      private.demo_v2_at(p_d0, r.days, time '11:20'), v_admin
    );
    PERFORM private.demo_v2_audit(
      s, v_admin, 'admin', 'expense.savings.create',
      'expense_savings_initiative', v_id::text,
      private.demo_v2_at(p_d0, r.days, time '11:20'),
      pg_catalog.jsonb_build_object(
        'title', r.title, 'kind', r.kind, 'status', 'idea',
        'baseline_annual_paise', r.base, 'expected_annual_paise', r.expected
      )
    );
  END LOOP;

  -- Lift AMC: realised; a duplicate evidence row was voided.
  v_id := (v_ids ->> 'lift')::uuid;
  PERFORM private.demo_v2_finance_sv_status(s, v_admin, v_id, 'idea', 'approved',
    private.demo_v2_at(p_d0, 405, time '19:10'), 'Committee approved asking for a matched quote.');
  PERFORM private.demo_v2_finance_sv_status(s, v_admin, v_id, 'approved', 'implementing',
    private.demo_v2_at(p_d0, 380, time '10:05'));
  PERFORM private.demo_v2_finance_sv_status(s, v_admin, v_id, 'implementing', 'realised',
    private.demo_v2_at(p_d0, 350, time '16:40'), 'New AMC signed at Rs 3.36 lakh a year.');
  PERFORM private.demo_v2_finance_sv_evidence(s, v_admin, p_d0, v_id, 8400000, 349,
    'Renewed AMC is Rs 84,000 a year lower than the old contract.', NULL, v_contract);
  IF v_lift_entry IS NOT NULL THEN
    PERFORM private.demo_v2_finance_sv_evidence(s, v_admin, p_d0, v_id, 2100000, 28,
      'Quarterly AMC invoice paid at the new rate.', v_lift_entry, NULL);
    PERFORM private.demo_v2_finance_sv_evidence(s, v_admin, p_d0, v_id, 2100000, 27,
      'Quarterly AMC invoice paid at the new rate.', v_lift_entry, NULL,
      'Recorded twice; the earlier row stands.');
  END IF;

  -- Gardening: implementing, first monthly saving evidenced.
  v_id := (v_ids ->> 'garden')::uuid;
  PERFORM private.demo_v2_finance_sv_status(s, v_admin, v_id, 'idea', 'approved',
    private.demo_v2_at(p_d0, 245, time '20:00'));
  PERFORM private.demo_v2_finance_sv_status(s, v_admin, v_id, 'approved', 'implementing',
    private.demo_v2_at(p_d0, 220, time '09:45'), 'Landscaping contract ended; gardener joined.');
  IF v_garden_entry IS NOT NULL THEN
    PERFORM private.demo_v2_finance_sv_evidence(s, v_admin, p_d0, v_id, 500000, 4,
      'Gardener salary Rs 11,000 against the old Rs 16,000 monthly contract.',
      v_garden_entry, NULL);
  END IF;

  -- LED retrofit: estimate revised down, then approved.
  v_id := (v_ids ->> 'led')::uuid;
  UPDATE public.expense_savings_initiatives
  SET expected_annual_paise = 15000000, version = version + 1, updated_by = v_admin
  WHERE id = v_id;
  PERFORM private.demo_v2_audit(
    s, v_admin, 'admin', 'expense.savings.update', 'expense_savings_initiative',
    v_id::text, private.demo_v2_at(p_d0, 120, time '21:10'),
    pg_catalog.jsonb_build_object(
      'title', 'LED retrofit of common-area lights', 'kind', 'energy_saving',
      'status', 'idea', 'baseline_annual_paise', 114000000,
      'expected_annual_paise', 15000000
    )
  );
  PERFORM private.demo_v2_finance_sv_status(s, v_admin, v_id, 'idea', 'approved',
    private.demo_v2_at(p_d0, 95, time '19:30'), 'Approved for Rs 2.6 lakh in the current budget.');

  PERFORM private.demo_v2_finance_sv_status(s, v_admin, (v_ids ->> 'pest')::uuid,
    'idea', 'dropped', private.demo_v2_at(p_d0, 270, time '18:50'),
    'PestAway matched the lower quote, so the switch is not needed.');

  RETURN p_st;
END;
$$;

CREATE FUNCTION private.demo_v2_finance_fp(p_text text)
RETURNS text
LANGUAGE sql
IMMUTABLE
SET search_path = ''
AS $$
  SELECT pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(p_text, 'UTF8')), 'hex');
$$;

-- One imported bank statement for a month, reconciled the way the allocation
-- screen leaves it. CSV months also carry a bank charge, a duplicated row and
-- two late rows still waiting to be matched.
CREATE FUNCTION private.demo_v2_finance_stmt_batch(
  p_st jsonb,
  p_d0 date,
  p_month date,
  p_format text,
  p_layout uuid
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
#variable_conflict use_variable
DECLARE
  s uuid := (p_st ->> 's')::uuid;
  v_admin uuid := (p_st ->> 'admin')::uuid;
  v_bank uuid := (p_st ->> 'bank')::uuid;
  v_end date := (p_month + interval '1 month - 1 day')::date;
  v_at timestamptz := private.demo_v2_finance_ts(p_d0, LEAST(v_end + 6, p_d0 - 1), time '10:40');
  v_csv boolean := p_format = 'csv';
  v_batch uuid := extensions.gen_random_uuid();
  v_file text := private.demo_v2_finance_fp(s::text || p_format || p_month::text);
  v_open bigint := private.expense_balance(s, v_bank, p_month - 1);
  v_bal bigint;
  v_n integer;
  v_in bigint;
  v_out bigint;
  v_charge bigint := 59000;
  v_row integer := 0;
  v_item uuid;
  v_dup uuid;
  v_undo_item uuid;
  v_undo_entry uuid;
  v_wrong uuid;
  v_alloc uuid;
  v_ids uuid[] := '{}';
  v_req uuid := extensions.gen_random_uuid();
  v_first record;
  e record;
BEGIN
  SELECT count(*),
    COALESCE(sum(amount_paise) FILTER (WHERE direction = 'in'), 0),
    COALESCE(sum(amount_paise) FILTER (WHERE direction = 'out'), 0)
  INTO v_n, v_in, v_out
  FROM public.expense_book_entries
  WHERE society_id = s AND account_id = v_bank AND entry_date BETWEEN p_month AND v_end;
  IF v_n < 4 THEN
    RETURN NULL;
  END IF;
  SELECT * INTO v_first FROM public.expense_book_entries
  WHERE society_id = s AND account_id = v_bank AND entry_date BETWEEN p_month AND v_end
    AND direction = 'out'
  ORDER BY entry_date, created_at, id LIMIT 1;

  INSERT INTO public.expense_statement_batches (
    id, society_id, account_id, layout_id, format, file_fingerprint, layout_version,
    page_count, source_row_count, selected_row_count, excluded_row_count,
    selected_in_paise, selected_out_paise, excluded_in_paise, excluded_out_paise,
    opening_balance_paise, credit_control_paise, debit_control_paise,
    closing_balance_paise, controls_verified, client_request_id, created_by, created_at
  ) VALUES (
    v_batch, s, v_bank, p_layout, p_format, v_file,
    CASE WHEN p_layout IS NOT NULL THEN 1 END,
    CASE WHEN v_csv THEN 0 ELSE 1 + (v_n - 1) / 12 END,
    CASE WHEN v_csv THEN v_n + 3 ELSE v_n END,
    CASE WHEN v_csv THEN v_n + 2 ELSE v_n END,
    CASE WHEN v_csv THEN 1 ELSE 0 END,
    v_in, v_out + CASE WHEN v_csv THEN v_charge + v_first.amount_paise ELSE 0 END, 0, 0,
    CASE WHEN NOT v_csv THEN v_open END,
    CASE WHEN NOT v_csv THEN v_in END,
    CASE WHEN NOT v_csv THEN v_out END,
    CASE WHEN NOT v_csv THEN v_open + v_in - v_out END,
    NOT v_csv, extensions.gen_random_uuid(), v_admin, v_at
  );

  v_bal := v_open;
  FOR e IN
    SELECT b.*, pg_catalog.row_number() OVER (ORDER BY b.entry_date, b.created_at, b.id) AS n
    FROM public.expense_book_entries AS b
    WHERE b.society_id = s AND b.account_id = v_bank
      AND b.entry_date BETWEEN p_month AND v_end
    ORDER BY b.entry_date, b.created_at, b.id
  LOOP
    v_row := v_row + 1;
    v_bal := v_bal + CASE WHEN e.direction = 'in' THEN e.amount_paise ELSE -e.amount_paise END;
    v_item := extensions.gen_random_uuid();
    INSERT INTO public.expense_statement_items (
      id, society_id, account_id, batch_id, statement_date, reference, party,
      direction, amount_paise, source_file_fingerprint, source_page, source_row,
      running_balance_paise, row_fingerprint, client_request_id, created_by, created_at
    ) VALUES (
      v_item, s, v_bank, v_batch, e.entry_date,
      CASE WHEN e.direction = 'in' THEN 'NEFT-CR-' ELSE 'NEFT-DR-' END
        || pg_catalog.upper(pg_catalog.substr(private.demo_v2_finance_fp(e.id::text), 1, 12)),
      pg_catalog.left(NULLIF(pg_catalog.btrim(e.counterparty), ''), 120),
      e.direction, e.amount_paise, v_file,
      CASE WHEN v_csv THEN 0 ELSE 1 + (v_row - 1) / 12 END,
      CASE WHEN v_csv THEN v_row + 1 ELSE 1 + (v_row - 1) % 12 END,
      v_bal, private.demo_v2_finance_fp(v_file || v_row::text),
      extensions.gen_random_uuid(), v_admin, v_at
    );
    IF v_csv AND e.n > v_n - 2 THEN
      CONTINUE;
    END IF;
    IF v_csv AND v_undo_item IS NULL AND e.direction = 'out' AND e.id <> v_first.id THEN
      SELECT id INTO v_wrong FROM public.expense_book_entries
      WHERE society_id = s AND account_id = v_bank AND direction = 'out'
        AND entry_date BETWEEN p_month AND v_end AND id <> e.id
        AND amount_paise >= e.amount_paise
      ORDER BY entry_date, id LIMIT 1;
      IF v_wrong IS NOT NULL THEN
        v_undo_item := v_item;
        v_undo_entry := e.id;
        CONTINUE;
      END IF;
    END IF;
    v_alloc := extensions.gen_random_uuid();
    v_ids := v_ids || v_alloc;
    INSERT INTO public.expense_statement_allocations (
      id, society_id, account_id, statement_item_id, book_entry_id, amount_paise,
      evidence_kind, client_request_id, created_by, created_at
    ) VALUES (
      v_alloc, s, v_bank, v_item, e.id, e.amount_paise, 'ordinary', v_req, v_admin,
      v_at + interval '30 minutes'
    );
    UPDATE public.expense_statement_items
    SET status = 'matched', matched_entry_id = e.id, decided_by = v_admin,
      decided_at = v_at + interval '30 minutes'
    WHERE id = v_item;
  END LOOP;

  PERFORM private.demo_v2_audit(
    s, v_admin, 'admin', 'expense.statement_import.confirm', 'expense_statement_batch',
    v_batch::text, v_at,
    pg_catalog.jsonb_build_object(
      'account_id', v_bank, 'format', p_format,
      'source_row_count', CASE WHEN v_csv THEN v_n + 3 ELSE v_n END,
      'selected_row_count', CASE WHEN v_csv THEN v_n + 2 ELSE v_n END,
      'excluded_row_count', CASE WHEN v_csv THEN 1 ELSE 0 END,
      'file_fingerprint', v_file
    )
  );

  IF v_csv THEN
    v_dup := extensions.gen_random_uuid();
    INSERT INTO public.expense_statement_items (
      id, society_id, account_id, batch_id, statement_date, reference, party,
      direction, amount_paise, source_file_fingerprint, source_page, source_row,
      running_balance_paise, row_fingerprint, duplicate_reason,
      client_request_id, created_by, created_at
    ) VALUES (
      v_dup, s, v_bank, v_batch, v_first.entry_date,
      'NEFT-DR-' || pg_catalog.upper(pg_catalog.substr(private.demo_v2_finance_fp(v_first.id::text), 1, 12)),
      pg_catalog.left(NULLIF(pg_catalog.btrim(v_first.counterparty), ''), 120),
      'out', v_first.amount_paise, v_file, 0, v_n + 2, NULL,
      private.demo_v2_finance_fp(v_file || 'dup'),
      'Same reference and amount as an earlier row in this file.',
      extensions.gen_random_uuid(), v_admin, v_at
    );
    INSERT INTO public.expense_statement_items (
      society_id, account_id, batch_id, statement_date, reference, party,
      direction, amount_paise, source_file_fingerprint, source_page, source_row,
      running_balance_paise, row_fingerprint, client_request_id, created_by, created_at
    ) VALUES (
      s, v_bank, v_batch, v_end, 'CHG-SMS-NEFT', 'HDFC Bank', 'out', v_charge, v_file,
      0, v_n + 3, v_bal - v_charge, private.demo_v2_finance_fp(v_file || 'charge'),
      extensions.gen_random_uuid(), v_admin, v_at
    );
    UPDATE public.expense_statement_items
    SET status = 'cancelled', cancel_reason = 'Duplicate row in the bank export; the first row is kept.',
      decided_by = v_admin, decided_at = v_at + interval '35 minutes'
    WHERE id = v_dup;
    PERFORM private.demo_v2_audit(
      s, v_admin, 'admin', 'expense.statement_item.cancel', 'expense_statement_item',
      v_dup::text, v_at + interval '35 minutes',
      '{"status":"cancelled","reason":"Duplicate row in the bank export; the first row is kept."}'::jsonb,
      '{"status":"unmatched"}'::jsonb
    );
  END IF;

  IF v_undo_item IS NOT NULL THEN
    v_alloc := extensions.gen_random_uuid();
    INSERT INTO public.expense_statement_allocations (
      id, society_id, account_id, statement_item_id, book_entry_id, amount_paise,
      evidence_kind, client_request_id, created_by, created_at,
      undone_by, undone_at, undo_reason
    )
    SELECT v_alloc, s, v_bank, v_undo_item, v_wrong, i.amount_paise, 'ordinary',
      extensions.gen_random_uuid(), v_admin, v_at + interval '10 minutes',
      v_admin, v_at + interval '20 minutes',
      'Matched to the wrong payment; two vendor payments went out that week.'
    FROM public.expense_statement_items AS i WHERE i.id = v_undo_item;
    PERFORM private.demo_v2_audit(
      s, v_admin, 'admin', 'expense.statement_allocations.confirm',
      'expense_statement_allocation', extensions.gen_random_uuid()::text,
      v_at + interval '10 minutes',
      pg_catalog.jsonb_build_object('account_id', v_bank,
        'allocation_ids', pg_catalog.jsonb_build_array(v_alloc), 'allocation_count', 1)
    );
    PERFORM private.demo_v2_audit(
      s, v_admin, 'admin', 'expense.statement_allocation.undo',
      'expense_statement_allocation', v_alloc::text, v_at + interval '20 minutes',
      '{"reason":"Matched to the wrong payment; two vendor payments went out that week."}'::jsonb,
      pg_catalog.jsonb_build_object('amount_paise',
        (SELECT amount_paise FROM public.expense_statement_items WHERE id = v_undo_item))
    );
    v_alloc := extensions.gen_random_uuid();
    v_ids := v_ids || v_alloc;
    INSERT INTO public.expense_statement_allocations (
      id, society_id, account_id, statement_item_id, book_entry_id, amount_paise,
      evidence_kind, client_request_id, created_by, created_at
    )
    SELECT v_alloc, s, v_bank, v_undo_item, v_undo_entry, i.amount_paise, 'ordinary',
      v_req, v_admin, v_at + interval '30 minutes'
    FROM public.expense_statement_items AS i WHERE i.id = v_undo_item;
    UPDATE public.expense_statement_items
    SET status = 'matched', matched_entry_id = v_undo_entry, decided_by = v_admin,
      decided_at = v_at + interval '30 minutes'
    WHERE id = v_undo_item;
  END IF;

  PERFORM private.demo_v2_audit(
    s, v_admin, 'admin', 'expense.statement_allocations.confirm',
    'expense_statement_allocation', v_req::text, v_at + interval '30 minutes',
    pg_catalog.jsonb_build_object('account_id', v_bank,
      'allocation_ids', pg_catalog.to_jsonb(v_ids),
      'allocation_count', pg_catalog.cardinality(v_ids))
  );
  RETURN v_batch;
END;
$$;

CREATE FUNCTION private.demo_v2_finance_statements(p_ctx jsonb, p_d0 date, p_st jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
#variable_conflict use_variable
DECLARE
  s uuid := (p_st ->> 's')::uuid;
  v_admin uuid := (p_st ->> 'admin')::uuid;
  v_bank uuid := (p_st ->> 'bank')::uuid;
  v_m0 date := pg_catalog.date_trunc('month', p_d0)::date;
  v_layout uuid := extensions.gen_random_uuid();
  v_at timestamptz := private.demo_v2_at(p_d0, 75, time '21:05');
  v_item uuid;
  e record;
BEGIN
  INSERT INTO public.expense_statement_layouts (
    id, society_id, account_id, format, name, mapping, client_request_id,
    created_by, created_at, updated_at
  ) VALUES (
    v_layout, s, v_bank, 'csv', 'HDFC NetBanking CSV export',
    '{"dateColumn":"Date","dateFormat":"dmy","amountMode":"debit_credit","debitColumn":"Withdrawal Amt.","creditColumn":"Deposit Amt.","referenceColumn":"Chq./Ref.No.","partyColumn":"Narration","balanceColumn":"Closing Balance","hasHeader":true}'::jsonb,
    extensions.gen_random_uuid(), v_admin, v_at, v_at
  );
  PERFORM private.demo_v2_audit(
    s, v_admin, 'admin', 'expense.statement_layout.save', 'expense_statement_layout',
    v_layout::text, v_at,
    pg_catalog.jsonb_build_object('account_id', v_bank, 'format', 'csv',
      'name', 'HDFC NetBanking CSV export')
  );

  PERFORM private.demo_v2_finance_stmt_batch(p_st, p_d0,
    (v_m0 - interval '2 months')::date, 'pdf', NULL);
  PERFORM private.demo_v2_finance_stmt_batch(p_st, p_d0,
    (v_m0 - interval '1 month')::date, 'csv', v_layout);

  -- Manual rows typed from the passbook for the current month.
  SELECT * INTO e FROM public.expense_book_entries
  WHERE society_id = s AND account_id = v_bank AND direction = 'in'
    AND entry_date >= v_m0 AND entry_date < p_d0
  ORDER BY entry_date LIMIT 1;
  IF FOUND THEN
    v_item := extensions.gen_random_uuid();
    INSERT INTO public.expense_statement_items (
      id, society_id, account_id, statement_date, reference, party, direction,
      amount_paise, status, matched_entry_id, decided_by, decided_at,
      client_request_id, created_by, created_at
    ) VALUES (
      v_item, s, v_bank, e.entry_date, 'CLG-' || pg_catalog.to_char(e.entry_date, 'DDMM'),
      pg_catalog.left(NULLIF(pg_catalog.btrim(e.counterparty), ''), 120), 'in',
      e.amount_paise, 'matched', e.id, v_admin,
      private.demo_v2_finance_ts(p_d0, e.entry_date + 1, time '19:20'),
      extensions.gen_random_uuid(), v_admin,
      private.demo_v2_finance_ts(p_d0, e.entry_date + 1, time '19:15')
    );
    PERFORM private.demo_v2_audit(
      s, v_admin, 'admin', 'expense.statement_item.record', 'expense_statement_item',
      v_item::text, private.demo_v2_finance_ts(p_d0, e.entry_date + 1, time '19:15'),
      pg_catalog.jsonb_build_object('account_id', v_bank, 'statement_date', e.entry_date,
        'direction', 'in', 'amount_paise', e.amount_paise)
    );
    PERFORM private.demo_v2_audit(
      s, v_admin, 'admin', 'expense.statement_item.match', 'expense_statement_item',
      v_item::text, private.demo_v2_finance_ts(p_d0, e.entry_date + 1, time '19:20'),
      pg_catalog.jsonb_build_object('status', 'matched', 'entry_id', e.id),
      '{"status":"unmatched"}'::jsonb
    );
  END IF;
  IF p_d0 - 3 >= v_m0 THEN
    v_item := extensions.gen_random_uuid();
    INSERT INTO public.expense_statement_items (
      id, society_id, account_id, statement_date, reference, party, direction,
      amount_paise, client_request_id, created_by, created_at
    ) VALUES (
      v_item, s, v_bank, p_d0 - 3, 'DC-ANNUAL-FEE', 'HDFC Bank', 'out', 118000,
      extensions.gen_random_uuid(), v_admin, private.demo_v2_at(p_d0, 2, time '18:40')
    );
    PERFORM private.demo_v2_audit(
      s, v_admin, 'admin', 'expense.statement_item.record', 'expense_statement_item',
      v_item::text, private.demo_v2_at(p_d0, 2, time '18:40'),
      pg_catalog.jsonb_build_object('account_id', v_bank, 'statement_date', p_d0 - 3,
        'direction', 'out', 'amount_paise', 118000)
    );
  END IF;
  RETURN p_st;
END;
$$;

CREATE FUNCTION private.demo_v2_finance_count(
  p_st jsonb,
  p_d0 date,
  p_on date,
  p_actor uuid,
  p_role text,
  p_diff bigint,
  p_note text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
#variable_conflict use_variable
DECLARE
  s uuid := (p_st ->> 's')::uuid;
  v_cash uuid := (p_st ->> 'cash')::uuid;
  v_id uuid := extensions.gen_random_uuid();
  v_book bigint := private.expense_balance(s, v_cash, p_on);
  v_at timestamptz := private.demo_v2_finance_ts(p_d0, p_on, time '18:30');
BEGIN
  INSERT INTO public.expense_cash_counts (
    id, society_id, account_id, count_date, counted_paise, book_paise, note, kind,
    counted_by, client_request_id, created_at
  ) VALUES (
    v_id, s, v_cash, p_on, GREATEST(v_book + p_diff, 0), v_book, p_note, 'routine',
    p_actor, extensions.gen_random_uuid(), v_at
  );
  PERFORM private.demo_v2_audit(
    s, p_actor, p_role, 'expense.cash_count.record', 'expense_cash_count', v_id::text, v_at,
    pg_catalog.jsonb_build_object('account_id', v_cash, 'count_date', p_on,
      'counted_paise', GREATEST(v_book + p_diff, 0), 'book_paise', v_book)
  );
END;
$$;

CREATE FUNCTION private.demo_v2_finance_cash(p_ctx jsonb, p_d0 date, p_st jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
#variable_conflict use_variable
DECLARE
  s uuid := (p_st ->> 's')::uuid;
  v_admin uuid := (p_st ->> 'admin')::uuid;
  v_old uuid := (p_st ->> 'suresh')::uuid;
  v_new uuid := (p_st ->> 'harish')::uuid;
  v_cash uuid := (p_st ->> 'cash')::uuid;
  v_hs date := (p_st ->> 'hs')::date;
  v_hand date := p_d0 - 120;
  v_first uuid := extensions.gen_random_uuid();
  v_second uuid := extensions.gen_random_uuid();
  v_count uuid := extensions.gen_random_uuid();
  v_book bigint := private.expense_balance(s, v_cash, p_d0 - 120);
  v_start timestamptz := private.demo_v2_finance_ts(p_d0, v_hs + 3, time '11:00');
  v_hand_at timestamptz := private.demo_v2_finance_ts(p_d0, p_d0 - 120, time '19:10');
  m date;
BEGIN
  INSERT INTO public.expense_petty_cash_custodians (
    id, society_id, account_id, custodian_user_id, started_at, started_by, ended_at
  ) VALUES (v_first, s, v_cash, v_old, v_start, v_admin, v_hand_at);
  PERFORM private.demo_v2_audit(
    s, v_admin, 'admin', 'expense.petty_cash.assign', 'expense_petty_cash_custodian',
    v_first::text, v_start,
    pg_catalog.jsonb_build_object('account_id', v_cash, 'custodian_user_id', v_old,
      'count_id', NULL, 'counted_paise', NULL, 'book_paise', NULL)
  );

  -- Month-end counts by the first custodian; one came up Rs 150 short.
  FOR m IN
    SELECT (g - interval '1 day')::date
    FROM pg_catalog.generate_series(
      pg_catalog.date_trunc('month', p_d0 - 300)::date,
      pg_catalog.date_trunc('month', p_d0 - 120)::date, interval '1 month') AS g
  LOOP
    PERFORM private.demo_v2_finance_count(p_st, p_d0, m, v_old, 'custodian',
      CASE WHEN pg_catalog.date_part('month', m)::integer % 4 = 0 THEN -15000 ELSE 0 END,
      CASE WHEN pg_catalog.date_part('month', m)::integer % 4 = 0
        THEN 'Rs 150 short; auto fare for the plumber was not written up.'
        ELSE 'Month-end count, matches the cash book.' END);
  END LOOP;

  INSERT INTO public.expense_cash_counts (
    id, society_id, account_id, count_date, counted_paise, book_paise, note, kind,
    counted_by, client_request_id, created_at
  ) VALUES (
    v_count, s, v_cash, v_hand, v_book, v_book,
    'Handover count with both custodians present; cash box and voucher file handed over.',
    'handover', v_admin, extensions.gen_random_uuid(), v_hand_at
  );
  INSERT INTO public.expense_petty_cash_custodians (
    id, society_id, account_id, custodian_user_id, started_at, started_by, count_id
  ) VALUES (v_second, s, v_cash, v_new, v_hand_at, v_admin, v_count);
  PERFORM private.demo_v2_audit(
    s, v_admin, 'admin', 'expense.petty_cash.assign', 'expense_petty_cash_custodian',
    v_second::text, v_hand_at,
    pg_catalog.jsonb_build_object('account_id', v_cash, 'custodian_user_id', v_new,
      'count_id', v_count, 'counted_paise', v_book, 'book_paise', v_book),
    pg_catalog.jsonb_build_object('account_id', v_cash, 'custodian_user_id', v_old)
  );

  FOR m IN
    SELECT (g - interval '1 day')::date
    FROM pg_catalog.generate_series(
      pg_catalog.date_trunc('month', p_d0 - 90)::date,
      pg_catalog.date_trunc('month', p_d0)::date, interval '1 month') AS g
    WHERE (g - interval '1 day')::date > v_hand
  LOOP
    PERFORM private.demo_v2_finance_count(p_st, p_d0, m, v_new, 'custodian',
      CASE WHEN m = (pg_catalog.date_trunc('month', p_d0) - interval '1 day')::date
        THEN 2000 ELSE 0 END,
      CASE WHEN m = (pg_catalog.date_trunc('month', p_d0) - interval '1 day')::date
        THEN 'Rs 20 extra; change from the diesel purchase not yet entered.'
        ELSE 'Month-end count, matches the cash book.' END);
  END LOOP;
  PERFORM private.demo_v2_finance_count(p_st, p_d0, p_d0 - 9, v_admin, 'admin', 0,
    'Surprise count by the treasurer.');
  RETURN p_st;
END;
$$;

-- Budget lines are drawn from a year of real book entries so the budget and
-- actuals screens line up.
CREATE FUNCTION private.demo_v2_finance_budget(
  p_st jsonb,
  p_d0 date,
  p_fy integer,
  p_base date,
  p_factor numeric,
  p_status text,
  p_created date,
  p_decided date,
  p_body text,
  p_note text,
  p_copy_year integer DEFAULT NULL,
  p_copy_bp integer DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
#variable_conflict use_variable
DECLARE
  s uuid := (p_st ->> 's')::uuid;
  v_admin uuid := (p_st ->> 'admin')::uuid;
  v_id uuid := extensions.gen_random_uuid();
  v_at timestamptz := private.demo_v2_finance_ts(p_d0, p_created, time '20:30');
  v_dec timestamptz := private.demo_v2_finance_ts(p_d0, p_decided, time '21:15');
  v_end date := (p_base + interval '1 year - 1 day')::date;
  v_lines integer;
BEGIN
  INSERT INTO public.expense_budgets (
    id, society_id, financial_year, status, copy_source_year, copy_percent_bp,
    approved_body, approved_on, approval_note, approved_by, approved_at,
    discarded_by, discarded_at, discard_reason, version, client_request_id,
    created_at, created_by, updated_at, updated_by
  ) VALUES (
    v_id, s, p_fy, p_status, p_copy_year, p_copy_bp,
    CASE WHEN p_status = 'approved' THEN p_body END,
    CASE WHEN p_status = 'approved' THEN p_decided END,
    CASE WHEN p_status = 'approved' THEN p_note END,
    CASE WHEN p_status = 'approved' THEN v_admin END,
    CASE WHEN p_status = 'approved' THEN v_dec END,
    CASE WHEN p_status = 'discarded' THEN v_admin END,
    CASE WHEN p_status = 'discarded' THEN v_dec END,
    CASE WHEN p_status = 'discarded' THEN p_note END,
    CASE WHEN p_status = 'draft' THEN 1 ELSE 2 END,
    extensions.gen_random_uuid(), v_at, v_admin, COALESCE(v_dec, v_at), v_admin
  );
  INSERT INTO public.expense_budget_lines (
    society_id, budget_id, category_id, income_type, phasing, annual_paise,
    month_paise, created_at, created_by
  )
  SELECT s, v_id, x.category_id, x.income_type, x.phasing, x.annual,
    private.expense_budget_spread(x.annual, x.phasing, NULL), v_at, v_admin
  FROM (
    SELECT b.category_id, NULL::text AS income_type,
      CASE c.name WHEN 'Insurance & taxes' THEN 'first_month' WHEN 'AMC' THEN 'quarterly'
        WHEN 'Events' THEN 'half_yearly' ELSE 'equal_monthly' END AS phasing,
      (pg_catalog.round(sum(b.amount_paise) * p_factor / 100000.0) * 100000)::bigint AS annual
    FROM public.expense_book_entries AS b
    JOIN public.expense_categories AS c ON c.id = b.category_id
    WHERE b.society_id = s AND b.direction = 'out' AND b.entry_date BETWEEN p_base AND v_end
    GROUP BY b.category_id, c.name
    UNION ALL
    SELECT NULL, k.income_type, k.phasing,
      (pg_catalog.round(sum(b.amount_paise) * p_factor / 100000.0) * 100000)::bigint
    FROM (VALUES ('billing', 'other', 'equal_monthly'), ('interest', 'interest', 'quarterly'),
      ('donation', 'donation', 'half_yearly')) AS k(income_type, kind, phasing)
    JOIN public.expense_book_entries AS b
      ON b.society_id = s AND b.direction = 'in' AND b.entry_date BETWEEN p_base AND v_end
      AND (b.income_kind = k.kind OR (k.kind = 'other' AND b.billing_payment_id IS NOT NULL))
    GROUP BY k.income_type, k.phasing
  ) AS x
  WHERE x.annual > 0;
  GET DIAGNOSTICS v_lines = ROW_COUNT;
  PERFORM private.demo_v2_audit(
    s, v_admin, 'admin', 'expense.budget.save', 'expense_budget', v_id::text, v_at,
    pg_catalog.jsonb_build_object('financial_year', p_fy, 'line_count', v_lines, 'version', 1)
  );
  IF p_status = 'approved' THEN
    PERFORM private.demo_v2_audit(
      s, v_admin, 'admin', 'expense.budget.approve', 'expense_budget', v_id::text, v_dec,
      pg_catalog.jsonb_build_object('status', 'approved', 'approved_body', p_body,
        'approved_on', p_decided),
      '{"status":"draft","version":1}'::jsonb
    );
  ELSIF p_status = 'discarded' THEN
    PERFORM private.demo_v2_audit(
      s, v_admin, 'admin', 'expense.budget.discard', 'expense_budget', v_id::text, v_dec,
      pg_catalog.jsonb_build_object('status', 'discarded', 'reason', p_note),
      '{"status":"draft","version":1}'::jsonb
    );
  END IF;
  RETURN v_id;
END;
$$;

CREATE FUNCTION private.demo_v2_finance_bchange(
  p_st jsonb,
  p_d0 date,
  p_budget uuid,
  p_cat text,
  p_direction text,
  p_amount bigint,
  p_month integer,
  p_reason text,
  p_on date,
  p_pair uuid DEFAULT NULL,
  p_void_reason text DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
#variable_conflict use_variable
DECLARE
  s uuid := (p_st ->> 's')::uuid;
  v_admin uuid := (p_st ->> 'admin')::uuid;
  v_id uuid := extensions.gen_random_uuid();
  v_at timestamptz := private.demo_v2_finance_ts(p_d0, p_on, time '21:40');
  v_void timestamptz := private.demo_v2_finance_ts(p_d0, LEAST(p_on + 3, p_d0 - 1), time '10:15');
BEGIN
  INSERT INTO public.expense_budget_changes (
    id, society_id, budget_id, category_id, direction, amount_paise, effective_month,
    month_paise, reason, approved_body, approved_on, approved_by, approved_at, pair_id,
    voided_by, voided_at, void_reason, client_request_id, created_at, created_by
  ) VALUES (
    v_id, s, p_budget, (p_st ->> ('cat_' || p_cat))::uuid, p_direction, p_amount, p_month,
    private.expense_budget_change_spread(p_amount, p_month), p_reason, 'committee', p_on,
    v_admin, v_at, p_pair,
    CASE WHEN p_void_reason IS NOT NULL THEN v_admin END,
    CASE WHEN p_void_reason IS NOT NULL THEN v_void END,
    p_void_reason, extensions.gen_random_uuid(), v_at, v_admin
  );
  IF p_pair IS NULL OR p_direction = 'decrease' THEN
    PERFORM private.demo_v2_audit(
      s, v_admin, 'admin', 'expense.budget.change', 'expense_budget_change', v_id::text, v_at,
      pg_catalog.jsonb_build_object('budget_id', p_budget,
        'change_kind', CASE WHEN p_pair IS NOT NULL THEN 'move' ELSE p_direction END,
        'amount_paise', p_amount, 'pair_id', p_pair)
    );
  END IF;
  IF p_void_reason IS NOT NULL THEN
    PERFORM private.demo_v2_audit(
      s, v_admin, 'admin', 'expense.budget.change_void', 'expense_budget_change', v_id::text,
      v_void, pg_catalog.jsonb_build_object('voided', true, 'reason', p_void_reason),
      pg_catalog.jsonb_build_object('voided', false, 'pair_id', p_pair)
    );
  END IF;
  RETURN v_id;
END;
$$;

CREATE FUNCTION private.demo_v2_finance_budgets(p_ctx jsonb, p_d0 date, p_st jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
#variable_conflict use_variable
DECLARE
  v_fy_cur date := pg_catalog.make_date(
    pg_catalog.date_part('year', p_d0 - interval '3 months')::integer, 4, 1);
  v_fy integer := pg_catalog.date_part('year', v_fy_cur)::integer;
  v_prev date := (v_fy_cur - interval '1 year')::date;
  v_last uuid;
  v_cur uuid;
  v_target uuid;
  v_start date;
  v_pair uuid := extensions.gen_random_uuid();
BEGIN
  v_last := private.demo_v2_finance_budget(p_st, p_d0, v_fy - 1, v_prev, 0.96, 'approved',
    v_prev - 40, v_prev - 18, 'general_body', 'Adopted at the special general meeting.');
  PERFORM private.demo_v2_finance_budget(p_st, p_d0, v_fy, v_prev, 1.05, 'discarded',
    v_fy_cur - 55, v_fy_cur - 30, NULL,
    'Superseded: the security agency revised its rates after the draft was made.');
  v_cur := private.demo_v2_finance_budget(p_st, p_d0, v_fy, v_prev, 1.08, 'approved',
    v_fy_cur - 28, v_fy_cur - 12, 'committee',
    'Approved by the committee; to be ratified at the next AGM.');
  IF p_d0 >= v_fy_cur + 255 AND NOT EXISTS (
    SELECT 1
    FROM public.expense_budgets AS existing
    WHERE existing.society_id = (p_ctx ->> 'societyId')::uuid
      AND existing.financial_year = v_fy + 1
      AND existing.status <> 'discarded'
  ) THEN
    PERFORM private.demo_v2_finance_budget(p_st, p_d0, v_fy + 1, v_prev, 1.14, 'draft',
      p_d0 - 6, NULL, NULL, NULL, v_fy, 600);
  END IF;

  -- Mid-year changes go on whichever budget has passed its eighth month.
  IF p_d0 >= v_fy_cur + 245 THEN
    v_target := v_cur;
    v_start := v_fy_cur;
  ELSE
    v_target := v_last;
    v_start := v_prev;
  END IF;
  PERFORM private.demo_v2_finance_bchange(p_st, p_d0, v_target, 'Security', 'increase',
    12000000, 7, 'State minimum wage revision for security guards from October.',
    v_start + 176);
  PERFORM private.demo_v2_finance_bchange(p_st, p_d0, v_target, 'Repairs', 'decrease',
    5000000, 8, 'Move unused repairs budget to cover the lift AMC escalation.',
    v_start + 208, v_pair);
  PERFORM private.demo_v2_finance_bchange(p_st, p_d0, v_target, 'AMC', 'increase',
    5000000, 8, 'Move unused repairs budget to cover the lift AMC escalation.',
    v_start + 208, v_pair);
  PERFORM private.demo_v2_finance_bchange(p_st, p_d0, v_target, 'Events', 'increase',
    2500000, 8, 'Extra lighting and sound for the Diwali celebration.',
    v_start + 212, NULL, 'Entered twice; the Diwali amount is already in the events line.');
  RETURN p_st;
END;
$$;

CREATE FUNCTION private.demo_v2_finance_rev(
  p_st jsonb,
  p_kind text,
  p_id uuid,
  p_no integer,
  p_before jsonb,
  p_after jsonb,
  p_at timestamptz
)
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path = ''
AS $$
  INSERT INTO public.expense_audit_revisions (
    society_id, entity_type, entity_id, revision_number, before_data, after_data,
    created_at, created_by, client_request_id
  ) VALUES (
    (p_st ->> 's')::uuid, p_kind, p_id, p_no, p_before, p_after, p_at,
    (p_st ->> 'admin')::uuid, extensions.gen_random_uuid()
  );
$$;

CREATE FUNCTION private.demo_v2_finance_reviews(p_ctx jsonb, p_d0 date, p_st jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
#variable_conflict use_variable
DECLARE
  s uuid := (p_st ->> 's')::uuid;
  v_admin uuid := (p_st ->> 'admin')::uuid;
  v_harish uuid := (p_st ->> 'harish')::uuid;
  v_deepa uuid := (p_st ->> 'deepa')::uuid;
  v_fy_cur date := pg_catalog.make_date(
    pg_catalog.date_part('year', p_d0 - interval '3 months')::integer, 4, 1);
  v_old date := (v_fy_cur - interval '2 years')::date;
  v_prev date := (v_fy_cur - interval '1 year')::date;
  v_report date := CASE WHEN v_fy_cur + 150 <= p_d0 - 14 THEN v_fy_cur + 150 END;
  v_ack timestamptz := private.demo_v2_finance_ts(p_d0, v_prev + 150, time '20:05');
  v_id uuid;
  v_row jsonb;
  v_q record;
  v_n integer := 0;
BEGIN
  INSERT INTO public.expense_audit_acknowledgements (
    society_id, warning_acknowledged_text, acknowledged_at, acknowledged_by, client_request_id
  ) VALUES (
    s, 'The audit tracker and AGM draft do not replace an auditor, accountant or legal advice. They record society-entered facts and are not a statutory report, certification or submission.',
    v_ack, v_admin, extensions.gen_random_uuid()
  );
  PERFORM private.demo_v2_audit(
    s, v_admin, 'admin', 'expense.audit_warning.acknowledge',
    'expense_audit_acknowledgement', s::text, v_ack,
    pg_catalog.jsonb_build_object('warning_acknowledged_text', 'The audit tracker and AGM draft do not replace an auditor, accountant or legal advice. They record society-entered facts and are not a statutory report, certification or submission.')
  );

  -- Closed audit of the first year on Homeish.
  v_id := extensions.gen_random_uuid();
  INSERT INTO public.expense_audit_years (
    id, society_id, financial_year_start, auditor_name, auditor_firm, appointed_on,
    appointment_reference, report_received_on, placed_before_agm_on, filed_on,
    opinion, opinion_text, version, created_at, created_by, updated_at, updated_by
  ) VALUES (
    v_id, s, v_old, 'CA Ramesh Iyengar', 'Iyengar & Rao, Chartered Accountants',
    v_old + 166, 'AGM resolution 6 of ' || pg_catalog.date_part('year', v_old)::text,
    v_prev + 125, v_prev + 165, v_prev + 190, 'unmodified',
    'The accounts give a true and fair view of the society''s receipts, payments and funds for the year.',
    2, v_ack, v_admin, private.demo_v2_finance_ts(p_d0, v_prev + 190, time '18:00'), v_admin
  );
  SELECT pg_catalog.to_jsonb(y) INTO v_row FROM public.expense_audit_years AS y WHERE y.id = v_id;
  PERFORM private.demo_v2_finance_rev(p_st, 'audit_year', v_id, 1, NULL,
    v_row || '{"report_received_on":null,"placed_before_agm_on":null,"filed_on":null,"opinion":null,"opinion_text":null,"version":1}'::jsonb,
    v_ack + interval '10 minutes');
  PERFORM private.demo_v2_finance_rev(p_st, 'audit_year', v_id, 2,
    v_row || '{"report_received_on":null,"placed_before_agm_on":null,"filed_on":null,"opinion":null,"opinion_text":null,"version":1}'::jsonb,
    v_row, private.demo_v2_finance_ts(p_d0, v_prev + 190, time '18:00'));

  -- Current audit: appointed at the last AGM, queries still coming in.
  v_id := extensions.gen_random_uuid();
  INSERT INTO public.expense_audit_years (
    id, society_id, financial_year_start, auditor_name, auditor_firm, appointed_on,
    appointment_reference, report_received_on, opinion, opinion_text, version,
    created_at, created_by, updated_at, updated_by
  ) VALUES (
    v_id, s, v_prev, 'CA Ramesh Iyengar', 'Iyengar & Rao, Chartered Accountants',
    v_prev + 166, 'AGM resolution 4 of ' || pg_catalog.date_part('year', v_prev)::text,
    v_report,
    CASE WHEN v_report IS NOT NULL THEN 'qualified' END,
    CASE WHEN v_report IS NOT NULL THEN 'Except that petty cash vouchers for three months were not signed by the custodian, the accounts give a true and fair view.' END,
    CASE WHEN v_report IS NOT NULL THEN 2 ELSE 1 END,
    private.demo_v2_finance_ts(p_d0, v_prev + 170, time '19:00'), v_admin,
    private.demo_v2_finance_ts(p_d0, COALESCE(v_report, v_prev + 170), time '19:00'), v_admin
  );
  SELECT pg_catalog.to_jsonb(y) INTO v_row FROM public.expense_audit_years AS y WHERE y.id = v_id;
  PERFORM private.demo_v2_finance_rev(p_st, 'audit_year', v_id, 1, NULL,
    v_row || '{"report_received_on":null,"opinion":null,"opinion_text":null,"version":1}'::jsonb,
    private.demo_v2_finance_ts(p_d0, v_prev + 170, time '19:00'));
  IF v_report IS NOT NULL THEN
    PERFORM private.demo_v2_finance_rev(p_st, 'audit_year', v_id, 2,
      v_row || '{"report_received_on":null,"opinion":null,"opinion_text":null,"version":1}'::jsonb,
      v_row, private.demo_v2_finance_ts(p_d0, v_report, time '19:00'));
  END IF;

  FOR v_q IN
    SELECT * FROM (VALUES
      (1, 'Expenses', 'Provide the three quotes for the borewell motor replacement.', 70, 'Quotes from Aqua Pumps, Sri Ganesh Electricals and Bharath Motors attached; the lowest was chosen.', 82),
      (2, 'Petty cash', 'Several petty cash vouchers in June to August are unsigned. Please explain.', 75, 'The custodian was travelling; vouchers have now been countersigned by the treasurer.', 95),
      (3, 'Funds', 'Reconcile the sinking fund transfer with the AGM resolution amount.', 100, NULL, NULL),
      (4, 'Receipts', 'Confirm the TDS certificate for fixed deposit interest.', 118, NULL, NULL)
    ) AS q(no, area, question, asked, response, answered)
  LOOP
    CONTINUE WHEN v_fy_cur + v_q.asked > p_d0 - 2;
    v_id := extensions.gen_random_uuid();
    v_n := v_n + 1;
    INSERT INTO public.expense_audit_queries (
      id, society_id, audit_year_id, query_number, query_date, area, question,
      assignee_user_id, due_date, response, response_date, version,
      created_at, created_by, updated_at, updated_by
    )
    SELECT v_id, s, y.id, v_q.no, v_fy_cur + v_q.asked, v_q.area, v_q.question,
      CASE WHEN v_q.no % 2 = 0 THEN v_harish ELSE v_deepa END, v_fy_cur + v_q.asked + 21,
      CASE WHEN v_fy_cur + v_q.answered < p_d0 THEN v_q.response END,
      CASE WHEN v_fy_cur + v_q.answered < p_d0 THEN v_fy_cur + v_q.answered END,
      CASE WHEN v_fy_cur + v_q.answered < p_d0 THEN 2 ELSE 1 END,
      private.demo_v2_finance_ts(p_d0, v_fy_cur + v_q.asked, time '17:30'), v_admin,
      private.demo_v2_finance_ts(p_d0, COALESCE(
        CASE WHEN v_fy_cur + v_q.answered < p_d0 THEN v_fy_cur + v_q.answered END,
        v_fy_cur + v_q.asked), time '17:30'), v_admin
    FROM public.expense_audit_years AS y
    WHERE y.society_id = s AND y.financial_year_start = v_prev;
    SELECT pg_catalog.to_jsonb(q) INTO v_row FROM public.expense_audit_queries AS q WHERE q.id = v_id;
    PERFORM private.demo_v2_finance_rev(p_st, 'query', v_id, 1, NULL,
      v_row || '{"response":null,"response_date":null,"version":1}'::jsonb,
      private.demo_v2_finance_ts(p_d0, v_fy_cur + v_q.asked, time '17:30'));
    IF v_row ->> 'response' IS NOT NULL THEN
      PERFORM private.demo_v2_finance_rev(p_st, 'query', v_id, 2,
        v_row || '{"response":null,"response_date":null,"version":1}'::jsonb, v_row,
        private.demo_v2_finance_ts(p_d0, v_fy_cur + v_q.answered, time '17:30'));
    END IF;
  END LOOP;

  FOR v_q IN
    SELECT * FROM (VALUES
      ('Bank charges of Rs 4,720 were booked under Administration instead of a separate bank charges head.', 92, 'Reclassified in the books and a bank charges note added to the accounts.', 110),
      ('No register of fixed assets for gym equipment bought during the year.', 96, NULL, NULL)
    ) AS o(description, raised, note, corrected)
  LOOP
    CONTINUE WHEN v_fy_cur + v_q.raised > p_d0 - 2;
    v_id := extensions.gen_random_uuid();
    INSERT INTO public.expense_audit_objections (
      id, society_id, audit_year_id, description, owner_user_id, due_date,
      correction_note, corrected_on, version, created_at, created_by, updated_at, updated_by
    )
    SELECT v_id, s, y.id, v_q.description, v_harish, v_fy_cur + v_q.raised + 30,
      CASE WHEN v_fy_cur + v_q.corrected < p_d0 THEN v_q.note END,
      CASE WHEN v_fy_cur + v_q.corrected < p_d0 THEN v_fy_cur + v_q.corrected END,
      CASE WHEN v_fy_cur + v_q.corrected < p_d0 THEN 2 ELSE 1 END,
      private.demo_v2_finance_ts(p_d0, v_fy_cur + v_q.raised, time '18:10'), v_admin,
      private.demo_v2_finance_ts(p_d0, v_fy_cur + v_q.raised, time '18:10'), v_admin
    FROM public.expense_audit_years AS y
    WHERE y.society_id = s AND y.financial_year_start = v_prev;
    SELECT pg_catalog.to_jsonb(o) INTO v_row FROM public.expense_audit_objections AS o WHERE o.id = v_id;
    PERFORM private.demo_v2_finance_rev(p_st, 'objection', v_id, 1, NULL,
      v_row || '{"correction_note":null,"corrected_on":null,"version":1}'::jsonb,
      private.demo_v2_finance_ts(p_d0, v_fy_cur + v_q.raised, time '18:10'));
    IF v_row ->> 'correction_note' IS NOT NULL THEN
      PERFORM private.demo_v2_finance_rev(p_st, 'objection', v_id, 2,
        v_row || '{"correction_note":null,"corrected_on":null,"version":1}'::jsonb, v_row,
        private.demo_v2_finance_ts(p_d0, v_fy_cur + v_q.corrected, time '18:10'));
    END IF;
  END LOOP;

  v_id := extensions.gen_random_uuid();
  INSERT INTO public.expense_agm_drafts (
    id, society_id, financial_year_start, written_sections, version,
    created_at, created_by, updated_at, updated_by
  ) VALUES (
    v_id, s, v_prev,
    '[{"title":"Treasurer''s note","body":"Maintenance collections stayed above 94% through the year. The biggest increases were security wages and summer water tankers. The sinking fund received its full transfer and two fixed deposits were renewed at better rates."},{"title":"Plans for the coming year","body":"Terrace waterproofing for Towers A and B, LED retrofit of common areas and recharge pits to reduce tanker orders."}]'::jsonb,
    1, private.demo_v2_at(p_d0, 12, time '22:00'), v_admin,
    private.demo_v2_at(p_d0, 12, time '22:00'), v_admin
  );
  SELECT pg_catalog.to_jsonb(d) INTO v_row FROM public.expense_agm_drafts AS d WHERE d.id = v_id;
  PERFORM private.demo_v2_finance_rev(p_st, 'agm_draft', v_id, 1, NULL, v_row,
    private.demo_v2_at(p_d0, 12, time '22:00'));
  RETURN p_st;
END;
$$;

-- Locks only the oldest financial year. Later demo groups may still post book
-- entries into recent months, and locked months reject them.
CREATE FUNCTION private.demo_v2_finance_close(p_ctx jsonb, p_d0 date, p_st jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
#variable_conflict use_variable
DECLARE
  s uuid := (p_st ->> 's')::uuid;
  v_admin uuid := (p_st ->> 'admin')::uuid;
  v_fy_cur date := pg_catalog.make_date(
    pg_catalog.date_part('year', p_d0 - interval '3 months')::integer, 4, 1);
  v_upto date := (v_fy_cur - interval '1 year 1 month')::date;
  v_reopen date := v_upto;
  v_at timestamptz;
  m date;
BEGIN
  IF v_upto < (p_st ->> 'hs')::date THEN
    RETURN p_st;
  END IF;
  -- A late bank credit made the treasurer reopen the year's last month.
  v_at := private.demo_v2_finance_ts(p_d0, v_reopen + 75, time '20:00');
  PERFORM private.demo_v2_audit(
    s, v_admin, 'admin', 'expense.month.close', 'expense_month', v_reopen::text,
    private.demo_v2_finance_ts(p_d0, v_reopen + 45, time '20:00'),
    '{"closed":true}'::jsonb, '{"closed":false}'::jsonb
  );
  PERFORM private.demo_v2_audit(
    s, v_admin, 'admin', 'expense.month.reopen', 'expense_month', v_reopen::text, v_at,
    '{"closed":false,"reason":"Bank reversed wrongly levied NEFT charges for March; posting the credit."}'::jsonb,
    '{"closed":true}'::jsonb
  );
  PERFORM private.demo_v2_finance_income(s, p_d0, (p_st ->> 'bank')::uuid,
    (v_reopen + interval '1 month - 1 day')::date, 59000, 'other', 'HDFC Bank',
    'CHG-REV', 'Reversal of NEFT charges levied in error', v_admin);
  FOR m IN
    SELECT g::date FROM pg_catalog.generate_series(
      (p_st ->> 'hs')::date, v_upto, interval '1 month') AS g
  LOOP
    v_at := private.demo_v2_finance_ts(p_d0,
      CASE WHEN m = v_reopen THEN v_reopen + 76 ELSE m + 45 END, time '20:10');
    INSERT INTO public.expense_month_locks (society_id, month, locked_at, locked_by)
    VALUES (s, m, v_at, v_admin);
    PERFORM private.demo_v2_audit(
      s, v_admin, 'admin', 'expense.month.close', 'expense_month', m::text, v_at,
      '{"closed":true}'::jsonb, '{"closed":false}'::jsonb
    );
  END LOOP;
  RETURN p_st;
END;
$$;

--@@FUNDS@@

CREATE FUNCTION private.demo_v2_finance(p_ctx jsonb, p_reset_day date)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
#variable_conflict use_variable
DECLARE
  s uuid := (p_ctx ->> 'societyId')::uuid;
  v_st jsonb;
BEGIN
  IF NOT COALESCE((p_ctx ->> 'fullModules')::boolean, false)
    OR NOT private.module_enabled(s, 'expense')
  THEN
    RETURN;
  END IF;
  PERFORM private.demo_v2_act_as((p_ctx #>> '{admin,userId}')::uuid);
  v_st := private.demo_v2_finance_setup(p_ctx, p_reset_day);
  v_st := private.demo_v2_finance_books(p_ctx, p_reset_day, v_st);
  IF private.module_enabled(s, 'vendor') THEN
    v_st := private.demo_v2_finance_vendor_flow(p_ctx, p_reset_day, v_st);
  END IF;
  v_st := private.demo_v2_finance_funds(p_ctx, p_reset_day, v_st);
  IF private.module_enabled(s, 'major_works') THEN
    v_st := private.demo_v2_finance_major_works(p_ctx, p_reset_day, v_st);
  END IF;
  IF private.demo_v2_finance_resettable('expense_savings_initiatives')
    AND private.demo_v2_finance_resettable('expense_savings_evidence')
  THEN
    v_st := private.demo_v2_finance_savings(p_ctx, p_reset_day, v_st);
  END IF;
  v_st := private.demo_v2_finance_statements(p_ctx, p_reset_day, v_st);
  v_st := private.demo_v2_finance_cash(p_ctx, p_reset_day, v_st);
  v_st := private.demo_v2_finance_budgets(p_ctx, p_reset_day, v_st);
  v_st := private.demo_v2_finance_reviews(p_ctx, p_reset_day, v_st);
  -- Month locks go last: they reject book entries in the locked months.
  v_st := private.demo_v2_finance_close(p_ctx, p_reset_day, v_st);
  --@@MAINCALLS@@
  PERFORM private.demo_v2_act_as_service();
END;
$$;

REVOKE ALL ON FUNCTION private.demo_v2_finance(jsonb, date)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.demo_v2_finance_ts(date, date, time)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.demo_v2_finance_vendor(jsonb, text)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.demo_v2_finance_vendor_name(jsonb, text)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.demo_v2_finance_expense(
  uuid, date, uuid, uuid, date, text, bigint, text, text, text, text, uuid, uuid, text
) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.demo_v2_finance_entry_of(uuid)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.demo_v2_finance_income(
  uuid, date, uuid, date, bigint, text, text, text, text, uuid
) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.demo_v2_finance_reverse(uuid, date, uuid, date, text, uuid)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.demo_v2_finance_transfer(
  uuid, date, uuid, uuid, date, bigint, text, text, uuid
) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.demo_v2_finance_transfer_reverse(
  uuid, date, uuid, date, text, uuid
) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.demo_v2_finance_setup(jsonb, date)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.demo_v2_finance_spend(
  jsonb, date, text, date, text, numeric, text, text, text
) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.demo_v2_finance_h(text, integer)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.demo_v2_finance_books(jsonb, date, jsonb)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.demo_v2_finance_pr(jsonb, date, text, text, text, bigint, integer)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.demo_v2_finance_quote(jsonb, date, uuid, uuid, bigint, text, integer)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.demo_v2_finance_pr_submit(jsonb, date, uuid, uuid, integer, text)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.demo_v2_finance_pr_approve(jsonb, date, uuid, uuid, integer)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.demo_v2_finance_wo(jsonb, date, uuid, uuid, text, integer, integer, jsonb)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.demo_v2_finance_wo_status(jsonb, date, uuid, text, integer)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.demo_v2_finance_line(uuid, integer)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.demo_v2_finance_goods(jsonb, date, uuid, text, integer, integer, integer, integer, uuid, uuid, text, text, integer)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.demo_v2_finance_service(jsonb, date, uuid, integer, text, text, text, uuid, text, integer)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.demo_v2_finance_bill(jsonb, date, uuid, text, integer, bigint, integer)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.demo_v2_finance_split(jsonb, date, uuid, jsonb, integer)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.demo_v2_finance_order_alloc(uuid, integer, integer, bigint)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.demo_v2_finance_pay(jsonb, date, uuid, text, text, integer, bigint)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.demo_v2_finance_vendor_flow(jsonb, date, jsonb)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.demo_v2_finance_alloc(jsonb, uuid, jsonb, timestamptz, uuid, text)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.demo_v2_finance_funds(jsonb, date, jsonb)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.demo_v2_finance_mw_ev(jsonb, uuid, text, timestamptz, jsonb, jsonb, text)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.demo_v2_finance_mw_project(jsonb, date, text, text, text, text, bigint, integer, text, jsonb)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.demo_v2_finance_mw_status(jsonb, date, uuid, text, text, integer, text, jsonb)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.demo_v2_finance_mw_quote(jsonb, date, uuid, uuid, text, bigint, text, boolean, integer)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.demo_v2_finance_mw_criteria(jsonb, date, uuid, jsonb, integer)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.demo_v2_finance_mw_scores(jsonb, date, uuid, jsonb, integer)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.demo_v2_finance_mw_commit(jsonb, date, uuid, text, uuid, bigint, date, text, text, date, text, integer)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.demo_v2_finance_mw_link(jsonb, date, uuid, uuid, integer)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.demo_v2_finance_mw_tag(jsonb, date, uuid, uuid, bigint, integer)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.demo_v2_finance_major_works(jsonb, date, jsonb)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.demo_v2_finance_sv_status(uuid, uuid, uuid, text, text, timestamptz, text)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.demo_v2_finance_sv_evidence(uuid, uuid, date, uuid, bigint, integer, text, uuid, uuid, text)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.demo_v2_finance_savings(jsonb, date, jsonb)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.demo_v2_finance_resettable(text)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.demo_v2_finance_reset_clears(text)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.demo_v2_finance_fp(text)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.demo_v2_finance_stmt_batch(jsonb, date, date, text, uuid)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.demo_v2_finance_statements(jsonb, date, jsonb)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.demo_v2_finance_count(jsonb, date, date, uuid, text, bigint, text)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.demo_v2_finance_cash(jsonb, date, jsonb)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.demo_v2_finance_budget(jsonb, date, integer, date, numeric, text, date, date, text, text, integer, integer)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.demo_v2_finance_bchange(jsonb, date, uuid, text, text, bigint, integer, text, date, uuid, text)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.demo_v2_finance_budgets(jsonb, date, jsonb)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.demo_v2_finance_rev(jsonb, text, uuid, integer, jsonb, jsonb, timestamptz)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.demo_v2_finance_reviews(jsonb, date, jsonb)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.demo_v2_finance_close(jsonb, date, jsonb)
  FROM PUBLIC, anon, authenticated, service_role;
--@@REVOKES@@
