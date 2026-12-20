-- Add one private, reversible adult declaration per active membership.

ALTER TABLE public.memberships
  ADD COLUMN adult_declared_at timestamptz,
  ADD COLUMN adult_declaration_version integer NOT NULL DEFAULT 0,
  ADD COLUMN adult_declaration_request_id text;

ALTER TABLE public.memberships
  ADD CONSTRAINT memberships_adult_declaration_version_check
    CHECK (adult_declaration_version >= 0),
  ADD CONSTRAINT memberships_adult_declaration_state_check CHECK (
    adult_declared_at IS NULL OR adult_declaration_version > 0
  ),
  ADD CONSTRAINT memberships_adult_declaration_request_check CHECK (
    adult_declaration_request_id IS NULL
    OR char_length(adult_declaration_request_id) BETWEEN 1 AND 128
  );

REVOKE SELECT ON public.memberships FROM authenticated;
GRANT SELECT (
  id,
  society_id,
  user_id,
  invited_email,
  roles,
  status,
  invited_by,
  approved_by,
  joined_at,
  left_at,
  created_at,
  updated_at
) ON public.memberships TO authenticated;

CREATE FUNCTION public.membership_adult_declaration_get(
  p_society_id uuid
) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  membership public.memberships;
BEGIN
  SELECT * INTO membership
  FROM public.memberships
  WHERE society_id = p_society_id
    AND user_id = auth.uid()
    AND status = 'active';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Active membership is required.' USING ERRCODE = '42501';
  END IF;
  RETURN jsonb_build_object(
    'membershipId', membership.id,
    'declared', membership.adult_declared_at IS NOT NULL,
    'declaredAt', membership.adult_declared_at,
    'version', membership.adult_declaration_version
  );
END;
$$;
REVOKE ALL ON FUNCTION public.membership_adult_declaration_get(uuid)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.membership_adult_declaration_get(uuid)
  TO authenticated;

CREATE FUNCTION public.membership_adult_declaration_set(
  p_society_id uuid,
  p_active boolean,
  p_expected_version integer,
  p_client_request_id text,
  p_request_id text
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  membership public.memberships;
BEGIN
  SELECT * INTO membership
  FROM public.memberships
  WHERE society_id = p_society_id
    AND user_id = auth.uid()
    AND status = 'active'
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Active membership is required.' USING ERRCODE = '42501';
  END IF;
  IF membership.adult_declaration_request_id = p_client_request_id THEN
    RETURN jsonb_build_object(
      'membershipId', membership.id,
      'declared', membership.adult_declared_at IS NOT NULL,
      'declaredAt', membership.adult_declared_at,
      'version', membership.adult_declaration_version
    );
  END IF;
  IF membership.adult_declaration_version IS DISTINCT FROM p_expected_version
    OR char_length(btrim(COALESCE(p_client_request_id, ''))) NOT BETWEEN 1 AND 128
  THEN
    RAISE EXCEPTION 'Refresh the adult declaration before retrying.'
      USING ERRCODE = '40001';
  END IF;
  UPDATE public.memberships
  SET
    adult_declared_at = CASE
      WHEN p_active THEN COALESCE(adult_declared_at, clock_timestamp())
      ELSE NULL
    END,
    adult_declaration_version = adult_declaration_version + 1,
    adult_declaration_request_id = p_client_request_id,
    updated_at = clock_timestamp()
  WHERE id = membership.id
  RETURNING * INTO membership;
  INSERT INTO public.audit_logs (
    society_id, actor_id, actor_role, action, entity_type, entity_id,
    "after", request_id
  ) VALUES (
    p_society_id, auth.uid(), 'resident', 'privacy.adult_declaration.save',
    'membership', membership.id::text,
    jsonb_build_object('declared', p_active),
    p_request_id
  );
  RETURN jsonb_build_object(
    'membershipId', membership.id,
    'declared', membership.adult_declared_at IS NOT NULL,
    'declaredAt', membership.adult_declared_at,
    'version', membership.adult_declaration_version
  );
END;
$$;
REVOKE ALL ON FUNCTION public.membership_adult_declaration_set(
  uuid, boolean, integer, text, text
) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.membership_adult_declaration_set(
  uuid, boolean, integer, text, text
) TO authenticated;
