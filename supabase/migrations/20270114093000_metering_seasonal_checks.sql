-- Add editable seasonal templates, assigned findings and bounded follow-up reminders.

CREATE TABLE public.metering_seasonal_templates (
  id uuid PRIMARY KEY DEFAULT extensions.gen_random_uuid(),
  society_id uuid NOT NULL REFERENCES public.societies (id) ON DELETE RESTRICT,
  template_kind text NOT NULL
    CHECK (template_kind IN (
      'summer', 'monsoon', 'supplies', 'tank', 'pest', 'safety'
    )),
  title text NOT NULL
    CHECK (title = btrim(title) AND char_length(title) BETWEEN 1 AND 120),
  instructions text NOT NULL
    CHECK (
      instructions = btrim(instructions)
      AND char_length(instructions) BETWEEN 1 AND 2000
    ),
  active boolean NOT NULL DEFAULT true,
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  client_request_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  created_by uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_by uuid REFERENCES public.profiles (id) ON DELETE RESTRICT,
  UNIQUE (society_id, id),
  UNIQUE (society_id, created_by, client_request_id)
);

CREATE UNIQUE INDEX metering_seasonal_templates_title_key
  ON public.metering_seasonal_templates (society_id, lower(title));
CREATE INDEX metering_seasonal_templates_kind_idx
  ON public.metering_seasonal_templates (society_id, template_kind, active);
CREATE INDEX metering_seasonal_templates_created_by_idx
  ON public.metering_seasonal_templates (created_by);
CREATE INDEX metering_seasonal_templates_updated_by_idx
  ON public.metering_seasonal_templates (updated_by);

CREATE TABLE public.metering_seasonal_checks (
  id uuid PRIMARY KEY DEFAULT extensions.gen_random_uuid(),
  society_id uuid NOT NULL,
  template_id uuid NOT NULL,
  resource_id uuid,
  assignee_id uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  title text NOT NULL
    CHECK (title = btrim(title) AND char_length(title) BETWEEN 1 AND 120),
  instructions text NOT NULL
    CHECK (
      instructions = btrim(instructions)
      AND char_length(instructions) BETWEEN 1 AND 2000
    ),
  due_date date NOT NULL,
  status text NOT NULL DEFAULT 'assigned'
    CHECK (status IN ('assigned', 'submitted', 'returned', 'closed', 'cancelled')),
  assigned_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  closed_at timestamptz,
  linked_duty_occurrence_id uuid,
  linked_repair_id uuid,
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  client_request_id uuid NOT NULL,
  created_by uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_by uuid REFERENCES public.profiles (id) ON DELETE RESTRICT,
  CONSTRAINT metering_seasonal_checks_template_fkey
    FOREIGN KEY (society_id, template_id)
    REFERENCES public.metering_seasonal_templates (society_id, id)
    ON DELETE RESTRICT,
  CONSTRAINT metering_seasonal_checks_resource_fkey
    FOREIGN KEY (society_id, resource_id)
    REFERENCES public.metering_resources (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT metering_seasonal_checks_duty_fkey
    FOREIGN KEY (society_id, linked_duty_occurrence_id)
    REFERENCES public.duty_occurrences (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT metering_seasonal_checks_repair_fkey
    FOREIGN KEY (society_id, linked_repair_id)
    REFERENCES public.service_requests (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT metering_seasonal_checks_state_check CHECK (
    (
      status IN ('assigned', 'submitted', 'returned')
      AND closed_at IS NULL
    )
    OR (status IN ('closed', 'cancelled') AND closed_at IS NOT NULL)
  ),
  UNIQUE (society_id, id),
  UNIQUE (society_id, created_by, client_request_id)
);

CREATE INDEX metering_seasonal_checks_due_idx
  ON public.metering_seasonal_checks (
    society_id, status, due_date, assignee_id
  );
CREATE INDEX metering_seasonal_checks_resource_idx
  ON public.metering_seasonal_checks (society_id, resource_id, due_date);
CREATE INDEX metering_seasonal_checks_template_direct_idx
  ON public.metering_seasonal_checks (society_id, template_id);
CREATE INDEX metering_seasonal_checks_assignee_direct_idx
  ON public.metering_seasonal_checks (assignee_id);
CREATE INDEX metering_seasonal_checks_duty_direct_idx
  ON public.metering_seasonal_checks (society_id, linked_duty_occurrence_id);
CREATE INDEX metering_seasonal_checks_repair_direct_idx
  ON public.metering_seasonal_checks (society_id, linked_repair_id);
CREATE INDEX metering_seasonal_checks_created_by_idx
  ON public.metering_seasonal_checks (created_by);
CREATE INDEX metering_seasonal_checks_updated_by_idx
  ON public.metering_seasonal_checks (updated_by);

CREATE TABLE public.metering_findings (
  id uuid PRIMARY KEY DEFAULT extensions.gen_random_uuid(),
  society_id uuid NOT NULL,
  check_id uuid NOT NULL,
  submitted_by uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  result text NOT NULL CHECK (result IN ('clear', 'needs_followup')),
  note text NOT NULL
    CHECK (note = btrim(note) AND char_length(note) BETWEEN 3 AND 2000),
  evidence_reference text
    CHECK (
      evidence_reference IS NULL
      OR (
        evidence_reference = btrim(evidence_reference)
        AND char_length(evidence_reference) <= 500
      )
    ),
  status text NOT NULL DEFAULT 'submitted'
    CHECK (status IN ('submitted', 'confirmed', 'returned')),
  review_reason text
    CHECK (
      review_reason IS NULL
      OR (
        review_reason = btrim(review_reason)
        AND char_length(review_reason) BETWEEN 3 AND 500
      )
    ),
  reviewed_at timestamptz,
  reviewed_by uuid REFERENCES public.profiles (id) ON DELETE RESTRICT,
  client_request_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CONSTRAINT metering_findings_check_fkey
    FOREIGN KEY (society_id, check_id)
    REFERENCES public.metering_seasonal_checks (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT metering_findings_state_check CHECK (
    (
      status = 'submitted'
      AND review_reason IS NULL
      AND reviewed_at IS NULL
      AND reviewed_by IS NULL
    )
    OR (
      status IN ('confirmed', 'returned')
      AND reviewed_at IS NOT NULL
      AND reviewed_by IS NOT NULL
      AND (status = 'confirmed' OR review_reason IS NOT NULL)
    )
  ),
  UNIQUE (society_id, id),
  UNIQUE (society_id, submitted_by, client_request_id)
);

CREATE INDEX metering_findings_check_idx
  ON public.metering_findings (society_id, check_id, created_at);
CREATE INDEX metering_findings_submitted_by_idx
  ON public.metering_findings (submitted_by);
CREATE INDEX metering_findings_reviewed_by_idx
  ON public.metering_findings (reviewed_by);

CREATE TABLE public.metering_seasonal_notice_keys (
  id uuid PRIMARY KEY DEFAULT extensions.gen_random_uuid(),
  society_id uuid NOT NULL,
  check_id uuid NOT NULL,
  milestone text NOT NULL CHECK (milestone IN ('due', 'overdue_7')),
  recipient_id uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CONSTRAINT metering_seasonal_notice_keys_check_fkey
    FOREIGN KEY (society_id, check_id)
    REFERENCES public.metering_seasonal_checks (society_id, id) ON DELETE RESTRICT,
  UNIQUE (society_id, check_id, milestone, recipient_id)
);
CREATE INDEX metering_seasonal_notice_keys_recipient_idx
  ON public.metering_seasonal_notice_keys (recipient_id);

ALTER TABLE public.metering_seasonal_templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.metering_seasonal_checks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.metering_findings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.metering_seasonal_notice_keys ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE
  public.metering_seasonal_templates,
  public.metering_seasonal_checks,
  public.metering_findings,
  public.metering_seasonal_notice_keys
FROM PUBLIC, anon, authenticated, service_role;
CREATE POLICY metering_seasonal_templates_no_direct_access
  ON public.metering_seasonal_templates FOR ALL TO authenticated
  USING (false) WITH CHECK (false);
CREATE POLICY metering_seasonal_checks_no_direct_access
  ON public.metering_seasonal_checks FOR ALL TO authenticated
  USING (false) WITH CHECK (false);
CREATE POLICY metering_findings_no_direct_access
  ON public.metering_findings FOR ALL TO authenticated
  USING (false) WITH CHECK (false);
CREATE POLICY metering_seasonal_notice_keys_no_direct_access
  ON public.metering_seasonal_notice_keys FOR ALL TO authenticated
  USING (false) WITH CHECK (false);

CREATE TRIGGER metering_seasonal_templates_set_updated_at
  BEFORE UPDATE ON public.metering_seasonal_templates
  FOR EACH ROW EXECUTE FUNCTION private.set_updated_at_and_actor();
CREATE TRIGGER metering_seasonal_templates_no_delete
  BEFORE DELETE ON public.metering_seasonal_templates
  FOR EACH ROW EXECUTE FUNCTION private.reject_append_only_mutation();
CREATE TRIGGER metering_seasonal_checks_set_updated_at
  BEFORE UPDATE ON public.metering_seasonal_checks
  FOR EACH ROW EXECUTE FUNCTION private.set_updated_at_and_actor();
CREATE TRIGGER metering_seasonal_checks_no_delete
  BEFORE DELETE ON public.metering_seasonal_checks
  FOR EACH ROW EXECUTE FUNCTION private.reject_append_only_mutation();
CREATE TRIGGER metering_findings_no_delete
  BEFORE DELETE ON public.metering_findings
  FOR EACH ROW EXECUTE FUNCTION private.reject_append_only_mutation();
CREATE TRIGGER metering_seasonal_notice_keys_no_change
  BEFORE DELETE OR UPDATE ON public.metering_seasonal_notice_keys
  FOR EACH ROW EXECUTE FUNCTION private.reject_append_only_mutation();

CREATE FUNCTION public.metering_seasonal_template_save(
  p_society_id uuid,
  p_template_id uuid,
  p_template_kind text,
  p_title text,
  p_instructions text,
  p_active boolean,
  p_expected_version integer,
  p_client_request_id uuid,
  p_request_id text
) RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  template public.metering_seasonal_templates;
  result_id uuid;
  replayed boolean := false;
BEGIN
  PERFORM private.metering_write_begin(p_society_id, ARRAY['admin']::text[]);
  SELECT * INTO template
  FROM public.metering_seasonal_templates
  WHERE society_id = p_society_id AND id = p_template_id
  FOR UPDATE;
  IF p_template_id IS NOT NULL AND (
    NOT FOUND OR template.version IS DISTINCT FROM p_expected_version
  ) THEN
    RAISE EXCEPTION 'Template changed. Refresh and retry.' USING ERRCODE = '40001';
  END IF;
  IF p_template_id IS NULL THEN
    INSERT INTO public.metering_seasonal_templates (
      society_id, template_kind, title, instructions, active,
      client_request_id, created_by, updated_by
    ) VALUES (
      p_society_id, p_template_kind, btrim(p_title), btrim(p_instructions),
      p_active, p_client_request_id, auth.uid(), auth.uid()
    )
    ON CONFLICT (society_id, created_by, client_request_id) DO NOTHING
    RETURNING id INTO result_id;
    IF result_id IS NULL THEN
      SELECT id INTO result_id
      FROM public.metering_seasonal_templates
      WHERE society_id = p_society_id
        AND created_by = auth.uid()
        AND client_request_id = p_client_request_id;
      replayed := true;
    END IF;
  ELSE
    UPDATE public.metering_seasonal_templates
    SET
      template_kind = p_template_kind,
      title = btrim(p_title),
      instructions = btrim(p_instructions),
      active = p_active,
      version = version + 1,
      updated_at = clock_timestamp(),
      updated_by = auth.uid()
    WHERE society_id = p_society_id AND id = p_template_id
    RETURNING id INTO result_id;
  END IF;
  IF replayed THEN
    RETURN result_id;
  END IF;
  INSERT INTO public.audit_logs (
    society_id, actor_id, actor_role, action, entity_type, entity_id,
    "after", request_id
  ) VALUES (
    p_society_id, auth.uid(), 'admin', 'metering.seasonal_template.save',
    'metering_seasonal_template', result_id::text,
    jsonb_build_object('template_kind', p_template_kind, 'active', p_active),
    p_request_id
  );
  RETURN result_id;
END;
$$;

REVOKE ALL ON FUNCTION public.metering_seasonal_template_save(
  uuid, uuid, text, text, text, boolean, integer, uuid, text
) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.metering_seasonal_template_save(
  uuid, uuid, text, text, text, boolean, integer, uuid, text
) TO authenticated;

CREATE FUNCTION public.metering_seasonal_check_save(
  p_society_id uuid,
  p_template_id uuid,
  p_resource_id uuid,
  p_assignee_id uuid,
  p_due_date date,
  p_linked_duty_occurrence_id uuid,
  p_linked_repair_id uuid,
  p_client_request_id uuid,
  p_request_id text
) RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  template public.metering_seasonal_templates;
  result_id uuid;
BEGIN
  PERFORM private.metering_write_begin(p_society_id, ARRAY['admin']::text[]);
  SELECT * INTO template
  FROM public.metering_seasonal_templates
  WHERE society_id = p_society_id AND id = p_template_id AND active
  FOR KEY SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Choose an active seasonal template.' USING ERRCODE = '22023';
  END IF;
  IF NOT EXISTS (
    SELECT 1
    FROM public.memberships AS membership
    WHERE membership.society_id = p_society_id
      AND membership.user_id = p_assignee_id
      AND membership.status = 'active'
      AND membership.roles && ARRAY['admin', 'hk_supervisor']::text[]
  ) THEN
    RAISE EXCEPTION 'Assign an active admin or housekeeping supervisor.'
      USING ERRCODE = '42501';
  END IF;
  IF p_due_date IS NULL OR p_due_date < private.metering_today(p_society_id) THEN
    RAISE EXCEPTION 'Choose today or a future due date.' USING ERRCODE = '22023';
  END IF;
  IF p_resource_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.metering_resources
    WHERE society_id = p_society_id AND id = p_resource_id AND active
  ) THEN
    RAISE EXCEPTION 'Choose an active resource.' USING ERRCODE = '22023';
  END IF;
  INSERT INTO public.metering_seasonal_checks (
    society_id, template_id, resource_id, assignee_id, title, instructions,
    due_date, linked_duty_occurrence_id, linked_repair_id,
    client_request_id, created_by, updated_by
  ) VALUES (
    p_society_id, p_template_id, p_resource_id, p_assignee_id, template.title,
    template.instructions, p_due_date, p_linked_duty_occurrence_id,
    p_linked_repair_id, p_client_request_id, auth.uid(), auth.uid()
  )
  ON CONFLICT (society_id, created_by, client_request_id) DO NOTHING
  RETURNING id INTO result_id;
  IF result_id IS NULL THEN
    SELECT id INTO result_id
    FROM public.metering_seasonal_checks
    WHERE society_id = p_society_id
      AND created_by = auth.uid()
      AND client_request_id = p_client_request_id;
    RETURN result_id;
  END IF;
  INSERT INTO public.audit_logs (
    society_id, actor_id, actor_role, action, entity_type, entity_id,
    "after", request_id
  ) VALUES (
    p_society_id, auth.uid(), 'admin', 'metering.seasonal_check.assign',
    'metering_seasonal_check', result_id::text,
    jsonb_build_object(
      'assignee_id', p_assignee_id,
      'due_date', p_due_date,
      'linked_duty_occurrence_id', p_linked_duty_occurrence_id,
      'linked_repair_id', p_linked_repair_id
    ),
    p_request_id
  );
  RETURN result_id;
END;
$$;

REVOKE ALL ON FUNCTION public.metering_seasonal_check_save(
  uuid, uuid, uuid, uuid, date, uuid, uuid, uuid, text
) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.metering_seasonal_check_save(
  uuid, uuid, uuid, uuid, date, uuid, uuid, uuid, text
) TO authenticated;

CREATE FUNCTION public.metering_finding_submit(
  p_society_id uuid,
  p_check_id uuid,
  p_result text,
  p_note text,
  p_evidence_reference text,
  p_client_request_id uuid,
  p_request_id text
) RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  check_row public.metering_seasonal_checks;
  result_id uuid;
BEGIN
  PERFORM private.metering_write_begin(
    p_society_id, ARRAY['admin', 'hk_supervisor']::text[]
  );
  SELECT * INTO check_row
  FROM public.metering_seasonal_checks
  WHERE society_id = p_society_id
    AND id = p_check_id
    AND status IN ('assigned', 'returned')
  FOR UPDATE;
  IF NOT FOUND OR (
    check_row.assignee_id <> auth.uid()
    AND NOT private.has_role(p_society_id, ARRAY['admin']::text[])
  ) THEN
    RAISE EXCEPTION 'This seasonal check is not available to you.'
      USING ERRCODE = '42501';
  END IF;
  IF p_evidence_reference IS NULL OR btrim(p_evidence_reference) = '' THEN
    RAISE EXCEPTION 'Add evidence for the seasonal finding.' USING ERRCODE = '22023';
  END IF;
  INSERT INTO public.metering_findings (
    society_id, check_id, submitted_by, result, note, evidence_reference,
    client_request_id
  ) VALUES (
    p_society_id, p_check_id, auth.uid(), p_result, btrim(p_note),
    btrim(p_evidence_reference), p_client_request_id
  )
  ON CONFLICT (society_id, submitted_by, client_request_id) DO NOTHING
  RETURNING id INTO result_id;
  IF result_id IS NULL THEN
    SELECT id INTO result_id
    FROM public.metering_findings
    WHERE society_id = p_society_id
      AND submitted_by = auth.uid()
      AND client_request_id = p_client_request_id;
    RETURN result_id;
  END IF;
  UPDATE public.metering_seasonal_checks
  SET status = 'submitted', version = version + 1,
      updated_at = clock_timestamp(), updated_by = auth.uid()
  WHERE society_id = p_society_id AND id = p_check_id;
  INSERT INTO public.audit_logs (
    society_id, actor_id, actor_role, action, entity_type, entity_id,
    "after", request_id
  ) VALUES (
    p_society_id, auth.uid(),
    CASE WHEN private.has_role(p_society_id, ARRAY['admin']::text[])
      THEN 'admin' ELSE 'hk_supervisor' END,
    'metering.finding.submit', 'metering_finding', result_id::text,
    jsonb_build_object('check_id', p_check_id, 'result', p_result),
    p_request_id
  );
  RETURN result_id;
END;
$$;

REVOKE ALL ON FUNCTION public.metering_finding_submit(
  uuid, uuid, text, text, text, uuid, text
) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.metering_finding_submit(
  uuid, uuid, text, text, text, uuid, text
) TO authenticated;

CREATE FUNCTION public.metering_finding_review(
  p_society_id uuid,
  p_finding_id uuid,
  p_decision text,
  p_reason text,
  p_request_id text
) RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  finding public.metering_findings;
  check_row public.metering_seasonal_checks;
BEGIN
  PERFORM private.metering_write_begin(p_society_id, ARRAY['admin']::text[]);
  IF EXISTS (
    SELECT 1
    FROM public.audit_logs
    WHERE society_id = p_society_id
      AND actor_id = auth.uid()
      AND action = 'metering.finding.review'
      AND entity_type = 'metering_finding'
      AND entity_id = p_finding_id::text
      AND request_id = p_request_id
  ) THEN
    RETURN;
  END IF;
  IF p_decision NOT IN ('confirm', 'return')
    OR p_decision = 'return' AND (
      p_reason IS NULL OR char_length(btrim(p_reason)) < 3
    )
  THEN
    RAISE EXCEPTION 'Choose a review and give a reason for a return.'
      USING ERRCODE = '22023';
  END IF;
  SELECT * INTO finding
  FROM public.metering_findings
  WHERE society_id = p_society_id AND id = p_finding_id AND status = 'submitted'
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Finding changed. Refresh and retry.' USING ERRCODE = '40001';
  END IF;
  SELECT * INTO check_row
  FROM public.metering_seasonal_checks
  WHERE society_id = p_society_id AND id = finding.check_id
  FOR UPDATE;
  INSERT INTO public.metering_findings AS correction (
    id, society_id, check_id, submitted_by, result, note, evidence_reference,
    status, review_reason, reviewed_at, reviewed_by, client_request_id, created_at
  ) VALUES (
    finding.id, finding.society_id, finding.check_id, finding.submitted_by,
    finding.result, finding.note, finding.evidence_reference,
    CASE p_decision WHEN 'confirm' THEN 'confirmed' ELSE 'returned' END,
    NULLIF(btrim(p_reason), ''), clock_timestamp(), auth.uid(),
    finding.client_request_id, finding.created_at
  )
  ON CONFLICT (society_id, submitted_by, client_request_id)
  DO UPDATE SET
    status = excluded.status,
    review_reason = excluded.review_reason,
    reviewed_at = excluded.reviewed_at,
    reviewed_by = excluded.reviewed_by;
  UPDATE public.metering_seasonal_checks
  SET
    status = CASE p_decision WHEN 'confirm' THEN 'closed' ELSE 'returned' END,
    closed_at = CASE p_decision WHEN 'confirm' THEN clock_timestamp() ELSE NULL END,
    version = version + 1,
    updated_at = clock_timestamp(),
    updated_by = auth.uid()
  WHERE society_id = p_society_id AND id = finding.check_id;
  INSERT INTO public.audit_logs (
    society_id, actor_id, actor_role, action, entity_type, entity_id,
    "after", request_id
  ) VALUES (
    p_society_id, auth.uid(), 'admin', 'metering.finding.review',
    'metering_finding', p_finding_id::text,
    jsonb_build_object('decision', p_decision), p_request_id
  );
END;
$$;

REVOKE ALL ON FUNCTION public.metering_finding_review(
  uuid, uuid, text, text, text
) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.metering_finding_review(
  uuid, uuid, text, text, text
) TO authenticated;

CREATE FUNCTION public.metering_seasonal_get(
  p_society_id uuid
) RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  can_manage boolean;
BEGIN
  PERFORM private.metering_authorize(
    p_society_id,
    ARRAY['admin', 'committee', 'hk_supervisor']::text[],
    false
  );
  can_manage := private.has_role(p_society_id, ARRAY['admin']::text[]);
  RETURN jsonb_build_object(
    'can_manage', can_manage,
    'templates', COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object(
          'id', template.id,
          'template_kind', template.template_kind,
          'title', template.title,
          'instructions', template.instructions,
          'active', template.active,
          'version', template.version
        )
        ORDER BY template.template_kind, template.title
      )
      FROM public.metering_seasonal_templates AS template
      WHERE template.society_id = p_society_id
        AND (can_manage OR template.active)
    ), '[]'::jsonb),
    'checks', COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object(
          'id', check_row.id,
          'template_id', check_row.template_id,
          'resource_id', check_row.resource_id,
          'assignee_id', check_row.assignee_id,
          'title', check_row.title,
          'instructions', check_row.instructions,
          'due_date', check_row.due_date,
          'status', check_row.status,
          'linked_duty_occurrence_id', check_row.linked_duty_occurrence_id,
          'linked_repair_id', check_row.linked_repair_id,
          'version', check_row.version
        )
        ORDER BY check_row.due_date, check_row.title
      )
      FROM public.metering_seasonal_checks AS check_row
      WHERE check_row.society_id = p_society_id
        AND (
          can_manage
          OR private.has_role(p_society_id, ARRAY['committee']::text[])
          OR check_row.assignee_id = auth.uid()
        )
    ), '[]'::jsonb),
    'findings', COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object(
          'id', finding.id,
          'check_id', finding.check_id,
          'submitted_by', finding.submitted_by,
          'result', finding.result,
          'note', finding.note,
          'evidence_reference', finding.evidence_reference,
          'status', finding.status,
          'review_reason', finding.review_reason,
          'created_at', finding.created_at
        )
        ORDER BY finding.created_at DESC
      )
      FROM public.metering_findings AS finding
      JOIN public.metering_seasonal_checks AS check_row
        ON check_row.society_id = finding.society_id
        AND check_row.id = finding.check_id
      WHERE finding.society_id = p_society_id
        AND (
          can_manage
          OR private.has_role(p_society_id, ARRAY['committee']::text[])
          OR check_row.assignee_id = auth.uid()
        )
    ), '[]'::jsonb)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.metering_seasonal_get(uuid)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.metering_seasonal_get(uuid)
  TO authenticated;

CREATE FUNCTION public.metering_seasonal_reminders_run(
  p_society_id uuid,
  p_period_key text
) RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  check_row record;
  notice_id uuid;
  inserted integer := 0;
  today date;
  milestone text;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'Service role is required.' USING ERRCODE = '42501';
  END IF;
  today := private.metering_today(p_society_id);
  FOR check_row IN
    SELECT check_item.*
    FROM public.metering_seasonal_checks AS check_item
    WHERE check_item.society_id = p_society_id
      AND check_item.status IN ('assigned', 'returned')
      AND (
        check_item.due_date = today
        OR check_item.due_date = today - 7
      )
  LOOP
    milestone := CASE
      WHEN check_row.due_date = today THEN 'due'
      ELSE 'overdue_7'
    END;
    IF EXISTS (
      SELECT 1
      FROM public.memberships AS membership
      WHERE membership.society_id = p_society_id
        AND membership.user_id = check_row.assignee_id
        AND membership.status = 'active'
    ) THEN
      INSERT INTO public.metering_seasonal_notice_keys (
        society_id, check_id, milestone, recipient_id
      ) VALUES (
        p_society_id, check_row.id, milestone, check_row.assignee_id
      )
      ON CONFLICT DO NOTHING
      RETURNING id INTO notice_id;
      IF notice_id IS NOT NULL THEN
        PERFORM private.create_notification(
          p_society_id, check_row.assignee_id, 'metering_update',
          CASE milestone
            WHEN 'due' THEN 'Seasonal check due'
            ELSE 'Seasonal check still open'
          END,
          check_row.title || ' is waiting in Metering. Open the check and add the required evidence.',
          'metering_seasonal', check_row.id,
          'metering-seasonal-' || p_period_key || '-' || check_row.id::text
        );
        inserted := inserted + 1;
        notice_id := NULL;
      END IF;
    END IF;
  END LOOP;
  RETURN inserted;
END;
$$;

REVOKE ALL ON FUNCTION public.metering_seasonal_reminders_run(uuid, text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.metering_seasonal_reminders_run(uuid, text)
  TO service_role;
