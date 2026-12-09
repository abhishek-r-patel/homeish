-- Complete the P67 demo evidence without weakening production read models or guards.
CREATE OR REPLACE FUNCTION private.meeting_invited_guard()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  parent_status text;
BEGIN
  IF TG_OP = 'INSERT'
    AND pg_catalog.current_setting('homeish.demo_repair', true) = 'on'
    AND EXISTS (
      SELECT 1
      FROM public.societies AS society
      WHERE society.id = NEW.society_id
        AND society.is_demo
        AND society.slug = 'green-meadows'
    )
  THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'UPDATE' THEN
    RAISE EXCEPTION 'Invitee snapshots cannot be changed.' USING ERRCODE = '55000';
  END IF;
  SELECT status INTO parent_status
  FROM public.meetings
  WHERE society_id = CASE WHEN TG_OP = 'DELETE'
      THEN OLD.society_id ELSE NEW.society_id END
    AND id = CASE WHEN TG_OP = 'DELETE'
      THEN OLD.meeting_id ELSE NEW.meeting_id END;
  IF parent_status IS DISTINCT FROM 'scheduled' THEN
    RAISE EXCEPTION 'Meeting invitees are frozen.' USING ERRCODE = '55000';
  END IF;
  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END;
$$;

CREATE FUNCTION private.demo_repair_complete_uat_records(
  p_society jsonb,
  p_reset_day date
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
#variable_conflict use_variable
DECLARE
  society_id uuid := (p_society ->> 'societyId')::uuid;
  admin_id uuid;
  resident_id uuid;
  resident_membership_id uuid;
  resident_unit_id uuid;
  completed_move record;
  synthetic_owner_id uuid;
  synthetic_owner_membership_id uuid;
  synthetic_owner_occupancy_id uuid;
  anchor timestamptz := p_reset_day::timestamp AT TIME ZONE 'Asia/Kolkata';
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM public.societies AS society
    WHERE society.id = society_id
      AND society.is_demo
      AND society.slug = 'green-meadows'
      AND (p_society ->> 'slug') = society.slug
  ) THEN
    RETURN;
  END IF;

  SELECT profile.id
  INTO admin_id
  FROM public.profiles AS profile
  JOIN public.memberships AS membership
    ON membership.society_id = society_id
   AND membership.user_id = profile.id
  WHERE profile.email =
    'admin.green-meadows@demo.homeish.invalid'::extensions.citext
    AND membership.roles @> ARRAY['admin']::text[];

  SELECT profile.id, membership.id, unit.id
  INTO resident_id, resident_membership_id, resident_unit_id
  FROM public.profiles AS profile
  JOIN public.memberships AS membership
    ON membership.society_id = society_id
   AND membership.user_id = profile.id
  JOIN public.unit_occupants AS occupant
    ON occupant.society_id = society_id
   AND occupant.membership_id = membership.id
   AND occupant.status = 'active'
   AND occupant.relationship = 'owner'
  JOIN public.units AS unit
    ON unit.society_id = occupant.society_id
   AND unit.id = occupant.unit_id
  WHERE profile.email =
    'resident-owner.green-meadows@demo.homeish.invalid'::extensions.citext
    AND unit.number = 'A-01A';

  UPDATE public.vendor_documents AS document
  SET path = document.society_id::text
    || '/vendors/'
    || document.vendor_id::text
    || '/'
    || document.id::text
    || '.pdf'
  WHERE document.society_id = society_id
    AND document.title = 'Demo contractor certificate'
    AND document.path LIKE society_id::text || '/vendors/%'
    AND document.path !~
      '^[0-9a-f-]{36}/vendors/[0-9a-f-]{36}/[0-9a-f-]{36}\.pdf$';

  INSERT INTO public.expense_book_entries (
    society_id,
    account_id,
    entry_date,
    direction,
    amount_paise,
    source,
    expense_id,
    category_id,
    counterparty,
    reference,
    description,
    created_by
  )
  SELECT
    expense.society_id,
    expense.account_id,
    expense.spent_on,
    'out',
    expense.amount_paise,
    'expense',
    expense.id,
    expense.category_id,
    expense.payee,
    expense.reference,
    expense.description,
    COALESCE(expense.decided_by, admin_id)
  FROM public.expenses AS expense
  WHERE expense.society_id = society_id
    AND expense.payee = 'Demo Plumbing Supplier'
    AND expense.status = 'posted'
    AND NOT EXISTS (
      SELECT 1
      FROM public.expense_book_entries AS entry
      WHERE entry.society_id = expense.society_id
        AND entry.expense_id = expense.id
    );

  PERFORM pg_catalog.set_config('poll.lifecycle_write', 'on', true);
  PERFORM pg_catalog.set_config('poll.schedule_withdraw', 'on', true);
  PERFORM pg_catalog.set_config('poll.deadline_extension', 'on', true);
  UPDATE public.poll_votes AS vote
  SET opens_at = anchor,
      closes_at = anchor + interval '7 days',
      activated_at = anchor,
      completed_at = NULL,
      completion_mode = NULL,
      completion_reason = NULL,
      status = 'active',
      final_eligible_count = NULL,
      final_submitted_count = NULL,
      personal_data_purged_at = NULL,
      updated_at = clock_timestamp(),
      updated_by = admin_id
  WHERE vote.society_id = society_id
    AND vote.title = 'Demo poll active'
    AND ROW(
      vote.status,
      vote.opens_at,
      vote.closes_at,
      vote.activated_at,
      vote.completed_at,
      vote.completion_mode,
      vote.completion_reason,
      vote.final_eligible_count,
      vote.final_submitted_count,
      vote.personal_data_purged_at
    ) IS DISTINCT FROM ROW(
      'active'::text,
      anchor,
      anchor + interval '7 days',
      anchor,
      NULL::timestamptz,
      NULL::text,
      NULL::text,
      NULL::integer,
      NULL::integer,
      NULL::timestamptz
    );
  IF EXISTS (
    SELECT 1
    FROM public.poll_votes AS vote
    JOIN public.poll_options AS option
      ON option.society_id = vote.society_id
     AND option.vote_id = vote.id
    WHERE vote.society_id = society_id
      AND vote.title = 'Demo poll completed'
      AND (
        vote.status IS DISTINCT FROM 'completed'
        OR vote.opens_at IS DISTINCT FROM anchor - interval '2 days'
        OR vote.closes_at IS DISTINCT FROM anchor
        OR vote.completion_mode IS DISTINCT FROM 'deadline'
        OR vote.completion_reason IS NOT NULL
        OR vote.final_eligible_count IS DISTINCT FROM 43
        OR vote.final_submitted_count IS DISTINCT FROM 31
        OR vote.personal_data_purged_at IS DISTINCT FROM anchor
        OR option.final_count IS DISTINCT FROM
          CASE option.label
            WHEN 'Demo choice A' THEN 18
            WHEN 'Demo choice B' THEN 13
          END
      )
  ) THEN
    UPDATE public.poll_votes AS vote
    SET opens_at = anchor - interval '2 days',
        closes_at = anchor + interval '1 minute',
        activated_at = anchor - interval '2 days',
        completed_at = NULL,
        status = 'active',
        completion_mode = NULL,
        completion_reason = NULL,
        final_eligible_count = NULL,
        final_submitted_count = NULL,
        personal_data_purged_at = NULL
    WHERE vote.society_id = society_id
      AND vote.title = 'Demo poll completed';
    PERFORM pg_catalog.set_config('poll.finalize', 'on', true);
    UPDATE public.poll_options AS option
    SET final_count = CASE option.label
      WHEN 'Demo choice A' THEN 18
      WHEN 'Demo choice B' THEN 13
    END
    FROM public.poll_votes AS vote
    WHERE option.society_id = vote.society_id
      AND option.vote_id = vote.id
      AND vote.society_id = society_id
      AND vote.title = 'Demo poll completed';
    UPDATE public.poll_votes AS vote
    SET opens_at = anchor - interval '2 days',
        closes_at = anchor,
        activated_at = anchor - interval '2 days',
        completed_at = anchor,
        status = 'completed',
        completion_mode = 'deadline',
        completion_reason = NULL,
        final_eligible_count = 43,
        final_submitted_count = 31,
        personal_data_purged_at = anchor,
        updated_at = anchor,
        updated_by = admin_id
    WHERE vote.society_id = society_id
      AND vote.title = 'Demo poll completed';
  END IF;
  PERFORM pg_catalog.set_config('poll.finalize', 'off', true);
  PERFORM pg_catalog.set_config('poll.lifecycle_write', 'off', true);
  PERFORM pg_catalog.set_config('poll.schedule_withdraw', 'off', true);
  PERFORM pg_catalog.set_config('poll.deadline_extension', 'off', true);

  INSERT INTO public.poll_electorate (
    society_id,
    vote_id,
    unit_id,
    membership_id,
    user_id,
    representative_name,
    unit_label,
    block_id
  )
  SELECT
    vote.society_id,
    vote.id,
    resident_unit_id,
    resident_membership_id,
    resident_id,
    'Demo Resident 1',
    'Demo Block A-A-01A',
    unit.block_id
  FROM public.poll_votes AS vote
  JOIN public.units AS unit
    ON unit.society_id = vote.society_id
   AND unit.id = resident_unit_id
  WHERE vote.society_id = society_id
    AND vote.title = 'Demo poll active'
    AND NOT EXISTS (
      SELECT 1
      FROM public.poll_electorate AS existing
      WHERE existing.society_id = vote.society_id
        AND existing.vote_id = vote.id
        AND existing.unit_id = resident_unit_id
    );

  PERFORM pg_catalog.set_config('homeish.demo_repair', 'on', true);
  INSERT INTO public.meeting_invited_units (
    society_id,
    meeting_id,
    unit_id,
    unit_label
  )
  SELECT
    meeting.society_id,
    meeting.id,
    unit.id,
    block.name || '-' || unit.number
  FROM public.meetings AS meeting
  JOIN public.units AS unit
    ON unit.society_id = meeting.society_id
   AND unit.id = resident_unit_id
  JOIN public.blocks AS block
    ON block.society_id = unit.society_id
   AND block.id = unit.block_id
  WHERE meeting.society_id = society_id
    AND meeting.status <> 'draft'
    AND meeting.meeting_type <> 'committee'
    AND meeting.title IN (
      'Demo meeting scheduled',
      'Demo meeting held',
      'Demo meeting cancelled'
    )
    AND NOT EXISTS (
      SELECT 1
      FROM public.meeting_invited_units AS existing
      WHERE existing.society_id = meeting.society_id
        AND existing.meeting_id = meeting.id
        AND existing.unit_id = unit.id
    );
  PERFORM pg_catalog.set_config('homeish.demo_repair', 'off', true);

  FOR completed_move IN
    SELECT
      move.id,
      move.unit_id,
      move.completed_at,
      unit.number
    FROM public.tenancy_moves AS move
    JOIN public.units AS unit
      ON unit.society_id = move.society_id
     AND unit.id = move.unit_id
    WHERE move.society_id = society_id
      AND move.kind = 'move_in'
      AND move.status = 'completed'
      AND move.completed_at <= anchor - interval '6 months'
      AND move.owner_consent_occupancy_id IS NULL
  LOOP
    SELECT profile.id
    INTO synthetic_owner_id
    FROM public.profiles AS profile
    WHERE profile.email = (
      'completed-owner-' || completed_move.number
      || '.green-meadows@demo.homeish.invalid'
    )::extensions.citext;
    IF synthetic_owner_id IS NULL THEN
      synthetic_owner_id := private.demo_seed_account(
        'completed-owner-' || completed_move.number
          || '.green-meadows@demo.homeish.invalid',
        'Demo Completed Owner ' || completed_move.number,
        'en',
        pg_catalog.abs(pg_catalog.hashtext(completed_move.id::text)::bigint),
        completed_move.completed_at
      );
      synthetic_owner_membership_id := private.demo_seed_membership(
        society_id,
        synthetic_owner_id,
        ARRAY['resident']::text[],
        completed_move.completed_at
      );
    ELSE
      SELECT membership.id
      INTO synthetic_owner_membership_id
      FROM public.memberships AS membership
      WHERE membership.society_id = society_id
        AND membership.user_id = synthetic_owner_id
      LIMIT 1;
    END IF;

    SELECT occupant.id
    INTO synthetic_owner_occupancy_id
    FROM public.unit_occupants AS occupant
    WHERE occupant.society_id = society_id
      AND occupant.unit_id = completed_move.unit_id
      AND occupant.membership_id = synthetic_owner_membership_id
      AND occupant.relationship = 'owner'
    LIMIT 1;
    IF synthetic_owner_occupancy_id IS NULL THEN
      INSERT INTO public.unit_occupants (
        society_id,
        unit_id,
        membership_id,
        relationship,
        is_primary,
        is_approver,
        status,
        started_at,
        created_by
      )
      VALUES (
        society_id,
        completed_move.unit_id,
        synthetic_owner_membership_id,
        'owner',
        false,
        true,
        'active',
        completed_move.completed_at::date,
        admin_id
      )
      RETURNING id INTO synthetic_owner_occupancy_id;
    END IF;

    UPDATE public.tenancy_moves AS move
    SET owner_consent_occupancy_id = synthetic_owner_occupancy_id,
        consented_at = completed_move.completed_at,
        consented_by = synthetic_owner_id
    WHERE move.id = completed_move.id
      AND move.owner_consent_occupancy_id IS NULL;
  END LOOP;

  INSERT INTO public.tenancy_documents (
    society_id,
    move_id,
    kind,
    path,
    content_type,
    size_bytes,
    purge_after,
    created_by
  )
  SELECT
    move.society_id,
    move.id,
    'rental_agreement',
    move.society_id::text
      || '/moves/'
      || move.id::text
      || '/rental_agreement/'
      || pg_catalog.gen_random_uuid()::text
      || '.pdf',
    'application/pdf',
    1024,
    move.completed_at + interval '1 year',
    COALESCE(move.created_by, admin_id)
  FROM public.tenancy_moves AS move
  WHERE move.society_id = society_id
    AND move.kind = 'move_in'
    AND move.status = 'completed'
    AND move.completed_at <= anchor - interval '6 months'
    AND NOT EXISTS (
      SELECT 1
      FROM public.tenancy_documents AS existing
      WHERE existing.society_id = move.society_id
        AND existing.move_id = move.id
        AND existing.kind = 'rental_agreement'
    );

  INSERT INTO public.tenancy_events (
    society_id,
    move_id,
    action,
    status,
    reason,
    created_at,
    created_by,
    request_id
  )
  SELECT
    move.society_id,
    move.id,
    event.action,
    event.status,
    NULL,
    move.completed_at,
    CASE event.action
      WHEN 'consented' THEN move.consented_by
      ELSE admin_id
    END,
    'p67-demo-' || event.action || '-' || move.id::text
  FROM public.tenancy_moves AS move
  CROSS JOIN (
    VALUES
      ('document_attached'::text, 'awaiting_consent'::text),
      ('consented'::text, 'pending_review'::text),
      ('completed'::text, 'completed'::text)
  ) AS event(action, status)
  WHERE move.society_id = society_id
    AND move.kind = 'move_in'
    AND move.status = 'completed'
    AND move.completed_at <= anchor - interval '6 months'
    AND NOT EXISTS (
      SELECT 1
      FROM public.tenancy_events AS existing
      WHERE existing.society_id = move.society_id
        AND existing.move_id = move.id
        AND existing.action = event.action
    );

  INSERT INTO public.sos_alert_events (
    society_id,
    alert_id,
    action,
    status,
    note,
    created_at,
    created_by,
    request_id
  )
  SELECT
    alert.society_id,
    alert.id,
    event.action,
    event.status,
    CASE WHEN event.action = 'closed' THEN alert.close_note END,
    event.at,
    event.actor,
    'p67-demo-' || event.action || '-' || alert.id::text
  FROM public.sos_alerts AS alert
  CROSS JOIN LATERAL (
    VALUES
      ('raised'::text, 'raised'::text, alert.raised_at, alert.raised_by),
      (
        'acknowledged'::text,
        'acknowledged'::text,
        alert.acknowledged_at,
        alert.acknowledged_by
      ),
      ('closed'::text, 'closed'::text, alert.closed_at, alert.closed_by),
      ('cancelled'::text, 'cancelled'::text, alert.closed_at, alert.closed_by)
  ) AS event(action, status, at, actor)
  WHERE alert.society_id = society_id
    AND alert.note IN (
      'Synthetic raised alert',
      'Synthetic acknowledged alert',
      'Synthetic resolved alert',
      'Synthetic cancelled alert'
    )
    AND event.at IS NOT NULL
    AND (
      (event.action <> 'closed'
        OR alert.status = 'closed')
      AND (event.action <> 'cancelled'
        OR alert.status = 'cancelled')
    )
    AND NOT EXISTS (
      SELECT 1
      FROM public.sos_alert_events AS existing
      WHERE existing.society_id = alert.society_id
        AND existing.alert_id = alert.id
        AND existing.action = event.action
    );
END;
$$;

REVOKE ALL ON FUNCTION private.demo_repair_complete_uat_records(
  jsonb,
  date
) FROM PUBLIC, anon, authenticated, service_role;

ALTER FUNCTION private.demo_seed_specialist_records(jsonb, date)
  RENAME TO demo_seed_specialist_records_before_p67_complete;

REVOKE ALL ON FUNCTION private.demo_seed_specialist_records_before_p67_complete(
  jsonb,
  date
) FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION private.demo_seed_specialist_records(
  p_society jsonb,
  p_reset_day date
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  PERFORM private.demo_seed_specialist_records_before_p67_complete(
    p_society,
    p_reset_day
  );
  PERFORM private.demo_repair_complete_uat_records(
    p_society,
    p_reset_day
  );
END;
$$;

REVOKE ALL ON FUNCTION private.demo_seed_specialist_records(
  jsonb,
  date
) FROM PUBLIC, anon, authenticated, service_role;

DO $$
DECLARE
  demo_society record;
BEGIN
  FOR demo_society IN
    SELECT pg_catalog.jsonb_build_object(
      'societyId', society.id,
      'slug', society.slug
    ) AS value
    FROM public.societies AS society
    WHERE society.is_demo
  LOOP
    PERFORM private.demo_repair_complete_uat_records(
      demo_society.value,
      current_date
    );
  END LOOP;
END;
$$;
