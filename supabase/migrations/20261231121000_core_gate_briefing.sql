-- Compose a count-only or named gate briefing from existing enabled sources.
CREATE OR REPLACE FUNCTION public.gate_shift_briefing(
  p_actor_id uuid,
  p_society_id uuid,
  p_guard_id uuid,
  p_named_access boolean,
  p_now timestamptz
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  now_local date;
  tomorrow timestamp;
  result jsonb;
BEGIN
  IF NOT private.delivery_guard_allowed(
    p_actor_id, p_society_id, p_guard_id
  ) THEN
    RAISE EXCEPTION 'Guard identification is required.' USING ERRCODE = '42501';
  END IF;
  now_local := (p_now AT TIME ZONE 'Asia/Kolkata')::date;
  tomorrow := ((now_local + 1)::timestamp) AT TIME ZONE 'Asia/Kolkata';
  SELECT jsonb_build_object(
    'identified', true,
    'named', COALESCE(p_named_access, false),
    'counts', jsonb_build_object(
      'expectedNow', (
        SELECT count(*) FROM public.delivery_pre_announcements AS expected
        WHERE expected.society_id = p_society_id
          AND expected.status = 'expected'
          AND expected.expected_from <= p_now
          AND expected.expected_to > p_now
      ) + (
        SELECT count(*) FROM public.visitor_pre_approvals AS approval
        WHERE approval.society_id = p_society_id
          AND approval.status = 'active'
          AND approval.valid_from <= p_now
          AND approval.valid_to > p_now
      ),
      'laterToday', (
        SELECT count(*) FROM public.delivery_pre_announcements AS expected
        WHERE expected.society_id = p_society_id
          AND expected.status = 'expected'
          AND expected.expected_from > p_now
          AND expected.expected_from < tomorrow
      ) + (
        SELECT count(*) FROM public.visitor_pre_approvals AS approval
        WHERE approval.society_id = p_society_id
          AND approval.status = 'active'
          AND approval.valid_from > p_now
          AND approval.valid_from < tomorrow
      ),
      'parcelsWaiting', (
        SELECT count(*) FROM public.delivery_entries AS entry
        WHERE entry.society_id = p_society_id
          AND entry.custody_format_version = 1
          AND entry.status = 'left_at_gate'
      ),
      'overdue', (
        SELECT count(*) FROM public.delivery_entries AS entry
        JOIN public.module_configs AS config
          ON config.society_id = entry.society_id
          AND config.module_key = 'delivery'
        WHERE entry.society_id = p_society_id
          AND entry.custody_format_version = 1
          AND entry.status = 'left_at_gate'
          AND entry.received_at <= p_now
            - make_interval(days => COALESCE(
              (config.settings->>'uncollected_days')::integer, 3
            ))
      )
    ),
    'arrivals', CASE WHEN p_named_access THEN (
      SELECT COALESCE(jsonb_agg(arrival ORDER BY arrival->>'startsAt'), '[]'::jsonb)
      FROM (
        SELECT jsonb_build_object(
          'kind', 'visitor', 'name', approval.visitor_name,
          'unit', COALESCE(block.name || ' · ', '') || unit.number,
          'startsAt', approval.valid_from, 'endsAt', approval.valid_to
        ) AS arrival
        FROM public.visitor_pre_approvals AS approval
        JOIN public.units AS unit ON unit.id = approval.unit_id
        LEFT JOIN public.blocks AS block ON block.id = unit.block_id
        WHERE approval.society_id = p_society_id
          AND approval.status = 'active'
          AND approval.valid_to > p_now
          AND approval.valid_from < tomorrow
        UNION ALL
        SELECT jsonb_build_object(
          'kind', 'delivery', 'name', expected.platform,
          'unit', COALESCE(block.name || ' · ', '') || unit.number,
          'startsAt', expected.expected_from, 'endsAt', expected.expected_to
        )
        FROM public.delivery_pre_announcements AS expected
        JOIN public.units AS unit ON unit.id = expected.unit_id
        LEFT JOIN public.blocks AS block ON block.id = unit.block_id
        WHERE expected.society_id = p_society_id
          AND expected.status = 'expected'
          AND expected.expected_to > p_now
          AND expected.expected_from < tomorrow
      ) AS arrivals
    ) ELSE '[]'::jsonb END
  ) INTO result;
  RETURN result;
END;
$$;
REVOKE ALL ON FUNCTION public.gate_shift_briefing(
  uuid, uuid, uuid, boolean, timestamptz
) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.gate_shift_briefing(
  uuid, uuid, uuid, boolean, timestamptz
) TO service_role;
