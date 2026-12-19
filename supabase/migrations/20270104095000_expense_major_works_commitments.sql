-- P74.9: project links and externally evidenced signed variations use a separate stream.
CREATE TABLE public.major_works_order_links (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  society_id uuid NOT NULL REFERENCES public.societies (id) ON DELETE RESTRICT,
  project_id uuid NOT NULL,
  work_order_id uuid NOT NULL,
  client_request_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  CONSTRAINT major_works_order_links_project_same_society_fkey
    FOREIGN KEY (society_id, project_id)
    REFERENCES public.major_works_projects (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT major_works_order_links_order_same_society_fkey
    FOREIGN KEY (society_id, work_order_id)
    REFERENCES public.vendor_work_orders (society_id, id) ON DELETE RESTRICT,
  UNIQUE (society_id, id),
  UNIQUE (society_id, work_order_id),
  UNIQUE (society_id, created_by, client_request_id)
);

CREATE INDEX major_works_order_links_project_idx
  ON public.major_works_order_links (society_id, project_id, created_at);

CREATE TABLE public.major_works_commitment_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  society_id uuid NOT NULL REFERENCES public.societies (id) ON DELETE RESTRICT,
  project_id uuid NOT NULL,
  work_order_id uuid NOT NULL,
  order_link_id uuid NOT NULL,
  event_kind text NOT NULL CHECK (
    event_kind IN (
      'signed_variation',
      'certificate',
      'certificate_correction',
      'hold',
      'hold_release',
      'warranty'
    )
  ),
  parent_event_id uuid,
  amount_paise bigint NOT NULL,
  event_on date,
  evidence_reference text,
  reason text,
  warranty_end_on date,
  obligation text,
  client_request_id uuid NOT NULL,
  recorded_at timestamptz NOT NULL DEFAULT now(),
  recorded_by uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  CONSTRAINT major_works_commitment_events_link_same_society_fkey
    FOREIGN KEY (society_id, order_link_id)
    REFERENCES public.major_works_order_links (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT major_works_commitment_events_parent_same_society_fkey
    FOREIGN KEY (society_id, parent_event_id)
    REFERENCES public.major_works_commitment_events (society_id, id)
      ON DELETE RESTRICT,
  CONSTRAINT major_works_commitment_events_event_check CHECK (
    (
      event_kind = 'signed_variation'
      AND amount_paise <> 0
      AND event_on IS NOT NULL
      AND evidence_reference IS NOT NULL
      AND reason IS NOT NULL
      AND parent_event_id IS NULL
      AND warranty_end_on IS NULL
      AND obligation IS NULL
    )
    OR (
      event_kind IN ('certificate', 'certificate_correction')
      AND amount_paise <> 0
      AND event_on IS NOT NULL
      AND evidence_reference IS NOT NULL
      AND reason IS NOT NULL
      AND warranty_end_on IS NULL
      AND obligation IS NULL
      AND (
        (event_kind = 'certificate' AND parent_event_id IS NULL)
        OR (event_kind = 'certificate_correction' AND parent_event_id IS NOT NULL)
      )
    )
    OR (
      event_kind IN ('hold', 'hold_release')
      AND amount_paise > 0
      AND event_on IS NOT NULL
      AND evidence_reference IS NOT NULL
      AND reason IS NOT NULL
      AND parent_event_id IS NOT NULL
      AND warranty_end_on IS NULL
      AND obligation IS NULL
    )
    OR (
      event_kind = 'warranty'
      AND amount_paise = 0
      AND event_on IS NULL
      AND evidence_reference IS NOT NULL
      AND reason IS NULL
      AND warranty_end_on IS NOT NULL
      AND obligation IS NOT NULL
      AND parent_event_id IS NULL
    )
  ),
  CONSTRAINT major_works_commitment_events_evidence_check CHECK (
    evidence_reference = btrim(evidence_reference)
    AND char_length(evidence_reference) BETWEEN 1 AND 200
    AND (
      reason IS NULL
      OR (reason = btrim(reason) AND char_length(reason) BETWEEN 5 AND 1000)
    )
    AND (
      obligation IS NULL
      OR (obligation = btrim(obligation) AND char_length(obligation) BETWEEN 1 AND 2000)
    )
  ),
  UNIQUE (society_id, id),
  UNIQUE (society_id, recorded_by, client_request_id)
);

CREATE INDEX major_works_commitment_events_order_idx
  ON public.major_works_commitment_events (
    society_id, project_id, work_order_id, recorded_at, id
  );
CREATE INDEX major_works_commitment_events_parent_idx
  ON public.major_works_commitment_events (parent_event_id)
  WHERE parent_event_id IS NOT NULL;

ALTER TABLE public.major_works_order_links ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.major_works_commitment_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL
  ON public.major_works_order_links, public.major_works_commitment_events
  FROM PUBLIC, anon, authenticated, service_role;
CREATE POLICY major_works_order_links_no_direct_access
  ON public.major_works_order_links
  FOR ALL TO authenticated USING (false) WITH CHECK (false);
CREATE POLICY major_works_commitment_events_no_direct_access
  ON public.major_works_commitment_events
  FOR ALL TO authenticated USING (false) WITH CHECK (false);
CREATE TRIGGER major_works_commitment_events_reject_update
  BEFORE UPDATE OR DELETE ON public.major_works_commitment_events
  FOR EACH ROW EXECUTE FUNCTION private.reject_append_only_mutation();
CREATE TRIGGER major_works_commitment_events_reject_truncate
  BEFORE TRUNCATE ON public.major_works_commitment_events
  FOR EACH STATEMENT EXECUTE FUNCTION private.reject_append_only_mutation();

CREATE FUNCTION public.major_works_order_link(
  p_society_id uuid,
  p_project_id uuid,
  p_work_order_id uuid,
  p_client_request_id uuid,
  p_request_id text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  project public.major_works_projects;
  work_order public.vendor_work_orders;
  existing public.major_works_order_links;
  link public.major_works_order_links;
BEGIN
  PERFORM private.major_works_authorize(p_society_id, 'manage');
  SELECT * INTO existing
  FROM public.major_works_order_links
  WHERE society_id = p_society_id
    AND created_by = auth.uid()
    AND client_request_id = p_client_request_id;
  IF FOUND THEN
    IF existing.project_id <> p_project_id
      OR existing.work_order_id <> p_work_order_id
    THEN
      RAISE EXCEPTION 'This retry key belongs to another project commitment.'
        USING ERRCODE = '23505';
    END IF;
    RETURN existing.id;
  END IF;
  SELECT * INTO project
  FROM public.major_works_projects
  WHERE society_id = p_society_id AND id = p_project_id
  FOR UPDATE;
  IF NOT FOUND OR project.status NOT IN ('approved', 'in_progress', 'on_hold') THEN
    RAISE EXCEPTION 'Choose an approved, in-progress or held project.'
      USING ERRCODE = '23505', HINT = 'invalid_state';
  END IF;
  SELECT * INTO work_order
  FROM public.vendor_work_orders
  WHERE society_id = p_society_id AND id = p_work_order_id
  FOR UPDATE;
  IF NOT FOUND OR work_order.status = 'cancelled' THEN
    RAISE EXCEPTION 'Choose an issued, in-progress or completed order.'
      USING ERRCODE = '23505', HINT = 'invalid_state';
  END IF;
  INSERT INTO public.major_works_order_links (
    society_id, project_id, work_order_id, client_request_id, created_by
  )
  VALUES (
    p_society_id, p_project_id, p_work_order_id, p_client_request_id, auth.uid()
  )
  RETURNING * INTO link;
  INSERT INTO public.audit_logs (
    society_id, actor_id, actor_role, action, entity_type, entity_id,
    "after", request_id
  )
  VALUES (
    p_society_id, auth.uid(), 'admin', 'major_works.order_link',
    'major_works_order_link', link.id::text,
    pg_catalog.jsonb_build_object(
      'project_id', p_project_id,
      'work_order_id', p_work_order_id
    ),
    p_request_id
  );
  RETURN link.id;
END;
$$;

REVOKE ALL ON FUNCTION public.major_works_order_link(uuid, uuid, uuid, uuid, text)
  FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.major_works_order_link(uuid, uuid, uuid, uuid, text)
  TO authenticated;

CREATE FUNCTION public.major_works_variation_save(
  p_society_id uuid,
  p_order_link_id uuid,
  p_amount_paise bigint,
  p_event_on date,
  p_evidence_reference text,
  p_reason text,
  p_client_request_id uuid,
  p_request_id text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  link public.major_works_order_links;
  work_order public.vendor_work_orders;
  existing public.major_works_commitment_events;
  event public.major_works_commitment_events;
  revised_commitment bigint;
  certified bigint;
BEGIN
  PERFORM private.major_works_authorize(p_society_id, 'manage');
  SELECT * INTO existing
  FROM public.major_works_commitment_events
  WHERE society_id = p_society_id
    AND recorded_by = auth.uid()
    AND client_request_id = p_client_request_id;
  IF FOUND THEN
    IF existing.order_link_id <> p_order_link_id
      OR existing.event_kind <> 'signed_variation'
      OR existing.amount_paise <> p_amount_paise
      OR existing.event_on IS DISTINCT FROM p_event_on
      OR existing.evidence_reference IS DISTINCT FROM btrim(p_evidence_reference)
      OR existing.reason IS DISTINCT FROM btrim(p_reason)
    THEN
      RAISE EXCEPTION 'This retry key belongs to another variation.'
        USING ERRCODE = '23505';
    END IF;
    RETURN existing.id;
  END IF;
  IF p_amount_paise IS NULL OR p_amount_paise = 0
    OR p_event_on IS NULL
    OR char_length(btrim(p_evidence_reference)) NOT BETWEEN 1 AND 200
    OR char_length(btrim(p_reason)) NOT BETWEEN 5 AND 1000
  THEN
    RAISE EXCEPTION 'Add a non-zero variation, date, reason and evidence reference.'
      USING ERRCODE = '22023';
  END IF;
  SELECT * INTO link
  FROM public.major_works_order_links
  WHERE society_id = p_society_id AND id = p_order_link_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Project commitment link not found.' USING ERRCODE = 'P0002';
  END IF;
  SELECT * INTO work_order
  FROM public.vendor_work_orders
  WHERE society_id = p_society_id AND id = link.work_order_id
  FOR UPDATE;
  SELECT work_order.value_paise + COALESCE((
    SELECT sum(current.amount_paise)
    FROM public.major_works_commitment_events AS current
    WHERE current.society_id = p_society_id
      AND current.order_link_id = link.id
      AND current.event_kind = 'signed_variation'
  ), 0)
  INTO revised_commitment;
  revised_commitment := revised_commitment + p_amount_paise;
  SELECT COALESCE(sum(current.amount_paise), 0) INTO certified
  FROM public.major_works_commitment_events AS current
  WHERE current.society_id = p_society_id
    AND current.order_link_id = link.id
    AND current.event_kind IN ('certificate', 'certificate_correction');
  IF revised_commitment < certified OR revised_commitment < 0 THEN
    RAISE EXCEPTION 'A variation cannot reduce the commitment below certification.'
      USING ERRCODE = '22023';
  END IF;
  INSERT INTO public.major_works_commitment_events (
    society_id, project_id, work_order_id, order_link_id, event_kind,
    amount_paise, event_on, evidence_reference, reason,
    client_request_id, recorded_by
  )
  VALUES (
    p_society_id, link.project_id, link.work_order_id, link.id,
    'signed_variation', p_amount_paise, p_event_on,
    btrim(p_evidence_reference), btrim(p_reason),
    p_client_request_id, auth.uid()
  )
  RETURNING * INTO event;
  INSERT INTO public.audit_logs (
    society_id, actor_id, actor_role, action, entity_type, entity_id,
    "after", reason, request_id
  )
  VALUES (
    p_society_id, auth.uid(), 'admin', 'major_works.signed_variation',
    'major_works_commitment_event', event.id::text,
    pg_catalog.jsonb_build_object(
      'order_link_id', link.id,
      'amount_paise', p_amount_paise
    ),
    event.reason, p_request_id
  );
  RETURN event.id;
END;
$$;

REVOKE ALL ON FUNCTION public.major_works_variation_save(
  uuid, uuid, bigint, date, text, text, uuid, text
) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.major_works_variation_save(
  uuid, uuid, bigint, date, text, text, uuid, text
) TO authenticated;
