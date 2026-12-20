-- Route current Amenity bookings through P82 reservation locks and household caps.

ALTER TABLE public.amenity_bookings
  DROP CONSTRAINT IF EXISTS amenity_bookings_amenity_id_booking_span_excl;

CREATE OR REPLACE FUNCTION private.amenity_household_limit_reached(
  p_society_id uuid,
  p_amenity_id uuid,
  p_unit_id uuid,
  p_date date
) RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  amenity public.amenities%ROWTYPE;
  zone text;
  count_today integer;
  count_rolling integer;
  count_week integer;
BEGIN
  SELECT * INTO amenity
  FROM public.amenities
  WHERE society_id = p_society_id AND id = p_amenity_id;
  SELECT timezone INTO zone
  FROM public.societies
  WHERE id = p_society_id;
  SELECT count(*) INTO count_today
  FROM public.amenity_reservations AS reservation
  WHERE reservation.society_id = p_society_id
    AND reservation.amenity_id = p_amenity_id
    AND reservation.unit_id = p_unit_id
    AND reservation.status IN ('awaiting_deposit', 'confirmed')
    AND (reservation.actual_starts_at AT TIME ZONE zone)::date = p_date;
  IF amenity.daily_limit IS NOT NULL AND count_today >= amenity.daily_limit THEN
    RETURN jsonb_build_object('kind', 'daily', 'limit', amenity.daily_limit);
  END IF;
  SELECT count(*) INTO count_rolling
  FROM public.amenity_reservations AS reservation
  WHERE reservation.society_id = p_society_id
    AND reservation.amenity_id = p_amenity_id
    AND reservation.unit_id = p_unit_id
    AND reservation.status IN ('awaiting_deposit', 'confirmed')
    AND (reservation.actual_starts_at AT TIME ZONE zone)::date
      BETWEEN p_date - 6 AND p_date;
  IF amenity.rolling_limit IS NOT NULL
    AND count_rolling >= amenity.rolling_limit
  THEN
    RETURN jsonb_build_object('kind', 'rolling', 'limit', amenity.rolling_limit);
  END IF;
  SELECT count(*) INTO count_week
  FROM public.amenity_reservations AS reservation
  WHERE reservation.society_id = p_society_id
    AND reservation.amenity_id = p_amenity_id
    AND reservation.unit_id = p_unit_id
    AND reservation.status IN ('awaiting_deposit', 'confirmed')
    AND date_trunc(
      'week',
      (reservation.actual_starts_at AT TIME ZONE zone)::date
    ) = date_trunc('week', p_date);
  IF amenity.weekly_peak_limit IS NOT NULL
    AND count_week >= amenity.weekly_peak_limit
  THEN
    RETURN jsonb_build_object('kind', 'weekly', 'limit', amenity.weekly_peak_limit);
  END IF;
  RETURN NULL;
END;
$$;

CREATE OR REPLACE FUNCTION public.amenity_book(
  p_society_id uuid,
  p_amenity_id uuid,
  p_slot_id uuid,
  p_date date,
  p_unit_id uuid,
  p_guest_count integer,
  p_rules_accepted boolean,
  p_expected_updated_at timestamptz,
  p_client_request_id uuid,
  p_request_trace text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  amenity public.amenities%ROWTYPE;
  slot public.amenity_slots%ROWTYPE;
  existing public.amenity_bookings%ROWTYPE;
  zone text;
  policy text;
  slot_start timestamptz;
  slot_end timestamptz;
  reserved_start timestamptz;
  reserved_end timestamptz;
  booking_id uuid := extensions.gen_random_uuid();
  charge_id bigint;
  initial_status text;
  reservation_id uuid;
  reservation_conflict jsonb;
  household_limit jsonb;
  lock_key text;
BEGIN
  PERFORM private.amenity_authorize(p_society_id, false, true);
  IF NOT private.has_role(p_society_id, ARRAY['admin', 'resident']::text[])
    OR NOT private.occupies_unit(p_unit_id)
    OR NOT EXISTS (
      SELECT 1
      FROM public.units
      WHERE society_id = p_society_id AND id = p_unit_id AND active
    )
  THEN
    RAISE EXCEPTION 'Active unit occupancy is required.' USING ERRCODE = '42501';
  END IF;
  IF p_client_request_id IS NULL OR p_date IS NULL
    OR p_request_trace IS NULL
    OR char_length(p_request_trace) NOT BETWEEN 1 AND 128
  THEN
    RAISE EXCEPTION 'Check the booking details.' USING ERRCODE = '22023';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(
    p_society_id::text || auth.uid()::text || p_client_request_id::text, 0
  ));
  SELECT * INTO existing
  FROM public.amenity_bookings
  WHERE society_id = p_society_id
    AND booked_by = auth.uid()
    AND client_request_id = p_client_request_id;
  IF FOUND THEN
    SELECT timezone INTO zone FROM public.societies WHERE id = p_society_id;
    IF row(
      existing.amenity_id,
      existing.slot_id,
      (existing.starts_at AT TIME ZONE zone)::date,
      existing.unit_id,
      existing.guest_count,
      existing.rules_accepted
    ) IS DISTINCT FROM row(
      p_amenity_id, p_slot_id, p_date, p_unit_id,
      p_guest_count, p_rules_accepted
    ) THEN
      RAISE EXCEPTION 'Retry details changed.' USING ERRCODE = '23505';
    END IF;
    RETURN existing.id;
  END IF;

  SELECT string_agg(space.id::text, ',' ORDER BY space.id) INTO lock_key
  FROM private.amenity_related_spaces(p_society_id, p_amenity_id) AS space;
  IF lock_key IS NOT NULL THEN
    PERFORM pg_advisory_xact_lock(hashtextextended(
      p_society_id::text || ':' || lock_key, 0
    ));
  END IF;
  SELECT * INTO amenity
  FROM public.amenities
  WHERE society_id = p_society_id AND id = p_amenity_id AND active
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Amenity not found.' USING ERRCODE = 'P0002';
  END IF;
  IF amenity.updated_at IS DISTINCT FROM p_expected_updated_at THEN
    RAISE EXCEPTION 'Rules or price changed. Refresh.' USING ERRCODE = '23505';
  END IF;
  SELECT * INTO slot
  FROM public.amenity_slots
  WHERE society_id = p_society_id
    AND amenity_id = p_amenity_id
    AND id = p_slot_id
    AND active;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Slot not found.' USING ERRCODE = 'P0002';
  END IF;
  IF extract(dow FROM p_date)::smallint <> slot.weekday
    OR p_guest_count IS NULL OR p_guest_count NOT BETWEEN 1 AND amenity.capacity
    OR p_rules_accepted IS NULL OR (amenity.rules <> '' AND NOT p_rules_accepted)
  THEN
    RAISE EXCEPTION 'Check guests and acknowledge the current rules.'
      USING ERRCODE = '23514';
  END IF;
  SELECT timezone INTO zone FROM public.societies WHERE id = p_society_id;
  SELECT coalesce(
    settings ->> 'deposit_confirmation_policy', 'per_amenity'
  ) INTO policy
  FROM public.module_configs
  WHERE society_id = p_society_id AND module_key = 'amenity';
  slot_start := (p_date + slot.starts_local) AT TIME ZONE zone;
  slot_end := (p_date + slot.ends_local) AT TIME ZONE zone;
  reserved_start := slot_start - amenity.setup_minutes * interval '1 minute';
  reserved_end := slot_end + amenity.cleanup_minutes * interval '1 minute';
  IF slot_start < clock_timestamp() + amenity.lead_minutes * interval '1 minute'
    OR slot_end <= slot_start
    OR (amenity.horizon_days IS NOT NULL
      AND p_date > private.housekeeping_local_date(p_society_id) + amenity.horizon_days)
    OR (slot_start AT TIME ZONE zone) IS DISTINCT FROM p_date + slot.starts_local
    OR (slot_end AT TIME ZONE zone) IS DISTINCT FROM p_date + slot.ends_local
  THEN
    RAISE EXCEPTION 'Book a valid local slot inside the configured lead and horizon.'
      USING ERRCODE = '23514';
  END IF;
  household_limit := private.amenity_household_limit_reached(
    p_society_id,
    p_amenity_id,
    p_unit_id,
    p_date
  );
  IF household_limit IS NOT NULL THEN
    RAISE EXCEPTION 'This household reached the configured % booking limit.',
      household_limit ->> 'kind' USING ERRCODE = '23514';
  END IF;
  reservation_conflict := private.amenity_reservation_conflict(
    p_society_id,
    p_amenity_id,
    reserved_start,
    reserved_end,
    p_guest_count,
    NULL
  );
  IF reservation_conflict IS NOT NULL THEN
    RAISE EXCEPTION 'This space is unavailable for the selected interval.'
      USING ERRCODE = '23P01';
  END IF;

  initial_status := CASE
    WHEN amenity.deposit_paise IS NOT NULL
      AND amenity.deposit_required_before_confirmation
      AND policy = 'per_amenity'
      THEN 'awaiting_deposit'
    ELSE 'confirmed'
  END;
  IF initial_status = 'confirmed' AND amenity.fee_paise > 0 THEN
    IF NOT private.module_enabled(p_society_id, 'billing') THEN
      RAISE EXCEPTION 'Paid amenities require billing.' USING ERRCODE = '23514';
    END IF;
    INSERT INTO public.billing_ledger_entries (
      society_id, unit_id, kind, direction, amount_paise, reason, created_by
    ) VALUES (
      p_society_id, p_unit_id, 'adjustment', 'debit',
      amenity.fee_paise,
      'Amenity booking ' || booking_id::text || ': ' || amenity.name,
      auth.uid()
    ) RETURNING id INTO charge_id;
  END IF;
  INSERT INTO public.amenity_bookings (
    id, society_id, amenity_id, slot_id, unit_id, booked_by,
    starts_at, ends_at, amenity_name, capacity, guest_count,
    fee_paise, rules_snapshot, rules_accepted, status,
    charge_ledger_id, client_request_id
  ) VALUES (
    booking_id, p_society_id, p_amenity_id, p_slot_id, p_unit_id, auth.uid(),
    slot_start, slot_end, amenity.name, amenity.capacity, p_guest_count,
    amenity.fee_paise, amenity.rules, p_rules_accepted, initial_status,
    charge_id, p_client_request_id
  );
  INSERT INTO public.amenity_reservations (
    society_id, amenity_id, booking_id, unit_id, booked_by, slot_id,
    actual_starts_at, actual_ends_at, setup_minutes, cleanup_minutes,
    reserved_starts_at, reserved_ends_at, guest_count, booking_mode,
    capacity, status, source_kind, client_request_id
  ) VALUES (
    p_society_id, p_amenity_id, booking_id, p_unit_id, auth.uid(), p_slot_id,
    slot_start, slot_end, amenity.setup_minutes, amenity.cleanup_minutes,
    reserved_start, reserved_end, p_guest_count, amenity.booking_mode,
    amenity.capacity, initial_status, 'booking', p_client_request_id
  )
  RETURNING id INTO reservation_id;
  INSERT INTO public.amenity_reservation_spaces (
    reservation_id, society_id, space_amenity_id, capacity, booking_mode
  )
  SELECT reservation_id, p_society_id, space.id, space.capacity, space.booking_mode
  FROM private.amenity_related_spaces(p_society_id, p_amenity_id) AS space;

  IF amenity.deposit_paise IS NOT NULL THEN
    IF NOT private.module_enabled(p_society_id, 'expense') THEN
      RAISE EXCEPTION 'Amenity deposits require Accounts.' USING ERRCODE = '23514';
    END IF;
    INSERT INTO public.amenity_booking_deposits (
      booking_id, society_id, original_amount_paise, current_amount_paise,
      required_before_confirmation, created_by, updated_by
    ) VALUES (
      booking_id, p_society_id, amenity.deposit_paise, amenity.deposit_paise,
      amenity.deposit_required_before_confirmation, auth.uid(), auth.uid()
    );
  END IF;
  INSERT INTO public.audit_logs (
    society_id, actor_id, actor_role, action, entity_type, entity_id,
    "after", request_id
  ) VALUES (
    p_society_id, auth.uid(),
    CASE WHEN private.has_role(p_society_id, ARRAY['admin']::text[])
      THEN 'admin' ELSE 'resident' END,
    'amenity.book', 'amenity_booking', booking_id::text,
    jsonb_build_object(
      'starts_at', slot_start,
      'unit_id', p_unit_id,
      'fee_paise', amenity.fee_paise,
      'deposit_paise', amenity.deposit_paise,
      'status', initial_status,
      'reservation_id', reservation_id,
      'setup_minutes', amenity.setup_minutes,
      'cleanup_minutes', amenity.cleanup_minutes
    ),
    p_request_trace
  );
  RETURN booking_id;
END;
$$;

CREATE FUNCTION private.amenity_reservation_sync_booking()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  UPDATE public.amenity_reservations
  SET
    status = CASE
      WHEN NEW.status = 'cancelled' THEN 'cancelled'
      WHEN NEW.status = 'awaiting_deposit' THEN 'awaiting_deposit'
      ELSE 'confirmed'
    END,
    version = version + 1
  WHERE society_id = NEW.society_id
    AND booking_id = NEW.id;
  RETURN NEW;
END;
$$;

CREATE TRIGGER amenity_reservation_sync_booking
  AFTER UPDATE OF status ON public.amenity_bookings
  FOR EACH ROW
  WHEN (OLD.status IS DISTINCT FROM NEW.status)
  EXECUTE FUNCTION private.amenity_reservation_sync_booking();

REVOKE ALL ON FUNCTION public.amenity_book(
  uuid, uuid, uuid, date, uuid, integer, boolean, timestamptz, uuid, text
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.amenity_book(
  uuid, uuid, uuid, date, uuid, integer, boolean, timestamptz, uuid, text
) TO authenticated;
