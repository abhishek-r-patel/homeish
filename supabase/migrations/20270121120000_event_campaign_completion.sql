-- Complete sponsorship consent, receipt proof, reversal and ticket-share safeguards.
CREATE TABLE public.event_campaign_receipt_reversals (
  id uuid PRIMARY KEY DEFAULT extensions.gen_random_uuid(),
  society_id uuid NOT NULL,
  campaign_id uuid NOT NULL,
  contribution_id uuid NOT NULL,
  allocation_id uuid NOT NULL,
  expense_entry_id uuid NOT NULL,
  reversal_entry_id uuid NOT NULL,
  amount_paise bigint NOT NULL CHECK (amount_paise > 0),
  client_request_id uuid,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  created_by uuid REFERENCES public.profiles (id) ON DELETE RESTRICT,
  CONSTRAINT event_campaign_receipt_reversals_society_fkey
    FOREIGN KEY (society_id)
    REFERENCES public.societies (id) ON DELETE RESTRICT,
  CONSTRAINT event_campaign_receipt_reversals_campaign_fkey
    FOREIGN KEY (society_id, campaign_id)
    REFERENCES public.event_campaigns (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT event_campaign_receipt_reversals_contribution_fkey
    FOREIGN KEY (society_id, contribution_id)
    REFERENCES public.event_contributions (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT event_campaign_receipt_reversals_entry_fkey
    FOREIGN KEY (society_id, expense_entry_id)
    REFERENCES public.expense_book_entries (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT event_campaign_receipt_reversals_reversal_fkey
    FOREIGN KEY (society_id, reversal_entry_id)
    REFERENCES public.expense_book_entries (society_id, id) ON DELETE RESTRICT,
  UNIQUE (society_id, id)
);

ALTER TABLE public.event_campaign_receipt_reversals ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.event_campaign_receipt_reversals
  FROM PUBLIC, anon, authenticated, service_role;
CREATE POLICY event_campaign_receipt_reversals_no_direct_access
  ON public.event_campaign_receipt_reversals
  FOR ALL TO authenticated USING (false) WITH CHECK (false);
CREATE INDEX event_campaign_receipt_reversals_source_idx
  ON public.event_campaign_receipt_reversals (
    society_id,
    contribution_id,
    created_at
  );
CREATE TRIGGER event_campaign_receipt_reversals_no_change
  BEFORE UPDATE OR DELETE ON public.event_campaign_receipt_reversals
  FOR EACH ROW EXECUTE FUNCTION private.reject_append_only_mutation();
CREATE TRIGGER event_campaign_receipt_reversals_no_truncate
  BEFORE TRUNCATE ON public.event_campaign_receipt_reversals
  FOR EACH STATEMENT EXECUTE FUNCTION private.event_reject_truncate();

CREATE FUNCTION private.event_campaign_receipt_allocation_guard()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF TG_OP = 'DELETE'
    AND current_setting('homeish.event_receipt_reversal', true) = 'on'
  THEN
    RETURN OLD;
  END IF;
  RAISE EXCEPTION 'Campaign receipt allocation history is append-only.'
    USING ERRCODE = '42501';
END;
$$;

DROP TRIGGER event_campaign_receipt_allocations_no_change
  ON public.event_campaign_receipt_allocations;
CREATE TRIGGER event_campaign_receipt_allocations_no_change
  BEFORE UPDATE OR DELETE ON public.event_campaign_receipt_allocations
  FOR EACH ROW EXECUTE FUNCTION private.event_campaign_receipt_allocation_guard();

CREATE FUNCTION private.event_campaign_receipt_reversal()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  allocation public.event_campaign_receipt_allocations%ROWTYPE;
  original public.expense_book_entries%ROWTYPE;
BEGIN
  SELECT * INTO original
  FROM public.expense_book_entries
  WHERE society_id = NEW.society_id AND id = NEW.reverses_entry_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Original Accounts receipt not found.'
      USING ERRCODE = 'P0002';
  END IF;
  FOR allocation IN
    SELECT *
    FROM public.event_campaign_receipt_allocations
    WHERE society_id = NEW.society_id
      AND expense_entry_id = NEW.reverses_entry_id
    ORDER BY id
    FOR UPDATE
  LOOP
    INSERT INTO public.event_campaign_receipt_reversals (
      society_id, campaign_id, contribution_id, allocation_id,
      expense_entry_id, reversal_entry_id, amount_paise,
      client_request_id, created_by
    ) VALUES (
      allocation.society_id, allocation.campaign_id,
      allocation.contribution_id, allocation.id, allocation.expense_entry_id,
      NEW.id, allocation.amount_paise, allocation.client_request_id, auth.uid()
    );
    UPDATE public.event_contributions
    SET
      status = 'submitted',
      review_reason = NULL,
      reviewed_at = NULL,
      reviewed_by = NULL,
      version = version + 1,
      updated_at = clock_timestamp(),
      updated_by = auth.uid()
    WHERE society_id = allocation.society_id
      AND id = allocation.contribution_id
      AND status = 'confirmed';
  END LOOP;
  PERFORM set_config('homeish.event_receipt_reversal', 'on', true);
  DELETE FROM public.event_campaign_receipt_allocations
  WHERE society_id = NEW.society_id
    AND expense_entry_id = NEW.reverses_entry_id;
  PERFORM set_config('homeish.event_receipt_reversal', 'off', true);
  RETURN NEW;
END;
$$;

CREATE TRIGGER event_campaign_receipt_reversal
  AFTER INSERT ON public.expense_book_entries
  FOR EACH ROW
  WHEN (NEW.source = 'reversal' AND NEW.reverses_entry_id IS NOT NULL)
  EXECUTE FUNCTION private.event_campaign_receipt_reversal();

CREATE OR REPLACE FUNCTION public.event_campaign_contribution_review(
  p_society_id uuid,
  p_contribution_id uuid,
  p_decision text,
  p_reason text,
  p_allocation_paise bigint,
  p_expense_entry_id uuid,
  p_account_id uuid,
  p_received_on date,
  p_expected_version integer,
  p_client_request_id uuid,
  p_request_id text
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  contribution public.event_contributions%ROWTYPE;
  campaign public.event_campaigns%ROWTYPE;
  linked_event public.events%ROWTYPE;
  entry public.expense_book_entries%ROWTYPE;
  allocated bigint;
  ticket_charge bigint;
  ticket_allocated bigint;
  saved_entry_id uuid;
  acknowledgement_path text;
BEGIN
  PERFORM private.event_write_begin(
    p_society_id, ARRAY['admin']::text[], p_request_id
  );
  PERFORM pg_advisory_xact_lock(
    hashtextextended(
      p_society_id::text || ':' || auth.uid()::text || ':' ||
      p_request_id,
      0
    )
  );
  SELECT contribution_id INTO saved_entry_id
  FROM public.event_campaign_receipt_allocations
  WHERE society_id = p_society_id
    AND created_by = auth.uid()
    AND client_request_id = p_client_request_id;
  IF FOUND THEN
    RETURN saved_entry_id;
  END IF;
  IF EXISTS (
    SELECT 1
    FROM public.audit_logs
    WHERE society_id = p_society_id
      AND actor_id = auth.uid()
      AND action = 'event.contribution.review'
      AND request_id = p_request_id
  ) THEN
    RETURN p_contribution_id;
  END IF;
  SELECT * INTO contribution
  FROM public.event_contributions
  WHERE society_id = p_society_id AND id = p_contribution_id
  FOR UPDATE;
  IF NOT FOUND OR contribution.status <> 'submitted'
    OR contribution.version IS DISTINCT FROM p_expected_version
  THEN
    RAISE EXCEPTION 'Contribution changed. Refresh and retry.'
      USING ERRCODE = '40001';
  END IF;
  SELECT * INTO campaign
  FROM public.event_campaigns
  WHERE society_id = p_society_id
    AND id = contribution.campaign_id
    AND status IN ('published', 'closed')
  FOR KEY SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Campaign is not open for contribution review.'
      USING ERRCODE = '22023';
  END IF;
  acknowledgement_path := CASE
    WHEN EXISTS (
      SELECT 1
      FROM public.memberships AS membership
      WHERE membership.society_id = p_society_id
        AND membership.user_id = contribution.submitted_by
        AND membership.status = 'active'
        AND 'admin' = ANY(membership.roles)
    ) THEN 'event_admin'
    ELSE 'event'
  END;
  IF p_decision = 'return' THEN
    IF p_reason IS NULL OR char_length(btrim(p_reason)) < 3 THEN
      RAISE EXCEPTION 'Give a reason for returning a contribution.'
        USING ERRCODE = '22023';
    END IF;
    UPDATE public.event_contributions
    SET
      status = 'returned',
      review_reason = btrim(p_reason),
      reviewed_at = clock_timestamp(),
      reviewed_by = auth.uid(),
      version = version + 1,
      updated_at = clock_timestamp(),
      updated_by = auth.uid()
    WHERE society_id = p_society_id AND id = contribution.id;
    INSERT INTO public.audit_logs (
      society_id, actor_id, actor_role, action, entity_type, entity_id,
      "after", request_id
    ) VALUES (
      p_society_id, auth.uid(), 'admin', 'event.contribution.review',
      'event_contribution', contribution.id::text,
      jsonb_build_object('decision', 'return', 'reason', btrim(p_reason)),
      p_request_id
    );
    PERFORM private.create_notification(
      p_society_id,
      contribution.submitted_by,
      'event_campaign_contribution',
      'Campaign support returned',
      left('Your campaign reference needs correction: ' || btrim(p_reason), 300),
      acknowledgement_path,
      contribution.id,
      p_request_id
    );
    RETURN contribution.id;
  END IF;
  IF contribution.support_kind = 'in_kind' AND p_decision = 'confirm' THEN
    UPDATE public.event_contributions
    SET
      status = 'confirmed',
      review_reason = NULL,
      reviewed_at = clock_timestamp(),
      reviewed_by = auth.uid(),
      version = version + 1,
      updated_at = clock_timestamp(),
      updated_by = auth.uid()
    WHERE society_id = p_society_id AND id = contribution.id;
    INSERT INTO public.audit_logs (
      society_id, actor_id, actor_role, action, entity_type, entity_id,
      "after", request_id
    ) VALUES (
      p_society_id, auth.uid(), 'admin', 'event.contribution.review',
      'event_contribution', contribution.id::text,
      jsonb_build_object('decision', 'confirm', 'support_kind', 'in_kind'),
      p_request_id
    );
    PERFORM private.create_notification(
      p_society_id,
      contribution.submitted_by,
      'event_campaign_contribution',
      'Campaign support confirmed',
      'Your in-kind campaign support has been verified and acknowledged.',
      acknowledgement_path,
      contribution.id,
      p_request_id
    );
    RETURN contribution.id;
  END IF;
  IF p_decision <> 'confirm'
    OR p_allocation_paise < 1
    OR p_allocation_paise > contribution.amount_paise
    OR NOT private.module_enabled(p_society_id, 'expense')
  THEN
    RAISE EXCEPTION 'Confirm an Accounts-backed allocation within the proven amount.'
      USING ERRCODE = '22023';
  END IF;
  IF p_expense_entry_id IS NULL THEN
    IF p_account_id IS NULL OR p_received_on IS NULL THEN
      RAISE EXCEPTION 'Choose an account and receipt date, or link an existing receipt.'
        USING ERRCODE = '22023';
    END IF;
    saved_entry_id := public.expense_income_record(
      p_society_id, p_account_id, p_received_on, 'donation',
      contribution.counterparty, contribution.amount_paise,
      contribution.external_reference, contribution.description,
      p_client_request_id, p_request_id
    );
  ELSE
    saved_entry_id := p_expense_entry_id;
  END IF;
  SELECT * INTO entry
  FROM public.expense_book_entries
  WHERE society_id = p_society_id
    AND id = saved_entry_id
    AND direction = 'in'
    AND source IN ('income', 'billing_payment')
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Choose an active Accounts receipt.'
      USING ERRCODE = '22023';
  END IF;
  IF EXISTS (
    SELECT 1
    FROM public.expense_book_entries AS reversal
    WHERE reversal.society_id = p_society_id
      AND reversal.source = 'reversal'
      AND reversal.reverses_entry_id = entry.id
  ) THEN
    RAISE EXCEPTION 'A reversed Accounts receipt cannot be linked.'
      USING ERRCODE = '22023';
  END IF;
  SELECT COALESCE(sum(allocation.amount_paise), 0)
  INTO allocated
  FROM public.event_campaign_receipt_allocations AS allocation
  WHERE allocation.society_id = p_society_id
    AND allocation.expense_entry_id = entry.id;
  IF allocated + p_allocation_paise > entry.amount_paise THEN
    RAISE EXCEPTION 'The receipt does not have that amount left.'
      USING ERRCODE = '22023';
  END IF;
  IF contribution.support_kind = 'payment_reference'
    AND campaign.event_id IS NOT NULL
  THEN
    IF contribution.membership_id IS NULL THEN
      RAISE EXCEPTION 'Ticket references require an event household.'
        USING ERRCODE = '22023';
    END IF;
    SELECT * INTO linked_event
    FROM public.events
    WHERE society_id = p_society_id AND id = campaign.event_id
    FOR UPDATE;
    IF NOT FOUND OR linked_event.status <> 'published' THEN
      RAISE EXCEPTION 'The linked event is no longer published.'
        USING ERRCODE = '22023';
    END IF;
    PERFORM pg_advisory_xact_lock(
      hashtextextended(
        p_society_id::text || ':' || campaign.id::text || ':' ||
        contribution.membership_id::text,
        0
      )
    );
    SELECT COALESCE(sum(
      greatest(private.event_rsvp_net(p_society_id, rsvp.id), 0)
    ), 0)
    INTO ticket_charge
    FROM public.event_rsvps AS rsvp
    JOIN public.unit_occupants AS occupant
      ON occupant.society_id = rsvp.society_id
      AND occupant.unit_id = rsvp.unit_id
      AND occupant.membership_id = contribution.membership_id
      AND occupant.status = 'active'
    WHERE rsvp.society_id = p_society_id
      AND rsvp.event_id = campaign.event_id
      AND rsvp.status = 'going';
    SELECT COALESCE(sum(allocation.amount_paise), 0)
    INTO ticket_allocated
    FROM public.event_campaign_receipt_allocations AS allocation
    JOIN public.event_contributions AS linked
      ON linked.society_id = allocation.society_id
      AND linked.id = allocation.contribution_id
    WHERE allocation.society_id = p_society_id
      AND linked.campaign_id = campaign.id
      AND linked.support_kind = 'payment_reference'
      AND linked.membership_id = contribution.membership_id
      AND linked.id IS DISTINCT FROM contribution.id;
    IF p_allocation_paise > greatest(ticket_charge - ticket_allocated, 0) THEN
      RAISE EXCEPTION 'The ticket proof exceeds the remaining household RSVP charge.'
        USING ERRCODE = '22023';
    END IF;
  END IF;
  INSERT INTO public.event_campaign_receipt_allocations (
    society_id, campaign_id, contribution_id, expense_entry_id, amount_paise,
    client_request_id, created_by
  ) VALUES (
    p_society_id, contribution.campaign_id, contribution.id, entry.id,
    p_allocation_paise, p_client_request_id, auth.uid()
  );
  UPDATE public.event_contributions
  SET
    status = 'confirmed',
    review_reason = NULL,
    reviewed_at = clock_timestamp(),
    reviewed_by = auth.uid(),
    version = version + 1,
    updated_at = clock_timestamp(),
    updated_by = auth.uid()
  WHERE society_id = p_society_id AND id = contribution.id;
  INSERT INTO public.audit_logs (
    society_id, actor_id, actor_role, action, entity_type, entity_id,
    "after", request_id
  ) VALUES (
    p_society_id, auth.uid(), 'admin', 'event.contribution.review',
    'event_contribution', contribution.id::text,
    jsonb_build_object(
      'decision', 'confirm',
      'allocation_paise', p_allocation_paise,
      'expense_entry_id', entry.id
    ),
    p_request_id
  );
  PERFORM private.create_notification(
    p_society_id,
    contribution.submitted_by,
    'event_campaign_contribution',
    'Campaign support confirmed',
    'Your campaign support is verified. This is an acknowledgement, not a tax receipt.',
    acknowledgement_path,
    contribution.id,
    p_request_id
  );
  RETURN contribution.id;
END;
$$;

CREATE FUNCTION public.event_campaign_recognition_withdraw(
  p_society_id uuid,
  p_contribution_id uuid,
  p_expected_version integer,
  p_request_id text
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  contribution public.event_contributions%ROWTYPE;
BEGIN
  PERFORM private.event_write_begin(
    p_society_id, ARRAY['admin', 'resident']::text[], p_request_id
  );
  SELECT * INTO contribution
  FROM public.event_contributions
  WHERE society_id = p_society_id AND id = p_contribution_id
  FOR UPDATE;
  IF NOT FOUND
    OR (
      contribution.submitted_by <> auth.uid()
      AND NOT (
        contribution.support_kind = 'sponsorship'
        AND private.has_role(p_society_id, ARRAY['admin']::text[])
      )
    )
  THEN
    RAISE EXCEPTION 'This supporter recognition is not available.'
      USING ERRCODE = '42501';
  END IF;
  IF NOT contribution.recognition_enabled THEN
    RETURN contribution.id;
  END IF;
  IF contribution.version IS DISTINCT FROM p_expected_version THEN
    RAISE EXCEPTION 'Contribution changed. Refresh recognition.'
      USING ERRCODE = '40001';
  END IF;
  UPDATE public.event_contributions
  SET
    recognition_enabled = false,
    version = version + 1,
    updated_at = clock_timestamp(),
    updated_by = auth.uid()
  WHERE society_id = p_society_id AND id = contribution.id;
  INSERT INTO public.audit_logs (
    society_id, actor_id, actor_role, action, entity_type, entity_id,
    "after", request_id
  ) VALUES (
    p_society_id, auth.uid(),
    CASE WHEN private.has_role(p_society_id, ARRAY['admin']::text[])
      THEN 'admin' ELSE 'resident' END,
    'event.contribution.recognition.withdraw',
    'event_contribution', contribution.id::text,
    jsonb_build_object('recognition_enabled', false), p_request_id
  );
  RETURN contribution.id;
END;
$$;

CREATE FUNCTION public.event_campaign_recognitions_get(
  p_society_id uuid,
  p_campaign_id uuid
) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM private.event_authorize(
    p_society_id, ARRAY['admin', 'committee', 'resident']::text[], false
  );
  IF NOT EXISTS (
    SELECT 1
    FROM public.event_campaigns AS campaign
    WHERE campaign.society_id = p_society_id
      AND campaign.id = p_campaign_id
      AND (
        private.has_role(p_society_id, ARRAY['admin']::text[])
        OR private.event_campaign_visible(p_society_id, p_campaign_id)
      )
  ) THEN
    RAISE EXCEPTION 'Campaign access is not available.'
      USING ERRCODE = '42501';
  END IF;
  IF private.has_role(p_society_id, ARRAY['committee']::text[])
    AND NOT private.has_role(p_society_id, ARRAY['admin']::text[])
  THEN
    RETURN '[]'::jsonb;
  END IF;
  RETURN COALESCE((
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
      SELECT DISTINCT CASE
        WHEN contribution.support_kind = 'sponsorship'
          THEN contribution.counterparty
        ELSE profile.full_name
      END AS name
      FROM public.event_contributions AS contribution
      JOIN public.profiles AS profile
        ON profile.id = contribution.submitted_by
      WHERE contribution.society_id = p_society_id
        AND contribution.campaign_id = p_campaign_id
        AND contribution.recognition_enabled
        AND contribution.status = 'confirmed'
    ) AS recognised
  ), '[]'::jsonb);
END;
$$;

REVOKE ALL ON FUNCTION public.event_campaign_recognition_withdraw(
  uuid, uuid, integer, text
) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.event_campaign_recognition_withdraw(
  uuid, uuid, integer, text
) TO authenticated;
REVOKE ALL ON FUNCTION public.event_campaign_recognitions_get(uuid, uuid)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.event_campaign_recognitions_get(uuid, uuid)
  TO authenticated;

ALTER FUNCTION public.event_campaign_summary_get(uuid, uuid)
  SET SCHEMA private;

CREATE FUNCTION public.event_campaign_summary_get(
  p_society_id uuid,
  p_campaign_id uuid
) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  summary jsonb;
  recognitions jsonb;
BEGIN
  summary := private.event_campaign_summary_get(
    p_society_id, p_campaign_id
  );
  SELECT public.event_campaign_recognitions_get(
    p_society_id, p_campaign_id
  ) INTO recognitions;
  RETURN jsonb_set(
    summary,
    '{recognitions}',
    COALESCE(recognitions, '[]'::jsonb),
    true
  );
END;
$$;

REVOKE ALL ON FUNCTION private.event_campaign_summary_get(uuid, uuid)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.event_campaign_summary_get(uuid, uuid)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.event_campaign_summary_get(uuid, uuid)
  TO authenticated;
