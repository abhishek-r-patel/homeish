-- Add shared room capacity, whole/partition links and additive reservation resources.

ALTER TABLE public.amenities
  ADD COLUMN parent_amenity_id uuid,
  ADD COLUMN booking_mode text NOT NULL DEFAULT 'exclusive'
    CHECK (booking_mode IN ('exclusive', 'shared')),
  ADD COLUMN setup_minutes integer NOT NULL DEFAULT 0
    CHECK (setup_minutes BETWEEN 0 AND 1440),
  ADD COLUMN cleanup_minutes integer NOT NULL DEFAULT 0
    CHECK (cleanup_minutes BETWEEN 0 AND 1440),
  ADD COLUMN lead_minutes integer NOT NULL DEFAULT 1440
    CHECK (lead_minutes BETWEEN 0 AND 10080),
  ADD COLUMN horizon_days integer
    CHECK (horizon_days IS NULL OR horizon_days BETWEEN 1 AND 730),
  ADD COLUMN daily_limit integer
    CHECK (daily_limit IS NULL OR daily_limit BETWEEN 1 AND 30),
  ADD COLUMN rolling_limit integer
    CHECK (rolling_limit IS NULL OR rolling_limit BETWEEN 1 AND 100),
  ADD COLUMN weekly_peak_limit integer
    CHECK (weekly_peak_limit IS NULL OR weekly_peak_limit BETWEEN 1 AND 100),
  ADD COLUMN accessibility_features text[] NOT NULL DEFAULT ARRAY[]::text[],
  ADD CONSTRAINT amenities_parent_fkey
    FOREIGN KEY (society_id, parent_amenity_id)
    REFERENCES public.amenities (society_id, id) ON DELETE RESTRICT,
  ADD CONSTRAINT amenities_parent_self_check
    CHECK (parent_amenity_id IS DISTINCT FROM id);

CREATE INDEX amenities_parent_idx
  ON public.amenities (society_id, parent_amenity_id);

CREATE TABLE public.amenity_closures (
  id uuid PRIMARY KEY DEFAULT extensions.gen_random_uuid(),
  society_id uuid NOT NULL,
  amenity_id uuid NOT NULL,
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL CHECK (ends_at > starts_at),
  closure_kind text NOT NULL CHECK (closure_kind IN ('planned', 'emergency')),
  reason text NOT NULL
    CHECK (
      reason = btrim(reason)
      AND char_length(reason) BETWEEN 5 AND 500
    ),
  status text NOT NULL CHECK (status IN ('active', 'resolved', 'cancelled'))
    DEFAULT 'active',
  resolved_at timestamptz,
  resolved_by uuid REFERENCES public.profiles (id) ON DELETE RESTRICT,
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  client_request_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  created_by uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_by uuid REFERENCES public.profiles (id) ON DELETE RESTRICT,
  CONSTRAINT amenity_closures_amenity_fkey
    FOREIGN KEY (society_id, amenity_id)
    REFERENCES public.amenities (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT amenity_closures_resolution_check
    CHECK (
      (status = 'active' AND resolved_at IS NULL AND resolved_by IS NULL)
      OR (status <> 'active' AND resolved_at IS NOT NULL AND resolved_by IS NOT NULL)
    ),
  UNIQUE (society_id, id),
  UNIQUE (society_id, created_by, client_request_id)
);

CREATE INDEX amenity_closures_range_idx
  ON public.amenity_closures (society_id, amenity_id, starts_at, ends_at, status);

CREATE TABLE public.amenity_reservations (
  id uuid PRIMARY KEY DEFAULT extensions.gen_random_uuid(),
  society_id uuid NOT NULL,
  amenity_id uuid NOT NULL,
  booking_id uuid NOT NULL,
  unit_id uuid NOT NULL,
  booked_by uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  slot_id uuid,
  actual_starts_at timestamptz NOT NULL,
  actual_ends_at timestamptz NOT NULL,
  setup_minutes integer NOT NULL CHECK (setup_minutes BETWEEN 0 AND 1440),
  cleanup_minutes integer NOT NULL CHECK (cleanup_minutes BETWEEN 0 AND 1440),
  reserved_starts_at timestamptz NOT NULL,
  reserved_ends_at timestamptz NOT NULL
    CHECK (reserved_ends_at > reserved_starts_at),
  guest_count integer NOT NULL CHECK (guest_count BETWEEN 1 AND 10000),
  booking_mode text NOT NULL CHECK (booking_mode IN ('exclusive', 'shared')),
  capacity integer NOT NULL CHECK (capacity BETWEEN 1 AND 10000),
  status text NOT NULL
    CHECK (status IN ('awaiting_deposit', 'confirmed', 'cancelled', 'used', 'no_show'))
    DEFAULT 'confirmed',
  source_kind text NOT NULL
    CHECK (source_kind IN ('booking', 'programme', 'migration')),
  series_id uuid,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  client_request_id uuid NOT NULL,
  CONSTRAINT amenity_reservations_amenity_fkey
    FOREIGN KEY (society_id, amenity_id)
    REFERENCES public.amenities (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT amenity_reservations_booking_fkey
    FOREIGN KEY (society_id, booking_id)
    REFERENCES public.amenity_bookings (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT amenity_reservations_unit_fkey
    FOREIGN KEY (society_id, unit_id)
    REFERENCES public.units (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT amenity_reservations_actual_check
    CHECK (actual_ends_at > actual_starts_at),
  CONSTRAINT amenity_reservations_buffer_check
    CHECK (
      reserved_starts_at
        = actual_starts_at - setup_minutes * interval '1 minute'
      AND reserved_ends_at
        = actual_ends_at + cleanup_minutes * interval '1 minute'
    ),
  UNIQUE (society_id, booking_id),
  UNIQUE (society_id, id),
  UNIQUE (society_id, booked_by, client_request_id)
);

CREATE INDEX amenity_reservations_space_time_idx
  ON public.amenity_reservations (
    society_id,
    amenity_id,
    reserved_starts_at,
    reserved_ends_at,
    status
  );
CREATE INDEX amenity_reservations_unit_time_idx
  ON public.amenity_reservations (
    society_id,
    unit_id,
    actual_starts_at,
    status
  );

CREATE TABLE public.amenity_reservation_spaces (
  reservation_id uuid NOT NULL,
  society_id uuid NOT NULL,
  space_amenity_id uuid NOT NULL,
  capacity integer NOT NULL CHECK (capacity BETWEEN 1 AND 10000),
  booking_mode text NOT NULL CHECK (booking_mode IN ('exclusive', 'shared')),
  PRIMARY KEY (society_id, reservation_id, space_amenity_id),
  CONSTRAINT amenity_reservation_spaces_reservation_fkey
    FOREIGN KEY (society_id, reservation_id)
    REFERENCES public.amenity_reservations (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT amenity_reservation_spaces_space_fkey
    FOREIGN KEY (society_id, space_amenity_id)
    REFERENCES public.amenities (society_id, id) ON DELETE RESTRICT
);

CREATE INDEX amenity_reservation_spaces_space_idx
  ON public.amenity_reservation_spaces (society_id, space_amenity_id);

ALTER TABLE public.amenity_closures ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.amenity_reservations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.amenity_reservation_spaces ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE
  public.amenity_closures,
  public.amenity_reservations,
  public.amenity_reservation_spaces
FROM PUBLIC, anon, authenticated, service_role;
CREATE POLICY amenity_closures_no_direct_access
  ON public.amenity_closures FOR ALL TO authenticated
  USING (false) WITH CHECK (false);
CREATE POLICY amenity_reservations_no_direct_access
  ON public.amenity_reservations FOR ALL TO authenticated
  USING (false) WITH CHECK (false);
CREATE POLICY amenity_reservation_spaces_no_direct_access
  ON public.amenity_reservation_spaces FOR ALL TO authenticated
  USING (false) WITH CHECK (false);

CREATE TRIGGER amenity_closures_set_updated_at
  BEFORE UPDATE ON public.amenity_closures
  FOR EACH ROW EXECUTE FUNCTION private.set_updated_at_and_actor();
CREATE TRIGGER amenity_closures_no_delete
  BEFORE DELETE ON public.amenity_closures
  FOR EACH ROW EXECUTE FUNCTION private.reject_append_only_mutation();
CREATE TRIGGER amenity_reservations_no_delete
  BEFORE DELETE ON public.amenity_reservations
  FOR EACH ROW EXECUTE FUNCTION private.reject_append_only_mutation();
CREATE TRIGGER amenity_reservation_spaces_no_delete
  BEFORE DELETE ON public.amenity_reservation_spaces
  FOR EACH ROW EXECUTE FUNCTION private.reject_append_only_mutation();

INSERT INTO public.amenity_reservations (
  society_id,
  amenity_id,
  booking_id,
  unit_id,
  booked_by,
  slot_id,
  actual_starts_at,
  actual_ends_at,
  setup_minutes,
  cleanup_minutes,
  reserved_starts_at,
  reserved_ends_at,
  guest_count,
  booking_mode,
  capacity,
  status,
  source_kind,
  client_request_id
)
SELECT
  booking.society_id,
  booking.amenity_id,
  booking.id,
  booking.unit_id,
  booking.booked_by,
  booking.slot_id,
  booking.starts_at,
  booking.ends_at,
  0,
  0,
  booking.starts_at,
  booking.ends_at,
  booking.guest_count,
  'exclusive',
  booking.capacity,
  CASE
    WHEN booking.status = 'confirmed' THEN 'confirmed'
    ELSE 'cancelled'
  END,
  'migration',
  booking.client_request_id
FROM public.amenity_bookings AS booking;

INSERT INTO public.amenity_reservation_spaces (
  reservation_id,
  society_id,
  space_amenity_id,
  capacity,
  booking_mode
)
SELECT
  reservation.id,
  reservation.society_id,
  reservation.amenity_id,
  reservation.capacity,
  reservation.booking_mode
FROM public.amenity_reservations AS reservation
WHERE reservation.source_kind = 'migration';

CREATE FUNCTION private.amenity_related_spaces(p_society_id uuid, p_amenity_id uuid)
RETURNS TABLE (
  id uuid,
  capacity integer,
  booking_mode text
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  WITH requested AS (
    SELECT amenity.id, amenity.parent_amenity_id
    FROM public.amenities AS amenity
    WHERE amenity.society_id = p_society_id
      AND amenity.id = p_amenity_id
      AND amenity.active
  ), related AS (
    SELECT id
    FROM requested
    UNION
    SELECT parent_amenity_id
    FROM requested
    WHERE parent_amenity_id IS NOT NULL
    UNION
    SELECT child.id
    FROM requested
    JOIN public.amenities AS child
      ON child.society_id = p_society_id
      AND child.parent_amenity_id = requested.id
      AND child.active
    WHERE requested.parent_amenity_id IS NULL
  )
  SELECT amenity.id, amenity.capacity, amenity.booking_mode
  FROM related
  JOIN public.amenities AS amenity
    ON amenity.society_id = p_society_id
    AND amenity.id = related.id
    AND amenity.active
  ORDER BY amenity.id
$$;

CREATE FUNCTION private.amenity_reservation_conflict(
  p_society_id uuid,
  p_amenity_id uuid,
  p_starts_at timestamptz,
  p_ends_at timestamptz,
  p_guest_count integer,
  p_reservation_id uuid
) RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  affected record;
  occupied integer;
BEGIN
  FOR affected IN
    SELECT * FROM private.amenity_related_spaces(p_society_id, p_amenity_id)
  LOOP
    SELECT COALESCE(sum(reservation.guest_count), 0)::integer INTO occupied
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
        'requested', p_guest_count,
        'capacity', affected.capacity
      );
    END IF;
    IF affected.booking_mode = 'shared'
      AND occupied + p_guest_count > affected.capacity
    THEN
      RETURN jsonb_build_object(
        'space_amenity_id', affected.id,
        'reason', 'shared_capacity',
        'occupied', occupied,
        'requested', p_guest_count,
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
  p_accessibility_features text[],
  p_expected_updated_at timestamptz,
  p_request_id text
) RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  amenity public.amenities%ROWTYPE;
  parent public.amenities%ROWTYPE;
BEGIN
  PERFORM private.amenity_authorize(p_society_id, true, true);
  IF p_booking_mode NOT IN ('exclusive', 'shared')
    OR p_setup_minutes IS NULL OR p_cleanup_minutes IS NULL
    OR p_lead_minutes IS NULL
  THEN
    RAISE EXCEPTION 'Enter valid reservation capacity rules.' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO amenity
  FROM public.amenities
  WHERE society_id = p_society_id AND id = p_amenity_id
  FOR UPDATE;
  IF NOT FOUND OR amenity.updated_at IS DISTINCT FROM p_expected_updated_at THEN
    RAISE EXCEPTION 'Amenity changed. Refresh and retry.' USING ERRCODE = '40001';
  END IF;
  IF p_parent_amenity_id IS NOT NULL THEN
    SELECT * INTO parent
    FROM public.amenities
    WHERE society_id = p_society_id
      AND id = p_parent_amenity_id
      AND active
    FOR KEY SHARE;
    IF NOT FOUND OR parent.parent_amenity_id IS NOT NULL THEN
      RAISE EXCEPTION 'Choose an active whole-space parent, not another partition.'
        USING ERRCODE = '22023';
    END IF;
    IF EXISTS (
      SELECT 1
      FROM public.amenities
      WHERE society_id = p_society_id AND parent_amenity_id = amenity.id
    ) THEN
      RAISE EXCEPTION 'A space with partitions cannot itself be assigned as a partition.'
        USING ERRCODE = '22023';
    END IF;
  END IF;
  IF ARRAY(
    SELECT DISTINCT feature
    FROM unnest(COALESCE(p_accessibility_features, ARRAY[]::text[])) AS feature
    ORDER BY feature
  ) IS DISTINCT FROM COALESCE(p_accessibility_features, ARRAY[]::text[]) THEN
    RAISE EXCEPTION 'Accessibility features cannot repeat.' USING ERRCODE = '22023';
  END IF;
  UPDATE public.amenities
  SET
    parent_amenity_id = p_parent_amenity_id,
    booking_mode = p_booking_mode,
    setup_minutes = p_setup_minutes,
    cleanup_minutes = p_cleanup_minutes,
    lead_minutes = p_lead_minutes,
    horizon_days = p_horizon_days,
    daily_limit = p_daily_limit,
    rolling_limit = p_rolling_limit,
    weekly_peak_limit = p_weekly_peak_limit,
    accessibility_features = COALESCE(p_accessibility_features, ARRAY[]::text[]),
    updated_at = clock_timestamp(),
    updated_by = auth.uid()
  WHERE society_id = p_society_id AND id = p_amenity_id;
  INSERT INTO public.audit_logs (
    society_id, actor_id, actor_role, action, entity_type, entity_id,
    "after", request_id
  ) VALUES (
    p_society_id, auth.uid(), 'admin', 'amenity.capacity.update',
    'amenity', p_amenity_id::text,
    jsonb_build_object(
      'parent_amenity_id', p_parent_amenity_id,
      'booking_mode', p_booking_mode,
      'setup_minutes', p_setup_minutes,
      'cleanup_minutes', p_cleanup_minutes,
      'lead_minutes', p_lead_minutes,
      'accessibility_features', p_accessibility_features
    ),
    p_request_id
  );
  RETURN p_amenity_id;
END;
$$;

CREATE FUNCTION public.amenity_capacity_preview(
  p_society_id uuid,
  p_amenity_id uuid,
  p_starts_at timestamptz,
  p_ends_at timestamptz,
  p_guest_count integer
) RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  amenity public.amenities%ROWTYPE;
  reserved_starts timestamptz;
  reserved_ends timestamptz;
  conflict jsonb;
BEGIN
  PERFORM private.amenity_authorize(p_society_id, false, false);
  SELECT * INTO amenity
  FROM public.amenities
  WHERE society_id = p_society_id AND id = p_amenity_id AND active;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Amenity not found.' USING ERRCODE = 'P0002';
  END IF;
  IF p_guest_count NOT BETWEEN 1 AND amenity.capacity
    OR p_starts_at IS NULL OR p_ends_at IS NULL OR p_ends_at <= p_starts_at
  THEN
    RAISE EXCEPTION 'Enter valid guests and local times.' USING ERRCODE = '22023';
  END IF;
  reserved_starts := p_starts_at - amenity.setup_minutes * interval '1 minute';
  reserved_ends := p_ends_at + amenity.cleanup_minutes * interval '1 minute';
  conflict := private.amenity_reservation_conflict(
    p_society_id,
    p_amenity_id,
    reserved_starts,
    reserved_ends,
    p_guest_count,
    NULL
  );
  RETURN jsonb_build_object(
    'amenity_id', amenity.id,
    'booking_mode', amenity.booking_mode,
    'capacity', amenity.capacity,
    'actual_starts_at', p_starts_at,
    'actual_ends_at', p_ends_at,
    'reserved_starts_at', reserved_starts,
    'reserved_ends_at', reserved_ends,
    'available', conflict IS NULL,
    'conflict', conflict,
    'spaces', COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object(
          'id', space.id,
          'capacity', space.capacity,
          'booking_mode', space.booking_mode
        ) ORDER BY space.id
      )
      FROM private.amenity_related_spaces(p_society_id, p_amenity_id) AS space
    ), '[]'::jsonb)
  );
END;
$$;

CREATE FUNCTION public.amenity_capacity_settings_get(p_society_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  PERFORM private.amenity_authorize(p_society_id, false, false);
  RETURN jsonb_build_object(
    'can_manage', private.has_role(p_society_id, ARRAY['admin']::text[]),
    'amenities', COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object(
          'id', amenity.id,
          'name', amenity.name,
          'capacity', amenity.capacity,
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

CREATE FUNCTION public.amenity_closure_preview(
  p_society_id uuid,
  p_amenity_id uuid,
  p_starts_local text,
  p_ends_local text
) RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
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
  RETURN jsonb_build_object(
    'affected', COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object(
          'reservation_id', reservation.id,
          'booking_id', reservation.booking_id,
          'unit_id', reservation.unit_id,
          'starts_at', reservation.actual_starts_at,
          'ends_at', reservation.actual_ends_at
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

CREATE FUNCTION public.amenity_closure_save(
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
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  closure_id uuid;
  affected_count integer;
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
  SELECT count(DISTINCT reservation.id) INTO affected_count
  FROM public.amenity_reservations AS reservation
  JOIN public.amenity_reservation_spaces AS space
    ON space.society_id = reservation.society_id
    AND space.reservation_id = reservation.id
  WHERE reservation.society_id = p_society_id
    AND space.space_amenity_id = p_amenity_id
    AND reservation.status IN ('awaiting_deposit', 'confirmed')
    AND reservation.reserved_starts_at < ends_at
    AND reservation.reserved_ends_at > starts_at;
  IF p_closure_kind = 'planned'
    AND affected_count > 0
    AND p_confirmed_no_conflicts IS NOT TRUE
  THEN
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
      membership.user_id,
      'amenity_closed',
      'Facility emergency closure',
      'Use is blocked immediately. Existing dates need explicit resolution.',
      'amenity_booking',
      p_amenity_id,
      p_request_id
    )
    FROM public.amenity_reservations AS reservation
    JOIN public.memberships AS membership
      ON membership.society_id = reservation.society_id
      AND membership.user_id = reservation.booked_by
    WHERE reservation.society_id = p_society_id
      AND reservation.amenity_id = p_amenity_id
      AND reservation.status IN ('awaiting_deposit', 'confirmed')
      AND reservation.actual_starts_at < ends_at
      AND reservation.actual_ends_at > starts_at
    GROUP BY membership.user_id;
  END IF;
  RETURN closure_id;
END;
$$;

REVOKE ALL ON FUNCTION public.amenity_capacity_save(
  uuid, uuid, uuid, text, integer, integer, integer, integer, integer,
  integer, integer, text[], timestamptz, text
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.amenity_capacity_save(
  uuid, uuid, uuid, text, integer, integer, integer, integer, integer,
  integer, integer, text[], timestamptz, text
) TO authenticated;
REVOKE ALL ON FUNCTION public.amenity_capacity_preview(
  uuid, uuid, timestamptz, timestamptz, integer
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.amenity_capacity_preview(
  uuid, uuid, timestamptz, timestamptz, integer
) TO authenticated;
REVOKE ALL ON FUNCTION public.amenity_capacity_settings_get(uuid)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.amenity_capacity_settings_get(uuid)
  TO authenticated;
REVOKE ALL ON FUNCTION public.amenity_closure_preview(
  uuid, uuid, text, text
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.amenity_closure_preview(
  uuid, uuid, text, text
) TO authenticated;
REVOKE ALL ON FUNCTION public.amenity_closure_save(
  uuid, uuid, text, text, text, text, boolean, uuid, text
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.amenity_closure_save(
  uuid, uuid, text, text, text, text, boolean, uuid, text
) TO authenticated;
