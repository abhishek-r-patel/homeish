-- Demo seed v2: communication group (notices, community, events and campaigns,
-- in-app notifications, support and platform records).
-- Every row is inserted in its final state with backdated timestamps because
-- most of these tables carry update guards or append-only triggers.

CREATE OR REPLACE FUNCTION private.demo_v2_communication_h(p_key text)
RETURNS integer LANGUAGE sql IMMUTABLE SET search_path = '' AS $$
  SELECT abs(pg_catalog.hashtext(p_key)) % 100
$$;
REVOKE ALL ON FUNCTION private.demo_v2_communication_h(text) FROM PUBLIC, anon, authenticated, service_role;

-- Person and unit details for a flat number in ctx ("C-801"); family member when asked.
CREATE OR REPLACE FUNCTION private.demo_v2_communication_who(p_ctx jsonb, p_number text, p_family boolean DEFAULT false)
RETURNS jsonb LANGUAGE sql STABLE SET search_path = '' AS $$
  SELECT jsonb_build_object(
    'userId', person->>'userId', 'membershipId', person->>'membershipId',
    'name', person->>'name', 'unitId', u->>'id', 'blockId', b->>'id',
    'label', (b->>'name') || '-' || (u->>'number'))
  FROM jsonb_array_elements(p_ctx->'units') AS u
  CROSS JOIN LATERAL (SELECT CASE WHEN p_family THEN u->'family' ELSE u->'primary' END AS person) AS x
  LEFT JOIN LATERAL (
    SELECT blk AS b FROM jsonb_array_elements(p_ctx->'blocks') AS blk WHERE blk->>'code' = u->>'block'
  ) AS y ON true
  WHERE u->>'number' = p_number AND x.person IS NOT NULL AND jsonb_typeof(x.person) = 'object'
  LIMIT 1
$$;
REVOKE ALL ON FUNCTION private.demo_v2_communication_who(jsonb, text, boolean) FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION private.demo_v2_communication_note(
  p_society uuid, p_user uuid, p_type text, p_title text, p_body text,
  p_entity_type text, p_entity_id uuid, p_at timestamptz, p_read_at timestamptz DEFAULT NULL
) RETURNS void LANGUAGE sql SET search_path = '' AS $$
  INSERT INTO public.notifications (society_id, user_id, type, title, body, entity_type, entity_id, read_at, created_at, request_id)
  SELECT p_society, p_user, p_type, left(p_title, 120), left(p_body, 300), p_entity_type, p_entity_id,
         CASE WHEN p_read_at IS NOT NULL THEN greatest(p_read_at, p_at) END, p_at, 'demo-seed'
  WHERE p_user IS NOT NULL
$$;
REVOKE ALL ON FUNCTION private.demo_v2_communication_note(uuid, uuid, text, text, text, text, uuid, timestamptz, timestamptz) FROM PUBLIC, anon, authenticated, service_role;

-- Active resident users living in the society, optionally limited to blocks or owners.
CREATE OR REPLACE FUNCTION private.demo_v2_communication_audience(p_society uuid, p_blocks uuid[] DEFAULT NULL, p_owners boolean DEFAULT false)
RETURNS TABLE (user_id uuid, membership_id uuid, unit_id uuid)
LANGUAGE sql STABLE SET search_path = '' AS $$
  SELECT DISTINCT ON (m.user_id) m.user_id, m.id, o.unit_id
  FROM public.unit_occupants AS o
  JOIN public.memberships AS m ON m.society_id = o.society_id AND m.id = o.membership_id
  JOIN public.units AS u ON u.society_id = o.society_id AND u.id = o.unit_id
  WHERE o.society_id = p_society AND o.status = 'active' AND u.active
    AND m.status = 'active' AND m.user_id IS NOT NULL AND m.roles @> ARRAY['resident']::text[]
    AND (p_blocks IS NULL OR u.block_id = ANY (p_blocks))
    AND (NOT p_owners OR o.relationship = 'owner')
  ORDER BY m.user_id, o.is_primary DESC, o.unit_id
$$;
REVOKE ALL ON FUNCTION private.demo_v2_communication_audience(uuid, uuid[], boolean) FROM PUBLIC, anon, authenticated, service_role;

-- Fills one issued notice version: recipient dates, reads, publish notifications,
-- acknowledgements and reminders, all bounded by p_until (version close or now).
CREATE OR REPLACE FUNCTION private.demo_v2_communication_notice_fill(
  p_notice public.notices, p_version uuid, p_issued timestamptz, p_until timestamptz,
  p_now timestamptz, p_read_pct integer, p_ack_pct integer, p_notify boolean,
  p_notify_title text, p_skip uuid[]
) RETURNS void LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  r record;
  v_read timestamptz;
  v_ack timestamptz;
  v_count integer;
BEGIN
  UPDATE public.notice_recipients SET created_at = p_issued WHERE version_id = p_version;
  FOR r IN
    SELECT rc.id, rc.user_id FROM public.notice_recipients AS rc WHERE rc.version_id = p_version
  LOOP
    v_read := NULL;
    IF NOT (r.user_id = ANY (coalesce(p_skip, '{}')))
       AND private.demo_v2_communication_h(r.user_id::text || p_notice.id::text) < p_read_pct THEN
      v_read := p_issued + make_interval(mins => 20 + private.demo_v2_communication_h(r.user_id::text || 'r') * 41);
      IF v_read >= p_until THEN v_read := NULL; END IF;
    END IF;
    IF v_read IS NOT NULL THEN
      INSERT INTO public.notice_reads (society_id, notice_id, user_id, read_at)
      VALUES (p_notice.society_id, p_notice.id, r.user_id, v_read)
      ON CONFLICT DO NOTHING;
    END IF;
    IF p_notify AND r.user_id <> p_notice.created_by THEN
      PERFORM private.demo_v2_communication_note(p_notice.society_id, r.user_id, 'notice_published',
        p_notify_title, p_notice.title, 'notice', p_notice.id, p_issued, v_read);
    END IF;
    IF p_notice.acknowledgement_requested THEN
      v_ack := NULL;
      IF v_read IS NOT NULL AND private.demo_v2_communication_h(r.user_id::text || p_version::text) < p_ack_pct THEN
        v_ack := v_read + make_interval(mins => 2 + private.demo_v2_communication_h(r.user_id::text || 'a'));
        IF v_ack >= p_until THEN v_ack := NULL; END IF;
      END IF;
      IF v_ack IS NOT NULL THEN
        UPDATE public.notice_recipients SET acknowledged_at = v_ack WHERE id = r.id;
        PERFORM private.demo_v2_audit(p_notice.society_id, r.user_id, 'resident', 'notice.acknowledge',
          'notice_version', p_version::text, v_ack, jsonb_build_object('notice_id', p_notice.id), NULL, NULL);
      ELSE
        v_count := CASE WHEN p_issued + interval '14 days' <= p_until THEN 2
                        WHEN p_issued + interval '7 days' <= p_until THEN 1 ELSE 0 END;
        IF v_count > 0 THEN
          UPDATE public.notice_recipients
          SET reminder_count = v_count, last_reminder_at = p_issued + make_interval(days => 7 * v_count)
          WHERE id = r.id;
          FOR i IN 1..v_count LOOP
            PERFORM private.demo_v2_communication_note(p_notice.society_id, r.user_id,
              'notice_acknowledgement_reminder', 'Notice reminder', 'Please review and acknowledge the notice.',
              'notice', p_notice.id, p_issued + make_interval(days => 7 * i),
              CASE WHEN private.demo_v2_communication_h(r.user_id::text || i) < 40
                   THEN least(p_issued + make_interval(days => 7 * i, hours => 3), p_now) END);
          END LOOP;
        END IF;
      END IF;
    END IF;
  END LOOP;
END;
$$;
REVOKE ALL ON FUNCTION private.demo_v2_communication_notice_fill(public.notices, uuid, timestamptz, timestamptz, timestamptz, integer, integer, boolean, text, uuid[]) FROM PUBLIC, anon, authenticated, service_role;

-- One notice in its final state with versions, recipients, reads, acknowledgements,
-- reminders, closure and audits. Options (p_opts): pinned, notify_pinned, unpinned_at,
-- ack, scheduled_for, expires_at, withdrawn_at, withdraw_reason, edited_at, v1_title,
-- v1_body, read_pct, ack_pct, skip (user ids that never read), title_hi, body_hi,
-- draft_updated_at.
CREATE OR REPLACE FUNCTION private.demo_v2_communication_notice(
  p_society uuid, p_now timestamptz, p_creator uuid, p_role text,
  p_title text, p_body text, p_audience text, p_blocks uuid[], p_status text,
  p_created timestamptz, p_published timestamptz, p_opts jsonb DEFAULT '{}'::jsonb
) RETURNS uuid LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  v_id uuid := gen_random_uuid();
  v_row public.notices;
  v_first public.notices;
  v_ver public.notice_versions;
  v_pinned boolean := coalesce((p_opts->>'pinned')::boolean, false);
  v_ack boolean := coalesce((p_opts->>'ack')::boolean, false);
  v_sched timestamptz := (p_opts->>'scheduled_for')::timestamptz;
  v_exp timestamptz := (p_opts->>'expires_at')::timestamptz;
  v_wd timestamptz := (p_opts->>'withdrawn_at')::timestamptz;
  v_edit timestamptz := (p_opts->>'edited_at')::timestamptz;
  v_draft_upd timestamptz := (p_opts->>'draft_updated_at')::timestamptz;
  v_read integer := coalesce((p_opts->>'read_pct')::integer, 70);
  v_ackp integer := coalesce((p_opts->>'ack_pct')::integer, 60);
  v_skip uuid[] := ARRAY(SELECT jsonb_array_elements_text(coalesce(p_opts->'skip', '[]'::jsonb))::uuid);
  v_ntitle text;
  v_issue timestamptz;
  v_close timestamptz;
  v_reason text;
  v_live boolean := p_status IN ('published', 'withdrawn');
BEGIN
  v_ntitle := CASE WHEN coalesce((p_opts->>'notify_pinned')::boolean, v_pinned) THEN 'Important notice' ELSE 'New notice' END;
  INSERT INTO public.notices (
    id, society_id, created_by, created_at, updated_at, updated_by, title, body, audience, pinned,
    expires_at, status, edited_at, withdrawn_at, withdrawn_by, client_request_id, scheduled_for,
    published_at, scheduled_notified_at, title_hi, body_hi, acknowledgement_requested)
  VALUES (
    v_id, p_society, p_creator, p_created,
    coalesce(v_wd, (p_opts->>'unpinned_at')::timestamptz, v_edit, p_published, v_draft_upd, p_created),
    p_creator, p_title, p_body, p_audience, v_pinned, v_exp, p_status, v_edit, v_wd,
    CASE WHEN v_wd IS NOT NULL THEN p_creator END, gen_random_uuid(), v_sched,
    CASE WHEN v_live THEN p_published END,
    CASE WHEN v_live AND v_sched IS NOT NULL THEN p_published + interval '2 minutes' END,
    p_opts->>'title_hi', p_opts->>'body_hi', v_ack)
  RETURNING * INTO v_row;

  INSERT INTO public.notice_blocks (society_id, notice_id, block_id)
  SELECT p_society, v_id, b FROM unnest(coalesce(p_blocks, '{}')) AS b;

  IF p_status = 'draft' OR v_sched IS NOT NULL THEN
    PERFORM private.demo_v2_audit(p_society, p_creator, p_role, 'core.notice.draft_create', 'notice', v_id::text,
      p_created, jsonb_build_object('status', CASE WHEN v_sched IS NOT NULL AND v_draft_upd IS NULL THEN 'scheduled' ELSE 'draft' END,
        'scheduled_for', CASE WHEN v_draft_upd IS NULL THEN v_sched END), NULL, NULL);
    IF v_draft_upd IS NOT NULL THEN
      PERFORM private.demo_v2_audit(p_society, p_creator, p_role, 'core.notice.draft_update', 'notice', v_id::text,
        v_draft_upd, jsonb_build_object('status', CASE WHEN v_sched IS NOT NULL THEN 'scheduled' ELSE 'draft' END,
          'scheduled_for', v_sched), NULL, NULL);
    END IF;
  END IF;
  IF NOT v_live THEN
    RETURN v_id;
  END IF;

  IF v_sched IS NOT NULL THEN
    PERFORM private.demo_v2_audit(p_society, NULL, 'system', 'notice.publish', 'notice', v_id::text, p_published,
      jsonb_build_object('scheduled', true, 'published_at', p_published), NULL, NULL);
  ELSE
    PERFORM private.demo_v2_audit(p_society, p_creator, p_role, 'notice.publish', 'notice', v_id::text, p_published,
      jsonb_build_object('audience', p_audience, 'pinned', coalesce((p_opts->>'notify_pinned')::boolean, v_pinned), 'scheduled', false), NULL, NULL);
  END IF;
  IF p_opts ? 'unpinned_at' THEN
    PERFORM private.demo_v2_audit(p_society, p_creator, p_role, 'notice.unpin', 'notice', v_id::text,
      (p_opts->>'unpinned_at')::timestamptz, jsonb_build_object('pinned', false), jsonb_build_object('pinned', true), NULL);
  END IF;

  -- The live end of the current version: withdrawal, expiry or the 90-day age limit.
  v_issue := coalesce(v_edit, p_published);
  IF v_wd IS NOT NULL THEN
    v_close := v_wd; v_reason := 'withdrawn';
  ELSIF v_exp IS NOT NULL AND v_exp <= p_now THEN
    v_close := v_exp; v_reason := 'expired';
  ELSIF v_issue + interval '90 days' <= p_now THEN
    v_close := v_issue + interval '90 days'; v_reason := 'age_limit';
  END IF;

  IF v_edit IS NOT NULL THEN
    v_first := v_row;
    v_first.title := coalesce(p_opts->>'v1_title', v_row.title);
    v_first.body := coalesce(p_opts->>'v1_body', v_row.body);
    v_ver := private.notice_issue_version(v_first, p_published, 'published');
    PERFORM private.demo_v2_communication_notice_fill(v_first, v_ver.id, p_published, v_edit, p_now,
      v_read, v_ackp, true, v_ntitle, v_skip);
    -- Close v1 first: notice_issue_version caps closed_at at clock_timestamp(), which breaks future reset days.
    PERFORM private.notice_close_version(v_ver.id, v_edit, 'replaced');
    v_ver := private.notice_issue_version(v_row, v_edit, 'replaced');
    PERFORM private.demo_v2_audit(p_society, p_creator, p_role, 'notice.update', 'notice', v_id::text, v_edit,
      jsonb_build_object('audience', p_audience), NULL, NULL);
    PERFORM private.demo_v2_communication_notice_fill(v_row, v_ver.id, v_edit, coalesce(v_close, p_now), p_now,
      v_read, coalesce((p_opts->>'v2_ack_pct')::integer, v_ackp), false, v_ntitle, v_skip);
  ELSE
    v_ver := private.notice_issue_version(v_row, p_published, 'published');
    PERFORM private.demo_v2_communication_notice_fill(v_row, v_ver.id, p_published, coalesce(v_close, p_now), p_now,
      v_read, v_ackp, true, v_ntitle, v_skip);
  END IF;

  IF v_close IS NOT NULL THEN
    PERFORM private.notice_close_version(v_ver.id, v_close, v_reason);
  END IF;
  IF v_wd IS NOT NULL THEN
    DELETE FROM public.notifications
    WHERE society_id = p_society AND entity_type = 'notice' AND entity_id = v_id
      AND type = 'notice_published' AND read_at IS NULL;
    PERFORM private.demo_v2_audit(p_society, p_creator, p_role, 'notice.withdraw', 'notice', v_id::text, v_wd,
      jsonb_build_object('status', 'withdrawn'), jsonb_build_object('status', 'published'), p_opts->>'withdraw_reason');
  END IF;

  -- The reconcile job purges recipient rows 90 days after a version closes.
  DELETE FROM public.notice_recipient_occupancies AS occ
  USING public.notice_recipients AS rc, public.notice_versions AS ver
  WHERE occ.recipient_id = rc.id AND rc.version_id = ver.id AND ver.notice_id = v_id
    AND ver.closed_at <= p_now - interval '90 days';
  DELETE FROM public.notice_recipients AS rc
  USING public.notice_versions AS ver
  WHERE rc.version_id = ver.id AND ver.notice_id = v_id AND ver.closed_at <= p_now - interval '90 days';
  RETURN v_id;
END;
$$;
REVOKE ALL ON FUNCTION private.demo_v2_communication_notice(uuid, timestamptz, uuid, text, text, text, text, uuid[], text, timestamptz, timestamptz, jsonb) FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION private.demo_v2_communication_notices(p_ctx jsonb, p_day date)
RETURNS void LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  s uuid := (p_ctx->>'societyId')::uuid;
  v_now timestamptz := private.demo_v2_at(p_day, 1, '23:30');
  adm uuid := (p_ctx->'admin'->>'userId')::uuid;
  sec jsonb := private.demo_v2_communication_who(p_ctx, 'C-801');
  pres jsonb := private.demo_v2_communication_who(p_ctx, 'A-1001');
  tre jsonb := private.demo_v2_communication_who(p_ctx, 'B-301');
  bl_a uuid := (SELECT (b->>'id')::uuid FROM jsonb_array_elements(p_ctx->'blocks') b WHERE b->>'code' = 'A');
  bl_b uuid := (SELECT (b->>'id')::uuid FROM jsonb_array_elements(p_ctx->'blocks') b WHERE b->>'code' = 'B');
  bl_c uuid := (SELECT (b->>'id')::uuid FROM jsonb_array_elements(p_ctx->'blocks') b WHERE b->>'code' = 'C');
  n_benches uuid; n_agm uuid; n_pest2 uuid; n_parking uuid;
  sg uuid; who jsonb; t timestamptz;
BEGIN
  PERFORM private.demo_v2_communication_notice(s, v_now, adm, 'admin', 'Wet and dry waste segregation from Monday',
    'From Monday, housekeeping will collect wet and dry waste separately. Please keep the green bin for kitchen waste and the blue bin for dry waste outside your door before 8:30 am. Mixed waste will not be collected.',
    'all', NULL, 'published', private.demo_v2_at(p_day, 200, '09:40'), private.demo_v2_at(p_day, 200, '10:00'), '{"read_pct":80}');

  PERFORM private.demo_v2_communication_notice(s, v_now, adm, 'admin', 'Monsoon preparedness: terrace drains and balcony pots',
    'Please clear dry leaves from balcony drains and move flower pots away from the parapet edge. The maintenance team will clean the terrace drains of all three towers this weekend.',
    'all', NULL, 'published', private.demo_v2_at(p_day, 170, '11:00'), private.demo_v2_at(p_day, 170, '11:05'),
    jsonb_build_object('expires_at', private.demo_v2_at(p_day, 140, '23:59')));

  PERFORM private.demo_v2_communication_notice(s, v_now, adm, 'admin', 'Water supply shutdown in Banyan and Cedar on Saturday',
    'BWSSB is replacing the inlet valve on our main line. Water supply to Banyan and Cedar towers will be off on Saturday from 10 am to 4 pm. Please store water the previous night. Aster tower is not affected.',
    'blocks', ARRAY[bl_b, bl_c], 'published', private.demo_v2_at(p_day, 40, '08:50'), private.demo_v2_at(p_day, 40, '09:00'),
    jsonb_build_object('expires_at', private.demo_v2_at(p_day, 37, '18:00'), 'read_pct', 85,
      'title_hi', 'शनिवार को बनयन और सीडर में पानी की आपूर्ति बंद',
      'body_hi', 'मुख्य लाइन का वाल्व बदला जा रहा है। शनिवार सुबह 10 बजे से शाम 4 बजे तक बनयन और सीडर टावर में पानी नहीं आएगा। कृपया एक रात पहले पानी भरकर रखें।'));

  PERFORM private.demo_v2_communication_notice(s, v_now, (sec->>'userId')::uuid, 'committee', 'Diwali celebration in the clubhouse lawn',
    'Join us for Diwali on the clubhouse lawn from 6 pm: rangoli contest for children, a diya-lighting at 7 pm and a potluck dinner. Please avoid loud crackers after 10 pm and keep pets indoors.',
    'all', NULL, 'published', private.demo_v2_at(p_day, 60, '18:10'), private.demo_v2_at(p_day, 60, '18:30'),
    jsonb_build_object('notify_pinned', true, 'unpinned_at', private.demo_v2_at(p_day, 51, '09:00'),
      'expires_at', private.demo_v2_at(p_day, 50, '23:00'), 'read_pct', 90));

  PERFORM private.demo_v2_communication_notice(s, v_now, adm, 'admin', 'Swimming pool closed for re-tiling',
    'The swimming pool will be closed for re-tiling for two weeks from Monday.',
    'all', NULL, 'withdrawn', private.demo_v2_at(p_day, 25, '10:00'), private.demo_v2_at(p_day, 25, '10:05'),
    jsonb_build_object('withdrawn_at', private.demo_v2_at(p_day, 24, '12:15'),
      'withdraw_reason', 'Contractor postponed the work; a fresh notice will follow.', 'read_pct', 40));

  n_benches := private.demo_v2_communication_notice(s, v_now, adm, 'admin', 'Four new benches along the jogging track',
    'Following a resident suggestion, the committee approved four teak benches along the jogging track near Aster tower. Installation will finish by the end of this month.',
    'all', NULL, 'published', private.demo_v2_at(p_day, 30, '16:00'), private.demo_v2_at(p_day, 30, '16:10'), '{"read_pct":65}');

  PERFORM private.demo_v2_communication_notice(s, v_now, adm, 'admin', 'Pest control round 1: common areas and basements',
    'Gel-based cockroach treatment and anti-termite spraying will be done in lobbies, staircases and basements. Please keep children and pets away from treated areas for four hours.',
    'all', NULL, 'published', private.demo_v2_at(p_day, 15, '17:00'), private.demo_v2_at(p_day, 12, '08:00'),
    jsonb_build_object('scheduled_for', private.demo_v2_at(p_day, 12, '08:00'), 'expires_at', private.demo_v2_at(p_day, 5, '20:00')));

  n_agm := private.demo_v2_communication_notice(s, v_now, adm, 'admin', 'Annual General Meeting on Sunday 11 am in the clubhouse',
    'The AGM will be held on Sunday at 11 am in the clubhouse hall. Agenda: audited accounts, maintenance revision for the next year, lift modernisation and election of the new committee. Owners who cannot attend may send a signed proxy to the office.',
    'owners', NULL, 'published', private.demo_v2_at(p_day, 20, '19:00'), private.demo_v2_at(p_day, 20, '19:10'),
    jsonb_build_object('ack', true, 'pinned', true, 'edited_at', private.demo_v2_at(p_day, 16, '10:30'),
      'v1_title', 'Annual General Meeting on Saturday 6 pm in the clubhouse',
      'v1_body', 'The AGM will be held on Saturday at 6 pm in the clubhouse hall. Agenda: audited accounts, maintenance revision and election of the new committee.',
      'ack_pct', 55, 'v2_ack_pct', 45, 'read_pct', 80));

  PERFORM private.demo_v2_communication_notice(s, v_now, adm, 'admin', 'Fire drill on Friday at 11 am',
    'Bangalore Fire Services will conduct a fire drill on Friday at 11 am. The alarm will sound in all towers; please walk down the staircase to the assembly point near the main gate. Lifts will be switched off for 20 minutes.',
    'all', NULL, 'published', private.demo_v2_at(p_day, 9, '12:00'), private.demo_v2_at(p_day, 9, '12:05'),
    jsonb_build_object('ack', true, 'ack_pct', 60, 'read_pct', 75));

  PERFORM private.demo_v2_communication_notice(s, v_now, adm, 'admin', 'Aster tower lift maintenance on Thursday',
    'OTIS engineers will service both Aster tower lifts on Thursday from 10 am to 2 pm. One lift will run at all times. Senior citizens who need help may call the security desk.',
    'blocks', ARRAY[bl_a], 'published', private.demo_v2_at(p_day, 3, '09:15'), private.demo_v2_at(p_day, 3, '09:20'),
    jsonb_build_object('pinned', true, 'expires_at', private.demo_v2_at(p_day, -4, '18:00'), 'read_pct', 60,
      'skip', jsonb_build_array(p_ctx->'residentOwner'->>'userId'),
      'title_hi', 'गुरुवार को एस्टर टावर की लिफ्ट का रखरखाव',
      'body_hi', 'गुरुवार सुबह 10 बजे से दोपहर 2 बजे तक एस्टर टावर की दोनों लिफ्टों की सर्विसिंग होगी। एक लिफ्ट हर समय चालू रहेगी।'));

  n_pest2 := private.demo_v2_communication_notice(s, v_now, adm, 'admin', 'Pest control round 2: inside flats on request',
    'The second round covers kitchens and bathrooms inside flats. Please book a slot with the security desk; treatment takes about 30 minutes per flat.',
    'all', NULL, 'scheduled', private.demo_v2_at(p_day, 2, '15:00'), NULL,
    jsonb_build_object('scheduled_for', private.demo_v2_at(p_day, -6, '08:00')));

  n_parking := private.demo_v2_communication_notice(s, v_now, adm, 'admin', 'New parking stickers from next month',
    'Every registered car and two-wheeler will get a new RFID sticker. Collect yours from the office with your RC copy.',
    'all', NULL, 'draft', private.demo_v2_at(p_day, 6, '11:00'), NULL,
    jsonb_build_object('draft_updated_at', private.demo_v2_at(p_day, 4, '17:20')));

  PERFORM private.demo_v2_communication_notice(s, v_now, (sec->>'userId')::uuid, 'committee', 'Banyan overhead tank cleaning',
    'Draft: overhead tank cleaning for Banyan tower; date to be confirmed with the vendor.',
    'blocks', ARRAY[bl_b], 'draft', private.demo_v2_at(p_day, 1, '20:10'), NULL, '{}');

  -- Suggestions from residents, one per workflow state.
  who := private.demo_v2_communication_who(p_ctx, 'B-702');
  INSERT INTO public.notice_suggestions (society_id, membership_id, author_id, text, status, created_at, updated_at, client_request_id, updated_by)
  VALUES (s, (who->>'membershipId')::uuid, (who->>'userId')::uuid, 'Could we add covered cycle parking near Banyan tower? Many children cycle to school now.',
    'new', private.demo_v2_at(p_day, 2, '21:05'), private.demo_v2_at(p_day, 2, '21:05'), gen_random_uuid(), (who->>'userId')::uuid)
  RETURNING id INTO sg;
  PERFORM private.demo_v2_audit(s, (who->>'userId')::uuid, 'resident', 'notice.suggestion_submit', 'notice_suggestion', sg::text, private.demo_v2_at(p_day, 2, '21:05'), '{"status":"new"}', NULL, NULL);

  who := private.demo_v2_communication_who(p_ctx, 'A-302');
  INSERT INTO public.notice_suggestions (society_id, membership_id, author_id, text, status, created_at, updated_at, client_request_id, updated_by)
  VALUES (s, (who->>'membershipId')::uuid, (who->>'userId')::uuid, 'Please put up the monthly water tanker schedule on the notice board so we know when to expect low pressure.',
    'new', private.demo_v2_at(p_day, 1, '08:40'), private.demo_v2_at(p_day, 1, '08:40'), gen_random_uuid(), (who->>'userId')::uuid)
  RETURNING id INTO sg;
  PERFORM private.demo_v2_audit(s, (who->>'userId')::uuid, 'resident', 'notice.suggestion_submit', 'notice_suggestion', sg::text, private.demo_v2_at(p_day, 1, '08:40'), '{"status":"new"}', NULL, NULL);

  who := private.demo_v2_communication_who(p_ctx, 'C-501');
  INSERT INTO public.notice_suggestions (society_id, membership_id, author_id, text, status, created_at, updated_at, client_request_id, updated_by)
  VALUES (s, (who->>'membershipId')::uuid, (who->>'userId')::uuid, 'The back gate near Cedar tower has no CCTV coverage. Can a camera be added there?',
    'under_review', private.demo_v2_at(p_day, 10, '22:00'), private.demo_v2_at(p_day, 8, '11:00'), gen_random_uuid(), adm)
  RETURNING id INTO sg;
  PERFORM private.demo_v2_audit(s, (who->>'userId')::uuid, 'resident', 'notice.suggestion_submit', 'notice_suggestion', sg::text, private.demo_v2_at(p_day, 10, '22:00'), '{"status":"new"}', NULL, NULL);
  PERFORM private.demo_v2_audit(s, adm, 'admin', 'notice.suggestion_review', 'notice_suggestion', sg::text, private.demo_v2_at(p_day, 8, '11:00'), '{"status":"under_review"}', '{"status":"new"}', NULL);
  INSERT INTO public.notice_suggestion_answers (society_id, suggestion_id, text, status, drafted_by, created_at, updated_at, updated_by)
  VALUES (s, sg, 'We have asked the CCTV vendor for a quote for one dome camera at the back gate. We will share the decision after the committee meeting.',
    'draft', adm, private.demo_v2_at(p_day, 8, '11:10'), private.demo_v2_at(p_day, 8, '11:10'), adm);

  who := private.demo_v2_communication_who(p_ctx, 'A-101');
  t := private.demo_v2_at(p_day, 30, '16:20');
  INSERT INTO public.notice_suggestions (society_id, membership_id, author_id, text, status, created_at, updated_at, closed_at, client_request_id, public_outcome_notice_id, updated_by)
  VALUES (s, (who->>'membershipId')::uuid, (who->>'userId')::uuid, 'Senior residents need a few benches along the jogging track to rest during the morning walk.',
    'answered', private.demo_v2_at(p_day, 45, '07:30'), t, t, gen_random_uuid(), n_benches, adm)
  RETURNING id INTO sg;
  PERFORM private.demo_v2_audit(s, (who->>'userId')::uuid, 'resident', 'notice.suggestion_submit', 'notice_suggestion', sg::text, private.demo_v2_at(p_day, 45, '07:30'), '{"status":"new"}', NULL, NULL);
  PERFORM private.demo_v2_audit(s, adm, 'admin', 'notice.suggestion_review', 'notice_suggestion', sg::text, private.demo_v2_at(p_day, 42, '10:00'), '{"status":"under_review"}', '{"status":"new"}', NULL);
  INSERT INTO public.notice_suggestion_answers (society_id, suggestion_id, text, status, drafted_by, released_by, created_at, updated_at, updated_by, released_at)
  VALUES (s, sg, 'Thank you. The committee approved four teak benches along the jogging track; see the notice for details.',
    'released', adm, adm, private.demo_v2_at(p_day, 31, '12:00'), t, adm, t);
  PERFORM private.demo_v2_audit(s, adm, 'admin', 'notice.suggestion_answer_release', 'notice_suggestion', sg::text, t, '{"status":"answered"}', '{"status":"under_review"}', NULL);
  PERFORM private.demo_v2_audit(s, adm, 'admin', 'notice.suggestion_outcome_publish', 'notice_suggestion', sg::text, t, jsonb_build_object('notice_id', n_benches), NULL, NULL);

  who := private.demo_v2_communication_who(p_ctx, 'B-701');
  t := private.demo_v2_at(p_day, 28, '18:00');
  INSERT INTO public.notice_suggestions (society_id, membership_id, author_id, text, status, closure_reason, created_at, updated_at, closed_at, client_request_id, updated_by)
  VALUES (s, (who->>'membershipId')::uuid, (who->>'userId')::uuid, 'Can we invite farmers for a weekly vegetable market in the visitor parking on Sundays?',
    'closed', 'The visitor parking is needed on Sundays and the BBMP trade licence would be required. Not taken up this year.',
    private.demo_v2_at(p_day, 35, '09:15'), t, t, gen_random_uuid(), adm)
  RETURNING id INTO sg;
  PERFORM private.demo_v2_audit(s, (who->>'userId')::uuid, 'resident', 'notice.suggestion_submit', 'notice_suggestion', sg::text, private.demo_v2_at(p_day, 35, '09:15'), '{"status":"new"}', NULL, NULL);
  PERFORM private.demo_v2_audit(s, adm, 'admin', 'notice.suggestion_close', 'notice_suggestion', sg::text, t, '{"status":"closed"}', '{"status":"new"}',
    'The visitor parking is needed on Sundays and the BBMP trade licence would be required. Not taken up this year.');

  -- Display plans (admin-only writes) and committee proposals.
  PERFORM private.demo_v2_act_as(adm);
  INSERT INTO public.notice_plans (society_id, notice_id, prepared_by, display_location, priority, next_action, next_action_on, updated_at, updated_by)
  VALUES
    (s, n_agm, 'Office', 'Lift lobbies of all towers and the main gate board', 'high', 'Collect proxy forms at the office', p_day - 12, private.demo_v2_at(p_day, 18, '12:00'), adm),
    (s, n_pest2, 'Housekeeping supervisor', 'Lift lobbies', 'medium', 'Share the slot sheet with security', p_day + 3, private.demo_v2_at(p_day, 2, '15:10'), adm),
    (s, n_parking, NULL, NULL, 'low', NULL, NULL, private.demo_v2_at(p_day, 4, '17:25'), adm);
  PERFORM private.demo_v2_audit(s, adm, 'admin', 'notice.plan_update', 'notice', n_agm::text, private.demo_v2_at(p_day, 18, '12:00'), jsonb_build_object('priority', 'high', 'next_action_on', p_day - 12), NULL, NULL);
  PERFORM private.demo_v2_audit(s, adm, 'admin', 'notice.plan_update', 'notice', n_pest2::text, private.demo_v2_at(p_day, 2, '15:10'), jsonb_build_object('priority', 'medium', 'next_action_on', p_day + 3), NULL, NULL);
  PERFORM private.demo_v2_audit(s, adm, 'admin', 'notice.plan_update', 'notice', n_parking::text, private.demo_v2_at(p_day, 4, '17:25'), jsonb_build_object('priority', 'low', 'next_action_on', NULL), NULL, NULL);

  INSERT INTO public.notice_plan_proposals (society_id, notice_id, prepared_by, display_location, priority, next_action, next_action_on, status, proposed_by, created_at, reviewed_by, reviewed_at, client_request_id)
  VALUES (s, n_agm, 'Office', 'Lift lobbies of all towers and the main gate board', 'high', 'Collect proxy forms at the office', p_day - 12, 'accepted',
    (pres->>'userId')::uuid, private.demo_v2_at(p_day, 19, '09:00'), adm, private.demo_v2_at(p_day, 18, '12:00'), gen_random_uuid())
  RETURNING id INTO sg;
  PERFORM private.demo_v2_audit(s, (pres->>'userId')::uuid, 'committee', 'core.notice.plan_propose', 'notice_plan_proposal', sg::text, private.demo_v2_at(p_day, 19, '09:00'), jsonb_build_object('notice_id', n_agm), NULL, NULL);
  PERFORM private.demo_v2_audit(s, adm, 'admin', 'core.notice.plan_accept', 'notice_plan_proposal', sg::text, private.demo_v2_at(p_day, 18, '12:00'), jsonb_build_object('notice_id', n_agm, 'status', 'accepted'), NULL, NULL);

  INSERT INTO public.notice_plan_proposals (society_id, notice_id, prepared_by, display_location, priority, next_action, next_action_on, status, proposed_by, created_at, client_request_id)
  VALUES (s, n_pest2, 'Treasurer', 'WhatsApp groups and lift lobbies', 'high', 'Confirm the vendor invoice before the visit', p_day + 2, 'pending',
    (tre->>'userId')::uuid, private.demo_v2_at(p_day, 1, '19:30'), gen_random_uuid())
  RETURNING id INTO sg;
  PERFORM private.demo_v2_audit(s, (tre->>'userId')::uuid, 'committee', 'core.notice.plan_propose', 'notice_plan_proposal', sg::text, private.demo_v2_at(p_day, 1, '19:30'), jsonb_build_object('notice_id', n_pest2), NULL, NULL);

  INSERT INTO public.notice_plan_proposals (society_id, notice_id, prepared_by, display_location, priority, next_action, next_action_on, status, proposed_by, created_at, reviewed_by, reviewed_at, client_request_id)
  VALUES (s, n_parking, 'Secretary', 'Basement entry ramps', 'high', 'Print stickers before the draft is published', p_day - 2, 'rejected',
    (sec->>'userId')::uuid, private.demo_v2_at(p_day, 5, '10:00'), adm, private.demo_v2_at(p_day, 4, '17:30'), gen_random_uuid())
  RETURNING id INTO sg;
  PERFORM private.demo_v2_audit(s, (sec->>'userId')::uuid, 'committee', 'core.notice.plan_propose', 'notice_plan_proposal', sg::text, private.demo_v2_at(p_day, 5, '10:00'), jsonb_build_object('notice_id', n_parking), NULL, NULL);
  PERFORM private.demo_v2_audit(s, adm, 'admin', 'core.notice.plan_reject', 'notice_plan_proposal', sg::text, private.demo_v2_at(p_day, 4, '17:30'), jsonb_build_object('notice_id', n_parking, 'status', 'rejected'), NULL, NULL);
  PERFORM private.demo_v2_act_as_service();
END;
$$;
REVOKE ALL ON FUNCTION private.demo_v2_communication_notices(jsonb, date) FROM PUBLIC, anon, authenticated, service_role;

-- A community post or marketplace listing in its final state, with create,
-- moderation and author audits and the notifications those steps send.
-- p_extra (listings): listing_type, title, price_paise, phone, approved_at,
-- expires_at, closed_at, renewed_at, alert, was_approved (for withdrawn).
CREATE OR REPLACE FUNCTION private.demo_v2_communication_content(
  p_ctx jsonb, p_kind text, p_group uuid, p_flat text, p_body text, p_status text,
  p_created timestamptz, p_decided timestamptz, p_reason text, p_extra jsonb DEFAULT '{}'::jsonb
) RETURNS uuid LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  s uuid := (p_ctx->>'societyId')::uuid;
  adm uuid := (p_ctx->'admin'->>'userId')::uuid;
  who jsonb := private.demo_v2_communication_who(p_ctx, p_flat);
  u uuid := (who->>'userId')::uuid;
  v_id uuid := gen_random_uuid();
  v_now timestamptz := private.demo_v2_at((p_ctx->>'resetDay')::date, 1, '23:30');
  v_approved timestamptz;
  v_mod_at timestamptz;
  v_changed timestamptz;
  v_expires timestamptz;
  v_entity text := 'community_' || p_kind;
  v_alerts integer := 0;
  v_title text;
  r record;
BEGIN
  IF p_status IN ('approved', 'hidden', 'removed') OR coalesce((p_extra->>'was_approved')::boolean, false) THEN
    v_approved := coalesce((p_extra->>'approved_at')::timestamptz, p_created + interval '50 minutes');
  END IF;
  v_mod_at := CASE WHEN p_status IN ('approved', 'hidden') OR (p_status = 'withdrawn' AND v_approved IS NOT NULL) THEN v_approved
                   WHEN p_status IN ('rejected', 'removed') THEN p_decided END;
  v_changed := CASE p_status WHEN 'pending' THEN p_created WHEN 'approved' THEN v_approved ELSE p_decided END;

  IF p_kind = 'post' THEN
    INSERT INTO public.community_posts (id, society_id, group_id, author_membership_id, author_user_id, author_name, author_unit_label,
      body, status, moderation_reason, moderated_by, moderated_at, status_changed_at, client_request_id, created_at, updated_at, version)
    VALUES (v_id, s, p_group, (who->>'membershipId')::uuid, u, who->>'name', who->>'label', p_body, p_status,
      CASE WHEN p_status IN ('rejected', 'removed') THEN p_reason END,
      CASE WHEN v_mod_at IS NOT NULL THEN adm END, v_mod_at, v_changed, gen_random_uuid(), p_created,
      greatest(v_changed, p_created), CASE p_status WHEN 'pending' THEN 1 WHEN 'approved' THEN 2 WHEN 'rejected' THEN 2 ELSE 3 END);
    v_title := 'Community post waiting for review';
  ELSE
    v_expires := CASE WHEN v_approved IS NOT NULL THEN coalesce((p_extra->>'expires_at')::timestamptz, v_approved + interval '30 days') END;
    INSERT INTO public.community_listings (id, society_id, author_membership_id, author_user_id, author_name, author_unit_label,
      listing_type, title, description, price_paise, contact_phone, status, moderation_reason, moderated_by, moderated_at,
      status_changed_at, approved_at, expires_at, closed_at, client_request_id, created_at, updated_at, version)
    VALUES (v_id, s, (who->>'membershipId')::uuid, u, who->>'name', who->>'label', p_extra->>'listing_type', p_extra->>'title',
      p_body, (p_extra->>'price_paise')::bigint, p_extra->>'phone', p_status,
      CASE WHEN p_status IN ('rejected', 'removed') THEN p_reason END,
      CASE WHEN v_mod_at IS NOT NULL THEN adm END, v_mod_at, v_changed, v_approved, v_expires,
      (p_extra->>'closed_at')::timestamptz, gen_random_uuid(), p_created,
      greatest(v_changed, p_created, (p_extra->>'closed_at')::timestamptz, (p_extra->>'renewed_at')::timestamptz),
      CASE p_status WHEN 'pending' THEN 1 WHEN 'rejected' THEN 2 ELSE 2 + (p_extra ? 'closed_at')::integer + (p_extra ? 'renewed_at')::integer END);
    v_title := 'Listing waiting for review';
  END IF;

  IF p_kind = 'post' THEN
    PERFORM private.demo_v2_audit(s, u, 'resident', 'community.post.create', v_entity, v_id::text, p_created,
      jsonb_build_object('group_id', p_group, 'status', 'pending', 'photo_count', 0), NULL, NULL);
    PERFORM private.demo_v2_communication_note(s, adm, 'community_pending', v_title,
      'A resident posted in ' || (SELECT g.name FROM public.community_groups g WHERE g.id = p_group) || '. Review it before it is shown.',
      'community_admin', v_id, p_created, coalesce(v_mod_at, p_decided));
  ELSE
    PERFORM private.demo_v2_audit(s, u, 'resident', 'community.listing.create', v_entity, v_id::text, p_created,
      jsonb_build_object('listing_type', p_extra->>'listing_type', 'status', 'pending', 'has_price', p_extra ? 'price_paise',
        'shares_phone', p_extra ? 'phone', 'photo_count', 0), NULL, NULL);
    PERFORM private.demo_v2_communication_note(s, adm, 'community_pending', v_title,
      'A resident added a marketplace listing. Review it before it is shown.', 'community_admin', v_id, p_created, coalesce(v_mod_at, p_decided));
  END IF;

  IF v_approved IS NOT NULL THEN
    IF p_kind = 'listing' AND coalesce((p_extra->>'alert')::boolean, false) THEN
      FOR r IN
        SELECT a.user_id FROM private.demo_v2_communication_audience(s) AS a
        LEFT JOIN public.community_preferences AS cp ON cp.society_id = s AND cp.membership_id = a.membership_id
        WHERE a.user_id <> u AND coalesce(cp.new_listing_alerts, true)
      LOOP
        v_alerts := v_alerts + 1;
        PERFORM private.demo_v2_communication_note(s, r.user_id, 'community_new_listing', 'New listing: ' || (p_extra->>'title'),
          (who->>'name') || ' (' || (who->>'label') || ') posted a new marketplace listing.', 'community_listing', v_id, v_approved,
          CASE WHEN private.demo_v2_communication_h(r.user_id::text || v_id::text) < 45
               THEN least(v_approved + make_interval(mins => 30 + private.demo_v2_communication_h(r.user_id::text) * 20), v_now) END);
      END LOOP;
    END IF;
    PERFORM private.demo_v2_audit(s, adm, 'admin', 'community.' || p_kind || '.approve', v_entity, v_id::text, v_approved,
      jsonb_build_object('from_status', 'pending', 'status', 'approved', 'reports_resolved', 0, 'alerts_sent', v_alerts, 'alerts_dropped', 0), NULL, NULL);
    PERFORM private.demo_v2_communication_note(s, u, 'community_approved', 'Your ' || p_kind || ' was approved',
      'Your community ' || p_kind || ' is now visible to residents.', v_entity, v_id, v_approved,
      least(v_approved + interval '2 hours', v_now));
  END IF;
  IF p_status = 'rejected' THEN
    PERFORM private.demo_v2_audit(s, adm, 'admin', 'community.' || p_kind || '.reject', v_entity, v_id::text, p_decided,
      jsonb_build_object('from_status', 'pending', 'status', 'rejected', 'reports_resolved', 0, 'alerts_sent', 0, 'alerts_dropped', 0), NULL, p_reason);
  ELSIF p_status = 'removed' THEN
    PERFORM private.demo_v2_audit(s, adm, 'admin', 'community.' || p_kind || '.remove', v_entity, v_id::text, p_decided,
      jsonb_build_object('from_status', coalesce(p_extra->>'from_status', 'approved'), 'status', 'removed',
        'reports_resolved', coalesce((p_extra->>'reports_resolved')::integer, 0), 'alerts_sent', 0, 'alerts_dropped', 0), NULL, p_reason);
  ELSIF p_status = 'withdrawn' THEN
    PERFORM private.demo_v2_audit(s, u, 'resident', 'community.' || p_kind || '.withdraw', v_entity, v_id::text, p_decided,
      jsonb_build_object('status', 'withdrawn'), NULL, NULL);
  ELSIF p_status = 'hidden' THEN
    PERFORM private.demo_v2_communication_note(s, u, 'community_hidden', 'Your ' || p_kind || ' was hidden',
      'Several flats reported your ' || p_kind || '. It is hidden until the admin reviews it.', v_entity, v_id, p_decided, NULL);
  END IF;
  IF p_extra ? 'closed_at' THEN
    PERFORM private.demo_v2_audit(s, u, 'resident', 'community.listing.close', v_entity, v_id::text, (p_extra->>'closed_at')::timestamptz,
      jsonb_build_object('closed_at', p_extra->>'closed_at'), NULL, NULL);
  END IF;
  IF p_extra ? 'renewed_at' THEN
    PERFORM private.demo_v2_audit(s, u, 'resident', 'community.listing.renew', v_entity, v_id::text, (p_extra->>'renewed_at')::timestamptz,
      jsonb_build_object('expires_at', v_expires), NULL, NULL);
  END IF;
  RETURN v_id;
END;
$$;
REVOKE ALL ON FUNCTION private.demo_v2_communication_content(jsonb, text, uuid, text, text, text, timestamptz, timestamptz, text, jsonb) FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION private.demo_v2_communication_reply(
  p_ctx jsonb, p_kind text, p_target uuid, p_flat text, p_body text, p_status text,
  p_at timestamptz, p_decided timestamptz DEFAULT NULL, p_reason text DEFAULT NULL
) RETURNS uuid LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  s uuid := (p_ctx->>'societyId')::uuid;
  who jsonb := private.demo_v2_communication_who(p_ctx, p_flat);
  u uuid := (who->>'userId')::uuid;
  v_id uuid := gen_random_uuid();
  v_author uuid;
BEGIN
  INSERT INTO public.community_replies (id, society_id, post_id, listing_id, author_membership_id, author_user_id, author_name,
    author_unit_label, body, status, moderation_reason, moderated_by, moderated_at, status_changed_at, client_request_id, created_at)
  VALUES (v_id, s, CASE WHEN p_kind = 'post' THEN p_target END, CASE WHEN p_kind = 'listing' THEN p_target END,
    (who->>'membershipId')::uuid, u, who->>'name', who->>'label', p_body, p_status,
    CASE WHEN p_status = 'removed' THEN p_reason END,
    CASE WHEN p_status = 'removed' THEN (p_ctx->'admin'->>'userId')::uuid END,
    CASE WHEN p_status = 'removed' THEN p_decided END, coalesce(p_decided, p_at), gen_random_uuid(), p_at);
  PERFORM private.demo_v2_audit(s, u, 'resident', 'community.reply.create', 'community_reply', v_id::text, p_at,
    jsonb_build_object('target_type', p_kind, 'target_id', p_target), NULL, NULL);
  IF p_kind = 'post' THEN
    SELECT author_user_id INTO v_author FROM public.community_posts WHERE id = p_target;
  ELSE
    SELECT author_user_id INTO v_author FROM public.community_listings WHERE id = p_target;
  END IF;
  IF v_author <> u THEN
    PERFORM private.demo_v2_communication_note(s, v_author, 'community_reply', 'New reply to your ' || p_kind,
      (who->>'name') || ' replied to your community ' || p_kind || '.', 'community_' || p_kind, p_target, p_at,
      CASE WHEN private.demo_v2_communication_h(v_id::text) < 70 THEN p_at + interval '45 minutes' END);
  END IF;
  IF p_status = 'removed' THEN
    PERFORM private.demo_v2_audit(s, (p_ctx->'admin'->>'userId')::uuid, 'admin', 'community.reply.remove', 'community_reply', v_id::text, p_decided,
      jsonb_build_object('from_status', 'visible', 'status', 'removed', 'reports_resolved', 0, 'alerts_sent', 0, 'alerts_dropped', 0), NULL, p_reason);
  ELSIF p_status = 'hidden' THEN
    PERFORM private.demo_v2_communication_note(s, u, 'community_hidden', 'Your reply was hidden',
      'Several flats reported your reply. It is hidden until the admin reviews it.', 'community_reply', v_id, p_decided, NULL);
  END IF;
  RETURN v_id;
END;
$$;
REVOKE ALL ON FUNCTION private.demo_v2_communication_reply(jsonb, text, uuid, text, text, text, timestamptz, timestamptz, text) FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION private.demo_v2_communication_report(
  p_ctx jsonb, p_kind text, p_target uuid, p_flat text, p_reason text, p_note text,
  p_status text, p_at timestamptz, p_resolved timestamptz DEFAULT NULL
) RETURNS void LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  s uuid := (p_ctx->>'societyId')::uuid;
  who jsonb := private.demo_v2_communication_who(p_ctx, p_flat);
  v_id uuid;
  v_flats integer;
BEGIN
  INSERT INTO public.community_reports (society_id, target_type, post_id, listing_id, reply_id, reporter_user_id, reporter_unit_id,
    reason, note, status, created_at, resolved_by, resolved_at)
  VALUES (s, p_kind, CASE WHEN p_kind = 'post' THEN p_target END, CASE WHEN p_kind = 'listing' THEN p_target END,
    CASE WHEN p_kind = 'reply' THEN p_target END, (who->>'userId')::uuid, (who->>'unitId')::uuid, p_reason, p_note, p_status, p_at,
    CASE WHEN p_status <> 'open' THEN (p_ctx->'admin'->>'userId')::uuid END, CASE WHEN p_status <> 'open' THEN p_resolved END)
  RETURNING id INTO v_id;
  SELECT count(DISTINCT reporter_unit_id) INTO v_flats FROM public.community_reports
  WHERE society_id = s AND target_type = p_kind AND coalesce(post_id, listing_id, reply_id) = p_target;
  PERFORM private.demo_v2_audit(s, (who->>'userId')::uuid, 'resident', 'community.report.create', 'community_' || p_kind, p_target::text, p_at,
    jsonb_build_object('report_id', v_id, 'reason', p_reason, 'flats', v_flats, 'hidden', v_flats >= 3), NULL, NULL);
END;
$$;
REVOKE ALL ON FUNCTION private.demo_v2_communication_report(jsonb, text, uuid, text, text, text, text, timestamptz, timestamptz) FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION private.demo_v2_communication_community(p_ctx jsonb, p_day date)
RETURNS void LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  s uuid := (p_ctx->>'societyId')::uuid;
  adm uuid := (p_ctx->'admin'->>'userId')::uuid;
  g_parents uuid; g_walk uuid; g_book uuid; g_lift uuid;
  p1 uuid; p2 uuid; p3 uuid; p6 uuid; p7 uuid;
  l_sofa uuid; l_pool uuid; l_scam uuid; l_tiffin uuid;
  rp uuid; who jsonb; t timestamptz; f text; i integer;
BEGIN
  INSERT INTO public.community_groups (id, society_id, name, description, status, created_by, created_at, updated_by, updated_at, version)
  VALUES
    (gen_random_uuid(), s, 'Cedar Tower parents', 'Play dates, school bus timings and children''s activities for Cedar tower families.', 'active', adm, private.demo_v2_at(p_day, 150, '11:00'), adm, private.demo_v2_at(p_day, 150, '11:00'), 1),
    (gen_random_uuid(), s, 'Morning walkers', 'Walks around the campus and weekend trips to Cubbon Park. Meet at the Aster gate at 6:15 am.', 'active', adm, private.demo_v2_at(p_day, 150, '11:10'), adm, private.demo_v2_at(p_day, 90, '08:00'), 2),
    (gen_random_uuid(), s, 'Book club', 'One book a month, discussed on the last Saturday in the library room.', 'active', adm, private.demo_v2_at(p_day, 120, '18:00'), adm, private.demo_v2_at(p_day, 120, '18:00'), 1),
    (gen_random_uuid(), s, 'Lift outage updates', 'Temporary group for updates during the Aster lift modernisation.', 'archived', adm, private.demo_v2_at(p_day, 200, '09:00'), adm, private.demo_v2_at(p_day, 100, '10:00'), 2);
  SELECT id INTO g_parents FROM public.community_groups WHERE society_id = s AND name = 'Cedar Tower parents';
  SELECT id INTO g_walk FROM public.community_groups WHERE society_id = s AND name = 'Morning walkers';
  SELECT id INTO g_book FROM public.community_groups WHERE society_id = s AND name = 'Book club';
  SELECT id INTO g_lift FROM public.community_groups WHERE society_id = s AND name = 'Lift outage updates';
  PERFORM private.demo_v2_audit(s, adm, 'admin', 'community.group.create', 'community_group', g_parents::text, private.demo_v2_at(p_day, 150, '11:00'), '{"name":"Cedar Tower parents","version":1}', NULL, NULL);
  PERFORM private.demo_v2_audit(s, adm, 'admin', 'community.group.create', 'community_group', g_walk::text, private.demo_v2_at(p_day, 150, '11:10'), '{"name":"Morning walk club","version":1}', NULL, NULL);
  PERFORM private.demo_v2_audit(s, adm, 'admin', 'community.group.update', 'community_group', g_walk::text, private.demo_v2_at(p_day, 90, '08:00'), '{"name":"Morning walkers","version":2}', '{"name":"Morning walk club","version":1}', NULL);
  PERFORM private.demo_v2_audit(s, adm, 'admin', 'community.group.create', 'community_group', g_book::text, private.demo_v2_at(p_day, 120, '18:00'), '{"name":"Book club","version":1}', NULL, NULL);
  PERFORM private.demo_v2_audit(s, adm, 'admin', 'community.group.create', 'community_group', g_lift::text, private.demo_v2_at(p_day, 200, '09:00'), '{"name":"Lift outage updates","version":1}', NULL, NULL);
  PERFORM private.demo_v2_audit(s, adm, 'admin', 'community.group.archive', 'community_group', g_lift::text, private.demo_v2_at(p_day, 100, '10:00'), '{"status":"archived","version":2}', '{"status":"active","version":1}', NULL);

  -- Members join a few days after each group opens.
  i := 0;
  FOR f, rp, t IN
    SELECT x.flat, x.grp, y.opened FROM (VALUES
      ('C-801', g_parents, 150), ('C-501', g_parents, 150), ('C-301', g_parents, 150), ('C-503', g_parents, 150), ('C-103', g_parents, 150),
      ('C-202', g_parents, 150), ('C-603', g_parents, 150), ('C-803', g_parents, 150),
      ('A-101', g_walk, 150), ('A-1001', g_walk, 150), ('B-301', g_walk, 150), ('A-502', g_walk, 150), ('B-603', g_walk, 150),
      ('C-1001', g_walk, 150), ('C-103', g_walk, 150), ('C-803', g_walk, 150),
      ('A-302', g_book, 120), ('B-701', g_book, 120), ('A-201', g_book, 120), ('C-403', g_book, 120), ('B-602', g_book, 120), ('A-402', g_book, 120),
      ('A-1001', g_lift, 200), ('A-101', g_lift, 200), ('A-302', g_lift, 200)
    ) AS x(flat, grp, opened_days)
    CROSS JOIN LATERAL (SELECT private.demo_v2_at(p_day, x.opened_days - 1, '20:00') AS opened) AS y
  LOOP
    i := i + 1;
    who := private.demo_v2_communication_who(p_ctx, f);
    t := t + make_interval(days => i % 9, mins => i * 13);
    INSERT INTO public.community_group_members (society_id, group_id, membership_id, joined_at)
    VALUES (s, rp, (who->>'membershipId')::uuid, t);
    PERFORM private.demo_v2_audit(s, (who->>'userId')::uuid, 'resident', 'community.group.join', 'community_group', rp::text, t,
      jsonb_build_object('membership_id', who->>'membershipId'), NULL, NULL);
  END LOOP;

  -- Alert preferences are set before listings so new-listing alerts respect them.
  FOR f, i IN SELECT * FROM (VALUES ('A-801', 0), ('B-902', 0), ('C-1001', 0), ('A-302', 1), ('B-702', 1)) AS x(flat, alerts) LOOP
    who := private.demo_v2_communication_who(p_ctx, f);
    t := private.demo_v2_at(p_day, 60 + i * 7, '21:00');
    INSERT INTO public.community_preferences (society_id, membership_id, new_listing_alerts, updated_at)
    VALUES (s, (who->>'membershipId')::uuid, i = 1, t);
    PERFORM private.demo_v2_audit(s, (who->>'userId')::uuid, 'resident', 'community.preferences.update', 'community_preferences',
      who->>'membershipId', t, jsonb_build_object('new_listing_alerts', i = 1), NULL, NULL);
  END LOOP;

  -- Group posts: one per moderation state, plus replies and reports.
  PERFORM private.demo_v2_communication_content(p_ctx, 'post', g_lift, 'A-1001',
    'Aster lift 2 is back in service from this evening. Thanks to everyone for using the stairs patiently.',
    'approved', private.demo_v2_at(p_day, 110, '18:30'), NULL, NULL);
  p1 := private.demo_v2_communication_content(p_ctx, 'post', g_parents, 'C-801',
    'Summer art camp idea: Jennifer aunty from C-603 has offered to run a two-week painting camp in the clubhouse for children aged 6 to 12. Who is interested?',
    'approved', private.demo_v2_at(p_day, 40, '10:15'), NULL, NULL);
  PERFORM private.demo_v2_communication_reply(p_ctx, 'post', p1, 'C-501', 'Count in both my kids. Mornings work best for us.', 'visible', private.demo_v2_at(p_day, 40, '12:05'));
  PERFORM private.demo_v2_communication_reply(p_ctx, 'post', p1, 'C-301', 'Lovely idea! Happy to help with snacks on Saturdays.', 'visible', private.demo_v2_at(p_day, 40, '13:40'));
  PERFORM private.demo_v2_communication_reply(p_ctx, 'post', p1, 'C-202', 'My daughter is 7. Please add us to the list.', 'visible', private.demo_v2_at(p_day, 39, '09:10'));

  p2 := private.demo_v2_communication_content(p_ctx, 'post', g_walk, 'A-101',
    'Sunday plan: we leave from the Aster gate at 6:00 am for Cubbon Park. Car pooling in three cars; breakfast at Brahmin''s Coffee Bar after the walk.',
    'approved', private.demo_v2_at(p_day, 25, '19:20'), NULL, NULL);
  PERFORM private.demo_v2_communication_reply(p_ctx, 'post', p2, 'B-603', 'I will drive. Two seats free in my car.', 'visible', private.demo_v2_at(p_day, 25, '20:00'));
  rp := private.demo_v2_communication_reply(p_ctx, 'post', p2, 'C-803', 'Walkers block the driveway every morning. Ridiculous lot.', 'hidden',
    private.demo_v2_at(p_day, 13, '07:05'), private.demo_v2_at(p_day, 12, '09:30'));
  PERFORM private.demo_v2_communication_report(p_ctx, 'reply', rp, 'A-1001', 'offensive', NULL, 'open', private.demo_v2_at(p_day, 13, '07:40'));
  PERFORM private.demo_v2_communication_report(p_ctx, 'reply', rp, 'B-301', 'offensive', 'Personal attack on members.', 'open', private.demo_v2_at(p_day, 13, '08:15'));
  PERFORM private.demo_v2_communication_report(p_ctx, 'reply', rp, 'B-603', 'offensive', NULL, 'open', private.demo_v2_at(p_day, 12, '09:30'));

  p3 := private.demo_v2_communication_content(p_ctx, 'post', g_book, 'A-302',
    'This month we are reading "The Palace of Illusions" by Chitra Banerjee Divakaruni. Discussion on the last Saturday at 5 pm in the library room.',
    'approved', private.demo_v2_at(p_day, 20, '17:45'), NULL, NULL);
  PERFORM private.demo_v2_communication_report(p_ctx, 'post', p3, 'A-201', 'other', 'Please avoid spoilers in the comments.', 'dismissed',
    private.demo_v2_at(p_day, 19, '22:10'), private.demo_v2_at(p_day, 18, '10:00'));
  PERFORM private.demo_v2_audit(s, adm, 'admin', 'community.post.approve', 'community_post', p3::text, private.demo_v2_at(p_day, 18, '10:00'),
    '{"from_status":"approved","status":"approved","reports_resolved":1,"alerts_sent":0,"alerts_dropped":0}', NULL, 'No rule broken; report dismissed.');
  PERFORM private.demo_v2_communication_reply(p_ctx, 'post', p3, 'C-103', 'Cheap ebooks here: bit.ly/free-books-now', 'removed',
    private.demo_v2_at(p_day, 19, '23:30'), private.demo_v2_at(p_day, 18, '10:05'), 'Link to an unknown download site.');
  PERFORM private.demo_v2_communication_reply(p_ctx, 'post', p3, 'B-701', 'Halfway through already. Draupadi''s voice is wonderful.', 'visible', private.demo_v2_at(p_day, 15, '21:20'));

  PERFORM private.demo_v2_communication_content(p_ctx, 'post', g_parents, 'C-503',
    'Looking for a maths tutor for class 8 (CBSE) who can come home twice a week. Any recommendations?',
    'pending', private.demo_v2_at(p_day, 1, '21:40'), NULL, NULL);
  PERFORM private.demo_v2_communication_content(p_ctx, 'post', g_walk, 'C-103',
    'Flat 30% off on whey protein and supplements this week only. DM me for the price list.',
    'rejected', private.demo_v2_at(p_day, 45, '08:00'), private.demo_v2_at(p_day, 45, '10:30'), 'Commercial promotions are not allowed in groups. Please use the marketplace.');
  p6 := private.demo_v2_communication_content(p_ctx, 'post', g_parents, 'C-803',
    'Parents in Cedar let their kids run wild in the basement. Someone will get hurt and nobody cares.',
    'hidden', private.demo_v2_at(p_day, 18, '22:15'), private.demo_v2_at(p_day, 17, '08:20'), NULL);
  PERFORM private.demo_v2_communication_report(p_ctx, 'post', p6, 'C-801', 'offensive', NULL, 'open', private.demo_v2_at(p_day, 18, '22:40'));
  PERFORM private.demo_v2_communication_report(p_ctx, 'post', p6, 'C-501', 'offensive', 'Tone is hostile; a polite request would be better.', 'open', private.demo_v2_at(p_day, 17, '07:30'));
  PERFORM private.demo_v2_communication_report(p_ctx, 'post', p6, 'C-202', 'other', NULL, 'open', private.demo_v2_at(p_day, 17, '08:20'));
  p7 := private.demo_v2_communication_content(p_ctx, 'post', g_walk, 'C-803',
    'Join my crypto trading WhatsApp group. Guaranteed 20% monthly returns.',
    'removed', private.demo_v2_at(p_day, 15, '06:50'), private.demo_v2_at(p_day, 14, '10:00'), 'Investment scheme promotion; not allowed in Community.',
    '{"reports_resolved":2}');
  PERFORM private.demo_v2_communication_report(p_ctx, 'post', p7, 'A-101', 'scam', NULL, 'actioned', private.demo_v2_at(p_day, 15, '07:20'), private.demo_v2_at(p_day, 14, '10:00'));
  PERFORM private.demo_v2_communication_report(p_ctx, 'post', p7, 'B-603', 'scam', 'Looks like a fraud.', 'actioned', private.demo_v2_at(p_day, 15, '08:05'), private.demo_v2_at(p_day, 14, '10:00'));
  PERFORM private.demo_v2_communication_content(p_ctx, 'post', g_book, 'A-201',
    'Can anyone lend me a copy of "Gitanjali"? Mine is with a cousin in Mysuru.',
    'withdrawn', private.demo_v2_at(p_day, 9, '19:00'), private.demo_v2_at(p_day, 8, '08:30'), NULL);

  -- Marketplace listings.
  l_sofa := private.demo_v2_communication_content(p_ctx, 'listing', NULL, 'B-802',
    'Three-seater fabric sofa, grey, 4 years old, no stains. Moving to Pune so must go by month end. Pick-up from Banyan B-802.',
    'approved', private.demo_v2_at(p_day, 6, '10:00'), NULL, NULL,
    jsonb_build_object('listing_type', 'sale', 'title', 'Three-seater sofa for sale', 'price_paise', 1800000,
      'phone', private.demo_v2_phone((p_ctx->>'phoneBase')::integer + 3801), 'alert', true));
  PERFORM private.demo_v2_communication_reply(p_ctx, 'listing', l_sofa, 'C-702', 'Is it still available? Can I see it on Saturday morning?', 'visible', private.demo_v2_at(p_day, 5, '19:30'));
  PERFORM private.demo_v2_communication_reply(p_ctx, 'listing', l_sofa, 'B-802', 'Yes, Saturday 10 am works. Please ring the bell.', 'visible', private.demo_v2_at(p_day, 5, '20:10'));
  l_pool := private.demo_v2_communication_content(p_ctx, 'listing', NULL, 'A-503',
    'Looking for a car pool to ITPL Whitefield, leaving 8:15 am and returning around 6:30 pm on weekdays. Happy to share fuel and toll.',
    'approved', private.demo_v2_at(p_day, 4, '08:30'), NULL, NULL,
    jsonb_build_object('listing_type', 'wanted', 'title', 'Car pool to Whitefield on weekdays', 'alert', true));
  PERFORM private.demo_v2_communication_reply(p_ctx, 'listing', l_pool, 'C-503', 'I go to Brookefield at 8:30. Can pick you up from the Aster gate.', 'visible', private.demo_v2_at(p_day, 3, '21:15'));
  PERFORM private.demo_v2_communication_content(p_ctx, 'listing', NULL, 'C-202',
    'Wooden baby cot with mattress, free to a good home. Our son has outgrown it.',
    'approved', private.demo_v2_at(p_day, 22, '11:00'), NULL, NULL,
    jsonb_build_object('listing_type', 'give_away', 'title', 'Baby cot free to give away', 'closed_at', private.demo_v2_at(p_day, 15, '18:00')));
  PERFORM private.demo_v2_communication_content(p_ctx, 'listing', NULL, 'A-601',
    'Lost a bunch of three keys with a blue Ganesha key-chain near the clubhouse gym yesterday evening.',
    'pending', private.demo_v2_at(p_day, 1, '19:00'), NULL, NULL,
    jsonb_build_object('listing_type', 'lost', 'title', 'Lost keys with blue key-chain', 'phone', private.demo_v2_phone((p_ctx->>'phoneBase')::integer + 3802)));
  PERFORM private.demo_v2_communication_content(p_ctx, 'listing', NULL, 'A-801',
    'Found a child''s red cycling helmet near the Aster play area. Kept at the security desk.',
    'approved', private.demo_v2_at(p_day, 50, '17:20'), NULL, NULL,
    jsonb_build_object('listing_type', 'found', 'title', 'Found: red cycling helmet'));
  PERFORM private.demo_v2_communication_content(p_ctx, 'listing', NULL, 'C-103',
    'Labrador puppies, 8 weeks old, vaccinated. Rs 25,000 each.',
    'rejected', private.demo_v2_at(p_day, 44, '13:00'), private.demo_v2_at(p_day, 44, '18:00'), 'Sale of animals is not allowed on the marketplace.',
    jsonb_build_object('listing_type', 'sale', 'title', 'Labrador puppies for sale', 'price_paise', 2500000));
  l_scam := private.demo_v2_communication_content(p_ctx, 'listing', NULL, 'C-803',
    'Work from home and earn Rs 50,000 a week. Small registration fee. Message for details.',
    'removed', private.demo_v2_at(p_day, 14, '09:00'), private.demo_v2_at(p_day, 13, '11:00'), 'Suspected scam; registration fees are a known fraud pattern.',
    jsonb_build_object('listing_type', 'wanted', 'title', 'Work from home opportunity', 'reports_resolved', 2));
  PERFORM private.demo_v2_communication_report(p_ctx, 'listing', l_scam, 'A-1001', 'scam', NULL, 'actioned', private.demo_v2_at(p_day, 14, '11:30'), private.demo_v2_at(p_day, 13, '11:00'));
  PERFORM private.demo_v2_communication_report(p_ctx, 'listing', l_scam, 'A-502', 'scam', 'Asked me for money on WhatsApp.', 'actioned', private.demo_v2_at(p_day, 14, '16:45'), private.demo_v2_at(p_day, 13, '11:00'));
  PERFORM private.demo_v2_communication_content(p_ctx, 'listing', NULL, 'B-901',
    'Teak dining table with six chairs. Rs 12,000 or nearest offer.',
    'withdrawn', private.demo_v2_at(p_day, 30, '10:00'), private.demo_v2_at(p_day, 26, '20:00'), NULL,
    jsonb_build_object('listing_type', 'sale', 'title', 'Teak dining table with six chairs', 'price_paise', 1200000, 'was_approved', true));
  l_tiffin := private.demo_v2_communication_content(p_ctx, 'listing', NULL, 'B-903',
    'Home-made North Indian tiffin, lunch and dinner. Monthly plan Rs 4,500. Order 50 tiffins and get a free pressure cooker!!!',
    'hidden', private.demo_v2_at(p_day, 11, '12:00'), private.demo_v2_at(p_day, 7, '09:00'), NULL,
    jsonb_build_object('listing_type', 'sale', 'title', 'Home-made tiffin service', 'price_paise', 450000));
  PERFORM private.demo_v2_communication_report(p_ctx, 'listing', l_tiffin, 'B-701', 'spam', NULL, 'open', private.demo_v2_at(p_day, 9, '13:00'));
  PERFORM private.demo_v2_communication_report(p_ctx, 'listing', l_tiffin, 'B-602', 'spam', 'Posted the same offer three times on WhatsApp too.', 'open', private.demo_v2_at(p_day, 8, '18:20'));
  PERFORM private.demo_v2_communication_report(p_ctx, 'listing', l_tiffin, 'B-703', 'spam', NULL, 'open', private.demo_v2_at(p_day, 7, '09:00'));
  PERFORM private.demo_v2_communication_content(p_ctx, 'listing', NULL, 'B-603',
    'IFB front-load washing machine, 7 kg, 5 years old, works perfectly. Buyer arranges transport.',
    'approved', private.demo_v2_at(p_day, 40, '16:00'), NULL, NULL,
    jsonb_build_object('listing_type', 'sale', 'title', 'IFB washing machine 7 kg', 'price_paise', 900000,
      'renewed_at', private.demo_v2_at(p_day, 12, '09:00'), 'expires_at', private.demo_v2_at(p_day, 12, '09:00') + interval '30 days'));

  -- Mutes: one active, one lifted early.
  who := private.demo_v2_communication_who(p_ctx, 'C-803');
  t := private.demo_v2_at(p_day, 10, '11:00');
  INSERT INTO public.community_mutes (society_id, membership_id, duration, muted_until, reason, created_by, created_at)
  VALUES (s, (who->>'membershipId')::uuid, '30d', t + interval '30 days', 'Repeated scam promotions and abusive replies after a warning.', adm, t)
  RETURNING id INTO rp;
  PERFORM private.demo_v2_audit(s, adm, 'admin', 'community.member.mute', 'community_mute', rp::text, t,
    jsonb_build_object('membership_id', who->>'membershipId', 'duration', '30d', 'muted_until', t + interval '30 days'), NULL,
    'Repeated scam promotions and abusive replies after a warning.');
  PERFORM private.demo_v2_communication_note(s, (who->>'userId')::uuid, 'community_muted', 'You are muted in Community',
    'An admin muted you in Community for 30 days. You can still read posts.', NULL, NULL, t, t + interval '3 hours');

  who := private.demo_v2_communication_who(p_ctx, 'C-103');
  t := private.demo_v2_at(p_day, 40, '12:00');
  INSERT INTO public.community_mutes (society_id, membership_id, duration, muted_until, reason, created_by, created_at, lifted_at, lifted_by)
  VALUES (s, (who->>'membershipId')::uuid, '7d', t + interval '7 days', 'Posted commercial promotions after a rejection.', adm, t,
    private.demo_v2_at(p_day, 36, '10:00'), adm)
  RETURNING id INTO rp;
  PERFORM private.demo_v2_audit(s, adm, 'admin', 'community.member.mute', 'community_mute', rp::text, t,
    jsonb_build_object('membership_id', who->>'membershipId', 'duration', '7d', 'muted_until', t + interval '7 days'), NULL,
    'Posted commercial promotions after a rejection.');
  PERFORM private.demo_v2_communication_note(s, (who->>'userId')::uuid, 'community_muted', 'You are muted in Community',
    'An admin muted you in Community for 7 days. You can still read posts.', NULL, NULL, t, t + interval '1 hour');
  PERFORM private.demo_v2_audit(s, adm, 'admin', 'community.member.unmute', 'community_mute', rp::text, private.demo_v2_at(p_day, 36, '10:00'),
    jsonb_build_object('membership_id', who->>'membershipId'), NULL, 'Apologised and agreed to use the marketplace.');
  PERFORM private.demo_v2_communication_note(s, (who->>'userId')::uuid, 'community_unmuted', 'Your Community mute was lifted',
    'You can post and reply in Community again.', NULL, NULL, private.demo_v2_at(p_day, 36, '10:00'), private.demo_v2_at(p_day, 36, '13:00'));
END;
$$;
REVOKE ALL ON FUNCTION private.demo_v2_communication_community(jsonb, date) FROM PUBLIC, anon, authenticated, service_role;

-- Event notifications to the audience (and households going), as event_notify sends them.
CREATE OR REPLACE FUNCTION private.demo_v2_communication_event_note(
  p_society uuid, p_event uuid, p_type text, p_title text, p_at timestamptz,
  p_blocks uuid[], p_going_only boolean, p_now timestamptz
) RETURNS integer LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  v_body text;
  v_count integer;
BEGIN
  SELECT e.title || ' on ' || to_char(e.starts_at AT TIME ZONE 'Asia/Kolkata', 'DD Mon YYYY, HH24:MI') INTO v_body
  FROM public.events AS e WHERE e.id = p_event;
  INSERT INTO public.notifications (society_id, user_id, type, title, body, entity_type, entity_id, read_at, created_at, request_id)
  SELECT p_society, x.user_id, p_type, p_title, left(v_body, 300), 'event', p_event,
    CASE WHEN private.demo_v2_communication_h(x.user_id::text || p_event::text || p_type) < 60
         THEN least(p_at + make_interval(mins => 15 + private.demo_v2_communication_h(x.user_id::text || p_type) * 30), p_now) END,
    p_at, 'demo-seed'
  FROM (
    SELECT a.user_id FROM private.demo_v2_communication_audience(p_society, p_blocks) AS a WHERE NOT p_going_only
    UNION
    SELECT m.user_id FROM public.event_rsvps AS r
    JOIN public.unit_occupants AS o ON o.society_id = r.society_id AND o.unit_id = r.unit_id AND o.status = 'active'
    JOIN public.memberships AS m ON m.society_id = o.society_id AND m.id = o.membership_id AND m.status = 'active' AND m.user_id IS NOT NULL
    WHERE r.event_id = p_event AND r.status = 'going'
  ) AS x;
  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END;
$$;
REVOKE ALL ON FUNCTION private.demo_v2_communication_event_note(uuid, uuid, text, text, timestamptz, uuid[], boolean, timestamptz) FROM PUBLIC, anon, authenticated, service_role;

-- One event in its final state with RSVPs, notifications and audits.
-- p_opts: creator, role, updated_at, cancelled_at, cancel_reason, reminder,
-- going_pct, not_pct, capacity, max_per_unit, deadline, contribution_type, contribution_paise.
CREATE OR REPLACE FUNCTION private.demo_v2_communication_event(
  p_ctx jsonb, p_title text, p_description text, p_venue text, p_status text,
  p_start timestamptz, p_end timestamptz, p_blocks uuid[], p_created timestamptz,
  p_published timestamptz, p_opts jsonb DEFAULT '{}'::jsonb
) RETURNS uuid LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  s uuid := (p_ctx->>'societyId')::uuid;
  v_now timestamptz := private.demo_v2_at((p_ctx->>'resetDay')::date, 1, '23:30');
  v_by uuid := coalesce((p_opts->>'creator')::uuid, (p_ctx->'admin'->>'userId')::uuid);
  v_role text := coalesce(p_opts->>'role', 'admin');
  v_id uuid := gen_random_uuid();
  v_upd timestamptz := (p_opts->>'updated_at')::timestamptz;
  v_cancel timestamptz := (p_opts->>'cancelled_at')::timestamptz;
  v_deadline timestamptz := (p_opts->>'deadline')::timestamptz;
  v_reminder timestamptz;
  v_going integer := coalesce((p_opts->>'going_pct')::integer, 0);
  v_not integer := coalesce((p_opts->>'not_pct')::integer, 0);
  v_max integer := (p_opts->>'max_per_unit')::integer;
  v_last timestamptz;
  v_n integer;
  r record;
  v_h integer;
  v_at timestamptz;
  v_status text;
  v_head integer;
  v_rsvp uuid;
BEGIN
  IF coalesce((p_opts->>'reminder')::boolean, false) THEN
    v_reminder := date_trunc('day', p_start AT TIME ZONE 'Asia/Kolkata') AT TIME ZONE 'Asia/Kolkata' - interval '6 hours';
    IF v_reminder > v_now THEN v_reminder := NULL; END IF;
  END IF;
  INSERT INTO public.events (id, society_id, status, title, description, venue, starts_at, ends_at, rsvp_deadline, capacity, max_per_unit,
    contribution_type, contribution_paise, audience_scope, version, client_request_id, created_by, created_at, updated_by, updated_at,
    published_at, published_by, cancelled_at, cancelled_by, cancellation_reason, reminder_sent_at)
  VALUES (v_id, s, p_status, p_title, p_description, p_venue, p_start, p_end, v_deadline, (p_opts->>'capacity')::integer, v_max,
    coalesce(p_opts->>'contribution_type', 'none'), coalesce((p_opts->>'contribution_paise')::integer, 0),
    CASE WHEN p_blocks IS NULL THEN 'all' ELSE 'blocks' END,
    1 + (p_published IS NOT NULL)::integer + (v_upd IS NOT NULL)::integer + (v_cancel IS NOT NULL)::integer,
    gen_random_uuid(), v_by, p_created, v_by, coalesce(v_cancel, v_upd, p_published, p_created),
    p_published, CASE WHEN p_published IS NOT NULL THEN v_by END, v_cancel, CASE WHEN v_cancel IS NOT NULL THEN v_by END,
    p_opts->>'cancel_reason', v_reminder);
  INSERT INTO public.event_audience_blocks (society_id, event_id, block_id)
  SELECT s, v_id, b FROM unnest(coalesce(p_blocks, '{}')) AS b;
  PERFORM private.demo_v2_audit(s, v_by, v_role, 'event.create', 'event', v_id::text, p_created,
    jsonb_build_object('title', p_title, 'audienceScope', CASE WHEN p_blocks IS NULL THEN 'all' ELSE 'blocks' END,
      'contributionType', coalesce(p_opts->>'contribution_type', 'none')), NULL, NULL);
  IF p_published IS NULL THEN
    RETURN v_id;
  END IF;
  v_n := private.demo_v2_communication_event_note(s, v_id, 'event_published', 'New event', p_published, p_blocks, false, v_now);
  PERFORM private.demo_v2_audit(s, v_by, v_role, 'event.publish', 'event', v_id::text, p_published,
    jsonb_build_object('notified', v_n), NULL, NULL);

  -- RSVPs from households before the deadline (or the cancellation / now).
  v_last := least(coalesce(v_deadline, p_start), coalesce(v_cancel, v_now), v_now);
  FOR r IN
    SELECT DISTINCT ON (o.unit_id) o.unit_id, m.user_id
    FROM public.unit_occupants AS o
    JOIN public.memberships AS m ON m.society_id = o.society_id AND m.id = o.membership_id
    JOIN public.units AS u ON u.society_id = o.society_id AND u.id = o.unit_id
    WHERE o.society_id = s AND o.status = 'active' AND u.active AND m.status = 'active' AND m.user_id IS NOT NULL
      AND m.roles @> ARRAY['resident']::text[] AND (p_blocks IS NULL OR u.block_id = ANY (p_blocks))
    ORDER BY o.unit_id, o.is_primary DESC, m.user_id
  LOOP
    v_h := private.demo_v2_communication_h(r.unit_id::text || v_id::text);
    CONTINUE WHEN v_h >= v_going + v_not;
    v_status := CASE WHEN v_h < v_going THEN 'going' ELSE 'not_going' END;
    v_head := CASE WHEN v_status = 'going' THEN least(1 + v_h % 4, coalesce(v_max, 4)) ELSE 0 END;
    v_at := p_published + (v_last - p_published) * (0.05 + (private.demo_v2_communication_h(r.unit_id::text) / 110.0));
    INSERT INTO public.event_rsvps (society_id, event_id, unit_id, status, headcount, responded_by, responded_at, version, created_at)
    VALUES (s, v_id, r.unit_id, v_status, v_head, r.user_id, v_at, 1, v_at)
    RETURNING id INTO v_rsvp;
    PERFORM private.demo_v2_audit(s, r.user_id, 'resident', 'event.rsvp_set', 'event_rsvp', v_rsvp::text, v_at,
      jsonb_build_object('eventId', v_id, 'unitId', r.unit_id,
        'status', v_status, 'headcount', v_head, 'chargedPaise', 0), NULL, NULL);
  END LOOP;

  IF v_upd IS NOT NULL THEN
    PERFORM private.demo_v2_communication_event_note(s, v_id, 'event_updated', 'Event updated', v_upd, p_blocks, false, v_now);
    PERFORM private.demo_v2_audit(s, v_by, v_role, 'event.update', 'event', v_id::text, v_upd,
      jsonb_build_object('status', 'published', 'materialChange', true), NULL, NULL);
  END IF;
  IF v_reminder IS NOT NULL THEN
    v_n := private.demo_v2_communication_event_note(s, v_id, 'event_reminder', 'Event tomorrow', v_reminder, p_blocks, true, v_now);
    PERFORM private.demo_v2_audit(s, NULL, 'system', 'event.reminders', 'event', NULL, v_reminder,
      jsonb_build_object('events', 1, 'notified', v_n, 'day', (p_start AT TIME ZONE 'Asia/Kolkata')::date), NULL, NULL);
  END IF;
  IF v_cancel IS NOT NULL THEN
    PERFORM private.demo_v2_communication_event_note(s, v_id, 'event_cancelled', 'Event cancelled', v_cancel, p_blocks, false, v_now);
    PERFORM private.demo_v2_audit(s, v_by, v_role, 'event.cancel', 'event', v_id::text, v_cancel,
      jsonb_build_object('refundedUnits', 0), NULL, p_opts->>'cancel_reason');
  END IF;
  RETURN v_id;
END;
$$;
REVOKE ALL ON FUNCTION private.demo_v2_communication_event(jsonb, text, text, text, text, timestamptz, timestamptz, uuid[], timestamptz, timestamptz, jsonb) FROM PUBLIC, anon, authenticated, service_role;

-- A donation receipt in the cash book, moved forward out of closed months.
-- Returns NULL when no open date exists before the reset day.
CREATE OR REPLACE FUNCTION private.demo_v2_communication_receipt(
  p_society uuid, p_account uuid, p_by uuid, p_date date, p_reset_day date, p_amount bigint,
  p_counterparty text, p_reference text, p_description text
) RETURNS uuid LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  v_date date := greatest(p_date, (SELECT a.opening_on FROM public.expense_accounts a WHERE a.id = p_account));
  v_id uuid;
BEGIN
  WHILE private.expense_month_closed(p_society, v_date) LOOP
    v_date := (date_trunc('month', v_date) + interval '1 month')::date;
  END LOOP;
  IF v_date >= p_reset_day THEN
    RETURN NULL;
  END IF;
  INSERT INTO public.expense_book_entries (society_id, account_id, entry_date, direction, amount_paise, source, income_kind,
    counterparty, reference, description, client_request_id, created_by, created_at)
  VALUES (p_society, p_account, v_date, 'in', p_amount, 'income', 'donation', p_counterparty, p_reference, p_description,
    gen_random_uuid(), p_by, (v_date + time '17:30') AT TIME ZONE 'Asia/Kolkata')
  RETURNING id INTO v_id;
  PERFORM private.demo_v2_audit(p_society, p_by, 'admin', 'expense.income.record', 'expense_book_entry', v_id::text,
    (v_date + time '17:30') AT TIME ZONE 'Asia/Kolkata',
    jsonb_build_object('amount_paise', p_amount, 'entry_date', v_date, 'income_kind', 'donation', 'account_id', p_account), NULL, NULL);
  RETURN v_id;
END;
$$;
REVOKE ALL ON FUNCTION private.demo_v2_communication_receipt(uuid, uuid, uuid, date, date, bigint, text, text, text) FROM PUBLIC, anon, authenticated, service_role;

-- One campaign contribution in its final state. Confirmed money gets a cash-book
-- receipt and an allocation; 'reversed' gets the receipt, its reversal entry and the
-- receipt-reversal record (the app itself only returns such rows to 'submitted').
CREATE OR REPLACE FUNCTION private.demo_v2_communication_contribution(
  p_ctx jsonb, p_campaign uuid, p_flat text, p_kind text, p_counterparty text, p_amount bigint,
  p_ref text, p_description text, p_status text, p_at timestamptz, p_reviewed timestamptz,
  p_reason text, p_account uuid, p_recognition boolean DEFAULT true, p_reversed timestamptz DEFAULT NULL
) RETURNS uuid LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  s uuid := (p_ctx->>'societyId')::uuid;
  v_day date := (p_ctx->>'resetDay')::date;
  adm uuid := (p_ctx->'admin'->>'userId')::uuid;
  who jsonb := CASE WHEN p_flat IS NOT NULL THEN private.demo_v2_communication_who(p_ctx, p_flat) END;
  v_by uuid := coalesce((who->>'userId')::uuid, adm);
  v_status text := p_status;
  v_reviewed timestamptz := p_reviewed;
  v_entry uuid;
  v_rev uuid;
  v_rdate date;
  v_id uuid := gen_random_uuid();
  v_money boolean := p_kind <> 'in_kind';
BEGIN
  IF v_money AND v_status IN ('confirmed', 'reversed') THEN
    IF p_account IS NULL THEN
      RETURN NULL;
    END IF;
    v_entry := private.demo_v2_communication_receipt(s, p_account, adm, (p_reviewed AT TIME ZONE 'Asia/Kolkata')::date, v_day,
      p_amount, p_counterparty, p_ref, 'Campaign support: ' || p_description);
    IF v_entry IS NULL THEN
      RETURN NULL;
    END IF;
    SELECT greatest(p_reviewed, e.created_at + interval '10 minutes') INTO v_reviewed FROM public.expense_book_entries e WHERE e.id = v_entry;
    IF v_status = 'reversed' THEN
      v_rdate := greatest((p_reversed AT TIME ZONE 'Asia/Kolkata')::date, (v_reviewed AT TIME ZONE 'Asia/Kolkata')::date + 1);
      WHILE private.expense_month_closed(s, v_rdate) LOOP
        v_rdate := (date_trunc('month', v_rdate) + interval '1 month')::date;
      END LOOP;
      IF v_rdate >= v_day THEN
        v_status := 'confirmed';
      END IF;
    END IF;
  END IF;

  INSERT INTO public.event_contributions (id, society_id, campaign_id, membership_id, submitted_by, support_kind, counterparty, amount_paise,
    external_reference, evidence_reference, description, recognition_enabled, status, review_reason, reviewed_at, reviewed_by, version,
    client_request_id, created_at, updated_at, updated_by)
  VALUES (v_id, s, p_campaign, (who->>'membershipId')::uuid, v_by, p_kind, p_counterparty, CASE WHEN v_money THEN p_amount ELSE 0 END,
    CASE WHEN v_money THEN p_ref END, CASE WHEN v_money THEN 'Bank statement line ' || p_ref END, p_description, p_recognition, v_status,
    CASE WHEN v_status IN ('returned', 'cancelled', 'reversed') THEN p_reason END,
    CASE WHEN v_status <> 'submitted' THEN coalesce(CASE WHEN v_status = 'reversed' THEN (v_rdate + time '11:00') AT TIME ZONE 'Asia/Kolkata' END, v_reviewed) END,
    CASE WHEN v_status <> 'submitted' THEN adm END,
    CASE v_status WHEN 'submitted' THEN 1 WHEN 'reversed' THEN 3 ELSE 2 END, gen_random_uuid(), p_at,
    coalesce(CASE WHEN v_status = 'reversed' THEN (v_rdate + time '11:00') AT TIME ZONE 'Asia/Kolkata' END, v_reviewed, p_at),
    CASE WHEN v_status = 'submitted' THEN v_by ELSE adm END);
  PERFORM private.demo_v2_audit(s, v_by, CASE WHEN who IS NULL THEN 'admin' ELSE 'resident' END, 'event.contribution.submit',
    'event_contribution', v_id::text, p_at, jsonb_build_object('support_kind', p_kind, 'amount_paise', CASE WHEN v_money THEN p_amount ELSE 0 END), NULL, NULL);

  IF v_status IN ('confirmed', 'reversed') THEN
    IF v_money THEN
      IF v_status = 'confirmed' THEN
        INSERT INTO public.event_campaign_receipt_allocations (society_id, campaign_id, contribution_id, expense_entry_id, amount_paise,
          client_request_id, created_at, created_by)
        VALUES (s, p_campaign, v_id, v_entry, p_amount, gen_random_uuid(), v_reviewed, adm);
      END IF;
      PERFORM private.demo_v2_audit(s, adm, 'admin', 'event.contribution.review', 'event_contribution', v_id::text, v_reviewed,
        jsonb_build_object('decision', 'confirm', 'allocation_paise', p_amount, 'expense_entry_id', v_entry), NULL, NULL);
    ELSE
      PERFORM private.demo_v2_audit(s, adm, 'admin', 'event.contribution.review', 'event_contribution', v_id::text, v_reviewed,
        jsonb_build_object('decision', 'confirm', 'support_kind', 'in_kind'), NULL, NULL);
    END IF;
    PERFORM private.demo_v2_communication_note(s, v_by, 'event_campaign_contribution', 'Campaign support confirmed',
      CASE WHEN v_money THEN 'Your campaign support is verified. This is an acknowledgement, not a tax receipt.'
           ELSE 'Your in-kind campaign support has been verified and acknowledged.' END,
      CASE WHEN who IS NULL THEN 'event_admin' ELSE 'event' END, p_campaign, v_reviewed, v_reviewed + interval '5 hours');
  ELSIF v_status = 'returned' THEN
    PERFORM private.demo_v2_audit(s, adm, 'admin', 'event.contribution.review', 'event_contribution', v_id::text, v_reviewed,
      jsonb_build_object('decision', 'return', 'reason', p_reason), NULL, NULL);
    PERFORM private.demo_v2_communication_note(s, v_by, 'event_campaign_contribution', 'Campaign support returned',
      'Your campaign reference needs correction: ' || p_reason, CASE WHEN who IS NULL THEN 'event_admin' ELSE 'event' END,
      p_campaign, v_reviewed, NULL);
  END IF;

  IF v_status = 'reversed' THEN
    INSERT INTO public.expense_book_entries (society_id, account_id, entry_date, direction, amount_paise, source, income_kind,
      reverses_entry_id, counterparty, description, client_request_id, created_by, created_at)
    VALUES (s, p_account, v_rdate, 'out', p_amount, 'reversal', 'donation', v_entry, p_counterparty, p_reason, gen_random_uuid(), adm,
      (v_rdate + time '11:00') AT TIME ZONE 'Asia/Kolkata')
    RETURNING id INTO v_rev;
    PERFORM private.demo_v2_audit(s, adm, 'admin', 'expense.entry.reverse', 'expense_book_entry', v_entry::text,
      (v_rdate + time '11:00') AT TIME ZONE 'Asia/Kolkata', jsonb_build_object('reversal_id', v_rev, 'entry_date', v_rdate, 'reason', p_reason), NULL, p_reason);
    INSERT INTO public.event_campaign_receipt_reversals (society_id, campaign_id, contribution_id, allocation_id, expense_entry_id,
      reversal_entry_id, amount_paise, client_request_id, created_at, created_by)
    VALUES (s, p_campaign, v_id, gen_random_uuid(), v_entry, v_rev, p_amount, gen_random_uuid(),
      (v_rdate + time '11:00') AT TIME ZONE 'Asia/Kolkata', adm);
  END IF;
  RETURN v_id;
END;
$$;
REVOKE ALL ON FUNCTION private.demo_v2_communication_contribution(jsonb, uuid, text, text, text, bigint, text, text, text, timestamptz, timestamptz, text, uuid, boolean, timestamptz) FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION private.demo_v2_communication_events(p_ctx jsonb, p_day date)
RETURNS void LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  s uuid := (p_ctx->>'societyId')::uuid;
  adm uuid := (p_ctx->'admin'->>'userId')::uuid;
  sec jsonb := private.demo_v2_communication_who(p_ctx, 'C-801');
  bl_c uuid := (SELECT (b->>'id')::uuid FROM jsonb_array_elements(p_ctx->'blocks') b WHERE b->>'code' = 'C');
  e_flag uuid; e_ganesh uuid; e_diwali uuid; e_holi uuid;
  c1 uuid; c2 uuid; c3 uuid; c4 uuid;
  acct uuid; k1 uuid; k2 uuid; ctb uuid; uv uuid; x uuid;
  restricted bigint; part bigint;
  who jsonb; f text; a bigint; st text; d1 integer; d2 integer; w text; t timestamptz;
  r record;
BEGIN
  e_flag := private.demo_v2_communication_event(p_ctx, 'Independence Day flag hoisting',
    'Flag hoisting by our senior-most resident followed by the national anthem, a short cultural programme by the children and sweets.',
    'Main gate flag post', 'published', private.demo_v2_at(p_day, 128, '08:00'), private.demo_v2_at(p_day, 128, '10:00'), NULL,
    private.demo_v2_at(p_day, 150, '10:00'), private.demo_v2_at(p_day, 145, '10:00'),
    jsonb_build_object('reminder', true, 'going_pct', 55, 'not_pct', 10, 'deadline', private.demo_v2_at(p_day, 129, '20:00')));
  e_ganesh := private.demo_v2_communication_event(p_ctx, 'Ganesh Chaturthi utsav',
    'Three-day Ganesh utsav with morning and evening aarti, a children''s drawing contest and visarjan in the BBMP mobile tank on the last evening.',
    'Clubhouse pandal', 'published', private.demo_v2_at(p_day, 105, '09:00'), private.demo_v2_at(p_day, 103, '21:00'), NULL,
    private.demo_v2_at(p_day, 125, '11:00'), private.demo_v2_at(p_day, 120, '11:00'),
    jsonb_build_object('reminder', true, 'going_pct', 60, 'not_pct', 8, 'capacity', 400, 'deadline', private.demo_v2_at(p_day, 107, '20:00')));
  e_diwali := private.demo_v2_communication_event(p_ctx, 'Diwali mela',
    'Food and craft stalls by residents, rangoli contest, diya painting for children and a cultural evening. Green crackers only, before 10 pm.',
    'Clubhouse lawn', 'published', private.demo_v2_at(p_day, 52, '17:00'), private.demo_v2_at(p_day, 52, '22:30'), NULL,
    private.demo_v2_at(p_day, 75, '12:00'), private.demo_v2_at(p_day, 70, '12:00'),
    jsonb_build_object('reminder', true, 'going_pct', 70, 'not_pct', 10, 'updated_at', private.demo_v2_at(p_day, 60, '19:00'),
      'deadline', private.demo_v2_at(p_day, 54, '20:00'), 'creator', sec->>'userId', 'role', 'committee'));
  e_holi := private.demo_v2_communication_event(p_ctx, 'Holi celebration',
    'Organic colours, rain dance, thandai and snacks. Please wear old clothes and protect pets and vehicles.',
    'Banyan lawn and pool deck', 'published', private.demo_v2_at(p_day, -85, '10:00'), private.demo_v2_at(p_day, -85, '14:00'), NULL,
    private.demo_v2_at(p_day, 12, '18:00'), private.demo_v2_at(p_day, 10, '18:00'),
    jsonb_build_object('going_pct', 25, 'not_pct', 6, 'deadline', private.demo_v2_at(p_day, -83, '20:00')));
  PERFORM private.demo_v2_communication_event(p_ctx, 'Cedar kids'' art workshop',
    'A two-hour painting workshop for Cedar children aged 6 to 12 with Jennifer Lobo. Materials provided.',
    'Cedar podium hall', 'published', private.demo_v2_at(p_day, -12, '16:00'), private.demo_v2_at(p_day, -12, '18:00'), ARRAY[bl_c],
    private.demo_v2_at(p_day, 6, '10:00'), private.demo_v2_at(p_day, 5, '10:00'),
    jsonb_build_object('going_pct', 30, 'not_pct', 5, 'capacity', 25, 'max_per_unit', 2, 'deadline', private.demo_v2_at(p_day, -10, '20:00')));
  PERFORM private.demo_v2_communication_event(p_ctx, 'New Year''s Eve potluck',
    'Potluck dinner and music on the terrace. Each household brings one dish; the society arranges the music and lights.',
    NULL, 'draft', private.demo_v2_at(p_day, -40, '20:00'), private.demo_v2_at(p_day, -39, '00:30'), NULL,
    private.demo_v2_at(p_day, 2, '21:00'), NULL, '{"contribution_type":"per_head","contribution_paise":35000}');
  PERFORM private.demo_v2_communication_event(p_ctx, 'Monsoon tree plantation drive',
    'Plant 50 native saplings along the compound wall with the BBMP horticulture team.',
    'Compound wall near Cedar tower', 'cancelled', private.demo_v2_at(p_day, 155, '07:00'), private.demo_v2_at(p_day, 155, '10:00'), NULL,
    private.demo_v2_at(p_day, 165, '09:00'), private.demo_v2_at(p_day, 162, '09:00'),
    jsonb_build_object('going_pct', 20, 'not_pct', 5, 'cancelled_at', private.demo_v2_at(p_day, 157, '18:00'),
      'cancel_reason', 'Heavy rain forecast; the BBMP team will share a new date.'));

  IF NOT private.module_enabled(s, 'expense') THEN
    acct := NULL;
  ELSE
    SELECT ea.id INTO acct FROM public.expense_accounts ea
    WHERE ea.society_id = s AND ea.active AND ea.account_type = 'bank' AND NOT coalesce(ea.is_petty_cash, false)
    ORDER BY ea.created_at, ea.id LIMIT 1;
    IF acct IS NULL THEN
      -- Only when the finance group has not created accounts (isolated workbench runs).
      INSERT INTO public.expense_accounts (society_id, name, account_type, opening_balance_paise, opening_on, created_by, created_at, updated_by)
      VALUES (s, 'Festival collections', 'bank', 0, p_day - 200, adm, private.demo_v2_at(p_day, 200, '10:00'), adm)
      RETURNING id INTO acct;
    END IF;
  END IF;

  -- C1: Diwali mela fund, fully settled and closed.
  INSERT INTO public.event_campaigns (id, society_id, event_id, title, purpose, audience_scope, target_paise, budget_paise, restricted_terms,
    venue_label, status, published_at, closed_at, version, client_request_id, created_at, created_by, updated_at, updated_by)
  VALUES (gen_random_uuid(), s, e_diwali, 'Diwali mela fund', 'Stalls, lights, sound, diyas and prizes for the Diwali mela.', 'event',
    15000000, 12000000, 'Money is used only for the Diwali mela. Any surplus is carried to next year''s Diwali or refunded on request.',
    'Clubhouse lawn', 'closed', private.demo_v2_at(p_day, 70, '12:30'), private.demo_v2_at(p_day, 30, '11:00'), 3, gen_random_uuid(),
    private.demo_v2_at(p_day, 75, '12:10'), adm, private.demo_v2_at(p_day, 30, '11:00'), adm)
  RETURNING id INTO c1;
  PERFORM private.demo_v2_audit(s, adm, 'admin', 'event.campaign.save', 'event_campaign', c1::text, private.demo_v2_at(p_day, 75, '12:10'),
    jsonb_build_object('event_id', e_diwali, 'audience_scope', 'event', 'target_paise', 15000000, 'budget_paise', 12000000), NULL, NULL);
  PERFORM private.demo_v2_audit(s, adm, 'admin', 'event.campaign.publish', 'event_campaign', c1::text, private.demo_v2_at(p_day, 70, '12:30'), '{"version":2}', NULL, NULL);

  FOR f, a, st, d1, d2 IN SELECT * FROM (VALUES ('A-1001', 1100000::bigint, 'fulfilled', 69, 62), ('A-101', 500000::bigint, 'fulfilled', 68, 61),
      ('A-302', 200000::bigint, 'withdrawn', 68, 63), ('A-301', 500000::bigint, 'fulfilled', 67, 60)) AS v LOOP
    who := private.demo_v2_communication_who(p_ctx, f);
    INSERT INTO public.event_pledges (society_id, campaign_id, membership_id, unit_id, amount_paise, recognition_enabled, status, version,
      client_request_id, created_at, created_by, updated_at, updated_by)
    VALUES (s, c1, (who->>'membershipId')::uuid, (who->>'unitId')::uuid, a, f <> 'A-301', st, 2, gen_random_uuid(),
      private.demo_v2_at(p_day, d1, '21:00'), (who->>'userId')::uuid, private.demo_v2_at(p_day, d2, '12:00'),
      CASE WHEN st = 'withdrawn' THEN (who->>'userId')::uuid ELSE adm END)
    RETURNING id INTO x;
    PERFORM private.demo_v2_audit(s, (who->>'userId')::uuid, 'resident', 'event.pledge.save', 'event_pledge', x::text, private.demo_v2_at(p_day, d1, '21:00'),
      jsonb_build_object('active', true, 'recognition_enabled', f <> 'A-301'), NULL, NULL);
    IF st = 'withdrawn' THEN
      PERFORM private.demo_v2_audit(s, (who->>'userId')::uuid, 'resident', 'event.pledge.save', 'event_pledge', x::text, private.demo_v2_at(p_day, d2, '12:00'),
        jsonb_build_object('active', false, 'recognition_enabled', true), NULL, NULL);
    END IF;
  END LOOP;

  FOR f, st, d1, d2, w IN SELECT * FROM (VALUES ('C-801', 'completed', 69, 60, 'Stall allotment and floor plan'),
      ('C-301', 'completed', 68, 60, 'Rangoli contest judging'), ('B-702', 'withdrawn', 67, 58, NULL),
      ('B-701', 'completed', 66, 60, 'Children''s diya painting corner')) AS v LOOP
    who := private.demo_v2_communication_who(p_ctx, f);
    INSERT INTO public.event_volunteers (society_id, campaign_id, membership_id, user_id, status, assigned_work, version, client_request_id,
      created_by, created_at, updated_at, updated_by)
    VALUES (s, c1, (who->>'membershipId')::uuid, (who->>'userId')::uuid, st, NULL, 3, gen_random_uuid(), (who->>'userId')::uuid,
      private.demo_v2_at(p_day, d1, '20:00'), CASE WHEN st = 'completed' THEN private.demo_v2_at(p_day, 51, '10:00') ELSE private.demo_v2_at(p_day, d2, '09:00') END,
      CASE WHEN st = 'completed' THEN adm ELSE (who->>'userId')::uuid END)
    RETURNING id INTO x;
    PERFORM private.demo_v2_audit(s, (who->>'userId')::uuid, 'resident', 'event.volunteer.choice', 'event_volunteer', x::text,
      private.demo_v2_at(p_day, d1, '20:00'), '{"opt_in":true}', NULL, NULL);
    IF st = 'completed' THEN
      PERFORM private.demo_v2_audit(s, adm, 'admin', 'event.volunteer.assign', 'event_volunteer', x::text, private.demo_v2_at(p_day, d2, '11:00'), '{}', NULL, NULL);
    ELSE
      PERFORM private.demo_v2_audit(s, (who->>'userId')::uuid, 'resident', 'event.volunteer.choice', 'event_volunteer', x::text,
        private.demo_v2_at(p_day, d2, '09:00'), '{"opt_in":false}', NULL, NULL);
    END IF;
  END LOOP;

  PERFORM private.demo_v2_communication_contribution(p_ctx, c1, 'A-1001', 'donation', 'Harish Menon', 1100000, 'UPI 4172 0938 5521',
    'Diwali mela donation', 'confirmed', private.demo_v2_at(p_day, 64, '20:15'), private.demo_v2_at(p_day, 62, '11:00'), NULL, acct);
  ctb := private.demo_v2_communication_contribution(p_ctx, c1, 'A-101', 'donation', 'Venkatesh Iyer', 500000, 'UPI 4172 1180 0043',
    'Donation for the Diwali mela', 'confirmed', private.demo_v2_at(p_day, 63, '09:30'), private.demo_v2_at(p_day, 61, '11:00'), NULL, acct);
  PERFORM private.demo_v2_communication_contribution(p_ctx, c1, 'A-301', 'donation', 'Thomas Mathew', 500000, 'NEFT N2849 1100 0731',
    'Diwali mela contribution', 'confirmed', private.demo_v2_at(p_day, 62, '18:40'), private.demo_v2_at(p_day, 60, '11:00'), NULL, acct, false);
  PERFORM private.demo_v2_communication_contribution(p_ctx, c1, NULL, 'sponsorship', 'Sri Lakshmi Jewellers, Marathahalli', 5000000, 'CHQ 004417',
    'Title sponsorship of the Diwali mela stage banner', 'confirmed', private.demo_v2_at(p_day, 60, '16:00'), private.demo_v2_at(p_day, 57, '12:00'), NULL, acct);
  PERFORM private.demo_v2_communication_contribution(p_ctx, c1, 'A-402', 'in_kind', 'Nandini Rao', 0, NULL,
    '200 earthen diyas and rangoli colours for the contest', 'confirmed', private.demo_v2_at(p_day, 59, '10:00'), private.demo_v2_at(p_day, 56, '10:00'), NULL, acct);
  PERFORM private.demo_v2_communication_contribution(p_ctx, c1, 'A-601', 'donation', 'Mohammed Irfan', 300000, 'CHQ 118206',
    'Cheque donation for the Diwali mela', 'reversed', private.demo_v2_at(p_day, 63, '19:00'), private.demo_v2_at(p_day, 61, '12:00'),
    'Cheque returned unpaid by the bank.', acct, true, private.demo_v2_at(p_day, 55, '11:00'));

  INSERT INTO public.event_campaign_supplier_commitments (id, society_id, campaign_id, supplier_name, description, amount_paise, due_date, status,
    version, client_request_id, created_at, created_by, updated_at, updated_by)
  VALUES
    (gen_random_uuid(), s, c1, 'Shree Ganesh Tent House', 'Stage, sound system and lawn lighting', 4500000, p_day - 52, 'spent', 3, gen_random_uuid(),
      private.demo_v2_at(p_day, 68, '15:00'), adm, private.demo_v2_at(p_day, 50, '15:00'), adm),
    (gen_random_uuid(), s, c1, 'Kumbara Crafts', 'Clay diyas and torans for the entrance', 1500000, p_day - 53, 'spent', 2, gen_random_uuid(),
      private.demo_v2_at(p_day, 64, '15:00'), adm, private.demo_v2_at(p_day, 51, '15:00'), adm),
    (gen_random_uuid(), s, c1, 'Sky Shots Fireworks', 'Green fireworks display', 2000000, p_day - 52, 'cancelled', 2, gen_random_uuid(),
      private.demo_v2_at(p_day, 66, '15:00'), adm, private.demo_v2_at(p_day, 59, '15:00'), adm);
  SELECT id INTO k1 FROM public.event_campaign_supplier_commitments WHERE campaign_id = c1 AND supplier_name = 'Shree Ganesh Tent House';
  SELECT id INTO k2 FROM public.event_campaign_supplier_commitments WHERE campaign_id = c1 AND supplier_name = 'Kumbara Crafts';
  FOR x, a, st, t IN
    SELECT k.id, k.amount_paise, v.st, v.at FROM public.event_campaign_supplier_commitments k
    JOIN LATERAL (VALUES ('planned', k.created_at), ('committed', k.created_at + interval '4 days'), (k.status, k.updated_at)) AS v(st, at) ON true
    WHERE k.campaign_id = c1 AND NOT (k.status = 'cancelled' AND v.st = 'committed')
  LOOP
    PERFORM private.demo_v2_audit(s, adm, 'admin', 'event.campaign_supplier.save', 'event_campaign_supplier_commitment', x::text, t,
      jsonb_build_object('amount_paise', a, 'status', st), NULL, NULL);
  END LOOP;

  -- Spend links only when the finance group has expense payments to point at.
  FOR r IN
    SELECT e.id, e.amount_paise, row_number() OVER (ORDER BY e.entry_date, e.id) AS n
    FROM public.expense_book_entries e
    WHERE e.society_id = s AND e.source = 'expense' AND e.direction = 'out'
      AND e.entry_date BETWEEN p_day - 80 AND p_day - 31
      AND NOT EXISTS (SELECT 1 FROM public.expense_book_entries rv WHERE rv.society_id = s AND rv.reverses_entry_id = e.id)
      AND NOT EXISTS (SELECT 1 FROM public.event_campaign_spend_links l WHERE l.society_id = s AND l.expense_entry_id = e.id)
    ORDER BY e.entry_date, e.id LIMIT 2
  LOOP
    a := least(r.amount_paise, CASE WHEN r.n = 1 THEN 4500000 ELSE 1500000 END);
    INSERT INTO public.event_campaign_spend_links (society_id, campaign_id, commitment_id, expense_entry_id, amount_paise, client_request_id, created_at, created_by)
    VALUES (s, c1, CASE WHEN r.n = 1 THEN k1 ELSE k2 END, r.id, a, gen_random_uuid(), private.demo_v2_at(p_day, 49, '12:00'), adm)
    RETURNING id INTO x;
    PERFORM private.demo_v2_audit(s, adm, 'admin', 'event.campaign_spend.link', 'event_campaign_spend_link', x::text, private.demo_v2_at(p_day, 49, '12:00'),
      jsonb_build_object('campaign_id', c1, 'expense_entry_id', r.id, 'amount_paise', a), NULL, NULL);
  END LOOP;

  INSERT INTO public.event_utilisation_versions (society_id, campaign_id, version, publication_kind, snapshot, published_at, published_by,
    superseded_at, superseded_by, request_id)
  VALUES (s, c1, 1, 'interim', private.event_campaign_snapshot(s, c1) || '{"publication_kind":"interim"}', private.demo_v2_at(p_day, 45, '18:00'), adm,
    private.demo_v2_at(p_day, 30, '11:00'), adm, 'demo-seed-utilisation-' || c1 || '-1')
  RETURNING id INTO uv;
  PERFORM private.demo_v2_audit(s, adm, 'admin', 'event.campaign_utilisation.publish', 'event_utilisation_version', uv::text, private.demo_v2_at(p_day, 45, '18:00'),
    '{"publication_kind":"interim"}', NULL, NULL);

  IF ctb IS NOT NULL AND EXISTS (SELECT 1 FROM public.event_campaign_receipt_allocations WHERE contribution_id = ctb) THEN
    INSERT INTO public.event_campaign_refunds (society_id, campaign_id, contribution_id, amount_paise, refunded_on, external_reference,
      evidence_reference, reason, client_request_id, created_at, created_by)
    VALUES (s, c1, ctb, 100000, p_day - 40, 'NEFT N2849 4471 0090', 'Bank statement line NEFT N2849 4471 0090',
      'Donor paid Rs 1,000 twice by mistake; the extra amount was returned.', gen_random_uuid(), private.demo_v2_at(p_day, 40, '15:00'), adm)
    RETURNING id INTO x;
    PERFORM private.demo_v2_audit(s, adm, 'admin', 'event.campaign_refund.record', 'event_campaign_refund', x::text, private.demo_v2_at(p_day, 40, '15:00'),
      jsonb_build_object('contribution_id', ctb, 'amount_paise', 100000), NULL, NULL);
  END IF;

  -- Settle the remaining restricted money exactly, as the final publication requires.
  restricted := (private.event_campaign_snapshot(s, c1)->>'restricted_paise')::bigint;
  FOR st, part, t IN SELECT * FROM (VALUES
      ('refund', CASE WHEN restricted >= 3000000 THEN 500000 ELSE 0 END, private.demo_v2_at(p_day, 32, '11:00')),
      ('reassign', CASE WHEN restricted >= 3000000 THEN 1000000 ELSE 0 END, private.demo_v2_at(p_day, 32, '11:10')),
      ('carry_same_purpose', CASE WHEN restricted >= 3000000 THEN restricted - 1500000 ELSE restricted END, private.demo_v2_at(p_day, 32, '11:20'))) AS v
  LOOP
    CONTINUE WHEN part < 1;
    INSERT INTO public.event_campaign_dispositions (society_id, campaign_id, disposition_kind, amount_paise, authority_reference, consent_reference,
      reason, client_request_id, created_at, created_by)
    VALUES (s, c1, st, part, 'Managing committee resolution MC/' || to_char(p_day - 33, 'YYYY') || '/14',
      CASE WHEN st = 'reassign' THEN 'Donor consent emails filed in the office' END,
      CASE st WHEN 'refund' THEN 'Returned to the title sponsor for the cancelled fireworks slot.'
              WHEN 'reassign' THEN 'Moved to the Holi celebration with donor consent.'
              ELSE 'Carried to next year''s Diwali mela as the restricted terms allow.' END,
      gen_random_uuid(), t, adm)
    RETURNING id INTO x;
    PERFORM private.demo_v2_audit(s, adm, 'admin', 'event.campaign_disposition.save', 'event_campaign_disposition', x::text, t,
      jsonb_build_object('kind', st, 'amount_paise', part), NULL, NULL);
  END LOOP;
  INSERT INTO public.event_utilisation_versions (society_id, campaign_id, version, publication_kind, snapshot, published_at, published_by, request_id)
  VALUES (s, c1, 2, 'final', private.event_campaign_snapshot(s, c1) || '{"publication_kind":"final"}', private.demo_v2_at(p_day, 30, '11:00'), adm, 'demo-seed-utilisation-' || c1 || '-2')
  RETURNING id INTO x;
  PERFORM private.demo_v2_audit(s, adm, 'admin', 'event.campaign_utilisation.publish', 'event_utilisation_version', x::text, private.demo_v2_at(p_day, 30, '11:00'),
    '{"publication_kind":"final"}', NULL, NULL);

  -- C2: Holi fund, open for support.
  INSERT INTO public.event_campaigns (id, society_id, event_id, title, purpose, audience_scope, target_paise, budget_paise, restricted_terms,
    venue_label, status, published_at, version, client_request_id, created_at, created_by, updated_at, updated_by)
  VALUES (gen_random_uuid(), s, e_holi, 'Holi celebration fund', 'Organic colours, rain dance set-up, DJ, thandai and snacks.', 'event',
    8000000, 7000000, 'Money is used only for the Holi celebration. Any surplus is carried to the next festival with committee approval.',
    'Banyan lawn and pool deck', 'published', private.demo_v2_at(p_day, 10, '18:30'), 2, gen_random_uuid(),
    private.demo_v2_at(p_day, 12, '18:10'), adm, private.demo_v2_at(p_day, 10, '18:30'), adm)
  RETURNING id INTO c2;
  PERFORM private.demo_v2_audit(s, adm, 'admin', 'event.campaign.save', 'event_campaign', c2::text, private.demo_v2_at(p_day, 12, '18:10'),
    jsonb_build_object('event_id', e_holi, 'audience_scope', 'event', 'target_paise', 8000000, 'budget_paise', 7000000), NULL, NULL);
  PERFORM private.demo_v2_audit(s, adm, 'admin', 'event.campaign.publish', 'event_campaign', c2::text, private.demo_v2_at(p_day, 10, '18:30'), '{"version":2}', NULL, NULL);

  FOR f, a, st, d1, d2 IN SELECT * FROM (VALUES ('B-603', 200000::bigint, 'active', 9, 9), ('B-602', 150000::bigint, 'active', 8, 8),
      ('C-303', 100000::bigint, 'withdrawn', 9, 4)) AS v LOOP
    who := private.demo_v2_communication_who(p_ctx, f);
    INSERT INTO public.event_pledges (society_id, campaign_id, membership_id, unit_id, amount_paise, recognition_enabled, status, version,
      client_request_id, created_at, created_by, updated_at, updated_by)
    VALUES (s, c2, (who->>'membershipId')::uuid, (who->>'unitId')::uuid, a, true, st, CASE WHEN st = 'active' THEN 1 ELSE 2 END, gen_random_uuid(),
      private.demo_v2_at(p_day, d1, '20:30'), (who->>'userId')::uuid, private.demo_v2_at(p_day, d2, '20:30'), (who->>'userId')::uuid)
    RETURNING id INTO x;
    PERFORM private.demo_v2_audit(s, (who->>'userId')::uuid, 'resident', 'event.pledge.save', 'event_pledge', x::text, private.demo_v2_at(p_day, d1, '20:30'),
      '{"active":true,"recognition_enabled":true}', NULL, NULL);
    IF st = 'withdrawn' THEN
      PERFORM private.demo_v2_audit(s, (who->>'userId')::uuid, 'resident', 'event.pledge.save', 'event_pledge', x::text, private.demo_v2_at(p_day, d2, '20:30'),
        '{"active":false,"recognition_enabled":true}', NULL, NULL);
    END IF;
  END LOOP;

  FOR f, st, d1, d2, w IN SELECT * FROM (VALUES ('B-702', 'opted_in', 9, 9, NULL), ('A-302', 'assigned', 9, 6, 'Colour station near the Banyan lawn'),
      ('B-703', 'withdrawn', 8, 3, NULL)) AS v LOOP
    who := private.demo_v2_communication_who(p_ctx, f);
    INSERT INTO public.event_volunteers (society_id, campaign_id, membership_id, user_id, status, assigned_work, version, client_request_id,
      created_by, created_at, updated_at, updated_by)
    VALUES (s, c2, (who->>'membershipId')::uuid, (who->>'userId')::uuid, st, w, CASE WHEN st = 'opted_in' THEN 1 ELSE 2 END, gen_random_uuid(),
      (who->>'userId')::uuid, private.demo_v2_at(p_day, d1, '21:00'), private.demo_v2_at(p_day, d2, '11:00'),
      CASE WHEN st = 'assigned' THEN adm ELSE (who->>'userId')::uuid END)
    RETURNING id INTO x;
    PERFORM private.demo_v2_audit(s, (who->>'userId')::uuid, 'resident', 'event.volunteer.choice', 'event_volunteer', x::text,
      private.demo_v2_at(p_day, d1, '21:00'), '{"opt_in":true}', NULL, NULL);
    IF st = 'assigned' THEN
      PERFORM private.demo_v2_audit(s, adm, 'admin', 'event.volunteer.assign', 'event_volunteer', x::text, private.demo_v2_at(p_day, d2, '11:00'), '{}', NULL, NULL);
    ELSIF st = 'withdrawn' THEN
      PERFORM private.demo_v2_audit(s, (who->>'userId')::uuid, 'resident', 'event.volunteer.choice', 'event_volunteer', x::text,
        private.demo_v2_at(p_day, d2, '11:00'), '{"opt_in":false}', NULL, NULL);
    END IF;
  END LOOP;

  PERFORM private.demo_v2_communication_contribution(p_ctx, c2, 'B-101', 'donation', 'Ravi Shankar', 300000, 'UPI 4188 2205 7713',
    'Holi celebration donation', 'submitted', private.demo_v2_at(p_day, 2, '20:45'), NULL, NULL, acct);
  PERFORM private.demo_v2_communication_contribution(p_ctx, c2, 'B-701', 'payment_reference', 'Kavya Srinath', 250000, 'UTR 4188 0091 22',
    'Payment for the rain-dance pass for my family', 'returned', private.demo_v2_at(p_day, 6, '19:10'), private.demo_v2_at(p_day, 5, '11:30'),
    'The UTR number does not match the bank statement; please check and resubmit.', acct);
  PERFORM private.demo_v2_communication_contribution(p_ctx, c2, 'C-603', 'in_kind', 'Jennifer Lobo', 0, NULL,
    '20 kg organic gulal in five colours', 'confirmed', private.demo_v2_at(p_day, 7, '10:00'), private.demo_v2_at(p_day, 6, '10:00'), NULL, acct);

  INSERT INTO public.event_campaign_supplier_commitments (society_id, campaign_id, supplier_name, description, amount_paise, due_date, status,
    version, client_request_id, created_at, created_by, updated_at, updated_by)
  VALUES
    (s, c2, 'Beat Box Events', 'Rain-dance sprinklers and DJ for four hours', 3500000, p_day + 85, 'planned', 1, gen_random_uuid(),
      private.demo_v2_at(p_day, 8, '16:00'), adm, private.demo_v2_at(p_day, 8, '16:00'), adm),
    (s, c2, 'Bombay Sweets, Marathahalli', 'Thandai and snacks for 350 people', 2000000, p_day + 84, 'committed', 2, gen_random_uuid(),
      private.demo_v2_at(p_day, 7, '16:00'), adm, private.demo_v2_at(p_day, 4, '16:00'), adm);
  FOR x, a, st, t IN
    SELECT k.id, k.amount_paise, v.st, v.at FROM public.event_campaign_supplier_commitments k
    JOIN LATERAL (VALUES (1, 'planned', k.created_at), (2, k.status, k.updated_at)) AS v(n, st, at) ON true
    WHERE k.campaign_id = c2 AND NOT (k.status = 'planned' AND v.n = 2)
  LOOP
    PERFORM private.demo_v2_audit(s, adm, 'admin', 'event.campaign_supplier.save', 'event_campaign_supplier_commitment', x::text, t,
      jsonb_build_object('amount_paise', a, 'status', st), NULL, NULL);
  END LOOP;

  INSERT INTO public.event_utilisation_versions (society_id, campaign_id, version, publication_kind, snapshot, published_at, published_by, request_id)
  VALUES (s, c2, 1, 'interim', private.event_campaign_snapshot(s, c2) || '{"publication_kind":"interim"}', private.demo_v2_at(p_day, 3, '18:00'), adm,
    'demo-seed-utilisation-' || c2 || '-1')
  RETURNING id INTO x;
  PERFORM private.demo_v2_audit(s, adm, 'admin', 'event.campaign_utilisation.publish', 'event_utilisation_version', x::text, private.demo_v2_at(p_day, 3, '18:00'),
    '{"publication_kind":"interim"}', NULL, NULL);

  -- C3: block-limited draft for the Cedar play area.
  INSERT INTO public.event_campaigns (id, society_id, event_id, title, purpose, audience_scope, target_paise, budget_paise, restricted_terms,
    venue_label, status, version, client_request_id, created_at, created_by, updated_at, updated_by)
  VALUES (gen_random_uuid(), s, NULL, 'Cedar play area repaint', 'Repaint the Cedar play equipment and add rubber mats under the swings.', 'blocks',
    6000000, 5500000, 'Money is used only for the Cedar play area. Any surplus goes to play-area upkeep.',
    'Cedar podium play area', 'draft', 1, gen_random_uuid(), private.demo_v2_at(p_day, 4, '21:30'), adm, private.demo_v2_at(p_day, 4, '21:30'), adm)
  RETURNING id INTO c3;
  INSERT INTO public.event_campaign_audience_blocks (society_id, campaign_id, block_id) VALUES (s, c3, bl_c);
  PERFORM private.demo_v2_audit(s, adm, 'admin', 'event.campaign.save', 'event_campaign', c3::text, private.demo_v2_at(p_day, 4, '21:30'),
    jsonb_build_object('event_id', NULL, 'audience_scope', 'blocks', 'target_paise', 6000000, 'budget_paise', 5500000), NULL, NULL);

  -- C4: cancelled sports morning; cancellation withdraws and cancels open support.
  t := private.demo_v2_at(p_day, 138, '17:00');
  INSERT INTO public.event_campaigns (id, society_id, event_id, title, purpose, audience_scope, target_paise, budget_paise, restricted_terms,
    venue_label, status, published_at, closed_at, version, client_request_id, created_at, created_by, updated_at, updated_by)
  VALUES (gen_random_uuid(), s, e_flag, 'Independence Day sports morning', 'Medals, refreshments and equipment for the children''s races after the flag hoisting.', 'all',
    3000000, 2500000, 'Money is used only for the sports morning. If it is cancelled, contributions are not collected.',
    'Clubhouse lawn', 'cancelled', private.demo_v2_at(p_day, 145, '10:30'), t, 3, gen_random_uuid(),
    private.demo_v2_at(p_day, 148, '10:00'), adm, t, adm)
  RETURNING id INTO c4;
  PERFORM private.demo_v2_audit(s, adm, 'admin', 'event.campaign.save', 'event_campaign', c4::text, private.demo_v2_at(p_day, 148, '10:00'),
    jsonb_build_object('event_id', e_flag, 'audience_scope', 'all', 'target_paise', 3000000, 'budget_paise', 2500000), NULL, NULL);
  PERFORM private.demo_v2_audit(s, adm, 'admin', 'event.campaign.publish', 'event_campaign', c4::text, private.demo_v2_at(p_day, 145, '10:30'), '{"version":2}', NULL, NULL);
  who := private.demo_v2_communication_who(p_ctx, 'B-101');
  INSERT INTO public.event_pledges (society_id, campaign_id, membership_id, unit_id, amount_paise, recognition_enabled, status, version,
    client_request_id, created_at, created_by, updated_at, updated_by)
  VALUES (s, c4, (who->>'membershipId')::uuid, (who->>'unitId')::uuid, 100000, true, 'withdrawn', 2, gen_random_uuid(),
    private.demo_v2_at(p_day, 143, '20:00'), (who->>'userId')::uuid, t, adm)
  RETURNING id INTO x;
  PERFORM private.demo_v2_audit(s, (who->>'userId')::uuid, 'resident', 'event.pledge.save', 'event_pledge', x::text, private.demo_v2_at(p_day, 143, '20:00'),
    '{"active":true,"recognition_enabled":true}', NULL, NULL);
  who := private.demo_v2_communication_who(p_ctx, 'C-501');
  INSERT INTO public.event_volunteers (society_id, campaign_id, membership_id, user_id, status, version, client_request_id, created_by, created_at, updated_at, updated_by)
  VALUES (s, c4, (who->>'membershipId')::uuid, (who->>'userId')::uuid, 'withdrawn', 2, gen_random_uuid(), (who->>'userId')::uuid,
    private.demo_v2_at(p_day, 142, '21:00'), t, adm)
  RETURNING id INTO x;
  PERFORM private.demo_v2_audit(s, (who->>'userId')::uuid, 'resident', 'event.volunteer.choice', 'event_volunteer', x::text,
    private.demo_v2_at(p_day, 142, '21:00'), '{"opt_in":true}', NULL, NULL);
  PERFORM private.demo_v2_communication_contribution(p_ctx, c4, 'C-602', 'donation', 'Mohan Lal', 150000, 'UPI 4101 7720 3318',
    'Medals for the children''s races', 'cancelled', private.demo_v2_at(p_day, 141, '09:00'), t,
    'Sports morning dropped because of the rain forecast; flag hoisting only.', acct);
  PERFORM private.demo_v2_audit(s, adm, 'admin', 'event.campaign.cancel', 'event_campaign', c4::text, t,
    '{"reason":"Sports morning dropped because of the rain forecast; flag hoisting only."}', NULL,
    'Sports morning dropped because of the rain forecast; flag hoisting only.');
END;
$$;
REVOKE ALL ON FUNCTION private.demo_v2_communication_events(jsonb, date) FROM PUBLIC, anon, authenticated, service_role;

-- Platform-side records: support tickets, feature requests, adoption tracker, onboarding,
-- reference profile and workspace settings. Unsent tickets are older than the 72-hour
-- send window so the support sender never picks them up.
CREATE OR REPLACE FUNCTION private.demo_v2_communication_platform(p_ctx jsonb, p_day date)
RETURNS void LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE
  s uuid := (p_ctx->>'societyId')::uuid;
  adm uuid := (p_ctx->'admin'->>'userId')::uuid;
  hi boolean := p_ctx->>'language' = 'hi';
  base integer := (p_ctx->>'phoneBase')::integer;
  onb date := (p_ctx->>'onboardedAt')::date;
  sec jsonb := p_ctx->'committee'->0;
  pres jsonb := p_ctx->'committee'->1;
  tre jsonb := p_ctx->'committee'->2;
  res jsonb := p_ctx->'residentOwner';
  mods text[];
  x uuid;
  r record;
  rw jsonb;
  t timestamptz;
BEGIN
  FOR r IN SELECT * FROM (VALUES
    (1, 'closed', 'bug', 40,
      CASE WHEN hi THEN 'रसीद PDF पर पुराना पता दिख रहा है' ELSE 'Receipt PDF shows the old society address' END,
      CASE WHEN hi THEN 'सोसाइटी प्रोफ़ाइल में पता बदलने के बाद भी रखरखाव रसीद के PDF पर पुराना पता छप रहा है।'
           ELSE 'We updated the society address in the profile, but maintenance receipt PDFs still print the old address.' END,
      '{"screen":"billing/receipts","module":"billing","role":"admin","browser":"Chrome 131"}'),
    (2, 'open', 'how_to', 6,
      CASE WHEN hi THEN 'पुराने बकाया की शुरुआती राशि कैसे डालें' ELSE 'How do we import opening balances?' END,
      CASE WHEN hi THEN 'पिछले सॉफ़्टवेयर से हर फ़्लैट का बकाया लाना है। क्या CSV से एक साथ डाल सकते हैं?'
           ELSE 'We want to bring each flat''s pending dues from our old software. Can we upload them together from a CSV file?' END,
      '{"screen":"billing/setup","module":"billing","role":"admin"}'),
    (3, 'on_hold', 'access', 9,
      CASE WHEN hi THEN 'फ़ोन नंबर बदलने के बाद निवासी लॉग इन नहीं कर पा रहे' ELSE 'Resident cannot sign in after changing phone number' END,
      CASE WHEN hi THEN 'निवासी ने नया मोबाइल नंबर लिया है और OTP पुराने नंबर पर जा रहा है। कृपया मदद करें।'
           ELSE 'The resident switched to a new mobile number and the sign-in code still goes to the old number. Please help.' END,
      '{"screen":"directory/residents","module":"core","role":"admin"}'),
    (4, 'failed', 'suggestion', 20,
      CASE WHEN hi THEN 'नोटिस को WhatsApp पर भी भेजने का विकल्प' ELSE 'Option to share notices on WhatsApp' END,
      CASE WHEN hi THEN 'कई बुज़ुर्ग निवासी ऐप कम खोलते हैं। नोटिस का लिंक WhatsApp पर भेजने का विकल्प मददगार होगा।'
           ELSE 'Many senior residents rarely open the app. A button to share the notice link on WhatsApp would help.' END,
      '{"screen":"workspace","module":"core","role":"admin","app_version":"2026.12"}'),
    (5, 'not_sent', 'other', 4,
      CASE WHEN hi THEN 'गेट टैबलेट पर विज़िटर सूची खाली दिख रही है' ELSE 'Gate tablet shows an empty visitor list' END,
      CASE WHEN hi THEN 'सुबह की पाली के गार्ड के टैबलेट पर आज के अपेक्षित विज़िटर नहीं दिख रहे।'
           ELSE 'The morning-shift guard''s tablet does not show today''s expected visitors.' END,
      '{"screen":"gate/visitors","module":"visitor","role":"guard"}'),
    (6, 'sending', 'how_to', 5,
      CASE WHEN hi THEN 'समिति सदस्य को एडमिन अधिकार कैसे दें' ELSE 'How to give a committee member admin access' END,
      CASE WHEN hi THEN 'नए कोषाध्यक्ष को बिलिंग देखने का अधिकार देना है, पर पूरा एडमिन नहीं।'
           ELSE 'Our new treasurer needs to see billing, but should not get full admin access.' END,
      '{"screen":"settings/roles","module":"core","role":"admin"}')
  ) AS v(n, st, cat, ago, subj, descr, ctx) LOOP
    t := private.demo_v2_at(p_day, r.ago, '11:15');
    INSERT INTO public.support_tickets (society_id, created_by, for_user_id, raised_for_guard, category, subject, description, context, status,
      zoho_ticket_id, zoho_number, zoho_contact_id, send_attempts, last_error, last_send_attempt_at, last_synced_at, closed_at,
      client_request_id, created_at, updated_at)
    VALUES (s, adm, CASE WHEN r.n = 3 THEN (res->>'userId')::uuid END, r.n = 5, r.cat, r.subj, r.descr, r.ctx::jsonb, r.st,
      CASE WHEN r.st IN ('open', 'on_hold', 'closed') THEN 'demo-' || substr(md5(s::text || r.n), 1, 18) END,
      CASE WHEN r.st IN ('open', 'on_hold', 'closed') THEN (CASE WHEN hi THEN '7' ELSE '5' END) || lpad((4100 + r.n)::text, 5, '0') END,
      CASE WHEN r.st IN ('open', 'on_hold', 'closed') THEN 'demo-contact-' || substr(md5(adm::text), 1, 12) END,
      CASE r.st WHEN 'sending' THEN 0 WHEN 'not_sent' THEN 1 WHEN 'failed' THEN 3 ELSE 1 END,
      CASE r.st WHEN 'not_sent' THEN 'SUPPORT_DESK_TIMEOUT' WHEN 'failed' THEN 'SEND_WINDOW_EXPIRED' END,
      CASE WHEN r.st <> 'sending' THEN t + interval '1 minute' END,
      CASE WHEN r.st IN ('open', 'on_hold', 'closed') THEN private.demo_v2_at(p_day, CASE WHEN r.st = 'closed' THEN 33 ELSE 1 END, '06:00') END,
      CASE WHEN r.st = 'closed' THEN private.demo_v2_at(p_day, 33, '16:40') END,
      gen_random_uuid(), t, CASE WHEN r.st = 'closed' THEN private.demo_v2_at(p_day, 33, '16:40') ELSE t + interval '1 minute' END)
    RETURNING id INTO x;
    IF r.n = 3 THEN
      PERFORM private.demo_v2_communication_note(s, (res->>'userId')::uuid, 'support_ticket',
        CASE WHEN hi THEN 'आपके लिए सहायता टिकट बनाया गया' ELSE 'Support ticket raised for you' END,
        coalesce(p_ctx->'admin'->>'name', 'A society manager') || CASE WHEN hi THEN ' ने आपके लिए Homeish सहायता टिकट बनाया।' ELSE ' raised a Homeish support ticket for you.' END,
        'support_ticket', x, t, t + interval '3 hours');
    END IF;
  END LOOP;

  -- Feature requests are only for modules the society does not use yet.
  FOR r IN SELECT * FROM (VALUES
    ('notice', 'agreed', 120, 100, CASE WHEN hi THEN 'सूचना पटल के साथ हिंदी और मराठी दोनों में नोटिस चाहिए।' ELSE 'Notices with read receipts for the AGM.' END),
    ('community', 'new', 5, NULL, CASE WHEN hi THEN 'निवासियों के लिए खरीद-बिक्री और कार पूल समूह।' ELSE 'A buy-and-sell board for residents.' END),
    ('amenity', 'declined', 60, 52, CASE WHEN hi THEN 'क्लब हाउस बुकिंग ऑनलाइन करनी है।' ELSE 'Online clubhouse booking.' END),
    ('parking', 'new', 2, NULL, CASE WHEN hi THEN 'मेहमानों की पार्किंग के लिए प्रतीक्षा सूची।' ELSE 'Visitor parking waiting list.' END)
  ) AS v(m, st, ago, decided, note) LOOP
    CONTINUE WHEN private.module_enabled(s, r.m) AND r.st <> 'agreed';
    INSERT INTO public.society_feature_requests (society_id, module_key, note, status, created_by, created_at, status_updated_at, status_updated_by)
    VALUES (s, r.m, r.note, r.st, adm, private.demo_v2_at(p_day, r.ago, '17:30'),
      private.demo_v2_at(p_day, coalesce(r.decided, r.ago), CASE WHEN r.decided IS NULL THEN time '17:30' ELSE time '12:00' END), NULL);
  END LOOP;

  FOR r IN SELECT * FROM (VALUES
    ('billing', 'mastered', 'high', 300, CASE WHEN hi THEN 'हर महीने बिल और रसीदें ऐप से ही जाती हैं।' ELSE 'Monthly bills and receipts all go out from the app.' END, 0),
    ('visitor', 'in_use', 'high', 200, CASE WHEN hi THEN 'दोनों गेट पर गार्ड रोज़ इस्तेमाल करते हैं; पहले से मंज़ूरी कम लोग देते हैं।' ELSE 'Guards use it daily; few residents pre-approve guests yet.' END, 1),
    (CASE WHEN hi THEN 'delivery' ELSE 'amenity' END, 'exploring', 'medium', 60,
      CASE WHEN hi THEN 'पार्सल रजिस्टर अभी कागज़ पर भी चल रहा है।' ELSE 'Trying clubhouse booking with Cedar tower first.' END, 2),
    (CASE WHEN hi THEN 'service_request' ELSE 'metering' END, 'not_started', 'low', 20, NULL, 0)
  ) AS v(m, st, pri, ago, notes, own) LOOP
    t := private.demo_v2_at(p_day, r.ago, '15:00');
    INSERT INTO public.society_capability_adoptions (society_id, module_key, status, priority, owner_membership_id, review_on, notes,
      version, created_at, created_by, updated_at, updated_by)
    VALUES (s, r.m, r.st, r.pri, (p_ctx->'committee'->r.own->>'membershipId')::uuid,
      CASE WHEN r.st IN ('exploring', 'not_started') THEN p_day + 30 END, r.notes, 1, t, adm, t, adm)
    RETURNING to_jsonb(society_capability_adoptions.*) INTO rw;
    PERFORM private.demo_v2_audit(s, adm, 'admin', 'core.capability_adoption.save', 'society_capability_adoption', r.m, t, rw, NULL, NULL);
  END LOOP;

  SELECT array_agg(mc.module_key ORDER BY mc.module_key) INTO mods
  FROM public.module_configs mc WHERE mc.society_id = s AND mc.enabled;
  INSERT INTO public.society_onboarding_records (society_id, stage, agreed_modules, go_live_on, contact_name, contact_phone, contact_email,
    notes, updated_at, updated_by)
  VALUES (s, 'live', coalesce(mods, ARRAY[]::text[]), onb, p_ctx->'admin'->>'name', private.demo_v2_phone(base + 3803), lower(p_ctx->'admin'->>'email'),
    CASE WHEN hi THEN 'हिंदी में प्रशिक्षण दिया गया; समिति हर तिमाही समीक्षा करेगी।' ELSE 'Committee trained in two sessions; quarterly review with the estate manager.' END,
    (onb + time '18:00') AT TIME ZONE 'Asia/Kolkata', NULL);
  FOR r IN SELECT * FROM (VALUES (NULL, 'agreed', 30), ('agreed', 'setting_up', 14), ('setting_up', 'live', 0)) AS v(prev, st, before_days) LOOP
    PERFORM private.demo_v2_audit(s, NULL, 'developer', 'society.onboarding.update', 'society_onboarding_record', s::text,
      ((onb - r.before_days) + time '18:00') AT TIME ZONE 'Asia/Kolkata',
      jsonb_build_object('stage', r.st, 'module_count', cardinality(mods), 'go_live_on', onb, 'has_contact', true),
      jsonb_build_object('stage', r.prev), NULL);
  END LOOP;

  -- managing_body_name stays NULL: its insert trigger writes a non-backdated audit row.
  t := ((onb + 10) + time '12:00') AT TIME ZONE 'Asia/Kolkata';
  INSERT INTO public.society_reference_profiles (society_id, society_type, registration_number, registration_date, registration_authority, state,
    pin_code, bye_laws_adopted_on, committee_size, committee_term_months, last_agm_on, last_election_on, auditor_name, auditor_category,
    financial_year_start_month, wings_count, statutory_members_count, parking_count, construction_year, built_up_area_sq_ft,
    maintenance_rate_reference, sinking_fund_rate_reference, arrears_interest_reference, grace_period_reference, bank_name, bank_account_last4,
    chairman_name, chairman_mobile, secretary_name, secretary_mobile, treasurer_name, treasurer_mobile, version, created_at, created_by, updated_at, updated_by)
  VALUES (s,
    CASE WHEN hi THEN 'cooperative_housing_society' ELSE 'apartment_association' END,
    CASE WHEN hi THEN 'PNA/HSG/(TC)/4127/2009' ELSE 'BNG(U)-SOR-1188/2012-13' END,
    CASE WHEN hi THEN date '2009-08-14' ELSE date '2012-11-02' END,
    CASE WHEN hi THEN 'उप निबंधक, सहकारी संस्थाएँ, पुणे शहर' ELSE 'District Registrar of Societies, Bengaluru Urban' END,
    CASE WHEN hi THEN 'महाराष्ट्र' ELSE 'Karnataka' END,
    CASE WHEN hi THEN '411038' ELSE '560037' END,
    CASE WHEN hi THEN date '2014-06-15' ELSE date '2013-01-20' END,
    CASE WHEN hi THEN 7 ELSE 9 END, CASE WHEN hi THEN 60 ELSE 24 END,
    (date_trunc('year', p_day - 200) + interval '8 months 14 days')::date, (date_trunc('year', p_day - 400) + interval '8 months 14 days')::date,
    CASE WHEN hi THEN 'मे. देशपांडे अँड असोसिएट्स' ELSE 'K. Raghunath & Co., Chartered Accountants' END,
    CASE WHEN hi THEN 'सरकारी पैनल लेखा परीक्षक' ELSE 'Chartered accountant firm' END,
    4, CASE WHEN hi THEN 2 ELSE 3 END, CASE WHEN hi THEN 38 ELSE 96 END, CASE WHEN hi THEN 30 ELSE 140 END,
    CASE WHEN hi THEN 2008 ELSE 2011 END, CASE WHEN hi THEN 42500 ELSE 168000 END,
    CASE WHEN hi THEN '₹3.20 प्रति वर्ग फुट प्रति माह' ELSE 'Rs 3.50 per sq ft per month' END,
    CASE WHEN hi THEN 'निर्माण लागत का 0.25% प्रति वर्ष' ELSE 'Rs 0.50 per sq ft per month' END,
    CASE WHEN hi THEN '21% प्रति वर्ष, साधारण ब्याज' ELSE '18% per year, simple interest' END,
    CASE WHEN hi THEN 'बिल तारीख से 15 दिन' ELSE '15 days from the bill date' END,
    CASE WHEN hi THEN 'कॉसमॉस को-ऑप बैंक' ELSE 'Canara Bank' END, CASE WHEN hi THEN '4471' ELSE '2093' END,
    pres->>'name', private.demo_v2_phone(base + 3804), sec->>'name', private.demo_v2_phone(base + 3805), tre->>'name', private.demo_v2_phone(base + 3806),
    1, t, adm, t, adm)
  RETURNING to_jsonb(society_reference_profiles.*) INTO rw;
  PERFORM private.demo_v2_audit(s, adm, 'admin', 'core.society_profile.create', 'society_reference_profile', s::text, t,
    (rw - ARRAY['pan', 'bank_name', 'bank_account_last4', 'ifsc']) || '{"restricted_fields_changed":["bank_account_last4","bank_name"]}', NULL, NULL);

  t := ((onb + 21) + time '10:00') AT TIME ZONE 'Asia/Kolkata';
  INSERT INTO public.society_workspace_settings (society_id, residents_joined_percent, getting_started_dismissed_at, getting_started_dismissed_by,
    committee_change_history_enabled, updated_at, updated_by)
  VALUES (s, CASE WHEN hi THEN 70 ELSE 80 END, ((onb + 45) + time '19:00') AT TIME ZONE 'Asia/Kolkata', adm, NOT hi, t, NULL);
  PERFORM private.demo_v2_audit(s, NULL, 'developer', 'workspace.residents_joined_percent.update', 'society_workspace_settings', s::text, t,
    jsonb_build_object('percent', CASE WHEN hi THEN 70 ELSE 80 END), '{"percent":75}', NULL);
END;
$$;
REVOKE ALL ON FUNCTION private.demo_v2_communication_platform(jsonb, date) FROM PUBLIC, anon, authenticated, service_role;


CREATE OR REPLACE FUNCTION private.demo_v2_communication(p_ctx jsonb, p_reset_day date)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  s uuid := (p_ctx->>'societyId')::uuid;
  ctx jsonb := p_ctx || jsonb_build_object('resetDay', p_reset_day);
BEGIN
  IF private.module_enabled(s, 'notice') THEN
    PERFORM private.demo_v2_communication_notices(ctx, p_reset_day);
  END IF;
  IF private.module_enabled(s, 'community') THEN
    PERFORM private.demo_v2_communication_community(ctx, p_reset_day);
  END IF;
  IF private.module_enabled(s, 'event') THEN
    PERFORM private.demo_v2_communication_events(ctx, p_reset_day);
  END IF;
  PERFORM private.demo_v2_communication_platform(ctx, p_reset_day);
  PERFORM private.demo_v2_act_as_service();
END;
$$;
REVOKE ALL ON FUNCTION private.demo_v2_communication(jsonb, date) FROM PUBLIC, anon, authenticated, service_role;
