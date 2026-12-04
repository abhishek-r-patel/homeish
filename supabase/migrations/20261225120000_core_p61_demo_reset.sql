-- Atomically replace only labelled P61 demo data inside a private reset context.
CREATE FUNCTION private.demo_reset_society_ids()
RETURNS uuid[]
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT coalesce(array_agg(id), ARRAY[]::uuid[])
  FROM public.societies
  WHERE is_demo
$$;

REVOKE ALL ON FUNCTION private.demo_reset_society_ids()
  FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION private.demo_reset_profile_ids(p_society_ids uuid[])
RETURNS uuid[]
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT coalesce(
    array_agg(DISTINCT account_id),
    ARRAY[]::uuid[]
  )
  FROM (
    SELECT membership.user_id AS account_id
    FROM public.memberships AS membership
    WHERE membership.society_id = ANY(p_society_ids)
      AND membership.user_id IS NOT NULL
    UNION
    SELECT society.created_by
    FROM public.societies AS society
    WHERE society.id = ANY(p_society_ids)
  ) AS demo_accounts
$$;

REVOKE ALL ON FUNCTION private.demo_reset_profile_ids(uuid[])
  FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION private.demo_reset_assert_safe(p_society_ids uuid[])
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF coalesce(cardinality(p_society_ids), 0) = 0 THEN
    RAISE EXCEPTION 'No demo societies exist to reset.'
      USING ERRCODE = 'P0002';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.profiles AS profile
    WHERE profile.id = ANY(private.demo_reset_profile_ids(p_society_ids))
      AND profile.email::text !~* '@demo[.]homeish[.]invalid$'
  ) THEN
    RAISE EXCEPTION 'A demo society is owned by a non-reserved account; reset stopped before deletion.'
      USING ERRCODE = '23514';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.memberships AS membership
    LEFT JOIN public.profiles AS profile ON profile.id = membership.user_id
    WHERE membership.society_id = ANY(p_society_ids)
      AND (
        membership.user_id IS NOT NULL
        AND coalesce(profile.email::text ~* '@demo[.]homeish[.]invalid$', false) = false
        OR membership.user_id IS NULL
        AND coalesce(
          membership.invited_email::text ~* '@demo[.]homeish[.]invalid$',
          false
        ) = false
      )
  ) THEN
    RAISE EXCEPTION 'A demo society contains a non-reserved account; reset stopped before deletion.'
      USING ERRCODE = '23514';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.memberships AS membership
    WHERE membership.user_id = ANY(private.demo_reset_profile_ids(p_society_ids))
      AND membership.society_id <> ALL(p_society_ids)
  ) THEN
    RAISE EXCEPTION 'A demo account belongs to a non-demo society; reset stopped before deletion.'
      USING ERRCODE = '23514';
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION private.demo_reset_assert_safe(uuid[])
  FROM PUBLIC, anon, authenticated, service_role;

CREATE TABLE private.demo_reset_file_cleanup (
  batch_id text NOT NULL,
  bucket_id text NOT NULL,
  path text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (batch_id, bucket_id, path),
  CONSTRAINT demo_reset_file_cleanup_batch_check
    CHECK (char_length(batch_id) BETWEEN 1 AND 120),
  CONSTRAINT demo_reset_file_cleanup_path_check
    CHECK (char_length(path) BETWEEN 1 AND 500)
);

ALTER TABLE private.demo_reset_file_cleanup ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE private.demo_reset_file_cleanup
  FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION public.demo_file_cleanup_pending()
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
  ), '[]'::jsonb);
END;
$$;

CREATE FUNCTION public.demo_file_cleanup_complete(p_batch_id text)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  removed_count integer;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'Demo file cleanup requires service role.'
      USING ERRCODE = '42501';
  END IF;
  IF p_batch_id IS NULL
    OR char_length(p_batch_id) NOT BETWEEN 1 AND 120
  THEN
    RAISE EXCEPTION 'A cleanup batch ID is required.'
      USING ERRCODE = '22023';
  END IF;
  DELETE FROM private.demo_reset_file_cleanup
  WHERE batch_id = p_batch_id;
  GET DIAGNOSTICS removed_count = ROW_COUNT;
  INSERT INTO public.audit_logs (
    action,
    entity_type,
    entity_id,
    "after",
    request_id
  )
  VALUES (
    'demo.reset.files',
    'demo',
    p_batch_id,
    pg_catalog.jsonb_build_object(
      'removedFileCount', removed_count,
      'result', 'succeeded'
    ),
    p_batch_id
  );
  RETURN removed_count;
END;
$$;

REVOKE ALL ON FUNCTION public.demo_file_cleanup_pending()
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.demo_file_cleanup_complete(text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.demo_file_cleanup_pending()
  TO service_role;
GRANT EXECUTE ON FUNCTION public.demo_file_cleanup_complete(text)
  TO service_role;

CREATE FUNCTION public.demo_reset_plan()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  society_ids uuid[] := private.demo_reset_society_ids();
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'Demo reset plan requires service role.'
      USING ERRCODE = '42501';
  END IF;
  PERFORM private.demo_reset_assert_safe(society_ids);
  RETURN pg_catalog.jsonb_build_object(
    'societyCount', cardinality(society_ids),
    'societyNames', (
      SELECT coalesce(
        jsonb_agg(society.name ORDER BY society.name),
        '[]'::jsonb
      )
      FROM public.societies AS society
      WHERE society.id = ANY(society_ids)
    ),
    'reservedAccountCount', (
      SELECT count(*)::integer
      FROM public.profiles
      WHERE id = ANY(private.demo_reset_profile_ids(society_ids))
    ),
    'storageFileCount', (
      SELECT count(*)::integer
      FROM storage.objects AS object
      WHERE EXISTS (
        SELECT 1
        FROM unnest(society_ids) AS demo(society_id)
        WHERE object.name LIKE demo.society_id::text || '/%'
      )
    )
  );
END;
$$;

REVOKE ALL ON FUNCTION public.demo_reset_plan()
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.demo_reset_plan()
  TO service_role;

CREATE FUNCTION public.demo_reset_apply(
  p_reset_day date,
  p_request_trace text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  deleted_rows integer;
  next_pass_needed boolean := true;
  pass_number integer;
  seed_result jsonb;
  society_ids uuid[] := private.demo_reset_society_ids();
  profile_ids uuid[];
  storage_paths jsonb;
  table_row record;
  trapped_fk boolean;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'Demo reset requires service role.'
      USING ERRCODE = '42501';
  END IF;
  IF p_reset_day IS NULL
    OR p_request_trace IS NULL
    OR char_length(p_request_trace) NOT BETWEEN 1 AND 120
  THEN
    RAISE EXCEPTION 'A reset day and request trace are required.'
      USING ERRCODE = '22023';
  END IF;

  PERFORM private.demo_reset_assert_safe(society_ids);
  profile_ids := private.demo_reset_profile_ids(society_ids);
  IF NOT pg_catalog.pg_try_advisory_xact_lock(
    pg_catalog.hashtextextended('homeish-demo-reset', 0)
  ) THEN
    RAISE EXCEPTION 'A demo reset is already running.'
      USING ERRCODE = '55000';
  END IF;
  PERFORM private.demo_operation_begin('reset');

  SELECT coalesce(
    jsonb_agg(
      jsonb_build_object('bucket', object.bucket_id, 'path', object.name)
      ORDER BY object.bucket_id, object.name
    ),
    '[]'::jsonb
  )
  INTO storage_paths
  FROM storage.objects AS object
  WHERE EXISTS (
    SELECT 1
    FROM unnest(society_ids) AS demo(society_id)
    WHERE object.name LIKE demo.society_id::text || '/%'
  );

  INSERT INTO private.demo_reset_file_cleanup (batch_id, bucket_id, path)
  SELECT p_request_trace, object.bucket_id, object.name
  FROM storage.objects AS object
  WHERE EXISTS (
    SELECT 1
    FROM unnest(society_ids) AS demo(society_id)
    WHERE object.name LIKE demo.society_id::text || '/%'
  )
  ON CONFLICT DO NOTHING;

  UPDATE public.vendor_purchase_requests
  SET status = 'draft',
      selected_quote_id = NULL,
      quote_override_reason = NULL,
      quote_override_by = NULL,
      quote_override_at = NULL,
      quotes_required = NULL,
      approvals_required = NULL,
      submitted_at = NULL,
      submitted_by = NULL,
      decided_at = NULL,
      decided_by = NULL,
      rejection_reason = NULL,
      cancelled_at = NULL,
      cancelled_by = NULL,
      cancel_reason = NULL,
      expense_id = NULL,
      expense_draft_status = NULL,
      version = version + 1
  WHERE society_id = ANY(society_ids);

  FOR pass_number IN 1..64 LOOP
    next_pass_needed := false;
    FOR table_row IN
      SELECT table_name
      FROM information_schema.columns
      WHERE table_schema = 'public'
        AND column_name = 'society_id'
        AND table_name <> 'societies'
      ORDER BY table_name
    LOOP
      trapped_fk := false;
      BEGIN
        EXECUTE pg_catalog.format(
          'DELETE FROM public.%I WHERE society_id = ANY($1)',
          table_row.table_name
        )
        USING society_ids;
        GET DIAGNOSTICS deleted_rows = ROW_COUNT;
        IF deleted_rows > 0 THEN
          next_pass_needed := true;
        END IF;
      EXCEPTION
        WHEN foreign_key_violation THEN
          trapped_fk := true;
      END;
    END LOOP;

    EXIT WHEN NOT next_pass_needed;
  END LOOP;

  IF next_pass_needed THEN
    RAISE EXCEPTION 'Demo reset could not clear all tenant rows.'
      USING ERRCODE = '55000';
  END IF;

  FOR table_row IN
    SELECT table_name
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND column_name = 'society_id'
      AND table_name <> 'societies'
  LOOP
    EXECUTE pg_catalog.format(
      'SELECT EXISTS (SELECT 1 FROM public.%I WHERE society_id = ANY($1))',
      table_row.table_name
    )
    INTO trapped_fk
    USING society_ids;
    IF trapped_fk THEN
      RAISE EXCEPTION 'Demo reset left rows in %.', table_row.table_name
        USING ERRCODE = '55000';
    END IF;
  END LOOP;

  DELETE FROM public.societies
  WHERE id = ANY(society_ids);

  DELETE FROM public.profiles
  WHERE id = ANY(profile_ids);

  DELETE FROM auth.users
  WHERE id = ANY(profile_ids);

  seed_result := public.demo_seed_apply(p_reset_day, p_request_trace);
  INSERT INTO public.audit_logs (
    action,
    entity_type,
    entity_id,
    "after",
    request_id
  )
  VALUES (
    'demo.reset.database',
    'demo',
    'all',
    pg_catalog.jsonb_build_object(
      'resetDay', p_reset_day,
      'societyCount', cardinality(society_ids),
      'result', 'pending_file_cleanup'
    ),
    p_request_trace
  );

  PERFORM private.demo_operation_end('reset');

  RETURN pg_catalog.jsonb_build_object(
    'resetDay', p_reset_day,
    'result', 'pending_file_cleanup',
    'cleanupBatchId', p_request_trace,
    'seed', seed_result,
    'storagePaths', storage_paths
  );
END;
$$;

REVOKE ALL ON FUNCTION public.demo_reset_apply(date, text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.demo_reset_apply(date, text)
  TO service_role;
