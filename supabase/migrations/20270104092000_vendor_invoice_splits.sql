-- P74.4-5: complete same-vendor invoice splits with fixed source versions.
CREATE TABLE public.vendor_invoice_split_sets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  society_id uuid NOT NULL REFERENCES public.societies (id) ON DELETE RESTRICT,
  bill_id uuid NOT NULL,
  vendor_id uuid NOT NULL,
  revision integer NOT NULL CHECK (revision >= 1),
  state text NOT NULL CHECK (state IN ('confirmed', 'replaced')),
  bill_version integer NOT NULL CHECK (bill_version >= 1),
  total_paise bigint NOT NULL CHECK (total_paise > 0),
  has_differences boolean NOT NULL,
  comparison jsonb NOT NULL CHECK (pg_catalog.jsonb_typeof(comparison) = 'object'),
  allocations jsonb NOT NULL CHECK (pg_catalog.jsonb_typeof(allocations) = 'array'),
  client_request_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  replaced_at timestamptz,
  replaced_by uuid REFERENCES public.profiles (id) ON DELETE RESTRICT,
  replacement_id uuid,
  CONSTRAINT vendor_invoice_split_sets_bill_same_society_fkey
    FOREIGN KEY (society_id, bill_id)
    REFERENCES public.vendor_bills (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT vendor_invoice_split_sets_vendor_same_society_fkey
    FOREIGN KEY (society_id, vendor_id)
    REFERENCES public.vendors (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT vendor_invoice_split_sets_replacement_check CHECK (
    (
      state = 'confirmed'
      AND replaced_at IS NULL
      AND replaced_by IS NULL
      AND replacement_id IS NULL
    )
    OR (
      state = 'replaced'
      AND replaced_at IS NOT NULL
      AND replaced_by IS NOT NULL
      AND replacement_id IS NOT NULL
    )
  ),
  UNIQUE (society_id, id),
  UNIQUE (society_id, bill_id, revision),
  UNIQUE (society_id, created_by, client_request_id)
);

CREATE INDEX vendor_invoice_split_sets_bill_idx
  ON public.vendor_invoice_split_sets (society_id, bill_id, state, revision);
CREATE UNIQUE INDEX vendor_invoice_split_sets_current_idx
  ON public.vendor_invoice_split_sets (society_id, bill_id)
  WHERE state = 'confirmed';

CREATE TABLE public.vendor_invoice_allocations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  society_id uuid NOT NULL REFERENCES public.societies (id) ON DELETE RESTRICT,
  split_set_id uuid NOT NULL,
  ordinal integer NOT NULL CHECK (ordinal >= 1),
  kind text NOT NULL CHECK (kind IN ('order_line', 'non_order')),
  line_id uuid,
  work_order_id uuid,
  expected_order_version integer,
  expected_line_revision integer,
  description text NOT NULL,
  quantity_thousandths integer,
  amount_paise bigint NOT NULL CHECK (amount_paise > 0),
  CONSTRAINT vendor_invoice_allocations_set_same_society_fkey
    FOREIGN KEY (society_id, split_set_id)
    REFERENCES public.vendor_invoice_split_sets (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT vendor_invoice_allocations_line_same_society_fkey
    FOREIGN KEY (society_id, line_id)
    REFERENCES public.vendor_order_lines (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT vendor_invoice_allocations_order_same_society_fkey
    FOREIGN KEY (society_id, work_order_id)
    REFERENCES public.vendor_work_orders (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT vendor_invoice_allocations_source_check CHECK (
    (
      kind = 'order_line'
      AND line_id IS NOT NULL
      AND work_order_id IS NOT NULL
      AND expected_order_version IS NOT NULL
      AND expected_line_revision IS NOT NULL
      AND quantity_thousandths > 0
    )
    OR (
      kind = 'non_order'
      AND line_id IS NULL
      AND work_order_id IS NULL
      AND expected_order_version IS NULL
      AND expected_line_revision IS NULL
      AND quantity_thousandths IS NULL
      AND description = btrim(description)
      AND char_length(description) BETWEEN 1 AND 500
    )
  ),
  UNIQUE (society_id, split_set_id, ordinal),
  UNIQUE (society_id, split_set_id, line_id)
);

CREATE INDEX vendor_invoice_allocations_line_idx
  ON public.vendor_invoice_allocations (society_id, line_id, split_set_id)
  WHERE line_id IS NOT NULL;

ALTER TABLE public.vendor_invoice_split_sets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vendor_invoice_allocations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.vendor_invoice_split_sets, public.vendor_invoice_allocations
  FROM PUBLIC, anon, authenticated, service_role;
CREATE POLICY vendor_invoice_split_sets_no_direct_access
  ON public.vendor_invoice_split_sets
  FOR ALL TO authenticated USING (false) WITH CHECK (false);
CREATE POLICY vendor_invoice_allocations_no_direct_access
  ON public.vendor_invoice_allocations
  FOR ALL TO authenticated USING (false) WITH CHECK (false);

CREATE FUNCTION private.vendor_invoice_clean_number(p_number text)
RETURNS text
LANGUAGE sql
IMMUTABLE
SET search_path = ''
AS $$
  SELECT lower(regexp_replace(p_number, '[^[:alnum:]]', '', 'g'));
$$;

REVOKE ALL ON FUNCTION private.vendor_invoice_clean_number(text)
  FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION private.vendor_invoice_build(
  p_society_id uuid,
  p_bill_id uuid,
  p_expected_bill_version integer,
  p_allocations jsonb,
  p_exclude_set_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  bill public.vendor_bills;
  allocation jsonb;
  line_row public.vendor_order_lines;
  line_set public.vendor_order_line_sets;
  work_order public.vendor_work_orders;
  result_allocations jsonb := '[]'::jsonb;
  allocation_result jsonb;
  flags jsonb;
  allocated bigint := 0;
  prior_billed bigint;
  cumulative_billed bigint;
  net_accepted bigint;
  expected_amount bigint;
  prior_rounded bigint;
  cumulative_rounded bigint;
  quantity integer;
  amount bigint;
  ordinal integer := 0;
  has_differences boolean := false;
  bill_flags jsonb := '[]'::jsonb;
  source_description text;
  line_kind text;
BEGIN
  SELECT * INTO bill
  FROM public.vendor_bills
  WHERE society_id = p_society_id AND id = p_bill_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Bill not found.' USING ERRCODE = 'P0002';
  END IF;
  IF bill.cancelled_at IS NOT NULL THEN
    RAISE EXCEPTION 'A cancelled bill cannot be allocated.'
      USING ERRCODE = '23505', HINT = 'invalid_state';
  END IF;
  IF bill.version <> p_expected_bill_version THEN
    RAISE EXCEPTION 'Bill changed. Refresh the split.'
      USING ERRCODE = '40001';
  END IF;
  IF pg_catalog.jsonb_typeof(p_allocations) IS DISTINCT FROM 'array'
    OR pg_catalog.jsonb_array_length(p_allocations) NOT BETWEEN 1 AND 100
  THEN
    RAISE EXCEPTION 'Add a complete set of one to one hundred allocations.'
      USING ERRCODE = '22023';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.vendor_bills AS other
    WHERE other.society_id = p_society_id
      AND other.vendor_id = bill.vendor_id
      AND other.id <> bill.id
      AND other.cancelled_at IS NULL
      AND lower(other.invoice_number) <> lower(bill.invoice_number)
      AND private.vendor_invoice_clean_number(other.invoice_number)
        = private.vendor_invoice_clean_number(bill.invoice_number)
  ) THEN
    bill_flags := bill_flags || '["near_duplicate_invoice"]'::jsonb;
  END IF;

  FOR allocation IN SELECT value FROM pg_catalog.jsonb_array_elements(p_allocations)
  LOOP
    ordinal := ordinal + 1;
    amount := (allocation->>'amountPaise')::bigint;
    line_kind := allocation->>'kind';
    flags := '[]'::jsonb;
    IF line_kind = 'non_order' THEN
      source_description := btrim(allocation->>'description');
      IF source_description IS NULL
        OR char_length(source_description) NOT BETWEEN 1 AND 500
      THEN
        RAISE EXCEPTION 'Describe every non-order amount.'
          USING ERRCODE = '22023';
      END IF;
      IF amount IS NULL OR amount <= 0 THEN
        RAISE EXCEPTION 'Allocation amounts must be positive.'
          USING ERRCODE = '22023';
      END IF;
      allocation_result := pg_catalog.jsonb_build_object(
        'line_id', NULL,
        'work_order_id', NULL,
        'order_line_version', NULL,
        'line_set_revision', NULL,
        'kind', 'non_order',
        'description', source_description,
        'quantity_thousandths', NULL,
        'amount_paise', amount,
        'ordered_thousandths', NULL,
        'prior_billed_thousandths', NULL,
        'cumulative_billed_thousandths', NULL,
        'net_accepted_thousandths', NULL,
        'expected_amount_paise', NULL,
        'flags', '[]'::jsonb
      );
    ELSIF line_kind = 'order_line' THEN
      SELECT * INTO line_row
      FROM public.vendor_order_lines
      WHERE society_id = p_society_id
        AND id = (allocation->>'lineId')::uuid
      FOR UPDATE;
      IF NOT FOUND THEN
        RAISE EXCEPTION 'Order line not found.' USING ERRCODE = 'P0002';
      END IF;
      SELECT * INTO line_set
      FROM public.vendor_order_line_sets
      WHERE society_id = p_society_id AND id = line_row.line_set_id
      FOR UPDATE;
      IF line_set.state <> 'confirmed' THEN
        RAISE EXCEPTION 'Confirm order lines before allocating an invoice.'
          USING ERRCODE = '23505', HINT = 'invalid_state';
      END IF;
      SELECT * INTO work_order
      FROM public.vendor_work_orders
      WHERE society_id = p_society_id AND id = line_set.work_order_id
      FOR UPDATE;
      IF work_order.vendor_id <> bill.vendor_id THEN
        RAISE EXCEPTION 'Invoice allocations must use the bill vendor.'
          USING ERRCODE = '22023';
      END IF;
      IF work_order.version <> (allocation->>'expectedOrderVersion')::integer
        OR line_set.revision <> (allocation->>'expectedLineRevision')::integer
      THEN
        RAISE EXCEPTION 'Order evidence changed. Refresh the invoice split.'
          USING ERRCODE = '40001';
      END IF;
      IF EXISTS (
        SELECT 1
        FROM pg_catalog.jsonb_array_elements(p_allocations)
          WITH ORDINALITY AS candidate(value, position)
        WHERE candidate.position::integer < ordinal
          AND candidate.value->>'kind' = 'order_line'
          AND candidate.value->>'lineId' = allocation->>'lineId'
      ) THEN
        RAISE EXCEPTION 'Allocate an order line only once per split.'
          USING ERRCODE = '22023';
      END IF;
      quantity := (allocation->>'quantityThousandths')::integer;
      IF quantity IS NULL OR quantity <= 0 THEN
        RAISE EXCEPTION 'Allocated quantities must be positive.'
          USING ERRCODE = '22023';
      END IF;
      IF amount IS NULL OR amount <= 0 THEN
        RAISE EXCEPTION 'Allocation amounts must be positive.'
          USING ERRCODE = '22023';
      END IF;
      SELECT COALESCE(sum(current_allocation.quantity_thousandths), 0)::bigint
      INTO prior_billed
      FROM public.vendor_invoice_allocations AS current_allocation
      JOIN public.vendor_invoice_split_sets AS current_set
        ON current_set.society_id = current_allocation.society_id
        AND current_set.id = current_allocation.split_set_id
      JOIN public.vendor_bills AS current_bill
        ON current_bill.society_id = current_set.society_id
        AND current_bill.id = current_set.bill_id
      WHERE current_allocation.society_id = p_society_id
        AND current_allocation.line_id = line_row.id
        AND current_set.state = 'confirmed'
        AND current_set.bill_version = current_bill.version
        AND current_bill.cancelled_at IS NULL
        AND current_set.id IS DISTINCT FROM p_exclude_set_id
        AND (
          current_bill.invoice_date < bill.invoice_date
          OR (
            current_bill.invoice_date = bill.invoice_date
            AND current_bill.id::text < bill.id::text
          )
        );
      cumulative_billed := prior_billed + quantity;
      IF line_row.kind = 'goods' THEN
        SELECT COALESCE(sum(
          (private.vendor_receipt_effect(event)->>'accepted')::bigint
        ), 0)::bigint
        INTO net_accepted
        FROM public.vendor_receipt_events AS event
        WHERE event.society_id = p_society_id
          AND event.line_id = line_row.id
          AND event.event_kind <> 'reversal'
          AND NOT EXISTS (
            SELECT 1
            FROM public.vendor_receipt_events AS reversal
            WHERE reversal.society_id = event.society_id
              AND reversal.event_kind = 'reversal'
              AND reversal.reversal_of_event_id = event.id
          );
      ELSE
        SELECT COALESCE(sum(event.submitted_thousandths), 0)::bigint
        INTO net_accepted
        FROM public.vendor_service_receipt_events AS event
        WHERE event.society_id = p_society_id
          AND event.line_id = line_row.id
          AND event.status = 'accepted';
      END IF;
      prior_rounded := floor(
        (line_row.amount_paise::numeric * prior_billed::numeric
          / line_row.quantity_thousandths::numeric) + 0.5
      )::bigint;
      cumulative_rounded := floor(
        (line_row.amount_paise::numeric * cumulative_billed::numeric
          / line_row.quantity_thousandths::numeric) + 0.5
      )::bigint;
      expected_amount := cumulative_rounded - prior_rounded;
      IF work_order.status = 'cancelled' THEN
        flags := flags || '["cancelled_source"]'::jsonb;
      END IF;
      IF cumulative_billed > line_row.quantity_thousandths THEN
        flags := flags || '["quantity_over_ordered"]'::jsonb;
      END IF;
      IF cumulative_billed > net_accepted THEN
        flags := flags || '["quantity_over_accepted"]'::jsonb;
      END IF;
      IF amount <> expected_amount THEN
        flags := flags || '["price_difference"]'::jsonb;
      END IF;
      allocation_result := pg_catalog.jsonb_build_object(
        'line_id', line_row.id,
        'work_order_id', work_order.id,
        'order_line_version', work_order.version,
        'line_set_revision', line_set.revision,
        'kind', 'order_line',
        'description', line_row.description,
        'quantity_thousandths', quantity,
        'amount_paise', amount,
        'ordered_thousandths', line_row.quantity_thousandths,
        'prior_billed_thousandths', prior_billed,
        'cumulative_billed_thousandths', cumulative_billed,
        'net_accepted_thousandths', net_accepted,
        'expected_amount_paise', expected_amount,
        'flags', flags
      );
    ELSE
      RAISE EXCEPTION 'Unknown allocation kind.' USING ERRCODE = '22023';
    END IF;
    IF pg_catalog.jsonb_array_length(flags) > 0 THEN
      has_differences := true;
    END IF;
    allocated := allocated + amount;
    result_allocations := result_allocations || allocation_result;
  END LOOP;

  IF allocated <> bill.amount_paise THEN
    RAISE EXCEPTION 'Allocate the complete invoice amount exactly.'
      USING ERRCODE = '22023';
  END IF;
  IF pg_catalog.jsonb_array_length(bill_flags) > 0 THEN
    has_differences := true;
  END IF;
  RETURN pg_catalog.jsonb_build_object(
    'bill_id', bill.id,
    'bill_version', bill.version,
    'bill_amount_paise', bill.amount_paise,
    'allocated_paise', allocated,
    'has_differences', has_differences,
    'bill_flags', bill_flags,
    'allocations', result_allocations
  );
END;
$$;

REVOKE ALL ON FUNCTION private.vendor_invoice_build(uuid, uuid, integer, jsonb, uuid)
  FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION public.vendor_invoice_split_preview(
  p_society_id uuid,
  p_bill_id uuid,
  p_expected_bill_version integer,
  p_allocations jsonb,
  p_request_id text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  result jsonb;
BEGIN
  PERFORM private.vendor_write_begin(p_society_id, ARRAY['admin']);
  result := private.vendor_invoice_build(
    p_society_id, p_bill_id, p_expected_bill_version, p_allocations, NULL
  );
  RETURN result || pg_catalog.jsonb_build_object(
    'split_set_id', NULL,
    'state', 'preview',
    'revision', 1
  );
END;
$$;

REVOKE ALL ON FUNCTION public.vendor_invoice_split_preview(
  uuid, uuid, integer, jsonb, text
) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.vendor_invoice_split_preview(
  uuid, uuid, integer, jsonb, text
) TO authenticated;

CREATE FUNCTION public.vendor_invoice_split_save(
  p_society_id uuid,
  p_bill_id uuid,
  p_expected_bill_version integer,
  p_replaces_set_id uuid,
  p_allocations jsonb,
  p_client_request_id uuid,
  p_request_id text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  existing public.vendor_invoice_split_sets;
  replaced public.vendor_invoice_split_sets;
  bill public.vendor_bills;
  result jsonb;
  new_set public.vendor_invoice_split_sets;
  allocation jsonb;
  ordinal integer := 0;
  revision integer := 1;
  line_row public.vendor_order_lines;
  new_set_id uuid := gen_random_uuid();
BEGIN
  PERFORM private.vendor_write_begin(p_society_id, ARRAY['admin']);
  IF p_client_request_id IS NULL THEN
    RAISE EXCEPTION 'Request id is required.' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO existing
  FROM public.vendor_invoice_split_sets
  WHERE society_id = p_society_id
    AND created_by = auth.uid()
    AND client_request_id = p_client_request_id;
  IF FOUND THEN
    IF existing.bill_id <> p_bill_id
      OR existing.bill_version <> p_expected_bill_version
      OR existing.allocations IS DISTINCT FROM p_allocations
    THEN
      RAISE EXCEPTION 'This retry key belongs to another invoice split.'
        USING ERRCODE = '23505';
    END IF;
    RETURN (
      private.vendor_invoice_build(
        p_society_id, p_bill_id, p_expected_bill_version,
        existing.allocations, existing.id
      )
      || pg_catalog.jsonb_build_object(
        'split_set_id', existing.id,
        'state', 'confirmed',
        'revision', existing.revision
      )
    );
  END IF;

  SELECT * INTO bill
  FROM public.vendor_bills
  WHERE society_id = p_society_id AND id = p_bill_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Bill not found.' USING ERRCODE = 'P0002';
  END IF;
  IF p_replaces_set_id IS NULL THEN
    IF EXISTS (
      SELECT 1 FROM public.vendor_invoice_split_sets
      WHERE society_id = p_society_id AND bill_id = p_bill_id
        AND state = 'confirmed'
    ) THEN
      RAISE EXCEPTION 'This bill already has a confirmed split. Refresh it first.'
        USING ERRCODE = '23505', HINT = 'invalid_state';
    END IF;
  ELSE
    SELECT * INTO replaced
    FROM public.vendor_invoice_split_sets
    WHERE society_id = p_society_id
      AND id = p_replaces_set_id
      AND bill_id = p_bill_id
    FOR UPDATE;
    IF NOT FOUND OR replaced.state <> 'confirmed' THEN
      RAISE EXCEPTION 'The split being replaced is no longer current.'
        USING ERRCODE = '40001';
    END IF;
    revision := replaced.revision + 1;
  END IF;
  result := private.vendor_invoice_build(
    p_society_id, p_bill_id, p_expected_bill_version, p_allocations,
    p_replaces_set_id
  );
  IF p_replaces_set_id IS NOT NULL THEN
    UPDATE public.vendor_invoice_split_sets
    SET state = 'replaced',
        replaced_at = clock_timestamp(),
        replaced_by = auth.uid(),
        replacement_id = new_set_id
    WHERE society_id = p_society_id AND id = replaced.id;
  END IF;
  INSERT INTO public.vendor_invoice_split_sets (
    id, society_id, bill_id, vendor_id, revision, state, bill_version,
    total_paise, has_differences, comparison, allocations, client_request_id,
    created_by
  )
  VALUES (
    new_set_id, p_society_id, p_bill_id, bill.vendor_id, revision, 'confirmed',
    p_expected_bill_version, bill.amount_paise,
    (result->>'has_differences')::boolean, result, p_allocations,
    p_client_request_id, auth.uid()
  )
  RETURNING * INTO new_set;
  FOR allocation IN SELECT value FROM pg_catalog.jsonb_array_elements(p_allocations)
  LOOP
    ordinal := ordinal + 1;
    IF allocation->>'kind' = 'order_line' THEN
      SELECT * INTO line_row
      FROM public.vendor_order_lines
      WHERE society_id = p_society_id
        AND id = (allocation->>'lineId')::uuid;
      INSERT INTO public.vendor_invoice_allocations (
        society_id, split_set_id, ordinal, kind, line_id, work_order_id,
        expected_order_version, expected_line_revision, description,
        quantity_thousandths, amount_paise
      )
      VALUES (
        p_society_id, new_set.id, ordinal, 'order_line', line_row.id,
        (SELECT line_set.work_order_id
         FROM public.vendor_order_line_sets AS line_set
         WHERE line_set.society_id = p_society_id
           AND line_set.id = line_row.line_set_id),
        (allocation->>'expectedOrderVersion')::integer,
        (allocation->>'expectedLineRevision')::integer,
        line_row.description,
        (allocation->>'quantityThousandths')::integer,
        (allocation->>'amountPaise')::bigint
      );
    ELSE
      INSERT INTO public.vendor_invoice_allocations (
        society_id, split_set_id, ordinal, kind, description, amount_paise
      )
      VALUES (
        p_society_id, new_set.id, ordinal, 'non_order',
        btrim(allocation->>'description'),
        (allocation->>'amountPaise')::bigint
      );
    END IF;
  END LOOP;
  INSERT INTO public.audit_logs (
    society_id, actor_id, actor_role, action, entity_type, entity_id,
    "after", request_id
  )
  VALUES (
    p_society_id, auth.uid(), 'admin', 'vendor.invoice_split_save',
    'vendor_invoice_split_set', new_set.id::text,
    pg_catalog.jsonb_build_object(
      'bill_id', new_set.bill_id,
      'bill_version', new_set.bill_version,
      'revision', new_set.revision,
      'total_paise', new_set.total_paise,
      'has_differences', new_set.has_differences,
      'allocation_count', ordinal
    ),
    p_request_id
  );
  RETURN result || pg_catalog.jsonb_build_object(
    'split_set_id', new_set.id,
    'state', 'confirmed',
    'revision', new_set.revision
  );
END;
$$;

REVOKE ALL ON FUNCTION public.vendor_invoice_split_save(
  uuid, uuid, integer, uuid, jsonb, uuid, text
) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.vendor_invoice_split_save(
  uuid, uuid, integer, uuid, jsonb, uuid, text
) TO authenticated;

CREATE FUNCTION public.vendor_invoice_splits_get(p_society_id uuid)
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
    'splits', COALESCE((
      SELECT pg_catalog.jsonb_agg(
        pg_catalog.jsonb_build_object(
          'id', split_set.id,
          'bill_id', split_set.bill_id,
          'bill_version', split_set.bill_version,
          'revision', split_set.revision,
          'state', split_set.state,
          'is_current',
            split_set.state = 'confirmed'
            AND split_set.bill_version = bill.version
            AND bill.cancelled_at IS NULL,
          'total_paise', split_set.total_paise,
          'has_differences', split_set.has_differences,
          'comparison', split_set.comparison,
          'allocations', COALESCE((
            SELECT pg_catalog.jsonb_agg(
              pg_catalog.jsonb_build_object(
                'id', allocation.id,
                'ordinal', allocation.ordinal,
                'kind', allocation.kind,
                'line_id', allocation.line_id,
                'work_order_id', allocation.work_order_id,
                'description', allocation.description,
                'quantity_thousandths', allocation.quantity_thousandths,
                'amount_paise', allocation.amount_paise,
                'expected_order_version', allocation.expected_order_version,
                'expected_line_revision', allocation.expected_line_revision
              )
              ORDER BY allocation.ordinal
            )
            FROM public.vendor_invoice_allocations AS allocation
            WHERE allocation.society_id = p_society_id
              AND allocation.split_set_id = split_set.id
          ), '[]'::jsonb),
          'created_at', split_set.created_at,
          'created_by_name', private.vendor_person(split_set.created_by),
          'replaced_at', split_set.replaced_at,
          'replaced_by_name', private.vendor_person(split_set.replaced_by),
          'replacement_id', split_set.replacement_id
        )
        ORDER BY split_set.created_at, split_set.id
      )
      FROM public.vendor_invoice_split_sets AS split_set
      JOIN public.vendor_bills AS bill
        ON bill.society_id = split_set.society_id
        AND bill.id = split_set.bill_id
      WHERE split_set.society_id = p_society_id
    ), '[]'::jsonb)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.vendor_invoice_splits_get(uuid)
  FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.vendor_invoice_splits_get(uuid)
  TO authenticated;
