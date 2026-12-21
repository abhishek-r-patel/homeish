-- Store finite Away schedules and exact society-local occurrences.

CREATE TABLE public.away_schedules (
  id uuid PRIMARY KEY DEFAULT extensions.gen_random_uuid(),
  society_id uuid NOT NULL REFERENCES public.societies (id) ON DELETE RESTRICT,
  unit_id uuid NOT NULL,
  repeat_kind text NOT NULL CHECK (
    repeat_kind IN ('once', 'weekly', 'alternate_week', 'monthly', 'custom')
  ),
  status text NOT NULL DEFAULT 'scheduled'
    CHECK (status IN ('draft', 'scheduled', 'active', 'ended', 'cancelled')),
  original_membership_ids uuid[] NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  created_by uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  cancelled_at timestamptz,
  cancelled_by uuid REFERENCES public.profiles (id) ON DELETE RESTRICT,
  ended_at timestamptz,
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  client_request_id uuid NOT NULL,
  request_id text NOT NULL CHECK (char_length(request_id) BETWEEN 1 AND 128),
  CONSTRAINT away_schedule_unit_fkey
    FOREIGN KEY (society_id, unit_id)
    REFERENCES public.units (society_id, id) ON DELETE RESTRICT,
  UNIQUE (society_id, created_by, client_request_id),
  UNIQUE (society_id, id)
);
CREATE INDEX away_schedule_unit_idx
  ON public.away_schedules (society_id, unit_id, status, created_at DESC);
CREATE INDEX away_schedule_creator_idx
  ON public.away_schedules (created_by);
CREATE INDEX away_schedule_canceller_idx
  ON public.away_schedules (cancelled_by);

CREATE TABLE public.away_periods (
  id uuid PRIMARY KEY DEFAULT extensions.gen_random_uuid(),
  society_id uuid NOT NULL,
  schedule_id uuid NOT NULL,
  unit_id uuid NOT NULL,
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL,
  status text NOT NULL DEFAULT 'scheduled'
    CHECK (status IN ('scheduled', 'active', 'ended', 'cancelled')),
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  CONSTRAINT away_periods_dates_check CHECK (ends_at > starts_at),
  CONSTRAINT away_period_schedule_fkey
    FOREIGN KEY (society_id, schedule_id)
    REFERENCES public.away_schedules (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT away_period_unit_fkey
    FOREIGN KEY (society_id, unit_id)
    REFERENCES public.units (society_id, id) ON DELETE RESTRICT,
  UNIQUE (society_id, id)
);
CREATE INDEX away_period_society_time_idx
  ON public.away_periods (society_id, starts_at, ends_at, status);
CREATE INDEX away_period_unit_time_idx
  ON public.away_periods (society_id, unit_id, starts_at, ends_at);
CREATE INDEX away_period_schedule_idx
  ON public.away_periods (society_id, schedule_id);

ALTER TABLE public.away_schedules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.away_periods ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.away_schedules, public.away_periods
  FROM PUBLIC, anon, authenticated, service_role;
CREATE POLICY away_schedule_private
  ON public.away_schedules FOR ALL TO authenticated USING (false) WITH CHECK (false);
CREATE POLICY away_period_private
  ON public.away_periods FOR ALL TO authenticated USING (false) WITH CHECK (false);
CREATE TRIGGER away_schedule_no_delete
  BEFORE DELETE ON public.away_schedules
  FOR EACH ROW EXECUTE FUNCTION private.reject_append_only_mutation();

CREATE FUNCTION private.away_enabled(p_society_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SET search_path = '' AS $$
  SELECT COALESCE((
    SELECT enabled
    FROM public.away_settings
    WHERE society_id = p_society_id
  ), false)
$$;
REVOKE ALL ON FUNCTION private.away_enabled(uuid)
  FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION public.away_schedule_save(
  p_society_id uuid,
  p_unit_id uuid,
  p_repeat_kind text,
  p_periods jsonb,
  p_client_request_id uuid,
  p_request_id text
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  eligibility jsonb;
  original_membership_ids uuid[];
  result_schedule_id uuid;
  row_value jsonb;
  period public.away_periods;
  continuous_seconds bigint := 0;
  previous_end timestamptz;
BEGIN
  IF NOT private.away_enabled(p_society_id) THEN
    RAISE EXCEPTION 'Away Mode is disabled for this society.'
      USING ERRCODE = '42501';
  END IF;
  eligibility := public.household_flat_eligibility_get(
    p_society_id, p_unit_id
  );
  IF COALESCE((eligibility ->> 'canRead')::boolean, false) IS NOT true
    OR NOT private.has_role(p_society_id, ARRAY['resident']::text[])
    OR p_repeat_kind NOT IN ('once', 'weekly', 'alternate_week', 'monthly', 'custom')
    OR jsonb_typeof(p_periods) <> 'array'
    OR jsonb_array_length(p_periods) < 1
    OR jsonb_array_length(p_periods) > 400
  THEN
    RAISE EXCEPTION 'Choose one eligible flat and finite occurrence set.'
      USING ERRCODE = '42501';
  END IF;
  SELECT array_agg(membership.id ORDER BY membership.id)
  INTO original_membership_ids
  FROM public.unit_occupants AS occupant
  JOIN public.memberships AS membership
    ON membership.society_id = occupant.society_id
    AND membership.id = occupant.membership_id
  WHERE occupant.society_id = p_society_id
    AND occupant.unit_id = p_unit_id
    AND occupant.status = 'active'
    AND membership.status = 'active';
  IF COALESCE(cardinality(original_membership_ids), 0) = 0 THEN
    RAISE EXCEPTION 'An active household is required.' USING ERRCODE = '42501';
  END IF;
  INSERT INTO public.away_schedules (
    society_id, unit_id, repeat_kind, original_membership_ids,
    created_by, client_request_id, request_id
  ) VALUES (
    p_society_id, p_unit_id, p_repeat_kind, original_membership_ids,
    auth.uid(), p_client_request_id, p_request_id
  )
  ON CONFLICT (society_id, created_by, client_request_id) DO NOTHING
  RETURNING id INTO result_schedule_id;
  IF result_schedule_id IS NULL THEN
    SELECT id INTO result_schedule_id
    FROM public.away_schedules
    WHERE society_id = p_society_id
      AND created_by = auth.uid()
      AND client_request_id = p_client_request_id;
    RETURN result_schedule_id;
  END IF;
  FOR row_value IN
    SELECT value
    FROM jsonb_array_elements(p_periods)
    ORDER BY (value ->> 'startsAt')::timestamptz, (value ->> 'endsAt')::timestamptz
  LOOP
    IF (row_value ->> 'startsAt') IS NULL
      OR (row_value ->> 'endsAt') IS NULL
      OR (row_value ->> 'startsAt')::timestamptz
        >= (row_value ->> 'endsAt')::timestamptz
      OR (row_value ->> 'startsAt')::timestamptz < clock_timestamp()
      OR (row_value ->> 'startsAt')::timestamptz > clock_timestamp() + interval '1 year'
    THEN
      RAISE EXCEPTION 'Use finite society-local future periods within one year.'
        USING ERRCODE = '22023';
    END IF;
    INSERT INTO public.away_periods (
      society_id, schedule_id, unit_id, starts_at, ends_at
    ) VALUES (
      p_society_id, result_schedule_id, p_unit_id,
      (row_value ->> 'startsAt')::timestamptz,
      (row_value ->> 'endsAt')::timestamptz
    ) RETURNING * INTO period;
    IF previous_end IS NULL
      OR period.starts_at > previous_end
    THEN
      continuous_seconds := 0;
    END IF;
    continuous_seconds := continuous_seconds
      + extract(epoch FROM (
        period.ends_at - greatest(period.starts_at, COALESCE(previous_end, period.starts_at))
      ))::bigint;
    IF continuous_seconds > 90 * 86400 THEN
      RAISE EXCEPTION 'Away coverage exceeds 90 continuous days.'
        USING ERRCODE = '22023';
    END IF;
    previous_end := greatest(previous_end, period.ends_at);
  END LOOP;
  UPDATE public.away_periods
  SET status = 'active', version = version + 1
  WHERE society_id = p_society_id
    AND schedule_id = result_schedule_id
    AND starts_at <= clock_timestamp()
    AND ends_at > clock_timestamp();
  UPDATE public.away_schedules
  SET status = 'active', version = version + 1
  WHERE id = result_schedule_id
    AND EXISTS (
      SELECT 1 FROM public.away_periods
      WHERE away_periods.schedule_id = away_schedules.id
        AND away_periods.status = 'active'
    );
  INSERT INTO public.audit_logs (
    society_id, actor_id, actor_role, action, entity_type, entity_id,
    "after", request_id
  ) VALUES (
    p_society_id, auth.uid(), 'resident', 'away.schedule.save',
    'away_schedule', result_schedule_id::text,
    jsonb_build_object('unitId', p_unit_id, 'periods', jsonb_array_length(p_periods)),
    p_request_id
  );
  RETURN result_schedule_id;
END;
$$;
REVOKE ALL ON FUNCTION public.away_schedule_save(
  uuid, uuid, text, jsonb, uuid, text
) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.away_schedule_save(
  uuid, uuid, text, jsonb, uuid, text
) TO authenticated;

CREATE FUNCTION public.away_schedules_get(
  p_society_id uuid,
  p_unit_id uuid
) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF p_unit_id IS NULL OR NOT (
    SELECT COALESCE((eligibility ->> 'canRead')::boolean, false)
    FROM public.household_flat_eligibility_get(
      p_society_id, p_unit_id
    ) AS eligibility
  ) THEN
    RAISE EXCEPTION 'Away access is not available.' USING ERRCODE = '42501';
  END IF;
  RETURN COALESCE((
    SELECT jsonb_agg(
      jsonb_build_object(
        'id', schedule.id,
        'unitId', schedule.unit_id,
        'repeatKind', schedule.repeat_kind,
        'status', schedule.status,
        'version', schedule.version,
        'periods', COALESCE((
          SELECT jsonb_agg(jsonb_build_object(
            'id', period.id,
            'startsAt', period.starts_at,
            'endsAt', period.ends_at,
            'status', period.status,
            'version', period.version
          ) ORDER BY period.starts_at, period.id)
          FROM public.away_periods AS period
          WHERE period.schedule_id = schedule.id
        ), '[]'::jsonb)
      ) ORDER BY schedule.created_at DESC, schedule.id
    )
    FROM public.away_schedules AS schedule
    WHERE schedule.society_id = p_society_id
      AND schedule.unit_id = p_unit_id
      AND schedule.status <> 'cancelled'
  ), '[]'::jsonb);
END;
$$;
REVOKE ALL ON FUNCTION public.away_schedules_get(uuid, uuid)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.away_schedules_get(uuid, uuid)
  TO authenticated;

CREATE FUNCTION public.away_schedule_return(
  p_society_id uuid,
  p_schedule_id uuid,
  p_ends_at timestamptz,
  p_expected_version integer,
  p_request_id text
) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  schedule public.away_schedules;
BEGIN
  SELECT * INTO schedule
  FROM public.away_schedules
  WHERE society_id = p_society_id AND id = p_schedule_id
  FOR UPDATE;
  IF NOT FOUND OR schedule.version IS DISTINCT FROM p_expected_version
    OR NOT (
      SELECT COALESCE((eligibility ->> 'canRead')::boolean, false)
      FROM public.household_flat_eligibility_get(
        p_society_id, schedule.unit_id
      ) AS eligibility
    )
  THEN
    RAISE EXCEPTION 'Away authority changed. Refresh the schedule.'
      USING ERRCODE = '40001';
  END IF;
  UPDATE public.away_periods
  SET
    ends_at = least(ends_at, p_ends_at),
    status = CASE WHEN starts_at >= p_ends_at THEN 'cancelled'
      WHEN p_ends_at <= clock_timestamp() THEN 'ended' ELSE status END,
    version = version + 1
  WHERE society_id = p_society_id
    AND schedule_id = p_schedule_id
    AND status IN ('scheduled', 'active');
  UPDATE public.away_visits
  SET
    status = 'revoked',
    revoked_at = clock_timestamp(),
    revoked_by = auth.uid(),
    version = version + 1
  WHERE society_id = p_society_id
    AND schedule_id = p_schedule_id
    AND status IN ('pending', 'accepted')
    AND starts_at >= p_ends_at;
  UPDATE public.away_invitations
  SET status = 'withdrawn'
  WHERE society_id = p_society_id
    AND visit_id IN (
      SELECT id FROM public.away_visits
      WHERE society_id = p_society_id
        AND schedule_id = p_schedule_id
        AND status = 'revoked'
    )
    AND status = 'invited';
  UPDATE public.away_schedules
  SET
    status = 'ended',
    ended_at = clock_timestamp(),
    version = version + 1
  WHERE society_id = p_society_id AND id = p_schedule_id;
END;
$$;
REVOKE ALL ON FUNCTION public.away_schedule_return(
  uuid, uuid, timestamptz, integer, text
) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.away_schedule_return(
  uuid, uuid, timestamptz, integer, text
) TO authenticated;
