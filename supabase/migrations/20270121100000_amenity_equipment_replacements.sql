-- Add auditable equipment impact discovery and explicit household replacement decisions.
CREATE TABLE public.amenity_equipment_replacement_work (
  id uuid PRIMARY KEY DEFAULT extensions.gen_random_uuid(),
  society_id uuid NOT NULL REFERENCES public.societies (id) ON DELETE RESTRICT,
  equipment_reservation_id uuid,
  equipment_hire_id uuid,
  original_equipment_id uuid NOT NULL,
  replacement_equipment_id uuid,
  unit_id uuid NOT NULL,
  booked_by uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  quantity integer NOT NULL CHECK (quantity BETWEEN 1 AND 10000),
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL CHECK (ends_at > starts_at),
  original_fee_paise bigint NOT NULL DEFAULT 0
    CHECK (original_fee_paise BETWEEN 0 AND 9007199254740991),
  original_deposit_paise bigint NOT NULL DEFAULT 0
    CHECK (original_deposit_paise BETWEEN 0 AND 9007199254740991),
  status text NOT NULL DEFAULT 'open'
    CHECK (
      status IN (
        'open',
        'offered',
        'accepted',
        'replan_requested',
        'cancelled',
        'source_closed'
      )
    ),
  source_version_at_offer integer,
  reservation_version_at_offer integer,
  replacement_version_at_offer integer,
  offer_expected_version integer,
  offer_client_request_id uuid,
  offered_by uuid REFERENCES public.profiles (id) ON DELETE RESTRICT,
  offered_at timestamptz,
  decision text CHECK (decision IN ('accept', 'replan', 'cancel')),
  decision_expected_version integer,
  decision_client_request_id uuid,
  decided_by uuid REFERENCES public.profiles (id) ON DELETE RESTRICT,
  decided_at timestamptz,
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_by uuid REFERENCES public.profiles (id) ON DELETE RESTRICT,
  CONSTRAINT amenity_equipment_replacement_work_source_check
    CHECK (
      (equipment_reservation_id IS NOT NULL AND equipment_hire_id IS NULL)
      OR (equipment_reservation_id IS NULL AND equipment_hire_id IS NOT NULL)
    ),
  CONSTRAINT amenity_equipment_replacement_work_offer_check
    CHECK (
      (
        status = 'open'
        AND replacement_equipment_id IS NULL
        AND source_version_at_offer IS NULL
        AND reservation_version_at_offer IS NULL
        AND replacement_version_at_offer IS NULL
        AND offer_expected_version IS NULL
        AND offer_client_request_id IS NULL
        AND offered_by IS NULL
        AND offered_at IS NULL
      )
      OR (
        status <> 'open'
        AND status <> 'source_closed'
        AND replacement_equipment_id IS NOT NULL
        AND source_version_at_offer IS NOT NULL
        AND replacement_version_at_offer IS NOT NULL
        AND offer_expected_version IS NOT NULL
        AND offer_client_request_id IS NOT NULL
        AND offered_by IS NOT NULL
        AND offered_at IS NOT NULL
      )
      OR status = 'source_closed'
    ),
  CONSTRAINT amenity_equipment_replacement_work_decision_state_check
    CHECK (
      (
        status IN ('open', 'offered', 'source_closed')
        AND decision IS NULL
        AND decision_expected_version IS NULL
        AND decision_client_request_id IS NULL
        AND decided_by IS NULL
        AND decided_at IS NULL
      )
      OR (
        status <> 'offered'
        AND (
          status IN ('open', 'offered', 'source_closed')
          OR (
            decision IS NOT NULL
            AND decision_expected_version IS NOT NULL
            AND decision_client_request_id IS NOT NULL
            AND decided_by IS NOT NULL
            AND decided_at IS NOT NULL
          )
        )
      )
    ),
  CONSTRAINT amenity_equipment_replacement_work_unit_fkey
    FOREIGN KEY (society_id, unit_id)
    REFERENCES public.units (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT amenity_equipment_replacement_work_original_fkey
    FOREIGN KEY (society_id, original_equipment_id)
    REFERENCES public.amenity_equipment (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT amenity_equipment_replacement_work_replacement_fkey
    FOREIGN KEY (society_id, replacement_equipment_id)
    REFERENCES public.amenity_equipment (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT amenity_equipment_replacement_work_reservation_fkey
    FOREIGN KEY (society_id, equipment_reservation_id)
    REFERENCES public.amenity_equipment_reservations (society_id, id)
    ON DELETE RESTRICT,
  CONSTRAINT amenity_equipment_replacement_work_hire_fkey
    FOREIGN KEY (society_id, equipment_hire_id)
    REFERENCES public.amenity_equipment_hires (society_id, id)
    ON DELETE RESTRICT,
  UNIQUE (society_id, id)
);

CREATE UNIQUE INDEX amenity_equipment_replacement_linked_source_idx
  ON public.amenity_equipment_replacement_work (
    society_id,
    equipment_reservation_id
  )
  WHERE equipment_reservation_id IS NOT NULL
    AND status IN ('open', 'offered');

CREATE UNIQUE INDEX amenity_equipment_replacement_hire_source_idx
  ON public.amenity_equipment_replacement_work (
    society_id,
    equipment_hire_id
  )
  WHERE equipment_hire_id IS NOT NULL
    AND status IN ('open', 'offered');

CREATE UNIQUE INDEX amenity_equipment_replacement_offer_request_idx
  ON public.amenity_equipment_replacement_work (
    society_id,
    offered_by,
    offer_client_request_id
  )
  WHERE offer_client_request_id IS NOT NULL;

CREATE UNIQUE INDEX amenity_equipment_replacement_decision_request_idx
  ON public.amenity_equipment_replacement_work (
    society_id,
    booked_by,
    decision_client_request_id
  )
  WHERE decision_client_request_id IS NOT NULL;

CREATE INDEX amenity_equipment_replacement_work_status_idx
  ON public.amenity_equipment_replacement_work (
    society_id,
    status,
    updated_at
  );

ALTER TABLE public.amenity_equipment_hires
  ADD COLUMN credit_ledger_id bigint UNIQUE,
  ADD CONSTRAINT amenity_equipment_hires_credit_fkey
    FOREIGN KEY (society_id, unit_id, credit_ledger_id)
    REFERENCES public.billing_ledger_entries (society_id, unit_id, id)
    ON DELETE RESTRICT;
ALTER TABLE public.amenity_equipment_reservations
  ADD COLUMN unit_id uuid,
  ADD COLUMN credit_ledger_id bigint UNIQUE;
UPDATE public.amenity_equipment_reservations AS item
SET unit_id = reservation.unit_id
FROM public.amenity_reservations AS reservation
WHERE reservation.society_id = item.society_id
  AND reservation.id = item.reservation_id;
ALTER TABLE public.amenity_equipment_reservations
  ALTER COLUMN unit_id SET NOT NULL,
  ADD CONSTRAINT amenity_equipment_reservations_unit_fkey
    FOREIGN KEY (society_id, unit_id)
    REFERENCES public.units (society_id, id) ON DELETE RESTRICT,
  ADD CONSTRAINT amenity_equipment_reservations_credit_fkey
    FOREIGN KEY (society_id, unit_id, credit_ledger_id)
    REFERENCES public.billing_ledger_entries (society_id, unit_id, id)
    ON DELETE RESTRICT;

ALTER TABLE public.amenity_equipment_replacement_work ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.amenity_equipment_replacement_work
  FROM PUBLIC, anon, authenticated, service_role;
CREATE POLICY amenity_equipment_replacement_work_no_direct_access
  ON public.amenity_equipment_replacement_work
  FOR ALL TO authenticated USING (false) WITH CHECK (false);

CREATE TRIGGER amenity_equipment_replacement_work_set_updated_at
  BEFORE UPDATE ON public.amenity_equipment_replacement_work
  FOR EACH ROW EXECUTE FUNCTION private.set_updated_at_and_actor();

CREATE FUNCTION private.amenity_equipment_reservation_unit()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  SELECT reservation.unit_id INTO NEW.unit_id
  FROM public.amenity_reservations AS reservation
  WHERE reservation.society_id = NEW.society_id
    AND reservation.id = NEW.reservation_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Linked equipment reservation not found.'
      USING ERRCODE = 'P0002';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER amenity_equipment_reservations_unit
  BEFORE INSERT OR UPDATE OF reservation_id, unit_id
  ON public.amenity_equipment_reservations
  FOR EACH ROW EXECUTE FUNCTION private.amenity_equipment_reservation_unit();

CREATE OR REPLACE FUNCTION private.amenity_equipment_transition(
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
  IF NOT FOUND OR p_expected_version IS NULL
    OR item.version <> p_expected_version
  THEN
    RAISE EXCEPTION 'Equipment reservation changed.' USING ERRCODE = '40001';
  END IF;
  SELECT * INTO reservation
  FROM public.amenity_reservations
  WHERE society_id = p_society_id AND id = item.reservation_id;
  SELECT * INTO equipment
  FROM public.amenity_equipment
  WHERE society_id = p_society_id AND id = item.equipment_id
  FOR UPDATE;
  IF NOT private.amenity_can_inspect_reservation(p_society_id, reservation.id)
  THEN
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
    IF item.status NOT IN ('reserved', 'issued') OR p_quantity > item.quantity
    THEN
      RAISE EXCEPTION 'This equipment cannot be marked unavailable.'
        USING ERRCODE = '22023';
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
    RAISE EXCEPTION 'Choose a valid equipment action.'
      USING ERRCODE = '22023';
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
  RETURN item.id;
END;
$$;

CREATE FUNCTION private.amenity_equipment_replacement_work_create()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  work public.amenity_equipment_replacement_work%ROWTYPE;
  current_unavailable integer;
BEGIN
  SELECT unavailable_quantity INTO current_unavailable
  FROM public.amenity_equipment
  WHERE society_id = NEW.society_id AND id = NEW.id;
  IF COALESCE(current_unavailable, 0) = 0 THEN
    RETURN NEW;
  END IF;
  FOR work IN
    INSERT INTO public.amenity_equipment_replacement_work (
      society_id,
      equipment_reservation_id,
      original_equipment_id,
      unit_id,
      booked_by,
      quantity,
      starts_at,
      ends_at,
      original_fee_paise,
      original_deposit_paise
    )
    SELECT
      item.society_id,
      item.id,
      item.equipment_id,
      reservation.unit_id,
      reservation.booked_by,
      item.quantity,
      reservation.reserved_starts_at,
      reservation.reserved_ends_at,
      item.fee_total_paise,
      item.deposit_total_paise
    FROM public.amenity_equipment_reservations AS item
    JOIN public.amenity_reservations AS reservation
      ON reservation.society_id = item.society_id
      AND reservation.id = item.reservation_id
    WHERE item.society_id = NEW.society_id
      AND item.equipment_id = NEW.id
      AND item.status IN ('reserved', 'issued')
      AND reservation.status IN ('awaiting_deposit', 'confirmed')
      AND reservation.actual_starts_at > clock_timestamp()
    ON CONFLICT DO NOTHING
    RETURNING *
  LOOP
    IF EXISTS (
      SELECT 1
      FROM public.memberships
      WHERE society_id = work.society_id
        AND user_id = work.booked_by
        AND status = 'active'
    ) THEN
      PERFORM private.create_notification(
        work.society_id,
        work.booked_by,
        'amenity_equipment',
        'Reserved equipment needs review',
        'An item became unavailable. Ask for an equivalent replacement, replan or cancellation.',
        'amenity_booking',
        work.id,
        'amenity-equipment-impact'
      );
    END IF;
  END LOOP;

  FOR work IN
    INSERT INTO public.amenity_equipment_replacement_work (
      society_id,
      equipment_hire_id,
      original_equipment_id,
      unit_id,
      booked_by,
      quantity,
      starts_at,
      ends_at,
      original_fee_paise,
      original_deposit_paise
    )
    SELECT
      hire.society_id,
      hire.id,
      hire.equipment_id,
      hire.unit_id,
      hire.booked_by,
      hire.quantity,
      hire.starts_at,
      hire.ends_at,
      hire.fee_total_paise,
      hire.deposit_total_paise
    FROM public.amenity_equipment_hires AS hire
    WHERE hire.society_id = NEW.society_id
      AND hire.equipment_id = NEW.id
      AND hire.status IN ('awaiting_deposit', 'confirmed')
      AND hire.starts_at > clock_timestamp()
    ON CONFLICT DO NOTHING
    RETURNING *
  LOOP
    IF EXISTS (
      SELECT 1
      FROM public.memberships
      WHERE society_id = work.society_id
        AND user_id = work.booked_by
        AND status = 'active'
    ) THEN
      PERFORM private.create_notification(
        work.society_id,
        work.booked_by,
        'amenity_equipment',
        'Reserved equipment needs review',
        'An item became unavailable. Ask for an equivalent replacement, replan or cancellation.',
        'amenity_booking',
        work.id,
        'amenity-equipment-impact'
      );
    END IF;
  END LOOP;
  RETURN NEW;
END;
$$;

CREATE CONSTRAINT TRIGGER amenity_equipment_replacement_work_refresh
  AFTER UPDATE OF unavailable_quantity ON public.amenity_equipment
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW
  WHEN (NEW.unavailable_quantity > OLD.unavailable_quantity)
  EXECUTE FUNCTION private.amenity_equipment_replacement_work_create();

INSERT INTO public.amenity_equipment_replacement_work (
  society_id,
  equipment_reservation_id,
  original_equipment_id,
  unit_id,
  booked_by,
  quantity,
  starts_at,
  ends_at,
  original_fee_paise,
  original_deposit_paise
)
SELECT
  item.society_id,
  item.id,
  item.equipment_id,
  reservation.unit_id,
  reservation.booked_by,
  item.quantity,
  reservation.reserved_starts_at,
  reservation.reserved_ends_at,
  item.fee_total_paise,
  item.deposit_total_paise
FROM public.amenity_equipment_reservations AS item
JOIN public.amenity_reservations AS reservation
  ON reservation.society_id = item.society_id
  AND reservation.id = item.reservation_id
JOIN public.amenity_equipment AS equipment
  ON equipment.society_id = item.society_id
  AND equipment.id = item.equipment_id
WHERE item.status IN ('reserved', 'issued')
  AND reservation.status IN ('awaiting_deposit', 'confirmed')
  AND reservation.actual_starts_at > clock_timestamp()
  AND equipment.unavailable_quantity > 0
ON CONFLICT DO NOTHING;

INSERT INTO public.amenity_equipment_replacement_work (
  society_id,
  equipment_hire_id,
  original_equipment_id,
  unit_id,
  booked_by,
  quantity,
  starts_at,
  ends_at,
  original_fee_paise,
  original_deposit_paise
)
SELECT
  hire.society_id,
  hire.id,
  hire.equipment_id,
  hire.unit_id,
  hire.booked_by,
  hire.quantity,
  hire.starts_at,
  hire.ends_at,
  hire.fee_total_paise,
  hire.deposit_total_paise
FROM public.amenity_equipment_hires AS hire
JOIN public.amenity_equipment AS equipment
  ON equipment.society_id = hire.society_id
  AND equipment.id = hire.equipment_id
WHERE hire.status IN ('awaiting_deposit', 'confirmed')
  AND hire.starts_at > clock_timestamp()
  AND equipment.unavailable_quantity > 0
ON CONFLICT DO NOTHING;

CREATE OR REPLACE FUNCTION private.amenity_equipment_standalone_stock_guard()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  equipment public.amenity_equipment%ROWTYPE;
  linked_occupied integer;
  standalone_occupied integer;
BEGIN
  IF NEW.status NOT IN ('awaiting_deposit', 'confirmed', 'issued') THEN
    RETURN NEW;
  END IF;
  SELECT * INTO equipment
  FROM public.amenity_equipment
  WHERE society_id = NEW.society_id AND id = NEW.equipment_id
  FOR UPDATE;
  SELECT COALESCE(sum(item.quantity), 0)::integer INTO linked_occupied
  FROM public.amenity_equipment_reservations AS item
  JOIN public.amenity_reservations AS reservation
    ON reservation.society_id = item.society_id
    AND reservation.id = item.reservation_id
  WHERE item.society_id = NEW.society_id
    AND item.equipment_id = NEW.equipment_id
    AND item.status IN ('reserved', 'issued')
    AND reservation.reserved_starts_at < NEW.ends_at
    AND reservation.reserved_ends_at > NEW.starts_at;
  SELECT COALESCE(sum(hire.quantity), 0)::integer INTO standalone_occupied
  FROM public.amenity_equipment_hires AS hire
  WHERE hire.society_id = NEW.society_id
    AND hire.equipment_id = NEW.equipment_id
    AND hire.status IN ('awaiting_deposit', 'confirmed', 'issued')
    AND hire.starts_at < NEW.ends_at
    AND hire.ends_at > NEW.starts_at
    AND hire.id IS DISTINCT FROM NEW.id;
  IF linked_occupied + standalone_occupied
    + NEW.quantity + equipment.unavailable_quantity > equipment.quantity
  THEN
    RAISE EXCEPTION 'Equipment stock is unavailable for this interval.'
      USING ERRCODE = '23P01';
  END IF;
  RETURN NEW;
END;
$$;

CREATE FUNCTION private.amenity_equipment_replacement_stock_available(
  p_society_id uuid,
  p_equipment_id uuid,
  p_starts_at timestamptz,
  p_ends_at timestamptz,
  p_quantity integer,
  p_equipment_reservation_id uuid,
  p_equipment_hire_id uuid
) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT COALESCE(
    (
      SELECT sum(item.quantity)::integer
      FROM public.amenity_equipment_reservations AS item
      JOIN public.amenity_reservations AS reservation
        ON reservation.society_id = item.society_id
        AND reservation.id = item.reservation_id
      WHERE item.society_id = p_society_id
        AND item.equipment_id = p_equipment_id
        AND item.status IN ('reserved', 'issued')
        AND reservation.status IN ('awaiting_deposit', 'confirmed')
        AND item.id IS DISTINCT FROM p_equipment_reservation_id
        AND reservation.reserved_starts_at < p_ends_at
        AND reservation.reserved_ends_at > p_starts_at
    ),
    0
  ) + COALESCE(
    (
      SELECT sum(hire.quantity)::integer
      FROM public.amenity_equipment_hires AS hire
      WHERE hire.society_id = p_society_id
        AND hire.equipment_id = p_equipment_id
        AND hire.status IN ('awaiting_deposit', 'confirmed', 'issued')
        AND hire.id IS DISTINCT FROM p_equipment_hire_id
        AND hire.starts_at < p_ends_at
        AND hire.ends_at > p_starts_at
    ),
    0
  ) + p_quantity + (
    SELECT equipment.unavailable_quantity
    FROM public.amenity_equipment AS equipment
    WHERE equipment.society_id = p_society_id
      AND equipment.id = p_equipment_id
  ) <= (
    SELECT equipment.quantity
    FROM public.amenity_equipment AS equipment
    WHERE equipment.society_id = p_society_id
      AND equipment.id = p_equipment_id
  )
$$;

CREATE FUNCTION public.amenity_equipment_replacements_get(p_society_id uuid)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  can_manage boolean;
BEGIN
  PERFORM private.amenity_authorize(p_society_id, false, false);
  can_manage := private.has_role(p_society_id, ARRAY['admin']::text[]);
  RETURN COALESCE((
    SELECT jsonb_agg(
      jsonb_build_object(
        'id', work.id,
        'source_kind',
          CASE WHEN work.equipment_reservation_id IS NOT NULL
            THEN 'linked' ELSE 'standalone' END,
        'source_id',
          COALESCE(work.equipment_reservation_id, work.equipment_hire_id),
        'booking_id', reservation.booking_id,
        'unit_number', unit.number,
        'original_equipment_id', work.original_equipment_id,
        'original_equipment_name', original.name,
        'replacement_equipment_id', work.replacement_equipment_id,
        'replacement_equipment_name', replacement.name,
        'quantity', work.quantity,
        'starts_at', work.starts_at,
        'ends_at', work.ends_at,
        'original_fee_paise', work.original_fee_paise,
        'original_deposit_paise', work.original_deposit_paise,
        'can_decide',
          work.booked_by = auth.uid()
          AND work.status = 'offered'
          AND private.occupies_unit(work.unit_id),
        'status', work.status,
        'version', work.version,
        'created_at', work.created_at,
        'updated_at', work.updated_at
      ) ORDER BY work.starts_at, work.id
    )
    FROM public.amenity_equipment_replacement_work AS work
    JOIN public.units AS unit
      ON unit.society_id = work.society_id
      AND unit.id = work.unit_id
    JOIN public.amenity_equipment AS original
      ON original.society_id = work.society_id
      AND original.id = work.original_equipment_id
    LEFT JOIN public.amenity_equipment AS replacement
      ON replacement.society_id = work.society_id
      AND replacement.id = work.replacement_equipment_id
    LEFT JOIN public.amenity_equipment_reservations AS item
      ON item.society_id = work.society_id
      AND item.id = work.equipment_reservation_id
    LEFT JOIN public.amenity_reservations AS reservation
      ON reservation.society_id = item.society_id
      AND reservation.id = item.reservation_id
    WHERE work.society_id = p_society_id
      AND (
        can_manage
        OR (
          work.booked_by = auth.uid()
          AND work.status = 'offered'
          AND private.occupies_unit(work.unit_id)
        )
      )
  ), '[]'::jsonb);
END;
$$;

CREATE FUNCTION public.amenity_equipment_replacement_offer(
  p_society_id uuid,
  p_work_id uuid,
  p_replacement_equipment_id uuid,
  p_expected_version integer,
  p_client_request_id uuid,
  p_request_id text
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  work public.amenity_equipment_replacement_work%ROWTYPE;
  replay public.amenity_equipment_replacement_work%ROWTYPE;
  replacement public.amenity_equipment%ROWTYPE;
  item public.amenity_equipment_reservations%ROWTYPE;
  reservation public.amenity_reservations%ROWTYPE;
  booking public.amenity_bookings%ROWTYPE;
  hire public.amenity_equipment_hires%ROWTYPE;
  source_reservation_id uuid;
  source_booking_id uuid;
BEGIN
  PERFORM private.amenity_authorize(p_society_id, true, true);
  IF p_client_request_id IS NULL THEN
    RAISE EXCEPTION 'A client request identifier is required.'
      USING ERRCODE = '22023';
  END IF;
  PERFORM pg_advisory_xact_lock(
    hashtextextended(
      p_society_id::text || ':' || auth.uid()::text || ':' ||
      p_client_request_id::text,
      0
    )
  );
  SELECT * INTO replay
  FROM public.amenity_equipment_replacement_work
  WHERE society_id = p_society_id
    AND offered_by = auth.uid()
    AND offer_client_request_id = p_client_request_id;
  IF FOUND THEN
    IF replay.id = p_work_id
      AND replay.replacement_equipment_id = p_replacement_equipment_id
      AND replay.offer_expected_version = p_expected_version
    THEN
      RETURN jsonb_build_object(
        'id', replay.id,
        'status', replay.status,
        'version', replay.version
      );
    END IF;
    RAISE EXCEPTION 'This request identifier was already used for another offer.'
      USING ERRCODE = '23505';
  END IF;

  SELECT * INTO work
  FROM public.amenity_equipment_replacement_work
  WHERE society_id = p_society_id AND id = p_work_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Replacement work not found.' USING ERRCODE = 'P0002';
  END IF;
  IF work.equipment_reservation_id IS NOT NULL THEN
    SELECT linked_reservation.id, linked_reservation.booking_id
      INTO source_reservation_id, source_booking_id
    FROM public.amenity_equipment_reservations AS item_source
    JOIN public.amenity_reservations AS linked_reservation
      ON linked_reservation.society_id = item_source.society_id
      AND linked_reservation.id = item_source.reservation_id
    WHERE item_source.society_id = p_society_id
      AND item_source.id = work.equipment_reservation_id;
    SELECT * INTO booking
    FROM public.amenity_bookings
    WHERE society_id = p_society_id AND id = source_booking_id
    FOR KEY SHARE;
    SELECT * INTO reservation
    FROM public.amenity_reservations
    WHERE society_id = p_society_id AND id = source_reservation_id
    FOR SHARE;
    SELECT * INTO item
    FROM public.amenity_equipment_reservations
    WHERE society_id = p_society_id AND id = work.equipment_reservation_id
    FOR SHARE;
    IF item.equipment_id <> work.original_equipment_id
      OR item.status NOT IN ('reserved', 'issued')
      OR reservation.status NOT IN ('awaiting_deposit', 'confirmed')
      OR reservation.actual_starts_at <= clock_timestamp()
    THEN
      RAISE EXCEPTION 'The original linked booking changed.'
        USING ERRCODE = '40001';
    END IF;
  ELSE
    SELECT * INTO hire
    FROM public.amenity_equipment_hires
    WHERE society_id = p_society_id AND id = work.equipment_hire_id
    FOR SHARE;
    IF hire.equipment_id <> work.original_equipment_id
      OR hire.status NOT IN ('awaiting_deposit', 'confirmed')
      OR hire.starts_at <= clock_timestamp()
    THEN
      RAISE EXCEPTION 'The original standalone hire changed.'
        USING ERRCODE = '40001';
    END IF;
  END IF;
  SELECT * INTO work
  FROM public.amenity_equipment_replacement_work
  WHERE society_id = p_society_id AND id = p_work_id
  FOR UPDATE;
  IF work.status NOT IN ('open', 'offered')
    OR p_expected_version IS NULL
    OR work.version <> p_expected_version
  THEN
    RAISE EXCEPTION 'Replacement work changed. Refresh before offering.'
        USING ERRCODE = '40001';
  END IF;
  SELECT * INTO replacement
  FROM public.amenity_equipment
  WHERE society_id = p_society_id
    AND id = p_replacement_equipment_id
    AND id <> work.original_equipment_id
    AND active
    AND quantity >= work.quantity
  FOR SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Choose different active equipment for the full quantity.'
        USING ERRCODE = '22023';
  END IF;

  UPDATE public.amenity_equipment_replacement_work
  SET
    replacement_equipment_id = replacement.id,
    status = 'offered',
    source_version_at_offer =
      CASE WHEN item.id IS NULL THEN hire.version ELSE item.version END,
    reservation_version_at_offer = reservation.version,
    replacement_version_at_offer = replacement.version,
    offer_expected_version = p_expected_version,
    offer_client_request_id = p_client_request_id,
    offered_by = auth.uid(),
    offered_at = clock_timestamp(),
    version = version + 1,
    updated_at = clock_timestamp()
  WHERE society_id = p_society_id AND id = work.id
  RETURNING * INTO work;

  INSERT INTO public.audit_logs (
    society_id, actor_id, actor_role, action, entity_type, entity_id,
    "after", request_id
  ) VALUES (
    p_society_id, auth.uid(), 'admin',
    'amenity.replacement_offer', 'amenity_equipment_replacement_work',
    work.id::text,
    jsonb_build_object(
      'original_equipment_id', work.original_equipment_id,
      'replacement_equipment_id', work.replacement_equipment_id,
      'quantity', work.quantity,
      'original_fee_paise', work.original_fee_paise,
      'original_deposit_paise', work.original_deposit_paise
    ),
    p_request_id
  );
  IF EXISTS (
    SELECT 1
    FROM public.memberships
    WHERE society_id = p_society_id
      AND user_id = work.booked_by
      AND status = 'active'
  ) THEN
    PERFORM private.create_notification(
      p_society_id,
      work.booked_by,
      'amenity_equipment',
      'Equivalent equipment offered',
      left(
        replacement.name || ': review the item, quantity, dates, fee and deposit.',
        300
      ),
      'amenity_booking',
      work.id,
      p_request_id
    );
  END IF;
  RETURN jsonb_build_object(
    'id', work.id,
    'status', work.status,
    'version', work.version
  );
END;
$$;

CREATE FUNCTION public.amenity_equipment_replacement_decide(
  p_society_id uuid,
  p_work_id uuid,
  p_decision text,
  p_expected_version integer,
  p_client_request_id uuid,
  p_request_id text
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  work public.amenity_equipment_replacement_work%ROWTYPE;
  replay public.amenity_equipment_replacement_work%ROWTYPE;
  replacement public.amenity_equipment%ROWTYPE;
  item public.amenity_equipment_reservations%ROWTYPE;
  reservation public.amenity_reservations%ROWTYPE;
  booking public.amenity_bookings%ROWTYPE;
  hire public.amenity_equipment_hires%ROWTYPE;
  credit_id bigint;
  source_reservation_id uuid;
  source_booking_id uuid;
BEGIN
  PERFORM private.amenity_authorize(p_society_id, false, true);
  IF p_client_request_id IS NULL THEN
    RAISE EXCEPTION 'A client request identifier is required.'
      USING ERRCODE = '22023';
  END IF;
  IF p_decision NOT IN ('accept', 'replan', 'cancel') THEN
    RAISE EXCEPTION 'Choose accept, replan or cancel.'
      USING ERRCODE = '22023';
  END IF;
  PERFORM pg_advisory_xact_lock(
    hashtextextended(
      p_society_id::text || ':' || auth.uid()::text || ':' ||
      p_client_request_id::text,
      0
    )
  );
  SELECT * INTO replay
  FROM public.amenity_equipment_replacement_work
  WHERE society_id = p_society_id
    AND booked_by = auth.uid()
    AND decision_client_request_id = p_client_request_id;
  IF FOUND THEN
    IF replay.id = p_work_id
      AND replay.decision = p_decision
      AND replay.decision_expected_version = p_expected_version
    THEN
      RETURN jsonb_build_object(
        'id', replay.id,
        'decision', replay.decision,
        'status', replay.status,
        'version', replay.version
      );
    END IF;
    RAISE EXCEPTION 'This request identifier was already used for another decision.'
      USING ERRCODE = '23505';
  END IF;

  SELECT * INTO work
  FROM public.amenity_equipment_replacement_work
  WHERE society_id = p_society_id AND id = p_work_id;
  IF NOT FOUND
    OR work.booked_by <> auth.uid()
  THEN
    RAISE EXCEPTION 'The replacement offer changed. Refresh before deciding.'
      USING ERRCODE = '40001';
  END IF;

  IF work.equipment_reservation_id IS NOT NULL THEN
    SELECT linked_reservation.id, linked_reservation.booking_id
      INTO source_reservation_id, source_booking_id
    FROM public.amenity_equipment_reservations AS item_source
    JOIN public.amenity_reservations AS linked_reservation
      ON linked_reservation.society_id = item_source.society_id
      AND linked_reservation.id = item_source.reservation_id
    WHERE item_source.society_id = p_society_id
      AND item_source.id = work.equipment_reservation_id;
    SELECT * INTO booking
    FROM public.amenity_bookings
    WHERE society_id = p_society_id AND id = source_booking_id
    FOR UPDATE;
    SELECT * INTO reservation
    FROM public.amenity_reservations
    WHERE society_id = p_society_id AND id = source_reservation_id
    FOR UPDATE;
    SELECT * INTO item
    FROM public.amenity_equipment_reservations
    WHERE society_id = p_society_id AND id = work.equipment_reservation_id
    FOR UPDATE;
    IF item.version <> work.source_version_at_offer
      OR reservation.version <> work.reservation_version_at_offer
      OR item.equipment_id <> work.original_equipment_id
      OR item.status NOT IN ('reserved', 'issued')
      OR reservation.status NOT IN ('awaiting_deposit', 'confirmed')
      OR NOT private.occupies_unit(reservation.unit_id)
    THEN
      RAISE EXCEPTION 'The original booking changed. Ask for a fresh choice.'
        USING ERRCODE = '40001';
    END IF;
  ELSE
    SELECT * INTO hire
    FROM public.amenity_equipment_hires
    WHERE society_id = p_society_id AND id = work.equipment_hire_id
    FOR UPDATE;
    IF hire.version <> work.source_version_at_offer
      OR hire.equipment_id <> work.original_equipment_id
      OR hire.status NOT IN ('awaiting_deposit', 'confirmed')
      OR NOT private.occupies_unit(hire.unit_id)
    THEN
      RAISE EXCEPTION 'The original hire changed. Ask for a fresh choice.'
        USING ERRCODE = '40001';
    END IF;
  END IF;
  SELECT * INTO work
  FROM public.amenity_equipment_replacement_work
  WHERE society_id = p_society_id AND id = p_work_id
  FOR UPDATE;
  IF work.status <> 'offered'
    OR p_expected_version IS NULL
    OR work.version <> p_expected_version
  THEN
    RAISE EXCEPTION 'The replacement offer changed. Refresh before deciding.'
        USING ERRCODE = '40001';
  END IF;
  IF work.equipment_reservation_id IS NOT NULL THEN
    IF item.version <> work.source_version_at_offer
        OR reservation.version <> work.reservation_version_at_offer
        OR item.equipment_id <> work.original_equipment_id
    THEN
        RAISE EXCEPTION 'The original booking changed. Ask for a fresh choice.'
          USING ERRCODE = '40001';
    END IF;
  ELSIF hire.version <> work.source_version_at_offer
    OR hire.equipment_id <> work.original_equipment_id
  THEN
    RAISE EXCEPTION 'The original hire changed. Ask for a fresh choice.'
        USING ERRCODE = '40001';
  END IF;

  IF p_decision = 'accept' THEN
    SELECT * INTO replacement
    FROM public.amenity_equipment
    WHERE society_id = p_society_id AND id = work.replacement_equipment_id
    FOR UPDATE;
    IF NOT FOUND
      OR replacement.version <> work.replacement_version_at_offer
      OR NOT replacement.active
      OR replacement.quantity < work.quantity
    THEN
      RAISE EXCEPTION 'The replacement changed. Ask for a fresh choice.'
        USING ERRCODE = '40001';
    END IF;
    IF NOT private.amenity_equipment_replacement_stock_available(
      p_society_id,
      replacement.id,
      work.starts_at,
      work.ends_at,
      work.quantity,
      work.equipment_reservation_id,
      work.equipment_hire_id
    ) THEN
      RAISE EXCEPTION 'The replacement is no longer available. The original booking was kept.'
        USING ERRCODE = '23P01';
    END IF;
    IF work.equipment_reservation_id IS NOT NULL THEN
      UPDATE public.amenity_equipment_reservations
      SET
        equipment_id = replacement.id,
        version = version + 1,
        updated_by = auth.uid()
      WHERE society_id = p_society_id AND id = work.equipment_reservation_id;
      INSERT INTO public.amenity_equipment_events (
        society_id, equipment_reservation_id, action, quantity,
        note, changed_by, request_id
      ) VALUES (
        p_society_id, work.equipment_reservation_id, 'replaced',
        work.quantity,
        'Household accepted the offered equivalent at the original price.',
        auth.uid(), p_request_id
      );
    ELSE
      UPDATE public.amenity_equipment_hires
      SET
        equipment_id = replacement.id,
        version = version + 1,
        updated_by = auth.uid()
      WHERE society_id = p_society_id AND id = work.equipment_hire_id;
    END IF;
  ELSIF p_decision = 'cancel' THEN
    IF work.equipment_reservation_id IS NOT NULL THEN
      PERFORM public.amenity_cancel(
        p_society_id, reservation.booking_id, NULL, p_request_id
      );
    ELSE
      IF hire.starts_at <= clock_timestamp() THEN
        RAISE EXCEPTION 'This equipment interval has already begun.'
          USING ERRCODE = '23514';
      END IF;
      IF hire.deposit_held_paise <> 0 THEN
        RAISE EXCEPTION 'Refund the held deposit before cancelling the hire.'
          USING ERRCODE = '23514';
      END IF;
      IF hire.fee_total_paise > 0 AND hire.charge_ledger_id IS NOT NULL THEN
        INSERT INTO public.billing_ledger_entries (
          society_id, unit_id, kind, direction, amount_paise, reason, created_by
        ) VALUES (
          p_society_id, hire.unit_id, 'adjustment', 'credit',
          hire.fee_total_paise,
          'Amenity equipment cancellation ' || hire.id::text, auth.uid()
        ) RETURNING id INTO credit_id;
      END IF;
      UPDATE public.amenity_equipment_hires
      SET
        status = 'cancelled',
        credit_ledger_id = credit_id,
        version = version + 1,
        updated_by = auth.uid()
      WHERE society_id = p_society_id AND id = hire.id;
    END IF;
  END IF;

  UPDATE public.amenity_equipment_replacement_work
  SET
    status = CASE
      WHEN p_decision = 'accept' THEN 'accepted'
      WHEN p_decision = 'replan' THEN 'replan_requested'
      ELSE 'cancelled'
    END,
    decision = p_decision,
    decision_expected_version = p_expected_version,
    decision_client_request_id = p_client_request_id,
    decided_by = auth.uid(),
    decided_at = clock_timestamp(),
    version = version + 1,
    updated_at = clock_timestamp()
  WHERE society_id = p_society_id AND id = work.id
  RETURNING * INTO work;

  INSERT INTO public.audit_logs (
    society_id, actor_id, actor_role, action, entity_type, entity_id,
    "after", request_id
  ) VALUES (
    p_society_id, auth.uid(), 'resident',
    'amenity.replacement_decision', 'amenity_equipment_replacement_work',
    work.id::text,
    jsonb_build_object(
      'decision', p_decision,
      'original_equipment_id', work.original_equipment_id,
      'replacement_equipment_id', work.replacement_equipment_id,
      'fee_paise', work.original_fee_paise,
      'deposit_paise', work.original_deposit_paise
    ),
    p_request_id
  );
  RETURN jsonb_build_object(
    'id', work.id,
    'decision', work.decision,
    'status', work.status,
    'version', work.version
  );
END;
$$;

CREATE FUNCTION private.amenity_equipment_reservations_cancel()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  item public.amenity_equipment_reservations%ROWTYPE;
  credit_id bigint;
BEGIN
  FOR item IN
    SELECT *
    FROM public.amenity_equipment_reservations
    WHERE society_id = NEW.society_id
      AND reservation_id = NEW.id
      AND status IN ('reserved', 'issued', 'missing', 'damaged')
    ORDER BY id
    FOR UPDATE
  LOOP
    credit_id := item.credit_ledger_id;
    IF item.fee_total_paise > 0
      AND item.charge_ledger_id IS NOT NULL
      AND item.credit_ledger_id IS NULL
    THEN
      INSERT INTO public.billing_ledger_entries (
        society_id, unit_id, kind, direction, amount_paise, reason, created_by
      ) VALUES (
        NEW.society_id, NEW.unit_id, 'adjustment', 'credit',
        item.fee_total_paise,
        'Amenity equipment cancellation ' || item.id::text, auth.uid()
      ) RETURNING id INTO credit_id;
    END IF;
    UPDATE public.amenity_equipment_reservations
    SET
      status = 'cancelled',
      credit_ledger_id = credit_id,
      version = version + 1,
      updated_by = auth.uid()
    WHERE society_id = NEW.society_id AND id = item.id;
    UPDATE public.amenity_equipment_replacement_work
    SET
      status = 'source_closed',
      version = version + 1,
      updated_at = clock_timestamp()
    WHERE society_id = NEW.society_id
      AND equipment_reservation_id = item.id
      AND status IN ('open', 'offered');
  END LOOP;
  RETURN NEW;
END;
$$;

CREATE TRIGGER amenity_equipment_reservations_cancel
  AFTER UPDATE OF status ON public.amenity_reservations
  FOR EACH ROW
  WHEN (OLD.status IS DISTINCT FROM NEW.status AND NEW.status = 'cancelled')
  EXECUTE FUNCTION private.amenity_equipment_reservations_cancel();

CREATE FUNCTION private.amenity_equipment_hire_replacement_close()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  credit_id bigint;
BEGIN
  IF NEW.fee_total_paise > 0
    AND NEW.charge_ledger_id IS NOT NULL
    AND NEW.credit_ledger_id IS NULL
  THEN
    INSERT INTO public.billing_ledger_entries (
      society_id, unit_id, kind, direction, amount_paise, reason, created_by
    ) VALUES (
      NEW.society_id, NEW.unit_id, 'adjustment', 'credit',
      NEW.fee_total_paise,
      'Amenity equipment cancellation ' || NEW.id::text, auth.uid()
    ) RETURNING id INTO credit_id;
    UPDATE public.amenity_equipment_hires
    SET
      credit_ledger_id = credit_id,
      updated_by = auth.uid()
    WHERE society_id = NEW.society_id AND id = NEW.id;
  END IF;
  UPDATE public.amenity_equipment_replacement_work
  SET
    status = 'source_closed',
    version = version + 1,
    updated_at = clock_timestamp()
  WHERE society_id = NEW.society_id
    AND equipment_hire_id = NEW.id
    AND status IN ('open', 'offered');
  RETURN NEW;
END;
$$;

CREATE TRIGGER amenity_equipment_hire_replacement_close
  AFTER UPDATE OF status ON public.amenity_equipment_hires
  FOR EACH ROW
  WHEN (OLD.status IS DISTINCT FROM NEW.status AND NEW.status = 'cancelled')
  EXECUTE FUNCTION private.amenity_equipment_hire_replacement_close();

REVOKE ALL ON FUNCTION private.amenity_equipment_replacement_stock_available(
  uuid, uuid, timestamptz, timestamptz, integer, uuid, uuid
) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.amenity_equipment_replacement_work_create()
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.amenity_equipment_reservation_unit()
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.amenity_equipment_reservations_cancel()
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.amenity_equipment_hire_replacement_close()
  FROM PUBLIC, anon, authenticated, service_role;

REVOKE ALL ON FUNCTION public.amenity_equipment_replacements_get(uuid)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.amenity_equipment_replacements_get(uuid)
  TO authenticated;
REVOKE ALL ON FUNCTION public.amenity_equipment_replacement_offer(
  uuid, uuid, uuid, integer, uuid, text
) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.amenity_equipment_replacement_offer(
  uuid, uuid, uuid, integer, uuid, text
) TO authenticated;
REVOKE ALL ON FUNCTION public.amenity_equipment_replacement_decide(
  uuid, uuid, text, integer, uuid, text
) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.amenity_equipment_replacement_decide(
  uuid, uuid, text, integer, uuid, text
) TO authenticated;
