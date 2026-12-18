-- P71A per-shift actuals, reasoned corrections and private attendance disputes.
CREATE TABLE public.staff_shift_marks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  society_id uuid NOT NULL REFERENCES public.societies (id) ON DELETE RESTRICT,
  shift_id uuid NOT NULL,
  status text NOT NULL,
  actual_started_at timestamptz,
  actual_finished_at timestamptz,
  marked_by uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  corrected_by uuid REFERENCES public.profiles (id) ON DELETE RESTRICT,
  self_correction boolean NOT NULL DEFAULT false,
  dispute_state text NOT NULL DEFAULT 'none',
  locked_month_version uuid,
  version integer NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT staff_shift_marks_shift_fkey
    FOREIGN KEY (society_id, shift_id)
    REFERENCES public.staff_shifts (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT staff_shift_marks_status_check CHECK (status IN ('present', 'absent', 'leave')),
  CONSTRAINT staff_shift_marks_times_pair_check
    CHECK ((actual_started_at IS NULL) = (actual_finished_at IS NULL)),
  CONSTRAINT staff_shift_marks_times_status_check
    CHECK ((actual_started_at IS NULL AND actual_finished_at IS NULL) OR status = 'present'),
  CONSTRAINT staff_shift_marks_times_order_check
    CHECK (
      actual_started_at IS NULL
      OR actual_finished_at > actual_started_at
    ),
  CONSTRAINT staff_shift_marks_dispute_check
    CHECK (dispute_state IN ('none', 'open', 'resolved')),
  CONSTRAINT staff_shift_marks_shift_key UNIQUE (society_id, shift_id),
  CONSTRAINT staff_shift_marks_society_id_id_key UNIQUE (society_id, id)
);
CREATE INDEX staff_shift_marks_society_status_idx
  ON public.staff_shift_marks (society_id, status, dispute_state, shift_id);

CREATE TABLE public.staff_shift_changes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  society_id uuid NOT NULL REFERENCES public.societies (id) ON DELETE RESTRICT,
  shift_mark_id uuid NOT NULL,
  previous_status text,
  previous_started_at timestamptz,
  previous_finished_at timestamptz,
  next_status text NOT NULL,
  next_started_at timestamptz,
  next_finished_at timestamptz,
  action text NOT NULL,
  reason text NOT NULL,
  actor_id uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  actor_is_subject boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT staff_shift_changes_mark_fkey
    FOREIGN KEY (society_id, shift_mark_id)
    REFERENCES public.staff_shift_marks (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT staff_shift_changes_previous_status_check
    CHECK (previous_status IS NULL OR previous_status IN ('present', 'absent', 'leave')),
  CONSTRAINT staff_shift_changes_next_status_check
    CHECK (next_status IN ('present', 'absent', 'leave')),
  CONSTRAINT staff_shift_changes_action_check CHECK (action IN ('create', 'correct', 'resolve')),
  CONSTRAINT staff_shift_changes_reason_check
    CHECK (char_length(reason) BETWEEN 1 AND 500 AND reason = btrim(reason)),
  CONSTRAINT staff_shift_changes_society_id_id_key UNIQUE (society_id, id)
);
CREATE INDEX staff_shift_changes_mark_idx
  ON public.staff_shift_changes (society_id, shift_mark_id, created_at);

CREATE TABLE public.staff_attendance_queries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  society_id uuid NOT NULL REFERENCES public.societies (id) ON DELETE RESTRICT,
  shift_mark_id uuid NOT NULL,
  reason text NOT NULL,
  status text NOT NULL DEFAULT 'open',
  raised_by uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  resolved_by uuid REFERENCES public.profiles (id) ON DELETE RESTRICT,
  resolution text,
  created_at timestamptz NOT NULL DEFAULT now(),
  resolved_at timestamptz,
  CONSTRAINT staff_attendance_queries_mark_fkey
    FOREIGN KEY (society_id, shift_mark_id)
    REFERENCES public.staff_shift_marks (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT staff_attendance_queries_reason_check
    CHECK (char_length(reason) BETWEEN 1 AND 500 AND reason = btrim(reason)),
  CONSTRAINT staff_attendance_queries_status_check CHECK (status IN ('open', 'resolved')),
  CONSTRAINT staff_attendance_queries_resolution_check
    CHECK (
      (status = 'open' AND resolved_at IS NULL AND resolved_by IS NULL AND resolution IS NULL)
      OR (
        status = 'resolved' AND resolved_at IS NOT NULL AND resolved_by IS NOT NULL
        AND char_length(resolution) BETWEEN 1 AND 500
      )
    ),
  CONSTRAINT staff_attendance_queries_society_id_id_key UNIQUE (society_id, id)
);
CREATE INDEX staff_attendance_queries_society_status_idx
  ON public.staff_attendance_queries (society_id, status, created_at DESC);

ALTER TABLE public.staff_shift_marks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.staff_shift_changes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.staff_attendance_queries ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.staff_shift_marks, public.staff_shift_changes,
  public.staff_attendance_queries FROM PUBLIC, anon, authenticated, service_role;
CREATE POLICY staff_shift_marks_no_direct_access
  ON public.staff_shift_marks FOR ALL TO authenticated USING (false) WITH CHECK (false);
CREATE POLICY staff_shift_changes_no_direct_access
  ON public.staff_shift_changes FOR ALL TO authenticated USING (false) WITH CHECK (false);
CREATE POLICY staff_attendance_queries_no_direct_access
  ON public.staff_attendance_queries FOR ALL TO authenticated USING (false) WITH CHECK (false);

CREATE OR REPLACE FUNCTION private.staff_shift_changes_reject()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF COALESCE(current_setting('app.staff_retention', true), '') = 'true' THEN
    RETURN OLD;
  END IF;
  RAISE EXCEPTION 'Staff attendance history is append-only.' USING ERRCODE = '42501';
END;
$$;
REVOKE ALL ON FUNCTION private.staff_shift_changes_reject()
  FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER staff_shift_changes_reject_update
  BEFORE UPDATE OR DELETE ON public.staff_shift_changes
  FOR EACH ROW EXECUTE FUNCTION private.staff_shift_changes_reject();

CREATE OR REPLACE FUNCTION public.staff_shift_mark_cover(
  p_society_id uuid,
  p_shift_id uuid,
  p_status text,
  p_actual_started_at timestamptz,
  p_actual_finished_at timestamptz,
  p_reason text,
  p_request_id text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE shift_row public.staff_shifts; mark_id uuid; clean_reason text;
BEGIN
  PERFORM pg_catalog.set_config('app.staff_request_id', p_request_id, true);
  SELECT * INTO shift_row FROM public.staff_shifts
  WHERE society_id = p_society_id AND id = p_shift_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'The shift was not found.' USING ERRCODE = 'P0002'; END IF;
  IF NOT private.staff_delegation_scope(p_society_id, shift_row.team_id)
    OR NOT private.society_writable(p_society_id)
  THEN RAISE EXCEPTION 'Scoped attendance access is required.' USING ERRCODE = '42501'; END IF;
  clean_reason := NULLIF(btrim(COALESCE(p_reason, '')), '');
  IF p_status NOT IN ('present', 'absent', 'leave')
    OR ((p_actual_started_at IS NULL) <> (p_actual_finished_at IS NULL))
    OR (p_actual_started_at IS NOT NULL AND p_status <> 'present')
    OR (p_actual_started_at IS NOT NULL AND p_actual_finished_at <= p_actual_started_at)
    OR shift_row.original_date > private.staff_local_date(p_society_id)
  THEN RAISE EXCEPTION 'The attendance details are invalid.' USING ERRCODE = '22023'; END IF;
  IF EXISTS (
    SELECT 1 FROM public.staff_shift_marks
    WHERE society_id = p_society_id AND shift_id = p_shift_id
  ) THEN RAISE EXCEPTION 'The shift actual already exists. Refresh and use a correction.'
    USING ERRCODE = '23505', HINT = 'invalid_state'; END IF;
  IF EXISTS (
    SELECT 1 FROM public.staff_month_versions AS month_version
    WHERE month_version.society_id = p_society_id
      AND month_version.month_start = date_trunc('month', shift_row.original_date)::date
      AND month_version.status = 'signed'
  ) THEN RAISE EXCEPTION 'The attendance month is signed.' USING ERRCODE = '23505', HINT = 'invalid_state'; END IF;
  INSERT INTO public.staff_shift_marks (
    society_id, shift_id, status, actual_started_at, actual_finished_at, marked_by
  ) VALUES (
    p_society_id, p_shift_id, p_status, p_actual_started_at, p_actual_finished_at, auth.uid()
  )
  RETURNING id INTO mark_id;
  INSERT INTO public.staff_shift_changes (
    society_id, shift_mark_id, previous_status, previous_started_at,
    previous_finished_at, next_status, next_started_at, next_finished_at,
    action, reason, actor_id, actor_is_subject
  ) VALUES (
    p_society_id, mark_id, NULL, NULL, NULL, p_status,
    p_actual_started_at, p_actual_finished_at, 'create',
    COALESCE(clean_reason, 'Recorded shift actual'), auth.uid(),
    EXISTS (
      SELECT 1 FROM public.staff_account_links
      WHERE society_id = p_society_id AND staff_id = shift_row.staff_id
        AND user_id = auth.uid() AND active
    )
  );
  RETURN mark_id;
END;
$$;
REVOKE ALL ON FUNCTION public.staff_shift_mark_cover(
  uuid, uuid, text, timestamptz, timestamptz, text, text
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.staff_shift_mark_cover(
  uuid, uuid, text, timestamptz, timestamptz, text, text
) TO authenticated;

CREATE OR REPLACE FUNCTION public.staff_dispute_raise(
  p_society_id uuid,
  p_shift_mark_id uuid,
  p_reason text,
  p_request_id text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE mark_row public.staff_shift_marks; shift_row public.staff_shifts; new_id uuid;
BEGIN
  PERFORM pg_catalog.set_config('app.staff_request_id', p_request_id, true);
  SELECT * INTO mark_row
  FROM public.staff_shift_marks
  WHERE society_id = p_society_id AND id = p_shift_mark_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'The attendance record was not found.' USING ERRCODE = 'P0002'; END IF;
  SELECT * INTO shift_row FROM public.staff_shifts
  WHERE society_id = p_society_id AND id = mark_row.shift_id;
  IF NOT private.staff_delegation_scope(p_society_id, shift_row.team_id)
    OR NOT private.society_writable(p_society_id)
  THEN RAISE EXCEPTION 'Scoped attendance access is required.' USING ERRCODE = '42501'; END IF;
  UPDATE public.staff_shift_marks
  SET dispute_state = 'open', version = version + 1, updated_at = now()
  WHERE society_id = p_society_id AND id = p_shift_mark_id;
  INSERT INTO public.staff_attendance_queries (
    society_id, shift_mark_id, reason, raised_by
  ) VALUES (p_society_id, p_shift_mark_id, btrim(p_reason), auth.uid())
  RETURNING id INTO new_id;
  RETURN new_id;
END;
$$;
REVOKE ALL ON FUNCTION public.staff_dispute_raise(uuid, uuid, text, text)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.staff_dispute_raise(uuid, uuid, text, text)
  TO authenticated;

CREATE OR REPLACE FUNCTION public.staff_shift_correct(
  p_society_id uuid,
  p_shift_mark_id uuid,
  p_status text,
  p_actual_started_at timestamptz,
  p_actual_finished_at timestamptz,
  p_reason text,
  p_request_id text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE mark_row public.staff_shift_marks; shift_row public.staff_shifts; is_self boolean;
BEGIN
  PERFORM pg_catalog.set_config('app.staff_request_id', p_request_id, true);
  IF NOT private.has_role(p_society_id, ARRAY['admin']::text[])
    OR NOT private.society_writable(p_society_id)
  THEN RAISE EXCEPTION 'Staff administrator access is required.' USING ERRCODE = '42501'; END IF;
  SELECT * INTO mark_row FROM public.staff_shift_marks
  WHERE society_id = p_society_id AND id = p_shift_mark_id FOR UPDATE;
  IF NOT FOUND OR mark_row.locked_month_version IS NOT NULL
  THEN RAISE EXCEPTION 'The attendance record is locked.' USING ERRCODE = '23505', HINT = 'invalid_state'; END IF;
  SELECT * INTO shift_row FROM public.staff_shifts
  WHERE society_id = p_society_id AND id = mark_row.shift_id;
  IF p_status NOT IN ('present', 'absent', 'leave')
    OR ((p_actual_started_at IS NULL) <> (p_actual_finished_at IS NULL))
    OR (p_actual_started_at IS NOT NULL AND p_status <> 'present')
    OR (p_actual_started_at IS NOT NULL AND p_actual_finished_at <= p_actual_started_at)
    OR char_length(btrim(COALESCE(p_reason, ''))) NOT BETWEEN 1 AND 500
  THEN RAISE EXCEPTION 'The attendance correction is invalid.' USING ERRCODE = '22023'; END IF;
  is_self := EXISTS (
    SELECT 1 FROM public.staff_account_links
    WHERE society_id = p_society_id AND staff_id = shift_row.staff_id
      AND user_id = auth.uid() AND active
  );
  INSERT INTO public.staff_shift_changes (
    society_id, shift_mark_id, previous_status, previous_started_at,
    previous_finished_at, next_status, next_started_at, next_finished_at,
    action, reason, actor_id, actor_is_subject
  ) VALUES (
    p_society_id, mark_row.id, mark_row.status, mark_row.actual_started_at,
    mark_row.actual_finished_at, p_status, p_actual_started_at, p_actual_finished_at,
    'correct', btrim(p_reason), auth.uid(), is_self
  );
  UPDATE public.staff_shift_marks
  SET status = p_status, actual_started_at = p_actual_started_at,
    actual_finished_at = p_actual_finished_at, corrected_by = auth.uid(),
    self_correction = is_self, version = version + 1, updated_at = now()
  WHERE society_id = p_society_id AND id = mark_row.id;
END;
$$;
REVOKE ALL ON FUNCTION public.staff_shift_correct(
  uuid, uuid, text, timestamptz, timestamptz, text, text
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.staff_shift_correct(
  uuid, uuid, text, timestamptz, timestamptz, text, text
) TO authenticated;

CREATE OR REPLACE FUNCTION public.staff_dispute_decide(
  p_society_id uuid,
  p_query_id uuid,
  p_resolution text,
  p_request_id text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE query_row public.staff_attendance_queries;
BEGIN
  PERFORM pg_catalog.set_config('app.staff_request_id', p_request_id, true);
  IF NOT private.has_role(p_society_id, ARRAY['admin']::text[])
    OR NOT private.society_writable(p_society_id)
  THEN RAISE EXCEPTION 'Staff administrator access is required.' USING ERRCODE = '42501'; END IF;
  SELECT * INTO query_row FROM public.staff_attendance_queries
  WHERE society_id = p_society_id AND id = p_query_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'The attendance query was not found.' USING ERRCODE = 'P0002'; END IF;
  UPDATE public.staff_attendance_queries
  SET status = 'resolved', resolution = btrim(p_resolution),
    resolved_by = auth.uid(), resolved_at = now()
  WHERE society_id = p_society_id AND id = query_row.id;
  UPDATE public.staff_shift_marks
  SET dispute_state = 'resolved', version = version + 1, updated_at = now()
  WHERE society_id = p_society_id AND id = query_row.shift_mark_id;
END;
$$;
REVOKE ALL ON FUNCTION public.staff_dispute_decide(uuid, uuid, text, text)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.staff_dispute_decide(uuid, uuid, text, text)
  TO authenticated;

CREATE OR REPLACE FUNCTION public.staff_shift_register(
  p_society_id uuid,
  p_week_start date
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  PERFORM private.staff_cover_authorize(p_society_id, NULL, false);
  RETURN COALESCE((
    SELECT jsonb_agg(jsonb_build_object(
      'shift_id', shift.id,
      'staff_id', shift.staff_id,
      'staff_name', staff.full_name,
      'team_id', shift.team_id,
      'team_name', team.name,
      'area', area.label,
      'starts_at', shift.starts_at,
      'ends_at', shift.ends_at,
      'original_date', shift.original_date,
      'mark_id', mark.id,
      'status', mark.status,
      'actual_started_at', mark.actual_started_at,
      'actual_finished_at', mark.actual_finished_at,
      'dispute_state', COALESCE(mark.dispute_state, 'none'),
      'self_correction', COALESCE(mark.self_correction, false)
    ) ORDER BY shift.starts_at, staff.full_name)
    FROM public.staff_shifts AS shift
    JOIN public.staff_members AS staff
      ON staff.society_id = shift.society_id AND staff.id = shift.staff_id
    JOIN public.staff_teams AS team
      ON team.society_id = shift.society_id AND team.id = shift.team_id
    LEFT JOIN public.core_work_areas AS area
      ON area.society_id = shift.society_id AND area.id = shift.area_id
    LEFT JOIN public.staff_shift_marks AS mark
      ON mark.society_id = shift.society_id AND mark.shift_id = shift.id
    WHERE shift.society_id = p_society_id
      AND shift.state <> 'cancelled'
      AND shift.original_date BETWEEN date_trunc('week', p_week_start)::date
        AND date_trunc('week', p_week_start)::date + 6
      AND (
        private.has_role(p_society_id, ARRAY['admin']::text[])
        OR private.staff_delegation_scope(p_society_id, shift.team_id)
      )
  ), '[]'::jsonb);
END;
$$;
REVOKE ALL ON FUNCTION public.staff_shift_register(uuid, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.staff_shift_register(uuid, date) TO authenticated;
