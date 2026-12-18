-- P78C explicit resident publication of three reviewed society totals.
CREATE TABLE public.expense_review_releases (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  society_id uuid NOT NULL,
  review_id uuid NOT NULL,
  review_revision integer NOT NULL CHECK (review_revision > 0),
  financial_year_start date NOT NULL,
  receipts_paise bigint NOT NULL
    CHECK (receipts_paise BETWEEN 0 AND 9007199254740991),
  spending_paise bigint NOT NULL
    CHECK (spending_paise BETWEEN 0 AND 9007199254740991),
  net_movement_paise bigint NOT NULL
    CHECK (
      net_movement_paise BETWEEN -9007199254740991 AND 9007199254740991
    ),
  published_by uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  published_at timestamptz NOT NULL DEFAULT now(),
  withdrawn_by uuid REFERENCES public.profiles (id) ON DELETE RESTRICT,
  withdrawn_at timestamptz,
  withdrawal_reason text,
  client_request_id uuid NOT NULL,
  CONSTRAINT expense_review_releases_review_fkey
    FOREIGN KEY (society_id, review_id)
    REFERENCES public.expense_close_reviews (society_id, id)
    ON DELETE RESTRICT,
  CONSTRAINT expense_review_releases_withdrawal_check
    CHECK (
      (
        withdrawn_at IS NULL AND withdrawn_by IS NULL
        AND withdrawal_reason IS NULL
      ) OR (
        withdrawn_at IS NOT NULL AND withdrawn_by IS NOT NULL
        AND withdrawal_reason = btrim(withdrawal_reason)
        AND char_length(withdrawal_reason) BETWEEN 1 AND 1000
      )
    ),
  CONSTRAINT expense_review_releases_request_key
    UNIQUE (society_id, published_by, client_request_id),
  CONSTRAINT expense_review_releases_society_id_id_key
    UNIQUE (society_id, id)
);
CREATE INDEX expense_review_releases_year_idx
  ON public.expense_review_releases (
    society_id, financial_year_start, published_at DESC
  );
CREATE UNIQUE INDEX expense_review_releases_active_key
  ON public.expense_review_releases (society_id, financial_year_start)
  WHERE withdrawn_at IS NULL;
ALTER TABLE public.expense_review_releases ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.expense_review_releases
  FROM PUBLIC, anon, authenticated, service_role;
CREATE POLICY expense_review_releases_no_direct_access
  ON public.expense_review_releases FOR ALL TO authenticated
  USING (false) WITH CHECK (false);

CREATE FUNCTION public.expense_review_publish(
  p_society_id uuid,
  p_review_id uuid,
  p_review_revision integer,
  p_client_request_id uuid,
  p_request_trace text
)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  review public.expense_close_reviews;
  previous public.expense_review_releases;
  receipts bigint;
  spending bigint;
  release_id uuid;
BEGIN
  PERFORM private.expense_authorize(p_society_id, 'manage');
  PERFORM private.expense_check_trace(p_request_trace);
  SELECT * INTO previous FROM public.expense_review_releases
  WHERE society_id = p_society_id AND published_by = auth.uid()
    AND client_request_id = p_client_request_id;
  IF FOUND THEN
    IF previous.review_id <> p_review_id
      OR previous.review_revision <> p_review_revision
    THEN
      RAISE EXCEPTION 'Publication retry changed.' USING ERRCODE = '23505';
    END IF;
    RETURN previous.id;
  END IF;
  SELECT * INTO review FROM public.expense_close_reviews
  WHERE society_id = p_society_id AND id = p_review_id
    AND review_kind = 'year' AND invalidated_at IS NULL FOR UPDATE;
  IF NOT FOUND OR review.revision <> p_review_revision THEN
    RAISE EXCEPTION 'Refresh the year review before publishing.'
      USING ERRCODE = '23505';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.expense_budgets budget
    JOIN public.module_configs config
      ON config.society_id = budget.society_id
      AND config.module_key = 'expense'
    WHERE budget.society_id = p_society_id
      AND budget.financial_year = extract(year FROM review.financial_year_start)::integer
      AND budget.status = 'approved'
      AND coalesce((config.settings->>'budget_resident_summary')::boolean, true)
  ) THEN
    RAISE EXCEPTION 'Budget sharing is not available for this year.'
      USING ERRCODE = '23514';
  END IF;
  receipts := (review.frozen_inputs->'resident_totals'->>'receipts_paise')::bigint;
  spending := (review.frozen_inputs->'resident_totals'->>'spending_paise')::bigint;
  IF receipts IS NULL OR spending IS NULL THEN
    RAISE EXCEPTION 'The year review totals are incomplete.' USING ERRCODE = '23514';
  END IF;
  UPDATE public.expense_review_releases
  SET withdrawn_by = auth.uid(), withdrawn_at = clock_timestamp(),
      withdrawal_reason = 'Superseded by a newer publication.'
  WHERE society_id = p_society_id
    AND financial_year_start = review.financial_year_start
    AND withdrawn_at IS NULL;
  INSERT INTO public.expense_review_releases (
    society_id, review_id, review_revision, financial_year_start,
    receipts_paise, spending_paise, net_movement_paise,
    published_by, client_request_id
  ) VALUES (
    p_society_id, review.id, review.revision, review.financial_year_start,
    receipts, spending, receipts - spending, auth.uid(), p_client_request_id
  ) RETURNING id INTO release_id;
  INSERT INTO public.audit_logs (
    society_id, actor_id, actor_role, action, entity_type, entity_id,
    "before", "after", request_id
  ) VALUES (
    p_society_id, auth.uid(), 'admin', 'expense.review_release.publish',
    'expense_review_release', release_id::text, NULL,
    jsonb_build_object(
      'review_id', review.id, 'revision', review.revision,
      'financial_year_start', review.financial_year_start
    ), p_request_trace
  );
  RETURN release_id;
END;
$$;

CREATE FUNCTION public.expense_review_withdraw(
  p_society_id uuid,
  p_release_id uuid,
  p_reason text,
  p_request_trace text
)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  release public.expense_review_releases;
  clean_reason text := NULLIF(btrim(p_reason), '');
BEGIN
  PERFORM private.expense_authorize(p_society_id, 'manage');
  PERFORM private.expense_check_trace(p_request_trace);
  IF clean_reason IS NULL OR char_length(clean_reason) > 1000 THEN
    RAISE EXCEPTION 'Give a reason for withdrawing the resident summary.'
      USING ERRCODE = '22023';
  END IF;
  SELECT * INTO release FROM public.expense_review_releases
  WHERE society_id = p_society_id AND id = p_release_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Publication was not found.' USING ERRCODE = 'P0002';
  END IF;
  IF release.withdrawn_at IS NOT NULL THEN RETURN; END IF;
  UPDATE public.expense_review_releases
  SET withdrawn_by = auth.uid(), withdrawn_at = clock_timestamp(),
      withdrawal_reason = clean_reason
  WHERE id = release.id;
  INSERT INTO public.audit_logs (
    society_id, actor_id, actor_role, action, entity_type, entity_id,
    "before", "after", request_id
  ) VALUES (
    p_society_id, auth.uid(), 'admin', 'expense.review_release.withdraw',
    'expense_review_release', release.id::text,
    jsonb_build_object('withdrawn', false),
    jsonb_build_object('withdrawn', true, 'reason', clean_reason), p_request_trace
  );
END;
$$;

CREATE FUNCTION public.expense_resident_review(
  p_society_id uuid,
  p_financial_year integer
)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  release public.expense_review_releases;
  shared boolean;
BEGIN
  IF auth.uid() IS NULL
    OR NOT private.module_enabled(p_society_id, 'expense')
    OR NOT EXISTS (
      SELECT 1
      FROM public.memberships membership
      JOIN public.unit_occupants occupant
        ON occupant.society_id = membership.society_id
        AND occupant.membership_id = membership.id
      WHERE membership.society_id = p_society_id
        AND membership.user_id = auth.uid()
        AND membership.status = 'active'
        AND membership.roles && ARRAY['resident']::text[]
        AND occupant.status = 'active'
        AND occupant.relationship IN ('owner', 'tenant', 'family')
    )
  THEN
    RAISE EXCEPTION 'Budget summary access denied.' USING ERRCODE = '42501';
  END IF;
  IF p_financial_year NOT BETWEEN 2000 AND 2100 THEN
    RAISE EXCEPTION 'Choose a valid financial year.' USING ERRCODE = '22023';
  END IF;
  SELECT coalesce((settings->>'budget_resident_summary')::boolean, true)
    INTO shared
  FROM public.module_configs
  WHERE society_id = p_society_id AND module_key = 'expense';
  SELECT release.* INTO release
  FROM public.expense_review_releases release
  JOIN public.expense_close_reviews review
    ON review.society_id = release.society_id AND review.id = release.review_id
  WHERE release.society_id = p_society_id
    AND release.financial_year_start = make_date(p_financial_year, 4, 1)
    AND release.withdrawn_at IS NULL
    AND review.invalidated_at IS NULL;
  IF NOT coalesce(shared, false) OR NOT FOUND THEN
    RETURN jsonb_build_object(
      'shared', false, 'financial_year', p_financial_year
    );
  END IF;
  RETURN jsonb_build_object(
    'shared', true, 'financial_year', p_financial_year,
    'review_revision', release.review_revision,
    'published_at', release.published_at,
    'receipts_paise', release.receipts_paise,
    'spending_paise', release.spending_paise,
    'net_movement_paise', release.net_movement_paise
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.expense_month_reopen(
  p_society_id uuid, p_month date, p_reason text, p_request_trace text
)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  clean_reason text := NULLIF(btrim(p_reason), '');
BEGIN
  PERFORM private.expense_authorize(p_society_id, 'manage');
  PERFORM private.expense_check_trace(p_request_trace);
  IF p_month IS NULL OR clean_reason IS NULL OR char_length(clean_reason) > 1000 THEN
    RAISE EXCEPTION 'A reason is required to reopen a month.' USING ERRCODE = '22023';
  END IF;
  PERFORM private.expense_lock_books(p_society_id);
  DELETE FROM public.expense_month_locks
  WHERE society_id = p_society_id AND month = p_month;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'The month is not closed.' USING ERRCODE = 'P0002';
  END IF;
  UPDATE public.expense_close_reviews
  SET invalidated_by = auth.uid(), invalidated_at = clock_timestamp(),
      invalidation_reason = clean_reason
  WHERE society_id = p_society_id AND invalidated_at IS NULL
    AND (
      review_kind = 'month' AND period_start = p_month
      OR review_kind = 'year' AND p_month BETWEEN period_start AND period_end
    );
  UPDATE public.expense_review_releases
  SET withdrawn_by = auth.uid(), withdrawn_at = clock_timestamp(),
      withdrawal_reason = 'Year review invalidated: ' || clean_reason
  WHERE society_id = p_society_id AND withdrawn_at IS NULL
    AND EXISTS (
      SELECT 1 FROM public.expense_close_reviews review
      WHERE review.id = expense_review_releases.review_id
        AND review.invalidated_at IS NOT NULL
        AND review.invalidated_at >= transaction_timestamp()
          - interval '1 minute'
    );
  INSERT INTO public.audit_logs (
    society_id, actor_id, actor_role, action, entity_type, entity_id,
    "before", "after", request_id
  ) VALUES (
    p_society_id, auth.uid(), 'admin', 'expense.month.reopen', 'expense_month',
    p_month::text, jsonb_build_object('closed', true),
    jsonb_build_object('closed', false, 'reason', clean_reason), p_request_trace
  );
END;
$$;

CREATE FUNCTION public.expense_review_releases_get(p_society_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM private.expense_authorize(p_society_id, 'read');
  RETURN coalesce((
    SELECT jsonb_agg(jsonb_build_object(
      'id', release.id, 'review_id', release.review_id,
      'review_revision', release.review_revision,
      'financial_year_start', release.financial_year_start,
      'receipts_paise', release.receipts_paise,
      'spending_paise', release.spending_paise,
      'net_movement_paise', release.net_movement_paise,
      'published_at', release.published_at,
      'withdrawn_at', release.withdrawn_at,
      'withdrawal_reason', release.withdrawal_reason
    ) ORDER BY release.published_at DESC, release.id)
    FROM public.expense_review_releases release
    WHERE release.society_id = p_society_id
  ), '[]'::jsonb);
END;
$$;

CREATE FUNCTION public.expense_review_export_get(
  p_society_id uuid,
  p_review_id uuid,
  p_format text,
  p_request_trace text
)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  review public.expense_close_reviews;
BEGIN
  PERFORM private.expense_authorize(p_society_id, 'manage');
  PERFORM private.expense_check_trace(p_request_trace);
  IF p_format NOT IN ('csv', 'pdf') THEN
    RAISE EXCEPTION 'Choose PDF or CSV.' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO review FROM public.expense_close_reviews
  WHERE society_id = p_society_id AND id = p_review_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Review not found.' USING ERRCODE = 'P0002';
  END IF;
  INSERT INTO public.audit_logs (
    society_id, actor_id, actor_role, action, entity_type, entity_id,
    "before", "after", request_id
  ) VALUES (
    p_society_id, auth.uid(), 'admin', 'expense.review_export.download',
    'expense_close_review', review.id::text, NULL,
    jsonb_build_object(
      'format', p_format, 'review_revision', review.revision,
      'historical', review.invalidated_at IS NOT NULL
    ), p_request_trace
  );
  RETURN jsonb_build_object(
    'id', review.id, 'review_kind', review.review_kind,
    'period_start', review.period_start, 'period_end', review.period_end,
    'financial_year_start', review.financial_year_start,
    'revision', review.revision, 'status', review.status,
    'checks', review.checks, 'exceptions', review.exceptions,
    'explanations', review.explanations,
    'frozen_inputs', review.frozen_inputs,
    'reviewed_at', review.reviewed_at,
    'reviewed_by', (
      SELECT profile.full_name FROM public.profiles profile
      WHERE profile.id = review.reviewed_by
    ),
    'invalidated_at', review.invalidated_at,
    'invalidation_reason', review.invalidation_reason
  );
END;
$$;

REVOKE ALL ON FUNCTION public.expense_review_publish(
  uuid, uuid, integer, uuid, text
) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.expense_review_withdraw(uuid, uuid, text, text)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.expense_resident_review(uuid, integer)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.expense_review_releases_get(uuid)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.expense_review_export_get(
  uuid, uuid, text, text
) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.expense_review_publish(
  uuid, uuid, integer, uuid, text
) TO authenticated;
GRANT EXECUTE ON FUNCTION public.expense_review_withdraw(uuid, uuid, text, text)
  TO authenticated;
GRANT EXECUTE ON FUNCTION public.expense_resident_review(uuid, integer)
  TO authenticated;
GRANT EXECUTE ON FUNCTION public.expense_review_releases_get(uuid)
  TO authenticated;
GRANT EXECUTE ON FUNCTION public.expense_review_export_get(
  uuid, uuid, text, text
) TO authenticated;
