-- P71A leave, weekly rest, replacement links and interval coverage.
CREATE TABLE public.staff_time_off (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  society_id uuid NOT NULL REFERENCES public.societies (id) ON DELETE RESTRICT,
  staff_id uuid NOT NULL,
  starts_on date NOT NULL,
  ends_on date NOT NULL,
  kind text NOT NULL,
  state text NOT NULL DEFAULT 'proposed',
  reason text,
  requested_by uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  decided_by uuid REFERENCES public.profiles (id) ON DELETE RESTRICT,
  decided_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT staff_time_off_staff_fkey
    FOREIGN KEY (society_id, staff_id)
    REFERENCES public.staff_members (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT staff_time_off_dates_check CHECK (ends_on >= starts_on),
  CONSTRAINT staff_time_off_kind_check CHECK (kind IN ('leave', 'rest', 'absence')),
  CONSTRAINT staff_time_off_state_check CHECK (state IN ('proposed', 'confirmed', 'rejected')),
  CONSTRAINT staff_time_off_reason_check
    CHECK (reason IS NULL OR (char_length(reason) BETWEEN 1 AND 500 AND reason = btrim(reason))),
  CONSTRAINT staff_time_off_decision_check
    CHECK ((state = 'proposed') = (decided_at IS NULL AND decided_by IS NULL)),
  CONSTRAINT staff_time_off_society_id_id_key UNIQUE (society_id, id)
);
CREATE INDEX staff_time_off_society_staff_dates_idx
  ON public.staff_time_off (society_id, staff_id, starts_on DESC, ends_on);

CREATE TABLE public.staff_rest_allocations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  society_id uuid NOT NULL REFERENCES public.societies (id) ON DELETE RESTRICT,
  staff_id uuid NOT NULL,
  expected_week date NOT NULL,
  rest_date date NOT NULL,
  source text NOT NULL,
  allocated_at timestamptz NOT NULL DEFAULT now(),
  allocated_by uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  CONSTRAINT staff_rest_allocations_staff_fkey
    FOREIGN KEY (society_id, staff_id)
    REFERENCES public.staff_members (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT staff_rest_allocations_week_check
    CHECK (extract(isodow FROM expected_week) = 1),
  CONSTRAINT staff_rest_allocations_source_check CHECK (source IN ('planned_rest', 'actual_rest')),
  CONSTRAINT staff_rest_allocations_employee_week_key UNIQUE (society_id, staff_id, expected_week),
  CONSTRAINT staff_rest_allocations_employee_date_key UNIQUE (society_id, staff_id, rest_date)
);
CREATE INDEX staff_rest_allocations_society_week_idx
  ON public.staff_rest_allocations (society_id, staff_id, expected_week, rest_date);

CREATE TABLE public.staff_cover_links (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  society_id uuid NOT NULL REFERENCES public.societies (id) ON DELETE RESTRICT,
  original_shift_id uuid NOT NULL,
  replacement_staff_id uuid NOT NULL,
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL,
  state text NOT NULL DEFAULT 'proposed',
  reason text NOT NULL,
  proposed_by uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  confirmed_by uuid REFERENCES public.profiles (id) ON DELETE RESTRICT,
  confirmed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  cover_span tstzrange GENERATED ALWAYS AS (tstzrange(starts_at, ends_at, '[)')) STORED,
  CONSTRAINT staff_cover_links_shift_fkey
    FOREIGN KEY (society_id, original_shift_id)
    REFERENCES public.staff_shifts (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT staff_cover_links_staff_fkey
    FOREIGN KEY (society_id, replacement_staff_id)
    REFERENCES public.staff_members (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT staff_cover_links_times_check CHECK (ends_at > starts_at),
  CONSTRAINT staff_cover_links_state_check CHECK (state IN ('proposed', 'confirmed', 'cancelled')),
  CONSTRAINT staff_cover_links_reason_check
    CHECK (char_length(reason) BETWEEN 1 AND 500 AND reason = btrim(reason)),
  CONSTRAINT staff_cover_links_confirm_check
    CHECK ((state = 'confirmed') = (confirmed_by IS NOT NULL AND confirmed_at IS NOT NULL)),
  CONSTRAINT staff_cover_links_original_interval_key UNIQUE (society_id, original_shift_id, starts_at, ends_at),
  CONSTRAINT staff_cover_links_society_id_id_key UNIQUE (society_id, id),
  CONSTRAINT staff_cover_links_no_overlap EXCLUDE USING gist (
    replacement_staff_id extensions.gist_uuid_ops WITH =,
    cover_span WITH &&
  ) WHERE (state = 'confirmed')
);
CREATE INDEX staff_cover_links_society_shift_idx
  ON public.staff_cover_links (society_id, original_shift_id, state);
CREATE INDEX staff_cover_links_society_staff_idx
  ON public.staff_cover_links (society_id, replacement_staff_id, starts_at);

CREATE TABLE public.staff_coverage_rules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  society_id uuid NOT NULL REFERENCES public.societies (id) ON DELETE RESTRICT,
  team_id uuid NOT NULL,
  area_id uuid,
  weekdays smallint[] NOT NULL DEFAULT ARRAY[1,2,3,4,5,6,7]::smallint[],
  starts_at time NOT NULL,
  ends_at time NOT NULL,
  minimum_people integer NOT NULL,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  CONSTRAINT staff_coverage_rules_team_fkey
    FOREIGN KEY (society_id, team_id)
    REFERENCES public.staff_teams (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT staff_coverage_rules_area_fkey
    FOREIGN KEY (society_id, area_id)
    REFERENCES public.core_work_areas (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT staff_coverage_rules_weekdays_check
    CHECK (
      cardinality(weekdays) BETWEEN 1 AND 7
      AND weekdays <@ ARRAY[1,2,3,4,5,6,7]::smallint[]
    ),
  CONSTRAINT staff_coverage_rules_times_check CHECK (starts_at <> ends_at),
  CONSTRAINT staff_coverage_rules_minimum_check CHECK (minimum_people BETWEEN 1 AND 200),
  CONSTRAINT staff_coverage_rules_society_id_id_key UNIQUE (society_id, id)
);
CREATE INDEX staff_coverage_rules_society_team_idx
  ON public.staff_coverage_rules (society_id, team_id, active);

ALTER TABLE public.staff_time_off ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.staff_rest_allocations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.staff_cover_links ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.staff_coverage_rules ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.staff_time_off, public.staff_rest_allocations,
  public.staff_cover_links, public.staff_coverage_rules
  FROM PUBLIC, anon, authenticated, service_role;
CREATE POLICY staff_time_off_no_direct_access
  ON public.staff_time_off FOR ALL TO authenticated USING (false) WITH CHECK (false);
CREATE POLICY staff_rest_allocations_no_direct_access
  ON public.staff_rest_allocations FOR ALL TO authenticated USING (false) WITH CHECK (false);
CREATE POLICY staff_cover_links_no_direct_access
  ON public.staff_cover_links FOR ALL TO authenticated USING (false) WITH CHECK (false);
CREATE POLICY staff_coverage_rules_no_direct_access
  ON public.staff_coverage_rules FOR ALL TO authenticated USING (false) WITH CHECK (false);

CREATE OR REPLACE FUNCTION public.staff_time_off_save(
  p_society_id uuid,
  p_staff_id uuid,
  p_starts_on date,
  p_ends_on date,
  p_kind text,
  p_state text,
  p_reason text,
  p_request_id text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE new_id uuid; team_id uuid;
BEGIN
  PERFORM pg_catalog.set_config('app.staff_request_id', p_request_id, true);
  SELECT pattern.team_id INTO team_id
  FROM public.staff_shift_patterns AS pattern
  WHERE pattern.society_id = p_society_id AND pattern.staff_id = p_staff_id
    AND pattern.active
  ORDER BY pattern.effective_from DESC LIMIT 1;
  IF NOT private.staff_delegation_scope(p_society_id, team_id)
    OR NOT private.society_writable(p_society_id)
  THEN RAISE EXCEPTION 'Scoped staff planning access is required.' USING ERRCODE = '42501'; END IF;
  IF p_kind NOT IN ('leave', 'rest', 'absence')
    OR p_state NOT IN ('proposed', 'confirmed')
    OR p_starts_on IS NULL OR p_ends_on < p_starts_on
    OR (p_state = 'confirmed' AND NOT private.staff_can_publish(p_society_id, team_id))
  THEN RAISE EXCEPTION 'The time-off request is invalid.' USING ERRCODE = '22023'; END IF;
  INSERT INTO public.staff_time_off (
    society_id, staff_id, starts_on, ends_on, kind, state, reason, requested_by,
    decided_by, decided_at
  ) VALUES (
    p_society_id, p_staff_id, p_starts_on, p_ends_on, p_kind, p_state,
    NULLIF(btrim(COALESCE(p_reason, '')), ''), auth.uid(),
    CASE WHEN p_state = 'confirmed' THEN auth.uid() END,
    CASE WHEN p_state = 'confirmed' THEN now() END
  ) RETURNING id INTO new_id;
  RETURN new_id;
END;
$$;
REVOKE ALL ON FUNCTION public.staff_time_off_save(
  uuid, uuid, date, date, text, text, text, text
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.staff_time_off_save(
  uuid, uuid, date, date, text, text, text, text
) TO authenticated;

CREATE OR REPLACE FUNCTION public.staff_rest_record(
  p_society_id uuid,
  p_staff_id uuid,
  p_rest_date date,
  p_request_id text
)
RETURNS date
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  team_id uuid;
  cutoff date;
  expected_week date;
  shift_conflict boolean;
BEGIN
  SELECT pattern.team_id INTO team_id
  FROM public.staff_shift_patterns AS pattern
  WHERE pattern.society_id = p_society_id AND pattern.staff_id = p_staff_id AND pattern.active
  ORDER BY pattern.effective_from DESC LIMIT 1;
  IF NOT private.staff_delegation_scope(p_society_id, team_id)
    OR NOT private.society_writable(p_society_id)
  THEN RAISE EXCEPTION 'Scoped attendance access is required.' USING ERRCODE = '42501'; END IF;
  cutoff := private.staff_schedule_cutoff(p_society_id);
  SELECT date_trunc('week', shifts.week)::date
  INTO expected_week
  FROM (
    SELECT generate_series(
      date_trunc('week', cutoff)::date,
      date_trunc('week', p_rest_date)::date,
      interval '7 days'
    )::date AS week
  ) AS shifts
  JOIN public.staff_shift_patterns AS pattern
    ON pattern.society_id = p_society_id AND pattern.staff_id = p_staff_id
   AND pattern.active AND pattern.mode = 'usual'
  WHERE NOT EXISTS (
    SELECT 1 FROM public.staff_rest_allocations AS allocation
    WHERE allocation.society_id = p_society_id
      AND allocation.staff_id = p_staff_id
      AND allocation.expected_week = shifts.week
  )
  ORDER BY shifts.week
  LIMIT 1;
  IF expected_week IS NULL THEN
    expected_week := date_trunc('week', p_rest_date)::date;
  END IF;
  shift_conflict := EXISTS (
    SELECT 1 FROM public.staff_shifts AS shift
    WHERE shift.society_id = p_society_id AND shift.staff_id = p_staff_id
      AND shift.original_date = p_rest_date
      AND shift.state IN ('planned', 'started')
  );
  IF shift_conflict THEN
    RAISE EXCEPTION 'A shift starts on the recorded rest date.' USING ERRCODE = '23505', HINT = 'invalid_state';
  END IF;
  INSERT INTO public.staff_rest_allocations (
    society_id, staff_id, expected_week, rest_date, source, allocated_by
  ) VALUES (p_society_id, p_staff_id, expected_week, p_rest_date, 'actual_rest', auth.uid());
  INSERT INTO public.staff_time_off (
    society_id, staff_id, starts_on, ends_on, kind, state, requested_by, decided_by, decided_at
  ) VALUES (
    p_society_id, p_staff_id, p_rest_date, p_rest_date, 'rest', 'confirmed',
    auth.uid(), auth.uid(), now()
  );
  RETURN expected_week;
END;
$$;
REVOKE ALL ON FUNCTION public.staff_rest_record(uuid, uuid, date, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.staff_rest_record(uuid, uuid, date, text) TO authenticated;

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
DECLARE shift_row public.staff_shifts; new_id uuid;
BEGIN
  PERFORM pg_catalog.set_config('app.staff_request_id', p_request_id, true);
  SELECT * INTO shift_row FROM public.staff_shifts
  WHERE society_id = p_society_id AND id = p_shift_id FOR UPDATE;
  IF NOT FOUND OR shift_row.state NOT IN ('draft', 'planned') THEN
    RAISE EXCEPTION 'The shift is not available for cover.' USING ERRCODE = '23505';
  END IF;
  IF NOT private.staff_delegation_scope(p_society_id, shift_row.team_id)
    OR NOT private.society_writable(p_society_id)
  THEN RAISE EXCEPTION 'Scoped staff planning access is required.' USING ERRCODE = '42501'; END IF;
  IF p_starts_at < shift_row.starts_at OR p_ends_at > shift_row.ends_at
    OR p_replacement_staff_id = shift_row.staff_id
  THEN RAISE EXCEPTION 'Cover must stay within the original shift.' USING ERRCODE = '22023'; END IF;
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
  THEN RAISE EXCEPTION 'The replacement is unavailable for this interval.' USING ERRCODE = '23505', HINT = 'invalid_state'; END IF;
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
REVOKE ALL ON FUNCTION public.staff_cover_propose(
  uuid, uuid, uuid, timestamptz, timestamptz, text, text
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.staff_cover_propose(
  uuid, uuid, uuid, timestamptz, timestamptz, text, text
) TO authenticated;

CREATE OR REPLACE FUNCTION public.staff_cover_confirm(
  p_society_id uuid,
  p_cover_id uuid,
  p_request_id text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE cover_row public.staff_cover_links; shift_row public.staff_shifts;
BEGIN
  PERFORM pg_catalog.set_config('app.staff_request_id', p_request_id, true);
  SELECT * INTO cover_row FROM public.staff_cover_links
  WHERE society_id = p_society_id AND id = p_cover_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'The proposed cover was not found.' USING ERRCODE = 'P0002'; END IF;
  SELECT * INTO shift_row FROM public.staff_shifts
  WHERE society_id = cover_row.society_id AND id = cover_row.original_shift_id;
  IF NOT private.staff_can_publish(p_society_id, shift_row.team_id)
    OR NOT private.society_writable(p_society_id)
  THEN RAISE EXCEPTION 'Publishing is not permitted for this team.' USING ERRCODE = '42501'; END IF;
  UPDATE public.staff_cover_links
  SET state = 'confirmed', confirmed_by = auth.uid(), confirmed_at = now()
  WHERE society_id = p_society_id AND id = p_cover_id AND state = 'proposed';
  IF NOT FOUND THEN RAISE EXCEPTION 'The proposed cover changed.' USING ERRCODE = '23505', HINT = 'stale'; END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.staff_cover_confirm(uuid, uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.staff_cover_confirm(uuid, uuid, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.staff_relief_record(
  p_society_id uuid,
  p_staff_id uuid,
  p_team_id uuid,
  p_area_id uuid,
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
DECLARE new_id uuid; local_start date;
BEGIN
  IF NOT private.staff_delegation_scope(p_society_id, p_team_id)
    OR NOT private.society_writable(p_society_id)
  THEN RAISE EXCEPTION 'Scoped attendance access is required.' USING ERRCODE = '42501'; END IF;
  IF p_starts_at >= p_ends_at OR char_length(btrim(COALESCE(p_reason, ''))) NOT BETWEEN 1 AND 500
  THEN RAISE EXCEPTION 'The relief shift is invalid.' USING ERRCODE = '22023'; END IF;
  local_start := (p_starts_at AT TIME ZONE (SELECT timezone FROM public.societies WHERE id = p_society_id))::date;
  INSERT INTO public.staff_shifts (
    society_id, staff_id, team_id, area_id, source, slot_key, original_date,
    starts_at, ends_at, state, added_reason, created_by
  ) VALUES (
    p_society_id, p_staff_id, p_team_id, p_area_id, 'relief',
    'relief:' || auth.uid()::text || ':' || p_request_id, local_start,
    p_starts_at, p_ends_at, 'planned', btrim(p_reason), auth.uid()
  ) RETURNING id INTO new_id;
  RETURN new_id;
END;
$$;
REVOKE ALL ON FUNCTION public.staff_relief_record(
  uuid, uuid, uuid, uuid, timestamptz, timestamptz, text, text
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.staff_relief_record(
  uuid, uuid, uuid, uuid, timestamptz, timestamptz, text, text
) TO authenticated;

CREATE OR REPLACE FUNCTION public.staff_coverage_rule_save(
  p_society_id uuid,
  p_rule_id uuid,
  p_team_id uuid,
  p_area_id uuid,
  p_weekdays smallint[],
  p_starts_at time,
  p_ends_at time,
  p_minimum_people integer,
  p_active boolean,
  p_request_id text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE new_id uuid;
BEGIN
  IF NOT private.has_role(p_society_id, ARRAY['admin']::text[])
    OR NOT private.society_writable(p_society_id)
  THEN RAISE EXCEPTION 'Staff administrator access is required.' USING ERRCODE = '42501'; END IF;
  INSERT INTO public.staff_coverage_rules (
    society_id, id, team_id, area_id, weekdays, starts_at, ends_at,
    minimum_people, active, created_by
  ) VALUES (
    p_society_id, COALESCE(p_rule_id, gen_random_uuid()), p_team_id, p_area_id,
    p_weekdays, p_starts_at, p_ends_at, p_minimum_people, p_active, auth.uid()
  )
  ON CONFLICT (id) DO UPDATE
    SET team_id = EXCLUDED.team_id, area_id = EXCLUDED.area_id,
      weekdays = EXCLUDED.weekdays, starts_at = EXCLUDED.starts_at,
      ends_at = EXCLUDED.ends_at, minimum_people = EXCLUDED.minimum_people,
      active = EXCLUDED.active
  WHERE public.staff_coverage_rules.society_id = p_society_id
  RETURNING id INTO new_id;
  RETURN new_id;
END;
$$;
REVOKE ALL ON FUNCTION public.staff_coverage_rule_save(
  uuid, uuid, uuid, uuid, smallint[], time, time, integer, boolean, text
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.staff_coverage_rule_save(
  uuid, uuid, uuid, uuid, smallint[], time, time, integer, boolean, text
) TO authenticated;

CREATE OR REPLACE FUNCTION public.staff_coverage(
  p_society_id uuid,
  p_from timestamp,
  p_through timestamp
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE timezone_name text;
BEGIN
  PERFORM private.staff_cover_authorize(p_society_id, NULL, false);
  SELECT timezone INTO timezone_name FROM public.societies WHERE id = p_society_id;
  RETURN jsonb_build_object(
    'from', p_from,
    'through', p_through,
    'segments', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'team_id', segment.team_id,
        'area_id', segment.area_id,
        'starts_at', segment.starts_at,
        'ends_at', segment.ends_at,
        'minimum_people', segment.minimum_people,
        'planned_people', segment.planned_people,
        'confirmed_people', segment.confirmed_people,
        'missing_people', greatest(segment.minimum_people - segment.confirmed_people, 0)
      ) ORDER BY segment.starts_at, segment.team_id)
      FROM (
        SELECT boundary.team_id, boundary.area_id, boundary.starts_at, boundary.ends_at,
          boundary.minimum_people,
          (
            SELECT count(DISTINCT shift.staff_id)::integer
            FROM public.staff_shifts AS shift
            WHERE shift.society_id = p_society_id
              AND shift.team_id = boundary.team_id
              AND (shift.area_id = boundary.area_id OR boundary.area_id IS NULL)
              AND shift.state IN ('planned', 'started')
              AND shift.starts_at < boundary.ends_at AND shift.ends_at > boundary.starts_at
          ) AS planned_people,
          (
            SELECT count(DISTINCT person.staff_id)::integer
            FROM (
              SELECT shift.staff_id
              FROM public.staff_shifts AS shift
              JOIN public.staff_shift_marks AS mark
                ON mark.society_id = shift.society_id AND mark.shift_id = shift.id
              WHERE shift.society_id = p_society_id
                AND shift.team_id = boundary.team_id
                AND (shift.area_id = boundary.area_id OR boundary.area_id IS NULL)
                AND mark.status = 'present'
                AND shift.starts_at < boundary.ends_at AND shift.ends_at > boundary.starts_at
              UNION
              SELECT cover.replacement_staff_id
              FROM public.staff_cover_links AS cover
              JOIN public.staff_shifts AS original
                ON original.society_id = cover.society_id AND original.id = cover.original_shift_id
              WHERE cover.society_id = p_society_id AND cover.state = 'confirmed'
                AND original.team_id = boundary.team_id
                AND (original.area_id = boundary.area_id OR boundary.area_id IS NULL)
                AND cover.starts_at < boundary.ends_at AND cover.ends_at > boundary.starts_at
            ) AS person
          ) AS confirmed_people
        FROM (
          SELECT rule.team_id, rule.area_id,
            (day.value + rule.starts_at) AT TIME ZONE timezone_name AS starts_at,
            CASE WHEN rule.ends_at > rule.starts_at
              THEN (day.value + rule.ends_at) AT TIME ZONE timezone_name
              ELSE (day.value + interval '1 day' + rule.ends_at) AT TIME ZONE timezone_name
            END AS ends_at,
            rule.minimum_people
          FROM public.staff_coverage_rules AS rule
          CROSS JOIN generate_series(p_from::date, p_through::date, interval '1 day') AS day(value)
          WHERE rule.society_id = p_society_id AND rule.active
            AND extract(isodow FROM day.value)::smallint = ANY(rule.weekdays)
        ) AS boundary
      ) AS segment
      WHERE (
        private.has_role(p_society_id, ARRAY['admin']::text[])
        OR private.staff_delegation_scope(p_society_id, segment.team_id)
      )
        AND (
          segment.planned_people < segment.minimum_people
          OR segment.confirmed_people < segment.minimum_people
        )
    ), '[]'::jsonb)
  );
END;
$$;
REVOKE ALL ON FUNCTION public.staff_coverage(uuid, timestamp, timestamp) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.staff_coverage(uuid, timestamp, timestamp) TO authenticated;
