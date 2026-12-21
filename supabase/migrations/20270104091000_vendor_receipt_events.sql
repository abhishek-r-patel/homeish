-- P74.2: append-only goods receipts, rejects, returns and reasoned reversals.
CREATE TABLE public.vendor_receipt_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  society_id uuid NOT NULL REFERENCES public.societies (id) ON DELETE RESTRICT,
  line_id uuid NOT NULL,
  event_kind text NOT NULL CHECK (
    event_kind IN ('goods_delivery', 'goods_return', 'reversal')
  ),
  parent_event_id uuid,
  reversal_of_event_id uuid,
  delivered_thousandths integer NOT NULL DEFAULT 0,
  accepted_thousandths integer NOT NULL DEFAULT 0,
  rejected_thousandths integer NOT NULL DEFAULT 0,
  returned_thousandths integer NOT NULL DEFAULT 0,
  reason text,
  evidence_reference text,
  recorded_at timestamptz NOT NULL DEFAULT now(),
  recorded_by uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  client_request_id uuid NOT NULL,
  CONSTRAINT vendor_receipt_events_line_same_society_fkey
    FOREIGN KEY (society_id, line_id)
    REFERENCES public.vendor_order_lines (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT vendor_receipt_events_parent_same_society_fkey
    FOREIGN KEY (society_id, parent_event_id)
    REFERENCES public.vendor_receipt_events (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT vendor_receipt_events_reversal_same_society_fkey
    FOREIGN KEY (society_id, reversal_of_event_id)
    REFERENCES public.vendor_receipt_events (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT vendor_receipt_events_actor_request_key
    UNIQUE (society_id, recorded_by, client_request_id),
  CONSTRAINT vendor_receipt_events_society_id_id_key UNIQUE (society_id, id),
  CONSTRAINT vendor_receipt_events_quantities_check CHECK (
    delivered_thousandths >= 0
    AND accepted_thousandths >= 0
    AND rejected_thousandths >= 0
    AND returned_thousandths >= 0
  ),
  CONSTRAINT vendor_receipt_events_shape_check CHECK (
    (
      event_kind = 'goods_delivery'
      AND delivered_thousandths > 0
      AND accepted_thousandths + rejected_thousandths = delivered_thousandths
      AND returned_thousandths = 0
      AND reversal_of_event_id IS NULL
    )
    OR (
      event_kind = 'goods_return'
      AND delivered_thousandths = 0
      AND accepted_thousandths = 0
      AND rejected_thousandths = 0
      AND returned_thousandths > 0
      AND parent_event_id IS NOT NULL
      AND reversal_of_event_id IS NULL
    )
    OR (
      event_kind = 'reversal'
      AND delivered_thousandths = 0
      AND accepted_thousandths = 0
      AND rejected_thousandths = 0
      AND returned_thousandths = 0
      AND parent_event_id IS NULL
      AND reversal_of_event_id IS NOT NULL
    )
  ),
  CONSTRAINT vendor_receipt_events_text_check CHECK (
    (reason IS NULL OR (
      reason = btrim(reason) AND char_length(reason) BETWEEN 5 AND 500
    ))
    AND (evidence_reference IS NULL OR (
      evidence_reference = btrim(evidence_reference)
      AND char_length(evidence_reference) BETWEEN 1 AND 200
    ))
  ),
  CONSTRAINT vendor_receipt_events_return_reason_check CHECK (
    event_kind <> 'goods_return'
    OR (reason IS NOT NULL AND evidence_reference IS NOT NULL)
  ),
  CONSTRAINT vendor_receipt_events_reversal_reason_check CHECK (
    event_kind <> 'reversal' OR reason IS NOT NULL
  )
);

CREATE INDEX vendor_receipt_events_line_idx
  ON public.vendor_receipt_events (society_id, line_id, recorded_at, id);
CREATE INDEX vendor_receipt_events_parent_idx
  ON public.vendor_receipt_events (society_id, parent_event_id)
  WHERE parent_event_id IS NOT NULL;
CREATE UNIQUE INDEX vendor_receipt_events_live_reversal_idx
  ON public.vendor_receipt_events (society_id, reversal_of_event_id)
  WHERE event_kind = 'reversal';
CREATE INDEX vendor_receipt_events_recorder_idx
  ON public.vendor_receipt_events (recorded_by);

ALTER TABLE public.vendor_receipt_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.vendor_receipt_events
  FROM PUBLIC, anon, authenticated, service_role;
CREATE POLICY vendor_receipt_events_no_direct_access
  ON public.vendor_receipt_events
  FOR ALL TO authenticated USING (false) WITH CHECK (false);
CREATE TRIGGER vendor_receipt_events_append_only
  BEFORE UPDATE OR DELETE ON public.vendor_receipt_events
  FOR EACH ROW EXECUTE FUNCTION private.reject_append_only_mutation();
CREATE TRIGGER vendor_receipt_events_no_truncate
  BEFORE TRUNCATE ON public.vendor_receipt_events
  FOR EACH STATEMENT EXECUTE FUNCTION private.reject_append_only_mutation();

CREATE FUNCTION private.vendor_receipt_effect(
  p_event public.vendor_receipt_events
)
RETURNS jsonb
LANGUAGE sql
STABLE
SET search_path = ''
AS $$
  SELECT CASE
    WHEN p_event.event_kind = 'goods_delivery' THEN pg_catalog.jsonb_build_object(
      'accepted', p_event.accepted_thousandths,
      'rejected', p_event.rejected_thousandths
    )
    WHEN p_event.event_kind = 'goods_return' THEN pg_catalog.jsonb_build_object(
      'accepted', -p_event.returned_thousandths,
      'rejected', 0
    )
    ELSE pg_catalog.jsonb_build_object('accepted', 0, 'rejected', 0)
  END
$$;
REVOKE ALL ON FUNCTION private.vendor_receipt_effect(public.vendor_receipt_events)
  FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION public.vendor_receipt_record(
  p_society_id uuid,
  p_line_id uuid,
  p_event_kind text,
  p_parent_event_id uuid,
  p_reversal_of_event_id uuid,
  p_delivered_thousandths integer,
  p_accepted_thousandths integer,
  p_rejected_thousandths integer,
  p_returned_thousandths integer,
  p_reason text,
  p_evidence_reference text,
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
  source_event public.vendor_receipt_events;
  existing public.vendor_receipt_events;
  event_row public.vendor_receipt_events;
  effective_accepted bigint;
  effective_rejected bigint;
BEGIN
  PERFORM private.vendor_write_begin(p_society_id, ARRAY['admin']);
  IF p_client_request_id IS NULL
    OR p_request_id IS NULL
    OR char_length(p_request_id) NOT BETWEEN 1 AND 128
  THEN
    RAISE EXCEPTION 'A retry key and request trace are required.'
      USING ERRCODE = '22023';
  END IF;
  SELECT * INTO existing
  FROM public.vendor_receipt_events
  WHERE society_id = p_society_id
    AND recorded_by = auth.uid()
    AND client_request_id = p_client_request_id;
  IF FOUND THEN
    IF ROW(
      existing.line_id, existing.event_kind, existing.parent_event_id,
      existing.reversal_of_event_id, existing.delivered_thousandths,
      existing.accepted_thousandths, existing.rejected_thousandths,
      existing.returned_thousandths, existing.reason,
      existing.evidence_reference
    ) IS DISTINCT FROM ROW(
      p_line_id, p_event_kind, p_parent_event_id, p_reversal_of_event_id,
      COALESCE(p_delivered_thousandths, 0),
      COALESCE(p_accepted_thousandths, 0),
      COALESCE(p_rejected_thousandths, 0),
      COALESCE(p_returned_thousandths, 0),
      NULLIF(btrim(p_reason), ''), NULLIF(btrim(p_evidence_reference), '')
    ) THEN
      RAISE EXCEPTION 'This retry key belongs to another receipt action.'
        USING ERRCODE = '23505';
    END IF;
    RETURN to_jsonb(existing);
  END IF;
  SELECT * INTO line_row
  FROM public.vendor_order_lines
  WHERE society_id = p_society_id AND id = p_line_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Order line not found.' USING ERRCODE = 'P0002';
  END IF;
  SELECT * INTO line_set
  FROM public.vendor_order_line_sets
  WHERE society_id = line_row.society_id
    AND id = line_row.line_set_id
  FOR SHARE;
  IF line_set.state <> 'confirmed' THEN
    RAISE EXCEPTION 'Confirm the fixed order lines before recording receipts.'
      USING ERRCODE = '23505', HINT = 'invalid_state';
  END IF;
  IF p_event_kind = 'goods_delivery' THEN
    IF p_parent_event_id IS NOT NULL
      OR p_reversal_of_event_id IS NOT NULL
      OR p_delivered_thousandths IS NULL
      OR p_delivered_thousandths <= 0
      OR p_accepted_thousandths IS NULL
      OR p_rejected_thousandths IS NULL
      OR p_accepted_thousandths < 0
      OR p_rejected_thousandths < 0
      OR p_accepted_thousandths + p_rejected_thousandths
        <> p_delivered_thousandths
      OR p_returned_thousandths IS DISTINCT FROM 0
    THEN
      RAISE EXCEPTION 'Received quantity must equal accepted plus rejected.'
        USING ERRCODE = '22023';
    END IF;
  ELSIF p_event_kind = 'goods_return' THEN
    SELECT * INTO source_event
    FROM public.vendor_receipt_events
    WHERE society_id = p_society_id
      AND id = p_parent_event_id
      AND line_id = p_line_id
      AND event_kind = 'goods_delivery'
    FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Choose an accepted delivery for the return.'
        USING ERRCODE = 'P0002';
    END IF;
    IF p_returned_thousandths IS NULL
      OR p_returned_thousandths <= 0
      OR p_evidence_reference IS NULL
      OR char_length(btrim(p_evidence_reference)) NOT BETWEEN 1 AND 200
      OR p_reason IS NULL
      OR char_length(btrim(p_reason)) NOT BETWEEN 5 AND 500
    THEN
      RAISE EXCEPTION 'A return needs positive quantity, reason and evidence.'
        USING ERRCODE = '22023';
    END IF;
    SELECT COALESCE(sum(
      (private.vendor_receipt_effect(event)->>'accepted')::bigint
    ), 0) INTO effective_accepted
    FROM public.vendor_receipt_events AS event
    WHERE event.society_id = p_society_id
      AND event.line_id = p_line_id
      AND event.event_kind <> 'reversal'
      AND NOT EXISTS (
        SELECT 1
        FROM public.vendor_receipt_events AS reversal
        WHERE reversal.society_id = event.society_id
          AND reversal.event_kind = 'reversal'
          AND reversal.reversal_of_event_id = event.id
      );
    IF p_returned_thousandths > effective_accepted THEN
      RAISE EXCEPTION 'Return quantity cannot exceed accepted units.'
        USING ERRCODE = '22023';
    END IF;
  ELSIF p_event_kind = 'reversal' THEN
    SELECT * INTO source_event
    FROM public.vendor_receipt_events
    WHERE society_id = p_society_id
      AND id = p_reversal_of_event_id
      AND line_id = p_line_id
      AND event_kind IN ('goods_delivery', 'goods_return')
    FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Choose an existing receipt event to reverse.'
        USING ERRCODE = 'P0002';
    END IF;
    IF EXISTS (
      SELECT 1
      FROM public.vendor_receipt_events AS dependent
      WHERE dependent.society_id = p_society_id
        AND dependent.parent_event_id = source_event.id
        AND NOT EXISTS (
          SELECT 1
          FROM public.vendor_receipt_events AS reversal
          WHERE reversal.society_id = dependent.society_id
            AND reversal.event_kind = 'reversal'
            AND reversal.reversal_of_event_id = dependent.id
        )
    ) THEN
      RAISE EXCEPTION 'Reverse dependent returns before their delivery.'
        USING ERRCODE = '23505', HINT = 'invalid_state';
    END IF;
    IF p_reason IS NULL OR char_length(btrim(p_reason)) NOT BETWEEN 5 AND 500 THEN
      RAISE EXCEPTION 'Give a reason for the correction.'
        USING ERRCODE = '22023';
    END IF;
  ELSE
    RAISE EXCEPTION 'Choose a valid receipt action.'
      USING ERRCODE = '22023';
  END IF;
  INSERT INTO public.vendor_receipt_events (
    society_id, line_id, event_kind, parent_event_id, reversal_of_event_id,
    delivered_thousandths, accepted_thousandths, rejected_thousandths,
    returned_thousandths, reason, evidence_reference, recorded_by,
    client_request_id
  )
  VALUES (
    p_society_id, p_line_id, p_event_kind, p_parent_event_id,
    p_reversal_of_event_id, COALESCE(p_delivered_thousandths, 0),
    COALESCE(p_accepted_thousandths, 0),
    COALESCE(p_rejected_thousandths, 0),
    COALESCE(p_returned_thousandths, 0), NULLIF(btrim(p_reason), ''),
    NULLIF(btrim(p_evidence_reference), ''), auth.uid(),
    p_client_request_id
  )
  RETURNING * INTO event_row;
  INSERT INTO public.audit_logs (
    society_id, actor_id, actor_role, action, entity_type, entity_id,
    "after", reason, request_id
  )
  VALUES (
    p_society_id, auth.uid(), 'admin', 'vendor.receipt.' || p_event_kind,
    'vendor_receipt_event', event_row.id::text,
    pg_catalog.jsonb_build_object(
      'line_id', p_line_id,
      'event_kind', p_event_kind,
      'delivered', p_delivered_thousandths,
      'accepted', p_accepted_thousandths,
      'rejected', p_rejected_thousandths,
      'returned', p_returned_thousandths
    ),
    NULLIF(btrim(p_reason), ''), p_request_id
  );
  RETURN to_jsonb(event_row);
END;
$$;

REVOKE ALL ON FUNCTION public.vendor_receipt_record(
  uuid, uuid, text, uuid, uuid, integer, integer,
  integer, integer, text, text, uuid, text
) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.vendor_receipt_record(
  uuid, uuid, text, uuid, uuid, integer, integer,
  integer, integer, text, text, uuid, text
) TO authenticated;

CREATE FUNCTION public.vendor_receipt_line_get(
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
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Order line not found.' USING ERRCODE = 'P0002';
  END IF;
  RETURN pg_catalog.jsonb_build_object(
    'line_id', line_row.id,
    'ordered_thousandths', line_row.quantity_thousandths,
    'accepted_thousandths', COALESCE((
      SELECT sum((private.vendor_receipt_effect(event)->>'accepted')::bigint)
      FROM public.vendor_receipt_events AS event
      WHERE event.society_id = p_society_id
        AND event.line_id = p_line_id
        AND event.event_kind <> 'reversal'
        AND NOT EXISTS (
          SELECT 1
          FROM public.vendor_receipt_events AS reversal
          WHERE reversal.society_id = event.society_id
            AND reversal.event_kind = 'reversal'
            AND reversal.reversal_of_event_id = event.id
        )
    ), 0),
    'rejected_thousandths', COALESCE((
      SELECT sum((private.vendor_receipt_effect(event)->>'rejected')::bigint)
      FROM public.vendor_receipt_events AS event
      WHERE event.society_id = p_society_id
        AND event.line_id = p_line_id
        AND event.event_kind <> 'reversal'
        AND NOT EXISTS (
          SELECT 1
          FROM public.vendor_receipt_events AS reversal
          WHERE reversal.society_id = event.society_id
            AND reversal.event_kind = 'reversal'
            AND reversal.reversal_of_event_id = event.id
        )
    ), 0),
    'events', COALESCE((
      SELECT pg_catalog.jsonb_agg(
        to_jsonb(event)
        ORDER BY event.recorded_at, event.id
      )
      FROM public.vendor_receipt_events AS event
      WHERE event.society_id = p_society_id
        AND event.line_id = p_line_id
    ), '[]'::jsonb)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.vendor_receipt_line_get(uuid, uuid)
  FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.vendor_receipt_line_get(uuid, uuid)
  TO authenticated;
