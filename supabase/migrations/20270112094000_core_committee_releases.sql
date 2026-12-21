-- Add private, expiring P81 evidence releases and audited item downloads.

CREATE TABLE public.committee_releases (
  id uuid PRIMARY KEY DEFAULT extensions.gen_random_uuid(),
  society_id uuid NOT NULL,
  transfer_id uuid NOT NULL,
  receipt_id uuid NOT NULL,
  recipient_party_id uuid NOT NULL,
  recipient_membership_id uuid NOT NULL,
  status text NOT NULL
    CHECK (
      status IN ('preview', 'pending_review', 'released', 'revoked', 'expired')
    ) DEFAULT 'preview',
  include_receipt boolean NOT NULL DEFAULT true,
  include_index boolean NOT NULL DEFAULT true,
  expires_at timestamptz,
  revoked_at timestamptz,
  revoked_by uuid REFERENCES public.profiles (id) ON DELETE RESTRICT,
  review_request_id uuid,
  selected_bytes bigint NOT NULL DEFAULT 0 CHECK (selected_bytes >= 0),
  selected_files integer NOT NULL DEFAULT 0 CHECK (selected_files BETWEEN 0 AND 25),
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  client_request_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  created_by uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_by uuid REFERENCES public.profiles (id) ON DELETE RESTRICT,
  CONSTRAINT committee_releases_transfer_fkey
    FOREIGN KEY (society_id, transfer_id)
    REFERENCES public.committee_transfers (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT committee_releases_receipt_fkey
    FOREIGN KEY (society_id, receipt_id)
    REFERENCES public.committee_transfer_receipts (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT committee_releases_party_fkey
    FOREIGN KEY (society_id, recipient_party_id)
    REFERENCES public.committee_transfer_parties (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT committee_releases_recipient_fkey
    FOREIGN KEY (society_id, recipient_membership_id)
    REFERENCES public.memberships (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT committee_releases_review_fkey
    FOREIGN KEY (society_id, review_request_id)
    REFERENCES public.committee_review_requests (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT committee_releases_review_check
    CHECK (
      (status = 'pending_review' AND review_request_id IS NOT NULL)
      OR (status <> 'pending_review' AND review_request_id IS NULL)
    ),
  CONSTRAINT committee_releases_release_check
    CHECK (
      (status = 'released' AND expires_at IS NOT NULL)
      OR (status <> 'released')
    ),
  CONSTRAINT committee_releases_revoke_check
    CHECK (
      (status = 'revoked' AND revoked_at IS NOT NULL AND revoked_by IS NOT NULL)
      OR (status <> 'revoked' AND revoked_at IS NULL AND revoked_by IS NULL)
    ),
  UNIQUE (society_id, created_by, client_request_id),
  UNIQUE (society_id, id)
);

CREATE INDEX committee_releases_transfer_status_idx
  ON public.committee_releases (
    society_id,
    transfer_id,
    status,
    expires_at
  );
CREATE INDEX committee_releases_recipient_idx
  ON public.committee_releases (
    society_id,
    recipient_membership_id,
    status,
    expires_at
  );

CREATE TABLE public.committee_release_items (
  id uuid PRIMARY KEY DEFAULT extensions.gen_random_uuid(),
  society_id uuid NOT NULL,
  release_id uuid NOT NULL,
  inventory_item_id uuid,
  document_version_id uuid,
  item_kind text NOT NULL
    CHECK (item_kind IN ('receipt_pdf', 'index_pdf', 'document')),
  source_version text,
  bucket text
    CHECK (
      bucket IS NULL
      OR (bucket = btrim(bucket) AND char_length(bucket) BETWEEN 1 AND 80)
    ),
  path text
    CHECK (
      path IS NULL
      OR (path = btrim(path) AND char_length(path) BETWEEN 1 AND 500)
    ),
  file_name text NOT NULL
    CHECK (
      file_name = btrim(file_name)
      AND char_length(file_name) BETWEEN 1 AND 200
    ),
  content_type text NOT NULL
    CHECK (
      content_type IN ('application/pdf', 'image/jpeg', 'image/png')
    ),
  size_bytes bigint NOT NULL CHECK (size_bytes BETWEEN 0 AND 25000000),
  position integer NOT NULL CHECK (position BETWEEN 1 AND 25),
  CONSTRAINT committee_release_items_release_fkey
    FOREIGN KEY (society_id, release_id)
    REFERENCES public.committee_releases (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT committee_release_items_inventory_fkey
    FOREIGN KEY (society_id, inventory_item_id)
    REFERENCES public.committee_transfer_inventory_items (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT committee_release_items_document_fkey
    FOREIGN KEY (society_id, document_version_id)
    REFERENCES public.document_versions (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT committee_release_items_document_check
    CHECK (
      (item_kind = 'document'
        AND document_version_id IS NOT NULL
        AND inventory_item_id IS NOT NULL
        AND bucket IS NOT NULL
        AND path IS NOT NULL
        AND size_bytes > 0)
      OR (item_kind <> 'document'
        AND document_version_id IS NULL
        AND inventory_item_id IS NULL
        AND bucket IS NULL
        AND path IS NULL
        AND size_bytes = 0)
    ),
  UNIQUE (society_id, release_id, position),
  UNIQUE (society_id, id)
);

CREATE INDEX committee_release_items_release_idx
  ON public.committee_release_items (society_id, release_id, position);

CREATE TABLE public.committee_release_downloads (
  id uuid PRIMARY KEY DEFAULT extensions.gen_random_uuid(),
  society_id uuid NOT NULL,
  release_id uuid NOT NULL,
  item_id uuid,
  requested_by uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  outcome text NOT NULL
    CHECK (outcome IN ('issued', 'denied', 'unavailable')),
  reason text
    CHECK (
      reason IS NULL
      OR (reason = btrim(reason) AND char_length(reason) BETWEEN 1 AND 200)
    ),
  request_id text NOT NULL
    CHECK (request_id = btrim(request_id) AND char_length(request_id) BETWEEN 1 AND 100),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CONSTRAINT committee_release_downloads_release_fkey
    FOREIGN KEY (society_id, release_id)
    REFERENCES public.committee_releases (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT committee_release_downloads_item_fkey
    FOREIGN KEY (society_id, item_id)
    REFERENCES public.committee_release_items (society_id, id) ON DELETE RESTRICT,
  UNIQUE (society_id, id)
);

CREATE INDEX committee_release_downloads_release_idx
  ON public.committee_release_downloads (
    society_id,
    release_id,
    created_at DESC
  );

ALTER TABLE public.committee_releases ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.committee_release_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.committee_release_downloads ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE
  public.committee_releases,
  public.committee_release_items,
  public.committee_release_downloads
FROM PUBLIC, anon, authenticated, service_role;
CREATE POLICY committee_releases_no_direct_access
  ON public.committee_releases FOR ALL TO authenticated
  USING (false) WITH CHECK (false);
CREATE POLICY committee_release_items_no_direct_access
  ON public.committee_release_items FOR ALL TO authenticated
  USING (false) WITH CHECK (false);
CREATE POLICY committee_release_downloads_no_direct_access
  ON public.committee_release_downloads FOR ALL TO authenticated
  USING (false) WITH CHECK (false);

CREATE TRIGGER committee_releases_set_updated_at
  BEFORE UPDATE ON public.committee_releases
  FOR EACH ROW EXECUTE FUNCTION private.set_updated_at_and_actor();
CREATE TRIGGER committee_releases_no_delete
  BEFORE DELETE ON public.committee_releases
  FOR EACH ROW EXECUTE FUNCTION private.reject_append_only_mutation();
CREATE TRIGGER committee_release_downloads_append_only
  BEFORE UPDATE OR DELETE ON public.committee_release_downloads
  FOR EACH ROW EXECUTE FUNCTION private.reject_append_only_mutation();

CREATE FUNCTION private.committee_release_apply_review()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  release public.committee_releases%ROWTYPE;
  before_release jsonb;
BEGIN
  IF NEW.kind <> 'release' OR NEW.status NOT IN ('approved', 'rejected') THEN
    RETURN NEW;
  END IF;
  SELECT * INTO release
  FROM public.committee_releases
  WHERE society_id = NEW.society_id
    AND id = NEW.target_id
  FOR UPDATE;
  IF NOT FOUND OR release.status <> 'pending_review' THEN
    RAISE EXCEPTION 'The release changed. Prepare it again.' USING ERRCODE = '40001';
  END IF;
  before_release := to_jsonb(release);
  UPDATE public.committee_releases
  SET
    status = CASE WHEN NEW.status = 'approved' THEN 'released' ELSE 'preview' END,
    expires_at = CASE
      WHEN NEW.status = 'approved' THEN clock_timestamp() + interval '7 days'
      ELSE NULL
    END,
    review_request_id = NULL,
    version = release.version + 1,
    updated_by = NEW.reviewed_by
  WHERE society_id = NEW.society_id AND id = release.id
  RETURNING * INTO release;
  PERFORM private.core_toolkit_audit(
    NEW.society_id,
    'committee_release_review',
    'committee_release',
    release.id::text,
    before_release,
    to_jsonb(release),
    NEW.client_request_id::text
  );
  RETURN NEW;
END;
$$;

CREATE TRIGGER committee_release_review_apply
  AFTER UPDATE OF status ON public.committee_review_requests
  FOR EACH ROW EXECUTE FUNCTION private.committee_release_apply_review();

CREATE FUNCTION public.committee_release_prepare(
  p_society_id uuid,
  p_transfer_id uuid,
  p_receipt_id uuid,
  p_recipient_party_id uuid,
  p_selected_inventory_ids uuid[],
  p_include_receipt boolean,
  p_include_index boolean,
  p_client_request_id uuid,
  p_request_id text
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  transfer_row public.committee_transfers%ROWTYPE;
  receipt public.committee_transfer_receipts%ROWTYPE;
  party public.committee_transfer_parties%ROWTYPE;
  release public.committee_releases%ROWTYPE;
  inventory public.committee_transfer_inventory_items%ROWTYPE;
  version_row public.document_versions%ROWTYPE;
  position integer := 0;
  max_selected integer := 25;
  total_selected_bytes bigint := 0;
  selected_id uuid;
  receipt_name text;
BEGIN
  PERFORM private.core_toolkit_write_begin(p_society_id, ARRAY['admin']::text[]);
  SELECT * INTO transfer_row
  FROM public.committee_transfers
  WHERE society_id = p_society_id AND id = p_transfer_id
  FOR UPDATE;
  IF NOT FOUND OR transfer_row.status NOT IN (
    'transferred', 'transferred_with_exceptions', 'resolved'
  ) THEN
    RAISE EXCEPTION 'Complete the handover before preparing evidence.' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO receipt
  FROM public.committee_transfer_receipts
  WHERE society_id = p_society_id
    AND transfer_id = p_transfer_id
    AND id = p_receipt_id
  ORDER BY issued_at DESC
  LIMIT 1;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Choose a current handover receipt.' USING ERRCODE = 'P0002';
  END IF;
  SELECT * INTO party
  FROM public.committee_transfer_parties
  WHERE society_id = p_society_id
    AND transfer_id = p_transfer_id
    AND id = p_recipient_party_id
    AND party_role IN ('incoming', 'continuing');
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Choose one incoming or continuing officer.' USING ERRCODE = '22023';
  END IF;
  IF NOT EXISTS (
    SELECT 1
    FROM public.memberships
    WHERE society_id = p_society_id
      AND id = party.membership_id
      AND status = 'active'
      AND roles @> ARRAY[party.management_role]::text[]
  ) THEN
    RAISE EXCEPTION 'The selected recipient no longer has the required role.'
      USING ERRCODE = '42501';
  END IF;
  IF p_include_receipt THEN
    max_selected := max_selected - 1;
  END IF;
  IF p_include_index THEN
    max_selected := max_selected - 1;
  END IF;
  IF CARDINALITY(p_selected_inventory_ids) > max_selected THEN
    RAISE EXCEPTION 'Choose at most 25 files after the receipt and index.'
      USING ERRCODE = '22023';
  END IF;
  IF (SELECT count(*) FROM unnest(p_selected_inventory_ids))
    IS DISTINCT FROM (
      SELECT count(DISTINCT selected.value)
      FROM unnest(p_selected_inventory_ids) AS selected(value)
    ) THEN
    RAISE EXCEPTION 'Do not select the same Document twice.' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.committee_releases (
    society_id,
    transfer_id,
    receipt_id,
    recipient_party_id,
    recipient_membership_id,
    include_receipt,
    include_index,
    client_request_id,
    created_by
  ) VALUES (
    p_society_id,
    p_transfer_id,
    receipt.id,
    party.id,
    party.membership_id,
    p_include_receipt,
    p_include_index,
    p_client_request_id,
    auth.uid()
  )
  RETURNING * INTO release;

  receipt_name := 'committee-handover-' || receipt.receipt_number || '.pdf';
  IF p_include_receipt THEN
    position := position + 1;
    INSERT INTO public.committee_release_items (
      society_id, release_id, item_kind, file_name, content_type,
      size_bytes, position
    ) VALUES (
      p_society_id, release.id, 'receipt_pdf', receipt_name,
      'application/pdf', 0, position
    );
  END IF;
  IF p_include_index THEN
    position := position + 1;
    INSERT INTO public.committee_release_items (
      society_id, release_id, item_kind, file_name, content_type,
      size_bytes, position
    ) VALUES (
      p_society_id, release.id, 'index_pdf',
      'committee-handover-index.pdf', 'application/pdf', 0, position
    );
  END IF;

  FOREACH selected_id IN ARRAY p_selected_inventory_ids LOOP
    SELECT item.* INTO inventory
    FROM public.committee_transfer_inventory_items AS item
    JOIN public.committee_transfer_sections AS section
      ON section.society_id = item.society_id
      AND section.id = item.section_id
    WHERE item.society_id = p_society_id
      AND item.id = selected_id
      AND section.transfer_id = p_transfer_id
      AND item.source_kind = 'document'
      AND item.availability = 'available';
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Choose an available permitted society Document.'
        USING ERRCODE = '22023';
    END IF;
    BEGIN
      SELECT * INTO STRICT version_row
      FROM public.document_versions
      WHERE society_id = p_society_id
        AND id = inventory.source_id::uuid
        AND archived_at IS NULL;
    EXCEPTION WHEN invalid_text_representation OR no_data_found THEN
      RAISE EXCEPTION 'The selected document version is unavailable.'
        USING ERRCODE = 'P0002';
    END;
    IF NOT private.document_user_can_see_version(
      p_society_id,
      auth.uid(),
      version_row.id
    ) THEN
      RAISE EXCEPTION 'You cannot release this private document.' USING ERRCODE = '42501';
    END IF;
    IF version_row.size_bytes > 25000000
      OR total_selected_bytes + version_row.size_bytes > 25000000
    THEN
      RAISE EXCEPTION 'Split this selection: originals exceed 25 MB.'
        USING ERRCODE = '22023';
    END IF;
    position := position + 1;
    IF position > 25 THEN
      RAISE EXCEPTION 'Choose at most 25 files.' USING ERRCODE = '22023';
    END IF;
    INSERT INTO public.committee_release_items (
      society_id,
      release_id,
      inventory_item_id,
      document_version_id,
      item_kind,
      source_version,
      bucket,
      path,
      file_name,
      content_type,
      size_bytes,
      position
    ) VALUES (
      p_society_id,
      release.id,
      inventory.id,
      version_row.id,
      'document',
      version_row.version_number::text,
      'document-files',
      version_row.path,
      version_row.file_name,
      version_row.content_type,
      version_row.size_bytes,
      position
    );
    total_selected_bytes := total_selected_bytes + version_row.size_bytes;
  END LOOP;
  IF position = 0 THEN
    RAISE EXCEPTION 'Choose the receipt, index or at least one Document.'
      USING ERRCODE = '22023';
  END IF;

  UPDATE public.committee_releases
  SET
    selected_bytes = total_selected_bytes,
    selected_files = position,
    version = version + 1,
    updated_by = auth.uid()
  WHERE society_id = p_society_id AND id = release.id
  RETURNING * INTO release;
  PERFORM private.core_toolkit_audit(
    p_society_id,
    'committee_release_prepare',
    'committee_release',
    release.id::text,
    NULL,
    jsonb_build_object(
      'transfer_id', p_transfer_id,
      'receipt_id', p_receipt_id,
      'recipient_party_id', p_recipient_party_id,
      'selected_files', release.selected_files,
      'selected_bytes', release.selected_bytes
    ),
    p_request_id
  );
  RETURN jsonb_build_object(
    'id', release.id,
    'status', release.status,
    'version', release.version,
    'selected_files', release.selected_files,
    'selected_bytes', release.selected_bytes
  );
END;
$$;

CREATE FUNCTION public.committee_release_start(
  p_society_id uuid,
  p_release_id uuid,
  p_reason text,
  p_expected_version integer,
  p_client_request_id uuid,
  p_request_id text
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  release public.committee_releases%ROWTYPE;
  clean_reason text;
  review_id uuid;
BEGIN
  PERFORM private.core_toolkit_write_begin(p_society_id, ARRAY['admin']::text[]);
  clean_reason := private.core_toolkit_clean_text(
    p_reason,
    500,
    'the release reason',
    true
  );
  IF char_length(clean_reason) < 5 THEN
    RAISE EXCEPTION 'Explain why the evidence is being released.' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO release
  FROM public.committee_releases
  WHERE society_id = p_society_id AND id = p_release_id
  FOR UPDATE;
  IF NOT FOUND
    OR release.status <> 'preview'
    OR p_expected_version IS NULL
    OR release.version <> p_expected_version
  THEN
    RAISE EXCEPTION 'Prepare the current release before releasing it.'
      USING ERRCODE = '40001';
  END IF;
  IF release.selected_files < 1 OR release.selected_files > 25
    OR release.selected_bytes > 25000000
  THEN
    RAISE EXCEPTION 'The release exceeds the 25-file or 25 MB limit.'
      USING ERRCODE = '22023';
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
      'release',
      release.id,
      jsonb_build_array(jsonb_build_object(
        'version', release.version,
        'selected_files', release.selected_files,
        'selected_bytes', release.selected_bytes
      )),
      clean_reason,
      auth.uid(),
      p_client_request_id
    )
    RETURNING id INTO review_id;
    UPDATE public.committee_releases
    SET
      status = 'pending_review',
      review_request_id = review_id,
      version = version + 1,
      updated_by = auth.uid()
    WHERE society_id = p_society_id AND id = release.id
    RETURNING * INTO release;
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
      jsonb_build_object('release_id', release.id, 'status', 'preview'),
      to_jsonb(release),
      auth.uid(),
      p_request_id
    );
    RETURN jsonb_build_object(
      'status', 'review_required',
      'review_id', review_id
    );
  END IF;
  UPDATE public.committee_releases
  SET
    status = 'released',
    expires_at = clock_timestamp() + interval '7 days',
    version = version + 1,
    updated_by = auth.uid()
  WHERE society_id = p_society_id AND id = release.id
  RETURNING * INTO release;
  PERFORM private.core_toolkit_audit(
    p_society_id,
    'committee_release',
    'committee_release',
    release.id::text,
    NULL,
    jsonb_build_object(
      'expires_at', release.expires_at,
      'selected_files', release.selected_files,
      'selected_bytes', release.selected_bytes,
      'reason', clean_reason
    ),
    p_request_id
  );
  RETURN jsonb_build_object(
    'status', 'released',
    'release_id', release.id,
    'expires_at', release.expires_at
  );
END;
$$;

CREATE FUNCTION public.committee_release_revoke(
  p_society_id uuid,
  p_release_id uuid,
  p_expected_version integer,
  p_reason text,
  p_request_id text
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  release public.committee_releases%ROWTYPE;
BEGIN
  PERFORM private.core_toolkit_write_begin(p_society_id, ARRAY['admin']::text[]);
  IF char_length(private.core_toolkit_clean_text(
    p_reason,
    500,
    'the revocation reason',
    true
  )) < 5 THEN
    RAISE EXCEPTION 'Explain why the release is being revoked.' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO release
  FROM public.committee_releases
  WHERE society_id = p_society_id AND id = p_release_id
  FOR UPDATE;
  IF NOT FOUND OR release.status NOT IN ('released', 'pending_review', 'preview')
    OR p_expected_version IS NULL
    OR release.version <> p_expected_version
  THEN
    RAISE EXCEPTION 'The release changed or is already closed.' USING ERRCODE = '40001';
  END IF;
  IF release.review_request_id IS NOT NULL THEN
    UPDATE public.committee_review_requests
    SET
      status = 'cancelled',
      reviewed_by = auth.uid(),
      reviewed_at = clock_timestamp(),
      decision_note = 'Release revoked',
      version = version + 1,
      updated_by = auth.uid()
    WHERE society_id = p_society_id AND id = release.review_request_id;
  END IF;
  UPDATE public.committee_releases
  SET
    status = 'revoked',
    review_request_id = NULL,
    revoked_at = clock_timestamp(),
    revoked_by = auth.uid(),
    expires_at = NULL,
    version = version + 1,
    updated_by = auth.uid()
  WHERE society_id = p_society_id AND id = release.id
  RETURNING * INTO release;
  PERFORM private.core_toolkit_audit(
    p_society_id,
    'committee_release_revoke',
    'committee_release',
    release.id::text,
    NULL,
    jsonb_build_object('revoked_at', release.revoked_at, 'reason', p_reason),
    p_request_id
  );
  RETURN release.id;
END;
$$;

CREATE FUNCTION public.committee_release_item_get(
  p_society_id uuid,
  p_release_id uuid,
  p_item_id uuid,
  p_request_id text
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  release public.committee_releases%ROWTYPE;
  item public.committee_release_items%ROWTYPE;
  valid_item_id uuid;
BEGIN
  PERFORM private.core_toolkit_authorize(
    p_society_id,
    ARRAY['admin', 'committee']::text[],
    false
  );
  SELECT * INTO release
  FROM public.committee_releases
  WHERE society_id = p_society_id
    AND id = p_release_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Release not found.' USING ERRCODE = 'P0002';
  END IF;
  SELECT id INTO valid_item_id
  FROM public.committee_release_items
  WHERE society_id = p_society_id
    AND release_id = release.id
    AND id = p_item_id;
  IF release.status <> 'released' OR release.expires_at <= clock_timestamp() THEN
    IF release.status = 'released' AND release.expires_at <= clock_timestamp() THEN
      UPDATE public.committee_releases
      SET status = 'expired', expires_at = NULL, version = version + 1, updated_by = auth.uid()
      WHERE society_id = p_society_id AND id = release.id;
    END IF;
    INSERT INTO public.committee_release_downloads (
      society_id, release_id, item_id, requested_by, outcome, reason, request_id
    ) VALUES (
      p_society_id, release.id, valid_item_id, auth.uid(), 'denied',
      'Release is not active.', p_request_id
    );
    RAISE EXCEPTION 'Release not found.' USING ERRCODE = 'P0002';
  END IF;
  IF NOT EXISTS (
    SELECT 1
    FROM public.committee_transfer_parties AS party
    JOIN public.memberships AS membership
      ON membership.society_id = party.society_id
      AND membership.id = party.membership_id
    WHERE party.society_id = release.society_id
      AND party.id = release.recipient_party_id
      AND party.membership_id = release.recipient_membership_id
      AND party.party_role IN ('incoming', 'continuing')
      AND membership.user_id = auth.uid()
      AND membership.status = 'active'
      AND membership.roles @> ARRAY[party.management_role]::text[]
  ) THEN
    INSERT INTO public.committee_release_downloads (
      society_id, release_id, item_id, requested_by, outcome, reason, request_id
    ) VALUES (
      p_society_id, release.id, valid_item_id, auth.uid(), 'denied',
      'Recipient authority changed.', p_request_id
    );
    RAISE EXCEPTION 'Release not found.' USING ERRCODE = 'P0002';
  END IF;
  SELECT * INTO item
  FROM public.committee_release_items
  WHERE society_id = p_society_id
    AND release_id = release.id
    AND id = p_item_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Release item not found.' USING ERRCODE = 'P0002';
  END IF;
  IF item.item_kind = 'document' AND NOT private.document_user_can_see_version(
    p_society_id,
    auth.uid(),
    item.document_version_id
  ) THEN
    INSERT INTO public.committee_release_downloads (
      society_id, release_id, item_id, requested_by, outcome, reason, request_id
    ) VALUES (
      p_society_id, release.id, item.id, auth.uid(), 'unavailable',
      'Source permission changed.', p_request_id
    );
    RAISE EXCEPTION 'The source document is no longer available.' USING ERRCODE = 'P0002';
  END IF;
  INSERT INTO public.committee_release_downloads (
    society_id, release_id, item_id, requested_by, outcome, request_id
  ) VALUES (
    p_society_id, release.id, item.id, auth.uid(), 'issued', p_request_id
  );
  RETURN jsonb_build_object(
    'release_id', release.id,
    'item_id', item.id,
    'item_kind', item.item_kind,
    'document_version_id', item.document_version_id,
    'bucket', item.bucket,
    'path', item.path,
    'file_name', item.file_name,
    'content_type', item.content_type,
    'source_version', item.source_version,
    'receipt_id', release.receipt_id,
    'transfer_id', release.transfer_id,
    'expires_at', release.expires_at
  );
END;
$$;

CREATE FUNCTION public.committee_transfers_list(p_society_id uuid)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM private.core_toolkit_authorize(
    p_society_id,
    ARRAY['admin', 'committee']::text[],
    false
  );
  RETURN jsonb_build_object(
    'can_manage', private.has_role(p_society_id, ARRAY['admin']::text[]),
    'items', COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object(
          'id', transfer.id,
          'term_id', transfer.term_id,
          'title', transfer.title,
          'cutoff_on', transfer.cutoff_on,
          'status', transfer.status,
          'version', transfer.version,
          'inventory_version', transfer.inventory_version,
          'inventory_prepared_at', transfer.inventory_prepared_at,
          'open_gaps', (
            SELECT count(*)
            FROM public.committee_transfer_gaps AS gap
            WHERE gap.society_id = transfer.society_id
              AND gap.transfer_id = transfer.id
              AND gap.status = 'open'
          ),
          'party_roles', COALESCE((
            SELECT jsonb_agg(
              jsonb_build_object(
                'membership_id', party.membership_id,
                'party_role', party.party_role,
                'post_name', party.post_name
              ) ORDER BY party.party_role, party.post_name
            )
            FROM public.committee_transfer_parties AS party
            WHERE party.society_id = transfer.society_id
              AND party.transfer_id = transfer.id
          ), '[]'::jsonb)
        ) ORDER BY transfer.cutoff_on DESC, transfer.id
      )
      FROM public.committee_transfers AS transfer
      WHERE transfer.society_id = p_society_id
        AND private.committee_transfer_can_read(p_society_id, transfer.id)
    ), '[]'::jsonb)
  );
END;
$$;

CREATE FUNCTION public.committee_transfer_receipts_list(
  p_society_id uuid,
  p_transfer_id uuid
) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM private.core_toolkit_authorize(
    p_society_id,
    ARRAY['admin', 'committee']::text[],
    false
  );
  IF NOT private.committee_transfer_can_read(p_society_id, p_transfer_id) THEN
    RAISE EXCEPTION 'Handover not found.' USING ERRCODE = 'P0002';
  END IF;
  RETURN COALESCE((
    SELECT jsonb_agg(
      jsonb_build_object(
        'id', receipt.id,
        'receipt_number', receipt.receipt_number,
        'issued_at', receipt.issued_at,
        'transfer_status', receipt.transfer_status,
        'inventory_version', receipt.inventory_version,
        'supersedes_receipt_id', receipt.supersedes_receipt_id
      ) ORDER BY receipt.issued_at DESC, receipt.id
    )
    FROM public.committee_transfer_receipts AS receipt
    WHERE receipt.society_id = p_society_id
      AND receipt.transfer_id = p_transfer_id
  ), '[]'::jsonb);
END;
$$;

CREATE FUNCTION public.committee_receipt_get(
  p_society_id uuid,
  p_receipt_id uuid
) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  result jsonb;
BEGIN
  PERFORM private.core_toolkit_authorize(
    p_society_id,
    ARRAY['admin', 'committee']::text[],
    false
  );
  SELECT jsonb_build_object(
    'id', receipt.id,
    'transfer_id', receipt.transfer_id,
    'receipt_number', receipt.receipt_number,
    'transfer_status', receipt.transfer_status,
    'inventory_version', receipt.inventory_version,
    'body', receipt.body,
    'issued_at', receipt.issued_at
  ) INTO result
  FROM public.committee_transfer_receipts AS receipt
  WHERE receipt.society_id = p_society_id
    AND receipt.id = p_receipt_id
    AND private.committee_transfer_can_read(p_society_id, receipt.transfer_id);
  IF result IS NULL THEN
    RAISE EXCEPTION 'Handover receipt not found.' USING ERRCODE = 'P0002';
  END IF;
  RETURN result;
END;
$$;

CREATE FUNCTION public.committee_releases_get(
  p_society_id uuid,
  p_transfer_id uuid
) RETURNS jsonb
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
        'id', release.id,
        'receipt_id', release.receipt_id,
        'status', release.status,
        'selected_files', release.selected_files,
        'selected_bytes', release.selected_bytes,
        'expires_at', release.expires_at,
        'version', release.version,
        'recipient_party_id', release.recipient_party_id,
        'items', COALESCE((
          SELECT jsonb_agg(
            jsonb_build_object(
              'id', item.id,
              'item_kind', item.item_kind,
              'file_name', item.file_name,
              'content_type', item.content_type,
              'size_bytes', item.size_bytes,
              'position', item.position
            ) ORDER BY item.position
          )
          FROM public.committee_release_items AS item
          WHERE item.society_id = release.society_id
            AND item.release_id = release.id
        ), '[]'::jsonb)
      ) ORDER BY release.created_at DESC, release.id
    )
    FROM public.committee_releases AS release
    WHERE release.society_id = p_society_id
      AND release.transfer_id = p_transfer_id
      AND (
        private.has_role(p_society_id, ARRAY['admin']::text[])
        OR EXISTS (
          SELECT 1
          FROM public.committee_transfer_parties AS party
          JOIN public.memberships AS membership
            ON membership.society_id = party.society_id
            AND membership.id = party.membership_id
          WHERE party.society_id = release.society_id
            AND party.id = release.recipient_party_id
            AND membership.user_id = auth.uid()
            AND membership.status = 'active'
        )
      )
  ), '[]'::jsonb);
END;
$$;

REVOKE ALL ON FUNCTION public.committee_release_prepare(
  uuid, uuid, uuid, uuid, uuid[], boolean, boolean, uuid, text
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.committee_release_prepare(
  uuid, uuid, uuid, uuid, uuid[], boolean, boolean, uuid, text
) TO authenticated;
REVOKE ALL ON FUNCTION public.committee_release_start(
  uuid, uuid, text, integer, uuid, text
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.committee_release_start(
  uuid, uuid, text, integer, uuid, text
) TO authenticated;
REVOKE ALL ON FUNCTION public.committee_release_revoke(
  uuid, uuid, integer, text, text
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.committee_release_revoke(
  uuid, uuid, integer, text, text
) TO authenticated;
REVOKE ALL ON FUNCTION public.committee_release_item_get(
  uuid, uuid, uuid, text
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.committee_release_item_get(
  uuid, uuid, uuid, text
) TO authenticated;
REVOKE ALL ON FUNCTION public.committee_transfers_list(uuid)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.committee_transfers_list(uuid)
  TO authenticated;
REVOKE ALL ON FUNCTION public.committee_transfer_receipts_list(uuid, uuid)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.committee_transfer_receipts_list(uuid, uuid)
  TO authenticated;
REVOKE ALL ON FUNCTION public.committee_receipt_get(uuid, uuid)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.committee_receipt_get(uuid, uuid)
  TO authenticated;
REVOKE ALL ON FUNCTION public.committee_releases_get(uuid, uuid)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.committee_releases_get(uuid, uuid)
  TO authenticated;
