-- P72.9: distinguish a usable emergency contact from its last readiness check.
ALTER TABLE public.sos_contacts
  ADD COLUMN revision integer NOT NULL DEFAULT 1 CHECK (revision > 0);

CREATE TABLE public.sos_contact_checks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  society_id uuid NOT NULL REFERENCES public.societies (id) ON DELETE RESTRICT,
  contact_id uuid,
  contact_revision integer,
  target_type text NOT NULL CHECK (target_type IN ('contact', 'fallback')),
  checked_on date NOT NULL,
  result text NOT NULL CHECK (result IN ('passed', 'needs_attention')),
  private_note text,
  checked_by uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT sos_contact_checks_contact_same_society_fkey
    FOREIGN KEY (society_id, contact_id)
    REFERENCES public.sos_contacts (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT sos_contact_checks_target_check CHECK (
    (
      target_type = 'contact'
      AND contact_id IS NOT NULL
      AND contact_revision IS NOT NULL
      AND contact_revision > 0
    )
    OR (
      target_type = 'fallback'
      AND contact_id IS NULL
      AND contact_revision IS NULL
    )
  ),
  CONSTRAINT sos_contact_checks_note_check CHECK (
    private_note IS NULL
    OR (private_note = btrim(private_note) AND char_length(private_note) BETWEEN 1 AND 500)
  )
);

CREATE INDEX sos_contact_checks_contact_latest_idx
  ON public.sos_contact_checks (society_id, contact_id, contact_revision, checked_on DESC);
CREATE INDEX sos_contact_checks_fallback_latest_idx
  ON public.sos_contact_checks (society_id, checked_on DESC)
  WHERE target_type = 'fallback';
CREATE INDEX sos_contact_checks_checker_idx
  ON public.sos_contact_checks (checked_by);
CREATE TRIGGER sos_contact_checks_append_only
  BEFORE UPDATE OR DELETE ON public.sos_contact_checks
  FOR EACH ROW EXECUTE FUNCTION private.reject_append_only_mutation();
CREATE TRIGGER sos_contact_checks_no_truncate
  BEFORE TRUNCATE ON public.sos_contact_checks
  FOR EACH STATEMENT EXECUTE FUNCTION private.reject_append_only_mutation();

ALTER TABLE public.sos_contact_checks ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.sos_contact_checks
  FROM PUBLIC, anon, authenticated, service_role;
CREATE POLICY sos_contact_checks_no_direct_access
  ON public.sos_contact_checks
  FOR ALL TO authenticated USING (false) WITH CHECK (false);

CREATE FUNCTION private.sos_contact_save_record(
  p_society_id uuid,
  p_contact_id uuid,
  p_label text,
  p_phone text,
  p_sort_order integer,
  p_expected_revision integer,
  p_request_id text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  contact_row public.sos_contacts;
  clean_label text := btrim(COALESCE(p_label, ''));
  clean_phone text := btrim(COALESCE(p_phone, ''));
BEGIN
  PERFORM private.sos_authorize(p_society_id, ARRAY['admin']::text[], true);
  IF char_length(clean_label) NOT BETWEEN 1 AND 60
    OR char_length(clean_phone) NOT BETWEEN 2 AND 20
    OR clean_phone !~ '^\+?[0-9]([0-9 -]*[0-9])?$'
    OR p_sort_order IS NULL
    OR p_sort_order NOT BETWEEN 0 AND 999
  THEN
    RAISE EXCEPTION 'Enter a name and a valid phone number.'
      USING ERRCODE = '22023';
  END IF;
  IF p_contact_id IS NULL THEN
    INSERT INTO public.sos_contacts (
      society_id, label, phone, sort_order, created_by, updated_by
    )
    VALUES (
      p_society_id, clean_label, clean_phone, p_sort_order, auth.uid(), auth.uid()
    )
    RETURNING * INTO contact_row;
  ELSE
    SELECT * INTO contact_row
    FROM public.sos_contacts
    WHERE society_id = p_society_id AND id = p_contact_id
    FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Emergency contact not found.' USING ERRCODE = 'P0002';
    END IF;
    IF p_expected_revision IS NULL
      OR contact_row.revision <> p_expected_revision
    THEN
      RAISE EXCEPTION 'The emergency contact changed in another session.'
        USING ERRCODE = '23505', HINT = 'stale_record';
    END IF;
    UPDATE public.sos_contacts
    SET label = clean_label,
        phone = clean_phone,
        sort_order = p_sort_order,
        revision = revision + CASE
          WHEN phone IS DISTINCT FROM clean_phone THEN 1 ELSE 0
        END,
        updated_by = auth.uid(),
        updated_at = clock_timestamp()
    WHERE society_id = p_society_id AND id = p_contact_id
    RETURNING * INTO contact_row;
  END IF;
  INSERT INTO public.audit_logs (
    society_id, actor_id, actor_role, action, entity_type, entity_id,
    "after", request_id
  )
  VALUES (
    p_society_id, auth.uid(), 'admin',
    CASE WHEN p_contact_id IS NULL THEN 'sos.contact.create'
      ELSE 'sos.contact.update' END,
    'sos_contact', contact_row.id::text,
    pg_catalog.jsonb_build_object(
      'label', clean_label,
      'sort_order', p_sort_order,
      'revision', contact_row.revision
    ),
    p_request_id
  );
  RETURN contact_row.id;
END;
$$;

REVOKE ALL ON FUNCTION private.sos_contact_save_record(
  uuid, uuid, text, text, integer, integer, text
) FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.sos_contact_save(
  p_society_id uuid,
  p_contact_id uuid,
  p_label text,
  p_phone text,
  p_sort_order integer,
  p_request_id text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  current_revision integer;
BEGIN
  IF p_contact_id IS NOT NULL THEN
    SELECT revision INTO current_revision
    FROM public.sos_contacts
    WHERE society_id = p_society_id AND id = p_contact_id;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Emergency contact not found.' USING ERRCODE = 'P0002';
    END IF;
  END IF;
  RETURN private.sos_contact_save_record(
    p_society_id, p_contact_id, p_label, p_phone, p_sort_order,
    current_revision, p_request_id
  );
END;
$$;

CREATE FUNCTION public.sos_contact_save(
  p_society_id uuid,
  p_contact_id uuid,
  p_label text,
  p_phone text,
  p_sort_order integer,
  p_expected_revision integer,
  p_request_id text
)
RETURNS uuid
LANGUAGE sql
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT private.sos_contact_save_record(
    p_society_id, p_contact_id, p_label, p_phone, p_sort_order,
    p_expected_revision, p_request_id
  )
$$;

REVOKE ALL ON FUNCTION public.sos_contact_save(
  uuid, uuid, text, text, integer, text
) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.sos_contact_save(
  uuid, uuid, text, text, integer, text
) TO authenticated;
REVOKE ALL ON FUNCTION public.sos_contact_save(
  uuid, uuid, text, text, integer, integer, text
) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.sos_contact_save(
  uuid, uuid, text, text, integer, integer, text
) TO authenticated;

CREATE FUNCTION public.sos_contact_check_record(
  p_society_id uuid,
  p_contact_id uuid,
  p_expected_revision integer,
  p_checked_on date,
  p_result text,
  p_private_note text,
  p_request_id text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  contact_row public.sos_contacts;
  check_row public.sos_contact_checks;
BEGIN
  PERFORM private.sos_authorize(p_society_id, ARRAY['admin']::text[], true);
  IF p_checked_on IS NULL
    OR p_checked_on > private.communication_today()
    OR p_result IS NULL
    OR p_result NOT IN ('passed', 'needs_attention')
    OR (
      p_private_note IS NOT NULL
      AND (
        p_private_note <> btrim(p_private_note)
        OR char_length(p_private_note) NOT BETWEEN 1 AND 500
      )
    )
  THEN
    RAISE EXCEPTION 'Check the readiness date, result and note.'
      USING ERRCODE = '22023';
  END IF;
  IF p_contact_id IS NOT NULL THEN
    SELECT * INTO contact_row
    FROM public.sos_contacts
    WHERE society_id = p_society_id
      AND id = p_contact_id
      AND archived_at IS NULL
    FOR SHARE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'The emergency contact is unavailable.'
        USING ERRCODE = 'P0002';
    END IF;
    IF p_expected_revision IS NULL
      OR contact_row.revision <> p_expected_revision
    THEN
      RAISE EXCEPTION 'The emergency contact changed. Review it again.'
        USING ERRCODE = '23505', HINT = 'stale_record';
    END IF;
  ELSIF p_expected_revision IS NOT NULL THEN
    RAISE EXCEPTION 'The fallback check has no contact revision.'
      USING ERRCODE = '22023';
  END IF;
  INSERT INTO public.sos_contact_checks (
    society_id, contact_id, contact_revision, target_type,
    checked_on, result, private_note, checked_by
  )
  VALUES (
    p_society_id,
    p_contact_id,
    contact_row.revision,
    CASE WHEN p_contact_id IS NULL THEN 'fallback' ELSE 'contact' END,
    p_checked_on,
    p_result,
    p_private_note,
    auth.uid()
  )
  RETURNING * INTO check_row;
  INSERT INTO public.audit_logs (
    society_id, actor_id, actor_role, action, entity_type, entity_id, request_id
  )
  VALUES (
    p_society_id, auth.uid(), 'admin', 'sos.contact_check_record',
    CASE WHEN p_contact_id IS NULL THEN 'sos_fallback' ELSE 'sos_contact' END,
    COALESCE(p_contact_id, p_society_id)::text, p_request_id
  );
  RETURN pg_catalog.jsonb_build_object(
    'id', check_row.id,
    'contact_id', check_row.contact_id,
    'target_type', check_row.target_type,
    'checked_on', check_row.checked_on,
    'result', check_row.result,
    'readiness', check_row.result
  );
END;
$$;

REVOKE ALL ON FUNCTION public.sos_contact_check_record(
  uuid, uuid, integer, date, text, text, text
) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.sos_contact_check_record(
  uuid, uuid, integer, date, text, text, text
) TO authenticated;

CREATE FUNCTION public.sos_contact_readiness_get(p_society_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  management boolean;
BEGIN
  PERFORM private.sos_authorize(
    p_society_id,
    ARRAY['admin', 'committee', 'guard', 'resident']::text[],
    false
  );
  management := private.has_role(
    p_society_id, ARRAY['admin', 'committee']::text[]
  );
  RETURN pg_catalog.jsonb_build_object(
    'contacts', COALESCE((
      SELECT pg_catalog.jsonb_agg(
        pg_catalog.jsonb_build_object(
          'id', contact.id,
          'revision', contact.revision,
          'checked_on', latest.checked_on,
          'readiness', CASE
            WHEN latest.checked_on IS NULL THEN 'never_checked'
            WHEN latest.checked_on < private.communication_today() - interval '90 days'
              THEN 'stale'
            ELSE latest.result
          END
        )
        ORDER BY contact.id
      )
      FROM public.sos_contacts AS contact
      LEFT JOIN LATERAL (
        SELECT check_row.*
        FROM public.sos_contact_checks AS check_row
        WHERE check_row.society_id = contact.society_id
          AND check_row.contact_id = contact.id
          AND check_row.contact_revision = contact.revision
        ORDER BY check_row.checked_on DESC, check_row.created_at DESC, check_row.id DESC
        LIMIT 1
      ) AS latest ON true
      WHERE contact.society_id = p_society_id
        AND (contact.archived_at IS NULL OR management)
    ), '[]'::jsonb),
    'fallback', CASE WHEN management THEN (
      SELECT pg_catalog.jsonb_build_object(
        'checked_on', check_row.checked_on,
        'readiness', CASE
          WHEN check_row.checked_on < private.communication_today() - interval '90 days'
            THEN 'stale'
          ELSE check_row.result
        END
      )
      FROM public.sos_contact_checks AS check_row
      WHERE check_row.society_id = p_society_id
        AND check_row.target_type = 'fallback'
      ORDER BY check_row.checked_on DESC, check_row.created_at DESC, check_row.id DESC
      LIMIT 1
    ) END,
    'history', CASE WHEN management THEN COALESCE((
      SELECT pg_catalog.jsonb_agg(
        pg_catalog.jsonb_build_object(
          'id', check_row.id,
          'contact_label', COALESCE(contact.label, 'Society fallback procedure'),
          'target_type', check_row.target_type,
          'checked_on', check_row.checked_on,
          'result', check_row.result,
          'private_note', check_row.private_note,
          'checked_by_name', profile.full_name
        )
        ORDER BY check_row.checked_on DESC, check_row.created_at DESC, check_row.id DESC
      )
      FROM (
        SELECT *
        FROM public.sos_contact_checks
        WHERE society_id = p_society_id
        ORDER BY checked_on DESC, created_at DESC, id DESC
        LIMIT 100
      ) AS check_row
      LEFT JOIN public.sos_contacts AS contact
        ON contact.society_id = check_row.society_id
        AND contact.id = check_row.contact_id
      JOIN public.profiles AS profile
        ON profile.id = check_row.checked_by
    ), '[]'::jsonb) ELSE '[]'::jsonb END
  );
END;
$$;

REVOKE ALL ON FUNCTION public.sos_contact_readiness_get(uuid)
  FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.sos_contact_readiness_get(uuid)
  TO authenticated;
