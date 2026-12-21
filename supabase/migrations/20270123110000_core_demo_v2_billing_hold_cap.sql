-- Keep the owner's awaiting-review UPI claim in every demo reset, including resets on the 1st-3rd.
-- The held claim falls on the 4th or on the reset day if that comes earlier; nothing else changes.
CREATE OR REPLACE FUNCTION private.demo_v2_billing_events(p_ctx jsonb, p_day date, p_reset date, p_cap date)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
#variable_conflict use_variable
DECLARE
  v_s uuid := (p_ctx ->> 'societyId')::uuid;
  v_gm boolean := p_ctx ->> 'slug' = 'green-meadows';
  v_adm uuid := (p_ctx -> 'admin' ->> 'userId')::uuid;
  v_pres uuid;
  v_tre uuid;
  v_fee bigint := CASE WHEN v_gm THEN 10000 ELSE 5000 END;
  v_p date[];
  v_d date := p_day;
  v_k integer;
  v_u uuid;
  v_q uuid;
  v_id uuid;
  v_x uuid;
  v_amt bigint;
  v_ref text;
  v_n integer;
  v_rcpt text;
  v_at timestamptz;
  v_cq public.billing_cheques;
  v_role text;
BEGIN
  SELECT (c ->> 'userId')::uuid INTO v_pres FROM jsonb_array_elements(p_ctx -> 'committee') AS c
  WHERE c ->> 'seat' = 'committee-2';
  SELECT (c ->> 'userId')::uuid INTO v_tre FROM jsonb_array_elements(p_ctx -> 'committee') AS c
  WHERE c ->> 'seat' = 'committee-3';
  FOR v_k IN 0..6 LOOP
    v_p[v_k] := (date_trunc('month', p_reset) - make_interval(months => v_k))::date;
  END LOOP;

  -- Fee rules: interest added from P4 after the accountant acknowledgement.
  IF v_gm AND v_d = v_p[4] - 10 THEN
    v_at := private.demo_v2_billing_ts(v_d, '18:05');
    INSERT INTO public.billing_interest_acknowledgements (
      society_id, acknowledged_by, acknowledged_at, statement_version, statement
    ) VALUES (v_s, v_adm, v_at, 1,
      'Interest is not legal, tax or accounting advice. Review the rate and treatment with an accountant before live use.');
    PERFORM private.demo_v2_audit(v_s, v_adm, 'admin', 'billing.interest.acknowledge',
      'billing_interest_acknowledgement', v_s::text, v_at,
      jsonb_build_object('statement_version', 1));
  END IF;
  IF v_gm AND v_d = v_p[4] - 9 THEN
    v_at := private.demo_v2_billing_ts(v_d, '18:20');
    INSERT INTO public.billing_interest_rates (
      society_id, mode, rate_basis_points, effective_on, client_request_id, created_at,
      created_by, society_decision_reference
    ) VALUES (v_s, 'both', 1800, v_p[4], pg_catalog.gen_random_uuid(), v_at, v_adm,
      'Special general body resolution SGM-' || extract(year FROM v_d) || '-03')
    RETURNING id INTO v_id;
    INSERT INTO public.billing_fee_rule_history (
      society_id, effective_on, grace_days, mode, late_fee, interest_rate_basis_points,
      society_decision_reference, created_at, created_by
    ) VALUES (v_s, v_p[4], 5, 'both', jsonb_build_object('type', 'flat', 'value', v_fee), 1800,
      'Special general body resolution SGM-' || extract(year FROM v_d) || '-03', v_at, v_adm);
    PERFORM private.demo_v2_audit(v_s, v_adm, 'admin', 'billing.interest.rate.save',
      'billing_interest_rate', v_id::text, v_at,
      jsonb_build_object('mode', 'both', 'rate_basis_points', 1800, 'effective_on', v_p[4]));
  END IF;

  -- The clubhouse levy ended after the two months the general body approved.
  IF v_d = v_p[5] + 20 THEN
    v_id := (SELECT c.id FROM pg_temp.dvb_ct AS c WHERE c.code = 'club');
    v_at := private.demo_v2_billing_ts(v_d, '17:10');
    UPDATE public.billing_charge_types AS c SET active = false WHERE c.id = v_id;
    PERFORM private.demo_v2_audit(v_s, v_adm, 'admin', 'billing.charges.deactivate',
      'billing_charge_type', v_id::text, v_at, jsonb_build_object('active', false),
      jsonb_build_object('active', true));
  END IF;

  -- D1: long-running defaulter.
  v_u := private.demo_v2_billing_role('D1');
  IF v_u IS NOT NULL THEN
    IF v_gm AND v_d = v_p[3] + 10 THEN
      PERFORM private.demo_v2_billing_put('fine-d1', private.demo_v2_billing_fine(v_s, v_u, v_adm, v_d,
        'Car parked in the fire lane after two written notices', 200000));
    END IF;
    IF v_gm AND v_d = v_p[3] + 14 THEN
      PERFORM private.demo_v2_billing_waiver(v_s, private.demo_v2_billing_kv('fine-d1'), 'waiver',
        'Owner says the car belonged to a visiting relative', v_adm, v_p[3] + 11, 'rejected',
        v_pres, v_d, 'Repeat violation recorded on CCTV; the committee upheld the fine.');
    END IF;
    IF v_d = v_p[2] + 3 THEN
      PERFORM private.demo_v2_billing_recovery(v_s, v_u, v_adm, v_d, 'phone_call', 'no_response',
        v_d + 7, v_p[1] + 1);
    END IF;
    IF v_gm AND v_d = v_p[1] + 5 THEN
      PERFORM private.demo_v2_billing_recovery(v_s, v_u, v_adm, v_d, 'in_person_discussion',
        'follow_up_needed', v_p[1] + 20, v_p[1] + 12);
    END IF;
    IF v_gm AND v_d = v_p[0] + 2 THEN
      PERFORM private.demo_v2_billing_recovery(v_s, v_u, v_adm, v_d, 'meeting', 'follow_up_needed',
        p_reset + 7, NULL);
    END IF;
    IF v_d = p_reset THEN
      v_id := (SELECT b.id FROM public.billing_bills AS b
        WHERE b.society_id = v_s AND b.unit_id = v_u AND b.kind = 'late_fee'
        ORDER BY b.created_at DESC, b.id LIMIT 1);
      IF v_id IS NOT NULL THEN
        PERFORM private.demo_v2_billing_waiver(v_s, v_id, 'waiver',
          CASE WHEN v_gm THEN 'Owner was hospitalised in the due week; discharge summary on file'
            ELSE 'मालिक देय सप्ताह में अस्पताल में भर्ती थे; डिस्चार्ज सारांश फ़ाइल में है' END,
          v_adm, v_d, 'pending', NULL, NULL, NULL);
      END IF;
    END IF;
  END IF;

  -- D2: payment plan that lapsed.
  v_u := private.demo_v2_billing_role('D2');
  IF v_u IS NOT NULL THEN
    IF v_d = v_p[3] + 6 THEN
      PERFORM private.demo_v2_billing_put('plan-d2', private.demo_v2_billing_plan(v_s, v_u, v_adm,
        v_d, 300000, 4, v_p[2] + 10, 'Job loss; agreed four monthly instalments after a down payment'));
    END IF;
    IF v_d = v_p[3] + 7 THEN
      PERFORM private.demo_v2_billing_pay(v_s, v_u, 300000, 'bank_transfer', 'resident_submitted',
        v_d, private.demo_v2_billing_payer(v_u), v_adm, p_cap);
    END IF;
    IF v_d = v_p[1] + 8 THEN
      v_id := private.demo_v2_billing_kv('plan-d2');
      v_at := private.demo_v2_billing_ts(v_d, '16:40');
      PERFORM set_config('homeish.billing_payment_plan_mutation', 'on', true);
      UPDATE public.billing_payment_plans AS p SET status = 'cancelled', cancelled_at = v_at,
        cancelled_by = v_adm, cancel_reason = 'No instalment received for two months',
        updated_at = v_at, updated_by = v_adm
      WHERE p.id = v_id;
      UPDATE public.billing_payment_plan_bills AS b SET released_at = v_at WHERE b.plan_id = v_id;
      PERFORM set_config('homeish.billing_payment_plan_mutation', '', true);
      PERFORM private.demo_v2_audit(v_s, v_adm, 'admin', 'billing.paymentPlan.cancel',
        'billing_payment_plan', v_id::text, v_at, jsonb_build_object('status', 'cancelled'),
        jsonb_build_object('status', 'active'), 'No instalment received for two months');
      PERFORM private.demo_v2_billing_recovery(v_s, v_u, v_adm, v_d, 'phone_call', 'reached',
        v_d + 7, v_d + 2);
    END IF;
  END IF;

  -- PL: active plan being honoured.
  v_u := private.demo_v2_billing_role('PL');
  IF v_u IS NOT NULL THEN
    IF v_d = v_p[2] + 4 THEN
      PERFORM private.demo_v2_billing_plan(v_s, v_u, v_adm, v_d, 500000, 3, v_p[1] + 5,
        'Medical expenses; three instalments of Rs 4,000 agreed with the treasurer');
    ELSIF v_d = v_p[2] + 5 THEN
      PERFORM private.demo_v2_billing_pay(v_s, v_u, 500000, 'upi', 'resident_submitted', v_d,
        private.demo_v2_billing_payer(v_u), v_adm, p_cap);
    ELSIF v_d IN (v_p[1] + 5, v_p[0] + 5) THEN
      PERFORM private.demo_v2_billing_pay(v_s, v_u, 400000, 'upi', 'resident_submitted', v_d,
        private.demo_v2_billing_payer(v_u), v_adm, p_cap);
    END IF;
  END IF;

  -- Resident owner: a rejected UPI claim, a corrected resubmission and one awaiting review.
  v_u := private.demo_v2_billing_role('OWNER');
  IF v_u IS NOT NULL THEN
    IF v_d = v_p[2] + 3 THEN
      PERFORM private.demo_v2_billing_pay(v_s, v_u, NULL, 'upi', 'resident_submitted', v_d,
        private.demo_v2_billing_payer(v_u), v_adm, p_cap, NULL,
        CASE WHEN v_gm THEN 'UTR does not match any credit in the bank statement; please recheck.'
          ELSE 'UTR बैंक विवरण में किसी जमा से मेल नहीं खाता; कृपया दोबारा जाँचें।' END);
    ELSIF v_d = v_p[2] + 4 THEN
      PERFORM private.demo_v2_billing_pay(v_s, v_u, NULL, 'upi', 'resident_submitted', v_d,
        private.demo_v2_billing_payer(v_u), v_adm, p_cap);
    ELSIF v_d = least(v_p[0] + 3, p_cap) THEN
      PERFORM private.demo_v2_billing_pay(v_s, v_u, NULL, 'upi', 'resident_submitted', v_d,
        private.demo_v2_billing_payer(v_u), v_adm, p_cap, NULL, NULL, true);
    END IF;
  END IF;

  -- Tenant: part payment, then a late-fee waiver request the office withdrew.
  v_u := private.demo_v2_billing_role('TENANT');
  IF v_u IS NOT NULL THEN
    IF v_d = v_p[1] + 6 THEN
      PERFORM private.demo_v2_billing_pay(v_s, v_u, CASE WHEN v_gm THEN 300000 ELSE 200000 END,
        'upi', 'resident_submitted', v_d, private.demo_v2_billing_payer(v_u), v_adm, p_cap);
    END IF;
    IF v_gm AND v_d = v_p[1] + 18 THEN
      v_id := private.demo_v2_billing_bill_of(v_s, v_u, 'late_fee', v_p[1]);
      IF v_id IS NOT NULL THEN
        PERFORM private.demo_v2_billing_waiver(v_s, v_id, 'waiver',
          'Tenant paid part of the dues before the late-fee date', v_adm, v_p[1] + 16, 'withdrawn',
          v_adm, v_d, 'Resident agreed to pay the late fee with the next instalment.');
      END IF;
    END IF;
  END IF;

  -- Fines: one paid, one waived, one duplicate cancelled.
  v_u := private.demo_v2_billing_role('F1');
  IF v_u IS NOT NULL AND v_d = v_p[3] + 12 THEN
    PERFORM private.demo_v2_billing_fine(v_s, v_u, v_adm, v_d,
      'Lift cabin panel damaged during furniture shifting', 150000);
  END IF;
  v_u := private.demo_v2_billing_role('F2');
  IF v_u IS NOT NULL THEN
    IF v_d = v_p[2] + 10 THEN
      PERFORM private.demo_v2_billing_put('fine-f2', private.demo_v2_billing_fine(v_s, v_u, v_adm, v_d,
        CASE WHEN v_gm THEN 'Garbage bags left in the corridor overnight'
          ELSE 'गलियारे में रात भर कचरे की थैलियाँ छोड़ी गईं' END, 50000));
    ELSIF v_d = v_p[2] + 13 THEN
      PERFORM private.demo_v2_billing_waiver(v_s, private.demo_v2_billing_kv('fine-f2'), 'waiver',
        CASE WHEN v_gm THEN 'First offence; household cleaned the corridor the same morning'
          ELSE 'पहली गलती; परिवार ने उसी सुबह गलियारा साफ़ किया' END,
        v_adm, v_p[2] + 11, 'approved', v_tre, v_d, NULL);
    END IF;
  END IF;
  v_u := private.demo_v2_billing_role('F3');
  IF v_u IS NOT NULL THEN
    IF v_d = v_p[2] + 10 THEN
      PERFORM private.demo_v2_billing_fine(v_s, v_u, v_adm, v_d,
        CASE WHEN v_gm THEN 'Unauthorised banner on the balcony railing'
          ELSE 'बालकनी की रेलिंग पर अनधिकृत बैनर' END, 100000);
      PERFORM private.demo_v2_billing_put('fine-f3', private.demo_v2_billing_fine(v_s, v_u, v_adm, v_d,
        CASE WHEN v_gm THEN 'Unauthorised banner on the balcony railing'
          ELSE 'बालकनी की रेलिंग पर अनधिकृत बैनर' END, 100000));
    ELSIF v_d = v_p[2] + 12 THEN
      PERFORM private.demo_v2_billing_waiver(v_s, private.demo_v2_billing_kv('fine-f3'), 'cancel',
        CASE WHEN v_gm THEN 'Duplicate fine entered twice for the same notice'
          ELSE 'एक ही नोटिस के लिए दो बार दर्ज किया गया जुर्माना' END,
        v_adm, v_p[2] + 11, 'approved', v_pres, v_d, NULL);
    END IF;
  END IF;

  -- Cheques: report on the cheque date; the amount is what was due that day.
  FOREACH v_role IN ARRAY ARRAY['CC', 'CW', 'CN', 'CU', 'CB', 'CS', 'L1', 'L2', 'CR'] LOOP
    v_u := private.demo_v2_billing_role(v_role);
    CONTINUE WHEN v_u IS NULL;
    IF v_d = (CASE v_role WHEN 'CC' THEN v_p[2] + 3 WHEN 'CW' THEN v_p[1] + 2
        WHEN 'CN' THEN v_p[1] + 2 WHEN 'CU' THEN v_p[1] + 3 WHEN 'CB' THEN v_p[1] + 4
        WHEN 'CS' THEN v_p[1] + 10 WHEN 'L1' THEN v_p[0] + 2 WHEN 'L2' THEN v_p[0] + 2
        ELSE p_reset END)
    THEN
      v_amt := private.demo_v2_billing_outstanding(v_s, v_u);
      IF v_amt > 0 THEN
        PERFORM private.demo_v2_billing_put('cq-' || v_role, private.demo_v2_billing_cheque(v_s, v_u,
          v_amt, pg_catalog.lpad((100000 + private.demo_v2_billing_h(v_s::text || v_role) % 900000)::text,
            6, '0'), v_d, private.demo_v2_billing_payer(v_u)));
      END IF;
    END IF;
  END LOOP;
  IF v_d = v_p[2] + 4 THEN
    PERFORM private.demo_v2_billing_receive('cq-CC', v_s, v_d, v_adm);
  ELSIF v_d = v_p[2] + 6 THEN
    PERFORM private.demo_v2_billing_deposit('cq-CC', v_s, v_d, v_adm);
  ELSIF v_d = v_p[2] + 8 AND private.demo_v2_billing_kv('cq-CC') IS NOT NULL THEN
    SELECT * INTO v_cq FROM public.billing_cheques AS c WHERE c.id = private.demo_v2_billing_kv('cq-CC');
    PERFORM set_config('homeish.billing_cheque_clearance', 'on', true);
    v_id := private.demo_v2_billing_pay(v_s, v_cq.unit_id, v_cq.amount_paise, 'cheque',
      'admin_recorded', v_d, NULL, v_adm, p_cap, upper(v_cq.cheque_number));
    PERFORM set_config('homeish.billing_cheque_clearance', '', true);
    PERFORM private.demo_v2_billing_cheque_move(v_s, v_cq.id, 'cleared', v_d, v_adm, 'cleared',
      jsonb_build_object('payment_id', v_id, 'note', 'Bank credit confirmed.',
        'evidence', 'Bank statement credit ' || pg_catalog.to_char(v_d, 'DD Mon YYYY')));
  END IF;
  IF v_d = v_p[1] + 3 AND private.demo_v2_billing_kv('cq-CW') IS NOT NULL THEN
    PERFORM private.demo_v2_billing_cheque_move(v_s, private.demo_v2_billing_kv('cq-CW'), 'withdrawn',
      v_d, v_adm, 'withdrawn', jsonb_build_object('outcome', 'Withdrawn by resident; paying by UPI instead',
        'note', 'Withdrawn by resident; paying by UPI instead'));
  END IF;
  IF v_d = v_p[1] + 12 AND private.demo_v2_billing_kv('cq-CN') IS NOT NULL THEN
    PERFORM private.demo_v2_billing_cheque_move(v_s, private.demo_v2_billing_kv('cq-CN'), 'not_received',
      v_d, v_adm, 'not_received', jsonb_build_object('outcome', 'Cheque was never handed over at the office',
        'note', 'Cheque was never handed over at the office'));
  END IF;
  IF v_d = v_p[1] + 4 THEN
    PERFORM private.demo_v2_billing_receive('cq-CU', v_s, v_d, v_adm);
  ELSIF v_d = v_p[1] + 7 THEN
    PERFORM private.demo_v2_billing_deposit('cq-CU', v_s, v_d, v_adm);
  ELSIF v_d = v_p[1] + 11 AND private.demo_v2_billing_kv('cq-CU') IS NOT NULL THEN
    v_x := private.demo_v2_billing_kv('cq-CU');
    PERFORM private.demo_v2_billing_cheque_move(v_s, v_x, 'awaiting_bank_check', v_d, v_adm, 'returned',
      jsonb_build_object('attempt_no', 1, 'bank_reason', 'Return memo reason illegible',
        'bank_reference', 'RM' || pg_catalog.to_char(v_d, 'YYMMDD') || '31', 'responsibility', 'unclear',
        'note', 'Bank return memo unclear; branch asked to confirm the reason.',
        'evidence', 'Return memo RM' || pg_catalog.to_char(v_d, 'YYMMDD') || '31 (photo in office file)'));
    v_u := (SELECT c.unit_id FROM public.billing_cheques AS c WHERE c.id = v_x);
    v_id := private.demo_v2_billing_bill_of(v_s, v_u, 'regular', v_p[1]);
    IF v_id IS NOT NULL THEN
      PERFORM private.demo_v2_billing_review(v_s, v_x, v_id, 'needs_review', v_fee, v_d, v_adm, NULL);
    END IF;
  END IF;
  IF v_d = v_p[1] + 5 THEN
    PERFORM private.demo_v2_billing_receive('cq-CB', v_s, v_d, v_adm);
  ELSIF v_d = v_p[1] + 12 THEN
    PERFORM private.demo_v2_billing_deposit('cq-CB', v_s, v_d, v_adm);
    PERFORM private.demo_v2_billing_deposit('cq-CS', v_s, v_d, v_adm);
  ELSIF v_d = v_p[1] + 16 AND private.demo_v2_billing_kv('cq-CB') IS NOT NULL THEN
    PERFORM private.demo_v2_billing_cheque_move(v_s, private.demo_v2_billing_kv('cq-CB'), 'ended', v_d,
      v_adm, 'returned', jsonb_build_object('attempt_no', 1, 'bank_reason', 'Funds insufficient',
        'bank_reason_code', '01', 'bank_reference', 'RM' || pg_catalog.to_char(v_d, 'YYMMDD') || '07',
        'responsibility', 'payer', 'note', 'Returned unpaid for insufficient funds.',
        'outcome', 'Returned unpaid: funds insufficient',
        'evidence', 'Return memo RM' || pg_catalog.to_char(v_d, 'YYMMDD') || '07'));
  ELSIF v_d = v_p[1] + 17 AND private.demo_v2_billing_kv('cq-CB') IS NOT NULL THEN
    v_x := private.demo_v2_billing_kv('cq-CB');
    v_u := (SELECT c.unit_id FROM public.billing_cheques AS c WHERE c.id = v_x);
    v_q := private.demo_v2_billing_bill_of(v_s, v_u, 'regular', v_p[1]);
    IF v_q IS NOT NULL AND private.demo_v2_billing_bill_of(v_s, v_u, 'late_fee', v_p[1]) IS NULL THEN
      v_amt := coalesce((SELECT (c.fee_rule ->> 'value')::bigint FROM public.billing_cheque_coverage AS c
        WHERE c.cheque_id = v_x AND c.bill_id = v_q), v_fee);
      v_id := private.demo_v2_billing_bill(v_s, v_u, 'late_fee', 'Late fee adjustment', v_p[1], v_d,
        jsonb_build_array(jsonb_build_object('text', 'Reviewed missed late fee adjustment',
          'amount', v_amt)), v_q, v_adm, private.demo_v2_billing_ts(v_d, '15:44'));
      PERFORM private.demo_v2_billing_review(v_s, v_x, v_q, 'applied', v_amt, v_d, v_adm, v_id);
    END IF;
  END IF;
  IF v_d = v_p[1] + 11 THEN
    PERFORM private.demo_v2_billing_receive('cq-CS', v_s, v_d, v_adm);
  ELSIF v_d = v_p[1] + 14 AND private.demo_v2_billing_kv('cq-CS') IS NOT NULL THEN
    PERFORM private.demo_v2_billing_cheque_move(v_s, private.demo_v2_billing_kv('cq-CS'), 'received', v_d,
      v_adm, 'returned', jsonb_build_object('attempt_no', 1, 'bank_reason', 'Cheque presented after validity',
        'bank_reason_code', '17', 'bank_reference', 'RM' || pg_catalog.to_char(v_d, 'YYMMDD') || '12',
        'responsibility', 'society_delay', 'note', 'Office deposited the cheque after its validity window.',
        'evidence', 'Return memo RM' || pg_catalog.to_char(v_d, 'YYMMDD') || '12'));
  ELSIF v_d = v_p[1] + 16 AND private.demo_v2_billing_kv('cq-CS') IS NOT NULL THEN
    v_x := private.demo_v2_billing_kv('cq-CS');
    v_at := private.demo_v2_billing_ts(v_d, '11:20');
    UPDATE public.billing_cheques AS c SET
      replacement_deadline = greatest(p_reset, private.billing_society_today(v_s)) + 10,
      replacement_notice_sent_at = v_at, version = c.version + 1
    WHERE c.id = v_x;
    PERFORM private.demo_v2_billing_cq_event(v_s, v_x, 'replacement_requested', v_d, v_adm,
      jsonb_build_object('responsibility', 'society_delay',
        'note', 'Replacement cheque requested; no charges while the office delay is resolved.'));
    v_u := (SELECT c.unit_id FROM public.billing_cheques AS c WHERE c.id = v_x);
    v_id := private.demo_v2_billing_bill_of(v_s, v_u, 'regular', v_p[1]);
    IF v_id IS NOT NULL THEN
      PERFORM private.demo_v2_billing_review(v_s, v_x, v_id, 'blocked', v_fee, v_d, v_adm, NULL);
    END IF;
  END IF;
  IF v_d = v_p[0] + 2 THEN
    PERFORM private.demo_v2_billing_receive('cq-L2', v_s, v_d, v_adm);
  ELSIF v_d = v_p[0] + 3 THEN
    PERFORM private.demo_v2_billing_receive('cq-L1', v_s, v_d, v_adm);
  ELSIF v_d = v_p[0] + 4 THEN
    PERFORM private.demo_v2_billing_deposit('cq-L2', v_s, v_d, v_adm);
  END IF;

  -- W paid Q's dues into W's own account by mistake; corrected two days later.
  v_u := private.demo_v2_billing_role('W');
  v_q := private.demo_v2_billing_role('Q');
  IF v_u IS NOT NULL AND v_q IS NOT NULL AND v_d = v_p[1] + 6 THEN
    v_amt := private.demo_v2_billing_outstanding(v_s, v_q);
    IF v_amt > 0 THEN
      v_n := private.demo_v2_billing_next('ref');
      v_ref := 'HDFCN' || pg_catalog.to_char(v_d, 'YYMMDD') || pg_catalog.lpad(v_n::text, 6, '0');
      v_n := private.demo_v2_billing_next('receipt-' || v_s::text || '-' || extract(year FROM v_d)::text);
      v_rcpt := 'R-' || extract(year FROM v_d)::text || '-' || pg_catalog.lpad(v_n::text, 6, '0');
      INSERT INTO pg_temp.dvb_receipts AS r (society_id, year, last_no)
      VALUES (v_s, extract(year FROM v_d)::integer, v_n)
      ON CONFLICT (society_id, year) DO UPDATE SET last_no = greatest(r.last_no, excluded.last_no);
      v_at := private.demo_v2_billing_ts(v_d, '11:40');
      INSERT INTO public.billing_payments (
        society_id, unit_id, amount_paise, mode, source, reference, paid_on, status,
        submitted_by, confirmed_by, confirmed_at, receipt_no, client_request_id, created_at, created_by
      ) VALUES (
        v_s, v_u, v_amt, 'bank_transfer', 'admin_recorded', v_ref, v_d, 'corrected',
        v_adm, v_adm, v_at + interval '5 minutes', v_rcpt, pg_catalog.gen_random_uuid(), v_at, v_adm
      ) RETURNING id INTO v_id;
      PERFORM private.demo_v2_billing_put('pay-w', v_id);
      INSERT INTO public.billing_payment_events (
        society_id, original_payment_id, mode, reference, amount_paise, occurred_on, created_at, created_by
      ) VALUES (v_s, v_id, 'bank_transfer', v_ref, v_amt, v_d, v_at + interval '5 minutes', v_adm)
      RETURNING id INTO v_x;
      PERFORM private.demo_v2_billing_put('ev-w', v_x);
      INSERT INTO public.billing_ledger_entries (
        society_id, unit_id, kind, direction, amount_paise, payment_id, created_at, created_by
      ) VALUES (v_s, v_u, 'payment', 'credit', v_amt, v_id,
        v_at + interval '5 minutes', v_adm);
      PERFORM private.demo_v2_audit(v_s, v_adm, 'admin', 'billing.payment.record', 'billing_payment',
        v_id::text, v_at + interval '5 minutes',
        jsonb_build_object('mode', 'bank_transfer', 'status', 'confirmed', 'amount_paise', v_amt));
    END IF;
  END IF;
  IF v_u IS NOT NULL AND v_q IS NOT NULL AND v_d = v_p[1] + 8
    AND private.demo_v2_billing_kv('pay-w') IS NOT NULL
  THEN
    SELECT p.amount_paise, p.reference, p.receipt_no INTO v_amt, v_ref, v_rcpt
    FROM public.billing_payments AS p WHERE p.id = private.demo_v2_billing_kv('pay-w');
    PERFORM set_config('homeish.billing_reference_replay', 'on', true);
    v_id := private.demo_v2_billing_pay(v_s, v_q, v_amt, 'bank_transfer', 'admin_recorded', v_p[1] + 6,
      NULL, v_adm, p_cap, v_ref, NULL, false, v_d, false);
    PERFORM set_config('homeish.billing_reference_replay', '', true);
    v_at := private.demo_v2_billing_ts(v_d, '12:05');
    INSERT INTO public.billing_payment_corrections (
      society_id, payment_event_id, original_payment_id, replacement_payment_id, original_unit_id,
      replacement_unit_id, original_amount_paise, replacement_amount_paise, effective_on, reason,
      evidence_reference, preview_hash, client_request_id, created_at, created_by
    ) VALUES (
      v_s, private.demo_v2_billing_kv('ev-w'), private.demo_v2_billing_kv('pay-w'), v_id, v_u, v_q,
      v_amt, v_amt, v_d,
      'Transfer was for flat ' || (SELECT u.num FROM pg_temp.dvb_u AS u WHERE u.id = v_q)
        || '; payer confirmed by phone and email',
      'Bank statement line ' || v_ref, pg_catalog.md5(v_ref || v_amt::text),
      pg_catalog.gen_random_uuid(), v_at, v_adm
    ) RETURNING id INTO v_x;
    INSERT INTO public.billing_ledger_entries (
      society_id, unit_id, kind, direction, amount_paise, reason, created_at, created_by
    ) VALUES (v_s, v_u, 'adjustment', 'debit', v_amt,
      'Reverse corrected payment ' || v_rcpt, v_at, v_adm);
    PERFORM private.demo_v2_audit(v_s, v_adm, 'admin', 'billing.payment.correct',
      'billing_payment_correction', v_x::text, v_at,
      jsonb_build_object('replacement_payment_id', v_id, 'unit_id', v_q, 'amount_paise', v_amt,
        'effective_on', v_d),
      jsonb_build_object('payment_id', private.demo_v2_billing_kv('pay-w'), 'unit_id', v_u,
        'amount_paise', v_amt),
      'Transfer credited to the wrong flat');
  END IF;
END;
$$;
REVOKE ALL ON FUNCTION private.demo_v2_billing_events(jsonb, date, date, date)
  FROM PUBLIC, anon, authenticated, service_role;
