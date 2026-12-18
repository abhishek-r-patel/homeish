-- P71A effective staff patterns, rolling shifts and versioned weekly plans.
CREATE TABLE public.staff_shift_patterns (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  society_id uuid NOT NULL REFERENCES public.societies (id) ON DELETE RESTRICT,
  staff_id uuid NOT NULL,
  team_id uuid NOT NULL,
  area_id uuid,
  mode text NOT NULL DEFAULT 'usual',
  weekdays smallint[] NOT NULL DEFAULT ARRAY[]::smallint[],
  starts_at time,
  ends_at time,
  fixed_weekly_off smallint,
  flexible_weekly_off boolean NOT NULL DEFAULT false,
  effective_from date NOT NULL,
  effective_through date,
  active boolean NOT NULL DEFAULT true,
  version integer NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid REFERENCES public.profiles (id) ON DELETE RESTRICT,
  CONSTRAINT staff_shift_patterns_staff_fkey
    FOREIGN KEY (society_id, staff_id)
    REFERENCES public.staff_members (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT staff_shift_patterns_team_fkey
    FOREIGN KEY (society_id, team_id)
    REFERENCES public.staff_teams (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT staff_shift_patterns_area_fkey
    FOREIGN KEY (society_id, area_id)
    REFERENCES public.core_work_areas (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT staff_shift_patterns_mode_check CHECK (mode IN ('usual', 'relief_only')),
  CONSTRAINT staff_shift_patterns_dates_check
    CHECK (effective_through IS NULL OR effective_through >= effective_from),
  CONSTRAINT staff_shift_patterns_time_check
    CHECK (
      (mode = 'relief_only' AND starts_at IS NULL AND ends_at IS NULL AND weekdays = ARRAY[]::smallint[])
      OR (
        mode = 'usual' AND starts_at IS NOT NULL AND ends_at IS NOT NULL
        AND starts_at <> ends_at AND cardinality(weekdays) BETWEEN 1 AND 7
        AND weekdays <@ ARRAY[1,2,3,4,5,6,7]::smallint[]
      )
    ),
  CONSTRAINT staff_shift_patterns_weekly_off_check
    CHECK (
      (fixed_weekly_off IS NULL AND flexible_weekly_off)
      OR (
        fixed_weekly_off BETWEEN 1 AND 7 AND NOT flexible_weekly_off
      )
    ),
  CONSTRAINT staff_shift_patterns_society_id_id_key UNIQUE (society_id, id)
);
CREATE INDEX staff_shift_patterns_society_staff_effective_idx
  ON public.staff_shift_patterns (society_id, staff_id, effective_from DESC, active);
CREATE INDEX staff_shift_patterns_society_team_idx
  ON public.staff_shift_patterns (society_id, team_id, active);

CREATE TABLE public.staff_rota_versions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  society_id uuid NOT NULL REFERENCES public.societies (id) ON DELETE RESTRICT,
  team_id uuid NOT NULL,
  week_start date NOT NULL,
  state text NOT NULL DEFAULT 'draft',
  version integer NOT NULL DEFAULT 1,
  shortage_reason text,
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  published_at timestamptz,
  published_by uuid REFERENCES public.profiles (id) ON DELETE RESTRICT,
  CONSTRAINT staff_rota_versions_team_fkey
    FOREIGN KEY (society_id, team_id)
    REFERENCES public.staff_teams (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT staff_rota_versions_week_check CHECK (extract(isodow FROM week_start) = 1),
  CONSTRAINT staff_rota_versions_state_check CHECK (state IN ('draft', 'published', 'superseded')),
  CONSTRAINT staff_rota_versions_shortage_reason_check
    CHECK (shortage_reason IS NULL OR (char_length(shortage_reason) BETWEEN 1 AND 500 AND shortage_reason = btrim(shortage_reason))),
  CONSTRAINT staff_rota_versions_publish_check
    CHECK ((state = 'published') = (published_at IS NOT NULL AND published_by IS NOT NULL) OR state = 'superseded'),
  CONSTRAINT staff_rota_versions_society_id_id_key UNIQUE (society_id, id),
  CONSTRAINT staff_rota_versions_team_week_version_key UNIQUE (society_id, team_id, week_start, version)
);
CREATE INDEX staff_rota_versions_society_week_idx
  ON public.staff_rota_versions (society_id, week_start DESC, team_id, state);

CREATE TABLE public.staff_shifts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  society_id uuid NOT NULL REFERENCES public.societies (id) ON DELETE RESTRICT,
  staff_id uuid NOT NULL,
  team_id uuid NOT NULL,
  area_id uuid,
  pattern_id uuid,
  rota_version_id uuid,
  source text NOT NULL,
  slot_key text NOT NULL,
  original_date date NOT NULL,
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL,
  state text NOT NULL DEFAULT 'planned',
  added_reason text,
  no_shift_confirmed boolean NOT NULL DEFAULT false,
  revision integer NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  updated_at timestamptz NOT NULL DEFAULT now(),
  shift_span tstzrange GENERATED ALWAYS AS (tstzrange(starts_at, ends_at, '[)')) STORED,
  CONSTRAINT staff_shifts_staff_fkey
    FOREIGN KEY (society_id, staff_id)
    REFERENCES public.staff_members (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT staff_shifts_team_fkey
    FOREIGN KEY (society_id, team_id)
    REFERENCES public.staff_teams (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT staff_shifts_area_fkey
    FOREIGN KEY (society_id, area_id)
    REFERENCES public.core_work_areas (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT staff_shifts_pattern_fkey
    FOREIGN KEY (society_id, pattern_id)
    REFERENCES public.staff_shift_patterns (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT staff_shifts_rota_fkey
    FOREIGN KEY (society_id, rota_version_id)
    REFERENCES public.staff_rota_versions (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT staff_shifts_source_check CHECK (source IN ('pattern', 'rota', 'relief')),
  CONSTRAINT staff_shifts_slot_key_check
    CHECK (char_length(slot_key) BETWEEN 1 AND 160 AND slot_key = btrim(slot_key)),
  CONSTRAINT staff_shifts_times_check CHECK (ends_at > starts_at),
  CONSTRAINT staff_shifts_state_check CHECK (state IN ('draft', 'planned', 'started', 'complete', 'cancelled')),
  CONSTRAINT staff_shifts_added_reason_check
    CHECK (added_reason IS NULL OR (char_length(added_reason) BETWEEN 1 AND 500 AND added_reason = btrim(added_reason))),
  CONSTRAINT staff_shifts_society_id_id_key UNIQUE (society_id, id),
  CONSTRAINT staff_shifts_slot_key UNIQUE (society_id, slot_key, original_date),
  CONSTRAINT staff_shifts_no_overlap EXCLUDE USING gist (
    staff_id extensions.gist_uuid_ops WITH =,
    shift_span WITH &&
  ) WHERE (state IN ('planned', 'started'))
);
CREATE INDEX staff_shifts_society_start_idx
  ON public.staff_shifts (society_id, starts_at, team_id, area_id);
CREATE INDEX staff_shifts_society_staff_start_idx
  ON public.staff_shifts (society_id, staff_id, original_date DESC);
CREATE INDEX staff_shifts_rota_idx
  ON public.staff_shifts (society_id, rota_version_id, starts_at);

ALTER TABLE public.staff_shift_patterns ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.staff_rota_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.staff_shifts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.staff_shift_patterns, public.staff_rota_versions,
  public.staff_shifts FROM PUBLIC, anon, authenticated, service_role;
CREATE POLICY staff_shift_patterns_no_direct_access
  ON public.staff_shift_patterns FOR ALL TO authenticated USING (false) WITH CHECK (false);
CREATE POLICY staff_rota_versions_no_direct_access
  ON public.staff_rota_versions FOR ALL TO authenticated USING (false) WITH CHECK (false);
CREATE POLICY staff_shifts_no_direct_access
  ON public.staff_shifts FOR ALL TO authenticated USING (false) WITH CHECK (false);

CREATE OR REPLACE FUNCTION private.staff_schedule_cutoff(p_society_id uuid)
RETURNS date
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE cutoff date; config jsonb;
BEGIN
  SELECT settings INTO config
  FROM public.module_configs
  WHERE society_id = p_society_id AND module_key = 'staff'
  FOR UPDATE;
  cutoff := (config->>'shift_cutover_date')::date;
  IF cutoff IS NULL THEN
    cutoff := (date_trunc('month', private.staff_local_date(p_society_id)) + interval '1 month')::date;
    UPDATE public.module_configs
    SET settings = COALESCE(settings, '{}'::jsonb) || jsonb_build_object('shift_cutover_date', cutoff)
    WHERE society_id = p_society_id AND module_key = 'staff';
  END IF;
  RETURN cutoff;
END;
$$;
REVOKE ALL ON FUNCTION private.staff_schedule_cutoff(uuid)
  FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION private.staff_can_publish(
  p_society_id uuid,
  p_team_id uuid
)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE policy text; enabled boolean;
BEGIN
  SELECT COALESCE(settings->>'publication_policy', 'manager'),
    COALESCE((settings->>'delegation_enabled')::boolean, false)
  INTO policy, enabled
  FROM public.module_configs
  WHERE society_id = p_society_id AND module_key = 'staff';
  RETURN private.has_role(p_society_id, ARRAY['admin']::text[])
    OR (
      enabled
      AND private.staff_delegation_scope(p_society_id, p_team_id)
      AND (
        policy = 'team'
        OR policy = 'manager' AND EXISTS (
          SELECT 1
          FROM public.staff_delegations AS delegation
          JOIN public.memberships AS membership
            ON membership.society_id = delegation.society_id
           AND membership.id = delegation.membership_id
          WHERE delegation.society_id = p_society_id
            AND delegation.active
            AND delegation.scope = 'all'
            AND membership.user_id = auth.uid()
            AND membership.status = 'active'
        )
      )
    );
END;
$$;
REVOKE ALL ON FUNCTION private.staff_can_publish(uuid, uuid)
  FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.staff_materialize_schedule(
  p_society_id uuid,
  p_through date
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  timezone_name text;
  cutoff date;
  cursor_date date;
  pattern record;
  inserted integer := 0;
BEGIN
  IF NOT private.module_enabled(p_society_id, 'staff') THEN RETURN 0; END IF;
  SELECT timezone INTO timezone_name FROM public.societies WHERE id = p_society_id;
  cutoff := private.staff_schedule_cutoff(p_society_id);
  FOR pattern IN
    SELECT * FROM public.staff_shift_patterns
    WHERE society_id = p_society_id AND active AND mode = 'usual'
      AND effective_from <= COALESCE(effective_through, 'infinity'::date)
    ORDER BY id
    FOR UPDATE
  LOOP
    cursor_date := GREATEST(pattern.effective_from, cutoff, date_trunc('week', private.staff_local_date(p_society_id))::date);
    WHILE cursor_date <= LEAST(COALESCE(p_through, cursor_date + 34), COALESCE(pattern.effective_through, 'infinity'::date)) LOOP
      IF extract(isodow FROM cursor_date)::smallint = ANY(pattern.weekdays) THEN
        INSERT INTO public.staff_shifts (
          society_id, staff_id, team_id, area_id, pattern_id, vendor_contract_id, source, slot_key,
          original_date, starts_at, ends_at, state, created_by
        ) VALUES (
          p_society_id, pattern.staff_id, pattern.team_id, pattern.area_id, pattern.id, pattern.vendor_contract_id,
          'pattern', pattern.id::text,
          cursor_date,
          cursor_date + pattern.starts_at AT TIME ZONE timezone_name,
          CASE WHEN pattern.ends_at > pattern.starts_at
            THEN cursor_date + pattern.ends_at
            ELSE (cursor_date + interval '1 day') + pattern.ends_at
          END AT TIME ZONE timezone_name,
          'planned', pattern.created_by
        )
        ON CONFLICT (society_id, slot_key, original_date) DO NOTHING;
        IF FOUND THEN inserted := inserted + 1; END IF;
      END IF;
      cursor_date := cursor_date + 1;
    END LOOP;
  END LOOP;
  RETURN inserted;
END;
$$;
REVOKE ALL ON FUNCTION public.staff_materialize_schedule(uuid, date)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.staff_materialize_schedule(uuid, date) TO service_role;

CREATE OR REPLACE FUNCTION public.staff_pattern_save(
  p_society_id uuid,
  p_pattern_id uuid,
  p_staff_id uuid,
  p_team_id uuid,
  p_area_id uuid,
  p_vendor_contract_id uuid,
  p_mode text,
  p_weekdays smallint[],
  p_starts_at time,
  p_ends_at time,
  p_fixed_weekly_off integer,
  p_flexible_weekly_off boolean,
  p_effective_from date,
  p_effective_through date,
  p_request_id text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE pattern_id uuid; previous public.staff_shift_patterns; cutoff date;
BEGIN
  PERFORM pg_catalog.set_config('app.staff_request_id', p_request_id, true);
  IF auth.uid() IS NULL OR NOT private.module_enabled(p_society_id, 'staff')
    OR NOT private.society_writable(p_society_id)
    OR NOT (private.has_role(p_society_id, ARRAY['admin']::text[]) OR private.staff_delegation_scope(p_society_id, p_team_id))
  THEN RAISE EXCEPTION 'Scoped staff planning access is required.' USING ERRCODE = '42501'; END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.staff_members
    WHERE society_id = p_society_id AND id = p_staff_id AND staff_type = 'society'
      AND employment_status <> 'left'
  ) OR NOT EXISTS (
    SELECT 1 FROM public.staff_teams
    WHERE society_id = p_society_id AND id = p_team_id AND active
  ) THEN RAISE EXCEPTION 'Choose an active staff member and team.' USING ERRCODE = '22023'; END IF;
  cutoff := private.staff_schedule_cutoff(p_society_id);
  IF p_effective_from < cutoff
    AND NOT private.has_role(p_society_id, ARRAY['admin']::text[])
  THEN RAISE EXCEPTION 'The schedule starts before the automatic changeover.' USING ERRCODE = '22023'; END IF;
  INSERT INTO public.staff_shift_patterns (
    society_id, id, staff_id, team_id, area_id, vendor_contract_id, mode, weekdays, starts_at, ends_at,
    fixed_weekly_off, flexible_weekly_off, effective_from, effective_through,
    created_by, updated_by
  ) VALUES (
    p_society_id, COALESCE(p_pattern_id, gen_random_uuid()), p_staff_id, p_team_id,
    p_area_id, p_vendor_contract_id, p_mode, COALESCE(p_weekdays, ARRAY[]::smallint[]), p_starts_at, p_ends_at,
    p_fixed_weekly_off, p_flexible_weekly_off, p_effective_from, p_effective_through,
    auth.uid(), auth.uid()
  )
  ON CONFLICT (id) DO UPDATE
    SET team_id = EXCLUDED.team_id, area_id = EXCLUDED.area_id,
        vendor_contract_id = EXCLUDED.vendor_contract_id, mode = EXCLUDED.mode,
        weekdays = EXCLUDED.weekdays, starts_at = EXCLUDED.starts_at, ends_at = EXCLUDED.ends_at,
        fixed_weekly_off = EXCLUDED.fixed_weekly_off,
        flexible_weekly_off = EXCLUDED.flexible_weekly_off,
        effective_from = EXCLUDED.effective_from,
        effective_through = EXCLUDED.effective_through,
        version = public.staff_shift_patterns.version + 1,
        updated_at = now(), updated_by = auth.uid()
  WHERE public.staff_shift_patterns.society_id = p_society_id
  RETURNING * INTO previous;
  pattern_id := previous.id;
  IF pattern_id IS NULL THEN RAISE EXCEPTION 'The shift pattern was not found.' USING ERRCODE = 'P0002'; END IF;
  PERFORM public.staff_materialize_schedule(
    p_society_id,
    (date_trunc('week', private.staff_local_date(p_society_id))::date + 34)
  );
  INSERT INTO public.audit_logs (
    society_id, actor_id, actor_role, action, entity_type, entity_id, "after", request_id
  ) VALUES (
    p_society_id, auth.uid(),
    CASE WHEN private.has_role(p_society_id, ARRAY['admin']::text[]) THEN 'admin' ELSE 'hk_supervisor' END,
    'staff.pattern.save', 'staff_shift_pattern', pattern_id::text,
    jsonb_build_object('mode', p_mode, 'staff_id', p_staff_id, 'team_id', p_team_id,
      'effective_from', p_effective_from, 'effective_through', p_effective_through),
    p_request_id
  );
  RETURN pattern_id;
END;
$$;
REVOKE ALL ON FUNCTION public.staff_pattern_save(
  uuid, uuid, uuid, uuid, uuid, uuid, text, smallint[], time, time, integer, boolean, date, date, text
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.staff_pattern_save(
  uuid, uuid, uuid, uuid, uuid, uuid, text, smallint[], time, time, integer, boolean, date, date, text
) TO authenticated;

CREATE OR REPLACE FUNCTION public.staff_week_preview(
  p_society_id uuid,
  p_week_start date
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE start_date date := date_trunc('week', p_week_start)::date; end_date date;
BEGIN
  PERFORM private.staff_cover_authorize(p_society_id, NULL, false);
  end_date := start_date + 7;
  RETURN jsonb_build_object(
    'week_start', start_date,
    'cutover_date', private.staff_schedule_cutoff(p_society_id),
    'shifts', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'id', shift.id,
        'staff_id', shift.staff_id,
        'staff_name', staff.full_name,
        'team_id', shift.team_id,
        'team_name', team.name,
        'area_id', shift.area_id,
        'area', area.label,
        'source', shift.source,
        'original_date', shift.original_date,
        'starts_at', shift.starts_at,
        'ends_at', shift.ends_at,
        'state', shift.state,
        'rota_version_id', shift.rota_version_id,
        'added_reason', shift.added_reason
      ) ORDER BY shift.starts_at, staff.full_name)
      FROM public.staff_shifts AS shift
      JOIN public.staff_members AS staff
        ON staff.society_id = shift.society_id AND staff.id = shift.staff_id
      JOIN public.staff_teams AS team
        ON team.society_id = shift.society_id AND team.id = shift.team_id
      LEFT JOIN public.core_work_areas AS area
        ON area.society_id = shift.society_id AND area.id = shift.area_id
      WHERE shift.society_id = p_society_id
        AND shift.state <> 'cancelled'
        AND shift.starts_at < ((end_date + 1)::timestamp AT TIME ZONE (
          SELECT timezone FROM public.societies WHERE id = p_society_id
        ))
        AND shift.ends_at >= (start_date::timestamp AT TIME ZONE (
          SELECT timezone FROM public.societies WHERE id = p_society_id
        ))
        AND (
          private.has_role(p_society_id, ARRAY['admin']::text[])
          OR private.staff_delegation_scope(p_society_id, shift.team_id)
        )
    ), '[]'::jsonb)
  );
END;
$$;
REVOKE ALL ON FUNCTION public.staff_week_preview(uuid, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.staff_week_preview(uuid, date) TO authenticated;

CREATE OR REPLACE FUNCTION public.staff_rota_publish(
  p_society_id uuid,
  p_team_id uuid,
  p_week_start date,
  p_shortage_reason text,
  p_request_id text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE version_row public.staff_rota_versions;
BEGIN
  PERFORM pg_catalog.set_config('app.staff_request_id', p_request_id, true);
  IF NOT private.staff_can_publish(p_society_id, p_team_id)
    OR NOT private.society_writable(p_society_id)
  THEN RAISE EXCEPTION 'Publishing is not permitted for this team.' USING ERRCODE = '42501'; END IF;
  IF NULLIF(btrim(COALESCE(p_shortage_reason, '')), '') IS NULL
    AND EXISTS (
      SELECT 1
      FROM public.staff_coverage_rules AS rule
      CROSS JOIN generate_series(
        date_trunc('week', p_week_start)::date,
        date_trunc('week', p_week_start)::date + 6,
        interval '1 day'
      ) AS day(value)
      WHERE rule.society_id = p_society_id
        AND rule.team_id = p_team_id
        AND rule.active
        AND extract(isodow FROM day.value)::smallint = ANY(rule.weekdays)
        AND (
          SELECT count(DISTINCT shift.staff_id)
          FROM public.staff_shifts AS shift
          WHERE shift.society_id = p_society_id
            AND shift.team_id = p_team_id
            AND (rule.area_id IS NULL OR shift.area_id = rule.area_id)
            AND shift.state IN ('planned', 'started')
            AND shift.shift_span && tstzrange(
              (day.value + rule.starts_at) AT TIME ZONE (
                SELECT timezone FROM public.societies WHERE id = p_society_id
              ),
              CASE WHEN rule.ends_at > rule.starts_at
                THEN (day.value + rule.ends_at) AT TIME ZONE (
                  SELECT timezone FROM public.societies WHERE id = p_society_id
                )
                ELSE (day.value + interval '1 day' + rule.ends_at) AT TIME ZONE (
                  SELECT timezone FROM public.societies WHERE id = p_society_id
                )
              END,
              '[)'
            )
        ) < rule.minimum_people
    )
  THEN RAISE EXCEPTION 'A reason is required to publish a coverage shortage.'
    USING ERRCODE = '22023'; END IF;
  SELECT * INTO version_row
  FROM public.staff_rota_versions
  WHERE society_id = p_society_id AND team_id = p_team_id
    AND week_start = date_trunc('week', p_week_start)::date
  ORDER BY version DESC LIMIT 1
  FOR UPDATE;
  IF FOUND AND version_row.state = 'published' THEN
    RETURN version_row.id;
  END IF;
  INSERT INTO public.staff_rota_versions (
    society_id, team_id, week_start, state, version, shortage_reason,
    created_by, published_at, published_by
  ) VALUES (
    p_society_id, p_team_id, date_trunc('week', p_week_start)::date, 'published',
    COALESCE(version_row.version + 1, 1), NULLIF(btrim(COALESCE(p_shortage_reason, '')), ''),
    auth.uid(), now(), auth.uid()
  ) RETURNING * INTO version_row;
  UPDATE public.staff_shifts
  SET rota_version_id = version_row.id, state = 'planned',
      updated_at = now()
  WHERE society_id = p_society_id AND team_id = p_team_id
    AND original_date BETWEEN version_row.week_start AND version_row.week_start + 6
    AND state IN ('draft', 'planned');
  RETURN version_row.id;
END;
$$;
REVOKE ALL ON FUNCTION public.staff_rota_publish(uuid, uuid, date, text, text)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.staff_rota_publish(uuid, uuid, date, text, text)
  TO authenticated;

CREATE OR REPLACE FUNCTION public.staff_rota_no_shifts(
  p_society_id uuid,
  p_team_id uuid,
  p_week_start date,
  p_dates date[],
  p_request_id text
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE changed integer := 0;
BEGIN
  PERFORM pg_catalog.set_config('app.staff_request_id', p_request_id, true);
  IF NOT private.staff_can_publish(p_society_id, p_team_id)
    OR NOT private.society_writable(p_society_id)
  THEN RAISE EXCEPTION 'Publishing is not permitted for this team.' USING ERRCODE = '42501'; END IF;
  IF cardinality(COALESCE(p_dates, ARRAY[]::date[])) = 0
    OR EXISTS (
      SELECT 1 FROM unnest(p_dates) AS selected(value)
      WHERE value < date_trunc('week', p_week_start)::date
        OR value > date_trunc('week', p_week_start)::date + 6
    )
  THEN RAISE EXCEPTION 'Choose dates from the selected week.' USING ERRCODE = '22023'; END IF;
  IF EXISTS (
    SELECT 1
    FROM public.staff_shifts AS shift
    LEFT JOIN public.staff_shift_marks AS mark
      ON mark.society_id = shift.society_id AND mark.shift_id = shift.id
    WHERE shift.society_id = p_society_id
      AND shift.team_id = p_team_id
      AND shift.original_date = ANY(p_dates)
      AND (shift.state = 'started' OR mark.id IS NOT NULL)
  ) THEN RAISE EXCEPTION 'Started or recorded shifts cannot be cleared.' USING ERRCODE = '23505'; END IF;
  UPDATE public.staff_shifts
  SET state = 'cancelled', no_shift_confirmed = true,
    added_reason = 'No Shifts', updated_at = now()
  WHERE society_id = p_society_id
    AND team_id = p_team_id
    AND original_date = ANY(p_dates)
    AND state IN ('draft', 'planned');
  GET DIAGNOSTICS changed = ROW_COUNT;
  RETURN changed;
END;
$$;
REVOKE ALL ON FUNCTION public.staff_rota_no_shifts(uuid, uuid, date, date[], text)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.staff_rota_no_shifts(uuid, uuid, date, date[], text)
  TO authenticated;
