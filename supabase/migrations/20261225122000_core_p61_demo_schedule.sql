-- Developer-controlled P61 demo reset schedule and once-per-day scheduler claim.
CREATE TABLE private.demo_reset_runs (
  run_date date PRIMARY KEY,
  request_trace text NOT NULL,
  started_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  finished_at timestamptz,
  result text,
  CONSTRAINT demo_reset_runs_trace_check
    CHECK (char_length(request_trace) BETWEEN 1 AND 120),
  CONSTRAINT demo_reset_runs_result_check
    CHECK (
      result IS NULL
      OR result IN ('succeeded', 'failed', 'stopped')
    )
);

ALTER TABLE private.demo_reset_runs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE private.demo_reset_runs
  FROM PUBLIC, anon, authenticated, service_role;

CREATE TABLE private.demo_reset_lock (
  id boolean PRIMARY KEY DEFAULT true,
  request_trace text NOT NULL,
  started_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CONSTRAINT demo_reset_lock_singleton_check CHECK (id),
  CONSTRAINT demo_reset_lock_trace_check
    CHECK (char_length(request_trace) BETWEEN 1 AND 120)
);

ALTER TABLE private.demo_reset_lock ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE private.demo_reset_lock
  FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION public.demo_reset_lock_acquire(p_request_trace text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'Demo reset lock requires service role.'
      USING ERRCODE = '42501';
  END IF;
  IF p_request_trace IS NULL
    OR char_length(p_request_trace) NOT BETWEEN 1 AND 120
  THEN
    RAISE EXCEPTION 'A reset trace is required.' USING ERRCODE = '22023';
  END IF;

  DELETE FROM private.demo_reset_lock
  WHERE started_at < clock_timestamp() - interval '15 minutes';
  INSERT INTO private.demo_reset_lock (id, request_trace)
  VALUES (true, p_request_trace)
  ON CONFLICT DO NOTHING;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'A demo reset is already running.'
      USING ERRCODE = '55000';
  END IF;
END;
$$;

CREATE FUNCTION public.demo_reset_lock_release(p_request_trace text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'Demo reset lock requires service role.'
      USING ERRCODE = '42501';
  END IF;
  DELETE FROM private.demo_reset_lock
  WHERE request_trace = p_request_trace;
END;
$$;

REVOKE ALL ON FUNCTION public.demo_reset_lock_acquire(text)
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.demo_reset_lock_release(text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.demo_reset_lock_acquire(text)
  TO service_role;
GRANT EXECUTE ON FUNCTION public.demo_reset_lock_release(text)
  TO service_role;

CREATE FUNCTION public.developer_demo_settings_get()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT private.is_developer() THEN
    RAISE EXCEPTION 'Developer access is required.' USING ERRCODE = '42501';
  END IF;
  RETURN (
    SELECT pg_catalog.jsonb_build_object(
      'scheduleEnabled', settings.schedule_enabled,
      'scheduleWeekdays', settings.schedule_weekdays,
      'lastRunAt', settings.last_run_at,
      'lastRunResult', settings.last_run_result,
      'lastRunMessage', settings.last_run_message
    )
    FROM public.demo_settings AS settings
    WHERE settings.id
  );
END;
$$;

CREATE FUNCTION public.developer_demo_settings_save(
  p_schedule_enabled boolean,
  p_schedule_weekdays smallint[],
  p_request_trace text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  before_row public.demo_settings;
  after_row public.demo_settings;
BEGIN
  IF NOT private.is_developer() THEN
    RAISE EXCEPTION 'Developer access is required.' USING ERRCODE = '42501';
  END IF;
  IF NOT private.valid_demo_schedule_weekdays(p_schedule_weekdays)
    OR p_request_trace IS NULL
    OR char_length(p_request_trace) NOT BETWEEN 1 AND 120
  THEN
    RAISE EXCEPTION 'Choose one to seven unique weekdays.'
      USING ERRCODE = '22023';
  END IF;

  SELECT * INTO before_row
  FROM public.demo_settings
  WHERE id
  FOR UPDATE;
  UPDATE public.demo_settings
  SET schedule_enabled = p_schedule_enabled,
      schedule_weekdays = p_schedule_weekdays
  WHERE id
  RETURNING * INTO after_row;

  INSERT INTO public.audit_logs (
    actor_id,
    action,
    entity_type,
    entity_id,
    "before",
    "after",
    request_id
  )
  VALUES (
    (SELECT auth.uid()),
    'developer.demo.schedule_save',
    'demo_settings',
    'singleton',
    pg_catalog.jsonb_build_object(
      'scheduleEnabled', before_row.schedule_enabled,
      'scheduleWeekdays', before_row.schedule_weekdays
    ),
    pg_catalog.jsonb_build_object(
      'scheduleEnabled', after_row.schedule_enabled,
      'scheduleWeekdays', after_row.schedule_weekdays
    ),
    p_request_trace
  );
  RETURN pg_catalog.jsonb_build_object(
    'scheduleEnabled', after_row.schedule_enabled,
    'scheduleWeekdays', after_row.schedule_weekdays
  );
END;
$$;

CREATE FUNCTION public.demo_scheduled_reset_claim(
  p_run_date date,
  p_request_trace text
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  settings public.demo_settings;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'Demo scheduler claim requires service role.'
      USING ERRCODE = '42501';
  END IF;
  IF p_run_date IS NULL
    OR p_run_date <> (
      pg_catalog.clock_timestamp() AT TIME ZONE 'Asia/Kolkata'
    )::date
    OR p_request_trace IS NULL
    OR char_length(p_request_trace) NOT BETWEEN 1 AND 120
  THEN
    RAISE EXCEPTION 'The scheduler date must be the current India date.'
      USING ERRCODE = '22023';
  END IF;
  SELECT * INTO settings FROM public.demo_settings WHERE id;
  IF NOT settings.schedule_enabled
    OR extract(isodow FROM p_run_date)::integer
      <> ALL(settings.schedule_weekdays)
  THEN
    RETURN false;
  END IF;

  INSERT INTO private.demo_reset_runs (run_date, request_trace)
  VALUES (p_run_date, p_request_trace)
  ON CONFLICT DO NOTHING;
  RETURN FOUND;
END;
$$;

CREATE FUNCTION public.demo_reset_record_result(
  p_run_date date,
  p_result text,
  p_message text,
  p_request_trace text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'Demo reset result requires service role.'
      USING ERRCODE = '42501';
  END IF;
  IF p_result NOT IN ('succeeded', 'failed', 'stopped')
    OR p_run_date IS NULL
    OR p_message IS NULL
    OR char_length(p_message) NOT BETWEEN 1 AND 500
    OR p_request_trace IS NULL
    OR char_length(p_request_trace) NOT BETWEEN 1 AND 120
  THEN
    RAISE EXCEPTION 'The demo reset result is invalid.'
      USING ERRCODE = '22023';
  END IF;

  UPDATE public.demo_settings
  SET last_run_at = clock_timestamp(),
      last_run_result = p_result,
      last_run_message = p_message
  WHERE id;
  UPDATE private.demo_reset_runs
  SET finished_at = clock_timestamp(),
      result = p_result
  WHERE run_date = p_run_date
    AND request_trace = p_request_trace;
  INSERT INTO public.audit_logs (
    action,
    entity_type,
    entity_id,
    "after",
    request_id
  )
  VALUES (
    'demo.reset.result',
    'demo_settings',
    'singleton',
    pg_catalog.jsonb_build_object(
      'result', p_result,
      'runDate', p_run_date,
      'message', p_message
    ),
    p_request_trace
  );
END;
$$;

REVOKE ALL ON FUNCTION public.developer_demo_settings_get()
  FROM PUBLIC, anon, service_role;
REVOKE ALL ON FUNCTION public.developer_demo_settings_save(boolean, smallint[], text)
  FROM PUBLIC, anon, service_role;
REVOKE ALL ON FUNCTION public.demo_scheduled_reset_claim(date, text)
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.demo_reset_record_result(date, text, text, text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.developer_demo_settings_get()
  TO authenticated;
GRANT EXECUTE ON FUNCTION public.developer_demo_settings_save(
  boolean, smallint[], text
) TO authenticated;
GRANT EXECUTE ON FUNCTION public.demo_scheduled_reset_claim(date, text)
  TO service_role;
GRANT EXECUTE ON FUNCTION public.demo_reset_record_result(date, text, text, text)
  TO service_role;
