-- Record renovation authority, payer agreement and schedule separately from admission.
CREATE TABLE public.tenancy_work_permits (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  society_id uuid NOT NULL REFERENCES public.societies (id) ON DELETE RESTRICT,
  application_id uuid NOT NULL,
  unit_id uuid NOT NULL,
  occupancy_id uuid NOT NULL,
  applicant_membership_id uuid NOT NULL,
  scope text NOT NULL CHECK (
    scope = btrim(scope) AND char_length(scope) BETWEEN 1 AND 2000
  ),
  starts_on date NOT NULL,
  ends_on date NOT NULL CHECK (ends_on >= starts_on),
  allowed_start_time time NOT NULL,
  allowed_end_time time NOT NULL CHECK (allowed_end_time > allowed_start_time),
  allowed_weekdays smallint[] NOT NULL
    CHECK (
      cardinality(allowed_weekdays) BETWEEN 1 AND 7
      AND allowed_weekdays <@ ARRAY[1,2,3,4,5,6,7]::smallint[]
    ),
  excluded_dates date[] NOT NULL DEFAULT ARRAY[]::date[],
  debris_terms text NOT NULL CHECK (
    debris_terms = btrim(debris_terms) AND char_length(debris_terms) BETWEEN 1 AND 1000
  ),
  restrictions text CHECK (
    restrictions IS NULL OR (
      restrictions = btrim(restrictions) AND char_length(restrictions) <= 2000
    )
  ),
  payer_shares jsonb NOT NULL CHECK (jsonb_typeof(payer_shares) = 'array'),
  owner_notification_reference text CHECK (
    owner_notification_reference IS NULL OR (
      owner_notification_reference = btrim(owner_notification_reference)
      AND char_length(owner_notification_reference) BETWEEN 1 AND 160
    )
  ),
  work_evidence_reference text NOT NULL CHECK (
    work_evidence_reference = btrim(work_evidence_reference)
    AND char_length(work_evidence_reference) BETWEEN 1 AND 500
  ),
  tenant_schedule_confirmed boolean NOT NULL DEFAULT false,
  before_inspection_passed boolean NOT NULL DEFAULT false,
  work_closed boolean NOT NULL DEFAULT false,
  status text NOT NULL DEFAULT 'proposed' CHECK (status IN (
    'proposed', 'approved', 'suspended', 'expired', 'refused', 'closed'
  )),
  reason text CHECK (
    reason IS NULL OR (
      reason = btrim(reason) AND char_length(reason) BETWEEN 1 AND 1000
    )
  ),
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  client_request_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  created_by uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_by uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  CONSTRAINT tenancy_work_permits_application_fkey
    FOREIGN KEY (society_id, application_id)
    REFERENCES public.tenancy_applications (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT tenancy_work_permits_unit_fkey
    FOREIGN KEY (society_id, unit_id) REFERENCES public.units (society_id, id)
    ON DELETE RESTRICT,
  CONSTRAINT tenancy_work_permits_occupancy_fkey
    FOREIGN KEY (society_id, occupancy_id)
    REFERENCES public.unit_occupants (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT tenancy_work_permits_applicant_fkey
    FOREIGN KEY (society_id, applicant_membership_id)
    REFERENCES public.memberships (society_id, id) ON DELETE RESTRICT,
  UNIQUE (society_id, id),
  UNIQUE (society_id, created_by, client_request_id)
);
CREATE UNIQUE INDEX tenancy_work_permits_live_application_idx
  ON public.tenancy_work_permits (society_id, application_id)
  WHERE status IN ('proposed', 'approved', 'suspended');
CREATE INDEX tenancy_work_permits_scope_idx
  ON public.tenancy_work_permits (society_id, status, starts_on, ends_on, unit_id);

CREATE TABLE public.tenancy_permit_decisions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  society_id uuid NOT NULL REFERENCES public.societies (id) ON DELETE RESTRICT,
  permit_id uuid NOT NULL,
  membership_id uuid,
  kind text NOT NULL CHECK (
    kind IN ('payer', 'tenant_schedule', 'owner_notification')
  ),
  version integer NOT NULL CHECK (version > 0),
  accepted boolean NOT NULL DEFAULT true,
  amount_paise bigint CHECK (amount_paise >= 0),
  outside_reference text CHECK (
    outside_reference IS NULL OR (
      outside_reference = btrim(outside_reference)
      AND char_length(outside_reference) BETWEEN 1 AND 160
    )
  ),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  created_by uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  CONSTRAINT tenancy_permit_decisions_permit_fkey
    FOREIGN KEY (society_id, permit_id)
    REFERENCES public.tenancy_work_permits (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT tenancy_permit_decisions_member_fkey
    FOREIGN KEY (society_id, membership_id)
    REFERENCES public.memberships (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT tenancy_permit_decisions_shape_check CHECK (
    (kind = 'owner_notification' AND membership_id IS NULL)
    OR (kind <> 'owner_notification' AND membership_id IS NOT NULL)
  ),
  UNIQUE (society_id, id)
);
CREATE INDEX tenancy_permit_decisions_scope_idx
  ON public.tenancy_permit_decisions (
    society_id, permit_id, version, kind, membership_id
  );
CREATE UNIQUE INDEX tenancy_permit_decisions_one_version_idx
  ON public.tenancy_permit_decisions (society_id, permit_id, version, kind, membership_id)
  WHERE membership_id IS NOT NULL;

CREATE TABLE public.tenancy_permit_workers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  society_id uuid NOT NULL REFERENCES public.societies (id) ON DELETE RESTRICT,
  permit_id uuid NOT NULL,
  name text NOT NULL CHECK (
    name = btrim(name) AND char_length(name) BETWEEN 1 AND 120
  ),
  trade text NOT NULL CHECK (
    trade = btrim(trade) AND char_length(trade) BETWEEN 1 AND 120
  ),
  active boolean NOT NULL DEFAULT true,
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  approved_at timestamptz,
  removed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  created_by uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  CONSTRAINT tenancy_permit_workers_permit_fkey
    FOREIGN KEY (society_id, permit_id)
    REFERENCES public.tenancy_work_permits (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT tenancy_permit_workers_active_check CHECK (
    (active AND removed_at IS NULL) OR (NOT active AND removed_at IS NOT NULL)
  ),
  UNIQUE (society_id, id)
);
CREATE UNIQUE INDEX tenancy_permit_workers_name_trade_idx
  ON public.tenancy_permit_workers (society_id, permit_id, lower(name), lower(trade))
  WHERE active;
CREATE INDEX tenancy_permit_workers_scope_idx
  ON public.tenancy_permit_workers (society_id, permit_id, active, name);

CREATE TABLE public.tenancy_permit_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  society_id uuid NOT NULL REFERENCES public.societies (id) ON DELETE RESTRICT,
  permit_id uuid NOT NULL,
  action text NOT NULL CHECK (action IN (
    'proposed', 'confirmed', 'approved', 'refused', 'suspended', 'resumed',
    'extended', 'exception_added', 'roster_changed', 'expired', 'closed'
  )),
  version integer NOT NULL CHECK (version > 0),
  reason text CHECK (
    reason IS NULL OR (
      reason = btrim(reason) AND char_length(reason) BETWEEN 1 AND 1000
    )
  ),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  created_by uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  CONSTRAINT tenancy_permit_events_permit_fkey
    FOREIGN KEY (society_id, permit_id)
    REFERENCES public.tenancy_work_permits (society_id, id) ON DELETE RESTRICT,
  UNIQUE (society_id, id)
);
CREATE INDEX tenancy_permit_events_scope_idx
  ON public.tenancy_permit_events (society_id, permit_id, created_at, id);

DO $$
DECLARE
  table_name text;
BEGIN
  FOREACH table_name IN ARRAY ARRAY[
    'tenancy_work_permits', 'tenancy_permit_decisions',
    'tenancy_permit_workers', 'tenancy_permit_events'
  ] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', table_name);
    EXECUTE format(
      'REVOKE ALL ON public.%I FROM PUBLIC, anon, authenticated, service_role',
      table_name
    );
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR ALL TO authenticated USING (false) WITH CHECK (false)',
      table_name || '_no_direct_access',
      table_name
    );
  END LOOP;
END;
$$;
CREATE TRIGGER tenancy_work_permits_set_updated_at
  BEFORE UPDATE ON public.tenancy_work_permits
  FOR EACH ROW EXECUTE FUNCTION private.set_updated_at_and_actor();
CREATE TRIGGER tenancy_permit_decisions_immutable
  BEFORE UPDATE OR DELETE ON public.tenancy_permit_decisions
  FOR EACH ROW EXECUTE FUNCTION private.reject_append_only_mutation();
CREATE TRIGGER tenancy_permit_decisions_no_truncate
  BEFORE TRUNCATE ON public.tenancy_permit_decisions
  FOR EACH STATEMENT EXECUTE FUNCTION private.reject_append_only_mutation();
CREATE TRIGGER tenancy_permit_events_immutable
  BEFORE UPDATE OR DELETE ON public.tenancy_permit_events
  FOR EACH ROW EXECUTE FUNCTION private.reject_append_only_mutation();
CREATE TRIGGER tenancy_permit_events_no_truncate
  BEFORE TRUNCATE ON public.tenancy_permit_events
  FOR EACH STATEMENT EXECUTE FUNCTION private.reject_append_only_mutation();

CREATE FUNCTION private.tenancy_permit_can_read(
  p_society_id uuid, p_permit public.tenancy_work_permits
)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT private.has_role(p_society_id, ARRAY['admin']::text[])
    OR EXISTS (
      SELECT 1 FROM public.memberships AS membership
      WHERE membership.society_id = p_society_id
        AND membership.id = p_permit.applicant_membership_id
        AND membership.user_id = auth.uid()
        AND membership.status = 'active'
        AND 'resident' = ANY(membership.roles)
    )
    OR EXISTS (
      SELECT 1 FROM public.unit_occupants AS occupant
      JOIN public.memberships AS membership
        ON membership.society_id = occupant.society_id
       AND membership.id = occupant.membership_id
      WHERE occupant.society_id = p_society_id
        AND occupant.unit_id = p_permit.unit_id
        AND occupant.status = 'active'
        AND occupant.relationship IN ('owner', 'tenant')
        AND membership.user_id = auth.uid()
        AND membership.status = 'active'
    )
$$;
REVOKE ALL ON FUNCTION private.tenancy_permit_can_read(
  uuid, public.tenancy_work_permits
) FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION private.tenancy_permit_payer_ready(
  p_society_id uuid, p_permit public.tenancy_work_permits
)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT NOT EXISTS (
    SELECT 1 FROM jsonb_array_elements(p_permit.payer_shares) AS share
    LEFT JOIN public.unit_occupants AS occupant
      ON occupant.society_id = p_society_id
     AND occupant.membership_id = (share ->> 'membership_id')::uuid
     AND occupant.unit_id = p_permit.unit_id
     AND occupant.relationship = 'owner'
     AND occupant.status = 'active'
    WHERE (share ->> 'amount_paise')::bigint > 0
      AND (
        occupant.id IS NULL
        OR NOT EXISTS (
          SELECT 1 FROM public.tenancy_permit_decisions AS decision
          WHERE decision.society_id = p_society_id
            AND decision.permit_id = p_permit.id
            AND decision.version = p_permit.version
            AND decision.kind = 'payer'
            AND decision.membership_id = occupant.membership_id
            AND decision.accepted
            AND decision.amount_paise = (share ->> 'amount_paise')::bigint
        )
      )
  )
$$;
REVOKE ALL ON FUNCTION private.tenancy_permit_payer_ready(
  uuid, public.tenancy_work_permits
) FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION public.tenancy_permit_propose(
  p_society_id uuid, p_application_id uuid, p_scope text,
  p_starts_on date, p_ends_on date, p_allowed_start_time time,
  p_allowed_end_time time, p_allowed_weekdays smallint[],
  p_excluded_dates date[], p_debris_terms text, p_restrictions text,
  p_payer_shares jsonb, p_owner_notification_reference text,
  p_work_evidence_reference text, p_workers jsonb,
  p_before_inspection_passed boolean, p_client_request_id uuid, p_request_id text
)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  application public.tenancy_applications;
  permit public.tenancy_work_permits;
  worker jsonb;
  owner record;
  notified integer := 0;
BEGIN
  PERFORM private.tenancy_authorize(p_society_id, ARRAY['resident']::text[], true);
  SELECT id INTO permit.id FROM public.tenancy_work_permits
  WHERE society_id = p_society_id AND created_by = auth.uid()
    AND client_request_id = p_client_request_id;
  IF FOUND THEN RETURN permit.id; END IF;
  SELECT * INTO application FROM public.tenancy_applications
  WHERE society_id = p_society_id AND id = p_application_id FOR UPDATE;
  IF NOT FOUND OR application.purpose <> 'renovation'
    OR application.status NOT IN ('approved', 'issued')
    OR application.created_by <> auth.uid()
  THEN RAISE EXCEPTION 'Choose your approved renovation application.'
    USING ERRCODE = '23505'; END IF;
  IF p_scope IS NULL OR char_length(btrim(p_scope)) NOT BETWEEN 1 AND 2000
    OR p_starts_on IS NULL OR p_ends_on < p_starts_on
    OR p_allowed_end_time <= p_allowed_start_time
    OR cardinality(p_allowed_weekdays) NOT BETWEEN 1 AND 7
    OR jsonb_typeof(p_payer_shares) <> 'array'
    OR jsonb_typeof(p_workers) <> 'array'
    OR jsonb_array_length(p_workers) NOT BETWEEN 1 AND 20
    OR p_debris_terms IS NULL OR char_length(btrim(p_debris_terms)) NOT BETWEEN 1 AND 1000
    OR p_work_evidence_reference IS NULL
    OR char_length(btrim(p_work_evidence_reference)) NOT BETWEEN 1 AND 500
  THEN RAISE EXCEPTION 'Enter a bounded scope, schedule, payer plan and roster.'
    USING ERRCODE = '22023'; END IF;
  IF EXISTS (
    SELECT 1 FROM jsonb_array_elements(p_payer_shares) AS share
    WHERE (share ->> 'membership_id') IS NULL
      OR (share ->> 'amount_paise') !~ '^[0-9]+$'
      OR (share ->> 'amount_paise')::bigint NOT BETWEEN 0 AND 100000000000
  ) THEN RAISE EXCEPTION 'Enter valid payer shares.' USING ERRCODE = '22023'; END IF;
  INSERT INTO public.tenancy_work_permits (
    society_id, application_id, unit_id, occupancy_id, applicant_membership_id,
    scope, starts_on, ends_on, allowed_start_time, allowed_end_time,
    allowed_weekdays, excluded_dates, debris_terms, restrictions,
    payer_shares, owner_notification_reference, work_evidence_reference,
    tenant_schedule_confirmed, before_inspection_passed,
    client_request_id, created_by, updated_by
  ) VALUES (
    p_society_id, application.id, application.unit_id, application.occupancy_id,
    application.applicant_membership_id, btrim(p_scope), p_starts_on, p_ends_on,
    p_allowed_start_time, p_allowed_end_time, p_allowed_weekdays,
    coalesce(p_excluded_dates, ARRAY[]::date[]), btrim(p_debris_terms),
    nullif(btrim(p_restrictions), ''), p_payer_shares,
    nullif(btrim(p_owner_notification_reference), ''),
    btrim(p_work_evidence_reference),
    EXISTS (
      SELECT 1 FROM public.unit_occupants AS occupant
      WHERE occupant.society_id = p_society_id
        AND occupant.id = application.occupancy_id
        AND occupant.membership_id = application.applicant_membership_id
        AND occupant.relationship = 'tenant' AND occupant.status = 'active'
    ),
    coalesce(p_before_inspection_passed, false),
    p_client_request_id, auth.uid(), auth.uid()
  ) RETURNING * INTO permit;
  FOR worker IN SELECT value FROM jsonb_array_elements(p_workers) AS value
  LOOP
    IF char_length(btrim(worker ->> 'name')) NOT BETWEEN 1 AND 120
      OR char_length(btrim(worker ->> 'trade')) NOT BETWEEN 1 AND 120
    THEN RAISE EXCEPTION 'Enter each worker name and trade.'
      USING ERRCODE = '22023'; END IF;
    INSERT INTO public.tenancy_permit_workers (
      society_id, permit_id, name, trade, created_by
    ) VALUES (
      p_society_id, permit.id, btrim(worker ->> 'name'),
      btrim(worker ->> 'trade'), auth.uid()
    );
  END LOOP;
  IF EXISTS (
    SELECT 1 FROM public.unit_occupants AS occupant
    WHERE occupant.society_id = p_society_id
      AND occupant.id = application.occupancy_id
      AND occupant.relationship = 'tenant'
      AND occupant.status = 'active'
  ) THEN
    FOR owner IN
      SELECT DISTINCT membership.user_id
      FROM public.unit_occupants AS occupant
      JOIN public.memberships AS membership
        ON membership.society_id = occupant.society_id
       AND membership.id = occupant.membership_id
      WHERE occupant.society_id = p_society_id
        AND occupant.unit_id = application.unit_id
        AND occupant.relationship = 'owner'
        AND occupant.status = 'active'
        AND membership.status = 'active'
        AND membership.user_id IS NOT NULL
    LOOP
      PERFORM private.create_notification(
        p_society_id, owner.user_id, 'tenancy_permit_owner_notification',
        'Renovation proposed',
        'A tenant proposed renovation for your unit. Review the scope and work window.',
        'tenancy_permit', permit.id, p_request_id
      );
      notified := notified + 1;
    END LOOP;
    IF notified = 0 AND nullif(btrim(p_owner_notification_reference), '') IS NULL THEN
      RAISE EXCEPTION 'Notify all active owners or record an outside notification reference.'
        USING ERRCODE = '23505';
    END IF;
    IF notified > 0 THEN
      INSERT INTO public.tenancy_permit_decisions (
        society_id, permit_id, kind, version, outside_reference, created_by
      ) VALUES (
        p_society_id, permit.id, 'owner_notification', permit.version,
        'In-app notification sent to all active owners', auth.uid()
      );
    END IF;
  END IF;
  INSERT INTO public.tenancy_permit_events (
    society_id, permit_id, action, version, created_by
  ) VALUES (p_society_id, permit.id, 'proposed', permit.version, auth.uid());
  RETURN permit.id;
END;
$$;

CREATE FUNCTION public.tenancy_permit_confirm(
  p_society_id uuid, p_permit_id uuid, p_expected_version integer,
  p_kind text, p_accepted boolean, p_outside_reference text, p_request_id text
)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  permit public.tenancy_work_permits;
  membership public.memberships;
  event_id uuid;
  amount_paise bigint;
BEGIN
  PERFORM private.tenancy_authorize(p_society_id, ARRAY['resident', 'admin']::text[], true);
  SELECT * INTO permit FROM public.tenancy_work_permits
  WHERE society_id = p_society_id AND id = p_permit_id FOR UPDATE;
  IF NOT FOUND OR permit.status <> 'proposed'
    OR NOT private.tenancy_permit_can_read(p_society_id, permit)
  THEN RAISE EXCEPTION 'Permit not found.' USING ERRCODE = 'P0002'; END IF;
  PERFORM private.tenancy_assert_version(permit.version, p_expected_version);
  IF p_kind = 'owner_notification' THEN
    IF NOT private.has_role(p_society_id, ARRAY['admin']::text[])
      OR nullif(btrim(p_outside_reference), '') IS NULL
    THEN RAISE EXCEPTION 'An administrator must record an outside owner notification.'
      USING ERRCODE = '42501'; END IF;
    INSERT INTO public.tenancy_permit_decisions (
      society_id, permit_id, kind, version, outside_reference, created_by
    ) VALUES (
      p_society_id, permit.id, 'owner_notification', permit.version,
      btrim(p_outside_reference), auth.uid()
    );
    RETURN permit.id;
  END IF;
  SELECT * INTO membership FROM public.memberships
  WHERE society_id = p_society_id AND user_id = auth.uid()
    AND status = 'active' AND 'resident' = ANY(roles)
  ORDER BY id LIMIT 1;
  IF NOT FOUND THEN RAISE EXCEPTION 'Current resident authority is required.'
    USING ERRCODE = '42501'; END IF;
  IF p_kind = 'payer' THEN
    SELECT (share ->> 'amount_paise')::bigint INTO amount_paise
    FROM jsonb_array_elements(permit.payer_shares) AS share
    WHERE (share ->> 'membership_id')::uuid = membership.id
    AND EXISTS (
      SELECT 1 FROM public.unit_occupants AS owner
      WHERE owner.society_id = p_society_id AND owner.unit_id = permit.unit_id
        AND owner.membership_id = membership.id
        AND owner.relationship = 'owner' AND owner.status = 'active'
    );
    IF amount_paise IS NULL THEN
      RAISE EXCEPTION 'Only a named active owner may accept their payer amount.'
        USING ERRCODE = '42501';
    END IF;
  ELSIF p_kind = 'tenant_schedule' THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.unit_occupants AS occupant
      WHERE occupant.society_id = p_society_id AND occupant.unit_id = permit.unit_id
        AND occupant.membership_id = membership.id
        AND occupant.relationship = 'tenant' AND occupant.status = 'active'
    ) THEN RAISE EXCEPTION 'The current tenant must confirm the work schedule.'
      USING ERRCODE = '42501'; END IF;
    UPDATE public.tenancy_work_permits
    SET tenant_schedule_confirmed = true
    WHERE id = permit.id RETURNING * INTO permit;
  ELSE RAISE EXCEPTION 'Choose a payer or tenant schedule confirmation.'
    USING ERRCODE = '22023'; END IF;
  INSERT INTO public.tenancy_permit_decisions (
    society_id, permit_id, membership_id, kind, version, accepted,
    amount_paise, outside_reference, created_by
  ) VALUES (
    p_society_id, permit.id, membership.id, p_kind, permit.version,
    p_accepted, amount_paise, nullif(btrim(p_outside_reference), ''), auth.uid()
  ) ON CONFLICT (society_id, permit_id, version, kind, membership_id)
    WHERE membership_id IS NOT NULL
  DO UPDATE SET accepted = excluded.accepted, amount_paise = excluded.amount_paise
  RETURNING id INTO event_id;
  INSERT INTO public.tenancy_permit_events (
    society_id, permit_id, action, version, created_by
  ) VALUES (p_society_id, permit.id, 'confirmed', permit.version, auth.uid());
  RETURN event_id;
END;
$$;

CREATE FUNCTION public.tenancy_permit_decide(
  p_society_id uuid, p_permit_id uuid, p_expected_version integer,
  p_decision text, p_reason text, p_request_id text
)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  permit public.tenancy_work_permits;
  applicant public.unit_occupants;
BEGIN
  PERFORM private.tenancy_authorize(p_society_id, ARRAY['admin']::text[], true);
  SELECT * INTO permit FROM public.tenancy_work_permits
  WHERE society_id = p_society_id AND id = p_permit_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Permit not found.' USING ERRCODE = 'P0002'; END IF;
  PERFORM private.tenancy_assert_version(permit.version, p_expected_version);
  SELECT * INTO applicant FROM public.unit_occupants
  WHERE society_id = p_society_id AND id = permit.occupancy_id
    AND status = 'active' AND membership_id = permit.applicant_membership_id;
  IF p_decision NOT IN ('approved', 'refused')
    OR (p_decision = 'refused' AND nullif(btrim(p_reason), '') IS NULL)
    OR permit.status <> 'proposed'
  THEN RAISE EXCEPTION 'The permit cannot receive this decision.'
    USING ERRCODE = '23505'; END IF;
  IF p_decision = 'approved' AND (
    applicant.id IS NULL OR NOT permit.before_inspection_passed
    OR NOT permit.tenant_schedule_confirmed
    OR NOT private.tenancy_permit_payer_ready(p_society_id, permit)
    OR (
      permit.owner_notification_reference IS NULL
      AND NOT EXISTS (
        SELECT 1 FROM public.tenancy_permit_decisions AS decision
        WHERE decision.permit_id = permit.id AND decision.version = permit.version
          AND decision.kind = 'owner_notification'
      )
    )
  ) THEN RAISE EXCEPTION 'Current payer, owner notification, schedule and before-check are required.'
    USING ERRCODE = '23505'; END IF;
  UPDATE public.tenancy_work_permits
  SET status = p_decision, reason = nullif(btrim(p_reason), ''),
    version = version + 1
  WHERE id = permit.id RETURNING * INTO permit;
  UPDATE public.tenancy_permit_workers
  SET approved_at = clock_timestamp(), version = version + 1
  WHERE society_id = p_society_id AND permit_id = permit.id AND active;
  INSERT INTO public.tenancy_permit_events (
    society_id, permit_id, action, version, reason, created_by
  ) VALUES (
    p_society_id, permit.id, p_decision, permit.version,
    nullif(btrim(p_reason), ''), auth.uid()
  );
  RETURN permit.id;
END;
$$;

CREATE FUNCTION public.tenancy_permit_change(
  p_society_id uuid, p_permit_id uuid, p_expected_version integer,
  p_action text, p_reason text, p_starts_on date, p_ends_on date,
  p_allowed_start_time time, p_allowed_end_time time, p_workers jsonb,
  p_request_id text
)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  permit public.tenancy_work_permits;
  worker jsonb;
BEGIN
  PERFORM private.tenancy_authorize(p_society_id, ARRAY['admin']::text[], true);
  SELECT * INTO permit FROM public.tenancy_work_permits
  WHERE society_id = p_society_id AND id = p_permit_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Permit not found.' USING ERRCODE = 'P0002'; END IF;
  PERFORM private.tenancy_assert_version(permit.version, p_expected_version);
  IF nullif(btrim(p_reason), '') IS NULL THEN
    RAISE EXCEPTION 'Record the permit change reason.' USING ERRCODE = '22023';
  END IF;
  IF p_action = 'suspend' THEN
    IF permit.status <> 'approved' THEN
      RAISE EXCEPTION 'Only an approved permit can be suspended.'
        USING ERRCODE = '23505'; END IF;
    UPDATE public.tenancy_work_permits
    SET status = 'suspended', reason = btrim(p_reason), version = version + 1
    WHERE id = permit.id RETURNING * INTO permit;
  ELSIF p_action = 'resume' THEN
    IF permit.status <> 'suspended'
      OR permit.ends_on < private.housekeeping_local_date(p_society_id)
      OR NOT permit.before_inspection_passed
      OR NOT private.tenancy_permit_payer_ready(p_society_id, permit)
      OR NOT permit.tenant_schedule_confirmed
      OR (
        permit.owner_notification_reference IS NULL
        AND NOT EXISTS (
          SELECT 1 FROM public.tenancy_permit_decisions AS decision
          WHERE decision.permit_id = permit.id
            AND decision.version = permit.version
            AND decision.kind = 'owner_notification'
        )
      )
    THEN RAISE EXCEPTION 'The suspended permit has no valid basis for resume.'
      USING ERRCODE = '23505'; END IF;
    UPDATE public.tenancy_work_permits
    SET status = 'approved', reason = btrim(p_reason), version = version + 1
    WHERE id = permit.id RETURNING * INTO permit;
  ELSIF p_action IN ('extend', 'exception') THEN
    IF p_starts_on IS NULL OR p_ends_on IS NULL OR p_ends_on < p_starts_on
      OR p_allowed_start_time IS NULL OR p_allowed_end_time <= p_allowed_start_time
    THEN RAISE EXCEPTION 'Enter the exact exception or extension window.'
      USING ERRCODE = '22023'; END IF;
    UPDATE public.tenancy_work_permits
    SET starts_on = p_starts_on, ends_on = p_ends_on,
      allowed_start_time = p_allowed_start_time,
      allowed_end_time = p_allowed_end_time, status = 'suspended',
      reason = btrim(p_reason), tenant_schedule_confirmed = false,
      version = version + 1
    WHERE id = permit.id RETURNING * INTO permit;
  ELSIF p_action = 'roster' THEN
    IF jsonb_typeof(p_workers) <> 'array'
      OR jsonb_array_length(p_workers) NOT BETWEEN 1 AND 20
    THEN RAISE EXCEPTION 'Provide one to twenty approved workers.'
      USING ERRCODE = '22023'; END IF;
    UPDATE public.tenancy_permit_workers
    SET active = false, removed_at = clock_timestamp(), version = version + 1
    WHERE society_id = p_society_id AND permit_id = permit.id AND active;
    FOR worker IN SELECT value FROM jsonb_array_elements(p_workers)
    LOOP
      INSERT INTO public.tenancy_permit_workers (
        society_id, permit_id, name, trade, created_by
      ) VALUES (
        p_society_id, permit.id, btrim(worker ->> 'name'),
        btrim(worker ->> 'trade'), auth.uid()
      );
    END LOOP;
    UPDATE public.tenancy_work_permits
    SET status = 'suspended', reason = btrim(p_reason),
      tenant_schedule_confirmed = false, version = version + 1
    WHERE id = permit.id RETURNING * INTO permit;
  ELSE RAISE EXCEPTION 'Choose a permit change.' USING ERRCODE = '22023';
  END IF;
  INSERT INTO public.tenancy_permit_events (
    society_id, permit_id, action, version, reason, created_by
  ) VALUES (
    p_society_id, permit.id,
    CASE p_action WHEN 'extend' THEN 'extended'
      WHEN 'exception' THEN 'exception_added'
      WHEN 'roster' THEN 'roster_changed'
      WHEN 'suspend' THEN 'suspended'
      WHEN 'resume' THEN 'resumed' ELSE p_action END,
    permit.version, btrim(p_reason), auth.uid()
  );
  RETURN permit.id;
END;
$$;

CREATE FUNCTION public.tenancy_permits_get(p_society_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  is_admin boolean;
  is_supervisor boolean;
BEGIN
  PERFORM private.tenancy_authorize(
    p_society_id, ARRAY['admin', 'resident', 'hk_supervisor']::text[], false
  );
  is_admin := private.has_role(p_society_id, ARRAY['admin']::text[]);
  is_supervisor := private.has_role(p_society_id, ARRAY['hk_supervisor']::text[]);
  RETURN jsonb_build_object(
    'today', private.housekeeping_local_date(p_society_id),
    'visitor_enabled', private.module_enabled(p_society_id, 'visitor'),
    'can_manage', is_admin,
    'can_apply', private.has_role(p_society_id, ARRAY['resident']::text[]),
    'can_write', private.society_writable(p_society_id),
    'households', CASE WHEN is_admin OR is_supervisor THEN '[]'::jsonb ELSE coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'membership_id', occupant.membership_id,
        'unit_id', occupant.unit_id,
        'name', coalesce(profile.full_name, profile.email),
        'relationship', occupant.relationship
      ) ORDER BY unit.number, occupant.relationship, profile.full_name)
      FROM public.unit_occupants AS occupant
      JOIN public.units AS unit
        ON unit.society_id = occupant.society_id AND unit.id = occupant.unit_id
      JOIN public.memberships AS membership
        ON membership.society_id = occupant.society_id
       AND membership.id = occupant.membership_id
      LEFT JOIN public.profiles AS profile ON profile.id = membership.user_id
      WHERE occupant.society_id = p_society_id
        AND occupant.status = 'active'
        AND occupant.relationship IN ('owner', 'tenant')
        AND EXISTS (
          SELECT 1 FROM public.tenancy_applications AS application
          WHERE application.society_id = p_society_id
            AND application.unit_id = occupant.unit_id
            AND application.created_by = auth.uid()
            AND application.purpose = 'renovation'
        )
    ), '[]'::jsonb) END,
    'permits', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'id', permit.id, 'application_id', permit.application_id,
        'unit_id', permit.unit_id, 'unit_number', unit.number,
        'applicant_membership_id', permit.applicant_membership_id,
        'scope', permit.scope, 'starts_on', permit.starts_on,
        'ends_on', permit.ends_on,
        'allowed_start_time', permit.allowed_start_time::text,
        'allowed_end_time', permit.allowed_end_time::text,
        'allowed_weekdays', to_jsonb(permit.allowed_weekdays),
        'excluded_dates', to_jsonb(permit.excluded_dates),
        'debris_terms', permit.debris_terms, 'restrictions', permit.restrictions,
        'status', CASE WHEN permit.status = 'approved'
          AND permit.ends_on < private.housekeeping_local_date(p_society_id)
          THEN 'expired' ELSE permit.status END,
        'version', permit.version,
        'can_manage', is_admin, 'can_confirm',
          NOT is_admin AND private.tenancy_permit_can_read(p_society_id, permit),
        'payer_confirmed', private.tenancy_permit_payer_ready(p_society_id, permit),
        'owner_notified', permit.owner_notification_reference IS NOT NULL
          OR EXISTS (
            SELECT 1 FROM public.tenancy_permit_decisions AS decision
            WHERE decision.permit_id = permit.id
              AND decision.version = permit.version
              AND decision.kind = 'owner_notification'
          ),
        'tenant_schedule_confirmed', permit.tenant_schedule_confirmed,
        'before_inspection_passed', permit.before_inspection_passed,
        'work_closed', permit.work_closed,
        'held_paise', '0', 'disputed_paise', '0',
        'workers', coalesce((
          SELECT jsonb_agg(jsonb_build_object(
            'id', worker.id, 'name', worker.name, 'trade', worker.trade,
            'active', worker.active, 'version', worker.version
          ) ORDER BY worker.name, worker.id)
          FROM public.tenancy_permit_workers AS worker
          WHERE worker.society_id = permit.society_id
            AND worker.permit_id = permit.id
        ), '[]'::jsonb),
        'visits', '[]'::jsonb
      ) ORDER BY permit.starts_on DESC, permit.created_at DESC, permit.id)
      FROM public.tenancy_work_permits AS permit
      JOIN public.units AS unit
        ON unit.society_id = permit.society_id AND unit.id = permit.unit_id
      WHERE permit.society_id = p_society_id
        AND (is_admin OR (
          NOT is_supervisor
          AND private.tenancy_permit_can_read(p_society_id, permit)
        ))
    ), '[]'::jsonb)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.tenancy_permit_propose(
  uuid, uuid, text, date, date, time, time, smallint[], date[], text, text,
  jsonb, text, text, jsonb, boolean, uuid, text
) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.tenancy_permit_confirm(
  uuid, uuid, integer, text, boolean, text, text
) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.tenancy_permit_decide(
  uuid, uuid, integer, text, text, text
) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.tenancy_permit_change(
  uuid, uuid, integer, text, text, date, date, time, time, jsonb, text
) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.tenancy_permits_get(uuid)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.tenancy_permit_propose(
  uuid, uuid, text, date, date, time, time, smallint[], date[], text, text,
  jsonb, text, text, jsonb, boolean, uuid, text
) TO authenticated;
GRANT EXECUTE ON FUNCTION public.tenancy_permit_confirm(
  uuid, uuid, integer, text, boolean, text, text
) TO authenticated;
GRANT EXECUTE ON FUNCTION public.tenancy_permit_decide(
  uuid, uuid, integer, text, text, text
) TO authenticated;
GRANT EXECUTE ON FUNCTION public.tenancy_permit_change(
  uuid, uuid, integer, text, text, date, date, time, time, jsonb, text
) TO authenticated;
GRANT EXECUTE ON FUNCTION public.tenancy_permits_get(uuid)
  TO authenticated;
