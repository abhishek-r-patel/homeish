-- Add reviewed operational resource sources without changing unit consumption billing.

CREATE TABLE public.metering_resources (
  id uuid PRIMARY KEY DEFAULT extensions.gen_random_uuid(),
  society_id uuid NOT NULL REFERENCES public.societies (id) ON DELETE RESTRICT,
  label text NOT NULL
    CHECK (label = btrim(label) AND char_length(label) BETWEEN 1 AND 80),
  site text NOT NULL
    CHECK (site = btrim(site) AND char_length(site) BETWEEN 1 AND 80),
  resource_kind text NOT NULL
    CHECK (resource_kind IN (
      'water', 'tanker', 'electricity', 'diesel', 'generator_output',
      'solar', 'treatment', 'waste', 'outage'
    )),
  source_kind text NOT NULL
    CHECK (source_kind IN ('meter', 'receipt', 'supplier', 'manual', 'system')),
  unit text NOT NULL
    CHECK (unit IN ('litre', 'kilolitre', 'kwh', 'hour', 'kilogram', 'tonne')),
  tank_capacity numeric(14, 3)
    CHECK (tank_capacity IS NULL OR tank_capacity > 0),
  threshold_kind text NOT NULL DEFAULT 'manual'
    CHECK (threshold_kind IN ('manual', 'absolute', 'percentage')),
  threshold_value numeric(14, 3)
    CHECK (threshold_value IS NULL OR threshold_value >= 0),
  source_reference text
    CHECK (
      source_reference IS NULL
      OR (source_reference = btrim(source_reference) AND char_length(source_reference) <= 200)
    ),
  active boolean NOT NULL DEFAULT true,
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  client_request_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  created_by uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_by uuid REFERENCES public.profiles (id) ON DELETE RESTRICT,
  CONSTRAINT metering_resources_threshold_check CHECK (
    (threshold_kind = 'manual' AND threshold_value IS NULL)
    OR (threshold_kind = 'absolute' AND threshold_value IS NOT NULL)
    OR (
      threshold_kind = 'percentage'
      AND threshold_value BETWEEN 0.001 AND 100
    )
  ),
  CONSTRAINT metering_resources_tank_unit_check CHECK (
    tank_capacity IS NULL OR unit IN ('litre', 'kilolitre')
  ),
  UNIQUE (society_id, id),
  UNIQUE (society_id, created_by, client_request_id)
);

CREATE UNIQUE INDEX metering_resources_label_key
  ON public.metering_resources (society_id, lower(site), lower(label));
CREATE INDEX metering_resources_society_active_idx
  ON public.metering_resources (society_id, active, resource_kind, site);
CREATE INDEX metering_resources_created_by_idx
  ON public.metering_resources (created_by);
CREATE INDEX metering_resources_updated_by_idx
  ON public.metering_resources (updated_by);

CREATE TABLE public.metering_resource_assignments (
  id uuid PRIMARY KEY DEFAULT extensions.gen_random_uuid(),
  society_id uuid NOT NULL,
  resource_id uuid NOT NULL,
  assignee_id uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  scope_role text NOT NULL CHECK (scope_role IN ('guard', 'hk_supervisor')),
  active boolean NOT NULL DEFAULT true,
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  client_request_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  created_by uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_by uuid REFERENCES public.profiles (id) ON DELETE RESTRICT,
  CONSTRAINT metering_resource_assignments_resource_fkey
    FOREIGN KEY (society_id, resource_id)
    REFERENCES public.metering_resources (society_id, id) ON DELETE RESTRICT,
  UNIQUE (society_id, id),
  UNIQUE (society_id, resource_id, assignee_id),
  UNIQUE (society_id, created_by, client_request_id)
);

CREATE INDEX metering_resource_assignments_assignee_idx
  ON public.metering_resource_assignments (
    society_id, assignee_id, active, resource_id
  );
CREATE INDEX metering_resource_assignments_assignee_direct_idx
  ON public.metering_resource_assignments (assignee_id);
CREATE INDEX metering_resource_assignments_created_by_idx
  ON public.metering_resource_assignments (created_by);
CREATE INDEX metering_resource_assignments_updated_by_idx
  ON public.metering_resource_assignments (updated_by);

ALTER TABLE public.metering_resources ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.metering_resource_assignments ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE
  public.metering_resources,
  public.metering_resource_assignments
FROM PUBLIC, anon, authenticated, service_role;
CREATE POLICY metering_resources_no_direct_access
  ON public.metering_resources FOR ALL TO authenticated
  USING (false) WITH CHECK (false);
CREATE POLICY metering_resource_assignments_no_direct_access
  ON public.metering_resource_assignments FOR ALL TO authenticated
  USING (false) WITH CHECK (false);

CREATE TRIGGER metering_resources_set_updated_at
  BEFORE UPDATE ON public.metering_resources
  FOR EACH ROW EXECUTE FUNCTION private.set_updated_at_and_actor();
CREATE TRIGGER metering_resources_no_delete
  BEFORE DELETE ON public.metering_resources
  FOR EACH ROW EXECUTE FUNCTION private.reject_append_only_mutation();
CREATE TRIGGER metering_resource_assignments_set_updated_at
  BEFORE UPDATE ON public.metering_resource_assignments
  FOR EACH ROW EXECUTE FUNCTION private.set_updated_at_and_actor();
CREATE TRIGGER metering_resource_assignments_no_delete
  BEFORE DELETE ON public.metering_resource_assignments
  FOR EACH ROW EXECUTE FUNCTION private.reject_append_only_mutation();

CREATE FUNCTION private.metering_resource_roles(p_society_id uuid)
RETURNS text[] LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT ARRAY(
    SELECT role
    FROM (
      VALUES
        ('admin', private.has_role(p_society_id, ARRAY['admin']::text[])),
        ('committee', private.has_role(p_society_id, ARRAY['committee']::text[])),
        ('guard', private.has_role(p_society_id, ARRAY['guard']::text[])),
        ('hk_supervisor', private.has_role(
          p_society_id, ARRAY['hk_supervisor']::text[]
        ))
    ) AS permission(role, allowed)
    WHERE allowed
  )
$$;
REVOKE ALL ON FUNCTION private.metering_resource_roles(uuid)
  FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION public.metering_resource_save(
  p_society_id uuid,
  p_resource_id uuid,
  p_label text,
  p_site text,
  p_resource_kind text,
  p_source_kind text,
  p_unit text,
  p_tank_capacity numeric,
  p_threshold_kind text,
  p_threshold_value numeric,
  p_source_reference text,
  p_active boolean,
  p_expected_version integer,
  p_client_request_id uuid,
  p_request_id text
) RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  resource public.metering_resources;
  result_id uuid;
  replayed boolean := false;
BEGIN
  PERFORM private.metering_write_begin(p_society_id, ARRAY['admin']::text[]);
  IF p_resource_id IS NULL AND p_expected_version IS NOT NULL
    OR p_resource_id IS NOT NULL AND p_expected_version IS NULL
    OR p_label IS NULL OR p_site IS NULL OR p_resource_kind IS NULL
    OR p_source_kind IS NULL OR p_unit IS NULL
  THEN
    RAISE EXCEPTION 'Enter a complete resource and refresh before editing.'
      USING ERRCODE = '22023';
  END IF;
  SELECT * INTO resource
  FROM public.metering_resources
  WHERE society_id = p_society_id AND id = p_resource_id
  FOR UPDATE;
  IF p_resource_id IS NOT NULL
    AND (NOT FOUND OR resource.version IS DISTINCT FROM p_expected_version)
  THEN
    RAISE EXCEPTION 'Resource changed. Refresh and retry.' USING ERRCODE = '40001';
  END IF;
  IF p_resource_id IS NULL THEN
    INSERT INTO public.metering_resources (
      society_id, label, site, resource_kind, source_kind, unit,
      tank_capacity, threshold_kind, threshold_value, source_reference,
      active, client_request_id, created_by, updated_by
    ) VALUES (
      p_society_id, btrim(p_label), btrim(p_site), p_resource_kind,
      p_source_kind, p_unit, p_tank_capacity, p_threshold_kind,
      p_threshold_value, NULLIF(btrim(p_source_reference), ''), p_active,
      p_client_request_id, auth.uid(), auth.uid()
    )
    ON CONFLICT (society_id, created_by, client_request_id)
    DO NOTHING
    RETURNING id INTO result_id;
    IF result_id IS NULL THEN
      SELECT id INTO result_id
      FROM public.metering_resources
      WHERE society_id = p_society_id
        AND created_by = auth.uid()
        AND client_request_id = p_client_request_id;
      replayed := true;
    END IF;
  ELSE
    UPDATE public.metering_resources
    SET
      label = btrim(p_label),
      site = btrim(p_site),
      resource_kind = p_resource_kind,
      source_kind = p_source_kind,
      unit = p_unit,
      tank_capacity = p_tank_capacity,
      threshold_kind = p_threshold_kind,
      threshold_value = p_threshold_value,
      source_reference = NULLIF(btrim(p_source_reference), ''),
      active = p_active,
      version = version + 1,
      updated_at = clock_timestamp(),
      updated_by = auth.uid()
    WHERE society_id = p_society_id AND id = p_resource_id
    RETURNING id INTO result_id;
  END IF;
  IF replayed THEN
    RETURN result_id;
  END IF;
  INSERT INTO public.audit_logs (
    society_id, actor_id, actor_role, action, entity_type, entity_id,
    "after", request_id
  ) VALUES (
    p_society_id, auth.uid(), 'admin', 'metering.resource.save',
    'metering_resource', result_id::text,
    jsonb_build_object(
      'resource_kind', p_resource_kind,
      'source_kind', p_source_kind,
      'unit', p_unit,
      'active', p_active,
      'threshold_kind', p_threshold_kind
    ),
    p_request_id
  );
  RETURN result_id;
END;
$$;

REVOKE ALL ON FUNCTION public.metering_resource_save(
  uuid, uuid, text, text, text, text, text, numeric, text, numeric,
  text, boolean, integer, uuid, text
) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.metering_resource_save(
  uuid, uuid, text, text, text, text, text, numeric, text, numeric,
  text, boolean, integer, uuid, text
) TO authenticated;

CREATE FUNCTION public.metering_resource_assignment_save(
  p_society_id uuid,
  p_resource_id uuid,
  p_assignee_id uuid,
  p_scope_role text,
  p_active boolean,
  p_expected_version integer,
  p_client_request_id uuid,
  p_request_id text
) RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  assignment public.metering_resource_assignments;
  result_id uuid;
BEGIN
  PERFORM private.metering_write_begin(p_society_id, ARRAY['admin']::text[]);
  SELECT id INTO result_id
  FROM public.metering_resource_assignments
  WHERE society_id = p_society_id
    AND created_by = auth.uid()
    AND client_request_id = p_client_request_id;
  IF FOUND THEN
    RETURN result_id;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.metering_resources
    WHERE society_id = p_society_id AND id = p_resource_id AND active
  ) THEN
    RAISE EXCEPTION 'Choose an active resource.' USING ERRCODE = '22023';
  END IF;
  IF NOT EXISTS (
    SELECT 1
    FROM public.memberships AS membership
    WHERE membership.society_id = p_society_id
      AND membership.user_id = p_assignee_id
      AND membership.status = 'active'
      AND p_scope_role = ANY(membership.roles)
  ) THEN
    RAISE EXCEPTION 'Assign an active guard or housekeeping supervisor.'
      USING ERRCODE = '42501';
  END IF;
  SELECT * INTO assignment
  FROM public.metering_resource_assignments
  WHERE society_id = p_society_id
    AND resource_id = p_resource_id
    AND assignee_id = p_assignee_id
  FOR UPDATE;
  IF FOUND THEN
    IF assignment.version IS DISTINCT FROM p_expected_version THEN
      RAISE EXCEPTION 'Assignment changed. Refresh and retry.'
        USING ERRCODE = '40001';
    END IF;
    UPDATE public.metering_resource_assignments
    SET
      scope_role = p_scope_role,
      active = p_active,
      version = version + 1,
      updated_at = clock_timestamp(),
      updated_by = auth.uid()
    WHERE society_id = p_society_id
      AND resource_id = p_resource_id
      AND assignee_id = p_assignee_id
    RETURNING id INTO result_id;
  ELSE
    IF p_expected_version IS NOT NULL THEN
      RAISE EXCEPTION 'Assignment changed. Refresh and retry.'
        USING ERRCODE = '40001';
    END IF;
    INSERT INTO public.metering_resource_assignments (
      society_id, resource_id, assignee_id, scope_role, active,
      client_request_id, created_by, updated_by
    ) VALUES (
      p_society_id, p_resource_id, p_assignee_id, p_scope_role, p_active,
      p_client_request_id, auth.uid(), auth.uid()
    )
    RETURNING id INTO result_id;
  END IF;
  INSERT INTO public.audit_logs (
    society_id, actor_id, actor_role, action, entity_type, entity_id,
    "after", request_id
  ) VALUES (
    p_society_id, auth.uid(), 'admin', 'metering.resource.assign',
    'metering_resource_assignment', result_id::text,
    jsonb_build_object(
      'resource_id', p_resource_id,
      'assignee_id', p_assignee_id,
      'active', p_active
    ),
    p_request_id
  );
  RETURN result_id;
END;
$$;

REVOKE ALL ON FUNCTION public.metering_resource_assignment_save(
  uuid, uuid, uuid, text, boolean, integer, uuid, text
) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.metering_resource_assignment_save(
  uuid, uuid, uuid, text, boolean, integer, uuid, text
) TO authenticated;

CREATE FUNCTION public.metering_resource_registry_get(
  p_society_id uuid
) RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  PERFORM private.metering_authorize(
    p_society_id,
    ARRAY['admin', 'committee', 'guard', 'hk_supervisor']::text[],
    false
  );
  RETURN jsonb_build_object(
    'can_manage', private.has_role(p_society_id, ARRAY['admin']::text[]),
    'roles', TO_JSONB(private.metering_resource_roles(p_society_id)),
    'resources', COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object(
          'id', resource.id,
          'label', resource.label,
          'site', resource.site,
          'resource_kind', resource.resource_kind,
          'source_kind', resource.source_kind,
          'unit', resource.unit,
          'tank_capacity', resource.tank_capacity::text,
          'threshold_kind', resource.threshold_kind,
          'threshold_value', resource.threshold_value::text,
          'source_reference', resource.source_reference,
          'active', resource.active,
          'version', resource.version
        )
        ORDER BY resource.active DESC, resource.site, resource.label
      )
      FROM public.metering_resources AS resource
      WHERE resource.society_id = p_society_id
        AND (
          private.has_role(
            p_society_id, ARRAY['admin', 'committee']::text[]
          )
          OR EXISTS (
            SELECT 1
            FROM public.metering_resource_assignments AS assignment
            WHERE assignment.society_id = resource.society_id
              AND assignment.resource_id = resource.id
              AND assignment.assignee_id = auth.uid()
              AND assignment.active
          )
        )
    ), '[]'::jsonb),
    'assignments', COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object(
          'id', assignment.id,
          'resource_id', assignment.resource_id,
          'assignee_id', assignment.assignee_id,
          'scope_role', assignment.scope_role,
          'active', assignment.active,
          'version', assignment.version
        )
        ORDER BY assignment.resource_id, assignment.assignee_id
      )
      FROM public.metering_resource_assignments AS assignment
      WHERE assignment.society_id = p_society_id
        AND (
          private.has_role(p_society_id, ARRAY['admin']::text[])
          OR assignment.assignee_id = auth.uid()
        )
    ), '[]'::jsonb),
    'workers', CASE WHEN private.has_role(
      p_society_id, ARRAY['admin']::text[]
    ) THEN COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object(
          'id', membership.user_id,
          'name', profile.full_name,
          'role', CASE
            WHEN 'guard' = ANY(membership.roles) THEN 'guard'
            ELSE 'hk_supervisor'
          END
        )
        ORDER BY profile.full_name, membership.user_id
      )
      FROM public.memberships AS membership
      JOIN public.profiles AS profile ON profile.id = membership.user_id
      WHERE membership.society_id = p_society_id
        AND membership.status = 'active'
        AND membership.user_id IS NOT NULL
        AND membership.roles && ARRAY['guard', 'hk_supervisor']::text[]
    ), '[]'::jsonb) ELSE '[]'::jsonb END,
    'common_readings', COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object(
          'id', reading.id,
          'meter_label', meter.label,
          'reading_value', reading.reading_value::text,
          'reading_date', reading.reading_date
        )
        ORDER BY reading.reading_date DESC, reading.created_at DESC
      )
      FROM public.metering_readings AS reading
      JOIN public.metering_meters AS meter
        ON meter.society_id = reading.society_id
        AND meter.id = reading.meter_id
      WHERE reading.society_id = p_society_id
        AND reading.status = 'approved'
        AND reading.reading_date >= private.metering_today(p_society_id) - 365
        AND meter.scope = 'common'
        AND private.has_role(
          p_society_id, ARRAY['admin', 'committee']::text[]
        )
    ), '[]'::jsonb)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.metering_resource_registry_get(uuid)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.metering_resource_registry_get(uuid)
  TO authenticated;
