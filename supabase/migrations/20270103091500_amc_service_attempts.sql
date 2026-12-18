-- P73.4: one private service report can record a subset of stops and repeated visits.
CREATE TABLE public.amc_service_attempts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  society_id uuid NOT NULL REFERENCES public.societies (id) ON DELETE RESTRICT,
  contract_id uuid NOT NULL,
  round_id uuid NOT NULL,
  stop_id uuid NOT NULL,
  visit_id uuid NOT NULL,
  attempt_number integer NOT NULL CHECK (attempt_number > 0),
  work_state text NOT NULL CHECK (work_state IN ('attempted', 'partial', 'completed')),
  detail text,
  recorded_by uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  recorded_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT amc_service_attempts_contract_same_society_fkey
    FOREIGN KEY (society_id, contract_id)
    REFERENCES public.amc_contracts (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT amc_service_attempts_round_same_society_fkey
    FOREIGN KEY (society_id, round_id)
    REFERENCES public.amc_service_rounds (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT amc_service_attempts_stop_same_society_fkey
    FOREIGN KEY (society_id, stop_id)
    REFERENCES public.amc_service_stops (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT amc_service_attempts_visit_same_society_fkey
    FOREIGN KEY (society_id, visit_id)
    REFERENCES public.amc_visits (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT amc_service_attempts_visit_stop_key
    UNIQUE (society_id, visit_id, stop_id),
  CONSTRAINT amc_service_attempts_detail_check CHECK (
    detail IS NULL
    OR (detail = btrim(detail) AND char_length(detail) BETWEEN 1 AND 500)
  ),
  CONSTRAINT amc_service_attempts_society_id_id_key UNIQUE (society_id, id)
);

CREATE INDEX amc_service_attempts_round_stop_idx
  ON public.amc_service_attempts (society_id, round_id, stop_id, attempt_number);
CREATE INDEX amc_service_attempts_visit_idx
  ON public.amc_service_attempts (society_id, visit_id);
CREATE INDEX amc_service_attempts_recorder_idx
  ON public.amc_service_attempts (recorded_by);

ALTER TABLE public.amc_service_attempts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.amc_service_attempts
  FROM PUBLIC, anon, authenticated, service_role;
CREATE POLICY amc_service_attempts_no_direct_access
  ON public.amc_service_attempts
  FOR ALL TO authenticated USING (false) WITH CHECK (false);

CREATE FUNCTION public.amc_service_visit_record(
  p_society_id uuid,
  p_round_id uuid,
  p_visit_date date,
  p_summary text,
  p_technician text,
  p_document_path text,
  p_stops jsonb,
  p_client_request_id uuid,
  p_request_trace text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  round_row public.amc_service_rounds;
  contract_row public.amc_contracts;
  plan_row public.amc_service_plans;
  visit_row public.amc_visits;
  stop_input jsonb;
  stop_row public.amc_service_stops;
  attempt_row public.amc_service_attempts;
  saved_attempts jsonb := '[]'::jsonb;
  seen_stops uuid[] := ARRAY[]::uuid[];
  next_attempt integer;
BEGIN
  PERFORM private.amc_authorize(p_society_id, true);
  IF p_visit_date IS NULL
    OR p_visit_date > private.housekeeping_local_date(p_society_id)
    OR p_client_request_id IS NULL
    OR p_request_trace IS NULL
    OR char_length(p_request_trace) NOT BETWEEN 1 AND 128
    OR p_stops IS NULL
    OR pg_catalog.jsonb_typeof(p_stops) <> 'array'
    OR pg_catalog.jsonb_array_length(p_stops) NOT BETWEEN 1 AND 100
    OR p_summary IS NULL
    OR char_length(btrim(p_summary)) NOT BETWEEN 1 AND 2000
    OR p_technician IS NULL
    OR char_length(btrim(p_technician)) NOT BETWEEN 1 AND 120
  THEN
    RAISE EXCEPTION 'Check the shared service report and stop list.'
      USING ERRCODE = '22023';
  END IF;
  PERFORM private.amc_verify_file(p_society_id, p_document_path, NULL);
  SELECT * INTO round_row
  FROM public.amc_service_rounds
  WHERE society_id = p_society_id
    AND id = p_round_id
  FOR UPDATE;
  IF NOT FOUND OR round_row.superseded_at IS NOT NULL THEN
    RAISE EXCEPTION 'The service round is unavailable.'
      USING ERRCODE = '23505', HINT = 'invalid_state';
  END IF;
  SELECT * INTO plan_row
  FROM public.amc_service_plans
  WHERE society_id = p_society_id
    AND id = round_row.plan_id
  FOR SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'The service plan is unavailable.' USING ERRCODE = 'P0002';
  END IF;
  SELECT * INTO contract_row
  FROM public.amc_contracts
  WHERE society_id = p_society_id
    AND id = round_row.contract_id
  FOR SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Contract not found.' USING ERRCODE = 'P0002';
  END IF;
  SELECT * INTO visit_row
  FROM public.amc_visits
  WHERE society_id = p_society_id
    AND created_by = auth.uid()
    AND client_request_id = p_client_request_id;
  IF FOUND THEN
    IF visit_row.contract_id <> contract_row.id
      OR visit_row.visit_date <> p_visit_date
      OR visit_row.summary <> btrim(p_summary)
      OR visit_row.technician <> btrim(p_technician)
      OR visit_row.document_path IS DISTINCT FROM p_document_path
    THEN
      RAISE EXCEPTION 'Retry details changed.'
        USING ERRCODE = '23505', HINT = 'invalid_state';
    END IF;
    RETURN (
      SELECT pg_catalog.jsonb_build_object(
        'visit_id', visit_row.id,
        'round_id', p_round_id,
        'attempts', COALESCE(
          pg_catalog.jsonb_agg(
            pg_catalog.jsonb_build_object(
              'id', attempt.id,
              'stop_id', attempt.stop_id,
              'attempt_number', attempt.attempt_number,
              'work_state', attempt.work_state
            )
            ORDER BY attempt.id
          ),
          '[]'::jsonb
        )
      )
      FROM public.amc_service_attempts AS attempt
      WHERE attempt.society_id = p_society_id
        AND attempt.visit_id = visit_row.id
    );
  END IF;
  INSERT INTO public.amc_visits (
    society_id, contract_id, visit_date, summary, technician,
    document_path, created_by, updated_by, client_request_id
  )
  VALUES (
    p_society_id, contract_row.id, p_visit_date, btrim(p_summary),
    btrim(p_technician), p_document_path, auth.uid(), auth.uid(),
    p_client_request_id
  )
  RETURNING * INTO visit_row;
  FOR stop_input IN SELECT value FROM pg_catalog.jsonb_array_elements(p_stops)
  LOOP
    IF stop_input->>'stopId' IS NULL
      OR stop_input->>'stopId' !~ '^[0-9a-f-]{36}$'
      OR stop_input->>'workState' IS NULL
      OR stop_input->>'workState' NOT IN ('attempted', 'partial', 'completed')
      OR (
        stop_input->>'detail' IS NOT NULL
        AND char_length(btrim(stop_input->>'detail')) NOT BETWEEN 1 AND 500
      )
    THEN
      RAISE EXCEPTION 'Check the stop result and detail.'
        USING ERRCODE = '22023';
    END IF;
    IF (stop_input->>'stopId')::uuid = ANY(seen_stops) THEN
      RAISE EXCEPTION 'A visit can include each stop once.'
        USING ERRCODE = '22023';
    END IF;
    SELECT * INTO stop_row
    FROM public.amc_service_stops
    WHERE society_id = p_society_id
      AND id = (stop_input->>'stopId')::uuid
      AND round_id = p_round_id
    FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Choose only stops in this service round.'
        USING ERRCODE = '23505', HINT = 'invalid_state';
    END IF;
    SELECT COALESCE(max(attempt_number), 0) + 1 INTO next_attempt
    FROM public.amc_service_attempts
    WHERE society_id = p_society_id
      AND stop_id = stop_row.id;
    INSERT INTO public.amc_service_attempts (
      society_id, contract_id, round_id, stop_id, visit_id,
      attempt_number, work_state, detail, recorded_by
    )
    VALUES (
      p_society_id, contract_row.id, p_round_id, stop_row.id, visit_row.id,
      next_attempt, stop_input->>'workState',
      btrim(stop_input->>'detail'), auth.uid()
    )
    RETURNING * INTO attempt_row;
    saved_attempts := saved_attempts || pg_catalog.jsonb_build_object(
      'id', attempt_row.id,
      'stop_id', attempt_row.stop_id,
      'attempt_number', attempt_row.attempt_number,
      'work_state', attempt_row.work_state
    );
    seen_stops := array_append(seen_stops, stop_row.id);
  END LOOP;
  INSERT INTO public.audit_logs (
    society_id, actor_id, actor_role, action, entity_type, entity_id,
    "after", request_id
  )
  VALUES (
    p_society_id, auth.uid(), 'admin', 'amc.service_report',
    'amc_visit', visit_row.id::text,
    pg_catalog.jsonb_build_object(
      'round_id', p_round_id,
      'stop_count', jsonb_array_length(saved_attempts)
    ),
    p_request_trace
  );
  RETURN pg_catalog.jsonb_build_object(
    'visit_id', visit_row.id,
    'round_id', p_round_id,
    'attempts', saved_attempts
  );
END;
$$;

REVOKE ALL ON FUNCTION public.amc_service_visit_record(
  uuid, uuid, date, text, text, text, jsonb, uuid, text
) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.amc_service_visit_record(
  uuid, uuid, date, text, text, text, jsonb, uuid, text
) TO authenticated;
