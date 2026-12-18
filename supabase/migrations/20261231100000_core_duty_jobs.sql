-- P69.8 Core Duty event notices, daily summaries and catch-up work.
CREATE TABLE public.duty_notice_keys (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  society_id uuid NOT NULL
    REFERENCES public.societies (id) ON DELETE RESTRICT,
  recipient_id uuid NOT NULL
    REFERENCES public.profiles (id) ON DELETE RESTRICT,
  notice_kind text NOT NULL,
  occurrence_id uuid,
  period_key text,
  source_key text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT duty_notice_keys_kind_check
    CHECK (notice_kind IN ('event', 'summary')),
  CONSTRAINT duty_notice_keys_occurrence_check
    CHECK (
      (notice_kind = 'event' AND occurrence_id IS NOT NULL AND period_key IS NULL)
      OR (notice_kind = 'summary' AND occurrence_id IS NULL AND period_key IS NOT NULL)
    ),
  CONSTRAINT duty_notice_keys_occurrence_same_society_fkey
    FOREIGN KEY (society_id, occurrence_id)
    REFERENCES public.duty_occurrences (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT duty_notice_keys_period_check
    CHECK (
      period_key IS NULL
      OR period_key ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
    )
);

CREATE UNIQUE INDEX duty_notice_keys_event_key
  ON public.duty_notice_keys (
    society_id, recipient_id, notice_kind, source_key
  )
  WHERE notice_kind = 'event';
CREATE UNIQUE INDEX duty_notice_keys_summary_key
  ON public.duty_notice_keys (
    society_id, recipient_id, period_key
  )
  WHERE notice_kind = 'summary';

ALTER TABLE public.duty_notice_keys ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.duty_notice_keys
  FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION private.duty_notice_once(
  p_society_id uuid,
  p_recipient_id uuid,
  p_kind text,
  p_occurrence_id uuid,
  p_period_key text,
  p_title text,
  p_body text,
  p_entity_id text,
  p_request_id text
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  inserted bigint;
  entity_type text;
BEGIN
  INSERT INTO public.duty_notice_keys (
    society_id, recipient_id, notice_kind, occurrence_id, period_key, source_key
  )
  VALUES (
    p_society_id, p_recipient_id, p_kind, p_occurrence_id, p_period_key,
    p_request_id
  )
  ON CONFLICT DO NOTHING
  RETURNING id INTO inserted;
  IF inserted IS NULL THEN
    RETURN false;
  END IF;
  SELECT CASE
    WHEN membership.roles && ARRAY['admin', 'committee']::text[]
      THEN 'duty_admin'
    WHEN membership.roles && ARRAY['guard']::text[] THEN 'duty_guard'
    WHEN membership.roles && ARRAY['hk_supervisor']::text[]
      THEN 'duty_supervisor'
    ELSE 'duty_admin'
  END
  INTO entity_type
  FROM public.memberships AS membership
  WHERE membership.society_id = p_society_id
    AND membership.user_id = p_recipient_id
    AND membership.status = 'active'
  LIMIT 1;
  PERFORM private.create_notification(
    p_society_id, p_recipient_id, 'duty_update', p_title, p_body,
    entity_type, p_entity_id::uuid, p_request_id
  );
  RETURN true;
END;
$$;

CREATE OR REPLACE FUNCTION private.duty_event_notify()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  occurrence public.duty_occurrences%ROWTYPE;
  recipient uuid;
  title text;
  body text;
BEGIN
  SELECT *
  INTO occurrence
  FROM public.duty_occurrences
  WHERE id = NEW.occurrence_id AND society_id = NEW.society_id;
  IF NEW.actor_roster_id IS NOT NULL
     OR NEW.event_kind IN ('generated', 'started', 'resumed') THEN
    RETURN NEW;
  END IF;

  IF NEW.event_kind IN ('assigned', 'cover_changed', 'returned', 'accepted', 'hold_resolved')
     AND occurrence.worker_membership_id IS NOT NULL THEN
    SELECT membership.user_id
    INTO recipient
    FROM public.memberships AS membership
    WHERE membership.society_id = occurrence.society_id
      AND membership.id = occurrence.worker_membership_id
      AND membership.status = 'active';
  ELSIF NEW.event_kind = 'submitted'
        AND occurrence.reviewer_membership_id IS NOT NULL THEN
    SELECT membership.user_id
    INTO recipient
    FROM public.memberships AS membership
    WHERE membership.society_id = occurrence.society_id
      AND membership.id = occurrence.reviewer_membership_id
      AND membership.status = 'active';
  END IF;
  IF recipient IS NULL THEN
    RETURN NEW;
  END IF;

  title := CASE NEW.event_kind
    WHEN 'submitted' THEN 'Duty awaiting review'
    WHEN 'returned' THEN 'Duty returned'
    WHEN 'accepted' THEN 'Duty accepted'
    WHEN 'cover_changed' THEN 'Duty cover assigned'
    ELSE 'Duty update'
  END;
  body := CASE NEW.event_kind
    WHEN 'submitted' THEN 'A scheduled item is ready for your review.'
    WHEN 'returned' THEN 'A reviewer returned a scheduled item for another attempt.'
    WHEN 'accepted' THEN 'A scheduled item was accepted.'
    WHEN 'cover_changed' THEN 'You have a newly assigned cover item.'
    ELSE 'A scheduled Duty changed. Open Duties for the current action.'
  END;
  PERFORM private.duty_notice_once(
    NEW.society_id, recipient, 'event', occurrence.id, NULL,
    title, body, occurrence.id::text,
    COALESCE(NEW.request_id, NEW.id::text)
  );
  RETURN NEW;
END;
$$;

CREATE TRIGGER duty_events_create_notice
  AFTER INSERT ON public.duty_events
  FOR EACH ROW EXECUTE FUNCTION private.duty_event_notify();

CREATE OR REPLACE FUNCTION private.duties_daily_summary(
  p_society_id uuid,
  p_period_key text
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  recipient record;
  created_count integer := 0;
BEGIN
  FOR recipient IN
    SELECT DISTINCT membership.user_id
    FROM public.memberships AS membership
    WHERE membership.society_id = p_society_id
      AND membership.status = 'active'
      AND membership.user_id IS NOT NULL
      AND (
        membership.roles && ARRAY['admin', 'committee']::text[]
        OR EXISTS (
          SELECT 1
          FROM public.duty_occurrences AS occurrence
          WHERE occurrence.society_id = p_society_id
            AND occurrence.worker_membership_id = membership.id
            AND occurrence.state NOT IN ('closed', 'waived', 'cancelled')
            AND occurrence.due_at <= now() + interval '1 day'
        )
        OR EXISTS (
          SELECT 1
          FROM public.duty_occurrences AS occurrence
          WHERE occurrence.society_id = p_society_id
            AND occurrence.reviewer_membership_id = membership.id
            AND occurrence.state = 'submitted'
        )
      )
  LOOP
    IF private.duty_notice_once(
      p_society_id, recipient.user_id, 'summary', NULL, p_period_key,
      'Duties need attention',
      'Open Duties for current work, review items and exceptions.',
      NULL, 'duties-summary-' || p_period_key || '-' || recipient.user_id
    ) THEN
      created_count := created_count + 1;
    END IF;
  END LOOP;
  RETURN created_count;
END;
$$;

CREATE OR REPLACE FUNCTION public.duties_daily_run(
  p_society_id uuid,
  p_period_key text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  settings public.duty_settings%ROWTYPE;
  generated jsonb;
  cover_result jsonb;
  source_result jsonb := '[]'::jsonb;
  source_kind text;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'Service role is required.'
      USING ERRCODE = '42501';
  END IF;
  SELECT *
  INTO settings
  FROM public.duty_settings
  WHERE society_id = p_society_id;
  IF NOT FOUND OR NOT settings.enabled THEN
    RETURN pg_catalog.jsonb_build_object(
      'enabled', false, 'notices', 0
    );
  END IF;

  cover_result := public.duties_cover_refresh(p_society_id);
  FOREACH source_kind IN ARRAY ARRAY['inspection', 'contract', 'inventory']::text[]
  LOOP
    source_result := source_result || pg_catalog.jsonb_build_array(
      public.duties_source_reconcile(p_society_id, source_kind, 200)
    );
  END LOOP;
  generated := public.duties_generate(p_society_id, 10);

  RETURN pg_catalog.jsonb_build_object(
    'enabled', true,
    'generated', generated,
    'cover', cover_result,
    'sources', source_result,
    'notices', private.duties_daily_summary(p_society_id, p_period_key)
  );
END;
$$;

REVOKE ALL ON FUNCTION private.duty_notice_once(
  uuid, uuid, text, uuid, text, text, text, text, text
) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.duty_event_notify()
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.duties_daily_summary(uuid, text)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.duties_daily_run(uuid, text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.duties_daily_run(uuid, text)
  TO service_role;

CREATE OR REPLACE FUNCTION public.duties_access_retention_run()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  access_deleted integer;
  read_deleted integer;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'Service role is required.'
      USING ERRCODE = '42501';
  END IF;
  DELETE FROM public.duty_file_read_grants
  WHERE expires_at < now() OR consumed_at < now() - interval '1 day';
  GET DIAGNOSTICS read_deleted = ROW_COUNT;
  DELETE FROM public.duty_access_grants
  WHERE expires_at < now() - interval '1 day'
     OR revoked_at < now() - interval '1 day'
     OR consumed_at < now() - interval '1 day';
  GET DIAGNOSTICS access_deleted = ROW_COUNT;
  RETURN pg_catalog.jsonb_build_object(
    'access_deleted', access_deleted,
    'read_deleted', read_deleted
  );
END;
$$;

REVOKE ALL ON FUNCTION public.duties_access_retention_run()
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.duties_access_retention_run()
  TO service_role;
