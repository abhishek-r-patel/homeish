-- Store bounded, revocable sharing of one flat's earlier gate history.

CREATE TABLE public.gate_activity_shares (
  id uuid PRIMARY KEY DEFAULT extensions.gen_random_uuid(),
  society_id uuid NOT NULL REFERENCES public.societies (id) ON DELETE RESTRICT,
  unit_id uuid NOT NULL,
  grantor_membership_id uuid NOT NULL,
  recipient_membership_id uuid NOT NULL,
  starts_on date NOT NULL,
  ends_on date NOT NULL,
  status text NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'revoked', 'expired')),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  revoked_at timestamptz,
  revoked_by uuid REFERENCES public.profiles (id) ON DELETE RESTRICT,
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  client_request_id uuid NOT NULL,
  request_id text NOT NULL CHECK (char_length(request_id) BETWEEN 1 AND 128),
  CONSTRAINT gate_share_dates_check
    CHECK (starts_on <= ends_on AND ends_on - starts_on <= 365),
  CONSTRAINT gate_share_unit_fkey
    FOREIGN KEY (society_id, unit_id)
    REFERENCES public.units (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT gate_share_grantor_fkey
    FOREIGN KEY (society_id, grantor_membership_id)
    REFERENCES public.memberships (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT gate_share_recipient_fkey
    FOREIGN KEY (society_id, recipient_membership_id)
    REFERENCES public.memberships (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT gate_share_state_check CHECK (
    status = 'active' AND revoked_at IS NULL AND revoked_by IS NULL
    OR status IN ('revoked', 'expired') AND revoked_at IS NOT NULL
  )
);
CREATE UNIQUE INDEX gate_share_active_idx
  ON public.gate_activity_shares (
    society_id, unit_id, grantor_membership_id,
    recipient_membership_id, starts_on, ends_on
  ) WHERE status = 'active';
CREATE UNIQUE INDEX gate_share_request_idx
  ON public.gate_activity_shares (society_id, client_request_id);
CREATE INDEX gate_share_recipient_idx
  ON public.gate_activity_shares (
    society_id, recipient_membership_id, status, starts_on, ends_on
  );
CREATE INDEX gate_share_unit_idx
  ON public.gate_activity_shares (society_id, unit_id, status);
CREATE INDEX gate_share_grantor_idx
  ON public.gate_activity_shares (grantor_membership_id);
CREATE INDEX gate_share_revoked_idx
  ON public.gate_activity_shares (revoked_by);

ALTER TABLE public.gate_activity_shares ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.gate_activity_shares
  FROM PUBLIC, anon, authenticated, service_role;
CREATE POLICY gate_share_no_direct_access
  ON public.gate_activity_shares
  FOR ALL TO authenticated USING (false) WITH CHECK (false);
CREATE FUNCTION public.gate_activity_share_create(
  p_society_id uuid,
  p_unit_id uuid,
  p_recipient_membership_id uuid,
  p_starts_on date,
  p_ends_on date,
  p_client_request_id uuid,
  p_request_id text
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  authority jsonb;
  grantor public.memberships;
  recipient public.memberships;
  result_id uuid;
BEGIN
  SELECT * INTO grantor
  FROM public.memberships
  WHERE society_id = p_society_id
    AND user_id = auth.uid()
    AND status = 'active'
  FOR UPDATE;
  SELECT * INTO recipient
  FROM public.memberships
  WHERE society_id = p_society_id
    AND id = p_recipient_membership_id
    AND status = 'active'
    AND adult_declared_at IS NOT NULL;
  authority := public.household_flat_eligibility_get(
    p_society_id, p_unit_id
  );
  IF grantor.id IS NULL OR recipient.id IS NULL
    OR COALESCE((authority ->> 'canShare')::boolean, false) IS NOT true
    OR p_starts_on < current_date - interval '365 days'
    OR p_ends_on > current_date OR p_starts_on > p_ends_on
    OR grantor.id = recipient.id
  THEN
    RAISE EXCEPTION 'Choose a current adult household recipient and valid past range.'
      USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (
    SELECT 1
    FROM public.unit_occupants AS recipient_link
    WHERE recipient_link.society_id = p_society_id
      AND recipient_link.unit_id = p_unit_id
      AND recipient_link.membership_id = recipient.id
      AND recipient_link.status = 'active'
      AND recipient_link.relationship IN ('family', 'owner')
  ) THEN
    RAISE EXCEPTION 'The recipient is not an active adult family link.'
      USING ERRCODE = '42501';
  END IF;
  INSERT INTO public.gate_activity_shares (
    society_id, unit_id, grantor_membership_id, recipient_membership_id,
    starts_on, ends_on, client_request_id, request_id
  ) VALUES (
    p_society_id, p_unit_id, grantor.id, recipient.id,
    p_starts_on, p_ends_on, p_client_request_id, p_request_id
  )
  ON CONFLICT (society_id, client_request_id) DO NOTHING
  RETURNING id INTO result_id;
  IF result_id IS NULL THEN
    SELECT id INTO result_id
    FROM public.gate_activity_shares
    WHERE society_id = p_society_id
      AND client_request_id = p_client_request_id;
    RETURN result_id;
  END IF;
  PERFORM private.create_notification(
    p_society_id, recipient.user_id, 'gate_activity_shared',
    'Earlier flat activity was shared with you',
    'The range is read-only and can be revoked immediately by a current adult household member.',
    'gate_activity_share', result_id, p_request_id
  );
  PERFORM private.create_notification(
    p_society_id, membership.user_id, 'gate_activity_shared',
    'Family gate history was shared',
    'Review the recipient, range and immediate revoke control in Profile.',
    'gate_activity_share', result_id, p_request_id
  )
  FROM public.memberships AS membership
  JOIN public.unit_occupants AS occupant
    ON occupant.society_id = membership.society_id
    AND occupant.membership_id = membership.id
  WHERE membership.society_id = p_society_id
    AND membership.status = 'active'
    AND membership.adult_declared_at IS NOT NULL
    AND occupant.unit_id = p_unit_id
    AND occupant.status = 'active'
    AND membership.user_id <> recipient.user_id;
  RETURN result_id;
END;
$$;
REVOKE ALL ON FUNCTION public.gate_activity_share_create(
  uuid, uuid, uuid, date, date, uuid, text
) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.gate_activity_share_create(
  uuid, uuid, uuid, date, date, uuid, text
) TO authenticated;

CREATE FUNCTION public.gate_activity_share_list(
  p_society_id uuid
) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT COALESCE(jsonb_agg(
    jsonb_build_object(
      'id', share.id,
      'unitId', share.unit_id,
      'unitNumber', unit.number,
      'recipientMembershipId', share.recipient_membership_id,
      'recipientName', recipient_profile.full_name,
      'startsOn', share.starts_on,
      'endsOn', share.ends_on,
      'status', share.status,
      'version', share.version,
      'isRecipient', recipient.user_id = auth.uid()
    ) ORDER BY share.created_at DESC, share.id
  ), '[]'::jsonb)
  FROM public.gate_activity_shares AS share
  JOIN public.units AS unit
    ON unit.society_id = share.society_id AND unit.id = share.unit_id
  JOIN public.memberships AS recipient
    ON recipient.society_id = share.society_id
    AND recipient.id = share.recipient_membership_id
  LEFT JOIN public.profiles AS recipient_profile
    ON recipient_profile.id = recipient.user_id
  WHERE share.society_id = p_society_id
    AND (
      recipient.user_id = auth.uid()
      OR EXISTS (
        SELECT 1
        FROM public.unit_occupants AS current_occupant
        JOIN public.memberships AS adult
          ON adult.society_id = current_occupant.society_id
          AND adult.id = current_occupant.membership_id
        WHERE current_occupant.society_id = share.society_id
          AND current_occupant.unit_id = share.unit_id
          AND current_occupant.status = 'active'
          AND adult.user_id = auth.uid()
          AND adult.status = 'active'
          AND adult.adult_declared_at IS NOT NULL
      )
    );
$$;
REVOKE ALL ON FUNCTION public.gate_activity_share_list(uuid)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.gate_activity_share_list(uuid)
  TO authenticated;

CREATE FUNCTION public.gate_activity_share_candidates_get(
  p_society_id uuid,
  p_unit_id uuid
) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NOT (
    SELECT COALESCE((eligibility ->> 'canShare')::boolean, false)
    FROM public.household_flat_eligibility_get(p_society_id, p_unit_id)
      AS eligibility
  ) THEN
    RAISE EXCEPTION 'Share authority is not available.' USING ERRCODE = '42501';
  END IF;
  RETURN COALESCE((
    SELECT jsonb_agg(
      jsonb_build_object(
        'membershipId', membership.id,
        'name', profile.full_name,
        'relationship', occupant.relationship
      ) ORDER BY profile.full_name, membership.id
    )
    FROM public.unit_occupants AS occupant
    JOIN public.memberships AS membership
      ON membership.society_id = occupant.society_id
      AND membership.id = occupant.membership_id
    LEFT JOIN public.profiles AS profile ON profile.id = membership.user_id
    WHERE occupant.society_id = p_society_id
      AND occupant.unit_id = p_unit_id
      AND occupant.status = 'active'
      AND occupant.relationship IN ('family', 'owner')
      AND membership.status = 'active'
      AND membership.adult_declared_at IS NOT NULL
      AND membership.user_id <> auth.uid()
  ), '[]'::jsonb);
END;
$$;
REVOKE ALL ON FUNCTION public.gate_activity_share_candidates_get(uuid, uuid)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.gate_activity_share_candidates_get(uuid, uuid)
  TO authenticated;

CREATE FUNCTION public.gate_activity_share_revoke(
  p_society_id uuid,
  p_share_id uuid,
  p_expected_version integer,
  p_request_id text
) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  share public.gate_activity_shares;
BEGIN
  SELECT * INTO share
  FROM public.gate_activity_shares
  WHERE society_id = p_society_id AND id = p_share_id AND status = 'active'
  FOR UPDATE;
  IF NOT FOUND OR share.version IS DISTINCT FROM p_expected_version
    OR NOT (
      EXISTS (
        SELECT 1
        FROM public.memberships AS adult
        JOIN public.unit_occupants AS occupant
          ON occupant.society_id = adult.society_id
          AND occupant.membership_id = adult.id
        WHERE adult.society_id = p_society_id
          AND adult.user_id = auth.uid()
          AND adult.status = 'active'
          AND adult.adult_declared_at IS NOT NULL
          AND occupant.unit_id = share.unit_id
          AND occupant.status = 'active'
      )
    )
  THEN
    RAISE EXCEPTION 'The share changed or adult revocation authority is missing.'
      USING ERRCODE = '40001';
  END IF;
  UPDATE public.gate_activity_shares
  SET
    status = 'revoked',
    revoked_at = clock_timestamp(),
    revoked_by = auth.uid(),
    version = version + 1
  WHERE society_id = p_society_id AND id = p_share_id;
  INSERT INTO public.audit_logs (
    society_id, actor_id, actor_role, action, entity_type, entity_id,
    "after", request_id
  ) VALUES (
    p_society_id, auth.uid(), 'resident', 'privacy.gate_share.revoke',
    'gate_activity_share', p_share_id::text,
    jsonb_build_object('unitId', share.unit_id), p_request_id
  );
END;
$$;
REVOKE ALL ON FUNCTION public.gate_activity_share_revoke(
  uuid, uuid, integer, text
) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.gate_activity_share_revoke(
  uuid, uuid, integer, text
) TO authenticated;

CREATE FUNCTION private.gate_activity_share_invalidate()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF TG_TABLE_NAME = 'memberships' THEN
    UPDATE public.gate_activity_shares
    SET
      status = 'revoked',
      revoked_at = clock_timestamp(),
      revoked_by = auth.uid(),
      version = version + 1
    WHERE status = 'active'
      AND (
        grantor_membership_id = NEW.id
        OR recipient_membership_id = NEW.id
      );
  ELSE
    UPDATE public.gate_activity_shares
    SET
      status = 'revoked',
      revoked_at = clock_timestamp(),
      revoked_by = auth.uid(),
      version = version + 1
    WHERE status = 'active' AND unit_id = NEW.unit_id;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION private.gate_activity_share_invalidate()
  FROM PUBLIC, anon, authenticated, service_role;

CREATE TRIGGER gate_share_adult_withdrawal
  AFTER UPDATE OF adult_declared_at ON public.memberships
  FOR EACH ROW
  WHEN (OLD.adult_declared_at IS NOT NULL AND NEW.adult_declared_at IS NULL)
  EXECUTE FUNCTION private.gate_activity_share_invalidate();

CREATE TRIGGER gate_share_residence_dispute
  AFTER INSERT ON public.owner_residence_decisions
  FOR EACH ROW
  WHEN (NEW.state = 'disputed')
  EXECUTE FUNCTION private.gate_activity_share_invalidate();
