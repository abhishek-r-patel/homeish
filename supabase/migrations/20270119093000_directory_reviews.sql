-- Connect private case outcomes, objections and restoration notices to masks.

CREATE TABLE public.directory_protection_objections (
  id uuid PRIMARY KEY DEFAULT extensions.gen_random_uuid(),
  society_id uuid NOT NULL REFERENCES public.societies (id) ON DELETE RESTRICT,
  protection_id uuid NOT NULL,
  case_id uuid NOT NULL,
  membership_id uuid NOT NULL,
  reason text NOT NULL CHECK (char_length(btrim(reason)) BETWEEN 3 AND 1000),
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'upheld', 'withdrawn')),
  resolved_by uuid REFERENCES public.profiles (id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  resolved_at timestamptz,
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  request_id text NOT NULL CHECK (char_length(request_id) BETWEEN 1 AND 128),
  CONSTRAINT directory_objection_protection_fkey
    FOREIGN KEY (society_id, protection_id)
    REFERENCES public.directory_protections (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT directory_objection_case_fkey
    FOREIGN KEY (society_id, case_id)
    REFERENCES public.privacy_cases (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT directory_objection_membership_fkey
    FOREIGN KEY (society_id, membership_id)
    REFERENCES public.memberships (society_id, id) ON DELETE RESTRICT,
  UNIQUE (society_id, case_id)
);
CREATE INDEX directory_objection_protection_idx
  ON public.directory_protection_objections (
    society_id, protection_id, status, created_at DESC
  );
CREATE INDEX directory_objection_case_idx
  ON public.directory_protection_objections (case_id);
CREATE INDEX directory_objection_membership_idx
  ON public.directory_protection_objections (membership_id);
CREATE INDEX directory_objection_resolver_idx
  ON public.directory_protection_objections (resolved_by);

ALTER TABLE public.directory_protection_objections ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.directory_protection_objections
  FROM PUBLIC, anon, authenticated, service_role;
CREATE POLICY directory_objection_private
  ON public.directory_protection_objections FOR ALL TO authenticated
  USING (false) WITH CHECK (false);
CREATE TRIGGER directory_objection_no_delete
  BEFORE DELETE ON public.directory_protection_objections
  FOR EACH ROW EXECUTE FUNCTION private.reject_append_only_mutation();

CREATE FUNCTION private.directory_privacy_case_decided()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  protection public.directory_protections;
  objection public.directory_protection_objections;
BEGIN
  IF NEW.case_kind = 'directory_protection'
    AND OLD.status IS DISTINCT FROM NEW.status
    AND NEW.status = 'resolved'
  THEN
    SELECT * INTO protection
    FROM public.directory_protections
    WHERE society_id = NEW.society_id AND case_id = NEW.id;
    IF NOT FOUND THEN
      SELECT * INTO objection
      FROM public.directory_protection_objections
      WHERE society_id = NEW.society_id AND case_id = NEW.id;
      IF FOUND THEN
        SELECT * INTO protection
        FROM public.directory_protections
        WHERE society_id = NEW.society_id AND id = objection.protection_id;
        UPDATE public.directory_protection_objections
        SET
          status = CASE
            WHEN NEW.close_outcome IN ('approved', 'partially_approved')
              THEN 'upheld'
            ELSE 'withdrawn'
          END,
          resolved_by = NEW.updated_by,
          resolved_at = clock_timestamp(),
          version = version + 1
        WHERE society_id = NEW.society_id AND id = objection.id;
      END IF;
    END IF;
    IF protection.id IS NOT NULL THEN
      IF NEW.close_outcome IN ('approved', 'partially_approved') THEN
        UPDATE public.directory_protections
        SET
          status = 'protected',
          review_on = current_date + 365,
          removal_on = NULL,
          removed_at = NULL,
          version = version + 1
        WHERE society_id = NEW.society_id AND id = protection.id;
      ELSIF NEW.close_outcome = 'refused' THEN
        UPDATE public.directory_protections
        SET
          status = 'removal_pending',
          removal_on = current_date + 7,
          removed_at = NULL,
          version = version + 1
        WHERE society_id = NEW.society_id AND id = protection.id;
      END IF;
      PERFORM private.create_notification(
        NEW.society_id, NEW.requester_id, 'directory_protection_decision',
        'Directory privacy review updated',
        'Open Directory privacy help to review the private outcome and any notice period.',
        'directory_privacy_case', NEW.id, NEW.id::text
      );
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION private.directory_privacy_case_decided()
  FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER directory_privacy_case_decided
  AFTER UPDATE OF status, close_outcome ON public.privacy_cases
  FOR EACH ROW EXECUTE FUNCTION private.directory_privacy_case_decided();

CREATE FUNCTION public.directory_protection_objection_open(
  p_society_id uuid,
  p_protection_id uuid,
  p_reason text,
  p_client_request_id uuid,
  p_request_id text
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  protection public.directory_protections;
  membership public.memberships;
  privacy_case_id uuid;
  result_id uuid;
BEGIN
  SELECT * INTO protection
  FROM public.directory_protections
  WHERE society_id = p_society_id
    AND id = p_protection_id
    AND status IN ('protected', 'removal_pending')
  FOR UPDATE;
  SELECT * INTO membership
  FROM public.memberships
  WHERE society_id = p_society_id
    AND id = protection.membership_id
    AND user_id = auth.uid()
    AND status = 'active';
  IF NOT FOUND
    OR char_length(btrim(COALESCE(p_reason, ''))) < 3
  THEN
    RAISE EXCEPTION 'Choose your current protected scope and a reason.'
      USING ERRCODE = '42501';
  END IF;
  privacy_case_id := public.privacy_case_open(
    p_society_id,
    'directory_protection',
    'identity',
    'privacy',
    p_reason,
    jsonb_build_object(
      'protectionId', protection.id,
      'kind', 'objection'
    ),
    p_client_request_id,
    p_request_id
  );
  INSERT INTO public.directory_protection_objections (
    society_id, protection_id, case_id, membership_id, reason, request_id
  ) VALUES (
    p_society_id, protection.id, privacy_case_id, membership.id,
    btrim(p_reason), p_request_id
  )
  ON CONFLICT (society_id, case_id) DO NOTHING
  RETURNING id INTO result_id;
  UPDATE public.directory_protections
  SET
    status = 'protected',
    removal_on = NULL,
    version = version + 1
  WHERE society_id = p_society_id AND id = protection.id;
  IF result_id IS NULL THEN
    SELECT id INTO result_id
    FROM public.directory_protection_objections
    WHERE society_id = p_society_id AND case_id = privacy_case_id;
  END IF;
  RETURN result_id;
END;
$$;
REVOKE ALL ON FUNCTION public.directory_protection_objection_open(
  uuid, uuid, text, uuid, text
) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.directory_protection_objection_open(
  uuid, uuid, text, uuid, text
) TO authenticated;

CREATE FUNCTION public.directory_protection_review(
  p_society_id uuid,
  p_protection_id uuid,
  p_keep boolean,
  p_expected_version integer,
  p_request_id text
) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  protection public.directory_protections;
BEGIN
  PERFORM private.require_active_society_admin(p_society_id);
  SELECT * INTO protection
  FROM public.directory_protections
  WHERE society_id = p_society_id AND id = p_protection_id
  FOR UPDATE;
  IF NOT FOUND OR protection.version IS DISTINCT FROM p_expected_version
    OR EXISTS (
      SELECT 1
      FROM public.directory_protection_objections AS objection
      WHERE objection.society_id = p_society_id
        AND objection.protection_id = p_protection_id
        AND objection.status = 'pending'
    )
  THEN
    RAISE EXCEPTION 'Protection changed or has a pending objection.'
      USING ERRCODE = '40001';
  END IF;
  UPDATE public.directory_protections
  SET
    status = CASE WHEN p_keep THEN 'protected' ELSE 'removal_pending' END,
    review_on = CASE WHEN p_keep THEN current_date + 365 ELSE review_on END,
    removal_on = CASE WHEN p_keep THEN NULL ELSE current_date + 7 END,
    version = version + 1
  WHERE society_id = p_society_id AND id = p_protection_id;
  PERFORM private.create_notification(
    p_society_id, membership.user_id, 'directory_protection_review',
    'Directory privacy review completed',
    CASE WHEN p_keep
      THEN 'The protection remains for another year.'
      ELSE 'Removal is scheduled after the seven-day notice period.'
    END,
    'directory_privacy_case', protection.case_id, p_request_id
  )
  FROM public.memberships AS membership
  WHERE membership.society_id = p_society_id
    AND membership.id = protection.membership_id;
END;
$$;
REVOKE ALL ON FUNCTION public.directory_protection_review(
  uuid, uuid, boolean, integer, text
) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.directory_protection_review(
  uuid, uuid, boolean, integer, text
) TO authenticated;

CREATE FUNCTION public.directory_protection_renew(
  p_society_id uuid,
  p_protection_id uuid,
  p_expected_version integer,
  p_request_id text
) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  protection public.directory_protections;
BEGIN
  SELECT * INTO protection
  FROM public.directory_protections
  JOIN public.memberships
    ON memberships.society_id = directory_protections.society_id
    AND memberships.id = directory_protections.membership_id
  WHERE directory_protections.society_id = p_society_id
    AND directory_protections.id = p_protection_id
    AND memberships.user_id = auth.uid()
    AND memberships.status = 'active'
  FOR UPDATE OF directory_protections;
  IF NOT FOUND OR protection.version IS DISTINCT FROM p_expected_version
    OR protection.status <> 'protected'
    OR protection.review_on > current_date + 30
  THEN
    RAISE EXCEPTION 'Annual Directory review is not due or changed.'
      USING ERRCODE = '40001';
  END IF;
  UPDATE public.directory_protections
  SET review_on = current_date + 365, version = version + 1
  WHERE society_id = p_society_id AND id = p_protection_id;
END;
$$;
REVOKE ALL ON FUNCTION public.directory_protection_renew(
  uuid, uuid, integer, text
) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.directory_protection_renew(
  uuid, uuid, integer, text
) TO authenticated;
