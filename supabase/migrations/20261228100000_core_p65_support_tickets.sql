-- P65 support tickets: private local state, Zoho delivery state and retention.
ALTER TABLE public.societies
  ADD COLUMN support_ticket_visibility text NOT NULL DEFAULT 'private',
  ADD CONSTRAINT societies_support_ticket_visibility_check
    CHECK (support_ticket_visibility IN ('private', 'summary', 'full'));

CREATE TABLE public.platform_support_settings (
  id smallint PRIMARY KEY DEFAULT 1,
  tickets_paused boolean NOT NULL DEFAULT true,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid REFERENCES public.profiles (id) ON DELETE RESTRICT,
  CONSTRAINT platform_support_settings_singleton_check CHECK (id = 1)
);

INSERT INTO public.platform_support_settings (id) VALUES (1);

CREATE TABLE public.support_tickets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  society_id uuid NOT NULL REFERENCES public.societies (id) ON DELETE RESTRICT,
  created_by uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  for_user_id uuid REFERENCES public.profiles (id) ON DELETE RESTRICT,
  raised_for_guard boolean NOT NULL DEFAULT false,
  category text NOT NULL,
  subject text NOT NULL,
  description text NOT NULL,
  context jsonb NOT NULL DEFAULT '{}'::jsonb,
  status text NOT NULL DEFAULT 'sending',
  zoho_ticket_id text,
  zoho_number text,
  zoho_contact_id text,
  send_attempts integer NOT NULL DEFAULT 0,
  last_error text,
  last_send_attempt_at timestamptz,
  send_claim_token uuid,
  send_claimed_at timestamptz,
  last_synced_at timestamptz,
  closed_at timestamptz,
  client_request_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT support_tickets_society_id_id_key UNIQUE (society_id, id),
  CONSTRAINT support_tickets_category_check
    CHECK (category IN ('bug', 'how_to', 'access', 'suggestion', 'other')),
  CONSTRAINT support_tickets_subject_check
    CHECK (
      subject = btrim(subject)
      AND char_length(subject) BETWEEN 1 AND 120
    ),
  CONSTRAINT support_tickets_description_check
    CHECK (
      description = btrim(description)
      AND char_length(description) BETWEEN 1 AND 4000
    ),
  CONSTRAINT support_tickets_context_check
    CHECK (
      jsonb_typeof(context) = 'object'
      AND (context - ARRAY[
        'screen', 'module', 'app_version', 'browser', 'reference_id', 'role'
      ]::text[]) = '{}'::jsonb
    ),
  CONSTRAINT support_tickets_status_check
    CHECK (status IN ('sending', 'not_sent', 'failed', 'open', 'on_hold', 'closed')),
  CONSTRAINT support_tickets_recipient_check
    CHECK (
      (for_user_id IS NULL OR for_user_id <> created_by)
      AND NOT (raised_for_guard AND for_user_id IS NOT NULL)
    ),
  CONSTRAINT support_tickets_zoho_pair_check
    CHECK (
      (zoho_ticket_id IS NULL AND zoho_number IS NULL)
      OR (
        zoho_ticket_id IS NOT NULL
        AND zoho_number IS NOT NULL
        AND char_length(btrim(zoho_ticket_id)) BETWEEN 1 AND 128
        AND char_length(btrim(zoho_number)) BETWEEN 1 AND 64
      )
    ),
  CONSTRAINT support_tickets_attempts_check
    CHECK (send_attempts >= 0 AND send_attempts <= 1000),
  CONSTRAINT support_tickets_error_check
    CHECK (last_error IS NULL OR char_length(last_error) BETWEEN 1 AND 160),
  CONSTRAINT support_tickets_claim_check
    CHECK (
      (send_claim_token IS NULL AND send_claimed_at IS NULL)
      OR (send_claim_token IS NOT NULL AND send_claimed_at IS NOT NULL)
    ),
  CONSTRAINT support_tickets_closed_at_check
    CHECK ((status = 'closed') = (closed_at IS NOT NULL)),
  CONSTRAINT support_tickets_created_by_client_request_key
    UNIQUE (created_by, client_request_id)
);

CREATE UNIQUE INDEX support_tickets_zoho_ticket_id_key
  ON public.support_tickets (zoho_ticket_id)
  WHERE zoho_ticket_id IS NOT NULL;
CREATE UNIQUE INDEX support_tickets_zoho_number_key
  ON public.support_tickets (zoho_number)
  WHERE zoho_number IS NOT NULL;
CREATE INDEX support_tickets_society_created_idx
  ON public.support_tickets (society_id, created_at DESC);
CREATE INDEX support_tickets_created_by_created_idx
  ON public.support_tickets (created_by, created_at DESC);
CREATE INDEX support_tickets_for_user_created_idx
  ON public.support_tickets (for_user_id, created_at DESC)
  WHERE for_user_id IS NOT NULL;
CREATE INDEX support_tickets_pending_send_idx
  ON public.support_tickets (created_at, last_send_attempt_at)
  WHERE status IN ('sending', 'not_sent', 'failed');
CREATE INDEX support_tickets_refresh_idx
  ON public.support_tickets (last_synced_at, updated_at)
  WHERE status IN ('open', 'on_hold');

CREATE TRIGGER support_tickets_set_updated_at
  BEFORE UPDATE ON public.support_tickets
  FOR EACH ROW EXECUTE FUNCTION private.set_updated_at();

CREATE TABLE public.support_ticket_files (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_id uuid NOT NULL,
  society_id uuid NOT NULL,
  path text NOT NULL,
  content_type text NOT NULL,
  size_bytes integer NOT NULL,
  zoho_attachment_id text,
  zoho_uploaded_at timestamptz,
  deleted_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT support_ticket_files_ticket_same_society_fkey
    FOREIGN KEY (society_id, ticket_id)
    REFERENCES public.support_tickets (society_id, id) ON DELETE CASCADE,
  CONSTRAINT support_ticket_files_path_check
    CHECK (char_length(path) BETWEEN 1 AND 500),
  CONSTRAINT support_ticket_files_content_type_check
    CHECK (content_type IN ('image/jpeg', 'image/png')),
  CONSTRAINT support_ticket_files_size_check
    CHECK (size_bytes BETWEEN 1 AND 5242880),
  CONSTRAINT support_ticket_files_zoho_state_check
    CHECK (
      (zoho_attachment_id IS NULL AND zoho_uploaded_at IS NULL)
      OR (
        zoho_attachment_id IS NOT NULL
        AND char_length(btrim(zoho_attachment_id)) BETWEEN 1 AND 128
        AND zoho_uploaded_at IS NOT NULL
      )
    ),
  CONSTRAINT support_ticket_files_path_key UNIQUE (path)
);

CREATE INDEX support_ticket_files_ticket_idx
  ON public.support_ticket_files (ticket_id, created_at);
CREATE INDEX support_ticket_files_society_ticket_idx
  ON public.support_ticket_files (society_id, ticket_id);
CREATE INDEX support_ticket_files_deleted_retention_idx
  ON public.support_ticket_files (deleted_at, created_at);
CREATE INDEX platform_support_settings_updated_by_idx
  ON public.platform_support_settings (updated_by)
  WHERE updated_by IS NOT NULL;

CREATE TABLE private.zoho_daily_credits (
  quota_date date PRIMARY KEY,
  used_credits integer NOT NULL DEFAULT 0 CHECK (used_credits >= 0),
  alerted_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE private.support_sync_cursor (
  id smallint PRIMARY KEY DEFAULT 1,
  last_modified_at timestamptz NOT NULL DEFAULT now(),
  overlap_seconds integer NOT NULL DEFAULT 120,
  page_limit integer NOT NULL DEFAULT 20,
  next_from integer NOT NULL DEFAULT 0,
  query_through_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT support_sync_cursor_singleton_check CHECK (id = 1),
  CONSTRAINT support_sync_cursor_overlap_check
    CHECK (overlap_seconds BETWEEN 0 AND 3600),
  CONSTRAINT support_sync_cursor_page_limit_check
    CHECK (page_limit BETWEEN 1 AND 20),
  CONSTRAINT support_sync_cursor_page_offset_check
    CHECK (next_from >= 0)
);

INSERT INTO private.support_sync_cursor (id) VALUES (1);

CREATE TABLE private.support_erasure_retries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  provider_contact_id text NOT NULL,
  action text NOT NULL DEFAULT 'delete_contact',
  status text NOT NULL DEFAULT 'pending',
  attempts integer NOT NULL DEFAULT 0,
  available_at timestamptz NOT NULL DEFAULT now(),
  claimed_at timestamptz,
  claim_token uuid,
  completed_at timestamptz,
  last_error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT support_erasure_retries_provider_contact_check
    CHECK (char_length(btrim(provider_contact_id)) BETWEEN 1 AND 256),
  CONSTRAINT support_erasure_retries_action_check
    CHECK (action = 'delete_contact'),
  CONSTRAINT support_erasure_retries_status_check
    CHECK (status IN ('pending', 'in_progress', 'completed')),
  CONSTRAINT support_erasure_retries_attempts_check
    CHECK (attempts >= 0 AND attempts <= 1000),
  CONSTRAINT support_erasure_retries_claim_check
    CHECK (
      (status = 'in_progress' AND claimed_at IS NOT NULL AND claim_token IS NOT NULL)
      OR (status <> 'in_progress' AND claimed_at IS NULL AND claim_token IS NULL)
    ),
  CONSTRAINT support_erasure_retries_completion_check
    CHECK ((status = 'completed') = (completed_at IS NOT NULL)),
  CONSTRAINT support_erasure_retries_error_check
    CHECK (last_error IS NULL OR char_length(last_error) BETWEEN 1 AND 160),
  CONSTRAINT support_erasure_retries_provider_action_key
    UNIQUE (provider_contact_id, action)
);

CREATE INDEX support_erasure_retries_claim_idx
  ON private.support_erasure_retries (status, available_at, created_at);

ALTER TABLE public.platform_support_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.support_tickets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.support_ticket_files ENABLE ROW LEVEL SECURITY;
ALTER TABLE private.zoho_daily_credits ENABLE ROW LEVEL SECURITY;
ALTER TABLE private.support_sync_cursor ENABLE ROW LEVEL SECURITY;
ALTER TABLE private.support_erasure_retries ENABLE ROW LEVEL SECURITY;

CREATE FUNCTION private.support_ticket_can_read(
  p_ticket public.support_tickets
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT COALESCE(
    private.is_developer()
    OR (
      private.is_member(p_ticket.society_id)
      AND (
        p_ticket.created_by = auth.uid()
        OR p_ticket.for_user_id = auth.uid()
        OR (
          private.has_role(
            p_ticket.society_id, ARRAY['admin', 'committee']::text[]
          )
          AND EXISTS (
            SELECT 1
            FROM public.societies AS society
            WHERE society.id = p_ticket.society_id
              AND society.support_ticket_visibility = 'full'
          )
        )
      )
    ),
    false
  )
$$;

CREATE FUNCTION private.support_file_path_is_valid(
  p_society_id uuid,
  p_uploader_id uuid,
  p_path text
)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
SET search_path = ''
AS $$
  SELECT
    p_society_id IS NOT NULL
    AND p_uploader_id IS NOT NULL
    AND p_path IS NOT NULL
    AND p_path ~* (
      '^' || p_society_id::text || '/support/' || p_uploader_id::text ||
      '/[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-' ||
      '[89ab][0-9a-f]{3}-[0-9a-f]{12}\.(jpg|png)$'
    )
$$;

CREATE FUNCTION private.support_file_read_allowed(p_path text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT
    private.is_developer()
    OR EXISTS (
      SELECT 1
      FROM public.support_ticket_files AS ticket_file
      JOIN public.support_tickets AS ticket
        ON ticket.id = ticket_file.ticket_id
       AND ticket.society_id = ticket_file.society_id
      WHERE ticket_file.path = p_path
        AND ticket_file.deleted_at IS NULL
        AND private.support_ticket_can_read(ticket)
    )
    OR (
      pg_catalog.split_part(p_path, '/', 3) = auth.uid()::text
      AND private.has_role(
        private.file_society_id(p_path),
        ARRAY['resident', 'hk_supervisor', 'committee', 'admin']::text[]
      )
    )
$$;

CREATE FUNCTION private.support_ticket_file_cap()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  file_count integer;
BEGIN
  PERFORM 1
  FROM public.support_tickets AS ticket
  WHERE ticket.id = NEW.ticket_id
    AND ticket.society_id = NEW.society_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'The support ticket was not found.'
      USING ERRCODE = 'P0002';
  END IF;

  SELECT count(*)::integer INTO file_count
  FROM public.support_ticket_files AS ticket_file
  WHERE ticket_file.ticket_id = NEW.ticket_id
    AND ticket_file.deleted_at IS NULL;
  IF file_count >= 3 THEN
    RAISE EXCEPTION 'A support ticket can have at most three screenshots.'
      USING ERRCODE = '54000';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER support_ticket_files_cap
  BEFORE INSERT ON public.support_ticket_files
  FOR EACH ROW EXECUTE FUNCTION private.support_ticket_file_cap();

CREATE POLICY platform_support_settings_no_direct_access
  ON public.platform_support_settings FOR ALL TO authenticated
  USING (false) WITH CHECK (false);

CREATE POLICY support_tickets_full_read
  ON public.support_tickets FOR SELECT TO authenticated
  USING (private.support_ticket_can_read(support_tickets));

CREATE POLICY support_ticket_files_full_read
  ON public.support_ticket_files FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.support_tickets AS ticket
      WHERE ticket.id = support_ticket_files.ticket_id
        AND ticket.society_id = support_ticket_files.society_id
        AND private.support_ticket_can_read(ticket)
    )
  );

REVOKE ALL ON TABLE
  public.platform_support_settings,
  public.support_tickets,
  public.support_ticket_files,
  private.zoho_daily_credits,
  private.support_sync_cursor,
  private.support_erasure_retries
FROM PUBLIC, anon, authenticated, service_role;

GRANT SELECT ON TABLE public.support_tickets, public.support_ticket_files
  TO authenticated;

INSERT INTO storage.buckets (
  id, name, public, file_size_limit, allowed_mime_types
)
VALUES (
  'support-files',
  'support-files',
  false,
  5242880,
  ARRAY['image/jpeg', 'image/png']
);

CREATE POLICY support_files_uploader_insert
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'support-files'
    AND private.support_file_path_is_valid(
      private.file_society_id(name),
      (SELECT auth.uid()),
      name
    )
    AND owner = (SELECT auth.uid())
    AND private.has_role(
      private.file_society_id(name),
      ARRAY['resident', 'hk_supervisor', 'committee', 'admin']::text[]
    )
  );

CREATE POLICY support_files_owner_or_ticket_read
  ON storage.objects FOR SELECT TO authenticated
  USING (
    bucket_id = 'support-files'
    AND private.support_file_path_is_valid(
      private.file_society_id(name),
      CASE
        WHEN pg_catalog.split_part(name, '/', 3) ~*
          '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'
        THEN pg_catalog.split_part(name, '/', 3)::uuid
        ELSE NULL
      END,
      name
    )
    AND private.support_file_read_allowed(name)
  );

CREATE POLICY support_files_uploader_delete
  ON storage.objects FOR DELETE TO authenticated
  USING (
    bucket_id = 'support-files'
    AND pg_catalog.split_part(name, '/', 3) = (SELECT auth.uid())::text
    AND owner = (SELECT auth.uid())
    AND NOT EXISTS (
      SELECT 1
      FROM public.support_ticket_files AS ticket_file
      WHERE ticket_file.path = name
        AND ticket_file.deleted_at IS NULL
    )
  );

CREATE VIEW public.support_ticket_society_summaries
WITH (security_barrier = true)
AS
SELECT
  ticket.society_id,
  ticket.zoho_number AS ticket_number,
  ticket.category,
  ticket.status,
  ticket.created_at,
  ticket.updated_at
FROM public.support_tickets AS ticket;

REVOKE ALL ON TABLE public.support_ticket_society_summaries
  FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION public.support_ticket_create(
  p_society_id uuid,
  p_category text,
  p_subject text,
  p_description text,
  p_context jsonb,
  p_file_paths text[],
  p_for_user_id uuid,
  p_raise_for_guard boolean,
  p_client_request_id uuid
)
RETURNS public.support_tickets
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  current_user_id uuid := (SELECT auth.uid());
  existing_row public.support_tickets;
  new_row public.support_tickets;
  quota_user_id uuid;
  quota_day date := (now() AT TIME ZONE 'Asia/Kolkata')::date;
  quota_day_start timestamptz;
  uploaded_path text;
  uploaded_metadata jsonb;
  uploaded_content_type text;
  uploaded_size numeric;
BEGIN
  IF current_user_id IS NULL
    OR NOT private.has_role(
      p_society_id,
      ARRAY['resident', 'hk_supervisor', 'committee', 'admin']::text[]
    )
    OR NOT EXISTS (
      SELECT 1
      FROM public.profiles AS profile
      WHERE profile.id = current_user_id
        AND profile.status = 'active'
    )
    OR NOT EXISTS (
      SELECT 1
      FROM public.societies AS society
      WHERE society.id = p_society_id
        AND society.status IN ('trial', 'active')
    )
  THEN
    RAISE EXCEPTION 'Support ticket creation is not allowed.'
      USING ERRCODE = '42501';
  END IF;

  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(
      'support:idempotency:' || current_user_id::text || ':' ||
      COALESCE(p_client_request_id::text, ''),
      0
    )
  );
  SELECT * INTO existing_row
  FROM public.support_tickets AS ticket
  WHERE ticket.created_by = current_user_id
    AND ticket.client_request_id = p_client_request_id;
  IF FOUND THEN
    RETURN existing_row;
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.platform_support_settings AS settings
    WHERE settings.id = 1 AND settings.tickets_paused
  ) THEN
    RAISE EXCEPTION 'Support ticket creation is paused.'
      USING ERRCODE = '42501';
  END IF;

  IF p_client_request_id IS NULL
    OR p_category NOT IN ('bug', 'how_to', 'access', 'suggestion', 'other')
    OR p_subject IS NULL
    OR char_length(btrim(p_subject)) NOT BETWEEN 1 AND 120
    OR p_subject <> btrim(p_subject)
    OR p_description IS NULL
    OR char_length(btrim(p_description)) NOT BETWEEN 1 AND 4000
    OR p_description <> btrim(p_description)
    OR pg_catalog.jsonb_typeof(COALESCE(p_context, '{}'::jsonb)) <> 'object'
    OR NOT (
      COALESCE(p_context, '{}'::jsonb) ?& ARRAY[
        'screen', 'app_version', 'browser', 'role'
      ]::text[]
    )
    OR (
      COALESCE(p_context, '{}'::jsonb) - ARRAY[
        'screen', 'module', 'app_version', 'browser', 'reference_id', 'role'
      ]::text[]
    ) <> '{}'::jsonb
    OR p_file_paths IS NULL
    OR pg_catalog.cardinality(p_file_paths) > 3
    OR pg_catalog.cardinality(p_file_paths)
      <> pg_catalog.cardinality(ARRAY(SELECT DISTINCT value FROM unnest(p_file_paths) AS value))
    OR p_raise_for_guard IS NULL
  THEN
    RAISE EXCEPTION 'The support ticket details are invalid.'
      USING ERRCODE = '22023';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM pg_catalog.jsonb_each(COALESCE(p_context, '{}'::jsonb)) AS item
    WHERE (
        item.key IN ('module', 'reference_id')
        AND item.value <> 'null'::jsonb
        AND pg_catalog.jsonb_typeof(item.value) <> 'string'
      )
      OR (
        item.key NOT IN ('module', 'reference_id')
        AND pg_catalog.jsonb_typeof(item.value) <> 'string'
      )
      OR char_length(btrim(COALESCE(item.value #>> '{}', ''))) > 500
  ) THEN
    RAISE EXCEPTION 'The support ticket context is invalid.'
      USING ERRCODE = '22023';
  END IF;

  IF p_for_user_id IS NOT NULL OR p_raise_for_guard THEN
    IF NOT private.has_role(
      p_society_id, ARRAY['admin', 'committee']::text[]
    ) THEN
      RAISE EXCEPTION 'Only an admin or committee member can raise a ticket for another person.'
        USING ERRCODE = '42501';
    END IF;
    IF p_raise_for_guard AND p_for_user_id IS NOT NULL THEN
      RAISE EXCEPTION 'A guard ticket cannot name a beneficiary.'
        USING ERRCODE = '22023';
    END IF;
  END IF;

  IF p_for_user_id IS NOT NULL THEN
    IF p_for_user_id = current_user_id
      OR NOT EXISTS (
        SELECT 1
        FROM public.profiles AS profile
        JOIN public.memberships AS membership
          ON membership.user_id = profile.id
         AND membership.society_id = p_society_id
        WHERE profile.id = p_for_user_id
          AND profile.status = 'active'
          AND membership.status = 'active'
          AND membership.roles && ARRAY['resident', 'hk_supervisor']::text[]
      )
    THEN
      RAISE EXCEPTION 'The selected support beneficiary is unavailable.'
        USING ERRCODE = '42501';
    END IF;
  END IF;

  quota_user_id := COALESCE(p_for_user_id, current_user_id);
  quota_day_start := quota_day::timestamp AT TIME ZONE 'Asia/Kolkata';
  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(
      'support:quota:society:' || p_society_id::text || ':' || quota_day::text,
      0
    )
  );
  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(
      'support:quota:user:' || quota_user_id::text || ':' || quota_day::text,
      0
    )
  );

  IF (
    SELECT count(*)
    FROM public.support_tickets AS ticket
    WHERE ticket.society_id = p_society_id
      AND ticket.created_at >= quota_day_start
      AND ticket.created_at < quota_day_start + interval '1 day'
  ) >= 20
  THEN
    RAISE EXCEPTION 'A society can create at most 20 support tickets a day.'
      USING ERRCODE = '54000';
  END IF;

  IF (
    SELECT count(*)
    FROM public.support_tickets AS ticket
    WHERE COALESCE(ticket.for_user_id, ticket.created_by) = quota_user_id
      AND ticket.created_at >= quota_day_start
      AND ticket.created_at < quota_day_start + interval '1 day'
  ) >= 5
  THEN
    RAISE EXCEPTION 'A person can create at most 5 support tickets a day.'
      USING ERRCODE = '54000';
  END IF;

  INSERT INTO public.support_tickets (
    society_id,
    created_by,
    for_user_id,
    raised_for_guard,
    category,
    subject,
    description,
    context,
    client_request_id
  )
  VALUES (
    p_society_id,
    current_user_id,
    p_for_user_id,
    p_raise_for_guard,
    p_category,
    p_subject,
    p_description,
    COALESCE(p_context, '{}'::jsonb),
    p_client_request_id
  )
  RETURNING * INTO new_row;

  IF p_for_user_id IS NOT NULL THEN
    PERFORM private.create_notification(
      p_society_id,
      p_for_user_id,
      'support_ticket',
      'Support ticket raised for you',
      (
        SELECT COALESCE(profile.full_name, 'A society manager') ||
          ' raised a Homeish support ticket for you.'
        FROM public.profiles AS profile
        WHERE profile.id = current_user_id
      ),
      'support_ticket',
      new_row.id,
      p_client_request_id::text
    );
  END IF;

  FOREACH uploaded_path IN ARRAY p_file_paths
  LOOP
    IF NOT private.support_file_path_is_valid(
      p_society_id, current_user_id, uploaded_path
    ) THEN
      RAISE EXCEPTION 'A support screenshot path is invalid.'
        USING ERRCODE = '22023';
    END IF;

    SELECT object.metadata INTO uploaded_metadata
    FROM storage.objects AS object
    WHERE object.bucket_id = 'support-files'
      AND object.name = uploaded_path
      AND object.owner = current_user_id;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'A support screenshot is not available.'
        USING ERRCODE = '42501';
    END IF;

    uploaded_content_type := uploaded_metadata ->> 'mimetype';
    IF COALESCE(uploaded_metadata ->> 'size', '') !~ '^[0-9]{1,8}$' THEN
      RAISE EXCEPTION 'A support screenshot has invalid metadata.'
        USING ERRCODE = '22023';
    END IF;
    uploaded_size := (uploaded_metadata ->> 'size')::numeric;
    IF uploaded_size NOT BETWEEN 1 AND 5242880
      OR NOT (
        (uploaded_content_type = 'image/jpeg' AND right(uploaded_path, 4) = '.jpg')
        OR (uploaded_content_type = 'image/png' AND right(uploaded_path, 4) = '.png')
      )
    THEN
      RAISE EXCEPTION 'A support screenshot type or size is invalid.'
        USING ERRCODE = '22023';
    END IF;

    INSERT INTO public.support_ticket_files (
      ticket_id, society_id, path, content_type, size_bytes
    )
    VALUES (
      new_row.id, p_society_id, uploaded_path,
      uploaded_content_type, uploaded_size::integer
    );
  END LOOP;

  RETURN new_row;
END;
$$;

CREATE FUNCTION public.support_tickets_my_list(p_society_id uuid)
RETURNS SETOF public.support_tickets
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT private.is_member(p_society_id) THEN
    RAISE EXCEPTION 'Society membership is required.'
      USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
  SELECT ticket.*
  FROM public.support_tickets AS ticket
  WHERE ticket.society_id = p_society_id
    AND (
      ticket.created_by = (SELECT auth.uid())
      OR ticket.for_user_id = (SELECT auth.uid())
    )
  ORDER BY ticket.created_at DESC;
END;
$$;

CREATE FUNCTION public.support_ticket_beneficiaries(p_society_id uuid)
RETURNS TABLE (
  id uuid,
  full_name text,
  role text,
  unit_label text
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT private.has_role(
    p_society_id, ARRAY['admin', 'committee']::text[]
  ) THEN
    RAISE EXCEPTION 'Society leadership access is required.'
      USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  SELECT DISTINCT
    profile.id,
    profile.full_name,
    CASE
      WHEN membership.roles @> ARRAY['resident']::text[] THEN 'resident'
      ELSE 'hk_supervisor'
    END,
    CASE
      WHEN count(occupancy.unit_id) OVER (PARTITION BY profile.id) > 1
        THEN 'Multiple units'
      ELSE min(unit.number) OVER (PARTITION BY profile.id)
    END
  FROM public.profiles AS profile
  JOIN public.memberships AS membership
    ON membership.user_id = profile.id
   AND membership.society_id = p_society_id
   AND membership.status = 'active'
  LEFT JOIN public.unit_occupants AS occupancy
    ON occupancy.membership_id = membership.id
   AND occupancy.society_id = p_society_id
   AND occupancy.status = 'active'
  LEFT JOIN public.units AS unit
    ON unit.id = occupancy.unit_id
   AND unit.society_id = p_society_id
   AND unit.active
  WHERE profile.status = 'active'
    AND membership.roles && ARRAY['resident', 'hk_supervisor']::text[]
  ORDER BY profile.full_name, profile.id;
END;
$$;

CREATE FUNCTION public.support_ticket_workspace(p_society_id uuid)
RETURNS TABLE (
  email text,
  full_name text,
  support_ticket_visibility text,
  tickets_paused boolean,
  can_raise_for boolean
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT private.has_role(
    p_society_id,
    ARRAY['resident', 'hk_supervisor', 'committee', 'admin']::text[]
  ) THEN
    RAISE EXCEPTION 'Support ticket access is not allowed.'
      USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
  SELECT
    profile.email::text,
    profile.full_name,
    society.support_ticket_visibility,
    settings.tickets_paused,
    private.has_role(p_society_id, ARRAY['admin', 'committee']::text[])
  FROM public.profiles AS profile
  JOIN public.societies AS society ON society.id = p_society_id
  JOIN public.platform_support_settings AS settings ON settings.id = 1
  WHERE profile.id = auth.uid()
    AND profile.status = 'active';
END;
$$;

CREATE FUNCTION public.support_ticket_get(
  p_society_id uuid,
  p_ticket_id uuid
)
RETURNS public.support_tickets
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  result public.support_tickets;
BEGIN
  SELECT ticket.* INTO result
  FROM public.support_tickets AS ticket
  WHERE ticket.society_id = p_society_id
    AND ticket.id = p_ticket_id;
  IF NOT FOUND OR NOT private.support_ticket_can_read(result) THEN
    RAISE EXCEPTION 'The support ticket is unavailable.'
      USING ERRCODE = '42501';
  END IF;
  RETURN result;
END;
$$;

CREATE FUNCTION public.support_tickets_society_summary(p_society_id uuid)
RETURNS TABLE (
  ticket_number text,
  category text,
  status text,
  created_at timestamptz,
  updated_at timestamptz
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT private.has_role(
    p_society_id, ARRAY['admin', 'committee']::text[]
  ) THEN
    RAISE EXCEPTION 'Society leadership access is required.'
      USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (
    SELECT 1
    FROM public.societies AS society
    WHERE society.id = p_society_id
      AND society.support_ticket_visibility IN ('summary', 'full')
  ) THEN
    RAISE EXCEPTION 'Society support ticket visibility is private.'
      USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  SELECT
    summary.ticket_number,
    summary.category,
    summary.status,
    summary.created_at,
    summary.updated_at
  FROM public.support_ticket_society_summaries AS summary
  WHERE summary.society_id = p_society_id
  ORDER BY summary.created_at DESC;
END;
$$;

CREATE FUNCTION public.support_tickets_society_full(p_society_id uuid)
RETURNS SETOF public.support_tickets
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT private.has_role(
    p_society_id, ARRAY['admin', 'committee']::text[]
  ) THEN
    RAISE EXCEPTION 'Society leadership access is required.'
      USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (
    SELECT 1
    FROM public.societies AS society
    WHERE society.id = p_society_id
      AND society.support_ticket_visibility = 'full'
  ) THEN
    RAISE EXCEPTION 'Full society support ticket visibility is required.'
      USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
  SELECT ticket.*
  FROM public.support_tickets AS ticket
  WHERE ticket.society_id = p_society_id
  ORDER BY ticket.created_at DESC;
END;
$$;

CREATE FUNCTION public.support_ticket_files_list(
  p_society_id uuid,
  p_ticket_id uuid
)
RETURNS SETOF public.support_ticket_files
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  result public.support_tickets;
BEGIN
  SELECT ticket.* INTO result
  FROM public.support_tickets AS ticket
  WHERE ticket.society_id = p_society_id
    AND ticket.id = p_ticket_id;
  IF NOT FOUND OR NOT private.support_ticket_can_read(result) THEN
    RAISE EXCEPTION 'The support ticket is unavailable.'
      USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
  SELECT ticket_file.*
  FROM public.support_ticket_files AS ticket_file
  WHERE ticket_file.ticket_id = p_ticket_id
    AND ticket_file.society_id = p_society_id
    AND ticket_file.deleted_at IS NULL
  ORDER BY ticket_file.created_at;
END;
$$;

CREATE FUNCTION public.support_ticket_file_access(p_path text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT COALESCE(private.support_file_read_allowed(p_path), false)
$$;

CREATE FUNCTION public.support_tickets_send_due(
  p_limit integer DEFAULT 50
)
RETURNS SETOF public.support_tickets
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF auth.role() <> 'service_role' THEN
    RAISE EXCEPTION 'Service role required.'
      USING ERRCODE = '42501';
  END IF;
  IF p_limit NOT BETWEEN 1 AND 200 THEN
    RAISE EXCEPTION 'The support send limit is invalid.'
      USING ERRCODE = '22023';
  END IF;

  RETURN QUERY
  SELECT ticket.*
  FROM public.support_tickets AS ticket
  WHERE ticket.created_at > now() - interval '72 hours'
    AND (
      (ticket.status = 'sending' AND ticket.send_claimed_at IS NULL)
      OR (
        ticket.status = 'not_sent'
        AND (
          ticket.last_send_attempt_at IS NULL
          OR ticket.last_send_attempt_at <= now() - interval '10 minutes'
        )
        AND (
          ticket.send_claimed_at IS NULL
          OR ticket.send_claimed_at <= now() - interval '15 minutes'
        )
      )
    )
  ORDER BY ticket.last_send_attempt_at NULLS FIRST, ticket.created_at
  LIMIT p_limit;
END;
$$;

CREATE FUNCTION public.support_tickets_expire_failed()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  affected integer;
BEGIN
  IF auth.role() <> 'service_role' THEN
    RAISE EXCEPTION 'Service role required.'
      USING ERRCODE = '42501';
  END IF;
  UPDATE public.support_tickets AS ticket
  SET status = 'failed',
      last_error = 'SEND_WINDOW_EXPIRED',
      send_claim_token = NULL,
      send_claimed_at = NULL
  WHERE ticket.created_at <= now() - interval '72 hours'
    AND ticket.status IN ('sending', 'not_sent');
  GET DIAGNOSTICS affected = ROW_COUNT;
  RETURN affected;
END;
$$;

CREATE FUNCTION public.support_ticket_send_claim(
  p_ticket_id uuid,
  p_claim_token uuid,
  p_force boolean DEFAULT false
)
RETURNS public.support_tickets
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  result public.support_tickets;
BEGIN
  IF auth.role() <> 'service_role' THEN
    RAISE EXCEPTION 'Service role required.'
      USING ERRCODE = '42501';
  END IF;
  IF p_ticket_id IS NULL OR p_claim_token IS NULL THEN
    RAISE EXCEPTION 'A support send claim is invalid.'
      USING ERRCODE = '22023';
  END IF;

  UPDATE public.support_tickets AS ticket
  SET
    status = 'sending',
    send_attempts = ticket.send_attempts + 1,
    last_send_attempt_at = now(),
    send_claim_token = p_claim_token,
    send_claimed_at = now()
  WHERE ticket.id = p_ticket_id
    AND ticket.created_at > now() - interval '72 hours'
    AND (
      p_force
      OR (
        ticket.status = 'sending'
        AND (
          ticket.send_claimed_at IS NULL
          OR ticket.send_claimed_at <= now() - interval '15 minutes'
        )
      )
      OR (
        ticket.status = 'not_sent'
        AND (
          ticket.last_send_attempt_at IS NULL
          OR ticket.last_send_attempt_at <= now() - interval '10 minutes'
        )
        AND (
          ticket.send_claimed_at IS NULL
          OR ticket.send_claimed_at <= now() - interval '15 minutes'
        )
      )
    )
  RETURNING * INTO result;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'The support ticket cannot be claimed.'
      USING ERRCODE = '55P03';
  END IF;
  RETURN result;
END;
$$;

CREATE FUNCTION public.support_ticket_send_complete(
  p_ticket_id uuid,
  p_claim_token uuid,
  p_zoho_ticket_id text,
  p_zoho_number text,
  p_zoho_contact_id text
)
RETURNS public.support_tickets
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  result public.support_tickets;
BEGIN
  IF auth.role() <> 'service_role' THEN
    RAISE EXCEPTION 'Service role required.'
      USING ERRCODE = '42501';
  END IF;
  IF p_ticket_id IS NULL OR p_claim_token IS NULL
    OR p_zoho_ticket_id IS NULL
    OR char_length(btrim(p_zoho_ticket_id)) NOT BETWEEN 1 AND 128
    OR p_zoho_number IS NULL
    OR char_length(btrim(p_zoho_number)) NOT BETWEEN 1 AND 64
    OR (
      p_zoho_contact_id IS NOT NULL
      AND char_length(btrim(p_zoho_contact_id)) NOT BETWEEN 1 AND 256
    )
  THEN
    RAISE EXCEPTION 'The support send completion is invalid.'
      USING ERRCODE = '22023';
  END IF;

  UPDATE public.support_tickets AS ticket
  SET
    status = 'open',
    zoho_ticket_id = btrim(p_zoho_ticket_id),
    zoho_number = btrim(p_zoho_number),
    zoho_contact_id = NULLIF(btrim(p_zoho_contact_id), ''),
    last_error = NULL,
    send_claim_token = NULL,
    send_claimed_at = NULL,
    last_synced_at = now()
  WHERE ticket.id = p_ticket_id
    AND ticket.status = 'sending'
    AND ticket.send_claim_token = p_claim_token
  RETURNING * INTO result;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'The support send claim is no longer valid.'
      USING ERRCODE = '55P03';
  END IF;
  RETURN result;
END;
$$;

CREATE FUNCTION public.support_ticket_send_fail(
  p_ticket_id uuid,
  p_claim_token uuid,
  p_error_code text
)
RETURNS public.support_tickets
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  result public.support_tickets;
BEGIN
  IF auth.role() <> 'service_role' THEN
    RAISE EXCEPTION 'Service role required.'
      USING ERRCODE = '42501';
  END IF;
  IF p_error_code IS NULL
    OR char_length(btrim(p_error_code)) NOT BETWEEN 1 AND 160
    OR p_error_code <> upper(p_error_code)
  THEN
    RAISE EXCEPTION 'The support send error is invalid.'
      USING ERRCODE = '22023';
  END IF;

  UPDATE public.support_tickets AS ticket
  SET
    status = CASE
      WHEN ticket.created_at > now() - interval '72 hours' THEN 'not_sent'
      ELSE 'failed'
    END,
    last_error = btrim(p_error_code),
    send_claim_token = NULL,
    send_claimed_at = NULL
  WHERE ticket.id = p_ticket_id
    AND ticket.status = 'sending'
    AND ticket.send_claim_token = p_claim_token
  RETURNING * INTO result;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'The support send claim is no longer valid.'
      USING ERRCODE = '55P03';
  END IF;
  RETURN result;
END;
$$;

CREATE FUNCTION public.support_ticket_sync_status(
  p_ticket_id uuid,
  p_status text,
  p_modified_at timestamptz DEFAULT now()
)
RETURNS public.support_tickets
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  result public.support_tickets;
BEGIN
  IF auth.role() <> 'service_role' THEN
    RAISE EXCEPTION 'Service role required.'
      USING ERRCODE = '42501';
  END IF;
  IF p_status NOT IN ('open', 'on_hold', 'closed') OR p_modified_at IS NULL THEN
    RAISE EXCEPTION 'The Zoho support status is invalid.'
      USING ERRCODE = '22023';
  END IF;

  UPDATE public.support_tickets AS ticket
  SET
    status = p_status,
    last_synced_at = now(),
    closed_at = CASE WHEN p_status = 'closed' THEN COALESCE(ticket.closed_at, p_modified_at) ELSE NULL END,
    updated_at = GREATEST(ticket.updated_at, p_modified_at, now())
  WHERE ticket.id = p_ticket_id
    AND ticket.status IN ('open', 'on_hold')
    AND ticket.zoho_ticket_id IS NOT NULL
  RETURNING * INTO result;
  IF NOT FOUND THEN
    SELECT ticket.* INTO result
    FROM public.support_tickets AS ticket
    WHERE ticket.id = p_ticket_id;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'The support ticket was not found.'
        USING ERRCODE = 'P0002';
    END IF;
  END IF;
  RETURN result;
END;
$$;

CREATE FUNCTION public.support_ticket_provider_get(p_ticket_id uuid)
RETURNS public.support_tickets
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  result public.support_tickets;
BEGIN
  IF auth.role() <> 'service_role' THEN
    RAISE EXCEPTION 'Service role required.'
      USING ERRCODE = '42501';
  END IF;
  SELECT ticket.* INTO result
  FROM public.support_tickets AS ticket
  WHERE ticket.id = p_ticket_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'The support ticket was not found.'
      USING ERRCODE = 'P0002';
  END IF;
  RETURN result;
END;
$$;

CREATE FUNCTION public.support_ticket_file_mark_uploaded(
  p_ticket_id uuid,
  p_path text,
  p_zoho_attachment_id text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF auth.role() <> 'service_role' THEN
    RAISE EXCEPTION 'Service role required.'
      USING ERRCODE = '42501';
  END IF;
  IF p_zoho_attachment_id IS NULL
    OR char_length(btrim(p_zoho_attachment_id)) NOT BETWEEN 1 AND 128
  THEN
    RAISE EXCEPTION 'The Zoho attachment identifier is invalid.'
      USING ERRCODE = '22023';
  END IF;

  UPDATE public.support_ticket_files
  SET zoho_attachment_id = btrim(p_zoho_attachment_id),
      zoho_uploaded_at = now()
  WHERE ticket_id = p_ticket_id
    AND path = p_path
    AND deleted_at IS NULL;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'The support screenshot was not found.'
      USING ERRCODE = 'P0002';
  END IF;
END;
$$;

CREATE FUNCTION public.support_sync_cursor_get()
RETURNS TABLE (
  last_modified_at timestamptz,
  query_from timestamptz,
  from_offset integer,
  query_through_at timestamptz,
  overlap_seconds integer,
  page_limit integer,
  updated_at timestamptz
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF auth.role() <> 'service_role' THEN
    RAISE EXCEPTION 'Service role required.'
      USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
  SELECT
    cursor.last_modified_at,
    cursor.last_modified_at
      - pg_catalog.make_interval(secs => cursor.overlap_seconds),
    cursor.next_from,
    cursor.query_through_at,
    cursor.overlap_seconds,
    cursor.page_limit,
    cursor.updated_at
  FROM private.support_sync_cursor AS cursor
  WHERE cursor.id = 1;
END;
$$;

CREATE FUNCTION public.support_sync_cursor_advance(
  p_modified_at timestamptz,
  p_next_from integer,
  p_complete boolean
)
RETURNS private.support_sync_cursor
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  result private.support_sync_cursor;
BEGIN
  IF auth.role() <> 'service_role' THEN
    RAISE EXCEPTION 'Service role required.'
      USING ERRCODE = '42501';
  END IF;
  IF p_modified_at IS NULL
    OR p_next_from IS NULL
    OR p_next_from < 0
    OR p_complete IS NULL
  THEN
    RAISE EXCEPTION 'A Zoho modified time is required.'
      USING ERRCODE = '22023';
  END IF;

  SELECT cursor.* INTO result
  FROM private.support_sync_cursor AS cursor
  WHERE cursor.id = 1
  FOR UPDATE;
  UPDATE private.support_sync_cursor
  SET last_modified_at = CASE
        WHEN p_complete THEN GREATEST(last_modified_at, p_modified_at)
        ELSE last_modified_at
      END,
      next_from = CASE WHEN p_complete THEN 0 ELSE p_next_from END,
      query_through_at = CASE WHEN p_complete THEN NULL ELSE p_modified_at END,
      updated_at = now()
  WHERE id = 1
  RETURNING * INTO result;
  RETURN result;
END;
$$;

CREATE FUNCTION public.support_zoho_credit_status(p_daily_limit integer)
RETURNS TABLE (
  quota_date date,
  used_credits integer,
  may_refresh boolean
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  current_day date := (now() AT TIME ZONE 'Asia/Kolkata')::date;
BEGIN
  IF auth.role() <> 'service_role' THEN
    RAISE EXCEPTION 'Service role required.'
      USING ERRCODE = '42501';
  END IF;
  IF p_daily_limit NOT BETWEEN 1 AND 1000000 THEN
    RAISE EXCEPTION 'The Zoho credit allowance is invalid.'
      USING ERRCODE = '22023';
  END IF;
  RETURN QUERY
  SELECT
    current_day,
    COALESCE(credits.used_credits, 0),
    COALESCE(credits.used_credits, 0)
      < pg_catalog.ceil(p_daily_limit * 0.8)::integer
  FROM (SELECT 1) AS seed
  LEFT JOIN private.zoho_daily_credits AS credits
    ON credits.quota_date = current_day;
END;
$$;

CREATE FUNCTION public.support_zoho_credit_record(
  p_credits integer,
  p_daily_limit integer
)
RETURNS TABLE (
  quota_date date,
  used_credits integer,
  may_refresh boolean,
  threshold_crossed boolean
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  current_day date := (now() AT TIME ZONE 'Asia/Kolkata')::date;
  credit_row private.zoho_daily_credits;
  threshold integer;
BEGIN
  IF auth.role() <> 'service_role' THEN
    RAISE EXCEPTION 'Service role required.'
      USING ERRCODE = '42501';
  END IF;
  IF p_credits NOT BETWEEN 1 AND 100000
    OR p_daily_limit NOT BETWEEN 1 AND 1000000
  THEN
    RAISE EXCEPTION 'The Zoho credit arguments are invalid.'
      USING ERRCODE = '22023';
  END IF;

  threshold := pg_catalog.ceil(p_daily_limit * 0.8)::integer;
  INSERT INTO private.zoho_daily_credits AS credits (quota_date, used_credits)
  VALUES (current_day, p_credits)
  ON CONFLICT ON CONSTRAINT zoho_daily_credits_pkey DO UPDATE
  SET used_credits = credits.used_credits + p_credits,
      updated_at = now()
  RETURNING * INTO credit_row;

  RETURN QUERY
  SELECT
    credit_row.quota_date,
    credit_row.used_credits,
    credit_row.used_credits < threshold,
    credit_row.used_credits >= threshold AND credit_row.alerted_at IS NULL;

  UPDATE private.zoho_daily_credits AS credits
  SET alerted_at = now(),
      updated_at = now()
  WHERE credits.quota_date = current_day
    AND credits.used_credits >= threshold
    AND credits.alerted_at IS NULL;
END;
$$;

CREATE FUNCTION public.support_ticket_retention_files_list(p_today date)
RETURNS TABLE(bucket text, path text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  retention_day timestamptz;
BEGIN
  IF auth.role() <> 'service_role' THEN
    RAISE EXCEPTION 'Service role required.'
      USING ERRCODE = '42501';
  END IF;
  IF p_today IS NULL THEN
    RAISE EXCEPTION 'A retention date is required.'
      USING ERRCODE = '22023';
  END IF;
  retention_day := p_today::timestamp AT TIME ZONE 'Asia/Kolkata';

  RETURN QUERY
  SELECT 'support-files'::text, object.name
  FROM storage.objects AS object
  WHERE object.bucket_id = 'support-files'
    AND object.created_at < retention_day - interval '24 hours'
    AND NOT EXISTS (
      SELECT 1
      FROM public.support_ticket_files AS ticket_file
      WHERE ticket_file.path = object.name
    )
  UNION ALL
  SELECT 'support-files'::text, ticket_file.path
  FROM public.support_ticket_files AS ticket_file
  JOIN public.support_tickets AS ticket
    ON ticket.id = ticket_file.ticket_id
   AND ticket.society_id = ticket_file.society_id
  WHERE ticket_file.deleted_at IS NULL
    AND COALESCE(ticket.closed_at, ticket.updated_at)
      < retention_day - interval '90 days'
    AND EXISTS (
      SELECT 1
      FROM storage.objects AS object
      WHERE object.bucket_id = 'support-files'
        AND object.name = ticket_file.path
    );
END;
$$;

CREATE FUNCTION public.support_ticket_retention_run(p_today date)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  retention_day timestamptz;
  file_count integer := 0;
  ticket_count integer := 0;
BEGIN
  IF auth.role() <> 'service_role' THEN
    RAISE EXCEPTION 'Service role required.'
      USING ERRCODE = '42501';
  END IF;
  IF p_today IS NULL THEN
    RAISE EXCEPTION 'A retention date is required.'
      USING ERRCODE = '22023';
  END IF;
  retention_day := p_today::timestamp AT TIME ZONE 'Asia/Kolkata';

  UPDATE public.support_ticket_files AS ticket_file
  SET deleted_at = now()
  WHERE ticket_file.deleted_at IS NULL
    AND EXISTS (
      SELECT 1
      FROM public.support_tickets AS ticket
      WHERE ticket.id = ticket_file.ticket_id
        AND ticket.society_id = ticket_file.society_id
        AND COALESCE(ticket.closed_at, ticket.updated_at)
          < retention_day - interval '90 days'
    )
    AND NOT EXISTS (
      SELECT 1
      FROM storage.objects AS object
      WHERE object.bucket_id = 'support-files'
        AND object.name = ticket_file.path
    );
  GET DIAGNOSTICS file_count = ROW_COUNT;

  DELETE FROM public.support_tickets AS ticket
  WHERE COALESCE(ticket.closed_at, ticket.updated_at)
      < retention_day - interval '2 years'
    AND NOT EXISTS (
      SELECT 1
      FROM public.support_ticket_files AS ticket_file
      WHERE ticket_file.ticket_id = ticket.id
        AND ticket_file.deleted_at IS NULL
    );
  GET DIAGNOSTICS ticket_count = ROW_COUNT;

  RETURN pg_catalog.jsonb_build_object(
    'filesMarkedDeleted', file_count,
    'ticketsDeleted', ticket_count
  );
END;
$$;

CREATE FUNCTION public.support_ticket_erasure_files_list(p_user_id uuid)
RETURNS TABLE(path text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF auth.role() <> 'service_role' THEN
    RAISE EXCEPTION 'Service role required.'
      USING ERRCODE = '42501';
  END IF;
  IF p_user_id IS NULL THEN
    RAISE EXCEPTION 'A support erasure user is required.'
      USING ERRCODE = '22023';
  END IF;

  RETURN QUERY
  SELECT ticket_file.path
  FROM public.support_ticket_files AS ticket_file
  JOIN public.support_tickets AS ticket
    ON ticket.id = ticket_file.ticket_id
   AND ticket.society_id = ticket_file.society_id
  WHERE ticket_file.deleted_at IS NULL
    AND (ticket.created_by = p_user_id OR ticket.for_user_id = p_user_id);
END;
$$;

CREATE FUNCTION public.support_ticket_erasure_contacts(p_user_id uuid)
RETURNS TABLE(provider_contact_id text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF auth.role() <> 'service_role' THEN
    RAISE EXCEPTION 'Service role required.'
      USING ERRCODE = '42501';
  END IF;
  IF p_user_id IS NULL THEN
    RAISE EXCEPTION 'A support erasure user is required.'
      USING ERRCODE = '22023';
  END IF;
  RETURN QUERY
  SELECT DISTINCT ticket.zoho_contact_id
  FROM public.support_tickets AS ticket
  WHERE ticket.zoho_contact_id IS NOT NULL
    AND (ticket.created_by = p_user_id OR ticket.for_user_id = p_user_id);
END;
$$;

CREATE FUNCTION public.support_ticket_delivery_get(
  p_ticket_id uuid,
  p_claim_token uuid
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  result public.support_tickets;
  result_json jsonb;
BEGIN
  IF auth.role() <> 'service_role' THEN
    RAISE EXCEPTION 'Service role required.'
      USING ERRCODE = '42501';
  END IF;
  SELECT ticket.* INTO result
  FROM public.support_tickets AS ticket
  WHERE ticket.id = p_ticket_id
    AND ticket.status = 'sending'
    AND ticket.send_claim_token = p_claim_token;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'The support send claim is no longer valid.'
      USING ERRCODE = '55P03';
  END IF;

  SELECT pg_catalog.jsonb_build_object(
    'ticket', pg_catalog.to_jsonb(result),
    'societyName', society.name,
    'contactEmail', profile.email::text,
    'contactName', profile.full_name,
    'files', COALESCE((
      SELECT pg_catalog.jsonb_agg(
        pg_catalog.jsonb_build_object(
          'id', ticket_file.id,
          'path', ticket_file.path,
          'contentType', ticket_file.content_type,
          'sizeBytes', ticket_file.size_bytes
        )
        ORDER BY ticket_file.created_at
      )
      FROM public.support_ticket_files AS ticket_file
      WHERE ticket_file.ticket_id = result.id
        AND ticket_file.deleted_at IS NULL
    ), '[]'::jsonb)
  )
  INTO result_json
  FROM public.societies AS society
  JOIN public.profiles AS profile
    ON profile.id = COALESCE(result.for_user_id, result.created_by)
  WHERE society.id = result.society_id;
  RETURN result_json;
END;
$$;

CREATE FUNCTION public.support_ticket_erasure_prepare(
  p_user_id uuid,
  p_provider_contact_id text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  ticket_count integer := 0;
  retry_id uuid;
BEGIN
  IF auth.role() <> 'service_role' THEN
    RAISE EXCEPTION 'Service role required.'
      USING ERRCODE = '42501';
  END IF;
  IF p_user_id IS NULL
    OR (
      p_provider_contact_id IS NOT NULL
      AND char_length(btrim(p_provider_contact_id)) NOT BETWEEN 1 AND 256
    )
  THEN
    RAISE EXCEPTION 'The support erasure arguments are invalid.'
      USING ERRCODE = '22023';
  END IF;

  UPDATE public.support_tickets AS ticket
  SET subject = '[Anonymized]',
       description = '[Anonymized]',
       context = '{}'::jsonb
  WHERE (ticket.created_by = p_user_id OR ticket.for_user_id = p_user_id)
    AND (
      ticket.subject IS DISTINCT FROM '[Anonymized]'
      OR ticket.description IS DISTINCT FROM '[Anonymized]'
      OR ticket.context <> '{}'::jsonb
    );
  GET DIAGNOSTICS ticket_count = ROW_COUNT;

  IF p_provider_contact_id IS NOT NULL THEN
    INSERT INTO private.support_erasure_retries (
      provider_contact_id, action
    )
    VALUES (btrim(p_provider_contact_id), 'delete_contact')
    ON CONFLICT (provider_contact_id, action) DO UPDATE
      SET status = CASE
            WHEN support_erasure_retries.status = 'completed' THEN 'completed'
            ELSE 'pending'
          END,
          available_at = LEAST(support_erasure_retries.available_at, now()),
          updated_at = now()
    RETURNING id INTO retry_id;
  END IF;

  RETURN pg_catalog.jsonb_build_object(
    'ticketsAnonymized', ticket_count,
    'contactDeletionQueued', retry_id IS NOT NULL
  );
END;
$$;

CREATE FUNCTION public.support_ticket_erasure_files_complete(p_paths text[])
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  file_count integer;
BEGIN
  IF auth.role() <> 'service_role' THEN
    RAISE EXCEPTION 'Service role required.'
      USING ERRCODE = '42501';
  END IF;
  IF p_paths IS NULL THEN
    RAISE EXCEPTION 'Support erasure paths are required.'
      USING ERRCODE = '22023';
  END IF;

  UPDATE public.support_ticket_files AS ticket_file
  SET deleted_at = now()
  WHERE ticket_file.path = ANY (p_paths)
    AND ticket_file.deleted_at IS NULL
    AND NOT EXISTS (
      SELECT 1
      FROM storage.objects AS object
      WHERE object.bucket_id = 'support-files'
        AND object.name = ticket_file.path
    );
  GET DIAGNOSTICS file_count = ROW_COUNT;
  RETURN file_count;
END;
$$;

CREATE FUNCTION public.support_erasure_claim(p_claim_token uuid)
RETURNS TABLE (
  id uuid,
  provider_contact_id text,
  action text
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  result_row private.support_erasure_retries;
BEGIN
  IF auth.role() <> 'service_role' THEN
    RAISE EXCEPTION 'Service role required.'
      USING ERRCODE = '42501';
  END IF;
  IF p_claim_token IS NULL THEN
    RAISE EXCEPTION 'A support erasure claim token is required.'
      USING ERRCODE = '22023';
  END IF;

  SELECT retry.* INTO result_row
  FROM private.support_erasure_retries AS retry
  WHERE retry.available_at <= now()
    AND retry.status <> 'completed'
    AND (
      retry.status = 'pending'
      OR retry.claimed_at <= now() - interval '15 minutes'
    )
  ORDER BY retry.available_at, retry.created_at
  LIMIT 1
  FOR UPDATE SKIP LOCKED;
  IF NOT FOUND THEN
    RETURN;
  END IF;

  UPDATE private.support_erasure_retries AS retry
  SET status = 'in_progress',
      attempts = retry.attempts + 1,
      claimed_at = now(),
      claim_token = p_claim_token,
      updated_at = now()
  WHERE retry.id = result_row.id
  RETURNING retry.id, retry.provider_contact_id, retry.action
  INTO id, provider_contact_id, action;
  RETURN NEXT;
END;
$$;

CREATE FUNCTION public.support_erasure_complete(
  p_retry_id uuid,
  p_claim_token uuid
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF auth.role() <> 'service_role' THEN
    RAISE EXCEPTION 'Service role required.'
      USING ERRCODE = '42501';
  END IF;
  UPDATE private.support_erasure_retries AS retry
  SET status = 'completed',
      claimed_at = NULL,
      claim_token = NULL,
      completed_at = now(),
      last_error = NULL,
      updated_at = now()
  WHERE retry.id = p_retry_id
    AND retry.status = 'in_progress'
    AND retry.claim_token = p_claim_token;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'The support erasure claim is no longer valid.'
      USING ERRCODE = '55P03';
  END IF;
END;
$$;

CREATE FUNCTION public.support_erasure_fail(
  p_retry_id uuid,
  p_claim_token uuid,
  p_error_code text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF auth.role() <> 'service_role' THEN
    RAISE EXCEPTION 'Service role required.'
      USING ERRCODE = '42501';
  END IF;
  IF p_error_code IS NULL
    OR char_length(btrim(p_error_code)) NOT BETWEEN 1 AND 160
    OR p_error_code <> upper(p_error_code)
  THEN
    RAISE EXCEPTION 'The support erasure error is invalid.'
      USING ERRCODE = '22023';
  END IF;
  UPDATE private.support_erasure_retries AS retry
  SET status = 'pending',
      claimed_at = NULL,
      claim_token = NULL,
      available_at = now() + interval '1 hour',
      last_error = btrim(p_error_code),
      updated_at = now()
  WHERE retry.id = p_retry_id
    AND retry.status = 'in_progress'
    AND retry.claim_token = p_claim_token;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'The support erasure claim is no longer valid.'
      USING ERRCODE = '55P03';
  END IF;
END;
$$;

CREATE FUNCTION public.developer_support_tickets_list(
  p_society_id uuid DEFAULT NULL,
  p_status text DEFAULT NULL
)
RETURNS SETOF public.support_tickets
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT private.is_developer() THEN
    RAISE EXCEPTION 'Developer MFA access is required.'
      USING ERRCODE = '42501';
  END IF;
  IF p_status IS NOT NULL
    AND p_status NOT IN ('sending', 'not_sent', 'failed', 'open', 'on_hold', 'closed')
  THEN
    RAISE EXCEPTION 'The support status filter is invalid.'
      USING ERRCODE = '22023';
  END IF;
  RETURN QUERY
  SELECT ticket.*
  FROM public.support_tickets AS ticket
  WHERE (p_society_id IS NULL OR ticket.society_id = p_society_id)
    AND (p_status IS NULL OR ticket.status = p_status)
  ORDER BY ticket.updated_at DESC, ticket.id
  LIMIT 500;
END;
$$;

CREATE FUNCTION public.developer_support_ticket_retry(
  p_ticket_id uuid,
  p_request_id text
)
RETURNS public.support_tickets
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  before_row public.support_tickets;
  result public.support_tickets;
BEGIN
  IF NOT private.is_developer() THEN
    RAISE EXCEPTION 'Developer MFA access is required.'
      USING ERRCODE = '42501';
  END IF;
  IF p_request_id IS NULL OR char_length(p_request_id) NOT BETWEEN 1 AND 128 THEN
    RAISE EXCEPTION 'A request identifier is required.'
      USING ERRCODE = '22023';
  END IF;
  SELECT ticket.* INTO before_row
  FROM public.support_tickets AS ticket
  WHERE ticket.id = p_ticket_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'The support ticket was not found.'
      USING ERRCODE = 'P0002';
  END IF;

  UPDATE public.support_tickets
  SET status = 'not_sent',
      send_claim_token = NULL,
      send_claimed_at = NULL,
      last_send_attempt_at = NULL
  WHERE id = p_ticket_id
    AND status IN ('not_sent', 'failed', 'sending')
  RETURNING * INTO result;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'The support ticket cannot be retried.'
      USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.audit_logs (
    society_id, actor_id, actor_role, action, entity_type, entity_id,
    "before", "after", request_id
  )
  VALUES (
    result.society_id,
    auth.uid(),
    'developer',
    'support.ticket.retry',
    'support_ticket',
    result.id::text,
    jsonb_build_object('status', before_row.status),
    jsonb_build_object('status', result.status),
    p_request_id
  );
  RETURN result;
END;
$$;

CREATE FUNCTION public.developer_support_visibility_set(
  p_society_id uuid,
  p_visibility text,
  p_request_id text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  previous_visibility text;
BEGIN
  IF NOT private.is_developer() THEN
    RAISE EXCEPTION 'Developer MFA access is required.'
      USING ERRCODE = '42501';
  END IF;
  IF p_visibility NOT IN ('private', 'summary', 'full')
    OR p_request_id IS NULL
    OR char_length(p_request_id) NOT BETWEEN 1 AND 128
  THEN
    RAISE EXCEPTION 'The support visibility setting is invalid.'
      USING ERRCODE = '22023';
  END IF;

  SELECT society.support_ticket_visibility INTO previous_visibility
  FROM public.societies AS society
  WHERE society.id = p_society_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'The society was not found.'
      USING ERRCODE = 'P0002';
  END IF;

  UPDATE public.societies
  SET support_ticket_visibility = p_visibility,
      updated_by = auth.uid()
  WHERE id = p_society_id;

  IF previous_visibility IS DISTINCT FROM p_visibility THEN
    INSERT INTO public.audit_logs (
      society_id, actor_id, actor_role, action, entity_type, entity_id,
      "before", "after", request_id
    )
    VALUES (
      p_society_id,
      auth.uid(),
      'developer',
      'support.visibility.set',
      'society',
      p_society_id::text,
      jsonb_build_object('visibility', previous_visibility),
      jsonb_build_object('visibility', p_visibility),
      p_request_id
    );
  END IF;
END;
$$;

CREATE FUNCTION public.developer_support_settings_get()
RETURNS TABLE (
  tickets_paused boolean,
  updated_at timestamptz,
  updated_by uuid
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT private.is_developer() THEN
    RAISE EXCEPTION 'Developer MFA access is required.'
      USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
  SELECT settings.tickets_paused, settings.updated_at, settings.updated_by
  FROM public.platform_support_settings AS settings
  WHERE settings.id = 1;
END;
$$;

CREATE FUNCTION public.developer_support_visibility_get(p_society_id uuid)
RETURNS text
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  result text;
BEGIN
  IF NOT private.is_developer() THEN
    RAISE EXCEPTION 'Developer MFA access is required.'
      USING ERRCODE = '42501';
  END IF;
  SELECT society.support_ticket_visibility INTO result
  FROM public.societies AS society
  WHERE society.id = p_society_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'The society was not found.'
      USING ERRCODE = 'P0002';
  END IF;
  RETURN result;
END;
$$;

CREATE FUNCTION public.developer_support_paused_set(
  p_paused boolean,
  p_request_id text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  previous_paused boolean;
BEGIN
  IF NOT private.is_developer() THEN
    RAISE EXCEPTION 'Developer MFA access is required.'
      USING ERRCODE = '42501';
  END IF;
  IF p_paused IS NULL
    OR p_request_id IS NULL
    OR char_length(p_request_id) NOT BETWEEN 1 AND 128
  THEN
    RAISE EXCEPTION 'The support pause setting is invalid.'
      USING ERRCODE = '22023';
  END IF;

  SELECT settings.tickets_paused INTO previous_paused
  FROM public.platform_support_settings AS settings
  WHERE settings.id = 1
  FOR UPDATE;
  UPDATE public.platform_support_settings
  SET tickets_paused = p_paused,
      updated_at = now(),
      updated_by = auth.uid()
  WHERE id = 1;

  IF previous_paused IS DISTINCT FROM p_paused THEN
    INSERT INTO public.audit_logs (
      actor_id, actor_role, action, entity_type, entity_id,
      "before", "after", request_id
    )
    VALUES (
      auth.uid(),
      'developer',
      'support.paused.set',
      'platform_support_settings',
      '1',
      jsonb_build_object('paused', previous_paused),
      jsonb_build_object('paused', p_paused),
      p_request_id
    );
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION private.support_ticket_can_read(public.support_tickets)
  FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION private.support_file_path_is_valid(uuid, uuid, text)
  FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION private.support_file_read_allowed(text)
  FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION private.support_ticket_file_cap()
  FROM PUBLIC, anon, authenticated, service_role;

GRANT EXECUTE ON FUNCTION private.support_ticket_can_read(public.support_tickets)
  TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.support_file_path_is_valid(uuid, uuid, text)
  TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.support_file_read_allowed(text)
  TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.support_ticket_create(
  uuid, text, text, text, jsonb, text[], uuid, boolean, uuid
) FROM PUBLIC, anon, service_role;
REVOKE ALL ON FUNCTION public.support_tickets_my_list(uuid)
  FROM PUBLIC, anon, service_role;
REVOKE ALL ON FUNCTION public.support_ticket_beneficiaries(uuid)
  FROM PUBLIC, anon, service_role;
REVOKE ALL ON FUNCTION public.support_ticket_workspace(uuid)
  FROM PUBLIC, anon, service_role;
REVOKE ALL ON FUNCTION public.support_ticket_get(uuid, uuid)
  FROM PUBLIC, anon, service_role;
REVOKE ALL ON FUNCTION public.support_tickets_society_summary(uuid)
  FROM PUBLIC, anon, service_role;
REVOKE ALL ON FUNCTION public.support_tickets_society_full(uuid)
  FROM PUBLIC, anon, service_role;
REVOKE ALL ON FUNCTION public.support_ticket_files_list(uuid, uuid)
  FROM PUBLIC, anon, service_role;
REVOKE ALL ON FUNCTION public.support_ticket_file_access(text)
  FROM PUBLIC, anon, service_role;

REVOKE ALL ON FUNCTION public.support_tickets_send_due(integer)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.support_tickets_expire_failed()
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.support_ticket_send_claim(uuid, uuid, boolean)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.support_ticket_send_complete(
  uuid, uuid, text, text, text
)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.support_ticket_send_fail(uuid, uuid, text)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.support_ticket_sync_status(uuid, text, timestamptz)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.support_ticket_provider_get(uuid)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.support_ticket_file_mark_uploaded(uuid, text, text)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.support_sync_cursor_get()
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.support_sync_cursor_advance(
  timestamptz, integer, boolean
)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.support_zoho_credit_status(integer)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.support_zoho_credit_record(integer, integer)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.support_ticket_retention_files_list(date)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.support_ticket_retention_run(date)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.support_ticket_erasure_files_list(uuid)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.support_ticket_erasure_contacts(uuid)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.support_ticket_delivery_get(uuid, uuid)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.support_ticket_erasure_prepare(uuid, text)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.support_ticket_erasure_files_complete(text[])
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.support_erasure_claim(uuid)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.support_erasure_complete(uuid, uuid)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.support_erasure_fail(uuid, uuid, text)
  FROM PUBLIC, anon, authenticated, service_role;

REVOKE ALL ON FUNCTION public.developer_support_tickets_list(uuid, text)
  FROM PUBLIC, anon, service_role;
REVOKE ALL ON FUNCTION public.developer_support_ticket_retry(uuid, text)
  FROM PUBLIC, anon, service_role;
REVOKE ALL ON FUNCTION public.developer_support_visibility_set(uuid, text, text)
  FROM PUBLIC, anon, service_role;
REVOKE ALL ON FUNCTION public.developer_support_settings_get()
  FROM PUBLIC, anon, service_role;
REVOKE ALL ON FUNCTION public.developer_support_visibility_get(uuid)
  FROM PUBLIC, anon, service_role;
REVOKE ALL ON FUNCTION public.developer_support_paused_set(boolean, text)
  FROM PUBLIC, anon, service_role;

GRANT EXECUTE ON FUNCTION public.support_ticket_create(
  uuid, text, text, text, jsonb, text[], uuid, boolean, uuid
) TO authenticated;
GRANT EXECUTE ON FUNCTION public.support_tickets_my_list(uuid)
  TO authenticated;
GRANT EXECUTE ON FUNCTION public.support_ticket_beneficiaries(uuid)
  TO authenticated;
GRANT EXECUTE ON FUNCTION public.support_ticket_workspace(uuid)
  TO authenticated;
GRANT EXECUTE ON FUNCTION public.support_ticket_get(uuid, uuid)
  TO authenticated;
GRANT EXECUTE ON FUNCTION public.support_tickets_society_summary(uuid)
  TO authenticated;
GRANT EXECUTE ON FUNCTION public.support_tickets_society_full(uuid)
  TO authenticated;
GRANT EXECUTE ON FUNCTION public.support_ticket_files_list(uuid, uuid)
  TO authenticated;
GRANT EXECUTE ON FUNCTION public.support_ticket_file_access(text)
  TO authenticated;

GRANT EXECUTE ON FUNCTION public.support_tickets_send_due(integer)
  TO service_role;
GRANT EXECUTE ON FUNCTION public.support_tickets_expire_failed()
  TO service_role;
GRANT EXECUTE ON FUNCTION public.support_ticket_send_claim(uuid, uuid, boolean)
  TO service_role;
GRANT EXECUTE ON FUNCTION public.support_ticket_send_complete(
  uuid, uuid, text, text, text
)
  TO service_role;
GRANT EXECUTE ON FUNCTION public.support_ticket_send_fail(uuid, uuid, text)
  TO service_role;
GRANT EXECUTE ON FUNCTION public.support_ticket_sync_status(uuid, text, timestamptz)
  TO service_role;
GRANT EXECUTE ON FUNCTION public.support_ticket_provider_get(uuid)
  TO service_role;
GRANT EXECUTE ON FUNCTION public.support_ticket_file_mark_uploaded(uuid, text, text)
  TO service_role;
GRANT EXECUTE ON FUNCTION public.support_sync_cursor_get()
  TO service_role;
GRANT EXECUTE ON FUNCTION public.support_sync_cursor_advance(
  timestamptz, integer, boolean
)
  TO service_role;
GRANT EXECUTE ON FUNCTION public.support_zoho_credit_status(integer)
  TO service_role;
GRANT EXECUTE ON FUNCTION public.support_zoho_credit_record(integer, integer)
  TO service_role;
GRANT EXECUTE ON FUNCTION public.support_ticket_retention_files_list(date)
  TO service_role;
GRANT EXECUTE ON FUNCTION public.support_ticket_retention_run(date)
  TO service_role;
GRANT EXECUTE ON FUNCTION public.support_ticket_erasure_files_list(uuid)
  TO service_role;
GRANT EXECUTE ON FUNCTION public.support_ticket_erasure_contacts(uuid)
  TO service_role;
GRANT EXECUTE ON FUNCTION public.support_ticket_delivery_get(uuid, uuid)
  TO service_role;
GRANT EXECUTE ON FUNCTION public.support_ticket_erasure_prepare(uuid, text)
  TO service_role;
GRANT EXECUTE ON FUNCTION public.support_ticket_erasure_files_complete(text[])
  TO service_role;
GRANT EXECUTE ON FUNCTION public.support_erasure_claim(uuid)
  TO service_role;
GRANT EXECUTE ON FUNCTION public.support_erasure_complete(uuid, uuid)
  TO service_role;
GRANT EXECUTE ON FUNCTION public.support_erasure_fail(uuid, uuid, text)
  TO service_role;

GRANT EXECUTE ON FUNCTION public.developer_support_tickets_list(uuid, text)
  TO authenticated;
GRANT EXECUTE ON FUNCTION public.developer_support_ticket_retry(uuid, text)
  TO authenticated;
GRANT EXECUTE ON FUNCTION public.developer_support_visibility_set(uuid, text, text)
  TO authenticated;
GRANT EXECUTE ON FUNCTION public.developer_support_settings_get()
  TO authenticated;
GRANT EXECUTE ON FUNCTION public.developer_support_visibility_get(uuid)
  TO authenticated;
GRANT EXECUTE ON FUNCTION public.developer_support_paused_set(boolean, text)
  TO authenticated;
