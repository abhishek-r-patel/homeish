-- Repair only the synthetic P61 Metering sample; preserve finalized-reading protections.
CREATE OR REPLACE FUNCTION private.metering_reading_guard()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  meter public.metering_meters;
BEGIN
  IF TG_OP = 'INSERT' THEN
    SELECT * INTO meter
    FROM public.metering_meters
    WHERE society_id = NEW.society_id
      AND id = NEW.meter_id;
    IF NOT meter.active OR NEW.unit_id IS DISTINCT FROM meter.unit_id THEN
      RAISE EXCEPTION 'The reading does not match an active meter.'
        USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
  END IF;

  IF OLD.status = 'rejected'
    AND OLD.source = 'resident'
    AND OLD.photo_path = OLD.society_id::text
      || '/meter-readings/demo-rejected.jpg'
    AND OLD.photo_content_type = 'image/jpeg'
    AND OLD.photo_size_bytes = 1024
    AND OLD.rejection_reason = 'Synthetic photo did not match the meter'
    AND private.demo_operation_active('seed')
    AND EXISTS (
      SELECT 1
      FROM public.societies AS society
      WHERE society.id = OLD.society_id
        AND society.slug = 'green-meadows'
        AND society.is_demo
    )
    AND EXISTS (
      SELECT 1
      FROM public.profiles AS profile
      JOIN public.memberships AS membership
        ON membership.user_id = profile.id
      WHERE profile.email =
          'admin.green-meadows@demo.homeish.invalid'::extensions.citext
        AND membership.society_id = OLD.society_id
        AND membership.user_id = NEW.created_by
        AND membership.status = 'active'
        AND membership.roles @> ARRAY['admin']::text[]
    )
    AND NEW.status = OLD.status
    AND NEW.source = 'admin'
    AND NEW.photo_path IS NULL
    AND NEW.photo_content_type IS NULL
    AND NEW.photo_size_bytes IS NULL
    AND NEW.rejection_reason = 'Synthetic rejected reading for demonstration.'
    AND (
      pg_catalog.to_jsonb(NEW) - ARRAY[
        'source',
        'photo_path',
        'photo_content_type',
        'photo_size_bytes',
        'created_by',
        'rejection_reason'
      ]::text[]
    ) = (
      pg_catalog.to_jsonb(OLD) - ARRAY[
        'source',
        'photo_path',
        'photo_content_type',
        'photo_size_bytes',
        'created_by',
        'rejection_reason'
      ]::text[]
    )
  THEN
    RETURN NEW;
  END IF;

  IF OLD.status <> 'pending' OR (
    NEW.society_id, NEW.meter_id, NEW.unit_id, NEW.reading_value,
    NEW.reading_date, NEW.source, NEW.photo_path, NEW.photo_content_type,
    NEW.photo_size_bytes, NEW.client_request_id, NEW.created_at, NEW.created_by
  ) IS DISTINCT FROM (
    OLD.society_id, OLD.meter_id, OLD.unit_id, OLD.reading_value,
    OLD.reading_date, OLD.source, OLD.photo_path, OLD.photo_content_type,
    OLD.photo_size_bytes, OLD.client_request_id, OLD.created_at, OLD.created_by
  ) THEN
    RAISE EXCEPTION 'Only a pending reading can be reviewed.'
      USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION private.metering_reading_guard()
  FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION private.demo_seed_repair_metering()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  admin_id uuid;
  affected_rows integer;
BEGIN
  PERFORM private.demo_operation_begin('seed');

  SELECT membership.user_id
  INTO admin_id
  FROM public.societies AS society
  JOIN public.memberships AS membership
    ON membership.society_id = society.id
  JOIN public.profiles AS profile
    ON profile.id = membership.user_id
  WHERE society.slug = 'green-meadows'
    AND society.is_demo
    AND profile.email =
      'admin.green-meadows@demo.homeish.invalid'::extensions.citext
    AND membership.status = 'active'
    AND membership.roles @> ARRAY['admin']::text[]
  ORDER BY membership.id
  LIMIT 1;

  IF admin_id IS NULL AND EXISTS (
    SELECT 1
    FROM public.metering_readings AS reading
    JOIN public.societies AS society
      ON society.id = reading.society_id
    WHERE society.slug = 'green-meadows'
      AND society.is_demo
      AND reading.status = 'rejected'
      AND reading.source = 'resident'
      AND reading.photo_path = society.id::text
        || '/meter-readings/demo-rejected.jpg'
  ) THEN
    RAISE EXCEPTION 'The demo Metering repair requires an active admin.'
      USING ERRCODE = '55000';
  END IF;

  UPDATE public.metering_readings AS reading
  SET source = 'admin',
      photo_path = NULL,
      photo_content_type = NULL,
      photo_size_bytes = NULL,
      rejection_reason = 'Synthetic rejected reading for demonstration.',
      created_by = admin_id
  FROM public.societies AS society
  WHERE society.id = reading.society_id
    AND society.slug = 'green-meadows'
    AND society.is_demo
    AND reading.status = 'rejected'
    AND reading.source = 'resident'
    AND reading.photo_path = society.id::text
      || '/meter-readings/demo-rejected.jpg'
    AND reading.photo_content_type = 'image/jpeg'
    AND reading.photo_size_bytes = 1024
    AND reading.rejection_reason = 'Synthetic photo did not match the meter'
    AND admin_id IS NOT NULL;

  GET DIAGNOSTICS affected_rows = ROW_COUNT;
  IF affected_rows > 1 THEN
    RAISE EXCEPTION 'The demo Metering repair matched more than one reading.'
      USING ERRCODE = '55000';
  END IF;

  PERFORM private.demo_operation_end('seed');
END;
$$;

REVOKE ALL ON FUNCTION private.demo_seed_repair_metering()
  FROM PUBLIC, anon, authenticated, service_role;

DO $rewrite$
DECLARE
  function_definition text;
  marker text := '  RETURN pg_catalog.jsonb_build_object(';
  replacement text :=
    E'  PERFORM private.demo_seed_repair_metering();\n\n' || marker;
BEGIN
  function_definition := pg_catalog.pg_get_functiondef(
    'public.demo_seed_apply(date,text)'::regprocedure
  );
  IF function_definition IS NULL
    OR coalesce(
      array_length(string_to_array(function_definition, marker), 1),
      0
    ) <> 2
  THEN
    RAISE EXCEPTION 'The demo seed return marker is not unique.'
      USING ERRCODE = '55000';
  END IF;
  EXECUTE replace(function_definition, marker, replacement);
END;
$rewrite$;

SELECT private.demo_seed_repair_metering();
