-- Demo seed v2: realistic people, towers and flats for the two demo societies.
-- Module groups (billing, finance, staff, maintenance, residents, amenity,
-- communication, governance, gate) add records on top.

-- One fictional mobile range for every seeded person: 90000 NNNNN.
CREATE FUNCTION private.demo_v2_phone(p_number integer)
RETURNS text
LANGUAGE sql
IMMUTABLE
SET search_path = ''
AS $$
  SELECT '90000' || lpad(p_number::text, 5, '0');
$$;

CREATE FUNCTION private.demo_v2_at(
  p_reset_day date,
  p_days_ago integer,
  p_time time
)
RETURNS timestamptz
LANGUAGE sql
STABLE
SET search_path = ''
AS $$
  SELECT ((p_reset_day - p_days_ago) + p_time) AT TIME ZONE 'Asia/Kolkata';
$$;

-- Lets the seed pass through triggers and RPC checks that read auth.uid().
CREATE FUNCTION private.demo_v2_act_as(p_user_id uuid)
RETURNS void
LANGUAGE sql
SET search_path = ''
AS $$
  SELECT pg_catalog.set_config(
    'request.jwt.claims',
    pg_catalog.jsonb_build_object('role', 'authenticated', 'sub', p_user_id)::text,
    true
  );
$$;

CREATE FUNCTION private.demo_v2_act_as_service()
RETURNS void
LANGUAGE sql
SET search_path = ''
AS $$
  SELECT pg_catalog.set_config('request.jwt.claims', '{"role":"service_role"}', true);
$$;

CREATE FUNCTION private.demo_v2_audit(
  p_society_id uuid,
  p_actor_id uuid,
  p_actor_role text,
  p_action text,
  p_entity_type text,
  p_entity_id text,
  p_at timestamptz,
  p_after jsonb DEFAULT NULL,
  p_before jsonb DEFAULT NULL,
  p_reason text DEFAULT NULL
)
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path = ''
AS $$
  INSERT INTO public.audit_logs (
    society_id, actor_id, actor_role, action, entity_type, entity_id,
    "before", "after", reason, request_id, created_at
  )
  VALUES (
    p_society_id, p_actor_id, p_actor_role, p_action, p_entity_type, p_entity_id,
    p_before, p_after, p_reason, 'demo-seed', p_at
  );
$$;

CREATE FUNCTION private.demo_v2_person(
  p_society_id uuid,
  p_email text,
  p_full_name text,
  p_language text,
  p_phone_number integer,
  p_roles text[],
  p_joined_at timestamptz
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  user_id uuid;
  membership_id uuid;
BEGIN
  user_id := private.demo_seed_account(p_email, p_full_name, p_language, 0, p_joined_at);
  UPDATE public.profiles
  SET phone = private.demo_v2_phone(p_phone_number)
  WHERE id = user_id;
  IF p_society_id IS NOT NULL THEN
    membership_id := private.demo_seed_membership(
      p_society_id, user_id, p_roles, p_joined_at
    );
  END IF;
  RETURN pg_catalog.jsonb_build_object(
    'userId', user_id,
    'membershipId', membership_id,
    'name', p_full_name,
    'email', lower(p_email)
  );
END;
$$;

-- Builds one society from a spec and returns the context the module groups use.
CREATE FUNCTION private.demo_v2_society(p_spec jsonb, p_reset_day date)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
#variable_conflict use_variable
DECLARE
  anchor timestamptz := p_reset_day::timestamp AT TIME ZONE 'Asia/Kolkata';
  onboarded_at timestamptz := anchor - interval '26 months';
  slug text := p_spec ->> 'slug';
  lang text := p_spec ->> 'language';
  base integer := (p_spec ->> 'phoneBase')::integer;
  full_modules boolean := (p_spec ->> 'fullModules')::boolean;
  floors integer := (p_spec ->> 'floors')::integer;
  admin jsonb;
  hk jsonb;
  person jsonb;
  partner jsonb;
  landlord jsonb;
  block jsonb;
  position_spec jsonb;
  unit_override jsonb;
  household jsonb;
  society_id uuid;
  block_id uuid;
  unit_id uuid;
  occupant_id uuid;
  partner_occupant_id uuid;
  landlord_occupant_id uuid;
  roster_id uuid;
  flat text;
  flat_key text;
  reserved text;
  email text;
  roles text[];
  is_tenant boolean;
  person_lang text;
  started date;
  joined timestamptz;
  agreement_ends date;
  unit_index integer := 0;
  floor_no integer;
  position_no integer;
  i integer;
  guards jsonb := '[]'::jsonb;
  committee jsonb := '[]'::jsonb;
  blocks jsonb := '[]'::jsonb;
  units jsonb := '[]'::jsonb;
  resident_owner jsonb;
  tenant jsonb;
BEGIN
  admin := private.demo_v2_person(
    NULL, 'admin.' || slug || '@demo.homeish.invalid',
    p_spec #>> '{staff,admin,name}', lang, base + 1, NULL, onboarded_at
  );

  society_id := private.demo_seed_create_society(
    p_spec ->> 'name', slug, p_spec ->> 'address', p_spec ->> 'city',
    (admin ->> 'userId')::uuid, p_spec ->> 'gateMode', 'pick_name'
  );

  UPDATE public.societies
  SET hindi_available = true,
      unit_label = 'Flat',
      contact_email = ('office.' || slug || '@demo.homeish.invalid')::extensions.citext,
      contact_phone = private.demo_v2_phone(base),
      created_at = onboarded_at
  WHERE id = society_id;

  INSERT INTO public.module_configs (
    society_id, module_key, enabled, residents_visible, settings, updated_by
  )
  SELECT
    society_id,
    module.key,
    full_modules OR module.key IN (
      'core', 'visitor', 'delivery', 'billing', 'service_request', 'language'
    ),
    true,
    '{}'::jsonb,
    (admin ->> 'userId')::uuid
  FROM public.modules AS module;

  admin := admin || pg_catalog.jsonb_build_object(
    'membershipId',
    private.demo_seed_membership(
      society_id, (admin ->> 'userId')::uuid, ARRAY['admin']::text[], onboarded_at
    ),
    'title', p_spec #>> '{staff,admin,title}'
  );

  INSERT INTO public.memberships (society_id, invited_email, roles, status, created_at)
  VALUES (
    society_id,
    ('pending.' || slug || '@demo.homeish.invalid')::extensions.citext,
    ARRAY['resident']::text[],
    'pending_approval',
    anchor - interval '1 day'
  );

  hk := private.demo_v2_person(
    society_id, 'housekeeping.' || slug || '@demo.homeish.invalid',
    p_spec #>> '{staff,housekeeping}', lang, base + 5,
    ARRAY['hk_supervisor']::text[], onboarded_at + interval '20 days'
  );

  IF p_spec ->> 'gateMode' = 'shared' THEN
    PERFORM private.demo_v2_audit(
      society_id, (admin ->> 'userId')::uuid, 'admin', 'society.update_gate_settings',
      'society', society_id::text, onboarded_at + interval '3 days',
      pg_catalog.jsonb_build_object(
        'gate_login_mode', 'shared', 'guard_identification', 'pick_name'
      ),
      pg_catalog.jsonb_build_object(
        'gate_login_mode', 'individual', 'guard_identification', 'pick_name'
      )
    );
  END IF;

  FOR i IN 1..jsonb_array_length(p_spec #> '{staff,guards}') LOOP
    person := private.demo_v2_person(
      society_id, 'guard-' || i || '.' || slug || '@demo.homeish.invalid',
      p_spec #>> ARRAY['staff', 'guards', (i - 1)::text], lang, base + 5 + i,
      ARRAY['guard']::text[], onboarded_at + make_interval(days => 4 + i)
    );
    INSERT INTO public.guard_roster (society_id, name, membership_id, created_by, created_at)
    VALUES (
      society_id,
      person ->> 'name',
      CASE WHEN p_spec ->> 'gateMode' = 'individual'
        THEN (person ->> 'membershipId')::uuid END,
      (admin ->> 'userId')::uuid,
      onboarded_at + make_interval(days => 4 + i)
    )
    RETURNING id INTO roster_id;
    PERFORM private.demo_v2_audit(
      society_id, (admin ->> 'userId')::uuid, 'admin', 'guards.add', 'guard',
      roster_id::text, onboarded_at + make_interval(days => 4 + i),
      pg_catalog.jsonb_build_object(
        'name', person ->> 'name',
        'membership_id', CASE WHEN p_spec ->> 'gateMode' = 'individual'
          THEN person ->> 'membershipId' END,
        'active', true
      )
    );
    guards := guards || jsonb_build_array(person || pg_catalog.jsonb_build_object('rosterId', roster_id));
  END LOOP;

  FOR block IN SELECT value FROM jsonb_array_elements(p_spec -> 'blocks') LOOP
    INSERT INTO public.blocks (society_id, name, created_by, created_at)
    VALUES (society_id, block ->> 'name', (admin ->> 'userId')::uuid, onboarded_at)
    RETURNING id INTO block_id;
    blocks := blocks || jsonb_build_array(pg_catalog.jsonb_build_object(
      'id', block_id, 'code', block ->> 'code', 'name', block ->> 'name'
    ));

    FOR floor_no IN 1..floors LOOP
      FOR position_no IN 1..jsonb_array_length(p_spec -> 'positions') LOOP
        unit_index := unit_index + 1;
        flat := (block ->> 'code') || '-' || (floor_no * 100 + position_no)::text;
        flat_key := flat;
        position_spec := p_spec -> 'positions' -> (position_no - 1);
        unit_override := p_spec -> 'unitOverrides' -> flat_key;
        IF unit_override IS NOT NULL THEN
          position_spec := unit_override;
        END IF;

        INSERT INTO public.units (
          society_id, block_id, number, floor, unit_type, area_sqft, created_by, created_at
        )
        VALUES (
          society_id, block_id, flat, floor_no, position_spec ->> 'type',
          (position_spec ->> 'area')::numeric, (admin ->> 'userId')::uuid, onboarded_at
        )
        RETURNING id INTO unit_id;

        household := p_spec -> 'households' -> flat_key;
        IF household IS NULL THEN
          units := units || jsonb_build_array(pg_catalog.jsonb_build_object(
            'id', unit_id, 'number', flat, 'block', block ->> 'code', 'floor', floor_no,
            'type', position_spec ->> 'type', 'area', (position_spec ->> 'area')::numeric,
            'occupancy', 'vacant'
          ));
          CONTINUE;
        END IF;

        is_tenant := (p_spec -> 'tenants') ? flat_key;
        reserved := p_spec -> 'reserved' ->> flat_key;
        email := coalesce(
          reserved,
          CASE WHEN is_tenant THEN 'tenant.' ELSE 'owner.' END || lower(flat) || '.' || slug
        ) || '@demo.homeish.invalid';
        roles := CASE WHEN reserved LIKE 'committee-%'
          THEN ARRAY['committee', 'resident']::text[]
          ELSE ARRAY['resident']::text[] END;
        person_lang := CASE WHEN (p_spec -> 'hindiFlats') ? flat_key THEN 'hi' ELSE lang END;

        IF is_tenant THEN
          started := p_reset_day - (50 + (unit_index * 29) % 620);
          joined := (started + time '18:30') AT TIME ZONE 'Asia/Kolkata';
        ELSE
          started := p_reset_day - (900 + (unit_index * 53) % 2400);
          joined := onboarded_at + make_interval(days => 6 + (unit_index * 7) % 160);
        END IF;

        person := private.demo_v2_person(
          society_id, email, household ->> 0, person_lang,
          base + 100 + unit_index, roles, joined
        );

        INSERT INTO public.unit_occupants (
          society_id, unit_id, membership_id, relationship, is_primary, is_approver,
          status, started_at, created_by, created_at
        )
        VALUES (
          society_id, unit_id, (person ->> 'membershipId')::uuid,
          CASE WHEN is_tenant THEN 'tenant' ELSE 'owner' END, true, true,
          CASE WHEN is_tenant AND full_modules THEN 'pending' ELSE 'active' END,
          started, (admin ->> 'userId')::uuid, joined
        )
        RETURNING id INTO occupant_id;

        landlord := NULL;
        agreement_ends := NULL;
        IF is_tenant THEN
          agreement_ends := (started + interval '11 months')::date;
          WHILE agreement_ends < p_reset_day + 20 LOOP
            agreement_ends := (agreement_ends + interval '11 months')::date;
          END LOOP;

          IF full_modules THEN
            PERFORM private.demo_v2_act_as((admin ->> 'userId')::uuid);
            INSERT INTO public.tenancy_moves (
              society_id, unit_id, tenant_membership_id, occupancy_id, kind,
              starts_at, ends_at, agreement_expires_on, status, approved_at,
              approved_by, completion_in_progress, client_request_id,
              created_at, created_by, updated_at, updated_by
            )
            VALUES (
              society_id, unit_id, (person ->> 'membershipId')::uuid, occupant_id,
              'move_in', joined, (agreement_ends + time '23:00') AT TIME ZONE 'Asia/Kolkata',
              agreement_ends, 'approved', joined, (admin ->> 'userId')::uuid, true,
              gen_random_uuid(), joined - interval '6 days', (admin ->> 'userId')::uuid,
              joined, (admin ->> 'userId')::uuid
            );
            UPDATE public.unit_occupants SET status = 'active' WHERE id = occupant_id;
            UPDATE public.tenancy_moves AS move
            SET status = 'completed',
                completed_at = joined,
                completed_by = (admin ->> 'userId')::uuid,
                completion_in_progress = false,
                updated_at = joined,
                updated_by = (admin ->> 'userId')::uuid
            WHERE move.occupancy_id = occupant_id;
            PERFORM private.demo_v2_act_as_service();
          END IF;

          PERFORM private.demo_v2_audit(
            society_id, (admin ->> 'userId')::uuid, 'admin', 'members.approve',
            'membership', person ->> 'membershipId', joined - interval '2 hours',
            pg_catalog.jsonb_build_object('status', 'active'),
            pg_catalog.jsonb_build_object('status', 'pending_approval')
          );
          PERFORM private.demo_v2_audit(
            society_id, (admin ->> 'userId')::uuid, 'admin', 'members.unit.assign',
            'unit_occupant', occupant_id::text, joined - interval '1 hour',
            pg_catalog.jsonb_build_object(
              'unitId', unit_id, 'membershipId', person ->> 'membershipId',
              'relationship', 'tenant', 'isPrimary', true, 'isApprover', true
            )
          );

          landlord := private.demo_v2_person(
            society_id, 'landlord.' || lower(flat) || '.' || slug || '@demo.homeish.invalid',
            p_spec -> 'landlords' ->> flat_key, lang, base + 300 + unit_index,
            ARRAY['resident']::text[], onboarded_at + make_interval(days => 30 + unit_index)
          );
          INSERT INTO public.unit_occupants (
            society_id, unit_id, membership_id, relationship, is_primary, is_approver,
            status, started_at, created_by, created_at
          )
          VALUES (
            society_id, unit_id, (landlord ->> 'membershipId')::uuid, 'owner', false, false,
            'active', p_reset_day - (1500 + (unit_index * 31) % 1400),
            (admin ->> 'userId')::uuid, onboarded_at + make_interval(days => 30 + unit_index)
          )
          RETURNING id INTO landlord_occupant_id;
          landlord := landlord || pg_catalog.jsonb_build_object('occupantId', landlord_occupant_id);
        END IF;

        partner := NULL;
        IF household ->> 1 IS NOT NULL THEN
          partner := private.demo_v2_person(
            society_id, 'family.' || lower(flat) || '.' || slug || '@demo.homeish.invalid',
            household ->> 1, person_lang, base + 200 + unit_index,
            ARRAY['resident']::text[], joined + interval '3 days'
          );
          INSERT INTO public.unit_occupants (
            society_id, unit_id, membership_id, relationship, is_primary, is_approver,
            status, started_at, created_by, created_at
          )
          VALUES (
            society_id, unit_id, (partner ->> 'membershipId')::uuid, 'family', false, true,
            'active', started, (admin ->> 'userId')::uuid, joined + interval '3 days'
          )
          RETURNING id INTO partner_occupant_id;
          partner := partner || pg_catalog.jsonb_build_object('occupantId', partner_occupant_id);
          IF is_tenant THEN
            PERFORM private.demo_v2_audit(
              society_id, (admin ->> 'userId')::uuid, 'admin', 'members.unit.assign',
              'unit_occupant', partner_occupant_id::text, joined + interval '3 days',
              pg_catalog.jsonb_build_object(
                'unitId', unit_id, 'membershipId', partner ->> 'membershipId',
                'relationship', 'family', 'isPrimary', false, 'isApprover', true
              )
            );
          END IF;
        END IF;

        person := person || pg_catalog.jsonb_build_object(
          'occupantId', occupant_id, 'unitId', unit_id, 'unitNumber', flat
        );
        IF reserved = 'resident-owner.' || slug THEN
          resident_owner := person;
        ELSIF reserved = 'tenant.' || slug THEN
          tenant := person;
        ELSIF reserved LIKE 'committee-%' THEN
          committee := committee || jsonb_build_array(person || pg_catalog.jsonb_build_object(
            'seat', split_part(reserved, '.', 1),
            'title', p_spec -> 'committeeTitles' ->> split_part(reserved, '.', 1)
          ));
        END IF;

        units := units || jsonb_build_array(pg_catalog.jsonb_build_object(
          'id', unit_id, 'number', flat, 'block', block ->> 'code', 'floor', floor_no,
          'type', position_spec ->> 'type', 'area', (position_spec ->> 'area')::numeric,
          'occupancy', CASE WHEN is_tenant THEN 'tenant' ELSE 'owner' END,
          'startedOn', started,
          'agreementEndsOn', agreement_ends,
          'primary', person,
          'family', partner,
          'landlord', landlord
        ));
      END LOOP;
    END LOOP;
  END LOOP;

  PERFORM private.demo_v2_audit(
    society_id, (admin ->> 'userId')::uuid, 'admin', 'members.invite', 'membership',
    (
      SELECT id::text FROM public.memberships
      WHERE memberships.society_id = society_id
        AND invited_email = ('pending.' || slug || '@demo.homeish.invalid')::extensions.citext
    ),
    anchor - interval '1 day',
    pg_catalog.jsonb_build_object(
      'email', 'pending.' || slug || '@demo.homeish.invalid',
      'roles', ARRAY['resident']::text[], 'unitId', NULL
    )
  );

  SELECT coalesce(jsonb_agg(item ORDER BY item ->> 'seat'), '[]'::jsonb)
  INTO committee FROM jsonb_array_elements(committee) AS item;

  RETURN pg_catalog.jsonb_build_object(
    'societyId', society_id,
    'slug', slug,
    'name', p_spec ->> 'name',
    'city', p_spec ->> 'city',
    'language', lang,
    'fullModules', full_modules,
    'gateMode', p_spec ->> 'gateMode',
    'phoneBase', base,
    'resetDay', p_reset_day,
    'anchor', anchor,
    'onboardedAt', onboarded_at,
    'admin', admin,
    'housekeeping', hk,
    'committee', committee,
    'residentOwner', resident_owner,
    'tenant', tenant,
    'guards', guards,
    'blocks', blocks,
    'units', units
  );
END;
$$;

-- Shared master records that several module groups reference (full-module society only).
CREATE FUNCTION private.demo_v2_masters(p_ctx jsonb, p_reset_day date)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
#variable_conflict use_variable
DECLARE
  society_id uuid := (p_ctx ->> 'societyId')::uuid;
  admin_id uuid := (p_ctx #>> '{admin,userId}')::uuid;
  base integer := (p_ctx ->> 'phoneBase')::integer;
  onboarded_at timestamptz := (p_ctx ->> 'onboardedAt')::timestamptz;
  item jsonb;
  new_id uuid;
  i integer := 0;
  vendors jsonb := '[]'::jsonb;
  society_staff jsonb := '[]'::jsonb;
  helpers jsonb := '[]'::jsonb;
  amenities jsonb := '[]'::jsonb;
BEGIN
  FOR item IN SELECT value FROM jsonb_array_elements($vendors$[
    {"key": "lift", "name": "Sri Sai Lift Services", "category": "Lift maintenance", "contact": "Venkatesh Murthy", "gstin": "29AAKFS4821K1Z3", "terms": 30},
    {"key": "electrical", "name": "Brightline Electricals", "category": "Electrical", "contact": "Naveen Prakash", "gstin": "29AAJFB7310M1Z8", "terms": 15},
    {"key": "water", "name": "AquaPure Water Solutions", "category": "STP and WTP operations", "contact": "Suresh Babu", "gstin": "29AAMCA5512P1Z1", "terms": 30},
    {"key": "garden", "name": "GreenLeaf Landscaping", "category": "Gardening", "contact": "Shivakumar R", "gstin": null, "terms": 7},
    {"key": "security", "name": "ShieldGuard Security Services", "category": "Security agency", "contact": "Major (Retd.) Prakash Rao", "gstin": "29AAQCS2047D1ZK", "terms": 30},
    {"key": "housekeeping", "name": "CleanSweep Facility Services", "category": "Housekeeping agency", "contact": "Joseph Antony", "gstin": "29AAFCC6631H1Z2", "terms": 30},
    {"key": "plumbing", "name": "FlowRight Plumbing Works", "category": "Plumbing", "contact": "Mahadev Patil", "gstin": null, "terms": 7},
    {"key": "hvac", "name": "Coolbreeze HVAC Services", "category": "Air conditioning", "contact": "Rakesh Shetty", "gstin": "29AAHFC9014Q1Z6", "terms": 30},
    {"key": "pest", "name": "PestAway Pest Control", "category": "Pest control", "contact": "Imran Sheikh", "gstin": "29AAKFP3378B1Z9", "terms": 15},
    {"key": "fire", "name": "FireSafe Systems", "category": "Fire safety", "contact": "Anil Fernandes", "gstin": "29AABCF4402E1Z4", "terms": 45},
    {"key": "tanker", "name": "Kaveri Water Tankers", "category": "Water tanker supply", "contact": "Nagaraj K", "gstin": null, "terms": 0},
    {"key": "pool", "name": "BlueWave Pool Care", "category": "Swimming pool maintenance", "contact": "Dinesh Kumar", "gstin": "29AAJFB1187N1Z7", "terms": 30},
    {"key": "dg", "name": "PowerPlus DG Services", "category": "DG set maintenance", "contact": "Harish Gowda", "gstin": "29AAKFP5560C1Z2", "terms": 30},
    {"key": "painting", "name": "Om Sai Painting and Waterproofing", "category": "Civil and painting", "contact": "Ramesh Chavan", "gstin": "29AAPFO8823J1Z5", "terms": 30},
    {"key": "quickfix", "name": "QuickFix Home Repairs", "category": "Civil and painting", "contact": "Salim Khan", "gstin": null, "terms": 0,
     "blacklisted": "Left the lobby false-ceiling repair half finished in March and did not refund the advance."}
  ]$vendors$::jsonb) LOOP
    i := i + 1;
    INSERT INTO public.vendors (
      society_id, name, category, contact_person, phone, email, gstin, pan,
      payment_terms_days, onboarded_date, active, client_request_id,
      created_at, created_by, blacklisted, blacklist_reason, blacklisted_at, blacklisted_by
    )
    VALUES (
      society_id, item ->> 'name', item ->> 'category', item ->> 'contact',
      private.demo_v2_phone(base + 1500 + i),
      'accounts.' || (item ->> 'key') || '@vendor.demo.homeish.invalid',
      item ->> 'gstin', substr(item ->> 'gstin', 3, 10), (item ->> 'terms')::integer,
      (onboarded_at + make_interval(days => 10 + i * 9))::date, NOT item ? 'blacklisted', gen_random_uuid(),
      onboarded_at + make_interval(days => 10 + i * 9), admin_id,
      item ? 'blacklisted', item ->> 'blacklisted',
      CASE WHEN item ? 'blacklisted'
        THEN (p_ctx ->> 'anchor')::timestamptz - interval '9 months' END,
      CASE WHEN item ? 'blacklisted' THEN admin_id END
    )
    RETURNING id INTO new_id;
    PERFORM private.demo_v2_audit(
      society_id, admin_id, 'admin', 'vendor.create', 'vendor', new_id::text,
      onboarded_at + make_interval(days => 10 + i * 9),
      pg_catalog.jsonb_build_object('name', item ->> 'name', 'category', item ->> 'category', 'active', true),
      NULL, NULL
    );
    vendors := vendors || jsonb_build_array(pg_catalog.jsonb_build_object(
      'key', item ->> 'key', 'id', new_id, 'name', item ->> 'name',
      'category', item ->> 'category', 'blacklisted', item ? 'blacklisted'
    ));
  END LOOP;

  i := 0;
  FOR item IN SELECT value FROM jsonb_array_elements($staff$[
    {"key": "supervisor", "name": "Thomas Varghese", "role": "Facility Supervisor", "department": "Administration", "type": "permanent", "off": "sunday", "id": "4417"},
    {"key": "accounts", "name": "Kavitha Nagaraj", "role": "Accounts Assistant", "department": "Administration", "type": "part_time", "off": "sunday", "id": "9052"},
    {"key": "plumber", "name": "Manjunath S", "role": "Plumber", "department": "Maintenance", "type": "permanent", "off": "tuesday", "id": "2286"},
    {"key": "electrician", "name": "Ravi Kumar M", "role": "Electrician", "department": "Maintenance", "type": "permanent", "off": "wednesday", "id": "7731"},
    {"key": "stp", "name": "Anil Kumar", "role": "STP Operator", "department": "Maintenance", "type": "contract", "off": "thursday", "id": "6604"},
    {"key": "pump", "name": "Muniraju", "role": "Pump and Lift Operator", "department": "Maintenance", "type": "contract", "off": "friday", "id": "3318"},
    {"key": "gardener", "name": "Shivanna", "role": "Gardener", "department": "Landscaping", "type": "contract", "off": "monday", "id": "5129"},
    {"key": "hk1", "name": "Lakshmamma", "role": "Housekeeping Attendant", "department": "Housekeeping", "type": "contract", "off": "monday", "id": "8840"},
    {"key": "hk2", "name": "Shanthamma", "role": "Housekeeping Attendant", "department": "Housekeeping", "type": "contract", "off": "tuesday", "id": "1907"},
    {"key": "hk3", "name": "Parvathi R", "role": "Housekeeping Attendant", "department": "Housekeeping", "type": "contract", "off": "wednesday", "id": "6273"},
    {"key": "hk4", "name": "Renuka Devi", "role": "Housekeeping Attendant", "department": "Housekeeping", "type": "contract", "off": "thursday", "id": "3482", "status": "on_notice"},
    {"key": "hk5", "name": "Prakash Gowda", "role": "Housekeeping Attendant", "department": "Housekeeping", "type": "daily_wage", "off": "friday", "id": "7015", "status": "left"}
  ]$staff$::jsonb) LOOP
    i := i + 1;
    INSERT INTO public.staff_members (
      society_id, staff_type, full_name, phone, id_type, id_last_four, job_role,
      police_verified, status, created_by, created_at, department, designation,
      employment_type, joining_date, weekly_off, employment_status, exit_date
    )
    VALUES (
      society_id, 'society', item ->> 'name', private.demo_v2_phone(base + 1600 + i),
      'aadhaar', item ->> 'id', item ->> 'role', i <> 6, 'active', admin_id,
      onboarded_at + make_interval(days => 2 + i), item ->> 'department', item ->> 'role',
      item ->> 'type', (onboarded_at - make_interval(days => 40 * i))::date, item ->> 'off',
      coalesce(item ->> 'status', 'active'),
      CASE WHEN item ->> 'status' = 'left' THEN p_reset_day - 45 END
    )
    RETURNING id INTO new_id;
    PERFORM private.demo_v2_audit(
      society_id, admin_id, 'admin', 'staff.create', 'staff', new_id::text,
      onboarded_at + make_interval(days => 2 + i),
      pg_catalog.jsonb_build_object('staff_type', 'society', 'full_name', item ->> 'name',
        'status', 'active', 'job_role', item ->> 'role'),
      NULL, NULL
    );
    society_staff := society_staff || jsonb_build_array(pg_catalog.jsonb_build_object(
      'key', item ->> 'key', 'id', new_id, 'name', item ->> 'name', 'role', item ->> 'role',
      'status', coalesce(item ->> 'status', 'active')
    ));
  END LOOP;

  i := 0;
  FOR item IN SELECT value FROM jsonb_array_elements($helpers$[
    {"name": "Sarojamma", "role": "Maid", "flats": ["A-101", "A-302", "A-403"]},
    {"name": "Gowramma", "role": "Maid", "flats": ["A-201", "A-502"]},
    {"name": "Selvi Murugan", "role": "Maid", "flats": ["B-303", "B-503", "B-602"]},
    {"name": "Manjula K", "role": "Maid", "flats": ["C-101", "C-301", "C-401"]},
    {"name": "Shabnam Bi", "role": "Maid", "flats": ["A-201", "B-401", "B-901"]},
    {"name": "Rani Devi", "role": "Maid", "flats": ["C-702", "C-801"]},
    {"name": "Lakshmi Bai", "role": "Cook", "flats": ["A-302", "A-1001"]},
    {"name": "Kalpana Shetty", "role": "Cook", "flats": ["B-301", "B-801", "C-601"]},
    {"name": "Bhagyamma", "role": "Cook", "flats": ["B-702", "C-1001"]},
    {"name": "Ramu Naik", "role": "Driver", "flats": ["A-1001"]},
    {"name": "Venkatesh B", "role": "Driver", "flats": ["C-1003"]},
    {"name": "Mary Jacob", "role": "Nanny", "flats": ["A-701"]},
    {"name": "Pushpa Latha", "role": "Nanny", "flats": ["B-201"]},
    {"name": "Suresh", "role": "Car cleaner", "flats": ["A-101", "A-401", "B-101", "B-503", "C-201", "C-601"]},
    {"name": "Kumar Swamy", "role": "Car cleaner", "flats": ["A-901", "B-801", "C-301", "C-1001"]},
    {"name": "Annamma Joseph", "role": "Elderly care attendant", "flats": ["A-1001"]},
    {"name": "Nagamma", "role": "Maid", "flats": ["C-201"], "status": "blocked"},
    {"name": "Yellappa", "role": "Newspaper delivery", "flats": ["A-101", "A-301", "B-101", "B-303", "C-101", "C-902"]}
  ]$helpers$::jsonb) LOOP
    i := i + 1;
    INSERT INTO public.staff_members (
      society_id, staff_type, full_name, phone, id_type, id_last_four, job_role,
      police_verified, status, created_by, created_at
    )
    VALUES (
      society_id, 'domestic', item ->> 'name', private.demo_v2_phone(base + 1700 + i),
      CASE WHEN i % 5 = 0 THEN 'voter_id' ELSE 'aadhaar' END,
      lpad(((i * 7919) % 10000)::text, 4, '0'), item ->> 'role', i % 4 <> 0,
      coalesce(item ->> 'status', 'active'), admin_id,
      onboarded_at + make_interval(days => 20 + i * 11)
    )
    RETURNING id INTO new_id;
    PERFORM private.demo_v2_audit(
      society_id, admin_id, 'admin', 'staff.create', 'staff', new_id::text,
      onboarded_at + make_interval(days => 20 + i * 11),
      pg_catalog.jsonb_build_object('staff_type', 'domestic', 'full_name', item ->> 'name',
        'status', 'active', 'job_role', item ->> 'role'),
      NULL, NULL
    );
    helpers := helpers || jsonb_build_array(pg_catalog.jsonb_build_object(
      'id', new_id, 'name', item ->> 'name', 'role', item ->> 'role',
      'status', coalesce(item ->> 'status', 'active'), 'flats', item -> 'flats'
    ));
  END LOOP;

  i := 0;
  FOR item IN SELECT value FROM jsonb_array_elements($amenities$[
    {"key": "hall", "name": "Clubhouse Party Hall", "capacity": 120, "fee": 350000, "deposit": 500000, "mode": "exclusive", "setup": 60, "cleanup": 60, "lead": 1440, "horizon": 90, "daily": 1,
     "rules": "Bookings close at 10:30 pm. Music must stop by 10 pm as per BBMP rules. No open flames or confetti cannons. Deposit is refunded within 7 days after the hall check."},
    {"key": "pool", "name": "Swimming Pool", "capacity": 25, "fee": 0, "mode": "shared", "setup": 0, "cleanup": 0, "lead": 0, "horizon": 7, "daily": 1,
     "rules": "Swimming costume and cap required. Children under 12 must be accompanied by an adult. Pool closed on Mondays for cleaning."},
    {"key": "gym", "name": "Gymnasium", "capacity": 15, "fee": 0, "mode": "shared", "setup": 0, "cleanup": 0, "lead": 0, "horizon": 3, "daily": 2,
     "rules": "Wipe equipment after use. Indoor shoes only. Minimum age 16."},
    {"key": "badminton", "name": "Badminton Court", "capacity": 4, "fee": 0, "mode": "exclusive", "setup": 0, "cleanup": 0, "lead": 30, "horizon": 7, "daily": 1,
     "rules": "One hour per flat per day. Non-marking shoes only."},
    {"key": "tennis", "name": "Tennis Court", "capacity": 4, "fee": 0, "mode": "exclusive", "setup": 0, "cleanup": 0, "lead": 30, "horizon": 7, "daily": 1,
     "rules": "Floodlights switch off at 9:30 pm. One hour per flat per day."},
    {"key": "guest_room", "name": "Guest Room", "capacity": 2, "fee": 150000, "deposit": 200000, "mode": "exclusive", "setup": 0, "cleanup": 120, "lead": 1440, "horizon": 60, "daily": 1,
     "rules": "Maximum three consecutive nights. Guest ID must be shared with the security desk at check-in."},
    {"key": "theatre", "name": "Mini Theatre", "capacity": 18, "fee": 100000, "deposit": 200000, "mode": "exclusive", "setup": 15, "cleanup": 15, "lead": 120, "horizon": 30, "daily": 1,
     "rules": "No food inside the theatre except bottled water. Report any projector fault at the clubhouse desk."},
    {"key": "yoga", "name": "Yoga and Activity Room", "capacity": 30, "fee": 0, "mode": "shared", "setup": 0, "cleanup": 0, "lead": 0, "horizon": 14,
     "rules": "Used for classes in the mornings and evenings. Mats are provided; please bring your own towel."},
    {"key": "bbq", "name": "Barbecue Terrace", "capacity": 25, "fee": 150000, "deposit": 300000, "mode": "exclusive", "setup": 30, "cleanup": 60, "lead": 1440, "horizon": 45, "daily": 1,
     "rules": "Charcoal and gas grills only in the marked area. Terrace closes at 11 pm."}
  ]$amenities$::jsonb) LOOP
    i := i + 1;
    INSERT INTO public.amenities (
      society_id, name, capacity, fee_paise, deposit_paise, rules, active,
      created_by, updated_by, client_request_id, booking_mode, setup_minutes,
      cleanup_minutes, lead_minutes, horizon_days, daily_limit
    )
    VALUES (
      society_id, item ->> 'name', (item ->> 'capacity')::integer, (item ->> 'fee')::bigint,
      (item ->> 'deposit')::bigint, item ->> 'rules', true, admin_id, admin_id,
      gen_random_uuid(), item ->> 'mode', (item ->> 'setup')::integer,
      (item ->> 'cleanup')::integer, (item ->> 'lead')::integer,
      (item ->> 'horizon')::integer, (item ->> 'daily')::integer
    )
    RETURNING id INTO new_id;
    PERFORM private.demo_v2_audit(
      society_id, admin_id, 'admin', 'amenity.save', 'amenity', new_id::text,
      onboarded_at + make_interval(days => 30 + i),
      pg_catalog.jsonb_build_object('active', true, 'capacity', (item ->> 'capacity')::integer, 'slots', '[]'::jsonb),
      NULL, NULL
    );
    amenities := amenities || jsonb_build_array(pg_catalog.jsonb_build_object(
      'key', item ->> 'key', 'id', new_id, 'name', item ->> 'name', 'mode', item ->> 'mode'
    ));
  END LOOP;

  RETURN p_ctx || pg_catalog.jsonb_build_object(
    'vendors', vendors,
    'societyStaff', society_staff,
    'helpers', helpers,
    'amenities', amenities
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.demo_seed_apply(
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
  ctx jsonb;
  module_group text;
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
  IF EXISTS (SELECT 1 FROM public.societies WHERE is_demo) THEN
    RAISE EXCEPTION 'Demo societies already exist; reset them before seeding.'
      USING ERRCODE = '23505';
  END IF;

  green_meadows := private.demo_v2_society($spec$
{
  "name": "Green Meadows Residency",
  "slug": "green-meadows",
  "address": "14, Kasavanahalli Main Road, off Sarjapur Road",
  "city": "Bengaluru",
  "language": "en",
  "fullModules": true,
  "gateMode": "individual",
  "phoneBase": 10000,
  "floors": 10,
  "blocks": [
    {"code": "A", "name": "Aster"},
    {"code": "B", "name": "Banyan"},
    {"code": "C", "name": "Cedar"}
  ],
  "positions": [
    {"type": "3 BHK", "area": 1640},
    {"type": "2 BHK", "area": 1215},
    {"type": "3 BHK", "area": 1585}
  ],
  "unitOverrides": {
    "C-1001": {"type": "4 BHK Penthouse", "area": 2380},
    "C-1002": {"type": "4 BHK Penthouse", "area": 2150},
    "C-1003": {"type": "4 BHK Penthouse", "area": 2310}
  },
  "staff": {
    "admin": {"name": "Ramesh Kulkarni", "title": "Estate Manager"},
    "housekeeping": "Mary Joseph",
    "guards": ["Basavaraj Hadimani", "Pradeep Thapa", "Lokesh Naik", "Imran Pasha"]
  },
  "committeeTitles": {
    "committee-1": "Secretary",
    "committee-2": "President",
    "committee-3": "Treasurer"
  },
  "reserved": {
    "A-302": "resident-owner.green-meadows",
    "B-702": "tenant.green-meadows",
    "C-801": "committee-1.green-meadows",
    "A-1001": "committee-2.green-meadows",
    "B-301": "committee-3.green-meadows"
  },
  "tenants": ["A-102", "A-503", "A-801", "A-1003", "B-201", "B-402", "B-702",
    "B-903", "C-103", "C-302", "C-503", "C-702", "C-803", "C-1002"],
  "hindiFlats": ["A-702", "C-602", "C-802", "C-703"],
  "households": {
    "A-101": ["Venkatesh Iyer", "Lalitha Iyer"],
    "A-102": ["Rohan Malhotra", null],
    "A-103": ["Manjunath Gowda", "Shwetha Manjunath"],
    "A-201": ["Farah Siddiqui", "Imtiaz Siddiqui"],
    "A-202": ["Prakash Hegde", null],
    "A-203": ["Anitha Reddy", "Srinivas Reddy"],
    "A-301": ["Thomas Mathew", "Susan Thomas"],
    "A-302": ["Priya Raghunathan", "Karthik Raghunathan"],
    "A-303": ["Debashish Banerjee", null],
    "A-401": ["Kiran Shetty", "Pooja Shetty"],
    "A-402": ["Nandini Rao", null],
    "A-403": ["Arvind Krishnamurthy", "Meera Arvind"],
    "A-501": ["Sanjay Gupta", null],
    "A-502": ["Rekha Nair", "Unnikrishnan Nair"],
    "A-503": ["Aditya Kulkarni", "Sneha Kulkarni"],
    "A-601": ["Mohammed Irfan", null],
    "A-602": ["Geetha Subramanian", null],
    "A-701": ["Rajesh Pillai", "Divya Rajesh"],
    "A-702": ["Harpreet Kaur", null],
    "A-703": ["Naveen Kumar", null],
    "A-801": ["Sowmya Ramesh", null],
    "A-802": ["Joseph D'Souza", "Celine D'Souza"],
    "A-803": ["Ashok Jain", null],
    "A-901": ["Vinay Bhat", "Archana Bhat"],
    "A-902": ["Lakshmi Prasad", null],
    "A-903": ["Siddharth Menon", null],
    "A-1001": ["Harish Menon", "Radha Menon"],
    "A-1002": ["Shalini Agarwal", null],
    "A-1003": ["Varun Chandrasekhar", null],
    "B-101": ["Ravi Shankar", "Usha Ravi"],
    "B-102": ["Fatima Begum", null],
    "B-103": ["Girish Kamath", null],
    "B-201": ["Neha Saxena", "Ankit Saxena"],
    "B-202": ["Sunil Patil", null],
    "B-301": ["Suresh Agarwal", "Kamala Agarwal"],
    "B-302": ["Anand Joshi", null],
    "B-303": ["Chitra Venkataraman", "Ramesh Venkataraman"],
    "B-401": ["Abdul Rahman", null],
    "B-402": ["Pranav Deshmukh", null],
    "B-403": ["Bhavana Murthy", "Sudhir Murthy"],
    "B-501": ["Sandeep Rao", null],
    "B-502": ["Jayashree Naidu", null],
    "B-503": ["Mathew George", "Annie Mathew"],
    "B-601": ["Ramakrishna Hebbar", null],
    "B-602": ["Swati Mukherjee", "Arnab Mukherjee"],
    "B-603": ["Gopal Krishnan", null],
    "B-701": ["Kavya Srinath", null],
    "B-702": ["Rahul Verma", "Ishita Verma"],
    "B-703": ["Sheela Fernandes", null],
    "B-801": ["Prasanna Kumar", "Vidya Prasanna"],
    "B-802": ["Nikhil Bansal", null],
    "B-803": ["Padma Srinivasan", null],
    "B-901": ["Yusuf Khan", "Shabana Khan"],
    "B-902": ["Deepak Shenoy", null],
    "B-903": ["Ritika Arora", null],
    "B-1001": ["Uday Kiran", "Sravani Uday"],
    "B-1003": ["Raghavendra Rao", null],
    "C-101": ["Ganesh Moorthy", "Sudha Ganesh"],
    "C-102": ["Ayesha Sultana", null],
    "C-103": ["Kunal Mehta", null],
    "C-201": ["Satish Kumar", "Latha Satish"],
    "C-202": ["Bindu Varghese", null],
    "C-203": ["Mahesh Reddy", null],
    "C-301": ["Shruti Hegde", "Vikram Hegde"],
    "C-302": ["Arjun Nambiar", null],
    "C-303": ["Kalpana Das", null],
    "C-401": ["Ramesh Babu", "Saroja Ramesh"],
    "C-403": ["Pallavi Desai", null],
    "C-501": ["Ajay Singh", "Komal Singh"],
    "C-502": ["Vasanthi Raju", null],
    "C-503": ["Tanvi Kapoor", null],
    "C-601": ["Srikanth Iyengar", "Vani Srikanth"],
    "C-602": ["Mohan Lal", null],
    "C-603": ["Jennifer Lobo", "Clifford Lobo"],
    "C-701": ["Shankar Narayan", null],
    "C-702": ["Karan Oberoi", "Simran Oberoi"],
    "C-703": ["Asha Kumari", null],
    "C-801": ["Deepa Raghavan", "Suresh Raghavan"],
    "C-802": ["Prem Chand", null],
    "C-803": ["Sameer Joshi", null],
    "C-902": ["Lalith Kumar", "Hema Lalith"],
    "C-903": ["Rosamma Thomas", null],
    "C-1001": ["Narendra Shetty", "Sumana Shetty"],
    "C-1002": ["Aakash Tiwari", null],
    "C-1003": ["Krishna Prasad", "Anupama Krishna"]
  },
  "landlords": {
    "A-102": "Mahalakshmi Sundaram",
    "A-503": "Ramprasad Bhat",
    "A-801": "Joseph Kurian",
    "A-1003": "Vandana Sharma",
    "B-201": "Nitin Goyal",
    "B-402": "Sheetal Rao",
    "B-702": "Harsha Vardhan",
    "B-903": "Ameena Basheer",
    "C-103": "Prakash Nayak",
    "C-302": "Usha Rani",
    "C-503": "Dinesh Malhotra",
    "C-702": "Sudarshan Iyer",
    "C-803": "Leela Menon",
    "C-1002": "Kishore Reddy"
  }
}
$spec$::jsonb, p_reset_day);

  gulmohar := private.demo_v2_society($spec$
{
  "name": "Gulmohar Apartments",
  "slug": "gulmohar",
  "address": "Plot 22, Karve Nagar, near Kakade City",
  "city": "Pune",
  "language": "hi",
  "fullModules": false,
  "gateMode": "shared",
  "phoneBase": 20000,
  "floors": 5,
  "blocks": [
    {"code": "A", "name": "ए विंग"},
    {"code": "B", "name": "बी विंग"}
  ],
  "positions": [
    {"type": "2 BHK", "area": 980},
    {"type": "1 BHK", "area": 650},
    {"type": "2 BHK", "area": 935}
  ],
  "unitOverrides": {},
  "staff": {
    "admin": {"name": "प्रशांत जोशी", "title": "सोसाइटी मैनेजर"},
    "housekeeping": "सुनीता कांबळे",
    "guards": ["रामदास पवार", "संतोष यादव", "गणेश शिंदे", "बहादुर थापा"]
  },
  "committeeTitles": {
    "committee-1": "सचिव",
    "committee-2": "अध्यक्ष",
    "committee-3": "कोषाध्यक्ष"
  },
  "reserved": {
    "A-201": "resident-owner.gulmohar",
    "A-403": "tenant.gulmohar",
    "B-301": "committee-1.gulmohar",
    "A-101": "committee-2.gulmohar",
    "A-502": "committee-3.gulmohar"
  },
  "tenants": ["A-102", "A-403", "B-201", "B-302", "B-502"],
  "hindiFlats": [],
  "households": {
    "A-101": ["विजय पाटील", "सुनंदा पाटील"],
    "A-102": ["रोहित सिंह", null],
    "A-103": ["माधव देशपांडे", "मृणाल देशपांडे"],
    "A-201": ["सुहास कुलकर्णी", "अपर्णा कुलकर्णी"],
    "A-202": ["राजेंद्र गायकवाड", null],
    "A-203": ["मीनाक्षी जोशी", null],
    "A-301": ["अनिल भोसले", "वैशाली भोसले"],
    "A-303": ["प्रकाश अग्रवाल", null],
    "A-401": ["शिल्पा मराठे", null],
    "A-402": ["दत्तात्रय साठे", "उषा साठे"],
    "A-403": ["नेहा मिश्रा", "अंकित मिश्रा"],
    "A-501": ["संजय चव्हाण", null],
    "A-502": ["अनिल शहा", "हेमा शहा"],
    "A-503": ["मंगेश लोखंडे", null],
    "B-101": ["शुभांगी पवार", null],
    "B-102": ["किशोर नाईक", "सविता नाईक"],
    "B-201": ["आदित्य त्रिपाठी", null],
    "B-202": ["रमेश वाघ", null],
    "B-203": ["ज्योती केळकर", "श्रीकांत केळकर"],
    "B-301": ["स्मिता गोखले", "मकरंद गोखले"],
    "B-302": ["प्रिया यादव", null],
    "B-303": ["हेमंत भालेराव", null],
    "B-401": ["सुरेश काळे", "मंगला काळे"],
    "B-403": ["नितीन शिर्के", null],
    "B-501": ["वर्षा इनामदार", null],
    "B-502": ["सौरभ पांडे", null]
  },
  "landlords": {
    "A-102": "मधुकर जाधव",
    "A-403": "सुधा रानडे",
    "B-201": "प्रमोद बेडेकर",
    "B-302": "लता परांजपे",
    "B-502": "उमेश करंदीकर"
  }
}
$spec$::jsonb, p_reset_day);

  green_meadows := private.demo_v2_masters(green_meadows, p_reset_day);

  -- Groups run in dependency order; a group that is not installed is skipped.
  FOREACH ctx IN ARRAY ARRAY[green_meadows, gulmohar] LOOP
    FOREACH module_group IN ARRAY ARRAY[
      'billing', 'finance', 'staff', 'maintenance', 'residents',
      'amenity', 'communication', 'governance', 'gate'
    ] LOOP
      IF to_regprocedure('private.demo_v2_' || module_group || '(jsonb,date)') IS NOT NULL THEN
        EXECUTE format('SELECT private.%I($1, $2)', 'demo_v2_' || module_group)
          USING ctx, p_reset_day;
        PERFORM private.demo_v2_act_as_service();
      END IF;
    END LOOP;
  END LOOP;

  UPDATE public.societies
  SET plan = CASE slug WHEN 'green-meadows' THEN 'ultra' WHEN 'gulmohar' THEN 'basic' END
  WHERE is_demo AND slug IN ('green-meadows', 'gulmohar');

  RETURN pg_catalog.jsonb_build_object(
    'greenMeadows', green_meadows,
    'gulmohar', gulmohar,
    'resetDay', p_reset_day,
    'requestTrace', p_request_trace
  );
END;
$$;

REVOKE ALL ON FUNCTION private.demo_v2_phone(integer)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.demo_v2_at(date, integer, time)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.demo_v2_act_as(uuid)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.demo_v2_act_as_service()
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.demo_v2_audit(
  uuid, uuid, text, text, text, text, timestamptz, jsonb, jsonb, text
) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.demo_v2_person(
  uuid, text, text, text, integer, text[], timestamptz
) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.demo_v2_society(jsonb, date)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.demo_v2_masters(jsonb, date)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.demo_seed_apply(date, text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.demo_seed_apply(date, text) TO service_role;
