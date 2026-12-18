-- P69.6 private Duty proof, one-use authorisation and file retention.
CREATE TABLE public.duty_files (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  society_id uuid NOT NULL,
  occurrence_id uuid NOT NULL,
  attempt integer NOT NULL,
  uploader_membership_id uuid,
  uploader_roster_id uuid,
  submission_request_id uuid NOT NULL,
  preparation_request_id uuid NOT NULL,
  path text NOT NULL,
  content_type text NOT NULL,
  size_bytes integer NOT NULL,
  verified boolean NOT NULL DEFAULT false,
  verified_at timestamptz,
  attached_at timestamptz,
  expires_at timestamptz,
  cleanup_claimed_at timestamptz,
  cleanup_claim uuid,
  deleted_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT duty_files_society_id_id_key UNIQUE (society_id, id),
  CONSTRAINT duty_files_occurrence_same_society_fkey
    FOREIGN KEY (society_id, occurrence_id)
    REFERENCES public.duty_occurrences (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT duty_files_uploader_membership_same_society_fkey
    FOREIGN KEY (society_id, uploader_membership_id)
    REFERENCES public.memberships (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT duty_files_uploader_roster_same_society_fkey
    FOREIGN KEY (society_id, uploader_roster_id)
    REFERENCES public.guard_roster (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT duty_files_uploader_check
    CHECK (
      (uploader_membership_id IS NULL) <> (uploader_roster_id IS NULL)
    ),
  CONSTRAINT duty_files_attempt_check CHECK (attempt > 0),
  CONSTRAINT duty_files_path_check
    CHECK (
      char_length(path) BETWEEN 1 AND 500
      AND path LIKE society_id::text || '/duties/' || occurrence_id::text || '/%'
    ),
  CONSTRAINT duty_files_content_type_check
    CHECK (content_type IN ('image/jpeg', 'image/png', 'application/pdf')),
  CONSTRAINT duty_files_size_check
    CHECK (size_bytes BETWEEN 1 AND 5242880),
  CONSTRAINT duty_files_verified_check
    CHECK (verified = (verified_at IS NOT NULL)),
  CONSTRAINT duty_files_attachment_check
    CHECK (
      (attached_at IS NULL AND expires_at IS NULL)
      OR (attached_at IS NOT NULL)
    ),
  CONSTRAINT duty_files_cleanup_claim_check
    CHECK (
      (cleanup_claim IS NULL AND cleanup_claimed_at IS NULL)
      OR (cleanup_claim IS NOT NULL AND cleanup_claimed_at IS NOT NULL)
    ),
  CONSTRAINT duty_files_deleted_check
    CHECK (deleted_at IS NULL OR cleanup_claim IS NULL),
  CONSTRAINT duty_files_path_key UNIQUE (path),
  CONSTRAINT duty_files_preparation_request_key
    UNIQUE (society_id, preparation_request_id)
);

CREATE INDEX duty_files_occurrence_attempt_idx
  ON public.duty_files (society_id, occurrence_id, attempt, created_at);
CREATE INDEX duty_files_submission_request_idx
  ON public.duty_files (society_id, submission_request_id, verified);
CREATE INDEX duty_files_unattached_retention_idx
  ON public.duty_files (created_at)
  WHERE attached_at IS NULL AND deleted_at IS NULL;
CREATE INDEX duty_files_attached_retention_idx
  ON public.duty_files (expires_at)
  WHERE attached_at IS NOT NULL AND deleted_at IS NULL;

CREATE TABLE public.duty_file_read_grants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  society_id uuid NOT NULL,
  file_id uuid NOT NULL,
  actor_membership_id uuid,
  actor_roster_id uuid,
  requested_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  consumed_at timestamptz,
  CONSTRAINT duty_file_read_grants_file_same_society_fkey
    FOREIGN KEY (society_id, file_id)
    REFERENCES public.duty_files (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT duty_file_read_grants_actor_check
    CHECK ((actor_membership_id IS NULL) <> (actor_roster_id IS NULL)),
  CONSTRAINT duty_file_read_grants_actor_membership_same_society_fkey
    FOREIGN KEY (society_id, actor_membership_id)
    REFERENCES public.memberships (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT duty_file_read_grants_actor_roster_same_society_fkey
    FOREIGN KEY (society_id, actor_roster_id)
    REFERENCES public.guard_roster (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT duty_file_read_grants_expiry_check
    CHECK (expires_at > requested_at)
);

CREATE INDEX duty_file_read_grants_file_active_idx
  ON public.duty_file_read_grants (society_id, file_id, expires_at)
  WHERE consumed_at IS NULL;

ALTER TABLE public.duty_files ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.duty_file_read_grants ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.duty_files
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON TABLE public.duty_file_read_grants
  FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION private.duty_file_upload_allowed(p_path text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.duty_files AS file
    JOIN public.duty_occurrences AS occurrence
      ON occurrence.society_id = file.society_id
      AND occurrence.id = file.occurrence_id
    JOIN public.duty_series AS series
      ON series.society_id = occurrence.society_id
      AND series.id = occurrence.series_id
    WHERE file.path = p_path
      AND file.deleted_at IS NULL
      AND file.attached_at IS NULL
      AND file.verified = false
      AND file.created_at > now() - interval '24 hours'
      AND EXISTS (
        SELECT 1
        FROM public.duty_settings AS settings
        WHERE settings.society_id = file.society_id
          AND settings.enabled
      )
      AND (
        series.source_kind IS NULL
        OR private.duty_source_enabled(file.society_id, series.source_kind)
      )
      AND (
        (
          file.uploader_membership_id IS NOT NULL
          AND EXISTS (
            SELECT 1
            FROM public.memberships AS membership
            WHERE membership.id = file.uploader_membership_id
              AND membership.society_id = file.society_id
              AND membership.user_id = auth.uid()
              AND membership.status = 'active'
          )
          AND occurrence.worker_membership_id =
            file.uploader_membership_id
        )
        OR (
          file.uploader_roster_id IS NOT NULL
          AND private.duty_guard_roster(file.society_id) =
            file.uploader_roster_id
          AND NOT private.duty_guard_locked(file.society_id)
          AND occurrence.worker_roster_id = file.uploader_roster_id
        )
      )
  )
$$;

INSERT INTO storage.buckets (
  id, name, public, file_size_limit, allowed_mime_types
)
VALUES (
  'duty-files',
  'duty-files',
  false,
  5242880,
  ARRAY['image/jpeg', 'image/png', 'application/pdf']
);

CREATE POLICY duty_files_uploader_insert
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'duty-files'
    AND owner = (SELECT auth.uid())
    AND private.duty_file_upload_allowed(name)
  );

CREATE POLICY duty_files_uploader_read_unclaimed
  ON storage.objects FOR SELECT TO authenticated
  USING (
    bucket_id = 'duty-files'
    AND private.duty_file_upload_allowed(name)
  );

CREATE POLICY duty_files_uploader_delete_unclaimed
  ON storage.objects FOR DELETE TO authenticated
  USING (
    bucket_id = 'duty-files'
    AND owner = (SELECT auth.uid())
    AND private.duty_file_upload_allowed(name)
  );

CREATE OR REPLACE FUNCTION public.duties_file_prepare(
  p_society_id uuid,
  p_occurrence_id uuid,
  p_content_type text,
  p_size_bytes integer,
  p_submission_request_id uuid,
  p_preparation_request_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  occurrence public.duty_occurrences%ROWTYPE;
  series public.duty_series%ROWTYPE;
  actor_membership_id uuid := private.duty_actor_membership(p_society_id);
  active_roster_id uuid := private.duty_guard_roster(p_society_id);
  saved public.duty_files%ROWTYPE;
  extension text;
  file_count integer;
BEGIN
  SELECT *
  INTO saved
  FROM public.duty_files
  WHERE society_id = p_society_id
    AND preparation_request_id = p_preparation_request_id;
  IF FOUND THEN
    IF (
      saved.uploader_membership_id IS DISTINCT FROM actor_membership_id
      AND saved.uploader_roster_id IS DISTINCT FROM active_roster_id
    ) THEN
      RAISE EXCEPTION 'Proof upload access is required.'
        USING ERRCODE = '42501';
    END IF;
    IF NOT EXISTS (
      SELECT 1
      FROM public.duty_settings
      WHERE society_id = p_society_id AND enabled
    ) THEN
      RAISE EXCEPTION 'Duties are paused.'
        USING ERRCODE = '42501';
    END IF;
    IF private.duty_is_paused(
      p_society_id, occurrence.series_id, occurrence.nominal_date
    ) THEN
      RAISE EXCEPTION 'This Duty is paused.'
        USING ERRCODE = '42501';
    END IF;
    IF saved.occurrence_id IS DISTINCT FROM p_occurrence_id
       OR saved.content_type IS DISTINCT FROM p_content_type
       OR saved.size_bytes IS DISTINCT FROM p_size_bytes
       OR saved.submission_request_id IS DISTINCT FROM p_submission_request_id THEN
      RAISE EXCEPTION 'The proof preparation ID was reused.'
        USING ERRCODE = '22023';
    END IF;
    RETURN pg_catalog.jsonb_build_object(
      'id', saved.id,
      'path', saved.path,
      'content_type', saved.content_type,
      'size_bytes', saved.size_bytes
    );
  END IF;

  SELECT *
  INTO occurrence
  FROM public.duty_occurrences
  WHERE society_id = p_society_id AND id = p_occurrence_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'The Duty was not found.'
      USING ERRCODE = 'P0002';
  END IF;
  IF NOT EXISTS (
    SELECT 1
    FROM public.duty_series AS duty_series
    WHERE duty_series.society_id = p_society_id
      AND duty_series.id = occurrence.series_id
      AND (
        duty_series.source_kind IS NULL
        OR private.duty_source_enabled(
          p_society_id, duty_series.source_kind
        )
      )
  ) THEN
    RAISE EXCEPTION 'The Duty source is paused.'
      USING ERRCODE = '42501';
  END IF;
  SELECT *
  INTO series
  FROM public.duty_series
  WHERE society_id = p_society_id AND id = occurrence.series_id;

  IF NOT EXISTS (
       SELECT 1 FROM public.duty_settings
       WHERE society_id = p_society_id AND enabled
     )
     OR occurrence.state IN ('closed', 'waived', 'cancelled')
     OR NOT (
       private.duty_actor_is_worker(occurrence, actor_membership_id)
       OR (
         active_roster_id IS NOT NULL
         AND occurrence.worker_roster_id = active_roster_id
         AND NOT private.duty_guard_locked(p_society_id)
       )
     )
     OR series.proof_rule = 'none' THEN
    RAISE EXCEPTION 'Proof is not available for this Duty.'
      USING ERRCODE = '42501';
  END IF;
  IF p_content_type NOT IN ('image/jpeg', 'image/png', 'application/pdf')
     OR p_size_bytes NOT BETWEEN 1 AND 5242880 THEN
    RAISE EXCEPTION 'The proof file is invalid.'
      USING ERRCODE = '22023';
  END IF;

  SELECT count(*)
  INTO file_count
  FROM public.duty_files
  WHERE society_id = p_society_id
    AND occurrence_id = p_occurrence_id
    AND attempt = occurrence.attempt
    AND submission_request_id = p_submission_request_id
    AND deleted_at IS NULL;
  IF file_count >= 3 THEN
    RAISE EXCEPTION 'A submission may contain at most three files.'
      USING ERRCODE = '22023';
  END IF;

  extension := CASE p_content_type
    WHEN 'image/jpeg' THEN 'jpg'
    WHEN 'image/png' THEN 'png'
    ELSE 'pdf'
  END;
  INSERT INTO public.duty_files (
    society_id, occurrence_id, attempt,
    uploader_membership_id, uploader_roster_id, submission_request_id,
    preparation_request_id,
    path, content_type, size_bytes
  )
  VALUES (
    p_society_id,
    p_occurrence_id,
    occurrence.attempt,
    CASE WHEN active_roster_id IS NULL THEN actor_membership_id END,
    active_roster_id,
    p_submission_request_id,
    p_preparation_request_id,
    p_society_id::text || '/duties/' || p_occurrence_id::text || '/'
      || gen_random_uuid()::text || '.' || extension,
    p_content_type,
    p_size_bytes
  )
  RETURNING * INTO saved;

  RETURN pg_catalog.jsonb_build_object(
    'id', saved.id,
    'path', saved.path,
    'content_type', saved.content_type,
    'size_bytes', saved.size_bytes
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.duties_file_verify(
  p_society_id uuid,
  p_file_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  file public.duty_files%ROWTYPE;
  stored_object storage.objects%ROWTYPE;
BEGIN
  SELECT *
  INTO file
  FROM public.duty_files
  WHERE society_id = p_society_id AND id = p_file_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'The proof file was not found.'
      USING ERRCODE = 'P0002';
  END IF;
  IF NOT private.duty_file_upload_allowed(file.path) THEN
    RAISE EXCEPTION 'Proof upload access is required.'
      USING ERRCODE = '42501';
  END IF;

  SELECT *
  INTO stored_object
  FROM storage.objects
  WHERE bucket_id = 'duty-files' AND name = file.path;
  IF NOT FOUND
     OR COALESCE((stored_object.metadata ->> 'mimetype')::text, '') <>
       file.content_type
     OR COALESCE((stored_object.metadata ->> 'size')::bigint, 0) <>
       file.size_bytes THEN
    RAISE EXCEPTION 'The uploaded proof does not match the prepared file.'
      USING ERRCODE = '22023';
  END IF;

  UPDATE public.duty_files
  SET verified = true, verified_at = now()
  WHERE id = file.id
  RETURNING * INTO file;

  RETURN pg_catalog.jsonb_build_object(
    'id', file.id,
    'path', file.path,
    'verified', true
  );
END;
$$;

CREATE OR REPLACE FUNCTION private.duty_proof_submission_check()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  proof_rule text;
  file_count integer;
  attached_count integer;
BEGIN
  IF NEW.state NOT IN ('submitted', 'closed')
     OR OLD.state = NEW.state
     OR NEW.client_request_id IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT series.proof_rule
  INTO proof_rule
  FROM public.duty_series AS series
  WHERE series.society_id = NEW.society_id AND series.id = NEW.series_id;
  SELECT count(*)
  INTO file_count
  FROM public.duty_files AS file
  WHERE file.society_id = NEW.society_id
    AND file.occurrence_id = NEW.id
    AND file.attempt = NEW.attempt
    AND file.submission_request_id = NEW.client_request_id
    AND file.verified
    AND file.deleted_at IS NULL
    AND file.cleanup_claim IS NULL;
  IF proof_rule = 'none' AND file_count > 0 THEN
    RAISE EXCEPTION 'This Duty does not accept proof files.'
      USING ERRCODE = '22023';
  END IF;
  IF proof_rule = 'required' AND file_count = 0 THEN
    RAISE EXCEPTION 'Attach at least one verified proof file.'
      USING ERRCODE = '22023';
  END IF;
  IF file_count > 3 THEN
    RAISE EXCEPTION 'A submission may contain at most three files.'
      USING ERRCODE = '22023';
  END IF;

  UPDATE public.duty_files
  SET attached_at = now()
  WHERE society_id = NEW.society_id
    AND occurrence_id = NEW.id
    AND attempt = NEW.attempt
    AND submission_request_id = NEW.client_request_id
    AND verified
    AND attached_at IS NULL
    AND deleted_at IS NULL
    AND cleanup_claim IS NULL;
  GET DIAGNOSTICS attached_count = ROW_COUNT;
  IF attached_count <> file_count THEN
    RAISE EXCEPTION 'Proof files changed while submitting. Refresh and try again.'
      USING ERRCODE = '40001';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER duty_occurrence_proof_check
  BEFORE UPDATE OF state ON public.duty_occurrences
  FOR EACH ROW EXECUTE FUNCTION private.duty_proof_submission_check();

CREATE OR REPLACE FUNCTION private.duty_proof_terminal_expiry()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NEW.state IN ('closed', 'waived', 'cancelled')
     AND OLD.state NOT IN ('closed', 'waived', 'cancelled') THEN
    UPDATE public.duty_files
    SET expires_at = now() + interval '1 year'
    WHERE society_id = NEW.society_id
      AND occurrence_id = NEW.id
      AND attached_at IS NOT NULL
      AND expires_at IS NULL
      AND deleted_at IS NULL;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER duty_occurrence_proof_expiry
  AFTER UPDATE OF state ON public.duty_occurrences
  FOR EACH ROW EXECUTE FUNCTION private.duty_proof_terminal_expiry();

CREATE OR REPLACE FUNCTION public.duties_file_authorize(
  p_society_id uuid,
  p_file_id uuid,
  p_pin text,
  p_request_id text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  file public.duty_files%ROWTYPE;
  occurrence public.duty_occurrences%ROWTYPE;
  actor_membership_id uuid := private.duty_actor_membership(p_society_id);
  actor_roster_id uuid := private.duty_guard_roster(p_society_id);
  is_allowed boolean := false;
  identified record;
BEGIN
  SELECT *
  INTO file
  FROM public.duty_files
  WHERE society_id = p_society_id
    AND id = p_file_id
    AND verified
    AND deleted_at IS NULL
    AND (expires_at IS NULL OR expires_at > now())
  FOR SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'The proof file is unavailable or expired.'
      USING ERRCODE = 'P0002';
  END IF;
  SELECT *
  INTO occurrence
  FROM public.duty_occurrences
  WHERE society_id = p_society_id AND id = file.occurrence_id;
  IF private.duty_is_paused(
    p_society_id, occurrence.series_id, occurrence.nominal_date
  ) THEN
    RAISE EXCEPTION 'This Duty is paused.'
      USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (
    SELECT 1
    FROM public.duty_settings
    WHERE society_id = p_society_id AND enabled
  ) THEN
    RAISE EXCEPTION 'Duties are paused.'
      USING ERRCODE = '42501';
  END IF;
  IF EXISTS (
    SELECT 1
    FROM public.duty_series AS source_series
    WHERE source_series.society_id = p_society_id
      AND source_series.id = occurrence.series_id
      AND source_series.source_kind IS NOT NULL
      AND NOT private.duty_source_enabled(
        p_society_id, source_series.source_kind
      )
  ) THEN
    RAISE EXCEPTION 'The Duty source is paused.'
      USING ERRCODE = '42501';
  END IF;

  is_allowed :=
    (
      file.attached_at IS NOT NULL
      AND (
        private.has_role(p_society_id, ARRAY['admin']::text[])
        OR occurrence.reviewer_membership_id = actor_membership_id
      )
    )
    OR (
      occurrence.worker_membership_id = actor_membership_id
      AND file.uploader_membership_id = actor_membership_id
      AND file.attempt = occurrence.attempt
    )
    OR (
      actor_roster_id IS NOT NULL
      AND occurrence.worker_roster_id = actor_roster_id
      AND file.uploader_roster_id = actor_roster_id
      AND file.attempt = occurrence.attempt
      AND NOT private.duty_guard_locked(p_society_id)
      AND EXISTS (
        SELECT 1
        FROM public.duty_settings AS settings
        WHERE settings.society_id = p_society_id
          AND settings.shared_proof_view
      )
    );
  IF NOT is_allowed THEN
    RAISE EXCEPTION 'Proof viewing access is required.'
      USING ERRCODE = '42501';
  END IF;

  IF actor_roster_id IS NOT NULL
     AND occurrence.worker_roster_id = actor_roster_id THEN
    SELECT guard_result.*
    INTO identified
    FROM public.guard_identify(
      p_society_id, actor_roster_id, p_pin
    ) AS guard_result;
    IF identified.locked OR identified.guard_id IS DISTINCT FROM actor_roster_id THEN
      RAISE EXCEPTION 'A fresh PIN is required to view proof.'
        USING ERRCODE = '42501';
    END IF;
  END IF;

  INSERT INTO public.duty_file_read_grants (
    society_id, file_id, actor_membership_id, actor_roster_id,
    expires_at, consumed_at
  )
  VALUES (
    p_society_id, file.id,
    CASE WHEN actor_roster_id IS NULL THEN actor_membership_id END,
    actor_roster_id, now() + interval '1 minute', now()
  );
  INSERT INTO public.audit_logs (
    society_id, actor_id, actor_role, action, entity_type, entity_id,
    "after", request_id
  )
  VALUES (
    p_society_id, auth.uid(),
    CASE WHEN actor_roster_id IS NULL THEN 'member' ELSE 'guard' END,
    'duties.proof.view', 'duty_file', file.id::text,
    pg_catalog.jsonb_build_object(
      'content_type', file.content_type,
      'size_bytes', file.size_bytes
    ),
    p_request_id
  );

  RETURN pg_catalog.jsonb_build_object(
    'path', file.path,
    'content_type', file.content_type,
    'size_bytes', file.size_bytes
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.duties_file_retention_list(p_today date)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'Service role is required.'
      USING ERRCODE = '42501';
  END IF;
  RETURN COALESCE(
    (
      SELECT pg_catalog.jsonb_agg(
        pg_catalog.jsonb_build_object('id', file.id, 'path', file.path)
        ORDER BY file.created_at, file.id
      )
      FROM public.duty_files AS file
      WHERE file.deleted_at IS NULL
        AND (
          (file.attached_at IS NULL AND file.created_at < p_today - 1)
          OR (file.expires_at IS NOT NULL AND file.expires_at::date <= p_today)
        )
        AND (file.cleanup_claimed_at IS NULL OR file.cleanup_claimed_at < now() - interval '10 minutes')
      LIMIT 500
    ),
    '[]'::jsonb
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.duties_file_retention_claim(p_file_ids uuid[])
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  claim uuid := gen_random_uuid();
  result jsonb;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'Service role is required.'
      USING ERRCODE = '42501';
  END IF;
  WITH claimed AS (
    UPDATE public.duty_files
    SET cleanup_claim = claim, cleanup_claimed_at = now()
    WHERE id = ANY(p_file_ids)
      AND deleted_at IS NULL
      AND (
        (attached_at IS NULL AND created_at < now() - interval '24 hours')
        OR (expires_at IS NOT NULL AND expires_at <= now())
      )
      AND (
        cleanup_claim IS NULL
        OR cleanup_claimed_at < now() - interval '10 minutes'
      )
    RETURNING id, path
  )
  SELECT pg_catalog.jsonb_build_object(
    'claim', claim,
    'files', COALESCE(
      pg_catalog.jsonb_agg(
        pg_catalog.jsonb_build_object('id', id, 'path', path)
      ),
      '[]'::jsonb
    )
  )
  INTO result
  FROM claimed;
  RETURN result;
END;
$$;

CREATE OR REPLACE FUNCTION public.duties_file_retention_complete(
  p_claim uuid,
  p_file_ids uuid[]
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  removed integer;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'Service role is required.'
      USING ERRCODE = '42501';
  END IF;
  UPDATE public.duty_files
  SET deleted_at = now(), cleanup_claim = NULL, cleanup_claimed_at = NULL
  WHERE id = ANY(p_file_ids)
    AND cleanup_claim = p_claim;
  GET DIAGNOSTICS removed = ROW_COUNT;
  RETURN removed;
END;
$$;

REVOKE ALL ON FUNCTION private.duty_file_upload_allowed(text)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.duty_proof_submission_check()
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.duty_proof_terminal_expiry()
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.duty_file_upload_allowed(text)
  TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.duties_file_prepare(
  uuid, uuid, text, integer, uuid, uuid
) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.duties_file_verify(uuid, uuid)
  FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.duties_file_authorize(
  uuid, uuid, text, text
) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.duties_file_retention_list(date)
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.duties_file_retention_claim(uuid[])
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.duties_file_retention_complete(uuid, uuid[])
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.duties_file_prepare(
  uuid, uuid, text, integer, uuid, uuid
) TO authenticated;
GRANT EXECUTE ON FUNCTION public.duties_file_verify(uuid, uuid)
  TO authenticated;
GRANT EXECUTE ON FUNCTION public.duties_file_authorize(
  uuid, uuid, text, text
) TO authenticated;
GRANT EXECUTE ON FUNCTION public.duties_file_retention_list(date)
  TO service_role;
GRANT EXECUTE ON FUNCTION public.duties_file_retention_claim(uuid[])
  TO service_role;
GRANT EXECUTE ON FUNCTION public.duties_file_retention_complete(uuid, uuid[])
  TO service_role;
