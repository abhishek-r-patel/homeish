-- Gate group of the demo seed v2: visitors, deliveries (with custody), gate activity
-- and gate contacts. Rows are inserted in their final state because the update
-- triggers stamp clock time and auth.uid(); capture triggers on visitor_entries and
-- delivery_entries write the gate_activity_events facts, so they are not inserted here.

CREATE OR REPLACE FUNCTION private.demo_v2_gate_rnd(p_seed text, p_mod integer)
RETURNS integer
LANGUAGE sql
IMMUTABLE
SET search_path = ''
AS $$
  SELECT (pg_catalog.abs(pg_catalog.hashtext(p_seed)::bigint) % p_mod)::integer
$$;
REVOKE ALL ON FUNCTION private.demo_v2_gate_rnd(text, integer)
  FROM PUBLIC, anon, authenticated, service_role;

-- Roster slot by IST shift: 06-14 first, 14-22 second, night third; the fourth guard
-- covers day shifts on Sundays and Wednesdays (weekly offs).
CREATE OR REPLACE FUNCTION private.demo_v2_gate_shift(p_at timestamptz)
RETURNS integer
LANGUAGE sql
IMMUTABLE
SET search_path = ''
AS $$
  SELECT CASE
    WHEN h >= 6 AND h < 14 AND dow IN (3, 7) THEN 4
    WHEN h >= 6 AND h < 14 THEN 1
    WHEN h >= 14 AND h < 22 THEN 2
    ELSE 3
  END
  FROM (
    SELECT pg_catalog.date_part('hour', p_at AT TIME ZONE 'Asia/Kolkata')::integer AS h,
      pg_catalog.date_part('isodow', p_at AT TIME ZONE 'Asia/Kolkata')::integer AS dow
  ) AS t
$$;
REVOKE ALL ON FUNCTION private.demo_v2_gate_shift(timestamptz)
  FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION private.demo_v2_gate_ev(
  p_soc uuid, p_entry uuid, p_action text, p_actor uuid, p_guard uuid,
  p_ver integer, p_at timestamptz, p_before jsonb, p_after jsonb, p_client uuid
)
RETURNS void
LANGUAGE sql
SET search_path = ''
AS $$
  INSERT INTO public.delivery_events (
    society_id, entry_id, action, actor_id, guard_id, before_location,
    after_location, entry_version, client_request_id, result_reference, created_at
  ) VALUES (
    p_soc, p_entry, p_action, p_actor, p_guard, p_before, p_after, p_ver,
    p_client, pg_catalog.gen_random_uuid()::text, p_at
  )
$$;
REVOKE ALL ON FUNCTION private.demo_v2_gate_ev(uuid, uuid, text, uuid, uuid, integer, timestamptz, jsonb, jsonb, uuid)
  FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION private.demo_v2_gate_digest(p_seed text)
RETURNS text
LANGUAGE sql
SET search_path = ''
AS $$
  SELECT pg_catalog.encode(extensions.digest(p_seed || pg_catalog.gen_random_uuid()::text, 'sha256'), 'hex')
$$;
REVOKE ALL ON FUNCTION private.demo_v2_gate_digest(text)
  FROM PUBLIC, anon, authenticated, service_role;


-- Builds one delivery in its final state, mirroring the receipt, pickup, exception,
-- follow-up and reconciliation RPCs: entry, custody events, case, pickup rows,
-- consumed pickup check, createEntry audit, then the household snapshot (after the
-- events so the event notification trigger finds no recipients for history).
CREATE OR REPLACE FUNCTION private.demo_v2_gate_delivery(
  p_soc uuid, p_unit uuid, p_res uuid, p_gu uuid, p_gid uuid, p_company text,
  p_type text, p_person text, p_at timestamptz, p_final text, p_o jsonb DEFAULT '{}'::jsonb
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_id uuid := pg_catalog.gen_random_uuid();
  v_pref text := p_o ->> 'pref';
  v_flow text := p_o ->> 'flow';
  v_admin uuid := (p_o ->> 'admin')::uuid;
  v_desk uuid := (p_o ->> 'desk')::uuid;
  v_shelf uuid := (p_o ->> 'shelf')::uuid;
  v_cgu uuid := COALESCE((p_o ->> 'cgu')::uuid, p_gu);
  v_cgid uuid := COALESCE((p_o ->> 'cgid')::uuid, p_gid);
  v_s1 timestamptz := (p_o ->> 's1')::timestamptz;
  v_s2 timestamptz := (p_o ->> 's2')::timestamptz;
  v_s3 timestamptz := (p_o ->> 's3')::timestamptz;
  v_s4 timestamptz := (p_o ->> 's4')::timestamptz;
  v_evs jsonb := '[]'::jsonb;
  v_ev jsonb;
  v_ver integer := 0;
  v_status text;
  v_create_status text := 'pending_response';
  v_src text;
  v_dby uuid;
  v_dat timestamptz;
  v_resp timestamptz;
  v_ovr text;
  v_refusal text;
  v_trecv timestamptz;
  v_cat timestamptz;
  v_cby uuid;
  v_choice text;
  v_cname text;
  v_hlp timestamptz;
  v_rot timestamptz;
  v_upd_at timestamptz;
  v_upd_by uuid;
  v_check_ver integer;
  v_ck text;
  v_cs text;
  v_cadmin uuid;
  v_csum text;
  v_cfind text;
  v_cout text;
  v_cref text;
  v_catt jsonb := '[]'::jsonb;
  v_cver integer := 1;
  v_copen timestamptz;
  v_cres timestamptz;
  v_custody boolean := p_final IN ('desk_requested', 'left_at_gate', 'collected', 'returned', 'disposed', 'lost', 'refused');
BEGIN
  v_evs := v_evs || pg_catalog.jsonb_build_object('a', 'created', 'u', p_gu, 'g', p_gid, 'v', 0, 't', p_at, 'c', pg_catalog.gen_random_uuid());
  IF p_final = 'pending_response' THEN
    v_status := 'pending_response';
    v_resp := COALESCE((p_o ->> 'respondBy')::timestamptz, p_at + interval '3 minutes');
    v_upd_at := p_at; v_upd_by := p_gu;
  ELSIF v_pref IS NOT NULL THEN
    v_src := 'preference'; v_dat := p_at;
    v_status := CASE v_pref WHEN 'always_allow' THEN 'allowed' ELSE 'desk_requested' END;
    v_create_status := v_status;
    v_upd_at := p_at; v_upd_by := p_gu;
  ELSIF p_final = 'closed' THEN
    v_src := 'guard_override'; v_dat := p_at + interval '5 minutes'; v_dby := p_gu;
    v_resp := p_at + interval '3 minutes';
    v_ovr := p_o ->> 'reason'; v_status := 'closed'; v_ver := 1;
    v_evs := v_evs || pg_catalog.jsonb_build_object('a', 'instruction', 'u', p_gu, 'g', p_gid, 'v', v_ver, 't', v_dat);
    v_upd_at := v_dat; v_upd_by := p_gu;
  ELSE
    v_src := 'resident'; v_dat := p_at + interval '2 minutes'; v_dby := p_res; v_ver := 1;
    v_status := CASE p_final WHEN 'allowed' THEN 'allowed' WHEN 'denied' THEN 'denied' ELSE 'desk_requested' END;
    v_evs := v_evs || pg_catalog.jsonb_build_object('a', 'instruction', 'u', p_res, 'v', v_ver, 't', v_dat);
    v_upd_at := v_dat; v_upd_by := p_res;
  END IF;

  IF p_final = 'refused' THEN
    v_ver := v_ver + 1; v_status := 'refused'; v_refusal := p_o ->> 'reason';
    v_upd_at := v_dat + interval '4 minutes'; v_upd_by := p_gu;
    v_evs := v_evs || pg_catalog.jsonb_build_object('a', 'refused', 'u', p_gu, 'g', p_gid, 'v', v_ver, 't', v_upd_at);
  ELSIF p_final IN ('left_at_gate', 'collected', 'returned', 'disposed', 'lost') THEN
    v_trecv := COALESCE((p_o ->> 'recvAt')::timestamptz, v_dat + interval '3 minutes');
    v_ver := v_ver + 1; v_status := 'left_at_gate';
    v_evs := v_evs || pg_catalog.jsonb_build_object('a', 'received', 'u', p_gu, 'g', p_gid, 'v', v_ver, 't', v_trecv,
      'f', pg_catalog.jsonb_build_object('deskId', v_desk, 'shelfId', v_shelf));
    v_upd_at := v_trecv; v_upd_by := p_gu;
    IF p_o ? 'moveAt' THEN
      v_ver := v_ver + 1;
      v_evs := v_evs || pg_catalog.jsonb_build_object('a', 'moved', 'u', p_gu, 'g', p_gid, 'v', v_ver, 't', p_o ->> 'moveAt',
        'b', pg_catalog.jsonb_build_object('deskId', v_desk, 'shelfId', v_shelf),
        'f', pg_catalog.jsonb_build_object('deskId', v_desk, 'shelfId', p_o ->> 'moveShelf'));
      v_shelf := (p_o ->> 'moveShelf')::uuid;
      v_upd_at := (p_o ->> 'moveAt')::timestamptz;
    END IF;
    IF p_o ? 'rotateAt' THEN
      v_ver := v_ver + 1; v_rot := (p_o ->> 'rotateAt')::timestamptz;
      v_evs := v_evs || pg_catalog.jsonb_build_object('a', 'number_rotated', 'u', p_res, 'v', v_ver, 't', v_rot);
      v_upd_at := v_rot; v_upd_by := p_res;
    END IF;
    IF p_o ? 'helperAt' THEN
      v_ver := v_ver + 1; v_hlp := (p_o ->> 'helperEnds')::timestamptz;
      v_evs := v_evs || pg_catalog.jsonb_build_object('a', 'helper_opened', 'u', p_res, 'v', v_ver, 't', p_o ->> 'helperAt');
      v_upd_at := (p_o ->> 'helperAt')::timestamptz; v_upd_by := p_res;
    END IF;

    IF v_flow IN ('damage_keep', 'damage_return') THEN
      v_ck := 'damage'; v_cs := 'open'; v_csum := 'Damage decision required'; v_copen := v_s1;
      v_ver := v_ver + 1;
      v_evs := v_evs || pg_catalog.jsonb_build_object('a', 'damage_reported', 'u', p_gu, 'g', p_gid, 'v', v_ver, 't', v_s1);
      v_ver := v_ver + 1; v_cver := 2;
      IF v_flow = 'damage_keep' THEN
        v_cs := 'resolved'; v_cout := 'keep'; v_cres := v_s2;
        v_evs := v_evs || pg_catalog.jsonb_build_object('a', 'damage_kept', 'u', p_res, 'v', v_ver, 't', v_s2);
      ELSE
        v_cs := 'investigating'; v_cout := 'return';
        v_evs := v_evs || pg_catalog.jsonb_build_object('a', 'return_requested', 'u', p_res, 'v', v_ver, 't', v_s2);
      END IF;
      v_upd_at := v_s2; v_upd_by := p_res;
    ELSIF v_flow = 'return' THEN
      v_ck := 'return'; v_cs := 'open'; v_csum := p_o ->> 'reason'; v_copen := v_s1;
      v_ver := v_ver + 1;
      v_evs := v_evs || pg_catalog.jsonb_build_object('a', 'return_requested', 'u', p_res, 'v', v_ver, 't', v_s1);
      v_upd_at := v_s1; v_upd_by := p_res;
    ELSIF v_flow = 'dispose' THEN
      v_ck := 'disposal'; v_cs := 'open'; v_csum := p_o ->> 'reason'; v_copen := v_s1;
      v_ver := v_ver + 1; v_upd_at := v_s1; v_upd_by := p_gu;
    ELSIF v_flow IN ('count_lost', 'issue_found', 'loss_open') THEN
      v_ck := CASE v_flow WHEN 'count_lost' THEN 'count_missing' WHEN 'issue_found' THEN 'issue' ELSE 'loss' END;
      v_csum := CASE v_flow WHEN 'count_lost' THEN 'Missing package during signed count' ELSE p_o ->> 'reason' END;
      v_copen := v_s1; v_cs := 'investigating'; v_cadmin := v_admin; v_cver := 2;
      IF p_o ? 'followup' THEN
        v_cver := 3;
        v_catt := pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object(
          'at', v_s3, 'adminId', v_admin, 'text', p_o ->> 'followup'));
      END IF;
      IF v_flow = 'issue_found' THEN
        v_cver := v_cver + 1; v_cs := 'resolved'; v_cout := 'found';
        v_cfind := p_o ->> 'findings'; v_cres := COALESCE(v_s4, v_s3);
      ELSIF v_flow = 'count_lost' THEN
        v_cver := v_cver + 1; v_cs := 'resolved'; v_cout := 'confirmed_loss';
        v_cfind := p_o ->> 'findings'; v_cres := v_s4;
        v_ver := v_ver + 1; v_status := 'lost';
        v_evs := v_evs || pg_catalog.jsonb_build_object('a', 'lost', 'u', v_admin, 'v', v_ver, 't', v_s4);
        v_upd_at := v_s4; v_upd_by := v_admin;
      END IF;
    END IF;

    IF p_final IN ('returned') THEN
      v_ver := v_ver + 1; v_status := 'returned';
      v_cs := 'resolved'; v_cout := 'returned'; v_cfind := p_company; v_cref := p_o ->> 'returnRef';
      v_cres := COALESCE(v_s3, v_s2); v_cver := v_cver + 1;
      v_evs := v_evs || pg_catalog.jsonb_build_object('a', 'returned', 'u', p_gu, 'g', p_gid, 'v', v_ver, 't', v_cres);
      v_upd_at := v_cres; v_upd_by := p_gu;
    ELSIF p_final = 'disposed' THEN
      v_ver := v_ver + 1; v_status := 'disposed';
      v_cs := 'resolved'; v_cout := 'disposed'; v_cres := v_s2; v_cver := 2;
      v_evs := v_evs || pg_catalog.jsonb_build_object('a', 'disposed', 'u', p_gu, 'g', p_gid, 'v', v_ver, 't', v_s2);
      v_upd_at := v_s2; v_upd_by := p_gu;
    ELSIF p_final = 'collected' THEN
      v_check_ver := v_ver;
      v_ver := v_ver + 1; v_status := 'collected';
      v_cat := (p_o ->> 'collectAt')::timestamptz; v_cby := v_cgu;
      v_choice := COALESCE(p_o ->> 'choice', 'member'); v_cname := p_o ->> 'collector';
      v_evs := v_evs || pg_catalog.jsonb_build_object('a', 'collected', 'u', v_cgu, 'g', v_cgid, 'v', v_ver, 't', v_cat,
        'c', pg_catalog.gen_random_uuid());
      v_upd_at := v_cat; v_upd_by := v_cgu;
    END IF;
  END IF;
  IF v_status IS DISTINCT FROM p_final THEN
    RAISE EXCEPTION 'demo_v2_gate_delivery: % ended as %', p_final, v_status;
  END IF;

  INSERT INTO public.delivery_entries (
    id, society_id, created_at, created_by, updated_at, updated_by, unit_id, company,
    delivery_person, delivery_type, status, client_request_id, respond_by,
    decision_source, decided_by, decided_at, override_reason, handled_by_guard_id,
    received_at, collected_at, collected_by, custody_format_version, physical_reference,
    current_desk_id, current_shelf_id, receiving_guard_id, received_condition,
    refusal_reason, custody_version, collected_choice, collector_name, helper_window_ends_at
  ) VALUES (
    v_id, p_soc, p_at, p_gu, v_upd_at, v_upd_by, p_unit, p_company,
    p_person, p_type, v_status, pg_catalog.gen_random_uuid(), v_resp,
    v_src, v_dby, v_dat, v_ovr, p_gid,
    v_trecv, v_cat, v_cby, 1, CASE WHEN v_trecv IS NOT NULL THEN p_o ->> 'ref' END,
    CASE WHEN v_trecv IS NOT NULL THEN v_desk END, CASE WHEN v_trecv IS NOT NULL THEN v_shelf END,
    CASE WHEN v_trecv IS NOT NULL THEN p_gid END,
    CASE WHEN v_trecv IS NOT NULL THEN COALESCE(p_o ->> 'cond', 'Sealed') END,
    v_refusal, v_ver, v_choice, v_cname, v_hlp
  );

  FOR v_ev IN SELECT value FROM pg_catalog.jsonb_array_elements(v_evs) LOOP
    PERFORM private.demo_v2_gate_ev(
      p_soc, v_id, v_ev ->> 'a', (v_ev ->> 'u')::uuid, (v_ev ->> 'g')::uuid,
      (v_ev ->> 'v')::integer, (v_ev ->> 't')::timestamptz, v_ev -> 'b', v_ev -> 'f',
      (v_ev ->> 'c')::uuid
    );
  END LOOP;

  IF v_ck IS NOT NULL THEN
    INSERT INTO public.delivery_cases (
      society_id, entry_id, kind, state, assigned_admin_id, summary, findings,
      outcome, return_reference, contact_attempts, version, opened_at, resolved_at
    ) VALUES (
      p_soc, v_id, v_ck, v_cs, v_cadmin, v_csum, v_cfind, v_cout, v_cref, v_catt,
      v_cver, v_copen, v_cres
    );
  END IF;

  IF v_status = 'left_at_gate' THEN
    INSERT INTO public.delivery_pickups (
      entry_id, society_id, pickup_number, generation, helper_ends_at, failure_count,
      generated_at, updated_at, last_number_replacement_at
    ) VALUES (
      v_id, p_soc, COALESCE(p_o ->> 'pickup2', p_o ->> 'pickup'),
      CASE WHEN v_rot IS NULL THEN 1 ELSE 2 END, v_hlp, 0,
      COALESCE(v_rot, v_trecv), v_upd_at, v_rot
    );
    IF v_rot IS NOT NULL THEN
      INSERT INTO public.delivery_pickup_number_history (
        society_id, entry_id, pickup_number, generation, retired_at
      ) VALUES (p_soc, v_id, p_o ->> 'pickup', 1, v_rot);
    END IF;
  ELSIF v_status = 'collected' THEN
    INSERT INTO public.delivery_pickup_checks (
      society_id, entry_id, guard_id, session_digest, entry_version, generation,
      desk_id, handle_digest, expires_at, consumed_at, created_at
    ) VALUES (
      p_soc, v_id, v_cgid, private.demo_v2_gate_digest('s' || v_id::text), v_check_ver, 1,
      v_desk, private.demo_v2_gate_digest('h' || v_id::text),
      v_cat - interval '40 seconds' + interval '2 minutes', v_cat, v_cat - interval '40 seconds'
    );
  END IF;

  PERFORM private.demo_v2_audit(
    p_soc, p_gu, 'guard', 'delivery.createEntry', 'delivery_entry', v_id::text, p_at,
    pg_catalog.jsonb_build_object('status', v_create_status, 'custodyVersion', 1)
  );

  IF v_custody THEN
    INSERT INTO public.delivery_household_members (
      society_id, entry_id, occupant_id, membership_id, user_id, snapshot_at
    )
    SELECT occupant.society_id, v_id, occupant.id, occupant.membership_id, membership.user_id, v_dat
    FROM public.unit_occupants AS occupant
    JOIN public.memberships AS membership
      ON membership.id = occupant.membership_id
      AND membership.status = 'active'
      AND membership.roles @> ARRAY['resident']::text[]
    WHERE occupant.society_id = p_soc AND occupant.unit_id = p_unit
      AND occupant.status = 'active'
    ON CONFLICT DO NOTHING;
  END IF;
  RETURN v_id;
END;
$$;
REVOKE ALL ON FUNCTION private.demo_v2_gate_delivery(uuid, uuid, uuid, uuid, uuid, text, text, text, timestamptz, text, jsonb)
  FROM PUBLIC, anon, authenticated, service_role;


-- One visitor entry in its final state. p_status: pending, approved, denied, expired,
-- checked_in, checked_out (resident decided walk-ins) or pre_in / pre_out (pass holder).
CREATE OR REPLACE FUNCTION private.demo_v2_gate_visit(
  p_soc uuid, p_unit uuid, p_res uuid, p_gu uuid, p_gid uuid, p_ogu uuid, p_ogid uuid,
  p_name text, p_phone text, p_purpose text, p_veh text, p_people integer,
  p_at timestamptz, p_status text, p_stay integer, p_pass uuid DEFAULT NULL,
  p_respond_by timestamptz DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_id uuid := pg_catalog.gen_random_uuid();
  v_pre boolean := p_status IN ('pre_in', 'pre_out');
  v_dec timestamptz := CASE WHEN p_status IN ('pre_in', 'pre_out') THEN p_at
    WHEN p_status IN ('pending', 'expired') THEN NULL
    ELSE p_at + pg_catalog.make_interval(mins => 1 + private.demo_v2_gate_rnd(p_name || p_at::text, 3)) END;
  v_in timestamptz;
  v_out timestamptz;
  v_upd timestamptz;
  v_upd_by uuid;
BEGIN
  IF p_status IN ('checked_in', 'checked_out') THEN
    v_in := v_dec + interval '1 minute';
  ELSIF v_pre THEN
    v_in := p_at;
  END IF;
  IF p_status IN ('checked_out', 'pre_out') THEN
    v_out := v_in + pg_catalog.make_interval(mins => p_stay);
  END IF;
  v_upd := COALESCE(v_out, v_in, v_dec, p_at + interval '5 minutes');
  v_upd_by := CASE
    WHEN v_out IS NOT NULL THEN p_ogu
    WHEN v_in IS NOT NULL THEN p_gu
    WHEN p_status IN ('approved', 'denied') THEN p_res
    WHEN p_status = 'pending' THEN p_gu
  END;
  INSERT INTO public.visitor_entries (
    id, society_id, created_at, created_by, updated_at, updated_by, unit_id, visitor_name,
    visitor_phone, purpose, vehicle_no, people_count, source, pre_approval_id,
    client_request_id, status, respond_by, decision_source, decided_by, decided_at,
    handled_by_guard_id, checked_in_at, checked_out_at, checked_out_by_guard_id
  ) VALUES (
    v_id, p_soc, p_at, p_gu, v_upd, v_upd_by, p_unit, p_name,
    p_phone, p_purpose, p_veh, COALESCE(p_people, 1),
    CASE WHEN v_pre THEN 'pre_approved' ELSE 'walk_in' END, p_pass,
    pg_catalog.gen_random_uuid(),
    CASE p_status WHEN 'pre_in' THEN 'checked_in' WHEN 'pre_out' THEN 'checked_out' ELSE p_status END,
    CASE WHEN v_pre THEN NULL ELSE COALESCE(p_respond_by, p_at + interval '5 minutes') END,
    CASE WHEN v_pre THEN 'pre_approved' WHEN v_dec IS NOT NULL THEN 'resident' END,
    CASE WHEN v_pre OR v_dec IS NULL THEN NULL ELSE p_res END,
    v_dec, p_gid, v_in, v_out, CASE WHEN v_out IS NOT NULL THEN p_ogid END
  );
  RETURN v_id;
END;
$$;
REVOKE ALL ON FUNCTION private.demo_v2_gate_visit(uuid, uuid, uuid, uuid, uuid, uuid, uuid, text, text, text, text, integer, timestamptz, text, integer, uuid, timestamptz)
  FROM PUBLIC, anon, authenticated, service_role;


CREATE OR REPLACE FUNCTION private.demo_v2_gate(p_ctx jsonb, p_reset_day date)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_soc uuid := (p_ctx ->> 'societyId')::uuid;
  v_hi boolean := pg_catalog.left(COALESCE(p_ctx ->> 'language', 'en'), 2) = 'hi';
  v_big boolean := COALESCE(p_ctx ->> 'gateMode', 'individual') = 'individual';
  v_pb integer := (p_ctx ->> 'phoneBase')::integer;
  v_admin uuid := (p_ctx -> 'admin' ->> 'userId')::uuid;
  v_admin_m uuid := (p_ctx -> 'admin' ->> 'membershipId')::uuid;
  g_u uuid[];
  g_r uuid[];
  v_ng integer;
  u_id uuid[];
  u_usr uuid[];
  u_name text[];
  u_num text[];
  u_fam text[];
  v_nu integer;
  v_own_u uuid; v_own_usr uuid; v_own_name text; v_own_m uuid; v_own_fam text;
  v_ten_u uuid; v_ten_usr uuid; v_ten_name text; v_ten_m uuid; v_ten_occ uuid; v_ten_start date;
  v_tfam_m uuid; v_tfam_usr uuid; v_tfam_name text; v_land_m uuid; v_land_usr uuid;
  v_prefs jsonb := '{}'::jsonb;
  v_desk1 uuid; v_desk2 uuid; v_sh_gen uuid; v_sh_rack uuid; v_sh_cold uuid; v_sh2 uuid;
  v_cut timestamptz;
  v_t timestamptz; v_t2 timestamptz; v_t3 timestamptz;
  v_id uuid; v_id2 uuid; v_pass uuid;
  v_seq integer := 0;
  v_pseq integer := 0;
  v_dseq integer := 0;
  v_key text;
  v_day date;
  v_dow integer;
  v_n integer;
  v_k integer;
  v_r integer;
  v_kind text;
  v_name text;
  v_veh text;
  v_people integer;
  v_gi integer;
  v_go integer;
  v_status text;
  v_stay integer;
  v_unit uuid; v_usr uuid; v_uname text;
  v_co text; v_type text; v_person text; v_final text; v_o jsonb; v_pref text;
  v_h integer;
  v_ids uuid[];
  v_count uuid;
  v_cnt integer;
  v_rows jsonb;
  v_guests text[];
  v_cabs text[];
  v_services text[];
  v_officials text[];
  v_others text[];
  v_riders text[];
  v_companies text[] := ARRAY['Amazon', 'Amazon', 'Amazon', 'Flipkart', 'Flipkart', 'Swiggy', 'Swiggy',
    'Zomato', 'Zomato', 'Blue Dart', 'Delhivery', 'Delhivery', 'BigBasket', 'Zepto', 'Zepto', 'Myntra',
    'Ekart', 'DTDC'];
  v_hours integer[] := ARRAY[8, 9, 10, 11, 12, 13, 15, 16, 17, 17, 18, 18, 19, 19, 19, 20, 20, 20, 21, 21];
  v_state text := CASE WHEN v_hi THEN 'MH12' ELSE 'KA0' END;
BEGIN
  -- Guards: shared-mode societies use one gate login, so every action is by the
  -- first guard user while the roster name on duty rotates.
  SELECT pg_catalog.array_agg((g.value ->> 'userId')::uuid ORDER BY g.ord),
    pg_catalog.array_agg((g.value ->> 'rosterId')::uuid ORDER BY g.ord)
  INTO g_u, g_r
  FROM pg_catalog.jsonb_array_elements(p_ctx -> 'guards') WITH ORDINALITY AS g(value, ord);
  v_ng := pg_catalog.cardinality(g_r);
  IF NOT v_big THEN
    g_u := pg_catalog.array_fill(g_u[1], ARRAY[v_ng]);
  END IF;

  SELECT pg_catalog.array_agg((u.value ->> 'id')::uuid ORDER BY u.ord),
    pg_catalog.array_agg((u.value -> 'primary' ->> 'userId')::uuid ORDER BY u.ord),
    pg_catalog.array_agg(u.value -> 'primary' ->> 'name' ORDER BY u.ord),
    pg_catalog.array_agg(u.value ->> 'number' ORDER BY u.ord),
    pg_catalog.array_agg(CASE WHEN pg_catalog.jsonb_typeof(u.value -> 'family') = 'object'
      THEN u.value -> 'family' ->> 'name' END ORDER BY u.ord)
  INTO u_id, u_usr, u_name, u_num, u_fam
  FROM pg_catalog.jsonb_array_elements(p_ctx -> 'units') WITH ORDINALITY AS u(value, ord)
  WHERE u.value ->> 'occupancy' <> 'vacant'
    AND pg_catalog.jsonb_typeof(u.value -> 'primary') = 'object'
    AND NOT EXISTS (
      SELECT 1 FROM public.away_periods AS away
      WHERE away.society_id = v_soc AND away.unit_id = (u.value ->> 'id')::uuid
    );
  v_nu := pg_catalog.cardinality(u_id);

  SELECT (u.value ->> 'id')::uuid, (u.value -> 'primary' ->> 'userId')::uuid,
    u.value -> 'primary' ->> 'name', (u.value -> 'primary' ->> 'membershipId')::uuid,
    CASE WHEN pg_catalog.jsonb_typeof(u.value -> 'family') = 'object' THEN u.value -> 'family' ->> 'name' END
  INTO v_own_u, v_own_usr, v_own_name, v_own_m, v_own_fam
  FROM pg_catalog.jsonb_array_elements(p_ctx -> 'units') AS u(value)
  WHERE u.value -> 'primary' ->> 'userId' = p_ctx -> 'residentOwner' ->> 'userId';

  SELECT (u.value ->> 'id')::uuid, (u.value -> 'primary' ->> 'userId')::uuid,
    u.value -> 'primary' ->> 'name', (u.value -> 'primary' ->> 'membershipId')::uuid,
    (u.value -> 'primary' ->> 'occupantId')::uuid, (u.value ->> 'startedOn')::date,
    (u.value -> 'family' ->> 'membershipId')::uuid, (u.value -> 'family' ->> 'userId')::uuid,
    u.value -> 'family' ->> 'name',
    (u.value -> 'landlord' ->> 'membershipId')::uuid, (u.value -> 'landlord' ->> 'userId')::uuid
  INTO v_ten_u, v_ten_usr, v_ten_name, v_ten_m, v_ten_occ, v_ten_start,
    v_tfam_m, v_tfam_usr, v_tfam_name, v_land_m, v_land_usr
  FROM pg_catalog.jsonb_array_elements(p_ctx -> 'units') AS u(value)
  WHERE u.value -> 'primary' ->> 'userId' = p_ctx -> 'tenant' ->> 'userId';

  IF v_hi THEN
    v_guests := ARRAY['अनीता देशपांडे', 'विक्रम राव', 'सुनीता अय्यर', 'मनोज कुलकर्णी', 'दीपा नायर',
      'अर्जुन मेनन', 'कविता रेड्डी', 'संजय गुप्ता', 'मीरा जोशी', 'फरहान कुरैशी', 'लक्ष्मी प्रसाद',
      'रोहित भट', 'स्वाति पाटिल', 'अमोल गायकवाड़'];
    v_cabs := ARRAY['उबर ड्राइवर - रवि', 'ओला ड्राइवर - शंकर', 'उबर ड्राइवर - महेश', 'रैपिडो - अजय',
      'ओला ड्राइवर - दत्ता', 'उबर ड्राइवर - सलीम'];
    v_services := ARRAY['प्लंबर - वेंकटेश', 'इलेक्ट्रीशियन - गणेश', 'एयरटेल फाइबर तकनीशियन',
      'कीट नियंत्रण - सुरेश', 'बढ़ई - बाबू', 'अर्बन कंपनी - सलीम (एसी सर्विस)', 'आरओ सर्विस - प्रकाश'];
    v_officials := ARRAY['एमएसईडीसीएल मीटर रीडर', 'एमएनजीएल गैस मीटर रीडर', 'पुणे महानगरपालिका सर्वे कर्मी'];
    v_others := ARRAY['फर्नीचर डिलीवरी टीम', 'पैकर्स एंड मूवर्स सर्वे', 'किराने वाला - भाऊ'];
    v_riders := ARRAY['सचिन', 'अमित', 'राहुल', 'इरफ़ान', 'विजय', 'दीपक', 'सागर', 'नितिन'];
  ELSE
    v_guests := ARRAY['Anita Deshpande', 'Vikram Rao', 'Sunita Iyer', 'Manoj Kulkarni', 'Deepa Nair',
      'Arjun Menon', 'Kavitha Reddy', 'Sanjay Gupta', 'Meera Joshi', 'Farhan Qureshi', 'Lakshmi Prasad',
      'Rohit Bhat', 'Nisha Shetty', 'Gaurav Malhotra', 'Shreya Hegde', 'Aditya Kamath'];
    v_cabs := ARRAY['Uber driver - Ravi', 'Ola driver - Shankar', 'Uber driver - Mahesh', 'Rapido - Ajay',
      'Ola driver - Manjunath', 'Uber driver - Syed'];
    v_services := ARRAY['Plumber - Venkatesh', 'Electrician - Ganesh', 'Airtel fibre technician',
      'Pest control - Suresh', 'Carpenter - Babu', 'Urban Company - Salim (AC service)', 'RO service - Prakash'];
    v_officials := ARRAY['BESCOM meter reader', 'BWSSB water meter reader', 'BBMP property survey staff'];
    v_others := ARRAY['Furniture delivery crew', 'Packers and movers survey', 'Kirana shop - Anand'];
    v_riders := ARRAY['Naveen', 'Kiran', 'Mohammed Asif', 'Raju', 'Santosh', 'Vinay', 'Prakash', 'Darshan'];
  END IF;

  -- Gate contacts shown to residents.
  v_t := private.demo_v2_at(p_reset_day, 60, '10:15');
  INSERT INTO public.society_gate_contacts (society_id, label, phone, sort_order, created_at, created_by, updated_at, updated_by)
  VALUES
    (v_soc, CASE WHEN v_hi THEN 'मुख्य गेट' ELSE 'Main gate' END, private.demo_v2_phone(v_pb + 6995), 0, v_t, v_admin, v_t, v_admin),
    (v_soc, CASE WHEN v_hi THEN 'सर्विस गेट इंटरकॉम' ELSE 'Service gate intercom' END, private.demo_v2_phone(v_pb + 6996), 1, v_t, v_admin, v_t, v_admin),
    (v_soc, CASE WHEN v_hi THEN 'सुरक्षा पर्यवेक्षक' ELSE 'Security supervisor' END, private.demo_v2_phone(v_pb + 6997), 2, v_t, v_admin, v_t, v_admin);
  SELECT pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('label', c.label, 'phone', c.phone, 'sort_order', c.sort_order) ORDER BY c.sort_order)
  INTO v_rows FROM public.society_gate_contacts AS c WHERE c.society_id = v_soc;
  PERFORM private.demo_v2_audit(v_soc, v_admin, 'admin', 'society.gate_contacts.updated', 'society', v_soc::text, v_t,
    pg_catalog.jsonb_build_object('contacts', v_rows), pg_catalog.jsonb_build_object('contacts', '[]'::jsonb));

  -- Delivery custody: cutover, desks and shelves (what custody activation creates,
  -- plus the extra racks the admin added later).
  v_cut := private.demo_v2_at(p_reset_day, 60, '10:30');
  INSERT INTO public.delivery_custody_cutovers (society_id, cutover_at, activated_by) VALUES (v_soc, v_cut, v_admin);
  INSERT INTO public.delivery_desks (society_id, created_at, updated_at, updated_by, name)
  VALUES (v_soc, v_cut, v_cut, v_admin, CASE WHEN v_hi THEN 'मुख्य गेट' ELSE 'Main Gate' END) RETURNING id INTO v_desk1;
  INSERT INTO public.delivery_shelves (society_id, desk_id, created_at, updated_at, updated_by, name)
  VALUES (v_soc, v_desk1, v_cut, v_cut, v_admin, CASE WHEN v_hi THEN 'सामान्य' ELSE 'General' END) RETURNING id INTO v_sh_gen;
  PERFORM private.demo_v2_audit(v_soc, v_admin, 'admin', 'delivery.custody.activate', 'delivery_custody', v_soc::text, v_cut,
    pg_catalog.jsonb_build_object('deskId', v_desk1, 'shelfId', v_sh_gen));
  v_t := private.demo_v2_at(p_reset_day, 58, '11:00');
  INSERT INTO public.delivery_shelves (society_id, desk_id, created_at, updated_at, updated_by, name)
  VALUES (v_soc, v_desk1, v_t, v_t, v_admin, CASE WHEN v_hi THEN 'रैक ए - पार्सल' ELSE 'Rack A - Parcels' END) RETURNING id INTO v_sh_rack;
  IF v_big THEN
    INSERT INTO public.delivery_shelves (society_id, desk_id, created_at, updated_at, updated_by, name)
    VALUES (v_soc, v_desk1, v_t, v_t, v_admin, 'Cold shelf - Food') RETURNING id INTO v_sh_cold;
    INSERT INTO public.delivery_desks (society_id, created_at, updated_at, updated_by, name)
    VALUES (v_soc, v_t, v_t, v_admin, 'Clubhouse Reception') RETURNING id INTO v_desk2;
    INSERT INTO public.delivery_shelves (society_id, desk_id, created_at, updated_at, updated_by, name)
    VALUES (v_soc, v_desk2, v_t, v_t, v_admin, 'General') RETURNING id INTO v_sh2;
  ELSE
    v_sh_cold := v_sh_rack; v_desk2 := v_desk1; v_sh2 := v_sh_rack;
  END IF;

  -- Blacklist: two active entries and one removed after a dispute was settled.
  v_t := private.demo_v2_at(p_reset_day, 19, '11:20');
  INSERT INTO public.visitor_blacklist (society_id, created_at, created_by, updated_at, updated_by, phone, name, reason, active)
  VALUES (v_soc, v_t, v_admin, v_t, v_admin, private.demo_v2_phone(v_pb + 6990),
    CASE WHEN v_hi THEN 'रवि (घर-घर बिक्री)' ELSE 'Ravi (door-to-door sales)' END,
    CASE WHEN v_hi THEN 'निवासियों के मना करने के बाद भी बार-बार वाटर प्यूरीफायर बेचने आता रहा।'
      ELSE 'Kept returning to sell water purifiers after residents declined.' END, true)
  RETURNING id INTO v_id;
  PERFORM private.demo_v2_audit(v_soc, v_admin, 'admin', 'visitor.blacklist.add', 'visitor_blacklist', v_id::text, v_t);
  v_t := private.demo_v2_at(p_reset_day, 33, '16:05');
  INSERT INTO public.visitor_blacklist (society_id, created_at, created_by, updated_at, updated_by, phone, name, reason, active)
  VALUES (v_soc, v_t, v_admin, v_t, v_admin, private.demo_v2_phone(v_pb + 6991),
    CASE WHEN v_hi THEN 'कूरियर बनकर फोन करने वाला अज्ञात व्यक्ति' ELSE 'Unknown caller posing as courier' END,
    CASE WHEN v_hi THEN 'डिलीवरी के नाम पर गार्ड से निवासियों का ओटीपी माँगा।'
      ELSE 'Asked the guard for residents'' OTPs claiming a pending delivery.' END, true)
  RETURNING id INTO v_id;
  PERFORM private.demo_v2_audit(v_soc, v_admin, 'admin', 'visitor.blacklist.add', 'visitor_blacklist', v_id::text, v_t);
  v_t := private.demo_v2_at(p_reset_day, 40, '12:40');
  v_t2 := private.demo_v2_at(p_reset_day, 8, '18:10');
  INSERT INTO public.visitor_blacklist (society_id, created_at, created_by, updated_at, updated_by, phone, name, reason, active)
  VALUES (v_soc, v_t, v_admin, v_t2, v_admin, private.demo_v2_phone(v_pb + 6992),
    CASE WHEN v_hi THEN 'सुरेश (पूर्व कार क्लीनर)' ELSE 'Suresh (former car cleaner)' END,
    CASE WHEN v_hi THEN 'बकाया भुगतान का विवाद; बाद में निवासियों से समझौता हो गया।'
      ELSE 'Dispute over unpaid dues; later settled with residents.' END, false)
  RETURNING id INTO v_id;
  PERFORM private.demo_v2_audit(v_soc, v_admin, 'admin', 'visitor.blacklist.add', 'visitor_blacklist', v_id::text, v_t);
  PERFORM private.demo_v2_audit(v_soc, v_admin, 'admin', 'visitor.blacklist.remove', 'visitor_blacklist', v_id::text, v_t2);

  -- Delivery preferences (set before the history window).
  v_t := private.demo_v2_at(p_reset_day, 50, '20:15');
  v_prefs := pg_catalog.jsonb_build_object(v_ten_u::text, 'always_leave_at_gate', v_own_u::text, 'ask',
    u_id[7]::text, 'always_allow');
  IF v_big THEN
    v_prefs := v_prefs || pg_catalog.jsonb_build_object(u_id[15]::text, 'always_leave_at_gate', u_id[23]::text, 'always_allow');
  END IF;
  FOR v_key, v_pref IN SELECT key, value #>> '{}' FROM pg_catalog.jsonb_each(v_prefs) LOOP
    SELECT u_usr[i] INTO v_usr FROM pg_catalog.generate_subscripts(u_id, 1) AS i WHERE u_id[i] = v_key::uuid;
    INSERT INTO public.delivery_preferences (society_id, unit_id, rule, updated_at, updated_by)
    VALUES (v_soc, v_key::uuid, v_pref, v_t, v_usr);
    PERFORM private.demo_v2_audit(v_soc, v_usr, 'resident', 'delivery.preference.update', 'delivery_preference', v_key, v_t,
      pg_catalog.jsonb_build_object('rule', v_pref),
      pg_catalog.jsonb_build_object('rule', CASE WHEN v_pref = 'ask' THEN 'always_allow' ELSE 'ask' END));
    v_t := v_t + interval '7 minutes';
  END LOOP;
  v_prefs := v_prefs - v_own_u::text;


  -- Visitor history: ~45 days, heavier on evenings and weekends.
  FOR d IN REVERSE 45..1 LOOP
    v_day := p_reset_day - d;
    v_dow := pg_catalog.date_part('isodow', v_day)::integer;
    v_n := CASE WHEN v_big THEN 8 ELSE 3 END
      + CASE WHEN v_dow >= 6 THEN CASE WHEN v_big THEN 5 ELSE 2 END ELSE 0 END
      + private.demo_v2_gate_rnd(v_soc::text || ':vn:' || d, 3);
    FOR i IN 1..v_n LOOP
      v_seq := v_seq + 1;
      v_key := v_soc::text || ':v:' || d || ':' || i;
      v_t := private.demo_v2_at(p_reset_day, d, pg_catalog.make_time(
        v_hours[1 + private.demo_v2_gate_rnd(v_key || 'h', 20)], private.demo_v2_gate_rnd(v_key || 'm', 60), 0));
      v_k := 1 + private.demo_v2_gate_rnd(v_key || 'u', v_nu);
      v_r := private.demo_v2_gate_rnd(v_key || 'k', 100);
      v_kind := CASE WHEN v_r < 42 THEN 'guest' WHEN v_r < 67 THEN 'cab' WHEN v_r < 90 THEN 'service'
        WHEN v_r < 95 THEN 'official' ELSE 'other' END;
      v_name := CASE v_kind
        WHEN 'guest' THEN v_guests[1 + private.demo_v2_gate_rnd(v_key || 'n', pg_catalog.cardinality(v_guests))]
        WHEN 'cab' THEN v_cabs[1 + private.demo_v2_gate_rnd(v_key || 'n', pg_catalog.cardinality(v_cabs))]
        WHEN 'service' THEN v_services[1 + private.demo_v2_gate_rnd(v_key || 'n', pg_catalog.cardinality(v_services))]
        WHEN 'official' THEN v_officials[1 + private.demo_v2_gate_rnd(v_key || 'n', pg_catalog.cardinality(v_officials))]
        ELSE v_others[1 + private.demo_v2_gate_rnd(v_key || 'n', pg_catalog.cardinality(v_others))] END;
      v_veh := CASE WHEN v_kind = 'cab' OR (v_kind = 'guest' AND private.demo_v2_gate_rnd(v_key || 'vv', 10) < 3)
        THEN v_state || CASE WHEN v_hi THEN '' ELSE (1 + private.demo_v2_gate_rnd(v_key || 'v1', 5))::text END
          || pg_catalog.chr(65 + private.demo_v2_gate_rnd(v_key || 'v2', 26))
          || pg_catalog.chr(65 + private.demo_v2_gate_rnd(v_key || 'v3', 26))
          || pg_catalog.lpad(private.demo_v2_gate_rnd(v_key || 'v4', 10000)::text, 4, '0') END;
      v_people := CASE WHEN v_kind = 'guest' THEN 1 + private.demo_v2_gate_rnd(v_key || 'p', 4) ELSE 1 END;
      v_stay := CASE v_kind WHEN 'guest' THEN 45 + private.demo_v2_gate_rnd(v_key || 's', 200)
        WHEN 'cab' THEN 2 + private.demo_v2_gate_rnd(v_key || 's', 8)
        WHEN 'service' THEN 30 + private.demo_v2_gate_rnd(v_key || 's', 100)
        WHEN 'official' THEN 10 + private.demo_v2_gate_rnd(v_key || 's', 30)
        ELSE 15 + private.demo_v2_gate_rnd(v_key || 's', 40) END;
      v_r := private.demo_v2_gate_rnd(v_key || 'o', 100);
      v_status := CASE WHEN v_kind = 'guest' AND v_r < 35 THEN 'pre_out'
        WHEN v_r < 8 THEN 'denied' WHEN v_r < 13 THEN 'expired' WHEN v_r < 15 THEN 'approved'
        ELSE 'checked_out' END;
      v_gi := ((private.demo_v2_gate_shift(v_t) - 1) % v_ng) + 1;
      v_go := ((private.demo_v2_gate_shift(v_t + pg_catalog.make_interval(mins => v_stay + 4)) - 1) % v_ng) + 1;
      v_pass := NULL;
      IF v_status = 'pre_out' THEN
        v_pseq := v_pseq + 1;
        v_t2 := v_t - pg_catalog.make_interval(hours => 3 + private.demo_v2_gate_rnd(v_key || 'pc', 40));
        INSERT INTO public.visitor_pre_approvals (
          society_id, created_at, created_by, updated_at, updated_by, unit_id, visitor_name,
          valid_from, valid_to, vehicle_no, code, status, used_at
        ) VALUES (
          v_soc, v_t2, u_usr[v_k], v_t, g_u[v_gi], u_id[v_k], v_name,
          v_t2, v_t + interval '4 hours', v_veh,
          ((v_pseq * 7393 + 271828) % 900000 + 100000)::text, 'used', v_t
        ) RETURNING id INTO v_pass;
        IF private.demo_v2_gate_rnd(v_key || 'sh', 3) = 0 THEN
          PERFORM private.demo_v2_audit(v_soc, u_usr[v_k], 'resident', 'visitor.preapproval.share_started',
            'visitor_pre_approval', v_pass::text, v_t2 + interval '1 minute',
            pg_catalog.jsonb_build_object('channel', CASE WHEN private.demo_v2_gate_rnd(v_key || 'ch', 4) = 0
              THEN 'share_sheet' ELSE 'whatsapp' END, 'visitor_name', v_name));
        END IF;
      END IF;
      PERFORM private.demo_v2_gate_visit(v_soc, u_id[v_k], u_usr[v_k], g_u[v_gi], g_r[v_gi], g_u[v_go], g_r[v_go],
        v_name, private.demo_v2_phone(v_pb + 5000 + (v_seq % 1900)),
        v_kind, v_veh, v_people, v_t, v_status, v_stay, v_pass);
    END LOOP;

    -- Regular visitors who are saved as frequent visitors.
    IF v_big AND v_dow IN (2, 4) THEN
      v_t := private.demo_v2_at(p_reset_day, d, '17:02');
      v_gi := ((private.demo_v2_gate_shift(v_t) - 1) % v_ng) + 1;
      PERFORM private.demo_v2_gate_visit(v_soc, v_own_u, v_own_usr, g_u[v_gi], g_r[v_gi], g_u[v_gi], g_r[v_gi],
        'Sneha Rao', private.demo_v2_phone(v_pb + 6980), 'guest', NULL, 1, v_t, 'checked_out', 60);
    END IF;
    IF NOT v_big AND v_dow = 7 THEN
      v_t := private.demo_v2_at(p_reset_day, d, '11:05');
      v_gi := ((private.demo_v2_gate_shift(v_t) - 1) % v_ng) + 1;
      PERFORM private.demo_v2_gate_visit(v_soc, v_own_u, v_own_usr, g_u[v_gi], g_r[v_gi], g_u[v_gi], g_r[v_gi],
        'सविता कुलकर्णी', private.demo_v2_phone(v_pb + 6980), 'guest', 'MH12DE4471', 2, v_t, 'checked_out', 180);
    END IF;
    IF v_dow = 6 AND d % 2 = 0 THEN
      v_t := private.demo_v2_at(p_reset_day, d, '18:32');
      v_gi := ((private.demo_v2_gate_shift(v_t) - 1) % v_ng) + 1;
      PERFORM private.demo_v2_gate_visit(v_soc, v_ten_u, v_ten_usr, g_u[v_gi], g_r[v_gi], g_u[v_gi], g_r[v_gi],
        CASE WHEN v_hi THEN 'राजेश मिश्रा' ELSE 'Pooja Verma' END, private.demo_v2_phone(v_pb + 6981),
        'guest', CASE WHEN v_hi THEN NULL ELSE 'KA03HM7712' END, 1, v_t, 'checked_out', 150);
    END IF;
  END LOOP;

  -- A walk-in turned away before the admin blacklisted the number.
  v_t := private.demo_v2_at(p_reset_day, 20, '15:10');
  v_gi := ((private.demo_v2_gate_shift(v_t) - 1) % v_ng) + 1;
  PERFORM private.demo_v2_gate_visit(v_soc, u_id[3], u_usr[3], g_u[v_gi], g_r[v_gi], g_u[v_gi], g_r[v_gi],
    CASE WHEN v_hi THEN 'रवि (घर-घर बिक्री)' ELSE 'Ravi (door-to-door sales)' END,
    private.demo_v2_phone(v_pb + 6990), 'other', NULL, 1, v_t, 'denied', 0);

  -- Currently inside on reset day: overnight guests, a night nurse, a late pass holder.
  v_t := private.demo_v2_at(p_reset_day, 1, '20:35');
  v_gi := ((private.demo_v2_gate_shift(v_t) - 1) % v_ng) + 1;
  PERFORM private.demo_v2_gate_visit(v_soc, v_ten_u, v_ten_usr, g_u[v_gi], g_r[v_gi], NULL, NULL,
    v_guests[2], private.demo_v2_phone(v_pb + 6950), 'guest', NULL, 2, v_t, 'checked_in', 0);
  v_t := private.demo_v2_at(p_reset_day, 1, '21:05');
  PERFORM private.demo_v2_gate_visit(v_soc, u_id[10], u_usr[10], g_u[v_gi], g_r[v_gi], NULL, NULL,
    CASE WHEN v_hi THEN 'रात्रि नर्स - मैरी जोसेफ' ELSE 'Night nurse - Mary Joseph' END,
    private.demo_v2_phone(v_pb + 6951), 'service', NULL, 1, v_t, 'checked_in', 0);
  v_t := private.demo_v2_at(p_reset_day, 1, '23:20');
  v_gi := ((private.demo_v2_gate_shift(v_t) - 1) % v_ng) + 1;
  v_pseq := v_pseq + 1;
  INSERT INTO public.visitor_pre_approvals (society_id, created_at, created_by, updated_at, updated_by, unit_id,
    visitor_name, valid_from, valid_to, vehicle_no, code, status, used_at)
  VALUES (v_soc, v_t - interval '5 hours', v_own_usr, v_t, g_u[v_gi], v_own_u, v_guests[5],
    v_t - interval '5 hours', v_t + interval '3 hours', NULL,
    ((v_pseq * 7393 + 271828) % 900000 + 100000)::text, 'used', v_t)
  RETURNING id INTO v_pass;
  PERFORM private.demo_v2_audit(v_soc, v_own_usr, 'resident', 'visitor.preapproval.share_started',
    'visitor_pre_approval', v_pass::text, v_t - interval '299 minutes',
    pg_catalog.jsonb_build_object('channel', 'whatsapp', 'visitor_name', v_guests[5]));
  PERFORM private.demo_v2_gate_visit(v_soc, v_own_u, v_own_usr, g_u[v_gi], g_r[v_gi], NULL, NULL,
    v_guests[5], private.demo_v2_phone(v_pb + 6952), 'guest', NULL, 3, v_t, 'pre_in', 0, v_pass);

  -- Early on reset day: an approved cab not yet at the gate and an airport cab awaiting reply.
  v_t := private.demo_v2_at(p_reset_day, 0, '04:36');
  v_gi := ((private.demo_v2_gate_shift(v_t) - 1) % v_ng) + 1;
  PERFORM private.demo_v2_gate_visit(v_soc, v_own_u, v_own_usr, g_u[v_gi], g_r[v_gi], NULL, NULL,
    v_cabs[2], private.demo_v2_phone(v_pb + 6953), 'cab', v_state || CASE WHEN v_hi THEN '' ELSE '1' END || 'AF5521',
    1, v_t, 'approved', 0);
  v_t := private.demo_v2_at(p_reset_day, 0, '04:41');
  PERFORM private.demo_v2_gate_visit(v_soc, v_ten_u, v_ten_usr, g_u[v_gi], g_r[v_gi], NULL, NULL,
    v_cabs[1], private.demo_v2_phone(v_pb + 6954), 'cab', v_state || CASE WHEN v_hi THEN '' ELSE '3' END || 'BC8810',
    1, v_t, 'pending', 0, NULL, private.demo_v2_at(p_reset_day, 0, '23:00'));

  -- Approved visitor who left without entering, recorded by the guard.
  IF v_big THEN
    v_t := private.demo_v2_at(p_reset_day, 2, '13:10');
    v_gi := ((private.demo_v2_gate_shift(v_t) - 1) % v_ng) + 1;
    v_id := private.demo_v2_gate_visit(v_soc, u_id[12], u_usr[12], g_u[v_gi], g_r[v_gi], NULL, NULL,
      v_others[2], private.demo_v2_phone(v_pb + 6955), 'other', NULL, 1, v_t, 'approved', 0);
    INSERT INTO public.gate_activity_events (society_id, unit_id, source_kind, source_id, fact_key, fact_kind,
      outcome, occurred_at, actor_user_id, guard_id, request_id)
    VALUES (v_soc, u_id[12], 'visitor', v_id, 'manual:left_without_entering', 'left_without_entering',
      'left_at_gate', v_t + interval '15 minutes', g_u[v_gi], g_r[v_gi], pg_catalog.gen_random_uuid()::text);
  END IF;


  -- Passes that were never used: two expired, one cancelled, one for tomorrow.
  FOR i IN 1..2 LOOP
    v_pseq := v_pseq + 1;
    v_k := CASE i WHEN 1 THEN 5 ELSE 9 END;
    v_t := private.demo_v2_at(p_reset_day, 3 + i * 3, '10:00');
    INSERT INTO public.visitor_pre_approvals (society_id, created_at, created_by, updated_at, updated_by, unit_id,
      visitor_name, valid_from, valid_to, code, status)
    VALUES (v_soc, v_t - interval '14 hours', u_usr[v_k], v_t - interval '14 hours', u_usr[v_k], u_id[v_k],
      v_guests[6 + i], v_t, v_t + interval '4 hours', ((v_pseq * 7393 + 271828) % 900000 + 100000)::text, 'active');
  END LOOP;
  v_pseq := v_pseq + 1;
  v_t := private.demo_v2_at(p_reset_day, 4, '09:15');
  INSERT INTO public.visitor_pre_approvals (society_id, created_at, created_by, updated_at, updated_by, unit_id,
    visitor_name, valid_from, valid_to, code, status)
  VALUES (v_soc, v_t, v_ten_usr, v_t + interval '6 hours', v_ten_usr, v_ten_u, v_guests[9],
    v_t + interval '9 hours', v_t + interval '13 hours', ((v_pseq * 7393 + 271828) % 900000 + 100000)::text, 'cancelled');
  v_pseq := v_pseq + 1;
  v_t := private.demo_v2_at(p_reset_day, 1, '19:40');
  INSERT INTO public.visitor_pre_approvals (society_id, created_at, created_by, updated_at, updated_by, unit_id,
    visitor_name, valid_from, valid_to, vehicle_no, code, status)
  VALUES (v_soc, v_t, v_own_usr, v_t, v_own_usr, v_own_u, v_guests[11],
    private.demo_v2_at(p_reset_day, -1, '11:00'), private.demo_v2_at(p_reset_day, -1, '15:00'),
    v_state || CASE WHEN v_hi THEN '' ELSE '5' END || 'MN2290',
    ((v_pseq * 7393 + 271828) % 900000 + 100000)::text, 'active')
  RETURNING id INTO v_pass;
  PERFORM private.demo_v2_audit(v_soc, v_own_usr, 'resident', 'visitor.preapproval.share_started',
    'visitor_pre_approval', v_pass::text, v_t + interval '1 minute',
    pg_catalog.jsonb_build_object('channel', 'whatsapp', 'visitor_name', v_guests[11]));

  -- Frequent visitors, including one the resident later removed.
  v_t := private.demo_v2_at(p_reset_day, 46, '20:10');
  v_name := CASE WHEN v_big THEN 'Sneha Rao' ELSE 'सविता कुलकर्णी' END;
  INSERT INTO public.visitor_frequent_visitors (society_id, created_at, created_by, updated_at, updated_by, unit_id, visitor_name, vehicle_no, last_used_at)
  SELECT v_soc, v_t, v_own_usr, v_t, v_own_usr, v_own_u, v_name, CASE WHEN v_big THEN NULL ELSE 'MH12DE4471' END,
    (SELECT pg_catalog.max(e.created_at) FROM public.visitor_entries AS e
     WHERE e.society_id = v_soc AND e.unit_id = v_own_u AND e.visitor_name = v_name)
  RETURNING id INTO v_id;
  PERFORM private.demo_v2_audit(v_soc, v_own_usr, 'resident', 'visitor.frequent.save', 'visitor_frequent_visitor', v_id::text, v_t);
  v_pseq := v_pseq + 1;
  v_t2 := private.demo_v2_at(p_reset_day, 1, '21:30');
  INSERT INTO public.visitor_pre_approvals (society_id, created_at, created_by, updated_at, updated_by, unit_id,
    visitor_name, valid_from, valid_to, vehicle_no, code, status)
  VALUES (v_soc, v_t2, v_own_usr, v_t2, v_own_usr, v_own_u, v_name,
    private.demo_v2_at(p_reset_day, 0, '16:30'), private.demo_v2_at(p_reset_day, 0, '19:00'),
    CASE WHEN v_big THEN NULL ELSE 'MH12DE4471' END,
    ((v_pseq * 7393 + 271828) % 900000 + 100000)::text, 'active')
  RETURNING id INTO v_pass;
  PERFORM private.demo_v2_audit(v_soc, v_own_usr, 'resident', 'visitor.frequent.pre_approve', 'visitor_frequent_visitor',
    v_id::text, v_t2, pg_catalog.jsonb_build_object('pre_approval_id', v_pass));
  IF v_big THEN
    INSERT INTO public.visitor_frequent_visitors (society_id, created_at, created_by, updated_at, updated_by, unit_id, visitor_name, vehicle_no, last_used_at)
    VALUES (v_soc, v_t + interval '3 minutes', v_own_usr, v_t + interval '3 minutes', v_own_usr, v_own_u,
      'Venkat Raghunathan', 'KA05MN4521', private.demo_v2_at(p_reset_day, 30, '10:40'))
    RETURNING id INTO v_id;
    PERFORM private.demo_v2_audit(v_soc, v_own_usr, 'resident', 'visitor.frequent.save', 'visitor_frequent_visitor', v_id::text, v_t + interval '3 minutes');
  END IF;
  v_t := private.demo_v2_at(p_reset_day, 44, '21:00');
  v_name := CASE WHEN v_hi THEN 'राजेश मिश्रा' ELSE 'Pooja Verma' END;
  INSERT INTO public.visitor_frequent_visitors (society_id, created_at, created_by, updated_at, updated_by, unit_id, visitor_name, vehicle_no, last_used_at)
  SELECT v_soc, v_t, v_ten_usr, v_t, v_ten_usr, v_ten_u, v_name, CASE WHEN v_hi THEN NULL ELSE 'KA03HM7712' END,
    (SELECT pg_catalog.max(e.created_at) FROM public.visitor_entries AS e
     WHERE e.society_id = v_soc AND e.unit_id = v_ten_u AND e.visitor_name = v_name)
  RETURNING id INTO v_id;
  PERFORM private.demo_v2_audit(v_soc, v_ten_usr, 'resident', 'visitor.frequent.save', 'visitor_frequent_visitor', v_id::text, v_t);
  v_id := pg_catalog.gen_random_uuid();
  PERFORM private.demo_v2_audit(v_soc, v_ten_usr, 'resident', 'visitor.frequent.save', 'visitor_frequent_visitor', v_id::text, v_t + interval '2 minutes');
  PERFORM private.demo_v2_audit(v_soc, v_ten_usr, 'resident', 'visitor.frequent.remove', 'visitor_frequent_visitor', v_id::text,
    private.demo_v2_at(p_reset_day, 12, '08:50'));

  -- Delivery history.
  FOR d IN REVERSE 45..1 LOOP
    v_day := p_reset_day - d;
    v_dow := pg_catalog.date_part('isodow', v_day)::integer;
    v_n := CASE WHEN v_big THEN 8 ELSE 3 END
      + CASE WHEN v_dow >= 6 THEN CASE WHEN v_big THEN 3 ELSE 1 END ELSE 0 END
      + private.demo_v2_gate_rnd(v_soc::text || ':dn:' || d, 3);
    FOR i IN 1..v_n LOOP
      v_dseq := v_dseq + 1;
      v_key := v_soc::text || ':d:' || d || ':' || i;
      v_co := v_companies[1 + private.demo_v2_gate_rnd(v_key || 'c', pg_catalog.cardinality(v_companies))];
      v_type := CASE WHEN v_co IN ('Swiggy', 'Zomato') THEN 'food' WHEN v_co IN ('BigBasket', 'Zepto') THEN 'grocery'
        WHEN v_co = 'DTDC' THEN 'other' ELSE 'parcel' END;
      v_r := private.demo_v2_gate_rnd(v_key || 'h', 100);
      v_h := CASE v_type
        WHEN 'food' THEN CASE WHEN v_r < 35 THEN 12 + v_r % 3 ELSE 19 + v_r % 4 END
        WHEN 'grocery' THEN CASE WHEN v_r < 40 THEN 7 + v_r % 3 ELSE 17 + v_r % 4 END
        ELSE 10 + v_r % 10 END;
      v_t := private.demo_v2_at(p_reset_day, d, pg_catalog.make_time(v_h, private.demo_v2_gate_rnd(v_key || 'm', 60), 0));
      v_k := 1 + private.demo_v2_gate_rnd(v_key || 'u', v_nu);
      v_gi := ((private.demo_v2_gate_shift(v_t) - 1) % v_ng) + 1;
      v_person := v_riders[1 + private.demo_v2_gate_rnd(v_key || 'p', pg_catalog.cardinality(v_riders))];
      v_pref := v_prefs ->> u_id[v_k]::text;
      v_r := private.demo_v2_gate_rnd(v_key || 'o', 100);
      v_final := CASE
        WHEN v_pref = 'always_allow' THEN 'allowed'
        WHEN v_pref = 'always_leave_at_gate' THEN 'custody'
        WHEN v_type IN ('food', 'grocery') THEN CASE WHEN v_r < 84 THEN 'allowed' WHEN v_r < 92 THEN 'denied'
          WHEN v_r < 95 THEN 'closed' ELSE 'custody' END
        ELSE CASE WHEN v_r < 40 THEN 'allowed' WHEN v_r < 44 THEN 'denied' WHEN v_r < 46 THEN 'closed'
          WHEN v_r < 48 THEN 'refused' ELSE 'custody' END END;
      v_o := pg_catalog.jsonb_build_object('admin', v_admin);
      IF v_pref IS NOT NULL THEN
        v_o := v_o || pg_catalog.jsonb_build_object('pref', v_pref);
      END IF;
      IF v_final = 'closed' THEN
        v_o := v_o || pg_catalog.jsonb_build_object('reason', CASE WHEN v_hi
          THEN 'फ्लैट से कोई जवाब नहीं मिला; डिलीवरी वाला सामान लेकर लौट गया।'
          ELSE 'No answer from the flat; the delivery person left with the order.' END);
      ELSIF v_final = 'refused' THEN
        v_o := v_o || pg_catalog.jsonb_build_object('reason', CASE WHEN v_hi
          THEN 'कैश ऑन डिलीवरी पार्सल; गेट पर भुगतान नहीं लिया जाता।'
          ELSE 'Cash-on-delivery parcel; the desk does not collect payments.' END);
      ELSIF v_final = 'custody' THEN
        v_t2 := v_t + interval '5 minutes' + pg_catalog.make_interval(hours => 2 + private.demo_v2_gate_rnd(v_key || 'w', 30),
          mins => private.demo_v2_gate_rnd(v_key || 'wm', 60));
        IF v_type IN ('food', 'grocery') THEN
          v_t2 := v_t + pg_catalog.make_interval(mins => 15 + private.demo_v2_gate_rnd(v_key || 'w', 40));
        END IF;
        v_final := CASE WHEN v_t2 < private.demo_v2_at(p_reset_day, 0, '04:30') THEN 'collected' ELSE 'left_at_gate' END;
        v_go := ((private.demo_v2_gate_shift(v_t2) - 1) % v_ng) + 1;
        v_o := v_o || pg_catalog.jsonb_build_object(
          'desk', CASE WHEN v_big AND private.demo_v2_gate_rnd(v_key || 'dk', 10) = 0 THEN v_desk2 ELSE v_desk1 END,
          'ref', 'R' || pg_catalog.to_char(v_day, 'DDMM') || '-' || pg_catalog.lpad(v_dseq::text, 3, '0'),
          'pickup', ((v_dseq * 4241 + 531441) % 900000 + 100000)::text,
          'cond', CASE WHEN v_hi THEN 'सील बंद' ELSE 'Sealed' END,
          'collectAt', v_t2, 'cgu', g_u[v_go], 'cgid', g_r[v_go],
          'collector', CASE WHEN u_fam[v_k] IS NOT NULL AND private.demo_v2_gate_rnd(v_key || 'cl', 3) = 0
            THEN u_fam[v_k] ELSE u_name[v_k] END);
        v_o := v_o || pg_catalog.jsonb_build_object('shelf', CASE
          WHEN (v_o ->> 'desk')::uuid = v_desk2 THEN v_sh2
          WHEN v_type IN ('food', 'grocery') THEN v_sh_cold
          WHEN private.demo_v2_gate_rnd(v_key || 'sf', 2) = 0 THEN v_sh_rack ELSE v_sh_gen END);
      END IF;
      PERFORM private.demo_v2_gate_delivery(v_soc, u_id[v_k], u_usr[v_k], g_u[v_gi], g_r[v_gi], v_co, v_type,
        v_person, v_t, v_final, v_o);
    END LOOP;
  END LOOP;


  -- Delivery lifecycle specials so every status and case kind is present.
  FOR i IN 1..12 LOOP
    v_dseq := v_dseq + 1;
    v_o := pg_catalog.jsonb_build_object('admin', v_admin, 'desk', v_desk1, 'shelf', v_sh_gen,
      'ref', 'R' || pg_catalog.lpad(i::text, 2, '0') || 'X-' || pg_catalog.lpad(v_dseq::text, 3, '0'),
      'pickup', ((v_dseq * 4241 + 531441) % 900000 + 100000)::text,
      'cond', CASE WHEN v_hi THEN 'सील बंद' ELSE 'Sealed' END);
    v_unit := NULL;
    CASE i
    WHEN 1 THEN
      v_k := 4; v_co := 'BigBasket'; v_type := 'grocery'; v_final := 'pending_response';
      v_t := private.demo_v2_at(p_reset_day, 0, '04:35');
      v_o := v_o || pg_catalog.jsonb_build_object('respondBy', private.demo_v2_at(p_reset_day, 0, '23:00'));
    WHEN 2 THEN
      v_unit := v_own_u; v_usr := v_own_usr; v_uname := v_own_name; v_co := 'Amazon'; v_type := 'parcel';
      v_final := 'desk_requested'; v_t := private.demo_v2_at(p_reset_day, 1, '21:50');
    WHEN 3 THEN
      v_k := 6; v_co := 'Myntra'; v_type := 'parcel'; v_final := 'returned';
      v_t := private.demo_v2_at(p_reset_day, 6, '15:20');
      v_o := v_o || pg_catalog.jsonb_build_object('flow', 'return',
        's1', private.demo_v2_at(p_reset_day, 5, '10:00'), 's2', private.demo_v2_at(p_reset_day, 4, '12:30'),
        'reason', CASE WHEN v_hi THEN 'गलत साइज़; मिंत्रा से रिटर्न पिकअप बुक किया।' ELSE 'Wrong size; return pickup booked with Myntra.' END,
        'returnRef', 'MYN-RTN-48213');
    WHEN 4 THEN
      v_k := 8; v_co := 'Amazon'; v_type := 'parcel'; v_final := 'collected';
      v_t := private.demo_v2_at(p_reset_day, 9, '13:40');
      v_o := v_o || pg_catalog.jsonb_build_object('flow', 'damage_keep',
        'cond', CASE WHEN v_hi THEN 'डिब्बा एक कोने से दबा हुआ' ELSE 'Box crushed on one corner' END,
        's1', private.demo_v2_at(p_reset_day, 9, '13:50'), 's2', private.demo_v2_at(p_reset_day, 9, '19:10'),
        'collectAt', private.demo_v2_at(p_reset_day, 9, '19:30'));
    WHEN 5 THEN
      v_unit := v_ten_u; v_usr := v_ten_usr; v_uname := v_ten_name; v_co := 'Flipkart'; v_type := 'parcel';
      v_final := 'returned'; v_t := private.demo_v2_at(p_reset_day, 12, '11:15');
      v_o := v_o || pg_catalog.jsonb_build_object('flow', 'damage_return',
        'cond', CASE WHEN v_hi THEN 'बाहरी डिब्बा फटा हुआ, अंदर सामान खड़क रहा है' ELSE 'Outer box torn, item rattling inside' END,
        's1', private.demo_v2_at(p_reset_day, 12, '11:25'), 's2', private.demo_v2_at(p_reset_day, 12, '20:05'),
        's3', private.demo_v2_at(p_reset_day, 11, '12:40'), 'returnRef', 'FKRT-RV-77120');
    WHEN 6 THEN
      v_k := 11; v_co := 'Swiggy'; v_type := 'food'; v_final := 'disposed';
      v_t := private.demo_v2_at(p_reset_day, 3, '20:10');
      v_o := v_o || pg_catalog.jsonb_build_object('flow', 'dispose', 'shelf', v_sh_cold,
        's1', private.demo_v2_at(p_reset_day, 2, '08:00'), 's2', private.demo_v2_at(p_reset_day, 2, '08:30'),
        'reason', CASE WHEN v_hi THEN 'खाना रात भर बिना लिए पड़ा रहा।' ELSE 'Food left uncollected overnight.' END);
    WHEN 7 THEN
      v_k := 13; v_co := 'Blue Dart'; v_type := 'parcel'; v_final := 'lost';
      v_t := private.demo_v2_at(p_reset_day, 13, '14:10');
      v_o := v_o || pg_catalog.jsonb_build_object('flow', 'count_lost', 'shelf', v_sh_rack,
        's1', private.demo_v2_at(p_reset_day, 11, '06:10'), 's2', private.demo_v2_at(p_reset_day, 11, '10:00'),
        's3', private.demo_v2_at(p_reset_day, 10, '11:00'), 's4', private.demo_v2_at(p_reset_day, 9, '17:00'),
        'followup', CASE WHEN v_hi THEN 'ब्लू डार्ट हब को फोन किया; कोई रिटर्न स्कैन नहीं मिला। डेस्क का सीसीटीवी देखा।'
          ELSE 'Called the Blue Dart hub; no return scan found. Reviewed desk CCTV.' END,
        'findings', CASE WHEN v_hi THEN 'सीसीटीवी देखने के बाद भी पार्सल नहीं मिला; कूरियर ने निवासी को रिफंड दिया।'
          ELSE 'Parcel not found after CCTV review; the courier refunded the resident.' END);
    WHEN 8 THEN
      v_unit := v_own_u; v_usr := v_own_usr; v_uname := v_own_name; v_co := 'Delhivery'; v_type := 'parcel';
      v_final := 'collected'; v_t := private.demo_v2_at(p_reset_day, 8, '12:20');
      v_o := v_o || pg_catalog.jsonb_build_object('flow', 'issue_found', 'shelf', v_sh_rack,
        's1', private.demo_v2_at(p_reset_day, 7, '09:00'), 's2', private.demo_v2_at(p_reset_day, 7, '09:30'),
        's3', private.demo_v2_at(p_reset_day, 7, '11:00'), 'collectAt', private.demo_v2_at(p_reset_day, 7, '19:15'),
        'reason', CASE WHEN v_hi THEN 'ट्रैकिंग में डिलीवर दिख रहा है पर पिकअप नंबर नहीं मिला।' ELSE 'Tracking says delivered but no pickup number arrived.' END,
        'findings', CASE WHEN v_hi THEN 'पार्सल रैक ए पर दूसरे फ्लैट के पार्सलों के नीचे मिला; निवासी को बताया।'
          ELSE 'Found on Rack A under another flat''s parcels; resident informed.' END);
    WHEN 9 THEN
      v_k := 14; v_co := 'Ekart'; v_type := 'parcel'; v_final := 'left_at_gate';
      v_t := private.demo_v2_at(p_reset_day, 2, '16:30');
      v_o := v_o || pg_catalog.jsonb_build_object('flow', 'loss_open',
        's1', private.demo_v2_at(p_reset_day, 1, '10:00'), 's2', private.demo_v2_at(p_reset_day, 1, '11:15'),
        's3', private.demo_v2_at(p_reset_day, 1, '16:00'),
        'reason', CASE WHEN v_hi THEN 'निवासी का कहना है कि पार्सल शेल्फ पर नहीं है।' ELSE 'Resident says the parcel is not on the shelf.' END,
        'followup', CASE WHEN v_hi THEN 'दोनों रैक देखे; शिफ्ट बदलने पर रात के गार्ड से दोबारा जाँचने को कहा।'
          ELSE 'Checked both racks; asked the night guard to recheck at shift change.' END);
    WHEN 10 THEN
      v_k := 16; v_co := 'Amazon'; v_type := 'parcel'; v_final := 'left_at_gate';
      v_t := private.demo_v2_at(p_reset_day, 1, '15:40');
      v_o := v_o || pg_catalog.jsonb_build_object('moveAt', private.demo_v2_at(p_reset_day, 1, '18:00'), 'moveShelf', v_sh_rack);
    WHEN 11 THEN
      v_unit := v_ten_u; v_usr := v_ten_usr; v_uname := v_ten_name; v_co := 'Flipkart'; v_type := 'parcel';
      v_final := 'left_at_gate'; v_t := private.demo_v2_at(p_reset_day, 1, '12:10');
      v_o := v_o || pg_catalog.jsonb_build_object('desk', v_desk2, 'shelf', v_sh2,
        'rotateAt', private.demo_v2_at(p_reset_day, 1, '19:00'),
        'pickup2', (((v_dseq + 5000) * 4241 + 531441) % 900000 + 100000)::text,
        'helperAt', private.demo_v2_at(p_reset_day, 1, '22:00'), 'helperEnds', private.demo_v2_at(p_reset_day, 0, '20:00'));
    ELSE
      v_k := 2; v_co := 'Amazon'; v_type := 'parcel'; v_final := 'refused';
      v_t := private.demo_v2_at(p_reset_day, 1, '13:15');
      v_o := v_o || pg_catalog.jsonb_build_object(
        'reason', CASE WHEN v_hi
          THEN 'पार्सल गलत फ्लैट के लिए है; निवासी ने लेने से मना किया।'
          ELSE 'Parcel is addressed to the wrong flat; the resident declined it.' END);
    END CASE;
    IF v_unit IS NULL THEN
      v_unit := u_id[v_k]; v_usr := u_usr[v_k]; v_uname := u_name[v_k];
    END IF;
    v_o := v_o || pg_catalog.jsonb_build_object('collector', v_uname);
    v_gi := ((private.demo_v2_gate_shift(v_t) - 1) % v_ng) + 1;
    v_go := ((private.demo_v2_gate_shift(COALESCE((v_o ->> 'collectAt')::timestamptz, v_t)) - 1) % v_ng) + 1;
    v_o := v_o || pg_catalog.jsonb_build_object('cgu', g_u[v_go], 'cgid', g_r[v_go]);
    PERFORM private.demo_v2_gate_delivery(v_soc, v_unit, v_usr, g_u[v_gi], g_r[v_gi], v_co, v_type,
      v_riders[1 + i % pg_catalog.cardinality(v_riders)], v_t, v_final, v_o);
  END LOOP;


  -- Shift-change count at the main desk that found the Blue Dart parcel missing
  -- and one unlabelled extra bag.
  v_t := private.demo_v2_at(p_reset_day, 11, '06:10');
  v_key := pg_catalog.gen_random_uuid()::text;
  INSERT INTO public.delivery_counts (society_id, desk_id, initiated_by_guard_id, signed_by_guard_id, started_at,
    signed_at, version, state, expected_count, checked_count, missing_count, extra_count, request_id)
  VALUES (v_soc, v_desk1, g_r[3], g_r[1], v_t - interval '12 minutes', v_t, 2, 'signed', 0, 0, 0, 0, v_key)
  RETURNING id INTO v_count;
  INSERT INTO public.delivery_count_lines (society_id, count_id, entry_id, expected_reference, expected_entry_version,
    result, actual_reference, checked_by_guard_id, checked_at, version)
  SELECT v_soc, v_count, e.id, e.physical_reference,
    (SELECT pg_catalog.max(ev.entry_version) FROM public.delivery_events AS ev
     WHERE ev.entry_id = e.id AND ev.created_at <= v_t),
    CASE WHEN e.status = 'lost' THEN 'missing' ELSE 'found' END,
    CASE WHEN e.status = 'lost' THEN NULL ELSE e.physical_reference END,
    g_r[1], v_t - interval '3 minutes', 2
  FROM public.delivery_entries AS e
  WHERE e.society_id = v_soc AND e.current_desk_id = v_desk1 AND e.received_at < v_t - interval '12 minutes'
    AND NOT EXISTS (
      SELECT 1 FROM public.delivery_events AS ev
      WHERE ev.entry_id = e.id AND ev.created_at <= v_t
        AND ev.action IN ('collected', 'returned', 'disposed', 'lost')
    );
  INSERT INTO public.delivery_count_lines (society_id, count_id, entry_id, expected_reference, expected_entry_version,
    result, actual_reference, checked_by_guard_id, checked_at, version)
  VALUES (v_soc, v_count, NULL, NULL, NULL, 'extra', 'UNLABELLED-07', g_r[1], v_t - interval '2 minutes', 2);
  UPDATE public.delivery_counts AS c SET
    expected_count = s.expected, checked_count = s.found, missing_count = s.missing, extra_count = s.extra
  FROM (
    SELECT pg_catalog.count(*) FILTER (WHERE l.entry_id IS NOT NULL)::integer AS expected,
      pg_catalog.count(*) FILTER (WHERE l.result = 'found')::integer AS found,
      pg_catalog.count(*) FILTER (WHERE l.result = 'missing')::integer AS missing,
      pg_catalog.count(*) FILTER (WHERE l.result = 'extra')::integer AS extra
    FROM public.delivery_count_lines AS l WHERE l.count_id = v_count
  ) AS s
  WHERE c.id = v_count;
  INSERT INTO public.delivery_events (society_id, entry_id, action, actor_id, guard_id, entry_version, result_reference, created_at)
  SELECT v_soc, l.entry_id, 'count_signed', g_u[1], g_r[1], l.version, v_key, v_t
  FROM public.delivery_count_lines AS l WHERE l.count_id = v_count AND l.entry_id IS NOT NULL;
  -- The notification trigger fires for these historic events; they are not news on reset day.
  DELETE FROM public.notifications WHERE society_id = v_soc AND request_id = v_key;
  INSERT INTO public.delivery_cases (society_id, entry_id, kind, state, assigned_admin_id, summary, findings, outcome,
    contact_attempts, version, opened_at, resolved_at)
  VALUES (v_soc, NULL, 'count_extra', 'resolved', v_admin, 'Unexpected stock during signed count',
    CASE WHEN v_hi THEN 'बगल की इमारत का बैग था; कूरियर को वापस दे दिया।'
      ELSE 'Bag belonged to the neighbouring building; handed back to the courier.' END,
    'closed', '[]'::jsonb, 3, v_t, private.demo_v2_at(p_reset_day, 10, '12:30'));

  -- Open count on reset morning at the second desk (the only desk in smaller societies).
  v_t := private.demo_v2_at(p_reset_day, 0, '04:20');
  INSERT INTO public.delivery_counts (society_id, desk_id, initiated_by_guard_id, started_at, version, state,
    expected_count, request_id)
  SELECT v_soc, v_desk2, g_r[3], v_t, 1, 'open', pg_catalog.count(*)::integer, pg_catalog.gen_random_uuid()::text
  FROM public.delivery_entries AS e
  WHERE e.society_id = v_soc AND e.current_desk_id = v_desk2 AND e.status = 'left_at_gate'
  RETURNING id INTO v_count;
  INSERT INTO public.delivery_count_lines (society_id, count_id, entry_id, expected_reference, expected_entry_version,
    result, actual_reference, checked_by_guard_id, checked_at, version)
  SELECT v_soc, v_count, e.id, e.physical_reference, e.custody_version,
    CASE WHEN pg_catalog.row_number() OVER (ORDER BY e.received_at) = 1 THEN 'found' ELSE 'unchecked' END,
    CASE WHEN pg_catalog.row_number() OVER (ORDER BY e.received_at) = 1 THEN e.physical_reference END,
    CASE WHEN pg_catalog.row_number() OVER (ORDER BY e.received_at) = 1 THEN g_r[3] END,
    CASE WHEN pg_catalog.row_number() OVER (ORDER BY e.received_at) = 1 THEN v_t + interval '4 minutes' END,
    CASE WHEN pg_catalog.row_number() OVER (ORDER BY e.received_at) = 1 THEN 2 ELSE 1 END
  FROM public.delivery_entries AS e
  WHERE e.society_id = v_soc AND e.current_desk_id = v_desk2 AND e.status = 'left_at_gate';

  -- Pre-announced deliveries.
  FOR i IN 1..CASE WHEN v_big THEN 4 ELSE 2 END LOOP
    v_unit := CASE i WHEN 1 THEN v_own_u WHEN 2 THEN u_id[6] WHEN 3 THEN v_ten_u ELSE u_id[8] END;
    v_usr := CASE i WHEN 1 THEN v_own_usr WHEN 2 THEN u_usr[6] WHEN 3 THEN v_ten_usr ELSE u_usr[8] END;
    v_t := CASE i WHEN 1 THEN private.demo_v2_at(p_reset_day, 1, '21:05') WHEN 2 THEN private.demo_v2_at(p_reset_day, 6, '09:30')
      WHEN 3 THEN private.demo_v2_at(p_reset_day, 4, '08:10') ELSE private.demo_v2_at(p_reset_day, 1, '22:40') END;
    v_t2 := CASE i WHEN 1 THEN private.demo_v2_at(p_reset_day, 0, '10:00') WHEN 2 THEN private.demo_v2_at(p_reset_day, 5, '11:00')
      WHEN 3 THEN private.demo_v2_at(p_reset_day, 3, '11:00') ELSE private.demo_v2_at(p_reset_day, -1, '09:00') END;
    v_t3 := CASE WHEN i = 2 THEN private.demo_v2_at(p_reset_day, 5, '08:45') END;
    INSERT INTO public.delivery_pre_announcements (society_id, created_at, created_by, updated_at, updated_by, unit_id,
      platform, expected_from, expected_to, status, cancelled_at, client_request_id)
    VALUES (v_soc, v_t, v_usr, COALESCE(v_t3, v_t), v_usr, v_unit,
      CASE i WHEN 1 THEN 'Amazon' WHEN 2 THEN 'Myntra' WHEN 3 THEN 'Flipkart' ELSE 'Blue Dart' END,
      v_t2, v_t2 + CASE i WHEN 1 THEN interval '4 hours' WHEN 4 THEN interval '12 hours' ELSE interval '8 hours' END,
      CASE WHEN v_t3 IS NULL THEN 'expected' ELSE 'cancelled' END, v_t3, pg_catalog.gen_random_uuid())
    RETURNING id INTO v_id;
    PERFORM private.demo_v2_audit(v_soc, v_usr, 'resident', 'delivery.pre_announce.create', 'delivery_pre_announcement', v_id::text, v_t);
    IF v_t3 IS NOT NULL THEN
      PERFORM private.demo_v2_audit(v_soc, v_usr, 'resident', 'delivery.pre_announce.cancel', 'delivery_pre_announcement', v_id::text, v_t3);
    END IF;
  END LOOP;


  -- Gate activity corrections flagged by residents.
  FOR i IN 1..3 LOOP
    v_usr := CASE i WHEN 1 THEN v_ten_usr ELSE v_own_usr END;
    v_unit := CASE i WHEN 1 THEN v_ten_u ELSE v_own_u END;
    v_t := private.demo_v2_at(p_reset_day, CASE i WHEN 1 THEN 1 WHEN 2 THEN 9 ELSE 6 END, '09:20');
    SELECT ev.id INTO v_id
    FROM public.gate_activity_events AS ev
    WHERE ev.society_id = v_soc AND ev.unit_id = v_unit AND ev.occurred_at < v_t - interval '6 hours'
      AND ev.source_kind = CASE WHEN i = 3 THEN 'delivery' ELSE 'visitor' END
      AND ev.fact_kind = CASE i WHEN 1 THEN 'exited' WHEN 2 THEN 'entered' ELSE 'collected' END
    ORDER BY ev.occurred_at DESC LIMIT 1;
    CONTINUE WHEN v_id IS NULL;
    INSERT INTO public.gate_activity_corrections (society_id, event_id, unit_id, reason, resolution, status, flagged_by,
      resolved_by, flagged_at, resolved_at, version, request_id)
    VALUES (v_soc, v_id, v_unit,
      CASE i
        WHEN 1 THEN CASE WHEN v_hi THEN 'हमारे मेहमान रात करीब 9 बजे निकल गए थे, बाद में नहीं।' ELSE 'Our guest left around 9 pm, not later as shown.' END
        WHEN 2 THEN CASE WHEN v_hi THEN 'यह मेहमान ऊपर वाले फ्लैट के लिए आया था, हमारे लिए नहीं।' ELSE 'This visitor came for the flat above us, not ours.' END
        ELSE CASE WHEN v_hi THEN 'हमने यह पार्सल नहीं लिया।' ELSE 'We never collected this parcel.' END END,
      CASE i
        WHEN 2 THEN CASE WHEN v_hi THEN 'गार्ड से बात की; एंट्री गलत फ्लैट पर दर्ज हुई थी।' ELSE 'Checked with the guard; the entry was logged against the wrong flat.' END
        WHEN 3 THEN CASE WHEN v_hi THEN 'सीसीटीवी में परिवार का सदस्य पिकअप नंबर के साथ पार्सल लेते दिख रहा है।' ELSE 'CCTV shows a household member collecting it with the pickup number.' END
      END,
      CASE i WHEN 1 THEN 'pending' WHEN 2 THEN 'accepted' ELSE 'rejected' END,
      v_usr, CASE WHEN i > 1 THEN v_admin END, v_t,
      CASE WHEN i > 1 THEN v_t + interval '1 day 2 hours' END, CASE WHEN i > 1 THEN 2 ELSE 1 END,
      pg_catalog.gen_random_uuid()::text);
  END LOOP;

  -- Tenant lets the off-site owner see the flat's gate activity.
  IF v_land_m IS NOT NULL THEN
    IF v_big THEN
      v_t := private.demo_v2_at(p_reset_day, 100, '19:00');
      v_t2 := private.demo_v2_at(p_reset_day, 70, '08:30');
      INSERT INTO public.gate_activity_delegations (society_id, unit_id, tenant_membership_id, owner_membership_id, status,
        version, client_request_id, request_id, created_at, created_by, revoked_at, revoked_by)
      VALUES (v_soc, v_ten_u, v_ten_m, v_land_m, 'revoked', 2, pg_catalog.gen_random_uuid(),
        pg_catalog.gen_random_uuid()::text, v_t, v_ten_usr, v_t2, v_ten_usr)
      RETURNING id INTO v_id;
      PERFORM private.demo_v2_audit(v_soc, v_ten_usr, 'resident', 'privacy.gate_delegation.save', 'gate_activity_delegation', v_id::text, v_t,
        pg_catalog.jsonb_build_object('unitId', v_ten_u, 'ownerMembershipId', v_land_m, 'active', true));
      PERFORM private.demo_v2_audit(v_soc, v_ten_usr, 'resident', 'privacy.gate_delegation.save', 'gate_activity_delegation', v_id::text, v_t2,
        pg_catalog.jsonb_build_object('unitId', v_ten_u, 'ownerMembershipId', v_land_m, 'active', false));
    END IF;
    v_t := private.demo_v2_at(p_reset_day, 69, '20:15');
    INSERT INTO public.gate_activity_delegations (society_id, unit_id, tenant_membership_id, owner_membership_id, status,
      version, client_request_id, request_id, created_at, created_by)
    VALUES (v_soc, v_ten_u, v_ten_m, v_land_m, 'active', 1, pg_catalog.gen_random_uuid(),
      pg_catalog.gen_random_uuid()::text, v_t, v_ten_usr)
    RETURNING id INTO v_id;
    PERFORM private.demo_v2_audit(v_soc, v_ten_usr, 'resident', 'privacy.gate_delegation.save', 'gate_activity_delegation', v_id::text, v_t,
      pg_catalog.jsonb_build_object('unitId', v_ten_u, 'ownerMembershipId', v_land_m, 'active', true));
  END IF;

  -- Tenant shares past gate activity with the adult family member: active, revoked, expired.
  IF v_tfam_m IS NOT NULL THEN
    SELECT m.adult_declaration_version INTO v_cnt FROM public.memberships AS m WHERE m.id = v_ten_m;
    FOR i IN 1..3 LOOP
      v_t := private.demo_v2_at(p_reset_day, CASE i WHEN 1 THEN 2 WHEN 2 THEN 20 ELSE 70 END, '10:00');
      v_t2 := CASE i WHEN 2 THEN private.demo_v2_at(p_reset_day, 10, '18:45') WHEN 3 THEN private.demo_v2_at(p_reset_day, 40, '00:05') END;
      INSERT INTO public.gate_activity_shares (society_id, unit_id, grantor_membership_id, recipient_membership_id,
        starts_on, ends_on, status, created_at, revoked_at, revoked_by, version, client_request_id, request_id,
        grantor_occupant_id, grantor_residence_version, grantor_adult_version, delegation_id)
      VALUES (v_soc, v_ten_u, v_ten_m, v_tfam_m,
        GREATEST(v_ten_start, p_reset_day - CASE i WHEN 1 THEN 40 WHEN 2 THEN 80 ELSE 150 END),
        p_reset_day - CASE i WHEN 1 THEN 2 WHEN 2 THEN 50 ELSE 120 END,
        CASE i WHEN 1 THEN 'active' WHEN 2 THEN 'revoked' ELSE 'expired' END,
        v_t, v_t2, CASE WHEN i = 2 THEN v_ten_usr END, CASE WHEN i = 1 THEN 1 ELSE 2 END,
        pg_catalog.gen_random_uuid(), pg_catalog.gen_random_uuid()::text, v_ten_occ, 0, v_cnt, NULL)
      RETURNING id INTO v_id;
      IF i = 2 THEN
        PERFORM private.demo_v2_audit(v_soc, v_ten_usr, 'resident', 'privacy.gate_share.revoke', 'gate_activity_share', v_id::text, v_t2,
          pg_catalog.jsonb_build_object('unitId', v_ten_u));
      END IF;
    END LOOP;
  END IF;

  -- Gate reports the admin exported, with the rows exactly as the report RPC builds them.
  FOR i IN 1..CASE WHEN v_big THEN 3 ELSE 1 END LOOP
    v_day := p_reset_day - CASE i WHEN 1 THEN 8 WHEN 2 THEN 15 ELSE 14 END;
    v_t := private.demo_v2_at(p_reset_day, CASE i WHEN 1 THEN 1 WHEN 2 THEN 8 ELSE 9 END, '10:30');
    v_kind := CASE i WHEN 2 THEN 'visitor' WHEN 3 THEN 'delivery' END;
    SELECT COALESCE(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
      'occurredAt', ev.occurred_at, 'unitNumber', unit.number, 'sourceKind', ev.source_kind,
      'factKind', ev.fact_kind, 'outcome', ev.outcome, 'decisionMaker', maker.full_name, 'guard', guard.name
    ) ORDER BY ev.occurred_at, ev.id), '[]'::jsonb)
    INTO v_rows
    FROM public.gate_activity_events AS ev
    JOIN public.units AS unit ON unit.society_id = ev.society_id AND unit.id = ev.unit_id
    LEFT JOIN public.profiles AS maker ON maker.id = ev.decision_maker_id
    LEFT JOIN public.guard_roster AS guard ON guard.society_id = ev.society_id AND guard.id = ev.guard_id
    WHERE ev.society_id = v_soc
      AND (ev.occurred_at AT TIME ZONE 'Asia/Kolkata')::date BETWEEN v_day AND v_day + 6
      AND (v_kind IS NULL OR ev.source_kind = v_kind)
      AND (ev.source_kind <> 'staff' OR NOT EXISTS (
        SELECT 1 FROM public.staff_visit_audiences AS helper
        WHERE helper.society_id = ev.society_id AND helper.attendance_id = ev.source_id));
    INSERT INTO public.gate_report_audits (society_id, actor_id, purpose, starts_on, ends_on, source_kind, row_count,
      created_at, request_id, export_rows)
    VALUES (v_soc, v_admin,
      CASE i
        WHEN 1 THEN CASE WHEN v_hi THEN 'समिति बैठक के लिए साप्ताहिक गेट समीक्षा' ELSE 'Weekly gate review for the committee meeting' END
        WHEN 2 THEN 'Resident complaint about late-night cab entries'
        ELSE 'Courier dispute over the missing Blue Dart parcel' END,
      v_day, v_day + 6, v_kind, pg_catalog.jsonb_array_length(v_rows), v_t, pg_catalog.gen_random_uuid()::text, v_rows);
  END LOOP;
  INSERT INTO public.gate_report_preferences (society_id, membership_id, weekly_summary, updated_at, version)
  VALUES (v_soc, v_admin_m, true, private.demo_v2_at(p_reset_day, 30, '18:00'), 1);

  PERFORM private.demo_v2_act_as_service();
END;
$$;
REVOKE ALL ON FUNCTION private.demo_v2_gate(jsonb, date)
  FROM PUBLIC, anon, authenticated, service_role;
