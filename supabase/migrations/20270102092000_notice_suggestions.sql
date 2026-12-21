-- P72.5: private notice suggestions with a transactional per-day intake limit.
CREATE TABLE public.notice_suggestion_daily_counts (
  society_id uuid NOT NULL REFERENCES public.societies (id) ON DELETE RESTRICT,
  user_id uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  local_day date NOT NULL,
  request_count integer NOT NULL DEFAULT 0 CHECK (request_count BETWEEN 0 AND 5),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT notice_suggestion_daily_counts_pkey
    PRIMARY KEY (society_id, user_id, local_day)
);

CREATE TABLE public.notice_suggestions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  society_id uuid NOT NULL REFERENCES public.societies (id) ON DELETE RESTRICT,
  membership_id uuid NOT NULL,
  author_id uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  text text NOT NULL,
  status text NOT NULL DEFAULT 'new',
  closure_reason text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  closed_at timestamptz,
  client_request_id uuid NOT NULL,
  CONSTRAINT notice_suggestions_membership_same_society_fkey
    FOREIGN KEY (society_id, membership_id)
    REFERENCES public.memberships (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT notice_suggestions_text_check
    CHECK (text = btrim(text) AND char_length(text) BETWEEN 1 AND 1000),
  CONSTRAINT notice_suggestions_status_check
    CHECK (status IN ('new', 'under_review', 'answered', 'closed')),
  CONSTRAINT notice_suggestions_close_check CHECK (
    (status IN ('answered', 'closed')) = (closed_at IS NOT NULL)
    AND (status = 'closed') = (closure_reason IS NOT NULL)
  ),
  CONSTRAINT notice_suggestions_client_request_key
    UNIQUE (society_id, author_id, client_request_id),
  CONSTRAINT notice_suggestions_society_id_id_key UNIQUE (society_id, id)
);

CREATE INDEX notice_suggestions_queue_idx
  ON public.notice_suggestions (society_id, status, created_at, id);
CREATE INDEX notice_suggestions_author_idx
  ON public.notice_suggestions (society_id, author_id, created_at DESC);
CREATE INDEX notice_suggestions_membership_idx
  ON public.notice_suggestions (membership_id);

CREATE TRIGGER notice_suggestions_set_updated_at
  BEFORE UPDATE ON public.notice_suggestions
  FOR EACH ROW EXECUTE FUNCTION private.set_updated_at_and_actor();

ALTER TABLE public.notice_suggestion_daily_counts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notice_suggestions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.notice_suggestion_daily_counts
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON public.notice_suggestions
  FROM PUBLIC, anon, authenticated, service_role;
CREATE POLICY notice_suggestion_counts_no_direct_access
  ON public.notice_suggestion_daily_counts
  FOR ALL TO authenticated USING (false) WITH CHECK (false);
CREATE POLICY notice_suggestions_no_direct_access
  ON public.notice_suggestions
  FOR ALL TO authenticated USING (false) WITH CHECK (false);

CREATE FUNCTION private.notice_suggestion_can_participate(
  p_society_id uuid,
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
    FROM public.memberships AS membership
    JOIN public.unit_occupants AS occupant
      ON occupant.society_id = membership.society_id
      AND occupant.membership_id = membership.id
    WHERE membership.society_id = p_society_id
      AND membership.user_id = p_user_id
      AND membership.status = 'active'
      AND membership.roles @> ARRAY['resident']::text[]
      AND occupant.status = 'active'
  )
$$;

REVOKE ALL ON FUNCTION private.notice_suggestion_can_participate(uuid, uuid)
  FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION private.notice_suggestion_json(p_suggestion public.notice_suggestions)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT pg_catalog.jsonb_build_object(
    'id', p_suggestion.id,
    'text', p_suggestion.text,
    'status', p_suggestion.status,
    'closure_reason', CASE
      WHEN p_suggestion.author_id = (SELECT auth.uid())
        THEN NULL
      ELSE p_suggestion.closure_reason
    END,
    'created_at', p_suggestion.created_at,
    'updated_at', p_suggestion.updated_at,
    'closed_at', p_suggestion.closed_at
  )
$$;

REVOKE ALL ON FUNCTION private.notice_suggestion_json(public.notice_suggestions)
  FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION public.notice_suggestion_submit(
  p_society_id uuid,
  p_text text,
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
  membership_row public.memberships;
  counter public.notice_suggestion_daily_counts;
  suggestion_row public.notice_suggestions;
  business_day date := private.communication_today();
BEGIN
  IF current_user_id IS NULL
    OR NOT private.has_role(p_society_id, ARRAY['resident']::text[])
    OR NOT private.module_enabled(p_society_id, 'notice')
    OR NOT private.society_writable(p_society_id)
  THEN
    RAISE EXCEPTION 'Suggestion submission is not available.'
      USING ERRCODE = '42501';
  END IF;
  IF NOT private.notice_suggestion_can_participate(
    p_society_id, current_user_id
  ) THEN
    RAISE EXCEPTION 'Suggestion submission is not available.'
      USING ERRCODE = '42501';
  END IF;
  IF p_text IS NULL
    OR char_length(btrim(p_text)) NOT BETWEEN 1 AND 1000
    OR p_client_request_id IS NULL
  THEN
    RAISE EXCEPTION 'Enter a private suggestion of up to 1,000 characters.'
      USING ERRCODE = '22023';
  END IF;
  SELECT * INTO suggestion_row
  FROM public.notice_suggestions
  WHERE society_id = p_society_id
    AND author_id = current_user_id
    AND client_request_id = p_client_request_id;
  IF FOUND THEN
    IF suggestion_row.text IS DISTINCT FROM btrim(p_text) THEN
      RAISE EXCEPTION 'The retry changed the suggestion.'
        USING ERRCODE = '23505', HINT = 'invalid_state';
    END IF;
    RETURN private.notice_suggestion_json(suggestion_row);
  END IF;
  SELECT membership.* INTO membership_row
  FROM public.memberships AS membership
  WHERE membership.society_id = p_society_id
    AND membership.user_id = current_user_id
    AND membership.status = 'active'
    AND membership.roles @> ARRAY['resident']::text[]
  ORDER BY membership.id
  LIMIT 1
  FOR UPDATE;
  INSERT INTO public.notice_suggestion_daily_counts (
    society_id, user_id, local_day, request_count
  )
  VALUES (p_society_id, current_user_id, business_day, 0)
  ON CONFLICT (society_id, user_id, local_day) DO NOTHING;
  SELECT * INTO counter
  FROM public.notice_suggestion_daily_counts
  WHERE society_id = p_society_id
    AND user_id = current_user_id
    AND local_day = business_day
  FOR UPDATE;
  IF counter.request_count >= 5 THEN
    RAISE EXCEPTION 'Five suggestions have already been sent today.'
      USING ERRCODE = '54000';
  END IF;
  INSERT INTO public.notice_suggestions (
    society_id, membership_id, author_id, text, client_request_id
  )
  VALUES (
    p_society_id, membership_row.id, current_user_id,
    btrim(p_text), p_client_request_id
  )
  RETURNING * INTO suggestion_row;
  UPDATE public.notice_suggestion_daily_counts
  SET request_count = request_count + 1,
      updated_at = clock_timestamp()
  WHERE society_id = counter.society_id
    AND user_id = counter.user_id
    AND local_day = counter.local_day;
  INSERT INTO public.audit_logs (
    society_id, actor_id, actor_role, action, entity_type, entity_id, request_id
  )
  VALUES (
    p_society_id, current_user_id, 'resident',
    'notice.suggestion_submit', 'notice_suggestion', suggestion_row.id::text,
    p_request_trace
  );
  RETURN private.notice_suggestion_json(suggestion_row);
END;
$$;

REVOKE ALL ON FUNCTION public.notice_suggestion_submit(uuid, text, uuid, text)
  FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.notice_suggestion_submit(uuid, text, uuid, text)
  TO authenticated;

CREATE FUNCTION public.notice_suggestions_own(
  p_society_id uuid,
  p_limit integer DEFAULT 50
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  current_user_id uuid := auth.uid();
BEGIN
  IF current_user_id IS NULL
    OR NOT private.has_role(p_society_id, ARRAY['resident']::text[])
    OR NOT private.module_enabled(p_society_id, 'notice')
  THEN
    RAISE EXCEPTION 'Suggestion history is not available.'
      USING ERRCODE = '42501';
  END IF;
  IF NOT private.notice_suggestion_can_participate(
    p_society_id, current_user_id
  ) THEN
    RETURN '[]'::jsonb;
  END IF;
  IF p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 100 THEN
    RAISE EXCEPTION 'Choose a valid suggestion page size.'
      USING ERRCODE = '22023';
  END IF;
  RETURN COALESCE((
    SELECT pg_catalog.jsonb_agg(
      private.notice_suggestion_json(suggestion)
      ORDER BY suggestion.created_at DESC, suggestion.id DESC
    )
    FROM (
      SELECT *
      FROM public.notice_suggestions
      WHERE society_id = p_society_id
        AND author_id = current_user_id
      ORDER BY created_at DESC, id DESC
      LIMIT p_limit
    ) AS suggestion
  ), '[]'::jsonb);
END;
$$;

REVOKE ALL ON FUNCTION public.notice_suggestions_own(uuid, integer)
  FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.notice_suggestions_own(uuid, integer)
  TO authenticated;
