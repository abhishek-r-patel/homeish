-- Enforce selected helper access and the one-time timing-only grant.

CREATE TABLE public.away_helper_requests (
  id uuid PRIMARY KEY DEFAULT extensions.gen_random_uuid(),
  society_id uuid NOT NULL,
  visit_id uuid NOT NULL,
  staff_id uuid NOT NULL,
  unit_id uuid NOT NULL,
  guard_id uuid NOT NULL,
  requested_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  expires_at timestamptz NOT NULL DEFAULT (clock_timestamp() + interval '3 minutes'),
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'allow_once', 'wait', 'cancelled', 'expired', 'consumed')),
  replied_at timestamptz,
  replied_by uuid REFERENCES public.profiles (id) ON DELETE RESTRICT,
  consumed_at timestamptz,
  request_id text NOT NULL CHECK (char_length(request_id) BETWEEN 1 AND 128),
  CONSTRAINT away_helper_visit_fkey
    FOREIGN KEY (society_id, visit_id)
    REFERENCES public.away_visits (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT away_helper_staff_fkey
    FOREIGN KEY (society_id, staff_id)
    REFERENCES public.staff_members (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT away_helper_unit_fkey
    FOREIGN KEY (society_id, unit_id)
    REFERENCES public.units (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT away_helper_guard_fkey
    FOREIGN KEY (society_id, guard_id)
    REFERENCES public.guard_roster (society_id, id) ON DELETE RESTRICT,
  UNIQUE (society_id, id)
);
CREATE UNIQUE INDEX away_helper_pending_visit_idx
  ON public.away_helper_requests (society_id, visit_id)
  WHERE status = 'pending';
CREATE INDEX away_helper_expiry_idx
  ON public.away_helper_requests (society_id, expires_at, status);
CREATE INDEX away_helper_unit_idx
  ON public.away_helper_requests (society_id, unit_id, requested_at DESC);
CREATE INDEX away_helper_staff_idx
  ON public.away_helper_requests (staff_id);
CREATE INDEX away_helper_guard_idx
  ON public.away_helper_requests (guard_id);

ALTER TABLE public.away_helper_requests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.away_helper_requests
  FROM PUBLIC, anon, authenticated, service_role;
CREATE POLICY away_helper_private
  ON public.away_helper_requests FOR ALL TO authenticated USING (false) WITH CHECK (false);

CREATE FUNCTION public.away_helper_request_once(
  p_society_id uuid,
  p_visit_id uuid,
  p_guard_id uuid,
  p_request_id text
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  visit public.away_visits;
  result_id uuid;
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM public.guard_roster AS guard
    JOIN public.memberships AS membership
      ON membership.society_id = guard.society_id
      AND membership.id = guard.membership_id
    WHERE guard.society_id = p_society_id
      AND guard.id = p_guard_id
      AND guard.active
      AND membership.user_id = auth.uid()
      AND membership.status = 'active'
  ) THEN
    RAISE EXCEPTION 'Identified guard is required.' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO visit
  FROM public.away_visits
  WHERE society_id = p_society_id
    AND id = p_visit_id
    AND visit_kind = 'helper'
    AND status = 'accepted'
    AND clock_timestamp() < ends_at
    AND clock_timestamp() >= starts_at - interval '5 minutes';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'The helper visit is not inside its allowed timing window.'
      USING ERRCODE = '23514';
  END IF;
  INSERT INTO public.away_helper_requests (
    society_id, visit_id, staff_id, unit_id, guard_id, request_id
  ) VALUES (
    p_society_id, visit.id, visit.target_staff_id, visit.unit_id,
    p_guard_id, p_request_id
  )
  RETURNING id INTO result_id;
  PERFORM private.create_notification(
    p_society_id, membership.user_id, 'away_helper_timing',
    'One helper timing request needs a reply',
    'Allow once, wait until the booked start or cancel this visit. The prompt expires in three minutes.',
    'away_helper_request', result_id, p_request_id
  )
  FROM public.unit_occupants AS occupant
  JOIN public.memberships AS membership
    ON membership.society_id = occupant.society_id
    AND membership.id = occupant.membership_id
  WHERE occupant.society_id = p_society_id
    AND occupant.unit_id = visit.unit_id
    AND occupant.status = 'active'
    AND membership.status = 'active';
  RETURN result_id;
END;
$$;
REVOKE ALL ON FUNCTION public.away_helper_request_once(uuid, uuid, uuid, text)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.away_helper_request_once(uuid, uuid, uuid, text)
  TO authenticated;

CREATE FUNCTION public.away_helper_respond(
  p_society_id uuid,
  p_request_id_value uuid,
  p_decision text,
  p_request_id text
) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  request public.away_helper_requests;
BEGIN
  SELECT * INTO request
  FROM public.away_helper_requests
  WHERE society_id = p_society_id
    AND id = p_request_id_value
    AND status = 'pending'
    AND expires_at > clock_timestamp()
  FOR UPDATE;
  IF NOT FOUND OR p_decision NOT IN ('allow_once', 'wait', 'cancelled')
    OR NOT (
      SELECT COALESCE((eligibility ->> 'canRead')::boolean, false)
      FROM public.household_flat_eligibility_get(
        p_society_id, request.unit_id
      ) AS eligibility
    )
  THEN
    RAISE EXCEPTION 'Helper timing response is unavailable.'
      USING ERRCODE = '40001';
  END IF;
  UPDATE public.away_helper_requests
  SET
    status = p_decision,
    replied_at = clock_timestamp(),
    replied_by = auth.uid()
  WHERE society_id = p_society_id AND id = p_request_id_value;
END;
$$;
REVOKE ALL ON FUNCTION public.away_helper_respond(uuid, uuid, text, text)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.away_helper_respond(uuid, uuid, text, text)
  TO authenticated;

CREATE FUNCTION public.away_pending_requests_get(
  p_society_id uuid
) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT COALESCE(jsonb_agg(value ORDER BY value ->> 'expiresAt', value ->> 'id'), '[]'::jsonb)
  FROM (
    SELECT jsonb_build_object(
      'requestType', 'visit',
      'id', visit.id,
      'unitNumber', unit.number,
      'startsAt', visit.starts_at,
      'endsAt', visit.ends_at,
      'expiresAt', visit.starts_at,
      'version', visit.version
    ) AS value
    FROM public.away_visits AS visit
    JOIN public.memberships AS membership
      ON membership.society_id = visit.society_id
      AND membership.id = visit.target_membership_id
    JOIN public.units AS unit
      ON unit.society_id = visit.society_id AND unit.id = visit.unit_id
    WHERE visit.society_id = p_society_id
      AND visit.status = 'pending'
      AND visit.starts_at > clock_timestamp()
      AND membership.user_id = auth.uid()
      AND membership.status = 'active'
      AND membership.adult_declared_at IS NOT NULL
    UNION ALL
    SELECT jsonb_build_object(
      'requestType', 'helper',
      'id', request.id,
      'unitNumber', unit.number,
      'startsAt', visit.starts_at,
      'endsAt', visit.ends_at,
      'expiresAt', request.expires_at,
      'version', visit.version
    ) AS value
    FROM public.away_helper_requests AS request
    JOIN public.away_visits AS visit
      ON visit.society_id = request.society_id
      AND visit.id = request.visit_id
    JOIN public.units AS unit
      ON unit.society_id = request.society_id AND unit.id = request.unit_id
    WHERE request.society_id = p_society_id
      AND request.status = 'pending'
      AND request.expires_at > clock_timestamp()
      AND EXISTS (
        SELECT 1
        FROM public.unit_occupants AS occupant
        JOIN public.memberships AS membership
          ON membership.society_id = occupant.society_id
          AND membership.id = occupant.membership_id
        WHERE occupant.society_id = request.society_id
          AND occupant.unit_id = request.unit_id
          AND occupant.status = 'active'
          AND membership.user_id = auth.uid()
          AND membership.status = 'active'
      )
  ) AS requests
$$;
REVOKE ALL ON FUNCTION public.away_pending_requests_get(uuid)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.away_pending_requests_get(uuid)
  TO authenticated;

CREATE FUNCTION private.staff_away_admission_check()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM public.away_periods AS period
    WHERE period.society_id = NEW.society_id
      AND period.unit_id = NEW.unit_id
      AND period.status IN ('scheduled', 'active')
      AND NEW.checked_in_at >= period.starts_at
      AND NEW.checked_in_at < period.ends_at
  ) AND NOT EXISTS (
    SELECT 1
    FROM public.away_visits AS visit
    LEFT JOIN public.away_helper_requests AS request
      ON request.society_id = visit.society_id
      AND request.visit_id = visit.id
      AND request.status = 'allow_once'
      AND request.expires_at > NEW.checked_in_at
      AND request.consumed_at IS NULL
    WHERE visit.society_id = NEW.society_id
      AND visit.unit_id = NEW.unit_id
      AND visit.visit_kind = 'helper'
      AND visit.target_staff_id = NEW.staff_id
      AND visit.status = 'accepted'
      AND NEW.checked_in_at >= visit.starts_at - interval '5 minutes'
      AND NEW.checked_in_at < visit.ends_at
      AND (
        NEW.checked_in_at >= visit.starts_at
        OR request.id IS NOT NULL
      )
  ) THEN
    RAISE EXCEPTION 'Away blocks this helper outside an accepted visit.'
      USING ERRCODE = '42501';
  END IF;
  UPDATE public.away_helper_requests
  SET status = 'consumed', consumed_at = clock_timestamp()
  WHERE society_id = NEW.society_id
    AND staff_id = NEW.staff_id
    AND unit_id = NEW.unit_id
    AND status = 'allow_once'
    AND consumed_at IS NULL;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION private.staff_away_admission_check()
  FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER staff_away_admission
  BEFORE INSERT ON public.staff_attendance
  FOR EACH ROW EXECUTE FUNCTION private.staff_away_admission_check();
