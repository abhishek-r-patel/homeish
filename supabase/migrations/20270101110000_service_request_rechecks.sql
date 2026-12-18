-- P71B repeatable Service Request inspections, issue identity and alert settings.
ALTER TABLE public.service_request_inspection_points
  ADD COLUMN area_id uuid,
  ADD COLUMN expected_time time,
  ADD COLUMN self_recheck_allowed boolean NOT NULL DEFAULT false,
  ADD COLUMN version integer NOT NULL DEFAULT 1;

ALTER TABLE public.service_request_inspection_points
  ADD CONSTRAINT service_request_inspection_points_area_fkey
    FOREIGN KEY (society_id, area_id)
    REFERENCES public.core_work_areas (society_id, id) ON DELETE SET NULL,
  ADD CONSTRAINT service_request_inspection_points_version_check
    CHECK (version > 0);

ALTER TABLE public.service_request_round_checks
  ADD COLUMN issue_id uuid;

ALTER TABLE public.service_request_round_checks
  ADD CONSTRAINT service_request_round_checks_society_id_id_key
    UNIQUE (society_id, id);

CREATE TABLE public.service_request_round_issues (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  society_id uuid NOT NULL REFERENCES public.societies (id) ON DELETE RESTRICT,
  point_id uuid NOT NULL,
  root_check_id uuid NOT NULL,
  status text NOT NULL DEFAULT 'open',
  opened_at timestamptz NOT NULL DEFAULT now(),
  resolved_at timestamptz,
  version integer NOT NULL DEFAULT 1,
  CONSTRAINT service_request_round_issues_point_fkey
    FOREIGN KEY (society_id, point_id)
    REFERENCES public.service_request_inspection_points (society_id, id)
    ON DELETE RESTRICT,
  CONSTRAINT service_request_round_issues_root_fkey
    FOREIGN KEY (society_id, root_check_id)
    REFERENCES public.service_request_round_checks (society_id, id)
    ON DELETE RESTRICT,
  CONSTRAINT service_request_round_issues_root_key
    UNIQUE (society_id, root_check_id),
  CONSTRAINT service_request_round_issues_society_id_id_key
    UNIQUE (society_id, id),
  CONSTRAINT service_request_round_issues_status_check
    CHECK (
      status IN ('open', 'resolved')
      AND ((status = 'open' AND resolved_at IS NULL)
        OR (status = 'resolved' AND resolved_at IS NOT NULL))
    ),
  CONSTRAINT service_request_round_issues_version_check CHECK (version > 0)
);

ALTER TABLE public.service_request_round_checks
  ADD CONSTRAINT service_request_round_checks_issue_fkey
    FOREIGN KEY (issue_id)
    REFERENCES public.service_request_round_issues (id)
    ON DELETE SET NULL,
  ADD CONSTRAINT service_request_round_checks_issue_result_check
    CHECK (result = 'issue' OR issue_id IS NULL);

CREATE INDEX service_request_round_issues_open_idx
  ON public.service_request_round_issues (society_id, point_id, status, opened_at);

CREATE TABLE public.service_request_rechecks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  society_id uuid NOT NULL REFERENCES public.societies (id) ON DELETE RESTRICT,
  issue_id uuid NOT NULL,
  sequence integer NOT NULL DEFAULT 1,
  result text NOT NULL DEFAULT 'pending',
  fixer_membership_id uuid,
  fixer_roster_id uuid,
  fixer_description text,
  checker_id uuid REFERENCES public.profiles (id) ON DELETE RESTRICT,
  checker_membership_id uuid,
  checker_roster_id uuid,
  independence_mode text NOT NULL DEFAULT 'independent',
  independence_confirmed boolean NOT NULL DEFAULT false,
  reason text,
  due_at timestamptz,
  checked_at timestamptz,
  duty_occurrence_id uuid,
  duty_attempt integer,
  client_request_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT service_request_rechecks_issue_fkey
    FOREIGN KEY (society_id, issue_id)
    REFERENCES public.service_request_round_issues (society_id, id)
    ON DELETE RESTRICT,
  CONSTRAINT service_request_rechecks_fixer_membership_fkey
    FOREIGN KEY (society_id, fixer_membership_id)
    REFERENCES public.memberships (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT service_request_rechecks_fixer_roster_fkey
    FOREIGN KEY (society_id, fixer_roster_id)
    REFERENCES public.guard_roster (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT service_request_rechecks_checker_membership_fkey
    FOREIGN KEY (society_id, checker_membership_id)
    REFERENCES public.memberships (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT service_request_rechecks_checker_roster_fkey
    FOREIGN KEY (society_id, checker_roster_id)
    REFERENCES public.guard_roster (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT service_request_rechecks_duty_fkey
    FOREIGN KEY (society_id, duty_occurrence_id)
    REFERENCES public.duty_occurrences (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT service_request_rechecks_result_check
    CHECK (result IN ('pending', 'pass', 'fail')),
  CONSTRAINT service_request_rechecks_sequence_check CHECK (sequence > 0),
  CONSTRAINT service_request_rechecks_independence_check
    CHECK (independence_mode IN ('independent', 'self')),
  CONSTRAINT service_request_rechecks_fixer_choice_check
    CHECK (
      num_nonnulls(
        fixer_membership_id, fixer_roster_id, fixer_description
      ) <= 1
    ),
  CONSTRAINT service_request_rechecks_checker_choice_check
    CHECK (
      (checker_id IS NULL AND checker_membership_id IS NULL
        AND checker_roster_id IS NULL)
      OR num_nonnulls(checker_membership_id, checker_roster_id) = 1
    ),
  CONSTRAINT service_request_rechecks_state_check
    CHECK (
      (result = 'pending' AND checked_at IS NULL AND reason IS NULL)
      OR (result IN ('pass', 'fail') AND checked_at IS NOT NULL
        AND checker_id IS NOT NULL
        AND reason IS NOT NULL
        AND char_length(btrim(reason)) BETWEEN 1 AND 500)
    ),
  CONSTRAINT service_request_rechecks_client_key
    UNIQUE (society_id, checker_id, client_request_id),
  CONSTRAINT service_request_rechecks_attempt_key
    UNIQUE (society_id, duty_occurrence_id, duty_attempt)
);

CREATE INDEX service_request_rechecks_issue_idx
  ON public.service_request_rechecks (society_id, issue_id, sequence);
CREATE INDEX service_request_rechecks_pending_idx
  ON public.service_request_rechecks (society_id, result, due_at)
  WHERE result = 'pending';
CREATE INDEX service_request_rechecks_checker_idx
  ON public.service_request_rechecks (checker_id) WHERE checker_id IS NOT NULL;

ALTER TABLE public.service_request_round_issues ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.service_request_rechecks ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.service_request_round_issues,
  public.service_request_rechecks
  FROM PUBLIC, anon, authenticated, service_role;
CREATE POLICY service_request_round_issues_no_direct_access
  ON public.service_request_round_issues
  FOR ALL TO authenticated USING (false) WITH CHECK (false);
CREATE POLICY service_request_rechecks_no_direct_access
  ON public.service_request_rechecks
  FOR ALL TO authenticated USING (false) WITH CHECK (false);

INSERT INTO public.service_request_round_issues (
  id, society_id, point_id, root_check_id, opened_at
)
SELECT
  round_check.id, round_check.society_id, round_check.point_id,
  round_check.id, round_check.created_at
FROM public.service_request_round_checks AS round_check
WHERE round_check.result = 'issue'
ON CONFLICT DO NOTHING;

UPDATE public.service_request_round_checks
SET issue_id = id
WHERE result = 'issue' AND issue_id IS NULL;

CREATE OR REPLACE FUNCTION private.service_request_round_issue_create()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NEW.result <> 'issue' OR NEW.issue_id IS NOT NULL THEN
    RETURN NEW;
  END IF;
  INSERT INTO public.service_request_round_issues (
    id, society_id, point_id, root_check_id, opened_at
  ) VALUES (
    NEW.id, NEW.society_id, NEW.point_id, NEW.id, NEW.created_at
  );
  UPDATE public.service_request_round_checks
  SET issue_id = NEW.id
  WHERE society_id = NEW.society_id AND id = NEW.id;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION private.service_request_round_issue_create()
  FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER service_request_round_issue_create
  AFTER INSERT ON public.service_request_round_checks
  FOR EACH ROW EXECUTE FUNCTION private.service_request_round_issue_create();

ALTER TABLE public.notification_topic_preferences
  DROP CONSTRAINT notification_topic_preferences_topic_check;
ALTER TABLE public.notification_topic_preferences
  ADD CONSTRAINT notification_topic_preferences_topic_check
    CHECK (
      topic IN (
        'staff_helper_access', 'staff_helper_visit',
        'staff_verification_review', 'staff_rota_cover',
        'staff_attendance_review', 'inspection_recheck'
      )
    );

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
    WHEN p_type IN (
      'inspection_issue', 'inspection_missed', 'inspection_recheck_due',
      'inspection_recheck_failed', 'inspection_recheck_passed'
    ) THEN 'inspection_recheck'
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
  SELECT membership.roles
  INTO roles
  FROM public.memberships AS membership
  WHERE membership.society_id = p_society_id
    AND membership.user_id = auth.uid()
    AND membership.status = 'active';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Current society access is required.'
      USING ERRCODE = '42501';
  END IF;
  RETURN COALESCE((
    SELECT pg_catalog.jsonb_agg(
      pg_catalog.jsonb_build_object(
        'topic', topic.value,
        'push_enabled', COALESCE(
          preference.push_enabled,
          private.staff_topic_defaults(
            CASE WHEN 'resident' = ANY(roles) THEN 'resident' ELSE 'internal' END,
            topic.value
          )
        )
      ) ORDER BY topic.position
    )
    FROM (
      VALUES
        ('staff_helper_access', 1),
        ('staff_helper_visit', 2),
        ('staff_verification_review', 3),
        ('staff_rota_cover', 4),
        ('staff_attendance_review', 5),
        ('inspection_recheck', 6)
    ) AS topic(value, position)
    LEFT JOIN public.notification_topic_preferences AS preference
      ON preference.society_id = p_society_id
      AND preference.user_id = auth.uid()
      AND preference.topic = topic.value
    WHERE (
      topic.value IN ('staff_helper_access', 'staff_helper_visit')
      AND 'resident' = ANY(roles)
      AND private.module_enabled(p_society_id, 'staff')
    ) OR (
      topic.value IN (
        'staff_verification_review', 'staff_rota_cover',
        'staff_attendance_review'
      )
      AND roles && ARRAY['admin', 'committee', 'hk_supervisor']::text[]
      AND private.module_enabled(p_society_id, 'staff')
    ) OR (
      topic.value = 'inspection_recheck'
      AND roles && ARRAY['admin', 'hk_supervisor']::text[]
      AND private.module_enabled(p_society_id, 'service_request')
    )
  ), '[]'::jsonb);
END;
$$;
REVOKE ALL ON FUNCTION public.notifications_staff_topics(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.notifications_staff_topics(uuid) TO authenticated;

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
    AND (topic LIKE 'staff_%' OR topic = 'inspection_recheck');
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
DECLARE
  notification public.notifications;
  mapped_topic text;
  roles text[];
  preference boolean;
BEGIN
  SELECT * INTO notification
  FROM public.notifications
  WHERE id = p_notification_id;
  IF NOT FOUND THEN RETURN false; END IF;
  mapped_topic := private.staff_topic_for_type(notification.type);
  IF mapped_topic IS NULL THEN RETURN true; END IF;
  IF mapped_topic = 'inspection_recheck' THEN
    IF NOT private.module_enabled(notification.society_id, 'service_request')
      THEN RETURN false;
    END IF;
  ELSIF NOT private.module_enabled(notification.society_id, 'staff') THEN
    RETURN false;
  END IF;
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
    AND topic = mapped_topic;
  RETURN COALESCE(
    preference,
    private.staff_topic_defaults(
      CASE WHEN 'resident' = ANY(roles) THEN 'resident' ELSE 'internal' END,
      mapped_topic
    )
  );
END;
$$;
REVOKE ALL ON FUNCTION public.staff_push_allowed(uuid)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.staff_push_allowed(uuid) TO service_role;

CREATE OR REPLACE FUNCTION private.inspection_notice_once(
  p_society_id uuid,
  p_recipient_id uuid,
  p_type text,
  p_title text,
  p_source_id text,
  p_request_id text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  notice_id uuid;
  recipient_roles text[];
BEGIN
  INSERT INTO public.staff_notice_keys (
    society_id, recipient_id, source_type, source_id, topic
  ) VALUES (
    p_society_id, p_recipient_id, p_type, p_source_id, 'inspection_recheck'
  ) ON CONFLICT DO NOTHING
  RETURNING id INTO notice_id;
  IF notice_id IS NULL THEN RETURN NULL; END IF;
  SELECT membership.roles
  INTO recipient_roles
  FROM public.memberships AS membership
  WHERE membership.society_id = p_society_id
    AND membership.user_id = p_recipient_id
    AND membership.status = 'active';
  RETURN private.create_notification(
    p_society_id, p_recipient_id, p_type, p_title,
    'Open Daily Checks for the current status.',
    CASE
      WHEN 'admin' = ANY(recipient_roles) THEN 'inspection_admin'
      WHEN 'hk_supervisor' = ANY(recipient_roles) THEN 'inspection_supervisor'
    END,
    NULL, p_request_id
  );
END;
$$;
REVOKE ALL ON FUNCTION private.inspection_notice_once(
  uuid, uuid, text, text, text, text
) FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION private.service_request_inspection_issue_notify()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  PERFORM private.inspection_notice_once(
    NEW.society_id, membership.user_id, 'inspection_issue',
    'An inspection issue needs follow-up',
    NEW.id::text,
    COALESCE(
      NULLIF(current_setting('app.inspection_request_id', true), ''),
      NEW.id::text
    )
  )
  FROM public.memberships AS membership
  WHERE membership.society_id = NEW.society_id
    AND membership.status = 'active'
    AND membership.roles && ARRAY['admin', 'hk_supervisor']::text[];
  RETURN NEW;
END;
$$;
CREATE TRIGGER service_request_inspection_issue_notify
  AFTER INSERT ON public.service_request_round_issues
  FOR EACH ROW EXECUTE FUNCTION private.service_request_inspection_issue_notify();

CREATE OR REPLACE FUNCTION public.request_inspection_point_save_p71(
  p_society_id uuid,
  p_point_id uuid,
  p_name text,
  p_location_note text,
  p_sort_order integer,
  p_active boolean,
  p_area_id uuid,
  p_expected_time time,
  p_self_recheck_allowed boolean,
  p_expected_version integer,
  p_request_id text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  point public.service_request_inspection_points;
BEGIN
  IF auth.uid() IS NULL
    OR NOT private.has_role(p_society_id, ARRAY['admin']::text[])
    OR NOT private.module_enabled(p_society_id, 'service_request')
    OR NOT private.society_writable(p_society_id) THEN
    RAISE EXCEPTION 'Managing daily check points is not allowed.'
      USING ERRCODE = '42501';
  END IF;
  IF char_length(btrim(COALESCE(p_name, ''))) NOT BETWEEN 1 AND 120
    OR (p_location_note IS NOT NULL AND char_length(btrim(p_location_note)) > 200)
    OR p_sort_order IS NULL OR p_sort_order NOT BETWEEN 0 AND 9999
    OR (p_area_id IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM public.core_work_areas AS area
      WHERE area.society_id = p_society_id
        AND area.id = p_area_id
        AND area.active
    )) THEN
    RAISE EXCEPTION 'The check point details are invalid.'
      USING ERRCODE = '22023';
  END IF;
  IF p_point_id IS NULL THEN
    INSERT INTO public.service_request_inspection_points (
      society_id, name, location_note, sort_order, active, area_id,
      expected_time, self_recheck_allowed, created_by, updated_by
    ) VALUES (
      p_society_id, btrim(p_name), NULLIF(btrim(p_location_note), ''),
      p_sort_order, p_active, p_area_id, p_expected_time,
      p_self_recheck_allowed, auth.uid(), auth.uid()
    ) RETURNING * INTO point;
  ELSE
    SELECT * INTO point
    FROM public.service_request_inspection_points
    WHERE society_id = p_society_id AND id = p_point_id
    FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'The check point was not found.'
        USING ERRCODE = 'P0002';
    END IF;
    IF point.version <> p_expected_version THEN
      RAISE EXCEPTION 'The check point changed. Refresh it first.'
        USING ERRCODE = '40001';
    END IF;
    UPDATE public.service_request_inspection_points
    SET name = btrim(p_name),
        location_note = NULLIF(btrim(p_location_note), ''),
        sort_order = p_sort_order,
        active = p_active,
        area_id = p_area_id,
        expected_time = p_expected_time,
        self_recheck_allowed = p_self_recheck_allowed,
        version = version + 1,
        updated_by = auth.uid()
    WHERE id = point.id
    RETURNING * INTO point;
  END IF;
  INSERT INTO public.audit_logs (
    society_id, actor_id, actor_role, action, entity_type, entity_id,
    "after", request_id
  ) VALUES (
    p_society_id, auth.uid(), 'admin', 'request.inspection_point.save',
    'service_request_inspection_point', point.id::text,
    pg_catalog.jsonb_build_object(
      'name', point.name, 'area_id', point.area_id,
      'expected_time', point.expected_time,
      'self_recheck_allowed', point.self_recheck_allowed,
      'active', point.active, 'version', point.version
    ),
    p_request_id
  );
  RETURN pg_catalog.to_jsonb(point);
END;
$$;
REVOKE ALL ON FUNCTION public.request_inspection_point_save_p71(
  uuid, uuid, text, text, integer, boolean, uuid, time, boolean, integer, text
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.request_inspection_point_save_p71(
  uuid, uuid, text, text, integer, boolean, uuid, time, boolean, integer, text
) TO authenticated;

CREATE OR REPLACE FUNCTION public.request_round_check_record_p71(
  p_society_id uuid,
  p_point_id uuid,
  p_result text,
  p_note text,
  p_action text,
  p_category_id uuid,
  p_priority text,
  p_link_request_id uuid,
  p_client_request_id uuid,
  p_request_trace text,
  p_issue_action text,
  p_root_issue_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  current_user_id uuid := auth.uid();
  point_row public.service_request_inspection_points;
  linked_request uuid;
  issue public.service_request_round_issues;
  check_row public.service_request_round_checks;
BEGIN
  IF current_user_id IS NULL
    OR NOT private.has_role(
      p_society_id, ARRAY['admin', 'hk_supervisor', 'guard']::text[]
    )
    OR NOT private.module_enabled(p_society_id, 'service_request')
    OR NOT private.society_writable(p_society_id) THEN
    RAISE EXCEPTION 'Recording daily checks is not allowed.'
      USING ERRCODE = '42501';
  END IF;
  SELECT * INTO check_row
  FROM public.service_request_round_checks
  WHERE society_id = p_society_id
    AND checked_by = current_user_id
    AND client_request_id = p_client_request_id;
  IF FOUND THEN RETURN pg_catalog.to_jsonb(check_row); END IF;
  IF p_issue_action NOT IN ('new', 'same')
    OR (p_result = 'issue' AND p_issue_action = 'same' AND p_root_issue_id IS NULL)
    OR (p_result = 'ok' AND p_root_issue_id IS NOT NULL) THEN
    RAISE EXCEPTION 'Choose the inspection issue identity.'
      USING ERRCODE = '22023';
  END IF;
  IF p_client_request_id IS NULL
    OR p_result IS NULL OR p_result NOT IN ('ok', 'issue')
    OR p_action IS NULL OR p_action NOT IN ('none', 'raise', 'link')
    OR (p_note IS NOT NULL AND char_length(btrim(p_note)) > 500)
    OR (p_result = 'issue' AND char_length(btrim(COALESCE(p_note, ''))) < 1)
    OR (p_result = 'ok' AND p_action <> 'none')
    OR ((p_action = 'raise') <> (p_category_id IS NOT NULL))
    OR ((p_action = 'link') <> (p_link_request_id IS NOT NULL))
    OR (p_priority IS NOT NULL AND p_action <> 'raise') THEN
    RAISE EXCEPTION 'The check details are invalid.'
      USING ERRCODE = '22023';
  END IF;
  PERFORM pg_catalog.set_config(
    'app.inspection_request_id', p_request_trace, true
  );
  SELECT * INTO point_row
  FROM public.service_request_inspection_points
  WHERE society_id = p_society_id AND id = p_point_id AND active
  FOR SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'The check point was not found.'
      USING ERRCODE = 'P0002';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.service_request_round_checks
    WHERE society_id = p_society_id
      AND point_id = p_point_id
      AND check_date = (now() AT TIME ZONE 'Asia/Kolkata')::date
  ) THEN
    RAISE EXCEPTION 'This point has already been checked today.'
      USING ERRCODE = '23505', HINT = 'invalid_state';
  END IF;
  IF p_action = 'link' THEN
    SELECT request.id INTO linked_request
    FROM public.service_requests AS request
    WHERE request.society_id = p_society_id
      AND request.id = p_link_request_id
      AND request.location_type = 'common_area'
      AND request.status IN ('open', 'assigned', 'in_progress', 'reopened');
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Choose an open common-area request to link.'
        USING ERRCODE = 'P0002';
    END IF;
  ELSIF p_action = 'raise' THEN
    linked_request := (
      private.service_request_insert(
        p_society_id, p_category_id, 'common_area', NULL,
        pg_catalog.left(point_row.name || ': ' || btrim(p_note), 2000),
        COALESCE(p_priority, 'medium'), '[]'::jsonb, p_client_request_id,
        p_request_trace, 'daily_rounds', false
      )
    ).id;
  END IF;
  IF p_result = 'issue' AND p_issue_action = 'same' THEN
    SELECT * INTO issue
    FROM public.service_request_round_issues
    WHERE society_id = p_society_id
      AND id = p_root_issue_id
      AND point_id = p_point_id
      AND status = 'open'
    FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'The unresolved issue changed. Refresh it first.'
        USING ERRCODE = '40001';
    END IF;
  END IF;
  INSERT INTO public.service_request_round_checks (
    society_id, point_id, check_date, result, note, request_id,
    checked_by, client_request_id, issue_id
  ) VALUES (
    p_society_id, p_point_id, (now() AT TIME ZONE 'Asia/Kolkata')::date,
    p_result, NULLIF(btrim(p_note), ''), linked_request,
    current_user_id, p_client_request_id,
    CASE WHEN p_result = 'issue' AND p_issue_action = 'same'
      THEN issue.id
    END
  ) RETURNING * INTO check_row;
  IF p_result = 'issue' THEN
    IF p_issue_action = 'new' THEN
      SELECT * INTO issue
      FROM public.service_request_round_issues
      WHERE society_id = p_society_id AND root_check_id = check_row.id;
    END IF;
    UPDATE public.service_request_round_checks
    SET issue_id = issue.id
    WHERE id = check_row.id;
    check_row.issue_id := issue.id;
    IF p_issue_action = 'same' AND EXISTS (
      SELECT 1
      FROM public.duty_source_rules
      WHERE society_id = p_society_id
        AND source_kind = 'inspection'
        AND enabled
    ) THEN
      INSERT INTO public.duty_source_state (
        society_id, source_kind, source_id, source_version, observed_at,
        condition, duty_series_id, active_episode, paused
      ) VALUES (
        p_society_id, 'inspection', check_row.id, check_row.id::text,
        check_row.created_at, 'matched', NULL, true, false
      ) ON CONFLICT (society_id, source_kind, source_id) DO NOTHING;
    END IF;
  END IF;
  RETURN pg_catalog.to_jsonb(check_row);
END;
$$;
REVOKE ALL ON FUNCTION public.request_round_check_record_p71(
  uuid, uuid, text, text, text, uuid, text, uuid, uuid, text, text, uuid
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.request_round_check_record_p71(
  uuid, uuid, text, text, text, uuid, text, uuid, uuid, text, text, uuid
) TO authenticated;

CREATE OR REPLACE FUNCTION public.request_rounds_today(p_society_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  india_today date := (now() AT TIME ZONE 'Asia/Kolkata')::date;
  is_admin boolean;
BEGIN
  IF auth.uid() IS NULL
    OR NOT private.has_role(
      p_society_id, ARRAY['admin', 'hk_supervisor', 'guard']::text[]
    )
    OR NOT private.module_enabled(p_society_id, 'service_request') THEN
    RAISE EXCEPTION 'Daily checks are not available.'
      USING ERRCODE = '42501';
  END IF;
  is_admin := private.has_role(p_society_id, ARRAY['admin']::text[]);
  RETURN pg_catalog.jsonb_build_object(
    'check_date', india_today,
    'areas', COALESCE((
      SELECT pg_catalog.jsonb_agg(
        pg_catalog.jsonb_build_object('id', area.id, 'label', area.label)
        ORDER BY area.label
      )
      FROM public.core_work_areas AS area
      WHERE area.society_id = p_society_id AND area.active
    ), '[]'::jsonb),
    'points', COALESCE((
      SELECT pg_catalog.jsonb_agg(
        pg_catalog.jsonb_build_object(
          'id', point.id,
          'name', point.name,
          'location_note', point.location_note,
          'sort_order', point.sort_order,
          'active', point.active,
          'updated_at', point.updated_at,
          'area_id', point.area_id,
          'area_label', area.label,
          'expected_time', point.expected_time,
          'self_recheck_allowed', point.self_recheck_allowed,
          'version', point.version,
          'missed',
            point.expected_time IS NOT NULL
            AND check_row.id IS NULL
            AND (now() AT TIME ZONE 'Asia/Kolkata')::time >
              point.expected_time,
          'check', CASE WHEN check_row.id IS NULL THEN NULL
            ELSE pg_catalog.jsonb_build_object(
              'result', check_row.result,
              'note', check_row.note,
              'request_id', check_row.request_id,
              'checked_by_name', checker.full_name,
              'created_at', check_row.created_at
            ) END,
          'open_issues', COALESCE((
            SELECT pg_catalog.jsonb_agg(
              pg_catalog.jsonb_build_object(
                'id', issue.id,
                'root_check_id', issue.root_check_id,
                'check_date', root_check.check_date,
                'note', root_check.note
              ) ORDER BY issue.opened_at DESC
            )
            FROM public.service_request_round_issues AS issue
            JOIN public.service_request_round_checks AS root_check
              ON root_check.society_id = issue.society_id
              AND root_check.id = issue.root_check_id
            WHERE issue.society_id = p_society_id
              AND issue.point_id = point.id
              AND issue.status = 'open'
          ), '[]'::jsonb)
        ) ORDER BY point.active DESC, point.sort_order, point.name
      )
      FROM public.service_request_inspection_points AS point
      LEFT JOIN public.core_work_areas AS area
        ON area.society_id = point.society_id AND area.id = point.area_id
      LEFT JOIN public.service_request_round_checks AS check_row
        ON check_row.society_id = point.society_id
        AND check_row.point_id = point.id
        AND check_row.check_date = india_today
      LEFT JOIN public.profiles AS checker ON checker.id = check_row.checked_by
      WHERE point.society_id = p_society_id
        AND (point.active OR is_admin)
    ), '[]'::jsonb)
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.request_rounds_unresolved(
  p_society_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF auth.uid() IS NULL
    OR NOT private.has_role(
      p_society_id, ARRAY['admin', 'hk_supervisor']::text[]
    )
    OR NOT private.module_enabled(p_society_id, 'service_request') THEN
    RAISE EXCEPTION 'Inspection rechecks are not available.'
      USING ERRCODE = '42501';
  END IF;
  RETURN COALESCE((
    SELECT pg_catalog.jsonb_agg(
      pg_catalog.jsonb_build_object(
        'issue_id', issue.id,
        'status', issue.status,
        'root_check_id', issue.root_check_id,
        'point_id', point.id,
        'point_name', point.name,
        'area_label', area.label,
        'check_date', root_check.check_date,
        'note', root_check.note,
        'self_recheck_allowed', point.self_recheck_allowed,
        'observations', (
          SELECT count(*)
          FROM public.service_request_round_checks AS observation
          WHERE observation.society_id = issue.society_id
            AND observation.issue_id = issue.id
        ),
        'pending_recheck', CASE
          WHEN latest.id IS NULL THEN NULL
          ELSE pg_catalog.jsonb_build_object(
            'id', latest.id,
            'due_at', latest.due_at,
            'duty_occurrence_id', latest.duty_occurrence_id,
            'duty_attempt', latest.duty_attempt
          )
        END,
        'rechecks', COALESCE((
          SELECT pg_catalog.jsonb_agg(
            pg_catalog.jsonb_build_object(
              'id', recheck.id,
              'sequence', recheck.sequence,
              'result', recheck.result,
              'reason', recheck.reason,
              'fixer_description', recheck.fixer_description,
              'checked_at', recheck.checked_at,
              'due_at', recheck.due_at,
              'independence_mode', recheck.independence_mode
            ) ORDER BY recheck.sequence DESC
          )
          FROM public.service_request_rechecks AS recheck
          WHERE recheck.society_id = issue.society_id
            AND recheck.issue_id = issue.id
        ), '[]'::jsonb)
      ) ORDER BY issue.opened_at, issue.id
    )
    FROM public.service_request_round_issues AS issue
    JOIN public.service_request_inspection_points AS point
      ON point.society_id = issue.society_id AND point.id = issue.point_id
    LEFT JOIN public.core_work_areas AS area
      ON area.society_id = point.society_id AND area.id = point.area_id
    JOIN public.service_request_round_checks AS root_check
      ON root_check.society_id = issue.society_id
      AND root_check.id = issue.root_check_id
    LEFT JOIN LATERAL (
      SELECT recheck.*
      FROM public.service_request_rechecks AS recheck
      WHERE recheck.society_id = issue.society_id
        AND recheck.issue_id = issue.id
        AND recheck.result = 'pending'
      ORDER BY recheck.sequence DESC
      LIMIT 1
    ) AS latest ON true
    WHERE issue.society_id = p_society_id
  ), '[]'::jsonb);
END;
$$;
REVOKE ALL ON FUNCTION public.request_rounds_unresolved(uuid)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.request_rounds_unresolved(uuid)
  TO authenticated;

CREATE OR REPLACE FUNCTION public.request_round_recheck_record(
  p_society_id uuid,
  p_issue_id uuid,
  p_recheck_id uuid,
  p_result text,
  p_fixer_description text,
  p_reason text,
  p_independence_confirmed boolean,
  p_client_request_id uuid,
  p_request_trace text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  actor_id uuid := auth.uid();
  actor_membership public.memberships;
  issue public.service_request_round_issues;
  point public.service_request_inspection_points;
  recheck public.service_request_rechecks;
  replay public.service_request_rechecks;
  root_check public.service_request_round_checks;
  duty_occurrence public.duty_occurrences;
  current_roster_id uuid;
  next_sequence integer;
BEGIN
  IF actor_id IS NULL
    OR NOT private.has_role(
      p_society_id, ARRAY['admin', 'hk_supervisor']::text[]
    )
    OR NOT private.module_enabled(p_society_id, 'service_request')
    OR NOT private.society_writable(p_society_id) THEN
    RAISE EXCEPTION 'Recording an inspection recheck is not allowed.'
      USING ERRCODE = '42501';
  END IF;
  IF p_result NOT IN ('pass', 'fail')
    OR char_length(btrim(COALESCE(p_reason, ''))) NOT BETWEEN 1 AND 500 THEN
    RAISE EXCEPTION 'The inspection recheck is invalid.'
      USING ERRCODE = '22023';
  END IF;
  SELECT * INTO replay
  FROM public.service_request_rechecks
  WHERE society_id = p_society_id
    AND checker_id = actor_id
    AND client_request_id = p_client_request_id;
  IF FOUND THEN RETURN pg_catalog.to_jsonb(replay); END IF;
  SELECT * INTO actor_membership
  FROM public.memberships
  WHERE society_id = p_society_id
    AND user_id = actor_id
    AND status = 'active'
  LIMIT 1;
  SELECT * INTO issue
  FROM public.service_request_round_issues
  WHERE society_id = p_society_id AND id = p_issue_id AND status = 'open'
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'The inspection issue changed. Refresh it first.'
      USING ERRCODE = '40001';
  END IF;
  SELECT * INTO point
  FROM public.service_request_inspection_points
  WHERE society_id = p_society_id AND id = issue.point_id;
  SELECT * INTO root_check
  FROM public.service_request_round_checks
  WHERE society_id = p_society_id AND id = issue.root_check_id;
  IF p_recheck_id IS NOT NULL THEN
    SELECT * INTO recheck
    FROM public.service_request_rechecks
    WHERE society_id = p_society_id
      AND id = p_recheck_id
      AND issue_id = issue.id
      AND result = 'pending'
    FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'The inspection recheck changed. Refresh it first.'
        USING ERRCODE = '40001';
    END IF;
  ELSE
    SELECT COALESCE(max(sequence), 0) + 1 INTO next_sequence
    FROM public.service_request_rechecks
    WHERE society_id = p_society_id AND issue_id = issue.id;
  END IF;
  IF recheck.duty_occurrence_id IS NOT NULL THEN
    SELECT * INTO duty_occurrence
    FROM public.duty_occurrences
    WHERE society_id = p_society_id AND id = recheck.duty_occurrence_id
    FOR UPDATE;
  END IF;
  current_roster_id := private.duty_guard_roster(p_society_id);
  IF NOT point.self_recheck_allowed
    AND (
      actor_id = root_check.checked_by
      AND recheck.duty_occurrence_id IS NULL
      AND recheck.fixer_description IS NULL
      AND NOT COALESCE(p_independence_confirmed, false)
    ) THEN
    RAISE EXCEPTION 'Confirm independence before the recheck.'
      USING ERRCODE = '42501';
  END IF;
  IF NOT point.self_recheck_allowed
     AND (
       (duty_occurrence.worker_membership_id IS NOT NULL
         AND duty_occurrence.worker_membership_id = actor_membership.id)
       OR (duty_occurrence.worker_roster_id IS NOT NULL
         AND duty_occurrence.worker_roster_id = current_roster_id)
       OR (recheck.fixer_membership_id IS NOT NULL
         AND recheck.fixer_membership_id = actor_membership.id)
       OR (recheck.fixer_roster_id IS NOT NULL
         AND recheck.fixer_roster_id = current_roster_id)
       OR (
         recheck.duty_occurrence_id IS NOT NULL
         AND EXISTS (
           SELECT 1
           FROM public.duty_events AS performed
           WHERE performed.society_id = p_society_id
             AND performed.occurrence_id = recheck.duty_occurrence_id
             AND performed.event_kind IN ('started', 'blocked', 'submitted')
             AND (
               performed.actor_membership_id = actor_membership.id
               OR (
                 performed.actor_roster_id IS NOT NULL
                 AND performed.actor_roster_id = current_roster_id
               )
             )
         )
       )
     ) THEN
    RAISE EXCEPTION 'The fixer cannot independently recheck this work.'
      USING ERRCODE = '42501';
  END IF;
  IF recheck.duty_occurrence_id IS NULL
     AND char_length(btrim(COALESCE(p_fixer_description, ''))) NOT BETWEEN 1 AND 200
     OR (
       recheck.duty_occurrence_id IS NULL
       AND NOT COALESCE(p_independence_confirmed, false)
     ) THEN
    RAISE EXCEPTION 'Record the fixer and confirm independence.'
      USING ERRCODE = '22023';
  END IF;
  IF p_recheck_id IS NULL THEN
    INSERT INTO public.service_request_rechecks (
      society_id, issue_id, sequence, result, fixer_description,
      checker_id, checker_membership_id, independence_mode,
      independence_confirmed, reason, checked_at, client_request_id
    ) VALUES (
      p_society_id, issue.id, next_sequence, p_result,
      btrim(p_fixer_description), actor_id, actor_membership.id,
      CASE WHEN point.self_recheck_allowed THEN 'self' ELSE 'independent' END,
      COALESCE(p_independence_confirmed, false), btrim(p_reason), now(),
      p_client_request_id
    ) RETURNING * INTO recheck;
  ELSE
    UPDATE public.service_request_rechecks
    SET result = p_result,
        fixer_description = CASE
          WHEN duty_occurrence_id IS NULL
            THEN btrim(p_fixer_description)
          ELSE fixer_description
        END,
        checker_id = actor_id,
        checker_membership_id = actor_membership.id,
        independence_mode = CASE
          WHEN point.self_recheck_allowed THEN 'self' ELSE 'independent'
        END,
        independence_confirmed = COALESCE(p_independence_confirmed, false),
        reason = btrim(p_reason),
        checked_at = now(),
        client_request_id = p_client_request_id
    WHERE id = recheck.id
    RETURNING * INTO recheck;
  END IF;
  IF p_result = 'pass' THEN
    UPDATE public.service_request_round_issues
    SET status = 'resolved', resolved_at = now(), version = version + 1
    WHERE id = issue.id;
    UPDATE public.duty_source_state
    SET condition = 'recovered', active_episode = false, last_checked_at = now()
    WHERE society_id = p_society_id
      AND source_kind = 'inspection'
      AND source_id = issue.root_check_id;
    IF recheck.duty_occurrence_id IS NOT NULL AND EXISTS (
      SELECT 1
      FROM public.duty_series AS series
      JOIN public.duty_occurrences AS occurrence
        ON occurrence.society_id = series.society_id
        AND occurrence.series_id = series.id
      WHERE occurrence.society_id = p_society_id
        AND occurrence.id = recheck.duty_occurrence_id
        AND series.review_mode = 'simple'
    ) THEN
      UPDATE public.duty_occurrences
      SET state = 'closed',
          accepted_submission_at = submitted_at,
          terminal_at = now(),
          revision = revision + 1,
          updated_by = actor_id
      WHERE society_id = p_society_id
        AND id = recheck.duty_occurrence_id;
      INSERT INTO public.duty_events (
        society_id, occurrence_id, series_id, event_kind,
        from_state, to_state, attempt, actor_membership_id,
        reason, request_id
      ) SELECT
        occurrence.society_id, occurrence.id, occurrence.series_id,
        'accepted', 'submitted', 'closed', occurrence.attempt,
        actor_membership.id, 'The independent inspection recheck passed',
        p_request_trace
      FROM public.duty_occurrences AS occurrence
      WHERE occurrence.society_id = p_society_id
        AND occurrence.id = recheck.duty_occurrence_id;
    END IF;
  ELSIF recheck.duty_occurrence_id IS NOT NULL THEN
    UPDATE public.duty_occurrences
    SET state = 'rework',
        attempt = attempt + 1,
        submitted_at = NULL,
        terminal_at = NULL,
        accepted_submission_at = NULL,
        revision = revision + 1,
        updated_by = actor_id
    WHERE society_id = p_society_id AND id = recheck.duty_occurrence_id;
    INSERT INTO public.duty_events (
      society_id, occurrence_id, series_id, event_kind,
      from_state, to_state, attempt, actor_membership_id,
      reason, request_id
    ) SELECT
      occurrence.society_id, occurrence.id, occurrence.series_id,
      'returned', 'submitted', 'rework', occurrence.attempt,
      actor_membership.id, btrim(p_reason), p_request_trace
    FROM public.duty_occurrences AS occurrence
    WHERE occurrence.society_id = p_society_id
      AND occurrence.id = recheck.duty_occurrence_id;
  END IF;
  INSERT INTO public.audit_logs (
    society_id, actor_id, actor_role, action, entity_type, entity_id,
    "after", request_id
  ) VALUES (
    p_society_id, actor_id, 'admin', 'request.rounds.recheck',
    'service_request_recheck', recheck.id::text,
    pg_catalog.jsonb_build_object(
      'issue_id', issue.id, 'result', recheck.result,
      'sequence', recheck.sequence
    ),
    p_request_trace
  );
  PERFORM private.inspection_notice_once(
    p_society_id, membership.user_id,
    CASE p_result
      WHEN 'pass' THEN 'inspection_recheck_passed'
      ELSE 'inspection_recheck_failed'
    END,
    CASE p_result
      WHEN 'pass' THEN 'An inspection recheck passed'
      ELSE 'An inspection recheck needs more work'
    END,
    recheck.id::text, p_request_trace
  )
  FROM public.memberships AS membership
  WHERE membership.society_id = p_society_id
    AND membership.status = 'active'
    AND membership.roles && ARRAY['admin', 'hk_supervisor']::text[];
  RETURN pg_catalog.to_jsonb(recheck);
END;
$$;
REVOKE ALL ON FUNCTION public.request_round_recheck_record(
  uuid, uuid, uuid, text, text, text, boolean, uuid, text
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.request_round_recheck_record(
  uuid, uuid, uuid, text, text, text, boolean, uuid, text
) TO authenticated;

CREATE OR REPLACE FUNCTION public.service_request_inspection_daily(
  p_society_id uuid,
  p_period_key date
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE notices integer := 0;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'Service role access is required.'
      USING ERRCODE = '42501';
  END IF;
  IF NOT private.module_enabled(p_society_id, 'service_request') THEN
    RETURN pg_catalog.jsonb_build_object('notices', 0);
  END IF;
  SELECT count(*) INTO notices
  FROM (
    SELECT private.inspection_notice_once(
      p_society_id, membership.user_id, 'inspection_missed',
      'A daily inspection is overdue',
      point.id::text || ':' || (now() AT TIME ZONE 'Asia/Kolkata')::date::text,
      'inspection-daily-' || p_period_key::text
    ) AS notice_id
    FROM public.service_request_inspection_points AS point
    CROSS JOIN public.memberships AS membership
    WHERE point.society_id = p_society_id
      AND point.active
      AND point.expected_time IS NOT NULL
      AND (now() AT TIME ZONE 'Asia/Kolkata')::time > point.expected_time
      AND NOT EXISTS (
        SELECT 1
        FROM public.service_request_round_checks AS check_row
        WHERE check_row.society_id = p_society_id
          AND check_row.point_id = point.id
          AND check_row.check_date =
            (now() AT TIME ZONE 'Asia/Kolkata')::date
      )
      AND membership.society_id = p_society_id
      AND membership.status = 'active'
      AND membership.roles && ARRAY['admin', 'hk_supervisor']::text[]
    UNION ALL
    SELECT private.inspection_notice_once(
      p_society_id, membership.user_id, 'inspection_recheck_due',
      'An inspection recheck is waiting',
      recheck.id::text,
      'inspection-daily-' || p_period_key::text
    )
    FROM public.service_request_rechecks AS recheck
    CROSS JOIN public.memberships AS membership
    WHERE recheck.society_id = p_society_id
      AND recheck.result = 'pending'
      AND recheck.due_at <= now()
      AND membership.society_id = p_society_id
      AND membership.status = 'active'
      AND membership.roles && ARRAY['admin', 'hk_supervisor']::text[]
  ) AS sent
  WHERE sent.notice_id IS NOT NULL;
  RETURN pg_catalog.jsonb_build_object('notices', notices);
END;
$$;
REVOKE ALL ON FUNCTION public.service_request_inspection_daily(uuid, date)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.service_request_inspection_daily(uuid, date)
  TO service_role;
