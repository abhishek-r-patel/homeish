-- Add P81 custody checks, dated resolutions, handover completion and receipts.

ALTER TABLE public.committee_transfer_revisions
  DROP CONSTRAINT committee_transfer_revisions_action_check,
  ADD CONSTRAINT committee_transfer_revisions_action_check CHECK (
    action IN (
      'opened',
      'inventory_saved',
      'inventory_prepared',
      'circulated',
      'party_replied',
      'gap_opened',
      'gap_resolved',
      'completed',
      'receipt_issued',
      'receipt_amended',
      'release_prepared',
      'release_revoked'
    )
  );

CREATE TABLE public.committee_custody_checks (
  id uuid PRIMARY KEY DEFAULT extensions.gen_random_uuid(),
  society_id uuid NOT NULL,
  appointment_id uuid NOT NULL,
  transfer_id uuid,
  period_key text NOT NULL
    CHECK (
      period_key = btrim(period_key)
      AND char_length(period_key) BETWEEN 1 AND 40
    ),
  item_scope text NOT NULL
    CHECK (
      item_scope IN (
        'keys',
        'devices',
        'accounts',
        'mandates',
        'exceptions',
        'combined'
      )
    ),
  checked_on date NOT NULL,
  due_on date NOT NULL,
  status text NOT NULL
    CHECK (status IN ('pending', 'pending_review', 'checked', 'missing'))
    DEFAULT 'pending',
  finding text
    CHECK (
      finding IS NULL
      OR (finding = btrim(finding) AND char_length(finding) BETWEEN 5 AND 1000)
    ),
  review_request_id uuid,
  recorded_at timestamptz,
  recorded_by uuid REFERENCES public.profiles (id) ON DELETE RESTRICT,
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  client_request_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  created_by uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_by uuid REFERENCES public.profiles (id) ON DELETE RESTRICT,
  CONSTRAINT committee_custody_checks_appointment_fkey
    FOREIGN KEY (society_id, appointment_id)
    REFERENCES public.committee_appointments (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT committee_custody_checks_transfer_fkey
    FOREIGN KEY (society_id, transfer_id)
    REFERENCES public.committee_transfers (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT committee_custody_checks_review_fkey
    FOREIGN KEY (society_id, review_request_id)
    REFERENCES public.committee_review_requests (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT committee_custody_checks_record_check
    CHECK (
      (status = 'pending' AND finding IS NULL AND recorded_at IS NULL
        AND recorded_by IS NULL)
      OR (status <> 'pending' AND finding IS NOT NULL
        AND recorded_at IS NOT NULL AND recorded_by IS NOT NULL)
    ),
  CONSTRAINT committee_custody_checks_review_check
    CHECK (
      (status = 'pending_review' AND review_request_id IS NOT NULL)
      OR (status <> 'pending_review' AND review_request_id IS NULL)
    ),
  UNIQUE (society_id, appointment_id, period_key, item_scope),
  UNIQUE (society_id, created_by, client_request_id),
  UNIQUE (society_id, id)
);

CREATE INDEX committee_custody_checks_due_idx
  ON public.committee_custody_checks (society_id, due_on, status);

CREATE TABLE public.committee_transfer_receipt_counters (
  society_id uuid NOT NULL REFERENCES public.societies (id) ON DELETE RESTRICT,
  receipt_year integer NOT NULL CHECK (receipt_year BETWEEN 2000 AND 2200),
  last_number integer NOT NULL CHECK (last_number > 0),
  PRIMARY KEY (society_id, receipt_year)
);

CREATE TABLE public.committee_transfer_receipts (
  id uuid PRIMARY KEY DEFAULT extensions.gen_random_uuid(),
  society_id uuid NOT NULL,
  transfer_id uuid NOT NULL,
  receipt_number text NOT NULL
    CHECK (
      receipt_number = btrim(receipt_number)
      AND char_length(receipt_number) BETWEEN 1 AND 40
    ),
  receipt_year integer NOT NULL CHECK (receipt_year BETWEEN 2000 AND 2200),
  sequence_number integer NOT NULL CHECK (sequence_number > 0),
  inventory_version integer NOT NULL CHECK (inventory_version > 0),
  transfer_status text NOT NULL
    CHECK (
      transfer_status IN (
        'transferred',
        'transferred_with_exceptions',
        'resolved'
      )
    ),
  body jsonb NOT NULL CHECK (jsonb_typeof(body) = 'object'),
  supersedes_receipt_id uuid,
  issued_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  issued_by uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  client_request_id uuid NOT NULL,
  CONSTRAINT committee_transfer_receipts_transfer_fkey
    FOREIGN KEY (society_id, transfer_id)
    REFERENCES public.committee_transfers (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT committee_transfer_receipts_supersedes_fkey
    FOREIGN KEY (society_id, supersedes_receipt_id)
    REFERENCES public.committee_transfer_receipts (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT committee_transfer_receipts_supersedes_check
    CHECK (supersedes_receipt_id IS DISTINCT FROM id),
  UNIQUE (society_id, receipt_year, sequence_number),
  UNIQUE (society_id, receipt_number),
  UNIQUE (society_id, issued_by, client_request_id),
  UNIQUE (society_id, id)
);

CREATE INDEX committee_transfer_receipts_transfer_idx
  ON public.committee_transfer_receipts (
    society_id,
    transfer_id,
    issued_at DESC
  );

ALTER TABLE public.committee_custody_checks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.committee_transfer_receipt_counters ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.committee_transfer_receipts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE
  public.committee_custody_checks,
  public.committee_transfer_receipt_counters,
  public.committee_transfer_receipts
FROM PUBLIC, anon, authenticated, service_role;
CREATE POLICY committee_custody_checks_no_direct_access
  ON public.committee_custody_checks FOR ALL TO authenticated
  USING (false) WITH CHECK (false);
CREATE POLICY committee_transfer_receipt_counters_no_direct_access
  ON public.committee_transfer_receipt_counters FOR ALL TO authenticated
  USING (false) WITH CHECK (false);
CREATE POLICY committee_transfer_receipts_no_direct_access
  ON public.committee_transfer_receipts FOR ALL TO authenticated
  USING (false) WITH CHECK (false);

CREATE TRIGGER committee_custody_checks_set_updated_at
  BEFORE UPDATE ON public.committee_custody_checks
  FOR EACH ROW EXECUTE FUNCTION private.set_updated_at_and_actor();
CREATE TRIGGER committee_transfer_receipts_append_only
  BEFORE UPDATE OR DELETE ON public.committee_transfer_receipts
  FOR EACH ROW EXECUTE FUNCTION private.reject_append_only_mutation();
CREATE TRIGGER committee_transfer_receipts_no_truncate
  BEFORE TRUNCATE ON public.committee_transfer_receipts
  FOR EACH STATEMENT EXECUTE FUNCTION private.reject_append_only_mutation();
CREATE TRIGGER committee_transfer_receipt_counters_no_delete
  BEFORE DELETE ON public.committee_transfer_receipt_counters
  FOR EACH ROW EXECUTE FUNCTION private.reject_append_only_mutation();

CREATE FUNCTION private.committee_custody_review_apply()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  custody public.committee_custody_checks%ROWTYPE;
  decision jsonb;
  expected_version integer;
BEGIN
  IF NEW.kind <> 'custody' OR NEW.status NOT IN ('approved', 'rejected') THEN
    RETURN NEW;
  END IF;
  IF NEW.status = 'rejected' THEN
    SELECT * INTO custody
    FROM public.committee_custody_checks
    WHERE society_id = NEW.society_id
      AND id = NEW.target_id
    FOR UPDATE;
    IF FOUND THEN
      UPDATE public.committee_custody_checks
      SET
        status = 'pending',
        review_request_id = NULL,
        finding = NULL,
        recorded_at = NULL,
        recorded_by = NULL,
        version = version + 1,
        updated_by = NEW.reviewed_by
      WHERE society_id = NEW.society_id AND id = custody.id;
    END IF;
    RETURN NEW;
  END IF;

  decision := COALESCE(NEW.impact_snapshot -> 0, '{}'::jsonb);
  expected_version := (decision ->> 'version')::integer;
  SELECT * INTO custody
  FROM public.committee_custody_checks
  WHERE society_id = NEW.society_id
    AND id = NEW.target_id
  FOR UPDATE;
  IF NOT FOUND OR custody.version <> expected_version THEN
    RAISE EXCEPTION 'Custody check changed. Record a new review.'
      USING ERRCODE = '40001';
  END IF;
  UPDATE public.committee_custody_checks
  SET
    status = CASE WHEN decision ->> 'result' = 'checked' THEN 'checked' ELSE 'missing' END,
    review_request_id = NULL,
    recorded_by = NEW.reviewed_by,
    updated_by = NEW.reviewed_by,
    version = version + 1
  WHERE society_id = NEW.society_id AND id = custody.id;
  RETURN NEW;
END;
$$;

CREATE FUNCTION private.committee_exception_review_apply()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  gap public.committee_transfer_gaps%ROWTYPE;
  decision jsonb;
  expected_version integer;
BEGIN
  IF NEW.kind <> 'exception_close' OR NEW.status <> 'approved' THEN
    RETURN NEW;
  END IF;
  decision := COALESCE(NEW.impact_snapshot -> 0, '{}'::jsonb);
  expected_version := (decision ->> 'version')::integer;
  SELECT * INTO gap
  FROM public.committee_transfer_gaps
  WHERE society_id = NEW.society_id
    AND id = NEW.target_id
  FOR UPDATE;
  IF NOT FOUND OR gap.version <> expected_version OR gap.status <> 'open' THEN
    RAISE EXCEPTION 'Handover gap changed. Request a fresh review.'
      USING ERRCODE = '40001';
  END IF;
  UPDATE public.committee_transfer_gaps
  SET
    status = 'resolved',
    resolution_kind = decision ->> 'resolution_kind',
    resolution_note = decision ->> 'resolution_note',
    resolved_at = clock_timestamp(),
    resolved_by = NEW.reviewed_by,
    version = version + 1,
    updated_by = NEW.reviewed_by
  WHERE society_id = NEW.society_id AND id = gap.id;
  INSERT INTO public.committee_transfer_revisions (
    society_id,
    transfer_id,
    action,
    entity_type,
    entity_id,
    before,
    after,
    changed_by,
    request_id
  ) VALUES (
    NEW.society_id,
    gap.transfer_id,
    'gap_resolved',
    'section',
    gap.id::text,
    to_jsonb(gap),
    jsonb_build_object(
      'gap_id', gap.id,
      'resolution_kind', decision ->> 'resolution_kind',
      'review_request_id', NEW.id
    ),
    NEW.reviewed_by,
    NEW.client_request_id::text
  );
  UPDATE public.committee_transfers AS transfer
  SET
    status = 'resolved',
    version = transfer.version + 1,
    updated_by = NEW.reviewed_by
  WHERE transfer.society_id = NEW.society_id
    AND transfer.id = gap.transfer_id
    AND transfer.status = 'transferred_with_exceptions'
    AND NOT EXISTS (
      SELECT 1
      FROM public.committee_transfer_gaps AS open_gap
      WHERE open_gap.society_id = NEW.society_id
        AND open_gap.transfer_id = gap.transfer_id
        AND open_gap.status = 'open'
    );
  RETURN NEW;
END;
$$;

CREATE TRIGGER committee_custody_review_apply
  AFTER UPDATE OF status ON public.committee_review_requests
  FOR EACH ROW EXECUTE FUNCTION private.committee_custody_review_apply();
CREATE TRIGGER committee_exception_review_apply
  AFTER UPDATE OF status ON public.committee_review_requests
  FOR EACH ROW EXECUTE FUNCTION private.committee_exception_review_apply();

CREATE FUNCTION public.committee_party_confirm_access(
  p_society_id uuid,
  p_transfer_id uuid,
  p_party_id uuid,
  p_request_id text
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  party public.committee_transfer_parties%ROWTYPE;
BEGIN
  PERFORM private.core_toolkit_write_begin(
    p_society_id,
    ARRAY['admin', 'committee']::text[]
  );
  SELECT * INTO party
  FROM public.committee_transfer_parties
  WHERE society_id = p_society_id
    AND transfer_id = p_transfer_id
    AND id = p_party_id
  FOR UPDATE;
  IF NOT FOUND OR party.party_role NOT IN ('incoming', 'continuing') THEN
    RAISE EXCEPTION 'Only an incoming or continuing officer can confirm access.'
      USING ERRCODE = '22023';
  END IF;
  IF NOT EXISTS (
    SELECT 1
    FROM public.memberships
    WHERE society_id = p_society_id
      AND id = party.membership_id
      AND user_id = auth.uid()
      AND status = 'active'
      AND roles @> ARRAY[party.management_role]::text[]
      AND roles @> ARRAY['admin']::text[]
  ) THEN
    RAISE EXCEPTION 'Sign in with the incoming or continuing admin account first.'
      USING ERRCODE = '42501';
  END IF;
  UPDATE public.committee_transfer_parties
  SET
    access_confirmed_at = COALESCE(access_confirmed_at, clock_timestamp()),
    access_confirmed_by = COALESCE(access_confirmed_by, auth.uid())
  WHERE society_id = p_society_id AND id = party.id;
  PERFORM private.core_toolkit_audit(
    p_society_id,
    'committee_access_confirm',
    'committee_transfer_party',
    party.id::text,
    NULL,
    jsonb_build_object(
      'party_id', party.id,
      'confirmed_at', clock_timestamp()
    ),
    p_request_id
  );
  RETURN party.id;
END;
$$;

CREATE FUNCTION public.committee_transfer_complete(
  p_society_id uuid,
  p_transfer_id uuid,
  p_expected_version integer,
  p_request_id text
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  transfer_row public.committee_transfers%ROWTYPE;
  before_row jsonb;
  open_gaps integer;
  missing_replies integer;
  confirmed_admins integer;
BEGIN
  PERFORM private.core_toolkit_write_begin(p_society_id, ARRAY['admin']::text[]);
  SELECT * INTO transfer_row
  FROM public.committee_transfers
  WHERE society_id = p_society_id AND id = p_transfer_id
  FOR UPDATE;
  IF NOT FOUND OR transfer_row.status <> 'circulated'
    OR p_expected_version IS NULL
    OR transfer_row.version <> p_expected_version
  THEN
    RAISE EXCEPTION 'The handover changed. Refresh before completion.' USING ERRCODE = '40001';
  END IF;
  SELECT count(*) INTO missing_replies
  FROM public.committee_transfer_sections AS section
  CROSS JOIN public.committee_transfer_parties AS party
  LEFT JOIN public.committee_transfer_replies AS reply
    ON reply.society_id = section.society_id
    AND reply.transfer_id = section.transfer_id
    AND reply.section_id = section.id
    AND reply.party_id = party.id
    AND reply.section_version = section.version
  WHERE section.society_id = p_society_id
    AND section.transfer_id = transfer_row.id
    AND party.society_id = p_society_id
    AND party.transfer_id = transfer_row.id
    AND reply.id IS NULL;
  IF missing_replies > 0 THEN
    RAISE EXCEPTION 'Every named party must answer every section.'
      USING ERRCODE = '22023';
  END IF;
  SELECT count(*) INTO confirmed_admins
  FROM public.committee_transfer_parties AS party
  JOIN public.memberships AS membership
    ON membership.society_id = party.society_id
    AND membership.id = party.membership_id
  WHERE party.society_id = p_society_id
    AND party.transfer_id = transfer_row.id
    AND party.party_role IN ('incoming', 'continuing')
    AND party.access_confirmed_at IS NOT NULL
    AND membership.status = 'active'
    AND membership.roles @> ARRAY['admin']::text[];
  IF confirmed_admins = 0 THEN
    RAISE EXCEPTION 'An incoming or continuing admin must confirm working access.'
      USING ERRCODE = '22023';
  END IF;
  SELECT count(*) INTO open_gaps
  FROM public.committee_transfer_gaps
  WHERE society_id = p_society_id
    AND transfer_id = transfer_row.id
    AND status = 'open';
  before_row := to_jsonb(transfer_row);
  UPDATE public.committee_transfers
  SET
    status = CASE
      WHEN open_gaps > 0 THEN 'transferred_with_exceptions'
      ELSE 'transferred'
    END,
    version = version + 1,
    updated_by = auth.uid()
  WHERE society_id = p_society_id AND id = transfer_row.id
  RETURNING * INTO transfer_row;
  INSERT INTO public.committee_transfer_revisions (
    society_id,
    transfer_id,
    action,
    entity_type,
    entity_id,
    before,
    after,
    changed_by,
    request_id
  ) VALUES (
    p_society_id,
    transfer_row.id,
    'completed',
    'transfer',
    transfer_row.id::text,
    before_row,
    to_jsonb(transfer_row),
    auth.uid(),
    p_request_id
  );
  RETURN jsonb_build_object(
    'id', transfer_row.id,
    'status', transfer_row.status,
    'version', transfer_row.version,
    'open_gaps', open_gaps
  );
END;
$$;

CREATE FUNCTION public.committee_gap_resolve(
  p_society_id uuid,
  p_gap_id uuid,
  p_resolution_kind text,
  p_resolution_note text,
  p_expected_version integer,
  p_client_request_id uuid,
  p_request_id text
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  gap public.committee_transfer_gaps%ROWTYPE;
  review_id uuid;
  clean_note text;
BEGIN
  PERFORM private.core_toolkit_write_begin(p_society_id, ARRAY['admin']::text[]);
  clean_note := private.core_toolkit_clean_text(
    p_resolution_note,
    1000,
    'the resolution note',
    true
  );
  IF char_length(clean_note) < 5
    OR p_resolution_kind NOT IN ('recovered', 'replaced', 'lost')
  THEN
    RAISE EXCEPTION 'Choose and explain a dated resolution.' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO gap
  FROM public.committee_transfer_gaps
  WHERE society_id = p_society_id AND id = p_gap_id
  FOR UPDATE;
  IF NOT FOUND OR gap.status <> 'open'
    OR p_expected_version IS NULL
    OR gap.version <> p_expected_version
  THEN
    RAISE EXCEPTION 'The gap changed. Refresh before resolving.' USING ERRCODE = '40001';
  END IF;
  IF private.committee_setting_required(p_society_id) THEN
    INSERT INTO public.committee_review_requests (
      society_id,
      kind,
      target_id,
      impact_snapshot,
      reason,
      initiated_by,
      client_request_id
    ) VALUES (
      p_society_id,
      'exception_close',
      gap.id,
      jsonb_build_array(jsonb_build_object(
        'version', gap.version,
        'resolution_kind', p_resolution_kind,
        'resolution_note', clean_note
      )),
      'Resolve committee handover exception: ' || clean_note,
      auth.uid(),
      p_client_request_id
    )
    RETURNING id INTO review_id;
    INSERT INTO public.committee_review_events (
      society_id,
      review_request_id,
      action,
      before,
      after,
      changed_by,
      request_id
    ) VALUES (
      p_society_id,
      review_id,
      'requested',
      to_jsonb(gap),
      jsonb_build_object(
        'gap_id', gap.id,
        'resolution_kind', p_resolution_kind,
        'resolution_note', clean_note
      ),
      auth.uid(),
      p_request_id
    );
    RETURN jsonb_build_object(
      'status', 'review_required',
      'review_id', review_id
    );
  END IF;
  UPDATE public.committee_transfer_gaps
  SET
    status = 'resolved',
    resolution_kind = p_resolution_kind,
    resolution_note = clean_note,
    resolved_at = clock_timestamp(),
    resolved_by = auth.uid(),
    version = version + 1,
    updated_by = auth.uid()
  WHERE society_id = p_society_id AND id = gap.id
  RETURNING * INTO gap;
  UPDATE public.committee_transfers AS transfer
  SET
    status = 'resolved',
    version = transfer.version + 1,
    updated_by = auth.uid()
  WHERE transfer.society_id = p_society_id
    AND transfer.id = gap.transfer_id
    AND transfer.status = 'transferred_with_exceptions'
    AND NOT EXISTS (
      SELECT 1
      FROM public.committee_transfer_gaps AS open_gap
      WHERE open_gap.society_id = p_society_id
        AND open_gap.transfer_id = gap.transfer_id
        AND open_gap.status = 'open'
    );
  INSERT INTO public.committee_transfer_revisions (
    society_id,
    transfer_id,
    action,
    entity_type,
    entity_id,
    before,
    after,
    changed_by,
    request_id
  ) VALUES (
    p_society_id,
    gap.transfer_id,
    'gap_resolved',
    'section',
    gap.id::text,
    NULL,
    to_jsonb(gap),
    auth.uid(),
    p_request_id
  );
  RETURN jsonb_build_object(
    'status', 'resolved',
    'gap_id', gap.id
  );
END;
$$;

CREATE FUNCTION public.committee_transfer_receipt_issue(
  p_society_id uuid,
  p_transfer_id uuid,
  p_expected_version integer,
  p_client_request_id uuid,
  p_request_id text
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  transfer_row public.committee_transfers%ROWTYPE;
  previous_receipt public.committee_transfer_receipts%ROWTYPE;
  counter_row public.committee_transfer_receipt_counters%ROWTYPE;
  receipt_id uuid;
  receipt_number text;
  v_receipt_year integer := EXTRACT(YEAR FROM CURRENT_DATE)::integer;
  open_gaps jsonb;
  body jsonb;
BEGIN
  PERFORM private.core_toolkit_write_begin(p_society_id, ARRAY['admin']::text[]);
  SELECT * INTO transfer_row
  FROM public.committee_transfers
  WHERE society_id = p_society_id AND id = p_transfer_id
  FOR UPDATE;
  IF NOT FOUND
    OR transfer_row.status NOT IN (
      'transferred',
      'transferred_with_exceptions',
      'resolved'
    )
    OR p_expected_version IS NULL
    OR transfer_row.version <> p_expected_version
  THEN
    RAISE EXCEPTION 'Complete the current handover before issuing a receipt.'
      USING ERRCODE = '22023';
  END IF;
  SELECT * INTO previous_receipt
  FROM public.committee_transfer_receipts
  WHERE society_id = p_society_id
    AND transfer_id = p_transfer_id
  ORDER BY issued_at DESC, id DESC
  LIMIT 1;
  IF previous_receipt.id IS NOT NULL
    AND previous_receipt.transfer_status = transfer_row.status
    AND previous_receipt.inventory_version = transfer_row.inventory_version
    AND transfer_row.status <> 'resolved'
  THEN
    RAISE EXCEPTION 'This receipt is already current.' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.committee_transfer_receipt_counters (
    society_id,
    receipt_year,
    last_number
  ) VALUES (p_society_id, v_receipt_year, 1)
  ON CONFLICT (society_id, receipt_year) DO UPDATE
  SET last_number = committee_transfer_receipt_counters.last_number + 1
  RETURNING * INTO counter_row;
  receipt_number := format('HO/%s-%s/%s',
    v_receipt_year,
    (v_receipt_year + 1)::text,
    lpad(counter_row.last_number::text, 4, '0')
  );
  SELECT COALESCE(jsonb_agg(
    jsonb_build_object(
      'id', gap.id,
      'section_id', gap.section_id,
      'owner_membership_id', gap.owner_membership_id,
      'reason', gap.reason,
      'due_on', gap.due_on,
      'status', gap.status,
      'resolution_kind', gap.resolution_kind,
      'resolution_note', gap.resolution_note,
      'resolved_at', gap.resolved_at
    ) ORDER BY gap.created_at, gap.id
  ), '[]'::jsonb) INTO open_gaps
  FROM public.committee_transfer_gaps AS gap
  WHERE gap.society_id = p_society_id
    AND gap.transfer_id = p_transfer_id;
  body := jsonb_build_object(
    'title', transfer_row.title,
    'term_id', transfer_row.term_id,
    'cutoff_on', transfer_row.cutoff_on,
    'status', transfer_row.status,
    'inventory_version', transfer_row.inventory_version,
    'gaps', open_gaps,
    'parties', COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object(
          'membership_id', party.membership_id,
          'member_name', party.member_name,
          'post_name', party.post_name,
          'party_role', party.party_role,
          'management_role', party.management_role,
          'access_confirmed_at', party.access_confirmed_at
        ) ORDER BY party.party_role, party.post_name, party.member_name
      )
      FROM public.committee_transfer_parties AS party
      WHERE party.society_id = p_society_id
        AND party.transfer_id = p_transfer_id
    ), '[]'::jsonb),
    'sections', COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object(
          'section_key', section.section_key,
          'title', section.title,
          'responsible_membership_id', section.responsible_membership_id,
          'safe_summary', section.safe_summary,
          'state', section.state,
          'items', COALESCE((
            SELECT jsonb_agg(
              jsonb_build_object(
                'safe_title', item.safe_title,
                'source_kind', item.source_kind,
                'source_version', item.source_version,
                'safe_summary', item.safe_summary,
                'availability', item.availability,
                'omission_reason', item.omission_reason
              ) ORDER BY item.source_kind, item.safe_title, item.id
            )
            FROM public.committee_transfer_inventory_items AS item
            WHERE item.society_id = p_society_id
              AND item.section_id = section.id
          ), '[]'::jsonb)
        ) ORDER BY section.section_key
      )
      FROM public.committee_transfer_sections AS section
      WHERE section.society_id = p_society_id
        AND section.transfer_id = p_transfer_id
    ), '[]'::jsonb)
  );
  INSERT INTO public.committee_transfer_receipts (
    society_id,
    transfer_id,
    receipt_number,
    receipt_year,
    sequence_number,
    inventory_version,
    transfer_status,
    body,
    supersedes_receipt_id,
    issued_by,
    client_request_id
  ) VALUES (
    p_society_id,
    p_transfer_id,
    receipt_number,
    v_receipt_year,
    counter_row.last_number,
    transfer_row.inventory_version,
    transfer_row.status,
    body,
    previous_receipt.id,
    auth.uid(),
    p_client_request_id
  )
  RETURNING id INTO receipt_id;
  INSERT INTO public.committee_transfer_revisions (
    society_id,
    transfer_id,
    action,
    entity_type,
    entity_id,
    before,
    after,
    changed_by,
    request_id
  ) VALUES (
    p_society_id,
    transfer_row.id,
    'receipt_issued',
    'transfer',
    receipt_id::text,
    NULL,
    jsonb_build_object(
      'receipt_id', receipt_id,
      'receipt_number', receipt_number,
      'supersedes_receipt_id', previous_receipt.id
    ),
    auth.uid(),
    p_request_id
  );
  RETURN receipt_id;
END;
$$;

CREATE FUNCTION public.committee_custody_record(
  p_society_id uuid,
  p_check_id uuid,
  p_result text,
  p_finding text,
  p_expected_version integer,
  p_client_request_id uuid,
  p_request_id text
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  check_row public.committee_custody_checks%ROWTYPE;
  review_id uuid;
  clean_finding text;
BEGIN
  PERFORM private.core_toolkit_write_begin(p_society_id, ARRAY['admin']::text[]);
  IF p_result NOT IN ('checked', 'missing') THEN
    RAISE EXCEPTION 'Choose Checked or Missing.' USING ERRCODE = '22023';
  END IF;
  clean_finding := private.core_toolkit_clean_text(
    p_finding,
    1000,
    'the custody finding',
    true
  );
  IF char_length(clean_finding) < 5 THEN
    RAISE EXCEPTION 'Explain the custody finding.' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO check_row
  FROM public.committee_custody_checks
  WHERE society_id = p_society_id AND id = p_check_id
  FOR UPDATE;
  IF NOT FOUND OR check_row.status <> 'pending'
    OR p_expected_version IS NULL
    OR check_row.version <> p_expected_version
  THEN
    RAISE EXCEPTION 'The custody check changed.' USING ERRCODE = '40001';
  END IF;
  IF private.committee_setting_required(p_society_id) THEN
    INSERT INTO public.committee_review_requests (
      society_id,
      kind,
      target_id,
      impact_snapshot,
      reason,
      initiated_by,
      client_request_id
    ) VALUES (
      p_society_id,
      'custody',
      check_row.id,
      jsonb_build_array(jsonb_build_object(
        'version', check_row.version + 1,
        'result', p_result,
        'finding', clean_finding
      )),
      'Verify custody finding: ' || clean_finding,
      auth.uid(),
      p_client_request_id
    )
    RETURNING id INTO review_id;
    UPDATE public.committee_custody_checks
    SET
      status = 'pending_review',
      finding = clean_finding,
      recorded_at = clock_timestamp(),
      recorded_by = auth.uid(),
      review_request_id = review_id,
      version = version + 1,
      updated_by = auth.uid()
    WHERE society_id = p_society_id AND id = check_row.id
    RETURNING * INTO check_row;
    INSERT INTO public.committee_review_events (
      society_id,
      review_request_id,
      action,
      before,
      after,
      changed_by,
      request_id
    ) VALUES (
      p_society_id,
      review_id,
      'requested',
      jsonb_build_object('check_id', check_row.id, 'status', 'pending'),
      to_jsonb(check_row),
      auth.uid(),
      p_request_id
    );
    RETURN jsonb_build_object(
      'status', 'review_required',
      'review_id', review_id
    );
  END IF;
  UPDATE public.committee_custody_checks
  SET
    status = p_result,
    finding = clean_finding,
    recorded_at = clock_timestamp(),
    recorded_by = auth.uid(),
    version = version + 1,
    updated_by = auth.uid()
  WHERE society_id = p_society_id AND id = check_row.id
  RETURNING * INTO check_row;
  RETURN jsonb_build_object(
    'status', check_row.status,
    'check_id', check_row.id
  );
END;
$$;

CREATE FUNCTION public.committee_daily_followups(
  p_society_id uuid,
  p_period_key date
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  appointment public.committee_appointments%ROWTYPE;
  membership_row public.memberships%ROWTYPE;
  gap public.committee_transfer_gaps%ROWTYPE;
  custody public.committee_custody_checks%ROWTYPE;
  quarter_period text := EXTRACT(YEAR FROM p_period_key)::text
    || '-Q'
    || EXTRACT(QUARTER FROM p_period_key)::text;
  created_checks integer := 0;
  notices integer := 0;
  overdue_days integer;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'Service role is required.' USING ERRCODE = '42501';
  END IF;

  FOR appointment IN
    SELECT *
    FROM public.committee_appointments
    WHERE society_id = p_society_id
      AND state IN ('active', 'acting', 'continuing')
      AND holder_membership_id IS NOT NULL
  LOOP
    INSERT INTO public.committee_custody_checks (
      society_id,
      appointment_id,
      period_key,
      item_scope,
      checked_on,
      due_on,
      client_request_id,
      created_by
    ) VALUES (
      p_society_id,
      appointment.id,
      quarter_period,
      'combined',
      p_period_key,
      p_period_key,
      extensions.gen_random_uuid(),
      appointment.created_by
    )
    ON CONFLICT (society_id, appointment_id, period_key, item_scope)
    DO NOTHING
    RETURNING * INTO custody;
    IF FOUND THEN
      created_checks := created_checks + 1;
      SELECT * INTO membership_row
      FROM public.memberships
      WHERE society_id = p_society_id
        AND id = appointment.holder_membership_id
        AND status = 'active';
      IF FOUND THEN
        PERFORM private.create_notification(
          p_society_id,
          membership_row.user_id,
          'committee_handover',
          'Committee custody check due',
          'Confirm keys, devices, account custody and known exceptions without copying credentials.',
          'committee_custody',
          custody.id,
          'committee-custody-' || quarter_period || '-' || membership_row.user_id
        );
        notices := notices + 1;
      END IF;
    END IF;
  END LOOP;

  FOR gap IN
    SELECT *
    FROM public.committee_transfer_gaps
    WHERE society_id = p_society_id AND status = 'open'
  LOOP
    overdue_days := p_period_key - gap.due_on;
    IF overdue_days = 0 OR (overdue_days > 0 AND overdue_days % 7 = 0) THEN
      SELECT * INTO membership_row
      FROM public.memberships
      WHERE society_id = p_society_id
        AND id = gap.owner_membership_id
        AND status = 'active';
      IF FOUND THEN
        PERFORM private.create_notification(
          p_society_id,
          membership_row.user_id,
          'committee_handover',
          CASE WHEN overdue_days = 0
            THEN 'Committee handover item due'
            ELSE 'Committee handover item still open'
          END,
          'Review and resolve the assigned handover gap. Do not mark it accepted without evidence.',
          'committee_handover_gap',
          gap.id,
          'committee-gap-' || p_period_key::text || '-' || gap.id::text
        );
        notices := notices + 1;
      END IF;
    END IF;
  END LOOP;

  FOR appointment IN
    SELECT *
    FROM public.committee_appointments
    WHERE society_id = p_society_id
      AND state = 'outgoing'
      AND overlap_review_on IS NOT NULL
  LOOP
    overdue_days := p_period_key - appointment.overlap_review_on;
    IF overdue_days = -7 OR overdue_days = 0
      OR (overdue_days > 0 AND overdue_days % 7 = 0)
    THEN
      PERFORM private.committee_notify_admins(
        p_society_id,
        CASE WHEN overdue_days < 0
          THEN 'Outgoing access review approaching'
          ELSE 'Outgoing access review required'
        END,
        'Confirm whether the authorised training overlap is still required. The date does not revoke access automatically.',
        appointment.id,
        'committee-access-' || p_period_key::text || '-' || appointment.id::text,
        NULL
      );
      notices := notices + 1;
    END IF;
  END LOOP;

  RETURN jsonb_build_object(
    'society_id', p_society_id,
    'period', p_period_key,
    'custody_checks_created', created_checks,
    'notices', notices
  );
END;
$$;

CREATE FUNCTION public.committee_custody_checks_get(p_society_id uuid)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM private.core_toolkit_authorize(
    p_society_id,
    ARRAY['admin', 'committee']::text[],
    false
  );
  RETURN COALESCE((
    SELECT jsonb_agg(
      jsonb_build_object(
        'id', check_row.id,
        'appointment_id', check_row.appointment_id,
        'transfer_id', check_row.transfer_id,
        'post_name', appointment.post_name,
        'holder_name', profile.full_name,
        'period_key', check_row.period_key,
        'item_scope', check_row.item_scope,
        'checked_on', check_row.checked_on,
        'due_on', check_row.due_on,
        'status', check_row.status,
        'finding', check_row.finding,
        'version', check_row.version,
        'recorded_at', check_row.recorded_at
      ) ORDER BY check_row.due_on DESC, check_row.id
    )
    FROM public.committee_custody_checks AS check_row
    JOIN public.committee_appointments AS appointment
      ON appointment.society_id = check_row.society_id
      AND appointment.id = check_row.appointment_id
    LEFT JOIN public.memberships AS membership
      ON membership.society_id = appointment.society_id
      AND membership.id = appointment.holder_membership_id
    LEFT JOIN public.profiles AS profile
      ON profile.id = membership.user_id
    WHERE check_row.society_id = p_society_id
      AND (
        private.has_role(p_society_id, ARRAY['admin']::text[])
        OR membership.user_id = auth.uid()
      )
  ), '[]'::jsonb);
END;
$$;

REVOKE ALL ON FUNCTION public.committee_party_confirm_access(
  uuid, uuid, uuid, text
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.committee_party_confirm_access(
  uuid, uuid, uuid, text
) TO authenticated;
REVOKE ALL ON FUNCTION public.committee_transfer_complete(
  uuid, uuid, integer, text
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.committee_transfer_complete(
  uuid, uuid, integer, text
) TO authenticated;
REVOKE ALL ON FUNCTION public.committee_gap_resolve(
  uuid, uuid, text, text, integer, uuid, text
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.committee_gap_resolve(
  uuid, uuid, text, text, integer, uuid, text
) TO authenticated;
REVOKE ALL ON FUNCTION public.committee_transfer_receipt_issue(
  uuid, uuid, integer, uuid, text
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.committee_transfer_receipt_issue(
  uuid, uuid, integer, uuid, text
) TO authenticated;
REVOKE ALL ON FUNCTION public.committee_custody_record(
  uuid, uuid, text, text, integer, uuid, text
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.committee_custody_record(
  uuid, uuid, text, text, integer, uuid, text
) TO authenticated;
REVOKE ALL ON FUNCTION public.committee_daily_followups(uuid, date)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.committee_daily_followups(uuid, date)
  TO service_role;
REVOKE ALL ON FUNCTION public.committee_custody_checks_get(uuid)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.committee_custody_checks_get(uuid)
  TO authenticated;
