-- Freeze transfer process choices while keeping society records separate from Core ownership.
CREATE OR REPLACE FUNCTION private.tenancy_settings_valid(p_settings jsonb)
RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT jsonb_typeof(p_settings) = 'object'
    AND NOT EXISTS (
      SELECT 1 FROM jsonb_object_keys(p_settings) AS key
      WHERE key NOT IN (
        'police_verification_required',
        'verification_tracking_enabled',
        'clearance_handover_basis',
        'clearance_agreement_evidence',
        'transfer_record_mode',
        'handover_final_noc_required'
      )
    )
    AND (NOT p_settings ? 'police_verification_required'
      OR jsonb_typeof(p_settings -> 'police_verification_required') = 'boolean')
    AND (NOT p_settings ? 'verification_tracking_enabled'
      OR jsonb_typeof(p_settings -> 'verification_tracking_enabled') = 'boolean')
    AND (NOT p_settings ? 'clearance_handover_basis'
      OR p_settings ->> 'clearance_handover_basis' IN ('bills', 'total'))
    AND (NOT p_settings ? 'clearance_agreement_evidence'
      OR p_settings ->> 'clearance_agreement_evidence' IN (
        'admin_note', 'signed_upload', 'in_app_and_upload'
      ))
    AND (NOT p_settings ? 'transfer_record_mode'
      OR p_settings ->> 'transfer_record_mode' IN ('formal', 'record_only'))
    AND (NOT p_settings ? 'handover_final_noc_required'
      OR jsonb_typeof(p_settings -> 'handover_final_noc_required') = 'boolean')
$$;

ALTER TABLE public.tenancy_transfer_cases
  ADD COLUMN transfer_record_mode text NOT NULL DEFAULT 'formal'
    CHECK (transfer_record_mode IN ('formal', 'record_only')),
  ADD COLUMN handover_final_noc_required boolean NOT NULL DEFAULT false,
  ADD COLUMN ownership_reported_on date,
  ADD COLUMN ownership_document_reference text CHECK (
    ownership_document_reference IS NULL OR (
      ownership_document_reference = btrim(ownership_document_reference)
      AND char_length(ownership_document_reference) BETWEEN 1 AND 160
    )
  ),
  ADD COLUMN ownership_admin_attestation text CHECK (
    ownership_admin_attestation IS NULL OR (
      ownership_admin_attestation = btrim(ownership_admin_attestation)
      AND char_length(ownership_admin_attestation) BETWEEN 1 AND 1000
    )
  ),
  ADD COLUMN internal_checklist_completed_at timestamptz,
  ADD COLUMN internal_checklist_completed_by uuid
    REFERENCES public.profiles (id) ON DELETE RESTRICT,
  ADD COLUMN internal_checklist_certificate_id uuid,
  ADD CONSTRAINT tenancy_transfer_cases_record_only_check CHECK (
    (transfer_record_mode = 'formal' AND ownership_reported_on IS NULL
      AND ownership_document_reference IS NULL AND ownership_admin_attestation IS NULL)
    OR (transfer_record_mode = 'record_only' AND (
      (ownership_reported_on IS NULL) = (ownership_document_reference IS NULL)
      AND (ownership_reported_on IS NULL) = (ownership_admin_attestation IS NULL)
    ))
  ),
  ADD CONSTRAINT tenancy_transfer_cases_internal_checklist_check CHECK (
    (internal_checklist_completed_at IS NULL) = (internal_checklist_completed_by IS NULL)
  ),
  ADD CONSTRAINT tenancy_transfer_cases_internal_certificate_fkey
    FOREIGN KEY (society_id, internal_checklist_certificate_id)
    REFERENCES public.tenancy_certificates (society_id, id) ON DELETE RESTRICT;

CREATE INDEX tenancy_transfer_cases_internal_certificate_idx
  ON public.tenancy_transfer_cases (society_id, internal_checklist_certificate_id);
ALTER TABLE public.tenancy_transfer_cases
  DROP CONSTRAINT tenancy_transfer_cases_required_dates_check,
  ADD CONSTRAINT tenancy_transfer_cases_required_dates_check CHECK (
    (stage NOT IN ('documents_checked', 'committee_decision', 'dues_settled', 'completed')
      OR documents_checked_on IS NOT NULL)
    AND (stage NOT IN ('committee_decision', 'dues_settled', 'completed')
      OR transfer_record_mode = 'record_only' OR committee_decision_on IS NOT NULL)
    AND (stage NOT IN ('dues_settled', 'completed') OR dues_settled_on IS NOT NULL)
    AND (stage <> 'completed' OR (
      documents_checked_on IS NOT NULL
      AND (transfer_record_mode = 'record_only' OR committee_decision_on IS NOT NULL)
      AND dues_settled_on IS NOT NULL AND completed_on IS NOT NULL
    ))
  );

CREATE FUNCTION private.tenancy_transfer_freeze_process()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  settings jsonb;
BEGIN
  SELECT config.settings INTO settings FROM public.module_configs AS config
  WHERE config.society_id = NEW.society_id AND config.module_key = 'tenancy';
  NEW.transfer_record_mode :=
    coalesce(settings ->> 'transfer_record_mode', 'formal');
  NEW.handover_final_noc_required :=
    coalesce((settings ->> 'handover_final_noc_required')::boolean, false);
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION private.tenancy_transfer_freeze_process()
  FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER tenancy_transfer_cases_freeze_process
  BEFORE INSERT ON public.tenancy_transfer_cases
  FOR EACH ROW EXECUTE FUNCTION private.tenancy_transfer_freeze_process();

CREATE FUNCTION public.tenancy_settings_update(
  p_society_id uuid,
  p_police_verification_required boolean,
  p_verification_tracking_enabled boolean,
  p_clearance_handover_basis text,
  p_clearance_agreement_evidence text,
  p_transfer_record_mode text,
  p_handover_final_noc_required boolean,
  p_request_id text
)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  next_settings jsonb;
BEGIN
  PERFORM private.tenancy_authorize(p_society_id, ARRAY['admin']::text[], true);
  IF p_police_verification_required IS NULL
    OR p_verification_tracking_enabled IS NULL
    OR p_clearance_handover_basis NOT IN ('bills', 'total')
    OR p_clearance_agreement_evidence NOT IN (
      'admin_note', 'signed_upload', 'in_app_and_upload'
    )
    OR p_transfer_record_mode NOT IN ('formal', 'record_only')
    OR p_handover_final_noc_required IS NULL
  THEN RAISE EXCEPTION 'Choose valid Tenancy transition settings.'
    USING ERRCODE = '22023'; END IF;
  SELECT settings || jsonb_build_object(
    'police_verification_required', p_police_verification_required,
    'verification_tracking_enabled', p_verification_tracking_enabled,
    'clearance_handover_basis', p_clearance_handover_basis,
    'clearance_agreement_evidence', p_clearance_agreement_evidence,
    'transfer_record_mode', p_transfer_record_mode,
    'handover_final_noc_required', p_handover_final_noc_required
  ) INTO next_settings
  FROM public.module_configs
  WHERE society_id = p_society_id AND module_key = 'tenancy'
  FOR UPDATE;
  UPDATE public.module_configs
  SET settings = next_settings, updated_at = clock_timestamp(), updated_by = auth.uid()
  WHERE society_id = p_society_id AND module_key = 'tenancy';
  INSERT INTO public.audit_logs (
    society_id, actor_id, actor_role, action, entity_type, entity_id,
    "after", request_id
  ) VALUES (
    p_society_id, auth.uid(), 'admin', 'tenancy.settings.update',
    'module', 'tenancy', next_settings, p_request_id
  );
END;
$$;

CREATE FUNCTION public.tenancy_transition_settings_get(p_society_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  settings jsonb;
BEGIN
  PERFORM private.tenancy_authorize(
    p_society_id, ARRAY['admin', 'committee', 'resident', 'guard']::text[], false
  );
  SELECT config.settings INTO settings FROM public.module_configs AS config
  WHERE config.society_id = p_society_id AND config.module_key = 'tenancy';
  RETURN jsonb_build_object(
    'verification_tracking_enabled',
      coalesce((settings ->> 'verification_tracking_enabled')::boolean, false),
    'clearance_handover_basis',
      coalesce(settings ->> 'clearance_handover_basis', 'bills'),
    'clearance_agreement_evidence',
      coalesce(settings ->> 'clearance_agreement_evidence', 'admin_note'),
    'transfer_record_mode',
      coalesce(settings ->> 'transfer_record_mode', 'formal'),
    'handover_final_noc_required',
      coalesce((settings ->> 'handover_final_noc_required')::boolean, false)
  );
END;
$$;

CREATE FUNCTION public.tenancy_transfer_record_only_report(
  p_society_id uuid, p_case_id uuid, p_expected_version integer,
  p_actual_date date, p_document_reference text, p_attestation text,
  p_client_request_id uuid, p_request_id text
)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  transfer public.tenancy_transfer_cases;
BEGIN
  PERFORM private.tenancy_require_clearance(p_society_id, true);
  SELECT * INTO transfer FROM public.tenancy_transfer_cases
  WHERE society_id = p_society_id AND id = p_case_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Transfer case not found.' USING ERRCODE = 'P0002'; END IF;
  PERFORM private.tenancy_assert_version(transfer.version, p_expected_version);
  IF transfer.transfer_record_mode <> 'record_only'
    OR transfer.stage NOT IN ('received', 'documents_checked')
    OR p_actual_date IS NULL OR p_actual_date > (
      clock_timestamp() AT TIME ZONE (
        SELECT timezone FROM public.societies WHERE id = p_society_id
      )
    )::date
    OR p_document_reference IS NULL
    OR char_length(btrim(p_document_reference)) NOT BETWEEN 1 AND 160
    OR p_attestation IS NULL
    OR char_length(btrim(p_attestation)) NOT BETWEEN 1 AND 1000
    OR p_client_request_id IS NULL
  THEN RAISE EXCEPTION 'Record the actual date, document reference and attestation for an open record-only case.'
    USING ERRCODE = '22023'; END IF;
  UPDATE public.tenancy_transfer_cases
  SET ownership_reported_on = p_actual_date,
    ownership_document_reference = btrim(p_document_reference),
    ownership_admin_attestation = btrim(p_attestation),
    version = version + 1, updated_at = clock_timestamp(), updated_by = auth.uid()
  WHERE id = transfer.id;
  INSERT INTO public.tenancy_transfer_revisions (
    society_id, entity_type, entity_id, action, changed_fields,
    reason, previous_values, request_id, created_by
  ) VALUES (
    p_society_id, 'transfer_case', transfer.id, 'ownership_reported',
    ARRAY['ownership_reported_on', 'ownership_document_reference',
      'ownership_admin_attestation'],
    NULL, to_jsonb(transfer), p_request_id, auth.uid()
  );
  INSERT INTO public.audit_logs (
    society_id, actor_id, actor_role, action, entity_type, entity_id,
    "after", request_id
  ) VALUES (
    p_society_id, auth.uid(), 'admin', 'tenancy.transfer.ownership.report',
    'tenancy_transfer_case', transfer.id::text,
    jsonb_build_object('actual_date', p_actual_date), p_request_id
  );
END;
$$;

ALTER FUNCTION public.tenancy_transfer_case_save(
  uuid, uuid, uuid, date, jsonb, jsonb, integer, uuid, text
) RENAME TO tenancy_transfer_case_save_p79_base;
ALTER FUNCTION public.tenancy_transfer_case_save_p79_base(
  uuid, uuid, uuid, date, jsonb, jsonb, integer, uuid, text
) SET SCHEMA private;
REVOKE ALL ON FUNCTION private.tenancy_transfer_case_save_p79_base(
  uuid, uuid, uuid, date, jsonb, jsonb, integer, uuid, text
) FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION public.tenancy_transfer_case_save(
  p_society_id uuid, p_case_id uuid, p_unit_id uuid, p_received_on date,
  p_sellers jsonb, p_buyer jsonb, p_expected_version integer,
  p_client_request_id uuid, p_request_id text
)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  buyer jsonb := p_buyer;
BEGIN
  IF buyer ? 'membership_id' AND buyer ->> 'membership_id' IS NULL THEN
    buyer := buyer - 'membership_id';
  END IF;
  RETURN private.tenancy_transfer_case_save_p79_base(
    p_society_id, p_case_id, p_unit_id, p_received_on, p_sellers,
    buyer, p_expected_version, p_client_request_id, p_request_id
  );
END;
$$;

ALTER FUNCTION public.tenancy_transfer_decision_record(
  uuid, uuid, text, text, date, uuid, jsonb, integer, uuid, text
) RENAME TO tenancy_transfer_decision_record_p79_base;
ALTER FUNCTION public.tenancy_transfer_decision_record_p79_base(
  uuid, uuid, text, text, date, uuid, jsonb, integer, uuid, text
) SET SCHEMA private;
REVOKE ALL ON FUNCTION private.tenancy_transfer_decision_record_p79_base(
  uuid, uuid, text, text, date, uuid, jsonb, integer, uuid, text
) FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION public.tenancy_transfer_decision_record(
  p_society_id uuid, p_case_id uuid, p_decision text,
  p_resolution_reference text, p_resolution_date date, p_meeting_id uuid,
  p_conditions jsonb, p_expected_version integer, p_client_request_id uuid,
  p_request_id text
)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM public.tenancy_transfer_cases AS transfer
    WHERE transfer.society_id = p_society_id AND transfer.id = p_case_id
      AND transfer.transfer_record_mode = 'record_only'
  ) THEN RAISE EXCEPTION 'A record-only case does not create a committee decision.'
    USING ERRCODE = '23505'; END IF;
  RETURN private.tenancy_transfer_decision_record_p79_base(
    p_society_id, p_case_id, p_decision, p_resolution_reference,
    p_resolution_date, p_meeting_id, p_conditions, p_expected_version,
    p_client_request_id, p_request_id
  );
END;
$$;

CREATE FUNCTION public.tenancy_transfer_ownership_compare(
  p_society_id uuid, p_case_id uuid
)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  transfer public.tenancy_transfer_cases;
BEGIN
  PERFORM private.tenancy_authorize(p_society_id, ARRAY['admin', 'committee']::text[], false);
  SELECT * INTO transfer FROM public.tenancy_transfer_cases
  WHERE society_id = p_society_id AND id = p_case_id;
  IF NOT FOUND OR NOT private.tenancy_transfer_can_read(p_society_id, p_case_id) THEN
    RAISE EXCEPTION 'Transfer case not found.' USING ERRCODE = 'P0002';
  END IF;
  RETURN jsonb_build_object(
    'case_id', transfer.id,
    'case_version', transfer.version,
    'transfer_record_mode', transfer.transfer_record_mode,
    'handover_final_noc_required', transfer.handover_final_noc_required,
    'current_owners', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'membership_id', occupant.membership_id,
        'name', profile.full_name
      ) ORDER BY profile.full_name, occupant.membership_id)
      FROM public.unit_occupants AS occupant
      JOIN public.memberships AS membership
        ON membership.society_id = occupant.society_id
       AND membership.id = occupant.membership_id
      JOIN public.profiles AS profile ON profile.id = membership.user_id
      WHERE occupant.society_id = p_society_id AND occupant.unit_id = transfer.unit_id
        AND occupant.relationship = 'owner' AND occupant.status = 'active'
    ), '[]'::jsonb),
    'active_tenants', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'membership_id', occupant.membership_id,
        'name', profile.full_name
      ) ORDER BY profile.full_name, occupant.membership_id)
      FROM public.unit_occupants AS occupant
      JOIN public.memberships AS membership
        ON membership.society_id = occupant.society_id
       AND membership.id = occupant.membership_id
      JOIN public.profiles AS profile ON profile.id = membership.user_id
      WHERE occupant.society_id = p_society_id AND occupant.unit_id = transfer.unit_id
        AND occupant.relationship = 'tenant' AND occupant.status = 'active'
    ), '[]'::jsonb),
    'expected_sellers', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'membership_id', party.membership_id, 'name', party.name
      ) ORDER BY party.name, party.id)
      FROM public.tenancy_transfer_parties AS party
      WHERE party.society_id = p_society_id AND party.case_id = transfer.id
        AND party.role = 'seller' AND party.active
    ), '[]'::jsonb),
    'expected_buyer', (
      SELECT jsonb_build_object(
        'membership_id', party.membership_id, 'name', party.name,
        'has_verified_link', party.membership_id IS NOT NULL
      )
      FROM public.tenancy_transfer_parties AS party
      WHERE party.society_id = p_society_id AND party.case_id = transfer.id
        AND party.role = 'buyer' AND party.active
      ORDER BY party.id LIMIT 1
    ),
    'seller_access_mismatch', EXISTS (
      SELECT 1 FROM public.tenancy_transfer_parties AS party
      WHERE party.society_id = p_society_id AND party.case_id = transfer.id
        AND party.role = 'seller' AND party.active
        AND NOT EXISTS (
          SELECT 1 FROM public.unit_occupants AS occupant
          WHERE occupant.society_id = p_society_id
            AND occupant.unit_id = transfer.unit_id
            AND occupant.membership_id = party.membership_id
            AND occupant.relationship = 'owner' AND occupant.status = 'active'
        )
    )
  );
END;
$$;

ALTER FUNCTION public.tenancy_transfer_case_advance(
  uuid, uuid, integer, text, text, text, boolean
) RENAME TO tenancy_transfer_case_advance_p79_base;
ALTER FUNCTION public.tenancy_transfer_case_advance_p79_base(
  uuid, uuid, integer, text, text, text, boolean
) SET SCHEMA private;
REVOKE ALL ON FUNCTION private.tenancy_transfer_case_advance_p79_base(
  uuid, uuid, integer, text, text, text, boolean
) FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION public.tenancy_transfer_case_advance(
  p_society_id uuid, p_case_id uuid, p_expected_version integer,
  p_next_stage text, p_reason text, p_request_id text,
  p_override_open_handover boolean
)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  transfer public.tenancy_transfer_cases;
  dues jsonb;
  handover public.tenancy_clearance_handovers;
BEGIN
  SELECT * INTO transfer FROM public.tenancy_transfer_cases
  WHERE society_id = p_society_id AND id = p_case_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Transfer case not found.' USING ERRCODE = 'P0002'; END IF;
  IF transfer.transfer_record_mode <> 'record_only'
    OR p_next_stage <> 'dues_settled'
  THEN
    RETURN private.tenancy_transfer_case_advance_p79_base(
      p_society_id, p_case_id, p_expected_version, p_next_stage,
      p_reason, p_request_id, p_override_open_handover
    );
  END IF;
  PERFORM private.tenancy_require_clearance(p_society_id, true);
  PERFORM private.tenancy_assert_version(transfer.version, p_expected_version);
  IF transfer.stage <> 'documents_checked'
    OR transfer.ownership_reported_on IS NULL
    OR transfer.ownership_document_reference IS NULL
    OR transfer.ownership_admin_attestation IS NULL
  THEN RAISE EXCEPTION 'Record the actual ownership report before dues review.'
    USING ERRCODE = '23514'; END IF;
  dues := private.tenancy_dues_check(p_society_id, transfer.unit_id, true);
  IF dues ->> 'status' = 'owed' THEN
    SELECT * INTO handover FROM public.tenancy_clearance_handovers
    WHERE society_id = p_society_id AND case_id = transfer.id
      AND status = 'approved' ORDER BY approved_at DESC, id DESC LIMIT 1;
    IF NOT FOUND THEN RAISE EXCEPTION 'Approve a handover or clear the outstanding dues.'
      USING ERRCODE = '23514'; END IF;
    PERFORM private.tenancy_assert_dues_snapshot(dues, handover.dues_snapshot, handover.basis);
  END IF;
  UPDATE public.tenancy_transfer_cases
  SET stage = 'dues_settled',
    committee_decision_on = NULL,
    dues_settled_on = (clock_timestamp() AT TIME ZONE (
      SELECT timezone FROM public.societies WHERE id = p_society_id
    ))::date,
    version = version + 1, updated_at = clock_timestamp(), updated_by = auth.uid()
  WHERE id = transfer.id;
  INSERT INTO public.audit_logs (
    society_id, actor_id, actor_role, action, entity_type, entity_id,
    "after", request_id
  ) VALUES (
    p_society_id, auth.uid(), 'admin', 'tenancy.transfer.record_only.review',
    'tenancy_transfer_case', transfer.id::text,
    jsonb_build_object('stage', 'dues_settled'), p_request_id
  );
  RETURN 'dues_settled';
END;
$$;

CREATE OR REPLACE FUNCTION public.tenancy_transfer_case_advance(
  p_society_id uuid, p_case_id uuid, p_expected_version integer,
  p_next_stage text, p_reason text, p_request_id text
)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  RETURN public.tenancy_transfer_case_advance(
    p_society_id, p_case_id, p_expected_version, p_next_stage,
    p_reason, p_request_id, false
  );
END;
$$;

CREATE FUNCTION public.tenancy_transfer_finish(
  p_society_id uuid, p_case_id uuid, p_expected_version integer,
  p_request_id text
)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  transfer public.tenancy_transfer_cases;
  current_dues jsonb;
  current_certificate public.tenancy_certificates;
  party_snapshot jsonb;
BEGIN
  PERFORM private.tenancy_require_clearance(p_society_id, true);
  SELECT * INTO transfer FROM public.tenancy_transfer_cases
  WHERE society_id = p_society_id AND id = p_case_id FOR UPDATE;
  IF NOT FOUND OR transfer.stage <> 'completed'
    OR transfer.internal_checklist_completed_at IS NOT NULL
  THEN RAISE EXCEPTION 'Complete the society case before its internal checklist.'
    USING ERRCODE = '23505'; END IF;
  PERFORM private.tenancy_assert_version(transfer.version, p_expected_version);
  current_dues := private.tenancy_dues_check(p_society_id, transfer.unit_id, true);
  SELECT * INTO current_certificate FROM public.tenancy_certificates AS certificate
  WHERE certificate.society_id = p_society_id AND certificate.case_id = transfer.id
    AND certificate.superseded_by IS NULL
  ORDER BY certificate.issued_at DESC, certificate.id DESC LIMIT 1;
  IF transfer.handover_final_noc_required AND current_certificate.id IS NULL THEN
    RAISE EXCEPTION 'Issue the current final NOC before finishing the internal checklist.'
      USING ERRCODE = '23514';
  END IF;
  IF current_certificate.id IS NOT NULL THEN
    IF current_certificate.source_version <> transfer.version
      OR current_certificate.dues_snapshot IS DISTINCT FROM current_dues
    THEN RAISE EXCEPTION 'The certificate is stale. Review and issue a new current NOC.'
      USING ERRCODE = '23505'; END IF;
    SELECT COALESCE(jsonb_agg(jsonb_build_object(
      'role', party.role,
      'membership_id', party.membership_id,
      'name', party.name
    ) ORDER BY party.role, party.name, party.id), '[]'::jsonb)
    INTO party_snapshot
    FROM public.tenancy_transfer_parties AS party
    WHERE party.society_id = p_society_id AND party.case_id = transfer.id
      AND party.active;
    IF current_certificate.parties_snapshot IS DISTINCT FROM party_snapshot THEN
      RAISE EXCEPTION 'The certificate parties changed. Review and reissue it.'
        USING ERRCODE = '23505';
    END IF;
  END IF;
  IF current_dues ->> 'status' = 'owed' AND NOT EXISTS (
    SELECT 1 FROM public.tenancy_clearance_handovers AS handover
    WHERE handover.society_id = p_society_id AND handover.case_id = transfer.id
      AND handover.status = 'approved'
  ) THEN RAISE EXCEPTION 'Resolve current outstanding dues or use an approved handover.'
    USING ERRCODE = '23514'; END IF;
  UPDATE public.tenancy_transfer_cases
  SET internal_checklist_completed_at = clock_timestamp(),
    internal_checklist_completed_by = auth.uid(),
    internal_checklist_certificate_id = current_certificate.id,
    version = version + 1, updated_at = clock_timestamp(), updated_by = auth.uid()
  WHERE id = transfer.id;
  INSERT INTO public.audit_logs (
    society_id, actor_id, actor_role, action, entity_type, entity_id,
    "after", request_id
  ) VALUES (
    p_society_id, auth.uid(), 'admin', 'tenancy.transfer.checklist.finish',
    'tenancy_transfer_case', transfer.id::text,
    jsonb_build_object(
      'certificate_id', current_certificate.id,
      'ownership_changed', false
    ), p_request_id
  );
  RETURN transfer.id;
END;
$$;

CREATE FUNCTION public.unit_tenancy_transfer_summary_get(
  p_society_id uuid, p_unit_id uuid
)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  transfer public.tenancy_transfer_cases;
BEGIN
  IF auth.uid() IS NULL OR NOT private.has_role(
    p_society_id, ARRAY['admin']::text[]
  ) OR NOT EXISTS (
    SELECT 1 FROM public.units
    WHERE society_id = p_society_id AND id = p_unit_id AND active
  ) THEN RAISE EXCEPTION 'Unit record access denied.' USING ERRCODE = '42501'; END IF;
  IF NOT private.module_enabled(p_society_id, 'tenancy') THEN RETURN NULL; END IF;
  SELECT * INTO transfer FROM public.tenancy_transfer_cases
  WHERE society_id = p_society_id AND unit_id = p_unit_id
    AND stage NOT IN ('rejected', 'withdrawn')
  ORDER BY received_on DESC, created_at DESC, id DESC LIMIT 1;
  IF NOT FOUND THEN RETURN NULL; END IF;
  RETURN jsonb_build_object(
    'case_id', transfer.id,
    'stage', transfer.stage,
    'transfer_record_mode', transfer.transfer_record_mode,
    'handover_final_noc_required', transfer.handover_final_noc_required,
    'buyer_linked', EXISTS (
      SELECT 1 FROM public.tenancy_transfer_parties AS party
      WHERE party.society_id = p_society_id AND party.case_id = transfer.id
        AND party.role = 'buyer' AND party.active
        AND party.membership_id IS NOT NULL
    ),
    'current_owner_names', COALESCE((
      SELECT jsonb_agg(coalesce(profile.full_name, profile.email)
        ORDER BY profile.full_name, occupant.membership_id)
      FROM public.unit_occupants AS occupant
      JOIN public.memberships AS membership
        ON membership.society_id = occupant.society_id
       AND membership.id = occupant.membership_id
      JOIN public.profiles AS profile ON profile.id = membership.user_id
      WHERE occupant.society_id = p_society_id
        AND occupant.unit_id = p_unit_id
        AND occupant.relationship = 'owner' AND occupant.status = 'active'
    ), '[]'::jsonb),
    'active_tenant_count', (
      SELECT count(*)::integer FROM public.unit_occupants AS occupant
      WHERE occupant.society_id = p_society_id
        AND occupant.unit_id = p_unit_id
        AND occupant.relationship = 'tenant' AND occupant.status = 'active'
    ),
    'internal_checklist_finished',
      transfer.internal_checklist_completed_at IS NOT NULL
  );
END;
$$;

REVOKE ALL ON FUNCTION public.tenancy_transfer_record_only_report(
  uuid, uuid, integer, date, text, text, uuid, text
), public.tenancy_transfer_ownership_compare(uuid, uuid),
public.tenancy_transfer_case_advance(uuid, uuid, integer, text, text, text, boolean),
public.tenancy_transfer_case_advance(uuid, uuid, integer, text, text, text),
public.tenancy_transfer_finish(uuid, uuid, integer, text),
public.tenancy_transfer_case_save(uuid, uuid, uuid, date, jsonb, jsonb, integer, uuid, text)
,
public.tenancy_transfer_decision_record(
  uuid, uuid, text, text, date, uuid, jsonb, integer, uuid, text
), public.unit_tenancy_transfer_summary_get(uuid, uuid)
FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.tenancy_transfer_record_only_report(
  uuid, uuid, integer, date, text, text, uuid, text
), public.tenancy_transfer_ownership_compare(uuid, uuid),
public.tenancy_transfer_case_advance(uuid, uuid, integer, text, text, text, boolean),
public.tenancy_transfer_case_advance(uuid, uuid, integer, text, text, text),
public.tenancy_transfer_finish(uuid, uuid, integer, text),
public.tenancy_transfer_case_save(uuid, uuid, uuid, date, jsonb, jsonb, integer, uuid, text)
,
public.tenancy_transfer_decision_record(
  uuid, uuid, text, text, date, uuid, jsonb, integer, uuid, text
), public.unit_tenancy_transfer_summary_get(uuid, uuid)
TO authenticated;
GRANT EXECUTE ON FUNCTION public.tenancy_settings_update(
  uuid, boolean, boolean, text, text, text, boolean, text
) TO authenticated;
GRANT EXECUTE ON FUNCTION public.tenancy_transition_settings_get(uuid)
  TO authenticated;
REVOKE ALL ON FUNCTION public.tenancy_settings_update(
  uuid, boolean, boolean, text, text, text, boolean, text
) FROM PUBLIC, anon, service_role;
REVOKE ALL ON FUNCTION public.tenancy_transition_settings_get(uuid)
  FROM PUBLIC, anon, service_role;
