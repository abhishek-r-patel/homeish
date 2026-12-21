-- P75A: versioned repair agreements, ordered work, visits and attempt evidence.
CREATE TABLE public.repair_estimates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  society_id uuid NOT NULL REFERENCES public.societies (id) ON DELETE RESTRICT,
  repair_id uuid NOT NULL,
  revision integer NOT NULL CHECK (revision > 0),
  payer text NOT NULL,
  scope text NOT NULL,
  labour_paise bigint NOT NULL CHECK (labour_paise >= 0),
  material_ceiling_paise bigint NOT NULL CHECK (material_ceiling_paise >= 0),
  total_paise bigint NOT NULL CHECK (total_paise >= 0),
  state text NOT NULL DEFAULT 'awaiting_answer'
    CHECK (state IN ('awaiting_answer', 'accepted', 'refused', 'superseded')),
  proposed_at timestamptz NOT NULL DEFAULT now(),
  proposed_by uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  client_request_id uuid NOT NULL,
  CONSTRAINT repair_estimates_repair_fkey
    FOREIGN KEY (society_id, repair_id)
    REFERENCES public.request_repairs (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT repair_estimates_revision_key
    UNIQUE (society_id, repair_id, revision),
  CONSTRAINT repair_estimates_society_id_id_key UNIQUE (society_id, id),
  CONSTRAINT repair_estimates_scope_check
    CHECK (scope = btrim(scope) AND char_length(scope) BETWEEN 2 AND 2000),
  CONSTRAINT repair_estimates_payer_check
    CHECK (payer IN ('private', 'society', 'contract', 'disputed')),
  CONSTRAINT repair_estimates_total_check
    CHECK (
      total_paise = labour_paise + material_ceiling_paise
      AND total_paise <= 999999999999999
    ),
  CONSTRAINT repair_estimates_retry_key
    UNIQUE (society_id, proposed_by, client_request_id)
);

CREATE UNIQUE INDEX repair_estimates_current_idx
  ON public.repair_estimates (society_id, repair_id)
  WHERE state IN ('awaiting_answer', 'accepted');
CREATE INDEX repair_estimates_repair_idx
  ON public.repair_estimates (society_id, repair_id, revision DESC);

CREATE TABLE public.repair_estimate_answers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  society_id uuid NOT NULL REFERENCES public.societies (id) ON DELETE RESTRICT,
  estimate_id uuid NOT NULL,
  participant_id uuid NOT NULL,
  occupancy_id uuid NOT NULL,
  decision text NOT NULL CHECK (decision IN ('accepted', 'refused')),
  adult_declaration boolean NOT NULL DEFAULT false,
  family_permission_snapshot boolean NOT NULL DEFAULT false,
  reason text,
  answered_at timestamptz NOT NULL DEFAULT now(),
  answered_by uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  client_request_id uuid NOT NULL,
  CONSTRAINT repair_estimate_answers_estimate_fkey
    FOREIGN KEY (society_id, estimate_id)
    REFERENCES public.repair_estimates (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT repair_estimate_answers_participant_fkey
    FOREIGN KEY (society_id, participant_id)
    REFERENCES public.repair_participants (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT repair_estimate_answers_occupancy_fkey
    FOREIGN KEY (society_id, occupancy_id)
    REFERENCES public.unit_occupants (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT repair_estimate_answers_one_key
    UNIQUE (society_id, estimate_id),
  CONSTRAINT repair_estimate_answers_retry_key
    UNIQUE (society_id, answered_by, client_request_id),
  CONSTRAINT repair_estimate_answers_reason_check
    CHECK (reason IS NULL OR char_length(btrim(reason)) BETWEEN 2 AND 1000)
);

CREATE TABLE public.repair_stages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  society_id uuid NOT NULL REFERENCES public.societies (id) ON DELETE RESTRICT,
  repair_id uuid NOT NULL,
  ordinal integer NOT NULL CHECK (ordinal > 0),
  title text NOT NULL,
  checkpoint_required boolean NOT NULL DEFAULT false,
  final_required boolean NOT NULL DEFAULT false,
  state text NOT NULL DEFAULT 'planned'
    CHECK (state IN ('planned', 'active', 'submitted', 'passed', 'failed')),
  promised boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT repair_stages_repair_fkey
    FOREIGN KEY (society_id, repair_id)
    REFERENCES public.request_repairs (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT repair_stages_ordinal_key
    UNIQUE (society_id, repair_id, ordinal),
  CONSTRAINT repair_stages_society_id_id_key UNIQUE (society_id, id),
  CONSTRAINT repair_stages_title_check
    CHECK (title = btrim(title) AND char_length(title) BETWEEN 1 AND 200),
  CONSTRAINT repair_stages_flags_check
    CHECK (NOT final_required OR checkpoint_required)
);

CREATE INDEX repair_stages_repair_idx
  ON public.repair_stages (society_id, repair_id, ordinal);

CREATE TABLE public.repair_visits (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  society_id uuid NOT NULL REFERENCES public.societies (id) ON DELETE RESTRICT,
  repair_id uuid NOT NULL,
  stage_id uuid NOT NULL,
  proposed_from timestamptz NOT NULL,
  proposed_to timestamptz NOT NULL,
  state text NOT NULL DEFAULT 'proposed'
    CHECK (state IN ('proposed', 'confirmed', 'cancelled', 'completed')),
  attempt_number integer NOT NULL DEFAULT 1 CHECK (attempt_number > 0),
  proposed_by uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  confirmed_by uuid REFERENCES public.profiles (id) ON DELETE RESTRICT,
  confirmed_at timestamptz,
  cancelled_at timestamptz,
  cancellation_reason text,
  pass_approval_id uuid,
  pass_linked_at timestamptz,
  client_request_id uuid NOT NULL,
  CONSTRAINT repair_visits_repair_fkey
    FOREIGN KEY (society_id, repair_id)
    REFERENCES public.request_repairs (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT repair_visits_stage_fkey
    FOREIGN KEY (society_id, stage_id)
    REFERENCES public.repair_stages (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT repair_visits_pass_fkey
    FOREIGN KEY (society_id, pass_approval_id)
    REFERENCES public.visitor_pre_approvals (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT repair_visits_society_id_id_key UNIQUE (society_id, id),
  CONSTRAINT repair_visits_window_check CHECK (proposed_to > proposed_from),
  CONSTRAINT repair_visits_confirmation_check CHECK (
    (
      state = 'confirmed'
      AND confirmed_by IS NOT NULL
      AND confirmed_at IS NOT NULL
    )
    OR (
      state <> 'confirmed'
      AND confirmed_by IS NULL
      AND confirmed_at IS NULL
    )
  ),
  CONSTRAINT repair_visits_cancellation_check CHECK (
    (
      state = 'cancelled'
      AND cancelled_at IS NOT NULL
      AND char_length(btrim(cancellation_reason)) BETWEEN 2 AND 500
    )
    OR (
      state <> 'cancelled'
      AND cancelled_at IS NULL
      AND cancellation_reason IS NULL
    )
  ),
  CONSTRAINT repair_visits_pass_check
    CHECK ((pass_approval_id IS NULL) = (pass_linked_at IS NULL)),
  CONSTRAINT repair_visits_retry_key
    UNIQUE (society_id, proposed_by, client_request_id)
);

CREATE UNIQUE INDEX repair_visits_live_stage_idx
  ON public.repair_visits (society_id, repair_id, stage_id)
  WHERE state IN ('proposed', 'confirmed');
CREATE UNIQUE INDEX repair_visits_pass_idx
  ON public.repair_visits (society_id, pass_approval_id)
  WHERE pass_approval_id IS NOT NULL;
CREATE INDEX repair_visits_repair_idx
  ON public.repair_visits (society_id, repair_id, proposed_from);

CREATE TABLE public.repair_stage_attempts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  society_id uuid NOT NULL REFERENCES public.societies (id) ON DELETE RESTRICT,
  repair_id uuid NOT NULL,
  stage_id uuid NOT NULL,
  attempt_number integer NOT NULL CHECK (attempt_number > 0),
  submitted_by uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  submitted_at timestamptz NOT NULL DEFAULT now(),
  work_note text NOT NULL,
  evidence_reference text,
  check_state text NOT NULL DEFAULT 'pending'
    CHECK (check_state IN ('pending', 'pass', 'fail')),
  client_request_id uuid NOT NULL,
  CONSTRAINT repair_stage_attempts_repair_fkey
    FOREIGN KEY (society_id, repair_id)
    REFERENCES public.request_repairs (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT repair_stage_attempts_stage_fkey
    FOREIGN KEY (society_id, stage_id)
    REFERENCES public.repair_stages (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT repair_stage_attempts_stage_number_key
    UNIQUE (society_id, stage_id, attempt_number),
  CONSTRAINT repair_stage_attempts_society_id_id_key
    UNIQUE (society_id, id),
  CONSTRAINT repair_stage_attempts_retry_key
    UNIQUE (society_id, submitted_by, client_request_id),
  CONSTRAINT repair_stage_attempts_note_check
    CHECK (
      work_note = btrim(work_note)
      AND char_length(work_note) BETWEEN 2 AND 1000
      AND (
        evidence_reference IS NULL
        OR char_length(btrim(evidence_reference)) BETWEEN 2 AND 500
      )
    )
);

CREATE INDEX repair_stage_attempts_repair_idx
  ON public.repair_stage_attempts (society_id, repair_id, submitted_at DESC);

ALTER TABLE public.repair_estimates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.repair_estimate_answers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.repair_stages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.repair_visits ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.repair_stage_attempts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.repair_estimates, public.repair_estimate_answers,
  public.repair_stages, public.repair_visits, public.repair_stage_attempts
  FROM PUBLIC, anon, authenticated, service_role;
CREATE POLICY repair_estimates_no_direct_access
  ON public.repair_estimates FOR ALL TO authenticated USING (false) WITH CHECK (false);
CREATE POLICY repair_estimate_answers_no_direct_access
  ON public.repair_estimate_answers FOR ALL TO authenticated USING (false) WITH CHECK (false);
CREATE POLICY repair_stages_no_direct_access
  ON public.repair_stages FOR ALL TO authenticated USING (false) WITH CHECK (false);
CREATE POLICY repair_visits_no_direct_access
  ON public.repair_visits FOR ALL TO authenticated USING (false) WITH CHECK (false);
CREATE POLICY repair_stage_attempts_no_direct_access
  ON public.repair_stage_attempts FOR ALL TO authenticated USING (false) WITH CHECK (false);

CREATE FUNCTION private.repair_cancel_unused_passes(
  p_society_id uuid,
  p_repair_id uuid
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE changed integer;
BEGIN
  UPDATE public.visitor_pre_approvals AS approval
  SET status = 'cancelled'
  FROM public.repair_visits AS visit
  WHERE visit.society_id = p_society_id
    AND visit.repair_id = p_repair_id
    AND visit.pass_approval_id = approval.id
    AND approval.status = 'active';
  GET DIAGNOSTICS changed = ROW_COUNT;
  RETURN changed;
END;
$$;
REVOKE ALL ON FUNCTION private.repair_cancel_unused_passes(uuid, uuid)
  FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION public.request_repair_revise_estimate(
  p_society_id uuid,
  p_repair_id uuid,
  p_payer text,
  p_scope text,
  p_labour_paise bigint,
  p_material_ceiling_paise bigint,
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
  next_revision integer;
BEGIN
  repair := private.repair_admin_lock(p_society_id, p_repair_id);
  SELECT * INTO estimate
  FROM public.repair_estimates
  WHERE society_id = p_society_id
    AND proposed_by = auth.uid()
    AND client_request_id = p_client_request_id;
  IF FOUND THEN
    IF estimate.repair_id <> repair.id
      OR estimate.payer <> p_payer
      OR estimate.scope <> btrim(p_scope)
      OR estimate.labour_paise <> p_labour_paise
      OR estimate.material_ceiling_paise <> p_material_ceiling_paise
      OR NOT EXISTS (
        SELECT 1 FROM public.repair_events AS event
        WHERE event.repair_id = repair.id
          AND event.client_request_id = p_client_request_id
          AND (event.data->>'expected_version')::integer = p_expected_version
      )
    THEN
      RAISE EXCEPTION 'This estimate retry key belongs to another proposal.'
        USING ERRCODE = '23505', HINT = 'invalid_state';
    END IF;
    RETURN pg_catalog.to_jsonb(estimate);
  END IF;
  IF repair.version <> p_expected_version THEN
    RAISE EXCEPTION 'The repair changed. Refresh the estimate.'
      USING ERRCODE = '23505', HINT = 'stale_record';
  END IF;
  IF p_payer IS NULL OR p_payer NOT IN ('private', 'society', 'contract', 'disputed')
    OR p_scope IS NULL OR char_length(btrim(p_scope)) NOT BETWEEN 2 AND 2000
    OR p_labour_paise IS NULL OR p_labour_paise < 0
    OR p_material_ceiling_paise IS NULL OR p_material_ceiling_paise < 0
    OR p_labour_paise + p_material_ceiling_paise > 999999999999999
  THEN
    RAISE EXCEPTION 'Check the repair estimate.' USING ERRCODE = '22023';
  END IF;
  PERFORM private.repair_cancel_unused_passes(p_society_id, repair.id);
  UPDATE public.repair_estimates
  SET state = 'superseded'
  WHERE society_id = p_society_id AND repair_id = repair.id
    AND state IN ('awaiting_answer', 'accepted');
  next_revision := repair.current_estimate_revision + 1;
  INSERT INTO public.repair_estimates (
    society_id, repair_id, revision, payer, scope, labour_paise,
    material_ceiling_paise, total_paise, proposed_by, client_request_id,
    state
  ) VALUES (
    p_society_id, repair.id, next_revision, p_payer, btrim(p_scope),
    p_labour_paise, p_material_ceiling_paise,
    p_labour_paise + p_material_ceiling_paise, auth.uid(), p_client_request_id,
    CASE WHEN p_payer = 'private' THEN 'awaiting_answer' ELSE 'accepted' END
  ) RETURNING * INTO estimate;
  UPDATE public.request_repairs
  SET responsibility = p_payer,
      state = CASE WHEN p_payer = 'private' THEN 'awaiting_acceptance' ELSE 'planning' END,
      current_estimate_revision = next_revision,
      version = version + 1
  WHERE society_id = p_society_id AND id = repair.id;
  INSERT INTO public.repair_events (
    society_id, repair_id, event_type, actor_id, effective_revision, data,
    client_request_id
  ) VALUES (
    p_society_id, repair.id, 'estimate_created', auth.uid(), repair.version + 1,
    jsonb_build_object(
      'estimate_id', estimate.id, 'revision', next_revision,
      'expected_version', p_expected_version,
      'total_paise', estimate.total_paise, 'payer', p_payer
    ), p_client_request_id
  );
  RETURN pg_catalog.to_jsonb(estimate);
END;
$$;

CREATE FUNCTION public.request_repair_answer_estimate(
  p_society_id uuid,
  p_repair_id uuid,
  p_estimate_id uuid,
  p_decision text,
  p_reason text,
  p_adult_declaration boolean,
  p_expected_version integer,
  p_expected_revision integer,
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
  participant public.repair_participants;
  occupancy public.unit_occupants;
  existing public.repair_estimate_answers;
  answer public.repair_estimate_answers;
  repair_changed boolean;
BEGIN
  IF auth.uid() IS NULL
    OR NOT private.has_role(p_society_id, ARRAY['resident']::text[])
    OR NOT private.module_enabled(p_society_id, 'service_request')
    OR NOT private.society_writable(p_society_id)
  THEN
    RAISE EXCEPTION 'Estimate answers are not available.' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO repair
  FROM public.request_repairs
  WHERE society_id = p_society_id AND id = p_repair_id
  FOR UPDATE;
  repair_changed := NOT FOUND OR repair.version <> p_expected_version;
  IF repair_changed THEN
    SELECT answer_row.* INTO existing
    FROM public.repair_estimate_answers AS answer_row
    JOIN public.repair_estimates AS estimate_row
      ON estimate_row.society_id = answer_row.society_id
      AND estimate_row.id = answer_row.estimate_id
    WHERE answer_row.society_id = p_society_id
      AND answer_row.answered_by = auth.uid()
      AND answer_row.client_request_id = p_client_request_id;
    IF FOUND THEN
      IF existing.estimate_id <> p_estimate_id
        OR existing.decision <> p_decision
        OR existing.reason IS DISTINCT FROM NULLIF(btrim(p_reason), '')
        OR existing.adult_declaration
          IS DISTINCT FROM p_adult_declaration
      THEN
        RAISE EXCEPTION 'This estimate retry key belongs to another answer.'
          USING ERRCODE = '23505', HINT = 'invalid_state';
      END IF;
      RETURN pg_catalog.to_jsonb(existing);
    END IF;
  END IF;
  IF repair_changed THEN
    RAISE EXCEPTION 'The repair changed. Refresh the estimate.'
      USING ERRCODE = '23505', HINT = 'stale_record';
  END IF;
  SELECT participant_row.* INTO participant
  FROM public.repair_participants AS participant_row
  JOIN public.unit_occupants AS occupant
    ON occupant.society_id = participant_row.society_id
    AND occupant.id = participant_row.occupancy_id
  JOIN public.memberships AS membership
    ON membership.society_id = participant_row.society_id
    AND membership.id = participant_row.membership_id
  WHERE participant_row.society_id = p_society_id
    AND participant_row.repair_id = p_repair_id
    AND membership.user_id = auth.uid()
    AND membership.status = 'active'
    AND occupant.status = 'active';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Repair participation is no longer available.'
      USING ERRCODE = '42501';
  END IF;
  SELECT * INTO estimate
  FROM public.repair_estimates
  WHERE society_id = p_society_id AND id = p_estimate_id
    AND repair_id = repair.id AND revision = p_expected_revision
    AND state = 'awaiting_answer'
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'This estimate is no longer open.'
      USING ERRCODE = '23505', HINT = 'invalid_state';
  END IF;
  SELECT * INTO occupancy
  FROM public.unit_occupants
  WHERE society_id = p_society_id AND id = participant.occupancy_id
    AND status = 'active';
  IF occupancy.relationship = 'family'
    AND (NOT participant.family_permission OR p_adult_declaration IS DISTINCT FROM true)
  THEN
    RAISE EXCEPTION 'Family acceptance needs a current permission and adult declaration.'
      USING ERRCODE = '42501';
  END IF;
  IF occupancy.relationship NOT IN ('owner', 'tenant', 'family')
    OR p_decision NOT IN ('accepted', 'refused')
    OR (p_decision = 'refused' AND (
      p_reason IS NULL OR char_length(btrim(p_reason)) NOT BETWEEN 2 AND 1000
    ))
  THEN
    RAISE EXCEPTION 'Check the personal estimate answer.' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO existing FROM public.repair_estimate_answers
  WHERE society_id = p_society_id AND estimate_id = p_estimate_id;
  IF FOUND THEN
    IF existing.answered_by <> auth.uid()
      OR existing.decision <> p_decision
      OR existing.client_request_id <> p_client_request_id THEN
      RETURN pg_catalog.jsonb_build_object(
        'accepted', existing.decision = 'accepted',
        'already_answered', true,
        'answered_by', existing.answered_by
      );
    END IF;
    RETURN pg_catalog.to_jsonb(existing);
  END IF;
  INSERT INTO public.repair_estimate_answers (
    society_id, estimate_id, participant_id, occupancy_id, decision,
    adult_declaration, family_permission_snapshot, reason, answered_by,
    client_request_id
  ) VALUES (
    p_society_id, estimate.id, participant.id, occupancy.id, p_decision,
    CASE WHEN occupancy.relationship = 'family' THEN true ELSE false END,
    CASE WHEN occupancy.relationship = 'family' THEN participant.family_permission ELSE false END,
    NULLIF(btrim(p_reason), ''), auth.uid(), p_client_request_id
  ) RETURNING * INTO answer;
  UPDATE public.repair_estimates
  SET state = p_decision
  WHERE society_id = p_society_id AND id = estimate.id;
  UPDATE public.request_repairs
  SET state = CASE WHEN p_decision = 'accepted' THEN 'planning'
    ELSE 'awaiting_acceptance' END,
    version = version + 1
  WHERE society_id = p_society_id AND id = repair.id;
  INSERT INTO public.repair_events (
    society_id, repair_id, event_type, actor_id, effective_revision, data,
    client_request_id
  ) VALUES (
    p_society_id, repair.id, 'estimate_answered', auth.uid(), repair.version + 1,
    jsonb_build_object('estimate_id', estimate.id, 'decision', p_decision),
    p_client_request_id
  );
  RETURN pg_catalog.to_jsonb(answer);
END;
$$;

CREATE FUNCTION public.request_repair_plan_stages(
  p_society_id uuid,
  p_repair_id uuid,
  p_stages jsonb,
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
  stage jsonb;
  stage_ordinal integer := 0;
  final_count integer := 0;
  saved_ids uuid[] := ARRAY[]::uuid[];
  saved_id uuid;
  existing_event public.repair_events;
BEGIN
  repair := private.repair_admin_lock(p_society_id, p_repair_id);
  SELECT * INTO existing_event
  FROM public.repair_events
  WHERE society_id = p_society_id
    AND actor_id = auth.uid()
    AND client_request_id = p_client_request_id
    AND event_type = 'stages_planned';
  IF FOUND THEN
    IF existing_event.repair_id <> repair.id
      OR existing_event.data->'stages' IS DISTINCT FROM p_stages
      OR (existing_event.data->>'expected_version')::integer
        <> p_expected_version
    THEN
      RAISE EXCEPTION 'This stage retry key belongs to another plan.'
        USING ERRCODE = '23505', HINT = 'invalid_state';
    END IF;
    RETURN jsonb_build_object(
      'stage_ids', existing_event.data->'stage_ids',
      'version', repair.version
    );
  END IF;
  IF repair.version <> p_expected_version
    OR repair.state NOT IN ('planning', 'active') THEN
    RAISE EXCEPTION 'The repair stage plan changed or is not ready.'
      USING ERRCODE = '23505', HINT = 'stale_record';
  END IF;
  IF jsonb_typeof(p_stages) <> 'array'
    OR jsonb_array_length(p_stages) NOT BETWEEN 1 AND 30 THEN
    RAISE EXCEPTION 'Add one to thirty ordered stages.' USING ERRCODE = '22023';
  END IF;
  IF repair.state = 'active' OR EXISTS (
    SELECT 1 FROM public.repair_stage_attempts
    WHERE society_id = p_society_id AND repair_id = repair.id
  ) THEN
    RAISE EXCEPTION 'Promised checkpoints cannot be removed after work starts.'
      USING ERRCODE = '23505', HINT = 'invalid_state';
  END IF;
  DELETE FROM public.repair_stages
  WHERE society_id = p_society_id AND repair_id = repair.id;
  FOR stage IN SELECT value FROM jsonb_array_elements(p_stages)
  LOOP
    stage_ordinal := stage_ordinal + 1;
    IF char_length(btrim(stage->>'title')) NOT BETWEEN 1 AND 200
      OR (stage->>'checkpointRequired')::boolean IS DISTINCT FROM
        COALESCE((stage->>'checkpointRequired')::boolean, false)
      OR ((stage->>'finalRequired')::boolean AND
        NOT (stage->>'checkpointRequired')::boolean)
    THEN
      RAISE EXCEPTION 'Check the repair stage details.' USING ERRCODE = '22023';
    END IF;
    IF (stage->>'finalRequired')::boolean THEN final_count := final_count + 1; END IF;
    INSERT INTO public.repair_stages (
      society_id, repair_id, ordinal, title,
      checkpoint_required, final_required, promised
    ) VALUES (
      p_society_id, repair.id, stage_ordinal, btrim(stage->>'title'),
      COALESCE((stage->>'checkpointRequired')::boolean, false),
      COALESCE((stage->>'finalRequired')::boolean, false),
      COALESCE((stage->>'checkpointRequired')::boolean, false)
    ) RETURNING id INTO saved_id;
    saved_ids := array_append(saved_ids, saved_id);
  END LOOP;
  IF final_count <> 1
    OR (SELECT final_required FROM public.repair_stages
        WHERE society_id = p_society_id AND repair_id = repair.id
        ORDER BY repair_stages.ordinal DESC LIMIT 1) IS DISTINCT FROM true
  THEN
    RAISE EXCEPTION 'The last stage must contain the mandatory final check.'
      USING ERRCODE = '22023';
  END IF;
  UPDATE public.repair_stages
  SET state = 'active'
  WHERE society_id = p_society_id AND repair_id = repair.id
    AND repair_stages.ordinal = 1;
  UPDATE public.request_repairs
  SET state = 'active', version = version + 1
  WHERE society_id = p_society_id AND id = repair.id;
  INSERT INTO public.repair_events (
    society_id, repair_id, event_type, actor_id, effective_revision, data,
    client_request_id
  ) VALUES (
    p_society_id, repair.id, 'stages_planned', auth.uid(), repair.version + 1,
    jsonb_build_object(
      'stage_ids', to_jsonb(saved_ids),
      'stages', p_stages,
      'expected_version', p_expected_version
    ), p_client_request_id
  );
  RETURN jsonb_build_object('stage_ids', to_jsonb(saved_ids), 'version', repair.version + 1);
END;
$$;

CREATE FUNCTION public.request_repair_propose_visit(
  p_society_id uuid,
  p_repair_id uuid,
  p_stage_id uuid,
  p_proposed_from timestamptz,
  p_proposed_to timestamptz,
  p_expected_version integer,
  p_client_request_id uuid,
  p_request_trace text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE repair public.request_repairs; visit public.repair_visits;
BEGIN
  repair := private.repair_admin_lock(p_society_id, p_repair_id);
  SELECT * INTO visit FROM public.repair_visits
  WHERE society_id = p_society_id
    AND proposed_by = auth.uid()
    AND client_request_id = p_client_request_id;
  IF FOUND THEN
    IF visit.repair_id <> repair.id OR visit.stage_id <> p_stage_id
      OR date_trunc('milliseconds', visit.proposed_from)
        IS DISTINCT FROM date_trunc('milliseconds', p_proposed_from)
      OR date_trunc('milliseconds', visit.proposed_to)
        IS DISTINCT FROM date_trunc('milliseconds', p_proposed_to)
    THEN
      RAISE EXCEPTION 'This visit retry key belongs to another window.'
        USING ERRCODE = '23505', HINT = 'invalid_state';
    END IF;
    RETURN visit.id;
  END IF;
  IF repair.version <> p_expected_version
    OR p_proposed_from IS NULL OR p_proposed_to <= p_proposed_from
    OR p_proposed_from <= now()
  THEN
    RAISE EXCEPTION 'Choose a future visit window for this repair.'
      USING ERRCODE = '23505', HINT = 'stale_record';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.repair_stages
    WHERE society_id = p_society_id AND repair_id = repair.id AND id = p_stage_id
  ) THEN
    RAISE EXCEPTION 'Repair stage not found.' USING ERRCODE = 'P0002';
  END IF;
  INSERT INTO public.repair_visits (
    society_id, repair_id, stage_id, proposed_from, proposed_to,
    attempt_number, proposed_by, client_request_id
  ) VALUES (
    p_society_id, repair.id, p_stage_id, p_proposed_from, p_proposed_to,
    1 + COALESCE((
      SELECT max(attempt_number) FROM public.repair_visits
      WHERE society_id = p_society_id AND stage_id = p_stage_id
    ), 0), auth.uid(), p_client_request_id
  ) RETURNING * INTO visit;
  INSERT INTO public.repair_events (
    society_id, repair_id, event_type, actor_id, effective_revision, data,
    client_request_id
  ) VALUES (
    p_society_id, repair.id, 'visit_proposed', auth.uid(), repair.version,
    jsonb_build_object(
      'visit_id', visit.id, 'from', visit.proposed_from, 'to', visit.proposed_to
    ), p_client_request_id
  );
  UPDATE public.request_repairs SET version = version + 1
  WHERE society_id = p_society_id AND id = repair.id;
  RETURN visit.id;
END;
$$;

CREATE FUNCTION public.request_repair_confirm_visit(
  p_society_id uuid,
  p_visit_id uuid,
  p_expected_version integer,
  p_client_request_id uuid,
  p_request_trace text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE visit public.repair_visits; repair public.request_repairs;
BEGIN
  IF NOT private.has_role(p_society_id, ARRAY['resident']::text[])
    OR NOT private.module_enabled(p_society_id, 'service_request')
    OR NOT private.society_writable(p_society_id)
  THEN
    RAISE EXCEPTION 'Visit confirmation is not available.' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO visit FROM public.repair_visits
  WHERE society_id = p_society_id AND id = p_visit_id
  FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Visit not found.' USING ERRCODE = 'P0002'; END IF;
  SELECT * INTO repair FROM public.request_repairs
  WHERE society_id = p_society_id AND id = visit.repair_id
  FOR UPDATE;
  IF EXISTS (
    SELECT 1 FROM public.repair_events AS event
    WHERE event.repair_id = repair.id
      AND event.actor_id = auth.uid()
      AND event.event_type = 'visit_confirmed'
      AND event.client_request_id = p_client_request_id
      AND event.data->>'visit_id' = visit.id::text
  ) THEN
    RETURN visit.id;
  END IF;
  IF visit.state <> 'proposed'
    OR repair.version <> p_expected_version
    OR NOT private.repair_can_participate(p_society_id, repair.id)
  THEN
    RAISE EXCEPTION 'This visit cannot be confirmed.'
      USING ERRCODE = '23505', HINT = 'invalid_state';
  END IF;
  UPDATE public.repair_visits
  SET state = 'confirmed', confirmed_by = auth.uid(), confirmed_at = now()
  WHERE society_id = p_society_id AND id = visit.id;
  INSERT INTO public.repair_events (
    society_id, repair_id, event_type, actor_id, effective_revision, data,
    client_request_id
  ) VALUES (
    p_society_id, repair.id, 'visit_confirmed', auth.uid(), repair.version,
    jsonb_build_object('visit_id', visit.id), p_client_request_id
  );
  UPDATE public.request_repairs SET version = version + 1
  WHERE society_id = p_society_id AND id = repair.id;
  RETURN visit.id;
END;
$$;

CREATE FUNCTION public.request_repair_visit_pass_create(
  p_society_id uuid,
  p_visit_id uuid,
  p_visitor_name text,
  p_vehicle_no text,
  p_expected_version integer,
  p_client_request_id uuid,
  p_request_id text
)
RETURNS public.visitor_pre_approvals
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  visit public.repair_visits;
  repair public.request_repairs;
  request_row public.service_requests;
  approval public.visitor_pre_approvals;
BEGIN
  IF NOT private.has_role(p_society_id, ARRAY['resident']::text[])
    OR NOT private.module_enabled(p_society_id, 'visitor')
    OR NOT private.module_enabled(p_society_id, 'service_request')
    OR NOT private.society_writable(p_society_id)
  THEN
    RAISE EXCEPTION 'Repair visitor passes are not available.' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO visit FROM public.repair_visits
  WHERE society_id = p_society_id AND id = p_visit_id
  FOR UPDATE;
  SELECT * INTO repair FROM public.request_repairs
  WHERE society_id = p_society_id AND id = visit.repair_id
  FOR UPDATE;
  IF EXISTS (
    SELECT 1 FROM public.repair_events AS event
    WHERE event.repair_id = repair.id
      AND event.actor_id = auth.uid()
      AND event.event_type = 'visit_pass_linked'
      AND event.client_request_id = p_client_request_id
      AND event.data->>'visit_id' = visit.id::text
      AND event.data->>'visitor_name' = btrim(p_visitor_name)
      AND event.data->>'vehicle_no'
        IS NOT DISTINCT FROM NULLIF(btrim(p_vehicle_no), '')
  ) THEN
    SELECT preapproval.* INTO approval
    FROM public.visitor_pre_approvals AS preapproval
    WHERE preapproval.society_id = p_society_id
      AND preapproval.id = visit.pass_approval_id;
    RETURN approval;
  END IF;
  IF NOT FOUND OR visit.state <> 'confirmed' OR visit.pass_approval_id IS NOT NULL
    OR repair.version <> p_expected_version
    OR NOT private.repair_can_participate(p_society_id, repair.id)
  THEN
    RAISE EXCEPTION 'The confirmed visit cannot receive a pass.'
      USING ERRCODE = '23505', HINT = 'invalid_state';
  END IF;
  SELECT * INTO request_row FROM public.service_requests
  WHERE society_id = p_society_id AND id = repair.primary_request_id;
  IF request_row.unit_id IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.unit_occupants AS occupant
    JOIN public.memberships AS membership
      ON membership.society_id = occupant.society_id
      AND membership.id = occupant.membership_id
    WHERE occupant.society_id = p_society_id
      AND occupant.unit_id = request_row.unit_id
      AND occupant.status = 'active'
      AND occupant.is_approver
      AND membership.user_id = auth.uid()
      AND membership.status = 'active'
  ) THEN
    RAISE EXCEPTION 'Only an active VIS-5 approver can create this pass.'
      USING ERRCODE = '42501';
  END IF;
  approval := public.visitor_pre_approval_create(
    request_row.unit_id, p_visitor_name, visit.proposed_from, visit.proposed_to,
    p_vehicle_no, p_request_id
  );
  UPDATE public.repair_visits
  SET pass_approval_id = approval.id, pass_linked_at = now()
  WHERE society_id = p_society_id AND id = visit.id;
  UPDATE public.request_repairs SET version = version + 1
  WHERE society_id = p_society_id AND id = repair.id;
  INSERT INTO public.repair_events (
    society_id, repair_id, event_type, actor_id, effective_revision, data,
    client_request_id
  ) VALUES (
    p_society_id, repair.id, 'visit_pass_linked', auth.uid(),
    repair.version + 1,
    jsonb_build_object(
      'visit_id', visit.id,
      'approval_id', approval.id,
      'visitor_name', btrim(p_visitor_name),
      'vehicle_no', NULLIF(btrim(p_vehicle_no), '')
    ),
    p_client_request_id
  );
  RETURN approval;
END;
$$;

CREATE FUNCTION public.request_repair_submit_stage(
  p_society_id uuid,
  p_stage_id uuid,
  p_work_note text,
  p_evidence_reference text,
  p_expected_version integer,
  p_client_request_id uuid,
  p_request_trace text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  stage public.repair_stages;
  repair public.request_repairs;
  request_row public.service_requests;
  attempt public.repair_stage_attempts;
BEGIN
  IF NOT private.module_enabled(p_society_id, 'service_request')
    OR NOT private.society_writable(p_society_id)
  THEN
    RAISE EXCEPTION 'Stage submissions are not available.' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO stage FROM public.repair_stages
  WHERE society_id = p_society_id AND id = p_stage_id
  FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Repair stage not found.' USING ERRCODE = 'P0002'; END IF;
  SELECT * INTO attempt FROM public.repair_stage_attempts
  WHERE society_id = p_society_id
    AND submitted_by = auth.uid()
    AND client_request_id = p_client_request_id;
  IF FOUND THEN
    IF attempt.stage_id <> p_stage_id
      OR attempt.work_note <> btrim(p_work_note)
      OR attempt.evidence_reference
        IS DISTINCT FROM NULLIF(btrim(p_evidence_reference), '')
    THEN
      RAISE EXCEPTION 'This stage retry key belongs to another submission.'
        USING ERRCODE = '23505', HINT = 'invalid_state';
    END IF;
    RETURN attempt.id;
  END IF;
  SELECT * INTO repair FROM public.request_repairs
  WHERE society_id = p_society_id AND id = stage.repair_id
  FOR UPDATE;
  SELECT * INTO request_row FROM public.service_requests
  WHERE society_id = p_society_id AND id = repair.primary_request_id;
  IF repair.version <> p_expected_version
    OR stage.state NOT IN ('active', 'failed')
    OR (
      NOT private.has_role(p_society_id, ARRAY['admin']::text[])
      AND NOT EXISTS (
        SELECT 1 FROM public.memberships AS membership
        WHERE membership.society_id = p_society_id
          AND membership.id = request_row.assigned_membership_id
          AND membership.user_id = auth.uid()
          AND membership.status = 'active'
      )
    )
    OR p_work_note IS NULL
    OR char_length(btrim(p_work_note)) NOT BETWEEN 2 AND 1000
  THEN
    RAISE EXCEPTION 'This stage cannot be submitted.'
      USING ERRCODE = '23505', HINT = 'invalid_state';
  END IF;
  INSERT INTO public.repair_stage_attempts (
    society_id, repair_id, stage_id, attempt_number, submitted_by,
    work_note, evidence_reference, client_request_id
  ) VALUES (
    p_society_id, repair.id, stage.id,
    1 + COALESCE((
      SELECT max(attempt_number) FROM public.repair_stage_attempts
      WHERE society_id = p_society_id AND stage_id = stage.id
    ), 0),
    auth.uid(), btrim(p_work_note), NULLIF(btrim(p_evidence_reference), ''),
    p_client_request_id
  ) RETURNING * INTO attempt;
  UPDATE public.repair_stages SET state = 'submitted'
  WHERE society_id = p_society_id AND id = stage.id;
  UPDATE public.repair_visits SET state = 'completed'
  WHERE society_id = p_society_id AND repair_id = repair.id
    AND stage_id = stage.id AND state = 'confirmed';
  UPDATE public.request_repairs
  SET state = 'awaiting_check', version = version + 1
  WHERE society_id = p_society_id AND id = repair.id;
  INSERT INTO public.repair_events (
    society_id, repair_id, event_type, actor_id, effective_revision, data,
    client_request_id
  ) VALUES (
    p_society_id, repair.id, 'stage_submitted', auth.uid(), repair.version + 1,
    jsonb_build_object(
      'stage_id', stage.id, 'attempt_id', attempt.id,
      'attempt_number', attempt.attempt_number
    ), p_client_request_id
  );
  RETURN attempt.id;
END;
$$;

REVOKE ALL ON FUNCTION public.request_repair_revise_estimate(
  uuid, uuid, text, text, bigint, bigint, integer, uuid, text
), public.request_repair_answer_estimate(
  uuid, uuid, uuid, text, text, boolean, integer, integer, uuid, text
), public.request_repair_plan_stages(
  uuid, uuid, jsonb, integer, uuid, text
), public.request_repair_propose_visit(
  uuid, uuid, uuid, timestamptz, timestamptz, integer, uuid, text
), public.request_repair_confirm_visit(
  uuid, uuid, integer, uuid, text
), public.request_repair_visit_pass_create(
  uuid, uuid, text, text, integer, uuid, text
), public.request_repair_submit_stage(
  uuid, uuid, text, text, integer, uuid, text
) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.request_repair_revise_estimate(
  uuid, uuid, text, text, bigint, bigint, integer, uuid, text
), public.request_repair_answer_estimate(
  uuid, uuid, uuid, text, text, boolean, integer, integer, uuid, text
), public.request_repair_plan_stages(
  uuid, uuid, jsonb, integer, uuid, text
), public.request_repair_propose_visit(
  uuid, uuid, uuid, timestamptz, timestamptz, integer, uuid, text
), public.request_repair_confirm_visit(
  uuid, uuid, integer, uuid, text
), public.request_repair_visit_pass_create(
  uuid, uuid, text, text, integer, uuid, text
), public.request_repair_submit_stage(
  uuid, uuid, text, text, integer, uuid, text
) TO authenticated;
