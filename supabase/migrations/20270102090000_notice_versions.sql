-- P72.1: immutable notice versions and a single publication path for every notice source.
ALTER TABLE public.notices
  ADD COLUMN title_hi text,
  ADD COLUMN body_hi text,
  ADD COLUMN acknowledgement_requested boolean NOT NULL DEFAULT false,
  ADD CONSTRAINT notices_title_hi_check CHECK (
    title_hi IS NULL
    OR (title_hi = btrim(title_hi) AND char_length(title_hi) BETWEEN 1 AND 120)
  ),
  ADD CONSTRAINT notices_body_hi_check CHECK (
    body_hi IS NULL
    OR (body_hi = btrim(body_hi) AND char_length(body_hi) BETWEEN 1 AND 5000)
  ),
  ADD CONSTRAINT notices_hindi_pair_check CHECK (
    (title_hi IS NULL) = (body_hi IS NULL)
  );

CREATE TABLE public.notice_versions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  society_id uuid NOT NULL REFERENCES public.societies (id) ON DELETE RESTRICT,
  notice_id uuid NOT NULL,
  sequence integer NOT NULL CHECK (sequence > 0),
  title text NOT NULL,
  body text NOT NULL,
  title_hi text,
  body_hi text,
  audience text NOT NULL CHECK (audience IN ('all', 'blocks', 'owners')),
  acknowledgement_requested boolean NOT NULL,
  attachment_path text,
  attachment_content_type text,
  attachment_size_bytes integer,
  issued_at timestamptz NOT NULL,
  closed_at timestamptz,
  close_reason text,
  final_recipient_count integer,
  final_acknowledgement_count integer,
  CONSTRAINT notice_versions_notice_same_society_fkey
    FOREIGN KEY (society_id, notice_id)
    REFERENCES public.notices (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT notice_versions_notice_sequence_key UNIQUE (society_id, notice_id, sequence),
  CONSTRAINT notice_versions_society_id_id_key UNIQUE (society_id, id),
  CONSTRAINT notice_versions_close_check CHECK (
    (closed_at IS NULL) = (close_reason IS NULL)
    AND (closed_at IS NULL OR closed_at >= issued_at)
  ),
  CONSTRAINT notice_versions_final_counts_check CHECK (
    (closed_at IS NULL AND final_recipient_count IS NULL AND final_acknowledgement_count IS NULL)
    OR (
      closed_at IS NOT NULL
      AND final_recipient_count IS NOT NULL
      AND final_acknowledgement_count IS NOT NULL
      AND final_acknowledgement_count BETWEEN 0 AND final_recipient_count
    )
  )
);

CREATE UNIQUE INDEX notice_versions_one_open_idx
  ON public.notice_versions (society_id, notice_id)
  WHERE closed_at IS NULL;
CREATE INDEX notice_versions_notice_issued_idx
  ON public.notice_versions (society_id, notice_id, issued_at DESC);

CREATE TABLE public.notice_version_blocks (
  society_id uuid NOT NULL REFERENCES public.societies (id) ON DELETE RESTRICT,
  version_id uuid NOT NULL,
  block_id uuid NOT NULL,
  CONSTRAINT notice_version_blocks_pkey PRIMARY KEY (society_id, version_id, block_id),
  CONSTRAINT notice_version_blocks_version_same_society_fkey
    FOREIGN KEY (society_id, version_id)
    REFERENCES public.notice_versions (society_id, id) ON DELETE CASCADE,
  CONSTRAINT notice_version_blocks_block_same_society_fkey
    FOREIGN KEY (society_id, block_id)
    REFERENCES public.blocks (society_id, id) ON DELETE RESTRICT
);

CREATE INDEX notice_version_blocks_block_idx
  ON public.notice_version_blocks (society_id, block_id);

CREATE TABLE public.notice_recipients (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  society_id uuid NOT NULL REFERENCES public.societies (id) ON DELETE RESTRICT,
  version_id uuid NOT NULL,
  user_id uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  acknowledged_at timestamptz,
  reminder_count integer NOT NULL DEFAULT 0 CHECK (reminder_count BETWEEN 0 AND 2),
  last_reminder_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT notice_recipients_version_same_society_fkey
    FOREIGN KEY (society_id, version_id)
    REFERENCES public.notice_versions (society_id, id) ON DELETE CASCADE,
  CONSTRAINT notice_recipients_version_user_key UNIQUE (society_id, version_id, user_id),
  CONSTRAINT notice_recipients_reminder_check CHECK (
    (reminder_count = 0) = (last_reminder_at IS NULL)
  ),
  CONSTRAINT notice_recipients_society_id_id_key UNIQUE (society_id, id)
);

CREATE INDEX notice_recipients_open_idx
  ON public.notice_recipients (society_id, version_id, acknowledged_at)
  WHERE reminder_count < 2;
CREATE INDEX notice_recipients_user_idx
  ON public.notice_recipients (society_id, user_id);

CREATE TABLE public.notice_recipient_occupancies (
  society_id uuid NOT NULL REFERENCES public.societies (id) ON DELETE RESTRICT,
  recipient_id uuid NOT NULL,
  occupant_id uuid NOT NULL,
  CONSTRAINT notice_recipient_occupancies_pkey
    PRIMARY KEY (society_id, recipient_id, occupant_id),
  CONSTRAINT notice_recipient_occupancies_recipient_same_society_fkey
    FOREIGN KEY (society_id, recipient_id)
    REFERENCES public.notice_recipients (society_id, id) ON DELETE CASCADE,
  CONSTRAINT notice_recipient_occupancies_occupant_same_society_fkey
    FOREIGN KEY (society_id, occupant_id)
    REFERENCES public.unit_occupants (society_id, id) ON DELETE RESTRICT
);

CREATE INDEX notice_recipient_occupancies_occupant_idx
  ON public.notice_recipient_occupancies (society_id, occupant_id);

ALTER TABLE public.notice_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notice_version_blocks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notice_recipients ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notice_recipient_occupancies ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.notice_versions
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON TABLE public.notice_version_blocks
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON TABLE public.notice_recipients
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON TABLE public.notice_recipient_occupancies
  FROM PUBLIC, anon, authenticated, service_role;

CREATE POLICY notice_versions_no_direct_access ON public.notice_versions
  FOR ALL TO authenticated USING (false) WITH CHECK (false);
CREATE POLICY notice_version_blocks_no_direct_access ON public.notice_version_blocks
  FOR ALL TO authenticated USING (false) WITH CHECK (false);
CREATE POLICY notice_recipients_no_direct_access ON public.notice_recipients
  FOR ALL TO authenticated USING (false) WITH CHECK (false);
CREATE POLICY notice_recipient_occupancies_no_direct_access
  ON public.notice_recipient_occupancies
  FOR ALL TO authenticated USING (false) WITH CHECK (false);

CREATE FUNCTION private.notice_recipient_is_current(
  p_society_id uuid,
  p_recipient_id uuid,
  p_user_id uuid
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.notice_recipients AS recipient
    JOIN public.notice_recipient_occupancies AS link
      ON link.society_id = recipient.society_id
      AND link.recipient_id = recipient.id
    JOIN public.unit_occupants AS occupant
      ON occupant.society_id = link.society_id
      AND occupant.id = link.occupant_id
    JOIN public.memberships AS membership
      ON membership.society_id = occupant.society_id
      AND membership.id = occupant.membership_id
    JOIN public.units AS unit
      ON unit.society_id = occupant.society_id
      AND unit.id = occupant.unit_id
    WHERE recipient.society_id = p_society_id
      AND recipient.id = p_recipient_id
      AND recipient.user_id = p_user_id
      AND occupant.status = 'active'
      AND membership.status = 'active'
      AND membership.user_id = p_user_id
      AND membership.roles @> ARRAY['resident']::text[]
      AND unit.active
  )
$$;

REVOKE ALL ON FUNCTION private.notice_recipient_is_current(uuid, uuid, uuid)
  FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION private.notice_close_version(
  p_version_id uuid,
  p_closed_at timestamptz,
  p_reason text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  version_row public.notice_versions;
BEGIN
  SELECT * INTO version_row
  FROM public.notice_versions
  WHERE id = p_version_id
  FOR UPDATE;
  IF NOT FOUND OR version_row.closed_at IS NOT NULL THEN
    RETURN;
  END IF;
  UPDATE public.notice_versions
  SET closed_at = p_closed_at,
      close_reason = p_reason,
      final_recipient_count = (
        SELECT count(*)::integer
        FROM public.notice_recipients
        WHERE society_id = version_row.society_id
          AND version_id = version_row.id
      ),
      final_acknowledgement_count = (
        SELECT count(*)::integer
        FROM public.notice_recipients
        WHERE society_id = version_row.society_id
          AND version_id = version_row.id
          AND acknowledged_at IS NOT NULL
      )
  WHERE id = version_row.id;
END;
$$;

REVOKE ALL ON FUNCTION private.notice_close_version(uuid, timestamptz, text)
  FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION private.notice_issue_version(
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
    SELECT membership.user_id
    FROM public.memberships AS membership
    WHERE membership.society_id = p_notice.society_id
      AND membership.status = 'active'
      AND membership.user_id IS NOT NULL
      AND membership.roles @> ARRAY['resident']::text[]
      AND private.notice_audience_includes(
        p_notice.society_id, p_notice.id, p_notice.audience, membership.user_id
      )
    GROUP BY membership.user_id
  LOOP
    INSERT INTO public.notice_recipients (
      society_id, version_id, user_id
    )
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

CREATE FUNCTION private.notice_content_changed(
  p_before public.notices,
  p_after public.notices
)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
SET search_path = ''
AS $$
  SELECT ROW(
    p_before.title,
    p_before.body,
    p_before.title_hi,
    p_before.body_hi,
    p_before.audience,
    p_before.acknowledgement_requested,
    p_before.attachment_path,
    p_before.attachment_content_type,
    p_before.attachment_size_bytes
  ) IS DISTINCT FROM ROW(
    p_after.title,
    p_after.body,
    p_after.title_hi,
    p_after.body_hi,
    p_after.audience,
    p_after.acknowledgement_requested,
    p_after.attachment_path,
    p_after.attachment_content_type,
    p_after.attachment_size_bytes
  )
$$;

REVOKE ALL ON FUNCTION private.notice_content_changed(public.notices, public.notices)
  FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION private.notice_publish_effects(
  p_notice public.notices,
  p_scheduled boolean,
  p_request_trace text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  current_user_id uuid := auth.uid();
  recipient record;
BEGIN
  PERFORM private.notice_issue_version(
    p_notice, COALESCE(p_notice.published_at, clock_timestamp()), 'published'
  );

  INSERT INTO public.audit_logs (
    society_id, actor_id, actor_role, action, entity_type, entity_id,
    "after", request_id
  )
  VALUES (
    p_notice.society_id,
    current_user_id,
    CASE WHEN current_user_id IS NULL THEN 'system'
      ELSE private.notice_actor_role(p_notice.society_id) END,
    'notice.publish',
    'notice',
    p_notice.id::text,
    pg_catalog.jsonb_build_object(
      'audience', p_notice.audience,
      'pinned', p_notice.pinned,
      'scheduled', p_scheduled
    ),
    p_request_trace
  );

  FOR recipient IN
    SELECT membership.user_id
    FROM public.memberships AS membership
    WHERE membership.society_id = p_notice.society_id
      AND membership.status = 'active'
      AND membership.user_id IS NOT NULL
      AND membership.user_id <> p_notice.created_by
      AND membership.user_id IS DISTINCT FROM current_user_id
      AND membership.roles @> ARRAY['resident']::text[]
      AND private.notice_audience_includes(
        p_notice.society_id, p_notice.id, p_notice.audience, membership.user_id
      )
    GROUP BY membership.user_id
  LOOP
    PERFORM private.create_notification(
      p_notice.society_id,
      recipient.user_id,
      'notice_published',
      CASE WHEN p_notice.pinned THEN 'Important notice' ELSE 'New notice' END,
      pg_catalog.left(p_notice.title, 300),
      'notice',
      p_notice.id,
      p_request_trace
    );
  END LOOP;
END;
$$;

REVOKE ALL ON FUNCTION private.notice_publish_effects(public.notices, boolean, text)
  FROM PUBLIC, anon, authenticated, service_role;

DO $$
DECLARE
  notice_row public.notices;
BEGIN
  FOR notice_row IN
    SELECT *
    FROM public.notices
    WHERE status = 'published'
    ORDER BY published_at, id
  LOOP
    PERFORM private.notice_issue_version(
      notice_row, COALESCE(notice_row.published_at, notice_row.created_at), 'legacy_backfill'
    );
  END LOOP;
END;
$$;

CREATE FUNCTION private.notice_create_record(
  p_society_id uuid,
  p_title text,
  p_body text,
  p_title_hi text,
  p_body_hi text,
  p_audience text,
  p_block_ids uuid[],
  p_pinned boolean,
  p_expires_at timestamptz,
  p_attachment jsonb,
  p_acknowledgement_requested boolean,
  p_client_request_id uuid,
  p_request_trace text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  current_user_id uuid := auth.uid();
  existing_row public.notices;
  new_row public.notices;
BEGIN
  IF current_user_id IS NULL
    OR NOT private.has_role(p_society_id, ARRAY['admin', 'committee']::text[])
    OR NOT private.module_enabled(p_society_id, 'notice')
    OR NOT private.society_writable(p_society_id)
  THEN
    RAISE EXCEPTION 'Notice publishing is not allowed.' USING ERRCODE = '42501';
  END IF;
  IF p_client_request_id IS NULL
    OR p_pinned IS NULL
    OR p_acknowledgement_requested IS NULL
    OR ((p_title_hi IS NULL) IS DISTINCT FROM (p_body_hi IS NULL))
  THEN
    RAISE EXCEPTION 'The notice details are invalid.' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO existing_row
  FROM public.notices
  WHERE society_id = p_society_id
    AND created_by = current_user_id
    AND client_request_id = p_client_request_id;
  IF FOUND THEN
    RETURN private.notice_json(existing_row);
  END IF;

  PERFORM private.notice_validate(
    p_society_id, p_title, p_body, p_audience, p_block_ids, p_attachment
  );
  IF p_expires_at IS NOT NULL AND p_expires_at <= clock_timestamp() THEN
    RAISE EXCEPTION 'The notice expiry must be in the future.'
      USING ERRCODE = '22023';
  END IF;
  IF p_title_hi IS NOT NULL AND (
    char_length(btrim(p_title_hi)) NOT BETWEEN 1 AND 120
    OR char_length(btrim(p_body_hi)) NOT BETWEEN 1 AND 5000
  ) THEN
    RAISE EXCEPTION 'The Hindi notice is invalid.' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.notices (
    society_id, created_by, updated_by, title, body, title_hi, body_hi,
    audience, acknowledgement_requested, pinned, expires_at,
    attachment_path, attachment_content_type, attachment_size_bytes,
    client_request_id
  )
  VALUES (
    p_society_id, current_user_id, current_user_id, btrim(p_title),
    btrim(p_body), btrim(p_title_hi), btrim(p_body_hi), p_audience,
    p_acknowledgement_requested, p_pinned, p_expires_at,
    p_attachment->>'path', p_attachment->>'content_type',
    (p_attachment->>'size_bytes')::integer, p_client_request_id
  )
  RETURNING * INTO new_row;

  INSERT INTO public.notice_blocks (society_id, notice_id, block_id)
  SELECT DISTINCT p_society_id, new_row.id, block_id
  FROM pg_catalog.unnest(COALESCE(p_block_ids, ARRAY[]::uuid[])) AS block_id;

  PERFORM private.notice_publish_effects(new_row, false, p_request_trace);
  RETURN private.notice_json(new_row);
END;
$$;

REVOKE ALL ON FUNCTION private.notice_create_record(
  uuid, text, text, text, text, text, uuid[], boolean, timestamptz,
  jsonb, boolean, uuid, text
) FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.notice_create(
  p_society_id uuid,
  p_title text,
  p_body text,
  p_audience text,
  p_block_ids uuid[],
  p_pinned boolean,
  p_expires_at timestamptz,
  p_attachment jsonb,
  p_client_request_id uuid,
  p_request_trace text
)
RETURNS jsonb
LANGUAGE sql
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT private.notice_create_record(
    p_society_id, p_title, p_body, NULL, NULL, p_audience, p_block_ids,
    p_pinned, p_expires_at, p_attachment, false, p_client_request_id,
    p_request_trace
  )
$$;

CREATE FUNCTION public.notice_create(
  p_society_id uuid,
  p_title text,
  p_body text,
  p_title_hi text,
  p_body_hi text,
  p_audience text,
  p_block_ids uuid[],
  p_pinned boolean,
  p_expires_at timestamptz,
  p_attachment jsonb,
  p_acknowledgement_requested boolean,
  p_client_request_id uuid,
  p_request_trace text
)
RETURNS jsonb
LANGUAGE sql
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT private.notice_create_record(
    p_society_id, p_title, p_body, p_title_hi, p_body_hi, p_audience,
    p_block_ids, p_pinned, p_expires_at, p_attachment,
    p_acknowledgement_requested, p_client_request_id, p_request_trace
  )
$$;

REVOKE ALL ON FUNCTION public.notice_create(
  uuid, text, text, text, uuid[], boolean, timestamptz, jsonb, uuid, text
) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.notice_create(
  uuid, text, text, text, uuid[], boolean, timestamptz, jsonb, uuid, text
) TO authenticated;
REVOKE ALL ON FUNCTION public.notice_create(
  uuid, text, text, text, text, text, uuid[], boolean, timestamptz,
  jsonb, boolean, uuid, text
) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.notice_create(
  uuid, text, text, text, text, text, uuid[], boolean, timestamptz,
  jsonb, boolean, uuid, text
) TO authenticated;

CREATE FUNCTION private.notice_update_record(
  p_society_id uuid,
  p_notice_id uuid,
  p_title text,
  p_body text,
  p_title_hi text,
  p_body_hi text,
  p_audience text,
  p_block_ids uuid[],
  p_expires_at timestamptz,
  p_attachment jsonb,
  p_acknowledgement_requested boolean,
  p_expected_updated_at timestamptz,
  p_request_trace text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  current_user_id uuid := auth.uid();
  before_row public.notices;
  after_row public.notices;
  attachment jsonb := p_attachment;
  before_blocks uuid[];
  next_blocks uuid[];
BEGIN
  before_row := private.notice_for_update(p_society_id, p_notice_id);
  IF before_row.status <> 'published' THEN
    RAISE EXCEPTION 'Only a posted notice can be edited here.'
      USING ERRCODE = '23505', HINT = 'invalid_state';
  END IF;
  IF p_expected_updated_at IS NULL
    OR before_row.updated_at <> p_expected_updated_at
  THEN
    RAISE EXCEPTION 'The notice changed in another session.'
      USING ERRCODE = '23505', HINT = 'stale_record';
  END IF;
  IF p_acknowledgement_requested IS NULL
    OR ((p_title_hi IS NULL) IS DISTINCT FROM (p_body_hi IS NULL))
  THEN
    RAISE EXCEPTION 'The notice details are invalid.' USING ERRCODE = '22023';
  END IF;
  IF attachment IS NOT NULL
    AND attachment->>'path' = before_row.attachment_path
  THEN
    attachment := pg_catalog.jsonb_build_object(
      'path', before_row.attachment_path,
      'content_type', before_row.attachment_content_type,
      'size_bytes', before_row.attachment_size_bytes::text
    );
  END IF;
  PERFORM private.notice_validate(
    p_society_id, p_title, p_body, p_audience, p_block_ids, attachment
  );
  IF p_title_hi IS NOT NULL AND (
    char_length(btrim(p_title_hi)) NOT BETWEEN 1 AND 120
    OR char_length(btrim(p_body_hi)) NOT BETWEEN 1 AND 5000
  ) THEN
    RAISE EXCEPTION 'The Hindi notice is invalid.' USING ERRCODE = '22023';
  END IF;
  IF p_expires_at IS NOT NULL
    AND p_expires_at IS DISTINCT FROM before_row.expires_at
    AND p_expires_at <= clock_timestamp()
  THEN
    RAISE EXCEPTION 'The notice expiry must be in the future.'
      USING ERRCODE = '22023';
  END IF;
  SELECT COALESCE(array_agg(block_id ORDER BY block_id), ARRAY[]::uuid[])
    INTO before_blocks
  FROM public.notice_blocks
  WHERE society_id = p_society_id
    AND notice_id = p_notice_id;
  SELECT COALESCE(array_agg(block_id ORDER BY block_id), ARRAY[]::uuid[])
    INTO next_blocks
  FROM (
    SELECT DISTINCT block_id
    FROM pg_catalog.unnest(COALESCE(p_block_ids, ARRAY[]::uuid[])) AS block_id
  ) AS selected;

  UPDATE public.notices
  SET title = btrim(p_title),
      body = btrim(p_body),
      title_hi = btrim(p_title_hi),
      body_hi = btrim(p_body_hi),
      audience = p_audience,
      acknowledgement_requested = p_acknowledgement_requested,
      expires_at = p_expires_at,
      attachment_path = attachment->>'path',
      attachment_content_type = attachment->>'content_type',
      attachment_size_bytes = (attachment->>'size_bytes')::integer,
      edited_at = clock_timestamp()
  WHERE society_id = p_society_id
    AND id = p_notice_id
  RETURNING * INTO after_row;

  DELETE FROM public.notice_blocks
  WHERE society_id = p_society_id
    AND notice_id = p_notice_id;
  INSERT INTO public.notice_blocks (society_id, notice_id, block_id)
  SELECT DISTINCT p_society_id, p_notice_id, block_id
  FROM pg_catalog.unnest(COALESCE(p_block_ids, ARRAY[]::uuid[])) AS block_id;

  IF private.notice_content_changed(before_row, after_row)
    OR before_blocks IS DISTINCT FROM next_blocks
  THEN
    PERFORM private.notice_issue_version(after_row, clock_timestamp(), 'replaced');
  END IF;
  INSERT INTO public.audit_logs (
    society_id, actor_id, actor_role, action, entity_type, entity_id,
    "after", request_id
  )
  VALUES (
    p_society_id, current_user_id, private.notice_actor_role(p_society_id),
    'notice.update', 'notice', p_notice_id::text,
    pg_catalog.jsonb_build_object('audience', after_row.audience),
    p_request_trace
  );
  RETURN private.notice_json(after_row);
END;
$$;

REVOKE ALL ON FUNCTION private.notice_update_record(
  uuid, uuid, text, text, text, text, text, uuid[], timestamptz,
  jsonb, boolean, timestamptz, text
) FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.notice_update(
  p_society_id uuid,
  p_notice_id uuid,
  p_title text,
  p_body text,
  p_audience text,
  p_block_ids uuid[],
  p_expires_at timestamptz,
  p_attachment jsonb,
  p_expected_updated_at timestamptz,
  p_request_trace text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  existing public.notices;
BEGIN
  SELECT * INTO existing
  FROM public.notices
  WHERE society_id = p_society_id
    AND id = p_notice_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'The notice was not found.' USING ERRCODE = 'P0002';
  END IF;
  RETURN private.notice_update_record(
    p_society_id, p_notice_id, p_title, p_body, existing.title_hi,
    existing.body_hi, p_audience, p_block_ids, p_expires_at, p_attachment,
    existing.acknowledgement_requested, p_expected_updated_at, p_request_trace
  );
END;
$$;

CREATE FUNCTION public.notice_update(
  p_society_id uuid,
  p_notice_id uuid,
  p_title text,
  p_body text,
  p_title_hi text,
  p_body_hi text,
  p_audience text,
  p_block_ids uuid[],
  p_expires_at timestamptz,
  p_attachment jsonb,
  p_acknowledgement_requested boolean,
  p_expected_updated_at timestamptz,
  p_request_trace text
)
RETURNS jsonb
LANGUAGE sql
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT private.notice_update_record(
    p_society_id, p_notice_id, p_title, p_body, p_title_hi, p_body_hi,
    p_audience, p_block_ids, p_expires_at, p_attachment,
    p_acknowledgement_requested, p_expected_updated_at, p_request_trace
  )
$$;

REVOKE ALL ON FUNCTION public.notice_update(
  uuid, uuid, text, text, text, uuid[], timestamptz, jsonb, timestamptz, text
) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.notice_update(
  uuid, uuid, text, text, text, uuid[], timestamptz, jsonb, timestamptz, text
) TO authenticated;
REVOKE ALL ON FUNCTION public.notice_update(
  uuid, uuid, text, text, text, text, text, uuid[], timestamptz,
  jsonb, boolean, timestamptz, text
) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.notice_update(
  uuid, uuid, text, text, text, text, text, uuid[], timestamptz,
  jsonb, boolean, timestamptz, text
) TO authenticated;

CREATE OR REPLACE FUNCTION private.notice_reconcile_due(
  p_society_id uuid,
  p_cutoff timestamptz
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  notice_row public.notices;
  published_row public.notices;
BEGIN
  IF NOT private.module_enabled(p_society_id, 'notice')
    OR NOT private.society_writable(p_society_id)
  THEN
    RETURN;
  END IF;
  FOR notice_row IN
    SELECT *
    FROM public.notices
    WHERE society_id = p_society_id
      AND status = 'scheduled'
      AND scheduled_for <= p_cutoff
    ORDER BY scheduled_for, id
    FOR UPDATE
  LOOP
    UPDATE public.notices
    SET status = 'published',
        published_at = scheduled_for
    WHERE society_id = p_society_id
      AND id = notice_row.id
    RETURNING * INTO published_row;
    PERFORM private.notice_issue_version(
      published_row, published_row.published_at, 'scheduled'
    );
    INSERT INTO public.audit_logs (
      society_id, actor_id, actor_role, action, entity_type, entity_id,
      "after", request_id
    )
    VALUES (
      p_society_id, NULL, 'system', 'notice.publish', 'notice',
      notice_row.id::text,
      pg_catalog.jsonb_build_object(
        'scheduled', true, 'published_at', notice_row.scheduled_for
      ),
      'notice-schedule-' || notice_row.id::text
    );
  END LOOP;
END;
$$;

REVOKE ALL ON FUNCTION private.notice_reconcile_due(uuid, timestamptz)
  FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.notice_scheduled_publish_run(
  p_society_id uuid,
  p_today date,
  p_request_trace text
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  notice_row public.notices;
  recipient record;
  notified_count integer := 0;
  cutoff timestamptz;
BEGIN
  IF p_society_id IS NULL
    OR p_today IS NULL
    OR p_today > private.communication_today()
  THEN
    RAISE EXCEPTION 'The scheduled notice run is invalid.'
      USING ERRCODE = '22023';
  END IF;
  IF NOT private.module_enabled(p_society_id, 'notice')
    OR NOT private.society_writable(p_society_id)
  THEN
    RETURN 0;
  END IF;
  cutoff := LEAST(
    clock_timestamp(),
    (p_today + 1)::timestamp AT TIME ZONE 'Asia/Kolkata'
  );
  PERFORM private.notice_reconcile_due(p_society_id, cutoff);
  FOR notice_row IN
    SELECT *
    FROM public.notices
    WHERE society_id = p_society_id
      AND status = 'published'
      AND scheduled_for <= cutoff
      AND scheduled_notified_at IS NULL
    ORDER BY scheduled_for, id
    FOR UPDATE SKIP LOCKED
  LOOP
    IF notice_row.expires_at IS NULL
      OR notice_row.expires_at > clock_timestamp()
    THEN
      FOR recipient IN
        SELECT membership.user_id
        FROM public.memberships AS membership
        WHERE membership.society_id = p_society_id
          AND membership.status = 'active'
          AND membership.user_id IS NOT NULL
          AND membership.user_id <> notice_row.created_by
          AND membership.roles @> ARRAY['resident']::text[]
          AND private.notice_audience_includes(
            p_society_id, notice_row.id, notice_row.audience, membership.user_id
          )
        GROUP BY membership.user_id
      LOOP
        PERFORM private.create_notification(
          p_society_id,
          recipient.user_id,
          'notice_published',
          CASE WHEN notice_row.pinned THEN 'Important notice' ELSE 'New notice' END,
          pg_catalog.left(notice_row.title, 300),
          'notice',
          notice_row.id,
          p_request_trace
        );
      END LOOP;
      notified_count := notified_count + 1;
    END IF;
    UPDATE public.notices
    SET scheduled_notified_at = clock_timestamp()
    WHERE society_id = p_society_id
      AND id = notice_row.id;
  END LOOP;
  RETURN notified_count;
END;
$$;

REVOKE ALL ON FUNCTION public.notice_scheduled_publish_run(uuid, date, text)
  FROM PUBLIC, anon, authenticated;

CREATE FUNCTION private.notice_draft_save_record(
  p_society_id uuid,
  p_notice_id uuid,
  p_title text,
  p_body text,
  p_title_hi text,
  p_body_hi text,
  p_audience text,
  p_block_ids uuid[],
  p_pinned boolean,
  p_expires_at timestamptz,
  p_attachment jsonb,
  p_scheduled_for timestamptz,
  p_acknowledgement_requested boolean,
  p_expected_updated_at timestamptz,
  p_client_request_id uuid,
  p_request_trace text,
  p_post_mode text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  notice_row public.notices;
  attachment jsonb := p_attachment;
  next_status text;
BEGIN
  IF auth.uid() IS NULL
    OR NOT private.has_role(p_society_id, ARRAY['admin', 'committee']::text[])
    OR NOT private.module_enabled(p_society_id, 'notice')
    OR NOT private.society_writable(p_society_id)
  THEN
    RAISE EXCEPTION 'Notice changes are not allowed.' USING ERRCODE = '42501';
  END IF;
  IF p_post_mode IS NULL
    OR p_post_mode NOT IN ('draft', 'schedule')
    OR (p_post_mode = 'schedule' AND p_scheduled_for IS NULL)
    OR (p_post_mode = 'draft' AND p_scheduled_for IS NOT NULL)
    OR p_acknowledgement_requested IS NULL
    OR ((p_title_hi IS NULL) IS DISTINCT FROM (p_body_hi IS NULL))
  THEN
    RAISE EXCEPTION 'Choose a posting date and valid notice details.'
      USING ERRCODE = '22023';
  END IF;
  next_status := CASE WHEN p_post_mode = 'schedule' THEN 'scheduled' ELSE 'draft' END;
  IF p_notice_id IS NULL THEN
    IF p_client_request_id IS NULL OR p_pinned IS NULL THEN
      RAISE EXCEPTION 'The notice details are invalid.' USING ERRCODE = '22023';
    END IF;
    SELECT * INTO notice_row
    FROM public.notices
    WHERE society_id = p_society_id
      AND created_by = auth.uid()
      AND client_request_id = p_client_request_id;
    IF FOUND THEN
      RETURN private.notice_json(notice_row);
    END IF;
  ELSE
    notice_row := private.notice_for_update(p_society_id, p_notice_id);
    IF notice_row.status NOT IN ('draft', 'scheduled') THEN
      RAISE EXCEPTION 'Only a draft or scheduled notice can be changed here.'
        USING ERRCODE = '23505', HINT = 'invalid_state';
    END IF;
    IF p_expected_updated_at IS NULL
      OR notice_row.updated_at <> p_expected_updated_at
    THEN
      RAISE EXCEPTION 'The notice changed in another session.'
        USING ERRCODE = '23505', HINT = 'stale_record';
    END IF;
    IF attachment IS NOT NULL
      AND attachment->>'path' = notice_row.attachment_path
    THEN
      attachment := pg_catalog.jsonb_build_object(
        'path', notice_row.attachment_path,
        'content_type', notice_row.attachment_content_type,
        'size_bytes', notice_row.attachment_size_bytes::text
      );
    END IF;
  END IF;
  PERFORM private.notice_validate(
    p_society_id, p_title, p_body, p_audience, p_block_ids, attachment
  );
  IF p_title_hi IS NOT NULL AND (
    char_length(btrim(p_title_hi)) NOT BETWEEN 1 AND 120
    OR char_length(btrim(p_body_hi)) NOT BETWEEN 1 AND 5000
  ) THEN
    RAISE EXCEPTION 'The Hindi notice is invalid.' USING ERRCODE = '22023';
  END IF;
  PERFORM private.notice_schedule_validate(p_scheduled_for, p_expires_at);
  IF p_notice_id IS NULL THEN
    INSERT INTO public.notices (
      society_id, created_by, updated_by, title, body, title_hi, body_hi,
      audience, acknowledgement_requested, pinned, expires_at, status,
      scheduled_for, published_at, attachment_path, attachment_content_type,
      attachment_size_bytes, client_request_id
    )
    VALUES (
      p_society_id, auth.uid(), auth.uid(), btrim(p_title), btrim(p_body),
      btrim(p_title_hi), btrim(p_body_hi), p_audience,
      p_acknowledgement_requested, p_pinned, p_expires_at, next_status,
      p_scheduled_for, NULL, attachment->>'path',
      attachment->>'content_type', (attachment->>'size_bytes')::integer,
      p_client_request_id
    )
    RETURNING * INTO notice_row;
  ELSE
    UPDATE public.notices
    SET title = btrim(p_title),
        body = btrim(p_body),
        title_hi = btrim(p_title_hi),
        body_hi = btrim(p_body_hi),
        audience = p_audience,
        acknowledgement_requested = p_acknowledgement_requested,
        pinned = p_pinned,
        expires_at = p_expires_at,
        status = next_status,
        scheduled_for = p_scheduled_for,
        attachment_path = attachment->>'path',
        attachment_content_type = attachment->>'content_type',
        attachment_size_bytes = (attachment->>'size_bytes')::integer
    WHERE society_id = p_society_id
      AND id = p_notice_id
    RETURNING * INTO notice_row;
    DELETE FROM public.notice_blocks
    WHERE society_id = p_society_id
      AND notice_id = p_notice_id;
  END IF;
  INSERT INTO public.notice_blocks (society_id, notice_id, block_id)
  SELECT DISTINCT p_society_id, notice_row.id, block_id
  FROM pg_catalog.unnest(COALESCE(p_block_ids, ARRAY[]::uuid[])) AS block_id;
  PERFORM private.core_toolkit_audit(
    p_society_id,
    CASE WHEN p_notice_id IS NULL
      THEN 'notice.draft_create' ELSE 'notice.draft_update' END,
    'notice',
    notice_row.id::text,
    NULL,
    pg_catalog.jsonb_build_object(
      'status', next_status, 'scheduled_for', p_scheduled_for
    ),
    p_request_trace
  );
  RETURN private.notice_json(notice_row);
END;
$$;

REVOKE ALL ON FUNCTION private.notice_draft_save_record(
  uuid, uuid, text, text, text, text, text, uuid[], boolean, timestamptz,
  jsonb, timestamptz, boolean, timestamptz, uuid, text, text
) FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.notice_draft_save(
  p_society_id uuid,
  p_notice_id uuid,
  p_title text,
  p_body text,
  p_audience text,
  p_block_ids uuid[],
  p_pinned boolean,
  p_expires_at timestamptz,
  p_attachment jsonb,
  p_scheduled_for timestamptz,
  p_expected_updated_at timestamptz,
  p_client_request_id uuid,
  p_request_trace text,
  p_post_mode text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  existing public.notices;
BEGIN
  IF p_notice_id IS NOT NULL THEN
    SELECT * INTO existing
    FROM public.notices
    WHERE society_id = p_society_id
      AND id = p_notice_id;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'The notice was not found.' USING ERRCODE = 'P0002';
    END IF;
  END IF;
  RETURN private.notice_draft_save_record(
    p_society_id, p_notice_id, p_title, p_body, existing.title_hi,
    existing.body_hi, p_audience, p_block_ids, p_pinned, p_expires_at,
    p_attachment, p_scheduled_for,
    COALESCE(existing.acknowledgement_requested, false),
    p_expected_updated_at, p_client_request_id, p_request_trace, p_post_mode
  );
END;
$$;

CREATE FUNCTION public.notice_draft_save(
  p_society_id uuid,
  p_notice_id uuid,
  p_title text,
  p_body text,
  p_title_hi text,
  p_body_hi text,
  p_audience text,
  p_block_ids uuid[],
  p_pinned boolean,
  p_expires_at timestamptz,
  p_attachment jsonb,
  p_scheduled_for timestamptz,
  p_acknowledgement_requested boolean,
  p_expected_updated_at timestamptz,
  p_client_request_id uuid,
  p_request_trace text,
  p_post_mode text
)
RETURNS jsonb
LANGUAGE sql
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT private.notice_draft_save_record(
    p_society_id, p_notice_id, p_title, p_body, p_title_hi, p_body_hi,
    p_audience, p_block_ids, p_pinned, p_expires_at, p_attachment,
    p_scheduled_for, p_acknowledgement_requested, p_expected_updated_at,
    p_client_request_id, p_request_trace, p_post_mode
  )
$$;

REVOKE ALL ON FUNCTION public.notice_draft_save(
  uuid, uuid, text, text, text, uuid[], boolean, timestamptz, jsonb,
  timestamptz, timestamptz, uuid, text, text
) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.notice_draft_save(
  uuid, uuid, text, text, text, uuid[], boolean, timestamptz, jsonb,
  timestamptz, timestamptz, uuid, text, text
) TO authenticated;
REVOKE ALL ON FUNCTION public.notice_draft_save(
  uuid, uuid, text, text, text, text, text, uuid[], boolean, timestamptz,
  jsonb, timestamptz, boolean, timestamptz, uuid, text, text
) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.notice_draft_save(
  uuid, uuid, text, text, text, text, text, uuid[], boolean, timestamptz,
  jsonb, timestamptz, boolean, timestamptz, uuid, text, text
) TO authenticated;
