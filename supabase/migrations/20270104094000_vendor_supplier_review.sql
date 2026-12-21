-- P74.6-8: project supplier evidence from bills, payments and receipts without writing money.
CREATE FUNCTION private.vendor_invoice_has_open_difference(
  p_society_id uuid,
  p_split_set_id uuid
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT split_set.has_differences
    AND NOT EXISTS (
      SELECT 1
      FROM public.vendor_invoice_match_reviews AS review
      WHERE review.society_id = p_society_id
        AND review.split_set_id = split_set.id
        AND review.created_at = (
          SELECT max(latest.created_at)
          FROM public.vendor_invoice_match_reviews AS latest
          WHERE latest.society_id = review.society_id
            AND latest.split_set_id = review.split_set_id
        )
        AND review.basis = private.vendor_invoice_match_basis(
          p_society_id, split_set.id
        )
    )
  FROM public.vendor_invoice_split_sets AS split_set
  WHERE split_set.society_id = p_society_id
    AND split_set.id = p_split_set_id;
$$;

REVOKE ALL ON FUNCTION private.vendor_invoice_has_open_difference(uuid, uuid)
  FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION public.vendor_supplier_review_get(p_society_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  local_today date;
BEGIN
  PERFORM private.vendor_authorize(
    p_society_id, ARRAY['admin', 'committee']::text[], false
  );
  local_today := private.housekeeping_local_date(p_society_id);
  RETURN pg_catalog.jsonb_build_object(
    'as_of', local_today,
    'can_manage', private.vendor_is_admin(p_society_id),
    'suppliers', COALESCE((
      SELECT pg_catalog.jsonb_agg(
        pg_catalog.jsonb_build_object(
          'vendor_id', vendor.id,
          'vendor_name', vendor.name,
          'bill_count', COALESCE((
            SELECT count(*)::integer
            FROM public.vendor_bills AS bill
            WHERE bill.society_id = p_society_id
              AND bill.vendor_id = vendor.id
              AND bill.cancelled_at IS NULL
          ), 0),
          'billed_paise', COALESCE((
            SELECT sum(bill.amount_paise)
            FROM public.vendor_bills AS bill
            WHERE bill.society_id = p_society_id
              AND bill.vendor_id = vendor.id
              AND bill.cancelled_at IS NULL
          ), 0),
          'paid_paise', COALESCE((
            SELECT sum(private.vendor_bill_paid(p_society_id, bill.id))
            FROM public.vendor_bills AS bill
            WHERE bill.society_id = p_society_id
              AND bill.vendor_id = vendor.id
              AND bill.cancelled_at IS NULL
          ), 0),
          'outstanding_paise', COALESCE((
            SELECT sum(
              bill.amount_paise
              - private.vendor_bill_paid(p_society_id, bill.id)
            )
            FROM public.vendor_bills AS bill
            WHERE bill.society_id = p_society_id
              AND bill.vendor_id = vendor.id
              AND bill.cancelled_at IS NULL
          ), 0),
          'not_yet_overdue_paise', COALESCE((
            SELECT sum(
              bill.amount_paise
              - private.vendor_bill_paid(p_society_id, bill.id)
            )
            FROM public.vendor_bills AS bill
            WHERE bill.society_id = p_society_id
              AND bill.vendor_id = vendor.id
              AND bill.cancelled_at IS NULL
              AND bill.amount_paise
                > private.vendor_bill_paid(p_society_id, bill.id)
              AND local_today <= bill.due_date
          ), 0),
          'overdue_1_30_paise', COALESCE((
            SELECT sum(
              bill.amount_paise
              - private.vendor_bill_paid(p_society_id, bill.id)
            )
            FROM public.vendor_bills AS bill
            WHERE bill.society_id = p_society_id
              AND bill.vendor_id = vendor.id
              AND bill.cancelled_at IS NULL
              AND bill.amount_paise
                > private.vendor_bill_paid(p_society_id, bill.id)
              AND local_today - bill.due_date BETWEEN 1 AND 30
          ), 0),
          'overdue_31_60_paise', COALESCE((
            SELECT sum(
              bill.amount_paise
              - private.vendor_bill_paid(p_society_id, bill.id)
            )
            FROM public.vendor_bills AS bill
            WHERE bill.society_id = p_society_id
              AND bill.vendor_id = vendor.id
              AND bill.cancelled_at IS NULL
              AND bill.amount_paise
                > private.vendor_bill_paid(p_society_id, bill.id)
              AND local_today - bill.due_date BETWEEN 31 AND 60
          ), 0),
          'overdue_61_90_paise', COALESCE((
            SELECT sum(
              bill.amount_paise
              - private.vendor_bill_paid(p_society_id, bill.id)
            )
            FROM public.vendor_bills AS bill
            WHERE bill.society_id = p_society_id
              AND bill.vendor_id = vendor.id
              AND bill.cancelled_at IS NULL
              AND bill.amount_paise
                > private.vendor_bill_paid(p_society_id, bill.id)
              AND local_today - bill.due_date BETWEEN 61 AND 90
          ), 0),
          'overdue_91_plus_paise', COALESCE((
            SELECT sum(
              bill.amount_paise
              - private.vendor_bill_paid(p_society_id, bill.id)
            )
            FROM public.vendor_bills AS bill
            WHERE bill.society_id = p_society_id
              AND bill.vendor_id = vendor.id
              AND bill.cancelled_at IS NULL
              AND bill.amount_paise
                > private.vendor_bill_paid(p_society_id, bill.id)
              AND local_today - bill.due_date >= 91
          ), 0),
          'open_difference_count', COALESCE((
            SELECT count(*)::integer
            FROM public.vendor_invoice_split_sets AS split_set
            JOIN public.vendor_bills AS bill
              ON bill.society_id = split_set.society_id
              AND bill.id = split_set.bill_id
            WHERE split_set.society_id = p_society_id
              AND bill.vendor_id = vendor.id
              AND split_set.state = 'confirmed'
              AND split_set.bill_version = bill.version
              AND bill.cancelled_at IS NULL
              AND private.vendor_invoice_has_open_difference(
                p_society_id, split_set.id
              )
          ), 0),
          'payee_difference_count', COALESCE((
            SELECT count(*)::integer
            FROM public.vendor_bill_payments AS link
            JOIN public.vendor_bills AS bill
              ON bill.society_id = link.society_id
              AND bill.id = link.bill_id
            JOIN public.expense_book_entries AS entry
              ON entry.society_id = link.society_id
              AND entry.id = link.entry_id
            LEFT JOIN public.expense_payee_vendor_mappings AS mapping
              ON mapping.society_id = link.society_id
              AND mapping.payee_key = lower(regexp_replace(
                COALESCE(entry.counterparty, ''), '\s+', ' ', 'g'
              ))
              AND mapping.removed_at IS NULL
            WHERE link.society_id = p_society_id
              AND bill.vendor_id = vendor.id
              AND link.unlinked_at IS NULL
              AND NOT private.vendor_entry_reversed(
                p_society_id, link.entry_id
              )
              AND (
                (mapping.id IS NOT NULL AND mapping.vendor_id <> vendor.id)
                OR (
                  mapping.id IS NULL
                  AND lower(regexp_replace(
                    btrim(COALESCE(entry.counterparty, '')), '\s+', ' ', 'g'
                  )) <> lower(regexp_replace(
                    btrim(vendor.name), '\s+', ' ', 'g'
                  ))
                )
              )
          ), 0),
          'on_time_eligible_count', COALESCE((
            SELECT count(*)::integer
            FROM public.vendor_work_orders AS work_order
            JOIN public.vendor_order_line_sets AS line_set
              ON line_set.society_id = work_order.society_id
              AND line_set.work_order_id = work_order.id
            WHERE work_order.society_id = p_society_id
              AND work_order.vendor_id = vendor.id
              AND work_order.cancelled_at IS NULL
              AND work_order.due_on IS NOT NULL
              AND work_order.due_on < local_today
              AND line_set.state = 'confirmed'
          ), 0),
          'on_time_fulfilled_count', COALESCE((
            SELECT count(*)::integer
            FROM public.vendor_work_orders AS work_order
            JOIN public.vendor_order_line_sets AS line_set
              ON line_set.society_id = work_order.society_id
              AND line_set.work_order_id = work_order.id
            WHERE work_order.society_id = p_society_id
              AND work_order.vendor_id = vendor.id
              AND work_order.cancelled_at IS NULL
              AND work_order.due_on IS NOT NULL
              AND work_order.due_on < local_today
              AND line_set.state = 'confirmed'
              AND NOT EXISTS (
                SELECT 1
                FROM public.vendor_order_lines AS line
                WHERE line.society_id = p_society_id
                  AND line.line_set_id = line_set.id
                  AND (
                    line.quantity_thousandths > CASE line.kind
                      WHEN 'goods' THEN COALESCE((
                        SELECT sum(
                          (private.vendor_receipt_effect(event)->>'accepted')::bigint
                        )
                        FROM public.vendor_receipt_events AS event
                        WHERE event.society_id = line.society_id
                          AND event.line_id = line.id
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
                        WHERE event.society_id = line.society_id
                          AND event.line_id = line.id
                          AND event.status = 'accepted'
                          AND event.reviewed_at::date <= work_order.due_on
                      ), 0)
                    END
                    OR (
                      line.kind = 'goods'
                      AND EXISTS (
                        SELECT 1
                        FROM public.vendor_receipt_events AS event
                        WHERE event.society_id = line.society_id
                          AND event.line_id = line.id
                          AND event.event_kind <> 'reversal'
                          AND event.recorded_at::date > work_order.due_on
                          AND NOT EXISTS (
                            SELECT 1
                            FROM public.vendor_receipt_events AS reversal
                            WHERE reversal.society_id = event.society_id
                              AND reversal.event_kind = 'reversal'
                              AND reversal.reversal_of_event_id = event.id
                          )
                      )
                    )
                  )
              )
          ), 0),
          'on_time_excluded_count', COALESCE((
            SELECT count(*)::integer
            FROM public.vendor_work_orders AS work_order
            LEFT JOIN public.vendor_order_line_sets AS line_set
              ON line_set.society_id = work_order.society_id
              AND line_set.work_order_id = work_order.id
            WHERE work_order.society_id = p_society_id
              AND work_order.vendor_id = vendor.id
              AND work_order.cancelled_at IS NULL
              AND work_order.due_on IS NOT NULL
              AND work_order.due_on < local_today
              AND (line_set.id IS NULL OR line_set.state = 'legacy_unitemised')
          ), 0)
        )
        ORDER BY vendor.name, vendor.id
      )
      FROM public.vendors AS vendor
      WHERE vendor.society_id = p_society_id
    ), '[]'::jsonb)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.vendor_supplier_review_get(uuid)
  FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.vendor_supplier_review_get(uuid)
  TO authenticated;
