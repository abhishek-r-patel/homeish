-- Reassign open committee handover exceptions without resolving or reopening them.
ALTER TABLE public.committee_transfer_revisions
  DROP CONSTRAINT committee_transfer_revisions_action_check,
  ADD CONSTRAINT committee_transfer_revisions_action_check
    CHECK (
      action IN (
        'opened',
        'inventory_saved',
        'inventory_prepared',
        'circulated',
        'party_replied',
        'gap_opened',
        'gap_reassigned',
        'gap_resolved',
        'completed',
        'receipt_issued',
        'receipt_amended',
        'release_prepared',
        'release_revoked'
      )
    ) NOT VALID;

CREATE FUNCTION public.committee_gap_reassign(
  p_society_id uuid,
  p_gap_id uuid,
  p_owner_membership_id uuid,
  p_reason text,
  p_expected_version integer,
  p_client_request_id uuid,
  p_request_id text
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  gap public.committee_transfer_gaps%ROWTYPE;
  previous_owner uuid;
  previous_owner_membership_id uuid;
  next_owner uuid;
  clean_reason text;
  replay jsonb;
  replay_entity_id text;
BEGIN
  PERFORM private.core_toolkit_write_begin(p_society_id, ARRAY['admin']::text[]);
  PERFORM 1
  FROM public.memberships
  WHERE society_id = p_society_id
    AND user_id = auth.uid()
    AND status = 'active'
    AND roles && ARRAY['admin']::text[]
  FOR SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Only an active admin can reassign a handover gap.'
      USING ERRCODE = '42501';
  END IF;
  IF p_client_request_id IS NULL THEN
    RAISE EXCEPTION 'A client request identifier is required.'
      USING ERRCODE = '22023';
  END IF;
  PERFORM pg_advisory_xact_lock(
    hashtextextended(
      p_society_id::text || ':' || auth.uid()::text || ':' ||
      p_client_request_id::text,
      0
    )
  );
  clean_reason := private.core_toolkit_clean_text(
    p_reason,
    500,
    'the reassignment reason and evidence reference',
    true
  );
  IF char_length(clean_reason) < 5 THEN
    RAISE EXCEPTION 'Explain why the handover item is being reassigned.'
      USING ERRCODE = '22023';
  END IF;
  SELECT * INTO gap
  FROM public.committee_transfer_gaps
  WHERE society_id = p_society_id AND id = p_gap_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Handover gap not found.' USING ERRCODE = 'P0002';
  END IF;
  SELECT revision.after, revision.entity_id
    INTO replay, replay_entity_id
  FROM public.committee_transfer_revisions AS revision
  WHERE revision.society_id = p_society_id
    AND revision.changed_by = auth.uid()
    AND revision.action = 'gap_reassigned'
    AND revision.after ->> 'client_request_id' = p_client_request_id::text
  ORDER BY revision.changed_at DESC, revision.id DESC
  LIMIT 1;
  IF replay IS NOT NULL THEN
    IF replay_entity_id = gap.id::text
      AND replay ->> 'owner_membership_id' = p_owner_membership_id::text
      AND replay ->> 'reason' = clean_reason
      AND (replay ->> 'expected_version')::integer = p_expected_version
    THEN
      RETURN jsonb_build_object(
        'gap_id', gap.id,
        'owner_membership_id', replay ->> 'owner_membership_id',
        'version', (replay ->> 'version')::integer
      );
    END IF;
    RAISE EXCEPTION 'This request identifier was already used for another reassignment.'
      USING ERRCODE = '23505';
  END IF;
  IF gap.status <> 'open'
    OR p_expected_version IS NULL
    OR gap.version <> p_expected_version
  THEN
    RAISE EXCEPTION 'The gap changed. Refresh before reassigning.'
      USING ERRCODE = '40001';
  END IF;
  SELECT user_id INTO previous_owner
  FROM public.memberships
  WHERE society_id = p_society_id
    AND id = gap.owner_membership_id
    AND status = 'active';
  previous_owner_membership_id := gap.owner_membership_id;
  SELECT user_id INTO next_owner
  FROM public.memberships
  WHERE society_id = p_society_id
    AND id = p_owner_membership_id
    AND status = 'active'
    AND roles && ARRAY['admin', 'committee']::text[]
  FOR SHARE;
  IF next_owner IS NULL THEN
    RAISE EXCEPTION 'Choose an active admin or committee owner.'
      USING ERRCODE = '22023';
  END IF;
  IF gap.owner_membership_id = p_owner_membership_id THEN
    RAISE EXCEPTION 'Choose a different active owner.'
      USING ERRCODE = '22023';
  END IF;
  UPDATE public.committee_transfer_gaps
  SET
    owner_membership_id = p_owner_membership_id,
    version = version + 1,
    updated_by = auth.uid()
  WHERE society_id = p_society_id AND id = gap.id
  RETURNING * INTO gap;
  INSERT INTO public.committee_transfer_revisions (
    society_id,
    transfer_id,
    action,
    entity_type,
    entity_id,
    before,
    after,
    reason,
    changed_by,
    request_id
  ) VALUES (
    p_society_id,
    gap.transfer_id,
    'gap_reassigned',
    'section',
    gap.id::text,
    jsonb_build_object(
      'owner_membership_id', previous_owner_membership_id
    ),
    jsonb_build_object(
      'owner_membership_id', gap.owner_membership_id,
      'version', gap.version,
      'reason', clean_reason,
      'expected_version', p_expected_version,
      'client_request_id', p_client_request_id
    ),
    clean_reason,
    auth.uid(),
    p_request_id
  );
  IF previous_owner IS NOT NULL THEN
    PERFORM private.create_notification(
      p_society_id,
      previous_owner,
      'committee_handover',
      'Committee handover item reassigned',
      'An open handover item was assigned to another current officer.',
      'committee_handover_gap',
      gap.id,
      p_request_id
    );
  END IF;
  PERFORM private.create_notification(
    p_society_id,
    next_owner,
    'committee_handover',
    'Committee handover item assigned',
    left(clean_reason, 300),
    'committee_handover_gap',
    gap.id,
    p_request_id
  );
  RETURN jsonb_build_object(
    'gap_id', gap.id,
    'owner_membership_id', gap.owner_membership_id,
    'version', gap.version
  );
END;
$$;

CREATE INDEX committee_transfer_revisions_gap_reassignment_request_idx
  ON public.committee_transfer_revisions (
    society_id,
    changed_by,
    action,
    (after ->> 'client_request_id')
  )
  WHERE action = 'gap_reassigned';

REVOKE ALL ON FUNCTION public.committee_gap_reassign(
  uuid, uuid, uuid, text, integer, uuid, text
) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.committee_gap_reassign(
  uuid, uuid, uuid, text, integer, uuid, text
) TO authenticated;
