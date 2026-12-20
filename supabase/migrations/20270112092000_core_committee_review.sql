-- Add the P81 independent-review switch, party replies, disputes and dated gaps.

CREATE TABLE public.committee_settings (
  society_id uuid PRIMARY KEY REFERENCES public.societies (id) ON DELETE RESTRICT,
  require_independent_handover_review boolean NOT NULL DEFAULT false,
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  created_by uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_by uuid REFERENCES public.profiles (id) ON DELETE RESTRICT
);

CREATE TABLE public.committee_review_requests (
  id uuid PRIMARY KEY DEFAULT extensions.gen_random_uuid(),
  society_id uuid NOT NULL REFERENCES public.societies (id) ON DELETE RESTRICT,
  kind text NOT NULL
    CHECK (
      kind IN (
        'setting_change',
        'exception_close',
        'release',
        'custody',
        're_election'
      )
    ),
  target_id uuid NOT NULL,
  requested_value boolean,
  impact_snapshot jsonb NOT NULL DEFAULT '[]'::jsonb
    CHECK (jsonb_typeof(impact_snapshot) = 'array'),
  reason text NOT NULL
    CHECK (
      reason = btrim(reason)
      AND char_length(reason) BETWEEN 5 AND 500
    ),
  status text NOT NULL
    CHECK (status IN ('pending', 'approved', 'rejected', 'cancelled'))
    DEFAULT 'pending',
  initiated_by uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  updated_by uuid REFERENCES public.profiles (id) ON DELETE RESTRICT,
  reviewed_by uuid REFERENCES public.profiles (id) ON DELETE RESTRICT,
  reviewed_at timestamptz,
  decision_note text
    CHECK (
      decision_note IS NULL
      OR (
        decision_note = btrim(decision_note)
        AND char_length(decision_note) BETWEEN 1 AND 500
      )
    ),
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  client_request_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CONSTRAINT committee_review_requests_decision_check
    CHECK (
      (status = 'pending' AND reviewed_by IS NULL AND reviewed_at IS NULL)
      OR (status <> 'pending' AND reviewed_by IS NOT NULL AND reviewed_at IS NOT NULL)
    ),
  CONSTRAINT committee_review_requests_setting_check
    CHECK (
      (kind = 'setting_change' AND requested_value IS NOT NULL)
      OR (kind <> 'setting_change' AND requested_value IS NULL)
    ),
  UNIQUE (society_id, initiated_by, client_request_id),
  UNIQUE (society_id, id)
);

CREATE INDEX committee_review_requests_pending_idx
  ON public.committee_review_requests (
    society_id,
    kind,
    status,
    created_at
  );

CREATE TABLE public.committee_review_events (
  id uuid PRIMARY KEY DEFAULT extensions.gen_random_uuid(),
  society_id uuid NOT NULL,
  review_request_id uuid NOT NULL,
  action text NOT NULL
    CHECK (action IN ('requested', 'approved', 'rejected', 'cancelled')),
  before jsonb,
  after jsonb NOT NULL,
  changed_by uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  changed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  request_id text NOT NULL
    CHECK (request_id = btrim(request_id) AND char_length(request_id) BETWEEN 1 AND 100),
  CONSTRAINT committee_review_events_request_fkey
    FOREIGN KEY (society_id, review_request_id)
    REFERENCES public.committee_review_requests (society_id, id) ON DELETE RESTRICT,
  UNIQUE (society_id, id)
);

CREATE INDEX committee_review_events_request_idx
  ON public.committee_review_events (
    society_id,
    review_request_id,
    changed_at
  );

CREATE TABLE public.committee_transfer_replies (
  id uuid PRIMARY KEY DEFAULT extensions.gen_random_uuid(),
  society_id uuid NOT NULL,
  transfer_id uuid NOT NULL,
  section_id uuid NOT NULL,
  party_id uuid NOT NULL,
  section_version integer NOT NULL CHECK (section_version > 0),
  decision text NOT NULL CHECK (decision IN ('received', 'disputed')),
  note text
    CHECK (
      note IS NULL
      OR (note = btrim(note) AND char_length(note) BETWEEN 5 AND 1000)
    ),
  replied_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  replied_by uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  client_request_id uuid NOT NULL,
  CONSTRAINT committee_transfer_replies_transfer_fkey
    FOREIGN KEY (society_id, transfer_id)
    REFERENCES public.committee_transfers (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT committee_transfer_replies_section_fkey
    FOREIGN KEY (society_id, section_id)
    REFERENCES public.committee_transfer_sections (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT committee_transfer_replies_party_fkey
    FOREIGN KEY (society_id, party_id)
    REFERENCES public.committee_transfer_parties (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT committee_transfer_replies_dispute_check
    CHECK (
      (decision = 'disputed' AND note IS NOT NULL)
      OR (decision = 'received')
    ),
  UNIQUE (society_id, party_id, section_id, section_version),
  UNIQUE (society_id, replied_by, client_request_id),
  UNIQUE (society_id, id)
);

CREATE INDEX committee_transfer_replies_section_idx
  ON public.committee_transfer_replies (
    society_id,
    transfer_id,
    section_id,
    section_version,
    decision
  );

CREATE TABLE public.committee_transfer_gaps (
  id uuid PRIMARY KEY DEFAULT extensions.gen_random_uuid(),
  society_id uuid NOT NULL,
  transfer_id uuid NOT NULL,
  section_id uuid NOT NULL,
  reply_id uuid,
  owner_membership_id uuid NOT NULL,
  reason text NOT NULL
    CHECK (
      reason = btrim(reason)
      AND char_length(reason) BETWEEN 5 AND 500
    ),
  due_on date NOT NULL,
  status text NOT NULL
    CHECK (status IN ('open', 'resolved')) DEFAULT 'open',
  resolution_kind text
    CHECK (
      resolution_kind IS NULL
      OR resolution_kind IN ('recovered', 'replaced', 'lost')
    ),
  resolution_note text
    CHECK (
      resolution_note IS NULL
      OR (
        resolution_note = btrim(resolution_note)
        AND char_length(resolution_note) BETWEEN 5 AND 1000
      )
    ),
  resolved_at timestamptz,
  resolved_by uuid REFERENCES public.profiles (id) ON DELETE RESTRICT,
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  client_request_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  created_by uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_by uuid REFERENCES public.profiles (id) ON DELETE RESTRICT,
  CONSTRAINT committee_transfer_gaps_transfer_fkey
    FOREIGN KEY (society_id, transfer_id)
    REFERENCES public.committee_transfers (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT committee_transfer_gaps_section_fkey
    FOREIGN KEY (society_id, section_id)
    REFERENCES public.committee_transfer_sections (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT committee_transfer_gaps_reply_fkey
    FOREIGN KEY (society_id, reply_id)
    REFERENCES public.committee_transfer_replies (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT committee_transfer_gaps_owner_fkey
    FOREIGN KEY (society_id, owner_membership_id)
    REFERENCES public.memberships (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT committee_transfer_gaps_resolution_check
    CHECK (
      (status = 'open' AND resolution_kind IS NULL
        AND resolution_note IS NULL AND resolved_at IS NULL
        AND resolved_by IS NULL)
      OR (status = 'resolved' AND resolution_kind IS NOT NULL
        AND resolution_note IS NOT NULL AND resolved_at IS NOT NULL
        AND resolved_by IS NOT NULL)
    ),
  UNIQUE (society_id, created_by, client_request_id),
  UNIQUE (society_id, id)
);

CREATE INDEX committee_transfer_gaps_open_idx
  ON public.committee_transfer_gaps (
    society_id,
    owner_membership_id,
    due_on,
    status
  );

ALTER TABLE public.committee_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.committee_review_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.committee_review_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.committee_transfer_replies ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.committee_transfer_gaps ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE
  public.committee_settings,
  public.committee_review_requests,
  public.committee_review_events,
  public.committee_transfer_replies,
  public.committee_transfer_gaps
FROM PUBLIC, anon, authenticated, service_role;
CREATE POLICY committee_settings_no_direct_access
  ON public.committee_settings FOR ALL TO authenticated
  USING (false) WITH CHECK (false);
CREATE POLICY committee_review_requests_no_direct_access
  ON public.committee_review_requests FOR ALL TO authenticated
  USING (false) WITH CHECK (false);
CREATE POLICY committee_review_events_no_direct_access
  ON public.committee_review_events FOR ALL TO authenticated
  USING (false) WITH CHECK (false);
CREATE POLICY committee_transfer_replies_no_direct_access
  ON public.committee_transfer_replies FOR ALL TO authenticated
  USING (false) WITH CHECK (false);
CREATE POLICY committee_transfer_gaps_no_direct_access
  ON public.committee_transfer_gaps FOR ALL TO authenticated
  USING (false) WITH CHECK (false);

CREATE TRIGGER committee_settings_set_updated_at
  BEFORE UPDATE ON public.committee_settings
  FOR EACH ROW EXECUTE FUNCTION private.set_updated_at_and_actor();
CREATE TRIGGER committee_settings_no_delete
  BEFORE DELETE ON public.committee_settings
  FOR EACH ROW EXECUTE FUNCTION private.reject_append_only_mutation();
CREATE TRIGGER committee_review_requests_set_updated_at
  BEFORE UPDATE ON public.committee_review_requests
  FOR EACH ROW EXECUTE FUNCTION private.set_updated_at_and_actor();
CREATE TRIGGER committee_review_events_append_only
  BEFORE UPDATE OR DELETE ON public.committee_review_events
  FOR EACH ROW EXECUTE FUNCTION private.reject_append_only_mutation();
CREATE TRIGGER committee_transfer_gaps_set_updated_at
  BEFORE UPDATE ON public.committee_transfer_gaps
  FOR EACH ROW EXECUTE FUNCTION private.set_updated_at_and_actor();

CREATE FUNCTION private.committee_setting_required(p_society_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT COALESCE((
    SELECT require_independent_handover_review
    FROM public.committee_settings
    WHERE society_id = p_society_id
  ), false)
$$;

CREATE FUNCTION private.committee_open_transfer_impact(p_society_id uuid)
RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT COALESCE(jsonb_agg(
    jsonb_build_object(
      'transfer_id', transfer.id,
      'version', transfer.version,
      'status', transfer.status
    ) ORDER BY transfer.id
  ), '[]'::jsonb)
  FROM public.committee_transfers AS transfer
  WHERE transfer.society_id = p_society_id
    AND transfer.status IN (
      'draft',
      'circulated',
      'transferred_with_exceptions'
    )
$$;

CREATE FUNCTION private.committee_notify_admins(
  p_society_id uuid,
  p_title text,
  p_body text,
  p_entity_id uuid,
  p_request_id text,
  p_exclude_user_id uuid
) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM private.create_notification(
    p_society_id,
    membership.user_id,
    'committee_handover',
    p_title,
    p_body,
    'committee_handover',
    p_entity_id,
    p_request_id
  )
  FROM public.memberships AS membership
  WHERE membership.society_id = p_society_id
    AND membership.status = 'active'
    AND membership.roles @> ARRAY['admin']::text[]
    AND membership.user_id IS DISTINCT FROM p_exclude_user_id
  GROUP BY membership.user_id;
END;
$$;

CREATE FUNCTION public.committee_settings_get(p_society_id uuid)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM private.core_toolkit_authorize(
    p_society_id,
    ARRAY['admin', 'committee']::text[],
    false
  );
  RETURN jsonb_build_object(
    'require_independent_review',
    private.committee_setting_required(p_society_id),
    'version', COALESCE((
      SELECT version
      FROM public.committee_settings
      WHERE society_id = p_society_id
    ), 1),
    'pending_reviews', COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object(
          'id', review.id,
          'kind', review.kind,
          'target_id', review.target_id,
          'requested_value', review.requested_value,
          'reason', review.reason,
          'initiated_by', review.initiated_by,
          'created_at', review.created_at
        ) ORDER BY review.created_at, review.id
      )
      FROM public.committee_review_requests AS review
      WHERE review.society_id = p_society_id
        AND review.status = 'pending'
        AND private.has_role(p_society_id, ARRAY['admin']::text[])
    ), '[]'::jsonb),
    'can_manage', private.has_role(p_society_id, ARRAY['admin']::text[])
  );
END;
$$;

CREATE FUNCTION public.committee_setting_preview(
  p_society_id uuid,
  p_requested_value boolean
) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  settings_row public.committee_settings%ROWTYPE;
  impact jsonb;
BEGIN
  PERFORM private.core_toolkit_authorize(
    p_society_id,
    ARRAY['admin']::text[],
    false
  );
  SELECT * INTO settings_row
  FROM public.committee_settings
  WHERE society_id = p_society_id;
  impact := private.committee_open_transfer_impact(p_society_id);
  RETURN jsonb_build_object(
    'current_value', COALESCE(
      settings_row.require_independent_handover_review,
      false
    ),
    'requested_value', p_requested_value,
    'requires_confirmation', jsonb_array_length(impact) > 0,
    'affected_transfers', impact,
    'affected_count', jsonb_array_length(impact),
    'version', COALESCE(settings_row.version, 1)
  );
END;
$$;

CREATE FUNCTION public.committee_setting_save(
  p_society_id uuid,
  p_requested_value boolean,
  p_reason text,
  p_expected_version integer,
  p_confirmed_impact jsonb,
  p_client_request_id uuid,
  p_request_id text
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  settings_row public.committee_settings%ROWTYPE;
  impact jsonb;
  review_id uuid;
  clean_reason text;
  current_value boolean;
BEGIN
  PERFORM private.core_toolkit_write_begin(p_society_id, ARRAY['admin']::text[]);
  clean_reason := private.core_toolkit_clean_text(
    p_reason,
    500,
    'the reason',
    true
  );
  IF char_length(clean_reason) < 5 THEN
    RAISE EXCEPTION 'Explain the setting change.' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO settings_row
  FROM public.committee_settings
  WHERE society_id = p_society_id
  FOR UPDATE;
  current_value := COALESCE(
    settings_row.require_independent_handover_review,
    false
  );
  IF p_expected_version IS NOT NULL
    AND p_expected_version IS DISTINCT FROM COALESCE(settings_row.version, 1)
  THEN
    RAISE EXCEPTION 'Committee setting changed.' USING ERRCODE = '40001';
  END IF;
  impact := private.committee_open_transfer_impact(p_society_id);
  IF p_confirmed_impact IS NOT NULL AND p_confirmed_impact IS DISTINCT FROM impact THEN
    RAISE EXCEPTION 'The affected handovers changed. Preview again.' USING ERRCODE = '40001';
  END IF;

  IF jsonb_array_length(impact) = 0 THEN
    INSERT INTO public.committee_settings (
      society_id,
      require_independent_handover_review,
      version,
      created_by,
      updated_by
    ) VALUES (
      p_society_id,
      p_requested_value,
      1,
      auth.uid(),
      auth.uid()
    )
    ON CONFLICT (society_id) DO UPDATE
    SET
      require_independent_handover_review = excluded.require_independent_handover_review,
      version = committee_settings.version + 1,
      updated_by = auth.uid()
    RETURNING * INTO settings_row;
    PERFORM private.core_toolkit_audit(
      p_society_id,
      'committee_setting_change',
      'committee_setting',
      p_society_id::text,
      jsonb_build_object('require_independent_review', current_value),
      jsonb_build_object(
        'require_independent_review',
        p_requested_value,
        'version',
        settings_row.version,
        'reason',
        clean_reason
      ),
      p_request_id
    );
    PERFORM private.committee_notify_admins(
      p_society_id,
      'Committee review rule changed',
      CASE
        WHEN p_requested_value
          THEN 'Independent handover review is now required.'
        ELSE 'Independent handover review is no longer required.'
      END,
      p_society_id,
      p_request_id,
      auth.uid()
    );
    RETURN jsonb_build_object(
      'status', 'applied',
      'value', p_requested_value,
      'version', settings_row.version
    );
  END IF;

  INSERT INTO public.committee_review_requests (
    society_id,
    kind,
    target_id,
    requested_value,
    impact_snapshot,
    reason,
    initiated_by,
    client_request_id
  ) VALUES (
    p_society_id,
    'setting_change',
    p_society_id,
    p_requested_value,
    impact,
    clean_reason,
    auth.uid(),
    p_client_request_id
  )
  RETURNING id INTO review_id;
  INSERT INTO public.committee_review_events (
    society_id,
    review_request_id,
    action,
    before,
    after,
    changed_by,
    request_id
  ) VALUES (
    p_society_id,
    review_id,
    'requested',
    NULL,
    jsonb_build_object(
      'requested_value', p_requested_value,
      'impact_snapshot', impact,
      'reason', clean_reason
    ),
    auth.uid(),
    p_request_id
  );
  PERFORM private.committee_notify_admins(
    p_society_id,
    'Review required for committee rule',
    'Another administrator must confirm the affected handovers before this setting changes.',
    review_id,
    p_request_id,
    auth.uid()
  );
  RETURN jsonb_build_object(
    'status', 'review_required',
    'review_id', review_id,
    'affected_count', jsonb_array_length(impact)
  );
END;
$$;

CREATE FUNCTION public.committee_transfer_circulate(
  p_society_id uuid,
  p_transfer_id uuid,
  p_expected_version integer,
  p_request_id text
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  transfer_row public.committee_transfers%ROWTYPE;
  missing_section_count integer;
BEGIN
  PERFORM private.core_toolkit_write_begin(p_society_id, ARRAY['admin']::text[]);
  SELECT * INTO transfer_row
  FROM public.committee_transfers
  WHERE society_id = p_society_id AND id = p_transfer_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Handover not found.' USING ERRCODE = 'P0002';
  END IF;
  IF transfer_row.status <> 'draft'
    OR transfer_row.inventory_prepared_at IS NULL
    OR p_expected_version IS NULL
    OR transfer_row.version <> p_expected_version
  THEN
    RAISE EXCEPTION 'Prepare the current draft before circulation.' USING ERRCODE = '40001';
  END IF;
  IF EXISTS (
    SELECT 1
    FROM public.committee_transfer_parties AS party
    JOIN public.memberships AS membership
      ON membership.society_id = party.society_id
      AND membership.id = party.membership_id
    WHERE party.society_id = p_society_id
      AND party.transfer_id = transfer_row.id
      AND (
        membership.status <> 'active'
        OR NOT membership.roles @> ARRAY[party.management_role]::text[]
      )
  ) THEN
    RAISE EXCEPTION 'A named party lost the required management role. Recheck Members.'
      USING ERRCODE = '42501';
  END IF;
  SELECT count(*) INTO missing_section_count
  FROM public.committee_transfer_sections AS section
  WHERE section.society_id = p_society_id
    AND section.transfer_id = transfer_row.id
    AND section.responsible_membership_id IS NULL;
  IF missing_section_count > 0 THEN
    RAISE EXCEPTION 'Assign every handover section.' USING ERRCODE = '22023';
  END IF;

  UPDATE public.committee_transfer_sections
  SET state = 'offered', version = version + 1, updated_by = auth.uid()
  WHERE society_id = p_society_id AND transfer_id = transfer_row.id;
  UPDATE public.committee_transfers
  SET status = 'circulated', version = version + 1, updated_by = auth.uid()
  WHERE society_id = p_society_id AND id = transfer_row.id
  RETURNING * INTO transfer_row;
  INSERT INTO public.committee_transfer_revisions (
    society_id,
    transfer_id,
    action,
    entity_type,
    entity_id,
    before,
    after,
    changed_by,
    request_id
  ) VALUES (
    p_society_id,
    transfer_row.id,
    'circulated',
    'transfer',
    transfer_row.id::text,
    NULL,
    to_jsonb(transfer_row),
    auth.uid(),
    p_request_id
  );
  PERFORM private.create_notification(
    p_society_id,
    membership.user_id,
    'committee_handover',
    'Committee handover ready',
    'Review the sections assigned to you. A missing reply is not acceptance.',
    'committee_handover',
    transfer_row.id,
    p_request_id
  )
  FROM public.committee_transfer_parties AS party
  JOIN public.memberships AS membership
    ON membership.society_id = party.society_id
    AND membership.id = party.membership_id
  WHERE party.society_id = p_society_id
    AND party.transfer_id = transfer_row.id
  GROUP BY membership.user_id;
  RETURN transfer_row.id;
END;
$$;

CREATE FUNCTION public.committee_transfer_reply(
  p_society_id uuid,
  p_transfer_id uuid,
  p_section_id uuid,
  p_party_id uuid,
  p_decision text,
  p_note text,
  p_expected_section_version integer,
  p_client_request_id uuid,
  p_request_id text
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  party public.committee_transfer_parties%ROWTYPE;
  section_row public.committee_transfer_sections%ROWTYPE;
  transfer_row public.committee_transfers%ROWTYPE;
  clean_note text;
  reply_id uuid;
  expected_replies integer;
  reply_count integer;
  dispute_count integer;
BEGIN
  PERFORM private.core_toolkit_write_begin(
    p_society_id,
    ARRAY['admin', 'committee']::text[]
  );
  SELECT * INTO transfer_row
  FROM public.committee_transfers
  WHERE society_id = p_society_id AND id = p_transfer_id
  FOR UPDATE;
  IF NOT FOUND OR transfer_row.status <> 'circulated' THEN
    RAISE EXCEPTION 'This handover is not open for replies.' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO party
  FROM public.committee_transfer_parties
  WHERE society_id = p_society_id
    AND transfer_id = p_transfer_id
    AND id = p_party_id;
  IF NOT FOUND OR NOT EXISTS (
    SELECT 1
    FROM public.memberships
    WHERE society_id = p_society_id
      AND id = party.membership_id
      AND user_id = auth.uid()
      AND status = 'active'
      AND roles @> ARRAY[party.management_role]::text[]
  ) THEN
    RAISE EXCEPTION 'You are not a current handover party.' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO section_row
  FROM public.committee_transfer_sections
  WHERE society_id = p_society_id
    AND transfer_id = p_transfer_id
    AND id = p_section_id
  FOR UPDATE;
  IF NOT FOUND OR section_row.version <> p_expected_section_version THEN
    RAISE EXCEPTION 'This section changed. Refresh before replying.' USING ERRCODE = '40001';
  END IF;
  IF p_decision NOT IN ('received', 'disputed') THEN
    RAISE EXCEPTION 'Choose Received or Disputed.' USING ERRCODE = '22023';
  END IF;
  clean_note := private.core_toolkit_clean_text(
    p_note,
    1000,
    'the reply note',
    p_decision = 'disputed'
  );

  PERFORM 1
  FROM public.committee_transfer_replies
  WHERE society_id = p_society_id
    AND replied_by = auth.uid()
    AND client_request_id = p_client_request_id;
  IF FOUND THEN
    SELECT id INTO reply_id
    FROM public.committee_transfer_replies
    WHERE society_id = p_society_id
      AND replied_by = auth.uid()
      AND client_request_id = p_client_request_id
      AND section_id = p_section_id
      AND party_id = p_party_id
      AND decision = p_decision
      AND section_version = p_expected_section_version;
    IF reply_id IS NULL THEN
      RAISE EXCEPTION 'This request was already used for a different reply.'
        USING ERRCODE = '23P01';
    END IF;
    RETURN reply_id;
  END IF;
  INSERT INTO public.committee_transfer_replies (
    society_id,
    transfer_id,
    section_id,
    party_id,
    section_version,
    decision,
    note,
    replied_by,
    client_request_id
  ) VALUES (
    p_society_id,
    p_transfer_id,
    p_section_id,
    p_party_id,
    p_expected_section_version,
    p_decision,
    clean_note,
    auth.uid(),
    p_client_request_id
  )
  RETURNING id INTO reply_id;
  UPDATE public.committee_transfer_parties
  SET acknowledged_at = clock_timestamp()
  WHERE society_id = p_society_id AND id = party.id;
  SELECT count(*) INTO expected_replies
  FROM public.committee_transfer_parties
  WHERE society_id = p_society_id AND transfer_id = p_transfer_id;
  SELECT
    count(*),
    count(*) FILTER (WHERE decision = 'disputed')
  INTO reply_count, dispute_count
  FROM public.committee_transfer_replies
  WHERE society_id = p_society_id
    AND transfer_id = p_transfer_id
    AND section_id = p_section_id
    AND section_version = p_expected_section_version;
  UPDATE public.committee_transfer_sections
  SET
    state = CASE
      WHEN dispute_count > 0 THEN 'disputed'
      WHEN reply_count = expected_replies THEN 'received'
      ELSE 'offered'
    END,
    updated_by = auth.uid()
  WHERE society_id = p_society_id AND id = section_row.id;
  INSERT INTO public.committee_transfer_revisions (
    society_id,
    transfer_id,
    action,
    entity_type,
    entity_id,
    before,
    after,
    changed_by,
    request_id
  ) VALUES (
    p_society_id,
    transfer_row.id,
    'party_replied',
    'party',
    party.id::text,
    NULL,
    jsonb_build_object(
      'reply_id', reply_id,
      'section_id', section_row.id,
      'decision', p_decision,
      'section_version', p_expected_section_version
    ),
    auth.uid(),
    p_request_id
  );
  RETURN reply_id;
END;
$$;

CREATE FUNCTION public.committee_transfer_gap_open(
  p_society_id uuid,
  p_transfer_id uuid,
  p_section_id uuid,
  p_reply_id uuid,
  p_owner_membership_id uuid,
  p_reason text,
  p_due_on date,
  p_client_request_id uuid,
  p_request_id text
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  transfer_row public.committee_transfers%ROWTYPE;
  gap_id uuid;
  clean_reason text;
  owner_user_id uuid;
BEGIN
  PERFORM private.core_toolkit_write_begin(p_society_id, ARRAY['admin']::text[]);
  clean_reason := private.core_toolkit_clean_text(
    p_reason,
    500,
    'the gap reason',
    true
  );
  IF char_length(clean_reason) < 5 THEN
    RAISE EXCEPTION 'Explain the missing handover item.' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO transfer_row
  FROM public.committee_transfers
  WHERE society_id = p_society_id AND id = p_transfer_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Handover not found.' USING ERRCODE = 'P0002';
  END IF;
  IF NOT EXISTS (
    SELECT 1
    FROM public.committee_transfer_sections
    WHERE society_id = p_society_id
      AND transfer_id = p_transfer_id
      AND id = p_section_id
  ) THEN
    RAISE EXCEPTION 'Choose a section from this handover.' USING ERRCODE = '22023';
  END IF;
  IF p_reply_id IS NOT NULL AND NOT EXISTS (
    SELECT 1
    FROM public.committee_transfer_replies
    WHERE society_id = p_society_id
      AND transfer_id = p_transfer_id
      AND section_id = p_section_id
      AND id = p_reply_id
  ) THEN
    RAISE EXCEPTION 'Choose a reply from this section.' USING ERRCODE = '22023';
  END IF;
  SELECT user_id INTO owner_user_id
  FROM public.memberships
  WHERE society_id = p_society_id
    AND id = p_owner_membership_id
    AND status = 'active'
    AND roles && ARRAY['admin', 'committee']::text[];
  IF owner_user_id IS NULL THEN
    RAISE EXCEPTION 'Choose an active admin or committee owner.' USING ERRCODE = '22023';
  END IF;
  IF p_due_on IS NULL THEN
    RAISE EXCEPTION 'Enter a due date.' USING ERRCODE = '22023';
  END IF;
  SELECT id INTO gap_id
  FROM public.committee_transfer_gaps
  WHERE society_id = p_society_id
    AND created_by = auth.uid()
    AND client_request_id = p_client_request_id;
  IF gap_id IS NOT NULL THEN
    RETURN gap_id;
  END IF;
  INSERT INTO public.committee_transfer_gaps (
    society_id,
    transfer_id,
    section_id,
    reply_id,
    owner_membership_id,
    reason,
    due_on,
    client_request_id,
    created_by
  ) VALUES (
    p_society_id,
    p_transfer_id,
    p_section_id,
    p_reply_id,
    p_owner_membership_id,
    clean_reason,
    p_due_on,
    p_client_request_id,
    auth.uid()
  )
  RETURNING id INTO gap_id;
  INSERT INTO public.committee_transfer_revisions (
    society_id,
    transfer_id,
    action,
    entity_type,
    entity_id,
    before,
    after,
    changed_by,
    request_id
  ) VALUES (
    p_society_id,
    transfer_row.id,
    'gap_opened',
    'section',
    gap_id::text,
    NULL,
    jsonb_build_object('gap_id', gap_id, 'due_on', p_due_on),
    auth.uid(),
    p_request_id
  );
  PERFORM private.create_notification(
    p_society_id,
    owner_user_id,
    'committee_handover',
    'Committee handover item assigned',
    'A disputed or missing handover item needs follow-up.',
    'committee_handover_gap',
    gap_id,
    p_request_id
  );
  RETURN gap_id;
END;
$$;

CREATE FUNCTION public.committee_review_decide(
  p_society_id uuid,
  p_review_id uuid,
  p_approve boolean,
  p_note text,
  p_request_id text
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  review_row public.committee_review_requests%ROWTYPE;
  settings_row public.committee_settings%ROWTYPE;
  before_row jsonb;
  current_impact jsonb;
  clean_note text;
BEGIN
  PERFORM private.core_toolkit_write_begin(p_society_id, ARRAY['admin']::text[]);
  clean_note := private.core_toolkit_clean_text(
    p_note,
    500,
    'the review note',
    false
  );
  SELECT * INTO review_row
  FROM public.committee_review_requests
  WHERE society_id = p_society_id AND id = p_review_id
  FOR UPDATE;
  IF NOT FOUND OR review_row.status <> 'pending' THEN
    RAISE EXCEPTION 'Review request not found.' USING ERRCODE = 'P0002';
  END IF;
  IF review_row.initiated_by = auth.uid() THEN
    RAISE EXCEPTION 'A different administrator must review this request.'
      USING ERRCODE = '42501';
  END IF;
  IF review_row.kind = 'setting_change' THEN
    current_impact := private.committee_open_transfer_impact(p_society_id);
    IF current_impact IS DISTINCT FROM review_row.impact_snapshot THEN
      RAISE EXCEPTION 'Affected handovers changed. Request a new review.'
        USING ERRCODE = '40001';
    END IF;
    SELECT * INTO settings_row
    FROM public.committee_settings
    WHERE society_id = p_society_id
    FOR UPDATE;
    IF p_approve THEN
      INSERT INTO public.committee_settings (
        society_id,
        require_independent_handover_review,
        version,
        created_by,
        updated_by
      ) VALUES (
        p_society_id,
        review_row.requested_value,
        1,
        auth.uid(),
        auth.uid()
      )
      ON CONFLICT (society_id) DO UPDATE
      SET
        require_independent_handover_review = excluded.require_independent_handover_review,
        version = committee_settings.version + 1,
        updated_by = auth.uid();
    END IF;
  END IF;
  before_row := to_jsonb(review_row);
  UPDATE public.committee_review_requests
  SET
    status = CASE WHEN p_approve THEN 'approved' ELSE 'rejected' END,
    reviewed_by = auth.uid(),
    reviewed_at = clock_timestamp(),
    decision_note = clean_note,
    version = version + 1
  WHERE society_id = p_society_id AND id = p_review_id
  RETURNING * INTO review_row;
  INSERT INTO public.committee_review_events (
    society_id,
    review_request_id,
    action,
    before,
    after,
    changed_by,
    request_id
  ) VALUES (
    p_society_id,
    review_row.id,
    CASE WHEN p_approve THEN 'approved' ELSE 'rejected' END,
    before_row,
    to_jsonb(review_row),
    auth.uid(),
    p_request_id
  );
  RETURN jsonb_build_object(
    'id', review_row.id,
    'status', review_row.status,
    'kind', review_row.kind,
    'reviewed_at', review_row.reviewed_at
  );
END;
$$;

REVOKE ALL ON FUNCTION public.committee_settings_get(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.committee_settings_get(uuid) TO authenticated;
REVOKE ALL ON FUNCTION public.committee_setting_preview(uuid, boolean)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.committee_setting_preview(uuid, boolean)
  TO authenticated;
REVOKE ALL ON FUNCTION public.committee_setting_save(
  uuid, boolean, text, integer, jsonb, uuid, text
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.committee_setting_save(
  uuid, boolean, text, integer, jsonb, uuid, text
) TO authenticated;
REVOKE ALL ON FUNCTION public.committee_transfer_circulate(
  uuid, uuid, integer, text
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.committee_transfer_circulate(
  uuid, uuid, integer, text
) TO authenticated;
REVOKE ALL ON FUNCTION public.committee_transfer_reply(
  uuid, uuid, uuid, uuid, text, text, integer, uuid, text
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.committee_transfer_reply(
  uuid, uuid, uuid, uuid, text, text, integer, uuid, text
) TO authenticated;
REVOKE ALL ON FUNCTION public.committee_transfer_gap_open(
  uuid, uuid, uuid, uuid, uuid, text, date, uuid, text
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.committee_transfer_gap_open(
  uuid, uuid, uuid, uuid, uuid, text, date, uuid, text
) TO authenticated;
REVOKE ALL ON FUNCTION public.committee_review_decide(
  uuid, uuid, boolean, text, text
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.committee_review_decide(
  uuid, uuid, boolean, text, text
) TO authenticated;
