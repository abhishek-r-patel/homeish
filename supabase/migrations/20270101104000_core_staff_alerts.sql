-- P71A personal Staff push topics, deduplicated notices, daily catch-up and retention.
CREATE TABLE public.notification_topic_preferences (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  society_id uuid NOT NULL REFERENCES public.societies (id) ON DELETE RESTRICT,
  user_id uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  topic text NOT NULL,
  push_enabled boolean NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT notification_topic_preferences_membership_fkey
    FOREIGN KEY (society_id, user_id)
    REFERENCES public.memberships (society_id, user_id) ON DELETE CASCADE,
  CONSTRAINT notification_topic_preferences_topic_check
    CHECK (
      topic IN (
        'staff_helper_access', 'staff_helper_visit',
        'staff_verification_review', 'staff_rota_cover',
        'staff_attendance_review'
      )
    ),
  CONSTRAINT notification_topic_preferences_unique
    UNIQUE (society_id, user_id, topic)
);
CREATE INDEX notification_topic_preferences_society_user_idx
  ON public.notification_topic_preferences (society_id, user_id, topic);

CREATE TABLE public.staff_notice_keys (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  society_id uuid NOT NULL REFERENCES public.societies (id) ON DELETE RESTRICT,
  recipient_id uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  source_type text NOT NULL,
  source_id text NOT NULL,
  topic text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT staff_notice_keys_text_check
    CHECK (
      char_length(source_type) BETWEEN 1 AND 80
      AND char_length(source_id) BETWEEN 1 AND 128
      AND char_length(topic) BETWEEN 1 AND 80
    ),
  CONSTRAINT staff_notice_keys_unique
    UNIQUE (society_id, recipient_id, source_type, source_id, topic)
);
CREATE INDEX staff_notice_keys_society_date_idx
  ON public.staff_notice_keys (society_id, created_at DESC);

ALTER TABLE public.notification_topic_preferences ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.staff_notice_keys ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.notification_topic_preferences, public.staff_notice_keys
  FROM PUBLIC, anon, authenticated, service_role;
CREATE POLICY notification_topic_preferences_no_direct_access
  ON public.notification_topic_preferences FOR ALL TO authenticated
  USING (false) WITH CHECK (false);
CREATE POLICY staff_notice_keys_no_direct_access
  ON public.staff_notice_keys FOR ALL TO authenticated
  USING (false) WITH CHECK (false);

ALTER TABLE public.staff_month_versions
  ADD COLUMN anonymous_totals jsonb;

CREATE OR REPLACE FUNCTION private.staff_topic_defaults(p_role text, p_topic text)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
SET search_path = ''
AS $$
  SELECT CASE
    WHEN p_role = 'resident' THEN p_topic IN ('staff_helper_access', 'staff_helper_visit')
    ELSE false
  END
$$;
REVOKE ALL ON FUNCTION private.staff_topic_defaults(text, text)
  FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION private.staff_topic_for_type(p_type text)
RETURNS text
LANGUAGE sql
IMMUTABLE
SET search_path = ''
AS $$
  SELECT CASE
    WHEN p_type IN ('staff_helper_change', 'staff_helper_pause', 'staff_helper_end')
      THEN 'staff_helper_access'
    WHEN p_type IN ('staff_helper_arrival', 'staff_helper_exit')
      THEN 'staff_helper_visit'
    WHEN p_type = 'staff_verification_due' THEN 'staff_verification_review'
    WHEN p_type IN ('staff_rota_change', 'staff_cover_change', 'staff_coverage_shortage')
      THEN 'staff_rota_cover'
    WHEN p_type IN ('staff_attendance_dispute', 'staff_attendance_review')
      THEN 'staff_attendance_review'
  END
$$;
REVOKE ALL ON FUNCTION private.staff_topic_for_type(text)
  FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.notifications_staff_topics(
  p_society_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE roles text[];
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication is required.' USING ERRCODE = '42501';
  END IF;
  SELECT membership.roles INTO roles
  FROM public.memberships AS membership
  WHERE membership.society_id = p_society_id
    AND membership.user_id = auth.uid()
    AND membership.status = 'active';
  IF NOT FOUND THEN RAISE EXCEPTION 'Current society access is required.' USING ERRCODE = '42501'; END IF;
  RETURN COALESCE((
    SELECT jsonb_agg(jsonb_build_object(
      'topic', topic.value,
      'push_enabled', COALESCE(preference.push_enabled, private.staff_topic_defaults(
        CASE WHEN 'resident' = ANY(roles) THEN 'resident' ELSE 'internal' END,
        topic.value
      ))
    ) ORDER BY topic.position)
    FROM (
      VALUES
        ('staff_helper_access', 1),
        ('staff_helper_visit', 2),
        ('staff_verification_review', 3),
        ('staff_rota_cover', 4),
        ('staff_attendance_review', 5)
    ) AS topic(value, position)
    LEFT JOIN public.notification_topic_preferences AS preference
      ON preference.society_id = p_society_id
     AND preference.user_id = auth.uid()
     AND preference.topic = topic.value
    WHERE topic.value IN (
      'staff_helper_access', 'staff_helper_visit'
    ) AND 'resident' = ANY(roles)
      OR topic.value IN (
        'staff_verification_review', 'staff_rota_cover', 'staff_attendance_review'
      ) AND roles && ARRAY['admin', 'committee', 'hk_supervisor']::text[]
  ), '[]'::jsonb);
END;
$$;
REVOKE ALL ON FUNCTION public.notifications_staff_topics(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.notifications_staff_topics(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.notifications_set_staff_push(
  p_society_id uuid,
  p_topic text,
  p_enabled boolean,
  p_request_id text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE permitted_topics jsonb;
BEGIN
  permitted_topics := public.notifications_staff_topics(p_society_id);
  IF NOT EXISTS (
    SELECT 1 FROM jsonb_array_elements(permitted_topics) AS item
    WHERE item->>'topic' = p_topic
  ) THEN RAISE EXCEPTION 'The Staff alert topic is not available.' USING ERRCODE = '42501'; END IF;
  INSERT INTO public.notification_topic_preferences (
    society_id, user_id, topic, push_enabled
  ) VALUES (p_society_id, auth.uid(), p_topic, p_enabled)
  ON CONFLICT (society_id, user_id, topic) DO UPDATE
    SET push_enabled = EXCLUDED.push_enabled, updated_at = now();
END;
$$;
REVOKE ALL ON FUNCTION public.notifications_set_staff_push(uuid, text, boolean, text)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.notifications_set_staff_push(uuid, text, boolean, text)
  TO authenticated;

CREATE OR REPLACE FUNCTION public.notifications_reset_staff_push(
  p_society_id uuid,
  p_request_id text
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE deleted integer;
BEGIN
  PERFORM public.notifications_staff_topics(p_society_id);
  DELETE FROM public.notification_topic_preferences
  WHERE society_id = p_society_id AND user_id = auth.uid()
    AND topic LIKE 'staff_%';
  GET DIAGNOSTICS deleted = ROW_COUNT;
  RETURN deleted;
END;
$$;
REVOKE ALL ON FUNCTION public.notifications_reset_staff_push(uuid, text)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.notifications_reset_staff_push(uuid, text)
  TO authenticated;

CREATE OR REPLACE FUNCTION public.staff_push_allowed(
  p_notification_id uuid
)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE notification public.notifications; mapped_topic text; roles text[]; preference boolean;
BEGIN
  SELECT * INTO notification FROM public.notifications WHERE id = p_notification_id;
  IF NOT FOUND THEN RETURN false; END IF;
  mapped_topic := private.staff_topic_for_type(notification.type);
  IF mapped_topic IS NULL THEN RETURN true; END IF;
  IF NOT private.module_enabled(notification.society_id, 'staff') THEN RETURN false; END IF;
  SELECT membership.roles INTO roles
  FROM public.memberships AS membership
  WHERE membership.society_id = notification.society_id
    AND membership.user_id = notification.user_id
    AND membership.status = 'active';
  IF NOT FOUND THEN RETURN false; END IF;
  SELECT push_enabled INTO preference
  FROM public.notification_topic_preferences
  WHERE society_id = notification.society_id
    AND user_id = notification.user_id
    AND notification_topic_preferences.topic = mapped_topic;
  RETURN COALESCE(preference, private.staff_topic_defaults(
    CASE WHEN 'resident' = ANY(roles) THEN 'resident' ELSE 'internal' END,
    mapped_topic
  ));
END;
$$;
REVOKE ALL ON FUNCTION public.staff_push_allowed(uuid)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.staff_push_allowed(uuid) TO service_role;

CREATE OR REPLACE FUNCTION private.staff_notice_once(
  p_society_id uuid,
  p_recipient_id uuid,
  p_type text,
  p_title text,
  p_body text,
  p_source_type text,
  p_source_id text,
  p_request_id text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE new_id uuid; topic text := private.staff_topic_for_type(p_type);
BEGIN
  p_request_id := COALESCE(
    NULLIF(current_setting('app.staff_request_id', true), ''),
    p_request_id
  );
  IF topic IS NULL THEN RETURN NULL; END IF;
  INSERT INTO public.staff_notice_keys (
    society_id, recipient_id, source_type, source_id, topic
  ) VALUES (
    p_society_id, p_recipient_id, p_source_type, p_source_id, topic
  ) ON CONFLICT DO NOTHING
  RETURNING id INTO new_id;
  IF new_id IS NULL THEN RETURN NULL; END IF;
  RETURN private.create_notification(
    p_society_id, p_recipient_id, p_type, p_title, p_body,
    CASE
      WHEN topic IN ('staff_helper_access', 'staff_helper_visit') THEN 'staff_arrangement'
      ELSE NULL
    END,
    CASE
      WHEN topic IN ('staff_helper_access', 'staff_helper_visit')
        AND p_source_id ~* '^[0-9a-f-]{36}$'
        THEN p_source_id::uuid
      ELSE NULL
    END,
    p_request_id
  );
END;
$$;
REVOKE ALL ON FUNCTION private.staff_notice_once(
  uuid, uuid, text, text, text, text, text, text
) FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION private.staff_period_notify()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE event_type text; label text;
BEGIN
  event_type := CASE
    WHEN TG_OP = 'INSERT' THEN 'staff_helper_change'
    WHEN NEW.status = 'paused' THEN 'staff_helper_pause'
    WHEN NEW.status = 'ended' THEN 'staff_helper_end'
    ELSE 'staff_helper_change'
  END;
  label := CASE event_type
    WHEN 'staff_helper_pause' THEN 'Helper access paused'
    WHEN 'staff_helper_end' THEN 'Helper access ended'
    ELSE 'Helper arrangement updated'
  END;
  PERFORM private.staff_notice_once(
    NEW.society_id, original.user_id, event_type, label,
    'Open Staff to review the current household arrangement.',
    'period', NEW.id::text || ':' || NEW.version::text, NEW.id::text
  )
  FROM public.staff_period_occupants AS original
  WHERE original.society_id = NEW.society_id
    AND original.period_id = NEW.id
    AND original.revoked_at IS NULL;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION private.staff_period_notify()
  FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER staff_period_notify_change
  AFTER INSERT OR UPDATE OF status, start_date, end_date, weekdays, starts_at, ends_at
  ON public.staff_unit_periods
  FOR EACH ROW EXECUTE FUNCTION private.staff_period_notify();

CREATE OR REPLACE FUNCTION private.staff_pause_notify()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  PERFORM private.staff_notice_once(
    NEW.society_id, original.user_id, 'staff_helper_pause',
    'Helper access paused',
    'Open Staff to review the pause dates for this flat.',
    'period_pause', NEW.id::text, NEW.period_id::text
  )
  FROM public.staff_period_occupants AS original
  WHERE original.society_id = NEW.society_id
    AND original.period_id = NEW.period_id
    AND original.revoked_at IS NULL;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION private.staff_pause_notify()
  FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER staff_period_pause_notify
  AFTER INSERT ON public.staff_period_pauses
  FOR EACH ROW EXECUTE FUNCTION private.staff_pause_notify();

CREATE OR REPLACE FUNCTION private.staff_visit_notify()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE attendance public.staff_attendance; is_exit boolean := false;
BEGIN
  SELECT * INTO attendance
  FROM public.staff_attendance
  WHERE society_id = NEW.society_id AND id = NEW.attendance_id;
  PERFORM private.staff_notice_once(
    audience.society_id, audience.user_id, 'staff_helper_arrival',
    'Your registered helper entered the society',
    'Open Staff for the gate entry details.',
    'attendance', attendance.id::text || ':arrival', attendance.id::text
  )
  FROM public.staff_visit_audiences AS audience
  WHERE audience.society_id = NEW.society_id
    AND audience.attendance_id = NEW.attendance_id;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION private.staff_visit_notify()
  FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER staff_visit_notify_audience
  AFTER INSERT ON public.staff_visit_audiences
  FOR EACH ROW EXECUTE FUNCTION private.staff_visit_notify();

CREATE OR REPLACE FUNCTION private.staff_exit_notify()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  PERFORM private.staff_notice_once(
    audience.society_id, audience.user_id, 'staff_helper_exit',
    'Your registered helper exited the society',
    'Open Staff for the gate exit details.',
    'attendance', NEW.id::text || ':exit', NEW.id::text
  )
  FROM public.staff_visit_audiences AS audience
  JOIN public.memberships AS membership
    ON membership.society_id = audience.society_id
   AND membership.id = audience.membership_id
   AND membership.status = 'active'
  JOIN public.unit_occupants AS occupant
    ON occupant.society_id = membership.society_id
   AND occupant.membership_id = membership.id
   AND occupant.status = 'active'
  JOIN public.staff_unit_periods AS period
    ON period.society_id = audience.society_id
   AND period.id = audience.period_id
   AND period.unit_id = occupant.unit_id
  WHERE audience.society_id = NEW.society_id
    AND audience.attendance_id = NEW.id
    AND audience.checkout_eligible;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION private.staff_exit_notify()
  FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER staff_attendance_notify_exit
  AFTER UPDATE OF checked_out_at ON public.staff_attendance
  FOR EACH ROW
  WHEN (OLD.checked_out_at IS NULL AND NEW.checked_out_at IS NOT NULL)
  EXECUTE FUNCTION private.staff_exit_notify();

CREATE OR REPLACE FUNCTION private.staff_rota_notify()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  PERFORM private.staff_notice_once(
    NEW.society_id, membership.user_id, 'staff_rota_change',
    'Staff rota changed',
    'Review the published week and any coverage warnings.',
    'rota_version', NEW.id::text, NEW.id::text
  )
  FROM public.memberships AS membership
  WHERE membership.society_id = NEW.society_id
    AND membership.status = 'active'
    AND (
      membership.roles @> ARRAY['admin']::text[]
      OR membership.roles @> ARRAY['hk_supervisor']::text[]
        AND EXISTS (
          SELECT 1 FROM public.staff_delegations AS delegation
          WHERE delegation.society_id = NEW.society_id
            AND delegation.membership_id = membership.id
            AND delegation.active
            AND (delegation.scope = 'all' OR NEW.team_id = ANY(delegation.team_ids))
        )
    );
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION private.staff_rota_notify()
  FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER staff_rota_notify_published
  AFTER INSERT ON public.staff_rota_versions
  FOR EACH ROW WHEN (NEW.state = 'published')
  EXECUTE FUNCTION private.staff_rota_notify();

CREATE OR REPLACE FUNCTION private.staff_cover_notify()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE shift_row public.staff_shifts;
BEGIN
  SELECT * INTO shift_row
  FROM public.staff_shifts
  WHERE society_id = NEW.society_id AND id = NEW.original_shift_id;
  PERFORM private.staff_notice_once(
    NEW.society_id, membership.user_id, 'staff_cover_change',
    CASE NEW.state WHEN 'confirmed' THEN 'Staff cover confirmed' ELSE 'Staff cover proposed' END,
    'Open the scoped Staff rota for the exact interval.',
    'staff_cover', NEW.id::text || ':' || NEW.state, NEW.id::text
  )
  FROM public.memberships AS membership
  WHERE membership.society_id = NEW.society_id
    AND membership.status = 'active'
    AND (
      membership.roles @> ARRAY['admin']::text[]
      OR membership.roles @> ARRAY['hk_supervisor']::text[]
        AND EXISTS (
          SELECT 1 FROM public.staff_delegations AS delegation
          WHERE delegation.society_id = NEW.society_id
            AND delegation.membership_id = membership.id
            AND delegation.active
            AND (delegation.scope = 'all' OR shift_row.team_id = ANY(delegation.team_ids))
        )
    );
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION private.staff_cover_notify()
  FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER staff_cover_notify_change
  AFTER INSERT OR UPDATE OF state ON public.staff_cover_links
  FOR EACH ROW EXECUTE FUNCTION private.staff_cover_notify();

CREATE OR REPLACE FUNCTION private.staff_dispute_notify()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE shift_row public.staff_shifts;
BEGIN
  SELECT shift.* INTO shift_row
  FROM public.staff_shift_marks AS mark
  JOIN public.staff_shifts AS shift
    ON shift.society_id = mark.society_id AND shift.id = mark.shift_id
  WHERE mark.society_id = NEW.society_id AND mark.id = NEW.shift_mark_id;
  PERFORM private.staff_notice_once(
    NEW.society_id, membership.user_id, 'staff_attendance_dispute',
    'Staff attendance discrepancy needs review',
    'Open the private scoped attendance review.',
    'attendance_query', NEW.id::text, NEW.id::text
  )
  FROM public.memberships AS membership
  WHERE membership.society_id = NEW.society_id
    AND membership.status = 'active'
    AND membership.roles @> ARRAY['admin']::text[];
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION private.staff_dispute_notify()
  FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER staff_dispute_notify_open
  AFTER INSERT ON public.staff_attendance_queries
  FOR EACH ROW EXECUTE FUNCTION private.staff_dispute_notify();

CREATE OR REPLACE FUNCTION private.staff_departing_occupant()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  UPDATE public.staff_period_occupants AS original
  SET revoked_at = now()
  FROM public.staff_unit_periods AS period
  WHERE original.society_id = NEW.society_id
    AND original.period_id = period.id
    AND period.unit_id = NEW.unit_id
    AND original.membership_id = NEW.membership_id
    AND original.revoked_at IS NULL;
  UPDATE public.staff_unit_periods AS period
  SET status = 'ended', end_date = LEAST(
      COALESCE(period.end_date, private.staff_local_date(period.society_id)),
      private.staff_local_date(period.society_id)
    ), ended_at = now(), updated_at = now(), version = version + 1
  WHERE period.society_id = NEW.society_id
    AND period.unit_id = NEW.unit_id
    AND period.status <> 'ended'
    AND NOT EXISTS (
      SELECT 1
      FROM public.staff_period_occupants AS original
      JOIN public.unit_occupants AS occupant
        ON occupant.society_id = original.society_id
       AND occupant.membership_id = original.membership_id
       AND occupant.unit_id = period.unit_id
       AND occupant.status = 'active'
      JOIN public.memberships AS membership
        ON membership.society_id = original.society_id
       AND membership.id = original.membership_id
       AND membership.status = 'active'
      WHERE original.society_id = period.society_id
        AND original.period_id = period.id
        AND original.revoked_at IS NULL
    );
  PERFORM private.staff_notice_once(
    period.society_id, membership.user_id, 'staff_helper_end',
    'Register household help again',
    'The earlier residents have left. The remaining household can register active help afresh.',
    'period_turnover', period.id::text || ':' || membership.id::text,
    period.id::text
  )
  FROM public.staff_unit_periods AS period
  JOIN public.unit_occupants AS occupant
    ON occupant.society_id = period.society_id
   AND occupant.unit_id = period.unit_id
   AND occupant.status = 'active'
  JOIN public.memberships AS membership
    ON membership.society_id = occupant.society_id
   AND membership.id = occupant.membership_id
   AND membership.status = 'active'
  WHERE period.society_id = NEW.society_id
    AND period.unit_id = NEW.unit_id
    AND period.status = 'ended'
    AND period.ended_at >= now() - interval '1 minute'
    AND NOT EXISTS (
      SELECT 1 FROM public.staff_period_occupants AS original
      WHERE original.society_id = period.society_id
        AND original.period_id = period.id
        AND original.membership_id = membership.id
    );
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION private.staff_departing_occupant()
  FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER staff_departing_occupant
  AFTER UPDATE OF status, unit_id, membership_id ON public.unit_occupants
  FOR EACH ROW
  WHEN (OLD IS DISTINCT FROM NEW AND NEW.status <> 'active')
  EXECUTE FUNCTION private.staff_departing_occupant();

CREATE OR REPLACE FUNCTION public.staff_daily_task(
  p_society_id uuid,
  p_period_key date
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  shifts_added integer := 0;
  reminders integer := 0;
  expired_periods integer := 0;
  deleted_records integer := 0;
  row_count integer;
  notice_id uuid;
  shortage jsonb;
BEGIN
  IF private.module_enabled(p_society_id, 'staff') THEN
    shifts_added := public.staff_materialize_schedule(
      p_society_id,
      date_trunc('week', private.staff_local_date(p_society_id))::date + 34
    );
    UPDATE public.staff_unit_periods
    SET status = 'ended', ended_at = now(), updated_at = now(), version = version + 1
    WHERE society_id = p_society_id AND status <> 'ended'
      AND end_date IS NOT NULL AND end_date < private.staff_local_date(p_society_id);
    GET DIAGNOSTICS expired_periods = ROW_COUNT;
    FOR notice_id IN
      SELECT private.staff_notice_once(
        review.society_id, membership.user_id, 'staff_verification_due',
        'Staff verification review due',
        'Review the registered helper and set the next review date.',
        'verification', review.staff_id::text || ':' || review.next_review_on::text,
        'staff-daily-' || p_period_key::text
      )
      FROM public.staff_verification_reviews AS review
      JOIN public.memberships AS membership
        ON membership.society_id = review.society_id
       AND membership.status = 'active'
       AND membership.roles @> ARRAY['admin']::text[]
      WHERE review.society_id = p_society_id
        AND review.next_review_on < private.staff_local_date(p_society_id)
        AND NOT EXISTS (
          SELECT 1 FROM public.staff_verification_reviews AS newer
          WHERE newer.society_id = review.society_id
            AND newer.staff_id = review.staff_id
            AND (newer.reviewed_on, newer.created_at) > (review.reviewed_on, review.created_at)
        )
    LOOP
      IF notice_id IS NOT NULL THEN reminders := reminders + 1; END IF;
    END LOOP;
    FOR shortage IN
      SELECT value
      FROM jsonb_array_elements((
        public.staff_coverage(
          p_society_id,
          p_period_key::timestamp,
          (p_period_key + 1)::timestamp
        )->'segments'
      )) AS value
    LOOP
      FOR notice_id IN
        SELECT private.staff_notice_once(
          p_society_id, membership.user_id, 'staff_coverage_shortage',
          'Staff coverage has an uncovered period',
          'Open Staff to review the exact interval and configured minimum.',
          'coverage',
          p_period_key::text || ':' || (shortage->>'team_id') || ':' ||
            (shortage->>'starts_at'),
          'staff-daily-' || p_period_key::text
        )
        FROM public.memberships AS membership
        WHERE membership.society_id = p_society_id
          AND membership.status = 'active'
          AND membership.roles @> ARRAY['admin']::text[]
      LOOP
        IF notice_id IS NOT NULL THEN reminders := reminders + 1; END IF;
      END LOOP;
    END LOOP;
  END IF;
  DELETE FROM public.staff_gate_queries
  WHERE society_id = p_society_id
    AND status = 'resolved'
    AND resolved_at < p_period_key::timestamp - interval '1 year';
  GET DIAGNOSTICS row_count = ROW_COUNT;
  deleted_records := deleted_records + row_count;
  DELETE FROM public.staff_service_days
  WHERE society_id = p_society_id
    AND service_date < p_period_key - 365;
  GET DIAGNOSTICS row_count = ROW_COUNT;
  deleted_records := deleted_records + row_count;
  DELETE FROM public.staff_visit_audiences AS audience
  USING public.staff_attendance AS attendance
  WHERE audience.society_id = attendance.society_id
    AND audience.attendance_id = attendance.id
    AND audience.society_id = p_society_id
    AND attendance.checked_out_at < p_period_key::timestamp - interval '1 year';
  DELETE FROM public.staff_attendance
  WHERE society_id = p_society_id
    AND checked_out_at < p_period_key::timestamp - interval '1 year';
  GET DIAGNOSTICS row_count = ROW_COUNT;
  deleted_records := deleted_records + row_count;
  DELETE FROM public.staff_period_occupants
  WHERE society_id = p_society_id
    AND period_id IN (
      SELECT id FROM public.staff_unit_periods
      WHERE society_id = p_society_id AND status = 'ended'
        AND ended_at < p_period_key::timestamp - interval '1 year'
    );
  DELETE FROM public.staff_period_pauses
  WHERE society_id = p_society_id
    AND period_id IN (
      SELECT id FROM public.staff_unit_periods
      WHERE society_id = p_society_id AND status = 'ended'
        AND ended_at < p_period_key::timestamp - interval '1 year'
    );
  DELETE FROM public.staff_unit_periods
  WHERE society_id = p_society_id AND status = 'ended'
    AND ended_at < p_period_key::timestamp - interval '1 year';
  GET DIAGNOSTICS row_count = ROW_COUNT;
  deleted_records := deleted_records + row_count;
  UPDATE public.staff_month_versions
  SET anonymous_totals = jsonb_build_object(
    'present_shifts', (
      SELECT count(*) FROM public.staff_statement_lines AS line
      WHERE line.month_version_id = staff_month_versions.id AND line.status = 'present'
    ),
    'staff_count', (
      SELECT count(DISTINCT line.staff_id) FROM public.staff_statement_lines AS line
      WHERE line.month_version_id = staff_month_versions.id
    )
  )
  WHERE society_id = p_society_id
    AND status <> 'draft'
    AND signed_at < p_period_key::timestamp - interval '2 years'
    AND anonymous_totals IS NULL;
  PERFORM pg_catalog.set_config('app.staff_retention', 'true', true);
  DELETE FROM public.staff_shift_changes AS change
  USING public.staff_statement_lines AS line
  JOIN public.staff_month_versions AS version
    ON version.society_id = line.society_id AND version.id = line.month_version_id
  WHERE change.society_id = line.society_id
    AND change.shift_mark_id IN (
      SELECT mark.id FROM public.staff_shift_marks AS mark
      WHERE mark.society_id = line.society_id AND mark.shift_id = line.shift_id
    )
    AND line.society_id = p_society_id
    AND version.signed_at < p_period_key::timestamp - interval '2 years';
  DELETE FROM public.staff_statement_lines
  USING public.staff_month_versions AS version
  WHERE staff_statement_lines.society_id = version.society_id
    AND staff_statement_lines.month_version_id = version.id
    AND version.society_id = p_society_id
    AND version.signed_at < p_period_key::timestamp - interval '2 years';
  RETURN jsonb_build_object(
    'shiftsAdded', shifts_added,
    'reminders', reminders,
    'expiredPeriods', expired_periods,
    'recordsDeleted', deleted_records
  );
END;
$$;
REVOKE ALL ON FUNCTION public.staff_daily_task(uuid, date)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.staff_daily_task(uuid, date) TO service_role;
