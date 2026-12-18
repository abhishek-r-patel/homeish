-- P73.1: explicit fixed service plans, previewable local dates and legacy schedule projection.
CREATE TABLE public.amc_service_plans (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  society_id uuid NOT NULL REFERENCES public.societies (id) ON DELETE RESTRICT,
  contract_id uuid NOT NULL,
  revision integer NOT NULL CHECK (revision > 0),
  first_due_date date NOT NULL,
  services_per_year integer NOT NULL CHECK (services_per_year BETWEEN 1 AND 12),
  notice_days integer NOT NULL DEFAULT 0 CHECK (notice_days >= 0),
  confirmed_dates date[] NOT NULL,
  reason text,
  predecessor_plan_id uuid,
  created_by uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT amc_service_plans_contract_same_society_fkey
    FOREIGN KEY (society_id, contract_id)
    REFERENCES public.amc_contracts (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT amc_service_plans_predecessor_same_society_fkey
    FOREIGN KEY (society_id, predecessor_plan_id)
    REFERENCES public.amc_service_plans (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT amc_service_plans_reason_check CHECK (
    reason IS NULL
    OR (reason = btrim(reason) AND char_length(reason) BETWEEN 1 AND 500)
  ),
  CONSTRAINT amc_service_plans_dates_check CHECK (
    cardinality(confirmed_dates) > 0
    AND confirmed_dates[1] = first_due_date
    AND array_position(confirmed_dates, NULL) IS NULL
  ),
  CONSTRAINT amc_service_plans_society_id_id_key UNIQUE (society_id, id),
  CONSTRAINT amc_service_plans_revision_key
    UNIQUE (society_id, contract_id, revision)
);

CREATE INDEX amc_service_plans_current_idx
  ON public.amc_service_plans (society_id, contract_id, revision DESC);
CREATE INDEX amc_service_plans_predecessor_idx
  ON public.amc_service_plans (predecessor_plan_id)
  WHERE predecessor_plan_id IS NOT NULL;

CREATE TABLE public.amc_service_rounds (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  society_id uuid NOT NULL REFERENCES public.societies (id) ON DELETE RESTRICT,
  plan_id uuid NOT NULL,
  contract_id uuid NOT NULL,
  round_number integer NOT NULL CHECK (round_number > 0),
  due_date date NOT NULL,
  superseded_at timestamptz,
  superseded_by_plan_id uuid,
  CONSTRAINT amc_service_rounds_plan_same_society_fkey
    FOREIGN KEY (society_id, plan_id)
    REFERENCES public.amc_service_plans (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT amc_service_rounds_contract_same_society_fkey
    FOREIGN KEY (society_id, contract_id)
    REFERENCES public.amc_contracts (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT amc_service_rounds_superseder_same_society_fkey
    FOREIGN KEY (society_id, superseded_by_plan_id)
    REFERENCES public.amc_service_plans (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT amc_service_rounds_plan_number_key
    UNIQUE (society_id, plan_id, round_number),
  CONSTRAINT amc_service_rounds_society_id_id_key UNIQUE (society_id, id),
  CONSTRAINT amc_service_rounds_supersede_check CHECK (
    (superseded_at IS NULL) = (superseded_by_plan_id IS NULL)
  )
);

CREATE INDEX amc_service_rounds_contract_due_idx
  ON public.amc_service_rounds (society_id, contract_id, due_date, id);
CREATE UNIQUE INDEX amc_service_rounds_live_contract_due_idx
  ON public.amc_service_rounds (society_id, contract_id, due_date)
  WHERE superseded_at IS NULL;

ALTER TABLE public.amc_service_plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.amc_service_rounds ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.amc_service_plans, public.amc_service_rounds
  FROM PUBLIC, anon, authenticated, service_role;
CREATE POLICY amc_service_plans_no_direct_access
  ON public.amc_service_plans FOR ALL TO authenticated USING (false) WITH CHECK (false);
CREATE POLICY amc_service_rounds_no_direct_access
  ON public.amc_service_rounds FOR ALL TO authenticated USING (false) WITH CHECK (false);

CREATE FUNCTION private.amc_generate_service_dates(
  p_first_due_date date,
  p_frequency integer,
  p_end_date date
)
RETURNS date[]
LANGUAGE plpgsql
IMMUTABLE
SET search_path = ''
AS $$
DECLARE
  result date[] := ARRAY[]::date[];
  candidate date;
  index integer := 0;
BEGIN
  IF p_first_due_date IS NULL
    OR p_end_date IS NULL
    OR p_first_due_date > p_end_date
    OR p_frequency IS NULL
    OR p_frequency NOT BETWEEN 1 AND 12
  THEN
    RETURN result;
  END IF;
  LOOP
    candidate := p_first_due_date
      + pg_catalog.round(index::numeric * 365.0 / p_frequency)::integer;
    EXIT WHEN candidate > p_end_date;
    IF array_length(result, 1) IS NULL
      OR result[array_length(result, 1)] IS DISTINCT FROM candidate
    THEN
      result := array_append(result, candidate);
    END IF;
    index := index + 1;
  END LOOP;
  RETURN result;
END;
$$;

REVOKE ALL ON FUNCTION private.amc_generate_service_dates(date, integer, date)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.amc_generate_service_dates(date, integer, date)
  TO authenticated, service_role;

CREATE FUNCTION public.amc_service_plan_preview(
  p_society_id uuid,
  p_contract_id uuid,
  p_first_due_date date,
  p_frequency integer,
  p_notice_days integer
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  contract_row public.amc_contracts;
  dates date[];
  today date := private.housekeeping_local_date(p_society_id);
BEGIN
  PERFORM private.amc_authorize(p_society_id, false);
  SELECT * INTO contract_row
  FROM public.amc_contracts
  WHERE society_id = p_society_id AND id = p_contract_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Contract not found.' USING ERRCODE = 'P0002';
  END IF;
  IF p_first_due_date IS NULL
    OR p_first_due_date < today
    OR p_first_due_date < contract_row.start_date
    OR p_first_due_date > contract_row.end_date
    OR p_frequency IS NULL
    OR p_frequency NOT BETWEEN 1 AND 12
    OR p_notice_days IS NULL
    OR p_notice_days < 0
    OR contract_row.end_date - p_notice_days < contract_row.start_date
  THEN
    RAISE EXCEPTION 'Choose a future service date inside the contract and valid notice days.'
      USING ERRCODE = '22023';
  END IF;
  dates := private.amc_generate_service_dates(
    p_first_due_date, p_frequency, contract_row.end_date
  );
  RETURN pg_catalog.jsonb_build_object(
    'contract_id', contract_row.id,
    'contract_version', contract_row.updated_at,
    'today', today,
    'first_due_date', p_first_due_date,
    'frequency', p_frequency,
    'notice_days', p_notice_days,
    'notice_deadline', contract_row.end_date - p_notice_days,
    'dates', dates
  );
END;
$$;

REVOKE ALL ON FUNCTION public.amc_service_plan_preview(uuid, uuid, date, integer, integer)
  FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.amc_service_plan_preview(uuid, uuid, date, integer, integer)
  TO authenticated;

CREATE FUNCTION private.amc_contract_schedule(
  p_contract public.amc_contracts
)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  WITH latest_plan AS (
    SELECT plan.*
    FROM public.amc_service_plans AS plan
    WHERE plan.society_id = p_contract.society_id
      AND plan.contract_id = p_contract.id
    ORDER BY plan.revision DESC, plan.id DESC
    LIMIT 1
  ), last_visit AS (
    SELECT max(visit.visit_date) AS visit_date
    FROM public.amc_visits AS visit
    WHERE visit.society_id = p_contract.society_id
      AND visit.contract_id = p_contract.id
  ), fixed_next AS (
    SELECT min(round.due_date) AS due_date
    FROM public.amc_service_rounds AS round
    JOIN latest_plan AS plan
      ON plan.id = round.plan_id
    WHERE round.society_id = p_contract.society_id
      AND round.superseded_at IS NULL
      AND round.due_date >= private.housekeeping_local_date(p_contract.society_id)
  )
  SELECT pg_catalog.jsonb_build_object(
    'schedule_mode', CASE WHEN latest_plan.id IS NULL
      THEN 'estimated' ELSE 'fixed' END,
    'plan_id', latest_plan.id,
    'plan_revision', latest_plan.revision,
    'frequency', COALESCE(latest_plan.services_per_year, p_contract.services_per_year),
    'last_visit_date', last_visit.visit_date,
    'next_service_date', CASE
      WHEN latest_plan.id IS NOT NULL THEN fixed_next.due_date
      WHEN last_visit.visit_date IS NOT NULL AND p_contract.services_per_year IS NOT NULL
        THEN last_visit.visit_date
          + pg_catalog.round(365.0 / p_contract.services_per_year)::integer
      ELSE NULL
    END,
    'notice_days', latest_plan.notice_days,
    'notice_deadline', CASE
      WHEN latest_plan.id IS NULL THEN NULL
      ELSE p_contract.end_date - latest_plan.notice_days
    END
  )
  FROM latest_plan
  FULL JOIN last_visit ON true
  CROSS JOIN fixed_next
$$;

REVOKE ALL ON FUNCTION private.amc_contract_schedule(public.amc_contracts)
  FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.amc_workspace(p_society_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  local_today date;
  windows record;
BEGIN
  PERFORM private.amc_authorize(p_society_id, false);
  local_today := private.housekeeping_local_date(p_society_id);
  SELECT * INTO windows FROM private.vendor_expiry_windows(p_society_id);
  RETURN jsonb_build_object(
    'today', local_today,
    'can_manage', private.has_role(p_society_id, ARRAY['admin']::text[]),
    'settings', jsonb_build_object(
      'due_soon_days', windows.due_soon_days,
      'urgent_days', windows.urgent_days
    ),
    'contracts', COALESCE((
      SELECT jsonb_agg(to_jsonb(contract) || jsonb_build_object(
        'status', private.vendor_term_status(
          contract.start_date, contract.end_date, NULL, local_today,
          windows.due_soon_days, windows.urgent_days
        ),
        'successor_id', (
          SELECT successor.id FROM public.amc_contracts AS successor
          WHERE successor.predecessor_id = contract.id
        ),
        'asset_category_name', category.name,
        'last_visit_date', (schedule.value->>'last_visit_date')::date,
        'next_service_date', (schedule.value->>'next_service_date')::date,
        'schedule_mode', schedule.value->>'schedule_mode',
        'fixed_plan_id', schedule.value->>'plan_id',
        'notice_days', (schedule.value->>'notice_days')::integer,
        'notice_deadline', (schedule.value->>'notice_deadline')::date,
        'service_overdue', COALESCE(
          (schedule.value->>'next_service_date')::date < local_today, false
        )
      ) ORDER BY contract.end_date, contract.id)
      FROM public.amc_contracts AS contract
      LEFT JOIN public.asset_categories AS category
        ON category.society_id = contract.society_id
        AND category.id = contract.asset_category_id
      CROSS JOIN LATERAL (
        SELECT private.amc_contract_schedule(contract) AS value
      ) AS schedule
      WHERE contract.society_id = p_society_id
    ), '[]'::jsonb),
    'visits', COALESCE((
      SELECT jsonb_agg(to_jsonb(visit) ORDER BY visit_date DESC, id)
      FROM public.amc_visits AS visit
      WHERE visit.society_id = p_society_id
    ), '[]'::jsonb),
    'links', COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object('request_id', link.request_id, 'contract_id', link.contract_id)
      )
      FROM public.amc_request_links AS link
      WHERE link.society_id = p_society_id
    ), '[]'::jsonb)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.amc_workspace(uuid)
  FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.amc_workspace(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.amc_schedule_save(
  p_society_id uuid,
  p_contract_id uuid,
  p_amc_type text,
  p_asset_category_id uuid,
  p_services_per_year integer,
  p_expected_updated_at timestamptz,
  p_request_trace text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  current_row public.amc_contracts;
BEGIN
  PERFORM private.amc_authorize(p_society_id, true);
  SELECT * INTO current_row
  FROM public.amc_contracts
  WHERE society_id = p_society_id AND id = p_contract_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Contract not found.' USING ERRCODE = 'P0002';
  END IF;
  IF EXISTS (
    SELECT 1
    FROM public.amc_service_plans
    WHERE society_id = p_society_id AND contract_id = p_contract_id
  ) THEN
    RAISE EXCEPTION 'A fixed plan owns this contract schedule.'
      USING ERRCODE = '23505', HINT = 'invalid_state';
  END IF;
  IF p_request_trace IS NULL OR char_length(p_request_trace) NOT BETWEEN 1 AND 128 THEN
    RAISE EXCEPTION 'Invalid request trace.' USING ERRCODE = '22023';
  END IF;
  IF p_amc_type IS NOT NULL
    AND p_amc_type NOT IN ('comprehensive', 'non_comprehensive')
  THEN
    RAISE EXCEPTION 'Choose a valid AMC type.' USING ERRCODE = '22023';
  END IF;
  IF p_services_per_year IS NOT NULL
    AND p_services_per_year NOT BETWEEN 1 AND 12
  THEN
    RAISE EXCEPTION 'Services per year must be 1 to 12.'
      USING ERRCODE = '22023';
  END IF;
  IF p_asset_category_id IS NOT NULL AND NOT EXISTS (
    SELECT 1
    FROM public.asset_categories
    WHERE society_id = p_society_id
      AND id = p_asset_category_id
  ) THEN
    RAISE EXCEPTION 'Choose a valid asset type.' USING ERRCODE = '22023';
  END IF;
  IF p_expected_updated_at IS NULL
    OR current_row.updated_at <> p_expected_updated_at
  THEN
    RAISE EXCEPTION 'Contract changed. Refresh.'
      USING ERRCODE = '23505', HINT = 'stale_record';
  END IF;
  UPDATE public.amc_contracts
  SET amc_type = p_amc_type,
      asset_category_id = p_asset_category_id,
      services_per_year = p_services_per_year,
      updated_by = auth.uid(),
      updated_at = clock_timestamp()
  WHERE id = current_row.id;
  INSERT INTO public.audit_logs (
    society_id, actor_id, actor_role, action, entity_type, entity_id,
    "before", "after", request_id
  )
  VALUES (
    p_society_id, auth.uid(), 'admin', 'amc.schedule.save',
    'amc_contract', current_row.id::text,
    pg_catalog.jsonb_build_object(
      'amc_type', current_row.amc_type,
      'asset_category_id', current_row.asset_category_id,
      'services_per_year', current_row.services_per_year
    ),
    pg_catalog.jsonb_build_object(
      'amc_type', p_amc_type,
      'asset_category_id', p_asset_category_id,
      'services_per_year', p_services_per_year
    ),
    p_request_trace
  );
END;
$$;

REVOKE ALL ON FUNCTION public.amc_schedule_save(uuid, uuid, text, uuid, integer, timestamptz, text)
  FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.amc_schedule_save(uuid, uuid, text, uuid, integer, timestamptz, text)
  TO authenticated;

CREATE OR REPLACE FUNCTION public.vendor_summary_get(
  p_society_id uuid,
  p_vendor_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  result jsonb;
  local_today date := private.housekeeping_local_date(p_society_id);
  windows record;
  target_vendor_name text;
  amc_enabled boolean;
BEGIN
  PERFORM private.vendor_authorize(
    p_society_id, ARRAY['admin', 'committee']::text[], false
  );
  SELECT * INTO windows FROM private.vendor_expiry_windows(p_society_id);
  amc_enabled := private.module_enabled(p_society_id, 'amc');
  IF p_vendor_id IS NOT NULL THEN
    SELECT name INTO target_vendor_name
    FROM public.vendors
    WHERE society_id = p_society_id AND id = p_vendor_id;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Vendor not found.' USING ERRCODE = 'P0002';
    END IF;
  END IF;
  WITH general_due AS (
    SELECT count(*) AS total
    FROM public.vendor_contracts AS contract
    WHERE contract.society_id = p_society_id
      AND (p_vendor_id IS NULL OR contract.vendor_id = p_vendor_id)
      AND private.vendor_term_status(
        contract.start_date, contract.end_date, contract.terminated_on,
        local_today, windows.due_soon_days, windows.urgent_days
      ) IN ('urgent', 'due_soon')
      AND NOT EXISTS (
        SELECT 1
        FROM public.vendor_contracts AS successor
        WHERE successor.society_id = contract.society_id
          AND successor.predecessor_id = contract.id
      )
  ), amc_scope AS (
    SELECT amc.*, schedule.value->>'next_service_date' AS next_service_date,
      NOT EXISTS (
        SELECT 1
        FROM public.amc_contracts AS successor
        WHERE successor.society_id = amc.society_id
          AND successor.predecessor_id = amc.id
      ) AS unrenewed
    FROM public.amc_contracts AS amc
    CROSS JOIN LATERAL (
      SELECT private.amc_contract_schedule(amc) AS value
    ) AS schedule
    WHERE amc_enabled
      AND amc.society_id = p_society_id
      AND (
        target_vendor_name IS NULL
        OR lower(btrim(amc.vendor_name)) = lower(btrim(target_vendor_name))
      )
  ), bill_totals AS (
    SELECT bill.amount_paise
      - private.vendor_bill_paid(bill.society_id, bill.id) AS outstanding
    FROM public.vendor_bills AS bill
    WHERE bill.society_id = p_society_id
      AND bill.cancelled_at IS NULL
      AND (p_vendor_id IS NULL OR bill.vendor_id = p_vendor_id)
  )
  SELECT jsonb_build_object(
    'vendor_id', p_vendor_id,
    'active_vendors', CASE WHEN p_vendor_id IS NULL THEN (
      SELECT count(*) FROM public.vendors AS vendor
      WHERE vendor.society_id = p_society_id
        AND vendor.active
        AND NOT vendor.blacklisted
    ) END,
    'active_contract_value_paise', (
      SELECT COALESCE(sum(contract.annual_value_paise), 0)
      FROM public.vendor_contracts AS contract
      WHERE contract.society_id = p_society_id
        AND (p_vendor_id IS NULL OR contract.vendor_id = p_vendor_id)
        AND contract.terminated_on IS NULL
        AND contract.start_date <= local_today
        AND contract.end_date >= local_today
    ),
    'renewals_due', (SELECT total FROM general_due) + (
      SELECT count(*)
      FROM amc_scope
      WHERE unrenewed
        AND start_date <= local_today
        AND end_date >= local_today
        AND end_date <= local_today + windows.due_soon_days
    ),
    'renewals_due_general', (SELECT total FROM general_due),
    'renewals_due_amc', (
      SELECT count(*)
      FROM amc_scope
      WHERE unrenewed
        AND start_date <= local_today
        AND end_date >= local_today
        AND end_date <= local_today + windows.due_soon_days
    ),
    'rating_average', (
      SELECT round(avg(rating.stars), 1)
      FROM public.vendor_ratings AS rating
      WHERE rating.society_id = p_society_id
        AND (p_vendor_id IS NULL OR rating.vendor_id = p_vendor_id)
    ),
    'rating_count', (
      SELECT count(*)
      FROM public.vendor_ratings AS rating
      WHERE rating.society_id = p_society_id
        AND (p_vendor_id IS NULL OR rating.vendor_id = p_vendor_id)
    ),
    'open_work_orders', (
      SELECT count(*)
      FROM public.vendor_work_orders AS work_order
      WHERE work_order.society_id = p_society_id
        AND (p_vendor_id IS NULL OR work_order.vendor_id = p_vendor_id)
        AND work_order.status IN ('issued', 'in_progress')
    ),
    'overdue_amc_services', (
      SELECT count(*)
      FROM amc_scope
      WHERE next_service_date IS NOT NULL
        AND next_service_date::date < local_today
        AND end_date >= local_today
    ),
    'bills_owed_paise', (
      SELECT COALESCE(sum(outstanding), 0)
      FROM bill_totals
      WHERE outstanding > 0
    ),
    'bills_owed_count', (
      SELECT count(*) FROM bill_totals WHERE outstanding > 0
    )
  ) INTO result;
  RETURN result;
END;
$$;

REVOKE ALL ON FUNCTION public.vendor_summary_get(uuid, uuid)
  FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.vendor_summary_get(uuid, uuid)
  TO authenticated;
