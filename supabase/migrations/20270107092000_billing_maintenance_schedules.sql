-- P77B external approval and separately prepared dated maintenance schedules.
CREATE TABLE public.maintenance_scenario_approvals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  society_id uuid NOT NULL,
  scenario_version_id uuid NOT NULL,
  decision_on date NOT NULL,
  reference text NOT NULL,
  client_request_id uuid NOT NULL,
  request_id text NOT NULL,
  approved_by uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  approved_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT maintenance_scenario_approvals_version_fkey
    FOREIGN KEY (society_id, scenario_version_id)
    REFERENCES public.maintenance_scenario_versions (society_id, id)
    ON DELETE RESTRICT,
  CONSTRAINT maintenance_scenario_approvals_version_key
    UNIQUE (scenario_version_id),
  CONSTRAINT maintenance_scenario_approvals_request_key
    UNIQUE (society_id, approved_by, client_request_id),
  CONSTRAINT maintenance_scenario_approvals_reference_check
    CHECK (
      reference = btrim(reference)
      AND char_length(reference) BETWEEN 2 AND 200
      AND request_id = btrim(request_id)
      AND char_length(request_id) BETWEEN 1 AND 128
    )
);
CREATE INDEX maintenance_scenario_approvals_society_idx
  ON public.maintenance_scenario_approvals (society_id, approved_at DESC);

CREATE TABLE public.billing_maintenance_schedules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  society_id uuid NOT NULL,
  scenario_version_id uuid NOT NULL,
  charge_type_id uuid NOT NULL,
  covered_months date[] NOT NULL,
  status text NOT NULL DEFAULT 'prepared',
  request_id text NOT NULL,
  prepared_by uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  prepared_at timestamptz NOT NULL DEFAULT now(),
  activated_at timestamptz,
  superseded_by uuid,
  returned_by uuid REFERENCES public.profiles (id) ON DELETE RESTRICT,
  returned_at timestamptz,
  return_request_id text,
  CONSTRAINT billing_maintenance_schedules_version_fkey
    FOREIGN KEY (society_id, scenario_version_id)
    REFERENCES public.maintenance_scenario_versions (society_id, id)
    ON DELETE RESTRICT,
  CONSTRAINT billing_maintenance_schedules_charge_fkey
    FOREIGN KEY (society_id, charge_type_id)
    REFERENCES public.billing_charge_types (society_id, id)
    ON DELETE RESTRICT,
  CONSTRAINT billing_maintenance_schedules_society_id_id_key
    UNIQUE (society_id, id),
  CONSTRAINT billing_maintenance_schedules_status_check
    CHECK (status IN ('prepared', 'active', 'superseded', 'returned')),
  CONSTRAINT billing_maintenance_schedules_months_check
    CHECK (
      cardinality(covered_months) BETWEEN 1 AND 12
      AND covered_months[1] = date_trunc('month', covered_months[1])::date
    ),
  CONSTRAINT billing_maintenance_schedules_state_check
    CHECK (
      (status = 'prepared' AND activated_at IS NULL
        AND superseded_by IS NULL AND returned_by IS NULL
        AND returned_at IS NULL AND return_request_id IS NULL)
      OR (status = 'active' AND activated_at IS NOT NULL
        AND superseded_by IS NULL AND returned_by IS NULL
        AND returned_at IS NULL AND return_request_id IS NULL)
      OR (status = 'superseded' AND superseded_by IS NOT NULL)
      OR (
        status = 'returned' AND returned_by IS NOT NULL
        AND returned_at IS NOT NULL
        AND return_request_id = btrim(return_request_id)
      )
    ),
  CONSTRAINT billing_maintenance_schedules_request_check
    CHECK (
      request_id = btrim(request_id)
      AND char_length(request_id) BETWEEN 1 AND 128
    ),
  CONSTRAINT billing_maintenance_schedules_superseded_fkey
    FOREIGN KEY (society_id, superseded_by)
    REFERENCES public.billing_maintenance_schedules (society_id, id)
    ON DELETE RESTRICT
);
CREATE INDEX billing_maintenance_schedules_charge_status_idx
  ON public.billing_maintenance_schedules (
    society_id, charge_type_id, status
  );
CREATE INDEX billing_maintenance_schedules_version_idx
  ON public.billing_maintenance_schedules (
    society_id, scenario_version_id, status
  );
CREATE INDEX billing_maintenance_schedules_prepared_by_idx
  ON public.billing_maintenance_schedules (prepared_by);

ALTER TABLE public.maintenance_scenario_approvals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.billing_maintenance_schedules ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.maintenance_scenario_approvals,
  public.billing_maintenance_schedules
  FROM PUBLIC, anon, authenticated;
CREATE POLICY maintenance_scenario_approvals_no_direct_access
  ON public.maintenance_scenario_approvals
  FOR ALL TO authenticated USING (false);
CREATE POLICY billing_maintenance_schedules_no_direct_access
  ON public.billing_maintenance_schedules
  FOR ALL TO authenticated USING (false);

CREATE FUNCTION private.maintenance_schedule_append_only()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  RAISE EXCEPTION 'Maintenance approval history is append-only.'
    USING ERRCODE = '55000';
END;
$$;
REVOKE ALL ON FUNCTION private.maintenance_schedule_append_only()
  FROM PUBLIC, anon, authenticated;
CREATE TRIGGER maintenance_scenario_approvals_append_only
  BEFORE UPDATE OR DELETE ON public.maintenance_scenario_approvals
  FOR EACH ROW EXECUTE FUNCTION private.maintenance_schedule_append_only();

CREATE FUNCTION public.expense_record_maintenance_approval(
  p_society_id uuid, p_version_id uuid, p_decision_on date, p_reference text,
  p_client_request_id uuid, p_request_id text
) RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  version public.maintenance_scenario_versions;
  scenario public.maintenance_scenarios;
  approval public.maintenance_scenario_approvals;
  result_id uuid;
BEGIN
  IF NOT private.module_enabled(p_society_id, 'expense')
    OR NOT private.module_enabled(p_society_id, 'billing')
    OR NOT private.has_role(p_society_id, ARRAY['admin']::text[])
    OR NOT private.society_writable(p_society_id)
  THEN
    RAISE EXCEPTION 'Expense and Billing administrator access is required.'
      USING ERRCODE = '42501';
  END IF;
  SELECT * INTO approval
  FROM public.maintenance_scenario_approvals
  WHERE society_id = p_society_id
    AND approved_by = auth.uid() AND client_request_id = p_client_request_id;
  IF FOUND THEN
    IF approval.scenario_version_id = p_version_id
      AND approval.decision_on = p_decision_on
      AND approval.reference = btrim(p_reference)
    THEN RETURN approval.id; END IF;
    RAISE EXCEPTION 'The approval request ID changed payload.'
      USING ERRCODE = '23505';
  END IF;
  IF p_decision_on IS NULL
    OR p_decision_on > private.billing_society_today(p_society_id)
    OR p_reference IS NULL
    OR char_length(btrim(p_reference)) NOT BETWEEN 2 AND 200
    OR p_request_id IS NULL
    OR char_length(p_request_id) NOT BETWEEN 1 AND 128
  THEN
    RAISE EXCEPTION 'Enter the actual outside approval date and reference.'
      USING ERRCODE = '22023';
  END IF;
  SELECT * INTO version
  FROM public.maintenance_scenario_versions
  WHERE society_id = p_society_id AND id = p_version_id
  FOR SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Maintenance comparison was not found.'
      USING ERRCODE = 'P0002';
  END IF;
  SELECT * INTO scenario FROM public.maintenance_scenarios
  WHERE society_id = p_society_id AND id = version.scenario_id
  FOR SHARE;
  IF scenario.current_revision <> version.revision THEN
    RAISE EXCEPTION 'A newer comparison exists. Approve the current version.'
      USING ERRCODE = '23505';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.expense_budgets budget
    WHERE budget.society_id = p_society_id AND budget.id = version.budget_id
      AND budget.status = 'approved' AND budget.version = version.budget_version
  ) THEN
    RAISE EXCEPTION 'The approved budget changed. Recompare before approval.'
      USING ERRCODE = '23505';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.maintenance_scenario_versions newer
    JOIN public.maintenance_scenarios saved
      ON saved.id = newer.scenario_id AND saved.society_id = newer.society_id
    WHERE newer.id = version.id AND saved.current_revision <> newer.revision
  ) THEN
    RAISE EXCEPTION 'This comparison is stale.' USING ERRCODE = '23505';
  END IF;
  INSERT INTO public.maintenance_scenario_approvals (
    society_id, scenario_version_id, decision_on, reference,
    client_request_id, request_id, approved_by
  ) VALUES (
    p_society_id, p_version_id, p_decision_on, btrim(p_reference),
    p_client_request_id, p_request_id, auth.uid()
  ) RETURNING id INTO result_id;
  INSERT INTO public.audit_logs (
    society_id, actor_id, actor_role, action, entity_type, entity_id,
    "after", request_id
  ) VALUES (
    p_society_id, auth.uid(), 'admin', 'expense.maintenance.approval.record',
    'maintenance_scenario_version', p_version_id::text,
    jsonb_build_object('decision_on', p_decision_on, 'reference', btrim(p_reference)),
    p_request_id
  );
  RETURN result_id;
END;
$$;
REVOKE ALL ON FUNCTION public.expense_record_maintenance_approval(
  uuid, uuid, date, text, uuid, text
) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.expense_record_maintenance_approval(
  uuid, uuid, date, text, uuid, text
) TO authenticated;

CREATE FUNCTION public.expense_maintenance_approval_status(
  p_society_id uuid, p_version_ids uuid[]
) RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT private.module_enabled(p_society_id, 'expense')
    OR NOT private.has_role(p_society_id, ARRAY['admin', 'committee']::text[])
  THEN
    RAISE EXCEPTION 'Expense read access is required.'
      USING ERRCODE = '42501';
  END IF;
  RETURN coalesce((
    SELECT jsonb_agg(jsonb_build_object(
      'version_id', approval.scenario_version_id,
      'approved_on', approval.decision_on,
      'reference', approval.reference
    ) ORDER BY approval.approved_at)
    FROM public.maintenance_scenario_approvals approval
    WHERE approval.society_id = p_society_id
      AND approval.scenario_version_id = ANY(p_version_ids)
  ), '[]'::jsonb);
END;
$$;
REVOKE ALL ON FUNCTION public.expense_maintenance_approval_status(uuid, uuid[])
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.expense_maintenance_approval_status(uuid, uuid[])
  TO authenticated;

CREATE FUNCTION public.billing_prepare_maintenance_schedule(
  p_society_id uuid, p_version_id uuid, p_mappings jsonb,
  p_request_id text
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  version public.maintenance_scenario_versions;
  mapping record;
  month date;
  result_ids uuid[] := ARRAY[]::uuid[];
  result_id uuid;
  existing_schedule public.billing_maintenance_schedules;
BEGIN
  IF NOT private.module_enabled(p_society_id, 'expense')
    OR NOT private.module_enabled(p_society_id, 'billing')
    OR NOT private.has_role(p_society_id, ARRAY['admin']::text[])
    OR NOT private.society_writable(p_society_id)
  THEN
    RAISE EXCEPTION 'Expense and Billing administrator access is required.'
      USING ERRCODE = '42501';
  END IF;
  IF p_request_id IS NULL OR char_length(p_request_id) NOT BETWEEN 1 AND 128
    OR jsonb_typeof(p_mappings) <> 'array'
    OR jsonb_array_length(p_mappings) NOT BETWEEN 1 AND 100
  THEN
    RAISE EXCEPTION 'Confirm the future charge mappings and dates.'
      USING ERRCODE = '22023';
  END IF;
  PERFORM pg_advisory_xact_lock(
    hashtextextended(p_society_id::text || ':maintenance-schedule', 0)
  );
  SELECT * INTO version FROM public.maintenance_scenario_versions
  WHERE society_id = p_society_id AND id = p_version_id
  FOR SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Maintenance comparison was not found.'
      USING ERRCODE = 'P0002';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.maintenance_scenario_approvals approval
    WHERE approval.society_id = p_society_id
      AND approval.scenario_version_id = p_version_id
  )
  OR NOT EXISTS (
    SELECT 1 FROM public.maintenance_scenarios scenario
    JOIN public.expense_budgets budget
      ON budget.society_id = scenario.society_id
      AND budget.id = scenario.budget_id
    WHERE scenario.society_id = p_society_id
      AND scenario.id = version.scenario_id
      AND scenario.current_revision = version.revision
      AND budget.status = 'approved'
      AND budget.version = version.budget_version
  ) THEN
    RAISE EXCEPTION 'Record approval for the current comparison before transfer.'
      USING ERRCODE = '23505';
  END IF;
  SELECT * INTO existing_schedule
  FROM public.billing_maintenance_schedules
  WHERE society_id = p_society_id
    AND scenario_version_id = p_version_id
    AND request_id = p_request_id AND prepared_by = auth.uid()
  ORDER BY id LIMIT 1;
  IF FOUND THEN
    SELECT coalesce(array_agg(id ORDER BY id), ARRAY[]::uuid[]) INTO result_ids
    FROM public.billing_maintenance_schedules
    WHERE society_id = p_society_id AND scenario_version_id = p_version_id
      AND request_id = p_request_id AND prepared_by = auth.uid();
    RETURN to_jsonb(result_ids);
  END IF;
  FOR mapping IN
    SELECT * FROM jsonb_to_recordset(p_mappings) AS parsed(
      charge_type_id uuid, months date[]
    )
  LOOP
    IF mapping.charge_type_id IS NULL OR cardinality(mapping.months) < 1
      OR cardinality(mapping.months) <> (
        SELECT count(DISTINCT value) FROM unnest(mapping.months) value
      )
      OR NOT EXISTS (
        SELECT 1 FROM jsonb_array_elements(version.inputs->'charges') charge(value)
        WHERE (charge.value->>'charge_type_id')::uuid = mapping.charge_type_id
      )
      OR EXISTS (
        SELECT 1 FROM unnest(mapping.months) selected(month)
        WHERE NOT EXISTS (
          SELECT 1
          FROM jsonb_array_elements_text(version.inputs->'months') saved(month)
          WHERE saved.month::date = selected.month
        )
      )
      OR EXISTS (
        SELECT 1 FROM unnest(mapping.months) selected(month)
        WHERE selected.month < date_trunc(
          'month', private.billing_society_today(p_society_id)
        )::date
      )
    THEN
      RAISE EXCEPTION 'The mappings must exactly use future months in the comparison.'
        USING ERRCODE = '22023';
    END IF;
    FOREACH month IN ARRAY mapping.months LOOP
      IF EXISTS (
        SELECT 1 FROM public.billing_bill_lines line
        WHERE line.society_id = p_society_id
          AND line.charge_type_id = mapping.charge_type_id
          AND line.period_start = month
      ) THEN
        RAISE EXCEPTION 'A partly billed month cannot be replaced.'
          USING ERRCODE = '23505';
      END IF;
      IF EXISTS (
        SELECT 1 FROM public.billing_maintenance_schedules schedule
        WHERE schedule.society_id = p_society_id
          AND schedule.charge_type_id = mapping.charge_type_id
          AND schedule.status IN ('prepared', 'active')
          AND month = ANY(schedule.covered_months)
      ) THEN
        RAISE EXCEPTION 'A dated rate already covers this charge and month.'
          USING ERRCODE = '23505';
      END IF;
      IF EXISTS (
        SELECT 1 FROM public.maintenance_unit_amounts allocation
        WHERE allocation.society_id = p_society_id
          AND allocation.scenario_version_id = p_version_id
          AND allocation.charge_type_id = mapping.charge_type_id
          AND allocation.month_start = month
      ) IS FALSE THEN
        RAISE EXCEPTION 'The calculation is missing for a mapped month.'
          USING ERRCODE = '23505';
      END IF;
    END LOOP;
    INSERT INTO public.billing_maintenance_schedules (
      society_id, scenario_version_id, charge_type_id,
      covered_months, request_id, prepared_by
    ) VALUES (
      p_society_id, p_version_id, mapping.charge_type_id,
      mapping.months, p_request_id, auth.uid()
    ) RETURNING id INTO result_id;
    result_ids := array_append(result_ids, result_id);
  END LOOP;
  INSERT INTO public.audit_logs (
    society_id, actor_id, actor_role, action, entity_type, entity_id,
    "after", request_id
  ) VALUES (
    p_society_id, auth.uid(), 'admin', 'billing.maintenance.schedule.prepare',
    'maintenance_scenario_version', p_version_id::text,
    jsonb_build_object('schedule_ids', to_jsonb(result_ids)),
    p_request_id
  );
  RETURN to_jsonb(result_ids);
END;
$$;
REVOKE ALL ON FUNCTION public.billing_prepare_maintenance_schedule(
  uuid, uuid, jsonb, text
) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.billing_prepare_maintenance_schedule(
  uuid, uuid, jsonb, text
) TO authenticated;
