-- P77B frozen scheduled amounts, bill links, expiry and own-flat explanations.
ALTER TABLE public.billing_bill_lines
  ADD COLUMN maintenance_unit_amount_id uuid;
ALTER TABLE public.billing_bill_lines
  ADD CONSTRAINT billing_bill_lines_maintenance_amount_fkey
  FOREIGN KEY (
    society_id, maintenance_unit_amount_id
  ) REFERENCES public.maintenance_unit_amounts (
    society_id, id
  ) ON DELETE RESTRICT;
CREATE INDEX billing_bill_lines_maintenance_amount_idx
  ON public.billing_bill_lines (society_id, maintenance_unit_amount_id)
  WHERE maintenance_unit_amount_id IS NOT NULL;

ALTER FUNCTION private.billing_calculate_plan(
  uuid, date, uuid[], uuid[], jsonb
) RENAME TO billing_calculate_plan_p77_ordinary;

CREATE FUNCTION private.maintenance_schedule_validity(
  p_society_id uuid, p_period_start date, p_unit_ids uuid[],
  p_charge_type_ids uuid[]
) RETURNS void
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  schedule public.billing_maintenance_schedules;
  version public.maintenance_scenario_versions;
  communication public.billing_maintenance_communications;
  unit record;
  charge record;
BEGIN
  FOR schedule IN
    SELECT scheduled.*
    FROM public.billing_maintenance_schedules scheduled
    WHERE scheduled.society_id = p_society_id
      AND scheduled.charge_type_id = ANY(p_charge_type_ids)
      AND (
        p_period_start = ANY(scheduled.covered_months)
        OR (
          scheduled.status = 'active'
          AND (
            SELECT max(month) FROM unnest(scheduled.covered_months) month
          ) < p_period_start
          AND NOT EXISTS (
            SELECT 1 FROM public.billing_maintenance_schedules later
            WHERE later.society_id = scheduled.society_id
              AND later.charge_type_id = scheduled.charge_type_id
              AND later.status IN ('active', 'prepared')
              AND p_period_start = ANY(later.covered_months)
          )
        )
      )
    ORDER BY scheduled.charge_type_id, scheduled.prepared_at
  LOOP
    IF p_period_start <> ANY(schedule.covered_months) THEN
      RAISE EXCEPTION 'The dated rate expired. Renew it or explicitly return to current rates.'
        USING ERRCODE = '23505', HINT = 'maintenance_schedule_expired';
    END IF;
    IF schedule.status <> 'active' THEN
      RAISE EXCEPTION 'Inform every affected household before billing these rates.'
        USING ERRCODE = '23505';
    END IF;
    SELECT * INTO version FROM public.maintenance_scenario_versions
    WHERE society_id = p_society_id AND id = schedule.scenario_version_id;
    IF NOT EXISTS (
      SELECT 1 FROM public.maintenance_scenarios scenario
      JOIN public.expense_budgets budget
        ON budget.society_id = scenario.society_id
        AND budget.id = scenario.budget_id
      WHERE scenario.society_id = version.society_id
        AND scenario.id = version.scenario_id
        AND scenario.current_revision = version.revision
        AND budget.status = 'approved'
        AND budget.version = version.budget_version
    ) THEN
      RAISE EXCEPTION 'The budget or comparison changed. Recompare before billing.'
        USING ERRCODE = '23505';
    END IF;
    SELECT * INTO communication
    FROM public.billing_maintenance_communications
    WHERE society_id = p_society_id
      AND scenario_version_id = version.id
      AND invalidated_at IS NULL;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Communication coverage changed or is missing.'
        USING ERRCODE = '23505';
    END IF;
    IF EXISTS (
      SELECT 1
      FROM public.unit_occupants occupant
      JOIN public.memberships membership
        ON membership.society_id = occupant.society_id
        AND membership.id = occupant.membership_id
        AND membership.status = 'active'
      WHERE occupant.society_id = p_society_id
        AND occupant.status = 'active'
        AND NOT EXISTS (
          SELECT 1 FROM jsonb_array_elements(communication.audience) item
          WHERE item->>'unit_id' = occupant.unit_id::text
            AND item->>'membership_id' = membership.id::text
            AND item->>'user_id' = membership.user_id::text
        )
    ) OR EXISTS (
      SELECT 1 FROM jsonb_array_elements(communication.audience) item
      WHERE NOT EXISTS (
        SELECT 1
        FROM public.unit_occupants occupant
        JOIN public.memberships membership
          ON membership.society_id = occupant.society_id
          AND membership.id = occupant.membership_id
          AND membership.status = 'active'
        WHERE occupant.society_id = p_society_id
          AND occupant.status = 'active'
          AND occupant.unit_id = (item->>'unit_id')::uuid
          AND membership.id = (item->>'membership_id')::uuid
          AND membership.user_id = (item->>'user_id')::uuid
      )
    ) THEN
      RAISE EXCEPTION 'The household changed. Refresh access and communicate again.'
        USING ERRCODE = '23505';
    END IF;
    IF EXISTS (
      SELECT 1 FROM public.units active_unit
      WHERE active_unit.society_id = p_society_id AND active_unit.active
        AND NOT EXISTS (
          SELECT 1 FROM public.maintenance_unit_amounts allocation
          WHERE allocation.scenario_version_id = version.id
            AND allocation.charge_type_id = schedule.charge_type_id
            AND allocation.month_start = p_period_start
            AND allocation.unit_id = active_unit.id
        )
    ) THEN
      RAISE EXCEPTION 'The flat scope changed after comparison.'
        USING ERRCODE = '23505';
    END IF;
    SELECT billing_charge.* INTO charge
    FROM public.billing_charge_types billing_charge
    WHERE billing_charge.society_id = p_society_id
      AND billing_charge.id = schedule.charge_type_id
      AND billing_charge.active;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'The scheduled charge changed or is unavailable.'
        USING ERRCODE = '23505';
    END IF;
    FOR unit IN
      SELECT actual.id, actual.area_sqft AS current_area, occ.occupancy, amount.*
      FROM public.units actual
      JOIN private.billing_unit_occupancy(
        p_society_id, p_unit_ids, p_period_start
      ) occ ON occ.unit_id = actual.id
      JOIN public.maintenance_unit_amounts amount
        ON amount.scenario_version_id = version.id
        AND amount.charge_type_id = schedule.charge_type_id
        AND amount.month_start = p_period_start
        AND amount.unit_id = actual.id
      WHERE actual.society_id = p_society_id
        AND actual.id = ANY(p_unit_ids)
    LOOP
      IF unit.occupancy = 'unconfirmed' THEN
        RAISE EXCEPTION 'Confirm the actual tenant move-in date before billing.'
          USING ERRCODE = '22023', HINT = 'tenant_move_in_unconfirmed',
          DETAIL = unit.id::text;
      END IF;
      IF NOT unit.exempt
        AND (
          charge.eligibility = 'all' OR charge.eligibility = unit.occupancy
        ) IS DISTINCT FROM unit.eligible
      THEN
        RAISE EXCEPTION 'Eligibility changed. Save and approve a fresh comparison.'
          USING ERRCODE = '23505';
      END IF;
      IF unit.eligible AND unit.current_area IS DISTINCT FROM unit.area_sqft THEN
        RAISE EXCEPTION 'Unit area changed after comparison.'
          USING ERRCODE = '23505';
      END IF;
    END LOOP;
  END LOOP;
END;
$$;
REVOKE ALL ON FUNCTION private.maintenance_schedule_validity(
  uuid, date, uuid[], uuid[]
) FROM PUBLIC, anon, authenticated;

CREATE FUNCTION private.billing_calculate_plan(
  p_society_id uuid, p_period_start date,
  p_unit_ids uuid[], p_charge_type_ids uuid[], p_custom_amounts jsonb
)
RETURNS TABLE (
  unit_id uuid,
  unit_number text,
  charge_type_id uuid,
  charge_name text,
  method text,
  amount_paise bigint,
  skip_reason text,
  occupancy text,
  eligibility text
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  ordinary_charge_ids uuid[];
BEGIN
  PERFORM private.maintenance_schedule_validity(
    p_society_id, p_period_start, p_unit_ids, p_charge_type_ids
  );
  RETURN QUERY
  SELECT unit.id, unit.number, scheduled.charge_type_id, charge.name,
    charge.method,
    CASE WHEN allocation.eligible THEN allocation.amount_paise END,
    CASE WHEN allocation.eligible THEN NULL ELSE 'not_eligible' END,
    occ.occupancy, charge.eligibility
  FROM public.billing_maintenance_schedules scheduled
  JOIN public.billing_charge_types charge
    ON charge.society_id = scheduled.society_id
    AND charge.id = scheduled.charge_type_id
  JOIN public.maintenance_unit_amounts allocation
    ON allocation.society_id = scheduled.society_id
    AND allocation.scenario_version_id = scheduled.scenario_version_id
    AND allocation.charge_type_id = scheduled.charge_type_id
    AND allocation.month_start = p_period_start
  JOIN public.units unit
    ON unit.society_id = allocation.society_id
    AND unit.id = allocation.unit_id
  JOIN private.billing_unit_occupancy(
    p_society_id, p_unit_ids, p_period_start
  ) occ ON occ.unit_id = unit.id
  WHERE scheduled.society_id = p_society_id
    AND scheduled.charge_type_id = ANY(p_charge_type_ids)
    AND scheduled.status = 'active'
    AND p_period_start = ANY(scheduled.covered_months)
    AND unit.id = ANY(p_unit_ids)
  ORDER BY unit.id, scheduled.charge_type_id;

  SELECT coalesce(array_agg(selected.id), ARRAY[]::uuid[])
  INTO ordinary_charge_ids
  FROM unnest(p_charge_type_ids) selected(id)
  WHERE NOT EXISTS (
    SELECT 1 FROM public.billing_maintenance_schedules scheduled
    WHERE scheduled.society_id = p_society_id
      AND scheduled.charge_type_id = selected.id
      AND scheduled.status = 'active'
      AND p_period_start = ANY(scheduled.covered_months)
  );
  IF cardinality(ordinary_charge_ids) > 0 THEN
    RETURN QUERY
    SELECT ordinary.*
    FROM private.billing_calculate_plan_p77_ordinary(
      p_society_id, p_period_start, p_unit_ids, ordinary_charge_ids,
      p_custom_amounts
    ) ordinary;
  END IF;
END;
$$;
REVOKE ALL ON FUNCTION private.billing_calculate_plan(
  uuid, date, uuid[], uuid[], jsonb
) FROM PUBLIC, anon, authenticated;

CREATE FUNCTION private.billing_bill_line_maintenance_link()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  allocation public.maintenance_unit_amounts;
BEGIN
  SELECT amount.* INTO allocation
  FROM public.billing_maintenance_schedules schedule
  JOIN public.maintenance_unit_amounts amount
    ON amount.scenario_version_id = schedule.scenario_version_id
    AND amount.charge_type_id = schedule.charge_type_id
    AND amount.month_start = NEW.period_start
    AND amount.unit_id = NEW.unit_id
  WHERE schedule.society_id = NEW.society_id
    AND schedule.charge_type_id = NEW.charge_type_id
    AND schedule.status = 'active'
    AND NEW.period_start = ANY(schedule.covered_months);
  IF FOUND THEN
    IF NOT allocation.eligible OR allocation.amount_paise <> NEW.amount_paise THEN
      RAISE EXCEPTION 'The frozen maintenance calculation changed.'
        USING ERRCODE = '23505';
    END IF;
    NEW.maintenance_unit_amount_id := allocation.id;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION private.billing_bill_line_maintenance_link()
  FROM PUBLIC, anon, authenticated;
CREATE TRIGGER billing_bill_lines_maintenance_link
  BEFORE INSERT ON public.billing_bill_lines
  FOR EACH ROW EXECUTE FUNCTION private.billing_bill_line_maintenance_link();

CREATE TABLE public.billing_maintenance_returns (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  society_id uuid NOT NULL,
  scenario_version_id uuid NOT NULL,
  charge_type_id uuid NOT NULL,
  normal_rate_snapshot jsonb NOT NULL,
  channel text NOT NULL,
  communicated_on date NOT NULL,
  reference text NOT NULL,
  client_request_id uuid NOT NULL,
  confirmed_by uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  confirmed_at timestamptz NOT NULL DEFAULT now(),
  request_id text NOT NULL,
  CONSTRAINT billing_maintenance_returns_version_fkey
    FOREIGN KEY (society_id, scenario_version_id)
    REFERENCES public.maintenance_scenario_versions (society_id, id)
    ON DELETE RESTRICT,
  CONSTRAINT billing_maintenance_returns_charge_fkey
    FOREIGN KEY (society_id, charge_type_id)
    REFERENCES public.billing_charge_types (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT billing_maintenance_returns_request_key
    UNIQUE (society_id, confirmed_by, client_request_id),
  CONSTRAINT billing_maintenance_returns_check CHECK (
    jsonb_typeof(normal_rate_snapshot) = 'object'
    AND channel IN ('in_app', 'external')
    AND char_length(btrim(reference)) BETWEEN 2 AND 200
    AND request_id = btrim(request_id)
    AND char_length(request_id) BETWEEN 1 AND 128
  )
);
ALTER TABLE public.billing_maintenance_returns ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.billing_maintenance_returns
  FROM PUBLIC, anon, authenticated;
CREATE POLICY billing_maintenance_returns_no_direct_access
  ON public.billing_maintenance_returns FOR ALL TO authenticated USING (false);

CREATE FUNCTION public.billing_return_maintenance_to_setup(
  p_society_id uuid, p_version_id uuid, p_charge_type_id uuid,
  p_channel text, p_communicated_on date, p_reference text,
  p_client_request_id uuid, p_request_id text
) RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  schedule public.billing_maintenance_schedules;
  charge public.billing_charge_types;
  recipient record;
  result_id uuid;
  previous public.billing_maintenance_returns;
BEGIN
  IF NOT private.module_enabled(p_society_id, 'billing')
    OR NOT private.has_role(p_society_id, ARRAY['admin']::text[])
    OR NOT private.society_writable(p_society_id)
  THEN
    RAISE EXCEPTION 'Billing administrator access is required.'
      USING ERRCODE = '42501';
  END IF;
  SELECT * INTO previous
  FROM public.billing_maintenance_returns
  WHERE society_id = p_society_id
    AND confirmed_by = auth.uid()
    AND client_request_id = p_client_request_id;
  IF FOUND THEN
    IF previous.scenario_version_id = p_version_id
      AND previous.charge_type_id = p_charge_type_id
      AND previous.channel = p_channel
      AND previous.communicated_on = p_communicated_on
      AND previous.reference = btrim(p_reference)
    THEN RETURN previous.id; END IF;
    RAISE EXCEPTION 'The return request ID changed payload.'
      USING ERRCODE = '23505';
  END IF;
  IF p_channel NOT IN ('in_app', 'external')
    OR p_communicated_on > private.billing_society_today(p_society_id)
    OR char_length(btrim(p_reference)) NOT BETWEEN 2 AND 200
    OR p_request_id IS NULL OR char_length(p_request_id) NOT BETWEEN 1 AND 128
  THEN
    RAISE EXCEPTION 'Confirm the current normal rate and communication.'
      USING ERRCODE = '22023';
  END IF;
  SELECT * INTO schedule FROM public.billing_maintenance_schedules
  WHERE society_id = p_society_id
    AND scenario_version_id = p_version_id
    AND charge_type_id = p_charge_type_id
    AND status = 'active'
  ORDER BY prepared_at DESC LIMIT 1 FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'There is no active dated rate to return.'
      USING ERRCODE = '23505';
  END IF;
  SELECT * INTO charge FROM public.billing_charge_types
  WHERE society_id = p_society_id AND id = p_charge_type_id AND active;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'The current normal charge is unavailable.'
      USING ERRCODE = '23505';
  END IF;
  INSERT INTO public.billing_maintenance_returns (
    society_id, scenario_version_id, charge_type_id, normal_rate_snapshot,
    channel, communicated_on, reference, client_request_id,
    confirmed_by, request_id
  ) VALUES (
    p_society_id, p_version_id, p_charge_type_id,
    jsonb_build_object(
      'method', charge.method, 'amount_paise', charge.amount_paise,
      'eligibility', charge.eligibility,
      'base_charge_type_id', charge.base_charge_type_id,
      'percent_basis_points', charge.percent_basis_points
    ),
    p_channel, p_communicated_on, btrim(p_reference), p_client_request_id,
    auth.uid(), p_request_id
  ) RETURNING id INTO result_id;
  UPDATE public.billing_maintenance_schedules
  SET status = 'returned', returned_by = auth.uid(), returned_at = now(),
    return_request_id = p_request_id
  WHERE id = schedule.id;
  UPDATE public.billing_maintenance_communications
  SET invalidated_at = now(), invalidated_by = auth.uid(),
    invalidation_reason = 'Rates explicitly returned to the current setup'
  WHERE society_id = p_society_id
    AND scenario_version_id = p_version_id
    AND invalidated_at IS NULL
    AND NOT EXISTS (
      SELECT 1 FROM public.billing_maintenance_schedules active_schedule
      WHERE active_schedule.society_id = p_society_id
        AND active_schedule.scenario_version_id = p_version_id
        AND active_schedule.status = 'active'
    );
  IF p_channel = 'in_app' THEN
    FOR recipient IN
      SELECT DISTINCT audience.value->>'user_id' AS user_id
      FROM public.billing_maintenance_communications communication,
        jsonb_array_elements(communication.audience) audience(value)
      WHERE communication.scenario_version_id = p_version_id
      ORDER BY 1
    LOOP
      PERFORM private.create_notification(
        p_society_id, recipient.user_id::uuid,
        'maintenance_schedule_returned',
        'The current maintenance setup is back',
        'The adopted dated rate has ended. Review your bills for the confirmed current setup.',
        'billing_charge', p_charge_type_id, p_request_id
      );
    END LOOP;
  END IF;
  INSERT INTO public.audit_logs (
    society_id, actor_id, actor_role, action, entity_type, entity_id,
    "after", request_id
  ) VALUES (
    p_society_id, auth.uid(), 'admin', 'billing.maintenance.return',
    'billing_maintenance_schedule', schedule.id::text,
    jsonb_build_object(
      'charge_type_id', p_charge_type_id, 'channel', p_channel
    ), p_request_id
  );
  RETURN result_id;
END;
$$;
REVOKE ALL ON FUNCTION public.billing_return_maintenance_to_setup(
  uuid, uuid, uuid, text, date, text, uuid, text
) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.billing_return_maintenance_to_setup(
  uuid, uuid, uuid, text, date, text, uuid, text
) TO authenticated;

CREATE FUNCTION public.billing_maintenance_breakdown(
  p_society_id uuid, p_bill_id uuid
) RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  permitted jsonb;
BEGIN
  permitted := public.billing_bill_get(p_society_id, p_bill_id);
  RETURN coalesce((
    SELECT jsonb_agg(jsonb_build_object(
      'bill_line_id', line.id,
      'charge_type_id', line.charge_type_id,
      'charge_name', charge.name,
      'month_start', amount.month_start,
      'basis', charge_input.value->>'method',
      'amount_paise', amount.amount_paise::text,
      'area_sqft', amount.area_sqft::text,
      'exact_numerator', amount.exact_numerator,
      'exact_denominator', amount.exact_denominator,
      'balancing_adjustment_paise', amount.balancing_adjustment_paise,
      'exempt', amount.exempt,
      'exemption_funding_paise', amount.exemption_funding_paise::text,
      'provisional', amount.provisional,
      'occupancy', amount.occupancy,
      'approval_reference', approval.reference,
      'approval_on', approval.decision_on
    ) ORDER BY line.id)
    FROM public.billing_bill_lines line
    JOIN public.maintenance_unit_amounts amount
      ON amount.society_id = line.society_id
      AND amount.id = line.maintenance_unit_amount_id
    JOIN public.maintenance_scenario_versions version
      ON version.society_id = amount.society_id
      AND version.id = amount.scenario_version_id
    JOIN public.maintenance_scenario_approvals approval
      ON approval.scenario_version_id = version.id
    JOIN public.billing_charge_types charge
      ON charge.society_id = line.society_id
      AND charge.id = line.charge_type_id
    JOIN LATERAL (
      SELECT value FROM jsonb_array_elements(version.inputs->'charges') value
      WHERE value->>'charge_type_id' = line.charge_type_id::text
      LIMIT 1
    ) charge_input ON true
    WHERE line.society_id = p_society_id
      AND line.bill_id = p_bill_id
      AND line.maintenance_unit_amount_id IS NOT NULL
  ), '[]'::jsonb);
END;
$$;
REVOKE ALL ON FUNCTION public.billing_maintenance_breakdown(uuid, uuid)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.billing_maintenance_breakdown(uuid, uuid)
  TO authenticated;

CREATE FUNCTION public.billing_maintenance_estimate(
  p_society_id uuid, p_period_start date, p_unit_id uuid,
  p_custom_amounts jsonb
) RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  unit public.units;
  result jsonb;
  charge_ids uuid[];
BEGIN
  IF NOT private.module_enabled(p_society_id, 'billing')
    OR NOT (
      private.has_role(p_society_id, ARRAY['admin']::text[])
      OR private.has_role(p_society_id, ARRAY['committee']::text[])
    )
  THEN
    RAISE EXCEPTION 'Billing read access is required.' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO unit FROM public.units
  WHERE society_id = p_society_id AND id = p_unit_id AND active;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'The flat is not available.' USING ERRCODE = 'P0002';
  END IF;
  SELECT coalesce(array_agg(id), ARRAY[]::uuid[]) INTO charge_ids
  FROM public.billing_charge_types
  WHERE society_id = p_society_id AND active;
  WITH plan AS MATERIALIZED (
    SELECT line.*
    FROM private.billing_calculate_plan(
      p_society_id, p_period_start, ARRAY[p_unit_id], charge_ids,
      p_custom_amounts
    ) line
  )
  SELECT jsonb_build_object(
    'area_sqft', unit.area_sqft::text,
    'occupancy', (SELECT occupancy FROM plan LIMIT 1),
    'lines', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'charge_type_id', line.charge_type_id,
        'charge_name', line.charge_name,
        'amount_paise', line.amount_paise
      ) ORDER BY line.charge_name, line.charge_type_id)
      FROM plan line WHERE line.skip_reason IS NULL
    ), '[]'::jsonb),
    'skipped', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'charge_type_id', line.charge_type_id,
        'charge_name', line.charge_name,
        'reason', line.skip_reason
      ) ORDER BY line.charge_name, line.charge_type_id)
      FROM plan line WHERE line.skip_reason IS NOT NULL
    ), '[]'::jsonb),
    'total_paise', coalesce((
      SELECT sum(line.amount_paise)
      FROM plan line WHERE line.skip_reason IS NULL
    ), 0)::text
  ) INTO result;
  RETURN result;
END;
$$;
REVOKE ALL ON FUNCTION public.billing_maintenance_estimate(
  uuid, date, uuid, jsonb
) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.billing_maintenance_estimate(
  uuid, date, uuid, jsonb
) TO authenticated;
