-- P75B: bind permitted AMC and vendor evidence without copying source state or money.
ALTER TABLE public.vendor_invoice_allocations
  ADD CONSTRAINT vendor_invoice_allocations_society_id_id_key
  UNIQUE (society_id, id);

CREATE TABLE public.repair_source_links (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  society_id uuid NOT NULL REFERENCES public.societies (id) ON DELETE RESTRICT,
  repair_id uuid NOT NULL,
  source_kind text NOT NULL CHECK (source_kind IN ('amc_stop', 'vendor_order_line')),
  amc_stop_id uuid,
  vendor_order_line_id uuid,
  invoice_allocation_id uuid,
  captured_source_version timestamptz,
  captured_line_revision integer,
  captured_order_version integer,
  captured_invoice_split_revision integer,
  linked_at timestamptz NOT NULL DEFAULT now(),
  linked_by uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  client_request_id uuid NOT NULL,
  CONSTRAINT repair_source_links_repair_fkey
    FOREIGN KEY (society_id, repair_id)
    REFERENCES public.request_repairs (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT repair_source_links_amc_fkey
    FOREIGN KEY (society_id, amc_stop_id)
    REFERENCES public.amc_service_stops (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT repair_source_links_order_line_fkey
    FOREIGN KEY (society_id, vendor_order_line_id)
    REFERENCES public.vendor_order_lines (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT repair_source_links_invoice_fkey
    FOREIGN KEY (society_id, invoice_allocation_id)
    REFERENCES public.vendor_invoice_allocations (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT repair_source_links_kind_check CHECK (
    (
      source_kind = 'amc_stop'
      AND amc_stop_id IS NOT NULL
      AND captured_source_version IS NOT NULL
      AND vendor_order_line_id IS NULL
      AND invoice_allocation_id IS NULL
      AND captured_line_revision IS NULL
      AND captured_order_version IS NULL
      AND captured_invoice_split_revision IS NULL
    )
    OR (
      source_kind = 'vendor_order_line'
      AND vendor_order_line_id IS NOT NULL
      AND amc_stop_id IS NULL
      AND captured_source_version IS NULL
      AND captured_line_revision IS NOT NULL
      AND captured_order_version IS NOT NULL
    )
  ),
  CONSTRAINT repair_source_links_society_id_id_key UNIQUE (society_id, id),
  CONSTRAINT repair_source_links_retry_key
    UNIQUE (society_id, linked_by, client_request_id)
);

CREATE INDEX repair_source_links_repair_idx
  ON public.repair_source_links (society_id, repair_id, linked_at);
CREATE INDEX repair_source_links_amc_idx
  ON public.repair_source_links (society_id, amc_stop_id)
  WHERE amc_stop_id IS NOT NULL;
CREATE INDEX repair_source_links_vendor_idx
  ON public.repair_source_links (society_id, vendor_order_line_id)
  WHERE vendor_order_line_id IS NOT NULL;
CREATE UNIQUE INDEX repair_source_links_amc_one_idx
  ON public.repair_source_links (society_id, repair_id, amc_stop_id)
  WHERE amc_stop_id IS NOT NULL;
CREATE UNIQUE INDEX repair_source_links_vendor_one_idx
  ON public.repair_source_links (society_id, repair_id, vendor_order_line_id)
  WHERE vendor_order_line_id IS NOT NULL;

ALTER TABLE public.repair_source_links ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.repair_source_links
  FROM PUBLIC, anon, authenticated, service_role;
CREATE POLICY repair_source_links_no_direct_access
  ON public.repair_source_links
  FOR ALL TO authenticated USING (false) WITH CHECK (false);

CREATE FUNCTION public.request_repair_source_link(
  p_society_id uuid,
  p_repair_id uuid,
  p_source_kind text,
  p_source_id uuid,
  p_invoice_allocation_id uuid,
  p_expected_version integer,
  p_client_request_id uuid,
  p_request_trace text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  repair public.request_repairs;
  saved public.repair_source_links;
  source_version timestamptz;
  captured_line_set public.vendor_order_line_sets;
  work_order public.vendor_work_orders;
  captured_allocation public.vendor_invoice_allocations;
  split_set public.vendor_invoice_split_sets;
BEGIN
  repair := private.repair_admin_lock(p_society_id, p_repair_id);
  IF repair.version <> p_expected_version
    OR p_source_kind NOT IN ('amc_stop', 'vendor_order_line')
    OR p_source_id IS NULL OR p_client_request_id IS NULL
  THEN
    RAISE EXCEPTION 'The repair source link changed.'
      USING ERRCODE = '23505', HINT = 'stale_record';
  END IF;
  SELECT * INTO saved FROM public.repair_source_links
  WHERE society_id = p_society_id
    AND linked_by = auth.uid()
    AND client_request_id = p_client_request_id;
  IF FOUND THEN
    IF (
      saved.source_kind <> p_source_kind
      OR COALESCE(saved.amc_stop_id, saved.vendor_order_line_id) <> p_source_id
      OR saved.invoice_allocation_id IS DISTINCT FROM p_invoice_allocation_id
    ) THEN
      RAISE EXCEPTION 'This source retry key belongs to another link.'
        USING ERRCODE = '23505', HINT = 'invalid_state';
    END IF;
    RETURN jsonb_build_object('id', saved.id, 'version', repair.version);
  END IF;
  IF p_source_kind = 'amc_stop' THEN
    IF NOT private.module_enabled(p_society_id, 'amc')
      OR NOT private.has_role(p_society_id, ARRAY['admin']::text[])
    THEN
      RAISE EXCEPTION 'AMC source access is unavailable.' USING ERRCODE = '42501';
    END IF;
    SELECT contract.updated_at INTO source_version
    FROM public.amc_service_stops AS stop
    JOIN public.amc_service_plans AS plan
      ON plan.society_id = stop.society_id AND plan.id = stop.plan_id
    JOIN public.amc_contracts AS contract
      ON contract.society_id = plan.society_id AND contract.id = plan.contract_id
    WHERE stop.society_id = p_society_id AND stop.id = p_source_id;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'AMC service stop not found.' USING ERRCODE = 'P0002';
    END IF;
    INSERT INTO public.repair_source_links (
      society_id, repair_id, source_kind, amc_stop_id,
      captured_source_version, linked_by, client_request_id
    ) VALUES (
      p_society_id, repair.id, 'amc_stop', p_source_id,
      source_version, auth.uid(), p_client_request_id
    ) RETURNING * INTO saved;
  ELSE
    IF NOT private.module_enabled(p_society_id, 'vendor') THEN
      RAISE EXCEPTION 'Vendor source access is unavailable.' USING ERRCODE = '42501';
    END IF;
    SELECT line_set.* INTO captured_line_set
    FROM public.vendor_order_lines AS line
    JOIN public.vendor_order_line_sets AS line_set
      ON line_set.society_id = line.society_id
      AND line_set.id = line.line_set_id
    WHERE line.society_id = p_society_id AND line.id = p_source_id
      AND line_set.state = 'confirmed'
    FOR UPDATE OF line_set;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'A confirmed vendor order line is required.'
        USING ERRCODE = 'P0002';
    END IF;
    SELECT * INTO work_order FROM public.vendor_work_orders
    WHERE society_id = p_society_id     AND id = captured_line_set.work_order_id
    FOR UPDATE;
    IF p_invoice_allocation_id IS NOT NULL THEN
      SELECT allocation.* INTO captured_allocation
      FROM public.vendor_invoice_allocations AS allocation
      JOIN public.vendor_invoice_split_sets AS split
        ON split.society_id = allocation.society_id
        AND split.id = allocation.split_set_id
      WHERE allocation.society_id = p_society_id
        AND allocation.id = p_invoice_allocation_id
        AND allocation.line_id = p_source_id
        AND split.state = 'confirmed'
      FOR UPDATE OF split;
      IF NOT FOUND THEN
        RAISE EXCEPTION 'The invoice must contain a current allocation for this line.'
          USING ERRCODE = 'P0002';
      END IF;
      SELECT * INTO split_set FROM public.vendor_invoice_split_sets
      WHERE society_id = p_society_id AND id = captured_allocation.split_set_id;
    END IF;
    INSERT INTO public.repair_source_links (
      society_id, repair_id, source_kind, vendor_order_line_id,
      invoice_allocation_id, captured_line_revision, captured_order_version,
      captured_invoice_split_revision, linked_by, client_request_id
    ) VALUES (
      p_society_id, repair.id, 'vendor_order_line', p_source_id,
      p_invoice_allocation_id, captured_line_set.revision, work_order.version,
      split_set.revision, auth.uid(), p_client_request_id
    ) RETURNING * INTO saved;
  END IF;
  UPDATE public.request_repairs
  SET version = version + 1
  WHERE society_id = p_society_id AND id = repair.id;
  INSERT INTO public.repair_events (
    society_id, repair_id, event_type, actor_id, effective_revision, data,
    client_request_id
  ) VALUES (
    p_society_id, repair.id, 'source_linked', auth.uid(), repair.version + 1,
    jsonb_build_object(
      'source_link_id', saved.id,
      'source_kind', p_source_kind
    ),
    p_client_request_id
  );
  RETURN jsonb_build_object('id', saved.id, 'version', repair.version + 1);
END;
$$;

CREATE FUNCTION public.request_repair_source_choices(p_society_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT private.has_role(p_society_id, ARRAY['admin']::text[])
    OR NOT private.module_enabled(p_society_id, 'service_request')
  THEN
    RAISE EXCEPTION 'Repair source choices are not available.'
      USING ERRCODE = '42501';
  END IF;
  RETURN jsonb_build_object(
    'amc', CASE WHEN private.module_enabled(p_society_id, 'amc') THEN
      COALESCE((
        SELECT jsonb_agg(jsonb_build_object(
          'id', stop.id,
          'title', stop.scope_label,
          'contract', contract.asset_label
        ) ORDER BY contract.asset_label, stop.scope_label)
        FROM public.amc_service_stops AS stop
        JOIN public.amc_service_plans AS plan
          ON plan.society_id = stop.society_id AND plan.id = stop.plan_id
        JOIN public.amc_contracts AS contract
          ON contract.society_id = plan.society_id
          AND contract.id = plan.contract_id
        WHERE stop.society_id = p_society_id
      ), '[]'::jsonb)
      ELSE '[]'::jsonb END,
    'vendor_lines', CASE WHEN private.module_enabled(p_society_id, 'vendor') THEN
      COALESCE((
        SELECT jsonb_agg(jsonb_build_object(
          'id', line.id,
          'title', line.description,
          'order_number', work_order.number,
          'invoices', COALESCE((
            SELECT jsonb_agg(jsonb_build_object(
              'allocation_id', allocation.id,
              'invoice_number', bill.invoice_number,
              'amount_paise', allocation.amount_paise
            ) ORDER BY split.revision DESC, bill.invoice_number)
            FROM public.vendor_invoice_allocations AS allocation
            JOIN public.vendor_invoice_split_sets AS split
              ON split.society_id = allocation.society_id
              AND split.id = allocation.split_set_id
              AND split.state = 'confirmed'
            JOIN public.vendor_bills AS bill
              ON bill.society_id = split.society_id AND bill.id = split.bill_id
            WHERE allocation.society_id = p_society_id
              AND allocation.line_id = line.id
          ), '[]'::jsonb)
        ) ORDER BY work_order.number, line.ordinal)
        FROM public.vendor_order_lines AS line
        JOIN public.vendor_order_line_sets AS line_set
          ON line_set.society_id = line.society_id
          AND line_set.id = line.line_set_id
          AND line_set.state = 'confirmed'
        JOIN public.vendor_work_orders AS work_order
          ON work_order.society_id = line_set.society_id
          AND work_order.id = line_set.work_order_id
        WHERE line.society_id = p_society_id
      ), '[]'::jsonb)
      ELSE '[]'::jsonb END
  );
END;
$$;

CREATE FUNCTION public.request_repair_stock_choices(p_society_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT private.has_role(
    p_society_id, ARRAY['admin', 'hk_supervisor']::text[]
  ) OR NOT private.module_enabled(p_society_id, 'housekeeping') THEN
    RAISE EXCEPTION 'Repair stock choices are not available.'
      USING ERRCODE = '42501';
  END IF;
  IF NOT private.module_enabled(p_society_id, 'service_request') THEN
    RETURN '[]'::jsonb;
  END IF;
  RETURN COALESCE((
    SELECT jsonb_agg(jsonb_build_object(
      'repair_id', repair.id,
      'version', repair.version,
      'summary', request.description
    ) ORDER BY repair.updated_at DESC)
    FROM public.request_repairs AS repair
    JOIN public.service_requests AS request
      ON request.society_id = repair.society_id
      AND request.id = repair.primary_request_id
    WHERE repair.society_id = p_society_id
      AND repair.responsibility IN ('society', 'contract')
      AND repair.state NOT IN ('closed', 'cancelled', 'unverified')
  ), '[]'::jsonb);
END;
$$;

CREATE FUNCTION public.request_repair_get(
  p_society_id uuid,
  p_request_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  repair public.request_repairs;
  boundary timestamptz;
  is_admin boolean;
BEGIN
  IF NOT private.repair_request_visible(p_society_id, p_request_id) THEN
    RAISE EXCEPTION 'Repair not found.' USING ERRCODE = 'P0002';
  END IF;
  SELECT requested_repair.* INTO repair
  FROM public.request_repairs AS requested_repair
  JOIN public.repair_report_links AS link
    ON link.society_id = requested_repair.society_id
    AND link.repair_id = requested_repair.id
    AND link.request_id = p_request_id
    AND link.unlinked_at IS NULL
  WHERE requested_repair.society_id = p_society_id;
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;
  is_admin := private.has_role(p_society_id, ARRAY['admin']::text[]);
  boundary := private.repair_history_boundary(p_society_id, repair.id);
  RETURN jsonb_build_object(
    'id', repair.id,
    'responsibility', repair.responsibility,
    'state', repair.state,
    'version', repair.version,
    'current_estimate_revision', repair.current_estimate_revision,
    'primary_request_id', repair.primary_request_id,
    'warranty_terms', repair.warranty_terms,
    'warranty_end_date', repair.warranty_end_date,
    'linked_reports', CASE WHEN is_admin THEN COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'id', link.id, 'request_id', link.request_id, 'audience', link.audience
      ) ORDER BY link.linked_at)
      FROM public.repair_report_links AS link
      WHERE link.society_id = p_society_id
        AND link.repair_id = repair.id AND link.unlinked_at IS NULL
    ), '[]'::jsonb) ELSE jsonb_build_array(jsonb_build_object(
      'id', (
        SELECT link.id FROM public.repair_report_links AS link
        WHERE link.society_id = p_society_id AND link.repair_id = repair.id
          AND link.request_id = p_request_id AND link.unlinked_at IS NULL
      ),
      'request_id', p_request_id,
      'audience', CASE WHEN repair.responsibility = 'private'
        THEN 'private' ELSE 'common' END
    )) END,
    'participants', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'id', participant.id,
        'occupancy_id', participant.occupancy_id,
        'membership_id', participant.membership_id,
        'kind', participant.kind,
        'relationship', occupant.relationship,
        'name', profile.full_name,
        'family_permission', participant.family_permission
      ) ORDER BY participant.kind, profile.full_name)
      FROM public.repair_participants AS participant
      JOIN public.unit_occupants AS occupant
        ON occupant.society_id = participant.society_id
        AND occupant.id = participant.occupancy_id
      JOIN public.memberships AS membership
        ON membership.society_id = participant.society_id
        AND membership.id = participant.membership_id
      LEFT JOIN public.profiles AS profile ON profile.id = membership.user_id
      WHERE participant.society_id = p_society_id
        AND participant.repair_id = repair.id
        AND occupant.status = 'active' AND membership.status = 'active'
    ), '[]'::jsonb),
    'estimates', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'id', estimate.id, 'revision', estimate.revision, 'payer', estimate.payer,
        'scope', estimate.scope, 'labour_paise', estimate.labour_paise,
        'material_ceiling_paise', estimate.material_ceiling_paise,
        'total_paise', estimate.total_paise, 'state', estimate.state,
        'proposed_at', estimate.proposed_at
      ) ORDER BY estimate.revision DESC)
      FROM public.repair_estimates AS estimate
      WHERE estimate.society_id = p_society_id
        AND estimate.repair_id = repair.id
        AND (is_admin OR estimate.revision = repair.current_estimate_revision)
    ), '[]'::jsonb),
    'stages', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'id', stage.id, 'ordinal', stage.ordinal, 'title', stage.title,
        'checkpoint_required', stage.checkpoint_required,
        'final_required', stage.final_required, 'state', stage.state
      ) ORDER BY stage.ordinal)
      FROM public.repair_stages AS stage
      WHERE stage.society_id = p_society_id AND stage.repair_id = repair.id
    ), '[]'::jsonb),
    'visits', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'id', visit.id, 'stage_id', visit.stage_id,
        'proposed_from', visit.proposed_from, 'proposed_to', visit.proposed_to,
        'state', visit.state, 'attempt_number', visit.attempt_number,
        'pass_approval_id', visit.pass_approval_id
      ) ORDER BY visit.proposed_from)
      FROM public.repair_visits AS visit
      WHERE visit.society_id = p_society_id AND visit.repair_id = repair.id
        AND (is_admin OR boundary IS NULL OR EXISTS (
          SELECT 1 FROM public.repair_events AS event
          WHERE event.society_id = visit.society_id
            AND event.repair_id = visit.repair_id
            AND event.event_type = 'visit_proposed'
            AND event.data->>'visit_id' = visit.id::text
            AND event.created_at >= boundary
        ))
    ), '[]'::jsonb),
    'attempts', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'id', attempt.id, 'stage_id', attempt.stage_id,
        'attempt_number', attempt.attempt_number,
        'submitted_by', attempt.submitted_by,
        'submitted_at', attempt.submitted_at,
        'work_note', attempt.work_note,
        'evidence_reference', attempt.evidence_reference,
        'check_state', attempt.check_state
      ) ORDER BY attempt.submitted_at)
      FROM public.repair_stage_attempts AS attempt
      WHERE attempt.society_id = p_society_id AND attempt.repair_id = repair.id
        AND (is_admin OR boundary IS NULL OR attempt.submitted_at >= boundary)
    ), '[]'::jsonb),
    'checks', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'attempt_id', check_row.attempt_id, 'result', check_row.result,
        'defects', check_row.defects, 'verifier_id', check_row.verifier_id,
        'verifier_kind', check_row.verifier_kind, 'checked_at', check_row.checked_at
      ) ORDER BY check_row.checked_at)
      FROM public.repair_stage_checks AS check_row
      WHERE check_row.society_id = p_society_id
        AND check_row.repair_id = repair.id
        AND (is_admin OR boundary IS NULL OR check_row.checked_at >= boundary)
    ), '[]'::jsonb),
    'stock', CASE WHEN is_admin THEN COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'id', link.id, 'link_kind', link.link_kind, 'item_name', item.name,
        'quantity', transaction.quantity,
        'unit_of_measure', item.unit_of_measure,
        'effective_date', transaction.effective_date
      ) ORDER BY transaction.effective_date, link.linked_at)
      FROM public.repair_stock_links AS link
      JOIN public.housekeeping_transactions AS transaction
        ON transaction.society_id = link.society_id
        AND transaction.id = link.transaction_id
      JOIN public.housekeeping_items AS item
        ON item.society_id = transaction.society_id AND item.id = transaction.item_id
      WHERE link.society_id = p_society_id AND link.repair_id = repair.id
    ), '[]'::jsonb) ELSE '[]'::jsonb END,
    'costs', CASE WHEN is_admin THEN COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'id', cost.id, 'kind', cost.kind, 'description', cost.description,
        'amount_paise', cost.amount_paise,
        'evidence_reference', cost.evidence_reference,
        'effective_date', cost.effective_date
      ) ORDER BY cost.effective_date, cost.recorded_at)
      FROM public.repair_cost_evidence AS cost
      WHERE cost.society_id = p_society_id AND cost.repair_id = repair.id
    ), '[]'::jsonb) ELSE '[]'::jsonb END,
    'sources', CASE WHEN is_admin THEN COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'id', source.id,
        'source_kind', source.source_kind,
        'source_id', COALESCE(source.amc_stop_id, source.vendor_order_line_id),
        'title', CASE WHEN source.source_kind = 'amc_stop' THEN stop.scope_label
          ELSE line.description END,
        'source_available', CASE WHEN source.source_kind = 'amc_stop'
          THEN private.module_enabled(source.society_id, 'amc') AND stop.id IS NOT NULL
          ELSE private.module_enabled(source.society_id, 'vendor') AND line.id IS NOT NULL END,
        'source_changed', CASE WHEN source.source_kind = 'amc_stop'
          THEN contract.updated_at IS DISTINCT FROM source.captured_source_version
          ELSE line_set.revision IS DISTINCT FROM source.captured_line_revision
            OR work_order.version IS DISTINCT FROM source.captured_order_version END,
        'invoice_available', allocation.id IS NOT NULL AND split.state = 'confirmed'
          AND bill.cancelled_at IS NULL,
        'invoice_changed', CASE WHEN source.source_kind = 'vendor_order_line' THEN
          allocation.id IS NULL OR split.state <> 'confirmed'
          OR split.revision IS DISTINCT FROM source.captured_invoice_split_revision
          OR split.bill_version IS DISTINCT FROM bill.version
          ELSE false END,
        'invoice_number', bill.invoice_number,
        'invoice_amount_paise', allocation.amount_paise
      ) ORDER BY source.linked_at)
      FROM public.repair_source_links AS source
      LEFT JOIN public.amc_service_stops AS stop
        ON stop.society_id = source.society_id AND stop.id = source.amc_stop_id
      LEFT JOIN public.amc_service_plans AS plan
        ON plan.society_id = stop.society_id AND plan.id = stop.plan_id
      LEFT JOIN public.amc_contracts AS contract
        ON contract.society_id = plan.society_id AND contract.id = plan.contract_id
      LEFT JOIN public.vendor_order_lines AS line
        ON line.society_id = source.society_id
        AND line.id = source.vendor_order_line_id
      LEFT JOIN public.vendor_order_line_sets AS line_set
        ON line_set.society_id = line.society_id AND line_set.id = line.line_set_id
      LEFT JOIN public.vendor_work_orders AS work_order
        ON work_order.society_id = line_set.society_id
        AND work_order.id = line_set.work_order_id
      LEFT JOIN public.vendor_invoice_allocations AS allocation
        ON allocation.society_id = source.society_id
        AND allocation.id = source.invoice_allocation_id
      LEFT JOIN public.vendor_invoice_split_sets AS split
        ON split.society_id = allocation.society_id
        AND split.id = allocation.split_set_id
      LEFT JOIN public.vendor_bills AS bill
        ON bill.society_id = split.society_id AND bill.id = split.bill_id
      WHERE source.society_id = p_society_id AND source.repair_id = repair.id
    ), '[]'::jsonb) ELSE '[]'::jsonb END,
    'events', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'id', event.id, 'event_type', event.event_type,
        'actor_id', event.actor_id, 'actor_name', profile.full_name,
        'note', event.note, 'data', event.data, 'created_at', event.created_at
      ) ORDER BY event.created_at, event.id)
      FROM public.repair_events AS event
      LEFT JOIN public.profiles AS profile ON profile.id = event.actor_id
      WHERE event.society_id = p_society_id AND event.repair_id = repair.id
        AND (is_admin OR boundary IS NULL OR event.created_at >= boundary)
    ), '[]'::jsonb)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.request_repair_source_link(
  uuid, uuid, text, uuid, uuid, integer, uuid, text
), public.request_repair_source_choices(uuid),
  public.request_repair_stock_choices(uuid),
  public.request_repair_get(uuid, uuid)
  FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.request_repair_source_link(
  uuid, uuid, text, uuid, uuid, integer, uuid, text
), public.request_repair_source_choices(uuid),
  public.request_repair_stock_choices(uuid),
  public.request_repair_get(uuid, uuid)
  TO authenticated;
