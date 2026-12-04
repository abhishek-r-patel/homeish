-- Give every synthetic demo login the email identity required by Supabase Auth Admin.
CREATE OR REPLACE FUNCTION private.demo_seed_account(
  p_email text,
  p_full_name text,
  p_language text,
  p_phone_index bigint,
  p_created_at timestamptz
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  account_id uuid := gen_random_uuid();
BEGIN
  IF p_email !~* '@demo[.]homeish[.]invalid$' THEN
    RAISE EXCEPTION 'Demo account addresses must use the reserved domain.'
      USING ERRCODE = '22023';
  END IF;

  INSERT INTO auth.users (id, email, email_confirmed_at, created_at)
  VALUES (account_id, lower(p_email), p_created_at, p_created_at);

  INSERT INTO auth.identities (
    provider_id,
    user_id,
    identity_data,
    provider,
    email,
    created_at,
    updated_at
  )
  VALUES (
    account_id::text,
    account_id,
    jsonb_build_object(
      'sub', account_id::text,
      'email', lower(p_email),
      'email_verified', true,
      'phone_verified', false
    ),
    'email',
    lower(p_email),
    p_created_at,
    p_created_at
  );

  UPDATE public.profiles
  SET full_name = p_full_name,
      phone = '9' || lpad((100000000 + p_phone_index)::text, 9, '0'),
      language_preference = p_language
  WHERE id = account_id;

  RETURN account_id;
END;
$$;

REVOKE ALL ON FUNCTION private.demo_seed_account(
  text, text, text, bigint, timestamptz
) FROM PUBLIC, anon, authenticated, service_role;

INSERT INTO auth.identities (
  provider_id,
  user_id,
  identity_data,
  provider,
  email,
  created_at,
  updated_at
)
SELECT
  account.id::text,
  account.id,
  jsonb_build_object(
    'sub', account.id::text,
    'email', account.email,
    'email_verified', true,
    'phone_verified', false
  ),
  'email',
  account.email,
  account.created_at,
  account.updated_at
FROM auth.users AS account
WHERE account.email ~* '@demo[.]homeish[.]invalid$'
  AND NOT EXISTS (
    SELECT 1
    FROM auth.identities AS identity
    WHERE identity.user_id = account.id
      AND identity.provider = 'email'
  );
