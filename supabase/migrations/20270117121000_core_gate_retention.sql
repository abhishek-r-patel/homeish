-- Expire shared ranges and remove ordinary gate detail after one year.

CREATE FUNCTION private.gate_activity_preserve_mutation()
RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF TG_OP = 'UPDATE'
    OR current_setting('app.gate_activity_retention', true) IS DISTINCT FROM 'on'
  THEN
    RAISE EXCEPTION 'Gate activity facts are append-only.' USING ERRCODE = '42501';
  END IF;
  RETURN OLD;
END;
$$;
REVOKE ALL ON FUNCTION private.gate_activity_preserve_mutation()
  FROM PUBLIC, anon, authenticated, service_role;

DROP TRIGGER gate_activity_no_change ON public.gate_activity_events;
CREATE TRIGGER gate_activity_no_change
  BEFORE UPDATE OR DELETE ON public.gate_activity_events
  FOR EACH ROW EXECUTE FUNCTION private.gate_activity_preserve_mutation();

CREATE FUNCTION private.gate_correction_retention_mutation()
RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF current_setting('app.gate_activity_retention', true) IS DISTINCT FROM 'on' THEN
    RAISE EXCEPTION 'Gate corrections are append-only.' USING ERRCODE = '42501';
  END IF;
  RETURN OLD;
END;
$$;
REVOKE ALL ON FUNCTION private.gate_correction_retention_mutation()
  FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER gate_correction_no_delete
  BEFORE DELETE ON public.gate_activity_corrections
  FOR EACH ROW EXECUTE FUNCTION private.gate_correction_retention_mutation();

CREATE FUNCTION public.gate_activity_retention_run(
  p_today date,
  p_request_id text
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  expired_shares integer := 0;
  removed_corrections integer := 0;
  removed_events integer := 0;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'Service role is required.' USING ERRCODE = '42501';
  END IF;
  UPDATE public.gate_activity_shares
  SET status = 'expired', revoked_at = clock_timestamp(), version = version + 1
  WHERE status = 'active' AND ends_on < p_today;
  GET DIAGNOSTICS expired_shares = ROW_COUNT;
  PERFORM set_config('app.gate_activity_retention', 'on', true);
  DELETE FROM public.gate_activity_corrections
  WHERE status <> 'pending' AND resolved_at < p_today - interval '1 year';
  GET DIAGNOSTICS removed_corrections = ROW_COUNT;
  DELETE FROM public.gate_activity_events
  WHERE occurred_at < p_today - interval '1 year'
    AND NOT EXISTS (
      SELECT 1
      FROM public.gate_activity_corrections AS correction
      WHERE correction.event_id = gate_activity_events.id
        AND correction.status = 'pending'
    );
  GET DIAGNOSTICS removed_events = ROW_COUNT;
  RETURN jsonb_build_object(
    'expiredShares', expired_shares,
    'removedCorrections', removed_corrections,
    'removedEvents', removed_events
  );
END;
$$;
REVOKE ALL ON FUNCTION public.gate_activity_retention_run(date, text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.gate_activity_retention_run(date, text)
  TO service_role;
