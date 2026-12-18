-- Add private parcel updates, household invalidation, reminders and cleanup.
ALTER TABLE public.delivery_entries
  ADD COLUMN reminder_sent_at timestamptz;
ALTER TABLE public.delivery_pickups
  ADD COLUMN last_number_replacement_at timestamptz;

CREATE OR REPLACE FUNCTION public.delivery_cancel_disposal(
  p_case_id uuid,
  p_request_id text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE disposal_case public.delivery_cases; entry public.delivery_entries;
BEGIN
  SELECT * INTO disposal_case FROM public.delivery_cases
  WHERE id = p_case_id AND kind = 'disposal' AND state = 'open' FOR UPDATE;
  IF NOT FOUND OR NOT EXISTS (
    SELECT 1 FROM public.delivery_household_members AS member
    JOIN public.memberships AS membership ON membership.id = member.membership_id
    WHERE member.entry_id = disposal_case.entry_id
      AND member.user_id = auth.uid() AND member.eligible
      AND membership.status = 'active'
  ) THEN
    RAISE EXCEPTION 'The disposal request cannot be cancelled.'
      USING ERRCODE = '23514';
  END IF;
  UPDATE public.delivery_cases
  SET state = 'resolved', outcome = 'cancelled', resolved_at = now(),
      version = version + 1
  WHERE id = disposal_case.id;
  UPDATE public.delivery_entries
  SET custody_version = custody_version + 1, updated_by = auth.uid()
  WHERE id = disposal_case.entry_id RETURNING * INTO entry;
  INSERT INTO public.delivery_events (
    society_id, entry_id, action, actor_id, entry_version, result_reference
  ) VALUES (
    entry.society_id, entry.id, 'disposal_cancelled', auth.uid(),
    entry.custody_version, p_request_id
  );
  RETURN jsonb_build_object('caseId', disposal_case.id, 'cancelled', true);
END;
$$;

CREATE OR REPLACE FUNCTION public.delivery_report_issue(
  p_entry_id uuid,
  p_kind text,
  p_reason text,
  p_request_id text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE reported_case public.delivery_cases;
BEGIN
  IF p_kind NOT IN ('issue', 'loss')
     OR char_length(btrim(COALESCE(p_reason, ''))) NOT BETWEEN 1 AND 500
     OR NOT EXISTS (
       SELECT 1
       FROM public.delivery_entries AS entry
       JOIN public.delivery_household_members AS member
         ON member.entry_id = entry.id
       JOIN public.memberships AS membership
         ON membership.id = member.membership_id
       WHERE entry.id = p_entry_id AND entry.custody_format_version = 1
         AND member.user_id = auth.uid() AND member.eligible
         AND membership.status = 'active'
     ) THEN
    RAISE EXCEPTION 'The issue cannot be reported.' USING ERRCODE = '42501';
  END IF;
  INSERT INTO public.delivery_cases (
    society_id, entry_id, kind, state, summary
  )
  SELECT society_id, id, p_kind, 'open', btrim(p_reason)
  FROM public.delivery_entries WHERE id = p_entry_id
  RETURNING * INTO reported_case;
  RETURN jsonb_build_object(
    'caseId', reported_case.id, 'kind', reported_case.kind, 'state', 'open'
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.delivery_assign_case(
  p_case_id uuid,
  p_assigned_admin_id uuid,
  p_expected_version integer,
  p_request_id text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE target public.delivery_cases;
BEGIN
  SELECT * INTO target FROM public.delivery_cases
  WHERE id = p_case_id FOR UPDATE;
  IF NOT FOUND OR NOT private.has_role(
    target.society_id, ARRAY['admin']::text[]
  ) OR target.version <> p_expected_version
    OR NOT EXISTS (
      SELECT 1 FROM public.memberships
      WHERE society_id = target.society_id AND user_id = p_assigned_admin_id
        AND status = 'active' AND roles @> ARRAY['admin']::text[]
    ) THEN
    RAISE EXCEPTION 'The case cannot be assigned.' USING ERRCODE = '23514';
  END IF;
  UPDATE public.delivery_cases
  SET assigned_admin_id = p_assigned_admin_id, state = 'investigating',
      version = version + 1
  WHERE id = target.id RETURNING * INTO target;
  RETURN jsonb_build_object(
    'caseId', target.id, 'version', target.version, 'state', target.state
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.delivery_record_follow_up(
  p_case_id uuid,
  p_text text,
  p_expected_version integer,
  p_request_id text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE target public.delivery_cases;
BEGIN
  SELECT * INTO target FROM public.delivery_cases
  WHERE id = p_case_id AND assigned_admin_id = auth.uid() FOR UPDATE;
  IF NOT FOUND OR target.version <> p_expected_version
     OR char_length(btrim(COALESCE(p_text, ''))) NOT BETWEEN 1 AND 500 THEN
    RAISE EXCEPTION 'The follow-up cannot be recorded.'
      USING ERRCODE = '23514';
  END IF;
  UPDATE public.delivery_cases
  SET contact_attempts = contact_attempts || jsonb_build_array(
        jsonb_build_object('at', now(), 'adminId', auth.uid(), 'text', btrim(p_text))
      ),
      version = version + 1
  WHERE id = target.id RETURNING * INTO target;
  RETURN jsonb_build_object('caseId', target.id, 'version', target.version);
END;
$$;

CREATE OR REPLACE FUNCTION public.delivery_resolve_case(
  p_case_id uuid,
  p_findings text,
  p_outcome text,
  p_expected_version integer,
  p_request_id text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE target public.delivery_cases; entry public.delivery_entries;
BEGIN
  SELECT * INTO target FROM public.delivery_cases
  WHERE id = p_case_id AND assigned_admin_id = auth.uid() FOR UPDATE;
  IF NOT FOUND OR target.version <> p_expected_version
     OR char_length(btrim(COALESCE(p_findings, ''))) NOT BETWEEN 1 AND 500
     OR p_outcome NOT IN ('closed', 'confirmed_loss', 'found', 'keep') THEN
    RAISE EXCEPTION 'The case cannot be resolved.' USING ERRCODE = '23514';
  END IF;
  UPDATE public.delivery_cases
  SET state = 'resolved', findings = btrim(p_findings), outcome = p_outcome,
      resolved_at = now(), version = version + 1
  WHERE id = target.id RETURNING * INTO target;
  IF p_outcome = 'confirmed_loss' AND target.entry_id IS NOT NULL THEN
    UPDATE public.delivery_entries
    SET status = 'lost', custody_version = custody_version + 1,
        updated_by = auth.uid()
    WHERE id = target.entry_id AND status = 'left_at_gate'
    RETURNING * INTO entry;
    IF entry.id IS NOT NULL THEN
      DELETE FROM public.delivery_pickups WHERE entry_id = entry.id;
      DELETE FROM public.delivery_pickup_number_history WHERE entry_id = entry.id;
      INSERT INTO public.delivery_events (
        society_id, entry_id, action, actor_id, entry_version, result_reference
      ) VALUES (
        entry.society_id, entry.id, 'lost', auth.uid(),
        entry.custody_version, p_request_id
      );
    END IF;
  END IF;
  RETURN jsonb_build_object(
    'caseId', target.id, 'state', target.state, 'outcome', target.outcome
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.delivery_admin_cases(p_society_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT private.has_role(p_society_id, ARRAY['admin']::text[]) THEN
    RAISE EXCEPTION 'Delivery case administration is required.'
      USING ERRCODE = '42501';
  END IF;
  RETURN COALESCE((
    SELECT jsonb_agg(jsonb_build_object(
      'id', delivery_case.id, 'entryId', delivery_case.entry_id,
      'kind', delivery_case.kind, 'state', delivery_case.state,
      'summary', delivery_case.summary, 'findings', delivery_case.findings,
      'assignedAdminId', delivery_case.assigned_admin_id,
      'version', delivery_case.version, 'openedAt', delivery_case.opened_at
    ) ORDER BY delivery_case.opened_at DESC)
    FROM public.delivery_cases AS delivery_case
    WHERE delivery_case.society_id = p_society_id
      AND delivery_case.state <> 'resolved'
  ), '[]'::jsonb);
END;
$$;

CREATE OR REPLACE FUNCTION private.delivery_revoke_departed_households()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NEW.status = 'active'
     AND NEW.membership_id IS NOT DISTINCT FROM OLD.membership_id THEN
    RETURN NEW;
  END IF;
  UPDATE public.delivery_household_members
  SET eligible = false, revoked_at = now()
  WHERE occupant_id = NEW.id AND eligible;
  UPDATE public.delivery_pickups AS pickup
  SET pickup_number = lpad((
      (('x' || encode(extensions.gen_random_bytes(4), 'hex'))::bit(32)::bigint)
       % 1000000)::text, 6, '0'),
      generation = generation + 1, helper_ends_at = NULL,
      failure_count = 0, locked_at = NULL, updated_at = now()
  WHERE pickup.entry_id IN (
    SELECT entry_id FROM public.delivery_household_members
    WHERE occupant_id = NEW.id
  );
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION private.delivery_revoke_departed_households()
  FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER delivery_household_occupant_change
  AFTER UPDATE OF status, membership_id ON public.unit_occupants
  FOR EACH ROW
  WHEN (OLD IS DISTINCT FROM NEW)
  EXECUTE FUNCTION private.delivery_revoke_departed_households();

CREATE OR REPLACE FUNCTION private.delivery_revoke_departed_memberships()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NEW.status = 'active'
     AND NEW.roles @> ARRAY['resident']::text[] THEN RETURN NEW; END IF;
  UPDATE public.delivery_household_members
  SET eligible = false, revoked_at = now()
  WHERE membership_id = NEW.id AND eligible;
  UPDATE public.delivery_pickups
  SET pickup_number = lpad((
      (('x' || encode(extensions.gen_random_bytes(4), 'hex'))::bit(32)::bigint)
       % 1000000)::text, 6, '0'),
      generation = generation + 1, helper_ends_at = NULL,
      failure_count = 0, locked_at = NULL, updated_at = now()
  WHERE entry_id IN (
    SELECT entry_id FROM public.delivery_household_members
    WHERE membership_id = NEW.id
  );
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION private.delivery_revoke_departed_memberships()
  FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER delivery_household_membership_change
  AFTER UPDATE OF status, roles ON public.memberships
  FOR EACH ROW
  WHEN (OLD IS DISTINCT FROM NEW)
  EXECUTE FUNCTION private.delivery_revoke_departed_memberships();

CREATE OR REPLACE FUNCTION private.delivery_notify_event()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE event_label text;
BEGIN
  event_label := CASE NEW.action
    WHEN 'received' THEN 'Your parcel is ready for pickup'
    WHEN 'moved' THEN 'Your parcel moved to a new location'
    WHEN 'collected' THEN 'Parcel handoff recorded'
    WHEN 'returned' THEN 'Parcel return recorded'
    WHEN 'disposed' THEN 'Food or grocery disposal recorded'
    WHEN 'number_rotated' THEN 'Pickup number changed'
    WHEN 'helper_opened' THEN 'Pickup helper access opened'
    WHEN 'helper_cancelled' THEN 'Pickup helper access closed'
    WHEN 'damage_reported' THEN 'A parcel damage decision is needed'
    WHEN 'return_requested' THEN 'Parcel return requested'
    ELSE 'Delivery update'
  END;
  INSERT INTO public.notifications (
    society_id, user_id, type, title, body, entity_type, entity_id, request_id
  )
  SELECT NEW.society_id, member.user_id, 'delivery_custody_update',
    event_label, 'Open Deliveries to see the current status.',
    'delivery_entry', NEW.entry_id, NEW.result_reference
  FROM public.delivery_household_members AS member
  JOIN public.memberships AS membership ON membership.id = member.membership_id
  WHERE member.entry_id = NEW.entry_id AND member.eligible
    AND membership.status = 'active'
  ON CONFLICT DO NOTHING;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION private.delivery_notify_event()
  FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER delivery_events_notify
  AFTER INSERT ON public.delivery_events
  FOR EACH ROW EXECUTE FUNCTION private.delivery_notify_event();

CREATE OR REPLACE FUNCTION public.delivery_custody_daily_task(
  p_society_id uuid,
  p_period_key date
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE reminded integer := 0; expired integer := 0; threshold integer := 3;
BEGIN
  SELECT COALESCE((settings->>'uncollected_days')::integer, 3) INTO threshold
  FROM public.module_configs
  WHERE society_id = p_society_id AND module_key = 'delivery';
  UPDATE public.delivery_pickups
  SET helper_ends_at = NULL, updated_at = now()
  WHERE society_id = p_society_id
    AND helper_ends_at <= now()
    AND helper_ends_at IS NOT NULL;
  GET DIAGNOSTICS expired = ROW_COUNT;
  INSERT INTO public.notifications (
    society_id, user_id, type, title, body, entity_type, entity_id,
    request_id
  )
  SELECT entry.society_id, member.user_id, 'delivery_overdue',
    'Parcel waiting for collection',
    'A parcel is still at the desk. Open Deliveries for its current location.',
    'delivery_entry', entry.id,
    'delivery-reminder-' || entry.id::text
  FROM public.delivery_entries AS entry
  JOIN public.delivery_household_members AS member
    ON member.entry_id = entry.id AND member.eligible
  JOIN public.memberships AS membership
    ON membership.id = member.membership_id AND membership.status = 'active'
  WHERE entry.society_id = p_society_id
    AND entry.status = 'left_at_gate'
    AND entry.received_at <= now() - make_interval(days => threshold)
    AND entry.reminder_sent_at IS NULL
  GROUP BY entry.society_id, entry.id, member.user_id;
  GET DIAGNOSTICS reminded = ROW_COUNT;
  UPDATE public.delivery_entries
  SET reminder_sent_at = now()
  WHERE society_id = p_society_id AND status = 'left_at_gate'
    AND received_at <= now() - make_interval(days => threshold)
    AND reminder_sent_at IS NULL;
  RETURN jsonb_build_object('reminded', reminded, 'expiredHelpers', expired);
END;
$$;

CREATE OR REPLACE FUNCTION public.delivery_damage_retention_files_list(
  p_today date
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF p_today IS NULL THEN
    RAISE EXCEPTION 'A retention date is required.' USING ERRCODE = '22023';
  END IF;
  RETURN COALESCE((
    SELECT jsonb_agg(jsonb_build_object(
      'id', file.id, 'path', file.object_path
    ))
    FROM public.delivery_damage_files AS file
    LEFT JOIN public.delivery_cases AS delivery_case ON delivery_case.id = file.case_id
    WHERE file.removed_at IS NULL
      AND (
        file.case_id IS NULL AND file.created_at < p_today::timestamp - interval '24 hours'
        OR delivery_case.state = 'resolved'
          AND COALESCE(delivery_case.resolved_at, file.created_at) <
            p_today::timestamp - interval '30 days'
        OR file.expires_at < p_today::timestamp
      )
  ), '[]'::jsonb);
END;
$$;

CREATE OR REPLACE FUNCTION public.delivery_damage_retention_complete(
  p_file_ids uuid[],
  p_claim uuid
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE removed integer;
BEGIN
  UPDATE public.delivery_damage_files
  SET removed_at = now(), removal_claim = p_claim
  WHERE id = ANY(p_file_ids) AND removed_at IS NULL;
  GET DIAGNOSTICS removed = ROW_COUNT;
  RETURN removed;
END;
$$;

REVOKE ALL ON FUNCTION public.delivery_cancel_disposal(uuid, text)
  FROM PUBLIC, anon, service_role;
REVOKE ALL ON FUNCTION public.delivery_report_issue(uuid, text, text, text)
  FROM PUBLIC, anon, service_role;
REVOKE ALL ON FUNCTION public.delivery_assign_case(uuid, uuid, integer, text)
  FROM PUBLIC, anon, service_role;
REVOKE ALL ON FUNCTION public.delivery_record_follow_up(uuid, text, integer, text)
  FROM PUBLIC, anon, service_role;
REVOKE ALL ON FUNCTION public.delivery_resolve_case(
  uuid, text, text, integer, text
) FROM PUBLIC, anon, service_role;
REVOKE ALL ON FUNCTION public.delivery_admin_cases(uuid)
  FROM PUBLIC, anon, service_role;
REVOKE ALL ON FUNCTION public.delivery_custody_daily_task(uuid, date)
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.delivery_damage_retention_files_list(date)
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.delivery_damage_retention_complete(uuid[], uuid)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.delivery_cancel_disposal(uuid, text)
  TO authenticated;
GRANT EXECUTE ON FUNCTION public.delivery_report_issue(uuid, text, text, text)
  TO authenticated;
GRANT EXECUTE ON FUNCTION public.delivery_assign_case(uuid, uuid, integer, text)
  TO authenticated;
GRANT EXECUTE ON FUNCTION public.delivery_record_follow_up(uuid, text, integer, text)
  TO authenticated;
GRANT EXECUTE ON FUNCTION public.delivery_resolve_case(
  uuid, text, text, integer, text
) TO authenticated;
GRANT EXECUTE ON FUNCTION public.delivery_admin_cases(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.delivery_custody_daily_task(uuid, date)
  TO service_role;
GRANT EXECUTE ON FUNCTION public.delivery_damage_retention_files_list(date)
  TO service_role;
GRANT EXECUTE ON FUNCTION public.delivery_damage_retention_complete(uuid[], uuid)
  TO service_role;

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'delivery-damage', 'delivery-damage', false, 5242880,
  ARRAY['image/jpeg', 'image/png']::text[]
)
ON CONFLICT (id) DO NOTHING;
