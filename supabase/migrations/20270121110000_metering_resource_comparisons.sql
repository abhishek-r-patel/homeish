-- Evaluate confirmed resource readings into one auditable breach transition per source.
CREATE TABLE public.metering_resource_comparisons (
  id uuid PRIMARY KEY DEFAULT extensions.gen_random_uuid(),
  society_id uuid NOT NULL,
  resource_id uuid NOT NULL,
  status text NOT NULL
    CHECK (status IN ('unknown', 'manual', 'clear', 'breach')),
  expected_quantity numeric(20, 3),
  actual_quantity numeric(20, 3),
  difference_quantity numeric(20, 3),
  absolute_difference_quantity numeric(20, 3),
  percentage_difference numeric(20, 3),
  last_log_id uuid,
  last_breach_at timestamptz,
  evaluated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  CONSTRAINT metering_resource_comparisons_resource_fkey
    FOREIGN KEY (society_id, resource_id)
    REFERENCES public.metering_resources (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT metering_resource_comparisons_log_fkey
    FOREIGN KEY (society_id, last_log_id)
    REFERENCES public.metering_resource_logs (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT metering_resource_comparisons_quantities_check CHECK (
    (
      status IN ('unknown', 'manual')
      AND expected_quantity IS NULL
      AND actual_quantity IS NULL
      AND difference_quantity IS NULL
      AND absolute_difference_quantity IS NULL
      AND percentage_difference IS NULL
      AND last_log_id IS NULL
    )
    OR (
      status IN ('clear', 'breach')
      AND expected_quantity IS NOT NULL
      AND actual_quantity IS NOT NULL
      AND difference_quantity IS NOT NULL
      AND absolute_difference_quantity IS NOT NULL
      AND last_log_id IS NOT NULL
    )
  ),
  UNIQUE (society_id, resource_id),
  UNIQUE (society_id, id)
);

ALTER TABLE public.metering_resource_comparisons ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.metering_resource_comparisons
  FROM PUBLIC, anon, authenticated, service_role;
CREATE POLICY metering_resource_comparisons_no_direct_access
  ON public.metering_resource_comparisons
  FOR ALL TO authenticated USING (false) WITH CHECK (false);

CREATE INDEX metering_resource_comparisons_status_idx
  ON public.metering_resource_comparisons (
    society_id,
    status,
    evaluated_at
  );
CREATE INDEX metering_resource_comparisons_last_log_idx
  ON public.metering_resource_comparisons (society_id, last_log_id)
  WHERE last_log_id IS NOT NULL;
DROP INDEX IF EXISTS public.metering_resource_logs_source_time_key;
CREATE UNIQUE INDEX metering_resource_logs_source_time_key
  ON public.metering_resource_logs (
    society_id, resource_id, entry_kind, occurred_at
  )
  WHERE status IN ('submitted', 'confirmed')
    AND supersedes_log_id IS NULL;
CREATE UNIQUE INDEX metering_resource_logs_active_correction_idx
  ON public.metering_resource_logs (
    society_id, supersedes_log_id
  )
  WHERE status IN ('submitted', 'confirmed')
    AND supersedes_log_id IS NOT NULL;

CREATE FUNCTION private.metering_resource_reset_validate()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  previous_level public.metering_resource_logs%ROWTYPE;
BEGIN
  IF NEW.entry_kind <> 'level' OR NEW.measurement_mode <> 'cumulative' THEN
    IF NEW.reset_reason IS NOT NULL THEN
      RAISE EXCEPTION 'Reset evidence applies only to cumulative level records.'
        USING ERRCODE = '22023';
    END IF;
    RETURN NEW;
  END IF;
  SELECT * INTO previous_level
  FROM public.metering_resource_logs
  WHERE society_id = NEW.society_id
    AND resource_id = NEW.resource_id
    AND entry_kind = 'level'
    AND measurement_mode = 'cumulative'
    AND status = 'confirmed'
    AND occurred_at < NEW.occurred_at
  ORDER BY occurred_at DESC, id DESC
  LIMIT 1;
  IF NEW.reset_reason IS NOT NULL
    AND (
      NEW.evidence_reference IS NULL
      OR previous_level.id IS NULL
      OR NEW.quantity >= previous_level.quantity
    )
  THEN
    RAISE EXCEPTION 'A reset needs evidence and a lower confirmed level.'
      USING ERRCODE = '22023';
  END IF;
  IF previous_level.id IS NOT NULL
    AND NEW.quantity < previous_level.quantity
    AND NEW.reset_reason IS NULL
  THEN
    RAISE EXCEPTION 'Explain and evidence the lower level reset.'
      USING ERRCODE = '22023';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER metering_resource_reset_validate
  BEFORE INSERT ON public.metering_resource_logs
  FOR EACH ROW EXECUTE FUNCTION private.metering_resource_reset_validate();

CREATE FUNCTION private.metering_resource_comparison_evaluate(
  p_society_id uuid,
  p_resource_id uuid,
  p_notify boolean DEFAULT true
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  resource public.metering_resources%ROWTYPE;
  previous public.metering_resource_comparisons%ROWTYPE;
  saved public.metering_resource_comparisons%ROWTYPE;
  opening public.metering_resource_logs%ROWTYPE;
  latest public.metering_resource_logs%ROWTYPE;
  reset_log public.metering_resource_logs%ROWTYPE;
  received numeric(20, 3) := 0;
  consumed numeric(20, 3) := 0;
  expected numeric(20, 3);
  actual numeric(20, 3);
  difference numeric(20, 3);
  absolute_difference numeric(20, 3);
  percentage numeric(20, 3);
  next_status text;
  actor record;
  transaction_key text;
  notification_request_id text;
BEGIN
  transaction_key :=
    ':' || p_society_id::text || ':' || p_resource_id::text || ':';
  IF position(
    transaction_key IN current_setting(
      'homeish.metering_comparisons_evaluated',
      true
    )
  ) > 0 THEN
    RETURN NULL;
  END IF;
  PERFORM set_config(
    'homeish.metering_comparisons_evaluated',
    COALESCE(
      current_setting('homeish.metering_comparisons_evaluated', true),
      ''
    ) || transaction_key,
    true
  );
  PERFORM pg_advisory_xact_lock(
    hashtextextended(p_society_id::text || ':' || p_resource_id::text, 0)
  );
  SELECT * INTO resource
  FROM public.metering_resources
  WHERE society_id = p_society_id AND id = p_resource_id;
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  SELECT * INTO previous
  FROM public.metering_resource_comparisons
  WHERE society_id = p_society_id AND resource_id = p_resource_id
  FOR UPDATE;

  SELECT * INTO reset_log
  FROM public.metering_resource_logs
  WHERE society_id = p_society_id
    AND resource_id = p_resource_id
    AND entry_kind = 'level'
    AND measurement_mode = 'cumulative'
    AND status = 'confirmed'
    AND reset_reason IS NOT NULL
    AND evidence_reference IS NOT NULL
  ORDER BY occurred_at DESC, id DESC
  LIMIT 1;
  SELECT * INTO opening
  FROM public.metering_resource_logs
  WHERE society_id = p_society_id
    AND resource_id = p_resource_id
    AND entry_kind = 'level'
    AND status = 'confirmed'
    AND (reset_log.id IS NULL OR occurred_at >= reset_log.occurred_at)
  ORDER BY occurred_at, id
  LIMIT 1;
  IF NOT resource.active
    OR opening.id IS NULL
    OR resource.threshold_kind = 'manual'
  THEN
    next_status := CASE
      WHEN resource.active AND resource.threshold_kind = 'manual' THEN 'manual'
      ELSE 'unknown'
    END;
    saved := NULL;
    INSERT INTO public.metering_resource_comparisons (
      society_id, resource_id, status, version
    ) VALUES (
      p_society_id, p_resource_id, next_status, 1
    )
    ON CONFLICT (society_id, resource_id)
    DO UPDATE SET
      status = EXCLUDED.status,
      expected_quantity = NULL,
      actual_quantity = NULL,
      difference_quantity = NULL,
      absolute_difference_quantity = NULL,
      percentage_difference = NULL,
      last_log_id = NULL,
      evaluated_at = clock_timestamp(),
      version = metering_resource_comparisons.version + 1
    RETURNING * INTO saved;
    RETURN jsonb_build_object(
      'status', saved.status,
      'version', saved.version
    );
  END IF;

  SELECT * INTO latest
  FROM public.metering_resource_logs
  WHERE society_id = p_society_id
    AND resource_id = p_resource_id
    AND entry_kind = 'level'
    AND status = 'confirmed'
    AND occurred_at > opening.occurred_at
  ORDER BY occurred_at DESC, id DESC
  LIMIT 1;
  IF latest.id IS NULL THEN
    INSERT INTO public.metering_resource_comparisons (
      society_id, resource_id, status, version
    ) VALUES (
      p_society_id, p_resource_id, 'unknown', 1
    )
    ON CONFLICT (society_id, resource_id)
    DO UPDATE SET
      status = 'unknown',
      expected_quantity = NULL,
      actual_quantity = NULL,
      difference_quantity = NULL,
      absolute_difference_quantity = NULL,
      percentage_difference = NULL,
      last_log_id = NULL,
      evaluated_at = clock_timestamp(),
      version = metering_resource_comparisons.version + 1
    RETURNING * INTO saved;
    RETURN jsonb_build_object(
      'status', saved.status,
      'version', saved.version
    );
  END IF;

  SELECT
    COALESCE(sum(quantity) FILTER (WHERE entry_kind IN ('supply', 'receipt')), 0),
    COALESCE(sum(quantity) FILTER (WHERE entry_kind = 'consumption'), 0)
  INTO received, consumed
  FROM public.metering_resource_logs
  WHERE society_id = p_society_id
    AND resource_id = p_resource_id
    AND status = 'confirmed'
    AND occurred_at > opening.occurred_at
    AND occurred_at <= latest.occurred_at;
  expected := opening.quantity + received - consumed;
  actual := latest.quantity;
  difference := actual - expected;
  absolute_difference := abs(difference);
  IF abs(expected) = 0 THEN
    percentage := CASE WHEN difference = 0 THEN 0 ELSE NULL END;
  ELSE
    percentage := absolute_difference * 100 / abs(expected);
  END IF;
  IF resource.threshold_kind = 'absolute' THEN
    next_status := CASE
      WHEN absolute_difference > resource.threshold_value THEN 'breach'
      ELSE 'clear'
    END;
  ELSIF abs(expected) = 0 THEN
    next_status := CASE WHEN difference = 0 THEN 'clear' ELSE 'breach' END;
  ELSE
    next_status := CASE
      WHEN absolute_difference * 100 > resource.threshold_value * abs(expected)
        THEN 'breach'
      ELSE 'clear'
    END;
  END IF;

  INSERT INTO public.metering_resource_comparisons (
    society_id, resource_id, status, expected_quantity, actual_quantity,
    difference_quantity, absolute_difference_quantity, percentage_difference,
    last_log_id, last_breach_at, version
  ) VALUES (
    p_society_id, p_resource_id, next_status, expected, actual, difference,
    absolute_difference, percentage, latest.id,
    CASE WHEN next_status = 'breach' THEN clock_timestamp() ELSE NULL END,
    1
  )
  ON CONFLICT (society_id, resource_id)
  DO UPDATE SET
    status = EXCLUDED.status,
    expected_quantity = EXCLUDED.expected_quantity,
    actual_quantity = EXCLUDED.actual_quantity,
    difference_quantity = EXCLUDED.difference_quantity,
    absolute_difference_quantity = EXCLUDED.absolute_difference_quantity,
    percentage_difference = EXCLUDED.percentage_difference,
    last_log_id = EXCLUDED.last_log_id,
    last_breach_at = CASE
      WHEN EXCLUDED.status = 'breach'
        AND metering_resource_comparisons.status IS DISTINCT FROM 'breach'
        THEN EXCLUDED.last_breach_at
      ELSE metering_resource_comparisons.last_breach_at
    END,
    evaluated_at = clock_timestamp(),
    version = metering_resource_comparisons.version + 1
  RETURNING * INTO saved;

  IF next_status = 'breach'
    AND p_notify
    AND (previous.id IS NULL OR previous.status IS DISTINCT FROM 'breach')
  THEN
    notification_request_id := NULLIF(
      current_setting('homeish.metering_request_id', true),
      ''
    );
    FOR actor IN
      SELECT DISTINCT membership.user_id
      FROM public.memberships AS membership
      WHERE membership.society_id = p_society_id
        AND membership.status = 'active'
        AND membership.roles && ARRAY['admin']::text[]
    LOOP
      PERFORM private.create_notification(
        p_society_id,
        actor.user_id,
        'metering_alert',
        'Resource comparison needs review',
        left(
          resource.label || ': recorded level differs by ' ||
          absolute_difference::text || ' ' || resource.unit || '.',
          300
        ),
        'metering_admin',
        resource.id,
        COALESCE(notification_request_id, latest.id::text)
      );
    END LOOP;
  END IF;
  RETURN jsonb_build_object(
    'status', saved.status,
    'version', saved.version,
    'expected_quantity', saved.expected_quantity,
    'actual_quantity', saved.actual_quantity,
    'percentage_difference', saved.percentage_difference
  );
END;
$$;

CREATE FUNCTION private.metering_resource_comparison_refresh()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF TG_OP = 'INSERT'
    AND NEW.status <> 'confirmed'
  THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'UPDATE'
    AND NEW.status <> 'confirmed'
    AND NOT (OLD.status = 'confirmed' AND NEW.status = 'superseded')
  THEN
    RETURN NEW;
  END IF;
  PERFORM private.metering_resource_comparison_evaluate(
    NEW.society_id, NEW.resource_id
  );
  RETURN NEW;
END;
$$;

CREATE CONSTRAINT TRIGGER metering_resource_comparison_refresh
  AFTER INSERT OR UPDATE OF status ON public.metering_resource_logs
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW
  EXECUTE FUNCTION private.metering_resource_comparison_refresh();

CREATE FUNCTION private.metering_resource_threshold_refresh()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM private.metering_resource_comparison_evaluate(
    NEW.society_id, NEW.id
  );
  RETURN NEW;
END;
$$;

CREATE CONSTRAINT TRIGGER metering_resource_threshold_refresh
  AFTER UPDATE OF threshold_kind, threshold_value, active
  ON public.metering_resources
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW
  EXECUTE FUNCTION private.metering_resource_threshold_refresh();

CREATE FUNCTION private.metering_resource_cumulative_sequence_validate(
  p_society_id uuid,
  p_resource_id uuid
) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  previous public.metering_resource_logs%ROWTYPE;
  current_level public.metering_resource_logs%ROWTYPE;
  transaction_key text;
BEGIN
  transaction_key := ':' || p_resource_id::text || ':';
  IF position(
    transaction_key IN current_setting(
      'homeish.metering_reset_sequences_checked',
      true
    )
  ) > 0 THEN
    RETURN;
  END IF;
  PERFORM set_config(
    'homeish.metering_reset_sequences_checked',
    COALESCE(
      current_setting('homeish.metering_reset_sequences_checked', true),
      ''
    ) || transaction_key,
    true
  );
  PERFORM pg_advisory_xact_lock(
    hashtextextended(
      p_society_id::text || ':metering-reset:' || p_resource_id::text,
      0
    )
  );
  previous := NULL;
  FOR current_level IN
    SELECT *
    FROM public.metering_resource_logs
    WHERE society_id = p_society_id
      AND resource_id = p_resource_id
      AND entry_kind = 'level'
      AND measurement_mode = 'cumulative'
      AND status = 'confirmed'
    ORDER BY occurred_at, id
  LOOP
    IF previous.id IS NOT NULL
      AND current_level.quantity < previous.quantity
      AND (
        current_level.reset_reason IS NULL
        OR current_level.evidence_reference IS NULL
      )
    THEN
      RAISE EXCEPTION 'Explain and evidence the lower cumulative reset.'
        USING ERRCODE = '22023';
    END IF;
    previous := current_level;
  END LOOP;
END;
$$;

CREATE FUNCTION private.metering_resource_sequence_refresh()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF TG_OP = 'INSERT'
    AND NEW.status <> 'confirmed'
  THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'UPDATE'
    AND NEW.status <> 'confirmed'
    AND NOT (OLD.status = 'confirmed' AND NEW.status = 'superseded')
  THEN
    RETURN NEW;
  END IF;
  PERFORM private.metering_resource_cumulative_sequence_validate(
    NEW.society_id, NEW.resource_id
  );
  RETURN NEW;
END;
$$;

CREATE CONSTRAINT TRIGGER metering_resource_sequence_refresh
  AFTER INSERT OR UPDATE OF status ON public.metering_resource_logs
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW
  EXECUTE FUNCTION private.metering_resource_sequence_refresh();

DO $$
DECLARE
  resource public.metering_resources%ROWTYPE;
BEGIN
  FOR resource IN
    SELECT *
    FROM public.metering_resources
    ORDER BY society_id, id
  LOOP
    PERFORM private.metering_resource_comparison_evaluate(
      resource.society_id, resource.id, false
    );
  END LOOP;
END;
$$;

CREATE OR REPLACE FUNCTION public.metering_resource_log_save(
  p_society_id uuid,
  p_resource_id uuid,
  p_entry_kind text,
  p_measurement_mode text,
  p_quantity numeric,
  p_occurred_at timestamptz,
  p_reference text,
  p_evidence_reference text,
  p_reset_reason text,
  p_source_reading_id uuid,
  p_supplier_reference text,
  p_supersedes_log_id uuid,
  p_client_request_id uuid,
  p_request_id text
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  resource public.metering_resources%ROWTYPE;
  prior public.metering_resource_logs%ROWTYPE;
  existing_id uuid;
  result_id uuid;
  is_admin boolean;
  role_name text;
BEGIN
  PERFORM private.metering_write_begin(
    p_society_id, ARRAY['admin', 'guard', 'hk_supervisor']::text[]
  );
  IF p_client_request_id IS NULL THEN
    RAISE EXCEPTION 'A client request identifier is required.'
      USING ERRCODE = '22023';
  END IF;
  PERFORM set_config('homeish.metering_request_id', p_request_id, true);
  PERFORM pg_advisory_xact_lock(
    hashtextextended(
      p_society_id::text || ':' || auth.uid()::text || ':' ||
      p_client_request_id::text,
      0
    )
  );
  SELECT id INTO existing_id
  FROM public.metering_resource_logs
  WHERE society_id = p_society_id
    AND created_by = auth.uid()
    AND client_request_id = p_client_request_id;
  IF existing_id IS NOT NULL THEN
    RETURN existing_id;
  END IF;
  is_admin := private.has_role(p_society_id, ARRAY['admin']::text[]);
  IF NOT is_admin AND NOT private.metering_resource_assigned(
    p_society_id, p_resource_id
  ) THEN
    RAISE EXCEPTION 'This resource is not assigned to you.'
      USING ERRCODE = '42501';
  END IF;
  IF NOT is_admin
    AND NULLIF(btrim(COALESCE(p_evidence_reference, '')), '') IS NULL
  THEN
    RAISE EXCEPTION 'Field submissions need evidence.' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO resource
  FROM public.metering_resources
  WHERE society_id = p_society_id AND id = p_resource_id AND active
  FOR KEY SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Choose an active resource.' USING ERRCODE = '22023';
  END IF;
  IF p_quantity IS NULL OR p_quantity < 0
    OR p_occurred_at IS NULL
    OR p_occurred_at > clock_timestamp()
    OR p_occurred_at < clock_timestamp() - interval '5 years'
  THEN
    RAISE EXCEPTION 'Enter a nonnegative quantity and valid local time.'
      USING ERRCODE = '22023';
  END IF;
  IF p_source_reading_id IS NOT NULL THEN
    IF NOT EXISTS (
      SELECT 1
      FROM public.metering_readings AS reading
      JOIN public.metering_meters AS meter
        ON meter.society_id = reading.society_id
        AND meter.id = reading.meter_id
      WHERE reading.society_id = p_society_id
        AND reading.id = p_source_reading_id
        AND reading.status = 'approved'
        AND meter.scope = 'common'
    ) THEN
      RAISE EXCEPTION 'Link only an approved common reading.'
        USING ERRCODE = '22023';
    END IF;
  END IF;
  IF p_supersedes_log_id IS NOT NULL THEN
    SELECT * INTO prior
    FROM public.metering_resource_logs
    WHERE society_id = p_society_id
      AND id = p_supersedes_log_id
      AND resource_id = p_resource_id
      AND status IN ('returned', 'confirmed')
    FOR UPDATE;
    IF NOT FOUND OR prior.created_by <> auth.uid() AND NOT is_admin THEN
      RAISE EXCEPTION 'Choose an available prior submission to correct.'
        USING ERRCODE = '42501';
    END IF;
  END IF;
  INSERT INTO public.metering_resource_logs (
    society_id, resource_id, resource_unit, entry_kind, measurement_mode,
    quantity, occurred_at, local_date, status, reference,
    evidence_reference, reset_reason, source_reading_id, supplier_reference,
    supersedes_log_id, reviewed_at, reviewed_by, review_version,
    client_request_id, created_by
  ) VALUES (
    p_society_id, p_resource_id, resource.unit, p_entry_kind,
    p_measurement_mode, p_quantity, p_occurred_at,
    (p_occurred_at AT TIME ZONE (
      SELECT timezone FROM public.societies WHERE id = p_society_id
    ))::date,
    CASE WHEN is_admin THEN 'confirmed' ELSE 'submitted' END,
    NULLIF(btrim(p_reference), ''), NULLIF(btrim(p_evidence_reference), ''),
    NULLIF(btrim(p_reset_reason), ''), p_source_reading_id,
    NULLIF(btrim(p_supplier_reference), ''), p_supersedes_log_id,
    CASE WHEN is_admin THEN clock_timestamp() END,
    CASE WHEN is_admin THEN auth.uid() END,
    CASE WHEN is_admin THEN 1 END,
    p_client_request_id, auth.uid()
  )
  RETURNING id INTO result_id;
  IF is_admin AND prior.id IS NOT NULL THEN
    UPDATE public.metering_resource_logs
    SET
      status = 'superseded',
      reviewed_at = clock_timestamp(),
      reviewed_by = auth.uid(),
      review_version = COALESCE(review_version, 0) + 1
    WHERE society_id = p_society_id AND id = prior.id;
    INSERT INTO public.metering_resource_reviews (
      society_id, log_id, decision, reason, source_version,
      actor_id, request_id
    ) VALUES (
      p_society_id, prior.id, 'supersede',
      'Corrected by a new dated resource submission.',
      COALESCE(prior.review_version, 0), auth.uid(), p_request_id
    );
  END IF;
  role_name := CASE
    WHEN is_admin THEN 'admin'
    WHEN private.has_role(p_society_id, ARRAY['guard']::text[]) THEN 'guard'
    ELSE 'hk_supervisor'
  END;
  INSERT INTO public.audit_logs (
    society_id, actor_id, actor_role, action, entity_type, entity_id,
    "after", request_id
  ) VALUES (
    p_society_id, auth.uid(), role_name, 'metering.resource_log.save',
    'metering_resource_log', result_id::text,
    jsonb_build_object(
      'resource_id', p_resource_id,
      'entry_kind', p_entry_kind,
      'quantity', p_quantity,
      'status', CASE WHEN is_admin THEN 'confirmed' ELSE 'submitted' END,
      'supersedes_log_id', p_supersedes_log_id
    ),
    p_request_id
  );
  RETURN result_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.metering_resource_log_review(
  p_society_id uuid,
  p_log_id uuid,
  p_decision text,
  p_reason text,
  p_expected_version integer,
  p_request_id text
) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  log_row public.metering_resource_logs%ROWTYPE;
  prior public.metering_resource_logs%ROWTYPE;
  next_version integer;
BEGIN
  PERFORM private.metering_write_begin(p_society_id, ARRAY['admin']::text[]);
  IF p_request_id IS NULL OR char_length(btrim(p_request_id)) NOT BETWEEN 1 AND 100 THEN
    RAISE EXCEPTION 'A request identifier is required.'
      USING ERRCODE = '22023';
  END IF;
  PERFORM set_config('homeish.metering_request_id', p_request_id, true);
  PERFORM pg_advisory_xact_lock(
    hashtextextended(
      p_society_id::text || ':' || auth.uid()::text || ':' ||
      p_request_id,
      0
    )
  );
  IF EXISTS (
    SELECT 1
    FROM public.metering_resource_reviews
    WHERE society_id = p_society_id
      AND actor_id = auth.uid()
      AND request_id = p_request_id
  ) THEN
    RETURN;
  END IF;
  IF p_decision NOT IN ('confirm', 'return')
    OR p_decision = 'return' AND (
      p_reason IS NULL OR char_length(btrim(p_reason)) BETWEEN 1 AND 2
    )
  THEN
    RAISE EXCEPTION 'Choose a review and give a reason for a return.'
      USING ERRCODE = '22023';
  END IF;
  SELECT * INTO log_row
  FROM public.metering_resource_logs
  WHERE society_id = p_society_id AND id = p_log_id
  FOR UPDATE;
  IF NOT FOUND OR log_row.status <> 'submitted'
    OR COALESCE(log_row.review_version, 0) IS DISTINCT FROM p_expected_version
  THEN
    RAISE EXCEPTION 'Submission changed. Refresh and retry.'
      USING ERRCODE = '40001';
  END IF;
  IF p_decision = 'confirm' AND log_row.supersedes_log_id IS NOT NULL THEN
    SELECT * INTO prior
    FROM public.metering_resource_logs
    WHERE society_id = p_society_id
      AND id = log_row.supersedes_log_id
      AND resource_id = log_row.resource_id
      AND status IN ('confirmed', 'returned')
    FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'The prior confirmed submission changed.'
        USING ERRCODE = '40001';
    END IF;
  END IF;
  next_version := COALESCE(log_row.review_version, 0) + 1;
  UPDATE public.metering_resource_logs
  SET
    status = CASE p_decision WHEN 'confirm' THEN 'confirmed' ELSE 'returned' END,
    reviewed_at = clock_timestamp(),
    reviewed_by = auth.uid(),
    review_version = next_version
  WHERE society_id = p_society_id AND id = p_log_id;
  INSERT INTO public.metering_resource_reviews (
    society_id, log_id, decision, reason, source_version, actor_id, request_id
  ) VALUES (
    p_society_id, p_log_id, p_decision, NULLIF(btrim(p_reason), ''),
    COALESCE(log_row.review_version, 0), auth.uid(), p_request_id
  );
  IF p_decision = 'confirm' AND prior.id IS NOT NULL THEN
    UPDATE public.metering_resource_logs
    SET
      status = 'superseded',
      reviewed_at = clock_timestamp(),
      reviewed_by = auth.uid(),
      review_version = COALESCE(review_version, 0) + 1
    WHERE society_id = p_society_id AND id = prior.id;
    INSERT INTO public.metering_resource_reviews (
      society_id, log_id, decision, reason, source_version,
      actor_id, request_id
    ) VALUES (
      p_society_id, prior.id, 'supersede',
      'Confirmed correction replaced this resource submission.',
      COALESCE(prior.review_version, 0), auth.uid(),
      p_request_id || ':supersede'
    );
  END IF;
  INSERT INTO public.audit_logs (
    society_id, actor_id, actor_role, action, entity_type, entity_id,
    "after", request_id
  ) VALUES (
    p_society_id, auth.uid(), 'admin', 'metering.resource_log.review',
    'metering_resource_log', p_log_id::text,
    jsonb_build_object(
      'decision', p_decision,
      'supersedes_log_id', log_row.supersedes_log_id
    ),
    p_request_id
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.staff_push_allowed(
  p_notification_id uuid
) RETURNS boolean
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  notification public.notifications%ROWTYPE;
  mapped_topic text;
  roles text[];
  preference boolean;
BEGIN
  SELECT * INTO notification
  FROM public.notifications
  WHERE id = p_notification_id;
  IF NOT FOUND THEN
    RETURN false;
  END IF;
  IF notification.type = 'metering_alert' THEN
    IF NOT private.module_enabled(notification.society_id, 'metering') THEN
      RETURN false;
    END IF;
    SELECT membership.roles INTO roles
    FROM public.memberships AS membership
    WHERE membership.society_id = notification.society_id
      AND membership.user_id = notification.user_id
      AND membership.status = 'active';
    RETURN FOUND AND 'admin' = ANY(roles);
  END IF;
  mapped_topic := private.staff_topic_for_type(notification.type);
  IF mapped_topic IS NULL THEN
    RETURN true;
  END IF;
  IF mapped_topic = 'inspection_recheck' THEN
    IF NOT private.module_enabled(notification.society_id, 'service_request')
    THEN
      RETURN false;
    END IF;
  ELSIF NOT private.module_enabled(notification.society_id, 'staff') THEN
    RETURN false;
  END IF;
  SELECT membership.roles INTO roles
  FROM public.memberships AS membership
  WHERE membership.society_id = notification.society_id
    AND membership.user_id = notification.user_id
    AND membership.status = 'active';
  IF NOT FOUND THEN
    RETURN false;
  END IF;
  SELECT push_enabled INTO preference
  FROM public.notification_topic_preferences
  WHERE society_id = notification.society_id
    AND user_id = notification.user_id
    AND topic = mapped_topic;
  RETURN COALESCE(
    preference,
    private.staff_topic_defaults(
      CASE WHEN 'resident' = ANY(roles) THEN 'resident' ELSE 'internal' END,
      mapped_topic
    )
  );
END;
$$;

ALTER FUNCTION public.metering_resource_save(
  uuid, uuid, text, text, text, text, text, numeric, text, numeric,
  text, boolean, integer, uuid, text
) SET SCHEMA private;

CREATE FUNCTION public.metering_resource_save(
  p_society_id uuid,
  p_resource_id uuid,
  p_label text,
  p_site text,
  p_resource_kind text,
  p_source_kind text,
  p_unit text,
  p_tank_capacity numeric,
  p_threshold_kind text,
  p_threshold_value numeric,
  p_source_reference text,
  p_active boolean,
  p_expected_version integer,
  p_client_request_id uuid,
  p_request_id text
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM set_config('homeish.metering_request_id', p_request_id, true);
  RETURN private.metering_resource_save(
    p_society_id, p_resource_id, p_label, p_site, p_resource_kind,
    p_source_kind, p_unit, p_tank_capacity, p_threshold_kind,
    p_threshold_value, p_source_reference, p_active, p_expected_version,
    p_client_request_id, p_request_id
  );
END;
$$;

ALTER FUNCTION public.metering_resource_import_confirm(
  uuid, jsonb, timestamptz, uuid, text
) SET SCHEMA private;

CREATE FUNCTION public.metering_resource_import_confirm(
  p_society_id uuid,
  p_rows jsonb,
  p_previewed_at timestamptz,
  p_client_request_id uuid,
  p_request_id text
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM set_config('homeish.metering_request_id', p_request_id, true);
  RETURN private.metering_resource_import_confirm(
    p_society_id, p_rows, p_previewed_at, p_client_request_id, p_request_id
  );
END;
$$;

REVOKE ALL ON FUNCTION private.metering_resource_reset_validate()
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.metering_resource_comparison_evaluate(
  uuid, uuid, boolean
)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.metering_resource_comparison_refresh()
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.metering_resource_threshold_refresh()
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.metering_resource_cumulative_sequence_validate(
  uuid, uuid
) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.metering_resource_sequence_refresh()
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.metering_resource_save(
  uuid, uuid, text, text, text, text, text, numeric, text, numeric,
  text, boolean, integer, uuid, text
) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.metering_resource_import_confirm(
  uuid, jsonb, timestamptz, uuid, text
) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.metering_resource_save(
  uuid, uuid, text, text, text, text, text, numeric, text, numeric,
  text, boolean, integer, uuid, text
) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.metering_resource_save(
  uuid, uuid, text, text, text, text, text, numeric, text, numeric,
  text, boolean, integer, uuid, text
) TO authenticated;
REVOKE ALL ON FUNCTION public.metering_resource_import_confirm(
  uuid, jsonb, timestamptz, uuid, text
) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.metering_resource_import_confirm(
  uuid, jsonb, timestamptz, uuid, text
) TO authenticated;
