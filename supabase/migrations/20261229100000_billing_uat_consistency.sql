-- Keep waiver-only bills due and seed an active charge in every demo reset.
ALTER TABLE public.billing_bills DROP COLUMN status;

ALTER TABLE public.billing_bills
  ADD COLUMN status text GENERATED ALWAYS AS (
    CASE
      WHEN cancelled_at IS NOT NULL THEN 'cancelled'
      WHEN paid_paise = total_paise THEN 'paid'
      WHEN waived_paise = total_paise THEN 'waived'
      WHEN paid_paise > 0 THEN 'partially_paid'
      ELSE 'due'
    END
  ) STORED;

ALTER FUNCTION public.demo_seed_apply(date, text) SET SCHEMA private;
ALTER FUNCTION private.demo_seed_apply(date, text)
  RENAME TO demo_seed_apply_core;

CREATE FUNCTION private.demo_seed_billing_charge_types()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  INSERT INTO public.billing_charge_types (
    society_id,
    name,
    method,
    amount_paise,
    active,
    created_by,
    updated_by
  )
  SELECT
    society.id,
    'Maintenance',
    'fixed',
    350000,
    true,
    admin.user_id,
    admin.user_id
  FROM public.societies AS society
  JOIN LATERAL (
    SELECT membership.user_id
    FROM public.memberships AS membership
    WHERE membership.society_id = society.id
      AND membership.status = 'active'
      AND membership.roles @> ARRAY['admin']::text[]
    ORDER BY membership.created_at, membership.id
    LIMIT 1
  ) AS admin ON true
  WHERE society.is_demo
  ON CONFLICT (society_id, name) DO UPDATE
  SET method = EXCLUDED.method,
      amount_paise = EXCLUDED.amount_paise,
      active = true,
      updated_by = EXCLUDED.updated_by;
END;
$$;

REVOKE ALL ON FUNCTION private.demo_seed_billing_charge_types()
  FROM PUBLIC, anon, authenticated, service_role;

SELECT private.demo_seed_billing_charge_types();

CREATE FUNCTION public.demo_seed_apply(
  p_reset_day date,
  p_request_trace text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  result jsonb;
BEGIN
  result := private.demo_seed_apply_core(p_reset_day, p_request_trace);
  PERFORM private.demo_seed_billing_charge_types();
  RETURN result;
END;
$$;

REVOKE ALL ON FUNCTION public.demo_seed_apply(date, text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.demo_seed_apply(date, text)
  TO service_role;

REVOKE ALL ON FUNCTION private.demo_seed_apply_core(date, text)
  FROM PUBLIC, anon, authenticated, service_role;
