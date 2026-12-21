-- Add the permanent committee term and dated post assignment register.

CREATE TABLE public.committee_terms (
  id uuid PRIMARY KEY DEFAULT extensions.gen_random_uuid(),
  society_id uuid NOT NULL REFERENCES public.societies (id) ON DELETE RESTRICT,
  title text NOT NULL
    CHECK (title = btrim(title) AND char_length(title) BETWEEN 1 AND 120),
  starts_on date NOT NULL,
  ends_on date
    CHECK (ends_on IS NULL OR ends_on >= starts_on),
  status text NOT NULL
    CHECK (status IN ('planned', 'active', 'closed')),
  authority_kind text NOT NULL
    CHECK (
      authority_kind IN (
        'declared_election',
        'published_decision',
        'dated_record',
        'society_named'
      )
    ),
  authority_reference text NOT NULL
    CHECK (
      authority_reference = btrim(authority_reference)
      AND char_length(authority_reference) BETWEEN 1 AND 500
    ),
  note text
    CHECK (
      note IS NULL
      OR (note = btrim(note) AND char_length(note) BETWEEN 1 AND 1000)
    ),
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  client_request_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  created_by uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_by uuid REFERENCES public.profiles (id) ON DELETE RESTRICT,
  UNIQUE (society_id, id),
  UNIQUE (society_id, created_by, client_request_id)
);

CREATE INDEX committee_terms_society_dates_idx
  ON public.committee_terms (society_id, starts_on, ends_on, status);

CREATE TABLE public.committee_appointments (
  id uuid PRIMARY KEY DEFAULT extensions.gen_random_uuid(),
  society_id uuid NOT NULL,
  term_id uuid NOT NULL,
  post_name text NOT NULL
    CHECK (
      post_name = btrim(post_name)
      AND char_length(post_name) BETWEEN 1 AND 80
    ),
  holder_membership_id uuid,
  management_role text NOT NULL
    CHECK (management_role IN ('admin', 'committee')),
  state text NOT NULL
    CHECK (
      state IN (
        'planned',
        'active',
        'acting',
        'outgoing',
        'continuing',
        'ended',
        'vacant'
      )
    ),
  authority_kind text NOT NULL
    CHECK (
      authority_kind IN (
        'term',
        'election',
        're_elected',
        'mid_term',
        'acting',
        'replacement',
        'swap',
        'vacancy'
      )
    ),
  authority_reference text NOT NULL
    CHECK (
      authority_reference = btrim(authority_reference)
      AND char_length(authority_reference) BETWEEN 1 AND 500
    ),
  starts_on date NOT NULL,
  ends_on date
    CHECK (ends_on IS NULL OR ends_on >= starts_on),
  overlap_review_on date
    CHECK (overlap_review_on IS NULL OR overlap_review_on >= starts_on),
  access_confirmed_at timestamptz,
  access_confirmed_by uuid REFERENCES public.profiles (id) ON DELETE RESTRICT,
  note text
    CHECK (
      note IS NULL
      OR (note = btrim(note) AND char_length(note) BETWEEN 1 AND 1000)
    ),
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  client_request_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  created_by uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_by uuid REFERENCES public.profiles (id) ON DELETE RESTRICT,
  CONSTRAINT committee_appointments_term_fkey
    FOREIGN KEY (society_id, term_id)
    REFERENCES public.committee_terms (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT committee_appointments_holder_fkey
    FOREIGN KEY (society_id, holder_membership_id)
    REFERENCES public.memberships (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT committee_appointments_holder_state_check
    CHECK (
      (state = 'vacant' AND holder_membership_id IS NULL)
      OR (state <> 'vacant' AND holder_membership_id IS NOT NULL)
    ),
  CONSTRAINT committee_appointments_review_check
    CHECK (
      (state = 'outgoing' AND overlap_review_on IS NOT NULL)
      OR state <> 'outgoing'
    ),
  CONSTRAINT committee_appointments_access_check
    CHECK ((access_confirmed_at IS NULL) = (access_confirmed_by IS NULL)),
  UNIQUE (society_id, id),
  UNIQUE (society_id, created_by, client_request_id)
);

CREATE INDEX committee_appointments_society_term_idx
  ON public.committee_appointments (society_id, term_id, post_name, state);
CREATE INDEX committee_appointments_holder_idx
  ON public.committee_appointments (
    society_id,
    holder_membership_id,
    state,
    starts_on,
    ends_on
  );
CREATE INDEX committee_appointments_review_idx
  ON public.committee_appointments (
    society_id,
    overlap_review_on,
    state
  )
  WHERE state = 'outgoing' AND overlap_review_on IS NOT NULL;

CREATE TABLE public.committee_appointment_events (
  id uuid PRIMARY KEY DEFAULT extensions.gen_random_uuid(),
  society_id uuid NOT NULL,
  appointment_id uuid NOT NULL,
  action text NOT NULL
    CHECK (
      action IN (
        'created',
        'updated',
        'made_vacant',
        'replaced',
        'ended',
        'access_confirmed'
      )
    ),
  before jsonb,
  after jsonb NOT NULL,
  changed_by uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  changed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  request_id text NOT NULL
    CHECK (request_id = btrim(request_id) AND char_length(request_id) BETWEEN 1 AND 100),
  CONSTRAINT committee_appointment_events_appointment_fkey
    FOREIGN KEY (society_id, appointment_id)
    REFERENCES public.committee_appointments (society_id, id) ON DELETE RESTRICT,
  UNIQUE (society_id, id)
);

CREATE INDEX committee_appointment_events_lookup_idx
  ON public.committee_appointment_events (
    society_id,
    appointment_id,
    changed_at DESC
  );

ALTER TABLE public.committee_terms ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.committee_appointments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.committee_appointment_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE
  public.committee_terms,
  public.committee_appointments,
  public.committee_appointment_events
FROM PUBLIC, anon, authenticated, service_role;
CREATE POLICY committee_terms_no_direct_access
  ON public.committee_terms FOR ALL TO authenticated
  USING (false) WITH CHECK (false);
CREATE POLICY committee_appointments_no_direct_access
  ON public.committee_appointments FOR ALL TO authenticated
  USING (false) WITH CHECK (false);
CREATE POLICY committee_appointment_events_no_direct_access
  ON public.committee_appointment_events FOR ALL TO authenticated
  USING (false) WITH CHECK (false);

CREATE TRIGGER committee_terms_set_updated_at
  BEFORE UPDATE ON public.committee_terms
  FOR EACH ROW EXECUTE FUNCTION private.set_updated_at_and_actor();
CREATE TRIGGER committee_terms_no_delete
  BEFORE DELETE ON public.committee_terms
  FOR EACH ROW EXECUTE FUNCTION private.reject_append_only_mutation();
CREATE TRIGGER committee_terms_no_truncate
  BEFORE TRUNCATE ON public.committee_terms
  FOR EACH STATEMENT EXECUTE FUNCTION private.reject_append_only_mutation();
CREATE TRIGGER committee_appointments_set_updated_at
  BEFORE UPDATE ON public.committee_appointments
  FOR EACH ROW EXECUTE FUNCTION private.set_updated_at_and_actor();
CREATE TRIGGER committee_appointments_no_delete
  BEFORE DELETE ON public.committee_appointments
  FOR EACH ROW EXECUTE FUNCTION private.reject_append_only_mutation();
CREATE TRIGGER committee_appointments_no_truncate
  BEFORE TRUNCATE ON public.committee_appointments
  FOR EACH STATEMENT EXECUTE FUNCTION private.reject_append_only_mutation();
CREATE TRIGGER committee_appointment_events_append_only
  BEFORE UPDATE OR DELETE ON public.committee_appointment_events
  FOR EACH ROW EXECUTE FUNCTION private.reject_append_only_mutation();
CREATE TRIGGER committee_appointment_events_no_truncate
  BEFORE TRUNCATE ON public.committee_appointment_events
  FOR EACH STATEMENT EXECUTE FUNCTION private.reject_append_only_mutation();

CREATE FUNCTION private.committee_appointment_snapshot(
  p_appointment public.committee_appointments
) RETURNS jsonb
LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT jsonb_build_object(
    'id', p_appointment.id,
    'term_id', p_appointment.term_id,
    'post_name', p_appointment.post_name,
    'holder_membership_id', p_appointment.holder_membership_id,
    'management_role', p_appointment.management_role,
    'state', p_appointment.state,
    'authority_kind', p_appointment.authority_kind,
    'authority_reference', p_appointment.authority_reference,
    'starts_on', p_appointment.starts_on,
    'ends_on', p_appointment.ends_on,
    'overlap_review_on', p_appointment.overlap_review_on,
    'access_confirmed_at', p_appointment.access_confirmed_at,
    'note', p_appointment.note,
    'version', p_appointment.version
  );
$$;

CREATE FUNCTION private.committee_term_overlaps(
  p_society_id uuid,
  p_term_id uuid,
  p_starts_on date,
  p_ends_on date
) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.committee_terms AS term
    WHERE term.society_id = p_society_id
      AND term.id IS DISTINCT FROM p_term_id
      AND term.starts_on <= COALESCE(p_ends_on, 'infinity'::date)
      AND COALESCE(term.ends_on, 'infinity'::date) >= p_starts_on
  )
$$;

CREATE FUNCTION private.committee_post_conflicts(
  p_society_id uuid,
  p_appointment_id uuid,
  p_term_id uuid,
  p_post_name text,
  p_state text
) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT p_state IN ('active', 'acting', 'continuing', 'vacant')
    AND EXISTS (
      SELECT 1
      FROM public.committee_appointments AS appointment
      WHERE appointment.society_id = p_society_id
        AND appointment.term_id = p_term_id
        AND lower(appointment.post_name) = lower(p_post_name)
        AND appointment.id IS DISTINCT FROM p_appointment_id
        AND appointment.state IN ('active', 'acting', 'continuing', 'vacant')
    )
$$;

CREATE FUNCTION public.committee_term_save(
  p_society_id uuid,
  p_term_id uuid,
  p_title text,
  p_starts_on date,
  p_ends_on date,
  p_status text,
  p_authority_kind text,
  p_authority_reference text,
  p_note text,
  p_expected_version integer,
  p_client_request_id uuid,
  p_request_id text
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  clean_title text;
  clean_authority text;
  clean_note text;
  term_row public.committee_terms%ROWTYPE;
  before_term jsonb;
BEGIN
  PERFORM private.core_toolkit_write_begin(p_society_id, ARRAY['admin']::text[]);
  clean_title := private.core_toolkit_clean_text(
    p_title,
    120,
    'the term name',
    true
  );
  clean_authority := private.core_toolkit_clean_text(
    p_authority_reference,
    500,
    'the authority reference',
    true
  );
  clean_note := private.core_toolkit_clean_text(
    p_note,
    1000,
    'the note',
    false
  );

  IF p_starts_on IS NULL OR (p_ends_on IS NOT NULL AND p_ends_on < p_starts_on) THEN
    RAISE EXCEPTION 'Enter a valid term date.' USING ERRCODE = '22023';
  END IF;
  IF p_status NOT IN ('planned', 'active', 'closed') THEN
    RAISE EXCEPTION 'Choose a valid term status.' USING ERRCODE = '22023';
  END IF;
  IF p_authority_kind NOT IN (
    'declared_election',
    'published_decision',
    'dated_record',
    'society_named'
  ) THEN
    RAISE EXCEPTION 'Choose valid authority evidence.' USING ERRCODE = '22023';
  END IF;
  IF p_term_id IS NULL THEN
    SELECT * INTO term_row
    FROM public.committee_terms
    WHERE society_id = p_society_id
      AND created_by = auth.uid()
      AND client_request_id = p_client_request_id;
    IF FOUND THEN
      IF term_row.title IS DISTINCT FROM clean_title
        OR term_row.starts_on IS DISTINCT FROM p_starts_on
        OR term_row.ends_on IS DISTINCT FROM p_ends_on
        OR term_row.status IS DISTINCT FROM p_status
        OR term_row.authority_kind IS DISTINCT FROM p_authority_kind
        OR term_row.authority_reference IS DISTINCT FROM clean_authority
        OR term_row.note IS DISTINCT FROM clean_note
      THEN
        RAISE EXCEPTION 'This request was already used for different details.'
          USING ERRCODE = '23P01';
      END IF;
      RETURN term_row.id;
    END IF;
  END IF;
  IF private.committee_term_overlaps(
    p_society_id,
    p_term_id,
    p_starts_on,
    p_ends_on
  ) THEN
    RAISE EXCEPTION 'This term overlaps another committee term.' USING ERRCODE = '23P01';
  END IF;

  IF p_term_id IS NULL THEN
    INSERT INTO public.committee_terms (
      society_id,
      title,
      starts_on,
      ends_on,
      status,
      authority_kind,
      authority_reference,
      note,
      client_request_id,
      created_by
    ) VALUES (
      p_society_id,
      clean_title,
      p_starts_on,
      p_ends_on,
      p_status,
      p_authority_kind,
      clean_authority,
      clean_note,
      p_client_request_id,
      auth.uid()
    )
    RETURNING * INTO term_row;
  ELSE
    SELECT * INTO term_row
    FROM public.committee_terms
    WHERE society_id = p_society_id AND id = p_term_id
    FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Committee term not found.' USING ERRCODE = 'P0002';
    END IF;
    IF p_expected_version IS NULL OR term_row.version <> p_expected_version THEN
      RAISE EXCEPTION 'Committee term changed.' USING ERRCODE = '40001';
    END IF;
    before_term := to_jsonb(term_row);
    UPDATE public.committee_terms
    SET
      title = clean_title,
      starts_on = p_starts_on,
      ends_on = p_ends_on,
      status = p_status,
      authority_kind = p_authority_kind,
      authority_reference = clean_authority,
      note = clean_note,
      version = term_row.version + 1,
      updated_by = auth.uid()
    WHERE society_id = p_society_id AND id = term_row.id
    RETURNING * INTO term_row;
  END IF;

  PERFORM private.core_toolkit_audit(
    p_society_id,
    'committee_term_save',
    'committee_term',
    term_row.id::text,
    before_term,
    to_jsonb(term_row),
    p_request_id
  );
  RETURN term_row.id;
END;
$$;

CREATE FUNCTION public.committee_appointment_save(
  p_society_id uuid,
  p_appointment_id uuid,
  p_term_id uuid,
  p_post_name text,
  p_holder_membership_id uuid,
  p_management_role text,
  p_state text,
  p_authority_kind text,
  p_authority_reference text,
  p_starts_on date,
  p_ends_on date,
  p_overlap_review_on date,
  p_note text,
  p_expected_version integer,
  p_client_request_id uuid,
  p_request_id text
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  clean_post text;
  clean_authority text;
  clean_note text;
  appointment_row public.committee_appointments%ROWTYPE;
  before_row jsonb;
  event_action text := 'updated';
BEGIN
  PERFORM private.core_toolkit_write_begin(p_society_id, ARRAY['admin']::text[]);
  clean_post := private.core_toolkit_clean_text(
    p_post_name,
    80,
    'the post name',
    true
  );
  clean_authority := private.core_toolkit_clean_text(
    p_authority_reference,
    500,
    'the appointment authority',
    true
  );
  clean_note := private.core_toolkit_clean_text(
    p_note,
    1000,
    'the note',
    false
  );

  IF NOT EXISTS (
    SELECT 1 FROM public.committee_terms
    WHERE society_id = p_society_id AND id = p_term_id
  ) THEN
    RAISE EXCEPTION 'Committee term not found.' USING ERRCODE = 'P0002';
  END IF;
  IF p_management_role NOT IN ('admin', 'committee') THEN
    RAISE EXCEPTION 'Choose an existing management role.' USING ERRCODE = '22023';
  END IF;
  IF p_state NOT IN (
    'planned',
    'active',
    'acting',
    'outgoing',
    'continuing',
    'ended',
    'vacant'
  ) THEN
    RAISE EXCEPTION 'Choose a valid appointment state.' USING ERRCODE = '22023';
  END IF;
  IF p_authority_kind NOT IN (
    'term', 'election', 're_elected', 'mid_term', 'acting', 'replacement',
    'swap', 'vacancy'
  ) THEN
    RAISE EXCEPTION 'Choose valid appointment authority.' USING ERRCODE = '22023';
  END IF;
  IF p_starts_on IS NULL OR (p_ends_on IS NOT NULL AND p_ends_on < p_starts_on) THEN
    RAISE EXCEPTION 'Enter a valid appointment date.' USING ERRCODE = '22023';
  END IF;
  IF p_state = 'vacant' AND p_holder_membership_id IS NOT NULL THEN
    RAISE EXCEPTION 'A vacant post cannot have a holder.' USING ERRCODE = '22023';
  END IF;
  IF p_state <> 'vacant' AND p_holder_membership_id IS NULL THEN
    RAISE EXCEPTION 'Choose the post holder.' USING ERRCODE = '22023';
  END IF;
  IF p_state = 'outgoing' AND (
    p_overlap_review_on IS NULL OR p_overlap_review_on < p_starts_on
  ) THEN
    RAISE EXCEPTION 'Enter the outgoing access review date.' USING ERRCODE = '22023';
  END IF;
  IF p_holder_membership_id IS NOT NULL AND NOT EXISTS (
    SELECT 1
    FROM public.memberships
    WHERE society_id = p_society_id
      AND id = p_holder_membership_id
      AND status = 'active'
  ) THEN
    RAISE EXCEPTION 'Choose an active society member.' USING ERRCODE = '22023';
  END IF;
  IF p_appointment_id IS NULL THEN
    SELECT * INTO appointment_row
    FROM public.committee_appointments
    WHERE society_id = p_society_id
      AND created_by = auth.uid()
      AND client_request_id = p_client_request_id;
    IF FOUND THEN
      IF appointment_row.term_id IS DISTINCT FROM p_term_id
        OR appointment_row.post_name IS DISTINCT FROM clean_post
        OR appointment_row.holder_membership_id IS DISTINCT FROM p_holder_membership_id
        OR appointment_row.management_role IS DISTINCT FROM p_management_role
        OR appointment_row.state IS DISTINCT FROM p_state
        OR appointment_row.authority_kind IS DISTINCT FROM p_authority_kind
        OR appointment_row.authority_reference IS DISTINCT FROM clean_authority
        OR appointment_row.starts_on IS DISTINCT FROM p_starts_on
        OR appointment_row.ends_on IS DISTINCT FROM p_ends_on
        OR appointment_row.overlap_review_on IS DISTINCT FROM p_overlap_review_on
        OR appointment_row.note IS DISTINCT FROM clean_note
      THEN
        RAISE EXCEPTION 'This request was already used for different details.'
          USING ERRCODE = '23P01';
      END IF;
      RETURN appointment_row.id;
    END IF;
  END IF;
  IF private.committee_post_conflicts(
    p_society_id,
    p_appointment_id,
    p_term_id,
    clean_post,
    p_state
  ) THEN
    RAISE EXCEPTION 'This post already has a current appointment.' USING ERRCODE = '23P01';
  END IF;

  IF p_appointment_id IS NULL THEN
    event_action := 'created';
    INSERT INTO public.committee_appointments (
      society_id,
      term_id,
      post_name,
      holder_membership_id,
      management_role,
      state,
      authority_kind,
      authority_reference,
      starts_on,
      ends_on,
      overlap_review_on,
      note,
      client_request_id,
      created_by
    ) VALUES (
      p_society_id,
      p_term_id,
      clean_post,
      p_holder_membership_id,
      p_management_role,
      p_state,
      p_authority_kind,
      clean_authority,
      p_starts_on,
      p_ends_on,
      p_overlap_review_on,
      clean_note,
      p_client_request_id,
      auth.uid()
    )
    RETURNING * INTO appointment_row;
  ELSE
    SELECT * INTO appointment_row
    FROM public.committee_appointments
    WHERE society_id = p_society_id AND id = p_appointment_id
    FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Committee appointment not found.' USING ERRCODE = 'P0002';
    END IF;
    IF p_expected_version IS NULL OR appointment_row.version <> p_expected_version THEN
      RAISE EXCEPTION 'Committee appointment changed.' USING ERRCODE = '40001';
    END IF;
    before_row := private.committee_appointment_snapshot(appointment_row);
    event_action := CASE
      WHEN p_state = 'vacant' AND appointment_row.state <> 'vacant'
        THEN 'made_vacant'
      WHEN p_state = 'ended' AND appointment_row.state <> 'ended'
        THEN 'ended'
      WHEN p_holder_membership_id IS DISTINCT FROM appointment_row.holder_membership_id
        THEN 'replaced'
      ELSE 'updated'
    END;
    UPDATE public.committee_appointments
    SET
      term_id = p_term_id,
      post_name = clean_post,
      holder_membership_id = p_holder_membership_id,
      management_role = p_management_role,
      state = p_state,
      authority_kind = p_authority_kind,
      authority_reference = clean_authority,
      starts_on = p_starts_on,
      ends_on = p_ends_on,
      overlap_review_on = CASE
        WHEN p_state = 'outgoing' THEN p_overlap_review_on
        ELSE NULL
      END,
      note = clean_note,
      version = appointment_row.version + 1,
      updated_by = auth.uid()
    WHERE society_id = p_society_id AND id = appointment_row.id
    RETURNING * INTO appointment_row;
  END IF;

  INSERT INTO public.committee_appointment_events (
    society_id,
    appointment_id,
    action,
    before,
    after,
    changed_by,
    request_id
  ) VALUES (
    p_society_id,
    appointment_row.id,
    event_action,
    before_row,
    private.committee_appointment_snapshot(appointment_row),
    auth.uid(),
    p_request_id
  );
  PERFORM private.core_toolkit_audit(
    p_society_id,
    'committee_appointment_save',
    'committee_appointment',
    appointment_row.id::text,
    before_row,
    private.committee_appointment_snapshot(appointment_row),
    p_request_id
  );
  RETURN appointment_row.id;
END;
$$;

CREATE FUNCTION public.committee_register_get(p_society_id uuid)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  is_admin boolean;
BEGIN
  PERFORM private.core_toolkit_authorize(
    p_society_id,
    ARRAY['admin', 'committee']::text[],
    false
  );
  SELECT private.has_role(p_society_id, ARRAY['admin']::text[]) INTO is_admin;
  RETURN jsonb_build_object(
    'can_manage', is_admin,
    'terms', COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object(
          'id', term.id,
          'title', term.title,
          'starts_on', term.starts_on,
          'ends_on', term.ends_on,
          'status', term.status,
          'authority_kind', term.authority_kind,
          'authority_reference', term.authority_reference,
          'note', term.note,
          'version', term.version,
          'created_at', term.created_at,
          'updated_at', term.updated_at,
          'appointments', COALESCE((
            SELECT jsonb_agg(
              jsonb_build_object(
                'id', appointment.id,
                'term_id', appointment.term_id,
                'post_name', appointment.post_name,
                'holder_membership_id', appointment.holder_membership_id,
                'holder_name', profile.full_name,
                'management_role', appointment.management_role,
                'state', appointment.state,
                'authority_kind', appointment.authority_kind,
                'authority_reference', appointment.authority_reference,
                'starts_on', appointment.starts_on,
                'ends_on', appointment.ends_on,
                'overlap_review_on', appointment.overlap_review_on,
                'access_confirmed_at', appointment.access_confirmed_at,
                'note', appointment.note,
                'version', appointment.version,
                'updated_at', appointment.updated_at
              ) ORDER BY lower(appointment.post_name), appointment.starts_on, appointment.id
            )
            FROM public.committee_appointments AS appointment
            LEFT JOIN public.memberships AS membership
              ON membership.society_id = appointment.society_id
              AND membership.id = appointment.holder_membership_id
            LEFT JOIN public.profiles AS profile
              ON profile.id = membership.user_id
            WHERE appointment.society_id = term.society_id
              AND appointment.term_id = term.id
          ), '[]'::jsonb)
        ) ORDER BY term.starts_on DESC, term.id
      )
      FROM public.committee_terms AS term
      WHERE term.society_id = p_society_id
    ), '[]'::jsonb)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.committee_term_save(
  uuid, uuid, text, date, date, text, text, text, text, integer, uuid, text
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.committee_term_save(
  uuid, uuid, text, date, date, text, text, text, text, integer, uuid, text
) TO authenticated;
REVOKE ALL ON FUNCTION public.committee_appointment_save(
  uuid, uuid, uuid, text, uuid, text, text, text, text, date, date, date,
  text, integer, uuid, text
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.committee_appointment_save(
  uuid, uuid, uuid, text, uuid, text, text, text, text, date, date, date,
  text, integer, uuid, text
) TO authenticated;
REVOKE ALL ON FUNCTION public.committee_register_get(uuid)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.committee_register_get(uuid)
  TO authenticated;
