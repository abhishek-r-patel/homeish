-- P71B gates inspection-linked P69 Duties on a passed, independent recheck.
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
    SELECT count(*) INTO match_count
    FROM public.service_request_round_issues AS issue
    JOIN public.service_request_round_checks AS root_check
      ON root_check.society_id = issue.society_id
      AND root_check.id = issue.root_check_id
    WHERE issue.society_id = p_society_id
      AND issue.status = 'open'
      AND (p_include_existing OR issue.opened_at >= p_baseline_at);
  ELSIF p_source_kind = 'contract' THEN
    SELECT count(*) INTO match_count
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
    SELECT count(*) INTO match_count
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
REVOKE ALL ON FUNCTION public.duties_source_preview(
  uuid, text, boolean, timestamptz
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.duties_source_preview(
  uuid, text, boolean, timestamptz
) TO authenticated;

CREATE OR REPLACE FUNCTION private.duty_inspection_gate()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  series public.duty_series;
  source_state public.duty_source_state;
  issue public.service_request_round_issues;
  point public.service_request_inspection_points;
  pending public.service_request_rechecks;
  passed public.service_request_rechecks;
  next_sequence integer;
  recheck_day date;
BEGIN
  SELECT * INTO series
  FROM public.duty_series
  WHERE society_id = NEW.society_id AND id = NEW.series_id;
  IF NOT FOUND OR series.source_kind IS DISTINCT FROM 'inspection' THEN
    RETURN NEW;
  END IF;
  SELECT * INTO source_state
  FROM public.duty_source_state
  WHERE society_id = NEW.society_id
    AND source_kind = 'inspection'
    AND duty_series_id = series.id
  ORDER BY last_checked_at DESC
  LIMIT 1;
  SELECT issue_row.* INTO issue
  FROM public.service_request_round_issues AS issue_row
  WHERE issue_row.society_id = NEW.society_id
    AND issue_row.root_check_id = source_state.source_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'The linked inspection issue is unavailable.'
      USING ERRCODE = 'P0002';
  END IF;
  SELECT * INTO point
  FROM public.service_request_inspection_points
  WHERE society_id = issue.society_id AND id = issue.point_id;

  IF NEW.state = 'closed'
     AND OLD.state = 'submitted' THEN
    SELECT * INTO passed
    FROM public.service_request_rechecks
    WHERE society_id = NEW.society_id
      AND issue_id = issue.id
      AND duty_occurrence_id = NEW.id
      AND duty_attempt = NEW.attempt
      AND result = 'pass'
    ORDER BY sequence DESC
    LIMIT 1;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'A passed inspection recheck is required.'
        USING ERRCODE = '22023';
    END IF;
  ELSIF NEW.state IN ('submitted', 'closed')
     AND OLD.state NOT IN ('submitted', 'closed') THEN
    SELECT COALESCE(max(sequence), 0) + 1 INTO next_sequence
    FROM public.service_request_rechecks
    WHERE society_id = NEW.society_id AND issue_id = issue.id;
    recheck_day := private.duty_source_next_working_day(
      NEW.society_id,
      (now() AT TIME ZONE 'Asia/Kolkata')::date,
      1
    );
    INSERT INTO public.service_request_rechecks (
      society_id, issue_id, sequence, result,
      fixer_membership_id, fixer_roster_id, due_at,
      duty_occurrence_id, duty_attempt
    ) VALUES (
      NEW.society_id, issue.id, next_sequence, 'pending',
      NEW.worker_membership_id, NEW.worker_roster_id,
      (
        recheck_day::timestamp
        + COALESCE(point.expected_time, time '17:00')
      ) AT TIME ZONE 'Asia/Kolkata',
      NEW.id, NEW.attempt
    );
    NEW.state := 'submitted';
    NEW.accepted_submission_at := NULL;
    NEW.terminal_at := NULL;
  ELSIF NEW.state IN ('rework', 'assigned')
     AND NEW.attempt > OLD.attempt THEN
    UPDATE public.service_request_round_issues
    SET status = 'open',
        resolved_at = NULL,
        version = version + 1
    WHERE id = issue.id;
    UPDATE public.duty_source_state
    SET condition = 'matched',
        active_episode = true,
        last_checked_at = now()
    WHERE society_id = NEW.society_id
      AND source_kind = 'inspection'
      AND source_id = issue.root_check_id;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION private.duty_inspection_gate()
  FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER duty_inspection_gate
  BEFORE UPDATE OF state, attempt ON public.duty_occurrences
  FOR EACH ROW EXECUTE FUNCTION private.duty_inspection_gate();

CREATE OR REPLACE FUNCTION public.duties_inspection_rechecks(
  p_society_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  actor_membership_id uuid := private.duty_actor_membership(p_society_id);
  actor_roster_id uuid := private.duty_guard_roster(p_society_id);
BEGIN
  IF NOT private.has_role(
    p_society_id,
    ARRAY['admin', 'committee', 'guard', 'hk_supervisor']::text[]
  ) THEN
    RAISE EXCEPTION 'Duties access is required.'
      USING ERRCODE = '42501';
  END IF;
  RETURN COALESCE((
    SELECT pg_catalog.jsonb_agg(
      pg_catalog.jsonb_build_object(
        'occurrence_id', occurrence.id,
        'status', latest.result,
        'due_at', latest.due_at,
        'late', latest.result = 'pending' AND latest.due_at < now(),
        'issue_id', latest.issue_id,
        'linked_staff', EXISTS (
          SELECT 1
          FROM public.staff_account_links AS link
          JOIN public.memberships AS linked_member
            ON linked_member.society_id = link.society_id
            AND linked_member.user_id = link.user_id
          WHERE link.society_id = occurrence.society_id
            AND link.active
            AND linked_member.id = occurrence.worker_membership_id
        )
      ) ORDER BY occurrence.id
    )
    FROM public.duty_occurrences AS occurrence
    JOIN public.duty_series AS series
      ON series.society_id = occurrence.society_id
      AND series.id = occurrence.series_id
    JOIN LATERAL (
      SELECT recheck.*
      FROM public.service_request_rechecks AS recheck
      WHERE recheck.society_id = occurrence.society_id
        AND recheck.duty_occurrence_id = occurrence.id
      ORDER BY recheck.sequence DESC
      LIMIT 1
    ) AS latest ON true
    WHERE occurrence.society_id = p_society_id
      AND series.source_kind = 'inspection'
      AND (
        private.has_role(
          p_society_id, ARRAY['admin', 'committee']::text[]
        )
        OR occurrence.worker_membership_id = actor_membership_id
        OR occurrence.worker_roster_id = actor_roster_id
        OR occurrence.reviewer_membership_id = actor_membership_id
      )
  ), '[]'::jsonb);
END;
$$;
REVOKE ALL ON FUNCTION public.duties_inspection_rechecks(uuid)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.duties_inspection_rechecks(uuid)
  TO authenticated;

