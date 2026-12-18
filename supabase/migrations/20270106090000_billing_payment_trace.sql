-- P76A: read-only payment evidence from Billing, Accounts and period state.
CREATE FUNCTION public.billing_payment_trace(
  p_society_id uuid,
  p_payment_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  payment public.billing_payments;
  result jsonb;
  can_books boolean;
BEGIN
  IF NOT private.module_enabled(p_society_id, 'billing')
    OR NOT private.has_role(p_society_id, ARRAY['admin', 'committee']::text[])
  THEN
    RAISE EXCEPTION 'Billing review access is required.'
      USING ERRCODE = '42501';
  END IF;
  SELECT * INTO payment
  FROM public.billing_payments
  WHERE society_id = p_society_id AND id = p_payment_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Payment not found.' USING ERRCODE = 'P0002';
  END IF;
  can_books := private.module_enabled(p_society_id, 'expense')
    AND private.has_role(p_society_id, ARRAY['admin', 'committee']::text[]);
  SELECT jsonb_build_object(
    'payment_id', payment.id,
    'unit_id', payment.unit_id,
    'unit_number', unit.number,
    'payment', jsonb_build_object(
      'amount_paise', payment.amount_paise,
      'mode', payment.mode,
      'reference', payment.reference,
      'paid_on', payment.paid_on,
      'status', payment.status,
      'receipt_no', payment.receipt_no,
      'confirmed_at', payment.confirmed_at
    ),
    'allocations', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'bill_id', bill.id,
        'bill_title', bill.title,
        'period_start', bill.period_start,
        'due_date', bill.due_date,
        'amount_paise', allocation.amount_paise
      ) ORDER BY bill.due_date, bill.period_start, bill.id)
      FROM public.billing_payment_allocations allocation
      JOIN public.billing_bills bill
        ON bill.society_id = allocation.society_id
        AND bill.id = allocation.bill_id
      WHERE allocation.society_id = p_society_id
        AND allocation.payment_id = payment.id
    ), '[]'::jsonb),
    'allocated_paise', coalesce((
      SELECT sum(amount_paise)
      FROM public.billing_payment_allocations
      WHERE society_id = p_society_id AND payment_id = payment.id
    ), 0)::bigint,
    'unused_credit_paise', (
      payment.amount_paise - coalesce((
        SELECT sum(amount_paise)
        FROM public.billing_payment_allocations
        WHERE society_id = p_society_id AND payment_id = payment.id
      ), 0)
    )::bigint,
    'later_credit_use', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'bill_id', bill.id,
        'bill_title', bill.title,
        'period_start', bill.period_start,
        'amount_paise', allocation.amount_paise
      ) ORDER BY allocation.created_at, bill.id)
      FROM public.billing_payment_allocations allocation
      JOIN public.billing_bills bill
        ON bill.society_id = allocation.society_id
        AND bill.id = allocation.bill_id
      WHERE allocation.society_id = p_society_id
        AND allocation.payment_id = payment.id
        AND allocation.created_at > coalesce(payment.confirmed_at, payment.created_at)
    ), '[]'::jsonb),
    'book_access', CASE
      WHEN can_books THEN 'available'
      ELSE 'unavailable'
    END,
    'book_entries', CASE WHEN can_books THEN coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'id', entry.id,
        'account_id', entry.account_id,
        'account_name', account.name,
        'entry_date', entry.entry_date,
        'direction', entry.direction,
        'amount_paise', entry.amount_paise,
        'source', entry.source,
        'reverses_entry_id', entry.reverses_entry_id,
        'month_closed', private.expense_month_closed(
          p_society_id, entry.entry_date
        ),
        'fund_allocations', coalesce((
          SELECT jsonb_agg(jsonb_build_object(
            'fund_id', allocation.fund_id,
            'fund_name', fund.name,
            'amount_paise', allocation.amount_paise
          ) ORDER BY allocation.fund_id NULLS LAST)
          FROM public.expense_fund_entry_allocations allocation
          LEFT JOIN public.expense_funds fund
            ON fund.society_id = allocation.society_id
            AND fund.id = allocation.fund_id
          WHERE allocation.society_id = entry.society_id
            AND allocation.entry_id = entry.id
            AND allocation.allocation_version_id =
              private.expense_fund_latest_allocation_version(entry.id)
        ), '[]'::jsonb)
      ) ORDER BY entry.entry_date, entry.created_at, entry.id)
      FROM public.expense_book_entries entry
      JOIN public.expense_accounts account
        ON account.society_id = entry.society_id
        AND account.id = entry.account_id
      WHERE entry.society_id = p_society_id
        AND entry.billing_payment_id = payment.id
    ), '[]'::jsonb) ELSE '[]'::jsonb END,
    'closed_months', coalesce((
      SELECT jsonb_agg(locked.month ORDER BY locked.month)
      FROM public.expense_month_locks locked
      WHERE locked.society_id = p_society_id
        AND locked.month IN (
          date_trunc('month', payment.paid_on)::date,
          coalesce(date_trunc('month', payment.confirmed_at)::date,
            date_trunc('month', payment.created_at)::date)
        )
    ), '[]'::jsonb),
    'unresolved', CASE
      WHEN payment.status <> 'confirmed' THEN jsonb_build_array('not_confirmed')
      WHEN NOT EXISTS (
        SELECT 1 FROM public.billing_ledger_entries ledger
        WHERE ledger.society_id = p_society_id
          AND ledger.payment_id = payment.id
          AND ledger.kind = 'payment'
          AND ledger.direction = 'credit'
          AND ledger.amount_paise = payment.amount_paise
      ) THEN jsonb_build_array('missing_payment_ledger')
      ELSE '[]'::jsonb
    END
  ) INTO result
  FROM public.units unit
  WHERE unit.society_id = payment.society_id AND unit.id = payment.unit_id;
  RETURN result;
END;
$$;

REVOKE ALL ON FUNCTION public.billing_payment_trace(uuid, uuid)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.billing_payment_trace(uuid, uuid)
  TO authenticated;
