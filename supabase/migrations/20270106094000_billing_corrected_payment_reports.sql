-- P76B: corrected readers retain original history but exclude reversed allocations.
CREATE OR REPLACE FUNCTION private.billing_apply_credit_to_new_bill()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  payment record;
  remaining bigint := NEW.total_paise - NEW.paid_paise - NEW.waived_paise;
  allocation bigint;
  previous_mutation text := current_setting('homeish.billing_mutation', true);
BEGIN
  IF remaining <= 0 THEN RETURN NEW; END IF;
  FOR payment IN
    SELECT current_payment.id,
      current_payment.amount_paise - coalesce((
        SELECT sum(existing.amount_paise)
        FROM public.billing_payment_allocations existing
        WHERE existing.society_id = current_payment.society_id
          AND existing.payment_id = current_payment.id
          AND NOT EXISTS (
            SELECT 1 FROM public.billing_allocation_reversals reversal
            WHERE reversal.society_id = existing.society_id
              AND reversal.payment_id = existing.payment_id
              AND reversal.bill_id = existing.bill_id
          )
      ), 0)::bigint AS available_paise
    FROM public.billing_payments current_payment
    WHERE current_payment.society_id = NEW.society_id
      AND current_payment.unit_id = NEW.unit_id
      AND current_payment.status = 'confirmed'
      AND NOT EXISTS (
        SELECT 1 FROM public.billing_payment_corrections correction
        WHERE correction.society_id = current_payment.society_id
          AND correction.original_payment_id = current_payment.id
      )
    ORDER BY current_payment.confirmed_at, current_payment.id
    FOR UPDATE OF current_payment
  LOOP
    EXIT WHEN remaining = 0;
    CONTINUE WHEN payment.available_paise <= 0;
    allocation := least(remaining, payment.available_paise);
    INSERT INTO public.billing_payment_allocations (
      society_id, payment_id, bill_id, unit_id, amount_paise
    ) VALUES (
      NEW.society_id, payment.id, NEW.id, NEW.unit_id, allocation
    );
    PERFORM set_config('homeish.billing_mutation', 'on', true);
    UPDATE public.billing_bills
    SET paid_paise = paid_paise + allocation
    WHERE society_id = NEW.society_id AND id = NEW.id;
    PERFORM set_config(
      'homeish.billing_mutation', coalesce(previous_mutation, ''), true
    );
    remaining := remaining - allocation;
  END LOOP;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION private.billing_apply_credit_to_new_bill()
  FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.billing_payment_get(
  p_society_id uuid, p_payment_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  result jsonb;
BEGIN
  IF NOT private.module_enabled(p_society_id, 'billing')
    OR NOT private.has_role(
      p_society_id, ARRAY['admin', 'committee', 'resident']::text[]
    )
  THEN
    RAISE EXCEPTION 'Billing payment access is required.'
      USING ERRCODE = '42501';
  END IF;
  SELECT to_jsonb(payment) || jsonb_build_object(
    'unit_number', unit.number,
    'submitted_by_name', profile.full_name,
    'proof_path', CASE
      WHEN private.has_role(p_society_id, ARRAY['admin', 'committee']::text[])
        THEN payment.proof_path ELSE NULL END,
    'allocations', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'bill_id', allocation.bill_id,
        'amount_paise', allocation.amount_paise
      ) ORDER BY bill.due_date, bill.id)
      FROM public.billing_payment_allocations allocation
      JOIN public.billing_bills bill
        ON bill.society_id = allocation.society_id
        AND bill.id = allocation.bill_id
      WHERE allocation.society_id = payment.society_id
        AND allocation.payment_id = payment.id
        AND NOT EXISTS (
          SELECT 1 FROM public.billing_allocation_reversals reversal
          WHERE reversal.society_id = allocation.society_id
            AND reversal.payment_id = allocation.payment_id
            AND reversal.bill_id = allocation.bill_id
        )
    ), '[]'::jsonb),
    'allocated_paise', private.billing_payment_effective_allocated(payment.id),
    'unallocated_paise', (
      CASE WHEN EXISTS (
        SELECT 1 FROM public.billing_payment_corrections correction
        WHERE correction.society_id = payment.society_id
          AND correction.original_payment_id = payment.id
      ) THEN 0
      ELSE payment.amount_paise - private.billing_payment_effective_allocated(payment.id)
      END
    )::text,
    'corrected_to', (
      SELECT correction.replacement_payment_id
      FROM public.billing_payment_corrections correction
      WHERE correction.society_id = payment.society_id
        AND correction.original_payment_id = payment.id
    ),
    'corrected_from', (
      SELECT correction.original_payment_id
      FROM public.billing_payment_corrections correction
      WHERE correction.society_id = payment.society_id
        AND correction.replacement_payment_id = payment.id
    )
  ) INTO result
  FROM public.billing_payments payment
  JOIN public.units unit
    ON unit.society_id = payment.society_id AND unit.id = payment.unit_id
  JOIN public.profiles profile ON profile.id = payment.submitted_by
  WHERE payment.society_id = p_society_id AND payment.id = p_payment_id
    AND (
      private.has_role(p_society_id, ARRAY['admin', 'committee']::text[])
      OR (
        private.has_role(p_society_id, ARRAY['resident']::text[])
        AND private.occupies_unit(payment.unit_id)
      )
    );
  IF result IS NULL THEN
    RAISE EXCEPTION 'Payment not found.' USING ERRCODE = 'P0002';
  END IF;
  RETURN result;
END;
$$;

REVOKE ALL ON FUNCTION public.billing_payment_get(uuid, uuid)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.billing_payment_get(uuid, uuid)
  TO authenticated;
