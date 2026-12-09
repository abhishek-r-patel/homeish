-- Distinguish future-dated visitor codes without exposing approval details.

CREATE OR REPLACE FUNCTION public.visitor_pre_approval_validate(
  p_actor_id uuid,
  p_society_id uuid,
  p_code text,
  p_request_id text
)
RETURNS TABLE (
  reason text,
  visitor_name text,
  unit_id uuid,
  valid_from timestamptz,
  valid_to timestamptz,
  vehicle_no text,
  approval_id uuid
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  approval public.visitor_pre_approvals;
BEGIN
  IF NOT private.user_has_role(
    p_society_id, ARRAY['guard']::text[], p_actor_id
  )
     OR NOT private.module_enabled(p_society_id, 'visitor') THEN
    RAISE EXCEPTION 'Visitor gate access is required.' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO approval
  FROM public.visitor_pre_approvals item
  WHERE item.society_id = p_society_id AND item.code = p_code
  ORDER BY item.created_at DESC
  LIMIT 1;
  IF NOT FOUND THEN
    RETURN QUERY SELECT 'invalid'::text, NULL::text, NULL::uuid,
      NULL::timestamptz, NULL::timestamptz, NULL::text, NULL::uuid;
    RETURN;
  END IF;
  IF approval.status = 'used' THEN
    RETURN QUERY SELECT 'already_used'::text, NULL::text, NULL::uuid,
      NULL::timestamptz, NULL::timestamptz, NULL::text, NULL::uuid;
    RETURN;
  END IF;
  IF approval.status <> 'active' THEN
    RETURN QUERY SELECT 'expired'::text, NULL::text, NULL::uuid,
      NULL::timestamptz, NULL::timestamptz, NULL::text, NULL::uuid;
    RETURN;
  END IF;
  IF approval.valid_from > clock_timestamp()
     OR approval.valid_to <= clock_timestamp() THEN
    RETURN QUERY SELECT 'expired'::text, NULL::text, NULL::uuid,
      approval.valid_from, approval.valid_to, NULL::text, NULL::uuid;
    RETURN;
  END IF;
  RETURN QUERY SELECT 'valid'::text, approval.visitor_name, approval.unit_id,
    approval.valid_from, approval.valid_to, approval.vehicle_no, approval.id;
END;
$$;

REVOKE ALL ON FUNCTION public.visitor_pre_approval_validate(
  uuid, uuid, text, text
) FROM PUBLIC, anon, authenticated;
