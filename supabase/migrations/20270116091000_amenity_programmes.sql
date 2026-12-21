-- Add class batches and dated venue sessions locked through shared facility reservations.

CREATE TABLE public.amenity_batches (
  id uuid PRIMARY KEY DEFAULT extensions.gen_random_uuid(),
  society_id uuid NOT NULL,
  agreement_id uuid NOT NULL,
  title text NOT NULL
    CHECK (title = btrim(title) AND char_length(title) BETWEEN 1 AND 150),
  booking_mode text NOT NULL
    CHECK (booking_mode IN ('whole_batch', 'drop_in')),
  seat_capacity integer NOT NULL CHECK (seat_capacity BETWEEN 1 AND 10000),
  trial_enabled boolean NOT NULL DEFAULT false,
  status text NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft', 'open', 'suspended', 'closed', 'cancelled')),
  suspended_at timestamptz,
  closed_at timestamptz,
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  client_request_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  created_by uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_by uuid REFERENCES public.profiles (id) ON DELETE RESTRICT,
  CONSTRAINT amenity_batches_agreement_fkey
    FOREIGN KEY (society_id, agreement_id)
    REFERENCES public.amenity_hire_agreements (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT amenity_batches_state_check CHECK (
    (status IN ('draft', 'open') AND suspended_at IS NULL AND closed_at IS NULL)
    OR (status = 'suspended' AND suspended_at IS NOT NULL AND closed_at IS NULL)
    OR (status IN ('closed', 'cancelled') AND closed_at IS NOT NULL)
  ),
  UNIQUE (society_id, id),
  UNIQUE (society_id, created_by, client_request_id)
);
CREATE INDEX amenity_batches_agreement_idx
  ON public.amenity_batches (society_id, agreement_id, status);
CREATE INDEX amenity_batches_created_by_idx ON public.amenity_batches (created_by);
CREATE INDEX amenity_batches_updated_by_idx ON public.amenity_batches (updated_by);

CREATE TABLE public.amenity_sessions (
  id uuid PRIMARY KEY DEFAULT extensions.gen_random_uuid(),
  society_id uuid NOT NULL,
  batch_id uuid NOT NULL,
  primary_reservation_id uuid NOT NULL,
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL CHECK (ends_at > starts_at),
  seat_capacity integer NOT NULL CHECK (seat_capacity BETWEEN 1 AND 10000),
  organiser_guest_count integer NOT NULL DEFAULT 0
    CHECK (organiser_guest_count BETWEEN 0 AND 10000),
  status text NOT NULL DEFAULT 'scheduled'
    CHECK (status IN ('scheduled', 'delivered', 'cancelled', 'no_show')),
  cancelled_fee_paise bigint NOT NULL DEFAULT 0
    CHECK (cancelled_fee_paise BETWEEN 0 AND 9007199254740991),
  delivered_minutes integer
    CHECK (delivered_minutes IS NULL OR delivered_minutes BETWEEN 1 AND 1000000),
  delivered_at timestamptz,
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  client_request_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  created_by uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_by uuid REFERENCES public.profiles (id) ON DELETE RESTRICT,
  CONSTRAINT amenity_sessions_batch_fkey
    FOREIGN KEY (society_id, batch_id)
    REFERENCES public.amenity_batches (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT amenity_sessions_reservation_fkey
    FOREIGN KEY (society_id, primary_reservation_id)
    REFERENCES public.amenity_reservations (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT amenity_sessions_delivery_check CHECK (
    (status = 'delivered' AND delivered_at IS NOT NULL AND delivered_minutes IS NOT NULL)
    OR (status <> 'delivered' AND delivered_at IS NULL AND delivered_minutes IS NULL)
  ),
  UNIQUE (society_id, id),
  UNIQUE (society_id, primary_reservation_id),
  UNIQUE (society_id, created_by, client_request_id)
);
CREATE INDEX amenity_sessions_batch_time_idx
  ON public.amenity_sessions (society_id, batch_id, starts_at, status);
CREATE INDEX amenity_sessions_created_by_idx ON public.amenity_sessions (created_by);
CREATE INDEX amenity_sessions_updated_by_idx ON public.amenity_sessions (updated_by);

CREATE TABLE public.amenity_session_reservations (
  society_id uuid NOT NULL,
  session_id uuid NOT NULL,
  reservation_id uuid NOT NULL,
  CONSTRAINT amenity_session_reservations_session_fkey
    FOREIGN KEY (society_id, session_id)
    REFERENCES public.amenity_sessions (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT amenity_session_reservations_reservation_fkey
    FOREIGN KEY (society_id, reservation_id)
    REFERENCES public.amenity_reservations (society_id, id) ON DELETE RESTRICT,
  PRIMARY KEY (society_id, session_id, reservation_id),
  UNIQUE (society_id, reservation_id)
);
CREATE INDEX amenity_session_reservations_session_idx
  ON public.amenity_session_reservations (society_id, session_id);

CREATE TABLE public.amenity_session_equipment (
  society_id uuid NOT NULL,
  session_id uuid NOT NULL,
  equipment_id uuid NOT NULL,
  quantity integer NOT NULL CHECK (quantity BETWEEN 1 AND 10000),
  CONSTRAINT amenity_session_equipment_session_fkey
    FOREIGN KEY (society_id, session_id)
    REFERENCES public.amenity_sessions (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT amenity_session_equipment_equipment_fkey
    FOREIGN KEY (society_id, equipment_id)
    REFERENCES public.amenity_equipment (society_id, id) ON DELETE RESTRICT,
  PRIMARY KEY (society_id, session_id, equipment_id)
);
CREATE INDEX amenity_session_equipment_equipment_idx
  ON public.amenity_session_equipment (society_id, equipment_id);

ALTER TABLE public.amenity_batches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.amenity_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.amenity_session_reservations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.amenity_session_equipment ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE
  public.amenity_batches,
  public.amenity_sessions,
  public.amenity_session_reservations,
  public.amenity_session_equipment
FROM PUBLIC, anon, authenticated, service_role;
CREATE POLICY amenity_batches_no_direct_access
  ON public.amenity_batches FOR ALL TO authenticated USING (false) WITH CHECK (false);
CREATE POLICY amenity_sessions_no_direct_access
  ON public.amenity_sessions FOR ALL TO authenticated USING (false) WITH CHECK (false);
CREATE POLICY amenity_session_reservations_no_direct_access
  ON public.amenity_session_reservations FOR ALL TO authenticated USING (false) WITH CHECK (false);
CREATE POLICY amenity_session_equipment_no_direct_access
  ON public.amenity_session_equipment FOR ALL TO authenticated USING (false) WITH CHECK (false);
CREATE TRIGGER amenity_batches_set_updated_at
  BEFORE UPDATE ON public.amenity_batches
  FOR EACH ROW EXECUTE FUNCTION private.set_updated_at_and_actor();
CREATE TRIGGER amenity_batches_no_delete
  BEFORE DELETE ON public.amenity_batches
  FOR EACH ROW EXECUTE FUNCTION private.reject_append_only_mutation();
CREATE TRIGGER amenity_sessions_set_updated_at
  BEFORE UPDATE ON public.amenity_sessions
  FOR EACH ROW EXECUTE FUNCTION private.set_updated_at_and_actor();
CREATE TRIGGER amenity_sessions_no_delete
  BEFORE DELETE ON public.amenity_sessions
  FOR EACH ROW EXECUTE FUNCTION private.reject_append_only_mutation();
CREATE TRIGGER amenity_session_reservations_no_delete
  BEFORE DELETE ON public.amenity_session_reservations
  FOR EACH ROW EXECUTE FUNCTION private.reject_append_only_mutation();
CREATE TRIGGER amenity_session_equipment_no_delete
  BEFORE DELETE ON public.amenity_session_equipment
  FOR EACH ROW EXECUTE FUNCTION private.reject_append_only_mutation();

CREATE FUNCTION public.amenity_batch_save(
  p_society_id uuid,
  p_batch_id uuid,
  p_agreement_id uuid,
  p_title text,
  p_booking_mode text,
  p_seat_capacity integer,
  p_trial_enabled boolean,
  p_open boolean,
  p_expected_version integer,
  p_client_request_id uuid,
  p_request_id text
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  batch public.amenity_batches;
  result_id uuid;
BEGIN
  PERFORM private.amenity_authorize(p_society_id, true, true);
  IF NOT EXISTS (
    SELECT 1 FROM public.amenity_hire_agreements
    WHERE society_id = p_society_id
      AND id = p_agreement_id
      AND status IN ('draft', 'active')
  ) THEN
    RAISE EXCEPTION 'Choose an available hire agreement.' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO batch
  FROM public.amenity_batches
  WHERE society_id = p_society_id AND id = p_batch_id
  FOR UPDATE;
  IF p_batch_id IS NULL THEN
    INSERT INTO public.amenity_batches (
      society_id, agreement_id, title, booking_mode, seat_capacity,
      trial_enabled, status, client_request_id, created_by, updated_by
    ) VALUES (
      p_society_id, p_agreement_id, btrim(p_title), p_booking_mode,
      p_seat_capacity, p_trial_enabled,
      CASE WHEN p_open THEN 'open' ELSE 'draft' END,
      p_client_request_id, auth.uid(), auth.uid()
    )
    ON CONFLICT (society_id, created_by, client_request_id) DO NOTHING
    RETURNING id INTO result_id;
    IF result_id IS NULL THEN
      SELECT id INTO result_id
      FROM public.amenity_batches
      WHERE society_id = p_society_id
        AND created_by = auth.uid()
        AND client_request_id = p_client_request_id;
      RETURN result_id;
    END IF;
  ELSE
    IF NOT FOUND OR batch.version IS DISTINCT FROM p_expected_version
      OR batch.status IN ('closed', 'cancelled')
    THEN
      RAISE EXCEPTION 'Batch changed. Refresh and retry.' USING ERRCODE = '40001';
    END IF;
    UPDATE public.amenity_batches
    SET
      title = btrim(p_title),
      booking_mode = p_booking_mode,
      seat_capacity = p_seat_capacity,
      trial_enabled = p_trial_enabled,
      status = CASE WHEN p_open THEN 'open' ELSE status END,
      version = version + 1,
      updated_at = clock_timestamp(),
      updated_by = auth.uid()
    WHERE society_id = p_society_id AND id = p_batch_id
    RETURNING id INTO result_id;
  END IF;
  INSERT INTO public.audit_logs (
    society_id, actor_id, actor_role, action, entity_type, entity_id,
    "after", request_id
  ) VALUES (
    p_society_id, auth.uid(), 'admin', 'amenity.programme_batch.save',
    'amenity_batch', result_id::text,
    jsonb_build_object(
      'booking_mode', p_booking_mode,
      'seat_capacity', p_seat_capacity
    ),
    p_request_id
  );
  RETURN result_id;
END;
$$;
REVOKE ALL ON FUNCTION public.amenity_batch_save(
  uuid, uuid, uuid, text, text, integer, boolean, boolean, integer, uuid, text
) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.amenity_batch_save(
  uuid, uuid, uuid, text, text, integer, boolean, boolean, integer, uuid, text
) TO authenticated;

CREATE FUNCTION public.amenity_programme_session_save(
  p_society_id uuid,
  p_batch_id uuid,
  p_amenity_ids uuid[],
  p_starts_at timestamptz,
  p_ends_at timestamptz,
  p_seat_capacity integer,
  p_organiser_guest_count integer,
  p_equipment jsonb,
  p_client_request_id uuid,
  p_request_id text
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  batch public.amenity_batches;
  amenity public.amenities;
  amenity_id uuid;
  equipment_id uuid;
  equipment_quantity integer;
  reservation_id uuid;
  primary_reservation_id uuid;
  session_id uuid;
  zone text;
  start_reserved timestamptz;
  end_reserved timestamptz;
  conflict jsonb;
  used integer;
  reservation_ids uuid[] := ARRAY[]::uuid[];
BEGIN
  PERFORM private.amenity_authorize(p_society_id, true, true);
  SELECT * INTO batch
  FROM public.amenity_batches
  WHERE society_id = p_society_id
    AND id = p_batch_id
    AND status IN ('draft', 'open')
  FOR UPDATE;
  IF NOT FOUND OR COALESCE(cardinality(p_amenity_ids), 0) < 1
    OR cardinality(p_amenity_ids) > 5
  THEN
    RAISE EXCEPTION 'Choose one to five rooms for an available batch.'
      USING ERRCODE = '22023';
  END IF;
  IF p_starts_at IS NULL OR p_ends_at IS NULL OR p_ends_at <= p_starts_at
    OR p_seat_capacity < 1 OR p_seat_capacity > batch.seat_capacity
    OR p_organiser_guest_count > (
      SELECT programme_guest_limit
      FROM public.amenities
      WHERE society_id = p_society_id AND id = p_amenity_ids[1]
    )
  THEN
    RAISE EXCEPTION 'Check the session time and programme guest limit.'
      USING ERRCODE = '22023';
  END IF;
  SELECT timezone INTO zone FROM public.societies WHERE id = p_society_id;
  FOREACH amenity_id IN ARRAY p_amenity_ids
  LOOP
    SELECT * INTO amenity
    FROM public.amenities
    WHERE society_id = p_society_id AND id = amenity_id AND active
    FOR KEY SHARE;
    IF NOT FOUND OR p_seat_capacity > amenity.capacity THEN
      RAISE EXCEPTION 'A selected room is unavailable for the seats.'
        USING ERRCODE = '22023';
    END IF;
    start_reserved := p_starts_at - amenity.setup_minutes * interval '1 minute';
    end_reserved := p_ends_at + amenity.cleanup_minutes * interval '1 minute';
    conflict := private.amenity_reservation_conflict(
      p_society_id, amenity_id, start_reserved, end_reserved,
      GREATEST(1, p_seat_capacity - 1), NULL
    );
    IF conflict IS NOT NULL THEN
      RAISE EXCEPTION 'A selected room changed. Refresh programme availability.'
        USING ERRCODE = '40001';
    END IF;
  END LOOP;
  FOREACH amenity_id IN ARRAY p_amenity_ids
  LOOP
    SELECT * INTO amenity
    FROM public.amenities
    WHERE society_id = p_society_id AND id = amenity_id;
    INSERT INTO public.amenity_reservations (
      society_id, amenity_id, booking_id, unit_id, booked_by, slot_id,
      actual_starts_at, actual_ends_at, setup_minutes, cleanup_minutes,
      reserved_starts_at, reserved_ends_at, guest_count, booking_mode,
      capacity, status, source_kind, client_request_id
    ) VALUES (
      p_society_id, amenity_id, NULL, NULL, auth.uid(), NULL,
      p_starts_at, p_ends_at, amenity.setup_minutes, amenity.cleanup_minutes,
      p_starts_at - amenity.setup_minutes * interval '1 minute',
      p_ends_at + amenity.cleanup_minutes * interval '1 minute',
      GREATEST(1, p_seat_capacity - 1), amenity.booking_mode,
      amenity.capacity, 'confirmed', 'programme', extensions.gen_random_uuid()
    )
    RETURNING id INTO reservation_id;
    INSERT INTO public.amenity_reservation_spaces (
      society_id, reservation_id, space_amenity_id, capacity, booking_mode
    ) VALUES (
      p_society_id, reservation_id, amenity_id, amenity.capacity,
      amenity.booking_mode
    );
    IF primary_reservation_id IS NULL THEN
      primary_reservation_id := reservation_id;
    END IF;
    reservation_ids := array_append(reservation_ids, reservation_id);
  END LOOP;
  INSERT INTO public.amenity_sessions (
    society_id, batch_id, primary_reservation_id, starts_at, ends_at,
    seat_capacity, organiser_guest_count, client_request_id,
    created_by, updated_by
  ) VALUES (
    p_society_id, p_batch_id, primary_reservation_id, p_starts_at, p_ends_at,
    p_seat_capacity, p_organiser_guest_count, p_client_request_id,
    auth.uid(), auth.uid()
  )
  RETURNING id INTO session_id;
  INSERT INTO public.amenity_session_reservations (
    society_id, session_id, reservation_id
  )
  SELECT p_society_id, session_id, id
  FROM unnest(reservation_ids) AS id;
  IF p_equipment IS NOT NULL THEN
    IF jsonb_typeof(p_equipment) <> 'array' THEN
      RAISE EXCEPTION 'Equipment choices must be an array.' USING ERRCODE = '22023';
    END IF;
    FOR equipment_id, equipment_quantity IN
      SELECT
        (value ->> 'equipmentId')::uuid,
        (value ->> 'quantity')::integer
      FROM jsonb_array_elements(p_equipment) AS value
    LOOP
      SELECT COALESCE(sum(reserved.quantity - reserved.returned_quantity), 0)
      INTO used
      FROM public.amenity_equipment_reservations AS reserved
      JOIN public.amenity_reservations AS other
        ON other.society_id = reserved.society_id
        AND other.id = reserved.reservation_id
      WHERE reserved.society_id = p_society_id
        AND reserved.equipment_id = equipment_id
        AND reserved.status IN ('reserved', 'issued', 'missing')
        AND other.actual_starts_at < p_ends_at
        AND other.actual_ends_at > p_starts_at;
      IF equipment_quantity < 1 OR NOT EXISTS (
        SELECT 1 FROM public.amenity_equipment
        WHERE society_id = p_society_id
          AND id = equipment_id AND active
          AND quantity - used >= equipment_quantity
      ) THEN
        RAISE EXCEPTION 'Requested equipment is unavailable.' USING ERRCODE = '22023';
      END IF;
      INSERT INTO public.amenity_session_equipment (
        society_id, session_id, equipment_id, quantity
      ) VALUES (p_society_id, session_id, equipment_id, equipment_quantity);
      INSERT INTO public.amenity_equipment_reservations (
        society_id, equipment_id, reservation_id, quantity, fee_paise,
        deposit_paise, client_request_id, created_by, updated_by
      )
      SELECT
        p_society_id, equipment.id, primary_reservation_id,
        equipment_quantity, equipment.fee_paise, equipment.deposit_paise,
        extensions.gen_random_uuid(), auth.uid(), auth.uid()
      FROM public.amenity_equipment AS equipment
      WHERE equipment.society_id = p_society_id
        AND equipment.id = equipment_id;
    END LOOP;
  END IF;
  INSERT INTO public.audit_logs (
    society_id, actor_id, actor_role, action, entity_type, entity_id,
    "after", request_id
  ) VALUES (
    p_society_id, auth.uid(), 'admin', 'amenity.programme_session.save',
    'amenity_session', session_id::text,
    jsonb_build_object('amenity_ids', p_amenity_ids, 'seats', p_seat_capacity),
    p_request_id
  );
  RETURN session_id;
END;
$$;
REVOKE ALL ON FUNCTION public.amenity_programme_session_save(
  uuid, uuid, uuid[], timestamptz, timestamptz, integer, integer, jsonb, uuid, text
) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.amenity_programme_session_save(
  uuid, uuid, uuid[], timestamptz, timestamptz, integer, integer, jsonb, uuid, text
) TO authenticated;
