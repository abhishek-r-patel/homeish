-- P71A reasoned month review, signed staff statements and immutable snapshots.
CREATE TABLE public.staff_month_versions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  society_id uuid NOT NULL REFERENCES public.societies (id) ON DELETE RESTRICT,
  month_start date NOT NULL,
  version integer NOT NULL,
  status text NOT NULL DEFAULT 'draft',
  signed_at timestamptz,
  signed_by uuid REFERENCES public.profiles (id) ON DELETE RESTRICT,
  reopened_at timestamptz,
  reopened_by uuid REFERENCES public.profiles (id) ON DELETE RESTRICT,
  reopen_reason text,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT staff_month_versions_month_check CHECK (month_start = date_trunc('month', month_start)),
  CONSTRAINT staff_month_versions_status_check CHECK (status IN ('draft', 'signed', 'reopened')),
  CONSTRAINT staff_month_versions_sign_check
    CHECK (
      (status IN ('signed', 'reopened') AND signed_at IS NOT NULL AND signed_by IS NOT NULL)
      OR (status = 'draft' AND signed_at IS NULL AND signed_by IS NULL)
    ),
  CONSTRAINT staff_month_versions_reopen_check
    CHECK (
      (status = 'reopened' AND reopened_at IS NOT NULL AND reopened_by IS NOT NULL
        AND char_length(reopen_reason) BETWEEN 1 AND 500)
      OR (status <> 'reopened' AND reopened_at IS NULL AND reopened_by IS NULL AND reopen_reason IS NULL)
    ),
  CONSTRAINT staff_month_versions_society_id_id_key UNIQUE (society_id, id),
  CONSTRAINT staff_month_versions_society_month_version_key UNIQUE (society_id, month_start, version)
);
CREATE INDEX staff_month_versions_society_month_idx
  ON public.staff_month_versions (society_id, month_start DESC, version DESC);

CREATE TABLE public.staff_no_work_expected (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  society_id uuid NOT NULL REFERENCES public.societies (id) ON DELETE RESTRICT,
  staff_id uuid NOT NULL,
  unconfigured_date date NOT NULL,
  reason text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  month_version_id uuid,
  CONSTRAINT staff_no_work_expected_staff_fkey
    FOREIGN KEY (society_id, staff_id)
    REFERENCES public.staff_members (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT staff_no_work_expected_month_fkey
    FOREIGN KEY (society_id, month_version_id)
    REFERENCES public.staff_month_versions (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT staff_no_work_expected_reason_check
    CHECK (char_length(reason) BETWEEN 1 AND 500 AND reason = btrim(reason)),
  CONSTRAINT staff_no_work_expected_staff_date_key UNIQUE (society_id, staff_id, unconfigured_date),
  CONSTRAINT staff_no_work_expected_society_id_id_key UNIQUE (society_id, id)
);
CREATE INDEX staff_no_work_expected_society_month_idx
  ON public.staff_no_work_expected (society_id, unconfigured_date, staff_id);

CREATE TABLE public.staff_statement_lines (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  society_id uuid NOT NULL REFERENCES public.societies (id) ON DELETE RESTRICT,
  month_version_id uuid NOT NULL,
  shift_id uuid NOT NULL,
  staff_id uuid NOT NULL,
  staff_code text NOT NULL,
  staff_name text NOT NULL,
  team_name text NOT NULL,
  area_name text,
  start_date date NOT NULL,
  planned_start timestamptz NOT NULL,
  planned_end timestamptz NOT NULL,
  status text NOT NULL,
  actual_start timestamptz,
  actual_end timestamptz,
  actual_minutes integer,
  cover_for_shift uuid,
  corrected boolean NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT staff_statement_lines_version_fkey
    FOREIGN KEY (society_id, month_version_id)
    REFERENCES public.staff_month_versions (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT staff_statement_lines_shift_fkey
    FOREIGN KEY (society_id, shift_id)
    REFERENCES public.staff_shifts (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT staff_statement_lines_staff_fkey
    FOREIGN KEY (society_id, staff_id)
    REFERENCES public.staff_members (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT staff_statement_lines_status_check CHECK (status IN ('present', 'absent', 'leave')),
  CONSTRAINT staff_statement_lines_times_check
    CHECK (
      (actual_start IS NULL) = (actual_end IS NULL)
      AND (actual_start IS NULL OR actual_end > actual_start)
    ),
  CONSTRAINT staff_statement_lines_minutes_check CHECK (actual_minutes IS NULL OR actual_minutes > 0),
  CONSTRAINT staff_statement_lines_version_shift_key UNIQUE (society_id, month_version_id, shift_id)
);
CREATE INDEX staff_statement_lines_version_idx
  ON public.staff_statement_lines (society_id, month_version_id, staff_id, start_date);

ALTER TABLE public.staff_month_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.staff_no_work_expected ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.staff_statement_lines ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.staff_month_versions, public.staff_no_work_expected,
  public.staff_statement_lines FROM PUBLIC, anon, authenticated, service_role;
CREATE POLICY staff_month_versions_no_direct_access
  ON public.staff_month_versions FOR ALL TO authenticated USING (false) WITH CHECK (false);
CREATE POLICY staff_no_work_expected_no_direct_access
  ON public.staff_no_work_expected FOR ALL TO authenticated USING (false) WITH CHECK (false);
CREATE POLICY staff_statement_lines_no_direct_access
  ON public.staff_statement_lines FOR ALL TO authenticated USING (false) WITH CHECK (false);

ALTER TABLE public.staff_shift_marks
  ADD CONSTRAINT staff_shift_marks_locked_month_fkey
  FOREIGN KEY (society_id, locked_month_version)
  REFERENCES public.staff_month_versions (society_id, id) ON DELETE RESTRICT;

CREATE OR REPLACE FUNCTION private.staff_statement_reject()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF COALESCE(current_setting('app.staff_retention', true), '') = 'true' THEN
    RETURN OLD;
  END IF;
  RAISE EXCEPTION 'Signed staff statement lines are immutable.' USING ERRCODE = '42501';
END;
$$;
REVOKE ALL ON FUNCTION private.staff_statement_reject()
  FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER staff_statement_lines_reject_change
  BEFORE UPDATE OR DELETE ON public.staff_statement_lines
  FOR EACH ROW EXECUTE FUNCTION private.staff_statement_reject();

CREATE OR REPLACE FUNCTION public.staff_month_review(
  p_society_id uuid,
  p_month date
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  target_month date := date_trunc('month', p_month)::date;
  month_end date := (date_trunc('month', p_month)::date + interval '1 month')::date;
  current_version public.staff_month_versions;
BEGIN
  PERFORM private.staff_cover_authorize(p_society_id, NULL, false);
  SELECT * INTO current_version
  FROM public.staff_month_versions AS month_version
  WHERE month_version.society_id = p_society_id
    AND month_version.month_start = target_month
  ORDER BY version DESC LIMIT 1;
  RETURN jsonb_build_object(
    'month', target_month,
    'version', CASE WHEN current_version.id IS NULL THEN NULL ELSE jsonb_build_object(
      'id', current_version.id,
      'number', current_version.version,
      'status', current_version.status,
      'signed_at', current_version.signed_at
    ) END,
    'total_shifts', (
      SELECT count(*)::integer FROM public.staff_shifts
      WHERE society_id = p_society_id AND original_date >= target_month
        AND original_date < month_end AND state <> 'cancelled'
    ),
    'present_shifts', (
      SELECT count(*)::integer
      FROM public.staff_shifts AS shift
      JOIN public.staff_shift_marks AS mark
        ON mark.society_id = shift.society_id AND mark.shift_id = shift.id
      WHERE shift.society_id = p_society_id AND shift.original_date >= target_month
        AND shift.original_date < month_end AND mark.status = 'present'
    ),
    'missing_shifts', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'shift_id', shift.id,
        'staff_id', shift.staff_id,
        'staff_name', staff.full_name,
        'starts_at', shift.starts_at,
        'ends_at', shift.ends_at
      ) ORDER BY shift.starts_at)
      FROM public.staff_shifts AS shift
      JOIN public.staff_members AS staff
        ON staff.society_id = shift.society_id AND staff.id = shift.staff_id
      LEFT JOIN public.staff_shift_marks AS mark
        ON mark.society_id = shift.society_id AND mark.shift_id = shift.id
      WHERE shift.society_id = p_society_id
        AND shift.original_date >= target_month AND shift.original_date < month_end
        AND shift.state <> 'cancelled' AND mark.id IS NULL
        AND (
          private.has_role(p_society_id, ARRAY['admin']::text[])
          OR private.staff_delegation_scope(p_society_id, shift.team_id)
        )
    ), '[]'::jsonb),
    'open_disputes', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'shift_id', shift.id,
        'query_id', query.id,
        'staff_name', staff.full_name,
        'reason', query.reason
      ) ORDER BY query.created_at)
      FROM public.staff_attendance_queries AS query
      JOIN public.staff_shift_marks AS mark
        ON mark.society_id = query.society_id AND mark.id = query.shift_mark_id
      JOIN public.staff_shifts AS shift
        ON shift.society_id = mark.society_id AND shift.id = mark.shift_id
      JOIN public.staff_members AS staff
        ON staff.society_id = shift.society_id AND staff.id = shift.staff_id
      WHERE query.society_id = p_society_id AND query.status = 'open'
        AND shift.original_date >= target_month AND shift.original_date < month_end
        AND (
          private.has_role(p_society_id, ARRAY['admin']::text[])
          OR private.staff_delegation_scope(p_society_id, shift.team_id)
        )
    ), '[]'::jsonb),
    'outstanding_rest', COALESCE((
    SELECT jsonb_agg(jsonb_build_object(
      'staff_id', pending.staff_id,
      'staff_name', pending.staff_name,
      'weeks', pending.weeks,
      'oldest_week', pending.oldest_week
    ) ORDER BY pending.staff_name)
    FROM (
      SELECT staff.id AS staff_id, staff.full_name AS staff_name,
        count(*)::integer AS weeks,
        min(expected.week)::date AS oldest_week
      FROM public.staff_members AS staff
      JOIN public.staff_shift_patterns AS pattern
        ON pattern.society_id = staff.society_id
       AND pattern.staff_id = staff.id
       AND pattern.active
       AND pattern.mode = 'usual'
      CROSS JOIN generate_series(
        greatest(
          date_trunc('week', private.staff_schedule_cutoff(p_society_id))::date,
          date_trunc('week', pattern.effective_from)::date
        ),
        date_trunc('week', private.staff_local_date(p_society_id))::date - 7,
        interval '7 days'
      ) AS expected(week)
      WHERE staff.society_id = p_society_id
        AND staff.staff_type = 'society'
        AND expected.week <= COALESCE(pattern.effective_through, 'infinity'::date)
        AND NOT EXISTS (
          SELECT 1 FROM public.staff_rest_allocations AS allocation
          WHERE allocation.society_id = p_society_id
            AND allocation.staff_id = staff.id
            AND allocation.expected_week = expected.week
        )
        AND (
          private.has_role(p_society_id, ARRAY['admin']::text[])
          OR private.staff_delegation_scope(p_society_id, pattern.team_id)
        )
      GROUP BY staff.id, staff.full_name
    ) AS pending
    ), '[]'::jsonb),
    'unconfigured_dates', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'staff_id', staff.id,
        'staff_name', staff.full_name,
        'date', day.value,
        'decided', decision.id IS NOT NULL,
        'reason', decision.reason
      ) ORDER BY staff.full_name, day.value)
      FROM public.staff_members AS staff
      CROSS JOIN generate_series(target_month, month_end - 1, interval '1 day') AS day(value)
      LEFT JOIN public.staff_shift_patterns AS pattern
        ON pattern.society_id = staff.society_id AND pattern.staff_id = staff.id
       AND pattern.mode = 'usual' AND pattern.active
       AND day.value BETWEEN pattern.effective_from AND COALESCE(pattern.effective_through, 'infinity'::date)
       AND extract(isodow FROM day.value)::smallint = ANY(pattern.weekdays)
      LEFT JOIN public.staff_no_work_expected AS decision
        ON decision.society_id = staff.society_id
       AND decision.staff_id = staff.id
       AND decision.unconfigured_date = day.value
      WHERE staff.society_id = p_society_id AND staff.staff_type = 'society'
        AND staff.employment_status <> 'left'
        AND pattern.id IS NULL
        AND decision.id IS NULL
        AND NOT EXISTS (
          SELECT 1 FROM public.staff_shifts AS actual_shift
          WHERE actual_shift.society_id = p_society_id
            AND actual_shift.staff_id = staff.id
            AND actual_shift.original_date = day.value
            AND actual_shift.state <> 'cancelled'
        )
        AND private.has_role(p_society_id, ARRAY['admin']::text[])
    ), '[]'::jsonb),
    'can_sign', private.has_role(p_society_id, ARRAY['admin']::text[]),
    'month_ended', now() >= month_end::timestamp AT TIME ZONE (
      SELECT timezone FROM public.societies WHERE id = p_society_id
    )
  );
END;
$$;
REVOKE ALL ON FUNCTION public.staff_month_review(uuid, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.staff_month_review(uuid, date) TO authenticated;

CREATE OR REPLACE FUNCTION public.staff_no_work_expected_save(
  p_society_id uuid,
  p_staff_id uuid,
  p_dates date[],
  p_reason text,
  p_request_id text
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE inserted integer := 0;
BEGIN
  PERFORM pg_catalog.set_config('app.staff_request_id', p_request_id, true);
  IF NOT private.has_role(p_society_id, ARRAY['admin']::text[])
    OR NOT private.society_writable(p_society_id)
  THEN RAISE EXCEPTION 'Staff administrator access is required.' USING ERRCODE = '42501'; END IF;
  IF cardinality(COALESCE(p_dates, ARRAY[]::date[])) = 0
    OR char_length(btrim(COALESCE(p_reason, ''))) NOT BETWEEN 1 AND 500
  THEN RAISE EXCEPTION 'Choose dates and enter a reason.' USING ERRCODE = '22023'; END IF;
  INSERT INTO public.staff_no_work_expected (
    society_id, staff_id, unconfigured_date, reason, created_by
  )
  SELECT p_society_id, p_staff_id, selected, btrim(p_reason), auth.uid()
  FROM unnest(p_dates) AS selected
  ON CONFLICT (society_id, staff_id, unconfigured_date) DO NOTHING;
  GET DIAGNOSTICS inserted = ROW_COUNT;
  RETURN inserted;
END;
$$;
REVOKE ALL ON FUNCTION public.staff_no_work_expected_save(uuid, uuid, date[], text, text)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.staff_no_work_expected_save(uuid, uuid, date[], text, text)
  TO authenticated;

CREATE OR REPLACE FUNCTION public.staff_month_sign(
  p_society_id uuid,
  p_month date,
  p_request_id text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  target_month date := date_trunc('month', p_month)::date;
  month_end date := (date_trunc('month', p_month)::date + interval '1 month')::date;
  next_version integer;
  version_id uuid;
BEGIN
  PERFORM pg_catalog.set_config('app.staff_request_id', p_request_id, true);
  IF NOT private.has_role(p_society_id, ARRAY['admin']::text[])
    OR NOT private.society_writable(p_society_id)
  THEN RAISE EXCEPTION 'Staff administrator access is required.' USING ERRCODE = '42501'; END IF;
  IF now() < (month_end::timestamp AT TIME ZONE (
      SELECT timezone FROM public.societies WHERE id = p_society_id
    ))
    OR EXISTS (
      SELECT 1 FROM public.staff_shifts AS shift
      LEFT JOIN public.staff_shift_marks AS mark
        ON mark.society_id = shift.society_id AND mark.shift_id = shift.id
      WHERE shift.society_id = p_society_id
        AND shift.original_date >= target_month AND shift.original_date < month_end
        AND shift.state <> 'cancelled' AND (mark.id IS NULL OR mark.dispute_state = 'open')
    )
    OR EXISTS (
      SELECT 1 FROM public.staff_shifts AS shift
      WHERE shift.society_id = p_society_id
        AND shift.original_date >= target_month AND shift.original_date < month_end
        AND shift.ends_at >= now() AND shift.state <> 'cancelled'
    )
    OR EXISTS (
      SELECT 1
      FROM public.staff_members AS staff
      CROSS JOIN generate_series(target_month, month_end - 1, interval '1 day') AS day(value)
      LEFT JOIN public.staff_shift_patterns AS pattern
        ON pattern.society_id = staff.society_id
       AND pattern.staff_id = staff.id
       AND pattern.mode = 'usual'
       AND pattern.active
       AND day.value BETWEEN pattern.effective_from
         AND COALESCE(pattern.effective_through, 'infinity'::date)
       AND extract(isodow FROM day.value)::smallint = ANY(pattern.weekdays)
      WHERE staff.society_id = p_society_id
        AND staff.staff_type = 'society'
        AND staff.employment_status <> 'left'
        AND (staff.exit_date IS NULL OR staff.exit_date >= day.value)
        AND pattern.id IS NULL
        AND NOT EXISTS (
          SELECT 1 FROM public.staff_shifts AS actual_shift
          WHERE actual_shift.society_id = p_society_id
            AND actual_shift.staff_id = staff.id
            AND actual_shift.original_date = day.value
            AND actual_shift.state <> 'cancelled'
        )
        AND NOT EXISTS (
          SELECT 1 FROM public.staff_no_work_expected AS decision
          WHERE decision.society_id = p_society_id
            AND decision.staff_id = staff.id
            AND decision.unconfigured_date = day.value
        )
    )
  THEN RAISE EXCEPTION 'The month has open attendance or overnight shifts.' USING ERRCODE = '23505', HINT = 'invalid_state'; END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(p_society_id::text || ':' || target_month::text, 0)
  );
  IF EXISTS (
    SELECT 1 FROM public.staff_month_versions
    WHERE society_id = p_society_id
      AND month_start = target_month
      AND status = 'signed'
  ) THEN RAISE EXCEPTION 'The month is already signed.'
    USING ERRCODE = '23505', HINT = 'invalid_state'; END IF;
  SELECT COALESCE(max(version), 0) + 1 INTO next_version
  FROM public.staff_month_versions AS month_version
  WHERE month_version.society_id = p_society_id
    AND month_version.month_start = target_month;
  INSERT INTO public.staff_month_versions (
    society_id, month_start, version, status, signed_at, signed_by
  ) VALUES (
    p_society_id, target_month, next_version, 'signed', now(), auth.uid()
  ) RETURNING id INTO version_id;
  INSERT INTO public.staff_statement_lines (
    society_id, month_version_id, shift_id, staff_id, staff_code, staff_name,
    team_name, area_name, start_date, planned_start, planned_end, status,
    actual_start, actual_end, actual_minutes, cover_for_shift, corrected
  )
  SELECT p_society_id, version_id, shift.id, staff.id, staff.staff_code, staff.full_name,
    team.name, area.label, shift.original_date, shift.starts_at, shift.ends_at,
    mark.status, mark.actual_started_at, mark.actual_finished_at,
    CASE WHEN mark.actual_started_at IS NULL THEN NULL
      ELSE floor(extract(epoch FROM (mark.actual_finished_at - mark.actual_started_at)) / 60)::integer END,
    cover.id, mark.corrected_by IS NOT NULL
  FROM public.staff_shifts AS shift
  JOIN public.staff_members AS staff
    ON staff.society_id = shift.society_id AND staff.id = shift.staff_id
  JOIN public.staff_teams AS team
    ON team.society_id = shift.society_id AND team.id = shift.team_id
  LEFT JOIN public.core_work_areas AS area
    ON area.society_id = shift.society_id AND area.id = shift.area_id
  JOIN public.staff_shift_marks AS mark
    ON mark.society_id = shift.society_id AND mark.shift_id = shift.id
  LEFT JOIN public.staff_cover_links AS cover
    ON cover.society_id = shift.society_id
   AND cover.original_shift_id = shift.id AND cover.state = 'confirmed'
  WHERE shift.society_id = p_society_id
    AND shift.original_date >= target_month AND shift.original_date < month_end
    AND shift.state <> 'cancelled'
  ORDER BY shift.starts_at, staff.full_name;
  UPDATE public.staff_shift_marks AS mark
  SET locked_month_version = version_id
  FROM public.staff_shifts AS shift
  WHERE mark.society_id = p_society_id
    AND mark.shift_id = shift.id
    AND shift.society_id = p_society_id
    AND shift.original_date >= target_month AND shift.original_date < month_end;
  UPDATE public.staff_no_work_expected
  SET month_version_id = version_id
  WHERE society_id = p_society_id
    AND unconfigured_date >= target_month AND unconfigured_date < month_end;
  INSERT INTO public.audit_logs (
    society_id, actor_id, actor_role, action, entity_type, entity_id, "after", request_id
  ) VALUES (
    p_society_id, auth.uid(), 'admin', 'staff.month.sign', 'staff_month_version',
    version_id::text, jsonb_build_object('month', target_month, 'version', next_version),
    p_request_id
  );
  RETURN version_id;
END;
$$;
REVOKE ALL ON FUNCTION public.staff_month_sign(uuid, date, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.staff_month_sign(uuid, date, text) TO authenticated;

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
    OR NOT private.society_writable(p_society_id)
    OR char_length(btrim(COALESCE(p_reason, ''))) NOT BETWEEN 1 AND 500
  THEN RAISE EXCEPTION 'A reopen reason and administrator access are required.' USING ERRCODE = '22023'; END IF;
  UPDATE public.staff_month_versions
  SET status = 'reopened', reopened_at = now(), reopened_by = auth.uid(),
    reopen_reason = btrim(p_reason)
  WHERE society_id = p_society_id AND id = p_month_version_id AND status = 'signed';
  IF NOT FOUND THEN RAISE EXCEPTION 'The signed statement was not found.' USING ERRCODE = 'P0002'; END IF;
  UPDATE public.staff_shift_marks
  SET locked_month_version = NULL
  WHERE society_id = p_society_id AND locked_month_version = p_month_version_id;
  INSERT INTO public.audit_logs (
    society_id, actor_id, actor_role, action, entity_type, entity_id, "after", request_id
  ) VALUES (
    p_society_id, auth.uid(), 'admin', 'staff.month.reopen', 'staff_month_version',
    p_month_version_id::text, jsonb_build_object('reason', btrim(p_reason)), p_request_id
  );
END;
$$;
REVOKE ALL ON FUNCTION public.staff_month_reopen(uuid, uuid, text, text)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.staff_month_reopen(uuid, uuid, text, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.staff_statement_export_rows(
  p_society_id uuid,
  p_month_version_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT private.has_role(p_society_id, ARRAY['admin']::text[])
    OR NOT EXISTS (
      SELECT 1 FROM public.staff_month_versions
      WHERE society_id = p_society_id AND id = p_month_version_id
        AND status = 'signed'
    )
  THEN RAISE EXCEPTION 'A signed staff statement is required.' USING ERRCODE = '42501'; END IF;
  RETURN COALESCE((
    SELECT jsonb_agg(jsonb_build_object(
      'version', version.version,
      'start_date', line.start_date,
      'staff_code', line.staff_code,
      'staff_name', line.staff_name,
      'team', line.team_name,
      'area', line.area_name,
      'planned_start', line.planned_start,
      'planned_end', line.planned_end,
      'status', line.status,
      'actual_start', line.actual_start,
      'actual_end', line.actual_end,
      'actual_minutes', line.actual_minutes,
      'cover_for_shift', line.cover_for_shift,
      'corrected', line.corrected
    ) ORDER BY line.start_date, line.planned_start, line.staff_code)
    FROM public.staff_statement_lines AS line
    JOIN public.staff_month_versions AS version
      ON version.society_id = line.society_id AND version.id = line.month_version_id
    WHERE line.society_id = p_society_id AND line.month_version_id = p_month_version_id
  ), '[]'::jsonb);
END;
$$;
REVOKE ALL ON FUNCTION public.staff_statement_export_rows(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.staff_statement_export_rows(uuid, uuid) TO authenticated;
