-- P73.7: append asset outages, warranty revisits and manual cost evidence without posting money.
ALTER TABLE public.asset_maintenance_entries
  ADD CONSTRAINT asset_maintenance_entries_society_asset_id_key
  UNIQUE (society_id, asset_id, id);

CREATE TABLE public.asset_incidents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  society_id uuid NOT NULL REFERENCES public.societies (id) ON DELETE RESTRICT,
  asset_id uuid NOT NULL,
  defect text NOT NULL,
  started_at timestamptz NOT NULL,
  restored_at timestamptz,
  revisit_of_id uuid,
  visit_kind text NOT NULL DEFAULT 'defect' CHECK (
    visit_kind IN ('defect', 'repeat', 'warranty_revisit')
  ),
  maintenance_entry_id uuid,
  replacement_estimate_paise bigint,
  replacement_estimate_on date,
  created_by uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  client_request_id uuid NOT NULL,
  CONSTRAINT asset_incidents_asset_same_society_fkey
    FOREIGN KEY (society_id, asset_id)
    REFERENCES public.assets (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT asset_incidents_revisit_same_society_fkey
    FOREIGN KEY (society_id, revisit_of_id)
    REFERENCES public.asset_incidents (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT asset_incidents_maintenance_same_society_fkey
    FOREIGN KEY (society_id, asset_id, maintenance_entry_id)
    REFERENCES public.asset_maintenance_entries (society_id, asset_id, id)
    ON DELETE RESTRICT,
  CONSTRAINT asset_incidents_actor_request_key
    UNIQUE (society_id, created_by, client_request_id),
  CONSTRAINT asset_incidents_society_id_id_key UNIQUE (society_id, id),
  CONSTRAINT asset_incidents_self_check CHECK (revisit_of_id IS DISTINCT FROM id),
  CONSTRAINT asset_incidents_defect_check CHECK (
    defect = btrim(defect) AND char_length(defect) BETWEEN 1 AND 1000
  ),
  CONSTRAINT asset_incidents_period_check CHECK (
    restored_at IS NULL OR restored_at >= started_at
  ),
  CONSTRAINT asset_incidents_revisit_check CHECK (
    (visit_kind = 'defect') = (revisit_of_id IS NULL)
  ),
  CONSTRAINT asset_incidents_estimate_check CHECK (
    (replacement_estimate_paise IS NULL) =
    (replacement_estimate_on IS NULL)
    AND (
      replacement_estimate_paise IS NULL
      OR replacement_estimate_paise BETWEEN 0 AND 999999999999999
    )
  )
);

CREATE INDEX asset_incidents_asset_period_idx
  ON public.asset_incidents (society_id, asset_id, started_at DESC, id);
CREATE INDEX asset_incidents_revisit_idx
  ON public.asset_incidents (society_id, revisit_of_id)
  WHERE revisit_of_id IS NOT NULL;
CREATE INDEX asset_incidents_maintenance_idx
  ON public.asset_incidents (maintenance_entry_id)
  WHERE maintenance_entry_id IS NOT NULL;
CREATE INDEX asset_incidents_creator_idx ON public.asset_incidents (created_by);

ALTER TABLE public.asset_incidents ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.asset_incidents
  FROM PUBLIC, anon, authenticated, service_role;
CREATE POLICY asset_incidents_no_direct_access
  ON public.asset_incidents
  FOR ALL TO authenticated USING (false) WITH CHECK (false);
CREATE TRIGGER asset_incidents_no_delete
  BEFORE DELETE ON public.asset_incidents
  FOR EACH ROW EXECUTE FUNCTION private.reject_append_only_mutation();
CREATE TRIGGER asset_incidents_no_truncate
  BEFORE TRUNCATE ON public.asset_incidents
  FOR EACH STATEMENT EXECUTE FUNCTION private.reject_append_only_mutation();

CREATE FUNCTION public.asset_incident_record(
  p_society_id uuid,
  p_asset_id uuid,
  p_defect text,
  p_started_at timestamptz,
  p_revisit_of_id uuid,
  p_visit_kind text,
  p_maintenance_entry_id uuid,
  p_replacement_estimate_paise bigint,
  p_replacement_estimate_on date,
  p_client_request_id uuid,
  p_request_trace text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  asset_row public.assets;
  revisit_row public.asset_incidents;
  incident_row public.asset_incidents;
BEGIN
  PERFORM private.asset_authorize(
    p_society_id, ARRAY['admin']::text[], true
  );
  IF p_asset_id IS NULL
    OR p_defect IS NULL
    OR char_length(btrim(p_defect)) NOT BETWEEN 1 AND 1000
    OR p_started_at IS NULL
    OR p_started_at > clock_timestamp()
    OR p_visit_kind IS NULL
    OR p_visit_kind NOT IN ('defect', 'repeat', 'warranty_revisit')
    OR (p_visit_kind = 'defect') <> (p_revisit_of_id IS NULL)
    OR (
      (p_replacement_estimate_paise IS NULL)
      IS DISTINCT FROM (p_replacement_estimate_on IS NULL)
    )
    OR (
      p_replacement_estimate_paise IS NOT NULL
      AND p_replacement_estimate_paise NOT BETWEEN 0 AND 999999999999999
    )
    OR (
      p_replacement_estimate_on IS NOT NULL
      AND p_replacement_estimate_on > private.housekeeping_local_date(p_society_id)
    )
    OR p_client_request_id IS NULL
    OR p_request_trace IS NULL
    OR char_length(p_request_trace) NOT BETWEEN 1 AND 128
  THEN
    RAISE EXCEPTION 'Check the asset incident and optional estimate.'
      USING ERRCODE = '22023';
  END IF;
  SELECT * INTO incident_row
  FROM public.asset_incidents
  WHERE society_id = p_society_id
    AND created_by = auth.uid()
    AND client_request_id = p_client_request_id;
  IF FOUND THEN
    IF ROW(
      incident_row.asset_id, incident_row.defect, incident_row.started_at,
      incident_row.revisit_of_id, incident_row.visit_kind,
      incident_row.maintenance_entry_id, incident_row.replacement_estimate_paise,
      incident_row.replacement_estimate_on
    ) IS DISTINCT FROM ROW(
      p_asset_id, btrim(p_defect), p_started_at, p_revisit_of_id,
      p_visit_kind, p_maintenance_entry_id, p_replacement_estimate_paise,
      p_replacement_estimate_on
    ) THEN
      RAISE EXCEPTION 'Retry details changed.' USING ERRCODE = '23505';
    END IF;
    RETURN to_jsonb(incident_row);
  END IF;
  SELECT * INTO asset_row
  FROM public.assets
  WHERE society_id = p_society_id AND id = p_asset_id
  FOR SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Asset not found.' USING ERRCODE = 'P0002';
  END IF;
  IF p_revisit_of_id IS NOT NULL THEN
    SELECT * INTO revisit_row
    FROM public.asset_incidents
    WHERE society_id = p_society_id
      AND id = p_revisit_of_id
      AND asset_id = p_asset_id;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'The earlier incident must belong to this asset.'
        USING ERRCODE = '23505', HINT = 'invalid_state';
    END IF;
    IF revisit_row.id = p_revisit_of_id
      AND EXISTS (
        WITH RECURSIVE chain AS (
          SELECT p_revisit_of_id::uuid AS id
          UNION ALL
          SELECT incident.revisit_of_id
          FROM public.asset_incidents AS incident
          JOIN chain ON chain.id = incident.id
          WHERE incident.revisit_of_id IS NOT NULL
        )
        SELECT 1 FROM chain WHERE id = p_revisit_of_id AND id <> p_revisit_of_id
      )
    THEN
      RAISE EXCEPTION 'Incident revisit history cannot contain a cycle.'
        USING ERRCODE = '23505', HINT = 'invalid_state';
    END IF;
  END IF;
  IF p_maintenance_entry_id IS NOT NULL AND NOT EXISTS (
    SELECT 1
    FROM public.asset_maintenance_entries AS entry
    WHERE entry.society_id = p_society_id
      AND entry.asset_id = p_asset_id
      AND entry.id = p_maintenance_entry_id
  ) THEN
    RAISE EXCEPTION 'Choose a maintenance cost for this asset.'
      USING ERRCODE = '23505', HINT = 'invalid_state';
  END IF;
  INSERT INTO public.asset_incidents (
    society_id, asset_id, defect, started_at, revisit_of_id, visit_kind,
    maintenance_entry_id, replacement_estimate_paise,
    replacement_estimate_on, created_by, client_request_id
  )
  VALUES (
    p_society_id, p_asset_id, btrim(p_defect), p_started_at, p_revisit_of_id,
    p_visit_kind, p_maintenance_entry_id, p_replacement_estimate_paise,
    p_replacement_estimate_on, auth.uid(), p_client_request_id
  )
  RETURNING * INTO incident_row;
  INSERT INTO public.audit_logs (
    society_id, actor_id, actor_role, action, entity_type, entity_id,
    "after", request_id
  )
  VALUES (
    p_society_id, auth.uid(), 'admin', 'asset.incident_record',
    'asset_incident', incident_row.id::text,
    pg_catalog.jsonb_build_object(
      'asset_id', p_asset_id,
      'visit_kind', p_visit_kind,
      'revisit_of_id', p_revisit_of_id,
      'maintenance_entry_id', p_maintenance_entry_id
    ),
    p_request_trace
  );
  RETURN to_jsonb(incident_row);
END;
$$;

REVOKE ALL ON FUNCTION public.asset_incident_record(
  uuid, uuid, text, timestamptz, uuid, text, uuid,
  bigint, date, uuid, text
) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.asset_incident_record(
  uuid, uuid, text, timestamptz, uuid, text, uuid,
  bigint, date, uuid, text
) TO authenticated;

CREATE FUNCTION private.asset_incident_cycle_check()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NEW.revisit_of_id IS NOT NULL AND EXISTS (
    WITH RECURSIVE chain(id) AS (
      SELECT NEW.revisit_of_id
      UNION ALL
      SELECT incident.revisit_of_id
      FROM public.asset_incidents AS incident
      JOIN chain ON chain.id = incident.id
      WHERE incident.revisit_of_id IS NOT NULL
    )
    SELECT 1 FROM chain WHERE id = NEW.id
  ) THEN
    RAISE EXCEPTION 'Incident revisit history cannot contain a cycle.'
      USING ERRCODE = '23505';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION private.asset_incident_cycle_check()
  FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER asset_incidents_cycle_check
  BEFORE INSERT OR UPDATE ON public.asset_incidents
  FOR EACH ROW EXECUTE FUNCTION private.asset_incident_cycle_check();

ALTER TABLE public.asset_incidents ADD COLUMN restored_by uuid
  REFERENCES public.profiles (id) ON DELETE RESTRICT;
CREATE INDEX asset_incidents_restorer_idx
  ON public.asset_incidents (restored_by) WHERE restored_by IS NOT NULL;

CREATE FUNCTION public.asset_incident_restore(
  p_society_id uuid,
  p_incident_id uuid,
  p_restored_at timestamptz,
  p_request_trace text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  incident_row public.asset_incidents;
BEGIN
  PERFORM private.asset_authorize(
    p_society_id, ARRAY['admin']::text[], true
  );
  IF p_restored_at IS NULL
    OR p_restored_at > clock_timestamp()
  THEN
    RAISE EXCEPTION 'Choose the actual restoration time.'
      USING ERRCODE = '22023';
  END IF;
  SELECT * INTO incident_row
  FROM public.asset_incidents
  WHERE society_id = p_society_id AND id = p_incident_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Incident not found.' USING ERRCODE = 'P0002';
  END IF;
  IF incident_row.restored_at IS NOT NULL THEN
    RETURN to_jsonb(incident_row);
  END IF;
  IF p_restored_at < incident_row.started_at THEN
    RAISE EXCEPTION 'Restoration cannot precede the interruption.'
      USING ERRCODE = '22023';
  END IF;
  UPDATE public.asset_incidents
  SET restored_at = p_restored_at,
      restored_by = auth.uid()
  WHERE id = incident_row.id
  RETURNING * INTO incident_row;
  INSERT INTO public.audit_logs (
    society_id, actor_id, actor_role, action, entity_type, entity_id,
    "after", request_id
  )
  VALUES (
    p_society_id, auth.uid(), 'admin', 'asset.incident_restore',
    'asset_incident', incident_row.id::text,
    pg_catalog.jsonb_build_object('restored_at', incident_row.restored_at),
    p_request_trace
  );
  RETURN to_jsonb(incident_row);
END;
$$;

REVOKE ALL ON FUNCTION public.asset_incident_restore(uuid, uuid, timestamptz, text)
  FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.asset_incident_restore(uuid, uuid, timestamptz, text)
  TO authenticated;
