-- Preserve the demo reset exception while allowing only the P67 seed repair insert.
CREATE OR REPLACE FUNCTION private.meeting_invited_guard()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  parent_status text;
BEGIN
  IF TG_OP = 'DELETE'
    AND private.demo_reset_delete_allowed(OLD.society_id)
  THEN
    RETURN OLD;
  END IF;
  IF TG_OP = 'INSERT'
    AND pg_catalog.current_setting('homeish.demo_repair', true) = 'on'
    AND EXISTS (
      SELECT 1
      FROM public.societies AS society
      WHERE society.id = NEW.society_id
        AND society.is_demo
        AND society.slug = 'green-meadows'
    )
  THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'UPDATE' THEN
    RAISE EXCEPTION 'Invitee snapshots cannot be changed.'
      USING ERRCODE = '55000';
  END IF;
  SELECT status INTO parent_status
  FROM public.meetings
  WHERE society_id = CASE
      WHEN TG_OP = 'DELETE' THEN OLD.society_id
      ELSE NEW.society_id
    END
    AND id = CASE
      WHEN TG_OP = 'DELETE' THEN OLD.meeting_id
      ELSE NEW.meeting_id
    END;
  IF parent_status IS DISTINCT FROM 'scheduled' THEN
    RAISE EXCEPTION 'Meeting invitees are frozen.'
      USING ERRCODE = '55000';
  END IF;
  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END;
$$;
