-- Add bounded gate comparisons, audit reports and personal admin summaries.

CREATE TABLE public.gate_report_preferences (
  society_id uuid NOT NULL REFERENCES public.societies (id) ON DELETE RESTRICT,
  membership_id uuid NOT NULL,
  weekly_summary boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  PRIMARY KEY (society_id, membership_id),
  CONSTRAINT gate_report_membership_fkey
    FOREIGN KEY (society_id, membership_id)
    REFERENCES public.memberships (society_id, id) ON DELETE RESTRICT
);
CREATE INDEX gate_report_preference_membership_idx
  ON public.gate_report_preferences (membership_id);

CREATE TABLE public.gate_report_audits (
  id uuid PRIMARY KEY DEFAULT extensions.gen_random_uuid(),
  society_id uuid NOT NULL REFERENCES public.societies (id) ON DELETE RESTRICT,
  actor_id uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  purpose text NOT NULL CHECK (char_length(btrim(purpose)) BETWEEN 3 AND 500),
  starts_on date NOT NULL,
  ends_on date NOT NULL,
  source_kind text CHECK (source_kind IN ('visitor', 'delivery', 'staff', 'helper')),
  row_count integer NOT NULL CHECK (row_count >= 0),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  request_id text NOT NULL CHECK (char_length(request_id) BETWEEN 1 AND 128),
  CHECK (starts_on <= ends_on AND ends_on - starts_on <= 30),
  UNIQUE (society_id, id)
);
CREATE INDEX gate_report_audit_society_idx
  ON public.gate_report_audits (society_id, created_at DESC, id);
CREATE INDEX gate_report_audit_actor_idx
  ON public.gate_report_audits (actor_id);

ALTER TABLE public.gate_report_preferences ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.gate_report_audits ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.gate_report_preferences, public.gate_report_audits
  FROM PUBLIC, anon, authenticated, service_role;
CREATE POLICY gate_report_preferences_private
  ON public.gate_report_preferences FOR ALL TO authenticated
  USING (false) WITH CHECK (false);
CREATE POLICY gate_report_audits_private
  ON public.gate_report_audits FOR ALL TO authenticated
  USING (false) WITH CHECK (false);
CREATE TRIGGER gate_report_audit_no_change
  BEFORE UPDATE OR DELETE ON public.gate_report_audits
  FOR EACH ROW EXECUTE FUNCTION private.reject_append_only_mutation();

CREATE FUNCTION public.gate_activity_summary(
  p_society_id uuid,
  p_unit_id uuid,
  p_days integer,
  p_source_kind text
) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  is_admin boolean := private.has_role(p_society_id, ARRAY['admin']::text[]);
  can_read boolean := false;
  own_from date;
  current_from timestamptz;
  current_to timestamptz := clock_timestamp();
  result jsonb;
BEGIN
  IF p_days NOT IN (7, 30, 90)
    OR p_source_kind IS NOT NULL
      AND p_source_kind NOT IN ('visitor', 'delivery', 'staff', 'helper')
  THEN
    RAISE EXCEPTION 'Choose a supported gate comparison.' USING ERRCODE = '22023';
  END IF;
  IF p_unit_id IS NOT NULL THEN
    SELECT
      COALESCE((eligibility ->> 'canRead')::boolean, false),
      (eligibility ->> 'eligibleFrom')::date
    INTO can_read, own_from
    FROM public.household_flat_eligibility_get(
      p_society_id, p_unit_id
    ) AS eligibility;
  END IF;
  IF NOT is_admin AND (p_unit_id IS NULL OR NOT can_read) THEN
    RAISE EXCEPTION 'Gate summary access is not available.'
      USING ERRCODE = '42501';
  END IF;
  current_from := current_to - make_interval(days => p_days);
  WITH periods AS (
    SELECT 'current' AS period, current_from AS starts_at, current_to AS ends_at
    UNION ALL
    SELECT 'previous', current_from - make_interval(days => p_days), current_from
  ), totals AS (
    SELECT
      period.period,
      count(*) AS events,
      count(*) FILTER (WHERE event.fact_kind = 'request') AS requests,
      count(*) FILTER (WHERE event.fact_kind = 'entered') AS entries,
      count(*) FILTER (
        WHERE event.outcome IN ('denied', 'refused', 'left_at_gate')
      ) AS refusals,
      count(*) FILTER (
        WHERE event.fact_kind = 'request' AND NOT EXISTS (
          SELECT 1
          FROM public.gate_activity_events AS decision
          WHERE decision.society_id = event.society_id
            AND decision.source_kind = event.source_kind
            AND decision.source_id = event.source_id
            AND decision.fact_kind = 'decision'
        )
      ) AS unanswered,
      avg(
        EXTRACT(EPOCH FROM (decision.occurred_at - event.occurred_at)) / 60
      ) FILTER (WHERE event.fact_kind = 'request') AS mean_decision_minutes
    FROM periods AS period
    LEFT JOIN public.gate_activity_events AS event
      ON event.society_id = p_society_id
      AND event.occurred_at >= period.starts_at
      AND event.occurred_at < period.ends_at
      AND (p_unit_id IS NULL OR event.unit_id = p_unit_id)
      AND (is_admin OR event.occurred_at::date >= own_from)
      AND (p_source_kind IS NULL OR event.source_kind = p_source_kind)
      AND (
        event.source_kind <> 'staff' OR NOT EXISTS (
          SELECT 1
          FROM public.staff_visit_audiences AS helper
          WHERE helper.society_id = event.society_id
            AND helper.attendance_id = event.source_id
        )
      )
    LEFT JOIN public.gate_activity_events AS decision
      ON decision.society_id = event.society_id
      AND decision.source_kind = event.source_kind
      AND decision.source_id = event.source_id
      AND decision.fact_kind = 'decision'
    GROUP BY period.period
  )
  SELECT jsonb_build_object(
    'days', p_days,
    'current', jsonb_build_object(
      'events', current_total.events,
      'requests', current_total.requests,
      'entries', current_total.entries,
      'refusals', current_total.refusals,
      'unanswered', current_total.unanswered,
      'meanDecisionMinutes', round(current_total.mean_decision_minutes::numeric, 1)
    ),
    'previous', jsonb_build_object(
      'events', previous_total.events,
      'requests', previous_total.requests,
      'entries', previous_total.entries,
      'refusals', previous_total.refusals,
      'unanswered', previous_total.unanswered,
      'meanDecisionMinutes', round(previous_total.mean_decision_minutes::numeric, 1)
    )
  )
  INTO result
  FROM totals AS current_total
  CROSS JOIN totals AS previous_total
  WHERE current_total.period = 'current' AND previous_total.period = 'previous';
  RETURN COALESCE(result, '{}'::jsonb);
END;
$$;
REVOKE ALL ON FUNCTION public.gate_activity_summary(uuid, uuid, integer, text)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.gate_activity_summary(uuid, uuid, integer, text)
  TO authenticated;

CREATE FUNCTION public.gate_activity_report_rows(
  p_society_id uuid,
  p_purpose text,
  p_from date,
  p_to date,
  p_source_kind text,
  p_request_id text
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  audit_id uuid;
  rows jsonb;
  row_count integer;
BEGIN
  PERFORM private.require_active_society_admin(p_society_id);
  IF char_length(btrim(COALESCE(p_purpose, ''))) < 3
    OR p_from IS NULL OR p_to IS NULL OR p_from > p_to
    OR p_to - p_from > 30
    OR p_source_kind IS NOT NULL
      AND p_source_kind NOT IN ('visitor', 'delivery', 'staff', 'helper')
  THEN
    RAISE EXCEPTION 'Choose a purpose and at most 31 local dates.'
      USING ERRCODE = '22023';
  END IF;
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'occurredAt', event.occurred_at,
    'unitNumber', unit.number,
    'sourceKind', event.source_kind,
    'factKind', event.fact_kind,
    'outcome', event.outcome,
    'decisionMaker', decision_maker.full_name,
    'guard', guard.name
  ) ORDER BY event.occurred_at, event.id), '[]'::jsonb)
  INTO rows
  FROM public.gate_activity_events AS event
  JOIN public.units AS unit
    ON unit.society_id = event.society_id AND unit.id = event.unit_id
  LEFT JOIN public.profiles AS decision_maker
    ON decision_maker.id = event.decision_maker_id
  LEFT JOIN public.guard_roster AS guard
    ON guard.society_id = event.society_id AND guard.id = event.guard_id
  WHERE event.society_id = p_society_id
    AND event.occurred_at::date BETWEEN p_from AND p_to
    AND (p_source_kind IS NULL OR event.source_kind = p_source_kind)
    AND (
      event.source_kind <> 'staff' OR NOT EXISTS (
        SELECT 1
        FROM public.staff_visit_audiences AS helper
        WHERE helper.society_id = event.society_id
          AND helper.attendance_id = event.source_id
      )
    );
  row_count := jsonb_array_length(rows);
  IF row_count > 10000 THEN
    RAISE EXCEPTION 'The report is too large. Narrow the authorised range.'
      USING ERRCODE = '22023';
  END IF;
  INSERT INTO public.gate_report_audits (
    society_id, actor_id, purpose, starts_on, ends_on, source_kind,
    row_count, request_id
  ) VALUES (
    p_society_id, auth.uid(), btrim(p_purpose), p_from, p_to,
    p_source_kind, row_count, p_request_id
  ) RETURNING id INTO audit_id;
  RETURN jsonb_build_object('auditId', audit_id, 'rows', rows);
END;
$$;
REVOKE ALL ON FUNCTION public.gate_activity_report_rows(
  uuid, text, date, date, text, text
) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.gate_activity_report_rows(
  uuid, text, date, date, text, text
) TO authenticated;

CREATE FUNCTION public.gate_report_preference_save(
  p_society_id uuid,
  p_enabled boolean,
  p_expected_version integer,
  p_request_id text
) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  membership public.memberships;
  result_version integer;
BEGIN
  PERFORM private.require_active_society_admin(p_society_id);
  SELECT * INTO membership
  FROM public.memberships
  WHERE society_id = p_society_id
    AND user_id = auth.uid()
    AND status = 'active';
  INSERT INTO public.gate_report_preferences (
    society_id, membership_id, weekly_summary, version
  ) VALUES (
    p_society_id, membership.id, p_enabled, 1
  )
  ON CONFLICT (society_id, membership_id) DO UPDATE SET
    weekly_summary = EXCLUDED.weekly_summary,
    updated_at = clock_timestamp(),
    version = gate_report_preferences.version + 1
  WHERE gate_report_preferences.version = p_expected_version
  RETURNING version INTO result_version;
  IF result_version IS NULL THEN
    RAISE EXCEPTION 'Weekly summary preference changed. Refresh.'
      USING ERRCODE = '40001';
  END IF;
  RETURN result_version;
END;
$$;
REVOKE ALL ON FUNCTION public.gate_report_preference_save(
  uuid, boolean, integer, text
) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.gate_report_preference_save(
  uuid, boolean, integer, text
) TO authenticated;

CREATE FUNCTION public.gate_report_preference_get(
  p_society_id uuid
) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  preference public.gate_report_preferences;
BEGIN
  PERFORM private.require_active_society_admin(p_society_id);
  SELECT preference.* INTO preference
  FROM public.gate_report_preferences AS preference
  JOIN public.memberships AS membership
    ON membership.society_id = preference.society_id
    AND membership.id = preference.membership_id
  WHERE preference.society_id = p_society_id
    AND membership.user_id = auth.uid()
    AND membership.status = 'active';
  RETURN jsonb_build_object(
    'enabled', COALESCE(preference.weekly_summary, false),
    'version', COALESCE(preference.version, 0)
  );
END;
$$;
REVOKE ALL ON FUNCTION public.gate_report_preference_get(uuid)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.gate_report_preference_get(uuid)
  TO authenticated;

CREATE FUNCTION public.gate_weekly_summary_run(
  p_society_id uuid,
  p_period_key date,
  p_request_id text
) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  sent integer := 0;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role'
    OR extract(isodow FROM p_period_key) <> 1
  THEN
    RETURN 0;
  END IF;
  SELECT count(*) INTO sent
  FROM public.gate_report_preferences AS preference
  JOIN public.memberships AS membership
    ON membership.society_id = preference.society_id
    AND membership.id = preference.membership_id
  WHERE preference.society_id = p_society_id
    AND preference.weekly_summary
    AND membership.status = 'active'
    AND 'admin' = ANY(membership.roles);
  PERFORM private.create_notification(
    p_society_id, membership.user_id, 'gate_weekly_summary',
    'Previous week gate activity is ready',
    'Open the private Admin Gate Activity comparison. No attachment is included.',
    'gate_activity_weekly', NULL, p_request_id
  )
  FROM public.gate_report_preferences AS preference
  JOIN public.memberships AS membership
    ON membership.society_id = preference.society_id
    AND membership.id = preference.membership_id
  WHERE preference.society_id = p_society_id
    AND preference.weekly_summary
    AND membership.status = 'active'
    AND 'admin' = ANY(membership.roles);
  RETURN sent;
END;
$$;
REVOKE ALL ON FUNCTION public.gate_weekly_summary_run(uuid, date, text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.gate_weekly_summary_run(uuid, date, text)
  TO service_role;
