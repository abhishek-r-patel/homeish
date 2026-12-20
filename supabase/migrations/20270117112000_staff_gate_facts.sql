-- Capture actual staff check-in and check-out facts atomically.

CREATE FUNCTION private.staff_gate_activity_capture()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    PERFORM private.gate_activity_record(
      NEW.society_id, NEW.unit_id, 'staff', NEW.id, 'entry',
      'entered', 'entered', NEW.checked_in_at, NEW.checked_in_by, NULL,
      NEW.check_in_guard_id, NEW.id::text || ':entry'
    );
  END IF;
  IF NEW.checked_out_at IS NOT NULL
    AND (TG_OP = 'INSERT' OR OLD.checked_out_at IS DISTINCT FROM NEW.checked_out_at)
  THEN
    PERFORM private.gate_activity_record(
      NEW.society_id, NEW.unit_id,
      CASE WHEN EXISTS (
        SELECT 1
        FROM public.staff_visit_audiences AS audience
        WHERE audience.society_id = NEW.society_id
          AND audience.attendance_id = NEW.id
      ) THEN 'helper' ELSE 'staff' END,
      NEW.id, 'exit',
      'exited', 'exited', NEW.checked_out_at, NEW.checked_out_by, NULL,
      NEW.check_out_guard_id, NEW.id::text || ':exit'
    );
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION private.staff_gate_activity_capture()
  FROM PUBLIC, anon, authenticated, service_role;

CREATE TRIGGER staff_attendance_gate_activity
  AFTER INSERT OR UPDATE OF checked_out_at
  ON public.staff_attendance
  FOR EACH ROW EXECUTE FUNCTION private.staff_gate_activity_capture();

CREATE FUNCTION private.staff_helper_gate_activity_capture()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  attendance public.staff_attendance;
BEGIN
  SELECT * INTO attendance
  FROM public.staff_attendance
  WHERE society_id = NEW.society_id AND id = NEW.attendance_id;
  PERFORM private.gate_activity_record(
    attendance.society_id, attendance.unit_id, 'helper', attendance.id,
    'entry', 'entered', 'entered', attendance.checked_in_at,
    attendance.checked_in_by, NULL, attendance.check_in_guard_id,
    attendance.id::text || ':helper-entry'
  );
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION private.staff_helper_gate_activity_capture()
  FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER staff_helper_gate_activity
  AFTER INSERT ON public.staff_visit_audiences
  FOR EACH ROW EXECUTE FUNCTION private.staff_helper_gate_activity_capture();
