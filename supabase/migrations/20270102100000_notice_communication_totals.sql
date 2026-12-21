-- P72.7: keep acknowledgement totals aggregate and limited to tracked notices.
ALTER FUNCTION public.communication_dashboard_get(uuid, date)
  SET SCHEMA private;
ALTER FUNCTION private.communication_dashboard_get(uuid, date)
  RENAME TO communication_dashboard_base;
REVOKE ALL ON FUNCTION private.communication_dashboard_base(uuid, date)
  FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION public.communication_dashboard_get(
  p_society_id uuid,
  p_month date
)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  WITH base AS (
    SELECT private.communication_dashboard_base(
      p_society_id, p_month
    ) AS value
  ), latest AS (
    SELECT DISTINCT ON (version.notice_id)
      notice.id AS notice_id,
      version.id AS version_id,
      version.closed_at,
      version.final_recipient_count,
      version.final_acknowledgement_count
    FROM public.notices AS notice
    JOIN public.notice_versions AS version
      ON version.society_id = notice.society_id
      AND version.notice_id = notice.id
    WHERE notice.society_id = p_society_id
      AND notice.published_at >= (
        pg_catalog.date_trunc('month', p_month)::date::timestamp
        AT TIME ZONE 'Asia/Kolkata'
      )
      AND notice.published_at < (
        (pg_catalog.date_trunc('month', p_month)::date + interval '1 month')::timestamp
        AT TIME ZONE 'Asia/Kolkata'
      )
      AND version.acknowledgement_requested
    ORDER BY version.notice_id, version.sequence DESC
  ), tracked AS (
    SELECT
      count(*)::integer AS notices,
      COALESCE(sum(
        CASE
          WHEN latest.closed_at IS NULL THEN (
            SELECT count(*)::integer
            FROM public.notice_recipients AS recipient
            WHERE recipient.society_id = p_society_id
              AND recipient.version_id = latest.version_id
          )
          ELSE latest.final_recipient_count
        END
      ), 0)::integer AS recipients,
      COALESCE(sum(
        CASE
          WHEN latest.closed_at IS NULL THEN (
            SELECT count(*)::integer
            FROM public.notice_recipients AS recipient
            WHERE recipient.society_id = p_society_id
              AND recipient.version_id = latest.version_id
              AND recipient.acknowledged_at IS NOT NULL
          )
          ELSE latest.final_acknowledgement_count
        END
      ), 0)::integer AS acknowledged,
      COALESCE(sum(
        CASE
          WHEN latest.closed_at IS NOT NULL THEN 0
          ELSE (
            SELECT count(*)::integer
            FROM public.notice_recipients AS recipient
            WHERE recipient.society_id = p_society_id
              AND recipient.version_id = latest.version_id
              AND recipient.acknowledged_at IS NULL
          )
        END
      ), 0)::integer AS outstanding
    FROM latest
  )
  SELECT base.value || CASE
    WHEN base.value->'notices' IS NULL THEN '{}'::jsonb
    ELSE pg_catalog.jsonb_build_object(
      'notices',
      (base.value->'notices') || pg_catalog.jsonb_build_object(
        'tracked', tracked.notices,
        'ack_recipients', tracked.recipients,
        'acknowledged', tracked.acknowledged,
        'ack_outstanding', tracked.outstanding
      )
    )
  END
  FROM base
  CROSS JOIN tracked
$$;

REVOKE ALL ON FUNCTION public.communication_dashboard_get(uuid, date)
  FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.communication_dashboard_get(uuid, date)
  TO authenticated;
