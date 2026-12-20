-- Store aggregate private-storage capacity and dated counts without file names or contents.

CREATE TABLE public.storage_capacity_reviews (
  id uuid PRIMARY KEY DEFAULT extensions.gen_random_uuid(),
  society_id uuid REFERENCES public.societies (id) ON DELETE RESTRICT,
  capacity_bytes bigint NOT NULL CHECK (capacity_bytes > 0),
  reviewed_on date NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  created_by uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  request_id text NOT NULL CHECK (char_length(request_id) BETWEEN 1 AND 128)
);
CREATE INDEX storage_capacity_reviews_date_idx
  ON public.storage_capacity_reviews (
    society_id, reviewed_on DESC, created_at DESC
  );
CREATE INDEX storage_capacity_reviews_created_by_idx
  ON public.storage_capacity_reviews (created_by);

CREATE TABLE public.society_storage_snapshots (
  id uuid PRIMARY KEY DEFAULT extensions.gen_random_uuid(),
  society_id uuid NOT NULL REFERENCES public.societies (id) ON DELETE RESTRICT,
  bucket text NOT NULL CHECK (char_length(bucket) BETWEEN 1 AND 120),
  category text NOT NULL
    CHECK (category IN (
      'visitor', 'delivery', 'request', 'tenancy', 'parking', 'patrol',
      'metering', 'vendor', 'document', 'community', 'unknown'
    )),
  object_count bigint NOT NULL CHECK (object_count >= 0),
  size_bytes bigint NOT NULL CHECK (size_bytes >= 0),
  missing_reference_count bigint NOT NULL CHECK (missing_reference_count >= 0),
  measured_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  measured_on date NOT NULL,
  UNIQUE (society_id, bucket, category, measured_on)
);
CREATE INDEX society_storage_snapshots_society_idx
  ON public.society_storage_snapshots (
    society_id, measured_on DESC, category, bucket
  );

ALTER TABLE public.storage_capacity_reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.society_storage_snapshots ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE
  public.storage_capacity_reviews,
  public.society_storage_snapshots
FROM PUBLIC, anon, authenticated, service_role;
CREATE POLICY storage_capacity_reviews_no_direct_access
  ON public.storage_capacity_reviews FOR ALL TO authenticated USING (false) WITH CHECK (false);
CREATE POLICY society_storage_snapshots_no_direct_access
  ON public.society_storage_snapshots FOR ALL TO authenticated USING (false) WITH CHECK (false);
CREATE TRIGGER storage_capacity_reviews_no_change
  BEFORE UPDATE OR DELETE ON public.storage_capacity_reviews
  FOR EACH ROW EXECUTE FUNCTION private.reject_append_only_mutation();
CREATE TRIGGER society_storage_snapshots_no_change
  BEFORE UPDATE OR DELETE ON public.society_storage_snapshots
  FOR EACH ROW EXECUTE FUNCTION private.reject_append_only_mutation();

CREATE FUNCTION private.storage_bucket_category(p_bucket text)
RETURNS text LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT CASE p_bucket
    WHEN 'visitor-photos' THEN 'visitor'
    WHEN 'delivery-photos' THEN 'delivery'
    WHEN 'request-files' THEN 'request'
    WHEN 'tenancy-files' THEN 'tenancy'
    WHEN 'parking-photos' THEN 'parking'
    WHEN 'patrol-photos' THEN 'patrol'
    WHEN 'metering-photos' THEN 'metering'
    WHEN 'vendor-files' THEN 'vendor'
    WHEN 'document-files' THEN 'document'
    WHEN 'community-photos' THEN 'community'
    ELSE 'unknown'
  END
$$;
REVOKE ALL ON FUNCTION private.storage_bucket_category(text)
  FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION public.storage_capacity_set(
  p_capacity_bytes bigint,
  p_reviewed_on date,
  p_request_id text
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  result_id uuid;
BEGIN
  IF NOT private.is_developer() OR auth.role() IS DISTINCT FROM 'authenticated'
    OR p_capacity_bytes IS NULL OR p_capacity_bytes <= 0
    OR p_reviewed_on IS NULL OR p_reviewed_on > current_date
  THEN
    RAISE EXCEPTION 'Developer capacity access is not available.'
      USING ERRCODE = '42501';
  END IF;
  INSERT INTO public.storage_capacity_reviews (
    capacity_bytes, reviewed_on, created_by, request_id
  ) VALUES (p_capacity_bytes, p_reviewed_on, auth.uid(), p_request_id)
  RETURNING id INTO result_id;
  INSERT INTO public.audit_logs (
    society_id, actor_id, actor_role, action, entity_type, entity_id,
    "after", request_id
  ) SELECT
    society.id, auth.uid(), 'developer', 'storage.capacity.set',
    'storage_capacity_review', result_id::text,
    jsonb_build_object(
      'capacity_bytes', p_capacity_bytes,
      'reviewed_on', p_reviewed_on
    ),
    p_request_id
  FROM public.societies AS society
  WHERE society.status <> 'archived';
  RETURN result_id;
END;
$$;
REVOKE ALL ON FUNCTION public.storage_capacity_set(bigint, date, text)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.storage_capacity_set(bigint, date, text)
  TO authenticated;

CREATE FUNCTION public.storage_snapshot_run(
  p_measured_on date
) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  inserted integer;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'Service role is required.' USING ERRCODE = '42501';
  END IF;
  INSERT INTO public.society_storage_snapshots (
    society_id, bucket, category, object_count, size_bytes,
    missing_reference_count, measured_on
  )
  SELECT
    split_part(object.name, '/', 1)::uuid,
    object.bucket_id,
    private.storage_bucket_category(object.bucket_id),
    count(*),
    COALESCE(sum(
      CASE
        WHEN (object.metadata ->> 'size') ~ '^[0-9]+$'
          THEN (object.metadata ->> 'size')::bigint
        ELSE 0
      END
    ), 0),
    count(*) FILTER (
      WHERE private.storage_bucket_category(object.bucket_id) = 'unknown'
    ),
    p_measured_on
  FROM storage.objects AS object
  JOIN public.societies AS society
    ON society.id::text = split_part(object.name, '/', 1)
  GROUP BY 1, 2, 3
  ON CONFLICT (society_id, bucket, category, measured_on)
  DO UPDATE SET
    object_count = excluded.object_count,
    size_bytes = excluded.size_bytes,
    missing_reference_count = excluded.missing_reference_count,
    measured_at = clock_timestamp();
  GET DIAGNOSTICS inserted = ROW_COUNT;
  RETURN inserted;
END;
$$;
REVOKE ALL ON FUNCTION public.storage_snapshot_run(date)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.storage_snapshot_run(date) TO service_role;

CREATE FUNCTION public.storage_summary_get(
  p_society_id uuid
) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  is_developer boolean := private.is_developer();
BEGIN
  IF is_developer THEN
    IF p_society_id IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM public.societies WHERE id = p_society_id
    ) THEN
      RAISE EXCEPTION 'Society not found.' USING ERRCODE = 'P0002';
    END IF;
  ELSIF NOT private.has_role(p_society_id, ARRAY['admin']::text[]) THEN
    RAISE EXCEPTION 'Storage summary access is not available.'
      USING ERRCODE = '42501';
  END IF;
  RETURN jsonb_build_object(
    'society_id', p_society_id,
    'capacity_bytes', CASE WHEN is_developer THEN (
      SELECT capacity_bytes::text
      FROM public.storage_capacity_reviews
      ORDER BY reviewed_on DESC, created_at DESC
      LIMIT 1
    ) END,
    'capacity_reviewed_on', CASE WHEN is_developer THEN (
      SELECT reviewed_on
      FROM public.storage_capacity_reviews
      ORDER BY reviewed_on DESC, created_at DESC
      LIMIT 1
    ) END,
    'unknown_ownership_count', CASE WHEN is_developer AND p_society_id IS NULL
      THEN (
        SELECT count(*)
        FROM storage.objects AS object
        LEFT JOIN public.societies AS society
          ON society.id::text = split_part(object.name, '/', 1)
        WHERE society.id IS NULL
      )
      ELSE 0
    END,
    'snapshots', COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object(
          'society_id', snapshot.society_id,
          'bucket', snapshot.bucket,
          'category', snapshot.category,
          'object_count', snapshot.object_count,
          'size_bytes', snapshot.size_bytes::text,
          'missing_reference_count', snapshot.missing_reference_count,
          'measured_on', snapshot.measured_on
        )
        ORDER BY snapshot.society_id, snapshot.category, snapshot.bucket
      )
      FROM public.society_storage_snapshots AS snapshot
      WHERE (p_society_id IS NULL OR snapshot.society_id = p_society_id)
        AND snapshot.measured_on = (
          SELECT max(latest.measured_on)
          FROM public.society_storage_snapshots AS latest
          WHERE latest.society_id = snapshot.society_id
        )
    ), '[]'::jsonb)
  );
END;
$$;
REVOKE ALL ON FUNCTION public.storage_summary_get(uuid)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.storage_summary_get(uuid) TO authenticated;
