-- Keep parcels at a verified desk and require food/grocery replies during Away.

CREATE FUNCTION private.delivery_away_decision_check()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  is_away boolean;
BEGIN
  SELECT EXISTS (
    SELECT 1
    FROM public.away_periods AS period
    WHERE period.society_id = NEW.society_id
      AND period.unit_id = NEW.unit_id
      AND period.status IN ('scheduled', 'active')
      AND clock_timestamp() >= period.starts_at
      AND clock_timestamp() < period.ends_at
  ) INTO is_away;
  IF is_away
    AND NEW.status IS DISTINCT FROM OLD.status
    AND NEW.delivery_type IN ('parcel', 'other')
    AND NEW.status = 'allowed'
  THEN
    RAISE EXCEPTION 'During Away, parcels and Other require verified desk receipt.'
      USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION private.delivery_away_decision_check()
  FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER delivery_away_decision
  BEFORE UPDATE OF status ON public.delivery_entries
  FOR EACH ROW EXECUTE FUNCTION private.delivery_away_decision_check();
