-- Issue application-backed certificates through the existing private byte-attestation path.
ALTER TABLE public.tenancy_certificates
  ADD COLUMN application_id uuid,
  ADD COLUMN valid_until date,
  ADD COLUMN revoked_at timestamptz,
  ADD COLUMN revoked_by uuid REFERENCES public.profiles (id) ON DELETE RESTRICT,
  ADD COLUMN revoke_reason text CHECK (
    revoke_reason IS NULL OR (
      revoke_reason = btrim(revoke_reason) AND char_length(revoke_reason) BETWEEN 1 AND 500
    )
  );
ALTER TABLE public.tenancy_certificates
  DROP CONSTRAINT tenancy_certificates_target_check,
  DROP CONSTRAINT tenancy_certificates_kind_check,
  ADD CONSTRAINT tenancy_certificates_target_check CHECK (
    num_nonnulls(move_id, case_id, application_id) = 1
  ),
  ADD CONSTRAINT tenancy_certificates_kind_check CHECK (kind IN (
    'clearance', 'conditional', 'not_checked', 'application'
  )),
  ADD CONSTRAINT tenancy_certificates_application_fkey
    FOREIGN KEY (society_id, application_id)
    REFERENCES public.tenancy_applications (society_id, id) ON DELETE RESTRICT,
  ADD CONSTRAINT tenancy_certificates_valid_until_check CHECK (
    valid_until IS NULL OR valid_until >= issued_at::date
  ),
  ADD CONSTRAINT tenancy_certificates_revocation_check CHECK (
    (revoked_at IS NULL) = (revoked_by IS NULL)
    AND (revoked_at IS NULL) = (revoke_reason IS NULL)
  );
CREATE INDEX tenancy_certificates_application_idx
  ON public.tenancy_certificates (society_id, application_id, issued_at DESC);

CREATE FUNCTION private.tenancy_application_certificate_file_access(
  p_path text, p_write boolean
)
RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  target_society_id uuid;
  application public.tenancy_applications;
  certificate public.tenancy_certificates;
BEGIN
  IF p_path IS NULL OR split_part(p_path, '/', 2) <> 'tenancy-certificates'
    OR p_path !~ (
      '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}' ||
      '/tenancy-certificates/[0-9a-f-]+\.pdf$'
    )
  THEN RETURN false; END IF;
  BEGIN target_society_id := split_part(p_path, '/', 1)::uuid;
  EXCEPTION WHEN invalid_text_representation THEN RETURN false;
  END;
  IF auth.uid() IS NULL OR NOT private.module_enabled(target_society_id, 'tenancy')
  THEN RETURN false; END IF;
  SELECT * INTO application FROM public.tenancy_applications AS item
  WHERE item.society_id = target_society_id
    AND item.certificate_preparation ->> 'path' = p_path
  ORDER BY item.created_at DESC LIMIT 1;
  IF p_write THEN
    RETURN application.id IS NOT NULL
      AND private.society_writable(target_society_id)
      AND private.has_role(target_society_id, ARRAY['admin']::text[])
      AND application.certificate_preparation ->> 'issued_by' = auth.uid()::text
      AND (application.certificate_preparation ->> 'prepared_at')::timestamptz >
        clock_timestamp() - interval '10 minutes';
  END IF;
  SELECT * INTO certificate FROM public.tenancy_certificates
  WHERE society_id = target_society_id AND path = p_path
    AND application_id IS NOT NULL;
  RETURN certificate.id IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.tenancy_applications AS item
    WHERE item.society_id = target_society_id
      AND item.id = certificate.application_id
      AND private.tenancy_application_can_read(target_society_id, item)
  );
END;
$$;
REVOKE ALL ON FUNCTION private.tenancy_application_certificate_file_access(text, boolean)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.tenancy_application_certificate_file_access(text, boolean)
  TO authenticated, service_role;
CREATE POLICY tenancy_application_certificate_files_read ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'tenancy-files'
    AND private.tenancy_application_certificate_file_access(name, false)
  );
CREATE POLICY tenancy_application_certificate_files_insert ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'tenancy-files'
    AND private.tenancy_application_certificate_file_access(name, true)
  );

CREATE FUNCTION public.tenancy_application_certificate_prepare(
  p_society_id uuid, p_application_id uuid, p_expected_version integer,
  p_signatory_designation text, p_client_request_id uuid, p_request_id text
)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  application public.tenancy_applications;
  occupancy public.unit_occupants;
  rule public.tenancy_application_rules;
  certificate public.tenancy_certificates;
  society public.societies;
  unit public.units;
  applicant public.memberships;
  applicant_name text;
  issuer_name text;
  dues jsonb := NULL;
  prepared_at timestamptz := clock_timestamp();
  local_as_of date;
  expires_on date;
  preparation jsonb;
BEGIN
  PERFORM private.tenancy_authorize(p_society_id, ARRAY['admin']::text[], true);
  PERFORM pg_advisory_xact_lock(hashtextextended(
    'tenancy-application-certificate:' || p_application_id::text, 0
  ));
  SELECT * INTO application FROM public.tenancy_applications
  WHERE society_id = p_society_id AND id = p_application_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Application not found.' USING ERRCODE = 'P0002'; END IF;
  SELECT * INTO certificate FROM public.tenancy_certificates
  WHERE society_id = p_society_id AND application_id = application.id
    AND revoked_at IS NULL;
  IF FOUND THEN
    RETURN jsonb_build_object('status', 'issued', 'certificate_id', certificate.id);
  END IF;
  IF application.status = 'approved'
    AND application.certificate_preparation IS NOT NULL
    AND application.certificate_preparation ->> 'issued_by' = auth.uid()::text
    AND application.certificate_preparation ->> 'issuer_designation' =
      btrim(p_signatory_designation)
    AND application.certificate_preparation ->> 'client_request_id' =
      p_client_request_id::text
    AND (application.certificate_preparation ->> 'prepared_at')::timestamptz >
      prepared_at - interval '10 minutes'
  THEN
    RETURN jsonb_build_object('status', 'prepared') ||
      (application.certificate_preparation - 'issued_by' - 'artifact_hash' -
        'artifact_verified_at');
  END IF;
  PERFORM private.tenancy_assert_version(application.version, p_expected_version);
  IF application.status <> 'approved' THEN
    RAISE EXCEPTION 'Approve the application before issuing a certificate.'
      USING ERRCODE = '23505';
  END IF;
  SELECT * INTO occupancy FROM public.unit_occupants
  WHERE society_id = p_society_id AND id = application.occupancy_id FOR UPDATE;
  SELECT * INTO rule FROM public.tenancy_application_rules
  WHERE society_id = p_society_id AND id = application.rule_id;
  IF occupancy.id IS NULL OR occupancy.status <> 'active'
    OR occupancy.membership_id <> application.applicant_membership_id
    OR rule.id IS NULL
    OR private.tenancy_application_applicant_type(occupancy) <>
      ALL(rule.eligible_applicants)
    OR NOT EXISTS (
      SELECT 1 FROM public.memberships AS membership
      WHERE membership.society_id = p_society_id
        AND membership.id = application.applicant_membership_id
        AND membership.status = 'active'
        AND 'resident' = ANY(membership.roles)
    )
    OR (
      application.purpose = 'parking'
      AND NOT EXISTS (
        SELECT 1 FROM public.parking_allocations AS allocation
        WHERE allocation.society_id = p_society_id
          AND allocation.unit_id = application.unit_id
          AND allocation.ended_at IS NULL
      )
    )
  THEN RAISE EXCEPTION 'The applicant no longer has the frozen purpose authority.'
    USING ERRCODE = '42501'; END IF;
  SELECT * INTO unit FROM public.units
  WHERE society_id = p_society_id AND id = application.unit_id;
  SELECT * INTO society FROM public.societies WHERE id = p_society_id;
  SELECT * INTO applicant FROM public.memberships
  WHERE society_id = p_society_id AND id = application.applicant_membership_id;
  SELECT full_name INTO applicant_name FROM public.profiles
  WHERE id = applicant.user_id;
  SELECT full_name INTO issuer_name FROM public.profiles WHERE id = auth.uid();
  IF issuer_name IS NULL OR applicant_name IS NULL THEN
    RAISE EXCEPTION 'Issuer and applicant identity are required.' USING ERRCODE = 'P0002';
  END IF;
  local_as_of := (prepared_at AT TIME ZONE society.timezone)::date;
  expires_on := CASE WHEN (application.policy_snapshot ->> 'expires_in_days') IS NULL
    THEN NULL ELSE local_as_of +
      (application.policy_snapshot ->> 'expires_in_days')::integer END;
  IF application.purpose = 'clearance' THEN
    IF NOT private.module_enabled(p_society_id, 'billing') THEN
      RAISE EXCEPTION 'Use a status letter while Billing is unavailable.'
        USING ERRCODE = '23505';
    END IF;
    dues := private.tenancy_dues_check(p_society_id, application.unit_id, true);
    IF dues ->> 'status' <> 'cleared' THEN
      RAISE EXCEPTION 'A standalone no-dues certificate requires a fresh zero balance.'
        USING ERRCODE = '23505';
    END IF;
  ELSIF application.purpose = 'status' AND private.module_enabled(p_society_id, 'billing')
  THEN
    dues := private.tenancy_dues_check(p_society_id, application.unit_id, true);
  ELSIF application.purpose = 'status' THEN
    dues := jsonb_build_object(
      'status', 'not_checked', 'total_paise', NULL, 'checked_at', NULL
    );
  END IF;
  IF application.certificate_preparation IS NOT NULL
    AND application.certificate_preparation ->> 'issued_by' = auth.uid()::text
    AND (application.certificate_preparation ->> 'prepared_at')::timestamptz >
      prepared_at - interval '10 minutes'
    AND application.certificate_preparation -> 'dues' IS NOT DISTINCT FROM dues
    AND application.certificate_preparation ->> 'issuer_designation' =
      btrim(p_signatory_designation)
  THEN RETURN jsonb_build_object('status', 'prepared') ||
    (application.certificate_preparation - 'issued_by' - 'artifact_hash' -
      'artifact_verified_at');
  END IF;
  preparation := jsonb_build_object(
    'application_id', application.id,
    'path', p_society_id::text || '/tenancy-certificates/' ||
      gen_random_uuid()::text || '.pdf',
    'purpose', application.purpose,
    'issuer_name', issuer_name,
    'issuer_designation', btrim(p_signatory_designation),
    'issued_by', auth.uid(),
    'as_of_date', local_as_of,
    'expires_on', expires_on,
    'expected_version', application.version + 1,
    'policy_snapshot', application.policy_snapshot,
    'unit', jsonb_build_object(
      'unit_id', unit.id, 'number', unit.number, 'society_name', society.name
    ),
    'applicant', jsonb_build_object(
      'membership_id', application.applicant_membership_id, 'name', applicant_name
    ),
    'dues', dues, 'prepared_at', prepared_at,
    'artifact_hash', NULL, 'artifact_verified_at', NULL,
    'client_request_id', p_client_request_id
  );
  UPDATE public.tenancy_applications
  SET certificate_preparation = preparation, version = version + 1
  WHERE id = application.id;
  INSERT INTO public.audit_logs (
    society_id, actor_id, actor_role, action, entity_type, entity_id, request_id
  ) VALUES (
    p_society_id, auth.uid(), 'admin', 'tenancy.application.prepare',
    'tenancy_application', application.id::text, p_request_id
  );
  RETURN jsonb_build_object('status', 'prepared') ||
    (preparation - 'issued_by' - 'artifact_hash' - 'artifact_verified_at');
END;
$$;

CREATE FUNCTION public.tenancy_application_certificate_attest(
  p_society_id uuid, p_application_id uuid, p_issuer_id uuid, p_path text,
  p_byte_hash text, p_request_id text
)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  application public.tenancy_applications;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role'
    OR p_byte_hash !~ '^[0-9a-f]{64}$'
  THEN RAISE EXCEPTION 'Certificate attestation access is required.'
    USING ERRCODE = '42501'; END IF;
  SELECT * INTO application FROM public.tenancy_applications
  WHERE society_id = p_society_id AND id = p_application_id FOR UPDATE;
  IF NOT FOUND OR application.status <> 'approved'
    OR application.certificate_preparation ->> 'path' IS DISTINCT FROM p_path
    OR application.certificate_preparation ->> 'issued_by' IS DISTINCT FROM
      p_issuer_id::text
    OR (application.certificate_preparation ->> 'prepared_at')::timestamptz <=
      clock_timestamp() - interval '10 minutes'
  THEN RAISE EXCEPTION 'The application preparation changed or expired.'
    USING ERRCODE = '23505'; END IF;
  UPDATE public.tenancy_applications
  SET certificate_preparation =
    jsonb_set(
      jsonb_set(
        certificate_preparation, '{artifact_hash}', to_jsonb(p_byte_hash)
      ),
      '{artifact_verified_at}', to_jsonb(clock_timestamp())
    )
  WHERE id = application.id;
END;
$$;

CREATE FUNCTION public.tenancy_application_certificate_issue(
  p_society_id uuid, p_application_id uuid, p_expected_version integer,
  p_request_id text
)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  application public.tenancy_applications;
  certificate_id uuid;
  preparation jsonb;
  sequence_number integer;
  current_financial_year text;
  local_date date;
  society public.societies;
  object storage.objects;
  dues jsonb;
BEGIN
  PERFORM private.tenancy_authorize(p_society_id, ARRAY['admin']::text[], true);
  PERFORM pg_advisory_xact_lock(hashtextextended('directory:' || p_society_id::text, 0));
  SELECT * INTO application FROM public.tenancy_applications
  WHERE society_id = p_society_id AND id = p_application_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Application not found.' USING ERRCODE = 'P0002'; END IF;
  SELECT id INTO certificate_id FROM public.tenancy_certificates
  WHERE society_id = p_society_id AND application_id = application.id
    AND revoked_at IS NULL;
  IF FOUND THEN RETURN certificate_id; END IF;
  PERFORM private.tenancy_assert_version(application.version, p_expected_version);
  preparation := application.certificate_preparation;
  IF application.status <> 'approved' OR preparation IS NULL
    OR preparation ->> 'issued_by' IS DISTINCT FROM auth.uid()::text
    OR preparation ->> 'artifact_hash' IS NULL
    OR preparation ->> 'artifact_verified_at' IS NULL
    OR (preparation ->> 'prepared_at')::timestamptz <= clock_timestamp() - interval '10 minutes'
  THEN RAISE EXCEPTION 'Re-prepare and verify the certificate before issue.'
    USING ERRCODE = '23505'; END IF;
  IF application.purpose = 'clearance' THEN
    dues := private.tenancy_dues_check(p_society_id, application.unit_id, true);
    IF dues ->> 'status' <> 'cleared'
      OR preparation -> 'dues' IS DISTINCT FROM dues
    THEN RAISE EXCEPTION 'Current dues changed. Prepare this certificate again.'
      USING ERRCODE = '23505'; END IF;
  END IF;
  SELECT * INTO object FROM storage.objects
  WHERE bucket_id = 'tenancy-files' AND name = preparation ->> 'path';
  IF NOT FOUND OR object.metadata ->> 'mimetype' <> 'application/pdf'
    OR coalesce((object.metadata ->> 'size')::integer, 0) NOT BETWEEN 1 AND 5242880
  THEN RAISE EXCEPTION 'Upload the prepared application certificate.'
    USING ERRCODE = '23514'; END IF;
  SELECT * INTO society FROM public.societies WHERE id = p_society_id;
  local_date := (clock_timestamp() AT TIME ZONE society.timezone)::date;
  current_financial_year := extract(year FROM local_date)::integer::text || '-' ||
    lpad(((extract(year FROM local_date)::integer + 1) % 100)::text, 2, '0');
  IF extract(month FROM local_date) < 4 THEN
    current_financial_year := (extract(year FROM local_date)::integer - 1)::text || '-' ||
      lpad((extract(year FROM local_date)::integer % 100)::text, 2, '0');
  END IF;
  INSERT INTO public.tenancy_certificate_counters (society_id, financial_year, last_sequence)
  VALUES (p_society_id, current_financial_year, 1)
  ON CONFLICT (society_id, financial_year)
  DO UPDATE SET last_sequence = tenancy_certificate_counters.last_sequence + 1
  RETURNING last_sequence INTO sequence_number;
  INSERT INTO public.tenancy_certificates (
    society_id, application_id, kind, financial_year, sequence_number,
    source_version, number, dues_snapshot, parties_snapshot, unit_snapshot,
    purpose, signatory_name, signatory_designation, path, byte_hash, size_bytes,
    valid_until, client_request_id, issued_by
  ) VALUES (
    p_society_id, application.id, 'application', current_financial_year, sequence_number,
    application.version, 'NOC/' || current_financial_year || '/' ||
      lpad(sequence_number::text, 4, '0'),
    CASE WHEN jsonb_typeof(preparation -> 'dues') IS DISTINCT FROM 'object'
      OR preparation -> 'dues' ->> 'status' = 'not_checked'
      THEN jsonb_build_object(
        'status', 'not_checked', 'bills', '[]'::jsonb,
        'total_paise', NULL, 'checked_at', NULL
      )
      ELSE preparation -> 'dues'
    END,
    jsonb_build_array(preparation -> 'applicant'),
    preparation -> 'unit',
    application.purpose, preparation ->> 'issuer_name',
    preparation ->> 'issuer_designation', preparation ->> 'path',
    preparation ->> 'artifact_hash', (object.metadata ->> 'size')::integer,
    (preparation ->> 'expires_on')::date,
    (preparation ->> 'client_request_id')::uuid, auth.uid()
  ) RETURNING id INTO certificate_id;
  UPDATE public.tenancy_certificates AS previous
  SET superseded_by = certificate_id,
    supersede_reason = coalesce(previous.revoke_reason, 'Replacement certificate issued')
  WHERE previous.society_id = p_society_id
    AND previous.application_id = application.id
    AND previous.id <> certificate_id
    AND previous.revoked_at IS NOT NULL
    AND previous.superseded_by IS NULL;
  UPDATE public.tenancy_applications
  SET status = 'issued', version = version + 1,
    certificate_preparation = NULL, purge_after = NULL
  WHERE id = application.id;
  UPDATE public.tenancy_application_files
  SET purge_after = clock_timestamp() + interval '1 year'
  WHERE application_id = application.id AND purge_after IS NULL;
  INSERT INTO public.tenancy_application_events (
    society_id, application_id, action, version, created_by
  ) VALUES (
    p_society_id, application.id, 'issued', application.version + 1, auth.uid()
  );
  RETURN certificate_id;
END;
$$;

CREATE FUNCTION public.tenancy_application_certificate_revoke(
  p_society_id uuid, p_application_id uuid, p_certificate_id uuid,
  p_reason text, p_request_id text
)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  certificate public.tenancy_certificates;
BEGIN
  PERFORM private.tenancy_authorize(p_society_id, ARRAY['admin']::text[], true);
  IF char_length(btrim(p_reason)) NOT BETWEEN 1 AND 500 THEN
    RAISE EXCEPTION 'Enter a revocation reason.' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO certificate FROM public.tenancy_certificates
  WHERE society_id = p_society_id AND id = p_certificate_id
    AND application_id = p_application_id FOR UPDATE;
  IF NOT FOUND OR certificate.revoked_at IS NOT NULL THEN
    RAISE EXCEPTION 'The certificate cannot be revoked.' USING ERRCODE = '23505';
  END IF;
  UPDATE public.tenancy_certificates
  SET revoked_at = clock_timestamp(), revoked_by = auth.uid(),
    revoke_reason = btrim(p_reason)
  WHERE id = certificate.id;
  UPDATE public.tenancy_applications
  SET status = 'approved', version = version + 1,
    certificate_preparation = NULL
  WHERE society_id = p_society_id AND id = p_application_id;
  INSERT INTO public.tenancy_application_events (
    society_id, application_id, action, version, reason, created_by
  ) SELECT p_society_id, p_application_id, 'revoked',
    application.version, btrim(p_reason), auth.uid()
  FROM public.tenancy_applications AS application
  WHERE application.society_id = p_society_id AND application.id = p_application_id;
END;
$$;

ALTER FUNCTION public.tenancy_applications_workspace(uuid)
  RENAME TO tenancy_applications_workspace_base;
CREATE FUNCTION public.tenancy_applications_workspace(p_society_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  base jsonb;
BEGIN
  base := public.tenancy_applications_workspace_base(p_society_id);
  RETURN jsonb_set(
    base,
    '{applications}',
    coalesce((
      SELECT jsonb_agg(
        jsonb_set(
          application,
          '{certificates}',
          coalesce((
            SELECT jsonb_agg(jsonb_build_object(
              'id', certificate.id,
              'number', CASE WHEN private.has_role(
                p_society_id, ARRAY['committee']::text[]
              ) AND NOT private.has_role(
                p_society_id, ARRAY['admin']::text[]
              ) THEN 'Private certificate' ELSE certificate.number END,
              'path', CASE WHEN private.has_role(
                p_society_id, ARRAY['committee']::text[]
              ) AND NOT private.has_role(
                p_society_id, ARRAY['admin']::text[]
              ) THEN '' ELSE certificate.path END,
              'issued_at', certificate.issued_at,
              'expires_on', certificate.valid_until,
              'revoked_at', certificate.revoked_at,
              'superseded_by', certificate.superseded_by
            ) ORDER BY certificate.issued_at DESC, certificate.id)
            FROM public.tenancy_certificates AS certificate
            WHERE certificate.society_id = p_society_id
              AND certificate.application_id = (application ->> 'id')::uuid
          ), '[]'::jsonb)
        ) ORDER BY application ->> 'created_at' DESC
      )
      FROM jsonb_array_elements(base -> 'applications') AS application
    ), '[]'::jsonb)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.tenancy_application_certificate_prepare(
  uuid, uuid, integer, text, uuid, text
) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.tenancy_application_certificate_attest(
  uuid, uuid, uuid, text, text, text
) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.tenancy_application_certificate_issue(
  uuid, uuid, integer, text
) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.tenancy_application_certificate_revoke(
  uuid, uuid, uuid, text, text
) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.tenancy_applications_workspace(uuid)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.tenancy_application_certificate_prepare(
  uuid, uuid, integer, text, uuid, text
) TO authenticated;
GRANT EXECUTE ON FUNCTION public.tenancy_application_certificate_attest(
  uuid, uuid, uuid, text, text, text
) TO service_role;
GRANT EXECUTE ON FUNCTION public.tenancy_application_certificate_issue(
  uuid, uuid, integer, text
) TO authenticated;
GRANT EXECUTE ON FUNCTION public.tenancy_application_certificate_revoke(
  uuid, uuid, uuid, text, text
) TO authenticated;
GRANT EXECUTE ON FUNCTION public.tenancy_applications_workspace(uuid)
  TO authenticated;

CREATE OR REPLACE FUNCTION public.tenancy_certificates_page(
  p_society_id uuid, p_limit integer DEFAULT 25, p_offset integer DEFAULT 0
)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  is_committee boolean;
BEGIN
  PERFORM private.tenancy_authorize(
    p_society_id, ARRAY['admin', 'committee', 'resident']::text[], false
  );
  IF p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 100
    OR p_offset IS NULL OR p_offset < 0
  THEN RAISE EXCEPTION 'Choose a valid certificate page.' USING ERRCODE = '22023'; END IF;
  is_committee := private.has_role(p_society_id, ARRAY['committee']::text[])
    AND NOT private.has_role(p_society_id, ARRAY['admin']::text[]);
  RETURN (
    WITH visible AS (
      SELECT certificate.* FROM public.tenancy_certificates AS certificate
      WHERE certificate.society_id = p_society_id
        AND certificate.application_id IS NULL
        AND (
          private.has_role(p_society_id, ARRAY['admin', 'committee']::text[])
          OR (certificate.case_id IS NOT NULL
            AND private.tenancy_transfer_can_read(p_society_id, certificate.case_id))
          OR (certificate.move_id IS NOT NULL
            AND private.tenancy_can_read_move(p_society_id, certificate.move_id))
        )
    ), page AS (
      SELECT * FROM visible ORDER BY issued_at DESC, id LIMIT p_limit OFFSET p_offset
    )
    SELECT jsonb_build_object(
      'items', coalesce((
        SELECT jsonb_agg(jsonb_build_object(
          'id', page.id, 'number', page.number, 'kind', page.kind,
          'handover_id', page.handover_id,
          'issued_at', page.issued_at, 'superseded_by', page.superseded_by,
          'path', CASE WHEN NOT is_committee THEN page.path END
        ) ORDER BY page.issued_at DESC, page.id)
        FROM page
      ), '[]'::jsonb),
      'total', (SELECT count(*) FROM visible),
      'limit', p_limit, 'offset', p_offset
    )
  );
END;
$$;
REVOKE ALL ON FUNCTION public.tenancy_certificates_page(uuid, integer, integer)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.tenancy_certificates_page(uuid, integer, integer)
  TO authenticated;
