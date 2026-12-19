-- Add live, privacy-scoped household transition reviews without changing occupancy or access.
CREATE TABLE public.tenancy_transition_reviews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  society_id uuid NOT NULL REFERENCES public.societies (id) ON DELETE RESTRICT,
  unit_id uuid NOT NULL,
  move_id uuid,
  transfer_case_id uuid,
  handover_id uuid,
  review_version integer NOT NULL DEFAULT 1 CHECK (review_version > 0),
  state text NOT NULL CHECK (state IN ('live', 'completed')),
  party_membership_ids uuid[] NOT NULL DEFAULT ARRAY[]::uuid[],
  source_snapshot jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  created_by uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  CONSTRAINT tenancy_transition_reviews_target_check
    CHECK ((move_id IS NULL) <> (transfer_case_id IS NULL)),
  CONSTRAINT tenancy_transition_reviews_unit_fkey
    FOREIGN KEY (society_id, unit_id) REFERENCES public.units (society_id, id)
    ON DELETE RESTRICT,
  CONSTRAINT tenancy_transition_reviews_move_fkey
    FOREIGN KEY (society_id, move_id) REFERENCES public.tenancy_moves (society_id, id)
    ON DELETE RESTRICT,
  CONSTRAINT tenancy_transition_reviews_case_fkey
    FOREIGN KEY (society_id, transfer_case_id)
    REFERENCES public.tenancy_transfer_cases (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT tenancy_transition_reviews_handover_fkey
    FOREIGN KEY (society_id, handover_id)
    REFERENCES public.unit_handovers (society_id, id) ON DELETE RESTRICT,
  UNIQUE (society_id, id)
);
CREATE UNIQUE INDEX tenancy_transition_reviews_move_version_idx
  ON public.tenancy_transition_reviews (society_id, move_id, review_version)
  WHERE move_id IS NOT NULL;
CREATE UNIQUE INDEX tenancy_transition_reviews_case_version_idx
  ON public.tenancy_transition_reviews (society_id, transfer_case_id, review_version)
  WHERE transfer_case_id IS NOT NULL;
CREATE INDEX tenancy_transition_reviews_unit_idx
  ON public.tenancy_transition_reviews (society_id, unit_id, created_at DESC, id);
CREATE INDEX tenancy_transition_reviews_created_by_idx
  ON public.tenancy_transition_reviews (created_by);

ALTER TABLE public.tenancy_transition_reviews ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.tenancy_transition_reviews
  FROM PUBLIC, anon, authenticated, service_role;
CREATE POLICY tenancy_transition_reviews_no_direct_access
  ON public.tenancy_transition_reviews FOR ALL TO authenticated
  USING (false) WITH CHECK (false);
CREATE TRIGGER tenancy_transition_reviews_immutable
  BEFORE UPDATE OR DELETE ON public.tenancy_transition_reviews
  FOR EACH ROW EXECUTE FUNCTION private.reject_append_only_mutation();
CREATE TRIGGER tenancy_transition_reviews_no_truncate
  BEFORE TRUNCATE ON public.tenancy_transition_reviews
  FOR EACH STATEMENT EXECUTE FUNCTION private.reject_append_only_mutation();

CREATE FUNCTION private.tenancy_transition_source(
  p_society_id uuid, p_unit_id uuid, p_source text
)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  enabled boolean;
  result jsonb;
BEGIN
  enabled := CASE p_source
    WHEN 'future_invitations' THEN private.module_enabled(p_society_id, 'visitor')
    WHEN 'parcels' THEN private.module_enabled(p_society_id, 'delivery')
    WHEN 'helper_links' THEN private.module_enabled(p_society_id, 'staff')
    WHEN 'vehicles' THEN private.module_enabled(p_society_id, 'directory')
    WHEN 'parking' THEN private.module_enabled(p_society_id, 'parking')
    WHEN 'bookings' THEN private.module_enabled(p_society_id, 'amenity')
    WHEN 'requests' THEN private.module_enabled(p_society_id, 'service_request')
    ELSE true
  END;
  IF NOT enabled THEN
    RETURN jsonb_build_object(
      'key', p_source, 'state', 'not_checked', 'count', 0, 'items', '[]'::jsonb
    );
  END IF;
  result := CASE p_source
    WHEN 'future_invitations' THEN (
      SELECT jsonb_build_object(
        'key', p_source, 'state', CASE WHEN count(*) > 0 THEN 'action_needed' ELSE 'cleared' END,
        'count', count(*),
        'items', coalesce(jsonb_agg(jsonb_build_object(
          'id', item.id,
          'label', 'Future invitation ' || right(item.id::text, 8)
        ) ORDER BY item.valid_from, item.id) FILTER (WHERE item.id IS NOT NULL), '[]'::jsonb)
      )
      FROM public.visitor_pre_approvals AS item
      WHERE item.society_id = p_society_id AND item.unit_id = p_unit_id
        AND item.status = 'active' AND item.valid_to > clock_timestamp()
    )
    WHEN 'parcels' THEN (
      SELECT jsonb_build_object(
        'key', p_source, 'state', CASE WHEN count(*) > 0 THEN 'action_needed' ELSE 'cleared' END,
        'count', count(*),
        'items', coalesce(jsonb_agg(jsonb_build_object(
          'id', item.id,
          'label', 'Parcel ' || right(item.id::text, 8)
        ) ORDER BY item.created_at, item.id) FILTER (WHERE item.id IS NOT NULL), '[]'::jsonb)
      )
      FROM public.delivery_entries AS item
      WHERE item.society_id = p_society_id AND item.unit_id = p_unit_id
        AND item.status IN ('pending_response', 'allowed', 'left_at_gate')
    )
    WHEN 'helper_links' THEN (
      SELECT jsonb_build_object(
        'key', p_source, 'state', CASE WHEN count(*) > 0 THEN 'action_needed' ELSE 'cleared' END,
        'count', count(*),
        'items', coalesce(jsonb_agg(jsonb_build_object(
          'id', item.id,
          'label', 'Helper link ' || right(item.id::text, 8)
        ) ORDER BY item.start_date, item.id) FILTER (WHERE item.id IS NOT NULL), '[]'::jsonb)
      )
      FROM public.staff_unit_periods AS item
      WHERE item.society_id = p_society_id AND item.unit_id = p_unit_id
        AND item.status IN ('active', 'paused')
        AND (item.end_date IS NULL OR item.end_date >= private.housekeeping_local_date(p_society_id))
    )
    WHEN 'vehicles' THEN (
      SELECT jsonb_build_object(
        'key', p_source, 'state', CASE WHEN count(*) > 0 THEN 'action_needed' ELSE 'cleared' END,
        'count', count(*),
        'items', coalesce(jsonb_agg(jsonb_build_object(
          'id', item.id,
          'label', 'Vehicle record ' || right(item.id::text, 8)
        ) ORDER BY item.created_at, item.id) FILTER (WHERE item.id IS NOT NULL), '[]'::jsonb)
      )
      FROM public.directory_vehicles AS item
      WHERE item.society_id = p_society_id AND item.unit_id = p_unit_id
        AND item.status = 'active'
    )
    WHEN 'parking' THEN (
      SELECT jsonb_build_object(
        'key', p_source, 'state', CASE WHEN count(*) > 0 THEN 'action_needed' ELSE 'cleared' END,
        'count', count(*),
        'items', coalesce(jsonb_agg(jsonb_build_object(
          'id', item.id,
          'label', 'Parking allocation ' || right(item.id::text, 8)
        ) ORDER BY item.started_at, item.id) FILTER (WHERE item.id IS NOT NULL), '[]'::jsonb)
      )
      FROM public.parking_allocations AS item
      WHERE item.society_id = p_society_id AND item.unit_id = p_unit_id
        AND item.ended_at IS NULL
    )
    WHEN 'bookings' THEN (
      SELECT jsonb_build_object(
        'key', p_source, 'state', CASE WHEN count(*) > 0 THEN 'action_needed' ELSE 'cleared' END,
        'count', count(*),
        'items', coalesce(jsonb_agg(jsonb_build_object(
          'id', item.id,
          'label', 'Future booking ' || right(item.id::text, 8)
        ) ORDER BY item.starts_at, item.id) FILTER (WHERE item.id IS NOT NULL), '[]'::jsonb)
      )
      FROM public.amenity_bookings AS item
      WHERE item.society_id = p_society_id AND item.unit_id = p_unit_id
        AND item.status = 'confirmed' AND item.ends_at > clock_timestamp()
    )
    WHEN 'requests' THEN (
      SELECT jsonb_build_object(
        'key', p_source, 'state', CASE WHEN count(*) > 0 THEN 'action_needed' ELSE 'cleared' END,
        'count', count(*),
        'items', coalesce(jsonb_agg(jsonb_build_object(
          'id', item.id,
          'label', 'Service request ' || right(item.id::text, 8)
        ) ORDER BY item.created_at, item.id) FILTER (WHERE item.id IS NOT NULL), '[]'::jsonb)
      )
      FROM public.service_requests AS item
      WHERE item.society_id = p_society_id AND item.unit_id = p_unit_id
        AND item.location_type = 'unit'
        AND item.status IN ('open', 'assigned', 'in_progress', 'reopened')
    )
    ELSE jsonb_build_object(
      'key', p_source, 'state', 'not_checked', 'count', 0, 'items', '[]'::jsonb
    )
  END;
  RETURN result;
END;
$$;
REVOKE ALL ON FUNCTION private.tenancy_transition_source(uuid, uuid, text)
  FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION private.tenancy_transition_projection(
  p_society_id uuid, p_unit_id uuid, p_move_id uuid, p_transfer_case_id uuid,
  p_include_items boolean
)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  move public.tenancy_moves;
  transfer public.tenancy_transfer_cases;
  source_keys text[] := ARRAY[
    'future_invitations', 'parcels', 'helper_links', 'vehicles',
    'parking', 'bookings', 'requests'
  ]::text[];
  source_key text;
  sources jsonb := '[]'::jsonb;
  source jsonb;
  latest_handover public.unit_handovers;
  handover_state text := 'not_checked';
  agreement_state text := 'not_checked';
  parties jsonb;
  dues jsonb := NULL;
BEGIN
  IF (p_move_id IS NULL) = (p_transfer_case_id IS NULL) THEN
    RAISE EXCEPTION 'Choose one move or transfer case.' USING ERRCODE = '22023';
  END IF;
  IF p_move_id IS NOT NULL THEN
    SELECT * INTO move FROM public.tenancy_moves
    WHERE society_id = p_society_id AND id = p_move_id AND unit_id = p_unit_id;
    IF NOT FOUND THEN RAISE EXCEPTION 'Transition target not found.' USING ERRCODE = 'P0002'; END IF;
    parties := (
      SELECT jsonb_agg(jsonb_build_object(
        'membership_id', occupant.membership_id,
        'role', CASE occupant.relationship WHEN 'owner' THEN 'owner' ELSE occupant.relationship END,
        'name', profile.full_name
      ) ORDER BY occupant.relationship, profile.full_name, occupant.membership_id)
      FROM public.unit_occupants AS occupant
      JOIN public.memberships AS membership
        ON membership.society_id = occupant.society_id
       AND membership.id = occupant.membership_id
      JOIN public.profiles AS profile ON profile.id = membership.user_id
      WHERE occupant.society_id = p_society_id AND occupant.unit_id = p_unit_id
        AND occupant.status IN ('pending', 'active')
    );
    agreement_state := CASE WHEN move.kind = 'move_out' THEN 'not_required'
      WHEN EXISTS (
        SELECT 1 FROM public.tenancy_documents AS document
        WHERE document.society_id = p_society_id AND document.move_id = move.id
          AND document.kind = 'rental_agreement' AND document.deleted_at IS NULL
      ) THEN 'cleared' ELSE 'failed' END;
    IF move.kind = 'move_out' THEN
      dues := private.tenancy_dues_check(p_society_id, p_unit_id, false);
    END IF;
  ELSE
    SELECT * INTO transfer FROM public.tenancy_transfer_cases
    WHERE society_id = p_society_id AND id = p_transfer_case_id AND unit_id = p_unit_id;
    IF NOT FOUND THEN RAISE EXCEPTION 'Transition target not found.' USING ERRCODE = 'P0002'; END IF;
    parties := (
      SELECT jsonb_agg(jsonb_build_object(
        'membership_id', party.membership_id,
        'role', party.role,
        'name', party.name
      ) ORDER BY party.role, party.name, party.id)
      FROM public.tenancy_transfer_parties AS party
      WHERE party.society_id = p_society_id AND party.case_id = transfer.id AND party.active
    );
    dues := private.tenancy_dues_check(p_society_id, p_unit_id, false);
  END IF;
  SELECT * INTO latest_handover FROM public.unit_handovers
  WHERE society_id = p_society_id AND (
    (p_move_id IS NOT NULL AND move_id = p_move_id)
    OR (p_transfer_case_id IS NOT NULL AND transfer_case_id = p_transfer_case_id)
  ) ORDER BY created_at DESC, id DESC LIMIT 1;
  IF latest_handover.id IS NOT NULL THEN
    handover_state := latest_handover.status;
  END IF;
  FOREACH source_key IN ARRAY source_keys
  LOOP
    source := private.tenancy_transition_source(p_society_id, p_unit_id, source_key);
    IF NOT p_include_items THEN source := source - 'items'; END IF;
    sources := sources || jsonb_build_array(source);
  END LOOP;
  IF latest_handover.id IS NOT NULL THEN
    source := (
      SELECT jsonb_build_object(
        'key', 'unit_handover_item',
        'state', CASE WHEN count(*) FILTER (
          WHERE item.response IS DISTINCT FROM 'yes'
        ) > 0 THEN 'action_needed' ELSE 'cleared' END,
        'count', count(*),
        'items', CASE WHEN p_include_items THEN COALESCE(jsonb_agg(
          jsonb_build_object(
            'id', item.id,
            'label', item.label
          ) ORDER BY item.position, item.id
        ) FILTER (WHERE item.id IS NOT NULL), '[]'::jsonb) END
      )
      FROM public.unit_handover_items AS item
      WHERE item.society_id = p_society_id AND item.handover_id = latest_handover.id
    );
    source := CASE WHEN p_include_items THEN source ELSE source - 'items' END;
    sources := sources || jsonb_build_array(source);
  END IF;
  RETURN jsonb_build_object(
    'unit_id', p_unit_id,
    'move_id', p_move_id,
    'case_id', p_transfer_case_id,
    'kind', CASE WHEN move.id IS NOT NULL THEN move.kind ELSE 'owner_transfer' END,
    'state', CASE WHEN move.id IS NOT NULL THEN move.status ELSE transfer.stage END,
    'parties', coalesce(parties, '[]'::jsonb),
    'checks', jsonb_build_array(
      jsonb_build_object(
        'key', 'actual_completion',
        'state', CASE
          WHEN move.id IS NOT NULL AND move.status = 'completed'
            OR transfer.id IS NOT NULL AND transfer.stage = 'completed'
          THEN 'cleared' ELSE 'pending' END
      ),
      jsonb_build_object('key', 'agreement', 'state', agreement_state),
      jsonb_build_object('key', 'handover', 'state', handover_state),
      jsonb_build_object('key', 'dues', 'state',
        CASE WHEN dues IS NULL THEN 'not_checked' ELSE dues ->> 'status' END)
    ),
    'dues', dues,
    'sources', sources
  );
END;
$$;
REVOKE ALL ON FUNCTION private.tenancy_transition_projection(uuid, uuid, uuid, uuid, boolean)
  FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION public.tenancy_transition_review_get(
  p_society_id uuid, p_move_id uuid DEFAULT NULL, p_case_id uuid DEFAULT NULL
)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  target_unit_id uuid;
  review public.tenancy_transition_reviews;
  is_admin boolean;
  is_committee boolean;
  is_party boolean := false;
  projection jsonb;
BEGIN
  PERFORM private.tenancy_authorize(
    p_society_id, ARRAY['admin', 'committee', 'resident']::text[], false
  );
  IF (p_move_id IS NULL) = (p_case_id IS NULL) THEN
    RAISE EXCEPTION 'Choose one move or transfer case.' USING ERRCODE = '22023';
  END IF;
  IF p_move_id IS NOT NULL THEN
    SELECT unit_id INTO target_unit_id FROM public.tenancy_moves
    WHERE society_id = p_society_id AND id = p_move_id;
  ELSE
    SELECT unit_id INTO target_unit_id FROM public.tenancy_transfer_cases
    WHERE society_id = p_society_id AND id = p_case_id;
  END IF;
  IF target_unit_id IS NULL THEN RAISE EXCEPTION 'Transition review not found.' USING ERRCODE = 'P0002'; END IF;
  is_admin := private.has_role(p_society_id, ARRAY['admin']::text[]);
  is_committee := private.has_role(
    p_society_id, ARRAY['committee']::text[]
  ) AND NOT is_admin;
  SELECT * INTO review FROM public.tenancy_transition_reviews
  WHERE society_id = p_society_id AND (
    p_move_id IS NOT NULL AND move_id = p_move_id
    OR p_case_id IS NOT NULL AND transfer_case_id = p_case_id
  ) ORDER BY review_version DESC, created_at DESC LIMIT 1;
  IF review.id IS NOT NULL THEN
    SELECT EXISTS (
      SELECT 1 FROM public.memberships AS membership
      WHERE membership.society_id = p_society_id
        AND membership.id = ANY(review.party_membership_ids)
        AND membership.user_id = auth.uid()
        AND membership.status = 'active'
        AND 'resident' = ANY(membership.roles)
    ) INTO is_party;
  ELSIF p_move_id IS NOT NULL THEN
    is_party := private.tenancy_can_read_move(p_society_id, p_move_id);
  ELSE
    is_party := private.tenancy_transfer_can_read(p_society_id, p_case_id);
  END IF;
  IF NOT is_admin AND NOT is_party
    AND NOT is_committee
  THEN RAISE EXCEPTION 'Transition review not found.' USING ERRCODE = 'P0002'; END IF;
  projection := private.tenancy_transition_projection(
    p_society_id, target_unit_id, p_move_id, p_case_id, is_admin
  );
  IF NOT is_admin THEN
    projection := projection || jsonb_build_object(
      'parties', CASE WHEN is_committee THEN '[]'::jsonb
        ELSE projection -> 'parties' END,
      'dues', CASE WHEN projection -> 'dues' IS NULL THEN NULL ELSE jsonb_build_object(
          'status', projection -> 'dues' ->> 'status',
          'checked_at', projection -> 'dues' ->> 'checked_at'
        ) END
    );
  END IF;
  RETURN projection || jsonb_build_object(
    'review_id', review.id,
    'review_version', coalesce(review.review_version, 0),
    'can_manage', is_admin,
    'party_projection', NOT is_admin,
    'admins', CASE WHEN is_admin THEN COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'id', membership.id,
        'name', coalesce(profile.full_name, profile.email)
      ) ORDER BY profile.full_name, membership.id)
      FROM public.memberships AS membership
      JOIN public.profiles AS profile ON profile.id = membership.user_id
      WHERE membership.society_id = p_society_id
        AND membership.status = 'active' AND 'admin' = ANY(membership.roles)
    ), '[]'::jsonb) ELSE '[]'::jsonb END
  );
END;
$$;

CREATE FUNCTION private.tenancy_transition_review_capture()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  target_unit_id uuid;
  target_move_id uuid;
  target_case_id uuid;
  target_handover_id uuid;
  party_ids uuid[];
  previous_version integer;
BEGIN
  target_unit_id := NEW.unit_id;
  IF TG_TABLE_NAME = 'tenancy_moves' THEN
    IF NEW.status <> 'completed' OR OLD.status = 'completed' THEN RETURN NEW; END IF;
    target_move_id := NEW.id;
    SELECT coalesce(array_agg(DISTINCT party_id), ARRAY[]::uuid[]) INTO party_ids
    FROM (
      SELECT NEW.tenant_membership_id AS party_id
      UNION
      SELECT occupant.membership_id FROM public.unit_occupants AS occupant
      WHERE occupant.society_id = NEW.society_id AND occupant.unit_id = NEW.unit_id
        AND occupant.relationship = 'owner'
    ) AS parties;
    SELECT handover.id INTO target_handover_id FROM public.unit_handovers AS handover
    WHERE handover.society_id = NEW.society_id AND handover.move_id = NEW.id
    ORDER BY handover.created_at DESC, handover.id DESC LIMIT 1;
  ELSE
    IF NEW.stage <> 'completed' OR OLD.stage = 'completed' THEN RETURN NEW; END IF;
    target_case_id := NEW.id;
    SELECT coalesce(array_agg(DISTINCT party.membership_id), ARRAY[]::uuid[])
    INTO party_ids
    FROM public.tenancy_transfer_parties AS party
    WHERE party.society_id = NEW.society_id AND party.case_id = NEW.id
      AND party.active AND party.membership_id IS NOT NULL;
    SELECT handover.id INTO target_handover_id FROM public.unit_handovers AS handover
    WHERE handover.society_id = NEW.society_id AND handover.transfer_case_id = NEW.id
    ORDER BY handover.created_at DESC, handover.id DESC LIMIT 1;
  END IF;
  SELECT coalesce(max(review.review_version), 0) INTO previous_version
  FROM public.tenancy_transition_reviews AS review
  WHERE review.society_id = NEW.society_id
    AND (review.move_id = target_move_id OR review.transfer_case_id = target_case_id);
  INSERT INTO public.tenancy_transition_reviews (
    society_id, unit_id, move_id, transfer_case_id, handover_id,
    review_version, state, party_membership_ids, source_snapshot, created_by
  ) VALUES (
    NEW.society_id, target_unit_id, target_move_id, target_case_id, target_handover_id,
    previous_version + 1, 'completed', coalesce(party_ids, ARRAY[]::uuid[]),
    private.tenancy_transition_projection(
      NEW.society_id, target_unit_id, target_move_id, target_case_id, false
    ),
    coalesce(auth.uid(), NEW.updated_by)
  );
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION private.tenancy_transition_review_capture()
  FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER tenancy_moves_transition_review_capture
  AFTER UPDATE OF status ON public.tenancy_moves
  FOR EACH ROW EXECUTE FUNCTION private.tenancy_transition_review_capture();
CREATE TRIGGER tenancy_transfer_cases_transition_review_capture
  AFTER UPDATE OF stage ON public.tenancy_transfer_cases
  FOR EACH ROW EXECUTE FUNCTION private.tenancy_transition_review_capture();

REVOKE ALL ON FUNCTION public.tenancy_transition_review_get(uuid, uuid, uuid)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.tenancy_transition_review_get(uuid, uuid, uuid)
  TO authenticated;
