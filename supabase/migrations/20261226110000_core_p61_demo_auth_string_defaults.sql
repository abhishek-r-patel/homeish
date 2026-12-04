-- Match Supabase Auth's non-null string scanner defaults for passwordless demo users.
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

  INSERT INTO auth.users (
    instance_id,
    id,
    aud,
    role,
    email,
    encrypted_password,
    email_confirmed_at,
    confirmation_token,
    recovery_token,
    email_change_token_new,
    email_change,
    raw_app_meta_data,
    raw_user_meta_data,
    created_at,
    updated_at
  )
  VALUES (
    '00000000-0000-0000-0000-000000000000'::uuid,
    account_id,
    'authenticated',
    'authenticated',
    lower(p_email),
    '',
    p_created_at,
    '',
    '',
    '',
    '',
    jsonb_build_object('provider', 'email', 'providers', ARRAY['email']),
    jsonb_build_object('email_verified', true),
    p_created_at,
    p_created_at
  );

  INSERT INTO auth.identities (
    provider_id,
    user_id,
    identity_data,
    provider,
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

UPDATE auth.users AS account
SET encrypted_password = coalesce(account.encrypted_password, ''),
    confirmation_token = coalesce(account.confirmation_token, ''),
    recovery_token = coalesce(account.recovery_token, ''),
    email_change_token_new = coalesce(account.email_change_token_new, ''),
    email_change = coalesce(account.email_change, ''),
    updated_at = account.created_at
WHERE account.email ~* '@demo[.]homeish[.]invalid$';
