-- Link reviewed campaign money to Accounts without duplicating receipts and reserve P82 venues.

ALTER TABLE public.amenity_reservations
  ALTER COLUMN booking_id DROP NOT NULL,
  ALTER COLUMN unit_id DROP NOT NULL,
  ADD CONSTRAINT amenity_reservations_source_shape_check
    CHECK (
      (source_kind = 'programme' AND booking_id IS NULL AND unit_id IS NULL)
      OR (source_kind <> 'programme' AND booking_id IS NOT NULL AND unit_id IS NOT NULL)
    );

CREATE TABLE public.event_campaign_receipt_allocations (
  id uuid PRIMARY KEY DEFAULT extensions.gen_random_uuid(),
  society_id uuid NOT NULL,
  campaign_id uuid NOT NULL,
  contribution_id uuid NOT NULL,
  expense_entry_id uuid NOT NULL,
  amount_paise bigint NOT NULL
    CHECK (amount_paise BETWEEN 1 AND 9007199254740991),
  client_request_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  created_by uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  CONSTRAINT event_campaign_receipt_allocations_campaign_fkey
    FOREIGN KEY (society_id, campaign_id)
    REFERENCES public.event_campaigns (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT event_campaign_receipt_allocations_contribution_fkey
    FOREIGN KEY (society_id, contribution_id)
    REFERENCES public.event_contributions (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT event_campaign_receipt_allocations_entry_fkey
    FOREIGN KEY (society_id, expense_entry_id)
    REFERENCES public.expense_book_entries (society_id, id) ON DELETE RESTRICT,
  UNIQUE (society_id, id),
  UNIQUE (society_id, contribution_id),
  UNIQUE (society_id, created_by, client_request_id)
);
CREATE INDEX event_campaign_receipt_allocations_campaign_idx
  ON public.event_campaign_receipt_allocations (
    society_id, campaign_id, created_at
  );
CREATE INDEX event_campaign_receipt_allocations_contribution_idx
  ON public.event_campaign_receipt_allocations (
    society_id, contribution_id
  );
CREATE INDEX event_campaign_receipt_allocations_entry_idx
  ON public.event_campaign_receipt_allocations (
    society_id, expense_entry_id
  );
CREATE INDEX event_campaign_receipt_allocations_created_by_idx
  ON public.event_campaign_receipt_allocations (created_by);

CREATE TABLE public.event_campaign_supplier_commitments (
  id uuid PRIMARY KEY DEFAULT extensions.gen_random_uuid(),
  society_id uuid NOT NULL,
  campaign_id uuid NOT NULL,
  supplier_name text NOT NULL
    CHECK (
      supplier_name = btrim(supplier_name)
      AND char_length(supplier_name) BETWEEN 1 AND 120
    ),
  description text NOT NULL
    CHECK (
      description = btrim(description)
      AND char_length(description) BETWEEN 3 AND 1000
    ),
  amount_paise bigint NOT NULL
    CHECK (amount_paise BETWEEN 1 AND 9007199254740991),
  due_date date,
  status text NOT NULL DEFAULT 'planned'
    CHECK (status IN ('planned', 'committed', 'cancelled', 'spent')),
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  client_request_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  created_by uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_by uuid REFERENCES public.profiles (id) ON DELETE RESTRICT,
  CONSTRAINT event_campaign_supplier_commitments_campaign_fkey
    FOREIGN KEY (society_id, campaign_id)
    REFERENCES public.event_campaigns (society_id, id) ON DELETE RESTRICT,
  UNIQUE (society_id, id),
  UNIQUE (society_id, created_by, client_request_id)
);
CREATE INDEX event_campaign_supplier_commitments_campaign_idx
  ON public.event_campaign_supplier_commitments (
    society_id, campaign_id, status, due_date
  );
CREATE INDEX event_campaign_supplier_commitments_created_by_idx
  ON public.event_campaign_supplier_commitments (created_by);
CREATE INDEX event_campaign_supplier_commitments_updated_by_idx
  ON public.event_campaign_supplier_commitments (updated_by);

ALTER TABLE public.event_campaigns
  ADD COLUMN venue_reservation_id uuid,
  ADD CONSTRAINT event_campaigns_reservation_fkey
    FOREIGN KEY (society_id, venue_reservation_id)
    REFERENCES public.amenity_reservations (society_id, id) ON DELETE RESTRICT;
CREATE INDEX event_campaigns_reservation_idx
  ON public.event_campaigns (society_id, venue_reservation_id);

ALTER TABLE public.event_campaign_receipt_allocations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.event_campaign_supplier_commitments ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE
  public.event_campaign_receipt_allocations,
  public.event_campaign_supplier_commitments
FROM PUBLIC, anon, authenticated, service_role;
CREATE POLICY event_campaign_receipt_allocations_no_direct_access
  ON public.event_campaign_receipt_allocations FOR ALL TO authenticated
  USING (false) WITH CHECK (false);
CREATE POLICY event_campaign_supplier_commitments_no_direct_access
  ON public.event_campaign_supplier_commitments FOR ALL TO authenticated
  USING (false) WITH CHECK (false);
CREATE TRIGGER event_campaign_receipt_allocations_no_change
  BEFORE UPDATE OR DELETE ON public.event_campaign_receipt_allocations
  FOR EACH ROW EXECUTE FUNCTION private.reject_append_only_mutation();
CREATE TRIGGER event_campaign_supplier_commitments_set_updated_at
  BEFORE UPDATE ON public.event_campaign_supplier_commitments
  FOR EACH ROW EXECUTE FUNCTION private.set_updated_at_and_actor();
CREATE TRIGGER event_campaign_supplier_commitments_no_delete
  BEFORE DELETE ON public.event_campaign_supplier_commitments
  FOR EACH ROW EXECUTE FUNCTION private.reject_append_only_mutation();

CREATE FUNCTION public.event_campaign_supplier_save(
  p_society_id uuid,
  p_campaign_id uuid,
  p_supplier_id uuid,
  p_supplier_name text,
  p_description text,
  p_amount_paise bigint,
  p_due_date date,
  p_status text,
  p_expected_version integer,
  p_client_request_id uuid,
  p_request_id text
) RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  commitment public.event_campaign_supplier_commitments;
  result_id uuid;
BEGIN
  PERFORM private.event_write_begin(
    p_society_id, ARRAY['admin']::text[], p_request_id
  );
  IF NOT EXISTS (
    SELECT 1
    FROM public.event_campaigns
    WHERE society_id = p_society_id
      AND id = p_campaign_id
      AND status IN ('draft', 'published')
  ) THEN
    RAISE EXCEPTION 'Campaign changed. Refresh and retry.' USING ERRCODE = '40001';
  END IF;
  SELECT * INTO commitment
  FROM public.event_campaign_supplier_commitments
  WHERE society_id = p_society_id AND id = p_supplier_id
  FOR UPDATE;
  IF p_supplier_id IS NULL THEN
    INSERT INTO public.event_campaign_supplier_commitments (
      society_id, campaign_id, supplier_name, description, amount_paise,
      due_date, status, client_request_id, created_by, updated_by
    ) VALUES (
      p_society_id, p_campaign_id, btrim(p_supplier_name),
      btrim(p_description), p_amount_paise, p_due_date, p_status,
      p_client_request_id, auth.uid(), auth.uid()
    )
    ON CONFLICT (society_id, created_by, client_request_id) DO NOTHING
    RETURNING id INTO result_id;
    IF result_id IS NULL THEN
      SELECT id INTO result_id
      FROM public.event_campaign_supplier_commitments
      WHERE society_id = p_society_id
        AND created_by = auth.uid()
        AND client_request_id = p_client_request_id;
      RETURN result_id;
    END IF;
  ELSE
    IF NOT FOUND OR commitment.version IS DISTINCT FROM p_expected_version
      OR commitment.campaign_id <> p_campaign_id
    THEN
      RAISE EXCEPTION 'Supplier commitment changed. Refresh and retry.'
        USING ERRCODE = '40001';
    END IF;
    UPDATE public.event_campaign_supplier_commitments
    SET
      supplier_name = btrim(p_supplier_name),
      description = btrim(p_description),
      amount_paise = p_amount_paise,
      due_date = p_due_date,
      status = p_status,
      version = version + 1,
      updated_at = clock_timestamp(),
      updated_by = auth.uid()
    WHERE society_id = p_society_id AND id = p_supplier_id
    RETURNING id INTO result_id;
  END IF;
  INSERT INTO public.audit_logs (
    society_id, actor_id, actor_role, action, entity_type, entity_id,
    "after", request_id
  ) VALUES (
    p_society_id, auth.uid(), 'admin', 'event.campaign_supplier.save',
    'event_campaign_supplier_commitment', result_id::text,
    jsonb_build_object('amount_paise', p_amount_paise, 'status', p_status),
    p_request_id
  );
  RETURN result_id;
END;
$$;
REVOKE ALL ON FUNCTION public.event_campaign_supplier_save(
  uuid, uuid, uuid, text, text, bigint, date, text, integer, uuid, text
) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.event_campaign_supplier_save(
  uuid, uuid, uuid, text, text, bigint, date, text, integer, uuid, text
) TO authenticated;

CREATE FUNCTION public.event_campaign_venue_reserve(
  p_society_id uuid,
  p_campaign_id uuid,
  p_amenity_id uuid,
  p_starts_at timestamptz,
  p_ends_at timestamptz,
  p_attendance integer,
  p_client_request_id uuid,
  p_request_id text
) RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  campaign public.event_campaigns;
  amenity public.amenities;
  reservation_id uuid;
  conflict jsonb;
  reserved_start timestamptz;
  reserved_end timestamptz;
BEGIN
  PERFORM private.event_write_begin(
    p_society_id, ARRAY['admin']::text[], p_request_id
  );
  SELECT id INTO reservation_id
  FROM public.amenity_reservations
  WHERE society_id = p_society_id
    AND booked_by = auth.uid()
    AND client_request_id = p_client_request_id;
  IF FOUND THEN
    RETURN reservation_id;
  END IF;
  IF NOT private.module_enabled(p_society_id, 'amenity') THEN
    RAISE EXCEPTION 'Venue reservations are unavailable.' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO campaign
  FROM public.event_campaigns
  WHERE society_id = p_society_id AND id = p_campaign_id
    AND status IN ('draft', 'published')
  FOR UPDATE;
  IF NOT FOUND OR campaign.venue_reservation_id IS NOT NULL THEN
    RAISE EXCEPTION 'Campaign venue changed. Refresh and retry.'
      USING ERRCODE = '40001';
  END IF;
  SELECT * INTO amenity
  FROM public.amenities
  WHERE society_id = p_society_id AND id = p_amenity_id AND active
  FOR KEY SHARE;
  IF NOT FOUND OR p_starts_at IS NULL OR p_ends_at IS NULL
    OR p_ends_at <= p_starts_at
    OR p_attendance < 1 OR p_attendance > amenity.capacity
  THEN
    RAISE EXCEPTION 'Check the active venue, time and attendance.'
      USING ERRCODE = '22023';
  END IF;
  reserved_start := p_starts_at - amenity.setup_minutes * interval '1 minute';
  reserved_end := p_ends_at + amenity.cleanup_minutes * interval '1 minute';
  conflict := private.amenity_reservation_conflict(
    p_society_id, p_amenity_id, reserved_start, reserved_end,
    p_attendance, NULL
  );
  IF conflict IS NOT NULL THEN
    RAISE EXCEPTION 'Venue changed. Refresh availability before reserving.'
      USING ERRCODE = '40001';
  END IF;
  INSERT INTO public.amenity_reservations (
    society_id, amenity_id, booking_id, unit_id, booked_by, slot_id,
    actual_starts_at, actual_ends_at, setup_minutes, cleanup_minutes,
    reserved_starts_at, reserved_ends_at, guest_count, booking_mode,
    capacity, status, source_kind, client_request_id
  ) VALUES (
    p_society_id, p_amenity_id, NULL, NULL, auth.uid(), NULL,
    p_starts_at, p_ends_at, amenity.setup_minutes, amenity.cleanup_minutes,
    reserved_start, reserved_end, p_attendance, amenity.booking_mode,
    amenity.capacity, 'confirmed', 'programme', p_client_request_id
  )
  RETURNING id INTO reservation_id;
  INSERT INTO public.amenity_reservation_spaces (
    society_id, reservation_id, space_amenity_id, capacity, booking_mode
  ) VALUES (
    p_society_id, reservation_id, p_amenity_id, amenity.capacity,
    amenity.booking_mode
  );
  UPDATE public.event_campaigns
  SET
    venue_reservation_id = reservation_id,
    venue_label = amenity.name,
    version = version + 1,
    updated_at = clock_timestamp(),
    updated_by = auth.uid()
  WHERE society_id = p_society_id AND id = p_campaign_id;
  INSERT INTO public.audit_logs (
    society_id, actor_id, actor_role, action, entity_type, entity_id,
    "after", request_id
  ) VALUES (
    p_society_id, auth.uid(), 'admin', 'event.campaign_venue.reserve',
    'event_campaign', p_campaign_id::text,
    jsonb_build_object(
      'reservation_id', reservation_id,
      'amenity_id', p_amenity_id
    ),
    p_request_id
  );
  RETURN reservation_id;
END;
$$;
REVOKE ALL ON FUNCTION public.event_campaign_venue_reserve(
  uuid, uuid, uuid, timestamptz, timestamptz, integer, uuid, text
) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.event_campaign_venue_reserve(
  uuid, uuid, uuid, timestamptz, timestamptz, integer, uuid, text
) TO authenticated;

CREATE FUNCTION public.event_campaign_venue_release(
  p_society_id uuid,
  p_campaign_id uuid,
  p_expected_version integer,
  p_request_id text
) RETURNS uuid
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
  SELECT * INTO campaign
  FROM public.event_campaigns
  WHERE society_id = p_society_id AND id = p_campaign_id
  FOR UPDATE;
  IF NOT FOUND OR campaign.venue_reservation_id IS NULL
    OR campaign.version IS DISTINCT FROM p_expected_version
  THEN
    RAISE EXCEPTION 'Campaign venue changed. Refresh and retry.'
      USING ERRCODE = '40001';
  END IF;
  UPDATE public.amenity_reservations
  SET status = 'cancelled', version = version + 1
  WHERE society_id = p_society_id
    AND id = campaign.venue_reservation_id
    AND source_kind = 'programme';
  UPDATE public.event_campaigns
  SET
    venue_reservation_id = NULL,
    venue_label = NULL,
    version = version + 1,
    updated_at = clock_timestamp(),
    updated_by = auth.uid()
  WHERE society_id = p_society_id AND id = p_campaign_id;
  INSERT INTO public.audit_logs (
    society_id, actor_id, actor_role, action, entity_type, entity_id,
    "after", request_id
  ) VALUES (
    p_society_id, auth.uid(), 'admin', 'event.campaign_venue.release',
    'event_campaign', p_campaign_id::text, '{}'::jsonb, p_request_id
  );
  RETURN campaign.venue_reservation_id;
END;
$$;
REVOKE ALL ON FUNCTION public.event_campaign_venue_release(
  uuid, uuid, integer, text
) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.event_campaign_venue_release(
  uuid, uuid, integer, text
) TO authenticated;

CREATE FUNCTION public.event_campaign_contribution_review(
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
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  contribution public.event_contributions;
  entry public.expense_book_entries;
  allocated bigint;
  saved_entry_id uuid;
  campaign public.event_campaigns;
BEGIN
  PERFORM private.event_write_begin(
    p_society_id, ARRAY['admin']::text[], p_request_id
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
  WHERE society_id = p_society_id AND id = contribution.campaign_id
    AND status IN ('published', 'closed')
  FOR KEY SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Campaign is not open for contribution review.'
      USING ERRCODE = '22023';
  END IF;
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
    WHERE society_id = p_society_id AND id = p_contribution_id;
    RETURN p_contribution_id;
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
    WHERE society_id = p_society_id AND id = p_contribution_id;
    INSERT INTO public.audit_logs (
      society_id, actor_id, actor_role, action, entity_type, entity_id,
      "after", request_id
    ) VALUES (
      p_society_id, auth.uid(), 'admin', 'event.contribution.review',
      'event_contribution', contribution.id::text,
      jsonb_build_object('decision', 'confirm', 'support_kind', 'in_kind'),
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
  FOR KEY SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Choose an active Accounts receipt.' USING ERRCODE = '22023';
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
  RETURN contribution.id;
END;
$$;
REVOKE ALL ON FUNCTION public.event_campaign_contribution_review(
  uuid, uuid, text, text, bigint, uuid, uuid, date, integer, uuid, text
) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.event_campaign_contribution_review(
  uuid, uuid, text, text, bigint, uuid, uuid, date, integer, uuid, text
) TO authenticated;
