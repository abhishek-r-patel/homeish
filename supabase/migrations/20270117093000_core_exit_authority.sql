-- Add admin-confirmed society-copy scope and separate current-contact consent.

CREATE TABLE public.exit_requests (
  id uuid PRIMARY KEY DEFAULT extensions.gen_random_uuid(),
  society_id uuid NOT NULL REFERENCES public.societies (id) ON DELETE RESTRICT,
  custodian_id uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  recipient_name text NOT NULL
    CHECK (recipient_name = btrim(recipient_name) AND char_length(recipient_name) BETWEEN 1 AND 120),
  destination text NOT NULL
    CHECK (destination = btrim(destination) AND char_length(destination) BETWEEN 3 AND 500),
  scope jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(scope) = 'object'),
  cutoff_on date NOT NULL,
  identity_confirmed_at timestamptz NOT NULL,
  authority_reference text NOT NULL
    CHECK (
      authority_reference = btrim(authority_reference)
      AND char_length(authority_reference) BETWEEN 3 AND 500
    ),
  status text NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft', 'prepared', 'incomplete', 'released', 'revoked', 'acknowledged')),
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  client_request_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  created_by uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_by uuid REFERENCES public.profiles (id) ON DELETE RESTRICT,
  UNIQUE (society_id, id),
  UNIQUE (society_id, created_by, client_request_id)
);
CREATE INDEX exit_requests_society_idx
  ON public.exit_requests (society_id, status, cutoff_on DESC);
CREATE INDEX exit_requests_custodian_idx
  ON public.exit_requests (custodian_id);
CREATE INDEX exit_requests_created_by_idx
  ON public.exit_requests (created_by);
CREATE INDEX exit_requests_updated_by_idx
  ON public.exit_requests (updated_by);

CREATE TABLE public.exit_contact_consents (
  id uuid PRIMARY KEY DEFAULT extensions.gen_random_uuid(),
  society_id uuid NOT NULL,
  exit_request_id uuid NOT NULL,
  subject_membership_id uuid NOT NULL,
  subject_id uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  consent_name boolean NOT NULL DEFAULT false,
  consent_unit boolean NOT NULL DEFAULT false,
  consent_phone boolean NOT NULL DEFAULT false,
  consent_email boolean NOT NULL DEFAULT false,
  status text NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'withdrawn')),
  granted_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  withdrawn_at timestamptz,
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  client_request_id uuid NOT NULL,
  CONSTRAINT exit_contact_consents_request_fkey
    FOREIGN KEY (society_id, exit_request_id)
    REFERENCES public.exit_requests (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT exit_contact_consents_membership_fkey
    FOREIGN KEY (society_id, subject_membership_id)
    REFERENCES public.memberships (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT exit_contact_consents_state_check CHECK (
    (status = 'active' AND withdrawn_at IS NULL)
    OR (status = 'withdrawn' AND withdrawn_at IS NOT NULL)
  ),
  UNIQUE (society_id, id),
  UNIQUE (society_id, exit_request_id, subject_membership_id),
  UNIQUE (society_id, subject_id, client_request_id)
);
CREATE INDEX exit_contact_consents_request_idx
  ON public.exit_contact_consents (society_id, exit_request_id, status);
CREATE INDEX exit_contact_consents_membership_idx
  ON public.exit_contact_consents (society_id, subject_membership_id);
CREATE INDEX exit_contact_consents_subject_idx
  ON public.exit_contact_consents (subject_id);

ALTER TABLE public.exit_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.exit_contact_consents ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.exit_requests, public.exit_contact_consents
  FROM PUBLIC, anon, authenticated, service_role;
CREATE POLICY exit_requests_no_direct_access
  ON public.exit_requests FOR ALL TO authenticated USING (false) WITH CHECK (false);
CREATE POLICY exit_contact_consents_no_direct_access
  ON public.exit_contact_consents FOR ALL TO authenticated USING (false) WITH CHECK (false);
CREATE TRIGGER exit_requests_set_updated_at
  BEFORE UPDATE ON public.exit_requests
  FOR EACH ROW EXECUTE FUNCTION private.set_updated_at_and_actor();
CREATE TRIGGER exit_requests_no_delete
  BEFORE DELETE ON public.exit_requests
  FOR EACH ROW EXECUTE FUNCTION private.reject_append_only_mutation();
CREATE TRIGGER exit_contact_consents_no_delete
  BEFORE DELETE ON public.exit_contact_consents
  FOR EACH ROW EXECUTE FUNCTION private.reject_append_only_mutation();

CREATE FUNCTION public.exit_request_save(
  p_society_id uuid,
  p_request_id uuid,
  p_recipient_name text,
  p_destination text,
  p_scope jsonb,
  p_cutoff_on date,
  p_authority_reference text,
  p_expected_version integer,
  p_client_request_id uuid,
  p_request_trace text
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  exit_request public.exit_requests;
  result_id uuid;
BEGIN
  PERFORM private.require_active_society_admin(p_society_id);
  IF p_cutoff_on IS NULL OR p_cutoff_on > private.preservation_today(p_society_id)
    OR jsonb_typeof(p_scope) <> 'object'
  THEN
    RAISE EXCEPTION 'Confirm identity and choose a valid society-local cutoff.'
      USING ERRCODE = '22023';
  END IF;
  SELECT * INTO exit_request
  FROM public.exit_requests
  WHERE society_id = p_society_id AND id = p_request_id
  FOR UPDATE;
  IF p_request_id IS NULL THEN
    INSERT INTO public.exit_requests (
      society_id, custodian_id, recipient_name, destination, scope, cutoff_on,
      identity_confirmed_at, authority_reference, client_request_id,
      created_by, updated_by
    ) VALUES (
      p_society_id, auth.uid(), btrim(p_recipient_name), btrim(p_destination),
      p_scope, p_cutoff_on, clock_timestamp(), btrim(p_authority_reference),
      p_client_request_id, auth.uid(), auth.uid()
    )
    ON CONFLICT (society_id, created_by, client_request_id) DO NOTHING
    RETURNING id INTO result_id;
    IF result_id IS NULL THEN
      SELECT id INTO result_id
      FROM public.exit_requests
      WHERE society_id = p_society_id
        AND created_by = auth.uid()
        AND client_request_id = p_client_request_id;
      RETURN result_id;
    END IF;
  ELSE
    IF NOT FOUND OR exit_request.version IS DISTINCT FROM p_expected_version
      OR exit_request.custodian_id <> auth.uid()
      OR exit_request.status NOT IN ('draft', 'incomplete')
    THEN
      RAISE EXCEPTION 'Exit authority changed. Reconfirm identity and scope.'
        USING ERRCODE = '40001';
    END IF;
    UPDATE public.exit_requests
    SET
      recipient_name = btrim(p_recipient_name),
      destination = btrim(p_destination),
      scope = p_scope,
      cutoff_on = p_cutoff_on,
      identity_confirmed_at = clock_timestamp(),
      authority_reference = btrim(p_authority_reference),
      version = version + 1,
      updated_at = clock_timestamp(),
      updated_by = auth.uid()
    WHERE society_id = p_society_id AND id = p_request_id
    RETURNING id INTO result_id;
  END IF;
  INSERT INTO public.audit_logs (
    society_id, actor_id, actor_role, action, entity_type, entity_id,
    "after", request_id
  ) VALUES (
    p_society_id, auth.uid(), 'admin', 'privacy.exit_scope.save',
    'exit_request', result_id::text,
    jsonb_build_object(
      'cutoff_on', p_cutoff_on,
      'recipient', btrim(p_recipient_name),
      'scope', p_scope
    ),
    p_request_trace
  );
  RETURN result_id;
END;
$$;
REVOKE ALL ON FUNCTION public.exit_request_save(
  uuid, uuid, text, text, jsonb, date, text, integer, uuid, text
) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.exit_request_save(
  uuid, uuid, text, text, jsonb, date, text, integer, uuid, text
) TO authenticated;

CREATE FUNCTION public.exit_contact_consent_set(
  p_society_id uuid,
  p_exit_request_id uuid,
  p_membership_id uuid,
  p_name boolean,
  p_unit boolean,
  p_phone boolean,
  p_email boolean,
  p_active boolean,
  p_client_request_id uuid,
  p_request_id text
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  request public.exit_requests;
  membership public.memberships;
  result_id uuid;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Sign in to update contact consent.' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO request
  FROM public.exit_requests
  WHERE society_id = p_society_id AND id = p_exit_request_id
  FOR KEY SHARE;
  SELECT * INTO membership
  FROM public.memberships
  WHERE society_id = p_society_id
    AND id = p_membership_id
    AND user_id = auth.uid()
    AND status = 'active'
  FOR KEY SHARE;
  IF NOT FOUND OR request.status NOT IN ('draft', 'incomplete', 'prepared') THEN
    RAISE EXCEPTION 'Contact consent is not available for this export.'
      USING ERRCODE = '42501';
  END IF;
  INSERT INTO public.exit_contact_consents (
    society_id, exit_request_id, subject_membership_id, subject_id,
    consent_name, consent_unit, consent_phone, consent_email, status,
    withdrawn_at, client_request_id
  ) VALUES (
    p_society_id, p_exit_request_id, membership.id, auth.uid(),
    p_name, p_unit, p_phone, p_email,
    CASE WHEN p_active THEN 'active' ELSE 'withdrawn' END,
    CASE WHEN p_active THEN NULL ELSE clock_timestamp() END,
    p_client_request_id
  )
  ON CONFLICT (society_id, exit_request_id, subject_membership_id)
  DO UPDATE SET
    consent_name = excluded.consent_name,
    consent_unit = excluded.consent_unit,
    consent_phone = excluded.consent_phone,
    consent_email = excluded.consent_email,
    status = excluded.status,
    granted_at = CASE WHEN excluded.status = 'active'
      THEN clock_timestamp() ELSE public.exit_contact_consents.granted_at END,
    withdrawn_at = excluded.withdrawn_at,
    version = public.exit_contact_consents.version + 1
  RETURNING id INTO result_id;
  INSERT INTO public.audit_logs (
    society_id, actor_id, actor_role, action, entity_type, entity_id,
    "after", request_id
  ) VALUES (
    p_society_id, auth.uid(), 'resident', 'privacy.exit_contact.consent',
    'exit_contact_consent', result_id::text,
    jsonb_build_object(
      'active', p_active,
      'name', p_name,
      'unit', p_unit,
      'phone', p_phone,
      'email', p_email
    ),
    p_request_id
  );
  RETURN result_id;
END;
$$;
REVOKE ALL ON FUNCTION public.exit_contact_consent_set(
  uuid, uuid, uuid, boolean, boolean, boolean, boolean, boolean, uuid, text
) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.exit_contact_consent_set(
  uuid, uuid, uuid, boolean, boolean, boolean, boolean, boolean, uuid, text
) TO authenticated;

CREATE FUNCTION public.exit_requests_get(
  p_society_id uuid
) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NOT private.has_role(p_society_id, ARRAY['admin', 'resident']::text[]) THEN
    RAISE EXCEPTION 'Exit request access is not available.' USING ERRCODE = '42501';
  END IF;
  RETURN COALESCE((
    SELECT jsonb_agg(
      jsonb_build_object(
        'id', exit_request.id,
        'recipient_name', exit_request.recipient_name,
        'destination', exit_request.destination,
        'scope', exit_request.scope,
        'cutoff_on', exit_request.cutoff_on,
        'status', exit_request.status,
        'is_custodian', exit_request.custodian_id = auth.uid(),
        'version', exit_request.version,
        'membership_id', (
          SELECT membership.id
          FROM public.memberships AS membership
          WHERE membership.society_id = p_society_id
            AND membership.user_id = auth.uid()
            AND membership.status = 'active'
          ORDER BY membership.created_at, membership.id
          LIMIT 1
        )
      ) ORDER BY exit_request.created_at DESC, exit_request.id
    )
    FROM public.exit_requests AS exit_request
    WHERE exit_request.society_id = p_society_id
      AND (
        private.has_role(p_society_id, ARRAY['admin']::text[])
        OR private.has_role(p_society_id, ARRAY['resident']::text[])
          AND exit_request.status IN ('draft', 'incomplete', 'prepared')
      )
  ), '[]'::jsonb);
END;
$$;
REVOKE ALL ON FUNCTION public.exit_requests_get(uuid)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.exit_requests_get(uuid) TO authenticated;
