-- P72.2: explicit acknowledgement is bound to one issued notice version.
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
      WHEN NOT p_notice.acknowledgement_requested
        THEN 'not_requested'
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

CREATE FUNCTION public.notice_acknowledge(
  p_society_id uuid,
  p_notice_id uuid,
  p_version_id uuid,
  p_request_trace text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  current_user_id uuid := auth.uid();
  notice_row public.notices;
  version_row public.notice_versions;
  recipient_row public.notice_recipients;
BEGIN
  IF current_user_id IS NULL
    OR NOT private.has_role(p_society_id, ARRAY['resident']::text[])
    OR NOT private.module_enabled(p_society_id, 'notice')
    OR NOT private.society_writable(p_society_id)
  THEN
    RAISE EXCEPTION 'Notice acknowledgement is not available.'
      USING ERRCODE = '42501';
  END IF;
  SELECT * INTO notice_row
  FROM public.notices
  WHERE society_id = p_society_id
    AND id = p_notice_id
    AND status = 'published'
    AND (expires_at IS NULL OR expires_at > clock_timestamp())
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'The notice is no longer open.' USING ERRCODE = 'P0002';
  END IF;
  SELECT * INTO version_row
  FROM public.notice_versions
  WHERE society_id = p_society_id
    AND notice_id = p_notice_id
    AND id = p_version_id
    AND closed_at IS NULL
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'The notice changed. Review the latest version.'
      USING ERRCODE = '23505', HINT = 'stale_version';
  END IF;
  IF NOT version_row.acknowledgement_requested THEN
    RAISE EXCEPTION 'Acknowledgement is not requested for this version.'
      USING ERRCODE = '23505', HINT = 'invalid_state';
  END IF;
  SELECT * INTO recipient_row
  FROM public.notice_recipients
  WHERE society_id = p_society_id
    AND version_id = p_version_id
    AND user_id = current_user_id
  FOR UPDATE;
  IF NOT FOUND
    OR NOT private.notice_recipient_is_current(
      p_society_id, recipient_row.id, current_user_id
    )
  THEN
    RAISE EXCEPTION 'This acknowledgement is not assigned to the current resident.'
      USING ERRCODE = '42501';
  END IF;

  UPDATE public.notice_recipients
  SET acknowledged_at = COALESCE(acknowledged_at, clock_timestamp())
  WHERE id = recipient_row.id;

  INSERT INTO public.audit_logs (
    society_id, actor_id, actor_role, action, entity_type, entity_id,
    request_id
  )
  VALUES (
    p_society_id,
    current_user_id,
    'resident',
    'notice.acknowledge',
    'notice_version',
    p_version_id::text,
    p_request_trace
  );
  RETURN private.notice_json(notice_row);
END;
$$;

REVOKE ALL ON FUNCTION public.notice_acknowledge(uuid, uuid, uuid, text)
  FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.notice_acknowledge(uuid, uuid, uuid, text)
  TO authenticated;

CREATE OR REPLACE FUNCTION public.notice_withdraw(
  p_society_id uuid,
  p_notice_id uuid,
  p_request_trace text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  current_user_id uuid := auth.uid();
  notice_row public.notices;
  version_row public.notice_versions;
BEGIN
  notice_row := private.notice_for_update(p_society_id, p_notice_id);
  SELECT * INTO version_row
  FROM public.notice_versions
  WHERE society_id = p_society_id
    AND notice_id = p_notice_id
    AND closed_at IS NULL
  FOR UPDATE;
  IF notice_row.status = 'withdrawn' THEN
    RETURN private.notice_json(notice_row);
  END IF;
  UPDATE public.notices
  SET status = 'withdrawn',
      withdrawn_at = clock_timestamp(),
      withdrawn_by = current_user_id
  WHERE society_id = p_society_id
    AND id = p_notice_id
  RETURNING * INTO notice_row;
  IF FOUND AND version_row.id IS NOT NULL THEN
    PERFORM private.notice_close_version(
      version_row.id, notice_row.withdrawn_at, 'withdrawn'
    );
  END IF;
  DELETE FROM public.notifications
  WHERE society_id = p_society_id
    AND entity_type = 'notice'
    AND entity_id = p_notice_id
    AND read_at IS NULL;
  INSERT INTO public.audit_logs (
    society_id, actor_id, actor_role, action, entity_type, entity_id, request_id
  )
  VALUES (
    p_society_id, current_user_id, private.notice_actor_role(p_society_id),
    'notice.withdraw', 'notice', p_notice_id::text, p_request_trace
  );
  RETURN private.notice_json(notice_row);
END;
$$;

REVOKE ALL ON FUNCTION public.notice_withdraw(uuid, uuid, text)
  FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.notice_withdraw(uuid, uuid, text)
  TO authenticated;
