-- Keep the completed gate-history implementations behind explicit membership checks.
ALTER FUNCTION private.household_flat_eligibility_get(uuid, uuid)
  RENAME TO household_flat_eligibility_get_pre_completion;
ALTER FUNCTION public.household_flat_eligibility_get(uuid, uuid)
  SET SCHEMA private;
DROP FUNCTION private.household_flat_eligibility_get_pre_completion(uuid, uuid);

REVOKE ALL ON FUNCTION private.household_flat_eligibility_get(uuid, uuid)
  FROM PUBLIC, anon, authenticated, service_role;
CREATE FUNCTION public.household_flat_eligibility_get(
  p_society_id uuid,
  p_unit_id uuid
) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM private.require_active_society_member(p_society_id);
  RETURN private.household_flat_eligibility_get(p_society_id, p_unit_id);
END;
$$;
REVOKE ALL ON FUNCTION public.household_flat_eligibility_get(uuid, uuid)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.household_flat_eligibility_get(uuid, uuid)
  TO authenticated;

ALTER FUNCTION private.gate_activity_share_list(uuid)
  RENAME TO gate_activity_share_list_pre_completion;
ALTER FUNCTION public.gate_activity_share_list(uuid) SET SCHEMA private;
DROP FUNCTION private.gate_activity_share_list_pre_completion(uuid);

REVOKE ALL ON FUNCTION private.gate_activity_share_list(uuid)
  FROM PUBLIC, anon, authenticated, service_role;
CREATE FUNCTION public.gate_activity_share_list(p_society_id uuid)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM private.require_active_society_member(p_society_id);
  RETURN private.gate_activity_share_list(p_society_id);
END;
$$;
REVOKE ALL ON FUNCTION public.gate_activity_share_list(uuid)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.gate_activity_share_list(uuid)
  TO authenticated;
