-- Project one masked flat row before Directory search, count and paging.

CREATE TABLE public.directory_vehicle_settings (
  society_id uuid PRIMARY KEY REFERENCES public.societies (id) ON DELETE RESTRICT,
  list_verified_vehicles boolean NOT NULL DEFAULT true,
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_by uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  request_id text NOT NULL CHECK (char_length(request_id) BETWEEN 1 AND 128)
);

ALTER TABLE public.directory_vehicle_settings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.directory_vehicle_settings
  FROM PUBLIC, anon, authenticated, service_role;
CREATE POLICY directory_vehicle_settings_private
  ON public.directory_vehicle_settings FOR ALL TO authenticated
  USING (false) WITH CHECK (false);

CREATE FUNCTION public.directory_vehicle_setting_get(
  p_society_id uuid
) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  setting public.directory_vehicle_settings;
BEGIN
  IF NOT private.has_role(
    p_society_id, ARRAY['admin', 'committee', 'resident']::text[]
  ) THEN
    RAISE EXCEPTION 'Vehicle directory access is not available.'
      USING ERRCODE = '42501';
  END IF;
  SELECT * INTO setting
  FROM public.directory_vehicle_settings
  WHERE society_id = p_society_id;
  RETURN jsonb_build_object(
    'listVerifiedVehicles', COALESCE(setting.list_verified_vehicles, true),
    'version', COALESCE(setting.version, 0)
  );
END;
$$;
REVOKE ALL ON FUNCTION public.directory_vehicle_setting_get(uuid)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.directory_vehicle_setting_get(uuid)
  TO authenticated;

CREATE FUNCTION public.directory_vehicle_setting_set(
  p_society_id uuid,
  p_enabled boolean,
  p_expected_version integer,
  p_request_id text
) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  result_version integer;
BEGIN
  PERFORM private.require_active_society_admin(p_society_id);
  INSERT INTO public.directory_vehicle_settings (
    society_id, list_verified_vehicles, updated_by, request_id, version
  ) VALUES (p_society_id, p_enabled, auth.uid(), p_request_id, 1)
  ON CONFLICT (society_id) DO UPDATE SET
    list_verified_vehicles = EXCLUDED.list_verified_vehicles,
    updated_at = clock_timestamp(),
    updated_by = auth.uid(),
    version = directory_vehicle_settings.version + 1,
    request_id = EXCLUDED.request_id
  WHERE directory_vehicle_settings.version = p_expected_version
  RETURNING version INTO result_version;
  IF result_version IS NULL THEN
    RAISE EXCEPTION 'Vehicle listing changed. Refresh the current setting.'
      USING ERRCODE = '40001';
  END IF;
  RETURN result_version;
END;
$$;
REVOKE ALL ON FUNCTION public.directory_vehicle_setting_set(
  uuid, boolean, integer, text
) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.directory_vehicle_setting_set(
  uuid, boolean, integer, text
) TO authenticated;

CREATE FUNCTION public.directory_flat_list(
  p_society_id uuid,
  p_search text DEFAULT NULL,
  p_limit integer DEFAULT 25,
  p_offset integer DEFAULT 0
) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  normalized_search text := NULLIF(btrim(p_search), '');
  page_limit integer := COALESCE(p_limit, 25);
  page_offset integer := COALESCE(p_offset, 0);
BEGIN
  IF auth.uid() IS NULL
    OR NOT private.module_enabled(p_society_id, 'directory')
    OR NOT private.has_role(
      p_society_id, ARRAY['admin', 'committee', 'resident']::text[]
    )
    OR NOT private.has_role(
      p_society_id, ARRAY['admin', 'committee']::text[]
    ) AND NOT EXISTS (
      SELECT 1
      FROM public.memberships AS membership
      JOIN public.unit_occupants AS occupant
        ON occupant.society_id = membership.society_id
        AND occupant.membership_id = membership.id
      WHERE membership.society_id = p_society_id
        AND membership.user_id = auth.uid()
        AND membership.status = 'active'
        AND occupant.status = 'active'
    )
  THEN
    RAISE EXCEPTION 'Directory access is not available.'
      USING ERRCODE = '42501';
  END IF;
  IF page_limit NOT BETWEEN 1 AND 100
    OR page_offset < 0
    OR normalized_search IS NOT NULL AND char_length(normalized_search) > 120
  THEN
    RAISE EXCEPTION 'Invalid directory page request.' USING ERRCODE = '22023';
  END IF;
  RETURN (
    WITH occupants AS (
      SELECT
        occupant.unit_id,
        membership.id AS membership_id,
        profile.full_name,
        occupant.relationship,
        CASE
          WHEN membership.adult_declared_at IS NULL THEN false
          WHEN occupant.relationship = 'owner' THEN
            residence.state = 'resident' OR residence.state = 'off_site'
          ELSE true
        END AS eligible,
        residence.state AS residence_state,
        COALESCE(preference.name_visible, true) AS preference_visible,
        EXISTS (
          SELECT 1
          FROM public.directory_protections AS protection
          WHERE protection.society_id = occupant.society_id
            AND protection.unit_id = occupant.unit_id
            AND protection.membership_id = occupant.membership_id
            AND protection.scope_kind = 'identity'
            AND protection.status <> 'removed'
        ) AS identity_protected,
        EXISTS (
          SELECT 1
          FROM public.directory_protections AS protection
          WHERE protection.society_id = occupant.society_id
            AND protection.unit_id = occupant.unit_id
            AND protection.membership_id = occupant.membership_id
            AND protection.scope_kind = 'relationship'
            AND protection.status <> 'removed'
        ) AS relationship_protected
      FROM public.unit_occupants AS occupant
      JOIN public.memberships AS membership
        ON membership.society_id = occupant.society_id
        AND membership.id = occupant.membership_id
      LEFT JOIN public.profiles AS profile ON profile.id = membership.user_id
      LEFT JOIN public.directory_preferences AS preference
        ON preference.society_id = occupant.society_id
        AND preference.membership_id = occupant.membership_id
      LEFT JOIN LATERAL (
        SELECT decision.state
        FROM public.owner_residence_decisions AS decision
        WHERE decision.society_id = occupant.society_id
          AND decision.occupant_link_id = occupant.id
        ORDER BY decision.decided_at DESC, decision.id DESC
        LIMIT 1
      ) AS residence ON occupant.relationship = 'owner'
      WHERE occupant.society_id = p_society_id
        AND occupant.status = 'active'
        AND membership.status = 'active'
    ),
    display_people AS (
      SELECT
        occupant.unit_id,
        occupant.membership_id,
        CASE
          WHEN occupant.identity_protected OR NOT occupant.preference_visible
            THEN '***'
          ELSE occupant.full_name
        END AS full_name,
        CASE
          WHEN occupant.relationship = 'owner' AND occupant.residence_state = 'off_site'
            THEN 'Non-resident owner'
          WHEN occupant.relationship_protected OR occupant.identity_protected
            OR NOT occupant.preference_visible
            THEN '***'
          WHEN occupant.relationship = 'tenant' THEN 'Tenant'
          WHEN occupant.relationship = 'owner' THEN 'Owner'
          ELSE 'Family member'
        END AS relationship_label,
        occupant.identity_protected OR NOT occupant.preference_visible AS protected,
        occupant.residence_state = 'off_site' AS off_site
      FROM occupants AS occupant
      WHERE occupant.eligible
        AND (
          occupant.relationship <> 'owner'
          OR occupant.residence_state IN ('resident', 'off_site')
        )
    ),
    latest_occupancy AS (
      SELECT DISTINCT ON (confirmation.unit_id)
        confirmation.unit_id,
        confirmation.state,
        confirmation.expires_on
      FROM public.directory_occupancy_confirmations AS confirmation
      WHERE confirmation.society_id = p_society_id
      ORDER BY confirmation.unit_id, confirmation.created_at DESC, confirmation.id
    ),
    flat_rows AS (
      SELECT
        unit.id AS unit_id,
        unit.number AS unit_number,
        CASE
          WHEN occupancy.expires_on >= current_date
            AND occupancy.state = 'vacant'
            AND NOT EXISTS (
              SELECT 1 FROM occupants AS active
              WHERE active.unit_id = unit.id
            )
            THEN 'Vacant'
          WHEN occupancy.expires_on >= current_date
            AND occupancy.state = 'occupied'
            AND NOT EXISTS (
              SELECT 1 FROM occupants AS active
              WHERE active.unit_id = unit.id
            )
            THEN 'Occupied · not registered'
          WHEN EXISTS (
            SELECT 1 FROM occupants AS active
            WHERE active.unit_id = unit.id
          )
            THEN CASE
              WHEN EXISTS (
                SELECT 1 FROM display_people AS visible
                WHERE visible.unit_id = unit.id AND NOT visible.off_site
              ) THEN 'Occupied'
              ELSE 'Occupied · no public listing'
            END
          ELSE 'Not verified'
        END AS occupancy_label,
        COALESCE((
          SELECT jsonb_agg(DISTINCT jsonb_build_object(
            'membershipId', CASE
              WHEN person.protected THEN NULL
              ELSE person.membership_id
            END,
            'name', person.full_name,
            'relationship', person.relationship_label,
            'protected', person.protected
          ))
          FROM display_people AS person
          WHERE person.unit_id = unit.id AND NOT person.off_site
        ), '[]'::jsonb) AS people,
        COALESCE((
          SELECT jsonb_agg(DISTINCT jsonb_build_object(
            'membershipId', CASE
              WHEN person.protected THEN NULL
              ELSE person.membership_id
            END,
            'name', person.full_name,
            'relationship', person.relationship_label,
            'protected', person.protected
          ))
          FROM display_people AS person
          WHERE person.unit_id = unit.id AND person.off_site
        ), '[]'::jsonb) AS non_resident_owners
      FROM public.units AS unit
      LEFT JOIN latest_occupancy AS occupancy ON occupancy.unit_id = unit.id
      WHERE unit.society_id = p_society_id AND unit.active
    ),
    matching AS (
      SELECT *
      FROM flat_rows
      WHERE normalized_search IS NULL
        OR strpos(lower(unit_number), lower(normalized_search)) > 0
        OR EXISTS (
          SELECT 1
          FROM jsonb_array_elements(people) AS person(value)
          WHERE person.value ->> 'name' <> '***'
            AND strpos(
              lower(person.value ->> 'name'),
              lower(normalized_search)
            ) > 0
        )
    ),
    page AS (
      SELECT *
      FROM matching
      ORDER BY unit_number, unit_id
      LIMIT page_limit OFFSET page_offset
    )
    SELECT jsonb_build_object(
      'items', COALESCE((SELECT jsonb_agg(to_jsonb(page)) FROM page), '[]'::jsonb),
      'total', (SELECT count(*) FROM matching),
      'limit', page_limit,
      'offset', page_offset
    )
  );
END;
$$;
REVOKE ALL ON FUNCTION public.directory_flat_list(uuid, text, integer, integer)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.directory_flat_list(uuid, text, integer, integer)
  TO authenticated;

CREATE FUNCTION public.directory_management_list(
  p_society_id uuid,
  p_search text,
  p_limit integer,
  p_offset integer
) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  normalized_search text := NULLIF(btrim(p_search), '');
  is_admin boolean := private.has_role(p_society_id, ARRAY['admin']::text[]);
BEGIN
  IF NOT private.has_role(p_society_id, ARRAY['admin', 'committee']::text[])
    OR p_limit NOT BETWEEN 1 AND 100
    OR p_offset < 0
  THEN
    RAISE EXCEPTION 'Directory management access is not available.'
      USING ERRCODE = '42501';
  END IF;
  RETURN (
    WITH visible AS (
      SELECT
        occupant.membership_id,
        occupant.unit_id,
        profile.full_name,
        unit.number AS unit_number,
        CASE WHEN is_admin THEN profile.phone END AS phone
      FROM public.unit_occupants AS occupant
      JOIN public.memberships AS membership
        ON membership.society_id = occupant.society_id
        AND membership.id = occupant.membership_id
      JOIN public.profiles AS profile ON profile.id = membership.user_id
      JOIN public.units AS unit
        ON unit.society_id = occupant.society_id AND unit.id = occupant.unit_id
      WHERE occupant.society_id = p_society_id
        AND occupant.status = 'active'
        AND membership.status = 'active'
        AND (
          normalized_search IS NULL
          OR strpos(lower(COALESCE(profile.full_name, '')), lower(normalized_search)) > 0
          OR strpos(lower(unit.number), lower(normalized_search)) > 0
        )
    ),
    page AS (
      SELECT *
      FROM visible
      ORDER BY full_name NULLS LAST, unit_number, membership_id
      LIMIT p_limit OFFSET p_offset
    )
    SELECT jsonb_build_object(
      'items', COALESCE((SELECT jsonb_agg(to_jsonb(page)) FROM page), '[]'::jsonb),
      'total', (SELECT count(*) FROM visible),
      'limit', p_limit,
      'offset', p_offset
    )
  );
END;
$$;
REVOKE ALL ON FUNCTION public.directory_management_list(
  uuid, text, integer, integer
) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.directory_management_list(
  uuid, text, integer, integer
) TO authenticated;

REVOKE ALL ON FUNCTION public.directory_resident_list(
  uuid, text, integer, integer
) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.directory_vehicle_list(
  p_society_id uuid,
  p_limit integer DEFAULT 25,
  p_offset integer DEFAULT 0
) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  list_enabled boolean;
  page_limit integer := COALESCE(p_limit, 25);
  page_offset integer := COALESCE(p_offset, 0);
BEGIN
  IF auth.uid() IS NULL
    OR NOT private.module_enabled(p_society_id, 'directory')
    OR NOT private.has_role(
      p_society_id, ARRAY['admin', 'committee', 'resident']::text[]
    )
    OR page_limit NOT BETWEEN 1 AND 100 OR page_offset < 0
  THEN
    RAISE EXCEPTION 'Directory vehicle access is not available.'
      USING ERRCODE = '42501';
  END IF;
  SELECT COALESCE(setting.list_verified_vehicles, true) INTO list_enabled
  FROM public.directory_vehicle_settings AS setting
  WHERE setting.society_id = p_society_id;
  IF NOT COALESCE(list_enabled, true)
    AND NOT private.has_role(p_society_id, ARRAY['admin', 'committee']::text[])
  THEN
    RETURN jsonb_build_object(
      'items', '[]'::jsonb, 'total', 0, 'limit', page_limit, 'offset', page_offset
    );
  END IF;
  RETURN (
    WITH visible AS (
      SELECT vehicle.*
      FROM public.directory_vehicles AS vehicle
      JOIN public.memberships AS membership
        ON membership.society_id = vehicle.society_id
        AND membership.id = vehicle.membership_id
      WHERE vehicle.society_id = p_society_id
        AND vehicle.status = 'active'
        AND vehicle.verified_at IS NOT NULL
        AND membership.adult_declared_at IS NOT NULL
        AND NOT EXISTS (
          SELECT 1
          FROM public.directory_protections AS protection
          WHERE protection.society_id = vehicle.society_id
            AND protection.unit_id = vehicle.unit_id
            AND (
              protection.membership_id = vehicle.membership_id
              AND protection.scope_kind = 'identity'
              OR protection.vehicle_id = vehicle.id
                AND protection.scope_kind = 'vehicle'
            )
            AND protection.status <> 'removed'
        )
    ),
    page AS (
      SELECT *
      FROM visible
      ORDER BY registration_number, id
      LIMIT page_limit OFFSET page_offset
    )
    SELECT jsonb_build_object(
      'items', COALESCE(jsonb_agg(jsonb_build_object(
        'id', page.id,
        'unit_id', page.unit_id,
        'membership_id', page.membership_id,
        'vehicle_type', page.vehicle_type,
        'registration_number', page.registration_number,
        'tag_number', NULL,
        'status', page.status,
        'is_verified', true
      )), '[]'::jsonb),
      'total', (SELECT count(*) FROM visible),
      'limit', page_limit,
      'offset', page_offset
    )
    FROM page
  );
END;
$$;
REVOKE ALL ON FUNCTION public.directory_vehicle_list(uuid, integer, integer)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.directory_vehicle_list(uuid, integer, integer)
  TO authenticated;

CREATE OR REPLACE FUNCTION public.directory_emergency_contacts_list(
  p_society_id uuid,
  p_unit_id uuid,
  p_limit integer DEFAULT 25,
  p_offset integer DEFAULT 0
) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  page_limit integer := COALESCE(p_limit, 25);
  page_offset integer := COALESCE(p_offset, 0);
BEGIN
  IF auth.uid() IS NULL
    OR NOT private.module_enabled(p_society_id, 'directory')
    OR NOT (
      private.has_role(p_society_id, ARRAY['admin']::text[])
      OR EXISTS (
        SELECT 1
        FROM public.memberships AS membership
        JOIN public.unit_occupants AS occupant
          ON occupant.society_id = membership.society_id
          AND occupant.membership_id = membership.id
        WHERE membership.society_id = p_society_id
          AND membership.user_id = auth.uid()
          AND membership.status = 'active'
          AND occupant.unit_id = p_unit_id
          AND occupant.status = 'active'
      )
    )
    OR page_limit NOT BETWEEN 1 AND 100
    OR page_offset < 0
  THEN
    RAISE EXCEPTION 'Emergency contact access is not available.'
      USING ERRCODE = '42501';
  END IF;
  RETURN (
    WITH contacts AS (
      SELECT contact.*
      FROM public.directory_emergency_contacts AS contact
      WHERE contact.society_id = p_society_id
        AND contact.unit_id = p_unit_id
        AND contact.status = 'active'
    ),
    page AS (
      SELECT *
      FROM contacts
      ORDER BY id
      LIMIT page_limit OFFSET page_offset
    )
    SELECT jsonb_build_object(
      'items', COALESCE((SELECT jsonb_agg(to_jsonb(page)) FROM page), '[]'::jsonb),
      'total', (SELECT count(*) FROM contacts),
      'limit', page_limit,
      'offset', page_offset
    )
  );
END;
$$;
REVOKE ALL ON FUNCTION public.directory_emergency_contacts_list(
  uuid, uuid, integer, integer
) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.directory_emergency_contacts_list(
  uuid, uuid, integer, integer
) TO authenticated;
