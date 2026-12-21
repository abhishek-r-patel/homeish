-- Add P82 standalone equipment hire without requiring a room reservation.

CREATE TABLE public.amenity_equipment_hires (
  id uuid PRIMARY KEY DEFAULT extensions.gen_random_uuid(),
  society_id uuid NOT NULL,
  equipment_id uuid NOT NULL,
  unit_id uuid NOT NULL,
  booked_by uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL CHECK (ends_at > starts_at),
  quantity integer NOT NULL CHECK (quantity BETWEEN 1 AND 10000),
  fee_total_paise bigint NOT NULL DEFAULT 0
    CHECK (fee_total_paise BETWEEN 0 AND 9007199254740991),
  deposit_total_paise bigint NOT NULL DEFAULT 0
    CHECK (deposit_total_paise BETWEEN 0 AND 9007199254740991),
  deposit_held_paise bigint NOT NULL DEFAULT 0
    CHECK (deposit_held_paise BETWEEN 0 AND deposit_total_paise),
  charge_ledger_id bigint UNIQUE,
  assigned_supervisor_membership_id uuid,
  status text NOT NULL
    CHECK (
      status IN (
        'awaiting_deposit',
        'confirmed',
        'issued',
        'returned',
        'missing',
        'damaged',
        'cancelled'
      )
    ) DEFAULT 'confirmed',
  client_request_id uuid NOT NULL,
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  created_by uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_by uuid REFERENCES public.profiles (id) ON DELETE RESTRICT,
  CONSTRAINT amenity_equipment_hires_equipment_fkey
    FOREIGN KEY (society_id, equipment_id)
    REFERENCES public.amenity_equipment (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT amenity_equipment_hires_unit_fkey
    FOREIGN KEY (society_id, unit_id)
    REFERENCES public.units (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT amenity_equipment_hires_supervisor_fkey
    FOREIGN KEY (society_id, assigned_supervisor_membership_id)
    REFERENCES public.memberships (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT amenity_equipment_hires_ledger_fkey
    FOREIGN KEY (society_id, unit_id, charge_ledger_id)
    REFERENCES public.billing_ledger_entries (society_id, unit_id, id)
    ON DELETE RESTRICT,
  UNIQUE (society_id, booked_by, client_request_id),
  UNIQUE (society_id, id)
);

CREATE INDEX amenity_equipment_hires_time_idx
  ON public.amenity_equipment_hires (
    society_id, equipment_id, starts_at, ends_at, status
  );

CREATE TABLE public.amenity_equipment_hire_deposit_events (
  id uuid PRIMARY KEY DEFAULT extensions.gen_random_uuid(),
  society_id uuid NOT NULL,
  hire_id uuid NOT NULL,
  kind text NOT NULL CHECK (kind IN ('receipt', 'refund', 'deduction')),
  amount_paise bigint NOT NULL
    CHECK (amount_paise BETWEEN 1 AND 9007199254740991),
  event_date date NOT NULL,
  evidence_path text NOT NULL
    CHECK (
      evidence_path = btrim(evidence_path)
      AND char_length(evidence_path) BETWEEN 1 AND 500
    ),
  reason text NOT NULL
    CHECK (
      reason = btrim(reason)
      AND char_length(reason) BETWEEN 5 AND 1000
    ),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  created_by uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  request_id text NOT NULL
    CHECK (request_id = btrim(request_id) AND char_length(request_id) BETWEEN 1 AND 128),
  CONSTRAINT amenity_equipment_hire_deposit_events_hire_fkey
    FOREIGN KEY (society_id, hire_id)
    REFERENCES public.amenity_equipment_hires (society_id, id) ON DELETE RESTRICT,
  UNIQUE (society_id, id)
);

ALTER TABLE public.amenity_equipment_hires ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.amenity_equipment_hire_deposit_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE
  public.amenity_equipment_hires,
  public.amenity_equipment_hire_deposit_events
FROM PUBLIC, anon, authenticated, service_role;
CREATE POLICY amenity_equipment_hires_no_direct_access
  ON public.amenity_equipment_hires FOR ALL TO authenticated
  USING (false) WITH CHECK (false);
CREATE POLICY amenity_equipment_hire_deposits_no_direct_access
  ON public.amenity_equipment_hire_deposit_events FOR ALL TO authenticated
  USING (false) WITH CHECK (false);
CREATE TRIGGER amenity_equipment_hires_set_updated_at
  BEFORE UPDATE ON public.amenity_equipment_hires
  FOR EACH ROW EXECUTE FUNCTION private.set_updated_at_and_actor();
CREATE TRIGGER amenity_equipment_hire_deposits_append_only
  BEFORE UPDATE OR DELETE ON public.amenity_equipment_hire_deposit_events
  FOR EACH ROW EXECUTE FUNCTION private.reject_append_only_mutation();

CREATE FUNCTION private.amenity_equipment_standalone_stock_guard()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  equipment public.amenity_equipment%ROWTYPE;
  linked_occupied integer;
  standalone_occupied integer;
BEGIN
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

CREATE TRIGGER amenity_equipment_standalone_stock_guard
  BEFORE INSERT OR UPDATE OF starts_at, ends_at, quantity, status
  ON public.amenity_equipment_hires
  FOR EACH ROW EXECUTE FUNCTION private.amenity_equipment_standalone_stock_guard();

CREATE FUNCTION private.amenity_equipment_linked_stock_guard()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  equipment public.amenity_equipment%ROWTYPE;
  reservation public.amenity_reservations%ROWTYPE;
  standalone_occupied integer;
BEGIN
  SELECT * INTO reservation
  FROM public.amenity_reservations
  WHERE society_id = NEW.society_id AND id = NEW.reservation_id;
  SELECT * INTO equipment
  FROM public.amenity_equipment
  WHERE society_id = NEW.society_id AND id = NEW.equipment_id;
  SELECT COALESCE(sum(hire.quantity), 0)::integer INTO standalone_occupied
  FROM public.amenity_equipment_hires AS hire
  WHERE hire.society_id = NEW.society_id
    AND hire.equipment_id = NEW.equipment_id
    AND hire.status IN ('awaiting_deposit', 'confirmed', 'issued')
    AND hire.starts_at < reservation.reserved_ends_at
    AND hire.ends_at > reservation.reserved_starts_at;
  IF standalone_occupied > 0
    AND (
      SELECT COALESCE(sum(item.quantity), 0)::integer
      FROM public.amenity_equipment_reservations AS item
      JOIN public.amenity_reservations AS linked
        ON linked.society_id = item.society_id
        AND linked.id = item.reservation_id
      WHERE item.society_id = NEW.society_id
        AND item.equipment_id = NEW.equipment_id
        AND item.status IN ('reserved', 'issued')
        AND item.id IS DISTINCT FROM NEW.id
        AND linked.reserved_starts_at < reservation.reserved_ends_at
        AND linked.reserved_ends_at > reservation.reserved_starts_at
    ) + standalone_occupied + NEW.quantity + equipment.unavailable_quantity
      > equipment.quantity
  THEN
    RAISE EXCEPTION 'Equipment stock is unavailable for this interval.'
      USING ERRCODE = '23P01';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER amenity_equipment_linked_stock_guard
  BEFORE INSERT ON public.amenity_equipment_reservations
  FOR EACH ROW EXECUTE FUNCTION private.amenity_equipment_linked_stock_guard();

CREATE FUNCTION public.amenity_equipment_standalone_reserve(
  p_society_id uuid,
  p_equipment_id uuid,
  p_unit_id uuid,
  p_starts_local text,
  p_ends_local text,
  p_quantity integer,
  p_client_request_id uuid,
  p_request_id text
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  equipment public.amenity_equipment%ROWTYPE;
  existing public.amenity_equipment_hires%ROWTYPE;
  zone text;
  starts_at timestamptz;
  ends_at timestamptz;
  total_fee bigint;
  total_deposit bigint;
  charge_id bigint;
  hire_id uuid;
  hire_enabled boolean;
BEGIN
  PERFORM private.amenity_authorize(p_society_id, false, true);
  IF NOT private.has_role(p_society_id, ARRAY['admin', 'resident']::text[])
    OR NOT private.occupies_unit(p_unit_id)
  THEN
    RAISE EXCEPTION 'Active unit occupancy is required.' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO existing
  FROM public.amenity_equipment_hires
  WHERE society_id = p_society_id
    AND booked_by = auth.uid()
    AND client_request_id = p_client_request_id;
  IF FOUND THEN RETURN existing.id; END IF;
  SELECT * INTO equipment
  FROM public.amenity_equipment
  WHERE society_id = p_society_id
    AND id = p_equipment_id
    AND active
    AND amenity_id IS NULL
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Choose active standalone equipment.' USING ERRCODE = 'P0002';
  END IF;
  SELECT COALESCE((settings ->> 'equipment_hire_enabled')::boolean, false)
  INTO hire_enabled
  FROM public.module_configs
  WHERE society_id = p_society_id AND module_key = 'amenity';
  IF NOT hire_enabled AND (
    equipment.fee_paise > 0 OR equipment.deposit_paise > 0
  ) THEN
    RAISE EXCEPTION 'Paid equipment hire is off.' USING ERRCODE = '23514';
  END IF;
  SELECT timezone INTO zone FROM public.societies WHERE id = p_society_id;
  BEGIN
    starts_at := p_starts_local::timestamp AT TIME ZONE zone;
    ends_at := p_ends_local::timestamp AT TIME ZONE zone;
  EXCEPTION WHEN others THEN
    RAISE EXCEPTION 'Enter valid society-local equipment times.'
      USING ERRCODE = '22023';
  END;
  IF ends_at <= starts_at OR starts_at <= clock_timestamp()
    OR p_quantity NOT BETWEEN 1 AND equipment.quantity
  THEN
    RAISE EXCEPTION 'Enter a future interval and valid quantity.'
      USING ERRCODE = '22023';
  END IF;
  total_fee := equipment.fee_paise * p_quantity;
  total_deposit := equipment.deposit_paise * p_quantity;
  IF total_fee > 0 THEN
    IF NOT private.module_enabled(p_society_id, 'billing') THEN
      RAISE EXCEPTION 'Paid equipment requires Billing.' USING ERRCODE = '23514';
    END IF;
    INSERT INTO public.billing_ledger_entries (
      society_id, unit_id, kind, direction, amount_paise, reason, created_by
    ) VALUES (
      p_society_id, p_unit_id, 'adjustment', 'debit', total_fee,
      'Standalone equipment ' || equipment.name || ': ' || p_quantity,
      auth.uid()
    ) RETURNING id INTO charge_id;
  END IF;
  INSERT INTO public.amenity_equipment_hires (
    society_id, equipment_id, unit_id, booked_by, starts_at, ends_at,
    quantity, fee_total_paise, deposit_total_paise, charge_ledger_id,
    status, client_request_id, created_by, updated_by
  ) VALUES (
    p_society_id, equipment.id, p_unit_id, auth.uid(), starts_at, ends_at,
    p_quantity, total_fee, total_deposit, charge_id,
    CASE WHEN total_deposit > 0 THEN 'awaiting_deposit' ELSE 'confirmed' END,
    p_client_request_id, auth.uid(), auth.uid()
  )
  RETURNING id INTO hire_id;
  RETURN hire_id;
END;
$$;

CREATE FUNCTION public.amenity_equipment_hire_deposit_event_record(
  p_society_id uuid,
  p_hire_id uuid,
  p_kind text,
  p_amount_paise bigint,
  p_event_date date,
  p_evidence_path text,
  p_reason text,
  p_request_id text
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  hire public.amenity_equipment_hires%ROWTYPE;
  next_held bigint;
  event_id uuid;
BEGIN
  PERFORM private.amenity_authorize(p_society_id, true, true);
  SELECT * INTO hire
  FROM public.amenity_equipment_hires
  WHERE society_id = p_society_id AND id = p_hire_id
  FOR UPDATE;
  IF NOT FOUND OR p_kind NOT IN ('receipt', 'refund', 'deduction')
    OR p_amount_paise NOT BETWEEN 1 AND 9007199254740991
  THEN
    RAISE EXCEPTION 'Choose a valid standalone equipment deposit event.'
      USING ERRCODE = '22023';
  END IF;
  next_held := hire.deposit_held_paise
    + CASE WHEN p_kind = 'receipt' THEN p_amount_paise ELSE -p_amount_paise END;
  IF next_held < 0 OR next_held > hire.deposit_total_paise THEN
    RAISE EXCEPTION 'The event exceeds the held standalone deposit.'
      USING ERRCODE = '23514';
  END IF;
  INSERT INTO public.amenity_equipment_hire_deposit_events (
    society_id, hire_id, kind, amount_paise, event_date,
    evidence_path, reason, created_by, request_id
  ) VALUES (
    p_society_id, hire.id, p_kind, p_amount_paise, p_event_date,
    p_evidence_path, p_reason, auth.uid(), p_request_id
  ) RETURNING id INTO event_id;
  UPDATE public.amenity_equipment_hires
  SET
    deposit_held_paise = next_held,
    status = CASE
      WHEN status = 'awaiting_deposit' AND next_held = deposit_total_paise
        THEN 'confirmed'
      ELSE status
    END,
    updated_by = auth.uid()
  WHERE society_id = p_society_id AND id = hire.id;
  RETURN event_id;
END;
$$;

CREATE FUNCTION public.amenity_equipment_hires_get(p_society_id uuid)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM private.amenity_authorize(p_society_id, false, false);
  RETURN COALESCE((
    SELECT jsonb_agg(
      jsonb_build_object(
        'id', hire.id,
        'equipment_id', hire.equipment_id,
        'equipment_name', equipment.name,
        'unit_id', hire.unit_id,
        'starts_at', hire.starts_at,
        'ends_at', hire.ends_at,
        'quantity', hire.quantity,
        'fee_total_paise', hire.fee_total_paise,
        'deposit_total_paise', hire.deposit_total_paise,
        'deposit_held_paise', hire.deposit_held_paise,
        'status', hire.status,
        'version', hire.version,
        'assigned_supervisor_membership_id',
          hire.assigned_supervisor_membership_id,
        'created_at', hire.created_at
      ) ORDER BY hire.starts_at, hire.id
    )
    FROM public.amenity_equipment_hires AS hire
    JOIN public.amenity_equipment AS equipment
      ON equipment.society_id = hire.society_id
      AND equipment.id = hire.equipment_id
    WHERE hire.society_id = p_society_id
      AND (
        private.has_role(p_society_id, ARRAY['admin']::text[])
        OR EXISTS (
          SELECT 1
          FROM public.memberships AS supervisor
          WHERE supervisor.society_id = hire.society_id
            AND supervisor.id = hire.assigned_supervisor_membership_id
            AND supervisor.user_id = auth.uid()
            AND supervisor.status = 'active'
            AND supervisor.roles @> ARRAY['hk_supervisor']::text[]
        )
        OR private.occupies_unit(hire.unit_id)
      )
  ), '[]'::jsonb);
END;
$$;

CREATE FUNCTION public.amenity_equipment_hire_assignment_save(
  p_society_id uuid,
  p_hire_id uuid,
  p_membership_id uuid,
  p_request_id text
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM private.amenity_authorize(p_society_id, true, true);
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
  UPDATE public.amenity_equipment_hires
  SET assigned_supervisor_membership_id = p_membership_id,
      version = version + 1,
      updated_by = auth.uid()
  WHERE society_id = p_society_id AND id = p_hire_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Equipment hire not found.' USING ERRCODE = 'P0002';
  END IF;
  RETURN p_hire_id;
END;
$$;

CREATE FUNCTION public.amenity_equipment_hire_transition(
  p_society_id uuid,
  p_hire_id uuid,
  p_action text,
  p_evidence_path text,
  p_expected_version integer,
  p_request_id text
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  hire public.amenity_equipment_hires%ROWTYPE;
  next_status text;
BEGIN
  SELECT * INTO hire
  FROM public.amenity_equipment_hires
  WHERE society_id = p_society_id AND id = p_hire_id
  FOR UPDATE;
  IF NOT FOUND OR hire.version <> p_expected_version THEN
    RAISE EXCEPTION 'Standalone equipment hire changed.' USING ERRCODE = '40001';
  END IF;
  IF NOT private.has_role(p_society_id, ARRAY['admin']::text[])
    AND NOT EXISTS (
      SELECT 1
      FROM public.memberships AS membership
      WHERE membership.society_id = hire.society_id
        AND membership.id = hire.assigned_supervisor_membership_id
        AND membership.user_id = auth.uid()
        AND membership.status = 'active'
        AND membership.roles @> ARRAY['hk_supervisor']::text[]
    )
  THEN
    RAISE EXCEPTION 'Only an administrator or assigned supervisor may move this equipment.'
      USING ERRCODE = '42501';
  END IF;
  IF p_action = 'issued'
    AND hire.status = 'confirmed'
  THEN
    next_status := 'issued';
  ELSIF p_action = 'returned' AND hire.status = 'issued' THEN
    next_status := 'returned';
  ELSIF p_action IN ('missing', 'damaged') AND hire.status IN ('issued', 'confirmed') THEN
    IF p_evidence_path IS NULL OR length(btrim(p_evidence_path)) NOT BETWEEN 1 AND 500 THEN
      RAISE EXCEPTION 'Add evidence for missing or damaged equipment.'
        USING ERRCODE = '22023';
    END IF;
    next_status := p_action;
  ELSIF p_action = 'cancelled'
    AND hire.status IN ('awaiting_deposit', 'confirmed')
    AND hire.deposit_held_paise = 0
  THEN
    next_status := 'cancelled';
  ELSE
    RAISE EXCEPTION 'This standalone equipment action is unavailable.'
      USING ERRCODE = '22023';
  END IF;
  UPDATE public.amenity_equipment_hires
  SET status = next_status, version = version + 1, updated_by = auth.uid()
  WHERE society_id = p_society_id AND id = hire.id;
  IF next_status IN ('missing', 'damaged') THEN
    UPDATE public.amenity_equipment
    SET unavailable_quantity = unavailable_quantity + hire.quantity
    WHERE society_id = p_society_id AND id = hire.equipment_id;
  END IF;
  RETURN hire.id;
END;
$$;

REVOKE ALL ON FUNCTION public.amenity_equipment_standalone_reserve(
  uuid, uuid, uuid, text, text, integer, uuid, text
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.amenity_equipment_standalone_reserve(
  uuid, uuid, uuid, text, text, integer, uuid, text
) TO authenticated;
REVOKE ALL ON FUNCTION public.amenity_equipment_hire_deposit_event_record(
  uuid, uuid, text, bigint, date, text, text, text
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.amenity_equipment_hire_deposit_event_record(
  uuid, uuid, text, bigint, date, text, text, text
) TO authenticated;
REVOKE ALL ON FUNCTION public.amenity_equipment_hires_get(uuid)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.amenity_equipment_hires_get(uuid)
  TO authenticated;
REVOKE ALL ON FUNCTION public.amenity_equipment_hire_assignment_save(
  uuid, uuid, uuid, text
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.amenity_equipment_hire_assignment_save(
  uuid, uuid, uuid, text
) TO authenticated;
REVOKE ALL ON FUNCTION public.amenity_equipment_hire_transition(
  uuid, uuid, text, text, integer, text
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.amenity_equipment_hire_transition(
  uuid, uuid, text, text, integer, text
) TO authenticated;
