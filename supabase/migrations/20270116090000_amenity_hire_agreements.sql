-- Add dated venue organisers and versioned class/external-hire agreements.

ALTER TABLE public.amenities
  ADD COLUMN programme_guest_limit integer NOT NULL DEFAULT 0
    CHECK (programme_guest_limit BETWEEN 0 AND 10000);

CREATE TABLE public.amenity_organisers (
  id uuid PRIMARY KEY DEFAULT extensions.gen_random_uuid(),
  society_id uuid NOT NULL REFERENCES public.societies (id) ON DELETE RESTRICT,
  name text NOT NULL
    CHECK (name = btrim(name) AND char_length(name) BETWEEN 1 AND 120),
  organiser_kind text NOT NULL
    CHECK (organiser_kind IN ('resident', 'society', 'external')),
  contact_reference text
    CHECK (
      contact_reference IS NULL
      OR (
        contact_reference = btrim(contact_reference)
        AND char_length(contact_reference) <= 200
      )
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
CREATE UNIQUE INDEX amenity_organisers_name_idx
  ON public.amenity_organisers (society_id, lower(name));
CREATE INDEX amenity_organisers_created_by_idx ON public.amenity_organisers (created_by);
CREATE INDEX amenity_organisers_updated_by_idx ON public.amenity_organisers (updated_by);

CREATE TABLE public.amenity_hire_agreements (
  id uuid PRIMARY KEY DEFAULT extensions.gen_random_uuid(),
  society_id uuid NOT NULL,
  organiser_id uuid NOT NULL,
  title text NOT NULL
    CHECK (title = btrim(title) AND char_length(title) BETWEEN 1 AND 150),
  programme_kind text NOT NULL
    CHECK (programme_kind IN ('class', 'free_group', 'one_off_hire', 'recurring_hire')),
  starts_on date NOT NULL,
  ends_on date NOT NULL CHECK (ends_on >= starts_on),
  rate_basis text NOT NULL
    CHECK (rate_basis IN ('free', 'session', 'hourly', 'monthly', 'sales_percentage')),
  rate_paise bigint NOT NULL DEFAULT 0
    CHECK (rate_paise BETWEEN 0 AND 9007199254740991),
  sales_rate_bps integer
    CHECK (sales_rate_bps IS NULL OR sales_rate_bps BETWEEN 1 AND 10000),
  cancellation_fee_paise bigint NOT NULL DEFAULT 0
    CHECK (cancellation_fee_paise BETWEEN 0 AND 9007199254740991),
  monthly_mode text NOT NULL DEFAULT 'active_days'
    CHECK (monthly_mode IN ('active_days', 'full_month')),
  due_days integer NOT NULL DEFAULT 15 CHECK (due_days BETWEEN 1 AND 90),
  deposit_paise bigint NOT NULL DEFAULT 0
    CHECK (deposit_paise BETWEEN 0 AND 9007199254740991),
  terms text NOT NULL
    CHECK (terms = btrim(terms) AND char_length(terms) BETWEEN 3 AND 5000),
  status text NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft', 'active', 'suspended', 'closed')),
  suspended_at timestamptz,
  closed_at timestamptz,
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  client_request_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  created_by uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_by uuid REFERENCES public.profiles (id) ON DELETE RESTRICT,
  CONSTRAINT amenity_hire_agreements_organiser_fkey
    FOREIGN KEY (society_id, organiser_id)
    REFERENCES public.amenity_organisers (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT amenity_hire_agreements_rate_check CHECK (
    (rate_basis = 'free' AND rate_paise = 0 AND sales_rate_bps IS NULL)
    OR (rate_basis IN ('session', 'hourly', 'monthly')
      AND rate_paise > 0 AND sales_rate_bps IS NULL)
    OR (rate_basis = 'sales_percentage'
      AND rate_paise = 0 AND sales_rate_bps IS NOT NULL)
  ),
  CONSTRAINT amenity_hire_agreements_state_check CHECK (
    (status IN ('draft', 'active') AND suspended_at IS NULL AND closed_at IS NULL)
    OR (status = 'suspended' AND suspended_at IS NOT NULL AND closed_at IS NULL)
    OR (status = 'closed' AND closed_at IS NOT NULL)
  ),
  UNIQUE (society_id, id),
  UNIQUE (society_id, created_by, client_request_id)
);
CREATE INDEX amenity_hire_agreements_organiser_idx
  ON public.amenity_hire_agreements (society_id, organiser_id, status, starts_on);
CREATE INDEX amenity_hire_agreements_created_by_idx
  ON public.amenity_hire_agreements (created_by);
CREATE INDEX amenity_hire_agreements_updated_by_idx
  ON public.amenity_hire_agreements (updated_by);

ALTER TABLE public.amenity_organisers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.amenity_hire_agreements ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.amenity_organisers, public.amenity_hire_agreements
  FROM PUBLIC, anon, authenticated, service_role;
CREATE POLICY amenity_organisers_no_direct_access
  ON public.amenity_organisers FOR ALL TO authenticated
  USING (false) WITH CHECK (false);
CREATE POLICY amenity_hire_agreements_no_direct_access
  ON public.amenity_hire_agreements FOR ALL TO authenticated
  USING (false) WITH CHECK (false);
CREATE TRIGGER amenity_organisers_set_updated_at
  BEFORE UPDATE ON public.amenity_organisers
  FOR EACH ROW EXECUTE FUNCTION private.set_updated_at_and_actor();
CREATE TRIGGER amenity_organisers_no_delete
  BEFORE DELETE ON public.amenity_organisers
  FOR EACH ROW EXECUTE FUNCTION private.reject_append_only_mutation();
CREATE TRIGGER amenity_hire_agreements_set_updated_at
  BEFORE UPDATE ON public.amenity_hire_agreements
  FOR EACH ROW EXECUTE FUNCTION private.set_updated_at_and_actor();
CREATE TRIGGER amenity_hire_agreements_no_delete
  BEFORE DELETE ON public.amenity_hire_agreements
  FOR EACH ROW EXECUTE FUNCTION private.reject_append_only_mutation();

CREATE FUNCTION public.amenity_organiser_save(
  p_society_id uuid,
  p_organiser_id uuid,
  p_name text,
  p_kind text,
  p_contact_reference text,
  p_active boolean,
  p_expected_version integer,
  p_client_request_id uuid,
  p_request_id text
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  organiser public.amenity_organisers;
  result_id uuid;
BEGIN
  PERFORM private.amenity_authorize(p_society_id, true, true);
  SELECT * INTO organiser
  FROM public.amenity_organisers
  WHERE society_id = p_society_id AND id = p_organiser_id
  FOR UPDATE;
  IF p_organiser_id IS NULL THEN
    INSERT INTO public.amenity_organisers (
      society_id, name, organiser_kind, contact_reference, active,
      client_request_id, created_by, updated_by
    ) VALUES (
      p_society_id, btrim(p_name), p_kind,
      NULLIF(btrim(p_contact_reference), ''), p_active,
      p_client_request_id, auth.uid(), auth.uid()
    )
    ON CONFLICT (society_id, created_by, client_request_id) DO NOTHING
    RETURNING id INTO result_id;
    IF result_id IS NULL THEN
      SELECT id INTO result_id
      FROM public.amenity_organisers
      WHERE society_id = p_society_id
        AND created_by = auth.uid()
        AND client_request_id = p_client_request_id;
      RETURN result_id;
    END IF;
  ELSE
    IF NOT FOUND OR organiser.version IS DISTINCT FROM p_expected_version THEN
      RAISE EXCEPTION 'Organiser changed. Refresh and retry.' USING ERRCODE = '40001';
    END IF;
    UPDATE public.amenity_organisers
    SET
      name = btrim(p_name),
      organiser_kind = p_kind,
      contact_reference = NULLIF(btrim(p_contact_reference), ''),
      active = p_active,
      version = version + 1,
      updated_at = clock_timestamp(),
      updated_by = auth.uid()
    WHERE society_id = p_society_id AND id = p_organiser_id
    RETURNING id INTO result_id;
  END IF;
  INSERT INTO public.audit_logs (
    society_id, actor_id, actor_role, action, entity_type, entity_id,
    "after", request_id
  ) VALUES (
    p_society_id, auth.uid(), 'admin', 'amenity.organiser.save',
    'amenity_organiser', result_id::text,
    jsonb_build_object('kind', p_kind, 'active', p_active), p_request_id
  );
  RETURN result_id;
END;
$$;
REVOKE ALL ON FUNCTION public.amenity_organiser_save(
  uuid, uuid, text, text, text, boolean, integer, uuid, text
) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.amenity_organiser_save(
  uuid, uuid, text, text, text, boolean, integer, uuid, text
) TO authenticated;

CREATE FUNCTION public.amenity_hire_agreement_save(
  p_society_id uuid,
  p_agreement_id uuid,
  p_organiser_id uuid,
  p_title text,
  p_programme_kind text,
  p_starts_on date,
  p_ends_on date,
  p_rate_basis text,
  p_rate_paise bigint,
  p_sales_rate_bps integer,
  p_cancellation_fee_paise bigint,
  p_monthly_mode text,
  p_due_days integer,
  p_deposit_paise bigint,
  p_terms text,
  p_activate boolean,
  p_expected_version integer,
  p_client_request_id uuid,
  p_request_id text
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  agreement public.amenity_hire_agreements;
  result_id uuid;
BEGIN
  PERFORM private.amenity_authorize(p_society_id, true, true);
  IF NOT EXISTS (
    SELECT 1 FROM public.amenity_organisers
    WHERE society_id = p_society_id
      AND id = p_organiser_id AND active
  ) THEN
    RAISE EXCEPTION 'Choose an active organiser.' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO agreement
  FROM public.amenity_hire_agreements
  WHERE society_id = p_society_id AND id = p_agreement_id
  FOR UPDATE;
  IF p_agreement_id IS NULL THEN
    INSERT INTO public.amenity_hire_agreements (
      society_id, organiser_id, title, programme_kind, starts_on, ends_on,
      rate_basis, rate_paise, sales_rate_bps, cancellation_fee_paise,
      monthly_mode, due_days, deposit_paise, terms, status,
      client_request_id, created_by, updated_by
    ) VALUES (
      p_society_id, p_organiser_id, btrim(p_title), p_programme_kind,
      p_starts_on, p_ends_on, p_rate_basis, COALESCE(p_rate_paise, 0),
      p_sales_rate_bps, COALESCE(p_cancellation_fee_paise, 0),
      p_monthly_mode, p_due_days, COALESCE(p_deposit_paise, 0),
      btrim(p_terms), CASE WHEN p_activate THEN 'active' ELSE 'draft' END,
      p_client_request_id, auth.uid(), auth.uid()
    )
    ON CONFLICT (society_id, created_by, client_request_id) DO NOTHING
    RETURNING id INTO result_id;
    IF result_id IS NULL THEN
      SELECT id INTO result_id
      FROM public.amenity_hire_agreements
      WHERE society_id = p_society_id
        AND created_by = auth.uid()
        AND client_request_id = p_client_request_id;
      RETURN result_id;
    END IF;
  ELSE
    IF NOT FOUND OR agreement.version IS DISTINCT FROM p_expected_version
      OR agreement.status = 'closed'
    THEN
      RAISE EXCEPTION 'Agreement changed. Refresh and retry.' USING ERRCODE = '40001';
    END IF;
    UPDATE public.amenity_hire_agreements
    SET
      organiser_id = p_organiser_id,
      title = btrim(p_title),
      programme_kind = p_programme_kind,
      starts_on = p_starts_on,
      ends_on = p_ends_on,
      rate_basis = p_rate_basis,
      rate_paise = COALESCE(p_rate_paise, 0),
      sales_rate_bps = p_sales_rate_bps,
      cancellation_fee_paise = COALESCE(p_cancellation_fee_paise, 0),
      monthly_mode = p_monthly_mode,
      due_days = p_due_days,
      deposit_paise = COALESCE(p_deposit_paise, 0),
      terms = btrim(p_terms),
      status = CASE WHEN p_activate THEN 'active' ELSE status END,
      version = version + 1,
      updated_at = clock_timestamp(),
      updated_by = auth.uid()
    WHERE society_id = p_society_id AND id = p_agreement_id
    RETURNING id INTO result_id;
  END IF;
  INSERT INTO public.audit_logs (
    society_id, actor_id, actor_role, action, entity_type, entity_id,
    "after", request_id
  ) VALUES (
    p_society_id, auth.uid(), 'admin', 'amenity.hire_agreement.save',
    'amenity_hire_agreement', result_id::text,
    jsonb_build_object(
      'programme_kind', p_programme_kind,
      'rate_basis', p_rate_basis,
      'active', p_activate
    ),
    p_request_id
  );
  RETURN result_id;
END;
$$;
REVOKE ALL ON FUNCTION public.amenity_hire_agreement_save(
  uuid, uuid, uuid, text, text, date, date, text, bigint, integer,
  bigint, text, integer, bigint, text, boolean, integer, uuid, text
) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.amenity_hire_agreement_save(
  uuid, uuid, uuid, text, text, date, date, text, bigint, integer,
  bigint, text, integer, bigint, text, boolean, integer, uuid, text
) TO authenticated;
