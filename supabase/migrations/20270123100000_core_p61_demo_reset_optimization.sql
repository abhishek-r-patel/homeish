-- Delete demo tenant rows in foreign-key order while retaining atomic retries.
CREATE FUNCTION private.demo_reset_table_order()
RETURNS TABLE(table_name text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  remaining_tables oid[];
  ready_tables oid[];
BEGIN
  SELECT coalesce(pg_catalog.array_agg(relation.oid ORDER BY relation.relname), '{}'::oid[])
  INTO remaining_tables
  FROM pg_catalog.pg_class AS relation
  JOIN pg_catalog.pg_namespace AS schema_row
    ON schema_row.oid = relation.relnamespace
  WHERE schema_row.nspname = 'public'
    AND relation.relkind IN ('r', 'p')
    AND relation.relname <> 'societies'
    AND EXISTS (
      SELECT 1
      FROM pg_catalog.pg_attribute AS attribute
      WHERE attribute.attrelid = relation.oid
        AND attribute.attname = 'society_id'
        AND attribute.attnum > 0
        AND NOT attribute.attisdropped
    );

  WHILE pg_catalog.cardinality(remaining_tables) > 0 LOOP
    SELECT coalesce(pg_catalog.array_agg(candidate.oid ORDER BY candidate.relname), '{}'::oid[])
    INTO ready_tables
    FROM pg_catalog.unnest(remaining_tables) AS remaining(table_oid)
    JOIN pg_catalog.pg_class AS candidate
      ON candidate.oid = remaining.table_oid
    WHERE NOT EXISTS (
      SELECT 1
      FROM pg_catalog.pg_constraint AS foreign_key
      WHERE foreign_key.contype = 'f'
        AND foreign_key.confrelid = candidate.oid
        AND foreign_key.conrelid = ANY(remaining_tables)
        AND foreign_key.conrelid <> candidate.oid
    );

    IF pg_catalog.cardinality(ready_tables) = 0 THEN
      -- Cycles retain the reset's existing retry-and-verify behavior.
      RETURN QUERY
      SELECT relation.relname::text
      FROM pg_catalog.pg_class AS relation
      WHERE relation.oid = ANY(remaining_tables)
      ORDER BY relation.relname;
      RETURN;
    END IF;

    RETURN QUERY
    SELECT relation.relname::text
    FROM pg_catalog.pg_class AS relation
    WHERE relation.oid = ANY(ready_tables)
    ORDER BY relation.relname;

    remaining_tables := ARRAY(
      SELECT remaining.table_oid
      FROM pg_catalog.unnest(remaining_tables) AS remaining(table_oid)
      WHERE remaining.table_oid <> ALL(ready_tables)
    );
  END LOOP;
END;
$$;

REVOKE ALL ON FUNCTION private.demo_reset_table_order()
  FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.demo_reset_apply(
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
  tenant_table_names text[];
  current_table text;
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

  SELECT coalesce(
    pg_catalog.array_agg(ordered.table_name ORDER BY ordered.ordinality),
    '{}'::text[]
  )
  INTO tenant_table_names
  FROM private.demo_reset_table_order() WITH ORDINALITY
    AS ordered(table_name, ordinality);

  FOR pass_number IN 1..64 LOOP
    next_pass_needed := false;
    FOREACH current_table IN ARRAY tenant_table_names LOOP
      trapped_fk := false;
      BEGIN
        EXECUTE pg_catalog.format(
          'DELETE FROM public.%I WHERE society_id = ANY($1)',
          current_table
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

  FOREACH current_table IN ARRAY tenant_table_names LOOP
    EXECUTE pg_catalog.format(
      'SELECT EXISTS (SELECT 1 FROM public.%I WHERE society_id = ANY($1))',
      current_table
    )
    INTO trapped_fk
    USING society_ids;
    IF trapped_fk THEN
      RAISE EXCEPTION 'Demo reset left rows in %.', current_table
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
