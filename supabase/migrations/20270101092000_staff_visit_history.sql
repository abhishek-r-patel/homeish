-- P71A destination checks, frozen visit audiences, flat service marks and gate queries.
CREATE TABLE public.staff_visit_audiences (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  society_id uuid NOT NULL REFERENCES public.societies (id) ON DELETE RESTRICT,
  attendance_id uuid NOT NULL,
  period_id uuid NOT NULL,
  membership_id uuid NOT NULL,
  user_id uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  entered_at timestamptz NOT NULL,
  checkout_eligible boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT staff_visit_audiences_attendance_fkey
    FOREIGN KEY (society_id, attendance_id)
    REFERENCES public.staff_attendance (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT staff_visit_audiences_period_fkey
    FOREIGN KEY (society_id, period_id)
    REFERENCES public.staff_unit_periods (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT staff_visit_audiences_membership_fkey
    FOREIGN KEY (society_id, membership_id)
    REFERENCES public.memberships (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT staff_visit_audiences_unique
    UNIQUE (society_id, attendance_id, membership_id)
);
CREATE INDEX staff_visit_audiences_society_user_idx
  ON public.staff_visit_audiences (society_id, user_id, entered_at DESC, attendance_id);

CREATE TABLE public.staff_service_days (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  society_id uuid NOT NULL REFERENCES public.societies (id) ON DELETE RESTRICT,
  period_id uuid NOT NULL,
  service_date date NOT NULL,
  status text NOT NULL,
  source text NOT NULL,
  marked_by uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  version integer NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT staff_service_days_period_fkey
    FOREIGN KEY (society_id, period_id)
    REFERENCES public.staff_unit_periods (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT staff_service_days_status_check CHECK (status IN ('visited', 'did_not_visit')),
  CONSTRAINT staff_service_days_source_check CHECK (source IN ('manual', 'gate_day')),
  CONSTRAINT staff_service_days_period_date_key UNIQUE (society_id, period_id, service_date)
);
CREATE INDEX staff_service_days_society_date_idx
  ON public.staff_service_days (society_id, service_date DESC, period_id);

CREATE TABLE public.staff_gate_queries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  society_id uuid NOT NULL REFERENCES public.societies (id) ON DELETE RESTRICT,
  attendance_id uuid NOT NULL,
  period_id uuid NOT NULL,
  reason text NOT NULL,
  status text NOT NULL DEFAULT 'open',
  resolution_note text,
  reported_by uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  resolved_by uuid REFERENCES public.profiles (id) ON DELETE RESTRICT,
  reported_at timestamptz NOT NULL DEFAULT now(),
  resolved_at timestamptz,
  CONSTRAINT staff_gate_queries_attendance_fkey
    FOREIGN KEY (society_id, attendance_id)
    REFERENCES public.staff_attendance (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT staff_gate_queries_period_fkey
    FOREIGN KEY (society_id, period_id)
    REFERENCES public.staff_unit_periods (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT staff_gate_queries_reason_check
    CHECK (char_length(reason) BETWEEN 1 AND 500 AND reason = btrim(reason)),
  CONSTRAINT staff_gate_queries_status_check CHECK (status IN ('open', 'resolved')),
  CONSTRAINT staff_gate_queries_resolution_check
    CHECK (
      (status = 'open' AND resolved_at IS NULL AND resolved_by IS NULL AND resolution_note IS NULL)
      OR (
        status = 'resolved' AND resolved_at IS NOT NULL AND resolved_by IS NOT NULL
        AND char_length(resolution_note) BETWEEN 1 AND 500
      )
    ),
  CONSTRAINT staff_gate_queries_society_id_id_key UNIQUE (society_id, id),
  CONSTRAINT staff_gate_queries_open_key UNIQUE (society_id, attendance_id)
);
CREATE INDEX staff_gate_queries_society_status_idx
  ON public.staff_gate_queries (society_id, status, reported_at DESC);

ALTER TABLE public.staff_visit_audiences ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.staff_service_days ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.staff_gate_queries ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.staff_visit_audiences, public.staff_service_days,
  public.staff_gate_queries FROM PUBLIC, anon, authenticated, service_role;
CREATE POLICY staff_visit_audiences_no_direct_access
  ON public.staff_visit_audiences FOR ALL TO authenticated USING (false) WITH CHECK (false);
CREATE POLICY staff_service_days_no_direct_access
  ON public.staff_service_days FOR ALL TO authenticated USING (false) WITH CHECK (false);
CREATE POLICY staff_gate_queries_no_direct_access
  ON public.staff_gate_queries FOR ALL TO authenticated USING (false) WITH CHECK (false);

CREATE OR REPLACE FUNCTION private.staff_period_eligible(
  p_period_id uuid,
  p_at timestamptz DEFAULT clock_timestamp()
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.staff_unit_periods AS period
    JOIN public.staff_unit_links AS link
      ON link.society_id = period.society_id
     AND link.id = period.link_id
    JOIN public.staff_members AS staff
      ON staff.society_id = period.society_id
     AND staff.id = period.staff_id
    JOIN public.units AS unit
      ON unit.society_id = period.society_id
     AND unit.id = period.unit_id
    WHERE period.id = p_period_id
      AND period.status <> 'ended'
      AND (p_at AT TIME ZONE (SELECT timezone FROM public.societies WHERE id = period.society_id))::date
        BETWEEN period.start_date AND COALESCE(period.end_date, 'infinity'::date)
      AND link.status = 'active'
      AND staff.status = 'active'
      AND unit.active
      AND NOT EXISTS (
        SELECT 1 FROM public.staff_period_pauses AS pause
        WHERE pause.society_id = period.society_id
          AND pause.period_id = period.id
          AND pause.ended_at IS NULL
          AND (p_at AT TIME ZONE (SELECT timezone FROM public.societies WHERE id = period.society_id))::date
            BETWEEN pause.starts_on AND COALESCE(pause.ends_on, 'infinity'::date)
      )
  )
$$;
REVOKE ALL ON FUNCTION private.staff_period_eligible(uuid, timestamptz)
  FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.staff_gate_list_cover(
  p_society_id uuid,
  p_unit_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE local_date date; strict_clearance boolean; local_time time;
BEGIN
  IF auth.uid() IS NULL
    OR NOT private.has_role(p_society_id, ARRAY['guard']::text[])
    OR NOT private.module_enabled(p_society_id, 'staff')
  THEN RAISE EXCEPTION 'Gate staff access is not available.' USING ERRCODE = '42501'; END IF;
  local_date := private.staff_local_date(p_society_id);
  SELECT (settings->>'strict_overdue_clearance')::boolean INTO strict_clearance
  FROM public.module_configs
  WHERE society_id = p_society_id AND module_key = 'staff';
  SELECT (now() AT TIME ZONE timezone)::time INTO local_time
  FROM public.societies WHERE id = p_society_id;
  RETURN COALESCE((
    SELECT jsonb_agg(jsonb_build_object(
      'id', staff.id,
      'staff_code', staff.staff_code,
      'full_name', staff.full_name,
      'photo_path', staff.photo_path,
      'job_role', staff.job_role,
      'status', staff.status,
      'blocked_today', EXISTS (
        SELECT 1 FROM public.staff_day_blocks AS blocked
        WHERE blocked.society_id = staff.society_id
          AND blocked.staff_id = staff.id AND blocked.unit_id = p_unit_id
          AND blocked.block_date = local_date
      ),
      'open_attendance_id', open_visit.id,
      'inside', open_visit.id IS NOT NULL,
      'entry_allowed', open_visit.id IS NOT NULL OR (
        private.staff_period_eligible(period.id)
        AND staff.status = 'active'
        AND NOT EXISTS (
          SELECT 1 FROM public.staff_day_blocks AS blocked
          WHERE blocked.society_id = staff.society_id
            AND blocked.staff_id = staff.id AND blocked.unit_id = p_unit_id
            AND blocked.block_date = local_date
        )
        AND NOT (
          COALESCE(strict_clearance, false)
          AND EXISTS (
            SELECT 1 FROM public.staff_verification_reviews AS review
            WHERE review.society_id = staff.society_id
              AND review.staff_id = staff.id
              AND review.next_review_on < local_date
              AND NOT EXISTS (
                SELECT 1 FROM public.staff_verification_reviews AS newer
                WHERE newer.society_id = review.society_id
                  AND newer.staff_id = review.staff_id
                  AND (newer.reviewed_on, newer.created_at) > (review.reviewed_on, review.created_at)
              )
          )
        )
      ),
      'outside_usual_hours', NOT open_visit.id IS NOT NULL AND (
        period.starts_at IS NOT NULL
        AND (
          period.starts_at <= period.ends_at
          AND local_time NOT BETWEEN period.starts_at AND period.ends_at
          OR period.starts_at > period.ends_at
          AND local_time NOT BETWEEN period.ends_at AND period.starts_at
        )
        OR cardinality(period.weekdays) > 0
          AND extract(isodow FROM local_date)::smallint <> ALL(period.weekdays)
      ),
      'clearance_required', COALESCE(strict_clearance, false) AND EXISTS (
        SELECT 1
        FROM public.staff_verification_reviews AS review
        WHERE review.society_id = staff.society_id
          AND review.staff_id = staff.id
          AND review.next_review_on < local_date
          AND NOT EXISTS (
            SELECT 1 FROM public.staff_verification_reviews AS newer
            WHERE newer.society_id = review.society_id
              AND newer.staff_id = review.staff_id
              AND (newer.reviewed_on, newer.created_at) > (review.reviewed_on, review.created_at)
          )
      )
    ) ORDER BY lower(staff.full_name))
    FROM public.staff_unit_periods AS period
    JOIN public.staff_members AS staff
      ON staff.society_id = period.society_id AND staff.id = period.staff_id
    LEFT JOIN LATERAL (
      SELECT attendance.id
      FROM public.staff_attendance AS attendance
      WHERE attendance.society_id = staff.society_id
        AND attendance.staff_id = staff.id AND attendance.checked_out_at IS NULL
      LIMIT 1
    ) AS open_visit ON true
    WHERE period.society_id = p_society_id
      AND period.unit_id = p_unit_id
      AND (
        private.staff_period_eligible(period.id)
        OR open_visit.id IS NOT NULL
      )
  ), '[]'::jsonb);
END;
$$;
REVOKE ALL ON FUNCTION public.staff_gate_list_cover(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.staff_gate_list_cover(uuid, uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.staff_check_in_cover(
  p_society_id uuid,
  p_unit_id uuid,
  p_staff_code text,
  p_guard_id uuid,
  p_request_id text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  staff_row public.staff_members;
  period_row public.staff_unit_periods;
  attendance_id uuid;
  local_date date;
  strict_clearance boolean;
BEGIN
  PERFORM pg_catalog.set_config('app.staff_request_id', p_request_id, true);
  IF auth.uid() IS NULL
    OR NOT private.has_role(p_society_id, ARRAY['guard']::text[])
    OR NOT private.module_enabled(p_society_id, 'staff')
    OR NOT private.society_writable(p_society_id)
    OR NOT EXISTS (
      SELECT 1 FROM public.guard_roster AS guard
      JOIN public.societies AS society ON society.id = guard.society_id
      WHERE guard.society_id = p_society_id AND guard.id = p_guard_id AND guard.active
        AND (
          (society.gate_login_mode = 'individual' AND EXISTS (
            SELECT 1 FROM public.memberships AS membership
            WHERE membership.society_id = p_society_id
              AND membership.id = guard.membership_id
              AND membership.user_id = auth.uid()
              AND membership.status = 'active'
          ))
          OR society.gate_login_mode = 'shared'
        )
    )
  THEN RAISE EXCEPTION 'Gate staff access is not available.' USING ERRCODE = '42501'; END IF;
  SELECT staff.* INTO staff_row
  FROM public.staff_members AS staff
  WHERE staff.society_id = p_society_id
    AND upper(staff.staff_code) = upper(p_staff_code)
    AND staff.staff_type = 'domestic'
  FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'The staff member was not found.' USING ERRCODE = 'P0002'; END IF;
  SELECT period.* INTO period_row
  FROM public.staff_unit_periods AS period
  WHERE period.society_id = p_society_id
    AND period.staff_id = staff_row.id
    AND period.unit_id = p_unit_id
    AND private.staff_period_eligible(period.id)
  ORDER BY period.start_date DESC
  LIMIT 1;
  IF NOT FOUND THEN RAISE EXCEPTION 'No active helper arrangement covers this flat.' USING ERRCODE = 'P0002'; END IF;
  local_date := private.staff_local_date(p_society_id);
  IF EXISTS (
    SELECT 1 FROM public.staff_day_blocks AS blocked
    WHERE blocked.society_id = p_society_id
      AND blocked.staff_id = staff_row.id AND blocked.unit_id = p_unit_id
      AND blocked.block_date = local_date
  ) THEN RAISE EXCEPTION 'This helper is blocked for this flat today.' USING ERRCODE = '23505', HINT = 'invalid_state'; END IF;
  SELECT COALESCE((settings->>'strict_overdue_clearance')::boolean, false)
  INTO strict_clearance
  FROM public.module_configs
  WHERE society_id = p_society_id AND module_key = 'staff';
  IF strict_clearance AND EXISTS (
    SELECT 1 FROM public.staff_verification_reviews AS review
    WHERE review.society_id = p_society_id AND review.staff_id = staff_row.id
      AND review.next_review_on < local_date
      AND NOT EXISTS (
        SELECT 1 FROM public.staff_verification_reviews AS newer
        WHERE newer.society_id = review.society_id
          AND newer.staff_id = review.staff_id
          AND (newer.reviewed_on, newer.created_at) > (review.reviewed_on, review.created_at)
      )
  ) THEN RAISE EXCEPTION 'Administrator clearance is required.' USING ERRCODE = '23505', HINT = 'invalid_state'; END IF;
  INSERT INTO public.staff_attendance (
    society_id, staff_id, unit_id, checked_in_by, check_in_guard_id
  ) VALUES (p_society_id, staff_row.id, p_unit_id, auth.uid(), p_guard_id)
  RETURNING id INTO attendance_id;
  INSERT INTO public.staff_visit_audiences (
    society_id, attendance_id, period_id, membership_id, user_id, entered_at
  )
  SELECT period.society_id, attendance_id, period.id,
    original.membership_id, original.user_id, clock_timestamp()
  FROM public.staff_unit_periods AS period
  JOIN public.staff_period_occupants AS original
    ON original.society_id = period.society_id AND original.period_id = period.id
  JOIN public.memberships AS membership
    ON membership.society_id = original.society_id AND membership.id = original.membership_id
  JOIN public.unit_occupants AS occupant
    ON occupant.society_id = membership.society_id
   AND occupant.unit_id = period.unit_id
   AND occupant.membership_id = membership.id
   AND occupant.status = 'active'
  WHERE period.id = period_row.id
    AND original.revoked_at IS NULL
    AND membership.status = 'active';
  INSERT INTO public.audit_logs (
    society_id, actor_id, actor_role, action, entity_type, entity_id, "after", request_id
  ) VALUES (
    p_society_id, auth.uid(), 'guard', 'staff.entry',
    'staff_attendance', attendance_id::text,
    jsonb_build_object('staff_id', staff_row.id, 'unit_id', p_unit_id, 'guard_id', p_guard_id),
    p_request_id
  );
  RETURN attendance_id;
END;
$$;
REVOKE ALL ON FUNCTION public.staff_check_in_cover(uuid, uuid, text, uuid, text)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.staff_check_in_cover(uuid, uuid, text, uuid, text)
  TO authenticated;

CREATE OR REPLACE FUNCTION public.staff_visit_month(
  p_society_id uuid,
  p_period_id uuid,
  p_month date
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE month_end date := (date_trunc('month', p_month)::date + interval '1 month')::date;
BEGIN
  IF auth.uid() IS NULL OR NOT private.module_enabled(p_society_id, 'staff')
    OR NOT private.staff_period_visible(p_society_id, p_period_id, auth.uid())
  THEN RAISE EXCEPTION 'The helper history is not available.' USING ERRCODE = '42501'; END IF;
  RETURN jsonb_build_object(
    'month', date_trunc('month', p_month)::date,
    'visits', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'id', attendance.id,
        'entry_at', attendance.checked_in_at,
        'exit_at', attendance.checked_out_at,
        'guard_in', guard_in.name,
        'guard_out', guard_out.name
      ) ORDER BY attendance.checked_in_at)
      FROM public.staff_visit_audiences AS audience
      JOIN public.staff_attendance AS attendance
        ON attendance.society_id = audience.society_id AND attendance.id = audience.attendance_id
      LEFT JOIN public.guard_roster AS guard_in
        ON guard_in.society_id = attendance.society_id AND guard_in.id = attendance.check_in_guard_id
      LEFT JOIN public.guard_roster AS guard_out
        ON guard_out.society_id = attendance.society_id AND guard_out.id = attendance.check_out_guard_id
      WHERE audience.society_id = p_society_id
        AND audience.period_id = p_period_id
        AND audience.user_id = auth.uid()
        AND attendance.checked_in_at >= date_trunc('month', p_month)::timestamp AT TIME ZONE (
          SELECT timezone FROM public.societies WHERE id = p_society_id
        )
        AND attendance.checked_in_at < month_end::timestamp AT TIME ZONE (
          SELECT timezone FROM public.societies WHERE id = p_society_id
        )
    ), '[]'::jsonb),
    'service_days', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'date', day.service_date, 'status', day.status, 'source', day.source,
        'version', day.version
      ) ORDER BY day.service_date)
      FROM public.staff_service_days AS day
      WHERE day.society_id = p_society_id AND day.period_id = p_period_id
        AND day.service_date >= date_trunc('month', p_month)::date
        AND day.service_date < month_end
    ), '[]'::jsonb)
  );
END;
$$;
REVOKE ALL ON FUNCTION public.staff_visit_month(uuid, uuid, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.staff_visit_month(uuid, uuid, date) TO authenticated;

CREATE OR REPLACE FUNCTION public.staff_gate_days_preview(
  p_society_id uuid,
  p_period_id uuid,
  p_month date
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE month_start date := date_trunc('month', p_month)::date;
BEGIN
  IF NOT private.staff_period_visible(p_society_id, p_period_id, auth.uid())
  THEN RAISE EXCEPTION 'The helper history is not available.' USING ERRCODE = '42501'; END IF;
  RETURN jsonb_build_object(
    'month', month_start,
    'version', to_char(now(), 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
    'days', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'date', visit.day,
        'entry_count', visit.entry_count,
        'already_recorded', day.service_date IS NOT NULL,
        'recorded_status', day.status
      ) ORDER BY visit.day)
      FROM (
        SELECT
          (attendance.checked_in_at AT TIME ZONE (
            SELECT timezone FROM public.societies WHERE id = p_society_id
          ))::date AS day,
          count(*)::integer AS entry_count
        FROM public.staff_visit_audiences AS audience
        JOIN public.staff_attendance AS attendance
          ON attendance.society_id = audience.society_id
         AND attendance.id = audience.attendance_id
        WHERE audience.society_id = p_society_id
          AND audience.period_id = p_period_id
          AND audience.user_id = auth.uid()
          AND attendance.checked_in_at >= month_start::timestamp AT TIME ZONE (
            SELECT timezone FROM public.societies WHERE id = p_society_id
          )
          AND attendance.checked_in_at < (month_start + interval '1 month')::timestamp AT TIME ZONE (
            SELECT timezone FROM public.societies WHERE id = p_society_id
          )
        GROUP BY 1
      ) AS visit
      LEFT JOIN public.staff_service_days AS day
        ON day.society_id = p_society_id
       AND day.period_id = p_period_id
       AND day.service_date = visit.day
    ), '[]'::jsonb)
  );
END;
$$;
REVOKE ALL ON FUNCTION public.staff_gate_days_preview(uuid, uuid, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.staff_gate_days_preview(uuid, uuid, date) TO authenticated;

CREATE OR REPLACE FUNCTION public.staff_gate_days_mark(
  p_society_id uuid,
  p_period_id uuid,
  p_month date,
  p_dates date[],
  p_preview_version text,
  p_request_id text
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE inserted integer := 0; selected date; month_start date := date_trunc('month', p_month)::date;
BEGIN
  IF NOT private.staff_period_visible(p_society_id, p_period_id, auth.uid())
    OR NOT private.society_writable(p_society_id)
  THEN RAISE EXCEPTION 'The helper history is not available.' USING ERRCODE = '42501'; END IF;
  IF cardinality(COALESCE(p_dates, ARRAY[]::date[])) = 0
    OR char_length(COALESCE(p_preview_version, '')) NOT BETWEEN 1 AND 40
  THEN RAISE EXCEPTION 'Select at least one gate day.' USING ERRCODE = '22023'; END IF;
  FOREACH selected IN ARRAY p_dates LOOP
    IF selected < month_start OR selected >= month_start + interval '1 month'
      OR NOT EXISTS (
        SELECT 1
        FROM public.staff_visit_audiences AS audience
        JOIN public.staff_attendance AS attendance
          ON attendance.society_id = audience.society_id
         AND attendance.id = audience.attendance_id
        WHERE audience.society_id = p_society_id
          AND audience.period_id = p_period_id
          AND audience.user_id = auth.uid()
          AND (attendance.checked_in_at AT TIME ZONE (
            SELECT timezone FROM public.societies WHERE id = p_society_id
          ))::date = selected
      )
      OR EXISTS (
        SELECT 1 FROM public.staff_service_days
        WHERE society_id = p_society_id AND period_id = p_period_id
          AND service_date = selected
      )
    THEN RAISE EXCEPTION 'The gate-day preview changed. Reload it.' USING ERRCODE = '23505', HINT = 'stale'; END IF;
  END LOOP;
  INSERT INTO public.staff_service_days (
    society_id, period_id, service_date, status, source, marked_by
  )
  SELECT p_society_id, p_period_id, selected_day.value, 'visited', 'gate_day', auth.uid()
  FROM unnest(p_dates) AS selected_day(value);
  GET DIAGNOSTICS inserted = ROW_COUNT;
  RETURN inserted;
END;
$$;
REVOKE ALL ON FUNCTION public.staff_gate_days_mark(uuid, uuid, date, date[], text, text)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.staff_gate_days_mark(uuid, uuid, date, date[], text, text)
  TO authenticated;

CREATE OR REPLACE FUNCTION public.staff_service_day_set(
  p_society_id uuid,
  p_period_id uuid,
  p_service_date date,
  p_status text,
  p_expected_version integer,
  p_request_id text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE existing public.staff_service_days; new_id uuid;
BEGIN
  IF NOT private.staff_period_visible(p_society_id, p_period_id, auth.uid())
    OR NOT private.society_writable(p_society_id)
  THEN RAISE EXCEPTION 'The helper history is not available.' USING ERRCODE = '42501'; END IF;
  IF p_status NOT IN ('visited', 'did_not_visit')
  THEN RAISE EXCEPTION 'Choose Visited or Did Not Visit.' USING ERRCODE = '22023'; END IF;
  SELECT * INTO existing
  FROM public.staff_service_days
  WHERE society_id = p_society_id AND period_id = p_period_id AND service_date = p_service_date
  FOR UPDATE;
  IF FOUND THEN
    IF existing.version <> p_expected_version
    THEN RAISE EXCEPTION 'The service mark changed.' USING ERRCODE = '23505', HINT = 'stale'; END IF;
    UPDATE public.staff_service_days
    SET status = p_status, source = 'manual', version = version + 1,
        marked_by = auth.uid(), updated_at = now()
    WHERE id = existing.id
    RETURNING id INTO new_id;
  ELSE
    INSERT INTO public.staff_service_days (
      society_id, period_id, service_date, status, source, marked_by
    ) VALUES (
      p_society_id, p_period_id, p_service_date, p_status, 'manual', auth.uid()
    ) RETURNING id INTO new_id;
  END IF;
  RETURN new_id;
END;
$$;
REVOKE ALL ON FUNCTION public.staff_service_day_set(uuid, uuid, date, text, integer, text)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.staff_service_day_set(uuid, uuid, date, text, integer, text)
  TO authenticated;

CREATE OR REPLACE FUNCTION public.staff_gate_error_flag(
  p_society_id uuid,
  p_period_id uuid,
  p_attendance_id uuid,
  p_reason text,
  p_request_id text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE new_id uuid;
BEGIN
  IF NOT private.staff_period_visible(p_society_id, p_period_id, auth.uid())
    OR NOT EXISTS (
      SELECT 1 FROM public.staff_visit_audiences
      WHERE society_id = p_society_id AND period_id = p_period_id
        AND attendance_id = p_attendance_id AND user_id = auth.uid()
    )
    OR NOT private.society_writable(p_society_id)
  THEN RAISE EXCEPTION 'The gate entry is not available.' USING ERRCODE = '42501'; END IF;
  INSERT INTO public.staff_gate_queries (
    society_id, attendance_id, period_id, reason, reported_by
  ) VALUES (
    p_society_id, p_attendance_id, p_period_id, btrim(p_reason), auth.uid()
  ) RETURNING id INTO new_id;
  RETURN new_id;
END;
$$;
REVOKE ALL ON FUNCTION public.staff_gate_error_flag(uuid, uuid, uuid, text, text)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.staff_gate_error_flag(uuid, uuid, uuid, text, text)
  TO authenticated;

CREATE OR REPLACE FUNCTION public.staff_gate_error_resolve(
  p_society_id uuid,
  p_query_id uuid,
  p_resolution_note text,
  p_request_id text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT private.has_role(p_society_id, ARRAY['admin']::text[])
    OR NOT private.module_enabled(p_society_id, 'staff')
    OR NOT private.society_writable(p_society_id)
  THEN RAISE EXCEPTION 'Staff administrator access is required.' USING ERRCODE = '42501'; END IF;
  IF char_length(btrim(COALESCE(p_resolution_note, ''))) NOT BETWEEN 1 AND 500
  THEN RAISE EXCEPTION 'Enter a resolution note.' USING ERRCODE = '22023'; END IF;
  UPDATE public.staff_gate_queries
  SET status = 'resolved', resolution_note = btrim(p_resolution_note),
      resolved_by = auth.uid(), resolved_at = now()
  WHERE society_id = p_society_id AND id = p_query_id AND status = 'open';
  IF NOT FOUND THEN RAISE EXCEPTION 'The gate query was not found.' USING ERRCODE = 'P0002'; END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.staff_gate_error_resolve(uuid, uuid, text, text)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.staff_gate_error_resolve(uuid, uuid, text, text)
  TO authenticated;

CREATE OR REPLACE FUNCTION public.staff_visits_export_rows(
  p_society_id uuid,
  p_period_id uuid,
  p_month date
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE month_start date := date_trunc('month', p_month)::date;
BEGIN
  IF NOT private.staff_period_visible(p_society_id, p_period_id, auth.uid())
  THEN RAISE EXCEPTION 'The helper history is not available.' USING ERRCODE = '42501'; END IF;
  RETURN COALESCE((
    SELECT jsonb_agg(jsonb_build_object(
      'date', day.value,
      'entry_count', COALESCE(visit.entry_count, 0),
      'first_entry', visit.first_entry,
      'last_exit', visit.last_exit,
      'open_visit', COALESCE(visit.open_visit, false),
      'service_status', COALESCE(service.status, 'not_recorded')
    ) ORDER BY day.value)
    FROM generate_series(month_start, (month_start + interval '1 month - 1 day')::date, interval '1 day') AS day(value)
    LEFT JOIN LATERAL (
      SELECT count(*)::integer AS entry_count,
        min(attendance.checked_in_at) AS first_entry,
        max(attendance.checked_out_at) AS last_exit,
        bool_or(attendance.checked_out_at IS NULL) AS open_visit
      FROM public.staff_visit_audiences AS audience
      JOIN public.staff_attendance AS attendance
        ON attendance.society_id = audience.society_id
       AND attendance.id = audience.attendance_id
      WHERE audience.society_id = p_society_id
        AND audience.period_id = p_period_id
        AND audience.user_id = auth.uid()
        AND (attendance.checked_in_at AT TIME ZONE (
          SELECT timezone FROM public.societies WHERE id = p_society_id
        ))::date = day.value
    ) AS visit ON true
    LEFT JOIN public.staff_service_days AS service
      ON service.society_id = p_society_id
     AND service.period_id = p_period_id
     AND service.service_date = day.value
    WHERE visit.entry_count IS NOT NULL OR service.id IS NOT NULL
  ), '[]'::jsonb);
END;
$$;
REVOKE ALL ON FUNCTION public.staff_visits_export_rows(uuid, uuid, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.staff_visits_export_rows(uuid, uuid, date) TO authenticated;

CREATE OR REPLACE FUNCTION public.staff_check_out_cover(
  p_society_id uuid,
  p_attendance_id uuid,
  p_guard_id uuid,
  p_request_id text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  PERFORM pg_catalog.set_config('app.staff_request_id', p_request_id, true);
  PERFORM public.staff_check_out(
    p_society_id, p_attendance_id, p_guard_id, p_request_id
  );
END;
$$;
REVOKE ALL ON FUNCTION public.staff_check_out_cover(uuid, uuid, uuid, text)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.staff_check_out_cover(uuid, uuid, uuid, text)
  TO authenticated;
