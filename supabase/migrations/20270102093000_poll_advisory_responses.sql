-- P72.8: optional non-binding response after an ordinary public poll.
CREATE TABLE public.poll_advisory_responses (
  society_id uuid NOT NULL REFERENCES public.societies (id) ON DELETE RESTRICT,
  vote_id uuid NOT NULL,
  text text NOT NULL,
  status text NOT NULL DEFAULT 'draft',
  drafted_by uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  released_by uuid REFERENCES public.profiles (id) ON DELETE RESTRICT,
  withdrawn_by uuid REFERENCES public.profiles (id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid REFERENCES public.profiles (id) ON DELETE RESTRICT,
  released_at timestamptz,
  withdrawn_at timestamptz,
  CONSTRAINT poll_advisory_responses_pkey PRIMARY KEY (society_id, vote_id),
  CONSTRAINT poll_advisory_responses_poll_same_society_fkey
    FOREIGN KEY (society_id, vote_id)
    REFERENCES public.poll_votes (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT poll_advisory_responses_text_check
    CHECK (text = btrim(text) AND char_length(text) BETWEEN 1 AND 1000),
  CONSTRAINT poll_advisory_responses_status_check
    CHECK (status IN ('draft', 'published', 'withdrawn')),
  CONSTRAINT poll_advisory_responses_release_check CHECK (
    (released_at IS NULL) = (released_by IS NULL)
    AND (status = 'draft') = (released_at IS NULL)
  ),
  CONSTRAINT poll_advisory_responses_withdraw_check CHECK (
    (withdrawn_at IS NULL) = (withdrawn_by IS NULL)
    AND (status <> 'withdrawn' OR withdrawn_at IS NOT NULL)
  )
);

CREATE INDEX poll_advisory_responses_drafter_idx
  ON public.poll_advisory_responses (society_id, drafted_by);
CREATE INDEX poll_advisory_responses_releaser_idx
  ON public.poll_advisory_responses (released_by) WHERE released_by IS NOT NULL;
CREATE TRIGGER poll_advisory_responses_set_updated_at
  BEFORE UPDATE ON public.poll_advisory_responses
  FOR EACH ROW EXECUTE FUNCTION private.set_updated_at_and_actor();

ALTER TABLE public.poll_advisory_responses ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.poll_advisory_responses
  FROM PUBLIC, anon, authenticated, service_role;
CREATE POLICY poll_advisory_responses_no_direct_access
  ON public.poll_advisory_responses
  FOR ALL TO authenticated USING (false) WITH CHECK (false);

CREATE FUNCTION private.poll_advisory_target(
  p_society_id uuid,
  p_vote_id uuid
)
RETURNS public.poll_votes
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  vote_row public.poll_votes;
BEGIN
  SELECT * INTO vote_row
  FROM public.poll_votes
  WHERE society_id = p_society_id
    AND id = p_vote_id
    AND status = 'completed'
    AND voting_type = 'public'
  FOR SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Only completed ordinary public polls accept a response.'
      USING ERRCODE = '23505', HINT = 'invalid_state';
  END IF;
  IF EXISTS (
    SELECT 1
    FROM public.major_works_consent_polls AS consent
    WHERE consent.society_id = p_society_id
      AND consent.poll_id = p_vote_id
  ) THEN
    RAISE EXCEPTION 'Consent polls do not accept advisory responses.'
      USING ERRCODE = '23505', HINT = 'invalid_state';
  END IF;
  RETURN vote_row;
END;
$$;

REVOKE ALL ON FUNCTION private.poll_advisory_target(uuid, uuid)
  FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION public.poll_advisory_response_save(
  p_society_id uuid,
  p_vote_id uuid,
  p_text text,
  p_expected_updated_at timestamptz,
  p_request_trace text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  response_row public.poll_advisory_responses;
BEGIN
  PERFORM private.poll_authorize(
    p_society_id, ARRAY['admin', 'committee']::text[], true
  );
  PERFORM private.poll_advisory_target(p_society_id, p_vote_id);
  IF p_text IS NULL OR char_length(btrim(p_text)) NOT BETWEEN 1 AND 1000 THEN
    RAISE EXCEPTION 'Enter an advisory response of up to 1,000 characters.'
      USING ERRCODE = '22023';
  END IF;
  SELECT * INTO response_row
  FROM public.poll_advisory_responses
  WHERE society_id = p_society_id AND vote_id = p_vote_id
  FOR UPDATE;
  IF FOUND AND response_row.status = 'published' THEN
    RAISE EXCEPTION 'Withdraw the published response before drafting again.'
      USING ERRCODE = '23505', HINT = 'invalid_state';
  END IF;
  IF FOUND AND (
    p_expected_updated_at IS NULL
    OR response_row.updated_at <> p_expected_updated_at
  ) THEN
    RAISE EXCEPTION 'The advisory response changed in another session.'
      USING ERRCODE = '23505', HINT = 'stale_record';
  END IF;
  INSERT INTO public.poll_advisory_responses (
    society_id, vote_id, text, status, drafted_by, updated_by
  )
  VALUES (
    p_society_id, p_vote_id, btrim(p_text), 'draft', auth.uid(), auth.uid()
  )
  ON CONFLICT (society_id, vote_id) DO UPDATE
  SET text = excluded.text,
      status = 'draft',
      drafted_by = auth.uid(),
      released_by = NULL,
      released_at = NULL,
      withdrawn_by = NULL,
      withdrawn_at = NULL
  RETURNING * INTO response_row;
  INSERT INTO public.audit_logs (
    society_id, actor_id, actor_role, action, entity_type, entity_id, request_id
  )
  VALUES (
    p_society_id, auth.uid(), private.notice_actor_role(p_society_id),
    'poll.advisory_response_save', 'poll_advisory_response',
    p_vote_id::text, p_request_trace
  );
  RETURN pg_catalog.jsonb_build_object(
    'vote_id', response_row.vote_id,
    'text', response_row.text,
    'status', response_row.status,
    'updated_at', response_row.updated_at,
    'released_at', response_row.released_at
  );
END;
$$;

CREATE FUNCTION public.poll_advisory_response_publish(
  p_society_id uuid,
  p_vote_id uuid,
  p_expected_updated_at timestamptz,
  p_request_trace text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  response_row public.poll_advisory_responses;
BEGIN
  PERFORM private.poll_authorize(p_society_id, ARRAY['admin']::text[], true);
  PERFORM private.poll_advisory_target(p_society_id, p_vote_id);
  SELECT * INTO response_row
  FROM public.poll_advisory_responses
  WHERE society_id = p_society_id AND vote_id = p_vote_id
  FOR UPDATE;
  IF NOT FOUND
    OR response_row.status <> 'draft'
    OR p_expected_updated_at IS NULL
    OR response_row.updated_at <> p_expected_updated_at
  THEN
    RAISE EXCEPTION 'Review the current advisory draft before publishing.'
      USING ERRCODE = '23505', HINT = 'stale_record';
  END IF;
  UPDATE public.poll_advisory_responses
  SET status = 'published',
      released_by = auth.uid(),
      released_at = clock_timestamp()
  WHERE society_id = p_society_id AND vote_id = p_vote_id
  RETURNING * INTO response_row;
  INSERT INTO public.audit_logs (
    society_id, actor_id, actor_role, action, entity_type, entity_id, request_id
  )
  VALUES (
    p_society_id, auth.uid(), 'admin', 'poll.advisory_response_publish',
    'poll_advisory_response', p_vote_id::text, p_request_trace
  );
  RETURN pg_catalog.jsonb_build_object(
    'vote_id', response_row.vote_id,
    'text', response_row.text,
    'status', response_row.status,
    'updated_at', response_row.updated_at,
    'released_at', response_row.released_at
  );
END;
$$;

CREATE FUNCTION public.poll_advisory_response_withdraw(
  p_society_id uuid,
  p_vote_id uuid,
  p_expected_updated_at timestamptz,
  p_request_trace text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  response_row public.poll_advisory_responses;
BEGIN
  PERFORM private.poll_authorize(p_society_id, ARRAY['admin']::text[], true);
  PERFORM private.poll_advisory_target(p_society_id, p_vote_id);
  SELECT * INTO response_row
  FROM public.poll_advisory_responses
  WHERE society_id = p_society_id AND vote_id = p_vote_id
  FOR UPDATE;
  IF NOT FOUND
    OR response_row.status <> 'published'
    OR p_expected_updated_at IS NULL
    OR response_row.updated_at <> p_expected_updated_at
  THEN
    RAISE EXCEPTION 'Review the current published response before withdrawing.'
      USING ERRCODE = '23505', HINT = 'stale_record';
  END IF;
  UPDATE public.poll_advisory_responses
  SET status = 'withdrawn',
      withdrawn_by = auth.uid(),
      withdrawn_at = clock_timestamp()
  WHERE society_id = p_society_id AND vote_id = p_vote_id
  RETURNING * INTO response_row;
  INSERT INTO public.audit_logs (
    society_id, actor_id, actor_role, action, entity_type, entity_id, request_id
  )
  VALUES (
    p_society_id, auth.uid(), 'admin', 'poll.advisory_response_withdraw',
    'poll_advisory_response', p_vote_id::text, p_request_trace
  );
  RETURN pg_catalog.jsonb_build_object(
    'vote_id', response_row.vote_id,
    'text', response_row.text,
    'status', response_row.status,
    'updated_at', response_row.updated_at,
    'released_at', response_row.released_at
  );
END;
$$;

CREATE FUNCTION public.poll_advisory_response_manager_get(
  p_society_id uuid,
  p_vote_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  response_row public.poll_advisory_responses;
BEGIN
  PERFORM private.poll_authorize(
    p_society_id, ARRAY['admin', 'committee']::text[], false
  );
  PERFORM private.poll_advisory_target(p_society_id, p_vote_id);
  SELECT * INTO response_row
  FROM public.poll_advisory_responses
  WHERE society_id = p_society_id AND vote_id = p_vote_id;
  RETURN CASE WHEN response_row.vote_id IS NULL THEN NULL ELSE
    pg_catalog.jsonb_build_object(
      'vote_id', response_row.vote_id,
      'text', response_row.text,
      'status', response_row.status,
      'updated_at', response_row.updated_at,
      'released_at', response_row.released_at
    ) END;
END;
$$;

CREATE FUNCTION public.poll_advisory_response_get(
  p_society_id uuid,
  p_vote_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  PERFORM public.poll_results_get(p_society_id, p_vote_id);
  RETURN (
    SELECT pg_catalog.jsonb_build_object(
      'vote_id', response.vote_id,
      'text', response.text,
      'status', response.status,
      'updated_at', response.updated_at,
      'released_at', response.released_at
    )
    FROM public.poll_advisory_responses AS response
    WHERE response.society_id = p_society_id
      AND response.vote_id = p_vote_id
      AND response.status = 'published'
  );
END;
$$;

REVOKE ALL ON FUNCTION
  public.poll_advisory_response_save(uuid, uuid, text, timestamptz, text),
  public.poll_advisory_response_publish(uuid, uuid, timestamptz, text),
  public.poll_advisory_response_withdraw(uuid, uuid, timestamptz, text),
  public.poll_advisory_response_manager_get(uuid, uuid),
  public.poll_advisory_response_get(uuid, uuid)
FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION
  public.poll_advisory_response_save(uuid, uuid, text, timestamptz, text),
  public.poll_advisory_response_publish(uuid, uuid, timestamptz, text),
  public.poll_advisory_response_withdraw(uuid, uuid, timestamptz, text),
  public.poll_advisory_response_manager_get(uuid, uuid),
  public.poll_advisory_response_get(uuid, uuid)
TO authenticated;
