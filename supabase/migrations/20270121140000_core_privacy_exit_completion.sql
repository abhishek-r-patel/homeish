-- Complete hold races, storage crossings and byte-bounded private releases.
CREATE TABLE public.storage_capacity_threshold_events (
  id uuid PRIMARY KEY DEFAULT extensions.gen_random_uuid(),
  society_id uuid NOT NULL REFERENCES public.societies (id) ON DELETE RESTRICT,
  measured_on date NOT NULL,
  threshold_percent integer NOT NULL CHECK (threshold_percent IN (80, 95)),
  measured_bytes bigint NOT NULL CHECK (measured_bytes >= 0),
  capacity_bytes bigint NOT NULL CHECK (capacity_bytes > 0),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (society_id, measured_on, threshold_percent)
);
ALTER TABLE public.storage_capacity_threshold_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.storage_capacity_threshold_events
  FROM PUBLIC, anon, authenticated, service_role;
CREATE POLICY storage_capacity_threshold_events_no_direct_access
  ON public.storage_capacity_threshold_events
  FOR ALL TO authenticated USING (false) WITH CHECK (false);
CREATE INDEX storage_capacity_threshold_events_society_idx
  ON public.storage_capacity_threshold_events (
    society_id,
    measured_on DESC,
    threshold_percent
  );
CREATE TRIGGER storage_capacity_threshold_events_no_change
  BEFORE UPDATE OR DELETE ON public.storage_capacity_threshold_events
  FOR EACH ROW EXECUTE FUNCTION private.reject_append_only_mutation();
CREATE TRIGGER storage_capacity_threshold_events_no_truncate
  BEFORE TRUNCATE ON public.storage_capacity_threshold_events
  FOR EACH STATEMENT EXECUTE FUNCTION private.reject_append_only_mutation();

CREATE OR REPLACE FUNCTION public.preservation_hold_create(
  p_society_id uuid,
  p_source_kind text,
  p_source_id uuid,
  p_reason text,
  p_ends_on date,
  p_client_request_id uuid,
  p_request_id text
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  today date;
  result_id uuid;
BEGIN
  PERFORM private.require_active_society_admin(p_society_id);
  today := private.preservation_today(p_society_id);
  PERFORM pg_advisory_xact_lock(
    hashtextextended(
      p_society_id::text || ':' || p_source_kind || ':' || p_source_id::text ||
      ':privacy.preservation_hold',
      0
    )
  );
  SELECT id INTO result_id
  FROM public.preservation_holds
  WHERE society_id = p_society_id
    AND created_by = auth.uid()
    AND client_request_id = p_client_request_id;
  IF result_id IS NOT NULL THEN
    RETURN result_id;
  END IF;
  IF NOT private.preservation_source_valid(
    p_society_id, p_source_kind, p_source_id
  )
    OR p_reason IS NULL
    OR char_length(btrim(p_reason)) NOT BETWEEN 3 AND 1000
    OR p_ends_on IS NULL
    OR p_ends_on < today
    OR p_ends_on > today + 90
    OR EXISTS (
      SELECT 1
      FROM public.preservation_holds
      WHERE society_id = p_society_id
        AND source_kind = p_source_kind
        AND source_id = p_source_id
        AND status = 'active'
        AND ends_on >= today
    )
  THEN
    RAISE EXCEPTION 'Choose one eligible record and an end date within 90 days.'
      USING ERRCODE = '22023';
  END IF;
  INSERT INTO public.preservation_holds (
    society_id, source_kind, source_id, reason, starts_on, ends_on,
    client_request_id, created_by, updated_by
  ) VALUES (
    p_society_id, p_source_kind, p_source_id, btrim(p_reason),
    today, p_ends_on, p_client_request_id, auth.uid(), auth.uid()
  )
  ON CONFLICT (society_id, created_by, client_request_id) DO NOTHING
  RETURNING id INTO result_id;
  IF result_id IS NULL THEN
    SELECT id INTO result_id
    FROM public.preservation_holds
    WHERE society_id = p_society_id
      AND created_by = auth.uid()
      AND client_request_id = p_client_request_id;
    RETURN result_id;
  END IF;
  INSERT INTO public.preservation_events (
    society_id, hold_id, action, next_end_date, actor_id, request_id
  ) VALUES (
    p_society_id, result_id, 'created', p_ends_on, auth.uid(), p_request_id
  );
  INSERT INTO public.audit_logs (
    society_id, actor_id, actor_role, action, entity_type, entity_id,
    "after", request_id
  ) VALUES (
    p_society_id, auth.uid(), 'admin', 'privacy.preservation_hold.create',
    'preservation_hold', result_id::text,
    jsonb_build_object(
      'source_kind', p_source_kind,
      'source_id', p_source_id,
      'ends_on', p_ends_on
    ),
    p_request_id
  );
  RETURN result_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.preservation_hold_extend(
  p_society_id uuid,
  p_hold_id uuid,
  p_new_end_date date,
  p_reason text,
  p_expected_version integer,
  p_request_id text
) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  hold public.preservation_holds;
BEGIN
  PERFORM private.require_active_society_admin(p_society_id);
  SELECT * INTO hold
  FROM public.preservation_holds
  WHERE society_id = p_society_id AND id = p_hold_id AND status = 'active'
  FOR UPDATE;
  IF NOT FOUND
    OR hold.version IS DISTINCT FROM p_expected_version
    OR hold.extension_count >= 1
    OR p_reason IS NULL
    OR char_length(btrim(p_reason)) NOT BETWEEN 3 AND 1000
    OR p_new_end_date <= hold.ends_on
    OR p_new_end_date > hold.starts_on + 180
    OR p_new_end_date < private.preservation_today(p_society_id)
  THEN
    RAISE EXCEPTION 'Only one extension and at most 180 cumulative days are allowed.'
      USING ERRCODE = '22023';
  END IF;
  UPDATE public.preservation_holds
  SET
    ends_on = p_new_end_date,
    extension_count = 1,
    version = version + 1,
    updated_at = clock_timestamp(),
    updated_by = auth.uid()
  WHERE society_id = p_society_id AND id = p_hold_id;
  INSERT INTO public.preservation_events (
    society_id, hold_id, action, previous_end_date, next_end_date,
    actor_id, request_id
  ) VALUES (
    p_society_id, p_hold_id, 'extended', hold.ends_on, p_new_end_date,
    auth.uid(), p_request_id
  );
  INSERT INTO public.audit_logs (
    society_id, actor_id, actor_role, action, entity_type, entity_id,
    "after", request_id
  ) VALUES (
    p_society_id, auth.uid(), 'admin', 'privacy.preservation_hold.extend',
    'preservation_hold', p_hold_id::text,
    jsonb_build_object('reason', btrim(p_reason), 'ends_on', p_new_end_date),
    p_request_id
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.storage_snapshot_run(
  p_measured_on date
) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  inserted integer;
  crossing record;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'Service role is required.' USING ERRCODE = '42501';
  END IF;
  IF p_measured_on IS NULL THEN
    RAISE EXCEPTION 'Measurement date is required.' USING ERRCODE = '22023';
  END IF;
  INSERT INTO public.society_storage_snapshots (
    society_id, bucket, category, object_count, size_bytes,
    missing_reference_count, measured_on
  )
  SELECT
    split_part(object.name, '/', 1)::uuid,
    object.bucket_id,
    private.storage_bucket_category(object.bucket_id),
    count(*),
    COALESCE(sum(
      CASE
        WHEN (object.metadata ->> 'size') ~ '^[0-9]+$'
          THEN (object.metadata ->> 'size')::bigint
        ELSE 0
      END
    ), 0),
    count(*) FILTER (
      WHERE private.storage_bucket_category(object.bucket_id) = 'unknown'
    ),
    p_measured_on
  FROM storage.objects AS object
  JOIN public.societies AS society
    ON society.id::text = split_part(object.name, '/', 1)
  GROUP BY 1, 2, 3
  ON CONFLICT (society_id, bucket, category, measured_on)
  DO NOTHING;
  INSERT INTO public.society_storage_snapshots (
    society_id, bucket, category, object_count, size_bytes,
    missing_reference_count, measured_on
  )
  SELECT
    society.id, 'no-objects', 'unknown', 0, 0, 0, p_measured_on
  FROM public.societies AS society
  WHERE NOT EXISTS (
    SELECT 1
    FROM public.society_storage_snapshots AS snapshot
    WHERE snapshot.society_id = society.id
      AND snapshot.measured_on = p_measured_on
  )
  ON CONFLICT (society_id, bucket, category, measured_on) DO NOTHING;
  GET DIAGNOSTICS inserted = ROW_COUNT;
  FOR crossing IN
    WITH totals AS (
      SELECT
        snapshot.society_id,
        sum(snapshot.size_bytes) AS measured_bytes,
        COALESCE((
          SELECT sum(previous.size_bytes)
          FROM public.society_storage_snapshots AS previous
          WHERE previous.society_id = snapshot.society_id
            AND previous.measured_on = (
              SELECT max(older.measured_on)
              FROM public.society_storage_snapshots AS older
              WHERE older.society_id = snapshot.society_id
                AND older.measured_on < p_measured_on
            )
        ), 0) AS previous_bytes
      FROM public.society_storage_snapshots AS snapshot
      WHERE snapshot.measured_on = p_measured_on
      GROUP BY snapshot.society_id
    )
    SELECT
      totals.society_id,
      totals.measured_bytes,
      totals.previous_bytes,
      capacity.capacity_bytes,
      threshold.percent
    FROM totals
    CROSS JOIN LATERAL (
      SELECT capacity_review.capacity_bytes
      FROM public.storage_capacity_reviews AS capacity_review
      ORDER BY reviewed_on DESC, created_at DESC
      LIMIT 1
    ) AS capacity
    CROSS JOIN (VALUES (80), (95)) AS threshold(percent)
    WHERE totals.measured_bytes * 100 >= capacity.capacity_bytes * threshold.percent
      AND totals.previous_bytes * 100 < capacity.capacity_bytes * threshold.percent
  LOOP
    INSERT INTO public.storage_capacity_threshold_events (
      society_id, measured_on, threshold_percent,
      measured_bytes, capacity_bytes
    ) VALUES (
      crossing.society_id, p_measured_on, crossing.percent,
      crossing.measured_bytes, crossing.capacity_bytes
    )
    ON CONFLICT (society_id, measured_on, threshold_percent) DO NOTHING;
  END LOOP;
  RETURN inserted;
END;
$$;

CREATE OR REPLACE FUNCTION public.exit_release_create(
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
  SELECT id INTO result_id
  FROM public.exit_releases
  WHERE society_id = p_society_id
    AND exit_request_id = p_exit_request_id
    AND released_by = auth.uid()
    AND request_id = p_request_id;
  IF result_id IS NOT NULL THEN
    IF p_destination_confirmed IS NOT TRUE THEN
      RAISE EXCEPTION 'Replay does not match the confirmed release.'
        USING ERRCODE = '22023';
    END IF;
    RETURN result_id;
  END IF;
  SELECT * INTO exit_request
  FROM public.exit_requests
  WHERE society_id = p_society_id
    AND id = p_exit_request_id
    AND custodian_id = auth.uid()
    AND status = 'prepared'
  FOR UPDATE;
  IF NOT FOUND OR p_destination_confirmed IS NOT TRUE THEN
    RAISE EXCEPTION 'Reconfirm the current admin, complete inventory and protected destination.'
      USING ERRCODE = '40001';
  END IF;
  IF EXISTS (
    SELECT 1
    FROM public.exit_items AS item
    WHERE item.society_id = p_society_id
      AND item.exit_request_id = p_exit_request_id
      AND item.inclusion_state = 'ready'
      AND item.byte_count > 25000000
  ) THEN
    RAISE EXCEPTION 'A single source file exceeds the 25 MB part limit.'
      USING ERRCODE = '22023';
  END IF;
  WITH RECURSIVE ordered AS (
    SELECT
      item.*,
      row_number() OVER (
        ORDER BY item.source_kind, item.source_name, item.id
      ) AS row_number
    FROM public.exit_items AS item
    WHERE item.society_id = p_society_id
      AND item.exit_request_id = p_exit_request_id
      AND item.inclusion_state = 'ready'
  ),
  packed AS (
    SELECT
      ordered.row_number,
      ordered.id,
      ordered.source_version,
      ordered.checksum,
      ordered.inclusion_state,
      ordered.bucket,
      ordered.object_path,
      ordered.byte_count,
      1 AS part_number,
      1 AS part_files,
      ordered.byte_count AS part_bytes
    FROM ordered
    WHERE ordered.row_number = 1
    UNION ALL
    SELECT
      ordered.row_number,
      ordered.id,
      ordered.source_version,
      ordered.checksum,
      ordered.inclusion_state,
      ordered.bucket,
      ordered.object_path,
      ordered.byte_count,
      packed.part_number + CASE
        WHEN packed.part_files >= 25
          OR packed.part_bytes + ordered.byte_count > 25000000
          THEN 1 ELSE 0
        END,
      CASE
        WHEN packed.part_files >= 25
          OR packed.part_bytes + ordered.byte_count > 25000000
          THEN 1 ELSE packed.part_files + 1
        END,
      CASE
        WHEN packed.part_files >= 25
          OR packed.part_bytes + ordered.byte_count > 25000000
          THEN ordered.byte_count ELSE packed.part_bytes + ordered.byte_count
        END
    FROM packed
    JOIN ordered ON ordered.row_number = packed.row_number + 1
  )
  SELECT
    COALESCE(jsonb_agg(
      jsonb_build_object(
        'itemId', packed.id,
        'sourceVersion', packed.source_version,
        'checksum', packed.checksum,
        'inclusionState', packed.inclusion_state,
        'bucket', packed.bucket,
        'path', packed.object_path,
        'byteCount', packed.byte_count::text,
        'partNumber', packed.part_number
      ) ORDER BY packed.row_number
    ), '[]'::jsonb),
    COALESCE(max(packed.part_number), 0)::integer,
    count(packed.id)::integer,
    COALESCE(sum(packed.byte_count), 0)::bigint
  INTO manifest, part_count, file_count, byte_count
  FROM packed;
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

CREATE OR REPLACE FUNCTION public.exit_release_get(
  p_society_id uuid,
  p_release_id uuid
) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  release_row public.exit_releases;
BEGIN
  PERFORM private.require_active_society_admin(p_society_id);
  SELECT saved_release.*
  INTO release_row
  FROM public.exit_releases AS saved_release
  JOIN public.exit_requests AS exit_request
    ON exit_request.society_id = saved_release.society_id
    AND exit_request.id = saved_release.exit_request_id
  WHERE saved_release.society_id = p_society_id
    AND saved_release.id = p_release_id
    AND saved_release.released_by = auth.uid()
    AND exit_request.custodian_id = auth.uid()
    AND saved_release.status = 'released'
    AND saved_release.expires_at > clock_timestamp();
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Release is unavailable, expired or revoked.'
      USING ERRCODE = '42501';
  END IF;
  RETURN jsonb_build_object(
    'id', release_row.id,
    'exit_request_id', release_row.exit_request_id,
    'recipient_name', release_row.recipient_name,
    'destination', release_row.encrypted_destination,
    'manifest', release_row.manifest,
    'part_count', release_row.part_count,
    'file_count', release_row.file_count,
    'byte_count', release_row.byte_count::text,
    'expires_at', release_row.expires_at
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.exit_receipt_record(
  p_society_id uuid,
  p_release_id uuid,
  p_outcome text,
  p_checksum_matches integer,
  p_acknowledgement text,
  p_request_id text
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  release_row public.exit_releases;
  result_id uuid;
  existing_outcome text;
  existing_checksum_matches integer;
  existing_acknowledgement text;
BEGIN
  PERFORM private.require_active_society_admin(p_society_id);
  PERFORM pg_advisory_xact_lock(
    hashtextextended(
      p_society_id::text || ':' || p_release_id::text || ':' ||
      p_request_id || ':privacy.exit_receipt',
      0
    )
  );
  SELECT
    id, verification_outcome, checksum_matches, acknowledgement_text
    INTO
      result_id, existing_outcome, existing_checksum_matches,
      existing_acknowledgement
  FROM public.exit_receipts
  WHERE society_id = p_society_id
    AND exit_release_id = p_release_id
    AND acknowledged_by = auth.uid()
    AND request_id = p_request_id;
  IF result_id IS NOT NULL THEN
    IF existing_outcome IS DISTINCT FROM p_outcome
      OR existing_checksum_matches IS DISTINCT FROM p_checksum_matches
      OR existing_acknowledgement IS DISTINCT FROM btrim(p_acknowledgement)
    THEN
      RAISE EXCEPTION 'Replay does not match the recorded receipt.'
        USING ERRCODE = '22023';
    END IF;
    RETURN result_id;
  END IF;
  SELECT saved_release.*
  INTO release_row
  FROM public.exit_releases AS saved_release
  JOIN public.exit_requests AS exit_request
    ON exit_request.society_id = saved_release.society_id
    AND exit_request.id = saved_release.exit_request_id
  WHERE saved_release.society_id = p_society_id
    AND saved_release.id = p_release_id
    AND saved_release.released_by = auth.uid()
    AND exit_request.custodian_id = auth.uid()
    AND saved_release.status = 'released'
    AND saved_release.expires_at > clock_timestamp()
  FOR UPDATE;
  IF NOT FOUND OR p_outcome NOT IN ('verified', 'failed')
    OR p_checksum_matches < 0 OR p_checksum_matches > release_row.file_count
    OR p_outcome = 'verified'
      AND p_checksum_matches <> release_row.file_count
    OR char_length(btrim(COALESCE(p_acknowledgement, ''))) NOT BETWEEN 3 AND 1000
  THEN
    RAISE EXCEPTION 'Release receipt access is not available.'
      USING ERRCODE = '42501';
  END IF;
  INSERT INTO public.exit_receipts (
    society_id, exit_release_id, verification_outcome, part_count,
    file_count, checksum_matches, acknowledgement_text,
    acknowledged_by, request_id
  ) VALUES (
    p_society_id, release_row.id, p_outcome, release_row.part_count,
    release_row.file_count,
    p_checksum_matches, btrim(p_acknowledgement), auth.uid(), p_request_id
  )
  ON CONFLICT (society_id, acknowledged_by, request_id) DO NOTHING
  RETURNING id INTO result_id;
  IF result_id IS NULL THEN
    SELECT id INTO result_id
    FROM public.exit_receipts
    WHERE society_id = p_society_id
      AND acknowledged_by = auth.uid()
      AND request_id = p_request_id;
    RETURN result_id;
  END IF;
  IF p_outcome = 'verified' THEN
    UPDATE public.exit_releases
    SET status = 'acknowledged', version = version + 1
    WHERE society_id = p_society_id AND id = release_row.id;
    UPDATE public.exit_requests
    SET status = 'acknowledged', version = version + 2,
      updated_at = clock_timestamp(), updated_by = auth.uid()
    WHERE society_id = p_society_id AND id = release_row.exit_request_id;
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

CREATE OR REPLACE FUNCTION public.privacy_followups_run(
  p_society_id uuid,
  p_period_key text
) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  created integer := 0;
  case_row record;
  hold record;
  recipient record;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'Service role is required.' USING ERRCODE = '42501';
  END IF;
  UPDATE public.privacy_cases
  SET narrative = NULL
  WHERE society_id = p_society_id
    AND narrative IS NOT NULL
    AND narrative_expires_on IS NOT NULL
    AND narrative_expires_on <= current_date;
  UPDATE public.exit_releases
  SET status = 'expired', version = version + 1
  WHERE society_id = p_society_id
    AND status = 'released'
    AND expires_at <= clock_timestamp();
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
  FOR hold IN
    SELECT *
    FROM public.preservation_holds
    WHERE society_id = p_society_id
      AND status = 'active'
      AND ends_on < private.preservation_today(p_society_id)
    FOR UPDATE
  LOOP
    UPDATE public.preservation_holds
    SET
      status = 'expired',
      released_at = clock_timestamp(),
      released_by = hold.created_by,
      updated_at = clock_timestamp(),
      updated_by = hold.created_by
    WHERE society_id = p_society_id AND id = hold.id;
    INSERT INTO public.preservation_events (
      society_id, hold_id, action, previous_end_date, next_end_date,
      actor_id, request_id
    ) VALUES (
      p_society_id, hold.id, 'expired', hold.ends_on, hold.ends_on,
      hold.created_by, 'privacy-hold-expired-' || p_period_key || '-' ||
        hold.id::text
    );
  END LOOP;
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
        SELECT membership.user_id
        FROM public.memberships AS membership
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
  IF extract(day FROM private.preservation_today(p_society_id)) = 1
    AND extract(month FROM private.preservation_today(p_society_id))::integer
      % 3 = 0
  THEN
    FOR recipient IN
      SELECT DISTINCT membership.user_id
      FROM public.memberships AS membership
      WHERE membership.society_id = p_society_id
        AND membership.status = 'active'
        AND membership.roles && ARRAY['admin']::text[]
    LOOP
      PERFORM private.create_notification(
        p_society_id, recipient.user_id, 'privacy_drill',
        'Run the private exit verification drill',
        'Verify a synthetic sample only. Do not create or download real exit data.',
        'exit_drill', NULL,
        'privacy-drill-' || p_period_key
      );
      created := created + 1;
    END LOOP;
  END IF;
  RETURN created;
END;
$$;

REVOKE ALL ON FUNCTION
  public.preservation_hold_create(uuid, text, uuid, text, date, uuid, text),
  public.preservation_hold_extend(uuid, uuid, date, text, integer, text),
  public.storage_snapshot_run(date),
  public.exit_release_create(uuid, uuid, boolean, text),
  public.exit_release_get(uuid, uuid),
  public.exit_receipt_record(uuid, uuid, text, integer, text, text),
  public.privacy_followups_run(uuid, text)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION
  public.preservation_hold_create(uuid, text, uuid, text, date, uuid, text),
  public.preservation_hold_extend(uuid, uuid, date, text, integer, text),
  public.exit_release_create(uuid, uuid, boolean, text),
  public.exit_release_get(uuid, uuid),
  public.exit_receipt_record(uuid, uuid, text, integer, text, text)
  TO authenticated;
GRANT EXECUTE ON FUNCTION
  public.storage_snapshot_run(date),
  public.privacy_followups_run(uuid, text)
  TO service_role;

CREATE OR REPLACE FUNCTION public.exit_inventory_recheck(
  p_society_id uuid,
  p_exit_request_id uuid,
  p_checked jsonb,
  p_request_id text
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  item public.exit_items;
  row_value jsonb;
  failures integer := 0;
  expected_count integer;
BEGIN
  PERFORM private.require_active_society_admin(p_society_id);
  SELECT count(*)::integer INTO expected_count
  FROM public.exit_items
  WHERE society_id = p_society_id
    AND exit_request_id = p_exit_request_id;
  IF NOT EXISTS (
    SELECT 1
    FROM public.exit_requests
    WHERE society_id = p_society_id
      AND id = p_exit_request_id
      AND custodian_id = auth.uid()
  ) OR expected_count = 0
    OR jsonb_typeof(p_checked) IS DISTINCT FROM 'array'
    OR jsonb_array_length(p_checked) > 500
  THEN
    RAISE EXCEPTION 'Exit inventory access is not available.'
      USING ERRCODE = '42501';
  END IF;
  IF jsonb_array_length(p_checked) <> expected_count THEN
    failures := failures + 1;
  END IF;
  FOR row_value IN SELECT value FROM jsonb_array_elements(p_checked)
  LOOP
    SELECT * INTO item
    FROM public.exit_items
    WHERE society_id = p_society_id
      AND exit_request_id = p_exit_request_id
      AND id = (row_value ->> 'itemId')::uuid;
    IF NOT FOUND
      OR item.source_version IS DISTINCT FROM row_value ->> 'sourceVersion'
      OR item.checksum IS DISTINCT FROM row_value ->> 'checksum'
      OR item.inclusion_state IS DISTINCT FROM row_value ->> 'inclusionState'
    THEN
      failures := failures + 1;
      INSERT INTO public.exit_inventory_events (
        society_id, exit_request_id, item_id, event_kind,
        detail, actor_id, request_id
      ) VALUES (
        p_society_id, p_exit_request_id,
        NULLIF(row_value ->> 'itemId', '')::uuid,
        'failed', row_value, auth.uid(), p_request_id || ':' || failures::text
      );
    ELSE
      INSERT INTO public.exit_inventory_events (
        society_id, exit_request_id, item_id, event_kind,
        detail, actor_id, request_id
      ) VALUES (
        p_society_id, p_exit_request_id, item.id, 'rechecked',
        row_value, auth.uid(),
        p_request_id || ':' || failures::text || ':' || item.id::text
      );
    END IF;
  END LOOP;
  UPDATE public.exit_requests
  SET
    status = CASE WHEN failures = 0 THEN 'prepared' ELSE 'incomplete' END,
    version = version + 1,
    updated_at = clock_timestamp(),
    updated_by = auth.uid()
  WHERE society_id = p_society_id
    AND id = p_exit_request_id
    AND custodian_id = auth.uid();
  RETURN jsonb_build_object(
    'checked', jsonb_array_length(COALESCE(p_checked, '[]'::jsonb)),
    'failures', failures,
    'complete', failures = 0
  );
END;
$$;
REVOKE ALL ON FUNCTION public.exit_inventory_recheck(uuid, uuid, jsonb, text)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.exit_inventory_recheck(uuid, uuid, jsonb, text)
  TO authenticated;

CREATE OR REPLACE FUNCTION public.storage_summary_get(
  p_society_id uuid
) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  is_developer boolean := private.is_developer();
BEGIN
  IF is_developer THEN
    IF p_society_id IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM public.societies WHERE id = p_society_id
    ) THEN
      RAISE EXCEPTION 'Society not found.' USING ERRCODE = 'P0002';
    END IF;
  ELSIF NOT private.has_role(p_society_id, ARRAY['admin']::text[]) THEN
    RAISE EXCEPTION 'Storage summary access is not available.'
      USING ERRCODE = '42501';
  END IF;
  RETURN jsonb_build_object(
    'society_id', p_society_id,
    'capacity_bytes', CASE WHEN is_developer THEN (
      SELECT capacity_bytes::text
      FROM public.storage_capacity_reviews
      ORDER BY reviewed_on DESC, created_at DESC
      LIMIT 1
    ) END,
    'capacity_reviewed_on', CASE WHEN is_developer THEN (
      SELECT reviewed_on
      FROM public.storage_capacity_reviews
      ORDER BY reviewed_on DESC, created_at DESC
      LIMIT 1
    ) END,
    'unknown_ownership_count', CASE WHEN is_developer AND p_society_id IS NULL
      THEN (
        SELECT count(*)
        FROM storage.objects AS object
        LEFT JOIN public.societies AS society
          ON society.id::text = split_part(object.name, '/', 1)
        WHERE society.id IS NULL
      )
      ELSE 0
    END,
    'snapshots', COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object(
          'society_id', snapshot.society_id,
          'bucket', snapshot.bucket,
          'category', snapshot.category,
          'object_count', snapshot.object_count,
          'size_bytes', snapshot.size_bytes::text,
          'missing_reference_count', snapshot.missing_reference_count,
          'measured_on', snapshot.measured_on
        )
        ORDER BY snapshot.society_id, snapshot.category, snapshot.bucket
      )
      FROM public.society_storage_snapshots AS snapshot
      WHERE (p_society_id IS NULL OR snapshot.society_id = p_society_id)
        AND snapshot.measured_on = (
          SELECT max(latest.measured_on)
          FROM public.society_storage_snapshots AS latest
          WHERE latest.society_id = snapshot.society_id
        )
    ), '[]'::jsonb),
    'threshold_events', CASE WHEN is_developer THEN COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object(
          'society_id', event.society_id,
          'measured_on', event.measured_on,
          'threshold_percent', event.threshold_percent,
          'measured_bytes', event.measured_bytes::text,
          'capacity_bytes', event.capacity_bytes::text
        ) ORDER BY event.measured_on DESC, event.society_id, event.threshold_percent
      )
      FROM public.storage_capacity_threshold_events AS event
      WHERE p_society_id IS NULL OR event.society_id = p_society_id
    ), '[]'::jsonb) ELSE '[]'::jsonb END
  );
END;
$$;
REVOKE ALL ON FUNCTION public.storage_summary_get(uuid)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.storage_summary_get(uuid) TO authenticated;

CREATE TRIGGER storage_capacity_reviews_no_truncate
  BEFORE TRUNCATE ON public.storage_capacity_reviews
  FOR EACH STATEMENT EXECUTE FUNCTION private.reject_append_only_mutation();
CREATE TRIGGER society_storage_snapshots_no_truncate
  BEFORE TRUNCATE ON public.society_storage_snapshots
  FOR EACH STATEMENT EXECUTE FUNCTION private.reject_append_only_mutation();
CREATE TRIGGER preservation_holds_no_truncate
  BEFORE TRUNCATE ON public.preservation_holds
  FOR EACH STATEMENT EXECUTE FUNCTION private.reject_append_only_mutation();
CREATE TRIGGER preservation_events_no_truncate
  BEFORE TRUNCATE ON public.preservation_events
  FOR EACH STATEMENT EXECUTE FUNCTION private.reject_append_only_mutation();
CREATE TRIGGER privacy_cases_no_truncate
  BEFORE TRUNCATE ON public.privacy_cases
  FOR EACH STATEMENT EXECUTE FUNCTION private.reject_append_only_mutation();
CREATE TRIGGER privacy_case_events_no_truncate
  BEFORE TRUNCATE ON public.privacy_case_events
  FOR EACH STATEMENT EXECUTE FUNCTION private.reject_append_only_mutation();
CREATE TRIGGER privacy_case_nominations_no_truncate
  BEFORE TRUNCATE ON public.privacy_case_nominations
  FOR EACH STATEMENT EXECUTE FUNCTION private.reject_append_only_mutation();
CREATE TRIGGER exit_requests_no_truncate
  BEFORE TRUNCATE ON public.exit_requests
  FOR EACH STATEMENT EXECUTE FUNCTION private.reject_append_only_mutation();
CREATE TRIGGER exit_items_no_truncate
  BEFORE TRUNCATE ON public.exit_items
  FOR EACH STATEMENT EXECUTE FUNCTION private.reject_append_only_mutation();
CREATE TRIGGER exit_inventory_events_no_truncate
  BEFORE TRUNCATE ON public.exit_inventory_events
  FOR EACH STATEMENT EXECUTE FUNCTION private.reject_append_only_mutation();
CREATE TRIGGER exit_releases_no_truncate
  BEFORE TRUNCATE ON public.exit_releases
  FOR EACH STATEMENT EXECUTE FUNCTION private.reject_append_only_mutation();
CREATE TRIGGER exit_receipts_no_truncate
  BEFORE TRUNCATE ON public.exit_receipts
  FOR EACH STATEMENT EXECUTE FUNCTION private.reject_append_only_mutation();
CREATE TRIGGER exit_drills_no_truncate
  BEFORE TRUNCATE ON public.exit_drills
  FOR EACH STATEMENT EXECUTE FUNCTION private.reject_append_only_mutation();
