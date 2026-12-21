-- P69.5 fresh shared-guard PIN grants and Duty worker identity.
CREATE TABLE public.duty_access_grants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  society_id uuid NOT NULL
    REFERENCES public.societies (id) ON DELETE RESTRICT,
  user_id uuid NOT NULL
    REFERENCES public.profiles (id) ON DELETE RESTRICT,
  session_id uuid NOT NULL,
  roster_id uuid NOT NULL,
  token_digest text NOT NULL,
  request_id text NOT NULL,
  expires_at timestamptz NOT NULL,
  last_activity_at timestamptz NOT NULL DEFAULT now(),
  consumed_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT duty_access_grants_roster_same_society_fkey
    FOREIGN KEY (society_id, roster_id)
    REFERENCES public.guard_roster (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT duty_access_grants_token_digest_check
    CHECK (token_digest ~ '^[0-9a-f]{64}$'),
  CONSTRAINT duty_access_grants_request_id_check
    CHECK (char_length(btrim(request_id)) BETWEEN 1 AND 120),
  CONSTRAINT duty_access_grants_expiry_check
    CHECK (expires_at > created_at),
  CONSTRAINT duty_access_grants_state_check
    CHECK (
      (consumed_at IS NULL OR consumed_at <= expires_at)
      AND (revoked_at IS NULL OR revoked_at >= created_at)
    ),
  CONSTRAINT duty_access_grants_token_digest_key UNIQUE (token_digest),
  CONSTRAINT duty_access_grants_request_key
    UNIQUE (society_id, user_id, request_id)
);

CREATE INDEX duty_access_grants_session_active_idx
  ON public.duty_access_grants (
    society_id, user_id, session_id, roster_id, expires_at
  )
  WHERE revoked_at IS NULL AND consumed_at IS NULL;
CREATE INDEX duty_access_grants_roster_expiry_idx
  ON public.duty_access_grants (society_id, roster_id, expires_at);

ALTER TABLE public.duty_access_grants ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.duty_access_grants
  FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION private.duty_guard_roster_changed()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT NEW.active
     OR NEW.pin_hash IS DISTINCT FROM OLD.pin_hash
     OR NEW.membership_id IS DISTINCT FROM OLD.membership_id THEN
    UPDATE public.duty_access_grants
    SET revoked_at = now()
    WHERE society_id = NEW.society_id
      AND roster_id = NEW.id
      AND revoked_at IS NULL
      AND consumed_at IS NULL;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER guard_roster_duty_grants_revoke
  AFTER UPDATE OF active, pin_hash, membership_id ON public.guard_roster
  FOR EACH ROW EXECUTE FUNCTION private.duty_guard_roster_changed();

CREATE OR REPLACE FUNCTION private.duty_guard_mode_changed()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NEW.gate_login_mode IS DISTINCT FROM OLD.gate_login_mode
     OR NEW.guard_identification IS DISTINCT FROM OLD.guard_identification THEN
    UPDATE public.duty_access_grants
    SET revoked_at = now()
    WHERE society_id = NEW.id
      AND revoked_at IS NULL
      AND consumed_at IS NULL;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER societies_duty_grants_revoke
  AFTER UPDATE OF gate_login_mode, guard_identification ON public.societies
  FOR EACH ROW EXECUTE FUNCTION private.duty_guard_mode_changed();

CREATE OR REPLACE FUNCTION public.duties_guard_unlock(
  p_society_id uuid,
  p_roster_id uuid,
  p_pin text,
  p_request_id text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  identified record;
  current_session_id uuid;
  raw_token uuid := gen_random_uuid();
  saved_grant public.duty_access_grants%ROWTYPE;
BEGIN
  IF NOT private.has_role(p_society_id, ARRAY['guard']::text[])
     OR NOT EXISTS (
       SELECT 1
       FROM public.duty_settings
       WHERE society_id = p_society_id AND enabled
     )
     OR NOT EXISTS (
       SELECT 1
       FROM public.societies
       WHERE id = p_society_id
         AND gate_login_mode = 'shared'
         AND guard_identification = 'pin'
     ) THEN
    RAISE EXCEPTION 'Duties need an identified PIN guard.'
      USING ERRCODE = '42501';
  END IF;
  IF p_pin IS NULL OR p_pin !~ '^[0-9]{4,6}$' THEN
    RAISE EXCEPTION 'Enter your personal PIN.'
      USING ERRCODE = '22023';
  END IF;
  IF p_request_id IS NULL OR char_length(btrim(p_request_id)) NOT BETWEEN 1 AND 120 THEN
    RAISE EXCEPTION 'A valid request ID is required.'
      USING ERRCODE = '22023';
  END IF;

  BEGIN
    current_session_id := (
      current_setting('request.jwt.claims', true)::jsonb ->> 'session_id'
    )::uuid;
  EXCEPTION WHEN OTHERS THEN
    RAISE EXCEPTION 'A valid authenticated session is required.'
      USING ERRCODE = '42501';
  END;
  IF current_session_id IS NULL THEN
    RAISE EXCEPTION 'A valid authenticated session is required.'
      USING ERRCODE = '42501';
  END IF;

  SELECT guard_result.*
  INTO identified
  FROM public.guard_identify(p_society_id, p_roster_id, p_pin) AS guard_result;
  IF identified.locked THEN
    RAISE EXCEPTION 'PIN attempts are temporarily locked.'
      USING ERRCODE = '54000';
  END IF;
  IF identified.guard_id IS DISTINCT FROM p_roster_id THEN
    RAISE EXCEPTION 'The guard name or PIN is not correct.'
      USING ERRCODE = '42501';
  END IF;
  SELECT *
  INTO saved_grant
  FROM public.duty_access_grants
  WHERE society_id = p_society_id
    AND user_id = auth.uid()
    AND request_id = p_request_id;
  IF FOUND THEN
    IF saved_grant.roster_id IS DISTINCT FROM p_roster_id
       OR saved_grant.session_id IS DISTINCT FROM current_session_id THEN
      RAISE EXCEPTION 'The Duty unlock request ID was reused.'
        USING ERRCODE = '22023';
    END IF;
    RETURN pg_catalog.jsonb_build_object(
      'id', saved_grant.id,
      'expires_at', saved_grant.expires_at,
      'replayed', true
    );
  END IF;

  UPDATE public.duty_access_grants
  SET revoked_at = now()
  WHERE society_id = p_society_id
    AND user_id = auth.uid()
    AND session_id = current_session_id
    AND revoked_at IS NULL
    AND consumed_at IS NULL;

  INSERT INTO public.duty_access_grants (
    society_id, user_id, session_id, roster_id, token_digest, request_id,
    expires_at
  )
  VALUES (
    p_society_id, auth.uid(), current_session_id, p_roster_id,
    pg_catalog.encode(
      extensions.digest(raw_token::text, 'sha256'), 'hex'
    ),
    p_request_id,
    now() + interval '5 minutes'
  )
  RETURNING * INTO saved_grant;

  INSERT INTO public.audit_logs (
    society_id, actor_id, actor_role, action, entity_type, entity_id,
    "after", request_id
  )
  VALUES (
    p_society_id, auth.uid(), 'guard', 'duties.guard.unlock',
    'duty_access_grant', saved_grant.id::text,
    pg_catalog.jsonb_build_object('roster_id', saved_grant.roster_id),
    p_request_id
  );

  RETURN pg_catalog.jsonb_build_object(
    'id', saved_grant.id,
    'expires_at', saved_grant.expires_at,
    'replayed', false
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.duties_guard_lock(p_society_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  current_session_id uuid;
BEGIN
  BEGIN
    current_session_id := (
      current_setting('request.jwt.claims', true)::jsonb ->> 'session_id'
    )::uuid;
  EXCEPTION WHEN OTHERS THEN
    RETURN false;
  END;
  UPDATE public.duty_access_grants
  SET revoked_at = now()
  WHERE society_id = p_society_id
    AND user_id = auth.uid()
    AND session_id = current_session_id
    AND revoked_at IS NULL
    AND consumed_at IS NULL;
  RETURN FOUND;
END;
$$;

CREATE OR REPLACE FUNCTION private.duty_guard_roster(p_society_id uuid)
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT access_row.roster_id
  FROM public.duty_access_grants AS access_row
  WHERE access_row.society_id = p_society_id
    AND access_row.user_id = auth.uid()
    AND access_row.session_id = (
      current_setting('request.jwt.claims', true)::jsonb ->> 'session_id'
    )::uuid
    AND access_row.revoked_at IS NULL
    AND access_row.consumed_at IS NULL
    AND access_row.expires_at > now()
  ORDER BY access_row.created_at DESC
  LIMIT 1
$$;

CREATE OR REPLACE FUNCTION private.duty_guard_locked(p_society_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT NOT EXISTS (
    SELECT 1
    FROM public.duty_access_grants AS access_row
    JOIN public.guard_roster AS roster
      ON roster.society_id = access_row.society_id
      AND roster.id = access_row.roster_id
    JOIN public.societies AS society ON society.id = access_row.society_id
    WHERE access_row.society_id = p_society_id
      AND access_row.user_id = auth.uid()
      AND access_row.session_id = (
        current_setting('request.jwt.claims', true)::jsonb ->> 'session_id'
      )::uuid
      AND access_row.roster_id = private.duty_guard_roster(p_society_id)
      AND access_row.revoked_at IS NULL
      AND access_row.consumed_at IS NULL
      AND access_row.expires_at > now()
      AND roster.active
      AND society.gate_login_mode = 'shared'
      AND society.guard_identification = 'pin'
  )
$$;

REVOKE ALL ON FUNCTION private.duty_guard_roster(uuid)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.duty_guard_locked(uuid)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.duty_guard_roster(uuid)
  TO service_role;
GRANT EXECUTE ON FUNCTION private.duty_guard_locked(uuid)
  TO service_role;
REVOKE ALL ON FUNCTION private.duty_guard_roster_changed()
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.duty_guard_mode_changed()
  FROM PUBLIC, anon, authenticated, service_role;

REVOKE ALL ON FUNCTION public.duties_guard_unlock(uuid, uuid, text, text)
  FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.duties_guard_lock(uuid)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.duties_guard_unlock(
  uuid, uuid, text, text
) TO authenticated;
GRANT EXECUTE ON FUNCTION public.duties_guard_lock(uuid)
  TO authenticated;
