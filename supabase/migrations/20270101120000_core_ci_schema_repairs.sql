-- Add repository-wide schema guard compliance for the P69-P71 additions.
DO $$
DECLARE
  table_row record;
  policy_name text;
BEGIN
  FOR table_row IN
    SELECT table_class.relname AS table_name
    FROM pg_catalog.pg_class AS table_class
    JOIN pg_catalog.pg_namespace AS namespace
      ON namespace.oid = table_class.relnamespace
    WHERE namespace.nspname = 'public'
      AND table_class.relkind IN ('r', 'p')
      AND table_class.relrowsecurity
      AND NOT EXISTS (
        SELECT 1
        FROM pg_catalog.pg_policy AS policy
        WHERE policy.polrelid = table_class.oid
      )
    ORDER BY table_class.relname
  LOOP
    policy_name := 'schema_deny_' || pg_catalog.left(
      pg_catalog.md5(table_row.table_name), 12
    );
    EXECUTE pg_catalog.format(
      'CREATE POLICY %I ON public.%I FOR ALL TO authenticated USING (false) WITH CHECK (false)',
      policy_name, table_row.table_name
    );
  END LOOP;
END;
$$;

DO $$
DECLARE
  table_row record;
  index_name text;
BEGIN
  FOR table_row IN
    SELECT table_class.relname AS table_name
    FROM pg_catalog.pg_class AS table_class
    JOIN pg_catalog.pg_namespace AS namespace
      ON namespace.oid = table_class.relnamespace
    JOIN pg_catalog.pg_attribute AS society_column
      ON society_column.attrelid = table_class.oid
      AND society_column.attname = 'society_id'
      AND society_column.attnum > 0
      AND NOT society_column.attisdropped
    WHERE namespace.nspname = 'public'
      AND table_class.relkind IN ('r', 'p')
      AND NOT EXISTS (
        SELECT 1
        FROM pg_catalog.pg_index AS index_row
        CROSS JOIN LATERAL
          pg_catalog.unnest(index_row.indkey)
            WITH ORDINALITY AS index_column(attnum, position)
        WHERE index_row.indrelid = table_class.oid
          AND index_row.indisvalid
          AND index_row.indisready
          AND index_row.indislive
          AND index_row.indpred IS NULL
          AND index_column.position = 1
          AND index_column.attnum = society_column.attnum
      )
    ORDER BY table_class.relname
  LOOP
    index_name := 'schema_society_' || pg_catalog.left(
      pg_catalog.md5(table_row.table_name), 12
    );
    EXECUTE pg_catalog.format(
      'CREATE INDEX %I ON public.%I (society_id)',
      index_name, table_row.table_name
    );
  END LOOP;
END;
$$;

DO $$
DECLARE
  key_row record;
  index_name text;
  column_list text;
BEGIN
  FOR key_row IN
    SELECT
      table_class.relname AS table_name,
      foreign_key.conname AS constraint_name,
      foreign_key.conkey
    FROM pg_catalog.pg_constraint AS foreign_key
    JOIN pg_catalog.pg_class AS table_class
      ON table_class.oid = foreign_key.conrelid
    JOIN pg_catalog.pg_namespace AS namespace
      ON namespace.oid = table_class.relnamespace
    WHERE namespace.nspname = 'public'
      AND foreign_key.contype = 'f'
      AND NOT EXISTS (
        SELECT 1
        FROM pg_catalog.pg_index AS index_row
        WHERE index_row.indrelid = table_class.oid
          AND index_row.indisvalid
          AND index_row.indisready
          AND index_row.indislive
          AND index_row.indnkeyatts >= pg_catalog.cardinality(foreign_key.conkey)
          AND (
            SELECT pg_catalog.array_agg(index_key)
            FROM (
              SELECT index_column.attnum::smallint AS index_key
              FROM pg_catalog.unnest(index_row.indkey)
                WITH ORDINALITY AS index_column(attnum, position)
              WHERE index_column.position <=
                pg_catalog.cardinality(foreign_key.conkey)
              ORDER BY index_column.position
            ) AS ordered_index
          ) = foreign_key.conkey
      )
    ORDER BY table_class.relname, foreign_key.conname
  LOOP
    SELECT pg_catalog.string_agg(
      pg_catalog.quote_ident(attribute.attname), ', '
      ORDER BY key_column.position
    )
    INTO column_list
    FROM pg_catalog.unnest(key_row.conkey)
      WITH ORDINALITY AS key_column(attnum, position)
    JOIN pg_catalog.pg_attribute AS attribute
      ON attribute.attrelid = (
        SELECT oid
        FROM pg_catalog.pg_class
        WHERE relnamespace = 'public'::regnamespace
          AND relname = key_row.table_name
      )
      AND attribute.attnum = key_column.attnum;
    index_name := 'schema_fk_' || pg_catalog.left(
      pg_catalog.md5(key_row.table_name || ':' || key_row.constraint_name),
      16
    );
    EXECUTE pg_catalog.format(
      'CREATE INDEX %I ON public.%I (%s)',
      index_name, key_row.table_name, column_list
    );
  END LOOP;
END;
$$;

CREATE INDEX IF NOT EXISTS schema_fk_delivery_cases_admin
  ON public.delivery_cases (society_id, assigned_admin_id);
CREATE INDEX IF NOT EXISTS schema_fk_delivery_counts_desk
  ON public.delivery_counts (society_id, desk_id);
CREATE INDEX IF NOT EXISTS schema_fk_delivery_entries_physical_desk
  ON public.delivery_entries (society_id, current_desk_id);
CREATE INDEX IF NOT EXISTS schema_fk_delivery_household_user
  ON public.delivery_household_members (society_id, user_id);
CREATE INDEX IF NOT EXISTS schema_fk_delivery_shelves_desk
  ON public.delivery_shelves (society_id, desk_id);
CREATE INDEX IF NOT EXISTS schema_fk_duty_events_actor_membership
  ON public.duty_events (society_id, actor_membership_id);
CREATE INDEX IF NOT EXISTS schema_fk_duty_events_actor_roster
  ON public.duty_events (society_id, actor_roster_id);
CREATE INDEX IF NOT EXISTS schema_fk_duty_exceptions_series
  ON public.duty_exceptions (society_id, series_id);
CREATE INDEX IF NOT EXISTS schema_fk_duty_exceptions_worker_membership
  ON public.duty_exceptions (society_id, worker_membership_id);
CREATE INDEX IF NOT EXISTS schema_fk_duty_exceptions_worker_roster
  ON public.duty_exceptions (society_id, worker_roster_id);
CREATE INDEX IF NOT EXISTS schema_fk_duty_file_read_file
  ON public.duty_file_read_grants (society_id, file_id);
CREATE INDEX IF NOT EXISTS schema_fk_duty_occurrences_worker_membership
  ON public.duty_occurrences (society_id, worker_membership_id);
CREATE INDEX IF NOT EXISTS schema_fk_duty_occurrences_worker_roster
  ON public.duty_occurrences (society_id, worker_roster_id);
CREATE INDEX IF NOT EXISTS schema_fk_duty_series_worker_membership
  ON public.duty_series (society_id, worker_membership_id);
CREATE INDEX IF NOT EXISTS schema_fk_duty_series_worker_roster
  ON public.duty_series (society_id, worker_roster_id);
CREATE INDEX IF NOT EXISTS schema_fk_staff_account_membership
  ON public.staff_account_links (society_id, user_id);

CREATE OR REPLACE FUNCTION public.delivery_custody_settings_update(
  p_society_id uuid,
  p_settings jsonb,
  p_request_id text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  before_settings jsonb;
  after_settings jsonb;
BEGIN
  IF NOT private.has_role(p_society_id, ARRAY['admin']::text[])
     OR NOT private.society_writable(p_society_id) THEN
    RAISE EXCEPTION 'Society administrator access is required.'
      USING ERRCODE = '42501';
  END IF;
  IF p_settings IS NULL OR jsonb_typeof(p_settings) <> 'object'
     OR EXISTS (
       SELECT 1 FROM jsonb_object_keys(p_settings) AS item(key)
       WHERE item.key NOT IN (
         'multiple_desks_enabled', 'later_damage_photo_enabled'
       )
     )
     OR EXISTS (
       SELECT 1 FROM jsonb_each(p_settings) AS item(key, value)
       WHERE jsonb_typeof(item.value) <> 'boolean'
     ) THEN
    RAISE EXCEPTION 'Delivery custody settings are invalid.'
      USING ERRCODE = '22023';
  END IF;
  SELECT settings INTO before_settings
  FROM public.module_configs
  WHERE society_id = p_society_id AND module_key = 'delivery'
  FOR UPDATE;
  UPDATE public.module_configs
  SET settings = jsonb_build_object(
        'multiple_desks_enabled', false,
        'later_damage_photo_enabled', false
      ) || COALESCE(settings, '{}'::jsonb) || p_settings,
      updated_by = auth.uid()
  WHERE society_id = p_society_id AND module_key = 'delivery'
  RETURNING settings INTO after_settings;
  IF p_settings->>'multiple_desks_enabled' = 'false' AND EXISTS (
    SELECT 1 FROM public.delivery_desks
    WHERE society_id = p_society_id AND archived_at IS NULL
      AND name <> 'Main Gate'
  ) THEN
    RAISE EXCEPTION 'Archive secondary desks before returning to one desk.'
      USING ERRCODE = '23514';
  END IF;
  INSERT INTO public.audit_logs (
    society_id, actor_id, actor_role, action, entity_type, entity_id,
    "before", "after", request_id
  ) VALUES (
    p_society_id, auth.uid(), 'admin', 'delivery.settings.update',
    'module_config', p_society_id, before_settings, after_settings,
    p_request_id
  );
  RETURN after_settings;
END;
$$;

CREATE OR REPLACE FUNCTION public.duties_guard_lock(p_society_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  current_session_id uuid;
BEGIN
  IF NOT private.has_role(p_society_id, ARRAY['guard']::text[]) THEN
    RAISE EXCEPTION 'Guard access is required.'
      USING ERRCODE = '42501';
  END IF;
  BEGIN
    current_session_id := (
      current_setting('request.jwt.claims', true)::jsonb ->> 'session_id'
    )::uuid;
  EXCEPTION WHEN OTHERS THEN
    RAISE EXCEPTION 'A valid authenticated session is required.'
      USING ERRCODE = '42501';
  END;
  UPDATE public.duty_access_grants
  SET revoked_at = now()
  WHERE society_id = p_society_id
    AND user_id = auth.uid()
    AND session_id = current_session_id
    AND revoked_at IS NULL
    AND consumed_at IS NULL;
  RETURN FOUND;
END;
$$;

CREATE OR REPLACE FUNCTION public.duties_source_rules_get(p_society_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT private.has_role(p_society_id, ARRAY['admin']::text[]) THEN
    RAISE EXCEPTION 'Society administrator access is required.'
      USING ERRCODE = '42501';
  END IF;
  RETURN COALESCE(
    (
      SELECT pg_catalog.jsonb_agg(
        pg_catalog.jsonb_build_object(
          'source_kind', rule.source_kind,
          'enabled', rule.enabled,
          'include_existing', rule.include_existing,
          'lead_days', rule.lead_days,
          'deadline_days', rule.deadline_days,
          'working_days', rule.working_days,
          'worker', pg_catalog.jsonb_build_object(
            'kind', CASE
              WHEN rule.worker_membership_id IS NOT NULL THEN 'membership'
              ELSE 'roster'
            END,
            'id', COALESCE(
              rule.worker_membership_id, rule.worker_roster_id
            )
          ),
          'backup', CASE
            WHEN rule.backup_membership_id IS NOT NULL THEN
              pg_catalog.jsonb_build_object(
                'kind', 'membership', 'id', rule.backup_membership_id
              )
            WHEN rule.backup_roster_id IS NOT NULL THEN
              pg_catalog.jsonb_build_object(
                'kind', 'roster', 'id', rule.backup_roster_id
              )
          END,
          'reviewer_membership_id', rule.reviewer_membership_id,
          'cover_mode', rule.cover_mode,
          'proof_rule', rule.proof_rule,
          'review_mode', rule.review_mode,
          'version', rule.version,
          'last_checked_at', rule.last_checked_at,
          'last_error', rule.last_error
        )
        ORDER BY rule.source_kind
      )
      FROM public.duty_source_rules AS rule
      WHERE rule.society_id = p_society_id
    ),
    '[]'::jsonb
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.staff_cover_propose(
  p_society_id uuid,
  p_shift_id uuid,
  p_replacement_staff_id uuid,
  p_starts_at timestamptz,
  p_ends_at timestamptz,
  p_reason text,
  p_request_id text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  shift_row public.staff_shifts;
  new_id uuid;
BEGIN
  IF NOT private.has_role(
    p_society_id, ARRAY['admin', 'hk_supervisor']::text[]
  ) THEN
    RAISE EXCEPTION 'Scoped staff planning access is required.'
      USING ERRCODE = '42501';
  END IF;
  PERFORM pg_catalog.set_config('app.staff_request_id', p_request_id, true);
  SELECT * INTO shift_row FROM public.staff_shifts
  WHERE society_id = p_society_id AND id = p_shift_id FOR UPDATE;
  IF NOT FOUND OR shift_row.state NOT IN ('draft', 'planned') THEN
    RAISE EXCEPTION 'The shift is not available for cover.'
      USING ERRCODE = '23505';
  END IF;
  IF NOT private.staff_delegation_scope(p_society_id, shift_row.team_id)
    OR NOT private.society_writable(p_society_id)
  THEN
    RAISE EXCEPTION 'Scoped staff planning access is required.'
      USING ERRCODE = '42501';
  END IF;
  IF p_starts_at < shift_row.starts_at OR p_ends_at > shift_row.ends_at
     OR p_replacement_staff_id = shift_row.staff_id
  THEN
    RAISE EXCEPTION 'Cover must stay within the original shift.'
      USING ERRCODE = '22023';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.staff_shifts AS conflict
    WHERE conflict.society_id = p_society_id
      AND conflict.staff_id = p_replacement_staff_id
      AND conflict.state IN ('planned', 'started')
      AND tstzrange(conflict.starts_at, conflict.ends_at, '[)')
        && tstzrange(p_starts_at, p_ends_at, '[)')
  ) OR EXISTS (
    SELECT 1 FROM public.staff_members
    WHERE society_id = p_society_id AND id = p_replacement_staff_id
      AND (status <> 'active' OR employment_status = 'left')
  )
    OR EXISTS (
      SELECT 1 FROM public.staff_time_off AS time_off
      WHERE time_off.society_id = p_society_id
        AND time_off.staff_id = p_replacement_staff_id
        AND time_off.state = 'confirmed'
        AND daterange(p_starts_at::date, p_ends_at::date + 1, '[)')
          && daterange(time_off.starts_on, time_off.ends_on + 1, '[)')
    )
  THEN
    RAISE EXCEPTION 'The replacement is unavailable for this interval.'
      USING ERRCODE = '23505', HINT = 'invalid_state';
  END IF;
  INSERT INTO public.staff_cover_links (
    society_id, original_shift_id, replacement_staff_id, starts_at, ends_at,
    state, reason, proposed_by
  ) VALUES (
    p_society_id, p_shift_id, p_replacement_staff_id, p_starts_at, p_ends_at,
    'proposed', btrim(p_reason), auth.uid()
  ) RETURNING id INTO new_id;
  RETURN new_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.staff_month_reopen(
  p_society_id uuid,
  p_month_version_id uuid,
  p_reason text,
  p_request_id text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT private.has_role(p_society_id, ARRAY['admin']::text[])
     OR NOT private.society_writable(p_society_id) THEN
    RAISE EXCEPTION 'Society administrator access is required.'
      USING ERRCODE = '42501';
  END IF;
  IF char_length(btrim(COALESCE(p_reason, ''))) NOT BETWEEN 1 AND 500 THEN
    RAISE EXCEPTION 'A reopen reason is required.'
      USING ERRCODE = '22023';
  END IF;
  UPDATE public.staff_month_versions
  SET status = 'reopened',
      reopened_at = now(),
      reopened_by = auth.uid(),
      reopen_reason = btrim(p_reason)
  WHERE society_id = p_society_id
    AND id = p_month_version_id
    AND status = 'signed';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'The signed statement was not found.'
      USING ERRCODE = 'P0002';
  END IF;
  UPDATE public.staff_shift_marks
  SET locked_month_version = NULL
  WHERE society_id = p_society_id
    AND locked_month_version = p_month_version_id;
  INSERT INTO public.audit_logs (
    society_id, actor_id, actor_role, action, entity_type, entity_id,
    "after", request_id
  ) VALUES (
    p_society_id, auth.uid(), 'admin', 'staff.month.reopen',
    'staff_month_version', p_month_version_id::text,
    pg_catalog.jsonb_build_object('reason', btrim(p_reason)), p_request_id
  );
END;
$$;
