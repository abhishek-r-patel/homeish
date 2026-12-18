-- P71A dated household helper arrangements, pauses and verification reviews.
CREATE TABLE public.staff_unit_periods (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  society_id uuid NOT NULL REFERENCES public.societies (id) ON DELETE RESTRICT,
  staff_id uuid NOT NULL,
  link_id uuid NOT NULL,
  unit_id uuid NOT NULL,
  arrangement text NOT NULL DEFAULT 'regular',
  start_date date NOT NULL,
  end_date date,
  weekdays smallint[] NOT NULL DEFAULT ARRAY[]::smallint[],
  starts_at time,
  ends_at time,
  status text NOT NULL DEFAULT 'active',
  reason text,
  version integer NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid REFERENCES public.profiles (id) ON DELETE RESTRICT,
  ended_at timestamptz,
  service_span daterange GENERATED ALWAYS AS (
    daterange(start_date, CASE WHEN end_date IS NULL THEN 'infinity'::date ELSE end_date + 1 END, '[)')
  ) STORED,
  CONSTRAINT staff_unit_periods_arrangement_check
    CHECK (arrangement IN ('regular', 'temporary')),
  CONSTRAINT staff_unit_periods_dates_check
    CHECK (end_date IS NULL OR end_date >= start_date),
  CONSTRAINT staff_unit_periods_weekdays_check
    CHECK (
      weekdays = ARRAY[]::smallint[]
      OR (
        cardinality(weekdays) BETWEEN 1 AND 7
        AND weekdays <@ ARRAY[1,2,3,4,5,6,7]::smallint[]
      )
    ),
  CONSTRAINT staff_unit_periods_time_pair_check
    CHECK ((starts_at IS NULL) = (ends_at IS NULL)),
  CONSTRAINT staff_unit_periods_status_check CHECK (status IN ('active', 'paused', 'ended')),
  CONSTRAINT staff_unit_periods_reason_check
    CHECK (reason IS NULL OR (char_length(reason) BETWEEN 1 AND 500 AND reason = btrim(reason))),
  CONSTRAINT staff_unit_periods_end_check
    CHECK ((status = 'ended') = (ended_at IS NOT NULL)),
  CONSTRAINT staff_unit_periods_society_id_id_key UNIQUE (society_id, id),
  CONSTRAINT staff_unit_periods_staff_fkey
    FOREIGN KEY (society_id, staff_id)
    REFERENCES public.staff_members (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT staff_unit_periods_link_fkey
    FOREIGN KEY (society_id, link_id)
    REFERENCES public.staff_unit_links (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT staff_unit_periods_unit_fkey
    FOREIGN KEY (society_id, unit_id)
    REFERENCES public.units (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT staff_unit_periods_link_unit_key UNIQUE (society_id, link_id, id),
  CONSTRAINT staff_unit_periods_no_overlap EXCLUDE USING gist (
    link_id extensions.gist_uuid_ops WITH =,
    service_span WITH &&
  ) WHERE (status <> 'ended')
);

CREATE INDEX staff_unit_periods_society_unit_dates_idx
  ON public.staff_unit_periods (society_id, unit_id, start_date DESC, end_date);
CREATE INDEX staff_unit_periods_society_staff_status_idx
  ON public.staff_unit_periods (society_id, staff_id, status, start_date DESC);

CREATE TABLE public.staff_period_occupants (
  society_id uuid NOT NULL REFERENCES public.societies (id) ON DELETE RESTRICT,
  period_id uuid NOT NULL,
  membership_id uuid NOT NULL,
  user_id uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  continuously_eligible_from timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz,
  CONSTRAINT staff_period_occupants_period_fkey
    FOREIGN KEY (society_id, period_id)
    REFERENCES public.staff_unit_periods (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT staff_period_occupants_membership_fkey
    FOREIGN KEY (society_id, membership_id)
    REFERENCES public.memberships (society_id, id) ON DELETE RESTRICT,
  PRIMARY KEY (society_id, period_id, membership_id)
);
CREATE INDEX staff_period_occupants_society_user_idx
  ON public.staff_period_occupants (society_id, user_id, revoked_at);

CREATE TABLE public.staff_period_pauses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  society_id uuid NOT NULL REFERENCES public.societies (id) ON DELETE RESTRICT,
  period_id uuid NOT NULL,
  starts_on date NOT NULL,
  ends_on date,
  reason text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  ended_at timestamptz,
  ended_by uuid REFERENCES public.profiles (id) ON DELETE RESTRICT,
  pause_span daterange GENERATED ALWAYS AS (
    daterange(starts_on, CASE WHEN ends_on IS NULL THEN 'infinity'::date ELSE ends_on + 1 END, '[)')
  ) STORED,
  CONSTRAINT staff_period_pauses_dates_check
    CHECK (ends_on IS NULL OR ends_on >= starts_on),
  CONSTRAINT staff_period_pauses_reason_check
    CHECK (char_length(reason) BETWEEN 1 AND 500 AND reason = btrim(reason)),
  CONSTRAINT staff_period_pauses_period_fkey
    FOREIGN KEY (society_id, period_id)
    REFERENCES public.staff_unit_periods (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT staff_period_pauses_society_id_id_key UNIQUE (society_id, id),
  CONSTRAINT staff_period_pauses_no_overlap EXCLUDE USING gist (
    period_id extensions.gist_uuid_ops WITH =,
    pause_span WITH &&
  ) WHERE (ended_at IS NULL)
);
CREATE INDEX staff_period_pauses_society_period_idx
  ON public.staff_period_pauses (society_id, period_id, starts_on DESC);

CREATE TABLE public.staff_verification_reviews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  society_id uuid NOT NULL REFERENCES public.societies (id) ON DELETE RESTRICT,
  staff_id uuid NOT NULL,
  reviewed_on date NOT NULL,
  next_review_on date,
  note text,
  reviewed_by uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT staff_verification_reviews_staff_fkey
    FOREIGN KEY (society_id, staff_id)
    REFERENCES public.staff_members (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT staff_verification_reviews_dates_check
    CHECK (next_review_on IS NULL OR next_review_on >= reviewed_on),
  CONSTRAINT staff_verification_reviews_note_check
    CHECK (note IS NULL OR (char_length(note) BETWEEN 1 AND 500 AND note = btrim(note))),
  CONSTRAINT staff_verification_reviews_society_id_id_key UNIQUE (society_id, id)
);
CREATE INDEX staff_verification_reviews_latest_idx
  ON public.staff_verification_reviews (society_id, staff_id, reviewed_on DESC, created_at DESC);

ALTER TABLE public.staff_unit_periods ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.staff_period_occupants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.staff_period_pauses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.staff_verification_reviews ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.staff_unit_periods, public.staff_period_occupants,
  public.staff_period_pauses, public.staff_verification_reviews
  FROM PUBLIC, anon, authenticated, service_role;
CREATE POLICY staff_unit_periods_no_direct_access
  ON public.staff_unit_periods FOR ALL TO authenticated USING (false) WITH CHECK (false);
CREATE POLICY staff_period_occupants_no_direct_access
  ON public.staff_period_occupants FOR ALL TO authenticated USING (false) WITH CHECK (false);
CREATE POLICY staff_period_pauses_no_direct_access
  ON public.staff_period_pauses FOR ALL TO authenticated USING (false) WITH CHECK (false);
CREATE POLICY staff_verification_reviews_no_direct_access
  ON public.staff_verification_reviews FOR ALL TO authenticated USING (false) WITH CHECK (false);

CREATE OR REPLACE FUNCTION private.staff_period_visible(
  p_society_id uuid,
  p_period_id uuid,
  p_user_id uuid
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT private.has_role(p_society_id, ARRAY['admin']::text[])
    OR EXISTS (
      SELECT 1
      FROM public.staff_period_occupants AS original
      JOIN public.unit_occupants AS current_occupant
        ON current_occupant.society_id = original.society_id
       AND current_occupant.membership_id = original.membership_id
      JOIN public.memberships AS membership
        ON membership.society_id = original.society_id
       AND membership.id = original.membership_id
      JOIN public.staff_unit_periods AS period
        ON period.society_id = original.society_id
       AND period.id = original.period_id
      WHERE original.society_id = p_society_id
        AND original.period_id = p_period_id
        AND original.user_id = p_user_id
        AND original.revoked_at IS NULL
        AND current_occupant.unit_id = period.unit_id
        AND current_occupant.status = 'active'
        AND membership.status = 'active'
        AND membership.user_id = p_user_id
    )
$$;
REVOKE ALL ON FUNCTION private.staff_period_visible(uuid, uuid, uuid)
  FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.staff_period_list(
  p_society_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT private.module_enabled(p_society_id, 'staff')
    OR NOT (
      private.has_role(p_society_id, ARRAY['admin', 'resident']::text[])
    )
  THEN RAISE EXCEPTION 'Household staff access is required.' USING ERRCODE = '42501'; END IF;
  RETURN COALESCE((
    SELECT jsonb_agg(jsonb_build_object(
      'id', period.id,
      'staff_id', period.staff_id,
      'staff_name', staff.full_name,
      'staff_phone', CASE WHEN private.has_role(p_society_id, ARRAY['admin']::text[])
        OR private.staff_period_visible(p_society_id, period.id, auth.uid()) THEN staff.phone END,
      'link_id', period.link_id,
      'unit_id', period.unit_id,
      'unit_label', COALESCE(block.name || ' · ', '') || unit.number,
      'arrangement', period.arrangement,
      'start_date', period.start_date,
      'end_date', period.end_date,
      'weekdays', period.weekdays,
      'starts_at', period.starts_at,
      'ends_at', period.ends_at,
      'status', CASE
        WHEN period.status = 'ended' THEN 'ended'
        WHEN EXISTS (
          SELECT 1 FROM public.staff_period_pauses AS pause
          WHERE pause.society_id = period.society_id
            AND pause.period_id = period.id
            AND pause.ended_at IS NULL
            AND private.staff_local_date(period.society_id)
              BETWEEN pause.starts_on AND COALESCE(pause.ends_on, 'infinity'::date)
        ) THEN 'paused'
        ELSE 'active'
      END,
      'version', period.version
    ) ORDER BY unit.number, staff.full_name, period.start_date DESC)
    FROM public.staff_unit_periods AS period
    JOIN public.staff_members AS staff
      ON staff.society_id = period.society_id AND staff.id = period.staff_id
    JOIN public.units AS unit
      ON unit.society_id = period.society_id AND unit.id = period.unit_id
    LEFT JOIN public.blocks AS block
      ON block.society_id = unit.society_id AND block.id = unit.block_id
    WHERE period.society_id = p_society_id
      AND (
        private.has_role(p_society_id, ARRAY['admin']::text[])
        OR private.staff_period_visible(p_society_id, period.id, auth.uid())
      )
  ), '[]'::jsonb);
END;
$$;
REVOKE ALL ON FUNCTION public.staff_period_list(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.staff_period_list(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.staff_period_save(
  p_society_id uuid,
  p_period_id uuid,
  p_link_id uuid,
  p_arrangement text,
  p_start_date date,
  p_end_date date,
  p_weekdays smallint[],
  p_starts_at time,
  p_ends_at time,
  p_expected_version integer,
  p_request_id text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  link_row public.staff_unit_links;
  period_row public.staff_unit_periods;
  new_id uuid;
  is_admin boolean := private.has_role(p_society_id, ARRAY['admin']::text[]);
BEGIN
  PERFORM pg_catalog.set_config('app.staff_request_id', p_request_id, true);
  IF auth.uid() IS NULL
    OR NOT private.module_enabled(p_society_id, 'staff')
    OR NOT private.society_writable(p_society_id)
    OR NOT is_admin
       AND NOT private.has_role(p_society_id, ARRAY['resident']::text[])
  THEN RAISE EXCEPTION 'Household staff access is required.' USING ERRCODE = '42501'; END IF;
  SELECT link.* INTO link_row
  FROM public.staff_unit_links AS link
  WHERE link.society_id = p_society_id AND link.id = p_link_id AND link.status = 'active'
  FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'The approved staff link was not found.' USING ERRCODE = 'P0002'; END IF;
  IF NOT is_admin
    AND NOT private.staff_unit_occupied_by(p_society_id, link_row.unit_id, auth.uid())
  THEN RAISE EXCEPTION 'The flat access is not current.' USING ERRCODE = '42501'; END IF;
  IF p_arrangement NOT IN ('regular', 'temporary')
    OR p_start_date IS NULL
    OR (p_end_date IS NOT NULL AND p_end_date < p_start_date)
    OR ((p_starts_at IS NULL) <> (p_ends_at IS NULL))
    OR EXISTS (
      SELECT 1 FROM unnest(COALESCE(p_weekdays, ARRAY[]::smallint[])) AS day
      WHERE day NOT BETWEEN 1 AND 7
    )
    OR char_length(COALESCE(p_request_id, '')) NOT BETWEEN 1 AND 128
  THEN RAISE EXCEPTION 'The helper arrangement is invalid.' USING ERRCODE = '22023'; END IF;
  IF p_period_id IS NULL THEN
    INSERT INTO public.staff_unit_periods (
      society_id, staff_id, link_id, unit_id, arrangement, start_date, end_date,
      weekdays, starts_at, ends_at, status, created_by, updated_by
    ) VALUES (
      p_society_id, link_row.staff_id, link_row.id, link_row.unit_id, p_arrangement,
      p_start_date, p_end_date, COALESCE(p_weekdays, ARRAY[]::smallint[]),
      p_starts_at, p_ends_at, 'active', auth.uid(), auth.uid()
    ) RETURNING * INTO period_row;
    INSERT INTO public.staff_period_occupants (
      society_id, period_id, membership_id, user_id
    )
    SELECT p_society_id, period_row.id, occupant.membership_id, membership.user_id
    FROM public.unit_occupants AS occupant
    JOIN public.memberships AS membership
      ON membership.society_id = occupant.society_id
     AND membership.id = occupant.membership_id
    WHERE occupant.society_id = p_society_id
      AND occupant.unit_id = link_row.unit_id
      AND occupant.status = 'active'
      AND membership.status = 'active'
      AND membership.roles @> ARRAY['resident']::text[];
  ELSE
    SELECT * INTO period_row
    FROM public.staff_unit_periods
    WHERE society_id = p_society_id AND id = p_period_id
    FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'The helper arrangement was not found.' USING ERRCODE = 'P0002'; END IF;
    IF NOT is_admin AND NOT private.staff_period_visible(p_society_id, p_period_id, auth.uid())
      THEN RAISE EXCEPTION 'The helper arrangement is not available.' USING ERRCODE = '42501'; END IF;
    IF period_row.version <> p_expected_version THEN
      RAISE EXCEPTION 'The helper arrangement changed.' USING ERRCODE = '23505', HINT = 'stale';
    END IF;
    UPDATE public.staff_unit_periods
    SET arrangement = p_arrangement,
        start_date = p_start_date,
        end_date = p_end_date,
        weekdays = COALESCE(p_weekdays, ARRAY[]::smallint[]),
        starts_at = p_starts_at,
        ends_at = p_ends_at,
        version = version + 1,
        updated_at = now(),
        updated_by = auth.uid()
    WHERE society_id = p_society_id AND id = p_period_id
    RETURNING * INTO period_row;
  END IF;
  new_id := period_row.id;
  INSERT INTO public.audit_logs (
    society_id, actor_id, actor_role, action, entity_type, entity_id, "after", request_id
  ) VALUES (
    p_society_id, auth.uid(),
    CASE WHEN is_admin THEN 'admin' ELSE 'resident' END,
    'staff.period.save', 'staff_unit_period', new_id::text,
    jsonb_build_object(
      'unit_id', period_row.unit_id, 'start_date', period_row.start_date,
      'end_date', period_row.end_date, 'arrangement', period_row.arrangement
    ), p_request_id
  );
  RETURN new_id;
END;
$$;
REVOKE ALL ON FUNCTION public.staff_period_save(
  uuid, uuid, uuid, text, date, date, smallint[], time, time, integer, text
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.staff_period_save(
  uuid, uuid, uuid, text, date, date, smallint[], time, time, integer, text
) TO authenticated;

CREATE OR REPLACE FUNCTION public.staff_period_pause(
  p_society_id uuid,
  p_period_id uuid,
  p_starts_on date,
  p_ends_on date,
  p_reason text,
  p_request_id text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE new_id uuid;
BEGIN
  PERFORM pg_catalog.set_config('app.staff_request_id', p_request_id, true);
  IF auth.uid() IS NULL OR NOT private.module_enabled(p_society_id, 'staff')
    OR NOT private.society_writable(p_society_id)
    OR NOT (
      private.has_role(p_society_id, ARRAY['admin']::text[])
      OR private.staff_period_visible(p_society_id, p_period_id, auth.uid())
    )
  THEN RAISE EXCEPTION 'The helper arrangement is not available.' USING ERRCODE = '42501'; END IF;
  IF p_starts_on IS NULL OR (p_ends_on IS NOT NULL AND p_ends_on < p_starts_on)
    OR char_length(btrim(COALESCE(p_reason, ''))) NOT BETWEEN 1 AND 500
  THEN RAISE EXCEPTION 'The pause dates or reason are invalid.' USING ERRCODE = '22023'; END IF;
  INSERT INTO public.staff_period_pauses (
    society_id, period_id, starts_on, ends_on, reason, created_by
  ) VALUES (
    p_society_id, p_period_id, p_starts_on, p_ends_on, btrim(p_reason), auth.uid()
  ) RETURNING id INTO new_id;
  RETURN new_id;
END;
$$;
REVOKE ALL ON FUNCTION public.staff_period_pause(uuid, uuid, date, date, text, text)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.staff_period_pause(uuid, uuid, date, date, text, text)
  TO authenticated;

CREATE OR REPLACE FUNCTION public.staff_period_resume(
  p_society_id uuid,
  p_pause_id uuid,
  p_request_id text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE pause_row public.staff_period_pauses;
BEGIN
  SELECT * INTO pause_row
  FROM public.staff_period_pauses
  WHERE society_id = p_society_id AND id = p_pause_id
  FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'The pause was not found.' USING ERRCODE = 'P0002'; END IF;
  IF NOT private.has_role(p_society_id, ARRAY['admin']::text[])
    AND NOT private.staff_period_visible(p_society_id, pause_row.period_id, auth.uid())
  THEN RAISE EXCEPTION 'The helper arrangement is not available.' USING ERRCODE = '42501'; END IF;
  UPDATE public.staff_period_pauses
  SET ended_at = now(), ended_by = auth.uid(), ends_on = private.staff_local_date(p_society_id)
  WHERE society_id = p_society_id AND id = p_pause_id AND ended_at IS NULL;
END;
$$;
REVOKE ALL ON FUNCTION public.staff_period_resume(uuid, uuid, text)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.staff_period_resume(uuid, uuid, text)
  TO authenticated;

CREATE OR REPLACE FUNCTION public.staff_period_end(
  p_society_id uuid,
  p_period_id uuid,
  p_end_date date,
  p_expected_version integer,
  p_request_id text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE period_row public.staff_unit_periods;
BEGIN
  PERFORM pg_catalog.set_config('app.staff_request_id', p_request_id, true);
  IF auth.uid() IS NULL OR NOT private.module_enabled(p_society_id, 'staff')
    OR NOT private.society_writable(p_society_id)
    OR NOT (
      private.has_role(p_society_id, ARRAY['admin']::text[])
      OR private.staff_period_visible(p_society_id, p_period_id, auth.uid())
    )
  THEN RAISE EXCEPTION 'The helper arrangement is not available.' USING ERRCODE = '42501'; END IF;
  SELECT * INTO period_row
  FROM public.staff_unit_periods
  WHERE society_id = p_society_id AND id = p_period_id
  FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'The helper arrangement was not found.' USING ERRCODE = 'P0002'; END IF;
  IF period_row.version <> p_expected_version
  THEN RAISE EXCEPTION 'The helper arrangement changed.' USING ERRCODE = '23505', HINT = 'stale'; END IF;
  UPDATE public.staff_unit_periods
  SET end_date = LEAST(COALESCE(p_end_date, private.staff_local_date(p_society_id)), private.staff_local_date(p_society_id)),
      status = 'ended', ended_at = now(), version = version + 1,
      updated_at = now(), updated_by = auth.uid()
  WHERE society_id = p_society_id AND id = p_period_id AND status <> 'ended';
  IF NOT FOUND THEN RAISE EXCEPTION 'The helper arrangement was not found.' USING ERRCODE = 'P0002'; END IF;
  INSERT INTO public.audit_logs (
    society_id, actor_id, actor_role, action, entity_type, entity_id, "after", request_id
  ) VALUES (
    p_society_id, auth.uid(),
    CASE WHEN private.has_role(p_society_id, ARRAY['admin']::text[]) THEN 'admin' ELSE 'resident' END,
    'staff.period.end', 'staff_unit_period', p_period_id::text,
    jsonb_build_object('end_date', COALESCE(p_end_date, private.staff_local_date(p_society_id))),
    p_request_id
  );
END;
$$;
REVOKE ALL ON FUNCTION public.staff_period_end(uuid, uuid, date, integer, text)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.staff_period_end(uuid, uuid, date, integer, text)
  TO authenticated;

CREATE OR REPLACE FUNCTION public.staff_verification_review_save(
  p_society_id uuid,
  p_staff_id uuid,
  p_reviewed_on date,
  p_next_review_on date,
  p_note text,
  p_request_id text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE new_id uuid;
BEGIN
  IF auth.uid() IS NULL
    OR NOT private.has_role(p_society_id, ARRAY['admin']::text[])
    OR NOT private.module_enabled(p_society_id, 'staff')
    OR NOT private.society_writable(p_society_id)
  THEN RAISE EXCEPTION 'Staff administrator access is required.' USING ERRCODE = '42501'; END IF;
  IF p_reviewed_on IS NULL OR p_reviewed_on > private.staff_local_date(p_society_id)
    OR (p_next_review_on IS NOT NULL AND p_next_review_on < p_reviewed_on)
    OR (p_note IS NOT NULL AND char_length(btrim(p_note)) NOT BETWEEN 1 AND 500)
  THEN RAISE EXCEPTION 'The verification review is invalid.' USING ERRCODE = '22023'; END IF;
  INSERT INTO public.staff_verification_reviews (
    society_id, staff_id, reviewed_on, next_review_on, note, reviewed_by
  ) VALUES (
    p_society_id, p_staff_id, p_reviewed_on, p_next_review_on,
    NULLIF(btrim(COALESCE(p_note, '')), ''), auth.uid()
  ) RETURNING id INTO new_id;
  RETURN new_id;
END;
$$;
REVOKE ALL ON FUNCTION public.staff_verification_review_save(uuid, uuid, date, date, text, text)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.staff_verification_review_save(uuid, uuid, date, date, text, text)
  TO authenticated;

INSERT INTO public.staff_unit_periods (
  society_id, staff_id, link_id, unit_id, arrangement, start_date,
  weekdays, starts_at, ends_at, status, created_by, updated_by
)
SELECT link.society_id, link.staff_id, link.id, link.unit_id, 'regular',
  private.staff_local_date(link.society_id), ARRAY[]::smallint[],
  NULL, NULL, 'active', link.decided_by, link.decided_by
FROM public.staff_unit_links AS link
WHERE link.status = 'active';

INSERT INTO public.staff_period_occupants (
  society_id, period_id, membership_id, user_id
)
SELECT period.society_id, period.id, occupant.membership_id, membership.user_id
FROM public.staff_unit_periods AS period
JOIN public.unit_occupants AS occupant
  ON occupant.society_id = period.society_id
 AND occupant.unit_id = period.unit_id
JOIN public.memberships AS membership
  ON membership.society_id = occupant.society_id
 AND membership.id = occupant.membership_id
WHERE occupant.status = 'active'
  AND membership.status = 'active'
  AND membership.roles @> ARRAY['resident']::text[];

CREATE OR REPLACE FUNCTION private.staff_link_start_period()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE new_period_id uuid;
BEGIN
  IF NEW.status <> 'active' OR EXISTS (
    SELECT 1 FROM public.staff_unit_periods
    WHERE society_id = NEW.society_id AND link_id = NEW.id
      AND status <> 'ended'
  ) THEN RETURN NEW; END IF;
  INSERT INTO public.staff_unit_periods (
    society_id, staff_id, link_id, unit_id, arrangement, start_date,
    weekdays, status, created_by, updated_by
  ) VALUES (
    NEW.society_id, NEW.staff_id, NEW.id, NEW.unit_id, 'regular',
    private.staff_local_date(NEW.society_id), ARRAY[]::smallint[],
    'active', NEW.decided_by, NEW.decided_by
  ) RETURNING id INTO new_period_id;
  INSERT INTO public.staff_period_occupants (
    society_id, period_id, membership_id, user_id
  )
  SELECT NEW.society_id, new_period_id, occupant.membership_id, membership.user_id
  FROM public.unit_occupants AS occupant
  JOIN public.memberships AS membership
    ON membership.society_id = occupant.society_id
   AND membership.id = occupant.membership_id
  WHERE occupant.society_id = NEW.society_id
    AND occupant.unit_id = NEW.unit_id
    AND occupant.status = 'active'
    AND membership.status = 'active'
    AND membership.roles @> ARRAY['resident']::text[];
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION private.staff_link_start_period()
  FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER staff_link_start_period
  AFTER INSERT OR UPDATE OF status ON public.staff_unit_links
  FOR EACH ROW WHEN (NEW.status = 'active')
  EXECUTE FUNCTION private.staff_link_start_period();
