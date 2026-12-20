-- Add private access requests and case-scoped directory protection reviews.

CREATE TABLE public.privacy_cases (
  id uuid PRIMARY KEY DEFAULT extensions.gen_random_uuid(),
  society_id uuid NOT NULL REFERENCES public.societies (id) ON DELETE RESTRICT,
  requester_id uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  case_kind text NOT NULL
    CHECK (case_kind IN ('personal_export', 'erasure', 'directory_protection')),
  subject_type text NOT NULL
    CHECK (subject_type IN ('identity', 'relationship', 'vehicle', 'all')),
  reason_category text
    CHECK (
      reason_category IS NULL
      OR reason_category IN ('privacy', 'safety', 'accuracy', 'account', 'other')
    ),
  narrative text
    CHECK (
      narrative IS NULL
      OR (narrative = btrim(narrative) AND char_length(narrative) BETWEEN 3 AND 4000)
    ),
  status text NOT NULL DEFAULT 'submitted'
    CHECK (status IN ('submitted', 'reviewing', 'awaiting_nominee', 'resolved', 'closed')),
  requested_scope jsonb NOT NULL DEFAULT '{}'::jsonb,
  assigned_reviewer_id uuid REFERENCES public.profiles (id) ON DELETE RESTRICT,
  opened_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  closed_at timestamptz,
  close_outcome text
    CHECK (
      close_outcome IS NULL
      OR close_outcome IN ('approved', 'partially_approved', 'refused', 'withdrawn', 'delivered', 'erased')
    ),
  narrative_expires_on date,
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  client_request_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  created_by uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_by uuid REFERENCES public.profiles (id) ON DELETE RESTRICT,
  CONSTRAINT privacy_cases_scope_check CHECK (jsonb_typeof(requested_scope) = 'object'),
  CONSTRAINT privacy_cases_state_check CHECK (
    (status IN ('submitted', 'reviewing', 'awaiting_nominee')
      AND closed_at IS NULL AND close_outcome IS NULL AND narrative_expires_on IS NULL)
    OR (status IN ('resolved', 'closed')
      AND closed_at IS NOT NULL AND close_outcome IS NOT NULL
      AND narrative_expires_on IS NOT NULL)
  ),
  UNIQUE (society_id, id),
  UNIQUE (society_id, created_by, client_request_id)
);
CREATE INDEX privacy_cases_requester_idx
  ON public.privacy_cases (society_id, requester_id, status, opened_at DESC);
CREATE INDEX privacy_cases_reviewer_idx
  ON public.privacy_cases (society_id, assigned_reviewer_id, status);
CREATE INDEX privacy_cases_requester_direct_idx
  ON public.privacy_cases (requester_id);
CREATE INDEX privacy_cases_assigned_reviewer_direct_idx
  ON public.privacy_cases (assigned_reviewer_id);
CREATE INDEX privacy_cases_created_by_idx ON public.privacy_cases (created_by);
CREATE INDEX privacy_cases_updated_by_idx ON public.privacy_cases (updated_by);

CREATE TABLE public.privacy_case_events (
  id uuid PRIMARY KEY DEFAULT extensions.gen_random_uuid(),
  society_id uuid NOT NULL,
  case_id uuid NOT NULL,
  event_kind text NOT NULL
    CHECK (event_kind IN (
      'opened', 'assigned', 'nomination_opened', 'nomination_accepted',
      'nomination_replaced', 'correction', 'protected',
      'decision', 'withdrawn', 'closed'
    )),
  actor_id uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  actor_role text NOT NULL CHECK (actor_role IN ('resident', 'admin', 'committee', 'developer')),
  detail jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  request_id text NOT NULL CHECK (char_length(request_id) BETWEEN 1 AND 128),
  CONSTRAINT privacy_case_events_case_fkey
    FOREIGN KEY (society_id, case_id)
    REFERENCES public.privacy_cases (society_id, id) ON DELETE RESTRICT,
  UNIQUE (society_id, id),
  UNIQUE (society_id, actor_id, request_id)
);
CREATE INDEX privacy_case_events_case_idx
  ON public.privacy_case_events (society_id, case_id, created_at);
CREATE INDEX privacy_case_events_actor_idx ON public.privacy_case_events (actor_id);

CREATE TABLE public.privacy_case_nominations (
  id uuid PRIMARY KEY DEFAULT extensions.gen_random_uuid(),
  society_id uuid NOT NULL,
  case_id uuid NOT NULL,
  nominee_membership_id uuid NOT NULL,
  nominee_id uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  status text NOT NULL
    CHECK (status IN ('invited', 'accepted', 'withdrawn', 'revoked')),
  invited_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  accepted_at timestamptz,
  closed_at timestamptz,
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  client_request_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  created_by uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  CONSTRAINT privacy_case_nominations_case_fkey
    FOREIGN KEY (society_id, case_id)
    REFERENCES public.privacy_cases (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT privacy_case_nominations_membership_fkey
    FOREIGN KEY (society_id, nominee_membership_id)
    REFERENCES public.memberships (society_id, id) ON DELETE RESTRICT,
  UNIQUE (society_id, id),
  UNIQUE (society_id, created_by, client_request_id)
);
CREATE INDEX privacy_case_nominations_case_idx
  ON public.privacy_case_nominations (society_id, case_id, status);
CREATE INDEX privacy_case_nominations_nominee_idx
  ON public.privacy_case_nominations (society_id, nominee_id, status);
CREATE INDEX privacy_case_nominations_membership_idx
  ON public.privacy_case_nominations (
    society_id, nominee_membership_id
  );
CREATE INDEX privacy_case_nominations_nominee_direct_idx
  ON public.privacy_case_nominations (nominee_id);
CREATE INDEX privacy_case_nominations_created_by_idx
  ON public.privacy_case_nominations (created_by);

ALTER TABLE public.privacy_cases ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.privacy_case_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.privacy_case_nominations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE
  public.privacy_cases,
  public.privacy_case_events,
  public.privacy_case_nominations
FROM PUBLIC, anon, authenticated, service_role;
CREATE POLICY privacy_cases_no_direct_access
  ON public.privacy_cases FOR ALL TO authenticated USING (false) WITH CHECK (false);
CREATE POLICY privacy_case_events_no_direct_access
  ON public.privacy_case_events FOR ALL TO authenticated USING (false) WITH CHECK (false);
CREATE POLICY privacy_case_nominations_no_direct_access
  ON public.privacy_case_nominations FOR ALL TO authenticated USING (false) WITH CHECK (false);
CREATE TRIGGER privacy_cases_set_updated_at
  BEFORE UPDATE ON public.privacy_cases
  FOR EACH ROW EXECUTE FUNCTION private.set_updated_at_and_actor();
CREATE TRIGGER privacy_cases_no_delete
  BEFORE DELETE ON public.privacy_cases
  FOR EACH ROW EXECUTE FUNCTION private.reject_append_only_mutation();
CREATE TRIGGER privacy_case_events_no_change
  BEFORE UPDATE OR DELETE ON public.privacy_case_events
  FOR EACH ROW EXECUTE FUNCTION private.reject_append_only_mutation();
CREATE TRIGGER privacy_case_nominations_no_delete
  BEFORE DELETE ON public.privacy_case_nominations
  FOR EACH ROW EXECUTE FUNCTION private.reject_append_only_mutation();

CREATE FUNCTION private.privacy_case_access(
  p_society_id uuid,
  p_case_id uuid
) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.privacy_cases AS privacy_case
    WHERE privacy_case.society_id = p_society_id
      AND privacy_case.id = p_case_id
      AND (
        privacy_case.requester_id = auth.uid()
        OR private.has_role(p_society_id, ARRAY['admin', 'committee']::text[])
          AND (
            privacy_case.assigned_reviewer_id IS NULL
            OR privacy_case.assigned_reviewer_id = auth.uid()
          )
        OR EXISTS (
          SELECT 1
          FROM public.privacy_case_nominations AS nomination
          JOIN public.memberships AS membership
            ON membership.society_id = nomination.society_id
            AND membership.id = nomination.nominee_membership_id
          WHERE nomination.society_id = privacy_case.society_id
            AND nomination.case_id = privacy_case.id
            AND nomination.nominee_id = auth.uid()
            AND nomination.status = 'accepted'
            AND membership.status = 'active'
        )
      )
  )
$$;
REVOKE ALL ON FUNCTION private.privacy_case_access(uuid, uuid)
  FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION public.privacy_case_open(
  p_society_id uuid,
  p_case_kind text,
  p_subject_type text,
  p_reason_category text,
  p_narrative text,
  p_scope jsonb,
  p_client_request_id uuid,
  p_request_id text
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  result_id uuid;
BEGIN
  IF auth.uid() IS NULL
    OR NOT private.has_role(
      p_society_id, ARRAY['admin', 'resident']::text[]
    )
    OR NOT private.module_enabled(p_society_id, 'core')
    OR NOT private.society_writable(p_society_id)
  THEN
    RAISE EXCEPTION 'Privacy case access is not available.' USING ERRCODE = '42501';
  END IF;
  INSERT INTO public.privacy_cases (
    society_id, requester_id, case_kind, subject_type, reason_category,
    narrative, requested_scope, client_request_id, created_by, updated_by
  ) VALUES (
    p_society_id, auth.uid(), p_case_kind, p_subject_type,
    NULLIF(btrim(p_reason_category), ''), NULLIF(btrim(p_narrative), ''),
    COALESCE(p_scope, '{}'::jsonb), p_client_request_id, auth.uid(), auth.uid()
  )
  ON CONFLICT (society_id, created_by, client_request_id) DO NOTHING
  RETURNING id INTO result_id;
  IF result_id IS NULL THEN
    SELECT id INTO result_id
    FROM public.privacy_cases
    WHERE society_id = p_society_id
      AND created_by = auth.uid()
      AND client_request_id = p_client_request_id;
    RETURN result_id;
  END IF;
  INSERT INTO public.privacy_case_events (
    society_id, case_id, event_kind, actor_id, actor_role, detail, request_id
  ) VALUES (
    p_society_id, result_id, 'opened', auth.uid(),
    CASE WHEN private.has_role(p_society_id, ARRAY['admin']::text[])
      THEN 'admin' ELSE 'resident' END,
    jsonb_build_object('case_kind', p_case_kind), p_request_id
  );
  INSERT INTO public.audit_logs (
    society_id, actor_id, actor_role, action, entity_type, entity_id,
    "after", request_id
  ) VALUES (
    p_society_id, auth.uid(),
    CASE WHEN private.has_role(p_society_id, ARRAY['admin']::text[])
      THEN 'admin' ELSE 'resident' END,
    'privacy.case.open', 'privacy_case', result_id::text,
    jsonb_build_object('case_kind', p_case_kind), p_request_id
  );
  RETURN result_id;
END;
$$;
REVOKE ALL ON FUNCTION public.privacy_case_open(
  uuid, text, text, text, text, jsonb, uuid, text
) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.privacy_case_open(
  uuid, text, text, text, text, jsonb, uuid, text
) TO authenticated;

CREATE FUNCTION public.privacy_case_assign(
  p_society_id uuid,
  p_case_id uuid,
  p_reviewer_id uuid,
  p_expected_version integer,
  p_request_id text
) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  privacy_case public.privacy_cases;
BEGIN
  IF NOT private.has_role(p_society_id, ARRAY['admin']::text[]) THEN
    RAISE EXCEPTION 'Privacy case assignment is not available.' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO privacy_case
  FROM public.privacy_cases
  WHERE society_id = p_society_id AND id = p_case_id
  FOR UPDATE;
  IF NOT FOUND OR privacy_case.version IS DISTINCT FROM p_expected_version
    OR privacy_case.requester_id = p_reviewer_id
    OR NOT EXISTS (
      SELECT 1 FROM public.memberships
      WHERE society_id = p_society_id
        AND user_id = p_reviewer_id
        AND status = 'active'
        AND 'admin' = ANY(roles)
    )
  THEN
    RAISE EXCEPTION 'Choose a different active admin for this case.'
      USING ERRCODE = '42501';
  END IF;
  UPDATE public.privacy_cases
  SET
    assigned_reviewer_id = p_reviewer_id,
    status = 'reviewing',
    version = version + 1,
    updated_at = clock_timestamp(),
    updated_by = auth.uid()
  WHERE society_id = p_society_id AND id = p_case_id;
  INSERT INTO public.privacy_case_events (
    society_id, case_id, event_kind, actor_id, actor_role, detail, request_id
  ) VALUES (
    p_society_id, p_case_id, 'assigned', auth.uid(), 'admin',
    jsonb_build_object('reviewer_id', p_reviewer_id), p_request_id
  );
  RETURN privacy_case.version + 1;
END;
$$;
REVOKE ALL ON FUNCTION public.privacy_case_assign(uuid, uuid, uuid, integer, text)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.privacy_case_assign(uuid, uuid, uuid, integer, text)
  TO authenticated;

CREATE FUNCTION public.privacy_case_nominate(
  p_society_id uuid,
  p_case_id uuid,
  p_nominee_membership_id uuid,
  p_client_request_id uuid,
  p_request_id text
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  privacy_case public.privacy_cases;
  membership public.memberships;
  result_id uuid;
BEGIN
  SELECT * INTO privacy_case
  FROM public.privacy_cases
  WHERE society_id = p_society_id AND id = p_case_id
    AND requester_id = auth.uid()
    AND case_kind = 'directory_protection'
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Only the requester may nominate for a Directory protection case.'
      USING ERRCODE = '42501';
  END IF;
  SELECT * INTO membership
  FROM public.memberships
  WHERE society_id = p_society_id
    AND id = p_nominee_membership_id
    AND status = 'active'
    AND 'committee' = ANY(roles)
  FOR KEY SHARE;
  IF NOT FOUND OR membership.user_id = privacy_case.requester_id THEN
    RAISE EXCEPTION 'Choose a current non-conflicted committee nominee.'
      USING ERRCODE = '42501';
  END IF;
  INSERT INTO public.privacy_case_nominations (
    society_id, case_id, nominee_membership_id, nominee_id, status,
    client_request_id, created_by
  ) VALUES (
    p_society_id, p_case_id, membership.id, membership.user_id, 'invited',
    p_client_request_id, auth.uid()
  )
  RETURNING id INTO result_id;
  UPDATE public.privacy_cases
  SET status = 'awaiting_nominee', version = version + 1,
    updated_at = clock_timestamp(), updated_by = auth.uid()
  WHERE society_id = p_society_id AND id = p_case_id;
  INSERT INTO public.privacy_case_events (
    society_id, case_id, event_kind, actor_id, actor_role, detail, request_id
  ) VALUES (
    p_society_id, p_case_id, 'nomination_opened', auth.uid(), 'resident',
    jsonb_build_object('nominee_id', membership.user_id), p_request_id
  );
  RETURN result_id;
END;
$$;
REVOKE ALL ON FUNCTION public.privacy_case_nominate(
  uuid, uuid, uuid, uuid, text
) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.privacy_case_nominate(
  uuid, uuid, uuid, uuid, text
) TO authenticated;

CREATE FUNCTION public.privacy_case_nomination_respond(
  p_society_id uuid,
  p_nomination_id uuid,
  p_accept boolean,
  p_expected_version integer,
  p_request_id text
) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  nomination public.privacy_case_nominations;
BEGIN
  SELECT * INTO nomination
  FROM public.privacy_case_nominations
  WHERE society_id = p_society_id
    AND id = p_nomination_id
    AND nominee_id = auth.uid()
    AND status = 'invited'
  FOR UPDATE;
  IF NOT FOUND OR nomination.version IS DISTINCT FROM p_expected_version
    OR NOT EXISTS (
      SELECT 1 FROM public.memberships AS membership
      WHERE membership.society_id = p_society_id
        AND membership.id = nomination.nominee_membership_id
        AND membership.status = 'active'
        AND 'committee' = ANY(membership.roles)
    )
  THEN
    RAISE EXCEPTION 'Nomination changed or the committee role is no longer active.'
      USING ERRCODE = '42501';
  END IF;
  UPDATE public.privacy_case_nominations
  SET
    status = CASE WHEN p_accept THEN 'accepted' ELSE 'withdrawn' END,
    accepted_at = CASE WHEN p_accept THEN clock_timestamp() END,
    closed_at = CASE WHEN NOT p_accept THEN clock_timestamp() END,
    version = version + 1
  WHERE society_id = p_society_id AND id = p_nomination_id;
  UPDATE public.privacy_cases
  SET
    status = CASE WHEN p_accept THEN 'reviewing' ELSE 'submitted' END,
    assigned_reviewer_id = CASE WHEN p_accept THEN auth.uid() END,
    version = version + 1,
    updated_at = clock_timestamp(),
    updated_by = auth.uid()
  WHERE society_id = p_society_id AND id = nomination.case_id;
  INSERT INTO public.privacy_case_events (
    society_id, case_id, event_kind, actor_id, actor_role, detail, request_id
  ) VALUES (
    p_society_id, nomination.case_id,
    CASE WHEN p_accept THEN 'nomination_accepted' ELSE 'nomination_replaced' END,
    auth.uid(), 'committee', jsonb_build_object('accepted', p_accept), p_request_id
  );
END;
$$;
REVOKE ALL ON FUNCTION public.privacy_case_nomination_respond(
  uuid, uuid, boolean, integer, text
) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.privacy_case_nomination_respond(
  uuid, uuid, boolean, integer, text
) TO authenticated;

CREATE FUNCTION public.privacy_case_decide(
  p_society_id uuid,
  p_case_id uuid,
  p_outcome text,
  p_resolution text,
  p_expected_version integer,
  p_request_id text
) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  privacy_case public.privacy_cases;
  today date := private.preservation_today(p_society_id);
BEGIN
  SELECT * INTO privacy_case
  FROM public.privacy_cases
  WHERE society_id = p_society_id AND id = p_case_id
  FOR UPDATE;
  IF NOT FOUND OR privacy_case.version IS DISTINCT FROM p_expected_version
    OR NOT (
      privacy_case.assigned_reviewer_id = auth.uid()
      OR private.has_role(p_society_id, ARRAY['admin']::text[])
        AND privacy_case.assigned_reviewer_id IS NULL
        AND privacy_case.requester_id <> auth.uid()
    )
  THEN
    RAISE EXCEPTION 'Privacy case reviewer authority changed.' USING ERRCODE = '42501';
  END IF;
  UPDATE public.privacy_cases
  SET
    status = 'resolved',
    close_outcome = p_outcome,
    closed_at = clock_timestamp(),
    narrative_expires_on = today + 30,
    version = version + 1,
    updated_at = clock_timestamp(),
    updated_by = auth.uid()
  WHERE society_id = p_society_id AND id = p_case_id;
  INSERT INTO public.privacy_case_events (
    society_id, case_id, event_kind, actor_id, actor_role, detail, request_id
  ) VALUES (
    p_society_id, p_case_id, 'decision', auth.uid(),
    CASE WHEN private.has_role(p_society_id, ARRAY['admin']::text[])
      THEN 'admin' ELSE 'committee' END,
    jsonb_build_object(
      'outcome', p_outcome,
      'resolution', btrim(p_resolution)
    ),
    p_request_id
  );
  UPDATE public.privacy_case_nominations
  SET status = 'revoked', closed_at = clock_timestamp(), version = version + 1
  WHERE society_id = p_society_id
    AND case_id = p_case_id
    AND status IN ('invited', 'accepted');
END;
$$;
REVOKE ALL ON FUNCTION public.privacy_case_decide(
  uuid, uuid, text, text, integer, text
) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.privacy_case_decide(
  uuid, uuid, text, text, integer, text
) TO authenticated;

CREATE FUNCTION public.privacy_cases_get(
  p_society_id uuid
) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT (
    private.has_role(p_society_id, ARRAY['admin', 'committee', 'resident']::text[])
  ) THEN
    RAISE EXCEPTION 'Privacy case access is not available.' USING ERRCODE = '42501';
  END IF;
  RETURN jsonb_build_object(
    'cases', COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object(
          'id', privacy_case.id,
          'case_kind', privacy_case.case_kind,
          'subject_type', privacy_case.subject_type,
          'reason_category', privacy_case.reason_category,
          'narrative', CASE
            WHEN privacy_case.narrative_expires_on IS NULL
              OR privacy_case.narrative_expires_on >= current_date
              THEN privacy_case.narrative
          END,
          'status', privacy_case.status,
          'close_outcome', privacy_case.close_outcome,
          'opened_at', privacy_case.opened_at,
          'closed_at', privacy_case.closed_at,
          'version', privacy_case.version,
          'is_mine', privacy_case.requester_id = auth.uid()
        ) ORDER BY privacy_case.opened_at DESC, privacy_case.id
      )
      FROM public.privacy_cases AS privacy_case
      WHERE privacy_case.society_id = p_society_id
        AND private.privacy_case_access(p_society_id, privacy_case.id)
    ), '[]'::jsonb),
    'nominations', COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object(
          'id', nomination.id,
          'case_id', nomination.case_id,
          'status', nomination.status,
          'version', nomination.version
        ) ORDER BY nomination.invited_at DESC, nomination.id
      )
      FROM public.privacy_case_nominations AS nomination
      WHERE nomination.society_id = p_society_id
        AND (
          nomination.nominee_id = auth.uid()
          OR private.has_role(p_society_id, ARRAY['admin']::text[])
        )
    ), '[]'::jsonb)
  );
END;
$$;
REVOKE ALL ON FUNCTION public.privacy_cases_get(uuid)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.privacy_cases_get(uuid) TO authenticated;

CREATE FUNCTION public.privacy_narrative_expire_run()
RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  cleared integer;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'Service role is required.' USING ERRCODE = '42501';
  END IF;
  UPDATE public.privacy_cases
  SET narrative = NULL
  WHERE narrative IS NOT NULL
    AND narrative_expires_on IS NOT NULL
    AND narrative_expires_on <= current_date;
  GET DIAGNOSTICS cleared = ROW_COUNT;
  RETURN cleared;
END;
$$;
REVOKE ALL ON FUNCTION public.privacy_narrative_expire_run()
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.privacy_narrative_expire_run()
  TO service_role;
