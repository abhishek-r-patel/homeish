-- Advance occurrences, expire unused visits and purge private trip detail.

CREATE FUNCTION public.away_daily_run(
  p_period_key date,
  p_request_id text
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  activated integer := 0;
  ended integer := 0;
  expired_visits integer := 0;
  expired_requests integer := 0;
  removed integer := 0;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'Service role is required.' USING ERRCODE = '42501';
  END IF;
  UPDATE public.away_periods
  SET status = 'active', version = version + 1
  WHERE status = 'scheduled'
    AND starts_at <= clock_timestamp()
    AND ends_at > clock_timestamp();
  GET DIAGNOSTICS activated = ROW_COUNT;
  UPDATE public.away_periods
  SET status = 'ended', version = version + 1
  WHERE status IN ('scheduled', 'active')
    AND ends_at <= clock_timestamp();
  GET DIAGNOSTICS ended = ROW_COUNT;
  UPDATE public.away_visits
  SET status = 'expired', version = version + 1
  WHERE status IN ('pending', 'accepted')
    AND ends_at < clock_timestamp();
  GET DIAGNOSTICS expired_visits = ROW_COUNT;
  UPDATE public.away_helper_requests
  SET status = 'expired'
  WHERE status = 'pending' AND expires_at <= clock_timestamp();
  GET DIAGNOSTICS expired_requests = ROW_COUNT;
  PERFORM set_config('app.away_retention', 'on', true);
  DELETE FROM public.away_visits
  WHERE status IN ('declined', 'expired', 'revoked', 'consumed')
    AND created_at < p_period_key - interval '30 days';
  GET DIAGNOSTICS removed = ROW_COUNT;
  UPDATE public.away_invitations
  SET status = 'expired'
  WHERE status = 'invited' AND expires_at <= clock_timestamp();
  RETURN jsonb_build_object(
    'activated', activated,
    'ended', ended,
    'expiredVisits', expired_visits,
    'expiredRequests', expired_requests,
    'removedVisits', removed
  );
END;
$$;
REVOKE ALL ON FUNCTION public.away_daily_run(date, text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.away_daily_run(date, text) TO service_role;
