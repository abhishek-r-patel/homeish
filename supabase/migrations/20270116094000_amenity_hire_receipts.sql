-- Add separate organiser deposits, verified Accounts shares, disputes and suspension controls.

CREATE TABLE public.amenity_hire_deposit_events (
  id uuid PRIMARY KEY DEFAULT extensions.gen_random_uuid(),
  society_id uuid NOT NULL,
  agreement_id uuid NOT NULL,
  event_kind text NOT NULL
    CHECK (event_kind IN ('receipt', 'refund', 'retained')),
  amount_paise bigint NOT NULL
    CHECK (amount_paise BETWEEN 1 AND 9007199254740991),
  external_reference text NOT NULL
    CHECK (
      external_reference = btrim(external_reference)
      AND char_length(external_reference) BETWEEN 1 AND 200
    ),
  evidence_reference text NOT NULL
    CHECK (
      evidence_reference = btrim(evidence_reference)
      AND char_length(evidence_reference) BETWEEN 1 AND 500
    ),
  occurred_on date NOT NULL,
  reason text NOT NULL
    CHECK (reason = btrim(reason) AND char_length(reason) BETWEEN 3 AND 1000),
  client_request_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  created_by uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  CONSTRAINT amenity_hire_deposit_events_agreement_fkey
    FOREIGN KEY (society_id, agreement_id)
    REFERENCES public.amenity_hire_agreements (society_id, id) ON DELETE RESTRICT,
  UNIQUE (society_id, id),
  UNIQUE (society_id, created_by, client_request_id)
);
CREATE INDEX amenity_hire_deposit_events_agreement_idx
  ON public.amenity_hire_deposit_events (society_id, agreement_id, occurred_on);
CREATE INDEX amenity_hire_deposit_events_created_by_idx
  ON public.amenity_hire_deposit_events (created_by);

CREATE TABLE public.amenity_hire_receipts (
  id uuid PRIMARY KEY DEFAULT extensions.gen_random_uuid(),
  society_id uuid NOT NULL,
  statement_id uuid NOT NULL,
  expense_entry_id uuid NOT NULL,
  amount_paise bigint NOT NULL
    CHECK (amount_paise BETWEEN 1 AND 9007199254740991),
  client_request_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  created_by uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  CONSTRAINT amenity_hire_receipts_statement_fkey
    FOREIGN KEY (society_id, statement_id)
    REFERENCES public.amenity_venue_statements (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT amenity_hire_receipts_entry_fkey
    FOREIGN KEY (society_id, expense_entry_id)
    REFERENCES public.expense_book_entries (society_id, id) ON DELETE RESTRICT,
  UNIQUE (society_id, id),
  UNIQUE (society_id, created_by, client_request_id)
);
CREATE INDEX amenity_hire_receipts_statement_idx
  ON public.amenity_hire_receipts (society_id, statement_id, created_at);
CREATE INDEX amenity_hire_receipts_entry_idx
  ON public.amenity_hire_receipts (society_id, expense_entry_id);
CREATE INDEX amenity_hire_receipts_created_by_idx
  ON public.amenity_hire_receipts (created_by);

ALTER TABLE public.amenity_hire_deposit_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.amenity_hire_receipts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE
  public.amenity_hire_deposit_events,
  public.amenity_hire_receipts
FROM PUBLIC, anon, authenticated, service_role;
CREATE POLICY amenity_hire_deposit_events_no_direct_access
  ON public.amenity_hire_deposit_events FOR ALL TO authenticated USING (false) WITH CHECK (false);
CREATE POLICY amenity_hire_receipts_no_direct_access
  ON public.amenity_hire_receipts FOR ALL TO authenticated USING (false) WITH CHECK (false);
CREATE TRIGGER amenity_hire_deposit_events_no_change
  BEFORE UPDATE OR DELETE ON public.amenity_hire_deposit_events
  FOR EACH ROW EXECUTE FUNCTION private.reject_append_only_mutation();
CREATE TRIGGER amenity_hire_receipts_no_change
  BEFORE UPDATE OR DELETE ON public.amenity_hire_receipts
  FOR EACH ROW EXECUTE FUNCTION private.reject_append_only_mutation();

CREATE FUNCTION public.amenity_session_transition(
  p_society_id uuid,
  p_session_id uuid,
  p_action text,
  p_new_starts_at timestamptz,
  p_new_ends_at timestamptz,
  p_delivered_minutes integer,
  p_cancelled_fee_paise bigint,
  p_expected_version integer,
  p_request_id text
) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  session public.amenity_sessions;
  link record;
  reservation public.amenity_reservations;
  amenity public.amenities;
  conflict jsonb;
  delta interval;
  alert_row record;
BEGIN
  PERFORM private.amenity_authorize(p_society_id, true, true);
  SELECT * INTO session
  FROM public.amenity_sessions
  WHERE society_id = p_society_id AND id = p_session_id
  FOR UPDATE;
  IF NOT FOUND OR session.version IS DISTINCT FROM p_expected_version
    OR session.status <> 'scheduled'
  THEN
    RAISE EXCEPTION 'Session changed. Refresh and retry.' USING ERRCODE = '40001';
  END IF;
  IF p_action = 'delivered' THEN
    UPDATE public.amenity_sessions
    SET
      status = 'delivered',
      delivered_minutes = p_delivered_minutes,
      delivered_at = clock_timestamp(),
      version = version + 1,
      updated_at = clock_timestamp(),
      updated_by = auth.uid()
    WHERE society_id = p_society_id AND id = p_session_id;
  ELSIF p_action = 'cancel' THEN
    UPDATE public.amenity_reservations
    SET status = 'cancelled', version = version + 1
    WHERE society_id = p_society_id
      AND id IN (
        SELECT reservation_id FROM public.amenity_session_reservations
        WHERE society_id = p_society_id AND session_id = p_session_id
      );
    UPDATE public.amenity_sessions
    SET
      status = 'cancelled',
      cancelled_fee_paise = COALESCE(p_cancelled_fee_paise, 0),
      version = version + 1,
      updated_at = clock_timestamp(),
      updated_by = auth.uid()
    WHERE society_id = p_society_id AND id = p_session_id;
    FOR alert_row IN
      SELECT alert.*
      FROM public.amenity_programme_alerts AS alert
      WHERE alert.society_id = p_society_id
        AND alert.session_id = p_session_id
        AND alert.status = 'watching'
    LOOP
      UPDATE public.amenity_programme_alerts
      SET status = 'notified', notified_at = clock_timestamp()
      WHERE society_id = p_society_id AND id = alert_row.id;
      PERFORM private.create_notification(
        p_society_id, alert_row.user_id, 'amenity_update',
        'Programme session changed',
        'A watched programme session was changed. Open Amenities to review the current availability without priority.',
        'amenity_booking', p_session_id, p_request_id
      );
    END LOOP;
  ELSIF p_action = 'move' THEN
    IF p_new_starts_at IS NULL OR p_new_ends_at IS NULL
      OR p_new_ends_at <= p_new_starts_at
    THEN
      RAISE EXCEPTION 'Choose a valid replacement time.' USING ERRCODE = '22023';
    END IF;
    delta := p_new_starts_at - session.starts_at;
    FOR link IN
      SELECT * FROM public.amenity_session_reservations
      WHERE society_id = p_society_id AND session_id = p_session_id
    LOOP
      SELECT * INTO reservation
      FROM public.amenity_reservations
      WHERE society_id = p_society_id AND id = link.reservation_id
      FOR UPDATE;
      SELECT * INTO amenity
      FROM public.amenities
      WHERE society_id = p_society_id AND id = reservation.amenity_id;
      conflict := private.amenity_reservation_conflict(
        p_society_id,
        reservation.amenity_id,
        p_new_starts_at - reservation.setup_minutes * interval '1 minute',
        p_new_ends_at + reservation.cleanup_minutes * interval '1 minute',
        reservation.guest_count,
        reservation.id
      );
      IF conflict IS NOT NULL THEN
        RAISE EXCEPTION 'Replacement time is unavailable. Keep the original session.'
          USING ERRCODE = '40001';
      END IF;
    END LOOP;
    UPDATE public.amenity_reservations
    SET
      actual_starts_at = actual_starts_at + delta,
      actual_ends_at = p_new_ends_at,
      reserved_starts_at = actual_starts_at + delta
        - setup_minutes * interval '1 minute',
      reserved_ends_at = p_new_ends_at
        + cleanup_minutes * interval '1 minute',
      version = version + 1
    WHERE society_id = p_society_id
      AND id IN (
        SELECT reservation_id FROM public.amenity_session_reservations
        WHERE society_id = p_society_id AND session_id = p_session_id
      );
    UPDATE public.amenity_sessions
    SET
      starts_at = p_new_starts_at,
      ends_at = p_new_ends_at,
      version = version + 1,
      updated_at = clock_timestamp(),
      updated_by = auth.uid()
    WHERE society_id = p_society_id AND id = p_session_id;
  ELSE
    RAISE EXCEPTION 'Choose delivered, cancel or move.' USING ERRCODE = '22023';
  END IF;
  INSERT INTO public.audit_logs (
    society_id, actor_id, actor_role, action, entity_type, entity_id,
    "after", request_id
  ) VALUES (
    p_society_id, auth.uid(), 'admin', 'amenity.programme_session.transition',
    'amenity_session', p_session_id::text,
    jsonb_build_object('action', p_action), p_request_id
  );
  RETURN session.version + 1;
END;
$$;
REVOKE ALL ON FUNCTION public.amenity_session_transition(
  uuid, uuid, text, timestamptz, timestamptz, integer, bigint, integer, text
) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.amenity_session_transition(
  uuid, uuid, text, timestamptz, timestamptz, integer, bigint, integer, text
) TO authenticated;

CREATE FUNCTION public.amenity_hire_deposit_record(
  p_society_id uuid,
  p_agreement_id uuid,
  p_event_kind text,
  p_amount_paise bigint,
  p_external_reference text,
  p_evidence_reference text,
  p_occurred_on date,
  p_reason text,
  p_client_request_id uuid,
  p_request_id text
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  held bigint;
  result_id uuid;
BEGIN
  PERFORM private.amenity_authorize(p_society_id, true, true);
  SELECT COALESCE(sum(
    CASE event_kind
      WHEN 'receipt' THEN amount_paise
      ELSE -amount_paise
    END
  ), 0) INTO held
  FROM public.amenity_hire_deposit_events
  WHERE society_id = p_society_id AND agreement_id = p_agreement_id;
  IF p_event_kind <> 'receipt' AND p_amount_paise > held THEN
    RAISE EXCEPTION 'The external deposit movement exceeds the held amount.'
      USING ERRCODE = '22023';
  END IF;
  INSERT INTO public.amenity_hire_deposit_events (
    society_id, agreement_id, event_kind, amount_paise,
    external_reference, evidence_reference, occurred_on, reason,
    client_request_id, created_by
  ) VALUES (
    p_society_id, p_agreement_id, p_event_kind, p_amount_paise,
    btrim(p_external_reference), btrim(p_evidence_reference),
    p_occurred_on, btrim(p_reason), p_client_request_id, auth.uid()
  )
  ON CONFLICT (society_id, created_by, client_request_id) DO NOTHING
  RETURNING id INTO result_id;
  IF result_id IS NULL THEN
    SELECT id INTO result_id
    FROM public.amenity_hire_deposit_events
    WHERE society_id = p_society_id
      AND created_by = auth.uid()
      AND client_request_id = p_client_request_id;
    RETURN result_id;
  END IF;
  INSERT INTO public.audit_logs (
    society_id, actor_id, actor_role, action, entity_type, entity_id,
    "after", request_id
  ) VALUES (
    p_society_id, auth.uid(), 'admin', 'amenity.hire_deposit.record',
    'amenity_hire_deposit_event', result_id::text,
    jsonb_build_object(
      'event_kind', p_event_kind,
      'amount_paise', p_amount_paise
    ),
    p_request_id
  );
  RETURN result_id;
END;
$$;
REVOKE ALL ON FUNCTION public.amenity_hire_deposit_record(
  uuid, uuid, text, bigint, text, text, date, text, uuid, text
) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.amenity_hire_deposit_record(
  uuid, uuid, text, bigint, text, text, date, text, uuid, text
) TO authenticated;

CREATE FUNCTION public.amenity_hire_receipt_link(
  p_society_id uuid,
  p_statement_id uuid,
  p_expense_entry_id uuid,
  p_amount_paise bigint,
  p_client_request_id uuid,
  p_request_id text
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  statement public.amenity_venue_statements;
  entry public.expense_book_entries;
  linked bigint;
  statement_paid bigint;
  result_id uuid;
BEGIN
  PERFORM private.amenity_authorize(p_society_id, true, true);
  IF NOT private.module_enabled(p_society_id, 'expense') THEN
    RAISE EXCEPTION 'Accounts is unavailable.' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO statement
  FROM public.amenity_venue_statements
  WHERE society_id = p_society_id AND id = p_statement_id
    AND status IN ('issued', 'part_paid', 'disputed')
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Statement is unavailable.' USING ERRCODE = '40001';
  END IF;
  SELECT * INTO entry
  FROM public.expense_book_entries
  WHERE society_id = p_society_id
    AND id = p_expense_entry_id
    AND direction = 'in'
    AND source IN ('income', 'billing_payment')
  FOR KEY SHARE;
  IF NOT FOUND OR EXISTS (
    SELECT 1 FROM public.expense_book_entries AS reversal
    WHERE reversal.society_id = p_society_id
      AND reversal.source = 'reversal'
      AND reversal.reverses_entry_id = entry.id
  ) THEN
    RAISE EXCEPTION 'Choose an unreversed Accounts receipt.' USING ERRCODE = '22023';
  END IF;
  SELECT COALESCE(sum(link.amount_paise), 0) INTO linked
  FROM public.amenity_hire_receipts AS link
  WHERE link.society_id = p_society_id
    AND link.expense_entry_id = entry.id;
  SELECT COALESCE(sum(link.amount_paise), 0) INTO statement_paid
  FROM public.amenity_hire_receipts AS link
  WHERE link.society_id = p_society_id
    AND link.statement_id = statement.id;
  IF p_amount_paise < 1
    OR linked + p_amount_paise > entry.amount_paise
    OR statement_paid + p_amount_paise > statement.amount_due_paise
  THEN
    RAISE EXCEPTION 'The receipt or statement does not have that amount left.'
      USING ERRCODE = '22023';
  END IF;
  INSERT INTO public.amenity_hire_receipts (
    society_id, statement_id, expense_entry_id, amount_paise,
    client_request_id, created_by
  ) VALUES (
    p_society_id, statement.id, entry.id, p_amount_paise,
    p_client_request_id, auth.uid()
  )
  RETURNING id INTO result_id;
  statement_paid := statement_paid + p_amount_paise;
  UPDATE public.amenity_venue_statements
  SET
    paid_paise = statement_paid,
    status = CASE
      WHEN statement_paid >= amount_due_paise THEN 'settled'
      ELSE 'part_paid'
    END
  WHERE society_id = p_society_id AND id = statement.id;
  INSERT INTO public.audit_logs (
    society_id, actor_id, actor_role, action, entity_type, entity_id,
    "after", request_id
  ) VALUES (
    p_society_id, auth.uid(), 'admin', 'amenity.hire_receipt.link',
    'amenity_hire_receipt', result_id::text,
    jsonb_build_object(
      'statement_id', statement.id,
      'expense_entry_id', entry.id,
      'amount_paise', p_amount_paise
    ),
    p_request_id
  );
  RETURN result_id;
END;
$$;
REVOKE ALL ON FUNCTION public.amenity_hire_receipt_link(
  uuid, uuid, uuid, bigint, uuid, text
) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.amenity_hire_receipt_link(
  uuid, uuid, uuid, bigint, uuid, text
) TO authenticated;

CREATE FUNCTION public.amenity_hire_agreement_state(
  p_society_id uuid,
  p_agreement_id uuid,
  p_state text,
  p_expected_version integer,
  p_reason text,
  p_request_id text
) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  agreement public.amenity_hire_agreements;
  has_sessions boolean;
BEGIN
  PERFORM private.amenity_authorize(p_society_id, true, true);
  SELECT * INTO agreement
  FROM public.amenity_hire_agreements
  WHERE society_id = p_society_id AND id = p_agreement_id
  FOR UPDATE;
  IF NOT FOUND OR agreement.version IS DISTINCT FROM p_expected_version
    OR p_state NOT IN ('active', 'suspended', 'closed')
  THEN
    RAISE EXCEPTION 'Agreement changed. Refresh and retry.' USING ERRCODE = '40001';
  END IF;
  SELECT EXISTS (
    SELECT 1
    FROM public.amenity_sessions AS session
    JOIN public.amenity_batches AS batch
      ON batch.society_id = session.society_id AND batch.id = session.batch_id
    WHERE session.society_id = p_society_id
      AND batch.agreement_id = p_agreement_id
      AND session.status = 'scheduled'
      AND session.starts_at >= clock_timestamp()
  ) INTO has_sessions;
  IF p_state = 'active' AND agreement.status = 'suspended' THEN
    IF has_sessions THEN
      RAISE EXCEPTION 'Resolve affected dates before resuming.' USING ERRCODE = '22023';
    END IF;
  ELSIF p_state = 'suspended' AND has_sessions THEN
    RAISE EXCEPTION 'Cancel or move every affected future session before suspension.'
      USING ERRCODE = '22023';
  END IF;
  UPDATE public.amenity_hire_agreements
  SET
    status = p_state,
    suspended_at = CASE WHEN p_state = 'suspended' THEN clock_timestamp() ELSE NULL END,
    closed_at = CASE WHEN p_state = 'closed' THEN clock_timestamp() ELSE NULL END,
    version = version + 1,
    updated_at = clock_timestamp(),
    updated_by = auth.uid()
  WHERE society_id = p_society_id AND id = p_agreement_id;
  INSERT INTO public.audit_logs (
    society_id, actor_id, actor_role, action, entity_type, entity_id,
    "after", request_id
  ) VALUES (
    p_society_id, auth.uid(), 'admin', 'amenity.hire_agreement.state',
    'amenity_hire_agreement', p_agreement_id::text,
    jsonb_build_object('state', p_state, 'reason', btrim(p_reason)),
    p_request_id
  );
  RETURN agreement.version + 1;
END;
$$;
REVOKE ALL ON FUNCTION public.amenity_hire_agreement_state(
  uuid, uuid, text, integer, text, text
) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.amenity_hire_agreement_state(
  uuid, uuid, text, integer, text, text
) TO authenticated;

CREATE FUNCTION public.amenity_programmes_get(
  p_society_id uuid
) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  can_manage boolean;
BEGIN
  PERFORM private.amenity_authorize(p_society_id, false, false);
  can_manage := private.has_role(p_society_id, ARRAY['admin']::text[]);
  RETURN jsonb_build_object(
    'can_manage', can_manage,
    'amenities', COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object(
          'id', amenity.id,
          'name', amenity.name,
          'programme_guest_limit', amenity.programme_guest_limit,
          'updated_at', amenity.updated_at
        ) ORDER BY amenity.name, amenity.id
      )
      FROM public.amenities AS amenity
      WHERE amenity.society_id = p_society_id AND amenity.active
    ), '[]'::jsonb),
    'organisers', CASE WHEN can_manage THEN COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object(
          'id', organiser.id,
          'name', organiser.name,
          'organiser_kind', organiser.organiser_kind,
          'contact_reference', organiser.contact_reference,
          'active', organiser.active,
          'version', organiser.version
        ) ORDER BY organiser.name, organiser.id
      )
      FROM public.amenity_organisers AS organiser
      WHERE organiser.society_id = p_society_id
    ), '[]'::jsonb) ELSE '[]'::jsonb END,
    'agreements', CASE WHEN can_manage THEN COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object(
          'id', agreement.id,
          'organiser_id', agreement.organiser_id,
          'title', agreement.title,
          'programme_kind', agreement.programme_kind,
          'starts_on', agreement.starts_on,
          'ends_on', agreement.ends_on,
          'rate_basis', agreement.rate_basis,
          'rate_paise', agreement.rate_paise::text,
          'sales_rate_bps', agreement.sales_rate_bps,
          'cancellation_fee_paise', agreement.cancellation_fee_paise::text,
          'monthly_mode', agreement.monthly_mode,
          'due_days', agreement.due_days,
          'deposit_paise', agreement.deposit_paise::text,
          'terms', agreement.terms,
          'status', agreement.status,
          'version', agreement.version
        ) ORDER BY agreement.starts_on DESC, agreement.id
      )
      FROM public.amenity_hire_agreements AS agreement
      WHERE agreement.society_id = p_society_id
    ), '[]'::jsonb) ELSE '[]'::jsonb END,
    'batches', COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object(
          'id', batch.id,
          'agreement_id', batch.agreement_id,
          'title', batch.title,
          'booking_mode', batch.booking_mode,
          'seat_capacity', batch.seat_capacity,
          'trial_enabled', batch.trial_enabled,
          'status', batch.status,
          'version', batch.version
        ) ORDER BY batch.created_at DESC, batch.id
      )
      FROM public.amenity_batches AS batch
      WHERE batch.society_id = p_society_id
        AND (can_manage OR batch.status = 'open')
    ), '[]'::jsonb),
    'sessions', COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object(
          'id', session.id,
          'batch_id', session.batch_id,
          'starts_at', session.starts_at,
          'ends_at', session.ends_at,
          'seat_capacity', session.seat_capacity,
          'organiser_guest_count', session.organiser_guest_count,
          'status', session.status,
          'version', session.version,
          'remaining_seats', GREATEST(
            0,
            session.seat_capacity
              - private.amenity_session_enrolled(
                p_society_id, session.batch_id, session.id
              )
          )
        ) ORDER BY session.starts_at, session.id
      )
      FROM public.amenity_sessions AS session
      JOIN public.amenity_batches AS batch
        ON batch.society_id = session.society_id
        AND batch.id = session.batch_id
      WHERE session.society_id = p_society_id
        AND (can_manage OR batch.status = 'open')
    ), '[]'::jsonb),
    'enrolments', COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object(
          'id', enrolment.id,
          'batch_id', enrolment.batch_id,
          'session_id', enrolment.session_id,
          'unit_id', enrolment.unit_id,
          'seat_count', enrolment.seat_count,
          'dependent_seats', enrolment.dependent_seats,
          'resident_seats', enrolment.resident_seats,
          'organiser_guest_seats', enrolment.organiser_guest_seats,
          'enrolment_mode', enrolment.enrolment_mode,
          'status', enrolment.status,
          'version', enrolment.version,
          'is_mine', enrolment.created_by = auth.uid()
        ) ORDER BY enrolment.created_at DESC, enrolment.id
      )
      FROM public.amenity_enrolments AS enrolment
      WHERE enrolment.society_id = p_society_id
        AND (can_manage OR enrolment.created_by = auth.uid())
    ), '[]'::jsonb),
    'makeups', COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object(
          'id', makeup.id,
          'enrolment_id', makeup.enrolment_id,
          'original_session_id', makeup.original_session_id,
          'replacement_session_id', makeup.replacement_session_id,
          'seat_count', makeup.seat_count,
          'expires_on', makeup.expires_on,
          'status', makeup.status,
          'version', makeup.version
        ) ORDER BY makeup.expires_on, makeup.id
      )
      FROM public.amenity_makeups AS makeup
      JOIN public.amenity_enrolments AS enrolment
        ON enrolment.society_id = makeup.society_id
        AND enrolment.id = makeup.enrolment_id
      WHERE makeup.society_id = p_society_id
        AND (can_manage OR enrolment.created_by = auth.uid())
    ), '[]'::jsonb),
    'statements', CASE WHEN can_manage THEN COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object(
          'id', statement.id,
          'agreement_id', statement.agreement_id,
          'period_month', statement.period_month,
          'version', statement.version,
          'due_date', statement.due_date,
          'amount_due_paise', statement.amount_due_paise::text,
          'paid_paise', statement.paid_paise::text,
          'dispute_paise', statement.dispute_paise::text,
          'status', statement.status,
          'pdf_path', statement.pdf_path,
          'issued_at', statement.issued_at
        ) ORDER BY statement.period_month DESC, statement.version DESC
      )
      FROM public.amenity_venue_statements AS statement
      WHERE statement.society_id = p_society_id
    ), '[]'::jsonb) ELSE '[]'::jsonb END
  );
END;
$$;
REVOKE ALL ON FUNCTION public.amenity_programmes_get(uuid)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.amenity_programmes_get(uuid)
  TO authenticated;

CREATE FUNCTION public.amenity_statement_dispute_open(
  p_society_id uuid,
  p_statement_id uuid,
  p_line_id uuid,
  p_amount_paise bigint,
  p_reason text,
  p_client_request_id uuid,
  p_request_id text
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  statement public.amenity_venue_statements;
  result_id uuid;
BEGIN
  PERFORM private.amenity_authorize(p_society_id, true, true);
  SELECT * INTO statement
  FROM public.amenity_venue_statements
  WHERE society_id = p_society_id
    AND id = p_statement_id
    AND status IN ('issued', 'part_paid')
  FOR UPDATE;
  IF NOT FOUND OR statement.dispute_paise + p_amount_paise > statement.amount_due_paise
  THEN
    RAISE EXCEPTION 'Dispute exceeds the statement amount.' USING ERRCODE = '22023';
  END IF;
  INSERT INTO public.amenity_statement_disputes (
    society_id, statement_id, line_id, amount_paise, reason,
    opened_by, client_request_id
  ) VALUES (
    p_society_id, p_statement_id, p_line_id, p_amount_paise,
    btrim(p_reason), auth.uid(), p_client_request_id
  )
  RETURNING id INTO result_id;
  UPDATE public.amenity_venue_statements
  SET
    dispute_paise = dispute_paise + p_amount_paise,
    status = 'disputed'
  WHERE society_id = p_society_id AND id = p_statement_id;
  INSERT INTO public.audit_logs (
    society_id, actor_id, actor_role, action, entity_type, entity_id,
    "after", request_id
  ) VALUES (
    p_society_id, auth.uid(), 'admin', 'amenity.statement_dispute.open',
    'amenity_statement_dispute', result_id::text,
    jsonb_build_object('amount_paise', p_amount_paise), p_request_id
  );
  RETURN result_id;
END;
$$;
REVOKE ALL ON FUNCTION public.amenity_statement_dispute_open(
  uuid, uuid, uuid, bigint, text, uuid, text
) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.amenity_statement_dispute_open(
  uuid, uuid, uuid, bigint, text, uuid, text
) TO authenticated;

CREATE FUNCTION public.amenity_statement_dispute_resolve(
  p_society_id uuid,
  p_dispute_id uuid,
  p_decision text,
  p_resolution text,
  p_request_id text
) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  dispute public.amenity_statement_disputes;
  remaining bigint;
BEGIN
  PERFORM private.amenity_authorize(p_society_id, true, true);
  SELECT * INTO dispute
  FROM public.amenity_statement_disputes
  WHERE society_id = p_society_id AND id = p_dispute_id AND status = 'open'
  FOR UPDATE;
  IF NOT FOUND OR p_decision NOT IN ('resolved', 'rejected')
    OR btrim(COALESCE(p_resolution, '')) = ''
  THEN
    RAISE EXCEPTION 'Dispute changed. Give a reasoned resolution.'
      USING ERRCODE = '40001';
  END IF;
  UPDATE public.amenity_statement_disputes
  SET
    status = p_decision,
    resolution = btrim(p_resolution),
    resolved_at = clock_timestamp(),
    resolved_by = auth.uid()
  WHERE society_id = p_society_id AND id = p_dispute_id;
  UPDATE public.amenity_venue_statements
  SET dispute_paise = GREATEST(0, dispute_paise - dispute.amount_paise)
  WHERE society_id = p_society_id AND id = dispute.statement_id;
  SELECT dispute_paise INTO remaining
  FROM public.amenity_venue_statements
  WHERE society_id = p_society_id AND id = dispute.statement_id;
  IF remaining = 0 THEN
    UPDATE public.amenity_venue_statements
    SET status = CASE WHEN paid_paise >= amount_due_paise THEN 'settled'
      WHEN paid_paise > 0 THEN 'part_paid' ELSE 'issued' END
    WHERE society_id = p_society_id AND id = dispute.statement_id;
  END IF;
  INSERT INTO public.audit_logs (
    society_id, actor_id, actor_role, action, entity_type, entity_id,
    "after", request_id
  ) VALUES (
    p_society_id, auth.uid(), 'admin', 'amenity.statement_dispute.resolve',
    'amenity_statement_dispute', p_dispute_id::text,
    jsonb_build_object('decision', p_decision), p_request_id
  );
END;
$$;
REVOKE ALL ON FUNCTION public.amenity_statement_dispute_resolve(
  uuid, uuid, text, text, text
) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.amenity_statement_dispute_resolve(
  uuid, uuid, text, text, text
) TO authenticated;

CREATE FUNCTION public.amenity_programme_guest_limit_set(
  p_society_id uuid,
  p_amenity_id uuid,
  p_limit integer,
  p_expected_updated_at timestamptz,
  p_request_id text
) RETURNS timestamptz
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  amenity public.amenities;
  result timestamptz;
BEGIN
  PERFORM private.amenity_authorize(p_society_id, true, true);
  SELECT * INTO amenity
  FROM public.amenities
  WHERE society_id = p_society_id AND id = p_amenity_id
  FOR UPDATE;
  IF NOT FOUND OR amenity.updated_at IS DISTINCT FROM p_expected_updated_at
    OR p_limit IS NULL OR p_limit NOT BETWEEN 0 AND 10000
  THEN
    RAISE EXCEPTION 'Programme guest limit changed. Refresh and retry.'
      USING ERRCODE = '40001';
  END IF;
  UPDATE public.amenities
  SET
    programme_guest_limit = p_limit,
    updated_at = clock_timestamp(),
    updated_by = auth.uid()
  WHERE society_id = p_society_id AND id = p_amenity_id
  RETURNING updated_at INTO result;
  INSERT INTO public.audit_logs (
    society_id, actor_id, actor_role, action, entity_type, entity_id,
    "after", request_id
  ) VALUES (
    p_society_id, auth.uid(), 'admin', 'amenity.programme_guest_limit.set',
    'amenity', p_amenity_id::text,
    jsonb_build_object('limit', p_limit), p_request_id
  );
  RETURN result;
END;
$$;
REVOKE ALL ON FUNCTION public.amenity_programme_guest_limit_set(
  uuid, uuid, integer, timestamptz, text
) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.amenity_programme_guest_limit_set(
  uuid, uuid, integer, timestamptz, text
) TO authenticated;

CREATE FUNCTION public.amenity_venue_statement_pdf_get(
  p_society_id uuid,
  p_statement_id uuid
) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  statement public.amenity_venue_statements;
  agreement public.amenity_hire_agreements;
  organiser public.amenity_organisers;
BEGIN
  PERFORM private.amenity_authorize(p_society_id, true, false);
  SELECT * INTO statement
  FROM public.amenity_venue_statements
  WHERE society_id = p_society_id AND id = p_statement_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Statement not found.' USING ERRCODE = 'P0002';
  END IF;
  SELECT * INTO agreement
  FROM public.amenity_hire_agreements
  WHERE society_id = p_society_id AND id = statement.agreement_id;
  SELECT * INTO organiser
  FROM public.amenity_organisers
  WHERE society_id = p_society_id AND id = agreement.organiser_id;
  RETURN jsonb_build_object(
    'id', statement.id,
    'agreement_title', agreement.title,
    'organiser_name', organiser.name,
    'period_month', statement.period_month,
    'version', statement.version,
    'due_date', statement.due_date,
    'subtotal_paise', statement.subtotal_paise::text,
    'equipment_paise', statement.equipment_paise::text,
    'credit_paise', statement.credit_paise::text,
    'amount_due_paise', statement.amount_due_paise::text,
    'paid_paise', statement.paid_paise::text,
    'dispute_paise', statement.dispute_paise::text,
    'status', statement.status,
    'issued_at', statement.issued_at,
    'lines', COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object(
          'description', line.description,
          'basis', line.basis,
          'quantity', line.quantity::text,
          'rate_paise', line.rate_paise::text,
          'amount_paise', line.amount_paise::text
        ) ORDER BY line.id
      )
      FROM public.amenity_venue_statement_lines AS line
      WHERE line.society_id = statement.society_id
        AND line.statement_id = statement.id
    ), '[]'::jsonb)
  );
END;
$$;
REVOKE ALL ON FUNCTION public.amenity_venue_statement_pdf_get(uuid, uuid)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.amenity_venue_statement_pdf_get(uuid, uuid)
  TO authenticated;
