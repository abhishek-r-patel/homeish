-- Reconcile the synthetic demo payment and waiver ledger after every P61 seed.
CREATE FUNCTION private.demo_seed_repair_billing()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  bill_row record;
  payment_delta bigint;
  payment_id uuid;
  receipt_sequence integer;
  waiver_delta bigint;
BEGIN
  FOR bill_row IN
    SELECT
      bill.id,
      bill.society_id,
      bill.unit_id,
      bill.created_at,
      bill.created_by,
      bill.paid_paise,
      coalesce(sum(allocation.amount_paise), 0)::bigint AS allocated_paise
    FROM public.billing_bills AS bill
    JOIN public.societies AS society ON society.id = bill.society_id
    LEFT JOIN public.billing_payment_allocations AS allocation
      ON allocation.society_id = bill.society_id
      AND allocation.bill_id = bill.id
    WHERE society.is_demo
    GROUP BY
      bill.id,
      bill.society_id,
      bill.unit_id,
      bill.created_at,
      bill.created_by,
      bill.paid_paise
    HAVING bill.paid_paise > coalesce(sum(allocation.amount_paise), 0)
  LOOP
    payment_delta := bill_row.paid_paise - bill_row.allocated_paise;
    SELECT coalesce(
      max(substring(payment.receipt_no FROM 8)::integer),
      0
    ) + 1
    INTO receipt_sequence
    FROM public.billing_payments AS payment
    WHERE payment.society_id = bill_row.society_id
      AND payment.receipt_no IS NOT NULL;

    INSERT INTO public.billing_payments (
      society_id,
      unit_id,
      amount_paise,
      mode,
      source,
      reference,
      paid_on,
      status,
      submitted_by,
      confirmed_by,
      confirmed_at,
      receipt_no,
      client_request_id,
      created_at,
      created_by
    )
    VALUES (
      bill_row.society_id,
      bill_row.unit_id,
      payment_delta,
      'upi',
      'admin_recorded',
      'DEMO' ||
        upper(substring(replace(bill_row.id::text, '-', '') FROM 1 FOR 26)),
      bill_row.created_at::date,
      'confirmed',
      bill_row.created_by,
      bill_row.created_by,
      bill_row.created_at,
      'R-' || extract(year FROM bill_row.created_at)::text || '-' ||
        lpad(receipt_sequence::text, 6, '0'),
      gen_random_uuid(),
      bill_row.created_at,
      bill_row.created_by
    )
    RETURNING id INTO payment_id;

    INSERT INTO public.billing_payment_allocations (
      society_id,
      payment_id,
      bill_id,
      unit_id,
      amount_paise,
      created_at
    )
    VALUES (
      bill_row.society_id,
      payment_id,
      bill_row.id,
      bill_row.unit_id,
      payment_delta,
      bill_row.created_at
    );

    INSERT INTO public.billing_ledger_entries (
      society_id,
      unit_id,
      kind,
      direction,
      amount_paise,
      payment_id,
      created_at,
      created_by
    )
    VALUES (
      bill_row.society_id,
      bill_row.unit_id,
      'payment',
      'credit',
      payment_delta,
      payment_id,
      bill_row.created_at,
      bill_row.created_by
    );
  END LOOP;

  FOR bill_row IN
    SELECT
      bill.id,
      bill.society_id,
      bill.unit_id,
      bill.created_at,
      bill.created_by,
      bill.waived_paise,
      coalesce(sum(waiver_entry.amount_paise), 0)::bigint
        AS ledger_waived_paise
    FROM public.billing_bills AS bill
    JOIN public.societies AS society ON society.id = bill.society_id
    LEFT JOIN public.billing_ledger_entries AS waiver_entry
      ON waiver_entry.society_id = bill.society_id
      AND waiver_entry.bill_id = bill.id
      AND waiver_entry.kind = 'waiver'
    WHERE society.is_demo
    GROUP BY
      bill.id,
      bill.society_id,
      bill.unit_id,
      bill.created_at,
      bill.created_by,
      bill.waived_paise
    HAVING bill.waived_paise >
      coalesce(sum(waiver_entry.amount_paise), 0)
  LOOP
    waiver_delta := bill_row.waived_paise - bill_row.ledger_waived_paise;
    INSERT INTO public.billing_ledger_entries (
      society_id,
      unit_id,
      kind,
      direction,
      amount_paise,
      bill_id,
      reason,
      created_at,
      created_by
    )
    VALUES (
      bill_row.society_id,
      bill_row.unit_id,
      'waiver',
      'credit',
      waiver_delta,
      bill_row.id,
      'Synthetic bill waiver',
      bill_row.created_at,
      bill_row.created_by
    );
  END LOOP;
END;
$$;

REVOKE ALL ON FUNCTION private.demo_seed_repair_billing()
  FROM PUBLIC, anon, authenticated, service_role;

DO $rewrite$
DECLARE
  function_definition text;
  marker text := '  RETURN pg_catalog.jsonb_build_object(';
  replacement text :=
    E'  PERFORM private.demo_seed_repair_billing();\n\n' || marker;
BEGIN
  function_definition := pg_catalog.pg_get_functiondef(
    'public.demo_seed_apply(date,text)'::regprocedure
  );
  IF function_definition IS NULL
    OR coalesce(
      array_length(string_to_array(function_definition, marker), 1),
      0
    ) <> 2
  THEN
    RAISE EXCEPTION 'The demo seed return marker is not unique.'
      USING ERRCODE = '55000';
  END IF;
  EXECUTE replace(function_definition, marker, replacement);
END;
$rewrite$;

SELECT private.demo_seed_repair_billing();
