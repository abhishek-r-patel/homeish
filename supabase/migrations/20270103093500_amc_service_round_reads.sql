-- P73.9: scoped fixed-round projections for recording and reviewing stop work.
CREATE FUNCTION public.amc_service_rounds_get(
  p_society_id uuid,
  p_contract_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  PERFORM private.amc_authorize(p_society_id, false);
  RETURN COALESCE((
    SELECT pg_catalog.jsonb_agg(
      pg_catalog.jsonb_build_object(
        'id', round.id,
        'plan_id', round.plan_id,
        'contract_id', round.contract_id,
        'due_date', round.due_date,
        'round_number', round.round_number,
        'caller_membership_id', (
          SELECT membership.id
          FROM public.memberships AS membership
          WHERE membership.society_id = p_society_id
            AND membership.user_id = auth.uid()
            AND membership.status = 'active'
            AND membership.roles @> ARRAY['admin']::text[]
          ORDER BY membership.id
          LIMIT 1
        ),
        'stops', (
          SELECT COALESCE(pg_catalog.jsonb_agg(
            pg_catalog.jsonb_build_object(
              'id', stop.id,
              'asset_id', stop.asset_id,
              'scope_label', stop.scope_label,
              'attempts', (
                SELECT COALESCE(pg_catalog.jsonb_agg(
                  pg_catalog.jsonb_build_object(
                    'id', attempt.id,
                    'visit_id', attempt.visit_id,
                    'attempt_number', attempt.attempt_number,
                    'work_state', attempt.work_state,
                    'detail', attempt.detail,
                    'visit_date', visit.visit_date,
                    'summary', visit.summary,
                    'technician', visit.technician,
                    'decision', (
                      SELECT event.event_kind
                      FROM public.amc_service_attempt_events AS event
                      WHERE event.society_id = attempt.society_id
                        AND event.attempt_id = attempt.id
                        AND event.event_kind IN (
                          'accepted', 'disputed', 'invalidated'
                        )
                      ORDER BY event.created_at DESC, event.id DESC
                      LIMIT 1
                    ),
                    'responsible_membership_id', (
                      SELECT event.responsible_membership_id
                      FROM public.amc_service_attempt_events AS event
                      WHERE event.society_id = attempt.society_id
                        AND event.attempt_id = attempt.id
                        AND event.event_kind IN (
                          'disputed', 'followup_assigned'
                        )
                      ORDER BY event.created_at DESC, event.id DESC
                      LIMIT 1
                    ),
                    'follow_up_on', (
                      SELECT event.follow_up_on
                      FROM public.amc_service_attempt_events AS event
                      WHERE event.society_id = attempt.society_id
                        AND event.attempt_id = attempt.id
                        AND event.event_kind IN (
                          'disputed', 'followup_assigned'
                        )
                      ORDER BY event.created_at DESC, event.id DESC
                      LIMIT 1
                    )
                  )
                  ORDER BY attempt.attempt_number DESC, attempt.id DESC
                ), '[]'::jsonb)
                FROM public.amc_service_attempts AS attempt
                JOIN public.amc_visits AS visit
                  ON visit.society_id = attempt.society_id
                  AND visit.id = attempt.visit_id
                WHERE attempt.society_id = p_society_id
                  AND attempt.stop_id = stop.id
              )
            )
            ORDER BY stop.asset_id NULLS FIRST, stop.scope_label, stop.id
          ), '[]'::jsonb)
          FROM public.amc_service_stops AS stop
          WHERE stop.society_id = round.society_id
            AND stop.round_id = round.id
        )
      )
      ORDER BY round.due_date, round.round_number, round.id
    )
    FROM public.amc_service_rounds AS round
    JOIN public.amc_service_plans AS plan
      ON plan.society_id = round.society_id
      AND plan.id = round.plan_id
    WHERE round.society_id = p_society_id
      AND round.superseded_at IS NULL
      AND (p_contract_id IS NULL OR round.contract_id = p_contract_id)
      AND plan.revision = (
        SELECT max(current.revision)
        FROM public.amc_service_plans AS current
        WHERE current.society_id = plan.society_id
          AND current.contract_id = plan.contract_id
      )
  ), '[]'::jsonb);
END;
$$;

REVOKE ALL ON FUNCTION public.amc_service_rounds_get(uuid, uuid)
  FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.amc_service_rounds_get(uuid, uuid)
  TO authenticated;
