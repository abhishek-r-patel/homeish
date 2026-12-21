-- P69.7 optional inspection, contract and inventory source connections.
CREATE TABLE public.duty_source_rules (
  society_id uuid NOT NULL
    REFERENCES public.societies (id) ON DELETE RESTRICT,
  source_kind text NOT NULL,
  enabled boolean NOT NULL DEFAULT false,
  include_existing boolean NOT NULL DEFAULT false,
  baseline_at timestamptz NOT NULL DEFAULT now(),
  lead_days integer NOT NULL DEFAULT 30,
  deadline_days integer NOT NULL DEFAULT 7,
  working_days integer NOT NULL DEFAULT 1,
  worker_membership_id uuid,
  worker_roster_id uuid,
  backup_membership_id uuid,
  backup_roster_id uuid,
  reviewer_membership_id uuid,
  cover_mode text NOT NULL DEFAULT 'manual',
  proof_rule text NOT NULL DEFAULT 'none',
  review_mode text NOT NULL DEFAULT 'review',
  version integer NOT NULL DEFAULT 1,
  last_checked_at timestamptz,
  last_error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid NOT NULL
    REFERENCES public.profiles (id) ON DELETE RESTRICT,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid REFERENCES public.profiles (id) ON DELETE RESTRICT,
  PRIMARY KEY (society_id, source_kind),
  CONSTRAINT duty_source_rules_source_kind_check
    CHECK (source_kind IN ('inspection', 'contract', 'inventory')),
  CONSTRAINT duty_source_rules_worker_same_society_fkey
    FOREIGN KEY (society_id, worker_membership_id)
    REFERENCES public.memberships (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT duty_source_rules_worker_roster_same_society_fkey
    FOREIGN KEY (society_id, worker_roster_id)
    REFERENCES public.guard_roster (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT duty_source_rules_backup_same_society_fkey
    FOREIGN KEY (society_id, backup_membership_id)
    REFERENCES public.memberships (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT duty_source_rules_backup_roster_same_society_fkey
    FOREIGN KEY (society_id, backup_roster_id)
    REFERENCES public.guard_roster (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT duty_source_rules_reviewer_same_society_fkey
    FOREIGN KEY (society_id, reviewer_membership_id)
    REFERENCES public.memberships (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT duty_source_rules_worker_check
    CHECK ((worker_membership_id IS NULL) <> (worker_roster_id IS NULL)),
  CONSTRAINT duty_source_rules_backup_check
    CHECK (
      backup_membership_id IS NULL OR backup_roster_id IS NULL
    ),
  CONSTRAINT duty_source_rules_lead_check
    CHECK (lead_days BETWEEN 1 AND 365),
  CONSTRAINT duty_source_rules_deadline_check
    CHECK (deadline_days BETWEEN 0 AND lead_days),
  CONSTRAINT duty_source_rules_working_days_check
    CHECK (working_days BETWEEN 1 AND 30),
  CONSTRAINT duty_source_rules_cover_check
    CHECK (
      cover_mode IN ('manual', 'automatic')
      AND (
        cover_mode = 'manual'
        OR backup_membership_id IS NOT NULL
        OR backup_roster_id IS NOT NULL
      )
    ),
  CONSTRAINT duty_source_rules_proof_check
    CHECK (proof_rule IN ('none', 'optional', 'required')),
  CONSTRAINT duty_source_rules_review_check
    CHECK (review_mode IN ('review', 'simple')),
  CONSTRAINT duty_source_rules_version_check CHECK (version > 0),
  CONSTRAINT duty_source_rules_error_check
    CHECK (last_error IS NULL OR char_length(last_error) BETWEEN 1 AND 500)
);

CREATE INDEX duty_source_rules_enabled_idx
  ON public.duty_source_rules (society_id, enabled);

CREATE TABLE public.duty_source_state (
  society_id uuid NOT NULL,
  source_kind text NOT NULL,
  source_id uuid NOT NULL,
  source_version text NOT NULL,
  observed_at timestamptz NOT NULL,
  condition text NOT NULL DEFAULT 'matched',
  duty_series_id uuid,
  active_episode boolean NOT NULL DEFAULT true,
  paused boolean NOT NULL DEFAULT false,
  last_checked_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (society_id, source_kind, source_id),
  CONSTRAINT duty_source_state_rule_fkey
    FOREIGN KEY (society_id, source_kind)
    REFERENCES public.duty_source_rules (society_id, source_kind)
    ON DELETE RESTRICT,
  CONSTRAINT duty_source_state_series_same_society_fkey
    FOREIGN KEY (society_id, duty_series_id)
    REFERENCES public.duty_series (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT duty_source_state_kind_check
    CHECK (source_kind IN ('inspection', 'contract', 'inventory')),
  CONSTRAINT duty_source_state_version_check
    CHECK (char_length(source_version) BETWEEN 1 AND 120),
  CONSTRAINT duty_source_state_condition_check
    CHECK (condition IN ('matched', 'held', 'recovered', 'superseded'))
);

CREATE INDEX duty_source_state_active_idx
  ON public.duty_source_state (
    society_id, source_kind, active_episode, paused
  );

ALTER TABLE public.duty_source_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.duty_source_state ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.duty_source_rules
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON TABLE public.duty_source_state
  FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION private.duty_source_module(text)
RETURNS text
LANGUAGE sql
IMMUTABLE
SET search_path = ''
AS $$
  SELECT CASE $1
    WHEN 'inspection' THEN 'service_request'
    WHEN 'contract' THEN 'amc'
    WHEN 'inventory' THEN 'housekeeping'
  END
$$;

CREATE OR REPLACE FUNCTION private.duty_source_enabled(
  p_society_id uuid,
  p_source_kind text
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT private.module_enabled(
    p_society_id, private.duty_source_module(p_source_kind)
  )
$$;

CREATE OR REPLACE FUNCTION public.duties_source_rule_save(
  p_society_id uuid,
  p_source_kind text,
  p_enabled boolean,
  p_include_existing boolean,
  p_lead_days integer,
  p_deadline_days integer,
  p_working_days integer,
  p_worker_kind text,
  p_worker_id uuid,
  p_backup_kind text,
  p_backup_id uuid,
  p_reviewer_membership_id uuid,
  p_cover_mode text,
  p_proof_rule text,
  p_review_mode text,
  p_expected_version integer,
  p_request_id text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  current_rule public.duty_source_rules%ROWTYPE;
  saved public.duty_source_rules%ROWTYPE;
  worker_membership_id uuid :=
    CASE WHEN p_worker_kind = 'membership' THEN p_worker_id END;
  worker_roster_id uuid :=
    CASE WHEN p_worker_kind = 'roster' THEN p_worker_id END;
  backup_membership_id uuid :=
    CASE WHEN p_backup_kind = 'membership' THEN p_backup_id END;
  backup_roster_id uuid :=
    CASE WHEN p_backup_kind = 'roster' THEN p_backup_id END;
BEGIN
  IF NOT private.has_role(p_society_id, ARRAY['admin']::text[])
     OR NOT private.society_writable(p_society_id)
     OR p_source_kind NOT IN ('inspection', 'contract', 'inventory')
     OR NOT private.duty_source_enabled(p_society_id, p_source_kind) THEN
    RAISE EXCEPTION 'The Duty source is not available.'
      USING ERRCODE = '42501';
  END IF;
  IF (worker_membership_id IS NULL) = (worker_roster_id IS NULL)
     OR (worker_membership_id IS NOT NULL
       AND NOT private.duty_member_eligible(p_society_id, worker_membership_id))
     OR (worker_roster_id IS NOT NULL
       AND NOT private.duty_roster_eligible(p_society_id, worker_roster_id))
     OR (backup_membership_id IS NOT NULL
       AND NOT private.duty_member_eligible(p_society_id, backup_membership_id))
     OR (backup_roster_id IS NOT NULL
       AND NOT private.duty_roster_eligible(p_society_id, backup_roster_id))
     OR (p_review_mode = 'review'
       AND NOT private.duty_reviewer_eligible(
         p_society_id, p_reviewer_membership_id
       ))
     OR p_reviewer_membership_id = worker_membership_id
     OR p_reviewer_membership_id = backup_membership_id THEN
    RAISE EXCEPTION 'Choose active and independent Duty source people.'
      USING ERRCODE = '22023';
  END IF;

  SELECT *
  INTO current_rule
  FROM public.duty_source_rules
  WHERE society_id = p_society_id AND source_kind = p_source_kind
  FOR UPDATE;
  IF FOUND THEN
    IF EXISTS (
      SELECT 1
      FROM public.audit_logs
      WHERE society_id = p_society_id
        AND actor_id = auth.uid()
        AND action = 'duties.source.rule'
        AND entity_id = p_source_kind
        AND request_id = p_request_id
    ) THEN
      IF current_rule.enabled IS DISTINCT FROM p_enabled
         OR current_rule.include_existing IS DISTINCT FROM p_include_existing
         OR current_rule.lead_days IS DISTINCT FROM p_lead_days
         OR current_rule.deadline_days IS DISTINCT FROM p_deadline_days
         OR current_rule.working_days IS DISTINCT FROM p_working_days
         OR current_rule.worker_membership_id IS DISTINCT FROM
           worker_membership_id
         OR current_rule.worker_roster_id IS DISTINCT FROM worker_roster_id
         OR current_rule.backup_membership_id IS DISTINCT FROM
           backup_membership_id
         OR current_rule.backup_roster_id IS DISTINCT FROM backup_roster_id
         OR current_rule.reviewer_membership_id IS DISTINCT FROM
           p_reviewer_membership_id
         OR current_rule.cover_mode IS DISTINCT FROM p_cover_mode
         OR current_rule.proof_rule IS DISTINCT FROM p_proof_rule
         OR current_rule.review_mode IS DISTINCT FROM p_review_mode THEN
        RAISE EXCEPTION 'The request ID was already used for another source rule.'
          USING ERRCODE = '22023';
      END IF;
      RETURN pg_catalog.jsonb_build_object(
        'source_kind', current_rule.source_kind,
        'enabled', current_rule.enabled,
        'include_existing', current_rule.include_existing,
        'version', current_rule.version,
        'replayed', true
      );
    END IF;
    IF current_rule.version <> p_expected_version THEN
      RAISE EXCEPTION 'The Duty source rule changed. Refresh it first.'
        USING ERRCODE = '40001';
    END IF;
    UPDATE public.duty_source_rules
    SET enabled = p_enabled,
        include_existing = p_include_existing,
        baseline_at = CASE
          WHEN p_include_existing IS DISTINCT FROM include_existing
            OR (NOT p_enabled AND current_rule.enabled)
            THEN now()
          ELSE baseline_at
        END,
        lead_days = p_lead_days,
        deadline_days = p_deadline_days,
        working_days = p_working_days,
        worker_membership_id = worker_membership_id,
        worker_roster_id = worker_roster_id,
        backup_membership_id = backup_membership_id,
        backup_roster_id = backup_roster_id,
        reviewer_membership_id = p_reviewer_membership_id,
        cover_mode = p_cover_mode,
        proof_rule = p_proof_rule,
        review_mode = p_review_mode,
        version = version + 1,
        updated_by = auth.uid()
    WHERE society_id = p_society_id AND source_kind = p_source_kind
    RETURNING * INTO saved;
  ELSE
    IF p_expected_version <> 0 THEN
      RAISE EXCEPTION 'The Duty source rule changed. Refresh it first.'
        USING ERRCODE = '40001';
    END IF;
    INSERT INTO public.duty_source_rules (
      society_id, source_kind, enabled, include_existing, baseline_at,
      lead_days, deadline_days, working_days,
      worker_membership_id, worker_roster_id,
      backup_membership_id, backup_roster_id, reviewer_membership_id,
      cover_mode, proof_rule, review_mode, created_by, updated_by
    )
    VALUES (
      p_society_id, p_source_kind, p_enabled, p_include_existing, now(),
      p_lead_days, p_deadline_days, p_working_days,
      worker_membership_id, worker_roster_id,
      backup_membership_id, backup_roster_id, p_reviewer_membership_id,
      p_cover_mode, p_proof_rule, p_review_mode, auth.uid(), auth.uid()
    )
    RETURNING * INTO saved;
  END IF;

  INSERT INTO public.audit_logs (
    society_id, actor_id, actor_role, action, entity_type, entity_id,
    "after", request_id
  )
  VALUES (
    p_society_id, auth.uid(), 'admin', 'duties.source.rule',
    'duty_source_rule', p_source_kind,
    pg_catalog.jsonb_build_object(
      'enabled', saved.enabled,
      'include_existing', saved.include_existing,
      'version', saved.version
    ),
    p_request_id
  );
  RETURN pg_catalog.jsonb_build_object(
    'source_kind', saved.source_kind,
    'enabled', saved.enabled,
    'include_existing', saved.include_existing,
    'version', saved.version,
    'replayed', false
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.duties_source_rules_get(p_society_id uuid)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT COALESCE(
    pg_catalog.jsonb_agg(
      pg_catalog.jsonb_build_object(
        'source_kind', rule.source_kind,
        'enabled', rule.enabled,
        'include_existing', rule.include_existing,
        'lead_days', rule.lead_days,
        'deadline_days', rule.deadline_days,
        'working_days', rule.working_days,
        'worker', pg_catalog.jsonb_build_object(
          'kind', CASE
            WHEN rule.worker_membership_id IS NOT NULL THEN 'membership'
            ELSE 'roster'
          END,
          'id', COALESCE(
            rule.worker_membership_id, rule.worker_roster_id
          )
        ),
        'backup', CASE
          WHEN rule.backup_membership_id IS NOT NULL THEN
            pg_catalog.jsonb_build_object(
              'kind', 'membership', 'id', rule.backup_membership_id
            )
          WHEN rule.backup_roster_id IS NOT NULL THEN
            pg_catalog.jsonb_build_object(
              'kind', 'roster', 'id', rule.backup_roster_id
            )
        END,
        'reviewer_membership_id', rule.reviewer_membership_id,
        'cover_mode', rule.cover_mode,
        'proof_rule', rule.proof_rule,
        'review_mode', rule.review_mode,
        'version', rule.version,
        'last_checked_at', rule.last_checked_at,
        'last_error', rule.last_error
      )
      ORDER BY rule.source_kind
    ),
    '[]'::jsonb
  )
  FROM public.duty_source_rules AS rule
  WHERE rule.society_id = p_society_id
    AND private.has_role(p_society_id, ARRAY['admin']::text[])
$$;

CREATE OR REPLACE FUNCTION private.duty_source_next_working_day(
  p_society_id uuid,
  p_day date,
  p_count integer
)
RETURNS date
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  candidate date := p_day;
  remaining integer := p_count;
BEGIN
  WHILE remaining > 0 LOOP
    candidate := candidate + 1;
    IF private.duty_working_day(p_society_id, candidate) THEN
      remaining := remaining - 1;
    END IF;
  END LOOP;
  RETURN candidate;
END;
$$;

CREATE OR REPLACE FUNCTION public.duties_source_preview(
  p_society_id uuid,
  p_source_kind text,
  p_include_existing boolean,
  p_baseline_at timestamptz
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  match_count integer := 0;
  local_today date := (now() AT TIME ZONE 'Asia/Kolkata')::date;
BEGIN
  IF NOT private.has_role(p_society_id, ARRAY['admin']::text[])
     OR NOT private.duty_source_enabled(p_society_id, p_source_kind) THEN
    RAISE EXCEPTION 'The Duty source is not available.'
      USING ERRCODE = '42501';
  END IF;
  IF p_source_kind = 'inspection' THEN
    SELECT count(*)
    INTO match_count
    FROM public.service_request_round_checks AS round_check
    WHERE round_check.society_id = p_society_id
      AND round_check.result = 'issue'
      AND (p_include_existing OR round_check.created_at >= p_baseline_at);
  ELSIF p_source_kind = 'contract' THEN
    SELECT count(*)
    INTO match_count
    FROM public.amc_contracts AS contract
    WHERE contract.society_id = p_society_id
      AND NOT EXISTS (
        SELECT 1 FROM public.amc_contracts AS successor
        WHERE successor.society_id = contract.society_id
          AND successor.predecessor_id = contract.id
      )
      AND contract.end_date >= local_today
      AND (p_include_existing OR contract.updated_at >= p_baseline_at);
  ELSIF p_source_kind = 'inventory' THEN
    SELECT count(*)
    INTO match_count
    FROM public.housekeeping_items AS item
    WHERE item.society_id = p_society_id
      AND item.active
      AND COALESCE((
        SELECT sum(transaction.quantity)
        FROM public.housekeeping_transactions AS transaction
        WHERE transaction.society_id = item.society_id
          AND transaction.item_id = item.id
      ), 0) <= item.minimum_stock;
  ELSE
    RAISE EXCEPTION 'The Duty source is invalid.'
      USING ERRCODE = '22023';
  END IF;
  RETURN pg_catalog.jsonb_build_object(
    'source_kind', p_source_kind,
    'matches', match_count,
    'include_existing', p_include_existing
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.duties_source_reconcile(
  p_society_id uuid,
  p_source_kind text,
  p_limit integer DEFAULT 200
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  rule public.duty_source_rules%ROWTYPE;
  source record;
  matched_state public.duty_source_state%ROWTYPE;
  series public.duty_series%ROWTYPE;
  due_day date;
  version_value text;
  title_value text;
  created_count integer := 0;
  held_count integer := 0;
  local_today date := (now() AT TIME ZONE 'Asia/Kolkata')::date;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role'
     AND NOT private.has_role(p_society_id, ARRAY['admin']::text[]) THEN
    RAISE EXCEPTION 'Society administrator access is required.'
      USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (
    SELECT 1
    FROM public.duty_settings
    WHERE society_id = p_society_id AND enabled
  ) THEN
    RETURN pg_catalog.jsonb_build_object(
      'created', 0, 'held', 0, 'enabled', false
    );
  END IF;
  SELECT *
  INTO rule
  FROM public.duty_source_rules
  WHERE society_id = p_society_id AND source_kind = p_source_kind
  FOR UPDATE;
  IF NOT FOUND OR NOT rule.enabled THEN
    RETURN pg_catalog.jsonb_build_object(
      'created', 0, 'held', 0, 'enabled', false
    );
  END IF;
  IF NOT private.duty_source_enabled(p_society_id, p_source_kind) THEN
    UPDATE public.duty_source_state
    SET paused = true, last_checked_at = now()
    WHERE society_id = p_society_id AND source_kind = p_source_kind;
    RETURN pg_catalog.jsonb_build_object(
      'created', 0, 'held', 0, 'enabled', false
    );
  END IF;

  FOR source IN
    SELECT source_id, observed_at, source_day, source_version
    FROM (
      SELECT
        round_check.id AS source_id,
        round_check.created_at AS observed_at,
        round_check.check_date AS source_day,
        round_check.id::text AS source_version
      FROM public.service_request_round_checks AS round_check
      WHERE p_source_kind = 'inspection'
        AND round_check.society_id = p_society_id
        AND round_check.result = 'issue'
      UNION ALL
      SELECT
        contract.id,
        contract.updated_at,
        contract.end_date,
        contract.id::text || ':' || contract.end_date::text
      FROM public.amc_contracts AS contract
      WHERE p_source_kind = 'contract'
        AND contract.society_id = p_society_id
        AND NOT EXISTS (
          SELECT 1 FROM public.amc_contracts AS successor
          WHERE successor.society_id = contract.society_id
            AND successor.predecessor_id = contract.id
        )
        AND contract.end_date - rule.lead_days <= local_today
      UNION ALL
      SELECT
        item.id,
        now(),
        local_today,
        item.id::text
      FROM public.housekeeping_items AS item
      WHERE p_source_kind = 'inventory'
        AND item.society_id = p_society_id
        AND item.active
        AND COALESCE((
          SELECT sum(transaction.quantity)
          FROM public.housekeeping_transactions AS transaction
          WHERE transaction.society_id = item.society_id
            AND transaction.item_id = item.id
        ), 0) <= item.minimum_stock
    ) AS matches
    WHERE (
    rule.include_existing OR matches.observed_at >= rule.baseline_at
    )
    AND NOT EXISTS (
    SELECT 1
    FROM public.duty_source_state AS existing
    WHERE existing.society_id = p_society_id
      AND existing.source_kind = p_source_kind
    AND existing.source_id = matches.source_id
    AND existing.source_version = matches.source_version
      AND existing.active_episode
      AND existing.condition = 'matched'
  )
  ORDER BY matches.observed_at, matches.source_id
    LIMIT p_limit
  LOOP
    version_value := source.source_version;
    SELECT *
    INTO matched_state
    FROM public.duty_source_state
    WHERE society_id = p_society_id
      AND source_kind = p_source_kind
      AND source_id = source.source_id
    FOR UPDATE;

    IF FOUND AND matched_state.condition = 'recovered' THEN
      matched_state.duty_series_id := NULL;
    ELSIF FOUND AND matched_state.source_version = version_value
       AND matched_state.active_episode THEN
      UPDATE public.duty_source_state
      SET paused = false, last_checked_at = now()
      WHERE society_id = p_society_id
        AND source_kind = p_source_kind
        AND source_id = source.source_id;
      CONTINUE;
    END IF;

    due_day := CASE p_source_kind
      WHEN 'inspection' THEN private.duty_source_next_working_day(
        p_society_id, source.source_day::date, rule.working_days
      )
      WHEN 'inventory' THEN private.duty_source_next_working_day(
        p_society_id, local_today, rule.working_days
      )
      ELSE source.source_day::date - rule.deadline_days
    END;
    title_value := CASE p_source_kind
      WHEN 'inspection' THEN 'Follow up an inspection issue'
      WHEN 'contract' THEN 'Review a maintenance contract'
      ELSE 'Follow up low inventory'
    END;

    IF matched_state.duty_series_id IS NOT NULL THEN
      IF EXISTS (
        SELECT 1
        FROM public.duty_occurrences AS occurrence
        WHERE occurrence.society_id = p_society_id
          AND occurrence.series_id = matched_state.duty_series_id
          AND occurrence.state NOT IN ('assigned')
      ) THEN
        UPDATE public.duty_occurrences
        SET state = 'blocked',
            hold_reason = 'Source facts changed; administrator review is required',
            revision = revision + 1
        WHERE society_id = p_society_id
          AND series_id = matched_state.duty_series_id
          AND state <> 'cancelled';
        held_count := held_count + 1;
        CONTINUE;
      END IF;
      INSERT INTO public.duty_events (
        society_id, occurrence_id, series_id, event_kind,
        from_state, to_state, attempt, reason
      )
      SELECT
        occurrence.society_id, occurrence.id, occurrence.series_id,
        'cancelled', occurrence.state, 'cancelled', occurrence.attempt,
        'Source facts changed before work started'
      FROM public.duty_occurrences AS occurrence
      WHERE occurrence.society_id = p_society_id
        AND occurrence.series_id = matched_state.duty_series_id
        AND occurrence.state = 'assigned';
      UPDATE public.duty_occurrences
      SET state = 'cancelled',
          terminal_at = now(),
          revision = revision + 1
      WHERE society_id = p_society_id
        AND series_id = matched_state.duty_series_id
        AND state = 'assigned';
      UPDATE public.duty_series
      SET active = false, updated_at = now()
      WHERE society_id = p_society_id
        AND id = matched_state.duty_series_id;
    END IF;

    INSERT INTO public.duty_series (
      society_id, title, instructions, source_kind, source_reference,
      worker_membership_id, worker_roster_id,
      backup_membership_id, backup_roster_id, reviewer_membership_id,
      cover_mode, proof_rule, review_mode, schedule, active, created_by,
      updated_by
    )
    VALUES (
      p_society_id, title_value,
      'Open the source using your existing access and record the operational follow-up.',
      p_source_kind, source.source_id::text,
      rule.worker_membership_id, rule.worker_roster_id,
      rule.backup_membership_id, rule.backup_roster_id,
      rule.reviewer_membership_id, rule.cover_mode, rule.proof_rule,
      rule.review_mode,
      pg_catalog.jsonb_build_object(
        'kind', 'one_off',
        'startDate', due_day,
        'endDate', due_day,
        'holiday', 'later'
      ),
      true, rule.created_by, auth.uid()
    )
    RETURNING * INTO series;

    INSERT INTO public.duty_occurrences (
      society_id, series_id,
      occurrence_key, nominal_date, due_at,
      worker_membership_id, worker_roster_id, reviewer_membership_id,
      frozen_rules, created_by, updated_by
    )
    VALUES (
      p_society_id, series.id,
      p_source_kind || ':' || source.source_id::text || ':' || due_day::text,
      due_day, (due_day::timestamp + time '17:00') AT TIME ZONE 'Asia/Kolkata',
      rule.worker_membership_id, rule.worker_roster_id,
      rule.reviewer_membership_id,
      pg_catalog.jsonb_build_object(
        'source_kind', p_source_kind,
        'source_id', source.source_id,
        'source_version', version_value,
        'cover_mode', rule.cover_mode,
        'proof_rule', rule.proof_rule,
        'review_mode', rule.review_mode
      ),
      rule.created_by, auth.uid()
    );

    INSERT INTO public.duty_source_state (
      society_id, source_kind, source_id, source_version, observed_at,
      condition, duty_series_id, active_episode, paused
    )
    VALUES (
      p_society_id, p_source_kind, source.source_id, version_value,
      source.observed_at, 'matched', series.id, true, false
    )
    ON CONFLICT (society_id, source_kind, source_id) DO UPDATE
    SET source_version = EXCLUDED.source_version,
        observed_at = EXCLUDED.observed_at,
        condition = 'matched',
        duty_series_id = EXCLUDED.duty_series_id,
        active_episode = true,
        paused = false,
        last_checked_at = now();
    created_count := created_count + 1;
  END LOOP;

  IF p_source_kind = 'contract' THEN
    INSERT INTO public.duty_events (
      society_id, occurrence_id, series_id, event_kind,
      from_state, to_state, attempt, reason
    )
    SELECT
      occurrence.society_id, occurrence.id, occurrence.series_id,
      'cancelled', occurrence.state, 'cancelled', occurrence.attempt,
      'The maintenance contract was superseded before work started'
    FROM public.duty_source_state AS source_state
    JOIN public.duty_occurrences AS occurrence
      ON occurrence.society_id = source_state.society_id
      AND occurrence.series_id = source_state.duty_series_id
    WHERE source_state.society_id = p_society_id
      AND source_state.source_kind = 'contract'
      AND source_state.active_episode
      AND occurrence.state = 'assigned'
      AND EXISTS (
        SELECT 1
        FROM public.amc_contracts AS successor
        WHERE successor.society_id = p_society_id
          AND successor.predecessor_id = source_state.source_id
      );
    UPDATE public.duty_occurrences AS occurrence
    SET state = 'cancelled',
        terminal_at = now(),
        revision = revision + 1
    FROM public.duty_source_state AS source_state
    WHERE occurrence.society_id = source_state.society_id
      AND occurrence.series_id = source_state.duty_series_id
      AND source_state.society_id = p_society_id
      AND source_state.source_kind = 'contract'
      AND source_state.active_episode
      AND occurrence.state = 'assigned'
      AND EXISTS (
        SELECT 1
        FROM public.amc_contracts AS successor
        WHERE successor.society_id = p_society_id
          AND successor.predecessor_id = source_state.source_id
      );
    UPDATE public.duty_occurrences AS occurrence
    SET state = 'blocked',
        hold_reason = 'The maintenance contract was superseded; administrator review is required',
        revision = revision + 1
    FROM public.duty_source_state AS source_state
    WHERE occurrence.society_id = source_state.society_id
      AND occurrence.series_id = source_state.duty_series_id
      AND source_state.society_id = p_society_id
      AND source_state.source_kind = 'contract'
      AND source_state.active_episode
      AND occurrence.state NOT IN ('assigned', 'closed', 'waived', 'cancelled')
      AND EXISTS (
        SELECT 1
        FROM public.amc_contracts AS successor
        WHERE successor.society_id = p_society_id
          AND successor.predecessor_id = source_state.source_id
      );
    UPDATE public.duty_series AS duty_series
    SET active = false, updated_at = now()
    FROM public.duty_source_state AS source_state
    WHERE duty_series.society_id = source_state.society_id
      AND duty_series.id = source_state.duty_series_id
      AND source_state.society_id = p_society_id
      AND source_state.source_kind = 'contract'
      AND source_state.active_episode
      AND EXISTS (
        SELECT 1
        FROM public.amc_contracts AS successor
        WHERE successor.society_id = p_society_id
          AND successor.predecessor_id = source_state.source_id
      );
    UPDATE public.duty_source_state AS state
    SET condition = 'superseded',
        active_episode = false,
        last_checked_at = now()
    WHERE state.society_id = p_society_id
      AND state.source_kind = 'contract'
      AND state.active_episode
      AND EXISTS (
        SELECT 1
        FROM public.amc_contracts AS successor
        WHERE successor.society_id = p_society_id
          AND successor.predecessor_id = state.source_id
      );
  END IF;

  IF p_source_kind = 'inventory' THEN
    UPDATE public.duty_series AS duty_series
    SET active = false, updated_at = now()
    FROM public.duty_source_state AS source_state
    WHERE duty_series.society_id = source_state.society_id
      AND duty_series.id = source_state.duty_series_id
      AND source_state.society_id = p_society_id
      AND source_state.source_kind = 'inventory'
      AND source_state.active_episode
      AND NOT EXISTS (
        SELECT 1
        FROM public.housekeeping_items AS item
        WHERE item.society_id = source_state.society_id
          AND item.id = source_state.source_id
          AND item.active
          AND COALESCE((
            SELECT sum(transaction.quantity)
            FROM public.housekeeping_transactions AS transaction
            WHERE transaction.society_id = item.society_id
              AND transaction.item_id = item.id
          ), 0) <= item.minimum_stock
      );
    INSERT INTO public.duty_events (
      society_id, occurrence_id, series_id, event_kind,
      from_state, to_state, attempt, reason
    )
    SELECT
      occurrence.society_id, occurrence.id, occurrence.series_id,
      'cancelled', occurrence.state, 'cancelled', occurrence.attempt,
      'Inventory recovered before work started'
    FROM public.duty_source_state AS source_state
    JOIN public.duty_occurrences AS occurrence
      ON occurrence.society_id = source_state.society_id
      AND occurrence.series_id = source_state.duty_series_id
    WHERE source_state.society_id = p_society_id
      AND source_state.source_kind = 'inventory'
      AND source_state.active_episode
      AND occurrence.state = 'assigned'
      AND NOT EXISTS (
        SELECT 1
        FROM public.housekeeping_items AS item
        WHERE item.society_id = source_state.society_id
          AND item.id = source_state.source_id
          AND item.active
          AND COALESCE((
            SELECT sum(transaction.quantity)
            FROM public.housekeeping_transactions AS transaction
            WHERE transaction.society_id = item.society_id
              AND transaction.item_id = item.id
          ), 0) <= item.minimum_stock
      );
    UPDATE public.duty_occurrences AS occurrence
    SET state = 'cancelled',
        terminal_at = now(),
        revision = revision + 1
    FROM public.duty_source_state AS source_state
    WHERE occurrence.society_id = source_state.society_id
      AND occurrence.series_id = source_state.duty_series_id
      AND source_state.society_id = p_society_id
      AND source_state.source_kind = 'inventory'
      AND source_state.active_episode
      AND occurrence.state = 'assigned'
      AND NOT EXISTS (
        SELECT 1
        FROM public.housekeeping_items AS item
        WHERE item.society_id = source_state.society_id
          AND item.id = source_state.source_id
          AND item.active
          AND COALESCE((
            SELECT sum(transaction.quantity)
            FROM public.housekeeping_transactions AS transaction
            WHERE transaction.society_id = item.society_id
              AND transaction.item_id = item.id
          ), 0) <= item.minimum_stock
      );
    UPDATE public.duty_occurrences AS occurrence
    SET state = 'blocked',
        hold_reason = 'Inventory recovered after work started; administrator review is required',
        revision = revision + 1
    FROM public.duty_source_state AS source_state
    WHERE occurrence.society_id = source_state.society_id
      AND occurrence.series_id = source_state.duty_series_id
      AND source_state.society_id = p_society_id
      AND source_state.source_kind = 'inventory'
      AND source_state.active_episode
      AND occurrence.state NOT IN ('assigned', 'closed', 'waived', 'cancelled')
      AND NOT EXISTS (
        SELECT 1
        FROM public.housekeeping_items AS item
        WHERE item.society_id = source_state.society_id
          AND item.id = source_state.source_id
          AND item.active
          AND COALESCE((
            SELECT sum(transaction.quantity)
            FROM public.housekeeping_transactions AS transaction
            WHERE transaction.society_id = item.society_id
              AND transaction.item_id = item.id
          ), 0) <= item.minimum_stock
      );
    UPDATE public.duty_source_state AS state
    SET condition = 'recovered',
        active_episode = false,
        paused = false,
        last_checked_at = now()
    WHERE state.society_id = p_society_id
      AND state.source_kind = 'inventory'
      AND state.active_episode
      AND NOT EXISTS (
        SELECT 1
        FROM public.housekeeping_items AS item
        WHERE item.society_id = state.society_id
          AND item.id = state.source_id
          AND item.active
          AND COALESCE((
            SELECT sum(transaction.quantity)
            FROM public.housekeeping_transactions AS transaction
            WHERE transaction.society_id = item.society_id
              AND transaction.item_id = item.id
          ), 0) <= item.minimum_stock
      );
  END IF;

  UPDATE public.duty_source_rules
  SET last_checked_at = now(), last_error = NULL
  WHERE society_id = p_society_id AND source_kind = p_source_kind;
  RETURN pg_catalog.jsonb_build_object(
    'created', created_count,
    'held', held_count,
    'enabled', true
  );
END;
$$;

REVOKE ALL ON FUNCTION private.duty_source_module(text)
  FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION private.duty_source_enabled(uuid, text)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.duty_source_next_working_day(
  uuid, date, integer
) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.duty_source_module(text)
  TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION private.duty_source_enabled(uuid, text)
  TO service_role;

REVOKE ALL ON FUNCTION public.duties_source_rule_save(
  uuid, text, boolean, boolean, integer, integer, integer, text, uuid,
  text, uuid, uuid, text, text, text, integer, text
) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.duties_source_rules_get(uuid)
  FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.duties_source_preview(
  uuid, text, boolean, timestamptz
) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.duties_source_reconcile(uuid, text, integer)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.duties_source_rule_save(
  uuid, text, boolean, boolean, integer, integer, integer, text, uuid,
  text, uuid, uuid, text, text, text, integer, text
) TO authenticated;
GRANT EXECUTE ON FUNCTION public.duties_source_rules_get(uuid)
  TO authenticated;
GRANT EXECUTE ON FUNCTION public.duties_source_preview(
  uuid, text, boolean, timestamptz
) TO authenticated;
GRANT EXECUTE ON FUNCTION public.duties_source_reconcile(uuid, text, integer)
  TO authenticated, service_role;

CREATE OR REPLACE FUNCTION private.duty_source_module_transition()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  mapped_kind text;
BEGIN
  mapped_kind := CASE NEW.module_key
    WHEN 'service_request' THEN 'inspection'
    WHEN 'amc' THEN 'contract'
    WHEN 'housekeeping' THEN 'inventory'
  END;
  IF mapped_kind IS NOT NULL AND NEW.enabled IS DISTINCT FROM OLD.enabled THEN
    UPDATE public.duty_source_state
    SET paused = NOT NEW.enabled,
        last_checked_at = now()
    WHERE society_id = NEW.society_id
      AND source_kind = mapped_kind;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER module_configs_duty_source_transition
  AFTER UPDATE OF enabled ON public.module_configs
  FOR EACH ROW EXECUTE FUNCTION private.duty_source_module_transition();

REVOKE ALL ON FUNCTION private.duty_source_module_transition()
  FROM PUBLIC, anon, authenticated, service_role;
