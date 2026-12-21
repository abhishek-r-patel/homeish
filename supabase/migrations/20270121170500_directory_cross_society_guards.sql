-- Guard replaced and new entry points, and index the full composite foreign key.
CREATE INDEX directory_protection_review_case_scope_idx
  ON public.directory_protections (society_id, review_case_id);

ALTER FUNCTION private.directory_protection_renew(uuid, uuid, integer, text)
  RENAME TO directory_protection_renew_pre_completion;
ALTER FUNCTION public.directory_protection_renew(uuid, uuid, integer, text)
  SET SCHEMA private;
DROP FUNCTION private.directory_protection_renew_pre_completion(
  uuid, uuid, integer, text
);
REVOKE ALL ON FUNCTION private.directory_protection_renew(uuid, uuid, integer, text)
  FROM PUBLIC, anon, authenticated, service_role;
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
REVOKE ALL ON FUNCTION public.directory_protection_renew(uuid, uuid, integer, text)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.directory_protection_renew(uuid, uuid, integer, text)
  TO authenticated;

ALTER FUNCTION private.away_visit_respond(uuid, uuid, boolean, integer, text)
  RENAME TO away_visit_respond_pre_completion;
ALTER FUNCTION public.away_visit_respond(uuid, uuid, boolean, integer, text)
  SET SCHEMA private;
DROP FUNCTION private.away_visit_respond_pre_completion(
  uuid, uuid, boolean, integer, text
);
REVOKE ALL ON FUNCTION private.away_visit_respond(uuid, uuid, boolean, integer, text)
  FROM PUBLIC, anon, authenticated, service_role;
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
REVOKE ALL ON FUNCTION public.away_visit_respond(uuid, uuid, boolean, integer, text)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.away_visit_respond(uuid, uuid, boolean, integer, text)
  TO authenticated;

ALTER FUNCTION public.directory_visibility_restore(
  uuid, uuid, uuid[], text, uuid, text
) SET SCHEMA private;
REVOKE ALL ON FUNCTION private.directory_visibility_restore(
  uuid, uuid, uuid[], text, uuid, text
) FROM PUBLIC, anon, authenticated, service_role;
CREATE FUNCTION public.directory_visibility_restore(
  p_society_id uuid,
  p_unit_id uuid,
  p_protection_ids uuid[],
  p_preview_fingerprint text,
  p_client_request_id uuid,
  p_request_id text
) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM private.require_active_society_member(p_society_id);
  PERFORM private.directory_visibility_restore(
    p_society_id, p_unit_id, p_protection_ids, p_preview_fingerprint,
    p_client_request_id, p_request_id
  );
END;
$$;
REVOKE ALL ON FUNCTION public.directory_visibility_restore(
  uuid, uuid, uuid[], text, uuid, text
) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.directory_visibility_restore(
  uuid, uuid, uuid[], text, uuid, text
) TO authenticated;

ALTER FUNCTION public.away_visit_privacy_confirm(uuid, uuid, integer, text)
  SET SCHEMA private;
REVOKE ALL ON FUNCTION private.away_visit_privacy_confirm(uuid, uuid, integer, text)
  FROM PUBLIC, anon, authenticated, service_role;
CREATE FUNCTION public.away_visit_privacy_confirm(
  p_society_id uuid,
  p_visit_id uuid,
  p_expected_version integer,
  p_request_id text
) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM private.require_active_society_member(p_society_id);
  PERFORM private.away_visit_privacy_confirm(
    p_society_id, p_visit_id, p_expected_version, p_request_id
  );
END;
$$;
REVOKE ALL ON FUNCTION public.away_visit_privacy_confirm(uuid, uuid, integer, text)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.away_visit_privacy_confirm(uuid, uuid, integer, text)
  TO authenticated;
