-- P73.5: append-only acceptance, dispute, reassignment and report-correction invalidation.
CREATE TABLE public.amc_service_attempt_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  society_id uuid NOT NULL REFERENCES public.societies (id) ON DELETE RESTRICT,
  attempt_id uuid NOT NULL,
  stop_id uuid NOT NULL,
  event_kind text NOT NULL CHECK (
    event_kind IN ('accepted', 'disputed', 'invalidated', 'followup_assigned')
  ),
  reason text,
  responsible_membership_id uuid,
  follow_up_on date,
  created_by uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  request_id text NOT NULL,
  CONSTRAINT amc_service_attempt_events_attempt_same_society_fkey
    FOREIGN KEY (society_id, attempt_id)
    REFERENCES public.amc_service_attempts (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT amc_service_attempt_events_stop_same_society_fkey
    FOREIGN KEY (society_id, stop_id)
    REFERENCES public.amc_service_stops (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT amc_service_attempt_events_membership_same_society_fkey
    FOREIGN KEY (society_id, responsible_membership_id)
    REFERENCES public.memberships (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT amc_service_attempt_events_reason_check CHECK (
    reason IS NULL
    OR (reason = btrim(reason) AND char_length(reason) BETWEEN 1 AND 500)
  ),
  CONSTRAINT amc_service_attempt_events_request_check
    CHECK (char_length(request_id) BETWEEN 1 AND 128),
  CONSTRAINT amc_service_attempt_events_followup_check CHECK (
    event_kind NOT IN ('disputed', 'followup_assigned')
    OR (
      responsible_membership_id IS NOT NULL
      AND follow_up_on IS NOT NULL
      AND reason IS NOT NULL
    )
  )
);

CREATE INDEX amc_service_attempt_events_attempt_idx
  ON public.amc_service_attempt_events (society_id, attempt_id, created_at DESC, id DESC);
CREATE INDEX amc_service_attempt_events_stop_idx
  ON public.amc_service_attempts (society_id, stop_id, id);
CREATE INDEX amc_service_attempt_events_followup_idx
  ON public.amc_service_attempt_events (
    society_id, responsible_membership_id, follow_up_on
  )
  WHERE event_kind IN ('disputed', 'followup_assigned');

ALTER TABLE public.amc_service_attempt_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.amc_service_attempt_events
  FROM PUBLIC, anon, authenticated, service_role;
CREATE POLICY amc_service_attempt_events_no_direct_access
  ON public.amc_service_attempt_events
  FOR ALL TO authenticated USING (false) WITH CHECK (false);
CREATE TRIGGER amc_service_attempt_events_append_only
  BEFORE UPDATE OR DELETE ON public.amc_service_attempt_events
  FOR EACH ROW EXECUTE FUNCTION private.reject_append_only_mutation();
CREATE TRIGGER amc_service_attempt_events_no_truncate
  BEFORE TRUNCATE ON public.amc_service_attempt_events
  FOR EACH STATEMENT EXECUTE FUNCTION private.reject_append_only_mutation();

CREATE TABLE public.amc_visit_revisions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  society_id uuid NOT NULL REFERENCES public.societies (id) ON DELETE RESTRICT,
  visit_id uuid NOT NULL,
  revision integer NOT NULL CHECK (revision > 0),
  visit_date date NOT NULL,
  summary text NOT NULL,
  technician text NOT NULL,
  document_path text,
  replaced_at timestamptz NOT NULL DEFAULT now(),
  replaced_by uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  reason text NOT NULL,
  CONSTRAINT amc_visit_revisions_visit_same_society_fkey
    FOREIGN KEY (society_id, visit_id)
    REFERENCES public.amc_visits (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT amc_visit_revisions_visit_revision_key
    UNIQUE (society_id, visit_id, revision),
  CONSTRAINT amc_visit_revisions_reason_check
    CHECK (reason = btrim(reason) AND char_length(reason) BETWEEN 1 AND 500)
);

CREATE INDEX amc_visit_revisions_visit_idx
  ON public.amc_visit_revisions (society_id, visit_id, revision DESC);
CREATE INDEX amc_visit_revisions_replacer_idx
  ON public.amc_visit_revisions (replaced_by);
ALTER TABLE public.amc_visit_revisions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.amc_visit_revisions
  FROM PUBLIC, anon, authenticated, service_role;
CREATE POLICY amc_visit_revisions_no_direct_access
  ON public.amc_visit_revisions
  FOR ALL TO authenticated USING (false) WITH CHECK (false);
CREATE TRIGGER amc_visit_revisions_append_only
  BEFORE UPDATE OR DELETE ON public.amc_visit_revisions
  FOR EACH ROW EXECUTE FUNCTION private.reject_append_only_mutation();
CREATE TRIGGER amc_visit_revisions_no_truncate
  BEFORE TRUNCATE ON public.amc_visit_revisions
  FOR EACH STATEMENT EXECUTE FUNCTION private.reject_append_only_mutation();

CREATE FUNCTION private.amc_service_attempt_for_write(
  p_society_id uuid,
  p_attempt_id uuid
)
RETURNS public.amc_service_attempts
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  attempt_row public.amc_service_attempts;
BEGIN
  PERFORM private.amc_authorize(p_society_id, true);
  SELECT * INTO attempt_row
  FROM public.amc_service_attempts
  WHERE society_id = p_society_id
    AND id = p_attempt_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Service attempt not found.' USING ERRCODE = 'P0002';
  END IF;
  RETURN attempt_row;
END;
$$;

REVOKE ALL ON FUNCTION private.amc_service_attempt_for_write(uuid, uuid)
  FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION public.amc_service_attempt_review(
  p_society_id uuid,
  p_attempt_id uuid,
  p_decision text,
  p_reason text,
  p_responsible_membership_id uuid,
  p_follow_up_on date,
  p_request_trace text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  attempt_row public.amc_service_attempts;
  responsible public.memberships;
  event_row public.amc_service_attempt_events;
BEGIN
  attempt_row := private.amc_service_attempt_for_write(
    p_society_id, p_attempt_id
  );
  IF p_request_trace IS NULL
    OR char_length(p_request_trace) NOT BETWEEN 1 AND 128
    OR p_decision IS NULL
    OR p_decision NOT IN ('accepted', 'disputed')
    OR (p_decision = 'disputed' AND (
      p_reason IS NULL
      OR char_length(btrim(p_reason)) NOT BETWEEN 1 AND 500
      OR p_responsible_membership_id IS NULL
      OR p_follow_up_on IS NULL
      OR p_follow_up_on < private.housekeeping_local_date(p_society_id)
    ))
  THEN
    RAISE EXCEPTION 'Check the stop decision, responsible admin and follow-up date.'
      USING ERRCODE = '22023';
  END IF;
  IF attempt_row.work_state NOT IN ('partial', 'completed') THEN
    RAISE EXCEPTION 'This attempt is recorded but has not completed work to review.'
      USING ERRCODE = '23505', HINT = 'invalid_state';
  END IF;
  IF p_decision = 'disputed' THEN
    SELECT * INTO responsible
    FROM public.memberships
    WHERE society_id = p_society_id
      AND id = p_responsible_membership_id
      AND status = 'active'
      AND roles @> ARRAY['admin']::text[];
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Choose an active administrator for follow-up.'
        USING ERRCODE = '23505', HINT = 'invalid_state';
    END IF;
  ELSIF p_responsible_membership_id IS NOT NULL OR p_follow_up_on IS NOT NULL THEN
    RAISE EXCEPTION 'Accepted work does not set a follow-up assignment.'
      USING ERRCODE = '22023';
  END IF;
  INSERT INTO public.amc_service_attempt_events (
    society_id, attempt_id, stop_id, event_kind, reason,
    responsible_membership_id, follow_up_on, created_by, request_id
  )
  VALUES (
    p_society_id, attempt_row.id, attempt_row.stop_id, p_decision,
    btrim(p_reason), p_responsible_membership_id, p_follow_up_on,
    auth.uid(), p_request_trace
  )
  RETURNING * INTO event_row;
  RETURN pg_catalog.jsonb_build_object(
    'id', event_row.id,
    'attempt_id', event_row.attempt_id,
    'stop_id', event_row.stop_id,
    'decision', event_row.event_kind,
    'created_at', event_row.created_at
  );
END;
$$;

REVOKE ALL ON FUNCTION public.amc_service_attempt_review(
  uuid, uuid, text, text, uuid, date, text
) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.amc_service_attempt_review(
  uuid, uuid, text, text, uuid, date, text
) TO authenticated;

CREATE FUNCTION public.amc_service_attempt_reassign(
  p_society_id uuid,
  p_attempt_id uuid,
  p_membership_id uuid,
  p_follow_up_on date,
  p_reason text,
  p_request_trace text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  attempt_row public.amc_service_attempts;
  membership_row public.memberships;
  event_row public.amc_service_attempt_events;
BEGIN
  attempt_row := private.amc_service_attempt_for_write(
    p_society_id, p_attempt_id
  );
  SELECT * INTO membership_row
  FROM public.memberships
  WHERE society_id = p_society_id
    AND id = p_membership_id
    AND status = 'active'
    AND roles @> ARRAY['admin']::text[];
  IF NOT FOUND
    OR p_follow_up_on IS NULL
    OR p_follow_up_on < private.housekeeping_local_date(p_society_id)
    OR p_reason IS NULL
    OR char_length(btrim(p_reason)) NOT BETWEEN 1 AND 500
  THEN
    RAISE EXCEPTION 'Choose an active administrator, future date and reason.'
      USING ERRCODE = '22023';
  END IF;
  INSERT INTO public.amc_service_attempt_events (
    society_id, attempt_id, stop_id, event_kind, reason,
    responsible_membership_id, follow_up_on, created_by, request_id
  )
  VALUES (
    p_society_id, attempt_row.id, attempt_row.stop_id,
    'followup_assigned', btrim(p_reason), membership_row.id,
    p_follow_up_on, auth.uid(), p_request_trace
  )
  RETURNING * INTO event_row;
  RETURN pg_catalog.jsonb_build_object(
    'id', event_row.id,
    'attempt_id', event_row.attempt_id,
    'responsible_membership_id', event_row.responsible_membership_id,
    'follow_up_on', event_row.follow_up_on
  );
END;
$$;

REVOKE ALL ON FUNCTION public.amc_service_attempt_reassign(
  uuid, uuid, uuid, date, text, text
) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.amc_service_attempt_reassign(
  uuid, uuid, uuid, date, text, text
) TO authenticated;

CREATE OR REPLACE FUNCTION public.amc_visit_save(
  p_society_id uuid,
  p_contract_id uuid,
  p_visit_id uuid,
  p_visit_date date,
  p_summary text,
  p_technician text,
  p_document_path text,
  p_expected_updated_at timestamptz,
  p_client_request_id uuid,
  p_request_trace text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  old_row public.amc_visits;
  saved_id uuid;
  next_revision integer;
BEGIN
  PERFORM private.amc_authorize(p_society_id, true);
  IF p_visit_date IS NULL
    OR p_visit_date > private.housekeeping_local_date(p_society_id)
    OR p_client_request_id IS NULL
    OR p_request_trace IS NULL
    OR char_length(p_request_trace) NOT BETWEEN 1 AND 128
  THEN
    RAISE EXCEPTION 'Check the service visit details.' USING ERRCODE = '22023';
  END IF;
  PERFORM 1
  FROM public.amc_contracts
  WHERE society_id = p_society_id AND id = p_contract_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Contract not found.' USING ERRCODE = 'P0002';
  END IF;
  PERFORM pg_advisory_xact_lock(
    hashtextextended(
      p_society_id::text || auth.uid()::text || p_client_request_id::text, 0
    )
  );
  IF p_visit_id IS NULL THEN
    SELECT * INTO old_row
    FROM public.amc_visits
    WHERE society_id = p_society_id
      AND created_by = auth.uid()
      AND client_request_id = p_client_request_id;
    IF FOUND THEN
      IF ROW(
        old_row.contract_id, old_row.visit_date, old_row.summary,
        old_row.technician, old_row.document_path
      ) IS DISTINCT FROM ROW(
        p_contract_id, p_visit_date, btrim(p_summary), btrim(p_technician),
        p_document_path
      ) THEN
        RAISE EXCEPTION 'Retry details changed.' USING ERRCODE = '23505';
      END IF;
      RETURN old_row.id;
    END IF;
    PERFORM private.amc_verify_file(p_society_id, p_document_path, NULL);
    INSERT INTO public.amc_visits (
      society_id, contract_id, visit_date, summary, technician,
      document_path, created_by, updated_by, client_request_id
    )
    VALUES (
      p_society_id, p_contract_id, p_visit_date, btrim(p_summary),
      btrim(p_technician), p_document_path, auth.uid(), auth.uid(),
      p_client_request_id
    )
    RETURNING id INTO saved_id;
  ELSE
    SELECT * INTO old_row
    FROM public.amc_visits
    WHERE society_id = p_society_id
      AND contract_id = p_contract_id
      AND id = p_visit_id
    FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Visit not found.' USING ERRCODE = 'P0002';
    END IF;
    IF old_row.updated_at IS DISTINCT FROM p_expected_updated_at THEN
      RAISE EXCEPTION 'Visit changed. Refresh.' USING ERRCODE = '23505';
    END IF;
    PERFORM private.amc_verify_file(
      p_society_id, p_document_path, old_row.document_path
    );
    IF EXISTS (
      SELECT 1
      FROM public.amc_service_attempts
      WHERE society_id = p_society_id AND visit_id = old_row.id
    ) THEN
      SELECT COALESCE(max(revision), 0) + 1 INTO next_revision
      FROM public.amc_visit_revisions
      WHERE society_id = p_society_id AND visit_id = old_row.id;
      INSERT INTO public.amc_visit_revisions (
        society_id, visit_id, revision, visit_date, summary, technician,
        document_path, replaced_by, reason
      )
      VALUES (
        p_society_id, old_row.id, next_revision, old_row.visit_date,
        old_row.summary, old_row.technician, old_row.document_path,
        auth.uid(), 'Material report correction'
      );
      INSERT INTO public.amc_service_attempt_events (
        society_id, attempt_id, stop_id, event_kind, reason,
        created_by, request_id
      )
      SELECT
        p_society_id, attempt.id, attempt.stop_id, 'invalidated',
        'The linked visit report was materially corrected.',
        auth.uid(), p_request_trace
      FROM public.amc_service_attempts AS attempt
      WHERE attempt.society_id = p_society_id
        AND attempt.visit_id = old_row.id;
    END IF;
    UPDATE public.amc_visits
    SET visit_date = p_visit_date,
        summary = btrim(p_summary),
        technician = btrim(p_technician),
        document_path = p_document_path,
        updated_by = auth.uid(),
        updated_at = clock_timestamp()
    WHERE id = old_row.id
      AND society_id = p_society_id;
    saved_id := p_visit_id;
  END IF;
  INSERT INTO public.audit_logs (
    society_id, actor_id, actor_role, action, entity_type, entity_id,
    "before", "after", request_id
  )
  VALUES (
    p_society_id, auth.uid(), 'admin', 'amc.visit.save',
    'amc_visit', saved_id::text,
    CASE WHEN p_visit_id IS NULL THEN NULL ELSE
      pg_catalog.jsonb_build_object(
        'visit_date', old_row.visit_date,
        'summary', old_row.summary,
        'technician', old_row.technician
      )
    END,
    pg_catalog.jsonb_build_object(
      'visit_date', p_visit_date,
      'summary', p_summary,
      'technician', p_technician
    ),
    p_request_trace
  );
  RETURN saved_id;
END;
$$;

REVOKE ALL ON FUNCTION public.amc_visit_save(
  uuid, uuid, uuid, date, text, text, text, timestamptz, uuid, text
) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.amc_visit_save(
  uuid, uuid, uuid, date, text, text, text, timestamptz, uuid, text
) TO authenticated;

CREATE OR REPLACE FUNCTION private.amc_file_readable(p_path text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT private.module_enabled(private.amc_file_scope(p_path), 'amc')
    AND private.has_role(
      private.amc_file_scope(p_path), ARRAY['admin', 'committee']::text[]
    )
    AND (
      (
        split_part(p_path, '/', 2) = auth.uid()::text
        AND private.has_role(
          private.amc_file_scope(p_path), ARRAY['admin']::text[]
        )
      )
      OR EXISTS (
        SELECT 1 FROM public.amc_contracts
        WHERE document_path = p_path
      )
      OR EXISTS (
        SELECT 1 FROM public.amc_visits
        WHERE document_path = p_path
      )
      OR EXISTS (
        SELECT 1 FROM public.amc_visit_revisions
        WHERE document_path = p_path
      )
    )
$$;

REVOKE ALL ON FUNCTION private.amc_file_readable(text)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.amc_file_readable(text)
  TO authenticated, service_role;
