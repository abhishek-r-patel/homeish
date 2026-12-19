-- P75A: bind repair participation and spending consent to continuing household occupancy.
CREATE TABLE public.repair_participants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  society_id uuid NOT NULL REFERENCES public.societies (id) ON DELETE RESTRICT,
  repair_id uuid NOT NULL,
  occupancy_id uuid NOT NULL,
  membership_id uuid NOT NULL,
  kind text NOT NULL,
  first_visible_event_id uuid,
  invited_by uuid REFERENCES public.profiles (id) ON DELETE RESTRICT,
  invited_at timestamptz,
  family_permission boolean NOT NULL DEFAULT false,
  permission_granted_by uuid REFERENCES public.profiles (id) ON DELETE RESTRICT,
  permission_updated_at timestamptz,
  client_request_id uuid,
  CONSTRAINT repair_participants_repair_fkey
    FOREIGN KEY (society_id, repair_id)
    REFERENCES public.request_repairs (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT repair_participants_occupancy_fkey
    FOREIGN KEY (society_id, occupancy_id)
    REFERENCES public.unit_occupants (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT repair_participants_membership_fkey
    FOREIGN KEY (society_id, membership_id)
    REFERENCES public.memberships (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT repair_participants_event_fkey
    FOREIGN KEY (society_id, first_visible_event_id)
    REFERENCES public.repair_events (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT repair_participants_society_id_id_key
    UNIQUE (society_id, id),
  CONSTRAINT repair_participants_repair_occupancy_key
    UNIQUE (society_id, repair_id, occupancy_id),
  CONSTRAINT repair_participants_kind_check
    CHECK (kind IN ('original', 'invited')),
  CONSTRAINT repair_participants_invite_check CHECK (
    (
      kind = 'original'
      AND invited_by IS NULL
      AND invited_at IS NULL
      AND client_request_id IS NULL
    )
    OR (
      kind = 'invited'
      AND invited_by IS NOT NULL
      AND invited_at IS NOT NULL
      AND client_request_id IS NOT NULL
    )
  ),
  CONSTRAINT repair_participants_permission_check CHECK (
    (family_permission AND permission_granted_by IS NOT NULL
      AND permission_updated_at IS NOT NULL)
    OR (NOT family_permission AND permission_granted_by IS NULL)
  ),
  CONSTRAINT repair_participants_client_key
    UNIQUE (society_id, invited_by, client_request_id)
);

CREATE INDEX repair_participants_repair_idx
  ON public.repair_participants (society_id, repair_id);
CREATE INDEX repair_participants_membership_idx
  ON public.repair_participants (society_id, membership_id);
CREATE INDEX repair_participants_event_idx
  ON public.repair_participants (first_visible_event_id)
  WHERE first_visible_event_id IS NOT NULL;

ALTER TABLE public.repair_participants ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.repair_participants
  FROM PUBLIC, anon, authenticated, service_role;
CREATE POLICY repair_participants_no_direct_access
  ON public.repair_participants FOR ALL TO authenticated USING (false) WITH CHECK (false);

CREATE FUNCTION private.repair_admin_lock(
  p_society_id uuid,
  p_repair_id uuid
)
RETURNS public.request_repairs
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE repair public.request_repairs;
BEGIN
  IF auth.uid() IS NULL
    OR NOT private.has_role(p_society_id, ARRAY['admin']::text[])
    OR NOT private.module_enabled(p_society_id, 'service_request')
    OR NOT private.society_writable(p_society_id)
  THEN
    RAISE EXCEPTION 'Repair administration is not available.'
      USING ERRCODE = '42501';
  END IF;
  SELECT * INTO repair
  FROM public.request_repairs
  WHERE society_id = p_society_id AND id = p_repair_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Repair not found.' USING ERRCODE = 'P0002';
  END IF;
  RETURN repair;
END;
$$;
REVOKE ALL ON FUNCTION private.repair_admin_lock(uuid, uuid)
  FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION private.repair_participant_role(
  p_society_id uuid,
  p_repair_id uuid,
  p_user_id uuid DEFAULT auth.uid()
)
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT occupant.relationship
  FROM public.repair_participants AS participant
  JOIN public.unit_occupants AS occupant
    ON occupant.society_id = participant.society_id
    AND occupant.id = participant.occupancy_id
  JOIN public.memberships AS membership
    ON membership.society_id = participant.society_id
    AND membership.id = participant.membership_id
  WHERE participant.society_id = p_society_id
    AND participant.repair_id = p_repair_id
    AND membership.user_id = p_user_id
    AND membership.status = 'active'
    AND occupant.status = 'active'
  ORDER BY participant.id
  LIMIT 1
$$;
REVOKE ALL ON FUNCTION private.repair_participant_role(uuid, uuid, uuid)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.repair_participant_role(uuid, uuid, uuid)
  TO authenticated, service_role;

CREATE FUNCTION private.repair_can_participate(
  p_society_id uuid,
  p_repair_id uuid
)
RETURNS boolean
LANGUAGE sql
STABLE
SET search_path = ''
AS $$
  SELECT private.repair_participant_role(
    p_society_id, p_repair_id, (SELECT auth.uid())
  ) IS NOT NULL
$$;

CREATE FUNCTION private.repair_request_visible(
  p_society_id uuid,
  p_request_id uuid
)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE repair public.request_repairs;
BEGIN
  IF NOT private.has_role(
    p_society_id,
    ARRAY['resident', 'admin', 'committee', 'hk_supervisor']::text[]
  ) THEN
    RETURN false;
  END IF;
  SELECT requested_repair.* INTO repair
  FROM public.request_repairs AS requested_repair
  JOIN public.repair_report_links AS link
    ON link.society_id = requested_repair.society_id
    AND link.repair_id = requested_repair.id
    AND link.request_id = p_request_id
    AND link.unlinked_at IS NULL
  WHERE requested_repair.society_id = p_society_id
  LIMIT 1;
  IF NOT FOUND THEN RETURN true; END IF;
  IF repair.responsibility <> 'private' THEN RETURN true; END IF;
  RETURN private.has_role(p_society_id, ARRAY['admin', 'committee']::text[])
    OR private.repair_can_participate(p_society_id, repair.id);
END;
$$;
REVOKE ALL ON FUNCTION private.repair_request_visible(uuid, uuid)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.repair_request_visible(uuid, uuid)
  TO authenticated, service_role;

CREATE FUNCTION public.request_repair_triage(
  p_society_id uuid,
  p_request_id uuid,
  p_responsibility text,
  p_reason text,
  p_parent_repair_id uuid,
  p_expected_request_version timestamptz,
  p_client_request_id uuid,
  p_request_trace text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  repair public.request_repairs;
  existing public.request_repairs;
  request_row public.service_requests;
  event_row public.repair_events;
BEGIN
  IF auth.uid() IS NULL
    OR NOT private.has_role(p_society_id, ARRAY['admin']::text[])
    OR NOT private.module_enabled(p_society_id, 'service_request')
    OR NOT private.society_writable(p_society_id)
  THEN
    RAISE EXCEPTION 'Repair triage is not available.' USING ERRCODE = '42501';
  END IF;
  IF p_responsibility IS NULL
    OR p_responsibility NOT IN ('private', 'society', 'contract', 'disputed')
    OR p_reason IS NULL
    OR char_length(btrim(p_reason)) NOT BETWEEN 2 AND 1000
    OR p_client_request_id IS NULL
  THEN
    RAISE EXCEPTION 'Check the repair triage.' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO existing
  FROM public.request_repairs
  WHERE society_id = p_society_id
    AND created_by = auth.uid()
    AND client_request_id = p_client_request_id;
  IF FOUND THEN
    IF existing.primary_request_id IS DISTINCT FROM p_request_id
      OR existing.responsibility IS DISTINCT FROM p_responsibility
      OR existing.parent_repair_id IS DISTINCT FROM p_parent_repair_id
      OR NOT EXISTS (
        SELECT 1 FROM public.repair_events AS event
        WHERE event.society_id = existing.society_id
          AND event.repair_id = existing.id
          AND event.client_request_id = p_client_request_id
          AND event.note = btrim(p_reason)
          AND (event.data->>'expected_request_version')::timestamptz
            = date_trunc('milliseconds', p_expected_request_version)
      )
    THEN
      RAISE EXCEPTION 'This repair retry key belongs to another request.'
        USING ERRCODE = '23505';
    END IF;
    RETURN pg_catalog.jsonb_build_object('id', existing.id, 'version', existing.version);
  END IF;
  SELECT * INTO request_row
  FROM public.service_requests
  WHERE society_id = p_society_id AND id = p_request_id
  FOR UPDATE;
  IF NOT FOUND OR request_row.status NOT IN (
    'open', 'assigned', 'in_progress', 'reopened'
  ) THEN
    RAISE EXCEPTION 'The request cannot start a repair.'
      USING ERRCODE = '23505', HINT = 'invalid_state';
  END IF;
  IF date_trunc('milliseconds', request_row.updated_at)
    IS DISTINCT FROM date_trunc('milliseconds', p_expected_request_version) THEN
    RAISE EXCEPTION 'The request changed. Refresh repair triage.'
      USING ERRCODE = '23505', HINT = 'stale_record';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.repair_report_links
    WHERE society_id = p_society_id AND request_id = p_request_id
      AND unlinked_at IS NULL
  ) THEN
    RAISE EXCEPTION 'The request is already linked to a repair.'
      USING ERRCODE = '23505', HINT = 'invalid_state';
  END IF;
  IF p_responsibility = 'private' AND request_row.location_type <> 'unit' THEN
    RAISE EXCEPTION 'Private repairs start from one unit report.'
      USING ERRCODE = '22023';
  END IF;
  IF p_parent_repair_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.request_repairs
    WHERE society_id = p_society_id AND id = p_parent_repair_id
  ) THEN
    RAISE EXCEPTION 'The original repair was not found.' USING ERRCODE = 'P0002';
  END IF;
  INSERT INTO public.request_repairs (
    society_id, primary_request_id, responsibility, parent_repair_id,
    created_by, client_request_id
  ) VALUES (
    p_society_id, p_request_id, p_responsibility, p_parent_repair_id,
    auth.uid(), p_client_request_id
  ) RETURNING * INTO repair;
  INSERT INTO public.repair_report_links (
    society_id, repair_id, request_id, audience, linked_by, client_request_id
  ) VALUES (
    p_society_id, repair.id, p_request_id,
    CASE WHEN request_row.location_type = 'unit' AND p_responsibility = 'private'
      THEN 'private' ELSE 'common' END,
    auth.uid(), p_client_request_id
  );
  INSERT INTO public.repair_events (
    society_id, repair_id, request_id, event_type, actor_id,
    effective_revision, note, data, client_request_id
  ) VALUES (
    p_society_id, repair.id, p_request_id, 'triaged', auth.uid(), 1,
    btrim(p_reason), pg_catalog.jsonb_build_object(
      'responsibility', p_responsibility,
      'request_location', request_row.location_type,
      'expected_request_version', p_expected_request_version
    ), p_client_request_id
  ) RETURNING * INTO event_row;
  IF p_responsibility = 'private' THEN
    INSERT INTO public.repair_participants (
      society_id, repair_id, occupancy_id, membership_id, kind,
      first_visible_event_id
    )
    SELECT
      p_society_id, repair.id, occupant.id, occupant.membership_id,
      'original', event_row.id
    FROM public.unit_occupants AS occupant
    WHERE occupant.society_id = p_society_id
      AND occupant.unit_id = request_row.unit_id
      AND occupant.status = 'active';
  END IF;
  RETURN pg_catalog.jsonb_build_object('id', repair.id, 'version', repair.version);
END;
$$;

CREATE FUNCTION public.request_repair_link_report(
  p_society_id uuid,
  p_repair_id uuid,
  p_request_id uuid,
  p_reason text,
  p_expected_version integer,
  p_client_request_id uuid,
  p_request_trace text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  repair public.request_repairs;
  request_row public.service_requests;
  existing public.repair_report_links;
  saved public.repair_report_links;
BEGIN
  repair := private.repair_admin_lock(p_society_id, p_repair_id);
  IF repair.version <> p_expected_version THEN
    RAISE EXCEPTION 'The repair changed. Refresh first.'
      USING ERRCODE = '23505', HINT = 'stale_record';
  END IF;
  IF p_reason IS NULL OR char_length(btrim(p_reason)) NOT BETWEEN 2 AND 500
    OR p_client_request_id IS NULL THEN
    RAISE EXCEPTION 'Give a reason for linking this report.' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO existing
  FROM public.repair_report_links
  WHERE society_id = p_society_id
    AND linked_by = auth.uid()
    AND client_request_id = p_client_request_id;
  IF FOUND THEN
    IF existing.repair_id <> repair.id OR existing.request_id <> p_request_id THEN
      RAISE EXCEPTION 'This link retry key belongs to another report.'
        USING ERRCODE = '23505';
    END IF;
    RETURN existing.id;
  END IF;
  SELECT * INTO request_row
  FROM public.service_requests
  WHERE society_id = p_society_id AND id = p_request_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Report not found.' USING ERRCODE = 'P0002';
  END IF;
  IF repair.responsibility = 'private'
    OR request_row.location_type <> 'common_area' THEN
    RAISE EXCEPTION 'Only common reports may be grouped with a repair.'
      USING ERRCODE = '22023';
  END IF;
  INSERT INTO public.repair_report_links (
    society_id, repair_id, request_id, audience, linked_by, client_request_id
  ) VALUES (
    p_society_id, repair.id, request_row.id, 'common', auth.uid(), p_client_request_id
  ) RETURNING * INTO saved;
  INSERT INTO public.repair_events (
    society_id, repair_id, request_id, event_type, actor_id,
    effective_revision, note, data, client_request_id
  ) VALUES (
    p_society_id, repair.id, request_row.id, 'report_linked', auth.uid(),
    repair.version, btrim(p_reason), jsonb_build_object('link_id', saved.id),
    p_client_request_id
  );
  UPDATE public.request_repairs
  SET version = version + 1
  WHERE society_id = p_society_id AND id = repair.id;
  RETURN saved.id;
END;
$$;

CREATE FUNCTION public.request_repair_unlink_report(
  p_society_id uuid,
  p_repair_id uuid,
  p_link_id uuid,
  p_reason text,
  p_expected_version integer,
  p_client_request_id uuid,
  p_request_trace text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE repair public.request_repairs; link public.repair_report_links;
BEGIN
  repair := private.repair_admin_lock(p_society_id, p_repair_id);
  IF repair.version <> p_expected_version THEN
    RAISE EXCEPTION 'The repair changed. Refresh first.'
      USING ERRCODE = '23505', HINT = 'stale_record';
  END IF;
  SELECT * INTO link
  FROM public.repair_report_links
  WHERE society_id = p_society_id AND repair_id = p_repair_id
    AND id = p_link_id AND unlinked_at IS NULL
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Linked report not found.' USING ERRCODE = 'P0002';
  END IF;
  IF link.request_id = repair.primary_request_id
    OR p_reason IS NULL OR char_length(btrim(p_reason)) NOT BETWEEN 2 AND 500 THEN
    RAISE EXCEPTION 'The primary report cannot be unlinked; give a reason for another report.'
      USING ERRCODE = '22023';
  END IF;
  UPDATE public.repair_report_links
  SET unlinked_at = now(), unlinked_by = auth.uid(), unlink_reason = btrim(p_reason)
  WHERE society_id = p_society_id AND id = p_link_id;
  INSERT INTO public.repair_events (
    society_id, repair_id, request_id, event_type, actor_id,
    effective_revision, note, data, client_request_id
  ) VALUES (
    p_society_id, repair.id, link.request_id, 'report_unlinked', auth.uid(),
    repair.version, btrim(p_reason), jsonb_build_object('link_id', link.id),
    p_client_request_id
  );
  UPDATE public.request_repairs
  SET version = version + 1
  WHERE society_id = p_society_id AND id = repair.id;
  RETURN link.id;
END;
$$;

CREATE FUNCTION public.request_repair_invite_participant(
  p_society_id uuid,
  p_repair_id uuid,
  p_occupancy_id uuid,
  p_expected_version integer,
  p_client_request_id uuid,
  p_request_trace text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  repair public.request_repairs;
  actor_role text;
  occupancy public.unit_occupants;
  participant public.repair_participants;
  participant_first_event uuid;
BEGIN
  IF auth.uid() IS NULL
    OR NOT private.has_role(p_society_id, ARRAY['resident']::text[])
    OR NOT private.module_enabled(p_society_id, 'service_request')
    OR NOT private.society_writable(p_society_id)
  THEN
    RAISE EXCEPTION 'Repair invitations are not available.' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO repair FROM public.request_repairs
  WHERE society_id = p_society_id AND id = p_repair_id
    AND responsibility = 'private'
  FOR UPDATE;
  IF NOT FOUND OR repair.version <> p_expected_version THEN
    RAISE EXCEPTION 'Repair changed or is not available.'
      USING ERRCODE = '23505', HINT = 'stale_record';
  END IF;
  actor_role := private.repair_participant_role(p_society_id, repair.id);
  IF actor_role NOT IN ('owner', 'tenant') THEN
    RAISE EXCEPTION 'Only a continuing owner or tenant can invite.'
      USING ERRCODE = '42501';
  END IF;
  SELECT * INTO occupancy
  FROM public.unit_occupants AS occupant
  WHERE occupant.society_id = p_society_id
    AND occupant.id = p_occupancy_id
    AND occupant.status = 'active'
    AND occupant.unit_id = (
      SELECT request.unit_id FROM public.service_requests AS request
      WHERE request.society_id = p_society_id
        AND request.id = repair.primary_request_id
    )
  FOR SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Invite only an active member of this flat.'
      USING ERRCODE = '42501';
  END IF;
  INSERT INTO public.repair_participants (
    society_id, repair_id, occupancy_id, membership_id, kind,
    invited_by, invited_at, client_request_id
  ) VALUES (
    p_society_id, repair.id, occupancy.id, occupancy.membership_id, 'invited',
    auth.uid(), now(), p_client_request_id
  )
  ON CONFLICT (society_id, repair_id, occupancy_id) DO UPDATE
    SET occupancy_id = EXCLUDED.occupancy_id
  RETURNING * INTO participant;
  INSERT INTO public.repair_events (
    society_id, repair_id, event_type, actor_id, effective_revision, data,
    client_request_id
  ) VALUES (
    p_society_id, repair.id, 'participant_invited', auth.uid(),
    repair.version,
    jsonb_build_object(
      'participant_id', participant.id,
      'history_starts_at_event', true
    ),
    p_client_request_id
  ) RETURNING id INTO participant_first_event;
  UPDATE public.repair_participants
  SET first_visible_event_id = participant_first_event
  WHERE society_id = p_society_id AND id = participant.id;
  UPDATE public.request_repairs SET version = version + 1
  WHERE society_id = p_society_id AND id = repair.id;
  RETURN participant.id;
END;
$$;

CREATE FUNCTION public.request_repair_family_permission(
  p_society_id uuid,
  p_repair_id uuid,
  p_participant_id uuid,
  p_active boolean,
  p_expected_version integer,
  p_client_request_id uuid,
  p_request_trace text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  repair public.request_repairs;
  target public.repair_participants;
  target_occupancy public.unit_occupants;
BEGIN
  IF auth.uid() IS NULL
    OR NOT private.has_role(p_society_id, ARRAY['resident']::text[])
    OR NOT private.module_enabled(p_society_id, 'service_request')
    OR NOT private.society_writable(p_society_id)
  THEN
    RAISE EXCEPTION 'Family permission is not available.' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO repair FROM public.request_repairs
  WHERE society_id = p_society_id AND id = p_repair_id
  FOR UPDATE;
  IF NOT FOUND OR repair.version <> p_expected_version THEN
    RAISE EXCEPTION 'The repair changed. Refresh family permission.'
      USING ERRCODE = '23505', HINT = 'stale_record';
  END IF;
  IF private.repair_participant_role(p_society_id, repair.id)
    NOT IN ('owner', 'tenant') THEN
    RAISE EXCEPTION 'Only a continuing owner or tenant can grant permission.'
      USING ERRCODE = '42501';
  END IF;
  SELECT * INTO target
  FROM public.repair_participants
  WHERE society_id = p_society_id AND repair_id = repair.id
    AND id = p_participant_id
  FOR UPDATE;
  SELECT * INTO target_occupancy
  FROM public.unit_occupants
  WHERE society_id = p_society_id AND id = target.occupancy_id
    AND status = 'active';
  IF NOT FOUND OR target_occupancy.relationship <> 'family' THEN
    RAISE EXCEPTION 'Permission applies only to a continuing family participant.'
      USING ERRCODE = '22023';
  END IF;
  IF p_active IS DISTINCT FROM true AND p_active IS DISTINCT FROM false THEN
    RAISE EXCEPTION 'Choose a family permission state.' USING ERRCODE = '22023';
  END IF;
  UPDATE public.repair_participants
  SET family_permission = p_active,
      permission_granted_by = CASE WHEN p_active THEN auth.uid() ELSE NULL END,
      permission_updated_at = now()
  WHERE society_id = p_society_id AND id = target.id;
  INSERT INTO public.repair_events (
    society_id, repair_id, event_type, actor_id, effective_revision, data,
    client_request_id
  ) VALUES (
    p_society_id, repair.id, 'family_permission_changed', auth.uid(),
    repair.version, jsonb_build_object(
      'participant_id', target.id, 'active', p_active
    ), p_client_request_id
  );
  UPDATE public.request_repairs SET version = version + 1
  WHERE society_id = p_society_id AND id = repair.id;
  RETURN target.id;
END;
$$;

REVOKE ALL ON FUNCTION public.request_repair_triage(
  uuid, uuid, text, text, uuid, timestamptz, uuid, text
), public.request_repair_link_report(
  uuid, uuid, uuid, text, integer, uuid, text
), public.request_repair_unlink_report(
  uuid, uuid, uuid, text, integer, uuid, text
), public.request_repair_invite_participant(
  uuid, uuid, uuid, integer, uuid, text
), public.request_repair_family_permission(
  uuid, uuid, uuid, boolean, integer, uuid, text
) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.request_repair_triage(
  uuid, uuid, text, text, uuid, timestamptz, uuid, text
), public.request_repair_link_report(
  uuid, uuid, uuid, text, integer, uuid, text
), public.request_repair_unlink_report(
  uuid, uuid, uuid, text, integer, uuid, text
), public.request_repair_invite_participant(
  uuid, uuid, uuid, integer, uuid, text
), public.request_repair_family_permission(
  uuid, uuid, uuid, boolean, integer, uuid, text
) TO authenticated;

CREATE POLICY service_request_repair_file_visibility
  ON storage.objects AS RESTRICTIVE FOR SELECT TO authenticated
  USING (
    bucket_id <> 'request-files'
    OR private.is_service_request_file_owner(name)
    OR private.has_role(
      private.file_society_id(name), ARRAY['admin', 'committee']::text[]
    )
    OR (
      private.module_enabled(private.file_society_id(name), 'service_request')
      AND EXISTS (
        SELECT 1
        FROM public.service_request_attachments AS attachment
        JOIN public.service_requests AS request
          ON request.society_id = attachment.society_id
          AND request.id = attachment.request_id
        WHERE attachment.storage_path = name
          AND attachment.society_id = private.file_society_id(name)
          AND private.repair_request_visible(request.society_id, request.id)
      )
    )
  );
