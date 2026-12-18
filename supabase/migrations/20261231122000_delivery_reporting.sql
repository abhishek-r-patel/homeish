-- Report only versioned custody facts, never legacy collector identity.
CREATE OR REPLACE FUNCTION public.delivery_custody_summary(
  p_society_id uuid,
  p_from date,
  p_to date
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  cutoff timestamptz;
  from_at timestamptz;
  to_at timestamptz;
BEGIN
  IF NOT private.has_role(
    p_society_id, ARRAY['admin', 'committee']::text[]
  ) OR NOT private.module_enabled(p_society_id, 'delivery')
    OR p_from IS NULL OR p_to IS NULL OR p_to < p_from
    OR p_to - p_from > 366 THEN
    RAISE EXCEPTION 'Custody summary access is invalid.' USING ERRCODE = '42501';
  END IF;
  SELECT cutover_at INTO cutoff FROM public.delivery_custody_cutovers
  WHERE society_id = p_society_id;
  from_at := (p_from::timestamp AT TIME ZONE 'Asia/Kolkata');
  to_at := (((p_to + 1)::timestamp) AT TIME ZONE 'Asia/Kolkata');
  RETURN jsonb_build_object(
    'cutoverAt', cutoff,
    'stock', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'desk', item.desk,
        'total', item.total,
        'overdue', item.overdue,
        'under24h', item.under_24h,
        'under72h', item.under_72h,
        'over72h', item.over_72h
      ) ORDER BY item.desk)
      FROM (
        SELECT desk.name AS desk,
          count(entry.id) AS total,
          count(entry.id) FILTER (
            WHERE entry.received_at <= now() - make_interval(days =>
              COALESCE((config.settings->>'uncollected_days')::integer, 3))
          ) AS overdue,
          count(entry.id) FILTER (
            WHERE entry.received_at > now() - interval '24 hours'
          ) AS under_24h,
          count(entry.id) FILTER (
            WHERE entry.received_at <= now() - interval '24 hours'
              AND entry.received_at > now() - interval '72 hours'
          ) AS under_72h,
          count(entry.id) FILTER (
            WHERE entry.received_at <= now() - interval '72 hours'
          ) AS over_72h
        FROM public.delivery_desks AS desk
        LEFT JOIN public.delivery_entries AS entry
          ON entry.current_desk_id = desk.id
          AND entry.society_id = desk.society_id
          AND entry.custody_format_version = 1
          AND entry.status = 'left_at_gate'
        LEFT JOIN public.module_configs AS config
          ON config.society_id = desk.society_id
          AND config.module_key = 'delivery'
        WHERE desk.society_id = p_society_id
        GROUP BY desk.id, desk.name, config.settings
      ) AS item
    ), '[]'::jsonb),
    'flow', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'date', flow.local_date, 'desk', flow.desk,
        'metric', flow.metric, 'value', flow.value
      ) ORDER BY flow.local_date, flow.desk, flow.metric)
      FROM (
        SELECT (event.created_at AT TIME ZONE 'Asia/Kolkata')::date AS local_date,
          COALESCE(desk.name, 'Unknown') AS desk,
          event.action AS metric, count(*) AS value
        FROM public.delivery_events AS event
        JOIN public.delivery_entries AS entry ON entry.id = event.entry_id
        LEFT JOIN public.delivery_desks AS desk ON desk.id = entry.current_desk_id
        WHERE event.society_id = p_society_id
          AND event.created_at >= COALESCE(cutoff, from_at)
          AND event.created_at >= from_at AND event.created_at < to_at
          AND event.action IN (
            'received', 'collected', 'refused', 'moved', 'returned',
            'disposed', 'lost', 'count_signed'
          )
        GROUP BY local_date, desk.name, event.action
      ) AS flow
    ), '[]'::jsonb),
    'pickup', jsonb_build_object(
      'collected', (
        SELECT count(*) FROM public.delivery_events
        WHERE society_id = p_society_id AND action = 'collected'
          AND created_at >= greatest(COALESCE(cutoff, from_at), from_at)
          AND created_at < to_at
      ),
      'meanMinutes', (
        SELECT CASE WHEN count(*) = 0 THEN NULL
          ELSE round(avg(extract(epoch FROM (event.created_at - entry.received_at))/60), 2)
        END
        FROM public.delivery_events AS event
        JOIN public.delivery_entries AS entry ON entry.id = event.entry_id
        WHERE event.society_id = p_society_id AND event.action = 'collected'
          AND event.created_at >= greatest(COALESCE(cutoff, from_at), from_at)
          AND event.created_at < to_at
      )
    )
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.delivery_case_summaries(
  p_society_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT private.has_role(
    p_society_id, ARRAY['admin', 'committee']::text[]
  ) THEN
    RAISE EXCEPTION 'Case summary access is required.' USING ERRCODE = '42501';
  END IF;
  RETURN COALESCE((
    SELECT jsonb_agg(jsonb_build_object(
      'id', delivery_case.id,
      'kind', delivery_case.kind, 'state', delivery_case.state,
      'desk', desk.name,
      'ageBand', CASE
        WHEN delivery_case.opened_at > now() - interval '24 hours' THEN 'under24h'
        WHEN delivery_case.opened_at > now() - interval '72 hours' THEN 'under72h'
        ELSE 'over72h'
      END,
      'openedAt', delivery_case.opened_at,
      'closedAt', delivery_case.resolved_at
    ) ORDER BY delivery_case.opened_at DESC)
    FROM public.delivery_cases AS delivery_case
    LEFT JOIN public.delivery_entries AS entry ON entry.id = delivery_case.entry_id
    LEFT JOIN public.delivery_desks AS desk ON desk.id = entry.current_desk_id
    WHERE delivery_case.society_id = p_society_id
  ), '[]'::jsonb);
END;
$$;

REVOKE ALL ON FUNCTION public.delivery_custody_summary(uuid, date, date)
  FROM PUBLIC, anon, service_role;
REVOKE ALL ON FUNCTION public.delivery_case_summaries(uuid)
  FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.delivery_custody_summary(uuid, date, date)
  TO authenticated;
GRANT EXECUTE ON FUNCTION public.delivery_case_summaries(uuid)
  TO authenticated;
