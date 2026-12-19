-- P72.6: manager review, one private answer and a separately composed public outcome.
ALTER TABLE public.notice_suggestions
  ADD COLUMN public_outcome_notice_id uuid,
  ADD COLUMN updated_by uuid REFERENCES public.profiles (id) ON DELETE RESTRICT,
  ADD CONSTRAINT notice_suggestions_outcome_notice_same_society_fkey
    FOREIGN KEY (society_id, public_outcome_notice_id)
    REFERENCES public.notices (society_id, id) ON DELETE RESTRICT;

CREATE INDEX notice_suggestions_outcome_notice_idx
  ON public.notice_suggestions (public_outcome_notice_id)
  WHERE public_outcome_notice_id IS NOT NULL;

CREATE TABLE public.notice_suggestion_answers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  society_id uuid NOT NULL REFERENCES public.societies (id) ON DELETE RESTRICT,
  suggestion_id uuid NOT NULL,
  text text NOT NULL,
  status text NOT NULL DEFAULT 'draft',
  drafted_by uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  released_by uuid REFERENCES public.profiles (id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid REFERENCES public.profiles (id) ON DELETE RESTRICT,
  released_at timestamptz,
  CONSTRAINT notice_suggestion_answers_suggestion_same_society_fkey
    FOREIGN KEY (society_id, suggestion_id)
    REFERENCES public.notice_suggestions (society_id, id) ON DELETE CASCADE,
  CONSTRAINT notice_suggestion_answers_suggestion_key UNIQUE (society_id, suggestion_id),
  CONSTRAINT notice_suggestion_answers_text_check
    CHECK (text = btrim(text) AND char_length(text) BETWEEN 1 AND 1000),
  CONSTRAINT notice_suggestion_answers_status_check
    CHECK (status IN ('draft', 'released')),
  CONSTRAINT notice_suggestion_answers_release_check CHECK (
    (status = 'released')
      = (released_at IS NOT NULL AND released_by IS NOT NULL)
  )
);

CREATE INDEX notice_suggestion_answers_drafter_idx
  ON public.notice_suggestion_answers (society_id, drafted_by);
CREATE INDEX notice_suggestion_answers_releaser_idx
  ON public.notice_suggestion_answers (released_by)
  WHERE released_by IS NOT NULL;
CREATE TRIGGER notice_suggestion_answers_set_updated_at
  BEFORE UPDATE ON public.notice_suggestion_answers
  FOR EACH ROW EXECUTE FUNCTION private.set_updated_at_and_actor();

ALTER TABLE public.notice_suggestion_answers ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.notice_suggestion_answers
  FROM PUBLIC, anon, authenticated, service_role;
CREATE POLICY notice_suggestion_answers_no_direct_access
  ON public.notice_suggestion_answers
  FOR ALL TO authenticated USING (false) WITH CHECK (false);

CREATE OR REPLACE FUNCTION private.notice_suggestion_json(
  p_suggestion public.notice_suggestions
)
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
      WHEN p_suggestion.author_id = (SELECT auth.uid()) THEN NULL
      ELSE p_suggestion.closure_reason
    END,
    'answer', CASE
      WHEN p_suggestion.author_id = (SELECT auth.uid())
        AND answer.status = 'released'
        THEN pg_catalog.jsonb_build_object(
          'id', answer.id,
          'text', answer.text,
          'released_at', answer.released_at
        )
      ELSE NULL
    END,
    'draft_answer', CASE
      WHEN private.has_role(
        p_suggestion.society_id, ARRAY['admin', 'committee']::text[]
      ) THEN pg_catalog.jsonb_build_object(
        'id', answer.id,
        'text', answer.text,
        'status', answer.status,
        'updated_at', answer.updated_at,
        'drafted_by', answer.drafted_by
      )
      ELSE NULL
    END,
    'public_outcome_notice_id', p_suggestion.public_outcome_notice_id,
    'created_at', p_suggestion.created_at,
    'updated_at', p_suggestion.updated_at,
    'closed_at', p_suggestion.closed_at
  )
  FROM (VALUES (1)) AS ignored
  LEFT JOIN public.notice_suggestion_answers AS answer
    ON answer.society_id = p_suggestion.society_id
    AND answer.suggestion_id = p_suggestion.id
$$;

REVOKE ALL ON FUNCTION private.notice_suggestion_json(public.notice_suggestions)
  FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION public.notice_suggestions_queue(
  p_society_id uuid,
  p_limit integer DEFAULT 100
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF auth.uid() IS NULL
    OR NOT private.has_role(
      p_society_id, ARRAY['admin', 'committee']::text[]
    )
    OR NOT private.module_enabled(p_society_id, 'notice')
  THEN
    RAISE EXCEPTION 'Suggestion management is not available.'
      USING ERRCODE = '42501';
  END IF;
  IF p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 100 THEN
    RAISE EXCEPTION 'Choose a valid queue size.' USING ERRCODE = '22023';
  END IF;
  RETURN COALESCE((
    SELECT pg_catalog.jsonb_agg(
      private.notice_suggestion_json(suggestion)
        || pg_catalog.jsonb_build_object(
          'author_id', suggestion.author_id,
          'author_name', profile.full_name
        )
      ORDER BY suggestion.created_at DESC, suggestion.id DESC
    )
    FROM (
      SELECT *
      FROM public.notice_suggestions
      WHERE society_id = p_society_id
      ORDER BY created_at DESC, id DESC
      LIMIT p_limit
    ) AS suggestion
    JOIN public.profiles AS profile
      ON profile.id = suggestion.author_id
  ), '[]'::jsonb);
END;
$$;

REVOKE ALL ON FUNCTION public.notice_suggestions_queue(uuid, integer)
  FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.notice_suggestions_queue(uuid, integer)
  TO authenticated;

CREATE FUNCTION private.notice_suggestion_for_review(
  p_society_id uuid,
  p_suggestion_id uuid
)
RETURNS public.notice_suggestions
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  suggestion_row public.notice_suggestions;
BEGIN
  IF auth.uid() IS NULL
    OR NOT private.has_role(
      p_society_id, ARRAY['admin', 'committee']::text[]
    )
    OR NOT private.module_enabled(p_society_id, 'notice')
    OR NOT private.society_writable(p_society_id)
  THEN
    RAISE EXCEPTION 'Suggestion review is not available.'
      USING ERRCODE = '42501';
  END IF;
  SELECT * INTO suggestion_row
  FROM public.notice_suggestions
  WHERE society_id = p_society_id
    AND id = p_suggestion_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'The suggestion was not found.' USING ERRCODE = 'P0002';
  END IF;
  RETURN suggestion_row;
END;
$$;

REVOKE ALL ON FUNCTION private.notice_suggestion_for_review(uuid, uuid)
  FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION public.notice_suggestion_review(
  p_society_id uuid,
  p_suggestion_id uuid,
  p_request_trace text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  suggestion_row public.notice_suggestions;
BEGIN
  suggestion_row := private.notice_suggestion_for_review(
    p_society_id, p_suggestion_id
  );
  IF suggestion_row.status <> 'new' THEN
    RAISE EXCEPTION 'The suggestion is no longer new.'
      USING ERRCODE = '23505', HINT = 'invalid_state';
  END IF;
  UPDATE public.notice_suggestions
  SET status = 'under_review'
  WHERE society_id = p_society_id
    AND id = p_suggestion_id
  RETURNING * INTO suggestion_row;
  INSERT INTO public.audit_logs (
    society_id, actor_id, actor_role, action, entity_type, entity_id, request_id
  )
  VALUES (
    p_society_id, auth.uid(), private.notice_actor_role(p_society_id),
    'notice.suggestion_review', 'notice_suggestion',
    p_suggestion_id::text, p_request_trace
  );
  RETURN private.notice_suggestion_json(suggestion_row);
END;
$$;

CREATE FUNCTION public.notice_suggestion_answer_save(
  p_society_id uuid,
  p_suggestion_id uuid,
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
  suggestion_row public.notice_suggestions;
  answer_row public.notice_suggestion_answers;
BEGIN
  suggestion_row := private.notice_suggestion_for_review(
    p_society_id, p_suggestion_id
  );
  IF suggestion_row.status <> 'under_review' THEN
    RAISE EXCEPTION 'Review the suggestion before drafting an answer.'
      USING ERRCODE = '23505', HINT = 'invalid_state';
  END IF;
  IF p_text IS NULL OR char_length(btrim(p_text)) NOT BETWEEN 1 AND 1000 THEN
    RAISE EXCEPTION 'Enter a private answer of up to 1,000 characters.'
      USING ERRCODE = '22023';
  END IF;
  SELECT * INTO answer_row
  FROM public.notice_suggestion_answers
  WHERE society_id = p_society_id
    AND suggestion_id = p_suggestion_id
  FOR UPDATE;
  IF FOUND AND answer_row.status = 'released' THEN
    RAISE EXCEPTION 'A private answer has already been released.'
      USING ERRCODE = '23505', HINT = 'invalid_state';
  END IF;
  IF FOUND AND (
    p_expected_updated_at IS NULL
    OR answer_row.updated_at <> p_expected_updated_at
  ) THEN
    RAISE EXCEPTION 'The draft changed in another session.'
      USING ERRCODE = '23505', HINT = 'stale_record';
  END IF;
  INSERT INTO public.notice_suggestion_answers (
    society_id, suggestion_id, text, drafted_by
  )
  VALUES (p_society_id, p_suggestion_id, btrim(p_text), auth.uid())
  ON CONFLICT (society_id, suggestion_id) DO UPDATE
  SET text = excluded.text,
      drafted_by = auth.uid()
  RETURNING * INTO answer_row;
  RETURN pg_catalog.jsonb_build_object(
    'id', answer_row.id,
    'text', answer_row.text,
    'status', answer_row.status,
    'updated_at', answer_row.updated_at,
    'suggestion_id', p_suggestion_id
  );
END;
$$;

CREATE FUNCTION public.notice_suggestion_release(
  p_society_id uuid,
  p_suggestion_id uuid,
  p_expected_updated_at timestamptz,
  p_request_trace text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  suggestion_row public.notice_suggestions;
  answer_row public.notice_suggestion_answers;
BEGIN
  IF NOT private.has_role(p_society_id, ARRAY['admin']::text[]) THEN
    RAISE EXCEPTION 'Only an administrator can release a private answer.'
      USING ERRCODE = '42501';
  END IF;
  suggestion_row := private.notice_suggestion_for_review(
    p_society_id, p_suggestion_id
  );
  SELECT * INTO answer_row
  FROM public.notice_suggestion_answers
  WHERE society_id = p_society_id
    AND suggestion_id = p_suggestion_id
  FOR UPDATE;
  IF NOT FOUND
    OR answer_row.status <> 'draft'
    OR p_expected_updated_at IS NULL
    OR answer_row.updated_at <> p_expected_updated_at
  THEN
    RAISE EXCEPTION 'Review the current private answer and try again.'
      USING ERRCODE = '23505', HINT = 'stale_record';
  END IF;
  UPDATE public.notice_suggestion_answers
  SET status = 'released',
      released_by = auth.uid(),
      released_at = clock_timestamp()
  WHERE id = answer_row.id;
  UPDATE public.notice_suggestions
  SET status = 'answered',
      closed_at = clock_timestamp()
  WHERE society_id = p_society_id
    AND id = p_suggestion_id
  RETURNING * INTO suggestion_row;
  INSERT INTO public.audit_logs (
    society_id, actor_id, actor_role, action, entity_type, entity_id, request_id
  )
  VALUES (
    p_society_id, auth.uid(), 'admin', 'notice.suggestion_answer_release',
    'notice_suggestion', p_suggestion_id::text, p_request_trace
  );
  RETURN private.notice_suggestion_json(suggestion_row);
END;
$$;

CREATE FUNCTION public.notice_suggestion_close(
  p_society_id uuid,
  p_suggestion_id uuid,
  p_reason text,
  p_request_trace text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  suggestion_row public.notice_suggestions;
BEGIN
  IF NOT private.has_role(p_society_id, ARRAY['admin']::text[]) THEN
    RAISE EXCEPTION 'Only an administrator can close a suggestion.'
      USING ERRCODE = '42501';
  END IF;
  suggestion_row := private.notice_suggestion_for_review(
    p_society_id, p_suggestion_id
  );
  IF suggestion_row.status = 'answered'
    OR suggestion_row.status = 'closed'
    OR p_reason IS NULL
    OR char_length(btrim(p_reason)) NOT BETWEEN 1 AND 500
  THEN
    RAISE EXCEPTION 'Give a reason before closing an open suggestion.'
      USING ERRCODE = '22023';
  END IF;
  UPDATE public.notice_suggestions
  SET status = 'closed',
      closure_reason = btrim(p_reason),
      closed_at = clock_timestamp()
  WHERE society_id = p_society_id
    AND id = p_suggestion_id
  RETURNING * INTO suggestion_row;
  INSERT INTO public.audit_logs (
    society_id, actor_id, actor_role, action, entity_type, entity_id, request_id
  )
  VALUES (
    p_society_id, auth.uid(), 'admin', 'notice.suggestion_close',
    'notice_suggestion', p_suggestion_id::text, p_request_trace
  );
  RETURN private.notice_suggestion_json(suggestion_row);
END;
$$;

CREATE FUNCTION public.notice_suggestion_publish_outcome(
  p_society_id uuid,
  p_suggestion_id uuid,
  p_title text,
  p_body text,
  p_audience text,
  p_block_ids uuid[],
  p_explicit_privacy_confirmation boolean,
  p_client_request_id uuid,
  p_request_trace text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  suggestion_row public.notice_suggestions;
  notice_result jsonb;
  notice_id uuid;
BEGIN
  IF NOT private.has_role(p_society_id, ARRAY['admin']::text[]) THEN
    RAISE EXCEPTION 'Only an administrator can publish an outcome.'
      USING ERRCODE = '42501';
  END IF;
  suggestion_row := private.notice_suggestion_for_review(
    p_society_id, p_suggestion_id
  );
  IF suggestion_row.status <> 'answered'
    OR suggestion_row.public_outcome_notice_id IS NOT NULL
    OR p_explicit_privacy_confirmation IS DISTINCT FROM true
  THEN
    RAISE EXCEPTION 'Answer the suggestion and confirm the anonymous copy first.'
      USING ERRCODE = '23505', HINT = 'invalid_state';
  END IF;
  notice_result := private.notice_create_record(
    p_society_id, p_title, p_body, NULL, NULL, p_audience, p_block_ids,
    false, NULL, NULL, false, p_client_request_id, p_request_trace
  );
  notice_id := (notice_result->>'id')::uuid;
  UPDATE public.notice_suggestions
  SET public_outcome_notice_id = notice_id
  WHERE society_id = p_society_id
    AND id = p_suggestion_id;
  INSERT INTO public.audit_logs (
    society_id, actor_id, actor_role, action, entity_type, entity_id,
    "after", request_id
  )
  VALUES (
    p_society_id, auth.uid(), 'admin', 'notice.suggestion_outcome_publish',
    'notice_suggestion', p_suggestion_id::text,
    pg_catalog.jsonb_build_object('notice_id', notice_id), p_request_trace
  );
  RETURN notice_result;
END;
$$;

CREATE FUNCTION public.notice_suggestion_retention_run(
  p_today date,
  p_request_trace text
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  removed integer;
BEGIN
  IF p_today IS NULL OR p_today > private.communication_today() THEN
    RAISE EXCEPTION 'The suggestion retention run is invalid.'
      USING ERRCODE = '22023';
  END IF;
  DELETE FROM public.notice_suggestions
  WHERE closed_at <= (p_today - interval '3 years')::timestamp;
  GET DIAGNOSTICS removed = ROW_COUNT;
  DELETE FROM public.notice_suggestion_daily_counts
  WHERE local_day <= p_today - interval '90 days';
  RETURN removed;
END;
$$;

REVOKE ALL ON FUNCTION public.notice_suggestion_review(uuid, uuid, text),
  public.notice_suggestion_answer_save(uuid, uuid, text, timestamptz, text),
  public.notice_suggestion_release(uuid, uuid, timestamptz, text),
  public.notice_suggestion_close(uuid, uuid, text, text),
  public.notice_suggestion_publish_outcome(
    uuid, uuid, text, text, text, uuid[], boolean, uuid, text
  )
FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.notice_suggestion_review(uuid, uuid, text),
  public.notice_suggestion_answer_save(uuid, uuid, text, timestamptz, text),
  public.notice_suggestion_release(uuid, uuid, timestamptz, text),
  public.notice_suggestion_close(uuid, uuid, text, text),
  public.notice_suggestion_publish_outcome(
    uuid, uuid, text, text, text, uuid[], boolean, uuid, text
  ) TO authenticated;
REVOKE ALL ON FUNCTION public.notice_suggestion_retention_run(date, text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.notice_suggestion_retention_run(date, text)
  TO service_role;
