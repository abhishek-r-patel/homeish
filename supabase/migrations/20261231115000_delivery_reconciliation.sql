-- Add desk locations, one-step moves and physical shift counts.
CREATE TABLE public.delivery_counts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  society_id uuid NOT NULL,
  desk_id uuid NOT NULL,
  initiated_by_guard_id uuid NOT NULL,
  signed_by_guard_id uuid,
  started_at timestamptz NOT NULL DEFAULT now(),
  signed_at timestamptz,
  version integer NOT NULL DEFAULT 1,
  state text NOT NULL DEFAULT 'open',
  expected_count integer NOT NULL CHECK (expected_count >= 0),
  checked_count integer NOT NULL DEFAULT 0,
  missing_count integer NOT NULL DEFAULT 0,
  extra_count integer NOT NULL DEFAULT 0,
  request_id text NOT NULL,
  CONSTRAINT delivery_counts_society_id_id_key UNIQUE (society_id, id),
  CONSTRAINT delivery_counts_state_check CHECK (state IN ('open', 'signed')),
  CONSTRAINT delivery_counts_desk_fkey
    FOREIGN KEY (society_id, desk_id)
    REFERENCES public.delivery_desks (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT delivery_counts_initiator_fkey
    FOREIGN KEY (society_id, initiated_by_guard_id)
    REFERENCES public.guard_roster (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT delivery_counts_signer_fkey
    FOREIGN KEY (society_id, signed_by_guard_id)
    REFERENCES public.guard_roster (society_id, id) ON DELETE RESTRICT
);
CREATE UNIQUE INDEX delivery_counts_one_open_idx
  ON public.delivery_counts (society_id, desk_id)
  WHERE state = 'open';

CREATE TABLE public.delivery_count_lines (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  society_id uuid NOT NULL,
  count_id uuid NOT NULL,
  entry_id uuid,
  expected_reference text,
  expected_entry_version integer,
  result text NOT NULL DEFAULT 'unchecked',
  actual_reference text,
  checked_by_guard_id uuid,
  checked_at timestamptz,
  version integer NOT NULL DEFAULT 1,
  CONSTRAINT delivery_count_lines_result_check CHECK (
    result IN ('unchecked', 'found', 'missing', 'extra')
  ),
  CONSTRAINT delivery_count_lines_count_fkey
    FOREIGN KEY (society_id, count_id)
    REFERENCES public.delivery_counts (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT delivery_count_lines_entry_fkey
    FOREIGN KEY (society_id, entry_id)
    REFERENCES public.delivery_entries (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT delivery_count_lines_guard_fkey
    FOREIGN KEY (society_id, checked_by_guard_id)
    REFERENCES public.guard_roster (society_id, id) ON DELETE RESTRICT
);
CREATE UNIQUE INDEX delivery_count_lines_entry_idx
  ON public.delivery_count_lines (count_id, entry_id)
  WHERE entry_id IS NOT NULL;

ALTER TABLE public.delivery_counts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.delivery_count_lines ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.delivery_counts, public.delivery_count_lines
  FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE
  ON public.delivery_counts, public.delivery_count_lines TO service_role;

CREATE OR REPLACE FUNCTION public.delivery_locations_list(p_society_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT private.has_role(
    p_society_id, ARRAY['admin', 'committee', 'guard']::text[]
  ) OR NOT private.module_enabled(p_society_id, 'delivery') THEN
    RAISE EXCEPTION 'Delivery location access is required.'
      USING ERRCODE = '42501';
  END IF;
  RETURN COALESCE((
    SELECT jsonb_agg(
      jsonb_build_object(
        'id', desk.id, 'name', desk.name, 'version', desk.version,
        'shelves', COALESCE((
          SELECT jsonb_agg(jsonb_build_object(
            'id', shelf.id, 'name', shelf.name, 'version', shelf.version
          ) ORDER BY shelf.name)
          FROM public.delivery_shelves AS shelf
          WHERE shelf.society_id = desk.society_id
            AND shelf.desk_id = desk.id AND shelf.archived_at IS NULL
        ), '[]'::jsonb)
      ) ORDER BY desk.created_at
    )
    FROM public.delivery_desks AS desk
    WHERE desk.society_id = p_society_id AND desk.archived_at IS NULL
  ), '[]'::jsonb);
END;
$$;

CREATE OR REPLACE FUNCTION public.delivery_custody_guard_queue(
  p_society_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT private.has_role(p_society_id, ARRAY['guard', 'admin']::text[])
     OR NOT private.module_enabled(p_society_id, 'delivery') THEN
    RAISE EXCEPTION 'Delivery desk access is required.' USING ERRCODE = '42501';
  END IF;
  RETURN jsonb_build_object(
    'requested', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'id', entry.id, 'unitId', entry.unit_id,
        'unit', coalesce(block.name || ' · ', '') || unit.number,
        'company', entry.company, 'type', entry.delivery_type,
        'version', entry.custody_version
      ) ORDER BY entry.created_at)
      FROM public.delivery_entries AS entry
      JOIN public.units AS unit ON unit.id = entry.unit_id
      LEFT JOIN public.blocks AS block ON block.id = unit.block_id
      WHERE entry.society_id = p_society_id
        AND entry.custody_format_version = 1
        AND entry.status = 'desk_requested'
    ), '[]'::jsonb),
    'stock', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'id', entry.id, 'unitId', entry.unit_id,
        'unit', coalesce(block.name || ' · ', '') || unit.number,
        'company', entry.company, 'type', entry.delivery_type,
        'reference', entry.physical_reference,
        'deskId', entry.current_desk_id, 'shelfId', entry.current_shelf_id,
        'desk', desk.name, 'shelf', shelf.name,
        'receivedAt', entry.received_at, 'version', entry.custody_version
      ) ORDER BY entry.received_at)
      FROM public.delivery_entries AS entry
      JOIN public.units AS unit ON unit.id = entry.unit_id
      LEFT JOIN public.blocks AS block ON block.id = unit.block_id
      JOIN public.delivery_desks AS desk ON desk.id = entry.current_desk_id
      JOIN public.delivery_shelves AS shelf ON shelf.id = entry.current_shelf_id
      WHERE entry.society_id = p_society_id
        AND entry.custody_format_version = 1
        AND entry.status = 'left_at_gate'
    ), '[]'::jsonb),
    'counts', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'id', delivery_count.id, 'deskId', delivery_count.desk_id,
        'version', delivery_count.version, 'expected', delivery_count.expected_count,
        'checked', delivery_count.checked_count,
        'lines', COALESCE((
          SELECT jsonb_agg(jsonb_build_object(
            'id', line.id, 'entryId', line.entry_id,
            'reference', line.expected_reference,
            'result', line.result, 'version', line.version
          ) ORDER BY line.expected_reference)
          FROM public.delivery_count_lines AS line
          WHERE line.count_id = delivery_count.id
        ), '[]'::jsonb)
      ) ORDER BY delivery_count.started_at)
      FROM public.delivery_counts AS delivery_count
      WHERE delivery_count.society_id = p_society_id
        AND delivery_count.state = 'open'
    ), '[]'::jsonb),
    'resolutionCases', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'id', delivery_case.id, 'entryId', entry.id, 'kind', delivery_case.kind,
        'unit', coalesce(block.name || ' · ', '') || unit.number,
        'reference', entry.physical_reference, 'company', entry.company,
        'version', entry.custody_version
      ) ORDER BY delivery_case.opened_at)
      FROM public.delivery_cases AS delivery_case
      JOIN public.delivery_entries AS entry ON entry.id = delivery_case.entry_id
      JOIN public.units AS unit ON unit.id = entry.unit_id
      LEFT JOIN public.blocks AS block ON block.id = unit.block_id
      WHERE delivery_case.society_id = p_society_id
        AND delivery_case.state IN ('open', 'investigating')
        AND delivery_case.kind IN ('return', 'damage', 'disposal')
    ), '[]'::jsonb)
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.delivery_save_location(
  p_actor_id uuid,
  p_society_id uuid,
  p_desk_id uuid,
  p_shelf_id uuid,
  p_name text,
  p_expected_version integer,
  p_request_id text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  target_id uuid;
  target_version integer;
BEGIN
  IF NOT private.user_has_role(p_society_id, ARRAY['admin']::text[], p_actor_id)
     OR NOT private.society_writable(p_society_id)
     OR char_length(btrim(COALESCE(p_name, ''))) NOT BETWEEN 1 AND 60 THEN
    RAISE EXCEPTION 'Administrator access is required.' USING ERRCODE = '42501';
  END IF;
  IF p_shelf_id IS NOT NULL THEN
    UPDATE public.delivery_shelves
    SET name = btrim(p_name), version = version + 1, updated_by = p_actor_id
    WHERE society_id = p_society_id AND id = p_shelf_id
      AND archived_at IS NULL
      AND (p_expected_version IS NULL OR version = p_expected_version)
    RETURNING id, version INTO target_id, target_version;
  ELSIF p_desk_id IS NOT NULL THEN
    INSERT INTO public.delivery_shelves (
      society_id, desk_id, name, updated_by
    )
    SELECT p_society_id, desk.id, btrim(p_name), p_actor_id
    FROM public.delivery_desks AS desk
    WHERE desk.society_id = p_society_id AND desk.id = p_desk_id
      AND desk.archived_at IS NULL
    RETURNING id, version INTO target_id, target_version;
  ELSE
    INSERT INTO public.delivery_desks (
      society_id, name, updated_by
    ) VALUES (p_society_id, btrim(p_name), p_actor_id)
    RETURNING id, version INTO target_id, target_version;
    INSERT INTO public.delivery_shelves (
      society_id, desk_id, name, updated_by
    ) VALUES (p_society_id, target_id, 'General', p_actor_id);
  END IF;
  IF target_id IS NULL THEN
    RAISE EXCEPTION 'The location changed; refresh.' USING ERRCODE = '23514';
  END IF;
  RETURN jsonb_build_object('id', target_id, 'version', target_version);
END;
$$;

CREATE OR REPLACE FUNCTION public.delivery_archive_location(
  p_actor_id uuid,
  p_society_id uuid,
  p_desk_id uuid,
  p_shelf_id uuid,
  p_request_id text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  stock_count integer;
BEGIN
  IF NOT private.user_has_role(p_society_id, ARRAY['admin']::text[], p_actor_id) THEN
    RAISE EXCEPTION 'Administrator access is required.' USING ERRCODE = '42501';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.delivery_desks
    WHERE society_id = p_society_id AND id = p_desk_id AND name = 'Main Gate'
  ) THEN
    RAISE EXCEPTION 'Main Gate must remain available.' USING ERRCODE = '23514';
  END IF;
  SELECT count(*) INTO stock_count
  FROM public.delivery_entries
  WHERE society_id = p_society_id AND status = 'left_at_gate'
    AND (
      (p_shelf_id IS NOT NULL AND current_shelf_id = p_shelf_id)
      OR (p_shelf_id IS NULL AND current_desk_id = p_desk_id)
    );
  IF stock_count > 0 OR EXISTS (
    SELECT 1 FROM public.delivery_counts
    WHERE society_id = p_society_id AND state = 'open'
      AND (p_shelf_id IS NULL OR desk_id = p_desk_id)
  ) THEN
    RAISE EXCEPTION 'The location is still in use.' USING ERRCODE = '23514';
  END IF;
  IF p_shelf_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.delivery_shelves
    WHERE society_id = p_society_id
      AND desk_id = p_desk_id AND id <> p_shelf_id
      AND archived_at IS NULL
  ) THEN
    RAISE EXCEPTION 'Keep at least one shelf at the desk.'
      USING ERRCODE = '23514';
  END IF;
  IF p_shelf_id IS NOT NULL THEN
    UPDATE public.delivery_shelves
    SET archived_at = now(), version = version + 1, updated_by = p_actor_id
    WHERE society_id = p_society_id AND id = p_shelf_id
      AND archived_at IS NULL;
  ELSE
    UPDATE public.delivery_desks
    SET archived_at = now(), version = version + 1, updated_by = p_actor_id
    WHERE society_id = p_society_id AND id = p_desk_id
      AND archived_at IS NULL;
  END IF;
  RETURN jsonb_build_object(
    'archivedDeskId', p_desk_id, 'archivedShelfId', p_shelf_id,
    'requestId', p_request_id
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.delivery_move(
  p_actor_id uuid,
  p_guard_id uuid,
  p_entry_id uuid,
  p_destination_shelf_id uuid,
  p_expected_desk_id uuid,
  p_expected_version integer,
  p_request_id text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE entry public.delivery_entries; destination public.delivery_shelves;
BEGIN
  SELECT * INTO entry FROM public.delivery_entries
  WHERE id = p_entry_id AND status = 'left_at_gate' FOR UPDATE;
  IF NOT FOUND OR NOT private.delivery_guard_allowed(
    p_actor_id, entry.society_id, p_guard_id
  ) OR entry.current_desk_id <> p_expected_desk_id
    OR entry.custody_version <> p_expected_version THEN
    RAISE EXCEPTION 'The package changed before the move.' USING ERRCODE = '23514';
  END IF;
  SELECT * INTO destination FROM public.delivery_shelves
  WHERE id = p_destination_shelf_id AND society_id = entry.society_id
    AND archived_at IS NULL;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'The destination is not available.' USING ERRCODE = '23514';
  END IF;
  INSERT INTO public.delivery_events (
    society_id, entry_id, action, actor_id, guard_id, before_location,
    after_location, entry_version, result_reference
  ) VALUES (
    entry.society_id, entry.id, 'moved', p_actor_id, p_guard_id,
    jsonb_build_object('deskId', entry.current_desk_id,
      'shelfId', entry.current_shelf_id),
    jsonb_build_object('deskId', destination.desk_id,
      'shelfId', destination.id),
    entry.custody_version + 1, p_request_id
  );
  UPDATE public.delivery_entries
  SET current_desk_id = destination.desk_id,
      current_shelf_id = destination.id,
      custody_version = custody_version + 1, updated_by = p_actor_id
  WHERE id = entry.id RETURNING * INTO entry;
  RETURN jsonb_build_object(
    'entryId', entry.id, 'deskId', entry.current_desk_id,
    'shelfId', entry.current_shelf_id, 'version', entry.custody_version
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.delivery_start_count(
  p_actor_id uuid,
  p_guard_id uuid,
  p_desk_id uuid,
  p_request_id text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE count_row public.delivery_counts;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public.delivery_desks AS desk
    JOIN public.guard_roster AS guard
      ON guard.society_id = desk.society_id
    WHERE desk.id = p_desk_id AND desk.archived_at IS NULL
      AND guard.id = p_guard_id
      AND private.delivery_guard_allowed(p_actor_id, desk.society_id, p_guard_id)
  ) THEN
    RAISE EXCEPTION 'The count cannot be started.' USING ERRCODE = '42501';
  END IF;
  INSERT INTO public.delivery_counts (
    society_id, desk_id, initiated_by_guard_id, expected_count, request_id
  )
  SELECT desk.society_id, desk.id, p_guard_id, count(entry.id), p_request_id
  FROM public.delivery_desks AS desk
  LEFT JOIN public.delivery_entries AS entry
    ON entry.society_id = desk.society_id
    AND entry.current_desk_id = desk.id
    AND entry.status = 'left_at_gate'
  WHERE desk.id = p_desk_id
  GROUP BY desk.society_id, desk.id
  RETURNING * INTO count_row;
  INSERT INTO public.delivery_count_lines (
    society_id, count_id, entry_id, expected_reference,
    expected_entry_version
  )
  SELECT entry.society_id, count_row.id, entry.id,
    entry.physical_reference, entry.custody_version
  FROM public.delivery_entries AS entry
  WHERE entry.society_id = count_row.society_id
    AND entry.current_desk_id = count_row.desk_id
    AND entry.status = 'left_at_gate'
  ORDER BY entry.physical_reference;
  RETURN jsonb_build_object(
    'countId', count_row.id, 'expected', count_row.expected_count
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.delivery_check_count_line(
  p_actor_id uuid,
  p_guard_id uuid,
  p_line_id uuid,
  p_result text,
  p_actual_reference text,
  p_request_id text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE line public.delivery_count_lines; count_row public.delivery_counts;
BEGIN
  SELECT * INTO line FROM public.delivery_count_lines WHERE id = p_line_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'The count line was not found.'
    USING ERRCODE = 'P0002'; END IF;
  SELECT * INTO count_row FROM public.delivery_counts
  WHERE id = line.count_id AND state = 'open' FOR UPDATE;
  IF NOT private.delivery_guard_allowed(
    p_actor_id, count_row.society_id, p_guard_id
  ) OR p_result NOT IN ('found', 'missing') THEN
    RAISE EXCEPTION 'The count line cannot be changed.' USING ERRCODE = '23514';
  END IF;
  UPDATE public.delivery_count_lines
  SET result = p_result, actual_reference = NULLIF(btrim(p_actual_reference), ''),
      checked_by_guard_id = p_guard_id, checked_at = now(),
      version = version + 1
  WHERE id = line.id;
  RETURN jsonb_build_object('lineId', line.id, 'result', p_result);
END;
$$;

CREATE OR REPLACE FUNCTION public.delivery_sign_count(
  p_actor_id uuid,
  p_guard_id uuid,
  p_count_id uuid,
  p_expected_version integer,
  p_request_id text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  count_row public.delivery_counts;
  checked integer; missing integer; extras integer;
BEGIN
  SELECT * INTO count_row FROM public.delivery_counts
  WHERE id = p_count_id AND state = 'open' FOR UPDATE;
  IF NOT FOUND OR NOT private.delivery_guard_allowed(
    p_actor_id, count_row.society_id, p_guard_id
  ) OR count_row.version <> p_expected_version THEN
    RAISE EXCEPTION 'The count changed; refresh.' USING ERRCODE = '23514';
  END IF;
  IF EXISTS (
    SELECT 1
    FROM public.delivery_count_lines AS line
    LEFT JOIN public.delivery_entries AS entry ON entry.id = line.entry_id
    WHERE line.count_id = p_count_id
      AND line.result <> 'unchecked'
      AND (
        entry.status <> 'left_at_gate'
        OR entry.current_desk_id <> count_row.desk_id
        OR entry.custody_version <> line.expected_entry_version
      )
  ) OR EXISTS (
    SELECT 1 FROM public.delivery_count_lines
    WHERE count_id = p_count_id AND result = 'unchecked'
  ) THEN
    RAISE EXCEPTION 'The count has stale lines.' USING ERRCODE = '23514';
  END IF;
  SELECT count(*) FILTER (WHERE result = 'found'),
    count(*) FILTER (WHERE result = 'missing'),
    count(*) FILTER (WHERE result = 'extra')
  INTO checked, missing, extras
  FROM public.delivery_count_lines WHERE count_id = p_count_id;
  UPDATE public.delivery_counts
  SET state = 'signed', signed_by_guard_id = p_guard_id, signed_at = now(),
      checked_count = checked, missing_count = missing, extra_count = extras,
      version = version + 1
  WHERE id = p_count_id RETURNING * INTO count_row;
  INSERT INTO public.delivery_cases (
    society_id, entry_id, kind, state, summary
  )
  SELECT count_row.society_id, line.entry_id,
    CASE WHEN line.result = 'missing' THEN 'count_missing' ELSE 'count_extra' END,
    'open', CASE WHEN line.result = 'missing'
      THEN 'Missing package during signed count'
      ELSE 'Unexpected stock during signed count' END
  FROM public.delivery_count_lines AS line
  WHERE line.count_id = count_row.id AND line.result IN ('missing', 'extra');
  INSERT INTO public.delivery_events (
    society_id, entry_id, action, actor_id, guard_id, entry_version,
    result_reference
  )
  SELECT count_row.society_id, line.entry_id, 'count_signed',
    p_actor_id, p_guard_id, line.version, p_request_id
  FROM public.delivery_count_lines AS line
  WHERE line.count_id = count_row.id AND line.entry_id IS NOT NULL;
  RETURN jsonb_build_object(
    'countId', count_row.id, 'expected', count_row.expected_count,
    'checked', checked, 'missing', missing, 'extra', extras,
    'signedAt', count_row.signed_at
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.delivery_add_count_extra(
  p_actor_id uuid,
  p_guard_id uuid,
  p_count_id uuid,
  p_reference text,
  p_request_id text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE count_row public.delivery_counts; line public.delivery_count_lines;
BEGIN
  SELECT * INTO count_row FROM public.delivery_counts
  WHERE id = p_count_id AND state = 'open' FOR UPDATE;
  IF NOT FOUND OR NOT private.delivery_guard_allowed(
    p_actor_id, count_row.society_id, p_guard_id
  ) OR char_length(btrim(COALESCE(p_reference, ''))) NOT BETWEEN 3 AND 24 THEN
    RAISE EXCEPTION 'The extra stock line is invalid.' USING ERRCODE = '22023';
  END IF;
  INSERT INTO public.delivery_count_lines (
    society_id, count_id, result, actual_reference,
    checked_by_guard_id, checked_at
  ) VALUES (
    count_row.society_id, count_row.id, 'extra', btrim(p_reference),
    p_guard_id, now()
  ) RETURNING * INTO line;
  RETURN jsonb_build_object('lineId', line.id, 'reference', p_reference);
END;
$$;

REVOKE ALL ON FUNCTION public.delivery_locations_list(uuid)
  FROM PUBLIC, anon, service_role;
REVOKE ALL ON FUNCTION public.delivery_custody_guard_queue(uuid)
  FROM PUBLIC, anon, service_role;
REVOKE ALL ON FUNCTION public.delivery_save_location(
  uuid, uuid, uuid, uuid, text, integer, text
) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.delivery_archive_location(
  uuid, uuid, uuid, uuid, text
) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.delivery_move(
  uuid, uuid, uuid, uuid, uuid, integer, text
) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.delivery_start_count(uuid, uuid, uuid, text)
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.delivery_check_count_line(
  uuid, uuid, uuid, text, text, text
) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.delivery_sign_count(
  uuid, uuid, uuid, integer, text
) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.delivery_add_count_extra(
  uuid, uuid, uuid, text, text
) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.delivery_locations_list(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.delivery_custody_guard_queue(uuid)
  TO authenticated;
GRANT EXECUTE ON FUNCTION public.delivery_save_location(
  uuid, uuid, uuid, uuid, text, integer, text
) TO service_role;
GRANT EXECUTE ON FUNCTION public.delivery_archive_location(
  uuid, uuid, uuid, uuid, text
) TO service_role;
GRANT EXECUTE ON FUNCTION public.delivery_move(
  uuid, uuid, uuid, uuid, uuid, integer, text
) TO service_role;
GRANT EXECUTE ON FUNCTION public.delivery_start_count(uuid, uuid, uuid, text)
  TO service_role;
GRANT EXECUTE ON FUNCTION public.delivery_check_count_line(
  uuid, uuid, uuid, text, text, text
) TO service_role;
GRANT EXECUTE ON FUNCTION public.delivery_sign_count(
  uuid, uuid, uuid, integer, text
) TO service_role;
GRANT EXECUTE ON FUNCTION public.delivery_add_count_extra(
  uuid, uuid, uuid, text, text
) TO service_role;
