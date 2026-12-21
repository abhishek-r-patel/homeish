-- Complete P82 attendee, household-limit, move and closure safeguards.

ALTER TABLE public.amenities
  ADD COLUMN guest_capacity integer
    CHECK (guest_capacity IS NULL OR guest_capacity BETWEEN 0 AND 10000);
UPDATE public.amenities SET guest_capacity = capacity;
ALTER TABLE public.amenities
  ALTER COLUMN guest_capacity SET DEFAULT 10000,
  ALTER COLUMN guest_capacity SET NOT NULL;

ALTER TABLE public.amenity_reservations
  ADD COLUMN attendee_count integer
    GENERATED ALWAYS AS (guest_count + 1) STORED,
  ADD COLUMN damage_mode text
    CHECK (damage_mode IN ('deposit_first', 'full_fine'));
UPDATE public.amenity_reservations AS reservation
SET damage_mode = COALESCE(config.settings ->> 'damage_mode', 'deposit_first')
FROM public.module_configs AS config
WHERE config.society_id = reservation.society_id
  AND config.module_key = 'amenity';
UPDATE public.amenity_reservations
SET damage_mode = 'deposit_first'
WHERE damage_mode IS NULL;
ALTER TABLE public.amenity_reservations
  ALTER COLUMN damage_mode SET DEFAULT 'deposit_first',
  ALTER COLUMN damage_mode SET NOT NULL;

CREATE FUNCTION private.amenity_reservation_damage_mode()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  SELECT COALESCE(settings ->> 'damage_mode', 'deposit_first') INTO NEW.damage_mode
  FROM public.module_configs
  WHERE society_id = NEW.society_id AND module_key = 'amenity';
  RETURN NEW;
END;
$$;

CREATE TRIGGER amenity_reservation_damage_mode
  BEFORE INSERT ON public.amenity_reservations
  FOR EACH ROW EXECUTE FUNCTION private.amenity_reservation_damage_mode();

CREATE OR REPLACE FUNCTION private.amenity_reservation_conflict(
  p_society_id uuid,
  p_amenity_id uuid,
  p_starts_at timestamptz,
  p_ends_at timestamptz,
  p_guest_count integer,
  p_reservation_id uuid
) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  affected record;
  amenity public.amenities%ROWTYPE;
  occupied integer;
  attendee_count integer := p_guest_count + 1;
BEGIN
  SELECT * INTO amenity
  FROM public.amenities
  WHERE society_id = p_society_id AND id = p_amenity_id AND active;
  IF NOT FOUND OR p_guest_count > amenity.guest_capacity THEN
    RETURN jsonb_build_object(
      'reason', 'guest_capacity',
      'requested_guests', p_guest_count,
      'guest_capacity', amenity.guest_capacity
    );
  END IF;
  FOR affected IN
    SELECT * FROM private.amenity_related_spaces(p_society_id, p_amenity_id)
  LOOP
    SELECT COALESCE(sum(reservation.attendee_count), 0)::integer INTO occupied
    FROM public.amenity_reservations AS reservation
    JOIN public.amenity_reservation_spaces AS space
      ON space.society_id = reservation.society_id
      AND space.reservation_id = reservation.id
    WHERE reservation.society_id = p_society_id
      AND reservation.id IS DISTINCT FROM p_reservation_id
      AND space.space_amenity_id = affected.id
      AND reservation.status IN ('awaiting_deposit', 'confirmed')
      AND reservation.reserved_starts_at < p_ends_at
      AND reservation.reserved_ends_at > p_starts_at;
    IF affected.booking_mode = 'exclusive' AND occupied > 0 THEN
      RETURN jsonb_build_object(
        'space_amenity_id', affected.id,
        'reason', 'exclusive_conflict',
        'occupied', occupied,
        'requested', attendee_count,
        'capacity', affected.capacity
      );
    END IF;
    IF affected.booking_mode = 'shared'
      AND occupied + attendee_count > affected.capacity
    THEN
      RETURN jsonb_build_object(
        'space_amenity_id', affected.id,
        'reason', 'shared_capacity',
        'occupied', occupied,
        'requested', attendee_count,
        'capacity', affected.capacity
      );
    END IF;
  END LOOP;
  IF EXISTS (
    SELECT 1
    FROM public.amenity_closures AS closure
    JOIN private.amenity_related_spaces(p_society_id, p_amenity_id) AS space
      ON space.id = closure.amenity_id
    WHERE closure.society_id = p_society_id
      AND closure.status = 'active'
      AND closure.starts_at < p_ends_at
      AND closure.ends_at > p_starts_at
  ) THEN
    RETURN jsonb_build_object('reason', 'closed');
  END IF;
  RETURN NULL;
END;
$$;

CREATE FUNCTION public.amenity_capacity_save(
  p_society_id uuid,
  p_amenity_id uuid,
  p_parent_amenity_id uuid,
  p_booking_mode text,
  p_setup_minutes integer,
  p_cleanup_minutes integer,
  p_lead_minutes integer,
  p_horizon_days integer,
  p_daily_limit integer,
  p_rolling_limit integer,
  p_weekly_peak_limit integer,
  p_guest_capacity integer,
  p_accessibility_features text[],
  p_expected_updated_at timestamptz,
  p_request_id text
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  saved uuid;
  amenity public.amenities%ROWTYPE;
BEGIN
  SELECT * INTO amenity
  FROM public.amenities
  WHERE society_id = p_society_id AND id = p_amenity_id
  FOR UPDATE;
  IF NOT FOUND OR amenity.updated_at IS DISTINCT FROM p_expected_updated_at THEN
    RAISE EXCEPTION 'Amenity changed. Refresh and retry.' USING ERRCODE = '40001';
  END IF;
  IF p_guest_capacity IS NULL OR p_guest_capacity NOT BETWEEN 0 AND amenity.capacity THEN
    RAISE EXCEPTION 'Guest capacity cannot exceed facility capacity.'
      USING ERRCODE = '22023';
  END IF;
  saved := public.amenity_capacity_save(
    p_society_id,
    p_amenity_id,
    p_parent_amenity_id,
    p_booking_mode,
    p_setup_minutes,
    p_cleanup_minutes,
    p_lead_minutes,
    p_horizon_days,
    p_daily_limit,
    p_rolling_limit,
    p_weekly_peak_limit,
    p_accessibility_features,
    amenity.updated_at,
    p_request_id
  );
  UPDATE public.amenities
  SET guest_capacity = p_guest_capacity, updated_by = auth.uid()
  WHERE society_id = p_society_id AND id = saved;
  RETURN saved;
END;
$$;

CREATE OR REPLACE FUNCTION public.amenity_capacity_settings_get(
  p_society_id uuid
) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  settings jsonb;
BEGIN
  PERFORM private.amenity_authorize(p_society_id, false, false);
  SELECT COALESCE(config.settings, '{}'::jsonb) INTO settings
  FROM public.module_configs AS config
  WHERE config.society_id = p_society_id
    AND config.module_key = 'amenity';
  RETURN jsonb_build_object(
    'can_manage', private.has_role(p_society_id, ARRAY['admin']::text[]),
    'equipment_hire_enabled',
      COALESCE((settings ->> 'equipment_hire_enabled')::boolean, false),
    'damage_mode', COALESCE(settings ->> 'damage_mode', 'deposit_first'),
    'amenities', COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object(
          'id', amenity.id,
          'name', amenity.name,
          'capacity', amenity.capacity,
          'guest_capacity', amenity.guest_capacity,
          'parent_amenity_id', amenity.parent_amenity_id,
          'booking_mode', amenity.booking_mode,
          'setup_minutes', amenity.setup_minutes,
          'cleanup_minutes', amenity.cleanup_minutes,
          'lead_minutes', amenity.lead_minutes,
          'horizon_days', amenity.horizon_days,
          'daily_limit', amenity.daily_limit,
          'rolling_limit', amenity.rolling_limit,
          'weekly_peak_limit', amenity.weekly_peak_limit,
          'accessibility_features', amenity.accessibility_features,
          'updated_at', amenity.updated_at
        ) ORDER BY amenity.name, amenity.id
      )
      FROM public.amenities AS amenity
      WHERE amenity.society_id = p_society_id
        AND amenity.active
    ), '[]'::jsonb)
  );
END;
$$;

CREATE FUNCTION private.amenity_household_limit_reached(
  p_society_id uuid,
  p_amenity_id uuid,
  p_unit_id uuid,
  p_date date,
  p_excluded_reservation_id uuid
) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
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
    AND reservation.id IS DISTINCT FROM p_excluded_reservation_id
    AND reservation.status IN ('awaiting_deposit', 'confirmed')
    AND (reservation.actual_starts_at AT TIME ZONE zone)::date = p_date;
  IF amenity.daily_limit IS NOT NULL AND count_today >= amenity.daily_limit THEN
    RETURN jsonb_build_object('kind', 'daily', 'limit', amenity.daily_limit);
  END IF;
  SELECT COALESCE(max(window_count), 0) INTO count_rolling
  FROM (
    SELECT count(reservation.id)::integer AS window_count
    FROM generate_series(
      p_date - 6,
      p_date,
      interval '1 day'
    ) AS window_start
    LEFT JOIN public.amenity_reservations AS reservation
      ON reservation.society_id = p_society_id
      AND reservation.amenity_id = p_amenity_id
      AND reservation.unit_id = p_unit_id
      AND reservation.id IS DISTINCT FROM p_excluded_reservation_id
      AND reservation.status IN ('awaiting_deposit', 'confirmed')
      AND (reservation.actual_starts_at AT TIME ZONE zone)::date
        BETWEEN window_start::date AND (window_start + interval '6 days')::date
    GROUP BY window_start
  ) AS rolling;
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
    AND reservation.id IS DISTINCT FROM p_excluded_reservation_id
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

CREATE OR REPLACE FUNCTION private.amenity_household_limit_reached(
  p_society_id uuid,
  p_amenity_id uuid,
  p_unit_id uuid,
  p_date date
) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT private.amenity_household_limit_reached(
    p_society_id,
    p_amenity_id,
    p_unit_id,
    p_date,
    NULL
  )
$$;

CREATE OR REPLACE FUNCTION public.amenity_closure_preview(
  p_society_id uuid,
  p_amenity_id uuid,
  p_starts_local text,
  p_ends_local text
) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  zone text;
  starts_at timestamptz;
  ends_at timestamptz;
BEGIN
  PERFORM private.amenity_authorize(p_society_id, true, false);
  SELECT timezone INTO zone FROM public.societies WHERE id = p_society_id;
  BEGIN
    starts_at := p_starts_local::timestamp AT TIME ZONE zone;
    ends_at := p_ends_local::timestamp AT TIME ZONE zone;
  EXCEPTION WHEN others THEN
    RAISE EXCEPTION 'Enter valid society-local closure times.' USING ERRCODE = '22023';
  END;
  IF ends_at <= starts_at THEN
    RAISE EXCEPTION 'The closure must end after it starts.' USING ERRCODE = '22023';
  END IF;
  RETURN jsonb_build_object(
    'amenity_id', p_amenity_id,
    'starts_local', p_starts_local,
    'ends_local', p_ends_local,
    'affected', COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object(
          'reservation_id', reservation.id,
          'booking_id', reservation.booking_id,
          'unit_id', reservation.unit_id,
          'starts_at', reservation.actual_starts_at,
          'ends_at', reservation.actual_ends_at,
          'version', reservation.version
        ) ORDER BY reservation.actual_starts_at, reservation.id
      )
      FROM public.amenity_reservations AS reservation
      JOIN public.amenity_reservation_spaces AS space
        ON space.society_id = reservation.society_id
        AND space.reservation_id = reservation.id
      WHERE reservation.society_id = p_society_id
        AND space.space_amenity_id = p_amenity_id
        AND reservation.status IN ('awaiting_deposit', 'confirmed')
        AND reservation.reserved_starts_at < ends_at
        AND reservation.reserved_ends_at > starts_at
    ), '[]'::jsonb)
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.amenity_closure_save(
  p_society_id uuid,
  p_amenity_id uuid,
  p_starts_local text,
  p_ends_local text,
  p_closure_kind text,
  p_reason text,
  p_confirmed_no_conflicts boolean,
  p_client_request_id uuid,
  p_request_id text
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  closure_id uuid;
  zone text;
  starts_at timestamptz;
  ends_at timestamptz;
BEGIN
  PERFORM private.amenity_authorize(p_society_id, true, true);
  SELECT timezone INTO zone FROM public.societies WHERE id = p_society_id;
  BEGIN
    starts_at := p_starts_local::timestamp AT TIME ZONE zone;
    ends_at := p_ends_local::timestamp AT TIME ZONE zone;
  EXCEPTION WHEN others THEN
    RAISE EXCEPTION 'Enter valid society-local closure times.' USING ERRCODE = '22023';
  END;
  IF p_closure_kind NOT IN ('planned', 'emergency')
    OR ends_at <= starts_at
    OR char_length(btrim(p_reason)) NOT BETWEEN 5 AND 500
  THEN
    RAISE EXCEPTION 'Enter a valid closure period and reason.' USING ERRCODE = '22023';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(
    p_society_id::text || ':' || p_amenity_id::text, 0
  ));
  IF p_closure_kind = 'planned' AND EXISTS (
    SELECT 1
    FROM public.amenity_reservations AS reservation
    JOIN public.amenity_reservation_spaces AS space
      ON space.society_id = reservation.society_id
      AND space.reservation_id = reservation.id
    WHERE reservation.society_id = p_society_id
      AND space.space_amenity_id = p_amenity_id
      AND reservation.status IN ('awaiting_deposit', 'confirmed')
      AND reservation.reserved_starts_at < ends_at
      AND reservation.reserved_ends_at > starts_at
    FOR UPDATE OF reservation
  ) THEN
    RAISE EXCEPTION 'Resolve affected bookings before saving this planned closure.'
      USING ERRCODE = '23514';
  END IF;
  INSERT INTO public.amenity_closures (
    society_id, amenity_id, starts_at, ends_at, closure_kind,
    reason, client_request_id, created_by, updated_by
  ) VALUES (
    p_society_id, p_amenity_id, starts_at, ends_at,
    p_closure_kind, btrim(p_reason), p_client_request_id,
    auth.uid(), auth.uid()
  )
  RETURNING id INTO closure_id;
  IF p_closure_kind = 'emergency' THEN
    PERFORM private.create_notification(
      p_society_id,
      reservation.booked_by,
      'amenity_closed',
      'Facility emergency closure',
      'Use is blocked immediately. Existing dates need explicit resolution.',
      'amenity_booking',
      reservation.id,
      p_request_id
    )
    FROM public.amenity_reservations AS reservation
    JOIN public.amenity_reservation_spaces AS space
      ON space.society_id = reservation.society_id
      AND space.reservation_id = reservation.id
    WHERE reservation.society_id = p_society_id
      AND space.space_amenity_id = p_amenity_id
      AND reservation.status IN ('awaiting_deposit', 'confirmed')
      AND reservation.reserved_starts_at < ends_at
      AND reservation.reserved_ends_at > starts_at
    GROUP BY reservation.booked_by, reservation.id;
  END IF;
  RETURN closure_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.amenity_series_date_change(
  p_society_id uuid,
  p_series_date_id uuid,
  p_action text,
  p_new_date date,
  p_reason text,
  p_expected_version integer,
  p_request_id text
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  occurrence public.amenity_series_dates%ROWTYPE;
  series public.amenity_series%ROWTYPE;
  amenity public.amenities%ROWTYPE;
  slot public.amenity_slots%ROWTYPE;
  reservation public.amenity_reservations%ROWTYPE;
  zone text;
  start_at timestamptz;
  end_at timestamptz;
  reserved_start timestamptz;
  reserved_end timestamptz;
  conflict jsonb;
  household_limit jsonb;
BEGIN
  PERFORM private.amenity_authorize(p_society_id, false, true);
  SELECT * INTO occurrence
  FROM public.amenity_series_dates
  WHERE society_id = p_society_id AND id = p_series_date_id
  FOR UPDATE;
  IF NOT FOUND OR p_expected_version IS NULL
    OR occurrence.version <> p_expected_version
  THEN
    RAISE EXCEPTION 'The series date changed. Refresh before editing.'
      USING ERRCODE = '40001';
  END IF;
  SELECT * INTO series
  FROM public.amenity_series
  WHERE society_id = p_society_id AND id = occurrence.series_id
  FOR UPDATE;
  IF NOT private.has_role(p_society_id, ARRAY['admin']::text[])
    AND NOT (series.booked_by = auth.uid() AND private.occupies_unit(series.unit_id))
  THEN
    RAISE EXCEPTION 'Only the booker or an administrator can edit this date.'
      USING ERRCODE = '42501';
  END IF;
  IF p_action IN ('skip', 'cancel') THEN
    PERFORM public.amenity_cancel(
      p_society_id,
      occurrence.booking_id,
      CASE WHEN p_action = 'skip'
        THEN 'Skipped repeat in the selected series'
        ELSE COALESCE(NULLIF(btrim(p_reason), ''), 'Cancelled selected date')
      END,
      p_request_id
    );
    UPDATE public.amenity_series_dates
    SET
      state = CASE WHEN p_action = 'skip' THEN 'skipped' ELSE 'cancelled' END,
      version = version + 1,
      updated_by = auth.uid()
    WHERE society_id = p_society_id AND id = occurrence.id;
    INSERT INTO public.amenity_series_events (
      society_id, series_date_id, action, previous_booking_id,
      previous_date, reason, changed_by, request_id
    ) VALUES (
      p_society_id, occurrence.id,
      CASE WHEN p_action = 'skip' THEN 'skipped' ELSE 'cancelled' END,
      occurrence.booking_id, occurrence.local_date, p_reason,
      auth.uid(), p_request_id
    );
    RETURN occurrence.id;
  END IF;
  IF p_action <> 'move' OR p_new_date IS NULL THEN
    RAISE EXCEPTION 'Move to a valid date or choose skip/cancel.'
      USING ERRCODE = '22023';
  END IF;
  SELECT * INTO reservation
  FROM public.amenity_reservations
  WHERE society_id = p_society_id AND booking_id = occurrence.booking_id
  FOR UPDATE;
  SELECT * INTO amenity
  FROM public.amenities
  WHERE society_id = p_society_id AND id = series.amenity_id
  FOR UPDATE;
  SELECT * INTO slot
  FROM public.amenity_slots
  WHERE society_id = p_society_id
    AND amenity_id = series.amenity_id
    AND id = series.slot_id
    AND active;
  SELECT timezone INTO zone FROM public.societies WHERE id = p_society_id;
  start_at := (p_new_date + slot.starts_local) AT TIME ZONE zone;
  end_at := (p_new_date + slot.ends_local) AT TIME ZONE zone;
  reserved_start := start_at - amenity.setup_minutes * interval '1 minute';
  reserved_end := end_at + amenity.cleanup_minutes * interval '1 minute';
  IF extract(dow FROM p_new_date)::smallint <> slot.weekday
    OR start_at < clock_timestamp() + amenity.lead_minutes * interval '1 minute'
    OR (amenity.horizon_days IS NOT NULL
      AND p_new_date > private.housekeeping_local_date(p_society_id) + amenity.horizon_days)
    OR (start_at AT TIME ZONE zone) IS DISTINCT FROM p_new_date + slot.starts_local
    OR (end_at AT TIME ZONE zone) IS DISTINCT FROM p_new_date + slot.ends_local
  THEN
    RAISE EXCEPTION 'Choose a valid available local date.'
      USING ERRCODE = '23514';
  END IF;
  household_limit := private.amenity_household_limit_reached(
    p_society_id, series.amenity_id, series.unit_id, p_new_date, reservation.id
  );
  IF household_limit IS NOT NULL THEN
    RAISE EXCEPTION 'This household reached the configured % booking limit.',
      household_limit ->> 'kind' USING ERRCODE = '23514';
  END IF;
  conflict := private.amenity_reservation_conflict(
    p_society_id, series.amenity_id, reserved_start, reserved_end,
    series.guest_count, reservation.id
  );
  IF conflict IS NOT NULL THEN
    RAISE EXCEPTION 'The proposed move is not available. The original date was kept.'
      USING ERRCODE = '23P01';
  END IF;
  UPDATE public.amenity_reservations
  SET
    actual_starts_at = start_at,
    actual_ends_at = end_at,
    reserved_starts_at = reserved_start,
    reserved_ends_at = reserved_end,
    setup_minutes = amenity.setup_minutes,
    cleanup_minutes = amenity.cleanup_minutes,
    version = version + 1
  WHERE society_id = p_society_id AND id = reservation.id;
  UPDATE public.amenity_series_dates
  SET
    local_date = p_new_date,
    state = 'moved',
    version = version + 1,
    updated_by = auth.uid()
  WHERE society_id = p_society_id AND id = occurrence.id;
  INSERT INTO public.amenity_series_events (
    society_id, series_date_id, action, previous_booking_id,
    next_booking_id, previous_date, next_date, reason, changed_by, request_id
  ) VALUES (
    p_society_id, occurrence.id, 'moved', occurrence.booking_id,
    occurrence.booking_id, occurrence.local_date, p_new_date, p_reason,
    auth.uid(), p_request_id
  );
  RETURN occurrence.id;
END;
$$;

REVOKE ALL ON FUNCTION public.amenity_capacity_save(
  uuid, uuid, uuid, text, integer, integer, integer, integer, integer,
  integer, integer, integer, text[], timestamptz, text
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.amenity_capacity_save(
  uuid, uuid, uuid, text, integer, integer, integer, integer, integer,
  integer, integer, integer, text[], timestamptz, text
) TO authenticated;
