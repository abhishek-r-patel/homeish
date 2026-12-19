-- Add private, versioned certificate applications without a public lookup or auto-approval.
CREATE TABLE public.tenancy_application_rules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  society_id uuid NOT NULL REFERENCES public.societies (id) ON DELETE RESTRICT,
  purpose text NOT NULL CHECK (purpose IN (
    'residence', 'address', 'sale', 'lease', 'property', 'bank_address',
    'status', 'clearance', 'parking', 'renovation', 'other'
  )),
  eligible_applicants text[] NOT NULL DEFAULT ARRAY['owner', 'tenant']::text[]
    CHECK (
      cardinality(eligible_applicants) BETWEEN 1 AND 3
      AND eligible_applicants <@ ARRAY['owner', 'tenant', 'resident']::text[]
    ),
  evidence_checklist text[] NOT NULL DEFAULT ARRAY[]::text[]
    CHECK (cardinality(evidence_checklist) <= 20),
  expires_in_days integer CHECK (expires_in_days BETWEEN 1 AND 3650),
  active boolean NOT NULL DEFAULT true,
  rule_version integer NOT NULL DEFAULT 1 CHECK (rule_version > 0),
  client_request_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  created_by uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_by uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  UNIQUE (society_id, id),
  UNIQUE (society_id, created_by, client_request_id),
  UNIQUE (society_id, purpose, rule_version)
);
CREATE UNIQUE INDEX tenancy_application_rules_active_idx
  ON public.tenancy_application_rules (society_id, purpose) WHERE active;
CREATE INDEX tenancy_application_rules_created_idx
  ON public.tenancy_application_rules (society_id, purpose, rule_version DESC);

CREATE TABLE public.tenancy_applications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  society_id uuid NOT NULL REFERENCES public.societies (id) ON DELETE RESTRICT,
  unit_id uuid NOT NULL,
  occupancy_id uuid NOT NULL,
  applicant_membership_id uuid NOT NULL,
  rule_id uuid NOT NULL,
  purpose text NOT NULL,
  policy_snapshot jsonb NOT NULL CHECK (jsonb_typeof(policy_snapshot) = 'object'),
  explanation text CHECK (
    explanation IS NULL OR (
      explanation = btrim(explanation) AND char_length(explanation) BETWEEN 1 AND 1000
    )
  ),
  evidence_references text CHECK (
    evidence_references IS NULL OR (
      evidence_references = btrim(evidence_references)
      AND char_length(evidence_references) BETWEEN 1 AND 1000
    )
  ),
  status text NOT NULL DEFAULT 'submitted' CHECK (status IN (
    'submitted', 'needs_information', 'refused', 'review_requested',
    'reopened', 'approved', 'issued', 'withdrawn', 'closed'
  )),
  reason text CHECK (
    reason IS NULL OR (
      reason = btrim(reason) AND char_length(reason) BETWEEN 1 AND 1000
    )
  ),
  submission_version integer NOT NULL DEFAULT 1 CHECK (submission_version > 0),
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  certificate_preparation jsonb CHECK (
    certificate_preparation IS NULL
    OR jsonb_typeof(certificate_preparation) = 'object'
  ),
  purge_after timestamptz,
  client_request_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  created_by uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_by uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  CONSTRAINT tenancy_applications_unit_fkey
    FOREIGN KEY (society_id, unit_id)
    REFERENCES public.units (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT tenancy_applications_occupancy_fkey
    FOREIGN KEY (society_id, occupancy_id)
    REFERENCES public.unit_occupants (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT tenancy_applications_applicant_fkey
    FOREIGN KEY (society_id, applicant_membership_id)
    REFERENCES public.memberships (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT tenancy_applications_rule_fkey
    FOREIGN KEY (society_id, rule_id)
    REFERENCES public.tenancy_application_rules (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT tenancy_applications_other_check
    CHECK (purpose <> 'other' OR explanation IS NOT NULL),
  UNIQUE (society_id, id),
  UNIQUE (society_id, created_by, client_request_id)
);
CREATE INDEX tenancy_applications_scope_idx
  ON public.tenancy_applications (society_id, status, created_at DESC, id);
CREATE INDEX tenancy_applications_applicant_idx
  ON public.tenancy_applications (society_id, applicant_membership_id, created_at DESC);
CREATE INDEX tenancy_applications_occupancy_idx
  ON public.tenancy_applications (society_id, occupancy_id, status, id);
CREATE INDEX tenancy_applications_purge_idx
  ON public.tenancy_applications (society_id, purge_after)
  WHERE purge_after IS NOT NULL;

CREATE TABLE public.tenancy_application_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  society_id uuid NOT NULL REFERENCES public.societies (id) ON DELETE RESTRICT,
  application_id uuid NOT NULL,
  action text NOT NULL CHECK (action IN (
    'submitted', 'resubmitted', 'needs_information', 'refused',
    'review_requested', 'review_reopened', 'review_upheld', 'approved',
    'issued', 'withdrawn', 'closed', 'revoked'
  )),
  version integer NOT NULL CHECK (version > 0),
  reason text CHECK (
    reason IS NULL OR (
      reason = btrim(reason) AND char_length(reason) BETWEEN 1 AND 1000
    )
  ),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  created_by uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  CONSTRAINT tenancy_application_events_application_fkey
    FOREIGN KEY (society_id, application_id)
    REFERENCES public.tenancy_applications (society_id, id) ON DELETE RESTRICT,
  UNIQUE (society_id, id)
);
CREATE INDEX tenancy_application_events_scope_idx
  ON public.tenancy_application_events (
    society_id, application_id, created_at, id
  );
CREATE UNIQUE INDEX tenancy_application_events_review_once_idx
  ON public.tenancy_application_events (society_id, application_id)
  WHERE action = 'review_requested';

CREATE TABLE public.tenancy_application_files (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  society_id uuid NOT NULL,
  application_id uuid NOT NULL,
  submission_version integer NOT NULL CHECK (submission_version > 0),
  path text NOT NULL UNIQUE CHECK (
    path = btrim(path) AND char_length(path) BETWEEN 1 AND 500
  ),
  content_type text NOT NULL CHECK (content_type IN (
    'application/pdf', 'image/jpeg', 'image/png'
  )),
  size_bytes integer NOT NULL CHECK (size_bytes BETWEEN 1 AND 5242880),
  purge_after timestamptz,
  deleted_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  created_by uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  CONSTRAINT tenancy_application_files_application_fkey
    FOREIGN KEY (society_id, application_id)
    REFERENCES public.tenancy_applications (society_id, id) ON DELETE RESTRICT,
  UNIQUE (society_id, id),
  UNIQUE (application_id, path)
);
CREATE INDEX tenancy_application_files_scope_idx
  ON public.tenancy_application_files (
    society_id, application_id, submission_version, created_at
  );
CREATE INDEX tenancy_application_files_purge_idx
  ON public.tenancy_application_files (society_id, purge_after)
  WHERE deleted_at IS NULL;

DO $$
DECLARE
  table_name text;
BEGIN
  FOREACH table_name IN ARRAY ARRAY[
    'tenancy_application_rules', 'tenancy_applications',
    'tenancy_application_events', 'tenancy_application_files'
  ] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', table_name);
    EXECUTE format(
      'REVOKE ALL ON public.%I FROM PUBLIC, anon, authenticated, service_role',
      table_name
    );
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR ALL TO authenticated USING (false) WITH CHECK (false)',
      table_name || '_no_direct_access',
      table_name
    );
  END LOOP;
END;
$$;
CREATE TRIGGER tenancy_application_rules_set_updated_at
  BEFORE UPDATE ON public.tenancy_application_rules
  FOR EACH ROW EXECUTE FUNCTION private.set_updated_at_and_actor();
CREATE FUNCTION private.tenancy_application_set_updated_at()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  NEW.updated_at := clock_timestamp();
  NEW.updated_by := coalesce(auth.uid(), OLD.updated_by);
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION private.tenancy_application_set_updated_at()
  FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER tenancy_applications_set_updated_at
  BEFORE UPDATE ON public.tenancy_applications
  FOR EACH ROW EXECUTE FUNCTION private.tenancy_application_set_updated_at();
CREATE TRIGGER tenancy_application_events_immutable
  BEFORE UPDATE OR DELETE ON public.tenancy_application_events
  FOR EACH ROW EXECUTE FUNCTION private.reject_append_only_mutation();
CREATE TRIGGER tenancy_application_events_no_truncate
  BEFORE TRUNCATE ON public.tenancy_application_events
  FOR EACH STATEMENT EXECUTE FUNCTION private.reject_append_only_mutation();
CREATE TRIGGER tenancy_application_files_no_truncate
  BEFORE TRUNCATE ON public.tenancy_application_files
  FOR EACH STATEMENT EXECUTE FUNCTION private.reject_append_only_mutation();

CREATE FUNCTION private.tenancy_application_applicant_type(
  p_occupancy public.unit_occupants
)
RETURNS text LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT CASE p_occupancy.relationship
    WHEN 'owner' THEN 'owner'
    WHEN 'tenant' THEN 'tenant'
    ELSE 'resident'
  END
$$;
REVOKE ALL ON FUNCTION private.tenancy_application_applicant_type(public.unit_occupants)
  FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION private.tenancy_application_can_read(
  p_society_id uuid, p_application public.tenancy_applications
)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT private.has_role(p_society_id, ARRAY['admin']::text[])
    OR EXISTS (
      SELECT 1 FROM public.memberships AS membership
      WHERE membership.society_id = p_society_id
        AND membership.id = p_application.applicant_membership_id
        AND membership.user_id = auth.uid()
        AND membership.status = 'active'
        AND 'resident' = ANY(membership.roles)
    )
$$;
REVOKE ALL ON FUNCTION private.tenancy_application_can_read(
  uuid, public.tenancy_applications
) FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION private.tenancy_application_file_access(
  p_path text, p_write boolean
)
RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  target_society_id uuid;
  target_occupancy_id uuid;
  occupancy public.unit_occupants;
  application public.tenancy_applications;
BEGIN
  IF p_path IS NULL OR split_part(p_path, '/', 2) <> 'applications'
    OR p_path !~ (
      '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}' ||
      '/applications/[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}' ||
      '/[0-9a-f-]+\.(pdf|jpg|png)$'
    )
  THEN RETURN false; END IF;
  BEGIN
    target_society_id := split_part(p_path, '/', 1)::uuid;
    target_occupancy_id := split_part(p_path, '/', 3)::uuid;
  EXCEPTION WHEN invalid_text_representation THEN RETURN false;
  END;
  IF auth.uid() IS NULL OR NOT private.module_enabled(target_society_id, 'tenancy')
    OR NOT private.is_member(target_society_id)
  THEN RETURN false; END IF;
  SELECT * INTO occupancy FROM public.unit_occupants
  WHERE society_id = target_society_id AND id = target_occupancy_id;
  IF NOT FOUND THEN RETURN false; END IF;
  SELECT * INTO application FROM public.tenancy_applications AS item
  WHERE item.society_id = target_society_id AND EXISTS (
    SELECT 1 FROM public.tenancy_application_files AS file
    WHERE file.application_id = item.id AND file.path = p_path
      AND file.deleted_at IS NULL
  )
  ORDER BY item.created_at DESC LIMIT 1;
  IF p_write THEN
    RETURN application.id IS NULL
      AND private.society_writable(target_society_id)
      AND occupancy.status = 'active'
      AND EXISTS (
        SELECT 1 FROM public.memberships AS membership
        WHERE membership.society_id = target_society_id
          AND membership.id = occupancy.membership_id
          AND membership.user_id = auth.uid()
          AND membership.status = 'active'
          AND 'resident' = ANY(membership.roles)
      );
  END IF;
  RETURN application.id IS NOT NULL
    AND private.tenancy_application_can_read(target_society_id, application)
    AND (application.purge_after IS NULL OR application.purge_after > clock_timestamp());
END;
$$;
REVOKE ALL ON FUNCTION private.tenancy_application_file_access(text, boolean)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.tenancy_application_file_access(text, boolean)
  TO authenticated, service_role;
CREATE POLICY tenancy_application_files_read ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'tenancy-files'
    AND private.tenancy_application_file_access(name, false)
  );
CREATE POLICY tenancy_application_files_insert ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'tenancy-files'
    AND private.tenancy_application_file_access(name, true)
  );

CREATE FUNCTION public.tenancy_application_upload_path(
  p_society_id uuid, p_occupancy_id uuid, p_content_type text, p_size_bytes integer
)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  path text;
BEGIN
  PERFORM private.tenancy_authorize(p_society_id, ARRAY['resident']::text[], true);
  IF p_content_type NOT IN ('application/pdf', 'image/jpeg', 'image/png')
    OR p_size_bytes NOT BETWEEN 1 AND 5242880
  THEN RAISE EXCEPTION 'Use a private PDF, JPG or PNG up to 5 MiB.'
    USING ERRCODE = '22023'; END IF;
  path := p_society_id::text || '/applications/' || p_occupancy_id::text || '/'
    || gen_random_uuid()::text || '.'
    || CASE p_content_type WHEN 'application/pdf' THEN 'pdf'
      WHEN 'image/jpeg' THEN 'jpg' ELSE 'png' END;
  IF NOT private.tenancy_application_file_access(path, true) THEN
    RAISE EXCEPTION 'Application upload access is required.' USING ERRCODE = '42501';
  END IF;
  RETURN path;
END;
$$;

CREATE FUNCTION public.tenancy_application_rule_save(
  p_society_id uuid, p_purpose text, p_eligible_applicants text[],
  p_evidence_checklist text[], p_expires_in_days integer, p_active boolean,
  p_client_request_id uuid, p_request_id text
)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  rule_id uuid;
  next_version integer;
BEGIN
  PERFORM private.tenancy_authorize(p_society_id, ARRAY['admin']::text[], true);
  IF p_purpose IS NULL OR p_purpose NOT IN (
    'residence', 'address', 'sale', 'lease', 'property', 'bank_address',
    'status', 'clearance', 'parking', 'renovation', 'other'
  ) OR p_eligible_applicants IS NULL
    OR cardinality(p_eligible_applicants) NOT BETWEEN 1 AND 3
    OR cardinality(p_evidence_checklist) > 20
    OR (p_expires_in_days IS NOT NULL AND p_expires_in_days NOT BETWEEN 1 AND 3650)
    OR (p_purpose = 'other' AND p_active
      AND cardinality(p_evidence_checklist) = 0)
    OR EXISTS (
      SELECT 1 FROM unnest(p_eligible_applicants) AS applicant
      WHERE applicant NOT IN ('owner', 'tenant', 'resident')
    )
  THEN RAISE EXCEPTION 'Enter a valid application rule.' USING ERRCODE = '22023'; END IF;
  SELECT id INTO rule_id FROM public.tenancy_application_rules
  WHERE society_id = p_society_id AND created_by = auth.uid()
    AND client_request_id = p_client_request_id;
  IF FOUND THEN RETURN rule_id; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(
    'tenancy-application-rule:' || p_society_id::text || ':' || p_purpose, 0
  ));
  SELECT coalesce(max(rule_version), 0) + 1 INTO next_version
  FROM public.tenancy_application_rules
  WHERE society_id = p_society_id AND purpose = p_purpose;
  IF p_active THEN
    UPDATE public.tenancy_application_rules
    SET active = false
    WHERE society_id = p_society_id AND purpose = p_purpose AND active;
  END IF;
  INSERT INTO public.tenancy_application_rules (
    society_id, purpose, eligible_applicants, evidence_checklist,
    expires_in_days, active, rule_version, client_request_id, created_by, updated_by
  ) VALUES (
    p_society_id, p_purpose, p_eligible_applicants,
    coalesce(p_evidence_checklist, ARRAY[]::text[]),
    p_expires_in_days, p_active, next_version, p_client_request_id,
    auth.uid(), auth.uid()
  ) RETURNING id INTO rule_id;
  INSERT INTO public.audit_logs (
    society_id, actor_id, actor_role, action, entity_type, entity_id,
    "after", request_id
  ) VALUES (
    p_society_id, auth.uid(), 'admin', 'tenancy.application.rule.save',
    'tenancy_application_rule', rule_id::text,
    jsonb_build_object('purpose', p_purpose, 'version', next_version),
    p_request_id
  );
  RETURN rule_id;
END;
$$;

CREATE FUNCTION private.tenancy_application_eligibility(
  p_society_id uuid, p_occupancy public.unit_occupants, p_rule public.tenancy_application_rules
)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT p_occupancy.status = 'active'
    AND EXISTS (
      SELECT 1 FROM public.memberships AS membership
      WHERE membership.society_id = p_society_id
        AND membership.id = p_occupancy.membership_id
        AND membership.user_id = auth.uid()
        AND membership.status = 'active'
        AND 'resident' = ANY(membership.roles)
    )
    AND private.tenancy_application_applicant_type(p_occupancy) =
      ANY(p_rule.eligible_applicants)
    AND (
      p_rule.purpose <> 'parking'
      OR EXISTS (
        SELECT 1 FROM public.parking_allocations AS allocation
        WHERE allocation.society_id = p_society_id
          AND allocation.unit_id = p_occupancy.unit_id
          AND allocation.ended_at IS NULL
      )
    )
    AND (p_rule.purpose <> 'sale' OR p_occupancy.relationship = 'owner')
    AND (
      p_rule.purpose <> 'property'
      OR p_occupancy.relationship = 'owner'
    )
    AND (
      p_rule.purpose <> 'lease'
      OR p_occupancy.relationship = 'owner'
    )
    AND (
      p_rule.purpose NOT IN ('residence', 'address', 'bank_address')
      OR p_occupancy.status = 'active'
    )
$$;
REVOKE ALL ON FUNCTION private.tenancy_application_eligibility(
  uuid, public.unit_occupants, public.tenancy_application_rules
) FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION public.tenancy_application_submit(
  p_society_id uuid, p_application_id uuid, p_occupancy_id uuid,
  p_purpose text, p_explanation text, p_references text, p_paths text[],
  p_expected_version integer, p_client_request_id uuid, p_request_id text
)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  occupancy public.unit_occupants;
  rule public.tenancy_application_rules;
  application public.tenancy_applications;
  snapshot jsonb;
  path text;
  object storage.objects;
  next_submission_version integer;
  result_id uuid;
BEGIN
  PERFORM private.tenancy_authorize(p_society_id, ARRAY['resident']::text[], true);
  IF cardinality(coalesce(p_paths, ARRAY[]::text[])) > 5
    OR (p_purpose = 'other' AND (p_explanation IS NULL OR btrim(p_explanation) = ''))
  THEN RAISE EXCEPTION 'Enter a valid application and no more than five files.'
    USING ERRCODE = '22023'; END IF;
  SELECT * INTO occupancy FROM public.unit_occupants
  WHERE society_id = p_society_id AND id = p_occupancy_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Choose an active household occupancy.'
    USING ERRCODE = 'P0002'; END IF;
  IF p_application_id IS NULL THEN
    SELECT id INTO result_id FROM public.tenancy_applications
    WHERE society_id = p_society_id AND created_by = auth.uid()
      AND client_request_id = p_client_request_id;
    IF FOUND THEN RETURN result_id; END IF;
    SELECT * INTO rule FROM public.tenancy_application_rules
    WHERE society_id = p_society_id AND purpose = p_purpose AND active
    ORDER BY rule_version DESC LIMIT 1;
    IF NOT FOUND THEN RAISE EXCEPTION 'This purpose is not open for applications.'
      USING ERRCODE = '23505'; END IF;
    IF NOT private.tenancy_application_eligibility(p_society_id, occupancy, rule)
    THEN RAISE EXCEPTION 'This application is not available for the selected occupancy.'
      USING ERRCODE = '42501'; END IF;
    snapshot := jsonb_build_object(
      'rule_id', rule.id, 'rule_version', rule.rule_version,
      'eligible_applicants', to_jsonb(rule.eligible_applicants),
      'evidence_checklist', to_jsonb(rule.evidence_checklist),
      'expires_in_days', rule.expires_in_days
    );
    INSERT INTO public.tenancy_applications (
      society_id, unit_id, occupancy_id, applicant_membership_id, rule_id,
      purpose, policy_snapshot, explanation, evidence_references,
      client_request_id, created_by, updated_by
    ) VALUES (
      p_society_id, occupancy.unit_id, occupancy.id, occupancy.membership_id,
      rule.id, rule.purpose, snapshot, nullif(btrim(p_explanation), ''),
      nullif(btrim(p_references), ''), p_client_request_id, auth.uid(), auth.uid()
    ) RETURNING * INTO application;
    next_submission_version := 1;
  ELSE
    SELECT * INTO application FROM public.tenancy_applications
    WHERE society_id = p_society_id AND id = p_application_id
      AND created_by = auth.uid()
    FOR UPDATE;
    IF NOT FOUND OR application.applicant_membership_id <>
      occupancy.membership_id OR application.occupancy_id <> occupancy.id
      OR application.status NOT IN ('needs_information', 'reopened')
    THEN RAISE EXCEPTION 'This application is not available for resubmission.'
      USING ERRCODE = '23505'; END IF;
    PERFORM private.tenancy_assert_version(application.version, p_expected_version);
    SELECT * INTO rule FROM public.tenancy_application_rules
    WHERE society_id = p_society_id AND id = application.rule_id;
    IF NOT private.tenancy_application_eligibility(p_society_id, occupancy, rule)
    THEN RAISE EXCEPTION 'Continuing application eligibility is required.'
      USING ERRCODE = '42501'; END IF;
    next_submission_version := application.submission_version + 1;
    UPDATE public.tenancy_applications
    SET explanation = nullif(btrim(p_explanation), ''),
      evidence_references = nullif(btrim(p_references), ''),
      status = 'submitted', reason = NULL,
      submission_version = next_submission_version,
      version = version + 1, purge_after = NULL
    WHERE id = application.id RETURNING * INTO application;
  END IF;
  FOREACH path IN ARRAY coalesce(p_paths, ARRAY[]::text[])
  LOOP
    SELECT * INTO object FROM storage.objects
    WHERE bucket_id = 'tenancy-files' AND name = path;
    IF NOT FOUND
      OR NOT private.tenancy_application_file_access(path, true)
      OR coalesce((object.metadata ->> 'size')::integer, 0) NOT BETWEEN 1 AND 5242880
      OR object.metadata ->> 'mimetype' NOT IN (
        'application/pdf', 'image/jpeg', 'image/png'
      )
    THEN RAISE EXCEPTION 'Upload and attach only the approved private evidence.'
      USING ERRCODE = '23514'; END IF;
    INSERT INTO public.tenancy_application_files (
      society_id, application_id, submission_version, path,
      content_type, size_bytes, created_by
    ) VALUES (
      p_society_id, application.id, next_submission_version, path,
      object.metadata ->> 'mimetype',
      (object.metadata ->> 'size')::integer, auth.uid()
    );
  END LOOP;
  INSERT INTO public.tenancy_application_events (
    society_id, application_id, action, version, created_by
  ) VALUES (
    p_society_id, application.id,
    CASE WHEN p_application_id IS NULL THEN 'submitted' ELSE 'resubmitted' END,
    application.version, auth.uid()
  );
  INSERT INTO public.audit_logs (
    society_id, actor_id, actor_role, action, entity_type, entity_id,
    "after", request_id
  ) VALUES (
    p_society_id, auth.uid(), 'resident', 'tenancy.application.submit',
    'tenancy_application', application.id::text,
    jsonb_build_object(
      'purpose', application.purpose, 'version', application.version
    ), p_request_id
  );
  RETURN application.id;
END;
$$;

CREATE FUNCTION public.tenancy_application_decide(
  p_society_id uuid, p_application_id uuid, p_expected_version integer,
  p_decision text, p_reason text, p_request_id text
)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  application public.tenancy_applications;
BEGIN
  PERFORM private.tenancy_authorize(p_society_id, ARRAY['admin']::text[], true);
  SELECT * INTO application FROM public.tenancy_applications
  WHERE society_id = p_society_id AND id = p_application_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Application not found.' USING ERRCODE = 'P0002'; END IF;
  PERFORM private.tenancy_assert_version(application.version, p_expected_version);
  IF application.status NOT IN ('submitted', 'reopened')
    OR p_decision NOT IN ('needs_information', 'refused', 'approved', 'closed')
    OR (p_decision <> 'approved' AND nullif(btrim(p_reason), '') IS NULL)
  THEN RAISE EXCEPTION 'The application cannot receive this decision.'
    USING ERRCODE = '23505'; END IF;
  UPDATE public.tenancy_applications
  SET status = p_decision, reason = nullif(btrim(p_reason), ''),
    version = version + 1,
    purge_after = CASE WHEN p_decision IN ('refused', 'closed')
      THEN clock_timestamp() + interval '30 days' ELSE NULL END
  WHERE id = application.id RETURNING * INTO application;
  INSERT INTO public.tenancy_application_events (
    society_id, application_id, action, version, reason, created_by
  ) VALUES (
    p_society_id, application.id, p_decision, application.version,
    nullif(btrim(p_reason), ''), auth.uid()
  );
  INSERT INTO public.audit_logs (
    society_id, actor_id, actor_role, action, entity_type, entity_id,
    "after", request_id
  ) VALUES (
    p_society_id, auth.uid(), 'admin', 'tenancy.application.decide',
    'tenancy_application', application.id::text,
    jsonb_build_object('decision', p_decision, 'version', application.version),
    p_request_id
  );
  RETURN application.id;
END;
$$;

CREATE FUNCTION public.tenancy_application_review(
  p_society_id uuid, p_application_id uuid, p_expected_version integer,
  p_action text, p_reason text, p_request_id text
)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  application public.tenancy_applications;
  decision text;
BEGIN
  PERFORM private.tenancy_authorize(
    p_society_id, CASE WHEN p_action = 'request' THEN ARRAY['resident']::text[]
      ELSE ARRAY['admin']::text[] END, true
  );
  IF p_reason IS NULL OR char_length(btrim(p_reason)) NOT BETWEEN 1 AND 1000
    OR p_action NOT IN ('request', 'reopened', 'upheld')
  THEN RAISE EXCEPTION 'Enter a review action and reason.' USING ERRCODE = '22023'; END IF;
  SELECT * INTO application FROM public.tenancy_applications
  WHERE society_id = p_society_id AND id = p_application_id FOR UPDATE;
  IF NOT FOUND OR NOT private.tenancy_application_can_read(
    p_society_id, application
  ) THEN RAISE EXCEPTION 'Application not found.' USING ERRCODE = 'P0002'; END IF;
  PERFORM private.tenancy_assert_version(application.version, p_expected_version);
  IF p_action = 'request' THEN
    IF application.status <> 'refused' OR NOT EXISTS (
      SELECT 1 FROM public.memberships AS membership
      WHERE membership.society_id = p_society_id
        AND membership.id = application.applicant_membership_id
        AND membership.user_id = auth.uid()
        AND membership.status = 'active'
    ) OR EXISTS (
      SELECT 1 FROM public.tenancy_application_events
      WHERE application_id = application.id AND action = 'review_requested'
    ) THEN RAISE EXCEPTION 'Only one review may be requested after a refusal.'
      USING ERRCODE = '23505'; END IF;
    decision := 'review_requested';
  ELSE
    IF application.status <> 'review_requested' THEN
      RAISE EXCEPTION 'No review is awaiting a decision.' USING ERRCODE = '23505';
    END IF;
    decision := CASE p_action WHEN 'reopened' THEN 'reopened' ELSE 'refused' END;
  END IF;
  UPDATE public.tenancy_applications
  SET status = decision, reason = btrim(p_reason),
    version = version + 1,
    purge_after = CASE WHEN p_action = 'upheld'
      THEN clock_timestamp() + interval '30 days' ELSE NULL END
  WHERE id = application.id RETURNING * INTO application;
  INSERT INTO public.tenancy_application_events (
    society_id, application_id, action, version, reason, created_by
  ) VALUES (
    p_society_id, application.id,
    CASE p_action
      WHEN 'request' THEN 'review_requested'
      WHEN 'reopened' THEN 'review_reopened'
      ELSE 'review_upheld'
    END,
    application.version, btrim(p_reason), auth.uid()
  );
  RETURN application.id;
END;
$$;

CREATE FUNCTION public.tenancy_application_withdraw(
  p_society_id uuid, p_application_id uuid, p_expected_version integer,
  p_reason text, p_request_id text
)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  application public.tenancy_applications;
BEGIN
  PERFORM private.tenancy_authorize(p_society_id, ARRAY['resident']::text[], true);
  SELECT * INTO application FROM public.tenancy_applications
  WHERE society_id = p_society_id AND id = p_application_id
    AND created_by = auth.uid() FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Application not found.' USING ERRCODE = 'P0002'; END IF;
  PERFORM private.tenancy_assert_version(application.version, p_expected_version);
  IF application.status NOT IN (
    'submitted', 'needs_information', 'refused', 'review_requested',
    'reopened', 'approved'
  ) THEN RAISE EXCEPTION 'The application cannot be withdrawn.'
    USING ERRCODE = '23505'; END IF;
  UPDATE public.tenancy_applications
  SET status = 'withdrawn', reason = btrim(p_reason), version = version + 1,
    purge_after = clock_timestamp() + interval '30 days',
    certificate_preparation = NULL
  WHERE id = application.id RETURNING * INTO application;
  INSERT INTO public.tenancy_application_events (
    society_id, application_id, action, version, reason, created_by
  ) VALUES (
    p_society_id, application.id, 'withdrawn', application.version,
    btrim(p_reason), auth.uid()
  );
  RETURN application.id;
END;
$$;

CREATE FUNCTION public.tenancy_applications_workspace(p_society_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  is_admin boolean;
  is_committee boolean;
BEGIN
  PERFORM private.tenancy_authorize(
    p_society_id, ARRAY['admin', 'committee', 'resident']::text[], false
  );
  is_admin := private.has_role(p_society_id, ARRAY['admin']::text[]);
  is_committee := private.has_role(p_society_id, ARRAY['committee']::text[]);
  RETURN jsonb_build_object(
    'today', private.housekeeping_local_date(p_society_id),
    'can_manage', is_admin,
    'can_apply', private.has_role(p_society_id, ARRAY['resident']::text[]),
    'can_write', private.society_writable(p_society_id),
    'occupancies', CASE WHEN is_admin OR is_committee THEN '[]'::jsonb ELSE coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'id', occupant.id, 'unit_id', occupant.unit_id, 'unit_number', unit.number,
        'applicant_type', private.tenancy_application_applicant_type(occupant)
      ) ORDER BY unit.number, occupant.id)
      FROM public.unit_occupants AS occupant
      JOIN public.units AS unit
        ON unit.society_id = occupant.society_id AND unit.id = occupant.unit_id
      JOIN public.memberships AS membership
        ON membership.society_id = occupant.society_id
       AND membership.id = occupant.membership_id
      WHERE occupant.society_id = p_society_id AND occupant.status = 'active'
        AND membership.user_id = auth.uid() AND membership.status = 'active'
    ), '[]'::jsonb) END,
    'rules', CASE WHEN is_committee THEN '[]'::jsonb ELSE coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'id', rule.id, 'purpose', rule.purpose,
        'eligible_applicants', to_jsonb(rule.eligible_applicants),
        'evidence_checklist', to_jsonb(rule.evidence_checklist),
        'expires_in_days', rule.expires_in_days, 'active', rule.active,
        'rule_version', rule.rule_version
      ) ORDER BY rule.purpose, rule.rule_version DESC)
      FROM public.tenancy_application_rules AS rule
      WHERE rule.society_id = p_society_id
        AND (is_admin OR rule.active)
    ), '[]'::jsonb) END,
    'applications', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'id', application.id, 'occupancy_id', application.occupancy_id,
        'unit_id', application.unit_id,
        'unit_number', CASE WHEN is_committee THEN 'Private unit'
          ELSE unit.number END,
        'applicant_name', CASE WHEN is_committee THEN 'Private applicant'
          ELSE coalesce(profile.full_name, profile.email) END,
        'purpose', application.purpose,
        'explanation', CASE WHEN is_committee THEN NULL ELSE application.explanation END,
        'references',
        CASE WHEN is_committee THEN NULL ELSE application.evidence_references END,
        'status', application.status,
        'reason', CASE WHEN is_committee THEN NULL ELSE application.reason END,
        'policy_snapshot', application.policy_snapshot,
        'submission_version', application.submission_version,
        'version', application.version,
        'created_at', application.created_at, 'updated_at', application.updated_at,
        'can_edit', NOT is_admin AND NOT is_committee
          AND application.created_by = auth.uid()
          AND application.status IN ('needs_information', 'reopened'),
        'files', CASE WHEN is_admin OR (
          NOT is_committee AND application.created_by = auth.uid()
        ) THEN coalesce((
          SELECT jsonb_agg(jsonb_build_object(
            'id', file.id, 'path', file.path, 'content_type', file.content_type,
            'size_bytes', file.size_bytes, 'created_at', file.created_at
          ) ORDER BY file.created_at, file.id)
          FROM public.tenancy_application_files AS file
          WHERE file.society_id = application.society_id
            AND file.application_id = application.id
            AND file.deleted_at IS NULL
        ), '[]'::jsonb) ELSE '[]'::jsonb END,
        'certificates', '[]'::jsonb,
        'events', CASE WHEN is_committee THEN '[]'::jsonb ELSE coalesce((
          SELECT jsonb_agg(jsonb_build_object(
            'id', event.id, 'action', event.action, 'version', event.version,
            'reason', event.reason, 'created_at', event.created_at
          ) ORDER BY event.created_at, event.id)
          FROM public.tenancy_application_events AS event
          WHERE event.society_id = application.society_id
            AND event.application_id = application.id
        ), '[]'::jsonb) END
      ) ORDER BY application.created_at DESC, application.id)
      FROM public.tenancy_applications AS application
      JOIN public.units AS unit
        ON unit.society_id = application.society_id AND unit.id = application.unit_id
      JOIN public.memberships AS applicant
        ON applicant.society_id = application.society_id
       AND applicant.id = application.applicant_membership_id
      LEFT JOIN public.profiles AS profile ON profile.id = applicant.user_id
      WHERE application.society_id = p_society_id AND (
        is_admin OR is_committee OR application.created_by = auth.uid()
      )
    ), '[]'::jsonb)
  );
END;
$$;

CREATE FUNCTION public.tenancy_application_cleanup(p_society_id uuid, p_now timestamptz)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  file record;
  removed integer := 0;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'Service role required.' USING ERRCODE = '42501';
  END IF;
  FOR file IN
    SELECT item.id, item.path
    FROM public.tenancy_application_files AS item
    JOIN public.tenancy_applications AS application
      ON application.society_id = item.society_id
     AND application.id = item.application_id
    WHERE item.society_id = p_society_id AND item.deleted_at IS NULL
      AND (
        item.purge_after <= p_now
        OR (
          application.purge_after IS NOT NULL
          AND application.purge_after <= p_now
          AND NOT EXISTS (
            SELECT 1 FROM public.tenancy_application_events AS event
            WHERE event.application_id = application.id
              AND event.action = 'review_requested'
              AND application.status = 'review_requested'
          )
        )
      )
    FOR UPDATE OF item
  LOOP
    UPDATE public.tenancy_application_files
    SET deleted_at = p_now WHERE id = file.id;
    PERFORM pg_notify('homeish_storage_delete', 'tenancy-files:' || file.path);
    removed := removed + 1;
  END LOOP;
  RETURN removed;
END;
$$;

REVOKE ALL ON FUNCTION public.tenancy_application_upload_path(uuid, uuid, text, integer)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.tenancy_application_rule_save(
  uuid, text, text[], text[], integer, boolean, uuid, text
) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.tenancy_application_submit(
  uuid, uuid, uuid, text, text, text, text[], integer, uuid, text
) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.tenancy_application_decide(
  uuid, uuid, integer, text, text, text
) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.tenancy_application_review(
  uuid, uuid, integer, text, text, text
) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.tenancy_application_withdraw(
  uuid, uuid, integer, text, text
) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.tenancy_applications_workspace(uuid)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.tenancy_application_cleanup(uuid, timestamptz)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.tenancy_application_upload_path(uuid, uuid, text, integer)
  TO authenticated;
GRANT EXECUTE ON FUNCTION public.tenancy_application_rule_save(
  uuid, text, text[], text[], integer, boolean, uuid, text
) TO authenticated;
GRANT EXECUTE ON FUNCTION public.tenancy_application_submit(
  uuid, uuid, uuid, text, text, text, text[], integer, uuid, text
) TO authenticated;
GRANT EXECUTE ON FUNCTION public.tenancy_application_decide(
  uuid, uuid, integer, text, text, text
) TO authenticated;
GRANT EXECUTE ON FUNCTION public.tenancy_application_review(
  uuid, uuid, integer, text, text, text
) TO authenticated;
GRANT EXECUTE ON FUNCTION public.tenancy_application_withdraw(
  uuid, uuid, integer, text, text
) TO authenticated;
GRANT EXECUTE ON FUNCTION public.tenancy_applications_workspace(uuid)
  TO authenticated;
GRANT EXECUTE ON FUNCTION public.tenancy_application_cleanup(uuid, timestamptz)
  TO service_role;
