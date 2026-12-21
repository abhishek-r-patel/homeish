-- P74.7: reasoned difference decisions stay current only while their basis is unchanged.
CREATE TABLE public.vendor_invoice_match_reviews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  society_id uuid NOT NULL REFERENCES public.societies (id) ON DELETE RESTRICT,
  bill_id uuid NOT NULL,
  split_set_id uuid NOT NULL,
  basis jsonb NOT NULL CHECK (pg_catalog.jsonb_typeof(basis) = 'object'),
  reason text NOT NULL CHECK (
    reason = btrim(reason) AND char_length(reason) BETWEEN 5 AND 1000
  ),
  evidence_reference text NOT NULL CHECK (
    evidence_reference = btrim(evidence_reference)
    AND char_length(evidence_reference) BETWEEN 1 AND 200
  ),
  client_request_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  CONSTRAINT vendor_invoice_match_reviews_bill_same_society_fkey
    FOREIGN KEY (society_id, bill_id)
    REFERENCES public.vendor_bills (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT vendor_invoice_match_reviews_split_same_society_fkey
    FOREIGN KEY (society_id, split_set_id)
    REFERENCES public.vendor_invoice_split_sets (society_id, id) ON DELETE RESTRICT,
  UNIQUE (society_id, created_by, client_request_id)
);

CREATE INDEX vendor_invoice_match_reviews_split_idx
  ON public.vendor_invoice_match_reviews (
    society_id, bill_id, split_set_id, created_at, id
  );

ALTER TABLE public.vendor_invoice_match_reviews ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.vendor_invoice_match_reviews
  FROM PUBLIC, anon, authenticated, service_role;
CREATE POLICY vendor_invoice_match_reviews_no_direct_access
  ON public.vendor_invoice_match_reviews
  FOR ALL TO authenticated USING (false) WITH CHECK (false);

CREATE FUNCTION private.vendor_invoice_match_basis(
  p_society_id uuid,
  p_split_set_id uuid
)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT pg_catalog.jsonb_build_object(
    'bill_version', bill.version,
    'bill_cancelled_at', bill.cancelled_at,
    'split_set_id', split_set.id,
    'split_revision', split_set.revision,
    'split_state', split_set.state,
    'allocations', COALESCE((
      SELECT pg_catalog.jsonb_agg(
        pg_catalog.jsonb_build_object(
          'allocation_id', allocation.id,
          'line_id', allocation.line_id,
          'order_version', work_order.version,
          'expected_order_version', allocation.expected_order_version,
          'line_revision', line_set.revision,
          'expected_line_revision', allocation.expected_line_revision,
          'goods_receipts', CASE WHEN allocation.line_id IS NOT NULL
            AND line.kind = 'goods' THEN (
              SELECT pg_catalog.jsonb_build_object(
                'count', count(*)::integer,
                'accepted_thousandths', COALESCE(sum(
                  (private.vendor_receipt_effect(event)->>'accepted')::bigint
                ), 0),
                'last_recorded_at', max(event.recorded_at)
              )
              FROM public.vendor_receipt_events AS event
              WHERE event.society_id = p_society_id
                AND event.line_id = allocation.line_id
                AND event.event_kind <> 'reversal'
                AND NOT EXISTS (
                  SELECT 1
                  FROM public.vendor_receipt_events AS reversal
                  WHERE reversal.society_id = event.society_id
                    AND reversal.event_kind = 'reversal'
                    AND reversal.reversal_of_event_id = event.id
                )
            )
            ELSE NULL END,
          'service_receipts', CASE WHEN allocation.line_id IS NOT NULL
            AND line.kind = 'service' THEN (
              SELECT pg_catalog.jsonb_build_object(
                'count', count(*)::integer,
                'accepted_thousandths', COALESCE(sum(
                  CASE WHEN event.status = 'accepted'
                    THEN event.submitted_thousandths ELSE 0 END
                ), 0),
                'last_submitted_at', max(event.submitted_at),
                'last_reviewed_at', max(event.reviewed_at)
              )
              FROM public.vendor_service_receipt_events AS event
              WHERE event.society_id = p_society_id
                AND event.line_id = allocation.line_id
            )
            ELSE NULL END
        )
        ORDER BY allocation.ordinal
      )
      FROM public.vendor_invoice_allocations AS allocation
      LEFT JOIN public.vendor_order_lines AS line
        ON line.society_id = allocation.society_id
        AND line.id = allocation.line_id
      LEFT JOIN public.vendor_order_line_sets AS line_set
        ON line_set.society_id = line.society_id
        AND line_set.id = line.line_set_id
      LEFT JOIN public.vendor_work_orders AS work_order
        ON work_order.society_id = line_set.society_id
        AND work_order.id = line_set.work_order_id
      WHERE allocation.society_id = p_society_id
        AND allocation.split_set_id = split_set.id
    ), '[]'::jsonb)
  )
  FROM public.vendor_invoice_split_sets AS split_set
  JOIN public.vendor_bills AS bill
    ON bill.society_id = split_set.society_id
    AND bill.id = split_set.bill_id
  WHERE split_set.society_id = p_society_id
    AND split_set.id = p_split_set_id;
$$;

REVOKE ALL ON FUNCTION private.vendor_invoice_match_basis(uuid, uuid)
  FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION public.vendor_invoice_difference_resolve(
  p_society_id uuid,
  p_bill_id uuid,
  p_split_set_id uuid,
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
  existing public.vendor_invoice_match_reviews;
  split_set public.vendor_invoice_split_sets;
  bill public.vendor_bills;
  comparison jsonb;
  basis jsonb;
  review public.vendor_invoice_match_reviews;
BEGIN
  PERFORM private.vendor_write_begin(p_society_id, ARRAY['admin']);
  SELECT * INTO existing
  FROM public.vendor_invoice_match_reviews
  WHERE society_id = p_society_id
    AND created_by = auth.uid()
    AND client_request_id = p_client_request_id;
  IF FOUND THEN
    IF existing.bill_id <> p_bill_id
      OR existing.split_set_id <> p_split_set_id
      OR existing.reason <> btrim(p_reason)
      OR existing.evidence_reference <> btrim(p_evidence_reference)
    THEN
      RAISE EXCEPTION 'This retry key belongs to another difference review.'
        USING ERRCODE = '23505';
    END IF;
    RETURN to_jsonb(existing) || pg_catalog.jsonb_build_object(
      'is_current', true
    );
  END IF;
  IF p_reason IS NULL OR char_length(btrim(p_reason)) NOT BETWEEN 5 AND 1000
    OR p_evidence_reference IS NULL
    OR char_length(btrim(p_evidence_reference)) NOT BETWEEN 1 AND 200
  THEN
    RAISE EXCEPTION 'Add a reason and evidence reference.'
      USING ERRCODE = '22023';
  END IF;
  SELECT * INTO split_set
  FROM public.vendor_invoice_split_sets
  WHERE society_id = p_society_id
    AND id = p_split_set_id
    AND bill_id = p_bill_id
  FOR UPDATE;
  IF NOT FOUND OR split_set.state <> 'confirmed' THEN
    RAISE EXCEPTION 'Only the current split can be reviewed.'
      USING ERRCODE = '23505', HINT = 'invalid_state';
  END IF;
  SELECT * INTO bill
  FROM public.vendor_bills
  WHERE society_id = p_society_id AND id = split_set.bill_id
  FOR UPDATE;
  IF bill.version <> split_set.bill_version OR bill.cancelled_at IS NOT NULL THEN
    RAISE EXCEPTION 'Invoice evidence changed. Refresh the split.'
      USING ERRCODE = '40001';
  END IF;
  comparison := private.vendor_invoice_build(
    p_society_id, bill.id, bill.version, split_set.allocations, split_set.id
  );
  IF NOT (comparison->>'has_differences')::boolean THEN
    RAISE EXCEPTION 'There is no current invoice difference to resolve.'
      USING ERRCODE = '23505', HINT = 'invalid_state';
  END IF;
  basis := private.vendor_invoice_match_basis(p_society_id, split_set.id);
  INSERT INTO public.vendor_invoice_match_reviews (
    society_id, bill_id, split_set_id, basis, reason, evidence_reference,
    client_request_id, created_by
  )
  VALUES (
    p_society_id, bill.id, split_set.id, basis, btrim(p_reason),
    btrim(p_evidence_reference), p_client_request_id, auth.uid()
  )
  RETURNING * INTO review;
  INSERT INTO public.audit_logs (
    society_id, actor_id, actor_role, action, entity_type, entity_id,
    "after", reason, request_id
  )
  VALUES (
    p_society_id, auth.uid(), 'admin', 'vendor.invoice_difference_resolve',
    'vendor_invoice_match_review', review.id::text,
    pg_catalog.jsonb_build_object(
      'bill_id', bill.id,
      'split_set_id', split_set.id,
      'evidence_reference', review.evidence_reference
    ),
    review.reason, p_request_id
  );
  RETURN to_jsonb(review) || pg_catalog.jsonb_build_object('is_current', true);
END;
$$;

REVOKE ALL ON FUNCTION public.vendor_invoice_difference_resolve(
  uuid, uuid, uuid, text, text, uuid, text
) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.vendor_invoice_difference_resolve(
  uuid, uuid, uuid, text, text, uuid, text
) TO authenticated;

CREATE FUNCTION public.vendor_invoice_match_reviews_get(p_society_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  PERFORM private.vendor_authorize(
    p_society_id, ARRAY['admin', 'committee']::text[], false
  );
  RETURN pg_catalog.jsonb_build_object(
    'can_manage', private.vendor_is_admin(p_society_id),
    'reviews', COALESCE((
      SELECT pg_catalog.jsonb_agg(
        to_jsonb(review)
        || pg_catalog.jsonb_build_object(
          'created_by_name', private.vendor_person(review.created_by),
          'is_current',
            review.basis = private.vendor_invoice_match_basis(
              p_society_id, review.split_set_id
            )
        )
        ORDER BY review.created_at, review.id
      )
      FROM public.vendor_invoice_match_reviews AS review
      WHERE review.society_id = p_society_id
    ), '[]'::jsonb)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.vendor_invoice_match_reviews_get(uuid)
  FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.vendor_invoice_match_reviews_get(uuid)
  TO authenticated;
