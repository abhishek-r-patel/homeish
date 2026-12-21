-- P73.3: plan revision guards preserve elapsed and attempted fixed obligations.
CREATE FUNCTION public.amc_service_plan_revise(
  p_society_id uuid,
  p_contract_id uuid,
  p_plan_id uuid,
  p_first_due_date date,
  p_services_per_year integer,
  p_notice_days integer,
  p_dates date[],
  p_contract_wide boolean,
  p_asset_ids uuid[],
  p_reason text,
  p_expected_contract_version timestamptz,
  p_request_trace text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  contract_row public.amc_contracts;
  current_plan public.amc_service_plans;
  revised_plan public.amc_service_plans;
  round_row public.amc_service_rounds;
  asset_rows public.assets[];
  expected_dates date[];
  today date;
  round_index integer;
BEGIN
  PERFORM private.amc_authorize(p_society_id, true);
  IF p_reason IS NULL
    OR char_length(btrim(p_reason)) NOT BETWEEN 1 AND 500
    OR p_request_trace IS NULL
    OR char_length(p_request_trace) NOT BETWEEN 1 AND 128
  THEN
    RAISE EXCEPTION 'Enter a reason for the fixed-plan revision.'
      USING ERRCODE = '22023';
  END IF;
  IF p_contract_wide IS NULL
    OR p_contract_wide IS DISTINCT FROM (
      cardinality(COALESCE(p_asset_ids, ARRAY[]::uuid[])) = 0
    )
  THEN
    RAISE EXCEPTION 'Choose linked assets or one contract-wide service.'
      USING ERRCODE = '22023';
  END IF;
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
  SELECT * INTO current_plan
  FROM public.amc_service_plans
  WHERE society_id = p_society_id
    AND contract_id = p_contract_id
    AND id = p_plan_id
  ORDER BY revision DESC
  FOR UPDATE;
  IF NOT FOUND OR EXISTS (
    SELECT 1
    FROM public.amc_service_plans AS later
    WHERE later.society_id = current_plan.society_id
      AND later.contract_id = current_plan.contract_id
      AND later.revision > current_plan.revision
  ) THEN
    RAISE EXCEPTION 'The fixed plan changed. Refresh and try again.'
      USING ERRCODE = '23505', HINT = 'stale_version';
  END IF;
  today := private.housekeeping_local_date(p_society_id);
  SELECT private.amc_generate_service_dates(
    p_first_due_date, p_services_per_year, contract_row.end_date
  ) INTO expected_dates;
  IF p_first_due_date IS NULL
    OR p_first_due_date < today
    OR p_first_due_date < contract_row.start_date
    OR p_first_due_date > contract_row.end_date
    OR p_services_per_year IS NULL
    OR p_services_per_year NOT BETWEEN 1 AND 12
    OR p_notice_days IS NULL
    OR p_notice_days < 0
    OR expected_dates IS DISTINCT FROM p_dates
  THEN
    RAISE EXCEPTION 'The preview dates changed. Preview the revision again.'
      USING ERRCODE = '23505', HINT = 'stale_version';
  END IF;
  PERFORM round.id
  FROM public.amc_service_rounds AS round
  WHERE round.society_id = p_society_id
    AND round.plan_id = current_plan.id
    AND round.superseded_at IS NULL
    AND round.due_date < today
  ORDER BY round.id
  FOR UPDATE OF round;
  IF EXISTS (
    SELECT 1
    FROM public.amc_service_rounds AS round
    WHERE round.society_id = p_society_id
      AND round.plan_id = current_plan.id
      AND round.superseded_at IS NULL
      AND round.due_date < today
      AND NOT (round.due_date = ANY(expected_dates))
  ) THEN
    RAISE EXCEPTION 'Elapsed fixed rounds cannot be revised.'
      USING ERRCODE = '23505', HINT = 'invalid_state';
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
    services_per_year, notice_days, confirmed_dates, reason,
    predecessor_plan_id, created_by
  )
  VALUES (
    p_society_id, p_contract_id, current_plan.revision + 1,
    p_first_due_date, p_services_per_year, p_notice_days,
    expected_dates, btrim(p_reason), current_plan.id, auth.uid()
  )
  RETURNING * INTO revised_plan;
  UPDATE public.amc_service_rounds
  SET superseded_at = clock_timestamp(),
      superseded_by_plan_id = revised_plan.id
  WHERE society_id = p_society_id
    AND plan_id = current_plan.id
    AND superseded_at IS NULL
    AND due_date >= today;
  FOR round_index IN 1..cardinality(expected_dates)
  LOOP
    INSERT INTO public.amc_service_rounds (
      society_id, plan_id, contract_id, round_number, due_date
    )
    SELECT
      p_society_id,
      revised_plan.id,
      p_contract_id,
      round_index,
      expected_dates[round_index]
    WHERE expected_dates[round_index] >= today
      AND NOT EXISTS (
        SELECT 1
        FROM public.amc_service_rounds AS protected
        WHERE protected.society_id = p_society_id
          AND protected.contract_id = p_contract_id
          AND protected.plan_id = current_plan.id
          AND protected.superseded_at IS NULL
          AND protected.due_date = expected_dates[round_index]
      )
    RETURNING * INTO round_row;
    IF round_row.id IS NULL THEN
      CONTINUE;
    END IF;
    IF p_contract_wide THEN
      INSERT INTO public.amc_service_stops (
        society_id, plan_id, round_id, asset_id, scope_label
      )
      VALUES (
        p_society_id, revised_plan.id, round_row.id, NULL,
        contract_row.asset_label
      );
    ELSE
      INSERT INTO public.amc_service_stops (
        society_id, plan_id, round_id, asset_id, scope_label
      )
      SELECT p_society_id, revised_plan.id, round_row.id, asset.id, asset.name
      FROM pg_catalog.unnest(asset_rows) AS asset
      ORDER BY asset.id;
    END IF;
  END LOOP;
  INSERT INTO public.audit_logs (
    society_id, actor_id, actor_role, action, entity_type, entity_id,
    "after", request_id
  )
  VALUES (
    p_society_id, auth.uid(), 'admin', 'amc.service_plan_revise',
    'amc_service_plan', revised_plan.id::text,
    pg_catalog.jsonb_build_object(
      'predecessor_plan_id', current_plan.id,
      'dates', expected_dates,
      'reason', btrim(p_reason)
    ),
    p_request_trace
  );
  RETURN pg_catalog.jsonb_build_object(
    'plan_id', revised_plan.id,
    'revision', revised_plan.revision,
    'dates', expected_dates
  );
END;
$$;

REVOKE ALL ON FUNCTION public.amc_service_plan_revise(
  uuid, uuid, uuid, date, integer, integer, date[], boolean,
  uuid[], text, timestamptz, text
) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.amc_service_plan_revise(
  uuid, uuid, uuid, date, integer, integer, date[], boolean,
  uuid[], text, timestamptz, text
) TO authenticated;

CREATE OR REPLACE FUNCTION public.amc_contract_save(
  p_society_id uuid,
  p_contract_id uuid,
  p_asset_label text,
  p_vendor_name text,
  p_vendor_contact text,
  p_start_date date,
  p_end_date date,
  p_cost_paise bigint,
  p_payment_terms text,
  p_visit_frequency text,
  p_document_path text,
  p_predecessor_id uuid,
  p_expected_updated_at timestamptz,
  p_client_request_id uuid,
  p_request_trace text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  old_row public.amc_contracts;
  saved_id uuid;
BEGIN
  PERFORM private.amc_authorize(p_society_id, true);
  IF p_client_request_id IS NULL
    OR p_request_trace IS NULL
    OR char_length(p_request_trace) NOT BETWEEN 1 AND 128
    OR p_start_date IS NULL
    OR p_end_date IS NULL
    OR p_start_date > p_end_date
  THEN
    RAISE EXCEPTION 'Check the AMC details.' USING ERRCODE = '22023';
  END IF;
  PERFORM pg_advisory_xact_lock(
    hashtextextended(
      p_society_id::text || auth.uid()::text || p_client_request_id::text, 0
    )
  );
  IF p_contract_id IS NULL THEN
    SELECT * INTO old_row
    FROM public.amc_contracts
    WHERE society_id = p_society_id
      AND created_by = auth.uid()
      AND client_request_id = p_client_request_id;
    IF FOUND THEN
      IF ROW(
        old_row.asset_label, old_row.vendor_name, old_row.vendor_contact,
        old_row.start_date, old_row.end_date, old_row.cost_paise,
        old_row.payment_terms, old_row.visit_frequency,
        old_row.document_path, old_row.predecessor_id
      ) IS DISTINCT FROM ROW(
        btrim(p_asset_label), btrim(p_vendor_name), btrim(p_vendor_contact),
        p_start_date, p_end_date, p_cost_paise, p_payment_terms,
        p_visit_frequency, p_document_path, p_predecessor_id
      ) THEN
        RAISE EXCEPTION 'Retry details changed.' USING ERRCODE = '23505';
      END IF;
      RETURN old_row.id;
    END IF;
    PERFORM private.amc_verify_file(p_society_id, p_document_path, NULL);
    IF p_predecessor_id IS NOT NULL THEN
      SELECT * INTO old_row
      FROM public.amc_contracts
      WHERE society_id = p_society_id AND id = p_predecessor_id
      FOR UPDATE;
      IF NOT FOUND THEN
        RAISE EXCEPTION 'Previous contract not found.' USING ERRCODE = 'P0002';
      END IF;
      IF p_start_date <= old_row.end_date THEN
        RAISE EXCEPTION 'A successor must start after the previous contract ends.'
          USING ERRCODE = '23505', HINT = 'invalid_state';
      END IF;
    END IF;
    INSERT INTO public.amc_contracts (
      society_id, asset_label, vendor_name, vendor_contact, start_date,
      end_date, cost_paise, payment_terms, visit_frequency, document_path,
      predecessor_id, created_by, updated_by, client_request_id
    )
    VALUES (
      p_society_id, btrim(p_asset_label), btrim(p_vendor_name),
      btrim(p_vendor_contact), p_start_date, p_end_date, p_cost_paise,
      p_payment_terms, p_visit_frequency, p_document_path, p_predecessor_id,
      auth.uid(), auth.uid(), p_client_request_id
    )
    RETURNING id INTO saved_id;
  ELSE
    SELECT * INTO old_row
    FROM public.amc_contracts
    WHERE society_id = p_society_id AND id = p_contract_id
    FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Contract not found.' USING ERRCODE = 'P0002';
    END IF;
    IF old_row.updated_at IS DISTINCT FROM p_expected_updated_at
      OR old_row.predecessor_id IS DISTINCT FROM p_predecessor_id
    THEN
      RAISE EXCEPTION 'Contract changed. Refresh.' USING ERRCODE = '23505';
    END IF;
    IF old_row.start_date IS DISTINCT FROM p_start_date
      OR old_row.end_date IS DISTINCT FROM p_end_date
    THEN
      IF EXISTS (
        SELECT 1
        FROM public.amc_service_plans AS plan
        WHERE plan.society_id = p_society_id
          AND plan.contract_id = p_contract_id
      ) THEN
        RAISE EXCEPTION 'Fixed-plan dates require a reasoned plan revision.'
          USING ERRCODE = '23505', HINT = 'invalid_state';
      END IF;
    END IF;
    PERFORM private.amc_verify_file(
      p_society_id, p_document_path, old_row.document_path
    );
    UPDATE public.amc_contracts
    SET asset_label = btrim(p_asset_label),
        vendor_name = btrim(p_vendor_name),
        vendor_contact = btrim(p_vendor_contact),
        start_date = p_start_date,
        end_date = p_end_date,
        cost_paise = p_cost_paise,
        payment_terms = p_payment_terms,
        visit_frequency = p_visit_frequency,
        document_path = p_document_path,
        updated_by = auth.uid(),
        updated_at = clock_timestamp(),
        last_reminder_days = CASE
          WHEN old_row.end_date = p_end_date THEN last_reminder_days
          ELSE NULL
        END
    WHERE society_id = p_society_id AND id = p_contract_id;
    saved_id := p_contract_id;
  END IF;
  INSERT INTO public.audit_logs (
    society_id, actor_id, actor_role, action, entity_type, entity_id,
    "before", "after", request_id
  )
  VALUES (
    p_society_id, auth.uid(), 'admin', 'amc.contract.save',
    'amc_contract', saved_id::text,
    CASE WHEN p_contract_id IS NULL THEN NULL ELSE
      pg_catalog.jsonb_build_object(
        'start_date', old_row.start_date,
        'end_date', old_row.end_date
      )
    END,
    pg_catalog.jsonb_build_object(
      'start_date', p_start_date,
      'end_date', p_end_date,
      'predecessor_id', p_predecessor_id
    ),
    p_request_trace
  );
  RETURN saved_id;
END;
$$;

REVOKE ALL ON FUNCTION public.amc_contract_save(
  uuid, uuid, text, text, text, date, date, bigint,
  text, text, text, uuid, timestamptz, uuid, text
) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.amc_contract_save(
  uuid, uuid, text, text, text, date, date, bigint,
  text, text, text, uuid, timestamptz, uuid, text
) TO authenticated;
