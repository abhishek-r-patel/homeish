-- Stage the synthetic committee PDF before replacing any demo data.
ALTER TABLE private.demo_reset_file_cleanup
  ADD COLUMN prepared_trace text;

ALTER TABLE private.demo_operation_context
  DROP CONSTRAINT demo_operation_context_operation_check,
  ADD CONSTRAINT demo_operation_context_operation_check
    CHECK (operation IN ('seed', 'reset', 'initial_cleanup', 'seed_document')),
  ADD COLUMN document_path text,
  ADD COLUMN document_size integer;

CREATE FUNCTION private.demo_document_lock(p_request_trace text)
RETURNS timestamptz
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  lock_started timestamptz;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'Demo document preparation requires service role.'
      USING ERRCODE = '42501';
  END IF;
  SELECT started_at INTO lock_started FROM private.demo_reset_lock
  WHERE request_trace = p_request_trace
    AND started_at >= clock_timestamp() - interval '15 minutes'
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'The demo operation no longer holds its lock.'
      USING ERRCODE = '55000';
  END IF;
  RETURN lock_started;
END;
$$;

CREATE OR REPLACE FUNCTION public.demo_file_cleanup_pending()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'Demo file cleanup requires service role.'
      USING ERRCODE = '42501';
  END IF;
  -- A path must no longer be publishable before any worker can remove it.
  UPDATE private.demo_reset_file_cleanup SET prepared_trace = NULL
  WHERE prepared_trace IS NOT NULL
    AND created_at < clock_timestamp() - interval '15 minutes';
  RETURN coalesce((
    SELECT jsonb_agg(
      jsonb_build_object(
        'batchId', cleanup.batch_id,
        'bucket', cleanup.bucket_id,
        'path', cleanup.path
      )
      ORDER BY cleanup.created_at, cleanup.bucket_id, cleanup.path
    )
    FROM private.demo_reset_file_cleanup AS cleanup
    WHERE cleanup.prepared_trace IS NULL
  ), '[]'::jsonb);
END;
$$;

CREATE FUNCTION public.demo_document_prepare(p_request_trace text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  batch_id text := 'demo-document-' || gen_random_uuid();
  object_path text := gen_random_uuid() || '/documents/' || gen_random_uuid() || '.pdf';
BEGIN
  PERFORM private.demo_document_lock(p_request_trace);
  -- A failed upload or transaction leaves only this entry to clean up.
  INSERT INTO private.demo_reset_file_cleanup (batch_id, bucket_id, path, prepared_trace)
  VALUES (batch_id, 'document-files', object_path, p_request_trace);
  RETURN jsonb_build_object('batchId', batch_id, 'path', object_path);
END;
$$;

CREATE FUNCTION public.demo_apply_prepared(
  p_reset_day date,
  p_request_trace text,
  p_document_batch_id text,
  p_reset boolean
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  lock_started timestamptz;
  object_path text;
  object_size integer;
  result jsonb;
BEGIN
  lock_started := private.demo_document_lock(p_request_trace);
  IF p_reset IS NULL THEN
    RAISE EXCEPTION 'Choose whether to seed or reset the demo.'
      USING ERRCODE = '22023';
  END IF;

  SELECT queued.path, (object.metadata->>'size')::integer
  INTO object_path, object_size
  FROM private.demo_reset_file_cleanup AS queued
  JOIN storage.objects AS object
    ON object.bucket_id = queued.bucket_id AND object.name = queued.path
  WHERE queued.batch_id = p_document_batch_id
    AND queued.prepared_trace = p_request_trace
    AND queued.created_at >= lock_started
    AND queued.bucket_id = 'document-files'
    AND object.metadata->>'mimetype' = 'application/pdf'
    AND NOT EXISTS (
      SELECT 1 FROM public.societies
      WHERE id = split_part(queued.path, '/', 1)::uuid
    )
  FOR UPDATE OF queued;
  IF object_size IS NULL OR object_size NOT BETWEEN 1 AND 5242880 THEN
    RAISE EXCEPTION 'The prepared demo PDF has not been uploaded.'
      USING ERRCODE = '55000';
  END IF;

  INSERT INTO private.demo_operation_context (
    transaction_id, backend_pid, operation, document_path, document_size
  )
  VALUES (
    pg_catalog.txid_current(), pg_catalog.pg_backend_pid(),
    'seed_document', object_path, object_size
  );

  IF p_reset THEN
    result := public.demo_reset_apply(p_reset_day, p_request_trace);
  ELSE
    result := public.demo_seed_apply(p_reset_day, p_request_trace);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.document_versions WHERE path = object_path) THEN
    RAISE EXCEPTION 'The prepared demo PDF was not attached.'
      USING ERRCODE = '55000';
  END IF;
  -- Make committing the new document and dropping its cleanup entry one action.
  DELETE FROM private.demo_reset_file_cleanup WHERE batch_id = p_document_batch_id;
  PERFORM private.demo_operation_end('seed_document');
  RETURN result;
END;
$$;

CREATE OR REPLACE FUNCTION private.demo_seed_create_society(
  p_name text,
  p_slug text,
  p_address text,
  p_city text,
  p_created_by uuid,
  p_gate_login_mode text DEFAULT 'individual',
  p_guard_identification text DEFAULT 'pick_name'
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  society_id uuid;
BEGIN
  IF p_slug = 'green-meadows' THEN
    SELECT split_part(document_path, '/', 1)::uuid INTO society_id
    FROM private.demo_operation_context
    WHERE transaction_id = pg_catalog.txid_current()
      AND backend_pid = pg_catalog.pg_backend_pid()
      AND operation = 'seed_document';
  END IF;

  PERFORM private.demo_operation_begin('seed');
  INSERT INTO public.societies (
    id, name, slug, address, city, status, created_by,
    gate_login_mode, guard_identification, is_demo
  )
  VALUES (
    coalesce(society_id, gen_random_uuid()), p_name, p_slug, p_address, p_city,
    'active', p_created_by, p_gate_login_mode, p_guard_identification, true
  )
  RETURNING id INTO society_id;
  PERFORM private.demo_operation_end('seed');
  RETURN society_id;
END;
$$;

CREATE FUNCTION private.demo_seed_prepared_document(
  p_society_id uuid,
  p_document_id uuid,
  p_admin_id uuid
)
RETURNS boolean
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  object_path text;
  object_size integer;
BEGIN
  SELECT document_path, document_size INTO object_path, object_size
  FROM private.demo_operation_context
  WHERE transaction_id = pg_catalog.txid_current()
    AND backend_pid = pg_catalog.pg_backend_pid()
    AND operation = 'seed_document';
  IF NOT FOUND THEN
    RETURN false;
  END IF;
  IF split_part(object_path, '/', 1)::uuid IS DISTINCT FROM p_society_id THEN
    RAISE EXCEPTION 'The prepared PDF belongs to a different demo.'
      USING ERRCODE = '55000';
  END IF;

  INSERT INTO public.document_versions (
    society_id, document_id, version_number, path, file_name,
    content_type, size_bytes, note, created_by
  )
  VALUES (
    p_society_id, p_document_id, 1, object_path, 'demo-private.pdf',
    'application/pdf', object_size, 'Synthetic committee brief', p_admin_id
  );
  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION private.demo_document_lock(text)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.demo_seed_prepared_document(uuid, uuid, uuid)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.demo_document_prepare(text)
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.demo_apply_prepared(date, text, text, boolean)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.demo_document_prepare(text) TO service_role;
GRANT EXECUTE ON FUNCTION public.demo_apply_prepared(date, text, text, boolean)
  TO service_role;

-- Keep the legacy branch callable until the matching application is deployed.
DO $rewrite$
DECLARE
  definition text := pg_catalog.pg_get_functiondef(
    'private.demo_seed_extended_records(jsonb,date)'::regprocedure
  );
  first_marker text := E'\n  INSERT INTO public.document_versions (';
  last_marker text := E'\n  INSERT INTO public.parking_slots (';
  first_position integer := strpos(definition, first_marker);
  last_position integer := strpos(definition, last_marker);
BEGIN
  IF first_position = 0 OR last_position <= first_position
    OR cardinality(string_to_array(definition, first_marker)) <> 2
    OR cardinality(string_to_array(definition, last_marker)) <> 2
  THEN
    RAISE EXCEPTION 'The legacy demo document block could not be located.'
      USING ERRCODE = '55000';
  END IF;
  EXECUTE substr(definition, 1, first_position - 1)
    || E'\n  IF NOT private.demo_seed_prepared_document(society_id, document_id, admin_id) THEN'
    || substr(definition, first_position, last_position - first_position)
    || E'  END IF;\n'
    || substr(definition, last_position);
END;
$rewrite$;
