-- Complete P82 atomic request approval and exact availability watches.

CREATE TABLE public.amenity_request_items (
  id uuid PRIMARY KEY DEFAULT extensions.gen_random_uuid(),
  society_id uuid NOT NULL,
  request_id uuid NOT NULL,
  amenity_id uuid NOT NULL,
  slot_id uuid NOT NULL,
  local_date date NOT NULL,
  guest_count integer NOT NULL CHECK (guest_count BETWEEN 1 AND 10000),
  expected_updated_at timestamptz NOT NULL,
  status text NOT NULL
    CHECK (status IN ('pending', 'approved', 'rejected', 'cancelled'))
    DEFAULT 'pending',
  booking_id uuid,
  position integer NOT NULL CHECK (position BETWEEN 1 AND 5),
  CONSTRAINT amenity_request_items_request_fkey
    FOREIGN KEY (society_id, request_id)
    REFERENCES public.amenity_requests (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT amenity_request_items_slot_fkey
    FOREIGN KEY (society_id, amenity_id, slot_id)
    REFERENCES public.amenity_slots (society_id, amenity_id, id) ON DELETE RESTRICT,
  CONSTRAINT amenity_request_items_booking_fkey
    FOREIGN KEY (society_id, booking_id)
    REFERENCES public.amenity_bookings (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT amenity_request_items_booking_check
    CHECK (
      (status = 'approved' AND booking_id IS NOT NULL)
      OR (status <> 'approved' AND booking_id IS NULL)
    ),
  UNIQUE (society_id, request_id, amenity_id, slot_id, local_date),
  UNIQUE (society_id, request_id, position),
  UNIQUE (society_id, id)
);

CREATE INDEX amenity_request_items_request_idx
  ON public.amenity_request_items (society_id, request_id, position);
ALTER TABLE public.amenity_request_items ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.amenity_request_items
  FROM PUBLIC, anon, authenticated, service_role;
CREATE POLICY amenity_request_items_no_direct_access
  ON public.amenity_request_items FOR ALL TO authenticated
  USING (false) WITH CHECK (false);

INSERT INTO public.amenity_request_items (
  society_id,
  request_id,
  amenity_id,
  slot_id,
  local_date,
  guest_count,
  expected_updated_at,
  status,
  position
)
SELECT
  request.society_id,
  request.id,
  request.amenity_id,
  request.slot_id,
  request.local_date,
  request.guest_count,
  amenity.updated_at,
  request.status,
  1
FROM public.amenity_requests AS request
JOIN public.amenities AS amenity
  ON amenity.society_id = request.society_id
  AND amenity.id = request.amenity_id;

ALTER TABLE public.amenity_watches
  ADD COLUMN guest_count integer NOT NULL DEFAULT 1
    CHECK (guest_count BETWEEN 1 AND 10000);

CREATE FUNCTION public.amenity_request_bundle_create(
  p_society_id uuid,
  p_unit_id uuid,
  p_rules_accepted boolean,
  p_items jsonb,
  p_client_request_id uuid,
  p_request_id text
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  request_id uuid;
  item jsonb;
  first_item jsonb;
  position integer := 0;
  amenity public.amenities%ROWTYPE;
BEGIN
  PERFORM private.amenity_authorize(p_society_id, false, true);
  IF NOT private.has_role(p_society_id, ARRAY['resident', 'admin']::text[])
    OR NOT private.occupies_unit(p_unit_id)
  THEN
    RAISE EXCEPTION 'Active unit occupancy is required.' USING ERRCODE = '42501';
  END IF;
  IF jsonb_typeof(p_items) <> 'array'
    OR jsonb_array_length(p_items) NOT BETWEEN 1 AND 5
    OR NOT p_rules_accepted
  THEN
    RAISE EXCEPTION 'Choose one to five rooms and acknowledge every rule.'
      USING ERRCODE = '22023';
  END IF;
  SELECT id INTO request_id
  FROM public.amenity_requests
  WHERE society_id = p_society_id
    AND requested_by = auth.uid()
    AND client_request_id = p_client_request_id;
  IF request_id IS NOT NULL THEN RETURN request_id; END IF;
  first_item := p_items -> 0;
  SELECT * INTO amenity
  FROM public.amenities
  WHERE society_id = p_society_id
    AND id = (first_item ->> 'amenity_id')::uuid
    AND active;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Amenity not found.' USING ERRCODE = 'P0002';
  END IF;
  INSERT INTO public.amenity_requests (
    society_id, amenity_id, slot_id, unit_id, requested_by,
    local_date, guest_count, rules_accepted, client_request_id, updated_by
  ) VALUES (
    p_society_id,
    amenity.id,
    (first_item ->> 'slot_id')::uuid,
    p_unit_id,
    auth.uid(),
    (first_item ->> 'date')::date,
    (first_item ->> 'guest_count')::integer,
    true,
    p_client_request_id,
    auth.uid()
  )
  RETURNING id INTO request_id;
  FOR item IN SELECT value FROM jsonb_array_elements(p_items) LOOP
    position := position + 1;
    SELECT * INTO amenity
    FROM public.amenities
    WHERE society_id = p_society_id
      AND id = (item ->> 'amenity_id')::uuid
      AND active
    FOR KEY SHARE;
    IF NOT FOUND OR (item ->> 'guest_count')::integer NOT BETWEEN 1 AND amenity.guest_capacity THEN
      RAISE EXCEPTION 'Check the selected room, date and guest count.'
        USING ERRCODE = '23514';
    END IF;
    INSERT INTO public.amenity_request_items (
      society_id, request_id, amenity_id, slot_id, local_date,
      guest_count, expected_updated_at, position
    )
    SELECT
      p_society_id,
      request_id,
      amenity.id,
      slot.id,
      (item ->> 'date')::date,
      (item ->> 'guest_count')::integer,
      amenity.updated_at,
      position
    FROM public.amenity_slots AS slot
    WHERE slot.society_id = p_society_id
      AND slot.id = (item ->> 'slot_id')::uuid
      AND slot.amenity_id = amenity.id
      AND slot.active
      AND extract(dow FROM (item ->> 'date')::date)::smallint = slot.weekday;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Choose a valid slot for every room.' USING ERRCODE = '23514';
    END IF;
  END LOOP;
  PERFORM private.create_notification(
    p_society_id,
    membership.user_id,
    'amenity_request',
    'Amenity request waiting for review',
    'Review the unreserved room bundle and confirm only currently available dates.',
    'amenity_admin',
    request_id,
    p_request_id
  )
  FROM public.memberships AS membership
  WHERE membership.society_id = p_society_id
    AND membership.status = 'active'
    AND membership.roles @> ARRAY['admin']::text[]
  GROUP BY membership.user_id;
  RETURN request_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.amenity_request_create(
  p_society_id uuid,
  p_amenity_id uuid,
  p_slot_id uuid,
  p_date date,
  p_unit_id uuid,
  p_guest_count integer,
  p_rules_accepted boolean,
  p_client_request_id uuid,
  p_request_id text
) RETURNS uuid
LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
  SELECT public.amenity_request_bundle_create(
    p_society_id,
    p_unit_id,
    p_rules_accepted,
    jsonb_build_array(jsonb_build_object(
      'amenity_id', p_amenity_id,
      'slot_id', p_slot_id,
      'date', p_date,
      'guest_count', p_guest_count
    )),
    p_client_request_id,
    p_request_id
  )
$$;

CREATE FUNCTION public.amenity_request_approval_preview(
  p_society_id uuid,
  p_request_id uuid
) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  request public.amenity_requests%ROWTYPE;
  item_row public.amenity_request_items%ROWTYPE;
  slot public.amenity_slots%ROWTYPE;
  amenity public.amenities%ROWTYPE;
  zone text;
  result jsonb := '[]'::jsonb;
  conflict jsonb;
BEGIN
  PERFORM private.amenity_authorize(p_society_id, true, false);
  SELECT * INTO request
  FROM public.amenity_requests
  WHERE society_id = p_society_id AND id = p_request_id AND status = 'pending';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Request not found.' USING ERRCODE = 'P0002';
  END IF;
  SELECT timezone INTO zone FROM public.societies WHERE id = p_society_id;
  FOR item_row IN
    SELECT *
    FROM public.amenity_request_items
    WHERE society_id = p_society_id AND request_id = request.id
    ORDER BY position
  LOOP
    SELECT * INTO slot
    FROM public.amenity_slots
    WHERE society_id = p_society_id
      AND id = item_row.slot_id
      AND active;
    SELECT * INTO amenity
    FROM public.amenities
    WHERE society_id = p_society_id
      AND id = item_row.amenity_id
      AND active;
    conflict := private.amenity_reservation_conflict(
      p_society_id,
      item_row.amenity_id,
      (item_row.local_date + slot.starts_local) AT TIME ZONE zone
        - amenity.setup_minutes * interval '1 minute',
      (item_row.local_date + slot.ends_local) AT TIME ZONE zone
        + amenity.cleanup_minutes * interval '1 minute',
      item_row.guest_count,
      NULL
    );
    result := result || jsonb_build_array(jsonb_build_object(
      'item_id', item_row.id,
      'amenity_id', item_row.amenity_id,
      'date', item_row.local_date,
      'guest_count', item_row.guest_count,
      'available', conflict IS NULL,
      'conflict', conflict,
      'rules_changed', (
        SELECT amenity.updated_at IS DISTINCT FROM item_row.expected_updated_at
        FROM public.amenities AS amenity
        WHERE amenity.society_id = p_society_id
          AND amenity.id = item_row.amenity_id
      ),
      'competing_request_ids', COALESCE((
        SELECT jsonb_agg(other.request_id ORDER BY other.request_id)
        FROM public.amenity_request_items AS other
        JOIN public.amenity_requests AS other_request
          ON other_request.society_id = other.society_id
          AND other_request.id = other.request_id
        WHERE other.society_id = p_society_id
          AND other.request_id <> request.id
          AND other.amenity_id = item_row.amenity_id
          AND other.slot_id = item_row.slot_id
          AND other.local_date = item_row.local_date
          AND other_request.status = 'pending'
      ), '[]'::jsonb)
    ));
  END LOOP;
  RETURN jsonb_build_object(
    'request_id', request.id,
    'version', request.version,
    'items', result,
    'available', NOT EXISTS (
      SELECT 1
      FROM jsonb_array_elements(result) AS value
      WHERE NOT (value ->> 'available')::boolean
        OR (value ->> 'rules_changed')::boolean
    )
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.amenity_request_decide(
  p_society_id uuid,
  p_request_id uuid,
  p_decision text,
  p_reason text,
  p_expected_version integer,
  p_client_request_id uuid,
  p_trace_id text
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  request public.amenity_requests%ROWTYPE;
  item_row public.amenity_request_items%ROWTYPE;
  amenity public.amenities%ROWTYPE;
  saved_booking_id uuid;
  clean_reason text;
  original_claims jsonb;
BEGIN
  PERFORM private.amenity_authorize(p_society_id, true, true);
  IF p_decision NOT IN ('approved', 'rejected', 'cancelled') THEN
    RAISE EXCEPTION 'Choose a valid request decision.' USING ERRCODE = '22023';
  END IF;
  clean_reason := private.core_toolkit_clean_text(
    p_reason, 500, 'the decision reason', p_decision = 'rejected'
  );
  SELECT * INTO request
  FROM public.amenity_requests
  WHERE society_id = p_society_id AND id = p_request_id
  FOR UPDATE;
  IF NOT FOUND OR request.status <> 'pending'
    OR p_expected_version IS NULL
    OR request.version <> p_expected_version
  THEN
    RAISE EXCEPTION 'The request changed. Refresh before deciding.'
      USING ERRCODE = '40001';
  END IF;
  IF p_decision = 'approved' THEN
    original_claims := COALESCE(
      NULLIF(current_setting('request.jwt.claims', true), '')::jsonb,
      jsonb_build_object('role', 'authenticated')
    );
    PERFORM set_config(
      'request.jwt.claims',
      (original_claims || jsonb_build_object(
        'sub', request.requested_by,
        'role', 'authenticated'
      ))::text,
      true
    );
    FOR item_row IN
      SELECT *
      FROM public.amenity_request_items
      WHERE society_id = p_society_id AND request_id = request.id
      ORDER BY position
      FOR UPDATE
    LOOP
      SELECT * INTO amenity
      FROM public.amenities
      WHERE society_id = p_society_id AND id = item_row.amenity_id
      FOR UPDATE;
      IF amenity.updated_at IS DISTINCT FROM item_row.expected_updated_at THEN
        RAISE EXCEPTION 'Facility rules changed. Preview the request again.'
          USING ERRCODE = '40001';
      END IF;
      saved_booking_id := public.amenity_book(
        p_society_id,
        item_row.amenity_id,
        item_row.slot_id,
        item_row.local_date,
        request.unit_id,
        item_row.guest_count,
        request.rules_accepted,
        item_row.expected_updated_at,
        extensions.gen_random_uuid(),
        p_trace_id
      );
      UPDATE public.amenity_request_items
      SET status = 'approved', booking_id = saved_booking_id
      WHERE society_id = p_society_id AND id = item_row.id;
    END LOOP;
    PERFORM set_config('request.jwt.claims', original_claims::text, true);
  ELSIF p_decision IN ('rejected', 'cancelled') THEN
    UPDATE public.amenity_request_items
    SET status = p_decision
    WHERE society_id = p_society_id AND request_id = request.id;
  END IF;
  UPDATE public.amenity_requests
  SET
    status = p_decision,
    decision_reason = clean_reason,
    decided_at = clock_timestamp(),
    decided_by = auth.uid(),
    version = version + 1,
    updated_by = auth.uid()
  WHERE society_id = p_society_id AND id = request.id;
  IF p_decision = 'rejected' THEN
    INSERT INTO public.amenity_watches (
      society_id, unit_id, watched_by, amenity_id, slot_id, local_date,
      any_time, source_request_id, guest_count, client_request_id
    )
    SELECT
      request.society_id,
      request.unit_id,
      request.requested_by,
      request_item.amenity_id,
      request_item.slot_id,
      request_item.local_date,
      false,
      request.id,
      request_item.guest_count,
      extensions.gen_random_uuid()
    FROM public.amenity_request_items AS request_item
    WHERE request_item.society_id = request.society_id
      AND request_item.request_id = request.id
    ON CONFLICT (
      society_id, watched_by, amenity_id,
      COALESCE(slot_id, '00000000-0000-0000-0000-000000000000'::uuid),
      local_date, any_time
    ) WHERE active
    DO UPDATE
    SET source_request_id = EXCLUDED.source_request_id,
        guest_count = EXCLUDED.guest_count;
  END IF;
  PERFORM private.create_notification(
    p_society_id,
    request.requested_by,
    'amenity_request',
    CASE WHEN p_decision = 'approved'
      THEN 'Amenity request approved'
      WHEN p_decision = 'rejected'
        THEN 'Amenity request not available'
      ELSE 'Amenity request cancelled'
    END,
    CASE WHEN p_decision = 'approved'
      THEN 'The approved room set is now reserved. Review the saved bookings.'
      ELSE COALESCE(clean_reason, 'The request is closed.')
    END,
    'amenity_request',
    request.id,
    p_trace_id
  );
  PERFORM private.core_toolkit_audit(
    p_society_id,
    'amenity_request_decide',
    'amenity_request',
    request.id::text,
    NULL,
    jsonb_build_object('decision', p_decision, 'reason', clean_reason),
    p_trace_id
  );
  RETURN request.id;
END;
$$;

CREATE FUNCTION public.amenity_watch_save(
  p_society_id uuid,
  p_amenity_id uuid,
  p_slot_id uuid,
  p_date date,
  p_unit_id uuid,
  p_any_time boolean,
  p_source_request_id uuid,
  p_guest_count integer,
  p_client_request_id uuid
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  watch_id uuid;
BEGIN
  PERFORM private.amenity_authorize(p_society_id, false, true);
  IF NOT private.has_role(p_society_id, ARRAY['admin', 'resident']::text[])
    OR NOT private.occupies_unit(p_unit_id)
  THEN
    RAISE EXCEPTION 'Active unit occupancy is required.' USING ERRCODE = '42501';
  END IF;
  IF (p_any_time = true) <> (p_slot_id IS NULL)
    OR p_guest_count IS NULL
    OR p_guest_count NOT BETWEEN 1 AND 10000
  THEN
    RAISE EXCEPTION 'Choose one slot or any time, with a valid guest count.'
      USING ERRCODE = '22023';
  END IF;
  IF p_date < private.housekeeping_local_date(p_society_id) THEN
    RAISE EXCEPTION 'Choose today or a future date.' USING ERRCODE = '22023';
  END IF;
  INSERT INTO public.amenity_watches (
    society_id, unit_id, watched_by, amenity_id, slot_id, local_date,
    any_time, source_request_id, guest_count, client_request_id
  ) VALUES (
    p_society_id, p_unit_id, auth.uid(), p_amenity_id, p_slot_id, p_date,
    p_any_time, p_source_request_id, p_guest_count, p_client_request_id
  )
  ON CONFLICT (
    society_id, watched_by, amenity_id,
    COALESCE(slot_id, '00000000-0000-0000-0000-000000000000'::uuid),
    local_date, any_time
  ) WHERE active
  DO UPDATE
  SET guest_count = EXCLUDED.guest_count, ended_at = NULL
  RETURNING id INTO watch_id;
  RETURN watch_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.amenity_watch_save(
  p_society_id uuid,
  p_amenity_id uuid,
  p_slot_id uuid,
  p_date date,
  p_unit_id uuid,
  p_any_time boolean,
  p_source_request_id uuid,
  p_client_request_id uuid
) RETURNS uuid
LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
  SELECT public.amenity_watch_save(
    p_society_id,
    p_amenity_id,
    p_slot_id,
    p_date,
    p_unit_id,
    p_any_time,
    p_source_request_id,
    1,
    p_client_request_id
  )
$$;

CREATE OR REPLACE FUNCTION public.amenity_availability_alerts_run(
  p_society_id uuid,
  p_amenity_id uuid,
  p_slot_id uuid,
  p_date date,
  p_request_id text
) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  watch public.amenity_watches%ROWTYPE;
  slot public.amenity_slots%ROWTYPE;
  amenity public.amenities%ROWTYPE;
  zone text;
  start_at timestamptz;
  end_at timestamptz;
  conflict jsonb;
  sent integer := 0;
BEGIN
  PERFORM private.amenity_authorize(p_society_id, false, false);
  SELECT timezone INTO zone FROM public.societies WHERE id = p_society_id;
  SELECT * INTO slot
  FROM public.amenity_slots
  WHERE society_id = p_society_id
    AND amenity_id = p_amenity_id
    AND id = p_slot_id
    AND active;
  SELECT * INTO amenity
  FROM public.amenities
  WHERE society_id = p_society_id AND id = p_amenity_id AND active;
  IF slot.id IS NULL OR amenity.id IS NULL THEN RETURN 0; END IF;
  start_at := (p_date + slot.starts_local) AT TIME ZONE zone;
  end_at := (p_date + slot.ends_local) AT TIME ZONE zone;
  FOR watch IN
    SELECT *
    FROM public.amenity_watches
    WHERE society_id = p_society_id
      AND amenity_id = p_amenity_id
      AND local_date = p_date
      AND active
      AND (any_time OR slot_id = p_slot_id)
    FOR UPDATE SKIP LOCKED
  LOOP
    IF start_at <= clock_timestamp()
      OR start_at < clock_timestamp() + amenity.lead_minutes * interval '1 minute'
      OR (
        amenity.horizon_days IS NOT NULL
        AND p_date > private.housekeeping_local_date(p_society_id) + amenity.horizon_days
      )
      OR private.amenity_household_limit_reached(
        p_society_id, p_amenity_id, watch.unit_id, p_date, NULL
      ) IS NOT NULL
    THEN
      CONTINUE;
    END IF;
    conflict := private.amenity_reservation_conflict(
      p_society_id,
      p_amenity_id,
      start_at - amenity.setup_minutes * interval '1 minute',
      end_at + amenity.cleanup_minutes * interval '1 minute',
      watch.guest_count,
      NULL
    );
    IF conflict IS NULL THEN
      UPDATE public.amenity_watches
      SET active = false, ended_at = clock_timestamp(), notified_at = clock_timestamp()
      WHERE society_id = p_society_id AND id = watch.id;
      PERFORM private.create_notification(
        p_society_id,
        watch.watched_by,
        'amenity_available',
        'Facility availability opened',
        'The selected facility is currently bookable for the requested party. Nothing was reserved.',
        'amenity_booking',
        watch.amenity_id,
        p_request_id
      );
      sent := sent + 1;
    END IF;
  END LOOP;
  RETURN sent;
END;
$$;

CREATE OR REPLACE FUNCTION public.amenity_requests_get(p_society_id uuid)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM private.amenity_authorize(p_society_id, false, false);
  RETURN COALESCE((
    SELECT jsonb_agg(
      jsonb_build_object(
        'id', request.id,
        'amenity_id', request.amenity_id,
        'amenity_name', amenity.name,
        'slot_id', request.slot_id,
        'unit_id', request.unit_id,
        'local_date', request.local_date,
        'guest_count', request.guest_count,
        'status', request.status,
        'decision_reason', request.decision_reason,
        'version', request.version,
        'created_at', request.created_at,
        'items', COALESCE((
          SELECT jsonb_agg(
            jsonb_build_object(
              'id', item.id,
              'amenity_id', item.amenity_id,
              'amenity_name', item_amenity.name,
              'slot_id', item.slot_id,
              'local_date', item.local_date,
              'guest_count', item.guest_count,
              'status', item.status,
              'booking_id', item.booking_id,
              'position', item.position
            ) ORDER BY item.position
          )
          FROM public.amenity_request_items AS item
          JOIN public.amenities AS item_amenity
            ON item_amenity.society_id = item.society_id
            AND item_amenity.id = item.amenity_id
          WHERE item.society_id = request.society_id
            AND item.request_id = request.id
        ), '[]'::jsonb)
      ) ORDER BY request.created_at DESC, request.id
    )
    FROM public.amenity_requests AS request
    JOIN public.amenities AS amenity
      ON amenity.society_id = request.society_id
      AND amenity.id = request.amenity_id
    WHERE request.society_id = p_society_id
      AND (
        private.has_role(p_society_id, ARRAY['admin']::text[])
        OR request.requested_by = auth.uid()
      )
  ), '[]'::jsonb);
END;
$$;

REVOKE ALL ON FUNCTION public.amenity_request_bundle_create(
  uuid, uuid, boolean, jsonb, uuid, text
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.amenity_request_bundle_create(
  uuid, uuid, boolean, jsonb, uuid, text
) TO authenticated;
REVOKE ALL ON FUNCTION public.amenity_request_approval_preview(uuid, uuid)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.amenity_request_approval_preview(uuid, uuid)
  TO authenticated;
REVOKE ALL ON FUNCTION public.amenity_watch_save(
  uuid, uuid, uuid, date, uuid, boolean, uuid, integer, uuid
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.amenity_watch_save(
  uuid, uuid, uuid, date, uuid, boolean, uuid, integer, uuid
) TO authenticated;
