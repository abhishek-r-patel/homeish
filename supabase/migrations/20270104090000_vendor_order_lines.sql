-- P74.1: explicit itemisation states, fixed line totals and legacy-unknown handling.
CREATE TABLE public.vendor_order_line_sets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  society_id uuid NOT NULL REFERENCES public.societies (id) ON DELETE RESTRICT,
  work_order_id uuid NOT NULL,
  revision integer NOT NULL CHECK (revision > 0),
  state text NOT NULL CHECK (
    state IN ('legacy_unitemised', 'draft', 'confirmed')
  ),
  itemisation_reason text,
  confirmed_at timestamptz,
  confirmed_by uuid REFERENCES public.profiles (id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  client_request_id uuid,
  CONSTRAINT vendor_order_line_sets_order_same_society_fkey
    FOREIGN KEY (society_id, work_order_id)
    REFERENCES public.vendor_work_orders (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT vendor_order_line_sets_order_revision_key
    UNIQUE (society_id, work_order_id, revision),
  CONSTRAINT vendor_order_line_sets_society_id_id_key UNIQUE (society_id, id),
  CONSTRAINT vendor_order_line_sets_actor_request_key
    UNIQUE (society_id, created_by, client_request_id),
  CONSTRAINT vendor_order_line_sets_confirmation_check CHECK (
    (
      state = 'confirmed'
      AND confirmed_at IS NOT NULL
      AND confirmed_by IS NOT NULL
    )
    OR (
      state <> 'confirmed'
      AND confirmed_at IS NULL
      AND confirmed_by IS NULL
    )
  ),
  CONSTRAINT vendor_order_line_sets_reason_check CHECK (
    itemisation_reason IS NULL
    OR (
      itemisation_reason = btrim(itemisation_reason)
      AND char_length(itemisation_reason) BETWEEN 5 AND 500
    )
  )
);

CREATE INDEX vendor_order_line_sets_order_idx
  ON public.vendor_order_line_sets (society_id, work_order_id, revision DESC);
CREATE UNIQUE INDEX vendor_order_line_sets_current_key
  ON public.vendor_order_line_sets (society_id, work_order_id)
  WHERE state IN ('draft', 'confirmed');

CREATE TABLE public.vendor_order_lines (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  society_id uuid NOT NULL REFERENCES public.societies (id) ON DELETE RESTRICT,
  line_set_id uuid NOT NULL,
  ordinal integer NOT NULL CHECK (ordinal > 0),
  kind text NOT NULL CHECK (kind IN ('goods', 'service')),
  description text NOT NULL,
  unit text NOT NULL,
  quantity_thousandths integer NOT NULL CHECK (quantity_thousandths > 0),
  amount_paise bigint NOT NULL CHECK (
    amount_paise BETWEEN 1 AND 999999999999999
  ),
  CONSTRAINT vendor_order_lines_set_same_society_fkey
    FOREIGN KEY (society_id, line_set_id)
    REFERENCES public.vendor_order_line_sets (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT vendor_order_lines_set_ordinal_key
    UNIQUE (society_id, line_set_id, ordinal),
  CONSTRAINT vendor_order_lines_society_id_id_key UNIQUE (society_id, id),
  CONSTRAINT vendor_order_lines_description_check CHECK (
    description = btrim(description)
    AND char_length(description) BETWEEN 1 AND 500
  ),
  CONSTRAINT vendor_order_lines_unit_check CHECK (
    unit = btrim(unit)
    AND char_length(unit) BETWEEN 1 AND 40
  )
);

CREATE INDEX vendor_order_lines_set_idx
  ON public.vendor_order_lines (society_id, line_set_id, ordinal);

ALTER TABLE public.vendor_order_line_sets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vendor_order_lines ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.vendor_order_line_sets, public.vendor_order_lines
  FROM PUBLIC, anon, authenticated, service_role;
CREATE POLICY vendor_order_line_sets_no_direct_access
  ON public.vendor_order_line_sets
  FOR ALL TO authenticated USING (false) WITH CHECK (false);
CREATE POLICY vendor_order_lines_no_direct_access
  ON public.vendor_order_lines
  FOR ALL TO authenticated USING (false) WITH CHECK (false);

CREATE FUNCTION private.vendor_work_order_payload(
  p_purchase_request_id uuid,
  p_description text,
  p_value_paise bigint,
  p_issued_on date,
  p_due_on date
)
RETURNS jsonb
LANGUAGE sql
IMMUTABLE
SET search_path = ''
AS $$
  SELECT pg_catalog.jsonb_build_object(
    'purchase_request_id', p_purchase_request_id,
    'description', btrim(p_description),
    'value_paise', p_value_paise,
    'issued_on', p_issued_on,
    'due_on', p_due_on
  )
$$;

REVOKE ALL ON FUNCTION private.vendor_work_order_payload(uuid, text, bigint, date, date)
  FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.vendor_work_order_create(
  p_society_id uuid,
  p_purchase_request_id uuid,
  p_description text,
  p_value_paise bigint,
  p_issued_on date,
  p_due_on date,
  p_client_request_id uuid,
  p_request_id text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  request public.vendor_purchase_requests;
  quote public.vendor_quotes;
  existing public.vendor_work_orders;
  issue_date date;
  issue_year integer;
  next_sequence integer;
  clean_description text;
  order_value bigint;
  new_row public.vendor_work_orders;
  incoming_payload jsonb;
  existing_payload jsonb;
BEGIN
  PERFORM private.vendor_write_begin(p_society_id, ARRAY['admin']);
  IF p_client_request_id IS NULL THEN
    RAISE EXCEPTION 'Request id is required.' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO existing
  FROM public.vendor_work_orders
  WHERE society_id = p_society_id
    AND created_by = auth.uid()
    AND client_request_id = p_client_request_id;
  IF FOUND THEN
    SELECT * INTO request
    FROM public.vendor_purchase_requests
    WHERE society_id = p_society_id
      AND id = p_purchase_request_id;
    IF NOT FOUND OR request.selected_quote_id IS NULL THEN
      RAISE EXCEPTION 'Purchase request not found.' USING ERRCODE = 'P0002';
    END IF;
    SELECT * INTO quote
    FROM public.vendor_quotes
    WHERE society_id = p_society_id
      AND id = request.selected_quote_id;
    incoming_payload := private.vendor_work_order_payload(
      p_purchase_request_id, COALESCE(p_description, request.title),
      COALESCE(p_value_paise, quote.amount_paise),
      COALESCE(p_issued_on, existing.issued_on), p_due_on
    );
    existing_payload := private.vendor_work_order_payload(
      existing.purchase_request_id, existing.description, existing.value_paise,
      existing.issued_on, existing.due_on
    );
    IF incoming_payload IS DISTINCT FROM existing_payload THEN
      RAISE EXCEPTION 'This retry key belongs to another work order.'
        USING ERRCODE = '23505';
    END IF;
    RETURN existing.id;
  END IF;
  SELECT * INTO request
  FROM public.vendor_purchase_requests
  WHERE society_id = p_society_id AND id = p_purchase_request_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Purchase request not found.' USING ERRCODE = 'P0002';
  END IF;
  IF request.status <> 'approved' OR request.selected_quote_id IS NULL THEN
    RAISE EXCEPTION 'Only an approved purchase request can get a work order.'
      USING ERRCODE = '22023';
  END IF;
  IF EXISTS (
    SELECT 1
    FROM public.vendor_work_orders
    WHERE society_id = p_society_id
      AND purchase_request_id = request.id
      AND status <> 'cancelled'
  ) THEN
    RAISE EXCEPTION 'This purchase request already has a work order.'
      USING ERRCODE = '23505';
  END IF;
  SELECT * INTO quote
  FROM public.vendor_quotes
  WHERE society_id = p_society_id AND id = request.selected_quote_id;
  clean_description := private.vendor_clean_text(
    COALESCE(p_description, request.title), 2000, 'a description', true
  );
  order_value := COALESCE(p_value_paise, quote.amount_paise);
  IF order_value IS NULL OR order_value NOT BETWEEN 1 AND 999999999999999 THEN
    RAISE EXCEPTION 'Enter a valid work-order value.' USING ERRCODE = '22023';
  END IF;
  issue_date := COALESCE(
    p_issued_on, private.housekeeping_local_date(p_society_id)
  );
  IF p_due_on < issue_date THEN
    RAISE EXCEPTION 'The due date must be on or after the issue date.'
      USING ERRCODE = '22023';
  END IF;
  issue_year := extract(year FROM issue_date)::integer;
  PERFORM pg_advisory_xact_lock(
    hashtextextended(
      'vendor-work-orders:' || p_society_id::text || ':' || issue_year::text,
      0
    )
  );
  SELECT COALESCE(max(sequence), 0) + 1 INTO next_sequence
  FROM public.vendor_work_orders
  WHERE society_id = p_society_id AND order_year = issue_year;
  INSERT INTO public.vendor_work_orders (
    society_id, number, order_year, sequence, purchase_request_id,
    vendor_id, description, value_paise, issued_on, due_on,
    client_request_id, created_by, updated_by
  )
  VALUES (
    p_society_id,
    'WO-' || issue_year::text || '-' || lpad(next_sequence::text, 4, '0'),
    issue_year, next_sequence, request.id, quote.vendor_id,
    clean_description, order_value, issue_date, p_due_on,
    p_client_request_id, auth.uid(), auth.uid()
  )
  RETURNING * INTO new_row;
  INSERT INTO public.vendor_order_line_sets (
    society_id, work_order_id, revision, state, itemisation_reason,
    created_by
  )
  VALUES (
    p_society_id, new_row.id, 1, 'draft', NULL, auth.uid()
  );

  PERFORM private.vendor_audit_change(
    p_society_id, 'work_order.create', 'vendor_work_order', new_row.id,
    NULL, to_jsonb(new_row) - 'client_request_id', NULL, p_request_id
  );
  RETURN new_row.id;
END;
$$;

REVOKE ALL ON FUNCTION public.vendor_work_order_create(
  uuid, uuid, text, bigint, date, date, uuid, text
) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.vendor_work_order_create(
  uuid, uuid, text, bigint, date, date, uuid, text
) TO authenticated;

ALTER FUNCTION public.vendor_work_orders_get(uuid, uuid)
  SET SCHEMA private;
ALTER FUNCTION private.vendor_work_orders_get(uuid, uuid)
  RENAME TO vendor_work_orders_get_base;
REVOKE ALL ON FUNCTION private.vendor_work_orders_get_base(uuid, uuid)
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
    SELECT private.vendor_work_orders_get_base(
      p_society_id, p_vendor_id
    ) AS value
  )
  SELECT pg_catalog.jsonb_set(
    base.value,
    '{work_orders}',
    COALESCE((
      SELECT pg_catalog.jsonb_agg(
        source.order_json || pg_catalog.jsonb_build_object(
          'itemisation_state', line_set.state,
          'line_set_id', line_set.id,
          'line_set_revision', line_set.revision,
          'order_lines', COALESCE((
            SELECT pg_catalog.jsonb_agg(
              pg_catalog.jsonb_build_object(
                'id', line.id,
                'ordinal', line.ordinal,
                'kind', line.kind,
                'description', line.description,
                'unit', line.unit,
                'quantity_thousandths', line.quantity_thousandths,
                'amount_paise', line.amount_paise
              )
              ORDER BY line.ordinal, line.id
            )
            FROM public.vendor_order_lines AS line
            WHERE line.society_id = p_society_id
              AND line.line_set_id = line_set.id
          ), '[]'::jsonb)
        )
        ORDER BY source.position
      )
      FROM pg_catalog.jsonb_array_elements(base.value->'work_orders')
        WITH ORDINALITY AS source(order_json, position)
      JOIN LATERAL (
        SELECT line_set.*
        FROM public.vendor_order_line_sets AS line_set
        WHERE line_set.society_id = p_society_id
          AND line_set.work_order_id = (source.order_json->>'id')::uuid
        ORDER BY line_set.revision DESC, line_set.id DESC
        LIMIT 1
      ) AS line_set ON true
    ), '[]'::jsonb)
  )
  FROM base
$$;

REVOKE ALL ON FUNCTION public.vendor_work_orders_get(uuid, uuid)
  FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.vendor_work_orders_get(uuid, uuid)
  TO authenticated;

INSERT INTO public.vendor_order_line_sets (
  society_id, work_order_id, revision, state, itemisation_reason, created_by
)
SELECT
  work_order.society_id,
  work_order.id,
  1,
  'legacy_unitemised',
  'Existing work order predates P74 itemised evidence.',
  COALESCE(work_order.created_by, work_order.updated_by)
FROM public.vendor_work_orders AS work_order
WHERE NOT EXISTS (
  SELECT 1
  FROM public.vendor_order_line_sets AS line_set
  WHERE line_set.society_id = work_order.society_id
    AND line_set.work_order_id = work_order.id
);

CREATE FUNCTION public.vendor_order_lines_save(
  p_society_id uuid,
  p_work_order_id uuid,
  p_line_set_id uuid,
  p_lines jsonb,
  p_expected_order_version integer,
  p_expected_line_revision integer,
  p_reason text,
  p_client_request_id uuid,
  p_request_id text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  work_order public.vendor_work_orders;
  line_set public.vendor_order_line_sets;
  new_line_set public.vendor_order_line_sets;
  line jsonb;
  item_total bigint := 0;
  saved_line_count integer := 0;
BEGIN
  PERFORM private.vendor_write_begin(p_society_id, ARRAY['admin']);
  IF p_client_request_id IS NULL
    OR p_request_id IS NULL
    OR char_length(p_request_id) NOT BETWEEN 1 AND 128
    OR p_lines IS NULL
    OR pg_catalog.jsonb_typeof(p_lines) <> 'array'
    OR pg_catalog.jsonb_array_length(p_lines) NOT BETWEEN 1 AND 200
  THEN
    RAISE EXCEPTION 'Add between 1 and 200 order lines.'
      USING ERRCODE = '22023';
  END IF;
  SELECT * INTO work_order
  FROM public.vendor_work_orders
  WHERE society_id = p_society_id AND id = p_work_order_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Work order not found.' USING ERRCODE = 'P0002';
  END IF;
  IF work_order.version <> p_expected_order_version THEN
    RAISE EXCEPTION 'The work order changed. Refresh before itemising.'
      USING ERRCODE = '23505', HINT = 'stale_record';
  END IF;
  IF work_order.status NOT IN ('issued', 'in_progress') THEN
    RAISE EXCEPTION 'Only an issued or in-progress order can be itemised.'
      USING ERRCODE = '23505', HINT = 'invalid_state';
  END IF;
  SELECT * INTO line_set
  FROM public.vendor_order_line_sets
  WHERE society_id = p_society_id
    AND work_order_id = p_work_order_id
    AND id = p_line_set_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Order line set not found.' USING ERRCODE = 'P0002';
  END IF;
  IF line_set.revision <> p_expected_line_revision THEN
    RAISE EXCEPTION 'The order line set changed. Refresh before saving.'
      USING ERRCODE = '23505', HINT = 'stale_record';
  END IF;
  IF line_set.state = 'confirmed' THEN
    RAISE EXCEPTION 'Confirmed order lines cannot be replaced in place.'
      USING ERRCODE = '23505', HINT = 'invalid_state';
  END IF;
  IF line_set.state = 'legacy_unitemised'
    AND (
      p_reason IS NULL
      OR char_length(btrim(p_reason)) NOT BETWEEN 5 AND 500
    )
  THEN
    RAISE EXCEPTION 'Give a reason for itemising legacy order evidence.'
      USING ERRCODE = '22023';
  END IF;
  DELETE FROM public.vendor_order_lines
  WHERE society_id = p_society_id AND line_set_id = line_set.id;
  FOR line IN
    SELECT value FROM pg_catalog.jsonb_array_elements(p_lines)
  LOOP
    IF line->>'kind' IS NULL
      OR line->>'kind' NOT IN ('goods', 'service')
      OR line->>'description' IS NULL
      OR char_length(btrim(line->>'description')) NOT BETWEEN 1 AND 500
      OR line->>'unit' IS NULL
      OR char_length(btrim(line->>'unit')) NOT BETWEEN 1 AND 40
      OR COALESCE(line->>'quantityThousandths', '') !~ '^[1-9][0-9]{0,9}$'
      OR COALESCE(line->>'amountPaise', '') !~ '^[1-9][0-9]{0,14}$'
    THEN
      RAISE EXCEPTION 'Check every order line description, unit, quantity and amount.'
        USING ERRCODE = '22023';
    END IF;
    item_total := item_total + (line->>'amountPaise')::bigint;
    IF item_total > 999999999999999 THEN
      RAISE EXCEPTION 'The order line total is too large.'
        USING ERRCODE = '22023';
    END IF;
    saved_line_count := saved_line_count + 1;
    INSERT INTO public.vendor_order_lines (
      society_id, line_set_id, ordinal, kind, description, unit,
      quantity_thousandths, amount_paise
    )
    VALUES (
      p_society_id, line_set.id, saved_line_count, line->>'kind',
      btrim(line->>'description'), btrim(line->>'unit'),
      (line->>'quantityThousandths')::integer,
      (line->>'amountPaise')::bigint
    );
  END LOOP;
  IF item_total <> work_order.value_paise THEN
    RAISE EXCEPTION 'Order lines must equal the fixed order value.'
      USING ERRCODE = '22023';
  END IF;
  UPDATE public.vendor_order_line_sets
  SET state = 'draft',
      itemisation_reason = COALESCE(btrim(p_reason), itemisation_reason),
      confirmed_at = NULL,
      confirmed_by = NULL
  WHERE id = line_set.id
  RETURNING * INTO new_line_set;
  INSERT INTO public.audit_logs (
    society_id, actor_id, actor_role, action, entity_type, entity_id,
    "after", reason, request_id
  )
  VALUES (
    p_society_id, auth.uid(), 'admin', 'vendor.order_lines_save',
    'vendor_order_line_set', line_set.id::text,
    pg_catalog.jsonb_build_object(
      'work_order_id', p_work_order_id,
      'line_count', saved_line_count,
      'total_paise', item_total
    ),
    btrim(p_reason), p_request_id
  );
  RETURN pg_catalog.jsonb_build_object(
    'line_set_id', new_line_set.id,
    'revision', new_line_set.revision,
    'state', new_line_set.state,
    'line_count', saved_line_count,
    'total_paise', item_total
  );
END;
$$;

REVOKE ALL ON FUNCTION public.vendor_order_lines_save(
  uuid, uuid, uuid, jsonb, integer, integer, text, uuid, text
) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.vendor_order_lines_save(
  uuid, uuid, uuid, jsonb, integer, integer, text, uuid, text
) TO authenticated;

CREATE FUNCTION public.vendor_order_lines_confirm(
  p_society_id uuid,
  p_line_set_id uuid,
  p_expected_order_version integer,
  p_expected_line_revision integer,
  p_request_id text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  line_set public.vendor_order_line_sets;
  work_order public.vendor_work_orders;
  line_total bigint;
BEGIN
  PERFORM private.vendor_write_begin(p_society_id, ARRAY['admin']);
  SELECT * INTO line_set
  FROM public.vendor_order_line_sets
  WHERE society_id = p_society_id AND id = p_line_set_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Order line set not found.' USING ERRCODE = 'P0002';
  END IF;
  IF line_set.revision <> p_expected_line_revision OR line_set.state <> 'draft' THEN
    RAISE EXCEPTION 'Refresh the current draft line set.'
      USING ERRCODE = '23505', HINT = 'stale_record';
  END IF;
  SELECT * INTO work_order
  FROM public.vendor_work_orders
  WHERE society_id = p_society_id AND id = line_set.work_order_id
  FOR UPDATE;
  IF NOT FOUND OR work_order.version <> p_expected_order_version THEN
    RAISE EXCEPTION 'The work order changed. Refresh before confirming.'
      USING ERRCODE = '23505', HINT = 'stale_record';
  END IF;
  SELECT COALESCE(sum(amount_paise), 0) INTO line_total
  FROM public.vendor_order_lines
  WHERE society_id = p_society_id AND line_set_id = line_set.id;
  IF line_total <> work_order.value_paise THEN
    RAISE EXCEPTION 'Order lines must equal the fixed order value.'
      USING ERRCODE = '22023';
  END IF;
  UPDATE public.vendor_order_line_sets
  SET state = 'confirmed',
      confirmed_at = clock_timestamp(),
      confirmed_by = auth.uid()
  WHERE id = line_set.id
  RETURNING * INTO line_set;
  INSERT INTO public.audit_logs (
    society_id, actor_id, actor_role, action, entity_type, entity_id,
    "after", request_id
  )
  VALUES (
    p_society_id, auth.uid(), 'admin', 'vendor.order_lines_confirm',
    'vendor_order_line_set', line_set.id::text,
    pg_catalog.jsonb_build_object(
      'work_order_id', work_order.id,
      'total_paise', line_total
    ),
    p_request_id
  );
  RETURN pg_catalog.jsonb_build_object(
    'line_set_id', line_set.id,
    'revision', line_set.revision,
    'state', line_set.state,
    'total_paise', line_total
  );
END;
$$;

REVOKE ALL ON FUNCTION public.vendor_order_lines_confirm(
  uuid, uuid, integer, integer, text
) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.vendor_order_lines_confirm(
  uuid, uuid, integer, integer, text
) TO authenticated;
