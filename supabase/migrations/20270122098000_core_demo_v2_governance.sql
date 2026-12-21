-- Demo seed v2: governance group (polls, meetings, documents, elections, committee register).

CREATE FUNCTION private.demo_v2_governance_unit(p_ctx jsonb, p_number text)
RETURNS jsonb LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT unit FROM pg_catalog.jsonb_array_elements(p_ctx -> 'units') AS unit
  WHERE unit ->> 'number' = p_number
$$;
REVOKE ALL ON FUNCTION private.demo_v2_governance_unit(jsonb, text)
  FROM PUBLIC, anon, authenticated, service_role;

-- Poll lifecycle runner: draft -> (scheduled) -> active -> completed/cancelled with ballots.
CREATE FUNCTION private.demo_v2_governance_poll_run(
  p_society uuid, p_vote uuid, p_actor uuid, p_actor_role text, p_tenant_voting boolean,
  p_scheduled_at timestamptz, p_activated_at timestamptz, p_until timestamptz,
  p_turnout integer, p_weights integer[], p_finish text, p_finish_at timestamptz, p_reason text
)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_vote public.poll_votes;
  v_eligible integer;
  v_submitted integer := 0;
  v_rep record;
  v_opt uuid[];
  v_total integer;
  v_pick integer;
  v_acc integer;
  v_idx integer;
  v_hash integer;
  v_extra integer;
  v_office record;
  v_cands uuid[];
  v_left integer;
  v_n integer;
  v_span double precision;
BEGIN
  SELECT * INTO v_vote FROM public.poll_votes WHERE society_id = p_society AND id = p_vote;
  PERFORM pg_catalog.set_config('poll.lifecycle_write', 'on', true);
  IF p_scheduled_at IS NOT NULL THEN
    UPDATE public.poll_votes SET status = 'scheduled', tenant_voting = p_tenant_voting,
      scheduled_at = p_scheduled_at, revision = revision + 1, updated_at = p_scheduled_at, updated_by = p_actor
    WHERE society_id = p_society AND id = p_vote;
  END IF;
  IF p_activated_at IS NULL THEN
    RETURN 0;
  END IF;
  INSERT INTO public.poll_electorate (society_id, vote_id, unit_id, membership_id, user_id,
    representative_name, unit_label, block_id)
  SELECT p_society, p_vote, unit.id, rep.membership_id, rep.user_id, rep.representative_name,
    COALESCE(block.name || '-', '') || unit.number, unit.block_id
  FROM public.units AS unit
  LEFT JOIN public.blocks AS block ON block.society_id = unit.society_id AND block.id = unit.block_id
  CROSS JOIN LATERAL private.poll_effective_representative(p_society, unit.id, p_tenant_voting) AS rep
  WHERE unit.society_id = p_society AND unit.active
    AND (NOT EXISTS (SELECT 1 FROM public.poll_vote_blocks WHERE society_id = p_society AND vote_id = p_vote)
      OR unit.block_id IN (SELECT block_id FROM public.poll_vote_blocks WHERE society_id = p_society AND vote_id = p_vote));
  GET DIAGNOSTICS v_eligible = ROW_COUNT;
  UPDATE public.poll_votes SET status = 'active', tenant_voting = p_tenant_voting,
    activated_at = p_activated_at, revision = revision + 1, updated_at = p_activated_at, updated_by = p_actor
  WHERE society_id = p_society AND id = p_vote;
  PERFORM private.demo_v2_audit(p_society, p_actor, p_actor_role, 'poll.activate', 'poll_vote', p_vote::text,
    p_activated_at, pg_catalog.jsonb_build_object('eligible', v_eligible, 'tenantVoting', p_tenant_voting));

  v_span := GREATEST(EXTRACT(EPOCH FROM (p_until - p_activated_at)), 3600);
  IF v_vote.voting_type = 'public' THEN
    SELECT pg_catalog.array_agg(id ORDER BY position) INTO v_opt
    FROM public.poll_options WHERE society_id = p_society AND vote_id = p_vote;
    SELECT COALESCE(sum(w), 0) INTO v_total FROM pg_catalog.unnest(p_weights) AS w;
    FOR v_rep IN
      SELECT unit_id FROM public.poll_electorate WHERE society_id = p_society AND vote_id = p_vote ORDER BY unit_label
    LOOP
      v_hash := abs(pg_catalog.hashtext(v_rep.unit_id::text || p_vote::text));
      CONTINUE WHEN v_hash % 100 >= p_turnout;
      v_pick := (v_hash / 100) % v_total;
      v_acc := 0;
      v_idx := 1;
      WHILE v_idx < pg_catalog.array_length(p_weights, 1) AND v_acc + p_weights[v_idx] <= v_pick LOOP
        v_acc := v_acc + p_weights[v_idx];
        v_idx := v_idx + 1;
      END LOOP;
      INSERT INTO public.poll_participation (society_id, vote_id, unit_id, accepted_at)
      VALUES (p_society, p_vote, v_rep.unit_id,
        p_activated_at + pg_catalog.make_interval(secs => (v_hash % 1000) / 1000.0 * v_span * 0.9));
      v_submitted := v_submitted + 1;
      INSERT INTO public.poll_public_responses (society_id, vote_id, unit_id, option_id)
      VALUES (p_society, p_vote, v_rep.unit_id, v_opt[v_idx]);
      IF v_vote.selection_mode = 'multiple' THEN
        v_extra := (v_hash / 7) % pg_catalog.array_length(v_opt, 1) + 1;
        IF v_extra <> v_idx AND (v_vote.selection_limit IS NULL OR v_vote.selection_limit >= 2) THEN
          INSERT INTO public.poll_public_responses (society_id, vote_id, unit_id, option_id)
          VALUES (p_society, p_vote, v_rep.unit_id, v_opt[v_extra]);
        END IF;
      END IF;
    END LOOP;
  ELSE
    FOR v_rep IN
      SELECT unit_id FROM public.poll_electorate WHERE society_id = p_society AND vote_id = p_vote ORDER BY unit_label
    LOOP
      v_hash := abs(pg_catalog.hashtext(v_rep.unit_id::text || p_vote::text));
      CONTINUE WHEN v_hash % 100 >= p_turnout;
      INSERT INTO public.poll_participation (society_id, vote_id, unit_id, accepted_at)
      VALUES (p_society, p_vote, v_rep.unit_id,
        p_activated_at + pg_catalog.make_interval(secs => (v_hash % 1000) / 1000.0 * v_span * 0.9));
      v_submitted := v_submitted + 1;
    END LOOP;
    -- Weights list candidates in position order followed by the abstain (NOTA) share.
    FOR v_office IN SELECT id FROM public.poll_offices WHERE society_id = p_society AND vote_id = p_vote ORDER BY position LOOP
      SELECT pg_catalog.array_agg(id ORDER BY position) INTO v_cands
      FROM public.poll_candidates WHERE society_id = p_society AND vote_id = p_vote AND office_id = v_office.id;
      SELECT COALESCE(sum(w), 0) INTO v_total FROM pg_catalog.unnest(p_weights[1:pg_catalog.array_length(v_cands, 1) + 1]) AS w;
      v_left := v_submitted;
      FOR v_idx IN 1..pg_catalog.array_length(v_cands, 1) LOOP
        v_n := LEAST(v_left, (v_submitted * p_weights[v_idx]) / GREATEST(v_total, 1));
        INSERT INTO public.poll_private_tallies (society_id, vote_id, office_id, candidate_id, accepted_count)
        VALUES (p_society, p_vote, v_office.id, v_cands[v_idx], v_n);
        v_left := v_left - v_n;
      END LOOP;
      INSERT INTO public.poll_private_tallies (society_id, vote_id, office_id, candidate_id, accepted_count)
      VALUES (p_society, p_vote, v_office.id, NULL, v_left);
    END LOOP;
  END IF;

  IF p_finish IN ('deadline', 'early') THEN
    PERFORM pg_catalog.set_config('poll.finalize', 'on', true);
    UPDATE public.poll_options AS opt SET final_count = (
      SELECT count(*) FROM public.poll_public_responses AS r
      WHERE r.society_id = p_society AND r.vote_id = p_vote AND r.option_id = opt.id)
    WHERE opt.society_id = p_society AND opt.vote_id = p_vote;
    PERFORM pg_catalog.set_config('poll.finalize', 'off', true);
    UPDATE public.poll_votes SET status = 'completed', completed_at = p_finish_at,
      completion_mode = p_finish, completion_reason = CASE WHEN p_finish = 'early' THEN p_reason END,
      final_eligible_count = v_eligible, final_submitted_count = v_submitted,
      results_notified_at = p_finish_at + interval '2 minutes',
      revision = revision + 1, updated_at = p_finish_at, updated_by = p_actor
    WHERE society_id = p_society AND id = p_vote;
    PERFORM private.demo_v2_audit(p_society, CASE WHEN p_finish = 'early' THEN p_actor END,
      CASE WHEN p_finish = 'early' THEN p_actor_role ELSE 'system' END, 'poll.complete', 'poll_vote', p_vote::text,
      p_finish_at, pg_catalog.jsonb_build_object('mode', p_finish, 'eligible', v_eligible, 'submitted', v_submitted),
      NULL, CASE WHEN p_finish = 'early' THEN p_reason END);
  ELSIF p_finish = 'cancel' THEN
    UPDATE public.poll_votes SET status = 'cancelled', cancelled_at = p_finish_at, cancellation_reason = p_reason,
      cancel_notified_at = p_finish_at + interval '2 minutes',
      revision = revision + 1, updated_at = p_finish_at, updated_by = p_actor
    WHERE society_id = p_society AND id = p_vote;
    PERFORM private.demo_v2_audit(p_society, p_actor, p_actor_role, 'poll.cancel', 'poll_vote', p_vote::text,
      p_finish_at, '{"status": "cancelled"}'::jsonb, NULL, p_reason);
  ELSE
    UPDATE public.poll_votes SET opened_notified_at = p_activated_at + interval '2 minutes'
    WHERE society_id = p_society AND id = p_vote;
  END IF;
  PERFORM pg_catalog.set_config('poll.lifecycle_write', 'off', true);
  RETURN v_submitted;
END;
$$;
REVOKE ALL ON FUNCTION private.demo_v2_governance_poll_run(uuid, uuid, uuid, text, boolean, timestamptz,
  timestamptz, timestamptz, integer, integer[], text, timestamptz, text)
  FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION private.demo_v2_governance_poll_draft(
  p_society uuid, p_actor uuid, p_actor_role text, p_type text, p_limit integer, p_title text,
  p_instructions text, p_override boolean, p_opens timestamptz, p_closes timestamptz,
  p_created timestamptz, p_key text, p_options text[]
)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_id uuid;
  v_i integer;
BEGIN
  INSERT INTO public.poll_votes (society_id, voting_type, selection_mode, selection_limit, status, title,
    instructions, tenant_voting_override, opens_at, closes_at, revision, client_request_id,
    created_by, created_at, updated_at, updated_by)
  VALUES (p_society, p_type, CASE WHEN p_limit = 1 THEN 'single' ELSE 'multiple' END, p_limit, 'draft', p_title,
    p_instructions, p_override, p_opens, p_closes, 2, p_key, p_actor, p_created,
    p_created + interval '25 minutes', p_actor)
  RETURNING id INTO v_id;
  IF p_options IS NOT NULL THEN
    FOR v_i IN 1..pg_catalog.array_length(p_options, 1) LOOP
      INSERT INTO public.poll_options (society_id, vote_id, label, position)
      VALUES (p_society, v_id, p_options[v_i], v_i);
    END LOOP;
  END IF;
  PERFORM private.demo_v2_audit(p_society, p_actor, p_actor_role, 'poll.draft.create', 'poll_vote', v_id::text,
    p_created, pg_catalog.jsonb_build_object('votingType', p_type, 'revision', 1));
  PERFORM private.demo_v2_audit(p_society, p_actor, p_actor_role, 'poll.draft.save', 'poll_vote', v_id::text,
    p_created + interval '25 minutes', pg_catalog.jsonb_build_object('revision', 2, 'title', p_title, 'votingType', p_type));
  RETURN v_id;
END;
$$;
REVOKE ALL ON FUNCTION private.demo_v2_governance_poll_draft(uuid, uuid, text, text, integer, text, text,
  boolean, timestamptz, timestamptz, timestamptz, text, text[])
  FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION private.demo_v2_governance_polls(p_ctx jsonb, p_day date)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  sid uuid := (p_ctx ->> 'societyId')::uuid;
  admin_id uuid := (p_ctx -> 'admin' ->> 'userId')::uuid;
  sec_id uuid := (p_ctx -> 'committee' -> 0 ->> 'userId')::uuid;
  pres_id uuid := (p_ctx -> 'committee' -> 1 ->> 'userId')::uuid;
  v_pool uuid; v_fest uuid; v_lift uuid; v_conv uuid; v_ev uuid; v_terr uuid; v_gym uuid;
  v_untitled uuid; v_water uuid; v_pets uuid; v_office uuid;
  v_unit jsonb;
  v_n integer;
  v_block uuid;
BEGIN
  -- Completed simple poll, later linked to the AGM resolution on pool timings.
  v_pool := private.demo_v2_governance_poll_draft(sid, sec_id, 'committee', 'public', 1,
    'Swimming pool timings for the summer months',
    'One vote per flat. Pick the timing you prefer for March to June. The committee will adopt the option with the most votes at the AGM.',
    NULL, private.demo_v2_at(p_day, 330, '07:00'), private.demo_v2_at(p_day, 316, '21:00'),
    private.demo_v2_at(p_day, 336, '10:15'), 'gm-poll-pool-timings',
    ARRAY['6 am to 10 am and 4 pm to 9 pm', '6 am to 9 pm without a break', '7 am to 11 am and 5 pm to 10 pm']);
  PERFORM private.demo_v2_audit(sid, sec_id, 'committee', 'poll.schedule', 'poll_vote', v_pool::text,
    private.demo_v2_at(p_day, 334, '18:40'), pg_catalog.jsonb_build_object('opensAt', private.demo_v2_at(p_day, 330, '07:00'), 'eligible', 85, 'tenantVoting', true));
  PERFORM private.demo_v2_governance_poll_run(sid, v_pool, sec_id, 'committee', true,
    private.demo_v2_at(p_day, 334, '18:40'), private.demo_v2_at(p_day, 330, '07:00'), private.demo_v2_at(p_day, 316, '21:00'),
    72, ARRAY[48, 31, 21], 'deadline', private.demo_v2_at(p_day, 316, '21:00'), NULL);

  -- Multiple-choice poll closed early.
  v_fest := private.demo_v2_governance_poll_draft(sid, sec_id, 'committee', 'public', 3,
    'Which festivals should the society celebrate together this year?',
    'Choose up to three festivals. The cultural team will plan budgets for the top picks.',
    NULL, private.demo_v2_at(p_day, 210, '08:00'), private.demo_v2_at(p_day, 196, '22:00'),
    private.demo_v2_at(p_day, 214, '11:30'), 'gm-poll-festivals',
    ARRAY['Ganesh Chaturthi', 'Diwali', 'Christmas and New Year', 'Onam', 'Holi', 'Eid get-together']);
  PERFORM private.demo_v2_audit(sid, sec_id, 'committee', 'poll.schedule', 'poll_vote', v_fest::text,
    private.demo_v2_at(p_day, 213, '19:05'), pg_catalog.jsonb_build_object('opensAt', private.demo_v2_at(p_day, 210, '08:00'), 'eligible', 85, 'tenantVoting', true));
  PERFORM private.demo_v2_governance_poll_run(sid, v_fest, sec_id, 'committee', true,
    private.demo_v2_at(p_day, 213, '19:05'), private.demo_v2_at(p_day, 210, '08:00'), private.demo_v2_at(p_day, 201, '20:00'),
    81, ARRAY[30, 34, 14, 8, 9, 5], 'early', private.demo_v2_at(p_day, 201, '20:30'),
    'Over 80% of flats had voted and the cultural team needed the result to book the Ganesh pandal.');

  -- One vote per flat, owners only: the lift modernisation decision.
  v_lift := private.demo_v2_governance_poll_draft(sid, admin_id, 'admin', 'public', 1,
    'Approve lift modernisation for Towers A and B (Rs 38.4 lakh)',
    'One vote per flat, cast by the owner or the owner''s chosen representative. Tenants do not vote on capital spending. Details are in the committee note circulated on the notice board.',
    false, private.demo_v2_at(p_day, 75, '08:00'), private.demo_v2_at(p_day, 61, '20:00'),
    private.demo_v2_at(p_day, 80, '16:20'), 'gm-poll-lift-modernisation',
    ARRAY['Yes, approve Sri Sai Lift Services', 'No, retender the work', 'Abstain']);
  PERFORM private.demo_v2_audit(sid, admin_id, 'admin', 'poll.schedule', 'poll_vote', v_lift::text,
    private.demo_v2_at(p_day, 79, '10:00'), pg_catalog.jsonb_build_object('opensAt', private.demo_v2_at(p_day, 75, '08:00'), 'eligible', 85, 'tenantVoting', false));
  PERFORM private.demo_v2_governance_poll_run(sid, v_lift, admin_id, 'admin', false,
    private.demo_v2_at(p_day, 79, '10:00'), private.demo_v2_at(p_day, 75, '08:00'), private.demo_v2_at(p_day, 61, '20:00'),
    78, ARRAY[62, 27, 11], 'deadline', private.demo_v2_at(p_day, 61, '20:00'), NULL);
  PERFORM private.demo_v2_audit(sid, admin_id, 'admin', 'poll.deadline.extend', 'poll_vote', v_lift::text,
    private.demo_v2_at(p_day, 67, '12:00'), pg_catalog.jsonb_build_object('closesAt', private.demo_v2_at(p_day, 61, '20:00')),
    NULL, 'Several owners abroad asked for one more weekend to vote.');

  -- Secret ballot for a convenor post (private poll with an office and candidates).
  v_conv := private.demo_v2_governance_poll_draft(sid, sec_id, 'committee', 'private', 1,
    'Cultural committee convenor for this year',
    'Secret ballot. Choose one convenor or abstain. Only the totals are kept.',
    NULL, private.demo_v2_at(p_day, 150, '09:00'), private.demo_v2_at(p_day, 143, '21:00'),
    private.demo_v2_at(p_day, 156, '12:10'), 'gm-poll-cultural-convenor', NULL);
  INSERT INTO public.poll_offices (society_id, vote_id, name, position)
  VALUES (sid, v_conv, 'Cultural committee convenor', 1) RETURNING id INTO v_office;
  INSERT INTO public.poll_candidates (society_id, vote_id, office_id, name, position) VALUES
    (sid, v_conv, v_office, 'Kavya Srinath (B-701)', 1),
    (sid, v_conv, v_office, 'Joseph D''Souza (A-802)', 2),
    (sid, v_conv, v_office, 'Ayesha Sultana (C-102)', 3);
  PERFORM private.demo_v2_audit(sid, sec_id, 'committee', 'poll.schedule', 'poll_vote', v_conv::text,
    private.demo_v2_at(p_day, 154, '20:00'), pg_catalog.jsonb_build_object('opensAt', private.demo_v2_at(p_day, 150, '09:00'), 'eligible', 85, 'tenantVoting', true));
  PERFORM private.demo_v2_governance_poll_run(sid, v_conv, sec_id, 'committee', true,
    private.demo_v2_at(p_day, 154, '20:00'), private.demo_v2_at(p_day, 150, '09:00'), private.demo_v2_at(p_day, 143, '21:00'),
    64, ARRAY[46, 29, 20, 5], 'deadline', private.demo_v2_at(p_day, 143, '21:00'), NULL);

  -- Advisory poll whose committee response was published and later withdrawn.
  v_pets := private.demo_v2_governance_poll_draft(sid, sec_id, 'committee', 'public', 1,
    'Advisory: should pets be allowed on the clubhouse lawn before 8 am?',
    'This is an advisory poll. The committee will respond in writing; any rule change still needs a general body resolution.',
    NULL, private.demo_v2_at(p_day, 120, '07:00'), private.demo_v2_at(p_day, 110, '21:00'),
    private.demo_v2_at(p_day, 124, '09:45'), 'gm-poll-pets-lawn',
    ARRAY['Yes, on a leash before 8 am', 'No, keep the lawn pet-free', 'Only on weekends']);
  PERFORM private.demo_v2_audit(sid, sec_id, 'committee', 'poll.schedule', 'poll_vote', v_pets::text,
    private.demo_v2_at(p_day, 123, '18:00'), pg_catalog.jsonb_build_object('opensAt', private.demo_v2_at(p_day, 120, '07:00'), 'eligible', 85, 'tenantVoting', true));
  PERFORM private.demo_v2_governance_poll_run(sid, v_pets, sec_id, 'committee', true,
    private.demo_v2_at(p_day, 123, '18:00'), private.demo_v2_at(p_day, 120, '07:00'), private.demo_v2_at(p_day, 110, '21:00'),
    58, ARRAY[41, 37, 22], 'deadline', private.demo_v2_at(p_day, 110, '21:00'), NULL);

  -- Active poll with partial turnout.
  v_ev := private.demo_v2_governance_poll_draft(sid, admin_id, 'admin', 'public', 1,
    'Install shared EV chargers in basement B2?',
    'BESCOM has approved a separate metered connection. Chargers would be billed per unit to the user. One vote per flat.',
    NULL, private.demo_v2_at(p_day, 3, '08:00'), private.demo_v2_at(p_day, -4, '21:00'),
    private.demo_v2_at(p_day, 6, '15:30'), 'gm-poll-ev-chargers',
    ARRAY['Yes, install four chargers now', 'Yes, but start with two chargers', 'No, not needed yet']);
  PERFORM private.demo_v2_audit(sid, admin_id, 'admin', 'poll.schedule', 'poll_vote', v_ev::text,
    private.demo_v2_at(p_day, 5, '11:00'), pg_catalog.jsonb_build_object('opensAt', private.demo_v2_at(p_day, 3, '08:00'), 'eligible', 85, 'tenantVoting', true));
  PERFORM private.demo_v2_governance_poll_run(sid, v_ev, admin_id, 'admin', true,
    private.demo_v2_at(p_day, 5, '11:00'), private.demo_v2_at(p_day, 3, '08:00'), private.demo_v2_at(p_day, 0, '08:00'),
    37, ARRAY[44, 38, 18], NULL, NULL, NULL);

  -- Scheduled poll limited to one tower.
  SELECT (block ->> 'id')::uuid INTO v_block FROM pg_catalog.jsonb_array_elements(p_ctx -> 'blocks') AS block
  WHERE block ->> 'code' = 'C';
  v_terr := private.demo_v2_governance_poll_draft(sid, sec_id, 'committee', 'public', 1,
    'Cedar tower terrace waterproofing: choose the treatment',
    'Only Cedar tower flats vote. Both quotes are from Om Sai Painting and Waterproofing.',
    NULL, private.demo_v2_at(p_day, -5, '08:00'), private.demo_v2_at(p_day, -12, '21:00'),
    private.demo_v2_at(p_day, 4, '17:00'), 'gm-poll-cedar-terrace',
    ARRAY['PU coating with 5-year warranty (Rs 6.8 lakh)', 'APP membrane with 10-year warranty (Rs 9.2 lakh)']);
  IF v_block IS NOT NULL THEN
    INSERT INTO public.poll_vote_blocks (society_id, vote_id, block_id) VALUES (sid, v_terr, v_block);
  END IF;
  PERFORM private.demo_v2_audit(sid, sec_id, 'committee', 'poll.schedule', 'poll_vote', v_terr::text,
    private.demo_v2_at(p_day, 2, '19:30'), pg_catalog.jsonb_build_object('opensAt', private.demo_v2_at(p_day, -5, '08:00'), 'eligible', 26, 'tenantVoting', false));
  PERFORM private.demo_v2_governance_poll_run(sid, v_terr, sec_id, 'committee', false,
    private.demo_v2_at(p_day, 2, '19:30'), NULL, NULL, 0, NULL, NULL, NULL, NULL);

  -- Draft whose schedule was withdrawn, and a fresh draft still being written.
  v_gym := private.demo_v2_governance_poll_draft(sid, sec_id, 'committee', 'public', 2,
    'Gym equipment upgrade: which machines first?',
    'Pick up to two. Budget is Rs 3 lakh from the sinking fund.',
    NULL, private.demo_v2_at(p_day, -10, '08:00'), private.demo_v2_at(p_day, -17, '21:00'),
    private.demo_v2_at(p_day, 12, '21:10'), 'gm-poll-gym-upgrade',
    ARRAY['Second treadmill', 'Cable crossover machine', 'Rowing machine', 'Spin bikes']);
  UPDATE public.poll_votes SET withdrawn_at = private.demo_v2_at(p_day, 8, '10:00'),
    withdrawal_reason = 'Vendor quotes for the cable machine are still awaited.', revision = 4,
    updated_at = private.demo_v2_at(p_day, 8, '10:00')
  WHERE society_id = sid AND id = v_gym;
  PERFORM private.demo_v2_audit(sid, sec_id, 'committee', 'poll.schedule', 'poll_vote', v_gym::text,
    private.demo_v2_at(p_day, 11, '09:00'), pg_catalog.jsonb_build_object('opensAt', private.demo_v2_at(p_day, -10, '08:00'), 'eligible', 85, 'tenantVoting', true));
  PERFORM private.demo_v2_audit(sid, sec_id, 'committee', 'poll.schedule.withdraw', 'poll_vote', v_gym::text,
    private.demo_v2_at(p_day, 8, '10:00'), '{"revision": 4}'::jsonb, NULL, 'Vendor quotes for the cable machine are still awaited.');
  v_untitled := private.demo_v2_governance_poll_draft(sid, admin_id, 'admin', 'public', 1,
    'Children''s play area: new flooring colour', NULL, NULL, NULL, NULL,
    private.demo_v2_at(p_day, 1, '18:45'), 'gm-poll-play-area', ARRAY['Green and blue', 'Terracotta and beige']);

  -- Cancelled after opening.
  v_water := private.demo_v2_governance_poll_draft(sid, admin_id, 'admin', 'public', 1,
    'Weekend water supply timings during the tanker period',
    'Choose the supply window for Saturdays and Sundays.',
    NULL, private.demo_v2_at(p_day, 48, '07:00'), private.demo_v2_at(p_day, 41, '21:00'),
    private.demo_v2_at(p_day, 51, '12:00'), 'gm-poll-weekend-water',
    ARRAY['6 am to 9 am and 6 pm to 8 pm', '7 am to 10 am and 7 pm to 9 pm']);
  PERFORM private.demo_v2_audit(sid, admin_id, 'admin', 'poll.schedule', 'poll_vote', v_water::text,
    private.demo_v2_at(p_day, 50, '10:00'), pg_catalog.jsonb_build_object('opensAt', private.demo_v2_at(p_day, 48, '07:00'), 'eligible', 85, 'tenantVoting', true));
  PERFORM private.demo_v2_governance_poll_run(sid, v_water, admin_id, 'admin', true,
    private.demo_v2_at(p_day, 50, '10:00'), private.demo_v2_at(p_day, 48, '07:00'), private.demo_v2_at(p_day, 46, '12:00'),
    0, ARRAY[1, 1], 'cancel', private.demo_v2_at(p_day, 46, '12:30'),
    'BWSSB restored the Cauvery supply, so the tanker timetable is no longer needed.');

  -- Committee advisory responses: published, withdrawn, draft.
  INSERT INTO public.poll_advisory_responses (society_id, vote_id, text, status, drafted_by, released_by,
    created_at, updated_at, updated_by, released_at) VALUES
  (sid, v_pool, 'Thank you for voting. From 1 March the pool will open 6 am to 10 am and 4 pm to 9 pm, closed on Mondays for cleaning. The lifeguard roster has been updated with BlueWave Pool Care.',
    'published', sec_id, sec_id, private.demo_v2_at(p_day, 315, '10:00'), private.demo_v2_at(p_day, 314, '09:00'), sec_id,
    private.demo_v2_at(p_day, 314, '09:00'));
  INSERT INTO public.poll_advisory_responses (society_id, vote_id, text, status, drafted_by, released_by, withdrawn_by,
    created_at, updated_at, updated_by, released_at, withdrawn_at) VALUES
  (sid, v_pets, 'The committee will trial leashed pets on the lawn from 6 am to 8 am for two months, with owners cleaning up after their pets.',
    'withdrawn', sec_id, sec_id, pres_id, private.demo_v2_at(p_day, 109, '11:00'), private.demo_v2_at(p_day, 104, '18:00'), pres_id,
    private.demo_v2_at(p_day, 108, '09:30'), private.demo_v2_at(p_day, 104, '18:00'));
  INSERT INTO public.poll_advisory_responses (society_id, vote_id, text, status, drafted_by, created_at, updated_at, updated_by) VALUES
  (sid, v_fest, 'Draft: Ganesh Chaturthi and Diwali will be society-funded; Christmas will be organised by volunteers with a small contribution.',
    'draft', sec_id, private.demo_v2_at(p_day, 199, '21:00'), private.demo_v2_at(p_day, 199, '21:00'), sec_id);
  PERFORM private.demo_v2_audit(sid, sec_id, 'committee', 'poll.advisory_response_save', 'poll_advisory_response', v_pool::text,
    private.demo_v2_at(p_day, 315, '10:00'), '{"status": "draft"}'::jsonb);
  PERFORM private.demo_v2_audit(sid, sec_id, 'committee', 'poll.advisory_response_publish', 'poll_advisory_response', v_pool::text,
    private.demo_v2_at(p_day, 314, '09:00'), '{"status": "published"}'::jsonb);
  PERFORM private.demo_v2_audit(sid, sec_id, 'committee', 'poll.advisory_response_save', 'poll_advisory_response', v_pets::text,
    private.demo_v2_at(p_day, 109, '11:00'), '{"status": "draft"}'::jsonb);
  PERFORM private.demo_v2_audit(sid, sec_id, 'committee', 'poll.advisory_response_publish', 'poll_advisory_response', v_pets::text,
    private.demo_v2_at(p_day, 108, '09:30'), '{"status": "published"}'::jsonb);
  PERFORM private.demo_v2_audit(sid, pres_id, 'committee', 'poll.advisory_response_withdraw', 'poll_advisory_response', v_pets::text,
    private.demo_v2_at(p_day, 104, '18:00'), '{"status": "withdrawn"}'::jsonb, NULL,
    'Two residents raised hygiene concerns; the trial will be discussed at the next committee meeting.');
  PERFORM private.demo_v2_audit(sid, sec_id, 'committee', 'poll.advisory_response_save', 'poll_advisory_response', v_fest::text,
    private.demo_v2_at(p_day, 199, '21:00'), '{"status": "draft"}'::jsonb);

  -- Unit representatives chosen by owners (tenant flats nominate the tenant; one owner reset to default).
  FOR v_unit IN
    SELECT unit FROM pg_catalog.jsonb_array_elements(p_ctx -> 'units') AS unit
    WHERE unit ->> 'number' IN ('A-102', 'B-702', 'C-302', 'A-302')
  LOOP
    v_n := CASE WHEN v_unit ->> 'number' = 'A-302' THEN 2 ELSE 1 END;
    INSERT INTO public.poll_unit_representatives (society_id, unit_id, membership_id, version, updated_at, updated_by)
    VALUES (sid, (v_unit ->> 'id')::uuid,
      CASE WHEN v_n = 1 THEN (v_unit -> 'primary' ->> 'membershipId')::uuid END, v_n,
      private.demo_v2_at(p_day, 200 + v_n * 30, '20:15'),
      COALESCE((v_unit -> 'landlord' ->> 'userId')::uuid, (v_unit -> 'primary' ->> 'userId')::uuid, admin_id));
    PERFORM private.demo_v2_audit(sid,
      COALESCE((v_unit -> 'landlord' ->> 'userId')::uuid, (v_unit -> 'primary' ->> 'userId')::uuid, admin_id), 'resident',
      'poll.representative.set', 'poll_unit_representative', v_unit ->> 'id',
      private.demo_v2_at(p_day, 200 + v_n * 30, '20:15'),
      pg_catalog.jsonb_build_object('membershipId', CASE WHEN v_n = 1 THEN v_unit -> 'primary' ->> 'membershipId' END, 'version', v_n));
  END LOOP;

  RETURN pg_catalog.jsonb_build_object('pool', v_pool, 'lift', v_lift, 'festivals', v_fest, 'ev', v_ev);
END;
$$;
REVOKE ALL ON FUNCTION private.demo_v2_governance_polls(jsonb, date)
  FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION private.demo_v2_governance_document(
  p_society uuid, p_folder uuid, p_unit uuid, p_audience text, p_title text, p_description text,
  p_actor uuid, p_at timestamptz, p_key text
)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_id uuid;
BEGIN
  INSERT INTO public.documents (society_id, folder_id, unit_id, unit_audience, title, description,
    client_request_id, created_at, created_by, updated_at, updated_by)
  VALUES (p_society, p_folder, p_unit, p_audience, p_title, p_description,
    pg_catalog.md5(p_society::text || p_key)::uuid, p_at, p_actor, p_at, p_actor)
  RETURNING id INTO v_id;
  PERFORM private.demo_v2_audit(p_society, p_actor, 'admin', 'document.create', 'document', v_id::text, p_at,
    pg_catalog.jsonb_build_object('folder_id', p_folder, 'unit_id', p_unit, 'unit_audience', p_audience,
      'title', p_title, 'version_number', 1));
  RETURN v_id;
END;
$$;
REVOKE ALL ON FUNCTION private.demo_v2_governance_document(uuid, uuid, uuid, text, text, text, uuid, timestamptz, text)
  FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION private.demo_v2_governance_documents(p_ctx jsonb, p_day date)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  sid uuid := (p_ctx ->> 'societyId')::uuid;
  admin_id uuid := (p_ctx -> 'admin' ->> 'userId')::uuid;
  f_bylaws uuid; f_minutes uuid; f_audit uuid; f_circ uuid;
  f_compliance uuid; f_committee uuid; f_legal uuid;
  ids jsonb := '{}'::jsonb;
  v_id uuid;
  v_unit jsonb;
  v_year integer := EXTRACT(YEAR FROM p_day)::integer;
BEGIN
  SELECT id INTO f_bylaws FROM public.document_folders WHERE society_id = sid AND system_key = 'bylaws';
  SELECT id INTO f_minutes FROM public.document_folders WHERE society_id = sid AND system_key = 'minutes';
  SELECT id INTO f_audit FROM public.document_folders WHERE society_id = sid AND system_key = 'audit_reports';
  SELECT id INTO f_circ FROM public.document_folders WHERE society_id = sid AND system_key = 'circulars';

  INSERT INTO public.document_folders (society_id, name, audience, sort_order, created_at, created_by, updated_at, updated_by)
  VALUES (sid, 'Insurance and safety certificates', 'all_residents', 60,
    private.demo_v2_at(p_day, 700, '11:00'), admin_id, private.demo_v2_at(p_day, 700, '11:00'), admin_id)
  RETURNING id INTO f_compliance;
  INSERT INTO public.document_folders (society_id, name, audience, sort_order, created_at, created_by, updated_at, updated_by)
  VALUES (sid, 'Committee Files', 'committee_admins', 70,
    private.demo_v2_at(p_day, 690, '11:20'), admin_id, private.demo_v2_at(p_day, 690, '11:20'), admin_id)
  RETURNING id INTO f_committee;
  INSERT INTO public.document_folders (society_id, name, audience, sort_order, case_evidence_eligible,
    created_at, created_by, updated_at, updated_by)
  VALUES (sid, 'Legal and authority notices', 'admin_only', 80, true,
    private.demo_v2_at(p_day, 500, '16:00'), admin_id, private.demo_v2_at(p_day, 500, '16:00'), admin_id)
  RETURNING id INTO f_legal;
  PERFORM private.demo_v2_audit(sid, admin_id, 'admin', 'document.folder_create', 'document_folder', f_compliance::text,
    private.demo_v2_at(p_day, 700, '11:00'), '{"name": "Insurance and safety certificates", "audience": "all_residents"}'::jsonb);
  PERFORM private.demo_v2_audit(sid, admin_id, 'admin', 'document.folder_create', 'document_folder', f_committee::text,
    private.demo_v2_at(p_day, 690, '11:20'), '{"name": "Committee Files", "audience": "committee_admins"}'::jsonb);
  PERFORM private.demo_v2_audit(sid, admin_id, 'admin', 'document.folder_create', 'document_folder', f_legal::text,
    private.demo_v2_at(p_day, 500, '16:00'), '{"name": "Legal and authority notices", "audience": "admin_only"}'::jsonb);

  -- The demo PDF path attaches the uploaded committee brief to this document (no-op on the workbench).
  v_id := private.demo_v2_governance_document(sid, f_committee, NULL, NULL,
    'Committee brief: lift modernisation tender, Towers A and B',
    'Comparison of the three lift modernisation bids received for Aster and Banyan towers. For committee members only.',
    admin_id, private.demo_v2_at(p_day, 84, '18:30'), 'committee-brief-lift');
  PERFORM private.demo_seed_prepared_document(sid, v_id, admin_id);
  ids := ids || pg_catalog.jsonb_build_object('committee_brief', v_id);

  ids := ids || pg_catalog.jsonb_build_object('bylaws', private.demo_v2_governance_document(sid, f_bylaws, NULL, NULL,
    'Registered bye-laws of Green Meadows Residency Owners'' Association',
    'Bye-laws as registered under the Karnataka Apartment Ownership Act, with the 2019 amendments.',
    admin_id, private.demo_v2_at(p_day, 760, '10:00'), 'bylaws-registered'));
  ids := ids || pg_catalog.jsonb_build_object('bylaws_amend', private.demo_v2_governance_document(sid, f_bylaws, NULL, NULL,
    'Bye-law amendment: parking allotment and pets (approved at AGM)',
    'Amendments to clauses 14 and 22 approved by the general body; awaiting filing with the registrar.',
    admin_id, private.demo_v2_at(p_day, 280, '17:00'), 'bylaws-amendment-parking-pets'));
  ids := ids || pg_catalog.jsonb_build_object('agm_minutes', private.demo_v2_governance_document(sid, f_minutes, NULL, NULL,
    'Minutes of the Annual General Meeting ' || EXTRACT(YEAR FROM p_day - 290)::text,
    'Signed minutes of the AGM held in the clubhouse hall, including resolutions and the action list.',
    admin_id, private.demo_v2_at(p_day, 271, '12:00'), 'agm-minutes-latest'));
  ids := ids || pg_catalog.jsonb_build_object('agm_minutes_old', private.demo_v2_governance_document(sid, f_minutes, NULL, NULL,
    'Minutes of the Annual General Meeting ' || EXTRACT(YEAR FROM p_day - 655)::text,
    'Signed minutes, including the declared results of the committee election held by the earlier committee.',
    admin_id, private.demo_v2_at(p_day, 640, '12:00'), 'agm-minutes-previous'));
  PERFORM private.demo_v2_governance_document(sid, f_audit, NULL, NULL,
    'Audited accounts FY ' || (v_year - 1)::text || '-' || pg_catalog.right(v_year::text, 2),
    'Audited income and expenditure statement and balance sheet, with the auditor''s management letter.',
    admin_id, private.demo_v2_at(p_day, 230, '15:00'), 'audited-accounts-latest');
  ids := ids || pg_catalog.jsonb_build_object('house_rules', private.demo_v2_governance_document(sid, f_circ, NULL, NULL,
    'House rules for residents (revised)',
    'Quiet hours, move-in and move-out timings, use of the clubhouse and pool, and waste segregation.',
    admin_id, private.demo_v2_at(p_day, 265, '11:00'), 'house-rules-revised'));
  PERFORM private.demo_v2_governance_document(sid, f_circ, NULL, NULL,
    'Water conservation circular: summer months',
    'Car washing with buckets only, garden watering on alternate days, report leaks to the help desk.',
    admin_id, private.demo_v2_at(p_day, 290, '09:30'), 'circular-water-summer');
  v_id := private.demo_v2_governance_document(sid, f_circ, NULL, NULL,
    'House rules (earlier edition)', 'Replaced by the revised house rules adopted at the AGM.',
    admin_id, private.demo_v2_at(p_day, 740, '11:00'), 'house-rules-earlier');
  UPDATE public.documents SET archived_at = private.demo_v2_at(p_day, 264, '11:30'), archived_by = admin_id, version = 2,
    updated_at = private.demo_v2_at(p_day, 264, '11:30')
  WHERE society_id = sid AND id = v_id;
  PERFORM private.demo_v2_audit(sid, admin_id, 'admin', 'document.archive', 'document', v_id::text,
    private.demo_v2_at(p_day, 264, '11:30'), '{"archived": true}'::jsonb);
  ids := ids || pg_catalog.jsonb_build_object('insurance', private.demo_v2_governance_document(sid, f_compliance, NULL, NULL,
    'Building and common-area insurance policy',
    'Fire and allied perils cover for the three towers, lifts and common equipment, including public liability.',
    admin_id, private.demo_v2_at(p_day, 70, '12:30'), 'insurance-policy'));
  ids := ids || pg_catalog.jsonb_build_object('fire_noc', private.demo_v2_governance_document(sid, f_compliance, NULL, NULL,
    'Fire NOC: Karnataka State Fire and Emergency Services',
    'Renewal certificate for the residential high-rise; next inspection is due before expiry.',
    admin_id, private.demo_v2_at(p_day, 340, '16:00'), 'fire-noc'));
  ids := ids || pg_catalog.jsonb_build_object('lift_licence', private.demo_v2_governance_document(sid, f_compliance, NULL, NULL,
    'Lift operating licences: Towers A, B and C',
    'Annual licences issued by the Department of Electrical Inspectorate for all six lifts.',
    admin_id, private.demo_v2_at(p_day, 380, '11:00'), 'lift-licence'));
  PERFORM private.demo_v2_governance_document(sid, f_committee, NULL, NULL,
    'Vendor contract register (committee copy)',
    'Contract values, renewal dates and performance notes for all current vendors.',
    admin_id, private.demo_v2_at(p_day, 150, '19:00'), 'committee-vendor-register');
  ids := ids || pg_catalog.jsonb_build_object('tax_notice', private.demo_v2_governance_document(sid, f_legal, NULL, NULL,
    'BBMP property tax revision notice for common areas',
    'Notice proposing a revised assessment for the clubhouse and amenity block.',
    admin_id, private.demo_v2_at(p_day, 40, '15:00'), 'bbmp-tax-notice'));

  v_unit := private.demo_v2_governance_unit(p_ctx, 'A-302');
  IF v_unit IS NOT NULL THEN
    PERFORM private.demo_v2_governance_document(sid, NULL, (v_unit ->> 'id')::uuid, 'owners_only',
      'Sale deed and khata transfer acknowledgement: A-302',
      'Copy kept for the share certificate and member register.', admin_id,
      private.demo_v2_at(p_day, 600, '12:00'), 'unit-a302-khata');
  END IF;
  v_unit := private.demo_v2_governance_unit(p_ctx, 'B-702');
  IF v_unit IS NOT NULL THEN
    PERFORM private.demo_v2_governance_document(sid, NULL, (v_unit ->> 'id')::uuid, 'all_occupants',
      'Parking slot allotment letter: B-702',
      'Covered slot B2-17 allotted to the flat; visible to the owner and the tenant.', admin_id,
      private.demo_v2_at(p_day, 410, '12:00'), 'unit-b702-parking');
  END IF;
  RETURN ids || pg_catalog.jsonb_build_object('folder_legal', f_legal, 'folder_committee', f_committee);
END;
$$;
REVOKE ALL ON FUNCTION private.demo_v2_governance_documents(jsonb, date)
  FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION private.demo_v2_governance_meetings(p_ctx jsonb, p_day date, p_ids jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  sid uuid := (p_ctx ->> 'societyId')::uuid;
  admin_id uuid := (p_ctx -> 'admin' ->> 'userId')::uuid;
  admin_mem uuid := (p_ctx -> 'admin' ->> 'membershipId')::uuid;
  admin_name text := p_ctx -> 'admin' ->> 'name';
  sec jsonb := p_ctx -> 'committee' -> 0;
  pres jsonb := p_ctx -> 'committee' -> 1;
  tres jsonb := p_ctx -> 'committee' -> 2;
  sec_id uuid := (p_ctx -> 'committee' -> 0 ->> 'userId')::uuid;
  v_agm uuid; v_agm_old uuid; v_sgm_cancel uuid; v_sgm uuid; v_next uuid; v_draft uuid; v_m uuid;
  v_items uuid[];
  v_res uuid[];
  v_act uuid[];
  v_tpl uuid;
  v_unit record;
  v_hash integer;
  v_k integer;
  v_days integer;
  v_month text;
  v_minutes text;
  ids jsonb := '{}'::jsonb;
  v_member record;
BEGIN
  -- Agenda templates.
  INSERT INTO public.meeting_agenda_templates (society_id, name, meeting_types, version, client_request_id,
    created_by, created_at, updated_by, updated_at)
  VALUES (sid, 'Monthly managing committee meeting', ARRAY['committee'], 1, 'gm-template-monthly-mc',
    sec_id, private.demo_v2_at(p_day, 420, '21:00'), sec_id, private.demo_v2_at(p_day, 420, '21:00'))
  RETURNING id INTO v_tpl;
  INSERT INTO public.meeting_agenda_template_items (society_id, template_id, position, title, description, suggested_duration_minutes) VALUES
    (sid, v_tpl, 1, 'Confirmation of previous minutes', NULL, 5),
    (sid, v_tpl, 2, 'Action items review', 'Owners report status on open items.', 15),
    (sid, v_tpl, 3, 'Accounts and collections', 'Treasurer presents receipts, dues and payments above Rs 25,000.', 20),
    (sid, v_tpl, 4, 'Maintenance and vendor issues', NULL, 20),
    (sid, v_tpl, 5, 'Any other business', NULL, 10);
  PERFORM private.demo_v2_audit(sid, sec_id, 'committee', 'meeting.agenda_template.create', 'meeting_agenda_template', v_tpl::text,
    private.demo_v2_at(p_day, 420, '21:00'), '{"name": "Monthly managing committee meeting", "itemCount": 5}'::jsonb);
  INSERT INTO public.meeting_agenda_templates (society_id, name, meeting_types, version, client_request_id,
    created_by, created_at, updated_by, updated_at)
  VALUES (sid, 'General body meeting', ARRAY['agm', 'sgm'], 1, 'gm-template-general-body',
    admin_id, private.demo_v2_at(p_day, 330, '11:00'), admin_id, private.demo_v2_at(p_day, 330, '11:00'))
  RETURNING id INTO v_tpl;
  INSERT INTO public.meeting_agenda_template_items (society_id, template_id, position, title, description, suggested_duration_minutes) VALUES
    (sid, v_tpl, 1, 'Quorum and opening remarks', NULL, 10),
    (sid, v_tpl, 2, 'Adoption of audited accounts', NULL, 25),
    (sid, v_tpl, 3, 'Budget and maintenance charges', NULL, 30),
    (sid, v_tpl, 4, 'Resolutions', NULL, 40),
    (sid, v_tpl, 5, 'Open house', NULL, 30);
  PERFORM private.demo_v2_audit(sid, admin_id, 'admin', 'meeting.agenda_template.create', 'meeting_agenda_template', v_tpl::text,
    private.demo_v2_at(p_day, 330, '11:00'), '{"name": "General body meeting", "itemCount": 5}'::jsonb);
  INSERT INTO public.meeting_agenda_templates (society_id, name, meeting_types, archived_at, version, client_request_id,
    created_by, created_at, updated_by, updated_at)
  VALUES (sid, 'Quarterly review (old format)', ARRAY['committee'], private.demo_v2_at(p_day, 418, '10:00'), 2,
    'gm-template-quarterly-old', admin_id, private.demo_v2_at(p_day, 700, '11:00'), sec_id, private.demo_v2_at(p_day, 418, '10:00'))
  RETURNING id INTO v_tpl;
  INSERT INTO public.meeting_agenda_template_items (society_id, template_id, position, title, suggested_duration_minutes) VALUES
    (sid, v_tpl, 1, 'Quarterly accounts', 30), (sid, v_tpl, 2, 'Pending complaints', 30);
  PERFORM private.demo_v2_audit(sid, admin_id, 'admin', 'meeting.agenda_template.create', 'meeting_agenda_template', v_tpl::text,
    private.demo_v2_at(p_day, 700, '11:00'), '{"name": "Quarterly review (old format)", "itemCount": 2}'::jsonb);
  PERFORM private.demo_v2_audit(sid, sec_id, 'committee', 'meeting.agenda_template.archive', 'meeting_agenda_template', v_tpl::text,
    private.demo_v2_at(p_day, 418, '10:00'), '{"archived": true}'::jsonb);

  -- AGM held about ten months ago.
  INSERT INTO public.meetings (society_id, meeting_type, status, title, description, starts_at, ends_at, venue,
    invitee_scope, notice_required_days, notice_given_days, quorum_percent, version, client_request_id,
    created_by, created_at, updated_by, updated_at, scheduled_at)
  VALUES (sid, 'agm', 'scheduled', 'Annual General Meeting ' || EXTRACT(YEAR FROM p_day - 290)::text,
    'Adoption of audited accounts, budget and maintenance charges, pool timings and the bye-law amendments on parking and pets.',
    private.demo_v2_at(p_day, 290, '10:30'), private.demo_v2_at(p_day, 290, '13:30'), 'Clubhouse multipurpose hall',
    'default', 14, 21, 25, 3, 'gm-agm-latest', admin_id, private.demo_v2_at(p_day, 318, '11:00'), admin_id,
    private.demo_v2_at(p_day, 311, '10:00'), private.demo_v2_at(p_day, 311, '10:00'))
  RETURNING id INTO v_agm;
  WITH ins AS (
    INSERT INTO public.meeting_agenda_items (society_id, meeting_id, position, title, description, duration_minutes)
    SELECT sid, v_agm, x.pos, x.title, x.descr, x.dur FROM (VALUES
      (1, 'Quorum, welcome and confirmation of last AGM minutes', NULL::text, 15),
      (2, 'Adoption of audited accounts', 'Presented by the Treasurer with the auditor''s comments.', 25),
      (3, 'Budget and maintenance charges for the coming year', 'Proposed increase from Rs 3.20 to Rs 3.50 per sq ft.', 35),
      (4, 'Swimming pool timings', 'Result of the residents'' poll.', 10),
      (5, 'Bye-law amendments on parking and pets', 'Clauses 14 and 22.', 40),
      (6, 'Open house', NULL, 30)) AS x(pos, title, descr, dur)
    RETURNING id, position)
  SELECT pg_catalog.array_agg(id ORDER BY position) INTO v_items FROM ins;
  INSERT INTO public.meeting_invited_units (society_id, meeting_id, unit_id, unit_label)
  SELECT sid, v_agm, (unit ->> 'id')::uuid, unit ->> 'number'
  FROM pg_catalog.jsonb_array_elements(p_ctx -> 'units') AS unit WHERE unit ->> 'occupancy' <> 'vacant';
  UPDATE public.meetings SET checkin_opened_at = private.demo_v2_at(p_day, 290, '10:05'),
    checkin_closed_at = private.demo_v2_at(p_day, 290, '11:15'), status = 'held',
    held_at = private.demo_v2_at(p_day, 290, '13:40'), held_by = admin_id, version = 5,
    updated_at = private.demo_v2_at(p_day, 290, '13:40')
  WHERE society_id = sid AND id = v_agm;
  PERFORM private.demo_v2_audit(sid, admin_id, 'admin', 'meeting.create', 'meeting', v_agm::text,
    private.demo_v2_at(p_day, 318, '11:00'), pg_catalog.jsonb_build_object('meetingType', 'agm', 'title', 'Annual General Meeting', 'inviteeScope', 'default'));
  PERFORM private.demo_v2_audit(sid, admin_id, 'admin', 'meeting.schedule', 'meeting', v_agm::text,
    private.demo_v2_at(p_day, 311, '10:00'), '{"notice": {"requiredDays": 14, "givenDays": 21, "short": false}}'::jsonb);
  PERFORM private.demo_v2_audit(sid, admin_id, 'admin', 'meeting.checkin.open', 'meeting', v_agm::text,
    private.demo_v2_at(p_day, 290, '10:05'), '{"checkinOpen": true}'::jsonb);
  PERFORM private.demo_v2_audit(sid, admin_id, 'admin', 'meeting.checkin.close', 'meeting', v_agm::text,
    private.demo_v2_at(p_day, 290, '11:15'), '{"checkinOpen": false}'::jsonb);
  PERFORM private.demo_v2_audit(sid, admin_id, 'admin', 'meeting.mark_held', 'meeting', v_agm::text,
    private.demo_v2_at(p_day, 290, '13:40'), '{"status": "held"}'::jsonb);

  -- Attendance: about 55% of flats, mostly in person, with online, proxy and self check-in.
  FOR v_unit IN
    SELECT (unit ->> 'id')::uuid AS id, unit ->> 'number' AS number, (unit -> 'primary' ->> 'userId')::uuid AS user_id
    FROM pg_catalog.jsonb_array_elements(p_ctx -> 'units') AS unit WHERE unit ->> 'occupancy' <> 'vacant'
  LOOP
    v_hash := abs(pg_catalog.hashtext(v_unit.id::text || 'agm'));
    CONTINUE WHEN v_hash % 100 >= 56 AND v_unit.number NOT IN ('C-801', 'A-1001', 'B-301', 'A-302');
    v_k := (v_hash / 100) % 10;
    INSERT INTO public.meeting_attendance (society_id, meeting_id, unit_id, mode, proxy_name, checked_in_by,
      recorded_by, recorded_at)
    VALUES (sid, v_agm, v_unit.id,
      CASE WHEN v_k < 3 AND v_unit.user_id IS NOT NULL THEN 'self' WHEN v_k < 7 THEN 'in_person' WHEN v_k < 9 THEN 'online' ELSE 'proxy' END,
      CASE WHEN v_k >= 9 THEN (ARRAY['Meera Iyer', 'Kishore Rao', 'Sunitha Pai', 'Ashwin Kamath'])[1 + v_hash % 4] END,
      CASE WHEN v_k < 3 AND v_unit.user_id IS NOT NULL THEN v_unit.user_id END,
      admin_id, private.demo_v2_at(p_day, 290, '10:10') + pg_catalog.make_interval(mins => v_hash % 60));
    IF v_k < 3 AND v_unit.user_id IS NOT NULL THEN
      PERFORM private.demo_v2_audit(sid, v_unit.user_id, 'resident', 'meeting.attendance.self_checkin', 'meeting', v_agm::text,
        private.demo_v2_at(p_day, 290, '10:10') + pg_catalog.make_interval(mins => v_hash % 60),
        pg_catalog.jsonb_build_object('attendeeId', v_unit.id, 'mode', 'self'));
    ELSE
      PERFORM private.demo_v2_audit(sid, admin_id, 'admin', 'meeting.attendance.set', 'meeting', v_agm::text,
        private.demo_v2_at(p_day, 290, '10:10') + pg_catalog.make_interval(mins => v_hash % 60),
        pg_catalog.jsonb_build_object('attendeeId', v_unit.id,
          'mode', CASE WHEN v_k < 7 THEN 'in_person' WHEN v_k < 9 THEN 'online' ELSE 'proxy' END));
    END IF;
  END LOOP;

  WITH ins AS (
    INSERT INTO public.meeting_resolutions (society_id, meeting_id, agenda_item_id, position, title, body, outcome,
      votes_for, votes_against, votes_abstain, poll_vote_id, version, created_by, created_at, updated_by, updated_at)
    SELECT sid, v_agm, v_items[x.item], x.pos, x.title, x.body, x.outcome, x.vf, x.va, x.vab,
      CASE WHEN x.pos = 3 THEN (p_ids ->> 'pool')::uuid END, 2, admin_id,
      private.demo_v2_at(p_day, 290, '11:00'), admin_id, private.demo_v2_at(p_day, 290, '13:30')
    FROM (VALUES
      (2, 1, 'Adopt the audited accounts', 'Resolved that the audited accounts as presented by the Treasurer be adopted.', 'passed', 41, 3, 4),
      (3, 2, 'Revise maintenance charges to Rs 3.50 per sq ft', 'Resolved that monthly maintenance be revised from 1 April, with the sinking fund contribution unchanged.', 'passed', 33, 12, 3),
      (4, 3, 'Adopt summer pool timings from the residents'' poll', 'Resolved that the timings chosen in the residents'' poll be adopted.', 'passed', 44, 1, 3),
      (5, 4, 'Amend bye-law clause 14 on parking allotment', 'Resolved that second parking slots be allotted by annual draw among requesting owners.', 'passed', 36, 9, 3),
      (5, 5, 'Amend bye-law clause 22 to allow pets in lifts B and C', 'Resolved that pets on a leash may use service lifts B and C.', 'failed', 19, 25, 4),
      (6, 6, 'Install solar panels on Banyan terrace', 'Proposal to install a 40 kW rooftop system.', 'deferred', NULL, NULL, NULL))
      AS x(item, pos, title, body, outcome, vf, va, vab)
    RETURNING id, position)
  SELECT pg_catalog.array_agg(id ORDER BY position) INTO v_res FROM ins;
  FOR v_k IN 1..6 LOOP
    PERFORM private.demo_v2_audit(sid, admin_id, 'admin', 'meeting.resolution.create', 'meeting_resolution', v_res[v_k]::text,
      private.demo_v2_at(p_day, 290, '11:00'), pg_catalog.jsonb_build_object('meetingId', v_agm));
    PERFORM private.demo_v2_audit(sid, admin_id, 'admin', 'meeting.resolution.outcome', 'meeting_resolution', v_res[v_k]::text,
      private.demo_v2_at(p_day, 290, '13:30'), pg_catalog.jsonb_build_object('meetingId', v_agm,
        'outcome', (ARRAY['passed', 'passed', 'passed', 'passed', 'failed', 'deferred'])[v_k]));
  END LOOP;
  IF p_ids ->> 'pool' IS NOT NULL THEN
    PERFORM private.demo_v2_audit(sid, admin_id, 'admin', 'meeting.resolution.poll_link', 'meeting_resolution', v_res[3]::text,
      private.demo_v2_at(p_day, 290, '12:05'), pg_catalog.jsonb_build_object('meetingId', v_agm, 'pollVoteId', p_ids ->> 'pool'));
  END IF;

  v_minutes := 'Annual General Meeting of Green Meadows Residency Owners'' Association held in the clubhouse multipurpose hall.' || E'\n\n'
    || 'Present: 48 flats in person, online or by proxy against a quorum of 25%. ' || (pres ->> 'name') || ' (President) chaired the meeting. '
    || (sec ->> 'name') || ' (Secretary) confirmed that notice was given 21 days in advance.' || E'\n\n'
    || '1. The minutes of the previous AGM were confirmed.' || E'\n'
    || '2. ' || (tres ->> 'name') || ' presented the audited accounts. The surplus was transferred to the sinking fund. Accounts adopted.' || E'\n'
    || '3. Maintenance revised to Rs 3.50 per sq ft from 1 April after discussion on the lift and STP contracts.' || E'\n'
    || '4. Pool timings adopted as per the residents'' poll.' || E'\n'
    || '5. Clause 14 (parking allotment by annual draw) passed. Clause 22 (pets in lifts) did not pass.' || E'\n'
    || '6. The rooftop solar proposal was deferred until two more quotes are received.' || E'\n\n'
    || 'Action items were recorded and assigned. The meeting ended at 1:30 pm with a vote of thanks.';
  INSERT INTO public.meeting_minutes (society_id, meeting_id, body, status, version, drafted_by, created_at,
    updated_by, updated_at, published_by, published_at, document_id)
  VALUES (sid, v_agm, v_minutes, 'published', 3, sec_id, private.demo_v2_at(p_day, 288, '21:00'), sec_id,
    private.demo_v2_at(p_day, 272, '10:00'), sec_id, private.demo_v2_at(p_day, 272, '10:00'), (p_ids ->> 'agm_minutes')::uuid);
  PERFORM private.demo_v2_audit(sid, sec_id, 'committee', 'meeting.minutes.save', 'meeting', v_agm::text,
    private.demo_v2_at(p_day, 288, '21:00'), pg_catalog.jsonb_build_object('version', 1, 'length', pg_catalog.char_length(v_minutes)));
  PERFORM private.demo_v2_audit(sid, sec_id, 'committee', 'meeting.minutes.save', 'meeting', v_agm::text,
    private.demo_v2_at(p_day, 280, '20:30'), pg_catalog.jsonb_build_object('version', 2, 'length', pg_catalog.char_length(v_minutes)));
  PERFORM private.demo_v2_audit(sid, sec_id, 'committee', 'meeting.minutes.publish', 'meeting', v_agm::text,
    private.demo_v2_at(p_day, 272, '10:00'), '{"version": 3}'::jsonb);
  IF p_ids ->> 'agm_minutes' IS NOT NULL THEN
    PERFORM private.demo_v2_audit(sid, admin_id, 'admin', 'meeting.minutes.document_link', 'meeting', v_agm::text,
      private.demo_v2_at(p_day, 271, '12:05'), pg_catalog.jsonb_build_object('documentId', p_ids ->> 'agm_minutes'));
  END IF;

  WITH ins AS (
    INSERT INTO public.meeting_action_items (society_id, meeting_id, resolution_id, title, owner_membership_id, owner_name,
      due_on, status, note, completed_at, completed_by, version, created_by, created_at, updated_by, updated_at)
    SELECT sid, v_agm, x.res, x.title, x.mem, x.owner, p_day - x.due, x.status, x.note,
      CASE WHEN x.status = 'done' THEN private.demo_v2_at(p_day, x.done, '18:00') END,
      CASE WHEN x.status = 'done' THEN x.uid END, CASE WHEN x.status = 'done' THEN 2 ELSE 1 END,
      sec_id, private.demo_v2_at(p_day, 289, '20:00'), COALESCE(x.uid, sec_id),
      CASE WHEN x.status = 'done' THEN private.demo_v2_at(p_day, x.done, '18:00') ELSE private.demo_v2_at(p_day, 289, '20:00') END
    FROM (VALUES
      (1, v_res[2], 'Circulate revised maintenance bills from April', admin_mem, admin_name, 270, 'done', 'Bills issued with the new rate.', 272, admin_id),
      (2, v_res[4], 'Conduct the annual parking draw for second slots', (sec ->> 'membershipId')::uuid, sec ->> 'name', 240, 'done', NULL, 236, sec_id),
      (3, v_res[6], 'Collect two more quotes for rooftop solar', (pres ->> 'membershipId')::uuid, pres ->> 'name', 200, 'open', 'One quote received from a Peenya installer.', NULL, NULL),
      (4, NULL, 'File bye-law amendment on parking with the registrar', (sec ->> 'membershipId')::uuid, sec ->> 'name', -20, 'open', NULL, NULL, NULL),
      (5, v_res[1], 'Share audited accounts on the notice board', (tres ->> 'membershipId')::uuid, tres ->> 'name', 280, 'done', NULL, 282, (tres ->> 'userId')::uuid))
      AS x(n, res, title, mem, owner, due, status, note, done, uid)
    RETURNING id, title)
  SELECT pg_catalog.array_agg(id ORDER BY title) INTO v_act FROM ins;
  ids := ids || pg_catalog.jsonb_build_object('agm', v_agm, 'resolution_parking', v_res[4], 'resolution_pets', v_res[5],
    'resolution_pool', v_res[3]);
  SELECT id INTO v_m FROM public.meeting_action_items WHERE society_id = sid AND meeting_id = v_agm AND title LIKE 'Collect two more%';
  ids := ids || pg_catalog.jsonb_build_object('action_solar', v_m);
  FOR v_m IN SELECT id FROM public.meeting_action_items WHERE society_id = sid AND meeting_id = v_agm LOOP
    PERFORM private.demo_v2_audit(sid, sec_id, 'committee', 'meeting.action.create', 'meeting_action', v_m::text,
      private.demo_v2_at(p_day, 289, '20:00'), pg_catalog.jsonb_build_object('meetingId', v_agm));
  END LOOP;
  FOR v_m IN SELECT id FROM public.meeting_action_items WHERE society_id = sid AND meeting_id = v_agm AND status = 'done' LOOP
    PERFORM private.demo_v2_audit(sid, sec_id, 'committee', 'meeting.action.status', 'meeting_action', v_m::text,
      (SELECT completed_at FROM public.meeting_action_items WHERE society_id = sid AND id = v_m),
      pg_catalog.jsonb_build_object('meetingId', v_agm, 'status', 'done'));
  END LOOP;

  -- Previous year's AGM, with the earlier committee.
  INSERT INTO public.meetings (society_id, meeting_type, status, title, description, starts_at, ends_at, venue,
    invitee_scope, notice_required_days, notice_given_days, quorum_percent, version, client_request_id,
    created_by, created_at, updated_by, updated_at, scheduled_at)
  VALUES (sid, 'agm', 'scheduled', 'Annual General Meeting ' || EXTRACT(YEAR FROM p_day - 655)::text,
    'Accounts, budget and the committee election process for the next term.',
    private.demo_v2_at(p_day, 655, '10:30'), private.demo_v2_at(p_day, 655, '13:00'), 'Clubhouse multipurpose hall',
    'default', 14, 16, 25, 3, 'gm-agm-previous', admin_id, private.demo_v2_at(p_day, 680, '11:00'), admin_id,
    private.demo_v2_at(p_day, 671, '10:00'), private.demo_v2_at(p_day, 671, '10:00'))
  RETURNING id INTO v_agm_old;
  INSERT INTO public.meeting_agenda_items (society_id, meeting_id, position, title, duration_minutes) VALUES
    (sid, v_agm_old, 1, 'Adoption of audited accounts', 20),
    (sid, v_agm_old, 2, 'Budget for the year', 30),
    (sid, v_agm_old, 3, 'Appointment of returning officer for the next election', 15);
  UPDATE public.meetings SET status = 'held', held_at = private.demo_v2_at(p_day, 655, '13:10'), held_by = admin_id, version = 4
  WHERE society_id = sid AND id = v_agm_old;
  INSERT INTO public.meeting_resolutions (society_id, meeting_id, position, title, outcome, votes_for, votes_against,
    votes_abstain, version, created_by, created_at, updated_by, updated_at) VALUES
    (sid, v_agm_old, 1, 'Adopt the audited accounts', 'passed', 38, 2, 5, 2, admin_id, private.demo_v2_at(p_day, 655, '11:00'), admin_id, private.demo_v2_at(p_day, 655, '12:50')),
    (sid, v_agm_old, 2, 'Hold the next committee election online through Homeish', 'passed', 40, 4, 1, 2, admin_id, private.demo_v2_at(p_day, 655, '11:30'), admin_id, private.demo_v2_at(p_day, 655, '12:50'));
  INSERT INTO public.meeting_minutes (society_id, meeting_id, body, status, version, drafted_by, created_at,
    updated_by, updated_at, published_by, published_at, document_id)
  VALUES (sid, v_agm_old, 'Annual General Meeting held with 45 flats present. Accounts adopted. The general body agreed to conduct the next committee election online, with an independent returning officer.',
    'published', 2, admin_id, private.demo_v2_at(p_day, 653, '20:00'), admin_id, private.demo_v2_at(p_day, 641, '10:00'),
    admin_id, private.demo_v2_at(p_day, 641, '10:00'), (p_ids ->> 'agm_minutes_old')::uuid);
  PERFORM private.demo_v2_audit(sid, admin_id, 'admin', 'meeting.create', 'meeting', v_agm_old::text,
    private.demo_v2_at(p_day, 680, '11:00'), '{"meetingType": "agm", "inviteeScope": "default"}'::jsonb);
  PERFORM private.demo_v2_audit(sid, admin_id, 'admin', 'meeting.mark_held', 'meeting', v_agm_old::text,
    private.demo_v2_at(p_day, 655, '13:10'), '{"status": "held"}'::jsonb);
  PERFORM private.demo_v2_audit(sid, admin_id, 'admin', 'meeting.minutes.publish', 'meeting', v_agm_old::text,
    private.demo_v2_at(p_day, 641, '10:00'), '{"version": 2}'::jsonb);
  ids := ids || pg_catalog.jsonb_build_object('agm_old', v_agm_old);

  -- Monthly managing committee meetings over the last six months.
  FOR v_k IN 1..6 LOOP
    v_days := 30 * v_k - 3;
    v_month := pg_catalog.to_char(p_day - v_days, 'FMMonth YYYY');
    INSERT INTO public.meetings (society_id, meeting_type, status, title, description, starts_at, ends_at, venue, online_url,
      invitee_scope, notice_required_days, notice_given_days, quorum_percent, version, client_request_id,
      created_by, created_at, updated_by, updated_at, scheduled_at)
    VALUES (sid, 'committee', 'scheduled', 'Managing committee meeting: ' || v_month, NULL,
      private.demo_v2_at(p_day, v_days, '20:00'), private.demo_v2_at(p_day, v_days, '21:30'), 'Society office, Aster ground floor',
      CASE WHEN v_k % 2 = 0 THEN 'https://meet.google.com/gmr-comm-ttee' END,
      'default', 3, 5, 51, 2, 'gm-mc-' || v_k, sec_id, private.demo_v2_at(p_day, v_days + 6, '19:00'), sec_id,
      private.demo_v2_at(p_day, v_days + 5, '09:00'), private.demo_v2_at(p_day, v_days + 5, '09:00'))
    RETURNING id INTO v_m;
    INSERT INTO public.meeting_agenda_items (society_id, meeting_id, position, title, description, duration_minutes) VALUES
      (sid, v_m, 1, 'Confirmation of previous minutes', NULL, 5),
      (sid, v_m, 2, 'Action items review', NULL, 15),
      (sid, v_m, 3, 'Accounts and collections', 'Dues above 90 days and payments above Rs 25,000.', 20),
      (sid, v_m, 4, (ARRAY['STP motor replacement quote', 'Lift modernisation bids', 'Security agency renewal',
        'Diwali celebration budget', 'Monsoon readiness: drains and terrace', 'Pest control contract'])[v_k], NULL, 25);
    INSERT INTO public.meeting_invited_members (society_id, meeting_id, membership_id, member_name)
    SELECT sid, v_m, (c ->> 'membershipId')::uuid, c ->> 'name' FROM pg_catalog.jsonb_array_elements(p_ctx -> 'committee') AS c
    UNION ALL SELECT sid, v_m, admin_mem, admin_name;
    IF v_k > 1 OR v_days > 0 THEN
      UPDATE public.meetings SET status = 'held', held_at = private.demo_v2_at(p_day, v_days, '21:40'), held_by = sec_id, version = 3
      WHERE society_id = sid AND id = v_m;
      INSERT INTO public.meeting_attendance (society_id, meeting_id, membership_id, mode, recorded_by, recorded_at)
      SELECT sid, v_m, (c ->> 'membershipId')::uuid, CASE WHEN v_k % 2 = 0 AND c ->> 'seat' = 'committee-3' THEN 'online' ELSE 'in_person' END,
        sec_id, private.demo_v2_at(p_day, v_days, '20:05')
      FROM pg_catalog.jsonb_array_elements(p_ctx -> 'committee') AS c
      WHERE NOT (v_k = 4 AND c ->> 'seat' = 'committee-2')
      UNION ALL SELECT sid, v_m, admin_mem, 'in_person', sec_id, private.demo_v2_at(p_day, v_days, '20:05');
      INSERT INTO public.meeting_resolutions (society_id, meeting_id, position, title, outcome, votes_for, votes_against,
        votes_abstain, version, created_by, created_at, updated_by, updated_at)
      VALUES (sid, v_m, 1, (ARRAY['Approve STP motor replacement by AquaPure Water Solutions',
        'Shortlist Sri Sai Lift Services and Skyrise Elevator Works', 'Renew ShieldGuard Security Services for one year',
        'Approve Diwali budget of Rs 1.2 lakh', 'Approve drain desilting before the monsoon', 'Change pest control vendor'])[v_k],
        CASE WHEN v_k = 6 THEN 'deferred' ELSE 'passed' END, CASE WHEN v_k = 6 THEN NULL ELSE 4 END,
        CASE WHEN v_k = 6 THEN NULL ELSE 0 END, NULL, 2, sec_id, private.demo_v2_at(p_day, v_days, '20:45'), sec_id,
        private.demo_v2_at(p_day, v_days, '21:20'));
      INSERT INTO public.meeting_minutes (society_id, meeting_id, body, status, version, drafted_by, created_at,
        updated_by, updated_at, published_by, published_at)
      VALUES (sid, v_m, 'Managing committee meeting held at the society office. Previous minutes confirmed. '
        || 'The Treasurer reported collections and dues above 90 days. '
        || (ARRAY['The STP motor replacement quote from AquaPure Water Solutions was approved.',
          'Two lift modernisation bidders were shortlisted for the general body poll.',
          'ShieldGuard Security Services was renewed for one year at the same rate.',
          'A Diwali celebration budget of Rs 1.2 lakh was approved.',
          'Drain desilting and terrace checks were approved before the monsoon.',
          'The pest control vendor change was deferred for one more quote.'])[v_k],
        CASE WHEN v_k = 1 THEN 'draft' ELSE 'published' END, CASE WHEN v_k = 1 THEN 1 ELSE 2 END, sec_id,
        private.demo_v2_at(p_day, v_days - 1, '21:00'), sec_id, private.demo_v2_at(p_day, v_days - 2, '10:00'),
        CASE WHEN v_k = 1 THEN NULL ELSE sec_id END,
        CASE WHEN v_k = 1 THEN NULL ELSE private.demo_v2_at(p_day, v_days - 2, '10:00') END);
      INSERT INTO public.meeting_action_items (society_id, meeting_id, title, owner_membership_id, owner_name, due_on, status,
        completed_at, completed_by, version, created_by, created_at, updated_by, updated_at)
      VALUES (sid, v_m, (ARRAY['Raise purchase order for STP motor', 'Prepare the lift poll notice',
        'Sign the security renewal letter', 'Book the Diwali decorator', 'Get the drain desilting done', 'Collect a third pest control quote'])[v_k],
        CASE WHEN v_k % 2 = 0 THEN (tres ->> 'membershipId')::uuid ELSE admin_mem END,
        CASE WHEN v_k % 2 = 0 THEN tres ->> 'name' ELSE admin_name END,
        p_day - v_days + 14, CASE WHEN v_k > 2 THEN 'done' ELSE 'open' END,
        CASE WHEN v_k > 2 THEN private.demo_v2_at(p_day, v_days - 10, '17:00') END,
        CASE WHEN v_k > 2 THEN sec_id END, CASE WHEN v_k > 2 THEN 2 ELSE 1 END,
        sec_id, private.demo_v2_at(p_day, v_days, '21:30'), sec_id,
        private.demo_v2_at(p_day, CASE WHEN v_k > 2 THEN v_days - 10 ELSE v_days END, '21:30'));
      PERFORM private.demo_v2_audit(sid, sec_id, 'committee', 'meeting.mark_held', 'meeting', v_m::text,
        private.demo_v2_at(p_day, v_days, '21:40'), '{"status": "held"}'::jsonb);
      IF v_k > 1 THEN
        PERFORM private.demo_v2_audit(sid, sec_id, 'committee', 'meeting.minutes.publish', 'meeting', v_m::text,
          private.demo_v2_at(p_day, v_days - 2, '10:00'), '{"version": 2}'::jsonb);
      ELSE
        PERFORM private.demo_v2_audit(sid, sec_id, 'committee', 'meeting.minutes.save', 'meeting', v_m::text,
          private.demo_v2_at(p_day, v_days - 1, '21:00'), '{"version": 1}'::jsonb);
      END IF;
    END IF;
    PERFORM private.demo_v2_audit(sid, sec_id, 'committee', 'meeting.create', 'meeting', v_m::text,
      private.demo_v2_at(p_day, v_days + 6, '19:00'), '{"meetingType": "committee", "inviteeScope": "default"}'::jsonb);
    PERFORM private.demo_v2_audit(sid, sec_id, 'committee', 'meeting.schedule', 'meeting', v_m::text,
      private.demo_v2_at(p_day, v_days + 5, '09:00'), '{"notice": {"requiredDays": 3, "givenDays": 5, "short": false}}'::jsonb);
  END LOOP;

  -- SGM cancelled before it was held.
  INSERT INTO public.meetings (society_id, meeting_type, status, title, description, starts_at, ends_at, venue,
    invitee_scope, notice_required_days, notice_given_days, quorum_percent, version, client_request_id,
    created_by, created_at, updated_by, updated_at, scheduled_at, cancelled_at, cancelled_by, cancellation_reason)
  VALUES (sid, 'sgm', 'scheduled', 'Special General Meeting: lift modernisation',
    'To approve the lift modernisation contract for Towers A and B.',
    private.demo_v2_at(p_day, 70, '11:00'), private.demo_v2_at(p_day, 70, '13:00'), 'Clubhouse multipurpose hall',
    'default', 7, 9, 25, 2, 'gm-sgm-lift-first', admin_id, private.demo_v2_at(p_day, 80, '10:00'), admin_id,
    private.demo_v2_at(p_day, 79, '10:00'), private.demo_v2_at(p_day, 79, '10:00'), NULL, NULL, NULL)
  RETURNING id INTO v_sgm_cancel;
  INSERT INTO public.meeting_agenda_items (society_id, meeting_id, position, title, duration_minutes) VALUES
    (sid, v_sgm_cancel, 1, 'Lift modernisation contract', 60);
  UPDATE public.meetings SET status = 'cancelled', cancelled_at = private.demo_v2_at(p_day, 74, '18:00'),
    cancelled_by = admin_id, version = 3,
    cancellation_reason = 'Replaced by an online poll of all flats so that owners living abroad can vote.'
  WHERE society_id = sid AND id = v_sgm_cancel;
  PERFORM private.demo_v2_audit(sid, admin_id, 'admin', 'meeting.create', 'meeting', v_sgm_cancel::text,
    private.demo_v2_at(p_day, 80, '10:00'), '{"meetingType": "sgm", "inviteeScope": "default"}'::jsonb);
  PERFORM private.demo_v2_audit(sid, admin_id, 'admin', 'meeting.schedule', 'meeting', v_sgm_cancel::text,
    private.demo_v2_at(p_day, 79, '10:00'), '{"notice": {"requiredDays": 7, "givenDays": 9, "short": false}}'::jsonb);
  PERFORM private.demo_v2_audit(sid, admin_id, 'admin', 'meeting.cancel', 'meeting', v_sgm_cancel::text,
    private.demo_v2_at(p_day, 74, '18:00'), '{"status": "cancelled"}'::jsonb, NULL,
    'Replaced by an online poll of all flats so that owners living abroad can vote.');

  -- Upcoming meetings: a general body meeting with all flats and a committee meeting with a special invitee.
  INSERT INTO public.meetings (society_id, meeting_type, status, title, description, starts_at, ends_at, venue, online_url,
    invitee_scope, notice_required_days, notice_given_days, quorum_percent, version, client_request_id,
    created_by, created_at, updated_by, updated_at, scheduled_at)
  VALUES (sid, 'sgm', 'scheduled', 'Special General Meeting: rooftop solar and EV charging',
    'To decide on the deferred rooftop solar proposal and the EV charger poll outcome.',
    private.demo_v2_at(p_day, -18, '11:00'), private.demo_v2_at(p_day, -18, '13:00'), 'Clubhouse multipurpose hall',
    'https://meet.google.com/gmr-sgm-solar', 'default', 7, 12, 25, 2, 'gm-sgm-solar', admin_id,
    private.demo_v2_at(p_day, 7, '10:00'), admin_id, private.demo_v2_at(p_day, 6, '10:00'), private.demo_v2_at(p_day, 6, '10:00'))
  RETURNING id INTO v_sgm;
  INSERT INTO public.meeting_agenda_items (society_id, meeting_id, position, title, description, duration_minutes) VALUES
    (sid, v_sgm, 1, 'Rooftop solar: three quotes compared', 'Quotes for a 40 kW system on the Banyan terrace.', 45),
    (sid, v_sgm, 2, 'EV charging in basement B2', 'Outcome of the residents'' poll.', 30),
    (sid, v_sgm, 3, 'Open house', NULL, 30);
  INSERT INTO public.meeting_invited_units (society_id, meeting_id, unit_id, unit_label)
  SELECT sid, v_sgm, (unit ->> 'id')::uuid, unit ->> 'number'
  FROM pg_catalog.jsonb_array_elements(p_ctx -> 'units') AS unit WHERE unit ->> 'occupancy' <> 'vacant';
  PERFORM private.demo_v2_audit(sid, admin_id, 'admin', 'meeting.create', 'meeting', v_sgm::text,
    private.demo_v2_at(p_day, 7, '10:00'), '{"meetingType": "sgm", "inviteeScope": "default"}'::jsonb);
  PERFORM private.demo_v2_audit(sid, admin_id, 'admin', 'meeting.schedule', 'meeting', v_sgm::text,
    private.demo_v2_at(p_day, 6, '10:00'), '{"notice": {"requiredDays": 7, "givenDays": 12, "short": false}}'::jsonb);

  INSERT INTO public.meetings (society_id, meeting_type, status, title, description, starts_at, ends_at, venue,
    invitee_scope, notice_required_days, notice_given_days, quorum_percent, version, client_request_id,
    created_by, created_at, updated_by, updated_at, scheduled_at)
  VALUES (sid, 'committee', 'scheduled', 'Managing committee meeting: ' || pg_catalog.to_char(p_day + 10, 'FMMonth YYYY'),
    'Residents'' welfare sub-group joins for the pet policy item.',
    private.demo_v2_at(p_day, -10, '20:00'), private.demo_v2_at(p_day, -10, '21:30'), 'Society office, Aster ground floor',
    'custom', 3, 6, 51, 2, 'gm-mc-next', sec_id, private.demo_v2_at(p_day, 5, '19:00'), sec_id,
    private.demo_v2_at(p_day, 4, '09:00'), private.demo_v2_at(p_day, 4, '09:00'))
  RETURNING id INTO v_next;
  INSERT INTO public.meeting_agenda_items (society_id, meeting_id, position, title, duration_minutes) VALUES
    (sid, v_next, 1, 'Confirmation of previous minutes', 5),
    (sid, v_next, 2, 'Pet policy on the clubhouse lawn', 20),
    (sid, v_next, 3, 'Lift modernisation work order', 25);
  INSERT INTO public.meeting_invitee_selections (society_id, meeting_id, membership_id)
  SELECT sid, v_next, (c ->> 'membershipId')::uuid FROM pg_catalog.jsonb_array_elements(p_ctx -> 'committee') AS c
  UNION ALL SELECT sid, v_next, admin_mem;
  INSERT INTO public.meeting_invitee_selections (society_id, meeting_id, unit_id)
  SELECT sid, v_next, (p_ctx -> 'residentOwner' ->> 'unitId')::uuid WHERE p_ctx -> 'residentOwner' ->> 'unitId' IS NOT NULL;
  INSERT INTO public.meeting_invited_members (society_id, meeting_id, membership_id, member_name)
  SELECT sid, v_next, (c ->> 'membershipId')::uuid, c ->> 'name' FROM pg_catalog.jsonb_array_elements(p_ctx -> 'committee') AS c
  UNION ALL SELECT sid, v_next, admin_mem, admin_name;
  INSERT INTO public.meeting_invited_units (society_id, meeting_id, unit_id, unit_label)
  SELECT sid, v_next, (p_ctx -> 'residentOwner' ->> 'unitId')::uuid, p_ctx -> 'residentOwner' ->> 'unitNumber'
  WHERE p_ctx -> 'residentOwner' ->> 'unitId' IS NOT NULL AND p_ctx -> 'residentOwner' ->> 'unitNumber' IS NOT NULL;
  PERFORM private.demo_v2_audit(sid, sec_id, 'committee', 'meeting.create', 'meeting', v_next::text,
    private.demo_v2_at(p_day, 5, '19:00'), '{"meetingType": "committee", "inviteeScope": "custom"}'::jsonb);
  PERFORM private.demo_v2_audit(sid, sec_id, 'committee', 'meeting.schedule', 'meeting', v_next::text,
    private.demo_v2_at(p_day, 4, '09:00'), '{"notice": {"requiredDays": 3, "givenDays": 6, "short": false}}'::jsonb);

  INSERT INTO public.meetings (society_id, meeting_type, status, title, description, starts_at, ends_at, venue,
    invitee_scope, version, client_request_id, created_by, created_at, updated_by, updated_at)
  VALUES (sid, 'agm', 'draft', 'Annual General Meeting ' || EXTRACT(YEAR FROM p_day + 75)::text,
    'Draft agenda; date to be confirmed after the audit.', private.demo_v2_at(p_day, -75, '10:30'),
    private.demo_v2_at(p_day, -75, '13:30'), 'Clubhouse multipurpose hall', 'default', 1, 'gm-agm-next',
    admin_id, private.demo_v2_at(p_day, 2, '16:00'), admin_id, private.demo_v2_at(p_day, 2, '16:00'))
  RETURNING id INTO v_draft;
  INSERT INTO public.meeting_agenda_items (society_id, meeting_id, position, title, duration_minutes) VALUES
    (sid, v_draft, 1, 'Adoption of audited accounts', 25),
    (sid, v_draft, 2, 'Budget and maintenance charges', 35);
  PERFORM private.demo_v2_audit(sid, admin_id, 'admin', 'meeting.create', 'meeting', v_draft::text,
    private.demo_v2_at(p_day, 2, '16:00'), '{"meetingType": "agm", "inviteeScope": "default"}'::jsonb);

  RETURN ids;
END;
$$;
REVOKE ALL ON FUNCTION private.demo_v2_governance_meetings(jsonb, date, jsonb)
  FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION private.demo_v2_governance_record(
  p_society uuid, p_actor uuid, p_kind text, p_title text, p_state text, p_created timestamptz,
  p_verified timestamptz, p_key text, p_resolution uuid
)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_id uuid;
  v_res public.meeting_resolutions;
  v_meeting_title text;
  v_kinds text[] := '{}';
BEGIN
  IF p_resolution IS NOT NULL THEN
    SELECT * INTO v_res FROM public.meeting_resolutions WHERE society_id = p_society AND id = p_resolution;
    v_kinds := ARRAY['meeting_resolution'];
  END IF;
  INSERT INTO public.document_governance_records (society_id, kind, title, state, source_resolution_id, source_kind,
    source_version, source_outcome, source_snapshot, version, client_request_id, created_at, created_by, updated_at, updated_by)
  VALUES (p_society, p_kind, p_title, 'draft', v_res.id, CASE WHEN v_res.id IS NOT NULL THEN 'meeting_resolution' END,
    v_res.version, v_res.outcome,
    CASE WHEN v_res.id IS NULL THEN '{}'::jsonb ELSE pg_catalog.jsonb_build_object('kind', 'meeting_resolution',
      'resolutionId', v_res.id, 'meetingId', v_res.meeting_id, 'title', v_res.title, 'version', v_res.version,
      'outcome', v_res.outcome) END,
    1, pg_catalog.md5(p_society::text || p_key)::uuid, p_created, p_actor, p_created, p_actor)
  RETURNING id INTO v_id;
  RETURN v_id;
END;
$$;
REVOKE ALL ON FUNCTION private.demo_v2_governance_record(uuid, uuid, text, text, text, timestamptz, timestamptz, text, uuid)
  FROM PUBLIC, anon, authenticated, service_role;

-- Writes the create revision (and a verify or review-flag revision) after detail rows exist.
CREATE FUNCTION private.demo_v2_governance_record_finish(
  p_society uuid, p_record uuid, p_actor uuid, p_state text, p_created timestamptz, p_changed timestamptz, p_reason text
)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_rec public.document_governance_records;
  v_kinds text[];
BEGIN
  SELECT * INTO v_rec FROM public.document_governance_records WHERE society_id = p_society AND id = p_record;
  v_kinds := CASE WHEN v_rec.source_kind IS NULL THEN '{}'::text[] ELSE ARRAY[v_rec.source_kind] END;
  INSERT INTO public.document_governance_revisions (society_id, record_id, action, previous_values, changed_fields,
    source_kinds_before, source_kinds_after, reason, request_id, created_at, created_by)
  VALUES (p_society, p_record, 'create', '{}'::jsonb, '{}', '{}', v_kinds, NULL, 'demo-seed', p_created, p_actor);
  PERFORM private.demo_v2_audit(p_society, p_actor, 'admin', 'document.governance_create', 'document_governance_record',
    p_record::text, p_created, pg_catalog.jsonb_build_object('kind', v_rec.kind, 'state', 'draft', 'changedFields', '[]'::jsonb));
  IF p_state <> 'draft' THEN
    INSERT INTO public.document_governance_revisions (society_id, record_id, action, previous_values, changed_fields,
      source_kinds_before, source_kinds_after, reason, request_id, created_at, created_by)
    VALUES (p_society, p_record, CASE WHEN p_state = 'verified' THEN 'verify' ELSE 'update' END,
      private.document_governance_snapshot(p_society, p_record), ARRAY['state'], v_kinds, v_kinds, p_reason,
      'demo-seed', p_changed, p_actor);
    UPDATE public.document_governance_records SET state = p_state, version = 2, updated_at = p_changed
    WHERE society_id = p_society AND id = p_record;
    PERFORM private.demo_v2_audit(p_society, p_actor, 'admin',
      CASE WHEN p_state = 'verified' THEN 'document.governance_verify' ELSE 'document.governance_update' END,
      'document_governance_record', p_record::text, p_changed,
      pg_catalog.jsonb_build_object('kind', v_rec.kind, 'state', p_state, 'changedFields', '["state"]'::jsonb), NULL, p_reason);
  END IF;
END;
$$;
REVOKE ALL ON FUNCTION private.demo_v2_governance_record_finish(uuid, uuid, uuid, text, timestamptz, timestamptz, text)
  FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION private.demo_v2_governance_records(p_ctx jsonb, p_day date, p_ids jsonb)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  sid uuid := (p_ctx ->> 'societyId')::uuid;
  admin_id uuid := (p_ctx -> 'admin' ->> 'userId')::uuid;
  admin_name text := p_ctx -> 'admin' ->> 'name';
  sec jsonb := p_ctx -> 'committee' -> 0;
  tres jsonb := p_ctx -> 'committee' -> 2;
  v_r uuid;
  v_case uuid;
  v_after jsonb;
BEGIN
  -- Validities: current, expiring soon, expired, perpetual and unknown.
  v_r := private.demo_v2_governance_record(sid, admin_id, 'validity', 'Building insurance policy',
    'verified', private.demo_v2_at(p_day, 69, '10:00'), NULL, 'gov-validity-insurance', NULL);
  INSERT INTO public.document_validities (society_id, record_id, issuing_authority, reference, issue_date, expiry_kind, expiry_date)
  VALUES (sid, v_r, 'The New India Assurance Co. Ltd, Koramangala branch', 'Policy 67020011240100000318', p_day - 72, 'dated', p_day + 293);
  PERFORM private.demo_v2_governance_record_finish(sid, v_r, admin_id, 'verified', private.demo_v2_at(p_day, 69, '10:00'),
    private.demo_v2_at(p_day, 68, '11:00'), 'Checked against the original policy schedule.');

  v_r := private.demo_v2_governance_record(sid, admin_id, 'validity', 'Fire NOC renewal',
    'verified', private.demo_v2_at(p_day, 339, '16:30'), NULL, 'gov-validity-fire-noc', NULL);
  INSERT INTO public.document_validities (society_id, record_id, issuing_authority, reference, issue_date, expiry_kind,
    expiry_date, reminder_cycle_date, reminder_last_milestone)
  VALUES (sid, v_r, 'Karnataka State Fire and Emergency Services', 'KSFES/BLR/RNW/0418', p_day - 345, 'dated', p_day + 20,
    p_day + 20, 30);
  PERFORM private.demo_v2_governance_record_finish(sid, v_r, admin_id, 'verified', private.demo_v2_at(p_day, 339, '16:30'),
    private.demo_v2_at(p_day, 338, '10:00'), 'Certificate number matches the fire department portal.');

  v_r := private.demo_v2_governance_record(sid, admin_id, 'validity', 'Lift operating licences',
    'needs_review', private.demo_v2_at(p_day, 379, '11:30'), NULL, 'gov-validity-lift', NULL);
  INSERT INTO public.document_validities (society_id, record_id, issuing_authority, reference, issue_date, expiry_kind,
    expiry_date, reminder_cycle_date, reminder_last_milestone)
  VALUES (sid, v_r, 'Department of Electrical Inspectorate, Karnataka', 'EI/LFT/2024/1187-1192', p_day - 385, 'dated', p_day - 20,
    p_day - 20, 0);
  PERFORM private.demo_v2_governance_record_finish(sid, v_r, admin_id, 'needs_review', private.demo_v2_at(p_day, 379, '11:30'),
    private.demo_v2_at(p_day, 19, '10:00'), 'Licences have expired; renewal inspection by Sri Sai Lift Services is pending.');

  v_r := private.demo_v2_governance_record(sid, admin_id, 'validity', 'Association registration certificate',
    'verified', private.demo_v2_at(p_day, 755, '10:00'), NULL, 'gov-validity-registration', NULL);
  INSERT INTO public.document_validities (society_id, record_id, issuing_authority, reference, issue_date, expiry_kind)
  VALUES (sid, v_r, 'Registrar of Societies, Bengaluru Urban', 'BNG-U/SOR/1142/2016-17', DATE '2016-11-08', 'perpetual');
  PERFORM private.demo_v2_governance_record_finish(sid, v_r, admin_id, 'verified', private.demo_v2_at(p_day, 755, '10:00'),
    private.demo_v2_at(p_day, 754, '10:00'), 'Original certificate seen at the society office.');

  v_r := private.demo_v2_governance_record(sid, admin_id, 'validity', 'STP consent to operate',
    'draft', private.demo_v2_at(p_day, 12, '15:00'), NULL, 'gov-validity-stp', NULL);
  INSERT INTO public.document_validities (society_id, record_id, issuing_authority, expiry_kind)
  VALUES (sid, v_r, 'Karnataka State Pollution Control Board', 'unknown');
  PERFORM private.demo_v2_governance_record_finish(sid, v_r, admin_id, 'draft', private.demo_v2_at(p_day, 12, '15:00'), NULL, NULL);

  -- Register index covering each maintenance state.
  v_r := private.demo_v2_governance_record(sid, admin_id, 'register', 'Register of members',
    'verified', private.demo_v2_at(p_day, 600, '11:00'), NULL, 'gov-register-members', NULL);
  INSERT INTO public.document_register_indexes VALUES (sid, v_r, 'Register of members', 'Statutory register',
    'Required by the bye-laws, clause 9', 'maintained', 'Clause 9', 'Bound register and Homeish directory',
    'Society office, steel cupboard 1', sec ->> 'name', p_day + 90);
  PERFORM private.demo_v2_governance_record_finish(sid, v_r, admin_id, 'verified', private.demo_v2_at(p_day, 600, '11:00'),
    private.demo_v2_at(p_day, 598, '11:00'), 'Entries match the share certificates issued.');
  v_r := private.demo_v2_governance_record(sid, admin_id, 'register', 'Minutes books',
    'verified', private.demo_v2_at(p_day, 590, '11:00'), NULL, 'gov-register-minutes', NULL);
  INSERT INTO public.document_register_indexes VALUES (sid, v_r, 'Minutes books (general body and committee)', 'Statutory register',
    'Required by the bye-laws, clause 31', 'maintained', 'Clause 31', 'Signed paper books and PDFs in Documents',
    'Society office, steel cupboard 1', sec ->> 'name', p_day + 60);
  PERFORM private.demo_v2_governance_record_finish(sid, v_r, admin_id, 'verified', private.demo_v2_at(p_day, 590, '11:00'),
    private.demo_v2_at(p_day, 589, '11:00'), 'All minutes since handover are signed and filed.');
  v_r := private.demo_v2_governance_record(sid, admin_id, 'register', 'Cash book and bank reconciliation',
    'needs_review', private.demo_v2_at(p_day, 400, '11:00'), NULL, 'gov-register-cash', NULL);
  INSERT INTO public.document_register_indexes VALUES (sid, v_r, 'Cash book', 'Accounts register',
    'Kept for the statutory audit', 'needs_review', NULL, 'Tally export and petty cash book',
    'Accounts cupboard', tres ->> 'name', p_day - 10);
  PERFORM private.demo_v2_governance_record_finish(sid, v_r, admin_id, 'needs_review', private.demo_v2_at(p_day, 400, '11:00'),
    private.demo_v2_at(p_day, 30, '11:00'), 'Auditor asked for the petty cash book to be reconciled monthly.');
  v_r := private.demo_v2_governance_record(sid, admin_id, 'register', 'Asset register',
    'draft', private.demo_v2_at(p_day, 25, '11:00'), NULL, 'gov-register-assets', NULL);
  INSERT INTO public.document_register_indexes (society_id, record_id, register_name, register_type, maintenance_state, custodian)
  VALUES (sid, v_r, 'Asset register', 'Accounts register', 'not_started', admin_name);
  PERFORM private.demo_v2_governance_record_finish(sid, v_r, admin_id, 'draft', private.demo_v2_at(p_day, 25, '11:00'), NULL, NULL);
  v_r := private.demo_v2_governance_record(sid, admin_id, 'register', 'Register of mortgages',
    'verified', private.demo_v2_at(p_day, 580, '11:00'), NULL, 'gov-register-mortgages', NULL);
  INSERT INTO public.document_register_indexes (society_id, record_id, register_name, register_type, applicability_basis,
    maintenance_state, custodian)
  VALUES (sid, v_r, 'Register of mortgages and charges', 'Statutory register',
    'The association holds no land title, so this register does not apply.', 'not_applicable', sec ->> 'name');
  PERFORM private.demo_v2_governance_record_finish(sid, v_r, admin_id, 'verified', private.demo_v2_at(p_day, 580, '11:00'),
    private.demo_v2_at(p_day, 579, '11:00'), 'Confirmed with the society''s lawyer.');

  -- Bye-law amendment progress.
  IF p_ids ->> 'resolution_parking' IS NOT NULL THEN
    v_r := private.demo_v2_governance_record(sid, admin_id, 'amendment', 'Bye-law clause 14: parking allotment by annual draw',
      'verified', private.demo_v2_at(p_day, 285, '11:00'), NULL, 'gov-amend-parking-meeting', (p_ids ->> 'resolution_parking')::uuid);
    INSERT INTO public.document_amendment_milestones VALUES (sid, v_r, 'meeting', p_day - 290,
      'Passed at the AGM with 36 votes for and 9 against.', false);
    PERFORM private.demo_v2_governance_record_finish(sid, v_r, admin_id, 'verified', private.demo_v2_at(p_day, 285, '11:00'),
      private.demo_v2_at(p_day, 270, '11:00'), 'Resolution text matches the published minutes.');
  END IF;
  v_r := private.demo_v2_governance_record(sid, admin_id, 'amendment', 'Bye-law clause 14: filing with the registrar',
    'draft', private.demo_v2_at(p_day, 15, '11:00'), NULL, 'gov-amend-parking-filing', NULL);
  INSERT INTO public.document_amendment_milestones (society_id, record_id, milestone_type, note)
  VALUES (sid, v_r, 'filing', 'Form and certified resolution copy being prepared.');
  PERFORM private.demo_v2_governance_record_finish(sid, v_r, admin_id, 'draft', private.demo_v2_at(p_day, 15, '11:00'), NULL, NULL);
  v_r := private.demo_v2_governance_record(sid, admin_id, 'amendment', 'Bye-law clause 31: online voting (earlier amendment)',
    'needs_review', private.demo_v2_at(p_day, 630, '11:00'), NULL, 'gov-amend-online-voting', NULL);
  INSERT INTO public.document_amendment_milestones VALUES (sid, v_r, 'registrar_approval', p_day - 610,
    'Approval letter copy is missing from the file; only the acknowledgement is available.', true);
  PERFORM private.demo_v2_governance_record_finish(sid, v_r, admin_id, 'needs_review', private.demo_v2_at(p_day, 630, '11:00'),
    private.demo_v2_at(p_day, 100, '11:00'), 'Approval letter copy not found during the records check.');

  -- House rules (publication remains locked in the app, so none are published).
  v_r := private.demo_v2_governance_record(sid, admin_id, 'house_rule', 'Quiet hours and renovation timings',
    'verified', private.demo_v2_at(p_day, 268, '11:00'), NULL, 'gov-house-quiet', NULL);
  INSERT INTO public.document_house_rules (society_id, record_id, rule_text, approval_date, effective_date, publication_state)
  VALUES (sid, v_r, 'Quiet hours are 10 pm to 6 am. Renovation work with drilling or hammering is allowed 9 am to 1 pm and 3 pm to 6 pm on weekdays only.',
    p_day - 290, p_day - 260, 'draft');
  PERFORM private.demo_v2_governance_record_finish(sid, v_r, admin_id, 'verified', private.demo_v2_at(p_day, 268, '11:00'),
    private.demo_v2_at(p_day, 266, '11:00'), 'Matches the house rules adopted at the AGM.');
  v_r := private.demo_v2_governance_record(sid, admin_id, 'house_rule', 'Pets in passenger lifts',
    'draft', private.demo_v2_at(p_day, 289, '11:00'), NULL, 'gov-house-pets', NULL);
  INSERT INTO public.document_house_rules (society_id, record_id, rule_text, publication_state)
  VALUES (sid, v_r, 'Pets may use passenger lifts B and C when on a leash.', 'withdrawn');
  PERFORM private.demo_v2_governance_record_finish(sid, v_r, admin_id, 'draft', private.demo_v2_at(p_day, 289, '11:00'), NULL, NULL);
  v_r := private.demo_v2_governance_record(sid, admin_id, 'house_rule', 'Move-in and move-out timings (earlier)',
    'verified', private.demo_v2_at(p_day, 700, '11:00'), NULL, 'gov-house-move-old', NULL);
  INSERT INTO public.document_house_rules (society_id, record_id, rule_text, approval_date, effective_date, publication_state)
  VALUES (sid, v_r, 'Moves are allowed 8 am to 8 pm on all days with a Rs 2,000 refundable deposit.', p_day - 720, p_day - 700, 'superseded');
  PERFORM private.demo_v2_governance_record_finish(sid, v_r, admin_id, 'verified', private.demo_v2_at(p_day, 700, '11:00'),
    private.demo_v2_at(p_day, 699, '11:00'), 'Matches the earlier house rules booklet.');

  -- Official cases with authorities.
  INSERT INTO public.document_official_case_settings (society_id, reminders_enabled, updated_at, updated_by)
  VALUES (sid, true, private.demo_v2_at(p_day, 480, '10:00'), admin_id);
  PERFORM private.demo_v2_audit(sid, admin_id, 'admin', 'official_case.reminders.update', 'official_case_settings',
    sid::text, private.demo_v2_at(p_day, 480, '10:00'), '{"enabled": true}'::jsonb);

  INSERT INTO public.document_official_cases (society_id, authority, reference, subject, relevant_period, received_on, filed_on,
    filing_mode, filing_acknowledgement, reply_due_on, status, reviewer_membership_id, note, version, reminder_30_sent_on,
    created_at, created_by, updated_at, updated_by, client_request_id)
  VALUES (sid, 'BBMP Revenue Department, Bommanahalli zone', 'BBMP/RV/BMH/2026/7731',
    'Revised property tax assessment for the clubhouse and amenity block', 'Assessment years 2024-25 to 2026-27',
    p_day - 40, p_day - 26, 'Online objection on the BBMP portal', 'Objection acknowledgement OBJ-55214', p_day + 12, 'open',
    (tres ->> 'membershipId')::uuid, 'Objection filed with the original occupancy certificate and the amenity area plan.', 2,
    p_day - 18, private.demo_v2_at(p_day, 39, '12:00'), admin_id, private.demo_v2_at(p_day, 26, '17:00'), admin_id,
    pg_catalog.md5(sid::text || 'case-bbmp')::uuid)
  RETURNING id INTO v_case;
  SELECT to_jsonb(c) - 'client_request_id' INTO v_after FROM public.document_official_cases AS c WHERE c.id = v_case;
  INSERT INTO public.document_official_case_revisions (society_id, case_id, revision, before, after, reason, created_at, created_by, request_id) VALUES
    (sid, v_case, 1, NULL, v_after || '{"version": 1, "filed_on": null, "filing_mode": null, "filing_acknowledgement": null}'::jsonb,
      'Notice received by registered post.', private.demo_v2_at(p_day, 39, '12:00'), admin_id, 'demo-seed'),
    (sid, v_case, 2, v_after || '{"version": 1, "filed_on": null, "filing_mode": null, "filing_acknowledgement": null}'::jsonb, v_after,
      'Objection filed online.', private.demo_v2_at(p_day, 26, '17:00'), admin_id, 'demo-seed');
  PERFORM private.demo_v2_audit(sid, admin_id, 'admin', 'official_case.create', 'document_official_case', v_case::text,
    private.demo_v2_at(p_day, 39, '12:00'), (SELECT pg_catalog.jsonb_build_object('authority', authority, 'reference', reference, 'status', 'open') FROM public.document_official_cases WHERE id = v_case));
  PERFORM private.demo_v2_audit(sid, admin_id, 'admin', 'official_case.update', 'document_official_case', v_case::text,
    private.demo_v2_at(p_day, 26, '17:00'), (SELECT pg_catalog.jsonb_build_object('authority', authority, 'reference', reference, 'status', 'open') FROM public.document_official_cases WHERE id = v_case), NULL, 'Objection filed online.');

  INSERT INTO public.document_official_cases (society_id, authority, reference, subject, relevant_period, received_on, filed_on,
    filing_mode, filing_acknowledgement, reply_due_on, response_on, status, closed_on, reviewer_membership_id, note, version,
    created_at, created_by, updated_at, updated_by, client_request_id)
  VALUES (sid, 'Labour Department, Karnataka (Bengaluru Division 4)', 'LD/BD4/INSP/2025/219',
    'Inspection of housekeeping and security contractor records', 'Calendar year ' || EXTRACT(YEAR FROM p_day - 420)::text,
    p_day - 420, p_day - 405, 'In person at the Labour Officer''s office', 'Inward number 2025/LD/4471', p_day - 400, p_day - 380,
    'closed', p_day - 380, (sec ->> 'membershipId')::uuid,
    'Contractor licences and wage registers from ShieldGuard and the housekeeping agency were accepted. No penalty.', 3,
    private.demo_v2_at(p_day, 419, '12:00'), admin_id, private.demo_v2_at(p_day, 380, '16:00'), admin_id,
    pg_catalog.md5(sid::text || 'case-labour')::uuid)
  RETURNING id INTO v_case;
  SELECT to_jsonb(c) - 'client_request_id' INTO v_after FROM public.document_official_cases AS c WHERE c.id = v_case;
  INSERT INTO public.document_official_case_revisions (society_id, case_id, revision, before, after, reason, created_at, created_by, request_id) VALUES
    (sid, v_case, 1, NULL, v_after || '{"version": 1, "status": "open", "closed_on": null}'::jsonb, 'Inspection notice received.',
      private.demo_v2_at(p_day, 419, '12:00'), admin_id, 'demo-seed'),
    (sid, v_case, 2, v_after || '{"version": 1, "status": "open", "closed_on": null}'::jsonb,
      v_after || '{"version": 2, "status": "open", "closed_on": null}'::jsonb, 'Records submitted in person.',
      private.demo_v2_at(p_day, 405, '16:00'), admin_id, 'demo-seed'),
    (sid, v_case, 3, v_after || '{"version": 2, "status": "open", "closed_on": null}'::jsonb, v_after,
      'Closure letter received; no penalty.', private.demo_v2_at(p_day, 380, '16:00'), admin_id, 'demo-seed');
  PERFORM private.demo_v2_audit(sid, admin_id, 'admin', 'official_case.create', 'document_official_case', v_case::text,
    private.demo_v2_at(p_day, 419, '12:00'), (SELECT pg_catalog.jsonb_build_object('authority', authority, 'reference', reference, 'status', 'open') FROM public.document_official_cases WHERE id = v_case));
  PERFORM private.demo_v2_audit(sid, admin_id, 'admin', 'official_case.update', 'document_official_case', v_case::text,
    private.demo_v2_at(p_day, 380, '16:00'), (SELECT pg_catalog.jsonb_build_object('authority', authority, 'reference', reference, 'status', 'closed') FROM public.document_official_cases WHERE id = v_case), NULL, 'Closure letter received; no penalty.');

  INSERT INTO public.document_official_cases (society_id, authority, reference, subject, relevant_period, received_on,
    reply_due_on, hearing_on, status, reviewer_membership_id, note, version, reminder_30_sent_on, reminder_7_sent_on,
    created_at, created_by, updated_at, updated_by, client_request_id)
  VALUES (sid, 'BESCOM, Electronic City O&M division', 'BESCOM/ECY/AEE/2026/318',
    'Show-cause notice on power factor penalty for the common-area connection', 'Last six billing months',
    p_day - 33, p_day + 5, p_day + 9, 'open', (tres ->> 'membershipId')::uuid,
    'Capacitor bank service report from the DG and electrical vendor to be attached before the hearing.', 1,
    p_day - 2, p_day - 2, private.demo_v2_at(p_day, 32, '11:00'), admin_id, private.demo_v2_at(p_day, 32, '11:00'), admin_id,
    pg_catalog.md5(sid::text || 'case-bescom')::uuid)
  RETURNING id INTO v_case;
  SELECT to_jsonb(c) - 'client_request_id' INTO v_after FROM public.document_official_cases AS c WHERE c.id = v_case;
  INSERT INTO public.document_official_case_revisions (society_id, case_id, revision, before, after, reason, created_at, created_by, request_id)
  VALUES (sid, v_case, 1, NULL, v_after, 'Notice received at the society office.', private.demo_v2_at(p_day, 32, '11:00'), admin_id, 'demo-seed');
  PERFORM private.demo_v2_audit(sid, admin_id, 'admin', 'official_case.create', 'document_official_case', v_case::text,
    private.demo_v2_at(p_day, 32, '11:00'), (SELECT pg_catalog.jsonb_build_object('authority', authority, 'reference', reference, 'status', 'open') FROM public.document_official_cases WHERE id = v_case));
END;
$$;
REVOKE ALL ON FUNCTION private.demo_v2_governance_records(jsonb, date, jsonb)
  FROM PUBLIC, anon, authenticated, service_role;
CREATE FUNCTION private.demo_v2_governance_appoint(
  p_society uuid, p_term uuid, p_post text, p_holder uuid, p_role text, p_state text, p_kind text, p_reference text,
  p_starts date, p_ends date, p_overlap date, p_access_at timestamptz, p_actor uuid, p_created timestamptz,
  p_changed timestamptz, p_change_action text, p_note text, p_key text
)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_row public.committee_appointments;
  v_first jsonb;
  v_last jsonb;
BEGIN
  INSERT INTO public.committee_appointments (society_id, term_id, post_name, holder_membership_id, management_role, state,
    authority_kind, authority_reference, starts_on, ends_on, overlap_review_on, access_confirmed_at, access_confirmed_by,
    note, version, client_request_id, created_at, created_by, updated_at, updated_by)
  VALUES (p_society, p_term, p_post, p_holder, p_role, p_state, p_kind, p_reference, p_starts, p_ends, p_overlap,
    p_access_at, CASE WHEN p_access_at IS NOT NULL THEN p_actor END, p_note,
    CASE WHEN p_change_action IS NULL THEN 1 ELSE 2 END, pg_catalog.md5(p_society::text || p_key)::uuid,
    p_created, p_actor, COALESCE(p_changed, p_created), p_actor)
  RETURNING * INTO v_row;
  v_last := private.committee_appointment_snapshot(v_row);
  v_first := CASE WHEN p_change_action IS NULL THEN v_last
    WHEN p_change_action = 'access_confirmed' THEN v_last || '{"access_confirmed_at": null, "version": 1}'::jsonb
    ELSE v_last || pg_catalog.jsonb_build_object('state', CASE WHEN p_role = 'admin' THEN 'continuing' ELSE 'active' END,
      'ends_on', NULL, 'overlap_review_on', NULL, 'version', 1, 'holder_membership_id',
      COALESCE(p_holder::text, v_last ->> 'holder_membership_id')) END;
  INSERT INTO public.committee_appointment_events (society_id, appointment_id, action, before, after, changed_by, changed_at, request_id)
  VALUES (p_society, v_row.id, 'created', NULL, v_first, p_actor, p_created, 'demo-seed');
  PERFORM private.demo_v2_audit(p_society, p_actor, 'admin', 'core.committee_appointment_save', 'committee_appointment',
    v_row.id::text, p_created, v_first);
  IF p_change_action IS NOT NULL THEN
    INSERT INTO public.committee_appointment_events (society_id, appointment_id, action, before, after, changed_by, changed_at, request_id)
    VALUES (p_society, v_row.id, p_change_action, v_first, v_last, p_actor, p_changed, 'demo-seed');
    PERFORM private.demo_v2_audit(p_society, p_actor, 'admin', 'core.committee_appointment_save', 'committee_appointment',
      v_row.id::text, p_changed, v_last, v_first);
  END IF;
  RETURN v_row.id;
END;
$$;
REVOKE ALL ON FUNCTION private.demo_v2_governance_appoint(uuid, uuid, text, uuid, text, text, text, text, date, date, date,
  timestamptz, uuid, timestamptz, timestamptz, text, text, text)
  FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION private.demo_v2_governance_term(
  p_society uuid, p_title text, p_starts date, p_ends date, p_status text, p_kind text, p_reference text, p_note text,
  p_actor uuid, p_at timestamptz, p_key text
)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_row public.committee_terms;
BEGIN
  INSERT INTO public.committee_terms (society_id, title, starts_on, ends_on, status, authority_kind, authority_reference, note,
    version, client_request_id, created_at, created_by, updated_at, updated_by)
  VALUES (p_society, p_title, p_starts, p_ends, p_status, p_kind, p_reference, p_note, 1,
    pg_catalog.md5(p_society::text || p_key)::uuid, p_at, p_actor, p_at, p_actor)
  RETURNING * INTO v_row;
  PERFORM private.demo_v2_audit(p_society, p_actor, 'admin', 'core.committee_term_save', 'committee_term', v_row.id::text,
    p_at, to_jsonb(v_row));
  RETURN v_row.id;
END;
$$;
REVOKE ALL ON FUNCTION private.demo_v2_governance_term(uuid, text, date, date, text, text, text, text, uuid, timestamptz, text)
  FROM PUBLIC, anon, authenticated, service_role;

-- Builds a handover receipt body from the stored transfer; p_open_gaps reports gaps as they stood before resolution.
CREATE FUNCTION private.demo_v2_governance_receipt(
  p_society uuid, p_transfer uuid, p_status text, p_open_gaps boolean, p_supersedes uuid, p_at timestamptz, p_actor uuid,
  p_key text
)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_tr public.committee_transfers;
  v_year integer := EXTRACT(YEAR FROM (p_at AT TIME ZONE 'Asia/Kolkata'))::integer;
  v_seq integer;
  v_body jsonb;
  v_id uuid;
BEGIN
  SELECT * INTO v_tr FROM public.committee_transfers WHERE society_id = p_society AND id = p_transfer;
  SELECT COALESCE(max(sequence_number), 0) + 1 INTO v_seq FROM public.committee_transfer_receipts
  WHERE society_id = p_society AND receipt_year = v_year;
  v_body := pg_catalog.jsonb_build_object(
    'title', v_tr.title, 'term_id', v_tr.term_id, 'cutoff_on', v_tr.cutoff_on, 'status', p_status,
    'inventory_version', v_tr.inventory_version,
    'gaps', COALESCE((SELECT pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id', g.id, 'section_id', g.section_id,
        'owner_membership_id', g.owner_membership_id, 'reason', g.reason, 'due_on', g.due_on,
        'status', CASE WHEN p_open_gaps THEN 'open' ELSE g.status END,
        'resolution_kind', CASE WHEN p_open_gaps THEN NULL ELSE g.resolution_kind END,
        'resolution_note', CASE WHEN p_open_gaps THEN NULL ELSE g.resolution_note END,
        'resolved_at', CASE WHEN p_open_gaps THEN NULL ELSE g.resolved_at END) ORDER BY g.created_at)
      FROM public.committee_transfer_gaps AS g WHERE g.society_id = p_society AND g.transfer_id = p_transfer), '[]'::jsonb),
    'parties', COALESCE((SELECT pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('membership_id', p.membership_id,
        'member_name', p.member_name, 'post_name', p.post_name, 'party_role', p.party_role,
        'management_role', p.management_role, 'access_confirmed_at', p.access_confirmed_at) ORDER BY p.party_role, p.member_name)
      FROM public.committee_transfer_parties AS p WHERE p.society_id = p_society AND p.transfer_id = p_transfer), '[]'::jsonb),
    'sections', COALESCE((SELECT pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('section_key', s.section_key, 'title', s.title,
        'responsible_membership_id', s.responsible_membership_id, 'safe_summary', s.safe_summary, 'state', s.state,
        'items', COALESCE((SELECT pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('safe_title', i.safe_title,
            'source_kind', i.source_kind, 'source_version', i.source_version, 'safe_summary', i.safe_summary,
            'availability', i.availability, 'omission_reason', i.omission_reason) ORDER BY i.created_at, i.safe_title)
          FROM public.committee_transfer_inventory_items AS i WHERE i.society_id = p_society AND i.section_id = s.id), '[]'::jsonb))
        ORDER BY s.created_at, s.section_key)
      FROM public.committee_transfer_sections AS s WHERE s.society_id = p_society AND s.transfer_id = p_transfer), '[]'::jsonb));
  INSERT INTO public.committee_transfer_receipts (society_id, transfer_id, receipt_number, receipt_year, sequence_number,
    inventory_version, transfer_status, body, supersedes_receipt_id, issued_at, issued_by, client_request_id)
  VALUES (p_society, p_transfer, 'HO/' || v_year || '-' || (v_year + 1) || '/' || pg_catalog.lpad(v_seq::text, 4, '0'),
    v_year, v_seq, v_tr.inventory_version, p_status, v_body, p_supersedes, p_at, p_actor,
    pg_catalog.md5(p_society::text || p_key)::uuid)
  RETURNING id INTO v_id;
  -- The issuing RPC draws numbers from this counter, so keep it ahead of seeded receipts.
  INSERT INTO public.committee_transfer_receipt_counters (society_id, receipt_year, last_number)
  VALUES (p_society, v_year, v_seq)
  ON CONFLICT (society_id, receipt_year) DO UPDATE SET last_number = GREATEST(public.committee_transfer_receipt_counters.last_number, EXCLUDED.last_number);
  INSERT INTO public.committee_transfer_revisions (society_id, transfer_id, action, entity_type, entity_id, before, after,
    reason, changed_by, changed_at, request_id)
  VALUES (p_society, p_transfer, CASE WHEN p_supersedes IS NULL THEN 'receipt_issued' ELSE 'receipt_amended' END, 'transfer',
    p_transfer::text, NULL, pg_catalog.jsonb_build_object('receipt_id', v_id, 'transfer_status', p_status,
      'supersedes_receipt_id', p_supersedes), NULL, p_actor, p_at, 'demo-seed');
  RETURN v_id;
END;
$$;
REVOKE ALL ON FUNCTION private.demo_v2_governance_receipt(uuid, uuid, text, boolean, uuid, timestamptz, uuid, text)
  FROM PUBLIC, anon, authenticated, service_role;

-- Opens a transfer with its seven sections; p_state applies to every section.
CREATE FUNCTION private.demo_v2_governance_transfer(
  p_society uuid, p_term uuid, p_title text, p_cutoff date, p_status text, p_inventory_version integer,
  p_prepared timestamptz, p_actor uuid, p_at timestamptz, p_state text, p_responsible uuid[], p_key text
)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_id uuid;
BEGIN
  INSERT INTO public.committee_transfers (society_id, term_id, title, cutoff_on, status, inventory_version,
    inventory_prepared_at, inventory_prepared_by, version, client_request_id, created_at, created_by, updated_at, updated_by)
  VALUES (p_society, p_term, p_title, p_cutoff, p_status, p_inventory_version, p_prepared,
    CASE WHEN p_prepared IS NOT NULL THEN p_actor END, 1 + p_inventory_version, pg_catalog.md5(p_society::text || p_key)::uuid,
    p_at, p_actor, COALESCE(p_prepared, p_at), p_actor)
  RETURNING id INTO v_id;
  INSERT INTO public.committee_transfer_sections (society_id, transfer_id, section_key, title, responsible_membership_id,
    safe_summary, state, version, created_at, created_by, updated_at, updated_by)
  SELECT p_society, v_id, s.key, s.title, p_responsible[s.n], pg_catalog.jsonb_build_object('note', s.summary), p_state,
    CASE WHEN p_state = 'draft' THEN 1 ELSE 1 + LEAST(p_inventory_version, 1) END,
    p_at + pg_catalog.make_interval(secs => s.n), p_actor, COALESCE(p_prepared, p_at), p_actor
  FROM (VALUES
    (1, 'finance', 'Books and money', 'Bank accounts, cash book, dues and pending payments.'),
    (2, 'open_work', 'Open work and approvals', 'Work orders, purchase requests and approvals in progress.'),
    (3, 'assets', 'Assets and projects', 'Equipment, spares and ongoing projects.'),
    (4, 'contracts', 'Contracts and claims', 'Vendor contracts, AMCs and insurance claims.'),
    (5, 'records', 'Meetings and society records', 'Minutes books, registers and bye-laws.'),
    (6, 'custody', 'Physical and account custody', 'Keys, cheque books, seals and devices.'),
    (7, 'access', 'Roles and external access', 'Bank mandates, portal logins and app roles.')) AS s(n, key, title, summary);
  INSERT INTO public.committee_transfer_revisions (society_id, transfer_id, action, entity_type, entity_id, before, after,
    reason, changed_by, changed_at, request_id)
  VALUES (p_society, v_id, 'opened', 'transfer', v_id::text, NULL,
    pg_catalog.jsonb_build_object('title', p_title, 'cutoff_on', p_cutoff, 'status', 'draft'), NULL, p_actor, p_at, 'demo-seed');
  PERFORM private.demo_v2_audit(p_society, p_actor, 'admin', 'core.committee_transfer_open', 'committee_transfer', v_id::text,
    p_at, pg_catalog.jsonb_build_object('title', p_title, 'cutoff_on', p_cutoff, 'term_id', p_term));
  RETURN v_id;
END;
$$;
REVOKE ALL ON FUNCTION private.demo_v2_governance_transfer(uuid, uuid, text, date, text, integer, timestamptz, uuid,
  timestamptz, text, uuid[], text)
  FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION private.demo_v2_governance_party(
  p_society uuid, p_transfer uuid, p_appointment uuid, p_role text, p_access timestamptz, p_ack timestamptz, p_actor uuid
)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_id uuid;
BEGIN
  INSERT INTO public.committee_transfer_parties (society_id, transfer_id, appointment_id, membership_id, party_role,
    member_name, post_name, management_role, access_confirmed_at, access_confirmed_by, acknowledged_at)
  SELECT p_society, p_transfer, a.id, a.holder_membership_id, p_role, COALESCE(prof.full_name, 'Member'), a.post_name,
    a.management_role, p_access, CASE WHEN p_access IS NOT NULL THEN p_actor END, p_ack
  FROM public.committee_appointments AS a
  JOIN public.memberships AS m ON m.id = a.holder_membership_id
  LEFT JOIN public.profiles AS prof ON prof.id = m.user_id
  WHERE a.society_id = p_society AND a.id = p_appointment
  RETURNING id INTO v_id;
  IF p_access IS NOT NULL THEN
    PERFORM private.demo_v2_audit(p_society, p_actor, 'admin', 'core.committee_access_confirm', 'committee_transfer_party',
      v_id::text, p_access, pg_catalog.jsonb_build_object('transfer_id', p_transfer, 'access_confirmed_at', p_access));
  END IF;
  RETURN v_id;
END;
$$;
REVOKE ALL ON FUNCTION private.demo_v2_governance_party(uuid, uuid, uuid, text, timestamptz, timestamptz, uuid)
  FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION private.demo_v2_governance_item(
  p_society uuid, p_transfer uuid, p_section text, p_kind text, p_source text, p_title text, p_summary text,
  p_availability text, p_omission text, p_actor uuid, p_at timestamptz, p_key text
)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_id uuid;
BEGIN
  INSERT INTO public.committee_transfer_inventory_items (society_id, section_id, source_kind, source_id, safe_title,
    safe_summary, source_version, availability, omission_reason, version, client_request_id, created_at, created_by,
    updated_at, updated_by)
  SELECT p_society, s.id, CASE WHEN p_source IS NULL THEN 'manual' ELSE p_kind END, p_source, p_title,
    pg_catalog.jsonb_build_object('note', p_summary), CASE WHEN p_source IS NOT NULL THEN '1' END, p_availability, p_omission,
    1, pg_catalog.md5(p_society::text || p_key)::uuid, p_at, p_actor, p_at, p_actor
  FROM public.committee_transfer_sections AS s
  WHERE s.society_id = p_society AND s.transfer_id = p_transfer AND s.section_key = p_section
  RETURNING id INTO v_id;
  RETURN v_id;
END;
$$;
REVOKE ALL ON FUNCTION private.demo_v2_governance_item(uuid, uuid, text, text, text, text, text, text, text, uuid,
  timestamptz, text)
  FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION private.demo_v2_governance_revision(
  p_society uuid, p_transfer uuid, p_action text, p_entity_type text, p_entity uuid, p_after jsonb, p_reason text,
  p_actor uuid, p_at timestamptz
)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $$
  INSERT INTO public.committee_transfer_revisions (society_id, transfer_id, action, entity_type, entity_id, before, after,
    reason, changed_by, changed_at, request_id)
  VALUES (p_society, p_transfer, p_action, p_entity_type, p_entity::text, NULL, p_after, p_reason, p_actor, p_at, 'demo-seed');
$$;
REVOKE ALL ON FUNCTION private.demo_v2_governance_revision(uuid, uuid, text, text, uuid, jsonb, text, uuid, timestamptz)
  FROM PUBLIC, anon, authenticated, service_role;
CREATE FUNCTION private.demo_v2_governance_member(p_ctx jsonb, p_number text)
RETURNS uuid LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT (unit -> 'primary' ->> 'membershipId')::uuid FROM pg_catalog.jsonb_array_elements(p_ctx -> 'units') AS unit
  WHERE unit ->> 'number' = p_number
$$;
REVOKE ALL ON FUNCTION private.demo_v2_governance_member(jsonb, text) FROM PUBLIC, anon, authenticated, service_role;

-- Gulmohar keeps a small committee register in Hindi (its meeting, poll and document modules are off).
CREATE FUNCTION private.demo_v2_governance_committee_small(p_ctx jsonb, p_day date)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  sid uuid := (p_ctx ->> 'societyId')::uuid;
  admin_id uuid := (p_ctx -> 'admin' ->> 'userId')::uuid;
  v_term uuid;
  v_member jsonb;
  v_start date := p_day - 250;
BEGIN
  v_term := private.demo_v2_governance_term(sid, 'प्रबंध समिति ' || EXTRACT(YEAR FROM v_start)::text || '-' ||
    (EXTRACT(YEAR FROM v_start)::integer + 2)::text, v_start, v_start + 729, 'active', 'published_decision',
    'वार्षिक आम सभा में सर्वसम्मति से चुनी गई समिति', 'आम सभा के कार्यवृत्त की प्रति कार्यालय में रखी है।',
    admin_id, private.demo_v2_at(p_day, 252, '11:00'), 'gm-term-current');
  FOR v_member IN SELECT value FROM pg_catalog.jsonb_array_elements(p_ctx -> 'committee') LOOP
    PERFORM private.demo_v2_governance_appoint(sid, v_term, v_member ->> 'title', (v_member ->> 'membershipId')::uuid,
      'committee', 'active', 'term', 'वार्षिक आम सभा का प्रस्ताव क्रमांक 3', v_start, NULL, NULL,
      private.demo_v2_at(p_day, 245, '12:00'), admin_id, private.demo_v2_at(p_day, 251, '11:30'),
      private.demo_v2_at(p_day, 245, '12:00'), 'access_confirmed', NULL, 'appt-' || (v_member ->> 'seat'));
  END LOOP;
  PERFORM private.demo_v2_governance_appoint(sid, v_term, p_ctx -> 'admin' ->> 'title', (p_ctx -> 'admin' ->> 'membershipId')::uuid,
    'admin', 'continuing', 'term', 'समिति द्वारा नियुक्त', v_start, NULL, NULL, NULL, admin_id,
    private.demo_v2_at(p_day, 251, '11:40'), NULL, NULL, 'दैनिक प्रशासन और बैंक कार्य', 'appt-admin');
  INSERT INTO public.committee_settings (society_id, require_independent_handover_review, version, created_at, created_by, updated_at, updated_by)
  VALUES (sid, false, 1, private.demo_v2_at(p_day, 250, '10:00'), admin_id, private.demo_v2_at(p_day, 250, '10:00'), admin_id);
  PERFORM private.demo_v2_audit(sid, admin_id, 'admin', 'core.committee_setting_change', 'committee_setting', sid::text,
    private.demo_v2_at(p_day, 250, '10:00'), '{"require_independent_handover_review": false}'::jsonb);
END;
$$;
REVOKE ALL ON FUNCTION private.demo_v2_governance_committee_small(jsonb, date) FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION private.demo_v2_governance_committee(p_ctx jsonb, p_day date, p_ids jsonb)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  sid uuid := (p_ctx ->> 'societyId')::uuid;
  admin_id uuid := (p_ctx -> 'admin' ->> 'userId')::uuid;
  admin_mem uuid := (p_ctx -> 'admin' ->> 'membershipId')::uuid;
  sec_mem uuid := (p_ctx -> 'committee' -> 0 ->> 'membershipId')::uuid;
  pres_mem uuid := (p_ctx -> 'committee' -> 1 ->> 'membershipId')::uuid;
  tres_mem uuid := (p_ctx -> 'committee' -> 2 ->> 'membershipId')::uuid;
  sec_id uuid := (p_ctx -> 'committee' -> 0 ->> 'userId')::uuid;
  pres_id uuid := (p_ctx -> 'committee' -> 1 ->> 'userId')::uuid;
  tres_id uuid := (p_ctx -> 'committee' -> 2 ->> 'userId')::uuid;
  t_old uuid; t_cur uuid; t_next uuid;
  a_old_pres uuid; a_old_sec uuid; a_old_tres1 uuid; a_old_tres2 uuid; a_old_admin uuid;
  a_sec uuid; a_pres uuid; a_tres uuid; a_rekha uuid; a_rajesh uuid; a_admin uuid; a_js_old uuid; a_js uuid;
  a_jt uuid; a_kavya uuid;
  tr1 uuid; tr2 uuid; tr3 uuid; tr4 uuid; tr5 uuid;
  p_out_pres uuid; p_out_sec uuid; p_out_tres uuid; p_in_pres uuid; p_in_sec uuid; p_in_tres uuid; p_cont uuid;
  p_party uuid;
  v_section record;
  v_reply uuid;
  v_gap1 uuid; v_gap2 uuid;
  r1 uuid; r2 uuid; r3 uuid; r_t2 uuid;
  v_rel uuid;
  v_rev uuid;
  v_plan uuid;
  v_start_cur date := p_day - 401;
  v_start_old date := p_day - 1131;
  v_ref_cur text := 'Declared by the returning officer on ' || pg_catalog.to_char(p_day - 402, 'FMDD Mon YYYY') || ' after the online committee election';
BEGIN
  -- Terms.
  t_old := private.demo_v2_governance_term(sid, 'Managing committee ' || EXTRACT(YEAR FROM v_start_old)::text || '-'
    || pg_catalog.right(EXTRACT(YEAR FROM p_day - 402)::text, 2), v_start_old, p_day - 402, 'active', 'published_decision',
    'Elected by show of hands at the AGM held on ' || pg_catalog.to_char(v_start_old - 1, 'FMDD Mon YYYY'), NULL,
    admin_id, private.demo_v2_at(p_day, 1100, '11:00'), 'gm-term-old');
  t_cur := private.demo_v2_governance_term(sid, 'Managing committee ' || EXTRACT(YEAR FROM v_start_cur)::text || '-'
    || pg_catalog.right(EXTRACT(YEAR FROM v_start_cur + 729)::text, 2), v_start_cur, v_start_cur + 729, 'active',
    'declared_election', v_ref_cur, 'Two-year term under bye-law clause 18.', admin_id, private.demo_v2_at(p_day, 401, '10:00'),
    'gm-term-current');
  t_next := private.demo_v2_governance_term(sid, 'Managing committee ' || EXTRACT(YEAR FROM v_start_cur + 730)::text || '-'
    || pg_catalog.right(EXTRACT(YEAR FROM v_start_cur + 1459)::text, 2), v_start_cur + 730, v_start_cur + 1459, 'planned',
    'dated_record', 'Term dates fixed by bye-law clause 18; election to be notified 60 days before.', NULL, admin_id,
    private.demo_v2_at(p_day, 20, '11:00'), 'gm-term-next');
  UPDATE public.committee_terms SET status = 'closed', version = 2 WHERE society_id = sid AND id = t_old;
  PERFORM private.demo_v2_audit(sid, admin_id, 'admin', 'core.committee_term_save', 'committee_term', t_old::text,
    private.demo_v2_at(p_day, 401, '09:30'), '{"status": "closed", "version": 2}'::jsonb, '{"status": "active", "version": 1}'::jsonb);

  -- Earlier committee (all ended).
  a_old_pres := private.demo_v2_governance_appoint(sid, t_old, 'President', private.demo_v2_governance_member(p_ctx, 'B-101'),
    'committee', 'ended', 'term', 'AGM resolution 4', v_start_old, p_day - 402, NULL, private.demo_v2_at(p_day, 1125, '12:00'),
    admin_id, private.demo_v2_at(p_day, 1100, '11:10'), private.demo_v2_at(p_day, 401, '09:00'), 'ended', NULL, 'gm-appt-old-pres');
  a_old_sec := private.demo_v2_governance_appoint(sid, t_old, 'Secretary', private.demo_v2_governance_member(p_ctx, 'A-301'),
    'committee', 'ended', 'term', 'AGM resolution 4', v_start_old, p_day - 402, NULL, private.demo_v2_at(p_day, 1125, '12:00'),
    admin_id, private.demo_v2_at(p_day, 1100, '11:12'), private.demo_v2_at(p_day, 401, '09:01'), 'ended', NULL, 'gm-appt-old-sec');
  a_old_tres1 := private.demo_v2_governance_appoint(sid, t_old, 'Treasurer', private.demo_v2_governance_member(p_ctx, 'A-403'),
    'committee', 'ended', 'term', 'AGM resolution 4', v_start_old, p_day - 600, NULL, NULL,
    admin_id, private.demo_v2_at(p_day, 1100, '11:14'), private.demo_v2_at(p_day, 600, '10:00'), 'replaced',
    'Stepped down after moving to Pune for work.', 'gm-appt-old-tres1');
  a_old_tres2 := private.demo_v2_governance_appoint(sid, t_old, 'Treasurer', private.demo_v2_governance_member(p_ctx, 'B-302'),
    'committee', 'ended', 'replacement', 'Committee resolution co-opting a replacement Treasurer', p_day - 600, p_day - 402, NULL,
    private.demo_v2_at(p_day, 596, '12:00'), admin_id, private.demo_v2_at(p_day, 600, '10:05'), private.demo_v2_at(p_day, 401, '09:02'),
    'ended', NULL, 'gm-appt-old-tres2');
  a_old_admin := private.demo_v2_governance_appoint(sid, t_old, p_ctx -> 'admin' ->> 'title', admin_mem, 'admin', 'ended', 'term',
    'Appointment letter from the committee', v_start_old, p_day - 402, NULL, NULL, admin_id,
    private.demo_v2_at(p_day, 1100, '11:16'), private.demo_v2_at(p_day, 401, '09:03'), 'ended', NULL, 'gm-appt-old-admin');

  -- Current committee.
  a_sec := private.demo_v2_governance_appoint(sid, t_cur, p_ctx -> 'committee' -> 0 ->> 'title', sec_mem, 'committee', 'active',
    'election', v_ref_cur, v_start_cur, NULL, NULL, private.demo_v2_at(p_day, 399, '12:00'), admin_id,
    private.demo_v2_at(p_day, 401, '10:10'), private.demo_v2_at(p_day, 399, '12:00'), 'access_confirmed', 'Declared unopposed.', 'gm-appt-sec');
  a_pres := private.demo_v2_governance_appoint(sid, t_cur, p_ctx -> 'committee' -> 1 ->> 'title', pres_mem, 'committee', 'active',
    'election', v_ref_cur, v_start_cur, NULL, NULL, private.demo_v2_at(p_day, 399, '12:05'), admin_id,
    private.demo_v2_at(p_day, 401, '10:11'), private.demo_v2_at(p_day, 399, '12:05'), 'access_confirmed', NULL, 'gm-appt-pres');
  a_tres := private.demo_v2_governance_appoint(sid, t_cur, p_ctx -> 'committee' -> 2 ->> 'title', tres_mem, 'committee', 'active',
    'election', v_ref_cur, v_start_cur, NULL, NULL, private.demo_v2_at(p_day, 398, '16:00'), admin_id,
    private.demo_v2_at(p_day, 401, '10:12'), private.demo_v2_at(p_day, 398, '16:00'), 'access_confirmed',
    'Bank signatory change completed at the Koramangala branch.', 'gm-appt-tres');
  a_rekha := private.demo_v2_governance_appoint(sid, t_cur, 'Executive member', private.demo_v2_governance_member(p_ctx, 'A-502'),
    'committee', 'active', 'election', v_ref_cur, v_start_cur, NULL, NULL, NULL, admin_id,
    private.demo_v2_at(p_day, 401, '10:13'), NULL, NULL, NULL, 'gm-appt-rekha');
  a_rajesh := private.demo_v2_governance_appoint(sid, t_cur, 'Executive member', private.demo_v2_governance_member(p_ctx, 'A-701'),
    'committee', 'outgoing', 'election', v_ref_cur || '; second seat decided by draw of lots', v_start_cur, p_day + 19, p_day + 15,
    NULL, admin_id, private.demo_v2_at(p_day, 401, '10:14'), private.demo_v2_at(p_day, 6, '18:00'), 'updated',
    'Relocating to Chennai; will hand over to the co-opted member.', 'gm-appt-rajesh');
  a_admin := private.demo_v2_governance_appoint(sid, t_cur, p_ctx -> 'admin' ->> 'title', admin_mem, 'admin', 'continuing', 'term',
    'Appointment letter renewed by the new committee', v_start_cur, NULL, NULL, private.demo_v2_at(p_day, 399, '12:10'), admin_id,
    private.demo_v2_at(p_day, 401, '10:15'), private.demo_v2_at(p_day, 399, '12:10'), 'access_confirmed', NULL, 'gm-appt-admin');
  a_js_old := private.demo_v2_governance_appoint(sid, t_cur, 'Joint Secretary', private.demo_v2_governance_member(p_ctx, 'C-301'),
    'committee', 'ended', 'election', v_ref_cur, v_start_cur, p_day - 200, NULL, NULL, admin_id,
    private.demo_v2_at(p_day, 401, '10:16'), private.demo_v2_at(p_day, 200, '11:00'), 'ended',
    'Resigned for personal reasons; resignation accepted by the committee.', 'gm-appt-js-old');
  a_js := private.demo_v2_governance_appoint(sid, t_cur, 'Joint Secretary', NULL, 'committee', 'vacant', 'vacancy',
    'Committee minutes noting the resignation', p_day - 199, NULL, NULL, NULL, admin_id,
    private.demo_v2_at(p_day, 200, '11:05'), NULL, NULL, 'To be filled at the next general body meeting.', 'gm-appt-js');
  a_jt := private.demo_v2_governance_appoint(sid, t_cur, 'Joint Treasurer (acting)', private.demo_v2_governance_member(p_ctx, 'B-901'),
    'committee', 'acting', 'acting', 'Committee resolution during the Treasurer''s medical leave', p_day - 150, p_day + 30, NULL, NULL,
    admin_id, private.demo_v2_at(p_day, 150, '20:30'), NULL, NULL, NULL, 'gm-appt-jt');
  a_kavya := private.demo_v2_governance_appoint(sid, t_cur, 'Executive member', private.demo_v2_governance_member(p_ctx, 'B-701'),
    'committee', 'planned', 'replacement', 'Runner-up from the election, co-opted by committee resolution', p_day + 20, NULL, NULL, NULL,
    admin_id, private.demo_v2_at(p_day, 6, '18:10'), NULL, NULL, NULL, 'gm-appt-kavya');

  -- Settings changed through an approved review.
  INSERT INTO public.committee_settings (society_id, require_independent_handover_review, version, created_at, created_by, updated_at, updated_by)
  VALUES (sid, true, 2, private.demo_v2_at(p_day, 400, '10:00'), admin_id, private.demo_v2_at(p_day, 380, '19:00'), pres_id);
  INSERT INTO public.committee_review_requests (id, society_id, kind, target_id, requested_value, impact_snapshot, reason, status,
    initiated_by, updated_by, reviewed_by, reviewed_at, decision_note, version, client_request_id, created_at, updated_at)
  VALUES (pg_catalog.md5(sid::text || 'review-setting')::uuid, sid, 'setting_change', sid, true, '[]'::jsonb,
    'The general body asked that every handover is checked by a second committee member.', 'approved',
    admin_id, pres_id, pres_id, private.demo_v2_at(p_day, 380, '19:00'), 'Agreed; applies from the next handover.', 2,
    pg_catalog.md5(sid::text || 'review-setting-key')::uuid, private.demo_v2_at(p_day, 382, '11:00'), private.demo_v2_at(p_day, 380, '19:00'));
  INSERT INTO public.committee_review_events (society_id, review_request_id, action, before, after, changed_by, changed_at, request_id) VALUES
    (sid, pg_catalog.md5(sid::text || 'review-setting')::uuid, 'requested', NULL,
      '{"requested_value": true, "impact_snapshot": [], "reason": "The general body asked that every handover is checked by a second committee member."}'::jsonb,
      admin_id, private.demo_v2_at(p_day, 382, '11:00'), 'demo-seed'),
    (sid, pg_catalog.md5(sid::text || 'review-setting')::uuid, 'approved', '{"status": "pending"}'::jsonb,
      '{"status": "approved", "decision_note": "Agreed; applies from the next handover."}'::jsonb, pres_id,
      private.demo_v2_at(p_day, 380, '19:00'), 'demo-seed');
  PERFORM private.demo_v2_audit(sid, admin_id, 'admin', 'core.committee_setting_change', 'committee_setting', sid::text,
    private.demo_v2_at(p_day, 382, '11:00'), '{"requested_value": true, "status": "pending"}'::jsonb);
  PERFORM private.demo_v2_audit(sid, pres_id, 'committee', 'core.committee_setting_change', 'committee_setting', sid::text,
    private.demo_v2_at(p_day, 380, '19:00'), '{"require_independent_handover_review": true, "status": "approved"}'::jsonb,
    '{"require_independent_handover_review": false}'::jsonb);

  -- T1: the main handover from the earlier committee, resolved after two gaps were closed.
  tr1 := private.demo_v2_governance_transfer(sid, t_cur, 'Handover from the outgoing committee', v_start_cur, 'resolved', 2,
    private.demo_v2_at(p_day, 395, '18:00'), admin_id, private.demo_v2_at(p_day, 398, '11:00'), 'received',
    ARRAY[tres_mem, admin_mem, admin_mem, pres_mem, sec_mem, tres_mem, admin_mem], 'gm-transfer-main');
  p_out_pres := private.demo_v2_governance_party(sid, tr1, a_old_pres, 'outgoing', NULL, private.demo_v2_at(p_day, 394, '20:00'), admin_id);
  p_out_sec := private.demo_v2_governance_party(sid, tr1, a_old_sec, 'outgoing', NULL, private.demo_v2_at(p_day, 394, '20:10'), admin_id);
  p_out_tres := private.demo_v2_governance_party(sid, tr1, a_old_tres2, 'outgoing', NULL, private.demo_v2_at(p_day, 394, '21:00'), admin_id);
  p_in_pres := private.demo_v2_governance_party(sid, tr1, a_pres, 'incoming', private.demo_v2_at(p_day, 399, '12:05'),
    private.demo_v2_at(p_day, 393, '09:00'), admin_id);
  p_in_sec := private.demo_v2_governance_party(sid, tr1, a_sec, 'incoming', private.demo_v2_at(p_day, 399, '12:00'),
    private.demo_v2_at(p_day, 393, '09:30'), admin_id);
  p_in_tres := private.demo_v2_governance_party(sid, tr1, a_tres, 'incoming', private.demo_v2_at(p_day, 398, '16:00'),
    private.demo_v2_at(p_day, 393, '10:00'), admin_id);
  p_cont := private.demo_v2_governance_party(sid, tr1, a_admin, 'continuing', private.demo_v2_at(p_day, 399, '12:10'), NULL, admin_id);
  UPDATE public.committee_transfer_sections SET state = 'resolved', version = 3
  WHERE society_id = sid AND transfer_id = tr1 AND section_key IN ('custody', 'records');

  PERFORM private.demo_v2_governance_item(sid, tr1, 'finance', 'manual', NULL, 'Bank balances on the cut-off date',
    'Savings and maintenance accounts at the Koramangala branch, with statements attached.', 'available', NULL, admin_id,
    private.demo_v2_at(p_day, 397, '11:00'), 'tr1-item-bank');
  PERFORM private.demo_v2_governance_item(sid, tr1, 'finance', 'manual', NULL, 'Fixed deposits for the sinking fund',
    'Two FDs; original receipts in the office locker.', 'available', NULL, admin_id, private.demo_v2_at(p_day, 397, '11:05'), 'tr1-item-fd');
  PERFORM private.demo_v2_governance_item(sid, tr1, 'finance', 'manual', NULL, 'Petty cash book',
    'Cash book for the last quarter was not found.', 'unavailable', 'The outgoing Treasurer could not locate the book.',
    admin_id, private.demo_v2_at(p_day, 397, '11:10'), 'tr1-item-petty');
  PERFORM private.demo_v2_governance_item(sid, tr1, 'open_work', 'meeting_action', p_ids ->> 'action_solar',
    'Rooftop solar quotes', 'Carried over from the AGM action list.', 'available', NULL, admin_id,
    private.demo_v2_at(p_day, 397, '11:20'), 'tr1-item-solar');
  PERFORM private.demo_v2_governance_item(sid, tr1, 'open_work', 'manual', NULL, 'STP motor replacement purchase request',
    'Approved in principle; vendor quote pending.', 'available', NULL, admin_id, private.demo_v2_at(p_day, 397, '11:25'), 'tr1-item-stp');
  PERFORM private.demo_v2_governance_item(sid, tr1, 'assets', 'manual', NULL, 'DG set and fire pump service records',
    'Service logbooks for both DG sets and the fire pump room.', 'available', NULL, admin_id,
    private.demo_v2_at(p_day, 397, '11:30'), 'tr1-item-dg');
  PERFORM private.demo_v2_governance_item(sid, tr1, 'contracts', 'manual', NULL, 'Lift AMC with Sri Sai Lift Services',
    'Comprehensive AMC for six lifts, renewal due in four months.', 'available', NULL, admin_id,
    private.demo_v2_at(p_day, 397, '11:35'), 'tr1-item-lift-amc');
  PERFORM private.demo_v2_governance_item(sid, tr1, 'contracts', 'manual', NULL, 'Security agency contract',
    'Contract with ShieldGuard Security Services; rate card restricted to the committee.', 'restricted',
    'Rate card is commercially sensitive.', admin_id, private.demo_v2_at(p_day, 397, '11:40'), 'tr1-item-security');
  PERFORM private.demo_v2_governance_item(sid, tr1, 'records', 'document', p_ids ->> 'bylaws',
    'Registered bye-laws', 'Original bound copy and the PDF in Documents.', 'available', NULL, admin_id,
    private.demo_v2_at(p_day, 397, '11:45'), 'tr1-item-bylaws');
  PERFORM private.demo_v2_governance_item(sid, tr1, 'records', 'meeting', p_ids ->> 'agm_old',
    'Previous AGM minutes', 'Signed minutes and attendance sheet.', 'available', NULL, admin_id,
    private.demo_v2_at(p_day, 397, '11:50'), 'tr1-item-agm');
  PERFORM private.demo_v2_governance_item(sid, tr1, 'records', 'manual', NULL, 'Committee minutes book, 2023 to 2025',
    'The second volume was missing at handover and later recovered.', 'available', NULL, admin_id,
    private.demo_v2_at(p_day, 397, '11:55'), 'tr1-item-minutes-book');
  PERFORM private.demo_v2_governance_item(sid, tr1, 'custody', 'manual', NULL, 'Office and clubhouse keys',
    '14 keys on the key board, including the terrace and pump room.', 'available', NULL, admin_id,
    private.demo_v2_at(p_day, 397, '12:00'), 'tr1-item-keys');
  PERFORM private.demo_v2_governance_item(sid, tr1, 'custody', 'manual', NULL, 'Cheque books and society rubber stamp',
    'Two cheque books; one leaf range unaccounted at handover.', 'available', NULL, admin_id,
    private.demo_v2_at(p_day, 397, '12:05'), 'tr1-item-cheques');
  PERFORM private.demo_v2_governance_item(sid, tr1, 'access', 'manual', NULL, 'Bank mandate and net-banking users',
    'Signatories changed to the new President and Treasurer.', 'available', NULL, admin_id,
    private.demo_v2_at(p_day, 397, '12:10'), 'tr1-item-mandate');
  PERFORM private.demo_v2_governance_item(sid, tr1, 'access', 'manual', NULL, 'BESCOM and BWSSB portal logins',
    'Passwords reset; not listed here.', 'omitted', 'Credentials are never written into the handover record.', admin_id,
    private.demo_v2_at(p_day, 397, '12:15'), 'tr1-item-portals');

  PERFORM private.demo_v2_governance_revision(sid, tr1, 'inventory_saved', 'transfer', tr1, '{"inventory_version": 1}'::jsonb, NULL,
    admin_id, private.demo_v2_at(p_day, 397, '12:20'));
  PERFORM private.demo_v2_governance_revision(sid, tr1, 'inventory_prepared', 'transfer', tr1, '{"inventory_version": 2}'::jsonb, NULL,
    admin_id, private.demo_v2_at(p_day, 395, '18:00'));
  PERFORM private.demo_v2_governance_revision(sid, tr1, 'circulated', 'transfer', tr1, '{"status": "circulated"}'::jsonb, NULL,
    admin_id, private.demo_v2_at(p_day, 395, '18:05'));

  FOR v_section IN SELECT id, section_key FROM public.committee_transfer_sections WHERE society_id = sid AND transfer_id = tr1 LOOP
    FOR p_party IN SELECT unnest(ARRAY[p_in_pres, p_in_sec, p_in_tres]) LOOP
      IF v_section.section_key IN ('custody', 'records') AND p_party = p_in_tres THEN
        INSERT INTO public.committee_transfer_replies (society_id, transfer_id, section_id, party_id, section_version, decision,
          note, replied_at, replied_by, client_request_id)
        VALUES (sid, tr1, v_section.id, p_party, 2, 'disputed',
          CASE WHEN v_section.section_key = 'custody' THEN 'Cheque leaves 000431 to 000440 are missing from the second book.'
            ELSE 'Volume 2 of the committee minutes book was not handed over.' END,
          private.demo_v2_at(p_day, 393, '10:00'), tres_id, pg_catalog.md5(sid::text || 'tr1-reply-dispute-' || v_section.section_key)::uuid)
        RETURNING id INTO v_reply;
        IF v_section.section_key = 'custody' THEN
          INSERT INTO public.committee_transfer_gaps (society_id, transfer_id, section_id, reply_id, owner_membership_id, reason,
            due_on, status, resolution_kind, resolution_note, resolved_at, resolved_by, version, client_request_id,
            created_at, created_by, updated_at, updated_by)
          VALUES (sid, tr1, v_section.id, v_reply, tres_mem, 'Ten cheque leaves unaccounted for in the second cheque book.',
            p_day - 375, 'resolved', 'replaced', 'Bank stopped the leaf range and issued a new cheque book.',
            private.demo_v2_at(p_day, 362, '15:00'), tres_id, 2, pg_catalog.md5(sid::text || 'tr1-gap-cheques')::uuid,
            private.demo_v2_at(p_day, 392, '11:00'), admin_id, private.demo_v2_at(p_day, 362, '15:00'), tres_id)
          RETURNING id INTO v_gap1;
        ELSE
          INSERT INTO public.committee_transfer_gaps (society_id, transfer_id, section_id, reply_id, owner_membership_id, reason,
            due_on, status, resolution_kind, resolution_note, resolved_at, resolved_by, version, client_request_id,
            created_at, created_by, updated_at, updated_by)
          VALUES (sid, tr1, v_section.id, v_reply, sec_mem, 'Committee minutes book volume 2 not handed over.',
            p_day - 380, 'resolved', 'recovered', 'Former Secretary returned the book from home storage.',
            private.demo_v2_at(p_day, 365, '18:00'), sec_id, 2, pg_catalog.md5(sid::text || 'tr1-gap-minutes')::uuid,
            private.demo_v2_at(p_day, 392, '11:10'), admin_id, private.demo_v2_at(p_day, 365, '18:00'), sec_id)
          RETURNING id INTO v_gap2;
        END IF;
        PERFORM private.demo_v2_governance_revision(sid, tr1, 'party_replied', 'party', p_party,
          pg_catalog.jsonb_build_object('section_key', v_section.section_key, 'decision', 'disputed'), NULL, tres_id,
          private.demo_v2_at(p_day, 393, '10:00'));
        INSERT INTO public.committee_transfer_replies (society_id, transfer_id, section_id, party_id, section_version, decision,
          replied_at, replied_by, client_request_id)
        VALUES (sid, tr1, v_section.id, p_party, 3, 'received', private.demo_v2_at(p_day, 361, '10:00'), tres_id,
          pg_catalog.md5(sid::text || 'tr1-reply-ok-' || v_section.section_key)::uuid);
      ELSE
        INSERT INTO public.committee_transfer_replies (society_id, transfer_id, section_id, party_id, section_version, decision,
          replied_at, replied_by, client_request_id)
        SELECT sid, tr1, v_section.id, p_party, CASE WHEN v_section.section_key IN ('custody', 'records') THEN 3 ELSE 2 END,
          'received', private.demo_v2_at(p_day, 393, '09:00'), m.user_id,
          pg_catalog.md5(sid::text || 'tr1-reply-' || v_section.section_key || p_party::text)::uuid
        FROM public.committee_transfer_parties AS p JOIN public.memberships AS m ON m.id = p.membership_id
        WHERE p.society_id = sid AND p.id = p_party;
      END IF;
    END LOOP;
  END LOOP;
  PERFORM private.demo_v2_governance_revision(sid, tr1, 'gap_opened', 'transfer', v_gap1, '{"status": "open"}'::jsonb,
    'Ten cheque leaves unaccounted for in the second cheque book.', admin_id, private.demo_v2_at(p_day, 392, '11:00'));
  PERFORM private.demo_v2_governance_revision(sid, tr1, 'gap_opened', 'transfer', v_gap2, '{"status": "open"}'::jsonb,
    'Committee minutes book volume 2 not handed over.', admin_id, private.demo_v2_at(p_day, 392, '11:10'));
  PERFORM private.demo_v2_governance_revision(sid, tr1, 'completed', 'transfer', tr1, '{"status": "transferred_with_exceptions"}'::jsonb,
    NULL, admin_id, private.demo_v2_at(p_day, 386, '17:00'));
  r1 := private.demo_v2_governance_receipt(sid, tr1, 'transferred_with_exceptions', true, NULL, private.demo_v2_at(p_day, 386, '17:05'),
    admin_id, 'tr1-receipt-1');
  PERFORM private.demo_v2_governance_revision(sid, tr1, 'gap_resolved', 'transfer', v_gap2,
    '{"status": "resolved", "resolution_kind": "recovered"}'::jsonb, 'Book returned and checked by the Secretary.', sec_id,
    private.demo_v2_at(p_day, 365, '18:00'));
  PERFORM private.demo_v2_governance_revision(sid, tr1, 'gap_resolved', 'transfer', v_gap1,
    '{"status": "resolved", "resolution_kind": "replaced"}'::jsonb, 'Bank confirmed the stop-payment instruction.', tres_id,
    private.demo_v2_at(p_day, 362, '15:00'));
  r2 := private.demo_v2_governance_receipt(sid, tr1, 'resolved', false, r1, private.demo_v2_at(p_day, 360, '11:00'), admin_id, 'tr1-receipt-2');

  -- T2: mid-term Treasurer handover in the earlier term.
  tr2 := private.demo_v2_governance_transfer(sid, t_old, 'Treasurer handover: Arvind Krishnamurthy to Anand Joshi', p_day - 600,
    'transferred', 1, private.demo_v2_at(p_day, 598, '17:00'), admin_id, private.demo_v2_at(p_day, 599, '10:00'), 'received',
    ARRAY[admin_mem, admin_mem, admin_mem, admin_mem, admin_mem, admin_mem, admin_mem], 'gm-transfer-treasurer');
  PERFORM private.demo_v2_governance_party(sid, tr2, a_old_tres1, 'outgoing', NULL, private.demo_v2_at(p_day, 597, '19:00'), admin_id);
  p_party := private.demo_v2_governance_party(sid, tr2, a_old_tres2, 'incoming', private.demo_v2_at(p_day, 596, '12:00'),
    private.demo_v2_at(p_day, 597, '19:30'), admin_id);
  PERFORM private.demo_v2_governance_item(sid, tr2, 'finance', 'manual', NULL, 'Cash book and bank statements',
    'Handed over in the society office.', 'available', NULL, admin_id, private.demo_v2_at(p_day, 599, '10:30'), 'tr2-item-books');
  PERFORM private.demo_v2_governance_item(sid, tr2, 'custody', 'manual', NULL, 'Cheque book and locker key',
    'One cheque book and the locker key.', 'available', NULL, admin_id, private.demo_v2_at(p_day, 599, '10:35'), 'tr2-item-cheque');
  INSERT INTO public.committee_transfer_replies (society_id, transfer_id, section_id, party_id, section_version, decision,
    replied_at, replied_by, client_request_id)
  SELECT sid, tr2, s.id, p_party, 2, 'received', private.demo_v2_at(p_day, 597, '19:30'), m.user_id,
    pg_catalog.md5(sid::text || 'tr2-reply-' || s.section_key)::uuid
  FROM public.committee_transfer_sections AS s
  JOIN public.committee_transfer_parties AS p ON p.id = p_party
  JOIN public.memberships AS m ON m.id = p.membership_id
  WHERE s.society_id = sid AND s.transfer_id = tr2;
  PERFORM private.demo_v2_governance_revision(sid, tr2, 'completed', 'transfer', tr2, '{"status": "transferred"}'::jsonb, NULL,
    admin_id, private.demo_v2_at(p_day, 596, '12:30'));
  r_t2 := private.demo_v2_governance_receipt(sid, tr2, 'transferred', false, NULL, private.demo_v2_at(p_day, 596, '12:35'), admin_id, 'tr2-receipt');

  -- T3: Joint Secretary vacancy, completed with one gap still open.
  tr3 := private.demo_v2_governance_transfer(sid, t_cur, 'Joint Secretary files after resignation', p_day - 200,
    'transferred_with_exceptions', 1, private.demo_v2_at(p_day, 198, '17:00'), admin_id, private.demo_v2_at(p_day, 199, '10:00'),
    'received', ARRAY[sec_mem, sec_mem, sec_mem, sec_mem, sec_mem, sec_mem, sec_mem], 'gm-transfer-joint-secretary');
  PERFORM private.demo_v2_governance_party(sid, tr3, a_js_old, 'outgoing', NULL, private.demo_v2_at(p_day, 197, '18:00'), admin_id);
  p_party := private.demo_v2_governance_party(sid, tr3, a_sec, 'continuing', private.demo_v2_at(p_day, 197, '18:30'),
    private.demo_v2_at(p_day, 197, '18:30'), admin_id);
  PERFORM private.demo_v2_governance_item(sid, tr3, 'records', 'manual', NULL, 'Visitor and complaint registers',
    'Physical registers kept by the Joint Secretary.', 'available', NULL, admin_id, private.demo_v2_at(p_day, 199, '10:30'), 'tr3-item-registers');
  PERFORM private.demo_v2_governance_item(sid, tr3, 'custody', 'manual', NULL, 'Notice board cabinet key',
    'Not returned yet.', 'unavailable', 'Key is with the former Joint Secretary, who is travelling.', admin_id,
    private.demo_v2_at(p_day, 199, '10:35'), 'tr3-item-key');
  SELECT id INTO v_rev FROM public.committee_transfer_sections WHERE society_id = sid AND transfer_id = tr3 AND section_key = 'custody';
  UPDATE public.committee_transfer_sections SET state = 'disputed' WHERE society_id = sid AND id = v_rev;
  INSERT INTO public.committee_transfer_replies (society_id, transfer_id, section_id, party_id, section_version, decision, note,
    replied_at, replied_by, client_request_id)
  VALUES (sid, tr3, v_rev, p_party, 2, 'disputed', 'Notice board cabinet key has not been returned.',
    private.demo_v2_at(p_day, 197, '18:30'), sec_id, pg_catalog.md5(sid::text || 'tr3-reply-custody')::uuid)
  RETURNING id INTO v_reply;
  INSERT INTO public.committee_transfer_gaps (society_id, transfer_id, section_id, reply_id, owner_membership_id, reason, due_on,
    status, version, client_request_id, created_at, created_by, updated_at, updated_by)
  VALUES (sid, tr3, v_rev, v_reply, sec_mem, 'Notice board cabinet key not returned by the former Joint Secretary.', p_day - 170,
    'open', 1, pg_catalog.md5(sid::text || 'tr3-gap-key')::uuid, private.demo_v2_at(p_day, 197, '19:00'), admin_id,
    private.demo_v2_at(p_day, 197, '19:00'), admin_id)
  RETURNING id INTO v_gap1;
  INSERT INTO public.committee_transfer_replies (society_id, transfer_id, section_id, party_id, section_version, decision,
    replied_at, replied_by, client_request_id)
  SELECT sid, tr3, s.id, p_party, 2, 'received', private.demo_v2_at(p_day, 197, '18:30'), sec_id,
    pg_catalog.md5(sid::text || 'tr3-reply-' || s.section_key)::uuid
  FROM public.committee_transfer_sections AS s WHERE s.society_id = sid AND s.transfer_id = tr3 AND s.section_key <> 'custody';
  PERFORM private.demo_v2_governance_revision(sid, tr3, 'gap_opened', 'transfer', v_gap1, '{"status": "open"}'::jsonb,
    'Notice board cabinet key not returned by the former Joint Secretary.', admin_id, private.demo_v2_at(p_day, 197, '19:00'));
  PERFORM private.demo_v2_governance_revision(sid, tr3, 'completed', 'transfer', tr3,
    '{"status": "transferred_with_exceptions"}'::jsonb, NULL, admin_id, private.demo_v2_at(p_day, 195, '12:00'));
  r3 := private.demo_v2_governance_receipt(sid, tr3, 'transferred_with_exceptions', false, NULL, private.demo_v2_at(p_day, 195, '12:05'),
    admin_id, 'tr3-receipt');
  -- Pending review to close the open gap as an exception.
  INSERT INTO public.committee_review_requests (society_id, kind, target_id, impact_snapshot, reason, status, initiated_by,
    version, client_request_id, created_at, updated_at)
  VALUES (sid, 'exception_close', v_gap1, '[{"kind": "gap", "label": "Notice board cabinet key"}]'::jsonb,
    'Lock has been replaced, so the old key no longer matters.', 'pending', admin_id, 1,
    pg_catalog.md5(sid::text || 'review-exception')::uuid, private.demo_v2_at(p_day, 9, '11:00'), private.demo_v2_at(p_day, 9, '11:00'))
  RETURNING id INTO v_rev;
  INSERT INTO public.committee_review_events (society_id, review_request_id, action, before, after, changed_by, changed_at, request_id)
  VALUES (sid, v_rev, 'requested', NULL, '{"reason": "Lock has been replaced, so the old key no longer matters."}'::jsonb, admin_id,
    private.demo_v2_at(p_day, 9, '11:00'), 'demo-seed');

  -- T4: outgoing executive member to the planned co-opted member (circulated, awaiting replies).
  tr4 := private.demo_v2_governance_transfer(sid, t_cur, 'Executive member handover: Rajesh Pillai to Kavya Srinath', p_day - 2,
    'circulated', 1, private.demo_v2_at(p_day, 3, '19:00'), admin_id, private.demo_v2_at(p_day, 5, '19:00'), 'offered',
    ARRAY[pres_mem, pres_mem, pres_mem, pres_mem, sec_mem, admin_mem, admin_mem], 'gm-transfer-exec');
  PERFORM private.demo_v2_governance_party(sid, tr4, a_rajesh, 'outgoing', NULL, NULL, admin_id);
  PERFORM private.demo_v2_governance_party(sid, tr4, a_kavya, 'incoming', NULL, NULL, admin_id);
  PERFORM private.demo_v2_governance_item(sid, tr4, 'open_work', 'manual', NULL, 'Sports day planning file',
    'Volunteer list and venue booking for the inter-tower sports day.', 'available', NULL, admin_id,
    private.demo_v2_at(p_day, 4, '19:00'), 'tr4-item-sports');
  PERFORM private.demo_v2_governance_item(sid, tr4, 'custody', 'manual', NULL, 'Clubhouse store room key', 'Single key.',
    'available', NULL, admin_id, private.demo_v2_at(p_day, 4, '19:05'), 'tr4-item-store');
  PERFORM private.demo_v2_governance_revision(sid, tr4, 'circulated', 'transfer', tr4, '{"status": "circulated"}'::jsonb, NULL,
    admin_id, private.demo_v2_at(p_day, 3, '19:00'));

  -- T5: preparation for the next term (draft).
  tr5 := private.demo_v2_governance_transfer(sid, t_next, 'Preparation for the next committee', v_start_cur + 730, 'draft', 1,
    NULL, admin_id, private.demo_v2_at(p_day, 15, '11:00'), 'draft',
    ARRAY[tres_mem, admin_mem, admin_mem, pres_mem, sec_mem, tres_mem, admin_mem], 'gm-transfer-next');
  PERFORM private.demo_v2_governance_item(sid, tr5, 'records', 'manual', NULL, 'Election file and voter list',
    'To be prepared by the returning officer.', 'available', NULL, admin_id, private.demo_v2_at(p_day, 15, '11:10'), 'tr5-item-election');

  -- Releases of the T1 handover pack in every status.
  INSERT INTO public.committee_review_requests (id, society_id, kind, target_id, impact_snapshot, reason, status, initiated_by,
    version, client_request_id, created_at, updated_at)
  VALUES (pg_catalog.md5(sid::text || 'review-release')::uuid, sid, 'release', pg_catalog.md5(sid::text || 'release-pending')::uuid,
    '[{"kind": "release", "label": "Handover receipt and index"}]'::jsonb,
    'Secretary needs the handover pack for the registrar filing.', 'pending', admin_id, 1,
    pg_catalog.md5(sid::text || 'review-release-key')::uuid, private.demo_v2_at(p_day, 4, '10:00'), private.demo_v2_at(p_day, 4, '10:00'));
  INSERT INTO public.committee_releases (id, society_id, transfer_id, receipt_id, recipient_party_id, recipient_membership_id, status,
    include_receipt, include_index, expires_at, revoked_at, revoked_by, review_request_id, selected_bytes, selected_files, version,
    client_request_id, created_at, created_by, updated_at, updated_by)
  SELECT pg_catalog.md5(sid::text || 'release-' || x.k)::uuid, sid, tr1, r2, x.party, p.membership_id, x.status, true, true,
    x.expires, x.revoked, CASE WHEN x.revoked IS NOT NULL THEN admin_id END,
    CASE WHEN x.status = 'pending_review' THEN pg_catalog.md5(sid::text || 'review-release')::uuid END, 0, 2,
    CASE WHEN x.status = 'preview' THEN 1 ELSE 2 END, pg_catalog.md5(sid::text || 'release-key-' || x.k)::uuid,
    x.created, admin_id, COALESCE(x.revoked, x.created), admin_id
  FROM (VALUES
    ('preview', p_cont, 'preview', NULL::timestamptz, NULL::timestamptz, private.demo_v2_at(p_day, 2, '10:00')),
    ('pending', p_in_sec, 'pending_review', NULL, NULL, private.demo_v2_at(p_day, 4, '10:00')),
    ('released', p_in_tres, 'released', private.demo_v2_at(p_day, -10, '23:59'), NULL, private.demo_v2_at(p_day, 20, '10:00')),
    ('revoked', p_out_tres, 'revoked', NULL, private.demo_v2_at(p_day, 340, '09:00'), private.demo_v2_at(p_day, 359, '10:00')),
    ('expired', p_in_pres, 'expired', NULL, NULL, private.demo_v2_at(p_day, 355, '10:00'))) AS x(k, party, status, expires, revoked, created)
  JOIN public.committee_transfer_parties AS p ON p.id = x.party;
  INSERT INTO public.committee_review_events (society_id, review_request_id, action, before, after, changed_by, changed_at, request_id)
  VALUES (sid, pg_catalog.md5(sid::text || 'review-release')::uuid, 'requested', NULL,
    '{"reason": "Secretary needs the handover pack for the registrar filing."}'::jsonb, admin_id, private.demo_v2_at(p_day, 4, '10:00'), 'demo-seed');
  INSERT INTO public.committee_release_items (society_id, release_id, item_kind, file_name, content_type, size_bytes, "position")
  SELECT sid, rel.id, x.kind, CASE WHEN x.kind = 'receipt_pdf' THEN 'committee-handover-' || pg_catalog.replace(rc.receipt_number, '/', '-') || '.pdf'
    ELSE 'committee-handover-index.pdf' END, 'application/pdf', 0, x.pos
  FROM public.committee_releases AS rel
  JOIN public.committee_transfer_receipts AS rc ON rc.id = rel.receipt_id
  CROSS JOIN (VALUES ('receipt_pdf', 1), ('index_pdf', 2)) AS x(kind, pos)
  WHERE rel.society_id = sid AND rel.transfer_id = tr1;
  INSERT INTO public.committee_release_downloads (society_id, release_id, item_id, requested_by, outcome, reason, request_id, created_at)
  SELECT sid, rel.id, item.id, m.user_id, x.outcome, x.reason, 'demo-seed', x.at
  FROM (VALUES
    ('released', 1, 'issued', NULL, private.demo_v2_at(p_day, 19, '20:00')),
    ('released', 2, 'issued', NULL, private.demo_v2_at(p_day, 19, '20:01')),
    ('revoked', 1, 'issued', NULL, private.demo_v2_at(p_day, 350, '09:00')),
    ('revoked', 1, 'denied', 'Release was revoked.', private.demo_v2_at(p_day, 330, '09:00')),
    ('expired', 2, 'unavailable', 'Release expired.', private.demo_v2_at(p_day, 300, '09:00'))) AS x(k, pos, outcome, reason, at)
  JOIN public.committee_releases AS rel ON rel.id = pg_catalog.md5(sid::text || 'release-' || x.k)::uuid
  JOIN public.committee_release_items AS item ON item.release_id = rel.id AND item."position" = x.pos
  JOIN public.memberships AS m ON m.id = rel.recipient_membership_id;
  FOR v_rel IN SELECT id FROM public.committee_releases WHERE society_id = sid AND transfer_id = tr1 LOOP
    PERFORM private.demo_v2_governance_revision(sid, tr1, 'release_prepared', 'transfer', v_rel, '{"files": 2}'::jsonb, NULL,
      admin_id, (SELECT created_at FROM public.committee_releases WHERE id = v_rel));
    PERFORM private.demo_v2_audit(sid, admin_id, 'admin', 'core.committee_release_prepare', 'committee_release', v_rel::text,
      (SELECT created_at FROM public.committee_releases WHERE id = v_rel), '{"files": 2}'::jsonb);
  END LOOP;
  PERFORM private.demo_v2_audit(sid, admin_id, 'admin', 'core.committee_release', 'committee_release',
    pg_catalog.md5(sid::text || 'release-released')::text, private.demo_v2_at(p_day, 20, '10:05'), '{"status": "released"}'::jsonb);
  PERFORM private.demo_v2_audit(sid, admin_id, 'admin', 'core.committee_release', 'committee_release',
    pg_catalog.md5(sid::text || 'release-revoked')::text, private.demo_v2_at(p_day, 359, '10:05'), '{"status": "released"}'::jsonb);
  PERFORM private.demo_v2_audit(sid, admin_id, 'admin', 'core.committee_release', 'committee_release',
    pg_catalog.md5(sid::text || 'release-expired')::text, private.demo_v2_at(p_day, 355, '10:05'), '{"status": "released"}'::jsonb);
  PERFORM private.demo_v2_audit(sid, admin_id, 'admin', 'core.committee_release_revoke', 'committee_release',
    pg_catalog.md5(sid::text || 'release-revoked')::text, private.demo_v2_at(p_day, 340, '09:00'), '{"status": "revoked"}'::jsonb,
    '{"status": "released"}'::jsonb, 'Outgoing Treasurer no longer needs the pack after audit sign-off.');
  PERFORM private.demo_v2_governance_revision(sid, tr1, 'release_revoked', 'transfer', pg_catalog.md5(sid::text || 'release-revoked')::uuid,
    '{"status": "revoked"}'::jsonb, 'Outgoing Treasurer no longer needs the pack after audit sign-off.', admin_id,
    private.demo_v2_at(p_day, 340, '09:00'));

  -- Custody checks for the Treasurer, and the remaining review kinds.
  INSERT INTO public.committee_review_requests (id, society_id, kind, target_id, impact_snapshot, reason, status, initiated_by,
    updated_by, reviewed_by, reviewed_at, decision_note, version, client_request_id, created_at, updated_at) VALUES
    (pg_catalog.md5(sid::text || 'review-custody')::uuid, sid, 'custody', pg_catalog.md5(sid::text || 'custody-pending-review')::uuid,
      '[{"kind": "custody", "label": "Bank mandates"}]'::jsonb, 'Second signatory mandate letter needs an independent check.',
      'pending', admin_id, NULL, NULL, NULL, NULL, 1, pg_catalog.md5(sid::text || 'review-custody-key')::uuid,
      private.demo_v2_at(p_day, 5, '12:00'), private.demo_v2_at(p_day, 5, '12:00')),
    (pg_catalog.md5(sid::text || 'review-reelection')::uuid, sid, 're_election', a_tres, '[]'::jsonb,
      'Treasurer re-election plan for the next term needs committee review.', 'rejected', admin_id, pres_id, pres_id,
      private.demo_v2_at(p_day, 60, '20:00'), 'Too early; revisit when the election is notified.', 2,
      pg_catalog.md5(sid::text || 'review-reelection-key')::uuid, private.demo_v2_at(p_day, 62, '11:00'), private.demo_v2_at(p_day, 60, '20:00')),
    (pg_catalog.md5(sid::text || 'review-cancelled')::uuid, sid, 'release', pg_catalog.md5(sid::text || 'release-preview')::uuid,
      '[]'::jsonb, 'Raised by mistake for the preview pack.', 'cancelled', admin_id, admin_id, admin_id,
      private.demo_v2_at(p_day, 2, '10:30'), 'Withdrawn by the requester.', 2, pg_catalog.md5(sid::text || 'review-cancelled-key')::uuid,
      private.demo_v2_at(p_day, 2, '10:10'), private.demo_v2_at(p_day, 2, '10:30'));
  INSERT INTO public.committee_review_events (society_id, review_request_id, action, before, after, changed_by, changed_at, request_id) VALUES
    (sid, pg_catalog.md5(sid::text || 'review-custody')::uuid, 'requested', NULL, '{"kind": "custody"}'::jsonb, admin_id,
      private.demo_v2_at(p_day, 5, '12:00'), 'demo-seed'),
    (sid, pg_catalog.md5(sid::text || 'review-reelection')::uuid, 'requested', NULL, '{"kind": "re_election"}'::jsonb, admin_id,
      private.demo_v2_at(p_day, 62, '11:00'), 'demo-seed'),
    (sid, pg_catalog.md5(sid::text || 'review-reelection')::uuid, 'rejected', '{"status": "pending"}'::jsonb,
      '{"status": "rejected"}'::jsonb, pres_id, private.demo_v2_at(p_day, 60, '20:00'), 'demo-seed'),
    (sid, pg_catalog.md5(sid::text || 'review-cancelled')::uuid, 'requested', NULL, '{"kind": "release"}'::jsonb, admin_id,
      private.demo_v2_at(p_day, 2, '10:10'), 'demo-seed'),
    (sid, pg_catalog.md5(sid::text || 'review-cancelled')::uuid, 'cancelled', '{"status": "pending"}'::jsonb,
      '{"status": "cancelled"}'::jsonb, admin_id, private.demo_v2_at(p_day, 2, '10:30'), 'demo-seed');
  PERFORM private.demo_v2_audit(sid, pres_id, 'committee', 'core.committee_release_review', 'committee_release',
    pg_catalog.md5(sid::text || 'release-preview')::text, private.demo_v2_at(p_day, 2, '10:30'), '{"status": "cancelled"}'::jsonb);

  INSERT INTO public.committee_custody_checks (id, society_id, appointment_id, transfer_id, period_key, item_scope, checked_on, due_on,
    status, finding, review_request_id, recorded_at, recorded_by, version, client_request_id, created_at, created_by, updated_at, updated_by)
  SELECT CASE WHEN x.status = 'pending_review' THEN pg_catalog.md5(sid::text || 'custody-pending-review')::uuid
      ELSE pg_catalog.md5(sid::text || 'custody-' || x.k)::uuid END,
    sid, a_tres, x.tr, x.period, x.scope, p_day - x.checked, p_day - x.due, x.status, x.finding,
    CASE WHEN x.status = 'pending_review' THEN pg_catalog.md5(sid::text || 'review-custody')::uuid END,
    CASE WHEN x.status <> 'pending' THEN private.demo_v2_at(p_day, x.checked, '17:00') END,
    CASE WHEN x.status <> 'pending' THEN tres_id END, 1, pg_catalog.md5(sid::text || 'custody-key-' || x.k)::uuid,
    private.demo_v2_at(p_day, x.checked + 5, '10:00'), admin_id, private.demo_v2_at(p_day, x.checked, '17:00'), admin_id
  FROM (VALUES
    ('h1-keys', tr1, 'handover', 'keys', 392, 385, 'checked', 'All 14 keys present on the key board.'),
    ('h1-devices', tr1, 'handover', 'devices', 392, 385, 'missing', 'Office laptop charger missing; replacement ordered.'),
    ('q-accounts', NULL::uuid, 'quarter-' || pg_catalog.to_char(p_day - 10, 'YYYY-"Q"Q'), 'accounts', 10, 0, 'pending', NULL),
    ('q-mandates', NULL::uuid, 'quarter-' || pg_catalog.to_char(p_day - 10, 'YYYY-"Q"Q'), 'mandates', 5, 2, 'pending_review',
      'Second signatory mandate letter submitted; awaiting independent check.'))
    AS x(k, tr, period, scope, checked, due, status, finding);

  -- Action plans.
  INSERT INTO public.committee_action_plans (society_id, name, start_on, notes, version, client_request_id, created_at, created_by,
    updated_at, updated_by)
  VALUES (sid, 'First-year priorities for the new committee', v_start_cur + 7,
    'Agreed at the first committee meeting after the election.', 1, pg_catalog.md5(sid::text || 'plan-first-year')::uuid,
    private.demo_v2_at(p_day, 393, '21:00'), pres_id, private.demo_v2_at(p_day, 393, '21:00'), pres_id)
  RETURNING id INTO v_plan;
  PERFORM private.demo_v2_audit(sid, pres_id, 'committee', 'core.action_plan.create', 'committee_action_plan', v_plan::text,
    private.demo_v2_at(p_day, 393, '21:00'), '{"name": "First-year priorities for the new committee"}'::jsonb);
  INSERT INTO public.committee_action_plan_tasks (society_id, plan_id, title, category, priority, owner_membership_id, start_day,
    end_day, status, progress, notes, evidence_url, meeting_action_item_id, version, client_request_id, created_at, created_by,
    updated_at, updated_by, deleted_at, deleted_by, deletion_reason)
  SELECT sid, v_plan, x.title, x.cat, x.pri, x.owner, x.s, x.e, x.status, x.progress, x.notes, x.url,
    CASE WHEN x.k = 'solar' THEN (p_ids ->> 'action_solar')::uuid END, 1, pg_catalog.md5(sid::text || 'task-' || x.k)::uuid,
    private.demo_v2_at(p_day, 393, '21:05'), pres_id, private.demo_v2_at(p_day, x.upd, '18:00'), pres_id,
    CASE WHEN x.k = 'dropped' THEN private.demo_v2_at(p_day, 300, '18:00') END, CASE WHEN x.k = 'dropped' THEN pres_id END,
    CASE WHEN x.k = 'dropped' THEN 'Covered by the lift modernisation project instead.' END
  FROM (VALUES
    ('audit', 'Close the statutory audit for the last year', 'finance', 'high', tres_mem, 1, 60, 'done', 100,
      'Audit report adopted at the AGM.', NULL::text, 290),
    ('fire', 'Renew fire NOC before expiry', 'compliance', 'high', admin_mem, 300, 390, 'in_progress', 40,
      'Inspection date requested from KSFES.', 'https://ksfes.karnataka.gov.in', 15),
    ('solar', 'Rooftop solar feasibility', 'operations', 'medium', pres_mem, 90, 240, 'blocked', 30,
      'Waiting for two more quotes.', NULL, 120),
    ('app', 'Move all residents to the Homeish app', 'technology', 'medium', sec_mem, 15, 120, 'done', 100, NULL, NULL, 280),
    ('cctv', 'CCTV coverage review for the basement', 'safety', 'low', admin_mem, 400, 500, 'not_started', 0, NULL, NULL, 393),
    ('newsletter', 'Quarterly newsletter', 'communication', 'low', sec_mem, 30, 400, 'in_progress', 50, 'Two issues sent.', NULL, 100),
    ('dropped', 'Replace lift ropes in Aster tower', 'operations', 'high', pres_mem, 60, 120, 'not_started', 0, NULL, NULL, 300))
    AS x(k, title, cat, pri, owner, s, e, status, progress, notes, url, upd)
  WHERE x.k <> 'solar' OR p_ids ->> 'action_solar' IS NOT NULL;
  FOR v_rev IN SELECT id FROM public.committee_action_plan_tasks WHERE society_id = sid AND plan_id = v_plan LOOP
    PERFORM private.demo_v2_audit(sid, pres_id, 'committee', 'core.action_plan.task_create', 'committee_action_plan_task', v_rev::text,
      private.demo_v2_at(p_day, 393, '21:05'), '{"version": 1}'::jsonb);
  END LOOP;
  PERFORM private.demo_v2_audit(sid, pres_id, 'committee', 'core.action_plan.task_remove', 'committee_action_plan_task',
    pg_catalog.md5(sid::text || 'task-dropped')::text, private.demo_v2_at(p_day, 300, '18:00'), '{"removed": true}'::jsonb, NULL,
    'Covered by the lift modernisation project instead.');

  INSERT INTO public.committee_action_plans (society_id, name, start_on, notes, archived_at, archived_by, version, client_request_id,
    created_at, created_by, updated_at, updated_by)
  VALUES (sid, 'Monsoon readiness', p_day - 200, 'Seasonal checklist.', private.demo_v2_at(p_day, 90, '10:00'), admin_id, 2,
    pg_catalog.md5(sid::text || 'plan-monsoon')::uuid, private.demo_v2_at(p_day, 205, '10:00'), admin_id,
    private.demo_v2_at(p_day, 90, '10:00'), admin_id)
  RETURNING id INTO v_plan;
  INSERT INTO public.committee_action_plan_tasks (society_id, plan_id, title, category, priority, owner_membership_id, start_day,
    end_day, status, progress, version, client_request_id, created_at, created_by, updated_at, updated_by) VALUES
    (sid, v_plan, 'Desilt storm-water drains', 'operations', 'high', admin_mem, 1, 20, 'done', 100, 1,
      pg_catalog.md5(sid::text || 'task-drains')::uuid, private.demo_v2_at(p_day, 205, '10:05'), admin_id, private.demo_v2_at(p_day, 180, '10:00'), admin_id),
    (sid, v_plan, 'Check terrace waterproofing in Cedar tower', 'operations', 'medium', admin_mem, 10, 40, 'done', 100, 1,
      pg_catalog.md5(sid::text || 'task-terrace')::uuid, private.demo_v2_at(p_day, 205, '10:06'), admin_id, private.demo_v2_at(p_day, 165, '10:00'), admin_id);
  PERFORM private.demo_v2_audit(sid, admin_id, 'admin', 'core.action_plan.create', 'committee_action_plan', v_plan::text,
    private.demo_v2_at(p_day, 205, '10:00'), '{"name": "Monsoon readiness"}'::jsonb);
  PERFORM private.demo_v2_audit(sid, admin_id, 'admin', 'core.action_plan.archive', 'committee_action_plan', v_plan::text,
    private.demo_v2_at(p_day, 90, '10:00'), '{"archived": true}'::jsonb);
END;
$$;
REVOKE ALL ON FUNCTION private.demo_v2_governance_committee(jsonb, date, jsonb) FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION private.demo_v2_governance_nominate(
  p_society uuid, p_election uuid, p_post uuid, p_unit jsonb, p_status text, p_reason text,
  p_at timestamptz, p_decided timestamptz, p_decider uuid, p_seconder_declines boolean
)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_id uuid;
  v_user uuid := (p_unit -> 'primary' ->> 'userId')::uuid;
  v_unit uuid := (p_unit ->> 'id')::uuid;
BEGIN
  INSERT INTO public.poll_election_nominations (society_id, election_id, post_id, candidate_user_id, unit_id, status,
    decision_reason, decided_at, decided_by, withdrawn_at, created_at)
  VALUES (p_society, p_election, p_post, v_user, v_unit, p_status,
    CASE WHEN p_status = 'rejected' THEN p_reason END,
    CASE WHEN p_status IN ('accepted', 'rejected') THEN p_decided END,
    CASE WHEN p_status IN ('accepted', 'rejected') THEN p_decider END,
    CASE WHEN p_status = 'withdrawn' THEN p_decided END, p_at)
  RETURNING id INTO v_id;
  INSERT INTO public.poll_election_supporters (society_id, election_id, nomination_id, supporter_user_id, kind, status,
    responded_at)
  SELECT p_society, p_election, v_id, s.user_id, k.kind,
    CASE WHEN k.kind = 'seconder' AND p_seconder_declines THEN 'declined' ELSE 'confirmed' END,
    p_at + (k.n || ' hours')::interval
  FROM (VALUES ('proposer', 1), ('seconder', 2)) AS k(kind, n)
  CROSS JOIN LATERAL (
    SELECT voter.user_id FROM public.poll_election_voters AS voter
    WHERE voter.society_id = p_society AND voter.election_id = p_election AND voter.unit_id <> v_unit
      AND voter.removed_at IS NULL
    ORDER BY pg_catalog.md5(voter.unit_id::text || v_id::text) OFFSET k.n - 1 LIMIT 1
  ) AS s;
  IF p_status IN ('accepted', 'rejected') THEN
    INSERT INTO public.poll_election_scrutiny_events (society_id, election_id, nomination_id, decision, reason,
      created_at, created_by)
    VALUES (p_society, p_election, v_id, p_status, CASE WHEN p_status = 'rejected' THEN p_reason END, p_decided,
      p_decider);
  END IF;
  PERFORM private.demo_v2_audit(p_society, v_user, 'resident', 'poll.official_election.nomination.submit',
    'poll_election', p_election::text, p_at, pg_catalog.jsonb_build_object('nominationId', v_id, 'postId', p_post));
  RETURN v_id;
END;
$$;
REVOKE ALL ON FUNCTION private.demo_v2_governance_nominate(uuid, uuid, uuid, jsonb, text, text, timestamptz,
  timestamptz, uuid, boolean) FROM PUBLIC, anon, authenticated, service_role;

-- Official elections (Green Meadows): the declared 2025 committee election, an older show-of-hands
-- result recorded from outside the app, a cancelled by-election and the next election in planning.
CREATE FUNCTION private.demo_v2_governance_elections(p_ctx jsonb, p_day date, p_ids jsonb)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  sid uuid := (p_ctx ->> 'societyId')::uuid;
  admin_id uuid := (p_ctx -> 'admin' ->> 'userId')::uuid;
  u_harish jsonb := private.demo_v2_governance_unit(p_ctx, 'A-1001');
  u_deepa jsonb := private.demo_v2_governance_unit(p_ctx, 'C-801');
  u_suresh jsonb := private.demo_v2_governance_unit(p_ctx, 'B-301');
  u_rekha jsonb := private.demo_v2_governance_unit(p_ctx, 'A-502');
  u_rajesh jsonb := private.demo_v2_governance_unit(p_ctx, 'A-701');
  u_ravi jsonb := private.demo_v2_governance_unit(p_ctx, 'B-101');
  u_thomas jsonb := private.demo_v2_governance_unit(p_ctx, 'A-301');
  u_anand jsonb := private.demo_v2_governance_unit(p_ctx, 'B-302');
  u_arvind jsonb := private.demo_v2_governance_unit(p_ctx, 'A-403');
  u_venkatesh jsonb := private.demo_v2_governance_unit(p_ctx, 'A-101');
  u_officer jsonb := private.demo_v2_governance_unit(p_ctx, 'A-203');
  officer_id uuid;
  v_settings jsonb;
  e_main uuid; e_old uuid; e_cancel uuid; e_next uuid;
  p_pres uuid; p_sec uuid; p_tres uuid; p_exec uuid;
  v_removed uuid;
  v_inserted integer;
  v_turnout integer;
  v_doc uuid;
  v_d1 uuid; v_d2 uuid;
  v_year text := EXTRACT(YEAR FROM p_day - 402)::text;
  v_exp record;
  v_notice uuid;
  v_link_n integer := 0;  v_i integer;
  v_title text;
BEGIN
  IF (SELECT count(*) FROM pg_catalog.pg_proc AS proc
      JOIN pg_catalog.pg_namespace AS ns ON ns.oid = proc.pronamespace
      WHERE ns.nspname = 'private'
        AND proc.proname IN ('poll_election_no_delete', 'poll_election_post_delete_guard', 'poll_election_enabled_guard')
        AND proc.prosrc LIKE '%demo_reset_delete_allowed%') < 3 THEN
    -- Without a reset bypass on these guards the next demo reset could never delete the election rows.
    RAISE NOTICE 'demo_v2_governance: election guards have no demo reset bypass; official elections skipped.';
    RETURN;
  END IF;
  IF u_harish IS NULL OR u_deepa IS NULL OR u_suresh IS NULL OR u_rekha IS NULL OR u_rajesh IS NULL
    OR u_ravi IS NULL OR u_thomas IS NULL OR u_anand IS NULL OR u_arvind IS NULL OR u_venkatesh IS NULL THEN
    RAISE NOTICE 'demo_v2_governance: election candidate flats missing; official elections skipped.';
    RETURN;
  END IF;
  officer_id := COALESCE((u_officer -> 'primary' ->> 'userId')::uuid, admin_id);

  -- Switch official voting on, as poll_official_voting_set does.
  SELECT settings INTO v_settings FROM public.module_configs WHERE society_id = sid AND module_key = 'poll';
  UPDATE public.module_configs SET settings = COALESCE(v_settings, '{}'::jsonb)
      || '{"official_voting_enabled": true, "official_legal_type": "apartment_association", "dispute_window_days": 5, "nomination_supporters_enabled": true, "multi_post_win_rule": "returning_officer"}'::jsonb,
    updated_by = admin_id
  WHERE society_id = sid AND module_key = 'poll';
  INSERT INTO public.poll_official_settings_events (society_id, enabled, legal_type, confirmation_text, created_at,
    created_by, client_request_id)
  VALUES (sid, true, 'apartment_association',
    'Our registered rules allow online voting for committee elections and I am authorised to switch this on.',
    private.demo_v2_at(p_day, 460, '10:00'), admin_id, pg_catalog.md5(sid::text || 'election-official-on')::uuid);
  PERFORM private.demo_v2_audit(sid, admin_id, 'admin', 'poll.official_voting.set', 'poll_settings', sid::text,
    private.demo_v2_at(p_day, 460, '10:00'), '{"enabled": true, "legalType": "apartment_association"}'::jsonb);

  -- Committee election, declared and closed.
  v_title := 'Managing committee election ' || v_year;
  INSERT INTO public.poll_elections (society_id, title, legal_type, stage, source, nominations_open_at,
    nominations_close_at, voting_opens_at, voting_closes_at, dispute_window_days, multi_post_win_rule,
    nomination_supporters_enabled, revision, client_request_id, created_at, created_by, updated_at, updated_by,
    counted_at, declared_at, closed_at)
  VALUES (sid, v_title, 'apartment_association', 'closed', 'in_app', private.demo_v2_at(p_day, 440, '09:00'),
    private.demo_v2_at(p_day, 430, '18:00'), private.demo_v2_at(p_day, 412, '07:00'),
    private.demo_v2_at(p_day, 405, '17:00'), 5, 'returning_officer', true, 9,
    pg_catalog.md5(sid::text || 'election-main')::uuid, private.demo_v2_at(p_day, 458, '11:00'), admin_id,
    private.demo_v2_at(p_day, 395, '10:00'), admin_id, private.demo_v2_at(p_day, 405, '18:30'),
    private.demo_v2_at(p_day, 402, '11:00'), private.demo_v2_at(p_day, 395, '10:00'))
  RETURNING id INTO e_main;
  INSERT INTO public.poll_election_posts (society_id, election_id, name, seats, position, balloted)
  VALUES (sid, e_main, 'President', 1, 1, true) RETURNING id INTO p_pres;
  INSERT INTO public.poll_election_posts (society_id, election_id, name, seats, position, balloted)
  VALUES (sid, e_main, 'Secretary', 1, 2, false) RETURNING id INTO p_sec;
  INSERT INTO public.poll_election_posts (society_id, election_id, name, seats, position, balloted)
  VALUES (sid, e_main, 'Treasurer', 1, 3, true) RETURNING id INTO p_tres;
  INSERT INTO public.poll_election_posts (society_id, election_id, name, seats, position, balloted)
  VALUES (sid, e_main, 'Executive member', 2, 4, true) RETURNING id INTO p_exec;
  PERFORM private.demo_v2_audit(sid, admin_id, 'admin', 'poll.official_election.create', 'poll_election',
    e_main::text, private.demo_v2_at(p_day, 458, '11:00'),
    pg_catalog.jsonb_build_object('title', v_title, 'postCount', 4));

  -- Returning officer: the first invitee could not serve, a resident took over.
  INSERT INTO public.poll_election_officers (society_id, election_id, invited_email, created_at, created_by,
    client_request_id, revoked_at, revoked_by, revoke_reason)
  VALUES (sid, e_main, 'returning.officer.advocate@demo.homeish.invalid', private.demo_v2_at(p_day, 457, '12:00'),
    admin_id, pg_catalog.md5(sid::text || 'election-officer-1')::uuid, private.demo_v2_at(p_day, 452, '17:00'),
    admin_id, 'Could not take up the role because of a court calendar clash in the voting week.');
  PERFORM private.demo_v2_audit(sid, admin_id, 'admin', 'poll.official_election.officer.assign', 'poll_election',
    e_main::text, private.demo_v2_at(p_day, 457, '12:00'), '{"kind": "invited"}'::jsonb);
  PERFORM private.demo_v2_audit(sid, admin_id, 'admin', 'poll.official_election.officer.revoke', 'poll_election',
    e_main::text, private.demo_v2_at(p_day, 452, '17:00'),
    '{"reason": "Could not take up the role because of a court calendar clash in the voting week."}'::jsonb);
  INSERT INTO public.poll_election_officers (society_id, election_id, profile_id, accepted_at, conflict_confirmed_at,
    created_at, created_by, client_request_id)
  VALUES (sid, e_main, officer_id, private.demo_v2_at(p_day, 450, '20:00'), private.demo_v2_at(p_day, 450, '20:01'),
    private.demo_v2_at(p_day, 451, '10:00'), admin_id, pg_catalog.md5(sid::text || 'election-officer-2')::uuid);
  PERFORM private.demo_v2_audit(sid, admin_id, 'admin', 'poll.official_election.officer.assign', 'poll_election',
    e_main::text, private.demo_v2_at(p_day, 451, '10:00'),
    pg_catalog.jsonb_build_object('kind', 'resident', 'profileId', officer_id));
  PERFORM private.demo_v2_audit(sid, officer_id, 'resident', 'poll.official_election.officer.confirm', 'poll_election',
    e_main::text, private.demo_v2_at(p_day, 450, '20:01'), '{"conflictConfirmed": true}'::jsonb);

  INSERT INTO public.poll_election_helpers (society_id, election_id, name, role_name, created_at, created_by)
  VALUES (sid, e_main, 'Shwetha Manjunath', 'Polling assistant', private.demo_v2_at(p_day, 449, '10:00'), officer_id),
    (sid, e_main, 'Imtiaz Siddiqui', 'Help desk for senior residents', private.demo_v2_at(p_day, 449, '10:00'), officer_id);
  PERFORM private.demo_v2_audit(sid, officer_id, 'resident', 'poll.official_election.helpers.save', 'poll_election',
    e_main::text, private.demo_v2_at(p_day, 449, '10:00'), '{"count": 2}'::jsonb);
  INSERT INTO public.poll_election_activities (society_id, election_id, title, owner_name, planned_on, actual_on,
    status, note, position, client_request_id, created_by, created_at)
  SELECT sid, e_main, x.title, x.owner, p_day - x.planned, CASE WHEN x.status = 'done' THEN p_day - x.planned END,
    x.status, x.note, x.pos, pg_catalog.md5(sid::text || 'election-activity-' || x.pos)::uuid, officer_id,
    private.demo_v2_at(p_day, 449, '11:00')
  FROM (VALUES
    (1, 'Publish election notice on the notice board and app', 'Returning officer', 445, 'done', NULL::text),
    (2, 'Freeze the voter list (one vote per flat)', 'Returning officer', 441, 'done', NULL),
    (3, 'Scrutiny of nominations', 'Returning officer', 429, 'done', NULL),
    (4, 'Candidates'' meet in the clubhouse', 'Secretary (outgoing)', 418, 'done', 'Held on Saturday evening; about 60 residents came.'),
    (5, 'Paper ballot booth for residents without the app', 'Polling assistant', 406, 'not_needed',
      'Every voter who asked was helped to vote in the app at the help desk instead.'),
    (6, 'Declare results and hand over charge', 'Returning officer', 402, 'done', NULL)
  ) AS x(pos, title, owner, planned, status, note);
  PERFORM private.demo_v2_audit(sid, officer_id, 'resident', 'poll.official_election.activities.save', 'poll_election',
    e_main::text, private.demo_v2_at(p_day, 449, '11:00'), '{"count": 6}'::jsonb);

  -- Voter list: the earliest active owner of each flat, as poll_election_voters_init picks it.
  INSERT INTO public.poll_election_voters (society_id, election_id, unit_id, membership_id, user_id, occupancy_id,
    voter_name, unit_label, source, created_at, created_by)
  SELECT DISTINCT ON (occupant.unit_id) sid, e_main, occupant.unit_id, occupant.membership_id, membership.user_id,
    occupant.id, profile.full_name, COALESCE(block.name || '-', '') || unit.number, 'earliest_owner',
    private.demo_v2_at(p_day, 445, '10:00'), admin_id
  FROM public.unit_occupants AS occupant
  JOIN public.memberships AS membership ON membership.society_id = occupant.society_id AND membership.id = occupant.membership_id
  JOIN public.profiles AS profile ON profile.id = membership.user_id
  JOIN public.units AS unit ON unit.society_id = occupant.society_id AND unit.id = occupant.unit_id
  LEFT JOIN public.blocks AS block ON block.society_id = unit.society_id AND block.id = unit.block_id
  WHERE occupant.society_id = sid AND occupant.status = 'active' AND occupant.relationship = 'owner'
    AND membership.status = 'active'
  ORDER BY occupant.unit_id, occupant.started_at, occupant.created_at, occupant.id;
  GET DIAGNOSTICS v_inserted = ROW_COUNT;
  INSERT INTO public.poll_election_voter_events (society_id, election_id, unit_id, action, after_data, created_at,
    created_by)
  SELECT sid, e_main, voter.unit_id, 'created', pg_catalog.jsonb_build_object('voterUserId', voter.user_id,
      'voterName', voter.voter_name, 'unitLabel', voter.unit_label, 'source', voter.source),
    private.demo_v2_at(p_day, 445, '10:00'), admin_id
  FROM public.poll_election_voters AS voter WHERE voter.society_id = sid AND voter.election_id = e_main;
  PERFORM private.demo_v2_audit(sid, admin_id, 'admin', 'poll.official_election.voters.init', 'poll_election',
    e_main::text, private.demo_v2_at(p_day, 445, '10:00'), pg_catalog.jsonb_build_object('inserted', v_inserted));

  SELECT voter.unit_id INTO v_removed FROM public.poll_election_voters AS voter
  WHERE voter.society_id = sid AND voter.election_id = e_main
    AND voter.user_id NOT IN (SELECT (x -> 'primary' ->> 'userId')::uuid FROM pg_catalog.jsonb_array_elements(
      pg_catalog.jsonb_build_array(u_harish, u_deepa, u_suresh, u_rekha, u_rajesh, u_ravi, u_thomas, u_anand, u_arvind,
        u_venkatesh)) AS x)
    AND voter.user_id <> officer_id
  ORDER BY pg_catalog.md5(voter.unit_id::text) LIMIT 1;
  UPDATE public.poll_election_voters SET removed_at = private.demo_v2_at(p_day, 442, '16:00'),
    removal_reason = 'Share certificate is under transfer after a family partition; the flat will vote again once the register is updated.',
    revision = 2
  WHERE society_id = sid AND election_id = e_main AND unit_id = v_removed;
  INSERT INTO public.poll_election_voter_events (society_id, election_id, unit_id, action, before_data, after_data,
    reason, created_at, created_by)
  VALUES (sid, e_main, v_removed, 'removed', '{"removed": false}'::jsonb, '{"removed": true}'::jsonb,
    'Share certificate is under transfer after a family partition; the flat will vote again once the register is updated.',
    private.demo_v2_at(p_day, 442, '16:00'), admin_id);
  PERFORM private.demo_v2_audit(sid, admin_id, 'admin', 'poll.official_election.voter.remove', 'poll_election',
    e_main::text, private.demo_v2_at(p_day, 442, '16:00'), pg_catalog.jsonb_build_object('unitId', v_removed));
  INSERT INTO public.poll_election_voter_events (society_id, election_id, unit_id, action, created_at, created_by)
  SELECT sid, e_main, voter.unit_id, 'locked', private.demo_v2_at(p_day, 440, '09:00'), admin_id
  FROM public.poll_election_voters AS voter
  WHERE voter.society_id = sid AND voter.election_id = e_main AND voter.removed_at IS NULL;
  PERFORM private.demo_v2_audit(sid, admin_id, 'admin', 'poll.official_election.stage.advance', 'poll_election',
    e_main::text, private.demo_v2_at(p_day, 440, '09:00'), '{"from": "planning", "to": "nominations_open"}'::jsonb);

  -- Nominations: one withdrawn before scrutiny, one rejected at scrutiny.
  PERFORM private.demo_v2_governance_nominate(sid, e_main, p_pres, u_harish, 'accepted', NULL,
    private.demo_v2_at(p_day, 438, '20:15'), private.demo_v2_at(p_day, 429, '11:00'), officer_id, false);
  PERFORM private.demo_v2_governance_nominate(sid, e_main, p_pres, u_ravi, 'accepted', NULL,
    private.demo_v2_at(p_day, 436, '09:40'), private.demo_v2_at(p_day, 429, '11:05'), officer_id, false);
  PERFORM private.demo_v2_governance_nominate(sid, e_main, p_sec, u_deepa, 'accepted', NULL,
    private.demo_v2_at(p_day, 437, '21:00'), private.demo_v2_at(p_day, 429, '11:10'), officer_id, false);
  PERFORM private.demo_v2_governance_nominate(sid, e_main, p_sec, u_thomas, 'withdrawn', NULL,
    private.demo_v2_at(p_day, 439, '10:30'), private.demo_v2_at(p_day, 431, '19:00'), officer_id, false);
  PERFORM private.demo_v2_governance_nominate(sid, e_main, p_tres, u_suresh, 'accepted', NULL,
    private.demo_v2_at(p_day, 435, '18:20'), private.demo_v2_at(p_day, 429, '11:15'), officer_id, false);
  PERFORM private.demo_v2_governance_nominate(sid, e_main, p_tres, u_anand, 'accepted', NULL,
    private.demo_v2_at(p_day, 432, '22:10'), private.demo_v2_at(p_day, 429, '11:20'), officer_id, false);
  PERFORM private.demo_v2_governance_nominate(sid, e_main, p_exec, u_rekha, 'accepted', NULL,
    private.demo_v2_at(p_day, 437, '08:45'), private.demo_v2_at(p_day, 429, '11:25'), officer_id, false);
  PERFORM private.demo_v2_governance_nominate(sid, e_main, p_exec, u_rajesh, 'accepted', NULL,
    private.demo_v2_at(p_day, 434, '19:30'), private.demo_v2_at(p_day, 429, '11:30'), officer_id, false);
  PERFORM private.demo_v2_governance_nominate(sid, e_main, p_exec, u_arvind, 'accepted', NULL,
    private.demo_v2_at(p_day, 433, '07:50'), private.demo_v2_at(p_day, 429, '11:35'), officer_id, false);
  PERFORM private.demo_v2_governance_nominate(sid, e_main, p_exec, u_venkatesh, 'rejected',
    'The seconder declined to support the nomination and no other seconder was named before nominations closed.',
    private.demo_v2_at(p_day, 431, '23:10'), private.demo_v2_at(p_day, 429, '11:40'), officer_id, true);
  PERFORM private.demo_v2_audit(sid, officer_id, 'resident', 'poll.official_election.stage.advance', 'poll_election',
    e_main::text, private.demo_v2_at(p_day, 430, '18:00'), '{"from": "nominations_open", "to": "scrutiny"}'::jsonb);
  PERFORM private.demo_v2_audit(sid, officer_id, 'resident', 'poll.official_election.stage.advance', 'poll_election',
    e_main::text, private.demo_v2_at(p_day, 427, '10:00'), '{"from": "scrutiny", "to": "candidates_published"}'::jsonb);
  PERFORM private.demo_v2_audit(sid, officer_id, 'resident', 'poll.official_election.stage.advance', 'poll_election',
    e_main::text, private.demo_v2_at(p_day, 412, '07:00'), '{"from": "candidates_published", "to": "voting"}'::jsonb);

  -- Turnout (about 70% of eligible flats) and counted results; NOTA rows carry no candidate.
  INSERT INTO public.poll_election_participation (society_id, election_id, unit_id, accepted_at)
  SELECT sid, e_main, voter.unit_id, private.demo_v2_at(p_day, 412, '07:00')
    + ((abs(pg_catalog.hashtext(voter.unit_id::text || 'turnout')) % 9600) || ' minutes')::interval
  FROM public.poll_election_voters AS voter
  WHERE voter.society_id = sid AND voter.election_id = e_main AND voter.removed_at IS NULL
    AND (abs(pg_catalog.hashtext(voter.unit_id::text || 'vote')) % 10 < 7
      OR voter.unit_id IN ((u_harish ->> 'id')::uuid, (u_deepa ->> 'id')::uuid, (u_suresh ->> 'id')::uuid,
        (u_rekha ->> 'id')::uuid, (u_rajesh ->> 'id')::uuid, (u_ravi ->> 'id')::uuid, (u_anand ->> 'id')::uuid,
        (u_arvind ->> 'id')::uuid));
  GET DIAGNOSTICS v_turnout = ROW_COUNT;
  INSERT INTO public.poll_election_tallies (society_id, election_id, post_id, candidate_user_id, tally)
  VALUES
    (sid, e_main, p_pres, (u_harish -> 'primary' ->> 'userId')::uuid, round(v_turnout * 0.58)),
    (sid, e_main, p_pres, (u_ravi -> 'primary' ->> 'userId')::uuid, round(v_turnout * 0.36)),
    (sid, e_main, p_pres, NULL, v_turnout - round(v_turnout * 0.58) - round(v_turnout * 0.36)),
    (sid, e_main, p_tres, (u_suresh -> 'primary' ->> 'userId')::uuid, round(v_turnout * 0.53)),
    (sid, e_main, p_tres, (u_anand -> 'primary' ->> 'userId')::uuid, round(v_turnout * 0.40)),
    (sid, e_main, p_tres, NULL, v_turnout - round(v_turnout * 0.53) - round(v_turnout * 0.40)),
    (sid, e_main, p_exec, (u_rekha -> 'primary' ->> 'userId')::uuid, round(v_turnout * 0.72)),
    (sid, e_main, p_exec, (u_rajesh -> 'primary' ->> 'userId')::uuid, round(v_turnout * 0.55)),
    (sid, e_main, p_exec, (u_arvind -> 'primary' ->> 'userId')::uuid, round(v_turnout * 0.55)),
    (sid, e_main, p_exec, NULL, round(v_turnout * 0.09));
  PERFORM private.demo_v2_audit(sid, officer_id, 'resident', 'poll.official_election.stage.advance', 'poll_election',
    e_main::text, private.demo_v2_at(p_day, 405, '18:30'),
    pg_catalog.jsonb_build_object('from', 'voting', 'to', 'counted', 'turnout', v_turnout));
  INSERT INTO public.poll_election_tie_resolutions (society_id, election_id, post_id, candidate_user_id, method, reason,
    created_at, created_by)
  VALUES (sid, e_main, p_exec, (u_rajesh -> 'primary' ->> 'userId')::uuid, 'Draw of lots',
    'Rajesh Pillai and Arvind Krishnamurthy tied for the second Executive member seat. Lots were drawn in the clubhouse in front of both candidates and two observers, as bye-law 21(4) requires.',
    private.demo_v2_at(p_day, 403, '19:00'), officer_id);
  INSERT INTO public.poll_election_declarations (society_id, election_id, post_id, candidate_user_id, unopposed,
    tie_resolved, declared_at, declared_by)
  VALUES
    (sid, e_main, p_pres, (u_harish -> 'primary' ->> 'userId')::uuid, false, false, private.demo_v2_at(p_day, 402, '11:00'), officer_id),
    (sid, e_main, p_sec, (u_deepa -> 'primary' ->> 'userId')::uuid, true, false, private.demo_v2_at(p_day, 402, '11:00'), officer_id),
    (sid, e_main, p_tres, (u_suresh -> 'primary' ->> 'userId')::uuid, false, false, private.demo_v2_at(p_day, 402, '11:00'), officer_id),
    (sid, e_main, p_exec, (u_rekha -> 'primary' ->> 'userId')::uuid, false, false, private.demo_v2_at(p_day, 402, '11:00'), officer_id),
    (sid, e_main, p_exec, (u_rajesh -> 'primary' ->> 'userId')::uuid, false, true, private.demo_v2_at(p_day, 402, '11:00'), officer_id);
  PERFORM private.demo_v2_audit(sid, officer_id, 'resident', 'poll.official_election.declare', 'poll_election',
    e_main::text, private.demo_v2_at(p_day, 402, '11:00'), '{"winnerCount": 5}'::jsonb);

  -- Disputes raised inside the window: one recount request resolved, one voter-list complaint rejected.
  INSERT INTO public.poll_election_disputes (society_id, election_id, raised_by, unit_id, text, status, resolution_note,
    created_at, client_request_id, updated_at, resolved_by, resolved_at)
  VALUES (sid, e_main, (u_ravi -> 'primary' ->> 'userId')::uuid, (u_ravi ->> 'id')::uuid,
    'Please re-check the President count. Two neighbours told me their vote did not show as recorded on the first evening.',
    'resolved', 'Checked the participation log with both neighbours present: their votes were recorded at 21:40 and 21:52. The count stands.',
    private.demo_v2_at(p_day, 401, '20:30'), pg_catalog.md5(sid::text || 'election-dispute-1')::uuid,
    private.demo_v2_at(p_day, 398, '18:00'), officer_id, private.demo_v2_at(p_day, 398, '18:00'))
  RETURNING id INTO v_d1;
  INSERT INTO public.poll_election_dispute_events (society_id, election_id, dispute_id, from_status, to_status, note,
    created_at, created_by)
  VALUES (sid, e_main, v_d1, 'open', 'under_review', 'Meeting fixed with both residents on Saturday.',
      private.demo_v2_at(p_day, 400, '09:30'), officer_id),
    (sid, e_main, v_d1, 'under_review', 'resolved', 'Votes confirmed from the log; no change to the result.',
      private.demo_v2_at(p_day, 398, '18:00'), officer_id);
  INSERT INTO public.poll_election_disputes (society_id, election_id, raised_by, unit_id, text, status, resolution_note,
    created_at, client_request_id, updated_at, resolved_by, resolved_at)
  VALUES (sid, e_main, (u_anand -> 'primary' ->> 'userId')::uuid, (u_anand ->> 'id')::uuid,
    'Tenants should also have been allowed to vote for the Treasurer post, since they pay the maintenance.',
    'rejected', 'Bye-law 9 gives one vote per flat to the owner member. Tenants can vote in advisory polls but not in committee elections.',
    private.demo_v2_at(p_day, 400, '22:05'), pg_catalog.md5(sid::text || 'election-dispute-2')::uuid,
    private.demo_v2_at(p_day, 399, '12:00'), officer_id, private.demo_v2_at(p_day, 399, '12:00'))
  RETURNING id INTO v_d2;
  INSERT INTO public.poll_election_dispute_events (society_id, election_id, dispute_id, from_status, to_status, note,
    created_at, created_by)
  VALUES (sid, e_main, v_d2, 'open', 'rejected', 'Outside what the bye-laws allow; explained to the resident by phone.',
    private.demo_v2_at(p_day, 399, '12:00'), officer_id);
  PERFORM private.demo_v2_audit(sid, admin_id, 'admin', 'poll.official_election.stage.advance', 'poll_election',
    e_main::text, private.demo_v2_at(p_day, 395, '10:00'), '{"from": "declared", "to": "closed"}'::jsonb);

  -- Source links (meeting, documents, notice) and election expenses, where those records exist.
  IF p_ids ->> 'agm_old' IS NOT NULL THEN
    INSERT INTO public.poll_election_links (society_id, election_id, source_type, meeting_id, created_at, created_by,
      client_request_id)
    VALUES (sid, e_main, 'meeting', (p_ids ->> 'agm_old')::uuid, private.demo_v2_at(p_day, 457, '10:00'), admin_id,
      pg_catalog.md5(sid::text || 'election-link-meeting')::uuid);
    v_link_n := v_link_n + 1;
  END IF;
  IF p_ids ->> 'bylaws' IS NOT NULL THEN
    INSERT INTO public.poll_election_links (society_id, election_id, source_type, document_id, created_at, created_by,
      client_request_id)
    VALUES (sid, e_main, 'document', (p_ids ->> 'bylaws')::uuid, private.demo_v2_at(p_day, 457, '10:05'), admin_id,
      pg_catalog.md5(sid::text || 'election-link-bylaws')::uuid);
    v_link_n := v_link_n + 1;
  END IF;
  SELECT id INTO v_notice FROM public.notices WHERE society_id = sid AND title ILIKE '%election%'
  ORDER BY created_at LIMIT 1;
  IF v_notice IS NOT NULL THEN
    INSERT INTO public.poll_election_links (society_id, election_id, source_type, notice_id, created_at, created_by,
      client_request_id)
    VALUES (sid, e_main, 'notice', v_notice, private.demo_v2_at(p_day, 445, '10:30'), admin_id,
      pg_catalog.md5(sid::text || 'election-link-notice')::uuid);
    v_link_n := v_link_n + 1;
  END IF;
  FOR v_i IN 1..v_link_n LOOP
    PERFORM private.demo_v2_audit(sid, admin_id, 'admin', 'poll.official_election.source.link', 'poll_election',
      e_main::text, private.demo_v2_at(p_day, 445, '10:30'), '{}'::jsonb);
  END LOOP;
  FOR v_exp IN
    SELECT id FROM public.expenses WHERE society_id = sid
      AND (payee ILIKE '%election%' OR description ILIKE '%election%' OR description ILIKE '%ballot%')
    ORDER BY spent_on, id LIMIT 3
  LOOP
    INSERT INTO public.poll_election_expense_links (society_id, election_id, expense_id, created_at, created_by)
    VALUES (sid, e_main, v_exp.id, private.demo_v2_at(p_day, 396, '12:00'), admin_id);
  END LOOP;

  -- Earlier election held by show of hands, recorded from the AGM minutes.
  v_doc := private.demo_v2_governance_document(sid, (p_ids ->> 'folder_committee')::uuid, NULL, NULL,
    'Election result ' || EXTRACT(YEAR FROM p_day - 1132)::text || ': managing committee (show of hands)',
    'Extract from the AGM minutes recording the committee elected by show of hands.', admin_id,
    private.demo_v2_at(p_day, 455, '15:00'), 'election-old-result');
  v_title := 'Managing committee election ' || EXTRACT(YEAR FROM p_day - 1132)::text;
  INSERT INTO public.poll_elections (society_id, title, legal_type, stage, source, outside_held_on, dispute_window_days,
    multi_post_win_rule, nomination_supporters_enabled, client_request_id, created_at, created_by, updated_at,
    updated_by, declared_at)
  VALUES (sid, v_title, 'apartment_association', 'declared', 'outside_app', p_day - 1132, 5, 'returning_officer', true,
    pg_catalog.md5(sid::text || 'election-old')::uuid, private.demo_v2_at(p_day, 455, '15:10'), admin_id,
    private.demo_v2_at(p_day, 455, '15:10'), admin_id, private.demo_v2_at(p_day, 455, '15:10'))
  RETURNING id INTO e_old;
  INSERT INTO public.poll_election_posts (society_id, election_id, name, seats, position, balloted)
  SELECT sid, e_old, x.name, 1, x.pos, false
  FROM (VALUES (1, 'President'), (2, 'Secretary'), (3, 'Treasurer')) AS x(pos, name);
  INSERT INTO public.poll_election_external_results (society_id, election_id, post_id, winner_name, votes_count,
    document_id, created_at, created_by, client_request_id)
  SELECT sid, e_old, post.id, x.winner, NULL, v_doc, private.demo_v2_at(p_day, 455, '15:10'), admin_id,
    pg_catalog.md5(sid::text || 'election-old')::uuid
  FROM public.poll_election_posts AS post
  JOIN (VALUES ('President', u_ravi -> 'primary' ->> 'name'), ('Secretary', u_thomas -> 'primary' ->> 'name'),
    ('Treasurer', u_arvind -> 'primary' ->> 'name')) AS x(name, winner) ON x.name = post.name
  WHERE post.society_id = sid AND post.election_id = e_old;
  PERFORM private.demo_v2_audit(sid, admin_id, 'admin', 'poll.official_election.outside.create', 'poll_election',
    e_old::text, private.demo_v2_at(p_day, 455, '15:10'),
    pg_catalog.jsonb_build_object('title', v_title, 'heldOn', p_day - 1132, 'postCount', 3));

  -- By-election that was cancelled before nominations opened.
  v_title := 'By-election: Joint Secretary';
  INSERT INTO public.poll_elections (society_id, title, legal_type, stage, source, nominations_open_at,
    nominations_close_at, dispute_window_days, multi_post_win_rule, nomination_supporters_enabled, revision,
    client_request_id, created_at, created_by, updated_at, updated_by, cancelled_at, cancellation_reason)
  VALUES (sid, v_title, 'apartment_association', 'cancelled', 'in_app', private.demo_v2_at(p_day, 150, '09:00'),
    private.demo_v2_at(p_day, 143, '18:00'), 5, 'returning_officer', true, 2,
    pg_catalog.md5(sid::text || 'election-byelection')::uuid, private.demo_v2_at(p_day, 158, '11:00'), admin_id,
    private.demo_v2_at(p_day, 152, '16:00'), admin_id, private.demo_v2_at(p_day, 152, '16:00'),
    'The committee co-opted a Joint Secretary under bye-law 20, so a by-election is no longer needed.')
  RETURNING id INTO e_cancel;
  INSERT INTO public.poll_election_posts (society_id, election_id, name, seats, position, balloted)
  VALUES (sid, e_cancel, 'Joint Secretary', 1, 1, true);
  PERFORM private.demo_v2_audit(sid, admin_id, 'admin', 'poll.official_election.create', 'poll_election',
    e_cancel::text, private.demo_v2_at(p_day, 158, '11:00'), pg_catalog.jsonb_build_object('title', v_title, 'postCount', 1));
  PERFORM private.demo_v2_audit(sid, admin_id, 'admin', 'poll.official_election.cancel', 'poll_election',
    e_cancel::text, private.demo_v2_at(p_day, 152, '16:00'),
    '{"reason": "The committee co-opted a Joint Secretary under bye-law 20, so a by-election is no longer needed."}'::jsonb);

  -- Next committee election, still being planned.
  v_title := 'Managing committee election ' || EXTRACT(YEAR FROM p_day + 300)::text;
  INSERT INTO public.poll_elections (society_id, title, legal_type, stage, source, nominations_open_at,
    nominations_close_at, voting_opens_at, voting_closes_at, dispute_window_days, multi_post_win_rule,
    nomination_supporters_enabled, client_request_id, created_at, created_by, updated_at, updated_by)
  VALUES (sid, v_title, 'apartment_association', 'planning', 'in_app', private.demo_v2_at(p_day, -260, '09:00'),
    private.demo_v2_at(p_day, -270, '18:00'), private.demo_v2_at(p_day, -288, '07:00'),
    private.demo_v2_at(p_day, -295, '17:00'), 5, 'returning_officer', true,
    pg_catalog.md5(sid::text || 'election-next')::uuid, private.demo_v2_at(p_day, 12, '19:00'), admin_id,
    private.demo_v2_at(p_day, 12, '19:00'), admin_id)
  RETURNING id INTO e_next;
  INSERT INTO public.poll_election_posts (society_id, election_id, name, seats, position, balloted)
  SELECT sid, e_next, x.name, x.seats, x.pos, true
  FROM (VALUES (1, 'President', 1), (2, 'Secretary', 1), (3, 'Treasurer', 1), (4, 'Joint Secretary', 1),
    (5, 'Executive member', 3)) AS x(pos, name, seats);
  INSERT INTO public.poll_election_activities (society_id, election_id, title, owner_name, planned_on, status, position,
    client_request_id, created_by, created_at)
  SELECT sid, e_next, x.title, x.owner, p_day + x.planned, 'to_do', x.pos,
    pg_catalog.md5(sid::text || 'election-next-activity-' || x.pos)::uuid, admin_id, private.demo_v2_at(p_day, 12, '19:05')
  FROM (VALUES (1, 'Ask the AGM to approve a returning officer', 'Secretary', 75),
    (2, 'Publish election notice 60 days before term ends', 'Returning officer', 255),
    (3, 'Freeze the voter list', 'Returning officer', 258)) AS x(pos, title, owner, planned);
  IF p_ids ->> 'bylaws' IS NOT NULL THEN
    INSERT INTO public.poll_election_links (society_id, election_id, source_type, document_id, created_at, created_by,
      client_request_id)
    VALUES (sid, e_next, 'document', (p_ids ->> 'bylaws')::uuid, private.demo_v2_at(p_day, 12, '19:10'), admin_id,
      pg_catalog.md5(sid::text || 'election-next-link-bylaws')::uuid);
  END IF;
  PERFORM private.demo_v2_audit(sid, admin_id, 'admin', 'poll.official_election.create', 'poll_election',
    e_next::text, private.demo_v2_at(p_day, 12, '19:00'), pg_catalog.jsonb_build_object('title', v_title, 'postCount', 5));
  PERFORM private.demo_v2_audit(sid, admin_id, 'admin', 'poll.official_election.activities.save', 'poll_election',
    e_next::text, private.demo_v2_at(p_day, 12, '19:05'), '{"count": 3}'::jsonb);
END;
$$;
REVOKE ALL ON FUNCTION private.demo_v2_governance_elections(jsonb, date, jsonb)
  FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION private.demo_v2_governance(p_ctx jsonb, p_reset_day date)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_sid uuid := (p_ctx ->> 'societyId')::uuid;
  v_ids jsonb := '{}'::jsonb;
  v_on_doc boolean;
  v_on_meeting boolean;
  v_on_poll boolean;
BEGIN
  SELECT COALESCE(bool_or(module_key = 'document' AND enabled), false),
    COALESCE(bool_or(module_key = 'meeting' AND enabled), false),
    COALESCE(bool_or(module_key = 'poll' AND enabled), false)
  INTO v_on_doc, v_on_meeting, v_on_poll
  FROM public.module_configs WHERE society_id = v_sid;
  PERFORM private.demo_v2_act_as((p_ctx -> 'admin' ->> 'userId')::uuid);
  IF v_on_doc THEN
    v_ids := v_ids || private.demo_v2_governance_documents(p_ctx, p_reset_day);
  END IF;
  IF v_on_poll THEN
    v_ids := v_ids || private.demo_v2_governance_polls(p_ctx, p_reset_day);
  END IF;
  IF v_on_meeting THEN
    v_ids := v_ids || private.demo_v2_governance_meetings(p_ctx, p_reset_day, v_ids);
  END IF;
  IF v_on_doc THEN
    PERFORM private.demo_v2_governance_records(p_ctx, p_reset_day, v_ids);
  END IF;
  IF v_on_doc AND v_on_meeting AND v_on_poll THEN
    PERFORM private.demo_v2_governance_elections(p_ctx, p_reset_day, v_ids);
    PERFORM private.demo_v2_governance_committee(p_ctx, p_reset_day, v_ids);
  ELSE
    PERFORM private.demo_v2_governance_committee_small(p_ctx, p_reset_day);
  END IF;
  PERFORM private.demo_v2_act_as_service();
END;
$$;
REVOKE ALL ON FUNCTION private.demo_v2_governance(jsonb, date) FROM PUBLIC, anon, authenticated, service_role;