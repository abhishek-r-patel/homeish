-- Complete household authority, stable history paging and reporting controls.
CREATE TABLE public.gate_activity_delegations (
  id uuid PRIMARY KEY DEFAULT extensions.gen_random_uuid(),
  society_id uuid NOT NULL REFERENCES public.societies (id) ON DELETE RESTRICT,
  unit_id uuid NOT NULL,
  tenant_membership_id uuid NOT NULL,
  owner_membership_id uuid NOT NULL,
  status text NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'revoked')),
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  client_request_id uuid NOT NULL,
  request_id text NOT NULL CHECK (char_length(request_id) BETWEEN 1 AND 128),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  created_by uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  revoked_at timestamptz,
  revoked_by uuid REFERENCES public.profiles (id) ON DELETE RESTRICT,
  CONSTRAINT gate_activity_delegations_unit_fkey
    FOREIGN KEY (society_id, unit_id)
    REFERENCES public.units (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT gate_activity_delegations_tenant_fkey
    FOREIGN KEY (society_id, tenant_membership_id)
    REFERENCES public.memberships (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT gate_activity_delegations_owner_fkey
    FOREIGN KEY (society_id, owner_membership_id)
    REFERENCES public.memberships (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT gate_activity_delegations_state_check CHECK (
    status = 'active' AND revoked_at IS NULL AND revoked_by IS NULL
    OR status = 'revoked' AND revoked_at IS NOT NULL AND revoked_by IS NOT NULL
  ),
  CONSTRAINT gate_activity_delegations_members_check
    CHECK (tenant_membership_id <> owner_membership_id),
  UNIQUE (society_id, created_by, client_request_id),
  UNIQUE (society_id, id)
);
CREATE UNIQUE INDEX gate_activity_delegations_active_idx
  ON public.gate_activity_delegations (
    society_id, unit_id, tenant_membership_id, owner_membership_id
  )
  WHERE status = 'active';
CREATE INDEX gate_activity_delegations_unit_idx
  ON public.gate_activity_delegations (society_id, unit_id);
CREATE INDEX gate_activity_delegations_tenant_idx
  ON public.gate_activity_delegations (
    society_id, tenant_membership_id, status
  );
CREATE INDEX gate_activity_delegations_owner_idx
  ON public.gate_activity_delegations (
    society_id, owner_membership_id, status
  );
CREATE INDEX gate_activity_delegations_created_by_idx
  ON public.gate_activity_delegations (created_by);
CREATE INDEX gate_activity_delegations_revoked_by_idx
  ON public.gate_activity_delegations (revoked_by);

ALTER TABLE public.gate_activity_delegations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.gate_activity_delegations
  FROM PUBLIC, anon, authenticated, service_role;
CREATE POLICY gate_activity_delegations_private
  ON public.gate_activity_delegations
  FOR ALL TO authenticated USING (false) WITH CHECK (false);
CREATE TRIGGER gate_activity_delegations_no_change
  BEFORE DELETE ON public.gate_activity_delegations
  FOR EACH ROW EXECUTE FUNCTION private.reject_append_only_mutation();
CREATE TRIGGER gate_activity_delegations_no_truncate
  BEFORE TRUNCATE ON public.gate_activity_delegations
  FOR EACH STATEMENT EXECUTE FUNCTION private.reject_append_only_mutation();

ALTER TABLE public.gate_activity_shares
  ADD COLUMN grantor_occupant_id uuid,
  ADD COLUMN grantor_residence_version integer,
  ADD COLUMN grantor_adult_version integer,
  ADD COLUMN delegation_id uuid,
  ADD CONSTRAINT gate_activity_shares_grantor_occupant_fkey
    FOREIGN KEY (society_id, grantor_occupant_id)
    REFERENCES public.unit_occupants (society_id, id) ON DELETE RESTRICT,
  ADD CONSTRAINT gate_activity_shares_delegation_fkey
    FOREIGN KEY (society_id, delegation_id)
    REFERENCES public.gate_activity_delegations (society_id, id)
    ON DELETE RESTRICT;
CREATE INDEX gate_activity_shares_grantor_occupant_idx
  ON public.gate_activity_shares (society_id, grantor_occupant_id);
CREATE INDEX gate_activity_shares_delegation_idx
  ON public.gate_activity_shares (society_id, delegation_id);

ALTER TABLE public.gate_report_audits
  ADD COLUMN export_rows jsonb
    CHECK (export_rows IS NULL OR jsonb_typeof(export_rows) = 'array');

CREATE FUNCTION private.gate_activity_delegation_valid(
  p_society_id uuid,
  p_unit_id uuid,
  p_owner_membership_id uuid
) RETURNS uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT delegation.id
  FROM public.gate_activity_delegations AS delegation
  JOIN public.unit_occupants AS tenant
    ON tenant.society_id = delegation.society_id
    AND tenant.unit_id = delegation.unit_id
    AND tenant.membership_id = delegation.tenant_membership_id
  JOIN public.memberships AS tenant_membership
    ON tenant_membership.society_id = tenant.society_id
    AND tenant_membership.id = tenant.membership_id
  JOIN public.unit_occupants AS owner
    ON owner.society_id = delegation.society_id
    AND owner.unit_id = delegation.unit_id
    AND owner.membership_id = delegation.owner_membership_id
  JOIN public.memberships AS owner_membership
    ON owner_membership.society_id = owner.society_id
    AND owner_membership.id = owner.membership_id
  WHERE delegation.society_id = p_society_id
    AND delegation.unit_id = p_unit_id
    AND delegation.owner_membership_id = p_owner_membership_id
    AND delegation.status = 'active'
    AND tenant.status = 'active'
    AND tenant.relationship = 'tenant'
    AND tenant.is_primary
    AND tenant_membership.status = 'active'
    AND owner.status = 'active'
    AND owner.relationship = 'owner'
    AND owner_membership.status = 'active'
  ORDER BY delegation.created_at DESC, delegation.id
  LIMIT 1
$$;
REVOKE ALL ON FUNCTION private.gate_activity_delegation_valid(uuid, uuid, uuid)
  FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.household_flat_eligibility_get(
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
        AND decision.effective_on <= private.housekeeping_local_date(p_society_id)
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
    'canShare', membership.adult_declared_at IS NOT NULL
      AND (
        occupant.relationship = 'owner'
          AND decision.state = 'resident'
          AND decision.effective_on <= private.housekeeping_local_date(p_society_id)
        OR occupant.relationship = 'tenant' AND occupant.is_primary
        OR occupant.relationship = 'owner'
          AND decision.state = 'off_site'
          AND decision.effective_on <= private.housekeeping_local_date(p_society_id)
          AND private.gate_activity_delegation_valid(
            p_society_id, p_unit_id, membership.id
          ) IS NOT NULL
      ),
    'canDelegate', occupant.relationship = 'tenant' AND occupant.is_primary,
    'delegated', occupant.relationship = 'owner'
      AND private.gate_activity_delegation_valid(
        p_society_id, p_unit_id, membership.id
      ) IS NOT NULL,
    'residenceState', decision.state,
    'residenceVersion', COALESCE(decision.version, 0),
    'eligibleFrom', CASE
      WHEN occupant.relationship = 'owner'
        AND decision.state = 'off_site'
        AND private.gate_activity_delegation_valid(
          p_society_id, p_unit_id, membership.id
        ) IS NOT NULL
        THEN greatest(
          occupant.started_at,
          decision.effective_on,
          (
            SELECT primary_tenant.started_at
            FROM public.gate_activity_delegations AS delegation
            JOIN public.unit_occupants AS primary_tenant
              ON primary_tenant.society_id = delegation.society_id
              AND primary_tenant.unit_id = delegation.unit_id
              AND primary_tenant.membership_id =
                delegation.tenant_membership_id
            WHERE delegation.id = private.gate_activity_delegation_valid(
              p_society_id, p_unit_id, membership.id
            )
              AND primary_tenant.status = 'active'
          ),
          (
            SELECT (
              delegation.created_at AT TIME ZONE society.timezone
            )::date
            FROM public.gate_activity_delegations AS delegation
            JOIN public.societies AS society
              ON society.id = delegation.society_id
            WHERE delegation.id = private.gate_activity_delegation_valid(
              p_society_id, p_unit_id, membership.id
            )
          )
        )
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

CREATE FUNCTION public.gate_activity_delegation_candidates_get(
  p_society_id uuid,
  p_unit_id uuid
) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NOT COALESCE((
    SELECT (eligibility ->> 'canDelegate')::boolean
    FROM public.household_flat_eligibility_get(
      p_society_id, p_unit_id
    ) AS eligibility
  ), false) THEN
    RAISE EXCEPTION 'Primary tenant authority is required.' USING ERRCODE = '42501';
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
    LEFT JOIN LATERAL (
      SELECT decision.state
      FROM public.owner_residence_decisions AS decision
      WHERE decision.society_id = occupant.society_id
        AND decision.occupant_link_id = occupant.id
      ORDER BY decision.decided_at DESC, decision.id DESC
      LIMIT 1
    ) AS residence ON true
    WHERE occupant.society_id = p_society_id
      AND occupant.unit_id = p_unit_id
      AND occupant.status = 'active'
      AND occupant.relationship = 'owner'
      AND membership.status = 'active'
      AND residence.state = 'off_site'
  ), '[]'::jsonb);
END;
$$;
REVOKE ALL ON FUNCTION public.gate_activity_delegation_candidates_get(uuid, uuid)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.gate_activity_delegation_candidates_get(uuid, uuid)
  TO authenticated;

CREATE FUNCTION public.gate_activity_delegations_list(
  p_society_id uuid
) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM private.require_active_society_member(p_society_id);
  RETURN COALESCE((
    SELECT jsonb_agg(
      jsonb_build_object(
        'id', delegation.id,
        'unitId', delegation.unit_id,
        'unitNumber', unit.number,
        'tenantMembershipId', delegation.tenant_membership_id,
        'tenantName', tenant_profile.full_name,
        'ownerMembershipId', delegation.owner_membership_id,
        'ownerName', owner_profile.full_name,
        'status', delegation.status,
        'version', delegation.version
      ) ORDER BY delegation.created_at DESC, delegation.id
    )
    FROM public.gate_activity_delegations AS delegation
    JOIN public.units AS unit
      ON unit.society_id = delegation.society_id
      AND unit.id = delegation.unit_id
    JOIN public.memberships AS tenant_membership
      ON tenant_membership.society_id = delegation.society_id
      AND tenant_membership.id = delegation.tenant_membership_id
    JOIN public.memberships AS owner_membership
      ON owner_membership.society_id = delegation.society_id
      AND owner_membership.id = delegation.owner_membership_id
    LEFT JOIN public.profiles AS tenant_profile
      ON tenant_profile.id = tenant_membership.user_id
    LEFT JOIN public.profiles AS owner_profile
      ON owner_profile.id = owner_membership.user_id
    WHERE delegation.society_id = p_society_id
      AND (
        tenant_membership.user_id = auth.uid()
        OR owner_membership.user_id = auth.uid()
      )
  ), '[]'::jsonb);
END;
$$;
REVOKE ALL ON FUNCTION public.gate_activity_delegations_list(uuid)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.gate_activity_delegations_list(uuid)
  TO authenticated;

CREATE FUNCTION public.gate_activity_delegation_save(
  p_society_id uuid,
  p_unit_id uuid,
  p_owner_membership_id uuid,
  p_active boolean,
  p_expected_version integer,
  p_client_request_id uuid,
  p_request_id text
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  tenant_membership public.memberships;
  owner_membership public.memberships;
  delegation public.gate_activity_delegations;
  result_id uuid;
BEGIN
  PERFORM pg_advisory_xact_lock(
    hashtextextended(
      p_society_id::text || ':' || p_unit_id::text ||
      ':gate.share.authority',
      0
    )
  );
  SELECT membership.* INTO tenant_membership
  FROM public.memberships AS membership
  JOIN public.unit_occupants AS occupant
    ON occupant.society_id = membership.society_id
    AND occupant.membership_id = membership.id
  WHERE membership.society_id = p_society_id
    AND membership.user_id = auth.uid()
    AND membership.status = 'active'
    AND occupant.unit_id = p_unit_id
    AND occupant.relationship = 'tenant'
    AND occupant.is_primary
    AND occupant.status = 'active'
  FOR UPDATE OF membership, occupant;
  SELECT membership.* INTO owner_membership
  FROM public.memberships AS membership
  JOIN public.unit_occupants AS occupant
    ON occupant.society_id = membership.society_id
    AND occupant.membership_id = membership.id
  JOIN LATERAL (
    SELECT decision.state
    FROM public.owner_residence_decisions AS decision
    WHERE decision.society_id = occupant.society_id
      AND decision.occupant_link_id = occupant.id
    ORDER BY decision.decided_at DESC, decision.id DESC
    LIMIT 1
  ) AS residence ON true
  WHERE membership.society_id = p_society_id
    AND membership.id = p_owner_membership_id
    AND membership.status = 'active'
    AND occupant.unit_id = p_unit_id
    AND occupant.relationship = 'owner'
    AND occupant.status = 'active'
    AND residence.state = 'off_site'
  FOR UPDATE OF membership, occupant;
  IF tenant_membership.id IS NULL OR owner_membership.id IS NULL THEN
    RAISE EXCEPTION 'Choose a current primary tenant and verified off-site owner.'
      USING ERRCODE = '42501';
  END IF;
  SELECT * INTO delegation
  FROM public.gate_activity_delegations
  WHERE society_id = p_society_id
    AND unit_id = p_unit_id
    AND tenant_membership_id = tenant_membership.id
    AND owner_membership_id = owner_membership.id
  ORDER BY created_at DESC, id DESC
  LIMIT 1
  FOR UPDATE;
  SELECT id INTO result_id
  FROM public.gate_activity_delegations
  WHERE society_id = p_society_id
    AND created_by = auth.uid()
    AND client_request_id = p_client_request_id;
  IF result_id IS NOT NULL THEN
    RETURN result_id;
  END IF;
  IF p_active THEN
    IF delegation.id IS NOT NULL AND delegation.status = 'active' THEN
      RETURN delegation.id;
    END IF;
    INSERT INTO public.gate_activity_delegations (
      society_id, unit_id, tenant_membership_id, owner_membership_id,
      client_request_id, request_id, created_by
    ) VALUES (
      p_society_id, p_unit_id, tenant_membership.id, owner_membership.id,
      p_client_request_id, p_request_id, auth.uid()
    )
    RETURNING id INTO result_id;
  ELSE
    IF delegation.id IS NULL
      OR delegation.status <> 'active'
      OR delegation.version IS DISTINCT FROM p_expected_version
    THEN
      RAISE EXCEPTION 'Delegation changed. Refresh before revoking.'
        USING ERRCODE = '40001';
    END IF;
    UPDATE public.gate_activity_delegations
    SET
      status = 'revoked',
      revoked_at = clock_timestamp(),
      revoked_by = auth.uid(),
      version = version + 1
    WHERE society_id = p_society_id AND id = delegation.id
    RETURNING id INTO result_id;
  END IF;
  INSERT INTO public.audit_logs (
    society_id, actor_id, actor_role, action, entity_type, entity_id,
    "after", request_id
  ) VALUES (
    p_society_id, auth.uid(), 'resident', 'privacy.gate_delegation.save',
    'gate_activity_delegation', result_id::text,
    jsonb_build_object(
      'unitId', p_unit_id,
      'ownerMembershipId', p_owner_membership_id,
      'active', p_active
    ),
    p_request_id
  );
  RETURN result_id;
END;
$$;
REVOKE ALL ON FUNCTION public.gate_activity_delegation_save(
  uuid, uuid, uuid, boolean, integer, uuid, text
) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.gate_activity_delegation_save(
  uuid, uuid, uuid, boolean, integer, uuid, text
) TO authenticated;

CREATE FUNCTION private.gate_share_authority_valid(p_share_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.gate_activity_shares AS share
    JOIN public.memberships AS grantor
      ON grantor.society_id = share.society_id
      AND grantor.id = share.grantor_membership_id
    JOIN public.memberships AS recipient
      ON recipient.society_id = share.society_id
      AND recipient.id = share.recipient_membership_id
    JOIN public.unit_occupants AS grantor_link
      ON grantor_link.society_id = share.society_id
      AND grantor_link.id = share.grantor_occupant_id
      AND grantor_link.unit_id = share.unit_id
      AND grantor_link.membership_id = share.grantor_membership_id
    LEFT JOIN LATERAL (
      SELECT decision.state, decision.version, decision.effective_on
      FROM public.owner_residence_decisions AS decision
      WHERE decision.society_id = grantor_link.society_id
        AND decision.occupant_link_id = grantor_link.id
      ORDER BY decision.decided_at DESC, decision.id DESC
      LIMIT 1
    ) AS residence ON true
    LEFT JOIN public.gate_activity_delegations AS delegation
      ON delegation.society_id = share.society_id
      AND delegation.id = share.delegation_id
    WHERE share.id = p_share_id
      AND share.status = 'active'
      AND grantor.status = 'active'
      AND grantor.adult_declared_at IS NOT NULL
      AND grantor.adult_declaration_version =
        share.grantor_adult_version
      AND recipient.status = 'active'
      AND recipient.adult_declared_at IS NOT NULL
      AND grantor_link.status = 'active'
      AND (
        grantor_link.relationship = 'tenant'
          AND grantor_link.is_primary
          AND share.grantor_residence_version = 0
          AND share.delegation_id IS NULL
          AND share.starts_on >= grantor_link.started_at
        OR grantor_link.relationship = 'owner'
          AND residence.state = 'resident'
          AND residence.version = share.grantor_residence_version
          AND share.delegation_id IS NULL
          AND share.starts_on >= greatest(
            grantor_link.started_at,
            residence.effective_on
          )
          AND NOT EXISTS (
            SELECT 1
            FROM public.unit_occupants AS active_tenant
            WHERE active_tenant.society_id = share.society_id
              AND active_tenant.unit_id = share.unit_id
              AND active_tenant.relationship = 'tenant'
              AND active_tenant.status = 'active'
          )
        OR grantor_link.relationship = 'owner'
          AND residence.state = 'off_site'
          AND residence.version = share.grantor_residence_version
          AND delegation.status = 'active'
          AND delegation.owner_membership_id = share.grantor_membership_id
          AND delegation.unit_id = share.unit_id
          AND share.starts_on >= greatest(
            grantor_link.started_at,
            residence.effective_on
          )
          AND EXISTS (
            SELECT 1
            FROM public.unit_occupants AS primary_tenant
            JOIN public.memberships AS tenant_membership
              ON tenant_membership.society_id = primary_tenant.society_id
              AND tenant_membership.id = primary_tenant.membership_id
            WHERE primary_tenant.society_id = delegation.society_id
              AND primary_tenant.unit_id = delegation.unit_id
              AND primary_tenant.membership_id = delegation.tenant_membership_id
              AND primary_tenant.relationship = 'tenant'
              AND primary_tenant.is_primary
              AND primary_tenant.status = 'active'
              AND primary_tenant.started_at <= share.starts_on
              AND (
                delegation.created_at AT TIME ZONE (
                  SELECT society.timezone
                  FROM public.societies AS society
                  WHERE society.id = delegation.society_id
                )
              )::date <= share.starts_on
              AND tenant_membership.status = 'active'
          )
      )
      AND EXISTS (
        SELECT 1
        FROM public.unit_occupants AS recipient_link
        WHERE recipient_link.society_id = share.society_id
          AND recipient_link.unit_id = share.unit_id
          AND recipient_link.membership_id = recipient.id
          AND recipient_link.status = 'active'
          AND recipient_link.relationship IN ('family', 'owner')
      )
  )
$$;
REVOKE ALL ON FUNCTION private.gate_share_authority_valid(uuid)
  FROM PUBLIC, anon, authenticated, service_role;

WITH reconstructable AS (
  SELECT
    share.id,
    occupant.id AS occupant_id,
    COALESCE(residence.version, 0) AS residence_version,
    grantor.adult_declaration_version
  FROM public.gate_activity_shares AS share
  JOIN public.memberships AS grantor
    ON grantor.society_id = share.society_id
    AND grantor.id = share.grantor_membership_id
  JOIN public.unit_occupants AS occupant
    ON occupant.society_id = share.society_id
    AND occupant.unit_id = share.unit_id
    AND occupant.membership_id = share.grantor_membership_id
    AND occupant.status = 'active'
  LEFT JOIN LATERAL (
    SELECT decision.state, decision.version, decision.effective_on
    FROM public.owner_residence_decisions AS decision
    WHERE decision.society_id = occupant.society_id
      AND decision.occupant_link_id = occupant.id
    ORDER BY decision.decided_at DESC, decision.id DESC
    LIMIT 1
  ) AS residence ON true
  WHERE share.status = 'active'
    AND grantor.status = 'active'
    AND grantor.adult_declared_at IS NOT NULL
    AND (
      occupant.relationship = 'tenant' AND occupant.is_primary
        AND share.starts_on >= occupant.started_at
      OR occupant.relationship = 'owner'
        AND residence.state = 'resident'
        AND share.starts_on >= greatest(
          occupant.started_at,
          residence.effective_on
        )
        AND NOT EXISTS (
          SELECT 1
          FROM public.unit_occupants AS active_tenant
          WHERE active_tenant.society_id = share.society_id
            AND active_tenant.unit_id = share.unit_id
            AND active_tenant.relationship = 'tenant'
            AND active_tenant.status = 'active'
        )
    )
)
UPDATE public.gate_activity_shares AS share
SET
  grantor_occupant_id = reconstructable.occupant_id,
  grantor_residence_version = reconstructable.residence_version,
  grantor_adult_version = reconstructable.adult_declaration_version
FROM reconstructable
WHERE share.id = reconstructable.id;

UPDATE public.gate_activity_shares AS share
SET
  status = 'revoked',
  revoked_at = clock_timestamp(),
  revoked_by = grantor.user_id,
  version = version + 1
FROM public.memberships AS grantor
WHERE share.status = 'active'
  AND grantor.society_id = share.society_id
  AND grantor.id = share.grantor_membership_id
  AND NOT private.gate_share_authority_valid(share.id);

CREATE OR REPLACE FUNCTION public.gate_activity_share_create(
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
  grantor_link public.unit_occupants;
  recipient public.memberships;
  residence_version integer := 0;
  delegation_id uuid;
  result_id uuid;
BEGIN
  PERFORM pg_advisory_xact_lock(
    hashtextextended(
      p_society_id::text || ':' || p_unit_id::text ||
      ':gate.share.authority',
      0
    )
  );
  SELECT membership.*
  INTO grantor
  FROM public.memberships AS membership
  JOIN public.unit_occupants AS occupant
    ON occupant.society_id = membership.society_id
    AND occupant.membership_id = membership.id
  WHERE membership.society_id = p_society_id
    AND membership.user_id = auth.uid()
    AND membership.status = 'active'
    AND occupant.unit_id = p_unit_id
    AND occupant.status = 'active'
  ORDER BY
    CASE occupant.relationship WHEN 'tenant' THEN 0 WHEN 'owner' THEN 1 ELSE 2 END,
    occupant.id
  LIMIT 1
  FOR UPDATE OF membership, occupant;
  SELECT occupant.* INTO grantor_link
  FROM public.unit_occupants AS occupant
  WHERE occupant.society_id = p_society_id
    AND occupant.membership_id = grantor.id
    AND occupant.unit_id = p_unit_id
    AND occupant.status = 'active'
  ORDER BY
    CASE occupant.relationship WHEN 'tenant' THEN 0 WHEN 'owner' THEN 1 ELSE 2 END,
    occupant.id
  LIMIT 1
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
  SELECT COALESCE(decision.version, 0)
  INTO residence_version
  FROM public.owner_residence_decisions AS decision
  WHERE decision.society_id = p_society_id
    AND decision.occupant_link_id = grantor_link.id
  ORDER BY decision.decided_at DESC, decision.id DESC
  LIMIT 1;
  delegation_id := private.gate_activity_delegation_valid(
    p_society_id, p_unit_id, grantor.id
  );
  IF grantor.id IS NULL OR grantor_link.id IS NULL OR recipient.id IS NULL
    OR COALESCE((authority ->> 'canShare')::boolean, false) IS NOT true
    OR p_starts_on < (authority ->> 'eligibleFrom')::date
    OR p_starts_on < private.housekeeping_local_date(p_society_id) - 365
    OR p_ends_on > private.housekeeping_local_date(p_society_id)
    OR p_starts_on > p_ends_on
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
    starts_on, ends_on, client_request_id, request_id,
    grantor_occupant_id, grantor_residence_version,
    grantor_adult_version, delegation_id
  ) VALUES (
    p_society_id, p_unit_id, grantor.id, recipient.id,
    p_starts_on, p_ends_on, p_client_request_id, p_request_id,
    grantor_link.id, residence_version,
    grantor.adult_declaration_version, delegation_id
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

CREATE OR REPLACE FUNCTION public.gate_activity_share_candidates_get(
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

CREATE OR REPLACE FUNCTION public.gate_activity_share_list(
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
        AND recipient.status = 'active'
        AND recipient.adult_declared_at IS NOT NULL
        AND private.gate_share_authority_valid(share.id)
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

CREATE OR REPLACE FUNCTION private.gate_activity_share_invalidate()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  unit_row record;
BEGIN
  IF TG_TABLE_NAME = 'memberships' THEN
    FOR unit_row IN
      SELECT DISTINCT occupant.unit_id
      FROM public.unit_occupants AS occupant
      WHERE occupant.society_id = NEW.society_id
        AND occupant.membership_id = NEW.id
        AND occupant.status = 'active'
      ORDER BY occupant.unit_id
    LOOP
      PERFORM pg_advisory_xact_lock(
        hashtextextended(
          NEW.society_id::text || ':' || unit_row.unit_id::text ||
          ':gate.share.authority',
          0
        )
      );
    END LOOP;
    UPDATE public.gate_activity_shares
    SET
      status = 'revoked',
      revoked_at = clock_timestamp(),
      revoked_by = COALESCE(auth.uid(), NEW.user_id),
      version = version + 1
    WHERE status = 'active'
      AND (
        grantor_membership_id = NEW.id
        OR recipient_membership_id = NEW.id
      );
    UPDATE public.gate_activity_delegations
    SET
      status = 'revoked',
      revoked_at = clock_timestamp(),
      revoked_by = COALESCE(auth.uid(), NEW.user_id),
      version = version + 1
    WHERE status = 'active'
      AND (
        tenant_membership_id = NEW.id
        OR owner_membership_id = NEW.id
      );
    UPDATE public.away_visits
    SET
      status = 'revoked',
      revoked_at = clock_timestamp(),
      revoked_by = COALESCE(auth.uid(), NEW.user_id),
      version = version + 1
    WHERE status IN ('pending', 'accepted')
      AND visit_kind = 'neighbour'
      AND target_membership_id = NEW.id;
    UPDATE public.away_invitations
    SET status = 'withdrawn'
    WHERE status IN ('invited', 'claimed')
      AND (
        recipient_membership_id = NEW.id
        OR visit_id IN (
          SELECT visit.id
          FROM public.away_visits AS visit
          WHERE visit.visit_kind = 'neighbour'
            AND visit.target_membership_id = NEW.id
        )
      );
  ELSIF TG_TABLE_NAME = 'owner_residence_decisions' THEN
    PERFORM pg_advisory_xact_lock(
      hashtextextended(
        NEW.society_id::text || ':' || NEW.unit_id::text ||
        ':gate.share.authority',
        0
      )
    );
    UPDATE public.gate_activity_shares
    SET
      status = 'revoked',
      revoked_at = clock_timestamp(),
      revoked_by = COALESCE(auth.uid(), NEW.submitted_by),
      version = version + 1
    WHERE status = 'active'
      AND (
        grantor_membership_id = NEW.membership_id
        OR unit_id = NEW.unit_id
      );
    UPDATE public.gate_activity_delegations
    SET
      status = 'revoked',
      revoked_at = clock_timestamp(),
      revoked_by = COALESCE(auth.uid(), NEW.submitted_by),
      version = version + 1
    WHERE status = 'active'
      AND (
        owner_membership_id = NEW.membership_id
        OR unit_id = NEW.unit_id
      );
  ELSE
    IF TG_OP = 'INSERT' THEN
      PERFORM pg_advisory_xact_lock(
        hashtextextended(
          NEW.society_id::text || ':' || NEW.unit_id::text ||
          ':gate.share.authority',
          0
        )
      );
    ELSE
      IF OLD.unit_id <= NEW.unit_id THEN
        PERFORM pg_advisory_xact_lock(
          hashtextextended(
            OLD.society_id::text || ':' || OLD.unit_id::text ||
            ':gate.share.authority',
            0
          )
        );
        IF OLD.unit_id <> NEW.unit_id THEN
          PERFORM pg_advisory_xact_lock(
            hashtextextended(
              NEW.society_id::text || ':' || NEW.unit_id::text ||
              ':gate.share.authority',
              0
            )
          );
        END IF;
      ELSE
        PERFORM pg_advisory_xact_lock(
          hashtextextended(
            NEW.society_id::text || ':' || NEW.unit_id::text ||
            ':gate.share.authority',
            0
          )
        );
        PERFORM pg_advisory_xact_lock(
          hashtextextended(
            OLD.society_id::text || ':' || OLD.unit_id::text ||
            ':gate.share.authority',
            0
          )
        );
      END IF;
    END IF;
    UPDATE public.gate_activity_shares
    SET
      status = 'revoked',
      revoked_at = clock_timestamp(),
      revoked_by = COALESCE(auth.uid(), NEW.updated_by, NEW.created_by),
      version = version + 1
    WHERE status = 'active'
      AND (
        unit_id = NEW.unit_id
        OR TG_OP = 'UPDATE' AND unit_id = OLD.unit_id
      );
    UPDATE public.gate_activity_delegations
    SET
      status = 'revoked',
      revoked_at = clock_timestamp(),
      revoked_by = COALESCE(auth.uid(), NEW.updated_by, NEW.created_by),
      version = version + 1
    WHERE status = 'active'
      AND (
        unit_id = NEW.unit_id
        OR TG_OP = 'UPDATE' AND unit_id = OLD.unit_id
      );
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION private.gate_activity_share_invalidate()
  FROM PUBLIC, anon, authenticated, service_role;

DROP TRIGGER gate_share_residence_dispute
  ON public.owner_residence_decisions;
CREATE TRIGGER gate_share_residence_change
  AFTER INSERT ON public.owner_residence_decisions
  FOR EACH ROW EXECUTE FUNCTION private.gate_activity_share_invalidate();

DROP TRIGGER gate_share_adult_withdrawal ON public.memberships;
CREATE TRIGGER gate_share_membership_authority_change
  AFTER UPDATE OF status, adult_declared_at, adult_declaration_version
  ON public.memberships
  FOR EACH ROW
  WHEN (
    OLD.status IS DISTINCT FROM NEW.status
    OR OLD.adult_declared_at IS DISTINCT FROM NEW.adult_declared_at
    OR OLD.adult_declaration_version IS DISTINCT FROM
      NEW.adult_declaration_version
  )
  EXECUTE FUNCTION private.gate_activity_share_invalidate();

CREATE TRIGGER gate_share_occupancy_change
  AFTER UPDATE OF
    status, relationship, is_primary, unit_id, membership_id, started_at
  ON public.unit_occupants
  FOR EACH ROW
  WHEN (
    OLD.status IS DISTINCT FROM NEW.status
    OR OLD.relationship IS DISTINCT FROM NEW.relationship
    OR OLD.is_primary IS DISTINCT FROM NEW.is_primary
    OR OLD.unit_id IS DISTINCT FROM NEW.unit_id
    OR OLD.membership_id IS DISTINCT FROM NEW.membership_id
    OR OLD.started_at IS DISTINCT FROM NEW.started_at
  )
  EXECUTE FUNCTION private.gate_activity_share_invalidate();

CREATE TRIGGER gate_share_occupancy_insert
  AFTER INSERT ON public.unit_occupants
  FOR EACH ROW
  WHEN (NEW.status = 'active')
  EXECUTE FUNCTION private.gate_activity_share_invalidate();

CREATE FUNCTION private.gate_delegation_invalidate()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  UPDATE public.gate_activity_shares
  SET
    status = 'revoked',
    revoked_at = clock_timestamp(),
    revoked_by = NEW.revoked_by,
    version = version + 1
  WHERE status = 'active'
    AND delegation_id = NEW.id;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION private.gate_delegation_invalidate()
  FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER gate_delegation_revocation
  AFTER UPDATE OF status ON public.gate_activity_delegations
  FOR EACH ROW
  WHEN (OLD.status = 'active' AND NEW.status = 'revoked')
  EXECUTE FUNCTION private.gate_delegation_invalidate();

CREATE OR REPLACE FUNCTION public.gate_activity_list(
  p_society_id uuid,
  p_unit_id uuid,
  p_from timestamptz,
  p_to timestamptz,
  p_source_kind text,
  p_limit integer,
  p_offset integer
) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  is_admin boolean := private.has_role(p_society_id, ARRAY['admin']::text[]);
  own_access boolean := false;
  own_from date;
  shared_access boolean := false;
  timezone_name text;
BEGIN
  IF p_from IS NULL OR p_to IS NULL OR p_from > p_to
    OR p_to - p_from > interval '366 days'
    OR p_limit < 1 OR p_limit > 100
    OR p_offset < 0 OR p_offset > 10000
    OR p_source_kind IS NOT NULL
      AND p_source_kind NOT IN ('visitor', 'delivery', 'staff', 'helper')
  THEN
    RAISE EXCEPTION 'Choose a bounded gate-history range.' USING ERRCODE = '22023';
  END IF;
  SELECT society.timezone INTO timezone_name
  FROM public.societies AS society
  WHERE society.id = p_society_id;
  IF p_unit_id IS NOT NULL THEN
    SELECT
      COALESCE((eligibility ->> 'canRead')::boolean, false),
      (eligibility ->> 'eligibleFrom')::date
    INTO own_access, own_from
    FROM public.household_flat_eligibility_get(
      p_society_id, p_unit_id
    ) AS eligibility;
    shared_access := EXISTS (
      SELECT 1
      FROM public.gate_activity_shares AS share
      JOIN public.memberships AS recipient
        ON recipient.society_id = share.society_id
        AND recipient.id = share.recipient_membership_id
      WHERE share.society_id = p_society_id
        AND share.unit_id = p_unit_id
        AND share.status = 'active'
        AND recipient.user_id = auth.uid()
        AND recipient.status = 'active'
        AND recipient.adult_declared_at IS NOT NULL
        AND share.starts_on <= (p_to AT TIME ZONE timezone_name)::date
        AND share.ends_on >= (p_from AT TIME ZONE timezone_name)::date
        AND private.gate_share_authority_valid(share.id)
    );
  END IF;
  IF NOT is_admin
    AND (p_unit_id IS NULL OR NOT own_access AND NOT shared_access)
  THEN
    RAISE EXCEPTION 'Gate history access is not available.' USING ERRCODE = '42501';
  END IF;
  RETURN COALESCE((
    SELECT jsonb_agg(
      row_value ORDER BY
        row_value ->> 'occurredAt' DESC,
        row_value ->> 'id' DESC
    )
    FROM (
      SELECT jsonb_build_object(
        'id', event.id,
        'societyId', event.society_id,
        'unitId', event.unit_id,
        'unitNumber', unit.number,
        'sourceKind', event.source_kind,
        'sourceId', event.source_id,
        'factKind', event.fact_kind,
        'outcome', event.outcome,
        'occurredAt', event.occurred_at,
        'actorName', actor.full_name,
        'decisionMakerName', decision_maker.full_name,
        'guardName', guard.name,
        'subjectName', CASE event.source_kind
          WHEN 'visitor' THEN visitor.visitor_name
          WHEN 'delivery' THEN COALESCE(delivery.delivery_person, delivery.company)
          WHEN 'staff' THEN staff.full_name
        END
      ) AS row_value
      FROM public.gate_activity_events AS event
      JOIN public.units AS unit
        ON unit.society_id = event.society_id AND unit.id = event.unit_id
      LEFT JOIN public.profiles AS actor ON actor.id = event.actor_user_id
      LEFT JOIN public.profiles AS decision_maker
        ON decision_maker.id = event.decision_maker_id
      LEFT JOIN public.guard_roster AS guard
        ON guard.society_id = event.society_id AND guard.id = event.guard_id
      LEFT JOIN public.visitor_entries AS visitor
        ON visitor.society_id = event.society_id
        AND visitor.id = event.source_id
        AND event.source_kind = 'visitor'
      LEFT JOIN public.delivery_entries AS delivery
        ON delivery.society_id = event.society_id
        AND delivery.id = event.source_id
        AND event.source_kind = 'delivery'
      LEFT JOIN public.staff_attendance AS attendance
        ON attendance.society_id = event.society_id
        AND attendance.id = event.source_id
        AND event.source_kind = 'staff'
      LEFT JOIN public.staff_members AS staff
        ON staff.society_id = attendance.society_id
        AND staff.id = attendance.staff_id
      WHERE event.society_id = p_society_id
        AND (p_unit_id IS NULL OR event.unit_id = p_unit_id)
        AND event.occurred_at >= p_from
        AND event.occurred_at <= p_to
        AND (p_source_kind IS NULL OR event.source_kind = p_source_kind)
        AND (
          event.source_kind <> 'staff' OR NOT EXISTS (
            SELECT 1
            FROM public.staff_visit_audiences AS helper
            WHERE helper.society_id = event.society_id
              AND helper.attendance_id = event.source_id
          )
        )
        AND (
          is_admin
          OR own_access
            AND (event.occurred_at AT TIME ZONE timezone_name)::date >= own_from
          OR EXISTS (
            SELECT 1
            FROM public.gate_activity_shares AS share
            JOIN public.memberships AS recipient
              ON recipient.society_id = share.society_id
              AND recipient.id = share.recipient_membership_id
            WHERE share.society_id = event.society_id
              AND share.unit_id = event.unit_id
              AND share.status = 'active'
              AND recipient.user_id = auth.uid()
              AND recipient.status = 'active'
              AND recipient.adult_declared_at IS NOT NULL
              AND private.gate_share_authority_valid(share.id)
              AND (event.occurred_at AT TIME ZONE timezone_name)::date
                BETWEEN share.starts_on AND share.ends_on
          )
        )
      ORDER BY event.occurred_at DESC, event.id DESC
      LIMIT p_limit OFFSET p_offset
    ) AS rows
  ), '[]'::jsonb);
END;
$$;
REVOKE ALL ON FUNCTION public.gate_activity_list(
  uuid, uuid, timestamptz, timestamptz, text, integer, integer
) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.gate_activity_list(
  uuid, uuid, timestamptz, timestamptz, text, integer, integer
) TO authenticated;
REVOKE ALL ON FUNCTION private.gate_activity_list(
  uuid, uuid, timestamptz, timestamptz, text, integer, integer
) FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.gate_activity_summary(
  p_society_id uuid,
  p_unit_id uuid,
  p_days integer,
  p_source_kind text
) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  is_admin boolean := private.has_role(p_society_id, ARRAY['admin']::text[]);
  can_read boolean := false;
  own_from date;
  timezone_name text;
  current_from timestamptz;
  current_to timestamptz;
  result jsonb;
BEGIN
  IF p_days NOT IN (7, 30, 90)
    OR p_source_kind IS NOT NULL
      AND p_source_kind NOT IN ('visitor', 'delivery', 'staff', 'helper')
  THEN
    RAISE EXCEPTION 'Choose a supported gate comparison.' USING ERRCODE = '22023';
  END IF;
  IF p_unit_id IS NOT NULL THEN
    SELECT
      COALESCE((eligibility ->> 'canRead')::boolean, false),
      (eligibility ->> 'eligibleFrom')::date
    INTO can_read, own_from
    FROM public.household_flat_eligibility_get(
      p_society_id, p_unit_id
    ) AS eligibility;
  END IF;
  IF NOT is_admin AND (p_unit_id IS NULL OR NOT can_read) THEN
    RAISE EXCEPTION 'Gate summary access is not available.'
      USING ERRCODE = '42501';
  END IF;
  SELECT society.timezone INTO timezone_name
  FROM public.societies AS society
  WHERE society.id = p_society_id;
  current_to := (
    private.housekeeping_local_date(p_society_id) + 1
  )::timestamp AT TIME ZONE timezone_name;
  current_from := (
    private.housekeeping_local_date(p_society_id) - (p_days - 1)
  )::timestamp AT TIME ZONE timezone_name;
  WITH periods AS (
    SELECT 'current' AS period, current_from AS starts_at, current_to AS ends_at
    UNION ALL
    SELECT 'previous',
      current_from - make_interval(days => p_days),
      current_from
  ), totals AS (
    SELECT
      period.period,
      count(event.id) AS events,
      count(event.id) FILTER (WHERE event.fact_kind = 'request') AS requests,
      count(event.id) FILTER (WHERE event.fact_kind = 'entered') AS entries,
      count(event.id) FILTER (
        WHERE event.outcome IN ('denied', 'refused', 'left_at_gate')
      ) AS refusals,
      count(event.id) FILTER (
        WHERE event.fact_kind = 'request' AND NOT EXISTS (
          SELECT 1
          FROM public.gate_activity_events AS decision
          WHERE decision.society_id = event.society_id
            AND decision.source_kind = event.source_kind
            AND decision.source_id = event.source_id
            AND decision.fact_kind = 'decision'
        )
      ) AS unanswered,
      count(event.id) FILTER (
        WHERE event.outcome = 'not_recorded'
      ) AS not_recorded,
      avg(
        EXTRACT(EPOCH FROM (decision.occurred_at - event.occurred_at)) / 60
      ) FILTER (WHERE event.fact_kind = 'request') AS mean_decision_minutes
    FROM periods AS period
    LEFT JOIN public.gate_activity_events AS event
      ON event.society_id = p_society_id
      AND event.occurred_at >= period.starts_at
      AND event.occurred_at < period.ends_at
      AND (p_unit_id IS NULL OR event.unit_id = p_unit_id)
      AND (
        is_admin
        OR (event.occurred_at AT TIME ZONE timezone_name)::date >= own_from
      )
      AND (p_source_kind IS NULL OR event.source_kind = p_source_kind)
      AND (
        event.source_kind <> 'staff' OR NOT EXISTS (
          SELECT 1
          FROM public.staff_visit_audiences AS helper
          WHERE helper.society_id = event.society_id
            AND helper.attendance_id = event.source_id
        )
      )
      AND (
        event.source_kind <> 'staff' OR NOT EXISTS (
          SELECT 1
          FROM public.staff_visit_audiences AS helper
          WHERE helper.society_id = event.society_id
            AND helper.attendance_id = event.source_id
        )
      )
    LEFT JOIN LATERAL (
      SELECT first_decision.occurred_at
      FROM public.gate_activity_events AS first_decision
      WHERE first_decision.society_id = event.society_id
        AND first_decision.source_kind = event.source_kind
        AND first_decision.source_id = event.source_id
        AND first_decision.fact_kind = 'decision'
      ORDER BY first_decision.occurred_at, first_decision.id
      LIMIT 1
    ) AS decision ON true
    GROUP BY period.period
  ), source_groups AS (
    SELECT
      source.kind,
      count(event.id) FILTER (
        WHERE event.occurred_at >= current_from
          AND event.occurred_at < current_to
      ) AS current_count,
      count(event.id) FILTER (
        WHERE event.occurred_at >= current_from - make_interval(days => p_days)
          AND event.occurred_at < current_from
      ) AS previous_count
    FROM (VALUES ('visitor'), ('delivery'), ('staff'), ('helper')) AS source(kind)
    LEFT JOIN public.gate_activity_events AS event
      ON event.society_id = p_society_id
      AND event.source_kind = source.kind
      AND event.occurred_at >= current_from - make_interval(days => p_days)
      AND event.occurred_at < current_to
      AND (p_unit_id IS NULL OR event.unit_id = p_unit_id)
      AND (
        is_admin
        OR (event.occurred_at AT TIME ZONE timezone_name)::date >= own_from
      )
      AND (p_source_kind IS NULL OR event.source_kind = p_source_kind)
      AND (
        event.source_kind <> 'staff' OR NOT EXISTS (
          SELECT 1
          FROM public.staff_visit_audiences AS helper
          WHERE helper.society_id = event.society_id
            AND helper.attendance_id = event.source_id
        )
      )
    GROUP BY source.kind
  ), guard_groups AS (
    SELECT
      COALESCE(guard.name, 'Not attributed') AS label,
      count(event.id) FILTER (
        WHERE event.occurred_at >= current_from
          AND event.occurred_at < current_to
      ) AS current_count,
      count(event.id) FILTER (
        WHERE event.occurred_at >= current_from - make_interval(days => p_days)
          AND event.occurred_at < current_from
      ) AS previous_count
    FROM public.gate_activity_events AS event
    LEFT JOIN public.guard_roster AS guard
      ON guard.society_id = event.society_id
      AND guard.id = event.guard_id
    WHERE event.society_id = p_society_id
      AND event.occurred_at >= current_from - make_interval(days => p_days)
      AND event.occurred_at < current_to
      AND (p_unit_id IS NULL OR event.unit_id = p_unit_id)
      AND (
        is_admin
        OR (event.occurred_at AT TIME ZONE timezone_name)::date >= own_from
      )
      AND (p_source_kind IS NULL OR event.source_kind = p_source_kind)
      AND (
        event.source_kind <> 'staff' OR NOT EXISTS (
          SELECT 1
          FROM public.staff_visit_audiences AS helper
          WHERE helper.society_id = event.society_id
            AND helper.attendance_id = event.source_id
        )
      )
    GROUP BY guard.name
  )
  SELECT jsonb_build_object(
    'days', p_days,
    'current', jsonb_build_object(
      'events', current_total.events,
      'requests', current_total.requests,
      'entries', current_total.entries,
      'refusals', current_total.refusals,
      'unanswered', current_total.unanswered,
      'notRecorded', current_total.not_recorded,
      'meanDecisionMinutes', round(current_total.mean_decision_minutes::numeric, 1)
    ),
    'previous', jsonb_build_object(
      'events', previous_total.events,
      'requests', previous_total.requests,
      'entries', previous_total.entries,
      'refusals', previous_total.refusals,
      'unanswered', previous_total.unanswered,
      'notRecorded', previous_total.not_recorded,
      'meanDecisionMinutes', round(previous_total.mean_decision_minutes::numeric, 1)
    ),
    'bySource', COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object(
          'label', source_group.kind,
          'current', source_group.current_count,
          'previous', source_group.previous_count
        ) ORDER BY source_group.kind
      )
      FROM source_groups AS source_group
    ), '[]'::jsonb),
    'byGuard', COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object(
          'label', guard_group.label,
          'current', guard_group.current_count,
          'previous', guard_group.previous_count
        ) ORDER BY guard_group.label
      )
      FROM guard_groups AS guard_group
    ), '[]'::jsonb)
  )
  INTO result
  FROM totals AS current_total
  CROSS JOIN totals AS previous_total
  WHERE current_total.period = 'current' AND previous_total.period = 'previous';
  RETURN COALESCE(result, '{}'::jsonb);
END;
$$;
REVOKE ALL ON FUNCTION public.gate_activity_summary(uuid, uuid, integer, text)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.gate_activity_summary(uuid, uuid, integer, text)
  TO authenticated;
REVOKE ALL ON FUNCTION private.gate_activity_summary(uuid, uuid, integer, text)
  FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.gate_activity_report_rows(
  p_society_id uuid,
  p_purpose text,
  p_from date,
  p_to date,
  p_source_kind text,
  p_request_id text
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  audit public.gate_report_audits;
  audit_id uuid;
  rows jsonb;
  row_count integer;
  timezone_name text;
BEGIN
  PERFORM private.require_active_society_admin(p_society_id);
  PERFORM pg_advisory_xact_lock(
    hashtextextended(
      p_society_id::text || ':' || auth.uid()::text || ':' ||
      p_request_id || ':gate.report',
      0
    )
  );
  SELECT * INTO audit
  FROM public.gate_report_audits
  WHERE society_id = p_society_id
    AND actor_id = auth.uid()
    AND request_id = p_request_id
  ORDER BY created_at DESC, id DESC
  LIMIT 1;
  IF FOUND THEN
    IF audit.purpose IS DISTINCT FROM btrim(p_purpose)
      OR audit.starts_on IS DISTINCT FROM p_from
      OR audit.ends_on IS DISTINCT FROM p_to
      OR audit.source_kind IS DISTINCT FROM p_source_kind
    THEN
      RAISE EXCEPTION 'Report replay changed.' USING ERRCODE = '22023';
    END IF;
    IF audit.export_rows IS NULL THEN
      RAISE EXCEPTION 'Historical report replay is not reproducible.'
        USING ERRCODE = '22023';
    END IF;
    RETURN jsonb_build_object(
      'auditId', audit.id,
      'rows', audit.export_rows
    );
  END IF;
  IF char_length(btrim(COALESCE(p_purpose, ''))) < 3
    OR p_from IS NULL OR p_to IS NULL OR p_from > p_to
    OR p_to - p_from > 30
    OR p_source_kind IS NOT NULL
      AND p_source_kind NOT IN ('visitor', 'delivery', 'staff', 'helper')
  THEN
    RAISE EXCEPTION 'Choose a purpose and at most 31 local dates.'
      USING ERRCODE = '22023';
  END IF;
  SELECT society.timezone INTO timezone_name
  FROM public.societies AS society
  WHERE society.id = p_society_id;
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'occurredAt', event.occurred_at,
    'unitNumber', unit.number,
    'sourceKind', event.source_kind,
    'factKind', event.fact_kind,
    'outcome', event.outcome,
    'decisionMaker', decision_maker.full_name,
    'guard', guard.name
  ) ORDER BY event.occurred_at, event.id), '[]'::jsonb)
  INTO rows
  FROM public.gate_activity_events AS event
  JOIN public.units AS unit
    ON unit.society_id = event.society_id AND unit.id = event.unit_id
  LEFT JOIN public.profiles AS decision_maker
    ON decision_maker.id = event.decision_maker_id
  LEFT JOIN public.guard_roster AS guard
    ON guard.society_id = event.society_id AND guard.id = event.guard_id
  WHERE event.society_id = p_society_id
    AND (event.occurred_at AT TIME ZONE timezone_name)::date
      BETWEEN p_from AND p_to
    AND (p_source_kind IS NULL OR event.source_kind = p_source_kind)
    AND (
      event.source_kind <> 'staff' OR NOT EXISTS (
        SELECT 1
        FROM public.staff_visit_audiences AS helper
        WHERE helper.society_id = event.society_id
          AND helper.attendance_id = event.source_id
      )
    );
  row_count := jsonb_array_length(rows);
  IF row_count > 10000 THEN
    RAISE EXCEPTION 'The report is too large. Narrow the authorised range.'
      USING ERRCODE = '22023';
  END IF;
  INSERT INTO public.gate_report_audits (
    society_id, actor_id, purpose, starts_on, ends_on, source_kind,
    row_count, request_id, export_rows
  ) VALUES (
    p_society_id, auth.uid(), btrim(p_purpose), p_from, p_to,
    p_source_kind, row_count, p_request_id, rows
  )
  RETURNING id INTO audit_id;
  RETURN jsonb_build_object('auditId', audit_id, 'rows', rows);
END;
$$;
REVOKE ALL ON FUNCTION public.gate_activity_report_rows(
  uuid, text, date, date, text, text
) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.gate_activity_report_rows(
  uuid, text, date, date, text, text
) TO authenticated;

CREATE TRIGGER gate_report_audit_no_truncate
  BEFORE TRUNCATE ON public.gate_report_audits
  FOR EACH STATEMENT EXECUTE FUNCTION private.reject_append_only_mutation();
CREATE TRIGGER gate_activity_events_no_truncate
  BEFORE TRUNCATE ON public.gate_activity_events
  FOR EACH STATEMENT EXECUTE FUNCTION private.reject_append_only_mutation();
CREATE TRIGGER gate_activity_corrections_no_truncate
  BEFORE TRUNCATE ON public.gate_activity_corrections
  FOR EACH STATEMENT EXECUTE FUNCTION private.reject_append_only_mutation();

