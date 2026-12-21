-- Homeish demo seed v2: staff, duties, housekeeping stock, patrol and SOS.
-- Defines private.demo_v2_staff(p_ctx, p_reset_day) plus private helpers.

CREATE OR REPLACE FUNCTION private.demo_v2_staff_ts(p_day date, p_time time)
RETURNS timestamptz LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT (p_day + p_time) AT TIME ZONE 'Asia/Kolkata'
$$;

-- Mirrors public.staff_month_sign without the role and timing checks.
CREATE OR REPLACE FUNCTION private.demo_v2_staff_sign(
  p_soc uuid, p_month date, p_version int, p_at timestamptz, p_actor uuid
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
#variable_conflict use_variable
DECLARE
  v_end date := (p_month + interval '1 month')::date;
  v_id uuid;
BEGIN
  INSERT INTO public.staff_month_versions (society_id, month_start, version, status, signed_at, signed_by, created_at)
  VALUES (p_soc, p_month, p_version, 'signed', p_at, p_actor, p_at)
  RETURNING id INTO v_id;
  INSERT INTO public.staff_statement_lines (
    society_id, month_version_id, shift_id, staff_id, staff_code, staff_name, team_name, area_name,
    start_date, planned_start, planned_end, status, actual_start, actual_end, actual_minutes,
    cover_for_shift, corrected, created_at)
  SELECT p_soc, v_id, s.id, m.id, m.staff_code, m.full_name, t.name, NULL,
    s.original_date, s.starts_at, s.ends_at, k.status, k.actual_started_at, k.actual_finished_at,
    CASE WHEN k.actual_started_at IS NULL THEN NULL
      ELSE floor(extract(epoch FROM (k.actual_finished_at - k.actual_started_at)) / 60)::int END,
    c.id, k.corrected_by IS NOT NULL, p_at
  FROM public.staff_shifts s
  JOIN public.staff_members m ON m.society_id = s.society_id AND m.id = s.staff_id
  JOIN public.staff_teams t ON t.society_id = s.society_id AND t.id = s.team_id
  JOIN public.staff_shift_marks k ON k.society_id = s.society_id AND k.shift_id = s.id
  LEFT JOIN public.staff_cover_links c
    ON c.society_id = s.society_id AND c.original_shift_id = s.id AND c.state = 'confirmed'
  WHERE s.society_id = p_soc AND s.original_date >= p_month AND s.original_date < v_end
    AND s.state <> 'cancelled';
  UPDATE public.staff_shift_marks k SET locked_month_version = v_id
  FROM public.staff_shifts s
  WHERE k.society_id = p_soc AND s.society_id = p_soc AND k.shift_id = s.id
    AND s.original_date >= p_month AND s.original_date < v_end;
  UPDATE public.staff_no_work_expected SET month_version_id = v_id
  WHERE society_id = p_soc AND unconfigured_date >= p_month AND unconfigured_date < v_end;
  PERFORM private.demo_v2_audit(p_soc, p_actor, 'admin', 'staff.month.sign', 'staff_month_version',
    v_id::text, p_at, jsonb_build_object('month', p_month, 'version', p_version), NULL, NULL);
  RETURN v_id;
END;
$$;

CREATE OR REPLACE FUNCTION private.demo_v2_staff_society(p_ctx jsonb, p_reset_day date)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
#variable_conflict use_variable
DECLARE
  d date := p_reset_day;
  v_soc uuid := (p_ctx->>'societyId')::uuid;
  v_admin uuid := (p_ctx->'admin'->>'userId')::uuid;
  v_hk uuid := (p_ctx->'housekeeping'->>'userId')::uuid;
  v_hk_m uuid := (p_ctx->'housekeeping'->>'membershipId')::uuid;
  v_e date := (date_trunc('month', p_reset_day - 5) - interval '2 months')::date;
  v_l date := (date_trunc('month', p_reset_day - 5) - interval '1 month')::date;
  v_wk date := date_trunc('week', p_reset_day)::date;
  v_staff jsonb;
  t_gen uuid; t_hk uuid; t_mnt uuid; t_grd uuid; t_old uuid;
  v_x1 date; v_x2 date;
  v_rota_last uuid; v_rota_old uuid; v_rota_now uuid; v_rota_next uuid;
  v_shift uuid; v_mark uuid; v_q uuid; v_day date;
  v_ev1 uuid; v_ll1 uuid; v_ll2 uuid; v_l_at timestamptz;
  v_prev public.staff_shift_marks;
  v_prak_to date;
BEGIN
  SELECT jsonb_object_agg(s->>'key', s->>'id') INTO v_staff FROM jsonb_array_elements(p_ctx->'societyStaff') s;

  UPDATE public.module_configs
  SET settings = COALESCE(settings, '{}'::jsonb) || jsonb_build_object(
        'shift_cutover_date', v_e, 'delegation_enabled', true, 'manager_title', 'Estate Manager',
        'publication_policy', 'team', 'strict_overdue_clearance', false),
      updated_by = v_admin
  WHERE society_id = v_soc AND module_key = 'staff';
  PERFORM private.demo_v2_audit(v_soc, v_admin, 'admin', 'staff.cover_settings.update', 'module_config', v_soc::text,
    private.demo_v2_staff_ts(v_e - 14, '11:00'),
    jsonb_build_object('delegation_enabled', true, 'manager_title', 'Estate Manager', 'publication_policy', 'team', 'strict_overdue_clearance', false),
    jsonb_build_object('delegation_enabled', false, 'manager_title', 'Facility Manager', 'publication_policy', 'manager', 'strict_overdue_clearance', false),
    NULL);

  -- Teams
  SELECT id INTO t_gen FROM public.staff_teams WHERE society_id = v_soc AND name = 'General';
  INSERT INTO public.staff_teams (society_id, name, active, created_at, created_by)
  VALUES (v_soc, 'Housekeeping', true, private.demo_v2_staff_ts(v_e - 12, '10:00'), v_admin) RETURNING id INTO t_hk;
  INSERT INTO public.staff_teams (society_id, name, active, created_at, created_by)
  VALUES (v_soc, 'Maintenance', true, private.demo_v2_staff_ts(v_e - 12, '10:05'), v_admin) RETURNING id INTO t_mnt;
  INSERT INTO public.staff_teams (society_id, name, active, created_at, created_by)
  VALUES (v_soc, 'Gardening', true, private.demo_v2_staff_ts(v_e - 12, '10:10'), v_admin) RETURNING id INTO t_grd;
  INSERT INTO public.staff_teams (society_id, name, active, created_at, created_by)
  VALUES (v_soc, 'Festival decoration crew', false, private.demo_v2_staff_ts(v_e - 12, '10:15'), v_admin) RETURNING id INTO t_old;
  PERFORM private.demo_v2_audit(v_soc, v_admin, 'admin', 'staff.team.save', 'staff_team', t.id::text, t.created_at,
    jsonb_build_object('name', t.name, 'active', t.active), NULL, NULL)
  FROM public.staff_teams t WHERE t.id IN (t_hk, t_mnt, t_grd, t_old);

  INSERT INTO public.staff_delegations (society_id, membership_id, scope, title, team_ids, active, created_at, created_by, updated_at, updated_by)
  VALUES (v_soc, v_hk_m, 'selected', 'Housekeeping Supervisor', ARRAY[t_hk], true,
    private.demo_v2_staff_ts(v_e - 10, '11:30'), v_admin, private.demo_v2_staff_ts(v_e - 10, '11:30'), v_admin);
  PERFORM private.demo_v2_audit(v_soc, v_admin, 'admin', 'staff.delegation.save', 'staff_delegation', g.id::text, g.created_at,
    jsonb_build_object('membership_id', g.membership_id, 'scope', g.scope, 'team_ids', to_jsonb(g.team_ids), 'active', g.active), NULL, NULL)
  FROM public.staff_delegations g WHERE g.society_id = v_soc;

  -- Usual shift patterns
  DROP TABLE IF EXISTS pg_temp.demo_ss_pat;
  CREATE TEMP TABLE demo_ss_pat ON COMMIT DROP AS
  SELECT gen_random_uuid() AS id, x.key, (v_staff->>x.key)::uuid AS staff_id, x.team_id, x.st, x.et, x.flex,
    array_position(ARRAY['monday','tuesday','wednesday','thursday','friday','saturday','sunday'], lower(m.weekly_off))::smallint AS off
  FROM (VALUES
    ('supervisor', t_gen, time '09:00', time '18:00', false),
    ('accounts', t_gen, time '10:00', time '14:00', false),
    ('plumber', t_mnt, time '08:00', time '17:00', false),
    ('electrician', t_mnt, time '09:00', time '18:00', false),
    ('stp', t_mnt, time '07:00', time '15:00', false),
    ('pump', t_mnt, time '06:00', time '14:00', false),
    ('gardener', t_grd, time '06:30', time '13:30', false),
    ('hk1', t_hk, time '07:00', time '15:00', false),
    ('hk2', t_hk, time '07:00', time '15:00', false),
    ('hk3', t_hk, time '14:00', time '22:00', true),
    ('hk4', t_hk, time '07:00', time '15:00', false)
  ) AS x(key, team_id, st, et, flex)
  JOIN public.staff_members m ON m.id = (v_staff->>x.key)::uuid;

  INSERT INTO public.staff_shift_patterns (id, society_id, staff_id, team_id, mode, weekdays, starts_at, ends_at,
    fixed_weekly_off, flexible_weekly_off, effective_from, active, created_at, created_by, updated_at, updated_by)
  SELECT p.id, v_soc, p.staff_id, p.team_id, 'usual',
    CASE WHEN p.flex THEN ARRAY[1,2,3,4,5,6,7]::smallint[]
      ELSE ARRAY(SELECT g::smallint FROM generate_series(1, 7) g WHERE g <> p.off) END,
    p.st, p.et, CASE WHEN p.flex THEN NULL ELSE p.off END, p.flex, v_e, true,
    private.demo_v2_staff_ts(v_e - 7, '12:00'), CASE WHEN p.team_id = t_hk THEN v_hk ELSE v_admin END,
    private.demo_v2_staff_ts(v_e - 7, '12:00'), CASE WHEN p.team_id = t_hk THEN v_hk ELSE v_admin END
  FROM pg_temp.demo_ss_pat p;

  -- Prakash Gowda: usual pattern until he moved to relief duty, then left at d-45.
  v_prak_to := LEAST(d - 91, v_e - 1);
  INSERT INTO public.staff_shift_patterns (society_id, staff_id, team_id, mode, weekdays, starts_at, ends_at,
    fixed_weekly_off, flexible_weekly_off, effective_from, effective_through, active, created_at, created_by, updated_at, updated_by)
  VALUES
    (v_soc, (v_staff->>'hk5')::uuid, t_hk, 'usual', ARRAY[1,2,3,4,6,7]::smallint[], '07:00', '15:00', 5, false,
      v_e - 200, v_prak_to, true, private.demo_v2_staff_ts(v_e - 200, '12:00'), v_hk, private.demo_v2_staff_ts(v_prak_to, '12:00'), v_hk),
    (v_soc, (v_staff->>'hk5')::uuid, t_hk, 'relief_only', ARRAY[]::smallint[], NULL, NULL, 5, false,
      v_prak_to + 1, d - 45, true, private.demo_v2_staff_ts(v_prak_to, '12:05'), v_hk, private.demo_v2_staff_ts(d - 45, '12:05'), v_hk);

  PERFORM private.demo_v2_audit(v_soc, p.created_by, CASE WHEN p.created_by = v_hk THEN 'hk_supervisor' ELSE 'admin' END,
    'staff.pattern.save', 'staff_shift_pattern', p.id::text, p.created_at,
    jsonb_build_object('mode', p.mode, 'staff_id', p.staff_id, 'team_id', p.team_id,
      'effective_from', p.effective_from, 'effective_through', p.effective_through), NULL, NULL)
  FROM public.staff_shift_patterns p WHERE p.society_id = v_soc;

  -- Planned shifts from the cutover to two weeks ahead
  DROP TABLE IF EXISTS pg_temp.demo_ss_shift;
  CREATE TEMP TABLE demo_ss_shift ON COMMIT DROP AS
  SELECT gen_random_uuid() AS id, p.key, p.staff_id, p.team_id, p.id AS pattern_id, 'pattern'::text AS source,
    p.id::text AS slot_key, g::date AS day,
    private.demo_v2_staff_ts(g::date, p.st) AS starts_at, private.demo_v2_staff_ts(g::date, p.et) AS ends_at,
    'planned'::text AS state, NULL::text AS added_reason, false AS no_shift, NULL::uuid AS rota_id,
    NULL::text AS mark, NULL::text AS dispute, abs(hashtext(p.key || g::date::text)) AS h
  FROM pg_temp.demo_ss_pat p
  CROSS JOIN generate_series(v_e, d + 13, interval '1 day') g
  WHERE extract(isodow FROM g)::smallint = ANY(
    CASE WHEN p.flex THEN ARRAY[1,2,3,4,5,6,7]::smallint[]
      ELSE ARRAY(SELECT x::smallint FROM generate_series(1, 7) x WHERE x <> p.off) END);

  INSERT INTO pg_temp.demo_ss_shift
  SELECT gen_random_uuid(), 'hk5', (v_staff->>'hk5')::uuid, t_hk, NULL, 'relief',
    'relief:' || v_admin || ':' || gen_random_uuid(), x.day,
    private.demo_v2_staff_ts(x.day, '07:00'), private.demo_v2_staff_ts(x.day, '15:00'),
    'planned', 'Relief cover', false, NULL, NULL, NULL, abs(hashtext('hk5' || x.day::text))
  FROM (VALUES (v_e + 3), (v_e + 10)) x(day);

  -- Parvathi takes one flexible rest day a week.
  UPDATE pg_temp.demo_ss_shift s SET state = 'cancelled', added_reason = 'Weekly rest'
  WHERE s.key = 'hk3'
    AND s.day = date_trunc('week', s.day)::date + (abs(hashtext('rest' || date_trunc('week', s.day)::date::text)) % 5);

  v_x1 := CASE WHEN extract(isodow FROM d - 20) = 7 THEN d - 19 ELSE d - 20 END;
  v_x2 := CASE WHEN extract(isodow FROM d + 6) = 7 THEN d + 7 ELSE d + 6 END;
  UPDATE pg_temp.demo_ss_shift SET state = 'cancelled', added_reason = 'No Shifts', no_shift = true
  WHERE key = 'accounts' AND day IN (v_x1, v_x2);

  -- Time off
  DROP TABLE IF EXISTS pg_temp.demo_ss_off;
  CREATE TEMP TABLE demo_ss_off ON COMMIT DROP AS
  SELECT x.key, (v_staff->>x.key)::uuid AS staff_id, x.f, x.t, x.kind, x.state, x.reason
  FROM (VALUES
    ('hk1', v_l + 9, v_l + 10, 'leave', 'confirmed', 'Daughter''s school admission in Mandya'),
    ('accounts', v_e + 14, v_e + 15, 'leave', 'confirmed', 'Family function in Mysuru'),
    ('plumber', CASE WHEN extract(isodow FROM d - 8) = 2 THEN d - 9 ELSE d - 8 END,
      CASE WHEN extract(isodow FROM d - 8) = 2 THEN d - 9 ELSE d - 8 END, 'absence', 'confirmed', 'Did not report and was not reachable by phone'),
    ('hk2', d + 5, d + 6, 'leave', 'proposed', 'Village temple festival in Hassan'),
    ('hk4', d + 1, d + 3, 'leave', 'rejected', 'Personal work')
  ) AS x(key, f, t, kind, state, reason)
  UNION ALL
  SELECT 'hk3', (v_staff->>'hk3')::uuid, s.day, s.day, 'rest', 'confirmed', 'Weekly rest day'
  FROM pg_temp.demo_ss_shift s
  WHERE s.key = 'hk3' AND s.added_reason = 'Weekly rest' AND s.day >= v_wk - 28 AND s.day < v_wk;

  INSERT INTO public.staff_time_off (society_id, staff_id, starts_on, ends_on, kind, state, reason, requested_by, decided_by, decided_at, created_at)
  SELECT v_soc, o.staff_id, o.f, o.t, o.kind, o.state, o.reason,
    CASE WHEN o.key LIKE 'hk%' THEN v_hk ELSE v_admin END,
    CASE WHEN o.state = 'proposed' THEN NULL ELSE v_admin END,
    CASE WHEN o.state = 'proposed' THEN NULL
      WHEN o.kind = 'absence' THEN private.demo_v2_staff_ts(o.f, '17:00')
      ELSE private.demo_v2_staff_ts(o.f - 4, '12:30') END,
    CASE WHEN o.kind = 'absence' THEN private.demo_v2_staff_ts(o.f, '16:30')
      WHEN o.state = 'proposed' THEN private.demo_v2_staff_ts(d - 1, '10:15')
      ELSE private.demo_v2_staff_ts(o.f - 5, '09:30') END
  FROM pg_temp.demo_ss_off o;

  -- Shift outcomes
  UPDATE pg_temp.demo_ss_shift s SET mark = CASE
      WHEN EXISTS (SELECT 1 FROM pg_temp.demo_ss_off o WHERE o.staff_id = s.staff_id AND o.state = 'confirmed'
        AND o.kind IN ('leave', 'rest') AND s.day BETWEEN o.f AND o.t) THEN 'leave'
      WHEN EXISTS (SELECT 1 FROM pg_temp.demo_ss_off o WHERE o.staff_id = s.staff_id AND o.state = 'confirmed'
        AND o.kind = 'absence' AND s.day BETWEEN o.f AND o.t) THEN 'absent'
      WHEN s.h % 37 = 0 THEN 'absent'
      ELSE 'present' END
  WHERE s.state <> 'cancelled' AND s.day < d AND NOT (s.day = d - 1 AND s.key IN ('gardener', 'pump'));
  UPDATE pg_temp.demo_ss_shift SET state = 'complete' WHERE mark IS NOT NULL;
  UPDATE pg_temp.demo_ss_shift SET state = 'started'
  WHERE day = d AND state = 'planned' AND starts_at <= private.demo_v2_staff_ts(d, '07:00');

  UPDATE pg_temp.demo_ss_shift SET dispute = 'resolved'
  WHERE id = (SELECT id FROM pg_temp.demo_ss_shift WHERE key = 'hk2' AND mark = 'present'
    AND day >= v_l + 12 AND day < (v_l + interval '1 month')::date ORDER BY day LIMIT 1);
  UPDATE pg_temp.demo_ss_shift SET dispute = 'open'
  WHERE id = (SELECT id FROM pg_temp.demo_ss_shift WHERE key = 'hk1' AND mark = 'present'
    AND day BETWEEN d - 6 AND d - 2 ORDER BY day DESC LIMIT 1);

  -- Housekeeping rota versions
  INSERT INTO public.staff_rota_versions (society_id, team_id, week_start, state, version, created_at, created_by, published_at, published_by)
  VALUES (v_soc, t_hk, v_wk - 7, 'published', 1, private.demo_v2_staff_ts(v_wk - 11, '15:00'), v_hk,
    private.demo_v2_staff_ts(v_wk - 10, '17:30'), v_hk) RETURNING id INTO v_rota_last;
  INSERT INTO public.staff_rota_versions (society_id, team_id, week_start, state, version, shortage_reason, created_at, created_by, published_at, published_by)
  VALUES (v_soc, t_hk, v_wk, 'superseded', 1, 'Renuka Devi is serving notice, so weekday mornings are one attendant short',
    private.demo_v2_staff_ts(v_wk - 4, '15:00'), v_hk, private.demo_v2_staff_ts(v_wk - 3, '17:30'), v_hk) RETURNING id INTO v_rota_old;
  INSERT INTO public.staff_rota_versions (society_id, team_id, week_start, state, version, created_at, created_by, published_at, published_by)
  VALUES (v_soc, t_hk, v_wk, 'published', 2, private.demo_v2_staff_ts(v_wk - 1, '11:00'), v_hk,
    private.demo_v2_staff_ts(v_wk - 1, '18:00'), v_hk) RETURNING id INTO v_rota_now;
  INSERT INTO public.staff_rota_versions (society_id, team_id, week_start, state, version, created_at, created_by)
  VALUES (v_soc, t_hk, v_wk + 7, 'draft', 1, private.demo_v2_staff_ts(d, '09:40'), v_hk) RETURNING id INTO v_rota_next;
  UPDATE pg_temp.demo_ss_shift SET rota_id = CASE WHEN day < v_wk THEN v_rota_last ELSE v_rota_now END
  WHERE team_id = t_hk AND day >= v_wk - 7 AND day < v_wk + 7 AND source = 'pattern';
  INSERT INTO pg_temp.demo_ss_shift
  SELECT gen_random_uuid(), 'hk4', (v_staff->>'hk4')::uuid, t_hk, NULL, 'rota',
    'rota:' || v_rota_next || ':' || gen_random_uuid(), v_wk + 12,
    private.demo_v2_staff_ts(v_wk + 12, '15:00'), private.demo_v2_staff_ts(v_wk + 12, '22:00'),
    'draft', 'Clubhouse booking clean-up', false, v_rota_next, NULL, NULL, 1;

  ALTER TABLE pg_temp.demo_ss_shift ADD COLUMN mark_id uuid DEFAULT gen_random_uuid(),
    ADD COLUMN a_start timestamptz, ADD COLUMN a_end timestamptz, ADD COLUMN marked_by uuid, ADD COLUMN marked_at timestamptz;
  UPDATE pg_temp.demo_ss_shift SET
    a_start = CASE WHEN mark = 'present' THEN starts_at + ((h % 21) - 8) * interval '1 minute' END,
    a_end = CASE WHEN mark = 'present' THEN ends_at + (((h / 21) % 26) - 5) * interval '1 minute' END,
    marked_by = CASE WHEN team_id = t_hk THEN v_hk ELSE v_admin END,
    marked_at = ends_at + interval '25 minutes'
  WHERE mark IS NOT NULL;

  INSERT INTO public.staff_shifts (id, society_id, staff_id, team_id, pattern_id, rota_version_id, source, slot_key,
    original_date, starts_at, ends_at, state, added_reason, no_shift_confirmed, revision, created_at, created_by, updated_at)
  SELECT s.id, v_soc, s.staff_id, s.team_id, s.pattern_id, s.rota_id, s.source, s.slot_key, s.day, s.starts_at, s.ends_at,
    s.state, s.added_reason, s.no_shift, CASE WHEN s.state = 'cancelled' THEN 2 ELSE 1 END,
    CASE WHEN s.source = 'pattern' THEN private.demo_v2_staff_ts(GREATEST(s.day - 7, v_e - 7), '12:00')
      ELSE private.demo_v2_staff_ts(LEAST(s.day - 3, d), '10:00') END,
    CASE WHEN s.source = 'relief' THEN v_admin WHEN s.team_id = t_hk THEN v_hk ELSE v_admin END,
    CASE WHEN s.mark IS NOT NULL THEN s.marked_at
      WHEN s.state = 'cancelled' THEN private.demo_v2_staff_ts(LEAST(s.day - 2, d), '10:00')
      WHEN s.state = 'started' THEN s.starts_at
      ELSE private.demo_v2_staff_ts(LEAST(GREATEST(s.day - 7, v_e - 7), d), '12:00') END
  FROM pg_temp.demo_ss_shift s;

  INSERT INTO public.staff_shift_marks (id, society_id, shift_id, status, actual_started_at, actual_finished_at, marked_by,
    corrected_by, dispute_state, version, created_at, updated_at)
  SELECT s.mark_id, v_soc, s.id, s.mark, s.a_start, s.a_end, s.marked_by,
    CASE WHEN s.dispute = 'resolved' THEN v_admin END, COALESCE(s.dispute, 'none'),
    CASE WHEN s.dispute = 'resolved' THEN 2 ELSE 1 END, s.marked_at,
    CASE WHEN s.dispute = 'resolved' THEN private.demo_v2_staff_ts(s.day + 2, '11:00') ELSE s.marked_at END
  FROM pg_temp.demo_ss_shift s WHERE s.mark IS NOT NULL;

  INSERT INTO public.staff_shift_changes (society_id, shift_mark_id, next_status, next_started_at, next_finished_at,
    action, reason, actor_id, actor_is_subject, created_at)
  SELECT v_soc, s.mark_id,
    CASE WHEN s.dispute = 'resolved' THEN 'absent' ELSE s.mark END,
    CASE WHEN s.dispute = 'resolved' THEN NULL ELSE s.a_start END,
    CASE WHEN s.dispute = 'resolved' THEN NULL ELSE s.a_end END,
    'create', 'Recorded shift actual', s.marked_by, false, s.marked_at
  FROM pg_temp.demo_ss_shift s WHERE s.mark IS NOT NULL;

  -- Attendance queries: one resolved in the earlier month, one still open this week
  SELECT id, mark_id, day INTO v_shift, v_mark, v_day FROM pg_temp.demo_ss_shift WHERE dispute = 'resolved';
  IF v_mark IS NOT NULL THEN
    INSERT INTO public.staff_attendance_queries (society_id, shift_mark_id, reason, status, raised_by, resolved_by, resolution, created_at, resolved_at)
    VALUES (v_soc, v_mark, 'Shanthamma was cleaning Tower C stairwells all morning; the register entry was missed', 'resolved', v_hk,
      v_admin, 'Checked with the Tower C guard and the cleaning checklist; marked present', private.demo_v2_staff_ts(v_day + 1, '10:00'),
      private.demo_v2_staff_ts(v_day + 2, '11:00'));
    INSERT INTO public.staff_shift_changes (society_id, shift_mark_id, previous_status, next_status, next_started_at, next_finished_at,
      action, reason, actor_id, actor_is_subject, created_at)
    SELECT v_soc, s.mark_id, 'absent', 'present', s.a_start, s.a_end, 'resolve',
      'Attendance query upheld after checking the cleaning checklist', v_admin, false, private.demo_v2_staff_ts(s.day + 2, '11:00')
    FROM pg_temp.demo_ss_shift s WHERE s.id = v_shift;
  END IF;
  SELECT mark_id, day INTO v_mark, v_day FROM pg_temp.demo_ss_shift WHERE dispute = 'open';
  IF v_mark IS NOT NULL THEN
    INSERT INTO public.staff_attendance_queries (society_id, shift_mark_id, reason, status, raised_by, created_at)
    VALUES (v_soc, v_mark, 'Lakshmamma says she stayed until 16:30 to finish the clubhouse deep clean', 'open', v_hk,
      private.demo_v2_staff_ts(v_day + 1, '09:15'));
  END IF;

  -- Cover links
  SELECT id INTO v_shift FROM pg_temp.demo_ss_shift WHERE key = 'hk1' AND mark = 'leave' ORDER BY day LIMIT 1;
  IF v_shift IS NOT NULL THEN
    INSERT INTO public.staff_cover_links (society_id, original_shift_id, replacement_staff_id, starts_at, ends_at, state, reason,
      proposed_by, confirmed_by, confirmed_at, created_at)
    SELECT v_soc, s.id, (v_staff->>'hk3')::uuid, s.starts_at, s.starts_at + interval '6 hours', 'confirmed',
      'Covering Lakshmamma''s leave in the Tower A and Tower B lobbies', v_hk, v_admin,
      private.demo_v2_staff_ts(s.day - 3, '16:00'), private.demo_v2_staff_ts(s.day - 3, '12:00')
    FROM pg_temp.demo_ss_shift s WHERE s.id = v_shift;
  END IF;
  INSERT INTO public.staff_cover_links (society_id, original_shift_id, replacement_staff_id, starts_at, ends_at, state, reason,
    proposed_by, created_at)
  SELECT v_soc, s.id, (v_staff->>'hk3')::uuid, s.starts_at, s.starts_at + interval '6 hours', 'proposed',
    'Shanthamma has asked for leave for the temple festival', v_hk, private.demo_v2_staff_ts(d - 1, '10:30')
  FROM pg_temp.demo_ss_shift s WHERE s.id = (SELECT id FROM pg_temp.demo_ss_shift WHERE key = 'hk2' AND day BETWEEN d + 5 AND d + 6
    AND state = 'planned' ORDER BY day LIMIT 1);
  INSERT INTO public.staff_cover_links (society_id, original_shift_id, replacement_staff_id, starts_at, ends_at, state, reason,
    proposed_by, created_at)
  SELECT v_soc, s.id, (v_staff->>'hk3')::uuid, s.starts_at, s.starts_at + interval '6 hours', 'cancelled',
    'Proposed while Renuka''s leave request was pending; leave was not approved', v_hk, private.demo_v2_staff_ts(d - 2, '15:00')
  FROM pg_temp.demo_ss_shift s WHERE s.id = (SELECT id FROM pg_temp.demo_ss_shift WHERE key = 'hk4' AND day BETWEEN d + 1 AND d + 3
    AND state = 'planned' ORDER BY day LIMIT 1);

  -- Weekly-off days must be recorded before a month can be signed.
  INSERT INTO public.staff_no_work_expected (society_id, staff_id, unconfigured_date, reason, created_at, created_by)
  SELECT v_soc, p.staff_id, g::date, 'Weekly off',
    private.demo_v2_staff_ts((date_trunc('month', g) + interval '1 month')::date, '10:30'), v_admin
  FROM pg_temp.demo_ss_pat p
  CROSS JOIN generate_series(v_e, (v_l + interval '1 month - 1 day')::date, interval '1 day') g
  WHERE NOT p.flex AND extract(isodow FROM g)::smallint = p.off;

  -- Month close: E signed; L signed, reopened for an overtime correction, signed again.
  v_ev1 := private.demo_v2_staff_sign(v_soc, v_e, 1, private.demo_v2_staff_ts(v_l + 2, '11:00'), v_admin);
  v_day := (v_l + interval '1 month')::date;
  v_ll1 := private.demo_v2_staff_sign(v_soc, v_l, 1, private.demo_v2_staff_ts(v_day + 1, '11:00'), v_admin);
  v_l_at := private.demo_v2_staff_ts(v_day + 3, '16:00');
  UPDATE public.staff_month_versions SET status = 'reopened', reopened_at = v_l_at, reopened_by = v_admin,
    reopen_reason = 'Anil Kumar''s STP overtime for sludge removal was missed'
  WHERE id = v_ll1;
  UPDATE public.staff_shift_marks SET locked_month_version = NULL WHERE society_id = v_soc AND locked_month_version = v_ll1;
  PERFORM private.demo_v2_audit(v_soc, v_admin, 'admin', 'staff.month.reopen', 'staff_month_version', v_ll1::text, v_l_at,
    jsonb_build_object('reason', 'Anil Kumar''s STP overtime for sludge removal was missed'), NULL, NULL);
  SELECT k.* INTO v_prev FROM public.staff_shift_marks k
  JOIN pg_temp.demo_ss_shift s ON s.mark_id = k.id
  WHERE s.key = 'stp' AND s.mark = 'present' AND s.day >= v_l AND s.day < v_day ORDER BY s.day DESC LIMIT 1;
  IF v_prev.id IS NOT NULL THEN
    INSERT INTO public.staff_shift_changes (society_id, shift_mark_id, previous_status, previous_started_at, previous_finished_at,
      next_status, next_started_at, next_finished_at, action, reason, actor_id, actor_is_subject, created_at)
    VALUES (v_soc, v_prev.id, v_prev.status, v_prev.actual_started_at, v_prev.actual_finished_at, 'present',
      v_prev.actual_started_at, v_prev.actual_finished_at + interval '150 minutes', 'correct',
      'Stayed back for STP sludge removal with the tanker crew', v_admin, false, v_l_at + interval '90 minutes');
    UPDATE public.staff_shift_marks SET actual_finished_at = v_prev.actual_finished_at + interval '150 minutes',
      corrected_by = v_admin, version = version + 1, updated_at = v_l_at + interval '90 minutes'
    WHERE id = v_prev.id;
  END IF;
  v_ll2 := private.demo_v2_staff_sign(v_soc, v_l, 2, private.demo_v2_staff_ts(v_day + 4, '12:00'), v_admin);

  -- Parvathi's flexible rest days
  INSERT INTO public.staff_rest_allocations (society_id, staff_id, expected_week, rest_date, source, allocated_at, allocated_by)
  SELECT v_soc, s.staff_id, date_trunc('week', s.day)::date, s.day,
    CASE WHEN s.day < d THEN 'actual_rest' ELSE 'planned_rest' END,
    private.demo_v2_staff_ts(date_trunc('week', s.day)::date - 3, '17:00'), v_hk
  FROM pg_temp.demo_ss_shift s
  WHERE s.key = 'hk3' AND s.added_reason = 'Weekly rest'
    AND ((s.day >= v_wk - 28 AND s.day < v_wk) OR (s.day >= v_wk + 7 AND s.day < v_wk + 14));

  INSERT INTO public.staff_coverage_rules (society_id, team_id, weekdays, starts_at, ends_at, minimum_people, active, created_at, created_by)
  VALUES
    (v_soc, t_hk, ARRAY[1,2,3,4,5,6,7]::smallint[], '07:00', '15:00', 3, true, private.demo_v2_staff_ts(v_e - 6, '10:00'), v_admin),
    (v_soc, t_mnt, ARRAY[1,2,3,4,5,6]::smallint[], '08:00', '17:00', 2, true, private.demo_v2_staff_ts(v_e - 6, '10:05'), v_admin);

  -- Performance notes
  INSERT INTO public.staff_performance_notes (society_id, staff_id, note_date, category, rating, note, action, follow_up_date, status,
    created_at, created_by, updated_at, updated_by)
  VALUES
    (v_soc, (v_staff->>'supervisor')::uuid, d - 40, 'appreciation', 5,
      'Handled the overnight water shortage calmly and coordinated three tanker deliveries before 6 am.', NULL, NULL, 'closed',
      private.demo_v2_staff_ts(d - 40, '12:00'), v_admin, private.demo_v2_staff_ts(d - 40, '12:00'), v_admin),
    (v_soc, (v_staff->>'hk4')::uuid, d - 12, 'warning', 2,
      'Tower C garbage chute area was left unwashed on two consecutive days.', 'Daily checklist sign-off by the supervisor',
      d + 9, 'open', private.demo_v2_staff_ts(d - 12, '15:30'), v_hk, private.demo_v2_staff_ts(d - 12, '15:30'), v_hk),
    (v_soc, (v_staff->>'stp')::uuid, d - 25, 'training_needed', NULL,
      'Needs refresher training on the new chlorine dosing pump and the log sheet.', 'Arrange a session with AquaPure Water Solutions',
      d + 5, 'open', private.demo_v2_staff_ts(d - 25, '11:00'), v_admin, private.demo_v2_staff_ts(d - 25, '11:00'), v_admin),
    (v_soc, (v_staff->>'hk1')::uuid, d - 60, 'appraisal', 4,
      'Reliable and punctual; residents in Tower A regularly praise the lobby upkeep.', 'Consider for team lead next year',
      d - 30, 'closed', private.demo_v2_staff_ts(d - 60, '16:00'), v_hk, private.demo_v2_staff_ts(d - 30, '10:00'), v_hk);
  PERFORM private.demo_v2_audit(v_soc, n.created_by, CASE WHEN n.created_by = v_hk THEN 'hk_supervisor' ELSE 'admin' END,
    'staff.note.create', 'staff_performance_note', n.id::text, n.created_at,
    jsonb_build_object('staff_id', n.staff_id, 'note_date', n.note_date, 'category', n.category, 'rating', n.rating,
      'follow_up_date', n.follow_up_date, 'status', CASE WHEN n.updated_at > n.created_at THEN 'open' ELSE n.status END), NULL, NULL)
  FROM public.staff_performance_notes n WHERE n.society_id = v_soc;
  PERFORM private.demo_v2_audit(v_soc, n.updated_by, 'hk_supervisor', 'staff.note.update', 'staff_performance_note', n.id::text, n.updated_at,
    jsonb_build_object('staff_id', n.staff_id, 'note_date', n.note_date, 'category', n.category, 'rating', n.rating,
      'follow_up_date', n.follow_up_date, 'status', n.status), NULL, NULL)
  FROM public.staff_performance_notes n WHERE n.society_id = v_soc AND n.updated_at > n.created_at;

  -- Legacy daily register before the shift cutover
  INSERT INTO public.staff_shift_attendance (society_id, staff_id, attendance_date, status, marked_by, updated_at)
  SELECT v_soc, (v_staff->>x.key)::uuid, v_e - x.n, x.status, v_admin, private.demo_v2_staff_ts(v_e - x.n, '18:30')
  FROM (VALUES ('supervisor', 3, 'present'), ('supervisor', 2, 'present'), ('supervisor', 1, 'present'),
    ('stp', 3, 'present'), ('stp', 2, 'absent'), ('stp', 1, 'present'),
    ('hk1', 3, 'present'), ('hk1', 2, 'present'), ('hk1', 1, 'leave')) x(key, n, status);
  PERFORM private.demo_v2_audit(v_soc, v_admin, 'admin', 'staff.shift_attendance.mark', 'staff_shift_attendance',
    a.staff_id || ':' || a.attendance_date, a.updated_at, jsonb_build_object('status', a.status, 'date', a.attendance_date), NULL, NULL)
  FROM public.staff_shift_attendance a WHERE a.society_id = v_soc;
END;
$$;

CREATE OR REPLACE FUNCTION private.demo_v2_staff_helpers(p_ctx jsonb, p_reset_day date)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
#variable_conflict use_variable
DECLARE
  d date := p_reset_day;
  v_soc uuid := (p_ctx->>'societyId')::uuid;
  v_admin uuid := (p_ctx->'admin'->>'userId')::uuid;
  v_units jsonb;
  v_guards jsonb := p_ctx->'guards';
  v_max int;
  r int;
  v_att uuid;
BEGIN
  SELECT jsonb_object_agg(u->>'number', u) INTO v_units FROM jsonb_array_elements(p_ctx->'units') u;

  DROP TABLE IF EXISTS pg_temp.demo_sh_link;
  CREATE TEMP TABLE demo_sh_link ON COMMIT DROP AS
  SELECT gen_random_uuid() AS link_id, gen_random_uuid() AS period_id, (h->>'id')::uuid AS staff_id,
    h->>'name' AS name, h->>'role' AS role, f.flat, (f.ord - 1)::int AS ord,
    (v_units->f.flat) AS unit, ((v_units->f.flat)->>'id')::uuid AS unit_id,
    'active'::text AS link_status, true AS has_period, 'active'::text AS period_status, 'regular'::text AS arrangement,
    LEAST(m.created_at::date, d - 70) AS start_date, NULL::date AS end_date,
    v_admin AS link_by, NULL::uuid AS request_id, NULL::timestamptz AS link_at, NULL::timestamptz AS decided_at,
    v_admin AS period_by, NULL::text AS reason,
    CASE h->>'role' WHEN 'Maid' THEN time '07:00' WHEN 'Cook' THEN time '07:30' WHEN 'Driver' THEN time '08:00'
      WHEN 'Nanny' THEN time '09:00' WHEN 'Car cleaner' THEN time '06:00' WHEN 'Newspaper delivery' THEN time '05:45'
      ELSE time '08:00' END AS p_start,
    CASE h->>'role' WHEN 'Maid' THEN time '09:30' WHEN 'Cook' THEN time '19:30' WHEN 'Driver' THEN time '20:00'
      WHEN 'Nanny' THEN time '18:00' WHEN 'Car cleaner' THEN time '07:00' WHEN 'Newspaper delivery' THEN time '06:15'
      ELSE time '20:00' END AS p_end,
    CASE h->>'role' WHEN 'Maid' THEN ARRAY[1,2,3,4,5,6] WHEN 'Cook' THEN ARRAY[1,2,3,4,5,6,7]
      WHEN 'Driver' THEN ARRAY[1,2,3,4,5,6] WHEN 'Nanny' THEN ARRAY[1,2,3,4,5]
      WHEN 'Car cleaner' THEN ARRAY[1,2,3,4,5,6] WHEN 'Newspaper delivery' THEN ARRAY[]::int[]
      ELSE ARRAY[1,2,3,4,5,6,7] END::smallint[] AS weekdays,
    CASE h->>'role' WHEN 'Maid' THEN 50 WHEN 'Cook' THEN 45 WHEN 'Car cleaner' THEN 10 WHEN 'Newspaper delivery' THEN 5 ELSE 0 END AS step,
    CASE h->>'role' WHEN 'Maid' THEN 45 WHEN 'Cook' THEN 40 WHEN 'Driver' THEN 690 WHEN 'Nanny' THEN 540
      WHEN 'Car cleaner' THEN 8 WHEN 'Newspaper delivery' THEN 3 ELSE 720 END AS dur
  FROM jsonb_array_elements(p_ctx->'helpers') h
  CROSS JOIN LATERAL jsonb_array_elements_text(h->'flats') WITH ORDINALITY f(flat, ord)
  JOIN public.staff_members m ON m.id = (h->>'id')::uuid;

  UPDATE pg_temp.demo_sh_link SET link_status = 'pending', has_period = false,
    link_by = ((unit->'primary')->>'userId')::uuid, request_id = gen_random_uuid(), link_at = private.demo_v2_staff_ts(d - 2, '19:40')
  WHERE name = 'Shabnam Bi' AND flat = 'B-901';
  UPDATE pg_temp.demo_sh_link SET link_status = 'rejected', has_period = false,
    link_by = ((unit->'primary')->>'userId')::uuid, request_id = gen_random_uuid(),
    link_at = private.demo_v2_staff_ts(d - 15, '20:10'), decided_at = private.demo_v2_staff_ts(d - 14, '11:00')
  WHERE name = 'Kumar Swamy' AND flat = 'B-801';
  UPDATE pg_temp.demo_sh_link SET link_by = ((unit->'primary')->>'userId')::uuid, request_id = gen_random_uuid(),
    link_at = private.demo_v2_staff_ts(d - 26, '21:00'), decided_at = private.demo_v2_staff_ts(d - 25, '10:30'), start_date = d - 25
  WHERE name = 'Manjula K' AND flat = 'C-401';
  UPDATE pg_temp.demo_sh_link SET link_status = 'inactive', period_status = 'ended', end_date = d - 20,
    reason = 'Family stopped the arrangement after repeated absences'
  WHERE name = 'Nagamma' AND flat = 'C-201';
  UPDATE pg_temp.demo_sh_link SET arrangement = 'temporary', start_date = d - 10, end_date = d + 20,
    period_by = ((unit->'primary')->>'userId')::uuid, reason = 'Extra help while the grandparents visit'
  WHERE name = 'Pushpa Latha' AND flat = 'B-201';
  UPDATE pg_temp.demo_sh_link SET period_status = 'paused' WHERE name = 'Mary Jacob' AND flat = 'A-701';
  UPDATE pg_temp.demo_sh_link SET link_at = private.demo_v2_staff_ts(start_date, '10:00') WHERE link_at IS NULL;
  UPDATE pg_temp.demo_sh_link SET decided_at = link_at WHERE decided_at IS NULL AND link_status <> 'pending';

  INSERT INTO public.staff_unit_links (id, society_id, staff_id, unit_id, status, created_by, request_id, created_at)
  SELECT l.link_id, v_soc, l.staff_id, l.unit_id, 'pending', l.link_by, l.request_id, l.link_at FROM pg_temp.demo_sh_link l;

  INSERT INTO public.staff_unit_periods (id, society_id, staff_id, link_id, unit_id, arrangement, start_date, end_date, weekdays,
    starts_at, ends_at, status, reason, created_at, created_by, updated_at, updated_by, ended_at)
  SELECT l.period_id, v_soc, l.staff_id, l.link_id, l.unit_id, l.arrangement, l.start_date, l.end_date, l.weekdays,
    l.p_start, l.p_end, l.period_status, l.reason, GREATEST(l.link_at, l.decided_at), l.period_by,
    CASE WHEN l.period_status = 'ended' THEN private.demo_v2_staff_ts(l.end_date, '18:00')
      WHEN l.period_status = 'paused' THEN private.demo_v2_staff_ts(d - 4, '20:00')
      ELSE GREATEST(l.link_at, l.decided_at) END,
    l.period_by,
    CASE WHEN l.period_status = 'ended' THEN private.demo_v2_staff_ts(l.end_date, '18:00') END
  FROM pg_temp.demo_sh_link l WHERE l.has_period;

  DROP TABLE IF EXISTS pg_temp.demo_sh_occ;
  CREATE TEMP TABLE demo_sh_occ ON COMMIT DROP AS
  SELECT l.period_id, l.start_date, (p.v->>'membershipId')::uuid AS membership_id, (p.v->>'userId')::uuid AS user_id
  FROM pg_temp.demo_sh_link l
  CROSS JOIN LATERAL (VALUES (l.unit->'primary'), (l.unit->'family')) p(v)
  WHERE l.has_period AND p.v IS NOT NULL AND jsonb_typeof(p.v) = 'object';

  INSERT INTO public.staff_period_occupants (society_id, period_id, membership_id, user_id, continuously_eligible_from)
  SELECT v_soc, o.period_id, o.membership_id, o.user_id, private.demo_v2_staff_ts(o.start_date, '00:00') FROM pg_temp.demo_sh_occ o;

  UPDATE public.staff_unit_links k SET status = l.link_status,
    decided_by = CASE WHEN l.link_status <> 'pending' THEN v_admin END,
    decided_at = CASE WHEN l.link_status <> 'pending' THEN l.decided_at END
  FROM pg_temp.demo_sh_link l WHERE k.id = l.link_id AND l.link_status <> 'pending';

  INSERT INTO public.staff_period_pauses (society_id, period_id, starts_on, ends_on, reason, created_at, created_by)
  SELECT v_soc, l.period_id, d - 3, d + 7, 'Family travelling to Kochi for the holidays',
    private.demo_v2_staff_ts(d - 4, '20:00'), ((l.unit->'primary')->>'userId')::uuid
  FROM pg_temp.demo_sh_link l WHERE l.name = 'Mary Jacob' AND l.flat = 'A-701';

  -- Registration and period audits
  PERFORM private.demo_v2_audit(v_soc, l.link_by, 'resident', 'staff.registration.request', 'staff_unit_link', l.link_id::text, l.link_at,
    jsonb_build_object('staff_id', l.staff_id, 'unit_id', l.unit_id, 'status', 'pending', 'matched_existing', true), NULL, NULL)
  FROM pg_temp.demo_sh_link l WHERE l.request_id IS NOT NULL;
  PERFORM private.demo_v2_audit(v_soc, v_admin, 'admin', 'staff.registration.review', 'staff_unit_link', l.link_id::text, l.decided_at,
    jsonb_build_object('status', l.link_status), jsonb_build_object('status', 'pending'), NULL)
  FROM pg_temp.demo_sh_link l WHERE l.request_id IS NOT NULL AND l.link_status <> 'pending';
  PERFORM private.demo_v2_audit(v_soc, l.period_by, CASE WHEN l.period_by = v_admin THEN 'admin' ELSE 'resident' END,
    'staff.period.save', 'staff_unit_period', l.period_id::text, GREATEST(l.link_at, l.decided_at),
    jsonb_build_object('unit_id', l.unit_id, 'start_date', l.start_date,
      'end_date', CASE WHEN l.period_status = 'ended' THEN NULL ELSE l.end_date END, 'arrangement', l.arrangement), NULL, NULL)
  FROM pg_temp.demo_sh_link l WHERE l.has_period;
  PERFORM private.demo_v2_audit(v_soc, v_admin, 'admin', 'staff.period.end', 'staff_unit_period', l.period_id::text,
    private.demo_v2_staff_ts(l.end_date, '18:00'), jsonb_build_object('end_date', l.end_date), NULL, NULL)
  FROM pg_temp.demo_sh_link l WHERE l.period_status = 'ended';

  -- Gate visits, one flat after another within each helper's slot
  DROP TABLE IF EXISTS pg_temp.demo_sh_visit;
  CREATE TEMP TABLE demo_sh_visit ON COMMIT DROP AS
  SELECT gen_random_uuid() AS id, l.staff_id, l.unit_id, l.period_id, l.name, l.flat, g::date AS day,
    private.demo_v2_staff_ts(g::date, l.p_start) + (l.ord * l.step + abs(hashtext(l.flat || g::date::text)) % 5) * interval '1 minute' AS in_at,
    NULL::timestamptz AS out_at,
    v_guards->((d - g::date) % jsonb_array_length(v_guards)) AS guard
  FROM pg_temp.demo_sh_link l
  CROSS JOIN generate_series(
    d - CASE WHEN l.flat IN ('A-302', 'A-1001') THEN 60 WHEN l.flat = 'B-702' OR l.name = 'Nagamma' THEN 30 ELSE 10 END,
    d - 1, interval '1 day') g
  WHERE l.has_period AND g::date >= l.start_date AND (l.end_date IS NULL OR g::date <= l.end_date)
    AND (l.weekdays = ARRAY[]::smallint[] OR extract(isodow FROM g)::smallint = ANY(l.weekdays))
    AND abs(hashtext(l.name || l.flat || g::date::text)) % 9 <> 0
    AND NOT (l.period_status = 'paused' AND g::date >= d - 3)
    AND NOT (l.name = 'Pushpa Latha' AND g::date = d - 1);
  UPDATE pg_temp.demo_sh_visit v SET out_at = v.in_at + (l.dur + abs(hashtext(v.flat || v.day::text)) % 4) * interval '1 minute'
  FROM pg_temp.demo_sh_link l WHERE l.period_id = v.period_id;
  INSERT INTO pg_temp.demo_sh_visit
  SELECT gen_random_uuid(), l.staff_id, l.unit_id, l.period_id, l.name, l.flat, d - 1,
    private.demo_v2_staff_ts(d - 1, '09:04'), NULL, v_guards->0
  FROM pg_temp.demo_sh_link l WHERE l.name = 'Pushpa Latha' AND l.flat = 'B-201';
  ALTER TABLE pg_temp.demo_sh_visit ADD COLUMN rn int;
  UPDATE pg_temp.demo_sh_visit v SET rn = x.rn
  FROM (SELECT id, row_number() OVER (PARTITION BY staff_id ORDER BY in_at) AS rn FROM pg_temp.demo_sh_visit) x WHERE x.id = v.id;

  SELECT max(rn) INTO v_max FROM pg_temp.demo_sh_visit;
  FOR r IN 1..COALESCE(v_max, 0) LOOP
    INSERT INTO public.staff_attendance (id, society_id, staff_id, unit_id, checked_in_at, checked_in_by, check_in_guard_id)
    SELECT v.id, v_soc, v.staff_id, v.unit_id, v.in_at, (v.guard->>'userId')::uuid, (v.guard->>'rosterId')::uuid
    FROM pg_temp.demo_sh_visit v WHERE v.rn = r;
    INSERT INTO public.staff_visit_audiences (society_id, attendance_id, period_id, membership_id, user_id, entered_at, checkout_eligible)
    SELECT v_soc, v.id, v.period_id, o.membership_id, o.user_id, v.in_at, true
    FROM pg_temp.demo_sh_visit v JOIN pg_temp.demo_sh_occ o ON o.period_id = v.period_id WHERE v.rn = r;
    UPDATE public.staff_attendance a SET checked_out_at = v.out_at, checked_out_by = (v.guard->>'userId')::uuid,
      check_out_guard_id = (v.guard->>'rosterId')::uuid
    FROM pg_temp.demo_sh_visit v WHERE v.rn = r AND a.id = v.id AND v.out_at IS NOT NULL;
  END LOOP;

  PERFORM private.demo_v2_audit(v_soc, (v.guard->>'userId')::uuid, 'guard', 'staff.entry', 'staff_attendance', v.id::text, v.in_at,
    jsonb_build_object('staff_id', v.staff_id, 'unit_id', v.unit_id, 'guard_id', v.guard->>'rosterId'), NULL, NULL)
  FROM pg_temp.demo_sh_visit v;
  PERFORM private.demo_v2_audit(v_soc, (v.guard->>'userId')::uuid, 'guard', 'staff.exit', 'staff_attendance', v.id::text, v.out_at,
    jsonb_build_object('checked_out_at', v.out_at, 'guard_id', v.guard->>'rosterId'), jsonb_build_object('checked_out_at', NULL), NULL)
  FROM pg_temp.demo_sh_visit v WHERE v.out_at IS NOT NULL;

  -- Gate queries
  INSERT INTO public.staff_gate_queries (society_id, attendance_id, period_id, reason, status, reported_by, reported_at)
  SELECT v_soc, v.id, v.period_id, 'Pushpa left at about 6 pm yesterday but the gate still shows her inside', 'open',
    ((l.unit->'primary')->>'userId')::uuid, private.demo_v2_staff_ts(d - 1, '21:15')
  FROM pg_temp.demo_sh_visit v JOIN pg_temp.demo_sh_link l ON l.period_id = v.period_id
  WHERE v.name = 'Pushpa Latha' AND v.out_at IS NULL;
  SELECT v.id INTO v_att FROM pg_temp.demo_sh_visit v WHERE v.name = 'Selvi Murugan' AND v.flat = 'B-303' AND v.day <= d - 3
  ORDER BY v.day DESC LIMIT 1;
  INSERT INTO public.staff_gate_queries (society_id, attendance_id, period_id, reason, status, resolution_note, reported_by,
    resolved_by, reported_at, resolved_at)
  SELECT v_soc, v.id, v.period_id, 'The entry time looks wrong; Selvi reached our flat only after 8 am that day', 'resolved',
    'Checked the gate register; the time was entered for the earlier helper by mistake', ((l.unit->'primary')->>'userId')::uuid,
    v_admin, v.out_at + interval '10 hours', v.out_at + interval '1 day 2 hours'
  FROM pg_temp.demo_sh_visit v JOIN pg_temp.demo_sh_link l ON l.period_id = v.period_id WHERE v.id = v_att;

  -- Service days for Sarojamma at A-302
  INSERT INTO public.staff_service_days (society_id, period_id, service_date, status, source, marked_by)
  SELECT v_soc, l.period_id, x.day, x.status, x.source, ((l.unit->'primary')->>'userId')::uuid
  FROM pg_temp.demo_sh_link l
  CROSS JOIN LATERAL (
    SELECT s.day, s.status, s.source FROM (
      (SELECT v.day, 'visited'::text AS status, 'gate_day'::text AS source FROM pg_temp.demo_sh_visit v
        WHERE v.period_id = l.period_id ORDER BY v.day DESC LIMIT 1)
      UNION ALL
      (SELECT g::date, CASE WHEN row_number() OVER (ORDER BY g DESC) = 1 THEN 'visited' ELSE 'did_not_visit' END, 'manual'
        FROM generate_series(d - 30, d - 2, interval '1 day') g
        WHERE extract(isodow FROM g) < 7
          AND NOT EXISTS (SELECT 1 FROM pg_temp.demo_sh_visit v WHERE v.period_id = l.period_id AND v.day = g::date)
        ORDER BY g DESC LIMIT 2)
    ) s
  ) x
  WHERE l.name = 'Sarojamma' AND l.flat = 'A-302';

  -- Today's block by Rekha Nair
  INSERT INTO public.staff_day_blocks (society_id, staff_id, unit_id, block_date, created_by, created_at)
  SELECT v_soc, l.staff_id, l.unit_id, d, ((l.unit->'primary')->>'userId')::uuid, private.demo_v2_staff_ts(d, '06:20')
  FROM pg_temp.demo_sh_link l WHERE l.name = 'Gowramma' AND l.flat = 'A-502';
  PERFORM private.demo_v2_audit(v_soc, b.created_by, 'resident', 'staff.block.today', 'staff', b.staff_id::text, b.created_at,
    jsonb_build_object('unit_id', b.unit_id, 'block_date', b.block_date), NULL, NULL)
  FROM public.staff_day_blocks b WHERE b.society_id = v_soc;

  -- Police verification reviews
  INSERT INTO public.staff_verification_reviews (society_id, staff_id, reviewed_on, next_review_on, note, reviewed_by, created_at)
  SELECT v_soc, (h->>'id')::uuid, x.rev, x.nxt, x.note, v_admin, private.demo_v2_staff_ts(x.rev, '12:00')
  FROM jsonb_array_elements(p_ctx->'helpers') h
  JOIN (VALUES
    ('Sarojamma', d - 200, d + 165, 'Police verification certificate from HSR Layout station checked'),
    ('Selvi Murugan', d - 400, d - 35, 'Verified; renewal of the police certificate is now due'),
    ('Nagamma', d - 21, NULL::date, 'Police verification could not be completed; address on the ID did not match'),
    ('Ramu Naik', d - 90, d + 275, 'Driving licence and police certificate verified')
  ) x(name, rev, nxt, note) ON x.name = h->>'name';
END;
$$;

CREATE OR REPLACE FUNCTION private.demo_v2_staff_duties(p_ctx jsonb, p_reset_day date)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
#variable_conflict use_variable
DECLARE
  d date := p_reset_day;
  v_soc uuid := (p_ctx->>'societyId')::uuid;
  v_hi boolean := p_ctx->>'language' = 'hi';
  v_admin uuid := (p_ctx->'admin'->>'userId')::uuid;
  v_admin_m uuid := (p_ctx->'admin'->>'membershipId')::uuid;
  v_hk_m uuid := (p_ctx->'housekeeping'->>'membershipId')::uuid;
  v_g jsonb := p_ctx->'guards';
  v_c jsonb := p_ctx->'committee';
  v_stp uuid;
  s record;
BEGIN
  INSERT INTO public.duty_settings (society_id, enabled, workweek, due_time, shared_proof_view, last_complete_day, last_refresh_at,
    version, created_at, created_by, updated_at, updated_by)
  VALUES (v_soc, true, ARRAY[1,2,3,4,5,6]::smallint[], '17:00', false, d - 1, private.demo_v2_staff_ts(d, '00:10'),
    1, private.demo_v2_staff_ts(d - 160, '10:00'), v_admin, private.demo_v2_staff_ts(d - 160, '10:00'), v_admin)
  ON CONFLICT (society_id) DO UPDATE SET enabled = true, workweek = EXCLUDED.workweek, due_time = EXCLUDED.due_time,
    shared_proof_view = false, last_complete_day = EXCLUDED.last_complete_day, last_refresh_at = EXCLUDED.last_refresh_at,
    created_at = EXCLUDED.created_at, created_by = v_admin, updated_at = EXCLUDED.updated_at, updated_by = v_admin;
  PERFORM private.demo_v2_audit(v_soc, v_admin, 'admin', 'duties.settings.save', 'duty_settings', v_soc::text,
    private.demo_v2_staff_ts(d - 160, '10:00'),
    jsonb_build_object('enabled', true, 'workweek', jsonb_build_array(1,2,3,4,5,6), 'due_time', '17:00', 'shared_proof_view', false), NULL, NULL);

  DROP TABLE IF EXISTS pg_temp.demo_sd_series;
  CREATE TEMP TABLE demo_sd_series (
    key text, id uuid DEFAULT gen_random_uuid(), title text, location text, instructions text,
    worker uuid, backup uuid, reviewer uuid, cover_mode text, proof_rule text, review_mode text, schedule jsonb,
    active boolean, created_at timestamptz,
    submit_note text, block_reason text, return_reason text, waive_reason text, cancel_reason text, cover_reason text
  ) ON COMMIT DROP;

  IF NOT v_hi THEN
    INSERT INTO pg_temp.demo_sd_series (key, title, location, instructions, worker, backup, reviewer, cover_mode, proof_rule, review_mode,
      schedule, active, created_at, submit_note, block_reason, return_reason, waive_reason, cancel_reason, cover_reason)
    VALUES
    ('clean', 'Common-area cleaning', 'Tower A, B and C lobbies',
      'Mop all three tower lobbies and lift lobbies, wipe the lift mirrors and empty the lobby bins before 11 am.',
      v_hk_m, NULL, v_admin_m, 'manual', 'optional', 'review',
      jsonb_build_object('kind', 'weekdays', 'startDate', d - 60, 'endDate', NULL, 'holiday', 'skip', 'weekdays', jsonb_build_array(1,2,3,4,5,6), 'dueTime', '11:00'),
      true, private.demo_v2_staff_ts(d - 61, '10:00'),
      'All lobbies done; lift mirrors wiped.', 'Floor cleaner ran out; waiting for the store issue',
      'Tower B lift lobby still has footprints near the lift; please redo', 'Lobby flooring being polished by the contractor today',
      'Water supply shut for the whole day for tank cleaning', NULL),
    ('stp', 'STP inspection', 'Sewage treatment plant',
      'Check the blower, aeration tank level, chlorine dosing and the outlet clarity. Fill the weekly log sheet.',
      (v_g->2->>'membershipId')::uuid, NULL, NULL, 'manual', 'optional', 'simple',
      jsonb_build_object('kind', 'weekdays', 'startDate', d - 90, 'endDate', NULL, 'holiday', 'later', 'weekdays', jsonb_build_array(3), 'dueTime', '12:00'),
      true, private.demo_v2_staff_ts(d - 91, '10:00'),
      'Blower running normally; outlet water clear.', 'Blower belt is torn; AquaPure technician visit booked',
      NULL, NULL, NULL, NULL),
    ('fire', 'Fire extinguisher check', 'All towers and clubhouse',
      'Check the pressure gauge, seal and refill date on every extinguisher; report any that are due for refilling.',
      (v_g->0->>'membershipId')::uuid, NULL, (v_c->1->>'membershipId')::uuid, 'manual', 'optional', 'review',
      jsonb_build_object('kind', 'monthly', 'startDate', d - 150, 'endDate', NULL, 'holiday', 'later', 'everyMonths', 1,
        'dayRule', jsonb_build_object('type', 'calendar_day', 'day', 5, 'invalid', 'last_day'), 'dueTime', '16:00'),
      true, private.demo_v2_staff_ts(d - 151, '10:00'),
      'All 42 extinguishers in the green zone; two due for refill next month.', NULL, NULL, NULL, NULL, NULL),
    ('night', 'Night round sign-off', 'Main gate',
      'Confirm that all night patrol rounds were completed and note anything unusual for the morning shift.',
      (v_g->1->>'membershipId')::uuid, (v_g->3->>'membershipId')::uuid, NULL, 'automatic', 'none', 'simple',
      jsonb_build_object('kind', 'weekdays', 'startDate', d - 30, 'endDate', NULL, 'holiday', 'keep', 'weekdays', jsonb_build_array(1,2,3,4,5,6,7), 'dueTime', '06:00'),
      true, private.demo_v2_staff_ts(d - 31, '10:00'),
      'All four rounds completed; nothing unusual.', NULL, NULL, NULL, NULL, 'Pradeep on leave; Imran covering the night shift'),
    ('diwali', 'Diwali lights removal', 'Clubhouse and main gate',
      'Remove the festival lights and store them in the clubhouse store room.',
      v_hk_m, NULL, NULL, 'manual', 'none', 'simple',
      jsonb_build_object('kind', 'one_off', 'startDate', d - 45, 'endDate', d - 45, 'holiday', 'keep', 'dueTime', '17:00'),
      false, private.demo_v2_staff_ts(d - 50, '10:00'),
      NULL, NULL, NULL, NULL, NULL, NULL);
  ELSE
    INSERT INTO pg_temp.demo_sd_series (key, title, location, instructions, worker, backup, reviewer, cover_mode, proof_rule, review_mode,
      schedule, active, created_at, submit_note, block_reason, return_reason, waive_reason, cancel_reason, cover_reason)
    VALUES
    ('stairs', 'सीढ़ियों और लॉबी की सफ़ाई', 'सभी विंग',
      'हर मंज़िल की सीढ़ियाँ और लॉबी पोंछें, कूड़ेदान खाली करें।',
      v_hk_m, NULL, v_admin_m, 'manual', 'optional', 'review',
      jsonb_build_object('kind', 'weekdays', 'startDate', d - 45, 'endDate', NULL, 'holiday', 'skip', 'weekdays', jsonb_build_array(1,2,3,4,5,6), 'dueTime', '11:00'),
      true, private.demo_v2_staff_ts(d - 46, '10:00'),
      'सभी मंज़िलें साफ़ कर दी गईं।', 'फ़िनाइल ख़त्म हो गया है; नया स्टॉक आने का इंतज़ार',
      'बी विंग की सीढ़ियों पर अभी भी धूल है; दोबारा करें', 'आज रंगाई का काम चल रहा है', 'पानी की आपूर्ति पूरे दिन बंद रही', NULL),
    ('tank', 'पानी की टंकी का स्तर जाँचना', 'छत की टंकी',
      'सुबह टंकी का स्तर देखें और कम होने पर पंप चालू करवाएँ।',
      v_hk_m, NULL, NULL, 'manual', 'none', 'simple',
      jsonb_build_object('kind', 'weekdays', 'startDate', d - 30, 'endDate', NULL, 'holiday', 'keep', 'weekdays', jsonb_build_array(1,2,3,4,5,6,7), 'dueTime', '08:00'),
      true, private.demo_v2_staff_ts(d - 31, '10:00'),
      'टंकी तीन-चौथाई भरी है।', NULL, NULL, NULL, 'छत की चाबी उपलब्ध नहीं थी', NULL),
    ('pump', 'पंप रूम निरीक्षण', 'पंप रूम',
      'पंप, वाल्व और रिसाव की जाँच करें; कोई ख़राबी हो तो सचिव को बताएँ।',
      v_hk_m, NULL, NULL, 'manual', 'optional', 'simple',
      jsonb_build_object('kind', 'weekdays', 'startDate', d - 60, 'endDate', NULL, 'holiday', 'later', 'weekdays', jsonb_build_array(2), 'dueTime', '15:00'),
      true, private.demo_v2_staff_ts(d - 61, '10:00'),
      'दोनों पंप ठीक चल रहे हैं।', 'पंप नंबर 2 के वाल्व से रिसाव; प्लंबर बुलाया है', NULL, NULL, NULL, NULL);
  END IF;

  INSERT INTO public.duty_series (id, society_id, title, location, instructions, worker_membership_id, backup_membership_id,
    reviewer_membership_id, cover_mode, proof_rule, review_mode, schedule, active, revision, created_at, created_by, updated_at, updated_by)
  SELECT x.id, v_soc, x.title, x.location, x.instructions, x.worker, x.backup, x.reviewer, x.cover_mode, x.proof_rule, x.review_mode,
    x.schedule, x.active, CASE WHEN x.active THEN 1 ELSE 2 END, x.created_at, v_admin,
    CASE WHEN x.active THEN x.created_at ELSE private.demo_v2_staff_ts(d - 44, '10:00') END, v_admin
  FROM pg_temp.demo_sd_series x;
  PERFORM private.demo_v2_audit(v_soc, v_admin, 'admin', 'duties.series.save', 'duty_series', x.id::text, x.created_at,
    jsonb_build_object('revision', 1, 'cover_mode', x.cover_mode, 'proof_rule', x.proof_rule, 'review_mode', x.review_mode,
      'schedule_kind', x.schedule->>'kind'), NULL, NULL)
  FROM pg_temp.demo_sd_series x;

  -- Exceptions go in before occurrences because they shape the schedule.
  SELECT id INTO v_stp FROM pg_temp.demo_sd_series WHERE key IN ('stp', 'pump');
  INSERT INTO public.duty_exceptions (society_id, kind, series_id, worker_membership_id, start_date, end_date, label,
    client_request_id, active, created_at, created_by, ended_at, ended_by)
  VALUES
    (v_soc, 'holiday', NULL, NULL, d + 4, d + 4, CASE WHEN v_hi THEN 'सोसाइटी अवकाश' ELSE 'Society holiday' END,
      gen_random_uuid(), true, private.demo_v2_staff_ts(d - 20, '11:00'), v_admin, NULL, NULL),
    (v_soc, 'worker_absence', NULL, v_hk_m, d + 6, d + 8, CASE WHEN v_hi THEN 'छुट्टी पर' ELSE 'On leave' END,
      gen_random_uuid(), true, private.demo_v2_staff_ts(d - 3, '12:00'), v_admin, NULL, NULL),
    (v_soc, 'series_pause', v_stp, NULL, d - 30, d - 24, CASE WHEN v_hi THEN 'पंप की मरम्मत' ELSE 'Plant shut for annual servicing' END,
      gen_random_uuid(), true, private.demo_v2_staff_ts(d - 32, '15:00'), v_admin, NULL, NULL),
    (v_soc, 'society_pause', NULL, NULL, d - 50, d - 49, CASE WHEN v_hi THEN 'त्योहार' ELSE 'Festival break' END,
      gen_random_uuid(), false, private.demo_v2_staff_ts(d - 55, '15:00'), v_admin, private.demo_v2_staff_ts(d - 52, '10:00'), v_admin);
  PERFORM private.demo_v2_audit(v_soc, v_admin, 'admin', 'duties.exception.save', 'duty_exception', e.id::text, e.created_at,
    jsonb_build_object('kind', e.kind, 'start_date', e.start_date, 'end_date', e.end_date), NULL, NULL)
  FROM public.duty_exceptions e WHERE e.society_id = v_soc;

  -- Occurrences through today, newest first ranked as k
  DROP TABLE IF EXISTS pg_temp.demo_sd_occ;
  CREATE TEMP TABLE demo_sd_occ ON COMMIT DROP AS
  SELECT gen_random_uuid() AS id, x.key, x.id AS series_id, r.nominal_date, r.shift_key,
    r.nominal_date::text || ':' || r.shift_key AS occ_key,
    private.demo_v2_staff_ts(r.effective_date, r.due_time) AS due_at,
    (row_number() OVER (PARTITION BY x.key ORDER BY r.nominal_date DESC) - 1)::int AS k,
    'CS'::text AS chain
  FROM pg_temp.demo_sd_series x
  CROSS JOIN LATERAL private.duty_schedule_rows(v_soc, x.schedule, (x.schedule->>'startDate')::date, 1000) r
  WHERE x.active AND r.effective_date <= d
    AND NOT EXISTS (SELECT 1 FROM public.duty_exceptions e WHERE e.society_id = v_soc AND e.active
      AND e.kind IN ('series_pause', 'society_pause') AND (e.series_id IS NULL OR e.series_id = x.id)
      AND r.nominal_date BETWEEN e.start_date AND e.end_date);

  UPDATE pg_temp.demo_sd_occ o SET chain = CASE
      WHEN o.key IN ('clean', 'stairs') THEN CASE o.k WHEN 0 THEN 'A' WHEN 1 THEN 'S' WHEN 3 THEN 'R' WHEN 5 THEN 'RA'
        WHEN 7 THEN 'W' WHEN 9 THEN 'X' ELSE 'CR' END
      WHEN o.key = 'stp' THEN CASE o.k WHEN 0 THEN 'A' WHEN 1 THEN 'B' ELSE 'CS' END
      WHEN o.key = 'fire' THEN CASE o.k WHEN 0 THEN 'P' ELSE 'CR' END
      WHEN o.key = 'night' THEN CASE o.k WHEN 0 THEN 'A' WHEN 1 THEN 'A' WHEN 4 THEN 'CV' ELSE 'CS' END
      WHEN o.key = 'tank' THEN CASE o.k WHEN 0 THEN 'P' WHEN 2 THEN 'X' ELSE 'CS' END
      WHEN o.key = 'pump' THEN CASE o.k WHEN 0 THEN 'B' ELSE 'CS' END
      ELSE 'CS' END;

  -- Event chains per final state; offsets are relative to the due time.
  DROP TABLE IF EXISTS pg_temp.demo_sd_evt;
  CREATE TEMP TABLE demo_sd_evt ON COMMIT DROP AS
  SELECT o.id AS occ_id, o.series_id, t.step, t.kind, t.from_s, t.to_s, t.attempt,
    CASE t.actor WHEN 'worker' THEN x.worker WHEN 'reviewer' THEN x.reviewer WHEN 'admin' THEN v_admin_m WHEN 'backup' THEN x.backup END AS actor,
    CASE t.txt WHEN 'block' THEN x.block_reason WHEN 'return' THEN x.return_reason WHEN 'waive' THEN x.waive_reason
      WHEN 'cancel' THEN x.cancel_reason WHEN 'cover' THEN x.cover_reason END AS reason,
    CASE WHEN t.txt = 'note' THEN x.submit_note END AS note,
    o.due_at + t.off AS at
  FROM pg_temp.demo_sd_occ o
  JOIN pg_temp.demo_sd_series x ON x.id = o.series_id
  JOIN (VALUES
    ('A', 1, 'generated', NULL, 'assigned', 1, NULL, NULL, interval '-1 day'),
    ('P', 1, 'generated', NULL, 'assigned', 1, NULL, NULL, interval '-1 day'),
    ('P', 2, 'started', 'assigned', 'in_progress', 1, 'worker', NULL, interval '-2 hours'),
    ('B', 1, 'generated', NULL, 'assigned', 1, NULL, NULL, interval '-1 day'),
    ('B', 2, 'started', 'assigned', 'in_progress', 1, 'worker', NULL, interval '-2 hours'),
    ('B', 3, 'blocked', 'in_progress', 'blocked', 1, 'worker', 'block', interval '-1 hour'),
    ('S', 1, 'generated', NULL, 'assigned', 1, NULL, NULL, interval '-1 day'),
    ('S', 2, 'started', 'assigned', 'in_progress', 1, 'worker', NULL, interval '-2 hours'),
    ('S', 3, 'submitted', 'in_progress', 'submitted', 1, 'worker', 'note', interval '-1 hour'),
    ('CR', 1, 'generated', NULL, 'assigned', 1, NULL, NULL, interval '-1 day'),
    ('CR', 2, 'started', 'assigned', 'in_progress', 1, 'worker', NULL, interval '-2 hours'),
    ('CR', 3, 'submitted', 'in_progress', 'submitted', 1, 'worker', 'note', interval '-1 hour'),
    ('CR', 4, 'accepted', 'submitted', 'closed', 1, 'reviewer', NULL, interval '3 hours'),
    ('CS', 1, 'generated', NULL, 'assigned', 1, NULL, NULL, interval '-1 day'),
    ('CS', 2, 'started', 'assigned', 'in_progress', 1, 'worker', NULL, interval '-2 hours'),
    ('CS', 3, 'submitted', 'in_progress', 'closed', 1, 'worker', 'note', interval '-1 hour'),
    ('R', 1, 'generated', NULL, 'assigned', 1, NULL, NULL, interval '-1 day'),
    ('R', 2, 'started', 'assigned', 'in_progress', 1, 'worker', NULL, interval '-2 hours'),
    ('R', 3, 'submitted', 'in_progress', 'submitted', 1, 'worker', 'note', interval '-1 hour'),
    ('R', 4, 'returned', 'submitted', 'rework', 2, 'reviewer', 'return', interval '3 hours'),
    ('RA', 1, 'generated', NULL, 'assigned', 1, NULL, NULL, interval '-1 day'),
    ('RA', 2, 'started', 'assigned', 'in_progress', 1, 'worker', NULL, interval '-2 hours'),
    ('RA', 3, 'submitted', 'in_progress', 'submitted', 1, 'worker', 'note', interval '-1 hour'),
    ('RA', 4, 'returned', 'submitted', 'rework', 2, 'reviewer', 'return', interval '3 hours'),
    ('RA', 5, 'started', 'rework', 'in_progress', 2, 'worker', NULL, interval '4 hours'),
    ('RA', 6, 'submitted', 'in_progress', 'submitted', 2, 'worker', 'note', interval '5 hours'),
    ('RA', 7, 'accepted', 'submitted', 'closed', 2, 'reviewer', NULL, interval '6 hours'),
    ('W', 1, 'generated', NULL, 'assigned', 1, NULL, NULL, interval '-1 day'),
    ('W', 2, 'waived', 'assigned', 'waived', 1, 'admin', 'waive', interval '-3 hours'),
    ('X', 1, 'generated', NULL, 'assigned', 1, NULL, NULL, interval '-1 day'),
    ('X', 2, 'cancelled', 'assigned', 'cancelled', 1, 'admin', 'cancel', interval '-3 hours'),
    ('CV', 1, 'generated', NULL, 'assigned', 1, NULL, NULL, interval '-1 day'),
    ('CV', 2, 'cover_changed', 'assigned', 'assigned', 1, 'admin', 'cover', interval '-4 hours'),
    ('CV', 3, 'started', 'assigned', 'in_progress', 1, 'backup', NULL, interval '-2 hours'),
    ('CV', 4, 'submitted', 'in_progress', 'closed', 1, 'backup', 'note', interval '-1 hour')
  ) t(chain, step, kind, from_s, to_s, attempt, actor, txt, off) ON t.chain = o.chain;

  INSERT INTO public.duty_occurrences (id, society_id, series_id, occurrence_key, nominal_date, shift_key, due_at,
    worker_membership_id, reviewer_membership_id, state, hold_reason, review_on, attempt, submitted_at, terminal_at, revision,
    frozen_rules, created_at, created_by, updated_at, updated_by, accepted_submission_at)
  SELECT o.id, v_soc, o.series_id, o.occ_key, o.nominal_date, o.shift_key, o.due_at,
    CASE WHEN o.chain = 'CV' THEN x.backup ELSE x.worker END, x.reviewer, last.to_s,
    CASE WHEN last.to_s = 'blocked' THEN last.reason END,
    CASE WHEN last.to_s = 'blocked' THEN d + 2 END,
    last.attempt,
    (SELECT max(e.at) FROM pg_temp.demo_sd_evt e WHERE e.occ_id = o.id AND e.kind = 'submitted'),
    CASE WHEN last.to_s IN ('closed', 'waived', 'cancelled') THEN last.at END,
    last.step,
    jsonb_build_object('series_revision', 1, 'cover_mode', x.cover_mode, 'proof_rule', x.proof_rule,
      'review_mode', x.review_mode, 'schedule', x.schedule),
    o.due_at - interval '1 day', v_admin, last.at, v_admin,
    CASE WHEN last.to_s = 'closed' THEN (SELECT max(e.at) FROM pg_temp.demo_sd_evt e WHERE e.occ_id = o.id AND e.kind = 'submitted') END
  FROM pg_temp.demo_sd_occ o
  JOIN pg_temp.demo_sd_series x ON x.id = o.series_id
  JOIN LATERAL (SELECT e.* FROM pg_temp.demo_sd_evt e WHERE e.occ_id = o.id ORDER BY e.step DESC LIMIT 1) last ON true;

  INSERT INTO public.duty_events (society_id, occurrence_id, series_id, event_kind, from_state, to_state, attempt,
    actor_membership_id, reason, note, independence_confirmed, created_at)
  SELECT v_soc, e.occ_id, e.series_id, e.kind, e.from_s, e.to_s, e.attempt, e.actor, e.reason, e.note,
    CASE WHEN e.kind = 'accepted' THEN true ELSE false END, e.at
  FROM pg_temp.demo_sd_evt e ORDER BY e.at, e.step;

  IF NOT v_hi THEN
    INSERT INTO public.duty_source_rules (society_id, source_kind, enabled, include_existing, baseline_at, worker_membership_id,
      cover_mode, proof_rule, review_mode, version, created_at, created_by, updated_at, updated_by)
    VALUES (v_soc, 'inventory', false, false, private.demo_v2_staff_ts(d - 20, '10:00'), v_hk_m, 'manual', 'none', 'simple', 1,
      private.demo_v2_staff_ts(d - 20, '10:00'), v_admin, private.demo_v2_staff_ts(d - 20, '10:00'), v_admin);
    PERFORM private.demo_v2_audit(v_soc, v_admin, 'admin', 'duties.source.rule', 'duty_source_rule', 'inventory',
      private.demo_v2_staff_ts(d - 20, '10:00'), jsonb_build_object('enabled', false, 'include_existing', false, 'version', 1), NULL, NULL);
  END IF;
END;
$$;

-- Housekeeping stock, patrol and SOS history (English societies with those modules on).
CREATE OR REPLACE FUNCTION private.demo_v2_staff_ops(p_ctx jsonb, p_reset_day date)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
#variable_conflict use_variable
DECLARE
  d date := p_reset_day;
  v_soc uuid := (p_ctx->>'societyId')::uuid;
  v_admin uuid := (p_ctx->'admin'->>'userId')::uuid;
  v_hk uuid := (p_ctx->'housekeeping'->>'userId')::uuid;
  v_g jsonb := p_ctx->'guards';
  v_vendor text := COALESCE((SELECT x->>'name' FROM jsonb_array_elements(p_ctx->'vendors') x WHERE x->>'name' ILIKE 'CleanSweep%' LIMIT 1), 'CleanSweep Facility Services');
  v_mod text[];
BEGIN
  SELECT array_agg(c.module_key) INTO v_mod FROM public.module_configs c WHERE c.society_id = v_soc AND c.enabled;

  IF 'housekeeping' = ANY (v_mod) THEN
    DROP TABLE IF EXISTS pg_temp.demo_so_item;
    CREATE TEMP TABLE demo_so_item (id uuid DEFAULT gen_random_uuid(), name text, uom text, category text, min numeric,
      buy1 numeric, buy2 numeric, weekly numeric, unit_paise bigint, active boolean) ON COMMIT DROP;
    INSERT INTO pg_temp.demo_so_item (name, uom, category, min, buy1, buy2, weekly, unit_paise, active) VALUES
      ('Floor cleaner', 'litre', 'cleaning', 10, 40, 30, 6, 18000, true),
      ('Garbage bags', 'packet', 'consumables', 20, 60, 60, 10, 9500, true),
      ('Phenyl', 'litre', 'cleaning', 8, 30, 20, 4, 6500, true),
      ('Toilet rolls', 'roll', 'consumables', 24, 96, 72, 15, 2800, true),
      ('Mop refills', 'piece', 'tools', 6, 12, 12, 2, 22000, true),
      ('Rubber gloves', 'pair', 'tools', 10, 30, 20, 4, 6000, true),
      ('Hand wash', 'bottle', 'consumables', 6, 18, 18, 3, 9900, true),
      ('Glass cleaner', 'bottle', 'cleaning', 6, 12, 7, 2, 11000, true),
      ('Naphthalene balls', 'packet', 'other', 0, 10, 0, 0, 4500, false);

    INSERT INTO public.housekeeping_items (id, society_id, name, unit_of_measure, category, minimum_stock, active,
      created_by, updated_by, updated_at, last_low_alert_date)
    SELECT i.id, v_soc, i.name, i.uom, i.category, i.min, i.active, v_admin, v_admin,
      private.demo_v2_staff_ts(d - CASE WHEN i.active THEN 61 ELSE 15 END, '11:00'),
      CASE WHEN i.name = 'Glass cleaner' THEN d - 2 END
    FROM pg_temp.demo_so_item i;
    PERFORM private.demo_v2_audit(v_soc, v_admin, 'admin', 'inventory.item.save', 'housekeeping_item', i.id::text,
      private.demo_v2_staff_ts(d - 61, '11:00'), jsonb_build_object('active', true, 'minimum_stock', i.min), NULL, NULL)
    FROM pg_temp.demo_so_item i;
    PERFORM private.demo_v2_audit(v_soc, v_admin, 'admin', 'inventory.item.save', 'housekeeping_item', i.id::text,
      private.demo_v2_staff_ts(d - 15, '11:00'), jsonb_build_object('active', false, 'minimum_stock', i.min), NULL, NULL)
    FROM pg_temp.demo_so_item i WHERE NOT i.active;

    DROP TABLE IF EXISTS pg_temp.demo_so_tx;
    CREATE TEMP TABLE demo_so_tx (id uuid DEFAULT gen_random_uuid(), item_id uuid, kind text, qty numeric, eff date,
      vendor text, purpose text, cost bigint, by_user uuid, role text, at timestamptz) ON COMMIT DROP;
    INSERT INTO pg_temp.demo_so_tx (item_id, kind, qty, eff, vendor, purpose, cost, by_user, role, at)
    SELECT i.id, 'in', p.qty, p.day, v_vendor, NULL, (p.qty * i.unit_paise)::bigint, v_admin, 'admin',
      private.demo_v2_staff_ts(p.day, '12:30')
    FROM pg_temp.demo_so_item i
    CROSS JOIN LATERAL (VALUES (d - 60, i.buy1), (d - 30, i.buy2)) p(day, qty)
    WHERE p.qty > 0;
    INSERT INTO pg_temp.demo_so_tx (item_id, kind, qty, eff, vendor, purpose, cost, by_user, role, at)
    SELECT i.id, 'out', -i.weekly, d - 7 * w, NULL,
      CASE w % 3 WHEN 0 THEN 'Weekly issue to the cleaning crew for Towers A to C'
        WHEN 1 THEN 'Issued for lobby and basement cleaning'
        ELSE 'Issued for clubhouse, gym and common toilets' END,
      NULL, v_hk, 'hk_supervisor', private.demo_v2_staff_ts(d - 7 * w, '08:15')
    FROM pg_temp.demo_so_item i CROSS JOIN generate_series(1, 8) w
    WHERE i.weekly > 0;
    INSERT INTO pg_temp.demo_so_tx (item_id, kind, qty, eff, vendor, purpose, cost, by_user, role, at)
    SELECT i.id, 'adjustment', -2, d - 12, NULL, 'Can leaked in the store room; 2 litres lost to spillage', NULL, v_hk, 'hk_supervisor',
      private.demo_v2_staff_ts(d - 12, '17:40')
    FROM pg_temp.demo_so_item i WHERE i.name = 'Phenyl';

    INSERT INTO public.housekeeping_transactions (id, society_id, item_id, kind, quantity, effective_date, vendor, purpose,
      cost_paise, created_by, created_at, client_request_id)
    SELECT t.id, v_soc, t.item_id, t.kind, t.qty, t.eff, t.vendor, t.purpose, t.cost, t.by_user, t.at, gen_random_uuid()
    FROM pg_temp.demo_so_tx t ORDER BY t.at;
    PERFORM private.demo_v2_audit(v_soc, t.by_user, t.role, 'inventory.stock.record', 'housekeeping_transaction', t.id::text,
      t.at, jsonb_build_object('kind', t.kind, 'quantity', abs(t.qty), 'effective_date', t.eff), NULL, NULL)
    FROM pg_temp.demo_so_tx t;
  END IF;

  IF 'patrol' = ANY (v_mod) THEN
    DROP TABLE IF EXISTS pg_temp.demo_so_cp;
    CREATE TEMP TABLE demo_so_cp (id uuid DEFAULT gen_random_uuid(), ord int, code text, name text, note text,
      active boolean, night boolean, day boolean) ON COMMIT DROP;
    INSERT INTO pg_temp.demo_so_cp (ord, code, name, note, active, night, day) VALUES
      (1, 'MGT9GT', 'Main gate', 'Sticker on the guard cabin window, inside', true, false, true),
      (2, 'GM3AST', 'Tower A lobby', 'Beside the lift call panel, ground floor', true, true, false),
      (3, 'GM4BNY', 'Tower B lobby', 'On the pillar facing the letter boxes', true, true, false),
      (4, 'GM7CDR', 'Tower C lobby', 'Near the fire hose reel, ground floor', true, true, false),
      (5, 'BSM6PK', 'Basement parking', 'Ramp-side wall, level B1', true, true, true),
      (6, 'STP2PL', 'STP plant room', 'Outside the plant room door', true, true, true),
      (7, 'PMP5RM', 'Pump room', 'Inside the pump room, next to the panel board', true, true, false),
      (8, 'CLB8HS', 'Clubhouse', 'Back door of the clubhouse, near the pool gate', true, true, true),
      (9, 'TRC4WT', 'Overhead tank terrace', 'Tower B terrace door', false, false, false);

    INSERT INTO public.patrol_checkpoints (id, society_id, code, name, location_note, active, version, client_request_id,
      created_at, created_by, updated_at, updated_by)
    SELECT c.id, v_soc, c.code, c.name, c.note, c.active, CASE WHEN c.active THEN 1 ELSE 2 END, gen_random_uuid(),
      private.demo_v2_staff_ts(d - 45, '11:00') + c.ord * interval '3 minutes', v_admin,
      CASE WHEN c.active THEN private.demo_v2_staff_ts(d - 45, '11:00') + c.ord * interval '3 minutes'
        ELSE private.demo_v2_staff_ts(d - 20, '16:00') END, v_admin
    FROM pg_temp.demo_so_cp c;
    PERFORM private.demo_v2_audit(v_soc, v_admin, 'admin', 'patrol.checkpoint.create', 'patrol_checkpoint', c.id::text,
      private.demo_v2_staff_ts(d - 45, '11:00') + c.ord * interval '3 minutes',
      jsonb_build_object('name', c.name, 'code', c.code, 'location_note', c.note), NULL, NULL)
    FROM pg_temp.demo_so_cp c;
    PERFORM private.demo_v2_audit(v_soc, v_admin, 'admin', 'patrol.checkpoint.deactivate', 'patrol_checkpoint', c.id::text,
      private.demo_v2_staff_ts(d - 20, '16:00'), jsonb_build_object('name', c.name), NULL, NULL)
    FROM pg_temp.demo_so_cp c WHERE NOT c.active;

    DROP TABLE IF EXISTS pg_temp.demo_so_sch;
    CREATE TEMP TABLE demo_so_sch (id uuid DEFAULT gen_random_uuid(), night boolean, name text, s time, e time, iv int, gr int)
      ON COMMIT DROP;
    INSERT INTO pg_temp.demo_so_sch (night, name, s, e, iv, gr) VALUES
      (true, 'Night patrol', '22:00', '06:00', 120, 15),
      (false, 'Day perimeter round', '10:00', '18:00', 240, 20);
    INSERT INTO public.patrol_schedules (id, society_id, name, shift_start, shift_end, interval_minutes, grace_minutes, active,
      effective_from, version, client_request_id, created_at, created_by, updated_at, updated_by)
    SELECT s.id, v_soc, s.name, s.s, s.e, s.iv, s.gr, true, private.demo_v2_staff_ts(d - 40, '00:00'), 1, gen_random_uuid(),
      private.demo_v2_staff_ts(d - 44, '10:00'), v_admin, private.demo_v2_staff_ts(d - 44, '10:00'), v_admin
    FROM pg_temp.demo_so_sch s;
    INSERT INTO public.patrol_schedule_checkpoints (society_id, schedule_id, checkpoint_id, created_at, created_by)
    SELECT v_soc, s.id, c.id, private.demo_v2_staff_ts(d - 44, '10:00'), v_admin
    FROM pg_temp.demo_so_sch s JOIN pg_temp.demo_so_cp c ON (s.night AND c.night) OR (NOT s.night AND c.day);
    PERFORM private.demo_v2_audit(v_soc, v_admin, 'admin', 'patrol.schedule.create', 'patrol_schedule', s.id::text,
      private.demo_v2_staff_ts(d - 44, '10:00'),
      jsonb_build_object('name', s.name, 'shift_start', s.s, 'shift_end', s.e, 'interval_minutes', s.iv, 'grace_minutes', s.gr,
        'checkpoint_ids', (SELECT jsonb_agg(c.id ORDER BY c.ord) FROM pg_temp.demo_so_cp c WHERE (s.night AND c.night) OR (NOT s.night AND c.day))),
      NULL, NULL)
    FROM pg_temp.demo_so_sch s;

    -- Night rounds for the seven nights ending yesterday morning; Clubhouse was missed on one 02:00 round.
    INSERT INTO public.patrol_scans (society_id, checkpoint_id, method, scanned_at, scanned_by, client_request_id)
    SELECT v_soc, c.id, CASE WHEN (n + r + c.ord) % 9 = 0 THEN 'typed' ELSE 'qr' END,
      private.demo_v2_staff_ts(d - n, '22:00') + r * interval '2 hours' + (c.ord - 2) * interval '4 minutes' + (n % 3) * interval '1 minute',
      (v_g->(CASE WHEN n % 2 = 0 THEN 1 ELSE 3 END)->>'userId')::uuid, gen_random_uuid()
    FROM generate_series(2, 8) n CROSS JOIN generate_series(0, 3) r
    JOIN pg_temp.demo_so_cp c ON c.night
    WHERE NOT (n = 3 AND r = 2 AND c.code = 'CLB8HS');
    INSERT INTO public.patrol_scans (society_id, checkpoint_id, method, scanned_at, scanned_by, client_request_id)
    SELECT v_soc, c.id, 'qr',
      private.demo_v2_staff_ts(d - n, '10:05') + r * interval '4 hours' + c.ord * interval '5 minutes',
      (v_g->(CASE WHEN n % 2 = 0 THEN 0 ELSE 2 END)->>'userId')::uuid, gen_random_uuid()
    FROM generate_series(1, 3) n CROSS JOIN generate_series(0, 1) r
    JOIN pg_temp.demo_so_cp c ON c.day;

    DROP TABLE IF EXISTS pg_temp.demo_so_inc;
    CREATE TEMP TABLE demo_so_inc (id uuid DEFAULT gen_random_uuid(), cat text, sev text, descr text, loc text, by_user uuid,
      at timestamptz, resolution text, closed_at timestamptz, notes text[]) ON COMMIT DROP;
    INSERT INTO pg_temp.demo_so_inc (cat, sev, descr, loc, by_user, at, resolution, closed_at, notes) VALUES
      ('suspicious_activity', 'medium',
        'Two men on a bike circled the back boundary wall twice around 1:40 am and stopped near the STP side. Left when I flashed the torch.',
        'Back boundary wall, STP side', (v_g->1->>'userId')::uuid, private.demo_v2_staff_ts(d - 9, '01:52'),
        'Checked CCTV with the security supervisor; no entry. Extra light fixed on that wall stretch.', private.demo_v2_staff_ts(d - 7, '12:10'),
        ARRAY['Pulled the CCTV clip for 1:30 to 2:00 am; bike number not readable.',
              'Electrician fitted an LED flood light on the STP-side wall.']),
      ('property_damage', 'low',
        'Basement B1 ramp barrier arm bent; looks like a car hit it while reversing.',
        'Basement parking ramp, level B1', (v_g->0->>'userId')::uuid, private.demo_v2_staff_ts(d - 5, '11:20'),
        'Barrier arm straightened and re-fixed by the gate automation vendor. Owner of the car informed.', private.demo_v2_staff_ts(d - 3, '17:30'),
        ARRAY['Resident from B-504 admitted it was their driver; they will bear the repair cost.']),
      ('fire_safety', 'high',
        'Burning smell from the Tower C electrical shaft on the 6th floor. Main switch for the shaft lights turned off; no smoke seen.',
        'Tower C, 6th floor electrical shaft', (v_g->1->>'userId')::uuid, private.demo_v2_staff_ts(d - 1, '02:34'),
        NULL, NULL,
        ARRAY['Electrician called for 9 am. Shaft door kept locked until then.']);

    INSERT INTO public.patrol_incidents (id, society_id, category, severity, description, location, status, resolution,
      closed_at, closed_by, client_request_id, created_at, created_by)
    SELECT i.id, v_soc, i.cat, i.sev, i.descr, i.loc, CASE WHEN i.closed_at IS NULL THEN 'open' ELSE 'closed' END,
      i.resolution, i.closed_at, CASE WHEN i.closed_at IS NOT NULL THEN v_admin END, gen_random_uuid(), i.at, i.by_user
    FROM pg_temp.demo_so_inc i;
    INSERT INTO public.patrol_incident_notes (society_id, incident_id, body, created_at, created_by)
    SELECT v_soc, i.id, n.body, i.at + n.k * interval '5 hours', v_admin
    FROM pg_temp.demo_so_inc i CROSS JOIN LATERAL unnest(i.notes) WITH ORDINALITY n(body, k);
    PERFORM private.demo_v2_audit(v_soc, i.by_user, 'guard', 'patrol.incident.create', 'patrol_incident', i.id::text, i.at,
      jsonb_build_object('category', i.cat, 'severity', i.sev, 'location', i.loc, 'photo_count', 0), NULL, NULL)
    FROM pg_temp.demo_so_inc i;
    PERFORM private.demo_v2_audit(v_soc, v_admin, 'admin', 'patrol.incident.note', 'patrol_incident', i.id::text, n.created_at,
      jsonb_build_object('note_id', n.id, 'body', n.body), NULL, NULL)
    FROM pg_temp.demo_so_inc i JOIN public.patrol_incident_notes n ON n.incident_id = i.id;
    PERFORM private.demo_v2_audit(v_soc, v_admin, 'admin', 'patrol.incident.close', 'patrol_incident', i.id::text, i.closed_at,
      jsonb_build_object('resolution', i.resolution), NULL, NULL)
    FROM pg_temp.demo_so_inc i WHERE i.closed_at IS NOT NULL;

    -- Morning handovers from the night guard to the day guard; today's is not yet acknowledged.
    DROP TABLE IF EXISTS pg_temp.demo_so_ho;
    CREATE TEMP TABLE demo_so_ho ON COMMIT DROP AS
    SELECT gen_random_uuid() AS id, n,
      (v_g->(CASE WHEN (n + 1) % 2 = 0 THEN 1 ELSE 3 END)->>'userId')::uuid AS by_user,
      (v_g->(CASE WHEN n % 2 = 0 THEN 0 ELSE 2 END)->>'userId')::uuid AS ack_user,
      private.demo_v2_staff_ts(d - n, '06:05') AS at,
      (ARRAY[
        'Quiet night. Tower C 6th floor shaft smelt of burning at 2:30 am; switched off shaft lights, electrician due at 9.',
        'Clubhouse round at 2 am missed, I was handling a cab dispute at the gate. Pool gate found locked at 4 am.',
        'All rounds done. Basement B1 light near pillar 14 not working. Two delivery bikes parked in visitor bay overnight.',
        'Water tanker came at 5:10 am, entry logged. STP plant room door latch is loose.',
        'Normal night. B-1003 resident came in late at 1:15 am, gate opened after intercom.',
        'Rounds complete. Main gate boom barrier slow to lift, reported to maintenance.'
      ])[n] AS body
    FROM generate_series(1, 6) n;
    INSERT INTO public.patrol_handover_notes (id, society_id, body, acknowledged_at, acknowledged_by, client_request_id, created_at, created_by)
    SELECT h.id, v_soc, h.body,
      CASE WHEN h.n <> 1 THEN h.at + interval '25 minutes' END,
      CASE WHEN h.n <> 1 THEN h.ack_user END,
      gen_random_uuid(), h.at, h.by_user
    FROM pg_temp.demo_so_ho h;
    PERFORM private.demo_v2_audit(v_soc, h.by_user, 'guard', 'patrol.handover.create', 'patrol_handover_note', h.id::text, h.at,
      jsonb_build_object('length', char_length(h.body)), NULL, NULL)
    FROM pg_temp.demo_so_ho h;
    PERFORM private.demo_v2_audit(v_soc, h.ack_user, 'guard', 'patrol.handover.acknowledge', 'patrol_handover_note', h.id::text,
      h.at + interval '25 minutes', jsonb_build_object('created_by', h.by_user), NULL, NULL)
    FROM pg_temp.demo_so_ho h WHERE h.n <> 1;
  END IF;

  IF 'sos' = ANY (v_mod) THEN
    DROP TABLE IF EXISTS pg_temp.demo_so_sos;
    CREATE TEMP TABLE demo_so_sos (k int, id uuid DEFAULT gen_random_uuid(), unit_no text, category text, note text,
      raised_role text, raised_by uuid, raised_at timestamptz, ack_by uuid, ack_role text, ack_at timestamptz,
      upd_by uuid, upd_role text, upd_at timestamptz, upd_note text,
      status text, closed_by uuid, closed_at timestamptz, close_reason text, close_note text) ON COMMIT DROP;
    INSERT INTO pg_temp.demo_so_sos (k, unit_no, category, note, raised_role, raised_by, raised_at, ack_by, ack_role, ack_at,
      upd_by, upd_role, upd_at, upd_note, status, closed_by, closed_at, close_reason, close_note)
    SELECT v.k, v.unit_no, v.category, v.note, v.raised_role,
      COALESCE(v.raiser, (SELECT CASE WHEN v.family THEN (u->'family'->>'userId') ELSE (u->'primary'->>'userId') END::uuid
        FROM jsonb_array_elements(p_ctx->'units') u WHERE u->>'number' = v.unit_no)),
      private.demo_v2_staff_ts(d - v.dd, v.t), v.ack_by, v.ack_role,
      CASE WHEN v.ack_by IS NOT NULL THEN private.demo_v2_staff_ts(d - v.dd, v.t) + interval '2 minutes' END,
      v.upd_by, v.upd_role, CASE WHEN v.upd_by IS NOT NULL THEN private.demo_v2_staff_ts(d - v.dd, v.t) + interval '12 minutes' END, v.upd_note,
      v.status, v.closed_by, CASE WHEN v.closed_mins IS NOT NULL THEN private.demo_v2_staff_ts(d - v.dd, v.t) + v.closed_mins * interval '1 minute' END,
      v.close_reason, v.close_note
    FROM (VALUES
      (1, 'A-1001', true, 'medical', 'My father-in-law fainted in the bathroom, please send help', 'resident', NULL::uuid, 34, time '21:40',
        (v_g->0->>'userId')::uuid, 'guard', (v_g->0->>'userId')::uuid, 'guard', 'At the flat with the first-aid kit; ambulance called from Manipal, 10 minutes away.',
        'closed', v_admin, 85, 'resolved', 'Ambulance took him to hospital with his son; family confirmed he is stable.'),
      (2, NULL, false, 'other', 'Tower B lift 2 stuck between 7th and 8th floor with two people inside', 'guard', (v_g->2->>'userId')::uuid, 19, time '19:05',
        v_admin, 'admin', v_admin, 'admin', 'Sri Sai Lift Services technician on the way; spoke to the people inside over the intercom.',
        'closed', v_admin, 53, 'resolved', 'Sri Sai Lift Services technician released the car manually at 7:55 pm. Lift 2 shut until the door sensor is replaced.'),
      (3, 'C-303', false, 'security', 'Someone is trying the door handle of our flat', 'resident', NULL::uuid, 11, time '20:15',
        (v_g->2->>'userId')::uuid, 'guard', NULL::uuid, NULL, NULL,
        'closed', v_admin, 25, 'false_alarm', 'It was the C-304 courier at the wrong door. Resident confirmed all fine.'),
      (4, 'B-402', false, 'medical', NULL, 'resident', NULL::uuid, 6, time '08:12',
        NULL::uuid, NULL, NULL::uuid, NULL, NULL,
        'cancelled', NULL::uuid, 1, 'raised_by_mistake', NULL),
      (5, 'C-1002', false, 'security', 'Loud banging on the terrace above our flat', 'resident', NULL::uuid, 1, time '22:50',
        (v_g->3->>'userId')::uuid, 'guard', (v_g->3->>'userId')::uuid, 'guard', 'Going up to the C terrace now with a torch.',
        'acknowledged', NULL::uuid, NULL, NULL, NULL),
      (6, 'B-1003', false, 'medical', 'Chest pain, need help to get to the car', 'resident', NULL::uuid, 1, time '23:30',
        NULL::uuid, NULL, NULL::uuid, NULL, NULL,
        'raised', NULL::uuid, NULL, NULL, NULL)
    ) v(k, unit_no, family, category, note, raised_role, raiser, dd, t, ack_by, ack_role, upd_by, upd_role, upd_note,
        status, closed_by, closed_mins, close_reason, close_note);
    UPDATE pg_temp.demo_so_sos s SET closed_by = s.raised_by WHERE s.status = 'cancelled';

    INSERT INTO public.sos_alerts (id, society_id, unit_id, category, note, status, raised_role, raised_at, raised_by,
      acknowledged_at, acknowledged_by, closed_at, closed_by, close_reason, close_note, client_request_id, updated_at)
    SELECT s.id, v_soc, (SELECT (u->>'id')::uuid FROM jsonb_array_elements(p_ctx->'units') u WHERE u->>'number' = s.unit_no),
      s.category, s.note, s.status, s.raised_role, s.raised_at, s.raised_by, s.ack_at, s.ack_by, s.closed_at, s.closed_by,
      s.close_reason, s.close_note, gen_random_uuid(), GREATEST(s.raised_at, s.ack_at, s.upd_at, s.closed_at)
    FROM pg_temp.demo_so_sos s;

    INSERT INTO public.sos_alert_recipients (society_id, alert_id, user_id, audience, notified_at, acknowledged_at)
    SELECT v_soc, s.id, r.uid, r.aud, s.raised_at, CASE WHEN r.uid = s.ack_by THEN s.ack_at END
    FROM pg_temp.demo_so_sos s
    CROSS JOIN LATERAL (
      SELECT (g->>'userId')::uuid AS uid, 'guard' AS aud FROM jsonb_array_elements(v_g) g
      UNION ALL SELECT v_admin, 'admin'
    ) r
    WHERE r.uid <> s.raised_by;

    DROP TABLE IF EXISTS pg_temp.demo_so_sev;
    CREATE TEMP TABLE demo_so_sev ON COMMIT DROP AS
    SELECT s.id AS alert_id, s.category, s.unit_no, e.action, e.status, e.note, e.by_user, e.role, e.at, e.reason
    FROM pg_temp.demo_so_sos s
    CROSS JOIN LATERAL (VALUES
      ('raised', 'raised', NULL::text, s.raised_by, s.raised_role, s.raised_at, NULL::text),
      ('acknowledged', 'acknowledged', NULL, s.ack_by, s.ack_role, s.ack_at, NULL),
      ('updated', 'acknowledged', s.upd_note, s.upd_by, s.upd_role, s.upd_at, NULL),
      (CASE WHEN s.status = 'cancelled' THEN 'cancelled' ELSE 'closed' END, s.status, s.close_note, s.closed_by,
        CASE WHEN s.status = 'cancelled' THEN 'resident' ELSE 'admin' END, s.closed_at, s.close_reason)
    ) e(action, status, note, by_user, role, at, reason)
    WHERE e.at IS NOT NULL;
    INSERT INTO public.sos_alert_events (society_id, alert_id, action, status, note, created_at, created_by, request_id)
    SELECT v_soc, e.alert_id, e.action, e.status, e.note, e.at, e.by_user, gen_random_uuid()::text
    FROM pg_temp.demo_so_sev e ORDER BY e.at;
    PERFORM private.demo_v2_audit(v_soc, e.by_user, e.role, 'sos.' || e.action, 'sos_alert', e.alert_id::text, e.at,
      jsonb_strip_nulls(jsonb_build_object('status', e.status, 'category', e.category,
        'unit_id', (SELECT u->>'id' FROM jsonb_array_elements(p_ctx->'units') u WHERE u->>'number' = e.unit_no),
        'close_reason', e.reason)), NULL, NULL)
    FROM pg_temp.demo_so_sev e;

    INSERT INTO public.sos_contact_checks (society_id, contact_id, contact_revision, target_type, checked_on, result,
      private_note, checked_by, created_at)
    SELECT v_soc, c.id, c.revision, 'contact', d - 14,
      CASE WHEN c.label = 'Police' THEN 'needs_attention' ELSE 'passed' END,
      CASE WHEN c.label = 'Police' THEN 'Number rang without answer twice; confirm the current beat station number with the police station.' END,
      v_admin, private.demo_v2_staff_ts(d - 14, '11:00') + c.sort_order * interval '4 minutes'
    FROM public.sos_contacts c WHERE c.society_id = v_soc AND c.archived_at IS NULL AND c.label IN ('Ambulance', 'Fire', 'Police');
    INSERT INTO public.sos_contact_checks (society_id, contact_id, contact_revision, target_type, checked_on, result,
      private_note, checked_by, created_at)
    VALUES (v_soc, NULL, NULL, 'fallback', d - 14, 'passed', NULL, v_admin, private.demo_v2_staff_ts(d - 14, '11:30'));
    PERFORM private.demo_v2_audit(v_soc, v_admin, 'admin', 'sos.contact_check_record',
      CASE WHEN k.contact_id IS NULL THEN 'sos_fallback' ELSE 'sos_contact' END, COALESCE(k.contact_id, v_soc)::text,
      k.created_at, NULL, NULL, NULL)
    FROM public.sos_contact_checks k WHERE k.society_id = v_soc;
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION private.demo_v2_staff(p_ctx jsonb, p_reset_day date)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
#variable_conflict use_variable
DECLARE
  d date := p_reset_day;
  v_soc uuid := (p_ctx->>'societyId')::uuid;
  v_mod text[];
BEGIN
  SELECT array_agg(c.module_key) INTO v_mod FROM public.module_configs c WHERE c.society_id = v_soc AND c.enabled;
  v_mod := COALESCE(v_mod, ARRAY[]::text[]);

  IF 'core' = ANY (v_mod) THEN
    PERFORM private.demo_v2_staff_duties(p_ctx, d);
  END IF;
  IF 'staff' = ANY (v_mod) THEN
    PERFORM private.demo_v2_staff_society(p_ctx, d);
    PERFORM private.demo_v2_staff_helpers(p_ctx, d);
  END IF;
  IF v_mod && ARRAY['housekeeping', 'patrol', 'sos'] AND COALESCE(p_ctx->>'language', 'en') <> 'hi' THEN
    PERFORM private.demo_v2_staff_ops(p_ctx, d);
  END IF;

  -- Triggers stamp notifications with now(); move them to the moment of the event they announce.
  DROP TABLE IF EXISTS pg_temp.demo_st_src;
  CREATE TEMP TABLE demo_st_src (rid text PRIMARY KEY, at_in timestamptz, at_out timestamptz) ON COMMIT DROP;
  INSERT INTO pg_temp.demo_st_src
  SELECT a.id::text, a.checked_in_at, a.checked_out_at FROM public.staff_attendance a WHERE a.society_id = v_soc
  UNION ALL SELECT e.id::text, e.created_at, e.created_at FROM public.duty_events e WHERE e.society_id = v_soc
  UNION ALL SELECT o.id::text, o.updated_at, o.updated_at FROM public.duty_occurrences o WHERE o.society_id = v_soc
  UNION ALL SELECT c.id::text, c.created_at, c.created_at FROM public.staff_cover_links c WHERE c.society_id = v_soc
  UNION ALL SELECT q.id::text, q.created_at, q.created_at FROM public.staff_attendance_queries q WHERE q.society_id = v_soc
  UNION ALL SELECT r.id::text, r.created_at, r.created_at FROM public.staff_rota_versions r WHERE r.society_id = v_soc
  UNION ALL SELECT p.id::text, p.created_at, p.created_at FROM public.staff_period_pauses p WHERE p.society_id = v_soc
  UNION ALL SELECT p.id::text, p.created_at, p.created_at FROM public.staff_unit_periods p WHERE p.society_id = v_soc;
  DROP TABLE IF EXISTS pg_temp.demo_st_n;
  CREATE TEMP TABLE demo_st_n ON COMMIT DROP AS
  SELECT n.id, CASE WHEN n.type ILIKE '%exit%' THEN COALESCE(s.at_out, s.at_in) ELSE s.at_in END AS at
  FROM public.notifications n
  JOIN LATERAL (
    SELECT s.* FROM pg_temp.demo_st_src s WHERE s.rid IN (n.request_id, n.entity_id::text) LIMIT 1
  ) s ON true
  WHERE n.society_id = v_soc AND n.created_at = now() AND s.at_in IS NOT NULL;
  UPDATE public.notifications n
  SET created_at = x.at,
      read_at = CASE WHEN x.at < private.demo_v2_staff_ts(d - 2, '00:00') THEN x.at + interval '2 hours' END
  FROM pg_temp.demo_st_n x
  WHERE n.id = x.id;

  PERFORM private.demo_v2_act_as_service();
END;
$$;

REVOKE ALL ON FUNCTION private.demo_v2_staff_ts(date, time) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.demo_v2_staff_sign(uuid, date, int, timestamptz, uuid) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.demo_v2_staff_society(jsonb, date) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.demo_v2_staff_helpers(jsonb, date) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.demo_v2_staff_duties(jsonb, date) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.demo_v2_staff_ops(jsonb, date) FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.demo_v2_staff(jsonb, date) FROM PUBLIC, anon, authenticated, service_role;
