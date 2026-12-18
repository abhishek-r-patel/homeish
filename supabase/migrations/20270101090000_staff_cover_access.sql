-- P71A access, teams, work areas and scoped staff delegation.
CREATE TABLE public.core_work_areas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  society_id uuid NOT NULL REFERENCES public.societies (id) ON DELETE RESTRICT,
  label text NOT NULL,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  CONSTRAINT core_work_areas_label_check
    CHECK (char_length(label) BETWEEN 1 AND 80 AND label = btrim(label)),
  CONSTRAINT core_work_areas_society_id_id_key UNIQUE (society_id, id),
  CONSTRAINT core_work_areas_society_label_key UNIQUE (society_id, label)
);

CREATE TABLE public.staff_teams (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  society_id uuid NOT NULL REFERENCES public.societies (id) ON DELETE RESTRICT,
  name text NOT NULL,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  CONSTRAINT staff_teams_name_check
    CHECK (char_length(name) BETWEEN 1 AND 80 AND name = btrim(name)),
  CONSTRAINT staff_teams_society_id_id_key UNIQUE (society_id, id),
  CONSTRAINT staff_teams_society_name_key UNIQUE (society_id, name)
);

CREATE TABLE public.staff_delegations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  society_id uuid NOT NULL REFERENCES public.societies (id) ON DELETE RESTRICT,
  membership_id uuid NOT NULL,
  scope text NOT NULL DEFAULT 'selected',
  title text NOT NULL DEFAULT 'Facility Manager',
  team_ids uuid[] NOT NULL DEFAULT ARRAY[]::uuid[],
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid REFERENCES public.profiles (id) ON DELETE RESTRICT,
  CONSTRAINT staff_delegations_scope_check CHECK (scope IN ('all', 'selected')),
  CONSTRAINT staff_delegations_title_check
    CHECK (char_length(title) BETWEEN 1 AND 80 AND title = btrim(title)),
  CONSTRAINT staff_delegations_team_scope_check
    CHECK (
      (scope = 'all' AND team_ids = ARRAY[]::uuid[])
      OR (scope = 'selected' AND cardinality(team_ids) BETWEEN 1 AND 50)
    ),
  CONSTRAINT staff_delegations_society_id_id_key UNIQUE (society_id, id),
  CONSTRAINT staff_delegations_society_membership_fkey
    FOREIGN KEY (society_id, membership_id)
    REFERENCES public.memberships (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT staff_delegations_society_membership_key UNIQUE (society_id, membership_id)
);

CREATE TABLE public.staff_account_links (
  society_id uuid NOT NULL REFERENCES public.societies (id) ON DELETE RESTRICT,
  staff_id uuid NOT NULL,
  user_id uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  active boolean NOT NULL DEFAULT true,
  linked_at timestamptz NOT NULL DEFAULT now(),
  linked_by uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  CONSTRAINT staff_account_links_staff_fkey
    FOREIGN KEY (society_id, staff_id)
    REFERENCES public.staff_members (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT staff_account_links_membership_fkey
    FOREIGN KEY (society_id, user_id)
    REFERENCES public.memberships (society_id, user_id) ON DELETE RESTRICT,
  PRIMARY KEY (society_id, staff_id)
);

CREATE INDEX core_work_areas_society_active_idx
  ON public.core_work_areas (society_id, active, lower(label));
CREATE INDEX staff_teams_society_active_idx
  ON public.staff_teams (society_id, active, lower(name));
CREATE INDEX staff_delegations_society_active_idx
  ON public.staff_delegations (society_id, active, membership_id);
CREATE INDEX staff_account_links_society_user_idx
  ON public.staff_account_links (society_id, user_id) WHERE active;

ALTER TABLE public.core_work_areas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.staff_teams ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.staff_delegations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.staff_account_links ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.core_work_areas, public.staff_teams,
  public.staff_delegations, public.staff_account_links
  FROM PUBLIC, anon, authenticated, service_role;
CREATE POLICY core_work_areas_no_direct_access
  ON public.core_work_areas FOR ALL TO authenticated
  USING (false) WITH CHECK (false);
CREATE POLICY staff_teams_no_direct_access
  ON public.staff_teams FOR ALL TO authenticated
  USING (false) WITH CHECK (false);
CREATE POLICY staff_delegations_no_direct_access
  ON public.staff_delegations FOR ALL TO authenticated
  USING (false) WITH CHECK (false);
CREATE POLICY staff_account_links_no_direct_access
  ON public.staff_account_links FOR ALL TO authenticated
  USING (false) WITH CHECK (false);

CREATE OR REPLACE FUNCTION private.staff_delegation_scope(
  p_society_id uuid,
  p_team_id uuid
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT private.has_role(p_society_id, ARRAY['admin']::text[])
    OR EXISTS (
      SELECT 1
      FROM public.staff_delegations AS delegation
      JOIN public.memberships AS membership
        ON membership.society_id = delegation.society_id
       AND membership.id = delegation.membership_id
      WHERE delegation.society_id = p_society_id
        AND delegation.active
        AND membership.user_id = auth.uid()
        AND membership.status = 'active'
        AND membership.roles @> ARRAY['hk_supervisor']::text[]
        AND (
          delegation.scope = 'all'
          OR p_team_id IS NULL
          OR p_team_id = ANY (delegation.team_ids)
        )
    )
$$;
REVOKE ALL ON FUNCTION private.staff_delegation_scope(uuid, uuid)
  FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION private.staff_cover_authorize(
  p_society_id uuid,
  p_team_id uuid DEFAULT NULL,
  p_write boolean DEFAULT false
)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF auth.uid() IS NULL
    OR NOT private.module_enabled(p_society_id, 'staff')
    OR (p_write AND NOT private.society_writable(p_society_id))
    OR NOT (
      private.staff_delegation_scope(p_society_id, p_team_id)
      OR (
        NOT p_write
        AND private.has_role(
          p_society_id,
          ARRAY['committee', 'hk_supervisor']::text[]
        )
      )
    )
  THEN
    RAISE EXCEPTION 'Scoped staff access is required.' USING ERRCODE = '42501';
  END IF;
  RETURN true;
END;
$$;
REVOKE ALL ON FUNCTION private.staff_cover_authorize(uuid, uuid, boolean)
  FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.staff_cover_workspace(
  p_society_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  can_manage boolean;
  config jsonb;
BEGIN
  PERFORM private.staff_cover_authorize(p_society_id, NULL, false);
  SELECT settings INTO config
  FROM public.module_configs
  WHERE society_id = p_society_id AND module_key = 'staff';
  can_manage := private.has_role(p_society_id, ARRAY['admin']::text[]);
  RETURN jsonb_build_object(
    'can_manage', can_manage,
    'can_plan', private.staff_delegation_scope(p_society_id, NULL),
    'settings', jsonb_build_object(
      'delegation_enabled', COALESCE((config->>'delegation_enabled')::boolean, false),
      'manager_title', COALESCE(NULLIF(config->>'manager_title', ''), 'Facility Manager'),
      'publication_policy', COALESCE(config->>'publication_policy', 'manager'),
      'strict_overdue_clearance', COALESCE((config->>'strict_overdue_clearance')::boolean, false)
    ),
    'teams', COALESCE((
      SELECT jsonb_agg(jsonb_build_object('id', team.id, 'name', team.name, 'active', team.active)
        ORDER BY team.name)
      FROM public.staff_teams AS team
      WHERE team.society_id = p_society_id
        AND team.active
        AND (can_manage OR private.staff_delegation_scope(p_society_id, team.id))
    ), '[]'::jsonb),
    'areas', COALESCE((
      SELECT jsonb_agg(jsonb_build_object('id', area.id, 'label', area.label, 'active', area.active)
        ORDER BY area.label)
      FROM public.core_work_areas AS area
      WHERE area.society_id = p_society_id AND area.active
    ), '[]'::jsonb),
    'delegations', CASE WHEN can_manage THEN COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'id', delegation.id,
        'membership_id', delegation.membership_id,
        'name', profile.full_name,
        'scope', delegation.scope,
        'title', delegation.title,
        'team_ids', delegation.team_ids,
        'active', delegation.active
      ) ORDER BY profile.full_name)
      FROM public.staff_delegations AS delegation
      JOIN public.memberships AS membership
        ON membership.society_id = delegation.society_id
       AND membership.id = delegation.membership_id
      JOIN public.profiles AS profile ON profile.id = membership.user_id
      WHERE delegation.society_id = p_society_id
    ), '[]'::jsonb) ELSE '[]'::jsonb END,
    'supervisors', CASE WHEN can_manage THEN COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'membership_id', membership.id,
        'name', profile.full_name
      ) ORDER BY profile.full_name)
      FROM public.memberships AS membership
      JOIN public.profiles AS profile ON profile.id = membership.user_id
      WHERE membership.society_id = p_society_id
        AND membership.status = 'active'
        AND membership.roles @> ARRAY['hk_supervisor']::text[]
    ), '[]'::jsonb) ELSE '[]'::jsonb END,
    'accounts', CASE WHEN can_manage THEN COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'user_id', membership.user_id,
        'name', profile.full_name
      ) ORDER BY profile.full_name)
      FROM public.memberships AS membership
      JOIN public.profiles AS profile ON profile.id = membership.user_id
      WHERE membership.society_id = p_society_id
        AND membership.status = 'active'
    ), '[]'::jsonb) ELSE '[]'::jsonb END,
    'staff', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'id', staff.id,
        'staff_code', staff.staff_code,
        'name', staff.full_name,
        'employment_status', staff.employment_status,
        'team_id', pattern.team_id,
        'team_name', team.name
      ) ORDER BY staff.full_name)
      FROM public.staff_members AS staff
      LEFT JOIN LATERAL (
        SELECT current_pattern.team_id
        FROM public.staff_shift_patterns AS current_pattern
        WHERE current_pattern.society_id = staff.society_id
          AND current_pattern.staff_id = staff.id
          AND current_pattern.active
        ORDER BY current_pattern.effective_from DESC
        LIMIT 1
      ) AS pattern ON true
      LEFT JOIN public.staff_teams AS team
        ON team.society_id = staff.society_id AND team.id = pattern.team_id
      WHERE staff.society_id = p_society_id
        AND staff.staff_type = 'society'
        AND staff.status = 'active'
        AND (
          can_manage
          OR pattern.team_id IS NOT NULL
            AND private.staff_delegation_scope(p_society_id, pattern.team_id)
        )
    ), '[]'::jsonb),
    'cover_proposals', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'id', cover.id,
        'shift_id', cover.original_shift_id,
        'replacement_staff_id', cover.replacement_staff_id,
        'replacement_name', replacement.full_name,
        'starts_at', cover.starts_at,
        'ends_at', cover.ends_at,
        'reason', cover.reason
      ) ORDER BY cover.created_at)
      FROM public.staff_cover_links AS cover
      JOIN public.staff_shifts AS shift
        ON shift.society_id = cover.society_id
       AND shift.id = cover.original_shift_id
      JOIN public.staff_members AS replacement
        ON replacement.society_id = cover.society_id
       AND replacement.id = cover.replacement_staff_id
      WHERE cover.society_id = p_society_id
        AND cover.state = 'proposed'
        AND (
          can_manage
          OR private.staff_delegation_scope(p_society_id, shift.team_id)
        )
    ), '[]'::jsonb),
    'gate_queries', CASE WHEN can_manage THEN COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'id', gate_query.id,
        'staff_name', staff.full_name,
        'unit_label', COALESCE(block.name || ' · ', '') || unit.number,
        'reason', gate_query.reason,
        'reported_at', gate_query.reported_at
      ) ORDER BY gate_query.reported_at)
      FROM public.staff_gate_queries AS gate_query
      JOIN public.staff_attendance AS attendance
        ON attendance.society_id = gate_query.society_id
       AND attendance.id = gate_query.attendance_id
      JOIN public.staff_members AS staff
        ON staff.society_id = attendance.society_id
       AND staff.id = attendance.staff_id
      JOIN public.units AS unit
        ON unit.society_id = attendance.society_id
       AND unit.id = attendance.unit_id
      LEFT JOIN public.blocks AS block
        ON block.society_id = unit.society_id AND block.id = unit.block_id
      WHERE gate_query.society_id = p_society_id
        AND gate_query.status = 'open'
    ), '[]'::jsonb) ELSE '[]'::jsonb END
  );
END;
$$;
REVOKE ALL ON FUNCTION public.staff_cover_workspace(uuid)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.staff_cover_workspace(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.staff_cover_settings_save(
  p_society_id uuid,
  p_delegation_enabled boolean,
  p_manager_title text,
  p_publication_policy text,
  p_strict_overdue_clearance boolean,
  p_request_id text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  current_settings jsonb;
  clean_title text := btrim(COALESCE(p_manager_title, ''));
BEGIN
  IF auth.uid() IS NULL
    OR NOT private.has_role(p_society_id, ARRAY['admin']::text[])
    OR NOT private.module_enabled(p_society_id, 'staff')
    OR NOT private.society_writable(p_society_id)
  THEN RAISE EXCEPTION 'Staff administrator access is required.' USING ERRCODE = '42501'; END IF;
  IF char_length(clean_title) NOT BETWEEN 1 AND 80
    OR p_publication_policy NOT IN ('manager', 'team', 'admin')
    OR p_delegation_enabled IS NULL OR p_strict_overdue_clearance IS NULL
    OR char_length(COALESCE(p_request_id, '')) NOT BETWEEN 1 AND 128
  THEN RAISE EXCEPTION 'The staff cover settings are invalid.' USING ERRCODE = '22023'; END IF;
  SELECT settings INTO current_settings
  FROM public.module_configs
  WHERE society_id = p_society_id AND module_key = 'staff'
  FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Staff settings were not found.' USING ERRCODE = 'P0002'; END IF;
  UPDATE public.module_configs
  SET settings = COALESCE(current_settings, '{}'::jsonb)
    || jsonb_build_object(
      'delegation_enabled', p_delegation_enabled,
      'manager_title', clean_title,
      'publication_policy', p_publication_policy,
      'strict_overdue_clearance', p_strict_overdue_clearance
    ),
    updated_by = auth.uid()
  WHERE society_id = p_society_id AND module_key = 'staff';
  INSERT INTO public.audit_logs (
    society_id, actor_id, actor_role, action, entity_type, entity_id,
    "before", "after", request_id
  )
  VALUES (
    p_society_id, auth.uid(), 'admin', 'staff.cover_settings.update',
    'module_config', p_society_id::text,
    jsonb_build_object(
      'delegation_enabled', COALESCE((current_settings->>'delegation_enabled')::boolean, false),
      'manager_title', COALESCE(current_settings->>'manager_title', 'Facility Manager'),
      'publication_policy', COALESCE(current_settings->>'publication_policy', 'manager'),
      'strict_overdue_clearance', COALESCE((current_settings->>'strict_overdue_clearance')::boolean, false)
    ),
    jsonb_build_object(
      'delegation_enabled', p_delegation_enabled,
      'manager_title', clean_title,
      'publication_policy', p_publication_policy,
      'strict_overdue_clearance', p_strict_overdue_clearance
    ),
    p_request_id
  );
END;
$$;
REVOKE ALL ON FUNCTION public.staff_cover_settings_save(
  uuid, boolean, text, text, boolean, text
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.staff_cover_settings_save(
  uuid, boolean, text, text, boolean, text
) TO authenticated;

CREATE OR REPLACE FUNCTION public.staff_team_save(
  p_society_id uuid,
  p_team_id uuid,
  p_name text,
  p_active boolean,
  p_request_id text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE result_id uuid;
BEGIN
  IF auth.uid() IS NULL
    OR NOT private.has_role(p_society_id, ARRAY['admin']::text[])
    OR NOT private.module_enabled(p_society_id, 'staff')
    OR NOT private.society_writable(p_society_id)
  THEN RAISE EXCEPTION 'Staff administrator access is required.' USING ERRCODE = '42501'; END IF;
  IF char_length(btrim(COALESCE(p_name, ''))) NOT BETWEEN 1 AND 80
    OR char_length(COALESCE(p_request_id, '')) NOT BETWEEN 1 AND 128
  THEN RAISE EXCEPTION 'The team is invalid.' USING ERRCODE = '22023'; END IF;
  INSERT INTO public.staff_teams (society_id, id, name, active, created_by)
  VALUES (p_society_id, COALESCE(p_team_id, gen_random_uuid()), btrim(p_name), p_active, auth.uid())
  ON CONFLICT (id) DO UPDATE
    SET name = EXCLUDED.name, active = EXCLUDED.active
  WHERE public.staff_teams.society_id = p_society_id
  RETURNING id INTO result_id;
  IF result_id IS NULL THEN RAISE EXCEPTION 'Team not found.' USING ERRCODE = 'P0002'; END IF;
  INSERT INTO public.audit_logs (
    society_id, actor_id, actor_role, action, entity_type, entity_id, "after", request_id
  ) VALUES (
    p_society_id, auth.uid(), 'admin', 'staff.team.save', 'staff_team',
    result_id::text, jsonb_build_object('name', btrim(p_name), 'active', p_active), p_request_id
  );
  RETURN result_id;
END;
$$;
REVOKE ALL ON FUNCTION public.staff_team_save(uuid, uuid, text, boolean, text)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.staff_team_save(uuid, uuid, text, boolean, text)
  TO authenticated;

CREATE OR REPLACE FUNCTION public.staff_delegation_save(
  p_society_id uuid,
  p_membership_id uuid,
  p_scope text,
  p_title text,
  p_team_ids uuid[],
  p_active boolean,
  p_request_id text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE result_id uuid; membership_row public.memberships; clean_title text;
BEGIN
  IF auth.uid() IS NULL
    OR NOT private.has_role(p_society_id, ARRAY['admin']::text[])
    OR NOT private.module_enabled(p_society_id, 'staff')
    OR NOT private.society_writable(p_society_id)
  THEN RAISE EXCEPTION 'Staff administrator access is required.' USING ERRCODE = '42501'; END IF;
  SELECT * INTO membership_row
  FROM public.memberships
  WHERE society_id = p_society_id AND id = p_membership_id
    AND status = 'active' AND roles @> ARRAY['hk_supervisor']::text[];
  IF NOT FOUND THEN RAISE EXCEPTION 'Choose an active supervisor.' USING ERRCODE = 'P0002'; END IF;
  clean_title := btrim(COALESCE(p_title, 'Facility Manager'));
  IF p_scope NOT IN ('all', 'selected')
    OR char_length(clean_title) NOT BETWEEN 1 AND 80
    OR (
      SELECT count(*) FROM unnest(COALESCE(p_team_ids, ARRAY[]::uuid[])) AS team_id
      JOIN public.staff_teams AS team
        ON team.society_id = p_society_id AND team.id = team_id AND team.active
    ) <> cardinality(COALESCE(p_team_ids, ARRAY[]::uuid[]))
    OR (p_scope = 'all' AND cardinality(COALESCE(p_team_ids, ARRAY[]::uuid[])) <> 0)
    OR (p_scope = 'selected' AND cardinality(COALESCE(p_team_ids, ARRAY[]::uuid[])) = 0)
  THEN RAISE EXCEPTION 'Choose valid teams for this supervisor.' USING ERRCODE = '22023'; END IF;
  INSERT INTO public.staff_delegations (
    society_id, membership_id, scope, title, team_ids, active, created_by, updated_by
  )
  VALUES (
    p_society_id, p_membership_id, p_scope, clean_title,
    COALESCE(p_team_ids, ARRAY[]::uuid[]), p_active, auth.uid(), auth.uid()
  )
  ON CONFLICT (society_id, membership_id) DO UPDATE
    SET scope = EXCLUDED.scope, title = EXCLUDED.title, team_ids = EXCLUDED.team_ids,
        active = EXCLUDED.active, updated_at = now(), updated_by = auth.uid()
  RETURNING id INTO result_id;
  INSERT INTO public.audit_logs (
    society_id, actor_id, actor_role, action, entity_type, entity_id, "after", request_id
  ) VALUES (
    p_society_id, auth.uid(), 'admin', 'staff.delegation.save', 'staff_delegation',
    result_id::text, jsonb_build_object(
      'membership_id', p_membership_id, 'scope', p_scope, 'team_ids',
      COALESCE(p_team_ids, ARRAY[]::uuid[]), 'active', p_active
    ), p_request_id
  );
  RETURN result_id;
END;
$$;
REVOKE ALL ON FUNCTION public.staff_delegation_save(
  uuid, uuid, text, text, uuid[], boolean, text
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.staff_delegation_save(
  uuid, uuid, text, text, uuid[], boolean, text
) TO authenticated;

CREATE OR REPLACE FUNCTION public.staff_area_save(
  p_society_id uuid,
  p_area_id uuid,
  p_label text,
  p_active boolean,
  p_request_id text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE result_id uuid;
BEGIN
  IF NOT private.has_role(p_society_id, ARRAY['admin']::text[])
    OR NOT private.module_enabled(p_society_id, 'staff')
    OR NOT private.society_writable(p_society_id)
  THEN RAISE EXCEPTION 'Staff administrator access is required.' USING ERRCODE = '42501'; END IF;
  IF char_length(btrim(COALESCE(p_label, ''))) NOT BETWEEN 1 AND 80
  THEN RAISE EXCEPTION 'The work area is invalid.' USING ERRCODE = '22023'; END IF;
  INSERT INTO public.core_work_areas (
    society_id, id, label, active, created_by
  ) VALUES (
    p_society_id, COALESCE(p_area_id, gen_random_uuid()), btrim(p_label), p_active, auth.uid()
  )
  ON CONFLICT (id) DO UPDATE
    SET label = EXCLUDED.label, active = EXCLUDED.active
  WHERE public.core_work_areas.society_id = p_society_id
  RETURNING id INTO result_id;
  RETURN result_id;
END;
$$;
REVOKE ALL ON FUNCTION public.staff_area_save(uuid, uuid, text, boolean, text)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.staff_area_save(uuid, uuid, text, boolean, text)
  TO authenticated;

CREATE OR REPLACE FUNCTION public.staff_account_link(
  p_society_id uuid,
  p_staff_id uuid,
  p_user_id uuid,
  p_active boolean,
  p_request_id text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF auth.uid() IS NULL
    OR NOT private.has_role(p_society_id, ARRAY['admin']::text[])
    OR NOT private.module_enabled(p_society_id, 'staff')
    OR NOT private.society_writable(p_society_id)
  THEN RAISE EXCEPTION 'Staff administrator access is required.' USING ERRCODE = '42501'; END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.staff_members
    WHERE society_id = p_society_id AND id = p_staff_id AND staff_type = 'society'
  ) OR NOT EXISTS (
    SELECT 1 FROM public.memberships
    WHERE society_id = p_society_id AND user_id = p_user_id AND status = 'active'
  ) THEN RAISE EXCEPTION 'The staff or account was not found.' USING ERRCODE = 'P0002'; END IF;
  INSERT INTO public.staff_account_links (
    society_id, staff_id, user_id, active, linked_by
  ) VALUES (p_society_id, p_staff_id, p_user_id, p_active, auth.uid())
  ON CONFLICT (society_id, staff_id) DO UPDATE
    SET user_id = EXCLUDED.user_id, active = EXCLUDED.active,
        linked_at = now(), linked_by = auth.uid();
  INSERT INTO public.audit_logs (
    society_id, actor_id, actor_role, action, entity_type, entity_id, "after", request_id
  ) VALUES (
    p_society_id, auth.uid(), 'admin', 'staff.account_link.save', 'staff_member',
    p_staff_id::text, jsonb_build_object('user_id', p_user_id, 'active', p_active),
    p_request_id
  );
END;
$$;
REVOKE ALL ON FUNCTION public.staff_account_link(uuid, uuid, uuid, boolean, text)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.staff_account_link(uuid, uuid, uuid, boolean, text)
  TO authenticated;

INSERT INTO public.staff_teams (society_id, name, active, created_by)
SELECT society.id, 'General', true, society.created_by
FROM public.societies AS society
WHERE EXISTS (
  SELECT 1 FROM public.module_configs AS config
  WHERE config.society_id = society.id AND config.module_key = 'staff'
)
ON CONFLICT (society_id, name) DO NOTHING;

INSERT INTO public.module_setting_access (
  society_id, module_key, setting_key, admin_can_edit
)
SELECT society.id, 'staff', setting.key, true
FROM public.societies AS society
CROSS JOIN (
  VALUES
    ('delegation_enabled'),
    ('manager_title'),
    ('publication_policy'),
    ('strict_overdue_clearance')
) AS setting(key)
ON CONFLICT (society_id, module_key, setting_key) DO UPDATE
  SET admin_can_edit = true;

CREATE OR REPLACE FUNCTION private.staff_module_ensure_general_team()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NEW.module_key = 'staff' AND NEW.enabled THEN
    INSERT INTO public.staff_teams (society_id, name, active, created_by)
    SELECT NEW.society_id, 'General', true, society.created_by
    FROM public.societies AS society
    WHERE society.id = NEW.society_id
    ON CONFLICT (society_id, name) DO NOTHING;
    INSERT INTO public.module_setting_access (
      society_id, module_key, setting_key, admin_can_edit
    )
    VALUES
      (NEW.society_id, 'staff', 'delegation_enabled', true),
      (NEW.society_id, 'staff', 'manager_title', true),
      (NEW.society_id, 'staff', 'publication_policy', true),
      (NEW.society_id, 'staff', 'strict_overdue_clearance', true)
    ON CONFLICT (society_id, module_key, setting_key) DO UPDATE
      SET admin_can_edit = true;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION private.staff_module_ensure_general_team()
  FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER staff_module_ensure_general_team
  AFTER INSERT OR UPDATE OF enabled ON public.module_configs
  FOR EACH ROW EXECUTE FUNCTION private.staff_module_ensure_general_team();
