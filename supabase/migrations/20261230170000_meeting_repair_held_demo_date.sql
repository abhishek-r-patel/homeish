-- Keep the held demo meeting chronologically consistent while preserving frozen records.
CREATE OR REPLACE FUNCTION private.meeting_guard()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF private.demo_reset_delete_allowed(OLD.society_id) THEN
      RETURN OLD;
    END IF;
    IF OLD.status <> 'draft' THEN
      RAISE EXCEPTION 'Only draft meetings can be deleted.'
        USING ERRCODE = '55000';
    END IF;
    RETURN OLD;
  END IF;
  IF TG_OP = 'UPDATE'
    AND pg_catalog.current_setting('homeish.demo_repair', true) = 'on'
    AND NEW.status = 'held'
    AND NEW.status = OLD.status
    AND NEW.title = 'Demo meeting held'
    AND NEW.title = OLD.title
    AND NEW.client_request_id = 'demo-meeting-held'
    AND NEW.client_request_id = OLD.client_request_id
    AND NEW.society_id = OLD.society_id
    AND NEW.id = OLD.id
    AND NEW.meeting_type IS NOT DISTINCT FROM OLD.meeting_type
    AND NEW.description IS NOT DISTINCT FROM OLD.description
    AND NEW.venue IS NOT DISTINCT FROM OLD.venue
    AND NEW.online_url IS NOT DISTINCT FROM OLD.online_url
    AND NEW.invitee_scope IS NOT DISTINCT FROM OLD.invitee_scope
    AND NEW.notice_required_days IS NOT DISTINCT FROM OLD.notice_required_days
    AND NEW.notice_given_days IS NOT DISTINCT FROM OLD.notice_given_days
    AND NEW.quorum_percent IS NOT DISTINCT FROM OLD.quorum_percent
    AND NEW.checkin_open IS NOT DISTINCT FROM OLD.checkin_open
    AND NEW.checkin_opened_at IS NOT DISTINCT FROM OLD.checkin_opened_at
    AND NEW.checkin_closed_at IS NOT DISTINCT FROM OLD.checkin_closed_at
    AND NEW.version IS NOT DISTINCT FROM OLD.version
    AND NEW.created_by IS NOT DISTINCT FROM OLD.created_by
    AND NEW.created_at IS NOT DISTINCT FROM OLD.created_at
    AND NEW.updated_by IS NOT DISTINCT FROM OLD.updated_by
    AND NEW.updated_at IS NOT DISTINCT FROM OLD.updated_at
    AND NEW.scheduled_at IS NOT DISTINCT FROM OLD.scheduled_at
    AND NEW.rescheduled_at IS NOT DISTINCT FROM OLD.rescheduled_at
    AND NEW.held_by IS NOT DISTINCT FROM OLD.held_by
    AND NEW.cancelled_at IS NOT DISTINCT FROM OLD.cancelled_at
    AND NEW.cancelled_by IS NOT DISTINCT FROM OLD.cancelled_by
    AND NEW.cancellation_reason IS NOT DISTINCT FROM OLD.cancellation_reason
    AND EXISTS (
      SELECT 1
      FROM public.societies AS society
      WHERE society.id = NEW.society_id
        AND society.is_demo
        AND society.slug = 'green-meadows'
    )
  THEN
    RETURN NEW;
  END IF;
  IF NEW.society_id IS DISTINCT FROM OLD.society_id
    OR NEW.id IS DISTINCT FROM OLD.id
    OR NEW.client_request_id IS DISTINCT FROM OLD.client_request_id
    OR NEW.created_by IS DISTINCT FROM OLD.created_by
    OR NEW.created_at IS DISTINCT FROM OLD.created_at
    OR (NEW.meeting_type IS DISTINCT FROM OLD.meeting_type
      AND OLD.status <> 'draft')
    OR OLD.status IN ('held', 'cancelled')
  THEN
    RAISE EXCEPTION 'This meeting record is frozen.'
      USING ERRCODE = '55000';
  END IF;
  RETURN NEW;
END;
$$;

ALTER FUNCTION private.demo_repair_complete_uat_records(jsonb, date)
  RENAME TO demo_repair_complete_uat_records_before_held_date;

REVOKE ALL ON FUNCTION
  private.demo_repair_complete_uat_records_before_held_date(jsonb, date)
FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION private.demo_repair_complete_uat_records(
  p_society jsonb,
  p_reset_day date
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
#variable_conflict use_variable
DECLARE
  society_id uuid := (p_society ->> 'societyId')::uuid;
  anchor timestamptz := p_reset_day::timestamp AT TIME ZONE 'Asia/Kolkata';
BEGIN
  PERFORM private.demo_repair_complete_uat_records_before_held_date(
    p_society,
    p_reset_day
  );
  IF NOT EXISTS (
    SELECT 1
    FROM public.societies AS society
    WHERE society.id = society_id
      AND society.is_demo
      AND society.slug = 'green-meadows'
  ) THEN
    RETURN;
  END IF;

  PERFORM pg_catalog.set_config('homeish.demo_repair', 'on', true);
  UPDATE public.meetings AS meeting
  SET starts_at = anchor - interval '2 days',
      ends_at = anchor - interval '2 days' + interval '2 hours',
      held_at = anchor - interval '2 days' + interval '2 hours'
  WHERE meeting.society_id = society_id
    AND meeting.title = 'Demo meeting held'
    AND meeting.client_request_id = 'demo-meeting-held'
    AND meeting.status = 'held'
    AND ROW(
      meeting.starts_at,
      meeting.ends_at,
      meeting.held_at
    ) IS DISTINCT FROM ROW(
      anchor - interval '2 days',
      anchor - interval '2 days' + interval '2 hours',
      anchor - interval '2 days' + interval '2 hours'
    );
  PERFORM pg_catalog.set_config('homeish.demo_repair', 'off', true);
END;
$$;

REVOKE ALL ON FUNCTION private.demo_repair_complete_uat_records(
  jsonb,
  date
) FROM PUBLIC, anon, authenticated, service_role;

DO $$
DECLARE
  demo_society record;
BEGIN
  FOR demo_society IN
    SELECT pg_catalog.jsonb_build_object(
      'societyId', society.id,
      'slug', society.slug
    ) AS value
    FROM public.societies AS society
    WHERE society.is_demo
  LOOP
    PERFORM private.demo_repair_complete_uat_records(
      demo_society.value,
      current_date
    );
  END LOOP;
END;
$$;
