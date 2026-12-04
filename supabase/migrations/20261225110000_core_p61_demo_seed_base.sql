-- Build the deterministic societies and people used by the P61 demo and UAT.
CREATE FUNCTION private.demo_seed_account(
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

CREATE FUNCTION private.demo_seed_membership(
  p_society_id uuid,
  p_user_id uuid,
  p_roles text[],
  p_created_at timestamptz
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  membership_id uuid;
BEGIN
  INSERT INTO public.memberships (
    society_id,
    user_id,
    roles,
    status,
    joined_at,
    created_at
  )
  VALUES (
    p_society_id,
    p_user_id,
    p_roles,
    'active',
    p_created_at,
    p_created_at
  )
  RETURNING id INTO membership_id;
  RETURN membership_id;
END;
$$;

REVOKE ALL ON FUNCTION private.demo_seed_membership(
  uuid, uuid, text[], timestamptz
) FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION private.demo_seed_base_society(
  p_name text,
  p_slug text,
  p_city text,
  p_unit_count integer,
  p_full_modules boolean,
  p_language text,
  p_gate_login_mode text,
  p_reset_day date
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  anchor timestamptz := p_reset_day::timestamp AT TIME ZONE 'Asia/Kolkata';
  admin_id uuid;
  admin_membership_id uuid;
  block_id uuid;
  committee_id uuid;
  family_id uuid;
  family_membership_id uuid;
  guard_id uuid;
  guard_membership_id uuid;
  hk_id uuid;
  membership_id uuid;
  new_occupancy_id uuid;
  occupied boolean;
  owner_relation text;
  resident_email text;
  resident_id uuid;
  society_id uuid;
  tenant_seen boolean := false;
  unit_id uuid;
  unit_ids uuid[] := ARRAY[]::uuid[];
  i integer;
BEGIN
  admin_id := private.demo_seed_account(
    'admin.' || p_slug || '@demo.homeish.invalid',
    CASE
      WHEN p_language = 'hi' THEN 'डेमो प्रशासक'
      ELSE 'Demo Administrator'
    END,
    p_language,
    hashtext(p_slug)::bigint & 65535,
    anchor - interval '12 months'
  );

  society_id := private.demo_seed_create_society(
    p_name,
    p_slug,
    '18 Demo Residency Road',
    p_city,
    admin_id,
    p_gate_login_mode,
    'pick_name'
  );

  UPDATE public.societies
  SET hindi_available = true,
      unit_label = 'Flat',
      contact_email = NULL,
      contact_phone = NULL
  WHERE id = society_id;

  INSERT INTO public.module_configs (
    society_id,
    module_key,
    enabled,
    residents_visible,
    settings,
    updated_by
  )
  SELECT
    society_id,
    module.key,
    CASE
      WHEN p_full_modules THEN true
      WHEN module.key IN (
        'core',
        'visitor',
        'delivery',
        'billing',
        'service_request',
        'language'
      ) THEN true
      ELSE false
    END,
    true,
    '{}'::jsonb,
    admin_id
  FROM public.modules AS module;

  admin_membership_id := private.demo_seed_membership(
    society_id,
    admin_id,
    ARRAY['admin']::text[],
    anchor - interval '12 months'
  );
  INSERT INTO public.memberships (
    society_id,
    invited_email,
    roles,
    status,
    created_at
  )
  VALUES (
    society_id,
    ('pending.' || p_slug || '@demo.homeish.invalid')::extensions.citext,
    ARRAY['resident']::text[],
    'pending_approval',
    anchor - interval '1 day'
  );

  FOR i IN 1..3 LOOP
    committee_id := private.demo_seed_account(
      'committee-' || i || '.' || p_slug || '@demo.homeish.invalid',
      CASE
        WHEN p_language = 'hi' THEN 'डेमो समिति सदस्य ' || i
        ELSE 'Demo Committee Member ' || i
      END,
      p_language,
      (hashtext(p_slug)::bigint & 65535) + 10 + i,
      anchor - interval '11 months'
    );
    PERFORM private.demo_seed_membership(
      society_id,
      committee_id,
      ARRAY['committee']::text[],
      anchor - interval '11 months'
    );
  END LOOP;

  hk_id := private.demo_seed_account(
    'housekeeping.' || p_slug || '@demo.homeish.invalid',
    CASE
      WHEN p_language = 'hi' THEN 'डेमो हाउसकीपिंग पर्यवेक्षक'
      ELSE 'Demo Housekeeping Supervisor'
    END,
    p_language,
    (hashtext(p_slug)::bigint & 65535) + 20,
    anchor - interval '11 months'
  );
  PERFORM private.demo_seed_membership(
    society_id,
    hk_id,
    ARRAY['hk_supervisor']::text[],
    anchor - interval '11 months'
  );

  FOR i IN 1..4 LOOP
    guard_id := private.demo_seed_account(
      'guard-' || i || '.' || p_slug || '@demo.homeish.invalid',
      CASE
        WHEN p_language = 'hi' THEN 'डेमो गार्ड ' || i
        ELSE 'Demo Guard ' || i
      END,
      p_language,
      (hashtext(p_slug)::bigint & 65535) + 30 + i,
      anchor - interval '11 months'
    );
    guard_membership_id := private.demo_seed_membership(
      society_id,
      guard_id,
      ARRAY['guard']::text[],
      anchor - interval '11 months'
    );
    INSERT INTO public.guard_roster (
      society_id,
      name,
      membership_id,
      created_by
    )
    VALUES (
      society_id,
      CASE
        WHEN p_language = 'hi' THEN 'डेमो गार्ड ' || i
        ELSE 'Demo Guard ' || i
      END,
      CASE
        WHEN p_gate_login_mode = 'individual' THEN guard_membership_id
        ELSE NULL
      END,
      admin_id
    );
  END LOOP;

  FOR i IN 1..ceil(p_unit_count / 10.0)::integer LOOP
    INSERT INTO public.blocks (society_id, name, created_by)
    VALUES (
      society_id,
      CASE
        WHEN p_language = 'hi' THEN 'डेमो ब्लॉक ' || i
        ELSE 'Demo Block ' || chr(64 + i)
      END,
      admin_id
    )
    RETURNING id INTO block_id;

    FOR block_unit IN 1..least(
      10,
      p_unit_count - ((i - 1) * 10)
    ) LOOP
      INSERT INTO public.units (
        society_id,
        block_id,
        number,
        floor,
        unit_type,
        area_sqft,
        created_by
      )
      VALUES (
        society_id,
        block_id,
        chr(64 + i) || '-' || lpad(
          (((block_unit - 1) / 2) + 1)::text,
          2,
          '0'
        ) || CASE WHEN block_unit % 2 = 0 THEN 'B' ELSE 'A' END,
        ((block_unit - 1) / 2) + 1,
        '2 BHK',
        925 + ((block_unit - 1) % 5) * 25,
        admin_id
      )
      RETURNING id INTO unit_id;
      unit_ids := array_append(unit_ids, unit_id);
    END LOOP;
  END LOOP;

  FOR i IN 1..array_length(unit_ids, 1) LOOP
    occupied := i <= ceil(p_unit_count * 0.85)::integer;
    IF occupied THEN
      owner_relation := CASE WHEN i % 5 = 0 THEN 'tenant' ELSE 'owner' END;
      resident_email := CASE
        WHEN i = 1 THEN 'resident-owner.' || p_slug
        WHEN owner_relation = 'tenant' AND NOT tenant_seen
          THEN 'tenant.' || p_slug
        ELSE
          CASE owner_relation
            WHEN 'tenant' THEN 'tenant-'
            ELSE 'owner-'
          END || p_slug || '-' || lpad(i::text, 3, '0')
      END || '@demo.homeish.invalid';
      IF resident_email = 'tenant.' || p_slug || '@demo.homeish.invalid' THEN
        tenant_seen := true;
      END IF;

      resident_id := private.demo_seed_account(
        resident_email,
        CASE
          WHEN p_language = 'hi' THEN 'डेमो निवासी ' || i
          ELSE 'Demo Resident ' || i
        END,
        p_language,
        (hashtext(p_slug)::bigint & 65535) + 100 + i,
        anchor - interval '10 months'
      );
      membership_id := private.demo_seed_membership(
        society_id,
        resident_id,
        ARRAY['resident']::text[],
        anchor - interval '10 months'
      );
      INSERT INTO public.unit_occupants (
        society_id,
        unit_id,
        membership_id,
        relationship,
        is_primary,
        is_approver,
        status,
        started_at,
        created_by
      )
      VALUES (
        society_id,
        unit_ids[i],
        membership_id,
        owner_relation,
        true,
        true,
        CASE
          WHEN owner_relation = 'tenant' AND p_full_modules THEN 'pending'
          ELSE 'active'
        END,
        (anchor - interval '9 months')::date,
        admin_id
      )
      RETURNING id INTO new_occupancy_id;

      IF owner_relation = 'tenant' AND p_full_modules THEN
        PERFORM pg_catalog.set_config(
          'request.jwt.claims',
          pg_catalog.jsonb_build_object(
            'role',
            'authenticated',
            'sub',
            admin_id
          )::text,
          true
        );
        INSERT INTO public.tenancy_moves (
          society_id,
          unit_id,
          tenant_membership_id,
          occupancy_id,
          kind,
          starts_at,
          ends_at,
          agreement_expires_on,
          status,
          approved_at,
          approved_by,
          completion_in_progress,
          client_request_id,
          created_at,
          created_by,
          updated_at,
          updated_by
        )
        VALUES (
          society_id,
          unit_ids[i],
          membership_id,
          new_occupancy_id,
          'move_in',
          anchor - interval '9 months',
          anchor + interval '3 months',
          (anchor + interval '3 months')::date,
          'approved',
          anchor - interval '9 months',
          admin_id,
          true,
          gen_random_uuid(),
          anchor - interval '9 months',
          admin_id,
          anchor - interval '9 months',
          admin_id
        );
        UPDATE public.unit_occupants
        SET status = 'active'
        WHERE id = new_occupancy_id;
        UPDATE public.tenancy_moves AS move
        SET status = 'completed',
            completed_at = anchor - interval '9 months',
            completed_by = admin_id,
            completion_in_progress = false,
            updated_at = anchor - interval '9 months',
            updated_by = admin_id
        WHERE move.occupancy_id = new_occupancy_id;
        PERFORM pg_catalog.set_config(
          'request.jwt.claims',
          '{"role":"service_role"}',
          true
        );
      END IF;

      IF i % 3 = 0 THEN
        family_id := private.demo_seed_account(
          'family.' || p_slug || '.' || i || '@demo.homeish.invalid',
          CASE
            WHEN p_language = 'hi' THEN 'डेमो परिवार सदस्य ' || i
            ELSE 'Demo Family Member ' || i
          END,
          p_language,
          (hashtext(p_slug)::bigint & 65535) + 300 + i,
          anchor - interval '8 months'
        );
        family_membership_id := private.demo_seed_membership(
          society_id,
          family_id,
          ARRAY['resident']::text[],
          anchor - interval '8 months'
        );
        INSERT INTO public.unit_occupants (
          society_id,
          unit_id,
          membership_id,
          relationship,
          is_primary,
          is_approver,
          status,
          started_at,
          created_by
        )
        VALUES (
          society_id,
          unit_ids[i],
          family_membership_id,
          'family',
          false,
          false,
          'active',
          (anchor - interval '7 months')::date,
          admin_id
        );
      END IF;
    END IF;
  END LOOP;

  RETURN pg_catalog.jsonb_build_object(
    'adminUserId', admin_id,
    'adminMembershipId', admin_membership_id,
    'city', p_city,
    'flatCount', p_unit_count,
    'language', p_language,
    'name', p_name,
    'slug', p_slug,
    'societyId', society_id,
    'unitIds', to_jsonb(unit_ids)
  );
END;
$$;

REVOKE ALL ON FUNCTION private.demo_seed_base_society(
  text, text, text, integer, boolean, text, text, date
) FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION public.demo_seed_apply(
  p_reset_day date,
  p_request_trace text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  green_meadows jsonb;
  gulmohar jsonb;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'Demo seed requires service role.' USING ERRCODE = '42501';
  END IF;
  IF p_reset_day IS NULL
    OR p_request_trace IS NULL
    OR char_length(p_request_trace) NOT BETWEEN 1 AND 120
  THEN
    RAISE EXCEPTION 'A reset day and request trace are required.'
      USING ERRCODE = '22023';
  END IF;
  IF EXISTS (
    SELECT 1
    FROM public.societies
    WHERE is_demo
  ) THEN
    RAISE EXCEPTION 'Demo societies already exist; reset them before seeding.'
      USING ERRCODE = '23505';
  END IF;

  green_meadows := private.demo_seed_base_society(
    'Green Meadows Residency',
    'green-meadows',
    'Bangalore',
    50,
    true,
    'en',
    'individual',
    p_reset_day
  );
  gulmohar := private.demo_seed_base_society(
    'Gulmohar Apartments',
    'gulmohar',
    'Pune',
    30,
    false,
    'hi',
    'shared',
    p_reset_day
  );

  RETURN pg_catalog.jsonb_build_object(
    'greenMeadows', green_meadows,
    'gulmohar', gulmohar,
    'resetDay', p_reset_day,
    'requestTrace', p_request_trace
  );
END;
$$;

REVOKE ALL ON FUNCTION public.demo_seed_apply(date, text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.demo_seed_apply(date, text)
  TO service_role;
