-- P68 (D-105): give the demo societies their sales plans on every seed and reset.
ALTER FUNCTION public.demo_seed_apply(date, text) SET SCHEMA private;
ALTER FUNCTION private.demo_seed_apply(date, text)
  RENAME TO demo_seed_apply_before_plans;

CREATE FUNCTION private.demo_seed_plans()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  -- Gulmohar shows Basic with Billing switched on as an add-on.
  UPDATE public.societies
  SET plan = CASE slug
    WHEN 'green-meadows' THEN 'ultra'
    WHEN 'gulmohar' THEN 'basic'
  END
  WHERE is_demo
    AND slug IN ('green-meadows', 'gulmohar');
END;
$$;

REVOKE ALL ON FUNCTION private.demo_seed_plans()
  FROM PUBLIC, anon, authenticated, service_role;

SELECT private.demo_seed_plans();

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
  result := private.demo_seed_apply_before_plans(p_reset_day, p_request_trace);
  PERFORM private.demo_seed_plans();
  RETURN result;
END;
$$;

REVOKE ALL ON FUNCTION public.demo_seed_apply(date, text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.demo_seed_apply(date, text)
  TO service_role;

REVOKE ALL ON FUNCTION private.demo_seed_apply_before_plans(date, text)
  FROM PUBLIC, anon, authenticated, service_role;
