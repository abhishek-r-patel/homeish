-- P69.1 Core Duty records, permissions and off-by-default settings.
CREATE TABLE public.duty_settings (
  society_id uuid PRIMARY KEY
    REFERENCES public.societies (id) ON DELETE RESTRICT,
  enabled boolean NOT NULL DEFAULT false,
  workweek smallint[] NOT NULL DEFAULT ARRAY[1, 2, 3, 4, 5, 6]::smallint[],
  due_time time NOT NULL DEFAULT time '17:00',
  shared_proof_view boolean NOT NULL DEFAULT false,
  last_complete_day date,
  last_refresh_at timestamptz,
  version integer NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid NOT NULL DEFAULT auth.uid()
    REFERENCES public.profiles (id) ON DELETE RESTRICT,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid REFERENCES public.profiles (id) ON DELETE RESTRICT,
  CONSTRAINT duty_settings_workweek_check
    CHECK (
      cardinality(workweek) BETWEEN 1 AND 7
      AND workweek <@ ARRAY[1, 2, 3, 4, 5, 6, 7]::smallint[]
      AND cardinality(array_positions(workweek, 1::smallint)) <= 1
      AND cardinality(array_positions(workweek, 2::smallint)) <= 1
      AND cardinality(array_positions(workweek, 3::smallint)) <= 1
      AND cardinality(array_positions(workweek, 4::smallint)) <= 1
      AND cardinality(array_positions(workweek, 5::smallint)) <= 1
      AND cardinality(array_positions(workweek, 6::smallint)) <= 1
      AND cardinality(array_positions(workweek, 7::smallint)) <= 1
    ),
  CONSTRAINT duty_settings_last_complete_day_check
    CHECK (last_complete_day IS NULL OR last_complete_day >= '1900-01-01'::date),
  CONSTRAINT duty_settings_version_check CHECK (version > 0)
);

CREATE INDEX duty_settings_enabled_idx
  ON public.duty_settings (society_id)
  WHERE enabled;
CREATE INDEX duty_settings_updated_by_idx
  ON public.duty_settings (updated_by)
  WHERE updated_by IS NOT NULL;

CREATE TRIGGER duty_settings_set_updated_at
  BEFORE UPDATE ON public.duty_settings
  FOR EACH ROW EXECUTE FUNCTION private.set_updated_at_and_actor();

CREATE TABLE public.duty_series (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  society_id uuid NOT NULL
    REFERENCES public.societies (id) ON DELETE RESTRICT,
  title text NOT NULL,
  location text,
  instructions text NOT NULL,
  source_kind text,
  source_reference text,
  worker_membership_id uuid,
  worker_roster_id uuid,
  backup_membership_id uuid,
  backup_roster_id uuid,
  reviewer_membership_id uuid,
  cover_mode text NOT NULL DEFAULT 'manual',
  proof_rule text NOT NULL DEFAULT 'none',
  review_mode text NOT NULL DEFAULT 'review',
  schedule jsonb NOT NULL DEFAULT '{}'::jsonb,
  active boolean NOT NULL DEFAULT true,
  revision integer NOT NULL DEFAULT 1,
  client_request_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid NOT NULL
    REFERENCES public.profiles (id) ON DELETE RESTRICT,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid REFERENCES public.profiles (id) ON DELETE RESTRICT,
  CONSTRAINT duty_series_society_id_id_key UNIQUE (society_id, id),
  CONSTRAINT duty_series_worker_membership_same_society_fkey
    FOREIGN KEY (society_id, worker_membership_id)
    REFERENCES public.memberships (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT duty_series_worker_roster_same_society_fkey
    FOREIGN KEY (society_id, worker_roster_id)
    REFERENCES public.guard_roster (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT duty_series_backup_membership_same_society_fkey
    FOREIGN KEY (society_id, backup_membership_id)
    REFERENCES public.memberships (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT duty_series_backup_roster_same_society_fkey
    FOREIGN KEY (society_id, backup_roster_id)
    REFERENCES public.guard_roster (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT duty_series_reviewer_same_society_fkey
    FOREIGN KEY (society_id, reviewer_membership_id)
    REFERENCES public.memberships (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT duty_series_title_check
    CHECK (title = btrim(title) AND char_length(title) BETWEEN 1 AND 120),
  CONSTRAINT duty_series_location_check
    CHECK (
      location IS NULL
      OR (location = btrim(location) AND char_length(location) BETWEEN 1 AND 120)
    ),
  CONSTRAINT duty_series_instructions_check
    CHECK (
      instructions = btrim(instructions)
      AND char_length(instructions) BETWEEN 1 AND 1000
    ),
  CONSTRAINT duty_series_source_check
    CHECK (
      (source_kind IS NULL AND source_reference IS NULL)
      OR (
        source_kind IN ('inspection', 'contract', 'inventory')
        AND source_reference IS NOT NULL
        AND char_length(btrim(source_reference)) BETWEEN 1 AND 120
      )
    ),
  CONSTRAINT duty_series_worker_check
    CHECK ((worker_membership_id IS NULL) <> (worker_roster_id IS NULL)),
  CONSTRAINT duty_series_backup_check
    CHECK (
      backup_membership_id IS NULL
      OR backup_roster_id IS NULL
    ),
  CONSTRAINT duty_series_cover_mode_check
    CHECK (cover_mode IN ('manual', 'automatic')),
  CONSTRAINT duty_series_proof_rule_check
    CHECK (proof_rule IN ('none', 'optional', 'required')),
  CONSTRAINT duty_series_review_mode_check
    CHECK (review_mode IN ('review', 'simple')),
  CONSTRAINT duty_series_schedule_object_check
    CHECK (jsonb_typeof(schedule) = 'object'),
  CONSTRAINT duty_series_revision_check CHECK (revision > 0)
);

CREATE UNIQUE INDEX duty_series_source_active_key
  ON public.duty_series (society_id, source_kind, source_reference)
  WHERE active AND source_kind IS NOT NULL;
CREATE INDEX duty_series_society_active_idx
  ON public.duty_series (society_id, active, updated_at DESC);
CREATE INDEX duty_series_worker_membership_idx
  ON public.duty_series (society_id, worker_membership_id)
  WHERE worker_membership_id IS NOT NULL;
CREATE INDEX duty_series_worker_roster_idx
  ON public.duty_series (society_id, worker_roster_id)
  WHERE worker_roster_id IS NOT NULL;
CREATE INDEX duty_series_reviewer_idx
  ON public.duty_series (society_id, reviewer_membership_id);

CREATE TRIGGER duty_series_set_updated_at
  BEFORE UPDATE ON public.duty_series
  FOR EACH ROW EXECUTE FUNCTION private.set_updated_at_and_actor();

CREATE TABLE public.duty_occurrences (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  society_id uuid NOT NULL,
  series_id uuid NOT NULL,
  occurrence_key text NOT NULL,
  nominal_date date NOT NULL,
  shift_key text NOT NULL DEFAULT 'default',
  due_at timestamptz NOT NULL,
  worker_membership_id uuid,
  worker_roster_id uuid,
  reviewer_membership_id uuid,
  state text NOT NULL DEFAULT 'assigned',
  hold_reason text,
  review_on date,
  attempt integer NOT NULL DEFAULT 1,
  submitted_at timestamptz,
  terminal_at timestamptz,
  revision integer NOT NULL DEFAULT 1,
  client_request_id uuid,
  frozen_rules jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid NOT NULL
    REFERENCES public.profiles (id) ON DELETE RESTRICT,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid REFERENCES public.profiles (id) ON DELETE RESTRICT,
  CONSTRAINT duty_occurrences_society_id_id_key UNIQUE (society_id, id),
  CONSTRAINT duty_occurrences_society_id_id_series_key
    UNIQUE (society_id, id, series_id),
  CONSTRAINT duty_occurrences_series_same_society_fkey
    FOREIGN KEY (society_id, series_id)
    REFERENCES public.duty_series (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT duty_occurrences_worker_membership_same_society_fkey
    FOREIGN KEY (society_id, worker_membership_id)
    REFERENCES public.memberships (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT duty_occurrences_worker_roster_same_society_fkey
    FOREIGN KEY (society_id, worker_roster_id)
    REFERENCES public.guard_roster (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT duty_occurrences_reviewer_same_society_fkey
    FOREIGN KEY (society_id, reviewer_membership_id)
    REFERENCES public.memberships (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT duty_occurrences_key_unique
    UNIQUE (society_id, series_id, occurrence_key),
  CONSTRAINT duty_occurrences_worker_check
    CHECK ((worker_membership_id IS NULL) <> (worker_roster_id IS NULL)),
  CONSTRAINT duty_occurrences_key_check
    CHECK (char_length(occurrence_key) BETWEEN 1 AND 160),
  CONSTRAINT duty_occurrences_shift_key_check
    CHECK (char_length(shift_key) BETWEEN 1 AND 80),
  CONSTRAINT duty_occurrences_state_check
    CHECK (
      state IN (
        'assigned', 'in_progress', 'blocked', 'submitted', 'rework',
        'closed', 'waived', 'cancelled'
      )
    ),
  CONSTRAINT duty_occurrences_hold_reason_check
    CHECK (
      (state = 'blocked' AND hold_reason IS NOT NULL)
      OR (hold_reason IS NULL)
    ),
  CONSTRAINT duty_occurrences_attempt_check CHECK (attempt > 0),
  CONSTRAINT duty_occurrences_revision_check CHECK (revision > 0),
  CONSTRAINT duty_occurrences_frozen_rules_object_check
    CHECK (jsonb_typeof(frozen_rules) = 'object'),
  CONSTRAINT duty_occurrences_terminal_check
    CHECK (
      (state IN ('closed', 'waived', 'cancelled') AND terminal_at IS NOT NULL)
      OR (state NOT IN ('closed', 'waived', 'cancelled') AND terminal_at IS NULL)
    )
);

CREATE INDEX duty_occurrences_society_due_idx
  ON public.duty_occurrences (society_id, due_at, id);
CREATE INDEX duty_occurrences_society_state_due_idx
  ON public.duty_occurrences (society_id, state, due_at);
CREATE INDEX duty_occurrences_worker_membership_due_idx
  ON public.duty_occurrences (society_id, worker_membership_id, due_at)
  WHERE worker_membership_id IS NOT NULL;
CREATE INDEX duty_occurrences_worker_roster_due_idx
  ON public.duty_occurrences (society_id, worker_roster_id, due_at)
  WHERE worker_roster_id IS NOT NULL;
CREATE INDEX duty_occurrences_reviewer_state_idx
  ON public.duty_occurrences (society_id, reviewer_membership_id, state, due_at);
CREATE INDEX duty_occurrences_nominal_date_idx
  ON public.duty_occurrences (society_id, nominal_date, id);

CREATE TRIGGER duty_occurrences_set_updated_at
  BEFORE UPDATE ON public.duty_occurrences
  FOR EACH ROW EXECUTE FUNCTION private.set_updated_at_and_actor();

CREATE TABLE public.duty_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  society_id uuid NOT NULL,
  occurrence_id uuid NOT NULL,
  series_id uuid NOT NULL,
  event_kind text NOT NULL,
  from_state text,
  to_state text,
  attempt integer NOT NULL DEFAULT 1,
  actor_membership_id uuid,
  actor_roster_id uuid,
  reason text,
  note text,
  independence_confirmed boolean NOT NULL DEFAULT false,
  request_id text,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT duty_events_occurrence_same_society_fkey
    FOREIGN KEY (society_id, occurrence_id)
    REFERENCES public.duty_occurrences (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT duty_events_series_same_society_fkey
    FOREIGN KEY (society_id, series_id)
    REFERENCES public.duty_series (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT duty_events_occurrence_series_same_society_fkey
    FOREIGN KEY (society_id, occurrence_id, series_id)
    REFERENCES public.duty_occurrences (society_id, id, series_id)
    ON DELETE RESTRICT,
  CONSTRAINT duty_events_actor_membership_same_society_fkey
    FOREIGN KEY (society_id, actor_membership_id)
    REFERENCES public.memberships (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT duty_events_actor_roster_same_society_fkey
    FOREIGN KEY (society_id, actor_roster_id)
    REFERENCES public.guard_roster (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT duty_events_kind_check
    CHECK (
      event_kind IN (
        'series_created', 'series_changed', 'generated', 'assigned',
        'started', 'blocked', 'resumed', 'submitted', 'returned',
        'accepted', 'waived', 'cancelled', 'reopened', 'cover_changed',
        'hold_resolved'
      )
    ),
  CONSTRAINT duty_events_state_check
    CHECK (
      from_state IS NULL
      OR from_state IN (
        'assigned', 'in_progress', 'blocked', 'submitted', 'rework',
        'closed', 'waived', 'cancelled'
      )
    ),
  CONSTRAINT duty_events_to_state_check
    CHECK (
      to_state IS NULL
      OR to_state IN (
        'assigned', 'in_progress', 'blocked', 'submitted', 'rework',
        'closed', 'waived', 'cancelled'
      )
    ),
  CONSTRAINT duty_events_attempt_check CHECK (attempt > 0),
  CONSTRAINT duty_events_actor_check
    CHECK (actor_membership_id IS NULL OR actor_roster_id IS NULL),
  CONSTRAINT duty_events_reason_check
    CHECK (reason IS NULL OR char_length(reason) BETWEEN 1 AND 500),
  CONSTRAINT duty_events_note_check
    CHECK (note IS NULL OR char_length(note) BETWEEN 1 AND 500),
  CONSTRAINT duty_events_request_id_check
    CHECK (request_id IS NULL OR char_length(request_id) BETWEEN 1 AND 120)
);

CREATE INDEX duty_events_occurrence_created_idx
  ON public.duty_events (society_id, occurrence_id, created_at, id);
CREATE INDEX duty_events_series_created_idx
  ON public.duty_events (society_id, series_id, created_at DESC);
CREATE INDEX duty_events_actor_membership_idx
  ON public.duty_events (actor_membership_id)
  WHERE actor_membership_id IS NOT NULL;
CREATE INDEX duty_events_actor_roster_idx
  ON public.duty_events (actor_roster_id)
  WHERE actor_roster_id IS NOT NULL;
CREATE UNIQUE INDEX duty_events_request_key
  ON public.duty_events (society_id, actor_membership_id, request_id)
  WHERE request_id IS NOT NULL AND actor_membership_id IS NOT NULL;
CREATE UNIQUE INDEX duty_events_roster_request_key
  ON public.duty_events (society_id, actor_roster_id, request_id)
  WHERE request_id IS NOT NULL AND actor_roster_id IS NOT NULL;

CREATE TRIGGER duty_events_reject_mutation
  BEFORE UPDATE OR DELETE ON public.duty_events
  FOR EACH ROW EXECUTE FUNCTION private.reject_append_only_mutation();

ALTER TABLE public.duty_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.duty_series ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.duty_occurrences ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.duty_events ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.duty_settings
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON TABLE public.duty_series
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON TABLE public.duty_occurrences
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON TABLE public.duty_events
  FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION private.duty_member_eligible(
  p_society_id uuid,
  p_membership_id uuid
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.memberships AS membership
    JOIN public.profiles AS profile ON profile.id = membership.user_id
    LEFT JOIN public.guard_roster AS roster
      ON roster.society_id = membership.society_id
      AND roster.membership_id = membership.id
      AND roster.active
    JOIN public.societies AS society ON society.id = membership.society_id
    WHERE membership.society_id = p_society_id
      AND membership.id = p_membership_id
      AND membership.status = 'active'
      AND profile.status = 'active'
      AND (
        membership.roles && ARRAY[
          'admin', 'committee', 'hk_supervisor'
        ]::text[]
        OR (
          membership.roles && ARRAY['guard']::text[]
          AND society.gate_login_mode = 'individual'
          AND roster.membership_id IS NOT NULL
        )
      )
  )
$$;

CREATE OR REPLACE FUNCTION private.duty_roster_eligible(
  p_society_id uuid,
  p_roster_id uuid
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.guard_roster AS roster
    JOIN public.societies AS society ON society.id = roster.society_id
    WHERE roster.society_id = p_society_id
      AND roster.id = p_roster_id
      AND roster.active
      AND roster.pin_hash IS NOT NULL
      AND society.gate_login_mode = 'shared'
      AND society.guard_identification = 'pin'
  )
$$;

CREATE OR REPLACE FUNCTION private.duty_reviewer_eligible(
  p_society_id uuid,
  p_membership_id uuid
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.memberships AS membership
    JOIN public.profiles AS profile ON profile.id = membership.user_id
    WHERE membership.society_id = p_society_id
      AND membership.id = p_membership_id
      AND membership.status = 'active'
      AND profile.status = 'active'
      AND membership.roles && ARRAY['admin', 'committee']::text[]
  )
$$;

CREATE OR REPLACE FUNCTION public.duties_settings_get(p_society_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  result public.duty_settings%ROWTYPE;
BEGIN
  IF NOT private.has_role(
    p_society_id,
    ARRAY['admin', 'committee', 'guard', 'hk_supervisor']::text[]
  ) THEN
    RAISE EXCEPTION 'Duties settings access is required.'
      USING ERRCODE = '42501';
  END IF;

  SELECT settings.*
  INTO result
  FROM public.duty_settings AS settings
  WHERE settings.society_id = p_society_id;

  IF NOT FOUND THEN
    RETURN pg_catalog.jsonb_build_object(
      'enabled', false,
      'workweek', ARRAY[1, 2, 3, 4, 5, 6],
      'due_time', '17:00',
      'shared_proof_view', false,
      'version', 0
    );
  END IF;

  RETURN pg_catalog.jsonb_build_object(
    'enabled', result.enabled,
    'workweek', to_jsonb(result.workweek),
    'due_time', to_char(result.due_time, 'HH24:MI'),
    'shared_proof_view', result.shared_proof_view,
    'version', result.version,
    'last_complete_day', result.last_complete_day,
    'last_refresh_at', result.last_refresh_at
  );
END;
$$;

CREATE OR REPLACE FUNCTION private.duty_guard_roster(p_society_id uuid)
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT NULL::uuid
$$;

CREATE OR REPLACE FUNCTION private.duty_guard_locked(p_society_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT true
$$;

CREATE OR REPLACE FUNCTION private.duty_source_enabled(
  p_society_id uuid,
  p_source_kind text
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT true
$$;

CREATE OR REPLACE FUNCTION public.duties_settings_save(
  p_society_id uuid,
  p_enabled boolean,
  p_workweek smallint[],
  p_due_time time,
  p_shared_proof_view boolean,
  p_expected_version integer,
  p_request_id text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  current_settings public.duty_settings%ROWTYPE;
  saved public.duty_settings%ROWTYPE;
  before_value jsonb;
  local_today date := (now() AT TIME ZONE 'Asia/Kolkata')::date;
  pause record;
BEGIN
  IF NOT private.has_role(p_society_id, ARRAY['admin']::text[])
     OR NOT private.module_enabled(p_society_id, 'core')
     OR NOT private.society_writable(p_society_id) THEN
    RAISE EXCEPTION 'Society administrator access is required.'
      USING ERRCODE = '42501';
  END IF;

  IF p_request_id IS NULL OR char_length(btrim(p_request_id)) NOT BETWEEN 1 AND 120 THEN
    RAISE EXCEPTION 'A valid request ID is required.'
      USING ERRCODE = '22023';
  END IF;

  SELECT *
  INTO current_settings
  FROM public.duty_settings
  WHERE society_id = p_society_id
  FOR UPDATE;

  IF FOUND THEN
    IF EXISTS (
      SELECT 1
      FROM public.audit_logs
      WHERE society_id = p_society_id
        AND action = 'duties.settings.save'
        AND request_id = p_request_id
        AND actor_id = auth.uid()
    ) THEN
      IF current_settings.enabled IS DISTINCT FROM p_enabled
         OR current_settings.workweek IS DISTINCT FROM p_workweek
         OR current_settings.due_time IS DISTINCT FROM p_due_time
         OR current_settings.shared_proof_view IS DISTINCT FROM
           p_shared_proof_view THEN
        RAISE EXCEPTION 'The request ID was already used for different settings.'
          USING ERRCODE = '22023';
      END IF;
      RETURN pg_catalog.jsonb_build_object(
        'enabled', current_settings.enabled,
        'workweek', to_jsonb(current_settings.workweek),
        'due_time', to_char(current_settings.due_time, 'HH24:MI'),
        'shared_proof_view', current_settings.shared_proof_view,
        'version', current_settings.version,
        'replayed', true
      );
    END IF;
    IF current_settings.version <> p_expected_version THEN
      RAISE EXCEPTION 'The settings changed. Refresh them before trying again.'
        USING ERRCODE = '40001';
    END IF;
    before_value := pg_catalog.jsonb_build_object(
      'enabled', current_settings.enabled,
      'workweek', current_settings.workweek,
      'due_time', current_settings.due_time,
      'shared_proof_view', current_settings.shared_proof_view
    );

    UPDATE public.duty_settings
    SET enabled = p_enabled,
        workweek = p_workweek,
        due_time = p_due_time,
        shared_proof_view = p_shared_proof_view,
        version = version + 1,
        updated_by = auth.uid()
    WHERE society_id = p_society_id
    RETURNING * INTO saved;
  ELSE
    IF p_expected_version <> 0 THEN
      RAISE EXCEPTION 'The settings changed. Refresh them before trying again.'
        USING ERRCODE = '40001';
    END IF;

    INSERT INTO public.duty_settings (
      society_id, enabled, workweek, due_time, shared_proof_view,
      created_by, updated_by
    )
    VALUES (
      p_society_id, p_enabled, p_workweek, p_due_time, p_shared_proof_view,
      auth.uid(), auth.uid()
    )
    RETURNING * INTO saved;
  END IF;

  IF FOUND
     AND current_settings.enabled
     AND NOT p_enabled THEN
    INSERT INTO public.duty_exceptions (
      society_id, kind, start_date, end_date, label,
      client_request_id, created_by
    )
    VALUES (
      p_society_id, 'society_pause', local_today, date '9999-12-31',
      'Duties paused', gen_random_uuid(), auth.uid()
    );
  ELSIF FOUND
        AND NOT current_settings.enabled
        AND p_enabled THEN
    SELECT *
    INTO pause
    FROM public.duty_exceptions
    WHERE society_id = p_society_id
      AND kind = 'society_pause'
      AND active
    ORDER BY start_date DESC
    LIMIT 1
    FOR UPDATE;
    IF FOUND THEN
      INSERT INTO public.duty_events (
        society_id, occurrence_id, series_id, event_kind,
        from_state, to_state, attempt, reason
      )
      SELECT
        occurrence.society_id, occurrence.id, occurrence.series_id,
        'cancelled', occurrence.state, 'cancelled', occurrence.attempt,
        'Duties were deliberately paused for this nominal date'
      FROM public.duty_occurrences AS occurrence
      WHERE occurrence.society_id = p_society_id
        AND occurrence.nominal_date >= pause.start_date
        AND occurrence.nominal_date < local_today
        AND occurrence.state = 'assigned';
      UPDATE public.duty_occurrences
      SET state = 'cancelled',
          terminal_at = now(),
          revision = revision + 1,
          updated_by = auth.uid()
      WHERE society_id = p_society_id
        AND nominal_date >= pause.start_date
        AND nominal_date < local_today
        AND state = 'assigned';
      UPDATE public.duty_exceptions
      SET end_date = greatest(start_date, local_today - 1),
          active = false,
          ended_at = now(),
          ended_by = auth.uid()
      WHERE id = pause.id;
    END IF;
    UPDATE public.duty_settings
    SET last_complete_day = local_today - 1,
        last_refresh_at = now(),
        updated_by = auth.uid()
    WHERE society_id = p_society_id;
  END IF;

  INSERT INTO public.audit_logs (
    society_id, actor_id, actor_role, action, entity_type, entity_id,
    "before", "after", reason, request_id
  )
  VALUES (
    p_society_id, auth.uid(), 'admin', 'duties.settings.save',
    'duty_settings', p_society_id::text, before_value,
    pg_catalog.jsonb_build_object(
      'enabled', saved.enabled,
      'workweek', saved.workweek,
      'due_time', saved.due_time,
      'shared_proof_view', saved.shared_proof_view
    ),
    CASE
      WHEN saved.enabled THEN 'Duties enabled by administrator'
      ELSE 'Duties disabled by administrator'
    END,
    p_request_id
  );
  DELETE FROM public.duty_generation_cursors
  WHERE society_id = p_society_id;

  RETURN pg_catalog.jsonb_build_object(
    'enabled', saved.enabled,
    'workweek', to_jsonb(saved.workweek),
    'due_time', to_char(saved.due_time, 'HH24:MI'),
    'shared_proof_view', saved.shared_proof_view,
    'version', saved.version,
    'replayed', false
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.duties_people(p_society_id uuid)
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
      SELECT pg_catalog.jsonb_agg(row_data ORDER BY display_name, kind, id)
      FROM (
        SELECT pg_catalog.jsonb_build_object(
          'id', membership.id,
          'kind', 'membership',
          'name', profile.full_name,
          'roles', membership.roles
        ) AS row_data,
        profile.full_name AS display_name,
        'membership'::text AS kind,
        membership.id
        FROM public.memberships AS membership
        JOIN public.profiles AS profile ON profile.id = membership.user_id
        WHERE membership.society_id = p_society_id
          AND private.duty_member_eligible(p_society_id, membership.id)

        UNION ALL

        SELECT pg_catalog.jsonb_build_object(
          'id', roster.id,
          'kind', 'roster',
          'name', roster.name,
          'roles', ARRAY['guard']::text[]
        ) AS row_data,
        roster.name AS display_name,
        'roster'::text AS kind,
        roster.id
        FROM public.guard_roster AS roster
        WHERE roster.society_id = p_society_id
          AND private.duty_roster_eligible(p_society_id, roster.id)
      ) AS people
    ),
    '[]'::jsonb
  );
END;
$$;

REVOKE ALL ON FUNCTION private.duty_member_eligible(uuid, uuid)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.duty_roster_eligible(uuid, uuid)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.duty_reviewer_eligible(uuid, uuid)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.duty_guard_roster(uuid)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.duty_guard_locked(uuid)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.duty_member_eligible(uuid, uuid)
  TO service_role;
GRANT EXECUTE ON FUNCTION private.duty_roster_eligible(uuid, uuid)
  TO service_role;
GRANT EXECUTE ON FUNCTION private.duty_reviewer_eligible(uuid, uuid)
  TO service_role;
GRANT EXECUTE ON FUNCTION private.duty_guard_roster(uuid)
  TO service_role;
GRANT EXECUTE ON FUNCTION private.duty_guard_locked(uuid)
  TO service_role;
REVOKE ALL ON FUNCTION private.duty_source_enabled(uuid, text)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.duty_source_enabled(uuid, text)
  TO service_role;

REVOKE ALL ON FUNCTION public.duties_settings_get(uuid)
  FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.duties_settings_save(
  uuid, boolean, smallint[], time, boolean, integer, text
) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.duties_people(uuid)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.duties_settings_get(uuid)
  TO authenticated;
GRANT EXECUTE ON FUNCTION public.duties_settings_save(
  uuid, boolean, smallint[], time, boolean, integer, text
) TO authenticated;
GRANT EXECUTE ON FUNCTION public.duties_people(uuid)
  TO authenticated;
