-- Bind revocable renovation workers to ordinary one-use Visitor pre-approvals.
CREATE TABLE public.tenancy_permit_visits (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  society_id uuid NOT NULL REFERENCES public.societies (id) ON DELETE RESTRICT,
  permit_id uuid NOT NULL,
  worker_id uuid NOT NULL,
  approval_id uuid NOT NULL,
  roster_version integer NOT NULL CHECK (roster_version > 0),
  permit_version integer NOT NULL CHECK (permit_version > 0),
  visit_on date NOT NULL,
  state text NOT NULL DEFAULT 'ready',
  checked_in_at timestamptz,
  checked_out_at timestamptz,
  invalidated_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  created_by uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  CONSTRAINT tenancy_permit_visits_permit_fkey
    FOREIGN KEY (society_id, permit_id)
    REFERENCES public.tenancy_work_permits (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT tenancy_permit_visits_worker_fkey
    FOREIGN KEY (society_id, worker_id)
    REFERENCES public.tenancy_permit_workers (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT tenancy_permit_visits_approval_fkey
    FOREIGN KEY (society_id, approval_id)
    REFERENCES public.visitor_pre_approvals (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT tenancy_permit_visits_state_check CHECK (
    state IN ('ready', 'inside', 'checked_out', 'invalidated')
    AND (state <> 'inside' OR checked_in_at IS NOT NULL)
    AND (state <> 'checked_out' OR checked_out_at IS NOT NULL)
    AND (state <> 'invalidated' OR invalidated_at IS NOT NULL)
  ),
  UNIQUE (society_id, id),
  UNIQUE (society_id, approval_id)
);
CREATE UNIQUE INDEX tenancy_permit_visits_one_open_idx
  ON public.tenancy_permit_visits (society_id, permit_id, worker_id, visit_on)
  WHERE state IN ('ready', 'inside');
CREATE INDEX tenancy_permit_visits_scope_idx
  ON public.tenancy_permit_visits (
    society_id, permit_id, visit_on, state, id
  );
CREATE INDEX tenancy_permit_visits_worker_idx
  ON public.tenancy_permit_visits (society_id, worker_id, visit_on DESC);
ALTER TABLE public.tenancy_permit_visits ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.tenancy_permit_visits
  FROM PUBLIC, anon, authenticated, service_role;
CREATE POLICY tenancy_permit_visits_no_direct_access
  ON public.tenancy_permit_visits FOR ALL TO authenticated
  USING (false) WITH CHECK (false);
CREATE TRIGGER tenancy_permit_visits_immutable
  BEFORE DELETE ON public.tenancy_permit_visits
  FOR EACH ROW EXECUTE FUNCTION private.reject_append_only_mutation();
CREATE TRIGGER tenancy_permit_visits_no_truncate
  BEFORE TRUNCATE ON public.tenancy_permit_visits
  FOR EACH STATEMENT EXECUTE FUNCTION private.reject_append_only_mutation();

CREATE FUNCTION private.tenancy_permit_pass_valid(
  p_approval public.visitor_pre_approvals, p_at timestamptz
)
RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  visit public.tenancy_permit_visits;
  permit public.tenancy_work_permits;
  worker public.tenancy_permit_workers;
  occupancy public.unit_occupants;
  local_date date;
  local_time time;
BEGIN
  SELECT * INTO visit FROM public.tenancy_permit_visits
  WHERE society_id = p_approval.society_id AND approval_id = p_approval.id;
  IF NOT FOUND THEN RETURN true; END IF;
  SELECT * INTO permit FROM public.tenancy_work_permits
  WHERE society_id = visit.society_id AND id = visit.permit_id;
  SELECT * INTO worker FROM public.tenancy_permit_workers
  WHERE society_id = visit.society_id AND id = visit.worker_id;
  SELECT * INTO occupancy FROM public.unit_occupants
  WHERE society_id = permit.society_id AND id = permit.occupancy_id;
  SELECT (p_at AT TIME ZONE society.timezone)::date,
    (p_at AT TIME ZONE society.timezone)::time
  INTO local_date, local_time
  FROM public.societies AS society WHERE society.id = p_approval.society_id;
  RETURN visit.state = 'ready'
    AND permit.status = 'approved'
    AND permit.version = visit.permit_version
    AND worker.active AND worker.version = visit.roster_version
    AND occupancy.status = 'active'
    AND occupancy.membership_id = permit.applicant_membership_id
    AND visit.visit_on = local_date
    AND local_date BETWEEN permit.starts_on AND permit.ends_on
    AND extract(isodow FROM local_date)::integer = ANY(permit.allowed_weekdays)
    AND NOT local_date = ANY(coalesce(permit.excluded_dates, ARRAY[]::date[]))
    AND local_time BETWEEN permit.allowed_start_time AND permit.allowed_end_time
    AND p_approval.status = 'active'
    AND p_approval.valid_from <= p_at AND p_approval.valid_to > p_at;
END;
$$;
REVOKE ALL ON FUNCTION private.tenancy_permit_pass_valid(
  public.visitor_pre_approvals, timestamptz
) FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION public.tenancy_permit_passes_prepare(
  p_society_id uuid, p_permit_id uuid, p_visit_on date,
  p_worker_ids uuid[], p_expected_version integer,
  p_client_request_id uuid, p_request_id text
)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  permit public.tenancy_work_permits;
  worker public.tenancy_permit_workers;
  selected_worker_id uuid;
  approval public.visitor_pre_approvals;
  visit public.tenancy_permit_visits;
  society public.societies;
  valid_from timestamptz;
  valid_to timestamptz;
  generated_code text;
  attempt integer;
  result jsonb := '[]'::jsonb;
BEGIN
  PERFORM private.tenancy_authorize(p_society_id, ARRAY['resident']::text[], true);
  IF NOT private.module_enabled(p_society_id, 'visitor')
    OR NOT private.module_enabled(p_society_id, 'tenancy')
  THEN RAISE EXCEPTION 'Visitor and Tenancy must be enabled for app passes.'
    USING ERRCODE = '42501'; END IF;
  IF p_visit_on IS NULL OR p_worker_ids IS NULL
    OR cardinality(p_worker_ids) NOT BETWEEN 1 AND 20
  THEN RAISE EXCEPTION 'Select one to twenty workers for one day.'
    USING ERRCODE = '22023'; END IF;
  SELECT * INTO permit FROM public.tenancy_work_permits
  WHERE society_id = p_society_id AND id = p_permit_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Permit not found.' USING ERRCODE = 'P0002'; END IF;
  PERFORM private.tenancy_assert_version(permit.version, p_expected_version);
  IF permit.status <> 'approved' OR NOT private.tenancy_permit_can_read(
    p_society_id, permit
  ) OR NOT EXISTS (
    SELECT 1 FROM public.unit_occupants AS occupant
    JOIN public.memberships AS membership
      ON membership.society_id = occupant.society_id
     AND membership.id = occupant.membership_id
    WHERE occupant.society_id = p_society_id
      AND occupant.unit_id = permit.unit_id
      AND occupant.status = 'active' AND occupant.is_approver
      AND membership.user_id = auth.uid() AND membership.status = 'active'
  ) THEN RAISE EXCEPTION 'Active unit approver access is required.'
    USING ERRCODE = '42501'; END IF;
  SELECT * INTO society FROM public.societies WHERE id = p_society_id;
  IF p_visit_on NOT BETWEEN permit.starts_on AND permit.ends_on
    OR extract(isodow FROM p_visit_on)::integer <> ALL(permit.allowed_weekdays)
    OR p_visit_on = ANY(coalesce(permit.excluded_dates, ARRAY[]::date[]))
  THEN RAISE EXCEPTION 'Choose a permitted local work day.'
    USING ERRCODE = '23514'; END IF;
  valid_from := (p_visit_on + permit.allowed_start_time) AT TIME ZONE society.timezone;
  valid_to := (p_visit_on + permit.allowed_end_time) AT TIME ZONE society.timezone;
  IF cardinality(p_worker_ids) <> (
    SELECT count(*) FROM public.tenancy_permit_workers
    WHERE society_id = p_society_id AND permit_id = permit.id
      AND id = ANY(p_worker_ids) AND active
  ) THEN RAISE EXCEPTION 'Every selected worker must be on the approved roster.'
    USING ERRCODE = '23505'; END IF;
  FOREACH selected_worker_id IN ARRAY p_worker_ids
  LOOP
    SELECT * INTO visit FROM public.tenancy_permit_visits
    WHERE society_id = p_society_id AND permit_id = permit.id
      AND visit.worker_id = selected_worker_id AND visit_on = p_visit_on
      AND state IN ('ready', 'inside')
    ORDER BY created_at DESC, id DESC LIMIT 1 FOR UPDATE;
    IF FOUND THEN
      SELECT * INTO approval FROM public.visitor_pre_approvals
      WHERE society_id = p_society_id AND id = visit.approval_id;
      result := result || jsonb_build_array(jsonb_build_object(
        'visit_id', visit.id, 'worker_id', selected_worker_id,
        'code', approval.code, 'state', visit.state
      ));
      CONTINUE;
    END IF;
    SELECT * INTO worker FROM public.tenancy_permit_workers
    WHERE society_id = p_society_id AND permit_id = permit.id
      AND id = selected_worker_id AND active;
    attempt := 0;
    LOOP
      attempt := attempt + 1;
      generated_code := lpad(floor(random() * 1000000)::integer::text, 6, '0');
      BEGIN
        INSERT INTO public.visitor_pre_approvals (
          society_id, unit_id, visitor_name, valid_from, valid_to,
          code, created_by
        ) VALUES (
          p_society_id, permit.unit_id, worker.name, valid_from, valid_to,
          generated_code, auth.uid()
        ) RETURNING * INTO approval;
        EXIT;
      EXCEPTION WHEN unique_violation THEN
        IF attempt >= 20 THEN
          RAISE EXCEPTION 'Could not allocate a unique pass.' USING ERRCODE = '23505';
        END IF;
      END;
    END LOOP;
    INSERT INTO public.tenancy_permit_visits (
      society_id, permit_id, worker_id, approval_id,
      roster_version, permit_version, visit_on, created_by
    ) VALUES (
      p_society_id, permit.id, worker.id, approval.id,
      worker.version, permit.version, p_visit_on, auth.uid()
    ) RETURNING * INTO visit;
    result := result || jsonb_build_array(jsonb_build_object(
      'visit_id', visit.id, 'worker_id', worker.id,
      'code', approval.code, 'state', 'ready'
    ));
  END LOOP;
  INSERT INTO public.audit_logs (
    society_id, actor_id, actor_role, action, entity_type, entity_id,
    "after", request_id
  ) VALUES (
    p_society_id, auth.uid(), 'resident', 'tenancy.permit.pass.prepare',
    'tenancy_work_permit', permit.id::text,
    jsonb_build_object('visit_on', p_visit_on, 'count', jsonb_array_length(result)),
    p_request_id
  );
  RETURN result;
END;
$$;

CREATE FUNCTION private.tenancy_permit_invalidate_unused()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NEW.status <> 'approved' OR NEW.version <> OLD.version THEN
    UPDATE public.visitor_pre_approvals AS approval
    SET status = 'cancelled'
    FROM public.tenancy_permit_visits AS visit
    WHERE visit.approval_id = approval.id
      AND visit.permit_id = NEW.id
      AND visit.state = 'ready' AND approval.status = 'active';
    UPDATE public.tenancy_permit_visits AS visit
    SET state = 'invalidated', invalidated_at = clock_timestamp()
    WHERE visit.state = 'ready' AND visit.permit_id = NEW.id;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION private.tenancy_permit_invalidate_unused()
  FROM PUBLIC, anon, authenticated, service_role;
CREATE FUNCTION private.tenancy_permit_worker_invalidate_unused()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NEW.version <> OLD.version THEN
    UPDATE public.visitor_pre_approvals AS approval
    SET status = 'cancelled'
    FROM public.tenancy_permit_visits AS visit
    WHERE visit.approval_id = approval.id
      AND visit.worker_id = NEW.id
      AND visit.state = 'ready' AND approval.status = 'active';
    UPDATE public.tenancy_permit_visits AS visit
    SET state = 'invalidated', invalidated_at = clock_timestamp()
    WHERE visit.state = 'ready' AND visit.worker_id = NEW.id;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION private.tenancy_permit_worker_invalidate_unused()
  FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER tenancy_work_permits_invalidate_passes
  AFTER UPDATE ON public.tenancy_work_permits
  FOR EACH ROW EXECUTE FUNCTION private.tenancy_permit_invalidate_unused();
CREATE TRIGGER tenancy_permit_workers_invalidate_passes
  AFTER UPDATE ON public.tenancy_permit_workers
  FOR EACH ROW EXECUTE FUNCTION private.tenancy_permit_worker_invalidate_unused();

CREATE OR REPLACE FUNCTION public.visitor_pre_approval_validate(
  p_actor_id uuid, p_society_id uuid, p_code text, p_request_id text
)
RETURNS TABLE (
  reason text, visitor_name text, unit_id uuid, valid_from timestamptz,
  valid_to timestamptz, vehicle_no text, approval_id uuid
)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  approval public.visitor_pre_approvals;
BEGIN
  IF NOT private.user_has_role(p_society_id, ARRAY['guard']::text[], p_actor_id)
    OR NOT private.module_enabled(p_society_id, 'visitor')
  THEN RAISE EXCEPTION 'Visitor gate access is required.' USING ERRCODE = '42501'; END IF;
  SELECT * INTO approval FROM public.visitor_pre_approvals AS item
  WHERE item.society_id = p_society_id AND item.code = p_code
  ORDER BY item.created_at DESC LIMIT 1;
  IF NOT FOUND THEN
    RETURN QUERY SELECT 'invalid'::text, NULL::text, NULL::uuid,
      NULL::timestamptz, NULL::timestamptz, NULL::text, NULL::uuid;
    RETURN;
  END IF;
  IF approval.status = 'used' THEN
    RETURN QUERY SELECT 'already_used'::text, NULL::text, NULL::uuid,
      NULL::timestamptz, NULL::timestamptz, NULL::text, NULL::uuid;
    RETURN;
  END IF;
  IF approval.status <> 'active' THEN
    RETURN QUERY SELECT 'expired'::text, NULL::text, NULL::uuid,
      NULL::timestamptz, NULL::timestamptz, NULL::text, NULL::uuid;
    RETURN;
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.tenancy_permit_visits AS visit
    WHERE visit.society_id = p_society_id AND visit.approval_id = approval.id
  ) AND NOT private.tenancy_permit_pass_valid(approval, clock_timestamp()) THEN
    RETURN QUERY SELECT 'permit_unavailable'::text, NULL::text, NULL::uuid,
      NULL::timestamptz, NULL::timestamptz, NULL::text, NULL::uuid;
    RETURN;
  END IF;
  IF approval.valid_to <= clock_timestamp()
    OR approval.valid_from > clock_timestamp() THEN
    RETURN QUERY SELECT 'expired'::text, NULL::text, NULL::uuid,
      approval.valid_from, approval.valid_to, NULL::text, NULL::uuid;
    RETURN;
  END IF;
  RETURN QUERY SELECT 'valid'::text, approval.visitor_name, approval.unit_id,
    approval.valid_from, approval.valid_to, approval.vehicle_no, approval.id;
END;
$$;

CREATE OR REPLACE FUNCTION public.visitor_pre_approval_check_in(
  p_actor_id uuid, p_society_id uuid, p_code text, p_guard_id uuid, p_request_id text
)
RETURNS public.visitor_entries
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  approval public.visitor_pre_approvals;
  entry public.visitor_entries;
  permit_id uuid;
BEGIN
  IF NOT private.user_has_role(p_society_id, ARRAY['guard']::text[], p_actor_id)
    OR NOT private.module_enabled(p_society_id, 'visitor')
    OR NOT private.society_writable(p_society_id)
  THEN RAISE EXCEPTION 'Visitor gate access is required.' USING ERRCODE = '42501'; END IF;
  SELECT visit.permit_id INTO permit_id
  FROM public.visitor_pre_approvals AS item
  JOIN public.tenancy_permit_visits AS visit
    ON visit.society_id = item.society_id AND visit.approval_id = item.id
  WHERE item.society_id = p_society_id AND item.code = p_code
  ORDER BY item.created_at DESC LIMIT 1;
  IF permit_id IS NOT NULL THEN
    PERFORM 1 FROM public.tenancy_work_permits
    WHERE society_id = p_society_id AND id = permit_id FOR UPDATE;
  END IF;
  SELECT * INTO approval FROM public.visitor_pre_approvals
  WHERE society_id = p_society_id AND code = p_code
  ORDER BY created_at DESC LIMIT 1 FOR UPDATE;
  IF NOT FOUND OR NOT private.tenancy_permit_pass_valid(approval, clock_timestamp())
  THEN RAISE EXCEPTION 'The pre-approval or permit pass is invalid, expired or used.'
    USING ERRCODE = '23514'; END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.guard_roster AS guard_row
    WHERE guard_row.id = p_guard_id AND guard_row.society_id = p_society_id
      AND guard_row.active
      AND (guard_row.membership_id IS NULL OR EXISTS (
        SELECT 1 FROM public.memberships AS membership
        WHERE membership.id = guard_row.membership_id
          AND membership.user_id = p_actor_id AND membership.status = 'active'
      ))
  ) THEN RAISE EXCEPTION 'An identified active guard is required.'
    USING ERRCODE = '42501'; END IF;
  UPDATE public.visitor_pre_approvals SET status = 'used', used_at = clock_timestamp()
  WHERE id = approval.id;
  INSERT INTO public.visitor_entries (
    society_id, unit_id, visitor_name, purpose, vehicle_no, source,
    pre_approval_id, status, decision_source, decided_at, handled_by_guard_id,
    checked_in_at, created_by
  ) VALUES (
    p_society_id, approval.unit_id, approval.visitor_name,
    CASE WHEN EXISTS (
      SELECT 1 FROM public.tenancy_permit_visits
      WHERE approval_id = approval.id
    ) THEN 'service' ELSE 'guest' END,
    approval.vehicle_no, 'pre_approved', approval.id, 'checked_in',
    'pre_approved', clock_timestamp(), p_guard_id, clock_timestamp(), p_actor_id
  ) RETURNING * INTO entry;
  UPDATE public.tenancy_permit_visits
  SET state = 'inside', checked_in_at = clock_timestamp()
  WHERE approval_id = approval.id;
  RETURN entry;
END;
$$;

CREATE FUNCTION private.tenancy_permit_visit_checkout()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NEW.status = 'checked_out' AND OLD.status = 'checked_in' THEN
    UPDATE public.tenancy_permit_visits
    SET state = 'checked_out', checked_out_at = NEW.checked_out_at
    WHERE approval_id = NEW.pre_approval_id AND state = 'inside';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION private.tenancy_permit_visit_checkout()
  FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER visitor_entries_permit_visit_checkout
  AFTER UPDATE ON public.visitor_entries
  FOR EACH ROW EXECUTE FUNCTION private.tenancy_permit_visit_checkout();

ALTER FUNCTION public.tenancy_permits_get(uuid)
  RENAME TO tenancy_permits_get_base;
CREATE FUNCTION public.tenancy_permits_get(p_society_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  base jsonb;
BEGIN
  base := public.tenancy_permits_get_base(p_society_id);
  RETURN jsonb_set(
    base,
    '{permits}',
    coalesce((
      SELECT jsonb_agg(
        jsonb_set(
          permit,
          '{visits}',
          coalesce((
            SELECT jsonb_agg(jsonb_build_object(
              'id', visit.id, 'worker_id', visit.worker_id,
              'approval_id', approval.id, 'visit_on', visit.visit_on,
              'code', CASE WHEN approval.status = 'active' AND approval.valid_to >
                clock_timestamp() THEN approval.code END,
              'state', visit.state,
              'checked_in_at', visit.checked_in_at,
              'checked_out_at', visit.checked_out_at
            ) ORDER BY visit.visit_on DESC, visit.created_at, visit.id)
            FROM public.tenancy_permit_visits AS visit
            JOIN public.visitor_pre_approvals AS approval
              ON approval.society_id = visit.society_id
             AND approval.id = visit.approval_id
            WHERE visit.society_id = p_society_id
              AND visit.permit_id = (permit ->> 'id')::uuid
          ), '[]'::jsonb)
        ) ORDER BY permit ->> 'starts_on' DESC
      )
      FROM jsonb_array_elements(base -> 'permits') AS permit
    ), '[]'::jsonb)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.tenancy_permit_passes_prepare(
  uuid, uuid, date, uuid[], integer, uuid, text
) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.visitor_pre_approval_validate(uuid, uuid, text, text)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.visitor_pre_approval_check_in(
  uuid, uuid, text, uuid, text
) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.tenancy_permits_get(uuid)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.tenancy_permit_passes_prepare(
  uuid, uuid, date, uuid[], integer, uuid, text
) TO authenticated;
GRANT EXECUTE ON FUNCTION public.visitor_pre_approval_validate(uuid, uuid, text, text)
  TO service_role;
GRANT EXECUTE ON FUNCTION public.visitor_pre_approval_check_in(
  uuid, uuid, text, uuid, text
) TO service_role;
GRANT EXECUTE ON FUNCTION public.tenancy_permits_get(uuid)
  TO authenticated;
