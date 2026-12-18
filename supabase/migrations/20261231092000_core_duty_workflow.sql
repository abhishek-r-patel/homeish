-- P69.4 Core Duty lifecycle, review, cover and race-safe mutations.
ALTER TABLE public.duty_occurrences
  ADD COLUMN accepted_submission_at timestamptz;

ALTER TABLE public.duty_occurrences
  ADD CONSTRAINT duty_occurrences_accepted_submission_check
    CHECK (
      accepted_submission_at IS NULL
      OR accepted_submission_at <= COALESCE(terminal_at, accepted_submission_at)
    );

CREATE OR REPLACE FUNCTION private.duty_actor_membership(
  p_society_id uuid
)
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT membership.id
  FROM public.memberships AS membership
  WHERE membership.society_id = p_society_id
    AND membership.user_id = auth.uid()
    AND membership.status = 'active'
  LIMIT 1
$$;

CREATE OR REPLACE FUNCTION private.duty_actor_is_worker(
  p_occurrence public.duty_occurrences,
  p_membership_id uuid
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT
    p_occurrence.worker_membership_id = p_membership_id
    AND private.duty_member_eligible(
      p_occurrence.society_id, p_membership_id
    )
$$;

CREATE OR REPLACE FUNCTION public.duties_change(
  p_society_id uuid,
  p_occurrence_id uuid,
  p_action text,
  p_note text,
  p_review_on date,
  p_worker_membership_id uuid,
  p_worker_roster_id uuid,
  p_expected_revision integer,
  p_request_id text,
  p_independence_confirmed boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  occurrence public.duty_occurrences%ROWTYPE;
  series public.duty_series%ROWTYPE;
  caller_membership_id uuid;
  active_roster_id uuid;
  actor_is_admin boolean;
  prior_state text;
  new_state text;
  event_kind text;
  note_value text := NULLIF(btrim(p_note), '');
BEGIN
  IF NOT private.has_role(
    p_society_id,
    ARRAY['admin', 'committee', 'guard', 'hk_supervisor']::text[]
  ) THEN
    RAISE EXCEPTION 'Duties access is required.'
      USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.duty_settings
    WHERE society_id = p_society_id AND enabled
  ) THEN
    RAISE EXCEPTION 'Duties are paused.'
      USING ERRCODE = '42501';
  END IF;
  IF p_request_id IS NULL OR char_length(btrim(p_request_id)) NOT BETWEEN 1 AND 120 THEN
    RAISE EXCEPTION 'A valid request ID is required.'
      USING ERRCODE = '22023';
  END IF;
  caller_membership_id := private.duty_actor_membership(p_society_id);
  actor_is_admin := private.has_role(p_society_id, ARRAY['admin']::text[]);

  SELECT *
  INTO occurrence
  FROM public.duty_occurrences
  WHERE society_id = p_society_id AND id = p_occurrence_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'The Duty was not found.'
      USING ERRCODE = 'P0002';
  END IF;
  IF private.duty_is_paused(
    p_society_id, occurrence.series_id, occurrence.nominal_date
  ) THEN
    RAISE EXCEPTION 'This Duty is paused.'
      USING ERRCODE = '42501';
  END IF;
  active_roster_id := CASE
    WHEN occurrence.worker_roster_id IS NOT NULL
         AND private.duty_guard_roster(p_society_id) = occurrence.worker_roster_id
      THEN occurrence.worker_roster_id
  END;

  IF EXISTS (
    SELECT 1
    FROM public.duty_events AS event
    WHERE event.society_id = p_society_id
      AND event.occurrence_id = occurrence.id
      AND (
        event.actor_membership_id = caller_membership_id
        OR event.actor_roster_id = active_roster_id
      )
      AND event.request_id = p_request_id
      AND event.event_kind = CASE p_action
        WHEN 'start' THEN 'started'
        WHEN 'block' THEN 'blocked'
        WHEN 'resume' THEN 'resumed'
        WHEN 'submit' THEN 'submitted'
        WHEN 'accept' THEN 'accepted'
        WHEN 'return' THEN 'returned'
        WHEN 'waive' THEN 'waived'
        WHEN 'cancel' THEN 'cancelled'
        WHEN 'reopen' THEN 'reopened'
        WHEN 'reassign' THEN 'assigned'
        WHEN 'resolve_hold' THEN 'hold_resolved'
      END
      AND event.note IS NOT DISTINCT FROM CASE
        WHEN p_action = 'submit' THEN NULLIF(btrim(p_note), '')
        ELSE NULL
      END
      AND event.reason IS NOT DISTINCT FROM CASE
        WHEN p_action IN (
          'block', 'return', 'waive', 'cancel', 'reopen',
          'reassign', 'resolve_hold'
        ) THEN NULLIF(btrim(p_note), '')
        ELSE NULL
      END
      AND event.independence_confirmed IS NOT DISTINCT FROM
        COALESCE(p_independence_confirmed, false)
      AND (
        p_action <> 'block'
        OR occurrence.review_on IS NOT DISTINCT FROM p_review_on
      )
      AND (
        p_action <> 'reassign'
        OR (
          occurrence.worker_membership_id IS NOT DISTINCT FROM
            p_worker_membership_id
          AND occurrence.worker_roster_id IS NOT DISTINCT FROM p_worker_roster_id
        )
      )
  ) THEN
    RETURN pg_catalog.jsonb_build_object(
      'id', occurrence.id,
      'state', occurrence.state,
      'revision', occurrence.revision,
      'attempt', occurrence.attempt,
      'due_at', occurrence.due_at,
      'submitted_at', occurrence.submitted_at,
      'accepted_submission_at', occurrence.accepted_submission_at,
      'terminal_at', occurrence.terminal_at,
      'replayed', true
    );
  END IF;

  IF occurrence.revision <> p_expected_revision THEN
    RAISE EXCEPTION 'The Duty changed. Refresh it before trying again.'
      USING ERRCODE = '40001';
  END IF;

  SELECT *
  INTO series
  FROM public.duty_series
  WHERE society_id = p_society_id AND id = occurrence.series_id;
  IF NOT series.active THEN
    RAISE EXCEPTION 'The Duty series is not active.'
      USING ERRCODE = '22023';
  END IF;
  IF series.source_kind IS NOT NULL
     AND NOT private.duty_source_enabled(p_society_id, series.source_kind) THEN
    RAISE EXCEPTION 'The Duty source is paused.'
      USING ERRCODE = '42501';
  END IF;

  prior_state := occurrence.state;
  new_state := occurrence.state;

  IF p_action IN ('start', 'block', 'resume', 'submit') THEN
    IF NOT (
      private.duty_actor_is_worker(occurrence, caller_membership_id)
      OR (
        active_roster_id IS NOT NULL
        AND occurrence.worker_roster_id = active_roster_id
        AND NOT private.duty_guard_locked(p_society_id)
      )
    ) THEN
      RAISE EXCEPTION 'This Duty is assigned to another worker.'
        USING ERRCODE = '42501';
    END IF;
    CASE p_action
      WHEN 'start' THEN
        IF occurrence.state NOT IN ('assigned', 'rework') THEN
          RAISE EXCEPTION 'This Duty cannot be started from its current state.'
            USING ERRCODE = '22023';
        END IF;
        new_state := 'in_progress';
        event_kind := 'started';
      WHEN 'block' THEN
        IF occurrence.state NOT IN ('assigned', 'in_progress', 'rework')
           OR note_value IS NULL OR p_review_on IS NULL THEN
          RAISE EXCEPTION 'A blocker needs a reason and next review date.'
            USING ERRCODE = '22023';
        END IF;
        new_state := 'blocked';
        event_kind := 'blocked';
      WHEN 'resume' THEN
        IF occurrence.state <> 'blocked' THEN
          RAISE EXCEPTION 'Only blocked Duties can be resumed.'
            USING ERRCODE = '22023';
        END IF;
        new_state := 'in_progress';
        event_kind := 'resumed';
      WHEN 'submit' THEN
        IF occurrence.state NOT IN ('assigned', 'in_progress', 'rework')
           OR note_value IS NULL THEN
          RAISE EXCEPTION 'A completion note is required.'
            USING ERRCODE = '22023';
        END IF;
        new_state := CASE
          WHEN series.review_mode = 'simple' THEN 'closed'
          ELSE 'submitted'
        END;
        event_kind := 'submitted';
    END CASE;
  ELSIF p_action IN ('accept', 'return') THEN
    IF occurrence.state <> 'submitted'
       OR occurrence.reviewer_membership_id <> caller_membership_id
       OR NOT private.duty_reviewer_eligible(
         p_society_id, caller_membership_id
       ) THEN
      RAISE EXCEPTION 'Only the named reviewer can decide this submission.'
        USING ERRCODE = '42501';
    END IF;
    IF EXISTS (
      SELECT 1
      FROM public.duty_events AS event
      WHERE event.society_id = p_society_id
        AND event.occurrence_id = occurrence.id
        AND event.event_kind IN ('started', 'blocked', 'submitted')
        AND (
          event.actor_membership_id = caller_membership_id
          OR (
            event.actor_roster_id IS NOT NULL
            AND (
              EXISTS (
                SELECT 1
                FROM public.guard_roster AS performer
                WHERE performer.society_id = p_society_id
                  AND performer.id = event.actor_roster_id
                  AND performer.membership_id = caller_membership_id
              )
              OR (
                NOT COALESCE(p_independence_confirmed, false)
                AND EXISTS (
                  SELECT 1
                  FROM public.guard_roster AS performer
                  WHERE performer.society_id = p_society_id
                    AND performer.id = event.actor_roster_id
                    AND performer.membership_id IS NULL
                )
              )
            )
          )
        )
    ) THEN
      RAISE EXCEPTION 'A performer cannot review this work.'
        USING ERRCODE = '42501';
    END IF;
    IF p_action = 'accept' THEN
      new_state := 'closed';
      event_kind := 'accepted';
    ELSE
      IF note_value IS NULL THEN
        RAISE EXCEPTION 'A reason is required to return the work.'
          USING ERRCODE = '22023';
      END IF;
      new_state := 'rework';
      event_kind := 'returned';
    END IF;
  ELSIF p_action IN ('waive', 'cancel', 'reopen', 'reassign', 'resolve_hold') THEN
    IF NOT actor_is_admin THEN
      RAISE EXCEPTION 'Society administrator access is required.'
        USING ERRCODE = '42501';
    END IF;
    IF p_action IN ('waive', 'cancel')
       AND occurrence.state NOT IN (
         'assigned', 'in_progress', 'blocked', 'submitted', 'rework'
       ) THEN
      RAISE EXCEPTION 'Only open Duty work can be closed this way.'
        USING ERRCODE = '22023';
    END IF;
    IF p_action = 'reopen'
       AND occurrence.state NOT IN ('closed', 'waived', 'cancelled') THEN
      RAISE EXCEPTION 'Only finished Duty work can be reopened.'
        USING ERRCODE = '22023';
    END IF;
    IF p_action IN ('waive', 'cancel', 'reopen')
       AND note_value IS NULL THEN
      RAISE EXCEPTION 'A reason is required for this Duty decision.'
        USING ERRCODE = '22023';
    END IF;
    IF p_action IN ('waive', 'cancel')
       AND EXISTS (
         SELECT 1
         FROM public.duty_events AS event
         WHERE event.society_id = p_society_id
           AND event.occurrence_id = occurrence.id
           AND event.event_kind IN ('started', 'blocked', 'submitted')
           AND (
             event.actor_membership_id = caller_membership_id
             OR (
               event.actor_roster_id IS NOT NULL
               AND (
                 EXISTS (
                   SELECT 1
                   FROM public.guard_roster AS performer
                   WHERE performer.society_id = p_society_id
                     AND performer.id = event.actor_roster_id
                     AND performer.membership_id = caller_membership_id
                 )
                 OR (
                   NOT COALESCE(p_independence_confirmed, false)
                   AND EXISTS (
                     SELECT 1
                     FROM public.guard_roster AS performer
                     WHERE performer.society_id = p_society_id
                       AND performer.id = event.actor_roster_id
                       AND performer.membership_id IS NULL
                   )
                 )
               )
             )
           )
       ) THEN
      RAISE EXCEPTION 'A performer cannot waive or cancel this work.'
        USING ERRCODE = '42501';
    END IF;

    IF p_action = 'waive' THEN
      new_state := 'waived';
      event_kind := 'waived';
    ELSIF p_action = 'cancel' THEN
      new_state := 'cancelled';
      event_kind := 'cancelled';
    ELSIF p_action = 'reopen' THEN
      new_state := 'assigned';
      event_kind := 'reopened';
    ELSIF p_action = 'reassign' THEN
      IF occurrence.state NOT IN ('assigned', 'blocked', 'rework') THEN
        RAISE EXCEPTION 'Only unstarted Duty work can be reassigned.'
          USING ERRCODE = '22023';
      END IF;
      IF (p_worker_membership_id IS NULL) = (p_worker_roster_id IS NULL)
         OR (p_worker_membership_id IS NOT NULL
           AND NOT private.duty_member_eligible(
             p_society_id, p_worker_membership_id
           ))
         OR (p_worker_roster_id IS NOT NULL
           AND NOT private.duty_roster_eligible(
             p_society_id, p_worker_roster_id
           )) THEN
        RAISE EXCEPTION 'Choose an eligible replacement worker.'
          USING ERRCODE = '22023';
      END IF;
      new_state := 'assigned';
      event_kind := 'assigned';
    ELSE
      IF occurrence.state <> 'blocked' OR note_value IS NULL THEN
        RAISE EXCEPTION 'Resolve a blocked Duty with a reason.'
          USING ERRCODE = '22023';
      END IF;
      new_state := 'assigned';
      event_kind := 'hold_resolved';
    END IF;
  ELSE
    RAISE EXCEPTION 'The Duty action is not recognised.'
      USING ERRCODE = '22023';
  END IF;

  UPDATE public.duty_occurrences
  SET state = new_state,
      hold_reason = CASE WHEN new_state = 'blocked' THEN note_value ELSE NULL END,
      review_on = CASE WHEN new_state = 'blocked' THEN p_review_on ELSE NULL END,
      submitted_at = CASE
        WHEN p_action = 'submit' THEN now()
        WHEN new_state = 'assigned' THEN submitted_at
        ELSE submitted_at
      END,
      accepted_submission_at = CASE
        WHEN p_action = 'accept' THEN submitted_at
        WHEN p_action = 'submit' AND series.review_mode = 'simple'
          THEN now()
        ELSE accepted_submission_at
      END,
      terminal_at = CASE
        WHEN new_state IN ('closed', 'waived', 'cancelled') THEN now()
        WHEN new_state NOT IN ('closed', 'waived', 'cancelled') THEN NULL
        ELSE terminal_at
      END,
      attempt = CASE
        WHEN p_action IN ('return', 'reopen', 'reassign') THEN attempt + 1
        ELSE attempt
      END,
      worker_membership_id = CASE
        WHEN p_action = 'reassign' THEN p_worker_membership_id
        ELSE worker_membership_id
      END,
      worker_roster_id = CASE
        WHEN p_action = 'reassign' THEN p_worker_roster_id
        ELSE worker_roster_id
      END,
      client_request_id = CASE
        WHEN p_action = 'submit' THEN p_request_id::uuid
        ELSE client_request_id
      END,
      revision = revision + 1,
      updated_by = auth.uid()
  WHERE id = occurrence.id
  RETURNING * INTO occurrence;

  INSERT INTO public.duty_events (
    society_id, occurrence_id, series_id, event_kind,
    from_state, to_state, attempt, actor_membership_id, actor_roster_id,
    reason, note, independence_confirmed, request_id
  )
  VALUES (
    p_society_id, occurrence.id, occurrence.series_id, event_kind,
    prior_state, occurrence.state, occurrence.attempt,
    CASE WHEN active_roster_id IS NULL THEN caller_membership_id END,
    active_roster_id,
    CASE
      WHEN p_action IN (
        'block', 'return', 'waive', 'cancel', 'reopen', 'reassign',
        'resolve_hold'
      ) THEN note_value
    END,
    CASE WHEN p_action = 'submit' THEN note_value END,
    COALESCE(p_independence_confirmed, false),
    p_request_id
  );

  RETURN pg_catalog.jsonb_build_object(
    'id', occurrence.id,
    'state', occurrence.state,
    'revision', occurrence.revision,
    'attempt', occurrence.attempt,
    'due_at', occurrence.due_at,
    'submitted_at', occurrence.submitted_at,
    'accepted_submission_at', occurrence.accepted_submission_at,
    'terminal_at', occurrence.terminal_at,
    'replayed', false
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.duties_cover_refresh(
  p_society_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  occurrence public.duty_occurrences%ROWTYPE;
  changed_count integer := 0;
  held_count integer := 0;
BEGIN
  IF NOT private.has_role(p_society_id, ARRAY['admin']::text[])
     AND auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'Society administrator access is required.'
      USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (
    SELECT 1
    FROM public.duty_settings
    WHERE society_id = p_society_id AND enabled
  ) THEN
    RETURN pg_catalog.jsonb_build_object('changed', 0, 'held', 0);
  END IF;

  FOR occurrence IN
    SELECT work.*
    FROM public.duty_occurrences AS work
    JOIN public.duty_series AS series
      ON series.society_id = work.society_id AND series.id = work.series_id
    WHERE work.society_id = p_society_id
      AND work.state = 'assigned'
      AND series.active
      AND series.cover_mode = 'automatic'
      AND NOT private.duty_is_paused(
        p_society_id, work.series_id, work.nominal_date
      )
      AND NOT EXISTS (
        SELECT 1
        FROM public.duty_events AS event
        WHERE event.society_id = work.society_id
          AND event.occurrence_id = work.id
          AND event.event_kind = 'cover_changed'
      )
    FOR UPDATE OF work
  LOOP
    IF private.duty_actor_is_worker(
      occurrence,
      occurrence.worker_membership_id
    )
       AND NOT EXISTS (
         SELECT 1
         FROM public.duty_exceptions AS exception
         WHERE exception.society_id = p_society_id
           AND exception.kind = 'worker_absence'
           AND exception.active
           AND occurrence.nominal_date
             BETWEEN exception.start_date AND exception.end_date
           AND (
             exception.worker_membership_id = occurrence.worker_membership_id
             OR exception.worker_roster_id = occurrence.worker_roster_id
           )
       ) THEN
      CONTINUE;
    END IF;

    IF EXISTS (
      SELECT 1
      FROM public.duty_series AS series
      WHERE series.society_id = p_society_id
        AND series.id = occurrence.series_id
        AND (
          (
            series.backup_membership_id IS NOT NULL
            AND private.duty_member_eligible(
              p_society_id, series.backup_membership_id
            )
          )
          OR (
            series.backup_roster_id IS NOT NULL
            AND private.duty_roster_eligible(
              p_society_id, series.backup_roster_id
            )
          )
        )
    ) THEN
      UPDATE public.duty_occurrences
      SET worker_membership_id = (
          SELECT backup_membership_id FROM public.duty_series
          WHERE society_id = p_society_id AND id = occurrence.series_id
        ),
          worker_roster_id = (
          SELECT backup_roster_id FROM public.duty_series
          WHERE society_id = p_society_id AND id = occurrence.series_id
        ),
          revision = revision + 1,
          updated_by = auth.uid()
      WHERE id = occurrence.id;
      INSERT INTO public.duty_events (
        society_id, occurrence_id, series_id, event_kind,
        from_state, to_state, attempt, actor_membership_id, reason
      )
      VALUES (
        p_society_id, occurrence.id, occurrence.series_id, 'cover_changed',
        'assigned', 'assigned', occurrence.attempt,
        private.duty_actor_membership(p_society_id),
        'Automatic cover applied once for unavailable original worker'
      );
      changed_count := changed_count + 1;
    ELSE
      UPDATE public.duty_occurrences
      SET state = 'blocked',
          hold_reason = 'Automatic cover is unavailable',
          revision = revision + 1,
          updated_by = auth.uid()
      WHERE id = occurrence.id;
      INSERT INTO public.duty_events (
        society_id, occurrence_id, series_id, event_kind,
        from_state, to_state, attempt, actor_membership_id, reason
      )
      VALUES (
        p_society_id, occurrence.id, occurrence.series_id, 'blocked',
        'assigned', 'blocked', occurrence.attempt,
        private.duty_actor_membership(p_society_id),
        'Automatic cover is unavailable'
      );
      held_count := held_count + 1;
    END IF;
  END LOOP;

  RETURN pg_catalog.jsonb_build_object(
    'changed', changed_count,
    'held', held_count
  );
END;
$$;

REVOKE ALL ON FUNCTION private.duty_actor_membership(uuid)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.duty_actor_is_worker(
  public.duty_occurrences, uuid
) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.duty_actor_membership(uuid)
  TO service_role;
GRANT EXECUTE ON FUNCTION private.duty_actor_is_worker(
  public.duty_occurrences, uuid
) TO service_role;

REVOKE ALL ON FUNCTION public.duties_change(
  uuid, uuid, text, text, date, uuid, uuid, integer, text, boolean
) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.duties_cover_refresh(uuid)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.duties_change(
  uuid, uuid, text, text, date, uuid, uuid, integer, text, boolean
) TO authenticated;
GRANT EXECUTE ON FUNCTION public.duties_cover_refresh(uuid)
  TO authenticated, service_role;
