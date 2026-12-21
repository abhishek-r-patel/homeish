-- Record dated owner residence decisions without inferring title or occupancy.

CREATE TABLE public.owner_residence_decisions (
  id uuid PRIMARY KEY DEFAULT extensions.gen_random_uuid(),
  society_id uuid NOT NULL REFERENCES public.societies (id) ON DELETE RESTRICT,
  unit_id uuid NOT NULL,
  occupant_link_id uuid NOT NULL,
  membership_id uuid NOT NULL,
  state text NOT NULL CHECK (state IN ('pending', 'resident', 'off_site', 'disputed')),
  proposed_state text CHECK (proposed_state IN ('resident', 'off_site')),
  effective_on date NOT NULL,
  evidence_reference text,
  reported_reason text,
  source text NOT NULL CHECK (source IN ('owner_submission', 'admin', 'report')),
  decided_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  submitted_by uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  decided_by uuid REFERENCES public.profiles (id) ON DELETE RESTRICT,
  version integer NOT NULL CHECK (version > 0),
  client_request_id uuid,
  request_id text NOT NULL CHECK (char_length(request_id) BETWEEN 1 AND 128),
  CONSTRAINT owner_residence_occupant_fkey
    FOREIGN KEY (society_id, occupant_link_id)
    REFERENCES public.unit_occupants (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT owner_residence_unit_fkey
    FOREIGN KEY (society_id, unit_id)
    REFERENCES public.units (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT owner_residence_membership_fkey
    FOREIGN KEY (society_id, membership_id)
    REFERENCES public.memberships (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT owner_residence_evidence_check CHECK (
    evidence_reference IS NULL
    OR char_length(btrim(evidence_reference)) BETWEEN 3 AND 500
  ),
  CONSTRAINT owner_residence_reason_check CHECK (
    reported_reason IS NULL
    OR char_length(btrim(reported_reason)) BETWEEN 3 AND 500
  ),
  CONSTRAINT owner_residence_pending_check CHECK (
    state <> 'pending' OR proposed_state IS NOT NULL
  )
);
CREATE UNIQUE INDEX owner_residence_client_request_idx
  ON public.owner_residence_decisions (
    society_id, submitted_by, client_request_id
  );
CREATE INDEX owner_residence_occupant_latest_idx
  ON public.owner_residence_decisions (
    society_id, occupant_link_id, decided_at DESC, id
  );
CREATE INDEX owner_residence_unit_idx
  ON public.owner_residence_decisions (society_id, unit_id, effective_on DESC);
CREATE INDEX owner_residence_membership_idx
  ON public.owner_residence_decisions (society_id, membership_id);
CREATE INDEX owner_residence_submitted_idx
  ON public.owner_residence_decisions (submitted_by);
CREATE INDEX owner_residence_decided_idx
  ON public.owner_residence_decisions (decided_by);

ALTER TABLE public.owner_residence_decisions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.owner_residence_decisions
  FROM PUBLIC, anon, authenticated, service_role;
CREATE POLICY owner_residence_no_direct_access
  ON public.owner_residence_decisions
  FOR ALL TO authenticated USING (false) WITH CHECK (false);
CREATE TRIGGER owner_residence_no_change
  BEFORE UPDATE OR DELETE ON public.owner_residence_decisions
  FOR EACH ROW EXECUTE FUNCTION private.reject_append_only_mutation();

CREATE FUNCTION private.owner_residence_next_version(
  p_society_id uuid,
  p_occupant_link_id uuid
) RETURNS integer
LANGUAGE sql STABLE SET search_path = '' AS $$
  SELECT COALESCE(max(version), 0) + 1
  FROM public.owner_residence_decisions
  WHERE society_id = p_society_id
    AND occupant_link_id = p_occupant_link_id
$$;
REVOKE ALL ON FUNCTION private.owner_residence_next_version(uuid, uuid)
  FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION public.owner_residence_links_get(
  p_society_id uuid,
  p_unit_id uuid
) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  is_admin boolean := private.has_role(p_society_id, ARRAY['admin']::text[]);
BEGIN
  IF is_admin AND p_unit_id IS NULL OR NOT (
    is_admin
    OR EXISTS (
      SELECT 1
      FROM public.unit_occupants AS occupant
      JOIN public.memberships AS membership
        ON membership.society_id = occupant.society_id
        AND membership.id = occupant.membership_id
      WHERE occupant.society_id = p_society_id
        AND (p_unit_id IS NULL OR occupant.unit_id = p_unit_id)
        AND occupant.relationship = 'owner'
        AND occupant.status = 'active'
        AND membership.user_id = auth.uid()
        AND membership.status = 'active'
    )
  ) THEN
    RAISE EXCEPTION 'Owner residence access is not available.'
      USING ERRCODE = '42501';
  END IF;
  RETURN COALESCE((
    SELECT jsonb_agg(
      jsonb_build_object(
        'occupantLinkId', occupant.id,
        'unitId', occupant.unit_id,
        'unitNumber', unit.number,
        'membershipId', occupant.membership_id,
        'ownerName', profile.full_name,
        'isMine', membership.user_id = auth.uid(),
        'startedOn', occupant.started_at,
        'state', decision.state,
        'proposedState', decision.proposed_state,
        'effectiveOn', decision.effective_on,
        'version', COALESCE(decision.version, 0),
        'decidedAt', decision.decided_at
      ) ORDER BY profile.full_name, occupant.id
    )
    FROM public.unit_occupants AS occupant
    JOIN public.units AS unit
      ON unit.society_id = occupant.society_id
      AND unit.id = occupant.unit_id
    JOIN public.memberships AS membership
      ON membership.society_id = occupant.society_id
      AND membership.id = occupant.membership_id
    LEFT JOIN public.profiles AS profile
      ON profile.id = membership.user_id
    LEFT JOIN LATERAL (
      SELECT decision.*
      FROM public.owner_residence_decisions AS decision
      WHERE decision.society_id = p_society_id
        AND decision.occupant_link_id = occupant.id
      ORDER BY decision.decided_at DESC, decision.id DESC
      LIMIT 1
    ) AS decision ON true
    WHERE occupant.society_id = p_society_id
      AND (p_unit_id IS NULL OR occupant.unit_id = p_unit_id)
      AND occupant.relationship = 'owner'
      AND occupant.status = 'active'
      AND (is_admin OR membership.user_id = auth.uid())
  ), '[]'::jsonb);
END;
$$;
REVOKE ALL ON FUNCTION public.owner_residence_links_get(uuid, uuid)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.owner_residence_links_get(uuid, uuid)
  TO authenticated;

CREATE FUNCTION public.owner_residence_submit(
  p_society_id uuid,
  p_occupant_link_id uuid,
  p_proposed_state text,
  p_effective_on date,
  p_evidence_reference text,
  p_client_request_id uuid,
  p_request_id text
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  owner_link public.unit_occupants;
  result_id uuid;
BEGIN
  SELECT occupant.* INTO owner_link
  FROM public.unit_occupants AS occupant
  JOIN public.memberships AS membership
    ON membership.society_id = occupant.society_id
    AND membership.id = occupant.membership_id
  WHERE occupant.society_id = p_society_id
    AND occupant.id = p_occupant_link_id
    AND occupant.relationship = 'owner'
    AND occupant.status = 'active'
    AND membership.user_id = auth.uid()
    AND membership.status = 'active'
  FOR UPDATE OF occupant;
  IF NOT FOUND
    OR p_proposed_state NOT IN ('resident', 'off_site')
    OR p_effective_on IS NULL
    OR p_effective_on < owner_link.started_at
  THEN
    RAISE EXCEPTION 'Choose one verified owner link and permitted state.'
      USING ERRCODE = '22023';
  END IF;
  IF p_effective_on < current_date
    AND char_length(btrim(COALESCE(p_evidence_reference, ''))) < 3
  THEN
    RAISE EXCEPTION 'Dated evidence is required before the submission date.'
      USING ERRCODE = '22023';
  END IF;
  INSERT INTO public.owner_residence_decisions (
    society_id, unit_id, occupant_link_id, membership_id, state,
    proposed_state, effective_on, evidence_reference, source,
    submitted_by, version, client_request_id, request_id
  ) VALUES (
    p_society_id, owner_link.unit_id, owner_link.id, owner_link.membership_id,
    'pending', p_proposed_state, p_effective_on,
    NULLIF(btrim(p_evidence_reference), ''), 'owner_submission',
    auth.uid(),
    private.owner_residence_next_version(p_society_id, owner_link.id),
    p_client_request_id, p_request_id
  )
  ON CONFLICT (society_id, submitted_by, client_request_id) DO NOTHING
  RETURNING id INTO result_id;
  IF result_id IS NULL THEN
    SELECT id INTO result_id
    FROM public.owner_residence_decisions
    WHERE society_id = p_society_id
      AND submitted_by = auth.uid()
      AND client_request_id = p_client_request_id;
  END IF;
  RETURN result_id;
END;
$$;
REVOKE ALL ON FUNCTION public.owner_residence_submit(
  uuid, uuid, text, date, text, uuid, text
) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.owner_residence_submit(
  uuid, uuid, text, date, text, uuid, text
) TO authenticated;

CREATE FUNCTION public.owner_residence_decide(
  p_society_id uuid,
  p_occupant_link_id uuid,
  p_state text,
  p_effective_on date,
  p_evidence_reference text,
  p_expected_version integer,
  p_request_id text
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  owner_link public.unit_occupants;
  current_decision public.owner_residence_decisions;
  result_id uuid;
BEGIN
  PERFORM private.require_active_society_admin(p_society_id);
  SELECT * INTO owner_link
  FROM public.unit_occupants
  WHERE society_id = p_society_id
    AND id = p_occupant_link_id
    AND relationship = 'owner'
    AND status = 'active'
  FOR UPDATE;
  SELECT * INTO current_decision
  FROM public.owner_residence_decisions
  WHERE society_id = p_society_id
    AND occupant_link_id = p_occupant_link_id
  ORDER BY decided_at DESC, id DESC
  LIMIT 1
  FOR UPDATE;
  IF owner_link.id IS NULL
    OR COALESCE(current_decision.version, 0) IS DISTINCT FROM p_expected_version
    OR p_state NOT IN ('resident', 'off_site')
    OR p_effective_on IS NULL
    OR p_effective_on < owner_link.started_at
  THEN
    RAISE EXCEPTION 'Owner residence changed. Refresh the verified link.'
      USING ERRCODE = '40001';
  END IF;
  IF p_effective_on < current_date
    AND char_length(btrim(COALESCE(p_evidence_reference, ''))) < 3
  THEN
    RAISE EXCEPTION 'Dated evidence is required for an earlier effective date.'
      USING ERRCODE = '22023';
  END IF;
  IF p_state = 'resident' AND EXISTS (
    SELECT 1
    FROM public.unit_occupants AS tenant
    WHERE tenant.society_id = p_society_id
      AND tenant.unit_id = owner_link.unit_id
      AND tenant.relationship = 'tenant'
      AND tenant.status = 'active'
  ) THEN
    RAISE EXCEPTION 'An active tenancy blocks owner-resident access.'
      USING ERRCODE = '23514';
  END IF;
  INSERT INTO public.owner_residence_decisions (
    society_id, unit_id, occupant_link_id, membership_id, state,
    effective_on, evidence_reference, source, submitted_by, decided_by,
    version, request_id
  ) VALUES (
    p_society_id, owner_link.unit_id, owner_link.id, owner_link.membership_id,
    p_state, p_effective_on, NULLIF(btrim(p_evidence_reference), ''),
    'admin', auth.uid(), auth.uid(),
    COALESCE(current_decision.version, 0) + 1, p_request_id
  )
  RETURNING id INTO result_id;
  INSERT INTO public.audit_logs (
    society_id, actor_id, actor_role, action, entity_type, entity_id,
    "after", request_id
  ) VALUES (
    p_society_id, auth.uid(), 'admin', 'privacy.owner_residence.decide',
    'owner_residence_decision', result_id::text,
    jsonb_build_object(
      'unitId', owner_link.unit_id,
      'state', p_state,
      'effectiveOn', p_effective_on,
      'selfConfirmed', EXISTS (
        SELECT 1 FROM public.memberships AS membership
        WHERE membership.id = owner_link.membership_id
          AND membership.user_id = auth.uid()
      )
    ),
    p_request_id
  );
  PERFORM private.create_notification(
    p_society_id, recipient.user_id, 'owner_residence_change',
    'Owner residence status changed',
    'Review the dated flat decision. A report of error can pause affected access.',
    'owner_residence_decision', result_id, p_request_id
  )
  FROM (
    SELECT membership.user_id
    FROM public.memberships AS membership
    WHERE membership.society_id = p_society_id
      AND membership.status = 'active'
      AND membership.user_id <> auth.uid()
      AND 'admin' = ANY(membership.roles)
    UNION
    SELECT membership.user_id
    FROM public.unit_occupants AS current_occupant
    JOIN public.memberships AS membership
      ON membership.society_id = current_occupant.society_id
      AND membership.id = current_occupant.membership_id
    WHERE current_occupant.society_id = p_society_id
      AND current_occupant.unit_id = owner_link.unit_id
      AND current_occupant.status = 'active'
      AND membership.status = 'active'
      AND membership.user_id <> auth.uid()
  ) AS recipient
  WHERE recipient.user_id IS NOT NULL;
  RETURN result_id;
END;
$$;
REVOKE ALL ON FUNCTION public.owner_residence_decide(
  uuid, uuid, text, date, text, integer, text
) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.owner_residence_decide(
  uuid, uuid, text, date, text, integer, text
) TO authenticated;

CREATE FUNCTION public.owner_residence_report(
  p_society_id uuid,
  p_occupant_link_id uuid,
  p_reason text,
  p_expected_version integer,
  p_request_id text
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  owner_link public.unit_occupants;
  current_decision public.owner_residence_decisions;
  result_id uuid;
BEGIN
  SELECT occupant.* INTO owner_link
  FROM public.unit_occupants AS occupant
  WHERE occupant.society_id = p_society_id
    AND occupant.id = p_occupant_link_id
    AND occupant.relationship = 'owner'
    AND occupant.status = 'active'
    AND EXISTS (
      SELECT 1
      FROM public.unit_occupants AS affected
      JOIN public.memberships AS membership
        ON membership.society_id = affected.society_id
        AND membership.id = affected.membership_id
      WHERE affected.society_id = occupant.society_id
        AND affected.unit_id = occupant.unit_id
        AND affected.status = 'active'
        AND membership.user_id = auth.uid()
        AND membership.status = 'active'
    )
  FOR UPDATE;
  SELECT * INTO current_decision
  FROM public.owner_residence_decisions
  WHERE society_id = p_society_id
    AND occupant_link_id = p_occupant_link_id
  ORDER BY decided_at DESC, id DESC
  LIMIT 1
  FOR UPDATE;
  IF NOT FOUND
    OR COALESCE(current_decision.version, 0) IS DISTINCT FROM p_expected_version
    OR char_length(btrim(COALESCE(p_reason, ''))) < 3
  THEN
    RAISE EXCEPTION 'The residence decision changed. Refresh before reporting.'
      USING ERRCODE = '40001';
  END IF;
  INSERT INTO public.owner_residence_decisions (
    society_id, unit_id, occupant_link_id, membership_id, state,
    effective_on, reported_reason, source, submitted_by, version, request_id
  ) VALUES (
    p_society_id, owner_link.unit_id, owner_link.id, owner_link.membership_id,
    'disputed', current_date, btrim(p_reason), 'report', auth.uid(),
    COALESCE(current_decision.version, 0) + 1, p_request_id
  )
  RETURNING id INTO result_id;
  INSERT INTO public.audit_logs (
    society_id, actor_id, actor_role, action, entity_type, entity_id,
    "after", request_id
  ) VALUES (
    p_society_id, auth.uid(), 'resident',
    'privacy.owner_residence.dispute', 'owner_residence_decision',
    result_id::text, jsonb_build_object('unitId', owner_link.unit_id),
    p_request_id
  );
  RETURN result_id;
END;
$$;
REVOKE ALL ON FUNCTION public.owner_residence_report(
  uuid, uuid, text, integer, text
) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.owner_residence_report(
  uuid, uuid, text, integer, text
) TO authenticated;

CREATE FUNCTION public.household_flat_eligibility_get(
  p_society_id uuid,
  p_unit_id uuid
) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT COALESCE(jsonb_build_object(
    'membershipId', membership.id,
    'unitId', occupant.unit_id,
    'relationship', occupant.relationship,
    'isAdult', membership.adult_declared_at IS NOT NULL,
    'canRead', CASE occupant.relationship
      WHEN 'owner' THEN decision.state = 'resident'
        AND decision.effective_on <= current_date
        AND NOT EXISTS (
          SELECT 1
          FROM public.unit_occupants AS tenant
          WHERE tenant.society_id = p_society_id
            AND tenant.unit_id = p_unit_id
            AND tenant.relationship = 'tenant'
            AND tenant.status = 'active'
        )
      ELSE true
    END,
    'canShare', membership.adult_declared_at IS NOT NULL AND (
      occupant.relationship = 'owner'
        AND decision.state = 'resident'
        AND decision.effective_on <= current_date
      OR occupant.relationship = 'tenant' AND occupant.is_primary
    ),
    'residenceState', decision.state,
    'residenceVersion', COALESCE(decision.version, 0),
    'eligibleFrom', CASE
      WHEN occupant.relationship = 'owner'
        THEN greatest(occupant.started_at, decision.effective_on)
      ELSE occupant.started_at
    END
  ), 'null'::jsonb)
  FROM public.memberships AS membership
  JOIN public.unit_occupants AS occupant
    ON occupant.society_id = membership.society_id
    AND occupant.membership_id = membership.id
  LEFT JOIN LATERAL (
    SELECT decision.state, decision.effective_on, decision.version
    FROM public.owner_residence_decisions AS decision
    WHERE decision.society_id = occupant.society_id
      AND decision.occupant_link_id = occupant.id
    ORDER BY decision.decided_at DESC, decision.id DESC
    LIMIT 1
  ) AS decision ON true
  WHERE membership.society_id = p_society_id
    AND membership.user_id = auth.uid()
    AND membership.status = 'active'
    AND occupant.unit_id = p_unit_id
    AND occupant.status = 'active'
  ORDER BY
    CASE occupant.relationship WHEN 'tenant' THEN 0 WHEN 'owner' THEN 1 ELSE 2 END,
    occupant.id
  LIMIT 1;
$$;
REVOKE ALL ON FUNCTION public.household_flat_eligibility_get(uuid, uuid)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.household_flat_eligibility_get(uuid, uuid)
  TO authenticated;
