-- Add P82 damage review, household response and guarded deposit/fine settlement.

CREATE TABLE public.amenity_damage_cases (
  id uuid PRIMARY KEY DEFAULT extensions.gen_random_uuid(),
  society_id uuid NOT NULL,
  reservation_id uuid NOT NULL,
  booking_id uuid NOT NULL,
  amount_paise bigint NOT NULL
    CHECK (amount_paise BETWEEN 1 AND 9007199254740991),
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
  status text NOT NULL
    CHECK (
      status IN (
        'awaiting_response',
        'agreed',
        'disputed',
        'settled',
        'manual_required',
        'cancelled'
      )
    ) DEFAULT 'awaiting_response',
  response_deadline timestamptz NOT NULL,
  household_response text
    CHECK (
      household_response IS NULL
      OR household_response IN ('agree', 'dispute')
    ),
  household_note text
    CHECK (
      household_note IS NULL
      OR (
        household_note = btrim(household_note)
        AND char_length(household_note) BETWEEN 1 AND 1000
      )
    ),
  responded_at timestamptz,
  responded_by uuid REFERENCES public.profiles (id) ON DELETE RESTRICT,
  deduction_paise bigint
    CHECK (deduction_paise IS NULL OR deduction_paise BETWEEN 0 AND 9007199254740991),
  fine_paise bigint
    CHECK (fine_paise IS NULL OR fine_paise BETWEEN 0 AND 9007199254740991),
  refund_paise bigint
    CHECK (refund_paise IS NULL OR refund_paise BETWEEN 0 AND 9007199254740991),
  settlement_mode text
    CHECK (
      settlement_mode IS NULL
      OR settlement_mode IN ('deposit_first', 'full_fine')
    ),
  deposit_event_id uuid,
  fine_bill_id uuid,
  settled_at timestamptz,
  settled_by uuid REFERENCES public.profiles (id) ON DELETE RESTRICT,
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  client_request_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  created_by uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_by uuid REFERENCES public.profiles (id) ON DELETE RESTRICT,
  CONSTRAINT amenity_damage_reservation_fkey
    FOREIGN KEY (society_id, reservation_id)
    REFERENCES public.amenity_reservations (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT amenity_damage_booking_fkey
    FOREIGN KEY (society_id, booking_id)
    REFERENCES public.amenity_bookings (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT amenity_damage_deposit_event_fkey
    FOREIGN KEY (society_id, deposit_event_id)
    REFERENCES public.amenity_booking_deposit_events (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT amenity_damage_fine_bill_fkey
    FOREIGN KEY (society_id, fine_bill_id)
    REFERENCES public.billing_bills (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT amenity_damage_response_check
    CHECK (
      (household_response IS NULL AND responded_at IS NULL AND responded_by IS NULL)
      OR (
        household_response IS NOT NULL
        AND responded_at IS NOT NULL
        AND responded_by IS NOT NULL
      )
    ),
  CONSTRAINT amenity_damage_settlement_check
    CHECK (
      (
        status IN ('settled', 'manual_required')
        AND settlement_mode IS NOT NULL
        AND deduction_paise IS NOT NULL
        AND fine_paise IS NOT NULL
        AND refund_paise IS NOT NULL
        AND settled_at IS NOT NULL
        AND settled_by IS NOT NULL
      )
      OR (
        status NOT IN ('settled', 'manual_required')
        AND settlement_mode IS NULL
        AND deduction_paise IS NULL
        AND fine_paise IS NULL
        AND refund_paise IS NULL
        AND settled_at IS NULL
        AND settled_by IS NULL
      )
    ),
  UNIQUE (society_id, id),
  UNIQUE (society_id, created_by, client_request_id)
);

CREATE INDEX amenity_damage_cases_open_idx
  ON public.amenity_damage_cases (
    society_id,
    status,
    response_deadline
  );

CREATE TABLE public.amenity_damage_events (
  id uuid PRIMARY KEY DEFAULT extensions.gen_random_uuid(),
  society_id uuid NOT NULL,
  case_id uuid NOT NULL,
  action text NOT NULL
    CHECK (
      action IN ('opened', 'responded', 'settled', 'held', 'cancelled')
    ),
  before jsonb,
  after jsonb NOT NULL,
  changed_by uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  changed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  request_id text NOT NULL
    CHECK (request_id = btrim(request_id) AND char_length(request_id) BETWEEN 1 AND 100),
  CONSTRAINT amenity_damage_events_case_fkey
    FOREIGN KEY (society_id, case_id)
    REFERENCES public.amenity_damage_cases (society_id, id) ON DELETE RESTRICT,
  UNIQUE (society_id, id)
);

ALTER TABLE public.amenity_damage_cases ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.amenity_damage_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.amenity_damage_cases, public.amenity_damage_events
  FROM PUBLIC, anon, authenticated, service_role;
CREATE POLICY amenity_damage_cases_no_direct_access
  ON public.amenity_damage_cases FOR ALL TO authenticated
  USING (false) WITH CHECK (false);
CREATE POLICY amenity_damage_events_no_direct_access
  ON public.amenity_damage_events FOR ALL TO authenticated
  USING (false) WITH CHECK (false);

CREATE TRIGGER amenity_damage_cases_set_updated_at
  BEFORE UPDATE ON public.amenity_damage_cases
  FOR EACH ROW EXECUTE FUNCTION private.set_updated_at_and_actor();
CREATE TRIGGER amenity_damage_events_append_only
  BEFORE UPDATE OR DELETE ON public.amenity_damage_events
  FOR EACH ROW EXECUTE FUNCTION private.reject_append_only_mutation();

CREATE FUNCTION public.amenity_damage_open(
  p_society_id uuid,
  p_reservation_id uuid,
  p_amount_paise bigint,
  p_evidence_path text,
  p_reason text,
  p_client_request_id uuid,
  p_request_id text
) RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  reservation public.amenity_reservations%ROWTYPE;
  booking public.amenity_bookings%ROWTYPE;
  damage public.amenity_damage_cases%ROWTYPE;
  clean_reason text;
BEGIN
  IF NOT private.amenity_can_inspect(p_society_id) THEN
    RAISE EXCEPTION 'Only an administrator or housekeeping supervisor may report damage.'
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
  IF FOUND THEN
    RETURN damage.id;
  END IF;
  INSERT INTO public.amenity_damage_cases (
    society_id, reservation_id, booking_id, amount_paise,
    evidence_path, reason, response_deadline,
    client_request_id, created_by, updated_by
  ) VALUES (
    p_society_id, reservation.id, booking.id, p_amount_paise,
    p_evidence_path, clean_reason,
    clock_timestamp() + interval '7 days',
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

CREATE FUNCTION public.amenity_damage_respond(
  p_society_id uuid,
  p_case_id uuid,
  p_response text,
  p_note text,
  p_expected_version integer,
  p_request_id text
) RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  damage public.amenity_damage_cases%ROWTYPE;
  booking public.amenity_bookings%ROWTYPE;
BEGIN
  PERFORM private.amenity_authorize(p_society_id, false, true);
  SELECT * INTO damage
  FROM public.amenity_damage_cases
  WHERE society_id = p_society_id AND id = p_case_id
  FOR UPDATE;
  SELECT * INTO booking
  FROM public.amenity_bookings
  WHERE society_id = p_society_id AND id = damage.booking_id;
  IF NOT FOUND OR p_response NOT IN ('agree', 'dispute')
    OR p_expected_version IS NULL OR damage.version <> p_expected_version
    OR damage.status <> 'awaiting_response'
    OR NOT private.occupies_unit(booking.unit_id)
  THEN
    RAISE EXCEPTION 'The damage report is no longer available for your household reply.'
      USING ERRCODE = '40001';
  END IF;
  UPDATE public.amenity_damage_cases
  SET
    household_response = p_response,
    household_note = nullif(btrim(p_note), ''),
    responded_at = clock_timestamp(),
    responded_by = auth.uid(),
    status = CASE WHEN p_response = 'agree' THEN 'agreed' ELSE 'disputed' END,
    version = version + 1,
    updated_by = auth.uid()
  WHERE society_id = p_society_id AND id = damage.id
  RETURNING * INTO damage;
  INSERT INTO public.amenity_damage_events (
    society_id, case_id, action, before, after, changed_by, request_id
  ) VALUES (
    p_society_id, damage.id, 'responded',
    jsonb_build_object('status', 'awaiting_response'),
    to_jsonb(damage), auth.uid(), p_request_id
  );
  RETURN damage.id;
END;
$$;

CREATE FUNCTION public.amenity_damage_settle(
  p_society_id uuid,
  p_case_id uuid,
  p_expected_version integer,
  p_client_request_id uuid,
  p_request_id text
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  damage public.amenity_damage_cases%ROWTYPE;
  booking public.amenity_bookings%ROWTYPE;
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
  SELECT coalesce(settings ->> 'damage_mode', 'deposit_first') INTO mode
  FROM public.module_configs
  WHERE society_id = p_society_id AND module_key = 'amenity';
  mode := coalesce(mode, 'deposit_first');
  SELECT * INTO totals
  FROM private.amenity_deposit_totals(p_society_id, booking.id);
  deduction := CASE
    WHEN mode = 'deposit_first' THEN least(damage.amount_paise, coalesce(totals.held_paise, 0))
    ELSE 0
  END;
  fine_amount := damage.amount_paise - deduction;
  refund := CASE
    WHEN mode = 'full_fine' THEN coalesce(totals.held_paise, 0)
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

CREATE FUNCTION public.amenity_damage_cases_get(p_society_id uuid)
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
        private.has_role(p_society_id, ARRAY['admin', 'hk_supervisor']::text[])
        OR private.occupies_unit(booking.unit_id)
      )
  ), '[]'::jsonb);
END;
$$;

REVOKE ALL ON FUNCTION public.amenity_damage_open(
  uuid, uuid, bigint, text, text, uuid, text
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.amenity_damage_open(
  uuid, uuid, bigint, text, text, uuid, text
) TO authenticated;
REVOKE ALL ON FUNCTION public.amenity_damage_respond(
  uuid, uuid, text, text, integer, text
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.amenity_damage_respond(
  uuid, uuid, text, text, integer, text
) TO authenticated;
REVOKE ALL ON FUNCTION public.amenity_damage_settle(
  uuid, uuid, integer, uuid, text
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.amenity_damage_settle(
  uuid, uuid, integer, uuid, text
) TO authenticated;
REVOKE ALL ON FUNCTION public.amenity_damage_cases_get(uuid)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.amenity_damage_cases_get(uuid)
  TO authenticated;
