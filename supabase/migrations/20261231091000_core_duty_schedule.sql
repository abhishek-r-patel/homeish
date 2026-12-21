-- P69.2-3 duty series, calendar exceptions and rolling occurrence materialisation.
CREATE TABLE public.duty_exceptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  society_id uuid NOT NULL
    REFERENCES public.societies (id) ON DELETE RESTRICT,
  kind text NOT NULL,
  series_id uuid,
  worker_membership_id uuid,
  worker_roster_id uuid,
  start_date date NOT NULL,
  end_date date NOT NULL,
  label text,
  client_request_id uuid NOT NULL,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid NOT NULL
    REFERENCES public.profiles (id) ON DELETE RESTRICT,
  ended_at timestamptz,
  ended_by uuid REFERENCES public.profiles (id) ON DELETE RESTRICT,
  CONSTRAINT duty_exceptions_society_id_id_key UNIQUE (society_id, id),
  CONSTRAINT duty_exceptions_series_same_society_fkey
    FOREIGN KEY (society_id, series_id)
    REFERENCES public.duty_series (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT duty_exceptions_worker_membership_same_society_fkey
    FOREIGN KEY (society_id, worker_membership_id)
    REFERENCES public.memberships (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT duty_exceptions_worker_roster_same_society_fkey
    FOREIGN KEY (society_id, worker_roster_id)
    REFERENCES public.guard_roster (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT duty_exceptions_kind_check
    CHECK (
      kind IN ('holiday', 'worker_absence', 'series_pause', 'society_pause')
    ),
  CONSTRAINT duty_exceptions_dates_check CHECK (end_date >= start_date),
  CONSTRAINT duty_exceptions_label_check
    CHECK (
      label IS NULL
      OR (label = btrim(label) AND char_length(label) BETWEEN 1 AND 120)
    ),
  CONSTRAINT duty_exceptions_scope_check
    CHECK (
      (
        kind = 'holiday'
        AND series_id IS NULL
        AND worker_membership_id IS NULL
        AND worker_roster_id IS NULL
      )
      OR (
        kind = 'worker_absence'
        AND series_id IS NULL
        AND (worker_membership_id IS NULL) <> (worker_roster_id IS NULL)
      )
      OR (
        kind = 'series_pause'
        AND series_id IS NOT NULL
        AND worker_membership_id IS NULL
        AND worker_roster_id IS NULL
      )
      OR (
        kind = 'society_pause'
        AND series_id IS NULL
        AND worker_membership_id IS NULL
        AND worker_roster_id IS NULL
      )
    ),
  CONSTRAINT duty_exceptions_ended_check
    CHECK ((active AND ended_at IS NULL AND ended_by IS NULL) OR (NOT active AND ended_at IS NOT NULL)),
  CONSTRAINT duty_exceptions_request_key
    UNIQUE (society_id, created_by, client_request_id)
);

CREATE INDEX duty_exceptions_society_dates_idx
  ON public.duty_exceptions (society_id, kind, start_date, end_date)
  WHERE active;
CREATE INDEX duty_exceptions_series_dates_idx
  ON public.duty_exceptions (society_id, series_id, start_date, end_date)
  WHERE active AND series_id IS NOT NULL;
CREATE INDEX duty_exceptions_worker_membership_dates_idx
  ON public.duty_exceptions (
    society_id, worker_membership_id, start_date, end_date
  )
  WHERE active AND worker_membership_id IS NOT NULL;
CREATE INDEX duty_exceptions_worker_roster_dates_idx
  ON public.duty_exceptions (
    society_id, worker_roster_id, start_date, end_date
  )
  WHERE active AND worker_roster_id IS NOT NULL;

CREATE OR REPLACE FUNCTION private.duty_is_paused(
  p_society_id uuid,
  p_series_id uuid,
  p_nominal_date date
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.duty_exceptions AS exception
    WHERE exception.society_id = p_society_id
      AND exception.active
      AND (
        exception.kind = 'society_pause'
        OR (
          exception.kind = 'series_pause'
          AND exception.series_id = p_series_id
        )
      )
      AND p_nominal_date
        BETWEEN exception.start_date AND exception.end_date
  )
$$;

REVOKE ALL ON FUNCTION private.duty_is_paused(uuid, uuid, date)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.duty_is_paused(uuid, uuid, date)
  TO service_role;

ALTER TABLE public.duty_exceptions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.duty_exceptions
  FROM PUBLIC, anon, authenticated, service_role;

CREATE TABLE public.duty_generation_cursors (
  society_id uuid PRIMARY KEY
    REFERENCES public.societies (id) ON DELETE RESTRICT,
  settings_version integer NOT NULL,
  completed_through date NOT NULL,
  pending_batches integer NOT NULL DEFAULT 0,
  continuation_series_id uuid,
  continuation_nominal_date date,
  continuation_shift_key text,
  last_run_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT duty_generation_cursors_settings_version_check
    CHECK (settings_version > 0),
  CONSTRAINT duty_generation_cursors_pending_check
    CHECK (pending_batches >= 0),
  CONSTRAINT duty_generation_cursors_continuation_check
    CHECK (
      continuation_series_id IS NULL
      OR (
        continuation_nominal_date IS NOT NULL
        AND continuation_shift_key IS NOT NULL
      )
    )
);

ALTER TABLE public.duty_generation_cursors ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.duty_generation_cursors
  FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION private.duty_working_day(
  p_society_id uuid,
  p_day date
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT COALESCE(
    extract(isodow FROM p_day)::smallint =
      ANY(
        COALESCE(
          (
            SELECT settings.workweek
            FROM public.duty_settings AS settings
            WHERE settings.society_id = p_society_id
          ),
          ARRAY[1, 2, 3, 4, 5, 6]::smallint[]
        )
      )
    AND NOT EXISTS (
      SELECT 1
      FROM public.duty_exceptions AS exception
      WHERE exception.society_id = p_society_id
        AND exception.kind = 'holiday'
        AND exception.active
        AND p_day BETWEEN exception.start_date AND exception.end_date
    ),
    false
  )
$$;

CREATE OR REPLACE FUNCTION private.duty_move_working_day(
  p_society_id uuid,
  p_day date,
  p_direction integer
)
RETURNS date
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  candidate date := p_day;
BEGIN
  FOR attempt IN 1..366 LOOP
    IF private.duty_working_day(p_society_id, candidate) THEN
      RETURN candidate;
    END IF;
    candidate := candidate + p_direction;
  END LOOP;
  RAISE EXCEPTION 'No working day was found within 366 days.'
    USING ERRCODE = '22023';
END;
$$;

CREATE OR REPLACE FUNCTION private.duty_nth_working_day(
  p_society_id uuid,
  p_month date,
  p_ordinal integer
)
RETURNS date
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT date::date
  FROM generate_series(
    date_trunc('month', p_month)::date,
    (date_trunc('month', p_month) + interval '1 month - 1 day')::date,
    interval '1 day'
  ) AS candidate(date)
  WHERE private.duty_working_day(p_society_id, candidate.date::date)
  ORDER BY
    CASE WHEN p_ordinal = 0 THEN candidate.date END DESC,
    candidate.date
  OFFSET CASE WHEN p_ordinal = 0 THEN 0 ELSE p_ordinal - 1 END
  LIMIT 1
$$;

CREATE OR REPLACE FUNCTION private.duty_schedule_rows(
  p_society_id uuid,
  p_schedule jsonb,
  p_from date,
  p_limit integer DEFAULT 5
)
RETURNS TABLE (
  nominal_date date,
  effective_date date,
  shift_key text,
  due_time time
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  schedule_kind text := p_schedule ->> 'kind';
  start_date date := (p_schedule ->> 'startDate')::date;
  end_date date := NULLIF(p_schedule ->> 'endDate', '')::date;
  cursor_date date;
  search_end date;
  holiday_policy text := p_schedule ->> 'holiday';
  settings_due time;
  planned_due time;
  candidate_due date;
  candidate date;
  monthly_day integer;
  target_month date;
  month_length integer;
  workweek smallint[];
  shift_row jsonb;
  emitted integer := 0;
  matches boolean;
BEGIN
  IF jsonb_typeof(p_schedule) <> 'object'
     OR schedule_kind NOT IN ('one_off', 'interval', 'weekdays', 'shifts', 'monthly')
     OR start_date IS NULL
     OR (p_schedule ? 'endDate' AND end_date IS NOT NULL AND end_date < start_date)
     OR holiday_policy NOT IN ('keep', 'skip', 'earlier', 'later')
     OR p_limit < 1 OR p_limit > 1000 THEN
    RAISE EXCEPTION 'The Duty schedule is invalid.'
      USING ERRCODE = '22023';
  END IF;

  SELECT COALESCE(settings.due_time, time '17:00'), COALESCE(
    settings.workweek, ARRAY[1, 2, 3, 4, 5, 6]::smallint[]
  )
  INTO settings_due, workweek
  FROM (SELECT 1) AS fallback
  LEFT JOIN public.duty_settings AS settings
    ON settings.society_id = p_society_id;

  cursor_date := greatest(start_date, p_from);
  search_end := LEAST(COALESCE(end_date, cursor_date + 3660), cursor_date + 3660);

  WHILE cursor_date <= search_end AND emitted < p_limit LOOP
    matches := false;
    shift_key := 'default';
    planned_due := COALESCE((p_schedule ->> 'dueTime')::time, settings_due);

    CASE schedule_kind
      WHEN 'one_off' THEN
        matches := cursor_date = start_date;
      WHEN 'interval' THEN
        matches :=
          cursor_date >= start_date
          AND (cursor_date - start_date) %
            (p_schedule ->> 'intervalDays')::integer = 0;
      WHEN 'weekdays', 'shifts' THEN
        matches :=
          cursor_date >= start_date
          AND extract(isodow FROM cursor_date)::smallint = ANY(
            ARRAY(
              SELECT value::smallint
              FROM jsonb_array_elements_text(p_schedule -> 'weekdays') AS value
            )
          );
      WHEN 'monthly' THEN
        target_month := date_trunc('month', cursor_date)::date;
        monthly_day := extract(day FROM cursor_date)::integer;
        IF (extract(year FROM age(
          target_month, date_trunc('month', start_date)
        ))::integer * 12 + extract(month FROM age(
          target_month, date_trunc('month', start_date)
        ))::integer) %
          (p_schedule ->> 'everyMonths')::integer = 0
          AND extract(day FROM cursor_date) = monthly_day
        THEN
          IF p_schedule -> 'dayRule' ->> 'type' = 'calendar_day' THEN
            month_length := extract(day FROM (
              target_month + interval '1 month - 1 day'
            ))::integer;
            monthly_day := (p_schedule -> 'dayRule' ->> 'day')::integer;
            IF monthly_day > month_length THEN
              IF p_schedule -> 'dayRule' ->> 'invalid' = 'last_day' THEN
                monthly_day := month_length;
              ELSE
                monthly_day := 0;
              END IF;
            END IF;
            matches := extract(day FROM cursor_date)::integer = monthly_day;
          ELSE
            SELECT extract(day FROM private.duty_nth_working_day(
              p_society_id,
              target_month,
              CASE
                WHEN p_schedule -> 'dayRule' ->> 'ordinal' = 'last' THEN 0
                ELSE (p_schedule -> 'dayRule' ->> 'ordinal')::integer
              END
            ))::integer
            INTO monthly_day;
            matches := cursor_date =
              (target_month + (monthly_day - 1));
          END IF;
        END IF;
    END CASE;

    IF matches THEN
      candidate := cursor_date;
      IF NOT private.duty_working_day(p_society_id, cursor_date)
         AND holiday_policy <> 'keep' THEN
        IF holiday_policy = 'skip' THEN
          candidate := NULL;
        ELSIF holiday_policy = 'earlier' THEN
          candidate := private.duty_move_working_day(
            p_society_id, cursor_date - 1, -1
          );
        ELSE
          candidate := private.duty_move_working_day(
            p_society_id, cursor_date + 1, 1
          );
        END IF;
      END IF;

      IF candidate IS NOT NULL THEN
        IF schedule_kind = 'shifts' THEN
          FOR shift_row IN
            SELECT value
            FROM jsonb_array_elements(p_schedule -> 'shifts') AS value
          LOOP
            nominal_date := cursor_date;
            effective_date := candidate;
            shift_key := shift_row ->> 'key';
            due_time := (shift_row ->> 'dueTime')::time;
            RETURN NEXT;
            emitted := emitted + 1;
            EXIT WHEN emitted >= p_limit;
          END LOOP;
        ELSE
          nominal_date := cursor_date;
          effective_date := candidate;
          due_time := planned_due;
          RETURN NEXT;
          emitted := emitted + 1;
        END IF;
      END IF;
    END IF;
    cursor_date := cursor_date + 1;
  END LOOP;

  IF emitted = 0 AND schedule_kind = 'one_off' THEN
    RETURN;
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION private.duty_settings_version(p_society_id uuid)
RETURNS integer
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT COALESCE(
    (SELECT version FROM public.duty_settings WHERE society_id = p_society_id),
    0
  )
$$;

CREATE OR REPLACE FUNCTION public.duties_preview(
  p_society_id uuid,
  p_schedule jsonb
)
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
          'nominalDate', schedule.nominal_date,
          'effectiveDate', schedule.effective_date,
          'shiftKey', schedule.shift_key,
          'dueTime', to_char(schedule.due_time, 'HH24:MI')
        )
      )
      FROM private.duty_schedule_rows(
        p_society_id,
        p_schedule,
        greatest(
          current_date,
          (p_schedule ->> 'startDate')::date
        ),
        5
      ) AS schedule
    ),
    '[]'::jsonb
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.duties_series_save(
  p_society_id uuid,
  p_values jsonb,
  p_expected_revision integer,
  p_request_id text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  actor uuid := auth.uid();
  series public.duty_series%ROWTYPE;
  saved public.duty_series%ROWTYPE;
  series_id uuid;
  worker_membership_id uuid;
  worker_roster_id uuid;
  backup_membership_id uuid;
  backup_roster_id uuid;
  reviewer_membership_id uuid;
BEGIN
  IF NOT private.has_role(p_society_id, ARRAY['admin']::text[])
     OR NOT private.society_writable(p_society_id)
     OR NOT private.module_enabled(p_society_id, 'core') THEN
    RAISE EXCEPTION 'Society administrator access is required.'
      USING ERRCODE = '42501';
  END IF;
  IF p_request_id IS NULL OR char_length(btrim(p_request_id)) NOT BETWEEN 1 AND 120
     OR jsonb_typeof(p_values) <> 'object'
     OR (p_values - ARRAY[
       'id', 'title', 'location', 'instructions', 'schedule', 'worker',
       'backup', 'reviewerMembershipId', 'coverMode', 'proofRule', 'reviewMode'
     ]::text[]) <> '{}'::jsonb THEN
    RAISE EXCEPTION 'The Duty details are invalid.'
      USING ERRCODE = '22023';
  END IF;
  worker_membership_id :=
    CASE WHEN p_values -> 'worker' ->> 'kind' = 'membership'
      THEN (p_values -> 'worker' ->> 'id')::uuid END;
  worker_roster_id :=
    CASE WHEN p_values -> 'worker' ->> 'kind' = 'roster'
      THEN (p_values -> 'worker' ->> 'id')::uuid END;
  backup_membership_id :=
    CASE WHEN p_values -> 'backup' ->> 'kind' = 'membership'
      THEN (p_values -> 'backup' ->> 'id')::uuid END;
  backup_roster_id :=
    CASE WHEN p_values -> 'backup' ->> 'kind' = 'roster'
      THEN (p_values -> 'backup' ->> 'id')::uuid END;
  reviewer_membership_id := NULLIF(
    p_values ->> 'reviewerMembershipId', ''
  )::uuid;

  SELECT id
  INTO series_id
  FROM public.duty_series
  WHERE society_id = p_society_id
    AND created_by = actor
    AND client_request_id = p_request_id::uuid
  LIMIT 1;
  IF FOUND THEN
    SELECT *
    INTO saved
    FROM public.duty_series
    WHERE society_id = p_society_id AND id = series_id;
    IF saved.title IS DISTINCT FROM btrim(p_values ->> 'title')
       OR saved.location IS DISTINCT FROM NULLIF(
         btrim(p_values ->> 'location'), ''
       )
       OR saved.instructions IS DISTINCT FROM btrim(p_values ->> 'instructions')
       OR saved.worker_membership_id IS DISTINCT FROM worker_membership_id
       OR saved.worker_roster_id IS DISTINCT FROM worker_roster_id
       OR saved.backup_membership_id IS DISTINCT FROM backup_membership_id
       OR saved.backup_roster_id IS DISTINCT FROM backup_roster_id
       OR saved.reviewer_membership_id IS DISTINCT FROM reviewer_membership_id
       OR saved.cover_mode IS DISTINCT FROM p_values ->> 'coverMode'
       OR saved.proof_rule IS DISTINCT FROM p_values ->> 'proofRule'
       OR saved.review_mode IS DISTINCT FROM p_values ->> 'reviewMode'
       OR saved.schedule IS DISTINCT FROM p_values -> 'schedule' THEN
      RAISE EXCEPTION 'The request ID was already used for different Duty details.'
        USING ERRCODE = '22023';
    END IF;
    RETURN pg_catalog.jsonb_build_object(
      'id', saved.id,
      'revision', saved.revision,
      'replayed', true
    );
  END IF;

  IF COALESCE(p_values ->> 'id', '') <> '' THEN
    series_id := (p_values ->> 'id')::uuid;
    SELECT *
    INTO series
    FROM public.duty_series
    WHERE society_id = p_society_id AND id = series_id
    FOR UPDATE;
    IF EXISTS (
      SELECT 1
      FROM public.audit_logs
      WHERE society_id = p_society_id
        AND actor_id = auth.uid()
        AND action = 'duties.series.save'
        AND entity_id = series_id::text
        AND request_id = p_request_id
    ) THEN
      IF series.title IS DISTINCT FROM btrim(p_values ->> 'title')
         OR series.location IS DISTINCT FROM NULLIF(
           btrim(p_values ->> 'location'), ''
         )
         OR series.instructions IS DISTINCT FROM
           btrim(p_values ->> 'instructions')
         OR series.worker_membership_id IS DISTINCT FROM worker_membership_id
         OR series.worker_roster_id IS DISTINCT FROM worker_roster_id
         OR series.backup_membership_id IS DISTINCT FROM backup_membership_id
         OR series.backup_roster_id IS DISTINCT FROM backup_roster_id
         OR series.reviewer_membership_id IS DISTINCT FROM
           reviewer_membership_id
         OR series.cover_mode IS DISTINCT FROM p_values ->> 'coverMode'
         OR series.proof_rule IS DISTINCT FROM p_values ->> 'proofRule'
         OR series.review_mode IS DISTINCT FROM p_values ->> 'reviewMode'
         OR series.schedule IS DISTINCT FROM p_values -> 'schedule' THEN
        RAISE EXCEPTION 'The request ID was already used for different Duty details.'
          USING ERRCODE = '22023';
      END IF;
      RETURN pg_catalog.jsonb_build_object(
        'id', series.id,
        'revision', series.revision,
        'replayed', true
      );
    END IF;
    IF NOT FOUND OR series.revision <> p_expected_revision THEN
      RAISE EXCEPTION 'The Duty series changed. Refresh it before trying again.'
        USING ERRCODE = '40001';
    END IF;
  ELSIF p_expected_revision <> 0 THEN
    RAISE EXCEPTION 'The Duty series is new but has an old version.'
      USING ERRCODE = '40001';
  END IF;

  IF (worker_membership_id IS NULL AND worker_roster_id IS NULL)
     OR (worker_membership_id IS NOT NULL AND worker_roster_id IS NOT NULL)
     OR (worker_membership_id IS NOT NULL
       AND NOT private.duty_member_eligible(p_society_id, worker_membership_id))
     OR (worker_roster_id IS NOT NULL
       AND NOT private.duty_roster_eligible(p_society_id, worker_roster_id))
     OR (backup_membership_id IS NOT NULL
       AND NOT private.duty_member_eligible(p_society_id, backup_membership_id))
     OR (backup_roster_id IS NOT NULL
       AND NOT private.duty_roster_eligible(p_society_id, backup_roster_id))
     OR (p_values ->> 'coverMode' = 'automatic'
       AND backup_membership_id IS NULL AND backup_roster_id IS NULL)
     OR (p_values ->> 'reviewMode' = 'review'
       AND NOT private.duty_reviewer_eligible(
         p_society_id, reviewer_membership_id
       )) THEN
    RAISE EXCEPTION 'Choose active and permitted Duty people.'
      USING ERRCODE = '22023';
  END IF;

  IF reviewer_membership_id IS NOT NULL
     AND (
       reviewer_membership_id = worker_membership_id
       OR reviewer_membership_id = backup_membership_id
     ) THEN
    RAISE EXCEPTION 'The reviewer must be independent of the worker and backup.'
      USING ERRCODE = '22023';
  END IF;

  IF char_length(btrim(p_values ->> 'title')) NOT BETWEEN 1 AND 120
     OR char_length(btrim(p_values ->> 'instructions')) NOT BETWEEN 1 AND 1000
     OR p_values ->> 'coverMode' NOT IN ('manual', 'automatic')
     OR p_values ->> 'proofRule' NOT IN ('none', 'optional', 'required')
     OR p_values ->> 'reviewMode' NOT IN ('review', 'simple')
     OR jsonb_typeof(p_values -> 'schedule') <> 'object' THEN
    RAISE EXCEPTION 'The Duty details are invalid.'
      USING ERRCODE = '22023';
  END IF;
  DELETE FROM public.duty_generation_cursors
  WHERE society_id = p_society_id;

  IF series_id IS NULL THEN
    INSERT INTO public.duty_series (
      society_id, title, location, instructions, worker_membership_id,
      worker_roster_id, backup_membership_id, backup_roster_id,
      reviewer_membership_id, cover_mode, proof_rule, review_mode,
      schedule, client_request_id, created_by, updated_by
    )
    VALUES (
      p_society_id,
      btrim(p_values ->> 'title'),
      NULLIF(btrim(p_values ->> 'location'), ''),
      btrim(p_values ->> 'instructions'),
      worker_membership_id,
      worker_roster_id,
      backup_membership_id,
      backup_roster_id,
      reviewer_membership_id,
      p_values ->> 'coverMode',
      p_values ->> 'proofRule',
      p_values ->> 'reviewMode',
      p_values -> 'schedule',
      p_request_id::uuid,
      actor,
      actor
    )
    RETURNING * INTO saved;
  ELSE
    UPDATE public.duty_series
    SET title = btrim(p_values ->> 'title'),
        location = NULLIF(btrim(p_values ->> 'location'), ''),
        instructions = btrim(p_values ->> 'instructions'),
        worker_membership_id = duties_series_save.worker_membership_id,
        worker_roster_id = duties_series_save.worker_roster_id,
        backup_membership_id = duties_series_save.backup_membership_id,
        backup_roster_id = duties_series_save.backup_roster_id,
        reviewer_membership_id = duties_series_save.reviewer_membership_id,
        cover_mode = p_values ->> 'coverMode',
        proof_rule = p_values ->> 'proofRule',
        review_mode = p_values ->> 'reviewMode',
        schedule = p_values -> 'schedule',
        revision = revision + 1,
        updated_by = actor
    WHERE id = series_id AND society_id = p_society_id
    RETURNING * INTO saved;
  END IF;

  INSERT INTO public.audit_logs (
    society_id, actor_id, actor_role, action, entity_type, entity_id,
    "after", request_id
  )
  VALUES (
    p_society_id, actor, 'admin', 'duties.series.save',
    'duty_series', saved.id::text,
    pg_catalog.jsonb_build_object(
      'revision', saved.revision,
      'cover_mode', saved.cover_mode,
      'proof_rule', saved.proof_rule,
      'review_mode', saved.review_mode,
      'schedule_kind', saved.schedule ->> 'kind'
    ),
    p_request_id
  );

  RETURN pg_catalog.jsonb_build_object(
    'id', saved.id,
    'revision', saved.revision,
    'replayed', false
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.duties_exception_save(
  p_society_id uuid,
  p_kind text,
  p_start_date date,
  p_end_date date,
  p_worker_kind text,
  p_worker_id uuid,
  p_series_id uuid,
  p_label text,
  p_request_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  saved public.duty_exceptions%ROWTYPE;
  worker_membership_id uuid;
  worker_roster_id uuid;
BEGIN
  IF NOT private.has_role(p_society_id, ARRAY['admin']::text[])
     OR NOT private.society_writable(p_society_id) THEN
    RAISE EXCEPTION 'Society administrator access is required.'
      USING ERRCODE = '42501';
  END IF;

  worker_membership_id :=
    CASE WHEN p_worker_kind = 'membership' THEN p_worker_id END;
  worker_roster_id :=
    CASE WHEN p_worker_kind = 'roster' THEN p_worker_id END;
  IF (p_kind = 'worker_absence'
      AND (
        (worker_membership_id IS NULL AND worker_roster_id IS NULL)
        OR (worker_membership_id IS NOT NULL
          AND NOT private.duty_member_eligible(p_society_id, worker_membership_id))
        OR (worker_roster_id IS NOT NULL
          AND NOT private.duty_roster_eligible(p_society_id, worker_roster_id))
      ))
     OR (p_kind = 'series_pause'
       AND NOT EXISTS (
         SELECT 1 FROM public.duty_series AS series
         WHERE series.society_id = p_society_id AND series.id = p_series_id
       )) THEN
    RAISE EXCEPTION 'The exception scope is invalid.'
      USING ERRCODE = '22023';
  END IF;

  SELECT *
  INTO saved
  FROM public.duty_exceptions
  WHERE society_id = p_society_id
    AND created_by = auth.uid()
    AND client_request_id = p_request_id;
  IF FOUND THEN
    IF saved.kind IS DISTINCT FROM p_kind
       OR saved.start_date IS DISTINCT FROM p_start_date
       OR saved.end_date IS DISTINCT FROM p_end_date
       OR saved.series_id IS DISTINCT FROM p_series_id
       OR saved.worker_membership_id IS DISTINCT FROM worker_membership_id
       OR saved.worker_roster_id IS DISTINCT FROM worker_roster_id
       OR saved.label IS DISTINCT FROM NULLIF(btrim(p_label), '') THEN
      RAISE EXCEPTION 'The request ID was already used for another exception.'
        USING ERRCODE = '22023';
    END IF;
    RETURN pg_catalog.jsonb_build_object(
      'id', saved.id, 'active', saved.active, 'replayed', true
    );
  END IF;

  INSERT INTO public.duty_exceptions (
    society_id, kind, series_id, worker_membership_id, worker_roster_id,
    start_date, end_date, label, client_request_id, created_by
  )
  VALUES (
    p_society_id, p_kind, p_series_id, worker_membership_id, worker_roster_id,
    p_start_date, p_end_date, NULLIF(btrim(p_label), ''), p_request_id, auth.uid()
  )
  RETURNING * INTO saved;

  INSERT INTO public.audit_logs (
    society_id, actor_id, actor_role, action, entity_type, entity_id,
    "after", request_id
  )
  VALUES (
    p_society_id, auth.uid(), 'admin', 'duties.exception.save',
    'duty_exception', saved.id::text,
    pg_catalog.jsonb_build_object(
      'kind', saved.kind,
      'start_date', saved.start_date,
      'end_date', saved.end_date
    ),
    p_request_id::text
  );

  RETURN pg_catalog.jsonb_build_object(
    'id', saved.id, 'active', saved.active, 'replayed', false
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.duties_generate(
  p_society_id uuid,
  p_batch_limit integer DEFAULT 10
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  settings public.duty_settings%ROWTYPE;
  generation_cursor public.duty_generation_cursors%ROWTYPE;
  series public.duty_series%ROWTYPE;
  generated public.duty_occurrences%ROWTYPE;
  schedule_row record;
  local_today date := (now() AT TIME ZONE 'Asia/Kolkata')::date;
  horizon date := local_today + 29;
  from_date date;
  series_created_day date;
  due_instant timestamptz;
  occurrence_id text;
  actor uuid := auth.uid();
  created_count integer := 0;
  considered_count integer := 0;
  skipped_count integer := 0;
  processed_batches integer := 0;
  per_batch integer := 200;
  candidate_limit integer := per_batch * 10;
  series_candidate_count integer;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role'
     AND NOT private.has_role(p_society_id, ARRAY['admin']::text[]) THEN
    RAISE EXCEPTION 'Society administrator access is required.'
      USING ERRCODE = '42501';
  END IF;
  IF p_batch_limit NOT BETWEEN 1 AND 10 THEN
    RAISE EXCEPTION 'The Duty batch limit must be between 1 and 10.'
      USING ERRCODE = '22023';
  END IF;

  SELECT *
  INTO settings
  FROM public.duty_settings
  WHERE society_id = p_society_id
  FOR UPDATE;
  IF NOT FOUND OR NOT settings.enabled THEN
    RAISE EXCEPTION 'Duties are not enabled for this society.'
      USING ERRCODE = '42501';
  END IF;

  from_date := least(
    COALESCE(settings.last_complete_day + 1, local_today),
    local_today
  );
  candidate_limit := per_batch * p_batch_limit;
  SELECT *
  INTO generation_cursor
  FROM public.duty_generation_cursors
  WHERE society_id = p_society_id
    AND settings_version = settings.version
  FOR UPDATE;

  FOR series IN
    SELECT *
    FROM public.duty_series
    WHERE society_id = p_society_id AND active
    ORDER BY id
  LOOP
    IF FOUND
       AND generation_cursor.continuation_series_id IS NOT NULL
       AND series.id < generation_cursor.continuation_series_id THEN
      CONTINUE;
    END IF;
    series_created_day := (
      series.created_at AT TIME ZONE 'Asia/Kolkata'
    )::date;
    series_candidate_count := 0;
    FOR schedule_row IN
      SELECT *
      FROM private.duty_schedule_rows(
        p_society_id,
        series.schedule,
        CASE
          WHEN generation_cursor.continuation_series_id = series.id
            THEN generation_cursor.continuation_nominal_date
          ELSE greatest(from_date, series_created_day)
        END,
        per_batch * 5
      )
      WHERE effective_date <= horizon
      ORDER BY nominal_date, effective_date, shift_key
    LOOP
      IF FOUND
         AND generation_cursor.continuation_series_id = series.id
         AND (
           schedule_row.nominal_date <
             generation_cursor.continuation_nominal_date
           OR (
             schedule_row.nominal_date =
               generation_cursor.continuation_nominal_date
             AND schedule_row.shift_key <=
               generation_cursor.continuation_shift_key
           )
         ) THEN
        CONTINUE;
      END IF;
      considered_count := considered_count + 1;
      series_candidate_count := series_candidate_count + 1;

      IF EXISTS (
        SELECT 1
        FROM public.duty_exceptions AS exception
        WHERE exception.society_id = p_society_id
          AND exception.active
          AND (
            exception.kind = 'society_pause'
            OR (
              exception.kind = 'series_pause'
              AND exception.series_id = series.id
            )
          )
          AND schedule_row.nominal_date
            BETWEEN exception.start_date AND exception.end_date
      ) THEN
        skipped_count := skipped_count + 1;
        CONTINUE;
      END IF;

      due_instant := (
        schedule_row.effective_date::timestamp + schedule_row.due_time
      ) AT TIME ZONE 'Asia/Kolkata';
      IF schedule_row.shift_key <> 'default' THEN
        IF schedule_row.due_time < (
          SELECT (shift ->> 'startTime')::time
          FROM jsonb_array_elements(series.schedule -> 'shifts') AS shift
          WHERE shift ->> 'key' = schedule_row.shift_key
        ) THEN
          due_instant := due_instant + interval '1 day';
        END IF;
      END IF;
      IF series_created_day = local_today
         AND schedule_row.nominal_date = local_today
         AND due_instant <= now() THEN
        skipped_count := skipped_count + 1;
        CONTINUE;
      END IF;

      occurrence_id :=
        to_char(schedule_row.nominal_date, 'YYYY-MM-DD')
        || ':' || schedule_row.shift_key;
      INSERT INTO public.duty_occurrences (
        society_id, series_id, occurrence_key, nominal_date, shift_key,
        due_at, worker_membership_id, worker_roster_id,
        reviewer_membership_id, frozen_rules, created_by, updated_by
      )
      VALUES (
        p_society_id, series.id, occurrence_id, schedule_row.nominal_date,
        schedule_row.shift_key, due_instant, series.worker_membership_id,
        series.worker_roster_id, series.reviewer_membership_id,
        pg_catalog.jsonb_build_object(
          'series_revision', series.revision,
          'cover_mode', series.cover_mode,
          'proof_rule', series.proof_rule,
          'review_mode', series.review_mode,
          'schedule', series.schedule
        ),
        COALESCE(actor, series.created_by),
        actor
      )
      ON CONFLICT (society_id, series_id, occurrence_key) DO NOTHING
      RETURNING * INTO generated;

      IF FOUND THEN
        created_count := created_count + 1;
        INSERT INTO public.duty_events (
          society_id, occurrence_id, series_id, event_kind, to_state,
          attempt, actor_membership_id, request_id
        )
        SELECT
          p_society_id, generated.id, series.id, 'generated', 'assigned',
          1,
          CASE
            WHEN actor IS NOT NULL THEN (
              SELECT membership.id
              FROM public.memberships AS membership
              WHERE membership.society_id = p_society_id
                AND membership.user_id = actor
                AND membership.status = 'active'
              ORDER BY membership.id
              LIMIT 1
            )
          END,
          NULL;
      END IF;

      IF considered_count >= candidate_limit THEN
        INSERT INTO public.duty_generation_cursors (
          society_id, settings_version, completed_through, pending_batches,
          continuation_series_id, continuation_nominal_date,
          continuation_shift_key
        )
        VALUES (
          p_society_id, settings.version,
          COALESCE(settings.last_complete_day, local_today - 1), 1,
          series.id, schedule_row.nominal_date, schedule_row.shift_key
        )
        ON CONFLICT (society_id) DO UPDATE
        SET settings_version = EXCLUDED.settings_version,
            pending_batches = public.duty_generation_cursors.pending_batches + 1,
            continuation_series_id = EXCLUDED.continuation_series_id,
            continuation_nominal_date = EXCLUDED.continuation_nominal_date,
            continuation_shift_key = EXCLUDED.continuation_shift_key,
            last_run_at = now(),
            updated_at = now();
        processed_batches := ceil(
          considered_count::numeric / per_batch
        )::integer;
        RETURN pg_catalog.jsonb_build_object(
          'created', created_count,
          'considered', considered_count,
          'skipped', skipped_count,
          'batches', processed_batches,
          'through', horizon
        );
      END IF;
    END LOOP;
    IF series_candidate_count = 1000 THEN
      INSERT INTO public.duty_generation_cursors (
        society_id, settings_version, completed_through, pending_batches,
        continuation_series_id, continuation_nominal_date,
        continuation_shift_key
      )
      VALUES (
        p_society_id, settings.version,
        COALESCE(settings.last_complete_day, local_today - 1), 1,
        series.id, schedule_row.nominal_date, schedule_row.shift_key
      )
      ON CONFLICT (society_id) DO UPDATE
      SET settings_version = EXCLUDED.settings_version,
          pending_batches = public.duty_generation_cursors.pending_batches + 1,
          continuation_series_id = EXCLUDED.continuation_series_id,
          continuation_nominal_date = EXCLUDED.continuation_nominal_date,
          continuation_shift_key = EXCLUDED.continuation_shift_key,
          last_run_at = now(),
          updated_at = now();
      processed_batches := ceil(
        considered_count::numeric / per_batch
      )::integer;
      RETURN pg_catalog.jsonb_build_object(
        'created', created_count,
        'considered', considered_count,
        'skipped', skipped_count,
        'batches', processed_batches,
        'through', horizon
      );
    END IF;
  END LOOP;

  processed_batches := ceil(
    considered_count::numeric / per_batch
  )::integer;
  UPDATE public.duty_settings
  SET last_complete_day = horizon,
      last_refresh_at = now(),
      updated_by = actor
  WHERE society_id = p_society_id;
  DELETE FROM public.duty_generation_cursors
  WHERE society_id = p_society_id;

  RETURN pg_catalog.jsonb_build_object(
    'created', created_count,
    'considered', considered_count,
    'skipped', skipped_count,
    'batches', processed_batches,
    'through', horizon
  );
END;
$$;

CREATE UNIQUE INDEX duty_series_request_key
  ON public.duty_series (society_id, created_by, client_request_id)
  WHERE client_request_id IS NOT NULL;

REVOKE ALL ON FUNCTION private.duty_working_day(uuid, date)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.duty_move_working_day(uuid, date, integer)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.duty_nth_working_day(uuid, date, integer)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.duty_schedule_rows(uuid, jsonb, date, integer)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.duty_settings_version(uuid)
  FROM PUBLIC, anon, authenticated, service_role;

GRANT EXECUTE ON FUNCTION private.duty_working_day(uuid, date)
  TO service_role;
GRANT EXECUTE ON FUNCTION private.duty_move_working_day(uuid, date, integer)
  TO service_role;
GRANT EXECUTE ON FUNCTION private.duty_nth_working_day(uuid, date, integer)
  TO service_role;
GRANT EXECUTE ON FUNCTION private.duty_schedule_rows(uuid, jsonb, date, integer)
  TO service_role;
GRANT EXECUTE ON FUNCTION private.duty_settings_version(uuid)
  TO service_role;

REVOKE ALL ON FUNCTION public.duties_preview(uuid, jsonb)
  FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.duties_series_save(uuid, jsonb, integer, text)
  FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.duties_exception_save(
  uuid, text, date, date, text, uuid, uuid, text, uuid
) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.duties_generate(uuid, integer)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.duties_preview(uuid, jsonb)
  TO authenticated;
GRANT EXECUTE ON FUNCTION public.duties_series_save(uuid, jsonb, integer, text)
  TO authenticated;
GRANT EXECUTE ON FUNCTION public.duties_exception_save(
  uuid, text, date, date, text, uuid, uuid, text, uuid
) TO authenticated;
GRANT EXECUTE ON FUNCTION public.duties_generate(uuid, integer)
  TO authenticated, service_role;
