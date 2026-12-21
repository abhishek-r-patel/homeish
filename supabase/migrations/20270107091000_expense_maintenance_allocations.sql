-- P77A exact largest-remainder allocations and comparison transactions.
CREATE TABLE public.maintenance_unit_amounts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  society_id uuid NOT NULL,
  scenario_version_id uuid NOT NULL,
  charge_type_id uuid NOT NULL,
  month_start date NOT NULL,
  unit_id uuid NOT NULL,
  occupancy text NOT NULL,
  provisional boolean NOT NULL,
  eligible boolean NOT NULL,
  exempt boolean NOT NULL,
  area_sqft numeric(8, 2),
  weight numeric(20, 2) NOT NULL,
  exact_numerator text NOT NULL,
  exact_denominator text NOT NULL,
  fractional_rank integer,
  amount_paise bigint NOT NULL,
  balancing_adjustment_paise bigint NOT NULL,
  exemption_funding_paise bigint NOT NULL DEFAULT 0,
  CONSTRAINT maintenance_unit_amounts_version_fkey
    FOREIGN KEY (society_id, scenario_version_id)
    REFERENCES public.maintenance_scenario_versions (society_id, id)
    ON DELETE RESTRICT,
  CONSTRAINT maintenance_unit_amounts_charge_fkey
    FOREIGN KEY (society_id, charge_type_id)
    REFERENCES public.billing_charge_types (society_id, id)
    ON DELETE RESTRICT,
  CONSTRAINT maintenance_unit_amounts_unit_fkey
    FOREIGN KEY (society_id, unit_id)
    REFERENCES public.units (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT maintenance_unit_amounts_month_check
    CHECK (month_start = date_trunc('month', month_start)::date),
  CONSTRAINT maintenance_unit_amounts_occupancy_check
    CHECK (occupancy IN ('owner', 'tenant', 'vacant')),
  CONSTRAINT maintenance_unit_amounts_state_check
    CHECK (
      NOT exempt OR NOT eligible
    ),
  CONSTRAINT maintenance_unit_amounts_weight_check
    CHECK (weight >= 0),
  CONSTRAINT maintenance_unit_amounts_exact_check
    CHECK (
      exact_numerator ~ '^[0-9]+$'
      AND exact_denominator ~ '^[1-9][0-9]*$'
    ),
  CONSTRAINT maintenance_unit_amounts_rank_check
    CHECK (fractional_rank IS NULL OR fractional_rank > 0),
  CONSTRAINT maintenance_unit_amounts_money_check
    CHECK (
      amount_paise BETWEEN 0 AND 9007199254740991
      AND balancing_adjustment_paise BETWEEN -9007199254740991
        AND 9007199254740991
      AND exemption_funding_paise BETWEEN 0 AND 9007199254740991
    ),
  CONSTRAINT maintenance_unit_amounts_unique
    UNIQUE (scenario_version_id, charge_type_id, month_start, unit_id),
  CONSTRAINT maintenance_unit_amounts_society_id_id_key
    UNIQUE (society_id, id)
);
CREATE INDEX maintenance_unit_amounts_version_month_idx
  ON public.maintenance_unit_amounts (
    society_id, scenario_version_id, month_start, charge_type_id, unit_id
  );
CREATE INDEX maintenance_unit_amounts_unit_month_idx
  ON public.maintenance_unit_amounts (
    society_id, unit_id, month_start, charge_type_id
  );

ALTER TABLE public.maintenance_unit_amounts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.maintenance_unit_amounts FROM PUBLIC, anon, authenticated;
CREATE POLICY maintenance_unit_amounts_no_direct_access
  ON public.maintenance_unit_amounts FOR ALL TO authenticated USING (false);

CREATE FUNCTION private.maintenance_scenario_month_amount(
  p_total bigint, p_month_count integer, p_month_index integer,
  p_increment integer
) RETURNS bigint
LANGUAGE plpgsql
IMMUTABLE
SET search_path = ''
AS $$
DECLARE
  total_units numeric := p_total / p_increment;
  base_units numeric := trunc(total_units / p_month_count);
  extra_units bigint;
BEGIN
  IF p_total < 0 OR p_increment NOT IN (1, 100)
    OR mod(p_total, p_increment) <> 0
    OR p_month_count < 1 OR p_month_index < 1
    OR p_month_index > p_month_count
  THEN
    RAISE EXCEPTION 'The maintenance pool cannot use the configured increment.'
      USING ERRCODE = '22023';
  END IF;
  extra_units := total_units::bigint - base_units::bigint * p_month_count;
  RETURN (
    base_units::bigint + CASE WHEN p_month_index <= extra_units THEN 1 ELSE 0 END
  ) * p_increment;
END;
$$;
REVOKE ALL ON FUNCTION private.maintenance_scenario_month_amount(
  bigint, integer, integer, integer
) FROM PUBLIC, anon, authenticated;

CREATE FUNCTION private.maintenance_scenario_allocate_version(
  p_society_id uuid, p_version_id uuid
) RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  version public.maintenance_scenario_versions;
  configured_rounding text;
  increment integer;
  today date;
  unit_ids uuid[];
  charge record;
  month text;
  month_index integer;
  month_target bigint;
  month_gap bigint;
  remaining_target numeric;
  exempt_count integer;
  formula_total numeric;
  allocated_total bigint;
  custom_count integer;
BEGIN
  SELECT * INTO version
  FROM public.maintenance_scenario_versions
  WHERE society_id = p_society_id AND id = p_version_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Maintenance comparison was not found.'
      USING ERRCODE = 'P0002';
  END IF;
  SELECT coalesce(settings->>'rounding', 'rupee') INTO configured_rounding
  FROM public.module_configs
  WHERE society_id = p_society_id AND module_key = 'billing';
  IF configured_rounding NOT IN ('paise', 'rupee') THEN
    RAISE EXCEPTION 'Billing rounding settings are invalid.'
      USING ERRCODE = '22023';
  END IF;
  increment := CASE configured_rounding WHEN 'rupee' THEN 100 ELSE 1 END;
  SELECT array_agg(id ORDER BY id) INTO unit_ids
  FROM public.units
  WHERE society_id = p_society_id AND active;
  IF coalesce(cardinality(unit_ids), 0) = 0 THEN
    RAISE EXCEPTION 'There are no active flats to allocate.'
      USING ERRCODE = '22023';
  END IF;
  today := private.billing_society_today(p_society_id);

  FOR charge IN
    SELECT item.value || jsonb_build_object(
      'eligibility', source.eligibility
    ) AS value
    FROM jsonb_array_elements(version.inputs->'charges') AS item(value)
    JOIN public.billing_charge_types source
      ON source.society_id = p_society_id
      AND source.id = (item.value->>'charge_type_id')::uuid
    WHERE item.value->>'method' <> 'percent_of_charge'
    ORDER BY item.value->>'charge_type_id'
  LOOP
    FOR month_index IN
      SELECT generate_series(
        1, jsonb_array_length(version.inputs->'months')
      )
    LOOP
      month := version.inputs->'months'->>(month_index - 1);
      month_target := private.maintenance_scenario_month_amount(
        (charge.value->>'target_paise')::bigint,
        jsonb_array_length(version.inputs->'months'),
        month_index,
        increment
      );
      month_gap := private.maintenance_scenario_month_amount(
        (charge.value->'gap_funding'->>'amount_paise')::bigint,
        jsonb_array_length(version.inputs->'months'),
        month_index,
        increment
      );
      remaining_target := month_target - month_gap;
      IF remaining_target < 0 THEN
        RAISE EXCEPTION 'Exemption funding is greater than the charge target.'
          USING ERRCODE = '22023';
      END IF;
      SELECT count(*)::integer INTO exempt_count
      FROM jsonb_array_elements_text(
        coalesce(charge.value->'exempt_unit_ids', '[]'::jsonb)
      );

      IF charge.value->>'method' IN ('equal', 'area') THEN
        WITH source AS MATERIALIZED (
          SELECT unit.id AS unit_id, unit.area_sqft,
            CASE
              WHEN occ.occupancy = 'unconfirmed' THEN 'vacant'
              ELSE occ.occupancy
            END AS occupancy,
            (month::date > today AND charge.value->>'eligibility' <> 'all')
              AS provisional,
            (
              charge.value->>'eligibility' = 'all'
              OR charge.value->>'eligibility' = occ.occupancy
            ) AS rule_eligible,
            COALESCE(
              charge.value->'exempt_unit_ids' ? unit.id::text, false
            ) AS exempt
          FROM public.units unit
          JOIN private.billing_unit_occupancy(
            p_society_id, unit_ids, today
          ) occ ON occ.unit_id = unit.id
          WHERE unit.society_id = p_society_id AND unit.id = ANY(unit_ids)
        ),
        weighted AS (
          SELECT source.*,
            CASE WHEN source.rule_eligible AND NOT source.exempt
              THEN CASE
                WHEN charge.value->>'method' = 'area'
                  THEN coalesce(source.area_sqft, 0) * 100
                ELSE 1::numeric
              END
              ELSE 0::numeric
            END AS weight
          FROM source
        ),
        checked AS MATERIALIZED (
          SELECT weighted.*,
            CASE
              WHEN charge.value->>'method' = 'area'
                AND weighted.rule_eligible AND NOT weighted.exempt
                AND weighted.area_sqft IS NULL
              THEN true ELSE false
            END AS missing_area
          FROM weighted
        ),
        totals AS (
          SELECT coalesce(sum(weight), 0)::numeric AS weight_total
          FROM checked
        ),
        quota AS (
          SELECT checked.*,
            remaining_target::numeric / increment AS total_units,
            floor(
              (remaining_target::numeric / increment)
              * checked.weight / nullif(totals.weight_total, 0)
            )::bigint AS floor_units,
            CASE WHEN checked.weight > 0
              THEN mod(
                (
                  (remaining_target::numeric / increment)
                  * checked.weight
                )::bigint,
                totals.weight_total::bigint
              )
              ELSE 0
            END AS remainder
          FROM checked CROSS JOIN totals
        ),
        ranked AS (
          SELECT quota.*,
            row_number() OVER (
              ORDER BY remainder DESC, unit_id
            ) AS fractional_rank,
            (
              remaining_target::numeric / increment
            )::bigint - coalesce(sum(floor_units) OVER (), 0) AS extra_units
          FROM quota
        )
        INSERT INTO public.maintenance_unit_amounts (
          society_id, scenario_version_id, charge_type_id, month_start,
          unit_id, occupancy, provisional, eligible, exempt, area_sqft,
          weight, exact_numerator, exact_denominator, fractional_rank,
          amount_paise, balancing_adjustment_paise,
          exemption_funding_paise
        )
        SELECT p_society_id, p_version_id,
          (charge.value->>'charge_type_id')::uuid, month::date,
          ranked.unit_id, ranked.occupancy, ranked.provisional,
          ranked.rule_eligible AND NOT ranked.exempt, ranked.exempt,
          ranked.area_sqft, ranked.weight,
          (remaining_target::numeric * ranked.weight)::text,
          CASE WHEN ranked.weight > 0 THEN (
            SELECT weight_total::text FROM totals
          ) ELSE '1' END,
          CASE WHEN ranked.weight > 0 THEN ranked.fractional_rank::integer END,
          CASE
            WHEN ranked.weight <= 0 THEN 0
            ELSE (
              ranked.floor_units
              + CASE WHEN ranked.fractional_rank <= ranked.extra_units
                THEN 1 ELSE 0 END
            ) * increment
          END,
          CASE
            WHEN ranked.weight > 0
              AND ranked.fractional_rank <= ranked.extra_units
            THEN increment ELSE 0
          END,
          CASE
            WHEN ranked.exempt
              AND ranked.unit_id = (
                SELECT ordered.unit_id
                FROM ranked ordered WHERE ordered.exempt
                ORDER BY ordered.unit_id LIMIT 1
              )
            THEN month_gap ELSE 0
          END
        FROM ranked;

        IF (SELECT count(*) FROM public.maintenance_unit_amounts
            WHERE scenario_version_id = p_version_id
              AND charge_type_id = (charge.value->>'charge_type_id')::uuid
              AND month_start = month::date AND amount_paise > 0) = 0
          OR EXISTS (
            SELECT 1 FROM public.units unit
            WHERE unit.society_id = p_society_id
              AND unit.id = ANY(unit_ids) AND unit.area_sqft IS NULL
              AND charge.value->>'method' = 'area'
          )
        THEN
          RAISE EXCEPTION 'The charge has missing area or no eligible weight.'
            USING ERRCODE = '22023';
        END IF;
      ELSE
        WITH source AS MATERIALIZED (
          SELECT unit.id AS unit_id, unit.area_sqft,
            CASE
              WHEN occ.occupancy = 'unconfirmed' THEN 'vacant'
              ELSE occ.occupancy
            END AS occupancy,
            (month::date > today AND charge.value->>'eligibility' <> 'all')
              AS provisional,
            (
              charge.value->>'eligibility' = 'all'
              OR charge.value->>'eligibility' = occ.occupancy
            ) AS rule_eligible,
            coalesce(
              charge.value->'exempt_unit_ids' ? unit.id::text, false
            ) AS exempt,
            CASE
              WHEN charge.value->>'method' = 'mixed'
                THEN (charge.value->>'fixed_paise')::numeric
                  + (charge.value->>'area_rate_paise')::numeric
                    * unit.area_sqft
              WHEN charge.value->>'method' = 'custom'
                THEN (
                  SELECT (custom.value->>'amount_paise')::numeric
                  FROM jsonb_array_elements(
                    coalesce(charge.value->'custom_amounts', '[]'::jsonb)
                  ) custom(value)
                  WHERE custom.value->>'unit_id' = unit.id::text
                )
              ELSE NULL
            END AS formula_amount
          FROM public.units unit
          JOIN private.billing_unit_occupancy(
            p_society_id, unit_ids, today
          ) occ ON occ.unit_id = unit.id
          WHERE unit.society_id = p_society_id AND unit.id = ANY(unit_ids)
        )
        INSERT INTO public.maintenance_unit_amounts (
          society_id, scenario_version_id, charge_type_id, month_start,
          unit_id, occupancy, provisional, eligible, exempt, area_sqft,
          weight, exact_numerator, exact_denominator, fractional_rank,
          amount_paise, balancing_adjustment_paise,
          exemption_funding_paise
        )
        SELECT p_society_id, p_version_id,
          (charge.value->>'charge_type_id')::uuid, month::date,
          source.unit_id, source.occupancy, source.provisional,
          source.rule_eligible AND NOT source.exempt, source.exempt,
          source.area_sqft,
          coalesce(source.formula_amount, 0),
          coalesce((source.formula_amount * 100)::text, '0'),
          '100', NULL,
          CASE
            WHEN NOT source.rule_eligible OR source.exempt THEN 0
            WHEN source.formula_amount IS NULL
              THEN 0
            ELSE source.formula_amount::bigint
          END,
          0,
          CASE
            WHEN source.exempt
              AND source.unit_id = (
                SELECT ordered.unit_id FROM source ordered
                WHERE ordered.exempt
                ORDER BY ordered.unit_id LIMIT 1
              )
            THEN month_gap ELSE 0
          END
        FROM source;

        IF EXISTS (
          SELECT 1 FROM public.maintenance_unit_amounts allocation
          WHERE allocation.scenario_version_id = p_version_id
            AND allocation.charge_type_id = (charge.value->>'charge_type_id')::uuid
            AND allocation.month_start = month::date
            AND allocation.eligible
            AND (
              allocation.exact_numerator::numeric
                <> allocation.amount_paise * 100
              OR allocation.weight IS NULL
            )
        ) THEN
          RAISE EXCEPTION 'The fixed, area or custom inputs do not produce exact paise.'
            USING ERRCODE = '22023';
        END IF;
      END IF;

      SELECT coalesce(sum(allocation.amount_paise), 0) INTO formula_total
      FROM public.maintenance_unit_amounts allocation
      WHERE allocation.scenario_version_id = p_version_id
        AND allocation.charge_type_id = (charge.value->>'charge_type_id')::uuid
        AND allocation.month_start = month::date;
      IF formula_total + month_gap <> month_target THEN
        RAISE EXCEPTION
          'Charge inputs, exemptions and funding do not equal the monthly pool.'
          USING ERRCODE = '22023';
      END IF;
      IF exempt_count > 0 AND month_gap = 0 THEN
        RAISE EXCEPTION 'Every exemption needs documented approved funding.'
          USING ERRCODE = '22023';
      END IF;
    END LOOP;
  END LOOP;

  FOR charge IN
    SELECT item.value || jsonb_build_object(
      'eligibility', source.eligibility
    ) AS value
    FROM jsonb_array_elements(version.inputs->'charges') AS item(value)
    JOIN public.billing_charge_types source
      ON source.society_id = p_society_id
      AND source.id = (item.value->>'charge_type_id')::uuid
    WHERE item.value->>'method' = 'percent_of_charge'
    ORDER BY item.value->>'charge_type_id'
  LOOP
    FOR month_index IN
      SELECT generate_series(
        1, jsonb_array_length(version.inputs->'months')
      )
    LOOP
      month := version.inputs->'months'->>(month_index - 1);
      month_target := private.maintenance_scenario_month_amount(
        (charge.value->>'target_paise')::bigint,
        jsonb_array_length(version.inputs->'months'),
        month_index,
        increment
      );
      month_gap := private.maintenance_scenario_month_amount(
        (charge.value->'gap_funding'->>'amount_paise')::bigint,
        jsonb_array_length(version.inputs->'months'),
        month_index,
        increment
      );
      INSERT INTO public.maintenance_unit_amounts (
        society_id, scenario_version_id, charge_type_id, month_start,
        unit_id, occupancy, provisional, eligible, exempt, area_sqft,
        weight, exact_numerator, exact_denominator, fractional_rank,
        amount_paise, balancing_adjustment_paise,
        exemption_funding_paise
      )
      SELECT p_society_id, p_version_id,
        (charge.value->>'charge_type_id')::uuid, month::date,
        unit.id, CASE WHEN occ.occupancy = 'unconfirmed' THEN 'vacant'
          ELSE occ.occupancy END,
        month::date > today AND charge.value->>'eligibility' <> 'all',
        (
          charge.value->>'eligibility' = 'all'
          OR charge.value->>'eligibility' = occ.occupancy
        ) AND NOT coalesce(
          charge.value->'exempt_unit_ids' ? unit.id::text, false
        ),
        coalesce(charge.value->'exempt_unit_ids' ? unit.id::text, false),
        unit.area_sqft, base.amount_paise,
        (base.amount_paise::numeric
          * (charge.value->>'percent_basis_points')::numeric)::text,
        '10000',
        NULL,
        (
          base.amount_paise::numeric
          * (charge.value->>'percent_basis_points')::numeric
          / 10000
        )::bigint,
        0,
        CASE
          WHEN coalesce(
            charge.value->'exempt_unit_ids' ? unit.id::text, false
          ) AND unit.id = (
            SELECT exempt.value::uuid
            FROM jsonb_array_elements_text(
              coalesce(charge.value->'exempt_unit_ids', '[]'::jsonb)
            ) exempt(value)
            ORDER BY exempt.value LIMIT 1
          )
          THEN month_gap ELSE 0
        END
      FROM public.units unit
      JOIN private.billing_unit_occupancy(
        p_society_id, unit_ids, today
      ) occ ON occ.unit_id = unit.id
      LEFT JOIN public.maintenance_unit_amounts base
        ON base.scenario_version_id = p_version_id
        AND base.charge_type_id = (
          charge.value->>'base_charge_type_id'
        )::uuid
        AND base.month_start = month::date
        AND base.unit_id = unit.id
      WHERE unit.society_id = p_society_id AND unit.id = ANY(unit_ids);
      IF EXISTS (
        SELECT 1 FROM public.maintenance_unit_amounts allocation
        WHERE allocation.scenario_version_id = p_version_id
          AND allocation.charge_type_id = (charge.value->>'charge_type_id')::uuid
          AND allocation.month_start = month::date
          AND allocation.eligible
          AND (
            allocation.exact_numerator::numeric
              % allocation.exact_denominator::numeric <> 0
            OR allocation.amount_paise % increment <> 0
          )
      ) THEN
        RAISE EXCEPTION 'The percentage produces a non-exact amount.'
          USING ERRCODE = '22023';
      END IF;
      SELECT coalesce(sum(allocation.amount_paise), 0) INTO formula_total
      FROM public.maintenance_unit_amounts allocation
      WHERE allocation.scenario_version_id = p_version_id
        AND allocation.charge_type_id = (charge.value->>'charge_type_id')::uuid
        AND allocation.month_start = month::date;
      IF formula_total + month_gap <> month_target THEN
        RAISE EXCEPTION
          'Percentage inputs and exemption funding do not equal the monthly pool.'
          USING ERRCODE = '22023';
      END IF;
    END LOOP;
  END LOOP;

  SELECT
    coalesce(sum(amount_paise), 0),
    coalesce(sum(exemption_funding_paise), 0)
  INTO allocated_total, formula_total
  FROM public.maintenance_unit_amounts
  WHERE scenario_version_id = p_version_id;
  IF allocated_total + formula_total <> version.target_paise
    OR (version.target_paise - allocated_total - formula_total) < 0
  THEN
    RAISE EXCEPTION 'The comparison has an unexplained difference.'
      USING ERRCODE = '22023';
  END IF;
END;
$$;
REVOKE ALL ON FUNCTION private.maintenance_scenario_allocate_version(uuid, uuid)
  FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.maintenance_scenario_save(
  p_society_id uuid, p_financial_year integer, p_input jsonb,
  p_expected_revision integer, p_client_request_id uuid, p_request_id text
) RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  budget_data jsonb;
  budget public.expense_budgets;
  scenario public.maintenance_scenarios;
  existing_version public.maintenance_scenario_versions;
  version_id uuid;
  revision integer;
  input_hash char(32);
  spending_total bigint := 0;
  reserve_total bigint;
  offset_total bigint := 0;
  surplus_total bigint;
  provided_total bigint;
  recovery_total bigint := 0;
  target_total bigint;
  target_charge_total bigint;
  expected_allocated_total bigint;
  expected_gap_total bigint;
  parsed_head record;
  matching jsonb;
  missing_count integer;
  configured_rounding text;
  offset_count integer;
BEGIN
  IF NOT private.module_enabled(p_society_id, 'expense')
    OR NOT private.module_enabled(p_society_id, 'billing')
    OR NOT private.has_role(p_society_id, ARRAY['admin']::text[])
    OR NOT private.society_writable(p_society_id)
  THEN
    RAISE EXCEPTION 'Expense and Billing administrator access is required.'
      USING ERRCODE = '42501';
  END IF;
  IF p_input IS NULL OR jsonb_typeof(p_input) <> 'object'
    OR p_request_id IS NULL OR char_length(p_request_id) NOT BETWEEN 1 AND 128
    OR p_client_request_id IS NULL
  THEN
    RAISE EXCEPTION 'The maintenance comparison is invalid.'
      USING ERRCODE = '22023';
  END IF;
  input_hash := md5(p_input::text);
  SELECT * INTO existing_version
  FROM public.maintenance_scenario_versions
  WHERE society_id = p_society_id
    AND created_by = auth.uid()
    AND client_request_id = p_client_request_id;
  IF FOUND THEN
    IF existing_version.input_hash = input_hash THEN
      RETURN existing_version.id;
    END IF;
    RAISE EXCEPTION 'The request ID was already used for different inputs.'
      USING ERRCODE = '23505';
  END IF;

  SELECT * INTO budget FROM public.expense_budgets
  WHERE society_id = p_society_id
    AND id = (p_input->>'budget_id')::uuid
    AND financial_year = p_financial_year
  FOR UPDATE;
  IF NOT FOUND OR budget.status <> 'approved' THEN
    RAISE EXCEPTION 'Choose a current approved budget.'
      USING ERRCODE = '22023';
  END IF;
  IF budget.version <> (p_input->>'expected_budget_version')::integer THEN
    RAISE EXCEPTION 'The approved budget changed.'
      USING ERRCODE = '23505';
  END IF;
  budget_data := public.expense_budget_get(p_society_id, p_financial_year);

  IF jsonb_typeof(p_input->'heads') <> 'array'
    OR jsonb_typeof(p_input->'months') <> 'array'
    OR jsonb_typeof(p_input->'charges') <> 'array'
    OR jsonb_array_length(p_input->'months') NOT BETWEEN 1 AND 12
    OR jsonb_array_length(p_input->'charges') NOT BETWEEN 1 AND 100
  THEN
    RAISE EXCEPTION 'Add valid heads, unbilled months and charge mappings.'
      USING ERRCODE = '22023';
  END IF;
  IF EXISTS (
    SELECT 1 FROM jsonb_array_elements_text(p_input->'months') value(month)
    WHERE month !~ '^[0-9]{4}-[0-9]{2}-01$'
      OR month::date < make_date(p_financial_year, 4, 1)
      OR month::date > make_date(p_financial_year + 1, 3, 1)
  ) OR (
    SELECT count(*) <> count(DISTINCT value)
    FROM jsonb_array_elements_text(p_input->'months') value(value)
  ) THEN
    RAISE EXCEPTION 'Choose distinct first-day months in the financial year.'
      USING ERRCODE = '22023';
  END IF;
  IF EXISTS (
    SELECT 1
    FROM jsonb_array_elements(p_input->'charges') charge(value)
    JOIN public.billing_bill_lines line
      ON line.society_id = p_society_id
      AND line.charge_type_id = (charge.value->>'charge_type_id')::uuid
    JOIN jsonb_array_elements_text(p_input->'months') month(value)
      ON line.period_start = month.value::date
  ) THEN
    RAISE EXCEPTION 'A selected month is partly or fully billed. Choose unbilled months.'
      USING ERRCODE = '22023';
  END IF;

  FOR parsed_head IN
    SELECT * FROM jsonb_to_recordset(p_input->'heads') AS parsed(
      category_id uuid, income_type text, recovery text,
      recoverable_paise bigint
    )
  LOOP
    SELECT plan.value INTO matching
    FROM jsonb_array_elements(budget_data->'current_plan') plan(value)
    WHERE plan.value->>'category_id' IS NOT DISTINCT FROM parsed_head.category_id::text
      AND plan.value->>'income_type' IS NOT DISTINCT FROM parsed_head.income_type
      AND plan.value->>'kind' = 'spending';
    IF matching IS NULL THEN
      RAISE EXCEPTION 'Every spending head must be classified from the approved budget.'
        USING ERRCODE = '22023';
    END IF;
    IF parsed_head.recovery = 'partial' AND (
      parsed_head.recoverable_paise IS NULL
      OR parsed_head.recoverable_paise < 1
      OR parsed_head.recoverable_paise > (matching->>'current_paise')::bigint
    ) THEN
      RAISE EXCEPTION 'A partial recovery must be within the approved head.'
        USING ERRCODE = '22023';
    END IF;
    recovery_total := recovery_total + CASE parsed_head.recovery
      WHEN 'full' THEN (matching->>'current_paise')::bigint
      WHEN 'partial' THEN parsed_head.recoverable_paise
      ELSE 0 END;
  END LOOP;
  SELECT count(*) INTO missing_count
  FROM jsonb_array_elements(budget_data->'current_plan') plan(value)
  WHERE plan.value->>'kind' = 'spending'
    AND NOT EXISTS (
      SELECT 1 FROM jsonb_to_recordset(p_input->'heads') head(
        category_id uuid, income_type text, recovery text,
        recoverable_paise bigint
      )
      WHERE head.category_id IS NOT DISTINCT FROM (plan.value->>'category_id')::uuid
        AND head.income_type IS NOT DISTINCT FROM plan.value->>'income_type'
    );
  IF missing_count > 0 THEN
    RAISE EXCEPTION 'Every approved spending head needs one classification.'
      USING ERRCODE = '22023';
  END IF;

  reserve_total := coalesce((p_input->'reserve'->>'amount_paise')::bigint, 0);
  surplus_total := coalesce(
    (p_input->'prior_surplus'->>'amount_paise')::bigint, 0
  );
  provided_total := coalesce(
    (p_input->>'already_provided_paise')::bigint, 0
  );
  SELECT coalesce(sum((value->>'amount_paise')::bigint), 0)
  INTO offset_total
  FROM jsonb_array_elements(coalesce(p_input->'offsets', '[]'::jsonb)) value;
  SELECT count(*) INTO offset_count
  FROM jsonb_array_elements(coalesce(p_input->'offsets', '[]'::jsonb)) value
  WHERE value->>'reference' = ''
     OR value->>'reference' IS NULL
     OR char_length(value->>'reference') > 200
     OR (value->>'amount_paise')::bigint <= 0;
  IF offset_count > 0
    OR EXISTS (
      SELECT 1
      FROM jsonb_array_elements(coalesce(p_input->'offsets', '[]'::jsonb)) value
      GROUP BY btrim(value->>'reference')
      HAVING count(*) > 1
    )
    OR reserve_total < 0 OR surplus_total < 0 OR provided_total < 0
    OR (reserve_total > 0 AND char_length(p_input->'reserve'->>'reference') < 2)
    OR (surplus_total > 0
      AND char_length(p_input->'prior_surplus'->>'reference') < 2)
    OR (provided_total > 0
      AND char_length(p_input->>'already_provided_reference') < 2)
  THEN
    RAISE EXCEPTION 'Funding inputs need positive amounts and distinct references.'
      USING ERRCODE = '22023';
  END IF;
  target_total := recovery_total + reserve_total
    - offset_total - surplus_total - provided_total;
  IF target_total <= 0 THEN
    RAISE EXCEPTION 'The remaining recovery target must be positive.'
      USING ERRCODE = '22023';
  END IF;
  SELECT coalesce(sum((value->>'target_paise')::bigint), 0)
  INTO target_charge_total
  FROM jsonb_array_elements(p_input->'charges') value;
  IF target_charge_total <> target_total THEN
    RAISE EXCEPTION 'The charge targets must equal the remaining recovery target.'
      USING ERRCODE = '22023';
  END IF;
  SELECT
    coalesce(sum(
      (value->>'target_paise')::bigint
      - (value->'gap_funding'->>'amount_paise')::bigint
    ), 0),
    coalesce(sum(
      (value->'gap_funding'->>'amount_paise')::bigint
    ), 0)
  INTO expected_allocated_total, expected_gap_total
  FROM jsonb_array_elements(p_input->'charges') value;
  IF EXISTS (
    SELECT 1 FROM jsonb_array_elements(p_input->'charges') value
    LEFT JOIN public.billing_charge_types charge
      ON charge.society_id = p_society_id
      AND charge.id = (value->>'charge_type_id')::uuid
      AND charge.active
    WHERE charge.id IS NULL
       OR value->>'method' NOT IN (
         'equal', 'area', 'mixed', 'custom', 'percent_of_charge'
       )
       OR (value->>'target_paise')::bigint <= 0
       OR (
         value->>'method' = 'percent_of_charge'
         AND (
           (value->>'base_charge_type_id')::uuid IS NULL
           OR (value->>'percent_basis_points')::integer NOT BETWEEN 1 AND 10000
           OR NOT EXISTS (
             SELECT 1 FROM jsonb_array_elements(p_input->'charges') base
             WHERE (base->>'charge_type_id')::uuid
               = (value->>'base_charge_type_id')::uuid
               AND base->>'method' <> 'percent_of_charge'
           )
         )
       )
  ) OR (
    SELECT count(*) <> count(DISTINCT (value->>'charge_type_id')::uuid)
    FROM jsonb_array_elements(p_input->'charges') value
  ) THEN
    RAISE EXCEPTION 'The selected charges or calculation bases are invalid.'
      USING ERRCODE = '22023';
  END IF;
  IF EXISTS (
    SELECT 1
    FROM jsonb_array_elements(p_input->'charges') charge
    CROSS JOIN jsonb_array_elements_text(
      coalesce(charge->'exempt_unit_ids', '[]'::jsonb)
    ) exempt(unit_id)
    LEFT JOIN public.units unit
      ON unit.society_id = p_society_id
      AND unit.id = exempt.unit_id::uuid
      AND unit.active
    WHERE unit.id IS NULL
  ) OR EXISTS (
    SELECT 1
    FROM jsonb_array_elements(p_input->'charges') charge
    CROSS JOIN jsonb_array_elements(
      coalesce(charge->'custom_amounts', '[]'::jsonb)
    ) custom(value)
    LEFT JOIN public.units unit
      ON unit.society_id = p_society_id
      AND unit.id = (custom.value->>'unit_id')::uuid
      AND unit.active
    WHERE unit.id IS NULL
  ) OR EXISTS (
    SELECT 1 FROM jsonb_array_elements(p_input->'charges') value
    WHERE (value->'gap_funding'->>'amount_paise')::bigint > 0
      AND char_length(btrim(value->'gap_funding'->>'reference')) < 2
  ) THEN
    RAISE EXCEPTION 'Exemptions and custom amounts must use valid flats and references.'
      USING ERRCODE = '22023';
  END IF;
  SELECT coalesce(settings->>'rounding', 'rupee') INTO configured_rounding
  FROM public.module_configs
  WHERE society_id = p_society_id AND module_key = 'billing';
  IF configured_rounding = 'rupee' AND EXISTS (
    SELECT 1 FROM jsonb_array_elements(p_input->'charges') value
    WHERE (value->>'target_paise')::bigint % 100 <> 0
      OR (value->'gap_funding'->>'amount_paise')::bigint % 100 <> 0
  ) THEN
    RAISE EXCEPTION 'Charge totals must use whole rupees for this society.'
      USING ERRCODE = '22023';
  END IF;

  IF p_input->>'scenario_id' IS NULL THEN
    IF p_expected_revision IS NOT NULL THEN
      RAISE EXCEPTION 'A new comparison cannot have an expected revision.'
        USING ERRCODE = '22023';
    END IF;
    INSERT INTO public.maintenance_scenarios (
      society_id, budget_id, financial_year, name, created_by
    ) VALUES (
      p_society_id, budget.id, p_financial_year, p_input->>'name', auth.uid()
    ) RETURNING * INTO scenario;
    revision := 1;
  ELSE
    SELECT * INTO scenario FROM public.maintenance_scenarios
    WHERE society_id = p_society_id
      AND id = (p_input->>'scenario_id')::uuid
    FOR UPDATE;
    IF NOT FOUND OR scenario.budget_id <> budget.id
      OR scenario.name <> p_input->>'name'
    THEN
      RAISE EXCEPTION 'The saved comparison changed.'
        USING ERRCODE = '23505';
    END IF;
    IF scenario.current_revision IS DISTINCT FROM p_expected_revision THEN
      RAISE EXCEPTION 'The saved comparison changed.'
        USING ERRCODE = '23505';
    END IF;
    revision := scenario.current_revision + 1;
  END IF;
  INSERT INTO public.maintenance_scenario_versions (
    society_id, scenario_id, budget_id, financial_year, revision,
    budget_version, input_hash, inputs, recovery_paise, reserve_paise,
    offset_paise, surplus_paise, already_provided_paise, target_paise,
    allocated_paise, exemption_funding_paise,
    client_request_id, request_id, created_by
  ) VALUES (
    p_society_id, scenario.id, budget.id, p_financial_year, revision,
    budget.version, input_hash, p_input, recovery_total, reserve_total,
    offset_total, surplus_total, provided_total, target_total,
    expected_allocated_total, expected_gap_total,
    p_client_request_id, p_request_id, auth.uid()
  ) RETURNING id INTO version_id;
  UPDATE public.maintenance_scenarios
  SET current_revision = revision, updated_at = now()
  WHERE id = scenario.id;
  PERFORM private.maintenance_scenario_allocate_version(
    p_society_id, version_id
  );
  INSERT INTO public.audit_logs (
    society_id, actor_id, actor_role, action, entity_type, entity_id,
    "after", request_id
  ) VALUES (
    p_society_id, auth.uid(), 'admin', 'expense.maintenance.compare.save',
    'maintenance_scenario_version', version_id::text,
    jsonb_build_object(
      'scenario_id', scenario.id, 'revision', revision,
      'budget_version', budget.version, 'target_paise', target_total
    ), p_request_id
  );
  RETURN version_id;
END;
$$;
REVOKE ALL ON FUNCTION public.maintenance_scenario_save(
  uuid, integer, jsonb, integer, uuid, text
) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.maintenance_scenario_save(
  uuid, integer, jsonb, integer, uuid, text
) TO authenticated;

CREATE FUNCTION public.maintenance_scenarios_get(
  p_society_id uuid, p_financial_year integer, p_version_ids uuid[]
) RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  budget public.expense_budgets;
  result jsonb;
  version_ids uuid[];
BEGIN
  IF NOT private.module_enabled(p_society_id, 'expense')
    OR NOT private.module_enabled(p_society_id, 'billing')
    OR NOT (
      private.has_role(p_society_id, ARRAY['admin']::text[])
      OR private.has_role(p_society_id, ARRAY['committee']::text[])
    )
  THEN
    RAISE EXCEPTION 'Expense and Billing read access is required.'
      USING ERRCODE = '42501';
  END IF;
  IF p_version_ids IS NOT NULL AND cardinality(p_version_ids) > 3 THEN
    RAISE EXCEPTION 'Compare no more than three alternatives.' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO budget FROM public.expense_budgets
  WHERE society_id = p_society_id AND financial_year = p_financial_year
    AND status = 'approved';
  version_ids := p_version_ids;
  IF version_ids IS NULL THEN
    SELECT coalesce(array_agg(selected.id ORDER BY selected.created_at DESC), ARRAY[]::uuid[])
    INTO version_ids
    FROM (
      SELECT latest.id, latest.created_at
      FROM public.maintenance_scenarios scenario
      JOIN public.maintenance_scenario_versions latest
        ON latest.society_id = scenario.society_id
        AND latest.scenario_id = scenario.id
        AND latest.revision = scenario.current_revision
      WHERE scenario.society_id = p_society_id
        AND scenario.financial_year = p_financial_year
      ORDER BY latest.created_at DESC
      LIMIT 3
    ) selected;
  END IF;
  SELECT jsonb_build_object(
    'financial_year', p_financial_year,
    'budget_id', budget.id,
    'budget_version', budget.version,
    'rounding', coalesce((
      SELECT config.settings->>'rounding'
      FROM public.module_configs config
      WHERE config.society_id = p_society_id AND config.module_key = 'billing'
    ), 'rupee'),
    'scenarios', coalesce((
      SELECT jsonb_agg(
        jsonb_build_object(
          'id', scenario.id,
          'name', scenario.name,
          'revision', version.revision,
          'version_id', version.id,
          'target_paise', version.target_paise::text,
          'allocated_paise', version.allocated_paise::text,
          'exemption_funding_paise', version.exemption_funding_paise::text,
          'rounding_difference_paise',
            version.rounding_difference_paise::text,
          'annual_difference_paise',
            (version.target_paise - version.allocated_paise
              - version.exemption_funding_paise)::text,
          'months', version.inputs->'months',
          'charges', (
            SELECT coalesce(jsonb_agg(jsonb_build_object(
              'charge_type_id', charge.value->>'charge_type_id',
              'charge_name', billing_charge.name,
              'method', charge.value->>'method',
              'target_paise', charge.value->>'target_paise',
              'allocated_paise', coalesce((
                SELECT sum(amount.amount_paise)::text
                FROM public.maintenance_unit_amounts amount
                WHERE amount.scenario_version_id = version.id
                  AND amount.charge_type_id
                    = (charge.value->>'charge_type_id')::uuid
              ), '0'),
              'gap_funding_paise',
                charge.value->'gap_funding'->>'amount_paise'
            ) ORDER BY charge.ordinality), '[]'::jsonb)
            FROM jsonb_array_elements(version.inputs->'charges')
              WITH ORDINALITY charge(value, ordinality)
            JOIN public.billing_charge_types billing_charge
              ON billing_charge.society_id = version.society_id
              AND billing_charge.id = (charge.value->>'charge_type_id')::uuid
          ),
          'rows', (
            SELECT coalesce(jsonb_agg(jsonb_build_object(
              'unit_id', amount.unit_id,
              'unit_number', unit.number,
              'occupancy', amount.occupancy,
              'provisional', amount.provisional,
              'eligible', amount.eligible,
              'exempt', amount.exempt,
              'area_sqft', amount.area_sqft::text,
              'weight', amount.weight::text,
              'exact_numerator', amount.exact_numerator,
              'exact_denominator', amount.exact_denominator,
              'fractional_rank', amount.fractional_rank,
              'amount_paise', amount.amount_paise::text,
              'balancing_adjustment_paise',
                amount.balancing_adjustment_paise,
              'exemption_funding_paise',
                amount.exemption_funding_paise::text,
              'month_start', amount.month_start,
              'charge_type_id', amount.charge_type_id,
              'charge_name', charge.name
            ) ORDER BY amount.month_start, amount.charge_type_id,
              unit.number, unit.id), '[]'::jsonb)
            FROM public.maintenance_unit_amounts amount
            JOIN public.units unit
              ON unit.society_id = amount.society_id
              AND unit.id = amount.unit_id
            JOIN public.billing_charge_types charge
              ON charge.society_id = amount.society_id
              AND charge.id = amount.charge_type_id
            WHERE amount.society_id = version.society_id
              AND amount.scenario_version_id = version.id
          ),
          'budget_stale', version.budget_version IS DISTINCT FROM budget.version
        ) ORDER BY version.created_at DESC
      )
      FROM public.maintenance_scenario_versions version
      JOIN public.maintenance_scenarios scenario
        ON scenario.society_id = version.society_id
        AND scenario.id = version.scenario_id
      WHERE version.society_id = p_society_id
        AND version.financial_year = p_financial_year
        AND version.id = ANY(version_ids)
    ), '[]'::jsonb),
    'charges', (
      SELECT coalesce(jsonb_agg(jsonb_build_object(
        'id', charge.id, 'name', charge.name, 'method', charge.method,
        'amount_paise', charge.amount_paise, 'eligibility', charge.eligibility
      ) ORDER BY charge.name, charge.id), '[]'::jsonb)
      FROM public.billing_charge_types charge
      WHERE charge.society_id = p_society_id AND charge.active
    ),
    'units', (
      SELECT coalesce(jsonb_agg(jsonb_build_object(
        'id', unit.id, 'number', unit.number,
        'area_sqft', unit.area_sqft::text
      ) ORDER BY unit.number, unit.id), '[]'::jsonb)
      FROM public.units unit
      WHERE unit.society_id = p_society_id AND unit.active
    )
  ) INTO result;
  RETURN result;
END;
$$;
REVOKE ALL ON FUNCTION public.maintenance_scenarios_get(
  uuid, integer, uuid[]
) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.maintenance_scenarios_get(
  uuid, integer, uuid[]
) TO authenticated;
