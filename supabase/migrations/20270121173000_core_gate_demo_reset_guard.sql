CREATE OR REPLACE FUNCTION private.gate_activity_preserve_mutation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    RAISE EXCEPTION 'Gate activity facts are append-only.'
      USING ERRCODE = '42501';
  END IF;
  IF current_setting('app.gate_activity_retention', true) = 'on'
    OR private.demo_reset_delete_allowed(OLD.society_id)
  THEN
    RETURN OLD;
  END IF;
  RAISE EXCEPTION 'Gate activity facts are append-only.'
    USING ERRCODE = '42501';
END;
$$;
REVOKE ALL ON FUNCTION private.gate_activity_preserve_mutation()
  FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION private.gate_correction_retention_mutation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF current_setting('app.gate_activity_retention', true) = 'on'
    OR private.demo_reset_delete_allowed(OLD.society_id)
  THEN
    RETURN OLD;
  END IF;
  RAISE EXCEPTION 'Gate corrections are append-only.'
    USING ERRCODE = '42501';
END;
$$;
REVOKE ALL ON FUNCTION private.gate_correction_retention_mutation()
  FROM PUBLIC, anon, authenticated, service_role;