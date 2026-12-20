-- Bind scoped Directory protections to one private privacy case atomically.

CREATE TABLE public.directory_protections (
  id uuid PRIMARY KEY DEFAULT extensions.gen_random_uuid(),
  society_id uuid NOT NULL REFERENCES public.societies (id) ON DELETE RESTRICT,
  unit_id uuid NOT NULL,
  membership_id uuid NOT NULL,
  vehicle_id uuid,
  scope_kind text NOT NULL CHECK (scope_kind IN ('identity', 'relationship', 'vehicle')),
  case_id uuid NOT NULL,
  status text NOT NULL DEFAULT 'protected'
    CHECK (status IN ('protected', 'removal_pending', 'removed')),
  protected_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  review_on date NOT NULL DEFAULT (current_date + 365),
  removal_on date,
  removed_at timestamptz,
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  client_request_id uuid NOT NULL,
  request_id text NOT NULL CHECK (char_length(request_id) BETWEEN 1 AND 128),
  CONSTRAINT directory_protection_unit_fkey
    FOREIGN KEY (society_id, unit_id)
    REFERENCES public.units (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT directory_protection_membership_fkey
    FOREIGN KEY (society_id, membership_id)
    REFERENCES public.memberships (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT directory_protection_case_fkey
    FOREIGN KEY (society_id, case_id)
    REFERENCES public.privacy_cases (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT directory_protection_vehicle_fkey
    FOREIGN KEY (society_id, vehicle_id)
    REFERENCES public.directory_vehicles (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT directory_protection_vehicle_scope_check CHECK (
    scope_kind = 'vehicle' AND vehicle_id IS NOT NULL
    OR scope_kind <> 'vehicle' AND vehicle_id IS NULL
  ),
  CONSTRAINT directory_protection_state_check CHECK (
    status = 'protected' AND removal_on IS NULL AND removed_at IS NULL
    OR status = 'removal_pending' AND removal_on IS NOT NULL AND removed_at IS NULL
    OR status = 'removed' AND removed_at IS NOT NULL
  ),
  UNIQUE (society_id, id)
);
CREATE UNIQUE INDEX directory_protection_active_scope_idx
  ON public.directory_protections (
    society_id, unit_id, membership_id, scope_kind, vehicle_id
  ) WHERE status <> 'removed';
CREATE INDEX directory_protection_unit_idx
  ON public.directory_protections (
    society_id, unit_id, status, scope_kind
  );
CREATE INDEX directory_protection_membership_idx
  ON public.directory_protections (society_id, membership_id, status);
CREATE INDEX directory_protection_review_idx
  ON public.directory_protections (society_id, review_on, status);
CREATE INDEX directory_protection_case_idx
  ON public.directory_protections (case_id);

ALTER TABLE public.directory_protections ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.directory_protections
  FROM PUBLIC, anon, authenticated, service_role;
CREATE POLICY directory_protection_private
  ON public.directory_protections FOR ALL TO authenticated
  USING (false) WITH CHECK (false);
CREATE TRIGGER directory_protection_no_delete
  BEFORE DELETE ON public.directory_protections
  FOR EACH ROW EXECUTE FUNCTION private.reject_append_only_mutation();

CREATE FUNCTION public.directory_protection_request(
  p_society_id uuid,
  p_unit_id uuid,
  p_scope_kind text,
  p_subject_type text,
  p_vehicle_id uuid,
  p_reason_category text,
  p_client_request_id uuid,
  p_request_id text
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  active_membership public.memberships;
  privacy_case_id uuid;
  result_id uuid;
BEGIN
  SELECT membership.* INTO active_membership
  FROM public.memberships AS membership
  WHERE membership.society_id = p_society_id
    AND membership.user_id = auth.uid()
    AND membership.status = 'active'
    AND EXISTS (
      SELECT 1
      FROM public.unit_occupants AS occupant
      WHERE occupant.society_id = p_society_id
        AND occupant.unit_id = p_unit_id
        AND occupant.membership_id = membership.id
        AND occupant.status = 'active'
    );
  IF NOT FOUND
    OR p_scope_kind NOT IN ('identity', 'relationship', 'vehicle')
    OR p_subject_type NOT IN ('identity', 'relationship', 'vehicle')
    OR p_scope_kind = 'vehicle' AND NOT EXISTS (
      SELECT 1
      FROM public.directory_vehicles AS vehicle
      WHERE vehicle.society_id = p_society_id
        AND vehicle.id = p_vehicle_id
        AND vehicle.unit_id = p_unit_id
        AND vehicle.membership_id = active_membership.id
    )
  THEN
    RAISE EXCEPTION 'Choose one active household link and protected scope.'
      USING ERRCODE = '42501';
  END IF;
  privacy_case_id := public.privacy_case_open(
    p_society_id,
    'directory_protection',
    p_subject_type,
    p_reason_category,
    NULL,
    jsonb_build_object(
      'unitId', p_unit_id,
      'scopeKind', p_scope_kind,
      'vehicleId', p_vehicle_id
    ),
    p_client_request_id,
    p_request_id
  );
  INSERT INTO public.directory_protections (
    society_id, unit_id, membership_id, vehicle_id, scope_kind,
    case_id, client_request_id, request_id
  ) VALUES (
    p_society_id, p_unit_id, active_membership.id, p_vehicle_id, p_scope_kind,
    privacy_case_id, p_client_request_id, p_request_id
  )
  ON CONFLICT DO NOTHING
  RETURNING id INTO result_id;
  IF result_id IS NULL THEN
    SELECT id INTO result_id
    FROM public.directory_protections
    WHERE society_id = p_society_id
      AND case_id = privacy_case_id
      AND unit_id = p_unit_id
      AND scope_kind = p_scope_kind
      AND vehicle_id IS NOT DISTINCT FROM p_vehicle_id;
  END IF;
  RETURN result_id;
END;
$$;
REVOKE ALL ON FUNCTION public.directory_protection_request(
  uuid, uuid, text, text, uuid, text, uuid, text
) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.directory_protection_request(
  uuid, uuid, text, text, uuid, text, uuid, text
) TO authenticated;

CREATE FUNCTION public.directory_protections_own_get(
  p_society_id uuid
) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  RETURN COALESCE((
    SELECT jsonb_agg(
      jsonb_build_object(
        'id', protection.id,
        'unitId', protection.unit_id,
        'unitNumber', unit.number,
        'scopeKind', protection.scope_kind,
        'vehicleId', protection.vehicle_id,
        'caseId', protection.case_id,
        'status', protection.status,
        'reviewOn', protection.review_on,
        'removalOn', protection.removal_on,
        'version', protection.version
      ) ORDER BY unit.number, protection.protected_at DESC, protection.id
    )
    FROM public.directory_protections AS protection
    JOIN public.units AS unit
      ON unit.society_id = protection.society_id
      AND unit.id = protection.unit_id
    JOIN public.memberships AS membership
      ON membership.society_id = protection.society_id
      AND membership.id = protection.membership_id
    WHERE protection.society_id = p_society_id
      AND membership.user_id = auth.uid()
      AND membership.status = 'active'
      AND EXISTS (
        SELECT 1
        FROM public.unit_occupants AS current_link
        WHERE current_link.society_id = protection.society_id
          AND current_link.unit_id = protection.unit_id
          AND current_link.membership_id = protection.membership_id
          AND current_link.status = 'active'
      )
  ), '[]'::jsonb);
END;
$$;
REVOKE ALL ON FUNCTION public.directory_protections_own_get(uuid)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.directory_protections_own_get(uuid)
  TO authenticated;

CREATE FUNCTION private.directory_protection_carry_move()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  INSERT INTO public.directory_protections (
    society_id, unit_id, membership_id, vehicle_id, scope_kind, case_id,
    status, protected_at, review_on, removal_on, removed_at, version,
    client_request_id, request_id
  )
  SELECT
    protection.society_id, NEW.unit_id, protection.membership_id,
    protection.vehicle_id, protection.scope_kind, protection.case_id,
    protection.status, protection.protected_at, protection.review_on,
    protection.removal_on, protection.removed_at, protection.version,
    protection.client_request_id, 'directory-move:' || NEW.id::text
  FROM public.directory_protections AS protection
  JOIN public.unit_occupants AS previous_link
    ON previous_link.society_id = protection.society_id
    AND previous_link.unit_id = protection.unit_id
    AND previous_link.membership_id = protection.membership_id
  WHERE protection.society_id = NEW.society_id
    AND protection.membership_id = NEW.membership_id
    AND protection.scope_kind IN ('identity', 'relationship')
    AND protection.status <> 'removed'
    AND previous_link.status = 'ended'
    AND previous_link.ended_at IS NOT NULL
  ON CONFLICT DO NOTHING;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION private.directory_protection_carry_move()
  FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER directory_protection_carry_move
  AFTER INSERT ON public.unit_occupants
  FOR EACH ROW
  WHEN (NEW.status = 'active')
  EXECUTE FUNCTION private.directory_protection_carry_move();
