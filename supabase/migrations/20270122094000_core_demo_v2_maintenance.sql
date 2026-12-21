-- Demo seed v2: maintenance group (service requests, inspection rounds, repairs,
-- assets, AMC, building layout, work areas, compliance, home services).
-- Called once per society by private.demo_v2_society after billing, finance and staff.

CREATE FUNCTION private.demo_v2_maintenance_ts(p_date date, p_time time)
RETURNS timestamptz LANGUAGE sql IMMUTABLE SET search_path = '' AS $fn$
  SELECT (p_date + p_time) AT TIME ZONE 'Asia/Kolkata'
$fn$;

-- Person keys: admin, hk, c1..c3, g1..g4, '<flat>' (primary), '<flat>:f' (family), '<flat>:l' (landlord).
CREATE FUNCTION private.demo_v2_maintenance_who(p_ctx jsonb, p_key text)
RETURNS jsonb LANGUAGE plpgsql STABLE SET search_path = '' AS $fn$
DECLARE unit_row jsonb; result jsonb;
BEGIN
  IF p_key IS NULL THEN RETURN NULL; END IF;
  IF p_key = 'admin' THEN RETURN p_ctx->'admin'; END IF;
  IF p_key = 'hk' THEN RETURN p_ctx->'housekeeping'; END IF;
  IF p_key ~ '^c[1-3]$' THEN RETURN p_ctx->'committee'->(pg_catalog.substr(p_key, 2)::integer - 1); END IF;
  IF p_key ~ '^g[1-4]$' THEN RETURN p_ctx->'guards'->(pg_catalog.substr(p_key, 2)::integer - 1); END IF;
  SELECT item INTO unit_row FROM pg_catalog.jsonb_array_elements(p_ctx->'units') AS item
  WHERE item->>'number' = pg_catalog.split_part(p_key, ':', 1);
  result := CASE pg_catalog.split_part(p_key, ':', 2)
    WHEN '' THEN unit_row->'primary' WHEN 'f' THEN unit_row->'family' WHEN 'l' THEN unit_row->'landlord' END;
  IF result IS NULL OR pg_catalog.jsonb_typeof(result) <> 'object' THEN
    RAISE EXCEPTION 'maintenance seed: no person for key %', p_key;
  END IF;
  RETURN result || pg_catalog.jsonb_build_object('unitId', unit_row->>'id');
END
$fn$;

CREATE FUNCTION private.demo_v2_maintenance_uid(p_ctx jsonb, p_key text)
RETURNS uuid LANGUAGE sql STABLE SET search_path = '' AS $fn$
  SELECT (private.demo_v2_maintenance_who(p_ctx, p_key)->>'userId')::uuid
$fn$;

CREATE FUNCTION private.demo_v2_maintenance_mid(p_ctx jsonb, p_key text)
RETURNS uuid LANGUAGE sql STABLE SET search_path = '' AS $fn$
  SELECT (private.demo_v2_maintenance_who(p_ctx, p_key)->>'membershipId')::uuid
$fn$;

CREATE FUNCTION private.demo_v2_maintenance_unit(p_ctx jsonb, p_number text)
RETURNS uuid LANGUAGE plpgsql STABLE SET search_path = '' AS $fn$
DECLARE result uuid;
BEGIN
  IF p_number IS NULL THEN RETURN NULL; END IF;
  SELECT (item->>'id')::uuid INTO result FROM pg_catalog.jsonb_array_elements(p_ctx->'units') AS item
  WHERE item->>'number' = p_number;
  IF result IS NULL THEN RAISE EXCEPTION 'maintenance seed: no unit %', p_number; END IF;
  RETURN result;
END
$fn$;

-- Priority targets, committee waits and escalation delivery, as saved from Settings.
CREATE FUNCTION private.demo_v2_maintenance_sr_settings(
  p_ctx jsonb, p_day date, p_delivery text, p_waits jsonb, p_targets jsonb
)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE
  soc uuid := (p_ctx->>'societyId')::uuid;
  admin_id uuid := (p_ctx->'admin'->>'userId')::uuid;
  saved_at timestamptz := private.demo_v2_at(p_day, 700, '11:20');
  category record; targets jsonb;
BEGIN
  FOR category IN
    SELECT id, name FROM public.service_request_categories WHERE society_id = soc ORDER BY sort_order
  LOOP
    targets := COALESCE(p_targets->category.name, p_targets->'default');
    INSERT INTO public.service_request_priority_targets (
      society_id, category_id, priority, target_days, created_at, created_by, updated_at, updated_by
    )
    SELECT soc, category.id, target.key, target.value::integer, saved_at, admin_id, saved_at, admin_id
    FROM pg_catalog.jsonb_each_text(targets) AS target;
    PERFORM private.demo_v2_audit(soc, admin_id, 'admin', 'request.categories.targets.save',
      'service_request_category', category.id::text, saved_at,
      pg_catalog.jsonb_build_object('targets', targets), pg_catalog.jsonb_build_object('targets', NULL));
  END LOOP;

  INSERT INTO public.service_request_escalation_settings (
    society_id, created_at, created_by, updated_at, updated_by, delivery, committee_wait_mode
  ) VALUES (soc, saved_at, admin_id, saved_at, admin_id, p_delivery, 'per_priority');
  INSERT INTO public.service_request_committee_waits (
    society_id, priority, wait_days, created_at, created_by, updated_at, updated_by
  )
  SELECT soc, wait.key, wait.value::integer, saved_at, admin_id, saved_at, admin_id
  FROM pg_catalog.jsonb_each_text(p_waits) AS wait;
  PERFORM private.demo_v2_audit(soc, admin_id, 'admin', 'request.escalation_settings.update',
    'service_request_escalation_settings', soc::text, saved_at + interval '2 minutes',
    pg_catalog.jsonb_build_object('delivery', p_delivery, 'committee_wait_mode', 'per_priority',
      'committee_waits', p_waits),
    pg_catalog.jsonb_build_object('delivery', 'in_app', 'committee_wait_mode', NULL, 'committee_waits', NULL));
END
$fn$;

-- One service request in its final state, with its ordered history.
-- Spec keys: by, unit, loc (u|c), cat, pri, src, ago, at, text, st, as (member key | v:<vendor key> | n:<name>|<phone n>),
-- ev [[hours, type, from, to, who, note]], cm [[hours, who, body]], up [[hours, who]],
-- esc [{l, h, r, rh, by, n}], end_h/end_by (repair-driven end, no request event), rj, hold, held_s,
-- rating, rq, rsp, rb, rc, ff.
CREATE FUNCTION private.demo_v2_maintenance_sr(p_ctx jsonb, p_day date, s jsonb)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE
  soc uuid := (p_ctx->>'societyId')::uuid;
  rid uuid := pg_catalog.gen_random_uuid();
  latest_allowed timestamptz := private.demo_v2_maintenance_ts(p_day, '07:00');
  reporter jsonb := private.demo_v2_maintenance_who(p_ctx, s->>'by');
  t0 timestamptz; ts timestamptz; rts timestamptz; end_ts timestamptz;
  cat_id uuid; unit_id uuid; loc text;
  evs jsonb := '[]'::jsonb; item jsonb;
  final_status text := s->>'st';
  resolved_ts timestamptz; closed_ts timestamptz; reject_note text; hold_ts timestamptz; hold_note text;
  last_ts timestamptz; last_by uuid; rated_ts timestamptz;
  asg text := s->>'as'; asg_member uuid; v_name text; v_phone text; v_id uuid;
  target integer; held integer := COALESCE((s->>'held_s')::integer, 0);
  delivery text; recipients integer; responder_role text;
BEGIN
  t0 := private.demo_v2_maintenance_ts(p_day - (s->>'ago')::integer, COALESCE(s->>'at', '09:30')::time);
  SELECT id INTO cat_id FROM public.service_request_categories WHERE society_id = soc AND name = s->>'cat';
  IF cat_id IS NULL THEN RAISE EXCEPTION 'maintenance seed: no category %', s->>'cat'; END IF;
  loc := CASE WHEN s->>'loc' = 'c' THEN 'common_area' ELSE 'unit' END;
  IF loc = 'unit' THEN
    unit_id := COALESCE(private.demo_v2_maintenance_unit(p_ctx, s->>'unit'), (reporter->>'unitId')::uuid);
  END IF;

  evs := pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object(
    'at', t0, 'type', 'created', 'from', NULL, 'to', 'open', 'by', reporter->>'userId', 'note', NULL));
  FOR item IN SELECT value FROM pg_catalog.jsonb_array_elements(COALESCE(s->'ev', '[]')) LOOP
    evs := evs || pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object(
      'at', t0 + interval '1 minute' * pg_catalog.round((item->>0)::numeric * 60),
      'type', item->>1, 'from', item->>2, 'to', item->>3,
      'by', private.demo_v2_maintenance_who(p_ctx, item->>4)->>'userId', 'note', item->>5));
  END LOOP;
  FOR item IN SELECT value FROM pg_catalog.jsonb_array_elements(COALESCE(s->'cm', '[]')) LOOP
    evs := evs || pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object(
      'at', t0 + interval '1 minute' * pg_catalog.round((item->>0)::numeric * 60),
      'type', 'commented', 'from', NULL, 'to', NULL,
      'by', private.demo_v2_maintenance_who(p_ctx, item->>1)->>'userId', 'note', NULL, 'body', item->>2));
  END LOOP;
  FOR item IN SELECT value FROM pg_catalog.jsonb_array_elements(COALESCE(s->'esc', '[]')) LOOP
    evs := evs || pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object(
      'at', t0 + interval '1 minute' * pg_catalog.round((item->>'h')::numeric * 60),
      'type', 'escalated', 'from', NULL, 'to', NULL, 'by', NULL,
      'note', CASE item->>'l' WHEN 'admin' THEN 'Escalated to the society admins'
        ELSE 'Escalated to the management committee' END));
  END LOOP;

  IF s ? 'end_h' THEN
    end_ts := t0 + interval '1 minute' * pg_catalog.round((s->>'end_h')::numeric * 60);
  END IF;
  SELECT pg_catalog.max((e->>'at')::timestamptz) FILTER (WHERE e->>'to' = 'resolved'),
         pg_catalog.max((e->>'at')::timestamptz) FILTER (WHERE e->>'to' = 'closed' AND e->>'type' <> 'rated'),
         pg_catalog.max((e->>'at')::timestamptz) FILTER (WHERE e->>'type' = 'rated')
  INTO resolved_ts, closed_ts, rated_ts
  FROM pg_catalog.jsonb_array_elements(evs) AS e;
  SELECT e->>'note' INTO reject_note FROM pg_catalog.jsonb_array_elements(evs) AS e
  WHERE e->>'type' = 'rejected' ORDER BY (e->>'at')::timestamptz DESC LIMIT 1;
  SELECT (e->>'at')::timestamptz, e->>'note' INTO hold_ts, hold_note FROM pg_catalog.jsonb_array_elements(evs) AS e
  WHERE e->>'type' = 'held' ORDER BY (e->>'at')::timestamptz DESC LIMIT 1;
  SELECT (e->>'at')::timestamptz, (e->>'by')::uuid INTO last_ts, last_by
  FROM pg_catalog.jsonb_array_elements(evs) AS e ORDER BY (e->>'at')::timestamptz DESC LIMIT 1;
  IF end_ts IS NOT NULL THEN
    reject_note := COALESCE(reject_note, s->>'rj');
    IF final_status = 'closed' THEN closed_ts := end_ts; resolved_ts := COALESCE(resolved_ts, end_ts); END IF;
    IF end_ts > last_ts THEN
      last_ts := end_ts; last_by := private.demo_v2_maintenance_uid(p_ctx, COALESCE(s->>'end_by', 'admin'));
    END IF;
  END IF;
  IF rated_ts IS NOT NULL AND rated_ts > last_ts THEN last_ts := rated_ts; END IF;
  IF last_ts > latest_allowed THEN
    RAISE EXCEPTION 'maintenance seed: request % ends after the reset morning', s->>'k';
  END IF;
  IF final_status NOT IN ('resolved', 'closed') THEN resolved_ts := NULL; END IF;
  IF final_status <> 'closed' THEN closed_ts := NULL; END IF;
  IF final_status <> 'rejected' THEN reject_note := NULL; END IF;
  IF NOT (s ? 'hold') THEN hold_ts := NULL; hold_note := NULL; END IF;

  IF asg LIKE 'v:%' THEN
    SELECT vendor.id, vendor.name, COALESCE(vendor.phone, private.demo_v2_phone((p_ctx->>'phoneBase')::integer + 2690))
    INTO v_id, v_name, v_phone
    FROM pg_catalog.jsonb_array_elements(p_ctx->'vendors') AS vendor_ref
    JOIN public.vendors AS vendor ON vendor.id = (vendor_ref->>'id')::uuid
    WHERE vendor_ref->>'key' = pg_catalog.substr(asg, 3);
    IF v_id IS NULL THEN RAISE EXCEPTION 'maintenance seed: no vendor %', asg; END IF;
  ELSIF asg LIKE 'n:%' THEN
    v_name := pg_catalog.split_part(pg_catalog.substr(asg, 3), '|', 1);
    v_phone := private.demo_v2_phone(pg_catalog.split_part(asg, '|', 2)::integer);
  ELSIF asg IS NOT NULL THEN
    asg_member := private.demo_v2_maintenance_mid(p_ctx, asg);
  END IF;

  SELECT target_days INTO target FROM public.service_request_priority_targets
  WHERE society_id = soc AND category_id = cat_id AND priority = s->>'pri';

  INSERT INTO public.service_requests (
    id, society_id, created_at, created_by, updated_at, updated_by, category_id, location_type, unit_id,
    description, priority, status, assigned_membership_id, assigned_vendor_name, assigned_vendor_phone,
    assigned_vendor_id, sla_due_at, resolved_at, closed_at, reject_reason, rating, rating_comment,
    client_request_id, on_hold_since, on_hold_reason, held_seconds, rating_quality, rating_speed,
    rating_behaviour, feedback_follow_up, intake_source
  ) VALUES (
    rid, soc, t0, (reporter->>'userId')::uuid, last_ts, COALESCE(last_by, (reporter->>'userId')::uuid),
    cat_id, loc, unit_id, s->>'text', s->>'pri', final_status, asg_member, v_name, v_phone, v_id,
    t0 + interval '1 day' * COALESCE(target, 3) + interval '1 second' * held,
    resolved_ts, closed_ts, reject_note, (s->>'rating')::integer, s->>'rc',
    pg_catalog.gen_random_uuid(), hold_ts, hold_note, held, (s->>'rq')::integer, (s->>'rsp')::integer,
    (s->>'rb')::integer, s->>'ff', COALESCE(s->>'src', 'helpdesk_app')
  );

  INSERT INTO public.service_request_events (
    society_id, created_at, created_by, request_id, event_type, from_status, to_status, note
  )
  SELECT soc, (e->>'at')::timestamptz, (e->>'by')::uuid, rid,
    e->>'type', e->>'from', e->>'to', e->>'note'
  FROM pg_catalog.jsonb_array_elements(evs) AS e
  ORDER BY (e->>'at')::timestamptz;

  INSERT INTO public.service_request_comments (society_id, created_at, created_by, request_id, body, client_request_id)
  SELECT soc, (e->>'at')::timestamptz, (e->>'by')::uuid, rid, e->>'body', pg_catalog.gen_random_uuid()
  FROM pg_catalog.jsonb_array_elements(evs) AS e
  WHERE e->>'type' = 'commented'
  ORDER BY (e->>'at')::timestamptz;

  FOR item IN SELECT value FROM pg_catalog.jsonb_array_elements(COALESCE(s->'up', '[]')) LOOP
    ts := t0 + interval '1 minute' * pg_catalog.round((item->>0)::numeric * 60);
    INSERT INTO public.service_request_upvotes (society_id, request_id, user_id, created_at)
    VALUES (soc, rid, private.demo_v2_maintenance_uid(p_ctx, item->>1), ts);
    PERFORM private.demo_v2_audit(soc, private.demo_v2_maintenance_uid(p_ctx, item->>1), 'resident',
      'service_request.upvote', 'service_request', rid::text, ts);
  END LOOP;

  SELECT COALESCE(settings.delivery, 'in_app') INTO delivery
  FROM public.service_request_escalation_settings AS settings WHERE settings.society_id = soc;
  delivery := COALESCE(delivery, 'in_app');
  FOR item IN SELECT value FROM pg_catalog.jsonb_array_elements(COALESCE(s->'esc', '[]')) LOOP
    ts := t0 + interval '1 minute' * pg_catalog.round((item->>'h')::numeric * 60);
    rts := t0 + interval '1 minute' * pg_catalog.round((item->>'rh')::numeric * 60);
    SELECT LEAST(pg_catalog.count(*), 10)::integer INTO recipients FROM public.memberships AS member
    WHERE member.society_id = soc AND member.status = 'active' AND member.roles @> ARRAY[item->>'l'];
    INSERT INTO public.service_request_escalations (
      society_id, request_id, level, escalated_on, created_at, delivery, recipient_count, request_trace,
      response_status, responded_by, responded_at, response_note
    ) VALUES (
      soc, rid, item->>'l', (ts AT TIME ZONE 'Asia/Kolkata')::date, ts, delivery, recipients, 'demo-seed',
      COALESCE(item->>'r', 'pending_response'), private.demo_v2_maintenance_uid(p_ctx, item->>'by'),
      CASE WHEN item ? 'r' THEN rts END, item->>'n'
    );
    PERFORM private.demo_v2_audit(soc, NULL, 'system', 'request.escalate', 'service_request', rid::text, ts,
      pg_catalog.jsonb_build_object('level', item->>'l', 'escalated_on', (ts AT TIME ZONE 'Asia/Kolkata')::date,
        'delivery', delivery, 'recipient_count', recipients));
    IF item ? 'r' THEN
      responder_role := CASE WHEN item->>'by' = 'admin' THEN 'admin' ELSE 'committee' END;
      PERFORM private.demo_v2_audit(soc, private.demo_v2_maintenance_uid(p_ctx, item->>'by'), responder_role,
        'request.escalation.respond', 'service_request', rid::text, rts,
        pg_catalog.jsonb_build_object('level', item->>'l', 'response_status', item->>'r'),
        pg_catalog.jsonb_build_object('level', item->>'l', 'response_status', 'pending_response'));
    END IF;
  END LOOP;

  IF s ? 'ff' THEN
    PERFORM private.demo_v2_audit(soc, (p_ctx->'admin'->>'userId')::uuid, 'admin',
      'request.feedback_follow_up.set', 'service_request', rid::text, rated_ts + interval '3 hours',
      pg_catalog.jsonb_build_object('feedback_follow_up', 'needed'),
      pg_catalog.jsonb_build_object('feedback_follow_up', NULL));
    IF s->>'ff' = 'done' THEN
      PERFORM private.demo_v2_audit(soc, (p_ctx->'admin'->>'userId')::uuid, 'admin',
        'request.feedback_follow_up.set', 'service_request', rid::text, rated_ts + interval '26 hours',
        pg_catalog.jsonb_build_object('feedback_follow_up', 'done'),
        pg_catalog.jsonb_build_object('feedback_follow_up', 'needed'));
    END IF;
  END IF;
  RETURN rid;
END
$fn$;

CREATE FUNCTION private.demo_v2_maintenance_sr_batch(p_ctx jsonb, p_day date, p_specs jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE spec jsonb; ids jsonb := '{}'::jsonb;
BEGIN
  FOR spec IN SELECT value FROM pg_catalog.jsonb_array_elements(p_specs) LOOP
    ids := ids || pg_catalog.jsonb_build_object(spec->>'k', private.demo_v2_maintenance_sr(p_ctx, p_day, spec));
  END LOOP;
  RETURN ids;
END
$fn$;

CREATE FUNCTION private.demo_v2_maintenance_gm_requests(p_ctx jsonb, p_day date)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $fn$
BEGIN
  PERFORM private.demo_v2_maintenance_sr_settings(p_ctx, p_day, 'in_app_email',
    '{"critical":1,"high":2,"medium":3,"low":5}',
    '{"default":{"critical":1,"high":2,"medium":4,"low":7},"Lift":{"critical":1,"high":1,"medium":3,"low":5}}');
  RETURN private.demo_v2_maintenance_sr_batch(p_ctx, p_day, $j$[
  {"k":"cedar_light","by":"C-103","loc":"c","cat":"Electrical","pri":"medium","ago":9,"at":"20:15","st":"open",
   "text":"Street light near the Cedar gate is not working for the last few days. The stretch from the gate to the visitor parking is completely dark after 7 pm.",
   "cm":[[22,"C-1002","Same problem here. My mother nearly tripped over the speed breaker yesterday evening."]],
   "up":[[5,"C-1002"],[30,"C-203"],[52,"B-101"],[70,"C-601"]],
   "esc":[{"l":"admin","h":112}]},
  {"k":"a403_mcb","by":"A-403","cat":"Electrical","pri":"high","ago":1,"at":"21:10","src":"whatsapp","st":"open",
   "text":"The kitchen MCB trips whenever the induction stove and the microwave run together. Happened three times this evening."},
  {"k":"banyan_hum","by":"B-1003","loc":"c","cat":"Noise","pri":"low","ago":3,"at":"23:05","st":"open",
   "text":"Constant humming sound from the terrace near the Banyan overhead tank. It is clearly audible in the 10th floor flats at night.",
   "up":[[10,"B-1001"]]},
  {"k":"c603_parking","by":"C-603","loc":"c","cat":"Parking","pri":"medium","ago":6,"at":"08:40","st":"open",
   "text":"A white hatchback keeps parking in our allotted basement slot C-603. We had to park outside twice this week.",
   "ev":[[26,"held","open","open","admin","Waiting for the security team to note the vehicle number at entry."]],
   "cm":[[25,"admin","Guards have been asked to note the vehicle number when it enters tonight."]],
   "hold":true},
  {"k":"a1002_peephole","by":"A-1002","cat":"Other","pri":"low","ago":2,"at":"11:30","st":"open",
   "text":"The door peephole lens is cracked and we cannot see visitors clearly."},

  {"k":"pest","by":"B-703","loc":"c","cat":"Cleaning","pri":"high","ago":8,"at":"07:50","as":"v:pest","st":"assigned",
   "text":"Rats and cockroaches in the Banyan garbage room. The smell reaches the ground floor lift lobby and the bins are overflowing.",
   "ev":[[3,"assigned","open","assigned","admin","PestAway to do gel treatment and place rodent boxes."]],
   "cm":[[4,"admin","PestAway Pest Control will visit on Saturday morning. Garbage pick-up moved to twice a day."],
         [62,"B-701","Still seeing rats near the bins late at night."]],
   "up":[[2,"B-701"],[6,"B-101"],[20,"B-502"],[40,"B-801"],[90,"B-303"]],
   "esc":[{"l":"admin","h":50,"r":"action_taken","rh":56,"by":"admin","n":"Vendor visit fixed for Saturday and extra bins placed."},
          {"l":"committee","h":152}]},
  {"k":"a801_geyser","by":"A-801","cat":"Electrical","pri":"medium","ago":4,"at":"07:15","as":"n:Ravi Kumar M (society electrician)|12601","st":"assigned",
   "text":"The geyser in the master bathroom is not heating and the indicator light does not come on.",
   "ev":[[3,"assigned","open","assigned","admin",null]]},
  {"k":"c302_fan","by":"C-302","cat":"Electrical","pri":"high","ago":3,"at":"18:20","as":"v:electrical","st":"assigned",
   "text":"Fan regulator in the children's room is loose and gives a small spark when turned.",
   "ev":[[1.5,"assigned","open","assigned","admin","Please switch off the fan at the MCB until the electrician visits."]]},
  {"k":"gate_guard","by":"B-903","loc":"c","cat":"Security","pri":"medium","ago":2,"at":"02:40","as":"v:security","st":"assigned",
   "text":"The guard at the Banyan side gate was asleep around 2:30 am and the gate was left open.",
   "ev":[[7,"assigned","open","assigned","admin","Raised with the ShieldGuard supervisor for night round checks."]],
   "up":[[9,"B-902"],[12,"B-901"]]},

  {"k":"lift_a2","by":"A-302","loc":"c","cat":"Lift","pri":"critical","ago":2,"at":"08:15","src":"phone","as":"v:lift","st":"in_progress",
   "text":"Lift A2 stopped between the 4th and 5th floor with two people inside. They were rescued after 25 minutes. The lift is now switched off.",
   "ev":[[0.3,"priority_changed",null,null,"admin","Priority changed from high to critical. People were trapped inside the lift."],
         [0.4,"assigned","open","assigned","admin","Sri Sai emergency technician called."],
         [3,"status_changed","assigned","in_progress","admin",null]],
   "cm":[[5,"admin","Technician found a faulty door lock contact and a worn brake liner. Parts ordered; A2 stays off until they are fitted."],
         [20,"A-1001","Please put up a notice on every floor so nobody uses A2."],
         [22,"admin","Notices are up on all floors of Aster."]],
   "up":[[1,"A-101"],[2,"A-201"],[4,"A-901"],[6,"A-1002"],[9,"A-702"],[14,"A-403"]]},
  {"k":"b702_sink","by":"B-702","cat":"Plumbing","pri":"medium","ago":5,"at":"09:10","as":"v:plumbing","st":"in_progress",
   "text":"Kitchen sink is leaking from below. Water collects inside the cabinet and the base board has started swelling.",
   "ev":[[2,"assigned","open","assigned","admin",null],[20,"status_changed","assigned","in_progress","admin",null]],
   "cm":[[21,"admin","FlowRight found the waste pipe joint and bottle trap cracked. Estimate shared with the flat for approval."],
         [30,"B-702:l","I will go through the estimate tonight."]]},
  {"k":"aster_pressure","by":"A-901","loc":"c","cat":"Plumbing","pri":"high","ago":6,"at":"07:05","as":"admin","st":"in_progress",
   "text":"Very low water pressure on the top three floors of Aster since Monday. The bathroom taps barely flow in the morning.",
   "ev":[[1,"assigned","open","assigned","admin",null],[8,"status_changed","assigned","in_progress","admin",null]],
   "cm":[[9,"admin","Booster pump impeller is worn. Checking repair cost with the vendor."]],
   "up":[[3,"A-801"],[4,"A-903"],[6,"A-1001"],[11,"A-1003"],[15,"A-902"]],
   "esc":[{"l":"admin","h":50,"r":"further_escalated","rh":60,"by":"admin","n":"Pump impeller replacement needs committee approval for the spend."},
          {"l":"committee","h":100,"r":"action_taken","rh":110,"by":"c2","n":"Approved the pump repair spend up to Rs 18,000."}]},
  {"k":"banyan_float","by":"hk","loc":"c","cat":"Plumbing","pri":"medium","ago":7,"at":"06:40","src":"daily_rounds","as":"v:plumbing","st":"in_progress",
   "text":"Float valve of the Banyan overhead tank is stuck. The tank overflows every morning around 6 am.",
   "ev":[[3,"assigned","open","assigned","admin",null],[26,"status_changed","assigned","in_progress","admin",null],
         [30,"held","in_progress","in_progress","admin","Spare float valve is not in stock with the vendor; expected next week."]],
   "hold":true},
  {"k":"gym_treadmill","by":"A-702","loc":"c","cat":"Other","pri":"low","ago":10,"at":"06:20","as":"n:FitPro Equipment Service|12602","st":"in_progress",
   "text":"Treadmill number 2 in the gymnasium stops suddenly at speeds above 8 km/h.",
   "ev":[[4,"assigned","open","assigned","admin",null],[50,"status_changed","assigned","in_progress","admin",null]],
   "cm":[[51,"admin","FitPro says the motor controller board needs replacement. Treadmill 2 is out of use till then."]]},
  {"k":"b1_seepage","by":"hk","loc":"c","cat":"Plumbing","pri":"medium","ago":20,"at":"10:05","src":"daily_rounds","as":"v:painting","st":"in_progress",
   "text":"Water is seeping through the basement B1 ceiling near pillar P14 and dripping on parked cars.",
   "ev":[[4,"assigned","open","assigned","admin",null],[30,"status_changed","assigned","in_progress","admin",null],
         [48,"held","in_progress","in_progress","admin","Waiting for the podium waterproofing above to cure before ceiling work."],
         [144,"released","in_progress","in_progress","admin",null]],
   "held_s":345600,
   "up":[[30,"C-702"],[33,"B-401"]]},
  {"k":"pool_tiles","by":"hk","loc":"c","cat":"Other","pri":"high","ago":2,"at":"06:45","src":"daily_rounds","st":"open",
   "text":"Two floor tiles are cracked at the shallow end of the swimming pool, with sharp edges near the steps."},

  {"k":"a201_exhaust","by":"A-201","cat":"Electrical","pri":"low","ago":3,"at":"10:00","as":"v:electrical","st":"resolved",
   "text":"Bathroom exhaust fan makes a loud grinding noise.",
   "ev":[[2,"assigned","open","assigned","admin",null],[20,"status_changed","assigned","in_progress","admin",null],
         [40,"status_changed","in_progress","resolved","admin",null]],
   "cm":[[40,"admin","Fan bearing replaced by Brightline. Please confirm if the noise has stopped."]]},
  {"k":"aster_stairs","by":"A-503","loc":"c","cat":"Cleaning","pri":"low","ago":4,"at":"08:30","as":"hk","st":"resolved",
   "text":"Aster staircase between the 5th and 7th floor has not been swept for three days and there are paan stains on the landing.",
   "ev":[[1,"assigned","open","assigned","admin",null],[5,"status_changed","assigned","in_progress","hk",null],
         [9,"status_changed","in_progress","resolved","hk",null]]},
  {"k":"lift_b1_doors","by":"B-401","loc":"c","cat":"Lift","pri":"high","ago":2,"at":"09:00","as":"v:lift","st":"resolved",
   "text":"Lift B1 doors close too fast and hit people entering with bags or prams.",
   "ev":[[1,"assigned","open","assigned","admin",null],[4,"status_changed","assigned","in_progress","admin",null],
         [26,"status_changed","in_progress","resolved","admin",null]],
   "cm":[[26,"admin","Door closing speed and the light curtain sensor were adjusted by Sri Sai."]],
   "up":[[3,"B-502"],[5,"B-602"]]},
  {"k":"b201_tap","by":"B-201","cat":"Plumbing","pri":"medium","ago":2,"at":"08:10","as":"v:plumbing","st":"resolved",
   "text":"The wash basin tap in the common bathroom drips all the time.",
   "ev":[[2,"assigned","open","assigned","admin",null],[22,"status_changed","assigned","in_progress","admin",null],
         [30,"status_changed","in_progress","resolved","admin",null]]},

  {"k":"c801_seepage","by":"C-801","cat":"Plumbing","pri":"high","ago":75,"at":"19:45","as":"v:painting","st":"closed",
   "text":"Seepage in the master bedroom wall next to the bathroom. The paint is bubbling and there is a musty smell.",
   "ev":[[3,"assigned","open","assigned","admin",null],[30,"status_changed","assigned","in_progress","admin",null],
         [470,"rated","closed","closed","C-801",null]],
   "cm":[[31,"admin","Om Sai traced the seepage to the bathroom wall joint of C-801. Repair estimate will follow."]],
   "end_h":450,"end_by":"C-801",
   "rating":4,"rq":4,"rsp":3,"rb":5,"rc":"Good work by the Om Sai team. It took a while but the wall is dry now."},
  {"k":"podium_water","by":"B-502","loc":"c","cat":"Cleaning","pri":"medium","ago":40,"at":"18:30","as":"hk","st":"closed",
   "text":"Water stagnates on the Banyan podium after every rain and mosquitoes are breeding there.",
   "ev":[[2,"assigned","open","assigned","admin",null],[24,"status_changed","assigned","in_progress","hk",null],
         [120,"status_changed","in_progress","resolved","hk",null],[140,"confirmed","resolved","closed","B-502",null],
         [141,"rated","closed","closed","B-502",null]],
   "esc":[{"l":"admin","h":100,"r":"resolved","rh":121,"by":"admin","n":"Drain outlet cleared and the podium slope corrected near the planter."}],
   "rating":2,"rq":2,"rsp":1,"rb":3,"rc":"Took almost a week and the drain is already slow again.","ff":"needed"},
  {"k":"cedar_intercom","by":"C-1001","loc":"c","cat":"Electrical","pri":"medium","ago":30,"at":"12:00","as":"v:electrical","st":"closed",
   "text":"Intercom from the Cedar lobby does not ring in the 9th and 10th floor flats.",
   "ev":[[3,"assigned","open","assigned","admin",null],[26,"status_changed","assigned","in_progress","admin",null],
         [70,"status_changed","in_progress","resolved","admin",null],[80,"confirmed","resolved","closed","C-1001",null],
         [81,"rated","closed","closed","C-1001",null]],
   "rating":3,"rq":3,"rsp":2,"rb":4,"rc":"Fixed, but it needed three follow-up calls.","ff":"done"},
  {"k":"b903_ac_drain","by":"B-903","cat":"Plumbing","pri":"medium","ago":25,"at":"09:20","as":"v:hvac","st":"closed",
   "text":"The AC drain pipe from the bedroom split unit leaks onto the balcony of B-803 below.",
   "ev":[[2,"assigned","open","assigned","admin",null],[20,"status_changed","assigned","in_progress","admin",null],
         [30,"status_changed","in_progress","resolved","admin",null],
         [50,"reopened","resolved","reopened","B-903","The leak started again after one day of use."],
         [54,"status_changed","reopened","in_progress","admin",null],
         [70,"status_changed","in_progress","resolved","admin",null],
         [75,"confirmed","resolved","closed","B-903",null],[76,"rated","closed","closed","B-903",null]],
   "cm":[[69,"admin","Coolbreeze replaced the drain pipe with a longer one and added a slope clamp."]],
   "rating":4,"rq":4,"rsp":3,"rb":4,"rc":"Second visit fixed it properly."},
  {"k":"club_basin","by":"A-1001","loc":"c","cat":"Cleaning","pri":"low","ago":60,"at":"17:00","as":"hk","st":"closed",
   "text":"The wash basin in the clubhouse gents washroom is blocked.",
   "ev":[[1,"assigned","open","assigned","admin",null],[3,"status_changed","assigned","in_progress","hk",null],
         [8,"status_changed","in_progress","resolved","hk",null],[30,"confirmed","resolved","closed","A-1001",null],
         [31,"rated","closed","closed","A-1001",null]],
   "rating":5,"rq":5,"rsp":5,"rb":5,"rc":"Quick and clean work. Thanks Mary."},
  {"k":"c202_holder","by":"C-202","cat":"Electrical","pri":"low","ago":120,"at":"16:30","as":"n:Ravi Kumar M (society electrician)|12601","st":"closed",
   "text":"The balcony light holder is burnt and the bulb flickers.",
   "ev":[[2,"assigned","open","assigned","admin",null],[24,"status_changed","assigned","in_progress","admin",null],
         [28,"status_changed","in_progress","resolved","admin",null],[100,"auto_closed","resolved","closed",null,null]]},
  {"k":"lift_b2_jerk","by":"B-101","loc":"c","cat":"Lift","pri":"high","ago":380,"at":"08:00","as":"v:lift","st":"closed",
   "text":"Lift B2 gives a loud jerk while stopping at the ground floor.",
   "ev":[[1,"assigned","open","assigned","admin",null],[5,"status_changed","assigned","in_progress","admin",null],
         [50,"status_changed","in_progress","resolved","admin",null],[60,"confirmed","resolved","closed","B-101",null],
         [61,"rated","closed","closed","B-101",null]],
   "rating":4,"rq":4,"rsp":4,"rb":4},
  {"k":"aster_cctv","by":"A-303","loc":"c","cat":"Security","pri":"medium","ago":690,"at":"10:30","as":"n:Vision CCTV Services|12603","st":"closed",
   "text":"The CCTV camera at the Aster entry shows a blank screen in the security room.",
   "ev":[[2,"assigned","open","assigned","admin",null],[30,"status_changed","assigned","in_progress","admin",null],
         [52,"status_changed","in_progress","resolved","admin",null],[124,"auto_closed","resolved","closed",null,null]]},
  {"k":"c703_trap","by":"C-703","cat":"Plumbing","pri":"medium","ago":200,"at":"07:40","as":"v:plumbing","st":"closed",
   "text":"The bathroom floor trap is choked and water backs up while bathing.",
   "ev":[[2,"assigned","open","assigned","admin",null],[6,"status_changed","assigned","in_progress","admin",null],
         [9,"status_changed","in_progress","resolved","admin",null],[20,"confirmed","resolved","closed","C-703",null],
         [21,"rated","closed","closed","C-703",null]],
   "rating":5,"rq":5,"rsp":5,"rb":4,"rc":"Same-day fix, very happy."},
  {"k":"ramp_mirror","by":"B-1001","loc":"c","cat":"Parking","pri":"low","ago":150,"at":"19:10","as":"hk","st":"closed",
   "text":"The convex mirror at the Banyan basement ramp turn is broken.",
   "ev":[[14,"assigned","open","assigned","admin",null],[60,"status_changed","assigned","in_progress","hk",null],
         [96,"status_changed","in_progress","resolved","hk",null],[168,"auto_closed","resolved","closed",null,null]]},
  {"k":"a102_bell","by":"A-102","cat":"Electrical","pri":"medium","ago":95,"at":"13:15","as":"v:electrical","st":"closed",
   "text":"The doorbell stopped working after last week's power cut.",
   "ev":[[3,"assigned","open","assigned","admin",null],[22,"status_changed","assigned","in_progress","admin",null],
         [24,"status_changed","in_progress","resolved","admin",null],[40,"confirmed","resolved","closed","A-102",null],
         [41,"rated","closed","closed","A-102",null]],
   "rating":3,"rq":4,"rsp":2,"rb":3},

  {"k":"a1003_fan","by":"A-1003","cat":"Electrical","pri":"medium","ago":35,"at":"10:40","as":"v:electrical","st":"rejected",
   "text":"The living room ceiling fan wobbles and makes a clicking noise at high speed.",
   "ev":[[2,"assigned","open","assigned","admin",null],[20,"status_changed","assigned","in_progress","admin",null]],
   "end_h":620,"rj":"The fan repair could not be checked: the flat did not respond to three check requests over two weeks."},
  {"k":"badminton_lights","by":"B-602","loc":"c","cat":"Other","pri":"low","ago":14,"at":"21:00","st":"rejected",
   "text":"Please install floodlights on the badminton court so we can play after 7 pm.",
   "ev":[[30,"rejected","open","rejected","admin","This is a request for a new facility, not a maintenance issue. Please raise it at the next general body meeting."]],
   "up":[[2,"B-601"],[5,"C-301"],[9,"A-401"]]},
  {"k":"c503_aerator","by":"C-503","cat":"Plumbing","pri":"low","ago":12,"at":"15:30","as":"v:plumbing","st":"rejected",
   "text":"The kitchen tap aerator is missing after the plumber's visit.",
   "ev":[[3,"assigned","open","assigned","admin",null],
         [40,"rejected","assigned","rejected","admin","The aerator was removed during the flat's own interior work; it is not a society fitting."]]},

  {"k":"a503_geyser","by":"A-503","cat":"Electrical","pri":"medium","ago":6,"at":"07:30","as":"v:electrical","st":"reopened",
   "text":"The geyser trips the MCB as soon as it is switched on.",
   "ev":[[2,"assigned","open","assigned","admin",null],[18,"status_changed","assigned","in_progress","admin",null],
         [26,"status_changed","in_progress","resolved","admin",null],
         [60,"reopened","resolved","reopened","A-503","It tripped again this morning."]],
   "cm":[[26,"admin","Heating element replaced by Brightline."]]},
  {"k":"lift_c2_light","by":"C-1003","loc":"c","cat":"Lift","pri":"medium","ago":4,"at":"14:00","as":"v:lift","st":"reopened",
   "text":"The emergency light inside lift C2 does not come on during power cuts.",
   "ev":[[1,"assigned","open","assigned","admin",null],[6,"status_changed","assigned","in_progress","admin",null],
         [20,"status_changed","in_progress","resolved","admin",null],
         [40,"reopened","resolved","reopened","C-1003","Checked during today's power cut. Still dark inside the lift."]],
   "up":[[22,"C-701"],[41,"C-903"]]}
  ]$j$::jsonb);
END
$fn$;

CREATE FUNCTION private.demo_v2_maintenance_gul_requests(p_ctx jsonb, p_day date)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $fn$
BEGIN
  PERFORM private.demo_v2_maintenance_sr_settings(p_ctx, p_day, 'in_app',
    '{"critical":1,"high":2,"medium":4,"low":7}',
    '{"default":{"critical":1,"high":2,"medium":5,"low":10}}');
  RETURN private.demo_v2_maintenance_sr_batch(p_ctx, p_day, $j$[
  {"k":"g_light","by":"A-201","loc":"c","cat":"Electrical","pri":"medium","ago":7,"at":"20:30","st":"open",
   "text":"ए विंग की पार्किंग में दो ट्यूबलाइट बंद हैं, रात में बहुत अंधेरा रहता है।",
   "up":[[3,"A-202"],[20,"A-303"],[30,"A-401"]],
   "esc":[{"l":"admin","h":125}]},
  {"k":"g_lock","by":"B-203","cat":"Other","pri":"low","ago":1,"at":"10:15","st":"open",
   "text":"फ्लैट के मुख्य दरवाज़े का ताला ठीक से बंद नहीं होता।"},
  {"k":"g_pump","by":"A-101","loc":"c","cat":"Plumbing","pri":"high","ago":3,"at":"07:10","as":"n:शिवशक्ति पंप सर्विस|22601","st":"assigned",
   "text":"सुबह 6 से 8 बजे के बीच ऊपर की मंज़िलों पर पानी नहीं आता। लगता है पंप समय पर चालू नहीं होता।",
   "ev":[[2,"assigned","open","assigned","admin","पंप का टाइमर जाँचने के लिए तकनीशियन बुलाया है।"]],
   "up":[[1,"A-501"],[4,"A-502"]]},
  {"k":"g_lift","by":"B-401","loc":"c","cat":"Lift","pri":"high","ago":2,"at":"09:40","as":"n:ओम लिफ्ट सर्विसेज़|22602","st":"assigned",
   "text":"बी विंग की लिफ्ट का दरवाज़ा बार-बार खुल जाता है और लिफ्ट आगे नहीं चलती।",
   "ev":[[1,"assigned","open","assigned","admin",null]],
   "cm":[[3,"B-501","कल रात भी यही हुआ, बुज़ुर्गों को सीढ़ियों से जाना पड़ा।"]]},
  {"k":"g_seep","by":"A-403","cat":"Plumbing","pri":"medium","ago":6,"at":"11:00","as":"n:साईं वॉटरप्रूफिंग|22603","st":"in_progress",
   "text":"बाथरूम की दीवार से सीलन आ रही है और बेडरूम की तरफ़ पेंट उखड़ रहा है।",
   "ev":[[4,"assigned","open","assigned","admin",null],[30,"status_changed","assigned","in_progress","admin",null]]},
  {"k":"g_stairs","by":"B-301","loc":"c","cat":"Cleaning","pri":"medium","ago":3,"at":"08:20","as":"hk","st":"in_progress",
   "text":"बी विंग की सीढ़ियों पर कचरा पड़ा रहता है, रोज़ सफ़ाई नहीं हो रही।",
   "ev":[[1,"assigned","open","assigned","admin",null],[3,"status_changed","assigned","in_progress","hk",null]],
   "cm":[[4,"hk","आज से सीढ़ियों की सफ़ाई दिन में दो बार होगी।"]]},
  {"k":"g_tank_lid","by":"A-502","loc":"c","cat":"Plumbing","pri":"medium","ago":2,"at":"12:30","as":"n:गणेश प्लंबिंग|22604","st":"resolved",
   "text":"छत की पानी की टंकी का ढक्कन टूटा हुआ है, अंदर कचरा जा सकता है।",
   "ev":[[2,"assigned","open","assigned","admin",null],[20,"status_changed","assigned","in_progress","admin",null],
         [28,"status_changed","in_progress","resolved","admin",null]]},
  {"k":"g_switchboard","by":"B-202","cat":"Electrical","pri":"medium","ago":40,"at":"18:00","as":"n:श्री इलेक्ट्रिकल्स|22605","st":"closed",
   "text":"रसोई का स्विच बोर्ड गरम हो जाता है और जलने की गंध आती है।",
   "ev":[[2,"assigned","open","assigned","admin",null],[16,"status_changed","assigned","in_progress","admin",null],
         [20,"status_changed","in_progress","resolved","admin",null],[30,"confirmed","resolved","closed","B-202",null],
         [31,"rated","closed","closed","B-202",null]],
   "rating":4,"rq":4,"rsp":4,"rb":5,"rc":"काम अच्छा हुआ, धन्यवाद।"},
  {"k":"g_gate","by":"A-103","loc":"c","cat":"Security","pri":"low","ago":90,"at":"09:00","as":"n:बालाजी वेल्डिंग वर्क्स|22606","st":"closed",
   "text":"मुख्य गेट का कब्ज़ा टूटा है, गेट ज़मीन पर घिसटता है।",
   "ev":[[5,"assigned","open","assigned","admin",null],[50,"status_changed","assigned","in_progress","admin",null],
         [54,"status_changed","in_progress","resolved","admin",null],[126,"auto_closed","resolved","closed",null,null]]},
  {"k":"g_garbage","by":"B-102","loc":"c","cat":"Cleaning","pri":"medium","ago":300,"at":"08:45","as":"hk","st":"closed",
   "text":"कचरा गाड़ी दो दिन से नहीं आई, बदबू फैल रही है।",
   "ev":[[1,"assigned","open","assigned","admin",null],[30,"status_changed","assigned","in_progress","hk",null],
         [70,"status_changed","in_progress","resolved","hk",null],[80,"confirmed","resolved","closed","B-102",null],
         [81,"rated","closed","closed","B-102",null]],
   "rating":2,"rq":2,"rsp":1,"rb":3,"rc":"तीन दिन लगे, नगर निगम से पहले ही बात करनी चाहिए थी।","ff":"needed"},
  {"k":"g_parking","by":"B-502","loc":"c","cat":"Parking","pri":"low","ago":10,"at":"19:30","st":"rejected",
   "text":"मुझे दूसरी कार के लिए एक और पार्किंग की जगह चाहिए।",
   "ev":[[20,"rejected","open","rejected","admin","अतिरिक्त पार्किंग उपलब्ध नहीं है; प्रतीक्षा सूची के लिए समिति से संपर्क करें।"]]},
  {"k":"g_washing","by":"B-302","cat":"Plumbing","pri":"medium","ago":5,"at":"10:30","as":"n:गणेश प्लंबिंग|22604","st":"reopened",
   "text":"वॉशिंग मशीन का पानी निकलने वाला पाइप लीक हो रहा है।",
   "ev":[[3,"assigned","open","assigned","admin",null],[20,"status_changed","assigned","in_progress","admin",null],
         [30,"status_changed","in_progress","resolved","admin",null],
         [60,"reopened","resolved","reopened","B-302","फिर से लीक शुरू हो गया।"]]}
  ]$j$::jsonb);
END
$fn$;

-- Work areas (staff module) used by inspection points; returns label -> id.
CREATE FUNCTION private.demo_v2_maintenance_work_areas(p_ctx jsonb, p_day date, p_labels text[])
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE soc uuid := (p_ctx->>'societyId')::uuid; area_label text; area_id uuid; result jsonb := '{}'::jsonb;
BEGIN
  FOREACH area_label IN ARRAY p_labels LOOP
    INSERT INTO public.core_work_areas (society_id, label, created_at, created_by)
    VALUES (soc, area_label, private.demo_v2_at(p_day, 640, '12:00'), (p_ctx->'admin'->>'userId')::uuid)
    ON CONFLICT DO NOTHING;
    SELECT id INTO area_id FROM public.core_work_areas WHERE society_id = soc AND label = area_label;
    result := result || pg_catalog.jsonb_build_object(area_label, area_id);
  END LOOP;
  RETURN result;
END
$fn$;

-- Inspection points with 14 days of round checks. Issue windows: d (opened, days ago) to resolve (days ago, optional).
CREATE FUNCTION private.demo_v2_maintenance_rounds(p_ctx jsonb, p_day date, p_req jsonb, p_areas jsonb, p_points jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE
  soc uuid := (p_ctx->>'societyId')::uuid;
  admin_id uuid := (p_ctx->'admin'->>'userId')::uuid;
  saved_at timestamptz := private.demo_v2_at(p_day, 30, '11:00');
  pt jsonb; iss jsonb; v_point uuid; v_check uuid; v_issue uuid; d integer; checked_at timestamptz;
  checker uuid; issues jsonb := '{}'::jsonb; sort_no integer := 0;
BEGIN
  FOR pt IN SELECT value FROM pg_catalog.jsonb_array_elements(p_points) LOOP
    sort_no := sort_no + 10;
    INSERT INTO public.service_request_inspection_points (
      society_id, name, location_note, sort_order, area_id, expected_time, self_recheck_allowed,
      created_at, created_by, updated_at, updated_by
    ) VALUES (
      soc, pt->>'name', pt->>'note', sort_no, (p_areas->>(pt->>'area'))::uuid, (pt->>'time')::time,
      COALESCE((pt->>'self')::boolean, false), saved_at, admin_id, saved_at, admin_id
    ) RETURNING id INTO v_point;
    PERFORM private.demo_v2_audit(soc, admin_id, 'admin', 'request.inspection_point.save',
      'service_request_inspection_point', v_point::text, saved_at,
      pg_catalog.jsonb_build_object('name', pt->>'name', 'area_id', p_areas->>(pt->>'area'),
        'expected_time', pt->>'time', 'self_recheck_allowed', COALESCE((pt->>'self')::boolean, false),
        'active', true, 'version', 1));
    checker := private.demo_v2_maintenance_uid(p_ctx, COALESCE(pt->>'by', 'hk'));
    v_issue := NULL;
    FOR d IN REVERSE 14..1 LOOP
      checked_at := private.demo_v2_maintenance_ts(p_day - d, (pt->>'time')::time + interval '1 minute' * (5 + d % 7));
      iss := NULL;
      SELECT value INTO iss FROM pg_catalog.jsonb_array_elements(COALESCE(pt->'issues', '[]')) AS value
      WHERE d <= (value->>'d')::integer AND d >= COALESCE((value->>'resolve')::integer, 1);
      IF iss IS NULL THEN
        INSERT INTO public.service_request_round_checks (society_id, point_id, check_date, result, checked_by, created_at, client_request_id)
        VALUES (soc, v_point, p_day - d, 'ok', checker, checked_at, pg_catalog.gen_random_uuid());
        v_issue := NULL;
      ELSIF d = (iss->>'d')::integer THEN
        INSERT INTO public.service_request_round_checks (
          society_id, point_id, check_date, result, note, request_id, checked_by, created_at, client_request_id
        ) VALUES (
          soc, v_point, p_day - d, 'issue', iss->>'note', (p_req->>(iss->>'req'))::uuid, checker, checked_at,
          pg_catalog.gen_random_uuid()
        ) RETURNING id INTO v_check;
        v_issue := v_check;
        issues := issues || pg_catalog.jsonb_build_object(iss->>'k', v_check);
        IF iss ? 'resolve' THEN
          UPDATE public.service_request_round_issues
          SET status = 'resolved', version = version + 1,
            resolved_at = private.demo_v2_maintenance_ts(p_day - (iss->>'resolve')::integer, '13:00')
          WHERE society_id = soc AND id = v_check;
        END IF;
      ELSE
        INSERT INTO public.service_request_round_checks (
          society_id, point_id, check_date, result, note, checked_by, created_at, client_request_id, issue_id
        ) VALUES (
          soc, v_point, p_day - d, 'issue', iss->>'again', checker, checked_at, pg_catalog.gen_random_uuid(), v_issue
        );
      END IF;
    END LOOP;
  END LOOP;
  RETURN issues;
END
$fn$;

-- One recheck. Spec: issue, seq, result, fixer (member key | roster:<guard key> | text), checker (member key | roster:<guard key>),
-- self, reason, made / due / at as [days ago, time].
CREATE FUNCTION private.demo_v2_maintenance_recheck(p_ctx jsonb, p_day date, p_issue uuid, s jsonb)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE
  soc uuid := (p_ctx->>'societyId')::uuid;
  v_id uuid; checked timestamptz; checker_key text := s->>'checker'; fixer_key text := s->>'fixer';
  checker_person jsonb; fixer_person jsonb;
BEGIN
  IF s->>'result' <> 'pending' THEN
    checked := private.demo_v2_maintenance_ts(p_day - (s->'at'->>0)::integer, (s->'at'->>1)::time);
    checker_person := private.demo_v2_maintenance_who(p_ctx, pg_catalog.replace(checker_key, 'roster:', ''));
  END IF;
  IF fixer_key ~ '^(roster:)?(admin|hk|g[1-4])$' THEN
    fixer_person := private.demo_v2_maintenance_who(p_ctx, pg_catalog.replace(fixer_key, 'roster:', ''));
  END IF;
  INSERT INTO public.service_request_rechecks (
    society_id, issue_id, sequence, result, fixer_membership_id, fixer_roster_id, fixer_description,
    checker_id, checker_membership_id, checker_roster_id, independence_mode, independence_confirmed,
    reason, due_at, checked_at, client_request_id, created_at
  ) VALUES (
    soc, p_issue, (s->>'seq')::integer, s->>'result',
    CASE WHEN fixer_person IS NOT NULL AND fixer_key NOT LIKE 'roster:%' THEN (fixer_person->>'membershipId')::uuid END,
    CASE WHEN fixer_key LIKE 'roster:%' THEN (fixer_person->>'rosterId')::uuid END,
    CASE WHEN fixer_person IS NULL THEN fixer_key END,
    (checker_person->>'userId')::uuid,
    CASE WHEN checker_person IS NOT NULL AND checker_key NOT LIKE 'roster:%' THEN (checker_person->>'membershipId')::uuid END,
    CASE WHEN checker_key LIKE 'roster:%' THEN (checker_person->>'rosterId')::uuid END,
    CASE WHEN (s->>'self')::boolean THEN 'self' ELSE 'independent' END,
    COALESCE((s->>'self')::boolean, false) IS FALSE AND checker_person IS NOT NULL,
    s->>'reason',
    private.demo_v2_maintenance_ts(p_day - (s->'due'->>0)::integer, (s->'due'->>1)::time),
    checked, pg_catalog.gen_random_uuid(),
    private.demo_v2_maintenance_ts(p_day - (s->'made'->>0)::integer, (s->'made'->>1)::time)
  ) RETURNING id INTO v_id;
  IF checked IS NOT NULL THEN
    PERFORM private.demo_v2_audit(soc, (checker_person->>'userId')::uuid, 'admin', 'request.rounds.recheck',
      'service_request_recheck', v_id::text, checked,
      pg_catalog.jsonb_build_object('issue_id', p_issue, 'result', s->>'result', 'sequence', (s->>'seq')::integer));
  END IF;
END
$fn$;

-- Asset register row; audits are written later from the final row (after AMC links).
CREATE FUNCTION private.demo_v2_maintenance_asset(p_ctx jsonb, p_day date, p_category uuid, a jsonb)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE
  soc uuid := (p_ctx->>'societyId')::uuid; admin_id uuid := (p_ctx->'admin'->>'userId')::uuid;
  made timestamptz := private.demo_v2_at(p_day, COALESCE((a->>'made')::integer, 660), '12:30');
  changed timestamptz := CASE WHEN a ? 'changed' THEN private.demo_v2_at(p_day, (a->>'changed')::integer, '10:45') END;
  v_id uuid;
BEGIN
  INSERT INTO public.assets (
    society_id, category_id, name, location, make, model, serial_number, purchase_date, purchase_cost_paise,
    supplier, warranty_end_date, status, notes, version, client_request_id, created_at, created_by, updated_at, updated_by
  ) VALUES (
    soc, p_category, a->>'name', a->>'loc', a->>'make', a->>'model', a->>'serial',
    p_day - (a->>'bought')::integer, (a->>'cost')::bigint * 100, a->>'supplier',
    p_day + (a->>'warranty')::integer, COALESCE(a->>'status', 'active'), a->>'notes',
    CASE WHEN a ? 'changed' THEN 2 ELSE 1 END, pg_catalog.gen_random_uuid(),
    made, admin_id, COALESCE(changed, made), admin_id
  ) RETURNING id INTO v_id;
  RETURN v_id;
END
$fn$;

-- AMC contract with its service plan, rounds, stops, visits and attempts.
-- Spec: vendor, label, start, end (days from reset day), cost (rupees), terms, freq, spy, type, tech,
-- assets [keys] (omit for a contract-wide plan), wide, missed [round numbers], over {"<round>:<asset key|wide>": [state, detail]}.
CREATE FUNCTION private.demo_v2_maintenance_amc(p_ctx jsonb, p_day date, c jsonb, p_assets jsonb, p_category uuid, p_predecessor uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE
  soc uuid := (p_ctx->>'societyId')::uuid; admin_id uuid := (p_ctx->'admin'->>'userId')::uuid;
  v_contract uuid; v_plan uuid; v_round uuid; v_stop uuid; v_visit uuid; v_attempt uuid;
  start_on date := p_day + (c->>'start')::integer; end_on date := p_day + (c->>'end')::integer;
  saved_at timestamptz := private.demo_v2_maintenance_ts(p_day + (c->>'start')::integer - 5, '11:30');
  dates date[]; due date; n integer := 0; v_name text; v_phone text; asset_key text; stop_key text;
  stop_keys text[]; work text; detail text; recorded timestamptz; stop_count integer;
  rounds jsonb := '{}'::jsonb; stops jsonb := '{}'::jsonb; visits jsonb := '{}'::jsonb; attempts jsonb := '{}'::jsonb;
  is_wide boolean := NOT (c ? 'assets');
BEGIN
  SELECT vendor.name, COALESCE(vendor.phone, private.demo_v2_phone((p_ctx->>'phoneBase')::integer + 2690))
  INTO v_name, v_phone
  FROM pg_catalog.jsonb_array_elements(p_ctx->'vendors') AS vendor_ref
  JOIN public.vendors AS vendor ON vendor.id = (vendor_ref->>'id')::uuid
  WHERE vendor_ref->>'key' = c->>'vendor';
  INSERT INTO public.amc_contracts (
    society_id, asset_label, vendor_name, vendor_contact, start_date, end_date, cost_paise, payment_terms,
    visit_frequency, predecessor_id, created_by, updated_by, updated_at, client_request_id,
    amc_type, asset_category_id, services_per_year
  ) VALUES (
    soc, c->>'label', v_name, v_phone, start_on, end_on, (c->>'cost')::bigint * 100, c->>'terms',
    c->>'freq', p_predecessor, admin_id, admin_id, saved_at, pg_catalog.gen_random_uuid(),
    c->>'type', p_category, (c->>'spy')::integer
  ) RETURNING id INTO v_contract;
  PERFORM private.demo_v2_audit(soc, admin_id, 'admin', 'amc.contract.save', 'amc_contract', v_contract::text, saved_at,
    pg_catalog.jsonb_build_object('start_date', start_on, 'end_date', end_on, 'predecessor_id', p_predecessor));
  IF NOT (c ? 'spy') THEN
    RETURN pg_catalog.jsonb_build_object('id', v_contract);
  END IF;
  PERFORM private.demo_v2_audit(soc, admin_id, 'admin', 'amc.schedule.save', 'amc_contract', v_contract::text,
    saved_at + interval '3 minutes',
    pg_catalog.jsonb_build_object('amc_type', c->>'type', 'asset_category_id', p_category, 'services_per_year', (c->>'spy')::integer),
    pg_catalog.jsonb_build_object('amc_type', NULL, 'asset_category_id', NULL, 'services_per_year', NULL));

  dates := private.amc_generate_service_dates(start_on + (180 / (c->>'spy')::integer), (c->>'spy')::integer, end_on);
  INSERT INTO public.amc_service_plans (
    society_id, contract_id, revision, first_due_date, services_per_year, notice_days, confirmed_dates, created_by, created_at
  ) VALUES (
    soc, v_contract, 1, dates[1], (c->>'spy')::integer, 7, dates, admin_id, saved_at + interval '6 minutes'
  ) RETURNING id INTO v_plan;
  IF is_wide THEN
    stop_keys := ARRAY['wide'];
  ELSE
    SELECT pg_catalog.array_agg(value ORDER BY ordinality) INTO stop_keys
    FROM pg_catalog.jsonb_array_elements_text(c->'assets') WITH ORDINALITY;
  END IF;
  PERFORM private.demo_v2_audit(soc, admin_id, 'admin', 'amc.service_plan_confirm', 'amc_service_plan', v_plan::text,
    saved_at + interval '6 minutes',
    pg_catalog.jsonb_build_object('contract_id', v_contract, 'dates', pg_catalog.to_jsonb(dates),
      'contract_wide', is_wide, 'asset_count', CASE WHEN is_wide THEN 0 ELSE pg_catalog.cardinality(stop_keys) END));

  FOREACH due IN ARRAY dates LOOP
    n := n + 1;
    INSERT INTO public.amc_service_rounds (society_id, plan_id, contract_id, round_number, due_date)
    VALUES (soc, v_plan, v_contract, n, due) RETURNING id INTO v_round;
    rounds := rounds || pg_catalog.jsonb_build_object(n::text, v_round);
    FOREACH asset_key IN ARRAY stop_keys LOOP
      INSERT INTO public.amc_service_stops (society_id, plan_id, round_id, asset_id, scope_label)
      SELECT soc, v_plan, v_round, (p_assets->>asset_key)::uuid,
        CASE WHEN is_wide THEN c->>'wide' ELSE (SELECT name FROM public.assets WHERE id = (p_assets->>asset_key)::uuid) END
      RETURNING id INTO v_stop;
      stops := stops || pg_catalog.jsonb_build_object(n || ':' || asset_key, v_stop);
    END LOOP;
    IF due <= p_day - 3 AND NOT COALESCE(c->'missed' @> pg_catalog.to_jsonb(n), false) THEN
      recorded := private.demo_v2_maintenance_ts(due + 1, '17:30');
      INSERT INTO public.amc_visits (
        society_id, contract_id, visit_date, summary, technician, created_by, updated_by, updated_at, client_request_id
      ) VALUES (
        soc, v_contract, due + 1, pg_catalog.format('Routine service %s of %s for %s.', n, pg_catalog.cardinality(dates), c->>'label'),
        c->>'tech', admin_id, admin_id, recorded, pg_catalog.gen_random_uuid()
      ) RETURNING id INTO v_visit;
      visits := visits || pg_catalog.jsonb_build_object(n::text, v_visit);
      stop_count := 0;
      FOREACH asset_key IN ARRAY stop_keys LOOP
        stop_key := n || ':' || asset_key;
        work := COALESCE(c->'over'->stop_key->>0, 'completed');
        detail := c->'over'->stop_key->>1;
        INSERT INTO public.amc_service_attempts (
          society_id, contract_id, round_id, stop_id, visit_id, attempt_number, work_state, detail, recorded_by, recorded_at
        ) VALUES (
          soc, v_contract, v_round, (stops->>stop_key)::uuid, v_visit, 1, work, detail, admin_id, recorded
        ) RETURNING id INTO v_attempt;
        attempts := attempts || pg_catalog.jsonb_build_object(stop_key, v_attempt);
        stop_count := stop_count + 1;
        IF work = 'completed' AND due <= p_day - 10 THEN
          INSERT INTO public.amc_service_attempt_events (
            society_id, attempt_id, stop_id, event_kind, created_by, created_at, request_id
          ) VALUES (soc, v_attempt, (stops->>stop_key)::uuid, 'accepted', admin_id, recorded + interval '18 hours', 'demo-seed');
        END IF;
      END LOOP;
      PERFORM private.demo_v2_audit(soc, admin_id, 'admin', 'amc.service_report', 'amc_visit', v_visit::text, recorded,
        pg_catalog.jsonb_build_object('round_id', v_round, 'stop_count', stop_count));
    END IF;
  END LOOP;
  RETURN pg_catalog.jsonb_build_object('id', v_contract, 'plan', v_plan, 'rounds', rounds, 'stops', stops,
    'visits', visits, 'attempts', attempts, 'dates', pg_catalog.to_jsonb(dates));
END
$fn$;

CREATE FUNCTION private.demo_v2_maintenance_gm_assets(p_ctx jsonb, p_day date, p_req jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE
  soc uuid := (p_ctx->>'societyId')::uuid; admin_id uuid := (p_ctx->'admin'->>'userId')::uuid;
  admin_member uuid := (p_ctx->'admin'->>'membershipId')::uuid;
  cats jsonb := '{}'::jsonb; asset_ids jsonb := '{}'::jsonb; cat_name text; v_id uuid; a jsonb; item record;
  lift_old jsonb; lift_cur jsonb; dg jsonb; water jsonb; fire jsonb; pool jsonb;
  v_visit uuid; v_visit2 uuid; v_attempt uuid; v_stop uuid; visit_row public.amc_visits; v_at timestamptz;
  inc1 uuid; inc2 uuid; entry_id uuid; row_json jsonb; hidden text[] := ARRAY['society_id','client_request_id','created_at','created_by','updated_at','updated_by'];
BEGIN
  FOREACH cat_name IN ARRAY ARRAY['Lifts','Power backup','Water and sewage treatment','Fire safety','Pool equipment','Security systems','Pumps'] LOOP
    INSERT INTO public.asset_categories (society_id, name, client_request_id, created_at, created_by, updated_at, updated_by)
    VALUES (soc, cat_name, pg_catalog.gen_random_uuid(), private.demo_v2_at(p_day, 665, '11:00'), admin_id,
      private.demo_v2_at(p_day, 665, '11:00'), admin_id)
    RETURNING id INTO v_id;
    cats := cats || pg_catalog.jsonb_build_object(cat_name, v_id);
    PERFORM private.demo_v2_audit(soc, admin_id, 'admin', 'asset.category.create', 'asset_category', v_id::text,
      private.demo_v2_at(p_day, 665, '11:00'), pg_catalog.jsonb_build_object('name', cat_name));
  END LOOP;

  FOR item IN SELECT key, value FROM pg_catalog.jsonb_each($j${
    "lift_a1":{"cat":"Lifts","name":"Lift A1","loc":"Aster tower, left car","make":"Johnson Lifts","model":"JL Gen2 MRL 8 passenger","serial":"JL-1803-A1","bought":2900,"cost":2350000,"supplier":"Johnson Lifts Pvt Ltd","warranty":-2170},
    "lift_a2":{"cat":"Lifts","name":"Lift A2","loc":"Aster tower, right car","make":"Johnson Lifts","model":"JL Gen2 MRL 8 passenger","serial":"JL-1803-A2","bought":2900,"cost":2350000,"supplier":"Johnson Lifts Pvt Ltd","warranty":-2170,"status":"under_repair","changed":2,"notes":"Switched off after the entrapment on the morning of the breakdown; door lock contact and brake liner on order."},
    "lift_b1":{"cat":"Lifts","name":"Lift B1","loc":"Banyan tower, left car","make":"Johnson Lifts","model":"JL Gen2 MRL 8 passenger","serial":"JL-1804-B1","bought":2880,"cost":2350000,"supplier":"Johnson Lifts Pvt Ltd","warranty":-2150},
    "lift_b2":{"cat":"Lifts","name":"Lift B2","loc":"Banyan tower, right car","make":"Johnson Lifts","model":"JL Gen2 MRL 8 passenger","serial":"JL-1804-B2","bought":2880,"cost":2350000,"supplier":"Johnson Lifts Pvt Ltd","warranty":-2150},
    "lift_c1":{"cat":"Lifts","name":"Lift C1","loc":"Cedar tower, left car","make":"Johnson Lifts","model":"JL Gen2 MRL 8 passenger","serial":"JL-1805-C1","bought":2860,"cost":2350000,"supplier":"Johnson Lifts Pvt Ltd","warranty":-2130},
    "lift_c2":{"cat":"Lifts","name":"Lift C2","loc":"Cedar tower, right car","make":"Johnson Lifts","model":"JL Gen2 MRL 8 passenger","serial":"JL-1805-C2","bought":2860,"cost":2350000,"supplier":"Johnson Lifts Pvt Ltd","warranty":-2130},
    "dg1":{"cat":"Power backup","name":"DG set 1 (250 kVA)","loc":"DG yard, behind Cedar tower","make":"Kirloskar","model":"KG1-250AS","serial":"KOEL-250-77812","bought":2900,"cost":1850000,"supplier":"Kirloskar Oil Engines dealer, Hosur Road","warranty":-2170},
    "dg2":{"cat":"Power backup","name":"DG set 2 (160 kVA)","loc":"DG yard, behind Cedar tower","make":"Cummins","model":"C160 D5","serial":"CPG-160-24518","bought":150,"cost":1420000,"supplier":"PowerPlus DG Services","warranty":580,"made":148},
    "dg2_old":{"cat":"Power backup","name":"Old DG set 2 (125 kVA)","loc":"DG yard, behind Cedar tower","make":"Kirloskar","model":"KG1-125AS","serial":"KOEL-125-60331","bought":2900,"cost":1150000,"supplier":"Kirloskar Oil Engines dealer, Hosur Road","warranty":-2170,"status":"retired","changed":160,"notes":"Replaced by the 160 kVA Cummins set after the radiator and engine failure. Overhaul was not economical."},
    "stp":{"cat":"Water and sewage treatment","name":"Sewage treatment plant (150 KLD)","loc":"Basement B2, under Cedar tower","make":"Ion Exchange","model":"MBBR 150 KLD","bought":2900,"cost":3800000,"supplier":"Ion Exchange (India) Ltd","warranty":-2170},
    "wtp":{"cat":"Water and sewage treatment","name":"Water treatment plant (softener and sand filter)","loc":"Basement B2 pump room","make":"Aquatech","model":"AQ-SF 20","bought":2900,"cost":950000,"supplier":"AquaPure Water Solutions","warranty":-2170},
    "fire_main":{"cat":"Fire safety","name":"Fire hydrant main pump","loc":"Fire pump room, basement B2","make":"Kirloskar","model":"DSM 150/26","bought":2900,"cost":420000,"supplier":"FireSafe Systems","warranty":-2170},
    "fire_jockey":{"cat":"Fire safety","name":"Fire jockey pump","loc":"Fire pump room, basement B2","make":"Grundfos","model":"CR 5-20","bought":2900,"cost":160000,"supplier":"FireSafe Systems","warranty":-2170},
    "fire_diesel":{"cat":"Fire safety","name":"Fire diesel pump","loc":"Fire pump room, basement B2","make":"Kirloskar","model":"DV-4 engine set","bought":2900,"cost":680000,"supplier":"FireSafe Systems","warranty":-2170},
    "pool_pump":{"cat":"Pool equipment","name":"Pool filtration pump","loc":"Pool plant room","make":"Hayward","model":"Super Pump 1.5 HP","serial":"HW-SP15-90215","bought":900,"cost":85000,"supplier":"BlueWave Pool Care","warranty":-170},
    "cctv_nvr":{"cat":"Security systems","name":"CCTV network video recorder (32 channel)","loc":"Security room, main gate","make":"Hikvision","model":"DS-7732NI-K4","serial":"HK-NVR-K4-55102","bought":420,"cost":64000,"supplier":"Vision CCTV Services","warranty":310},
    "borewell_1":{"cat":"Pumps","name":"Borewell pump 1","loc":"Near Aster tower, north side","make":"CRI","model":"7.5 HP submersible","bought":2900,"cost":72000,"supplier":"Sri Venkateshwara Motor Works","warranty":-2170},
    "borewell_2":{"cat":"Pumps","name":"Borewell pump 2","loc":"Near the tennis court","make":"CRI","model":"7.5 HP submersible","bought":1300,"cost":78000,"supplier":"Sri Venkateshwara Motor Works","warranty":-570}
  }$j$::jsonb) LOOP
    asset_ids := asset_ids || pg_catalog.jsonb_build_object(item.key,
      private.demo_v2_maintenance_asset(p_ctx, p_day, (cats->>(item.value->>'cat'))::uuid, item.value));
  END LOOP;

  lift_old := private.demo_v2_maintenance_amc(p_ctx, p_day, $j${"vendor":"lift","label":"Lifts A1 to C2 (6 cars)","start":-600,"end":-236,
    "cost":228000,"terms":"Quarterly in advance","freq":"Monthly preventive visit","type":"comprehensive"}$j$::jsonb,
    asset_ids, (cats->>'Lifts')::uuid, NULL);
  FOR item IN SELECT * FROM (VALUES (-540, 'Monthly preventive check. Ropes lubricated, door tracks cleaned on all six cars.'),
    (-300, 'Monthly preventive check. Lift B2 levelling adjusted at the ground floor after the jerk complaint.')) AS v(day_offset, summary)
  LOOP
    INSERT INTO public.amc_visits (society_id, contract_id, visit_date, summary, technician, created_by, updated_by, updated_at, client_request_id)
    VALUES (soc, (lift_old->>'id')::uuid, p_day + item.day_offset, item.summary, 'Venkatesh R', admin_id, admin_id,
      private.demo_v2_maintenance_ts(p_day + item.day_offset, '18:00'), pg_catalog.gen_random_uuid())
    RETURNING id INTO v_visit;
    PERFORM private.demo_v2_audit(soc, admin_id, 'admin', 'amc.visit.save', 'amc_visit', v_visit::text,
      private.demo_v2_maintenance_ts(p_day + item.day_offset, '18:00'),
      pg_catalog.jsonb_build_object('visit_date', p_day + item.day_offset, 'summary', item.summary, 'technician', 'Venkatesh R'));
  END LOOP;

  lift_cur := private.demo_v2_maintenance_amc(p_ctx, p_day, $j${"vendor":"lift","label":"Lifts A1 to C2 (6 cars)","start":-235,"end":129,
    "cost":252000,"terms":"Quarterly in advance, GST extra","freq":"Quarterly major service plus monthly checks","spy":4,"type":"comprehensive",
    "tech":"Venkatesh R","assets":["lift_a1","lift_a2","lift_b1","lift_b2","lift_c1","lift_c2"],
    "over":{"2:lift_a2":["partial","Door lock contact cleaned; brake liner replacement deferred to the next visit."],
            "3:lift_a2":["partial","Brake liner wear is close to the limit; replacement quoted, parts awaited."]}}$j$::jsonb,
    asset_ids, (cats->>'Lifts')::uuid, (lift_old->>'id')::uuid);
  dg := private.demo_v2_maintenance_amc(p_ctx, p_day, $j${"vendor":"dg","label":"DG sets 1 and 2","start":-300,"end":65,
    "cost":96000,"terms":"Half-yearly in advance","freq":"Quarterly service","spy":4,"type":"non_comprehensive",
    "tech":"Sathish K","assets":["dg1","dg2"],"missed":[3]}$j$::jsonb, asset_ids, (cats->>'Power backup')::uuid, NULL);
  water := private.demo_v2_maintenance_amc(p_ctx, p_day, $j${"vendor":"water","label":"STP and WTP operation","start":-150,"end":215,
    "cost":540000,"terms":"Monthly after service","freq":"Monthly service visit","spy":12,"type":"non_comprehensive",
    "tech":"Anil Kumar","wide":"STP and WTP full service",
    "over":{"5:wide":["partial","Sludge removal pending; the desludging tanker was not available."]}}$j$::jsonb,
    asset_ids, (cats->>'Water and sewage treatment')::uuid, NULL);
  fire := private.demo_v2_maintenance_amc(p_ctx, p_day, $j${"vendor":"fire","label":"Fire pumps and hydrant system","start":-400,"end":-35,
    "cost":84000,"terms":"Annual in advance","freq":"Half-yearly service","spy":2,"type":"non_comprehensive",
    "tech":"Mahesh P","assets":["fire_main","fire_jockey","fire_diesel"]}$j$::jsonb, asset_ids, (cats->>'Fire safety')::uuid, NULL);
  pool := private.demo_v2_maintenance_amc(p_ctx, p_day, $j${"vendor":"pool","label":"Swimming pool filtration","start":-100,"end":265,
    "cost":66000,"terms":"Quarterly in advance","freq":"Monthly service","spy":12,"type":"non_comprehensive",
    "tech":"Joseph M","assets":["pool_pump"]}$j$::jsonb, asset_ids, (cats->>'Pool equipment')::uuid, NULL);

  UPDATE public.assets SET amc_contract_id = CASE
      WHEN id IN (SELECT (asset_ids->>k)::uuid FROM pg_catalog.unnest(ARRAY['lift_a1','lift_a2','lift_b1','lift_b2','lift_c1','lift_c2']) AS k) THEN (lift_cur->>'id')::uuid
      WHEN id IN ((asset_ids->>'dg1')::uuid, (asset_ids->>'dg2')::uuid) THEN (dg->>'id')::uuid
      WHEN id IN ((asset_ids->>'stp')::uuid, (asset_ids->>'wtp')::uuid) THEN (water->>'id')::uuid
      WHEN id IN ((asset_ids->>'fire_main')::uuid, (asset_ids->>'fire_jockey')::uuid, (asset_ids->>'fire_diesel')::uuid) THEN (fire->>'id')::uuid
      WHEN id = (asset_ids->>'pool_pump')::uuid THEN (pool->>'id')::uuid
    END
  WHERE society_id = soc AND status <> 'retired';

  -- Lift A2 partial service in round 2: disputed, then a follow-up assigned to the estate manager.
  v_attempt := (lift_cur->'attempts'->>'2:lift_a2')::uuid;
  v_stop := (lift_cur->'stops'->>'2:lift_a2')::uuid;
  SELECT recorded_at INTO v_at FROM public.amc_service_attempts WHERE id = v_attempt;
  INSERT INTO public.amc_service_attempt_events (society_id, attempt_id, stop_id, event_kind, reason, responsible_membership_id, follow_up_on, created_by, created_at, request_id)
  VALUES
    (soc, v_attempt, v_stop, 'disputed', 'Brake liner was not replaced as promised in the service report.', admin_member,
      (v_at AT TIME ZONE 'Asia/Kolkata')::date + 7, admin_id, v_at + interval '20 hours', 'demo-seed'),
    (soc, v_attempt, v_stop, 'followup_assigned', 'Sri Sai to fit the brake liner on the next routine visit.', admin_member,
      (v_at AT TIME ZONE 'Asia/Kolkata')::date + 14, admin_id, v_at + interval '2 days', 'demo-seed');

  -- Lift B1 in round 3: report corrected (visit revision), first attempt invalidated, second attempt recorded.
  v_visit := (lift_cur->'visits'->>'3')::uuid;
  v_attempt := (lift_cur->'attempts'->>'3:lift_b1')::uuid;
  v_stop := (lift_cur->'stops'->>'3:lift_b1')::uuid;
  SELECT * INTO visit_row FROM public.amc_visits WHERE id = v_visit;
  v_at := visit_row.updated_at + interval '1 day';
  INSERT INTO public.amc_visit_revisions (society_id, visit_id, revision, visit_date, summary, technician, replaced_at, replaced_by, reason)
  VALUES (soc, v_visit, 1, visit_row.visit_date, visit_row.summary, visit_row.technician, v_at, admin_id, 'Material report correction');
  UPDATE public.amc_visits
  SET summary = visit_row.summary || ' Lift B1 rope tension check was not done; redone on a separate visit.', updated_at = v_at
  WHERE id = v_visit;
  PERFORM private.demo_v2_audit(soc, admin_id, 'admin', 'amc.visit.save', 'amc_visit', v_visit::text, v_at,
    pg_catalog.jsonb_build_object('visit_date', visit_row.visit_date,
      'summary', visit_row.summary || ' Lift B1 rope tension check was not done; redone on a separate visit.',
      'technician', visit_row.technician),
    pg_catalog.jsonb_build_object('visit_date', visit_row.visit_date, 'summary', visit_row.summary, 'technician', visit_row.technician));
  INSERT INTO public.amc_service_attempt_events (society_id, attempt_id, stop_id, event_kind, reason, created_by, created_at, request_id)
  VALUES (soc, v_attempt, v_stop, 'invalidated', 'Material report correction', admin_id, v_at, 'demo-seed');
  INSERT INTO public.amc_visits (society_id, contract_id, visit_date, summary, technician, created_by, updated_by, updated_at, client_request_id)
  VALUES (soc, (lift_cur->>'id')::uuid, visit_row.visit_date + 3, 'Lift B1 rope tension check and brake test, redone after the report correction.',
    'Venkatesh R', admin_id, admin_id, private.demo_v2_maintenance_ts(visit_row.visit_date + 3, '16:00'), pg_catalog.gen_random_uuid())
  RETURNING id INTO v_visit2;
  INSERT INTO public.amc_service_attempts (society_id, contract_id, round_id, stop_id, visit_id, attempt_number, work_state, detail, recorded_by, recorded_at)
  VALUES (soc, (lift_cur->>'id')::uuid, (lift_cur->'rounds'->>'3')::uuid, v_stop, v_visit2, 2, 'completed',
    'Rope tension within limits; brake test passed.', admin_id, private.demo_v2_maintenance_ts(visit_row.visit_date + 3, '16:00'));
  PERFORM private.demo_v2_audit(soc, admin_id, 'admin', 'amc.service_report', 'amc_visit', v_visit2::text,
    private.demo_v2_maintenance_ts(visit_row.visit_date + 3, '16:00'),
    pg_catalog.jsonb_build_object('round_id', lift_cur->'rounds'->>'3', 'stop_count', 1));

  -- Lift requests linked to the AMC contract that covered them.
  INSERT INTO public.amc_request_links (society_id, request_id, contract_id) VALUES
    (soc, (p_req->>'lift_a2')::uuid, (lift_cur->>'id')::uuid),
    (soc, (p_req->>'lift_b1_doors')::uuid, (lift_cur->>'id')::uuid),
    (soc, (p_req->>'lift_b2_jerk')::uuid, (lift_old->>'id')::uuid);
  PERFORM private.demo_v2_audit(soc, admin_id, 'admin', 'amc.request.link', 'service_request', p_req->>'lift_a2',
    private.demo_v2_at(p_day, 2, '09:00'), pg_catalog.jsonb_build_object('contract_id', lift_cur->>'id'));
  PERFORM private.demo_v2_audit(soc, admin_id, 'admin', 'amc.request.link', 'service_request', p_req->>'lift_b1_doors',
    private.demo_v2_at(p_day, 2, '10:30'), pg_catalog.jsonb_build_object('contract_id', lift_cur->>'id'));
  PERFORM private.demo_v2_audit(soc, admin_id, 'admin', 'amc.request.link', 'service_request', p_req->>'lift_b2_jerk',
    private.demo_v2_at(p_day, 379, '10:00'), pg_catalog.jsonb_build_object('contract_id', lift_old->>'id'));

  -- Maintenance log.
  FOR item IN SELECT * FROM (VALUES
    ('borewell_1', 210, 'Motor rewound after the winding burnt out.', 18500, 'Sri Venkateshwara Motor Works', false),
    ('borewell_1', 210, 'Motor rewound after the winding burnt out.', 18500, 'Sri Venkateshwara Motor Works', true),
    ('stp', 95, 'Blower belt and two diffuser membranes replaced.', 12400, 'AquaPure Water Solutions', false),
    ('cctv_nvr', 60, 'Hard disk replaced with a 4 TB surveillance drive; 30 days of recording restored.', 9800, 'Vision CCTV Services', false),
    ('dg2', 39, 'Starter battery replaced under warranty.', 0, 'PowerPlus DG Services', false),
    ('pool_pump', 45, 'Mechanical seal replaced to stop the shaft leak.', 3200, 'BlueWave Pool Care', false),
    ('lift_b2', 300, 'Levelling sensor adjusted at the ground floor.', NULL, 'Sri Sai Lift Services', false)
  ) AS v(asset_key, days_ago, description, cost_rupees, done_by, removed) LOOP
    v_at := private.demo_v2_at(p_day, item.days_ago, '16:20');
    INSERT INTO public.asset_maintenance_entries (
      society_id, asset_id, performed_on, description, cost_paise, done_by, removed_at, removed_by, client_request_id, created_at, created_by
    ) VALUES (
      soc, (asset_ids->>item.asset_key)::uuid, p_day - item.days_ago, item.description, item.cost_rupees::bigint * 100, item.done_by,
      CASE WHEN item.removed THEN v_at + interval '1 day' END, CASE WHEN item.removed THEN admin_id END,
      pg_catalog.gen_random_uuid(), v_at + CASE WHEN item.removed THEN interval '5 minutes' ELSE interval '0' END, admin_id
    ) RETURNING id INTO v_id;
    IF item.asset_key = 'dg2' THEN entry_id := v_id; END IF;
    PERFORM private.demo_v2_audit(soc, admin_id, 'admin', 'asset.maintenance.add', 'asset_maintenance_entry', v_id::text, v_at,
      pg_catalog.jsonb_build_object('asset_id', asset_ids->>item.asset_key, 'performed_on', p_day - item.days_ago,
        'cost_paise', item.cost_rupees::bigint * 100));
    IF item.removed THEN
      PERFORM private.demo_v2_audit(soc, admin_id, 'admin', 'asset.maintenance.remove', 'asset_maintenance_entry', v_id::text,
        v_at + interval '1 day', NULL,
        pg_catalog.jsonb_build_object('asset_id', asset_ids->>item.asset_key, 'performed_on', p_day - item.days_ago,
          'description', item.description, 'cost_paise', item.cost_rupees::bigint * 100, 'done_by', item.done_by),
        'Duplicate entry');
    END IF;
  END LOOP;

  -- Breakdown history.
  INSERT INTO public.asset_incidents (society_id, asset_id, defect, started_at, restored_at, visit_kind, created_by, created_at, client_request_id, restored_by)
  VALUES (soc, (asset_ids->>'lift_a2')::uuid, 'Lift A2 stopped at the 7th floor with the doors open; door sensor fault.',
    private.demo_v2_at(p_day, 60, '18:40'), private.demo_v2_at(p_day, 59, '13:10'), 'defect', admin_id,
    private.demo_v2_at(p_day, 60, '18:55'), pg_catalog.gen_random_uuid(), admin_id)
  RETURNING id INTO inc1;
  INSERT INTO public.asset_incidents (society_id, asset_id, defect, started_at, revisit_of_id, visit_kind, created_by, created_at, client_request_id)
  VALUES (soc, (asset_ids->>'lift_a2')::uuid, 'Lift A2 stopped between the 4th and 5th floor with two people inside; brake liner and door lock contact faulty.',
    private.demo_v2_at(p_day, 2, '08:10'), inc1, 'repeat', admin_id, private.demo_v2_at(p_day, 2, '08:40'), pg_catalog.gen_random_uuid())
  RETURNING id INTO inc2;
  PERFORM private.demo_v2_audit(soc, admin_id, 'admin', 'asset.incident_record', 'asset_incident', inc1::text, private.demo_v2_at(p_day, 60, '18:55'),
    pg_catalog.jsonb_build_object('asset_id', asset_ids->>'lift_a2', 'visit_kind', 'defect', 'revisit_of_id', NULL, 'maintenance_entry_id', NULL));
  PERFORM private.demo_v2_audit(soc, admin_id, 'admin', 'asset.incident_restore', 'asset_incident', inc1::text, private.demo_v2_at(p_day, 59, '13:10'),
    pg_catalog.jsonb_build_object('restored_at', private.demo_v2_at(p_day, 59, '13:10')));
  PERFORM private.demo_v2_audit(soc, admin_id, 'admin', 'asset.incident_record', 'asset_incident', inc2::text, private.demo_v2_at(p_day, 2, '08:40'),
    pg_catalog.jsonb_build_object('asset_id', asset_ids->>'lift_a2', 'visit_kind', 'repeat', 'revisit_of_id', inc1, 'maintenance_entry_id', NULL));

  INSERT INTO public.asset_incidents (society_id, asset_id, defect, started_at, restored_at, visit_kind, maintenance_entry_id, created_by, created_at, client_request_id, restored_by)
  VALUES (soc, (asset_ids->>'dg2')::uuid, 'DG set 2 did not start on auto mode during the evening power cut.',
    private.demo_v2_at(p_day, 40, '19:05'), private.demo_v2_at(p_day, 39, '16:30'), 'defect', entry_id, admin_id,
    private.demo_v2_at(p_day, 40, '19:20'), pg_catalog.gen_random_uuid(), admin_id)
  RETURNING id INTO inc1;
  INSERT INTO public.asset_incidents (society_id, asset_id, defect, started_at, restored_at, revisit_of_id, visit_kind, created_by, created_at, client_request_id, restored_by)
  VALUES (soc, (asset_ids->>'dg2')::uuid, 'DG set 2 auto start failed again; PowerPlus called back under warranty.',
    private.demo_v2_at(p_day, 10, '07:15'), private.demo_v2_at(p_day, 9, '12:00'), inc1, 'warranty_revisit', admin_id,
    private.demo_v2_at(p_day, 10, '07:30'), pg_catalog.gen_random_uuid(), admin_id)
  RETURNING id INTO inc2;
  PERFORM private.demo_v2_audit(soc, admin_id, 'admin', 'asset.incident_record', 'asset_incident', inc1::text, private.demo_v2_at(p_day, 40, '19:20'),
    pg_catalog.jsonb_build_object('asset_id', asset_ids->>'dg2', 'visit_kind', 'defect', 'revisit_of_id', NULL, 'maintenance_entry_id', entry_id));
  PERFORM private.demo_v2_audit(soc, admin_id, 'admin', 'asset.incident_restore', 'asset_incident', inc1::text, private.demo_v2_at(p_day, 39, '16:30'),
    pg_catalog.jsonb_build_object('restored_at', private.demo_v2_at(p_day, 39, '16:30')));
  PERFORM private.demo_v2_audit(soc, admin_id, 'admin', 'asset.incident_record', 'asset_incident', inc2::text, private.demo_v2_at(p_day, 10, '07:30'),
    pg_catalog.jsonb_build_object('asset_id', asset_ids->>'dg2', 'visit_kind', 'warranty_revisit', 'revisit_of_id', inc1, 'maintenance_entry_id', NULL));
  PERFORM private.demo_v2_audit(soc, admin_id, 'admin', 'asset.incident_restore', 'asset_incident', inc2::text, private.demo_v2_at(p_day, 9, '12:00'),
    pg_catalog.jsonb_build_object('restored_at', private.demo_v2_at(p_day, 9, '12:00')));

  INSERT INTO public.asset_incidents (society_id, asset_id, defect, started_at, restored_at, visit_kind, replacement_estimate_paise, replacement_estimate_on, created_by, created_at, client_request_id, restored_by)
  VALUES (soc, (asset_ids->>'dg2_old')::uuid, 'Radiator leak and low compression on the old 125 kVA set; overhaul quoted higher than half the cost of a new set.',
    private.demo_v2_at(p_day, 200, '14:00'), private.demo_v2_at(p_day, 160, '11:00'), 'defect', 142000000, p_day - 195, admin_id,
    private.demo_v2_at(p_day, 200, '14:30'), pg_catalog.gen_random_uuid(), admin_id)
  RETURNING id INTO inc1;
  PERFORM private.demo_v2_audit(soc, admin_id, 'admin', 'asset.incident_record', 'asset_incident', inc1::text, private.demo_v2_at(p_day, 200, '14:30'),
    pg_catalog.jsonb_build_object('asset_id', asset_ids->>'dg2_old', 'visit_kind', 'defect', 'revisit_of_id', NULL, 'maintenance_entry_id', NULL));
  PERFORM private.demo_v2_audit(soc, admin_id, 'admin', 'asset.incident_restore', 'asset_incident', inc1::text, private.demo_v2_at(p_day, 160, '11:00'),
    pg_catalog.jsonb_build_object('restored_at', private.demo_v2_at(p_day, 160, '11:00')));

  -- Register audits from the final rows; status changes get a separate update entry.
  FOR item IN SELECT * FROM public.assets WHERE society_id = soc ORDER BY created_at, name LOOP
    row_json := pg_catalog.to_jsonb(item) - hidden;
    IF item.version > 1 THEN
      PERFORM private.demo_v2_audit(soc, admin_id, 'admin', 'asset.create', 'asset', item.id::text, item.created_at,
        row_json || pg_catalog.jsonb_build_object('status', 'active', 'version', 1, 'notes', NULL));
      PERFORM private.demo_v2_audit(soc, admin_id, 'admin', 'asset.update', 'asset', item.id::text, item.updated_at,
        row_json, row_json || pg_catalog.jsonb_build_object('status', 'active', 'version', 1, 'notes', NULL));
    ELSE
      PERFORM private.demo_v2_audit(soc, admin_id, 'admin', 'asset.create', 'asset', item.id::text, item.created_at, row_json);
    END IF;
  END LOOP;

  RETURN pg_catalog.jsonb_build_object('assets', asset_ids, 'lift_a2_stop', lift_cur->'stops'->'3:lift_a2',
    'lift_a2_attempt', lift_cur->'attempts'->'3:lift_a2');
END
$fn$;

CREATE FUNCTION private.demo_v2_maintenance_rev(
  p_soc uuid, p_repair uuid, p_type text, p_actor uuid, p_at timestamptz, p_rev integer,
  p_note text DEFAULT NULL, p_data jsonb DEFAULT '{}'::jsonb, p_request uuid DEFAULT NULL
)
RETURNS uuid LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $fn$
  INSERT INTO public.repair_events (society_id, repair_id, request_id, event_type, actor_id, effective_revision, note, data, created_at, client_request_id)
  VALUES (p_soc, p_repair, p_request, p_type, p_actor, p_rev, p_note, COALESCE(p_data, '{}'::jsonb), p_at, pg_catalog.gen_random_uuid())
  RETURNING id
$fn$;

-- Repair header, report link, triage event and original participants for a private unit repair.
CREATE FUNCTION private.demo_v2_maintenance_repair_start(
  p_ctx jsonb, p_request uuid, p_responsibility text, p_state text, p_version integer, p_estimate_revision integer,
  p_triaged_at timestamptz, p_updated_at timestamptz, p_note text, p_end jsonb DEFAULT NULL
)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE
  soc uuid := (p_ctx->>'societyId')::uuid; admin_id uuid := (p_ctx->'admin'->>'userId')::uuid;
  v_repair uuid; v_event uuid; request_row public.service_requests;
BEGIN
  SELECT * INTO request_row FROM public.service_requests WHERE id = p_request;
  INSERT INTO public.request_repairs (
    society_id, primary_request_id, responsibility, state, version, current_estimate_revision,
    warranty_terms, warranty_end_date, outcome, ended_reason, ended_at,
    created_at, created_by, updated_at, updated_by, client_request_id
  ) VALUES (
    soc, p_request, p_responsibility, p_state, p_version, p_estimate_revision,
    p_end->>'terms', (p_end->>'warranty_end')::date, p_end->>'outcome', p_end->>'reason', (p_end->>'at')::timestamptz,
    p_triaged_at, admin_id, p_updated_at, admin_id, pg_catalog.gen_random_uuid()
  ) RETURNING id INTO v_repair;
  INSERT INTO public.repair_report_links (society_id, repair_id, request_id, audience, linked_at, linked_by, client_request_id)
  VALUES (soc, v_repair, p_request,
    CASE WHEN request_row.location_type = 'unit' AND p_responsibility = 'private' THEN 'private' ELSE 'common' END,
    p_triaged_at, admin_id, pg_catalog.gen_random_uuid());
  v_event := private.demo_v2_maintenance_rev(soc, v_repair, 'triaged', admin_id, p_triaged_at, 1, p_note,
    pg_catalog.jsonb_build_object('responsibility', p_responsibility, 'request_location', request_row.location_type,
      'expected_request_version', 1), p_request);
  IF request_row.location_type = 'unit' AND p_responsibility = 'private' THEN
    INSERT INTO public.repair_participants (society_id, repair_id, occupancy_id, membership_id, kind, first_visible_event_id)
    SELECT soc, v_repair, occupant.id, occupant.membership_id, 'original', v_event
    FROM public.unit_occupants AS occupant
    WHERE occupant.society_id = soc AND occupant.unit_id = request_row.unit_id AND occupant.status = 'active'
      AND occupant.membership_id IS NOT NULL;
  END IF;
  RETURN v_repair;
END
$fn$;

CREATE FUNCTION private.demo_v2_maintenance_gm_repairs(p_ctx jsonb, p_day date, p_req jsonb, p_amc jsonb)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE
  soc uuid := (p_ctx->>'societyId')::uuid; admin_id uuid := (p_ctx->'admin'->>'userId')::uuid;
  t0 timestamptz; r uuid; e1 uuid; e2 uuid; s1 uuid; s2 uuid; s3 uuid; a1 uuid; a2 uuid; a3 uuid; a4 uuid;
  v1 uuid; v2 uuid; v3 uuid; v4 uuid; v5 uuid; f1 uuid;
  deepa uuid := private.demo_v2_maintenance_uid(p_ctx, 'C-801');
  owner_part uuid; family_part uuid; owner_occ uuid; tenant uuid := private.demo_v2_maintenance_uid(p_ctx, 'A-1003');
  closed_at timestamptz; stages jsonb; participants integer;
BEGIN
  ---------------------------------------------------------------- C-801 bedroom seepage: closed, private, three stages.
  SELECT created_at INTO t0 FROM public.service_requests WHERE id = (p_req->>'c801_seepage')::uuid;
  closed_at := t0 + interval '450 hours';
  r := private.demo_v2_maintenance_repair_start(p_ctx, (p_req->>'c801_seepage')::uuid, 'private', 'closed', 25, 2,
    t0 + interval '30 hours', t0 + interval '600 hours',
    'Seepage traced to the bathroom wall joint inside C-801; the repair is payable by the flat.',
    pg_catalog.jsonb_build_object('terms', 'One year warranty on the waterproofing work by Om Sai Painting and Waterproofing.',
      'warranty_end', (closed_at AT TIME ZONE 'Asia/Kolkata')::date + 365, 'outcome', 'closed',
      'reason', 'All promised repair checks passed.', 'at', closed_at));
  SELECT id, occupancy_id INTO owner_part, owner_occ FROM public.repair_participants
  WHERE repair_id = r AND membership_id = private.demo_v2_maintenance_mid(p_ctx, 'C-801');
  SELECT id INTO family_part FROM public.repair_participants
  WHERE repair_id = r AND membership_id = private.demo_v2_maintenance_mid(p_ctx, 'C-801:f');
  UPDATE public.repair_participants SET family_permission = true, permission_granted_by = deepa,
    permission_updated_at = t0 + interval '100 hours'
  WHERE id = family_part;

  INSERT INTO public.repair_estimates (society_id, repair_id, revision, payer, scope, labour_paise, material_ceiling_paise, total_paise, state, proposed_at, proposed_by, client_request_id)
  VALUES (soc, r, 1, 'private', 'Chip off the wet plaster, apply crystalline waterproofing on the bathroom side, re-plaster and paint the bedroom wall.',
    1800000, 1200000, 3000000, 'superseded', t0 + interval '50 hours', admin_id, pg_catalog.gen_random_uuid()) RETURNING id INTO e1;
  INSERT INTO public.repair_estimates (society_id, repair_id, revision, payer, scope, labour_paise, material_ceiling_paise, total_paise, state, proposed_at, proposed_by, client_request_id)
  VALUES (soc, r, 2, 'private', 'Same scope with a lower material ceiling after the owner supplied the paint.',
    1600000, 1050000, 2650000, 'accepted', t0 + interval '96 hours', admin_id, pg_catalog.gen_random_uuid()) RETURNING id INTO e2;
  INSERT INTO public.repair_estimate_answers (society_id, estimate_id, participant_id, occupancy_id, decision, adult_declaration, family_permission_snapshot, answered_at, answered_by, client_request_id)
  VALUES (soc, e2, owner_part, owner_occ, 'accepted', true, true, t0 + interval '110 hours', deepa, pg_catalog.gen_random_uuid());

  INSERT INTO public.repair_stages (society_id, repair_id, ordinal, title, checkpoint_required, final_required, state, promised, created_at)
  VALUES (soc, r, 1, 'Chip off the damp plaster and let the wall dry', true, false, 'passed', true, t0 + interval '120 hours') RETURNING id INTO s1;
  INSERT INTO public.repair_stages (society_id, repair_id, ordinal, title, checkpoint_required, final_required, state, promised, created_at)
  VALUES (soc, r, 2, 'Apply crystalline waterproofing on the bathroom side', true, false, 'passed', true, t0 + interval '120 hours') RETURNING id INTO s2;
  INSERT INTO public.repair_stages (society_id, repair_id, ordinal, title, checkpoint_required, final_required, state, promised, created_at)
  VALUES (soc, r, 3, 'Re-plaster and paint the bedroom wall', true, true, 'passed', true, t0 + interval '120 hours') RETURNING id INTO s3;
  stages := pg_catalog.jsonb_build_array(
    pg_catalog.jsonb_build_object('title', 'Chip off the damp plaster and let the wall dry', 'checkpoint_required', true, 'final_required', false),
    pg_catalog.jsonb_build_object('title', 'Apply crystalline waterproofing on the bathroom side', 'checkpoint_required', true, 'final_required', false),
    pg_catalog.jsonb_build_object('title', 'Re-plaster and paint the bedroom wall', 'checkpoint_required', true, 'final_required', true));

  INSERT INTO public.repair_visits (society_id, repair_id, stage_id, proposed_from, proposed_to, state, attempt_number, proposed_by, cancelled_at, cancellation_reason, client_request_id)
  VALUES (soc, r, s1, t0 + interval '145 hours', t0 + interval '148 hours', 'cancelled', 1, admin_id, t0 + interval '128 hours',
    'Owner travelling that day; asked to move the visit.', pg_catalog.gen_random_uuid()) RETURNING id INTO v1;
  INSERT INTO public.repair_visits (society_id, repair_id, stage_id, proposed_from, proposed_to, state, attempt_number, proposed_by, client_request_id)
  VALUES (soc, r, s1, t0 + interval '150 hours', t0 + interval '154 hours', 'completed', 1, admin_id, pg_catalog.gen_random_uuid()) RETURNING id INTO v2;
  INSERT INTO public.repair_visits (society_id, repair_id, stage_id, proposed_from, proposed_to, state, attempt_number, proposed_by, client_request_id)
  VALUES (soc, r, s2, t0 + interval '220 hours', t0 + interval '224 hours', 'completed', 1, admin_id, pg_catalog.gen_random_uuid()) RETURNING id INTO v3;
  INSERT INTO public.repair_visits (society_id, repair_id, stage_id, proposed_from, proposed_to, state, attempt_number, proposed_by, client_request_id)
  VALUES (soc, r, s2, t0 + interval '310 hours', t0 + interval '314 hours', 'completed', 2, admin_id, pg_catalog.gen_random_uuid()) RETURNING id INTO v4;
  INSERT INTO public.repair_visits (society_id, repair_id, stage_id, proposed_from, proposed_to, state, attempt_number, proposed_by, client_request_id)
  VALUES (soc, r, s3, t0 + interval '390 hours', t0 + interval '395 hours', 'completed', 1, admin_id, pg_catalog.gen_random_uuid()) RETURNING id INTO v5;

  INSERT INTO public.repair_stage_attempts (society_id, repair_id, stage_id, attempt_number, submitted_by, submitted_at, work_note, evidence_reference, check_state, client_request_id)
  VALUES (soc, r, s1, 1, admin_id, t0 + interval '170 hours', 'Old plaster removed up to 1.2 m height; wall left to dry for three days.', 'Photos on the request thread', 'pass', pg_catalog.gen_random_uuid()) RETURNING id INTO a1;
  INSERT INTO public.repair_stage_attempts (society_id, repair_id, stage_id, attempt_number, submitted_by, submitted_at, work_note, check_state, client_request_id)
  VALUES (soc, r, s2, 1, admin_id, t0 + interval '260 hours', 'Two coats of crystalline waterproofing applied on the bathroom wall joint.', 'fail', pg_catalog.gen_random_uuid()) RETURNING id INTO a2;
  INSERT INTO public.repair_stage_attempts (society_id, repair_id, stage_id, attempt_number, submitted_by, submitted_at, work_note, check_state, client_request_id)
  VALUES (soc, r, s2, 2, admin_id, t0 + interval '330 hours', 'Skirting joint opened and sealed again; third coat applied along the floor line.', 'pass', pg_catalog.gen_random_uuid()) RETURNING id INTO a3;
  INSERT INTO public.repair_stage_attempts (society_id, repair_id, stage_id, attempt_number, submitted_by, submitted_at, work_note, evidence_reference, check_state, client_request_id)
  VALUES (soc, r, s3, 1, admin_id, t0 + interval '420 hours', 'Wall re-plastered, primed and painted to match the room.', 'Before and after photos on the request thread', 'pass', pg_catalog.gen_random_uuid()) RETURNING id INTO a4;
  INSERT INTO public.repair_stage_checks (society_id, repair_id, stage_id, attempt_id, result, defects, verifier_id, verifier_kind, checked_at, client_request_id) VALUES
    (soc, r, s1, a1, 'pass', NULL, deepa, 'participant', t0 + interval '190 hours', pg_catalog.gen_random_uuid()),
    (soc, r, s2, a2, 'fail', 'Damp patch is still visible near the skirting after two days.', deepa, 'participant', t0 + interval '280 hours', pg_catalog.gen_random_uuid()),
    (soc, r, s2, a3, 'pass', NULL, deepa, 'participant', t0 + interval '360 hours', pg_catalog.gen_random_uuid()),
    (soc, r, s3, a4, 'pass', NULL, deepa, 'participant', closed_at, pg_catalog.gen_random_uuid());

  INSERT INTO public.repair_cost_evidence (society_id, repair_id, kind, description, amount_paise, evidence_reference, effective_date, recorded_at, recorded_by, client_request_id) VALUES
    (soc, r, 'labour', 'Om Sai crew labour for four working visits.', 1600000, 'Om Sai invoice OSPW/26/118',
      (closed_at AT TIME ZONE 'Asia/Kolkata')::date, closed_at + interval '5 hours', admin_id, pg_catalog.gen_random_uuid()),
    (soc, r, 'contractor_parts', 'Crystalline waterproofing compound, wall putty and primer.', 985000, 'Om Sai invoice OSPW/26/118',
      (closed_at AT TIME ZONE 'Asia/Kolkata')::date, closed_at + interval '5 hours', admin_id, pg_catalog.gen_random_uuid());
  INSERT INTO public.repair_warranty_followups (society_id, repair_id, title, description, due_on, state, created_at, created_by, client_request_id)
  VALUES (soc, r, 'Monsoon check of the bedroom wall', 'Inspect the repaired wall after the first heavy rains and confirm it is still dry.',
    (closed_at AT TIME ZONE 'Asia/Kolkata')::date + 180, 'open', t0 + interval '600 hours', admin_id, pg_catalog.gen_random_uuid())
  RETURNING id INTO f1;

  PERFORM private.demo_v2_maintenance_rev(soc, r, 'estimate_created', admin_id, t0 + interval '50 hours', 2, NULL,
    pg_catalog.jsonb_build_object('estimate_id', e1, 'revision', 1, 'expected_version', 1, 'total_paise', 3000000, 'payer', 'private'));
  PERFORM private.demo_v2_maintenance_rev(soc, r, 'estimate_created', admin_id, t0 + interval '96 hours', 3, NULL,
    pg_catalog.jsonb_build_object('estimate_id', e2, 'revision', 2, 'expected_version', 2, 'total_paise', 2650000, 'payer', 'private'));
  PERFORM private.demo_v2_maintenance_rev(soc, r, 'family_permission_changed', deepa, t0 + interval '100 hours', 4, NULL,
    pg_catalog.jsonb_build_object('participant_id', family_part, 'active', true));
  PERFORM private.demo_v2_maintenance_rev(soc, r, 'estimate_answered', deepa, t0 + interval '110 hours', 5, NULL,
    pg_catalog.jsonb_build_object('estimate_id', e2, 'decision', 'accepted'));
  PERFORM private.demo_v2_maintenance_rev(soc, r, 'stages_planned', admin_id, t0 + interval '120 hours', 6, NULL,
    pg_catalog.jsonb_build_object('stage_ids', pg_catalog.jsonb_build_array(s1, s2, s3), 'stages', stages, 'expected_version', 5));
  PERFORM private.demo_v2_maintenance_rev(soc, r, 'visit_proposed', admin_id, t0 + interval '125 hours', 7, NULL,
    pg_catalog.jsonb_build_object('visit_id', v1, 'from', t0 + interval '145 hours', 'to', t0 + interval '148 hours'));
  PERFORM private.demo_v2_maintenance_rev(soc, r, 'visit_cancelled', deepa, t0 + interval '128 hours', 8,
    'Owner travelling that day; asked to move the visit.', pg_catalog.jsonb_build_object('visit_id', v1));
  PERFORM private.demo_v2_maintenance_rev(soc, r, 'visit_proposed', admin_id, t0 + interval '130 hours', 9, NULL,
    pg_catalog.jsonb_build_object('visit_id', v2, 'from', t0 + interval '150 hours', 'to', t0 + interval '154 hours'));
  PERFORM private.demo_v2_maintenance_rev(soc, r, 'visit_confirmed', deepa, t0 + interval '132 hours', 10, NULL,
    pg_catalog.jsonb_build_object('visit_id', v2));
  PERFORM private.demo_v2_maintenance_rev(soc, r, 'stage_submitted', admin_id, t0 + interval '170 hours', 11, NULL,
    pg_catalog.jsonb_build_object('stage_id', s1, 'attempt_id', a1, 'attempt_number', 1));
  PERFORM private.demo_v2_maintenance_rev(soc, r, 'stage_checked', deepa, t0 + interval '190 hours', 12, NULL,
    pg_catalog.jsonb_build_object('stage_id', s1, 'attempt_id', a1, 'result', 'pass'));
  PERFORM private.demo_v2_maintenance_rev(soc, r, 'visit_proposed', admin_id, t0 + interval '200 hours', 13, NULL,
    pg_catalog.jsonb_build_object('visit_id', v3, 'from', t0 + interval '220 hours', 'to', t0 + interval '224 hours'));
  PERFORM private.demo_v2_maintenance_rev(soc, r, 'visit_confirmed', deepa, t0 + interval '202 hours', 14, NULL,
    pg_catalog.jsonb_build_object('visit_id', v3));
  PERFORM private.demo_v2_maintenance_rev(soc, r, 'stage_submitted', admin_id, t0 + interval '260 hours', 15, NULL,
    pg_catalog.jsonb_build_object('stage_id', s2, 'attempt_id', a2, 'attempt_number', 1));
  PERFORM private.demo_v2_maintenance_rev(soc, r, 'stage_checked', deepa, t0 + interval '280 hours', 16,
    'Damp patch is still visible near the skirting after two days.',
    pg_catalog.jsonb_build_object('stage_id', s2, 'attempt_id', a2, 'result', 'fail'));
  PERFORM private.demo_v2_maintenance_rev(soc, r, 'visit_proposed', admin_id, t0 + interval '290 hours', 17, NULL,
    pg_catalog.jsonb_build_object('visit_id', v4, 'from', t0 + interval '310 hours', 'to', t0 + interval '314 hours'));
  PERFORM private.demo_v2_maintenance_rev(soc, r, 'visit_confirmed', deepa, t0 + interval '292 hours', 18, NULL,
    pg_catalog.jsonb_build_object('visit_id', v4));
  PERFORM private.demo_v2_maintenance_rev(soc, r, 'stage_submitted', admin_id, t0 + interval '330 hours', 19, NULL,
    pg_catalog.jsonb_build_object('stage_id', s2, 'attempt_id', a3, 'attempt_number', 2));
  PERFORM private.demo_v2_maintenance_rev(soc, r, 'stage_checked', deepa, t0 + interval '360 hours', 20, NULL,
    pg_catalog.jsonb_build_object('stage_id', s2, 'attempt_id', a3, 'result', 'pass'));
  PERFORM private.demo_v2_maintenance_rev(soc, r, 'visit_proposed', admin_id, t0 + interval '370 hours', 21, NULL,
    pg_catalog.jsonb_build_object('visit_id', v5, 'from', t0 + interval '390 hours', 'to', t0 + interval '395 hours'));
  PERFORM private.demo_v2_maintenance_rev(soc, r, 'visit_confirmed', deepa, t0 + interval '372 hours', 22, NULL,
    pg_catalog.jsonb_build_object('visit_id', v5));
  PERFORM private.demo_v2_maintenance_rev(soc, r, 'stage_submitted', admin_id, t0 + interval '420 hours', 23, NULL,
    pg_catalog.jsonb_build_object('stage_id', s3, 'attempt_id', a4, 'attempt_number', 1));
  PERFORM private.demo_v2_maintenance_rev(soc, r, 'stage_checked', deepa, closed_at, 24, NULL,
    pg_catalog.jsonb_build_object('stage_id', s3, 'attempt_id', a4, 'result', 'pass'));
  PERFORM private.demo_v2_maintenance_rev(soc, r, 'warranty_followup_created', admin_id, t0 + interval '600 hours', 25, NULL,
    pg_catalog.jsonb_build_object('followup_id', f1, 'due_on', (closed_at AT TIME ZONE 'Asia/Kolkata')::date + 180));

  ---------------------------------------------------------------- B-702 kitchen sink: estimate awaiting the flat's answer.
  SELECT created_at INTO t0 FROM public.service_requests WHERE id = (p_req->>'b702_sink')::uuid;
  r := private.demo_v2_maintenance_repair_start(p_ctx, (p_req->>'b702_sink')::uuid, 'private', 'awaiting_acceptance', 2, 1,
    t0 + interval '21 hours', t0 + interval '24 hours',
    'The waste pipe joint and bottle trap inside the flat failed; the repair is payable by the flat.');
  INSERT INTO public.repair_estimates (society_id, repair_id, revision, payer, scope, labour_paise, material_ceiling_paise, total_paise, state, proposed_at, proposed_by, client_request_id)
  VALUES (soc, r, 1, 'private', 'Replace the cracked waste pipe and bottle trap; replace the swollen cabinet base board.',
    120000, 280000, 400000, 'awaiting_answer', t0 + interval '24 hours', admin_id, pg_catalog.gen_random_uuid()) RETURNING id INTO e1;
  PERFORM private.demo_v2_maintenance_rev(soc, r, 'estimate_created', admin_id, t0 + interval '24 hours', 2, NULL,
    pg_catalog.jsonb_build_object('estimate_id', e1, 'revision', 1, 'expected_version', 1, 'total_paise', 400000, 'payer', 'private'));

  ---------------------------------------------------------------- Lift A2: AMC-covered repair, next visit proposed.
  SELECT created_at INTO t0 FROM public.service_requests WHERE id = (p_req->>'lift_a2')::uuid;
  r := private.demo_v2_maintenance_repair_start(p_ctx, (p_req->>'lift_a2')::uuid, 'contract', 'active', 5, 1,
    t0 + interval '4 hours', t0 + interval '30 hours',
    'Covered by the comprehensive lift AMC with Sri Sai Lift Services.');
  INSERT INTO public.repair_source_links (society_id, repair_id, source_kind, amc_stop_id, captured_source_version, linked_at, linked_by, client_request_id)
  SELECT soc, r, 'amc_stop', (p_amc->>'lift_a2_stop')::uuid, attempt.recorded_at, t0 + interval '4.2 hours', admin_id, pg_catalog.gen_random_uuid()
  FROM public.amc_service_attempts AS attempt WHERE attempt.id = (p_amc->>'lift_a2_attempt')::uuid;
  INSERT INTO public.repair_estimates (society_id, repair_id, revision, payer, scope, labour_paise, material_ceiling_paise, total_paise, state, proposed_at, proposed_by, client_request_id)
  VALUES (soc, r, 1, 'contract', 'Replace the door lock contact and brake liner under the comprehensive AMC; no charge to the society.',
    0, 0, 0, 'accepted', t0 + interval '5 hours', admin_id, pg_catalog.gen_random_uuid()) RETURNING id INTO e1;
  INSERT INTO public.repair_stages (society_id, repair_id, ordinal, title, checkpoint_required, final_required, state, promised, created_at)
  VALUES (soc, r, 1, 'Replace the door lock contact and brake liner', true, false, 'active', true, t0 + interval '6 hours') RETURNING id INTO s1;
  INSERT INTO public.repair_stages (society_id, repair_id, ordinal, title, checkpoint_required, final_required, state, promised, created_at)
  VALUES (soc, r, 2, 'Load test and rescue drill before handing the lift back', true, true, 'planned', true, t0 + interval '6 hours') RETURNING id INTO s2;
  INSERT INTO public.repair_visits (society_id, repair_id, stage_id, proposed_from, proposed_to, state, attempt_number, proposed_by, client_request_id)
  VALUES (soc, r, s1, private.demo_v2_maintenance_ts(p_day, '10:00'), private.demo_v2_maintenance_ts(p_day, '16:00'), 'proposed', 1, admin_id,
    pg_catalog.gen_random_uuid()) RETURNING id INTO v1;
  PERFORM private.demo_v2_maintenance_rev(soc, r, 'source_linked', admin_id, t0 + interval '4.2 hours', 2, NULL,
    pg_catalog.jsonb_build_object('source_kind', 'amc_stop', 'amc_stop_id', p_amc->>'lift_a2_stop'));
  PERFORM private.demo_v2_maintenance_rev(soc, r, 'estimate_created', admin_id, t0 + interval '5 hours', 3, NULL,
    pg_catalog.jsonb_build_object('estimate_id', e1, 'revision', 1, 'expected_version', 2, 'total_paise', 0, 'payer', 'contract'));
  PERFORM private.demo_v2_maintenance_rev(soc, r, 'stages_planned', admin_id, t0 + interval '6 hours', 4, NULL,
    pg_catalog.jsonb_build_object('stage_ids', pg_catalog.jsonb_build_array(s1, s2), 'expected_version', 3,
      'stages', pg_catalog.jsonb_build_array(
        pg_catalog.jsonb_build_object('title', 'Replace the door lock contact and brake liner', 'checkpoint_required', true, 'final_required', false),
        pg_catalog.jsonb_build_object('title', 'Load test and rescue drill before handing the lift back', 'checkpoint_required', true, 'final_required', true))));
  PERFORM private.demo_v2_maintenance_rev(soc, r, 'visit_proposed', admin_id, t0 + interval '30 hours', 5, NULL,
    pg_catalog.jsonb_build_object('visit_id', v1, 'from', private.demo_v2_maintenance_ts(p_day, '10:00'), 'to', private.demo_v2_maintenance_ts(p_day, '16:00')));

  ---------------------------------------------------------------- Aster water pressure: still in diagnosis.
  SELECT created_at INTO t0 FROM public.service_requests WHERE id = (p_req->>'aster_pressure')::uuid;
  PERFORM private.demo_v2_maintenance_repair_start(p_ctx, (p_req->>'aster_pressure')::uuid, 'society', 'diagnosis', 1, 0,
    t0 + interval '9 hours', t0 + interval '9 hours', 'Common booster pump issue; society cost.');

  ---------------------------------------------------------------- Gym treadmill: estimate accepted, stages not yet planned.
  SELECT created_at INTO t0 FROM public.service_requests WHERE id = (p_req->>'gym_treadmill')::uuid;
  r := private.demo_v2_maintenance_repair_start(p_ctx, (p_req->>'gym_treadmill')::uuid, 'society', 'planning', 2, 1,
    t0 + interval '52 hours', t0 + interval '56 hours', 'Clubhouse equipment; society cost.');
  INSERT INTO public.repair_estimates (society_id, repair_id, revision, payer, scope, labour_paise, material_ceiling_paise, total_paise, state, proposed_at, proposed_by, client_request_id)
  VALUES (soc, r, 1, 'society', 'Replace the motor controller board of treadmill 2 and recalibrate the speed sensor.',
    150000, 1450000, 1600000, 'accepted', t0 + interval '56 hours', admin_id, pg_catalog.gen_random_uuid()) RETURNING id INTO e1;
  PERFORM private.demo_v2_maintenance_rev(soc, r, 'estimate_created', admin_id, t0 + interval '56 hours', 2, NULL,
    pg_catalog.jsonb_build_object('estimate_id', e1, 'revision', 1, 'expected_version', 1, 'total_paise', 1600000, 'payer', 'society'));

  ---------------------------------------------------------------- Basement B1 seepage: work submitted, waiting for the check.
  SELECT created_at INTO t0 FROM public.service_requests WHERE id = (p_req->>'b1_seepage')::uuid;
  r := private.demo_v2_maintenance_repair_start(p_ctx, (p_req->>'b1_seepage')::uuid, 'society', 'awaiting_check', 6, 1,
    t0 + interval '30 hours', t0 + interval '200 hours', 'Common area seepage from the podium above; society cost.');
  INSERT INTO public.repair_estimates (society_id, repair_id, revision, payer, scope, labour_paise, material_ceiling_paise, total_paise, state, proposed_at, proposed_by, client_request_id)
  VALUES (soc, r, 1, 'society', 'PU injection of the ceiling cracks near pillar P14 and repainting of the affected basement ceiling.',
    2200000, 1800000, 4000000, 'accepted', t0 + interval '34 hours', admin_id, pg_catalog.gen_random_uuid()) RETURNING id INTO e1;
  INSERT INTO public.repair_stages (society_id, repair_id, ordinal, title, checkpoint_required, final_required, state, promised, created_at)
  VALUES (soc, r, 1, 'Seal the ceiling cracks and repaint the B1 ceiling near P14', true, true, 'submitted', true, t0 + interval '36 hours') RETURNING id INTO s1;
  INSERT INTO public.repair_visits (society_id, repair_id, stage_id, proposed_from, proposed_to, state, attempt_number, proposed_by, client_request_id)
  VALUES (soc, r, s1, t0 + interval '170 hours', t0 + interval '178 hours', 'completed', 1, admin_id, pg_catalog.gen_random_uuid()) RETURNING id INTO v1;
  INSERT INTO public.repair_stage_attempts (society_id, repair_id, stage_id, attempt_number, submitted_by, submitted_at, work_note, check_state, client_request_id)
  VALUES (soc, r, s1, 1, admin_id, t0 + interval '200 hours', 'Cracks sealed with PU injection and the ceiling repainted. No dripping after the last two rains.',
    'pending', pg_catalog.gen_random_uuid()) RETURNING id INTO a1;
  PERFORM private.demo_v2_maintenance_rev(soc, r, 'estimate_created', admin_id, t0 + interval '34 hours', 2, NULL,
    pg_catalog.jsonb_build_object('estimate_id', e1, 'revision', 1, 'expected_version', 1, 'total_paise', 4000000, 'payer', 'society'));
  PERFORM private.demo_v2_maintenance_rev(soc, r, 'stages_planned', admin_id, t0 + interval '36 hours', 3, NULL,
    pg_catalog.jsonb_build_object('stage_ids', pg_catalog.jsonb_build_array(s1), 'expected_version', 2,
      'stages', pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('title', 'Seal the ceiling cracks and repaint the B1 ceiling near P14',
        'checkpoint_required', true, 'final_required', true))));
  PERFORM private.demo_v2_maintenance_rev(soc, r, 'visit_proposed', admin_id, t0 + interval '150 hours', 4, NULL,
    pg_catalog.jsonb_build_object('visit_id', v1, 'from', t0 + interval '170 hours', 'to', t0 + interval '178 hours'));
  PERFORM private.demo_v2_maintenance_rev(soc, r, 'visit_confirmed', admin_id, t0 + interval '152 hours', 5, NULL,
    pg_catalog.jsonb_build_object('visit_id', v1));
  PERFORM private.demo_v2_maintenance_rev(soc, r, 'stage_submitted', admin_id, t0 + interval '200 hours', 6, NULL,
    pg_catalog.jsonb_build_object('stage_id', s1, 'attempt_id', a1, 'attempt_number', 1));

  ---------------------------------------------------------------- A-1003 ceiling fan: ended unverified, request rejected.
  SELECT created_at INTO t0 FROM public.service_requests WHERE id = (p_req->>'a1003_fan')::uuid;
  r := private.demo_v2_maintenance_repair_start(p_ctx, (p_req->>'a1003_fan')::uuid, 'private', 'unverified', 11, 1,
    t0 + interval '22 hours', t0 + interval '620 hours',
    'The wobble comes from the fan''s own mounting inside the flat; the repair is payable by the flat.',
    pg_catalog.jsonb_build_object('outcome', 'cancelled_unverified', 'at', t0 + interval '620 hours',
      'reason', 'The fan repair could not be checked: the flat did not respond to three check requests over two weeks.'));
  SELECT pg_catalog.count(*)::integer INTO participants FROM public.repair_participants WHERE repair_id = r;
  SELECT id, occupancy_id INTO owner_part, owner_occ FROM public.repair_participants
  WHERE repair_id = r AND membership_id = private.demo_v2_maintenance_mid(p_ctx, 'A-1003');
  INSERT INTO public.repair_estimates (society_id, repair_id, revision, payer, scope, labour_paise, material_ceiling_paise, total_paise, state, proposed_at, proposed_by, client_request_id)
  VALUES (soc, r, 1, 'private', 'Re-mount the fan with a new down rod and balance the blades.',
    45000, 60000, 105000, 'accepted', t0 + interval '26 hours', admin_id, pg_catalog.gen_random_uuid()) RETURNING id INTO e1;
  INSERT INTO public.repair_estimate_answers (society_id, estimate_id, participant_id, occupancy_id, decision, adult_declaration, answered_at, answered_by, client_request_id)
  VALUES (soc, e1, owner_part, owner_occ, 'accepted', true, t0 + interval '40 hours', tenant, pg_catalog.gen_random_uuid());
  INSERT INTO public.repair_stages (society_id, repair_id, ordinal, title, checkpoint_required, final_required, state, promised, created_at)
  VALUES (soc, r, 1, 'Re-mount the fan and balance the blades', true, true, 'submitted', true, t0 + interval '44 hours') RETURNING id INTO s1;
  INSERT INTO public.repair_visits (society_id, repair_id, stage_id, proposed_from, proposed_to, state, attempt_number, proposed_by, client_request_id)
  VALUES (soc, r, s1, t0 + interval '66 hours', t0 + interval '68 hours', 'completed', 1, admin_id, pg_catalog.gen_random_uuid()) RETURNING id INTO v1;
  INSERT INTO public.repair_stage_attempts (society_id, repair_id, stage_id, attempt_number, submitted_by, submitted_at, work_note, check_state, client_request_id)
  VALUES (soc, r, s1, 1, admin_id, t0 + interval '70 hours', 'New down rod fitted and blades balanced; no wobble at full speed during the visit.',
    'pending', pg_catalog.gen_random_uuid()) RETURNING id INTO a1;
  PERFORM private.demo_v2_maintenance_rev(soc, r, 'estimate_created', admin_id, t0 + interval '26 hours', 2, NULL,
    pg_catalog.jsonb_build_object('estimate_id', e1, 'revision', 1, 'expected_version', 1, 'total_paise', 105000, 'payer', 'private'));
  PERFORM private.demo_v2_maintenance_rev(soc, r, 'estimate_answered', tenant, t0 + interval '40 hours', 3, NULL,
    pg_catalog.jsonb_build_object('estimate_id', e1, 'decision', 'accepted'));
  PERFORM private.demo_v2_maintenance_rev(soc, r, 'stages_planned', admin_id, t0 + interval '44 hours', 4, NULL,
    pg_catalog.jsonb_build_object('stage_ids', pg_catalog.jsonb_build_array(s1), 'expected_version', 3,
      'stages', pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('title', 'Re-mount the fan and balance the blades',
        'checkpoint_required', true, 'final_required', true))));
  PERFORM private.demo_v2_maintenance_rev(soc, r, 'visit_proposed', admin_id, t0 + interval '46 hours', 5, NULL,
    pg_catalog.jsonb_build_object('visit_id', v1, 'from', t0 + interval '66 hours', 'to', t0 + interval '68 hours'));
  PERFORM private.demo_v2_maintenance_rev(soc, r, 'visit_confirmed', tenant, t0 + interval '48 hours', 6, NULL,
    pg_catalog.jsonb_build_object('visit_id', v1));
  PERFORM private.demo_v2_maintenance_rev(soc, r, 'stage_submitted', admin_id, t0 + interval '70 hours', 7, NULL,
    pg_catalog.jsonb_build_object('stage_id', s1, 'attempt_id', a1, 'attempt_number', 1));
  PERFORM private.demo_v2_maintenance_rev(soc, r, 'reminder_sent', admin_id, t0 + interval '120 hours', 8,
    'Reminder sent to check the fan repair.');
  PERFORM private.demo_v2_maintenance_rev(soc, r, 'contact_attempted', admin_id, t0 + interval '260 hours', 9,
    'Called the flat; no answer.');
  PERFORM private.demo_v2_maintenance_rev(soc, r, 'contact_attempted', admin_id, t0 + interval '430 hours', 10,
    'Called again and left a WhatsApp message.');
  PERFORM private.demo_v2_maintenance_rev(soc, r, 'ended_unverified', admin_id, t0 + interval '620 hours', 11,
    'The fan repair could not be checked: the flat did not respond to three check requests over two weeks.',
    pg_catalog.jsonb_build_object('contact_evidence', 'Calls on two dates and a WhatsApp message; no reply.',
      'active_participants', participants));
END
$fn$;

-- Home services directory: providers (admin-added and committee suggestions) and resident ratings.
CREATE FUNCTION private.demo_v2_maintenance_home_services(p_ctx jsonb, p_day date)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE
  soc uuid := (p_ctx->>'societyId')::uuid; admin_id uuid := (p_ctx->'admin'->>'userId')::uuid;
  phone_base integer := (p_ctx->>'phoneBase')::integer;
  pv jsonb; rt jsonb; v_id uuid; v_rating uuid; made timestamptz; reviewed timestamptz; rated timestamptz; author uuid; n integer := 0;
BEGIN
  FOR pv IN SELECT value FROM pg_catalog.jsonb_array_elements($j$[
    {"name":"Raju Electricals","type":"electrician","area":"Whitefield and Varthur","notes":"Available 9 am to 8 pm. Visit charge Rs 300, waived if work is done.","origin":"admin","status":"approved","ago":600,
     "ratings":[["A-403",5,"Came within an hour and fixed the inverter wiring."],["B-202",4,null],["C-601",5,"Honest pricing."],["A-702",3,"Good work but arrived late."]]},
    {"name":"CoolAir AC Service","type":"appliance_repair","area":"Whitefield","notes":"Split and window AC servicing, gas top-up and installation.","origin":"admin","status":"approved","ago":420,
     "ratings":[["B-903",4,"Thorough servicing before summer."],["C-1002",2,"Total cheats, never call them again!!","hide"],["A-1002",4,null]]},
    {"name":"Sri Ganesh Carpentry","type":"carpenter","area":"Kadugodi","notes":"Modular kitchen repairs, door alignment and wardrobe hinges.","origin":"suggestion","by":"c1","status":"approved","ago":300,
     "ratings":[["C-801",5,"Fixed all the wardrobe shutters in one visit."],["B-301",4,null]]},
    {"name":"AquaFresh RO Care","type":"appliance_repair","area":"Whitefield and ITPL","notes":"RO purifier service, filter and membrane change.","origin":"suggestion","by":"c3","status":"approved","ago":180,
     "ratings":[["A-1001",4,"Reasonable rates for the filter change."],["C-302",3,null]]},
    {"name":"Rapid Pest Solutions","type":"pest_control","area":"Mahadevapura","notes":"Cockroach gel and termite treatment for flats.","origin":"suggestion","by":"c2","status":"pending","ago":5},
    {"name":"Speedy Plumbing Hub","type":"plumber","area":"Hoodi","origin":"suggestion","by":"c1","status":"rejected","ago":90,
     "reason":"Two residents reported incomplete work and no response to follow-up calls."},
    {"name":"Lakshmi Home Cleaning","type":"cleaning","area":"Whitefield","notes":"Deep cleaning of flats before move-in.","origin":"admin","status":"approved","ago":500,"archive":40,
     "ratings":[["B-101",4,"Good deep clean before Diwali."],["C-203",3,null]]}
  ]$j$::jsonb) LOOP
    n := n + 1;
    made := private.demo_v2_at(p_day, (pv->>'ago')::integer, '12:15');
    reviewed := CASE WHEN pv->>'origin' = 'suggestion' AND pv->>'status' <> 'pending' THEN made + interval '2 days' END;
    INSERT INTO public.home_services_providers (
      society_id, name, service_type, phone, area, notes, origin, status, review_reason, reviewed_at, reviewed_by,
      client_request_id, created_at, created_by, updated_at, updated_by
    ) VALUES (
      soc, pv->>'name', pv->>'type', private.demo_v2_phone(phone_base + 2700 + n), pv->>'area', pv->>'notes',
      pv->>'origin', pv->>'status', pv->>'reason', reviewed, CASE WHEN reviewed IS NOT NULL THEN admin_id END,
      pg_catalog.gen_random_uuid(), made, private.demo_v2_maintenance_uid(p_ctx, COALESCE(pv->>'by', 'admin')),
      COALESCE(reviewed, made), CASE WHEN reviewed IS NOT NULL THEN admin_id ELSE private.demo_v2_maintenance_uid(p_ctx, COALESCE(pv->>'by', 'admin')) END
    ) RETURNING id INTO v_id;
    IF pv->>'origin' = 'admin' THEN
      PERFORM private.demo_v2_audit(soc, admin_id, 'admin', 'home_services.provider.create', 'home_services_provider', v_id::text, made,
        pg_catalog.jsonb_build_object('name', pv->>'name', 'service_type', pv->>'type'));
    ELSE
      PERFORM private.demo_v2_audit(soc, private.demo_v2_maintenance_uid(p_ctx, pv->>'by'), 'committee', 'home_services.provider.suggest',
        'home_services_provider', v_id::text, made, pg_catalog.jsonb_build_object('name', pv->>'name', 'service_type', pv->>'type'));
      IF reviewed IS NOT NULL THEN
        PERFORM private.demo_v2_audit(soc, admin_id, 'admin',
          CASE pv->>'status' WHEN 'approved' THEN 'home_services.suggestion.approve' ELSE 'home_services.suggestion.reject' END,
          'home_services_provider', v_id::text, reviewed, pg_catalog.jsonb_build_object('name', pv->>'name', 'reason', pv->>'reason'));
      END IF;
    END IF;
    FOR rt IN SELECT value FROM pg_catalog.jsonb_array_elements(COALESCE(pv->'ratings', '[]')) LOOP
      rated := COALESCE(reviewed, made) + interval '1 day' * (5 + (rt->>1)::integer * 7) + interval '1 hour' * pg_catalog.length(rt->>0);
      author := private.demo_v2_maintenance_uid(p_ctx, rt->>0);
      INSERT INTO public.home_services_ratings (
        society_id, provider_id, rated_by, stars, comment, comment_hidden_at, comment_hidden_by, created_at, updated_at
      ) VALUES (
        soc, v_id, author, (rt->>1)::smallint, rt->>2,
        CASE WHEN rt->>3 = 'hide' THEN rated + interval '6 hours' END, CASE WHEN rt->>3 = 'hide' THEN admin_id END,
        rated, rated
      ) RETURNING id INTO v_rating;
      PERFORM private.demo_v2_audit(soc, author, 'resident', 'home_services.rating.create', 'home_services_rating', v_rating::text, rated,
        pg_catalog.jsonb_build_object('provider_id', v_id, 'stars', (rt->>1)::integer, 'has_comment', rt->>2 IS NOT NULL));
      IF rt->>3 = 'hide' THEN
        PERFORM private.demo_v2_audit(soc, admin_id, 'admin', 'home_services.comment.hide', 'home_services_rating', v_rating::text,
          rated + interval '6 hours', pg_catalog.jsonb_build_object('provider_id', v_id), NULL, 'Abusive language');
      END IF;
    END LOOP;
    IF pv ? 'archive' THEN
      UPDATE public.home_services_providers
      SET archived_at = private.demo_v2_at(p_day, (pv->>'archive')::integer, '10:00'), archived_by = admin_id,
        updated_at = private.demo_v2_at(p_day, (pv->>'archive')::integer, '10:00'), updated_by = admin_id, version = version + 1
      WHERE id = v_id;
      PERFORM private.demo_v2_audit(soc, admin_id, 'admin', 'home_services.provider.archive', 'home_services_provider', v_id::text,
        private.demo_v2_at(p_day, (pv->>'archive')::integer, '10:00'), pg_catalog.jsonb_build_object('name', pv->>'name'));
    END IF;
  END LOOP;
END
$fn$;

-- Building model per block: optional basement, ground floor, unit floors from the unit list, terrace.
-- Spec: basement {label, name} | null, ground {label, whole, <block code>: [[kind, name], ...]}, floor (label prefix), terrace {label, name}.
CREATE FUNCTION private.demo_v2_maintenance_layout(p_ctx jsonb, p_day date, p jsonb)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE
  soc uuid := (p_ctx->>'societyId')::uuid; admin_id uuid := (p_ctx->'admin'->>'userId')::uuid;
  blk jsonb; v_floor uuid; top_level integer; lvl integer; sp jsonb; pos integer; floors integer; spaces integer;
  saved_at timestamptz := private.demo_v2_at(p_day, 650, '15:00'); unit_ref jsonb;
BEGIN
  FOR blk IN SELECT value FROM pg_catalog.jsonb_array_elements(p_ctx->'blocks') LOOP
    floors := 0; spaces := 0;
    SELECT pg_catalog.max((u->>'floor')::integer) INTO top_level FROM pg_catalog.jsonb_array_elements(p_ctx->'units') AS u
    WHERE u->>'block' = blk->>'code';
    IF p->'basement' IS NOT NULL AND pg_catalog.jsonb_typeof(p->'basement') = 'object' THEN
      INSERT INTO public.building_floors (society_id, block_id, level, label, whole)
      VALUES (soc, (blk->>'id')::uuid, -1, p->'basement'->>'label', true) RETURNING id INTO v_floor;
      INSERT INTO public.building_spaces (society_id, floor_id, position, kind, name)
      VALUES (soc, v_floor, 1, 'parking', p->'basement'->>'name');
      floors := floors + 1; spaces := spaces + 1;
    END IF;
    INSERT INTO public.building_floors (society_id, block_id, level, label, whole)
    VALUES (soc, (blk->>'id')::uuid, 0, p->'ground'->>'label', COALESCE((p->'ground'->>'whole')::boolean, false)) RETURNING id INTO v_floor;
    floors := floors + 1; pos := 0;
    FOR sp IN SELECT value FROM pg_catalog.jsonb_array_elements(COALESCE(p->'ground'->(blk->>'code'), p->'ground'->'*')) LOOP
      pos := pos + 1;
      INSERT INTO public.building_spaces (society_id, floor_id, position, kind, name) VALUES (soc, v_floor, pos, sp->>0, sp->>1);
      spaces := spaces + 1;
    END LOOP;
    FOR lvl IN 1..top_level LOOP
      INSERT INTO public.building_floors (society_id, block_id, level, label, whole)
      VALUES (soc, (blk->>'id')::uuid, lvl, (p->>'floor') || ' ' || lvl, false) RETURNING id INTO v_floor;
      floors := floors + 1; pos := 0;
      FOR unit_ref IN SELECT u FROM pg_catalog.jsonb_array_elements(p_ctx->'units') AS u
        WHERE u->>'block' = blk->>'code' AND (u->>'floor')::integer = lvl ORDER BY u->>'number'
      LOOP
        pos := pos + 1;
        INSERT INTO public.building_spaces (society_id, floor_id, position, kind, unit_id) VALUES (soc, v_floor, pos, 'unit', (unit_ref->>'id')::uuid);
        spaces := spaces + 1;
      END LOOP;
    END LOOP;
    INSERT INTO public.building_floors (society_id, block_id, level, label, whole)
    VALUES (soc, (blk->>'id')::uuid, top_level + 1, p->'terrace'->>'label', true) RETURNING id INTO v_floor;
    INSERT INTO public.building_spaces (society_id, floor_id, position, kind, name) VALUES (soc, v_floor, 1, 'service', p->'terrace'->>'name');
    floors := floors + 1; spaces := spaces + 1;
    PERFORM private.demo_v2_audit(soc, admin_id, 'admin', 'core.building_layout.save', 'block', blk->>'id', saved_at,
      pg_catalog.jsonb_build_object('client_request_id', pg_catalog.gen_random_uuid(), 'floors', floors, 'spaces', spaces));
    saved_at := saved_at + interval '12 minutes';
  END LOOP;
END
$fn$;

-- Statutory register. Spec: title, auth, rec, due, status, done (days from reset day), note, ago (created), rev {due, status, reason, ago}.
CREATE FUNCTION private.demo_v2_maintenance_compliance(p_ctx jsonb, p_day date, p_entries jsonb)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE
  soc uuid := (p_ctx->>'societyId')::uuid; admin_id uuid := (p_ctx->'admin'->>'userId')::uuid;
  admin_member uuid := (p_ctx->'admin'->>'membershipId')::uuid;
  ack_at timestamptz := private.demo_v2_at(p_day, 680, '10:00');
  en jsonb; entry_row public.compliance_entries; before_json jsonb; after_json jsonb; made timestamptz; changed timestamptz;
BEGIN
  INSERT INTO public.compliance_acknowledgements (society_id, acknowledged_by, acknowledged_at, statement_version, statement)
  VALUES (soc, admin_id, ack_at, 1, 'These records are not legal advice or certification.');
  INSERT INTO public.compliance_settings (society_id, reminders_enabled, updated_at, updated_by)
  VALUES (soc, true, ack_at + interval '5 minutes', admin_id)
  ON CONFLICT (society_id) DO NOTHING;
  PERFORM private.demo_v2_audit(soc, admin_id, 'admin', 'compliance.acknowledge', 'compliance_acknowledgement', soc::text, ack_at,
    pg_catalog.jsonb_build_object('statement_version', 1));
  PERFORM private.demo_v2_audit(soc, admin_id, 'admin', 'compliance.reminders.update', 'compliance_settings', soc::text,
    ack_at + interval '5 minutes', pg_catalog.jsonb_build_object('enabled', true));

  FOR en IN SELECT value FROM pg_catalog.jsonb_array_elements(p_entries) LOOP
    made := private.demo_v2_at(p_day, COALESCE((en->>'ago')::integer, 670), '11:00');
    changed := CASE WHEN en ? 'rev' THEN private.demo_v2_at(p_day, (en->'rev'->>'ago')::integer, '15:30') END;
    INSERT INTO public.compliance_entries (
      society_id, title, authority, recurrence, due_date, responsible_membership_id, status, completed_on, note, version,
      created_at, created_by, updated_at, updated_by, client_request_id
    ) VALUES (
      soc, en->>'title', en->>'auth', en->>'rec', p_day + (en->>'due')::integer, admin_member, en->>'status',
      p_day + (en->>'done')::integer, COALESCE(en->>'note', ''), CASE WHEN en ? 'rev' THEN 2 ELSE 1 END,
      made, admin_id, COALESCE(changed, made), admin_id, pg_catalog.gen_random_uuid()
    ) RETURNING * INTO entry_row;
    after_json := pg_catalog.to_jsonb(entry_row);
    IF en ? 'rev' THEN
      before_json := after_json || pg_catalog.jsonb_build_object('version', 1, 'updated_at', made,
        'due_date', p_day + (en->'rev'->>'due')::integer, 'status', en->'rev'->>'status',
        'completed_on', CASE WHEN en->'rev'->>'status' = 'done' THEN after_json->'completed_on' END);
      PERFORM private.demo_v2_audit(soc, admin_id, 'admin', 'compliance.create', 'compliance_entry', entry_row.id::text, made,
        pg_catalog.jsonb_build_object('title', entry_row.title, 'status', en->'rev'->>'status', 'recurrence', entry_row.recurrence, 'has_evidence', false));
      INSERT INTO public.compliance_revisions (society_id, entry_id, revision, before, after, reason, created_at, created_by, request_id)
      VALUES (soc, entry_row.id, 2, before_json, after_json, en->'rev'->>'reason', changed, admin_id, 'demo-seed');
      PERFORM private.demo_v2_audit(soc, admin_id, 'admin', 'compliance.update', 'compliance_entry', entry_row.id::text, changed,
        pg_catalog.jsonb_build_object('title', entry_row.title, 'status', entry_row.status, 'recurrence', entry_row.recurrence, 'has_evidence', false),
        before_json, en->'rev'->>'reason');
    ELSE
      PERFORM private.demo_v2_audit(soc, admin_id, 'admin', 'compliance.create', 'compliance_entry', entry_row.id::text, made,
        pg_catalog.jsonb_build_object('title', entry_row.title, 'status', entry_row.status, 'recurrence', entry_row.recurrence, 'has_evidence', false));
    END IF;
  END LOOP;
END
$fn$;

CREATE FUNCTION private.demo_v2_maintenance_gm(p_ctx jsonb, p_day date)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE req jsonb; areas jsonb; issues jsonb; amc jsonb;
BEGIN
  req := private.demo_v2_maintenance_gm_requests(p_ctx, p_day);
  areas := private.demo_v2_maintenance_work_areas(p_ctx, p_day,
    ARRAY['Main gate', 'Clubhouse', 'Swimming pool', 'Garbage room', 'STP room', 'Basement parking']);
  issues := private.demo_v2_maintenance_rounds(p_ctx, p_day, req, areas, $j$[
    {"name":"Banyan garbage room","note":"Behind Banyan tower, next to the service gate","area":"Garbage room","time":"07:30",
     "issues":[{"k":"garbage","d":8,"req":"pest","note":"Rats seen near the bins and the bins are overflowing.","again":"Rats still seen near the bins."}]},
    {"name":"Clubhouse washrooms","note":"Ground floor, next to the gymnasium","area":"Clubhouse","time":"08:00",
     "issues":[{"k":"club","d":12,"resolve":10,"note":"Gents wash basin blocked, water standing.","again":"Basin still draining slowly."}]},
    {"name":"Swimming pool deck and tiles","note":"Pool deck and the shallow end steps","area":"Swimming pool","time":"06:30",
     "issues":[{"k":"pool","d":2,"req":"pool_tiles","note":"Two cracked tiles at the shallow end with sharp edges.","again":"Cracked tiles not replaced yet; area taped off."}]},
    {"name":"Basement B1 ramp drain","note":"Bottom of the Banyan basement ramp","area":"Basement parking","time":"09:00","self":true,"by":"g1",
     "issues":[{"k":"ramp","d":6,"resolve":5,"note":"Drain grating choked with leaves; water pooling at the ramp bottom.","again":"Water still pooling."}]},
    {"name":"Main gate and visitor parking","area":"Main gate","time":"07:00","by":"g2"},
    {"name":"STP room","note":"Basement B2, under Cedar tower","area":"STP room","time":"10:00"}
  ]$j$::jsonb);
  PERFORM private.demo_v2_maintenance_recheck(p_ctx, p_day, (issues->>'garbage')::uuid,
    '{"seq":1,"result":"pending","fixer":"PestAway Pest Control","made":[1,"15:00"],"due":[0,"18:00"]}');
  PERFORM private.demo_v2_maintenance_recheck(p_ctx, p_day, (issues->>'club')::uuid,
    '{"seq":1,"result":"fail","fixer":"hk","checker":"admin","reason":"Basin still drains slowly; water stands for a minute.","made":[11,"12:00"],"due":[11,"18:00"],"at":[11,"16:00"]}');
  PERFORM private.demo_v2_maintenance_recheck(p_ctx, p_day, (issues->>'club')::uuid,
    '{"seq":2,"result":"pass","fixer":"hk","checker":"admin","reason":"Drains freely now.","made":[11,"16:05"],"due":[10,"18:00"],"at":[10,"12:30"]}');
  PERFORM private.demo_v2_maintenance_recheck(p_ctx, p_day, (issues->>'ramp')::uuid,
    '{"seq":1,"result":"pass","fixer":"roster:g1","checker":"roster:g1","self":true,"reason":"Cleared the leaves from the grating myself; water drains now.","made":[6,"09:30"],"due":[5,"18:00"],"at":[5,"10:00"]}');

  amc := private.demo_v2_maintenance_gm_assets(p_ctx, p_day, req);
  PERFORM private.demo_v2_maintenance_gm_repairs(p_ctx, p_day, req, amc);
  PERFORM private.demo_v2_maintenance_home_services(p_ctx, p_day);
  PERFORM private.demo_v2_maintenance_layout(p_ctx, p_day, $j${
    "basement":{"label":"Basement B1","name":"Basement parking"},
    "ground":{"label":"Ground","A":[["service","Lobby"],["amenity","Clubhouse"]],"B":[["service","Lobby"],["service","Garbage room"]],
              "C":[["service","Lobby"],["service","STP room"]],"*":[["service","Lobby"]]},
    "floor":"Floor","terrace":{"label":"Terrace","name":"Terrace and water tanks"}}$j$::jsonb);
  PERFORM private.demo_v2_maintenance_compliance(p_ctx, p_day, $j$[
    {"title":"Fire NOC renewal","auth":"Karnataka State Fire and Emergency Services","rec":"yearly","due":18,"status":"pending",
     "note":"Renewal file to be submitted with the hydrant pump test report.","rev":{"due":-12,"status":"pending","ago":20,"reason":"Fire department gave a 30 day extension after the inspection visit."}},
    {"title":"Lift licence renewal (6 lifts)","auth":"Department of Electrical Inspectorate, Karnataka","rec":"yearly","due":-9,"status":"pending",
     "note":"Inspection pending; Lift A2 must be repaired before the inspector visits."},
    {"title":"STP consent to operate","auth":"Karnataka State Pollution Control Board","rec":"yearly","due":-35,"status":"done","done":-40,
     "note":"Consent renewed for one year."},
    {"title":"DG set emission test and permit","auth":"Karnataka State Pollution Control Board","rec":"half_yearly","due":60,"status":"pending"},
    {"title":"Drinking water quality test","auth":"NABL accredited laboratory","rec":"quarterly","due":-5,"status":"done","done":-8,
     "note":"All parameters within limits.","rev":{"due":-5,"status":"pending","ago":8,"reason":"Lab report received."}},
    {"title":"Rainwater harvesting certificate","auth":"BWSSB","rec":"none","due":200,"status":"not_applicable",
     "note":"Covered under the builder's occupancy certificate."},
    {"title":"Electrical safety audit","auth":"Chartered electrical engineer","rec":"yearly","due":95,"status":"pending"}
  ]$j$::jsonb);
END
$fn$;

CREATE FUNCTION private.demo_v2_maintenance_gul(p_ctx jsonb, p_day date)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE req jsonb; issues jsonb;
BEGIN
  req := private.demo_v2_maintenance_gul_requests(p_ctx, p_day);
  issues := private.demo_v2_maintenance_rounds(p_ctx, p_day, req, '{}'::jsonb, $j$[
    {"name":"पार्किंग और मुख्य गेट","note":"स्टिल्ट पार्किंग और गेट के पास","time":"07:00","by":"g1"},
    {"name":"छत की पानी की टंकी","note":"ए विंग की छत","time":"10:00",
     "issues":[{"k":"tank","d":3,"resolve":2,"req":"g_tank_lid","note":"टंकी का ढक्कन टूटा है।","again":"ढक्कन अभी भी टूटा है।"}]},
    {"name":"सीढ़ियाँ और लॉबी","note":"दोनों विंग","time":"08:30",
     "issues":[{"k":"stairs","d":3,"req":"g_stairs","note":"बी विंग की सीढ़ियों पर कचरा पड़ा है।","again":"सफ़ाई अभी भी अधूरी है।"}]}
  ]$j$::jsonb);
  PERFORM private.demo_v2_maintenance_recheck(p_ctx, p_day, (issues->>'tank')::uuid,
    '{"seq":1,"result":"pass","fixer":"गणेश प्लंबिंग","checker":"admin","reason":"नया ढक्कन लग गया है।","made":[2,"13:30"],"due":[1,"18:00"],"at":[2,"17:00"]}');
  PERFORM private.demo_v2_maintenance_layout(p_ctx, p_day, $j${
    "basement":null,
    "ground":{"label":"स्टिल्ट","whole":true,"*":[["parking","स्टिल्ट पार्किंग"]]},
    "floor":"मंज़िल","terrace":{"label":"छत","name":"छत और पानी की टंकी"}}$j$::jsonb);
  PERFORM private.demo_v2_maintenance_compliance(p_ctx, p_day, $j$[
    {"title":"फायर एनओसी नवीनीकरण","auth":"महाराष्ट्र अग्निशमन सेवा","rec":"yearly","due":40,"status":"pending"},
    {"title":"लिफ्ट लाइसेंस नवीनीकरण","auth":"विद्युत निरीक्षक, महाराष्ट्र","rec":"yearly","due":-3,"status":"pending",
     "note":"निरीक्षण की तारीख़ अभी तय नहीं हुई है।"},
    {"title":"पानी की टंकी सफ़ाई प्रमाणपत्र","auth":"नगर निगम स्वास्थ्य विभाग","rec":"half_yearly","due":-20,"status":"done","done":-22,
     "rev":{"due":-20,"status":"pending","ago":22,"reason":"सफ़ाई पूरी हुई, प्रमाणपत्र मिल गया।"}},
    {"title":"संरचनात्मक ऑडिट","auth":"नगर निगम","rec":"none","due":300,"status":"pending","note":"30 साल पुरानी इमारतों के लिए अनिवार्य।"}
  ]$j$::jsonb);
END
$fn$;

CREATE FUNCTION private.demo_v2_maintenance(p_ctx jsonb, p_reset_day date)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $fn$
BEGIN
  IF p_ctx->>'slug' = 'green-meadows' THEN
    PERFORM private.demo_v2_maintenance_gm(p_ctx, p_reset_day);
  ELSIF p_ctx->>'slug' = 'gulmohar' THEN
    PERFORM private.demo_v2_maintenance_gul(p_ctx, p_reset_day);
  END IF;
  PERFORM private.demo_v2_act_as_service();
END
$fn$;

DO $revoke$
DECLARE fn regprocedure;
BEGIN
  FOR fn IN SELECT p.oid::regprocedure FROM pg_catalog.pg_proc AS p
    WHERE p.pronamespace = 'private'::regnamespace AND p.proname LIKE 'demo\_v2\_maintenance%'
  LOOP
    EXECUTE pg_catalog.format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated, service_role', fn);
  END LOOP;
END
$revoke$;
