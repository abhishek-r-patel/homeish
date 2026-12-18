-- Enforce the local P70 cutover boundary and preserve legacy closed history.
CREATE OR REPLACE FUNCTION private.delivery_disable_guard()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  blocking jsonb;
BEGIN
  IF NEW.module_key <> 'delivery' OR NEW.enabled IS NOT FALSE
     OR OLD.enabled IS FALSE THEN
    RETURN NEW;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.delivery_custody_cutovers
    WHERE society_id = NEW.society_id
  ) THEN
    RETURN NEW;
  END IF;
  SELECT jsonb_build_object(
    'instructions', count(*) FILTER (
      WHERE status IN ('pending_response', 'desk_requested')
    ),
    'stock', count(*) FILTER (WHERE status = 'left_at_gate'),
    'counts', (
      SELECT count(*) FROM public.delivery_counts
      WHERE society_id = NEW.society_id AND state = 'open'
    ),
    'cases', (
      SELECT count(*) FROM public.delivery_cases
      WHERE society_id = NEW.society_id AND state <> 'resolved'
    )
  ) INTO blocking
  FROM public.delivery_entries
  WHERE society_id = NEW.society_id AND custody_format_version = 1;
  IF EXISTS (
    SELECT 1 FROM jsonb_each_text(blocking) WHERE value::integer > 0
  ) THEN
    RAISE EXCEPTION 'Delivery stock and open cases must be cleared first.'
      USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION private.delivery_disable_guard()
  FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER delivery_module_disable_guard
  BEFORE UPDATE OF enabled ON public.module_configs
  FOR EACH ROW EXECUTE FUNCTION private.delivery_disable_guard();

CREATE OR REPLACE FUNCTION public.delivery_mark_collected_resident(
  p_entry_id uuid,
  p_request_id text
)
RETURNS public.delivery_entries
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM public.delivery_entries
    WHERE id = p_entry_id AND custody_format_version = 1
  ) THEN
    RAISE EXCEPTION 'Use the verified guard pickup flow.' USING ERRCODE = '42501';
  END IF;
  RETURN private.delivery_mark_collected(
    auth.uid(), p_entry_id, NULL, p_request_id
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.delivery_mark_collected_guard(
  p_actor_id uuid,
  p_entry_id uuid,
  p_guard_id uuid,
  p_request_id text
)
RETURNS public.delivery_entries
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM public.delivery_entries
    WHERE id = p_entry_id AND custody_format_version = 1
  ) THEN
    RAISE EXCEPTION 'Use the numbered pickup confirmation flow.'
      USING ERRCODE = '42501';
  END IF;
  RETURN private.delivery_mark_collected(
    p_actor_id, p_entry_id, p_guard_id, p_request_id
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.delivery_custody_settings_update(
  p_society_id uuid,
  p_settings jsonb,
  p_request_id text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  before_settings jsonb;
  after_settings jsonb;
BEGIN
  IF NOT private.has_role(p_society_id, ARRAY['admin']::text[])
     OR NOT private.society_writable(p_society_id)
     OR p_settings IS NULL OR jsonb_typeof(p_settings) <> 'object'
     OR EXISTS (
       SELECT 1 FROM jsonb_object_keys(p_settings) AS item(key)
       WHERE item.key NOT IN (
         'multiple_desks_enabled', 'later_damage_photo_enabled'
       )
     )
     OR EXISTS (
       SELECT 1 FROM jsonb_each(p_settings) AS item(key, value)
       WHERE jsonb_typeof(item.value) <> 'boolean'
     ) THEN
    RAISE EXCEPTION 'Delivery custody settings are invalid.'
      USING ERRCODE = '22023';
  END IF;
  SELECT settings INTO before_settings
  FROM public.module_configs
  WHERE society_id = p_society_id AND module_key = 'delivery'
  FOR UPDATE;
  UPDATE public.module_configs
  SET settings = jsonb_build_object(
        'multiple_desks_enabled', false,
        'later_damage_photo_enabled', false
      ) || COALESCE(settings, '{}'::jsonb) || p_settings,
      updated_by = auth.uid()
  WHERE society_id = p_society_id AND module_key = 'delivery'
  RETURNING settings INTO after_settings;
  IF p_settings->>'multiple_desks_enabled' = 'false' AND EXISTS (
    SELECT 1 FROM public.delivery_desks
    WHERE society_id = p_society_id AND archived_at IS NULL
      AND name <> 'Main Gate'
  ) THEN
    RAISE EXCEPTION 'Archive secondary desks before returning to one desk.'
      USING ERRCODE = '23514';
  END IF;
  INSERT INTO public.audit_logs (
    society_id, actor_id, actor_role, action, entity_type, entity_id,
    "before", "after", request_id
  ) VALUES (
    p_society_id, auth.uid(), 'admin', 'delivery.settings.update',
    'module_config', p_society_id, before_settings, after_settings,
    p_request_id
  );
  RETURN after_settings;
END;
$$;

CREATE OR REPLACE FUNCTION private.delivery_purge_private_history()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  UPDATE public.delivery_entries
  SET collector_name = NULL, collected_choice = NULL
  WHERE collected_at < now() - interval '1 year';
  UPDATE public.delivery_cases
  SET summary = NULL, findings = NULL, return_reference = NULL,
      contact_attempts = '[]'::jsonb
  WHERE resolved_at < now() - interval '1 year';
  DELETE FROM public.delivery_pickup_checks
  WHERE created_at < now() - interval '7 days';
END;
$$;
REVOKE ALL ON FUNCTION private.delivery_purge_private_history()
  FROM PUBLIC, anon, authenticated, service_role;
CREATE OR REPLACE FUNCTION public.delivery_retention_run(p_today date)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF p_today IS NULL THEN
    RAISE EXCEPTION 'A retention date is required.' USING ERRCODE = '22023';
  END IF;
  PERFORM private.delivery_purge_private_history();
  RETURN jsonb_build_object('purged', true);
END;
$$;
REVOKE ALL ON FUNCTION public.delivery_retention_run(date)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.delivery_retention_run(date) TO service_role;
REVOKE ALL ON FUNCTION public.delivery_custody_settings_update(uuid, jsonb, text)
  FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.delivery_custody_settings_update(uuid, jsonb, text)
  TO authenticated;
