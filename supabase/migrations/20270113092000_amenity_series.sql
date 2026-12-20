-- Add atomic P82 date sets, per-date changes and move history for repeated Amenity use.

CREATE TABLE public.amenity_series (
  id uuid PRIMARY KEY DEFAULT extensions.gen_random_uuid(),
  society_id uuid NOT NULL,
  amenity_id uuid NOT NULL,
  slot_id uuid NOT NULL,
  unit_id uuid NOT NULL,
  booked_by uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  pattern text NOT NULL
    CHECK (
      pattern IN (
        'single_dates',
        'weekly',
        'alternate_weekly',
        'monthly_day',
        'monthly_weekday',
        'programme'
      )
    ),
  guest_count integer NOT NULL CHECK (guest_count BETWEEN 1 AND 10000),
  rules_accepted boolean NOT NULL CHECK (rules_accepted),
  status text NOT NULL CHECK (status IN ('active', 'cancelled', 'completed'))
    DEFAULT 'active',
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  client_request_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_by uuid REFERENCES public.profiles (id) ON DELETE RESTRICT,
  CONSTRAINT amenity_series_slot_fkey
    FOREIGN KEY (society_id, amenity_id, slot_id)
    REFERENCES public.amenity_slots (society_id, amenity_id, id) ON DELETE RESTRICT,
  CONSTRAINT amenity_series_unit_fkey
    FOREIGN KEY (society_id, unit_id)
    REFERENCES public.units (society_id, id) ON DELETE RESTRICT,
  UNIQUE (society_id, id),
  UNIQUE (society_id, booked_by, client_request_id)
);

CREATE INDEX amenity_series_household_idx
  ON public.amenity_series (society_id, unit_id, status, created_at DESC);

CREATE TABLE public.amenity_series_dates (
  id uuid PRIMARY KEY DEFAULT extensions.gen_random_uuid(),
  society_id uuid NOT NULL,
  series_id uuid NOT NULL,
  local_date date NOT NULL,
  original_date date NOT NULL,
  booking_id uuid NOT NULL,
  state text NOT NULL
    CHECK (state IN ('confirmed', 'skipped', 'cancelled', 'moved'))
    DEFAULT 'confirmed',
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_by uuid REFERENCES public.profiles (id) ON DELETE RESTRICT,
  CONSTRAINT amenity_series_dates_series_fkey
    FOREIGN KEY (society_id, series_id)
    REFERENCES public.amenity_series (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT amenity_series_dates_booking_fkey
    FOREIGN KEY (society_id, booking_id)
    REFERENCES public.amenity_bookings (society_id, id) ON DELETE RESTRICT,
  UNIQUE (society_id, series_id, original_date),
  UNIQUE (society_id, booking_id),
  UNIQUE (society_id, id)
);

CREATE INDEX amenity_series_dates_series_idx
  ON public.amenity_series_dates (society_id, series_id, local_date, state);

CREATE TABLE public.amenity_series_events (
  id uuid PRIMARY KEY DEFAULT extensions.gen_random_uuid(),
  society_id uuid NOT NULL,
  series_date_id uuid NOT NULL,
  action text NOT NULL CHECK (action IN ('created', 'skipped', 'cancelled', 'moved')),
  previous_booking_id uuid,
  next_booking_id uuid,
  previous_date date,
  next_date date,
  reason text
    CHECK (
      reason IS NULL
      OR (reason = btrim(reason) AND char_length(reason) BETWEEN 1 AND 500)
    ),
  changed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  changed_by uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  request_id text NOT NULL
    CHECK (request_id = btrim(request_id) AND char_length(request_id) BETWEEN 1 AND 100),
  CONSTRAINT amenity_series_events_date_fkey
    FOREIGN KEY (society_id, series_date_id)
    REFERENCES public.amenity_series_dates (society_id, id) ON DELETE RESTRICT,
  UNIQUE (society_id, id)
);

CREATE INDEX amenity_series_events_date_idx
  ON public.amenity_series_events (society_id, series_date_id, changed_at);

ALTER TABLE public.amenity_series ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.amenity_series_dates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.amenity_series_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE
  public.amenity_series,
  public.amenity_series_dates,
  public.amenity_series_events
FROM PUBLIC, anon, authenticated, service_role;
CREATE POLICY amenity_series_no_direct_access
  ON public.amenity_series FOR ALL TO authenticated
  USING (false) WITH CHECK (false);
CREATE POLICY amenity_series_dates_no_direct_access
  ON public.amenity_series_dates FOR ALL TO authenticated
  USING (false) WITH CHECK (false);
CREATE POLICY amenity_series_events_no_direct_access
  ON public.amenity_series_events FOR ALL TO authenticated
  USING (false) WITH CHECK (false);

CREATE TRIGGER amenity_series_set_updated_at
  BEFORE UPDATE ON public.amenity_series
  FOR EACH ROW EXECUTE FUNCTION private.set_updated_at_and_actor();
CREATE TRIGGER amenity_series_dates_set_updated_at
  BEFORE UPDATE ON public.amenity_series_dates
  FOR EACH ROW EXECUTE FUNCTION private.set_updated_at_and_actor();
CREATE TRIGGER amenity_series_events_append_only
  BEFORE UPDATE OR DELETE ON public.amenity_series_events
  FOR EACH ROW EXECUTE FUNCTION private.reject_append_only_mutation();

CREATE FUNCTION public.amenity_series_save(
  p_society_id uuid,
  p_amenity_id uuid,
  p_slot_id uuid,
  p_unit_id uuid,
  p_pattern text,
  p_guest_count integer,
  p_rules_accepted boolean,
  p_dates jsonb,
  p_expected_updated_at timestamptz,
  p_client_request_id uuid,
  p_request_id text
) RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  saved_series_id uuid;
  current_booking_id uuid;
  booking_request uuid;
  value jsonb;
  selected_date date;
  series public.amenity_series%ROWTYPE;
  maximum_dates integer;
BEGIN
  PERFORM private.amenity_authorize(p_society_id, false, true);
  IF p_pattern NOT IN (
    'single_dates', 'weekly', 'alternate_weekly', 'monthly_day',
    'monthly_weekday', 'programme'
  ) THEN
    RAISE EXCEPTION 'Choose a valid repeat pattern.' USING ERRCODE = '22023';
  END IF;
  IF jsonb_typeof(p_dates) <> 'array' THEN
    RAISE EXCEPTION 'Choose at least one reservation date.' USING ERRCODE = '22023';
  END IF;
  maximum_dates := CASE
    WHEN private.has_role(p_society_id, ARRAY['admin']::text[]) THEN 52
    ELSE 12
  END;
  IF jsonb_array_length(p_dates) NOT BETWEEN 1 AND maximum_dates THEN
    RAISE EXCEPTION 'Choose between 1 and % dates.', maximum_dates
      USING ERRCODE = '22023';
  END IF;
  SELECT * INTO series
  FROM public.amenity_series
  WHERE society_id = p_society_id
    AND booked_by = auth.uid()
    AND client_request_id = p_client_request_id;
  IF FOUND THEN
    RETURN series.id;
  END IF;
  INSERT INTO public.amenity_series (
    society_id, amenity_id, slot_id, unit_id, booked_by, pattern,
    guest_count, rules_accepted, client_request_id, updated_by
  ) VALUES (
    p_society_id, p_amenity_id, p_slot_id, p_unit_id, auth.uid(), p_pattern,
    p_guest_count, p_rules_accepted, p_client_request_id, auth.uid()
  )
  RETURNING * INTO series;
  saved_series_id := series.id;
  FOR value IN
    SELECT element
    FROM jsonb_array_elements(p_dates) AS element
    ORDER BY element::text
  LOOP
    BEGIN
      selected_date := (value #>> '{}')::date;
    EXCEPTION WHEN others THEN
      RAISE EXCEPTION 'Each selected date must be a valid calendar date.'
        USING ERRCODE = '22023';
    END;
    booking_request := extensions.gen_random_uuid();
    current_booking_id := public.amenity_book(
      p_society_id,
      p_amenity_id,
      p_slot_id,
      selected_date,
      p_unit_id,
      p_guest_count,
      p_rules_accepted,
      p_expected_updated_at,
      booking_request,
      p_request_id
    );
    INSERT INTO public.amenity_series_dates (
      society_id, series_id, local_date, original_date, booking_id, updated_by
    ) VALUES (
      p_society_id, saved_series_id, selected_date, selected_date,
      current_booking_id, auth.uid()
    );
    INSERT INTO public.amenity_series_events (
      society_id, series_date_id, action, next_booking_id,
      next_date, changed_by, request_id
    )
    SELECT
      p_society_id, occurrence.id, 'created', occurrence.booking_id,
      occurrence.local_date, auth.uid(), p_request_id
    FROM public.amenity_series_dates AS occurrence
    WHERE occurrence.society_id = p_society_id
      AND occurrence.series_id = saved_series_id
      AND occurrence.booking_id = current_booking_id;
  END LOOP;
  INSERT INTO public.audit_logs (
    society_id, actor_id, actor_role, action, entity_type, entity_id,
    "after", request_id
  ) VALUES (
    p_society_id, auth.uid(),
    CASE WHEN private.has_role(p_society_id, ARRAY['admin']::text[])
      THEN 'admin' ELSE 'resident' END,
    'amenity.series.save', 'amenity_series', saved_series_id::text,
    jsonb_build_object(
      'pattern', p_pattern,
      'date_count', jsonb_array_length(p_dates),
      'unit_id', p_unit_id
    ),
    p_request_id
  );
  RETURN saved_series_id;
END;
$$;

CREATE FUNCTION public.amenity_series_get(p_society_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  PERFORM private.amenity_authorize(p_society_id, false, false);
  RETURN COALESCE((
    SELECT jsonb_agg(
      jsonb_build_object(
        'id', series.id,
        'amenity_id', series.amenity_id,
        'unit_id', series.unit_id,
        'pattern', series.pattern,
        'status', series.status,
        'version', series.version,
        'dates', COALESCE((
          SELECT jsonb_agg(
            jsonb_build_object(
              'id', occurrence.id,
              'local_date', occurrence.local_date,
              'original_date', occurrence.original_date,
              'booking_id', occurrence.booking_id,
              'state', occurrence.state,
              'version', occurrence.version
            ) ORDER BY occurrence.original_date
          )
          FROM public.amenity_series_dates AS occurrence
          WHERE occurrence.society_id = series.society_id
            AND occurrence.series_id = series.id
        ), '[]'::jsonb)
      ) ORDER BY series.created_at DESC, series.id
    )
    FROM public.amenity_series AS series
    WHERE series.society_id = p_society_id
      AND (
        private.has_role(p_society_id, ARRAY['admin', 'committee']::text[])
        OR (series.booked_by = auth.uid() AND private.occupies_unit(series.unit_id))
      )
  ), '[]'::jsonb);
END;
$$;

CREATE FUNCTION public.amenity_series_date_change(
  p_society_id uuid,
  p_series_date_id uuid,
  p_action text,
  p_new_date date,
  p_reason text,
  p_expected_version integer,
  p_request_id text
) RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  occurrence public.amenity_series_dates%ROWTYPE;
  series public.amenity_series%ROWTYPE;
  amenity public.amenities%ROWTYPE;
  old_booking public.amenity_bookings%ROWTYPE;
  next_booking uuid;
  next_request uuid := extensions.gen_random_uuid();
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
  SELECT * INTO old_booking
  FROM public.amenity_bookings
  WHERE society_id = p_society_id AND id = occurrence.booking_id;
  SELECT * INTO amenity
  FROM public.amenities
  WHERE society_id = p_society_id AND id = series.amenity_id;

  IF p_action IN ('skip', 'cancel') THEN
    PERFORM public.amenity_cancel(
      p_society_id,
      occurrence.booking_id,
      CASE WHEN p_action = 'skip'
        THEN 'Skipped repeat in the selected series'
        ELSE coalesce(nullif(btrim(p_reason), ''), 'Cancelled selected date')
      END,
      p_request_id
    );
    UPDATE public.amenity_series_dates
    SET
      state = CASE WHEN p_action = 'skip' THEN 'skipped' ELSE 'cancelled' END,
      version = version + 1,
      updated_by = auth.uid(),
      updated_at = clock_timestamp()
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
  next_booking := public.amenity_book(
    p_society_id,
    series.amenity_id,
    series.slot_id,
    p_new_date,
    series.unit_id,
    series.guest_count,
    series.rules_accepted,
    amenity.updated_at,
    next_request,
    p_request_id
  );
  PERFORM public.amenity_cancel(
    p_society_id,
    occurrence.booking_id,
    coalesce(nullif(btrim(p_reason), ''), 'Moved to another selected date'),
    p_request_id
  );
  UPDATE public.amenity_series_dates
  SET
    local_date = p_new_date,
    booking_id = next_booking,
    state = 'moved',
    version = version + 1,
    updated_by = auth.uid(),
    updated_at = clock_timestamp()
  WHERE society_id = p_society_id AND id = occurrence.id;
  INSERT INTO public.amenity_series_events (
    society_id, series_date_id, action, previous_booking_id,
    next_booking_id, previous_date, next_date, reason, changed_by, request_id
  ) VALUES (
    p_society_id, occurrence.id, 'moved', occurrence.booking_id,
    next_booking, occurrence.local_date, p_new_date, p_reason,
    auth.uid(), p_request_id
  );
  RETURN occurrence.id;
END;
$$;

REVOKE ALL ON FUNCTION public.amenity_series_save(
  uuid, uuid, uuid, uuid, text, integer, boolean, jsonb, timestamptz, uuid, text
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.amenity_series_save(
  uuid, uuid, uuid, uuid, text, integer, boolean, jsonb, timestamptz, uuid, text
) TO authenticated;
REVOKE ALL ON FUNCTION public.amenity_series_get(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.amenity_series_get(uuid) TO authenticated;
REVOKE ALL ON FUNCTION public.amenity_series_date_change(
  uuid, uuid, text, date, text, integer, text
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.amenity_series_date_change(
  uuid, uuid, text, date, text, integer, text
) TO authenticated;
