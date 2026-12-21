-- Complete Directory privacy previews, reviews and connected visibility filters.

ALTER TABLE public.directory_protections
  ADD COLUMN review_case_id uuid,
  ADD COLUMN review_assigned_on date,
  ADD COLUMN review_nomination_started_on date;

ALTER TABLE public.directory_protections
  ADD CONSTRAINT directory_protection_review_case_fkey
    FOREIGN KEY (society_id, review_case_id)
    REFERENCES public.privacy_cases (society_id, id) ON DELETE RESTRICT,
  ADD CONSTRAINT directory_protection_review_state_check CHECK (
    review_case_id IS NULL
      AND review_assigned_on IS NULL
      AND review_nomination_started_on IS NULL
    OR review_case_id IS NOT NULL
      AND review_assigned_on IS NULL
      AND review_nomination_started_on IS NOT NULL
    OR review_case_id IS NOT NULL
      AND review_assigned_on IS NOT NULL
      AND review_nomination_started_on IS NULL
  );

CREATE INDEX directory_protection_review_case_idx
  ON public.directory_protections (review_case_id);

ALTER TABLE public.away_visits
  ADD COLUMN privacy_confirmation_required boolean NOT NULL DEFAULT false;

CREATE FUNCTION private.directory_resident_field_visible(
  p_society_id uuid,
  p_unit_id uuid,
  p_membership_id uuid,
  p_field text
) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT CASE
    WHEN NOT private.module_enabled(p_society_id, 'directory') THEN true
    ELSE EXISTS (
      SELECT 1
      FROM public.unit_occupants AS occupant
      JOIN public.memberships AS membership
        ON membership.society_id = occupant.society_id
        AND membership.id = occupant.membership_id
      LEFT JOIN public.directory_preferences AS preference
        ON preference.society_id = occupant.society_id
        AND preference.membership_id = occupant.membership_id
      LEFT JOIN LATERAL (
        SELECT decision.state
        FROM public.owner_residence_decisions AS decision
        WHERE decision.society_id = occupant.society_id
          AND decision.occupant_link_id = occupant.id
        ORDER BY decision.decided_at DESC, decision.id DESC
        LIMIT 1
      ) AS residence ON occupant.relationship = 'owner'
      WHERE occupant.society_id = p_society_id
        AND occupant.unit_id = p_unit_id
        AND occupant.membership_id = p_membership_id
        AND occupant.status = 'active'
        AND membership.status = 'active'
        AND membership.adult_declared_at IS NOT NULL
        AND (
          occupant.relationship <> 'owner'
          OR residence.state = 'resident'
        )
        AND (
          p_field = 'name'
            AND COALESCE(preference.name_visible, true)
          OR p_field = 'unit'
            AND COALESCE(preference.unit_visible, true)
        )
        AND NOT EXISTS (
          SELECT 1
          FROM public.directory_protections AS protection
          WHERE protection.society_id = occupant.society_id
            AND protection.unit_id = occupant.unit_id
            AND protection.membership_id = occupant.membership_id
            AND protection.scope_kind = 'identity'
            AND protection.status <> 'removed'
        )
    )
  END;
$$;
REVOKE ALL ON FUNCTION private.directory_resident_field_visible(
  uuid, uuid, uuid, text
) FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION private.directory_resident_visible(
  p_society_id uuid,
  p_unit_id uuid,
  p_membership_id uuid
) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT private.directory_resident_field_visible(
    p_society_id, p_unit_id, p_membership_id, 'name'
  ) AND private.directory_resident_field_visible(
    p_society_id, p_unit_id, p_membership_id, 'unit'
  );
$$;
REVOKE ALL ON FUNCTION private.directory_resident_visible(uuid, uuid, uuid)
  FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION public.directory_visibility_preview(
  p_society_id uuid,
  p_unit_id uuid
) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  current_unit public.units;
  flat_item jsonb;
  vehicle_items jsonb := '[]'::jsonb;
  protection_items jsonb := '[]'::jsonb;
  fingerprint text;
  stale_occupancy boolean := false;
BEGIN
  SELECT unit.* INTO current_unit
  FROM public.units AS unit
  JOIN public.memberships AS membership
    ON membership.society_id = unit.society_id
    AND membership.user_id = auth.uid()
    AND membership.status = 'active'
  JOIN public.unit_occupants AS occupant
    ON occupant.society_id = unit.society_id
    AND occupant.unit_id = unit.id
    AND occupant.membership_id = membership.id
    AND occupant.status = 'active'
  WHERE unit.society_id = p_society_id
    AND unit.id = p_unit_id
    AND unit.active;
  IF NOT FOUND OR NOT private.module_enabled(p_society_id, 'directory') THEN
    RAISE EXCEPTION 'Neighbour preview is available only for a current linked flat.'
      USING ERRCODE = '42501';
  END IF;
  SELECT value INTO flat_item
  FROM jsonb_array_elements(
    public.directory_flat_list(p_society_id, current_unit.number, 100, 0) -> 'items'
  ) AS item(value)
  WHERE value ->> 'unit_id' = p_unit_id::text
  LIMIT 1;
  IF flat_item IS NULL THEN
    RAISE EXCEPTION 'The neighbour preview changed. Refresh the Directory page.'
      USING ERRCODE = '40001';
  END IF;
  SELECT COALESCE(jsonb_agg(
    jsonb_build_object(
      'registrationNumber', item ->> 'registration_number',
      'vehicleType', item ->> 'vehicle_type'
    ) ORDER BY item ->> 'registration_number', item ->> 'id'
  ), '[]'::jsonb) INTO vehicle_items
  FROM jsonb_array_elements(
    public.directory_vehicle_list(p_society_id, 100, 0) -> 'items'
  ) AS row_item(item)
  WHERE item ->> 'unit_id' = p_unit_id::text;
  SELECT COALESCE(jsonb_agg(
    jsonb_build_object(
      'id', protection.id,
      'scopeKind', protection.scope_kind,
      'reviewOn', protection.review_on,
      'canRestore', protection.review_on <= private.preservation_today(p_society_id) + 30
        AND NOT EXISTS (
          SELECT 1
          FROM public.directory_protection_objections AS objection
          WHERE objection.society_id = protection.society_id
            AND objection.protection_id = protection.id
            AND objection.status = 'pending'
        )
    ) ORDER BY protection.scope_kind, protection.id
  ), '[]'::jsonb) INTO protection_items
  FROM public.directory_protections AS protection
  JOIN public.memberships AS membership
    ON membership.society_id = protection.society_id
    AND membership.id = protection.membership_id
  WHERE protection.society_id = p_society_id
    AND protection.unit_id = p_unit_id
    AND protection.status = 'protected'
    AND membership.user_id = auth.uid()
    AND membership.status = 'active';
  SELECT EXISTS (
    SELECT 1
    FROM public.directory_occupancy_confirmations AS confirmation
    WHERE confirmation.society_id = p_society_id
      AND confirmation.unit_id = p_unit_id
      AND confirmation.expires_on < private.preservation_today(p_society_id)
      AND confirmation.id = (
        SELECT latest.id
        FROM public.directory_occupancy_confirmations AS latest
        WHERE latest.society_id = confirmation.society_id
          AND latest.unit_id = confirmation.unit_id
        ORDER BY latest.created_at DESC, latest.id DESC
        LIMIT 1
      )
  ) INTO stale_occupancy;
  fingerprint := md5(jsonb_build_object(
    'date', private.preservation_today(p_society_id),
    'flat', flat_item,
    'vehicles', vehicle_items,
    'protections', protection_items,
    'staleOccupancy', stale_occupancy
  )::text);
  RETURN jsonb_build_object(
    'unitId', current_unit.id,
    'unitNumber', current_unit.number,
    'flat', flat_item,
    'contacts', 'Not shared',
    'vehicles', vehicle_items,
    'protections', protection_items,
    'occupancyStale', stale_occupancy,
    'fingerprint', fingerprint
  );
END;
$$;
REVOKE ALL ON FUNCTION public.directory_visibility_preview(uuid, uuid)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.directory_visibility_preview(uuid, uuid)
  TO authenticated;

CREATE FUNCTION public.directory_visibility_restore(
  p_society_id uuid,
  p_unit_id uuid,
  p_protection_ids uuid[],
  p_preview_fingerprint text,
  p_client_request_id uuid,
  p_request_id text
) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  current_preview jsonb;
  protection public.directory_protections;
  event_case uuid;
  selected_count integer;
BEGIN
  IF cardinality(p_protection_ids) IS NULL
    OR cardinality(p_protection_ids) NOT BETWEEN 1 AND 10
    OR cardinality(
      ARRAY(SELECT DISTINCT unnest(p_protection_ids))
    ) IS DISTINCT FROM cardinality(p_protection_ids)
  THEN
    RAISE EXCEPTION 'Select at least one visible field to restore.'
      USING ERRCODE = '22023';
  END IF;
  IF (
    SELECT count(DISTINCT detail ->> 'protectionId')
    FROM public.privacy_case_events
    WHERE society_id = p_society_id
      AND actor_id = auth.uid()
      AND detail ->> 'clientRequestId' = p_client_request_id::text
      AND detail ->> 'kind' = 'directory_restore'
  ) = cardinality(ARRAY(SELECT DISTINCT unnest(p_protection_ids))) THEN
    RETURN;
  END IF;
  current_preview := public.directory_visibility_preview(
    p_society_id, p_unit_id
  );
  IF current_preview ->> 'fingerprint' IS DISTINCT FROM p_preview_fingerprint THEN
    RAISE EXCEPTION 'The neighbour preview changed. Refresh it before restoring fields.'
      USING ERRCODE = '40001';
  END IF;
  SELECT count(*) INTO selected_count
  FROM public.directory_protections AS selected
  JOIN public.memberships AS membership
    ON membership.society_id = selected.society_id
    AND membership.id = selected.membership_id
  WHERE selected.society_id = p_society_id
    AND selected.unit_id = p_unit_id
    AND selected.id = ANY(p_protection_ids)
    AND selected.status = 'protected'
    AND selected.review_on <= private.preservation_today(p_society_id) + 30
    AND membership.user_id = auth.uid()
    AND membership.status = 'active';
  IF selected_count IS DISTINCT FROM cardinality(
    ARRAY(SELECT DISTINCT unnest(p_protection_ids))
  ) OR EXISTS (
    SELECT 1
    FROM public.directory_protection_objections AS objection
    WHERE objection.society_id = p_society_id
      AND objection.protection_id = ANY(p_protection_ids)
      AND objection.status = 'pending'
  ) THEN
    RAISE EXCEPTION 'One selected protection changed or still has a private objection.'
      USING ERRCODE = '40001';
  END IF;
  FOR protection IN
    SELECT *
    FROM public.directory_protections
    WHERE society_id = p_society_id
      AND id = ANY(p_protection_ids)
    ORDER BY id
    FOR UPDATE
  LOOP
    event_case := COALESCE(protection.review_case_id, protection.case_id);
    IF event_case IS NOT NULL THEN
      UPDATE public.privacy_cases
      SET
        status = 'resolved',
        close_outcome = 'withdrawn',
        closed_at = clock_timestamp(),
        narrative_expires_on = private.preservation_today(p_society_id) + 30,
        version = version + 1,
        updated_at = clock_timestamp(),
        updated_by = auth.uid()
      WHERE society_id = p_society_id
        AND id = event_case
        AND status IN ('submitted', 'reviewing', 'awaiting_nominee');
      UPDATE public.privacy_case_nominations
      SET
        status = 'revoked',
        closed_at = clock_timestamp(),
        version = version + 1
      WHERE society_id = p_society_id
        AND case_id = event_case
        AND status IN ('invited', 'accepted');
      INSERT INTO public.privacy_case_events (
        society_id, case_id, event_kind, actor_id, actor_role, detail, request_id
      ) VALUES (
        p_society_id, event_case, 'withdrawn', auth.uid(), 'resident',
        jsonb_build_object(
          'kind', 'directory_restore',
          'clientRequestId', p_client_request_id,
          'protectionId', protection.id,
          'scopeKind', protection.scope_kind
        ),
        'directory-restore:' || p_client_request_id::text || ':' || protection.id::text
      )
      ON CONFLICT (society_id, actor_id, request_id) DO NOTHING;
    END IF;
    UPDATE public.directory_protections
    SET
      status = 'removed',
      removed_at = clock_timestamp(),
      review_case_id = NULL,
      review_assigned_on = NULL,
      review_nomination_started_on = NULL,
      version = version + 1
    WHERE society_id = p_society_id AND id = protection.id;
    INSERT INTO public.audit_logs (
      society_id, actor_id, actor_role, action, entity_type, entity_id,
      "after", request_id
    ) VALUES (
      p_society_id, auth.uid(), 'resident',
      'directory.protection.restore', 'directory_protection', protection.id::text,
      jsonb_build_object(
        'unitId', p_unit_id,
        'scopeKind', protection.scope_kind,
        'clientRequestId', p_client_request_id
      ),
      'directory-restore:' || p_client_request_id::text || ':' || protection.id::text
    );
  END LOOP;
END;
$$;
REVOKE ALL ON FUNCTION public.directory_visibility_restore(
  uuid, uuid, uuid[], text, uuid, text
) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.directory_visibility_restore(
  uuid, uuid, uuid[], text, uuid, text
) TO authenticated;

CREATE OR REPLACE FUNCTION private.privacy_case_access(
  p_society_id uuid,
  p_case_id uuid
) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.privacy_cases AS privacy_case
    WHERE privacy_case.society_id = p_society_id
      AND privacy_case.id = p_case_id
      AND (
        privacy_case.requester_id = auth.uid()
        OR privacy_case.case_kind <> 'directory_protection'
          AND private.has_role(p_society_id, ARRAY['admin', 'committee']::text[])
          AND (
            privacy_case.assigned_reviewer_id IS NULL
            OR privacy_case.assigned_reviewer_id = auth.uid()
          )
        OR privacy_case.case_kind = 'directory_protection'
          AND (
            private.has_role(p_society_id, ARRAY['admin']::text[])
              AND (
                privacy_case.assigned_reviewer_id IS NULL
                OR privacy_case.assigned_reviewer_id = auth.uid()
              )
            OR privacy_case.assigned_reviewer_id = auth.uid()
              AND EXISTS (
                SELECT 1
                FROM public.memberships AS reviewer
                WHERE reviewer.society_id = privacy_case.society_id
                  AND reviewer.user_id = auth.uid()
                  AND reviewer.status = 'active'
                  AND (
                    'admin' = ANY(reviewer.roles)
                    OR 'committee' = ANY(reviewer.roles)
                  )
              )
            OR EXISTS (
              SELECT 1
              FROM public.privacy_case_nominations AS nomination
              JOIN public.memberships AS membership
                ON membership.society_id = nomination.society_id
                AND membership.id = nomination.nominee_membership_id
              WHERE nomination.society_id = privacy_case.society_id
                AND nomination.case_id = privacy_case.id
                AND nomination.nominee_id = auth.uid()
                AND nomination.status = 'accepted'
                AND membership.status = 'active'
                AND 'committee' = ANY(membership.roles)
            )
          )
      )
  );
$$;

CREATE OR REPLACE FUNCTION public.privacy_case_nomination_respond(
  p_society_id uuid,
  p_nomination_id uuid,
  p_accept boolean,
  p_expected_version integer,
  p_request_id text
) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  nomination public.privacy_case_nominations;
BEGIN
  SELECT * INTO nomination
  FROM public.privacy_case_nominations
  WHERE society_id = p_society_id
    AND id = p_nomination_id
    AND nominee_id = auth.uid()
    AND status = 'invited'
  FOR UPDATE;
  IF NOT FOUND OR nomination.version IS DISTINCT FROM p_expected_version
    OR NOT EXISTS (
      SELECT 1
      FROM public.memberships AS membership
      JOIN public.privacy_cases AS privacy_case
        ON privacy_case.society_id = membership.society_id
        AND privacy_case.id = nomination.case_id
      WHERE membership.society_id = p_society_id
        AND membership.id = nomination.nominee_membership_id
        AND membership.status = 'active'
        AND 'committee' = ANY(membership.roles)
        AND privacy_case.case_kind = 'directory_protection'
        AND privacy_case.status = 'awaiting_nominee'
    )
  THEN
    RAISE EXCEPTION 'Nomination changed or the committee role is no longer active.'
      USING ERRCODE = '42501';
  END IF;
  UPDATE public.privacy_case_nominations
  SET
    status = CASE WHEN p_accept THEN 'accepted' ELSE 'withdrawn' END,
    accepted_at = CASE WHEN p_accept THEN clock_timestamp() END,
    closed_at = CASE WHEN NOT p_accept THEN clock_timestamp() END,
    version = version + 1
  WHERE society_id = p_society_id AND id = p_nomination_id;
  UPDATE public.privacy_cases
  SET
    status = CASE WHEN p_accept THEN 'reviewing' ELSE 'awaiting_nominee' END,
    assigned_reviewer_id = CASE WHEN p_accept THEN auth.uid() END,
    version = version + 1,
    updated_at = clock_timestamp(),
    updated_by = auth.uid()
  WHERE society_id = p_society_id AND id = nomination.case_id;
  IF p_accept THEN
    UPDATE public.directory_protections
    SET
      review_assigned_on = private.preservation_today(p_society_id),
      review_nomination_started_on = NULL,
      version = version + 1
    WHERE society_id = p_society_id
      AND (case_id = nomination.case_id OR review_case_id = nomination.case_id)
      AND status <> 'removed';
  END IF;
  INSERT INTO public.privacy_case_events (
    society_id, case_id, event_kind, actor_id, actor_role, detail, request_id
  ) VALUES (
    p_society_id, nomination.case_id,
    CASE WHEN p_accept THEN 'nomination_accepted' ELSE 'nomination_replaced' END,
    auth.uid(), 'committee', jsonb_build_object('accepted', p_accept), p_request_id
  );
END;
$$;
REVOKE ALL ON FUNCTION public.privacy_case_nomination_respond(
  uuid, uuid, boolean, integer, text
) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.privacy_case_nomination_respond(
  uuid, uuid, boolean, integer, text
) TO authenticated;

CREATE OR REPLACE FUNCTION public.privacy_case_nominate(
  p_society_id uuid,
  p_case_id uuid,
  p_nominee_membership_id uuid,
  p_client_request_id uuid,
  p_request_id text
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  privacy_case public.privacy_cases;
  membership public.memberships;
  result_id uuid;
BEGIN
  SELECT * INTO privacy_case
  FROM public.privacy_cases
  WHERE society_id = p_society_id
    AND id = p_case_id
    AND requester_id = auth.uid()
    AND case_kind = 'directory_protection'
    AND status = 'awaiting_nominee'
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Only an active conflicted Directory review may be nominated.'
      USING ERRCODE = '42501';
  END IF;
  SELECT * INTO membership
  FROM public.memberships
  WHERE society_id = p_society_id
    AND id = p_nominee_membership_id
    AND status = 'active'
    AND 'committee' = ANY(roles)
  FOR KEY SHARE;
  IF NOT FOUND OR membership.user_id = privacy_case.requester_id THEN
    RAISE EXCEPTION 'Choose a current non-conflicted committee nominee.'
      USING ERRCODE = '42501';
  END IF;
  INSERT INTO public.privacy_case_nominations (
    society_id, case_id, nominee_membership_id, nominee_id, status,
    client_request_id, created_by
  ) VALUES (
    p_society_id, p_case_id, membership.id, membership.user_id, 'invited',
    p_client_request_id, auth.uid()
  )
  RETURNING id INTO result_id;
  INSERT INTO public.privacy_case_events (
    society_id, case_id, event_kind, actor_id, actor_role, detail, request_id
  ) VALUES (
    p_society_id, p_case_id, 'nomination_opened', auth.uid(), 'resident',
    jsonb_build_object('nominee_id', membership.user_id), p_request_id
  );
  RETURN result_id;
END;
$$;
REVOKE ALL ON FUNCTION public.privacy_case_nominate(
  uuid, uuid, uuid, uuid, text
) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.privacy_case_nominate(
  uuid, uuid, uuid, uuid, text
) TO authenticated;

CREATE OR REPLACE FUNCTION public.privacy_case_decide(
  p_society_id uuid,
  p_case_id uuid,
  p_outcome text,
  p_resolution text,
  p_expected_version integer,
  p_request_id text
) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  privacy_case public.privacy_cases;
  actor_authorised boolean := false;
  today date := private.preservation_today(p_society_id);
BEGIN
  SELECT * INTO privacy_case
  FROM public.privacy_cases
  WHERE society_id = p_society_id AND id = p_case_id
  FOR UPDATE;
  SELECT (
    privacy_case.assigned_reviewer_id = auth.uid()
    AND (
      EXISTS (
        SELECT 1
        FROM public.memberships AS membership
        WHERE membership.society_id = p_society_id
          AND membership.user_id = auth.uid()
          AND membership.status = 'active'
          AND 'admin' = ANY(membership.roles)
      )
      OR privacy_case.case_kind = 'directory_protection'
        AND EXISTS (
          SELECT 1
          FROM public.privacy_case_nominations AS nomination
          JOIN public.memberships AS membership
            ON membership.society_id = nomination.society_id
            AND membership.id = nomination.nominee_membership_id
          WHERE nomination.society_id = p_society_id
            AND nomination.case_id = privacy_case.id
            AND nomination.nominee_id = auth.uid()
            AND nomination.status = 'accepted'
            AND membership.status = 'active'
            AND 'committee' = ANY(membership.roles)
        )
    )
    OR privacy_case.assigned_reviewer_id IS NULL
      AND private.has_role(p_society_id, ARRAY['admin']::text[])
      AND privacy_case.requester_id <> auth.uid()
  ) INTO actor_authorised;
  IF privacy_case.id IS NULL
    OR privacy_case.status NOT IN ('submitted', 'reviewing')
    OR privacy_case.version IS DISTINCT FROM p_expected_version
    OR NOT actor_authorised
    OR char_length(btrim(COALESCE(p_resolution, ''))) < 3
    OR privacy_case.case_kind = 'directory_protection'
      AND p_outcome NOT IN ('approved', 'partially_approved', 'refused')
  THEN
    RAISE EXCEPTION 'Privacy case reviewer authority changed.'
      USING ERRCODE = '42501';
  END IF;
  UPDATE public.privacy_cases
  SET
    status = 'resolved',
    close_outcome = p_outcome,
    closed_at = clock_timestamp(),
    narrative_expires_on = today + 30,
    version = version + 1,
    updated_at = clock_timestamp(),
    updated_by = auth.uid()
  WHERE society_id = p_society_id AND id = p_case_id;
  INSERT INTO public.privacy_case_events (
    society_id, case_id, event_kind, actor_id, actor_role, detail, request_id
  ) VALUES (
    p_society_id, p_case_id, 'decision', auth.uid(),
    CASE WHEN private.has_role(p_society_id, ARRAY['admin']::text[])
      THEN 'admin' ELSE 'committee' END,
    jsonb_build_object(
      'outcome', p_outcome,
      'resolution', btrim(p_resolution)
    ),
    p_request_id
  );
  UPDATE public.privacy_case_nominations
  SET status = 'revoked', closed_at = clock_timestamp(), version = version + 1
  WHERE society_id = p_society_id
    AND case_id = p_case_id
    AND status IN ('invited', 'accepted');
END;
$$;
REVOKE ALL ON FUNCTION public.privacy_case_decide(
  uuid, uuid, text, text, integer, text
) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.privacy_case_decide(
  uuid, uuid, text, text, integer, text
) TO authenticated;

CREATE OR REPLACE FUNCTION private.directory_privacy_case_decided()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  protection public.directory_protections;
  objection public.directory_protection_objections;
BEGIN
  IF NEW.case_kind <> 'directory_protection'
    OR OLD.status IS NOT DISTINCT FROM NEW.status
    OR NEW.status <> 'resolved'
  THEN
    RETURN NEW;
  END IF;
  SELECT * INTO objection
  FROM public.directory_protection_objections
  WHERE society_id = NEW.society_id AND case_id = NEW.id
  ORDER BY created_at DESC, id DESC
  LIMIT 1;
  IF objection.id IS NOT NULL THEN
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
  UPDATE public.directory_protections
  SET
    status = CASE
      WHEN NEW.close_outcome = 'refused' THEN 'removal_pending'
      ELSE 'protected'
    END,
    review_on = CASE NEW.close_outcome
      WHEN 'approved' THEN private.preservation_today(NEW.society_id) + 365
      WHEN 'partially_approved' THEN private.preservation_today(NEW.society_id) + 90
      ELSE review_on
    END,
    removal_on = CASE
      WHEN NEW.close_outcome = 'refused'
        THEN private.preservation_today(NEW.society_id) + 7
    END,
    removed_at = NULL,
    review_case_id = NULL,
    review_assigned_on = NULL,
    review_nomination_started_on = NULL,
    version = version + 1
  WHERE society_id = NEW.society_id
    AND status <> 'removed'
    AND (
      case_id = NEW.id
      OR review_case_id = NEW.id
      OR objection.id IS NOT NULL AND id = objection.protection_id
    );
  PERFORM private.create_notification(
    NEW.society_id, NEW.requester_id, 'directory_protection_decision',
    'Directory privacy review updated',
    'Open Directory privacy help to review the private outcome and any notice period.',
    'directory_privacy_case', NEW.id, NEW.id::text
  );
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.directory_protection_request(
  p_society_id uuid,
  p_unit_id uuid,
  p_scope_kind text,
  p_subject_type text,
  p_vehicle_id uuid,
  p_reason_category text,
  p_client_request_id uuid,
  p_request_id text
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  active_membership public.memberships;
  privacy_case_id uuid;
  result_id uuid;
BEGIN
  SELECT membership.* INTO active_membership
  FROM public.memberships AS membership
  WHERE membership.society_id = p_society_id
    AND membership.user_id = auth.uid()
    AND membership.status = 'active'
    AND EXISTS (
      SELECT 1
      FROM public.unit_occupants AS occupant
      WHERE occupant.society_id = p_society_id
        AND occupant.unit_id = p_unit_id
        AND occupant.membership_id = membership.id
        AND occupant.status = 'active'
    );
  IF NOT FOUND
    OR p_scope_kind NOT IN ('identity', 'relationship', 'vehicle')
    OR p_subject_type NOT IN ('identity', 'relationship', 'vehicle')
    OR p_scope_kind = 'vehicle' AND NOT EXISTS (
      SELECT 1
      FROM public.directory_vehicles AS vehicle
      WHERE vehicle.society_id = p_society_id
        AND vehicle.id = p_vehicle_id
        AND vehicle.unit_id = p_unit_id
        AND vehicle.membership_id = active_membership.id
    )
  THEN
    RAISE EXCEPTION 'Choose one active household link and protected scope.'
      USING ERRCODE = '42501';
  END IF;
  SELECT id INTO result_id
  FROM public.directory_protections
  WHERE society_id = p_society_id
    AND unit_id = p_unit_id
    AND membership_id = active_membership.id
    AND scope_kind = p_scope_kind
    AND vehicle_id IS NOT DISTINCT FROM p_vehicle_id
    AND status <> 'removed';
  IF result_id IS NOT NULL THEN
    RETURN result_id;
  END IF;
  privacy_case_id := public.privacy_case_open(
    p_society_id,
    'directory_protection',
    p_subject_type,
    p_reason_category,
    NULL,
    jsonb_build_object(
      'unitId', p_unit_id,
      'scopeKind', p_scope_kind,
      'vehicleId', p_vehicle_id
    ),
    p_client_request_id,
    p_request_id
  );
  INSERT INTO public.directory_protections (
    society_id, unit_id, membership_id, vehicle_id, scope_kind,
    case_id, client_request_id, request_id
  ) VALUES (
    p_society_id, p_unit_id, active_membership.id, p_vehicle_id, p_scope_kind,
    privacy_case_id, p_client_request_id, p_request_id
  )
  RETURNING id INTO result_id;
  RETURN result_id;
END;
$$;
REVOKE ALL ON FUNCTION public.directory_protection_request(
  uuid, uuid, text, text, uuid, text, uuid, text
) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.directory_protection_request(
  uuid, uuid, text, text, uuid, text, uuid, text
) TO authenticated;

CREATE OR REPLACE FUNCTION private.directory_protection_review_scope()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  case_requester_id uuid;
  reviewer_id uuid;
BEGIN
  IF NEW.request_id LIKE 'directory-move:%' THEN
    RETURN NEW;
  END IF;
  SELECT privacy_case.requester_id INTO case_requester_id
  FROM public.privacy_cases AS privacy_case
  WHERE privacy_case.society_id = NEW.society_id
    AND privacy_case.id = NEW.case_id;
  SELECT membership.user_id INTO reviewer_id
  FROM public.memberships AS membership
  WHERE membership.society_id = NEW.society_id
    AND membership.status = 'active'
    AND 'admin' = ANY(membership.roles)
    AND membership.user_id IS NOT NULL
    AND membership.user_id <> case_requester_id
  ORDER BY membership.id
  LIMIT 1;
  IF reviewer_id IS NULL THEN
    UPDATE public.privacy_cases
    SET
      status = 'awaiting_nominee',
      assigned_reviewer_id = NULL,
      version = version + 1,
      updated_at = clock_timestamp(),
      updated_by = case_requester_id
    WHERE society_id = NEW.society_id AND id = NEW.case_id;
    UPDATE public.directory_protections
    SET
      review_case_id = NEW.case_id,
      review_nomination_started_on = private.preservation_today(NEW.society_id),
      review_assigned_on = NULL,
      version = version + 1
    WHERE society_id = NEW.society_id AND id = NEW.id;
    INSERT INTO public.privacy_case_events (
      society_id, case_id, event_kind, actor_id, actor_role, detail, request_id
    ) VALUES (
      NEW.society_id, NEW.case_id, 'nomination_opened',
      case_requester_id, 'resident',
      jsonb_build_object('kind', 'conflicted_initial_review'),
      NEW.request_id || ':nomination'
    );
    PERFORM private.create_notification(
      NEW.society_id, case_requester_id, 'directory_reviewer_nomination',
      'Choose a private Directory reviewer',
      'The society has no eligible unconflicted admin. Nominate one active committee member for this case only.',
      'directory_privacy_case', NEW.case_id, NEW.request_id
    );
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION private.directory_protection_review_scope()
  FROM PUBLIC, anon, authenticated, service_role;
DROP TRIGGER IF EXISTS directory_protection_review_scope
  ON public.directory_protections;
CREATE TRIGGER directory_protection_review_scope
  AFTER INSERT ON public.directory_protections
  FOR EACH ROW EXECUTE FUNCTION private.directory_protection_review_scope();

CREATE OR REPLACE FUNCTION private.directory_protection_carry_move()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  INSERT INTO public.directory_protections (
    society_id, unit_id, membership_id, vehicle_id, scope_kind, case_id,
    review_case_id, review_assigned_on, review_nomination_started_on,
    status, protected_at, review_on, removal_on, removed_at, version,
    client_request_id, request_id
  )
  SELECT
    protection.society_id, NEW.unit_id, protection.membership_id,
    protection.vehicle_id, protection.scope_kind, protection.case_id,
    protection.review_case_id, protection.review_assigned_on,
    protection.review_nomination_started_on, protection.status,
    protection.protected_at, protection.review_on, protection.removal_on,
    protection.removed_at, protection.version,
    protection.client_request_id, 'directory-move:' || NEW.id::text
  FROM public.directory_protections AS protection
  JOIN public.unit_occupants AS previous_link
    ON previous_link.society_id = protection.society_id
    AND previous_link.unit_id = protection.unit_id
    AND previous_link.membership_id = protection.membership_id
  WHERE protection.society_id = NEW.society_id
    AND protection.membership_id = NEW.membership_id
    AND protection.scope_kind IN ('identity', 'relationship')
    AND protection.status <> 'removed'
    AND previous_link.status = 'ended'
    AND previous_link.ended_at IS NOT NULL
  ON CONFLICT DO NOTHING;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.directory_protection_renew(
  p_society_id uuid,
  p_protection_id uuid,
  p_expected_version integer,
  p_request_id text
) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  protection public.directory_protections;
BEGIN
  SELECT directory_protections.* INTO protection
  FROM public.directory_protections AS directory_protections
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
    OR protection.review_on > private.preservation_today(p_society_id) + 30
  THEN
    RAISE EXCEPTION 'Annual Directory review is not due or changed.'
      USING ERRCODE = '40001';
  END IF;
  IF protection.review_case_id IS NOT NULL THEN
    UPDATE public.privacy_cases
    SET
      status = 'resolved',
      close_outcome = 'approved',
      closed_at = clock_timestamp(),
      narrative_expires_on = private.preservation_today(p_society_id) + 30,
      version = version + 1,
      updated_at = clock_timestamp(),
      updated_by = auth.uid()
    WHERE society_id = p_society_id
      AND id = protection.review_case_id
      AND status IN ('submitted', 'reviewing', 'awaiting_nominee');
  ELSE
    UPDATE public.directory_protections
    SET review_on = private.preservation_today(p_society_id) + 365,
      version = version + 1
    WHERE society_id = p_society_id AND id = p_protection_id;
  END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.directory_protection_renew(
  uuid, uuid, integer, text
) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.directory_protection_renew(
  uuid, uuid, integer, text
) TO authenticated;

CREATE OR REPLACE FUNCTION public.directory_protection_review(
  p_society_id uuid,
  p_protection_id uuid,
  p_keep boolean,
  p_expected_version integer,
  p_request_id text
) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  protection public.directory_protections;
  privacy_case public.privacy_cases;
  owner_id uuid;
BEGIN
  PERFORM private.require_active_society_admin(p_society_id);
  SELECT * INTO protection
  FROM public.directory_protections
  WHERE society_id = p_society_id AND id = p_protection_id
  FOR UPDATE;
  SELECT membership.user_id INTO owner_id
  FROM public.memberships AS membership
  WHERE membership.society_id = p_society_id
    AND membership.id = protection.membership_id;
  IF NOT FOUND OR protection.version IS DISTINCT FROM p_expected_version
    OR owner_id = auth.uid()
    OR EXISTS (
      SELECT 1
      FROM public.directory_protection_objections AS objection
      WHERE objection.society_id = p_society_id
        AND objection.protection_id = p_protection_id
        AND objection.status = 'pending'
    )
  THEN
    RAISE EXCEPTION 'Protection changed, is conflicted or has a pending objection.'
      USING ERRCODE = '40001';
  END IF;
  SELECT * INTO privacy_case
  FROM public.privacy_cases
  WHERE society_id = p_society_id
    AND id = COALESCE(protection.review_case_id, protection.case_id)
    AND status IN ('submitted', 'reviewing', 'awaiting_nominee');
  IF privacy_case.id IS NOT NULL AND (
    privacy_case.assigned_reviewer_id IS NOT NULL
      AND privacy_case.assigned_reviewer_id <> auth.uid()
    OR privacy_case.status = 'awaiting_nominee'
  ) THEN
    RAISE EXCEPTION 'The private reviewer authority changed.'
      USING ERRCODE = '42501';
  END IF;
  IF privacy_case.id IS NOT NULL THEN
    UPDATE public.privacy_cases
    SET
      status = 'resolved',
      close_outcome = CASE WHEN p_keep THEN 'approved' ELSE 'refused' END,
      closed_at = clock_timestamp(),
      narrative_expires_on = private.preservation_today(p_society_id) + 30,
      version = version + 1,
      updated_at = clock_timestamp(),
      updated_by = auth.uid()
    WHERE society_id = p_society_id AND id = privacy_case.id;
    INSERT INTO public.privacy_case_events (
      society_id, case_id, event_kind, actor_id, actor_role, detail, request_id
    ) VALUES (
      p_society_id, privacy_case.id, 'decision', auth.uid(), 'admin',
      jsonb_build_object(
        'outcome', CASE WHEN p_keep THEN 'approved' ELSE 'refused' END,
        'resolution', 'Directory protection reviewed by an eligible admin.'
      ),
      p_request_id
    );
  ELSE
    UPDATE public.directory_protections
    SET
      status = CASE WHEN p_keep THEN 'protected' ELSE 'removal_pending' END,
      review_on = CASE
        WHEN p_keep THEN private.preservation_today(p_society_id) + 365
        ELSE review_on
      END,
      removal_on = CASE
        WHEN p_keep THEN NULL
        ELSE private.preservation_today(p_society_id) + 7
      END,
      version = version + 1
    WHERE society_id = p_society_id AND id = p_protection_id;
    PERFORM private.create_notification(
      p_society_id, owner_id, 'directory_protection_review',
      'Directory privacy review completed',
      CASE WHEN p_keep
        THEN 'The protection remains for another year.'
        ELSE 'Removal is scheduled after the seven-day notice period.'
      END,
      'directory_privacy_case', protection.case_id, p_request_id
    );
  END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.directory_protection_review(
  uuid, uuid, boolean, integer, text
) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.directory_protection_review(
  uuid, uuid, boolean, integer, text
) TO authenticated;

CREATE OR REPLACE FUNCTION public.directory_followups_run(
  p_society_id uuid,
  p_period_key date,
  p_request_id text
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  protection public.directory_protections;
  privacy_case public.privacy_cases;
  admin_membership public.memberships;
  reviewer_id uuid;
  owner_user_id uuid;
  event_id uuid;
  annual_case_id uuid;
  work_row record;
  reminders integer := 0;
  assignments integer := 0;
  escalations integer := 0;
  removals integer := 0;
  rollout_memberships uuid[] := '{}'::uuid[];
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'Service role is required.' USING ERRCODE = '42501';
  END IF;

  FOR work_row IN
    SELECT current_protection.*, owner_membership.user_id AS owner_user_id
    FROM public.directory_protections AS current_protection
    JOIN public.memberships AS owner_membership
      ON owner_membership.society_id = current_protection.society_id
      AND owner_membership.id = current_protection.membership_id
    WHERE current_protection.society_id = p_society_id
      AND current_protection.status = 'protected'
      AND current_protection.review_case_id IS NULL
      AND owner_membership.status = 'active'
      AND (
        current_protection.review_on - 30 <= p_period_key
        OR current_protection.review_on <= p_period_key
      )
    ORDER BY current_protection.review_on, current_protection.id
  LOOP
    owner_user_id := work_row.owner_user_id;
    IF work_row.review_on - 30 <= p_period_key THEN
      INSERT INTO public.privacy_case_events (
        society_id, case_id, event_kind, actor_id, actor_role, detail, request_id
      ) VALUES (
        p_society_id, work_row.case_id, 'correction',
        owner_user_id, 'resident',
        jsonb_build_object(
          'kind', 'directory_review_reminder_day_1',
          'reviewOn', work_row.review_on,
          'protectionId', work_row.id
        ),
        'directory-review-day-1:' || work_row.id::text || ':' || work_row.review_on::text
      )
      ON CONFLICT (society_id, actor_id, request_id) DO NOTHING
      RETURNING id INTO event_id;
      IF event_id IS NOT NULL THEN
        reminders := reminders + 1;
        PERFORM private.create_notification(
          p_society_id, owner_user_id, 'directory_protection_review_due',
          'Review your Directory privacy setting',
          'Choose whether to keep the protection, request more help or preview restoration.',
          'directory_privacy_case', work_row.case_id,
          p_request_id || ':day-1:' || work_row.id::text
        );
      END IF;
    END IF;
    IF work_row.review_on - 16 <= p_period_key THEN
      event_id := NULL;
      INSERT INTO public.privacy_case_events (
        society_id, case_id, event_kind, actor_id, actor_role, detail, request_id
      ) VALUES (
        p_society_id, work_row.case_id, 'correction',
        owner_user_id, 'resident',
        jsonb_build_object(
          'kind', 'directory_review_reminder_day_14',
          'reviewOn', work_row.review_on,
          'protectionId', work_row.id
        ),
        'directory-review-day-14:' || work_row.id::text || ':' || work_row.review_on::text
      )
      ON CONFLICT (society_id, actor_id, request_id) DO NOTHING
      RETURNING id INTO event_id;
      IF event_id IS NOT NULL THEN
        reminders := reminders + 1;
        PERFORM private.create_notification(
          p_society_id, owner_user_id, 'directory_protection_review_due',
          'Directory privacy review needs a choice',
          'Final reminder: keep the current scope, ask for more protection or restore selected fields.',
          'directory_privacy_case', work_row.case_id,
          p_request_id || ':day-14:' || work_row.id::text
        );
      END IF;
    END IF;
  END LOOP;

  FOR protection IN
    SELECT *
    FROM public.directory_protections
    WHERE society_id = p_society_id
      AND status = 'protected'
      AND review_case_id IS NULL
      AND review_on <= p_period_key
    ORDER BY review_on, id
    FOR UPDATE
  LOOP
    SELECT membership.user_id INTO owner_user_id
    FROM public.memberships AS membership
    WHERE membership.society_id = p_society_id
      AND membership.id = protection.membership_id
      AND membership.status = 'active';
    IF owner_user_id IS NULL THEN
      CONTINUE;
    END IF;
    SELECT membership.user_id INTO reviewer_id
    FROM public.memberships AS membership
    WHERE membership.society_id = p_society_id
      AND membership.status = 'active'
      AND 'admin' = ANY(membership.roles)
      AND membership.user_id IS NOT NULL
      AND membership.user_id <> owner_user_id
    ORDER BY membership.id
    LIMIT 1;
    SELECT * INTO privacy_case
    FROM public.privacy_cases
    WHERE society_id = p_society_id
      AND id = protection.case_id
      AND status IN ('submitted', 'reviewing', 'awaiting_nominee');
    IF NOT FOUND THEN
      annual_case_id := extensions.gen_random_uuid();
      INSERT INTO public.privacy_cases (
        id, society_id, requester_id, case_kind, subject_type,
        reason_category, narrative, status, requested_scope,
        assigned_reviewer_id, client_request_id, created_by, updated_by
      ) VALUES (
        annual_case_id, p_society_id, owner_user_id,
        'directory_protection', protection.scope_kind,
        'privacy', NULL,
        CASE WHEN reviewer_id IS NULL THEN 'awaiting_nominee' ELSE 'reviewing' END,
        jsonb_build_object(
          'kind', 'annual_review',
          'protectionId', protection.id,
          'scopeKind', protection.scope_kind,
          'reviewOn', protection.review_on
        ),
        reviewer_id, extensions.gen_random_uuid(), owner_user_id, owner_user_id
      );
    ELSE
      annual_case_id := privacy_case.id;
      UPDATE public.privacy_cases
      SET
        status = CASE WHEN reviewer_id IS NULL THEN 'awaiting_nominee' ELSE 'reviewing' END,
        assigned_reviewer_id = reviewer_id,
        version = version + 1,
        updated_at = clock_timestamp(),
        updated_by = owner_user_id
      WHERE society_id = p_society_id AND id = annual_case_id;
    END IF;
    UPDATE public.directory_protections
    SET
      review_case_id = annual_case_id,
      review_assigned_on = CASE WHEN reviewer_id IS NULL THEN NULL ELSE p_period_key END,
      review_nomination_started_on = CASE WHEN reviewer_id IS NULL THEN p_period_key END,
      version = version + 1
    WHERE society_id = p_society_id AND id = protection.id;
    INSERT INTO public.privacy_case_events (
      society_id, case_id, event_kind, actor_id, actor_role, detail, request_id
    ) VALUES (
      p_society_id, annual_case_id,
      CASE WHEN reviewer_id IS NULL THEN 'nomination_opened' ELSE 'assigned' END,
      COALESCE(reviewer_id, owner_user_id),
      CASE WHEN reviewer_id IS NULL THEN 'resident' ELSE 'admin' END,
      jsonb_build_object(
        'kind', 'directory_annual_review',
        'protectionId', protection.id,
        'reviewOn', protection.review_on,
        'assignedReviewerId', reviewer_id
      ),
      'directory-review-assignment:' || protection.id::text || ':' || protection.review_on::text
    );
    assignments := assignments + 1;
    PERFORM private.create_notification(
      p_society_id,
      COALESCE(reviewer_id, owner_user_id),
      CASE WHEN reviewer_id IS NULL
        THEN 'directory_reviewer_nomination'
        ELSE 'directory_protection_review'
      END,
      CASE WHEN reviewer_id IS NULL
        THEN 'Choose a private Directory reviewer'
        ELSE 'Review a Directory protection'
      END,
      CASE WHEN reviewer_id IS NULL
        THEN 'No unconflicted admin is eligible. Nominate one active committee member for this case only.'
        ELSE 'Review the protected scope privately; silence never removes the protection.'
      END,
      'directory_privacy_case', annual_case_id,
      p_request_id || ':assignment:' || protection.id::text
    );
  END LOOP;

  FOR work_row IN
    SELECT
      current_protection.id AS protection_id,
      current_case.id AS case_id
    FROM public.directory_protections AS current_protection
    JOIN public.privacy_cases AS current_case
      ON current_case.society_id = current_protection.society_id
      AND current_case.id = current_protection.review_case_id
    WHERE current_protection.society_id = p_society_id
      AND current_protection.status = 'protected'
      AND current_case.status IN ('reviewing', 'awaiting_nominee')
    ORDER BY current_protection.id
    FOR UPDATE OF current_protection, current_case
  LOOP
    SELECT * INTO protection
    FROM public.directory_protections
    WHERE society_id = p_society_id AND id = work_row.protection_id;
    SELECT * INTO privacy_case
    FROM public.privacy_cases
    WHERE society_id = p_society_id AND id = work_row.case_id;
    SELECT membership.user_id INTO owner_user_id
    FROM public.memberships AS membership
    WHERE membership.society_id = p_society_id
      AND membership.id = protection.membership_id;
    IF privacy_case.status = 'reviewing'
      AND NOT (
        EXISTS (
          SELECT 1
          FROM public.memberships AS reviewer
          WHERE reviewer.society_id = p_society_id
            AND reviewer.user_id = privacy_case.assigned_reviewer_id
            AND reviewer.status = 'active'
            AND 'admin' = ANY(reviewer.roles)
        )
        OR EXISTS (
          SELECT 1
          FROM public.privacy_case_nominations AS nomination
          JOIN public.memberships AS nominee
            ON nominee.society_id = nomination.society_id
            AND nominee.id = nomination.nominee_membership_id
          WHERE nomination.society_id = p_society_id
            AND nomination.case_id = privacy_case.id
            AND nomination.nominee_id = privacy_case.assigned_reviewer_id
            AND nomination.status = 'accepted'
            AND nominee.status = 'active'
            AND 'committee' = ANY(nominee.roles)
        )
      )
    THEN
      SELECT membership.user_id INTO reviewer_id
      FROM public.memberships AS membership
      WHERE membership.society_id = p_society_id
        AND membership.status = 'active'
        AND 'admin' = ANY(membership.roles)
        AND membership.user_id IS NOT NULL
        AND membership.user_id <> owner_user_id
        AND membership.user_id <> privacy_case.assigned_reviewer_id
      ORDER BY membership.id
      LIMIT 1;
      UPDATE public.privacy_case_nominations
      SET status = 'revoked', closed_at = clock_timestamp(), version = version + 1
      WHERE society_id = p_society_id
        AND case_id = privacy_case.id
        AND status = 'accepted';
      UPDATE public.privacy_cases
      SET
        status = CASE WHEN reviewer_id IS NULL THEN 'awaiting_nominee' ELSE 'reviewing' END,
        assigned_reviewer_id = reviewer_id,
        version = version + 1,
        updated_at = clock_timestamp(),
        updated_by = COALESCE(reviewer_id, owner_user_id)
      WHERE society_id = p_society_id AND id = privacy_case.id;
      UPDATE public.directory_protections
      SET
        review_assigned_on = CASE WHEN reviewer_id IS NULL THEN NULL ELSE p_period_key END,
        review_nomination_started_on = CASE
          WHEN reviewer_id IS NULL
            THEN COALESCE(review_nomination_started_on, p_period_key)
        END,
        version = version + 1
      WHERE society_id = p_society_id AND id = protection.id;
      INSERT INTO public.privacy_case_events (
        society_id, case_id, event_kind, actor_id, actor_role, detail, request_id
      ) VALUES (
        p_society_id, privacy_case.id, 'assigned',
        COALESCE(reviewer_id, owner_user_id),
        CASE WHEN reviewer_id IS NULL THEN 'resident' ELSE 'admin' END,
        jsonb_build_object(
          'kind', 'directory_reviewer_loss',
          'replacementReviewerId', reviewer_id
        ),
        'directory-reviewer-loss:' || privacy_case.id::text || ':' || p_period_key::text
      );
      PERFORM private.create_notification(
        p_society_id, COALESCE(reviewer_id, owner_user_id),
        'directory_protection_review',
        'Directory privacy reviewer changed',
        CASE WHEN reviewer_id IS NULL
          THEN 'No replacement admin is active. Nominate one committee member for this case.'
          ELSE 'You are the replacement reviewer for this private Directory case.'
        END,
        'directory_privacy_case', privacy_case.id,
        p_request_id || ':reviewer-loss:' || privacy_case.id::text
      );
      assignments := assignments + 1;
      CONTINUE;
    END IF;

    IF privacy_case.status = 'reviewing'
      AND protection.review_assigned_on + 7 <= p_period_key
    THEN
      event_id := NULL;
      INSERT INTO public.privacy_case_events (
        society_id, case_id, event_kind, actor_id, actor_role, detail, request_id
      ) VALUES (
        p_society_id, privacy_case.id, 'correction',
        privacy_case.assigned_reviewer_id,
        CASE WHEN EXISTS (
          SELECT 1 FROM public.memberships
          WHERE society_id = p_society_id
            AND user_id = privacy_case.assigned_reviewer_id
            AND status = 'active'
            AND 'admin' = ANY(roles)
        ) THEN 'admin' ELSE 'committee' END,
        jsonb_build_object(
          'kind', 'directory_reviewer_reminder_7',
          'assignedOn', protection.review_assigned_on
        ),
        'directory-review-reminder-7:' || privacy_case.id::text || ':' || protection.review_assigned_on::text
      )
      ON CONFLICT (society_id, actor_id, request_id) DO NOTHING
      RETURNING id INTO event_id;
      IF event_id IS NOT NULL THEN
        reminders := reminders + 1;
        PERFORM private.create_notification(
          p_society_id, privacy_case.assigned_reviewer_id,
          'directory_protection_review', 'Directory review is due',
          'Complete the private review. The protection remains active.',
          'directory_privacy_case', privacy_case.id,
          p_request_id || ':reviewer-7:' || privacy_case.id::text
        );
      END IF;
    END IF;

    IF privacy_case.status = 'reviewing'
      AND protection.review_assigned_on + 21 <= p_period_key
    THEN
      event_id := NULL;
      INSERT INTO public.privacy_case_events (
        society_id, case_id, event_kind, actor_id, actor_role, detail, request_id
      ) VALUES (
        p_society_id, privacy_case.id, 'correction',
        privacy_case.assigned_reviewer_id,
        CASE WHEN EXISTS (
          SELECT 1 FROM public.memberships
          WHERE society_id = p_society_id
            AND user_id = privacy_case.assigned_reviewer_id
            AND status = 'active'
            AND 'admin' = ANY(roles)
        ) THEN 'admin' ELSE 'committee' END,
        jsonb_build_object(
          'kind', 'directory_reviewer_escalation_21',
          'assignedOn', protection.review_assigned_on
        ),
        'directory-review-escalation-21:' || privacy_case.id::text || ':' || protection.review_assigned_on::text
      )
      ON CONFLICT (society_id, actor_id, request_id) DO NOTHING
      RETURNING id INTO event_id;
      IF event_id IS NOT NULL THEN
        escalations := escalations + 1;
        FOR admin_membership IN
          SELECT *
          FROM public.memberships
          WHERE society_id = p_society_id
            AND status = 'active'
            AND 'admin' = ANY(roles)
            AND user_id IS NOT NULL
            AND user_id <> owner_user_id
        LOOP
          PERFORM private.create_notification(
            p_society_id, admin_membership.user_id,
            'directory_protection_review',
            'Directory review needs an in-society follow-up',
            'The assigned reviewer is overdue. The existing protection remains active.',
            'directory_privacy_case', privacy_case.id,
            p_request_id || ':escalation:' || privacy_case.id::text || ':' || admin_membership.id::text
          );
        END LOOP;
      END IF;
    END IF;

    IF privacy_case.status = 'awaiting_nominee'
      AND protection.review_nomination_started_on + 21 <= p_period_key
      AND NOT EXISTS (
        SELECT 1
        FROM public.privacy_case_nominations
        WHERE society_id = p_society_id
          AND case_id = privacy_case.id
          AND status = 'accepted'
      )
    THEN
      UPDATE public.privacy_case_nominations
      SET status = 'revoked', closed_at = clock_timestamp(), version = version + 1
      WHERE society_id = p_society_id
        AND case_id = privacy_case.id
        AND status = 'invited';
      UPDATE public.privacy_cases
      SET
        status = 'resolved',
        close_outcome = 'partially_approved',
        closed_at = clock_timestamp(),
        narrative_expires_on = private.preservation_today(p_society_id) + 30,
        version = version + 1,
        updated_at = clock_timestamp(),
        updated_by = owner_user_id
      WHERE society_id = p_society_id AND id = privacy_case.id;
      INSERT INTO public.privacy_case_events (
        society_id, case_id, event_kind, actor_id, actor_role, detail, request_id
      ) VALUES (
        p_society_id, privacy_case.id, 'closed', owner_user_id, 'resident',
        jsonb_build_object(
          'kind', 'directory_nomination_expired',
          'result', 'protection_retained_90_days'
        ),
        'directory-nomination-expired:' || privacy_case.id::text
      )
      ON CONFLICT (society_id, actor_id, request_id) DO NOTHING;
    END IF;
  END LOOP;

  WITH unnotified AS (
    INSERT INTO public.directory_rollout_notices (society_id, membership_id)
    SELECT membership.society_id, membership.id
    FROM public.memberships AS membership
    WHERE membership.society_id = p_society_id
      AND membership.status = 'active'
      AND 'resident' = ANY(membership.roles)
    ON CONFLICT DO NOTHING
    RETURNING membership_id
  )
  SELECT COALESCE(array_agg(membership_id), '{}'::uuid[])
  INTO rollout_memberships
  FROM unnotified;
  PERFORM private.create_notification(
    p_society_id, membership.user_id, 'directory_phone_retired',
    'Directory phone sharing has ended',
    'Flat numbers remain visible, while resident phone and email contact is no longer public in Directory.',
    'directory_privacy_case', NULL,
    p_request_id || ':rollout:' || membership.id::text
  )
  FROM public.directory_rollout_notices AS notice
  JOIN public.memberships AS membership
    ON membership.society_id = notice.society_id
    AND membership.id = notice.membership_id
  WHERE notice.society_id = p_society_id
    AND notice.membership_id = ANY(rollout_memberships);

  UPDATE public.directory_protections AS current_protection
  SET
    status = 'removed',
    removed_at = clock_timestamp(),
    review_case_id = NULL,
    review_assigned_on = NULL,
    review_nomination_started_on = NULL,
    version = current_protection.version + 1
  WHERE current_protection.society_id = p_society_id
    AND current_protection.status = 'removal_pending'
    AND current_protection.removal_on <= p_period_key
    AND NOT EXISTS (
      SELECT 1
      FROM public.directory_protection_objections AS objection
      WHERE objection.society_id = current_protection.society_id
        AND objection.protection_id = current_protection.id
        AND objection.status = 'pending'
    );
  GET DIAGNOSTICS removals = ROW_COUNT;
  RETURN jsonb_build_object(
    'reminders', reminders,
    'assignments', assignments,
    'escalations', escalations,
    'removals', removals
  );
END;
$$;
REVOKE ALL ON FUNCTION public.directory_followups_run(uuid, date, text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.directory_followups_run(uuid, date, text)
  TO service_role;

UPDATE public.directory_preferences
SET phone_visible = false
WHERE phone_visible = true;

CREATE OR REPLACE FUNCTION private.directory_phone_visibility_reject()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NEW.phone_visible THEN
    RAISE EXCEPTION 'Resident phone sharing is no longer supported in Directory.'
      USING ERRCODE = '22023';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION private.directory_phone_visibility_reject()
  FROM PUBLIC, anon, authenticated, service_role;
DROP TRIGGER IF EXISTS directory_phone_visibility_reject
  ON public.directory_preferences;
CREATE TRIGGER directory_phone_visibility_reject
  BEFORE INSERT OR UPDATE OF phone_visible ON public.directory_preferences
  FOR EACH ROW EXECUTE FUNCTION private.directory_phone_visibility_reject();

CREATE OR REPLACE FUNCTION private.directory_pending_away_confirmation()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NEW.scope_kind = 'identity' AND NEW.status <> 'removed' THEN
    UPDATE public.away_visits
    SET
      privacy_confirmation_required = true,
      version = version + 1
    WHERE society_id = NEW.society_id
      AND visit_kind = 'neighbour'
      AND target_membership_id = NEW.membership_id
      AND status = 'pending'
      AND starts_at > clock_timestamp()
      AND privacy_confirmation_required = false;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION private.directory_pending_away_confirmation()
  FROM PUBLIC, anon, authenticated, service_role;
DROP TRIGGER IF EXISTS directory_pending_away_confirmation
  ON public.directory_protections;
CREATE TRIGGER directory_pending_away_confirmation
  AFTER INSERT OR UPDATE OF status, scope_kind
  ON public.directory_protections
  FOR EACH ROW EXECUTE FUNCTION private.directory_pending_away_confirmation();

CREATE OR REPLACE FUNCTION private.directory_preference_pending_away()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NOT NEW.name_visible OR NOT NEW.unit_visible THEN
    UPDATE public.away_visits
    SET
      privacy_confirmation_required = true,
      version = version + 1
    WHERE society_id = NEW.society_id
      AND visit_kind = 'neighbour'
      AND target_membership_id = NEW.membership_id
      AND status = 'pending'
      AND starts_at > clock_timestamp()
      AND privacy_confirmation_required = false;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION private.directory_preference_pending_away()
  FROM PUBLIC, anon, authenticated, service_role;
DROP TRIGGER IF EXISTS directory_preference_pending_away
  ON public.directory_preferences;
CREATE TRIGGER directory_preference_pending_away
  AFTER INSERT OR UPDATE OF name_visible, unit_visible
  ON public.directory_preferences
  FOR EACH ROW EXECUTE FUNCTION private.directory_preference_pending_away();

CREATE OR REPLACE FUNCTION public.away_visit_save(
  p_society_id uuid,
  p_schedule_id uuid,
  p_period_id uuid,
  p_visit_kind text,
  p_target_membership_id uuid,
  p_target_staff_id uuid,
  p_preapproval_id uuid,
  p_starts_at timestamptz,
  p_ends_at timestamptz,
  p_client_request_id uuid,
  p_request_id text
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  period public.away_periods;
  target_occupant public.unit_occupants;
  result_id uuid;
BEGIN
  SELECT * INTO period
  FROM public.away_periods
  WHERE society_id = p_society_id
    AND schedule_id = p_schedule_id
    AND id = p_period_id
  FOR UPDATE;
  IF NOT FOUND
    OR NOT (
      SELECT COALESCE((eligibility ->> 'canRead')::boolean, false)
      FROM public.household_flat_eligibility_get(
        p_society_id, period.unit_id
      ) AS eligibility
    )
    OR p_starts_at < period.starts_at
    OR p_ends_at > period.ends_at
    OR p_visit_kind NOT IN ('helper', 'neighbour', 'outside')
  THEN
    RAISE EXCEPTION 'Choose one exact visit inside the selected Away period.'
      USING ERRCODE = '42501';
  END IF;
  IF p_visit_kind = 'neighbour' THEN
    SELECT occupant.* INTO target_occupant
    FROM public.memberships AS target
    JOIN public.unit_occupants AS occupant
      ON occupant.society_id = target.society_id
      AND occupant.membership_id = target.id
    WHERE target.society_id = p_society_id
      AND target.id = p_target_membership_id
      AND target.status = 'active'
      AND target.adult_declared_at IS NOT NULL
      AND target.user_id IS NOT NULL
      AND occupant.status = 'active'
      AND occupant.unit_id <> period.unit_id
    ORDER BY occupant.started_at DESC, occupant.id DESC
    LIMIT 1;
    IF target_occupant.id IS NULL
      OR NOT private.directory_resident_visible(
        p_society_id, target_occupant.unit_id, p_target_membership_id
      )
    THEN
      RAISE EXCEPTION 'Choose a currently visible declared adult neighbour from another flat.'
        USING ERRCODE = '42501';
    END IF;
  END IF;
  IF p_visit_kind = 'helper' AND NOT EXISTS (
    SELECT 1
    FROM public.staff_unit_links AS link
    WHERE link.society_id = p_society_id
      AND link.unit_id = period.unit_id
      AND link.staff_id = p_target_staff_id
      AND link.status = 'active'
  ) THEN
    RAISE EXCEPTION 'Choose an active helper link for this flat.'
      USING ERRCODE = '42501';
  END IF;
  IF p_visit_kind = 'outside' AND NOT EXISTS (
    SELECT 1
    FROM public.visitor_pre_approvals AS pass
    WHERE pass.society_id = p_society_id
      AND pass.id = p_preapproval_id
      AND pass.unit_id = period.unit_id
      AND pass.created_by = auth.uid()
      AND pass.status = 'active'
      AND pass.valid_from <= p_starts_at
      AND pass.valid_to >= p_ends_at
  ) THEN
    RAISE EXCEPTION 'Choose your current active visitor pass.'
      USING ERRCODE = '42501';
  END IF;
  IF EXISTS (
    SELECT 1
    FROM public.away_visits AS overlapping
    WHERE overlapping.society_id = p_society_id
      AND overlapping.unit_id = period.unit_id
      AND overlapping.status IN ('pending', 'accepted')
      AND overlapping.starts_at < p_ends_at
      AND overlapping.ends_at > p_starts_at
      AND (
        p_visit_kind = 'helper' AND overlapping.visit_kind = 'helper'
        OR p_visit_kind <> 'helper' AND overlapping.visit_kind <> 'helper'
      )
  ) THEN
    RAISE EXCEPTION 'Only one caretaker visit is allowed at a time.'
      USING ERRCODE = '23514';
  END IF;
  INSERT INTO public.away_visits (
    society_id, schedule_id, period_id, unit_id, visit_kind,
    target_membership_id, target_staff_id, preapproval_id, starts_at, ends_at,
    status, privacy_confirmation_required, created_by,
    client_request_id, request_id
  ) VALUES (
    p_society_id, p_schedule_id, p_period_id, period.unit_id, p_visit_kind,
    p_target_membership_id, p_target_staff_id, p_preapproval_id,
    p_starts_at, p_ends_at,
    CASE WHEN p_visit_kind = 'neighbour' THEN 'pending' ELSE 'accepted' END,
    false, auth.uid(), p_client_request_id, p_request_id
  )
  ON CONFLICT (society_id, created_by, client_request_id) DO NOTHING
  RETURNING id INTO result_id;
  IF result_id IS NULL THEN
    SELECT id INTO result_id
    FROM public.away_visits
    WHERE society_id = p_society_id
      AND created_by = auth.uid()
      AND client_request_id = p_client_request_id;
  END IF;
  RETURN result_id;
END;
$$;
REVOKE ALL ON FUNCTION public.away_visit_save(
  uuid, uuid, uuid, text, uuid, uuid, uuid, timestamptz, timestamptz, uuid, text
) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.away_visit_save(
  uuid, uuid, uuid, text, uuid, uuid, uuid, timestamptz, timestamptz, uuid, text
) TO authenticated;

CREATE OR REPLACE FUNCTION public.away_visit_candidates_get(
  p_society_id uuid,
  p_unit_id uuid
) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NOT (
    SELECT COALESCE((eligibility ->> 'canRead')::boolean, false)
    FROM public.household_flat_eligibility_get(
      p_society_id, p_unit_id
    ) AS eligibility
  ) THEN
    RAISE EXCEPTION 'Away visit choices are not available.'
      USING ERRCODE = '42501';
  END IF;
  RETURN jsonb_build_object(
    'neighbours', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'membershipId', membership.id,
        'name', profile.full_name,
        'unitId', occupant.unit_id,
        'unitNumber', unit.number
      ) ORDER BY unit.number, profile.full_name)
      FROM public.unit_occupants AS occupant
      JOIN public.memberships AS membership
        ON membership.society_id = occupant.society_id
        AND membership.id = occupant.membership_id
      JOIN public.units AS unit
        ON unit.society_id = occupant.society_id
        AND unit.id = occupant.unit_id
      JOIN public.profiles AS profile ON profile.id = membership.user_id
      WHERE occupant.society_id = p_society_id
        AND occupant.unit_id <> p_unit_id
        AND occupant.status = 'active'
        AND membership.status = 'active'
        AND membership.adult_declared_at IS NOT NULL
        AND private.directory_resident_visible(
          p_society_id, occupant.unit_id, membership.id
        )
    ), '[]'::jsonb),
    'helpers', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'staffId', staff.id,
        'name', staff.full_name,
        'staffCode', staff.staff_code
      ) ORDER BY staff.full_name, staff.id)
      FROM public.staff_unit_links AS link
      JOIN public.staff_members AS staff
        ON staff.society_id = link.society_id
        AND staff.id = link.staff_id
      WHERE link.society_id = p_society_id
        AND link.unit_id = p_unit_id
        AND link.status = 'active'
        AND staff.status = 'active'
    ), '[]'::jsonb),
    'passes', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'id', pass.id,
        'visitorName', pass.visitor_name,
        'validFrom', pass.valid_from,
        'validTo', pass.valid_to
      ) ORDER BY pass.valid_from, pass.id)
      FROM public.visitor_pre_approvals AS pass
      WHERE pass.society_id = p_society_id
        AND pass.unit_id = p_unit_id
        AND pass.created_by = auth.uid()
        AND pass.status = 'active'
        AND pass.valid_to > clock_timestamp()
    ), '[]'::jsonb)
  );
END;
$$;
REVOKE ALL ON FUNCTION public.away_visit_candidates_get(uuid, uuid)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.away_visit_candidates_get(uuid, uuid)
  TO authenticated;

CREATE OR REPLACE FUNCTION public.away_visits_get(
  p_society_id uuid,
  p_unit_id uuid
) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NOT (
    SELECT COALESCE((eligibility ->> 'canRead')::boolean, false)
    FROM public.household_flat_eligibility_get(
      p_society_id, p_unit_id
    ) AS eligibility
  ) THEN
    RAISE EXCEPTION 'Away visit access is not available.' USING ERRCODE = '42501';
  END IF;
  RETURN COALESCE((
    SELECT jsonb_agg(
      jsonb_build_object(
        'id', visit.id,
        'periodId', visit.period_id,
        'visitKind', visit.visit_kind,
        'targetMembershipId', visit.target_membership_id,
        'targetStaffId', visit.target_staff_id,
        'preapprovalId', visit.preapproval_id,
        'startsAt', visit.starts_at,
        'endsAt', visit.ends_at,
        'status', visit.status,
        'privacyConfirmationRequired', visit.privacy_confirmation_required,
        'version', visit.version
      ) ORDER BY visit.starts_at, visit.id
    )
    FROM public.away_visits AS visit
    WHERE visit.society_id = p_society_id
      AND visit.unit_id = p_unit_id
  ), '[]'::jsonb);
END;
$$;
REVOKE ALL ON FUNCTION public.away_visits_get(uuid, uuid)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.away_visits_get(uuid, uuid)
  TO authenticated;

CREATE OR REPLACE FUNCTION public.away_visit_respond(
  p_society_id uuid,
  p_visit_id uuid,
  p_accept boolean,
  p_expected_version integer,
  p_request_id text
) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  visit public.away_visits;
BEGIN
  SELECT * INTO visit
  FROM public.away_visits
  WHERE society_id = p_society_id
    AND id = p_visit_id
    AND status = 'pending'
  FOR UPDATE;
  IF NOT FOUND OR visit.version IS DISTINCT FROM p_expected_version
    OR visit.privacy_confirmation_required
    OR NOT EXISTS (
      SELECT 1
      FROM public.memberships AS membership
      WHERE membership.society_id = p_society_id
        AND membership.id = visit.target_membership_id
        AND membership.user_id = auth.uid()
        AND membership.status = 'active'
        AND membership.adult_declared_at IS NOT NULL
    )
    OR visit.starts_at <= clock_timestamp()
  THEN
    RAISE EXCEPTION 'Visit response authority changed.' USING ERRCODE = '40001';
  END IF;
  UPDATE public.away_visits
  SET
    status = CASE WHEN p_accept THEN 'accepted' ELSE 'declined' END,
    replied_at = clock_timestamp(),
    version = version + 1
  WHERE society_id = p_society_id AND id = p_visit_id;
END;
$$;
REVOKE ALL ON FUNCTION public.away_visit_respond(
  uuid, uuid, boolean, integer, text
) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.away_visit_respond(
  uuid, uuid, boolean, integer, text
) TO authenticated;

CREATE FUNCTION public.away_visit_privacy_confirm(
  p_society_id uuid,
  p_visit_id uuid,
  p_expected_version integer,
  p_request_id text
) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  visit public.away_visits;
BEGIN
  SELECT * INTO visit
  FROM public.away_visits
  WHERE society_id = p_society_id
    AND id = p_visit_id
    AND visit_kind = 'neighbour'
    AND status = 'pending'
    AND privacy_confirmation_required
  FOR UPDATE;
  IF NOT FOUND OR visit.version IS DISTINCT FROM p_expected_version
    OR visit.starts_at <= clock_timestamp()
    OR NOT (
      SELECT COALESCE((eligibility ->> 'canRead')::boolean, false)
      FROM public.household_flat_eligibility_get(
        p_society_id, visit.unit_id
      ) AS eligibility
    )
    OR NOT EXISTS (
      SELECT 1
      FROM public.unit_occupants AS occupant
      JOIN public.memberships AS membership
        ON membership.society_id = occupant.society_id
        AND membership.id = occupant.membership_id
      WHERE occupant.society_id = p_society_id
        AND occupant.unit_id <> visit.unit_id
        AND occupant.membership_id = visit.target_membership_id
        AND occupant.status = 'active'
        AND membership.status = 'active'
        AND membership.adult_declared_at IS NOT NULL
    )
  THEN
    RAISE EXCEPTION 'Private neighbour confirmation changed.'
      USING ERRCODE = '40001';
  END IF;
  UPDATE public.away_visits
  SET
    privacy_confirmation_required = false,
    version = version + 1
  WHERE society_id = p_society_id AND id = p_visit_id;
  INSERT INTO public.audit_logs (
    society_id, actor_id, actor_role, action, entity_type, entity_id,
    "after", request_id
  ) VALUES (
    p_society_id, auth.uid(), 'resident',
    'away.neighbour.private_confirm', 'away_visit', visit.id::text,
    jsonb_build_object('unitId', visit.unit_id, 'confirmed', true), p_request_id
  );
END;
$$;
REVOKE ALL ON FUNCTION public.away_visit_privacy_confirm(
  uuid, uuid, integer, text
) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.away_visit_privacy_confirm(
  uuid, uuid, integer, text
) TO authenticated;

CREATE OR REPLACE FUNCTION private.away_pending_requests_get(
  p_society_id uuid
) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT COALESCE(jsonb_agg(value ORDER BY value ->> 'expiresAt', value ->> 'id'), '[]'::jsonb)
  FROM (
    SELECT jsonb_build_object(
      'requestType', 'visit',
      'id', visit.id,
      'unitNumber', unit.number,
      'startsAt', visit.starts_at,
      'endsAt', visit.ends_at,
      'expiresAt', visit.starts_at,
      'version', visit.version
    ) AS value
    FROM public.away_visits AS visit
    JOIN public.memberships AS membership
      ON membership.society_id = visit.society_id
      AND membership.id = visit.target_membership_id
    JOIN public.units AS unit
      ON unit.society_id = visit.society_id AND unit.id = visit.unit_id
    WHERE visit.society_id = p_society_id
      AND visit.status = 'pending'
      AND NOT visit.privacy_confirmation_required
      AND visit.starts_at > clock_timestamp()
      AND membership.user_id = auth.uid()
      AND membership.status = 'active'
      AND membership.adult_declared_at IS NOT NULL
    UNION ALL
    SELECT jsonb_build_object(
      'requestType', 'helper',
      'id', request.id,
      'unitNumber', unit.number,
      'startsAt', visit.starts_at,
      'endsAt', visit.ends_at,
      'expiresAt', request.expires_at,
      'version', visit.version
    ) AS value
    FROM public.away_helper_requests AS request
    JOIN public.away_visits AS visit
      ON visit.society_id = request.society_id
      AND visit.id = request.visit_id
    JOIN public.units AS unit
      ON unit.society_id = request.society_id AND unit.id = request.unit_id
    WHERE request.society_id = p_society_id
      AND request.status = 'pending'
      AND request.expires_at > clock_timestamp()
      AND EXISTS (
        SELECT 1
        FROM public.unit_occupants AS occupant
        JOIN public.memberships AS membership
          ON membership.society_id = occupant.society_id
          AND membership.id = occupant.membership_id
        WHERE occupant.society_id = request.society_id
          AND occupant.unit_id = request.unit_id
          AND occupant.status = 'active'
          AND membership.user_id = auth.uid()
          AND membership.status = 'active'
      )
  ) AS requests
$$;
REVOKE ALL ON FUNCTION private.away_pending_requests_get(uuid)
  FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.amenity_calendar_month(
  p_society_id uuid,
  p_month date,
  p_limit integer DEFAULT 500
) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  zone text;
  first_day date;
  next_month date;
  identity_mode text;
  directory_enabled boolean;
BEGIN
  PERFORM private.amenity_authorize(p_society_id, false, false);
  IF p_month IS NULL
    OR p_limit IS NULL
    OR p_limit NOT BETWEEN 1 AND 500
  THEN
    RAISE EXCEPTION 'Choose a month and a valid result limit.'
      USING ERRCODE = '22023';
  END IF;
  SELECT timezone INTO zone
  FROM public.societies
  WHERE id = p_society_id;
  first_day := date_trunc('month', p_month)::date;
  next_month := (first_day + interval '1 month')::date;
  identity_mode := private.amenity_resident_calendar_identity(p_society_id);
  directory_enabled := private.module_enabled(p_society_id, 'directory');
  RETURN jsonb_build_object(
    'month', to_char(first_day, 'YYYY-MM'),
    'timezone', zone,
    'identity_mode', identity_mode,
    'items', COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object(
          'amenity_id', booking.amenity_id,
          'amenity_name', booking.amenity_name,
          'starts_at', booking.starts_at,
          'ends_at', booking.ends_at,
          'booker_name', CASE
            WHEN NOT directory_enabled
              OR identity_mode = 'availability_only'
              OR membership.id IS NULL
              OR NOT private.directory_resident_field_visible(
                p_society_id, booking.unit_id, membership.id, 'name'
              )
            THEN NULL
            ELSE profile.full_name
          END,
          'unit_number', CASE
            WHEN NOT directory_enabled
              OR identity_mode <> 'booker_name_and_unit'
              OR membership.id IS NULL
              OR NOT private.directory_resident_field_visible(
                p_society_id, booking.unit_id, membership.id, 'unit'
              )
            THEN NULL
            ELSE unit.number
          END,
          'overlap_warning', EXISTS (
            SELECT 1
            FROM public.amenity_bookings AS overlap
            WHERE overlap.society_id = booking.society_id
              AND overlap.id <> booking.id
              AND overlap.amenity_id = booking.amenity_id
              AND overlap.status = 'confirmed'
              AND overlap.booking_span && booking.booking_span
          )
        )
        ORDER BY booking.starts_at, booking.amenity_id
      )
      FROM (
        SELECT item.*
        FROM public.amenity_bookings AS item
        WHERE item.society_id = p_society_id
          AND item.status = 'confirmed'
          AND item.starts_at < next_month AT TIME ZONE zone
          AND item.ends_at > first_day AT TIME ZONE zone
        ORDER BY item.starts_at, item.id
        LIMIT p_limit
      ) AS booking
      JOIN public.profiles AS profile
        ON profile.id = booking.booked_by
      JOIN public.units AS unit
        ON unit.society_id = booking.society_id
        AND unit.id = booking.unit_id
      LEFT JOIN public.memberships AS membership
        ON membership.society_id = booking.society_id
        AND membership.user_id = booking.booked_by
        AND membership.status = 'active'
        AND EXISTS (
          SELECT 1
          FROM public.unit_occupants AS occupant
          WHERE occupant.society_id = booking.society_id
            AND occupant.unit_id = booking.unit_id
            AND occupant.membership_id = membership.id
            AND occupant.status = 'active'
        )
    ), '[]'::jsonb)
  );
END;
$$;
REVOKE ALL ON FUNCTION public.amenity_calendar_month(uuid, date, integer)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.amenity_calendar_month(uuid, date, integer)
  TO authenticated;
