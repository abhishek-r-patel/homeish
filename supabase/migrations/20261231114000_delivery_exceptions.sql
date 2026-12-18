-- Record private damage, returns, disposal and investigation holds.
CREATE OR REPLACE FUNCTION public.delivery_damage_upload_issue(
  p_actor_id uuid,
  p_entry_id uuid,
  p_guard_id uuid,
  p_object_path text,
  p_content_type text,
  p_size_bytes integer
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE entry public.delivery_entries; preparation public.delivery_damage_files;
BEGIN
  SELECT * INTO entry FROM public.delivery_entries
  WHERE id = p_entry_id AND custody_format_version = 1;
  IF NOT FOUND OR NOT private.delivery_guard_allowed(
    p_actor_id, entry.society_id, p_guard_id
  ) OR entry.status NOT IN ('desk_requested', 'left_at_gate')
    OR p_object_path NOT LIKE entry.society_id::text || '/damage/'
      || entry.id::text || '/%'
    OR p_content_type NOT IN ('image/jpeg', 'image/png')
    OR p_size_bytes NOT BETWEEN 1 AND 5242880 THEN
    RAISE EXCEPTION 'The damage upload is invalid.' USING ERRCODE = '22023';
  END IF;
  INSERT INTO public.delivery_damage_files (
    society_id, entry_id, object_path, content_type, size_bytes, created_by
  ) VALUES (
    entry.society_id, entry.id, p_object_path, p_content_type,
    p_size_bytes, p_actor_id
  ) RETURNING * INTO preparation;
  RETURN jsonb_build_object('fileId', preparation.id, 'path', preparation.object_path);
END;
$$;

CREATE OR REPLACE FUNCTION public.delivery_damage_prepare(
  p_actor_id uuid,
  p_entry_id uuid,
  p_guard_id uuid,
  p_object_path text,
  p_content_type text,
  p_size_bytes integer,
  p_expected_version integer,
  p_request_id text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  entry public.delivery_entries;
  damage_case public.delivery_cases;
  file public.delivery_damage_files;
BEGIN
  SELECT * INTO entry FROM public.delivery_entries
  WHERE id = p_entry_id AND custody_format_version = 1 FOR UPDATE;
  IF NOT FOUND OR NOT private.delivery_guard_allowed(
    p_actor_id, entry.society_id, p_guard_id
  ) OR entry.custody_version <> p_expected_version
    OR entry.status NOT IN ('desk_requested', 'left_at_gate') THEN
    RAISE EXCEPTION 'The delivery changed; refresh before attaching proof.'
      USING ERRCODE = '23514';
  END IF;
  IF p_object_path NOT LIKE entry.society_id::text || '/damage/'
       || entry.id::text || '/%'
     OR p_content_type NOT IN ('image/jpeg', 'image/png')
     OR p_size_bytes NOT BETWEEN 1 AND 5242880 THEN
    RAISE EXCEPTION 'The damage photo is invalid.' USING ERRCODE = '22023';
  END IF;
  INSERT INTO public.delivery_cases (
    society_id, entry_id, kind, state, summary
  ) VALUES (
    entry.society_id, entry.id, 'damage', 'open', 'Damage decision required'
  ) RETURNING * INTO damage_case;
  UPDATE public.delivery_damage_files
  SET case_id = damage_case.id
  WHERE society_id = entry.society_id AND entry_id = entry.id
    AND object_path = p_object_path AND case_id IS NULL
    AND content_type = p_content_type AND size_bytes = p_size_bytes
    AND created_by = p_actor_id
  RETURNING * INTO file;
  IF file.id IS NULL THEN
    RAISE EXCEPTION 'Upload the damage photo before attaching it.'
      USING ERRCODE = 'P0002';
  END IF;
  UPDATE public.delivery_entries
  SET custody_version = custody_version + 1, updated_by = p_actor_id
  WHERE id = entry.id RETURNING * INTO entry;
  INSERT INTO public.delivery_events (
    society_id, entry_id, action, actor_id, guard_id, entry_version,
    result_reference
  ) VALUES (
    entry.society_id, entry.id, 'damage_reported', p_actor_id, p_guard_id,
    entry.custody_version, p_request_id
  );
  RETURN jsonb_build_object(
    'caseId', damage_case.id, 'fileId', file.id, 'entryId', entry.id,
    'version', entry.custody_version
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.delivery_damage_decide(
  p_case_id uuid,
  p_decision text,
  p_request_id text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  damage_case public.delivery_cases;
  entry public.delivery_entries;
BEGIN
  SELECT * INTO damage_case FROM public.delivery_cases
  WHERE id = p_case_id AND kind = 'damage' AND state = 'open' FOR UPDATE;
  IF NOT FOUND OR p_decision NOT IN ('keep', 'return')
     OR NOT EXISTS (
       SELECT 1 FROM public.delivery_household_members AS member
       JOIN public.memberships AS membership ON membership.id = member.membership_id
       WHERE member.entry_id = damage_case.entry_id
         AND member.user_id = auth.uid() AND member.eligible
         AND membership.status = 'active'
     ) THEN
    RAISE EXCEPTION 'A household damage decision is required.'
      USING ERRCODE = '42501';
  END IF;
  SELECT * INTO entry FROM public.delivery_entries
  WHERE id = damage_case.entry_id FOR UPDATE;
  UPDATE public.delivery_cases
  SET state = CASE WHEN p_decision = 'return' THEN 'investigating' ELSE 'resolved' END,
      outcome = p_decision,
      resolved_at = CASE WHEN p_decision = 'keep' THEN now() END,
      version = version + 1
  WHERE id = damage_case.id;
  UPDATE public.delivery_entries
  SET custody_version = custody_version + 1,
      updated_by = auth.uid()
  WHERE id = entry.id
  RETURNING * INTO entry;
  INSERT INTO public.delivery_events (
    society_id, entry_id, action, actor_id, entry_version, result_reference
  ) VALUES (
    entry.society_id, entry.id,
    CASE WHEN p_decision = 'keep' THEN 'damage_kept' ELSE 'return_requested' END,
    auth.uid(), entry.custody_version, p_request_id
  );
  RETURN jsonb_build_object(
    'caseId', damage_case.id, 'decision', p_decision,
    'entryId', entry.id, 'version', entry.custody_version
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.delivery_damage_file_authorize(
  p_file_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE result jsonb;
BEGIN
  SELECT jsonb_build_object(
    'path', file.object_path, 'contentType', file.content_type,
    'sizeBytes', file.size_bytes
  ) INTO result
  FROM public.delivery_damage_files AS file
  JOIN public.delivery_cases AS delivery_case ON delivery_case.id = file.case_id
  WHERE file.id = p_file_id
    AND file.removed_at IS NULL
    AND (
      EXISTS (
        SELECT 1 FROM public.delivery_household_members AS member
        JOIN public.memberships AS membership ON membership.id = member.membership_id
        WHERE member.entry_id = file.entry_id
          AND member.user_id = auth.uid() AND member.eligible
          AND membership.status = 'active'
      )
      OR private.has_role(file.society_id, ARRAY['admin']::text[])
        AND delivery_case.assigned_admin_id = auth.uid()
    );
  IF result IS NULL THEN
    RAISE EXCEPTION 'The damage photo was not found.' USING ERRCODE = 'P0002';
  END IF;
  RETURN result;
END;
$$;

CREATE OR REPLACE FUNCTION public.delivery_request_return(
  p_entry_id uuid,
  p_reason text,
  p_request_id text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE entry public.delivery_entries; return_case public.delivery_cases;
BEGIN
  SELECT * INTO entry FROM public.delivery_entries
  WHERE id = p_entry_id AND status = 'left_at_gate'
    AND custody_format_version = 1 FOR UPDATE;
  IF NOT FOUND OR NOT EXISTS (
    SELECT 1 FROM public.delivery_household_members AS member
    JOIN public.memberships AS membership ON membership.id = member.membership_id
    WHERE member.entry_id = entry.id AND member.user_id = auth.uid()
      AND member.eligible AND membership.status = 'active'
  ) OR char_length(btrim(COALESCE(p_reason, ''))) NOT BETWEEN 1 AND 500 THEN
    RAISE EXCEPTION 'An eligible household member is required.'
      USING ERRCODE = '42501';
  END IF;
  INSERT INTO public.delivery_cases (
    society_id, entry_id, kind, state, summary
  ) VALUES (
    entry.society_id, entry.id, 'return', 'open', btrim(p_reason)
  ) RETURNING * INTO return_case;
  UPDATE public.delivery_entries
  SET custody_version = custody_version + 1, updated_by = auth.uid()
  WHERE id = entry.id RETURNING * INTO entry;
  INSERT INTO public.delivery_events (
    society_id, entry_id, action, actor_id, entry_version, result_reference
  ) VALUES (
    entry.society_id, entry.id, 'return_requested', auth.uid(),
    entry.custody_version, p_request_id
  );
  RETURN jsonb_build_object('caseId', return_case.id, 'entryId', entry.id);
END;
$$;

CREATE OR REPLACE FUNCTION public.delivery_cancel_return(
  p_case_id uuid,
  p_keep_confirmed boolean,
  p_request_id text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE return_case public.delivery_cases; entry public.delivery_entries;
BEGIN
  SELECT * INTO return_case FROM public.delivery_cases
  WHERE id = p_case_id AND kind = 'return' AND state = 'open' FOR UPDATE;
  IF NOT FOUND OR NOT EXISTS (
    SELECT 1 FROM public.delivery_household_members AS member
    JOIN public.memberships AS membership ON membership.id = member.membership_id
    WHERE member.entry_id = return_case.entry_id
      AND member.user_id = auth.uid() AND member.eligible
      AND membership.status = 'active'
  ) OR (EXISTS (
    SELECT 1 FROM public.delivery_damage_files
    WHERE entry_id = return_case.entry_id
  ) AND p_keep_confirmed IS NOT TRUE) THEN
    RAISE EXCEPTION 'The return cannot be cancelled.' USING ERRCODE = '23514';
  END IF;
  UPDATE public.delivery_cases
  SET state = 'resolved', outcome = 'cancelled', resolved_at = now(),
      version = version + 1
  WHERE id = return_case.id;
  SELECT * INTO entry FROM public.delivery_entries
  WHERE id = return_case.entry_id FOR UPDATE;
  UPDATE public.delivery_entries
  SET custody_version = custody_version + 1, updated_by = auth.uid()
  WHERE id = entry.id;
  RETURN jsonb_build_object('caseId', return_case.id, 'cancelled', true);
END;
$$;

CREATE OR REPLACE FUNCTION public.delivery_hand_back(
  p_actor_id uuid,
  p_guard_id uuid,
  p_case_id uuid,
  p_company text,
  p_courier_reference text,
  p_absence_reason text,
  p_expected_version integer,
  p_request_id text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE return_case public.delivery_cases; entry public.delivery_entries;
BEGIN
  SELECT * INTO return_case FROM public.delivery_cases
  WHERE id = p_case_id AND kind IN ('return', 'damage')
    AND state IN ('open', 'investigating') FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'The return was not found.' USING ERRCODE = 'P0002';
  END IF;
  SELECT * INTO entry FROM public.delivery_entries
  WHERE id = return_case.entry_id FOR UPDATE;
  IF NOT private.delivery_guard_allowed(
    p_actor_id, entry.society_id, p_guard_id
  ) OR entry.custody_version <> p_expected_version
    OR char_length(btrim(COALESCE(p_company, ''))) NOT BETWEEN 1 AND 60
    OR (NULLIF(btrim(p_courier_reference), '') IS NULL
      AND char_length(btrim(COALESCE(p_absence_reason, ''))) NOT BETWEEN 1 AND 500) THEN
    RAISE EXCEPTION 'The handback details are incomplete.'
      USING ERRCODE = '22023';
  END IF;
  UPDATE public.delivery_entries
  SET status = 'returned', custody_version = custody_version + 1,
      updated_by = p_actor_id
  WHERE id = entry.id RETURNING * INTO entry;
  UPDATE public.delivery_cases
  SET state = 'resolved', outcome = 'returned', resolved_at = now(),
      findings = btrim(p_company), return_reference =
        NULLIF(btrim(p_courier_reference), ''),
      version = version + 1
  WHERE id = return_case.id;
  DELETE FROM public.delivery_pickups WHERE entry_id = entry.id;
  DELETE FROM public.delivery_pickup_number_history WHERE entry_id = entry.id;
  INSERT INTO public.delivery_events (
    society_id, entry_id, action, actor_id, guard_id, entry_version,
    result_reference
  ) VALUES (
    entry.society_id, entry.id, 'returned', p_actor_id, p_guard_id,
    entry.custody_version, p_request_id
  );
  RETURN jsonb_build_object(
    'entryId', entry.id, 'status', 'returned', 'receipt', p_request_id
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.delivery_request_disposal(
  p_entry_id uuid,
  p_reason text,
  p_request_id text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE entry public.delivery_entries; disposal_case public.delivery_cases;
BEGIN
  SELECT * INTO entry FROM public.delivery_entries
  WHERE id = p_entry_id AND status = 'left_at_gate'
    AND delivery_type IN ('food', 'grocery') FOR UPDATE;
  IF NOT FOUND OR char_length(btrim(COALESCE(p_reason, ''))) NOT BETWEEN 1 AND 500
     OR NOT EXISTS (
       SELECT 1 FROM public.delivery_household_members AS member
       JOIN public.memberships AS membership ON membership.id = member.membership_id
       WHERE member.entry_id = entry.id AND member.user_id = auth.uid()
         AND member.eligible AND membership.status = 'active'
     )
     OR EXISTS (
       SELECT 1 FROM public.delivery_cases
       WHERE entry_id = entry.id AND state <> 'resolved'
     ) THEN
    RAISE EXCEPTION 'Disposal is not available.' USING ERRCODE = '23514';
  END IF;
  INSERT INTO public.delivery_cases (
    society_id, entry_id, kind, state, summary
  ) VALUES (
    entry.society_id, entry.id, 'disposal', 'open', btrim(p_reason)
  ) RETURNING * INTO disposal_case;
  UPDATE public.delivery_entries
  SET custody_version = custody_version + 1, updated_by = auth.uid()
  WHERE id = entry.id;
  RETURN jsonb_build_object('caseId', disposal_case.id);
END;
$$;

CREATE OR REPLACE FUNCTION public.delivery_confirm_disposal(
  p_actor_id uuid,
  p_guard_id uuid,
  p_case_id uuid,
  p_expected_version integer,
  p_request_id text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE disposal_case public.delivery_cases; entry public.delivery_entries;
BEGIN
  SELECT * INTO disposal_case FROM public.delivery_cases
  WHERE id = p_case_id AND kind = 'disposal' AND state = 'open' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'The disposal request was not found.'
    USING ERRCODE = 'P0002'; END IF;
  SELECT * INTO entry FROM public.delivery_entries
  WHERE id = disposal_case.entry_id FOR UPDATE;
  IF entry.custody_version <> p_expected_version
     OR NOT private.delivery_guard_allowed(
       p_actor_id, entry.society_id, p_guard_id
     ) OR EXISTS (
       SELECT 1 FROM public.delivery_cases
       WHERE entry_id = entry.id AND id <> disposal_case.id
         AND state <> 'resolved'
     ) THEN
    RAISE EXCEPTION 'The package changed; reload.' USING ERRCODE = '23514';
  END IF;
  UPDATE public.delivery_entries
  SET status = 'disposed', custody_version = custody_version + 1,
      updated_by = p_actor_id
  WHERE id = entry.id RETURNING * INTO entry;
  UPDATE public.delivery_cases
  SET state = 'resolved', outcome = 'disposed', resolved_at = now(),
      version = version + 1
  WHERE id = disposal_case.id;
  DELETE FROM public.delivery_pickups WHERE entry_id = entry.id;
  DELETE FROM public.delivery_pickup_number_history WHERE entry_id = entry.id;
  INSERT INTO public.delivery_events (
    society_id, entry_id, action, actor_id, guard_id, entry_version,
    result_reference
  ) VALUES (
    entry.society_id, entry.id, 'disposed', p_actor_id, p_guard_id,
    entry.custody_version, p_request_id
  );
  RETURN jsonb_build_object('entryId', entry.id, 'status', 'disposed');
END;
$$;

REVOKE ALL ON FUNCTION public.delivery_damage_prepare(
  uuid, uuid, uuid, text, text, integer, integer, text
) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.delivery_damage_upload_issue(
  uuid, uuid, uuid, text, text, integer
) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.delivery_damage_decide(uuid, text, text)
  FROM PUBLIC, anon, service_role;
REVOKE ALL ON FUNCTION public.delivery_damage_file_authorize(uuid)
  FROM PUBLIC, anon, service_role;
REVOKE ALL ON FUNCTION public.delivery_request_return(uuid, text, text)
  FROM PUBLIC, anon, service_role;
REVOKE ALL ON FUNCTION public.delivery_cancel_return(uuid, boolean, text)
  FROM PUBLIC, anon, service_role;
REVOKE ALL ON FUNCTION public.delivery_hand_back(
  uuid, uuid, uuid, text, text, text, integer, text
) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.delivery_request_disposal(uuid, text, text)
  FROM PUBLIC, anon, service_role;
REVOKE ALL ON FUNCTION public.delivery_confirm_disposal(
  uuid, uuid, uuid, integer, text
) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.delivery_damage_prepare(
  uuid, uuid, uuid, text, text, integer, integer, text
) TO service_role;
GRANT EXECUTE ON FUNCTION public.delivery_damage_upload_issue(
  uuid, uuid, uuid, text, text, integer
) TO service_role;
GRANT EXECUTE ON FUNCTION public.delivery_damage_decide(uuid, text, text)
  TO authenticated;
GRANT EXECUTE ON FUNCTION public.delivery_damage_file_authorize(uuid)
  TO authenticated;
GRANT EXECUTE ON FUNCTION public.delivery_request_return(uuid, text, text)
  TO authenticated;
GRANT EXECUTE ON FUNCTION public.delivery_cancel_return(uuid, boolean, text)
  TO authenticated;
GRANT EXECUTE ON FUNCTION public.delivery_hand_back(
  uuid, uuid, uuid, text, text, text, integer, text
) TO service_role;
GRANT EXECUTE ON FUNCTION public.delivery_request_disposal(uuid, text, text)
  TO authenticated;
GRANT EXECUTE ON FUNCTION public.delivery_confirm_disposal(
  uuid, uuid, uuid, integer, text
) TO service_role;
