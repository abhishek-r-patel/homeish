-- P74.10: certificates, holdbacks, releases and warranty evidence stay internal.
CREATE FUNCTION private.major_works_order_accepted_value(
  p_society_id uuid,
  p_work_order_id uuid
)
RETURNS bigint
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT CASE
    WHEN line_set.state IS DISTINCT FROM 'confirmed' THEN NULL
    ELSE COALESCE(sum(
      floor(
        (
          line.amount_paise::numeric
          * least(
              CASE line.kind
                WHEN 'goods' THEN COALESCE((
                  SELECT sum(
                    (private.vendor_receipt_effect(receipt)->>'accepted')::bigint
                  )
                  FROM public.vendor_receipt_events AS receipt
                  WHERE receipt.society_id = line.society_id
                    AND receipt.line_id = line.id
                    AND receipt.event_kind <> 'reversal'
                    AND NOT EXISTS (
                      SELECT 1
                      FROM public.vendor_receipt_events AS reversal
                      WHERE reversal.society_id = receipt.society_id
                        AND reversal.event_kind = 'reversal'
                        AND reversal.reversal_of_event_id = receipt.id
                    )
                ), 0)
                ELSE COALESCE((
                  SELECT sum(service.submitted_thousandths)
                  FROM public.vendor_service_receipt_events AS service
                  WHERE service.society_id = line.society_id
                    AND service.line_id = line.id
                    AND service.status = 'accepted'
                ), 0)
              END,
              line.quantity_thousandths
            )::numeric
          / line.quantity_thousandths::numeric
        ) + 0.5
      )::bigint
    ), 0)::bigint
  END
  FROM public.vendor_order_line_sets AS line_set
  LEFT JOIN public.vendor_order_lines AS line
    ON line.society_id = line_set.society_id
    AND line.line_set_id = line_set.id
  WHERE line_set.society_id = p_society_id
    AND line_set.work_order_id = p_work_order_id
  GROUP BY line_set.state;
$$;

REVOKE ALL ON FUNCTION private.major_works_order_accepted_value(uuid, uuid)
  FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION public.major_works_commitment_event_save(
  p_society_id uuid,
  p_order_link_id uuid,
  p_event_kind text,
  p_parent_event_id uuid,
  p_amount_paise bigint,
  p_event_on date,
  p_evidence_reference text,
  p_reason text,
  p_warranty_end_on date,
  p_obligation text,
  p_client_request_id uuid,
  p_request_id text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  link public.major_works_order_links;
  work_order public.vendor_work_orders;
  existing public.major_works_commitment_events;
  parent_event public.major_works_commitment_events;
  event public.major_works_commitment_events;
  accepted_value bigint;
  revised_commitment bigint;
  certified bigint;
  held bigint;
  released bigint;
  hold_remaining bigint;
BEGIN
  PERFORM private.major_works_authorize(p_society_id, 'manage');
  SELECT * INTO existing
  FROM public.major_works_commitment_events
  WHERE society_id = p_society_id
    AND recorded_by = auth.uid()
    AND client_request_id = p_client_request_id;
  IF FOUND THEN
    IF existing.order_link_id <> p_order_link_id
      OR existing.event_kind <> p_event_kind
      OR existing.parent_event_id IS DISTINCT FROM p_parent_event_id
      OR existing.amount_paise <> COALESCE(p_amount_paise, 0)
      OR existing.event_on IS DISTINCT FROM p_event_on
      OR existing.evidence_reference IS DISTINCT FROM btrim(p_evidence_reference)
      OR existing.reason IS DISTINCT FROM NULLIF(btrim(p_reason), '')
      OR existing.warranty_end_on IS DISTINCT FROM p_warranty_end_on
      OR existing.obligation IS DISTINCT FROM NULLIF(btrim(p_obligation), '')
    THEN
      RAISE EXCEPTION 'This retry key belongs to another commitment event.'
        USING ERRCODE = '23505';
    END IF;
    RETURN existing.id;
  END IF;
  IF p_event_kind NOT IN (
    'certificate', 'certificate_correction', 'hold', 'hold_release', 'warranty'
  ) THEN
    RAISE EXCEPTION 'Choose a supported commitment event.'
      USING ERRCODE = '22023';
  END IF;
  IF p_evidence_reference IS NULL
    OR char_length(btrim(p_evidence_reference)) NOT BETWEEN 1 AND 200
  THEN
    RAISE EXCEPTION 'Add a supporting evidence reference.'
      USING ERRCODE = '22023';
  END IF;
  SELECT * INTO link
  FROM public.major_works_order_links
  WHERE society_id = p_society_id AND id = p_order_link_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Project commitment link not found.' USING ERRCODE = 'P0002';
  END IF;
  SELECT * INTO work_order
  FROM public.vendor_work_orders
  WHERE society_id = p_society_id AND id = link.work_order_id
  FOR UPDATE;
  accepted_value := private.major_works_order_accepted_value(
    p_society_id, work_order.id
  );
  SELECT work_order.value_paise + COALESCE((
    SELECT sum(current_event.amount_paise)
    FROM public.major_works_commitment_events AS current_event
    WHERE current_event.society_id = p_society_id
      AND current_event.order_link_id = link.id
      AND current_event.event_kind = 'signed_variation'
  ), 0)
  INTO revised_commitment;
  SELECT COALESCE(sum(current_event.amount_paise), 0)
  INTO certified
  FROM public.major_works_commitment_events AS current_event
  WHERE current_event.society_id = p_society_id
    AND current_event.order_link_id = link.id
    AND current_event.event_kind IN ('certificate', 'certificate_correction');

  IF p_event_kind IN ('certificate', 'certificate_correction') THEN
    IF work_order.cancelled_at IS NOT NULL
      OR accepted_value IS NULL
      OR p_amount_paise IS NULL
      OR p_amount_paise = 0
      OR p_event_on IS NULL
      OR char_length(btrim(p_reason)) NOT BETWEEN 5 AND 1000
      OR certified + p_amount_paise < 0
      OR certified + p_amount_paise > accepted_value
      OR certified + p_amount_paise > revised_commitment
    THEN
      RAISE EXCEPTION
        'Certification must stay between zero, accepted work and revised commitment.'
        USING ERRCODE = '22023';
    END IF;
    IF p_event_kind = 'certificate' AND p_parent_event_id IS NOT NULL THEN
      RAISE EXCEPTION 'A new certificate cannot replace another record.'
        USING ERRCODE = '22023';
    END IF;
    IF p_event_kind = 'certificate_correction' THEN
      SELECT * INTO parent_event
      FROM public.major_works_commitment_events
      WHERE society_id = p_society_id
        AND id = p_parent_event_id
        AND order_link_id = link.id
        AND event_kind IN ('certificate', 'certificate_correction');
      IF NOT FOUND THEN
        RAISE EXCEPTION 'Choose the certificate being corrected.'
          USING ERRCODE = 'P0002';
      END IF;
    END IF;
  ELSIF p_event_kind IN ('hold', 'hold_release') THEN
    IF p_amount_paise IS NULL OR p_amount_paise <= 0
      OR p_event_on IS NULL
      OR char_length(btrim(p_reason)) NOT BETWEEN 5 AND 1000
    THEN
      RAISE EXCEPTION 'A hold change needs a positive amount, date and reason.'
        USING ERRCODE = '22023';
    END IF;
    IF p_event_kind = 'hold' THEN
      SELECT * INTO parent_event
      FROM public.major_works_commitment_events
      WHERE society_id = p_society_id
        AND id = p_parent_event_id
        AND order_link_id = link.id
        AND event_kind IN ('certificate', 'certificate_correction')
      FOR UPDATE;
      IF NOT FOUND THEN
        RAISE EXCEPTION 'Choose the certificate backing this holdback.'
          USING ERRCODE = 'P0002';
      END IF;
      SELECT COALESCE(sum(current_event.amount_paise), 0) INTO held
      FROM public.major_works_commitment_events AS current_event
      WHERE current_event.society_id = p_society_id
        AND current_event.order_link_id = link.id
        AND current_event.event_kind = 'hold';
      SELECT COALESCE(sum(current_event.amount_paise), 0) INTO released
      FROM public.major_works_commitment_events AS current_event
      WHERE current_event.society_id = p_society_id
        AND current_event.order_link_id = link.id
        AND current_event.event_kind = 'hold_release';
      IF held - released + p_amount_paise > certified THEN
        RAISE EXCEPTION 'A holdback cannot exceed the certified value.'
          USING ERRCODE = '22023';
      END IF;
    ELSE
      SELECT * INTO parent_event
      FROM public.major_works_commitment_events
      WHERE society_id = p_society_id
        AND id = p_parent_event_id
        AND order_link_id = link.id
        AND event_kind = 'hold'
      FOR UPDATE;
      IF NOT FOUND THEN
        RAISE EXCEPTION 'Choose the holdback being released.'
          USING ERRCODE = 'P0002';
      END IF;
      SELECT parent_event.amount_paise - COALESCE((
        SELECT sum(current_event.amount_paise)
        FROM public.major_works_commitment_events AS current_event
        WHERE current_event.society_id = p_society_id
          AND current_event.order_link_id = link.id
          AND current_event.event_kind = 'hold_release'
          AND current_event.parent_event_id = parent_event.id
      ), 0)
      INTO hold_remaining;
      IF p_amount_paise > hold_remaining THEN
        RAISE EXCEPTION 'A release cannot exceed its open holdback.'
          USING ERRCODE = '22023';
      END IF;
    END IF;
  ELSE
    IF accepted_value IS NULL OR certified <= 0
      OR p_warranty_end_on IS NULL
      OR p_warranty_end_on < private.housekeeping_local_date(p_society_id)
      OR char_length(btrim(p_obligation)) NOT BETWEEN 1 AND 2000
    THEN
      RAISE EXCEPTION 'A warranty needs certified work, a future end date and obligation.'
        USING ERRCODE = '22023';
    END IF;
  END IF;

  INSERT INTO public.major_works_commitment_events (
    society_id, project_id, work_order_id, order_link_id, event_kind,
    parent_event_id, amount_paise, event_on, evidence_reference, reason,
    warranty_end_on, obligation, client_request_id, recorded_by
  )
  VALUES (
    p_society_id, link.project_id, link.work_order_id, link.id, p_event_kind,
    p_parent_event_id, COALESCE(p_amount_paise, 0), p_event_on,
    btrim(p_evidence_reference), NULLIF(btrim(p_reason), ''),
    p_warranty_end_on, NULLIF(btrim(p_obligation), ''), p_client_request_id,
    auth.uid()
  )
  RETURNING * INTO event;
  INSERT INTO public.audit_logs (
    society_id, actor_id, actor_role, action, entity_type, entity_id,
    "after", reason, request_id
  )
  VALUES (
    p_society_id, auth.uid(), 'admin', 'major_works.commitment_event',
    'major_works_commitment_event', event.id::text,
    pg_catalog.jsonb_build_object(
      'order_link_id', link.id,
      'event_kind', event.event_kind,
      'amount_paise', event.amount_paise
    ),
    event.reason, p_request_id
  );
  RETURN event.id;
END;
$$;

REVOKE ALL ON FUNCTION public.major_works_commitment_event_save(
  uuid, uuid, text, uuid, bigint, date, text, text, date, text, uuid, text
) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.major_works_commitment_event_save(
  uuid, uuid, text, uuid, bigint, date, text, text, date, text, uuid, text
) TO authenticated;

CREATE FUNCTION public.major_works_commitments_get(p_society_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  project_row public.major_works_projects;
  order_item_source record;
  ceiling bigint;
  variations bigint;
  accepted bigint;
  certified bigint;
  held bigint;
  released bigint;
  revised bigint;
  contribution bigint;
  order_items jsonb;
  order_item jsonb;
  project_result jsonb;
  projects jsonb := '[]'::jsonb;
  committed bigint;
  needs_review boolean;
BEGIN
  PERFORM private.major_works_authorize(p_society_id, 'list');
  FOR project_row IN
    SELECT *
    FROM public.major_works_projects
    WHERE society_id = p_society_id
    ORDER BY title, id
  LOOP
    ceiling := CASE project_row.budget_source
      WHEN 'sanctioned_work' THEN project_row.linked_budget_paise
      ELSE project_row.typed_budget_paise
    END;
    order_items := '[]'::jsonb;
    committed := 0;
    needs_review := false;
    FOR order_item_source IN
      SELECT
        link.id AS link_id,
        work_order.id AS work_order_id,
        work_order.number AS order_number,
        work_order.status AS order_status,
        work_order.value_paise AS order_value_paise,
        work_order.cancelled_at AS order_cancelled_at
      FROM public.major_works_order_links AS link
      JOIN public.vendor_work_orders AS work_order
        ON work_order.society_id = link.society_id
        AND work_order.id = link.work_order_id
      WHERE link.society_id = p_society_id
        AND link.project_id = project_row.id
      ORDER BY work_order.number, link.id
    LOOP
      SELECT COALESCE(sum(event.amount_paise), 0) INTO variations
      FROM public.major_works_commitment_events AS event
      WHERE event.society_id = p_society_id
        AND event.order_link_id = order_item_source.link_id
        AND event.event_kind = 'signed_variation';
      SELECT COALESCE(sum(event.amount_paise), 0) INTO certified
      FROM public.major_works_commitment_events AS event
      WHERE event.society_id = p_society_id
        AND event.order_link_id = order_item_source.link_id
        AND event.event_kind IN ('certificate', 'certificate_correction');
      SELECT COALESCE(sum(event.amount_paise), 0) INTO held
      FROM public.major_works_commitment_events AS event
      WHERE event.society_id = p_society_id
        AND event.order_link_id = order_item_source.link_id
        AND event.event_kind = 'hold';
      SELECT COALESCE(sum(event.amount_paise), 0) INTO released
      FROM public.major_works_commitment_events AS event
      WHERE event.society_id = p_society_id
        AND event.order_link_id = order_item_source.link_id
        AND event.event_kind = 'hold_release';
      accepted := private.major_works_order_accepted_value(
        p_society_id, order_item_source.work_order_id
      );
      revised := order_item_source.order_value_paise + variations;
      IF order_item_source.order_cancelled_at IS NOT NULL THEN
        IF accepted IS NULL OR accepted > certified THEN
          contribution := 0;
          needs_review := true;
        ELSE
          contribution := certified;
        END IF;
      ELSE
        contribution := revised;
      END IF;
      committed := committed + contribution;
      order_item := pg_catalog.jsonb_build_object(
        'link_id', order_item_source.link_id,
        'work_order_id', order_item_source.work_order_id,
        'order_number', order_item_source.order_number,
        'order_status', order_item_source.order_status,
        'fixed_value_paise', order_item_source.order_value_paise,
        'variation_paise', variations,
        'revised_commitment_paise', revised,
        'accepted_value_paise', accepted,
        'certified_paise', certified,
        'uncertified_paise',
          greatest(revised - certified, 0),
        'open_hold_paise', greatest(held - released, 0),
        'released_hold_paise', released,
        'project_contribution_paise', contribution,
        'needs_review', accepted IS NULL
          OR (
            order_item_source.order_cancelled_at IS NOT NULL
            AND accepted > certified
          ),
        'events', COALESCE((
          SELECT pg_catalog.jsonb_agg(
            to_jsonb(event)
            ORDER BY event.recorded_at, event.id
          )
          FROM public.major_works_commitment_events AS event
          WHERE event.society_id = p_society_id
            AND event.order_link_id = order_item_source.link_id
        ), '[]'::jsonb)
      );
      order_items := order_items || order_item;
    END LOOP;
    project_result := pg_catalog.jsonb_build_object(
      'project_id', project_row.id,
      'project_title', project_row.title,
      'budget_source', project_row.budget_source,
      'ceiling_paise', ceiling,
      'committed_paise', committed,
      'available_paise', CASE WHEN needs_review THEN NULL
        ELSE ceiling - committed END,
      'gap_paise', CASE
        WHEN needs_review THEN NULL
        ELSE greatest(committed - ceiling, 0)
      END,
      'needs_review', needs_review,
      'posted_spend_paise', COALESCE((
        SELECT sum(tag.amount_paise)
        FROM public.major_works_spend_tags AS tag
        WHERE tag.society_id = p_society_id
          AND tag.project_id = project_row.id
          AND tag.removed_at IS NULL
          AND NOT private.vendor_entry_reversed(p_society_id, tag.entry_id)
      ), 0),
      'orders', order_items
    );
    projects := projects || project_result;
  END LOOP;
  RETURN pg_catalog.jsonb_build_object(
    'can_manage', private.has_role(p_society_id, ARRAY['admin']),
    'projects', projects,
    'available_orders', COALESCE((
      SELECT pg_catalog.jsonb_agg(
        pg_catalog.jsonb_build_object(
          'id', work_order.id,
          'number', work_order.number,
          'description', work_order.description,
          'vendor_id', work_order.vendor_id,
          'vendor_name', vendor.name,
          'value_paise', work_order.value_paise,
          'status', work_order.status
        )
        ORDER BY work_order.number, work_order.id
      )
      FROM public.vendor_work_orders AS work_order
      JOIN public.vendors AS vendor
        ON vendor.society_id = work_order.society_id
        AND vendor.id = work_order.vendor_id
      WHERE work_order.society_id = p_society_id
        AND work_order.cancelled_at IS NULL
        AND work_order.status IN ('issued', 'in_progress', 'completed')
        AND NOT EXISTS (
          SELECT 1
          FROM public.major_works_order_links AS existing
          WHERE existing.society_id = work_order.society_id
            AND existing.work_order_id = work_order.id
        )
    ), '[]'::jsonb)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.major_works_commitments_get(uuid)
  FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.major_works_commitments_get(uuid)
  TO authenticated;
