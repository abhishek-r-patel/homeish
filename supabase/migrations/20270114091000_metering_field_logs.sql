-- Add assigned field records, evidence and append-only administrative review.

CREATE TABLE public.metering_resource_logs (
  id uuid PRIMARY KEY DEFAULT extensions.gen_random_uuid(),
  society_id uuid NOT NULL,
  resource_id uuid NOT NULL,
  resource_unit text NOT NULL,
  entry_kind text NOT NULL
    CHECK (entry_kind IN (
      'level', 'supply', 'receipt', 'interruption', 'consumption',
      'generation', 'treatment', 'waste'
    )),
  measurement_mode text NOT NULL
    CHECK (measurement_mode IN ('instant', 'interval', 'cumulative', 'event')),
  quantity numeric(14, 3) NOT NULL CHECK (quantity >= 0),
  occurred_at timestamptz NOT NULL,
  local_date date NOT NULL,
  status text NOT NULL DEFAULT 'submitted'
    CHECK (status IN ('submitted', 'confirmed', 'returned', 'superseded')),
  reference text
    CHECK (
      reference IS NULL
      OR (reference = btrim(reference) AND char_length(reference) <= 200)
    ),
  evidence_reference text
    CHECK (
      evidence_reference IS NULL
      OR (
        evidence_reference = btrim(evidence_reference)
        AND char_length(evidence_reference) <= 500
      )
    ),
  reset_reason text
    CHECK (
      reset_reason IS NULL
      OR (reset_reason = btrim(reset_reason) AND char_length(reset_reason) BETWEEN 3 AND 300)
    ),
  source_reading_id uuid,
  supplier_reference text
    CHECK (
      supplier_reference IS NULL
      OR (
        supplier_reference = btrim(supplier_reference)
        AND char_length(supplier_reference) <= 200
      )
    ),
  supersedes_log_id uuid,
  reviewed_at timestamptz,
  reviewed_by uuid REFERENCES public.profiles (id) ON DELETE RESTRICT,
  review_version integer,
  client_request_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  created_by uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  CONSTRAINT metering_resource_logs_resource_fkey
    FOREIGN KEY (society_id, resource_id)
    REFERENCES public.metering_resources (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT metering_resource_logs_reading_fkey
    FOREIGN KEY (society_id, source_reading_id)
    REFERENCES public.metering_readings (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT metering_resource_logs_supersedes_fkey
    FOREIGN KEY (society_id, supersedes_log_id)
    REFERENCES public.metering_resource_logs (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT metering_resource_logs_self_check CHECK (supersedes_log_id IS DISTINCT FROM id),
  CONSTRAINT metering_resource_logs_state_check CHECK (
    (
      status IN ('submitted', 'returned')
      AND reviewed_at IS NULL
      AND reviewed_by IS NULL
      AND review_version IS NULL
    )
    OR (
      status IN ('confirmed', 'superseded')
      AND reviewed_at IS NOT NULL
      AND reviewed_by IS NOT NULL
      AND review_version IS NOT NULL
    )
  ),
  UNIQUE (society_id, id),
  UNIQUE (society_id, created_by, client_request_id)
);

CREATE UNIQUE INDEX metering_resource_logs_source_time_key
  ON public.metering_resource_logs (
    society_id, resource_id, entry_kind, occurred_at
  )
  WHERE status IN ('submitted', 'confirmed');
CREATE UNIQUE INDEX metering_resource_logs_common_reading_key
  ON public.metering_resource_logs (source_reading_id)
  WHERE source_reading_id IS NOT NULL;
CREATE INDEX metering_resource_logs_review_idx
  ON public.metering_resource_logs (
    society_id, status, local_date, occurred_at, resource_id
  );
CREATE INDEX metering_resource_logs_creator_idx
  ON public.metering_resource_logs (society_id, created_by, status, occurred_at DESC);
CREATE INDEX metering_resource_logs_resource_direct_idx
  ON public.metering_resource_logs (society_id, resource_id);
CREATE INDEX metering_resource_logs_reading_direct_idx
  ON public.metering_resource_logs (society_id, source_reading_id);
CREATE INDEX metering_resource_logs_supersedes_direct_idx
  ON public.metering_resource_logs (society_id, supersedes_log_id);
CREATE INDEX metering_resource_logs_created_by_direct_idx
  ON public.metering_resource_logs (created_by);
CREATE INDEX metering_resource_logs_reviewed_by_direct_idx
  ON public.metering_resource_logs (reviewed_by);

CREATE TABLE public.metering_resource_reviews (
  id uuid PRIMARY KEY DEFAULT extensions.gen_random_uuid(),
  society_id uuid NOT NULL,
  log_id uuid NOT NULL,
  decision text NOT NULL CHECK (decision IN ('confirm', 'return', 'supersede')),
  reason text
    CHECK (
      reason IS NULL
      OR (reason = btrim(reason) AND char_length(reason) BETWEEN 3 AND 500)
    ),
  source_version integer NOT NULL,
  actor_id uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  request_id text NOT NULL,
  CONSTRAINT metering_resource_reviews_log_fkey
    FOREIGN KEY (society_id, log_id)
    REFERENCES public.metering_resource_logs (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT metering_resource_reviews_decision_reason_check CHECK (
    decision = 'confirm' OR reason IS NOT NULL
  ),
  UNIQUE (society_id, id),
  UNIQUE (society_id, actor_id, request_id)
);

CREATE INDEX metering_resource_reviews_log_idx
  ON public.metering_resource_reviews (society_id, log_id, created_at);
CREATE INDEX metering_resource_reviews_actor_direct_idx
  ON public.metering_resource_reviews (actor_id);

ALTER TABLE public.metering_resource_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.metering_resource_reviews ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE
  public.metering_resource_logs,
  public.metering_resource_reviews
FROM PUBLIC, anon, authenticated, service_role;
CREATE POLICY metering_resource_logs_no_direct_access
  ON public.metering_resource_logs FOR ALL TO authenticated
  USING (false) WITH CHECK (false);
CREATE POLICY metering_resource_reviews_no_direct_access
  ON public.metering_resource_reviews FOR ALL TO authenticated
  USING (false) WITH CHECK (false);

CREATE TRIGGER metering_resource_logs_no_delete
  BEFORE DELETE ON public.metering_resource_logs
  FOR EACH ROW EXECUTE FUNCTION private.reject_append_only_mutation();
CREATE TRIGGER metering_resource_reviews_no_change
  BEFORE UPDATE OR DELETE ON public.metering_resource_reviews
  FOR EACH ROW EXECUTE FUNCTION private.reject_append_only_mutation();

CREATE FUNCTION private.metering_resource_assigned(p_society_id uuid, p_resource_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.metering_resource_assignments AS assignment
    WHERE assignment.society_id = p_society_id
      AND assignment.resource_id = p_resource_id
      AND assignment.assignee_id = auth.uid()
      AND assignment.active
      AND EXISTS (
        SELECT 1
        FROM public.memberships AS membership
        WHERE membership.society_id = assignment.society_id
          AND membership.user_id = assignment.assignee_id
          AND membership.status = 'active'
          AND assignment.scope_role = ANY(membership.roles)
      )
  )
$$;
REVOKE ALL ON FUNCTION private.metering_resource_assigned(uuid, uuid)
  FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION public.metering_resource_log_save(
  p_society_id uuid,
  p_resource_id uuid,
  p_entry_kind text,
  p_measurement_mode text,
  p_quantity numeric,
  p_occurred_at timestamptz,
  p_reference text,
  p_evidence_reference text,
  p_reset_reason text,
  p_source_reading_id uuid,
  p_supplier_reference text,
  p_supersedes_log_id uuid,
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
  is_admin boolean;
  role_name text;
  prior public.metering_resource_logs;
BEGIN
  PERFORM private.metering_write_begin(
    p_society_id, ARRAY['admin', 'guard', 'hk_supervisor']::text[]
  );
  is_admin := private.has_role(p_society_id, ARRAY['admin']::text[]);
  IF NOT is_admin AND NOT private.metering_resource_assigned(
    p_society_id, p_resource_id
  ) THEN
    RAISE EXCEPTION 'This resource is not assigned to you.' USING ERRCODE = '42501';
  END IF;
  IF NOT is_admin AND NULLIF(btrim(COALESCE(p_evidence_reference, '')), '') IS NULL THEN
    RAISE EXCEPTION 'Field submissions need evidence.' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO resource
  FROM public.metering_resources
  WHERE society_id = p_society_id AND id = p_resource_id AND active
  FOR KEY SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Choose an active resource.' USING ERRCODE = '22023';
  END IF;
  IF p_quantity IS NULL OR p_quantity < 0
    OR p_occurred_at IS NULL
    OR p_occurred_at > clock_timestamp()
    OR p_occurred_at < clock_timestamp() - interval '5 years'
  THEN
    RAISE EXCEPTION 'Enter a nonnegative quantity and valid local time.'
      USING ERRCODE = '22023';
  END IF;
  IF p_source_reading_id IS NOT NULL THEN
    IF NOT EXISTS (
      SELECT 1
      FROM public.metering_readings AS reading
      JOIN public.metering_meters AS meter
        ON meter.society_id = reading.society_id AND meter.id = reading.meter_id
      WHERE reading.society_id = p_society_id
        AND reading.id = p_source_reading_id
        AND reading.status = 'approved'
        AND meter.scope = 'common'
    ) THEN
      RAISE EXCEPTION 'Link only an approved common reading.'
        USING ERRCODE = '22023';
    END IF;
  END IF;
  IF p_supersedes_log_id IS NOT NULL THEN
    SELECT * INTO prior
    FROM public.metering_resource_logs
    WHERE society_id = p_society_id
      AND id = p_supersedes_log_id
      AND resource_id = p_resource_id
      AND status IN ('returned', 'confirmed')
    FOR UPDATE;
    IF NOT FOUND OR prior.created_by <> auth.uid() AND NOT is_admin THEN
      RAISE EXCEPTION 'Choose an available prior submission to correct.'
        USING ERRCODE = '42501';
    END IF;
  END IF;
  INSERT INTO public.metering_resource_logs (
    society_id, resource_id, resource_unit, entry_kind, measurement_mode,
    quantity, occurred_at, local_date, status, reference,
    evidence_reference, reset_reason, source_reading_id, supplier_reference,
    supersedes_log_id, reviewed_at, reviewed_by, review_version,
    client_request_id, created_by
  ) VALUES (
    p_society_id, p_resource_id, resource.unit, p_entry_kind,
    p_measurement_mode, p_quantity, p_occurred_at,
    (p_occurred_at AT TIME ZONE (
      SELECT timezone FROM public.societies WHERE id = p_society_id
    ))::date,
    CASE WHEN is_admin THEN 'confirmed' ELSE 'submitted' END,
    NULLIF(btrim(p_reference), ''), NULLIF(btrim(p_evidence_reference), ''),
    NULLIF(btrim(p_reset_reason), ''), p_source_reading_id,
    NULLIF(btrim(p_supplier_reference), ''), p_supersedes_log_id,
    CASE WHEN is_admin THEN clock_timestamp() END,
    CASE WHEN is_admin THEN auth.uid() END,
    CASE WHEN is_admin THEN 1 END,
    p_client_request_id, auth.uid()
  )
  ON CONFLICT (society_id, created_by, client_request_id) DO NOTHING
  RETURNING id INTO result_id;
  IF result_id IS NULL THEN
    SELECT id INTO result_id
    FROM public.metering_resource_logs
    WHERE society_id = p_society_id
      AND created_by = auth.uid()
      AND client_request_id = p_client_request_id;
    RETURN result_id;
  END IF;
  IF prior.id IS NOT NULL THEN
    UPDATE public.metering_resource_logs
    SET status = 'superseded', reviewed_at = clock_timestamp(),
        reviewed_by = auth.uid(), review_version = COALESCE(review_version, 0) + 1
    WHERE id = prior.id AND society_id = p_society_id;
    INSERT INTO public.metering_resource_reviews (
      society_id, log_id, decision, reason, source_version, actor_id, request_id
    ) VALUES (
      p_society_id, prior.id, 'supersede',
      'Corrected by a new dated resource submission.',
      COALESCE(prior.review_version, 0), auth.uid(), p_request_id
    );
  END IF;
  role_name := CASE
    WHEN is_admin THEN 'admin'
    WHEN private.has_role(p_society_id, ARRAY['guard']::text[]) THEN 'guard'
    ELSE 'hk_supervisor'
  END;
  INSERT INTO public.audit_logs (
    society_id, actor_id, actor_role, action, entity_type, entity_id,
    "after", request_id
  ) VALUES (
    p_society_id, auth.uid(), role_name, 'metering.resource_log.save',
    'metering_resource_log', result_id::text,
    jsonb_build_object(
      'resource_id', p_resource_id,
      'entry_kind', p_entry_kind,
      'quantity', p_quantity,
      'status', CASE WHEN is_admin THEN 'confirmed' ELSE 'submitted' END
    ),
    p_request_id
  );
  RETURN result_id;
END;
$$;

REVOKE ALL ON FUNCTION public.metering_resource_log_save(
  uuid, uuid, text, text, numeric, timestamptz, text, text, text,
  uuid, text, uuid, uuid, text
) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.metering_resource_log_save(
  uuid, uuid, text, text, numeric, timestamptz, text, text, text,
  uuid, text, uuid, uuid, text
) TO authenticated;

CREATE FUNCTION public.metering_resource_log_review(
  p_society_id uuid,
  p_log_id uuid,
  p_decision text,
  p_reason text,
  p_expected_version integer,
  p_request_id text
) RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  log_row public.metering_resource_logs;
  next_version integer;
BEGIN
  PERFORM private.metering_write_begin(p_society_id, ARRAY['admin']::text[]);
  IF EXISTS (
    SELECT 1
    FROM public.metering_resource_reviews
    WHERE society_id = p_society_id
      AND actor_id = auth.uid()
      AND request_id = p_request_id
  ) THEN
    RETURN;
  END IF;
  IF p_decision NOT IN ('confirm', 'return')
    OR p_decision = 'return' AND (
      p_reason IS NULL OR char_length(btrim(p_reason)) BETWEEN 1 AND 2
    )
  THEN
    RAISE EXCEPTION 'Choose a review and give a reason for a return.'
      USING ERRCODE = '22023';
  END IF;
  SELECT * INTO log_row
  FROM public.metering_resource_logs
  WHERE society_id = p_society_id AND id = p_log_id
  FOR UPDATE;
  IF NOT FOUND OR log_row.status <> 'submitted'
    OR COALESCE(log_row.review_version, 0) IS DISTINCT FROM p_expected_version
  THEN
    RAISE EXCEPTION 'Submission changed. Refresh and retry.' USING ERRCODE = '40001';
  END IF;
  next_version := COALESCE(log_row.review_version, 0) + 1;
  UPDATE public.metering_resource_logs
  SET
    status = CASE p_decision WHEN 'confirm' THEN 'confirmed' ELSE 'returned' END,
    reviewed_at = clock_timestamp(),
    reviewed_by = auth.uid(),
    review_version = next_version
  WHERE society_id = p_society_id AND id = p_log_id;
  INSERT INTO public.metering_resource_reviews (
    society_id, log_id, decision, reason, source_version, actor_id, request_id
  ) VALUES (
    p_society_id, p_log_id, p_decision, NULLIF(btrim(p_reason), ''),
    COALESCE(log_row.review_version, 0), auth.uid(), p_request_id
  );
  INSERT INTO public.audit_logs (
    society_id, actor_id, actor_role, action, entity_type, entity_id,
    "after", request_id
  ) VALUES (
    p_society_id, auth.uid(), 'admin', 'metering.resource_log.review',
    'metering_resource_log', p_log_id::text,
    jsonb_build_object('decision', p_decision), p_request_id
  );
END;
$$;

REVOKE ALL ON FUNCTION public.metering_resource_log_review(
  uuid, uuid, text, text, integer, text
) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.metering_resource_log_review(
  uuid, uuid, text, text, integer, text
) TO authenticated;

CREATE FUNCTION public.metering_resource_logs_get(
  p_society_id uuid
) RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  is_admin boolean := private.has_role(p_society_id, ARRAY['admin']::text[]);
  is_committee boolean := private.has_role(p_society_id, ARRAY['committee']::text[]);
BEGIN
  PERFORM private.metering_authorize(
    p_society_id,
    ARRAY['admin', 'committee', 'guard', 'hk_supervisor']::text[],
    false
  );
  RETURN jsonb_build_object(
    'can_review', is_admin,
    'logs', COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object(
          'id', log.id,
          'resource_id', log.resource_id,
          'resource_label', resource.label,
          'site', resource.site,
          'resource_unit', log.resource_unit,
          'entry_kind', log.entry_kind,
          'measurement_mode', log.measurement_mode,
          'quantity', log.quantity::text,
          'occurred_at', log.occurred_at,
          'local_date', log.local_date,
          'status', log.status,
          'reference', log.reference,
          'evidence_reference', log.evidence_reference,
          'reset_reason', log.reset_reason,
          'source_reading_id', log.source_reading_id,
          'supplier_reference', log.supplier_reference,
          'supersedes_log_id', log.supersedes_log_id,
          'review_version', COALESCE(log.review_version, 0),
          'created_by', log.created_by,
          'created_at', log.created_at
        )
        ORDER BY log.occurred_at DESC, log.created_at DESC
      )
      FROM public.metering_resource_logs AS log
      JOIN public.metering_resources AS resource
        ON resource.society_id = log.society_id
        AND resource.id = log.resource_id
      WHERE log.society_id = p_society_id
        AND (
          (is_admin AND log.status IN ('submitted', 'confirmed', 'returned', 'superseded'))
          OR (is_committee AND log.status = 'confirmed')
          OR (
            NOT is_admin AND NOT is_committee
            AND private.metering_resource_assigned(p_society_id, log.resource_id)
            AND (log.created_by = auth.uid() OR log.status = 'confirmed')
          )
        )
    ), '[]'::jsonb)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.metering_resource_logs_get(uuid)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.metering_resource_logs_get(uuid)
  TO authenticated;
