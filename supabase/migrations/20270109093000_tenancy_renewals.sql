-- Renew the same active tenant and unit without creating or changing occupancy.
CREATE TABLE public.tenancy_renewals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  society_id uuid NOT NULL REFERENCES public.societies (id) ON DELETE RESTRICT,
  unit_id uuid NOT NULL,
  occupancy_id uuid NOT NULL,
  source_move_id uuid NOT NULL,
  tenant_membership_id uuid NOT NULL,
  proposed_starts_on date NOT NULL,
  proposed_expires_on date NOT NULL CHECK (proposed_expires_on >= proposed_starts_on),
  agreement_type text NOT NULL CHECK (agreement_type IN (
    'rental', 'leave_and_licence', 'company_lease', 'paying_guest', 'other'
  )),
  agreement_path text NOT NULL UNIQUE CHECK (
    agreement_path = btrim(agreement_path) AND char_length(agreement_path) BETWEEN 1 AND 500
  ),
  content_type text NOT NULL CHECK (
    content_type IN ('application/pdf', 'image/jpeg', 'image/png')
  ),
  size_bytes integer NOT NULL CHECK (size_bytes BETWEEN 1 AND 5242880),
  required_evidence text NOT NULL DEFAULT 'Private agreement' CHECK (
    required_evidence = btrim(required_evidence)
    AND char_length(required_evidence) BETWEEN 1 AND 500
  ),
  party_membership_ids uuid[] NOT NULL DEFAULT ARRAY[]::uuid[],
  status text NOT NULL DEFAULT 'pending' CHECK (
    status IN ('pending', 'approved', 'rejected', 'cancelled')
  ),
  reason text CHECK (
    reason IS NULL OR (reason = btrim(reason) AND char_length(reason) BETWEEN 1 AND 500)
  ),
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  purge_after timestamptz,
  file_deleted_at timestamptz,
  approved_at timestamptz,
  approved_by uuid REFERENCES public.profiles (id) ON DELETE RESTRICT,
  client_request_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  created_by uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_by uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  CONSTRAINT tenancy_renewals_unit_fkey
    FOREIGN KEY (society_id, unit_id) REFERENCES public.units (society_id, id)
    ON DELETE RESTRICT,
  CONSTRAINT tenancy_renewals_occupancy_fkey
    FOREIGN KEY (society_id, occupancy_id)
    REFERENCES public.unit_occupants (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT tenancy_renewals_move_fkey
    FOREIGN KEY (society_id, source_move_id)
    REFERENCES public.tenancy_moves (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT tenancy_renewals_tenant_fkey
    FOREIGN KEY (society_id, tenant_membership_id)
    REFERENCES public.memberships (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT tenancy_renewals_approval_check CHECK (
    (status = 'approved') = (approved_at IS NOT NULL)
    AND (status = 'approved') = (approved_by IS NOT NULL)
  ),
  UNIQUE (society_id, id),
  UNIQUE (society_id, created_by, client_request_id)
);
CREATE UNIQUE INDEX tenancy_renewals_live_occupancy_idx
  ON public.tenancy_renewals (society_id, occupancy_id)
  WHERE status = 'pending';
CREATE INDEX tenancy_renewals_scope_idx
  ON public.tenancy_renewals (society_id, unit_id, created_at DESC, id);
CREATE INDEX tenancy_renewals_occupancy_idx
  ON public.tenancy_renewals (society_id, occupancy_id, status, id);
CREATE INDEX tenancy_renewals_retention_idx
  ON public.tenancy_renewals (society_id, purge_after)
  WHERE file_deleted_at IS NULL;
CREATE INDEX tenancy_renewals_approved_by_idx
  ON public.tenancy_renewals (approved_by);

CREATE TABLE public.tenancy_renewal_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  society_id uuid NOT NULL REFERENCES public.societies (id) ON DELETE RESTRICT,
  renewal_id uuid NOT NULL,
  action text NOT NULL CHECK (action IN (
    'proposed', 'amended', 'tenant_confirmed', 'owner_confirmed',
    'approved', 'rejected', 'cancelled'
  )),
  version integer NOT NULL CHECK (version > 0),
  membership_id uuid,
  reason text CHECK (
    reason IS NULL OR (reason = btrim(reason) AND char_length(reason) BETWEEN 1 AND 500)
  ),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  created_by uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  CONSTRAINT tenancy_renewal_events_renewal_fkey
    FOREIGN KEY (society_id, renewal_id)
    REFERENCES public.tenancy_renewals (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT tenancy_renewal_events_member_fkey
    FOREIGN KEY (society_id, membership_id)
    REFERENCES public.memberships (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT tenancy_renewal_events_confirm_member_check CHECK (
    action NOT IN ('tenant_confirmed', 'owner_confirmed') OR membership_id IS NOT NULL
  ),
  UNIQUE (society_id, id)
);
CREATE INDEX tenancy_renewal_events_scope_idx
  ON public.tenancy_renewal_events (society_id, renewal_id, created_at, id);
CREATE INDEX tenancy_renewal_events_member_idx
  ON public.tenancy_renewal_events (society_id, membership_id);
CREATE UNIQUE INDEX tenancy_renewal_events_confirmation_idx
  ON public.tenancy_renewal_events (
    society_id, renewal_id, version, action, membership_id
  ) WHERE action IN ('tenant_confirmed', 'owner_confirmed');

ALTER TABLE public.tenancy_renewals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tenancy_renewal_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.tenancy_renewals, public.tenancy_renewal_events
  FROM PUBLIC, anon, authenticated, service_role;
CREATE POLICY tenancy_renewals_no_direct_access
  ON public.tenancy_renewals FOR ALL TO authenticated
  USING (false) WITH CHECK (false);
CREATE POLICY tenancy_renewal_events_no_direct_access
  ON public.tenancy_renewal_events FOR ALL TO authenticated
  USING (false) WITH CHECK (false);
CREATE FUNCTION private.tenancy_renewal_set_updated()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  NEW.updated_at := clock_timestamp();
  NEW.updated_by := coalesce(auth.uid(), OLD.updated_by);
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION private.tenancy_renewal_set_updated()
  FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER tenancy_renewals_set_updated_at
  BEFORE UPDATE ON public.tenancy_renewals
  FOR EACH ROW EXECUTE FUNCTION private.tenancy_renewal_set_updated();
CREATE TRIGGER tenancy_renewal_events_immutable
  BEFORE UPDATE OR DELETE ON public.tenancy_renewal_events
  FOR EACH ROW EXECUTE FUNCTION private.reject_append_only_mutation();
CREATE TRIGGER tenancy_renewal_events_no_truncate
  BEFORE TRUNCATE ON public.tenancy_renewal_events
  FOR EACH STATEMENT EXECUTE FUNCTION private.reject_append_only_mutation();

CREATE FUNCTION private.tenancy_renewal_can_read(
  p_society_id uuid, p_renewal public.tenancy_renewals
)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT private.has_role(p_society_id, ARRAY['admin']::text[])
    OR EXISTS (
      SELECT 1 FROM public.memberships AS membership
      WHERE membership.society_id = p_society_id
        AND membership.id = ANY(p_renewal.party_membership_ids)
        AND membership.user_id = auth.uid()
        AND membership.status = 'active'
        AND 'resident' = ANY(membership.roles)
    )
$$;
REVOKE ALL ON FUNCTION private.tenancy_renewal_can_read(uuid, public.tenancy_renewals)
  FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION private.tenancy_renewal_file_access(p_path text, p_write boolean)
RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  target_society_id uuid;
  target_occupancy_id uuid;
  occupancy public.unit_occupants;
  renewal public.tenancy_renewals;
BEGIN
  IF p_path IS NULL OR split_part(p_path, '/', 2) <> 'renewals'
    OR p_path !~ (
      '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}' ||
      '/renewals/[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}' ||
      '/[0-9a-f-]+\.(pdf|jpg|png)$'
    )
  THEN RETURN false; END IF;
  BEGIN
    target_society_id := split_part(p_path, '/', 1)::uuid;
    target_occupancy_id := split_part(p_path, '/', 3)::uuid;
  EXCEPTION WHEN invalid_text_representation THEN RETURN false;
  END;
  IF auth.uid() IS NULL OR NOT private.module_enabled(target_society_id, 'tenancy')
    OR NOT private.is_member(target_society_id)
  THEN RETURN false; END IF;
  SELECT * INTO occupancy FROM public.unit_occupants
  WHERE society_id = target_society_id AND id = target_occupancy_id;
  IF NOT FOUND THEN RETURN false; END IF;
  SELECT * INTO renewal FROM public.tenancy_renewals
  WHERE society_id = target_society_id AND agreement_path = p_path
  ORDER BY version DESC, created_at DESC LIMIT 1;
  IF p_write THEN
    RETURN private.society_writable(target_society_id)
      AND renewal.id IS NULL
      AND occupancy.status = 'active'
      AND occupancy.relationship = 'tenant'
      AND (
        private.has_role(target_society_id, ARRAY['admin']::text[])
        OR EXISTS (
          SELECT 1 FROM public.memberships AS membership
          WHERE membership.society_id = target_society_id
            AND membership.id = occupancy.membership_id
            AND membership.user_id = auth.uid()
            AND membership.status = 'active'
            AND 'resident' = ANY(membership.roles)
        )
        OR private.tenancy_is_owner(target_society_id, occupancy.unit_id)
      );
  END IF;
  RETURN renewal.id IS NOT NULL AND renewal.file_deleted_at IS NULL
    AND (renewal.purge_after IS NULL OR renewal.purge_after > clock_timestamp())
    AND private.tenancy_renewal_can_read(target_society_id, renewal);
END;
$$;
REVOKE ALL ON FUNCTION private.tenancy_renewal_file_access(text, boolean)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.tenancy_renewal_file_access(text, boolean)
  TO authenticated, service_role;
CREATE POLICY tenancy_renewal_files_read ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'tenancy-files' AND private.tenancy_renewal_file_access(name, false)
  );
CREATE POLICY tenancy_renewal_files_insert ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'tenancy-files' AND private.tenancy_renewal_file_access(name, true)
  );

CREATE FUNCTION public.tenancy_renewal_upload_path(
  p_society_id uuid, p_occupancy_id uuid, p_content_type text, p_size_bytes integer
)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  path text;
  extension text;
BEGIN
  PERFORM private.tenancy_authorize(
    p_society_id, ARRAY['admin', 'resident']::text[], true
  );
  IF p_content_type IS NULL OR p_content_type NOT IN (
      'application/pdf', 'image/jpeg', 'image/png'
    ) OR p_size_bytes IS NULL OR p_size_bytes NOT BETWEEN 1 AND 5242880
  THEN RAISE EXCEPTION 'Use a PDF, JPG or PNG tenant proof up to 5 MiB.'
    USING ERRCODE = '22023'; END IF;
  extension := CASE p_content_type
    WHEN 'application/pdf' THEN 'pdf' WHEN 'image/jpeg' THEN 'jpg' ELSE 'png'
  END;
  path := p_society_id::text || '/renewals/' || p_occupancy_id::text
    || '/' || gen_random_uuid()::text || '.' || extension;
  IF NOT private.tenancy_renewal_file_access(path, true) THEN
    RAISE EXCEPTION 'The active tenant or current owner cannot upload this renewal.'
      USING ERRCODE = '42501';
  END IF;
  RETURN path;
END;
$$;

CREATE FUNCTION public.tenancy_renewal_propose(
  p_society_id uuid, p_renewal_id uuid, p_occupancy_id uuid,
  p_starts_on date, p_expires_on date, p_agreement_type text,
  p_agreement_path text, p_content_type text, p_size_bytes integer,
  p_expected_version integer, p_client_request_id uuid, p_request_id text
)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  occupancy public.unit_occupants;
  source public.tenancy_moves;
  renewal public.tenancy_renewals;
  parties uuid[];
  path_ok boolean;
BEGIN
  PERFORM private.tenancy_authorize(
    p_society_id, ARRAY['admin', 'resident']::text[], true
  );
  SELECT * INTO occupancy FROM public.unit_occupants
  WHERE society_id = p_society_id AND id = p_occupancy_id FOR UPDATE;
  IF NOT FOUND OR occupancy.relationship <> 'tenant' OR occupancy.status <> 'active' THEN
    RAISE EXCEPTION 'Choose the current active tenant occupancy.'
      USING ERRCODE = '22023'; END IF;
  IF NOT private.has_role(p_society_id, ARRAY['admin']::text[])
    AND NOT EXISTS (
      SELECT 1 FROM public.memberships AS membership
      WHERE membership.society_id = p_society_id
        AND membership.id = occupancy.membership_id
        AND membership.user_id = auth.uid() AND membership.status = 'active'
    )
    AND NOT private.tenancy_is_owner(p_society_id, occupancy.unit_id)
  THEN RAISE EXCEPTION 'Only the active tenant, owner or admin can propose a renewal.'
    USING ERRCODE = '42501'; END IF;
  SELECT * INTO source FROM public.tenancy_moves
  WHERE society_id = p_society_id AND occupancy_id = occupancy.id
    AND kind = 'move_in' AND status = 'completed'
  ORDER BY completed_at DESC, id DESC LIMIT 1;
  IF NOT FOUND THEN RAISE EXCEPTION 'The matching completed move is unavailable.'
    USING ERRCODE = '23505'; END IF;
  IF p_starts_on IS NULL OR p_expires_on IS NULL OR p_expires_on < p_starts_on
    OR p_agreement_type IS NULL OR p_agreement_type NOT IN (
      'rental', 'leave_and_licence', 'company_lease', 'paying_guest', 'other'
    )
    OR p_agreement_path IS NULL OR p_content_type IS NULL
    OR p_size_bytes IS NULL OR p_size_bytes NOT BETWEEN 1 AND 5242880
    OR p_client_request_id IS NULL
    OR (source.agreement_expires_on IS NOT NULL
      AND p_starts_on <= source.agreement_expires_on)
  THEN RAISE EXCEPTION 'Enter a valid term and private agreement.'
    USING ERRCODE = '22023'; END IF;
  IF EXISTS (
    SELECT 1 FROM public.tenancy_moves AS move
    WHERE move.society_id = p_society_id AND move.unit_id = occupancy.unit_id
      AND move.kind = 'move_out'
      AND move.status IN ('awaiting_consent', 'pending_review', 'approved')
  ) THEN RAISE EXCEPTION 'Resolve the pending move-out before renewing.'
    USING ERRCODE = '23505'; END IF;
  SELECT EXISTS (
    SELECT 1 FROM storage.objects AS object
    WHERE object.bucket_id = 'tenancy-files' AND object.name = p_agreement_path
      AND coalesce((object.metadata ->> 'size')::bigint, 0) = p_size_bytes
  ) INTO path_ok;
  IF NOT path_ok OR NOT private.tenancy_renewal_file_access(p_agreement_path, true) THEN
    RAISE EXCEPTION 'Upload the private renewal agreement again.'
      USING ERRCODE = '23514'; END IF;
  SELECT coalesce(array_agg(DISTINCT party_membership_id), ARRAY[]::uuid[])
  INTO parties
  FROM (
    SELECT occupancy.membership_id AS party_membership_id
    UNION
    SELECT owner.membership_id
    FROM public.unit_occupants AS owner
    WHERE owner.society_id = p_society_id AND owner.unit_id = occupancy.unit_id
      AND owner.relationship = 'owner' AND owner.status = 'active'
  ) AS party;
  IF p_renewal_id IS NULL THEN
    SELECT id INTO renewal.id FROM public.tenancy_renewals
    WHERE society_id = p_society_id AND created_by = auth.uid()
      AND client_request_id = p_client_request_id;
    IF FOUND THEN RETURN renewal.id; END IF;
    INSERT INTO public.tenancy_renewals (
      society_id, unit_id, occupancy_id, source_move_id, tenant_membership_id,
      proposed_starts_on, proposed_expires_on, agreement_type,
      agreement_path, content_type, size_bytes, party_membership_ids,
      client_request_id, created_by, updated_by
    ) VALUES (
      p_society_id, occupancy.unit_id, occupancy.id, source.id, occupancy.membership_id,
      p_starts_on, p_expires_on, p_agreement_type,
      p_agreement_path, p_content_type, p_size_bytes, parties,
      p_client_request_id, auth.uid(), auth.uid()
    ) RETURNING * INTO renewal;
  ELSE
    SELECT * INTO renewal FROM public.tenancy_renewals
    WHERE society_id = p_society_id AND id = p_renewal_id FOR UPDATE;
    IF NOT FOUND OR renewal.status <> 'pending'
      OR renewal.occupancy_id <> p_occupancy_id
    THEN
      RAISE EXCEPTION 'The renewal cannot be amended.' USING ERRCODE = '23505';
    END IF;
    PERFORM private.tenancy_assert_version(renewal.version, p_expected_version);
    UPDATE public.tenancy_renewals
    SET proposed_starts_on = p_starts_on, proposed_expires_on = p_expires_on,
      agreement_type = p_agreement_type, agreement_path = p_agreement_path,
      content_type = p_content_type, size_bytes = p_size_bytes,
      party_membership_ids = parties, version = version + 1,
      updated_at = clock_timestamp(), updated_by = auth.uid()
    WHERE id = renewal.id RETURNING * INTO renewal;
  END IF;
  INSERT INTO public.tenancy_renewal_events (
    society_id, renewal_id, action, version, created_by
  ) VALUES (
    p_society_id, renewal.id,
    CASE WHEN p_renewal_id IS NULL THEN 'proposed' ELSE 'amended' END,
    renewal.version, auth.uid()
  );
  INSERT INTO public.audit_logs (
    society_id, actor_id, actor_role, action, entity_type, entity_id,
    "after", request_id
  ) VALUES (
    p_society_id, auth.uid(),
    CASE WHEN private.has_role(p_society_id, ARRAY['admin']::text[]) THEN 'admin' ELSE 'resident' END,
    'tenancy.renewal.propose', 'tenancy_renewal', renewal.id::text,
    jsonb_build_object('version', renewal.version), p_request_id
  );
  RETURN renewal.id;
END;
$$;

CREATE FUNCTION public.tenancy_renewal_confirm(
  p_society_id uuid, p_renewal_id uuid, p_expected_version integer,
  p_request_id text
)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  renewal public.tenancy_renewals;
  membership public.memberships;
  confirmation_action text;
  event_id uuid;
BEGIN
  PERFORM private.tenancy_authorize(p_society_id, ARRAY['resident']::text[], true);
  SELECT * INTO renewal FROM public.tenancy_renewals
  WHERE society_id = p_society_id AND id = p_renewal_id FOR UPDATE;
  IF NOT FOUND OR NOT private.tenancy_renewal_can_read(p_society_id, renewal)
    OR renewal.status <> 'pending'
  THEN RAISE EXCEPTION 'Renewal not found.' USING ERRCODE = 'P0002'; END IF;
  PERFORM private.tenancy_assert_version(renewal.version, p_expected_version);
  SELECT * INTO membership FROM public.memberships
  WHERE society_id = p_society_id AND user_id = auth.uid()
    AND id = ANY(renewal.party_membership_ids)
    AND status = 'active' AND 'resident' = ANY(roles);
  IF NOT FOUND THEN RAISE EXCEPTION 'Current party access is required.' USING ERRCODE = '42501'; END IF;
  IF membership.id = renewal.tenant_membership_id THEN
    confirmation_action := 'tenant_confirmed';
  ELSIF EXISTS (
    SELECT 1 FROM public.unit_occupants AS owner
    WHERE owner.society_id = p_society_id AND owner.unit_id = renewal.unit_id
      AND owner.membership_id = membership.id
      AND owner.relationship = 'owner' AND owner.status = 'active'
  ) THEN
    confirmation_action := 'owner_confirmed';
  ELSE RAISE EXCEPTION 'Only the actual tenant or a current owner can confirm.'
    USING ERRCODE = '42501'; END IF;
  INSERT INTO public.tenancy_renewal_events (
    society_id, renewal_id, action, version, membership_id, created_by
  ) VALUES (
    p_society_id, renewal.id, confirmation_action, renewal.version, membership.id, auth.uid()
  ) ON CONFLICT (society_id, renewal_id, version, action, membership_id)
    WHERE action IN ('tenant_confirmed', 'owner_confirmed')
  DO UPDATE SET id = tenancy_renewal_events.id RETURNING id INTO event_id;
  INSERT INTO public.audit_logs (
    society_id, actor_id, actor_role, action, entity_type, entity_id,
    "after", request_id
  ) VALUES (
    p_society_id, auth.uid(), 'resident', 'tenancy.renewal.confirm',
    'tenancy_renewal', renewal.id::text,
    jsonb_build_object(
      'version', renewal.version, 'confirmation', confirmation_action
    ), p_request_id
  );
  RETURN event_id;
END;
$$;

CREATE FUNCTION public.tenancy_renewals_get(p_society_id uuid, p_occupancy_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  is_admin boolean;
BEGIN
  PERFORM private.tenancy_authorize(
    p_society_id, ARRAY['admin', 'resident']::text[], false
  );
  is_admin := private.has_role(p_society_id, ARRAY['admin']::text[]);
  RETURN coalesce((
    SELECT jsonb_agg(jsonb_build_object(
      'id', renewal.id, 'unit_id', renewal.unit_id,
      'occupancy_id', renewal.occupancy_id,
      'source_move_id', renewal.source_move_id,
      'tenant_membership_id', renewal.tenant_membership_id,
      'proposed_starts_on', renewal.proposed_starts_on,
      'proposed_expires_on', renewal.proposed_expires_on,
      'agreement_type', renewal.agreement_type,
      'agreement_path', renewal.agreement_path,
      'status', renewal.status, 'reason', renewal.reason,
      'version', renewal.version, 'created_at', renewal.created_at,
      'approved_at', renewal.approved_at,
      'tenant_confirmed', EXISTS (
        SELECT 1 FROM public.tenancy_renewal_events AS event
        WHERE event.society_id = renewal.society_id
          AND event.renewal_id = renewal.id
          AND event.version = renewal.version
          AND event.action = 'tenant_confirmed'
      ),
      'owner_confirmed', EXISTS (
        SELECT 1 FROM public.tenancy_renewal_events AS event
        WHERE event.society_id = renewal.society_id
          AND event.renewal_id = renewal.id
          AND event.version = renewal.version
          AND event.action = 'owner_confirmed'
      )
    ) ORDER BY renewal.created_at DESC, renewal.id)
    FROM public.tenancy_renewals AS renewal
    WHERE renewal.society_id = p_society_id
      AND renewal.occupancy_id = p_occupancy_id
      AND (is_admin OR private.tenancy_renewal_can_read(p_society_id, renewal))
  ), '[]'::jsonb);
END;
$$;

CREATE FUNCTION public.tenancy_move_renewals_get(
  p_society_id uuid, p_move_id uuid
)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  move public.tenancy_moves;
BEGIN
  PERFORM private.tenancy_authorize(
    p_society_id, ARRAY['admin', 'resident']::text[], false
  );
  SELECT * INTO move FROM public.tenancy_moves
  WHERE society_id = p_society_id AND id = p_move_id;
  IF NOT FOUND OR NOT private.tenancy_can_read_move(p_society_id, p_move_id) THEN
    RAISE EXCEPTION 'Move request not found.' USING ERRCODE = 'P0002';
  END IF;
  RETURN jsonb_build_object(
    'occupancy_id', move.occupancy_id,
    'renewals', public.tenancy_renewals_get(p_society_id, move.occupancy_id)
  );
END;
$$;

CREATE FUNCTION public.tenancy_renewal_decide(
  p_society_id uuid, p_renewal_id uuid, p_expected_version integer,
  p_decision text, p_reason text, p_request_id text
)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  renewal public.tenancy_renewals;
  move public.tenancy_moves;
  current_owner_confirmed boolean;
  tenant_confirmed boolean;
BEGIN
  PERFORM private.tenancy_authorize(p_society_id, ARRAY['admin']::text[], true);
  SELECT * INTO renewal FROM public.tenancy_renewals
  WHERE society_id = p_society_id AND id = p_renewal_id FOR UPDATE;
  IF NOT FOUND OR renewal.status <> 'pending' THEN
    RAISE EXCEPTION 'Renewal not found.' USING ERRCODE = 'P0002'; END IF;
  PERFORM private.tenancy_assert_version(renewal.version, p_expected_version);
  IF p_decision NOT IN ('approved', 'rejected') OR p_decision = 'rejected'
    AND (p_reason IS NULL OR char_length(btrim(p_reason)) NOT BETWEEN 1 AND 500)
  THEN RAISE EXCEPTION 'Choose approve or reject with a reason.' USING ERRCODE = '22023'; END IF;
  SELECT EXISTS (
    SELECT 1 FROM public.tenancy_renewal_events AS event
    WHERE event.society_id = p_society_id AND event.renewal_id = renewal.id
      AND event.version = renewal.version AND event.action = 'tenant_confirmed'
  ), EXISTS (
    SELECT 1 FROM public.tenancy_renewal_events AS event
    JOIN public.unit_occupants AS owner
      ON owner.society_id = event.society_id
     AND owner.unit_id = renewal.unit_id
     AND owner.membership_id = event.membership_id
    WHERE event.society_id = p_society_id AND event.renewal_id = renewal.id
      AND event.version = renewal.version AND event.action = 'owner_confirmed'
      AND owner.relationship = 'owner' AND owner.status = 'active'
  ) INTO tenant_confirmed, current_owner_confirmed;
  IF p_decision = 'approved' THEN
    SELECT * INTO move FROM public.tenancy_moves
    WHERE society_id = p_society_id AND id = renewal.source_move_id
      AND status = 'completed' AND unit_id = renewal.unit_id
      AND tenant_membership_id = renewal.tenant_membership_id
    FOR UPDATE;
    IF NOT FOUND OR NOT tenant_confirmed OR NOT current_owner_confirmed THEN
      RAISE EXCEPTION 'Current tenant and owner confirmations are required.'
        USING ERRCODE = '23514'; END IF;
    IF EXISTS (
      SELECT 1 FROM public.unit_occupants AS occupant
      WHERE occupant.society_id = p_society_id
        AND occupant.id = renewal.occupancy_id
        AND occupant.status <> 'active'
    ) OR EXISTS (
      SELECT 1 FROM public.tenancy_moves AS move_out
      WHERE move_out.society_id = p_society_id
        AND move_out.unit_id = renewal.unit_id
        AND move_out.tenant_membership_id = renewal.tenant_membership_id
        AND move_out.kind = 'move_out'
        AND move_out.status IN ('awaiting_consent', 'pending_review', 'approved')
    ) OR EXISTS (
      SELECT 1 FROM public.tenancy_moves AS overlap
      WHERE overlap.society_id = p_society_id AND overlap.unit_id = renewal.unit_id
        AND overlap.kind = 'move_in' AND overlap.status IN (
          'awaiting_consent', 'pending_review', 'approved'
        )
    ) THEN RAISE EXCEPTION 'The active occupancy or move schedule changed.'
      USING ERRCODE = '23505'; END IF;
    UPDATE public.tenancy_moves
    SET agreement_expires_on = renewal.proposed_expires_on,
      agreement_starts_on = renewal.proposed_starts_on,
      agreement_type = renewal.agreement_type,
      version = version + 1, updated_at = clock_timestamp(), updated_by = auth.uid()
    WHERE id = move.id;
  END IF;
  UPDATE public.tenancy_renewals
  SET status = p_decision, reason = CASE WHEN p_decision = 'rejected' THEN btrim(p_reason) END,
    purge_after = CASE WHEN p_decision = 'rejected'
      THEN clock_timestamp() + interval '30 days' ELSE purge_after END,
    approved_at = CASE WHEN p_decision = 'approved' THEN clock_timestamp() END,
    approved_by = CASE WHEN p_decision = 'approved' THEN auth.uid() END,
    version = version + 1, updated_at = clock_timestamp(), updated_by = auth.uid()
  WHERE id = renewal.id;
  INSERT INTO public.tenancy_renewal_events (
    society_id, renewal_id, action, version, reason, created_by
  ) VALUES (
    p_society_id, renewal.id, p_decision, renewal.version + 1,
    CASE WHEN p_decision = 'rejected' THEN btrim(p_reason) END, auth.uid()
  );
  INSERT INTO public.audit_logs (
    society_id, actor_id, actor_role, action, entity_type, entity_id,
    "after", request_id
  ) VALUES (
    p_society_id, auth.uid(), 'admin', 'tenancy.renewal.' || p_decision,
    'tenancy_renewal', renewal.id::text,
    jsonb_build_object('version', renewal.version + 1), p_request_id
  );
  RETURN renewal.id;
END;
$$;

CREATE FUNCTION private.tenancy_renewal_move_out_retention()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NEW.kind = 'move_out' AND NEW.status = 'completed'
    AND OLD.status IS DISTINCT FROM 'completed'
  THEN
    UPDATE public.tenancy_renewals
    SET purge_after = coalesce(purge_after, NEW.completed_at + interval '1 year')
    WHERE society_id = NEW.society_id AND occupancy_id IN (
      SELECT occupant.id FROM public.unit_occupants AS occupant
      WHERE occupant.society_id = NEW.society_id
        AND occupant.unit_id = NEW.unit_id
        AND occupant.membership_id = NEW.tenant_membership_id
    ) AND purge_after IS NULL;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION private.tenancy_renewal_move_out_retention()
  FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER tenancy_moves_renewal_retention
  AFTER UPDATE OF status ON public.tenancy_moves
  FOR EACH ROW EXECUTE FUNCTION private.tenancy_renewal_move_out_retention();

CREATE FUNCTION public.tenancy_renewal_retention_files_list(p_today date)
RETURNS TABLE(bucket text, path text)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  cutoff timestamptz;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'Service role required.' USING ERRCODE = '42501'; END IF;
  cutoff := LEAST(clock_timestamp(), (p_today + 1)::timestamp AT TIME ZONE 'Asia/Kolkata');
  RETURN QUERY
    SELECT 'tenancy-files'::text, renewal.agreement_path
    FROM public.tenancy_renewals AS renewal
    WHERE renewal.purge_after <= cutoff AND renewal.file_deleted_at IS NULL
    ORDER BY renewal.agreement_path;
END;
$$;

ALTER FUNCTION public.tenancy_retention_files_list(date)
  RENAME TO tenancy_retention_files_list_p79_base;
ALTER FUNCTION public.tenancy_retention_files_list_p79_base(date)
  SET SCHEMA private;
REVOKE ALL ON FUNCTION private.tenancy_retention_files_list_p79_base(date)
  FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION public.tenancy_retention_files_list(p_today date)
RETURNS TABLE(bucket text, path text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT retained.bucket, retained.path
  FROM private.tenancy_retention_files_list_p79_base(p_today) AS retained
  WHERE retained.path <> ALL (
    ARRAY(
      SELECT renewal.agreement_path
      FROM public.tenancy_renewals AS renewal
      WHERE renewal.file_deleted_at IS NULL
    )
  )
  UNION ALL
  SELECT 'tenancy-files'::text, renewal.agreement_path
  FROM public.tenancy_renewals AS renewal
  WHERE renewal.file_deleted_at IS NULL
    AND renewal.purge_after <= (
      LEAST(clock_timestamp(), (p_today + 1)::timestamp AT TIME ZONE 'Asia/Kolkata')
    )
$$;

CREATE FUNCTION public.tenancy_renewal_retention_run(
  p_today date, p_request_trace text
)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  cutoff timestamptz;
  deleted integer;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'Service role required.' USING ERRCODE = '42501'; END IF;
  cutoff := LEAST(clock_timestamp(), (p_today + 1)::timestamp AT TIME ZONE 'Asia/Kolkata');
  UPDATE public.tenancy_renewals AS renewal
  SET file_deleted_at = clock_timestamp()
  WHERE renewal.purge_after <= cutoff AND renewal.file_deleted_at IS NULL
    AND NOT EXISTS (
      SELECT 1 FROM storage.objects AS object
      WHERE object.bucket_id = 'tenancy-files' AND object.name = renewal.agreement_path
    );
  GET DIAGNOSTICS deleted = ROW_COUNT;
  RETURN deleted;
END;
$$;

ALTER FUNCTION public.tenancy_retention_run(date, text)
  RENAME TO tenancy_retention_run_p79_base;
ALTER FUNCTION public.tenancy_retention_run_p79_base(date, text)
  SET SCHEMA private;
REVOKE ALL ON FUNCTION private.tenancy_retention_run_p79_base(date, text)
  FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION public.tenancy_retention_run(p_today date, p_request_trace text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  result jsonb;
  renewals_deleted integer;
BEGIN
  result := private.tenancy_retention_run_p79_base(p_today, p_request_trace);
  renewals_deleted := public.tenancy_renewal_retention_run(
    p_today, p_request_trace
  );
  RETURN result || jsonb_build_object(
    'renewal_documents_deleted', renewals_deleted
  );
END;
$$;

REVOKE ALL ON FUNCTION public.tenancy_renewal_upload_path(uuid, uuid, text, integer),
  public.tenancy_renewal_propose(
    uuid, uuid, uuid, date, date, text, text, text, integer, integer, uuid, text
  ),
  public.tenancy_renewal_confirm(uuid, uuid, integer, text),
  public.tenancy_renewals_get(uuid, uuid),
  public.tenancy_move_renewals_get(uuid, uuid),
  public.tenancy_renewal_decide(uuid, uuid, integer, text, text, text),
  public.tenancy_renewal_retention_files_list(date),
  public.tenancy_renewal_retention_run(date, text)
FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.tenancy_renewal_upload_path(uuid, uuid, text, integer),
  public.tenancy_renewal_propose(
    uuid, uuid, uuid, date, date, text, text, text, integer, integer, uuid, text
  ),
  public.tenancy_renewal_confirm(uuid, uuid, integer, text),
  public.tenancy_renewals_get(uuid, uuid),
  public.tenancy_move_renewals_get(uuid, uuid),
  public.tenancy_renewal_decide(uuid, uuid, integer, text, text, text)
TO authenticated;
GRANT EXECUTE ON FUNCTION public.tenancy_renewal_retention_files_list(date),
  public.tenancy_renewal_retention_run(date, text) TO service_role;
REVOKE ALL ON FUNCTION public.tenancy_retention_files_list(date)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.tenancy_retention_files_list(date) TO service_role;
REVOKE ALL ON FUNCTION public.tenancy_retention_run(date, text)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.tenancy_retention_run(date, text) TO service_role;
