-- P77B exact audience communication before any scheduled charge can publish.
CREATE TABLE public.billing_maintenance_communications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  society_id uuid NOT NULL,
  scenario_version_id uuid NOT NULL,
  channel text NOT NULL,
  announced_on date NOT NULL,
  external_reference text,
  audience jsonb NOT NULL,
  affected_unit_count integer NOT NULL,
  household_count integer NOT NULL,
  confirmed_by uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  confirmed_at timestamptz NOT NULL DEFAULT now(),
  client_request_id uuid NOT NULL,
  request_id text NOT NULL,
  invalidated_at timestamptz,
  invalidated_by uuid REFERENCES public.profiles (id) ON DELETE RESTRICT,
  invalidation_reason text,
  CONSTRAINT billing_maintenance_communications_version_fkey
    FOREIGN KEY (society_id, scenario_version_id)
    REFERENCES public.maintenance_scenario_versions (society_id, id)
    ON DELETE RESTRICT,
  CONSTRAINT billing_maintenance_communications_version_key
    UNIQUE (scenario_version_id),
  CONSTRAINT billing_maintenance_communications_request_key
    UNIQUE (society_id, confirmed_by, client_request_id),
  CONSTRAINT billing_maintenance_communications_channel_check
    CHECK (channel IN ('in_app', 'external')),
  CONSTRAINT billing_maintenance_communications_external_check
    CHECK (
      (
        channel = 'external'
        AND external_reference IS NOT NULL
        AND external_reference = btrim(external_reference)
        AND char_length(external_reference) BETWEEN 2 AND 200
      )
      OR (channel = 'in_app' AND external_reference IS NULL)
    ),
  CONSTRAINT billing_maintenance_communications_coverage_check
    CHECK (
      affected_unit_count > 0
      AND household_count > 0
      AND jsonb_typeof(audience) = 'array'
    ),
  CONSTRAINT billing_maintenance_communications_request_check
    CHECK (
      request_id = btrim(request_id)
      AND char_length(request_id) BETWEEN 1 AND 128
    ),
  CONSTRAINT billing_maintenance_communications_invalidation_check
    CHECK (
      (invalidated_at IS NULL AND invalidated_by IS NULL
        AND invalidation_reason IS NULL)
      OR (invalidated_at IS NOT NULL AND invalidated_by IS NOT NULL
        AND invalidation_reason = btrim(invalidation_reason)
        AND char_length(invalidation_reason) BETWEEN 2 AND 500)
    )
);
CREATE INDEX billing_maintenance_communications_society_idx
  ON public.billing_maintenance_communications (
    society_id, announced_on DESC
  );

ALTER TABLE public.billing_maintenance_communications ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.billing_maintenance_communications
  FROM PUBLIC, anon, authenticated;
CREATE POLICY billing_maintenance_communications_no_direct_access
  ON public.billing_maintenance_communications
  FOR ALL TO authenticated USING (false);

CREATE FUNCTION public.billing_communicate_maintenance_schedule(
  p_society_id uuid, p_version_id uuid, p_channel text,
  p_announced_on date, p_external_reference text,
  p_client_request_id uuid, p_request_id text
) RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  version public.maintenance_scenario_versions;
  existing public.billing_maintenance_communications;
  audience jsonb;
  affected_units integer;
  households integer;
  recipient record;
  result_id uuid;
  today date := private.billing_society_today(p_society_id);
BEGIN
  IF NOT private.module_enabled(p_society_id, 'billing')
    OR NOT private.module_enabled(p_society_id, 'expense')
    OR NOT private.has_role(p_society_id, ARRAY['admin']::text[])
    OR NOT private.society_writable(p_society_id)
  THEN
    RAISE EXCEPTION 'Billing administrator access is required.'
      USING ERRCODE = '42501';
  END IF;
  SELECT * INTO existing
  FROM public.billing_maintenance_communications
  WHERE society_id = p_society_id
    AND confirmed_by = auth.uid()
    AND client_request_id = p_client_request_id;
  IF FOUND THEN
    IF existing.scenario_version_id = p_version_id
      AND existing.channel = p_channel
      AND existing.announced_on IS NOT DISTINCT FROM p_announced_on
      AND existing.external_reference IS NOT DISTINCT FROM
        nullif(btrim(p_external_reference), '')
    THEN RETURN existing.id; END IF;
    RAISE EXCEPTION 'The communication request ID changed payload.'
      USING ERRCODE = '23505';
  END IF;
  IF p_channel NOT IN ('in_app', 'external')
    OR (p_channel = 'external'
      AND (
        p_announced_on IS NULL OR p_announced_on > today
        OR char_length(btrim(p_external_reference)) NOT BETWEEN 2 AND 200
      ))
    OR (p_channel = 'in_app'
      AND (
        p_announced_on IS DISTINCT FROM today
        OR p_external_reference IS NOT NULL
      ))
    OR p_request_id IS NULL
    OR char_length(p_request_id) NOT BETWEEN 1 AND 128
  THEN
    RAISE EXCEPTION 'Enter a complete communication or outside attestation.'
      USING ERRCODE = '22023';
  END IF;
  SELECT * INTO version FROM public.maintenance_scenario_versions
  WHERE society_id = p_society_id AND id = p_version_id
  FOR SHARE;
  IF NOT FOUND OR NOT EXISTS (
    SELECT 1 FROM public.billing_maintenance_schedules schedule
    WHERE schedule.society_id = p_society_id
      AND schedule.scenario_version_id = p_version_id
      AND schedule.status = 'prepared'
  ) THEN
    RAISE EXCEPTION 'Prepare the future rates before communicating.'
      USING ERRCODE = '23505';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.billing_maintenance_schedules schedule
    WHERE schedule.society_id = p_society_id
      AND schedule.scenario_version_id = p_version_id
      AND schedule.status = 'prepared'
      AND EXISTS (
        SELECT 1
        FROM public.units unit
        WHERE unit.society_id = p_society_id AND unit.active
          AND NOT EXISTS (
            SELECT 1 FROM public.maintenance_unit_amounts allocation
            WHERE allocation.scenario_version_id = p_version_id
              AND allocation.charge_type_id = schedule.charge_type_id
              AND allocation.unit_id = unit.id
              AND allocation.month_start = ANY(schedule.covered_months)
          )
      )
  ) THEN
    RAISE EXCEPTION 'The set of flats changed. Save and approve a fresh comparison.'
      USING ERRCODE = '23505';
  END IF;
  SELECT
    coalesce(jsonb_agg(jsonb_build_object(
      'unit_id', affected.unit_id,
      'unit_number', affected.unit_number,
      'membership_id', affected.membership_id,
      'user_id', affected.user_id
    ) ORDER BY affected.unit_number, affected.unit_id,
      affected.membership_id, affected.user_id), '[]'::jsonb),
    count(DISTINCT affected.unit_id)::integer,
    count(DISTINCT affected.user_id)::integer
  INTO audience, affected_units, households
  FROM (
    SELECT DISTINCT unit.id AS unit_id, unit.number AS unit_number,
      membership.id AS membership_id, membership.user_id
    FROM public.billing_maintenance_schedules schedule
    JOIN public.maintenance_unit_amounts allocation
      ON allocation.scenario_version_id = schedule.scenario_version_id
      AND allocation.charge_type_id = schedule.charge_type_id
      AND allocation.month_start = ANY(schedule.covered_months)
    JOIN public.units unit
      ON unit.society_id = allocation.society_id AND unit.id = allocation.unit_id
      AND unit.active
    JOIN public.unit_occupants occupant
      ON occupant.society_id = unit.society_id AND occupant.unit_id = unit.id
      AND occupant.status = 'active'
    JOIN public.memberships membership
      ON membership.society_id = occupant.society_id
      AND membership.id = occupant.membership_id
      AND membership.status = 'active' AND membership.user_id IS NOT NULL
    WHERE schedule.society_id = p_society_id
      AND schedule.scenario_version_id = p_version_id
      AND schedule.status = 'prepared'
  ) affected;
  IF affected_units = 0 OR households = 0
    OR affected_units <> (
      SELECT count(*) FROM public.units
      WHERE society_id = p_society_id AND active
    )
  THEN
    RAISE EXCEPTION 'The communication must cover every affected household.'
      USING ERRCODE = '22023';
  END IF;
  INSERT INTO public.billing_maintenance_communications (
    society_id, scenario_version_id, channel, announced_on,
    external_reference, audience, affected_unit_count, household_count,
    confirmed_by, client_request_id, request_id
  ) VALUES (
    p_society_id, p_version_id, p_channel,
    p_announced_on,
    CASE WHEN p_channel = 'external' THEN btrim(p_external_reference) END,
    audience, affected_units, households, auth.uid(),
    p_client_request_id, p_request_id
  ) RETURNING id INTO result_id;
  IF p_channel = 'in_app' THEN
    FOR recipient IN
      SELECT DISTINCT audience_item.value->>'user_id' AS user_id
      FROM jsonb_array_elements(audience) audience_item(value)
    LOOP
      PERFORM private.create_notification(
        p_society_id,
        recipient.user_id::uuid,
        'maintenance_schedule_announced',
        'Future maintenance rates are available',
        'Open My bills to review your society''s adopted maintenance calculation before billing.',
        'maintenance_scenario_version',
        p_version_id,
        p_request_id
      );
    END LOOP;
  END IF;
  UPDATE public.billing_maintenance_schedules
  SET status = 'active', activated_at = now()
  WHERE society_id = p_society_id
    AND scenario_version_id = p_version_id
    AND status = 'prepared';
  INSERT INTO public.audit_logs (
    society_id, actor_id, actor_role, action, entity_type, entity_id,
    "after", request_id
  ) VALUES (
    p_society_id, auth.uid(), 'admin', 'billing.maintenance.communicate',
    'billing_maintenance_communication', result_id::text,
    jsonb_build_object(
      'channel', p_channel, 'affected_units', affected_units,
      'households', households
    ), p_request_id
  );
  RETURN result_id;
END;
$$;
REVOKE ALL ON FUNCTION public.billing_communicate_maintenance_schedule(
  uuid, uuid, text, date, text, uuid, text
) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.billing_communicate_maintenance_schedule(
  uuid, uuid, text, date, text, uuid, text
) TO authenticated;

CREATE FUNCTION public.billing_maintenance_schedule_review(
  p_society_id uuid
) RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT private.module_enabled(p_society_id, 'billing')
    OR NOT private.module_enabled(p_society_id, 'expense')
    OR NOT (
      private.has_role(p_society_id, ARRAY['admin']::text[])
      OR private.has_role(p_society_id, ARRAY['committee']::text[])
    )
  THEN
    RAISE EXCEPTION 'Expense and Billing read access is required.'
      USING ERRCODE = '42501';
  END IF;
  RETURN coalesce((
    SELECT jsonb_agg(jsonb_build_object(
      'id', schedule.id,
      'scenario_version_id', schedule.scenario_version_id,
      'scenario_name', scenario.name,
      'revision', version.revision,
      'charge_type_id', schedule.charge_type_id,
      'charge_name', charge.name,
      'covered_months', to_jsonb(schedule.covered_months),
      'status', schedule.status,
      'approved_on', approval.decision_on,
      'approval_reference', approval.reference,
      'channel', communication.channel,
      'announced_on', communication.announced_on,
      'communication_reference', communication.external_reference,
      'affected_unit_count', communication.affected_unit_count,
      'budget_stale',
        budget.version IS DISTINCT FROM version.budget_version
    ) ORDER BY schedule.prepared_at DESC, charge.name)
    FROM public.billing_maintenance_schedules schedule
    JOIN public.maintenance_scenario_versions version
      ON version.society_id = schedule.society_id
      AND version.id = schedule.scenario_version_id
    JOIN public.maintenance_scenarios scenario
      ON scenario.society_id = version.society_id
      AND scenario.id = version.scenario_id
    JOIN public.expense_budgets budget
      ON budget.society_id = version.society_id
      AND budget.id = version.budget_id
    JOIN public.billing_charge_types charge
      ON charge.society_id = schedule.society_id
      AND charge.id = schedule.charge_type_id
    JOIN public.maintenance_scenario_approvals approval
      ON approval.scenario_version_id = version.id
    LEFT JOIN public.billing_maintenance_communications communication
      ON communication.scenario_version_id = version.id
      AND communication.invalidated_at IS NULL
    WHERE schedule.society_id = p_society_id
  ), '[]'::jsonb);
END;
$$;
REVOKE ALL ON FUNCTION public.billing_maintenance_schedule_review(uuid)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.billing_maintenance_schedule_review(uuid)
  TO authenticated;
