-- P75A: independent verification, reasoned unverified endings and extended retention.
CREATE TABLE public.repair_stage_checks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  society_id uuid NOT NULL REFERENCES public.societies (id) ON DELETE RESTRICT,
  repair_id uuid NOT NULL,
  stage_id uuid NOT NULL,
  attempt_id uuid NOT NULL,
  result text NOT NULL CHECK (result IN ('pass', 'fail')),
  defects text,
  verifier_id uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  verifier_kind text NOT NULL CHECK (verifier_kind IN ('participant', 'admin', 'supervisor')),
  checked_at timestamptz NOT NULL DEFAULT now(),
  client_request_id uuid NOT NULL,
  CONSTRAINT repair_stage_checks_repair_fkey
    FOREIGN KEY (society_id, repair_id)
    REFERENCES public.request_repairs (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT repair_stage_checks_stage_fkey
    FOREIGN KEY (society_id, stage_id)
    REFERENCES public.repair_stages (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT repair_stage_checks_attempt_fkey
    FOREIGN KEY (society_id, attempt_id)
    REFERENCES public.repair_stage_attempts (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT repair_stage_checks_attempt_key UNIQUE (society_id, attempt_id),
  CONSTRAINT repair_stage_checks_retry_key
    UNIQUE (society_id, verifier_id, client_request_id),
  CONSTRAINT repair_stage_checks_defects_check CHECK (
    (
      result = 'fail'
      AND char_length(btrim(defects)) BETWEEN 2 AND 1000
    )
    OR (result = 'pass' AND defects IS NULL)
  )
);

CREATE INDEX repair_stage_checks_repair_idx
  ON public.repair_stage_checks (society_id, repair_id, checked_at DESC);

CREATE TABLE public.repair_warranty_followups (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  society_id uuid NOT NULL REFERENCES public.societies (id) ON DELETE RESTRICT,
  repair_id uuid NOT NULL,
  title text NOT NULL,
  description text NOT NULL,
  due_on date NOT NULL,
  state text NOT NULL DEFAULT 'open' CHECK (state IN ('open', 'closed')),
  outcome text,
  closed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  client_request_id uuid NOT NULL,
  CONSTRAINT repair_warranty_followups_repair_fkey
    FOREIGN KEY (society_id, repair_id)
    REFERENCES public.request_repairs (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT repair_warranty_followups_retry_key
    UNIQUE (society_id, created_by, client_request_id),
  CONSTRAINT repair_warranty_followups_title_check
    CHECK (title = btrim(title) AND char_length(title) BETWEEN 2 AND 200),
  CONSTRAINT repair_warranty_followups_description_check
    CHECK (description = btrim(description) AND char_length(description) BETWEEN 2 AND 1000),
  CONSTRAINT repair_warranty_followups_lifecycle_check CHECK (
    (
      state = 'open'
      AND outcome IS NULL
      AND closed_at IS NULL
    )
    OR (
      state = 'closed'
      AND char_length(btrim(outcome)) BETWEEN 2 AND 1000
      AND closed_at IS NOT NULL
    )
  )
);

CREATE INDEX repair_warranty_followups_open_idx
  ON public.repair_warranty_followups (society_id, repair_id, due_on)
  WHERE state = 'open';

ALTER TABLE public.repair_stage_checks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.repair_warranty_followups ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.repair_stage_checks, public.repair_warranty_followups
  FROM PUBLIC, anon, authenticated, service_role;
CREATE POLICY repair_stage_checks_no_direct_access
  ON public.repair_stage_checks FOR ALL TO authenticated USING (false) WITH CHECK (false);
CREATE POLICY repair_warranty_followups_no_direct_access
  ON public.repair_warranty_followups FOR ALL TO authenticated USING (false) WITH CHECK (false);

CREATE FUNCTION private.repair_guard_request_status()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NEW.status IN ('resolved', 'closed', 'rejected')
    AND OLD.status IS DISTINCT FROM NEW.status
    AND COALESCE(current_setting('homeish.repair_transition', true), '') <> 'on'
    AND EXISTS (
      SELECT 1
      FROM public.repair_report_links AS link
      JOIN public.request_repairs AS repair
        ON repair.society_id = link.society_id
        AND repair.id = link.repair_id
      WHERE link.society_id = NEW.society_id
        AND link.request_id = NEW.id
        AND link.unlinked_at IS NULL
        AND repair.state NOT IN ('closed', 'cancelled', 'unverified')
    )
  THEN
    RAISE EXCEPTION 'Finish the independent repair checks before resolving this request.'
      USING ERRCODE = '23505', HINT = 'invalid_state';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION private.repair_guard_request_status()
  FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER service_request_repair_status_guard
  BEFORE UPDATE OF status ON public.service_requests
  FOR EACH ROW EXECUTE FUNCTION private.repair_guard_request_status();

CREATE FUNCTION public.request_repair_check_stage(
  p_society_id uuid,
  p_attempt_id uuid,
  p_result text,
  p_defects text,
  p_expected_version integer,
  p_client_request_id uuid,
  p_request_trace text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  attempt public.repair_stage_attempts;
  stage public.repair_stages;
  repair public.request_repairs;
  check_row public.repair_stage_checks;
  verifier_kind text;
  next_stage public.repair_stages;
BEGIN
  IF auth.uid() IS NULL OR NOT private.has_role(
    p_society_id, ARRAY['resident', 'admin', 'hk_supervisor']::text[]
  ) THEN
    RAISE EXCEPTION 'Repair verification access is required.'
      USING ERRCODE = '42501';
  END IF;
  IF NOT private.module_enabled(p_society_id, 'service_request')
    OR NOT private.society_writable(p_society_id)
    OR p_result NOT IN ('pass', 'fail')
    OR (p_result = 'fail' AND char_length(btrim(p_defects)) NOT BETWEEN 2 AND 1000)
    OR (p_result = 'pass' AND p_defects IS NOT NULL)
  THEN
    RAISE EXCEPTION 'Check the repair verification.' USING ERRCODE = '22023';
  END IF;
  SELECT checks.* INTO check_row
  FROM public.repair_stage_checks AS checks
  JOIN public.request_repairs AS requested_repair
    ON requested_repair.society_id = checks.society_id
    AND requested_repair.id = checks.repair_id
  WHERE checks.society_id = p_society_id
    AND checks.verifier_id = auth.uid()
    AND checks.client_request_id = p_client_request_id;
  IF FOUND THEN
    IF check_row.attempt_id <> p_attempt_id
      OR check_row.result <> p_result
      OR check_row.defects IS DISTINCT FROM NULLIF(btrim(p_defects), '')
    THEN
      RAISE EXCEPTION 'This check retry key belongs to another decision.'
        USING ERRCODE = '23505', HINT = 'invalid_state';
    END IF;
    SELECT requested_repair.* INTO repair
    FROM public.request_repairs
    AS requested_repair
    WHERE requested_repair.society_id = p_society_id
      AND requested_repair.id = check_row.repair_id;
    RETURN jsonb_build_object(
      'id', check_row.id, 'result', check_row.result,
      'version', repair.version
    );
  END IF;
  SELECT * INTO attempt FROM public.repair_stage_attempts
  WHERE society_id = p_society_id AND id = p_attempt_id
  FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Repair attempt not found.' USING ERRCODE = 'P0002'; END IF;
  SELECT * INTO stage FROM public.repair_stages
  WHERE society_id = p_society_id AND id = attempt.stage_id
  FOR UPDATE;
  SELECT * INTO repair FROM public.request_repairs
  WHERE society_id = p_society_id AND id = stage.repair_id
  FOR UPDATE;
  IF repair.version <> p_expected_version OR attempt.check_state <> 'pending' THEN
    RAISE EXCEPTION 'The repair check changed.' USING ERRCODE = '23505', HINT = 'stale_record';
  END IF;
  IF repair.responsibility = 'private' THEN
    IF NOT private.has_role(p_society_id, ARRAY['resident']::text[])
      OR NOT private.repair_can_participate(p_society_id, repair.id)
    THEN
      RAISE EXCEPTION 'Only a continuing repair participant can check private work.'
        USING ERRCODE = '42501';
    END IF;
    verifier_kind := 'participant';
  ELSE
    IF NOT private.has_role(
      p_society_id, ARRAY['admin', 'hk_supervisor']::text[]
    ) OR auth.uid() = attempt.submitted_by THEN
      RAISE EXCEPTION 'A different admin or housekeeping supervisor must verify shared work.'
        USING ERRCODE = '42501';
    END IF;
    verifier_kind := CASE WHEN private.has_role(
      p_society_id, ARRAY['admin']::text[]
    ) THEN 'admin' ELSE 'supervisor' END;
  END IF;
  INSERT INTO public.repair_stage_checks (
    society_id, repair_id, stage_id, attempt_id, result, defects,
    verifier_id, verifier_kind, client_request_id
  ) VALUES (
    p_society_id, repair.id, stage.id, attempt.id, p_result,
    NULLIF(btrim(p_defects), ''), auth.uid(), verifier_kind, p_client_request_id
  ) RETURNING * INTO check_row;
  UPDATE public.repair_stage_attempts
  SET check_state = p_result
  WHERE society_id = p_society_id AND id = attempt.id;
  UPDATE public.repair_stages
  SET state = CASE WHEN p_result = 'pass' THEN 'passed' ELSE 'failed' END
  WHERE society_id = p_society_id AND id = stage.id;
  IF p_result = 'fail' THEN
    UPDATE public.request_repairs
    SET state = 'active', version = version + 1
    WHERE society_id = p_society_id AND id = repair.id;
  ELSIF stage.final_required THEN
    UPDATE public.request_repairs
    SET state = 'closed', outcome = 'closed', ended_at = now(),
        ended_reason = 'All promised repair checks passed.',
        warranty_terms = COALESCE(warranty_terms, 'No warranty terms recorded.'),
        warranty_end_date = COALESCE(warranty_end_date, private.housekeeping_local_date(p_society_id)),
        version = version + 1
    WHERE society_id = p_society_id AND id = repair.id;
    PERFORM pg_catalog.set_config('homeish.repair_transition', 'on', true);
    IF repair.responsibility = 'private' THEN
      UPDATE public.service_requests
      SET status = 'closed', resolved_at = COALESCE(resolved_at, now()),
          closed_at = now(), updated_by = auth.uid()
      WHERE society_id = p_society_id
        AND id = repair.primary_request_id
        AND on_hold_since IS NULL;
    ELSE
      UPDATE public.service_requests
      SET status = 'resolved', resolved_at = now(), closed_at = NULL,
          updated_by = auth.uid()
      WHERE society_id = p_society_id
        AND on_hold_since IS NULL
        AND id IN (
          SELECT request_id FROM public.repair_report_links
          WHERE society_id = p_society_id
            AND repair_id = repair.id AND unlinked_at IS NULL
        );
    END IF;
  ELSE
    SELECT * INTO next_stage FROM public.repair_stages
    WHERE society_id = p_society_id AND repair_id = repair.id
      AND ordinal > stage.ordinal
    ORDER BY ordinal LIMIT 1;
    UPDATE public.repair_stages SET state = 'active'
    WHERE society_id = p_society_id AND id = next_stage.id;
    UPDATE public.request_repairs
    SET state = 'active', version = version + 1
    WHERE society_id = p_society_id AND id = repair.id;
  END IF;
  INSERT INTO public.repair_events (
    society_id, repair_id, event_type, actor_id, effective_revision, note, data,
    client_request_id
  ) VALUES (
    p_society_id, repair.id, 'stage_checked', auth.uid(), repair.version + 1,
    NULLIF(btrim(p_defects), ''),
    jsonb_build_object(
      'stage_id', stage.id, 'attempt_id', attempt.id, 'result', p_result
    ), p_client_request_id
  );
  RETURN jsonb_build_object(
    'id', check_row.id, 'result', check_row.result,
    'version', repair.version + 1
  );
END;
$$;

CREATE FUNCTION public.request_repair_end_unverified(
  p_society_id uuid,
  p_repair_id uuid,
  p_reason text,
  p_contact_evidence text,
  p_expected_version integer,
  p_client_request_id uuid,
  p_request_trace text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  repair public.request_repairs;
  estimate public.repair_estimates;
  active_participants integer;
BEGIN
  repair := private.repair_admin_lock(p_society_id, p_repair_id);
  IF repair.version <> p_expected_version
    OR repair.state IN ('closed', 'cancelled', 'unverified')
    OR p_reason IS NULL OR char_length(btrim(p_reason)) NOT BETWEEN 2 AND 1000
  THEN
    RAISE EXCEPTION 'This repair cannot end unverified.'
      USING ERRCODE = '23505', HINT = 'invalid_state';
  END IF;
  SELECT * INTO estimate
  FROM public.repair_estimates
  WHERE society_id = p_society_id AND repair_id = repair.id
  ORDER BY revision DESC LIMIT 1;
  SELECT count(*) INTO active_participants
  FROM public.repair_participants AS participant
  JOIN public.unit_occupants AS occupant
    ON occupant.society_id = participant.society_id
    AND occupant.id = participant.occupancy_id
  JOIN public.memberships AS membership
    ON membership.society_id = participant.society_id
    AND membership.id = participant.membership_id
  WHERE participant.society_id = p_society_id
    AND participant.repair_id = repair.id
    AND occupant.status = 'active' AND membership.status = 'active';
  IF active_participants > 0 AND (
    estimate.proposed_at IS NULL
    OR (
      estimate.proposed_at > now() - interval '14 days'
      AND (
        p_contact_evidence IS NULL
        OR char_length(btrim(p_contact_evidence)) NOT BETWEEN 2 AND 1000
      )
    )
  ) THEN
    RAISE EXCEPTION 'Wait fourteen days, or record failed contact evidence first.'
      USING ERRCODE = '22023';
  END IF;
  UPDATE public.request_repairs
  SET state = 'unverified', outcome = 'cancelled_unverified',
      ended_reason = btrim(p_reason), ended_at = now(),
      version = version + 1
  WHERE society_id = p_society_id AND id = repair.id;
  PERFORM private.repair_cancel_unused_passes(p_society_id, repair.id);
  PERFORM pg_catalog.set_config('homeish.repair_transition', 'on', true);
  UPDATE public.service_requests
  SET status = 'rejected', reject_reason = btrim(p_reason),
      updated_by = auth.uid()
  WHERE society_id = p_society_id AND id IN (
    SELECT request_id FROM public.repair_report_links
    WHERE society_id = p_society_id AND repair_id = repair.id
      AND unlinked_at IS NULL
  );
  INSERT INTO public.repair_events (
    society_id, repair_id, event_type, actor_id, effective_revision, note, data,
    client_request_id
  ) VALUES (
    p_society_id, repair.id, 'ended_unverified', auth.uid(), repair.version + 1,
    btrim(p_reason), jsonb_build_object(
      'contact_evidence', NULLIF(btrim(p_contact_evidence), ''),
      'active_participants', active_participants
    ), p_client_request_id
  );
  RETURN jsonb_build_object('id', repair.id, 'state', 'unverified');
END;
$$;

CREATE FUNCTION public.request_repair_warranty_followup_create(
  p_society_id uuid,
  p_repair_id uuid,
  p_title text,
  p_description text,
  p_due_on date,
  p_warranty_terms text,
  p_warranty_end_date date,
  p_expected_version integer,
  p_client_request_id uuid,
  p_request_trace text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE repair public.request_repairs; followup public.repair_warranty_followups;
BEGIN
  repair := private.repair_admin_lock(p_society_id, p_repair_id);
  IF repair.state <> 'closed' OR repair.version <> p_expected_version
    OR p_title IS NULL OR char_length(btrim(p_title)) NOT BETWEEN 2 AND 200
    OR p_description IS NULL OR char_length(btrim(p_description)) NOT BETWEEN 2 AND 1000
    OR p_due_on IS NULL
    OR p_warranty_terms IS NULL OR char_length(btrim(p_warranty_terms)) NOT BETWEEN 1 AND 1000
    OR p_warranty_end_date IS NULL
  THEN
    RAISE EXCEPTION 'Check the warranty follow-up.' USING ERRCODE = '22023';
  END IF;
  INSERT INTO public.repair_warranty_followups (
    society_id, repair_id, title, description, due_on, created_by, client_request_id
  ) VALUES (
    p_society_id, repair.id, btrim(p_title), btrim(p_description), p_due_on,
    auth.uid(), p_client_request_id
  ) RETURNING * INTO followup;
  UPDATE public.request_repairs
  SET warranty_terms = btrim(p_warranty_terms),
      warranty_end_date = p_warranty_end_date,
      version = version + 1
  WHERE society_id = p_society_id AND id = repair.id;
  INSERT INTO public.repair_events (
    society_id, repair_id, event_type, actor_id, effective_revision, data,
    client_request_id
  ) VALUES (
    p_society_id, repair.id, 'warranty_followup_created', auth.uid(),
    repair.version + 1, jsonb_build_object(
      'followup_id', followup.id, 'due_on', followup.due_on
    ), p_client_request_id
  );
  RETURN followup.id;
END;
$$;

CREATE FUNCTION public.request_repair_warranty_followup_close(
  p_society_id uuid,
  p_followup_id uuid,
  p_outcome text,
  p_expected_version integer,
  p_request_id text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE followup public.repair_warranty_followups; repair public.request_repairs;
BEGIN
  SELECT * INTO followup FROM public.repair_warranty_followups
  WHERE society_id = p_society_id AND id = p_followup_id
  FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Warranty follow-up not found.' USING ERRCODE = 'P0002'; END IF;
  repair := private.repair_admin_lock(p_society_id, followup.repair_id);
  IF repair.version <> p_expected_version OR followup.state <> 'open'
    OR p_outcome IS NULL OR char_length(btrim(p_outcome)) NOT BETWEEN 2 AND 1000
  THEN
    RAISE EXCEPTION 'The follow-up changed or is not open.'
      USING ERRCODE = '23505', HINT = 'stale_record';
  END IF;
  UPDATE public.repair_warranty_followups
  SET state = 'closed', outcome = btrim(p_outcome), closed_at = now()
  WHERE society_id = p_society_id AND id = followup.id;
  UPDATE public.request_repairs SET version = version + 1
  WHERE society_id = p_society_id AND id = repair.id;
  INSERT INTO public.repair_events (
    society_id, repair_id, event_type, actor_id, effective_revision, note
  ) VALUES (
    p_society_id, repair.id, 'warranty_followup_closed', auth.uid(),
    repair.version + 1, btrim(p_outcome)
  );
  RETURN followup.id;
END;
$$;

CREATE FUNCTION public.request_repair_check_queue(p_society_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT private.has_role(
    p_society_id, ARRAY['admin', 'hk_supervisor']::text[]
  ) OR NOT private.module_enabled(p_society_id, 'service_request') THEN
    RAISE EXCEPTION 'Repair check queue is not available.' USING ERRCODE = '42501';
  END IF;
  RETURN COALESCE((
    SELECT jsonb_agg(row_data ORDER BY submitted_at, attempt_id)
    FROM (
      SELECT jsonb_build_object(
        'repair_id', repair.id,
        'attempt_id', attempt.id,
        'stage_id', stage.id,
        'stage', stage.title,
        'attempt_number', attempt.attempt_number,
        'final_required', stage.final_required,
        'work_note', attempt.work_note,
        'evidence_reference', attempt.evidence_reference,
        'submitted_by_name', profile.full_name,
        'submitted_by', attempt.submitted_by,
        'submitted_at', attempt.submitted_at,
        'version', repair.version
      ) AS row_data, attempt.submitted_at, attempt.id AS attempt_id
      FROM public.repair_stage_attempts AS attempt
      JOIN public.repair_stages AS stage
        ON stage.society_id = attempt.society_id AND stage.id = attempt.stage_id
      JOIN public.request_repairs AS repair
        ON repair.society_id = attempt.society_id
        AND repair.id = attempt.repair_id
      LEFT JOIN public.profiles AS profile ON profile.id = attempt.submitted_by
      WHERE attempt.society_id = p_society_id
        AND attempt.check_state = 'pending'
        AND repair.responsibility <> 'private'
        AND attempt.submitted_by IS DISTINCT FROM auth.uid()
    ) AS pending
  ), '[]'::jsonb);
END;
$$;

CREATE FUNCTION private.repair_history_boundary(
  p_society_id uuid,
  p_repair_id uuid
)
RETURNS timestamptz
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT CASE WHEN participant.kind = 'invited' THEN event.created_at ELSE NULL END
  FROM public.repair_participants AS participant
  JOIN public.unit_occupants AS occupant
    ON occupant.society_id = participant.society_id
    AND occupant.id = participant.occupancy_id
  JOIN public.memberships AS membership
    ON membership.society_id = participant.society_id
    AND membership.id = participant.membership_id
  JOIN public.repair_events AS event
    ON event.society_id = participant.society_id
    AND event.id = participant.first_visible_event_id
  WHERE participant.society_id = p_society_id
    AND participant.repair_id = p_repair_id
    AND membership.user_id = auth.uid()
    AND membership.status = 'active'
    AND occupant.status = 'active'
  LIMIT 1
$$;
REVOKE ALL ON FUNCTION private.repair_history_boundary(uuid, uuid)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.repair_history_boundary(uuid, uuid)
  TO authenticated;

ALTER FUNCTION public.request_list(
  uuid, text, uuid, uuid, uuid, date, date, integer, integer, text
) SET SCHEMA private;
ALTER FUNCTION private.request_list(
  uuid, text, uuid, uuid, uuid, date, date, integer, integer, text
) RENAME TO request_list_base;
REVOKE ALL ON FUNCTION private.request_list_base(
  uuid, text, uuid, uuid, uuid, date, date, integer, integer, text
) FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION public.request_list(
  p_society_id uuid,
  p_status text DEFAULT NULL,
  p_category_id uuid DEFAULT NULL,
  p_unit_id uuid DEFAULT NULL,
  p_assignee_id uuid DEFAULT NULL,
  p_from date DEFAULT NULL,
  p_to date DEFAULT NULL,
  p_limit integer DEFAULT 50,
  p_offset integer DEFAULT 0,
  p_sort text DEFAULT 'default'
)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT COALESCE(jsonb_agg(value ORDER BY ordinal), '[]'::jsonb)
  FROM jsonb_array_elements(
    private.request_list_base(
      p_society_id, p_status, p_category_id, p_unit_id, p_assignee_id,
      p_from, p_to, p_limit, p_offset, p_sort
    )
  ) WITH ORDINALITY AS row_data(value, ordinal)
  WHERE private.repair_request_visible(
    p_society_id, (row_data.value->>'id')::uuid
  )
$$;

ALTER FUNCTION public.request_get(uuid, uuid) SET SCHEMA private;
ALTER FUNCTION private.request_get(uuid, uuid) RENAME TO request_get_base;
REVOKE ALL ON FUNCTION private.request_get_base(uuid, uuid)
  FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION public.request_get(p_society_id uuid, p_request_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  value jsonb;
  repair public.request_repairs;
  boundary timestamptz;
BEGIN
  value := private.request_get_base(p_society_id, p_request_id);
  IF NOT private.repair_request_visible(p_society_id, p_request_id) THEN
    RAISE EXCEPTION 'The service request was not found.' USING ERRCODE = 'P0002';
  END IF;
  SELECT requested_repair.* INTO repair
  FROM public.request_repairs AS requested_repair
  JOIN public.repair_report_links AS link
    ON link.society_id = requested_repair.society_id
    AND link.repair_id = requested_repair.id
    AND link.unlinked_at IS NULL
  WHERE requested_repair.society_id = p_society_id
    AND link.request_id = p_request_id
  LIMIT 1;
  IF NOT FOUND OR repair.responsibility <> 'private'
    OR private.has_role(p_society_id, ARRAY['admin', 'committee']::text[])
  THEN
    RETURN value;
  END IF;
  boundary := private.repair_history_boundary(p_society_id, repair.id);
  IF boundary IS NULL THEN RETURN value; END IF;
  RETURN jsonb_build_object(
    'request', value->'request',
    'comments', COALESCE((
      SELECT jsonb_agg(item ORDER BY item->>'created_at')
      FROM jsonb_array_elements(value->'comments') AS item
      WHERE (item->>'created_at')::timestamptz >= boundary
    ), '[]'::jsonb),
    'attachments', COALESCE((
      SELECT jsonb_agg(item ORDER BY item->>'created_at')
      FROM jsonb_array_elements(value->'attachments') AS item
      WHERE (item->>'created_at')::timestamptz >= boundary
    ), '[]'::jsonb),
    'events', COALESCE((
      SELECT jsonb_agg(item ORDER BY item->>'created_at')
      FROM jsonb_array_elements(value->'events') AS item
      WHERE (item->>'created_at')::timestamptz >= boundary
    ), '[]'::jsonb),
    'escalations', value->'escalations'
  );
END;
$$;

REVOKE ALL ON FUNCTION public.request_list(
  uuid, text, uuid, uuid, uuid, date, date, integer, integer, text
), public.request_get(uuid, uuid) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.request_list(
  uuid, text, uuid, uuid, uuid, date, date, integer, integer, text
), public.request_get(uuid, uuid) TO authenticated;

CREATE FUNCTION public.request_repair_daily_run(
  p_society_id uuid,
  p_today date,
  p_request_trace text
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE repair record; sent integer := 0;
BEGIN
  IF auth.role() <> 'service_role' THEN
    RAISE EXCEPTION 'Service role required.' USING ERRCODE = '42501';
  END IF;
  FOR repair IN
    SELECT requested_repair.id, requested_repair.society_id,
      requested_repair.primary_request_id,
      requested_repair.version, estimate.id AS estimate_id,
      participant.membership_id, participant.id AS participant_id
    FROM public.request_repairs AS requested_repair
    JOIN public.repair_estimates AS estimate
      ON estimate.society_id = requested_repair.society_id
      AND estimate.repair_id = requested_repair.id
      AND estimate.state = 'awaiting_answer'
    JOIN public.repair_participants AS participant
      ON participant.society_id = requested_repair.society_id
      AND participant.repair_id = requested_repair.id
    JOIN public.unit_occupants AS occupant
      ON occupant.society_id = participant.society_id
      AND occupant.id = participant.occupancy_id
    JOIN public.memberships AS membership
      ON membership.society_id = participant.society_id
      AND membership.id = participant.membership_id
    WHERE requested_repair.society_id = p_society_id
      AND estimate.proposed_at <= p_today::timestamp AT TIME ZONE 'Asia/Kolkata'
        - interval '3 days'
      AND occupant.status = 'active'
      AND membership.status = 'active'
      AND NOT EXISTS (
        SELECT 1 FROM public.repair_events AS event
        WHERE event.society_id = requested_repair.society_id
          AND event.repair_id = requested_repair.id
          AND event.event_type = 'reminder_sent'
          AND event.created_at::date = p_today
          AND event.data->>'participant_id' = participant.id::text
      )
  LOOP
    INSERT INTO public.repair_events (
      society_id, repair_id, event_type, effective_revision, data
    ) VALUES (
      repair.society_id, repair.id, 'reminder_sent', repair.version,
      jsonb_build_object(
        'estimate_id', repair.estimate_id,
        'participant_id', repair.participant_id
      )
    );
    PERFORM private.create_notification(
      repair.society_id,
      (SELECT user_id FROM public.memberships WHERE id = repair.membership_id),
      'repair_response_reminder', 'Repair approval is still waiting',
      'Review the repair estimate and record your own answer.',
      'service_request', repair.primary_request_id::text, p_request_trace
    );
    sent := sent + 1;
  END LOOP;
  RETURN sent;
END;
$$;

CREATE FUNCTION private.repair_retention_hold(
  p_repair_id uuid,
  p_today date
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.request_repairs AS repair
    WHERE repair.id = p_repair_id
      AND (
        repair.state NOT IN ('closed', 'cancelled', 'unverified')
        OR repair.warranty_end_date >= p_today
        OR EXISTS (
          SELECT 1 FROM public.repair_warranty_followups AS followup
          WHERE followup.society_id = repair.society_id
            AND followup.repair_id = repair.id
            AND followup.state = 'open'
        )
        OR EXISTS (
          SELECT 1
          FROM public.repair_report_links AS link
          JOIN public.service_requests AS request
            ON request.society_id = link.society_id
            AND request.id = link.request_id
          WHERE link.society_id = repair.society_id
            AND link.repair_id = repair.id
            AND link.unlinked_at IS NULL
            AND (
              request.status <> 'closed'
              OR request.closed_at >= p_today::timestamp
                AT TIME ZONE 'Asia/Kolkata' - interval '2 years'
            )
        )
      )
  )
$$;
REVOKE ALL ON FUNCTION private.repair_retention_hold(uuid, date)
  FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION private.repair_protect_retention()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE today date := (now() AT TIME ZONE 'Asia/Kolkata')::date; protected_request_id uuid;
BEGIN
  protected_request_id := (
    CASE TG_TABLE_NAME
      WHEN 'service_requests' THEN to_jsonb(OLD)->>'id'
      ELSE to_jsonb(OLD)->>'request_id'
    END
  )::uuid;
  IF EXISTS (
    SELECT 1
    FROM public.repair_report_links AS link
    WHERE link.request_id = protected_request_id
      AND link.society_id = OLD.society_id
      AND link.unlinked_at IS NULL
      AND private.repair_retention_hold(link.repair_id, today)
  ) THEN
    RETURN NULL;
  END IF;
  RETURN OLD;
END;
$$;
REVOKE ALL ON FUNCTION private.repair_protect_retention()
  FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER service_requests_repair_retention_guard
  BEFORE DELETE ON public.service_requests
  FOR EACH ROW EXECUTE FUNCTION private.repair_protect_retention();
CREATE TRIGGER service_request_comments_repair_retention_guard
  BEFORE DELETE ON public.service_request_comments
  FOR EACH ROW EXECUTE FUNCTION private.repair_protect_retention();
CREATE TRIGGER service_request_events_repair_retention_guard
  BEFORE DELETE ON public.service_request_events
  FOR EACH ROW EXECUTE FUNCTION private.repair_protect_retention();
CREATE TRIGGER service_request_attachments_repair_retention_guard
  BEFORE DELETE ON public.service_request_attachments
  FOR EACH ROW EXECUTE FUNCTION private.repair_protect_retention();

CREATE FUNCTION public.request_repair_retention_run(
  p_today date,
  p_request_trace text
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE repair record; deleted integer := 0;
BEGIN
  IF auth.role() <> 'service_role' THEN
    RAISE EXCEPTION 'Service role required.' USING ERRCODE = '42501';
  END IF;
  FOR repair IN
    SELECT id, society_id FROM public.request_repairs
    WHERE NOT private.repair_retention_hold(id, p_today)
  LOOP
    IF to_regclass('public.repair_source_links') IS NOT NULL THEN
      EXECUTE 'delete from public.repair_source_links where repair_id = $1 and society_id = $2'
        USING repair.id, repair.society_id;
    END IF;
    DELETE FROM public.repair_stock_links
    WHERE society_id = repair.society_id AND repair_id = repair.id;
    DELETE FROM public.repair_cost_evidence
    WHERE society_id = repair.society_id AND repair_id = repair.id;
    DELETE FROM public.repair_stage_checks
    WHERE society_id = repair.society_id AND repair_id = repair.id;
    DELETE FROM public.repair_stage_attempts
    WHERE society_id = repair.society_id AND repair_id = repair.id;
    DELETE FROM public.repair_visits
    WHERE society_id = repair.society_id AND repair_id = repair.id;
    DELETE FROM public.repair_stages
    WHERE society_id = repair.society_id AND repair_id = repair.id;
    DELETE FROM public.repair_estimate_answers AS answer
    USING public.repair_estimates AS estimate
    WHERE answer.society_id = repair.society_id
      AND answer.estimate_id = estimate.id
      AND estimate.society_id = repair.society_id
      AND estimate.repair_id = repair.id;
    DELETE FROM public.repair_estimates
    WHERE society_id = repair.society_id AND repair_id = repair.id;
    DELETE FROM public.repair_warranty_followups
    WHERE society_id = repair.society_id AND repair_id = repair.id;
    DELETE FROM public.repair_participants
    WHERE society_id = repair.society_id AND repair_id = repair.id;
    DELETE FROM public.repair_report_links
    WHERE society_id = repair.society_id AND repair_id = repair.id;
    DELETE FROM public.repair_events
    WHERE society_id = repair.society_id AND repair_id = repair.id;
    DELETE FROM public.request_repairs
    WHERE society_id = repair.society_id AND id = repair.id;
    deleted := deleted + 1;
  END LOOP;
  RETURN deleted;
END;
$$;

CREATE OR REPLACE FUNCTION public.housekeeping_retention_files_list(p_today date)
RETURNS TABLE(bucket text, path text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE retention_day timestamptz;
BEGIN
  IF auth.role() <> 'service_role' THEN
    RAISE EXCEPTION 'Service role required.' USING ERRCODE = '42501';
  END IF;
  retention_day := p_today::timestamp AT TIME ZONE 'Asia/Kolkata';
  RETURN QUERY
    SELECT 'visitor-photos'::text, entry.photo_path
    FROM public.visitor_entries AS entry
    WHERE entry.created_at < retention_day - interval '1 year'
      AND entry.photo_path IS NOT NULL
    UNION ALL
    SELECT 'delivery-photos'::text, entry.photo_path
    FROM public.delivery_entries AS entry
    WHERE entry.created_at < retention_day - interval '1 year'
      AND entry.photo_path IS NOT NULL
    UNION ALL
    SELECT 'request-files'::text, attachment.storage_path
    FROM public.service_request_attachments AS attachment
    JOIN public.service_requests AS request
      ON request.id = attachment.request_id
      AND request.society_id = attachment.society_id
    WHERE request.status = 'closed'
      AND request.closed_at < retention_day - interval '2 years'
      AND NOT EXISTS (
        SELECT 1 FROM public.amc_request_links AS link
        WHERE link.society_id = request.society_id
          AND link.request_id = request.id
      )
      AND NOT EXISTS (
        SELECT 1
        FROM public.repair_report_links AS link
        WHERE link.society_id = request.society_id
          AND link.request_id = request.id
          AND link.unlinked_at IS NULL
          AND private.repair_retention_hold(link.repair_id, p_today)
      );
END;
$$;

REVOKE ALL ON FUNCTION public.request_repair_check_stage(
  uuid, uuid, text, text, integer, uuid, text
), public.request_repair_end_unverified(
  uuid, uuid, text, text, integer, uuid, text
), public.request_repair_warranty_followup_create(
  uuid, uuid, text, text, date, text, date, integer, uuid, text
), public.request_repair_warranty_followup_close(
  uuid, uuid, text, integer, text
), public.request_repair_check_queue(uuid),
  public.request_repair_daily_run(uuid, date, text),
  public.request_repair_retention_run(date, text)
  FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.request_repair_check_stage(
  uuid, uuid, text, text, integer, uuid, text
), public.request_repair_end_unverified(
  uuid, uuid, text, text, integer, uuid, text
), public.request_repair_warranty_followup_create(
  uuid, uuid, text, text, date, text, date, integer, uuid, text
), public.request_repair_warranty_followup_close(
  uuid, uuid, text, integer, text
), public.request_repair_check_queue(uuid)
  TO authenticated;
GRANT EXECUTE ON FUNCTION public.request_repair_daily_run(uuid, date, text),
  public.request_repair_retention_run(date, text)
  TO service_role;
REVOKE ALL ON FUNCTION public.housekeeping_retention_files_list(date)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.housekeeping_retention_files_list(date)
  TO service_role;
