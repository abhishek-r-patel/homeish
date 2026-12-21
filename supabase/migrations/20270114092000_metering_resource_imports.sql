-- Store bounded import metadata, not the original CSV, and save reviewed rows atomically.

CREATE TABLE public.metering_resource_imports (
  id uuid PRIMARY KEY DEFAULT extensions.gen_random_uuid(),
  society_id uuid NOT NULL REFERENCES public.societies (id) ON DELETE RESTRICT,
  row_count integer NOT NULL CHECK (row_count BETWEEN 1 AND 500),
  previewed_at timestamptz NOT NULL,
  confirmed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  confirmed_by uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  client_request_id uuid NOT NULL,
  request_id text NOT NULL
    CHECK (char_length(request_id) BETWEEN 1 AND 128),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (society_id, id),
  UNIQUE (society_id, confirmed_by, client_request_id)
);

CREATE INDEX metering_resource_imports_society_idx
  ON public.metering_resource_imports (society_id, confirmed_at DESC);
CREATE INDEX metering_resource_imports_confirmed_by_idx
  ON public.metering_resource_imports (confirmed_by);

ALTER TABLE public.metering_resource_logs
  ADD COLUMN import_id uuid,
  ADD CONSTRAINT metering_resource_logs_import_fkey
    FOREIGN KEY (society_id, import_id)
    REFERENCES public.metering_resource_imports (society_id, id)
    ON DELETE RESTRICT;
CREATE INDEX metering_resource_logs_import_idx
  ON public.metering_resource_logs (society_id, import_id);

ALTER TABLE public.metering_resource_imports ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.metering_resource_imports
  FROM PUBLIC, anon, authenticated, service_role;
CREATE POLICY metering_resource_imports_no_direct_access
  ON public.metering_resource_imports FOR ALL TO authenticated
  USING (false) WITH CHECK (false);
CREATE TRIGGER metering_resource_imports_no_change
  BEFORE UPDATE OR DELETE ON public.metering_resource_imports
  FOR EACH ROW EXECUTE FUNCTION private.reject_append_only_mutation();

CREATE FUNCTION public.metering_resource_import_confirm(
  p_society_id uuid,
  p_rows jsonb,
  p_previewed_at timestamptz,
  p_client_request_id uuid,
  p_request_id text
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  import_id uuid;
  row_count integer;
  row_value jsonb;
  row_number integer;
  existing_row_count integer;
  resource public.metering_resources;
  quantity numeric(14, 3);
  occurred_at timestamptz;
  entry_kind text;
  measurement_mode text;
  unit text;
BEGIN
  PERFORM private.metering_write_begin(p_society_id, ARRAY['admin']::text[]);
  row_count := CASE WHEN jsonb_typeof(p_rows) = 'array' THEN jsonb_array_length(p_rows) END;
  IF row_count IS NULL OR row_count < 1 OR row_count > 500 THEN
    RAISE EXCEPTION 'Preview 1 to 500 current resource rows before confirming.'
      USING ERRCODE = '22023';
  END IF;
  SELECT existing.id, existing.row_count INTO import_id, existing_row_count
  FROM public.metering_resource_imports AS existing
  WHERE existing.society_id = p_society_id
    AND existing.confirmed_by = auth.uid()
    AND existing.client_request_id = p_client_request_id;
  IF FOUND THEN
    RETURN jsonb_build_object(
      'import_id', import_id,
      'committed_count', existing_row_count
    );
  END IF;
  IF p_previewed_at IS NULL
    OR p_previewed_at > clock_timestamp()
    OR p_previewed_at < clock_timestamp() - interval '30 minutes'
  THEN
    RAISE EXCEPTION 'Preview changed. Refresh the current resource rows and retry.'
      USING ERRCODE = '22023';
  END IF;
  INSERT INTO public.metering_resource_imports (
    society_id, row_count, previewed_at, confirmed_by,
    client_request_id, request_id
  ) VALUES (
    p_society_id, row_count, p_previewed_at, auth.uid(),
    p_client_request_id, p_request_id
  )
  RETURNING id INTO import_id;

  row_number := 0;
  FOR row_value IN SELECT value FROM jsonb_array_elements(p_rows)
  LOOP
    row_number := row_number + 1;
    IF jsonb_typeof(row_value) <> 'object'
      OR row_value ->> 'resourceId' IS NULL
      OR (row_value ->> 'resourceId') !~ '^[0-9a-f-]{36}$'
      OR row_value ->> 'quantity' IS NULL
      OR row_value ->> 'occurredAt' IS NULL
    THEN
      RAISE EXCEPTION 'Row % is incomplete. Nothing was saved.', row_number
        USING ERRCODE = '22023';
    END IF;
    SELECT * INTO resource
    FROM public.metering_resources
    WHERE society_id = p_society_id
      AND id = (row_value ->> 'resourceId')::uuid
      AND active
    FOR KEY SHARE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Row % uses an unavailable resource. Nothing was saved.', row_number
        USING ERRCODE = '22023';
    END IF;
    BEGIN
      quantity := (row_value ->> 'quantity')::numeric(14, 3);
      occurred_at := (row_value ->> 'occurredAt')::timestamptz;
    EXCEPTION WHEN invalid_text_representation OR numeric_value_out_of_range THEN
      RAISE EXCEPTION 'Row % has an invalid quantity or time. Nothing was saved.', row_number
        USING ERRCODE = '22023';
    END;
    entry_kind := row_value ->> 'entryKind';
    measurement_mode := COALESCE(row_value ->> 'measurementMode', 'interval');
    unit := lower(btrim(COALESCE(row_value ->> 'unit', '')));
    IF quantity < 0 OR occurred_at > clock_timestamp()
      OR occurred_at < clock_timestamp() - interval '5 years'
      OR entry_kind IS NULL
      OR entry_kind NOT IN (
        'level', 'supply', 'receipt', 'interruption', 'consumption',
        'generation', 'treatment', 'waste'
      )
      OR measurement_mode NOT IN ('instant', 'interval', 'cumulative', 'event')
      OR unit <> resource.unit
    THEN
      RAISE EXCEPTION 'Row % has an invalid kind, mode, date, quantity or unit. Nothing was saved.', row_number
        USING ERRCODE = '22023';
    END IF;
    INSERT INTO public.metering_resource_logs (
      society_id, resource_id, import_id, resource_unit, entry_kind,
      measurement_mode, quantity, occurred_at, local_date, status,
      reference, evidence_reference, reset_reason, supplier_reference,
      reviewed_at, reviewed_by, review_version, client_request_id, created_by
    ) VALUES (
      p_society_id, resource.id, import_id, resource.unit, entry_kind,
      measurement_mode, quantity, occurred_at,
      (occurred_at AT TIME ZONE (
        SELECT timezone FROM public.societies WHERE id = p_society_id
      ))::date,
      'confirmed', NULLIF(btrim(row_value ->> 'reference'), ''),
      NULLIF(btrim(row_value ->> 'evidenceReference'), ''),
      NULLIF(btrim(row_value ->> 'resetReason'), ''),
      NULLIF(btrim(row_value ->> 'supplierReference'), ''),
      clock_timestamp(), auth.uid(), 1, extensions.gen_random_uuid(), auth.uid()
    );
  END LOOP;
  INSERT INTO public.audit_logs (
    society_id, actor_id, actor_role, action, entity_type, entity_id,
    "after", request_id
  ) VALUES (
    p_society_id, auth.uid(), 'admin', 'metering.resource_import.confirm',
    'metering_resource_import', import_id::text,
    jsonb_build_object('row_count', row_count), p_request_id
  );
  RETURN jsonb_build_object('import_id', import_id, 'committed_count', row_count);
EXCEPTION
  WHEN unique_violation THEN
    RAISE EXCEPTION 'A live duplicate reading conflicts with this import. Nothing was saved.'
      USING ERRCODE = '23505';
END;
$$;

REVOKE ALL ON FUNCTION public.metering_resource_import_confirm(
  uuid, jsonb, timestamptz, uuid, text
) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.metering_resource_import_confirm(
  uuid, jsonb, timestamptz, uuid, text
) TO authenticated;
