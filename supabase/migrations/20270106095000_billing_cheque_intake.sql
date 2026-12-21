-- P76C: cheques are reports and physical evidence, never automatic money.
CREATE TABLE public.billing_cheques (
  id uuid PRIMARY KEY DEFAULT extensions.gen_random_uuid(),
  society_id uuid NOT NULL REFERENCES public.societies (id) ON DELETE RESTRICT,
  unit_id uuid NOT NULL,
  amount_paise bigint NOT NULL CHECK (amount_paise BETWEEN 1 AND 9007199254740991),
  cheque_number text NOT NULL
    CHECK (cheque_number = upper(btrim(cheque_number))
      AND cheque_number ~ '^[A-Z0-9]{1,30}$'),
  cheque_date date NOT NULL,
  handover_on date,
  state text NOT NULL DEFAULT 'reported'
    CHECK (state IN (
      'reported', 'withdrawn', 'not_received', 'received',
      'deposited', 'awaiting_bank_check', 'cleared', 'ended'
    )),
  outcome_reason text,
  outcome_evidence text,
  payment_id uuid,
  supersedes_id uuid,
  replacement_deadline date,
  replacement_notice_sent_at timestamptz,
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  reported_by uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_by uuid REFERENCES public.profiles (id) ON DELETE RESTRICT,
  client_request_id uuid NOT NULL,
  CONSTRAINT billing_cheques_unit_fkey
    FOREIGN KEY (society_id, unit_id)
    REFERENCES public.units (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT billing_cheques_payment_fkey
    FOREIGN KEY (society_id, payment_id)
    REFERENCES public.billing_payments (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT billing_cheques_supersedes_fkey
    FOREIGN KEY (society_id, supersedes_id)
    REFERENCES public.billing_cheques (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT billing_cheques_society_id_id_key UNIQUE (society_id, id),
  CONSTRAINT billing_cheques_payment_key UNIQUE (society_id, payment_id),
  CONSTRAINT billing_cheques_retry_key
    UNIQUE (society_id, reported_by, client_request_id),
  CONSTRAINT billing_cheques_no_self_link CHECK (supersedes_id IS NULL OR supersedes_id <> id),
  CONSTRAINT billing_cheques_handover_check CHECK (
    (state IN ('reported', 'withdrawn', 'not_received') AND handover_on IS NULL)
    OR (
      state NOT IN ('reported', 'withdrawn', 'not_received')
      AND handover_on IS NOT NULL
      AND handover_on >= cheque_date
      AND handover_on <= private.billing_society_today(society_id)
    )
  ),
  CONSTRAINT billing_cheques_payment_check CHECK (
    (state = 'cleared' AND payment_id IS NOT NULL)
    OR (state <> 'cleared' AND payment_id IS NULL)
  ),
  CONSTRAINT billing_cheques_end_check CHECK (
    (
      state IN ('withdrawn', 'not_received', 'ended')
      AND outcome_reason IS NOT NULL
      AND char_length(btrim(outcome_reason)) BETWEEN 2 AND 1000
    )
    OR state NOT IN ('withdrawn', 'not_received', 'ended')
  )
);

CREATE UNIQUE INDEX billing_cheques_active_identity_key
  ON public.billing_cheques (
    society_id, unit_id, cheque_number, amount_paise
  )
  WHERE state NOT IN ('withdrawn', 'not_received', 'ended');
CREATE INDEX billing_cheques_unit_state_idx
  ON public.billing_cheques (society_id, unit_id, state, updated_at DESC);
CREATE UNIQUE INDEX billing_cheques_live_replacement_key
  ON public.billing_cheques (society_id, supersedes_id)
  WHERE supersedes_id IS NOT NULL
    AND state NOT IN ('withdrawn', 'not_received', 'ended', 'cleared');

CREATE TABLE public.billing_cheque_events (
  id uuid PRIMARY KEY DEFAULT extensions.gen_random_uuid(),
  society_id uuid NOT NULL REFERENCES public.societies (id) ON DELETE RESTRICT,
  cheque_id uuid NOT NULL,
  event_type text NOT NULL,
  event_on date,
  attempt_no integer CHECK (attempt_no > 0),
  previous_attempt_id uuid,
  bank_reason text,
  bank_reason_code text,
  bank_reference text,
  responsibility text,
  note text,
  evidence_reference text,
  actor_id uuid REFERENCES public.profiles (id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  client_request_id uuid,
  CONSTRAINT billing_cheque_events_cheque_fkey
    FOREIGN KEY (society_id, cheque_id)
    REFERENCES public.billing_cheques (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT billing_cheque_events_previous_attempt_fkey
    FOREIGN KEY (society_id, previous_attempt_id)
    REFERENCES public.billing_cheque_events (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT billing_cheque_events_society_id_id_key
    UNIQUE (society_id, id),
  CONSTRAINT billing_cheque_events_type_check CHECK (event_type IN (
    'reported', 'withdrawn', 'not_received', 'received', 'deposit',
    'cleared', 'returned', 'reviewed', 'replacement_requested',
    'follow_up', 'ended'
  )),
  CONSTRAINT billing_cheque_events_responsibility_check
    CHECK (responsibility IS NULL
      OR responsibility IN ('payer', 'technical', 'society_delay', 'unclear')),
  CONSTRAINT billing_cheque_events_retry_key
    UNIQUE (society_id, actor_id, client_request_id),
  CONSTRAINT billing_cheque_events_evidence_check
    CHECK ((event_type NOT IN ('returned', 'reviewed', 'ended'))
      OR char_length(btrim(evidence_reference)) BETWEEN 1 AND 200)
);

CREATE INDEX billing_cheque_events_cheque_idx
  ON public.billing_cheque_events (society_id, cheque_id, created_at, id);

ALTER TABLE public.billing_cheques ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.billing_cheque_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.billing_cheques, public.billing_cheque_events
  FROM PUBLIC, anon, authenticated, service_role;
CREATE POLICY billing_cheques_no_direct_access
  ON public.billing_cheques FOR ALL TO authenticated USING (false) WITH CHECK (false);
CREATE POLICY billing_cheque_events_no_direct_access
  ON public.billing_cheque_events FOR ALL TO authenticated USING (false) WITH CHECK (false);
CREATE TRIGGER billing_cheques_set_updated_at
  BEFORE UPDATE ON public.billing_cheques
  FOR EACH ROW EXECUTE FUNCTION private.set_updated_at_and_actor();
CREATE TRIGGER billing_cheques_append_only
  BEFORE DELETE ON public.billing_cheques
  FOR EACH ROW EXECUTE FUNCTION private.reject_append_only_mutation();
CREATE TRIGGER billing_cheque_events_append_only
  BEFORE UPDATE OR DELETE ON public.billing_cheque_events
  FOR EACH ROW EXECUTE FUNCTION private.reject_append_only_mutation();

CREATE FUNCTION public.billing_cheque_report(
  p_society_id uuid,
  p_unit_id uuid,
  p_amount_paise bigint,
  p_cheque_number text,
  p_cheque_date date,
  p_client_request_id uuid,
  p_request_id text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  saved public.billing_cheques;
BEGIN
  IF NOT private.module_enabled(p_society_id, 'billing')
    OR NOT private.has_role(p_society_id, ARRAY['resident']::text[])
    OR NOT private.occupies_unit(p_unit_id)
    OR NOT private.society_writable(p_society_id)
  THEN
    RAISE EXCEPTION 'Resident billing access is required.' USING ERRCODE = '42501';
  END IF;
  IF p_amount_paise IS NULL OR p_amount_paise > 9007199254740991
    OR btrim(p_cheque_number) !~ '^[A-Za-z0-9]{1,30}$'
    OR p_cheque_date IS NULL
      OR p_cheque_date > private.billing_society_today(p_society_id)
    OR p_client_request_id IS NULL
    OR p_request_id IS NULL OR char_length(p_request_id) NOT BETWEEN 1 AND 128
  THEN
    RAISE EXCEPTION 'Check the cheque details.' USING ERRCODE = '22023';
  END IF;
  INSERT INTO public.billing_cheques (
    society_id, unit_id, amount_paise, cheque_number, cheque_date,
    reported_by, client_request_id
  ) VALUES (
    p_society_id, p_unit_id, p_amount_paise,
    upper(btrim(p_cheque_number)), p_cheque_date, auth.uid(), p_client_request_id
  )
  ON CONFLICT (society_id, reported_by, client_request_id) DO NOTHING
  RETURNING * INTO saved;
  IF NOT FOUND THEN
    SELECT * INTO saved FROM public.billing_cheques
    WHERE society_id = p_society_id AND reported_by = auth.uid()
      AND client_request_id = p_client_request_id;
    IF (saved.unit_id, saved.amount_paise, saved.cheque_number, saved.cheque_date)
      IS DISTINCT FROM (
        p_unit_id, p_amount_paise, upper(btrim(p_cheque_number)), p_cheque_date
      )
    THEN
      RAISE EXCEPTION 'This cheque retry belongs to another report.'
        USING ERRCODE = '23505';
    END IF;
    RETURN to_jsonb(saved);
  END IF;
  INSERT INTO public.billing_cheque_events (
    society_id, cheque_id, event_type, event_on, note, actor_id, client_request_id
  ) VALUES (
    p_society_id, saved.id, 'reported', p_cheque_date,
    'Resident reported an expected physical cheque.', auth.uid(), p_client_request_id
  );
  RETURN to_jsonb(saved);
END;
$$;

CREATE FUNCTION public.billing_cheque_receive(
  p_society_id uuid,
  p_cheque_id uuid,
  p_unit_id uuid,
  p_amount_paise bigint,
  p_cheque_number text,
  p_cheque_date date,
  p_handover_on date,
  p_expected_version integer,
  p_client_request_id uuid,
  p_request_id text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  cheque public.billing_cheques;
BEGIN
  IF NOT private.module_enabled(p_society_id, 'billing')
    OR NOT private.has_role(p_society_id, ARRAY['admin']::text[])
    OR NOT private.society_writable(p_society_id)
  THEN
    RAISE EXCEPTION 'Billing administrator access is required.'
      USING ERRCODE = '42501';
  END IF;
  IF p_handover_on IS NULL
    OR p_handover_on < p_cheque_date
    OR p_handover_on > private.billing_society_today(p_society_id)
    OR p_request_id IS NULL OR char_length(p_request_id) NOT BETWEEN 1 AND 128
  THEN
    RAISE EXCEPTION 'Enter the actual cheque and handover dates.'
      USING ERRCODE = '22023';
  END IF;
  IF p_cheque_id IS NULL THEN
    INSERT INTO public.billing_cheques (
      society_id, unit_id, amount_paise, cheque_number, cheque_date,
      handover_on, state, reported_by, client_request_id
    ) VALUES (
      p_society_id, p_unit_id, p_amount_paise,
      upper(btrim(p_cheque_number)), p_cheque_date, p_handover_on,
      'received', auth.uid(), p_client_request_id
    ) RETURNING * INTO cheque;
  ELSE
    SELECT * INTO cheque FROM public.billing_cheques
    WHERE society_id = p_society_id AND id = p_cheque_id FOR UPDATE;
    IF cheque.version <> p_expected_version OR cheque.state <> 'reported' THEN
      RAISE EXCEPTION 'The cheque report changed.' USING ERRCODE = '23505';
    END IF;
    UPDATE public.billing_cheques
    SET state = 'received', handover_on = p_handover_on, version = version + 1
    WHERE society_id = p_society_id AND id = p_cheque_id
    RETURNING * INTO cheque;
  END IF;
  INSERT INTO public.billing_cheque_events (
    society_id, cheque_id, event_type, event_on, actor_id,
    client_request_id, evidence_reference
  ) VALUES (
    p_society_id, cheque.id, 'received', p_handover_on, auth.uid(),
    p_client_request_id, NULL
  );
  RETURN to_jsonb(cheque);
END;
$$;

CREATE FUNCTION public.billing_cheque_withdraw(
  p_society_id uuid,
  p_cheque_id uuid,
  p_expected_version integer,
  p_request_id text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  cheque public.billing_cheques;
BEGIN
  IF NOT private.module_enabled(p_society_id, 'billing')
    OR NOT private.has_role(p_society_id, ARRAY['resident']::text[])
    OR NOT private.society_writable(p_society_id)
  THEN
    RAISE EXCEPTION 'Resident billing access is required.' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO cheque FROM public.billing_cheques
  WHERE society_id = p_society_id AND id = p_cheque_id FOR UPDATE;
  IF NOT FOUND OR cheque.reported_by <> auth.uid() OR NOT private.occupies_unit(cheque.unit_id)
  THEN
    RAISE EXCEPTION 'Cheque report not found.' USING ERRCODE = 'P0002';
  END IF;
  IF cheque.version <> p_expected_version OR cheque.state <> 'reported' THEN
    RAISE EXCEPTION 'The cheque report changed.' USING ERRCODE = '23505';
  END IF;
  UPDATE public.billing_cheques
  SET state = 'withdrawn', outcome_reason = 'Withdrawn by resident',
      version = version + 1
  WHERE society_id = p_society_id AND id = p_cheque_id
  RETURNING * INTO cheque;
  INSERT INTO public.billing_cheque_events (
    society_id, cheque_id, event_type, event_on, actor_id,
    evidence_reference
  ) VALUES (
    p_society_id, cheque.id, 'withdrawn',
    private.billing_society_today(p_society_id), auth.uid(),
    'Resident withdrawal before physical receipt.'
  );
  RETURN to_jsonb(cheque);
END;
$$;

CREATE FUNCTION public.billing_cheque_mark_not_received(
  p_society_id uuid,
  p_cheque_id uuid,
  p_reason text,
  p_expected_version integer,
  p_client_request_id uuid,
  p_request_id text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  cheque public.billing_cheques;
BEGIN
  IF NOT private.has_role(p_society_id, ARRAY['admin']::text[])
    OR NOT private.module_enabled(p_society_id, 'billing')
    OR NOT private.society_writable(p_society_id)
  THEN
    RAISE EXCEPTION 'Billing administrator access is required.'
      USING ERRCODE = '42501';
  END IF;
  SELECT * INTO cheque FROM public.billing_cheques
  WHERE society_id = p_society_id AND id = p_cheque_id FOR UPDATE;
  IF cheque.version <> p_expected_version OR cheque.state <> 'reported'
    OR char_length(btrim(p_reason)) NOT BETWEEN 2 AND 1000
  THEN
    RAISE EXCEPTION 'The cheque report cannot be ended this way.'
      USING ERRCODE = '23505';
  END IF;
  UPDATE public.billing_cheques
  SET state = 'not_received', outcome_reason = btrim(p_reason),
      version = version + 1
  WHERE society_id = p_society_id AND id = p_cheque_id
  RETURNING * INTO cheque;
  INSERT INTO public.billing_cheque_events (
    society_id, cheque_id, event_type, event_on, actor_id, note,
    client_request_id, evidence_reference
  ) VALUES (
    p_society_id, cheque.id, 'not_received',
    private.billing_society_today(p_society_id), auth.uid(), btrim(p_reason),
    p_client_request_id, btrim(p_reason)
  );
  RETURN to_jsonb(cheque);
END;
$$;

REVOKE ALL ON FUNCTION
  public.billing_cheque_report(uuid, uuid, bigint, text, date, uuid, text),
  public.billing_cheque_receive(uuid, uuid, uuid, bigint, text, date, date, integer, uuid, text),
  public.billing_cheque_withdraw(uuid, uuid, integer, text),
  public.billing_cheque_mark_not_received(uuid, uuid, text, integer, uuid, text)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION
  public.billing_cheque_report(uuid, uuid, bigint, text, date, uuid, text),
  public.billing_cheque_receive(uuid, uuid, uuid, bigint, text, date, date, integer, uuid, text),
  public.billing_cheque_withdraw(uuid, uuid, integer, text),
  public.billing_cheque_mark_not_received(uuid, uuid, text, integer, uuid, text)
  TO authenticated;

CREATE FUNCTION public.billing_cheques_list(p_society_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT private.module_enabled(p_society_id, 'billing')
    OR NOT private.has_role(
      p_society_id, ARRAY['admin', 'committee', 'resident']::text[]
    )
  THEN
    RAISE EXCEPTION 'Billing access is required.' USING ERRCODE = '42501';
  END IF;
  RETURN coalesce((
    SELECT jsonb_agg(jsonb_build_object(
      'id', cheque.id,
      'unit_id', cheque.unit_id,
      'unit_number', unit.number,
      'amount_paise', cheque.amount_paise,
      'cheque_number', cheque.cheque_number,
      'cheque_date', cheque.cheque_date,
      'handover_on', cheque.handover_on,
      'state', cheque.state,
      'outcome_reason', cheque.outcome_reason,
      'payment_id', cheque.payment_id,
      'replacement_deadline', cheque.replacement_deadline,
      'version', cheque.version,
      'events', coalesce((
        SELECT jsonb_agg(jsonb_build_object(
          'id', event.id,
          'event_type', event.event_type,
          'event_on', event.event_on,
          'attempt_no', event.attempt_no,
          'bank_reason', event.bank_reason,
          'bank_reason_code', event.bank_reason_code,
          'responsibility', event.responsibility,
          'created_at', event.created_at
        ) ORDER BY event.created_at, event.id)
        FROM public.billing_cheque_events event
        WHERE event.society_id = cheque.society_id
          AND event.cheque_id = cheque.id
      ), '[]'::jsonb),
      'coverage', coalesce((
        SELECT jsonb_agg(jsonb_build_object(
          'bill_id', coverage.bill_id,
          'protected_paise', coverage.protected_paise,
          'eligible_limit_paise', coverage.eligible_limit_paise,
          'due_on', coverage.due_on
        ) ORDER BY coverage.due_on, coverage.bill_id)
        FROM public.billing_cheque_coverage coverage
        WHERE coverage.society_id = cheque.society_id
          AND coverage.cheque_id = cheque.id
      ), '[]'::jsonb)
    ) ORDER BY cheque.updated_at DESC, cheque.id)
    FROM public.billing_cheques cheque
    JOIN public.units unit
      ON unit.society_id = cheque.society_id AND unit.id = cheque.unit_id
    WHERE cheque.society_id = p_society_id
      AND (
        private.has_role(p_society_id, ARRAY['admin', 'committee']::text[])
        OR private.occupies_unit(cheque.unit_id)
      )
  ), '[]'::jsonb);
END;
$$;
REVOKE ALL ON FUNCTION public.billing_cheques_list(uuid)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.billing_cheques_list(uuid) TO authenticated;
