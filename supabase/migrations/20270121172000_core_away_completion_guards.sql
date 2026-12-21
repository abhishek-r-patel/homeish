-- Guard Away RPC entry points and index every completion foreign key.
CREATE INDEX away_invitations_period_idx
  ON public.away_invitations (society_id, period_id);
CREATE INDEX away_invitations_schedule_idx
  ON public.away_invitations (society_id, schedule_id);
CREATE INDEX away_invitations_unit_idx
  ON public.away_invitations (society_id, unit_id);
CREATE INDEX away_invitations_confirmed_by_idx
  ON public.away_invitations (confirmed_by);
CREATE INDEX away_schedule_reviews_reviewed_by_idx
  ON public.away_schedule_reviews (reviewed_by);
CREATE INDEX away_source_decision_unit_idx
  ON public.away_source_decisions (society_id, unit_id);
CREATE INDEX away_source_decisions_reviewed_by_idx
  ON public.away_source_decisions (reviewed_by);

ALTER FUNCTION private.away_helper_respond(uuid, uuid, text, text)
  RENAME TO away_helper_respond_pre_completion;
ALTER FUNCTION public.away_helper_respond(uuid, uuid, text, text)
  SET SCHEMA private;
DROP FUNCTION private.away_helper_respond_pre_completion(
  uuid, uuid, text, text
);
REVOKE ALL ON FUNCTION private.away_helper_respond(uuid, uuid, text, text)
  FROM PUBLIC, anon, authenticated, service_role;
CREATE FUNCTION public.away_helper_respond(
  p_society_id uuid,
  p_request_id_value uuid,
  p_decision text,
  p_request_id text
) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM private.require_active_society_member(p_society_id);
  PERFORM private.away_helper_respond(
    p_society_id, p_request_id_value, p_decision, p_request_id
  );
END;
$$;
REVOKE ALL ON FUNCTION public.away_helper_respond(uuid, uuid, text, text)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.away_helper_respond(uuid, uuid, text, text)
  TO authenticated;

ALTER FUNCTION public.away_neighbour_invitation_confirm(
  uuid, uuid, integer, text
) SET SCHEMA private;
REVOKE ALL ON FUNCTION private.away_neighbour_invitation_confirm(
  uuid, uuid, integer, text
) FROM PUBLIC, anon, authenticated, service_role;
CREATE FUNCTION public.away_neighbour_invitation_confirm(
  p_society_id uuid,
  p_invitation_id uuid,
  p_expected_version integer,
  p_request_id text
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM private.require_active_society_member(p_society_id);
  RETURN private.away_neighbour_invitation_confirm(
    p_society_id, p_invitation_id, p_expected_version, p_request_id
  );
END;
$$;
REVOKE ALL ON FUNCTION public.away_neighbour_invitation_confirm(
  uuid, uuid, integer, text
) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.away_neighbour_invitation_confirm(
  uuid, uuid, integer, text
) TO authenticated;

ALTER FUNCTION public.away_schedule_edit_reviewed(
  uuid, uuid, uuid[], jsonb, text, integer, uuid, text
) SET SCHEMA private;
REVOKE ALL ON FUNCTION private.away_schedule_edit_reviewed(
  uuid, uuid, uuid[], jsonb, text, integer, uuid, text
) FROM PUBLIC, anon, authenticated, service_role;
CREATE FUNCTION public.away_schedule_edit_reviewed(
  p_society_id uuid,
  p_schedule_id uuid,
  p_period_ids uuid[],
  p_periods jsonb,
  p_preview_fingerprint text,
  p_expected_version integer,
  p_client_request_id uuid,
  p_request_id text
) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM private.require_active_society_member(p_society_id);
  PERFORM private.away_schedule_edit_reviewed(
    p_society_id, p_schedule_id, p_period_ids, p_periods,
    p_preview_fingerprint, p_expected_version,
    p_client_request_id, p_request_id
  );
END;
$$;
REVOKE ALL ON FUNCTION public.away_schedule_edit_reviewed(
  uuid, uuid, uuid[], jsonb, text, integer, uuid, text
) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.away_schedule_edit_reviewed(
  uuid, uuid, uuid[], jsonb, text, integer, uuid, text
) TO authenticated;

ALTER FUNCTION public.away_visit_batch_save(
  uuid, uuid, text, uuid, uuid, uuid, jsonb, uuid, text
) SET SCHEMA private;
REVOKE ALL ON FUNCTION private.away_visit_batch_save(
  uuid, uuid, text, uuid, uuid, uuid, jsonb, uuid, text
) FROM PUBLIC, anon, authenticated, service_role;
CREATE FUNCTION public.away_visit_batch_save(
  p_society_id uuid,
  p_schedule_id uuid,
  p_visit_kind text,
  p_target_membership_id uuid,
  p_target_staff_id uuid,
  p_preapproval_id uuid,
  p_windows jsonb,
  p_batch_client_request_id uuid,
  p_request_id text
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM private.require_active_society_member(p_society_id);
  RETURN private.away_visit_batch_save(
    p_society_id, p_schedule_id, p_visit_kind,
    p_target_membership_id, p_target_staff_id, p_preapproval_id,
    p_windows, p_batch_client_request_id, p_request_id
  );
END;
$$;
REVOKE ALL ON FUNCTION public.away_visit_batch_save(
  uuid, uuid, text, uuid, uuid, uuid, jsonb, uuid, text
) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.away_visit_batch_save(
  uuid, uuid, text, uuid, uuid, uuid, jsonb, uuid, text
) TO authenticated;

ALTER FUNCTION public.away_delivery_decide(uuid, uuid, text, text)
  SET SCHEMA private;
REVOKE ALL ON FUNCTION private.away_delivery_decide(uuid, uuid, text, text)
  FROM PUBLIC, anon, authenticated, service_role;
CREATE FUNCTION public.away_delivery_decide(
  p_society_id uuid,
  p_entry_id uuid,
  p_decision text,
  p_request_id text
) RETURNS public.delivery_entries
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM private.require_active_society_member(p_society_id);
  RETURN private.away_delivery_decide(
    p_society_id, p_entry_id, p_decision, p_request_id
  );
END;
$$;
REVOKE ALL ON FUNCTION public.away_delivery_decide(uuid, uuid, text, text)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.away_delivery_decide(uuid, uuid, text, text)
  TO authenticated;
