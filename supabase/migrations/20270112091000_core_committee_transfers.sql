-- Add dated committee handovers, named parties and permission-filtered inventory.

CREATE TABLE public.committee_transfers (
  id uuid PRIMARY KEY DEFAULT extensions.gen_random_uuid(),
  society_id uuid NOT NULL,
  term_id uuid NOT NULL,
  title text NOT NULL
    CHECK (title = btrim(title) AND char_length(title) BETWEEN 1 AND 120),
  cutoff_on date NOT NULL,
  status text NOT NULL
    CHECK (
      status IN (
        'draft',
        'circulated',
        'transferred',
        'transferred_with_exceptions',
        'resolved'
      )
    ) DEFAULT 'draft',
  inventory_version integer NOT NULL DEFAULT 1 CHECK (inventory_version > 0),
  inventory_prepared_at timestamptz,
  inventory_prepared_by uuid REFERENCES public.profiles (id) ON DELETE RESTRICT,
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  client_request_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  created_by uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_by uuid REFERENCES public.profiles (id) ON DELETE RESTRICT,
  CONSTRAINT committee_transfers_term_fkey
    FOREIGN KEY (society_id, term_id)
    REFERENCES public.committee_terms (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT committee_transfers_inventory_check
    CHECK (
      (inventory_prepared_at IS NULL) = (inventory_prepared_by IS NULL)
    ),
  UNIQUE (society_id, id),
  UNIQUE (society_id, created_by, client_request_id)
);

CREATE INDEX committee_transfers_society_cutoff_idx
  ON public.committee_transfers (society_id, cutoff_on DESC, status);

CREATE TABLE public.committee_transfer_parties (
  id uuid PRIMARY KEY DEFAULT extensions.gen_random_uuid(),
  society_id uuid NOT NULL,
  transfer_id uuid NOT NULL,
  appointment_id uuid NOT NULL,
  membership_id uuid NOT NULL,
  party_role text NOT NULL
    CHECK (party_role IN ('outgoing', 'incoming', 'continuing')),
  member_name text NOT NULL
    CHECK (
      member_name = btrim(member_name)
      AND char_length(member_name) BETWEEN 1 AND 200
    ),
  post_name text NOT NULL
    CHECK (
      post_name = btrim(post_name)
      AND char_length(post_name) BETWEEN 1 AND 80
    ),
  management_role text NOT NULL
    CHECK (management_role IN ('admin', 'committee')),
  access_confirmed_at timestamptz,
  access_confirmed_by uuid REFERENCES public.profiles (id) ON DELETE RESTRICT,
  acknowledged_at timestamptz,
  CONSTRAINT committee_transfer_parties_transfer_fkey
    FOREIGN KEY (society_id, transfer_id)
    REFERENCES public.committee_transfers (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT committee_transfer_parties_appointment_fkey
    FOREIGN KEY (society_id, appointment_id)
    REFERENCES public.committee_appointments (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT committee_transfer_parties_membership_fkey
    FOREIGN KEY (society_id, membership_id)
    REFERENCES public.memberships (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT committee_transfer_parties_access_check
    CHECK (
      (access_confirmed_at IS NULL) = (access_confirmed_by IS NULL)
    ),
  UNIQUE (society_id, transfer_id, membership_id, party_role, appointment_id),
  UNIQUE (society_id, id)
);

CREATE INDEX committee_transfer_parties_member_idx
  ON public.committee_transfer_parties (
    society_id,
    membership_id,
    transfer_id
  );

CREATE TABLE public.committee_transfer_sections (
  id uuid PRIMARY KEY DEFAULT extensions.gen_random_uuid(),
  society_id uuid NOT NULL,
  transfer_id uuid NOT NULL,
  section_key text NOT NULL
    CHECK (
      section_key IN (
        'finance',
        'open_work',
        'assets',
        'contracts',
        'records',
        'custody',
        'access'
      )
    ),
  title text NOT NULL
    CHECK (title = btrim(title) AND char_length(title) BETWEEN 1 AND 120),
  responsible_membership_id uuid,
  safe_summary jsonb NOT NULL DEFAULT '{}'::jsonb
    CHECK (jsonb_typeof(safe_summary) = 'object'),
  state text NOT NULL
    CHECK (state IN ('draft', 'offered', 'received', 'disputed', 'resolved'))
    DEFAULT 'draft',
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  created_by uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_by uuid REFERENCES public.profiles (id) ON DELETE RESTRICT,
  CONSTRAINT committee_transfer_sections_transfer_fkey
    FOREIGN KEY (society_id, transfer_id)
    REFERENCES public.committee_transfers (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT committee_transfer_sections_responsible_fkey
    FOREIGN KEY (society_id, responsible_membership_id)
    REFERENCES public.memberships (society_id, id) ON DELETE RESTRICT,
  UNIQUE (society_id, transfer_id, section_key),
  UNIQUE (society_id, id)
);

CREATE INDEX committee_transfer_sections_responsible_idx
  ON public.committee_transfer_sections (
    society_id,
    responsible_membership_id,
    transfer_id
  );

CREATE TABLE public.committee_transfer_inventory_items (
  id uuid PRIMARY KEY DEFAULT extensions.gen_random_uuid(),
  society_id uuid NOT NULL,
  section_id uuid NOT NULL,
  source_kind text NOT NULL
    CHECK (
      source_kind IN (
        'manual',
        'billing',
        'expense',
        'meeting',
        'meeting_action',
        'document',
        'service_request',
        'major_work',
        'asset',
        'vendor_contract',
        'deposit',
        'claim',
        'compliance',
        'custody'
      )
    ),
  source_id text
    CHECK (
      source_id IS NULL
      OR (
        source_id = btrim(source_id)
        AND char_length(source_id) BETWEEN 1 AND 100
      )
    ),
  safe_title text NOT NULL
    CHECK (
      safe_title = btrim(safe_title)
      AND char_length(safe_title) BETWEEN 1 AND 120
    ),
  safe_summary jsonb NOT NULL DEFAULT '{}'::jsonb
    CHECK (jsonb_typeof(safe_summary) = 'object'),
  source_version text
    CHECK (
      source_version IS NULL
      OR (
        source_version = btrim(source_version)
        AND char_length(source_version) BETWEEN 1 AND 100
      )
    ),
  availability text NOT NULL
    CHECK (availability IN ('available', 'unavailable', 'restricted', 'omitted'))
    DEFAULT 'available',
  omission_reason text
    CHECK (
      omission_reason IS NULL
      OR (
        omission_reason = btrim(omission_reason)
        AND char_length(omission_reason) BETWEEN 1 AND 500
      )
    ),
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  client_request_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  created_by uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_by uuid REFERENCES public.profiles (id) ON DELETE RESTRICT,
  CONSTRAINT committee_transfer_inventory_section_fkey
    FOREIGN KEY (society_id, section_id)
    REFERENCES public.committee_transfer_sections (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT committee_transfer_inventory_source_check
    CHECK (
      (source_kind = 'manual' AND source_id IS NULL)
      OR (source_kind <> 'manual' AND source_id IS NOT NULL)
    ),
  CONSTRAINT committee_transfer_inventory_omission_check
    CHECK (
      (availability = 'available' AND omission_reason IS NULL)
      OR (availability <> 'available' AND omission_reason IS NOT NULL)
    ),
  UNIQUE (society_id, created_by, client_request_id),
  UNIQUE (society_id, id)
);

CREATE INDEX committee_transfer_inventory_section_idx
  ON public.committee_transfer_inventory_items (
    society_id,
    section_id,
    source_kind,
    availability
  );

CREATE TABLE public.committee_transfer_revisions (
  id uuid PRIMARY KEY DEFAULT extensions.gen_random_uuid(),
  society_id uuid NOT NULL,
  transfer_id uuid NOT NULL,
  action text NOT NULL
    CHECK (
      action IN (
        'opened',
        'inventory_saved',
        'inventory_prepared',
        'circulated',
        'party_replied',
        'gap_opened',
        'gap_resolved',
        'receipt_issued',
        'receipt_amended',
        'release_prepared',
        'release_revoked'
      )
    ),
  entity_type text NOT NULL
    CHECK (entity_type IN ('transfer', 'section', 'inventory_item', 'party')),
  entity_id text NOT NULL
    CHECK (char_length(entity_id) BETWEEN 1 AND 100),
  before jsonb,
  after jsonb NOT NULL,
  reason text
    CHECK (
      reason IS NULL
      OR (reason = btrim(reason) AND char_length(reason) BETWEEN 5 AND 500)
    ),
  changed_by uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  changed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  request_id text NOT NULL
    CHECK (request_id = btrim(request_id) AND char_length(request_id) BETWEEN 1 AND 100),
  CONSTRAINT committee_transfer_revisions_transfer_fkey
    FOREIGN KEY (society_id, transfer_id)
    REFERENCES public.committee_transfers (society_id, id) ON DELETE RESTRICT,
  UNIQUE (society_id, id)
);

CREATE INDEX committee_transfer_revisions_transfer_idx
  ON public.committee_transfer_revisions (
    society_id,
    transfer_id,
    changed_at DESC
  );

ALTER TABLE public.committee_transfers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.committee_transfer_parties ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.committee_transfer_sections ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.committee_transfer_inventory_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.committee_transfer_revisions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE
  public.committee_transfers,
  public.committee_transfer_parties,
  public.committee_transfer_sections,
  public.committee_transfer_inventory_items,
  public.committee_transfer_revisions
FROM PUBLIC, anon, authenticated, service_role;
CREATE POLICY committee_transfers_no_direct_access
  ON public.committee_transfers FOR ALL TO authenticated
  USING (false) WITH CHECK (false);
CREATE POLICY committee_transfer_parties_no_direct_access
  ON public.committee_transfer_parties FOR ALL TO authenticated
  USING (false) WITH CHECK (false);
CREATE POLICY committee_transfer_sections_no_direct_access
  ON public.committee_transfer_sections FOR ALL TO authenticated
  USING (false) WITH CHECK (false);
CREATE POLICY committee_transfer_inventory_items_no_direct_access
  ON public.committee_transfer_inventory_items FOR ALL TO authenticated
  USING (false) WITH CHECK (false);
CREATE POLICY committee_transfer_revisions_no_direct_access
  ON public.committee_transfer_revisions FOR ALL TO authenticated
  USING (false) WITH CHECK (false);

CREATE TRIGGER committee_transfers_set_updated_at
  BEFORE UPDATE ON public.committee_transfers
  FOR EACH ROW EXECUTE FUNCTION private.set_updated_at_and_actor();
CREATE TRIGGER committee_transfer_sections_set_updated_at
  BEFORE UPDATE ON public.committee_transfer_sections
  FOR EACH ROW EXECUTE FUNCTION private.set_updated_at_and_actor();
CREATE TRIGGER committee_transfer_inventory_set_updated_at
  BEFORE UPDATE ON public.committee_transfer_inventory_items
  FOR EACH ROW EXECUTE FUNCTION private.set_updated_at_and_actor();
CREATE TRIGGER committee_transfer_revisions_append_only
  BEFORE UPDATE OR DELETE ON public.committee_transfer_revisions
  FOR EACH ROW EXECUTE FUNCTION private.reject_append_only_mutation();
CREATE TRIGGER committee_transfer_revisions_no_truncate
  BEFORE TRUNCATE ON public.committee_transfer_revisions
  FOR EACH STATEMENT EXECUTE FUNCTION private.reject_append_only_mutation();

CREATE FUNCTION private.committee_transfer_can_read(
  p_society_id uuid,
  p_transfer_id uuid
) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT private.has_role(p_society_id, ARRAY['admin']::text[])
    OR EXISTS (
      SELECT 1
      FROM public.committee_transfer_parties AS party
      JOIN public.memberships AS membership
        ON membership.society_id = party.society_id
        AND membership.id = party.membership_id
      WHERE party.society_id = p_society_id
        AND party.transfer_id = p_transfer_id
        AND membership.user_id = auth.uid()
        AND membership.status = 'active'
        AND membership.roles @> ARRAY[party.management_role]::text[]
    )
$$;

CREATE FUNCTION private.committee_transfer_section_can_read(
  p_society_id uuid,
  p_transfer_id uuid,
  p_section_id uuid,
  p_responsible_membership_id uuid
) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT private.has_role(p_society_id, ARRAY['admin']::text[])
    OR EXISTS (
      SELECT 1
      FROM public.memberships AS membership
      WHERE membership.society_id = p_society_id
        AND membership.id = p_responsible_membership_id
        AND membership.user_id = auth.uid()
        AND membership.status = 'active'
        AND membership.roles && ARRAY['admin', 'committee']::text[]
    )
$$;

CREATE FUNCTION public.committee_transfer_open(
  p_society_id uuid,
  p_term_id uuid,
  p_title text,
  p_cutoff_on date,
  p_parties jsonb,
  p_client_request_id uuid,
  p_request_id text
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  transfer_row public.committee_transfers%ROWTYPE;
  party record;
  party_membership public.memberships%ROWTYPE;
  appointment_row public.committee_appointments%ROWTYPE;
  member_name text;
  outgoing_count integer := 0;
  successor_count integer := 0;
  clean_title text;
BEGIN
  PERFORM private.core_toolkit_write_begin(p_society_id, ARRAY['admin']::text[]);
  clean_title := private.core_toolkit_clean_text(
    p_title,
    120,
    'the handover name',
    true
  );
  IF p_cutoff_on IS NULL THEN
    RAISE EXCEPTION 'Enter the handover cutoff date.' USING ERRCODE = '22023';
  END IF;
  IF jsonb_typeof(p_parties) <> 'array' OR jsonb_array_length(p_parties) < 2 THEN
    RAISE EXCEPTION 'Choose outgoing and incoming parties.' USING ERRCODE = '22023';
  END IF;
  IF NOT EXISTS (
    SELECT 1
    FROM public.committee_terms
    WHERE society_id = p_society_id AND id = p_term_id
  ) THEN
    RAISE EXCEPTION 'Committee term not found.' USING ERRCODE = 'P0002';
  END IF;
  SELECT * INTO transfer_row
  FROM public.committee_transfers
  WHERE society_id = p_society_id
    AND created_by = auth.uid()
    AND client_request_id = p_client_request_id;
  IF FOUND THEN
    IF transfer_row.term_id IS DISTINCT FROM p_term_id
      OR transfer_row.title IS DISTINCT FROM clean_title
      OR transfer_row.cutoff_on IS DISTINCT FROM p_cutoff_on
    THEN
      RAISE EXCEPTION 'This request was already used for another handover.'
        USING ERRCODE = '23P01';
    END IF;
    RETURN transfer_row.id;
  END IF;

  INSERT INTO public.committee_transfers (
    society_id,
    term_id,
    title,
    cutoff_on,
    client_request_id,
    created_by
  ) VALUES (
    p_society_id,
    p_term_id,
    clean_title,
    p_cutoff_on,
    p_client_request_id,
    auth.uid()
  )
  RETURNING * INTO transfer_row;

  FOR party IN
    SELECT
      item->>'appointment_id' AS appointment_id,
      item->>'membership_id' AS membership_id,
      item->>'party_role' AS party_role
    FROM jsonb_array_elements(p_parties) AS item
  LOOP
    IF party.party_role NOT IN ('outgoing', 'incoming', 'continuing') THEN
      RAISE EXCEPTION 'Choose a valid party role.' USING ERRCODE = '22023';
    END IF;
    BEGIN
      SELECT * INTO STRICT appointment_row
      FROM public.committee_appointments
      WHERE society_id = p_society_id
        AND term_id = p_term_id
        AND id = party.appointment_id::uuid;
      SELECT * INTO STRICT party_membership
      FROM public.memberships
      WHERE society_id = p_society_id
        AND id = party.membership_id::uuid
        AND status = 'active'
        AND roles && ARRAY['admin', 'committee']::text[];
    EXCEPTION
      WHEN invalid_text_representation OR no_data_found THEN
        RAISE EXCEPTION 'Choose a current party from this society.' USING ERRCODE = '22023';
    END;

    IF appointment_row.holder_membership_id IS DISTINCT FROM party_membership.id THEN
      RAISE EXCEPTION 'The appointment and party do not match.' USING ERRCODE = '22023';
    END IF;
    IF party.party_role = 'outgoing'
      AND appointment_row.state NOT IN ('outgoing', 'ended')
    THEN
      RAISE EXCEPTION 'Choose an outgoing or ended appointment.'
        USING ERRCODE = '22023';
    END IF;
    IF party.party_role IN ('incoming', 'continuing')
      AND appointment_row.state NOT IN (
        'planned', 'active', 'acting', 'continuing'
      )
    THEN
      RAISE EXCEPTION 'Choose an incoming or continuing appointment.'
        USING ERRCODE = '22023';
    END IF;
    IF NOT party_membership.roles @> ARRAY[appointment_row.management_role]::text[] THEN
      RAISE EXCEPTION 'Grant the post role in Members before opening this handover.'
        USING ERRCODE = '22023';
    END IF;
    SELECT full_name INTO member_name
    FROM public.profiles
    WHERE id = party_membership.user_id;
    INSERT INTO public.committee_transfer_parties (
      society_id,
      transfer_id,
      appointment_id,
      membership_id,
      party_role,
      member_name,
      post_name,
      management_role
    ) VALUES (
      p_society_id,
      transfer_row.id,
      appointment_row.id,
      party_membership.id,
      party.party_role,
      COALESCE(NULLIF(btrim(member_name), ''), 'Society member'),
      appointment_row.post_name,
      appointment_row.management_role
    );
    outgoing_count := outgoing_count + CASE WHEN party.party_role = 'outgoing' THEN 1 ELSE 0 END;
    successor_count := successor_count + CASE
      WHEN party.party_role IN ('incoming', 'continuing') THEN 1
      ELSE 0
    END;
  END LOOP;

  IF outgoing_count = 0 OR successor_count = 0 THEN
    RAISE EXCEPTION 'Add at least one outgoing and one incoming or continuing party.'
      USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.committee_transfer_sections (
    society_id,
    transfer_id,
    section_key,
    title,
    created_by
  ) VALUES
    (p_society_id, transfer_row.id, 'finance', 'Books and money', auth.uid()),
    (p_society_id, transfer_row.id, 'open_work', 'Open work and approvals', auth.uid()),
    (p_society_id, transfer_row.id, 'assets', 'Assets and projects', auth.uid()),
    (p_society_id, transfer_row.id, 'contracts', 'Contracts and claims', auth.uid()),
    (p_society_id, transfer_row.id, 'records', 'Meetings and society records', auth.uid()),
    (p_society_id, transfer_row.id, 'custody', 'Physical and account custody', auth.uid()),
    (p_society_id, transfer_row.id, 'access', 'Roles and external access', auth.uid());

  INSERT INTO public.committee_transfer_revisions (
    society_id,
    transfer_id,
    action,
    entity_type,
    entity_id,
    before,
    after,
    changed_by,
    request_id
  ) VALUES (
    p_society_id,
    transfer_row.id,
    'opened',
    'transfer',
    transfer_row.id::text,
    NULL,
    to_jsonb(transfer_row),
    auth.uid(),
    p_request_id
  );
  PERFORM private.core_toolkit_audit(
    p_society_id,
    'committee_transfer_open',
    'committee_transfer',
    transfer_row.id::text,
    NULL,
    to_jsonb(transfer_row),
    p_request_id
  );
  RETURN transfer_row.id;
END;
$$;

CREATE FUNCTION public.committee_transfer_section_save(
  p_society_id uuid,
  p_section_id uuid,
  p_responsible_membership_id uuid,
  p_safe_summary jsonb,
  p_expected_version integer,
  p_request_id text
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  section_row public.committee_transfer_sections%ROWTYPE;
  transfer_row public.committee_transfers%ROWTYPE;
  before_row jsonb;
BEGIN
  PERFORM private.core_toolkit_write_begin(p_society_id, ARRAY['admin']::text[]);
  SELECT * INTO section_row
  FROM public.committee_transfer_sections
  WHERE society_id = p_society_id AND id = p_section_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Handover section not found.' USING ERRCODE = 'P0002';
  END IF;
  SELECT * INTO transfer_row
  FROM public.committee_transfers
  WHERE society_id = p_society_id AND id = section_row.transfer_id
  FOR UPDATE;
  IF transfer_row.status <> 'draft' THEN
    RAISE EXCEPTION 'Circulated handover sections are read-only.' USING ERRCODE = '22023';
  END IF;
  IF p_expected_version IS NULL OR section_row.version <> p_expected_version THEN
    RAISE EXCEPTION 'Handover section changed.' USING ERRCODE = '40001';
  END IF;
  IF jsonb_typeof(p_safe_summary) <> 'object' THEN
    RAISE EXCEPTION 'Enter a valid section summary.' USING ERRCODE = '22023';
  END IF;
  IF pg_column_size(p_safe_summary) > 16000 THEN
    RAISE EXCEPTION 'Keep the section summary within 16 KB.' USING ERRCODE = '22023';
  END IF;
  IF p_responsible_membership_id IS NULL OR NOT EXISTS (
    SELECT 1
    FROM public.committee_transfer_parties
    WHERE society_id = p_society_id
      AND transfer_id = transfer_row.id
      AND membership_id = p_responsible_membership_id
  ) THEN
    RAISE EXCEPTION 'Assign this section to a named handover party.' USING ERRCODE = '22023';
  END IF;
  before_row := to_jsonb(section_row);
  UPDATE public.committee_transfer_sections
  SET
    responsible_membership_id = p_responsible_membership_id,
    safe_summary = p_safe_summary,
    version = section_row.version + 1,
    updated_by = auth.uid()
  WHERE society_id = p_society_id AND id = p_section_id
  RETURNING * INTO section_row;
  UPDATE public.committee_transfers
  SET
    inventory_version = transfer_row.inventory_version + 1,
    inventory_prepared_at = NULL,
    inventory_prepared_by = NULL,
    version = transfer_row.version + 1,
    updated_by = auth.uid()
  WHERE society_id = p_society_id AND id = transfer_row.id;
  INSERT INTO public.committee_transfer_revisions (
    society_id,
    transfer_id,
    action,
    entity_type,
    entity_id,
    before,
    after,
    changed_by,
    request_id
  ) VALUES (
    p_society_id,
    transfer_row.id,
    'inventory_saved',
    'section',
    section_row.id::text,
    before_row,
    to_jsonb(section_row),
    auth.uid(),
    p_request_id
  );
  RETURN section_row.id;
END;
$$;

CREATE FUNCTION public.committee_transfer_item_save(
  p_society_id uuid,
  p_item_id uuid,
  p_section_id uuid,
  p_source_kind text,
  p_source_id text,
  p_safe_title text,
  p_safe_summary jsonb,
  p_source_version text,
  p_availability text,
  p_omission_reason text,
  p_expected_version integer,
  p_client_request_id uuid,
  p_request_id text
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  item_row public.committee_transfer_inventory_items%ROWTYPE;
  section_row public.committee_transfer_sections%ROWTYPE;
  transfer_row public.committee_transfers%ROWTYPE;
  before_row jsonb;
  clean_title text;
  clean_source_id text;
  clean_source_version text;
  clean_reason text;
BEGIN
  PERFORM private.core_toolkit_write_begin(p_society_id, ARRAY['admin']::text[]);
  clean_title := private.core_toolkit_clean_text(
    p_safe_title,
    120,
    'the inventory item title',
    true
  );
  clean_source_id := private.core_toolkit_clean_text(
    p_source_id,
    100,
    'the source reference',
    false
  );
  clean_source_version := private.core_toolkit_clean_text(
    p_source_version,
    100,
    'the source version',
    false
  );
  clean_reason := private.core_toolkit_clean_text(
    p_omission_reason,
    500,
    'the unavailable reason',
    false
  );
  SELECT * INTO section_row
  FROM public.committee_transfer_sections
  WHERE society_id = p_society_id AND id = p_section_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Handover section not found.' USING ERRCODE = 'P0002';
  END IF;
  SELECT * INTO transfer_row
  FROM public.committee_transfers
  WHERE society_id = p_society_id AND id = section_row.transfer_id
  FOR UPDATE;
  IF transfer_row.status <> 'draft' THEN
    RAISE EXCEPTION 'Circulated handover items are read-only.' USING ERRCODE = '22023';
  END IF;
  IF jsonb_typeof(p_safe_summary) <> 'object' OR pg_column_size(p_safe_summary) > 16000 THEN
    RAISE EXCEPTION 'Enter a valid summary within 16 KB.' USING ERRCODE = '22023';
  END IF;
  IF p_source_kind NOT IN (
    'manual', 'billing', 'expense', 'meeting', 'meeting_action', 'document',
    'service_request', 'major_work', 'asset', 'vendor_contract', 'deposit',
    'claim', 'compliance', 'custody'
  ) THEN
    RAISE EXCEPTION 'Choose a valid source kind.' USING ERRCODE = '22023';
  END IF;
  IF (p_source_kind = 'manual') <> (clean_source_id IS NULL) THEN
    RAISE EXCEPTION 'Manual items cannot have a source; other items need one.'
      USING ERRCODE = '22023';
  END IF;
  IF p_availability NOT IN ('available', 'unavailable', 'restricted', 'omitted') THEN
    RAISE EXCEPTION 'Choose a valid availability.' USING ERRCODE = '22023';
  END IF;
  IF (p_availability = 'available') <> (clean_reason IS NULL) THEN
    RAISE EXCEPTION 'Explain every unavailable, restricted or omitted item.'
      USING ERRCODE = '22023';
  END IF;

  IF p_item_id IS NULL THEN
    SELECT * INTO item_row
    FROM public.committee_transfer_inventory_items
    WHERE society_id = p_society_id
      AND created_by = auth.uid()
      AND client_request_id = p_client_request_id;
    IF FOUND THEN
      IF item_row.section_id IS DISTINCT FROM p_section_id
        OR item_row.source_kind IS DISTINCT FROM p_source_kind
        OR item_row.source_id IS DISTINCT FROM clean_source_id
        OR item_row.safe_title IS DISTINCT FROM clean_title
        OR item_row.safe_summary IS DISTINCT FROM p_safe_summary
        OR item_row.source_version IS DISTINCT FROM clean_source_version
        OR item_row.availability IS DISTINCT FROM p_availability
        OR item_row.omission_reason IS DISTINCT FROM clean_reason
      THEN
        RAISE EXCEPTION 'This request was already used for a different item.'
          USING ERRCODE = '23P01';
      END IF;
      RETURN item_row.id;
    END IF;
    INSERT INTO public.committee_transfer_inventory_items (
      society_id,
      section_id,
      source_kind,
      source_id,
      safe_title,
      safe_summary,
      source_version,
      availability,
      omission_reason,
      client_request_id,
      created_by
    ) VALUES (
      p_society_id,
      p_section_id,
      p_source_kind,
      clean_source_id,
      clean_title,
      p_safe_summary,
      clean_source_version,
      p_availability,
      clean_reason,
      p_client_request_id,
      auth.uid()
    )
    RETURNING * INTO item_row;
  ELSE
    SELECT * INTO item_row
    FROM public.committee_transfer_inventory_items
    WHERE society_id = p_society_id AND id = p_item_id
    FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Inventory item not found.' USING ERRCODE = 'P0002';
    END IF;
    IF p_expected_version IS NULL OR item_row.version <> p_expected_version THEN
      RAISE EXCEPTION 'Inventory item changed.' USING ERRCODE = '40001';
    END IF;
    before_row := to_jsonb(item_row);
    UPDATE public.committee_transfer_inventory_items
    SET
      section_id = p_section_id,
      source_kind = p_source_kind,
      source_id = clean_source_id,
      safe_title = clean_title,
      safe_summary = p_safe_summary,
      source_version = clean_source_version,
      availability = p_availability,
      omission_reason = clean_reason,
      version = item_row.version + 1,
      updated_by = auth.uid()
    WHERE society_id = p_society_id AND id = p_item_id
    RETURNING * INTO item_row;
  END IF;

  UPDATE public.committee_transfers
  SET
    inventory_version = transfer_row.inventory_version + 1,
    inventory_prepared_at = NULL,
    inventory_prepared_by = NULL,
    version = transfer_row.version + 1,
    updated_by = auth.uid()
  WHERE society_id = p_society_id AND id = transfer_row.id;
  INSERT INTO public.committee_transfer_revisions (
    society_id,
    transfer_id,
    action,
    entity_type,
    entity_id,
    before,
    after,
    changed_by,
    request_id
  ) VALUES (
    p_society_id,
    transfer_row.id,
    'inventory_saved',
    'inventory_item',
    item_row.id::text,
    before_row,
    to_jsonb(item_row),
    auth.uid(),
    p_request_id
  );
  RETURN item_row.id;
END;
$$;

CREATE FUNCTION public.committee_transfer_inventory_prepare(
  p_society_id uuid,
  p_transfer_id uuid,
  p_expected_version integer,
  p_request_id text
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  transfer_row public.committee_transfers%ROWTYPE;
  missing_count integer;
  restricted_count integer;
  available_count integer;
BEGIN
  PERFORM private.core_toolkit_write_begin(p_society_id, ARRAY['admin']::text[]);
  SELECT * INTO transfer_row
  FROM public.committee_transfers
  WHERE society_id = p_society_id AND id = p_transfer_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Handover not found.' USING ERRCODE = 'P0002';
  END IF;
  IF p_expected_version IS NULL OR transfer_row.version <> p_expected_version THEN
    RAISE EXCEPTION 'Handover changed.' USING ERRCODE = '40001';
  END IF;
  IF transfer_row.status <> 'draft' THEN
    RAISE EXCEPTION 'Only draft inventories can be prepared.' USING ERRCODE = '22023';
  END IF;
  SELECT
    count(*) FILTER (WHERE item.availability = 'available'),
    count(*) FILTER (WHERE item.availability = 'unavailable' OR item.availability = 'restricted'),
    count(*) FILTER (WHERE item.availability = 'omitted')
  INTO available_count, missing_count, restricted_count
  FROM public.committee_transfer_inventory_items AS item
  JOIN public.committee_transfer_sections AS section
    ON section.society_id = item.society_id
    AND section.id = item.section_id
  WHERE section.society_id = p_society_id
    AND section.transfer_id = transfer_row.id;

  UPDATE public.committee_transfers
  SET
    inventory_prepared_at = clock_timestamp(),
    inventory_prepared_by = auth.uid(),
    version = transfer_row.version + 1,
    updated_by = auth.uid()
  WHERE society_id = p_society_id AND id = transfer_row.id
  RETURNING * INTO transfer_row;
  INSERT INTO public.committee_transfer_revisions (
    society_id,
    transfer_id,
    action,
    entity_type,
    entity_id,
    before,
    after,
    changed_by,
    request_id
  ) VALUES (
    p_society_id,
    transfer_row.id,
    'inventory_prepared',
    'transfer',
    transfer_row.id::text,
    NULL,
    jsonb_build_object(
      'inventory_version', transfer_row.inventory_version,
      'prepared_at', transfer_row.inventory_prepared_at
    ),
    auth.uid(),
    p_request_id
  );
  RETURN jsonb_build_object(
    'id', transfer_row.id,
    'version', transfer_row.version,
    'inventory_version', transfer_row.inventory_version,
    'prepared_at', transfer_row.inventory_prepared_at,
    'available_count', available_count,
    'unavailable_count', missing_count,
    'omitted_count', restricted_count
  );
END;
$$;

CREATE FUNCTION public.committee_transfer_get(
  p_society_id uuid,
  p_transfer_id uuid
) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM private.core_toolkit_authorize(
    p_society_id,
    ARRAY['admin', 'committee']::text[],
    false
  );
  IF NOT private.committee_transfer_can_read(p_society_id, p_transfer_id) THEN
    RAISE EXCEPTION 'Handover not found.' USING ERRCODE = 'P0002';
  END IF;
  RETURN (
    SELECT jsonb_build_object(
      'id', transfer.id,
      'term_id', transfer.term_id,
      'title', transfer.title,
      'cutoff_on', transfer.cutoff_on,
      'status', transfer.status,
      'inventory_version', transfer.inventory_version,
      'inventory_prepared_at', transfer.inventory_prepared_at,
      'version', transfer.version,
      'can_manage', private.has_role(p_society_id, ARRAY['admin']::text[]),
      'parties', COALESCE((
        SELECT jsonb_agg(
          jsonb_build_object(
            'id', party.id,
            'appointment_id', party.appointment_id,
            'membership_id', party.membership_id,
            'party_role', party.party_role,
            'member_name', party.member_name,
            'post_name', party.post_name,
            'management_role', party.management_role,
            'access_confirmed_at', party.access_confirmed_at,
            'acknowledged_at', party.acknowledged_at,
            'is_current_user', EXISTS (
              SELECT 1
              FROM public.memberships AS current_membership
              WHERE current_membership.society_id = party.society_id
                AND current_membership.id = party.membership_id
                AND current_membership.user_id = auth.uid()
                AND current_membership.status = 'active'
            )
          ) ORDER BY party.party_role, party.post_name, party.member_name
        )
        FROM public.committee_transfer_parties AS party
        WHERE party.society_id = transfer.society_id
          AND party.transfer_id = transfer.id
      ), '[]'::jsonb),
      'sections', COALESCE((
        SELECT jsonb_agg(
          jsonb_build_object(
            'id', section.id,
            'section_key', section.section_key,
            'title', section.title,
            'responsible_membership_id', section.responsible_membership_id,
            'responsible_name', responsible_profile.full_name,
            'safe_summary', section.safe_summary,
            'state', section.state,
            'version', section.version,
            'items', COALESCE((
              SELECT jsonb_agg(
                jsonb_build_object(
                  'id', item.id,
                  'source_kind', item.source_kind,
                  'source_id', item.source_id,
                  'safe_title', item.safe_title,
                  'safe_summary', item.safe_summary,
                  'source_version', item.source_version,
                  'availability', item.availability,
                  'omission_reason', item.omission_reason,
                  'version', item.version
                ) ORDER BY item.source_kind, item.safe_title, item.id
              )
              FROM public.committee_transfer_inventory_items AS item
              WHERE item.society_id = section.society_id
                AND item.section_id = section.id
            ), '[]'::jsonb)
          ) ORDER BY section.section_key
        )
        FROM public.committee_transfer_sections AS section
        LEFT JOIN public.memberships AS responsible
          ON responsible.society_id = section.society_id
          AND responsible.id = section.responsible_membership_id
        LEFT JOIN public.profiles AS responsible_profile
          ON responsible_profile.id = responsible.user_id
        WHERE section.society_id = transfer.society_id
          AND section.transfer_id = transfer.id
          AND private.committee_transfer_section_can_read(
            section.society_id,
            section.transfer_id,
            section.id,
            section.responsible_membership_id
          )
      ), '[]'::jsonb)
      ,
      'replies', COALESCE((
        SELECT jsonb_agg(
          jsonb_build_object(
            'id', reply.id,
            'section_id', reply.section_id,
            'party_id', reply.party_id,
            'section_version', reply.section_version,
            'decision', reply.decision,
            'note', reply.note,
            'replied_at', reply.replied_at
          ) ORDER BY reply.replied_at, reply.id
        )
        FROM public.committee_transfer_replies AS reply
        JOIN public.committee_transfer_sections AS reply_section
          ON reply_section.society_id = reply.society_id
          AND reply_section.id = reply.section_id
        WHERE reply.society_id = transfer.society_id
          AND reply.transfer_id = transfer.id
          AND private.committee_transfer_section_can_read(
            reply_section.society_id,
            reply_section.transfer_id,
            reply_section.id,
            reply_section.responsible_membership_id
          )
      ), '[]'::jsonb),
      'gaps', COALESCE((
        SELECT jsonb_agg(
          jsonb_build_object(
            'id', gap.id,
            'section_id', gap.section_id,
            'owner_membership_id', gap.owner_membership_id,
            'reason', gap.reason,
            'due_on', gap.due_on,
            'status', gap.status,
            'resolution_kind', gap.resolution_kind,
            'resolution_note', gap.resolution_note,
            'resolved_at', gap.resolved_at,
            'version', gap.version
          ) ORDER BY gap.created_at, gap.id
        )
        FROM public.committee_transfer_gaps AS gap
        JOIN public.committee_transfer_sections AS gap_section
          ON gap_section.society_id = gap.society_id
          AND gap_section.id = gap.section_id
        WHERE gap.society_id = transfer.society_id
          AND gap.transfer_id = transfer.id
          AND private.committee_transfer_section_can_read(
            gap_section.society_id,
            gap_section.transfer_id,
            gap_section.id,
            gap_section.responsible_membership_id
          )
      ), '[]'::jsonb)
    )
    FROM public.committee_transfers AS transfer
    WHERE transfer.society_id = p_society_id
      AND transfer.id = p_transfer_id
  );
END;
$$;

REVOKE ALL ON FUNCTION public.committee_transfer_open(
  uuid, uuid, text, date, jsonb, uuid, text
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.committee_transfer_open(
  uuid, uuid, text, date, jsonb, uuid, text
) TO authenticated;
REVOKE ALL ON FUNCTION public.committee_transfer_section_save(
  uuid, uuid, uuid, jsonb, integer, text
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.committee_transfer_section_save(
  uuid, uuid, uuid, jsonb, integer, text
) TO authenticated;
REVOKE ALL ON FUNCTION public.committee_transfer_item_save(
  uuid, uuid, uuid, text, text, text, jsonb, text, text, text, integer, uuid, text
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.committee_transfer_item_save(
  uuid, uuid, uuid, text, text, text, jsonb, text, text, text, integer, uuid, text
) TO authenticated;
REVOKE ALL ON FUNCTION public.committee_transfer_inventory_prepare(
  uuid, uuid, integer, text
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.committee_transfer_inventory_prepare(
  uuid, uuid, integer, text
) TO authenticated;
REVOKE ALL ON FUNCTION public.committee_transfer_get(uuid, uuid)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.committee_transfer_get(uuid, uuid)
  TO authenticated;
