-- Capture Delivery request, decision, receipt and collection facts atomically.

CREATE FUNCTION private.delivery_gate_activity_capture()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    PERFORM private.gate_activity_record(
      NEW.society_id, NEW.unit_id, 'delivery', NEW.id, 'request',
      'request', 'pending', NEW.created_at, NEW.created_by, NULL,
      NEW.handled_by_guard_id, NEW.client_request_id::text
    );
  END IF;
  IF NEW.decided_at IS NOT NULL
    AND (TG_OP = 'INSERT' OR OLD.decided_at IS DISTINCT FROM NEW.decided_at)
  THEN
    PERFORM private.gate_activity_record(
      NEW.society_id, NEW.unit_id, 'delivery', NEW.id, 'decision',
      'decision',
      CASE NEW.status
        WHEN 'denied' THEN 'denied'
        WHEN 'left_at_gate' THEN 'left_at_gate'
        WHEN 'closed' THEN 'refused'
        ELSE 'approved'
      END,
      NEW.decided_at, NEW.decided_by, NEW.decided_by,
      NEW.handled_by_guard_id, NEW.id::text || ':decision'
    );
  END IF;
  IF NEW.received_at IS NOT NULL
    AND (TG_OP = 'INSERT' OR OLD.received_at IS DISTINCT FROM NEW.received_at)
  THEN
    PERFORM private.gate_activity_record(
      NEW.society_id, NEW.unit_id, 'delivery', NEW.id, 'received',
      'received', 'received', NEW.received_at, NEW.updated_by, NULL,
      NEW.handled_by_guard_id, NEW.id::text || ':received'
    );
  END IF;
  IF NEW.collected_at IS NOT NULL
    AND (TG_OP = 'INSERT' OR OLD.collected_at IS DISTINCT FROM NEW.collected_at)
  THEN
    PERFORM private.gate_activity_record(
      NEW.society_id, NEW.unit_id, 'delivery', NEW.id, 'collection',
      'collected', 'collected', NEW.collected_at, NEW.collected_by, NULL,
      NEW.handled_by_guard_id, NEW.id::text || ':collection'
    );
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION private.delivery_gate_activity_capture()
  FROM PUBLIC, anon, authenticated, service_role;

CREATE TRIGGER delivery_entries_gate_activity
  AFTER INSERT OR UPDATE OF
    status, decided_at, received_at, collected_at
  ON public.delivery_entries
  FOR EACH ROW EXECUTE FUNCTION private.delivery_gate_activity_capture();
