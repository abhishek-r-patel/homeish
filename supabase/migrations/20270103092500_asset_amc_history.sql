-- P73.8: asset-specific fixed-plan evidence, incident downtime and distinct cost totals.
CREATE FUNCTION public.asset_incidents_get(
  p_society_id uuid,
  p_asset_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  asset_row public.assets;
BEGIN
  PERFORM private.asset_authorize(
    p_society_id, ARRAY['admin', 'committee']::text[], false
  );
  SELECT * INTO asset_row
  FROM public.assets
  WHERE society_id = p_society_id AND id = p_asset_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Asset not found.' USING ERRCODE = 'P0002';
  END IF;
  RETURN (
    WITH incident_rows AS (
      SELECT incident.*
      FROM public.asset_incidents AS incident
      WHERE incident.society_id = p_society_id
        AND incident.asset_id = p_asset_id
      ORDER BY incident.started_at DESC, incident.id DESC
      LIMIT 200
    ), intervals AS (
      SELECT range_agg(
        tstzrange(
          incident.started_at,
          COALESCE(incident.restored_at, clock_timestamp()),
          '[]'
        )
      ) AS merged
      FROM incident_rows AS incident
    ), costs AS (
      SELECT COALESCE(sum(entry.cost_paise), 0)::bigint AS total
      FROM (
        SELECT DISTINCT entry.id, entry.cost_paise
        FROM public.asset_incidents AS incident
        JOIN public.asset_maintenance_entries AS entry
          ON entry.society_id = incident.society_id
          AND entry.asset_id = incident.asset_id
          AND entry.id = incident.maintenance_entry_id
        WHERE incident.society_id = p_society_id
          AND incident.asset_id = p_asset_id
          AND entry.removed_at IS NULL
          AND entry.cost_paise IS NOT NULL
      ) AS entry
    ), fixed_attempts AS (
      SELECT DISTINCT ON (attempt.id)
        attempt.id,
        attempt.visit_id,
        attempt.stop_id,
        attempt.work_state,
        attempt.recorded_at,
        visit.visit_date,
        visit.summary,
        visit.technician,
        (
          SELECT event.event_kind
          FROM public.amc_service_attempt_events AS event
          WHERE event.society_id = attempt.society_id
            AND event.attempt_id = attempt.id
            AND event.event_kind IN ('accepted', 'disputed', 'invalidated')
          ORDER BY event.created_at DESC, event.id DESC
          LIMIT 1
        ) AS decision
      FROM public.amc_service_attempts AS attempt
      JOIN public.amc_service_stops AS stop
        ON stop.society_id = attempt.society_id
        AND stop.id = attempt.stop_id
      JOIN public.amc_visits AS visit
        ON visit.society_id = attempt.society_id
        AND visit.id = attempt.visit_id
      WHERE attempt.society_id = p_society_id
        AND stop.asset_id = p_asset_id
      ORDER BY attempt.id, attempt.attempt_number DESC, attempt.recorded_at DESC
    ), fixed_visit_ids AS (
      SELECT array_agg(DISTINCT attempt.visit_id) AS ids
      FROM public.amc_service_attempts AS attempt
      WHERE attempt.society_id = p_society_id
    )
    SELECT pg_catalog.jsonb_build_object(
      'incidents', COALESCE((
        SELECT pg_catalog.jsonb_agg(
          pg_catalog.jsonb_build_object(
            'id', incident.id,
            'defect', incident.defect,
            'started_at', incident.started_at,
            'restored_at', incident.restored_at,
            'revisit_of_id', incident.revisit_of_id,
            'visit_kind', incident.visit_kind,
            'maintenance_entry_id', incident.maintenance_entry_id,
            'replacement_estimate_paise', incident.replacement_estimate_paise,
            'replacement_estimate_on', incident.replacement_estimate_on,
            'downtime_seconds', extract(epoch FROM (
              COALESCE(incident.restored_at, clock_timestamp())
              - incident.started_at
            ))::bigint
          )
          ORDER BY incident.started_at DESC, incident.id DESC
        )
        FROM incident_rows AS incident
      ), '[]'::jsonb),
      'downtime_seconds', COALESCE((
        SELECT sum(
          extract(epoch FROM (upper(interval_range) - lower(interval_range)))
        )::bigint
        FROM unnest((SELECT merged FROM intervals)) AS interval_range
      ), 0),
      'linked_cost_paise', (SELECT total FROM costs),
      'fixed_attempts', COALESCE((
        SELECT pg_catalog.jsonb_agg(
          pg_catalog.jsonb_build_object(
            'id', attempt.id,
            'visit_id', attempt.visit_id,
            'stop_id', attempt.stop_id,
            'visit_date', attempt.visit_date,
            'summary', attempt.summary,
            'technician', attempt.technician,
            'work_state', attempt.work_state,
            'decision', attempt.decision,
            'recorded_at', attempt.recorded_at
          )
          ORDER BY attempt.visit_date DESC, attempt.recorded_at DESC, attempt.id DESC
        )
        FROM fixed_attempts AS attempt
        WHERE NOT EXISTS (
          SELECT 1
          FROM public.amc_service_attempts AS later
          WHERE later.society_id = p_society_id
            AND later.stop_id = attempt.stop_id
            AND (
              later.attempt_number > (
                SELECT source.attempt_number
                FROM public.amc_service_attempts AS source
                WHERE source.id = attempt.id
              )
            )
        )
      ), '[]'::jsonb),
      'fixed_visit_ids', COALESCE((SELECT ids FROM fixed_visit_ids), ARRAY[]::uuid[])
    )
  );
END;
$$;

REVOKE ALL ON FUNCTION public.asset_incidents_get(uuid, uuid)
  FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.asset_incidents_get(uuid, uuid)
  TO authenticated;
