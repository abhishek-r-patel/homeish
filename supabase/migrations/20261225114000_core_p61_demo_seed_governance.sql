-- Add synthetic governance, community and major-works states for Green Meadows.
CREATE FUNCTION private.demo_seed_governance_records(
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
  admin_id uuid;
  admin_membership_id uuid;
  anchor timestamptz := p_reset_day::timestamp AT TIME ZONE 'Asia/Kolkata';
  event_id uuid;
  group_id uuid;
  meeting_id uuid;
  membership_id uuid;
  resident_id uuid;
  resident_membership_id uuid;
  society_id uuid := (p_society ->> 'societyId')::uuid;
  status_value text;
  unit_id uuid := (p_society -> 'unitIds' ->> 0)::uuid;
  vote_id uuid;
BEGIN
  IF p_society ->> 'slug' <> 'green-meadows' THEN
    RETURN;
  END IF;

  SELECT profile.id, membership.id
  INTO admin_id, admin_membership_id
  FROM public.profiles AS profile
  JOIN public.memberships AS membership
    ON membership.society_id = (society_id)
   AND membership.user_id = profile.id
  WHERE profile.email =
    'admin.green-meadows@demo.homeish.invalid'::extensions.citext
    AND membership.roles @> ARRAY['admin']::text[];

  SELECT profile.id, membership.id
  INTO resident_id, resident_membership_id
  FROM public.profiles AS profile
  JOIN public.memberships AS membership
    ON membership.society_id = (society_id)
   AND membership.user_id = profile.id
  WHERE profile.email =
    'resident-owner.green-meadows@demo.homeish.invalid'::extensions.citext;

  FOR status_value IN
    SELECT unnest(ARRAY[
      'draft',
      'scheduled',
      'active',
      'completed',
      'cancelled'
    ]::text[])
  LOOP
    INSERT INTO public.poll_votes (
      society_id,
      voting_type,
      selection_mode,
      title,
      instructions,
      status,
      client_request_id,
      created_by,
      updated_by
    )
    VALUES (
      society_id,
      'public',
      'single',
      '',
      'Synthetic poll with made-up choices.',
      'draft',
      'demo-poll-' || status_value,
      admin_id,
      admin_id
    )
    RETURNING id INTO vote_id;

    INSERT INTO public.poll_options (
      society_id,
      vote_id,
      label,
      position
    )
    VALUES
      (society_id, vote_id, 'Demo choice A', 1),
      (society_id, vote_id, 'Demo choice B', 2);

    PERFORM pg_catalog.set_config('poll.lifecycle_write', 'on', true);
    UPDATE public.poll_votes
    SET status = status_value,
        title = CASE WHEN status_value = 'draft'
          THEN '' ELSE 'Demo poll ' || status_value END,
        tenant_voting = CASE WHEN status_value = 'draft'
          THEN NULL ELSE true END,
        opens_at = CASE WHEN status_value IN ('active', 'completed')
          THEN anchor - interval '2 days' ELSE NULL END,
        closes_at = CASE WHEN status_value IN ('active', 'completed')
          THEN anchor + interval '2 days'
          WHEN status_value = 'scheduled'
          THEN anchor + interval '5 days'
          ELSE NULL END,
        scheduled_at = CASE WHEN status_value = 'scheduled'
          THEN anchor - interval '1 day' ELSE NULL END,
        activated_at = CASE WHEN status_value IN ('active', 'completed')
          THEN anchor - interval '2 days' ELSE NULL END,
        completed_at = CASE WHEN status_value = 'completed'
          THEN anchor ELSE NULL END,
        completion_mode = CASE WHEN status_value = 'completed'
          THEN 'early' ELSE NULL END,
        completion_reason = CASE WHEN status_value = 'completed'
          THEN 'Synthetic demo poll completed early' ELSE NULL END,
        cancelled_at = CASE WHEN status_value = 'cancelled'
          THEN anchor - interval '1 day' ELSE NULL END,
        cancellation_reason = CASE WHEN status_value = 'cancelled'
          THEN 'Synthetic poll withdrawn for the demo' ELSE NULL END,
        final_eligible_count = CASE WHEN status_value = 'completed'
          THEN 43 ELSE NULL END,
        final_submitted_count = CASE WHEN status_value = 'completed'
          THEN 31 ELSE NULL END,
        updated_at = anchor,
        updated_by = admin_id
    WHERE id = vote_id;
    PERFORM pg_catalog.set_config('poll.lifecycle_write', 'off', true);
  END LOOP;

  FOR status_value IN
    SELECT unnest(ARRAY[
      'draft',
      'scheduled',
      'held',
      'cancelled'
    ]::text[])
  LOOP
    INSERT INTO public.meetings (
      society_id,
      meeting_type,
      status,
      title,
      description,
      starts_at,
      ends_at,
      venue,
      invitee_scope,
      notice_required_days,
      notice_given_days,
      quorum_percent,
      client_request_id,
      created_by,
      updated_by,
      scheduled_at,
      held_at,
      held_by,
      cancelled_at,
      cancelled_by,
      cancellation_reason
    )
    VALUES (
      society_id,
      CASE WHEN status_value = 'draft' THEN 'committee' ELSE 'agm' END,
      status_value,
      CASE WHEN status_value = 'draft'
        THEN '' ELSE 'Demo meeting ' || status_value END,
      'Synthetic meeting for Homeish UAT.',
      CASE WHEN status_value = 'draft'
        THEN NULL ELSE anchor + interval '7 days' END,
      CASE WHEN status_value = 'draft'
        THEN NULL ELSE anchor + interval '7 days 2 hours' END,
      CASE WHEN status_value = 'draft'
        THEN NULL ELSE 'Demo Clubhouse' END,
      'default',
      CASE WHEN status_value = 'draft' THEN NULL ELSE 7 END,
      CASE WHEN status_value = 'draft' THEN NULL ELSE 7 END,
      CASE WHEN status_value = 'draft' THEN NULL ELSE 25 END,
      'demo-meeting-' || status_value,
      admin_id,
      admin_id,
      CASE WHEN status_value = 'draft'
        THEN NULL ELSE anchor - interval '7 days' END,
      CASE WHEN status_value = 'held'
        THEN anchor + interval '7 days' ELSE NULL END,
      CASE WHEN status_value = 'held' THEN admin_id ELSE NULL END,
      CASE WHEN status_value = 'cancelled'
        THEN anchor - interval '1 day' ELSE NULL END,
      CASE WHEN status_value = 'cancelled' THEN admin_id ELSE NULL END,
      CASE WHEN status_value = 'cancelled'
        THEN 'Synthetic meeting moved to another demo date' ELSE NULL END
    )
    RETURNING id INTO meeting_id;

    IF status_value IN ('draft', 'scheduled') THEN
      INSERT INTO public.meeting_agenda_items (
        society_id,
        meeting_id,
        position,
        title,
        description
      )
      VALUES (
        society_id,
        meeting_id,
        1,
        'Synthetic maintenance proposal',
        'Review the made-up maintenance plan.'
      );
    END IF;
  END LOOP;

  FOR status_value IN
    SELECT unnest(ARRAY['draft', 'published', 'cancelled']::text[])
  LOOP
    INSERT INTO public.events (
      society_id,
      status,
      title,
      description,
      venue,
      starts_at,
      ends_at,
      rsvp_deadline,
      capacity,
      max_per_unit,
      contribution_type,
      contribution_paise,
      audience_scope,
      client_request_id,
      created_by,
      updated_by,
      published_at,
      published_by,
      cancelled_at,
      cancelled_by,
      cancellation_reason
    )
    VALUES (
      society_id,
      status_value,
      CASE WHEN status_value = 'draft'
        THEN '' ELSE 'Demo community event ' || status_value END,
      'Synthetic community event for the demo.',
      CASE WHEN status_value = 'draft'
        THEN NULL ELSE 'Demo Clubhouse' END,
      anchor + interval '10 days',
      anchor + interval '10 days 3 hours',
      anchor + interval '8 days',
      80,
      6,
      'none',
      0,
      'all',
      gen_random_uuid(),
      admin_id,
      admin_id,
      CASE WHEN status_value = 'draft'
        THEN NULL ELSE anchor - interval '2 days' END,
      CASE WHEN status_value = 'draft' THEN NULL ELSE admin_id END,
      CASE WHEN status_value = 'cancelled'
        THEN anchor - interval '1 day' ELSE NULL END,
      CASE WHEN status_value = 'cancelled' THEN admin_id ELSE NULL END,
      CASE WHEN status_value = 'cancelled'
        THEN 'Synthetic weather change' ELSE NULL END
    )
    RETURNING id INTO event_id;

    IF status_value = 'published' THEN
      INSERT INTO public.event_rsvps (
        society_id,
        event_id,
        unit_id,
        status,
        headcount,
        responded_by
      )
      VALUES (
        society_id,
        event_id,
        unit_id,
        'going',
        3,
        resident_id
      );
    END IF;
  END LOOP;

  INSERT INTO public.community_groups (
    society_id,
    name,
    description,
    status,
    created_by,
    updated_by
  )
  VALUES
    (
      society_id,
      'Demo Garden Group',
      'Synthetic neighbour conversations.',
      'active',
      admin_id,
      admin_id
    ),
    (
      society_id,
      'Demo Archived Group',
      'Synthetic archived conversation.',
      'archived',
      admin_id,
      admin_id
    );

  SELECT group_row.id INTO group_id
  FROM public.community_groups AS group_row
  WHERE group_row.society_id = (society_id)
    AND group_row.status = 'active';

  INSERT INTO public.community_group_members (
    society_id,
    group_id,
    membership_id
  )
  VALUES (society_id, group_id, resident_membership_id);

  INSERT INTO public.community_posts (
    society_id,
    group_id,
    author_membership_id,
    author_user_id,
    author_name,
    author_unit_label,
    body,
    status,
    moderation_reason,
    moderated_by,
    moderated_at,
    client_request_id
  )
  SELECT
    society_id,
    group_id,
    resident_membership_id,
    resident_id,
    'Demo Resident 1',
    'A-01A',
    'Synthetic community post ' || state.value || '.',
    state.value,
    CASE WHEN state.value IN ('rejected', 'removed')
      THEN 'Synthetic moderation reason' ELSE NULL END,
    CASE WHEN state.value = 'pending' THEN NULL ELSE admin_id END,
    CASE WHEN state.value = 'pending' THEN NULL ELSE anchor END,
    gen_random_uuid()
  FROM (VALUES
    ('pending'),
    ('approved'),
    ('rejected'),
    ('hidden'),
    ('removed'),
    ('withdrawn')
  ) AS state(value);

  INSERT INTO public.community_listings (
    society_id,
    author_membership_id,
    author_user_id,
    author_name,
    author_unit_label,
    listing_type,
    title,
    description,
    price_paise,
    status,
    moderation_reason,
    moderated_by,
    moderated_at,
    approved_at,
    expires_at,
    client_request_id
  )
  SELECT
    society_id,
    resident_membership_id,
    resident_id,
    'Demo Resident 1',
    'A-01A',
    'give_away',
    'Demo give-away ' || state.value,
    'Synthetic community listing.',
    NULL,
    state.value,
    CASE WHEN state.value IN ('rejected', 'removed')
      THEN 'Synthetic moderation reason' ELSE NULL END,
    CASE WHEN state.value = 'pending' THEN NULL ELSE admin_id END,
    CASE WHEN state.value = 'pending' THEN NULL ELSE anchor END,
    CASE WHEN state.value = 'approved' THEN anchor ELSE NULL END,
    CASE WHEN state.value = 'approved'
      THEN anchor + interval '30 days' ELSE NULL END,
    gen_random_uuid()
  FROM (VALUES
    ('pending'),
    ('approved'),
    ('rejected'),
    ('hidden'),
    ('removed'),
    ('withdrawn')
  ) AS state(value);

  INSERT INTO public.major_works_projects (
    society_id,
    title,
    location,
    category,
    priority,
    estimate_paise,
    planned_start_on,
    planned_end_on,
    actual_start_on,
    actual_end_on,
    progress_percent,
    notes,
    status,
    status_reason,
    resume_status,
    typed_budget_paise,
    client_request_id,
    created_by,
    updated_by
  )
  SELECT
    society_id,
    'Demo major work ' || state.value,
    'Demo Block ' || position,
    'waterproofing',
    CASE WHEN position % 2 = 0 THEN 'high' ELSE 'medium' END,
    15000000 + position * 100000,
    (anchor + interval '30 days')::date,
    (anchor + interval '90 days')::date,
    CASE WHEN state.value IN ('in_progress', 'completed')
      THEN (anchor - interval '30 days')::date ELSE NULL END,
    CASE WHEN state.value = 'completed'
      THEN (anchor - interval '1 day')::date ELSE NULL END,
    CASE
      WHEN state.value = 'completed' THEN 100
      WHEN state.value = 'in_progress' THEN 45
      ELSE 0
    END,
    'Synthetic major-works row.',
    state.value,
    CASE WHEN state.value IN ('on_hold', 'cancelled')
      THEN 'Synthetic status reason' ELSE NULL END,
    CASE WHEN state.value = 'on_hold'
      THEN 'in_progress' ELSE NULL END,
    15000000 + position * 100000,
    gen_random_uuid(),
    admin_id,
    admin_id
  FROM (
    VALUES
      ('planned', 1),
      ('quoting', 2),
      ('approved', 3),
      ('in_progress', 4),
      ('on_hold', 5),
      ('completed', 6),
      ('cancelled', 7)
  ) AS state(value, position);
END;
$$;

REVOKE ALL ON FUNCTION private.demo_seed_governance_records(jsonb, date)
  FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.demo_seed_apply(
  p_reset_day date,
  p_request_trace text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  green_meadows jsonb;
  gulmohar jsonb;
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'Demo seed requires service role.' USING ERRCODE = '42501';
  END IF;
  IF p_reset_day IS NULL
    OR p_request_trace IS NULL
    OR char_length(p_request_trace) NOT BETWEEN 1 AND 120
  THEN
    RAISE EXCEPTION 'A reset day and request trace are required.'
      USING ERRCODE = '22023';
  END IF;
  IF EXISTS (
    SELECT 1
    FROM public.societies
    WHERE is_demo
  ) THEN
    RAISE EXCEPTION 'Demo societies already exist; reset them before seeding.'
      USING ERRCODE = '23505';
  END IF;

  green_meadows := private.demo_seed_base_society(
    'Green Meadows Residency',
    'green-meadows',
    'Bangalore',
    50,
    true,
    'en',
    'individual',
    p_reset_day
  );
  gulmohar := private.demo_seed_base_society(
    'Gulmohar Apartments',
    'gulmohar',
    'Pune',
    30,
    false,
    'hi',
    'shared',
    p_reset_day
  );

  PERFORM private.demo_seed_mvp_records(green_meadows, p_reset_day);
  PERFORM private.demo_seed_mvp_records(gulmohar, p_reset_day);
  PERFORM private.demo_seed_operations_records(green_meadows, p_reset_day);
  PERFORM private.demo_seed_extended_records(green_meadows, p_reset_day);
  PERFORM private.demo_seed_governance_records(green_meadows, p_reset_day);

  RETURN pg_catalog.jsonb_build_object(
    'greenMeadows', green_meadows,
    'gulmohar',
    gulmohar,
    'resetDay', p_reset_day,
    'requestTrace', p_request_trace
  );
END;
$$;

REVOKE ALL ON FUNCTION public.demo_seed_apply(date, text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.demo_seed_apply(date, text)
  TO service_role;
