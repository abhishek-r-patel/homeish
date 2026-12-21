-- Add private organiser sales declarations and immutable dated venue statement lines.

CREATE TABLE public.amenity_sales_declarations (
  id uuid PRIMARY KEY DEFAULT extensions.gen_random_uuid(),
  society_id uuid NOT NULL,
  agreement_id uuid NOT NULL,
  period_month date NOT NULL CHECK (extract(day FROM period_month) = 1),
  collected_sales_paise bigint NOT NULL
    CHECK (collected_sales_paise BETWEEN 0 AND 9007199254740991),
  eligible_refunds_paise bigint NOT NULL DEFAULT 0
    CHECK (eligible_refunds_paise BETWEEN 0 AND 9007199254740991),
  reference text NOT NULL
    CHECK (reference = btrim(reference) AND char_length(reference) BETWEEN 1 AND 200),
  status text NOT NULL DEFAULT 'submitted'
    CHECK (status IN ('submitted', 'confirmed', 'returned', 'superseded')),
  review_reason text
    CHECK (
      review_reason IS NULL
      OR (review_reason = btrim(review_reason) AND char_length(review_reason) BETWEEN 3 AND 500)
    ),
  reviewed_at timestamptz,
  reviewed_by uuid REFERENCES public.profiles (id) ON DELETE RESTRICT,
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  client_request_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  created_by uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_by uuid REFERENCES public.profiles (id) ON DELETE RESTRICT,
  CONSTRAINT amenity_sales_declarations_agreement_fkey
    FOREIGN KEY (society_id, agreement_id)
    REFERENCES public.amenity_hire_agreements (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT amenity_sales_declarations_refunds_check
    CHECK (eligible_refunds_paise <= collected_sales_paise),
  CONSTRAINT amenity_sales_declarations_state_check CHECK (
    (status = 'submitted' AND reviewed_at IS NULL AND reviewed_by IS NULL)
    OR (status IN ('confirmed', 'returned', 'superseded')
      AND reviewed_at IS NOT NULL AND reviewed_by IS NOT NULL)
  ),
  UNIQUE (society_id, id),
  UNIQUE (society_id, created_by, client_request_id)
);
CREATE UNIQUE INDEX amenity_sales_declarations_active_month_idx
  ON public.amenity_sales_declarations (
    society_id, agreement_id, period_month
  )
  WHERE status IN ('submitted', 'confirmed');
CREATE INDEX amenity_sales_declarations_agreement_idx
  ON public.amenity_sales_declarations (society_id, agreement_id, period_month DESC);
CREATE INDEX amenity_sales_declarations_created_by_idx
  ON public.amenity_sales_declarations (created_by);
CREATE INDEX amenity_sales_declarations_reviewed_by_idx
  ON public.amenity_sales_declarations (reviewed_by);
CREATE INDEX amenity_sales_declarations_updated_by_idx
  ON public.amenity_sales_declarations (updated_by);

CREATE TABLE public.amenity_venue_statements (
  id uuid PRIMARY KEY DEFAULT extensions.gen_random_uuid(),
  society_id uuid NOT NULL,
  agreement_id uuid NOT NULL,
  period_month date NOT NULL CHECK (extract(day FROM period_month) = 1),
  version integer NOT NULL CHECK (version > 0),
  rate_snapshot jsonb NOT NULL,
  due_date date NOT NULL,
  subtotal_paise bigint NOT NULL
    CHECK (subtotal_paise BETWEEN 0 AND 9007199254740991),
  equipment_paise bigint NOT NULL DEFAULT 0
    CHECK (equipment_paise BETWEEN 0 AND 9007199254740991),
  credit_paise bigint NOT NULL DEFAULT 0
    CHECK (credit_paise BETWEEN 0 AND 9007199254740991),
  amount_due_paise bigint NOT NULL
    CHECK (amount_due_paise BETWEEN 0 AND 9007199254740991),
  paid_paise bigint NOT NULL DEFAULT 0
    CHECK (paid_paise BETWEEN 0 AND 9007199254740991),
  dispute_paise bigint NOT NULL DEFAULT 0
    CHECK (dispute_paise BETWEEN 0 AND amount_due_paise),
  status text NOT NULL DEFAULT 'issued'
    CHECK (status IN ('issued', 'part_paid', 'settled', 'disputed', 'superseded')),
  pdf_path text
    CHECK (pdf_path IS NULL OR char_length(pdf_path) BETWEEN 1 AND 500),
  issued_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  issued_by uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  superseded_at timestamptz,
  superseded_by uuid REFERENCES public.profiles (id) ON DELETE RESTRICT,
  request_id text NOT NULL CHECK (char_length(request_id) BETWEEN 1 AND 128),
  CONSTRAINT amenity_venue_statements_agreement_fkey
    FOREIGN KEY (society_id, agreement_id)
    REFERENCES public.amenity_hire_agreements (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT amenity_venue_statements_state_check CHECK (
    (status = 'superseded' AND superseded_at IS NOT NULL AND superseded_by IS NOT NULL)
    OR (status <> 'superseded' AND superseded_at IS NULL AND superseded_by IS NULL)
  ),
  UNIQUE (society_id, id),
  UNIQUE (society_id, agreement_id, period_month, version),
  UNIQUE (society_id, issued_by, request_id)
);
CREATE INDEX amenity_venue_statements_agreement_idx
  ON public.amenity_venue_statements (
    society_id, agreement_id, period_month DESC, version DESC
  );
CREATE INDEX amenity_venue_statements_issued_by_idx
  ON public.amenity_venue_statements (issued_by);
CREATE INDEX amenity_venue_statements_superseded_by_idx
  ON public.amenity_venue_statements (superseded_by);

CREATE TABLE public.amenity_venue_statement_lines (
  id uuid PRIMARY KEY DEFAULT extensions.gen_random_uuid(),
  society_id uuid NOT NULL,
  statement_id uuid NOT NULL,
  session_id uuid,
  line_kind text NOT NULL
    CHECK (line_kind IN ('usage', 'cancellation', 'equipment', 'sales', 'adjustment')),
  description text NOT NULL
    CHECK (description = btrim(description) AND char_length(description) BETWEEN 1 AND 500),
  basis text NOT NULL
    CHECK (basis = btrim(basis) AND char_length(basis) BETWEEN 1 AND 500),
  quantity numeric(18, 3) NOT NULL CHECK (quantity >= 0),
  rate_paise bigint NOT NULL CHECK (rate_paise >= 0),
  amount_paise bigint NOT NULL
    CHECK (amount_paise BETWEEN 0 AND 9007199254740991),
  CONSTRAINT amenity_venue_statement_lines_statement_fkey
    FOREIGN KEY (society_id, statement_id)
    REFERENCES public.amenity_venue_statements (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT amenity_venue_statement_lines_session_fkey
    FOREIGN KEY (society_id, session_id)
    REFERENCES public.amenity_sessions (society_id, id) ON DELETE RESTRICT,
  UNIQUE (society_id, id),
  UNIQUE (society_id, statement_id, session_id, line_kind)
);
CREATE INDEX amenity_venue_statement_lines_statement_idx
  ON public.amenity_venue_statement_lines (society_id, statement_id);
CREATE INDEX amenity_venue_statement_lines_session_idx
  ON public.amenity_venue_statement_lines (society_id, session_id);

CREATE TABLE public.amenity_statement_disputes (
  id uuid PRIMARY KEY DEFAULT extensions.gen_random_uuid(),
  society_id uuid NOT NULL,
  statement_id uuid NOT NULL,
  line_id uuid,
  amount_paise bigint NOT NULL
    CHECK (amount_paise BETWEEN 1 AND 9007199254740991),
  reason text NOT NULL
    CHECK (reason = btrim(reason) AND char_length(reason) BETWEEN 3 AND 1000),
  status text NOT NULL DEFAULT 'open'
    CHECK (status IN ('open', 'resolved', 'rejected')),
  resolution text
    CHECK (
      resolution IS NULL
      OR (resolution = btrim(resolution) AND char_length(resolution) BETWEEN 3 AND 1000)
    ),
  opened_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  opened_by uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  resolved_at timestamptz,
  resolved_by uuid REFERENCES public.profiles (id) ON DELETE RESTRICT,
  client_request_id uuid NOT NULL,
  CONSTRAINT amenity_statement_disputes_statement_fkey
    FOREIGN KEY (society_id, statement_id)
    REFERENCES public.amenity_venue_statements (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT amenity_statement_disputes_line_fkey
    FOREIGN KEY (society_id, line_id)
    REFERENCES public.amenity_venue_statement_lines (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT amenity_statement_disputes_state_check CHECK (
    (status = 'open' AND resolution IS NULL AND resolved_at IS NULL AND resolved_by IS NULL)
    OR (status IN ('resolved', 'rejected')
      AND resolution IS NOT NULL AND resolved_at IS NOT NULL AND resolved_by IS NOT NULL)
  ),
  UNIQUE (society_id, id),
  UNIQUE (society_id, opened_by, client_request_id)
);
CREATE INDEX amenity_statement_disputes_statement_idx
  ON public.amenity_statement_disputes (society_id, statement_id, status);
CREATE INDEX amenity_statement_disputes_line_idx
  ON public.amenity_statement_disputes (society_id, line_id);
CREATE INDEX amenity_statement_disputes_opened_by_idx
  ON public.amenity_statement_disputes (opened_by);
CREATE INDEX amenity_statement_disputes_resolved_by_idx
  ON public.amenity_statement_disputes (resolved_by);

ALTER TABLE public.amenity_sales_declarations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.amenity_venue_statements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.amenity_venue_statement_lines ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.amenity_statement_disputes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE
  public.amenity_sales_declarations,
  public.amenity_venue_statements,
  public.amenity_venue_statement_lines,
  public.amenity_statement_disputes
FROM PUBLIC, anon, authenticated, service_role;
CREATE POLICY amenity_sales_declarations_no_direct_access
  ON public.amenity_sales_declarations FOR ALL TO authenticated USING (false) WITH CHECK (false);
CREATE POLICY amenity_venue_statements_no_direct_access
  ON public.amenity_venue_statements FOR ALL TO authenticated USING (false) WITH CHECK (false);
CREATE POLICY amenity_venue_statement_lines_no_direct_access
  ON public.amenity_venue_statement_lines FOR ALL TO authenticated USING (false) WITH CHECK (false);
CREATE POLICY amenity_statement_disputes_no_direct_access
  ON public.amenity_statement_disputes FOR ALL TO authenticated USING (false) WITH CHECK (false);
CREATE TRIGGER amenity_sales_declarations_set_updated_at
  BEFORE UPDATE ON public.amenity_sales_declarations
  FOR EACH ROW EXECUTE FUNCTION private.set_updated_at_and_actor();
CREATE TRIGGER amenity_sales_declarations_no_delete
  BEFORE DELETE ON public.amenity_sales_declarations
  FOR EACH ROW EXECUTE FUNCTION private.reject_append_only_mutation();
CREATE TRIGGER amenity_venue_statements_no_delete
  BEFORE DELETE ON public.amenity_venue_statements
  FOR EACH ROW EXECUTE FUNCTION private.reject_append_only_mutation();
CREATE TRIGGER amenity_venue_statement_lines_no_change
  BEFORE UPDATE OR DELETE ON public.amenity_venue_statement_lines
  FOR EACH ROW EXECUTE FUNCTION private.reject_append_only_mutation();
CREATE TRIGGER amenity_statement_disputes_no_delete
  BEFORE DELETE ON public.amenity_statement_disputes
  FOR EACH ROW EXECUTE FUNCTION private.reject_append_only_mutation();

CREATE FUNCTION public.amenity_sales_declaration_save(
  p_society_id uuid,
  p_agreement_id uuid,
  p_period_month date,
  p_collected_sales_paise bigint,
  p_eligible_refunds_paise bigint,
  p_reference text,
  p_confirm boolean,
  p_expected_version integer,
  p_client_request_id uuid,
  p_request_id text
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  declaration public.amenity_sales_declarations;
  result_id uuid;
BEGIN
  PERFORM private.amenity_authorize(p_society_id, true, true);
  SELECT * INTO declaration
  FROM public.amenity_sales_declarations
  WHERE society_id = p_society_id
    AND agreement_id = p_agreement_id
    AND period_month = p_period_month
  ORDER BY version DESC
  LIMIT 1
  FOR UPDATE;
  IF FOUND AND declaration.status = 'confirmed' THEN
    UPDATE public.amenity_sales_declarations
    SET
      status = 'superseded',
      reviewed_at = clock_timestamp(),
      reviewed_by = auth.uid(),
      review_reason = 'Superseded by a later sales declaration.',
      updated_at = clock_timestamp(),
      updated_by = auth.uid()
    WHERE society_id = p_society_id AND id = declaration.id;
  ELSIF FOUND AND declaration.status = 'submitted'
    AND declaration.version IS DISTINCT FROM p_expected_version
  THEN
    RAISE EXCEPTION 'Sales declaration changed. Refresh and retry.'
      USING ERRCODE = '40001';
  END IF;
  INSERT INTO public.amenity_sales_declarations (
    society_id, agreement_id, period_month, collected_sales_paise,
    eligible_refunds_paise, reference, status, reviewed_at, reviewed_by,
    version, client_request_id, created_by, updated_by
  ) VALUES (
    p_society_id, p_agreement_id, p_period_month, p_collected_sales_paise,
    p_eligible_refunds_paise, btrim(p_reference),
    CASE WHEN p_confirm THEN 'confirmed' ELSE 'submitted' END,
    CASE WHEN p_confirm THEN clock_timestamp() END,
    CASE WHEN p_confirm THEN auth.uid() END,
    CASE WHEN declaration.id IS NULL THEN 1 ELSE declaration.version + 1 END,
    p_client_request_id, auth.uid(), auth.uid()
  )
  ON CONFLICT (society_id, created_by, client_request_id) DO NOTHING
  RETURNING id INTO result_id;
  IF result_id IS NULL THEN
    SELECT id INTO result_id
    FROM public.amenity_sales_declarations
    WHERE society_id = p_society_id
      AND created_by = auth.uid()
      AND client_request_id = p_client_request_id;
    RETURN result_id;
  END IF;
  INSERT INTO public.audit_logs (
    society_id, actor_id, actor_role, action, entity_type, entity_id,
    "after", request_id
  ) VALUES (
    p_society_id, auth.uid(), 'admin', 'amenity.sales_declaration.save',
    'amenity_sales_declaration', result_id::text,
    jsonb_build_object(
      'period_month', p_period_month,
      'collected_sales_paise', p_collected_sales_paise,
      'confirmed', p_confirm
    ),
    p_request_id
  );
  RETURN result_id;
END;
$$;
REVOKE ALL ON FUNCTION public.amenity_sales_declaration_save(
  uuid, uuid, date, bigint, bigint, text, boolean, integer, uuid, text
) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.amenity_sales_declaration_save(
  uuid, uuid, date, bigint, bigint, text, boolean, integer, uuid, text
) TO authenticated;

CREATE FUNCTION public.amenity_venue_statement_preview(
  p_society_id uuid,
  p_agreement_id uuid,
  p_period_month date
) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  agreement public.amenity_hire_agreements;
  declaration public.amenity_sales_declarations;
  month_end date := (p_period_month + interval '1 month - 1 day')::date;
  lines jsonb := '[]'::jsonb;
  subtotal bigint := 0;
  amount bigint;
  session_row public.amenity_sessions;
  equipment bigint := 0;
  credit bigint := 0;
BEGIN
  PERFORM private.amenity_authorize(p_society_id, true, false);
  SELECT * INTO agreement
  FROM public.amenity_hire_agreements
  WHERE society_id = p_society_id AND id = p_agreement_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Agreement not found.' USING ERRCODE = 'P0002';
  END IF;
  FOR session_row IN
    SELECT session.*
    FROM public.amenity_sessions AS session
    JOIN public.amenity_batches AS batch
      ON batch.society_id = session.society_id AND batch.id = session.batch_id
    WHERE session.society_id = p_society_id
      AND batch.agreement_id = p_agreement_id
      AND session.starts_at::date BETWEEN p_period_month AND month_end
      AND session.status IN ('delivered', 'cancelled')
    ORDER BY session.starts_at, session.id
  LOOP
    amount := CASE
      WHEN agreement.rate_basis = 'free' THEN 0
      WHEN session_row.status = 'cancelled' THEN agreement.cancellation_fee_paise
      WHEN agreement.rate_basis = 'session' THEN agreement.rate_paise
      WHEN agreement.rate_basis = 'hourly' THEN round(
        agreement.rate_paise::numeric
        * COALESCE(session_row.delivered_minutes, 0) / 60
      )::bigint
      ELSE 0
    END;
    lines := lines || jsonb_build_array(jsonb_build_object(
      'session_id', session_row.id,
      'line_kind', CASE
        WHEN session_row.status = 'cancelled' THEN 'cancellation'
        ELSE 'usage'
      END,
      'description', CASE
        WHEN session_row.status = 'cancelled'
          THEN 'Cancelled session at agreed fee'
        ELSE 'Delivered venue time'
      END,
      'basis', CASE
        WHEN agreement.rate_basis = 'hourly'
          THEN COALESCE(session_row.delivered_minutes, 0)::text || ' minutes'
        ELSE agreement.rate_basis
      END,
      'quantity', COALESCE(session_row.delivered_minutes, 1),
      'rate_paise', agreement.rate_paise,
      'amount_paise', amount
    ));
    subtotal := subtotal + amount;
  END LOOP;
  IF agreement.rate_basis = 'monthly' THEN
    amount := round(
      agreement.rate_paise::numeric
      * CASE agreement.monthly_mode
          WHEN 'full_month' THEN 1
          ELSE (
            SELECT count(DISTINCT session.starts_at::date)::numeric
              / extract(day FROM (p_period_month + interval '1 month - 1 day'))
            FROM public.amenity_sessions AS session
            JOIN public.amenity_batches AS batch
              ON batch.society_id = session.society_id AND batch.id = session.batch_id
            WHERE session.society_id = p_society_id
              AND batch.agreement_id = p_agreement_id
              AND session.starts_at::date BETWEEN p_period_month AND month_end
              AND session.status = 'delivered'
          )
        END
    )::bigint;
    lines := lines || jsonb_build_array(jsonb_build_object(
      'session_id', NULL,
      'line_kind', 'usage',
      'description', 'Monthly venue use',
      'basis', agreement.monthly_mode,
      'quantity', 1,
      'rate_paise', agreement.rate_paise,
      'amount_paise', amount
    ));
    subtotal := amount;
  ELSIF agreement.rate_basis = 'sales_percentage' THEN
    SELECT * INTO declaration
    FROM public.amenity_sales_declarations
    WHERE society_id = p_society_id
      AND agreement_id = p_agreement_id
      AND period_month = p_period_month
      AND status = 'confirmed'
    ORDER BY version DESC
    LIMIT 1;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'A confirmed sales declaration is required.'
        USING ERRCODE = '22023';
    END IF;
    amount := round(
      (declaration.collected_sales_paise - declaration.eligible_refunds_paise)::numeric
      * agreement.sales_rate_bps / 10000
    )::bigint;
    lines := lines || jsonb_build_array(jsonb_build_object(
      'session_id', NULL,
      'line_kind', 'sales',
      'description', 'Society share of net sales',
      'basis', agreement.sales_rate_bps::text || ' basis points',
      'quantity', declaration.collected_sales_paise - declaration.eligible_refunds_paise,
      'rate_paise', agreement.sales_rate_bps,
      'amount_paise', amount
    ));
    subtotal := subtotal + amount;
  END IF;
  SELECT COALESCE(sum(
    equipment.quantity * equipment.fee_paise
  ), 0) INTO equipment
  FROM public.amenity_sessions AS session
  JOIN public.amenity_batches AS batch
    ON batch.society_id = session.society_id AND batch.id = session.batch_id
  JOIN public.amenity_session_reservations AS reservation_link
    ON reservation_link.society_id = session.society_id
    AND reservation_link.session_id = session.id
  JOIN public.amenity_equipment_reservations AS equipment
    ON equipment.society_id = reservation_link.society_id
    AND equipment.reservation_id = reservation_link.reservation_id
  WHERE session.society_id = p_society_id
    AND batch.agreement_id = p_agreement_id
    AND session.starts_at::date BETWEEN p_period_month AND month_end
    AND session.status IN ('delivered', 'cancelled');
  RETURN jsonb_build_object(
    'subtotal_paise', subtotal,
    'equipment_paise', equipment,
    'credit_paise', credit,
    'amount_due_paise', GREATEST(0, subtotal + equipment - credit),
    'lines', lines,
    'rate_snapshot', jsonb_build_object(
      'rate_basis', agreement.rate_basis,
      'rate_paise', agreement.rate_paise,
      'sales_rate_bps', agreement.sales_rate_bps,
      'monthly_mode', agreement.monthly_mode,
      'due_days', agreement.due_days,
      'cancelled_fee_paise', agreement.cancellation_fee_paise
    )
  );
END;
$$;
REVOKE ALL ON FUNCTION public.amenity_venue_statement_preview(uuid, uuid, date)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.amenity_venue_statement_preview(uuid, uuid, date)
  TO authenticated;

CREATE FUNCTION public.amenity_venue_statement_issue(
  p_society_id uuid,
  p_agreement_id uuid,
  p_period_month date,
  p_pdf_path text,
  p_request_id text
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  agreement public.amenity_hire_agreements;
  preview jsonb;
  next_version integer;
  statement_id uuid;
  due_date date;
BEGIN
  PERFORM private.amenity_authorize(p_society_id, true, true);
  SELECT * INTO agreement
  FROM public.amenity_hire_agreements
  WHERE society_id = p_society_id AND id = p_agreement_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Agreement not found.' USING ERRCODE = 'P0002';
  END IF;
  SELECT id INTO statement_id
  FROM public.amenity_venue_statements
  WHERE society_id = p_society_id
    AND issued_by = auth.uid()
    AND request_id = p_request_id;
  IF FOUND THEN
    RETURN statement_id;
  END IF;
  preview := public.amenity_venue_statement_preview(
    p_society_id, p_agreement_id, p_period_month
  );
  SELECT COALESCE(max(version), 0) + 1 INTO next_version
  FROM public.amenity_venue_statements
  WHERE society_id = p_society_id
    AND agreement_id = p_agreement_id
    AND period_month = p_period_month;
  UPDATE public.amenity_venue_statements
  SET
    status = 'superseded',
    superseded_at = clock_timestamp(),
    superseded_by = auth.uid()
  WHERE society_id = p_society_id
    AND agreement_id = p_agreement_id
    AND period_month = p_period_month
    AND status <> 'superseded';
  due_date := (
    p_period_month + interval '1 month - 1 day'
  )::date + agreement.due_days;
  INSERT INTO public.amenity_venue_statements (
    society_id, agreement_id, period_month, version, rate_snapshot,
    due_date, subtotal_paise, equipment_paise, credit_paise,
    amount_due_paise, pdf_path, issued_by, request_id
  ) VALUES (
    p_society_id, p_agreement_id, p_period_month, next_version,
    preview -> 'rate_snapshot', due_date,
    (preview ->> 'subtotal_paise')::bigint,
    (preview ->> 'equipment_paise')::bigint,
    (preview ->> 'credit_paise')::bigint,
    (preview ->> 'amount_due_paise')::bigint,
    NULLIF(btrim(p_pdf_path), ''), auth.uid(), p_request_id
  )
  RETURNING id INTO statement_id;
  INSERT INTO public.amenity_venue_statement_lines (
    society_id, statement_id, session_id, line_kind, description,
    basis, quantity, rate_paise, amount_paise
  )
  SELECT
    p_society_id,
    statement_id,
    NULLIF(value ->> 'session_id', '')::uuid,
    value ->> 'line_kind',
    value ->> 'description',
    value ->> 'basis',
    (value ->> 'quantity')::numeric,
    (value ->> 'rate_paise')::bigint,
    (value ->> 'amount_paise')::bigint
  FROM jsonb_array_elements(preview -> 'lines') AS value;
  INSERT INTO public.audit_logs (
    society_id, actor_id, actor_role, action, entity_type, entity_id,
    "after", request_id
  ) VALUES (
    p_society_id, auth.uid(), 'admin', 'amenity.venue_statement.issue',
    'amenity_venue_statement', statement_id::text,
    jsonb_build_object(
      'period_month', p_period_month,
      'version', next_version
    ),
    p_request_id
  );
  RETURN statement_id;
END;
$$;
REVOKE ALL ON FUNCTION public.amenity_venue_statement_issue(
  uuid, uuid, date, text, text
) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.amenity_venue_statement_issue(
  uuid, uuid, date, text, text
) TO authenticated;
