-- Authorise society membership before security-definer validation or row lookup.
CREATE FUNCTION private.require_active_society_member(p_society_id uuid)
RETURNS void
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NOT private.is_member(p_society_id) THEN
    RAISE EXCEPTION 'Not a society member.' USING ERRCODE = '42501';
  END IF;
END;
$$;
REVOKE ALL ON FUNCTION private.require_active_society_member(uuid)
  FROM PUBLIC, anon, authenticated, service_role;

ALTER FUNCTION public.amenity_capacity_save(
  uuid, uuid, uuid, text, integer, integer, integer, integer, integer,
  integer, integer, integer, text[], timestamptz, text
) SET SCHEMA private;
CREATE FUNCTION public.amenity_capacity_save(
  p_society_id uuid,
  p_amenity_id uuid,
  p_parent_amenity_id uuid,
  p_booking_mode text,
  p_setup_minutes integer,
  p_cleanup_minutes integer,
  p_lead_minutes integer,
  p_horizon_days integer,
  p_daily_limit integer,
  p_rolling_limit integer,
  p_weekly_peak_limit integer,
  p_guest_capacity integer,
  p_accessibility_features text[],
  p_expected_updated_at timestamptz,
  p_request_id text
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM private.require_active_society_member(p_society_id);
  RETURN private.amenity_capacity_save(
    p_society_id, p_amenity_id, p_parent_amenity_id, p_booking_mode,
    p_setup_minutes, p_cleanup_minutes, p_lead_minutes, p_horizon_days,
    p_daily_limit, p_rolling_limit, p_weekly_peak_limit, p_guest_capacity,
    p_accessibility_features, p_expected_updated_at, p_request_id
  );
END;
$$;

ALTER FUNCTION public.amenity_equipment_transition(
  uuid, uuid, text, integer, text, text, integer, text
) SET SCHEMA private;
CREATE FUNCTION public.amenity_equipment_transition(
  p_society_id uuid,
  p_equipment_reservation_id uuid,
  p_action text,
  p_quantity integer,
  p_note text,
  p_evidence_path text,
  p_expected_version integer,
  p_request_id text
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM private.require_active_society_member(p_society_id);
  RETURN private.amenity_equipment_transition(
    p_society_id, p_equipment_reservation_id, p_action, p_quantity,
    p_note, p_evidence_path, p_expected_version, p_request_id
  );
END;
$$;

ALTER FUNCTION public.amenity_equipment_hire_transition(
  uuid, uuid, text, text, integer, text
) SET SCHEMA private;
CREATE FUNCTION public.amenity_equipment_hire_transition(
  p_society_id uuid,
  p_hire_id uuid,
  p_action text,
  p_evidence_path text,
  p_expected_version integer,
  p_request_id text
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM private.require_active_society_member(p_society_id);
  RETURN private.amenity_equipment_hire_transition(
    p_society_id, p_hire_id, p_action, p_evidence_path,
    p_expected_version, p_request_id
  );
END;
$$;

ALTER FUNCTION public.owner_residence_submit(
  uuid, uuid, text, date, text, uuid, text
) SET SCHEMA private;
CREATE FUNCTION public.owner_residence_submit(
  p_society_id uuid,
  p_occupant_link_id uuid,
  p_proposed_state text,
  p_effective_on date,
  p_evidence_reference text,
  p_client_request_id uuid,
  p_request_id text
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM private.require_active_society_member(p_society_id);
  RETURN private.owner_residence_submit(
    p_society_id, p_occupant_link_id, p_proposed_state, p_effective_on,
    p_evidence_reference, p_client_request_id, p_request_id
  );
END;
$$;

ALTER FUNCTION public.owner_residence_report(
  uuid, uuid, text, integer, text
) SET SCHEMA private;
CREATE FUNCTION public.owner_residence_report(
  p_society_id uuid,
  p_occupant_link_id uuid,
  p_reason text,
  p_expected_version integer,
  p_request_id text
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM private.require_active_society_member(p_society_id);
  RETURN private.owner_residence_report(
    p_society_id, p_occupant_link_id, p_reason,
    p_expected_version, p_request_id
  );
END;
$$;

ALTER FUNCTION public.household_flat_eligibility_get(uuid, uuid)
  SET SCHEMA private;
CREATE FUNCTION public.household_flat_eligibility_get(
  p_society_id uuid,
  p_unit_id uuid
) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM private.require_active_society_member(p_society_id);
  RETURN private.household_flat_eligibility_get(
    p_society_id, p_unit_id
  );
END;
$$;

ALTER FUNCTION public.directory_protections_own_get(uuid)
  SET SCHEMA private;
CREATE FUNCTION public.directory_protections_own_get(
  p_society_id uuid
) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM private.require_active_society_member(p_society_id);
  RETURN private.directory_protections_own_get(p_society_id);
END;
$$;

ALTER FUNCTION public.directory_protection_renew(
  uuid, uuid, integer, text
) SET SCHEMA private;
CREATE FUNCTION public.directory_protection_renew(
  p_society_id uuid,
  p_protection_id uuid,
  p_expected_version integer,
  p_request_id text
) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM private.require_active_society_member(p_society_id);
  PERFORM private.directory_protection_renew(
    p_society_id, p_protection_id, p_expected_version, p_request_id
  );
END;
$$;

ALTER FUNCTION public.gate_activity_list(
  uuid, uuid, timestamptz, timestamptz, text, integer, integer
) SET SCHEMA private;
CREATE FUNCTION public.gate_activity_list(
  p_society_id uuid,
  p_unit_id uuid,
  p_from timestamptz,
  p_to timestamptz,
  p_source_kind text,
  p_limit integer,
  p_offset integer
) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM private.require_active_society_member(p_society_id);
  RETURN private.gate_activity_list(
    p_society_id, p_unit_id, p_from, p_to, p_source_kind,
    p_limit, p_offset
  );
END;
$$;

ALTER FUNCTION public.gate_activity_share_list(uuid) SET SCHEMA private;
CREATE FUNCTION public.gate_activity_share_list(
  p_society_id uuid
) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM private.require_active_society_member(p_society_id);
  RETURN private.gate_activity_share_list(p_society_id);
END;
$$;

ALTER FUNCTION public.gate_activity_share_revoke(
  uuid, uuid, integer, text
) SET SCHEMA private;
CREATE FUNCTION public.gate_activity_share_revoke(
  p_society_id uuid,
  p_share_id uuid,
  p_expected_version integer,
  p_request_id text
) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM private.require_active_society_member(p_society_id);
  PERFORM private.gate_activity_share_revoke(
    p_society_id, p_share_id, p_expected_version, p_request_id
  );
END;
$$;

ALTER FUNCTION public.gate_activity_summary(
  uuid, uuid, integer, text
) SET SCHEMA private;
CREATE FUNCTION public.gate_activity_summary(
  p_society_id uuid,
  p_unit_id uuid,
  p_days integer,
  p_source_kind text
) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM private.require_active_society_member(p_society_id);
  RETURN private.gate_activity_summary(
    p_society_id, p_unit_id, p_days, p_source_kind
  );
END;
$$;

ALTER FUNCTION public.away_settings_get(uuid) SET SCHEMA private;
CREATE FUNCTION public.away_settings_get(
  p_society_id uuid
) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM private.require_active_society_member(p_society_id);
  RETURN private.away_settings_get(p_society_id);
END;
$$;

ALTER FUNCTION public.away_schedule_return(
  uuid, uuid, timestamptz, integer, text
) SET SCHEMA private;
CREATE FUNCTION public.away_schedule_return(
  p_society_id uuid,
  p_schedule_id uuid,
  p_ends_at timestamptz,
  p_expected_version integer,
  p_request_id text
) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM private.require_active_society_member(p_society_id);
  PERFORM private.away_schedule_return(
    p_society_id, p_schedule_id, p_ends_at,
    p_expected_version, p_request_id
  );
END;
$$;

ALTER FUNCTION public.away_cancel(uuid, uuid, integer, text)
  SET SCHEMA private;
CREATE FUNCTION public.away_cancel(
  p_society_id uuid,
  p_schedule_id uuid,
  p_expected_version integer,
  p_request_id text
) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM private.require_active_society_member(p_society_id);
  PERFORM private.away_cancel(
    p_society_id, p_schedule_id, p_expected_version, p_request_id
  );
END;
$$;

ALTER FUNCTION public.away_visit_respond(
  uuid, uuid, boolean, integer, text
) SET SCHEMA private;
CREATE FUNCTION public.away_visit_respond(
  p_society_id uuid,
  p_visit_id uuid,
  p_accept boolean,
  p_expected_version integer,
  p_request_id text
) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM private.require_active_society_member(p_society_id);
  PERFORM private.away_visit_respond(
    p_society_id, p_visit_id, p_accept, p_expected_version, p_request_id
  );
END;
$$;

ALTER FUNCTION public.away_visit_revoke(uuid, uuid, integer, text)
  SET SCHEMA private;
CREATE FUNCTION public.away_visit_revoke(
  p_society_id uuid,
  p_visit_id uuid,
  p_expected_version integer,
  p_request_id text
) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM private.require_active_society_member(p_society_id);
  PERFORM private.away_visit_revoke(
    p_society_id, p_visit_id, p_expected_version, p_request_id
  );
END;
$$;

ALTER FUNCTION public.away_helper_respond(uuid, uuid, text, text)
  SET SCHEMA private;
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

ALTER FUNCTION public.away_pending_requests_get(uuid) SET SCHEMA private;
CREATE FUNCTION public.away_pending_requests_get(
  p_society_id uuid
) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM private.require_active_society_member(p_society_id);
  RETURN private.away_pending_requests_get(p_society_id);
END;
$$;

REVOKE ALL ON FUNCTION private.amenity_capacity_save(
  uuid, uuid, uuid, text, integer, integer, integer, integer, integer,
  integer, integer, integer, text[], timestamptz, text
) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.amenity_equipment_transition(
  uuid, uuid, text, integer, text, text, integer, text
) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.amenity_equipment_hire_transition(
  uuid, uuid, text, text, integer, text
) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.owner_residence_submit(
  uuid, uuid, text, date, text, uuid, text
) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.owner_residence_report(
  uuid, uuid, text, integer, text
) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.household_flat_eligibility_get(uuid, uuid)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.directory_protections_own_get(uuid)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.directory_protection_renew(
  uuid, uuid, integer, text
) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.gate_activity_list(
  uuid, uuid, timestamptz, timestamptz, text, integer, integer
) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.gate_activity_share_list(uuid)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.gate_activity_share_revoke(
  uuid, uuid, integer, text
) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.gate_activity_summary(
  uuid, uuid, integer, text
) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.away_settings_get(uuid)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.away_schedule_return(
  uuid, uuid, timestamptz, integer, text
) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.away_cancel(uuid, uuid, integer, text)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.away_visit_respond(
  uuid, uuid, boolean, integer, text
) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.away_visit_revoke(
  uuid, uuid, integer, text
) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.away_helper_respond(uuid, uuid, text, text)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.away_pending_requests_get(uuid)
  FROM PUBLIC, anon, authenticated, service_role;

REVOKE ALL ON FUNCTION public.amenity_capacity_save(
  uuid, uuid, uuid, text, integer, integer, integer, integer, integer,
  integer, integer, integer, text[], timestamptz, text
) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.amenity_capacity_save(
  uuid, uuid, uuid, text, integer, integer, integer, integer, integer,
  integer, integer, integer, text[], timestamptz, text
) TO authenticated;
REVOKE ALL ON FUNCTION public.amenity_equipment_transition(
  uuid, uuid, text, integer, text, text, integer, text
) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.amenity_equipment_transition(
  uuid, uuid, text, integer, text, text, integer, text
) TO authenticated;
REVOKE ALL ON FUNCTION public.amenity_equipment_hire_transition(
  uuid, uuid, text, text, integer, text
) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.amenity_equipment_hire_transition(
  uuid, uuid, text, text, integer, text
) TO authenticated;
REVOKE ALL ON FUNCTION public.owner_residence_submit(
  uuid, uuid, text, date, text, uuid, text
) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.owner_residence_submit(
  uuid, uuid, text, date, text, uuid, text
) TO authenticated;
REVOKE ALL ON FUNCTION public.owner_residence_report(
  uuid, uuid, text, integer, text
) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.owner_residence_report(
  uuid, uuid, text, integer, text
) TO authenticated;
REVOKE ALL ON FUNCTION public.household_flat_eligibility_get(uuid, uuid)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.household_flat_eligibility_get(uuid, uuid)
  TO authenticated;
REVOKE ALL ON FUNCTION public.directory_protections_own_get(uuid)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.directory_protections_own_get(uuid)
  TO authenticated;
REVOKE ALL ON FUNCTION public.directory_protection_renew(
  uuid, uuid, integer, text
) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.directory_protection_renew(
  uuid, uuid, integer, text
) TO authenticated;
REVOKE ALL ON FUNCTION public.gate_activity_list(
  uuid, uuid, timestamptz, timestamptz, text, integer, integer
) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.gate_activity_list(
  uuid, uuid, timestamptz, timestamptz, text, integer, integer
) TO authenticated;
REVOKE ALL ON FUNCTION public.gate_activity_share_list(uuid)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.gate_activity_share_list(uuid)
  TO authenticated;
REVOKE ALL ON FUNCTION public.gate_activity_share_revoke(
  uuid, uuid, integer, text
) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.gate_activity_share_revoke(
  uuid, uuid, integer, text
) TO authenticated;
REVOKE ALL ON FUNCTION public.gate_activity_summary(
  uuid, uuid, integer, text
) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.gate_activity_summary(
  uuid, uuid, integer, text
) TO authenticated;
REVOKE ALL ON FUNCTION public.away_settings_get(uuid)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.away_settings_get(uuid) TO authenticated;
REVOKE ALL ON FUNCTION public.away_schedule_return(
  uuid, uuid, timestamptz, integer, text
) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.away_schedule_return(
  uuid, uuid, timestamptz, integer, text
) TO authenticated;
REVOKE ALL ON FUNCTION public.away_cancel(uuid, uuid, integer, text)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.away_cancel(uuid, uuid, integer, text)
  TO authenticated;
REVOKE ALL ON FUNCTION public.away_visit_respond(
  uuid, uuid, boolean, integer, text
) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.away_visit_respond(
  uuid, uuid, boolean, integer, text
) TO authenticated;
REVOKE ALL ON FUNCTION public.away_visit_revoke(
  uuid, uuid, integer, text
) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.away_visit_revoke(
  uuid, uuid, integer, text
) TO authenticated;
REVOKE ALL ON FUNCTION public.away_helper_respond(uuid, uuid, text, text)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.away_helper_respond(uuid, uuid, text, text)
  TO authenticated;
REVOKE ALL ON FUNCTION public.away_pending_requests_get(uuid)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.away_pending_requests_get(uuid)
  TO authenticated;
