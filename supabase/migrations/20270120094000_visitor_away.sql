-- Enforce a linked accepted visit before visitor admission during Away.

CREATE FUNCTION private.visitor_away_admission_check()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF OLD.checked_in_at IS NULL AND NEW.checked_in_at IS NOT NULL
    AND EXISTS (
      SELECT 1
      FROM public.away_periods AS period
      WHERE period.society_id = NEW.society_id
        AND period.unit_id = NEW.unit_id
        AND period.status IN ('scheduled', 'active')
        AND NEW.checked_in_at >= period.starts_at
        AND NEW.checked_in_at < period.ends_at
    )
    AND NOT EXISTS (
      SELECT 1
      FROM public.away_visits AS visit
      WHERE visit.society_id = NEW.society_id
        AND visit.unit_id = NEW.unit_id
        AND visit.visit_kind = 'outside'
        AND visit.preapproval_id = NEW.pre_approval_id
        AND visit.status = 'accepted'
        AND NEW.checked_in_at >= visit.starts_at
        AND NEW.checked_in_at <= visit.ends_at
    )
  THEN
    RAISE EXCEPTION 'Away blocks this visitor unless the linked outside visit is accepted.'
      USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION private.visitor_away_admission_check()
  FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER visitor_away_admission
  BEFORE UPDATE OF checked_in_at ON public.visitor_entries
  FOR EACH ROW
  WHEN (OLD.checked_in_at IS NULL AND NEW.checked_in_at IS NOT NULL)
  EXECUTE FUNCTION private.visitor_away_admission_check();
