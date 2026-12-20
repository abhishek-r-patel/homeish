-- Add revocable volunteer intent, pledges, payment references and in-kind support.

CREATE TABLE public.event_volunteers (
  id uuid PRIMARY KEY DEFAULT extensions.gen_random_uuid(),
  society_id uuid NOT NULL,
  campaign_id uuid NOT NULL,
  membership_id uuid NOT NULL,
  user_id uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  status text NOT NULL DEFAULT 'opted_in'
    CHECK (status IN ('opted_in', 'assigned', 'withdrawn', 'completed')),
  assigned_work text
    CHECK (
      assigned_work IS NULL
      OR (
        assigned_work = btrim(assigned_work)
        AND char_length(assigned_work) BETWEEN 3 AND 500
      )
    ),
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  client_request_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  created_by uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_by uuid REFERENCES public.profiles (id) ON DELETE RESTRICT,
  CONSTRAINT event_volunteers_campaign_fkey
    FOREIGN KEY (society_id, campaign_id)
    REFERENCES public.event_campaigns (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT event_volunteers_membership_fkey
    FOREIGN KEY (society_id, membership_id)
    REFERENCES public.memberships (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT event_volunteers_status_work_check CHECK (
    (status = 'assigned' AND assigned_work IS NOT NULL)
    OR (status <> 'assigned' AND assigned_work IS NULL)
  ),
  UNIQUE (society_id, id),
  UNIQUE (society_id, campaign_id, membership_id),
  UNIQUE (society_id, created_by, client_request_id)
);
CREATE INDEX event_volunteers_campaign_idx
  ON public.event_volunteers (society_id, campaign_id, status);
CREATE INDEX event_volunteers_membership_idx
  ON public.event_volunteers (society_id, membership_id);
CREATE INDEX event_volunteers_user_idx
  ON public.event_volunteers (user_id);
CREATE INDEX event_volunteers_created_by_idx
  ON public.event_volunteers (created_by);
CREATE INDEX event_volunteers_updated_by_idx
  ON public.event_volunteers (updated_by);

CREATE TABLE public.event_pledges (
  id uuid PRIMARY KEY DEFAULT extensions.gen_random_uuid(),
  society_id uuid NOT NULL,
  campaign_id uuid NOT NULL,
  membership_id uuid NOT NULL,
  unit_id uuid,
  amount_paise bigint NOT NULL
    CHECK (amount_paise BETWEEN 1 AND 9007199254740991),
  recognition_enabled boolean NOT NULL DEFAULT false,
  status text NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'withdrawn', 'fulfilled')),
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  client_request_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  created_by uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_by uuid REFERENCES public.profiles (id) ON DELETE RESTRICT,
  CONSTRAINT event_pledges_campaign_fkey
    FOREIGN KEY (society_id, campaign_id)
    REFERENCES public.event_campaigns (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT event_pledges_membership_fkey
    FOREIGN KEY (society_id, membership_id)
    REFERENCES public.memberships (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT event_pledges_unit_fkey
    FOREIGN KEY (society_id, unit_id)
    REFERENCES public.units (society_id, id) ON DELETE RESTRICT,
  UNIQUE (society_id, id),
  UNIQUE (society_id, campaign_id, membership_id),
  UNIQUE (society_id, created_by, client_request_id)
);
CREATE INDEX event_pledges_campaign_idx
  ON public.event_pledges (society_id, campaign_id, status);
CREATE INDEX event_pledges_membership_idx
  ON public.event_pledges (society_id, membership_id);
CREATE INDEX event_pledges_unit_idx
  ON public.event_pledges (society_id, unit_id);
CREATE INDEX event_pledges_created_by_idx
  ON public.event_pledges (created_by);
CREATE INDEX event_pledges_updated_by_idx
  ON public.event_pledges (updated_by);

CREATE TABLE public.event_contributions (
  id uuid PRIMARY KEY DEFAULT extensions.gen_random_uuid(),
  society_id uuid NOT NULL,
  campaign_id uuid NOT NULL,
  membership_id uuid,
  submitted_by uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  support_kind text NOT NULL
    CHECK (support_kind IN ('donation', 'sponsorship', 'payment_reference', 'in_kind')),
  counterparty text NOT NULL
    CHECK (
      counterparty = btrim(counterparty)
      AND char_length(counterparty) BETWEEN 1 AND 120
    ),
  amount_paise bigint NOT NULL
    CHECK (amount_paise BETWEEN 0 AND 9007199254740991),
  external_reference text
    CHECK (
      external_reference IS NULL
      OR (
        external_reference = btrim(external_reference)
        AND char_length(external_reference) <= 200
      )
    ),
  evidence_reference text
    CHECK (
      evidence_reference IS NULL
      OR (
        evidence_reference = btrim(evidence_reference)
        AND char_length(evidence_reference) <= 500
      )
    ),
  description text NOT NULL
    CHECK (
      description = btrim(description)
      AND char_length(description) BETWEEN 3 AND 1000
    ),
  recognition_enabled boolean NOT NULL DEFAULT false,
  status text NOT NULL DEFAULT 'submitted'
    CHECK (status IN ('submitted', 'returned', 'confirmed', 'reversed', 'cancelled')),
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
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  client_request_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_by uuid REFERENCES public.profiles (id) ON DELETE RESTRICT,
  CONSTRAINT event_contributions_campaign_fkey
    FOREIGN KEY (society_id, campaign_id)
    REFERENCES public.event_campaigns (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT event_contributions_membership_fkey
    FOREIGN KEY (society_id, membership_id)
    REFERENCES public.memberships (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT event_contributions_shape_check CHECK (
    (support_kind = 'in_kind' AND amount_paise = 0 AND external_reference IS NULL)
    OR (
      support_kind <> 'in_kind'
      AND amount_paise > 0
      AND external_reference IS NOT NULL
    )
  ),
  CONSTRAINT event_contributions_review_check CHECK (
    (status = 'submitted' AND reviewed_at IS NULL AND reviewed_by IS NULL
      AND review_reason IS NULL)
    OR (status IN ('returned', 'confirmed', 'reversed', 'cancelled')
      AND reviewed_at IS NOT NULL AND reviewed_by IS NOT NULL)
  ),
  UNIQUE (society_id, id),
  UNIQUE (society_id, submitted_by, client_request_id)
);
CREATE INDEX event_contributions_campaign_status_idx
  ON public.event_contributions (society_id, campaign_id, status, created_at DESC);
CREATE INDEX event_contributions_membership_idx
  ON public.event_contributions (society_id, membership_id);
CREATE INDEX event_contributions_submitter_idx
  ON public.event_contributions (submitted_by);
CREATE INDEX event_contributions_reviewed_by_idx
  ON public.event_contributions (reviewed_by);
CREATE INDEX event_contributions_updated_by_idx
  ON public.event_contributions (updated_by);

ALTER TABLE public.event_volunteers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.event_pledges ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.event_contributions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE
  public.event_volunteers,
  public.event_pledges,
  public.event_contributions
FROM PUBLIC, anon, authenticated, service_role;
CREATE POLICY event_volunteers_no_direct_access
  ON public.event_volunteers FOR ALL TO authenticated
  USING (false) WITH CHECK (false);
CREATE POLICY event_pledges_no_direct_access
  ON public.event_pledges FOR ALL TO authenticated
  USING (false) WITH CHECK (false);
CREATE POLICY event_contributions_no_direct_access
  ON public.event_contributions FOR ALL TO authenticated
  USING (false) WITH CHECK (false);
CREATE TRIGGER event_volunteers_set_updated_at
  BEFORE UPDATE ON public.event_volunteers
  FOR EACH ROW EXECUTE FUNCTION private.set_updated_at_and_actor();
CREATE TRIGGER event_volunteers_no_delete
  BEFORE DELETE ON public.event_volunteers
  FOR EACH ROW EXECUTE FUNCTION private.reject_append_only_mutation();
CREATE TRIGGER event_pledges_set_updated_at
  BEFORE UPDATE ON public.event_pledges
  FOR EACH ROW EXECUTE FUNCTION private.set_updated_at_and_actor();
CREATE TRIGGER event_pledges_no_delete
  BEFORE DELETE ON public.event_pledges
  FOR EACH ROW EXECUTE FUNCTION private.reject_append_only_mutation();
CREATE TRIGGER event_contributions_set_updated_at
  BEFORE UPDATE ON public.event_contributions
  FOR EACH ROW EXECUTE FUNCTION private.set_updated_at_and_actor();
CREATE TRIGGER event_contributions_no_delete
  BEFORE DELETE ON public.event_contributions
  FOR EACH ROW EXECUTE FUNCTION private.reject_append_only_mutation();

CREATE FUNCTION private.event_campaign_member(
  p_society_id uuid,
  p_campaign_id uuid
) RETURNS public.memberships
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  membership public.memberships;
BEGIN
  PERFORM private.event_authorize(
    p_society_id, ARRAY['resident']::text[], false
  );
  IF NOT private.event_campaign_visible(p_society_id, p_campaign_id) THEN
    RAISE EXCEPTION 'Campaign access is not available.' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO membership
  FROM public.memberships
  WHERE society_id = p_society_id
    AND user_id = auth.uid()
    AND status = 'active'
  ORDER BY created_at, id
  LIMIT 1;
  RETURN membership;
END;
$$;
REVOKE ALL ON FUNCTION private.event_campaign_member(uuid, uuid)
  FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION public.event_campaign_volunteer_opt(
  p_society_id uuid,
  p_campaign_id uuid,
  p_opt_in boolean,
  p_client_request_id uuid,
  p_request_id text
) RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  membership public.memberships;
  result_id uuid;
  campaign public.event_campaigns;
BEGIN
  PERFORM private.event_write_begin(
    p_society_id, ARRAY['resident']::text[], p_request_id
  );
  membership := private.event_campaign_member(p_society_id, p_campaign_id);
  SELECT * INTO campaign
  FROM public.event_campaigns
  WHERE society_id = p_society_id AND id = p_campaign_id
    AND status = 'published'
  FOR KEY SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Campaign intake is not open.' USING ERRCODE = '22023';
  END IF;
  INSERT INTO public.event_volunteers (
    society_id, campaign_id, membership_id, user_id,
    status, client_request_id, created_by, updated_by
  ) VALUES (
    p_society_id, p_campaign_id, membership.id, auth.uid(),
    CASE WHEN p_opt_in THEN 'opted_in' ELSE 'withdrawn' END,
    p_client_request_id, auth.uid(), auth.uid()
  )
  ON CONFLICT (society_id, campaign_id, membership_id)
  DO UPDATE SET
    status = CASE WHEN p_opt_in THEN 'opted_in' ELSE 'withdrawn' END,
    assigned_work = NULL,
    version = public.event_volunteers.version + 1,
    updated_at = clock_timestamp(),
    updated_by = auth.uid()
  RETURNING id INTO result_id;
  INSERT INTO public.audit_logs (
    society_id, actor_id, actor_role, action, entity_type, entity_id,
    "after", request_id
  ) VALUES (
    p_society_id, auth.uid(), 'resident', 'event.volunteer.choice',
    'event_volunteer', result_id::text,
    jsonb_build_object('opt_in', p_opt_in), p_request_id
  );
  RETURN result_id;
END;
$$;
REVOKE ALL ON FUNCTION public.event_campaign_volunteer_opt(
  uuid, uuid, boolean, uuid, text
) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.event_campaign_volunteer_opt(
  uuid, uuid, boolean, uuid, text
) TO authenticated;

CREATE FUNCTION public.event_campaign_volunteer_assign(
  p_society_id uuid,
  p_volunteer_id uuid,
  p_assigned_work text,
  p_expected_version integer,
  p_request_id text
) RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  volunteer public.event_volunteers;
BEGIN
  PERFORM private.event_write_begin(
    p_society_id, ARRAY['admin']::text[], p_request_id
  );
  SELECT * INTO volunteer
  FROM public.event_volunteers
  WHERE society_id = p_society_id AND id = p_volunteer_id
    AND status IN ('opted_in', 'assigned')
  FOR UPDATE;
  IF NOT FOUND OR volunteer.version IS DISTINCT FROM p_expected_version THEN
    RAISE EXCEPTION 'Volunteer choice changed. Refresh and retry.'
      USING ERRCODE = '40001';
  END IF;
  UPDATE public.event_volunteers
  SET
    status = 'assigned',
    assigned_work = btrim(p_assigned_work),
    version = version + 1,
    updated_at = clock_timestamp(),
    updated_by = auth.uid()
  WHERE society_id = p_society_id AND id = p_volunteer_id;
  INSERT INTO public.audit_logs (
    society_id, actor_id, actor_role, action, entity_type, entity_id,
    "after", request_id
  ) VALUES (
    p_society_id, auth.uid(), 'admin', 'event.volunteer.assign',
    'event_volunteer', p_volunteer_id::text, '{}'::jsonb, p_request_id
  );
  RETURN volunteer.version + 1;
END;
$$;
REVOKE ALL ON FUNCTION public.event_campaign_volunteer_assign(
  uuid, uuid, text, integer, text
) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.event_campaign_volunteer_assign(
  uuid, uuid, text, integer, text
) TO authenticated;

CREATE FUNCTION public.event_campaign_pledge_save(
  p_society_id uuid,
  p_campaign_id uuid,
  p_amount_paise bigint,
  p_recognition_enabled boolean,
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
  membership public.memberships;
  pledge public.event_pledges;
  unit_id uuid;
  result_id uuid;
BEGIN
  PERFORM private.event_write_begin(
    p_society_id, ARRAY['resident']::text[], p_request_id
  );
  membership := private.event_campaign_member(p_society_id, p_campaign_id);
  IF NOT EXISTS (
    SELECT 1 FROM public.event_campaigns
    WHERE society_id = p_society_id AND id = p_campaign_id
      AND status = 'published'
  ) THEN
    RAISE EXCEPTION 'Campaign intake is not open.' USING ERRCODE = '22023';
  END IF;
  SELECT occupant.unit_id INTO unit_id
  FROM public.unit_occupants AS occupant
  WHERE occupant.society_id = p_society_id
    AND occupant.membership_id = membership.id
    AND occupant.status = 'active'
  ORDER BY occupant.is_primary DESC, occupant.started_at, occupant.id
  LIMIT 1;
  SELECT * INTO pledge
  FROM public.event_pledges
  WHERE society_id = p_society_id
    AND campaign_id = p_campaign_id
    AND membership_id = membership.id
  FOR UPDATE;
  IF FOUND AND pledge.version IS DISTINCT FROM p_expected_version THEN
    RAISE EXCEPTION 'Pledge changed. Refresh and retry.' USING ERRCODE = '40001';
  END IF;
  IF NOT FOUND THEN
    INSERT INTO public.event_pledges (
      society_id, campaign_id, membership_id, unit_id, amount_paise,
      recognition_enabled, status, client_request_id, created_by, updated_by
    ) VALUES (
      p_society_id, p_campaign_id, membership.id, unit_id, p_amount_paise,
      p_recognition_enabled,
      CASE WHEN p_active THEN 'active' ELSE 'withdrawn' END,
      p_client_request_id, auth.uid(), auth.uid()
    )
    RETURNING id INTO result_id;
  ELSE
    IF pledge.status = 'fulfilled' THEN
      RAISE EXCEPTION 'A fulfilled pledge cannot be edited.' USING ERRCODE = '22023';
    END IF;
    UPDATE public.event_pledges
    SET
      amount_paise = p_amount_paise,
      recognition_enabled = p_recognition_enabled,
      status = CASE WHEN p_active THEN 'active' ELSE 'withdrawn' END,
      version = version + 1,
      updated_at = clock_timestamp(),
      updated_by = auth.uid()
    WHERE society_id = p_society_id AND id = pledge.id
    RETURNING id INTO result_id;
  END IF;
  INSERT INTO public.audit_logs (
    society_id, actor_id, actor_role, action, entity_type, entity_id,
    "after", request_id
  ) VALUES (
    p_society_id, auth.uid(), 'resident', 'event.pledge.save',
    'event_pledge', result_id::text,
    jsonb_build_object(
      'active', p_active,
      'recognition_enabled', p_recognition_enabled
    ),
    p_request_id
  );
  RETURN result_id;
END;
$$;
REVOKE ALL ON FUNCTION public.event_campaign_pledge_save(
  uuid, uuid, bigint, boolean, boolean, integer, uuid, text
) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.event_campaign_pledge_save(
  uuid, uuid, bigint, boolean, boolean, integer, uuid, text
) TO authenticated;

CREATE FUNCTION public.event_campaign_contribution_submit(
  p_society_id uuid,
  p_campaign_id uuid,
  p_support_kind text,
  p_counterparty text,
  p_amount_paise bigint,
  p_external_reference text,
  p_evidence_reference text,
  p_description text,
  p_recognition_enabled boolean,
  p_client_request_id uuid,
  p_request_id text
) RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  membership public.memberships;
  result_id uuid;
BEGIN
  PERFORM private.event_write_begin(
    p_society_id, ARRAY['admin', 'resident']::text[], p_request_id
  );
  IF NOT EXISTS (
    SELECT 1 FROM public.event_campaigns
    WHERE society_id = p_society_id AND id = p_campaign_id
      AND status = 'published'
  ) THEN
    RAISE EXCEPTION 'Campaign intake is not open.' USING ERRCODE = '22023';
  END IF;
  IF private.has_role(p_society_id, ARRAY['resident']::text[]) THEN
    membership := private.event_campaign_member(p_society_id, p_campaign_id);
  ELSE
    membership := NULL;
  END IF;
  IF p_support_kind = 'sponsorship'
    AND NOT private.has_role(p_society_id, ARRAY['admin']::text[])
  THEN
    RAISE EXCEPTION 'Only an admin records sponsorship.' USING ERRCODE = '42501';
  END IF;
  INSERT INTO public.event_contributions (
    society_id, campaign_id, membership_id, submitted_by, support_kind,
    counterparty, amount_paise, external_reference, evidence_reference,
    description, recognition_enabled, client_request_id, updated_by
  ) VALUES (
    p_society_id, p_campaign_id, membership.id, auth.uid(), p_support_kind,
    btrim(p_counterparty), p_amount_paise, NULLIF(btrim(p_external_reference), ''),
    NULLIF(btrim(p_evidence_reference), ''), btrim(p_description),
    p_recognition_enabled, p_client_request_id, auth.uid()
  )
  ON CONFLICT (society_id, submitted_by, client_request_id) DO NOTHING
  RETURNING id INTO result_id;
  IF result_id IS NULL THEN
    SELECT id INTO result_id
    FROM public.event_contributions
    WHERE society_id = p_society_id
      AND submitted_by = auth.uid()
      AND client_request_id = p_client_request_id;
    RETURN result_id;
  END IF;
  INSERT INTO public.audit_logs (
    society_id, actor_id, actor_role, action, entity_type, entity_id,
    "after", request_id
  ) VALUES (
    p_society_id, auth.uid(),
    CASE WHEN private.has_role(p_society_id, ARRAY['admin']::text[])
      THEN 'admin' ELSE 'resident' END,
    'event.contribution.submit', 'event_contribution', result_id::text,
    jsonb_build_object(
      'support_kind', p_support_kind,
      'amount_paise', p_amount_paise
    ),
    p_request_id
  );
  RETURN result_id;
END;
$$;
REVOKE ALL ON FUNCTION public.event_campaign_contribution_submit(
  uuid, uuid, text, text, bigint, text, text, text, boolean, uuid, text
) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.event_campaign_contribution_submit(
  uuid, uuid, text, text, bigint, text, text, text, boolean, uuid, text
) TO authenticated;
