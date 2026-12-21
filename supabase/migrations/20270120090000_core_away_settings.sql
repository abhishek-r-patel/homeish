-- Add one off-by-default Away control per society.

CREATE TABLE public.away_settings (
  society_id uuid PRIMARY KEY REFERENCES public.societies (id) ON DELETE RESTRICT,
  enabled boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_by uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  request_id text NOT NULL CHECK (char_length(request_id) BETWEEN 1 AND 128)
);
ALTER TABLE public.away_settings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.away_settings
  FROM PUBLIC, anon, authenticated, service_role;
CREATE POLICY away_settings_private
  ON public.away_settings FOR ALL TO authenticated USING (false) WITH CHECK (false);

CREATE FUNCTION public.away_settings_get(
  p_society_id uuid
) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT jsonb_build_object(
    'enabled', COALESCE(setting.enabled, false),
    'version', COALESCE(setting.version, 0)
  )
  FROM (SELECT 1) AS fallback
  LEFT JOIN public.away_settings AS setting
    ON setting.society_id = p_society_id
  WHERE private.has_role(
    p_society_id, ARRAY['admin', 'resident']::text[]
  );
$$;
REVOKE ALL ON FUNCTION public.away_settings_get(uuid)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.away_settings_get(uuid) TO authenticated;

CREATE FUNCTION public.away_settings_set(
  p_society_id uuid,
  p_enabled boolean,
  p_expected_version integer,
  p_request_id text
) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  result_version integer;
BEGIN
  PERFORM private.require_active_society_admin(p_society_id);
  IF NOT p_enabled AND EXISTS (
    SELECT 1
    FROM public.away_periods AS period
    WHERE period.society_id = p_society_id
      AND period.status IN ('scheduled', 'active')
      AND period.ends_at > clock_timestamp()
  ) THEN
    RAISE EXCEPTION 'Finish or cancel active and scheduled Away periods first.'
      USING ERRCODE = '23514';
  END IF;
  INSERT INTO public.away_settings (
    society_id, enabled, updated_by, request_id, version
  ) VALUES (p_society_id, p_enabled, auth.uid(), p_request_id, 1)
  ON CONFLICT (society_id) DO UPDATE SET
    enabled = EXCLUDED.enabled,
    updated_at = clock_timestamp(),
    updated_by = auth.uid(),
    version = away_settings.version + 1,
    request_id = EXCLUDED.request_id
  WHERE away_settings.version = p_expected_version
  RETURNING version INTO result_version;
  IF result_version IS NULL THEN
    RAISE EXCEPTION 'Away settings changed. Refresh before saving.'
      USING ERRCODE = '40001';
  END IF;
  RETURN result_version;
END;
$$;
REVOKE ALL ON FUNCTION public.away_settings_set(
  uuid, boolean, integer, text
) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.away_settings_set(
  uuid, boolean, integer, text
) TO authenticated;
