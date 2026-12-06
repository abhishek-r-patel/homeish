-- Add a one-time, testdb-operator-only boundary for replacing pre-demo beta data.
ALTER TABLE private.demo_operation_context
  DROP CONSTRAINT demo_operation_context_operation_check;

ALTER TABLE private.demo_operation_context
  ADD CONSTRAINT demo_operation_context_operation_check
  CHECK (operation IN ('seed', 'reset', 'initial_cleanup'));

CREATE OR REPLACE FUNCTION private.demo_operation_begin(p_operation text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF p_operation NOT IN ('seed', 'reset', 'initial_cleanup') THEN
    RAISE EXCEPTION 'Unknown demo operation.' USING ERRCODE = '22023';
  END IF;
  INSERT INTO private.demo_operation_context (
    transaction_id,
    backend_pid,
    operation
  )
  VALUES (pg_catalog.txid_current(), pg_catalog.pg_backend_pid(), p_operation)
  ON CONFLICT DO NOTHING;
END;
$$;

CREATE OR REPLACE FUNCTION private.demo_reset_delete_allowed(p_society_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT p_society_id IS NOT NULL
    AND (
      (
        private.demo_operation_active('reset')
        AND EXISTS (
          SELECT 1
          FROM public.societies AS society
          WHERE society.id = p_society_id
            AND society.is_demo
        )
      )
      OR (
        private.demo_operation_active('initial_cleanup')
        AND EXISTS (
          SELECT 1
          FROM public.societies AS society
          WHERE society.id = p_society_id
            AND NOT society.is_demo
        )
      )
    )
$$;

CREATE TABLE private.demo_initial_cleanup_run (
  id boolean PRIMARY KEY DEFAULT true,
  completed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  request_trace text NOT NULL,
  society_count integer NOT NULL,
  developer_count integer NOT NULL,
  account_count integer NOT NULL,
  storage_file_count integer NOT NULL,
  CONSTRAINT demo_initial_cleanup_run_singleton_check CHECK (id),
  CONSTRAINT demo_initial_cleanup_run_request_trace_check
    CHECK (char_length(request_trace) BETWEEN 1 AND 120),
  CONSTRAINT demo_initial_cleanup_run_counts_check
    CHECK (
      society_count >= 0
      AND developer_count > 0
      AND account_count >= 0
      AND storage_file_count >= 0
    )
);

ALTER TABLE private.demo_initial_cleanup_run ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE private.demo_initial_cleanup_run
  FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION private.demo_testdb_cleanup_verified_developers()
RETURNS TABLE (
  user_id uuid,
  full_name text
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT developer.user_id, profile.full_name
  FROM public.developers AS developer
  JOIN public.profiles AS profile ON profile.id = developer.user_id
  JOIN auth.users AS account ON account.id = developer.user_id
  WHERE profile.status = 'active'
    AND account.email_confirmed_at IS NOT NULL
  ORDER BY developer.user_id
$$;

REVOKE ALL ON FUNCTION private.demo_testdb_cleanup_verified_developers()
  FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION private.demo_testdb_cleanup_inventory()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  account_fingerprint text;
  society_count integer;
  society_fingerprint text;
  deletion_fingerprints jsonb := '{}'::jsonb;
  developer_ids uuid[];
  developer_count integer;
  developer_fingerprint text;
  non_developer_ids uuid[];
  relation_row record;
  storage_fingerprint text;
  tenant_counts jsonb := '{}'::jsonb;
  tenant_fingerprints jsonb := '{}'::jsonb;
  table_row record;
  table_fingerprint text;
  row_count bigint;
BEGIN
  SELECT
    count(*)::integer,
    md5(coalesce(
      string_agg(
        md5(to_jsonb(society)::text),
        ','
        ORDER BY society.id::text
      ),
      ''
    ))
  INTO society_count, society_fingerprint
  FROM public.societies AS society;

  SELECT
    count(*)::integer,
    md5(coalesce(
      string_agg(
        md5(
          jsonb_build_object(
            'id', developer.user_id,
            'name', developer.full_name
          )::text
        ),
        ','
        ORDER BY developer.user_id::text
      ),
      ''
    ))
  INTO developer_count, developer_fingerprint
  FROM private.demo_testdb_cleanup_verified_developers() AS developer;

  SELECT coalesce(array_agg(user_id), ARRAY[]::uuid[])
  INTO developer_ids
  FROM private.demo_testdb_cleanup_verified_developers();
  SELECT coalesce(array_agg(id), ARRAY[]::uuid[])
  INTO non_developer_ids
  FROM (
    SELECT id FROM auth.users
    UNION
    SELECT id FROM public.profiles
  ) AS account
  WHERE id <> ALL(developer_ids);

  SELECT md5(coalesce(
    string_agg(
      md5(
        jsonb_build_object(
          'auth', to_jsonb(account),
          'profile', to_jsonb(profile)
        )::text
      ),
      ','
      ORDER BY coalesce(account.id, profile.id)::text
    ),
    ''
  ))
  INTO account_fingerprint
  FROM auth.users AS account
  FULL JOIN public.profiles AS profile ON profile.id = account.id
  WHERE coalesce(account.id, profile.id) = ANY(non_developer_ids);
  deletion_fingerprints := deletion_fingerprints ||
    pg_catalog.jsonb_build_object('account_profile', account_fingerprint);

  FOR relation_row IN
    SELECT
      relation.nspname AS table_schema,
      relation_class.relname AS table_name,
      attribute.attname AS column_name,
      relation_class.relname::text || '.' || attribute.attname::text AS key
    FROM pg_catalog.pg_constraint AS constraint_catalog
    JOIN pg_catalog.pg_class AS relation_class
      ON relation_class.oid = constraint_catalog.conrelid
    JOIN pg_catalog.pg_namespace AS relation
      ON relation.oid = relation_class.relnamespace
    JOIN pg_catalog.pg_attribute AS attribute
      ON attribute.attrelid = relation_class.oid
      AND attribute.attnum = ANY(constraint_catalog.conkey)
    WHERE constraint_catalog.contype = 'f'
      AND constraint_catalog.confrelid IN (
        'auth.users'::regclass,
        'public.profiles'::regclass
      )
      AND cardinality(constraint_catalog.conkey) = 1
      AND relation_class.relname NOT IN ('profiles', 'developers')
    ORDER BY relation.nspname, relation_class.relname, attribute.attname
  LOOP
    EXECUTE pg_catalog.format(
      $query$
      SELECT md5(coalesce(
        string_agg(
          md5(to_jsonb(item)::text),
          ','
          ORDER BY md5(to_jsonb(item)::text)
        ),
        ''
      ))
      FROM %I.%I AS item
      WHERE item.%I = ANY($1)
      $query$,
      relation_row.table_schema,
      relation_row.table_name,
      relation_row.column_name
    )
    INTO table_fingerprint
    USING non_developer_ids;
    deletion_fingerprints := deletion_fingerprints ||
      pg_catalog.jsonb_build_object(
        relation_row.table_schema || '.' || relation_row.key,
        table_fingerprint
      );
  END LOOP;

  FOR table_row IN
    SELECT table_name
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND column_name = 'society_id'
      AND table_name <> 'societies'
    ORDER BY table_name
  LOOP
    EXECUTE pg_catalog.format(
      $query$
      SELECT
         count(*)::bigint,
         md5(coalesce(
           string_agg(
             md5(to_jsonb(item)::text),
             ','
             ORDER BY md5(to_jsonb(item)::text)
           ),
           ''
         ))
       FROM public.%I AS item
       WHERE item.society_id IS NOT NULL
      $query$,
      table_row.table_name
    )
    INTO row_count, table_fingerprint;
    tenant_counts := tenant_counts || pg_catalog.jsonb_build_object(
      table_row.table_name,
      row_count
    );
    tenant_fingerprints := tenant_fingerprints ||
      pg_catalog.jsonb_build_object(
        table_row.table_name,
        table_fingerprint
      );
  END LOOP;

  SELECT md5(coalesce(
    string_agg(
      md5(to_jsonb(object)::text),
      ','
      ORDER BY object.bucket_id, object.name
    ),
    ''
  ))
  INTO storage_fingerprint
  FROM storage.objects AS object;

  RETURN pg_catalog.jsonb_build_object(
    'alreadyCompleted', EXISTS (
      SELECT 1 FROM private.demo_initial_cleanup_run
    ),
    'societyCount', society_count,
    'societyNames', (
      SELECT coalesce(
        jsonb_agg(society.name ORDER BY society.name),
        '[]'::jsonb
      )
      FROM public.societies AS society
    ),
    'societyFingerprint', society_fingerprint,
    'completedRequestTrace', (
      SELECT request_trace
      FROM private.demo_initial_cleanup_run
      WHERE id
    ),
    'completedResult', (
      SELECT jsonb_build_object(
        'result', 'pending_file_cleanup',
        'requestTrace', cleanup.request_trace,
        'societyCount', cleanup.society_count,
        'developerCount', cleanup.developer_count,
        'accountCount', cleanup.account_count,
        'storageFileCount', cleanup.storage_file_count
      )
      FROM private.demo_initial_cleanup_run AS cleanup
      WHERE cleanup.id
    ),
    'demoSocietyCount', (
      SELECT count(*)::integer
      FROM public.societies
      WHERE is_demo
    ),
    'developerCount', developer_count,
    'developerNames', (
      SELECT coalesce(
        jsonb_agg(developer.full_name ORDER BY developer.full_name),
        '[]'::jsonb
      )
      FROM private.demo_testdb_cleanup_verified_developers() AS developer
    ),
    'developerFingerprint', developer_fingerprint,
    'invalidDeveloperCount', (
      SELECT count(*)::integer
      FROM public.developers AS developer
      LEFT JOIN private.demo_testdb_cleanup_verified_developers() AS verified
        ON verified.user_id = developer.user_id
      WHERE verified.user_id IS NULL
    ),
    'authAccountCount', (
      SELECT count(*)::integer FROM auth.users
    ),
    'nonDeveloperAccountCount', (
      SELECT count(*)::integer
      FROM auth.users AS account
      LEFT JOIN private.demo_testdb_cleanup_verified_developers() AS developer
        ON developer.user_id = account.id
      WHERE developer.user_id IS NULL
    ),
    'storageFileCount', (
      SELECT count(*)::integer FROM storage.objects
    ),
    'storageFingerprint', storage_fingerprint,
    'deletionFingerprint', md5(deletion_fingerprints::text),
    'storageBuckets', (
      SELECT coalesce(
        jsonb_agg(
          jsonb_build_object(
            'bucket', object.bucket_id,
            'objectCount', object.object_count
          )
          ORDER BY object.bucket_id
        ),
        '[]'::jsonb
      )
      FROM (
        SELECT bucket_id, count(*)::integer AS object_count
        FROM storage.objects
        GROUP BY bucket_id
      ) AS object
    ),
    'tenantTableCounts', tenant_counts,
    'tenantTableFingerprints', tenant_fingerprints,
    'tenantFingerprint', md5(tenant_fingerprints::text)
  );
END;
$$;

REVOKE ALL ON FUNCTION private.demo_testdb_cleanup_inventory()
  FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION public.demo_testdb_cleanup_inventory(p_project_ref text)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'Testdb cleanup inventory requires service role.'
      USING ERRCODE = '42501';
  END IF;
  IF p_project_ref IS DISTINCT FROM 'oqyagsabodaueghtrocv' THEN
    RAISE EXCEPTION 'Testdb cleanup is hard-coded to homeish-testdb.'
      USING ERRCODE = '42501';
  END IF;
  IF auth.jwt() ->> 'ref' IS DISTINCT FROM 'oqyagsabodaueghtrocv' THEN
    RAISE EXCEPTION 'The service-role project claim is not homeish-testdb.'
      USING ERRCODE = '42501';
  END IF;
  RETURN private.demo_testdb_cleanup_inventory();
END;
$$;

REVOKE ALL ON FUNCTION public.demo_testdb_cleanup_inventory(text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.demo_testdb_cleanup_inventory(text)
  TO service_role;

CREATE FUNCTION public.demo_testdb_cleanup_apply(
  p_project_ref text,
  p_expected_society_count integer,
  p_expected_society_fingerprint text,
  p_expected_developer_count integer,
  p_expected_developer_fingerprint text,
  p_expected_tenant_fingerprint text,
  p_expected_storage_fingerprint text,
  p_expected_deletion_fingerprint text,
  p_request_trace text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  account_count integer;
  deleted_rows integer;
  developer_ids uuid[];
  inventory jsonb;
  next_pass_needed boolean;
  non_developer_ids uuid[];
  pass_number integer;
  storage_count integer;
  table_row record;
  trapped_fk boolean;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'Testdb cleanup requires service role.'
      USING ERRCODE = '42501';
  END IF;
  IF auth.jwt() ->> 'ref' IS DISTINCT FROM 'oqyagsabodaueghtrocv' THEN
    RAISE EXCEPTION 'The service-role project claim is not homeish-testdb.'
      USING ERRCODE = '42501';
  END IF;
  IF p_project_ref IS DISTINCT FROM 'oqyagsabodaueghtrocv' THEN
    RAISE EXCEPTION 'Testdb cleanup is hard-coded to homeish-testdb.'
      USING ERRCODE = '42501';
  END IF;
  IF p_request_trace IS NULL
    OR char_length(p_request_trace) NOT BETWEEN 1 AND 120
    OR p_expected_society_count IS NULL
    OR p_expected_developer_count IS NULL
    OR p_expected_society_fingerprint IS NULL
    OR p_expected_developer_fingerprint IS NULL
    OR p_expected_tenant_fingerprint IS NULL
    OR p_expected_storage_fingerprint IS NULL
    OR p_expected_deletion_fingerprint IS NULL
    OR p_expected_society_fingerprint !~ '^[0-9a-f]{32}$'
    OR p_expected_developer_fingerprint !~ '^[0-9a-f]{32}$'
    OR p_expected_tenant_fingerprint !~ '^[0-9a-f]{32}$'
    OR p_expected_storage_fingerprint !~ '^[0-9a-f]{32}$'
    OR p_expected_deletion_fingerprint !~ '^[0-9a-f]{32}$'
  THEN
    RAISE EXCEPTION 'A bounded cleanup confirmation is required.'
      USING ERRCODE = '22023';
  END IF;
  IF EXISTS (SELECT 1 FROM private.demo_initial_cleanup_run) THEN
    RAISE EXCEPTION 'The one-time testdb cleanup already completed.'
      USING ERRCODE = '55000';
  END IF;
  IF EXISTS (
    SELECT 1
    FROM public.societies
    WHERE is_demo
  ) THEN
    RAISE EXCEPTION 'Initial cleanup must run before any demo society is seeded.'
      USING ERRCODE = '55000';
  END IF;
  IF EXISTS (SELECT 1 FROM private.demo_reset_file_cleanup) THEN
    RAISE EXCEPTION 'A previous demo file-cleanup batch is still pending.'
      USING ERRCODE = '55000';
  END IF;
  IF NOT pg_catalog.pg_try_advisory_xact_lock(
    pg_catalog.hashtextextended('homeish-p61-initial-cleanup', 0)
  ) THEN
    RAISE EXCEPTION 'The one-time testdb cleanup is already running.'
      USING ERRCODE = '55000';
  END IF;

  LOCK TABLE auth.users, storage.buckets, storage.objects
    IN ACCESS EXCLUSIVE MODE;
  FOR table_row IN
    SELECT relation.relname
    FROM pg_catalog.pg_class AS relation
    JOIN pg_catalog.pg_namespace AS n ON n.oid = relation.relnamespace
    WHERE n.nspname = 'public'
      AND relation.relkind IN ('r', 'p')
    ORDER BY relation.relname
  LOOP
    EXECUTE pg_catalog.format(
      'LOCK TABLE public.%I IN ACCESS EXCLUSIVE MODE',
      table_row.relname
    );
  END LOOP;
  IF EXISTS (SELECT 1 FROM private.demo_initial_cleanup_run)
    OR EXISTS (SELECT 1 FROM private.demo_reset_file_cleanup)
  THEN
    RAISE EXCEPTION 'A cleanup state changed while acquiring the maintenance lock.'
      USING ERRCODE = '55000';
  END IF;

  inventory := private.demo_testdb_cleanup_inventory();
  IF inventory ->> 'societyCount' <> p_expected_society_count::text
    OR inventory ->> 'societyFingerprint' <>
      p_expected_society_fingerprint
    OR inventory ->> 'developerCount' <> p_expected_developer_count::text
    OR inventory ->> 'developerFingerprint' <>
      p_expected_developer_fingerprint
    OR inventory ->> 'tenantFingerprint' <>
      p_expected_tenant_fingerprint
    OR inventory ->> 'storageFingerprint' <>
      p_expected_storage_fingerprint
    OR inventory ->> 'deletionFingerprint' <>
      p_expected_deletion_fingerprint
    OR (inventory ->> 'demoSocietyCount')::integer <> 0
  THEN
    RAISE EXCEPTION 'The testdb inventory changed; take a new backup and review it.'
      USING ERRCODE = '55000';
  END IF;
  IF p_expected_developer_count < 1
    OR (inventory ->> 'invalidDeveloperCount')::integer <> 0
  THEN
    RAISE EXCEPTION 'Every developer account must be active and confirmed before cleanup.'
      USING ERRCODE = '55000';
  END IF;

  SELECT coalesce(array_agg(user_id), ARRAY[]::uuid[])
  INTO developer_ids
  FROM private.demo_testdb_cleanup_verified_developers();
  SELECT coalesce(array_agg(id), ARRAY[]::uuid[])
  INTO non_developer_ids
  FROM (
    SELECT id FROM auth.users
    UNION
    SELECT id FROM public.profiles
  ) AS account
  WHERE id <> ALL(developer_ids);
  SELECT count(*)::integer
  INTO account_count
  FROM auth.users
  WHERE id <> ALL(developer_ids);
  SELECT count(*)::integer
  INTO storage_count
  FROM storage.objects;

  IF EXISTS (
    SELECT 1
    FROM public.platform_website_settings AS settings
    WHERE settings.updated_by IS NOT NULL
      AND settings.updated_by = ANY(non_developer_ids)
  ) OR EXISTS (
    SELECT 1
    FROM public.website_enquiries AS enquiry
    WHERE enquiry.handled_by = ANY(non_developer_ids)
  ) OR EXISTS (
    SELECT 1
    FROM public.platform_updates AS update
    WHERE update.created_by = ANY(non_developer_ids)
      OR update.updated_by = ANY(non_developer_ids)
  ) OR EXISTS (
    SELECT 1
    FROM public.workspace_quick_action_defaults AS defaults
    WHERE defaults.society_id IS NULL
      AND defaults.updated_by = ANY(non_developer_ids)
  ) OR EXISTS (
    SELECT 1
    FROM public.audit_logs AS audit
    WHERE audit.society_id IS NULL
      AND audit.actor_id = ANY(non_developer_ids)
  ) OR EXISTS (
    SELECT 1
    FROM public.error_logs AS error
    WHERE error.society_id IS NULL
      AND (
        error.user_id = ANY(non_developer_ids)
        OR error.resolved_by = ANY(non_developer_ids)
      )
  ) THEN
    RAISE EXCEPTION 'A retained platform row still belongs to a non-developer account.'
      USING ERRCODE = '23514';
  END IF;

  PERFORM private.demo_operation_begin('initial_cleanup');

  INSERT INTO private.demo_reset_file_cleanup (batch_id, bucket_id, path)
  SELECT p_request_trace, object.bucket_id, object.name
  FROM storage.objects AS object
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
      version = version + 1;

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
          'DELETE FROM public.%I WHERE society_id IS NOT NULL',
          table_row.table_name
        );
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
    RAISE EXCEPTION 'Testdb cleanup could not clear all tenant rows.'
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
      'SELECT EXISTS (SELECT 1 FROM public.%I WHERE society_id IS NOT NULL)',
      table_row.table_name
    )
    INTO trapped_fk;
    IF trapped_fk THEN
      RAISE EXCEPTION 'Testdb cleanup left tenant rows in %.', table_row.table_name
        USING ERRCODE = '55000';
    END IF;
  END LOOP;

  DELETE FROM public.societies;

  DELETE FROM public.auth_code_challenges;
  DELETE FROM public.rate_limits;

  FOR pass_number IN 1..32 LOOP
    next_pass_needed := false;
    FOR table_row IN
      SELECT
        n.nspname AS table_schema,
        relation.relname AS table_name,
        attribute.attname AS column_name
      FROM pg_catalog.pg_constraint AS constraint_catalog
      JOIN pg_catalog.pg_class AS relation
        ON relation.oid = constraint_catalog.conrelid
      JOIN pg_catalog.pg_namespace AS n
        ON n.oid = relation.relnamespace
      JOIN pg_catalog.pg_attribute AS attribute
        ON attribute.attrelid = relation.oid
        AND attribute.attnum = ANY(constraint_catalog.conkey)
      WHERE constraint_catalog.contype = 'f'
        AND constraint_catalog.confrelid = 'public.profiles'::regclass
        AND cardinality(constraint_catalog.conkey) = 1
        AND n.nspname = 'public'
        AND relation.relname NOT IN (
          'profiles',
          'developers',
          'societies',
          'platform_website_settings',
          'website_enquiries',
          'platform_updates',
          'workspace_quick_action_defaults',
          'audit_logs',
          'error_logs'
        )
      ORDER BY relation.relname, attribute.attname
    LOOP
      trapped_fk := false;
      BEGIN
        EXECUTE pg_catalog.format(
          'DELETE FROM %I.%I WHERE %I = ANY($1)',
          table_row.table_schema,
          table_row.table_name,
          table_row.column_name
        )
        USING non_developer_ids;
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

  DELETE FROM public.profiles
  WHERE id = ANY(non_developer_ids);
  DELETE FROM auth.users
  WHERE id = ANY(non_developer_ids);

  INSERT INTO private.demo_initial_cleanup_run (
    request_trace,
    society_count,
    developer_count,
    account_count,
    storage_file_count
  )
  VALUES (
    p_request_trace,
    p_expected_society_count,
    p_expected_developer_count,
    account_count,
    storage_count
  );

  INSERT INTO public.audit_logs (
    action,
    entity_type,
    entity_id,
    "after",
    request_id
  )
  VALUES (
    'demo.testdb.initial_cleanup',
    'demo',
    'homeish-testdb',
    pg_catalog.jsonb_build_object(
      'societyCount', p_expected_society_count,
      'accountCount', inventory -> 'nonDeveloperAccountCount',
      'developerCount', p_expected_developer_count,
      'storageFileCount', storage_count,
      'result', 'pending_file_cleanup'
    ),
    p_request_trace
  );

  PERFORM private.demo_operation_end('initial_cleanup');

  RETURN pg_catalog.jsonb_build_object(
    'result', 'pending_file_cleanup',
    'requestTrace', p_request_trace,
    'societyCount', p_expected_society_count,
    'developerCount', p_expected_developer_count,
    'accountCount', inventory -> 'nonDeveloperAccountCount',
    'storageFileCount', storage_count
  );
END;
$$;

REVOKE ALL ON FUNCTION public.demo_testdb_cleanup_apply(
  text, integer, text, integer, text, text, text, text, text
) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.demo_testdb_cleanup_apply(
  text, integer, text, integer, text, text, text, text, text
) TO service_role;

CREATE OR REPLACE FUNCTION private.guard_demo_auth_delete()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF OLD.email ~* '@demo[.]homeish[.]invalid$'
    AND NOT private.demo_operation_active('reset')
    AND NOT private.demo_operation_active('initial_cleanup')
  THEN
    RAISE EXCEPTION 'Demo accounts can be deleted only by a demo reset.'
      USING ERRCODE = '42501';
  END IF;
  RETURN OLD;
END;
$$;

