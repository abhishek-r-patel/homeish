-- Add reasoned move and transfer follow-ups, exact acknowledgements and due reminders.
CREATE TABLE public.tenancy_transition_actions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  society_id uuid NOT NULL REFERENCES public.societies (id) ON DELETE RESTRICT,
  move_id uuid,
  transfer_case_id uuid,
  source_type text NOT NULL CHECK (source_type IN (
    'future_invitations', 'parcels', 'helper_links', 'vehicles', 'parking',
    'bookings', 'requests', 'unit_handover_item'
  )),
  source_id uuid,
  safe_label text NOT NULL CHECK (
    safe_label = btrim(safe_label) AND char_length(safe_label) BETWEEN 1 AND 160
  ),
  assigned_membership_id uuid NOT NULL,
  reason text NOT NULL CHECK (
    reason = btrim(reason) AND char_length(reason) BETWEEN 1 AND 500
  ),
  due_on date NOT NULL,
  status text NOT NULL DEFAULT 'open' CHECK (
    status IN ('open', 'done', 'needs_reassignment')
  ),
  outcome text CHECK (
    outcome IS NULL OR (outcome = btrim(outcome) AND char_length(outcome) BETWEEN 1 AND 500)
  ),
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  due_revision integer NOT NULL DEFAULT 1 CHECK (due_revision > 0),
  due_reminded_at timestamptz,
  overdue_reminded_at timestamptz,
  reassigned_at timestamptz,
  resolved_at timestamptz,
  client_request_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  created_by uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_by uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  CONSTRAINT tenancy_transition_actions_target_check
    CHECK ((move_id IS NULL) <> (transfer_case_id IS NULL)),
  CONSTRAINT tenancy_transition_actions_move_fkey
    FOREIGN KEY (society_id, move_id)
    REFERENCES public.tenancy_moves (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT tenancy_transition_actions_case_fkey
    FOREIGN KEY (society_id, transfer_case_id)
    REFERENCES public.tenancy_transfer_cases (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT tenancy_transition_actions_assignee_fkey
    FOREIGN KEY (society_id, assigned_membership_id)
    REFERENCES public.memberships (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT tenancy_transition_actions_state_check CHECK (
    (status = 'done') = (resolved_at IS NOT NULL)
    AND (status = 'done') = (outcome IS NOT NULL)
  ),
  UNIQUE (society_id, id),
  UNIQUE (society_id, created_by, client_request_id)
);
CREATE INDEX tenancy_transition_actions_scope_due_idx
  ON public.tenancy_transition_actions (
    society_id, status, due_on, assigned_membership_id, id
  );
CREATE INDEX tenancy_transition_actions_move_idx
  ON public.tenancy_transition_actions (society_id, move_id, status, due_on);
CREATE INDEX tenancy_transition_actions_case_idx
  ON public.tenancy_transition_actions (society_id, transfer_case_id, status, due_on);
CREATE INDEX tenancy_transition_actions_source_idx
  ON public.tenancy_transition_actions (society_id, source_type, source_id)
  WHERE source_id IS NOT NULL;

CREATE TABLE public.tenancy_transition_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  society_id uuid NOT NULL REFERENCES public.societies (id) ON DELETE RESTRICT,
  action_id uuid NOT NULL,
  action text NOT NULL CHECK (action IN (
    'assigned', 'reassigned', 'resolved', 'acknowledged',
    'needs_reassignment', 'reminder_due', 'reminder_overdue'
  )),
  version integer NOT NULL CHECK (version > 0),
  reason text CHECK (
    reason IS NULL OR (reason = btrim(reason) AND char_length(reason) BETWEEN 1 AND 500)
  ),
  outside_reference text CHECK (
    outside_reference IS NULL OR (
      outside_reference = btrim(outside_reference)
      AND char_length(outside_reference) BETWEEN 1 AND 160
    )
  ),
  membership_id uuid,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  created_by uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  CONSTRAINT tenancy_transition_events_action_fkey
    FOREIGN KEY (society_id, action_id)
    REFERENCES public.tenancy_transition_actions (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT tenancy_transition_events_member_fkey
    FOREIGN KEY (society_id, membership_id)
    REFERENCES public.memberships (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT tenancy_transition_events_acknowledgement_check CHECK (
    action <> 'acknowledged' OR (membership_id IS NOT NULL OR outside_reference IS NOT NULL)
  ),
  UNIQUE (society_id, id)
);
CREATE INDEX tenancy_transition_events_action_idx
  ON public.tenancy_transition_events (society_id, action_id, created_at, id);
CREATE INDEX tenancy_transition_events_member_idx
  ON public.tenancy_transition_events (society_id, membership_id);
CREATE UNIQUE INDEX tenancy_transition_events_action_version_ack_idx
  ON public.tenancy_transition_events (society_id, action_id, version, membership_id)
  WHERE action = 'acknowledged' AND membership_id IS NOT NULL;

ALTER TABLE public.tenancy_transition_actions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tenancy_transition_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.tenancy_transition_actions, public.tenancy_transition_events
  FROM PUBLIC, anon, authenticated, service_role;
CREATE POLICY tenancy_transition_actions_no_direct_access
  ON public.tenancy_transition_actions FOR ALL TO authenticated
  USING (false) WITH CHECK (false);
CREATE POLICY tenancy_transition_events_no_direct_access
  ON public.tenancy_transition_events FOR ALL TO authenticated
  USING (false) WITH CHECK (false);
CREATE TRIGGER tenancy_transition_actions_set_updated_at
  BEFORE UPDATE ON public.tenancy_transition_actions
  FOR EACH ROW EXECUTE FUNCTION private.set_updated_at_and_actor();
CREATE TRIGGER tenancy_transition_events_immutable
  BEFORE UPDATE OR DELETE ON public.tenancy_transition_events
  FOR EACH ROW EXECUTE FUNCTION private.reject_append_only_mutation();
CREATE TRIGGER tenancy_transition_events_no_truncate
  BEFORE TRUNCATE ON public.tenancy_transition_events
  FOR EACH STATEMENT EXECUTE FUNCTION private.reject_append_only_mutation();

CREATE FUNCTION private.tenancy_transition_source_valid(
  p_society_id uuid, p_unit_id uuid, p_source_type text, p_source_id uuid
)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT CASE
    WHEN p_source_id IS NULL THEN true
    WHEN p_source_type = 'future_invitations' THEN EXISTS (
      SELECT 1 FROM public.visitor_pre_approvals AS item
      WHERE item.society_id = p_society_id AND item.id = p_source_id
        AND item.unit_id = p_unit_id
    )
    WHEN p_source_type = 'parcels' THEN EXISTS (
      SELECT 1 FROM public.delivery_entries AS item
      WHERE item.society_id = p_society_id AND item.id = p_source_id
        AND item.unit_id = p_unit_id
    )
    WHEN p_source_type = 'helper_links' THEN EXISTS (
      SELECT 1 FROM public.staff_unit_periods AS item
      WHERE item.society_id = p_society_id AND item.id = p_source_id
        AND item.unit_id = p_unit_id
    )
    WHEN p_source_type = 'vehicles' THEN EXISTS (
      SELECT 1 FROM public.directory_vehicles AS item
      WHERE item.society_id = p_society_id AND item.id = p_source_id
        AND item.unit_id = p_unit_id
    )
    WHEN p_source_type = 'parking' THEN EXISTS (
      SELECT 1 FROM public.parking_allocations AS item
      WHERE item.society_id = p_society_id AND item.id = p_source_id
        AND item.unit_id = p_unit_id
    )
    WHEN p_source_type = 'bookings' THEN EXISTS (
      SELECT 1 FROM public.amenity_bookings AS item
      WHERE item.society_id = p_society_id AND item.id = p_source_id
        AND item.unit_id = p_unit_id
    )
    WHEN p_source_type = 'requests' THEN EXISTS (
      SELECT 1 FROM public.service_requests AS item
      WHERE item.society_id = p_society_id AND item.id = p_source_id
        AND item.unit_id = p_unit_id
    )
    WHEN p_source_type = 'unit_handover_item' THEN EXISTS (
      SELECT 1 FROM public.unit_handover_items AS item
      JOIN public.unit_handovers AS handover
        ON handover.society_id = item.society_id AND handover.id = item.handover_id
      WHERE item.society_id = p_society_id AND item.id = p_source_id
        AND handover.unit_id = p_unit_id
    )
    ELSE false
  END
$$;
REVOKE ALL ON FUNCTION private.tenancy_transition_source_valid(uuid, uuid, text, uuid)
  FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION private.tenancy_transition_action_label(p_source_type text)
RETURNS text LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT CASE p_source_type
    WHEN 'future_invitations' THEN 'Review future visitor approval'
    WHEN 'parcels' THEN 'Review outstanding parcel'
    WHEN 'helper_links' THEN 'Review helper access'
    WHEN 'vehicles' THEN 'Review vehicle record'
    WHEN 'parking' THEN 'Review parking allocation'
    WHEN 'bookings' THEN 'Review amenity booking'
    WHEN 'requests' THEN 'Review open service request'
    WHEN 'unit_handover_item' THEN 'Confirm handover item'
  END
$$;
REVOKE ALL ON FUNCTION private.tenancy_transition_action_label(text)
  FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION private.tenancy_transition_party(
  p_society_id uuid, p_action public.tenancy_transition_actions, p_membership_id uuid
)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT
    (p_action.move_id IS NOT NULL AND EXISTS (
      SELECT 1 FROM public.tenancy_moves AS move
      JOIN public.tenancy_transition_reviews AS review
        ON review.society_id = move.society_id AND review.move_id = move.id
      WHERE move.society_id = p_society_id AND move.id = p_action.move_id
        AND p_membership_id = ANY(review.party_membership_ids)
    ))
    OR (p_action.transfer_case_id IS NOT NULL AND EXISTS (
      SELECT 1 FROM public.tenancy_transfer_parties AS party
      WHERE party.society_id = p_society_id
        AND party.case_id = p_action.transfer_case_id
        AND party.membership_id = p_membership_id AND party.active
    ))
    OR (p_action.move_id IS NOT NULL AND EXISTS (
      SELECT 1 FROM public.tenancy_moves AS move
      WHERE move.society_id = p_society_id AND move.id = p_action.move_id
        AND (
          move.tenant_membership_id = p_membership_id
          OR EXISTS (
            SELECT 1 FROM public.unit_occupants AS occupant
            WHERE occupant.society_id = p_society_id
              AND occupant.unit_id = move.unit_id
              AND occupant.membership_id = p_membership_id
              AND occupant.relationship = 'owner' AND occupant.status = 'active'
          )
        )
    ))
$$;
REVOKE ALL ON FUNCTION private.tenancy_transition_party(uuid, public.tenancy_transition_actions, uuid)
  FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION public.tenancy_transition_followup_assign(
  p_society_id uuid, p_move_id uuid, p_case_id uuid,
  p_source_type text, p_source_id uuid, p_assigned_membership_id uuid,
  p_reason text, p_due_on date, p_action_id uuid, p_expected_version integer,
  p_client_request_id uuid, p_request_id text
)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  target_unit_id uuid;
  item public.tenancy_transition_actions;
  result_id uuid;
BEGIN
  PERFORM private.tenancy_authorize(p_society_id, ARRAY['admin']::text[], true);
  IF (p_move_id IS NULL) = (p_case_id IS NULL)
    OR p_source_type IS NULL OR private.tenancy_transition_action_label(p_source_type) IS NULL
    OR p_assigned_membership_id IS NULL OR p_reason IS NULL
    OR char_length(btrim(p_reason)) NOT BETWEEN 1 AND 500
    OR p_due_on IS NULL OR p_client_request_id IS NULL
  THEN RAISE EXCEPTION 'Enter a source, active admin, reason and due date.'
    USING ERRCODE = '22023'; END IF;
  IF p_move_id IS NOT NULL THEN
    SELECT move.unit_id INTO target_unit_id FROM public.tenancy_moves AS move
    WHERE move.society_id = p_society_id AND move.id = p_move_id FOR UPDATE;
  ELSE
    SELECT transfer.unit_id INTO target_unit_id FROM public.tenancy_transfer_cases AS transfer
    WHERE transfer.society_id = p_society_id AND transfer.id = p_case_id FOR UPDATE;
  END IF;
  IF target_unit_id IS NULL THEN RAISE EXCEPTION 'Transition target not found.' USING ERRCODE = 'P0002'; END IF;
  IF NOT private.tenancy_transition_source_valid(
    p_society_id, target_unit_id, p_source_type, p_source_id
  ) THEN RAISE EXCEPTION 'Choose a source from this transition.' USING ERRCODE = '22023'; END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.memberships AS membership
    WHERE membership.society_id = p_society_id
      AND membership.id = p_assigned_membership_id
      AND membership.status = 'active' AND 'admin' = ANY(membership.roles)
      AND membership.user_id IS NOT NULL
  ) THEN RAISE EXCEPTION 'Choose an active administrator.' USING ERRCODE = '22023'; END IF;
  IF p_action_id IS NULL THEN
    SELECT id INTO result_id FROM public.tenancy_transition_actions
    WHERE society_id = p_society_id AND created_by = auth.uid()
      AND client_request_id = p_client_request_id;
    IF FOUND THEN RETURN result_id; END IF;
    INSERT INTO public.tenancy_transition_actions (
      society_id, move_id, transfer_case_id, source_type, source_id,
      safe_label, assigned_membership_id, reason, due_on,
      client_request_id, created_by, updated_by
    ) VALUES (
      p_society_id, p_move_id, p_case_id, p_source_type, p_source_id,
      private.tenancy_transition_action_label(p_source_type),
      p_assigned_membership_id, btrim(p_reason), p_due_on,
      p_client_request_id, auth.uid(), auth.uid()
    ) RETURNING * INTO item;
  ELSE
    SELECT * INTO item FROM public.tenancy_transition_actions
    WHERE society_id = p_society_id AND id = p_action_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Follow-up not found.' USING ERRCODE = 'P0002'; END IF;
    PERFORM private.tenancy_assert_version(item.version, p_expected_version);
    IF item.status = 'done' THEN
      RAISE EXCEPTION 'A completed follow-up cannot be reassigned.'
        USING ERRCODE = '23505';
    END IF;
    UPDATE public.tenancy_transition_actions
    SET assigned_membership_id = p_assigned_membership_id,
      reason = btrim(p_reason), due_on = p_due_on,
      status = 'open', version = version + 1,
      due_revision = due_revision + CASE WHEN p_due_on IS DISTINCT FROM due_on THEN 1 ELSE 0 END,
      due_reminded_at = CASE WHEN p_due_on IS DISTINCT FROM due_on THEN NULL ELSE due_reminded_at END,
      overdue_reminded_at = CASE WHEN p_due_on IS DISTINCT FROM due_on THEN NULL ELSE overdue_reminded_at END,
      reassigned_at = clock_timestamp()
    WHERE id = item.id RETURNING * INTO item;
  END IF;
  INSERT INTO public.tenancy_transition_events (
    society_id, action_id, action, version, reason, created_by
  ) VALUES (
    p_society_id, item.id,
    CASE WHEN p_action_id IS NULL THEN 'assigned' ELSE 'reassigned' END,
    item.version, btrim(p_reason), auth.uid()
  );
  INSERT INTO public.audit_logs (
    society_id, actor_id, actor_role, action, entity_type, entity_id, "after", request_id
  ) VALUES (
    p_society_id, auth.uid(), 'admin',
    CASE WHEN p_action_id IS NULL THEN 'tenancy.transition.followup.assign'
      ELSE 'tenancy.transition.followup.reassign' END,
    'tenancy_transition_action', item.id::text,
    jsonb_build_object('due_on', item.due_on, 'version', item.version), p_request_id
  );
  RETURN item.id;
END;
$$;

CREATE FUNCTION public.tenancy_transition_followup_resolve(
  p_society_id uuid, p_action_id uuid, p_expected_version integer,
  p_outcome text, p_request_id text
)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  item public.tenancy_transition_actions;
BEGIN
  PERFORM private.tenancy_authorize(p_society_id, ARRAY['admin']::text[], true);
  IF p_outcome IS NULL OR char_length(btrim(p_outcome)) NOT BETWEEN 1 AND 500 THEN
    RAISE EXCEPTION 'Record the follow-up outcome.' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO item FROM public.tenancy_transition_actions
  WHERE society_id = p_society_id AND id = p_action_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Follow-up not found.' USING ERRCODE = 'P0002'; END IF;
  PERFORM private.tenancy_assert_version(item.version, p_expected_version);
  IF item.status = 'done' THEN RETURN item.id; END IF;
  UPDATE public.tenancy_transition_actions
  SET status = 'done', outcome = btrim(p_outcome), resolved_at = clock_timestamp(),
    version = version + 1
  WHERE id = item.id RETURNING * INTO item;
  INSERT INTO public.tenancy_transition_events (
    society_id, action_id, action, version, reason, created_by
  ) VALUES (
    p_society_id, item.id, 'resolved', item.version, btrim(p_outcome), auth.uid()
  );
  INSERT INTO public.audit_logs (
    society_id, actor_id, actor_role, action, entity_type, entity_id,
    "after", request_id
  ) VALUES (
    p_society_id, auth.uid(), 'admin', 'tenancy.transition.followup.resolve',
    'tenancy_transition_action', item.id::text,
    jsonb_build_object('version', item.version), p_request_id
  );
  RETURN item.id;
END;
$$;

CREATE FUNCTION public.tenancy_transition_followups_get(
  p_society_id uuid, p_move_id uuid DEFAULT NULL, p_case_id uuid DEFAULT NULL
)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  is_admin boolean;
  is_committee boolean;
BEGIN
  PERFORM private.tenancy_authorize(
    p_society_id, ARRAY['admin', 'committee', 'resident']::text[], false
  );
  IF (p_move_id IS NULL) = (p_case_id IS NULL) THEN
    RAISE EXCEPTION 'Choose one transition target.' USING ERRCODE = '22023';
  END IF;
  IF p_move_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.tenancy_moves
    WHERE society_id = p_society_id AND id = p_move_id
  ) OR p_case_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.tenancy_transfer_cases
    WHERE society_id = p_society_id AND id = p_case_id
  ) THEN RAISE EXCEPTION 'Transition target not found.' USING ERRCODE = 'P0002'; END IF;
  is_admin := private.has_role(p_society_id, ARRAY['admin']::text[]);
  is_committee := private.has_role(p_society_id, ARRAY['committee']::text[]);
  IF NOT is_admin AND NOT is_committee AND (
    p_move_id IS NOT NULL AND NOT private.tenancy_can_read_move(p_society_id, p_move_id)
    OR p_case_id IS NOT NULL AND NOT private.tenancy_transfer_can_read(p_society_id, p_case_id)
  ) THEN RAISE EXCEPTION 'Transition target not found.' USING ERRCODE = 'P0002'; END IF;
  RETURN coalesce((
    SELECT jsonb_agg(jsonb_build_object(
      'id', item.id, 'source_type', item.source_type,
      'source_id', CASE WHEN is_admin THEN item.source_id END,
      'safe_label', item.safe_label,
      'assigned_membership_id', CASE WHEN is_admin THEN item.assigned_membership_id END,
      'assigned_name', CASE WHEN is_admin
        THEN coalesce(profile.full_name, profile.email) END,
      'reason', CASE WHEN is_admin THEN item.reason
        ELSE 'Private coordination follow-up.' END,
      'due_on', item.due_on, 'status', item.status,
      'outcome', item.outcome, 'version', item.version,
      'created_at', item.created_at, 'resolved_at', item.resolved_at,
      'acknowledgements', CASE WHEN is_admin THEN coalesce((
        SELECT jsonb_agg(jsonb_build_object(
          'membership_id', event.membership_id,
          'outside_reference', event.outside_reference,
          'created_at', event.created_at
        ) ORDER BY event.created_at, event.id)
        FROM public.tenancy_transition_events AS event
        WHERE event.society_id = item.society_id AND event.action_id = item.id
          AND event.action = 'acknowledged' AND event.version = item.version
      ), '[]'::jsonb) ELSE coalesce((
        SELECT jsonb_agg(jsonb_build_object(
          'membership_id', event.membership_id,
          'outside_reference', event.outside_reference,
          'created_at', event.created_at
        ) ORDER BY event.created_at, event.id)
        FROM public.tenancy_transition_events AS event
        JOIN public.memberships AS membership
          ON membership.society_id = event.society_id
         AND membership.id = event.membership_id
        WHERE event.society_id = item.society_id AND event.action_id = item.id
          AND event.action = 'acknowledged' AND event.version = item.version
          AND membership.user_id = auth.uid()
      ), '[]'::jsonb) END
    ) ORDER BY item.due_on, item.created_at, item.id)
    FROM public.tenancy_transition_actions AS item
    JOIN public.memberships AS assigned
      ON assigned.society_id = item.society_id
     AND assigned.id = item.assigned_membership_id
    LEFT JOIN public.profiles AS profile ON profile.id = assigned.user_id
    WHERE item.society_id = p_society_id
      AND (p_move_id IS NOT NULL AND item.move_id = p_move_id
        OR p_case_id IS NOT NULL AND item.transfer_case_id = p_case_id)
  ), '[]'::jsonb);
END;
$$;

CREATE FUNCTION public.tenancy_transition_acknowledge(
  p_society_id uuid, p_action_id uuid, p_expected_version integer,
  p_membership_id uuid, p_outside_reference text, p_request_id text
)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  item public.tenancy_transition_actions;
  is_admin boolean;
  event_id uuid;
BEGIN
  is_admin := private.has_role(p_society_id, ARRAY['admin']::text[]);
  PERFORM private.tenancy_authorize(
    p_society_id, CASE WHEN is_admin THEN ARRAY['admin']::text[] ELSE ARRAY['resident']::text[] END, true
  );
  SELECT * INTO item FROM public.tenancy_transition_actions
  WHERE society_id = p_society_id AND id = p_action_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Follow-up not found.' USING ERRCODE = 'P0002'; END IF;
  PERFORM private.tenancy_assert_version(item.version, p_expected_version);
  IF item.source_type <> 'unit_handover_item' OR item.status = 'done' THEN
    RAISE EXCEPTION 'This action is not available for acknowledgement.'
      USING ERRCODE = '23505';
  END IF;
  IF is_admin THEN
    IF p_membership_id IS NOT NULL OR p_outside_reference IS NULL
      OR char_length(btrim(p_outside_reference)) NOT BETWEEN 1 AND 160
    THEN RAISE EXCEPTION 'Record an outside acknowledgement reference.'
      USING ERRCODE = '22023'; END IF;
  ELSE
    IF p_outside_reference IS NOT NULL THEN
      RAISE EXCEPTION 'Only administrators can record an outside reference.'
        USING ERRCODE = '42501';
    END IF;
    IF p_membership_id IS NULL THEN
      SELECT membership.id INTO p_membership_id FROM public.memberships AS membership
      WHERE membership.society_id = p_society_id
        AND membership.user_id = auth.uid() AND membership.status = 'active'
        AND 'resident' = ANY(membership.roles)
        AND private.tenancy_transition_party(p_society_id, item, membership.id)
      LIMIT 1;
    END IF;
    IF p_membership_id IS NULL OR NOT EXISTS (
      SELECT 1 FROM public.memberships AS membership
      WHERE membership.society_id = p_society_id AND membership.id = p_membership_id
        AND membership.user_id = auth.uid() AND membership.status = 'active'
        AND 'resident' = ANY(membership.roles)
    ) OR NOT private.tenancy_transition_party(p_society_id, item, p_membership_id)
    THEN RAISE EXCEPTION 'Only the named party can acknowledge this version.'
      USING ERRCODE = '42501'; END IF;
  END IF;
  INSERT INTO public.tenancy_transition_events (
    society_id, action_id, action, version, membership_id,
    outside_reference, created_by
  ) VALUES (
    p_society_id, item.id, 'acknowledged', item.version, p_membership_id,
    NULLIF(btrim(p_outside_reference), ''), auth.uid()
  ) ON CONFLICT (society_id, action_id, version, membership_id)
    WHERE action = 'acknowledged' AND membership_id IS NOT NULL
  DO UPDATE SET id = tenancy_transition_events.id
  RETURNING id INTO event_id;
  INSERT INTO public.audit_logs (
    society_id, actor_id, actor_role, action, entity_type, entity_id,
    "after", request_id
  ) VALUES (
    p_society_id, auth.uid(), CASE WHEN is_admin THEN 'admin' ELSE 'resident' END,
    'tenancy.transition.item.acknowledge', 'tenancy_transition_action', item.id::text,
    jsonb_build_object('version', item.version, 'outside', is_admin), p_request_id
  );
  RETURN event_id;
END;
$$;

CREATE FUNCTION public.tenancy_transition_reminders_run(
  p_society_id uuid, p_request_trace text
)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  item public.tenancy_transition_actions;
  today date;
  recipient record;
  sent integer := 0;
  milestone text;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'Service role required.' USING ERRCODE = '42501';
  END IF;
  IF p_request_trace IS NULL OR char_length(p_request_trace) NOT BETWEEN 1 AND 128 THEN
    RAISE EXCEPTION 'Invalid reminder trace.' USING ERRCODE = '22023';
  END IF;
  IF NOT private.module_enabled(p_society_id, 'tenancy') THEN RETURN 0; END IF;
  today := private.housekeeping_local_date(p_society_id);
  FOR item IN SELECT candidate.* FROM public.tenancy_transition_actions AS candidate
    WHERE candidate.society_id = p_society_id AND candidate.status <> 'done'
    ORDER BY candidate.due_on, candidate.id FOR UPDATE
  LOOP
    SELECT membership.user_id INTO recipient
    FROM public.memberships AS membership
    WHERE membership.society_id = p_society_id
      AND membership.id = item.assigned_membership_id
      AND membership.status = 'active' AND 'admin' = ANY(membership.roles)
      AND membership.user_id IS NOT NULL;
    IF NOT FOUND THEN
      UPDATE public.tenancy_transition_actions
      SET status = 'needs_reassignment', version = version + 1
      WHERE id = item.id;
      INSERT INTO public.tenancy_transition_events (
        society_id, action_id, action, version, created_by
      ) VALUES (
        p_society_id, item.id, 'needs_reassignment',
        item.version + 1, item.created_by
      );
      CONTINUE;
    END IF;
    milestone := CASE
      WHEN item.due_on = today AND item.due_reminded_at IS NULL THEN 'due'
      WHEN item.due_on + 7 = today AND item.overdue_reminded_at IS NULL THEN 'overdue'
    END;
    IF milestone IS NULL THEN CONTINUE; END IF;
    UPDATE public.tenancy_transition_actions
    SET due_reminded_at = CASE WHEN milestone = 'due'
          THEN clock_timestamp() ELSE due_reminded_at END,
        overdue_reminded_at = CASE WHEN milestone = 'overdue'
          THEN clock_timestamp() ELSE overdue_reminded_at END
    WHERE id = item.id;
    PERFORM private.create_notification(
      p_society_id, recipient.user_id, 'tenancy_followup',
      CASE WHEN milestone = 'due' THEN 'Household transition follow-up due'
        ELSE 'Household transition follow-up overdue' END,
      'Review the outstanding household transition item in Tenancy.',
      CASE WHEN item.move_id IS NOT NULL THEN 'tenancy_transition_move'
        ELSE 'tenancy_transition_case' END,
      COALESCE(item.move_id, item.transfer_case_id),
      p_request_trace
    );
    INSERT INTO public.tenancy_transition_events (
      society_id, action_id, action, version, created_by
    ) VALUES (
      p_society_id, item.id,
      CASE WHEN milestone = 'due' THEN 'reminder_due' ELSE 'reminder_overdue' END,
      item.version, recipient.user_id
    );
    sent := sent + 1;
  END LOOP;
  RETURN sent;
END;
$$;

REVOKE ALL ON FUNCTION public.tenancy_transition_followup_assign(
  uuid, uuid, uuid, text, uuid, uuid, text, date, uuid, integer, uuid, text
), public.tenancy_transition_followup_resolve(uuid, uuid, integer, text, text),
public.tenancy_transition_followups_get(uuid, uuid, uuid),
public.tenancy_transition_acknowledge(uuid, uuid, integer, uuid, text, text),
public.tenancy_transition_reminders_run(uuid, text)
FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.tenancy_transition_followup_assign(
  uuid, uuid, uuid, text, uuid, uuid, text, date, uuid, integer, uuid, text
), public.tenancy_transition_followup_resolve(uuid, uuid, integer, text, text),
public.tenancy_transition_followups_get(uuid, uuid, uuid),
public.tenancy_transition_acknowledge(uuid, uuid, integer, uuid, text, text)
TO authenticated;
GRANT EXECUTE ON FUNCTION public.tenancy_transition_reminders_run(uuid, text)
TO service_role;
