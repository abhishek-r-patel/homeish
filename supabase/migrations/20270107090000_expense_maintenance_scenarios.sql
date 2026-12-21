-- P77A versioned maintenance comparisons from approved budgets (D-116).
CREATE TABLE public.maintenance_scenarios (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  society_id uuid NOT NULL REFERENCES public.societies (id) ON DELETE RESTRICT,
  budget_id uuid NOT NULL,
  financial_year integer NOT NULL,
  name text NOT NULL,
  current_revision integer NOT NULL DEFAULT 0,
  created_by uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT maintenance_scenarios_society_id_id_key UNIQUE (society_id, id),
  CONSTRAINT maintenance_scenarios_budget_fkey
    FOREIGN KEY (society_id, budget_id)
    REFERENCES public.expense_budgets (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT maintenance_scenarios_name_check
    CHECK (name = btrim(name) AND char_length(name) BETWEEN 2 AND 120),
  CONSTRAINT maintenance_scenarios_year_check
    CHECK (financial_year BETWEEN 2000 AND 2100),
  CONSTRAINT maintenance_scenarios_revision_check
    CHECK (current_revision >= 0),
  CONSTRAINT maintenance_scenarios_society_year_name_key
    UNIQUE (society_id, financial_year, name)
);
CREATE INDEX maintenance_scenarios_society_budget_idx
  ON public.maintenance_scenarios (society_id, budget_id);

CREATE TABLE public.maintenance_scenario_versions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  society_id uuid NOT NULL,
  scenario_id uuid NOT NULL,
  budget_id uuid NOT NULL,
  financial_year integer NOT NULL,
  revision integer NOT NULL,
  budget_version integer NOT NULL,
  input_hash char(32) NOT NULL,
  inputs jsonb NOT NULL,
  recovery_paise bigint NOT NULL,
  reserve_paise bigint NOT NULL,
  offset_paise bigint NOT NULL,
  surplus_paise bigint NOT NULL,
  already_provided_paise bigint NOT NULL,
  target_paise bigint NOT NULL,
  allocated_paise bigint NOT NULL DEFAULT 0,
  exemption_funding_paise bigint NOT NULL DEFAULT 0,
  rounding_difference_paise bigint NOT NULL DEFAULT 0,
  client_request_id uuid NOT NULL,
  request_id text NOT NULL,
  created_by uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT maintenance_scenario_versions_scenario_fkey
    FOREIGN KEY (society_id, scenario_id)
    REFERENCES public.maintenance_scenarios (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT maintenance_scenario_versions_budget_fkey
    FOREIGN KEY (society_id, budget_id)
    REFERENCES public.expense_budgets (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT maintenance_scenario_versions_society_id_id_key
    UNIQUE (society_id, id),
  CONSTRAINT maintenance_scenario_versions_revision_key
    UNIQUE (scenario_id, revision),
  CONSTRAINT maintenance_scenario_versions_request_key
    UNIQUE (society_id, created_by, client_request_id),
  CONSTRAINT maintenance_scenario_versions_revision_check
    CHECK (revision > 0 AND budget_version > 0),
  CONSTRAINT maintenance_scenario_versions_money_check
    CHECK (
      recovery_paise BETWEEN 0 AND 9007199254740991
      AND reserve_paise BETWEEN 0 AND 9007199254740991
      AND offset_paise BETWEEN 0 AND 9007199254740991
      AND surplus_paise BETWEEN 0 AND 9007199254740991
      AND already_provided_paise BETWEEN 0 AND 9007199254740991
      AND target_paise BETWEEN 1 AND 9007199254740991
      AND allocated_paise BETWEEN 0 AND 9007199254740991
      AND exemption_funding_paise BETWEEN 0 AND 9007199254740991
      AND rounding_difference_paise BETWEEN 0 AND 9007199254740991
    ),
  CONSTRAINT maintenance_scenario_versions_request_id_check
    CHECK (
      request_id = btrim(request_id)
      AND char_length(request_id) BETWEEN 1 AND 128
    )
);
CREATE INDEX maintenance_scenario_versions_budget_idx
  ON public.maintenance_scenario_versions (society_id, budget_id, financial_year);
CREATE INDEX maintenance_scenario_versions_scenario_idx
  ON public.maintenance_scenario_versions (society_id, scenario_id, revision DESC);

CREATE TRIGGER maintenance_scenarios_set_updated_at
  BEFORE UPDATE ON public.maintenance_scenarios
  FOR EACH ROW EXECUTE FUNCTION private.set_updated_at();

CREATE FUNCTION private.maintenance_scenario_append_only()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  RAISE EXCEPTION 'Maintenance comparison versions are append-only.'
    USING ERRCODE = '55000';
END;
$$;
REVOKE ALL ON FUNCTION private.maintenance_scenario_append_only()
  FROM PUBLIC, anon, authenticated;

CREATE TRIGGER maintenance_scenario_versions_append_only
  BEFORE UPDATE OR DELETE ON public.maintenance_scenario_versions
  FOR EACH ROW EXECUTE FUNCTION private.maintenance_scenario_append_only();

ALTER TABLE public.maintenance_scenarios ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.maintenance_scenario_versions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.maintenance_scenarios,
  public.maintenance_scenario_versions
  FROM PUBLIC, anon, authenticated;
CREATE POLICY maintenance_scenarios_no_direct_access
  ON public.maintenance_scenarios FOR ALL TO authenticated USING (false);
CREATE POLICY maintenance_scenario_versions_no_direct_access
  ON public.maintenance_scenario_versions FOR ALL TO authenticated USING (false);
