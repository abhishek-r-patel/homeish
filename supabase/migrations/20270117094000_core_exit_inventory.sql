-- Add versioned society-copy inventory, omissions and verified file references.

CREATE TABLE public.exit_items (
  id uuid PRIMARY KEY DEFAULT extensions.gen_random_uuid(),
  society_id uuid NOT NULL,
  exit_request_id uuid NOT NULL,
  source_kind text NOT NULL
    CHECK (source_kind IN (
      'books', 'balances', 'occupancy', 'membership', 'register',
      'commitment', 'decision', 'contract', 'asset', 'document'
    )),
  source_id uuid NOT NULL,
  source_version text NOT NULL
    CHECK (source_version = btrim(source_version) AND char_length(source_version) BETWEEN 1 AND 200),
  source_name text NOT NULL
    CHECK (source_name = btrim(source_name) AND char_length(source_name) BETWEEN 1 AND 200),
  bucket text
    CHECK (bucket IS NULL OR char_length(bucket) BETWEEN 1 AND 120),
  object_path text
    CHECK (
      object_path IS NULL
      OR (
        object_path = btrim(object_path)
        AND char_length(object_path) BETWEEN 1 AND 500
      )
    ),
  byte_count bigint CHECK (byte_count IS NULL OR byte_count >= 0),
  checksum text
    CHECK (
      checksum IS NULL
      OR (checksum = lower(checksum) AND checksum ~ '^[0-9a-f]{64}$')
    ),
  inclusion_state text NOT NULL
    CHECK (inclusion_state IN ('ready', 'missing', 'excluded')),
  exclusion_reason text
    CHECK (
      exclusion_reason IS NULL
      OR (
        exclusion_reason = btrim(exclusion_reason)
        AND char_length(exclusion_reason) BETWEEN 3 AND 500
      )
    ),
  verified_at timestamptz,
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  client_request_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  created_by uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_by uuid REFERENCES public.profiles (id) ON DELETE RESTRICT,
  CONSTRAINT exit_items_request_fkey
    FOREIGN KEY (society_id, exit_request_id)
    REFERENCES public.exit_requests (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT exit_items_state_check CHECK (
    (inclusion_state = 'ready'
      AND byte_count IS NOT NULL AND checksum IS NOT NULL AND verified_at IS NOT NULL)
    OR (inclusion_state IN ('missing', 'excluded') AND exclusion_reason IS NOT NULL)
  ),
  UNIQUE (society_id, id),
  UNIQUE (society_id, exit_request_id, source_kind, source_id),
  UNIQUE (society_id, created_by, client_request_id)
);
CREATE INDEX exit_items_request_idx
  ON public.exit_items (society_id, exit_request_id, inclusion_state, source_kind);
CREATE INDEX exit_items_created_by_idx ON public.exit_items (created_by);
CREATE INDEX exit_items_updated_by_idx ON public.exit_items (updated_by);

CREATE TABLE public.exit_inventory_events (
  id uuid PRIMARY KEY DEFAULT extensions.gen_random_uuid(),
  society_id uuid NOT NULL,
  exit_request_id uuid NOT NULL,
  item_id uuid,
  event_kind text NOT NULL
    CHECK (event_kind IN ('prepared', 'verified', 'missing', 'excluded', 'rechecked', 'failed')),
  detail jsonb NOT NULL DEFAULT '{}'::jsonb,
  actor_id uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  request_id text NOT NULL CHECK (char_length(request_id) BETWEEN 1 AND 128),
  CONSTRAINT exit_inventory_events_request_fkey
    FOREIGN KEY (society_id, exit_request_id)
    REFERENCES public.exit_requests (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT exit_inventory_events_item_fkey
    FOREIGN KEY (society_id, item_id)
    REFERENCES public.exit_items (society_id, id) ON DELETE RESTRICT,
  UNIQUE (society_id, id)
);
CREATE INDEX exit_inventory_events_request_idx
  ON public.exit_inventory_events (society_id, exit_request_id, created_at);
CREATE INDEX exit_inventory_events_item_idx
  ON public.exit_inventory_events (society_id, item_id);
CREATE INDEX exit_inventory_events_actor_idx
  ON public.exit_inventory_events (actor_id);

ALTER TABLE public.exit_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.exit_inventory_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.exit_items, public.exit_inventory_events
  FROM PUBLIC, anon, authenticated, service_role;
CREATE POLICY exit_items_no_direct_access
  ON public.exit_items FOR ALL TO authenticated USING (false) WITH CHECK (false);
CREATE POLICY exit_inventory_events_no_direct_access
  ON public.exit_inventory_events FOR ALL TO authenticated USING (false) WITH CHECK (false);
CREATE TRIGGER exit_items_set_updated_at
  BEFORE UPDATE ON public.exit_items
  FOR EACH ROW EXECUTE FUNCTION private.set_updated_at_and_actor();
CREATE TRIGGER exit_items_no_delete
  BEFORE DELETE ON public.exit_items
  FOR EACH ROW EXECUTE FUNCTION private.reject_append_only_mutation();
CREATE TRIGGER exit_inventory_events_no_change
  BEFORE UPDATE OR DELETE ON public.exit_inventory_events
  FOR EACH ROW EXECUTE FUNCTION private.reject_append_only_mutation();

CREATE FUNCTION public.exit_inventory_prepare(
  p_society_id uuid,
  p_exit_request_id uuid,
  p_items jsonb,
  p_request_id text
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  exit_request public.exit_requests;
  item jsonb;
  saved integer := 0;
  ready integer := 0;
  missing integer := 0;
  excluded integer := 0;
  state text;
BEGIN
  PERFORM private.require_active_society_admin(p_society_id);
  SELECT * INTO exit_request
  FROM public.exit_requests
  WHERE society_id = p_society_id
    AND id = p_exit_request_id
    AND custodian_id = auth.uid()
    AND status IN ('draft', 'incomplete')
  FOR UPDATE;
  IF NOT FOUND OR jsonb_typeof(p_items) <> 'array'
    OR jsonb_array_length(p_items) < 1 OR jsonb_array_length(p_items) > 500
  THEN
    RAISE EXCEPTION 'Prepare 1 to 500 authorised inventory items.'
      USING ERRCODE = '22023';
  END IF;
  FOR item IN SELECT value FROM jsonb_array_elements(p_items)
  LOOP
    state := COALESCE(item ->> 'inclusionState', 'missing');
    INSERT INTO public.exit_items (
      society_id, exit_request_id, source_kind, source_id, source_version,
      source_name, bucket, object_path, byte_count, checksum,
      inclusion_state, exclusion_reason, verified_at,
      client_request_id, created_by, updated_by
    ) VALUES (
      p_society_id, p_exit_request_id, item ->> 'sourceKind',
      (item ->> 'sourceId')::uuid, item ->> 'sourceVersion',
      item ->> 'sourceName', NULLIF(item ->> 'bucket', ''),
      NULLIF(item ->> 'objectPath', ''),
      (item ->> 'byteCount')::bigint, NULLIF(item ->> 'checksum', ''),
      state, NULLIF(item ->> 'exclusionReason', ''),
      CASE WHEN state = 'ready' THEN clock_timestamp() END,
      COALESCE((item ->> 'clientRequestId')::uuid, extensions.gen_random_uuid()),
      auth.uid(), auth.uid()
    )
    ON CONFLICT (society_id, exit_request_id, source_kind, source_id)
    DO UPDATE SET
      source_version = excluded.source_version,
      source_name = excluded.source_name,
      bucket = excluded.bucket,
      object_path = excluded.object_path,
      byte_count = excluded.byte_count,
      checksum = excluded.checksum,
      inclusion_state = excluded.inclusion_state,
      exclusion_reason = excluded.exclusion_reason,
      verified_at = excluded.verified_at,
      version = public.exit_items.version + 1,
      updated_at = clock_timestamp(),
      updated_by = auth.uid();
    saved := saved + 1;
    ready := ready + CASE WHEN state = 'ready' THEN 1 ELSE 0 END;
    missing := missing + CASE WHEN state = 'missing' THEN 1 ELSE 0 END;
    excluded := excluded + CASE WHEN state = 'excluded' THEN 1 ELSE 0 END;
  END LOOP;
  UPDATE public.exit_requests
  SET
    status = CASE WHEN missing = 0 THEN 'prepared' ELSE 'incomplete' END,
    version = version + 1,
    updated_at = clock_timestamp(),
    updated_by = auth.uid()
  WHERE society_id = p_society_id AND id = p_exit_request_id;
  INSERT INTO public.exit_inventory_events (
    society_id, exit_request_id, event_kind, detail, actor_id, request_id
  ) VALUES (
    p_society_id, p_exit_request_id, 'prepared', '{}'::jsonb,
    auth.uid(), p_request_id
  );
  RETURN jsonb_build_object(
    'saved', saved,
    'ready', ready,
    'missing', missing,
    'excluded', excluded,
    'state', CASE WHEN missing = 0 THEN 'prepared' ELSE 'incomplete' END
  );
END;
$$;
REVOKE ALL ON FUNCTION public.exit_inventory_prepare(
  uuid, uuid, jsonb, text
) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.exit_inventory_prepare(
  uuid, uuid, jsonb, text
) TO authenticated;

CREATE FUNCTION public.exit_inventory_get(
  p_society_id uuid,
  p_exit_request_id uuid
) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.exit_requests
    WHERE society_id = p_society_id
      AND id = p_exit_request_id
      AND custodian_id = auth.uid()
  ) THEN
    RAISE EXCEPTION 'Exit inventory access is not available.' USING ERRCODE = '42501';
  END IF;
  RETURN COALESCE((
    SELECT jsonb_agg(
      jsonb_build_object(
        'id', item.id,
        'source_kind', item.source_kind,
        'source_id', item.source_id,
        'source_version', item.source_version,
        'source_name', item.source_name,
        'bucket', item.bucket,
        'object_path', item.object_path,
        'byte_count', item.byte_count::text,
        'checksum', item.checksum,
        'inclusion_state', item.inclusion_state,
        'exclusion_reason', item.exclusion_reason,
        'verified_at', item.verified_at,
        'version', item.version
      ) ORDER BY item.source_kind, item.source_name, item.id
    )
    FROM public.exit_items AS item
    WHERE item.society_id = p_society_id
      AND item.exit_request_id = p_exit_request_id
  ), '[]'::jsonb);
END;
$$;
REVOKE ALL ON FUNCTION public.exit_inventory_get(uuid, uuid)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.exit_inventory_get(uuid, uuid)
  TO authenticated;

CREATE FUNCTION public.exit_inventory_recheck(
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
BEGIN
  PERFORM private.require_active_society_admin(p_society_id);
  IF NOT EXISTS (
    SELECT 1 FROM public.exit_requests
    WHERE society_id = p_society_id
      AND id = p_exit_request_id
      AND custodian_id = auth.uid()
  ) THEN
    RAISE EXCEPTION 'Exit inventory access is not available.' USING ERRCODE = '42501';
  END IF;
  FOR row_value IN SELECT value FROM jsonb_array_elements(p_checked)
  LOOP
    SELECT * INTO item
    FROM public.exit_items
    WHERE society_id = p_society_id
      AND exit_request_id = p_exit_request_id
      AND id = (row_value ->> 'itemId')::uuid;
    IF NOT FOUND OR item.source_version IS DISTINCT FROM row_value ->> 'sourceVersion'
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
        row_value, auth.uid(), p_request_id || ':' || failures::text || ':' || item.id::text
      );
    END IF;
  END LOOP;
  RETURN jsonb_build_object(
    'checked', jsonb_array_length(COALESCE(p_checked, '[]'::jsonb)),
    'failures', failures,
    'complete', failures = 0
  );
END;
$$;
REVOKE ALL ON FUNCTION public.exit_inventory_recheck(
  uuid, uuid, jsonb, text
) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.exit_inventory_recheck(
  uuid, uuid, jsonb, text
) TO authenticated;
