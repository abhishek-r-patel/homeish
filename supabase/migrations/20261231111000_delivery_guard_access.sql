-- Resolve guard custody access and provide defaults for a society at cutover.
CREATE OR REPLACE FUNCTION private.delivery_guard_allowed(
  p_actor_id uuid,
  p_society_id uuid,
  p_guard_id uuid
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.guard_roster AS guard
    WHERE guard.society_id = p_society_id
      AND guard.id = p_guard_id
      AND guard.active
      AND (
        guard.membership_id IS NULL
        OR EXISTS (
          SELECT 1 FROM public.memberships AS membership
          WHERE membership.id = guard.membership_id
            AND membership.society_id = p_society_id
            AND membership.user_id = p_actor_id
            AND membership.status = 'active'
            AND membership.roles @> ARRAY['guard']::text[]
        )
      )
  )
$$;
REVOKE ALL ON FUNCTION private.delivery_guard_allowed(uuid, uuid, uuid)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.delivery_guard_allowed(uuid, uuid, uuid)
  TO service_role;

CREATE OR REPLACE FUNCTION public.delivery_custody_state(p_society_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  state jsonb;
BEGIN
  IF NOT private.has_role(
    p_society_id, ARRAY['admin', 'committee', 'guard', 'resident']::text[]
  ) OR NOT private.module_enabled(p_society_id, 'delivery') THEN
    RAISE EXCEPTION 'Delivery access is required.' USING ERRCODE = '42501';
  END IF;
  SELECT jsonb_build_object(
    'cutoverAt', cutover.cutover_at,
    'version', cutover.version
  ) INTO state
  FROM public.delivery_custody_cutovers AS cutover
  WHERE cutover.society_id = p_society_id;
  RETURN COALESCE(state, '{"cutoverAt":null,"version":0}'::jsonb);
END;
$$;

CREATE OR REPLACE FUNCTION public.delivery_custody_activate(
  p_society_id uuid,
  p_actor_id uuid,
  p_request_id text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_desk_id uuid;
  v_shelf_id uuid;
  blocking jsonb;
BEGIN
  IF NOT private.user_has_role(p_society_id, ARRAY['admin']::text[], p_actor_id)
     OR NOT private.society_writable(p_society_id)
     OR NOT private.module_enabled(p_society_id, 'delivery') THEN
    RAISE EXCEPTION 'Society administrator access is required.'
      USING ERRCODE = '42501';
  END IF;
  SELECT jsonb_build_object(
    'openDeskEntries', count(*) FILTER (
      WHERE status IN ('left_at_gate', 'pending_response', 'desk_requested')
    ),
    'openCases', (
      SELECT count(*) FROM public.delivery_cases
      WHERE society_id = p_society_id AND state <> 'resolved'
    )
  ) INTO blocking
  FROM public.delivery_entries
  WHERE society_id = p_society_id
    AND custody_format_version IS NULL;
  IF (blocking->>'openDeskEntries')::integer > 0
     OR (blocking->>'openCases')::integer > 0 THEN
    RAISE EXCEPTION 'Legacy parcel stock must be cleared before cutover.'
      USING ERRCODE = '23514';
  END IF;

  INSERT INTO public.delivery_desks (society_id, name)
  VALUES (p_society_id, 'Main Gate')
  ON CONFLICT (society_id, lower(btrim(name))) WHERE archived_at IS NULL
  DO UPDATE SET updated_at = excluded.updated_at
  RETURNING id INTO v_desk_id;
  INSERT INTO public.delivery_shelves (society_id, desk_id, name)
  VALUES (p_society_id, v_desk_id, 'General')
  ON CONFLICT (society_id, desk_id, lower(btrim(name))) WHERE archived_at IS NULL
  DO UPDATE SET updated_at = excluded.updated_at
  RETURNING id INTO v_shelf_id;
  INSERT INTO public.delivery_custody_cutovers (
    society_id, activated_by
  ) VALUES (p_society_id, p_actor_id)
  ON CONFLICT (society_id) DO UPDATE
  SET version = excluded.version;

  INSERT INTO public.audit_logs (
    society_id, actor_id, actor_role, action, entity_type, entity_id,
    "after", request_id
  )
  VALUES (
    p_society_id, p_actor_id, 'admin', 'delivery.custody.activate',
    'delivery_custody', p_society_id,
    jsonb_build_object('deskId', v_desk_id, 'shelfId', v_shelf_id),
    p_request_id
  );
  RETURN jsonb_build_object(
    'cutoverAt', now(), 'version', 1, 'deskId', v_desk_id, 'shelfId', v_shelf_id
  );
END;
$$;

REVOKE ALL ON FUNCTION public.delivery_custody_state(uuid)
  FROM PUBLIC, anon, service_role;
REVOKE ALL ON FUNCTION public.delivery_custody_activate(uuid, uuid, text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.delivery_custody_state(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.delivery_custody_activate(uuid, uuid, text)
  TO service_role;
