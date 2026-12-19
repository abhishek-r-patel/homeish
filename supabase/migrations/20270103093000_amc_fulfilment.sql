-- P73.6: derive fixed-plan fulfilment and lateness from effective stop decisions.
CREATE FUNCTION private.amc_service_stop_accepted(p_stop_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  WITH latest_attempt AS (
    SELECT attempt.*
    FROM public.amc_service_attempts AS attempt
    WHERE attempt.stop_id = p_stop_id
    ORDER BY attempt.attempt_number DESC, attempt.recorded_at DESC, attempt.id DESC
    LIMIT 1
  ), latest_decision AS (
    SELECT event.event_kind
    FROM public.amc_service_attempt_events AS event
    JOIN latest_attempt AS attempt
      ON attempt.society_id = event.society_id
      AND attempt.id = event.attempt_id
    WHERE event.event_kind IN ('accepted', 'disputed', 'invalidated')
    ORDER BY event.created_at DESC, event.id DESC
    LIMIT 1
  )
  SELECT COALESCE(
    (SELECT event_kind = 'accepted' FROM latest_decision),
    false
  )
$$;

REVOKE ALL ON FUNCTION private.amc_service_stop_accepted(uuid)
  FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION private.amc_round_fulfilment(p_round public.amc_service_rounds)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  WITH stops AS (
    SELECT
      stop.id,
      private.amc_service_stop_accepted(stop.id) AS accepted
    FROM public.amc_service_stops AS stop
    WHERE stop.society_id = p_round.society_id
      AND stop.round_id = p_round.id
  ), latest_acceptance AS (
    SELECT max(event.created_at) AS accepted_at
    FROM public.amc_service_attempt_events AS event
    WHERE event.society_id = p_round.society_id
      AND event.event_kind = 'accepted'
      AND event.stop_id IN (SELECT id FROM stops WHERE accepted)
  )
  SELECT pg_catalog.jsonb_build_object(
    'required', (SELECT count(*)::integer FROM stops),
    'accepted', (SELECT count(*)::integer FROM stops WHERE accepted),
    'fulfilled', (
      (SELECT count(*) FROM stops) > 0
      AND NOT EXISTS (SELECT 1 FROM stops WHERE NOT accepted)
    ),
    'late', (
      (SELECT count(*) FROM stops) > 0
      AND NOT EXISTS (SELECT 1 FROM stops WHERE NOT accepted)
      AND (latest_acceptance.accepted_at AT TIME ZONE 'Asia/Kolkata')::date > p_round.due_date
    ),
    'attempted', (
      SELECT count(*)::integer
      FROM public.amc_service_attempts AS attempt
      WHERE attempt.society_id = p_round.society_id
        AND attempt.round_id = p_round.id
    ),
    'accepted_at', latest_acceptance.accepted_at
  )
  FROM latest_acceptance
$$;

REVOKE ALL ON FUNCTION private.amc_round_fulfilment(public.amc_service_rounds)
  FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION private.amc_contract_schedule(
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
  ), fixed_rounds AS (
    SELECT
      round.due_date,
      private.amc_round_fulfilment(round) AS fulfilment
    FROM public.amc_service_rounds AS round
    JOIN latest_plan AS plan
      ON plan.id = round.plan_id
    WHERE round.society_id = p_contract.society_id
      AND round.superseded_at IS NULL
  ), fixed_next AS (
    SELECT min(due_date) AS due_date
    FROM fixed_rounds
    WHERE NOT (fulfilment->>'fulfilled')::boolean
  ), round_summary AS (
    SELECT
      count(*) FILTER (
        WHERE due_date <= private.housekeeping_local_date(p_contract.society_id)
      )::integer AS due_rounds,
      count(*) FILTER (
        WHERE due_date <= private.housekeeping_local_date(p_contract.society_id)
          AND (fulfilment->>'fulfilled')::boolean
      )::integer AS accepted_rounds,
      count(*) FILTER (
        WHERE (fulfilment->>'fulfilled')::boolean
          AND (fulfilment->>'late')::boolean
      )::integer AS late_rounds,
      count(*) FILTER (
        WHERE due_date <= private.housekeeping_local_date(p_contract.society_id)
          AND NOT (fulfilment->>'fulfilled')::boolean
      )::integer AS missed_rounds,
      count(*) FILTER (
        WHERE NOT (fulfilment->>'fulfilled')::boolean
          AND (fulfilment->>'attempted')::integer > 0
      )::integer AS unresolved_rounds
    FROM fixed_rounds
  )
  SELECT pg_catalog.jsonb_build_object(
    'schedule_mode', CASE WHEN latest_plan.id IS NULL
      THEN 'estimated' ELSE 'fixed' END,
    'plan_id', latest_plan.id,
    'plan_revision', latest_plan.revision,
    'frequency', COALESCE(
      latest_plan.services_per_year, p_contract.services_per_year
    ),
    'last_visit_date', last_visit.visit_date,
    'next_service_date', CASE
      WHEN latest_plan.id IS NOT NULL THEN fixed_next.due_date
      WHEN last_visit.visit_date IS NOT NULL
        AND p_contract.services_per_year IS NOT NULL
        THEN last_visit.visit_date
          + pg_catalog.round(365.0 / p_contract.services_per_year)::integer
      ELSE NULL
    END,
    'notice_days', latest_plan.notice_days,
    'notice_deadline', CASE
      WHEN latest_plan.id IS NULL THEN NULL
      ELSE p_contract.end_date - latest_plan.notice_days
    END,
    'due_rounds', COALESCE(round_summary.due_rounds, 0),
    'accepted_rounds', COALESCE(round_summary.accepted_rounds, 0),
    'late_rounds', COALESCE(round_summary.late_rounds, 0),
    'missed_rounds', COALESCE(round_summary.missed_rounds, 0),
    'unresolved_rounds', COALESCE(round_summary.unresolved_rounds, 0),
    'fulfilment_percent', CASE
      WHEN COALESCE(round_summary.due_rounds, 0) = 0 THEN NULL
      ELSE pg_catalog.round(
        100.0 * round_summary.accepted_rounds / round_summary.due_rounds,
        1
      )
    END
  )
  FROM latest_plan
  FULL JOIN last_visit ON true
  CROSS JOIN fixed_next
  CROSS JOIN round_summary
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
          SELECT successor.id
          FROM public.amc_contracts AS successor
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
          (schedule.value->>'next_service_date')::date < local_today,
          false
        ),
        'due_rounds', (schedule.value->>'due_rounds')::integer,
        'accepted_rounds', (schedule.value->>'accepted_rounds')::integer,
        'late_rounds', (schedule.value->>'late_rounds')::integer,
        'missed_rounds', (schedule.value->>'missed_rounds')::integer,
        'unresolved_rounds', (schedule.value->>'unresolved_rounds')::integer,
        'fulfilment_percent', (schedule.value->>'fulfilment_percent')::numeric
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
