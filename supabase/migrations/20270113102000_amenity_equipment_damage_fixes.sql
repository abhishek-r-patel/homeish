-- Complete P82 inspection assignment, equipment stock/charges and disputed damage resolution.

ALTER TABLE public.amenity_reservations
  ADD COLUMN assigned_supervisor_membership_id uuid,
  ADD CONSTRAINT amenity_reservations_supervisor_fkey
    FOREIGN KEY (society_id, assigned_supervisor_membership_id)
    REFERENCES public.memberships (society_id, id) ON DELETE RESTRICT;

CREATE INDEX amenity_reservations_supervisor_idx
  ON public.amenity_reservations (
    society_id,
    assigned_supervisor_membership_id,
    actual_starts_at
  );

ALTER TABLE public.amenity_equipment
  ADD COLUMN unavailable_quantity integer NOT NULL DEFAULT 0
    CHECK (unavailable_quantity >= 0),
  ADD CONSTRAINT amenity_equipment_unavailable_check
    CHECK (unavailable_quantity <= quantity);

ALTER TABLE public.amenity_equipment_reservations
  ADD COLUMN charge_ledger_id bigint UNIQUE,
  ADD COLUMN deposit_total_paise bigint NOT NULL DEFAULT 0
    CHECK (deposit_total_paise BETWEEN 0 AND 9007199254740991),
  ADD COLUMN fee_total_paise bigint NOT NULL DEFAULT 0
    CHECK (fee_total_paise BETWEEN 0 AND 9007199254740991);

ALTER TABLE public.amenity_damage_events
  DROP CONSTRAINT amenity_damage_events_action_check,
  ADD CONSTRAINT amenity_damage_events_action_check CHECK (
    action IN ('opened', 'responded', 'resolved', 'settled', 'held', 'cancelled')
  );

ALTER TABLE public.amenity_damage_cases
  ADD COLUMN resolution_note text
    CHECK (
      resolution_note IS NULL
      OR (
        resolution_note = btrim(resolution_note)
        AND char_length(resolution_note) BETWEEN 5 AND 1000
      )
    );

CREATE OR REPLACE FUNCTION private.amenity_can_inspect_reservation(
  p_society_id uuid,
  p_reservation_id uuid
) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT private.has_role(p_society_id, ARRAY['admin']::text[])
    OR EXISTS (
      SELECT 1
      FROM public.amenity_reservations AS reservation
      JOIN public.memberships AS membership
        ON membership.society_id = reservation.society_id
        AND membership.id = reservation.assigned_supervisor_membership_id
      WHERE reservation.society_id = p_society_id
        AND reservation.id = p_reservation_id
        AND membership.user_id = auth.uid()
        AND membership.status = 'active'
        AND membership.roles @> ARRAY['hk_supervisor']::text[]
    )
$$;

CREATE FUNCTION public.amenity_inspection_assignment_save(
  p_society_id uuid,
  p_reservation_id uuid,
  p_membership_id uuid,
  p_request_id text
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  reservation public.amenity_reservations%ROWTYPE;
BEGIN
  PERFORM private.amenity_authorize(p_society_id, true, true);
  SELECT * INTO reservation
  FROM public.amenity_reservations
  WHERE society_id = p_society_id AND id = p_reservation_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Reservation not found.' USING ERRCODE = 'P0002';
  END IF;
  IF p_membership_id IS NOT NULL AND NOT EXISTS (
    SELECT 1
    FROM public.memberships
    WHERE society_id = p_society_id
      AND id = p_membership_id
      AND status = 'active'
      AND roles @> ARRAY['hk_supervisor']::text[]
  ) THEN
    RAISE EXCEPTION 'Assign an active housekeeping supervisor.'
      USING ERRCODE = '22023';
  END IF;
  UPDATE public.amenity_reservations
  SET assigned_supervisor_membership_id = p_membership_id,
      version = version + 1
  WHERE society_id = p_society_id AND id = reservation.id;
  INSERT INTO public.audit_logs (
    society_id, actor_id, actor_role, action, entity_type, entity_id,
    "after", request_id
  ) VALUES (
    p_society_id, auth.uid(), 'admin', 'amenity.inspection.assign',
    'amenity_reservation', reservation.id::text,
    jsonb_build_object('supervisor_membership_id', p_membership_id),
    p_request_id
  );
  RETURN reservation.id;
END;
$$;

CREATE FUNCTION public.amenity_inspection_supervisors_get(p_society_id uuid)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM private.amenity_authorize(p_society_id, true, false);
  RETURN COALESCE((
    SELECT jsonb_agg(
      jsonb_build_object(
        'membership_id', membership.id,
        'user_id', membership.user_id,
        'name', profile.full_name
      ) ORDER BY profile.full_name, membership.id
    )
    FROM public.memberships AS membership
    JOIN public.profiles AS profile
      ON profile.id = membership.user_id
    WHERE membership.society_id = p_society_id
      AND membership.status = 'active'
      AND membership.roles @> ARRAY['hk_supervisor']::text[]
  ), '[]'::jsonb);
END;
$$;

CREATE OR REPLACE FUNCTION public.amenity_reservations_get(
  p_society_id uuid,
  p_date date
) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  zone text;
BEGIN
  IF NOT private.amenity_can_inspect(p_society_id)
    AND NOT private.has_role(
      p_society_id,
      ARRAY['admin', 'committee', 'resident']::text[]
    )
  THEN
    RAISE EXCEPTION 'Reservation access is unavailable.' USING ERRCODE = '42501';
  END IF;
  SELECT timezone INTO zone FROM public.societies WHERE id = p_society_id;
  RETURN COALESCE((
    SELECT jsonb_agg(
      jsonb_build_object(
        'id', reservation.id,
        'booking_id', reservation.booking_id,
        'amenity_id', reservation.amenity_id,
        'amenity_name', amenity.name,
        'unit_id', reservation.unit_id,
        'unit_number', unit.number,
        'actual_starts_at', reservation.actual_starts_at,
        'actual_ends_at', reservation.actual_ends_at,
        'guest_count', reservation.guest_count,
        'attendee_count', reservation.attendee_count,
        'assigned_supervisor_membership_id',
          reservation.assigned_supervisor_membership_id,
        'status', reservation.status,
        'version', reservation.version,
        'equipment', COALESCE((
          SELECT jsonb_agg(
            jsonb_build_object(
              'id', item.id,
              'equipment_id', item.equipment_id,
              'name', equipment.name,
              'quantity', item.quantity,
              'issued_quantity', item.issued_quantity,
              'returned_quantity', item.returned_quantity,
              'status', item.status,
              'version', item.version
            ) ORDER BY equipment.name, item.id
          )
          FROM public.amenity_equipment_reservations AS item
          JOIN public.amenity_equipment AS equipment
            ON equipment.society_id = item.society_id
            AND equipment.id = item.equipment_id
          WHERE item.society_id = reservation.society_id
            AND item.reservation_id = reservation.id
        ), '[]'::jsonb)
      ) ORDER BY reservation.actual_starts_at, reservation.id
    )
    FROM public.amenity_reservations AS reservation
    JOIN public.amenities AS amenity
      ON amenity.society_id = reservation.society_id
      AND amenity.id = reservation.amenity_id
    JOIN public.units AS unit
      ON unit.society_id = reservation.society_id
      AND unit.id = reservation.unit_id
    WHERE reservation.society_id = p_society_id
      AND (reservation.actual_starts_at AT TIME ZONE zone)::date = p_date
      AND (
        private.has_role(p_society_id, ARRAY['admin', 'committee']::text[])
        OR private.amenity_can_inspect_reservation(p_society_id, reservation.id)
        OR private.occupies_unit(reservation.unit_id)
      )
  ), '[]'::jsonb);
END;
$$;

CREATE OR REPLACE FUNCTION public.amenity_equipment_get(p_society_id uuid)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NOT private.amenity_can_inspect(p_society_id)
    AND NOT private.has_role(
      p_society_id,
      ARRAY['admin', 'committee', 'resident']::text[]
    )
  THEN
    RAISE EXCEPTION 'Equipment access is unavailable.' USING ERRCODE = '42501';
  END IF;
  RETURN COALESCE((
    SELECT jsonb_agg(
      jsonb_build_object(
        'id', equipment.id,
        'amenity_id', equipment.amenity_id,
        'name', equipment.name,
        'quantity', equipment.quantity,
        'unavailable_quantity', equipment.unavailable_quantity,
        'fee_paise', equipment.fee_paise,
        'deposit_paise', equipment.deposit_paise,
        'active', equipment.active,
        'version', equipment.version,
        'updated_at', equipment.updated_at
      ) ORDER BY equipment.name, equipment.id
    )
    FROM public.amenity_equipment AS equipment
    WHERE equipment.society_id = p_society_id
  ), '[]'::jsonb);
END;
$$;

CREATE OR REPLACE FUNCTION public.amenity_equipment_reserve(
  p_society_id uuid,
  p_equipment_id uuid,
  p_reservation_id uuid,
  p_quantity integer,
  p_client_request_id uuid,
  p_request_id text
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  equipment public.amenity_equipment%ROWTYPE;
  reservation public.amenity_reservations%ROWTYPE;
  booking public.amenity_bookings%ROWTYPE;
  equipment_reservation public.amenity_equipment_reservations%ROWTYPE;
  occupied integer;
  hire_enabled boolean;
  total_fee bigint;
  total_deposit bigint;
  charge_id bigint;
BEGIN
  PERFORM private.amenity_authorize(p_society_id, false, true);
  SELECT * INTO reservation
  FROM public.amenity_reservations
  WHERE society_id = p_society_id AND id = p_reservation_id
    AND status IN ('awaiting_deposit', 'confirmed')
  FOR UPDATE;
  IF NOT FOUND OR (
    NOT private.has_role(p_society_id, ARRAY['admin']::text[])
    AND reservation.booked_by <> auth.uid()
  ) THEN
    RAISE EXCEPTION 'Choose your current facility reservation.'
      USING ERRCODE = '42501';
  END IF;
  SELECT * INTO booking
  FROM public.amenity_bookings
  WHERE society_id = p_society_id AND id = reservation.booking_id;
  SELECT * INTO equipment
  FROM public.amenity_equipment
  WHERE society_id = p_society_id AND id = p_equipment_id
    AND active
  FOR UPDATE;
  IF NOT FOUND OR p_quantity NOT BETWEEN 1 AND equipment.quantity THEN
    RAISE EXCEPTION 'Choose available equipment quantity.' USING ERRCODE = '22023';
  END IF;
  SELECT COALESCE((settings ->> 'equipment_hire_enabled')::boolean, false)
  INTO hire_enabled
  FROM public.module_configs
  WHERE society_id = p_society_id AND module_key = 'amenity';
  total_fee := equipment.fee_paise * p_quantity;
  total_deposit := equipment.deposit_paise * p_quantity;
  IF NOT hire_enabled AND (total_fee > 0 OR total_deposit > 0) THEN
    RAISE EXCEPTION 'Paid equipment hire is off. Choose free equipment.'
      USING ERRCODE = '23514';
  END IF;
  SELECT COALESCE(sum(item.quantity), 0)::integer INTO occupied
  FROM public.amenity_equipment_reservations AS item
  JOIN public.amenity_reservations AS other
    ON other.society_id = item.society_id
    AND other.id = item.reservation_id
  WHERE item.society_id = p_society_id
    AND item.equipment_id = p_equipment_id
    AND item.status IN ('reserved', 'issued')
    AND other.reserved_starts_at < reservation.reserved_ends_at
    AND other.reserved_ends_at > reservation.reserved_starts_at;
  IF occupied + p_quantity + equipment.unavailable_quantity > equipment.quantity THEN
    RAISE EXCEPTION 'Equipment stock is unavailable for this interval.'
      USING ERRCODE = '23P01';
  END IF;
  SELECT * INTO equipment_reservation
  FROM public.amenity_equipment_reservations
  WHERE society_id = p_society_id
    AND created_by = auth.uid()
    AND client_request_id = p_client_request_id;
  IF FOUND THEN RETURN equipment_reservation.id; END IF;
  IF total_fee > 0 THEN
    IF NOT private.module_enabled(p_society_id, 'billing') THEN
      RAISE EXCEPTION 'Paid equipment requires Billing.' USING ERRCODE = '23514';
    END IF;
    INSERT INTO public.billing_ledger_entries (
      society_id, unit_id, kind, direction, amount_paise, reason, created_by
    ) VALUES (
      p_society_id, booking.unit_id, 'adjustment', 'debit', total_fee,
      'Amenity equipment ' || equipment.name || ': ' || p_quantity,
      auth.uid()
    ) RETURNING id INTO charge_id;
  END IF;
  IF total_deposit > 0 THEN
    IF NOT private.module_enabled(p_society_id, 'expense') THEN
      RAISE EXCEPTION 'Equipment deposits require Accounts.' USING ERRCODE = '23514';
    END IF;
    IF EXISTS (
      SELECT 1
      FROM private.amenity_deposit_totals(p_society_id, booking.id) AS totals
      WHERE totals.received_paise > 0
        OR totals.refunded_paise > 0
        OR totals.deducted_paise > 0
    ) THEN
      RAISE EXCEPTION 'Add equipment deposits before recording deposit receipts.'
        USING ERRCODE = '23514';
    END IF;
    INSERT INTO public.amenity_booking_deposits (
      booking_id, society_id, original_amount_paise, current_amount_paise,
      required_before_confirmation, created_by, updated_by
    ) VALUES (
      booking.id, p_society_id, total_deposit, total_deposit,
      true, auth.uid(), auth.uid()
    )
    ON CONFLICT (booking_id) DO UPDATE
    SET
      original_amount_paise = amenity_booking_deposits.original_amount_paise + EXCLUDED.original_amount_paise,
      current_amount_paise = amenity_booking_deposits.current_amount_paise + EXCLUDED.current_amount_paise,
      required_before_confirmation =
        amenity_booking_deposits.required_before_confirmation
        OR EXCLUDED.required_before_confirmation,
      updated_by = auth.uid();
  END IF;
  INSERT INTO public.amenity_equipment_reservations (
    society_id, equipment_id, reservation_id, quantity,
    fee_paise, deposit_paise, fee_total_paise, deposit_total_paise,
    charge_ledger_id, client_request_id, created_by, updated_by
  ) VALUES (
    p_society_id, equipment.id, reservation.id, p_quantity,
    equipment.fee_paise, equipment.deposit_paise, total_fee, total_deposit,
    charge_id, p_client_request_id, auth.uid(), auth.uid()
  )
  RETURNING * INTO equipment_reservation;
  INSERT INTO public.amenity_equipment_events (
    society_id, equipment_reservation_id, action, quantity,
    note, changed_by, request_id
  ) VALUES (
    p_society_id, equipment_reservation.id, 'reserved',
    p_quantity, 'Reserved for the linked facility booking', auth.uid(), p_request_id
  );
  RETURN equipment_reservation.id;
END;
$$;

CREATE OR REPLACE FUNCTION public.amenity_equipment_transition(
  p_society_id uuid,
  p_equipment_reservation_id uuid,
  p_action text,
  p_quantity integer,
  p_note text,
  p_evidence_path text,
  p_expected_version integer,
  p_request_id text
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  item public.amenity_equipment_reservations%ROWTYPE;
  reservation public.amenity_reservations%ROWTYPE;
  equipment public.amenity_equipment%ROWTYPE;
  next_status text;
BEGIN
  SELECT * INTO item
  FROM public.amenity_equipment_reservations
  WHERE society_id = p_society_id AND id = p_equipment_reservation_id
  FOR UPDATE;
  IF NOT FOUND OR p_expected_version IS NULL OR item.version <> p_expected_version THEN
    RAISE EXCEPTION 'Equipment reservation changed.' USING ERRCODE = '40001';
  END IF;
  SELECT * INTO reservation
  FROM public.amenity_reservations
  WHERE society_id = p_society_id AND id = item.reservation_id;
  SELECT * INTO equipment
  FROM public.amenity_equipment
  WHERE society_id = p_society_id AND id = item.equipment_id
  FOR UPDATE;
  IF NOT private.amenity_can_inspect_reservation(p_society_id, reservation.id) THEN
    RAISE EXCEPTION 'Only an administrator or assigned supervisor can record equipment.'
      USING ERRCODE = '42501';
  END IF;
  IF p_action = 'issued' THEN
    IF item.status <> 'reserved'
      OR p_quantity <> item.quantity
      OR item.issued_quantity <> 0
    THEN
      RAISE EXCEPTION 'Issue the full reserved quantity once.' USING ERRCODE = '22023';
    END IF;
    next_status := 'issued';
  ELSIF p_action = 'returned' THEN
    IF item.status <> 'issued'
      OR item.returned_quantity + p_quantity > item.issued_quantity
    THEN
      RAISE EXCEPTION 'Return no more than the issued quantity.' USING ERRCODE = '22023';
    END IF;
    next_status := CASE
      WHEN item.returned_quantity + p_quantity = item.issued_quantity
        THEN 'returned'
      ELSE 'issued'
    END;
  ELSIF p_action IN ('missing', 'damaged') THEN
    IF item.status NOT IN ('reserved', 'issued') OR p_quantity > item.quantity THEN
      RAISE EXCEPTION 'This equipment cannot be marked unavailable.' USING ERRCODE = '22023';
    END IF;
    IF p_evidence_path IS NULL
      OR length(btrim(p_evidence_path)) NOT BETWEEN 1 AND 500
    THEN
      RAISE EXCEPTION 'Add evidence for missing or damaged equipment.'
        USING ERRCODE = '22023';
    END IF;
    UPDATE public.amenity_equipment
    SET unavailable_quantity = unavailable_quantity + p_quantity
    WHERE society_id = p_society_id AND id = equipment.id;
    next_status := p_action;
  ELSE
    RAISE EXCEPTION 'Choose a valid equipment action.' USING ERRCODE = '22023';
  END IF;
  UPDATE public.amenity_equipment_reservations
  SET
    issued_quantity = CASE
      WHEN p_action = 'issued' THEN p_quantity ELSE issued_quantity
    END,
    returned_quantity = CASE
      WHEN p_action = 'returned' THEN returned_quantity + p_quantity
      ELSE returned_quantity
    END,
    status = next_status,
    version = version + 1,
    updated_by = auth.uid()
  WHERE society_id = p_society_id AND id = item.id
  RETURNING * INTO item;
  INSERT INTO public.amenity_equipment_events (
    society_id, equipment_reservation_id, action, quantity,
    note, evidence_path, changed_by, request_id
  ) VALUES (
    p_society_id, item.id, p_action, p_quantity,
    p_note, p_evidence_path, auth.uid(), p_request_id
  );
  IF p_action IN ('missing', 'damaged') THEN
    PERFORM private.create_notification(
      p_society_id,
      future.booked_by,
      'amenity_equipment',
      'Reserved equipment needs review',
      'An item became unavailable. Ask for an equivalent replacement, replan or cancellation.',
      'amenity_booking',
      future.id,
      p_request_id
    )
    FROM public.amenity_equipment_reservations AS future_item
    JOIN public.amenity_reservations AS future
      ON future.society_id = future_item.society_id
      AND future.id = future_item.reservation_id
    WHERE future_item.society_id = p_society_id
      AND future_item.equipment_id = item.equipment_id
      AND future_item.id <> item.id
      AND future_item.status IN ('reserved', 'issued')
      AND future.actual_starts_at > clock_timestamp()
    GROUP BY future.booked_by, future.id;
  END IF;
  RETURN item.id;
END;
$$;

CREATE OR REPLACE FUNCTION public.amenity_check_record(
  p_society_id uuid,
  p_reservation_id uuid,
  p_phase text,
  p_attendee_count integer,
  p_note text,
  p_evidence_path text,
  p_client_request_id uuid,
  p_request_id text
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  check_id uuid;
BEGIN
  IF NOT private.amenity_can_inspect_reservation(
    p_society_id, p_reservation_id
  ) THEN
    RAISE EXCEPTION 'Only an administrator or assigned supervisor can record condition.'
      USING ERRCODE = '42501';
  END IF;
  IF p_phase NOT IN ('before', 'attendance', 'after')
    OR (p_attendee_count IS NOT NULL AND p_attendee_count NOT BETWEEN 0 AND 10000)
  THEN
    RAISE EXCEPTION 'Choose a valid check phase and count.' USING ERRCODE = '22023';
  END IF;
  SELECT id INTO check_id
  FROM public.amenity_checks
  WHERE society_id = p_society_id
    AND recorded_by = auth.uid()
    AND client_request_id = p_client_request_id;
  IF check_id IS NOT NULL THEN RETURN check_id; END IF;
  INSERT INTO public.amenity_checks (
    society_id, reservation_id, phase, attendee_count, note,
    evidence_path, recorded_by, client_request_id
  ) VALUES (
    p_society_id, p_reservation_id, p_phase, p_attendee_count, p_note,
    p_evidence_path, auth.uid(), p_client_request_id
  )
  RETURNING id INTO check_id;
  IF p_phase = 'attendance' THEN
    UPDATE public.amenity_reservations
    SET
      status = CASE WHEN p_attendee_count = 0 THEN 'no_show' ELSE 'used' END,
      version = version + 1
    WHERE society_id = p_society_id AND id = p_reservation_id;
  END IF;
  RETURN check_id;
END;
$$;

CREATE FUNCTION public.amenity_facility_summary_get(p_society_id uuid)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  zone text;
BEGIN
  IF NOT private.has_role(
    p_society_id, ARRAY['admin', 'committee']::text[]
  ) THEN
    RAISE EXCEPTION 'Facility summary is unavailable.' USING ERRCODE = '42501';
  END IF;
  SELECT timezone INTO zone FROM public.societies WHERE id = p_society_id;
  RETURN jsonb_build_object(
    'upcoming_reservations', (
      SELECT count(*)
      FROM public.amenity_reservations
      WHERE society_id = p_society_id
        AND status IN ('awaiting_deposit', 'confirmed')
        AND actual_starts_at >= clock_timestamp()
    ),
    'equipment_returns_due', (
      SELECT count(*)
      FROM public.amenity_equipment_reservations AS item
      JOIN public.amenity_reservations AS reservation
        ON reservation.society_id = item.society_id
        AND reservation.id = item.reservation_id
      WHERE item.society_id = p_society_id
        AND item.status IN ('reserved', 'issued')
        AND reservation.actual_ends_at <= clock_timestamp()
    ),
    'open_damage_reviews', (
      SELECT count(*)
      FROM public.amenity_damage_cases
      WHERE society_id = p_society_id
        AND status IN ('awaiting_response', 'agreed', 'disputed')
    ),
    'today_reservations', (
      SELECT count(*)
      FROM public.amenity_reservations
      WHERE society_id = p_society_id
        AND (actual_starts_at AT TIME ZONE zone)::date =
          private.housekeeping_local_date(p_society_id)
    )
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.amenity_damage_open(
  p_society_id uuid,
  p_reservation_id uuid,
  p_amount_paise bigint,
  p_evidence_path text,
  p_reason text,
  p_client_request_id uuid,
  p_request_id text
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  reservation public.amenity_reservations%ROWTYPE;
  booking public.amenity_bookings%ROWTYPE;
  damage public.amenity_damage_cases%ROWTYPE;
  clean_reason text;
BEGIN
  IF NOT private.amenity_can_inspect_reservation(
    p_society_id, p_reservation_id
  ) THEN
    RAISE EXCEPTION 'Only an administrator or assigned supervisor may report damage.'
      USING ERRCODE = '42501';
  END IF;
  clean_reason := private.core_toolkit_clean_text(
    p_reason, 1000, 'the damage reason', true
  );
  SELECT * INTO reservation
  FROM public.amenity_reservations
  WHERE society_id = p_society_id AND id = p_reservation_id
  FOR UPDATE;
  SELECT * INTO booking
  FROM public.amenity_bookings
  WHERE society_id = p_society_id AND id = reservation.booking_id;
  IF NOT FOUND OR p_amount_paise NOT BETWEEN 1 AND 9007199254740991
    OR p_evidence_path IS NULL
    OR NOT p_evidence_path ~ ('^' || p_society_id::text || '/amenity-deposits/')
  THEN
    RAISE EXCEPTION 'Attach private evidence to a current booking and valid amount.'
      USING ERRCODE = '22023';
  END IF;
  SELECT * INTO damage
  FROM public.amenity_damage_cases
  WHERE society_id = p_society_id
    AND created_by = auth.uid()
    AND client_request_id = p_client_request_id;
  IF FOUND THEN RETURN damage.id; END IF;
  INSERT INTO public.amenity_damage_cases (
    society_id, reservation_id, booking_id, amount_paise,
    evidence_path, reason, response_deadline,
    client_request_id, created_by, updated_by
  ) VALUES (
    p_society_id, reservation.id, booking.id, p_amount_paise,
    p_evidence_path, clean_reason, clock_timestamp() + interval '7 days',
    p_client_request_id, auth.uid(), auth.uid()
  )
  RETURNING * INTO damage;
  INSERT INTO public.amenity_damage_events (
    society_id, case_id, action, after, changed_by, request_id
  ) VALUES (
    p_society_id, damage.id, 'opened', to_jsonb(damage), auth.uid(), p_request_id
  );
  PERFORM private.create_notification(
    p_society_id,
    occupant_membership.user_id,
    'amenity_damage',
    'Facility damage report opened',
    'Review the private report and agree or dispute it. Silence is not an admission.',
    'amenity_booking',
    booking.id,
    p_request_id
  )
  FROM public.unit_occupants AS occupant
  JOIN public.memberships AS occupant_membership
    ON occupant_membership.society_id = occupant.society_id
    AND occupant_membership.id = occupant.membership_id
  WHERE occupant.society_id = p_society_id
    AND occupant.unit_id = booking.unit_id
    AND occupant.status = 'active'
    AND occupant_membership.status = 'active'
  GROUP BY occupant_membership.user_id;
  RETURN damage.id;
END;
$$;

CREATE FUNCTION public.amenity_damage_resolve(
  p_society_id uuid,
  p_case_id uuid,
  p_resolved_amount_paise bigint,
  p_note text,
  p_expected_version integer,
  p_client_request_id uuid,
  p_request_id text
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  damage public.amenity_damage_cases%ROWTYPE;
  original_amount bigint;
  clean_note text;
BEGIN
  PERFORM private.amenity_authorize(p_society_id, true, true);
  clean_note := private.core_toolkit_clean_text(
    p_note, 1000, 'the dispute resolution note', true
  );
  SELECT * INTO damage
  FROM public.amenity_damage_cases
  WHERE society_id = p_society_id AND id = p_case_id
  FOR UPDATE;
  IF NOT FOUND OR damage.status <> 'disputed'
    OR p_expected_version IS NULL OR damage.version <> p_expected_version
    OR p_resolved_amount_paise NOT BETWEEN 0 AND damage.amount_paise
  THEN
    RAISE EXCEPTION 'Refresh the disputed damage case and enter a valid resolution.'
      USING ERRCODE = '40001';
  END IF;
  original_amount := damage.amount_paise;
  UPDATE public.amenity_damage_cases
  SET
    amount_paise = CASE
      WHEN p_resolved_amount_paise = 0 THEN damage.amount_paise
      ELSE p_resolved_amount_paise
    END,
    status = CASE WHEN p_resolved_amount_paise = 0 THEN 'cancelled' ELSE 'agreed' END,
    resolution_note = clean_note,
    version = version + 1,
    updated_by = auth.uid()
  WHERE society_id = p_society_id AND id = damage.id
  RETURNING * INTO damage;
  INSERT INTO public.amenity_damage_events (
    society_id, case_id, action, before, after, changed_by, request_id
  ) VALUES (
    p_society_id, damage.id, 'resolved',
    jsonb_build_object('status', 'disputed', 'amount_paise', original_amount),
    to_jsonb(damage), auth.uid(), p_request_id
  );
  RETURN damage.id;
END;
$$;

CREATE OR REPLACE FUNCTION public.amenity_damage_settle(
  p_society_id uuid,
  p_case_id uuid,
  p_expected_version integer,
  p_client_request_id uuid,
  p_request_id text
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  damage public.amenity_damage_cases%ROWTYPE;
  booking public.amenity_bookings%ROWTYPE;
  reservation public.amenity_reservations%ROWTYPE;
  totals record;
  mode text;
  deduction bigint;
  fine_amount bigint;
  refund bigint;
  deposit_event uuid;
  fine jsonb;
  fine_bill uuid;
  can_finance boolean;
BEGIN
  PERFORM private.amenity_authorize(p_society_id, true, true);
  SELECT * INTO damage
  FROM public.amenity_damage_cases
  WHERE society_id = p_society_id AND id = p_case_id
  FOR UPDATE;
  SELECT * INTO booking
  FROM public.amenity_bookings
  WHERE society_id = p_society_id AND id = damage.booking_id;
  SELECT * INTO reservation
  FROM public.amenity_reservations
  WHERE society_id = p_society_id AND id = damage.reservation_id;
  IF NOT FOUND OR damage.version <> p_expected_version
    OR damage.status NOT IN ('awaiting_response', 'agreed')
  THEN
    RAISE EXCEPTION 'This damage case cannot be settled yet.' USING ERRCODE = '40001';
  END IF;
  IF damage.status = 'awaiting_response'
    AND clock_timestamp() < damage.response_deadline
  THEN
    RAISE EXCEPTION 'Wait until the seven-day response window ends.'
      USING ERRCODE = '23514';
  END IF;
  mode := reservation.damage_mode;
  SELECT * INTO totals
  FROM private.amenity_deposit_totals(p_society_id, booking.id);
  deduction := CASE
    WHEN mode = 'deposit_first' THEN least(damage.amount_paise, COALESCE(totals.held_paise, 0))
    ELSE 0
  END;
  fine_amount := damage.amount_paise - deduction;
  refund := CASE
    WHEN mode = 'full_fine' THEN COALESCE(totals.held_paise, 0)
    ELSE 0
  END;
  can_finance := private.module_enabled(p_society_id, 'billing')
    AND EXISTS (
      SELECT 1
      FROM public.unit_occupants AS occupant
      WHERE occupant.society_id = p_society_id
        AND occupant.unit_id = booking.unit_id
        AND occupant.status = 'active'
    );
  IF fine_amount > 0 AND NOT can_finance THEN
    UPDATE public.amenity_damage_cases
    SET
      status = 'manual_required',
      settlement_mode = mode,
      deduction_paise = deduction,
      fine_paise = fine_amount,
      refund_paise = refund,
      settled_at = clock_timestamp(),
      settled_by = auth.uid(),
      version = version + 1,
      updated_by = auth.uid()
    WHERE society_id = p_society_id AND id = damage.id
    RETURNING * INTO damage;
    INSERT INTO public.amenity_damage_events (
      society_id, case_id, action, after, changed_by, request_id
    ) VALUES (
      p_society_id, damage.id, 'held', to_jsonb(damage), auth.uid(), p_request_id
    );
    RETURN jsonb_build_object(
      'status', 'manual_required',
      'deduction_paise', deduction,
      'fine_paise', fine_amount,
      'refund_paise', refund,
      'settlement_mode', mode
    );
  END IF;
  IF deduction > 0 THEN
    deposit_event := public.amenity_deposit_event_record(
      p_society_id, booking.id, 'deduction', deduction, current_date,
      NULL, NULL, damage.reason, damage.evidence_path,
      p_client_request_id, p_request_id
    );
  END IF;
  IF fine_amount > 0 THEN
    fine := public.billing_fine_add(
      p_society_id, booking.unit_id, fine_amount,
      'Amenity damage: ' || damage.reason, current_date, p_request_id
    );
    fine_bill := (fine ->> 'bill_id')::uuid;
  END IF;
  UPDATE public.amenity_damage_cases
  SET
    status = 'settled',
    settlement_mode = mode,
    deduction_paise = deduction,
    fine_paise = fine_amount,
    refund_paise = refund,
    deposit_event_id = deposit_event,
    fine_bill_id = fine_bill,
    settled_at = clock_timestamp(),
    settled_by = auth.uid(),
    version = version + 1,
    updated_by = auth.uid()
  WHERE society_id = p_society_id AND id = damage.id
  RETURNING * INTO damage;
  INSERT INTO public.amenity_damage_events (
    society_id, case_id, action, after, changed_by, request_id
  ) VALUES (
    p_society_id, damage.id, 'settled', to_jsonb(damage), auth.uid(), p_request_id
  );
  RETURN jsonb_build_object(
    'status', 'settled',
    'deduction_paise', deduction,
    'fine_paise', fine_amount,
    'refund_paise', refund,
    'deposit_event_id', deposit_event,
    'fine_bill_id', fine_bill
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.amenity_damage_cases_get(p_society_id uuid)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM private.amenity_authorize(p_society_id, false, false);
  RETURN COALESCE((
    SELECT jsonb_agg(
      jsonb_build_object(
        'id', damage.id,
        'reservation_id', damage.reservation_id,
        'booking_id', damage.booking_id,
        'amount_paise', damage.amount_paise,
        'evidence_path', damage.evidence_path,
        'reason', damage.reason,
        'status', damage.status,
        'response_deadline', damage.response_deadline,
        'household_response', damage.household_response,
        'household_note', damage.household_note,
        'resolution_note', damage.resolution_note,
        'deduction_paise', damage.deduction_paise,
        'fine_paise', damage.fine_paise,
        'refund_paise', damage.refund_paise,
        'settlement_mode', damage.settlement_mode,
        'version', damage.version,
        'created_at', damage.created_at
      ) ORDER BY damage.created_at DESC, damage.id
    )
    FROM public.amenity_damage_cases AS damage
    JOIN public.amenity_bookings AS booking
      ON booking.society_id = damage.society_id
      AND booking.id = damage.booking_id
    WHERE damage.society_id = p_society_id
      AND (
        private.has_role(p_society_id, ARRAY['admin']::text[])
        OR private.amenity_can_inspect_reservation(
          p_society_id, damage.reservation_id
        )
        OR private.occupies_unit(booking.unit_id)
      )
  ), '[]'::jsonb);
END;
$$;

REVOKE ALL ON FUNCTION public.amenity_inspection_assignment_save(
  uuid, uuid, uuid, text
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.amenity_inspection_assignment_save(
  uuid, uuid, uuid, text
) TO authenticated;
REVOKE ALL ON FUNCTION public.amenity_inspection_supervisors_get(uuid)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.amenity_inspection_supervisors_get(uuid)
  TO authenticated;
REVOKE ALL ON FUNCTION public.amenity_damage_resolve(
  uuid, uuid, bigint, text, integer, uuid, text
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.amenity_damage_resolve(
  uuid, uuid, bigint, text, integer, uuid, text
) TO authenticated;
REVOKE ALL ON FUNCTION public.amenity_facility_summary_get(uuid)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.amenity_facility_summary_get(uuid)
  TO authenticated;
