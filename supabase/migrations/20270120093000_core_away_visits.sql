-- Bind named helper, neighbour and outside visits to exact Away periods.

CREATE TABLE public.away_visits (
  id uuid PRIMARY KEY DEFAULT extensions.gen_random_uuid(),
  society_id uuid NOT NULL,
  schedule_id uuid NOT NULL,
  period_id uuid NOT NULL,
  unit_id uuid NOT NULL,
  visit_kind text NOT NULL CHECK (
    visit_kind IN ('helper', 'neighbour', 'outside')
  ),
  target_membership_id uuid,
  target_staff_id uuid,
  preapproval_id uuid,
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL,
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'accepted', 'declined', 'consumed', 'revoked', 'expired')),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  created_by uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  replied_at timestamptz,
  consumed_at timestamptz,
  revoked_at timestamptz,
  revoked_by uuid REFERENCES public.profiles (id) ON DELETE RESTRICT,
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  client_request_id uuid NOT NULL,
  request_id text NOT NULL CHECK (char_length(request_id) BETWEEN 1 AND 128),
  CONSTRAINT away_visit_schedule_fkey
    FOREIGN KEY (society_id, schedule_id)
    REFERENCES public.away_schedules (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT away_visit_period_fkey
    FOREIGN KEY (society_id, period_id)
    REFERENCES public.away_periods (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT away_visit_unit_fkey
    FOREIGN KEY (society_id, unit_id)
    REFERENCES public.units (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT away_visit_target_membership_fkey
    FOREIGN KEY (society_id, target_membership_id)
    REFERENCES public.memberships (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT away_visit_target_staff_fkey
    FOREIGN KEY (society_id, target_staff_id)
    REFERENCES public.staff_members (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT away_visit_preapproval_fkey
    FOREIGN KEY (society_id, preapproval_id)
    REFERENCES public.visitor_pre_approvals (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT away_visit_dates_check CHECK (ends_at > starts_at),
  CONSTRAINT away_visit_target_check CHECK (
    visit_kind = 'helper' AND target_staff_id IS NOT NULL
      AND target_membership_id IS NULL AND preapproval_id IS NULL
    OR visit_kind = 'neighbour' AND target_membership_id IS NOT NULL
      AND target_staff_id IS NULL AND preapproval_id IS NULL
    OR visit_kind = 'outside' AND preapproval_id IS NOT NULL
      AND target_membership_id IS NULL AND target_staff_id IS NULL
  ),
  UNIQUE (society_id, id),
  UNIQUE (society_id, created_by, client_request_id)
);
CREATE INDEX away_visit_period_idx
  ON public.away_visits (society_id, period_id, status, starts_at, ends_at);
CREATE INDEX away_visit_unit_time_idx
  ON public.away_visits (society_id, unit_id, starts_at, ends_at, status);
CREATE INDEX away_visit_membership_idx
  ON public.away_visits (target_membership_id);
CREATE INDEX away_visit_staff_idx
  ON public.away_visits (target_staff_id);
CREATE INDEX away_visit_preapproval_idx
  ON public.away_visits (preapproval_id);
CREATE INDEX away_visit_creator_idx
  ON public.away_visits (created_by);

CREATE TABLE public.away_invitations (
  id uuid PRIMARY KEY DEFAULT extensions.gen_random_uuid(),
  society_id uuid NOT NULL,
  visit_id uuid NOT NULL,
  token_hash text NOT NULL CHECK (char_length(token_hash) = 64),
  recipient_membership_id uuid,
  status text NOT NULL DEFAULT 'invited'
    CHECK (status IN ('invited', 'claimed', 'expired', 'withdrawn')),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  expires_at timestamptz NOT NULL,
  created_by uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  request_id text NOT NULL CHECK (char_length(request_id) BETWEEN 1 AND 128),
  CONSTRAINT away_invitation_visit_fkey
    FOREIGN KEY (society_id, visit_id)
    REFERENCES public.away_visits (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT away_invitation_recipient_fkey
    FOREIGN KEY (society_id, recipient_membership_id)
    REFERENCES public.memberships (society_id, id) ON DELETE RESTRICT,
  UNIQUE (token_hash),
  UNIQUE (society_id, id)
);
CREATE INDEX away_invitation_expiry_idx
  ON public.away_invitations (society_id, expires_at, status);
CREATE INDEX away_invitation_visit_idx
  ON public.away_invitations (society_id, visit_id);
CREATE INDEX away_invitation_recipient_idx
  ON public.away_invitations (recipient_membership_id);

ALTER TABLE public.away_visits ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.away_invitations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.away_visits, public.away_invitations
  FROM PUBLIC, anon, authenticated, service_role;
CREATE POLICY away_visit_private
  ON public.away_visits FOR ALL TO authenticated USING (false) WITH CHECK (false);
CREATE POLICY away_invitation_private
  ON public.away_invitations FOR ALL TO authenticated USING (false) WITH CHECK (false);
CREATE FUNCTION private.away_visit_preserve_mutation()
RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF current_setting('app.away_retention', true) IS DISTINCT FROM 'on'
  THEN
    RAISE EXCEPTION 'Away visit records are append-only.' USING ERRCODE = '42501';
  END IF;
  RETURN OLD;
END;
$$;
REVOKE ALL ON FUNCTION private.away_visit_preserve_mutation()
  FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER away_visit_no_delete
  BEFORE DELETE ON public.away_visits
  FOR EACH ROW EXECUTE FUNCTION private.away_visit_preserve_mutation();

CREATE FUNCTION public.away_visit_save(
  p_society_id uuid,
  p_schedule_id uuid,
  p_period_id uuid,
  p_visit_kind text,
  p_target_membership_id uuid,
  p_target_staff_id uuid,
  p_preapproval_id uuid,
  p_starts_at timestamptz,
  p_ends_at timestamptz,
  p_client_request_id uuid,
  p_request_id text
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  period public.away_periods;
  result_id uuid;
BEGIN
  SELECT * INTO period
  FROM public.away_periods
  WHERE society_id = p_society_id
    AND schedule_id = p_schedule_id
    AND id = p_period_id
  FOR UPDATE;
  IF NOT FOUND
    OR NOT (
      SELECT COALESCE((eligibility ->> 'canRead')::boolean, false)
      FROM public.household_flat_eligibility_get(
        p_society_id, period.unit_id
      ) AS eligibility
    )
    OR p_starts_at < period.starts_at OR p_ends_at > period.ends_at
    OR p_visit_kind NOT IN ('helper', 'neighbour', 'outside')
  THEN
    RAISE EXCEPTION 'Choose one exact visit inside the selected Away period.'
      USING ERRCODE = '42501';
  END IF;
  IF p_visit_kind = 'neighbour' AND NOT EXISTS (
    SELECT 1
    FROM public.memberships AS target
    JOIN public.unit_occupants AS occupant
      ON occupant.society_id = target.society_id
      AND occupant.membership_id = target.id
    WHERE target.society_id = p_society_id
      AND target.id = p_target_membership_id
      AND target.status = 'active'
      AND target.adult_declared_at IS NOT NULL
      AND occupant.status = 'active'
      AND occupant.unit_id <> period.unit_id
  ) THEN
    RAISE EXCEPTION 'Choose a declared adult neighbour from another flat.'
      USING ERRCODE = '42501';
  END IF;
  IF p_visit_kind = 'helper' AND NOT EXISTS (
    SELECT 1
    FROM public.staff_unit_links AS link
    WHERE link.society_id = p_society_id
      AND link.unit_id = period.unit_id
      AND link.staff_id = p_target_staff_id
      AND link.status = 'active'
  ) THEN
    RAISE EXCEPTION 'Choose an active helper link for this flat.'
      USING ERRCODE = '42501';
  END IF;
  IF p_visit_kind = 'outside' AND NOT EXISTS (
    SELECT 1
    FROM public.visitor_pre_approvals AS pass
    WHERE pass.society_id = p_society_id
      AND pass.id = p_preapproval_id
      AND pass.unit_id = period.unit_id
      AND pass.created_by = auth.uid()
      AND pass.status = 'active'
      AND pass.valid_from <= p_starts_at
      AND pass.valid_to >= p_ends_at
  ) THEN
    RAISE EXCEPTION 'Choose your current active visitor pass.'
      USING ERRCODE = '42501';
  END IF;
  IF EXISTS (
    SELECT 1
    FROM public.away_visits AS overlapping
    WHERE overlapping.society_id = p_society_id
      AND overlapping.unit_id = period.unit_id
      AND overlapping.status IN ('pending', 'accepted')
      AND overlapping.starts_at < p_ends_at
      AND overlapping.ends_at > p_starts_at
      AND (
        p_visit_kind = 'helper' AND overlapping.visit_kind = 'helper'
        OR p_visit_kind <> 'helper' AND overlapping.visit_kind <> 'helper'
      )
  ) THEN
    RAISE EXCEPTION 'Only one caretaker visit is allowed at a time.'
      USING ERRCODE = '23514';
  END IF;
  INSERT INTO public.away_visits (
    society_id, schedule_id, period_id, unit_id, visit_kind,
    target_membership_id, target_staff_id, preapproval_id, starts_at, ends_at,
    status, created_by, client_request_id, request_id
  ) VALUES (
    p_society_id, p_schedule_id, p_period_id, period.unit_id, p_visit_kind,
    p_target_membership_id, p_target_staff_id, p_preapproval_id,
    p_starts_at, p_ends_at,
    CASE WHEN p_visit_kind = 'neighbour' THEN 'pending' ELSE 'accepted' END,
    auth.uid(), p_client_request_id, p_request_id
  )
  ON CONFLICT (society_id, created_by, client_request_id) DO NOTHING
  RETURNING id INTO result_id;
  IF result_id IS NULL THEN
    SELECT id INTO result_id
    FROM public.away_visits
    WHERE society_id = p_society_id
      AND created_by = auth.uid()
      AND client_request_id = p_client_request_id;
    RETURN result_id;
  END IF;
  RETURN result_id;
END;
$$;
REVOKE ALL ON FUNCTION public.away_visit_save(
  uuid, uuid, uuid, text, uuid, uuid, uuid, timestamptz, timestamptz, uuid, text
) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.away_visit_save(
  uuid, uuid, uuid, text, uuid, uuid, uuid, timestamptz, timestamptz, uuid, text
) TO authenticated;

CREATE FUNCTION public.away_visit_respond(
  p_society_id uuid,
  p_visit_id uuid,
  p_accept boolean,
  p_expected_version integer,
  p_request_id text
) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  visit public.away_visits;
BEGIN
  SELECT * INTO visit
  FROM public.away_visits
  WHERE society_id = p_society_id
    AND id = p_visit_id
    AND status = 'pending'
  FOR UPDATE;
  IF NOT FOUND OR visit.version IS DISTINCT FROM p_expected_version
    OR NOT EXISTS (
      SELECT 1
      FROM public.memberships AS membership
      WHERE membership.society_id = p_society_id
        AND membership.id = visit.target_membership_id
        AND membership.user_id = auth.uid()
        AND membership.status = 'active'
        AND membership.adult_declared_at IS NOT NULL
    )
    OR visit.starts_at <= clock_timestamp()
  THEN
    RAISE EXCEPTION 'Visit response authority changed.' USING ERRCODE = '40001';
  END IF;
  UPDATE public.away_visits
  SET
    status = CASE WHEN p_accept THEN 'accepted' ELSE 'declined' END,
    replied_at = clock_timestamp(),
    version = version + 1
  WHERE society_id = p_society_id AND id = p_visit_id;
END;
$$;
REVOKE ALL ON FUNCTION public.away_visit_respond(
  uuid, uuid, boolean, integer, text
) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.away_visit_respond(
  uuid, uuid, boolean, integer, text
) TO authenticated;

CREATE FUNCTION public.away_invitations_issue(
  p_society_id uuid,
  p_visit_id uuid,
  p_token_hash text,
  p_request_id text
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  visit public.away_visits;
  result_id uuid;
BEGIN
  SELECT * INTO visit
  FROM public.away_visits
  WHERE society_id = p_society_id AND id = p_visit_id
    AND visit_kind = 'outside' AND status = 'accepted'
  FOR UPDATE;
  IF NOT FOUND
    OR visit.created_by <> auth.uid()
    OR char_length(p_token_hash) <> 64
    OR visit.starts_at > clock_timestamp() + interval '1 day'
  THEN
    RAISE EXCEPTION 'Outside visit invitation is not available.'
      USING ERRCODE = '42501';
  END IF;
  INSERT INTO public.away_invitations (
    society_id, visit_id, token_hash, expires_at, created_by, request_id
  ) VALUES (
    p_society_id, p_visit_id, p_token_hash,
    least(clock_timestamp() + interval '24 hours', visit.starts_at),
    auth.uid(), p_request_id
  )
  RETURNING id INTO result_id;
  RETURN result_id;
END;
$$;
REVOKE ALL ON FUNCTION public.away_invitations_issue(
  uuid, uuid, text, text
) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.away_invitations_issue(
  uuid, uuid, text, text
) TO authenticated;

CREATE FUNCTION public.away_invitation_claim(
  p_society_id uuid,
  p_token_hash text,
  p_request_id text
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  invitation public.away_invitations;
  membership public.memberships;
  visit public.away_visits;
BEGIN
  SELECT * INTO membership
  FROM public.memberships
  WHERE society_id = p_society_id
    AND user_id = auth.uid()
    AND status = 'active'
    AND adult_declared_at IS NOT NULL;
  SELECT * INTO invitation
  FROM public.away_invitations
  WHERE society_id = p_society_id
    AND token_hash = p_token_hash
    AND status = 'invited'
    AND expires_at > clock_timestamp()
  FOR UPDATE;
  SELECT * INTO visit
  FROM public.away_visits
  WHERE society_id = p_society_id AND id = invitation.visit_id
    AND status = 'accepted';
  IF NOT FOUND OR membership.id IS NULL THEN
    RAISE EXCEPTION 'Invitation is expired or adult confirmation is missing.'
      USING ERRCODE = '42501';
  END IF;
  UPDATE public.away_invitations
  SET status = 'claimed', recipient_membership_id = membership.id
  WHERE society_id = p_society_id AND id = invitation.id;
  RETURN jsonb_build_object(
    'visitId', visit.id,
    'unitId', visit.unit_id,
    'startsAt', visit.starts_at,
    'endsAt', visit.ends_at
  );
END;
$$;
REVOKE ALL ON FUNCTION public.away_invitation_claim(uuid, text, text)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.away_invitation_claim(uuid, text, text)
  TO authenticated;

CREATE FUNCTION public.away_visits_get(
  p_society_id uuid,
  p_unit_id uuid
) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NOT (
    SELECT COALESCE((eligibility ->> 'canRead')::boolean, false)
    FROM public.household_flat_eligibility_get(
      p_society_id, p_unit_id
    ) AS eligibility
  ) THEN
    RAISE EXCEPTION 'Away visit access is not available.' USING ERRCODE = '42501';
  END IF;
  RETURN COALESCE((
    SELECT jsonb_agg(
      jsonb_build_object(
        'id', visit.id,
        'periodId', visit.period_id,
        'visitKind', visit.visit_kind,
        'targetMembershipId', visit.target_membership_id,
        'targetStaffId', visit.target_staff_id,
        'preapprovalId', visit.preapproval_id,
        'startsAt', visit.starts_at,
        'endsAt', visit.ends_at,
        'status', visit.status,
        'version', visit.version
      ) ORDER BY visit.starts_at, visit.id
    )
    FROM public.away_visits AS visit
    WHERE visit.society_id = p_society_id
      AND visit.unit_id = p_unit_id
  ), '[]'::jsonb);
END;
$$;
REVOKE ALL ON FUNCTION public.away_visits_get(uuid, uuid)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.away_visits_get(uuid, uuid)
  TO authenticated;

CREATE FUNCTION public.away_visit_revoke(
  p_society_id uuid,
  p_visit_id uuid,
  p_expected_version integer,
  p_request_id text
) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  visit public.away_visits;
BEGIN
  SELECT * INTO visit
  FROM public.away_visits
  WHERE society_id = p_society_id
    AND id = p_visit_id
    AND status IN ('pending', 'accepted')
  FOR UPDATE;
  IF NOT FOUND OR visit.version IS DISTINCT FROM p_expected_version
    OR NOT (
      SELECT COALESCE((eligibility ->> 'canRead')::boolean, false)
      FROM public.household_flat_eligibility_get(
        p_society_id, visit.unit_id
      ) AS eligibility
    )
  THEN
    RAISE EXCEPTION 'Visit changed or flat authority is unavailable.'
      USING ERRCODE = '40001';
  END IF;
  UPDATE public.away_visits
  SET
    status = 'revoked',
    revoked_at = clock_timestamp(),
    revoked_by = auth.uid(),
    version = version + 1
  WHERE society_id = p_society_id AND id = p_visit_id;
  UPDATE public.away_invitations
  SET status = 'withdrawn'
  WHERE society_id = p_society_id
    AND visit_id = p_visit_id
    AND status = 'invited';
END;
$$;
REVOKE ALL ON FUNCTION public.away_visit_revoke(
  uuid, uuid, integer, text
) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.away_visit_revoke(
  uuid, uuid, integer, text
) TO authenticated;

CREATE FUNCTION public.away_visit_candidates_get(
  p_society_id uuid,
  p_unit_id uuid
) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NOT (
    SELECT COALESCE((eligibility ->> 'canRead')::boolean, false)
    FROM public.household_flat_eligibility_get(
      p_society_id, p_unit_id
    ) AS eligibility
  ) THEN
    RAISE EXCEPTION 'Away visit choices are not available.'
      USING ERRCODE = '42501';
  END IF;
  RETURN jsonb_build_object(
    'neighbours', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'membershipId', membership.id,
        'name', profile.full_name,
        'unitId', occupant.unit_id,
        'unitNumber', unit.number
      ) ORDER BY unit.number, profile.full_name)
      FROM public.unit_occupants AS occupant
      JOIN public.memberships AS membership
        ON membership.society_id = occupant.society_id
        AND membership.id = occupant.membership_id
      JOIN public.units AS unit
        ON unit.society_id = occupant.society_id
        AND unit.id = occupant.unit_id
      LEFT JOIN public.profiles AS profile ON profile.id = membership.user_id
      WHERE occupant.society_id = p_society_id
        AND occupant.unit_id <> p_unit_id
        AND occupant.status = 'active'
        AND membership.status = 'active'
        AND membership.adult_declared_at IS NOT NULL
        AND membership.user_id IS NOT NULL
    ), '[]'::jsonb),
    'helpers', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'staffId', staff.id,
        'name', staff.full_name,
        'staffCode', staff.staff_code
      ) ORDER BY staff.full_name, staff.id)
      FROM public.staff_unit_links AS link
      JOIN public.staff_members AS staff
        ON staff.society_id = link.society_id
        AND staff.id = link.staff_id
      WHERE link.society_id = p_society_id
        AND link.unit_id = p_unit_id
        AND link.status = 'active'
        AND staff.status = 'active'
    ), '[]'::jsonb),
    'passes', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'id', pass.id,
        'visitorName', pass.visitor_name,
        'validFrom', pass.valid_from,
        'validTo', pass.valid_to
      ) ORDER BY pass.valid_from, pass.id)
      FROM public.visitor_pre_approvals AS pass
      WHERE pass.society_id = p_society_id
        AND pass.unit_id = p_unit_id
        AND pass.created_by = auth.uid()
        AND pass.status = 'active'
        AND pass.valid_to > clock_timestamp()
    ), '[]'::jsonb)
  );
END;
$$;
REVOKE ALL ON FUNCTION public.away_visit_candidates_get(uuid, uuid)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.away_visit_candidates_get(uuid, uuid)
  TO authenticated;
