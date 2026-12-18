-- P72.4: acknowledgement counts, neutral reminders and identity cleanup.
CREATE OR REPLACE FUNCTION private.notice_issue_version(
  p_notice public.notices,
  p_issued_at timestamptz,
  p_reason text
)
RETURNS public.notice_versions
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  prior public.notice_versions;
  version_row public.notice_versions;
  eligible record;
  recipient_id uuid;
BEGIN
  SELECT * INTO prior
  FROM public.notice_versions
  WHERE society_id = p_notice.society_id
    AND notice_id = p_notice.id
    AND closed_at IS NULL
  FOR UPDATE;
  IF FOUND THEN
    PERFORM private.notice_close_version(
      prior.id, LEAST(p_issued_at, clock_timestamp()), p_reason
    );
  END IF;
  INSERT INTO public.notice_versions (
    society_id, notice_id, sequence, title, body, title_hi, body_hi,
    audience, acknowledgement_requested, attachment_path,
    attachment_content_type, attachment_size_bytes, issued_at
  )
  VALUES (
    p_notice.society_id,
    p_notice.id,
    COALESCE((
      SELECT max(sequence) + 1
      FROM public.notice_versions
      WHERE society_id = p_notice.society_id
        AND notice_id = p_notice.id
    ), 1),
    p_notice.title,
    p_notice.body,
    p_notice.title_hi,
    p_notice.body_hi,
    p_notice.audience,
    p_notice.acknowledgement_requested,
    p_notice.attachment_path,
    p_notice.attachment_content_type,
    p_notice.attachment_size_bytes,
    p_issued_at
  )
  RETURNING * INTO version_row;
  INSERT INTO public.notice_version_blocks (society_id, version_id, block_id)
  SELECT p_notice.society_id, version_row.id, block.block_id
  FROM public.notice_blocks AS block
  WHERE block.society_id = p_notice.society_id
    AND block.notice_id = p_notice.id;

  FOR eligible IN
    SELECT DISTINCT membership.user_id
    FROM public.memberships AS membership
    WHERE membership.society_id = p_notice.society_id
      AND membership.status = 'active'
      AND membership.user_id IS NOT NULL
      AND membership.roles @> ARRAY['resident']::text[]
      AND EXISTS (
        SELECT 1
        FROM public.unit_occupants AS occupant
        JOIN public.memberships AS qualifying
          ON qualifying.society_id = occupant.society_id
          AND qualifying.id = occupant.membership_id
        JOIN public.units AS unit
          ON unit.society_id = occupant.society_id
          AND unit.id = occupant.unit_id
        LEFT JOIN public.notice_version_blocks AS version_block
          ON version_block.society_id = unit.society_id
          AND version_block.version_id = version_row.id
          AND version_block.block_id = unit.block_id
        WHERE qualifying.society_id = membership.society_id
          AND qualifying.user_id = membership.user_id
          AND qualifying.status = 'active'
          AND qualifying.roles @> ARRAY['resident']::text[]
          AND occupant.status = 'active'
          AND unit.active
          AND (
            p_notice.audience = 'all'
            OR (
              p_notice.audience = 'owners'
              AND occupant.relationship = 'owner'
            )
            OR (
              p_notice.audience = 'blocks'
              AND version_block.block_id IS NOT NULL
            )
          )
      )
  LOOP
    INSERT INTO public.notice_recipients (society_id, version_id, user_id)
    VALUES (p_notice.society_id, version_row.id, eligible.user_id)
    RETURNING id INTO recipient_id;
    INSERT INTO public.notice_recipient_occupancies (
      society_id, recipient_id, occupant_id
    )
    SELECT DISTINCT p_notice.society_id, recipient_id, occupant.id
    FROM public.unit_occupants AS occupant
    JOIN public.memberships AS membership
      ON membership.society_id = occupant.society_id
      AND membership.id = occupant.membership_id
    JOIN public.units AS unit
      ON unit.society_id = occupant.society_id
      AND unit.id = occupant.unit_id
    LEFT JOIN public.notice_version_blocks AS version_block
      ON version_block.society_id = unit.society_id
      AND version_block.version_id = version_row.id
      AND version_block.block_id = unit.block_id
    WHERE occupant.society_id = p_notice.society_id
      AND occupant.status = 'active'
      AND membership.status = 'active'
      AND membership.user_id = eligible.user_id
      AND membership.roles @> ARRAY['resident']::text[]
      AND unit.active
      AND (
        p_notice.audience = 'all'
        OR (p_notice.audience = 'owners' AND occupant.relationship = 'owner')
        OR (p_notice.audience = 'blocks' AND version_block.block_id IS NOT NULL)
      );
  END LOOP;
  RETURN version_row;
END;
$$;

REVOKE ALL ON FUNCTION private.notice_issue_version(public.notices, timestamptz, text)
  FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION private.notice_acknowledgement_summary(p_notice public.notices)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  WITH latest AS (
    SELECT version.*
    FROM public.notice_versions AS version
    WHERE version.society_id = p_notice.society_id
      AND version.notice_id = p_notice.id
      AND version.acknowledgement_requested
    ORDER BY version.sequence DESC
    LIMIT 1
  ), counts AS (
    SELECT
      count(recipient.id)::integer AS recipients,
      count(recipient.id) FILTER (
        WHERE recipient.acknowledged_at IS NOT NULL
      )::integer AS acknowledged,
      count(recipient.id) FILTER (
        WHERE recipient.acknowledged_at IS NULL
          AND private.notice_recipient_is_current(
            recipient.society_id, recipient.id, recipient.user_id
          )
      )::integer AS outstanding,
      count(recipient.id) FILTER (
        WHERE recipient.acknowledged_at IS NULL
          AND NOT private.notice_recipient_is_current(
            recipient.society_id, recipient.id, recipient.user_id
          )
      )::integer AS no_longer_eligible
    FROM latest AS version
    LEFT JOIN public.notice_recipients AS recipient
      ON recipient.society_id = version.society_id
      AND recipient.version_id = version.id
  )
  SELECT CASE
    WHEN latest.id IS NULL THEN NULL
    ELSE pg_catalog.jsonb_build_object(
      'version_id', latest.id,
      'issued_at', latest.issued_at,
      'closed_at', latest.closed_at,
      'recipients', COALESCE(
        counts.recipients,
        latest.final_recipient_count,
        0
      ),
      'acknowledged', COALESCE(
        counts.acknowledged,
        latest.final_acknowledgement_count,
        0
      ),
      'outstanding', CASE
        WHEN latest.closed_at IS NULL THEN counts.outstanding
        ELSE 0
      END,
      'no_longer_eligible', counts.no_longer_eligible
    )
  END
  FROM latest
  LEFT JOIN counts ON true
$$;

REVOKE ALL ON FUNCTION private.notice_acknowledgement_summary(public.notices)
  FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION private.notice_outstanding_names(p_notice public.notices)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT COALESCE(
    pg_catalog.jsonb_agg(
      pg_catalog.jsonb_build_object(
        'user_id', recipient.user_id,
        'name', profile.full_name
      )
      ORDER BY profile.full_name, recipient.user_id
    ),
    '[]'::jsonb
  )
  FROM public.notice_versions AS version
  JOIN public.notice_recipients AS recipient
    ON recipient.society_id = version.society_id
    AND recipient.version_id = version.id
  JOIN public.profiles AS profile
    ON profile.id = recipient.user_id
  WHERE version.society_id = p_notice.society_id
    AND version.notice_id = p_notice.id
    AND version.closed_at IS NULL
    AND version.acknowledgement_requested
    AND recipient.acknowledged_at IS NULL
    AND private.notice_recipient_is_current(
      recipient.society_id, recipient.id, recipient.user_id
    )
$$;

REVOKE ALL ON FUNCTION private.notice_outstanding_names(public.notices)
  FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION private.notice_json(p_notice public.notices)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  WITH active_version AS (
    SELECT version.*
    FROM public.notice_versions AS version
    WHERE version.society_id = p_notice.society_id
      AND version.notice_id = p_notice.id
      AND version.closed_at IS NULL
  ), own_recipient AS (
    SELECT recipient.*
    FROM public.notice_recipients AS recipient
    JOIN active_version AS version
      ON version.id = recipient.version_id
    WHERE recipient.society_id = p_notice.society_id
      AND recipient.user_id = (SELECT auth.uid())
  ), manager_summary AS (
    SELECT private.notice_acknowledgement_summary(p_notice) AS value
    WHERE private.has_role(p_notice.society_id, ARRAY['admin']::text[])
      OR (
        private.has_role(p_notice.society_id, ARRAY['committee']::text[])
        AND p_notice.created_by = (SELECT auth.uid())
      )
  )
  SELECT (
    pg_catalog.to_jsonb(p_notice)
      - 'client_request_id' - 'updated_by' - 'withdrawn_by'
  ) || pg_catalog.jsonb_build_object(
    'author_name', (
      SELECT profile.full_name FROM public.profiles AS profile
      WHERE profile.id = p_notice.created_by
    ),
    'blocks', COALESCE((
      SELECT pg_catalog.jsonb_agg(
        pg_catalog.jsonb_build_object('id', block.id, 'name', block.name)
        ORDER BY block.name
      )
      FROM public.notice_blocks AS target
      JOIN public.blocks AS block
        ON block.society_id = target.society_id
        AND block.id = target.block_id
      WHERE target.society_id = p_notice.society_id
        AND target.notice_id = p_notice.id
    ), '[]'::jsonb),
    'is_expired', COALESCE(p_notice.expires_at <= now(), false),
    'planning_status', CASE
      WHEN p_notice.status IN ('draft', 'scheduled') THEN p_notice.status
      WHEN p_notice.status = 'withdrawn' OR p_notice.expires_at <= now()
        THEN 'removed'
      ELSE 'posted'
    END,
    'has_read', EXISTS (
      SELECT 1
      FROM public.notice_reads AS reading
      WHERE reading.society_id = p_notice.society_id
        AND reading.notice_id = p_notice.id
        AND reading.user_id = (SELECT auth.uid())
    ),
    'read_count', CASE
      WHEN private.has_role(
        p_notice.society_id, ARRAY['admin', 'committee']::text[]
      ) THEN (
        SELECT count(*)::integer
        FROM public.notice_reads AS reading
        WHERE reading.society_id = p_notice.society_id
          AND reading.notice_id = p_notice.id
      )
    END,
    'active_version_id', (
      SELECT id FROM active_version
    ),
    'acknowledgement_status', CASE
      WHEN (SELECT auth.uid()) IS NULL
        OR NOT private.has_role(
          p_notice.society_id, ARRAY['resident']::text[]
        )
      THEN 'not_applicable'
      WHEN NOT p_notice.acknowledgement_requested THEN 'not_requested'
      WHEN (SELECT acknowledged_at FROM own_recipient) IS NOT NULL
        THEN 'acknowledged'
      WHEN EXISTS (
        SELECT 1
        FROM own_recipient AS recipient
        WHERE private.notice_recipient_is_current(
          recipient.society_id, recipient.id, recipient.user_id
        )
      ) THEN 'outstanding'
      ELSE 'not_required'
    END,
    'acknowledged_at', (
      SELECT acknowledged_at FROM own_recipient
    ),
    'acknowledgement_summary', (
      SELECT value FROM manager_summary
    ),
    'outstanding_names', CASE
      WHEN private.has_role(p_notice.society_id, ARRAY['admin']::text[])
        THEN private.notice_outstanding_names(p_notice)
      ELSE '[]'::jsonb
    END,
    'plan', CASE
      WHEN private.has_role(
        p_notice.society_id, ARRAY['admin', 'committee']::text[]
      ) THEN (
        SELECT pg_catalog.jsonb_build_object(
          'prepared_by', plan.prepared_by,
          'display_location', plan.display_location,
          'priority', plan.priority,
          'next_action', plan.next_action,
          'next_action_on', plan.next_action_on
        )
        FROM public.notice_plans AS plan
        WHERE plan.society_id = p_notice.society_id
          AND plan.notice_id = p_notice.id
      )
    END,
    'can_manage',
      private.has_role(p_notice.society_id, ARRAY['admin']::text[])
      OR (
        private.has_role(p_notice.society_id, ARRAY['committee']::text[])
        AND p_notice.created_by = (SELECT auth.uid())
      )
  )
$$;

REVOKE ALL ON FUNCTION private.notice_json(public.notices)
  FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION public.notice_acknowledgement_followup_run(
  p_society_id uuid,
  p_today date,
  p_request_trace text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  version_row public.notice_versions;
  recipient_row public.notice_recipients;
  notice_row public.notices;
  now_at timestamptz := clock_timestamp();
  day_end timestamptz;
  closed_count integer := 0;
  sent_count integer := 0;
  purged_count integer := 0;
BEGIN
  IF p_society_id IS NULL
    OR p_today IS NULL
    OR p_today > private.communication_today()
  THEN
    RAISE EXCEPTION 'The acknowledgement follow-up run is invalid.'
      USING ERRCODE = '22023';
  END IF;
  day_end := (p_today + 1)::timestamp AT TIME ZONE 'Asia/Kolkata';

  FOR version_row IN
    SELECT version.*
    FROM public.notice_versions AS version
    JOIN public.notices AS notice
      ON notice.society_id = version.society_id
      AND notice.id = version.notice_id
    WHERE version.society_id = p_society_id
      AND version.closed_at IS NULL
      AND (
        notice.status = 'withdrawn'
        OR notice.expires_at <= now_at
        OR version.issued_at < day_end - interval '90 days'
      )
    ORDER BY version.id
    FOR UPDATE OF version
  LOOP
    PERFORM private.notice_close_version(
      version_row.id,
      now_at,
      CASE
        WHEN EXISTS (
          SELECT 1 FROM public.notices
          WHERE society_id = version_row.society_id
            AND id = version_row.notice_id
            AND status = 'withdrawn'
        ) THEN 'withdrawn'
        WHEN EXISTS (
          SELECT 1 FROM public.notices
          WHERE society_id = version_row.society_id
            AND id = version_row.notice_id
            AND expires_at <= now_at
        ) THEN 'expired'
        ELSE 'age_limit'
      END
    );
    closed_count := closed_count + 1;
  END LOOP;

  IF private.module_enabled(p_society_id, 'notice') THEN
    FOR recipient_row IN
      SELECT recipient.*
      FROM public.notice_recipients AS recipient
      JOIN public.notice_versions AS version
        ON version.society_id = recipient.society_id
        AND version.id = recipient.version_id
      JOIN public.notices AS notice
        ON notice.society_id = version.society_id
        AND notice.id = version.notice_id
      WHERE recipient.society_id = p_society_id
        AND version.closed_at IS NULL
        AND version.acknowledgement_requested
        AND recipient.acknowledged_at IS NULL
        AND recipient.reminder_count < 2
        AND (
          (
            recipient.reminder_count = 0
            AND version.issued_at <= now_at - interval '7 days'
          )
          OR (
            recipient.reminder_count = 1
            AND version.issued_at <= now_at - interval '14 days'
            AND recipient.last_reminder_at <= now_at - interval '7 days'
          )
        )
        AND private.notice_recipient_is_current(
          recipient.society_id, recipient.id, recipient.user_id
        )
      ORDER BY recipient.id
      FOR UPDATE OF recipient SKIP LOCKED
    LOOP
      SELECT * INTO notice_row
      FROM public.notices
      WHERE society_id = recipient_row.society_id
        AND id = (
          SELECT notice_id FROM public.notice_versions
          WHERE society_id = recipient_row.society_id
            AND id = recipient_row.version_id
        );
      PERFORM private.create_notification(
        recipient_row.society_id,
        recipient_row.user_id,
        'notice_acknowledgement_reminder',
        'Notice reminder',
        'Please review and acknowledge the notice.',
        'notice',
        notice_row.id,
        p_request_trace
      );
      UPDATE public.notice_recipients
      SET reminder_count = reminder_count + 1,
          last_reminder_at = now_at
      WHERE id = recipient_row.id;
      sent_count := sent_count + 1;
    END LOOP;
  END IF;

  DELETE FROM public.notice_recipients AS recipient
  USING public.notice_versions AS version
  WHERE recipient.society_id = p_society_id
    AND recipient.version_id = version.id
    AND version.closed_at + interval '90 days' <= now_at;
  GET DIAGNOSTICS purged_count = ROW_COUNT;

  RETURN pg_catalog.jsonb_build_object(
    'closed', closed_count,
    'reminders', sent_count,
    'purged', purged_count
  );
END;
$$;

REVOKE ALL ON FUNCTION public.notice_acknowledgement_followup_run(uuid, date, text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.notice_acknowledgement_followup_run(uuid, date, text)
  TO service_role;
