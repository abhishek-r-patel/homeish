-- Add seven-day private releases, verified part manifests, receipts and synthetic drills.

CREATE TABLE public.exit_releases (
  id uuid PRIMARY KEY DEFAULT extensions.gen_random_uuid(),
  society_id uuid NOT NULL,
  exit_request_id uuid NOT NULL,
  recipient_name text NOT NULL
    CHECK (recipient_name = btrim(recipient_name) AND char_length(recipient_name) BETWEEN 1 AND 120),
  destination_confirmed boolean NOT NULL CHECK (destination_confirmed),
  encrypted_destination text NOT NULL
    CHECK (
      encrypted_destination = btrim(encrypted_destination)
      AND char_length(encrypted_destination) BETWEEN 3 AND 500
    ),
  manifest jsonb NOT NULL CHECK (jsonb_typeof(manifest) = 'array'),
  part_count integer NOT NULL CHECK (part_count BETWEEN 1 AND 500),
  file_count integer NOT NULL CHECK (file_count BETWEEN 1 AND 12500),
  byte_count bigint NOT NULL CHECK (byte_count BETWEEN 1 AND 9007199254740991),
  status text NOT NULL DEFAULT 'released'
    CHECK (status IN ('released', 'revoked', 'expired', 'acknowledged')),
  released_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  released_by uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz,
  revoked_by uuid REFERENCES public.profiles (id) ON DELETE RESTRICT,
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  request_id text NOT NULL CHECK (char_length(request_id) BETWEEN 1 AND 128),
  CONSTRAINT exit_releases_request_fkey
    FOREIGN KEY (society_id, exit_request_id)
    REFERENCES public.exit_requests (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT exit_releases_state_check CHECK (
    (status = 'released' AND revoked_at IS NULL AND revoked_by IS NULL)
    OR (status IN ('revoked', 'expired', 'acknowledged'))
  ),
  UNIQUE (society_id, id),
  UNIQUE (society_id, released_by, request_id)
);
CREATE INDEX exit_releases_request_idx
  ON public.exit_releases (society_id, exit_request_id, status, released_at DESC);
CREATE INDEX exit_releases_expiry_idx
  ON public.exit_releases (society_id, expires_at, status);
CREATE INDEX exit_releases_released_by_idx
  ON public.exit_releases (released_by);
CREATE INDEX exit_releases_revoked_by_idx
  ON public.exit_releases (revoked_by);

CREATE TABLE public.exit_receipts (
  id uuid PRIMARY KEY DEFAULT extensions.gen_random_uuid(),
  society_id uuid NOT NULL,
  exit_release_id uuid NOT NULL,
  verification_outcome text NOT NULL
    CHECK (verification_outcome IN ('verified', 'failed')),
  part_count integer NOT NULL CHECK (part_count >= 0),
  file_count integer NOT NULL CHECK (file_count >= 0),
  checksum_matches integer NOT NULL CHECK (checksum_matches >= 0),
  acknowledgement_text text NOT NULL
    CHECK (
      acknowledgement_text = btrim(acknowledgement_text)
      AND char_length(acknowledgement_text) BETWEEN 3 AND 1000
    ),
  acknowledged_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  acknowledged_by uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  request_id text NOT NULL CHECK (char_length(request_id) BETWEEN 1 AND 128),
  CONSTRAINT exit_receipts_release_fkey
    FOREIGN KEY (society_id, exit_release_id)
    REFERENCES public.exit_releases (society_id, id) ON DELETE RESTRICT,
  UNIQUE (society_id, id),
  UNIQUE (society_id, exit_release_id),
  UNIQUE (society_id, acknowledged_by, request_id)
);
CREATE INDEX exit_receipts_release_idx
  ON public.exit_receipts (society_id, exit_release_id, acknowledged_at);
CREATE INDEX exit_receipts_acknowledged_by_idx
  ON public.exit_receipts (acknowledged_by);

CREATE TABLE public.exit_drills (
  id uuid PRIMARY KEY DEFAULT extensions.gen_random_uuid(),
  society_id uuid NOT NULL REFERENCES public.societies (id) ON DELETE RESTRICT,
  trigger_kind text NOT NULL
    CHECK (trigger_kind IN ('monthly_reference', 'quarterly', 'custodian_change')),
  synthetic_item_count integer NOT NULL CHECK (synthetic_item_count >= 1),
  synthetic_original_bytes bigint NOT NULL CHECK (synthetic_original_bytes > 0),
  synthetic_saved_bytes bigint NOT NULL DEFAULT 0
    CHECK (
      synthetic_saved_bytes >= 0
      AND synthetic_saved_bytes <= synthetic_original_bytes
    ),
  outcome text NOT NULL CHECK (outcome IN ('passed', 'failed')),
  discrepancy text
    CHECK (
      discrepancy IS NULL
      OR (discrepancy = btrim(discrepancy) AND char_length(discrepancy) BETWEEN 3 AND 1000)
    ),
  completed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  completed_by uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  request_id text NOT NULL CHECK (char_length(request_id) BETWEEN 1 AND 128),
  UNIQUE (society_id, id),
  UNIQUE (society_id, completed_by, request_id)
);
CREATE INDEX exit_drills_society_idx
  ON public.exit_drills (society_id, completed_at DESC, trigger_kind);
CREATE INDEX exit_drills_completed_by_idx ON public.exit_drills (completed_by);

ALTER TABLE public.exit_releases ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.exit_receipts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.exit_drills ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.exit_releases, public.exit_receipts, public.exit_drills
  FROM PUBLIC, anon, authenticated, service_role;
CREATE POLICY exit_releases_no_direct_access
  ON public.exit_releases FOR ALL TO authenticated USING (false) WITH CHECK (false);
CREATE POLICY exit_receipts_no_direct_access
  ON public.exit_receipts FOR ALL TO authenticated USING (false) WITH CHECK (false);
CREATE POLICY exit_drills_no_direct_access
  ON public.exit_drills FOR ALL TO authenticated USING (false) WITH CHECK (false);
CREATE TRIGGER exit_releases_no_delete
  BEFORE DELETE ON public.exit_releases
  FOR EACH ROW EXECUTE FUNCTION private.reject_append_only_mutation();
CREATE TRIGGER exit_receipts_no_change
  BEFORE DELETE ON public.exit_receipts
  FOR EACH ROW EXECUTE FUNCTION private.reject_append_only_mutation();
CREATE TRIGGER exit_drills_no_change
  BEFORE UPDATE OR DELETE ON public.exit_drills
  FOR EACH ROW EXECUTE FUNCTION private.reject_append_only_mutation();

CREATE FUNCTION public.exit_release_create(
  p_society_id uuid,
  p_exit_request_id uuid,
  p_destination_confirmed boolean,
  p_request_id text
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  exit_request public.exit_requests;
  result_id uuid;
  manifest jsonb;
  part_count integer;
  file_count integer;
  byte_count bigint;
BEGIN
  PERFORM private.require_active_society_admin(p_society_id);
  SELECT * INTO exit_request
  FROM public.exit_requests
  WHERE society_id = p_society_id
    AND id = p_exit_request_id
    AND custodian_id = auth.uid()
    AND status = 'prepared'
  FOR UPDATE;
  IF NOT FOUND OR NOT p_destination_confirmed THEN
    RAISE EXCEPTION 'Reconfirm the current admin, complete inventory and protected destination.'
      USING ERRCODE = '40001';
  END IF;
  SELECT jsonb_agg(
    jsonb_build_object(
      'itemId', item.id,
      'sourceVersion', item.source_version,
      'checksum', item.checksum,
      'inclusionState', item.inclusion_state,
      'bucket', item.bucket,
      'path', item.object_path,
      'byteCount', item.byte_count
    ) ORDER BY item.source_kind, item.source_name, item.id
  ),
  ceil(count(*)::numeric / 25)::integer,
  count(*) FILTER (WHERE item.inclusion_state = 'ready'),
  COALESCE(sum(item.byte_count) FILTER (WHERE item.inclusion_state = 'ready'), 0)
  INTO manifest, part_count, file_count, byte_count
  FROM public.exit_items AS item
  WHERE item.society_id = p_society_id
    AND item.exit_request_id = p_exit_request_id
    AND item.inclusion_state = 'ready';
  IF part_count < 1 OR part_count > 500
    OR file_count < 1 OR file_count > 12500
    OR byte_count < 1
  THEN
    RAISE EXCEPTION 'Prepare verified items before release.' USING ERRCODE = '22023';
  END IF;
  INSERT INTO public.exit_releases (
    society_id, exit_request_id, recipient_name, destination_confirmed,
    encrypted_destination, manifest, part_count, file_count, byte_count,
    expires_at, released_by, request_id
  ) VALUES (
    p_society_id, p_exit_request_id, exit_request.recipient_name, true,
    exit_request.destination, manifest, part_count, file_count, byte_count,
    clock_timestamp() + interval '7 days', auth.uid(), p_request_id
  )
  RETURNING id INTO result_id;
  UPDATE public.exit_requests
  SET status = 'released', version = version + 1,
    updated_at = clock_timestamp(), updated_by = auth.uid()
  WHERE society_id = p_society_id AND id = p_exit_request_id;
  INSERT INTO public.audit_logs (
    society_id, actor_id, actor_role, action, entity_type, entity_id,
    "after", request_id
  ) VALUES (
    p_society_id, auth.uid(), 'admin', 'privacy.exit_release.create',
    'exit_release', result_id::text,
    jsonb_build_object(
      'part_count', part_count,
      'file_count', file_count,
      'byte_count', byte_count
    ),
    p_request_id
  );
  PERFORM private.create_notification(
    p_society_id, membership.user_id, 'privacy_exit_release',
    'A private society-copy was released',
    'Verify the protected destination, bounded parts and offline receipt.',
    'exit_release', result_id, p_request_id
  )
  FROM public.memberships AS membership
  WHERE membership.society_id = p_society_id
    AND membership.status = 'active'
    AND membership.roles && ARRAY['admin', 'committee']::text[]
    AND membership.user_id <> auth.uid();
  RETURN result_id;
END;
$$;
REVOKE ALL ON FUNCTION public.exit_release_create(uuid, uuid, boolean, text)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.exit_release_create(uuid, uuid, boolean, text)
  TO authenticated;

CREATE FUNCTION public.exit_release_get(
  p_society_id uuid,
  p_release_id uuid
) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  release public.exit_releases;
BEGIN
  SELECT * INTO release
  FROM public.exit_releases
  WHERE society_id = p_society_id
    AND id = p_release_id
    AND released_by = auth.uid()
    AND status = 'released'
    AND expires_at > clock_timestamp();
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Release is unavailable, expired or revoked.'
      USING ERRCODE = '42501';
  END IF;
  RETURN jsonb_build_object(
    'id', release.id,
    'exit_request_id', release.exit_request_id,
    'recipient_name', release.recipient_name,
    'destination', release.encrypted_destination,
    'manifest', release.manifest,
    'part_count', release.part_count,
    'file_count', release.file_count,
    'byte_count', release.byte_count::text,
    'expires_at', release.expires_at
  );
END;
$$;
REVOKE ALL ON FUNCTION public.exit_release_get(uuid, uuid)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.exit_release_get(uuid, uuid) TO authenticated;

CREATE FUNCTION public.exit_releases_list(
  p_society_id uuid
) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM private.require_active_society_admin(p_society_id);
  RETURN COALESCE((
    SELECT jsonb_agg(
      jsonb_build_object(
        'id', release.id,
        'exit_request_id', release.exit_request_id,
        'recipient_name', release.recipient_name,
        'destination', release.encrypted_destination,
        'manifest', release.manifest,
        'part_count', release.part_count,
        'file_count', release.file_count,
        'byte_count', release.byte_count::text,
        'expires_at', release.expires_at,
        'status', release.status,
        'has_receipt', EXISTS (
          SELECT 1
          FROM public.exit_receipts AS receipt
          WHERE receipt.society_id = p_society_id
            AND receipt.exit_release_id = release.id
        )
      ) ORDER BY release.released_at DESC, release.id
    )
    FROM public.exit_releases AS release
    JOIN public.exit_requests AS exit_request
      ON exit_request.society_id = release.society_id
      AND exit_request.id = release.exit_request_id
    WHERE release.society_id = p_society_id
      AND exit_request.custodian_id = auth.uid()
  ), '[]'::jsonb);
END;
$$;
REVOKE ALL ON FUNCTION public.exit_releases_list(uuid)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.exit_releases_list(uuid) TO authenticated;

CREATE FUNCTION public.exit_release_revoke(
  p_society_id uuid,
  p_release_id uuid,
  p_reason text,
  p_request_id text
) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM private.require_active_society_admin(p_society_id);
  UPDATE public.exit_releases
  SET
    status = 'revoked',
    revoked_at = clock_timestamp(),
    revoked_by = auth.uid(),
    version = version + 1
  WHERE society_id = p_society_id
    AND id = p_release_id
    AND status = 'released';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Release changed. Refresh and retry.' USING ERRCODE = '40001';
  END IF;
  UPDATE public.exit_requests
  SET
    status = 'revoked',
    version = version + 1,
    updated_at = clock_timestamp(),
    updated_by = auth.uid()
  WHERE society_id = p_society_id
    AND id = (
      SELECT exit_request_id FROM public.exit_releases
      WHERE society_id = p_society_id AND id = p_release_id
    );
  INSERT INTO public.audit_logs (
    society_id, actor_id, actor_role, action, entity_type, entity_id,
    "after", request_id
  ) VALUES (
    p_society_id, auth.uid(), 'admin', 'privacy.exit_release.revoke',
    'exit_release', p_release_id::text,
    jsonb_build_object('reason', btrim(p_reason)), p_request_id
  );
END;
$$;
REVOKE ALL ON FUNCTION public.exit_release_revoke(uuid, uuid, text, text)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.exit_release_revoke(uuid, uuid, text, text)
  TO authenticated;

CREATE FUNCTION public.exit_request_custodian_replace(
  p_society_id uuid,
  p_exit_request_id uuid,
  p_authority_reference text,
  p_expected_version integer,
  p_reason text,
  p_request_id text
) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  exit_request public.exit_requests;
BEGIN
  PERFORM private.require_active_society_admin(p_society_id);
  SELECT * INTO exit_request
  FROM public.exit_requests
  WHERE society_id = p_society_id AND id = p_exit_request_id
  FOR UPDATE;
  IF NOT FOUND
    OR exit_request.version IS DISTINCT FROM p_expected_version
    OR exit_request.custodian_id = auth.uid()
    OR exit_request.status = 'acknowledged'
    OR char_length(btrim(COALESCE(p_authority_reference, ''))) < 3
    OR char_length(btrim(COALESCE(p_reason, ''))) < 3
  THEN
    RAISE EXCEPTION 'Custodian replacement is stale or unavailable.'
      USING ERRCODE = '40001';
  END IF;
  UPDATE public.exit_releases
  SET
    status = 'revoked',
    revoked_at = clock_timestamp(),
    revoked_by = auth.uid(),
    version = version + 1
  WHERE society_id = p_society_id
    AND exit_request_id = p_exit_request_id
    AND status = 'released';
  UPDATE public.exit_requests
  SET
    custodian_id = auth.uid(),
    authority_reference = btrim(p_authority_reference),
    identity_confirmed_at = clock_timestamp(),
    status = 'draft',
    version = version + 1,
    updated_at = clock_timestamp(),
    updated_by = auth.uid()
  WHERE society_id = p_society_id AND id = p_exit_request_id;
  INSERT INTO public.audit_logs (
    society_id, actor_id, actor_role, action, entity_type, entity_id,
    "after", request_id
  ) VALUES (
    p_society_id, auth.uid(), 'admin', 'privacy.exit_custodian.replace',
    'exit_request', p_exit_request_id::text,
    jsonb_build_object(
      'previous_custodian_id', exit_request.custodian_id,
      'reason', btrim(p_reason)
    ),
    p_request_id
  );
  PERFORM private.create_notification(
    p_society_id, membership.user_id, 'privacy_exit_change',
    'Society-copy custodian changed',
    'The current authority and prior live releases were replaced. Review the society-copy request.',
    'exit_request', p_exit_request_id, p_request_id
  )
  FROM public.memberships AS membership
  WHERE membership.society_id = p_society_id
    AND membership.status = 'active'
    AND membership.roles && ARRAY['admin', 'committee']::text[]
    AND membership.user_id <> auth.uid();
END;
$$;
REVOKE ALL ON FUNCTION public.exit_request_custodian_replace(
  uuid, uuid, text, integer, text, text
) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.exit_request_custodian_replace(
  uuid, uuid, text, integer, text, text
) TO authenticated;

CREATE FUNCTION public.exit_receipt_record(
  p_society_id uuid,
  p_release_id uuid,
  p_outcome text,
  p_checksum_matches integer,
  p_acknowledgement text,
  p_request_id text
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  release public.exit_releases;
  result_id uuid;
BEGIN
  SELECT * INTO release
  FROM public.exit_releases
  WHERE society_id = p_society_id
    AND id = p_release_id
    AND released_by = auth.uid()
    AND status = 'released'
    AND expires_at > clock_timestamp()
  FOR UPDATE;
  IF NOT FOUND OR p_outcome NOT IN ('verified', 'failed')
    OR p_checksum_matches < 0 OR p_checksum_matches > release.file_count
    OR p_outcome = 'verified' AND p_checksum_matches <> release.file_count
  THEN
    RAISE EXCEPTION 'Release receipt access is not available.'
      USING ERRCODE = '42501';
  END IF;
  INSERT INTO public.exit_receipts (
    society_id, exit_release_id, verification_outcome, part_count,
    file_count, checksum_matches, acknowledgement_text,
    acknowledged_by, request_id
  ) VALUES (
    p_society_id, release.id, p_outcome, release.part_count, release.file_count,
    p_checksum_matches, btrim(p_acknowledgement), auth.uid(), p_request_id
  )
  RETURNING id INTO result_id;
  IF p_outcome = 'verified' THEN
    UPDATE public.exit_releases
    SET status = 'acknowledged', version = version + 1
    WHERE society_id = p_society_id AND id = release.id;
    UPDATE public.exit_requests
    SET status = 'acknowledged', version = version +     2,
      updated_at = clock_timestamp(), updated_by = auth.uid()
    WHERE society_id = p_society_id AND id = release.exit_request_id;
  END IF;
  INSERT INTO public.audit_logs (
    society_id, actor_id, actor_role, action, entity_type, entity_id,
    "after", request_id
  ) VALUES (
    p_society_id, auth.uid(), 'admin', 'privacy.exit_receipt.record',
    'exit_receipt', result_id::text,
    jsonb_build_object('outcome', p_outcome), p_request_id
  );
  RETURN result_id;
END;
$$;
REVOKE ALL ON FUNCTION public.exit_receipt_record(
  uuid, uuid, text, integer, text, text
) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.exit_receipt_record(
  uuid, uuid, text, integer, text, text
) TO authenticated;

CREATE FUNCTION public.exit_drill_record(
  p_society_id uuid,
  p_trigger_kind text,
  p_synthetic_item_count integer,
  p_synthetic_original_bytes bigint,
  p_synthetic_saved_bytes bigint,
  p_outcome text,
  p_discrepancy text,
  p_request_id text
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  result_id uuid;
BEGIN
  PERFORM private.require_active_society_admin(p_society_id);
  INSERT INTO public.exit_drills (
    society_id, trigger_kind, synthetic_item_count,
    synthetic_original_bytes, synthetic_saved_bytes,
    outcome, discrepancy, completed_by, request_id
  ) VALUES (
    p_society_id, p_trigger_kind, p_synthetic_item_count,
    p_synthetic_original_bytes, p_synthetic_saved_bytes, p_outcome,
    NULLIF(btrim(p_discrepancy), ''), auth.uid(), p_request_id
  )
  RETURNING id INTO result_id;
  RETURN result_id;
END;
$$;
REVOKE ALL ON FUNCTION public.exit_drill_record(
  uuid, text, integer, bigint, bigint, text, text, text
) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.exit_drill_record(
  uuid, text, integer, bigint, bigint, text, text, text
) TO authenticated;

CREATE FUNCTION public.privacy_followups_run(
  p_society_id uuid,
  p_period_key text
) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  created integer := 0;
  case_row record;
  hold record;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'Service role is required.' USING ERRCODE = '42501';
  END IF;
  PERFORM public.privacy_narrative_expire_run();
  UPDATE public.exit_releases
  SET
    recipient_name = '[Expired]',
    encrypted_destination = '[Expired]',
    manifest = '[]'::jsonb
  WHERE society_id = p_society_id
    AND released_at < clock_timestamp() - interval '2 years'
    AND manifest <> '[]'::jsonb;
  UPDATE public.exit_receipts
  SET acknowledgement_text = '[Expired after two-year retention]'
  WHERE society_id = p_society_id
    AND acknowledged_at < clock_timestamp() - interval '2 years'
    AND acknowledgement_text <> '[Expired after two-year retention]';
  UPDATE public.preservation_holds
  SET
    status = 'expired',
    released_at = clock_timestamp(),
    released_by = created_by,
    updated_at = clock_timestamp(),
    updated_by = created_by
  WHERE society_id = p_society_id
    AND status = 'active'
    AND ends_on < private.preservation_today(p_society_id);
  FOR hold IN
    SELECT *
    FROM public.preservation_holds
    WHERE society_id = p_society_id
      AND status = 'active'
      AND ends_on IN (
        private.preservation_today(p_society_id) + 14,
        private.preservation_today(p_society_id) + 3
      )
  LOOP
    PERFORM private.create_notification(
      p_society_id, hold.created_by, 'privacy_update',
      'Preservation expires soon',
      'Review the one-record hold ending ' || hold.ends_on::text || '.',
      'preservation_hold', hold.id,
      'privacy-hold-' || p_period_key || '-' || hold.id::text
    );
    created := created + 1;
  END LOOP;
  FOR case_row IN
    SELECT *
    FROM public.privacy_cases
    WHERE society_id = p_society_id
      AND status IN ('submitted', 'reviewing', 'awaiting_nominee')
      AND opened_at::date IN (
        private.preservation_today(p_society_id) - 7,
        private.preservation_today(p_society_id) - 21
      )
  LOOP
    PERFORM private.create_notification(
      p_society_id,
      COALESCE(case_row.assigned_reviewer_id, (
        SELECT membership.user_id FROM public.memberships AS membership
        WHERE membership.society_id = p_society_id
          AND membership.status = 'active'
          AND 'admin' = ANY(membership.roles)
        ORDER BY membership.created_at
        LIMIT 1
      )),
      'privacy_update',
      'Privacy request still open',
      'Review the private request and record the next decision.',
      'privacy_case', case_row.id,
      'privacy-case-' || p_period_key || '-' || case_row.id::text
    );
    created := created + 1;
  END LOOP;
  RETURN created;
END;
$$;
REVOKE ALL ON FUNCTION public.privacy_followups_run(uuid, text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.privacy_followups_run(uuid, text)
  TO service_role;
