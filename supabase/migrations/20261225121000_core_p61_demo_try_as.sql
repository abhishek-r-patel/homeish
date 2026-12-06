-- Protect demo accounts and resolve the six reserved Try-as roles.
CREATE FUNCTION private.guard_demo_membership_leave()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  target_society_id uuid := CASE
    WHEN TG_OP = 'DELETE' THEN OLD.society_id
    ELSE NEW.society_id
  END;
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM public.societies AS society
    WHERE society.id = target_society_id
      AND society.is_demo
  ) THEN
    RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
  END IF;

  IF TG_OP = 'DELETE' THEN
    IF private.demo_reset_delete_allowed(OLD.society_id) THEN
      RETURN OLD;
    END IF;
    RAISE EXCEPTION 'Demo memberships cannot be deleted outside a reset.'
      USING ERRCODE = '42501';
  END IF;

  IF NEW.status = 'deactivated' AND OLD.status IS DISTINCT FROM NEW.status THEN
    RAISE EXCEPTION 'Demo accounts cannot leave a demo society.'
      USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION private.guard_demo_membership_leave()
  FROM PUBLIC, anon, authenticated, service_role;

CREATE TRIGGER memberships_guard_demo_leave
  BEFORE UPDATE OR DELETE ON public.memberships
  FOR EACH ROW EXECUTE FUNCTION private.guard_demo_membership_leave();

CREATE FUNCTION private.guard_demo_auth_delete()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF OLD.email ~* '@demo[.]homeish[.]invalid$'
    AND NOT private.demo_operation_active('reset')
  THEN
    RAISE EXCEPTION 'Demo accounts can be deleted only by a demo reset.'
      USING ERRCODE = '42501';
  END IF;
  RETURN OLD;
END;
$$;

REVOKE ALL ON FUNCTION private.guard_demo_auth_delete()
  FROM PUBLIC, anon, authenticated, service_role;

CREATE TRIGGER auth_users_guard_demo_delete
  BEFORE DELETE ON auth.users
  FOR EACH ROW EXECUTE FUNCTION private.guard_demo_auth_delete();

CREATE FUNCTION public.demo_try_as_account(
  p_role text,
  p_society_slug text,
  p_request_trace text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  account_email text;
  account_result record;
  destination text;
  required_role text;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'Demo sign-in requires the privileged boundary.'
      USING ERRCODE = '42501';
  END IF;
  IF p_role NOT IN (
    'admin',
    'committee',
    'resident_owner',
    'tenant',
    'guard',
    'housekeeping_supervisor'
  ) THEN
    RAISE EXCEPTION 'Choose one of the supported demo roles.'
      USING ERRCODE = '22023';
  END IF;
  IF p_society_slug NOT IN ('green-meadows', 'gulmohar') THEN
    RAISE EXCEPTION 'Choose one of the supported demo societies.'
      USING ERRCODE = '22023';
  END IF;
  IF p_request_trace IS NULL
    OR char_length(p_request_trace) NOT BETWEEN 1 AND 120
  THEN
    RAISE EXCEPTION 'A request trace is required.'
      USING ERRCODE = '22023';
  END IF;

  account_email := CASE p_role
    WHEN 'admin' THEN 'admin.'
    WHEN 'committee' THEN 'committee-1.'
    WHEN 'resident_owner' THEN 'resident-owner.'
    WHEN 'tenant' THEN 'tenant.'
    WHEN 'guard' THEN 'guard-1.'
    WHEN 'housekeeping_supervisor' THEN 'housekeeping.'
  END || p_society_slug || '@demo.homeish.invalid';
  required_role := CASE p_role
    WHEN 'resident_owner' THEN 'resident'
    WHEN 'tenant' THEN 'resident'
    WHEN 'housekeeping_supervisor' THEN 'hk_supervisor'
    ELSE p_role
  END;
  destination := CASE p_role
    WHEN 'admin' THEN '/admin'
    WHEN 'committee' THEN '/admin'
    WHEN 'guard' THEN '/guard'
    WHEN 'housekeeping_supervisor' THEN '/housekeeping'
    ELSE '/home'
  END;

  SELECT
    society.id AS society_id,
    profile.id AS user_id,
    profile.email::text AS email
  INTO account_result
  FROM public.societies AS society
  JOIN public.memberships AS membership
    ON membership.society_id = society.id
  JOIN public.profiles AS profile
    ON profile.id = membership.user_id
  WHERE society.is_demo
    AND society.slug = p_society_slug
    AND profile.email = account_email::extensions.citext
    AND profile.status = 'active'
    AND membership.status = 'active'
    AND membership.roles @> ARRAY[required_role]::text[]
    AND NOT EXISTS (
      SELECT 1
      FROM public.developers AS developer
      WHERE developer.user_id = profile.id
    );

  IF account_result IS NULL THEN
    RAISE EXCEPTION 'The reserved demo account is unavailable.'
      USING ERRCODE = 'P0002';
  END IF;

  INSERT INTO public.audit_logs (
    action,
    entity_type,
    entity_id,
    "after",
    request_id
  )
  VALUES (
    'demo.try_as',
    'demo_account',
    account_result.user_id::text,
    pg_catalog.jsonb_build_object(
      'role', p_role,
      'societySlug', p_society_slug
    ),
    p_request_trace
  );

  RETURN pg_catalog.jsonb_build_object(
    'destination', destination,
    'email', account_result.email,
    'societyId', account_result.society_id,
    'userId', account_result.user_id
  );
END;
$$;

REVOKE ALL ON FUNCTION public.demo_try_as_account(text, text, text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.demo_try_as_account(text, text, text)
  TO service_role;

CREATE FUNCTION public.demo_next_reset_get(p_society_id uuid)
RETURNS date
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  local_now timestamp := pg_catalog.clock_timestamp() AT TIME ZONE 'Asia/Kolkata';
  candidate_date date;
  offset_day integer;
  settings public.demo_settings;
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM public.societies AS society
    JOIN public.memberships AS membership
      ON membership.society_id = society.id
    WHERE society.id = p_society_id
      AND society.is_demo
      AND membership.user_id = (SELECT auth.uid())
      AND membership.status = 'active'
  ) THEN
    RAISE EXCEPTION 'Demo reset information is unavailable.'
      USING ERRCODE = '42501';
  END IF;

  SELECT * INTO settings FROM public.demo_settings WHERE id;
  IF NOT settings.schedule_enabled THEN
    RETURN NULL;
  END IF;

  FOR offset_day IN 0..14 LOOP
    candidate_date := local_now::date + offset_day;
    IF extract(isodow FROM candidate_date)::integer
        = ANY(settings.schedule_weekdays)
      AND (
        offset_day > 0
        OR local_now::time < time '05:00'
      )
    THEN
      RETURN candidate_date;
    END IF;
  END LOOP;
  RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.demo_next_reset_get(uuid)
  FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.demo_next_reset_get(uuid)
  TO authenticated;

CREATE FUNCTION public.demo_notice_get(p_society_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  is_demo boolean;
BEGIN
  SELECT society.is_demo
  INTO is_demo
  FROM public.societies AS society
  JOIN public.memberships AS membership
    ON membership.society_id = society.id
  WHERE society.id = p_society_id
    AND membership.user_id = (SELECT auth.uid())
    AND membership.status = 'active';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Society context is unavailable.'
      USING ERRCODE = '42501';
  END IF;
  RETURN pg_catalog.jsonb_build_object(
    'isDemo', is_demo,
    'nextResetDay', CASE
      WHEN is_demo THEN public.demo_next_reset_get(p_society_id)
      ELSE NULL
    END
  );
END;
$$;

REVOKE ALL ON FUNCTION public.demo_notice_get(uuid)
  FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.demo_notice_get(uuid)
  TO authenticated;

CREATE FUNCTION public.demo_notification_allowed(p_notification_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.notifications AS notification
    JOIN public.societies AS society
      ON society.id = notification.society_id
    WHERE notification.id = p_notification_id
      AND NOT society.is_demo
  )
$$;

REVOKE ALL ON FUNCTION public.demo_notification_allowed(uuid)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.demo_notification_allowed(uuid)
  TO service_role;
