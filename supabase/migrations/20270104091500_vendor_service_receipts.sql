-- P74.3: service evidence requires a different active admin to accept or reject it.
CREATE TABLE public.vendor_service_receipt_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  society_id uuid NOT NULL REFERENCES public.societies (id) ON DELETE RESTRICT,
  line_id uuid NOT NULL,
  submitted_thousandths integer NOT NULL CHECK (submitted_thousandths > 0),
  evidence_reference text NOT NULL,
  summary text NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (
    status IN ('pending', 'accepted', 'rejected')
  ),
  submitted_at timestamptz NOT NULL DEFAULT now(),
  submitted_by uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  reviewed_at timestamptz,
  reviewed_by uuid REFERENCES public.profiles (id) ON DELETE RESTRICT,
  review_reason text,
  client_request_id uuid NOT NULL,
  CONSTRAINT vendor_service_receipt_events_line_same_society_fkey
    FOREIGN KEY (society_id, line_id)
    REFERENCES public.vendor_order_lines (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT vendor_service_receipt_events_actor_request_key
    UNIQUE (society_id, submitted_by, client_request_id),
  CONSTRAINT vendor_service_receipt_events_society_id_id_key
    UNIQUE (society_id, id),
  CONSTRAINT vendor_service_receipt_events_evidence_check CHECK (
    evidence_reference = btrim(evidence_reference)
    AND char_length(evidence_reference) BETWEEN 1 AND 200
    AND summary = btrim(summary)
    AND char_length(summary) BETWEEN 1 AND 1000
  ),
  CONSTRAINT vendor_service_receipt_events_review_check CHECK (
    (
      status = 'pending'
      AND reviewed_at IS NULL
      AND reviewed_by IS NULL
      AND review_reason IS NULL
    )
    OR (
      status IN ('accepted', 'rejected')
      AND reviewed_at IS NOT NULL
      AND reviewed_by IS NOT NULL
      AND (
        status = 'accepted'
        OR (
          review_reason IS NOT NULL
          AND review_reason = btrim(review_reason)
          AND char_length(review_reason) BETWEEN 5 AND 500
        )
      )
    )
  )
);

CREATE INDEX vendor_service_receipt_events_line_idx
  ON public.vendor_service_receipt_events (
    society_id, line_id, status, submitted_at, id
  );
CREATE INDEX vendor_service_receipt_events_submitter_idx
  ON public.vendor_service_receipt_events (submitted_by);
CREATE INDEX vendor_service_receipt_events_reviewer_idx
  ON public.vendor_service_receipt_events (reviewed_by)
  WHERE reviewed_by IS NOT NULL;

ALTER TABLE public.vendor_service_receipt_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.vendor_service_receipt_events
  FROM PUBLIC, anon, authenticated, service_role;
CREATE POLICY vendor_service_receipt_events_no_direct_access
  ON public.vendor_service_receipt_events
  FOR ALL TO authenticated USING (false) WITH CHECK (false);

CREATE FUNCTION public.vendor_service_receipt_submit(
  p_society_id uuid,
  p_line_id uuid,
  p_submitted_thousandths integer,
  p_evidence_reference text,
  p_summary text,
  p_client_request_id uuid,
  p_request_id text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  line_row public.vendor_order_lines;
  line_set public.vendor_order_line_sets;
  existing public.vendor_service_receipt_events;
  event_row public.vendor_service_receipt_events;
BEGIN
  PERFORM private.vendor_write_begin(p_society_id, ARRAY['admin']);
  SELECT * INTO existing
  FROM public.vendor_service_receipt_events
  WHERE society_id = p_society_id
    AND submitted_by = auth.uid()
    AND client_request_id = p_client_request_id;
  IF FOUND THEN
    IF ROW(
      existing.line_id, existing.submitted_thousandths,
      existing.evidence_reference, existing.summary
    ) IS DISTINCT FROM ROW(
      p_line_id, p_submitted_thousandths, btrim(p_evidence_reference),
      btrim(p_summary)
    ) THEN
      RAISE EXCEPTION 'This retry key belongs to another service submission.'
        USING ERRCODE = '23505';
    END IF;
    RETURN to_jsonb(existing);
  END IF;
  IF p_submitted_thousandths IS NULL
    OR p_submitted_thousandths <= 0
    OR p_evidence_reference IS NULL
    OR char_length(btrim(p_evidence_reference)) NOT BETWEEN 1 AND 200
    OR p_summary IS NULL
    OR char_length(btrim(p_summary)) NOT BETWEEN 1 AND 1000
    OR p_client_request_id IS NULL
  THEN
    RAISE EXCEPTION 'Add a positive quantity, evidence reference and summary.'
      USING ERRCODE = '22023';
  END IF;
  SELECT * INTO line_row
  FROM public.vendor_order_lines
  WHERE society_id = p_society_id AND id = p_line_id
  FOR UPDATE;
  IF NOT FOUND OR line_row.kind <> 'service' THEN
    RAISE EXCEPTION 'Choose a confirmed service order line.'
      USING ERRCODE = '23505', HINT = 'invalid_state';
  END IF;
  SELECT * INTO line_set
  FROM public.vendor_order_line_sets
  WHERE society_id = p_society_id
    AND id = line_row.line_set_id;
  IF line_set.state <> 'confirmed' THEN
    RAISE EXCEPTION 'Confirm order lines before submitting service evidence.'
      USING ERRCODE = '23505', HINT = 'invalid_state';
  END IF;
  INSERT INTO public.vendor_service_receipt_events (
    society_id, line_id, submitted_thousandths, evidence_reference,
    summary, submitted_by, client_request_id
  )
  VALUES (
    p_society_id, p_line_id, p_submitted_thousandths,
    btrim(p_evidence_reference), btrim(p_summary),
    auth.uid(), p_client_request_id
  )
  RETURNING * INTO event_row;
  INSERT INTO public.audit_logs (
    society_id, actor_id, actor_role, action, entity_type, entity_id,
    "after", request_id
  )
  VALUES (
    p_society_id, auth.uid(), 'admin', 'vendor.service_receipt_submit',
    'vendor_service_receipt_event', event_row.id::text,
    pg_catalog.jsonb_build_object(
      'line_id', p_line_id,
      'submitted_thousandths', p_submitted_thousandths
    ),
    p_request_id
  );
  RETURN to_jsonb(event_row);
END;
$$;

REVOKE ALL ON FUNCTION public.vendor_service_receipt_submit(
  uuid, uuid, integer, text, text, uuid, text
) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.vendor_service_receipt_submit(
  uuid, uuid, integer, text, text, uuid, text
) TO authenticated;

CREATE FUNCTION public.vendor_service_receipt_review(
  p_society_id uuid,
  p_event_id uuid,
  p_decision text,
  p_reason text,
  p_request_id text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  event_row public.vendor_service_receipt_events;
  line_row public.vendor_order_lines;
BEGIN
  PERFORM private.vendor_write_begin(p_society_id, ARRAY['admin']);
  SELECT * INTO event_row
  FROM public.vendor_service_receipt_events
  WHERE society_id = p_society_id AND id = p_event_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Service submission not found.' USING ERRCODE = 'P0002';
  END IF;
  IF event_row.status <> 'pending' THEN
    RAISE EXCEPTION 'The service evidence has already been reviewed.'
      USING ERRCODE = '23505', HINT = 'invalid_state';
  END IF;
  IF event_row.submitted_by = auth.uid() THEN
    RAISE EXCEPTION 'A different administrator must review this evidence.'
      USING ERRCODE = '42501';
  END IF;
  IF p_decision NOT IN ('accepted', 'rejected')
    OR (
      p_decision = 'rejected'
      AND (
        p_reason IS NULL
        OR char_length(btrim(p_reason)) NOT BETWEEN 5 AND 500
      )
    )
  THEN
    RAISE EXCEPTION 'Choose accept or reject; a rejection needs a reason.'
      USING ERRCODE = '22023';
  END IF;
  SELECT * INTO line_row
  FROM public.vendor_order_lines
  WHERE society_id = p_society_id AND id = event_row.line_id;
  UPDATE public.vendor_service_receipt_events
  SET status = p_decision,
      reviewed_at = clock_timestamp(),
      reviewed_by = auth.uid(),
      review_reason = NULLIF(btrim(p_reason), '')
  WHERE id = event_row.id
  RETURNING * INTO event_row;
  INSERT INTO public.audit_logs (
    society_id, actor_id, actor_role, action, entity_type, entity_id,
    "after", reason, request_id
  )
  VALUES (
    p_society_id, auth.uid(), 'admin', 'vendor.service_receipt_review',
    'vendor_service_receipt_event', event_row.id::text,
    pg_catalog.jsonb_build_object(
      'decision', p_decision,
      'line_id', event_row.line_id,
      'quantity_thousandths', event_row.submitted_thousandths
    ),
    NULLIF(btrim(p_reason), ''), p_request_id
  );
  RETURN to_jsonb(event_row);
END;
$$;

REVOKE ALL ON FUNCTION public.vendor_service_receipt_review(
  uuid, uuid, text, text, text
) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.vendor_service_receipt_review(
  uuid, uuid, text, text, text
) TO authenticated;

CREATE FUNCTION public.vendor_service_receipt_line_get(
  p_society_id uuid,
  p_line_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  line_row public.vendor_order_lines;
BEGIN
  PERFORM private.vendor_authorize(
    p_society_id, ARRAY['admin', 'committee']::text[], false
  );
  SELECT * INTO line_row
  FROM public.vendor_order_lines
  WHERE society_id = p_society_id AND id = p_line_id;
  IF NOT FOUND OR line_row.kind <> 'service' THEN
    RAISE EXCEPTION 'Service order line not found.' USING ERRCODE = 'P0002';
  END IF;
  RETURN pg_catalog.jsonb_build_object(
    'ordered_thousandths', line_row.quantity_thousandths,
    'accepted_thousandths', COALESCE((
      SELECT sum(event.submitted_thousandths)
      FROM public.vendor_service_receipt_events AS event
      WHERE event.society_id = p_society_id
        AND event.line_id = p_line_id
        AND event.status = 'accepted'
    ), 0),
    'pending_thousandths', COALESCE((
      SELECT sum(event.submitted_thousandths)
      FROM public.vendor_service_receipt_events AS event
      WHERE event.society_id = p_society_id
        AND event.line_id = p_line_id
        AND event.status = 'pending'
    ), 0),
    'rejected_thousandths', COALESCE((
      SELECT sum(event.submitted_thousandths)
      FROM public.vendor_service_receipt_events AS event
      WHERE event.society_id = p_society_id
        AND event.line_id = p_line_id
        AND event.status = 'rejected'
    ), 0),
    'events', COALESCE((
      SELECT pg_catalog.jsonb_agg(
        to_jsonb(event)
        ORDER BY event.submitted_at, event.id
      )
      FROM public.vendor_service_receipt_events AS event
      WHERE event.society_id = p_society_id
        AND event.line_id = p_line_id
    ), '[]'::jsonb)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.vendor_service_receipt_line_get(uuid, uuid)
  FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.vendor_service_receipt_line_get(uuid, uuid)
  TO authenticated;

ALTER FUNCTION public.vendor_work_orders_get(uuid, uuid)
  SET SCHEMA private;
ALTER FUNCTION private.vendor_work_orders_get(uuid, uuid)
  RENAME TO vendor_work_orders_get_itemised;
REVOKE ALL ON FUNCTION private.vendor_work_orders_get_itemised(uuid, uuid)
  FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION public.vendor_work_orders_get(
  p_society_id uuid,
  p_vendor_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  WITH base AS (
    SELECT private.vendor_work_orders_get_itemised(
      p_society_id, p_vendor_id
    ) AS value
  )
  SELECT pg_catalog.jsonb_set(
    base.value,
    '{work_orders}',
    COALESCE((
      SELECT pg_catalog.jsonb_agg(
        pg_catalog.jsonb_set(
          source.order_json,
          '{order_lines}',
          COALESCE((
            SELECT pg_catalog.jsonb_agg(
              line.source_line || pg_catalog.jsonb_build_object(
                'accepted_thousandths', CASE line.source_line->>'kind'
                  WHEN 'goods' THEN COALESCE((
                    SELECT sum(
                      (private.vendor_receipt_effect(event)->>'accepted')::bigint
                    )
                    FROM public.vendor_receipt_events AS event
                    WHERE event.society_id = p_society_id
                      AND event.line_id = (line.source_line->>'id')::uuid
                      AND event.event_kind <> 'reversal'
                      AND NOT EXISTS (
                        SELECT 1
                        FROM public.vendor_receipt_events AS reversal
                        WHERE reversal.society_id = event.society_id
                          AND reversal.event_kind = 'reversal'
                          AND reversal.reversal_of_event_id = event.id
                      )
                  ), 0)
                  ELSE COALESCE((
                    SELECT sum(event.submitted_thousandths)
                    FROM public.vendor_service_receipt_events AS event
                    WHERE event.society_id = p_society_id
                      AND event.line_id = (line.source_line->>'id')::uuid
                      AND event.status = 'accepted'
                  ), 0)
                END,
                'rejected_thousandths', CASE line.source_line->>'kind'
                  WHEN 'goods' THEN COALESCE((
                    SELECT sum(
                      (private.vendor_receipt_effect(event)->>'rejected')::bigint
                    )
                    FROM public.vendor_receipt_events AS event
                    WHERE event.society_id = p_society_id
                      AND event.line_id = (line.source_line->>'id')::uuid
                      AND event.event_kind <> 'reversal'
                      AND NOT EXISTS (
                        SELECT 1
                        FROM public.vendor_receipt_events AS reversal
                        WHERE reversal.society_id = event.society_id
                          AND reversal.event_kind = 'reversal'
                          AND reversal.reversal_of_event_id = event.id
                      )
                  ), 0)
                  ELSE COALESCE((
                    SELECT sum(event.submitted_thousandths)
                    FROM public.vendor_service_receipt_events AS event
                    WHERE event.society_id = p_society_id
                      AND event.line_id = (line.source_line->>'id')::uuid
                      AND event.status = 'rejected'
                  ), 0)
                END,
                'pending_thousandths', CASE line.source_line->>'kind'
                  WHEN 'service' THEN COALESCE((
                    SELECT sum(event.submitted_thousandths)
                    FROM public.vendor_service_receipt_events AS event
                    WHERE event.society_id = p_society_id
                      AND event.line_id = (line.source_line->>'id')::uuid
                      AND event.status = 'pending'
                  ), 0)
                  ELSE 0
                END,
                'receipt_events', CASE line.source_line->>'kind'
                  WHEN 'goods' THEN COALESCE((
                    SELECT pg_catalog.jsonb_agg(
                      to_jsonb(event) ORDER BY event.recorded_at, event.id
                    )
                    FROM public.vendor_receipt_events AS event
                    WHERE event.society_id = p_society_id
                      AND event.line_id = (line.source_line->>'id')::uuid
                  ), '[]'::jsonb)
                  ELSE COALESCE((
                    SELECT pg_catalog.jsonb_agg(
                      to_jsonb(event) ORDER BY event.submitted_at, event.id
                    )
                    FROM public.vendor_service_receipt_events AS event
                    WHERE event.society_id = p_society_id
                      AND event.line_id = (line.source_line->>'id')::uuid
                  ), '[]'::jsonb)
                END
              )
              ORDER BY (line.source_line->>'ordinal')::integer,
                line.source_line->>'id'
            )
            FROM pg_catalog.jsonb_array_elements(
              source.order_json->'order_lines'
            ) AS line(source_line)
          ), '[]'::jsonb)
        )
        ORDER BY source.position
      )
      FROM pg_catalog.jsonb_array_elements(base.value->'work_orders')
        WITH ORDINALITY AS source(order_json, position)
    ), '[]'::jsonb)
  )
  FROM base
$$;

REVOKE ALL ON FUNCTION public.vendor_work_orders_get(uuid, uuid)
  FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.vendor_work_orders_get(uuid, uuid)
  TO authenticated;
