-- Demo seed v2: residents group (tenancy, unit handovers, unit records, directory, parking,
-- away, exit packs, privacy, preservation, contact logs and personal preferences).

CREATE FUNCTION private.demo_v2_residents_unit(p_ctx jsonb, p_number text)
RETURNS jsonb
LANGUAGE sql
IMMUTABLE
SET search_path = ''
AS $$
  SELECT unit_row
  FROM pg_catalog.jsonb_array_elements(p_ctx -> 'units') AS unit_row
  WHERE unit_row ->> 'number' = p_number
$$;
REVOKE ALL ON FUNCTION private.demo_v2_residents_unit(jsonb, text)
  FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION private.demo_v2_residents_hash(p_text text)
RETURNS text
LANGUAGE sql
IMMUTABLE
SET search_path = ''
AS $$
  SELECT pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(p_text, 'UTF8')), 'hex')
$$;
REVOKE ALL ON FUNCTION private.demo_v2_residents_hash(text)
  FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION private.demo_v2_residents_fy(p_day date)
RETURNS text
LANGUAGE sql
IMMUTABLE
SET search_path = ''
AS $$
  SELECT CASE WHEN EXTRACT(month FROM p_day) >= 4
    THEN EXTRACT(year FROM p_day)::int::text || '-'
      || pg_catalog.lpad(((EXTRACT(year FROM p_day)::int + 1) % 100)::text, 2, '0')
    ELSE (EXTRACT(year FROM p_day)::int - 1)::text || '-'
      || pg_catalog.lpad((EXTRACT(year FROM p_day)::int % 100)::text, 2, '0')
  END
$$;
REVOKE ALL ON FUNCTION private.demo_v2_residents_fy(date)
  FROM PUBLIC, anon, authenticated, service_role;

-- One tenancy_events row plus the audit row that tenancy RPCs write for it.
CREATE FUNCTION private.demo_v2_residents_move_event(
  p_society_id uuid, p_move_id uuid, p_action text, p_status text, p_version integer,
  p_actor uuid, p_role text, p_at timestamptz, p_reason text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  INSERT INTO public.tenancy_events (
    society_id, move_id, action, status, reason, created_at, created_by, request_id
  ) VALUES (
    p_society_id, p_move_id, p_action, p_status, p_reason, p_at, p_actor, 'demo-seed'
  );
  PERFORM private.demo_v2_audit(
    p_society_id, p_actor, p_role, 'tenancy.' || p_action, 'tenancy_move', p_move_id::text,
    p_at, pg_catalog.jsonb_build_object('status', p_status, 'version', p_version), NULL, p_reason
  );
END;
$$;
REVOKE ALL ON FUNCTION private.demo_v2_residents_move_event(
  uuid, uuid, text, text, integer, uuid, text, timestamptz, text
) FROM PUBLIC, anon, authenticated, service_role;

-- Issues one NOC-style certificate with the next sequence of its financial year.
CREATE FUNCTION private.demo_v2_residents_certificate(
  p_society_id uuid, p_kind text, p_move_id uuid, p_case_id uuid, p_application_id uuid,
  p_handover_id uuid, p_unit_id uuid, p_unit_number text, p_parties jsonb, p_purpose text,
  p_signatory_name text, p_signatory_title text, p_issued_by uuid, p_issued_at timestamptz,
  p_valid_until date DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  fy text := private.demo_v2_residents_fy((p_issued_at AT TIME ZONE 'Asia/Kolkata')::date);
  seq integer;
  number text;
  result_id uuid := gen_random_uuid();
BEGIN
  SELECT coalesce(max(sequence_number), 0) + 1 INTO seq
  FROM public.tenancy_certificates
  WHERE society_id = p_society_id AND financial_year = fy;
  number := 'NOC/' || fy || '/' || pg_catalog.lpad(seq::text, 4, '0');
  INSERT INTO public.tenancy_certificates (
    id, society_id, move_id, case_id, application_id, kind, financial_year, sequence_number,
    source_version, number, handover_id, dues_snapshot, parties_snapshot, unit_snapshot,
    purpose, signatory_name, signatory_designation, issued_at, issued_by, path, byte_hash,
    size_bytes, client_request_id, valid_until
  ) VALUES (
    result_id, p_society_id, p_move_id, p_case_id, p_application_id, p_kind, fy, seq,
    1, number, p_handover_id,
    pg_catalog.jsonb_build_object(
      'status', 'cleared', 'bills', pg_catalog.jsonb_build_array(), 'total_paise', 0,
      'checked_at', p_issued_at - interval '2 hours'
    ),
    p_parties,
    pg_catalog.jsonb_build_object(
      'society_id', p_society_id, 'unit_id', p_unit_id, 'number', p_unit_number
    ),
    p_purpose, p_signatory_name, p_signatory_title, p_issued_at, p_issued_by,
    p_society_id::text || '/tenancy-certificates/' || result_id::text || '.pdf',
    private.demo_v2_residents_hash(number || result_id::text), 184320 + seq * 911,
    gen_random_uuid(), p_valid_until
  );
  INSERT INTO public.tenancy_certificate_counters (society_id, financial_year, last_sequence)
  VALUES (p_society_id, fy, seq)
  ON CONFLICT (society_id, financial_year)
  DO UPDATE SET last_sequence = GREATEST(
    public.tenancy_certificate_counters.last_sequence, excluded.last_sequence
  );
  PERFORM private.demo_v2_audit(
    p_society_id, p_issued_by, 'admin', 'tenancy.certificate.issue', 'tenancy_certificate',
    result_id::text, p_issued_at,
    pg_catalog.jsonb_build_object('number', number, 'kind', p_kind)
  );
  RETURN result_id;
END;
$$;
REVOKE ALL ON FUNCTION private.demo_v2_residents_certificate(
  uuid, text, uuid, uuid, uuid, uuid, uuid, text, jsonb, text, text, text, uuid, timestamptz, date
) FROM PUBLIC, anon, authenticated, service_role;

-- Creates a unit handover with checklist items, parties and the audit trail an admin leaves.
CREATE FUNCTION private.demo_v2_residents_handover(
  p_society_id uuid, p_unit_id uuid, p_event_type text, p_move_id uuid, p_case_id uuid,
  p_handover_on date, p_admin uuid, p_created_at timestamptz, p_parties jsonb,
  p_responses jsonb, p_note text, p_closed_at timestamptz DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  handover_id uuid := gen_random_uuid();
  template jsonb;
  item jsonb;
  party jsonb;
  pos integer := 0;
  snapshot jsonb;
BEGIN
  SELECT items INTO template FROM public.unit_handover_templates WHERE society_id = p_society_id;
  template := coalesce(template, private.unit_handover_default_template());
  INSERT INTO public.unit_handovers (
    id, society_id, unit_id, event_type, move_id, transfer_case_id, handover_on, status,
    note, version, client_request_id, created_at, created_by, updated_at, updated_by
  ) VALUES (
    handover_id, p_society_id, p_unit_id, p_event_type, p_move_id, p_case_id, p_handover_on,
    'open', p_note, 1, gen_random_uuid(), p_created_at, p_admin, p_created_at, p_admin
  );
  FOR item IN SELECT value FROM pg_catalog.jsonb_array_elements(template) LOOP
    pos := pos + 1;
    INSERT INTO public.unit_handover_items (
      society_id, handover_id, position, item_key, label, response, note
    ) VALUES (
      p_society_id, handover_id, pos, item ->> 'key', item ->> 'label',
      coalesce(
        p_responses -> (item ->> 'key') ->> 'response',
        CASE WHEN p_responses <> '{}'::jsonb THEN 'yes' END
      ),
      p_responses -> (item ->> 'key') ->> 'note'
    );
  END LOOP;
  FOR party IN SELECT value FROM pg_catalog.jsonb_array_elements(p_parties) LOOP
    INSERT INTO public.unit_handover_parties (
      society_id, handover_id, membership_id, party_name, role_snapshot
    ) VALUES (
      p_society_id, handover_id, (party ->> 'membershipId')::uuid, party ->> 'name',
      party ->> 'role'
    );
  END LOOP;
  INSERT INTO public.unit_handover_revisions (
    society_id, handover_id, action, "before", "after", changed_by, changed_at
  ) VALUES (
    p_society_id, handover_id, 'created', NULL,
    private.unit_handover_snapshot(p_society_id, handover_id), p_admin, p_created_at
  );
  PERFORM private.demo_v2_audit(
    p_society_id, p_admin, 'admin', 'core.unit_handover.create', 'unit_handover',
    handover_id::text, p_created_at,
    pg_catalog.jsonb_build_object(
      'unit_id', p_unit_id, 'event_type', p_event_type, 'move_id', p_move_id,
      'transfer_case_id', p_case_id
    )
  );
  IF p_responses <> '{}'::jsonb THEN
    snapshot := private.unit_handover_snapshot(p_society_id, handover_id);
    INSERT INTO public.unit_handover_revisions (
      society_id, handover_id, action, "before", "after", reason, changed_by, changed_at
    ) VALUES (
      p_society_id, handover_id, 'items_saved', NULL, snapshot,
      'Checklist walked through with the parties at the flat.', p_admin,
      p_created_at + interval '1 day'
    );
    PERFORM private.demo_v2_audit(
      p_society_id, p_admin, 'admin', 'core.unit_handover.items.save', 'unit_handover',
      handover_id::text, p_created_at + interval '1 day',
      pg_catalog.jsonb_build_object('items', pg_catalog.jsonb_array_length(template))
    );
  END IF;
  IF p_closed_at IS NOT NULL THEN
    FOR party IN SELECT value FROM pg_catalog.jsonb_array_elements(p_parties) LOOP
      INSERT INTO public.unit_handover_acknowledgements (
        society_id, handover_id, membership_id, note, acknowledged_at
      ) VALUES (
        p_society_id, handover_id, (party ->> 'membershipId')::uuid,
        'Checked and agreed at the flat.', p_closed_at - interval '3 hours'
      );
      PERFORM private.demo_v2_audit(
        p_society_id, (party ->> 'userId')::uuid, 'resident', 'core.unit_handover.acknowledge',
        'unit_handover', handover_id::text, p_closed_at - interval '3 hours',
        pg_catalog.jsonb_build_object('membership_id', party ->> 'membershipId')
      );
    END LOOP;
    UPDATE public.unit_handovers
    SET status = 'closed', closed_at = p_closed_at, closed_by = p_admin, version = 2,
      updated_by = p_admin
    WHERE id = handover_id;
    UPDATE public.unit_handovers SET updated_at = p_closed_at WHERE id = handover_id;
    INSERT INTO public.unit_handover_revisions (
      society_id, handover_id, action, "before", "after", reason, changed_by, changed_at
    ) VALUES (
      p_society_id, handover_id, 'closed', snapshot,
      private.unit_handover_snapshot(p_society_id, handover_id),
      'All parties acknowledged the handover.', p_admin, p_closed_at
    );
    PERFORM private.demo_v2_audit(
      p_society_id, p_admin, 'admin', 'core.unit_handover.close', 'unit_handover',
      handover_id::text, p_closed_at, pg_catalog.jsonb_build_object('status', 'closed')
    );
  END IF;
  RETURN handover_id;
END;
$$;
REVOKE ALL ON FUNCTION private.demo_v2_residents_handover(
  uuid, uuid, text, uuid, uuid, date, uuid, timestamptz, jsonb, jsonb, text, timestamptz
) FROM PUBLIC, anon, authenticated, service_role;

-- Off-site owners of vacant flats, incoming tenants and one former tenant.
CREATE FUNCTION private.demo_v2_residents_people(p_ctx jsonb, p_reset_day date)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_s uuid := (p_ctx ->> 'societyId')::uuid;
  v_base integer := (p_ctx ->> 'phoneBase')::integer;
  v_slug text := p_ctx ->> 'slug';
  v_adm uuid := (p_ctx -> 'admin' ->> 'userId')::uuid;
  v_onb date := ((p_ctx ->> 'onboardedAt')::timestamptz AT TIME ZONE 'Asia/Kolkata')::date;
  v_r date := p_reset_day;
  v_out jsonb := '{}';
  v_spec record;
  v_unit jsonb;
  v_person jsonb;
  v_occ uuid;
  v_joined timestamptz;
BEGIN
  FOR v_spec IN SELECT * FROM (VALUES
    ('B-203', 'Arvind Hegde', 0, v_onb - 420),
    ('A-603', 'Nikhil Deshpande', 1, v_onb - 610),
    ('C-402', 'Kavya Shetty', 2, v_onb - 260),
    ('B-1002', 'Sameer Kapoor', 3, v_r - 150)
  ) AS spec(flat, full_name, n, since)
  LOOP
    v_unit := private.demo_v2_residents_unit(p_ctx, v_spec.flat);
    CONTINUE WHEN v_unit IS NULL OR v_unit ->> 'occupancy' <> 'vacant';
    v_joined := (GREATEST(v_spec.since, v_onb + 20 + v_spec.n) + time '11:20')
      AT TIME ZONE 'Asia/Kolkata';
    v_person := private.demo_v2_person(
      v_s, 'owner-offsite.' || lower(v_spec.flat) || '.' || v_slug || '@demo.homeish.invalid',
      v_spec.full_name, 'en', v_base + 3000 + v_spec.n, ARRAY['resident']::text[], v_joined
    );
    INSERT INTO public.unit_occupants (
      society_id, unit_id, membership_id, relationship, is_primary, is_approver, status,
      started_at, created_by, created_at
    ) VALUES (
      v_s, (v_unit ->> 'id')::uuid, (v_person ->> 'membershipId')::uuid, 'owner', false, true,
      'active', v_spec.since, v_adm, v_joined
    ) RETURNING id INTO v_occ;
    PERFORM private.demo_v2_audit(
      v_s, v_adm, 'admin', 'members.unit.assign', 'unit_occupant', v_occ::text,
      v_joined + interval '1 hour',
      pg_catalog.jsonb_build_object(
        'unitId', v_unit ->> 'id', 'membershipId', v_person ->> 'membershipId',
        'relationship', 'owner', 'isPrimary', false, 'isApprover', true
      )
    );
    v_out := v_out || pg_catalog.jsonb_build_object(
      'owner:' || v_spec.flat,
      v_person || pg_catalog.jsonb_build_object('occupantId', v_occ, 'unitId', v_unit ->> 'id')
    );
  END LOOP;

  FOR v_spec IN SELECT * FROM (VALUES
    ('applicant:B-203', 'tenant-applicant.b-203', 'Sneha Iyengar', 10, 8),
    ('applicant:B-1002', 'tenant-applicant.b-1002', 'Farhan Siddiqui', 11, 3),
    ('applicant:C-402', 'tenant-applicant.c-402', 'Karthik Subramanian', 12, 14),
    ('applicant:C-402-earlier', 'tenant-applicant-earlier.c-402', 'Vikram Chauhan', 13, 48),
    ('former-tenant', 'former-tenant', 'Ankit Bansal', 14, 790)
  ) AS spec(person_key, email_key, full_name, n, days_ago)
  LOOP
    v_joined := (GREATEST(v_r - v_spec.days_ago, v_onb + 5) + time '20:10')
      AT TIME ZONE 'Asia/Kolkata';
    v_person := private.demo_v2_person(
      v_s, v_spec.email_key || '.' || v_slug || '@demo.homeish.invalid', v_spec.full_name, 'en',
      v_base + 3000 + v_spec.n, ARRAY['resident']::text[], v_joined
    );
    v_out := v_out || pg_catalog.jsonb_build_object(v_spec.person_key, v_person);
  END LOOP;
  RETURN v_out;
END;
$$;
REVOKE ALL ON FUNCTION private.demo_v2_residents_people(jsonb, date)
  FROM PUBLIC, anon, authenticated, service_role;

-- Moves, renewals, applications, permits, transfers, clearances and certificates.
CREATE FUNCTION private.demo_v2_residents_tenancy(p_ctx jsonb, p_reset_day date, p_people jsonb)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
#variable_conflict use_variable
DECLARE
  v_r date := p_reset_day;
  v_s uuid := (p_ctx ->> 'societyId')::uuid;
  v_base integer := (p_ctx ->> 'phoneBase')::integer;
  v_adm uuid := (p_ctx -> 'admin' ->> 'userId')::uuid;
  v_adm_m uuid := (p_ctx -> 'admin' ->> 'membershipId')::uuid;
  v_adm_name text := p_ctx -> 'admin' ->> 'name';
  v_sec jsonb := p_ctx -> 'committee' -> 0;
  v_onb date := ((p_ctx ->> 'onboardedAt')::timestamptz AT TIME ZONE 'Asia/Kolkata')::date;
  v_rahul text := p_ctx -> 'tenant' ->> 'unitNumber';
  v_hist jsonb; v_pend jsonb; v_out jsonb; v_rem jsonb[]; v_own jsonb[];
  v_unit jsonb; v_t jsonb; v_owner jsonb; v_app_person jsonb; v_spec record; v_rule record;
  v_move uuid; v_move2 uuid; v_occ uuid; v_ho uuid; v_ch uuid; v_case uuid;
  v_seller uuid; v_buyer uuid; v_app uuid; v_permit uuid; v_act uuid; v_ren uuid;
  v_cert uuid; v_rules jsonb := '{}'; v_rule_id uuid; v_snapshot jsonb;
  v_hist_start date; v_prev_start date; v_end date; v_at timestamptz; v_ver integer;
  v_parties jsonb; v_reading uuid; v_i integer;
BEGIN
  SELECT x INTO v_hist FROM pg_catalog.jsonb_array_elements(p_ctx -> 'units') AS x
  WHERE x ->> 'occupancy' = 'tenant' AND x ->> 'number' <> v_rahul
  ORDER BY (x ->> 'startedOn')::date DESC, x ->> 'number' LIMIT 1;
  SELECT x INTO v_pend FROM pg_catalog.jsonb_array_elements(p_ctx -> 'units') AS x
  WHERE x ->> 'occupancy' = 'tenant' AND x ->> 'number' <> v_hist ->> 'number'
  ORDER BY (x ->> 'agreementEndsOn')::date, x ->> 'number' LIMIT 1;
  SELECT x INTO v_out FROM pg_catalog.jsonb_array_elements(p_ctx -> 'units') AS x
  WHERE x ->> 'occupancy' = 'tenant'
    AND x ->> 'number' NOT IN (v_hist ->> 'number', v_pend ->> 'number', v_rahul)
  ORDER BY (x ->> 'agreementEndsOn')::date, x ->> 'number' LIMIT 1;
  v_rem := ARRAY(
    SELECT x FROM pg_catalog.jsonb_array_elements(p_ctx -> 'units') AS x
    WHERE x ->> 'occupancy' = 'tenant'
      AND x ->> 'number' NOT IN (
        v_hist ->> 'number', v_pend ->> 'number', v_out ->> 'number', v_rahul
      )
    ORDER BY x ->> 'number'
  );
  v_own := ARRAY(
    SELECT x FROM pg_catalog.jsonb_array_elements(p_ctx -> 'units') AS x
    WHERE x ->> 'occupancy' = 'owner'
      AND x ->> 'number' <> coalesce(p_ctx -> 'residentOwner' ->> 'unitNumber', '')
      AND NOT EXISTS (
        SELECT 1 FROM pg_catalog.jsonb_array_elements(p_ctx -> 'committee') AS c
        WHERE c ->> 'unitNumber' = x ->> 'number'
      )
    ORDER BY x ->> 'block', (x ->> 'floor')::int DESC, x ->> 'number'
  );

  -- Admin acknowledgement shown before any clearance work.
  INSERT INTO public.tenancy_clearance_acknowledgements (
    society_id, warning_text, acknowledged_at, acknowledged_by, client_request_id
  ) VALUES (
    v_s,
    'This clearance record is not legal advice and is not proof of title transfer. '
      || 'Follow the state act or bye-laws that apply to the society.',
    private.demo_v2_at(v_r, 160, '10:05'), v_adm, gen_random_uuid()
  );
  PERFORM private.demo_v2_audit(
    v_s, v_adm, 'admin', 'tenancy.clearance.acknowledge', 'tenancy_clearance', v_s::text,
    private.demo_v2_at(v_r, 160, '10:05'), pg_catalog.jsonb_build_object('acknowledged', true)
  );

  ---------------------------------------------------------------------------
  -- Move-in requests for vacant flats.
  ---------------------------------------------------------------------------
  v_owner := p_people -> 'owner:B-203';
  v_t := p_people -> 'applicant:B-203';
  v_unit := private.demo_v2_residents_unit(p_ctx, 'B-203');
  IF v_owner IS NOT NULL AND v_t IS NOT NULL THEN
    INSERT INTO public.unit_occupants (
      society_id, unit_id, membership_id, relationship, is_primary, is_approver, status,
      started_at, created_by, created_at
    ) VALUES (
      v_s, (v_unit ->> 'id')::uuid, (v_t ->> 'membershipId')::uuid, 'tenant', true, true,
      'pending', v_r + 6, (v_owner ->> 'userId')::uuid, private.demo_v2_at(v_r, 5, '21:15')
    ) RETURNING id INTO v_occ;
    v_end := (v_r + 6 + interval '11 months' - interval '1 day')::date;
    INSERT INTO public.tenancy_moves (
      society_id, unit_id, tenant_membership_id, occupancy_id, kind, starts_at, ends_at,
      agreement_expires_on, agreement_type, agreement_starts_on, status, version,
      owner_consent_occupancy_id, consented_at, consented_by, verification_status,
      client_request_id, created_at, created_by, updated_at, updated_by
    ) VALUES (
      v_s, (v_unit ->> 'id')::uuid, (v_t ->> 'membershipId')::uuid, v_occ, 'move_in',
      private.demo_v2_at(v_r, -6, '10:00'), (v_end + time '23:00') AT TIME ZONE 'Asia/Kolkata',
      v_end, 'leave_and_licence', v_r + 6, 'pending_review', 2,
      (v_owner ->> 'occupantId')::uuid, private.demo_v2_at(v_r, 3, '19:40'),
      (v_owner ->> 'userId')::uuid, 'pending', gen_random_uuid(),
      private.demo_v2_at(v_r, 5, '21:15'), (v_owner ->> 'userId')::uuid,
      private.demo_v2_at(v_r, 3, '19:40'), (v_owner ->> 'userId')::uuid
    ) RETURNING id INTO v_move;
    PERFORM private.demo_v2_residents_move_event(v_s, v_move, 'created', 'awaiting_consent', 1,
      (v_owner ->> 'userId')::uuid, 'resident', private.demo_v2_at(v_r, 5, '21:15'));
    PERFORM private.demo_v2_residents_move_event(v_s, v_move, 'consented', 'pending_review', 2,
      (v_owner ->> 'userId')::uuid, 'resident', private.demo_v2_at(v_r, 3, '19:40'));
  END IF;

  v_owner := p_people -> 'owner:B-1002';
  v_t := p_people -> 'applicant:B-1002';
  v_unit := private.demo_v2_residents_unit(p_ctx, 'B-1002');
  IF v_owner IS NOT NULL AND v_t IS NOT NULL THEN
    INSERT INTO public.unit_occupants (
      society_id, unit_id, membership_id, relationship, is_primary, is_approver, status,
      started_at, created_by, created_at
    ) VALUES (
      v_s, (v_unit ->> 'id')::uuid, (v_t ->> 'membershipId')::uuid, 'tenant', true, true,
      'pending', v_r + 12, (v_t ->> 'userId')::uuid, private.demo_v2_at(v_r, 1, '22:05')
    ) RETURNING id INTO v_occ;
    v_end := (v_r + 12 + interval '11 months' - interval '1 day')::date;
    INSERT INTO public.tenancy_moves (
      society_id, unit_id, tenant_membership_id, occupancy_id, kind, starts_at, ends_at,
      agreement_expires_on, agreement_type, agreement_starts_on, status, version,
      client_request_id, created_at, created_by, updated_at, updated_by
    ) VALUES (
      v_s, (v_unit ->> 'id')::uuid, (v_t ->> 'membershipId')::uuid, v_occ, 'move_in',
      private.demo_v2_at(v_r, -12, '09:00'), (v_end + time '23:00') AT TIME ZONE 'Asia/Kolkata',
      v_end, 'company_lease', v_r + 12, 'awaiting_consent', 1, gen_random_uuid(),
      private.demo_v2_at(v_r, 1, '22:05'), (v_t ->> 'userId')::uuid,
      private.demo_v2_at(v_r, 1, '22:05'), (v_t ->> 'userId')::uuid
    ) RETURNING id INTO v_move;
    PERFORM private.demo_v2_residents_move_event(v_s, v_move, 'created', 'awaiting_consent', 1,
      (v_t ->> 'userId')::uuid, 'resident', private.demo_v2_at(v_r, 1, '22:05'));
  END IF;

  v_owner := p_people -> 'owner:C-402';
  v_unit := private.demo_v2_residents_unit(p_ctx, 'C-402');
  v_t := p_people -> 'applicant:C-402-earlier';
  IF v_owner IS NOT NULL AND v_t IS NOT NULL THEN
    INSERT INTO public.unit_occupants (
      society_id, unit_id, membership_id, relationship, is_primary, is_approver, status,
      started_at, ended_at, created_by, created_at
    ) VALUES (
      v_s, (v_unit ->> 'id')::uuid, (v_t ->> 'membershipId')::uuid, 'tenant', true, true,
      'ended', v_r - 45, v_r - 40, (v_t ->> 'userId')::uuid, private.demo_v2_at(v_r, 45, '20:30')
    ) RETURNING id INTO v_occ;
    v_end := (v_r - 35 + interval '11 months' - interval '1 day')::date;
    INSERT INTO public.tenancy_moves (
      society_id, unit_id, tenant_membership_id, occupancy_id, kind, starts_at, ends_at,
      agreement_expires_on, agreement_type, agreement_starts_on, status, version,
      owner_consent_occupancy_id, consented_at, consented_by, verification_status,
      verification_checked_on, verification_reference,
      client_request_id, created_at, created_by, updated_at, updated_by
    ) VALUES (
      v_s, (v_unit ->> 'id')::uuid, (v_t ->> 'membershipId')::uuid, v_occ, 'move_in',
      private.demo_v2_at(v_r, 35, '10:00'), (v_end + time '23:00') AT TIME ZONE 'Asia/Kolkata',
      v_end, 'rental', v_r - 35, 'rejected', 3, (v_owner ->> 'occupantId')::uuid,
      private.demo_v2_at(v_r, 44, '09:10'), (v_owner ->> 'userId')::uuid, 'rejected', v_r - 41,
      'Verification form returned incomplete', gen_random_uuid(),
      private.demo_v2_at(v_r, 45, '20:30'), (v_t ->> 'userId')::uuid,
      private.demo_v2_at(v_r, 40, '17:45'), v_adm
    ) RETURNING id INTO v_move;
    PERFORM private.demo_v2_residents_move_event(v_s, v_move, 'created', 'awaiting_consent', 1,
      (v_t ->> 'userId')::uuid, 'resident', private.demo_v2_at(v_r, 45, '20:30'));
    PERFORM private.demo_v2_residents_move_event(v_s, v_move, 'consented', 'pending_review', 2,
      (v_owner ->> 'userId')::uuid, 'resident', private.demo_v2_at(v_r, 44, '09:10'));
    PERFORM private.demo_v2_residents_move_event(v_s, v_move, 'rejected', 'rejected', 3,
      v_adm, 'admin', private.demo_v2_at(v_r, 40, '17:45'),
      'Tenant verification form came back incomplete and the owner asked us to hold the flat.');
    PERFORM private.demo_v2_audit(
      v_s, v_adm, 'admin', 'members.unit.end', 'unit_occupant', v_occ::text,
      private.demo_v2_at(v_r, 40, '17:46'), pg_catalog.jsonb_build_object('status', 'ended'),
      pg_catalog.jsonb_build_object('status', 'pending')
    );
  END IF;

  v_t := p_people -> 'applicant:C-402';
  IF v_owner IS NOT NULL AND v_t IS NOT NULL THEN
    INSERT INTO public.unit_occupants (
      society_id, unit_id, membership_id, relationship, is_primary, is_approver, status,
      started_at, created_by, created_at
    ) VALUES (
      v_s, (v_unit ->> 'id')::uuid, (v_t ->> 'membershipId')::uuid, 'tenant', true, true,
      'pending', v_r + 3, (v_t ->> 'userId')::uuid, private.demo_v2_at(v_r, 11, '19:50')
    ) RETURNING id INTO v_occ;
    v_end := (v_r + 3 + interval '11 months' - interval '1 day')::date;
    INSERT INTO public.tenancy_moves (
      society_id, unit_id, tenant_membership_id, occupancy_id, kind, starts_at, ends_at,
      agreement_expires_on, agreement_type, agreement_starts_on, status, version,
      owner_consent_occupancy_id, consented_at, consented_by, approved_at, approved_by,
      verification_status, verification_checked_on, verification_reference,
      client_request_id, created_at, created_by, updated_at, updated_by
    ) VALUES (
      v_s, (v_unit ->> 'id')::uuid, (v_t ->> 'membershipId')::uuid, v_occ, 'move_in',
      private.demo_v2_at(v_r, -3, '09:30'), (v_end + time '23:00') AT TIME ZONE 'Asia/Kolkata',
      v_end, 'leave_and_licence', v_r + 3, 'approved', 3, (v_owner ->> 'occupantId')::uuid,
      private.demo_v2_at(v_r, 10, '08:45'), (v_owner ->> 'userId')::uuid,
      private.demo_v2_at(v_r, 7, '16:20'), v_adm, 'verified', v_r - 8,
      'Online tenant verification acknowledged', gen_random_uuid(),
      private.demo_v2_at(v_r, 11, '19:50'), (v_t ->> 'userId')::uuid,
      private.demo_v2_at(v_r, 7, '16:20'), v_adm
    ) RETURNING id INTO v_move;
    PERFORM private.demo_v2_residents_move_event(v_s, v_move, 'created', 'awaiting_consent', 1,
      (v_t ->> 'userId')::uuid, 'resident', private.demo_v2_at(v_r, 11, '19:50'));
    PERFORM private.demo_v2_residents_move_event(v_s, v_move, 'consented', 'pending_review', 2,
      (v_owner ->> 'userId')::uuid, 'resident', private.demo_v2_at(v_r, 10, '08:45'));
    PERFORM private.demo_v2_residents_move_event(v_s, v_move, 'approved', 'approved', 3,
      v_adm, 'admin', private.demo_v2_at(v_r, 7, '16:20'));
    PERFORM private.demo_v2_audit(
      v_s, v_adm, 'admin', 'tenancy.verification.update', 'tenancy_move', v_move::text,
      private.demo_v2_at(v_r, 8, '12:10'),
      pg_catalog.jsonb_build_object('verification_status', 'verified')
    );
    PERFORM private.demo_v2_residents_handover(
      v_s, (v_unit ->> 'id')::uuid, 'tenant_move_in', v_move, NULL, v_r + 3, v_adm,
      private.demo_v2_at(v_r, 2, '11:30'),
      pg_catalog.jsonb_build_array(
        pg_catalog.jsonb_build_object('membershipId', v_t ->> 'membershipId',
          'userId', v_t ->> 'userId', 'name', v_t ->> 'name', 'role', 'tenant'),
        pg_catalog.jsonb_build_object('membershipId', v_owner ->> 'membershipId',
          'userId', v_owner ->> 'userId', 'name', v_owner ->> 'name', 'role', 'owner')
      ),
      '{}'::jsonb, 'Move-in walkthrough planned for the morning of the shifting day.'
    );
  END IF;

  ---------------------------------------------------------------------------
  -- Flat history: a former tenant moved in, moved out with a closed handover and
  -- clearance certificate, then the current tenant moved in.
  ---------------------------------------------------------------------------
  v_t := p_people -> 'former-tenant';
  IF v_hist IS NOT NULL AND v_t IS NOT NULL THEN
    v_hist_start := (v_hist ->> 'startedOn')::date;
    v_prev_start := GREATEST(v_hist_start - 700, v_onb + 15);
    INSERT INTO public.unit_occupants (
      society_id, unit_id, membership_id, relationship, is_primary, is_approver, status,
      started_at, ended_at, created_by, created_at
    ) VALUES (
      v_s, (v_hist ->> 'id')::uuid, (v_t ->> 'membershipId')::uuid, 'tenant', true, true,
      'ended', v_prev_start, v_hist_start - 12, v_adm,
      (v_prev_start - 6 + time '20:00') AT TIME ZONE 'Asia/Kolkata'
    ) RETURNING id INTO v_occ;
    PERFORM private.demo_v2_act_as(v_adm);
    INSERT INTO public.tenancy_moves (
      society_id, unit_id, tenant_membership_id, occupancy_id, kind, starts_at, ends_at,
      agreement_expires_on, agreement_type, agreement_starts_on, status, version,
      owner_consent_occupancy_id, consented_at, consented_by, approved_at, approved_by,
      verification_status, verification_checked_on, verification_reference,
      client_request_id, created_at, created_by, updated_at, updated_by
    ) VALUES (
      v_s, (v_hist ->> 'id')::uuid, (v_t ->> 'membershipId')::uuid, v_occ, 'move_in',
      (v_prev_start + time '10:00') AT TIME ZONE 'Asia/Kolkata',
      (v_hist_start - 12 + time '23:00') AT TIME ZONE 'Asia/Kolkata', v_hist_start - 12,
      'rental', v_prev_start, 'approved', 3, (v_hist -> 'landlord' ->> 'occupantId')::uuid,
      (v_prev_start - 5 + time '09:00') AT TIME ZONE 'Asia/Kolkata',
      (v_hist -> 'landlord' ->> 'userId')::uuid,
      (v_prev_start - 3 + time '12:00') AT TIME ZONE 'Asia/Kolkata', v_adm,
      'verified', v_prev_start - 4, 'Online tenant verification acknowledged',
      gen_random_uuid(), (v_prev_start - 6 + time '20:00') AT TIME ZONE 'Asia/Kolkata',
      (v_t ->> 'userId')::uuid, (v_prev_start - 3 + time '12:00') AT TIME ZONE 'Asia/Kolkata',
      v_adm
    ) RETURNING id INTO v_move;
    UPDATE public.tenancy_moves
    SET status = 'completed', version = 4,
      completed_at = (v_prev_start + time '18:00') AT TIME ZONE 'Asia/Kolkata',
      completed_by = v_adm,
      updated_at = (v_prev_start + time '18:00') AT TIME ZONE 'Asia/Kolkata', updated_by = v_adm
    WHERE id = v_move;
    PERFORM private.demo_v2_residents_move_event(v_s, v_move, 'created', 'awaiting_consent', 1,
      (v_t ->> 'userId')::uuid, 'resident',
      (v_prev_start - 6 + time '20:00') AT TIME ZONE 'Asia/Kolkata');
    PERFORM private.demo_v2_residents_move_event(v_s, v_move, 'consented', 'pending_review', 2,
      (v_hist -> 'landlord' ->> 'userId')::uuid, 'resident',
      (v_prev_start - 5 + time '09:00') AT TIME ZONE 'Asia/Kolkata');
    PERFORM private.demo_v2_residents_move_event(v_s, v_move, 'approved', 'approved', 3,
      v_adm, 'admin', (v_prev_start - 3 + time '12:00') AT TIME ZONE 'Asia/Kolkata');
    PERFORM private.demo_v2_residents_move_event(v_s, v_move, 'completed', 'completed', 4,
      v_adm, 'admin', (v_prev_start + time '18:00') AT TIME ZONE 'Asia/Kolkata');

    INSERT INTO public.tenancy_moves (
      society_id, unit_id, tenant_membership_id, occupancy_id, kind, starts_at, ends_at,
      status, version, approved_at, approved_by, client_request_id,
      created_at, created_by, updated_at, updated_by
    ) VALUES (
      v_s, (v_hist ->> 'id')::uuid, (v_t ->> 'membershipId')::uuid, v_occ, 'move_out',
      (v_hist_start - 12 + time '09:00') AT TIME ZONE 'Asia/Kolkata',
      (v_hist_start - 12 + time '17:00') AT TIME ZONE 'Asia/Kolkata',
      'approved', 2, (v_hist_start - 25 + time '15:00') AT TIME ZONE 'Asia/Kolkata', v_adm,
      gen_random_uuid(), (v_hist_start - 30 + time '21:00') AT TIME ZONE 'Asia/Kolkata',
      (v_t ->> 'userId')::uuid, (v_hist_start - 25 + time '15:00') AT TIME ZONE 'Asia/Kolkata',
      v_adm
    ) RETURNING id INTO v_move2;
    v_parties := pg_catalog.jsonb_build_array(
      pg_catalog.jsonb_build_object('membershipId', v_t ->> 'membershipId',
        'userId', v_t ->> 'userId', 'name', v_t ->> 'name', 'role', 'tenant'),
      pg_catalog.jsonb_build_object('membershipId', v_hist -> 'landlord' ->> 'membershipId',
        'userId', v_hist -> 'landlord' ->> 'userId', 'name', v_hist -> 'landlord' ->> 'name',
        'role', 'owner')
    );
    v_ho := private.demo_v2_residents_handover(
      v_s, (v_hist ->> 'id')::uuid, 'tenant_move_out', v_move2, NULL, v_hist_start - 12, v_adm,
      (v_hist_start - 14 + time '11:00') AT TIME ZONE 'Asia/Kolkata', v_parties,
      '{"keys":{"response":"yes","note":"3 main door keys and 1 bedroom key returned"},
        "access_cards":{"response":"yes","note":"2 cards deactivated at the gate"},
        "parking_sticker":{"response":"yes"},
        "meters":{"response":"yes","note":"Final electricity and water readings noted"},
        "fittings":{"response":"no","note":"Bathroom mirror cracked; owner deducted from deposit"}}'::jsonb,
      'Move-out inspection with the owner present.',
      (v_hist_start - 12 + time '16:00') AT TIME ZONE 'Asia/Kolkata'
    );
    UPDATE public.tenancy_moves
    SET status = 'completed', version = 3,
      completed_at = (v_hist_start - 12 + time '17:30') AT TIME ZONE 'Asia/Kolkata',
      completed_by = v_adm,
      updated_at = (v_hist_start - 12 + time '17:30') AT TIME ZONE 'Asia/Kolkata',
      updated_by = v_adm
    WHERE id = v_move2;
    PERFORM private.demo_v2_act_as_service();
    PERFORM private.demo_v2_residents_move_event(v_s, v_move2, 'created', 'pending_review', 1,
      (v_t ->> 'userId')::uuid, 'resident',
      (v_hist_start - 30 + time '21:00') AT TIME ZONE 'Asia/Kolkata');
    PERFORM private.demo_v2_residents_move_event(v_s, v_move2, 'approved', 'approved', 2,
      v_adm, 'admin', (v_hist_start - 25 + time '15:00') AT TIME ZONE 'Asia/Kolkata');
    PERFORM private.demo_v2_residents_move_event(v_s, v_move2, 'completed', 'completed', 3,
      v_adm, 'admin', (v_hist_start - 12 + time '17:30') AT TIME ZONE 'Asia/Kolkata');
    PERFORM private.demo_v2_audit(
      v_s, v_adm, 'admin', 'members.unit.end', 'unit_occupant', v_occ::text,
      (v_hist_start - 12 + time '17:35') AT TIME ZONE 'Asia/Kolkata',
      pg_catalog.jsonb_build_object('status', 'ended'),
      pg_catalog.jsonb_build_object('status', 'active')
    );
    PERFORM private.demo_v2_residents_certificate(
      v_s, 'clearance', v_move2, NULL, NULL, NULL, (v_hist ->> 'id')::uuid, v_hist ->> 'number',
      pg_catalog.jsonb_build_array(
        pg_catalog.jsonb_build_object('role', 'tenant', 'name', v_t ->> 'name',
          'membership_id', v_t ->> 'membershipId'),
        pg_catalog.jsonb_build_object('role', 'owner', 'name', v_hist -> 'landlord' ->> 'name',
          'membership_id', v_hist -> 'landlord' ->> 'membershipId')
      ),
      'Move-out clearance: no society dues pending against the outgoing tenant.',
      v_sec ->> 'name', coalesce(v_sec ->> 'title', 'Secretary'), v_adm,
      (v_hist_start - 10 + time '11:15') AT TIME ZONE 'Asia/Kolkata'
    );
    PERFORM private.demo_v2_residents_move_event(v_s, v_move2, 'noc_issued', 'completed', 3,
      v_adm, 'admin', (v_hist_start - 10 + time '11:16') AT TIME ZONE 'Asia/Kolkata');
  END IF;

  ---------------------------------------------------------------------------
  -- Move-out in progress with clearance, handover and follow-ups.
  ---------------------------------------------------------------------------
  IF v_out IS NOT NULL THEN
    v_end := (v_out ->> 'agreementEndsOn')::date;
    INSERT INTO public.tenancy_moves (
      society_id, unit_id, tenant_membership_id, occupancy_id, kind, starts_at, ends_at,
      status, version, approved_at, approved_by, client_request_id,
      created_at, created_by, updated_at, updated_by
    ) VALUES (
      v_s, (v_out ->> 'id')::uuid, (v_out -> 'primary' ->> 'membershipId')::uuid,
      (v_out -> 'primary' ->> 'occupantId')::uuid, 'move_out',
      (v_end + time '08:30') AT TIME ZONE 'Asia/Kolkata',
      (v_end + time '18:00') AT TIME ZONE 'Asia/Kolkata', 'approved', 2,
      private.demo_v2_at(v_r, 9, '12:40'), v_adm, gen_random_uuid(),
      private.demo_v2_at(v_r, 12, '21:30'), (v_out -> 'primary' ->> 'userId')::uuid,
      private.demo_v2_at(v_r, 9, '12:40'), v_adm
    ) RETURNING id INTO v_move;
    PERFORM private.demo_v2_residents_move_event(v_s, v_move, 'created', 'pending_review', 1,
      (v_out -> 'primary' ->> 'userId')::uuid, 'resident', private.demo_v2_at(v_r, 12, '21:30'));
    PERFORM private.demo_v2_residents_move_event(v_s, v_move, 'approved', 'approved', 2,
      v_adm, 'admin', private.demo_v2_at(v_r, 9, '12:40'));

    INSERT INTO public.tenancy_clearance_handovers (
      society_id, move_id, unit_id, basis, evidence_mode, dues_snapshot,
      responsible_membership_id, responsible_role, admin_note, status, version,
      approved_at, approved_by, approval_reference, client_request_id,
      created_at, created_by, updated_at, updated_by
    ) VALUES (
      v_s, v_move, (v_out ->> 'id')::uuid, 'bills', 'in_app_and_upload',
      pg_catalog.jsonb_build_object('status', 'cleared', 'bills', pg_catalog.jsonb_build_array(),
        'total_paise', 0, 'checked_at', private.demo_v2_at(v_r, 6, '10:30')),
      (v_out -> 'primary' ->> 'membershipId')::uuid, 'tenant',
      'Maintenance paid up to the current month. Water meter reading to be taken on the move-out day.',
      'approved', 2, private.demo_v2_at(v_r, 4, '15:10'), v_adm,
      'Dues ledger checked by the estate office', gen_random_uuid(),
      private.demo_v2_at(v_r, 6, '10:30'), v_adm, private.demo_v2_at(v_r, 4, '15:10'), v_adm
    ) RETURNING id INTO v_ch;
    PERFORM private.demo_v2_audit(
      v_s, v_adm, 'admin', 'tenancy.handover.draft', 'tenancy_clearance_handover', v_ch::text,
      private.demo_v2_at(v_r, 6, '10:30'),
      pg_catalog.jsonb_build_object('basis', 'bills', 'evidence_mode', 'in_app_and_upload')
    );
    INSERT INTO public.tenancy_clearance_consents (
      society_id, handover_id, membership_id, role, expected_version, consented_at, consented_by
    ) VALUES
      (v_s, v_ch, (v_out -> 'primary' ->> 'membershipId')::uuid, 'tenant', 1,
        private.demo_v2_at(v_r, 5, '20:15'), (v_out -> 'primary' ->> 'userId')::uuid),
      (v_s, v_ch, (v_out -> 'landlord' ->> 'membershipId')::uuid, 'owner', 1,
        private.demo_v2_at(v_r, 5, '22:40'), (v_out -> 'landlord' ->> 'userId')::uuid);
    PERFORM private.demo_v2_audit(
      v_s, v_adm, 'admin', 'tenancy.handover.approve', 'tenancy_clearance_handover', v_ch::text,
      private.demo_v2_at(v_r, 4, '15:10'),
      pg_catalog.jsonb_build_object('approval_reference', 'Dues ledger checked by the estate office')
    );
    PERFORM private.demo_v2_act_as(v_adm);
    v_ho := private.demo_v2_residents_handover(
      v_s, (v_out ->> 'id')::uuid, 'tenant_move_out', v_move, NULL, v_end, v_adm,
      private.demo_v2_at(v_r, 3, '11:00'),
      pg_catalog.jsonb_build_array(
        pg_catalog.jsonb_build_object('membershipId', v_out -> 'primary' ->> 'membershipId',
          'userId', v_out -> 'primary' ->> 'userId', 'name', v_out -> 'primary' ->> 'name',
          'role', 'tenant'),
        pg_catalog.jsonb_build_object('membershipId', v_out -> 'landlord' ->> 'membershipId',
          'userId', v_out -> 'landlord' ->> 'userId', 'name', v_out -> 'landlord' ->> 'name',
          'role', 'owner')
      ),
      '{"keys":{"response":"yes","note":"Pre-check: all 4 keys available"},
        "parking_sticker":{"response":"no","note":"Sticker to be removed on move-out day"}}'::jsonb,
      'Pre-move-out check done; final walkthrough on the shifting day.'
    );
    PERFORM private.demo_v2_act_as_service();
    SELECT id INTO v_reading FROM public.metering_readings
    WHERE society_id = v_s AND unit_id = (v_out ->> 'id')::uuid
    ORDER BY reading_date DESC LIMIT 1;
    IF v_reading IS NOT NULL THEN
      INSERT INTO public.unit_handover_readings (
        society_id, handover_id, reading_id, added_at, added_by, client_request_id
      ) VALUES (
        v_s, v_ho, v_reading, private.demo_v2_at(v_r, 3, '11:20'), v_adm, gen_random_uuid()
      );
      PERFORM private.demo_v2_audit(
        v_s, v_adm, 'admin', 'core.unit_handover.reading.link', 'unit_handover', v_ho::text,
        private.demo_v2_at(v_r, 3, '11:20'), pg_catalog.jsonb_build_object('reading_id', v_reading)
      );
    END IF;

    FOR v_spec IN SELECT * FROM (VALUES
      ('vehicles', 'Remove two-wheeler from the vehicle register', 'tenant', 'open', 0, NULL::text),
      ('parking', 'Release basement parking slot after move-out', 'admin', 'open', 1, NULL),
      ('helper_links', 'End cook and maid access to the flat', 'tenant', 'done', 2,
        'Both helpers unlinked from the flat; guard desk informed.'),
      ('future_invitations', 'Cancel standing gate invitations after move-out', 'tenant',
        'needs_reassignment', 3, NULL)
    ) AS spec(source_type, label, who, status, n, outcome)
    LOOP
      INSERT INTO public.tenancy_transition_actions (
        society_id, move_id, source_type, safe_label, assigned_membership_id, reason, due_on,
        status, outcome, version, resolved_at, client_request_id,
        created_at, created_by, updated_at, updated_by
      ) VALUES (
        v_s, v_move, v_spec.source_type, v_spec.label,
        CASE WHEN v_spec.who = 'admin' THEN v_adm_m
          ELSE (v_out -> 'primary' ->> 'membershipId')::uuid END,
        'Close before the move-out day so the next occupant starts clean.', v_end,
        v_spec.status, v_spec.outcome, CASE WHEN v_spec.status = 'open' THEN 1 ELSE 2 END,
        CASE WHEN v_spec.status = 'done' THEN private.demo_v2_at(v_r, 1, '18:20') END,
        gen_random_uuid(), private.demo_v2_at(v_r, 8, '10:00') + v_spec.n * interval '2 minutes',
        v_adm, private.demo_v2_at(v_r, 1, '18:20'), v_adm
      ) RETURNING id INTO v_act;
      INSERT INTO public.tenancy_transition_events (
        society_id, action_id, action, version, created_at, created_by
      ) VALUES (v_s, v_act, 'assigned', 1, private.demo_v2_at(v_r, 8, '10:00'), v_adm);
      PERFORM private.demo_v2_audit(
        v_s, v_adm, 'admin', 'tenancy.transition.followup.assign', 'tenancy_transition_action',
        v_act::text, private.demo_v2_at(v_r, 8, '10:00'),
        pg_catalog.jsonb_build_object('source_type', v_spec.source_type, 'version', 1)
      );
      IF v_spec.status = 'done' THEN
        INSERT INTO public.tenancy_transition_events (
          society_id, action_id, action, version, reason, created_at, created_by
        ) VALUES (v_s, v_act, 'resolved', 2, v_spec.outcome,
          private.demo_v2_at(v_r, 1, '18:20'), v_adm);
        PERFORM private.demo_v2_audit(
          v_s, v_adm, 'admin', 'tenancy.transition.followup.resolve', 'tenancy_transition_action',
          v_act::text, private.demo_v2_at(v_r, 1, '18:20'),
          pg_catalog.jsonb_build_object('outcome', v_spec.outcome, 'version', 2)
        );
      ELSIF v_spec.status = 'needs_reassignment' THEN
        INSERT INTO public.tenancy_transition_events (
          society_id, action_id, action, version, reason, created_at, created_by
        ) VALUES (v_s, v_act, 'needs_reassignment', 2,
          'Tenant says the invitations were created by the owner; needs the owner to cancel.',
          private.demo_v2_at(v_r, 2, '09:15'), (v_out -> 'primary' ->> 'userId')::uuid);
      ELSE
        INSERT INTO public.tenancy_transition_events (
          society_id, action_id, action, version, created_at, created_by
        ) VALUES (v_s, v_act, 'reminder_due', 1, private.demo_v2_at(v_r, 0, '08:00'), v_adm);
      END IF;
    END LOOP;
  END IF;

  ---------------------------------------------------------------------------
  -- Cancelled move-out and renewals in every state.
  ---------------------------------------------------------------------------
  IF cardinality(v_rem) >= 1 THEN
    v_t := v_rem[1];
    INSERT INTO public.tenancy_moves (
      society_id, unit_id, tenant_membership_id, occupancy_id, kind, starts_at, ends_at,
      status, version, client_request_id, created_at, created_by, updated_at, updated_by
    ) VALUES (
      v_s, (v_t ->> 'id')::uuid, (v_t -> 'primary' ->> 'membershipId')::uuid,
      (v_t -> 'primary' ->> 'occupantId')::uuid, 'move_out',
      private.demo_v2_at(v_r, -40, '09:00'), private.demo_v2_at(v_r, -40, '17:00'),
      'cancelled', 2, gen_random_uuid(), private.demo_v2_at(v_r, 30, '22:10'),
      (v_t -> 'primary' ->> 'userId')::uuid, private.demo_v2_at(v_r, 26, '19:05'),
      (v_t -> 'primary' ->> 'userId')::uuid
    ) RETURNING id INTO v_move;
    PERFORM private.demo_v2_residents_move_event(v_s, v_move, 'created', 'pending_review', 1,
      (v_t -> 'primary' ->> 'userId')::uuid, 'resident', private.demo_v2_at(v_r, 30, '22:10'));
    PERFORM private.demo_v2_residents_move_event(v_s, v_move, 'cancelled', 'cancelled', 2,
      (v_t -> 'primary' ->> 'userId')::uuid, 'resident', private.demo_v2_at(v_r, 26, '19:05'),
      'Owner agreed to renew the agreement, so we are staying on.');
  END IF;

  FOR v_spec IN SELECT * FROM (VALUES
    (0, 'pending', 4, NULL::integer, NULL::text),
    (1, 'approved', 25, 20, NULL),
    (2, 'rejected', 60, 55,
      'The uploaded agreement is unsigned on the last page. Upload the fully signed and stamped copy.'),
    (3, 'cancelled', 15, 14,
      'Withdrawn at the tenant''s request; the wrong year''s agreement was uploaded.')
  ) AS spec(slot, status, created_ago, decided_ago, reason)
  LOOP
    v_t := CASE WHEN v_spec.slot = 0 THEN v_pend ELSE v_rem[v_spec.slot] END;
    CONTINUE WHEN v_t IS NULL;
    SELECT id, agreement_expires_on INTO v_move, v_end FROM public.tenancy_moves
    WHERE society_id = v_s AND occupancy_id = (v_t -> 'primary' ->> 'occupantId')::uuid
      AND kind = 'move_in' AND status = 'completed'
    ORDER BY completed_at DESC LIMIT 1;
    CONTINUE WHEN v_move IS NULL;
    v_ren := gen_random_uuid();
    INSERT INTO public.tenancy_renewals (
      id, society_id, unit_id, occupancy_id, source_move_id, tenant_membership_id,
      proposed_starts_on, proposed_expires_on, agreement_type, agreement_path, content_type,
      size_bytes, party_membership_ids, status, reason, version, purge_after,
      approved_at, approved_by, client_request_id, created_at, created_by, updated_at, updated_by
    ) VALUES (
      v_ren, v_s, (v_t ->> 'id')::uuid, (v_t -> 'primary' ->> 'occupantId')::uuid, v_move,
      (v_t -> 'primary' ->> 'membershipId')::uuid, v_end + 1,
      (v_end + 1 + interval '11 months' - interval '1 day')::date, 'leave_and_licence',
      v_s::text || '/renewals/' || (v_t -> 'primary' ->> 'occupantId') || '/'
        || gen_random_uuid()::text || '.pdf',
      'application/pdf', 388000 + v_spec.slot * 7313,
      ARRAY[(v_t -> 'primary' ->> 'membershipId')::uuid,
        (v_t -> 'landlord' ->> 'membershipId')::uuid],
      v_spec.status, v_spec.reason, CASE WHEN v_spec.status = 'pending' THEN 1 ELSE 2 END,
      CASE WHEN v_spec.status = 'rejected'
        THEN private.demo_v2_at(v_r, v_spec.decided_ago - 30, '00:00') END,
      CASE WHEN v_spec.status = 'approved' THEN private.demo_v2_at(v_r, v_spec.decided_ago, '12:30') END,
      CASE WHEN v_spec.status = 'approved' THEN v_adm END,
      gen_random_uuid(), private.demo_v2_at(v_r, v_spec.created_ago, '20:45'),
      (v_t -> 'primary' ->> 'userId')::uuid,
      private.demo_v2_at(v_r, coalesce(v_spec.decided_ago, v_spec.created_ago), '12:30'),
      CASE WHEN v_spec.decided_ago IS NULL THEN (v_t -> 'primary' ->> 'userId')::uuid ELSE v_adm END
    );
    INSERT INTO public.tenancy_renewal_events (
      society_id, renewal_id, action, version, created_at, created_by
    ) VALUES (v_s, v_ren, 'proposed', 1, private.demo_v2_at(v_r, v_spec.created_ago, '20:45'),
      (v_t -> 'primary' ->> 'userId')::uuid);
    PERFORM private.demo_v2_audit(
      v_s, (v_t -> 'primary' ->> 'userId')::uuid, 'resident', 'tenancy.renewal.propose',
      'tenancy_renewal', v_ren::text, private.demo_v2_at(v_r, v_spec.created_ago, '20:45'),
      pg_catalog.jsonb_build_object('version', 1)
    );
    IF v_spec.status <> 'cancelled' THEN
      INSERT INTO public.tenancy_renewal_events (
        society_id, renewal_id, action, version, membership_id, created_at, created_by
      ) VALUES (v_s, v_ren, 'tenant_confirmed', 1, (v_t -> 'primary' ->> 'membershipId')::uuid,
        private.demo_v2_at(v_r, v_spec.created_ago, '20:50'), (v_t -> 'primary' ->> 'userId')::uuid);
      PERFORM private.demo_v2_audit(
        v_s, (v_t -> 'primary' ->> 'userId')::uuid, 'resident', 'tenancy.renewal.confirm',
        'tenancy_renewal', v_ren::text, private.demo_v2_at(v_r, v_spec.created_ago, '20:50'),
        pg_catalog.jsonb_build_object('version', 1, 'confirmation', 'tenant_confirmed')
      );
    END IF;
    IF v_spec.status = 'approved' THEN
      INSERT INTO public.tenancy_renewal_events (
        society_id, renewal_id, action, version, membership_id, created_at, created_by
      ) VALUES (v_s, v_ren, 'owner_confirmed', 1, (v_t -> 'landlord' ->> 'membershipId')::uuid,
        private.demo_v2_at(v_r, v_spec.created_ago - 2, '09:30'),
        (v_t -> 'landlord' ->> 'userId')::uuid);
      PERFORM private.demo_v2_audit(
        v_s, (v_t -> 'landlord' ->> 'userId')::uuid, 'resident', 'tenancy.renewal.confirm',
        'tenancy_renewal', v_ren::text, private.demo_v2_at(v_r, v_spec.created_ago - 2, '09:30'),
        pg_catalog.jsonb_build_object('version', 1, 'confirmation', 'owner_confirmed')
      );
      UPDATE public.tenancy_moves
      SET agreement_expires_on = (v_end + 1 + interval '11 months' - interval '1 day')::date,
        agreement_starts_on = v_end + 1, agreement_type = 'leave_and_licence',
        version = version + 1, updated_at = private.demo_v2_at(v_r, v_spec.decided_ago, '12:30'),
        updated_by = v_adm
      WHERE id = v_move;
    END IF;
    IF v_spec.decided_ago IS NOT NULL THEN
      INSERT INTO public.tenancy_renewal_events (
        society_id, renewal_id, action, version, reason, created_at, created_by
      ) VALUES (v_s, v_ren, v_spec.status, 2, v_spec.reason,
        private.demo_v2_at(v_r, v_spec.decided_ago, '12:30'), v_adm);
      PERFORM private.demo_v2_audit(
        v_s, v_adm, 'admin', 'tenancy.renewal.' || v_spec.status, 'tenancy_renewal', v_ren::text,
        private.demo_v2_at(v_r, v_spec.decided_ago, '12:30'),
        pg_catalog.jsonb_build_object('version', 2), NULL, v_spec.reason
      );
    END IF;
  END LOOP;

  ---------------------------------------------------------------------------
  -- Application rules and applications in every state.
  ---------------------------------------------------------------------------
  FOR v_rule IN SELECT * FROM (VALUES
    ('address', 1, false, ARRAY['owner', 'tenant']::text[],
      ARRAY['Photo ID of the applicant']::text[], 90, 700),
    ('address', 2, true, ARRAY['owner', 'tenant', 'resident']::text[],
      ARRAY['Photo ID of the applicant', 'Latest maintenance receipt']::text[], 180, 420),
    ('bank_address', 1, true, ARRAY['owner', 'tenant']::text[],
      ARRAY['Bank request letter', 'Latest maintenance receipt']::text[], 90, 690),
    ('renovation', 1, true, ARRAY['owner', 'tenant']::text[],
      ARRAY['Contractor scope of work', 'Contractor contact details',
        'Owner consent letter (tenants only)']::text[], 120, 680),
    ('sale', 1, true, ARRAY['owner']::text[],
      ARRAY['Draft sale agreement', 'Share certificate copy', 'Latest maintenance receipt']::text[],
      60, 675),
    ('parking', 1, true, ARRAY['owner', 'tenant']::text[],
      ARRAY['Vehicle registration certificate copy']::text[], 365, 670),
    ('other', 1, true, ARRAY['owner', 'tenant', 'resident']::text[], ARRAY[]::text[], 30, 660)
  ) AS spec(purpose, rule_version, active, eligible, checklist, expires_in, ago)
  LOOP
    v_at := GREATEST(private.demo_v2_at(v_r, v_rule.ago, '11:00'),
      (v_onb + 25 + time '11:00') AT TIME ZONE 'Asia/Kolkata' + v_rule.rule_version * interval '1 day');
    INSERT INTO public.tenancy_application_rules (
      society_id, purpose, eligible_applicants, evidence_checklist, expires_in_days, active,
      rule_version, client_request_id, created_at, created_by, updated_at, updated_by
    ) VALUES (
      v_s, v_rule.purpose, v_rule.eligible, v_rule.checklist, v_rule.expires_in, v_rule.active,
      v_rule.rule_version, gen_random_uuid(), v_at, v_adm, v_at, v_adm
    ) RETURNING id INTO v_rule_id;
    PERFORM private.demo_v2_audit(
      v_s, v_adm, 'admin', 'tenancy.application.rule.save', 'tenancy_application_rule',
      v_rule_id::text, v_at,
      pg_catalog.jsonb_build_object('purpose', v_rule.purpose, 'version', v_rule.rule_version)
    );
    IF v_rule.active THEN
      v_rules := v_rules || pg_catalog.jsonb_build_object(v_rule.purpose, pg_catalog.jsonb_build_object(
        'rule_id', v_rule_id, 'rule_version', v_rule.rule_version,
        'eligible_applicants', pg_catalog.to_jsonb(v_rule.eligible),
        'evidence_checklist', pg_catalog.to_jsonb(v_rule.checklist),
        'expires_in_days', v_rule.expires_in
      ));
    END IF;
  END LOOP;

  FOR v_spec IN SELECT * FROM (VALUES
    ('a1', 'resident-owner', 'address', 'submitted', 2,
      ARRAY['submitted']::text[], NULL::text, NULL::text),
    ('a2', 'own:0', 'bank_address', 'needs_information', 9,
      ARRAY['submitted', 'needs_information'],
      'Please attach the bank''s request letter; the upload was a blank page.', NULL),
    ('a3', 'own:1', 'parking', 'refused', 40, ARRAY['submitted', 'refused'],
      'Parking letters are issued only after a slot is allotted; you are on the waiting list.', NULL),
    ('a4', 'own:2', 'other', 'review_requested', 30,
      ARRAY['submitted', 'refused', 'review_requested'],
      'Membership letters for passport verification need the share certificate number.',
      'Letter confirming I am a member, needed for passport police verification.'),
    ('a5', 'own:3', 'address', 'reopened', 50,
      ARRAY['submitted', 'refused', 'review_requested', 'review_reopened'],
      'Name on the ID did not match the society records.', NULL),
    ('a6', 'offsite:A-603', 'renovation', 'approved', 32, ARRAY['submitted', 'approved'], NULL, NULL),
    ('a7', 'rem:4', 'address', 'issued', 20, ARRAY['submitted', 'approved', 'issued'], NULL, NULL),
    ('a8', 'own:4', 'sale', 'withdrawn', 70, ARRAY['submitted', 'withdrawn'],
      'Sale plans postponed for now.', NULL),
    ('a9', 'own:5', 'bank_address', 'closed', 210, ARRAY['submitted', 'approved', 'issued', 'closed'],
      'Letter validity ended; nothing further pending.', NULL),
    ('a10', 'own:6', 'address', 'closed', 100,
      ARRAY['submitted', 'approved', 'issued', 'revoked', 'closed'],
      'Letter showed the wrong flat number and was revoked; a fresh request is needed.', NULL),
    ('r2', 'own:7', 'renovation', 'approved', 130, ARRAY['submitted', 'approved'], NULL, NULL),
    ('r3', 'own:8', 'renovation', 'approved', 16, ARRAY['submitted', 'approved'], NULL, NULL),
    ('r4', 'own:9', 'renovation', 'approved', 26, ARRAY['submitted', 'approved'], NULL, NULL)
  ) AS spec(app_key, who, purpose, status, ago, steps, reason, explanation)
  LOOP
    IF v_spec.who = 'resident-owner' THEN
      v_unit := private.demo_v2_residents_unit(p_ctx, p_ctx -> 'residentOwner' ->> 'unitNumber');
      v_app_person := v_unit -> 'primary';
    ELSIF v_spec.who LIKE 'own:%' THEN
      v_unit := v_own[split_part(v_spec.who, ':', 2)::int + 1];
      v_app_person := v_unit -> 'primary';
    ELSIF v_spec.who LIKE 'rem:%' THEN
      v_unit := v_rem[split_part(v_spec.who, ':', 2)::int];
      v_app_person := v_unit -> 'primary';
    ELSE
      v_app_person := p_people -> ('owner:' || split_part(v_spec.who, ':', 2));
      v_unit := private.demo_v2_residents_unit(p_ctx, split_part(v_spec.who, ':', 2));
    END IF;
    CONTINUE WHEN v_unit IS NULL OR v_app_person IS NULL;
    v_ver := cardinality(v_spec.steps);
    v_app := gen_random_uuid();
    v_at := private.demo_v2_at(v_r, v_spec.ago, '19:30');
    INSERT INTO public.tenancy_applications (
      id, society_id, unit_id, occupancy_id, applicant_membership_id, rule_id, purpose,
      policy_snapshot, explanation, status, reason, submission_version, version,
      client_request_id, created_at, created_by, updated_at, updated_by
    ) VALUES (
      v_app, v_s, (v_unit ->> 'id')::uuid, (v_app_person ->> 'occupantId')::uuid,
      (v_app_person ->> 'membershipId')::uuid, (v_rules -> v_spec.purpose ->> 'rule_id')::uuid,
      v_spec.purpose, v_rules -> v_spec.purpose, v_spec.explanation, v_spec.status,
      CASE WHEN v_spec.status IN ('needs_information', 'refused', 'withdrawn', 'closed',
        'review_requested', 'reopened') THEN v_spec.reason END,
      1, v_ver, gen_random_uuid(), v_at, (v_app_person ->> 'userId')::uuid,
      v_at + (v_ver - 1) * interval '2 days 3 hours',
      CASE WHEN v_spec.status IN ('submitted', 'withdrawn', 'review_requested')
        THEN (v_app_person ->> 'userId')::uuid ELSE v_adm END
    );
    FOR v_i IN 1 .. v_ver LOOP
      v_at := private.demo_v2_at(v_r, v_spec.ago, '19:30') + (v_i - 1) * interval '2 days 3 hours';
      INSERT INTO public.tenancy_application_events (
        society_id, application_id, action, version, reason, created_at, created_by
      ) VALUES (
        v_s, v_app, v_spec.steps[v_i], v_i,
        CASE WHEN v_spec.steps[v_i] IN ('needs_information', 'refused', 'withdrawn', 'revoked',
          'closed') THEN v_spec.reason
          WHEN v_spec.steps[v_i] = 'review_requested'
            THEN 'The name difference is only my maiden name; marriage certificate attached.'
        END,
        v_at,
        CASE WHEN v_spec.steps[v_i] IN ('submitted', 'withdrawn', 'review_requested')
          THEN (v_app_person ->> 'userId')::uuid ELSE v_adm END
      );
      IF v_spec.steps[v_i] = 'submitted' THEN
        PERFORM private.demo_v2_audit(
          v_s, (v_app_person ->> 'userId')::uuid, 'resident', 'tenancy.application.submit',
          'tenancy_application', v_app::text, v_at,
          pg_catalog.jsonb_build_object('purpose', v_spec.purpose, 'version', v_i)
        );
      ELSIF v_spec.steps[v_i] IN ('needs_information', 'refused', 'approved', 'review_reopened') THEN
        PERFORM private.demo_v2_audit(
          v_s, v_adm, 'admin', 'tenancy.application.decide', 'tenancy_application', v_app::text,
          v_at, pg_catalog.jsonb_build_object('decision', v_spec.steps[v_i], 'version', v_i)
        );
      ELSIF v_spec.steps[v_i] = 'issued' THEN
        v_cert := private.demo_v2_residents_certificate(
          v_s, 'application', NULL, NULL, v_app, NULL, (v_unit ->> 'id')::uuid,
          v_unit ->> 'number',
          pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object(
            'role', CASE WHEN v_unit ->> 'occupancy' = 'tenant' THEN 'tenant' ELSE 'owner' END,
            'name', v_app_person ->> 'name', 'membership_id', v_app_person ->> 'membershipId')),
          CASE v_spec.purpose WHEN 'address' THEN 'Address proof letter for the resident'
            ELSE 'Letter for the bank confirming membership and address' END,
          v_sec ->> 'name', coalesce(v_sec ->> 'title', 'Secretary'), v_adm, v_at,
          ((v_at AT TIME ZONE 'Asia/Kolkata')::date
            + (v_rules -> v_spec.purpose ->> 'expires_in_days')::int)
        );
      ELSIF v_spec.steps[v_i] = 'revoked' THEN
        UPDATE public.tenancy_certificates
        SET revoked_at = v_at, revoked_by = v_adm, revoke_reason = v_spec.reason
        WHERE id = v_cert;
      END IF;
    END LOOP;
    v_rules := v_rules || pg_catalog.jsonb_build_object('app:' || v_spec.app_key,
      pg_catalog.jsonb_build_object('id', v_app, 'unit', v_unit, 'person', v_app_person));
  END LOOP;

  ---------------------------------------------------------------------------
  -- Renovation work permits.
  ---------------------------------------------------------------------------
  FOR v_spec IN SELECT * FROM (VALUES
    ('a6', 'approved', 26, 24, -25, 'p1'),
    ('r2', 'expired', 128, 126, 112, 'p2a'),
    ('r2', 'closed', 104, 102, 82, 'p2'),
    ('r3', 'suspended', 13, 11, -20, 'p3'),
    ('r4', 'refused', 24, 20, -10, 'p4a'),
    ('r4', 'proposed', 1, NULL::integer, -36, 'p4')
  ) AS spec(app_key, status, created_ago, decided_ago, ends_ago, permit_key)
  LOOP
    CONTINUE WHEN v_rules -> ('app:' || v_spec.app_key) IS NULL;
    v_app := (v_rules -> ('app:' || v_spec.app_key) ->> 'id')::uuid;
    v_unit := v_rules -> ('app:' || v_spec.app_key) -> 'unit';
    v_app_person := v_rules -> ('app:' || v_spec.app_key) -> 'person';
    v_ver := CASE v_spec.status WHEN 'proposed' THEN 1 WHEN 'refused' THEN 2
      WHEN 'approved' THEN 3 ELSE 3 END;
    v_permit := gen_random_uuid();
    INSERT INTO public.tenancy_work_permits (
      id, society_id, application_id, unit_id, occupancy_id, applicant_membership_id, scope,
      starts_on, ends_on, allowed_start_time, allowed_end_time, allowed_weekdays, excluded_dates,
      debris_terms, restrictions, payer_shares, work_evidence_reference,
      tenant_schedule_confirmed, before_inspection_passed, work_closed, status, reason, version,
      client_request_id, created_at, created_by, updated_at, updated_by
    ) VALUES (
      v_permit, v_s, v_app, (v_unit ->> 'id')::uuid, (v_app_person ->> 'occupantId')::uuid,
      (v_app_person ->> 'membershipId')::uuid,
      CASE v_spec.permit_key
        WHEN 'p1' THEN 'Modular kitchen replacement, false ceiling in the living room and repainting of all rooms before renting the flat.'
        WHEN 'p3' THEN 'Bathroom re-tiling in both bathrooms with new concealed plumbing.'
        WHEN 'p4' THEN 'Balcony grill extension and wardrobe work in the master bedroom.'
        WHEN 'p4a' THEN 'Removing the wall between kitchen and utility area to open up the kitchen.'
        ELSE 'Wooden flooring in two bedrooms and electrical rewiring of the hall.' END,
      v_r - v_spec.created_ago + 4, v_r - v_spec.ends_ago, time '09:30', time '18:00',
      ARRAY[1, 2, 3, 4, 5, 6]::smallint[],
      CASE WHEN v_spec.permit_key = 'p1' THEN ARRAY[v_r + 5]::date[] ELSE ARRAY[]::date[] END,
      'Debris bagged daily and taken down by the service lift before 10:00. Nothing left in corridors or the staircase.',
      'No drilling or hammering between 13:30 and 15:00 or on Sundays.',
      pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object(
        'membership_id', v_app_person ->> 'membershipId', 'amount_paise', 2500000)),
      'Contractor quote from Shree Sai Interiors shared with the estate office',
      false, v_spec.status IN ('approved', 'closed', 'suspended'), v_spec.status = 'closed',
      v_spec.status,
      CASE v_spec.status
        WHEN 'refused' THEN 'Wall removal needs a structural engineer''s letter before we can allow it.'
        WHEN 'suspended' THEN 'Paused after a column was chipped; resume once the structural engineer signs off.'
        WHEN 'expired' THEN 'Work did not start within the permitted window.' END,
      v_ver, gen_random_uuid(), private.demo_v2_at(v_r, v_spec.created_ago, '18:40'),
      (v_app_person ->> 'userId')::uuid,
      private.demo_v2_at(v_r, coalesce(v_spec.decided_ago, v_spec.created_ago), '12:00'),
      CASE WHEN v_spec.decided_ago IS NULL THEN (v_app_person ->> 'userId')::uuid ELSE v_adm END
    );
    INSERT INTO public.tenancy_permit_events (
      society_id, permit_id, action, version, reason, created_at, created_by
    ) VALUES (v_s, v_permit, 'proposed', 1, NULL,
      private.demo_v2_at(v_r, v_spec.created_ago, '18:40'), (v_app_person ->> 'userId')::uuid);
    INSERT INTO public.tenancy_permit_decisions (
      society_id, permit_id, membership_id, kind, version, accepted, amount_paise, created_at, created_by
    ) VALUES (v_s, v_permit, (v_app_person ->> 'membershipId')::uuid, 'payer', 1, true, 2500000,
      private.demo_v2_at(v_r, v_spec.created_ago, '18:45'), (v_app_person ->> 'userId')::uuid);
    CONTINUE WHEN v_spec.decided_ago IS NULL;
    INSERT INTO public.tenancy_permit_events (
      society_id, permit_id, action, version, reason, created_at, created_by
    ) VALUES (v_s, v_permit, CASE WHEN v_spec.status = 'refused' THEN 'refused' ELSE 'approved' END,
      2, CASE WHEN v_spec.status = 'refused'
        THEN 'Wall removal needs a structural engineer''s letter before we can allow it.' END,
      private.demo_v2_at(v_r, v_spec.decided_ago, '12:00'), v_adm);
    CONTINUE WHEN v_spec.status = 'refused';
    INSERT INTO public.tenancy_permit_workers (
      society_id, permit_id, name, trade, active, approved_at, removed_at, created_at, created_by
    )
    SELECT v_s, v_permit, w.name, w.trade, w.removed_ago IS NULL,
      private.demo_v2_at(v_r, v_spec.decided_ago, '12:00'),
      CASE WHEN w.removed_ago IS NOT NULL THEN private.demo_v2_at(v_r, w.removed_ago, '10:00') END,
      private.demo_v2_at(v_r, v_spec.created_ago, '18:40'), (v_app_person ->> 'userId')::uuid
    FROM (VALUES ('Manjunath K', 'Carpenter', NULL::integer), ('Ravi Kumar', 'Electrician', NULL),
      ('Salim Pasha', 'Plumber', NULL),
      ('Govind Raju', 'Painter', CASE WHEN v_spec.permit_key = 'p1' THEN 6 END)) AS w(name, trade, removed_ago);
    INSERT INTO public.tenancy_permit_deposit_events (
      society_id, permit_id, kind, amount_paise, effective_on, external_reference,
      client_request_id, created_at, created_by
    ) VALUES (v_s, v_permit, 'receipt', 2500000, v_r - v_spec.decided_ago,
      'UPI ref ending ' || (4417 + v_spec.created_ago)::text, gen_random_uuid(),
      private.demo_v2_at(v_r, v_spec.decided_ago, '12:20'), v_adm);
    IF v_spec.status IN ('approved', 'closed', 'suspended') THEN
      INSERT INTO public.tenancy_permit_inspections (
        society_id, permit_id, assigned_membership_id, phase, result, notes, evidence_path,
        client_request_id, created_at, created_by
      ) VALUES (v_s, v_permit, v_adm_m, 'before', 'passed',
        'Existing tiles, walls and the common corridor photographed before work started.',
        v_s::text || '/permits/' || v_permit::text || '/' || gen_random_uuid()::text || '.jpg',
        gen_random_uuid(), private.demo_v2_at(v_r, v_spec.decided_ago - 2, '10:15'), v_adm);
      PERFORM private.demo_v2_audit(
        v_s, v_adm, 'admin', 'tenancy.permit.inspection.record', 'tenancy_work_permit',
        v_permit::text, private.demo_v2_at(v_r, v_spec.decided_ago - 2, '10:15'),
        pg_catalog.jsonb_build_object('phase', 'before', 'result', 'passed')
      );
    END IF;
    IF v_spec.status = 'approved' THEN
      INSERT INTO public.tenancy_permit_events (
        society_id, permit_id, action, version, reason, created_at, created_by
      ) VALUES (v_s, v_permit, 'roster_changed', 3, 'Painter replaced by the contractor; old pass removed.',
        private.demo_v2_at(v_r, 6, '10:00'), v_adm);
      INSERT INTO public.tenancy_permit_disputes (
        society_id, permit_id, summary, status, outcome, version, resolved_at, resolved_by,
        client_request_id, created_at, created_by
      ) VALUES
        (v_s, v_permit, 'Cement bags left in the lift lobby overnight.', 'resolved',
          'Contractor cleared the lobby the next morning and was reminded of the debris terms. No deduction.',
          2, private.demo_v2_at(v_r, 14, '11:00'), v_adm, gen_random_uuid(),
          private.demo_v2_at(v_r, 15, '21:10'), v_adm),
        (v_s, v_permit, 'Neighbours report drilling after 18:00 on two evenings this week.', 'open',
          NULL, 1, NULL, NULL, gen_random_uuid(), private.demo_v2_at(v_r, 2, '19:30'), v_adm);
    ELSIF v_spec.status = 'closed' THEN
      INSERT INTO public.tenancy_permit_inspections (
        society_id, permit_id, assigned_membership_id, phase, result, notes, evidence_path,
        client_request_id, created_at, created_by
      ) VALUES (v_s, v_permit, v_adm_m, 'after', 'passed',
        'Common areas restored; no damage to the corridor or lift.',
        v_s::text || '/permits/' || v_permit::text || '/' || gen_random_uuid()::text || '.jpg',
        gen_random_uuid(), private.demo_v2_at(v_r, v_spec.ends_ago - 2, '11:30'), v_adm);
      PERFORM private.demo_v2_audit(
        v_s, v_adm, 'admin', 'tenancy.permit.inspection.record', 'tenancy_work_permit',
        v_permit::text, private.demo_v2_at(v_r, v_spec.ends_ago - 2, '11:30'),
        pg_catalog.jsonb_build_object('phase', 'after', 'result', 'passed')
      );
      INSERT INTO public.tenancy_permit_deposit_events (
        society_id, permit_id, kind, amount_paise, effective_on, external_reference,
        client_request_id, created_at, created_by
      ) VALUES (v_s, v_permit, 'refund', 2500000, v_r - v_spec.ends_ago + 4,
        'NEFT refund ref ending 2290', gen_random_uuid(),
        private.demo_v2_at(v_r, v_spec.ends_ago - 4, '15:00'), v_adm);
      INSERT INTO public.tenancy_permit_events (
        society_id, permit_id, action, version, reason, created_at, created_by
      ) VALUES (v_s, v_permit, 'closed', 3, 'Work completed and after-inspection passed.',
        private.demo_v2_at(v_r, v_spec.ends_ago - 3, '12:00'), v_adm);
    ELSIF v_spec.status = 'suspended' THEN
      INSERT INTO public.tenancy_permit_inspections (
        society_id, permit_id, assigned_membership_id, phase, result, notes, evidence_path,
        client_request_id, created_at, created_by
      ) VALUES (v_s, v_permit, v_adm_m, 'recheck', 'issue',
        'Corner of the bathroom column chipped while removing old tiles.',
        v_s::text || '/permits/' || v_permit::text || '/' || gen_random_uuid()::text || '.jpg',
        gen_random_uuid(), private.demo_v2_at(v_r, 3, '16:40'), v_adm);
      PERFORM private.demo_v2_audit(
        v_s, v_adm, 'admin', 'tenancy.permit.inspection.record', 'tenancy_work_permit',
        v_permit::text, private.demo_v2_at(v_r, 3, '16:40'),
        pg_catalog.jsonb_build_object('phase', 'recheck', 'result', 'issue')
      );
      INSERT INTO public.tenancy_permit_events (
        society_id, permit_id, action, version, reason, created_at, created_by
      ) VALUES (v_s, v_permit, 'suspended', 3,
        'Paused after a column was chipped; resume once the structural engineer signs off.',
        private.demo_v2_at(v_r, 3, '17:00'), v_adm);
    ELSIF v_spec.status = 'expired' THEN
      INSERT INTO public.tenancy_permit_deposit_events (
        society_id, permit_id, kind, amount_paise, effective_on, external_reference,
        client_request_id, created_at, created_by
      ) VALUES (v_s, v_permit, 'refund', 2500000, v_r - v_spec.ends_ago + 2,
        'NEFT refund ref ending 1184', gen_random_uuid(),
        private.demo_v2_at(v_r, v_spec.ends_ago - 2, '15:00'), v_adm);
      INSERT INTO public.tenancy_permit_events (
        society_id, permit_id, action, version, reason, created_at, created_by
      ) VALUES (v_s, v_permit, 'expired', 3, 'Work did not start within the permitted window.',
        private.demo_v2_at(v_r, v_spec.ends_ago - 1, '00:30'), v_adm);
    END IF;
  END LOOP;

  ---------------------------------------------------------------------------
  -- Flat sale (transfer) cases in every stage.
  ---------------------------------------------------------------------------
  FOR v_spec IN SELECT * FROM (VALUES
    (10, 'received', 3, 'Rohan Malhotra', 20, NULL::text, NULL::text),
    (11, 'documents_checked', 22, 'Deepika Nair', 21, 'deferred', NULL),
    (12, 'committee_decision', 40, 'Aditya Kulkarni', 22, 'approved_with_conditions', NULL),
    (13, 'dues_settled', 65, 'Meera Pillai', 23, 'approved', NULL),
    (14, 'rejected', 200, 'Sanjay Gowda', 24, 'rejected',
      'Sale deed copy did not match the registered owner name; committee asked for a corrected deed.'),
    (15, 'withdrawn', 120, 'Neha Joshi', 25, NULL,
      'Seller decided not to sell; the sale agreement was cancelled.'),
    (-1, 'completed', 190, 'Raghavendra Rao', 26, 'approved', NULL)
  ) AS spec(own_idx, stage, received_ago, other_name, phone_n, decision, closing_reason)
  LOOP
    IF v_spec.own_idx >= 0 THEN
      v_unit := v_own[v_spec.own_idx + 1];
      v_owner := v_unit -> 'primary';
    ELSE
      v_unit := private.demo_v2_residents_unit(p_ctx, 'B-1002');
      v_owner := p_people -> 'owner:B-1002';
    END IF;
    CONTINUE WHEN v_unit IS NULL OR v_owner IS NULL;
    v_case := gen_random_uuid();
    INSERT INTO public.tenancy_transfer_cases (
      id, society_id, unit_id, stage, received_on, documents_checked_on, committee_decision_on,
      dues_settled_on, completed_on, rejected_on, withdrawn_on, closing_reason, version,
      client_request_id, created_at, created_by, updated_at, updated_by
    ) VALUES (
      v_case, v_s, (v_unit ->> 'id')::uuid,
      CASE WHEN v_spec.stage = 'completed' THEN 'dues_settled' ELSE v_spec.stage END,
      v_r - v_spec.received_ago,
      CASE WHEN v_spec.stage IN ('documents_checked', 'committee_decision', 'dues_settled',
        'completed', 'rejected') THEN v_r - v_spec.received_ago + 6 END,
      CASE WHEN v_spec.stage IN ('committee_decision', 'dues_settled', 'completed', 'rejected')
        THEN v_r - v_spec.received_ago + 20 END,
      CASE WHEN v_spec.stage IN ('dues_settled', 'completed') THEN v_r - v_spec.received_ago + 30 END,
      NULL,
      CASE WHEN v_spec.stage = 'rejected' THEN v_r - v_spec.received_ago + 21 END,
      CASE WHEN v_spec.stage = 'withdrawn' THEN v_r - v_spec.received_ago + 18 END,
      v_spec.closing_reason,
      CASE v_spec.stage WHEN 'received' THEN 1 WHEN 'documents_checked' THEN 2
        WHEN 'committee_decision' THEN 3 WHEN 'dues_settled' THEN 4 WHEN 'completed' THEN 4
        ELSE 3 END,
      gen_random_uuid(), private.demo_v2_at(v_r, v_spec.received_ago, '11:00'), v_adm,
      private.demo_v2_at(v_r, v_spec.received_ago, '11:00'), v_adm
    );
    INSERT INTO public.tenancy_transfer_parties (
      society_id, case_id, role, membership_id, name, phone, email, created_at, created_by
    ) VALUES (
      v_s, v_case, CASE WHEN v_spec.stage = 'completed' THEN 'buyer' ELSE 'seller' END,
      (v_owner ->> 'membershipId')::uuid, v_owner ->> 'name', NULL, NULL,
      private.demo_v2_at(v_r, v_spec.received_ago, '11:00'), v_adm
    ) RETURNING id INTO v_seller;
    INSERT INTO public.tenancy_transfer_parties (
      society_id, case_id, role, membership_id, name, phone, email, created_at, created_by
    ) VALUES (
      v_s, v_case, CASE WHEN v_spec.stage = 'completed' THEN 'seller' ELSE 'buyer' END, NULL,
      v_spec.other_name, private.demo_v2_phone(v_base + 3000 + v_spec.phone_n),
      lower(replace(v_spec.other_name, ' ', '.')) || '@demo.homeish.invalid',
      private.demo_v2_at(v_r, v_spec.received_ago, '11:00'), v_adm
    ) RETURNING id INTO v_buyer;
    PERFORM private.demo_v2_audit(
      v_s, v_adm, 'admin', 'tenancy.transfer.create', 'tenancy_transfer_case', v_case::text,
      private.demo_v2_at(v_r, v_spec.received_ago, '11:00'),
      pg_catalog.jsonb_build_object('stage', 'received', 'unit_id', v_unit ->> 'id')
    );
    v_i := 0;
    FOR v_rule IN SELECT * FROM (VALUES
      ('documents_checked', 'received', 6), ('committee_decision', 'documents_checked', 20),
      ('dues_settled', 'committee_decision', 30), ('rejected', 'committee_decision', 21),
      ('withdrawn', 'received', 18)
    ) AS step(to_stage, from_stage, offset_days)
    LOOP
      CONTINUE WHEN NOT (
        v_rule.to_stage = 'documents_checked' AND v_spec.stage IN ('documents_checked',
          'committee_decision', 'dues_settled', 'completed', 'rejected')
        OR v_rule.to_stage = 'committee_decision' AND v_spec.stage IN ('committee_decision',
          'dues_settled', 'completed', 'rejected')
        OR v_rule.to_stage = 'dues_settled' AND v_spec.stage IN ('dues_settled', 'completed')
        OR v_rule.to_stage = v_spec.stage AND v_spec.stage IN ('rejected', 'withdrawn')
      );
      CONTINUE WHEN v_rule.to_stage = 'committee_decision' AND v_spec.stage = 'rejected';
      v_at := private.demo_v2_at(v_r, v_spec.received_ago - v_rule.offset_days, '17:30');
      INSERT INTO public.tenancy_transfer_revisions (
        society_id, entity_type, entity_id, action, previous_values, changed_fields, reason,
        request_id, created_at, created_by
      ) VALUES (
        v_s, 'transfer_case', v_case, 'stage_changed',
        pg_catalog.jsonb_build_object('stage', v_rule.from_stage), ARRAY['stage']::text[],
        CASE WHEN v_rule.to_stage IN ('rejected', 'withdrawn') THEN v_spec.closing_reason END,
        'demo-seed', v_at, v_adm
      );
      PERFORM private.demo_v2_audit(
        v_s, v_adm, 'admin', 'tenancy.transfer.stage', 'tenancy_transfer_case', v_case::text,
        v_at, pg_catalog.jsonb_build_object('stage', v_rule.to_stage)
      );
    END LOOP;
    IF v_spec.decision IS NOT NULL THEN
      v_at := private.demo_v2_at(v_r, v_spec.received_ago - CASE WHEN v_spec.decision = 'deferred'
        THEN 8 ELSE 20 END, '19:00');
      INSERT INTO public.tenancy_transfer_decisions (
        society_id, case_id, decision, resolution_reference, resolution_date, conditions, version,
        created_at, created_by, updated_at, updated_by, client_request_id
      ) VALUES (
        v_s, v_case, v_spec.decision,
        'MC resolution ' || to_char((v_at AT TIME ZONE 'Asia/Kolkata')::date, 'DD Mon YYYY'),
        (v_at AT TIME ZONE 'Asia/Kolkata')::date,
        CASE v_spec.decision
          WHEN 'approved_with_conditions' THEN pg_catalog.jsonb_build_array(
            pg_catalog.jsonb_build_object('text', 'Seller to clear maintenance up to the month of transfer',
              'responsible', 'Seller', 'done', false, 'follow_up_on', to_char(v_r + 7, 'YYYY-MM-DD')),
            pg_catalog.jsonb_build_object('text', 'Buyer to submit the share transfer form with the stamp duty receipt',
              'responsible', 'Buyer', 'done', false),
            pg_catalog.jsonb_build_object('text', 'Parking sticker to be reissued in the buyer''s name',
              'responsible', 'Estate office', 'done', true))
          WHEN 'deferred' THEN pg_catalog.jsonb_build_array(
            pg_catalog.jsonb_build_object('text', 'Bring the original sale agreement to the next committee meeting',
              'responsible', 'Seller', 'done', false, 'follow_up_on', to_char(v_r + 10, 'YYYY-MM-DD')))
          ELSE pg_catalog.jsonb_build_array() END,
        1, v_at, v_adm, v_at, v_adm, gen_random_uuid()
      );
      PERFORM private.demo_v2_audit(
        v_s, v_adm, 'admin', 'tenancy.transfer.decision', 'tenancy_transfer_case', v_case::text,
        v_at, pg_catalog.jsonb_build_object('decision', v_spec.decision)
      );
    END IF;
    IF v_spec.stage IN ('committee_decision', 'dues_settled', 'completed') THEN
      INSERT INTO public.tenancy_clearance_handovers (
        society_id, case_id, unit_id, basis, evidence_mode, dues_snapshot,
        responsible_transfer_party_id, responsible_role, admin_note, status, version,
        approved_at, approved_by, approval_reference, client_request_id,
        created_at, created_by, updated_at, updated_by
      ) VALUES (
        v_s, v_case, (v_unit ->> 'id')::uuid, 'total', 'signed_upload',
        pg_catalog.jsonb_build_object('status',
          CASE WHEN v_spec.stage = 'committee_decision' THEN 'pending' ELSE 'cleared' END,
          'bills', pg_catalog.jsonb_build_array(),
          'total_paise', CASE WHEN v_spec.stage = 'committee_decision' THEN 812000 ELSE 0 END,
          'checked_at', private.demo_v2_at(v_r, v_spec.received_ago - 22, '10:00')),
        CASE WHEN v_spec.stage = 'completed' THEN v_buyer ELSE v_seller END, 'seller',
        CASE WHEN v_spec.stage = 'committee_decision'
          THEN 'Two months of maintenance still open; seller has promised to pay before the agreement.'
          ELSE 'All dues cleared before the sale deed was registered.' END,
        CASE WHEN v_spec.stage = 'committee_decision' THEN 'draft' ELSE 'approved' END,
        CASE WHEN v_spec.stage = 'committee_decision' THEN 1 ELSE 2 END,
        CASE WHEN v_spec.stage <> 'committee_decision'
          THEN private.demo_v2_at(v_r, v_spec.received_ago - 29, '15:00') END,
        CASE WHEN v_spec.stage <> 'committee_decision' THEN v_adm END,
        CASE WHEN v_spec.stage <> 'committee_decision'
          THEN 'Signed dues statement received from the seller' END,
        gen_random_uuid(), private.demo_v2_at(v_r, v_spec.received_ago - 22, '10:00'), v_adm,
        private.demo_v2_at(v_r, v_spec.received_ago - 22, '10:00'), v_adm
      ) RETURNING id INTO v_ch;
      PERFORM private.demo_v2_audit(
        v_s, v_adm, 'admin', 'tenancy.handover.draft', 'tenancy_clearance_handover', v_ch::text,
        private.demo_v2_at(v_r, v_spec.received_ago - 22, '10:00'),
        pg_catalog.jsonb_build_object('basis', 'total', 'evidence_mode', 'signed_upload')
      );
      IF v_spec.stage <> 'committee_decision' THEN
        PERFORM private.demo_v2_audit(
          v_s, v_adm, 'admin', 'tenancy.handover.approve', 'tenancy_clearance_handover',
          v_ch::text, private.demo_v2_at(v_r, v_spec.received_ago - 29, '15:00'),
          pg_catalog.jsonb_build_object('approval_reference',
            'Signed dues statement received from the seller')
        );
      END IF;
    END IF;
    IF v_spec.stage = 'completed' THEN
      PERFORM private.demo_v2_residents_certificate(
        v_s, 'clearance', NULL, v_case, NULL, NULL, (v_unit ->> 'id')::uuid, v_unit ->> 'number',
        pg_catalog.jsonb_build_array(
          pg_catalog.jsonb_build_object('role', 'seller', 'name', v_spec.other_name,
            'membership_id', NULL),
          pg_catalog.jsonb_build_object('role', 'buyer', 'name', v_owner ->> 'name',
            'membership_id', v_owner ->> 'membershipId')
        ),
        'No-objection for transfer of the flat; all society dues are cleared.',
        v_sec ->> 'name', coalesce(v_sec ->> 'title', 'Secretary'), v_adm,
        private.demo_v2_at(v_r, v_spec.received_ago - 31, '11:30')
      );
      PERFORM private.demo_v2_act_as(v_adm);
      PERFORM private.demo_v2_residents_handover(
        v_s, (v_unit ->> 'id')::uuid, 'owner_transfer', NULL, v_case, v_r - 152, v_adm,
        private.demo_v2_at(v_r, 153, '11:00'),
        pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object(
          'membershipId', v_owner ->> 'membershipId', 'userId', v_owner ->> 'userId',
          'name', v_owner ->> 'name', 'role', 'buyer')),
        '{"keys":{"response":"yes"},"access_cards":{"response":"yes"},
          "parking_sticker":{"response":"not_applicable","note":"No slot allotted to this flat"},
          "meters":{"response":"yes"},"fittings":{"response":"yes"}}'::jsonb,
        'Keys handed over by the seller''s family in the presence of the estate manager.',
        private.demo_v2_at(v_r, 152, '17:00')
      );
      UPDATE public.tenancy_transfer_cases
      SET stage = 'completed', completed_on = v_r - 150, version = 5,
        updated_at = private.demo_v2_at(v_r, 150, '12:00'), updated_by = v_adm
      WHERE id = v_case;
      PERFORM private.demo_v2_act_as_service();
      INSERT INTO public.tenancy_transfer_revisions (
        society_id, entity_type, entity_id, action, previous_values, changed_fields,
        request_id, created_at, created_by
      ) VALUES (
        v_s, 'transfer_case', v_case, 'stage_changed',
        pg_catalog.jsonb_build_object('stage', 'dues_settled'), ARRAY['stage']::text[],
        'demo-seed', private.demo_v2_at(v_r, 150, '12:00'), v_adm
      );
      PERFORM private.demo_v2_audit(
        v_s, v_adm, 'admin', 'tenancy.transfer.stage', 'tenancy_transfer_case', v_case::text,
        private.demo_v2_at(v_r, 150, '12:00'), pg_catalog.jsonb_build_object('stage', 'completed')
      );
    END IF;
  END LOOP;
END;
$$;
REVOKE ALL ON FUNCTION private.demo_v2_residents_tenancy(jsonb, date, jsonb)
  FROM PUBLIC, anon, authenticated, service_role;

-- Core records every society has: handover template, measurements, vacancy follow-ups,
-- owner residence decisions, a standalone handover, contact log, letters and cleanup rules.
CREATE FUNCTION private.demo_v2_residents_core(p_ctx jsonb, p_reset_day date)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
#variable_conflict use_variable
DECLARE
  v_s uuid := (p_ctx ->> 'societyId')::uuid;
  v_hi boolean := p_ctx ->> 'slug' = 'gulmohar';
  v_adm uuid := (p_ctx -> 'admin' ->> 'userId')::uuid;
  v_adm_m uuid := (p_ctx -> 'admin' ->> 'membershipId')::uuid;
  v_r date := p_reset_day;
  v_items jsonb;
  v_unit jsonb;
  v_n integer;
  v_at timestamptz;
  v_id uuid;
  v_req uuid;
  v_carpet numeric;
  v_skip_units text[];
  v_handover uuid;
  v_reading record;
  v_spec record;
  v_bill uuid;
BEGIN
  -- Units used by demo logins and committee members are left alone for access-changing rows.
  SELECT array_agg(c ->> 'unitNumber') INTO v_skip_units
  FROM pg_catalog.jsonb_array_elements(p_ctx -> 'committee') AS c;
  v_skip_units := v_skip_units || ARRAY[
    p_ctx -> 'residentOwner' ->> 'unitNumber', p_ctx -> 'tenant' ->> 'unitNumber'
  ];

  v_items := CASE WHEN v_hi THEN
    '[{"key":"keys","label":"चाबियाँ"},{"key":"access_cards","label":"प्रवेश कार्ड"},
      {"key":"parking_sticker","label":"पार्किंग स्टिकर"},{"key":"meters","label":"मीटर"},
      {"key":"fittings","label":"फिटिंग्स"}]'::jsonb
  ELSE
    private.unit_handover_default_template()
      || '[{"key":"intercom","label":"Intercom handset"},
           {"key":"gas_line","label":"Piped gas line and valve"}]'::jsonb
  END;
  v_at := private.demo_v2_at(v_r, 300, '11:00');
  INSERT INTO public.unit_handover_templates (
    society_id, items, version, created_at, created_by, updated_at, updated_by, client_request_id
  ) VALUES (v_s, v_items, 1, v_at, v_adm, v_at, v_adm, gen_random_uuid());
  PERFORM private.demo_v2_audit(
    v_s, v_adm, 'admin', 'core.handover_template.save', 'unit_handover_template', v_s::text,
    v_at, pg_catalog.jsonb_build_object('items', v_items)
  );

  -- Carpet-area measurements: verified, awaiting review, and one sent back for remeasuring.
  v_n := 0;
  FOR v_unit IN
    SELECT u FROM pg_catalog.jsonb_array_elements(p_ctx -> 'units') AS u
    WHERE u ->> 'occupancy' <> 'vacant' ORDER BY u ->> 'number' LIMIT 6
  LOOP
    v_n := v_n + 1;
    v_carpet := round((v_unit ->> 'area')::numeric * 0.78);
    v_at := private.demo_v2_at(v_r, 200 - v_n * 20, '15:30');
    v_req := gen_random_uuid();
    INSERT INTO public.unit_area_history (
      society_id, unit_id, version, source, carpet_sqft, built_up_sqft, outdoor_sqft, status,
      created_by, created_at, client_request_id
    ) VALUES (
      v_s, (v_unit ->> 'id')::uuid, 1,
      CASE WHEN v_hi THEN 'बिल्डर का बिक्री विलेख' ELSE 'Builder sale deed schedule' END,
      v_carpet, (v_unit ->> 'area')::numeric, CASE WHEN v_n % 2 = 0 THEN 48 END,
      'pending', v_adm, v_at, v_req
    );
    PERFORM private.demo_v2_audit(
      v_s, v_adm, 'admin', 'core.unit_records.measure', 'unit', v_unit ->> 'id', v_at,
      pg_catalog.jsonb_build_object('client_request_id', v_req)
    );
    CONTINUE WHEN v_n = 5;
    v_at := v_at + interval '3 days';
    v_req := gen_random_uuid();
    INSERT INTO public.unit_area_history (
      society_id, unit_id, version, source, carpet_sqft, built_up_sqft, outdoor_sqft, status,
      created_by, created_at, client_request_id
    ) SELECT v_s, unit_id, 2, source, carpet_sqft, built_up_sqft, outdoor_sqft,
      CASE WHEN v_n = 4 THEN 'remeasure' ELSE 'verified' END, v_adm, v_at, v_req
    FROM public.unit_area_history
    WHERE society_id = v_s AND unit_id = (v_unit ->> 'id')::uuid AND version = 1;
    PERFORM private.demo_v2_audit(
      v_s, v_adm, 'admin', 'core.unit_records.verify', 'unit', v_unit ->> 'id', v_at,
      pg_catalog.jsonb_build_object('client_request_id', v_req)
    );
    IF v_n = 4 THEN
      v_at := v_at + interval '9 days';
      v_req := gen_random_uuid();
      INSERT INTO public.unit_area_history (
        society_id, unit_id, version, source, carpet_sqft, built_up_sqft, outdoor_sqft, status,
        created_by, created_at, client_request_id
      ) VALUES (
        v_s, (v_unit ->> 'id')::uuid, 3,
        CASE WHEN v_hi THEN 'सोसायटी द्वारा प्रत्यक्ष माप' ELSE 'Site measurement by society surveyor' END,
        v_carpet - 14, (v_unit ->> 'area')::numeric, 48, 'pending', v_adm, v_at, v_req
      );
      PERFORM private.demo_v2_audit(
        v_s, v_adm, 'admin', 'core.unit_records.measure', 'unit', v_unit ->> 'id', v_at,
        pg_catalog.jsonb_build_object('client_request_id', v_req)
      );
    END IF;
  END LOOP;

  -- Vacancy follow-ups: open, locked, and one closed then reopened.
  v_n := 0;
  FOR v_unit IN
    SELECT u FROM pg_catalog.jsonb_array_elements(p_ctx -> 'units') AS u
    WHERE u ->> 'occupancy' = 'vacant' ORDER BY u ->> 'number'
  LOOP
    v_n := v_n + 1;
    IF v_n = 2 THEN
      v_at := private.demo_v2_at(v_r, 120, '10:15');
      v_req := gen_random_uuid();
      INSERT INTO public.unit_vacancy_followups (
        society_id, unit_id, version, kind, starts_on, assigned_to, inspection_on, follow_up_on,
        closed_at, created_by, created_at, client_request_id
      ) VALUES (
        v_s, (v_unit ->> 'id')::uuid, 2, 'locked', v_r - 120, v_adm_m, v_r - 110, v_r - 90,
        private.demo_v2_at(v_r, 70, '17:00'), v_adm, v_at, v_req
      );
      PERFORM private.demo_v2_audit(
        v_s, v_adm, 'admin', 'core.unit_records.vacancy', 'unit', v_unit ->> 'id', v_at,
        pg_catalog.jsonb_build_object('client_request_id', v_req)
      );
      PERFORM private.demo_v2_audit(
        v_s, v_adm, 'admin', 'core.unit_records.close', 'unit', v_unit ->> 'id',
        private.demo_v2_at(v_r, 70, '17:00'),
        pg_catalog.jsonb_build_object('client_request_id', gen_random_uuid())
      );
    END IF;
    v_at := private.demo_v2_at(v_r, 25 + v_n * 7, '10:45');
    v_req := gen_random_uuid();
    INSERT INTO public.unit_vacancy_followups (
      society_id, unit_id, version, kind, starts_on, assigned_to, inspection_on, follow_up_on,
      created_by, created_at, client_request_id
    ) VALUES (
      v_s, (v_unit ->> 'id')::uuid, 1, CASE WHEN v_n = 3 THEN 'locked' ELSE 'vacant' END,
      v_r - (25 + v_n * 7), v_adm_m,
      CASE WHEN v_n = 1 THEN v_r + 4 WHEN v_n = 3 THEN v_r - 6 END, v_r + v_n * 6,
      v_adm, v_at, v_req
    );
    PERFORM private.demo_v2_audit(
      v_s, v_adm, 'admin', 'core.unit_records.vacancy', 'unit', v_unit ->> 'id', v_at,
      pg_catalog.jsonb_build_object('client_request_id', v_req)
    );
  END LOOP;

  -- Owner residence: landlords off site, one owner pending, one resident, one disputed.
  v_n := 0;
  FOR v_unit IN
    SELECT u FROM pg_catalog.jsonb_array_elements(p_ctx -> 'units') AS u
    WHERE u ->> 'occupancy' = 'tenant' AND u -> 'landlord' ->> 'occupantId' IS NOT NULL
      AND NOT (u ->> 'number' = ANY (v_skip_units))
    ORDER BY u ->> 'number' LIMIT 4
  LOOP
    CONTINUE WHEN EXISTS (
      SELECT 1 FROM public.gate_activity_shares
      WHERE society_id = v_s AND unit_id = (v_unit ->> 'id')::uuid AND status = 'active'
    ) OR EXISTS (
      SELECT 1 FROM public.gate_activity_delegations
      WHERE society_id = v_s AND unit_id = (v_unit ->> 'id')::uuid AND status = 'active'
    );
    v_n := v_n + 1;
    v_at := private.demo_v2_at(v_r, 160 - v_n * 9, '12:20');
    IF v_n = 4 THEN
      INSERT INTO public.owner_residence_decisions (
        society_id, unit_id, occupant_link_id, membership_id, state, proposed_state,
        effective_on, evidence_reference, source, decided_at, submitted_by, version, request_id
      ) VALUES (
        v_s, (v_unit ->> 'id')::uuid, (v_unit -> 'landlord' ->> 'occupantId')::uuid,
        (v_unit -> 'landlord' ->> 'membershipId')::uuid, 'pending', 'off_site', v_r - 4,
        CASE WHEN v_hi THEN 'किरायानामा और नया पता प्रमाण' ELSE 'Registered rent agreement and Chennai address proof' END,
        'owner_submission', private.demo_v2_at(v_r, 4, '19:40'),
        (v_unit -> 'landlord' ->> 'userId')::uuid, 1, 'demo-seed'
      ) RETURNING id INTO v_id;
      PERFORM private.demo_v2_audit(
        v_s, (v_unit -> 'landlord' ->> 'userId')::uuid, 'resident', 'privacy.owner_residence.decide',
        'owner_residence_decision', v_id::text, private.demo_v2_at(v_r, 4, '19:40'),
        pg_catalog.jsonb_build_object('unitId', v_unit ->> 'id', 'proposedState', 'off_site')
      );
      CONTINUE;
    END IF;
    INSERT INTO public.owner_residence_decisions (
      society_id, unit_id, occupant_link_id, membership_id, state, effective_on,
      evidence_reference, source, decided_at, submitted_by, decided_by, version, request_id
    ) VALUES (
      v_s, (v_unit ->> 'id')::uuid, (v_unit -> 'landlord' ->> 'occupantId')::uuid,
      (v_unit -> 'landlord' ->> 'membershipId')::uuid, 'off_site',
      coalesce((v_unit ->> 'startedOn')::date, v_r - 200),
      CASE WHEN v_hi THEN 'पंजीकृत किरायानामा' ELSE 'Registered leave and licence agreement' END,
      'admin', v_at, v_adm, v_adm, 1, 'demo-seed'
    ) RETURNING id INTO v_id;
    PERFORM private.demo_v2_audit(
      v_s, v_adm, 'admin', 'privacy.owner_residence.decide', 'owner_residence_decision',
      v_id::text, v_at,
      pg_catalog.jsonb_build_object(
        'unitId', v_unit ->> 'id', 'state', 'off_site',
        'effectiveOn', coalesce((v_unit ->> 'startedOn')::date, v_r - 200), 'selfConfirmed', false
      )
    );
  END LOOP;
  v_n := 0;
  FOR v_unit IN
    SELECT u FROM pg_catalog.jsonb_array_elements(p_ctx -> 'units') AS u
    WHERE u ->> 'occupancy' = 'owner' AND u -> 'primary' ->> 'occupantId' IS NOT NULL
      AND NOT (u ->> 'number' = ANY (v_skip_units))
    ORDER BY u ->> 'number' DESC LIMIT 3
  LOOP
    CONTINUE WHEN EXISTS (
      SELECT 1 FROM public.gate_activity_shares
      WHERE society_id = v_s AND unit_id = (v_unit ->> 'id')::uuid AND status = 'active'
    );
    v_n := v_n + 1;
    v_at := private.demo_v2_at(v_r, 60 - v_n * 11, '18:05');
    INSERT INTO public.owner_residence_decisions (
      society_id, unit_id, occupant_link_id, membership_id, state, proposed_state, effective_on,
      evidence_reference, source, decided_at, submitted_by, decided_by, version, request_id
    ) VALUES (
      v_s, (v_unit ->> 'id')::uuid, (v_unit -> 'primary' ->> 'occupantId')::uuid,
      (v_unit -> 'primary' ->> 'membershipId')::uuid,
      CASE WHEN v_n = 1 THEN 'pending' ELSE 'resident' END, 'resident', v_r - 60,
      CASE WHEN v_hi THEN 'आधार पर फ्लैट का पता' ELSE 'Electricity bill in owner''s name' END,
      CASE WHEN v_n = 1 THEN 'owner_submission' ELSE 'admin' END, v_at,
      CASE WHEN v_n = 1 THEN (v_unit -> 'primary' ->> 'userId')::uuid ELSE v_adm END,
      CASE WHEN v_n > 1 THEN v_adm END, 1, 'demo-seed'
    ) RETURNING id INTO v_id;
    PERFORM private.demo_v2_audit(
      v_s, CASE WHEN v_n = 1 THEN (v_unit -> 'primary' ->> 'userId')::uuid ELSE v_adm END,
      CASE WHEN v_n = 1 THEN 'resident' ELSE 'admin' END,
      CASE WHEN v_n = 1 THEN 'privacy.owner_residence.decide' ELSE 'privacy.owner_residence.decide' END,
      'owner_residence_decision', v_id::text, v_at,
      pg_catalog.jsonb_build_object(
        'unitId', v_unit ->> 'id', 'state', CASE WHEN v_n = 1 THEN 'pending' ELSE 'resident' END,
        'effectiveOn', v_r - 60, 'selfConfirmed', v_n = 1
      )
    );
    IF v_n = 3 THEN
      v_at := private.demo_v2_at(v_r, 12, '09:10');
      INSERT INTO public.owner_residence_decisions (
        society_id, unit_id, occupant_link_id, membership_id, state, effective_on,
        reported_reason, source, decided_at, submitted_by, version, request_id
      ) VALUES (
        v_s, (v_unit ->> 'id')::uuid, (v_unit -> 'primary' ->> 'occupantId')::uuid,
        (v_unit -> 'primary' ->> 'membershipId')::uuid, 'disputed', v_r - 12,
        CASE WHEN v_hi THEN 'मालिक पिछले छह महीने से विदेश में हैं, फ्लैट बंद है।'
          ELSE 'Neighbour reports the owner has been in Dubai since June and the flat is locked.' END,
        'report', v_at, (p_ctx -> 'committee' -> 0 ->> 'userId')::uuid, 2, 'demo-seed'
      ) RETURNING id INTO v_id;
      PERFORM private.demo_v2_audit(
        v_s, (p_ctx -> 'committee' -> 0 ->> 'userId')::uuid, 'resident',
        'privacy.owner_residence.dispute', 'owner_residence_decision', v_id::text, v_at,
        pg_catalog.jsonb_build_object('unitId', v_unit ->> 'id')
      );
    END IF;
  END LOOP;

  -- A standalone handover after society work in an owner's flat, with meter readings if any.
  SELECT u INTO v_unit FROM pg_catalog.jsonb_array_elements(p_ctx -> 'units') AS u
  WHERE u ->> 'occupancy' = 'owner' AND NOT (u ->> 'number' = ANY (v_skip_units))
  ORDER BY u ->> 'number' OFFSET 2 LIMIT 1;
  IF v_unit IS NOT NULL THEN
    v_handover := private.demo_v2_residents_handover(
      v_s, (v_unit ->> 'id')::uuid, 'standalone', NULL, NULL, v_r - 33, v_adm,
      private.demo_v2_at(v_r, 35, '16:00'),
      pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object(
        'membershipId', v_unit -> 'primary' ->> 'membershipId',
        'userId', v_unit -> 'primary' ->> 'userId', 'name', v_unit -> 'primary' ->> 'name',
        'role', 'owner'
      )),
      pg_catalog.jsonb_build_object(
        'keys', pg_catalog.jsonb_build_object('response', 'yes', 'note',
          CASE WHEN v_hi THEN 'दो चाबियाँ वापस मिलीं' ELSE 'Both main-door keys returned by the plumber' END),
        'fittings', pg_catalog.jsonb_build_object('response', 'no', 'note',
          CASE WHEN v_hi THEN 'बाथरूम की टाइल में दरार' ELSE 'One bathroom tile cracked during the riser repair' END),
        'parking_sticker', pg_catalog.jsonb_build_object('response', 'not_applicable')
      ),
      CASE WHEN v_hi THEN 'जलरोधक काम के बाद फ्लैट वापस सौंपा गया।'
        ELSE 'Flat handed back after the common riser leak repair.' END,
      private.demo_v2_at(v_r, 32, '18:30')
    );
    FOR v_reading IN
      SELECT id FROM public.metering_readings
      WHERE society_id = v_s AND unit_id = (v_unit ->> 'id')::uuid
      ORDER BY reading_date DESC LIMIT 2
    LOOP
      INSERT INTO public.unit_handover_readings (
        society_id, handover_id, reading_id, added_at, added_by, client_request_id
      ) VALUES (
        v_s, v_handover, v_reading.id, private.demo_v2_at(v_r, 34, '11:00'), v_adm,
        gen_random_uuid()
      );
    END LOOP;
  END IF;

  -- Member contact log, written by the admin as the communication trigger requires.
  PERFORM private.demo_v2_act_as(v_adm);
  v_n := 0;
  FOR v_spec IN SELECT * FROM (VALUES
    (2, 'complaint', 'phone', 'incoming', 'closed',
      'Water seepage in the kitchen wall from the flat above; plumber visit arranged.',
      'ऊपर वाले फ्लैट से रसोई की दीवार में सीलन; प्लंबर भेजा गया।'),
    (6, 'query', 'in_person', 'incoming', 'closed',
      'Asked how to add a second car to the parking register.',
      'वाहन पंजीकरण के बारे में पूछा।'),
    (9, 'request', 'email', 'incoming', 'follow_up',
      'Wants a copy of the share certificate for a home-loan transfer.',
      'गृह ऋण के लिए शेयर प्रमाणपत्र की प्रति चाहिए।'),
    (1, 'information', 'whatsapp', 'outgoing', 'open',
      'Reminded about the pending dues before the AGM cut-off.',
      'बकाया राशि के बारे में याद दिलाया।'),
    (14, 'feedback', 'letter', 'incoming', 'closed',
      'Thanked the committee for fixing the lobby lights quickly.',
      'लॉबी की लाइट जल्दी ठीक करने के लिए धन्यवाद दिया।'),
    (4, 'complaint', 'phone', 'incoming', 'open',
      'Loud music from a flat after 11 pm on the weekend.',
      'सप्ताहांत में देर रात तेज़ संगीत की शिकायत।')
  ) AS spec(days_ago, kind, channel, direction, status, en, hi)
  LOOP
    v_n := v_n + 1;
    CONTINUE WHEN v_hi AND v_n > 4;
    SELECT u INTO v_unit FROM pg_catalog.jsonb_array_elements(p_ctx -> 'units') AS u
    WHERE u ->> 'occupancy' <> 'vacant' ORDER BY u ->> 'number' OFFSET v_n * 3 LIMIT 1;
    v_at := private.demo_v2_at(v_r, v_spec.days_ago, '11:30');
    INSERT INTO public.member_contact_logs (
      society_id, contact_on, unit_id, contact_type, channel, direction, summary, handled_by,
      follow_up_on, status, closed_at, client_request_id, created_at, created_by, updated_at,
      updated_by
    ) VALUES (
      v_s, v_r - v_spec.days_ago, (v_unit ->> 'id')::uuid, v_spec.kind, v_spec.channel,
      v_spec.direction, CASE WHEN v_hi THEN v_spec.hi ELSE v_spec.en END, v_adm,
      CASE WHEN v_spec.status = 'follow_up' THEN v_r + 3 END, v_spec.status,
      CASE WHEN v_spec.status = 'closed' THEN v_at + interval '1 day' END, gen_random_uuid(),
      v_at, v_adm, v_at, v_adm
    ) RETURNING id INTO v_id;
    PERFORM private.demo_v2_audit(
      v_s, v_adm, 'admin', 'core.contact_log.create', 'member_contact_log', v_id::text, v_at,
      pg_catalog.jsonb_build_object('status', v_spec.status, 'contact_type', v_spec.kind)
    );
  END LOOP;
  PERFORM private.demo_v2_act_as_service();

  -- Cleanup rules and the letters the admin generated.
  INSERT INTO public.data_cleanup_rules (
    society_id, record_kind, enabled, older_than_years, version, updated_at, updated_by
  ) VALUES (
    v_s, 'compliance_entry', true, 8, 1, private.demo_v2_at(v_r, 210, '10:00'), v_adm
  );
  PERFORM private.demo_v2_audit(
    v_s, v_adm, 'admin', 'data_cleanup.rule.save', 'data_cleanup_rule', 'compliance_entry',
    private.demo_v2_at(v_r, 210, '10:00'),
    pg_catalog.jsonb_build_object('record_kind', 'compliance_entry', 'enabled', true,
      'older_than_years', 8, 'version', 1)
  );
  IF NOT v_hi THEN
    INSERT INTO public.data_cleanup_rules (
      society_id, record_kind, enabled, older_than_years, version, updated_at, updated_by
    ) VALUES (
      v_s, 'official_case', false, 10, 1, private.demo_v2_at(v_r, 208, '10:05'), v_adm
    );
    PERFORM private.demo_v2_audit(
      v_s, v_adm, 'admin', 'data_cleanup.rule.save', 'data_cleanup_rule', 'official_case',
      private.demo_v2_at(v_r, 208, '10:05'),
      pg_catalog.jsonb_build_object('record_kind', 'official_case', 'enabled', false,
        'older_than_years', 10, 'version', 1)
    );
  END IF;
  SELECT id INTO v_bill FROM public.billing_bills WHERE society_id = v_s ORDER BY id LIMIT 1;
  FOR v_spec IN SELECT * FROM (VALUES
    ('dues_reminder', 'billing_bill', v_bill, 18, true),
    ('dues_final_notice', 'billing_bill', v_bill, 4, false),
    ('member_welcome', 'unit_occupant', (p_ctx -> 'tenant' ->> 'occupantId')::uuid, 95, true),
    ('circular', NULL, NULL, 40, true),
    ('utility_shutdown', NULL, NULL, 11, false),
    ('annual_newsletter', NULL, NULL, 150, false)
  ) AS spec(kind, source_type, source_id, days_ago, both_societies)
  LOOP
    CONTINUE WHEN v_hi AND NOT v_spec.both_societies;
    CONTINUE WHEN v_spec.source_type IS NOT NULL AND v_spec.source_id IS NULL;
    INSERT INTO public.letter_generation_logs (
      society_id, letter_type, source_type, source_id, generated_by, generated_at, request_id
    ) VALUES (
      v_s, v_spec.kind, v_spec.source_type, v_spec.source_id, v_adm,
      private.demo_v2_at(v_r, v_spec.days_ago, '14:40'), 'demo-seed'
    );
  END LOOP;
END;
$$;
REVOKE ALL ON FUNCTION private.demo_v2_residents_core(jsonb, date)
  FROM PUBLIC, anon, authenticated, service_role;

-- One privacy case in its final state, with the events the RPCs leave behind and the open audit.
CREATE FUNCTION private.demo_v2_residents_case(
  p_society_id uuid, p_requester uuid, p_requester_role text, p_kind text, p_subject text,
  p_reason text, p_narrative text, p_scope jsonb, p_status text, p_outcome text,
  p_opened_at timestamptz, p_reviewer uuid, p_closed_at timestamptz DEFAULT NULL,
  p_resolution text DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_id uuid := gen_random_uuid();
  v_version integer := 1;
BEGIN
  v_version := 1 + CASE WHEN p_reviewer IS NOT NULL THEN 1 ELSE 0 END
    + CASE WHEN p_closed_at IS NOT NULL THEN 1 ELSE 0 END;
  INSERT INTO public.privacy_cases (
    id, society_id, requester_id, case_kind, subject_type, reason_category, narrative, status,
    requested_scope, assigned_reviewer_id, opened_at, closed_at, close_outcome,
    narrative_expires_on, version, client_request_id, created_at, created_by, updated_at,
    updated_by
  ) VALUES (
    v_id, p_society_id, p_requester, p_kind, p_subject, p_reason, p_narrative, p_status,
    p_scope, p_reviewer, p_opened_at, p_closed_at, p_outcome,
    ((p_closed_at AT TIME ZONE 'Asia/Kolkata')::date + 30), v_version, gen_random_uuid(),
    p_opened_at, p_requester, coalesce(p_closed_at, p_opened_at + interval '1 day', p_opened_at),
    coalesce(p_reviewer, p_requester)
  );
  INSERT INTO public.privacy_case_events (
    society_id, case_id, event_kind, actor_id, actor_role, detail, created_at, request_id
  ) VALUES (
    p_society_id, v_id, 'opened', p_requester, p_requester_role,
    pg_catalog.jsonb_build_object('case_kind', p_kind), p_opened_at,
    'demo-seed:' || gen_random_uuid()::text
  );
  PERFORM private.demo_v2_audit(
    p_society_id, p_requester, p_requester_role, 'privacy.case.open', 'privacy_case', v_id::text,
    p_opened_at, pg_catalog.jsonb_build_object('case_kind', p_kind)
  );
  IF p_reviewer IS NOT NULL THEN
    INSERT INTO public.privacy_case_events (
      society_id, case_id, event_kind, actor_id, actor_role, detail, created_at, request_id
    ) VALUES (
      p_society_id, v_id, 'assigned', p_reviewer, 'admin',
      pg_catalog.jsonb_build_object('reviewer_id', p_reviewer), p_opened_at + interval '1 day',
      'demo-seed:' || gen_random_uuid()::text
    );
  END IF;
  IF p_closed_at IS NOT NULL THEN
    INSERT INTO public.privacy_case_events (
      society_id, case_id, event_kind, actor_id, actor_role, detail, created_at, request_id
    ) VALUES (
      p_society_id, v_id,
      CASE WHEN p_outcome = 'withdrawn' THEN 'withdrawn' ELSE 'decision' END,
      CASE WHEN p_outcome = 'withdrawn' THEN p_requester ELSE coalesce(p_reviewer, p_requester) END,
      CASE WHEN p_outcome = 'withdrawn' THEN p_requester_role ELSE 'admin' END,
      pg_catalog.jsonb_build_object('outcome', p_outcome, 'resolution', p_resolution),
      p_closed_at, 'demo-seed:' || gen_random_uuid()::text
    );
  END IF;
  RETURN v_id;
END;
$$;
REVOKE ALL ON FUNCTION private.demo_v2_residents_case(
  uuid, uuid, text, text, text, text, text, jsonb, text, text, timestamptz, uuid, timestamptz, text
) FROM PUBLIC, anon, authenticated, service_role;

-- Vehicles, emergency contacts, visibility, protections, occupancy labels and rollout notices.
CREATE FUNCTION private.demo_v2_residents_directory(p_ctx jsonb, p_reset_day date)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
#variable_conflict use_variable
DECLARE
  v_s uuid := (p_ctx ->> 'societyId')::uuid;
  v_base integer := (p_ctx ->> 'phoneBase')::integer;
  v_adm uuid := (p_ctx -> 'admin' ->> 'userId')::uuid;
  v_r date := p_reset_day;
  v_onb date := ((p_ctx ->> 'onboardedAt')::timestamptz AT TIME ZONE 'Asia/Kolkata')::date;
  v_rto text[] := ARRAY['01', '03', '04', '05', '02', '50', '51', '53', '41', '02'];
  v_unit jsonb;
  v_i integer := 0;
  v_n integer := 0;
  v_reg text;
  v_type text;
  v_user uuid;
  v_mem uuid;
  v_at timestamptz;
  v_id uuid;
  v_case uuid;
  v_vehicle uuid;
  v_verified boolean;
  v_status text;
  v_spec record;
  v_skip text[];
BEGIN
  INSERT INTO public.directory_vehicle_settings (
    society_id, list_verified_vehicles, updated_at, updated_by, version, request_id
  ) VALUES (v_s, true, private.demo_v2_at(v_r, 280, '10:00'), v_adm, 1, 'demo-seed');

  -- Vehicles: a car for most flats, a scooter or bike for every third flat.
  FOR v_unit IN
    SELECT u FROM pg_catalog.jsonb_array_elements(p_ctx -> 'units') AS u
    WHERE u ->> 'occupancy' <> 'vacant' AND u -> 'primary' ->> 'userId' IS NOT NULL
    ORDER BY u ->> 'number'
  LOOP
    v_i := v_i + 1;
    v_user := (v_unit -> 'primary' ->> 'userId')::uuid;
    v_mem := (v_unit -> 'primary' ->> 'membershipId')::uuid;
    FOR v_type IN SELECT t FROM pg_catalog.unnest(ARRAY[
      CASE WHEN v_i % 5 <> 4 THEN 'car' END,
      CASE WHEN v_i % 3 = 0 THEN 'two_wheeler' END,
      CASE WHEN v_i = 17 THEN 'other' END
    ]) AS t WHERE t IS NOT NULL
    LOOP
      v_n := v_n + 1;
      v_reg := 'KA' || v_rto[1 + (v_n * 7) % 10]
        || chr(65 + (v_n * 7 + CASE WHEN v_type = 'car' THEN 12 ELSE 3 END) % 26)
        || chr(65 + (v_n * 11 + 4) % 26)
        || pg_catalog.lpad(((v_n * 7919 + 1234) % 9000 + 1000)::text, 4, '0');
      v_at := private.demo_v2_at(v_r, GREATEST(v_r - v_onb - 25 - v_i, 5), '20:15');
      v_verified := v_n % 6 <> 0;
      v_status := CASE WHEN v_n % 23 = 0 THEN 'inactive' ELSE 'active' END;
      INSERT INTO public.directory_vehicles (
        society_id, unit_id, membership_id, vehicle_type, registration_number, tag_number,
        status, verified_at, verified_by, client_request_id, created_at, created_by, updated_at,
        updated_by
      ) VALUES (
        v_s, (v_unit ->> 'id')::uuid, v_mem, v_type, v_reg,
        CASE WHEN v_verified THEN 'GM-' || pg_catalog.lpad(v_n::text, 4, '0') END,
        v_status, CASE WHEN v_verified THEN v_at + interval '2 days' END,
        CASE WHEN v_verified THEN v_adm END, gen_random_uuid(), v_at, v_user,
        v_at + CASE WHEN v_verified THEN interval '2 days' ELSE interval '0' END,
        CASE WHEN v_verified THEN v_adm ELSE v_user END
      ) RETURNING id INTO v_id;
      PERFORM private.demo_v2_audit(
        v_s, v_user, 'resident', 'directory.vehicle.create', 'directory_vehicle', v_id::text,
        v_at, pg_catalog.jsonb_build_object('vehicle_type', v_type, 'status', 'active')
      );
      IF v_verified THEN
        PERFORM private.demo_v2_audit(
          v_s, v_adm, 'admin', 'directory.vehicle.verify', 'directory_vehicle', v_id::text,
          v_at + interval '2 days', pg_catalog.jsonb_build_object('verified', true)
        );
      END IF;
      IF v_status = 'inactive' THEN
        PERFORM private.demo_v2_audit(
          v_s, v_user, 'resident', 'directory.vehicle.deactivate', 'directory_vehicle',
          v_id::text, v_at + interval '40 days', pg_catalog.jsonb_build_object('status', 'inactive')
        );
      END IF;
    END LOOP;
  END LOOP;

  -- Emergency contacts for about a third of the flats.
  v_i := 0;
  FOR v_spec IN
    SELECT u, ord, names.full_name, names.relationship
    FROM pg_catalog.jsonb_array_elements(p_ctx -> 'units') WITH ORDINALITY AS e(u, ord)
    CROSS JOIN LATERAL (
      SELECT (ARRAY['Ramesh Kulkarni', 'Shobha Rao', 'Dr. Anil Menon', 'Meera Pillai',
        'Sunil Gowda', 'Asha Nair', 'Kiran Reddy', 'Deepa Bhat', 'Harish Shenoy',
        'Lakshmi Prasad'])[1 + (e.ord::integer % 10)] AS full_name,
        (ARRAY['Brother', 'Mother', 'Family doctor', 'Sister', 'Father', 'Aunt',
        'Friend in Whitefield', 'Daughter', 'Brother-in-law', 'Son'])[1 + (e.ord::integer % 10)]
          AS relationship
    ) AS names
    WHERE e.u ->> 'occupancy' <> 'vacant' AND e.ord % 3 = 1
    ORDER BY e.ord
  LOOP
    v_i := v_i + 1;
    v_unit := v_spec.u;
    v_user := (v_unit -> 'primary' ->> 'userId')::uuid;
    v_at := private.demo_v2_at(v_r, 90 - v_i, '21:05');
    INSERT INTO public.directory_emergency_contacts (
      society_id, unit_id, membership_id, full_name, relationship, phone, status,
      client_request_id, created_at, created_by, updated_at, updated_by
    ) VALUES (
      v_s, (v_unit ->> 'id')::uuid, (v_unit -> 'primary' ->> 'membershipId')::uuid,
      v_spec.full_name, v_spec.relationship, private.demo_v2_phone(v_base + 3100 + v_i),
      CASE WHEN v_i % 11 = 0 THEN 'inactive' ELSE 'active' END, gen_random_uuid(),
      v_at, v_user, v_at, v_user
    ) RETURNING id INTO v_id;
    PERFORM private.demo_v2_audit(
      v_s, v_user, 'resident', 'directory.emergency_contact.create',
      'directory_emergency_contact', v_id::text, v_at,
      pg_catalog.jsonb_build_object('status', 'active')
    );
  END LOOP;

  -- Visibility choices: a few households hide their flat number or name from neighbours.
  v_i := 0;
  FOR v_unit IN
    SELECT u FROM pg_catalog.jsonb_array_elements(p_ctx -> 'units') AS u
    WHERE u ->> 'occupancy' <> 'vacant' ORDER BY u ->> 'number' DESC LIMIT 8
  LOOP
    v_i := v_i + 1;
    v_user := (v_unit -> 'primary' ->> 'userId')::uuid;
    v_at := private.demo_v2_at(v_r, 70 - v_i * 3, '22:10');
    INSERT INTO public.directory_preferences (
      society_id, membership_id, name_visible, unit_visible, phone_visible, updated_at, updated_by
    ) VALUES (
      v_s, (v_unit -> 'primary' ->> 'membershipId')::uuid, v_i % 3 <> 0, v_i % 2 = 0, false,
      v_at, v_user
    );
    PERFORM private.demo_v2_audit(
      v_s, v_user, 'resident', 'directory.visibility.update', 'directory_preference',
      v_unit -> 'primary' ->> 'membershipId', v_at,
      pg_catalog.jsonb_build_object(
        'name_visible', v_i % 3 <> 0, 'unit_visible', v_i % 2 = 0, 'phone_visible', false
      )
    );
  END LOOP;

  -- Directory protections, each opened through a private case.
  SELECT array_agg(c ->> 'unitNumber') INTO v_skip
  FROM pg_catalog.jsonb_array_elements(p_ctx -> 'committee') AS c;
  v_i := 0;
  FOR v_unit IN
    SELECT u FROM pg_catalog.jsonb_array_elements(p_ctx -> 'units') AS u
    WHERE u ->> 'occupancy' <> 'vacant' AND NOT (u ->> 'number' = ANY (v_skip))
    ORDER BY u ->> 'number' OFFSET 20 LIMIT 5
  LOOP
    v_i := v_i + 1;
    v_user := (v_unit -> 'primary' ->> 'userId')::uuid;
    v_mem := (v_unit -> 'primary' ->> 'membershipId')::uuid;
    v_vehicle := NULL;
    IF v_i = 2 THEN
      SELECT id INTO v_vehicle FROM public.directory_vehicles
      WHERE society_id = v_s AND unit_id = (v_unit ->> 'id')::uuid AND membership_id = v_mem
      ORDER BY created_at LIMIT 1;
      CONTINUE WHEN v_vehicle IS NULL;
    END IF;
    v_at := private.demo_v2_at(v_r, CASE v_i WHEN 1 THEN 150 WHEN 2 THEN 9 WHEN 3 THEN 380
      WHEN 4 THEN 200 ELSE 120 END, '19:30');
    v_case := private.demo_v2_residents_case(
      v_s, v_user, 'resident', 'directory_protection',
      CASE v_i WHEN 2 THEN 'vehicle' WHEN 3 THEN 'relationship' ELSE 'identity' END,
      CASE WHEN v_i = 2 THEN 'safety' ELSE 'privacy' END, NULL,
      pg_catalog.jsonb_build_object(
        'unitId', v_unit ->> 'id',
        'scopeKind', CASE v_i WHEN 2 THEN 'vehicle' WHEN 3 THEN 'relationship' ELSE 'identity' END,
        'vehicleId', v_vehicle
      ),
      CASE WHEN v_i = 2 THEN 'reviewing' ELSE 'resolved' END,
      CASE WHEN v_i = 2 THEN NULL WHEN v_i = 4 THEN 'refused' ELSE 'approved' END,
      v_at, v_adm, CASE WHEN v_i <> 2 THEN v_at + interval '4 days' END,
      CASE WHEN v_i = 4 THEN 'No safety concern shown; the listing stays visible to neighbours.'
        WHEN v_i <> 2 THEN 'Protection kept so neighbours cannot see this household.' END
    );
    INSERT INTO public.directory_protections (
      society_id, unit_id, membership_id, vehicle_id, scope_kind, case_id, status, protected_at,
      review_on, removal_on, removed_at, version, client_request_id, request_id
    ) VALUES (
      v_s, (v_unit ->> 'id')::uuid, v_mem, v_vehicle,
      CASE v_i WHEN 2 THEN 'vehicle' WHEN 3 THEN 'relationship' ELSE 'identity' END, v_case,
      CASE v_i WHEN 3 THEN 'removal_pending' WHEN 4 THEN 'removed' ELSE 'protected' END,
      v_at, (v_at AT TIME ZONE 'Asia/Kolkata')::date + 365,
      CASE WHEN v_i = 3 THEN v_r + 5 WHEN v_i = 4 THEN v_r - 190 END,
      CASE WHEN v_i = 4 THEN private.demo_v2_at(v_r, 189, '02:00') END,
      CASE WHEN v_i IN (3, 4) THEN 2 ELSE 1 END, gen_random_uuid(), 'demo-seed'
    ) RETURNING id INTO v_id;
    IF v_i = 5 THEN
      v_at := private.demo_v2_at(v_r, 40, '20:45');
      v_case := private.demo_v2_residents_case(
        v_s, v_user, 'resident', 'directory_protection', 'identity', 'privacy',
        'A relative we have a court order against keeps asking the guards for our flat.',
        pg_catalog.jsonb_build_object('protectionId', v_id, 'kind', 'objection'),
        'resolved', 'approved', v_at, v_adm, v_at + interval '6 days',
        'Objection upheld; the protection stays in place.'
      );
      INSERT INTO public.directory_protection_objections (
        society_id, protection_id, case_id, membership_id, reason, status, resolved_by,
        created_at, resolved_at, version, request_id
      ) VALUES (
        v_s, v_id, v_case, v_mem,
        'A relative we have a court order against keeps asking the guards for our flat.',
        'upheld', v_adm, v_at, v_at + interval '6 days', 2, 'demo-seed'
      );
    END IF;
  END LOOP;

  -- Occupancy labels: vacant flats confirmed, a few occupied ones, one still unverified.
  v_i := 0;
  FOR v_unit IN
    SELECT u FROM pg_catalog.jsonb_array_elements(p_ctx -> 'units') AS u
    ORDER BY (u ->> 'occupancy' = 'vacant') DESC, u ->> 'number' LIMIT 9
  LOOP
    v_i := v_i + 1;
    v_status := CASE WHEN v_unit ->> 'occupancy' = 'vacant' THEN 'vacant'
      WHEN v_i = 9 THEN 'not_verified' ELSE 'occupied' END;
    v_at := private.demo_v2_at(v_r, 30 + v_i * 4, '16:20');
    INSERT INTO public.directory_occupancy_confirmations (
      society_id, unit_id, state, evidence_reference, confirmed_on, expires_on, confirmed_by,
      version, request_id, created_at
    ) VALUES (
      v_s, (v_unit ->> 'id')::uuid, v_status,
      CASE v_status WHEN 'vacant' THEN 'Guard round: flat locked, meter idle, no deliveries'
        WHEN 'occupied' THEN 'Maintenance bill paid and household seen at the gate' END,
      v_r - (30 + v_i * 4), v_r - (30 + v_i * 4) + 180, v_adm, 1, 'demo-seed', v_at
    ) RETURNING id INTO v_id;
    PERFORM private.demo_v2_audit(
      v_s, v_adm, 'admin', 'directory.occupancy.confirm', 'directory_occupancy_confirmation',
      v_id::text, v_at, pg_catalog.jsonb_build_object('unitId', v_unit ->> 'id', 'state', v_status)
    );
  END LOOP;

  -- The rollout notice went to every resident active when the directory launched.
  INSERT INTO public.directory_rollout_notices (society_id, membership_id, sent_at)
  SELECT v_s, m.id, GREATEST(
    m.created_at + interval '1 hour',
    private.demo_v2_at(v_r, GREATEST(v_r - v_onb - 30, 2), '09:00')
  )
  FROM public.memberships AS m
  WHERE m.society_id = v_s AND m.status = 'active' AND 'resident' = ANY (m.roles);
END;
$$;
REVOKE ALL ON FUNCTION private.demo_v2_residents_directory(jsonb, date)
  FROM PUBLIC, anon, authenticated, service_role;

-- Basement slots per tower, allocations with linked vehicles, the waitlist, reports and passes.
CREATE FUNCTION private.demo_v2_residents_parking(p_ctx jsonb, p_reset_day date)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
#variable_conflict use_variable
DECLARE
  v_s uuid := (p_ctx ->> 'societyId')::uuid;
  v_adm uuid := (p_ctx -> 'admin' ->> 'userId')::uuid;
  v_guard uuid := (p_ctx -> 'guards' -> 0 ->> 'userId')::uuid;
  v_r date := p_reset_day;
  v_block text;
  v_kind record;
  v_k integer;
  v_label text;
  v_at timestamptz;
  v_id uuid;
  v_alloc uuid;
  v_req uuid;
  v_slot record;
  v_unit record;
  v_vehicle record;
  v_seq integer := 0;
  v_n integer := 0;
  v_cond text;
BEGIN
  FOR v_block IN
    SELECT DISTINCT u ->> 'block' FROM pg_catalog.jsonb_array_elements(p_ctx -> 'units') AS u
    ORDER BY 1
  LOOP
    FOR v_kind IN SELECT * FROM (VALUES
      ('car', 18, 'C'), ('ev', 2, 'EV'), ('two_wheeler', 8, 'TW'), ('visitor', 3, 'V')
    ) AS k(slot_type, slot_count, prefix)
    LOOP
      FOR v_k IN 1 .. v_kind.slot_count LOOP
        v_label := v_block || '-B1-' || v_kind.prefix || pg_catalog.lpad(v_k::text, 2, '0');
        v_at := private.demo_v2_at(v_r, 700, '10:00') + v_k * interval '2 minutes';
        v_cond := CASE
          WHEN v_block = 'B' AND v_kind.slot_type = 'car' AND v_k = 18 THEN 'needs_attention'
          WHEN v_block = 'C' AND v_kind.slot_type = 'ev' AND v_k = 2 THEN 'out_of_service'
          ELSE 'available' END;
        INSERT INTO public.parking_slots (
          society_id, label, slot_type, location_note, version, client_request_id, created_at,
          created_by, updated_at, updated_by, condition_status
        ) VALUES (
          v_s, v_label, v_kind.slot_type,
          CASE v_kind.slot_type
            WHEN 'ev' THEN 'Tower ' || v_block || ' basement, charger bay near the lift lobby'
            WHEN 'two_wheeler' THEN 'Tower ' || v_block || ' basement, two-wheeler rack by the ramp'
            WHEN 'visitor' THEN 'Tower ' || v_block || ' surface parking beside the gate'
            ELSE 'Tower ' || v_block || ' basement 1' END,
          CASE WHEN v_cond = 'available' THEN 1 ELSE 2 END, gen_random_uuid(), v_at, v_adm,
          CASE WHEN v_cond = 'available' THEN v_at ELSE private.demo_v2_at(v_r, 6, '09:40') END,
          v_adm, v_cond
        ) RETURNING id INTO v_id;
        PERFORM private.demo_v2_audit(
          v_s, v_adm, 'admin', 'parking.slot.create', 'parking_slot', v_id::text, v_at,
          pg_catalog.jsonb_build_object('label', v_label, 'slot_type', v_kind.slot_type)
        );
        IF v_cond <> 'available' THEN
          PERFORM private.demo_v2_audit(
            v_s, v_adm, 'admin', 'parking.slot.condition.update', 'parking_slot', v_id::text,
            private.demo_v2_at(v_r, 6, '09:40'),
            pg_catalog.jsonb_build_object('condition_status', v_cond)
          );
        END IF;
      END LOOP;
    END LOOP;
  END LOOP;

  -- A former tenant's slot that was handed back, before the current allocations.
  SELECT s.id, s.label INTO v_slot FROM public.parking_slots AS s
  WHERE s.society_id = v_s AND s.label = 'A-B1-C01';
  SELECT (u ->> 'id')::uuid AS id INTO v_unit
  FROM pg_catalog.jsonb_array_elements(p_ctx -> 'units') AS u
  WHERE u ->> 'block' = 'A' AND u ->> 'occupancy' <> 'vacant' ORDER BY u ->> 'number' DESC LIMIT 1;
  INSERT INTO public.parking_allocations (
    society_id, slot_id, unit_id, started_at, started_by, ended_at, ended_by
  ) VALUES (
    v_s, v_slot.id, v_unit.id, private.demo_v2_at(v_r, 640, '11:00'), v_adm,
    private.demo_v2_at(v_r, 260, '17:30'), v_adm
  ) RETURNING id INTO v_alloc;
  PERFORM private.demo_v2_audit(
    v_s, v_adm, 'admin', 'parking.allocation.create', 'parking_allocation', v_alloc::text,
    private.demo_v2_at(v_r, 640, '11:00'),
    pg_catalog.jsonb_build_object('slot_id', v_slot.id, 'unit_id', v_unit.id)
  );
  PERFORM private.demo_v2_audit(
    v_s, v_adm, 'admin', 'parking.allocation.end', 'parking_allocation', v_alloc::text,
    private.demo_v2_at(v_r, 260, '17:30'), pg_catalog.jsonb_build_object('slot_id', v_slot.id)
  );

  -- Allocate each tower's slots to flats with a matching active vehicle; the last few
  -- flats of each type end up on the waitlist instead.
  FOR v_unit IN
    SELECT DISTINCT ON (v.unit_id, cls.slot_type)
      v.unit_id AS id, v.id AS vehicle_id, v.vehicle_type, cls.slot_type, u.number,
      pg_catalog.split_part(u.number, '-', 1) AS block,
      v.created_by AS resident
    FROM public.directory_vehicles AS v
    JOIN public.units AS u ON u.id = v.unit_id
    CROSS JOIN LATERAL (SELECT CASE WHEN v.vehicle_type = 'two_wheeler' THEN 'two_wheeler'
      WHEN v.vehicle_type = 'car' THEN 'car' END AS slot_type) AS cls
    WHERE v.society_id = v_s AND v.status = 'active' AND cls.slot_type IS NOT NULL
    ORDER BY v.unit_id, cls.slot_type, v.created_at
  LOOP
    v_n := v_n + 1;
    SELECT s.id, s.label, s.slot_type INTO v_slot
    FROM public.parking_slots AS s
    WHERE s.society_id = v_s AND s.label LIKE v_unit.block || '-B1-%'
      AND s.slot_type = CASE WHEN v_unit.slot_type = 'car' AND v_n % 9 = 0 THEN 'ev'
        ELSE v_unit.slot_type END
      AND s.condition_status <> 'out_of_service'
      AND NOT EXISTS (
        SELECT 1 FROM public.parking_allocations AS a WHERE a.slot_id = s.id AND a.ended_at IS NULL
      )
    ORDER BY s.label LIMIT 1;
    IF v_slot.id IS NULL AND v_unit.slot_type = 'car' THEN
      SELECT s.id, s.label, s.slot_type INTO v_slot
      FROM public.parking_slots AS s
      WHERE s.society_id = v_s AND s.label LIKE v_unit.block || '-B1-%' AND s.slot_type = 'car'
        AND NOT EXISTS (
          SELECT 1 FROM public.parking_allocations AS a WHERE a.slot_id = s.id AND a.ended_at IS NULL
        )
      ORDER BY s.label LIMIT 1;
    END IF;
    v_at := private.demo_v2_at(v_r, 600 - v_n * 4, '12:15');
    IF v_slot.id IS NULL THEN
      -- No slot left in this tower: the flat waits in the queue.
      CONTINUE WHEN EXISTS (
        SELECT 1 FROM public.parking_requests
        WHERE society_id = v_s AND unit_id = v_unit.id AND slot_type = v_unit.slot_type
          AND status = 'waiting'
      );
      v_seq := v_seq + 1;
      v_at := private.demo_v2_at(v_r, 70 - v_seq * 3, '20:40');
      INSERT INTO public.parking_requests (
        society_id, unit_id, slot_type, note, status, client_request_id, created_at,
        created_by
      ) VALUES (
        v_s, v_unit.id, v_unit.slot_type,
        CASE WHEN v_seq % 2 = 1 THEN 'Second car bought recently; parking outside the gate for now.' END,
        'waiting', gen_random_uuid(), v_at, v_unit.resident
      ) RETURNING id INTO v_req;
      PERFORM private.demo_v2_audit(
        v_s, v_unit.resident, 'resident', 'parking.request.create', 'parking_request',
        v_req::text, v_at,
        pg_catalog.jsonb_build_object('unit_id', v_unit.id, 'slot_type', v_unit.slot_type)
      );
      CONTINUE;
    END IF;
    v_req := NULL;
    IF v_n % 7 = 0 THEN
      -- Allocated from the waitlist.
      v_seq := v_seq + 1;
      INSERT INTO public.parking_requests (
        society_id, unit_id, slot_type, status, client_request_id, created_at,
        created_by, closed_at, closed_by
      ) VALUES (
        v_s, v_unit.id, v_slot.slot_type, 'waiting', gen_random_uuid(),
        v_at - interval '45 days', v_unit.resident, NULL, NULL
      ) RETURNING id INTO v_req;
      PERFORM private.demo_v2_audit(
        v_s, v_unit.resident, 'resident', 'parking.request.create', 'parking_request',
        v_req::text, v_at - interval '45 days',
        pg_catalog.jsonb_build_object('unit_id', v_unit.id, 'slot_type', v_slot.slot_type)
      );
    END IF;
    -- shortcut: waitlist_request_id stays NULL because the two-way request/allocation link
    -- cannot be cleared by demo_reset_apply (mutual RESTRICT FKs); upgrade once reset handles it.
    INSERT INTO public.parking_allocations (
      society_id, slot_id, unit_id, waitlist_request_id, started_at, started_by
    ) VALUES (v_s, v_slot.id, v_unit.id, NULL, v_at, v_adm) RETURNING id INTO v_alloc;
    IF v_req IS NOT NULL THEN
      UPDATE public.parking_requests
      SET status = 'fulfilled', allocation_id = v_alloc, closed_at = v_at, closed_by = v_adm
      WHERE id = v_req;
    END IF;
    PERFORM private.demo_v2_audit(
      v_s, v_adm, 'admin', 'parking.allocation.create', 'parking_allocation', v_alloc::text,
      v_at, pg_catalog.jsonb_build_object('slot_id', v_slot.id, 'unit_id', v_unit.id,
        'waitlist_request_id', v_req)
    );
    IF v_n % 10 <> 5 THEN
      INSERT INTO public.parking_vehicle_links (
        society_id, allocation_id, vehicle_id, slot_type, vehicle_class, created_at, created_by
      ) VALUES (
        v_s, v_alloc, v_unit.vehicle_id, v_slot.slot_type,
        private.parking_vehicle_class(v_unit.vehicle_type), v_at + interval '1 day', v_adm
      );
      PERFORM private.demo_v2_audit(
        v_s, v_adm, 'admin', 'parking.vehicle.link', 'parking_allocation', v_alloc::text,
        v_at + interval '1 day',
        pg_catalog.jsonb_build_object('vehicle_id', v_unit.vehicle_id, 'slot_id', v_slot.id,
          'vehicle_class', private.parking_vehicle_class(v_unit.vehicle_type))
      );
    END IF;
  END LOOP;

  -- Withdrawn request: the family sold the second car.
  SELECT (u ->> 'id')::uuid AS id, (u -> 'primary' ->> 'userId')::uuid AS resident INTO v_unit
  FROM pg_catalog.jsonb_array_elements(p_ctx -> 'units') AS u
  WHERE u ->> 'occupancy' = 'owner' AND NOT EXISTS (
    SELECT 1 FROM public.parking_requests AS r
    WHERE r.unit_id = (u ->> 'id')::uuid AND r.slot_type = 'ev'
  ) ORDER BY u ->> 'number' OFFSET 11 LIMIT 1;
  v_seq := v_seq + 1;
  INSERT INTO public.parking_requests (
    society_id, unit_id, slot_type, note, status, client_request_id, created_at,
    created_by, closed_at, closed_by
  ) VALUES (
    v_s, v_unit.id, 'ev', 'Booked an EV; delivery date not yet confirmed.', 'cancelled',
    gen_random_uuid(), private.demo_v2_at(v_r, 95, '21:00'), v_unit.resident,
    private.demo_v2_at(v_r, 52, '08:30'), v_unit.resident
  ) RETURNING id INTO v_req;
  PERFORM private.demo_v2_audit(
    v_s, v_unit.resident, 'resident', 'parking.request.create', 'parking_request', v_req::text,
    private.demo_v2_at(v_r, 95, '21:00'),
    pg_catalog.jsonb_build_object('unit_id', v_unit.id, 'slot_type', 'ev')
  );
  PERFORM private.demo_v2_audit(
    v_s, v_unit.resident, 'resident', 'parking.request.cancel', 'parking_request', v_req::text,
    private.demo_v2_at(v_r, 52, '08:30'), pg_catalog.jsonb_build_object('status', 'cancelled')
  );
  v_seq := v_seq + 1;
  INSERT INTO public.parking_requests (
    society_id, unit_id, slot_type, note, status, client_request_id, created_at,
    created_by
  ) VALUES (
    v_s, v_unit.id, 'ev', 'EV delivered; need a charging bay.', 'waiting',
    gen_random_uuid(), private.demo_v2_at(v_r, 8, '19:15'), v_unit.resident
  ) RETURNING id INTO v_req;
  PERFORM private.demo_v2_audit(
    v_s, v_unit.resident, 'resident', 'parking.request.create', 'parking_request', v_req::text,
    private.demo_v2_at(v_r, 8, '19:15'),
    pg_catalog.jsonb_build_object('unit_id', v_unit.id, 'slot_type', 'ev')
  );

  -- Wrong-parking reports from guards and residents.
  v_n := 0;
  FOR v_slot IN
    SELECT s.id, s.label, a.unit_id, v.registration_number
    FROM public.parking_slots AS s
    JOIN public.parking_allocations AS a ON a.slot_id = s.id AND a.ended_at IS NULL
    LEFT JOIN public.parking_vehicle_links AS l ON l.allocation_id = a.id AND l.ended_at IS NULL
    LEFT JOIN public.directory_vehicles AS v ON v.id = l.vehicle_id
    WHERE s.society_id = v_s AND s.slot_type = 'car'
    ORDER BY s.label LIMIT 4
  LOOP
    v_n := v_n + 1;
    v_at := private.demo_v2_at(v_r, CASE v_n WHEN 1 THEN 0 WHEN 2 THEN 3 WHEN 3 THEN 21 ELSE 48 END,
      '22:35');
    INSERT INTO public.parking_reports (
      society_id, slot_id, vehicle_number, note, matched_unit_id, reporter_role, status,
      resolution_note, resolved_at, resolved_by, client_request_id, created_at, created_by
    ) VALUES (
      v_s, v_slot.id,
      CASE v_n WHEN 1 THEN 'KA05MH7316' WHEN 2 THEN 'KA53Z2280' WHEN 3 THEN v_slot.registration_number
        ELSE 'TN09BX4417' END,
      CASE v_n
        WHEN 1 THEN 'Unknown white hatchback in an allotted slot; owner''s car parked on the ramp.'
        WHEN 2 THEN 'Scooter parked across the slot line, car cannot get in.'
        WHEN 3 THEN 'Car parked in the neighbouring slot overnight.'
        ELSE 'Visitor car with Tamil Nadu number left in a resident slot.' END,
      CASE WHEN v_n = 3 THEN v_slot.unit_id END,
      CASE WHEN v_n = 2 THEN 'resident' ELSE 'guard' END,
      CASE WHEN v_n <= 2 THEN 'open' ELSE 'resolved' END,
      CASE v_n WHEN 3 THEN 'Spoke to the flat; car moved the same night.'
        WHEN 4 THEN 'Visitor traced through the gate register and asked to move.' END,
      CASE WHEN v_n > 2 THEN v_at + interval '10 hours' END,
      CASE WHEN v_n > 2 THEN v_adm END, gen_random_uuid(), v_at,
      CASE WHEN v_n = 2 THEN (
        SELECT (u -> 'primary' ->> 'userId')::uuid
        FROM pg_catalog.jsonb_array_elements(p_ctx -> 'units') AS u
        WHERE (u ->> 'id')::uuid = v_slot.unit_id
      ) ELSE v_guard END
    ) RETURNING id INTO v_id;
    PERFORM private.demo_v2_audit(
      v_s, CASE WHEN v_n = 2 THEN (
        SELECT (u -> 'primary' ->> 'userId')::uuid
        FROM pg_catalog.jsonb_array_elements(p_ctx -> 'units') AS u
        WHERE (u ->> 'id')::uuid = v_slot.unit_id
      ) ELSE v_guard END,
      CASE WHEN v_n = 2 THEN 'resident' ELSE 'guard' END, 'parking.report.create',
      'parking_report', v_id::text, v_at, pg_catalog.jsonb_build_object('slot_id', v_slot.id)
    );
    IF v_n > 2 THEN
      PERFORM private.demo_v2_audit(
        v_s, v_adm, 'admin', 'parking.report.resolve', 'parking_report', v_id::text,
        v_at + interval '10 hours', pg_catalog.jsonb_build_object('status', 'resolved')
      );
    END IF;
  END LOOP;

  -- Visitor passes: one on now, one tomorrow, one cancelled, and past ones.
  v_n := 0;
  FOR v_slot IN
    SELECT s.id, s.label FROM public.parking_slots AS s
    WHERE s.society_id = v_s AND s.slot_type = 'visitor' ORDER BY s.label LIMIT 6
  LOOP
    v_n := v_n + 1;
    SELECT (u ->> 'id')::uuid AS id, (u -> 'primary' ->> 'userId')::uuid AS resident INTO v_unit
    FROM pg_catalog.jsonb_array_elements(p_ctx -> 'units') AS u
    WHERE u ->> 'occupancy' <> 'vacant' ORDER BY u ->> 'number' OFFSET v_n * 7 LIMIT 1;
    v_at := private.demo_v2_at(v_r, CASE v_n WHEN 1 THEN 0 WHEN 2 THEN -1 WHEN 3 THEN 0
      WHEN 4 THEN 5 WHEN 5 THEN 12 ELSE 30 END, '10:00');
    INSERT INTO public.parking_visitor_passes (
      society_id, slot_id, unit_id, visitor_name, vehicle_number, starts_at, ends_at, status,
      client_request_id, created_at, created_by, cancelled_at, cancelled_by
    ) VALUES (
      v_s, v_slot.id, v_unit.id,
      (ARRAY['Srinivas Murthy', 'Anjali Desai', 'Rakesh Jain', 'Pooja Hegde', 'Mohan Das',
        'Farida Khan'])[v_n],
      (ARRAY['KA03NB5521', 'KA51AC0917', 'MH12QT4410', 'KA04ML8832', NULL, 'KA02HF6604'])[v_n],
      v_at, v_at + interval '10 hours', CASE WHEN v_n = 3 THEN 'cancelled' ELSE 'active' END,
      gen_random_uuid(), v_at - interval '1 day', v_unit.resident,
      CASE WHEN v_n = 3 THEN v_at - interval '3 hours' END,
      CASE WHEN v_n = 3 THEN v_unit.resident END
    ) RETURNING id INTO v_id;
    PERFORM private.demo_v2_audit(
      v_s, v_unit.resident, 'resident', 'parking.pass.create', 'parking_visitor_pass', v_id::text,
      v_at - interval '1 day', pg_catalog.jsonb_build_object('slot_id', v_slot.id)
    );
    IF v_n = 3 THEN
      PERFORM private.demo_v2_audit(
        v_s, v_unit.resident, 'resident', 'parking.pass.cancel', 'parking_visitor_pass',
        v_id::text, v_at - interval '3 hours', pg_catalog.jsonb_build_object('status', 'cancelled')
      );
    END IF;
  END LOOP;
END;
$$;
REVOKE ALL ON FUNCTION private.demo_v2_residents_parking(jsonb, date)
  FROM PUBLIC, anon, authenticated, service_role;

-- Away-from-home schedules: one family away now, an upcoming trip, past, cancelled, draft
-- and weekly schedules, with helper instructions where the staff module links helpers.
CREATE FUNCTION private.demo_v2_residents_away(p_ctx jsonb, p_reset_day date)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
#variable_conflict use_variable
DECLARE
  v_s uuid := (p_ctx ->> 'societyId')::uuid;
  v_hi boolean := p_ctx ->> 'slug' = 'gulmohar';
  v_adm uuid := (p_ctx -> 'admin' ->> 'userId')::uuid;
  v_r date := p_reset_day;
  v_spec record;
  v_unit jsonb;
  v_user uuid;
  v_sched uuid;
  v_period uuid;
  v_visit uuid;
  v_members uuid[];
  v_start timestamptz;
  v_end timestamptz;
  v_created timestamptz;
  v_periods jsonb;
  v_link record;
  v_d integer;
  v_neighbour jsonb;
  v_status text;
BEGIN
  INSERT INTO public.away_settings (society_id, enabled, updated_at, updated_by, version, request_id)
  VALUES (v_s, true, private.demo_v2_at(v_r, 330, '10:30'), v_adm, 1, 'demo-seed');

  FOR v_spec IN SELECT * FROM (VALUES
    -- key, flat (NULL = pick by offset), offset, repeat, status, start days ago, length days, created days ago
    ('now', 'A-101', 0, 'once', 'active', 3, 12, 7),
    ('trip', NULL, 0, 'once', 'scheduled', -12, 8, 2),
    ('past', NULL, 5, 'once', 'ended', 60, 15, 66),
    ('cancelled', NULL, 9, 'once', 'cancelled', 18, 6, 30),
    ('draft', NULL, 13, 'once', 'draft', -30, 7, 2),
    ('weekly', NULL, 17, 'weekly', 'scheduled', -1, 2, 10)
  ) AS spec(skey, flat, pick, repeat_kind, status, start_ago, length_days, created_ago)
  LOOP
    CONTINUE WHEN v_hi AND v_spec.skey NOT IN ('now', 'past');
    IF v_spec.skey = 'trip' THEN
      v_unit := private.demo_v2_residents_unit(p_ctx, p_ctx -> 'residentOwner' ->> 'unitNumber');
    ELSIF v_spec.flat IS NOT NULL AND NOT v_hi THEN
      v_unit := private.demo_v2_residents_unit(p_ctx, v_spec.flat);
    ELSE
      SELECT u INTO v_unit FROM pg_catalog.jsonb_array_elements(p_ctx -> 'units') AS u
      WHERE u ->> 'occupancy' = 'owner'
        AND u ->> 'number' <> p_ctx -> 'residentOwner' ->> 'unitNumber'
        AND NOT EXISTS (
          SELECT 1 FROM pg_catalog.jsonb_array_elements(p_ctx -> 'committee') AS c
          WHERE c ->> 'unitNumber' = u ->> 'number'
        )
      ORDER BY u ->> 'number' DESC OFFSET v_spec.pick + CASE WHEN v_hi AND v_spec.skey = 'now' THEN 2 ELSE 0 END
      LIMIT 1;
    END IF;
    CONTINUE WHEN v_unit IS NULL;
    v_user := (v_unit -> 'primary' ->> 'userId')::uuid;
    SELECT array_agg(o.membership_id ORDER BY o.membership_id) INTO v_members
    FROM public.unit_occupants AS o
    WHERE o.society_id = v_s AND o.unit_id = (v_unit ->> 'id')::uuid AND o.status = 'active';
    v_created := private.demo_v2_at(v_r, v_spec.created_ago, '21:30');
    INSERT INTO public.away_schedules (
      society_id, unit_id, repeat_kind, status, original_membership_ids, created_at, created_by,
      cancelled_at, cancelled_by, ended_at, version, client_request_id, request_id, drafted_at
    ) VALUES (
      v_s, (v_unit ->> 'id')::uuid, v_spec.repeat_kind, v_spec.status, v_members, v_created,
      v_user,
      CASE WHEN v_spec.status = 'cancelled' THEN private.demo_v2_at(v_r, 21, '08:10') END,
      CASE WHEN v_spec.status = 'cancelled' THEN v_user END,
      CASE WHEN v_spec.status = 'ended'
        THEN private.demo_v2_at(v_r, v_spec.start_ago - v_spec.length_days, '19:45') END,
      CASE WHEN v_spec.status IN ('ended', 'cancelled', 'active') THEN 2 ELSE 1 END,
      gen_random_uuid(), 'demo-seed:' || v_spec.skey,
      CASE WHEN v_spec.status = 'draft' THEN v_created END
    ) RETURNING id INTO v_sched;

    v_periods := '[]';
    FOR v_d IN 0 .. CASE WHEN v_spec.repeat_kind = 'weekly' THEN 3 ELSE 0 END LOOP
      v_start := private.demo_v2_at(v_r, v_spec.start_ago - v_d * 7, '06:00');
      v_end := private.demo_v2_at(v_r, v_spec.start_ago - v_d * 7 - v_spec.length_days, '20:00');
      v_status := CASE v_spec.status WHEN 'active' THEN 'active' WHEN 'ended' THEN 'ended'
        WHEN 'cancelled' THEN 'cancelled' ELSE 'scheduled' END;
      INSERT INTO public.away_periods (
        society_id, schedule_id, unit_id, starts_at, ends_at, status, version, state_changed_at
      ) VALUES (
        v_s, v_sched, (v_unit ->> 'id')::uuid, v_start, v_end, v_status,
        CASE WHEN v_status = 'scheduled' THEN 1 ELSE 2 END,
        CASE v_status WHEN 'active' THEN v_start WHEN 'ended' THEN v_end
          WHEN 'cancelled' THEN private.demo_v2_at(v_r, 21, '08:10') ELSE v_created END
      ) RETURNING id INTO v_period;
      v_periods := v_periods || pg_catalog.jsonb_build_array(
        pg_catalog.jsonb_build_object('startsAt', v_start, 'endsAt', v_end)
      );
    END LOOP;

    IF v_spec.status <> 'draft' THEN
      INSERT INTO public.away_schedule_reviews (
        society_id, unit_id, schedule_id, review_purpose,
        preview_fingerprint, periods, source_versions,
        confirmed_nobody_home, reviewed_at, reviewed_by,
        client_request_id, request_id
      ) VALUES (
        v_s, (v_unit ->> 'id')::uuid, v_sched,
        CASE WHEN v_spec.skey = 'now' THEN 'start_now' ELSE 'new' END,
        md5(v_sched::text || v_periods::text), v_periods,
        pg_catalog.jsonb_build_object('staff_links', 1),
        true, v_created, v_user, gen_random_uuid(),
        'demo-seed:away-review:' || v_spec.skey
      );
    END IF;
    PERFORM private.demo_v2_audit(
      v_s, v_user, 'resident',
      CASE WHEN v_spec.status = 'draft' THEN 'away.schedule.save' ELSE 'away.schedule.reviewed_save' END,
      'away_schedule', v_sched::text, v_created,
      pg_catalog.jsonb_build_object('unitId', v_unit ->> 'id', 'periods', v_periods)
    );
    IF v_spec.status IN ('active', 'ended') THEN
      INSERT INTO public.away_actions (
        society_id, schedule_id, unit_id, action, actor_id, occurred_at, request_id
      ) VALUES (
        v_s, v_sched, (v_unit ->> 'id')::uuid, 'started', NULL,
        private.demo_v2_at(v_r, v_spec.start_ago, '06:00'), 'demo-seed:started'
      );
    END IF;
    IF v_spec.status = 'ended' THEN
      INSERT INTO public.away_actions (
        society_id, schedule_id, unit_id, action, actor_id, occurred_at, request_id
      ) VALUES (
        v_s, v_sched, (v_unit ->> 'id')::uuid, 'returned', v_user,
        private.demo_v2_at(v_r, v_spec.start_ago - v_spec.length_days, '19:45'),
        'demo-seed:returned'
      );
      PERFORM private.demo_v2_audit(
        v_s, v_user, 'resident', 'away.flat.return', 'away_schedule', v_sched::text,
        private.demo_v2_at(v_r, v_spec.start_ago - v_spec.length_days, '19:45'),
        pg_catalog.jsonb_build_object('unitId', v_unit ->> 'id')
      );
    ELSIF v_spec.status = 'cancelled' THEN
      INSERT INTO public.away_actions (
        society_id, schedule_id, unit_id, action, actor_id, occurred_at, request_id
      ) VALUES (
        v_s, v_sched, (v_unit ->> 'id')::uuid, 'cancelled', v_user,
        private.demo_v2_at(v_r, 21, '08:10'), 'demo-seed:cancelled'
      );
      PERFORM private.demo_v2_audit(
        v_s, v_user, 'resident', 'away.schedule.edit', 'away_schedule', v_sched::text,
        private.demo_v2_at(v_r, 21, '08:10'),
        pg_catalog.jsonb_build_object('unitId', v_unit ->> 'id', 'status', 'cancelled')
      );
    END IF;

    IF v_spec.skey = 'now' THEN
      INSERT INTO public.away_source_decisions (
        society_id, unit_id, schedule_id, source_kind, source_id, decision,
        starts_at, ends_at, active, reviewed_by, client_request_id,
        request_id, created_at
      ) VALUES (
        v_s, (v_unit ->> 'id')::uuid, v_sched, 'module', NULL, 'allowed',
        v_start, v_end, true, v_user, gen_random_uuid(),
        'demo-seed:away-source:module', v_created
      );
      -- Helper instructions, only for helpers with an active link to this flat.
      FOR v_link IN
        SELECT l.staff_id, row_number() OVER (ORDER BY l.staff_id) AS n
        FROM public.staff_unit_links AS l
        WHERE l.society_id = v_s AND l.unit_id = (v_unit ->> 'id')::uuid AND l.status = 'active'
        LIMIT 3
      LOOP
        FOR v_d IN 1 .. 3 LOOP
          v_start := private.demo_v2_at(v_r, 2 - v_d, '08:00') + (v_link.n - 1) * interval '3 hours';
          INSERT INTO public.away_visits (
            society_id, schedule_id, period_id, unit_id, visit_kind, target_staff_id, starts_at,
            ends_at, status, created_at, created_by, replied_at, consumed_at, version,
            client_request_id, request_id, early_minutes, agreement_confirmed
          ) VALUES (
            v_s, v_sched, v_period, (v_unit ->> 'id')::uuid, 'helper', v_link.staff_id, v_start,
            v_start + interval '90 minutes',
            CASE v_d WHEN 1 THEN 'consumed' WHEN 2 THEN 'accepted' ELSE 'pending' END,
            v_created + interval '5 minutes', v_user,
            CASE WHEN v_d < 3 THEN v_created + interval '6 minutes' END,
            CASE WHEN v_d = 1 THEN v_start + interval '2 minutes' END,
            CASE WHEN v_d = 3 THEN 1 ELSE 2 END, gen_random_uuid(), 'demo-seed',
            CASE WHEN v_d = 2 THEN 5 ELSE 0 END, true
          ) RETURNING id INTO v_visit;
          IF v_d = 2 THEN
            INSERT INTO public.away_helper_requests (
              society_id, visit_id, staff_id, unit_id, guard_id, requested_at, expires_at, status,
              replied_at, replied_by, request_id, allow_expires_at
            ) VALUES (
              v_s, v_visit, v_link.staff_id, (v_unit ->> 'id')::uuid,
              (p_ctx -> 'guards' -> 0 ->> 'rosterId')::uuid, v_start - interval '5 minutes',
              v_start - interval '2 minutes', 'allow_once', v_start - interval '4 minutes', v_user,
              'demo-seed', v_start + interval '10 minutes'
            );
          END IF;
        END LOOP;
      END LOOP;
    ELSIF v_spec.skey = 'trip' THEN
      -- The neighbour across the corridor is asked to keep an eye on the flat.
      SELECT u INTO v_neighbour FROM pg_catalog.jsonb_array_elements(p_ctx -> 'units') AS u
      WHERE u ->> 'occupancy' <> 'vacant' AND u ->> 'block' = v_unit ->> 'block'
        AND u ->> 'floor' = v_unit ->> 'floor' AND u ->> 'number' <> v_unit ->> 'number'
      ORDER BY u ->> 'number' LIMIT 1;
      IF v_neighbour IS NOT NULL THEN
        INSERT INTO public.away_invitations (
          society_id, token_hash, recipient_membership_id, status, created_at, expires_at,
          created_by, request_id, invitation_kind, unit_id, schedule_id, period_id, starts_at,
          ends_at, client_request_id, version, state_changed_at
        ) VALUES (
          v_s, private.demo_v2_residents_hash('away-invite:' || v_sched::text),
          (v_neighbour -> 'primary' ->> 'membershipId')::uuid, 'invited', v_created,
          private.demo_v2_at(v_r, -11, '23:59'), v_user, 'demo-seed', 'neighbour',
          (v_unit ->> 'id')::uuid, v_sched, v_period, v_start, v_end, gen_random_uuid(), 1,
          v_created
        );
      END IF;
    END IF;
  END LOOP;
END;
$$;
REVOKE ALL ON FUNCTION private.demo_v2_residents_away(jsonb, date)
  FROM PUBLIC, anon, authenticated, service_role;

-- Privacy cases, a society-copy exit pack for a new managing agent, export drills and
-- preservation holds on gate records (only when another group has seeded the source rows).
CREATE FUNCTION private.demo_v2_residents_privacy(p_ctx jsonb, p_reset_day date)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
#variable_conflict use_variable
DECLARE
  v_s uuid := (p_ctx ->> 'societyId')::uuid;
  v_hi boolean := p_ctx ->> 'slug' = 'gulmohar';
  v_adm uuid := (p_ctx -> 'admin' ->> 'userId')::uuid;
  v_r date := p_reset_day;
  v_units jsonb;
  v_unit jsonb;
  v_case uuid;
  v_com jsonb;
  v_req uuid;
  v_rel uuid;
  v_item uuid;
  v_spec record;
  v_at timestamptz;
  v_n integer;
  v_manifest jsonb;
  v_files integer;
  v_bytes bigint;
  v_src record;
BEGIN
  -- Resident households that are not committee seats, for case requesters and consents.
  SELECT pg_catalog.jsonb_agg(u ORDER BY u ->> 'number') INTO v_units
  FROM pg_catalog.jsonb_array_elements(p_ctx -> 'units') AS u
  WHERE u ->> 'occupancy' IN ('owner', 'tenant') AND u -> 'primary' IS NOT NULL
    AND u -> 'primary' <> 'null'::jsonb
    AND NOT EXISTS (
      SELECT 1 FROM pg_catalog.jsonb_array_elements(p_ctx -> 'committee') AS c
      WHERE c ->> 'unitNumber' = u ->> 'number'
    );

  -- Personal-data cases.
  v_unit := v_units -> 3;
  PERFORM private.demo_v2_residents_case(
    v_s, (v_unit -> 'primary' ->> 'userId')::uuid, 'resident', 'personal_export', 'all', 'account',
    CASE WHEN v_hi THEN 'होम लोन बैंक के लिए मेरे सभी भुगतान और सदस्यता रिकॉर्ड की प्रति चाहिए।'
      ELSE 'Please share a copy of everything the society app holds about me and my family.' END,
    '{"profile": true, "payments": true, "visitors": true}', 'submitted', NULL,
    private.demo_v2_at(v_r, 2, '22:15'), NULL
  );
  v_unit := v_units -> 7;
  PERFORM private.demo_v2_residents_case(
    v_s, (v_unit -> 'primary' ->> 'userId')::uuid, 'resident', 'personal_export', 'all', 'accuracy',
    CASE WHEN v_hi THEN 'मेरे नाम पर दर्ज जानकारी जाँचनी है, कुछ गलत लग रही है।'
      ELSE 'Want to check what is stored against my name; the gate keeps showing an old phone number.' END,
    '{"profile": true, "payments": false, "visitors": true}', 'resolved', 'delivered',
    private.demo_v2_at(v_r, 41, '09:40'), v_adm, private.demo_v2_at(v_r, 34, '17:05'),
    CASE WHEN v_hi THEN 'प्रति ईमेल से भेजी गई।' ELSE 'Export emailed as a password-protected file.' END
  );

  IF NOT v_hi THEN
    v_unit := v_units -> 11;
    PERFORM private.demo_v2_residents_case(
      v_s, (v_unit -> 'primary' ->> 'userId')::uuid, 'resident', 'erasure', 'relationship',
      'privacy',
      'My father moved back to Chennai; please remove his name and photo from our household.',
      '{"household_member": true}', 'reviewing', NULL, private.demo_v2_at(v_r, 9, '19:20'), v_adm
    );
    v_unit := v_units -> 15;
    PERFORM private.demo_v2_residents_case(
      v_s, (v_unit -> 'primary' ->> 'userId')::uuid, 'resident', 'erasure', 'vehicle', 'accuracy',
      'Old scooter KA 05 HQ 2290 was sold last year; please delete it from the register.',
      '{"vehicle": true}', 'closed', 'withdrawn', private.demo_v2_at(v_r, 52, '08:30'), NULL,
      private.demo_v2_at(v_r, 50, '12:00'), 'Resident deactivated the vehicle themselves.'
    );

    -- The admin's own Directory request cannot be reviewed by the admin, so a committee
    -- member is nominated: one invitation is still open, the other was accepted.
    FOR v_n IN 0 .. 1 LOOP
      v_com := p_ctx -> 'committee' -> v_n;
      CONTINUE WHEN v_com IS NULL OR (v_com ->> 'userId')::uuid = v_adm;
      v_at := private.demo_v2_at(v_r, 4 + v_n * 20, '11:00');
      v_case := private.demo_v2_residents_case(
        v_s, v_adm, 'resident', 'directory_protection', 'identity', 'safety',
        CASE WHEN v_n = 0 THEN 'Please hide my flat number from the resident directory for a while.'
          ELSE 'Hide my mobile number and vehicle from the directory search.' END,
        '{"identity": true}', 'awaiting_nominee', NULL, v_at, NULL
      );
      INSERT INTO public.privacy_case_nominations (
        society_id, case_id, nominee_membership_id, nominee_id, status, invited_at, accepted_at,
        version, client_request_id, created_at, created_by
      ) VALUES (
        v_s, v_case, (v_com ->> 'membershipId')::uuid, (v_com ->> 'userId')::uuid,
        CASE WHEN v_n = 0 THEN 'invited' ELSE 'accepted' END, v_at + interval '5 minutes',
        CASE WHEN v_n = 1 THEN v_at + interval '1 day' END, 1 + v_n, gen_random_uuid(),
        v_at + interval '5 minutes', v_adm
      );
      INSERT INTO public.privacy_case_events (
        society_id, case_id, event_kind, actor_id, actor_role, detail, created_at, request_id
      ) VALUES (
        v_s, v_case, 'nomination_opened', v_adm, 'resident',
        pg_catalog.jsonb_build_object('nominee_id', v_com ->> 'userId'), v_at + interval '5 minutes',
        'demo-seed:' || gen_random_uuid()::text
      );
      IF v_n = 1 THEN
        INSERT INTO public.privacy_case_events (
          society_id, case_id, event_kind, actor_id, actor_role, detail, created_at, request_id
        ) VALUES (
          v_s, v_case, 'nomination_accepted', (v_com ->> 'userId')::uuid, 'committee',
          '{"accepted": true}', v_at + interval '1 day', 'demo-seed:' || gen_random_uuid()::text
        );
        PERFORM private.demo_v2_act_as((v_com ->> 'userId')::uuid);
        UPDATE public.privacy_cases
        SET status = 'reviewing', assigned_reviewer_id = (v_com ->> 'userId')::uuid,
          version = version + 1
        WHERE society_id = v_s AND id = v_case;
        PERFORM private.demo_v2_act_as_service();
      END IF;
    END LOOP;
  END IF;

  -- Society-copy exit packs prepared by the admin as custodian.
  FOR v_spec IN SELECT * FROM (VALUES
    ('acknowledged', 78, false), ('revoked', 30, false), ('incomplete', 6, false),
    ('draft', 1, true)
  ) AS spec(status, ago, both_societies)
  LOOP
    CONTINUE WHEN v_hi AND NOT v_spec.both_societies;
    v_at := private.demo_v2_at(v_r, v_spec.ago, '15:30');
    INSERT INTO public.exit_requests (
      society_id, custodian_id, recipient_name, destination, scope, cutoff_on,
      identity_confirmed_at, authority_reference, status, version, client_request_id, created_at,
      created_by, updated_at, updated_by
    ) VALUES (
      v_s, v_adm,
      CASE WHEN v_hi THEN 'सह्याद्री सोसाइटी सेवा' WHEN v_spec.status = 'acknowledged'
        THEN 'Nandi Hills Chartered Accountants' ELSE 'Kaveri Estate Services LLP' END,
      CASE WHEN v_hi THEN 'sftp://handover.sahyadri-seva.example/gulmohar'
        WHEN v_spec.status = 'acknowledged' THEN 'sftp://audit.nandihills-ca.example/green-meadows'
        ELSE 'sftp://transfer.kaveri-estate.example/green-meadows' END,
      CASE WHEN v_spec.status = 'acknowledged' THEN '{"books": true, "balances": true, "documents": false}'::jsonb
        ELSE '{"books": true, "balances": true, "occupancy": true, "documents": true}'::jsonb END,
      (v_at AT TIME ZONE 'Asia/Kolkata')::date - 1, v_at,
      CASE WHEN v_hi THEN 'प्रबंध समिति प्रस्ताव 2026/09'
        WHEN v_spec.status = 'acknowledged' THEN 'MC resolution 2026/11 - statutory audit FY 2025-26'
        ELSE 'MC resolution 2026/14 - managing agent changeover' END,
      v_spec.status, CASE v_spec.status WHEN 'draft' THEN 1 WHEN 'incomplete' THEN 2 ELSE 4 END,
      gen_random_uuid(), v_at, v_adm, v_at + interval '2 days', v_adm
    ) RETURNING id INTO v_req;
    PERFORM private.demo_v2_audit(
      v_s, v_adm, 'admin', 'privacy.exit_scope.save', 'exit_request', v_req::text, v_at,
      pg_catalog.jsonb_build_object('cutoff_on', (v_at AT TIME ZONE 'Asia/Kolkata')::date - 1)
    );
    CONTINUE WHEN v_spec.status = 'draft';

    -- Inventory: ready items with checksums, plus a missing and an excluded one when incomplete.
    v_at := v_at + interval '1 day';
    INSERT INTO public.exit_inventory_events (
      society_id, exit_request_id, event_kind, detail, actor_id, created_at, request_id
    ) VALUES (v_s, v_req, 'prepared', '{}', v_adm, v_at, 'demo-seed:' || gen_random_uuid()::text);
    FOR v_src IN SELECT * FROM (VALUES
      ('books', 'Books of account FY 2025-26', 1, 4180000::bigint, 'ready', NULL::text),
      ('balances', 'Member balances at cutoff', 2, 286000, 'ready', NULL),
      ('membership', 'Member and occupancy register', 3, 512000, 'ready', NULL),
      ('register', 'Share certificate register', 4, 940000, 'ready', NULL),
      ('contract', 'Lift AMC agreement (signed copy)', 5, NULL, 'missing',
        'Signed copy not found in the office file; vendor asked to resend.'),
      ('asset', 'CCTV recordings', 6, NULL, 'excluded',
        'Footage is personal data of visitors and is outside the agreed scope.')
    ) AS src(kind, title, ord, bytes, state, reason)
    LOOP
      CONTINUE WHEN v_src.state <> 'ready' AND v_spec.status <> 'incomplete';
      CONTINUE WHEN v_src.ord > 3 AND v_spec.status = 'acknowledged';
      INSERT INTO public.exit_items (
        society_id, exit_request_id, source_kind, source_id, source_version, source_name, bucket,
        object_path, byte_count, checksum, inclusion_state, exclusion_reason, verified_at, version,
        client_request_id, created_at, created_by, updated_at, updated_by
      ) VALUES (
        v_s, v_req, v_src.kind, v_s, 'v' || (v_r - v_spec.ago)::text, v_src.title,
        CASE WHEN v_src.state = 'ready' THEN 'society-exports' END,
        CASE WHEN v_src.state = 'ready'
          THEN v_s::text || '/exit/' || v_req::text || '/' || v_src.kind || '.zip' END,
        v_src.bytes,
        CASE WHEN v_src.state = 'ready'
          THEN private.demo_v2_residents_hash(v_req::text || v_src.kind) END,
        v_src.state, v_src.reason,
        CASE WHEN v_src.state = 'ready' THEN v_at + v_src.ord * interval '3 minutes' END,
        1, gen_random_uuid(), v_at, v_adm, v_at, v_adm
      ) RETURNING id INTO v_item;
      INSERT INTO public.exit_inventory_events (
        society_id, exit_request_id, item_id, event_kind, detail, actor_id, created_at, request_id
      ) VALUES (
        v_s, v_req, v_item,
        CASE v_src.state WHEN 'ready' THEN 'verified' ELSE v_src.state END,
        pg_catalog.jsonb_build_object('sourceKind', v_src.kind), v_adm,
        v_at + v_src.ord * interval '3 minutes', 'demo-seed:' || gen_random_uuid()::text
      );
    END LOOP;

    IF v_spec.status = 'incomplete' THEN
      -- Two residents were asked whether their contact details may travel with the pack.
      FOR v_n IN 0 .. 1 LOOP
        v_unit := v_units -> (20 + v_n * 4);
        CONTINUE WHEN v_unit IS NULL;
        INSERT INTO public.exit_contact_consents (
          society_id, exit_request_id, subject_membership_id, subject_id, consent_name,
          consent_unit, consent_phone, consent_email, status, granted_at, withdrawn_at, version,
          client_request_id
        ) VALUES (
          v_s, v_req, (v_unit -> 'primary' ->> 'membershipId')::uuid,
          (v_unit -> 'primary' ->> 'userId')::uuid, true, true, v_n = 0, v_n = 0,
          CASE WHEN v_n = 0 THEN 'active' ELSE 'withdrawn' END, v_at + interval '4 hours',
          CASE WHEN v_n = 1 THEN v_at + interval '30 hours' END, 1 + v_n, gen_random_uuid()
        );
        PERFORM private.demo_v2_audit(
          v_s, (v_unit -> 'primary' ->> 'userId')::uuid, 'resident',
          'privacy.exit_contact.consent', 'exit_request', v_req::text, v_at + interval '4 hours',
          pg_catalog.jsonb_build_object('active', v_n = 0)
        );
      END LOOP;
      CONTINUE;
    END IF;

    SELECT
      pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
        'itemId', i.id, 'sourceVersion', i.source_version, 'checksum', i.checksum,
        'inclusionState', i.inclusion_state, 'bucket', i.bucket, 'path', i.object_path,
        'byteCount', i.byte_count::text, 'partNumber', 1
      ) ORDER BY i.source_kind),
      count(*)::integer, sum(i.byte_count)::bigint
    INTO v_manifest, v_files, v_bytes
    FROM public.exit_items AS i
    WHERE i.society_id = v_s AND i.exit_request_id = v_req AND i.inclusion_state = 'ready';
    v_at := v_at + interval '1 day';
    INSERT INTO public.exit_releases (
      society_id, exit_request_id, recipient_name, destination_confirmed, encrypted_destination,
      manifest, part_count, file_count, byte_count, status, released_at, released_by, expires_at,
      revoked_at, revoked_by, version, request_id
    ) SELECT
      v_s, v_req, r.recipient_name, true, r.destination, v_manifest, 1, v_files, v_bytes,
      v_spec.status, v_at, v_adm, v_at + interval '7 days',
      CASE WHEN v_spec.status = 'revoked' THEN v_at + interval '2 days' END,
      CASE WHEN v_spec.status = 'revoked' THEN v_adm END, 2, 'demo-seed:' || gen_random_uuid()::text
    FROM public.exit_requests AS r WHERE r.society_id = v_s AND r.id = v_req
    RETURNING id INTO v_rel;
    PERFORM private.demo_v2_audit(
      v_s, v_adm, 'admin', 'privacy.exit_release.create', 'exit_release', v_rel::text, v_at,
      pg_catalog.jsonb_build_object('part_count', 1, 'file_count', v_files, 'byte_count', v_bytes)
    );
    IF v_spec.status = 'revoked' THEN
      PERFORM private.demo_v2_audit(
        v_s, v_adm, 'admin', 'privacy.exit_release.revoke', 'exit_release', v_rel::text,
        v_at + interval '2 days', '{}'::jsonb, NULL,
        'Managing agent changeover postponed by the committee.'
      );
    ELSE
      INSERT INTO public.exit_receipts (
        society_id, exit_release_id, verification_outcome, part_count, file_count,
        checksum_matches, acknowledgement_text, acknowledged_at, acknowledged_by, request_id
      ) VALUES (
        v_s, v_rel, 'verified', 1, v_files, v_files,
        'Received one encrypted part; all checksums match the manifest. - Nandi Hills CA',
        v_at + interval '3 days', v_adm, 'demo-seed:' || gen_random_uuid()::text
      );
      PERFORM private.demo_v2_audit(
        v_s, v_adm, 'admin', 'privacy.exit_receipt.record', 'exit_release', v_rel::text,
        v_at + interval '3 days', '{"outcome": "verified"}'::jsonb
      );
    END IF;
  END LOOP;

  -- Restore drills with synthetic data: monthly checks, one failed quarterly run.
  INSERT INTO public.exit_drills (
    society_id, trigger_kind, synthetic_item_count, synthetic_original_bytes,
    synthetic_saved_bytes, outcome, discrepancy, completed_at, completed_by, request_id
  )
  SELECT v_s, d.kind, d.items, d.bytes, d.saved, d.outcome, d.note,
    private.demo_v2_at(v_r, d.ago, '16:00'), v_adm, 'demo-seed:drill:' || d.ago
  FROM (VALUES
    ('monthly_reference', 12, 2400000::bigint, 2400000::bigint, 'passed', NULL::text, 95, true),
    ('monthly_reference', 12, 2410000, 2410000, 'passed', NULL, 65, true),
    ('quarterly', 40, 9800000, 9620000, 'failed',
      'Two synthetic receipts were missing from the restored copy; rerun after the storage fix.',
      48, false),
    ('quarterly', 40, 9800000, 9800000, 'passed', NULL, 44, false),
    ('monthly_reference', 12, 2430000, 2430000, 'passed', NULL, 35, true)
  ) AS d(kind, items, bytes, saved, outcome, note, ago, both_societies)
  WHERE NOT v_hi OR d.both_societies;

  -- Preservation holds, only on gate records another group has already created.
  v_n := 0;
  FOR v_src IN
    (SELECT 'visitor_entry' AS kind, e.id FROM public.visitor_entries AS e
      WHERE e.society_id = v_s ORDER BY e.id LIMIT 1)
    UNION ALL
    (SELECT 'delivery_entry', e.id FROM public.delivery_entries AS e
      WHERE e.society_id = v_s ORDER BY e.id LIMIT 1)
    UNION ALL
    (SELECT 'staff_attendance', e.id FROM public.staff_attendance AS e
      WHERE e.society_id = v_s AND e.checked_out_at IS NOT NULL ORDER BY e.id LIMIT 1)
  LOOP
    v_n := v_n + 1;
    v_at := private.demo_v2_at(v_r, 10 * v_n, '12:20');
    INSERT INTO public.preservation_holds (
      society_id, source_kind, source_id, reason, starts_on, ends_on, status, version,
      client_request_id, created_at, created_by, updated_at, updated_by, released_at, released_by
    ) VALUES (
      v_s, v_src.kind, v_src.id,
      CASE WHEN v_hi THEN 'शिकायत की जाँच पूरी होने तक रिकॉर्ड सुरक्षित रखें।'
        ELSE 'Keep this record until the committee closes the complaint about this entry.' END,
      v_r - 10 * v_n, v_r - 10 * v_n + 60,
      CASE WHEN v_n = 3 THEN 'released' ELSE 'active' END, CASE WHEN v_n = 3 THEN 2 ELSE 1 END,
      gen_random_uuid(), v_at, v_adm, v_at, v_adm,
      CASE WHEN v_n = 3 THEN v_at + interval '12 days' END, CASE WHEN v_n = 3 THEN v_adm END
    ) RETURNING id INTO v_item;
    INSERT INTO public.preservation_events (
      society_id, hold_id, action, next_end_date, actor_id, created_at, request_id
    ) VALUES (
      v_s, v_item, 'created', v_r - 10 * v_n + 60, v_adm, v_at,
      'demo-seed:' || gen_random_uuid()::text
    );
    IF v_n = 3 THEN
      INSERT INTO public.preservation_events (
        society_id, hold_id, action, previous_end_date, actor_id, created_at, request_id
      ) VALUES (
        v_s, v_item, 'released', v_r - 10 * v_n + 60, v_adm, v_at + interval '12 days',
        'demo-seed:' || gen_random_uuid()::text
      );
    END IF;
    PERFORM private.demo_v2_audit(
      v_s, v_adm, 'admin', 'privacy.preservation_hold.create', 'preservation_hold', v_item::text,
      v_at, pg_catalog.jsonb_build_object(
        'source_kind', v_src.kind, 'source_id', v_src.id, 'ends_on', v_r - 10 * v_n + 60
      )
    );
  END LOOP;
END;
$$;
REVOKE ALL ON FUNCTION private.demo_v2_residents_privacy(jsonb, date)
  FROM PUBLIC, anon, authenticated, service_role;

-- Personal preferences a few people have customised, society quick-action defaults and the
-- committee's analytics picks.
CREATE FUNCTION private.demo_v2_residents_prefs(p_ctx jsonb, p_reset_day date)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
#variable_conflict use_variable
DECLARE
  v_s uuid := (p_ctx ->> 'societyId')::uuid;
  v_adm uuid := (p_ctx -> 'admin' ->> 'userId')::uuid;
  v_r date := p_reset_day;
  v_staff boolean := private.module_enabled((p_ctx ->> 'societyId')::uuid, 'staff');
  v_unit jsonb;
  v_com jsonb;
  v_n integer := 0;
  v_keys text[];
BEGIN
  -- Residents whose helpers come daily mute helper-visit pushes but keep access alerts.
  FOR v_unit IN
    SELECT u FROM pg_catalog.jsonb_array_elements(p_ctx -> 'units') AS u
    WHERE u ->> 'occupancy' IN ('owner', 'tenant') AND u -> 'primary' <> 'null'::jsonb
      AND NOT EXISTS (
        SELECT 1 FROM pg_catalog.jsonb_array_elements(p_ctx -> 'committee') AS c
        WHERE c ->> 'unitNumber' = u ->> 'number'
      )
    ORDER BY u ->> 'number' OFFSET 1 LIMIT 5
  LOOP
    v_n := v_n + 1;
    IF v_staff THEN
      INSERT INTO public.notification_topic_preferences (
        society_id, user_id, topic, push_enabled, created_at, updated_at
      ) VALUES
        (v_s, (v_unit -> 'primary' ->> 'userId')::uuid, 'staff_helper_visit', false,
          private.demo_v2_at(v_r, 20 + v_n, '21:00'), private.demo_v2_at(v_r, 20 + v_n, '21:00')),
        (v_s, (v_unit -> 'primary' ->> 'userId')::uuid, 'staff_helper_access', true,
          private.demo_v2_at(v_r, 20 + v_n, '21:00'), private.demo_v2_at(v_r, 20 + v_n, '21:00'));
    END IF;
    INSERT INTO public.person_workspace_preferences (
      user_id, society_id, starting_place, resident_graph_mode, updated_at, quick_action_pins,
      resident_unit_id, resident_all_flats
    ) VALUES (
      (v_unit -> 'primary' ->> 'userId')::uuid, v_s,
      CASE WHEN v_n % 2 = 0 THEN 'last_used' ELSE 'home' END,
      CASE WHEN v_n % 2 = 0 THEN 'water' ELSE 'bills' END,
      private.demo_v2_at(v_r, 10 + v_n, '08:15'),
      CASE v_n % 3
        WHEN 0 THEN ARRAY['visitor.preapprove', 'billing.payment', 'request.create']
        WHEN 1 THEN ARRAY['billing.payment', 'billing.view', 'household.view']
        ELSE NULL END,
      (v_unit ->> 'id')::uuid, false
    );
  END LOOP;

  -- Committee members land on their work view; the admin keeps attendance reviews quiet.
  FOR v_com IN SELECT c FROM pg_catalog.jsonb_array_elements(p_ctx -> 'committee') AS c LIMIT 2 LOOP
    INSERT INTO public.person_workspace_preferences (
      user_id, society_id, starting_place, resident_graph_mode, updated_at, quick_action_pins
    ) VALUES (
      (v_com ->> 'userId')::uuid, v_s, 'work', 'bills', private.demo_v2_at(v_r, 40, '10:00'),
      ARRAY['notice.create', 'request.review', 'meeting.view', 'billing.view']
    ) ON CONFLICT (user_id, society_id) DO NOTHING;
    INSERT INTO public.notification_topic_preferences (
      society_id, user_id, topic, push_enabled, created_at, updated_at
    ) VALUES (
      v_s, (v_com ->> 'userId')::uuid, 'inspection_recheck', true,
      private.demo_v2_at(v_r, 40, '10:00'), private.demo_v2_at(v_r, 40, '10:00')
    ) ON CONFLICT (society_id, user_id, topic) DO NOTHING;
  END LOOP;
  IF v_staff THEN
    INSERT INTO public.notification_topic_preferences (
      society_id, user_id, topic, push_enabled, created_at, updated_at
    ) VALUES
      (v_s, v_adm, 'staff_attendance_review', false, private.demo_v2_at(v_r, 55, '18:40'),
        private.demo_v2_at(v_r, 55, '18:40')),
      (v_s, v_adm, 'staff_verification_review', true, private.demo_v2_at(v_r, 55, '18:40'),
        private.demo_v2_at(v_r, 55, '18:40'))
    ON CONFLICT (society_id, user_id, topic) DO NOTHING;
  END IF;

  -- Society quick-action defaults are set by the platform developer, so updated_by stays empty.
  INSERT INTO public.workspace_quick_action_defaults (society_id, role, action_keys, updated_at)
  VALUES
    (v_s, 'guard', ARRAY['visitor.manage', 'delivery.manage', 'staff.entry', 'rounds.manage'],
      private.demo_v2_at(v_r, 120, '12:00')),
    (v_s, 'resident', ARRAY['visitor.preapprove', 'billing.payment', 'request.create',
      'household.view'], private.demo_v2_at(v_r, 120, '12:00'));

  -- Analytics is part of core; keep only metrics whose module is switched on.
  SELECT array_agg(k ORDER BY o) INTO v_keys
  FROM pg_catalog.unnest(ARRAY['billing.dues_ageing', 'billing.collection_trend',
    'expense.income_vs_expense', 'service_request.sla', 'visitor.trend', 'core.occupancy',
    'directory.vehicles', 'tenancy.moves']) WITH ORDINALITY AS key_row(k, o)
  WHERE split_part(k, '.', 1) = 'core' OR private.module_enabled(v_s, split_part(k, '.', 1));
  IF v_keys IS NOT NULL THEN
    INSERT INTO public.analytics_preferences (society_id, metric_keys, version, updated_by, updated_at)
    VALUES (v_s, v_keys, 1, v_adm, private.demo_v2_at(v_r, 90, '11:30'));
    PERFORM private.demo_v2_audit(
      v_s, v_adm, 'admin', 'analytics.settings_update', 'analytics', v_s::text,
      private.demo_v2_at(v_r, 90, '11:30'),
      pg_catalog.jsonb_build_object('metrics', pg_catalog.to_jsonb(v_keys), 'previous', NULL)
    );
  END IF;
END;
$$;
REVOKE ALL ON FUNCTION private.demo_v2_residents_prefs(jsonb, date)
  FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION private.demo_v2_residents(p_ctx jsonb, p_reset_day date)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_s uuid := (p_ctx ->> 'societyId')::uuid;
  v_people jsonb := '{}';
BEGIN
  PERFORM private.demo_v2_residents_core(p_ctx, p_reset_day);
  IF private.module_enabled(v_s, 'tenancy') THEN
    v_people := private.demo_v2_residents_people(p_ctx, p_reset_day);
    PERFORM private.demo_v2_residents_tenancy(p_ctx, p_reset_day, v_people);
  END IF;
  IF private.module_enabled(v_s, 'directory') THEN
    PERFORM private.demo_v2_residents_directory(p_ctx, p_reset_day);
  END IF;
  IF private.module_enabled(v_s, 'parking') THEN
    PERFORM private.demo_v2_residents_parking(p_ctx, p_reset_day);
  END IF;
  PERFORM private.demo_v2_residents_away(p_ctx, p_reset_day);
  PERFORM private.demo_v2_residents_privacy(p_ctx, p_reset_day);
  PERFORM private.demo_v2_residents_prefs(p_ctx, p_reset_day);
  PERFORM private.demo_v2_act_as_service();
END;
$$;
REVOKE ALL ON FUNCTION private.demo_v2_residents(jsonb, date)
  FROM PUBLIC, anon, authenticated, service_role;
