-- Reconcile campaign collections, spend, refunds and dated audience-safe statements.

CREATE TABLE public.event_campaign_spend_links (
  id uuid PRIMARY KEY DEFAULT extensions.gen_random_uuid(),
  society_id uuid NOT NULL,
  campaign_id uuid NOT NULL,
  commitment_id uuid,
  expense_entry_id uuid NOT NULL,
  amount_paise bigint NOT NULL
    CHECK (amount_paise BETWEEN 1 AND 9007199254740991),
  client_request_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  created_by uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  CONSTRAINT event_campaign_spend_links_campaign_fkey
    FOREIGN KEY (society_id, campaign_id)
    REFERENCES public.event_campaigns (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT event_campaign_spend_links_commitment_fkey
    FOREIGN KEY (society_id, commitment_id)
    REFERENCES public.event_campaign_supplier_commitments (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT event_campaign_spend_links_entry_fkey
    FOREIGN KEY (society_id, expense_entry_id)
    REFERENCES public.expense_book_entries (society_id, id) ON DELETE RESTRICT,
  UNIQUE (society_id, id),
  UNIQUE (society_id, expense_entry_id, campaign_id),
  UNIQUE (society_id, created_by, client_request_id)
);
CREATE INDEX event_campaign_spend_links_campaign_idx
  ON public.event_campaign_spend_links (society_id, campaign_id, created_at);
CREATE INDEX event_campaign_spend_links_commitment_idx
  ON public.event_campaign_spend_links (society_id, commitment_id);
CREATE INDEX event_campaign_spend_links_entry_idx
  ON public.event_campaign_spend_links (society_id, expense_entry_id);
CREATE INDEX event_campaign_spend_links_created_by_idx
  ON public.event_campaign_spend_links (created_by);

CREATE TABLE public.event_campaign_refunds (
  id uuid PRIMARY KEY DEFAULT extensions.gen_random_uuid(),
  society_id uuid NOT NULL,
  campaign_id uuid NOT NULL,
  contribution_id uuid,
  amount_paise bigint NOT NULL
    CHECK (amount_paise BETWEEN 1 AND 9007199254740991),
  refunded_on date NOT NULL,
  external_reference text NOT NULL
    CHECK (
      external_reference = btrim(external_reference)
      AND char_length(external_reference) BETWEEN 1 AND 200
    ),
  evidence_reference text NOT NULL
    CHECK (
      evidence_reference = btrim(evidence_reference)
      AND char_length(evidence_reference) BETWEEN 1 AND 500
    ),
  reason text NOT NULL
    CHECK (reason = btrim(reason) AND char_length(reason) BETWEEN 3 AND 500),
  client_request_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  created_by uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  CONSTRAINT event_campaign_refunds_campaign_fkey
    FOREIGN KEY (society_id, campaign_id)
    REFERENCES public.event_campaigns (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT event_campaign_refunds_contribution_fkey
    FOREIGN KEY (society_id, contribution_id)
    REFERENCES public.event_contributions (society_id, id) ON DELETE RESTRICT,
  UNIQUE (society_id, id),
  UNIQUE (society_id, created_by, client_request_id)
);
CREATE INDEX event_campaign_refunds_campaign_idx
  ON public.event_campaign_refunds (society_id, campaign_id, refunded_on);
CREATE INDEX event_campaign_refunds_contribution_idx
  ON public.event_campaign_refunds (society_id, contribution_id);
CREATE INDEX event_campaign_refunds_created_by_idx
  ON public.event_campaign_refunds (created_by);

CREATE TABLE public.event_campaign_dispositions (
  id uuid PRIMARY KEY DEFAULT extensions.gen_random_uuid(),
  society_id uuid NOT NULL,
  campaign_id uuid NOT NULL,
  disposition_kind text NOT NULL
    CHECK (disposition_kind IN ('carry_same_purpose', 'refund', 'reassign')),
  amount_paise bigint NOT NULL
    CHECK (amount_paise BETWEEN 1 AND 9007199254740991),
  authority_reference text NOT NULL
    CHECK (
      authority_reference = btrim(authority_reference)
      AND char_length(authority_reference) BETWEEN 3 AND 500
    ),
  consent_reference text
    CHECK (
      consent_reference IS NULL
      OR (
        consent_reference = btrim(consent_reference)
        AND char_length(consent_reference) BETWEEN 3 AND 500
      )
    ),
  reason text NOT NULL
    CHECK (reason = btrim(reason) AND char_length(reason) BETWEEN 3 AND 1000),
  client_request_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  created_by uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  CONSTRAINT event_campaign_dispositions_campaign_fkey
    FOREIGN KEY (society_id, campaign_id)
    REFERENCES public.event_campaigns (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT event_campaign_dispositions_reassign_check CHECK (
    disposition_kind <> 'reassign' OR consent_reference IS NOT NULL
  ),
  UNIQUE (society_id, id),
  UNIQUE (society_id, created_by, client_request_id)
);
CREATE INDEX event_campaign_dispositions_campaign_idx
  ON public.event_campaign_dispositions (society_id, campaign_id, created_at);
CREATE INDEX event_campaign_dispositions_created_by_idx
  ON public.event_campaign_dispositions (created_by);

CREATE TABLE public.event_utilisation_versions (
  id uuid PRIMARY KEY DEFAULT extensions.gen_random_uuid(),
  society_id uuid NOT NULL,
  campaign_id uuid NOT NULL,
  version integer NOT NULL CHECK (version > 0),
  publication_kind text NOT NULL
    CHECK (publication_kind IN ('interim', 'final')),
  snapshot jsonb NOT NULL,
  published_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  published_by uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  superseded_at timestamptz,
  superseded_by uuid REFERENCES public.profiles (id) ON DELETE RESTRICT,
  request_id text NOT NULL CHECK (char_length(request_id) BETWEEN 1 AND 128),
  CONSTRAINT event_utilisation_versions_campaign_fkey
    FOREIGN KEY (society_id, campaign_id)
    REFERENCES public.event_campaigns (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT event_utilisation_versions_state_check CHECK (
    (superseded_at IS NULL AND superseded_by IS NULL)
    OR (superseded_at IS NOT NULL AND superseded_by IS NOT NULL)
  ),
  UNIQUE (society_id, id),
  UNIQUE (society_id, campaign_id, version),
  UNIQUE (society_id, published_by, request_id)
);
CREATE INDEX event_utilisation_versions_campaign_idx
  ON public.event_utilisation_versions (
    society_id, campaign_id, publication_kind, published_at DESC
  );
CREATE INDEX event_utilisation_versions_published_by_idx
  ON public.event_utilisation_versions (published_by);
CREATE INDEX event_utilisation_versions_superseded_by_idx
  ON public.event_utilisation_versions (superseded_by);

ALTER TABLE public.event_campaign_spend_links ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.event_campaign_refunds ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.event_campaign_dispositions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.event_utilisation_versions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE
  public.event_campaign_spend_links,
  public.event_campaign_refunds,
  public.event_campaign_dispositions,
  public.event_utilisation_versions
FROM PUBLIC, anon, authenticated, service_role;
CREATE POLICY event_campaign_spend_links_no_direct_access
  ON public.event_campaign_spend_links FOR ALL TO authenticated
  USING (false) WITH CHECK (false);
CREATE POLICY event_campaign_refunds_no_direct_access
  ON public.event_campaign_refunds FOR ALL TO authenticated
  USING (false) WITH CHECK (false);
CREATE POLICY event_campaign_dispositions_no_direct_access
  ON public.event_campaign_dispositions FOR ALL TO authenticated
  USING (false) WITH CHECK (false);
CREATE POLICY event_utilisation_versions_no_direct_access
  ON public.event_utilisation_versions FOR ALL TO authenticated
  USING (false) WITH CHECK (false);
CREATE TRIGGER event_campaign_spend_links_no_change
  BEFORE UPDATE OR DELETE ON public.event_campaign_spend_links
  FOR EACH ROW EXECUTE FUNCTION private.reject_append_only_mutation();
CREATE TRIGGER event_campaign_refunds_no_change
  BEFORE UPDATE OR DELETE ON public.event_campaign_refunds
  FOR EACH ROW EXECUTE FUNCTION private.reject_append_only_mutation();
CREATE TRIGGER event_campaign_dispositions_no_change
  BEFORE UPDATE OR DELETE ON public.event_campaign_dispositions
  FOR EACH ROW EXECUTE FUNCTION private.reject_append_only_mutation();
CREATE TRIGGER event_utilisation_versions_no_delete
  BEFORE DELETE ON public.event_utilisation_versions
  FOR EACH ROW EXECUTE FUNCTION private.reject_append_only_mutation();

CREATE FUNCTION public.event_campaign_spend_link(
  p_society_id uuid,
  p_campaign_id uuid,
  p_commitment_id uuid,
  p_expense_entry_id uuid,
  p_amount_paise bigint,
  p_client_request_id uuid,
  p_request_id text
) RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  entry public.expense_book_entries;
  commitment public.event_campaign_supplier_commitments;
  linked bigint;
  result_id uuid;
BEGIN
  PERFORM private.event_write_begin(
    p_society_id, ARRAY['admin']::text[], p_request_id
  );
  SELECT id INTO result_id
  FROM public.event_campaign_spend_links
  WHERE society_id = p_society_id
    AND created_by = auth.uid()
    AND client_request_id = p_client_request_id;
  IF FOUND THEN
    RETURN result_id;
  END IF;
  IF NOT private.module_enabled(p_society_id, 'expense') THEN
    RAISE EXCEPTION 'Accounts is unavailable.' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO entry
  FROM public.expense_book_entries
  WHERE society_id = p_society_id AND id = p_expense_entry_id
    AND direction = 'out' AND source = 'expense'
  FOR KEY SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Choose an Accounts spend entry.' USING ERRCODE = '22023';
  END IF;
  IF p_commitment_id IS NOT NULL THEN
    SELECT * INTO commitment
    FROM public.event_campaign_supplier_commitments
    WHERE society_id = p_society_id
      AND id = p_commitment_id
      AND campaign_id = p_campaign_id
      AND status IN ('planned', 'committed')
    FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Choose an open campaign commitment.'
        USING ERRCODE = '22023';
    END IF;
  END IF;
  SELECT COALESCE(sum(link.amount_paise), 0)
  INTO linked
  FROM public.event_campaign_spend_links AS link
  WHERE link.society_id = p_society_id
    AND link.expense_entry_id = entry.id;
  IF p_amount_paise < 1 OR linked + p_amount_paise > entry.amount_paise THEN
    RAISE EXCEPTION 'The Accounts entry does not have that amount left.'
      USING ERRCODE = '22023';
  END IF;
  INSERT INTO public.event_campaign_spend_links (
    society_id, campaign_id, commitment_id, expense_entry_id, amount_paise,
    client_request_id, created_by
  ) VALUES (
    p_society_id, p_campaign_id, p_commitment_id, entry.id, p_amount_paise,
    p_client_request_id, auth.uid()
  )
  RETURNING id INTO result_id;
  IF commitment.id IS NOT NULL THEN
    UPDATE public.event_campaign_supplier_commitments
    SET
      status = 'spent',
      version = version + 1,
      updated_at = clock_timestamp(),
      updated_by = auth.uid()
    WHERE society_id = p_society_id AND id = commitment.id;
  END IF;
  INSERT INTO public.audit_logs (
    society_id, actor_id, actor_role, action, entity_type, entity_id,
    "after", request_id
  ) VALUES (
    p_society_id, auth.uid(), 'admin', 'event.campaign_spend.link',
    'event_campaign_spend_link', result_id::text,
    jsonb_build_object(
      'campaign_id', p_campaign_id,
      'expense_entry_id', entry.id,
      'amount_paise', p_amount_paise
    ),
    p_request_id
  );
  RETURN result_id;
END;
$$;
REVOKE ALL ON FUNCTION public.event_campaign_spend_link(
  uuid, uuid, uuid, uuid, bigint, uuid, text
) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.event_campaign_spend_link(
  uuid, uuid, uuid, uuid, bigint, uuid, text
) TO authenticated;

CREATE FUNCTION public.event_campaign_refund_record(
  p_society_id uuid,
  p_campaign_id uuid,
  p_contribution_id uuid,
  p_amount_paise bigint,
  p_refunded_on date,
  p_external_reference text,
  p_evidence_reference text,
  p_reason text,
  p_client_request_id uuid,
  p_request_id text
) RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  result_id uuid;
  refunded bigint;
  linked bigint;
BEGIN
  PERFORM private.event_write_begin(
    p_society_id, ARRAY['admin']::text[], p_request_id
  );
  SELECT id INTO result_id
  FROM public.event_campaign_refunds
  WHERE society_id = p_society_id
    AND created_by = auth.uid()
    AND client_request_id = p_client_request_id;
  IF FOUND THEN
    RETURN result_id;
  END IF;
  SELECT COALESCE(sum(allocation.amount_paise), 0) INTO linked
  FROM public.event_campaign_receipt_allocations AS allocation
  WHERE allocation.society_id = p_society_id
    AND allocation.campaign_id = p_campaign_id
    AND allocation.contribution_id = p_contribution_id;
  SELECT COALESCE(sum(refund.amount_paise), 0) INTO refunded
  FROM public.event_campaign_refunds AS refund
  WHERE refund.society_id = p_society_id
    AND refund.campaign_id = p_campaign_id
    AND refund.contribution_id = p_contribution_id;
  IF p_contribution_id IS NOT NULL AND (
    linked = 0 OR refunded + p_amount_paise > linked
  ) THEN
    RAISE EXCEPTION 'The refund exceeds the verified contribution.'
      USING ERRCODE = '22023';
  END IF;
  INSERT INTO public.event_campaign_refunds (
    society_id, campaign_id, contribution_id, amount_paise, refunded_on,
    external_reference, evidence_reference, reason,
    client_request_id, created_by
  ) VALUES (
    p_society_id, p_campaign_id, p_contribution_id, p_amount_paise,
    p_refunded_on, btrim(p_external_reference), btrim(p_evidence_reference),
    btrim(p_reason), p_client_request_id, auth.uid()
  )
  RETURNING id INTO result_id;
  INSERT INTO public.audit_logs (
    society_id, actor_id, actor_role, action, entity_type, entity_id,
    "after", request_id
  ) VALUES (
    p_society_id, auth.uid(), 'admin', 'event.campaign_refund.record',
    'event_campaign_refund', result_id::text,
    jsonb_build_object(
      'contribution_id', p_contribution_id,
      'amount_paise', p_amount_paise
    ),
    p_request_id
  );
  RETURN result_id;
END;
$$;
REVOKE ALL ON FUNCTION public.event_campaign_refund_record(
  uuid, uuid, uuid, bigint, date, text, text, text, uuid, text
) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.event_campaign_refund_record(
  uuid, uuid, uuid, bigint, date, text, text, text, uuid, text
) TO authenticated;

CREATE FUNCTION private.event_campaign_snapshot(
  p_society_id uuid,
  p_campaign_id uuid
) RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  campaign public.event_campaigns;
  collected bigint;
  sponsorship bigint;
  ticket bigint;
  in_kind integer;
  commitments bigint;
  spent bigint;
  refunds bigint;
  pledges bigint;
  restricted bigint;
BEGIN
  SELECT * INTO campaign
  FROM public.event_campaigns
  WHERE society_id = p_society_id AND id = p_campaign_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Campaign not found.' USING ERRCODE = 'P0002';
  END IF;
  SELECT
    COALESCE(sum(allocation.amount_paise) FILTER (
      WHERE contribution.support_kind = 'donation'
    ), 0),
    COALESCE(sum(allocation.amount_paise) FILTER (
      WHERE contribution.support_kind = 'sponsorship'
    ), 0),
    COALESCE(sum(allocation.amount_paise) FILTER (
      WHERE contribution.support_kind = 'payment_reference'
    ), 0),
    count(*) FILTER (WHERE contribution.support_kind = 'in_kind')
  INTO collected, sponsorship, ticket, in_kind
  FROM public.event_campaign_receipt_allocations AS allocation
  JOIN public.event_contributions AS contribution
    ON contribution.society_id = allocation.society_id
    AND contribution.id = allocation.contribution_id
    AND contribution.status = 'confirmed'
  WHERE allocation.society_id = p_society_id
    AND allocation.campaign_id = p_campaign_id;
  SELECT count(*) INTO in_kind
  FROM public.event_contributions AS contribution
  WHERE contribution.society_id = p_society_id
    AND contribution.campaign_id = p_campaign_id
    AND contribution.support_kind = 'in_kind'
    AND contribution.status = 'confirmed';
  SELECT COALESCE(sum(commitment.amount_paise), 0)
  INTO commitments
  FROM public.event_campaign_supplier_commitments AS commitment
  WHERE commitment.society_id = p_society_id
    AND commitment.campaign_id = p_campaign_id
    AND commitment.status IN ('planned', 'committed');
  SELECT COALESCE(sum(link.amount_paise), 0)
  INTO spent
  FROM public.event_campaign_spend_links AS link
  WHERE link.society_id = p_society_id AND link.campaign_id = p_campaign_id;
  SELECT COALESCE(sum(refund.amount_paise), 0)
  INTO refunds
  FROM public.event_campaign_refunds AS refund
  WHERE refund.society_id = p_society_id AND refund.campaign_id = p_campaign_id;
  SELECT COALESCE(sum(pledge.amount_paise), 0)
  INTO pledges
  FROM public.event_pledges AS pledge
  WHERE pledge.society_id = p_society_id
    AND pledge.campaign_id = p_campaign_id
    AND pledge.status = 'active';
  restricted := collected + sponsorship + ticket - spent - refunds;
  RETURN jsonb_build_object(
    'campaign_id', campaign.id,
    'target_paise', campaign.target_paise,
    'budget_paise', campaign.budget_paise,
    'collected_paise', collected + sponsorship + ticket,
    'donation_paise', collected,
    'sponsorship_paise', sponsorship,
    'ticket_paise', ticket,
    'pledged_paise', pledges,
    'in_kind_count', in_kind,
    'committed_paise', commitments,
    'spent_paise', spent,
    'refund_paise', refunds,
    'restricted_paise', restricted,
    'venue_reserved', campaign.venue_reservation_id IS NOT NULL
  );
END;
$$;
REVOKE ALL ON FUNCTION private.event_campaign_snapshot(uuid, uuid)
  FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION public.event_campaign_disposition_save(
  p_society_id uuid,
  p_campaign_id uuid,
  p_disposition_kind text,
  p_amount_paise bigint,
  p_authority_reference text,
  p_consent_reference text,
  p_reason text,
  p_client_request_id uuid,
  p_request_id text
) RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  snapshot jsonb;
  disposed bigint;
  result_id uuid;
BEGIN
  PERFORM private.event_write_begin(
    p_society_id, ARRAY['admin']::text[], p_request_id
  );
  SELECT id INTO result_id
  FROM public.event_campaign_dispositions
  WHERE society_id = p_society_id
    AND created_by = auth.uid()
    AND client_request_id = p_client_request_id;
  IF FOUND THEN
    RETURN result_id;
  END IF;
  snapshot := private.event_campaign_snapshot(p_society_id, p_campaign_id);
  SELECT COALESCE(sum(amount_paise), 0) INTO disposed
  FROM public.event_campaign_dispositions
  WHERE society_id = p_society_id AND campaign_id = p_campaign_id;
  IF p_amount_paise > GREATEST(
    0, (snapshot ->> 'restricted_paise')::bigint - disposed
  ) THEN
    RAISE EXCEPTION 'Disposition exceeds the restricted balance.'
      USING ERRCODE = '22023';
  END IF;
  INSERT INTO public.event_campaign_dispositions (
    society_id, campaign_id, disposition_kind, amount_paise,
    authority_reference, consent_reference, reason,
    client_request_id, created_by
  ) VALUES (
    p_society_id, p_campaign_id, p_disposition_kind, p_amount_paise,
    btrim(p_authority_reference), NULLIF(btrim(p_consent_reference), ''),
    btrim(p_reason), p_client_request_id, auth.uid()
  )
  RETURNING id INTO result_id;
  INSERT INTO public.audit_logs (
    society_id, actor_id, actor_role, action, entity_type, entity_id,
    "after", request_id
  ) VALUES (
    p_society_id, auth.uid(), 'admin', 'event.campaign_disposition.save',
    'event_campaign_disposition', result_id::text,
    jsonb_build_object(
      'kind', p_disposition_kind,
      'amount_paise', p_amount_paise
    ),
    p_request_id
  );
  RETURN result_id;
END;
$$;
REVOKE ALL ON FUNCTION public.event_campaign_disposition_save(
  uuid, uuid, text, bigint, text, text, text, uuid, text
) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.event_campaign_disposition_save(
  uuid, uuid, text, bigint, text, text, text, uuid, text
) TO authenticated;

CREATE FUNCTION public.event_campaign_cancel(
  p_society_id uuid,
  p_campaign_id uuid,
  p_expected_version integer,
  p_reason text,
  p_request_id text
) RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  campaign public.event_campaigns;
BEGIN
  PERFORM private.event_write_begin(
    p_society_id, ARRAY['admin']::text[], p_request_id
  );
  IF EXISTS (
    SELECT 1
    FROM public.audit_logs
    WHERE society_id = p_society_id
      AND actor_id = auth.uid()
      AND action = 'event.campaign.cancel'
      AND entity_id = p_campaign_id::text
      AND request_id = p_request_id
  ) THEN
    RETURN p_expected_version + 1;
  END IF;
  SELECT * INTO campaign
  FROM public.event_campaigns
  WHERE society_id = p_society_id
    AND id = p_campaign_id
    AND status IN ('draft', 'published')
  FOR UPDATE;
  IF NOT FOUND OR campaign.version IS DISTINCT FROM p_expected_version
    OR p_reason IS NULL OR char_length(btrim(p_reason)) < 3
  THEN
    RAISE EXCEPTION 'Campaign changed. Give a cancellation reason and refresh.'
      USING ERRCODE = '40001';
  END IF;
  IF campaign.venue_reservation_id IS NOT NULL THEN
    RAISE EXCEPTION 'Release the campaign venue before cancellation.'
      USING ERRCODE = '22023';
  END IF;
  UPDATE public.event_campaigns
  SET
    status = 'cancelled',
    closed_at = clock_timestamp(),
    version = version + 1,
    updated_at = clock_timestamp(),
    updated_by = auth.uid()
  WHERE society_id = p_society_id AND id = p_campaign_id;
  UPDATE public.event_pledges
  SET
    status = 'withdrawn',
    version = version + 1,
    updated_at = clock_timestamp(),
    updated_by = auth.uid()
  WHERE society_id = p_society_id
    AND campaign_id = p_campaign_id
    AND status = 'active';
  UPDATE public.event_volunteers
  SET
    status = 'withdrawn',
    assigned_work = NULL,
    version = version + 1,
    updated_at = clock_timestamp(),
    updated_by = auth.uid()
  WHERE society_id = p_society_id
    AND campaign_id = p_campaign_id
    AND status IN ('opted_in', 'assigned');
  UPDATE public.event_contributions
  SET
    status = 'cancelled',
    review_reason = btrim(p_reason),
    reviewed_at = clock_timestamp(),
    reviewed_by = auth.uid(),
    version = version + 1,
    updated_at = clock_timestamp(),
    updated_by = auth.uid()
  WHERE society_id = p_society_id
    AND campaign_id = p_campaign_id
    AND status IN ('submitted', 'returned');
  INSERT INTO public.audit_logs (
    society_id, actor_id, actor_role, action, entity_type, entity_id,
    "after", request_id
  ) VALUES (
    p_society_id, auth.uid(), 'admin', 'event.campaign.cancel',
    'event_campaign', p_campaign_id::text,
    jsonb_build_object('reason', btrim(p_reason)), p_request_id
  );
  RETURN campaign.version + 1;
END;
$$;
REVOKE ALL ON FUNCTION public.event_campaign_cancel(
  uuid, uuid, integer, text, text
) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.event_campaign_cancel(
  uuid, uuid, integer, text, text
) TO authenticated;

CREATE FUNCTION public.event_campaign_utilisation_publish(
  p_society_id uuid,
  p_campaign_id uuid,
  p_publication_kind text,
  p_request_id text
) RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  campaign public.event_campaigns;
  next_version integer;
  snapshot jsonb;
  result_id uuid;
  restricted bigint;
  disposed bigint;
BEGIN
  PERFORM private.event_write_begin(
    p_society_id, ARRAY['admin']::text[], p_request_id
  );
  SELECT id INTO result_id
  FROM public.event_utilisation_versions
  WHERE society_id = p_society_id
    AND published_by = auth.uid()
    AND request_id = p_request_id;
  IF FOUND THEN
    RETURN result_id;
  END IF;
  SELECT * INTO campaign
  FROM public.event_campaigns
  WHERE society_id = p_society_id
    AND id = p_campaign_id
    AND status IN ('published', 'closed')
  FOR UPDATE;
  IF NOT FOUND OR p_publication_kind NOT IN ('interim', 'final') THEN
    RAISE EXCEPTION 'Campaign cannot be published in this state.'
      USING ERRCODE = '40001';
  END IF;
  snapshot := private.event_campaign_snapshot(p_society_id, p_campaign_id);
  restricted := GREATEST(0, (snapshot ->> 'restricted_paise')::bigint);
  IF p_publication_kind = 'final' THEN
    IF campaign.venue_reservation_id IS NOT NULL
      OR EXISTS (
        SELECT 1 FROM public.event_contributions
        WHERE society_id = p_society_id
          AND campaign_id = p_campaign_id
          AND status IN ('submitted', 'returned')
      )
      OR EXISTS (
        SELECT 1 FROM public.event_campaign_supplier_commitments
        WHERE society_id = p_society_id
          AND campaign_id = p_campaign_id
          AND status IN ('planned', 'committed')
      )
    THEN
      RAISE EXCEPTION 'Resolve pending proof, commitments and venue release before final publication.'
        USING ERRCODE = '22023';
    END IF;
    SELECT COALESCE(sum(amount_paise), 0) INTO disposed
    FROM public.event_campaign_dispositions
    WHERE society_id = p_society_id AND campaign_id = p_campaign_id;
    IF disposed <> restricted THEN
      RAISE EXCEPTION 'Assign the complete restricted balance before final publication.'
        USING ERRCODE = '22023';
    END IF;
  END IF;
  SELECT COALESCE(max(version), 0) + 1 INTO next_version
  FROM public.event_utilisation_versions
  WHERE society_id = p_society_id AND campaign_id = p_campaign_id;
  UPDATE public.event_utilisation_versions
  SET superseded_at = clock_timestamp(), superseded_by = auth.uid()
  WHERE society_id = p_society_id
    AND campaign_id = p_campaign_id
    AND superseded_at IS NULL;
  INSERT INTO public.event_utilisation_versions (
    society_id, campaign_id, version, publication_kind, snapshot,
    published_by, request_id
  ) VALUES (
    p_society_id, p_campaign_id, next_version, p_publication_kind,
    snapshot || jsonb_build_object('publication_kind', p_publication_kind),
    auth.uid(), p_request_id
  )
  RETURNING id INTO result_id;
  IF p_publication_kind = 'final' THEN
    UPDATE public.event_campaigns
    SET
      status = 'closed',
      closed_at = clock_timestamp(),
      version = version + 1,
      updated_at = clock_timestamp(),
      updated_by = auth.uid()
    WHERE society_id = p_society_id AND id = p_campaign_id;
  END IF;
  INSERT INTO public.audit_logs (
    society_id, actor_id, actor_role, action, entity_type, entity_id,
    "after", request_id
  ) VALUES (
    p_society_id, auth.uid(), 'admin', 'event.campaign_utilisation.publish',
    'event_utilisation_version', result_id::text,
    jsonb_build_object('publication_kind', p_publication_kind), p_request_id
  );
  RETURN result_id;
END;
$$;
REVOKE ALL ON FUNCTION public.event_campaign_utilisation_publish(
  uuid, uuid, text, text
) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.event_campaign_utilisation_publish(
  uuid, uuid, text, text
) TO authenticated;

CREATE FUNCTION public.event_campaign_summary_get(
  p_society_id uuid,
  p_campaign_id uuid
) RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  campaign public.event_campaigns;
  snapshot jsonb;
  is_private boolean;
BEGIN
  PERFORM private.event_authorize(
    p_society_id, ARRAY['admin', 'committee', 'resident']::text[], false
  );
  SELECT * INTO campaign
  FROM public.event_campaigns
  WHERE society_id = p_society_id AND id = p_campaign_id;
  IF NOT FOUND
    OR (
      NOT private.has_role(
        p_society_id, ARRAY['admin', 'committee']::text[]
      )
      AND NOT private.event_campaign_visible(p_society_id, p_campaign_id)
    )
  THEN
    RAISE EXCEPTION 'Campaign access is not available.' USING ERRCODE = '42501';
  END IF;
  is_private := private.has_role(
    p_society_id, ARRAY['admin']::text[]
  );
  snapshot := private.event_campaign_snapshot(p_society_id, p_campaign_id);
  RETURN jsonb_build_object(
    'campaign', jsonb_build_object(
      'id', campaign.id,
      'event_id', campaign.event_id,
      'title', campaign.title,
      'purpose', campaign.purpose,
      'status', campaign.status,
      'restricted_terms', campaign.restricted_terms,
      'venue_reserved', campaign.venue_reservation_id IS NOT NULL,
      'version', campaign.version
    ),
    'snapshot', snapshot,
    'volunteers', COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object(
          'id', volunteer.id,
          'status', volunteer.status,
          'assigned_work', volunteer.assigned_work,
          'version', volunteer.version,
          'is_mine', volunteer.user_id = auth.uid()
        ) ORDER BY volunteer.status, volunteer.id
      )
      FROM public.event_volunteers AS volunteer
      WHERE volunteer.society_id = p_society_id
        AND volunteer.campaign_id = p_campaign_id
        AND (
          is_private
          OR private.has_role(p_society_id, ARRAY['committee']::text[])
          OR volunteer.user_id = auth.uid()
        )
    ), '[]'::jsonb),
    'pledges', COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object(
          'id', pledge.id,
          'amount_paise', CASE
            WHEN is_private OR pledge.created_by = auth.uid()
              THEN pledge.amount_paise::text
            ELSE NULL
          END,
          'status', pledge.status,
          'recognition_enabled', pledge.recognition_enabled,
          'version', pledge.version,
          'is_mine', pledge.created_by = auth.uid()
        ) ORDER BY pledge.created_at, pledge.id
      )
      FROM public.event_pledges AS pledge
      WHERE pledge.society_id = p_society_id
        AND pledge.campaign_id = p_campaign_id
        AND (
          is_private
          OR private.has_role(p_society_id, ARRAY['committee']::text[])
          OR pledge.created_by = auth.uid()
        )
    ), '[]'::jsonb),
    'contributions', COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object(
          'id', contribution.id,
          'support_kind', contribution.support_kind,
          'amount_paise', contribution.amount_paise::text,
          'status', contribution.status,
          'version', contribution.version,
          'reference', CASE WHEN is_private THEN contribution.external_reference END,
          'counterparty', CASE WHEN is_private THEN contribution.counterparty END,
          'is_mine', contribution.submitted_by = auth.uid()
        ) ORDER BY contribution.created_at DESC, contribution.id
      )
      FROM public.event_contributions AS contribution
      WHERE contribution.society_id = p_society_id
        AND contribution.campaign_id = p_campaign_id
        AND (is_private OR contribution.submitted_by = auth.uid())
    ), '[]'::jsonb),
    'recognitions', COALESCE((
      SELECT jsonb_agg(name ORDER BY name)
      FROM (
        SELECT DISTINCT profile.full_name AS name
        FROM public.event_pledges AS pledge
        JOIN public.profiles AS profile ON profile.id = pledge.created_by
        WHERE pledge.society_id = p_society_id
          AND pledge.campaign_id = p_campaign_id
          AND pledge.recognition_enabled
          AND pledge.status IN ('active', 'fulfilled')
        UNION
        SELECT DISTINCT profile.full_name
        FROM public.event_contributions AS contribution
        JOIN public.profiles AS profile ON profile.id = contribution.submitted_by
        WHERE contribution.society_id = p_society_id
          AND contribution.campaign_id = p_campaign_id
          AND contribution.recognition_enabled
          AND contribution.status = 'confirmed'
      ) AS recognised
    ), '[]'::jsonb),
    'suppliers', CASE WHEN is_private THEN COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object(
          'id', supplier.id,
          'supplier_name', supplier.supplier_name,
          'description', supplier.description,
          'amount_paise', supplier.amount_paise::text,
          'due_date', supplier.due_date,
          'status', supplier.status,
          'version', supplier.version
        ) ORDER BY supplier.due_date NULLS LAST, supplier.id
      )
      FROM public.event_campaign_supplier_commitments AS supplier
      WHERE supplier.society_id = p_society_id
        AND supplier.campaign_id = p_campaign_id
    ), '[]'::jsonb) ELSE '[]'::jsonb END,
    'accounts', CASE WHEN is_private THEN COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object(
          'id', account.id,
          'name', account.name,
          'account_type', account.account_type
        ) ORDER BY account.name, account.id
      )
      FROM public.expense_accounts AS account
      WHERE account.society_id = p_society_id
        AND account.active
        AND private.module_enabled(p_society_id, 'expense')
    ), '[]'::jsonb) ELSE '[]'::jsonb END,
    'receipts', CASE WHEN is_private THEN COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object(
          'id', entry.id,
          'counterparty', entry.counterparty,
          'reference', entry.reference,
          'entry_date', entry.entry_date,
          'amount_paise', entry.amount_paise::text,
          'available_paise', (
            entry.amount_paise - COALESCE((
              SELECT sum(allocation.amount_paise)
              FROM public.event_campaign_receipt_allocations AS allocation
              WHERE allocation.society_id = entry.society_id
                AND allocation.expense_entry_id = entry.id
            ), 0)
          )::text
        ) ORDER BY entry.entry_date DESC, entry.created_at DESC, entry.id
      )
      FROM public.expense_book_entries AS entry
      WHERE entry.society_id = p_society_id
        AND entry.direction = 'in'
        AND entry.source IN ('income', 'billing_payment')
        AND entry.created_at >= clock_timestamp() - interval '5 years'
        AND NOT EXISTS (
          SELECT 1
          FROM public.expense_book_entries AS reversal
          WHERE reversal.society_id = entry.society_id
            AND reversal.source = 'reversal'
            AND reversal.reverses_entry_id = entry.id
        )
        AND private.module_enabled(p_society_id, 'expense')
    ), '[]'::jsonb) ELSE '[]'::jsonb END,
    'versions', COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object(
          'id', version.id,
          'version', version.version,
          'publication_kind', version.publication_kind,
          'snapshot', version.snapshot,
          'published_at', version.published_at,
          'superseded_at', version.superseded_at
        ) ORDER BY version.version DESC
      )
      FROM public.event_utilisation_versions AS version
      WHERE version.society_id = p_society_id
        AND version.campaign_id = p_campaign_id
    ), '[]'::jsonb)
  );
END;
$$;
REVOKE ALL ON FUNCTION public.event_campaign_summary_get(uuid, uuid)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.event_campaign_summary_get(uuid, uuid)
  TO authenticated;
