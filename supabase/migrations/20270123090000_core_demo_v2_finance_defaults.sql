-- Keep demo actor claims aligned with PostgREST and preserve developer-owned settings.
CREATE OR REPLACE FUNCTION private.demo_v2_act_as(p_user_id uuid)
RETURNS void
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  PERFORM pg_catalog.set_config(
    'request.jwt.claims',
    pg_catalog.jsonb_build_object('role', 'authenticated', 'sub', p_user_id)::text,
    true
  );
  PERFORM pg_catalog.set_config('request.jwt.claim.role', 'authenticated', true);
  PERFORM pg_catalog.set_config('request.jwt.claim.sub', p_user_id::text, true);
END;
$$;

CREATE OR REPLACE FUNCTION private.demo_v2_amenity_setup(p jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
#variable_conflict use_variable
DECLARE
  v_b jsonb := p->'b';
  v_soc uuid := (v_b->>'soc')::uuid;
  v_admin uuid := (v_b->>'admin')::uuid;
  v_reset date := (v_b->>'reset')::date;
  v_am jsonb := p->'am';
  v_at timestamptz := (p->>'settings_at')::timestamptz;
  v_row public.amenities;
  v_eqrow public.amenity_equipment;
  v_eq jsonb := '{}'::jsonb;
  v_x record;
  v_c date;
  v_i integer := 0;
BEGIN
  FOR v_x IN
    SELECT * FROM (VALUES
      ('hall', ARRAY['Accessible washroom', 'Ramp access'], 2, 0, true),
      ('pool', ARRAY['Pool hoist', 'Step-free changing room'], NULL, 4, false),
      ('gym', ARRAY['Step-free entry'], NULL, 0, false),
      ('badminton', ARRAY[]::text[], 3, 0, false),
      ('theatre', ARRAY['Wheelchair space in front row'], 2, 0, false),
      ('yoga', ARRAY['Ground floor', 'Step-free entry'], NULL, 5, false)
    ) AS t(k, feats, peak, guests, dep_first)
  LOOP
    SELECT * INTO v_row FROM public.amenities
    WHERE society_id = v_soc AND id = (v_am->>v_x.k)::uuid;
    UPDATE public.amenities
    SET accessibility_features = v_x.feats, weekly_peak_limit = v_x.peak,
      programme_guest_limit = v_x.guests,
      deposit_required_before_confirmation = v_x.dep_first OR deposit_required_before_confirmation,
      updated_at = v_at, updated_by = v_admin
    WHERE society_id = v_soc AND id = v_row.id;
    PERFORM private.demo_v2_audit(v_soc, v_admin, 'admin', 'amenity.capacity.update',
      'amenity', v_row.id::text, v_at, jsonb_build_object(
        'parent_amenity_id', v_row.parent_amenity_id, 'booking_mode', v_row.booking_mode,
        'setup_minutes', v_row.setup_minutes, 'cleanup_minutes', v_row.cleanup_minutes,
        'lead_minutes', v_row.lead_minutes, 'accessibility_features', to_jsonb(v_x.feats)));
    IF v_x.guests > 0 THEN
      PERFORM private.demo_v2_audit(v_soc, v_admin, 'admin',
        'amenity.programme_guest_limit.set', 'amenity', v_row.id::text,
        v_at + interval '5 minutes', jsonb_build_object('limit', v_x.guests));
    END IF;
    IF v_x.dep_first AND (v_b->>'expense')::boolean THEN
      PERFORM private.demo_v2_audit(v_soc, v_admin, 'admin',
        'amenity.deposit_settings.update', 'amenity', v_row.id::text,
        v_at + interval '10 minutes',
        jsonb_build_object('deposit_paise', v_row.deposit_paise,
          'deposit_required_before_confirmation', true),
        jsonb_build_object('deposit_paise', v_row.deposit_paise,
          'deposit_required_before_confirmation', false));
    END IF;
  END LOOP;
  IF NOT (v_b->>'expense')::boolean THEN
    UPDATE public.amenities SET deposit_required_before_confirmation = false
    WHERE society_id = v_soc AND id = (v_am->>'hall')::uuid;
  END IF;

  WITH spec(k, days, win) AS (VALUES
    ('hall', ARRAY[0,1,2,3,4,5,6], ARRAY['09:00-13:00','14:00-18:00','18:30-22:30']),
    ('pool', ARRAY[0,2,3,4,5,6], ARRAY['06:00-08:00','08:00-10:00','16:00-18:00','18:00-20:00']),
    ('gym', ARRAY[0,1,2,3,4,5,6], ARRAY['05:30-08:30','08:30-11:30','17:00-20:00','20:00-22:00']),
    ('badminton', ARRAY[0,1,2,3,4,5,6], ARRAY['06:00-07:00','07:00-08:00','18:00-19:00','19:00-20:00','20:00-21:00']),
    ('tennis', ARRAY[0,1,2,3,4,5,6], ARRAY['06:00-07:00','07:00-08:00','17:00-18:00','18:00-19:00']),
    ('guest_room', ARRAY[0,1,2,3,4,5,6], ARRAY['12:00-22:00']),
    ('theatre', ARRAY[0,1,2,3,4,5,6], ARRAY['10:00-13:00','14:00-17:00','18:00-21:00']),
    ('yoga', ARRAY[0,1,2,3,4,5,6], ARRAY['06:00-07:00','07:00-08:00','18:00-19:00','19:00-20:00']),
    ('bbq', ARRAY[0,5,6], ARRAY['12:00-16:00','18:00-22:00'])
  )
  INSERT INTO public.amenity_slots (society_id, amenity_id, weekday, starts_local, ends_local, active)
  SELECT v_soc, (v_am->>spec.k)::uuid, d, split_part(w, '-', 1)::time, split_part(w, '-', 2)::time, true
  FROM spec, unnest(spec.days) AS d, unnest(spec.win) AS w;

  INSERT INTO public.audit_logs (
    society_id, actor_id, actor_role, action, entity_type, entity_id, "after",
    request_id, created_at
  )
  SELECT v_soc, v_admin, 'admin', 'amenity.save', 'amenity', a.id::text,
    jsonb_build_object('active', true, 'capacity', a.capacity, 'slots',
      (SELECT jsonb_agg(jsonb_build_object('weekday', s.weekday,
        'start', to_char(s.starts_local, 'HH24:MI'), 'end', to_char(s.ends_local, 'HH24:MI'))
        ORDER BY s.weekday, s.starts_local)
       FROM public.amenity_slots AS s WHERE s.society_id = v_soc AND s.amenity_id = a.id)),
    'demo-seed', v_at - interval '1 hour'
  FROM public.amenities AS a WHERE a.society_id = v_soc;

  FOR v_x IN
    SELECT * FROM (VALUES
      ('projector', 'Projector and screen', 'hall', 2, 50000, 100000, 0, true),
      ('chairs', 'Folding chairs', 'hall', 150, 1000, 0, 2, true),
      ('grill', 'BBQ grill', 'bbq', 2, 30000, 50000, 1, true),
      ('sound', 'Sound system', 'hall', 1, 80000, 200000, 1, true),
      ('pa', 'Portable PA speaker', NULL, 3, 40000, 150000, 2, true),
      ('spare_grill', 'Spare charcoal grill', 'bbq', 2, 30000, 50000, 0, true),
      ('racquets', 'Badminton racquet set', 'badminton', 4, 0, 0, 0, true),
      ('ball_machine', 'Tennis ball machine', 'tennis', 1, 20000, 0, 0, false)
    ) AS t(k, name, amenity, qty, fee, dep, unavail, active)
  LOOP
    v_i := v_i + 1;
    INSERT INTO public.amenity_equipment (
      society_id, amenity_id, name, quantity, fee_paise, deposit_paise, active,
      version, client_request_id, created_at, created_by, updated_at,
      updated_by, unavailable_quantity
    ) VALUES (
      v_soc, (v_am->>v_x.amenity)::uuid, v_x.name, v_x.qty, v_x.fee, v_x.dep,
      v_x.active, CASE WHEN v_x.unavail > 0 OR NOT v_x.active THEN 2 ELSE 1 END,
      extensions.gen_random_uuid(), v_at + v_i * interval '1 day', v_admin,
      v_at + v_i * interval '1 day', v_admin, v_x.unavail
    ) RETURNING * INTO v_eqrow;
    v_eq := v_eq || jsonb_build_object(v_x.k, v_eqrow.id);
    PERFORM private.demo_v2_audit(v_soc, v_admin, 'admin', 'core.amenity_equipment_save',
      'amenity_equipment', v_eqrow.id::text, v_at + v_i * interval '1 day', to_jsonb(v_eqrow));
  END LOOP;

  v_c := v_reset - 4 + CASE WHEN extract(dow FROM v_reset - 4) = 1 THEN 1 ELSE 0 END;
  INSERT INTO public.amenity_closures (
    society_id, amenity_id, starts_at, ends_at, closure_kind, reason, status,
    resolved_at, resolved_by, version, client_request_id, created_at,
    created_by, updated_at, updated_by
  ) VALUES
    (v_soc, (v_am->>'pool')::uuid, private.demo_v2_at(v_c, 0, '06:00'),
      private.demo_v2_at(v_c, -1, '14:00'), 'emergency',
      'Chlorine dosing pump failed; water being treated before reopening.',
      'resolved', private.demo_v2_at(v_c, -1, '13:30'), v_admin, 2,
      extensions.gen_random_uuid(), private.demo_v2_at(v_c, 0, '05:40'), v_admin,
      private.demo_v2_at(v_c, -1, '13:30'), v_admin),
    (v_soc, (v_am->>'pool')::uuid,
      private.demo_v2_at(private.demo_v2_amenity_dow(v_reset + 13, 1), 0, '06:00'),
      private.demo_v2_at(private.demo_v2_amenity_dow(v_reset + 13, 1), -1, '14:00'),
      'planned', 'Quarterly deep cleaning and filter backwash.', 'active', NULL, NULL, 1,
      extensions.gen_random_uuid(), private.demo_v2_at(v_reset, 3, '10:00'), v_admin,
      private.demo_v2_at(v_reset, 3, '10:00'), v_admin),
    (v_soc, (v_am->>'gym')::uuid, private.demo_v2_at(v_reset, 1, '05:00'),
      private.demo_v2_at(v_reset, -2, '22:00'), 'emergency',
      'Treadmill power circuit tripping; electrician checking the wiring.', 'active',
      NULL, NULL, 1, extensions.gen_random_uuid(), private.demo_v2_at(v_reset, 1, '05:10'),
      v_admin, private.demo_v2_at(v_reset, 1, '05:10'), v_admin),
    (v_soc, (v_am->>'tennis')::uuid, private.demo_v2_at(v_reset, -12, '06:00'),
      private.demo_v2_at(v_reset, -12, '19:00'), 'planned',
      'Court resurfacing; contractor has postponed the work.', 'cancelled',
      private.demo_v2_at(v_reset, 2, '17:00'), v_admin, 2,
      extensions.gen_random_uuid(), private.demo_v2_at(v_reset, 9, '11:00'), v_admin,
      private.demo_v2_at(v_reset, 2, '17:00'), v_admin),
    (v_soc, (v_am->>'hall')::uuid, private.demo_v2_at(v_reset, 40, '09:00'),
      private.demo_v2_at(v_reset, 40, '18:00'), 'planned',
      'Annual electrical safety audit of the clubhouse.', 'resolved',
      private.demo_v2_at(v_reset, 40, '17:15'), v_admin, 2,
      extensions.gen_random_uuid(), private.demo_v2_at(v_reset, 52, '10:00'), v_admin,
      private.demo_v2_at(v_reset, 40, '17:15'), v_admin);
  RETURN v_eq;
END;
$$;

ALTER FUNCTION private.demo_v2_amenity_item(jsonb)
  RENAME TO demo_v2_amenity_item_unfiltered;

CREATE FUNCTION private.demo_v2_amenity_item(p jsonb)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_society_id uuid := ((p->'b')->>'soc')::uuid;
  v_equipment public.amenity_equipment;
  v_hire_enabled boolean;
BEGIN
  SELECT COALESCE((config.settings ->> 'equipment_hire_enabled')::boolean, false)
  INTO v_hire_enabled
  FROM public.module_configs AS config
  WHERE config.society_id = v_society_id AND config.module_key = 'amenity';
  SELECT * INTO v_equipment
  FROM public.amenity_equipment AS equipment
  WHERE equipment.society_id = v_society_id
    AND equipment.id = (p->>'eq')::uuid;
  IF NOT COALESCE(v_hire_enabled, false)
    AND (
      COALESCE(v_equipment.fee_paise, 0) > 0
      OR COALESCE(v_equipment.deposit_paise, 0) > 0
    )
  THEN
    RETURN NULL;
  END IF;
  RETURN private.demo_v2_amenity_item_unfiltered(p);
END;
$$;

ALTER FUNCTION private.demo_v2_amenity_hires(jsonb)
  RENAME TO demo_v2_amenity_hires_when_enabled;

CREATE FUNCTION private.demo_v2_amenity_hires(p jsonb)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_society_id uuid := ((p->'b')->>'soc')::uuid;
  v_hire_enabled boolean;
BEGIN
  SELECT COALESCE((config.settings ->> 'equipment_hire_enabled')::boolean, false)
  INTO v_hire_enabled
  FROM public.module_configs AS config
  WHERE config.society_id = v_society_id AND config.module_key = 'amenity';
  IF NOT COALESCE(v_hire_enabled, false) THEN
    RETURN;
  END IF;
  PERFORM private.demo_v2_amenity_hires_when_enabled(p);
END;
$$;

REVOKE ALL ON FUNCTION private.demo_v2_amenity_item_unfiltered(jsonb)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.demo_v2_amenity_item(jsonb)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.demo_v2_amenity_hires_when_enabled(jsonb)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.demo_v2_amenity_hires(jsonb)
  FROM PUBLIC, anon, authenticated, service_role;

ALTER FUNCTION private.demo_v2_amenity_work(jsonb)
  RENAME TO demo_v2_amenity_work_with_item;

CREATE FUNCTION private.demo_v2_amenity_work(p jsonb)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF p->>'item' IS NULL AND p->>'hire' IS NULL THEN
    RETURN NULL;
  END IF;
  RETURN private.demo_v2_amenity_work_with_item(p);
END;
$$;

REVOKE ALL ON FUNCTION private.demo_v2_amenity_work_with_item(jsonb)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.demo_v2_amenity_work(jsonb)
  FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION private.demo_v2_act_as_service()
RETURNS void
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  PERFORM pg_catalog.set_config(
    'request.jwt.claims',
    '{"role":"service_role"}',
    true
  );
  PERFORM pg_catalog.set_config('request.jwt.claim.role', 'service_role', true);
  PERFORM pg_catalog.set_config('request.jwt.claim.sub', '', true);
END;
$$;

-- Expense settings remain at developer-managed product defaults in demo societies.
CREATE OR REPLACE FUNCTION private.demo_v2_finance_setup(p_ctx jsonb, p_d0 date)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
#variable_conflict use_variable
DECLARE
  s uuid := (p_ctx ->> 'societyId')::uuid;
  v_admin uuid := (p_ctx #>> '{admin,userId}')::uuid;
  v_deepa uuid := (p_ctx #>> '{committee,0,userId}')::uuid;
  v_harish uuid := (p_ctx #>> '{committee,1,userId}')::uuid;
  v_suresh uuid := (p_ctx #>> '{committee,2,userId}')::uuid;
  v_hs date := (pg_catalog.date_trunc('month', p_d0) - interval '26 months')::date;
  v_bank uuid := extensions.gen_random_uuid();
  v_cash uuid := extensions.gen_random_uuid();
  v_fd uuid := extensions.gen_random_uuid();
  v_at timestamptz := private.demo_v2_finance_ts(p_d0, v_hs - 4, time '17:30');
  v_old jsonb;
  v_new jsonb;
  v_cat record;
  v_map uuid;
  v_st jsonb;
BEGIN
  INSERT INTO public.expense_accounts (
    id, society_id, name, account_type, opening_balance_paise, opening_on,
    active, is_petty_cash, created_at, created_by, updated_at, updated_by
  )
  VALUES
    (v_bank, s, 'HDFC Bank current account', 'bank', 385000000, v_hs, true,
     false, v_at, v_admin, v_at, v_admin),
    (v_cash, s, 'Petty cash', 'cash', 500000, v_hs, true, true,
     v_at + interval '5 minutes', v_admin, v_at + interval '5 minutes', v_admin),
    (v_fd, s, 'Canara Bank fixed deposits', 'deposit', 250000000, v_hs, true,
     false, v_at + interval '9 minutes', v_admin, v_at + interval '9 minutes',
     v_admin);

  PERFORM private.demo_v2_audit(
    s, v_admin, 'admin', 'expense.account.save', 'expense_account', a.id::text,
    a.created_at,
    pg_catalog.jsonb_build_object(
      'name', a.name, 'account_type', a.account_type,
      'opening_balance_paise', a.opening_balance_paise,
      'opening_on', a.opening_on, 'active', a.active
    )
  )
  FROM public.expense_accounts AS a
  WHERE a.society_id = s;

  SELECT settings INTO v_old FROM public.module_configs
  WHERE society_id = s AND module_key = 'vendor';
  v_new := COALESCE(v_old, '{}'::jsonb) || '{"quote_threshold_paise":5000000,"quotes_above_threshold":3,"approvals_required":2}'::jsonb;
  UPDATE public.module_configs SET settings = v_new, updated_by = v_admin
  WHERE society_id = s AND module_key = 'vendor';
  PERFORM private.demo_v2_audit(
    s, v_admin, 'admin', 'vendor.settings.update', 'module', NULL,
    v_at + interval '18 minutes', v_new, v_old
  );

  -- Category details: owner, cost nature and grouping for the big heads.
  FOR v_cat IN
    SELECT c.id, c.name, d.grp, d.nature, d.owner, d.descr
    FROM public.expense_categories AS c
    JOIN (VALUES
      ('Security', 'Contracted services', 'fixed', v_suresh, 'ShieldGuard guards, three shifts at both gates and the basement.'),
      ('Housekeeping', 'Contracted services', 'fixed', v_deepa, 'Common-area cleaning crew, garden upkeep and consumables.'),
      ('AMC', 'Contracted services', 'periodic', v_harish, 'Lift, STP, pool, fire and pest annual maintenance contracts.'),
      ('Utilities', 'Utilities', 'variable', v_suresh, 'BESCOM common-area power, BWSSB water, tankers and DG diesel.'),
      ('Repairs', 'Repairs and upkeep', 'variable', v_harish, NULL),
      ('Staff', 'People', 'fixed', v_deepa, 'Estate manager, electrician and plumber salaries.')
    ) AS d(name, grp, nature, owner, descr) ON d.name = c.name
    WHERE c.society_id = s
  LOOP
    INSERT INTO public.expense_category_detail_revisions (
      society_id, category_id, revision_number, created_at, created_by,
      client_request_id
    )
    SELECT s, v_cat.id, c.detail_version, v_at + interval '25 minutes', v_admin,
      extensions.gen_random_uuid()
    FROM public.expense_categories AS c WHERE c.id = v_cat.id;
    UPDATE public.expense_categories SET
      detail_group = v_cat.grp, cost_nature = v_cat.nature,
      owner_user_id = v_cat.owner, detail_description = v_cat.descr,
      detail_version = detail_version + 1, updated_by = v_admin
    WHERE id = v_cat.id;
    PERFORM private.demo_v2_audit(
      s, v_admin, 'admin', 'expense.category.details.update',
      'expense_category', v_cat.id::text, v_at + interval '25 minutes',
      pg_catalog.jsonb_build_object(
        'detail_group', v_cat.grp, 'cost_nature', v_cat.nature,
        'owner_user_id', v_cat.owner, 'detail_description', v_cat.descr
      ),
      pg_catalog.jsonb_build_object(
        'detail_group', NULL, 'cost_nature', NULL, 'owner_user_id', NULL,
        'detail_description', NULL
      )
    );
  END LOOP;

  v_st := pg_catalog.jsonb_build_object(
    's', s, 'admin', v_admin, 'deepa', v_deepa, 'harish', v_harish,
    'suresh', v_suresh, 'hs', v_hs, 'bank', v_bank, 'cash', v_cash, 'fd', v_fd
  );
  SELECT v_st || pg_catalog.jsonb_object_agg('cat_' || c.name, c.id)
  INTO v_st
  FROM public.expense_categories AS c WHERE c.society_id = s;

  IF NOT private.demo_v2_finance_resettable('expense_payee_vendor_mappings') THEN
    RETURN v_st;
  END IF;
  -- Payee mappings so vendor spend rolls up; one wrong mapping removed.
  INSERT INTO public.expense_payee_vendor_mappings (
    society_id, payee_key, vendor_id, created_at, created_by
  )
  SELECT s, private.expense_payee_key(v ->> 'name'), (v ->> 'id')::uuid,
    v_at + interval '40 minutes', v_admin
  FROM pg_catalog.jsonb_array_elements(p_ctx -> 'vendors') AS v
  WHERE NOT (v ->> 'blacklisted')::boolean;

  INSERT INTO public.expense_payee_vendor_mappings (
    society_id, payee_key, vendor_id, created_at, created_by, removed_at,
    removed_by, removal_reason
  )
  VALUES (
    s, 'kaveri water supply', private.demo_v2_finance_vendor(p_ctx, 'water'),
    v_at + interval '41 minutes', v_admin, v_at + interval '3 days', v_admin,
    'Mapped to the STP vendor by mistake; tankers come from Kaveri.'
  )
  RETURNING id INTO v_map;

  PERFORM private.demo_v2_audit(
    s, v_admin, 'admin', 'expense.payee_mapping.create',
    'expense_payee_mapping', m.id::text, m.created_at,
    pg_catalog.jsonb_build_object('payee_key', m.payee_key, 'vendor_id', m.vendor_id)
  )
  FROM public.expense_payee_vendor_mappings AS m WHERE m.society_id = s;
  PERFORM private.demo_v2_audit(
    s, v_admin, 'admin', 'expense.payee_mapping.remove',
    'expense_payee_mapping', v_map::text, v_at + interval '3 days',
    pg_catalog.jsonb_build_object('removed', true),
    NULL, 'Mapped to the STP vendor by mistake; tankers come from Kaveri.'
  );

  RETURN v_st;
END;
$$;
