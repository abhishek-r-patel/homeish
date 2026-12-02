CREATE OR REPLACE FUNCTION public.visitor_pre_approval_share_start(
  p_society_id uuid,
  p_approval_id uuid,
  p_channel text,
  p_request_id text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  approval public.visitor_pre_approvals;
BEGIN
  IF NOT private.module_enabled(p_society_id, 'visitor')
    OR NOT private.society_writable(p_society_id)
    OR NOT private.has_role(p_society_id, ARRAY['resident']::text[])
  THEN
    RAISE EXCEPTION 'Visitor pre-approval access is required.'
      USING ERRCODE = '42501';
  END IF;
  IF p_channel IS NULL OR p_channel NOT IN (
    'share_sheet', 'copy', 'whatsapp', 'email'
  )
    OR p_request_id IS NULL OR char_length(p_request_id) NOT BETWEEN 1 AND 128
  THEN
    RAISE EXCEPTION 'The visitor pre-approval share is invalid.'
      USING ERRCODE = '22023';
  END IF;
  SELECT * INTO approval
  FROM public.visitor_pre_approvals
  WHERE id = p_approval_id
    AND society_id = p_society_id
    AND status = 'active'
    AND valid_to > clock_timestamp()
    AND private.occupies_unit(unit_id);
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Visitor pre-approval access is required.'
      USING ERRCODE = '42501';
  END IF;
  INSERT INTO public.audit_logs (
    society_id, actor_id, actor_role, action, entity_type, entity_id,
    "after", request_id
  )
  VALUES (
    p_society_id, auth.uid(), 'resident',
    'visitor.preapproval.share_started', 'visitor_pre_approval',
    p_approval_id::text,
    jsonb_build_object(
      'channel', p_channel,
      'visitor_name', approval.visitor_name
    ),
    p_request_id
  );
  RETURN p_approval_id;
END;
$$;

REVOKE ALL ON FUNCTION public.visitor_pre_approval_share_start(
  uuid, uuid, text, text
) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.visitor_pre_approval_share_start(
  uuid, uuid, text, text
) TO authenticated;
