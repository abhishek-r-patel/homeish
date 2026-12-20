-- Record dated Directory occupancy evidence without changing Core occupancy.

CREATE TABLE public.directory_occupancy_confirmations (
  id uuid PRIMARY KEY DEFAULT extensions.gen_random_uuid(),
  society_id uuid NOT NULL REFERENCES public.societies (id) ON DELETE RESTRICT,
  unit_id uuid NOT NULL,
  state text NOT NULL CHECK (state IN ('vacant', 'occupied', 'not_verified')),
  evidence_reference text,
  confirmed_on date NOT NULL DEFAULT current_date,
  expires_on date NOT NULL DEFAULT (current_date + 90),
  confirmed_by uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  version integer NOT NULL CHECK (version > 0),
  request_id text NOT NULL CHECK (char_length(request_id) BETWEEN 1 AND 128),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CONSTRAINT directory_occupancy_unit_fkey
    FOREIGN KEY (society_id, unit_id)
    REFERENCES public.units (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT directory_occupancy_dates_check
    CHECK (expires_on >= confirmed_on),
  CONSTRAINT directory_occupancy_evidence_check CHECK (
    evidence_reference IS NULL
    OR char_length(btrim(evidence_reference)) BETWEEN 3 AND 500
  )
);
CREATE INDEX directory_occupancy_unit_latest_idx
  ON public.directory_occupancy_confirmations (
    society_id, unit_id, created_at DESC, id
  );
CREATE INDEX directory_occupancy_expiry_idx
  ON public.directory_occupancy_confirmations (society_id, expires_on);
CREATE INDEX directory_occupancy_actor_idx
  ON public.directory_occupancy_confirmations (confirmed_by);

ALTER TABLE public.directory_occupancy_confirmations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.directory_occupancy_confirmations
  FROM PUBLIC, anon, authenticated, service_role;
CREATE POLICY directory_occupancy_private
  ON public.directory_occupancy_confirmations FOR ALL TO authenticated
  USING (false) WITH CHECK (false);
CREATE TRIGGER directory_occupancy_no_change
  BEFORE UPDATE OR DELETE ON public.directory_occupancy_confirmations
  FOR EACH ROW EXECUTE FUNCTION private.reject_append_only_mutation();

CREATE FUNCTION public.directory_occupancy_confirm(
  p_society_id uuid,
  p_unit_id uuid,
  p_state text,
  p_evidence_reference text,
  p_expected_version integer,
  p_request_id text
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  current_record public.directory_occupancy_confirmations;
  result_id uuid;
BEGIN
  PERFORM private.require_active_society_admin(p_society_id);
  SELECT * INTO current_record
  FROM public.directory_occupancy_confirmations
  WHERE society_id = p_society_id AND unit_id = p_unit_id
  ORDER BY created_at DESC, id DESC
  LIMIT 1
  FOR UPDATE;
  IF p_state NOT IN ('vacant', 'occupied', 'not_verified')
    OR COALESCE(current_record.version, 0) IS DISTINCT FROM p_expected_version
    OR NOT EXISTS (
      SELECT 1 FROM public.units
      WHERE society_id = p_society_id AND id = p_unit_id AND active
    )
  THEN
    RAISE EXCEPTION 'Directory occupancy evidence changed.'
      USING ERRCODE = '40001';
  END IF;
  IF p_state <> 'not_verified'
    AND char_length(btrim(COALESCE(p_evidence_reference, ''))) < 3
  THEN
    RAISE EXCEPTION 'Dated evidence is required for an occupancy label.'
      USING ERRCODE = '22023';
  END IF;
  INSERT INTO public.directory_occupancy_confirmations (
    society_id, unit_id, state, evidence_reference, confirmed_by, version,
    request_id
  ) VALUES (
    p_society_id, p_unit_id, p_state,
    NULLIF(btrim(p_evidence_reference), ''), auth.uid(),
    COALESCE(current_record.version, 0) + 1, p_request_id
  ) RETURNING id INTO result_id;
  INSERT INTO public.audit_logs (
    society_id, actor_id, actor_role, action, entity_type, entity_id,
    "after", request_id
  ) VALUES (
    p_society_id, auth.uid(), 'admin', 'directory.occupancy.confirm',
    'directory_occupancy_confirmation', result_id::text,
    jsonb_build_object('unitId', p_unit_id, 'state', p_state), p_request_id
  );
  RETURN result_id;
END;
$$;
REVOKE ALL ON FUNCTION public.directory_occupancy_confirm(
  uuid, uuid, text, text, integer, text
) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.directory_occupancy_confirm(
  uuid, uuid, text, text, integer, text
) TO authenticated;

CREATE FUNCTION public.directory_occupancy_get(
  p_society_id uuid,
  p_unit_id uuid
) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  current_record public.directory_occupancy_confirmations;
BEGIN
  IF NOT private.has_role(p_society_id, ARRAY['admin', 'committee']::text[]) THEN
    RAISE EXCEPTION 'Directory occupancy access is not available.'
      USING ERRCODE = '42501';
  END IF;
  SELECT * INTO current_record
  FROM public.directory_occupancy_confirmations
  WHERE society_id = p_society_id
    AND unit_id = p_unit_id
  ORDER BY created_at DESC, id DESC
  LIMIT 1;
  RETURN jsonb_build_object(
    'unitId', p_unit_id,
    'state', CASE
      WHEN current_record.expires_on >= current_date THEN current_record.state
      ELSE NULL
    END,
    'confirmedOn', current_record.confirmed_on,
    'expiresOn', current_record.expires_on,
    'version', COALESCE(current_record.version, 0)
  );
END;
$$;
REVOKE ALL ON FUNCTION public.directory_occupancy_get(uuid, uuid)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.directory_occupancy_get(uuid, uuid)
  TO authenticated;
