-- Complete reviewed Away schedules, source decisions and recovery.

CREATE TABLE public.away_schedule_reviews (
  id uuid PRIMARY KEY DEFAULT extensions.gen_random_uuid(),
  society_id uuid NOT NULL,
  unit_id uuid NOT NULL,
  schedule_id uuid NOT NULL,
  review_purpose text NOT NULL
    CHECK (review_purpose IN ('new', 'extension', 'edit', 'reconfirm', 'start_now')),
  preview_fingerprint text NOT NULL
    CHECK (char_length(preview_fingerprint) = 32),
  periods jsonb NOT NULL,
  source_versions jsonb NOT NULL DEFAULT '{}'::jsonb,
  confirmed_nobody_home boolean NOT NULL CHECK (confirmed_nobody_home),
  reviewed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  reviewed_by uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  client_request_id uuid NOT NULL,
  request_id text NOT NULL CHECK (char_length(request_id) BETWEEN 1 AND 128),
  CONSTRAINT away_schedule_review_unit_fkey
    FOREIGN KEY (society_id, unit_id)
    REFERENCES public.units (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT away_schedule_review_schedule_fkey
    FOREIGN KEY (society_id, schedule_id)
    REFERENCES public.away_schedules (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT away_schedule_review_periods_check CHECK (
    jsonb_typeof(periods) = 'array'
  ),
  CONSTRAINT away_schedule_review_sources_check CHECK (
    jsonb_typeof(source_versions) = 'object'
  ),
  UNIQUE (society_id, reviewed_by, client_request_id),
  UNIQUE (society_id, id)
);
CREATE INDEX away_schedule_review_schedule_idx
  ON public.away_schedule_reviews (society_id, schedule_id, reviewed_at DESC);
CREATE INDEX away_schedule_review_unit_idx
  ON public.away_schedule_reviews (society_id, unit_id, reviewed_at DESC);

CREATE TABLE public.away_source_decisions (
  id uuid PRIMARY KEY DEFAULT extensions.gen_random_uuid(),
  society_id uuid NOT NULL,
  unit_id uuid NOT NULL,
  schedule_id uuid NOT NULL,
  source_kind text NOT NULL
    CHECK (source_kind IN (
      'visitor_pass', 'frequent_visitor', 'worker_pass', 'delivery', 'module'
    )),
  source_id uuid,
  decision text NOT NULL CHECK (
    decision IN (
      'keep', 'cancel', 'block', 'wait', 'return', 'desk', 'allowed'
    )
  ),
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL,
  active boolean NOT NULL DEFAULT true,
  reviewed_by uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  client_request_id uuid NOT NULL,
  request_id text NOT NULL CHECK (char_length(request_id) BETWEEN 1 AND 128),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  CONSTRAINT away_source_decision_dates_check CHECK (ends_at > starts_at),
  CONSTRAINT away_source_decision_unit_fkey
    FOREIGN KEY (society_id, unit_id)
    REFERENCES public.units (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT away_source_decision_schedule_fkey
    FOREIGN KEY (society_id, schedule_id)
    REFERENCES public.away_schedules (society_id, id) ON DELETE RESTRICT,
  UNIQUE (society_id, reviewed_by, client_request_id),
  UNIQUE (society_id, id)
);
CREATE INDEX away_source_decision_schedule_idx
  ON public.away_source_decisions (
    society_id, schedule_id, active, starts_at, ends_at
  );
CREATE INDEX away_source_decision_source_idx
  ON public.away_source_decisions (
    society_id, source_kind, source_id, active, starts_at, ends_at
  );

ALTER TABLE public.away_schedule_reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.away_source_decisions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.away_schedule_reviews, public.away_source_decisions
  FROM PUBLIC, anon, authenticated, service_role;
CREATE POLICY away_schedule_review_private
  ON public.away_schedule_reviews
  FOR ALL TO authenticated USING (false) WITH CHECK (false);
CREATE POLICY away_source_decision_private
  ON public.away_source_decisions
  FOR ALL TO authenticated USING (false) WITH CHECK (false);
CREATE TRIGGER away_schedule_review_no_change
  BEFORE UPDATE OR DELETE ON public.away_schedule_reviews
  FOR EACH ROW EXECUTE FUNCTION private.reject_append_only_mutation();
CREATE TRIGGER away_source_decision_no_delete
  BEFORE DELETE ON public.away_source_decisions
  FOR EACH ROW EXECUTE FUNCTION private.reject_append_only_mutation();

CREATE FUNCTION private.away_schedule_preview_build(
  p_society_id uuid,
  p_unit_id uuid,
  p_periods jsonb,
  p_exclude_period_ids uuid[] DEFAULT '{}'::uuid[]
) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  normalized jsonb;
  existing jsonb;
  source_versions jsonb;
  row_period record;
  continuous_start timestamptz;
  continuous_end timestamptz;
  longest_seconds bigint := 0;
  proposed_seconds bigint := 0;
  current_coverage boolean := false;
  next_start timestamptz;
  pass_count integer := 0;
  frequent_count integer := 0;
  pending_delivery_count integer := 0;
BEGIN
  IF p_unit_id IS NULL
    OR NOT private.away_enabled(p_society_id)
    OR NOT private.has_role(p_society_id, ARRAY['resident']::text[])
    OR NOT (
      SELECT COALESCE((eligibility ->> 'canRead')::boolean, false)
      FROM public.household_flat_eligibility_get(
        p_society_id, p_unit_id
      ) AS eligibility
    )
    OR jsonb_typeof(p_periods) <> 'array'
    OR jsonb_array_length(p_periods) NOT BETWEEN 1 AND 400
  THEN
    RAISE EXCEPTION 'Choose one eligible flat and reviewed finite occurrences.'
      USING ERRCODE = '42501';
  END IF;
  SELECT COALESCE(jsonb_agg(
    jsonb_build_object(
      'startsAt', value ->> 'startsAt',
      'endsAt', value ->> 'endsAt'
    ) ORDER BY (value ->> 'startsAt')::timestamptz, value ->> 'endsAt'
  ), '[]'::jsonb) INTO normalized
  FROM jsonb_array_elements(p_periods) AS item(value);
  IF EXISTS (
    SELECT 1
    FROM jsonb_array_elements(normalized) AS item(value)
    WHERE (value ->> 'startsAt') IS NULL
      OR (value ->> 'endsAt') IS NULL
      OR (value ->> 'startsAt')::timestamptz >= (value ->> 'endsAt')::timestamptz
      OR (value ->> 'startsAt')::timestamptz
        > clock_timestamp() + interval '1 year'
  ) THEN
    RAISE EXCEPTION 'Review finite society-local periods within one year.'
      USING ERRCODE = '22023';
  END IF;
  IF (
    SELECT count(*)
    FROM (
      SELECT DISTINCT value ->> 'startsAt', value ->> 'endsAt'
      FROM jsonb_array_elements(normalized) AS item(value)
    ) AS distinct_periods
  ) <> jsonb_array_length(normalized) THEN
    RAISE EXCEPTION 'Each Away occurrence can appear only once in a review.'
      USING ERRCODE = '22023';
  END IF;
  SELECT COALESCE(jsonb_agg(
    jsonb_build_object(
      'id', period.id,
      'startsAt', period.starts_at,
      'endsAt', period.ends_at,
      'version', period.version
    ) ORDER BY period.starts_at, period.id
  ), '[]'::jsonb) INTO existing
  FROM public.away_periods AS period
  WHERE period.society_id = p_society_id
    AND period.unit_id = p_unit_id
    AND period.status IN ('scheduled', 'active')
    AND period.ends_at > clock_timestamp()
    AND NOT (period.id = ANY(p_exclude_period_ids));
  FOR row_period IN
    SELECT starts_at, ends_at
    FROM (
      SELECT
        (value ->> 'startsAt')::timestamptz AS starts_at,
        (value ->> 'endsAt')::timestamptz AS ends_at
      FROM jsonb_array_elements(normalized) AS item(value)
      UNION ALL
      SELECT
        (value ->> 'startsAt')::timestamptz,
        (value ->> 'endsAt')::timestamptz
      FROM jsonb_array_elements(existing) AS item(value)
    ) AS periods
    ORDER BY starts_at, ends_at
  LOOP
    IF continuous_start IS NULL OR row_period.starts_at > continuous_end THEN
      continuous_start := row_period.starts_at;
      continuous_end := row_period.ends_at;
    ELSE
      continuous_end := greatest(continuous_end, row_period.ends_at);
    END IF;
    longest_seconds := greatest(
      longest_seconds,
      extract(epoch FROM (continuous_end - continuous_start))::bigint
    );
  END LOOP;
  SELECT COALESCE(sum(
    extract(epoch FROM (
      (value ->> 'endsAt')::timestamptz
        - (value ->> 'startsAt')::timestamptz
    ))::bigint
  ), 0) INTO proposed_seconds
  FROM jsonb_array_elements(normalized) AS item(value);
  SELECT min((value ->> 'startsAt')::timestamptz) INTO next_start
  FROM jsonb_array_elements(normalized) AS item(value)
  WHERE (value ->> 'startsAt')::timestamptz > clock_timestamp();
  SELECT EXISTS (
    SELECT 1
    FROM jsonb_array_elements(normalized) AS item(value)
    WHERE (value ->> 'startsAt')::timestamptz <= clock_timestamp()
      AND (value ->> 'endsAt')::timestamptz > clock_timestamp()
  ) OR EXISTS (
    SELECT 1
    FROM jsonb_array_elements(existing) AS item(value)
    WHERE (value ->> 'startsAt')::timestamptz <= clock_timestamp()
      AND (value ->> 'endsAt')::timestamptz > clock_timestamp()
  ) INTO current_coverage;
  SELECT count(*) INTO pass_count
  FROM public.visitor_pre_approvals AS pass
  WHERE pass.society_id = p_society_id
    AND pass.unit_id = p_unit_id
    AND pass.status = 'active'
    AND EXISTS (
      SELECT 1
      FROM jsonb_array_elements(normalized) AS proposed(value)
      WHERE pass.valid_from < (proposed.value ->> 'endsAt')::timestamptz
        AND pass.valid_to > (proposed.value ->> 'startsAt')::timestamptz
    );
  SELECT count(*) INTO frequent_count
  FROM public.visitor_frequent_visitors AS visitor
  WHERE visitor.society_id = p_society_id
    AND visitor.unit_id = p_unit_id;
  SELECT count(*) INTO pending_delivery_count
  FROM public.delivery_entries AS delivery
  WHERE delivery.society_id = p_society_id
    AND delivery.unit_id = p_unit_id
    AND delivery.status = 'pending_response'
    AND delivery.respond_by > clock_timestamp();
  SELECT jsonb_build_object(
    'visitorPasses', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'id', pass.id,
        'version', pass.updated_at
      ) ORDER BY pass.id)
      FROM public.visitor_pre_approvals AS pass
      WHERE pass.society_id = p_society_id
        AND pass.unit_id = p_unit_id
        AND pass.status = 'active'
        AND EXISTS (
          SELECT 1
          FROM jsonb_array_elements(normalized) AS proposed(value)
          WHERE pass.valid_from < (proposed.value ->> 'endsAt')::timestamptz
            AND pass.valid_to > (proposed.value ->> 'startsAt')::timestamptz
        )
        AND NOT EXISTS (
          SELECT 1
          FROM public.repair_visits AS repair_visit
          WHERE repair_visit.society_id = pass.society_id
            AND repair_visit.pass_approval_id = pass.id
        )
    ), '[]'::jsonb),
    'workerPasses', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'id', pass.id,
        'name', left(request.description, 120),
        'startsAt', visit.proposed_from,
        'endsAt', visit.proposed_to
      ) ORDER BY visit.proposed_from, visit.id)
      FROM public.repair_visits AS visit
      JOIN public.request_repairs AS repair
        ON repair.society_id = visit.society_id
        AND repair.id = visit.repair_id
      JOIN public.service_requests AS request
        ON request.society_id = repair.society_id
        AND request.id = repair.primary_request_id
      JOIN public.visitor_pre_approvals AS pass
        ON pass.society_id = visit.society_id
        AND pass.id = visit.pass_approval_id
      WHERE visit.society_id = p_society_id
        AND request.unit_id = p_unit_id
        AND visit.state IN ('proposed', 'confirmed')
        AND pass.status = 'active'
        AND EXISTS (
          SELECT 1
          FROM jsonb_array_elements(normalized) AS proposed(value)
          WHERE visit.proposed_from
              < (proposed.value ->> 'endsAt')::timestamptz
            AND visit.proposed_to
              > (proposed.value ->> 'startsAt')::timestamptz
        )
    ), '[]'::jsonb),
    'pendingDeliveries', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'id', delivery.id,
        'version', delivery.updated_at
      ) ORDER BY delivery.id)
      FROM public.delivery_entries AS delivery
      WHERE delivery.society_id = p_society_id
        AND delivery.unit_id = p_unit_id
        AND delivery.status = 'pending_response'
        AND delivery.respond_by > clock_timestamp()
    ), '[]'::jsonb)
  ) INTO source_versions;
  RETURN jsonb_build_object(
    'periods', normalized,
    'existingPeriods', existing,
    'continuousDays', round(longest_seconds / 86400.0, 2),
    'proposedDays', round(proposed_seconds / 86400.0, 2),
    'requiresExtension', longest_seconds > 90 * 86400,
    'current', current_coverage,
    'nextStart', next_start,
    'sources', jsonb_build_object(
      'visitorPasses', pass_count,
      'frequentVisitors', frequent_count,
      'pendingDeliveries', pending_delivery_count
    ),
    'sourceOptions', jsonb_build_object(
      'visitorPasses', COALESCE((
        SELECT jsonb_agg(jsonb_build_object(
          'id', pass.id,
          'name', pass.visitor_name,
          'startsAt', pass.valid_from,
          'endsAt', pass.valid_to
        ) ORDER BY pass.valid_from, pass.id)
        FROM public.visitor_pre_approvals AS pass
        WHERE pass.society_id = p_society_id
          AND pass.unit_id = p_unit_id
          AND pass.status = 'active'
          AND EXISTS (
            SELECT 1
            FROM jsonb_array_elements(normalized) AS proposed(value)
            WHERE pass.valid_from < (proposed.value ->> 'endsAt')::timestamptz
              AND pass.valid_to > (proposed.value ->> 'startsAt')::timestamptz
          )
          AND NOT EXISTS (
            SELECT 1
            FROM public.repair_visits AS repair_visit
            WHERE repair_visit.society_id = pass.society_id
              AND repair_visit.pass_approval_id = pass.id
          )
      ), '[]'::jsonb),
      'frequentVisitors', COALESCE((
        SELECT jsonb_agg(jsonb_build_object(
          'id', visitor.id,
          'name', visitor.visitor_name
        ) ORDER BY lower(visitor.visitor_name), visitor.id)
        FROM public.visitor_frequent_visitors AS visitor
        WHERE visitor.society_id = p_society_id
          AND visitor.unit_id = p_unit_id
      ), '[]'::jsonb),
      'workerPasses', COALESCE((
        SELECT jsonb_agg(jsonb_build_object(
          'id', pass.id,
          'name', left(request.description, 120),
          'startsAt', visit.proposed_from,
          'endsAt', visit.proposed_to
        ) ORDER BY visit.proposed_from, visit.id)
        FROM public.repair_visits AS visit
        JOIN public.request_repairs AS repair
          ON repair.society_id = visit.society_id
          AND repair.id = visit.repair_id
        JOIN public.service_requests AS request
          ON request.society_id = repair.society_id
          AND request.id = repair.primary_request_id
        JOIN public.visitor_pre_approvals AS pass
          ON pass.society_id = visit.society_id
          AND pass.id = visit.pass_approval_id
        WHERE visit.society_id = p_society_id
          AND request.unit_id = p_unit_id
          AND visit.state IN ('proposed', 'confirmed')
          AND pass.status = 'active'
          AND EXISTS (
            SELECT 1
            FROM jsonb_array_elements(normalized) AS proposed(value)
            WHERE visit.proposed_from
                < (proposed.value ->> 'endsAt')::timestamptz
              AND visit.proposed_to
                > (proposed.value ->> 'startsAt')::timestamptz
          )
      ), '[]'::jsonb),
      'pendingDeliveries', COALESCE((
        SELECT jsonb_agg(jsonb_build_object(
          'id', delivery.id,
          'name', delivery.company,
          'deliveryType', delivery.delivery_type,
          'respondBy', delivery.respond_by
        ) ORDER BY delivery.respond_by, delivery.id)
        FROM public.delivery_entries AS delivery
        WHERE delivery.society_id = p_society_id
          AND delivery.unit_id = p_unit_id
          AND delivery.status = 'pending_response'
          AND delivery.respond_by > clock_timestamp()
      ), '[]'::jsonb)
    ),
    'sourceVersions', source_versions,
    'fingerprint', md5(jsonb_build_object(
      'date', private.preservation_today(p_society_id),
      'unitId', p_unit_id,
      'periods', normalized,
      'existing', existing,
      'sources', source_versions
    )::text)
  );
END;
$$;
REVOKE ALL ON FUNCTION private.away_schedule_preview_build(
  uuid, uuid, jsonb, uuid[]
) FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION public.away_schedule_review(
  p_society_id uuid,
  p_unit_id uuid,
  p_periods jsonb
) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  RETURN private.away_schedule_preview_build(
    p_society_id, p_unit_id, p_periods, '{}'::uuid[]
  );
END;
$$;
REVOKE ALL ON FUNCTION public.away_schedule_review(uuid, uuid, jsonb)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.away_schedule_review(uuid, uuid, jsonb)
  TO authenticated;

CREATE FUNCTION public.away_schedule_save_reviewed(
  p_society_id uuid,
  p_unit_id uuid,
  p_repeat_kind text,
  p_periods jsonb,
  p_review_purpose text,
  p_preview_fingerprint text,
  p_nobody_home_confirmed boolean,
  p_client_request_id uuid,
  p_request_id text,
  p_source_decisions jsonb DEFAULT '[]'::jsonb
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  eligibility jsonb;
  preview jsonb;
  original_membership_ids uuid[];
  result_schedule_id uuid;
  row_value jsonb;
  source_row record;
  source_delivery public.delivery_entries;
BEGIN
  PERFORM pg_advisory_xact_lock(
    hashtext('away-flat'), hashtext(p_society_id::text || ':' || p_unit_id::text)
  );
  eligibility := public.household_flat_eligibility_get(
    p_society_id, p_unit_id
  );
  IF COALESCE((eligibility ->> 'canRead')::boolean, false) IS NOT true
    OR NOT private.has_role(p_society_id, ARRAY['resident']::text[])
    OR NOT p_nobody_home_confirmed
    OR p_repeat_kind NOT IN ('once', 'weekly', 'alternate_week', 'monthly', 'custom')
    OR p_review_purpose NOT IN ('new', 'extension', 'reconfirm', 'start_now')
  THEN
    RAISE EXCEPTION 'Confirm an eligible empty flat before saving Away.'
      USING ERRCODE = '42501';
  END IF;
  SELECT review.schedule_id INTO result_schedule_id
  FROM public.away_schedule_reviews AS review
  WHERE review.society_id = p_society_id
    AND review.reviewed_by = auth.uid()
    AND review.client_request_id = p_client_request_id;
  IF result_schedule_id IS NOT NULL THEN
    RETURN result_schedule_id;
  END IF;
  preview := private.away_schedule_preview_build(
    p_society_id, p_unit_id, p_periods, '{}'::uuid[]
  );
  IF preview ->> 'fingerprint' IS DISTINCT FROM p_preview_fingerprint THEN
    RAISE EXCEPTION 'Away coverage or a linked decision changed. Review it again.'
      USING ERRCODE = '40001';
  END IF;
  IF COALESCE((preview ->> 'requiresExtension')::boolean, false)
    AND p_review_purpose <> 'extension'
  THEN
    RAISE EXCEPTION 'This uninterrupted coverage needs a separate extension review.'
      USING ERRCODE = '22023';
  END IF;
  IF p_review_purpose = 'extension'
    AND (preview ->> 'proposedDays')::numeric > 90
  THEN
    RAISE EXCEPTION 'One reviewed extension is limited to 90 additional days.'
      USING ERRCODE = '22023';
  END IF;
  IF p_review_purpose = 'start_now'
    AND NOT EXISTS (
      SELECT 1
      FROM jsonb_array_elements(preview -> 'periods') AS period(value)
      WHERE (value ->> 'startsAt')::timestamptz <= clock_timestamp()
        AND (value ->> 'startsAt')::timestamptz
          >= clock_timestamp() - interval '5 minutes'
    )
  THEN
    RAISE EXCEPTION 'Start now requires a current reviewed occurrence.'
      USING ERRCODE = '22023';
  END IF;
  SELECT array_agg(membership.id ORDER BY membership.id)
  INTO original_membership_ids
  FROM public.unit_occupants AS occupant
  JOIN public.memberships AS membership
    ON membership.society_id = occupant.society_id
    AND membership.id = occupant.membership_id
  WHERE occupant.society_id = p_society_id
    AND occupant.unit_id = p_unit_id
    AND occupant.status = 'active'
    AND membership.status = 'active';
  INSERT INTO public.away_schedules (
    society_id, unit_id, repeat_kind, original_membership_ids,
    created_by, client_request_id, request_id
  ) VALUES (
    p_society_id, p_unit_id, p_repeat_kind, original_membership_ids,
    auth.uid(), p_client_request_id, p_request_id
  )
  RETURNING id INTO result_schedule_id;
  FOR row_value IN
    SELECT value
    FROM jsonb_array_elements(preview -> 'periods')
  LOOP
    INSERT INTO public.away_periods (
      society_id, schedule_id, unit_id, starts_at, ends_at, status
    ) VALUES (
      p_society_id, result_schedule_id, p_unit_id,
      (row_value ->> 'startsAt')::timestamptz,
      (row_value ->> 'endsAt')::timestamptz,
      CASE
        WHEN (row_value ->> 'startsAt')::timestamptz <= clock_timestamp()
          AND (row_value ->> 'endsAt')::timestamptz > clock_timestamp()
          THEN 'active'
        ELSE 'scheduled'
      END
    );
  END LOOP;
  UPDATE public.away_schedules
  SET
    status = CASE WHEN EXISTS (
      SELECT 1
      FROM public.away_periods
      WHERE schedule_id = result_schedule_id AND status = 'active'
    ) THEN 'active' ELSE 'scheduled' END,
    version = version + 1
  WHERE society_id = p_society_id AND id = result_schedule_id;
  INSERT INTO public.away_schedule_reviews (
    society_id, unit_id, schedule_id, review_purpose,
    preview_fingerprint, periods, source_versions,
    confirmed_nobody_home, reviewed_by, client_request_id, request_id
  ) VALUES (
    p_society_id, p_unit_id, result_schedule_id, p_review_purpose,
    p_preview_fingerprint, preview -> 'periods',
    preview -> 'sourceVersions', true, auth.uid(),
    p_client_request_id, p_request_id
  );
  PERFORM private.create_notification(
    p_society_id, membership.user_id, 'away_schedule_changed',
    'Away plan changed',
    'Open the private Away page to review exact occurrences and current permissions.',
    'away_schedule', result_schedule_id, p_request_id || ':' || membership.id::text
  )
  FROM public.unit_occupants AS occupant
  JOIN public.memberships AS membership
    ON membership.society_id = occupant.society_id
    AND membership.id = occupant.membership_id
  WHERE occupant.society_id = p_society_id
    AND occupant.unit_id = p_unit_id
    AND occupant.status = 'active'
    AND membership.status = 'active';
  IF jsonb_typeof(p_source_decisions) <> 'array'
    OR jsonb_array_length(p_source_decisions) > 500
  THEN
    RAISE EXCEPTION 'Invalid Away source decision set.' USING ERRCODE = '22023';
  END IF;
  FOR source_row IN
    SELECT *
    FROM jsonb_to_recordset(p_source_decisions) AS source(
      "sourceKind" text,
      "sourceId" uuid,
      decision text,
      "startsAt" timestamptz,
      "endsAt" timestamptz
    )
  LOOP
    IF source_row."sourceKind" NOT IN (
      'visitor_pass', 'frequent_visitor', 'worker_pass', 'delivery', 'module'
    ) OR source_row.decision NOT IN (
      'keep', 'cancel', 'block', 'wait', 'return', 'desk'
    )
      OR source_row."startsAt" >= source_row."endsAt"
    THEN
      RAISE EXCEPTION 'Choose a valid Keep, Cancel or Block decision.'
        USING ERRCODE = '22023';
    END IF;
    IF source_row."sourceKind" IN ('visitor_pass', 'worker_pass') THEN
      IF NOT EXISTS (
        SELECT 1
        FROM public.visitor_pre_approvals AS pass
        WHERE pass.society_id = p_society_id
          AND pass.unit_id = p_unit_id
          AND pass.id = source_row."sourceId"
          AND pass.status = 'active'
      ) THEN
        RAISE EXCEPTION 'Visitor pass decision changed.' USING ERRCODE = '40001';
      END IF;
      IF source_row.decision = 'cancel' THEN
        UPDATE public.visitor_pre_approvals
        SET status = 'cancelled', updated_at = clock_timestamp(), updated_by = auth.uid()
        WHERE society_id = p_society_id
          AND id = source_row."sourceId"
          AND unit_id = p_unit_id
          AND status = 'active';
      END IF;
    ELSIF source_row."sourceKind" = 'frequent_visitor' THEN
      IF NOT EXISTS (
        SELECT 1
        FROM public.visitor_frequent_visitors AS visitor
        WHERE visitor.society_id = p_society_id
          AND visitor.unit_id = p_unit_id
          AND visitor.id = source_row."sourceId"
      ) THEN
        RAISE EXCEPTION 'Frequent visitor decision changed.'
          USING ERRCODE = '40001';
      END IF;
      IF source_row.decision = 'cancel' THEN
        DELETE FROM public.visitor_frequent_visitors
        WHERE society_id = p_society_id
          AND id = source_row."sourceId"
          AND unit_id = p_unit_id;
      END IF;
    ELSIF source_row."sourceKind" = 'delivery' THEN
      IF source_row.decision NOT IN ('wait', 'return', 'desk') THEN
        RAISE EXCEPTION 'Choose Wait, Return or verified desk receipt for delivery.'
          USING ERRCODE = '22023';
      END IF;
      SELECT * INTO source_delivery
      FROM public.delivery_entries AS delivery
      WHERE delivery.society_id = p_society_id
        AND delivery.id = source_row."sourceId"
        AND delivery.unit_id = p_unit_id
        AND delivery.status = 'pending_response'
        AND delivery.respond_by > clock_timestamp()
      FOR UPDATE;
      IF NOT FOUND THEN
        RAISE EXCEPTION 'Delivery decision changed.' USING ERRCODE = '40001';
      END IF;
      IF source_row.decision = 'return' THEN
        UPDATE public.delivery_entries
        SET
          status = 'denied',
          decision_source = 'resident',
          decided_by = auth.uid(),
          decided_at = clock_timestamp()
        WHERE society_id = p_society_id
          AND id = source_row."sourceId";
      ELSIF source_row.decision = 'desk' THEN
        IF NOT EXISTS (
          SELECT 1
          FROM public.delivery_custody_cutovers AS cutover
          WHERE cutover.society_id = p_society_id
        ) OR NOT EXISTS (
          SELECT 1
          FROM public.delivery_desks AS desk
          WHERE desk.society_id = p_society_id
            AND desk.archived_at IS NULL
        ) THEN
          RAISE EXCEPTION 'A verified delivery desk is not available.'
            USING ERRCODE = '42501';
        END IF;
        UPDATE public.delivery_entries
        SET
          status = 'desk_requested',
          decision_source = 'resident',
          decided_by = auth.uid(),
          decided_at = clock_timestamp()
        WHERE society_id = p_society_id
          AND id = source_row."sourceId";
        PERFORM private.delivery_snapshot_household(
          p_society_id, source_row."sourceId"
        );
      END IF;
    END IF;
    INSERT INTO public.away_source_decisions (
      society_id, unit_id, schedule_id, source_kind, source_id, decision,
      starts_at, ends_at, reviewed_by, client_request_id, request_id
    ) VALUES (
      p_society_id, p_unit_id, result_schedule_id,
      source_row."sourceKind",
      source_row."sourceId",
      source_row.decision,
      source_row."startsAt",
      source_row."endsAt",
      auth.uid(),
      md5(p_client_request_id::text || ':' || source_row."sourceKind"
        || ':' || COALESCE(source_row."sourceId"::text, 'module'))::uuid,
      p_request_id
    );
  END LOOP;
  INSERT INTO public.audit_logs (
    society_id, actor_id, actor_role, action, entity_type, entity_id,
    "after", request_id
  ) VALUES (
    p_society_id, auth.uid(), 'resident', 'away.schedule.reviewed_save',
    'away_schedule', result_schedule_id::text,
    jsonb_build_object(
      'unitId', p_unit_id,
      'purpose', p_review_purpose,
      'periods', jsonb_array_length(preview -> 'periods')
    ),
    p_request_id
  );
  RETURN result_schedule_id;
END;
$$;
REVOKE ALL ON FUNCTION public.away_schedule_save_reviewed(
  uuid, uuid, text, jsonb, text, text, boolean, uuid, text, jsonb
) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.away_schedule_save_reviewed(
  uuid, uuid, text, jsonb, text, text, boolean, uuid, text, jsonb
) TO authenticated;
REVOKE ALL ON FUNCTION public.away_schedule_save(
  uuid, uuid, text, jsonb, uuid, text
) FROM authenticated, anon, service_role, PUBLIC;

CREATE FUNCTION public.away_schedule_edit_review(
  p_society_id uuid,
  p_schedule_id uuid,
  p_period_ids uuid[],
  p_periods jsonb
) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  schedule public.away_schedules;
BEGIN
  SELECT * INTO schedule
  FROM public.away_schedules
  WHERE society_id = p_society_id AND id = p_schedule_id;
  IF NOT FOUND
    OR cardinality(p_period_ids) IS NULL
    OR cardinality(p_period_ids) NOT BETWEEN 1 AND 400
    OR NOT (
      SELECT COALESCE((eligibility ->> 'canRead')::boolean, false)
      FROM public.household_flat_eligibility_get(
        p_society_id, schedule.unit_id
      ) AS eligibility
    )
  THEN
    RAISE EXCEPTION 'Choose future periods from one eligible Away schedule.'
      USING ERRCODE = '42501';
  END IF;
  IF EXISTS (
    SELECT 1
    FROM unnest(p_period_ids) AS selected(id)
    LEFT JOIN public.away_periods AS period
      ON period.society_id = p_society_id
      AND period.schedule_id = p_schedule_id
      AND period.id = selected.id
      AND period.status = 'scheduled'
      AND period.starts_at > clock_timestamp()
    WHERE period.id IS NULL
  ) THEN
    RAISE EXCEPTION 'Only exact future occurrences can be edited.'
      USING ERRCODE = '40001';
  END IF;
  RETURN private.away_schedule_preview_build(
    p_society_id, schedule.unit_id, p_periods, p_period_ids
  );
END;
$$;
REVOKE ALL ON FUNCTION public.away_schedule_edit_review(
  uuid, uuid, uuid[], jsonb
) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.away_schedule_edit_review(
  uuid, uuid, uuid[], jsonb
) TO authenticated;

CREATE FUNCTION public.away_schedule_edit_reviewed(
  p_society_id uuid,
  p_schedule_id uuid,
  p_period_ids uuid[],
  p_periods jsonb,
  p_preview_fingerprint text,
  p_expected_version integer,
  p_client_request_id uuid,
  p_request_id text
) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  schedule public.away_schedules;
  preview jsonb;
  row_value jsonb;
  existing_schedule_id uuid;
BEGIN
  SELECT * INTO schedule
  FROM public.away_schedules
  WHERE society_id = p_society_id AND id = p_schedule_id
  FOR UPDATE;
  IF NOT FOUND OR schedule.version IS DISTINCT FROM p_expected_version
    OR NOT (
      SELECT COALESCE((eligibility ->> 'canRead')::boolean, false)
      FROM public.household_flat_eligibility_get(
        p_society_id, schedule.unit_id
      ) AS eligibility
    )
  THEN
    RAISE EXCEPTION 'Away schedule authority changed.' USING ERRCODE = '40001';
  END IF;
  PERFORM pg_advisory_xact_lock(
    hashtext('away-flat'),
    hashtext(p_society_id::text || ':' || schedule.unit_id::text)
  );
  SELECT schedule_review.schedule_id INTO existing_schedule_id
  FROM public.away_schedule_reviews AS schedule_review
  WHERE schedule_review.society_id = p_society_id
    AND schedule_review.reviewed_by = auth.uid()
    AND schedule_review.client_request_id = p_client_request_id;
  IF existing_schedule_id IS NOT NULL THEN
    RETURN;
  END IF;
  preview := private.away_schedule_preview_build(
    p_society_id, schedule.unit_id, p_periods, p_period_ids
  );
  IF preview ->> 'fingerprint' IS DISTINCT FROM p_preview_fingerprint THEN
    RAISE EXCEPTION 'Away coverage changed. Review the edited occurrences again.'
      USING ERRCODE = '40001';
  END IF;
  IF (
    SELECT count(*)
    FROM public.away_periods
    WHERE society_id = p_society_id
      AND schedule_id = p_schedule_id
      AND id = ANY(p_period_ids)
      AND status = 'scheduled'
      AND starts_at > clock_timestamp()
  ) IS DISTINCT FROM cardinality(p_period_ids) THEN
    RAISE EXCEPTION 'One selected future occurrence changed.'
      USING ERRCODE = '40001';
  END IF;
  UPDATE public.away_periods
  SET status = 'cancelled', version = version + 1
  WHERE society_id = p_society_id
    AND schedule_id = p_schedule_id
    AND id = ANY(p_period_ids);
  FOR row_value IN
    SELECT value FROM jsonb_array_elements(preview -> 'periods')
  LOOP
    INSERT INTO public.away_periods (
      society_id, schedule_id, unit_id, starts_at, ends_at
    ) VALUES (
      p_society_id, p_schedule_id, schedule.unit_id,
      (row_value ->> 'startsAt')::timestamptz,
      (row_value ->> 'endsAt')::timestamptz
    );
  END LOOP;
  UPDATE public.away_visits AS visit
  SET
    status = 'revoked',
    revoked_at = clock_timestamp(),
    revoked_by = auth.uid(),
    version = visit.version + 1
  WHERE visit.society_id = p_society_id
    AND visit.schedule_id = p_schedule_id
    AND visit.period_id = ANY(p_period_ids)
    AND visit.status IN ('pending', 'accepted')
    AND NOT EXISTS (
      SELECT 1
      FROM public.away_periods AS replacement
      WHERE replacement.society_id = visit.society_id
        AND replacement.schedule_id = visit.schedule_id
        AND replacement.status = 'scheduled'
        AND replacement.id <> ALL(p_period_ids)
        AND replacement.starts_at <= visit.starts_at
        AND replacement.ends_at >= visit.ends_at
    );
  UPDATE public.away_schedules
  SET version = version + 1
  WHERE society_id = p_society_id AND id = p_schedule_id;
  INSERT INTO public.away_schedule_reviews (
    society_id, unit_id, schedule_id, review_purpose,
    preview_fingerprint, periods, source_versions,
    confirmed_nobody_home, reviewed_by, client_request_id, request_id
  ) VALUES (
    p_society_id, schedule.unit_id, p_schedule_id, 'edit',
    p_preview_fingerprint, preview -> 'periods',
    preview -> 'sourceVersions', true, auth.uid(),
    p_client_request_id, p_request_id
  );
  PERFORM private.create_notification(
    p_society_id, membership.user_id, 'away_schedule_changed',
    'Future Away occurrences changed',
    'Review the exact replacement dates. Unchanged past evidence stays private.',
    'away_schedule', p_schedule_id, p_request_id || ':' || membership.id::text
  )
  FROM public.unit_occupants AS occupant
  JOIN public.memberships AS membership
    ON membership.society_id = occupant.society_id
    AND membership.id = occupant.membership_id
  WHERE occupant.society_id = p_society_id
    AND occupant.unit_id = schedule.unit_id
    AND occupant.status = 'active'
    AND membership.status = 'active';
  INSERT INTO public.audit_logs (
    society_id, actor_id, actor_role, action, entity_type, entity_id,
    "after", request_id
  ) VALUES (
    p_society_id, auth.uid(), 'resident', 'away.schedule.edit',
    'away_schedule', p_schedule_id::text,
    jsonb_build_object(
      'periodIds', p_period_ids,
      'replacementPeriods', jsonb_array_length(preview -> 'periods')
    ),
    p_request_id
  );
END;
$$;
REVOKE ALL ON FUNCTION public.away_schedule_edit_reviewed(
  uuid, uuid, uuid[], jsonb, text, integer, uuid, text
) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.away_schedule_edit_reviewed(
  uuid, uuid, uuid[], jsonb, text, integer, uuid, text
) TO authenticated;

CREATE FUNCTION public.away_flat_return_review(
  p_society_id uuid,
  p_unit_id uuid
) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NOT (
    SELECT COALESCE((eligibility ->> 'canRead')::boolean, false)
    FROM public.household_flat_eligibility_get(
      p_society_id, p_unit_id
    ) AS eligibility
  ) THEN
    RAISE EXCEPTION 'Return review is not available.' USING ERRCODE = '42501';
  END IF;
  RETURN (
    SELECT jsonb_build_object(
      'currentPeriods', COALESCE((
        SELECT jsonb_agg(jsonb_build_object(
          'id', period.id,
          'scheduleId', period.schedule_id,
          'startsAt', period.starts_at,
          'endsAt', period.ends_at,
          'version', period.version
        ) ORDER BY period.starts_at, period.id)
        FROM public.away_periods AS period
        WHERE period.society_id = p_society_id
          AND period.unit_id = p_unit_id
          AND period.status = 'active'
      ), '[]'::jsonb),
      'nextStart', (
        SELECT period.starts_at
        FROM public.away_periods AS period
        WHERE period.society_id = p_society_id
          AND period.unit_id = p_unit_id
          AND period.status = 'scheduled'
          AND period.starts_at > clock_timestamp()
        ORDER BY period.starts_at, period.id
        LIMIT 1
      ),
      'fingerprint', md5(COALESCE((
        SELECT jsonb_agg(jsonb_build_object(
          'id', period.id,
          'status', period.status,
          'startsAt', period.starts_at,
          'endsAt', period.ends_at,
          'version', period.version
        ) ORDER BY period.starts_at, period.id)
        FROM public.away_periods AS period
        WHERE period.society_id = p_society_id
          AND period.unit_id = p_unit_id
          AND period.status IN ('scheduled', 'active')
      ), '[]'::jsonb)::text)
    )
  );
END;
$$;
REVOKE ALL ON FUNCTION public.away_flat_return_review(uuid, uuid)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.away_flat_return_review(uuid, uuid)
  TO authenticated;

CREATE FUNCTION public.away_flat_return(
  p_society_id uuid,
  p_unit_id uuid,
  p_skip_future boolean,
  p_preview_fingerprint text,
  p_request_id text
) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  preview jsonb;
  schedule public.away_schedules;
  return_period_ids uuid[];
BEGIN
  PERFORM pg_advisory_xact_lock(
    hashtext('away-flat'), hashtext(p_society_id::text || ':' || p_unit_id::text)
  );
  preview := public.away_flat_return_review(p_society_id, p_unit_id);
  IF preview ->> 'fingerprint' IS DISTINCT FROM p_preview_fingerprint THEN
    RAISE EXCEPTION 'Away changed after the return review.' USING ERRCODE = '40001';
  END IF;
  SELECT COALESCE(array_agg(period.id), '{}'::uuid[])
  INTO return_period_ids
  FROM public.away_periods AS period
  WHERE period.society_id = p_society_id
    AND period.unit_id = p_unit_id
    AND period.status = 'active';
  UPDATE public.away_periods
  SET
    ends_at = CASE WHEN status = 'active' THEN least(ends_at, clock_timestamp()) ELSE ends_at END,
    status = CASE
      WHEN status = 'active' THEN 'ended'
      WHEN p_skip_future THEN 'cancelled'
      ELSE status
    END,
    version = version + 1
  WHERE society_id = p_society_id
    AND unit_id = p_unit_id
    AND (
      status = 'active'
      OR p_skip_future AND status = 'scheduled'
    );
  UPDATE public.away_visits
  SET
    status = 'revoked',
    revoked_at = clock_timestamp(),
    revoked_by = auth.uid(),
    version = version + 1
  WHERE society_id = p_society_id
    AND unit_id = p_unit_id
    AND status IN ('pending', 'accepted')
    AND (
      period_id = ANY(return_period_ids)
      OR p_skip_future
    )
    ;
  UPDATE public.away_invitations
  SET status = 'withdrawn'
  WHERE society_id = p_society_id
    AND visit_id IN (
      SELECT visit.id
      FROM public.away_visits AS visit
      WHERE visit.society_id = p_society_id
        AND visit.unit_id = p_unit_id
        AND visit.status = 'revoked'
    )
    AND status = 'invited';
  FOR schedule IN
    SELECT *
    FROM public.away_schedules
    WHERE society_id = p_society_id
      AND unit_id = p_unit_id
      AND status IN ('scheduled', 'active')
  LOOP
    UPDATE public.away_schedules
    SET
      status = CASE WHEN EXISTS (
        SELECT 1
        FROM public.away_periods
        WHERE schedule_id = schedule.id
          AND status IN ('scheduled', 'active')
      ) THEN 'scheduled' ELSE 'ended' END,
      ended_at = CASE WHEN NOT EXISTS (
        SELECT 1
        FROM public.away_periods
        WHERE schedule_id = schedule.id
          AND status IN ('scheduled', 'active')
      ) THEN clock_timestamp() ELSE ended_at END,
      version = version + 1
    WHERE society_id = p_society_id AND id = schedule.id;
  END LOOP;
  INSERT INTO public.audit_logs (
    society_id, actor_id, actor_role, action, entity_type, entity_id,
    "after", request_id
  ) VALUES (
    p_society_id, auth.uid(), 'resident', 'away.flat.return',
    'unit', p_unit_id::text,
    jsonb_build_object('skipFuture', p_skip_future),
    p_request_id
  );
  PERFORM private.create_notification(
    p_society_id, membership.user_id, 'away_return',
    'All active Away coverage ended',
    'Future repeats remain scheduled only when you did not skip them.',
    'unit', p_unit_id, p_request_id || ':' || membership.id::text
  )
  FROM public.unit_occupants AS occupant
  JOIN public.memberships AS membership
    ON membership.society_id = occupant.society_id
    AND membership.id = occupant.membership_id
  WHERE occupant.society_id = p_society_id
    AND occupant.unit_id = p_unit_id
    AND occupant.status = 'active'
    AND membership.status = 'active';
END;
$$;
REVOKE ALL ON FUNCTION public.away_flat_return(
  uuid, uuid, boolean, text, text
) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.away_flat_return(
  uuid, uuid, boolean, text, text
) TO authenticated;

ALTER TABLE public.away_invitations
  ALTER COLUMN visit_id DROP NOT NULL,
  ADD COLUMN invitation_kind text NOT NULL DEFAULT 'outside'
    CHECK (invitation_kind IN ('outside', 'neighbour')),
  ADD COLUMN unit_id uuid,
  ADD COLUMN schedule_id uuid,
  ADD COLUMN period_id uuid,
  ADD COLUMN starts_at timestamptz,
  ADD COLUMN ends_at timestamptz,
  ADD COLUMN confirmed_by uuid REFERENCES public.profiles (id) ON DELETE RESTRICT,
  ADD COLUMN confirmed_at timestamptz,
  ADD COLUMN client_request_id uuid,
  ADD COLUMN version integer NOT NULL DEFAULT 1 CHECK (version > 0);

ALTER TABLE public.away_invitations
  ADD CONSTRAINT away_invitation_unit_fkey
    FOREIGN KEY (society_id, unit_id)
    REFERENCES public.units (society_id, id) ON DELETE RESTRICT,
  ADD CONSTRAINT away_invitation_schedule_fkey
    FOREIGN KEY (society_id, schedule_id)
    REFERENCES public.away_schedules (society_id, id) ON DELETE RESTRICT,
  ADD CONSTRAINT away_invitation_period_fkey
    FOREIGN KEY (society_id, period_id)
    REFERENCES public.away_periods (society_id, id) ON DELETE RESTRICT,
  ADD CONSTRAINT away_invitation_kind_scope_check CHECK (
    invitation_kind = 'outside'
      AND visit_id IS NOT NULL
      AND unit_id IS NULL
      AND schedule_id IS NULL
      AND period_id IS NULL
      AND starts_at IS NULL
      AND ends_at IS NULL
    OR invitation_kind = 'neighbour'
      AND unit_id IS NOT NULL
      AND schedule_id IS NOT NULL
      AND period_id IS NOT NULL
      AND starts_at IS NOT NULL
      AND ends_at IS NOT NULL
      AND ends_at > starts_at
      AND client_request_id IS NOT NULL
  );
ALTER TABLE public.away_invitations
  DROP CONSTRAINT away_invitations_status_check,
  ADD CONSTRAINT away_invitations_status_check CHECK (
    status IN ('invited', 'claimed', 'confirmed', 'expired', 'withdrawn')
  );
CREATE UNIQUE INDEX away_invitation_neighbour_request_idx
  ON public.away_invitations (
    society_id, created_by, client_request_id
  ) WHERE invitation_kind = 'neighbour';
CREATE INDEX away_invitation_neighbour_scope_idx
  ON public.away_invitations (
    society_id, unit_id, status, expires_at
  ) WHERE invitation_kind = 'neighbour';

CREATE FUNCTION public.away_neighbour_invitation_issue(
  p_society_id uuid,
  p_schedule_id uuid,
  p_period_id uuid,
  p_starts_at timestamptz,
  p_ends_at timestamptz,
  p_token_hash text,
  p_client_request_id uuid,
  p_request_id text
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  period public.away_periods;
  result_id uuid;
BEGIN
  SELECT * INTO period
  FROM public.away_periods
  WHERE society_id = p_society_id
    AND schedule_id = p_schedule_id
    AND id = p_period_id
  FOR UPDATE;
  PERFORM pg_advisory_xact_lock(
    hashtext('away-flat'),
    hashtext(p_society_id::text || ':' || period.unit_id::text)
  );
  IF NOT FOUND
    OR NOT (
      SELECT COALESCE((eligibility ->> 'canRead')::boolean, false)
      FROM public.household_flat_eligibility_get(
        p_society_id, period.unit_id
      ) AS eligibility
    )
    OR period.status NOT IN ('scheduled', 'active')
    OR p_starts_at < period.starts_at
    OR p_ends_at > period.ends_at
    OR p_starts_at <= clock_timestamp()
    OR char_length(p_token_hash) <> 64
  THEN
    RAISE EXCEPTION 'Private neighbour invitation is not available.'
      USING ERRCODE = '42501';
  END IF;
  IF EXISTS (
    SELECT 1
    FROM public.away_visits AS overlapping
    WHERE overlapping.society_id = p_society_id
      AND overlapping.unit_id = period.unit_id
      AND overlapping.visit_kind <> 'helper'
      AND overlapping.status IN ('pending', 'accepted')
      AND overlapping.starts_at < p_ends_at
      AND overlapping.ends_at > p_starts_at
  ) THEN
    RAISE EXCEPTION 'Only one non-helper caretaker is allowed at a time.'
      USING ERRCODE = '23514';
  END IF;
  INSERT INTO public.away_invitations (
    society_id, visit_id, invitation_kind, unit_id, schedule_id,
    period_id, starts_at, ends_at, token_hash, expires_at,
    created_by, client_request_id, request_id
  ) VALUES (
    p_society_id, NULL, 'neighbour', period.unit_id, p_schedule_id,
    p_period_id, p_starts_at, p_ends_at, p_token_hash,
    least(clock_timestamp() + interval '24 hours', p_starts_at),
    auth.uid(), p_client_request_id, p_request_id
  )
  ON CONFLICT (token_hash) DO NOTHING
  RETURNING id INTO result_id;
  IF result_id IS NULL THEN
    SELECT id INTO result_id
    FROM public.away_invitations
    WHERE society_id = p_society_id
      AND created_by = auth.uid()
      AND client_request_id = p_client_request_id;
  END IF;
  RETURN result_id;
END;
$$;
REVOKE ALL ON FUNCTION public.away_neighbour_invitation_issue(
  uuid, uuid, uuid, timestamptz, timestamptz, text, uuid, text
) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.away_neighbour_invitation_issue(
  uuid, uuid, uuid, timestamptz, timestamptz, text, uuid, text
) TO authenticated;

CREATE FUNCTION public.away_neighbour_invitation_claim(
  p_society_id uuid,
  p_token_hash text,
  p_request_id text
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  invitation public.away_invitations;
  membership public.memberships;
BEGIN
  SELECT * INTO invitation
  FROM public.away_invitations
  WHERE society_id = p_society_id
    AND invitation_kind = 'neighbour'
    AND token_hash = p_token_hash
    AND status = 'invited'
    AND expires_at > clock_timestamp()
  FOR UPDATE;
  SELECT * INTO membership
  FROM public.memberships
  WHERE society_id = p_society_id
    AND user_id = auth.uid()
    AND status = 'active'
    AND 'resident' = ANY(roles)
    AND adult_declared_at IS NOT NULL
    AND EXISTS (
      SELECT 1
      FROM public.unit_occupants AS occupant
      WHERE occupant.society_id = memberships.society_id
        AND occupant.membership_id = memberships.id
        AND occupant.unit_id <> invitation.unit_id
        AND occupant.status = 'active'
    );
  IF invitation.id IS NULL OR membership.id IS NULL
    OR invitation.created_by = auth.uid()
  THEN
    RAISE EXCEPTION 'Private neighbour invitation cannot be claimed.'
      USING ERRCODE = '42501';
  END IF;
  UPDATE public.away_invitations
  SET
    recipient_membership_id = membership.id,
    status = 'claimed',
    version = version + 1
  WHERE society_id = p_society_id AND id = invitation.id;
  PERFORM private.create_notification(
    p_society_id, invitation.created_by, 'away_neighbour_claimed',
    'A private neighbour invitation was claimed',
    'Confirm the signed-in neighbour and flat before disclosing the selected visit hours.',
    'away_neighbour_invitation', invitation.id, p_request_id
  );
  RETURN invitation.id;
END;
$$;
REVOKE ALL ON FUNCTION public.away_neighbour_invitation_claim(
  uuid, text, text
) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.away_neighbour_invitation_claim(
  uuid, text, text
) TO authenticated;

CREATE FUNCTION public.away_neighbour_invitations_get(
  p_society_id uuid,
  p_unit_id uuid
) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NOT (
    SELECT COALESCE((eligibility ->> 'canRead')::boolean, false)
    FROM public.household_flat_eligibility_get(
      p_society_id, p_unit_id
    ) AS eligibility
  ) THEN
    RAISE EXCEPTION 'Private invitation review is not available.'
      USING ERRCODE = '42501';
  END IF;
  RETURN COALESCE((
    SELECT jsonb_agg(jsonb_build_object(
      'id', invitation.id,
      'recipientName', profile.full_name,
      'recipientUnit', unit.number,
      'startsAt', invitation.starts_at,
      'endsAt', invitation.ends_at,
      'expiresAt', invitation.expires_at,
      'status', invitation.status,
      'version', invitation.version
    ) ORDER BY invitation.created_at DESC, invitation.id)
    FROM public.away_invitations AS invitation
    LEFT JOIN public.memberships AS membership
      ON membership.society_id = invitation.society_id
      AND membership.id = invitation.recipient_membership_id
    LEFT JOIN public.profiles AS profile ON profile.id = membership.user_id
    LEFT JOIN public.unit_occupants AS occupant
      ON occupant.society_id = membership.society_id
      AND occupant.membership_id = membership.id
      AND occupant.status = 'active'
    LEFT JOIN public.units AS unit
      ON unit.society_id = occupant.society_id
      AND unit.id = occupant.unit_id
    WHERE invitation.society_id = p_society_id
      AND invitation.invitation_kind = 'neighbour'
      AND invitation.unit_id = p_unit_id
      AND invitation.created_by = auth.uid()
      AND invitation.status IN ('invited', 'claimed', 'confirmed')
  ), '[]'::jsonb);
END;
$$;
REVOKE ALL ON FUNCTION public.away_neighbour_invitations_get(uuid, uuid)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.away_neighbour_invitations_get(uuid, uuid)
  TO authenticated;

CREATE FUNCTION public.away_neighbour_invitation_confirm(
  p_society_id uuid,
  p_invitation_id uuid,
  p_expected_version integer,
  p_request_id text
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  invitation public.away_invitations;
  result_visit_id uuid;
BEGIN
  SELECT * INTO invitation
  FROM public.away_invitations
  WHERE society_id = p_society_id
    AND id = p_invitation_id
    AND invitation_kind = 'neighbour'
    AND status = 'claimed'
  FOR UPDATE;
  PERFORM pg_advisory_xact_lock(
    hashtext('away-flat'),
    hashtext(p_society_id::text || ':' || invitation.unit_id::text)
  );
  IF NOT FOUND
    OR invitation.version IS DISTINCT FROM p_expected_version
    OR invitation.expires_at <= clock_timestamp()
    OR invitation.created_by <> auth.uid()
    OR NOT (
      SELECT COALESCE((eligibility ->> 'canRead')::boolean, false)
      FROM public.household_flat_eligibility_get(
        p_society_id, invitation.unit_id
      ) AS eligibility
    )
    OR NOT EXISTS (
      SELECT 1
      FROM public.away_periods AS period
      JOIN public.away_schedules AS schedule
        ON schedule.society_id = period.society_id
        AND schedule.id = period.schedule_id
      WHERE period.society_id = p_society_id
        AND period.id = invitation.period_id
        AND period.schedule_id = invitation.schedule_id
        AND period.unit_id = invitation.unit_id
        AND period.status IN ('scheduled', 'active')
        AND period.starts_at <= invitation.starts_at
        AND period.ends_at >= invitation.ends_at
        AND schedule.status IN ('scheduled', 'active')
    )
    OR NOT EXISTS (
      SELECT 1
      FROM public.unit_occupants AS occupant
      JOIN public.memberships AS membership
        ON membership.society_id = occupant.society_id
        AND membership.id = occupant.membership_id
      WHERE occupant.society_id = p_society_id
        AND occupant.membership_id = invitation.recipient_membership_id
        AND occupant.unit_id <> invitation.unit_id
        AND occupant.status = 'active'
        AND membership.status = 'active'
        AND membership.adult_declared_at IS NOT NULL
    )
  THEN
    RAISE EXCEPTION 'Neighbour identity or flat confirmation changed.'
      USING ERRCODE = '40001';
  END IF;
  INSERT INTO public.away_visits (
    society_id, schedule_id, period_id, unit_id, visit_kind,
    target_membership_id, starts_at, ends_at, status,
    created_by, client_request_id, request_id
  ) VALUES (
    p_society_id, invitation.schedule_id, invitation.period_id,
    invitation.unit_id, 'neighbour',
    invitation.recipient_membership_id, invitation.starts_at,
    invitation.ends_at, 'pending',
    auth.uid(), invitation.client_request_id, p_request_id
  )
  ON CONFLICT (society_id, created_by, client_request_id) DO NOTHING
  RETURNING id INTO result_visit_id;
  IF result_visit_id IS NULL THEN
    SELECT id INTO result_visit_id
    FROM public.away_visits
    WHERE society_id = p_society_id
      AND created_by = auth.uid()
      AND client_request_id = invitation.client_request_id;
  END IF;
  UPDATE public.away_invitations
  SET
    visit_id = result_visit_id,
    status = 'confirmed',
    confirmed_by = auth.uid(),
    confirmed_at = clock_timestamp(),
    version = version + 1
  WHERE society_id = p_society_id AND id = invitation.id;
  PERFORM private.create_notification(
    p_society_id, membership.user_id, 'away_neighbour_confirmation',
    'A private Away visit is ready to review',
    'The requesting household confirmed your signed-in neighbour identity. Review only the selected hours.',
    'away_visit', result_visit_id, p_request_id
  )
  FROM public.memberships AS membership
  WHERE membership.society_id = p_society_id
    AND membership.id = invitation.recipient_membership_id;
  RETURN result_visit_id;
END;
$$;
REVOKE ALL ON FUNCTION public.away_neighbour_invitation_confirm(
  uuid, uuid, integer, text
) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.away_neighbour_invitation_confirm(
  uuid, uuid, integer, text
) TO authenticated;

CREATE FUNCTION private.away_private_invitation_adult_withdraw()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF OLD.adult_declared_at IS NOT NULL AND NEW.adult_declared_at IS NULL THEN
    UPDATE public.away_invitations AS invitation
    SET status = 'withdrawn'
    WHERE invitation.society_id = NEW.society_id
      AND invitation.status IN ('invited', 'claimed', 'confirmed')
      AND (
        invitation.recipient_membership_id = NEW.id
        OR invitation.visit_id IN (
          SELECT visit.id
          FROM public.away_visits AS visit
          WHERE visit.society_id = NEW.society_id
            AND visit.visit_kind = 'neighbour'
            AND visit.target_membership_id = NEW.id
        )
      );
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION private.away_private_invitation_adult_withdraw()
  FROM PUBLIC, anon, authenticated, service_role;
DROP TRIGGER IF EXISTS away_private_invitation_adult_withdraw
  ON public.memberships;
CREATE TRIGGER away_private_invitation_adult_withdraw
  AFTER UPDATE OF adult_declared_at ON public.memberships
  FOR EACH ROW EXECUTE FUNCTION private.away_private_invitation_adult_withdraw();

CREATE FUNCTION private.away_invitation_follow_visit()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NEW.status IN ('revoked', 'expired', 'declined', 'consumed')
    AND OLD.status IS DISTINCT FROM NEW.status
  THEN
    UPDATE public.away_invitations
    SET status = 'withdrawn'
    WHERE society_id = NEW.society_id
      AND visit_id = NEW.id
      AND status IN ('invited', 'claimed', 'confirmed');
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION private.away_invitation_follow_visit()
  FROM PUBLIC, anon, authenticated, service_role;
DROP TRIGGER IF EXISTS away_invitation_follow_visit ON public.away_visits;
CREATE TRIGGER away_invitation_follow_visit
  AFTER UPDATE OF status ON public.away_visits
  FOR EACH ROW EXECUTE FUNCTION private.away_invitation_follow_visit();

CREATE FUNCTION private.away_invitation_follow_period()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NEW.status IN ('cancelled', 'ended')
    AND OLD.status IS DISTINCT FROM NEW.status
  THEN
    UPDATE public.away_invitations
    SET status = 'withdrawn'
    WHERE society_id = NEW.society_id
      AND period_id = NEW.id
      AND status IN ('invited', 'claimed', 'confirmed');
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION private.away_invitation_follow_period()
  FROM PUBLIC, anon, authenticated, service_role;
DROP TRIGGER IF EXISTS away_invitation_follow_period ON public.away_periods;
CREATE TRIGGER away_invitation_follow_period
  AFTER UPDATE OF status ON public.away_periods
  FOR EACH ROW EXECUTE FUNCTION private.away_invitation_follow_period();

CREATE FUNCTION private.away_source_decision_follow_schedule()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF OLD.status IN ('scheduled', 'active', 'draft')
    AND NEW.status IN ('cancelled', 'ended', 'draft')
  THEN
    UPDATE public.away_source_decisions
    SET active = false, version = version + 1
    WHERE society_id = NEW.society_id
      AND schedule_id = NEW.id
      AND active;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION private.away_source_decision_follow_schedule()
  FROM PUBLIC, anon, authenticated, service_role;
DROP TRIGGER IF EXISTS away_source_decision_follow_schedule
  ON public.away_schedules;
CREATE TRIGGER away_source_decision_follow_schedule
  AFTER UPDATE OF status ON public.away_schedules
  FOR EACH ROW EXECUTE FUNCTION private.away_source_decision_follow_schedule();

CREATE OR REPLACE FUNCTION public.away_invitation_claim(
  p_society_id uuid,
  p_token_hash text,
  p_request_id text
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  invitation public.away_invitations;
  membership public.memberships;
  visit public.away_visits;
BEGIN
  SELECT * INTO membership
  FROM public.memberships
  WHERE society_id = p_society_id
    AND user_id = auth.uid()
    AND status = 'active'
    AND adult_declared_at IS NOT NULL;
  SELECT * INTO invitation
  FROM public.away_invitations
  WHERE society_id = p_society_id
    AND invitation_kind = 'outside'
    AND token_hash = p_token_hash
    AND status = 'invited'
    AND expires_at > clock_timestamp()
  FOR UPDATE;
  SELECT * INTO visit
  FROM public.away_visits
  WHERE society_id = p_society_id
    AND id = invitation.visit_id
    AND status = 'accepted';
  IF NOT FOUND OR membership.id IS NULL THEN
    RAISE EXCEPTION 'Invitation is expired or adult confirmation is missing.'
      USING ERRCODE = '42501';
  END IF;
  UPDATE public.away_invitations
  SET
    status = 'claimed',
    recipient_membership_id = membership.id,
    version = version + 1
  WHERE society_id = p_society_id AND id = invitation.id;
  RETURN jsonb_build_object(
    'visitId', visit.id,
    'unitId', visit.unit_id,
    'startsAt', visit.starts_at,
    'endsAt', visit.ends_at
  );
END;
$$;
REVOKE ALL ON FUNCTION public.away_invitation_claim(uuid, text, text)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.away_invitation_claim(uuid, text, text)
  TO authenticated;

CREATE OR REPLACE FUNCTION public.away_visit_candidates_get(
  p_society_id uuid,
  p_unit_id uuid
) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NOT (
    SELECT COALESCE((eligibility ->> 'canRead')::boolean, false)
    FROM public.household_flat_eligibility_get(
      p_society_id, p_unit_id
    ) AS eligibility
  ) THEN
    RAISE EXCEPTION 'Away visit choices are not available.'
      USING ERRCODE = '42501';
  END IF;
  RETURN jsonb_build_object(
    'neighbours', CASE
      WHEN NOT private.module_enabled(p_society_id, 'directory')
        THEN '[]'::jsonb
      ELSE COALESCE((
        SELECT jsonb_agg(jsonb_build_object(
          'membershipId', membership.id,
          'name', profile.full_name,
          'unitId', occupant.unit_id,
          'unitNumber', unit.number
        ) ORDER BY unit.number, profile.full_name)
        FROM public.unit_occupants AS occupant
        JOIN public.memberships AS membership
          ON membership.society_id = occupant.society_id
          AND membership.id = occupant.membership_id
        JOIN public.units AS unit
          ON unit.society_id = occupant.society_id
          AND unit.id = occupant.unit_id
        JOIN public.profiles AS profile ON profile.id = membership.user_id
        WHERE occupant.society_id = p_society_id
          AND occupant.unit_id <> p_unit_id
          AND occupant.status = 'active'
          AND membership.status = 'active'
          AND membership.adult_declared_at IS NOT NULL
          AND private.directory_resident_visible(
            p_society_id, occupant.unit_id, membership.id
          )
      ), '[]'::jsonb)
    END,
    'helpers', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'staffId', staff.id,
        'name', staff.full_name,
        'staffCode', staff.staff_code
      ) ORDER BY staff.full_name, staff.id)
      FROM public.staff_unit_links AS link
      JOIN public.staff_members AS staff
        ON staff.society_id = link.society_id
        AND staff.id = link.staff_id
      WHERE link.society_id = p_society_id
        AND link.unit_id = p_unit_id
        AND link.status = 'active'
        AND staff.status = 'active'
    ), '[]'::jsonb),
    'passes', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'id', pass.id,
        'visitorName', pass.visitor_name,
        'validFrom', pass.valid_from,
        'validTo', pass.valid_to
      ) ORDER BY pass.valid_from, pass.id)
      FROM public.visitor_pre_approvals AS pass
      WHERE pass.society_id = p_society_id
        AND pass.unit_id = p_unit_id
        AND pass.created_by = auth.uid()
        AND pass.status = 'active'
        AND pass.valid_to > clock_timestamp()
    ), '[]'::jsonb)
  );
END;
$$;
REVOKE ALL ON FUNCTION public.away_visit_candidates_get(uuid, uuid)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.away_visit_candidates_get(uuid, uuid)
  TO authenticated;

CREATE OR REPLACE FUNCTION public.away_visit_save(
  p_society_id uuid,
  p_schedule_id uuid,
  p_period_id uuid,
  p_visit_kind text,
  p_target_membership_id uuid,
  p_target_staff_id uuid,
  p_preapproval_id uuid,
  p_starts_at timestamptz,
  p_ends_at timestamptz,
  p_client_request_id uuid,
  p_request_id text,
  p_agreement_confirmed boolean DEFAULT false
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  period public.away_periods;
  target_occupant public.unit_occupants;
  result_id uuid;
BEGIN
  SELECT * INTO period
  FROM public.away_periods
  WHERE society_id = p_society_id
    AND schedule_id = p_schedule_id
    AND id = p_period_id
  FOR UPDATE;
  IF NOT FOUND
    OR NOT (
      SELECT COALESCE((eligibility ->> 'canRead')::boolean, false)
      FROM public.household_flat_eligibility_get(
        p_society_id, period.unit_id
      ) AS eligibility
    )
    OR p_starts_at < period.starts_at
    OR p_ends_at > period.ends_at
    OR p_visit_kind NOT IN ('helper', 'neighbour', 'outside')
    OR p_visit_kind IN ('helper', 'outside') AND NOT p_agreement_confirmed
  THEN
    RAISE EXCEPTION 'Choose one exact visit inside the selected Away period.'
      USING ERRCODE = '42501';
  END IF;
  IF p_visit_kind = 'neighbour' THEN
    SELECT occupant.* INTO target_occupant
    FROM public.memberships AS target
    JOIN public.unit_occupants AS occupant
      ON occupant.society_id = target.society_id
      AND occupant.membership_id = target.id
    WHERE target.society_id = p_society_id
      AND target.id = p_target_membership_id
      AND target.status = 'active'
      AND target.adult_declared_at IS NOT NULL
      AND occupant.status = 'active'
      AND occupant.unit_id <> period.unit_id
    ORDER BY occupant.started_at DESC, occupant.id DESC
    LIMIT 1;
    IF target_occupant.id IS NULL
      OR NOT private.module_enabled(p_society_id, 'directory')
      OR NOT private.directory_resident_visible(
        p_society_id, target_occupant.unit_id, p_target_membership_id
      )
    THEN
      RAISE EXCEPTION 'Choose a currently visible declared adult neighbour, or use a private invitation.'
        USING ERRCODE = '42501';
    END IF;
  END IF;
  IF p_visit_kind = 'helper' AND NOT EXISTS (
    SELECT 1
    FROM public.staff_unit_links AS link
    WHERE link.society_id = p_society_id
      AND link.unit_id = period.unit_id
      AND link.staff_id = p_target_staff_id
      AND link.status = 'active'
  ) THEN
    RAISE EXCEPTION 'Choose an active helper link for this flat.'
      USING ERRCODE = '42501';
  END IF;
  IF p_visit_kind = 'outside' AND NOT EXISTS (
    SELECT 1
    FROM public.visitor_pre_approvals AS pass
    WHERE pass.society_id = p_society_id
      AND pass.id = p_preapproval_id
      AND pass.unit_id = period.unit_id
      AND pass.created_by = auth.uid()
      AND pass.status = 'active'
      AND pass.valid_from <= p_starts_at
      AND pass.valid_to >= p_ends_at
  ) THEN
    RAISE EXCEPTION 'Choose your current active visitor pass.'
      USING ERRCODE = '42501';
  END IF;
  IF EXISTS (
    SELECT 1
    FROM public.away_visits AS overlapping
    WHERE overlapping.society_id = p_society_id
      AND overlapping.unit_id = period.unit_id
      AND overlapping.status IN ('pending', 'accepted')
      AND overlapping.starts_at < p_ends_at
      AND overlapping.ends_at > p_starts_at
      AND (
        p_visit_kind = 'helper' AND overlapping.visit_kind = 'helper'
        OR p_visit_kind <> 'helper' AND overlapping.visit_kind <> 'helper'
      )
  ) THEN
    RAISE EXCEPTION 'Only one caretaker visit is allowed at a time.'
      USING ERRCODE = '23514';
  END IF;
  INSERT INTO public.away_visits (
    society_id, schedule_id, period_id, unit_id, visit_kind,
    target_membership_id, target_staff_id, preapproval_id, starts_at, ends_at,
    status, privacy_confirmation_required, agreement_confirmed, created_by,
    client_request_id, request_id
  ) VALUES (
    p_society_id, p_schedule_id, p_period_id, period.unit_id, p_visit_kind,
    p_target_membership_id, p_target_staff_id, p_preapproval_id,
    p_starts_at, p_ends_at,
    CASE WHEN p_visit_kind = 'neighbour' THEN 'pending' ELSE 'accepted' END,
    false, p_agreement_confirmed, auth.uid(), p_client_request_id, p_request_id
  )
  ON CONFLICT (society_id, created_by, client_request_id) DO NOTHING
  RETURNING id INTO result_id;
  IF result_id IS NULL THEN
    SELECT id INTO result_id
    FROM public.away_visits
    WHERE society_id = p_society_id
      AND created_by = auth.uid()
      AND client_request_id = p_client_request_id;
  END IF;
  RETURN result_id;
END;
$$;
DROP FUNCTION public.away_visit_save(
  uuid, uuid, uuid, text, uuid, uuid, uuid, timestamptz, timestamptz, uuid, text
);
REVOKE ALL ON FUNCTION public.away_visit_save(
  uuid, uuid, uuid, text, uuid, uuid, uuid, timestamptz, timestamptz, uuid, text, boolean
) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.away_visit_save(
  uuid, uuid, uuid, text, uuid, uuid, uuid, timestamptz, timestamptz, uuid, text, boolean
) TO authenticated;

CREATE OR REPLACE FUNCTION private.visitor_away_admission_check()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF OLD.checked_in_at IS NULL AND NEW.checked_in_at IS NOT NULL
    AND EXISTS (
      SELECT 1
      FROM public.away_periods AS period
      WHERE period.society_id = NEW.society_id
        AND period.unit_id = NEW.unit_id
        AND period.status IN ('scheduled', 'active')
        AND NEW.checked_in_at >= period.starts_at
        AND NEW.checked_in_at < period.ends_at
    )
    AND NOT EXISTS (
      SELECT 1
      FROM public.away_visits AS visit
      WHERE visit.society_id = NEW.society_id
        AND visit.unit_id = NEW.unit_id
        AND visit.visit_kind = 'outside'
        AND visit.preapproval_id = NEW.pre_approval_id
        AND visit.status = 'accepted'
        AND NEW.checked_in_at >= visit.starts_at
        AND NEW.checked_in_at < visit.ends_at
    )
    AND NOT EXISTS (
      SELECT 1
      FROM public.away_source_decisions AS decision
      WHERE decision.society_id = NEW.society_id
        AND decision.unit_id = NEW.unit_id
        AND decision.active
        AND decision.decision = 'keep'
        AND decision.starts_at <= NEW.checked_in_at
        AND decision.ends_at > NEW.checked_in_at
        AND (
          decision.source_kind IN ('visitor_pass', 'worker_pass')
            AND decision.source_id = NEW.pre_approval_id
          OR decision.source_kind = 'frequent_visitor'
            AND EXISTS (
              SELECT 1
              FROM public.visitor_frequent_visitors AS visitor
              WHERE visitor.society_id = decision.society_id
                AND visitor.id = decision.source_id
                AND visitor.visitor_name = NEW.visitor_name
            )
        )
    )
  THEN
    RAISE EXCEPTION 'Away blocks this visitor unless a reviewed pass stays allowed.'
      USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;

ALTER TABLE public.away_visits
  ADD COLUMN early_minutes smallint NOT NULL DEFAULT 0
    CHECK (early_minutes IN (0, 5)),
  ADD COLUMN agreement_confirmed boolean NOT NULL DEFAULT false,
  ADD COLUMN batch_client_request_id uuid;
CREATE UNIQUE INDEX away_visit_batch_period_idx
  ON public.away_visits (
    society_id, created_by, batch_client_request_id, period_id
  ) WHERE batch_client_request_id IS NOT NULL;

CREATE FUNCTION public.away_visit_batch_save(
  p_society_id uuid,
  p_schedule_id uuid,
  p_visit_kind text,
  p_target_membership_id uuid,
  p_target_staff_id uuid,
  p_preapproval_id uuid,
  p_windows jsonb,
  p_batch_client_request_id uuid,
  p_request_id text
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  row_value jsonb;
  result_id uuid;
  result_ids uuid[] := '{}'::uuid[];
  period_id uuid;
  item_client_request_id uuid;
  item_early_minutes smallint;
BEGIN
  IF jsonb_typeof(p_windows) <> 'array'
    OR jsonb_array_length(p_windows) NOT BETWEEN 1 AND 100
  THEN
    RAISE EXCEPTION 'Select at least one exact Away visit date.'
      USING ERRCODE = '22023';
  END IF;
  SELECT array_agg(id ORDER BY id) INTO result_ids
  FROM public.away_visits
  WHERE society_id = p_society_id
    AND created_by = auth.uid()
    AND batch_client_request_id = p_batch_client_request_id;
  IF cardinality(result_ids) > 0 THEN
    RETURN to_jsonb(result_ids);
  END IF;
  FOR row_value IN SELECT value FROM jsonb_array_elements(p_windows)
  LOOP
    period_id := (row_value ->> 'periodId')::uuid;
    item_early_minutes := COALESCE((row_value ->> 'earlyMinutes')::smallint, 0);
    IF item_early_minutes NOT IN (0, 5)
      OR p_visit_kind <> 'helper' AND item_early_minutes <> 0
    THEN
      RAISE EXCEPTION 'Early arrival is available only as five minutes for a helper.'
        USING ERRCODE = '22023';
    END IF;
    item_client_request_id := md5(
      p_batch_client_request_id::text || ':' || period_id::text
    )::uuid;
    result_id := public.away_visit_save(
      p_society_id,
      p_schedule_id,
      period_id,
      p_visit_kind,
      p_target_membership_id,
      p_target_staff_id,
      p_preapproval_id,
      (row_value ->> 'startsAt')::timestamptz,
      (row_value ->> 'endsAt')::timestamptz,
      item_client_request_id,
      p_request_id,
      COALESCE((row_value ->> 'agreementConfirmed')::boolean, false)
    );
    UPDATE public.away_visits
    SET
      early_minutes = item_early_minutes,
      batch_client_request_id = p_batch_client_request_id,
      version = version + 1
    WHERE society_id = p_society_id AND id = result_id;
    result_ids := array_append(result_ids, result_id);
  END LOOP;
  PERFORM private.create_notification(
    p_society_id, membership.user_id, 'away_visit_changed',
    'Away caretaker dates changed',
    'Review the exact selected visit windows privately. No broader household access was granted.',
    'away_schedule',
    p_schedule_id,
    p_request_id || ':' || membership.id::text
  )
  FROM public.away_schedules AS schedule
  JOIN public.unit_occupants AS occupant
    ON occupant.society_id = schedule.society_id
    AND occupant.unit_id = schedule.unit_id
    AND occupant.status = 'active'
  JOIN public.memberships AS membership
    ON membership.society_id = occupant.society_id
    AND membership.id = occupant.membership_id
  WHERE schedule.society_id = p_society_id
    AND schedule.id = p_schedule_id
    AND membership.status = 'active';
  RETURN to_jsonb(result_ids);
END;
$$;
REVOKE ALL ON FUNCTION public.away_visit_batch_save(
  uuid, uuid, text, uuid, uuid, uuid, jsonb, uuid, text
) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.away_visit_batch_save(
  uuid, uuid, text, uuid, uuid, uuid, jsonb, uuid, text
) TO authenticated;

ALTER TABLE public.away_helper_requests
  ADD COLUMN allow_expires_at timestamptz;
ALTER TABLE public.away_helper_requests
  ADD CONSTRAINT away_helper_request_allow_expiry_check CHECK (
    status <> 'allow_once'
      OR allow_expires_at IS NOT NULL
  );
DROP INDEX IF EXISTS public.away_helper_pending_visit_idx;
CREATE UNIQUE INDEX away_helper_request_once_visit_idx
  ON public.away_helper_requests (society_id, visit_id, request_id);

CREATE OR REPLACE FUNCTION public.away_helper_request_once(
  p_society_id uuid,
  p_visit_id uuid,
  p_guard_id uuid,
  p_request_id text
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  visit public.away_visits;
  result_id uuid;
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM public.guard_roster AS guard
    JOIN public.memberships AS membership
      ON membership.society_id = guard.society_id
      AND membership.id = guard.membership_id
    WHERE guard.society_id = p_society_id
      AND guard.id = p_guard_id
      AND guard.active
      AND membership.user_id = auth.uid()
      AND membership.status = 'active'
  ) THEN
    RAISE EXCEPTION 'Identified guard is required.' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO visit
  FROM public.away_visits
  WHERE society_id = p_society_id
    AND id = p_visit_id
    AND visit_kind = 'helper'
    AND status = 'accepted'
    AND clock_timestamp() < ends_at
    AND clock_timestamp() >= starts_at - interval '5 minutes'
    AND clock_timestamp() < starts_at
  FOR UPDATE;
  IF NOT FOUND OR visit.early_minutes = 5 THEN
    RAISE EXCEPTION 'The helper visit is not awaiting an early-arrival decision.'
      USING ERRCODE = '23514';
  END IF;
  IF EXISTS (
    SELECT 1
    FROM public.away_helper_requests
    WHERE society_id = p_society_id
      AND visit_id = p_visit_id
  ) THEN
    RAISE EXCEPTION 'This helper visit already has a timing decision.'
      USING ERRCODE = '23505';
  END IF;
  INSERT INTO public.away_helper_requests (
    society_id, visit_id, staff_id, unit_id, guard_id, request_id
  ) VALUES (
    p_society_id, visit.id, visit.target_staff_id, visit.unit_id,
    p_guard_id, p_request_id
  )
  RETURNING id INTO result_id;
  PERFORM private.create_notification(
    p_society_id, membership.user_id, 'away_helper_timing',
    'One helper timing request needs a reply',
    'Allow once for five minutes, wait until the booked start or cancel this visit. Reply within three minutes.',
    'away_helper_request', result_id, p_request_id
  )
  FROM public.unit_occupants AS occupant
  JOIN public.memberships AS membership
    ON membership.society_id = occupant.society_id
    AND membership.id = occupant.membership_id
  WHERE occupant.society_id = p_society_id
    AND occupant.unit_id = visit.unit_id
    AND occupant.status = 'active'
    AND membership.status = 'active';
  RETURN result_id;
END;
$$;
REVOKE ALL ON FUNCTION public.away_helper_request_once(uuid, uuid, uuid, text)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.away_helper_request_once(
  uuid, uuid, uuid, text
) TO authenticated;

CREATE OR REPLACE FUNCTION public.away_helper_respond(
  p_society_id uuid,
  p_request_id_value uuid,
  p_decision text,
  p_request_id text
) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  request public.away_helper_requests;
BEGIN
  SELECT * INTO request
  FROM public.away_helper_requests
  WHERE society_id = p_society_id
    AND id = p_request_id_value
    AND status = 'pending'
    AND expires_at > clock_timestamp()
  FOR UPDATE;
  IF NOT FOUND OR p_decision NOT IN ('allow_once', 'wait', 'cancelled')
    OR NOT (
      SELECT COALESCE((eligibility ->> 'canRead')::boolean, false)
      FROM public.household_flat_eligibility_get(
        p_society_id, request.unit_id
      ) AS eligibility
    )
  THEN
    RAISE EXCEPTION 'Helper timing response is unavailable.'
      USING ERRCODE = '40001';
  END IF;
  UPDATE public.away_helper_requests
  SET
    status = p_decision,
    replied_at = clock_timestamp(),
    replied_by = auth.uid(),
    allow_expires_at = CASE
      WHEN p_decision = 'allow_once'
        THEN clock_timestamp() + interval '5 minutes'
    END
  WHERE society_id = p_society_id AND id = p_request_id_value;
END;
$$;
REVOKE ALL ON FUNCTION public.away_helper_respond(uuid, uuid, text, text)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.away_helper_respond(uuid, uuid, text, text)
  TO authenticated;

CREATE OR REPLACE FUNCTION private.staff_away_admission_check()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM public.away_periods AS period
    WHERE period.society_id = NEW.society_id
      AND period.unit_id = NEW.unit_id
      AND period.status IN ('scheduled', 'active')
      AND NEW.checked_in_at >= period.starts_at
      AND NEW.checked_in_at < period.ends_at
  ) AND NOT EXISTS (
    SELECT 1
    FROM public.away_visits AS visit
    LEFT JOIN public.away_helper_requests AS request
      ON request.society_id = visit.society_id
      AND request.visit_id = visit.id
      AND request.status = 'allow_once'
      AND request.allow_expires_at > NEW.checked_in_at
      AND request.consumed_at IS NULL
    WHERE visit.society_id = NEW.society_id
      AND visit.unit_id = NEW.unit_id
      AND visit.visit_kind = 'helper'
      AND visit.target_staff_id = NEW.staff_id
      AND visit.status = 'accepted'
      AND NEW.checked_in_at >= visit.starts_at - (
        CASE
          WHEN visit.early_minutes = 5 OR request.id IS NOT NULL THEN 5
          ELSE 0
        END * interval '1 minute'
      )
      AND NEW.checked_in_at < visit.ends_at
      AND (
        NEW.checked_in_at >= visit.starts_at
        OR visit.early_minutes = 5
        OR request.id IS NOT NULL
      )
  ) THEN
    RAISE EXCEPTION 'Away blocks this helper outside an accepted visit.'
      USING ERRCODE = '42501';
  END IF;
  UPDATE public.away_helper_requests
  SET status = 'consumed', consumed_at = clock_timestamp()
  WHERE society_id = NEW.society_id
    AND staff_id = NEW.staff_id
    AND unit_id = NEW.unit_id
    AND status = 'allow_once'
    AND consumed_at IS NULL
    AND visit_id = (
      SELECT visit.id
      FROM public.away_visits AS visit
      WHERE visit.society_id = NEW.society_id
        AND visit.unit_id = NEW.unit_id
        AND visit.visit_kind = 'helper'
        AND visit.target_staff_id = NEW.staff_id
        AND visit.status = 'accepted'
        AND NEW.checked_in_at < visit.ends_at
      ORDER BY visit.starts_at DESC, visit.id DESC
      LIMIT 1
    );
  RETURN NEW;
END;
$$;

CREATE FUNCTION public.away_delivery_decide(
  p_society_id uuid,
  p_entry_id uuid,
  p_decision text,
  p_request_id text
) RETURNS public.delivery_entries
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  delivery public.delivery_entries;
  decision_start timestamptz;
  schedule_id uuid;
BEGIN
  SELECT * INTO delivery
  FROM public.delivery_entries
  WHERE society_id = p_society_id
    AND id = p_entry_id
    AND status = 'pending_response'
    AND respond_by > clock_timestamp()
  FOR UPDATE;
  IF NOT FOUND
    OR p_decision NOT IN ('allowed', 'wait', 'desk', 'return')
    OR NOT (
      SELECT COALESCE((eligibility ->> 'canRead')::boolean, false)
      FROM public.household_flat_eligibility_get(
        p_society_id, delivery.unit_id
      ) AS eligibility
    )
    OR NOT EXISTS (
      SELECT 1
      FROM public.unit_occupants AS occupant
      JOIN public.memberships AS membership
        ON membership.society_id = occupant.society_id
        AND membership.id = occupant.membership_id
      WHERE occupant.society_id = p_society_id
        AND occupant.unit_id = delivery.unit_id
        AND occupant.status = 'active'
        AND occupant.is_approver
        AND membership.user_id = auth.uid()
        AND membership.status = 'active'
        AND 'resident' = ANY(membership.roles)
    )
    OR NOT EXISTS (
      SELECT 1
      FROM public.away_periods AS period
      WHERE period.society_id = p_society_id
        AND period.unit_id = delivery.unit_id
        AND period.status IN ('scheduled', 'active')
        AND clock_timestamp() >= period.starts_at
        AND clock_timestamp() < period.ends_at
    )
  THEN
    RAISE EXCEPTION 'Away delivery decision is no longer available.'
      USING ERRCODE = '40001';
  END IF;
  SELECT period.starts_at, period.schedule_id
  INTO decision_start, schedule_id
  FROM public.away_periods AS period
  WHERE period.society_id = p_society_id
    AND period.unit_id = delivery.unit_id
    AND period.status IN ('scheduled', 'active')
    AND clock_timestamp() >= period.starts_at
    AND clock_timestamp() < period.ends_at
  ORDER BY period.starts_at DESC, period.id
  LIMIT 1;
  IF p_decision = 'allowed' THEN
    IF delivery.delivery_type NOT IN ('food', 'grocery') THEN
      RAISE EXCEPTION 'Only food and groceries can be allowed with a fresh Away reply.'
        USING ERRCODE = '23514';
    END IF;
    UPDATE public.delivery_entries
    SET
      status = 'allowed',
      decision_source = 'resident',
      decided_by = auth.uid(),
      decided_at = clock_timestamp(),
      respond_by = NULL,
      updated_by = auth.uid(),
      custody_version = custody_version + CASE
        WHEN custody_format_version = 1 THEN 1 ELSE 0
      END
    WHERE society_id = p_society_id AND id = delivery.id
    RETURNING * INTO delivery;
  ELSIF p_decision = 'desk' THEN
    IF delivery.custody_format_version IS DISTINCT FROM 1
      OR NOT EXISTS (
        SELECT 1
        FROM public.delivery_custody_cutovers AS cutover
        WHERE cutover.society_id = p_society_id
      )
    THEN
      RAISE EXCEPTION 'A verified custody desk is not available.'
        USING ERRCODE = '42501';
    END IF;
    UPDATE public.delivery_entries
    SET
      status = 'desk_requested',
      decision_source = 'resident',
      decided_by = auth.uid(),
      decided_at = clock_timestamp(),
      respond_by = NULL,
      updated_by = auth.uid(),
      custody_version = custody_version + 1
    WHERE society_id = p_society_id AND id = delivery.id
    RETURNING * INTO delivery;
    PERFORM private.delivery_snapshot_household(p_society_id, delivery.id);
  ELSIF p_decision = 'return' THEN
    UPDATE public.delivery_entries
    SET
      status = 'denied',
      decision_source = 'resident',
      decided_by = auth.uid(),
      decided_at = clock_timestamp(),
      respond_by = NULL,
      updated_by = auth.uid(),
      custody_version = custody_version + CASE
        WHEN custody_format_version = 1 THEN 1 ELSE 0
      END
    WHERE society_id = p_society_id AND id = delivery.id
    RETURNING * INTO delivery;
  END IF;
  INSERT INTO public.away_source_decisions (
    society_id, unit_id, schedule_id, source_kind, source_id, decision,
    starts_at, ends_at, reviewed_by, client_request_id, request_id
  ) VALUES (
    p_society_id, delivery.unit_id, schedule_id, 'delivery', delivery.id,
    p_decision, decision_start,
    COALESCE(delivery.respond_by, clock_timestamp() + interval '5 minutes'),
    auth.uid(), extensions.gen_random_uuid(), p_request_id
  );
  RETURN delivery;
END;
$$;
REVOKE ALL ON FUNCTION public.away_delivery_decide(
  uuid, uuid, text, text
) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.away_delivery_decide(
  uuid, uuid, text, text
) TO authenticated;

CREATE OR REPLACE FUNCTION private.delivery_away_decision_check()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  is_away boolean;
BEGIN
  SELECT EXISTS (
    SELECT 1
    FROM public.away_periods AS period
    WHERE period.society_id = NEW.society_id
      AND period.unit_id = NEW.unit_id
      AND period.status IN ('scheduled', 'active')
      AND clock_timestamp() >= period.starts_at
      AND clock_timestamp() < period.ends_at
  ) INTO is_away;
  IF is_away AND NEW.delivery_type IN ('parcel', 'other') THEN
    IF NEW.status = 'allowed' THEN
      RAISE EXCEPTION 'During Away, parcels and Other require verified desk receipt or explicit Return.'
        USING ERRCODE = '23514';
    END IF;
    IF NEW.status = 'left_at_gate' THEN
      IF NOT EXISTS (
        SELECT 1
        FROM public.delivery_custody_cutovers AS cutover
        WHERE cutover.society_id = NEW.society_id
      ) OR NOT EXISTS (
        SELECT 1
        FROM public.delivery_desks AS desk
        WHERE desk.society_id = NEW.society_id
          AND desk.archived_at IS NULL
      ) THEN
        RAISE EXCEPTION 'A verified delivery desk is not available.'
          USING ERRCODE = '42501';
      END IF;
      NEW.status := 'desk_requested';
      NEW.custody_version := COALESCE(NEW.custody_version, 0) + 1;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION private.delivery_away_decision_check()
  FROM PUBLIC, anon, authenticated, service_role;
DROP TRIGGER IF EXISTS delivery_away_decision ON public.delivery_entries;
CREATE TRIGGER delivery_away_decision
  BEFORE INSERT OR UPDATE OF status ON public.delivery_entries
  FOR EACH ROW EXECUTE FUNCTION private.delivery_away_decision_check();

CREATE OR REPLACE FUNCTION public.away_schedules_get(
  p_society_id uuid,
  p_unit_id uuid
) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF p_unit_id IS NULL OR NOT (
    SELECT COALESCE((eligibility ->> 'canRead')::boolean, false)
    FROM public.household_flat_eligibility_get(
      p_society_id, p_unit_id
    ) AS eligibility
  ) THEN
    RAISE EXCEPTION 'Away access is not available.' USING ERRCODE = '42501';
  END IF;
  RETURN COALESCE((
    SELECT jsonb_agg(
      jsonb_build_object(
        'id', schedule.id,
        'unitId', schedule.unit_id,
        'repeatKind', schedule.repeat_kind,
        'status', schedule.status,
        'version', schedule.version,
        'periods', COALESCE((
          SELECT jsonb_agg(jsonb_build_object(
            'id', period.id,
            'startsAt', period.starts_at,
            'endsAt', period.ends_at,
            'status', period.status,
            'version', period.version
          ) ORDER BY period.starts_at, period.id)
          FROM public.away_periods AS period
          WHERE period.schedule_id = schedule.id
        ), '[]'::jsonb)
      ) ORDER BY schedule.created_at DESC, schedule.id
    )
    FROM public.away_schedules AS schedule
    WHERE schedule.society_id = p_society_id
      AND schedule.unit_id = p_unit_id
      AND schedule.status <> 'cancelled'
      AND EXISTS (
        SELECT 1
        FROM public.away_periods AS period
        WHERE period.schedule_id = schedule.id
      )
  ), '[]'::jsonb);
END;
$$;
REVOKE ALL ON FUNCTION public.away_schedules_get(uuid, uuid)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.away_schedules_get(uuid, uuid)
  TO authenticated;

ALTER TABLE public.away_periods
  ADD COLUMN state_changed_at timestamptz NOT NULL DEFAULT clock_timestamp();
ALTER TABLE public.away_schedules
  ADD COLUMN drafted_at timestamptz;
ALTER TABLE public.away_actions
  DROP CONSTRAINT away_actions_action_check,
  ADD CONSTRAINT away_actions_action_check CHECK (
    action IN (
      'scheduled', 'started', 'returned', 'cancelled', 'turnover',
      'reminder_start', 'reminder_end', 'draft_warning'
    )
  );
CREATE UNIQUE INDEX away_action_daily_request_idx
  ON public.away_actions (society_id, schedule_id, action, request_id);

CREATE FUNCTION private.away_period_state_changed()
RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF OLD.status IS DISTINCT FROM NEW.status THEN
    NEW.state_changed_at := clock_timestamp();
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION private.away_period_state_changed()
  FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER away_period_state_changed
  BEFORE UPDATE OF status ON public.away_periods
  FOR EACH ROW EXECUTE FUNCTION private.away_period_state_changed();

CREATE OR REPLACE FUNCTION private.away_turnover_revoke()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  departing_user_id uuid;
BEGIN
  IF TG_OP = 'UPDATE'
    AND OLD.status = 'active'
    AND NEW.status <> 'active'
  THEN
    SELECT membership.user_id INTO departing_user_id
    FROM public.memberships AS membership
    WHERE membership.society_id = NEW.society_id
      AND membership.id = NEW.membership_id;
  END IF;
  UPDATE public.away_periods AS period
  SET status = 'cancelled', version = period.version + 1
  FROM public.away_schedules AS schedule
  WHERE schedule.id = period.schedule_id
    AND schedule.society_id = NEW.society_id
    AND schedule.unit_id = NEW.unit_id
    AND period.status IN ('scheduled', 'active')
    AND period.ends_at > clock_timestamp()
    AND (
      TG_OP = 'INSERT'
        AND NEW.status = 'active'
        AND NOT (NEW.membership_id = ANY(schedule.original_membership_ids))
      OR departing_user_id IS NOT NULL
        AND NOT EXISTS (
          SELECT 1
          FROM public.unit_occupants AS continuing
          WHERE continuing.society_id = NEW.society_id
            AND continuing.unit_id = NEW.unit_id
            AND continuing.membership_id = ANY(schedule.original_membership_ids)
            AND continuing.status = 'active'
        )
    );
  UPDATE public.away_visits AS visit
  SET
    status = 'revoked',
    revoked_at = clock_timestamp(),
    version = visit.version + 1
  WHERE visit.society_id = NEW.society_id
    AND visit.unit_id = NEW.unit_id
    AND visit.status IN ('pending', 'accepted')
    AND (
      departing_user_id IS NOT NULL AND visit.created_by = departing_user_id
      OR departing_user_id IS NULL
        AND NOT EXISTS (
          SELECT 1
          FROM public.away_periods AS period
          WHERE period.society_id = visit.society_id
            AND period.id = visit.period_id
            AND period.status IN ('scheduled', 'active')
        )
    );
  UPDATE public.away_invitations
  SET status = 'withdrawn'
  WHERE society_id = NEW.society_id
    AND visit_id IN (
      SELECT visit.id
      FROM public.away_visits AS visit
      WHERE visit.society_id = NEW.society_id
        AND visit.unit_id = NEW.unit_id
        AND visit.status = 'revoked'
    )
    AND status IN ('invited', 'claimed', 'confirmed');
  UPDATE public.away_schedules AS schedule
  SET
    status = 'draft',
    drafted_at = COALESCE(drafted_at, clock_timestamp()),
    version = schedule.version + 1
  WHERE schedule.society_id = NEW.society_id
    AND schedule.unit_id = NEW.unit_id
    AND schedule.status IN ('scheduled', 'active')
    AND NOT EXISTS (
      SELECT 1
      FROM public.away_periods AS period
      WHERE period.schedule_id = schedule.id
        AND period.status IN ('scheduled', 'active')
        AND period.ends_at > clock_timestamp()
    );
  PERFORM private.create_notification(
    NEW.society_id, membership.user_id, 'away_turnover',
    'Away plans need review after a household change',
    'Unused authority was stopped. Continuing original residents must review the exact dates and permissions again.',
    'away_schedule', current_schedule.id, 'away-turnover:' || NEW.id::text
  )
  FROM public.away_schedules AS current_schedule
  JOIN LATERAL unnest(current_schedule.original_membership_ids) AS original_id(id) ON true
  JOIN public.memberships AS membership
    ON membership.society_id = current_schedule.society_id
    AND membership.id = original_id.id
  WHERE current_schedule.society_id = NEW.society_id
    AND current_schedule.unit_id = NEW.unit_id
    AND current_schedule.status = 'draft'
    AND membership.status = 'active'
    AND membership.id <> NEW.membership_id;
  RETURN NEW;
END;
$$;

CREATE FUNCTION private.away_schedule_review_delete()
RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF TG_OP = 'DELETE'
    AND current_setting('app.away_retention', true) = 'on'
  THEN
    RETURN OLD;
  END IF;
  RETURN private.reject_append_only_mutation();
END;
$$;
REVOKE ALL ON FUNCTION private.away_schedule_review_delete()
  FROM PUBLIC, anon, authenticated, service_role;
DROP TRIGGER IF EXISTS away_schedule_review_no_change
  ON public.away_schedule_reviews;
CREATE TRIGGER away_schedule_review_no_change
  BEFORE UPDATE OR DELETE ON public.away_schedule_reviews
  FOR EACH ROW EXECUTE FUNCTION private.away_schedule_review_delete();

CREATE FUNCTION private.away_source_decision_delete()
RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF current_setting('app.away_retention', true) = 'on'
    THEN
      RETURN OLD;
  END IF;
  RETURN private.reject_append_only_mutation();
END;
$$;
REVOKE ALL ON FUNCTION private.away_source_decision_delete()
  FROM PUBLIC, anon, authenticated, service_role;
DROP TRIGGER IF EXISTS away_source_decision_no_delete
  ON public.away_source_decisions;
CREATE TRIGGER away_source_decision_no_delete
  BEFORE DELETE ON public.away_source_decisions
  FOR EACH ROW EXECUTE FUNCTION private.away_source_decision_delete();

ALTER TABLE public.away_invitations
  ADD COLUMN state_changed_at timestamptz NOT NULL DEFAULT clock_timestamp();
CREATE FUNCTION private.away_invitation_state_changed()
RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF OLD.status IS DISTINCT FROM NEW.status THEN
    NEW.state_changed_at := clock_timestamp();
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION private.away_invitation_state_changed()
  FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER away_invitation_state_changed
  BEFORE UPDATE OF status ON public.away_invitations
  FOR EACH ROW EXECUTE FUNCTION private.away_invitation_state_changed();

CREATE OR REPLACE FUNCTION private.away_module_loss()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF OLD.enabled AND NOT NEW.enabled THEN
    UPDATE public.away_visits
    SET
      status = 'revoked',
      revoked_at = clock_timestamp(),
      version = version + 1
    WHERE society_id = NEW.society_id
      AND status IN ('pending', 'accepted')
      AND (
        NEW.module_key = 'staff' AND visit_kind = 'helper'
        OR NEW.module_key = 'visitor' AND visit_kind IN ('outside', 'neighbour')
      );
    UPDATE public.away_source_decisions
    SET active = false, version = version + 1
    WHERE society_id = NEW.society_id
      AND active
      AND (
        NEW.module_key = 'visitor'
          AND source_kind IN ('visitor_pass', 'frequent_visitor', 'worker_pass')
        OR NEW.module_key = 'delivery' AND source_kind = 'delivery'
      );
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION private.away_module_loss()
  FROM PUBLIC, anon, authenticated, service_role;
DROP TRIGGER IF EXISTS away_module_loss ON public.module_configs;
CREATE TRIGGER away_module_loss
  AFTER UPDATE OF enabled ON public.module_configs
  FOR EACH ROW EXECUTE FUNCTION private.away_module_loss();

CREATE OR REPLACE FUNCTION public.away_daily_run(
  p_period_key date,
  p_request_id text
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  activated integer := 0;
  ended integer := 0;
  expired_visits integer := 0;
  expired_requests integer := 0;
  removed integer := 0;
  reminders integer := 0;
  draft_warnings integer := 0;
  row_period record;
  draft_schedule public.away_schedules;
  action_id uuid;
  cutoff timestamptz;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'Service role is required.' USING ERRCODE = '42501';
  END IF;
  UPDATE public.away_periods
  SET status = 'active', version = version + 1
  WHERE status = 'scheduled'
    AND starts_at <= clock_timestamp()
    AND ends_at > clock_timestamp();
  GET DIAGNOSTICS activated = ROW_COUNT;
  UPDATE public.away_periods
  SET status = 'ended', version = version + 1
  WHERE status IN ('scheduled', 'active')
    AND ends_at <= clock_timestamp();
  GET DIAGNOSTICS ended = ROW_COUNT;
  UPDATE public.away_schedules AS current_schedule
  SET
    status = CASE WHEN EXISTS (
      SELECT 1
      FROM public.away_periods AS period
      WHERE period.schedule_id = current_schedule.id
        AND period.status = 'active'
    ) THEN 'active'
    WHEN EXISTS (
      SELECT 1
      FROM public.away_periods AS period
      WHERE period.schedule_id = current_schedule.id
        AND period.status = 'scheduled'
    ) THEN 'scheduled'
    ELSE 'ended' END,
    version = current_schedule.version + 1
  WHERE current_schedule.status IN ('scheduled', 'active')
    AND NOT EXISTS (
      SELECT 1
      FROM public.away_periods AS period
      WHERE period.schedule_id = current_schedule.id
        AND period.status = current_schedule.status
    );
  UPDATE public.away_visits
  SET status = 'expired', version = version + 1
  WHERE status IN ('pending', 'accepted')
    AND ends_at <= clock_timestamp();
  GET DIAGNOSTICS expired_visits = ROW_COUNT;
  UPDATE public.away_helper_requests
  SET status = 'expired'
  WHERE status = 'pending' AND expires_at <= clock_timestamp();
  GET DIAGNOSTICS expired_requests = ROW_COUNT;
  UPDATE public.away_helper_requests
  SET status = 'expired'
  WHERE status = 'allow_once'
    AND allow_expires_at <= clock_timestamp();
  UPDATE public.away_invitations
  SET status = 'expired'
  WHERE status IN ('invited', 'claimed')
    AND expires_at <= clock_timestamp();

  FOR row_period IN
    SELECT
      period.id AS period_id,
      period.schedule_id,
      period.society_id,
      period.unit_id,
      period.starts_at,
      period.ends_at,
      society.timezone,
      CASE
        WHEN (period.starts_at AT TIME ZONE society.timezone)::date
          = p_period_key + 1 THEN 'reminder_start'
        WHEN (period.ends_at AT TIME ZONE society.timezone)::date
          = p_period_key + 1 THEN 'reminder_end'
      END AS reminder_action
    FROM public.away_periods AS period
    JOIN public.societies AS society
      ON society.id = period.society_id
    WHERE period.status IN ('scheduled', 'active')
      AND (
        (period.starts_at AT TIME ZONE society.timezone)::date = p_period_key + 1
        OR (period.ends_at AT TIME ZONE society.timezone)::date = p_period_key + 1
      )
  LOOP
    action_id := NULL;
    INSERT INTO public.away_actions (
      society_id, schedule_id, unit_id, action, actor_id,
      occurred_at, request_id
    ) VALUES (
      row_period.society_id, row_period.schedule_id, row_period.unit_id,
      row_period.reminder_action, NULL, clock_timestamp(),
      'away:' || row_period.reminder_action || ':'
        || row_period.period_id::text || ':' || p_period_key::text
    )
    ON CONFLICT (society_id, schedule_id, action, request_id) DO NOTHING
    RETURNING id INTO action_id;
    IF action_id IS NOT NULL THEN
      reminders := reminders + 1;
      PERFORM private.create_notification(
        row_period.society_id, membership.user_id,
        row_period.reminder_action,
        CASE WHEN row_period.reminder_action = 'reminder_start'
          THEN 'Away starts tomorrow'
          ELSE 'Away return is scheduled tomorrow'
        END,
        CASE WHEN row_period.reminder_action = 'reminder_start'
          THEN 'Review exact coverage and selected caretakers in your private Away page.'
          ELSE 'Return or skip future repeats only after reviewing the exact plan.'
        END,
        'away_schedule', row_period.schedule_id,
        p_request_id || ':' || row_period.reminder_action || ':'
          || row_period.period_id::text
      )
      FROM public.away_schedules AS current_schedule
      JOIN LATERAL unnest(current_schedule.original_membership_ids) AS original_id(id) ON true
      JOIN public.memberships AS membership
        ON membership.society_id = current_schedule.society_id
        AND membership.id = original_id.id
      JOIN public.unit_occupants AS occupant
        ON occupant.society_id = membership.society_id
        AND occupant.unit_id = current_schedule.unit_id
        AND occupant.membership_id = membership.id
        AND occupant.status = 'active'
      WHERE current_schedule.society_id = row_period.society_id
        AND current_schedule.id = row_period.schedule_id
        AND membership.status = 'active';
    END IF;
  END LOOP;

  FOR draft_schedule IN
    SELECT *
    FROM public.away_schedules
    WHERE status = 'draft'
      AND drafted_at IS NOT NULL
      AND drafted_at <= clock_timestamp() - interval '23 days'
      AND drafted_at > clock_timestamp() - interval '30 days'
  LOOP
    action_id := NULL;
    INSERT INTO public.away_actions (
      society_id, schedule_id, unit_id, action, actor_id, request_id
    ) VALUES (
      draft_schedule.society_id, draft_schedule.id, draft_schedule.unit_id, 'draft_warning',
      NULL, 'away:draft-warning:' || draft_schedule.id::text
    )
    ON CONFLICT (society_id, schedule_id, action, request_id) DO NOTHING
    RETURNING id INTO action_id;
    IF action_id IS NOT NULL THEN
      draft_warnings := draft_warnings + 1;
      PERFORM private.create_notification(
        draft_schedule.society_id, membership.user_id, 'away_draft_warning',
        'Review the private Away draft',
        'An unconfirmed draft loses its private dates after 30 days.',
        'away_schedule', draft_schedule.id, p_request_id || ':draft:' || draft_schedule.id::text
      )
      FROM unnest(draft_schedule.original_membership_ids) AS original_id(id)
      JOIN public.memberships AS membership
        ON membership.society_id = draft_schedule.society_id
        AND membership.id = original_id.id
      WHERE membership.status = 'active';
    END IF;
  END LOOP;

  PERFORM set_config('app.away_retention', 'on', true);
  cutoff := (p_period_key - 30)::timestamptz;
  UPDATE public.away_visits AS visit
  SET status = 'expired', version = visit.version + 1
  WHERE visit.status IN ('pending', 'accepted')
    AND EXISTS (
      SELECT 1
      FROM public.away_periods AS period
      WHERE period.society_id = visit.society_id
        AND period.id = visit.period_id
        AND (
          period.status = 'ended' AND period.ends_at <= cutoff
          OR period.status = 'cancelled' AND period.state_changed_at <= cutoff
        )
    );
  DELETE FROM public.away_helper_requests
  WHERE expires_at <= cutoff
    AND status IN ('cancelled', 'expired', 'consumed');
  DELETE FROM public.away_invitations AS invitation
  WHERE invitation.status IN ('expired', 'withdrawn', 'confirmed')
    AND (
      invitation.state_changed_at <= cutoff
        AND invitation.invitation_kind = 'neighbour'
        AND invitation.ends_at <= cutoff
      OR invitation.visit_id IS NOT NULL
        AND EXISTS (
          SELECT 1
          FROM public.away_visits AS visit
          JOIN public.away_periods AS period
            ON period.society_id = visit.society_id
            AND period.id = visit.period_id
          WHERE visit.society_id = invitation.society_id
            AND visit.id = invitation.visit_id
            AND (
              visit.ends_at <= cutoff
              OR period.status = 'ended' AND period.ends_at <= cutoff
            )
        )
    );
  DELETE FROM public.away_visits AS visit
  WHERE visit.status IN ('declined', 'expired', 'revoked', 'consumed')
    AND (
      visit.ends_at <= cutoff
      OR EXISTS (
        SELECT 1
        FROM public.away_periods AS period
        WHERE period.society_id = visit.society_id
          AND period.id = visit.period_id
          AND period.status = 'cancelled'
          AND period.state_changed_at <= cutoff
        OR period.society_id = visit.society_id
          AND period.id = visit.period_id
          AND period.status = 'ended'
          AND period.ends_at <= cutoff
      )
    );
  DELETE FROM public.away_source_decisions
  WHERE ends_at <= cutoff;
  DELETE FROM public.away_schedule_reviews AS review
  WHERE NOT EXISTS (
    SELECT 1
    FROM public.away_periods AS period
    WHERE period.society_id = review.society_id
      AND period.schedule_id = review.schedule_id
      AND (
        period.status IN ('scheduled', 'active')
        OR period.status = 'ended' AND period.ends_at > cutoff
        OR period.status = 'cancelled' AND period.state_changed_at > cutoff
      )
  );
  DELETE FROM public.away_periods
  WHERE status = 'ended' AND ends_at <= cutoff
    OR status = 'cancelled' AND state_changed_at <= cutoff;
  GET DIAGNOSTICS removed = ROW_COUNT;
  RETURN jsonb_build_object(
    'activated', activated,
    'ended', ended,
    'expiredVisits', expired_visits,
    'expiredRequests', expired_requests,
    'reminders', reminders,
    'draftWarnings', draft_warnings,
    'removedPeriods', removed
  );
END;
$$;
REVOKE ALL ON FUNCTION public.away_daily_run(date, text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.away_daily_run(date, text) TO service_role;
