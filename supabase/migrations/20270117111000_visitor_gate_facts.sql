-- Capture Visitor request, decision and physical movement facts atomically.

CREATE FUNCTION private.visitor_gate_activity_capture()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    PERFORM private.gate_activity_record(
      NEW.society_id, NEW.unit_id, 'visitor', NEW.id, 'request',
      'request', 'pending', NEW.created_at, NEW.created_by, NULL,
      NEW.handled_by_guard_id, NEW.client_request_id::text
    );
  END IF;
  IF NEW.decided_at IS NOT NULL
    AND (TG_OP = 'INSERT' OR OLD.decided_at IS DISTINCT FROM NEW.decided_at)
  THEN
    PERFORM private.gate_activity_record(
      NEW.society_id, NEW.unit_id, 'visitor', NEW.id, 'decision',
      'decision',
      CASE NEW.status
        WHEN 'denied' THEN 'denied'
        WHEN 'expired' THEN 'expired'
        ELSE 'approved'
      END,
      NEW.decided_at, NEW.decided_by, NEW.decided_by,
      NEW.handled_by_guard_id, NEW.id::text || ':decision'
    );
  END IF;
  IF NEW.status = 'expired'
    AND NEW.decided_at IS NULL
    AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM NEW.status)
  THEN
    PERFORM private.gate_activity_record(
      NEW.society_id, NEW.unit_id, 'visitor', NEW.id, 'decision',
      'timeout', 'expired', NEW.updated_at, NEW.decided_by, NULL,
      NEW.handled_by_guard_id, NEW.id::text || ':timeout'
    );
  END IF;
  IF NEW.checked_in_at IS NOT NULL
    AND (TG_OP = 'INSERT' OR OLD.checked_in_at IS DISTINCT FROM NEW.checked_in_at)
  THEN
    PERFORM private.gate_activity_record(
      NEW.society_id, NEW.unit_id, 'visitor', NEW.id, 'entry',
      'entered', 'entered', NEW.checked_in_at, NEW.created_by, NULL,
      NEW.handled_by_guard_id, NEW.id::text || ':entry'
    );
  END IF;
  IF NEW.checked_out_at IS NOT NULL
    AND (TG_OP = 'INSERT' OR OLD.checked_out_at IS DISTINCT FROM NEW.checked_out_at)
  THEN
    PERFORM private.gate_activity_record(
      NEW.society_id, NEW.unit_id, 'visitor', NEW.id, 'exit',
      'exited', 'exited', NEW.checked_out_at, NEW.updated_by, NULL,
      NEW.checked_out_by_guard_id, NEW.id::text || ':exit'
    );
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION private.visitor_gate_activity_capture()
  FROM PUBLIC, anon, authenticated, service_role;

CREATE TRIGGER visitor_entries_gate_activity
  AFTER INSERT OR UPDATE OF
    status, decided_at, checked_in_at, checked_out_at
  ON public.visitor_entries
  FOR EACH ROW EXECUTE FUNCTION private.visitor_gate_activity_capture();
