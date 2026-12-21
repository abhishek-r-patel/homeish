-- Run annual reminders, overdue escalation and removal after a successful notice.

CREATE TABLE public.directory_rollout_notices (
  society_id uuid NOT NULL REFERENCES public.societies (id) ON DELETE RESTRICT,
  membership_id uuid NOT NULL,
  sent_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (society_id, membership_id),
  CONSTRAINT directory_rollout_membership_fkey
    FOREIGN KEY (society_id, membership_id)
    REFERENCES public.memberships (society_id, id) ON DELETE RESTRICT
);
ALTER TABLE public.directory_rollout_notices ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.directory_rollout_notices
  FROM PUBLIC, anon, authenticated, service_role;
CREATE POLICY directory_rollout_private
  ON public.directory_rollout_notices FOR ALL TO authenticated
  USING (false) WITH CHECK (false);

CREATE FUNCTION public.directory_followups_run(
  p_society_id uuid,
  p_period_key date,
  p_request_id text
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  reminders integer := 0;
  removals integer := 0;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'Service role is required.' USING ERRCODE = '42501';
  END IF;
  SELECT count(*) INTO reminders
  FROM public.directory_protections AS protection
  WHERE protection.society_id = p_society_id
    AND protection.status = 'protected'
    AND protection.review_on IN (p_period_key + 30, p_period_key + 16);
  PERFORM private.create_notification(
    p_society_id, membership.user_id, 'directory_protection_review_due',
    'Review your Directory privacy setting',
    CASE WHEN protection.review_on = p_period_key + 30
      THEN 'Open Directory privacy help to keep, extend or request more protection.'
      ELSE 'Final reminder before the annual Directory privacy review.'
    END,
    'directory_privacy_case', protection.case_id,
    p_request_id || ':' || protection.id::text
  )
  FROM public.directory_protections AS protection
  JOIN public.memberships AS membership
    ON membership.society_id = protection.society_id
    AND membership.id = protection.membership_id
  WHERE protection.society_id = p_society_id
    AND protection.status = 'protected'
    AND protection.review_on IN (p_period_key + 30, p_period_key + 16)
    AND membership.status = 'active';
  WITH unnotified AS (
    INSERT INTO public.directory_rollout_notices (society_id, membership_id)
    SELECT membership.society_id, membership.id
    FROM public.memberships AS membership
    WHERE membership.society_id = p_society_id
      AND membership.status = 'active'
      AND 'resident' = ANY(membership.roles)
    ON CONFLICT DO NOTHING
    RETURNING membership_id
  )
  SELECT count(*) FROM unnotified INTO removals;
  PERFORM private.create_notification(
    p_society_id, membership.user_id, 'directory_phone_retired',
    'Directory phone sharing has ended',
    'Flat numbers remain visible, while resident phone and email contact is no longer public in Directory.',
    'directory_privacy_case', NULL, p_request_id || ':rollout:' || membership.id::text
  )
  FROM public.directory_rollout_notices AS notice
  JOIN public.memberships AS membership
    ON membership.society_id = notice.society_id
    AND membership.id = notice.membership_id
  WHERE notice.society_id = p_society_id
    AND notice.sent_at = (
      SELECT max(latest.sent_at)
      FROM public.directory_rollout_notices AS latest
      WHERE latest.society_id = notice.society_id
        AND latest.membership_id = notice.membership_id
    )
    AND notice.sent_at >= clock_timestamp() - interval '1 minute';
  UPDATE public.directory_protections AS protection
  SET
    status = 'removed',
    removed_at = clock_timestamp(),
    version = protection.version + 1
  WHERE protection.society_id = p_society_id
    AND protection.status = 'removal_pending'
    AND protection.removal_on <= p_period_key
    AND NOT EXISTS (
      SELECT 1
      FROM public.directory_protection_objections AS objection
      WHERE objection.society_id = protection.society_id
        AND objection.protection_id = protection.id
        AND objection.status = 'pending'
    );
  GET DIAGNOSTICS removals = ROW_COUNT;
  RETURN jsonb_build_object('reminders', reminders, 'removals', removals);
END;
$$;
REVOKE ALL ON FUNCTION public.directory_followups_run(uuid, date, text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.directory_followups_run(uuid, date, text)
  TO service_role;
