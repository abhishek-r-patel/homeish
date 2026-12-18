-- P73.2: exact fixed-plan scope, asset warnings and frozen per-round stops.
CREATE OR REPLACE FUNCTION public.amc_service_plan_preview(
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
    'dates', dates,
    'assets', COALESCE((
      SELECT pg_catalog.jsonb_agg(
        pg_catalog.jsonb_build_object(
          'id', asset.id,
          'name', asset.name,
          'warranty_end_date', asset.warranty_end_date,
          'warranty_overlap', asset.warranty_end_date IS NOT NULL
            AND EXISTS (
              SELECT 1
              FROM pg_catalog.unnest(dates) AS due_date
              WHERE due_date <= asset.warranty_end_date
            ),
          'missing_warranty', asset.warranty_end_date IS NULL
        )
        ORDER BY lower(asset.name), asset.id
      )
      FROM public.assets AS asset
      WHERE asset.society_id = p_society_id
        AND asset.amc_contract_id = p_contract_id
        AND asset.status = 'active'
    ), '[]'::jsonb)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.amc_service_plan_preview(uuid, uuid, date, integer, integer)
  FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.amc_service_plan_preview(uuid, uuid, date, integer, integer)
  TO authenticated;

CREATE TABLE public.amc_service_stops (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  society_id uuid NOT NULL REFERENCES public.societies (id) ON DELETE RESTRICT,
  plan_id uuid NOT NULL,
  round_id uuid NOT NULL,
  asset_id uuid,
  scope_label text NOT NULL,
  CONSTRAINT amc_service_stops_plan_same_society_fkey
    FOREIGN KEY (society_id, plan_id)
    REFERENCES public.amc_service_plans (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT amc_service_stops_round_same_society_fkey
    FOREIGN KEY (society_id, round_id)
    REFERENCES public.amc_service_rounds (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT amc_service_stops_asset_same_society_fkey
    FOREIGN KEY (society_id, asset_id)
    REFERENCES public.assets (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT amc_service_stops_scope_check
    CHECK (scope_label = btrim(scope_label) AND char_length(scope_label) BETWEEN 1 AND 120),
  CONSTRAINT amc_service_stops_society_id_id_key UNIQUE (society_id, id)
);

CREATE UNIQUE INDEX amc_service_stops_round_asset_idx
  ON public.amc_service_stops (society_id, round_id, asset_id)
  WHERE asset_id IS NOT NULL;
CREATE UNIQUE INDEX amc_service_stops_round_wide_idx
  ON public.amc_service_stops (society_id, round_id)
  WHERE asset_id IS NULL;
ALTER TABLE public.amc_service_stops ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.amc_service_stops
  FROM PUBLIC, anon, authenticated, service_role;
CREATE POLICY amc_service_stops_no_direct_access
  ON public.amc_service_stops
  FOR ALL TO authenticated USING (false) WITH CHECK (false);

CREATE FUNCTION private.amc_no_mixed_stops()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM public.amc_service_stops AS stop
    WHERE stop.society_id = NEW.society_id
      AND stop.round_id = NEW.round_id
      AND stop.id IS DISTINCT FROM NEW.id
      AND ((stop.asset_id IS NULL) IS DISTINCT FROM (NEW.asset_id IS NULL))
  ) THEN
    RAISE EXCEPTION 'A service round cannot mix asset and contract-wide stops.'
      USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION private.amc_no_mixed_stops()
  FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER amc_service_stops_no_mixed
  BEFORE INSERT OR UPDATE ON public.amc_service_stops
  FOR EACH ROW EXECUTE FUNCTION private.amc_no_mixed_stops();

CREATE FUNCTION public.amc_service_plan_confirm(
  p_society_id uuid,
  p_contract_id uuid,
  p_first_due_date date,
  p_services_per_year integer,
  p_notice_days integer,
  p_dates date[],
  p_contract_wide boolean,
  p_asset_ids uuid[],
  p_reason text,
  p_expected_contract_version timestamptz,
  p_client_request_id uuid,
  p_request_trace text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  contract_row public.amc_contracts;
  plan_row public.amc_service_plans;
  asset_rows public.assets[];
  expected_dates date[];
  round_row public.amc_service_rounds;
  round_index integer;
BEGIN
  PERFORM private.amc_authorize(p_society_id, true);
  IF p_client_request_id IS NULL
    OR p_request_trace IS NULL
    OR char_length(p_request_trace) NOT BETWEEN 1 AND 128
    OR p_contract_wide IS NULL
    OR p_contract_wide IS DISTINCT FROM (
      cardinality(COALESCE(p_asset_ids, ARRAY[]::uuid[])) = 0
    )
  THEN
    RAISE EXCEPTION 'Choose linked assets or one contract-wide service.'
      USING ERRCODE = '22023';
  END IF;
  PERFORM pg_advisory_xact_lock(
    hashtextextended(
      p_society_id::text || p_contract_id::text || p_client_request_id::text, 0
    )
  );
  SELECT * INTO contract_row
  FROM public.amc_contracts
  WHERE society_id = p_society_id AND id = p_contract_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Contract not found.' USING ERRCODE = 'P0002';
  END IF;
  IF p_expected_contract_version IS NULL
    OR contract_row.updated_at <> p_expected_contract_version
  THEN
    RAISE EXCEPTION 'Contract changed. Preview the plan again.'
      USING ERRCODE = '23505', HINT = 'stale_record';
  END IF;
  IF EXISTS (
    SELECT 1
    FROM public.amc_service_plans
    WHERE society_id = p_society_id AND contract_id = p_contract_id
  ) THEN
    RAISE EXCEPTION 'This contract already has a fixed plan.'
      USING ERRCODE = '23505', HINT = 'invalid_state';
  END IF;
  SELECT private.amc_generate_service_dates(
    p_first_due_date, p_services_per_year, contract_row.end_date
  ) INTO expected_dates;
  IF p_first_due_date IS NULL
    OR p_first_due_date < private.housekeeping_local_date(p_society_id)
    OR p_first_due_date < contract_row.start_date
    OR p_first_due_date > contract_row.end_date
    OR p_services_per_year IS NULL
    OR p_services_per_year NOT BETWEEN 1 AND 12
    OR p_notice_days IS NULL
    OR p_notice_days < 0
    OR contract_row.end_date - p_notice_days < contract_row.start_date
    OR expected_dates IS DISTINCT FROM p_dates
  THEN
    RAISE EXCEPTION 'The preview dates changed. Preview the fixed plan again.'
      USING ERRCODE = '23505', HINT = 'stale_record';
  END IF;
  IF NOT p_contract_wide THEN
    IF array_position(p_asset_ids, NULL) IS NOT NULL
      OR cardinality(p_asset_ids) <> (
        SELECT count(DISTINCT asset_id)
        FROM pg_catalog.unnest(p_asset_ids) AS asset_id
      )
    THEN
      RAISE EXCEPTION 'Choose distinct linked assets.' USING ERRCODE = '22023';
    END IF;
    PERFORM asset.id
    FROM public.assets AS asset
    WHERE asset.society_id = p_society_id
      AND asset.id = ANY(p_asset_ids)
      AND asset.status = 'active'
      AND asset.amc_contract_id = p_contract_id
    ORDER BY asset.id
    FOR SHARE OF asset;
    SELECT array_agg(asset ORDER BY asset.id) INTO asset_rows
    FROM public.assets AS asset
    WHERE asset.society_id = p_society_id
      AND asset.id = ANY(p_asset_ids)
      AND asset.status = 'active'
      AND asset.amc_contract_id = p_contract_id;
    IF COALESCE(cardinality(asset_rows), 0) <> cardinality(p_asset_ids) THEN
      RAISE EXCEPTION 'Choose active assets linked to this contract.'
        USING ERRCODE = '23505', HINT = 'invalid_state';
    END IF;
  END IF;
  INSERT INTO public.amc_service_plans (
    society_id, contract_id, revision, first_due_date,
    services_per_year, notice_days, confirmed_dates, reason, created_by
  )
  VALUES (
    p_society_id, p_contract_id, 1, p_first_due_date,
    p_services_per_year, p_notice_days, expected_dates, btrim(p_reason),
    auth.uid()
  )
  RETURNING * INTO plan_row;
  FOR round_index IN 1..cardinality(expected_dates)
  LOOP
    INSERT INTO public.amc_service_rounds (
      society_id, plan_id, contract_id, round_number, due_date
    )
    VALUES (
      p_society_id, plan_row.id, p_contract_id, round_index,
      expected_dates[round_index]
    )
    RETURNING * INTO round_row;
    IF p_contract_wide THEN
      INSERT INTO public.amc_service_stops (
        society_id, plan_id, round_id, asset_id, scope_label
      )
      VALUES (
        p_society_id, plan_row.id, round_row.id, NULL, contract_row.asset_label
      );
    ELSE
      INSERT INTO public.amc_service_stops (
        society_id, plan_id, round_id, asset_id, scope_label
      )
      SELECT p_society_id, plan_row.id, round_row.id, asset.id, asset.name
      FROM pg_catalog.unnest(asset_rows) AS asset
      ORDER BY asset.id;
    END IF;
  END LOOP;
  INSERT INTO public.audit_logs (
    society_id, actor_id, actor_role, action, entity_type, entity_id,
    "after", request_id
  )
  VALUES (
    p_society_id, auth.uid(), 'admin', 'amc.service_plan_confirm',
    'amc_service_plan', plan_row.id::text,
    pg_catalog.jsonb_build_object(
      'contract_id', p_contract_id,
      'dates', expected_dates,
      'contract_wide', p_contract_wide,
      'asset_count', CASE
        WHEN p_contract_wide THEN 0 ELSE cardinality(asset_rows)
      END
    ),
    p_request_trace
  );
  RETURN pg_catalog.jsonb_build_object(
    'plan_id', plan_row.id,
    'revision', plan_row.revision,
    'round_count', cardinality(expected_dates),
    'stop_count', cardinality(expected_dates) * (
      CASE WHEN p_contract_wide THEN 1 ELSE cardinality(asset_rows) END
    ),
    'dates', expected_dates
  );
END;
$$;

REVOKE ALL ON FUNCTION public.amc_service_plan_confirm(
  uuid, uuid, date, integer, integer, date[], boolean, uuid[], text,
  timestamptz, uuid, text
) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.amc_service_plan_confirm(
  uuid, uuid, date, integer, integer, date[], boolean, uuid[], text,
  timestamptz, uuid, text
) TO authenticated;
