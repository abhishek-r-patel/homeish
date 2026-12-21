-- Invalidate future Away coverage when the original household changes.

CREATE FUNCTION private.away_turnover_revoke()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  UPDATE public.away_periods AS period
  SET status = 'cancelled', version = period.version + 1
  FROM public.away_schedules AS schedule
  WHERE schedule.id = period.schedule_id
    AND schedule.society_id = NEW.society_id
    AND schedule.unit_id = NEW.unit_id
    AND period.status IN ('scheduled', 'active')
    AND period.ends_at > clock_timestamp()
    AND (
      TG_OP = 'INSERT'
        AND NEW.status = 'active'
        AND NOT (NEW.membership_id = ANY(schedule.original_membership_ids))
      OR TG_OP = 'UPDATE'
        AND OLD.status = 'active'
        AND NEW.status <> 'active'
        AND NOT EXISTS (
          SELECT 1
          FROM public.unit_occupants AS continuing
          WHERE continuing.society_id = NEW.society_id
            AND continuing.unit_id = NEW.unit_id
            AND continuing.membership_id = ANY(schedule.original_membership_ids)
            AND continuing.status = 'active'
        )
    );
  UPDATE public.away_schedules AS schedule
  SET
    status = 'draft',
    version = schedule.version + 1
  WHERE schedule.society_id = NEW.society_id
    AND schedule.unit_id = NEW.unit_id
    AND schedule.status IN ('scheduled', 'active')
    AND NOT EXISTS (
      SELECT 1
      FROM public.away_periods AS period
      WHERE period.schedule_id = schedule.id
        AND period.status IN ('scheduled', 'active')
        AND period.ends_at > clock_timestamp()
    );
  UPDATE public.away_visits AS visit
  SET
    status = 'revoked',
    revoked_at = clock_timestamp(),
    version = visit.version + 1
  WHERE visit.society_id = NEW.society_id
    AND visit.unit_id = NEW.unit_id
    AND visit.status IN ('pending', 'accepted')
    AND NOT EXISTS (
      SELECT 1
      FROM public.away_periods AS period
      WHERE period.society_id = visit.society_id
        AND period.id = visit.period_id
        AND period.status IN ('scheduled', 'active')
    );
  UPDATE public.away_invitations
  SET status = 'withdrawn'
  WHERE society_id = NEW.society_id
    AND visit_id IN (
      SELECT id FROM public.away_visits
      WHERE society_id = NEW.society_id
        AND unit_id = NEW.unit_id
        AND status = 'revoked'
    )
    AND status = 'invited';
  PERFORM private.create_notification(
    NEW.society_id, membership.user_id, 'away_turnover',
    'Away plans need review after a household change',
    'Future dates and unused exceptions were stopped. Only original residents may confirm new access.',
    'away_schedule', schedule.id, 'away-turnover:' || NEW.id::text
  )
  FROM public.away_schedules AS schedule
  JOIN LATERAL unnest(schedule.original_membership_ids) AS original_id(id) ON true
  JOIN public.memberships AS membership
    ON membership.society_id = schedule.society_id
    AND membership.id = original_id.id
  WHERE schedule.society_id = NEW.society_id
    AND schedule.unit_id = NEW.unit_id
    AND schedule.status = 'draft'
    AND membership.status = 'active'
    AND membership.user_id <> auth.uid();
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION private.away_turnover_revoke()
  FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER away_turnover_insert
  AFTER INSERT ON public.unit_occupants
  FOR EACH ROW WHEN (NEW.status = 'active')
  EXECUTE FUNCTION private.away_turnover_revoke();
CREATE TRIGGER away_turnover_end
  AFTER UPDATE OF status ON public.unit_occupants
  FOR EACH ROW WHEN (OLD.status = 'active' AND NEW.status <> 'active')
  EXECUTE FUNCTION private.away_turnover_revoke();

CREATE FUNCTION public.away_cancel(
  p_society_id uuid,
  p_schedule_id uuid,
  p_expected_version integer,
  p_request_id text
) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  schedule public.away_schedules;
BEGIN
  SELECT * INTO schedule
  FROM public.away_schedules
  WHERE society_id = p_society_id AND id = p_schedule_id
  FOR UPDATE;
  IF NOT FOUND OR schedule.version IS DISTINCT FROM p_expected_version
    OR NOT (
      SELECT COALESCE((eligibility ->> 'canRead')::boolean, false)
      FROM public.household_flat_eligibility_get(
        p_society_id, schedule.unit_id
      ) AS eligibility
    )
  THEN
    RAISE EXCEPTION 'Away authority changed.' USING ERRCODE = '40001';
  END IF;
  UPDATE public.away_periods
  SET status = 'cancelled', version = version + 1
  WHERE society_id = p_society_id
    AND schedule_id = p_schedule_id
    AND status IN ('scheduled', 'active');
  UPDATE public.away_visits
  SET
    status = 'revoked',
    revoked_at = clock_timestamp(),
    revoked_by = auth.uid(),
    version = version + 1
  WHERE society_id = p_society_id
    AND schedule_id = p_schedule_id
    AND status IN ('pending', 'accepted');
  UPDATE public.away_invitations
  SET status = 'withdrawn'
  WHERE society_id = p_society_id
    AND visit_id IN (
      SELECT id FROM public.away_visits
      WHERE society_id = p_society_id AND schedule_id = p_schedule_id
    )
    AND status = 'invited';
  UPDATE public.away_schedules
  SET
    status = 'cancelled',
    cancelled_at = clock_timestamp(),
    cancelled_by = auth.uid(),
    version = version + 1
  WHERE society_id = p_society_id AND id = p_schedule_id;
END;
$$;
REVOKE ALL ON FUNCTION public.away_cancel(uuid, uuid, integer, text)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.away_cancel(uuid, uuid, integer, text)
  TO authenticated;
