-- P69.11-12 role workspaces, history, summary and admin CSV rows.
CREATE OR REPLACE FUNCTION public.duties_list(
  p_society_id uuid,
  p_queue text,
  p_from date,
  p_through date,
  p_limit integer DEFAULT 100
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  actor_membership_id uuid := private.duty_actor_membership(p_society_id);
  actor_roster_id uuid := private.duty_guard_roster(p_society_id);
  management boolean := private.has_role(
    p_society_id, ARRAY['admin', 'committee']::text[]
  );
  local_today date := (now() AT TIME ZONE 'Asia/Kolkata')::date;
BEGIN
  IF NOT private.has_role(
    p_society_id,
    ARRAY['admin', 'committee', 'guard', 'hk_supervisor']::text[]
  ) THEN
    RAISE EXCEPTION 'Duties access is required.'
      USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.duty_settings
    WHERE society_id = p_society_id AND enabled
  ) THEN
    RETURN '[]'::jsonb;
  END IF;
  IF p_queue NOT IN (
    'today', 'upcoming', 'review', 'exceptions', 'history', 'my_shift'
  ) OR p_limit NOT BETWEEN 1 AND 100 OR p_through < p_from THEN
    RAISE EXCEPTION 'The Duty queue is invalid.'
      USING ERRCODE = '22023';
  END IF;
  IF NOT management
     AND NOT EXISTS (
       SELECT 1 FROM public.duty_settings
       WHERE society_id = p_society_id AND enabled
     ) THEN
    RETURN '[]'::jsonb;
  END IF;

  RETURN COALESCE(
    (
      SELECT pg_catalog.jsonb_agg(row_value ORDER BY due_at, id)
      FROM (
        SELECT
          occurrence.due_at,
          occurrence.id,
          pg_catalog.jsonb_build_object(
            'id', occurrence.id,
            'title', series.title,
            'location', series.location,
            'due_at', occurrence.due_at,
            'nominal_date', occurrence.nominal_date,
            'shift_key', occurrence.shift_key,
            'state', occurrence.state,
            'attempt', occurrence.attempt,
            'revision', occurrence.revision,
            'overdue',
              occurrence.state NOT IN ('closed', 'waived', 'cancelled')
              AND occurrence.due_at < now(),
            'worker_name', COALESCE(
              worker_profile.full_name, worker_roster.name
            ),
            'can_work',
              occurrence.worker_membership_id = actor_membership_id
              OR occurrence.worker_roster_id = actor_roster_id,
            'can_review',
              occurrence.reviewer_membership_id = actor_membership_id,
            'source_kind', series.source_kind
          ) AS row_value
        FROM public.duty_occurrences AS occurrence
        JOIN public.duty_series AS series
          ON series.society_id = occurrence.society_id
          AND series.id = occurrence.series_id
        LEFT JOIN public.memberships AS worker_membership
          ON worker_membership.society_id = occurrence.society_id
          AND worker_membership.id = occurrence.worker_membership_id
        LEFT JOIN public.profiles AS worker_profile
          ON worker_profile.id = worker_membership.user_id
        LEFT JOIN public.guard_roster AS worker_roster
          ON worker_roster.society_id = occurrence.society_id
          AND worker_roster.id = occurrence.worker_roster_id
        WHERE occurrence.society_id = p_society_id
          AND (
            management
            OR occurrence.worker_membership_id = actor_membership_id
            OR occurrence.reviewer_membership_id = actor_membership_id
            OR occurrence.worker_roster_id = actor_roster_id
          )
          AND (
            series.source_kind IS NULL
            OR private.duty_source_enabled(p_society_id, series.source_kind)
          )
          AND NOT private.duty_is_paused(
            p_society_id, series.id, occurrence.nominal_date
          )
          AND occurrence.due_at::date BETWEEN p_from AND p_through
          AND CASE p_queue
            WHEN 'today' THEN
              occurrence.nominal_date = local_today
              AND occurrence.state NOT IN ('closed', 'waived', 'cancelled')
            WHEN 'my_shift' THEN
              (
                occurrence.worker_membership_id = actor_membership_id
                OR occurrence.worker_roster_id = actor_roster_id
              )
              AND occurrence.nominal_date >= local_today - 1
              AND occurrence.state NOT IN ('closed', 'waived', 'cancelled')
            WHEN 'upcoming' THEN
              occurrence.state NOT IN ('closed', 'waived', 'cancelled')
            WHEN 'review' THEN
              occurrence.state = 'submitted'
              AND occurrence.reviewer_membership_id = actor_membership_id
            WHEN 'exceptions' THEN
              occurrence.state = 'blocked'
              OR occurrence.hold_reason IS NOT NULL
            ELSE
              occurrence.state IN ('closed', 'waived', 'cancelled')
          END
        ORDER BY occurrence.due_at, occurrence.id
        LIMIT p_limit
      ) AS rows
    ),
    '[]'::jsonb
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.duties_detail(
  p_society_id uuid,
  p_occurrence_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  actor_membership_id uuid := private.duty_actor_membership(p_society_id);
  actor_roster_id uuid := private.duty_guard_roster(p_society_id);
  occurrence public.duty_occurrences%ROWTYPE;
BEGIN
  SELECT work.*
  INTO occurrence
  FROM public.duty_occurrences AS work
  WHERE work.society_id = p_society_id
    AND work.id = p_occurrence_id
    AND (
      private.has_role(p_society_id, ARRAY['admin', 'committee']::text[])
      OR work.worker_membership_id = actor_membership_id
      OR work.reviewer_membership_id = actor_membership_id
      OR work.worker_roster_id = actor_roster_id
    )
    AND EXISTS (
      SELECT 1
      FROM public.duty_series AS source_series
      WHERE source_series.society_id = work.society_id
        AND source_series.id = work.series_id
        AND (
          source_series.source_kind IS NULL
          OR private.duty_source_enabled(
            p_society_id, source_series.source_kind
          )
        )
    )
    AND NOT private.duty_is_paused(
      p_society_id, work.series_id, work.nominal_date
    )
    AND EXISTS (
      SELECT 1 FROM public.duty_settings
      WHERE society_id = p_society_id AND enabled
    );
  IF NOT FOUND THEN
    RAISE EXCEPTION 'The Duty was not found.'
      USING ERRCODE = 'P0002';
  END IF;

  RETURN (
    SELECT to_jsonb(work) || pg_catalog.jsonb_build_object(
      'can_work',
        work.worker_membership_id = actor_membership_id
        OR work.worker_roster_id = actor_roster_id,
      'can_review',
        work.reviewer_membership_id = actor_membership_id,
      'series', pg_catalog.jsonb_build_object(
        'id', series.id,
        'title', series.title,
        'location', series.location,
        'instructions', series.instructions,
        'proof_rule', series.proof_rule,
        'review_mode', series.review_mode,
        'source_kind', series.source_kind
      ),
      'events', COALESCE((
        SELECT pg_catalog.jsonb_agg(
          pg_catalog.jsonb_build_object(
            'id', event.id,
            'kind', event.event_kind,
            'from_state', event.from_state,
            'to_state', event.to_state,
            'attempt', event.attempt,
            'reason', CASE
              WHEN private.has_role(p_society_id, ARRAY['admin']::text[])
                   OR occurrence.reviewer_membership_id = actor_membership_id
                THEN event.reason
              WHEN occurrence.worker_membership_id = actor_membership_id
                   AND event.attempt = occurrence.attempt
                THEN event.reason
            END,
            'note', CASE
              WHEN private.has_role(p_society_id, ARRAY['admin']::text[])
                   OR occurrence.reviewer_membership_id = actor_membership_id
                THEN event.note
              WHEN occurrence.worker_membership_id = actor_membership_id
                   AND event.attempt = occurrence.attempt
                THEN event.note
            END,
            'created_at', event.created_at
          )
          ORDER BY event.created_at, event.id
        )
        FROM public.duty_events AS event
        WHERE event.society_id = p_society_id
          AND event.occurrence_id = occurrence.id
      ), '[]'::jsonb),
      'files', COALESCE((
        SELECT pg_catalog.jsonb_agg(
          pg_catalog.jsonb_build_object(
            'id', file.id,
            'content_type', file.content_type,
            'size_bytes', file.size_bytes,
            'verified', file.verified,
            'deleted', file.deleted_at IS NOT NULL,
            'expired',
              file.expires_at IS NOT NULL AND file.expires_at <= now()
          )
          ORDER BY file.created_at
        )
        FROM public.duty_files AS file
        WHERE file.society_id = p_society_id
          AND file.occurrence_id = occurrence.id
          AND file.attempt = occurrence.attempt
          AND (
            (
              file.attached_at IS NOT NULL
              AND (
                private.has_role(p_society_id, ARRAY['admin']::text[])
                OR occurrence.reviewer_membership_id = actor_membership_id
              )
            )
            OR (
              file.uploader_membership_id = actor_membership_id
              AND occurrence.worker_membership_id = actor_membership_id
            )
            OR (
              file.uploader_roster_id = actor_roster_id
              AND occurrence.worker_roster_id = actor_roster_id
            )
          )
      ), '[]'::jsonb)
    )
    FROM public.duty_occurrences AS work
    JOIN public.duty_series AS series
      ON series.society_id = work.society_id AND series.id = work.series_id
    WHERE work.society_id = p_society_id AND work.id = occurrence.id
  );
END;
$$;

REVOKE ALL ON FUNCTION public.duties_list(uuid, text, date, date, integer)
  FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.duties_detail(uuid, uuid)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.duties_list(uuid, text, date, date, integer)
  TO authenticated;
GRANT EXECUTE ON FUNCTION public.duties_detail(uuid, uuid)
  TO authenticated;

CREATE OR REPLACE FUNCTION public.duties_summary(
  p_society_id uuid,
  p_from date,
  p_through date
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
    RAISE EXCEPTION 'Duties summary access is required.'
      USING ERRCODE = '42501';
  END IF;
  IF p_through < p_from OR p_through - p_from > 366 THEN
    RAISE EXCEPTION 'Choose a range of 366 days or less.'
      USING ERRCODE = '22023';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.duty_settings
    WHERE society_id = p_society_id AND enabled
  ) THEN
    RETURN '[]'::jsonb;
  END IF;
  RETURN COALESCE(
    (
      SELECT pg_catalog.jsonb_agg(
        pg_catalog.jsonb_build_object(
          'due_date_ist', grouped.due_date,
          'outcome', grouped.outcome,
          'count', grouped.total
        )
        ORDER BY grouped.due_date, grouped.outcome
      )
      FROM (
        SELECT
          (occurrence.due_at AT TIME ZONE 'Asia/Kolkata')::date AS due_date,
          CASE
            WHEN occurrence.state = 'closed'
              AND occurrence.accepted_submission_at <= occurrence.due_at
              THEN 'closed_on_time'
            WHEN occurrence.state = 'closed'
              THEN 'closed_late'
            ELSE occurrence.state
          END AS outcome,
          count(*)::integer AS total
        FROM public.duty_occurrences AS occurrence
        WHERE occurrence.society_id = p_society_id
          AND (occurrence.due_at AT TIME ZONE 'Asia/Kolkata')::date
            BETWEEN p_from AND p_through
        GROUP BY 1, 2
      ) AS grouped
    ),
    '[]'::jsonb
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.duties_export_rows(
  p_society_id uuid,
  p_from date,
  p_through date,
  p_request_id text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  rows jsonb;
BEGIN
  IF NOT private.has_role(p_society_id, ARRAY['admin']::text[]) THEN
    RAISE EXCEPTION 'Society administrator access is required.'
      USING ERRCODE = '42501';
  END IF;
  rows := public.duties_summary(p_society_id, p_from, p_through);
  INSERT INTO public.audit_logs (
    society_id, actor_id, actor_role, action, entity_type,
    "after", request_id
  )
  VALUES (
    p_society_id, auth.uid(), 'admin', 'duties.export',
    'duty_summary',
    pg_catalog.jsonb_build_object('from', p_from, 'through', p_through),
    p_request_id
  );
  RETURN rows;
END;
$$;

REVOKE ALL ON FUNCTION public.duties_summary(uuid, date, date)
  FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.duties_export_rows(uuid, date, date, text)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.duties_summary(uuid, date, date)
  TO authenticated;
GRANT EXECUTE ON FUNCTION public.duties_export_rows(uuid, date, date, text)
  TO authenticated;
