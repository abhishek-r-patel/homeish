-- Add P82 facility equipment, stock, issue/return and condition checks.

CREATE OR REPLACE FUNCTION private.amenity_settings_valid(p_settings jsonb)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
SET search_path = ''
AS $$
  SELECT jsonb_typeof(p_settings) = 'object'
    AND NOT EXISTS (
      SELECT 1
      FROM jsonb_object_keys(p_settings) AS key
      WHERE key NOT IN (
        'resident_calendar_identity',
        'deposit_confirmation_policy',
        'equipment_hire_enabled',
        'damage_mode'
      )
    )
    AND (
      NOT p_settings ? 'resident_calendar_identity'
      OR (
        jsonb_typeof(p_settings -> 'resident_calendar_identity') = 'string'
        AND p_settings ->> 'resident_calendar_identity' IN (
          'availability_only',
          'booker_name',
          'booker_name_and_unit'
        )
      )
    )
    AND (
      NOT p_settings ? 'deposit_confirmation_policy'
      OR (
        jsonb_typeof(p_settings -> 'deposit_confirmation_policy') = 'string'
        AND p_settings ->> 'deposit_confirmation_policy'
          IN ('per_amenity', 'immediate')
      )
    )
    AND (
      NOT p_settings ? 'equipment_hire_enabled'
      OR jsonb_typeof(p_settings -> 'equipment_hire_enabled') = 'boolean'
    )
    AND (
      NOT p_settings ? 'damage_mode'
      OR (
        jsonb_typeof(p_settings -> 'damage_mode') = 'string'
        AND p_settings ->> 'damage_mode'
          IN ('deposit_first', 'full_fine')
      )
    )
$$;

CREATE TABLE public.amenity_equipment (
  id uuid PRIMARY KEY DEFAULT extensions.gen_random_uuid(),
  society_id uuid NOT NULL REFERENCES public.societies (id) ON DELETE RESTRICT,
  amenity_id uuid,
  name text NOT NULL
    CHECK (name = btrim(name) AND char_length(name) BETWEEN 1 AND 120),
  quantity integer NOT NULL CHECK (quantity BETWEEN 1 AND 10000),
  fee_paise bigint NOT NULL DEFAULT 0
    CHECK (fee_paise BETWEEN 0 AND 9007199254740991),
  deposit_paise bigint NOT NULL DEFAULT 0
    CHECK (deposit_paise BETWEEN 0 AND 9007199254740991),
  active boolean NOT NULL DEFAULT true,
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  client_request_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  created_by uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_by uuid REFERENCES public.profiles (id) ON DELETE RESTRICT,
  CONSTRAINT amenity_equipment_amenity_fkey
    FOREIGN KEY (society_id, amenity_id)
    REFERENCES public.amenities (society_id, id) ON DELETE RESTRICT,
  UNIQUE (society_id, name),
  UNIQUE (society_id, id),
  UNIQUE (society_id, created_by, client_request_id)
);

CREATE TABLE public.amenity_equipment_reservations (
  id uuid PRIMARY KEY DEFAULT extensions.gen_random_uuid(),
  society_id uuid NOT NULL,
  equipment_id uuid NOT NULL,
  reservation_id uuid NOT NULL,
  quantity integer NOT NULL CHECK (quantity BETWEEN 1 AND 10000),
  fee_paise bigint NOT NULL
    CHECK (fee_paise BETWEEN 0 AND 9007199254740991),
  deposit_paise bigint NOT NULL
    CHECK (deposit_paise BETWEEN 0 AND 9007199254740991),
  issued_quantity integer NOT NULL DEFAULT 0 CHECK (issued_quantity >= 0),
  returned_quantity integer NOT NULL DEFAULT 0 CHECK (returned_quantity >= 0),
  status text NOT NULL
    CHECK (
      status IN ('reserved', 'issued', 'returned', 'missing', 'damaged', 'cancelled')
    ) DEFAULT 'reserved',
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  client_request_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  created_by uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_by uuid REFERENCES public.profiles (id) ON DELETE RESTRICT,
  CONSTRAINT amenity_equipment_reservations_equipment_fkey
    FOREIGN KEY (society_id, equipment_id)
    REFERENCES public.amenity_equipment (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT amenity_equipment_reservations_reservation_fkey
    FOREIGN KEY (society_id, reservation_id)
    REFERENCES public.amenity_reservations (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT amenity_equipment_reservations_quantities_check
    CHECK (
      issued_quantity <= quantity
      AND returned_quantity <= issued_quantity
    ),
  UNIQUE (society_id, reservation_id, equipment_id),
  UNIQUE (society_id, created_by, client_request_id),
  UNIQUE (society_id, id)
);

CREATE INDEX amenity_equipment_reservations_stock_idx
  ON public.amenity_equipment_reservations (
    society_id,
    equipment_id,
    status
  );

CREATE TABLE public.amenity_equipment_events (
  id uuid PRIMARY KEY DEFAULT extensions.gen_random_uuid(),
  society_id uuid NOT NULL,
  equipment_reservation_id uuid NOT NULL,
  action text NOT NULL
    CHECK (
      action IN ('reserved', 'issued', 'returned', 'missing', 'damaged', 'replaced', 'cancelled')
    ),
  quantity integer NOT NULL CHECK (quantity BETWEEN 1 AND 10000),
  note text
    CHECK (
      note IS NULL
      OR (note = btrim(note) AND char_length(note) BETWEEN 1 AND 500)
    ),
  evidence_path text
    CHECK (
      evidence_path IS NULL
      OR char_length(evidence_path) BETWEEN 1 AND 500
    ),
  changed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  changed_by uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  request_id text NOT NULL
    CHECK (request_id = btrim(request_id) AND char_length(request_id) BETWEEN 1 AND 100),
  CONSTRAINT amenity_equipment_events_reservation_fkey
    FOREIGN KEY (society_id, equipment_reservation_id)
    REFERENCES public.amenity_equipment_reservations (society_id, id) ON DELETE RESTRICT,
  UNIQUE (society_id, id)
);

CREATE TABLE public.amenity_checks (
  id uuid PRIMARY KEY DEFAULT extensions.gen_random_uuid(),
  society_id uuid NOT NULL,
  reservation_id uuid NOT NULL,
  phase text NOT NULL CHECK (phase IN ('before', 'attendance', 'after')),
  attendee_count integer CHECK (attendee_count IS NULL OR attendee_count BETWEEN 0 AND 10000),
  note text
    CHECK (
      note IS NULL
      OR (note = btrim(note) AND char_length(note) BETWEEN 1 AND 1000)
    ),
  evidence_path text
    CHECK (
      evidence_path IS NULL
      OR char_length(evidence_path) BETWEEN 1 AND 500
    ),
  recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  recorded_by uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  client_request_id uuid NOT NULL,
  CONSTRAINT amenity_checks_reservation_fkey
    FOREIGN KEY (society_id, reservation_id)
    REFERENCES public.amenity_reservations (society_id, id) ON DELETE RESTRICT,
  UNIQUE (society_id, recorded_by, client_request_id),
  UNIQUE (society_id, id)
);

CREATE INDEX amenity_checks_reservation_idx
  ON public.amenity_checks (society_id, reservation_id, phase, recorded_at);

ALTER TABLE public.amenity_equipment ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.amenity_equipment_reservations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.amenity_equipment_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.amenity_checks ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE
  public.amenity_equipment,
  public.amenity_equipment_reservations,
  public.amenity_equipment_events,
  public.amenity_checks
FROM PUBLIC, anon, authenticated, service_role;
CREATE POLICY amenity_equipment_no_direct_access
  ON public.amenity_equipment FOR ALL TO authenticated
  USING (false) WITH CHECK (false);
CREATE POLICY amenity_equipment_reservations_no_direct_access
  ON public.amenity_equipment_reservations FOR ALL TO authenticated
  USING (false) WITH CHECK (false);
CREATE POLICY amenity_equipment_events_no_direct_access
  ON public.amenity_equipment_events FOR ALL TO authenticated
  USING (false) WITH CHECK (false);
CREATE POLICY amenity_checks_no_direct_access
  ON public.amenity_checks FOR ALL TO authenticated
  USING (false) WITH CHECK (false);

CREATE TRIGGER amenity_equipment_set_updated_at
  BEFORE UPDATE ON public.amenity_equipment
  FOR EACH ROW EXECUTE FUNCTION private.set_updated_at_and_actor();
CREATE TRIGGER amenity_equipment_reservations_set_updated_at
  BEFORE UPDATE ON public.amenity_equipment_reservations
  FOR EACH ROW EXECUTE FUNCTION private.set_updated_at_and_actor();
CREATE TRIGGER amenity_equipment_events_append_only
  BEFORE UPDATE OR DELETE ON public.amenity_equipment_events
  FOR EACH ROW EXECUTE FUNCTION private.reject_append_only_mutation();

CREATE FUNCTION private.amenity_can_inspect(p_society_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT private.has_role(
    p_society_id,
    ARRAY['admin', 'hk_supervisor']::text[]
  )
$$;

CREATE FUNCTION public.amenity_equipment_save(
  p_society_id uuid,
  p_equipment_id uuid,
  p_amenity_id uuid,
  p_name text,
  p_quantity integer,
  p_fee_paise bigint,
  p_deposit_paise bigint,
  p_active boolean,
  p_expected_version integer,
  p_client_request_id uuid,
  p_request_id text
) RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  equipment public.amenity_equipment%ROWTYPE;
  clean_name text;
BEGIN
  PERFORM private.amenity_authorize(p_society_id, true, true);
  clean_name := private.core_toolkit_clean_text(
    p_name, 120, 'the equipment name', true
  );
  IF p_quantity NOT BETWEEN 1 AND 10000
    OR p_fee_paise NOT BETWEEN 0 AND 9007199254740991
    OR p_deposit_paise NOT BETWEEN 0 AND 9007199254740991
  THEN
    RAISE EXCEPTION 'Enter valid equipment stock and prices.' USING ERRCODE = '22023';
  END IF;
  IF p_equipment_id IS NULL THEN
    SELECT * INTO equipment
    FROM public.amenity_equipment
    WHERE society_id = p_society_id
      AND created_by = auth.uid()
      AND client_request_id = p_client_request_id;
    IF FOUND THEN
      RETURN equipment.id;
    END IF;
    INSERT INTO public.amenity_equipment (
      society_id, amenity_id, name, quantity, fee_paise, deposit_paise,
      active, client_request_id, created_by, updated_by
    ) VALUES (
      p_society_id, p_amenity_id, clean_name, p_quantity, p_fee_paise,
      p_deposit_paise, p_active, p_client_request_id, auth.uid(), auth.uid()
    )
    RETURNING * INTO equipment;
  ELSE
    SELECT * INTO equipment
    FROM public.amenity_equipment
    WHERE society_id = p_society_id AND id = p_equipment_id
    FOR UPDATE;
    IF NOT FOUND OR p_expected_version IS NULL
      OR equipment.version <> p_expected_version
    THEN
      RAISE EXCEPTION 'Equipment changed. Refresh and retry.' USING ERRCODE = '40001';
    END IF;
    UPDATE public.amenity_equipment
    SET
      amenity_id = p_amenity_id,
      name = clean_name,
      quantity = p_quantity,
      fee_paise = p_fee_paise,
      deposit_paise = p_deposit_paise,
      active = p_active,
      version = version + 1,
      updated_by = auth.uid()
    WHERE society_id = p_society_id AND id = p_equipment_id
    RETURNING * INTO equipment;
  END IF;
  PERFORM private.core_toolkit_audit(
    p_society_id,
    'amenity_equipment_save',
    'amenity_equipment',
    equipment.id::text,
    NULL,
    to_jsonb(equipment),
    p_request_id
  );
  RETURN equipment.id;
END;
$$;

CREATE FUNCTION public.amenity_equipment_reserve(
  p_society_id uuid,
  p_equipment_id uuid,
  p_reservation_id uuid,
  p_quantity integer,
  p_client_request_id uuid,
  p_request_id text
) RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  equipment public.amenity_equipment%ROWTYPE;
  reservation public.amenity_reservations%ROWTYPE;
  equipment_reservation public.amenity_equipment_reservations%ROWTYPE;
  occupied integer;
  hire_enabled boolean;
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
  SELECT * INTO equipment
  FROM public.amenity_equipment
  WHERE society_id = p_society_id AND id = p_equipment_id
    AND active
  FOR UPDATE;
  IF NOT FOUND OR p_quantity NOT BETWEEN 1 AND equipment.quantity THEN
    RAISE EXCEPTION 'Choose available equipment quantity.' USING ERRCODE = '22023';
  END IF;
  SELECT coalesce((
    SELECT (settings ->> 'equipment_hire_enabled')::boolean
    FROM public.module_configs
    WHERE society_id = p_society_id AND module_key = 'amenity'
  ), false) INTO hire_enabled;
  IF NOT hire_enabled AND (equipment.fee_paise > 0 OR equipment.deposit_paise > 0) THEN
    RAISE EXCEPTION 'Paid equipment hire is off. Choose free equipment.'
      USING ERRCODE = '23514';
  END IF;
  SELECT coalesce(sum(item.quantity), 0)::integer INTO occupied
  FROM public.amenity_equipment_reservations AS item
  JOIN public.amenity_reservations AS other
    ON other.society_id = item.society_id
    AND other.id = item.reservation_id
  WHERE item.society_id = p_society_id
    AND item.equipment_id = p_equipment_id
    AND item.status IN ('reserved', 'issued', 'missing', 'damaged')
    AND other.reserved_starts_at < reservation.reserved_ends_at
    AND other.reserved_ends_at > reservation.reserved_starts_at;
  IF occupied + p_quantity > equipment.quantity THEN
    RAISE EXCEPTION 'Equipment stock is unavailable for this interval.'
      USING ERRCODE = '23P01';
  END IF;
  SELECT * INTO equipment_reservation
  FROM public.amenity_equipment_reservations
  WHERE society_id = p_society_id
    AND created_by = auth.uid()
    AND client_request_id = p_client_request_id;
  IF FOUND THEN
    RETURN equipment_reservation.id;
  END IF;
  INSERT INTO public.amenity_equipment_reservations (
    society_id, equipment_id, reservation_id, quantity,
    fee_paise, deposit_paise, client_request_id, created_by, updated_by
  ) VALUES (
    p_society_id, equipment.id, reservation.id, p_quantity,
    equipment.fee_paise, equipment.deposit_paise,
    p_client_request_id, auth.uid(), auth.uid()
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

CREATE FUNCTION public.amenity_equipment_transition(
  p_society_id uuid,
  p_equipment_reservation_id uuid,
  p_action text,
  p_quantity integer,
  p_note text,
  p_evidence_path text,
  p_expected_version integer,
  p_request_id text
) RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  item public.amenity_equipment_reservations%ROWTYPE;
  next_status text;
BEGIN
  IF NOT private.amenity_can_inspect(p_society_id) THEN
    RAISE EXCEPTION 'Only an administrator or housekeeping supervisor can record equipment.'
      USING ERRCODE = '42501';
  END IF;
  SELECT * INTO item
  FROM public.amenity_equipment_reservations
  WHERE society_id = p_society_id AND id = p_equipment_reservation_id
  FOR UPDATE;
  IF NOT FOUND OR p_expected_version IS NULL OR item.version <> p_expected_version THEN
    RAISE EXCEPTION 'Equipment reservation changed.' USING ERRCODE = '40001';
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
    IF item.status NOT IN ('reserved', 'issued') THEN
      RAISE EXCEPTION 'This equipment is already closed.' USING ERRCODE = '22023';
    END IF;
    IF p_evidence_path IS NULL
      OR length(btrim(p_evidence_path)) NOT BETWEEN 1 AND 500
    THEN
      RAISE EXCEPTION 'Add evidence for missing or damaged equipment.'
        USING ERRCODE = '22023';
    END IF;
    next_status := p_action;
  ELSE
    RAISE EXCEPTION 'Choose a valid equipment action.' USING ERRCODE = '22023';
  END IF;
  UPDATE public.amenity_equipment_reservations
  SET
    issued_quantity = CASE
      WHEN p_action = 'issued' THEN p_quantity
      ELSE issued_quantity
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
  RETURN item.id;
END;
$$;

CREATE FUNCTION public.amenity_check_record(
  p_society_id uuid,
  p_reservation_id uuid,
  p_phase text,
  p_attendee_count integer,
  p_note text,
  p_evidence_path text,
  p_client_request_id uuid,
  p_request_id text
) RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  check_id uuid;
BEGIN
  IF NOT private.amenity_can_inspect(p_society_id) THEN
    RAISE EXCEPTION 'Only an administrator or housekeeping supervisor can record condition.'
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
  IF check_id IS NOT NULL THEN
    RETURN check_id;
  END IF;
  INSERT INTO public.amenity_checks (
    society_id, reservation_id, phase, attendee_count, note,
    evidence_path, recorded_by, client_request_id
  ) VALUES (
    p_society_id, p_reservation_id, p_phase, p_attendee_count, p_note,
    p_evidence_path, auth.uid(), p_client_request_id
  )
  RETURNING id INTO check_id;
  RETURN check_id;
END;
$$;

CREATE FUNCTION public.amenity_equipment_get(p_society_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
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

CREATE FUNCTION public.amenity_reservations_get(
  p_society_id uuid,
  p_date date
) RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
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
  SELECT timezone INTO zone
  FROM public.societies
  WHERE id = p_society_id;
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
        private.amenity_can_inspect(p_society_id)
        OR private.has_role(p_society_id, ARRAY['admin', 'committee']::text[])
        OR private.occupies_unit(reservation.unit_id)
      )
  ), '[]'::jsonb);
END;
$$;

CREATE OR REPLACE FUNCTION public.amenity_capacity_settings_get(p_society_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  settings jsonb;
BEGIN
  PERFORM private.amenity_authorize(p_society_id, false, false);
  SELECT coalesce(config.settings, '{}'::jsonb) INTO settings
  FROM public.module_configs AS config
  WHERE config.society_id = p_society_id
    AND config.module_key = 'amenity';
  RETURN jsonb_build_object(
    'can_manage', private.has_role(p_society_id, ARRAY['admin']::text[]),
    'equipment_hire_enabled',
      coalesce((settings ->> 'equipment_hire_enabled')::boolean, false),
    'damage_mode', coalesce(settings ->> 'damage_mode', 'deposit_first'),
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

CREATE FUNCTION public.amenity_facility_settings_save(
  p_society_id uuid,
  p_equipment_hire_enabled boolean,
  p_damage_mode text,
  p_request_id text
) RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  PERFORM private.amenity_authorize(p_society_id, true, true);
  IF p_damage_mode NOT IN ('deposit_first', 'full_fine') THEN
    RAISE EXCEPTION 'Choose a valid damage settlement mode.' USING ERRCODE = '22023';
  END IF;
  UPDATE public.module_configs
  SET
    settings = coalesce(settings, '{}'::jsonb)
      || jsonb_build_object(
        'equipment_hire_enabled', p_equipment_hire_enabled,
        'damage_mode', p_damage_mode
      ),
    updated_by = auth.uid(),
    updated_at = clock_timestamp()
  WHERE society_id = p_society_id AND module_key = 'amenity';
  INSERT INTO public.audit_logs (
    society_id, actor_id, actor_role, action, entity_type, entity_id,
    "after", request_id
  ) VALUES (
    p_society_id, auth.uid(), 'admin', 'amenity.facility_settings.update',
    'module', 'amenity',
    jsonb_build_object(
      'equipment_hire_enabled', p_equipment_hire_enabled,
      'damage_mode', p_damage_mode
    ),
    p_request_id
  );
END;
$$;

REVOKE ALL ON FUNCTION public.amenity_equipment_save(
  uuid, uuid, uuid, text, integer, bigint, bigint, boolean, integer, uuid, text
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.amenity_equipment_save(
  uuid, uuid, uuid, text, integer, bigint, bigint, boolean, integer, uuid, text
) TO authenticated;
REVOKE ALL ON FUNCTION public.amenity_equipment_reserve(
  uuid, uuid, uuid, integer, uuid, text
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.amenity_equipment_reserve(
  uuid, uuid, uuid, integer, uuid, text
) TO authenticated;
REVOKE ALL ON FUNCTION public.amenity_equipment_transition(
  uuid, uuid, text, integer, text, text, integer, text
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.amenity_equipment_transition(
  uuid, uuid, text, integer, text, text, integer, text
) TO authenticated;
REVOKE ALL ON FUNCTION public.amenity_check_record(
  uuid, uuid, text, integer, text, text, uuid, text
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.amenity_check_record(
  uuid, uuid, text, integer, text, text, uuid, text
) TO authenticated;
REVOKE ALL ON FUNCTION public.amenity_equipment_get(uuid)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.amenity_equipment_get(uuid)
  TO authenticated;
REVOKE ALL ON FUNCTION public.amenity_reservations_get(uuid, date)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.amenity_reservations_get(uuid, date)
  TO authenticated;
REVOKE ALL ON FUNCTION public.amenity_facility_settings_save(
  uuid, boolean, text, text
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.amenity_facility_settings_save(
  uuid, boolean, text, text
) TO authenticated;
