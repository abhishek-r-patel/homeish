-- Keep inspection, dispute, closure and external deposit evidence as separate outcomes.
CREATE TABLE public.tenancy_permit_inspections (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  society_id uuid NOT NULL REFERENCES public.societies (id) ON DELETE RESTRICT,
  permit_id uuid NOT NULL,
  assigned_membership_id uuid,
  phase text NOT NULL CHECK (phase IN ('before', 'after', 'recheck')),
  result text NOT NULL CHECK (result IN ('passed', 'issue', 'not_started')),
  notes text NOT NULL CHECK (
    notes = btrim(notes) AND char_length(notes) BETWEEN 1 AND 2000
  ),
  evidence_path text CHECK (
    evidence_path IS NULL OR (
      evidence_path = btrim(evidence_path)
      AND char_length(evidence_path) BETWEEN 1 AND 500
    )
  ),
  client_request_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  created_by uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  CONSTRAINT tenancy_permit_inspections_permit_fkey
    FOREIGN KEY (society_id, permit_id)
    REFERENCES public.tenancy_work_permits (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT tenancy_permit_inspections_member_fkey
    FOREIGN KEY (society_id, assigned_membership_id)
    REFERENCES public.memberships (society_id, id) ON DELETE RESTRICT,
  UNIQUE (society_id, id),
  UNIQUE (society_id, created_by, client_request_id),
  CONSTRAINT tenancy_permit_inspections_evidence_check
    CHECK (result = 'not_started' OR evidence_path IS NOT NULL)
);
CREATE INDEX tenancy_permit_inspections_scope_idx
  ON public.tenancy_permit_inspections (
    society_id, permit_id, phase, created_at DESC, id
  );
CREATE INDEX tenancy_permit_inspections_assigned_idx
  ON public.tenancy_permit_inspections (
    society_id, assigned_membership_id, phase, created_at DESC
  );

CREATE TABLE public.tenancy_permit_disputes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  society_id uuid NOT NULL REFERENCES public.societies (id) ON DELETE RESTRICT,
  permit_id uuid NOT NULL,
  summary text NOT NULL CHECK (
    summary = btrim(summary) AND char_length(summary) BETWEEN 1 AND 2000
  ),
  evidence_path text CHECK (
    evidence_path IS NULL OR (
      evidence_path = btrim(evidence_path)
      AND char_length(evidence_path) BETWEEN 1 AND 500
    )
  ),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'resolved')),
  outcome text CHECK (
    outcome IS NULL OR (
      outcome = btrim(outcome) AND char_length(outcome) BETWEEN 1 AND 2000
    )
  ),
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  resolved_at timestamptz,
  resolved_by uuid REFERENCES public.profiles (id) ON DELETE RESTRICT,
  client_request_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  created_by uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  CONSTRAINT tenancy_permit_disputes_permit_fkey
    FOREIGN KEY (society_id, permit_id)
    REFERENCES public.tenancy_work_permits (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT tenancy_permit_disputes_state_check CHECK (
    (status = 'resolved') = (outcome IS NOT NULL)
    AND (status = 'resolved') = (resolved_at IS NOT NULL)
    AND (status = 'resolved') = (resolved_by IS NOT NULL)
  ),
  UNIQUE (society_id, id),
  UNIQUE (society_id, created_by, client_request_id)
);
CREATE INDEX tenancy_permit_disputes_scope_idx
  ON public.tenancy_permit_disputes (
    society_id, permit_id, status, created_at DESC, id
  );

CREATE TABLE public.tenancy_permit_deposit_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  society_id uuid NOT NULL REFERENCES public.societies (id) ON DELETE RESTRICT,
  permit_id uuid NOT NULL,
  kind text NOT NULL CHECK (kind IN ('receipt', 'refund', 'retention')),
  amount_paise bigint NOT NULL CHECK (amount_paise > 0),
  effective_on date NOT NULL,
  external_reference text NOT NULL CHECK (
    external_reference = btrim(external_reference)
    AND char_length(external_reference) BETWEEN 1 AND 160
  ),
  reason text CHECK (
    reason IS NULL OR (
      reason = btrim(reason) AND char_length(reason) BETWEEN 1 AND 1000
    )
  ),
  evidence_path text CHECK (
    evidence_path IS NULL OR (
      evidence_path = btrim(evidence_path)
      AND char_length(evidence_path) BETWEEN 1 AND 500
    )
  ),
  client_request_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  created_by uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  CONSTRAINT tenancy_permit_deposit_events_permit_fkey
    FOREIGN KEY (society_id, permit_id)
    REFERENCES public.tenancy_work_permits (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT tenancy_permit_deposit_events_retention_check CHECK (
    kind <> 'retention' OR (reason IS NOT NULL AND evidence_path IS NOT NULL)
  ),
  UNIQUE (society_id, id),
  UNIQUE (society_id, created_by, client_request_id)
);
CREATE INDEX tenancy_permit_deposit_events_scope_idx
  ON public.tenancy_permit_deposit_events (
    society_id, permit_id, effective_on, created_at, id
  );

DO $$
DECLARE
  table_name text;
BEGIN
  FOREACH table_name IN ARRAY ARRAY[
    'tenancy_permit_inspections', 'tenancy_permit_disputes',
    'tenancy_permit_deposit_events'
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
CREATE TRIGGER tenancy_permit_inspections_immutable
  BEFORE UPDATE OR DELETE ON public.tenancy_permit_inspections
  FOR EACH ROW EXECUTE FUNCTION private.reject_append_only_mutation();
CREATE TRIGGER tenancy_permit_inspections_no_truncate
  BEFORE TRUNCATE ON public.tenancy_permit_inspections
  FOR EACH STATEMENT EXECUTE FUNCTION private.reject_append_only_mutation();
CREATE TRIGGER tenancy_permit_deposit_events_immutable
  BEFORE UPDATE OR DELETE ON public.tenancy_permit_deposit_events
  FOR EACH ROW EXECUTE FUNCTION private.reject_append_only_mutation();
CREATE TRIGGER tenancy_permit_deposit_events_no_truncate
  BEFORE TRUNCATE ON public.tenancy_permit_deposit_events
  FOR EACH STATEMENT EXECUTE FUNCTION private.reject_append_only_mutation();

CREATE FUNCTION private.tenancy_permit_evidence_file_access(
  p_path text, p_write boolean
)
RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  target_society_id uuid;
  target_permit_id uuid;
  permit public.tenancy_work_permits;
BEGIN
  IF p_path IS NULL OR split_part(p_path, '/', 2) <> 'permits'
    OR p_path !~ (
      '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}' ||
      '/permits/[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}' ||
      '/[0-9a-f-]+\.(pdf|jpg|png)$'
    )
  THEN RETURN false; END IF;
  BEGIN
    target_society_id := split_part(p_path, '/', 1)::uuid;
    target_permit_id := split_part(p_path, '/', 3)::uuid;
  EXCEPTION WHEN invalid_text_representation THEN RETURN false;
  END;
  SELECT * INTO permit FROM public.tenancy_work_permits
  WHERE society_id = target_society_id AND id = target_permit_id;
  IF NOT FOUND OR auth.uid() IS NULL
    OR NOT private.module_enabled(target_society_id, 'tenancy')
  THEN RETURN false; END IF;
  IF p_write THEN
    RETURN private.society_writable(target_society_id)
      AND (
        private.has_role(target_society_id, ARRAY['admin']::text[])
        OR private.tenancy_permit_can_read(target_society_id, permit)
        OR (
          private.has_role(target_society_id, ARRAY['hk_supervisor']::text[])
          AND EXISTS (
            SELECT 1 FROM public.tenancy_permit_inspections AS inspection
            JOIN public.memberships AS membership
              ON membership.society_id = inspection.society_id
             AND membership.id = inspection.assigned_membership_id
            WHERE inspection.permit_id = permit.id
              AND membership.user_id = auth.uid()
          )
        )
      );
  END IF;
  RETURN private.has_role(target_society_id, ARRAY['admin']::text[])
    OR private.tenancy_permit_can_read(target_society_id, permit)
    OR (
      private.has_role(target_society_id, ARRAY['hk_supervisor']::text[])
      AND EXISTS (
        SELECT 1 FROM public.tenancy_permit_inspections AS inspection
        JOIN public.memberships AS membership
          ON membership.society_id = inspection.society_id
         AND membership.id = inspection.assigned_membership_id
        WHERE inspection.permit_id = permit.id
          AND membership.user_id = auth.uid()
          AND inspection.evidence_path = p_path
      )
    );
END;
$$;
REVOKE ALL ON FUNCTION private.tenancy_permit_evidence_file_access(text, boolean)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.tenancy_permit_evidence_file_access(text, boolean)
  TO authenticated, service_role;
CREATE POLICY tenancy_permit_evidence_files_read ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'tenancy-files'
    AND private.tenancy_permit_evidence_file_access(name, false)
  );
CREATE POLICY tenancy_permit_evidence_files_insert ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'tenancy-files'
    AND private.tenancy_permit_evidence_file_access(name, true)
  );

CREATE FUNCTION public.tenancy_permit_evidence_upload_path(
  p_society_id uuid, p_permit_id uuid, p_content_type text, p_size_bytes integer
)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  path text;
BEGIN
  PERFORM private.tenancy_authorize(
    p_society_id, ARRAY['admin', 'resident', 'hk_supervisor']::text[], true
  );
  IF p_content_type NOT IN ('application/pdf', 'image/jpeg', 'image/png')
    OR p_size_bytes NOT BETWEEN 1 AND 5242880
  THEN RAISE EXCEPTION 'Use a private PDF, JPG or PNG up to 5 MiB.'
    USING ERRCODE = '22023'; END IF;
  path := p_society_id::text || '/permits/' || p_permit_id::text || '/'
    || gen_random_uuid()::text || '.'
    || CASE p_content_type WHEN 'application/pdf' THEN 'pdf'
      WHEN 'image/jpeg' THEN 'jpg' ELSE 'png' END;
  IF NOT private.tenancy_permit_evidence_file_access(path, true) THEN
    RAISE EXCEPTION 'Permit evidence access is required.' USING ERRCODE = '42501';
  END IF;
  RETURN path;
END;
$$;

CREATE FUNCTION public.tenancy_permit_inspection_record(
  p_society_id uuid, p_permit_id uuid, p_phase text, p_result text,
  p_notes text, p_evidence_path text, p_assigned_membership_id uuid,
  p_client_request_id uuid, p_request_id text
)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  permit public.tenancy_work_permits;
  inspection_id uuid;
BEGIN
  PERFORM private.tenancy_authorize(
    p_society_id, ARRAY['admin', 'hk_supervisor']::text[], true
  );
  SELECT * INTO permit FROM public.tenancy_work_permits
  WHERE society_id = p_society_id AND id = p_permit_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Permit not found.' USING ERRCODE = 'P0002'; END IF;
  IF p_phase NOT IN ('before', 'after', 'recheck')
    OR p_result NOT IN ('passed', 'issue', 'not_started')
    OR p_notes IS NULL OR char_length(btrim(p_notes)) NOT BETWEEN 1 AND 2000
    OR (p_result <> 'not_started' AND p_evidence_path IS NULL)
  THEN RAISE EXCEPTION 'Enter the inspection phase, result and evidence.'
    USING ERRCODE = '22023'; END IF;
  IF NOT private.has_role(p_society_id, ARRAY['admin']::text[])
    AND (
      p_assigned_membership_id IS NULL OR NOT EXISTS (
        SELECT 1 FROM public.memberships AS membership
        WHERE membership.society_id = p_society_id
          AND membership.id = p_assigned_membership_id
          AND membership.user_id = auth.uid()
          AND membership.status = 'active'
          AND 'hk_supervisor' = ANY(membership.roles)
      )
    )
  THEN RAISE EXCEPTION 'Only the assigned supervisor may record this inspection.'
    USING ERRCODE = '42501'; END IF;
  SELECT id INTO inspection_id FROM public.tenancy_permit_inspections
  WHERE society_id = p_society_id AND created_by = auth.uid()
    AND client_request_id = p_client_request_id;
  IF FOUND THEN RETURN inspection_id; END IF;
  INSERT INTO public.tenancy_permit_inspections (
    society_id, permit_id, assigned_membership_id, phase, result,
    notes, evidence_path, client_request_id, created_by
  ) VALUES (
    p_society_id, permit.id, p_assigned_membership_id, p_phase, p_result,
    btrim(p_notes), p_evidence_path, p_client_request_id, auth.uid()
  ) RETURNING id INTO inspection_id;
  IF p_phase = 'before' AND p_result = 'passed' THEN
    UPDATE public.tenancy_work_permits
    SET before_inspection_passed = true, version = version + 1
    WHERE id = permit.id;
  ELSIF p_phase = 'before' THEN
    UPDATE public.tenancy_work_permits
    SET before_inspection_passed = false,
      status = CASE WHEN status = 'approved' THEN 'suspended' ELSE status END,
      version = version + 1
    WHERE id = permit.id;
  END IF;
  INSERT INTO public.audit_logs (
    society_id, actor_id, actor_role, action, entity_type, entity_id,
    "after", request_id
  ) VALUES (
    p_society_id, auth.uid(),
    CASE WHEN private.has_role(p_society_id, ARRAY['admin']::text[])
      THEN 'admin' ELSE 'hk_supervisor' END,
    'tenancy.permit.inspection.record', 'tenancy_work_permit',
    permit.id::text,
    jsonb_build_object('phase', p_phase, 'result', p_result), p_request_id
  );
  RETURN inspection_id;
END;
$$;

CREATE FUNCTION public.tenancy_permit_dispute_raise(
  p_society_id uuid, p_permit_id uuid, p_expected_version integer,
  p_summary text, p_evidence_path text, p_client_request_id uuid, p_request_id text
)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  permit public.tenancy_work_permits;
  dispute_id uuid;
BEGIN
  PERFORM private.tenancy_authorize(
    p_society_id, ARRAY['admin', 'resident']::text[], true
  );
  SELECT * INTO permit FROM public.tenancy_work_permits
  WHERE society_id = p_society_id AND id = p_permit_id FOR UPDATE;
  IF NOT FOUND OR NOT private.tenancy_permit_can_read(p_society_id, permit)
  THEN RAISE EXCEPTION 'Permit not found.' USING ERRCODE = 'P0002'; END IF;
  PERFORM private.tenancy_assert_version(permit.version, p_expected_version);
  SELECT id INTO dispute_id FROM public.tenancy_permit_disputes
  WHERE society_id = p_society_id AND created_by = auth.uid()
    AND client_request_id = p_client_request_id;
  IF FOUND THEN RETURN dispute_id; END IF;
  INSERT INTO public.tenancy_permit_disputes (
    society_id, permit_id, summary, evidence_path, client_request_id, created_by
  ) VALUES (
    p_society_id, permit.id, btrim(p_summary), p_evidence_path,
    p_client_request_id, auth.uid()
  ) RETURNING id INTO dispute_id;
  RETURN dispute_id;
END;
$$;

CREATE FUNCTION public.tenancy_permit_dispute_resolve(
  p_society_id uuid, p_dispute_id uuid, p_expected_version integer,
  p_outcome text, p_request_id text
)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  dispute public.tenancy_permit_disputes;
BEGIN
  PERFORM private.tenancy_authorize(p_society_id, ARRAY['admin']::text[], true);
  SELECT * INTO dispute FROM public.tenancy_permit_disputes
  WHERE society_id = p_society_id AND id = p_dispute_id FOR UPDATE;
  IF NOT FOUND OR dispute.status <> 'open' THEN
    RAISE EXCEPTION 'The dispute cannot be resolved.' USING ERRCODE = '23505';
  END IF;
  PERFORM private.tenancy_assert_version(dispute.version, p_expected_version);
  UPDATE public.tenancy_permit_disputes
  SET status = 'resolved', outcome = btrim(p_outcome),
    resolved_at = clock_timestamp(), resolved_by = auth.uid(),
    version = version + 1
  WHERE id = dispute.id RETURNING * INTO dispute;
  RETURN dispute.id;
END;
$$;

CREATE FUNCTION public.tenancy_permit_close(
  p_society_id uuid, p_permit_id uuid, p_expected_version integer,
  p_outcome text, p_request_id text
)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  permit public.tenancy_work_permits;
BEGIN
  PERFORM private.tenancy_authorize(p_society_id, ARRAY['admin']::text[], true);
  SELECT * INTO permit FROM public.tenancy_work_permits
  WHERE society_id = p_society_id AND id = p_permit_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Permit not found.' USING ERRCODE = 'P0002'; END IF;
  PERFORM private.tenancy_assert_version(permit.version, p_expected_version);
  IF permit.status NOT IN ('approved', 'suspended', 'expired')
    OR EXISTS (
      SELECT 1 FROM public.tenancy_permit_disputes AS dispute
      WHERE dispute.permit_id = permit.id AND dispute.status = 'open'
    )
    OR NOT EXISTS (
      SELECT 1 FROM public.tenancy_permit_inspections AS inspection
      WHERE inspection.permit_id = permit.id AND inspection.phase = 'after'
        AND inspection.result = 'passed'
    )
    OR char_length(btrim(p_outcome)) NOT BETWEEN 1 AND 1000
  THEN RAISE EXCEPTION 'Close requires a passing after-check, resolved disputes and an outcome.'
    USING ERRCODE = '23505'; END IF;
  UPDATE public.tenancy_work_permits
  SET status = 'closed', work_closed = true, reason = btrim(p_outcome),
    version = version + 1
  WHERE id = permit.id RETURNING * INTO permit;
  INSERT INTO public.tenancy_permit_events (
    society_id, permit_id, action, version, reason, created_by
  ) VALUES (
    p_society_id, permit.id, 'closed', permit.version, btrim(p_outcome), auth.uid()
  );
  RETURN permit.id;
END;
$$;

CREATE FUNCTION public.tenancy_permit_deposit_record(
  p_society_id uuid, p_permit_id uuid, p_kind text, p_amount_paise bigint,
  p_effective_on date, p_external_reference text, p_reason text,
  p_evidence_path text, p_client_request_id uuid, p_request_id text
)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  permit public.tenancy_work_permits;
  held bigint;
  result_id uuid;
BEGIN
  PERFORM private.tenancy_authorize(p_society_id, ARRAY['admin']::text[], true);
  SELECT * INTO permit FROM public.tenancy_work_permits
  WHERE society_id = p_society_id AND id = p_permit_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Permit not found.' USING ERRCODE = 'P0002'; END IF;
  SELECT id INTO result_id FROM public.tenancy_permit_deposit_events
  WHERE society_id = p_society_id AND created_by = auth.uid()
    AND client_request_id = p_client_request_id;
  IF FOUND THEN RETURN result_id; END IF;
  SELECT coalesce(sum(
    CASE kind WHEN 'receipt' THEN amount_paise ELSE -amount_paise END
  ), 0) INTO held
  FROM public.tenancy_permit_deposit_events
  WHERE society_id = p_society_id AND permit_id = permit.id;
  IF p_kind NOT IN ('receipt', 'refund', 'retention')
    OR p_amount_paise IS NULL OR p_amount_paise <= 0
    OR p_kind IN ('refund', 'retention') AND p_amount_paise > held
    OR (p_kind = 'retention'
      AND (nullif(btrim(p_reason), '') IS NULL OR p_evidence_path IS NULL))
  THEN RAISE EXCEPTION 'Do not record a refund or retention greater than held funds.'
    USING ERRCODE = '23514'; END IF;
  INSERT INTO public.tenancy_permit_deposit_events (
    society_id, permit_id, kind, amount_paise, effective_on,
    external_reference, reason, evidence_path, client_request_id, created_by
  ) VALUES (
    p_society_id, permit.id, p_kind, p_amount_paise, p_effective_on,
    btrim(p_external_reference), nullif(btrim(p_reason), ''), p_evidence_path,
    p_client_request_id, auth.uid()
  ) RETURNING id INTO result_id;
  RETURN result_id;
END;
$$;

CREATE FUNCTION public.tenancy_permit_outcomes_get(p_society_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  is_admin boolean;
  is_supervisor boolean;
BEGIN
  PERFORM private.tenancy_authorize(
    p_society_id, ARRAY['admin', 'resident', 'hk_supervisor']::text[], false
  );
  is_admin := private.has_role(p_society_id, ARRAY['admin']::text[]);
  is_supervisor := private.has_role(p_society_id, ARRAY['hk_supervisor']::text[]);
  RETURN jsonb_build_object(
    'can_manage', is_admin,
    'can_inspect', is_admin OR is_supervisor,
    'can_dispute', private.has_role(p_society_id, ARRAY['resident']::text[]),
    'my_membership_id', (
      SELECT membership.id FROM public.memberships AS membership
      WHERE membership.society_id = p_society_id
        AND membership.user_id = auth.uid()
        AND membership.status = 'active'
      ORDER BY ('hk_supervisor' = ANY(membership.roles)) DESC, membership.id
      LIMIT 1
    ),
    'supervisors', CASE WHEN is_admin THEN coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'membership_id', membership.id,
        'name', coalesce(profile.full_name, profile.email)
      ) ORDER BY profile.full_name, membership.id)
      FROM public.memberships AS membership
      JOIN public.profiles AS profile ON profile.id = membership.user_id
      WHERE membership.society_id = p_society_id
        AND membership.status = 'active'
        AND 'hk_supervisor' = ANY(membership.roles)
    ), '[]'::jsonb) ELSE '[]'::jsonb END,
    'permits', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'id', permit.id,
        'unit_number', unit.number, 'scope', permit.scope,
        'status', permit.status, 'version', permit.version,
        'work_closed', permit.work_closed,
        'held_paise', coalesce((
          SELECT sum(CASE deposit.kind
            WHEN 'receipt' THEN deposit.amount_paise ELSE -deposit.amount_paise
          END) FROM public.tenancy_permit_deposit_events AS deposit
          WHERE deposit.permit_id = permit.id
        ), 0)::text,
        'disputed_paise', '0',
        'inspections', coalesce((
          SELECT jsonb_agg(jsonb_build_object(
            'id', inspection.id, 'permit_id', inspection.permit_id,
            'phase', inspection.phase, 'result', inspection.result,
            'notes', CASE WHEN is_supervisor THEN inspection.notes ELSE
              inspection.notes END,
            'evidence_path', inspection.evidence_path,
            'assigned_membership_id', inspection.assigned_membership_id,
            'created_at', inspection.created_at
          ) ORDER BY inspection.created_at DESC, inspection.id)
          FROM public.tenancy_permit_inspections AS inspection
          WHERE inspection.permit_id = permit.id
            AND (
              is_admin OR NOT is_supervisor
              OR inspection.assigned_membership_id IN (
                SELECT membership.id FROM public.memberships AS membership
                WHERE membership.society_id = p_society_id
                  AND membership.user_id = auth.uid()
                  AND membership.status = 'active'
              )
            )
        ), '[]'::jsonb),
        'disputes', coalesce((
          SELECT jsonb_agg(jsonb_build_object(
            'id', dispute.id, 'permit_id', dispute.permit_id,
            'summary', dispute.summary, 'evidence_path', dispute.evidence_path,
            'outcome', dispute.outcome, 'status', dispute.status,
            'version', dispute.version, 'created_at', dispute.created_at,
            'resolved_at', dispute.resolved_at
          ) ORDER BY dispute.created_at DESC, dispute.id)
          FROM public.tenancy_permit_disputes AS dispute
          WHERE dispute.permit_id = permit.id
        ), '[]'::jsonb),
        'deposit_events', CASE WHEN is_supervisor THEN '[]'::jsonb ELSE coalesce((
          SELECT jsonb_agg(jsonb_build_object(
            'id', deposit.id, 'permit_id', deposit.permit_id,
            'kind', deposit.kind, 'amount_paise', deposit.amount_paise::text,
            'effective_on', deposit.effective_on,
            'external_reference', deposit.external_reference,
            'reason', deposit.reason, 'evidence_path', deposit.evidence_path,
            'created_at', deposit.created_at
          ) ORDER BY deposit.effective_on, deposit.created_at, deposit.id)
          FROM public.tenancy_permit_deposit_events AS deposit
          WHERE deposit.permit_id = permit.id
        ), '[]'::jsonb) END
      ) ORDER BY permit.created_at DESC, permit.id)
      FROM public.tenancy_work_permits AS permit
      JOIN public.units AS unit
        ON unit.society_id = permit.society_id AND unit.id = permit.unit_id
      WHERE permit.society_id = p_society_id
        AND (
          is_admin
          OR (NOT is_supervisor AND private.tenancy_permit_can_read(
            p_society_id, permit
          ))
          OR (is_supervisor AND EXISTS (
            SELECT 1 FROM public.tenancy_permit_inspections AS inspection
            JOIN public.memberships AS membership
              ON membership.society_id = inspection.society_id
             AND membership.id = inspection.assigned_membership_id
            WHERE inspection.permit_id = permit.id
              AND membership.user_id = auth.uid()
          ))
        )
    ), '[]'::jsonb)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.tenancy_permit_evidence_upload_path(
  uuid, uuid, text, integer
) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.tenancy_permit_inspection_record(
  uuid, uuid, text, text, text, text, uuid, uuid, text
) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.tenancy_permit_dispute_raise(
  uuid, uuid, integer, text, text, uuid, text
) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.tenancy_permit_dispute_resolve(
  uuid, uuid, integer, text, text
) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.tenancy_permit_close(
  uuid, uuid, integer, text, text
) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.tenancy_permit_deposit_record(
  uuid, uuid, text, bigint, date, text, text, text, uuid, text
) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.tenancy_permit_outcomes_get(uuid)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.tenancy_permit_evidence_upload_path(
  uuid, uuid, text, integer
) TO authenticated;
GRANT EXECUTE ON FUNCTION public.tenancy_permit_inspection_record(
  uuid, uuid, text, text, text, text, uuid, uuid, text
) TO authenticated;
GRANT EXECUTE ON FUNCTION public.tenancy_permit_dispute_raise(
  uuid, uuid, integer, text, text, uuid, text
) TO authenticated;
GRANT EXECUTE ON FUNCTION public.tenancy_permit_dispute_resolve(
  uuid, uuid, integer, text, text
) TO authenticated;
GRANT EXECUTE ON FUNCTION public.tenancy_permit_close(
  uuid, uuid, integer, text, text
) TO authenticated;
GRANT EXECUTE ON FUNCTION public.tenancy_permit_deposit_record(
  uuid, uuid, text, bigint, date, text, text, text, uuid, text
) TO authenticated;
GRANT EXECUTE ON FUNCTION public.tenancy_permit_outcomes_get(uuid)
  TO authenticated;

ALTER TABLE public.tenancy_permit_inspections
  ADD COLUMN evidence_deleted_at timestamptz;
ALTER TABLE public.tenancy_permit_disputes
  ADD COLUMN evidence_deleted_at timestamptz;
ALTER TABLE public.tenancy_permit_deposit_events
  ADD COLUMN evidence_deleted_at timestamptz;

ALTER FUNCTION public.tenancy_retention_files_list(date)
  RENAME TO tenancy_retention_files_list_p80_base;
ALTER FUNCTION public.tenancy_retention_files_list_p80_base(date)
  SET SCHEMA private;
REVOKE ALL ON FUNCTION private.tenancy_retention_files_list_p80_base(date)
  FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION public.tenancy_retention_files_list(p_today date)
RETURNS TABLE(bucket text, path text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT retained.bucket, retained.path
  FROM private.tenancy_retention_files_list_p80_base(p_today) AS retained
  UNION ALL
  SELECT 'tenancy-files'::text, file.path
  FROM public.tenancy_application_files AS file
  JOIN public.tenancy_applications AS application
    ON application.society_id = file.society_id
   AND application.id = file.application_id
  WHERE file.deleted_at IS NULL
    AND application.purge_after IS NOT NULL
    AND application.purge_after <=
      LEAST(clock_timestamp(), (p_today + 1)::timestamp AT TIME ZONE 'Asia/Kolkata')
  UNION ALL
  SELECT 'tenancy-files'::text, evidence.path
  FROM (
    SELECT inspection.permit_id, inspection.evidence_path AS path,
      inspection.evidence_deleted_at
    FROM public.tenancy_permit_inspections AS inspection
    WHERE inspection.evidence_path IS NOT NULL
    UNION ALL
    SELECT dispute.permit_id, dispute.evidence_path, dispute.evidence_deleted_at
    FROM public.tenancy_permit_disputes AS dispute
    WHERE dispute.evidence_path IS NOT NULL
    UNION ALL
    SELECT deposit.permit_id, deposit.evidence_path, deposit.evidence_deleted_at
    FROM public.tenancy_permit_deposit_events AS deposit
    WHERE deposit.evidence_path IS NOT NULL
  ) AS evidence
  JOIN public.tenancy_work_permits AS permit ON permit.id = evidence.permit_id
  WHERE permit.status = 'closed'
    AND evidence.evidence_deleted_at IS NULL
    AND permit.updated_at + interval '1 year' <=
      LEAST(clock_timestamp(), (p_today + 1)::timestamp AT TIME ZONE 'Asia/Kolkata')
  UNION ALL
  SELECT 'tenancy-files'::text, object.name
  FROM storage.objects AS object
  WHERE object.bucket_id = 'tenancy-files'
    AND object.created_at <= clock_timestamp() - interval '24 hours'
    AND (
      split_part(object.name, '/', 2) = 'applications'
      AND NOT EXISTS (
        SELECT 1 FROM public.tenancy_application_files AS file
        WHERE file.path = object.name
      )
      OR split_part(object.name, '/', 2) = 'permits'
      AND NOT EXISTS (
        SELECT 1 FROM (
          SELECT evidence_path AS path FROM public.tenancy_permit_inspections
          UNION ALL
          SELECT evidence_path FROM public.tenancy_permit_disputes
          UNION ALL
          SELECT evidence_path FROM public.tenancy_permit_deposit_events
        ) AS attached
        WHERE attached.path = object.name
      )
    )
$$;

ALTER FUNCTION public.tenancy_retention_run(date, text)
  RENAME TO tenancy_retention_run_p80_base;
ALTER FUNCTION public.tenancy_retention_run_p80_base(date, text)
  SET SCHEMA private;
REVOKE ALL ON FUNCTION private.tenancy_retention_run_p80_base(date, text)
  FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION public.tenancy_retention_run(p_today date, p_request_trace text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  result jsonb;
  cutoff timestamptz;
  application_files integer;
  permit_files integer;
  changed_rows integer;
BEGIN
  result := private.tenancy_retention_run_p80_base(p_today, p_request_trace);
  cutoff := LEAST(
    clock_timestamp(), (p_today + 1)::timestamp AT TIME ZONE 'Asia/Kolkata'
  );
  UPDATE public.tenancy_application_files AS file
  SET deleted_at = clock_timestamp()
  FROM public.tenancy_applications AS application
  WHERE application.id = file.application_id
    AND application.society_id = file.society_id
    AND file.deleted_at IS NULL
    AND application.purge_after IS NOT NULL
    AND application.purge_after <= cutoff
    AND NOT EXISTS (
      SELECT 1 FROM storage.objects AS object
      WHERE object.bucket_id = 'tenancy-files' AND object.name = file.path
    );
  GET DIAGNOSTICS application_files = ROW_COUNT;
  UPDATE public.tenancy_permit_inspections AS inspection
  SET evidence_deleted_at = clock_timestamp()
  FROM public.tenancy_work_permits AS permit
  WHERE permit.id = inspection.permit_id
    AND permit.status = 'closed' AND permit.updated_at + interval '1 year' <= cutoff
    AND inspection.evidence_deleted_at IS NULL
    AND NOT EXISTS (
      SELECT 1 FROM storage.objects AS object
      WHERE object.bucket_id = 'tenancy-files'
        AND object.name = inspection.evidence_path
    );
  GET DIAGNOSTICS permit_files = ROW_COUNT;
  UPDATE public.tenancy_permit_disputes AS dispute
  SET evidence_deleted_at = clock_timestamp()
  FROM public.tenancy_work_permits AS permit
  WHERE permit.id = dispute.permit_id
    AND permit.status = 'closed' AND permit.updated_at + interval '1 year' <= cutoff
    AND dispute.evidence_deleted_at IS NULL
    AND NOT EXISTS (
      SELECT 1 FROM storage.objects AS object
      WHERE object.bucket_id = 'tenancy-files'
        AND object.name = dispute.evidence_path
    );
  GET DIAGNOSTICS changed_rows = ROW_COUNT;
  permit_files := permit_files + changed_rows;
  UPDATE public.tenancy_permit_deposit_events AS deposit
  SET evidence_deleted_at = clock_timestamp()
  FROM public.tenancy_work_permits AS permit
  WHERE permit.id = deposit.permit_id
    AND permit.status = 'closed' AND permit.updated_at + interval '1 year' <= cutoff
    AND deposit.evidence_deleted_at IS NULL
    AND NOT EXISTS (
      SELECT 1 FROM storage.objects AS object
      WHERE object.bucket_id = 'tenancy-files'
        AND object.name = deposit.evidence_path
    );
  GET DIAGNOSTICS changed_rows = ROW_COUNT;
  permit_files := permit_files + changed_rows;
  RETURN result || jsonb_build_object(
    'application_documents_deleted', application_files,
    'permit_documents_deleted', permit_files
  );
END;
$$;

REVOKE ALL ON FUNCTION public.tenancy_retention_files_list(date)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.tenancy_retention_run(date, text)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.tenancy_retention_files_list(date) TO service_role;
GRANT EXECUTE ON FUNCTION public.tenancy_retention_run(date, text) TO service_role;
