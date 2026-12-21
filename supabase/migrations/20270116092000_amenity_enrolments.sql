-- Add resident enrolment, guardian confirmation, attendance, substitutes and one-use make-ups.

CREATE TABLE public.amenity_enrolments (
  id uuid PRIMARY KEY DEFAULT extensions.gen_random_uuid(),
  society_id uuid NOT NULL,
  batch_id uuid NOT NULL,
  session_id uuid,
  membership_id uuid NOT NULL,
  unit_id uuid NOT NULL,
  dependent_seats integer NOT NULL DEFAULT 0
    CHECK (dependent_seats BETWEEN 0 AND 100),
  resident_seats integer NOT NULL DEFAULT 0
    CHECK (resident_seats BETWEEN 0 AND 100),
  organiser_guest_seats integer NOT NULL DEFAULT 0
    CHECK (organiser_guest_seats BETWEEN 0 AND 100),
  seat_count integer GENERATED ALWAYS AS (
    dependent_seats + resident_seats + organiser_guest_seats
  ) STORED,
  guardian_confirmed_at timestamptz,
  guardian_confirmed_by uuid REFERENCES public.profiles (id) ON DELETE RESTRICT,
  enrolment_mode text NOT NULL CHECK (enrolment_mode IN ('batch', 'drop_in', 'trial')),
  status text NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'withdrawn', 'cancelled', 'completed')),
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  client_request_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  created_by uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_by uuid REFERENCES public.profiles (id) ON DELETE RESTRICT,
  CONSTRAINT amenity_enrolments_batch_fkey
    FOREIGN KEY (society_id, batch_id)
    REFERENCES public.amenity_batches (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT amenity_enrolments_session_fkey
    FOREIGN KEY (society_id, session_id)
    REFERENCES public.amenity_sessions (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT amenity_enrolments_membership_fkey
    FOREIGN KEY (society_id, membership_id)
    REFERENCES public.memberships (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT amenity_enrolments_unit_fkey
    FOREIGN KEY (society_id, unit_id)
    REFERENCES public.units (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT amenity_enrolments_seat_check CHECK (seat_count > 0),
  CONSTRAINT amenity_enrolments_guardian_check CHECK (
    (dependent_seats = 0 AND guardian_confirmed_at IS NULL AND guardian_confirmed_by IS NULL)
    OR (dependent_seats > 0 AND guardian_confirmed_at IS NOT NULL
      AND guardian_confirmed_by IS NOT NULL)
  ),
  CONSTRAINT amenity_enrolments_mode_check CHECK (
    (enrolment_mode = 'drop_in' AND session_id IS NOT NULL)
    OR (enrolment_mode <> 'drop_in' AND session_id IS NULL)
  ),
  UNIQUE (society_id, id),
  UNIQUE (society_id, created_by, client_request_id)
);
CREATE INDEX amenity_enrolments_batch_status_idx
  ON public.amenity_enrolments (society_id, batch_id, status);
CREATE INDEX amenity_enrolments_membership_idx
  ON public.amenity_enrolments (society_id, membership_id, status);
CREATE INDEX amenity_enrolments_session_idx
  ON public.amenity_enrolments (society_id, session_id, status);
CREATE INDEX amenity_enrolments_unit_idx
  ON public.amenity_enrolments (society_id, unit_id, status);
CREATE INDEX amenity_enrolments_created_by_idx
  ON public.amenity_enrolments (created_by);
CREATE INDEX amenity_enrolments_guardian_idx
  ON public.amenity_enrolments (guardian_confirmed_by);
CREATE INDEX amenity_enrolments_updated_by_idx
  ON public.amenity_enrolments (updated_by);
CREATE UNIQUE INDEX amenity_enrolments_one_trial_idx
  ON public.amenity_enrolments (society_id, batch_id, unit_id)
  WHERE enrolment_mode = 'trial' AND status <> 'withdrawn';
CREATE UNIQUE INDEX amenity_enrolments_batch_household_idx
  ON public.amenity_enrolments (society_id, batch_id, unit_id)
  WHERE enrolment_mode = 'batch' AND status = 'active';

CREATE TABLE public.amenity_attendance (
  id uuid PRIMARY KEY DEFAULT extensions.gen_random_uuid(),
  society_id uuid NOT NULL,
  session_id uuid NOT NULL,
  enrolment_id uuid NOT NULL,
  attendance_kind text NOT NULL
    CHECK (attendance_kind IN ('attended', 'no_show', 'cancelled')),
  attended_seats integer NOT NULL CHECK (attended_seats BETWEEN 0 AND 100),
  note text
    CHECK (note IS NULL OR (note = btrim(note) AND char_length(note) <= 500)),
  recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  recorded_by uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  client_request_id uuid NOT NULL,
  CONSTRAINT amenity_attendance_session_fkey
    FOREIGN KEY (society_id, session_id)
    REFERENCES public.amenity_sessions (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT amenity_attendance_enrolment_fkey
    FOREIGN KEY (society_id, enrolment_id)
    REFERENCES public.amenity_enrolments (society_id, id) ON DELETE RESTRICT,
  UNIQUE (society_id, session_id, enrolment_id),
  UNIQUE (society_id, id),
  UNIQUE (society_id, recorded_by, client_request_id)
);
CREATE INDEX amenity_attendance_session_idx
  ON public.amenity_attendance (society_id, session_id, attendance_kind);
CREATE INDEX amenity_attendance_enrolment_idx
  ON public.amenity_attendance (society_id, enrolment_id);
CREATE INDEX amenity_attendance_recorded_by_idx
  ON public.amenity_attendance (recorded_by);

CREATE TABLE public.amenity_makeups (
  id uuid PRIMARY KEY DEFAULT extensions.gen_random_uuid(),
  society_id uuid NOT NULL,
  enrolment_id uuid NOT NULL,
  original_session_id uuid NOT NULL,
  replacement_session_id uuid,
  seat_count integer NOT NULL CHECK (seat_count BETWEEN 1 AND 100),
  reason text NOT NULL
    CHECK (reason = btrim(reason) AND char_length(reason) BETWEEN 3 AND 500),
  expires_on date NOT NULL,
  status text NOT NULL DEFAULT 'available'
    CHECK (status IN ('available', 'reserved', 'used', 'expired', 'cancelled')),
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  granted_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  granted_by uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  used_at timestamptz,
  used_by uuid REFERENCES public.profiles (id) ON DELETE RESTRICT,
  client_request_id uuid NOT NULL,
  CONSTRAINT amenity_makeups_enrolment_fkey
    FOREIGN KEY (society_id, enrolment_id)
    REFERENCES public.amenity_enrolments (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT amenity_makeups_original_session_fkey
    FOREIGN KEY (society_id, original_session_id)
    REFERENCES public.amenity_sessions (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT amenity_makeups_replacement_session_fkey
    FOREIGN KEY (society_id, replacement_session_id)
    REFERENCES public.amenity_sessions (society_id, id) ON DELETE RESTRICT,
  UNIQUE (society_id, id),
  UNIQUE (society_id, original_session_id, enrolment_id),
  UNIQUE (society_id, granted_by, client_request_id)
);
CREATE INDEX amenity_makeups_enrolment_idx
  ON public.amenity_makeups (society_id, enrolment_id, status, expires_on);
CREATE INDEX amenity_makeups_replacement_session_idx
  ON public.amenity_makeups (society_id, replacement_session_id);
CREATE INDEX amenity_makeups_granted_by_idx ON public.amenity_makeups (granted_by);
CREATE INDEX amenity_makeups_used_by_idx ON public.amenity_makeups (used_by);

CREATE TABLE public.amenity_programme_alerts (
  id uuid PRIMARY KEY DEFAULT extensions.gen_random_uuid(),
  society_id uuid NOT NULL,
  session_id uuid NOT NULL,
  membership_id uuid NOT NULL,
  user_id uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  requested_seats integer NOT NULL CHECK (requested_seats BETWEEN 1 AND 100),
  status text NOT NULL DEFAULT 'watching'
    CHECK (status IN ('watching', 'notified', 'stopped')),
  notified_at timestamptz,
  client_request_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  CONSTRAINT amenity_programme_alerts_session_fkey
    FOREIGN KEY (society_id, session_id)
    REFERENCES public.amenity_sessions (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT amenity_programme_alerts_membership_fkey
    FOREIGN KEY (society_id, membership_id)
    REFERENCES public.memberships (society_id, id) ON DELETE RESTRICT,
  UNIQUE (society_id, id),
  UNIQUE (society_id, session_id, membership_id)
);
CREATE INDEX amenity_programme_alerts_session_idx
  ON public.amenity_programme_alerts (society_id, session_id, status);
CREATE INDEX amenity_programme_alerts_membership_idx
  ON public.amenity_programme_alerts (society_id, membership_id);
CREATE INDEX amenity_programme_alerts_user_idx
  ON public.amenity_programme_alerts (user_id);

ALTER TABLE public.amenity_enrolments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.amenity_attendance ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.amenity_makeups ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.amenity_programme_alerts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE
  public.amenity_enrolments,
  public.amenity_attendance,
  public.amenity_makeups,
  public.amenity_programme_alerts
FROM PUBLIC, anon, authenticated, service_role;
CREATE POLICY amenity_enrolments_no_direct_access
  ON public.amenity_enrolments FOR ALL TO authenticated USING (false) WITH CHECK (false);
CREATE POLICY amenity_attendance_no_direct_access
  ON public.amenity_attendance FOR ALL TO authenticated USING (false) WITH CHECK (false);
CREATE POLICY amenity_makeups_no_direct_access
  ON public.amenity_makeups FOR ALL TO authenticated USING (false) WITH CHECK (false);
CREATE POLICY amenity_programme_alerts_no_direct_access
  ON public.amenity_programme_alerts FOR ALL TO authenticated USING (false) WITH CHECK (false);
CREATE TRIGGER amenity_enrolments_set_updated_at
  BEFORE UPDATE ON public.amenity_enrolments
  FOR EACH ROW EXECUTE FUNCTION private.set_updated_at_and_actor();
CREATE TRIGGER amenity_enrolments_no_delete
  BEFORE DELETE ON public.amenity_enrolments
  FOR EACH ROW EXECUTE FUNCTION private.reject_append_only_mutation();
CREATE TRIGGER amenity_attendance_no_change
  BEFORE UPDATE OR DELETE ON public.amenity_attendance
  FOR EACH ROW EXECUTE FUNCTION private.reject_append_only_mutation();
CREATE TRIGGER amenity_makeups_set_updated_at
  BEFORE UPDATE ON public.amenity_makeups
  FOR EACH ROW EXECUTE FUNCTION private.set_updated_at_and_actor();
CREATE TRIGGER amenity_makeups_no_delete
  BEFORE DELETE ON public.amenity_makeups
  FOR EACH ROW EXECUTE FUNCTION private.reject_append_only_mutation();

CREATE FUNCTION private.amenity_programme_today(p_society_id uuid)
RETURNS date LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT (clock_timestamp() AT TIME ZONE society.timezone)::date
  FROM public.societies AS society
  WHERE society.id = p_society_id
$$;
REVOKE ALL ON FUNCTION private.amenity_programme_today(uuid)
  FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION private.amenity_programme_membership(p_society_id uuid)
RETURNS public.memberships
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT membership.*
  FROM public.memberships AS membership
  WHERE membership.society_id = p_society_id
    AND membership.user_id = auth.uid()
    AND membership.status = 'active'
    AND 'resident' = ANY(membership.roles)
  ORDER BY membership.created_at, membership.id
  LIMIT 1
$$;
REVOKE ALL ON FUNCTION private.amenity_programme_membership(uuid)
  FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION private.amenity_session_enrolled(
  p_society_id uuid,
  p_batch_id uuid,
  p_session_id uuid
) RETURNS integer
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT COALESCE(sum(enrolment.seat_count), 0)::integer
  FROM public.amenity_enrolments AS enrolment
  WHERE enrolment.society_id = p_society_id
    AND enrolment.batch_id = p_batch_id
    AND enrolment.status = 'active'
    AND (
      enrolment.session_id IS NULL
      OR enrolment.session_id = p_session_id
    )
$$;
REVOKE ALL ON FUNCTION private.amenity_session_enrolled(uuid, uuid, uuid)
  FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION public.amenity_enrolment_save(
  p_society_id uuid,
  p_batch_id uuid,
  p_session_id uuid,
  p_unit_id uuid,
  p_resident_seats integer,
  p_dependent_seats integer,
  p_organiser_guest_seats integer,
  p_guardian_confirmed boolean,
  p_trial boolean,
  p_client_request_id uuid,
  p_request_id text
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  batch public.amenity_batches;
  active_session public.amenity_sessions;
  membership public.memberships;
  available integer;
  mode text;
  result_id uuid;
BEGIN
  PERFORM private.amenity_authorize(p_society_id, false, true);
  membership := private.amenity_programme_membership(p_society_id);
  IF membership.id IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.unit_occupants AS occupant
    WHERE occupant.society_id = p_society_id
      AND occupant.membership_id = membership.id
      AND occupant.unit_id = p_unit_id
      AND occupant.status = 'active'
  ) THEN
    RAISE EXCEPTION 'Choose a home with active resident occupancy.' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO batch
  FROM public.amenity_batches
  WHERE society_id = p_society_id AND id = p_batch_id AND status = 'open'
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Batch enrolment is not open.' USING ERRCODE = '22023';
  END IF;
  mode := CASE WHEN p_trial THEN 'trial'
    WHEN batch.booking_mode = 'whole_batch' THEN 'batch' ELSE 'drop_in' END;
  IF mode = 'drop_in' THEN
    SELECT * INTO active_session
    FROM public.amenity_sessions
    WHERE society_id = p_society_id AND id = p_session_id
      AND batch_id = p_batch_id AND status = 'scheduled'
    FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Choose an available programme session.' USING ERRCODE = '22023';
    END IF;
    available := active_session.seat_capacity
      - private.amenity_session_enrolled(
        p_society_id, p_batch_id, active_session.id
      );
  ELSE
    SELECT min(
      session_row.seat_capacity
      - private.amenity_session_enrolled(
        p_society_id, p_batch_id, session_row.id
      )
    ) INTO available
    FROM public.amenity_sessions AS session_row
    WHERE session_row.society_id = p_society_id
      AND session_row.batch_id = p_batch_id
      AND session_row.status = 'scheduled';
  END IF;
  IF p_trial AND NOT batch.trial_enabled THEN
    RAISE EXCEPTION 'This batch does not offer trials.' USING ERRCODE = '22023';
  END IF;
  IF p_resident_seats + p_dependent_seats
      + p_organiser_guest_seats > available
  THEN
    RAISE EXCEPTION 'The final programme seat was taken. Choose another session.'
      USING ERRCODE = '40001';
  END IF;
  IF p_dependent_seats > 0 AND NOT p_guardian_confirmed THEN
    RAISE EXCEPTION 'Confirm guardianship for every dependent seat.'
      USING ERRCODE = '22023';
  END IF;
  IF p_organiser_guest_seats > 0 AND p_organiser_guest_seats > (
    SELECT min(amenity.programme_guest_limit)
    FROM public.amenity_sessions AS session
    JOIN public.amenity_session_reservations AS link
      ON link.society_id = session.society_id AND link.session_id = session.id
    JOIN public.amenity_reservations AS reservation
      ON reservation.society_id = link.society_id
      AND reservation.id = link.reservation_id
    JOIN public.amenities AS amenity
      ON amenity.society_id = reservation.society_id
      AND amenity.id = reservation.amenity_id
    WHERE session.society_id = p_society_id
      AND session.batch_id = p_batch_id
      AND (mode <> 'drop_in' OR session.id = p_session_id)
  ) THEN
    RAISE EXCEPTION 'The programme guest cap was exceeded.' USING ERRCODE = '22023';
  END IF;
  INSERT INTO public.amenity_enrolments (
    society_id, batch_id, session_id, membership_id, unit_id,
    dependent_seats, resident_seats, organiser_guest_seats,
    guardian_confirmed_at, guardian_confirmed_by, enrolment_mode,
    client_request_id, created_by, updated_by
  ) VALUES (
    p_society_id, p_batch_id,
    CASE WHEN mode = 'drop_in' THEN p_session_id END,
    membership.id, p_unit_id, p_dependent_seats, p_resident_seats,
    p_organiser_guest_seats,
    CASE WHEN p_dependent_seats > 0 THEN clock_timestamp() END,
    CASE WHEN p_dependent_seats > 0 THEN auth.uid() END,
    mode, p_client_request_id, auth.uid(), auth.uid()
  )
  ON CONFLICT (society_id, created_by, client_request_id) DO NOTHING
  RETURNING id INTO result_id;
  IF result_id IS NULL THEN
    SELECT id INTO result_id
    FROM public.amenity_enrolments
    WHERE society_id = p_society_id
      AND created_by = auth.uid()
      AND client_request_id = p_client_request_id;
    RETURN result_id;
  END IF;
  INSERT INTO public.audit_logs (
    society_id, actor_id, actor_role, action, entity_type, entity_id,
    "after", request_id
  ) VALUES (
    p_society_id, auth.uid(), 'resident', 'amenity.programme.enrol',
    'amenity_enrolment', result_id::text,
    jsonb_build_object(
      'mode', mode,
      'resident_seats', p_resident_seats,
      'dependent_seats', p_dependent_seats,
      'guest_seats', p_organiser_guest_seats
    ),
    p_request_id
  );
  RETURN result_id;
END;
$$;
REVOKE ALL ON FUNCTION public.amenity_enrolment_save(
  uuid, uuid, uuid, uuid, integer, integer, integer, boolean, boolean, uuid, text
) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.amenity_enrolment_save(
  uuid, uuid, uuid, uuid, integer, integer, integer, boolean, boolean, uuid, text
) TO authenticated;

CREATE FUNCTION public.amenity_attendance_record(
  p_society_id uuid,
  p_session_id uuid,
  p_enrolment_id uuid,
  p_attendance_kind text,
  p_attended_seats integer,
  p_note text,
  p_client_request_id uuid,
  p_request_id text
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  enrolment public.amenity_enrolments;
  result_id uuid;
BEGIN
  PERFORM private.amenity_authorize(p_society_id, true, true);
  SELECT * INTO enrolment
  FROM public.amenity_enrolments
  WHERE society_id = p_society_id AND id = p_enrolment_id
    AND batch_id IN (
      SELECT batch_id FROM public.amenity_sessions
      WHERE society_id = p_society_id AND id = p_session_id
    )
  FOR KEY SHARE;
  IF NOT FOUND OR p_attendance_kind = 'attended'
    AND p_attended_seats > enrolment.seat_count
  THEN
    RAISE EXCEPTION 'Attendance changed. Refresh and retry.' USING ERRCODE = '40001';
  END IF;
  INSERT INTO public.amenity_attendance (
    society_id, session_id, enrolment_id, attendance_kind,
    attended_seats, note, recorded_by, client_request_id
  ) VALUES (
    p_society_id, p_session_id, p_enrolment_id, p_attendance_kind,
    p_attended_seats, NULLIF(btrim(p_note), ''), auth.uid(),
    p_client_request_id
  )
  RETURNING id INTO result_id;
  INSERT INTO public.audit_logs (
    society_id, actor_id, actor_role, action, entity_type, entity_id,
    "after", request_id
  ) VALUES (
    p_society_id, auth.uid(), 'admin', 'amenity.programme_attendance.record',
    'amenity_attendance', result_id::text,
    jsonb_build_object(
      'kind', p_attendance_kind,
      'attended_seats', p_attended_seats
    ),
    p_request_id
  );
  RETURN result_id;
END;
$$;
REVOKE ALL ON FUNCTION public.amenity_attendance_record(
  uuid, uuid, uuid, text, integer, text, uuid, text
) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.amenity_attendance_record(
  uuid, uuid, uuid, text, integer, text, uuid, text
) TO authenticated;

CREATE FUNCTION public.amenity_makeup_grant(
  p_society_id uuid,
  p_enrolment_id uuid,
  p_original_session_id uuid,
  p_seat_count integer,
  p_reason text,
  p_expires_on date,
  p_client_request_id uuid,
  p_request_id text
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  attendance public.amenity_attendance;
  result_id uuid;
BEGIN
  PERFORM private.amenity_authorize(p_society_id, true, true);
  SELECT * INTO attendance
  FROM public.amenity_attendance
  WHERE society_id = p_society_id
    AND session_id = p_original_session_id
    AND enrolment_id = p_enrolment_id
  FOR KEY SHARE;
  IF NOT FOUND OR p_expires_on < private.amenity_programme_today(p_society_id) THEN
    RAISE EXCEPTION 'Grant a future make-up against recorded attendance.'
      USING ERRCODE = '22023';
  END IF;
  INSERT INTO public.amenity_makeups (
    society_id, enrolment_id, original_session_id, seat_count, reason,
    expires_on, granted_by, client_request_id
  ) VALUES (
    p_society_id, p_enrolment_id, p_original_session_id, p_seat_count,
    btrim(p_reason), p_expires_on, auth.uid(), p_client_request_id
  )
  RETURNING id INTO result_id;
  INSERT INTO public.audit_logs (
    society_id, actor_id, actor_role, action, entity_type, entity_id,
    "after", request_id
  ) VALUES (
    p_society_id, auth.uid(), 'admin', 'amenity.programme_makeup.grant',
    'amenity_makeup', result_id::text,
    jsonb_build_object('expires_on', p_expires_on), p_request_id
  );
  RETURN result_id;
END;
$$;
REVOKE ALL ON FUNCTION public.amenity_makeup_grant(
  uuid, uuid, uuid, integer, text, date, uuid, text
) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.amenity_makeup_grant(
  uuid, uuid, uuid, integer, text, date, uuid, text
) TO authenticated;

CREATE FUNCTION public.amenity_makeup_redeem(
  p_society_id uuid,
  p_makeup_id uuid,
  p_session_id uuid,
  p_expected_version integer,
  p_request_id text
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  makeup public.amenity_makeups;
  session public.amenity_sessions;
BEGIN
  PERFORM private.amenity_authorize(p_society_id, false, true);
  SELECT * INTO makeup
  FROM public.amenity_makeups
  WHERE society_id = p_society_id AND id = p_makeup_id
  FOR UPDATE;
  IF NOT FOUND OR makeup.status <> 'available'
    OR makeup.version IS DISTINCT FROM p_expected_version
    OR makeup.expires_on < private.amenity_programme_today(p_society_id)
  THEN
    RAISE EXCEPTION 'Make-up credit changed or expired.' USING ERRCODE = '40001';
  END IF;
  SELECT * INTO session
  FROM public.amenity_sessions
  WHERE society_id = p_society_id AND id = p_session_id
    AND status = 'scheduled'
  FOR UPDATE;
  IF NOT FOUND
    OR session.seat_capacity
      - private.amenity_session_enrolled(
        p_society_id, session.batch_id, session.id
      ) < makeup.seat_count
  THEN
    RAISE EXCEPTION 'The replacement session has no matching seat.'
      USING ERRCODE = '40001';
  END IF;
  UPDATE public.amenity_makeups
  SET
    status = 'used',
    replacement_session_id = p_session_id,
    version = version + 1,
    used_at = clock_timestamp(),
    used_by = auth.uid()
  WHERE society_id = p_society_id AND id = p_makeup_id;
  INSERT INTO public.audit_logs (
    society_id, actor_id, actor_role, action, entity_type, entity_id,
    "after", request_id
  ) VALUES (
    p_society_id, auth.uid(), 'resident', 'amenity.programme_makeup.redeem',
    'amenity_makeup', p_makeup_id::text,
    jsonb_build_object('replacement_session_id', p_session_id), p_request_id
  );
  RETURN p_makeup_id;
END;
$$;
REVOKE ALL ON FUNCTION public.amenity_makeup_redeem(uuid, uuid, uuid, integer, text)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.amenity_makeup_redeem(
  uuid, uuid, uuid, integer, text
) TO authenticated;

CREATE FUNCTION public.amenity_programme_alert_set(
  p_society_id uuid,
  p_session_id uuid,
  p_requested_seats integer,
  p_stop boolean,
  p_client_request_id uuid,
  p_request_id text
) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  membership public.memberships;
  result_id uuid;
BEGIN
  PERFORM private.amenity_authorize(p_society_id, false, true);
  membership := private.amenity_programme_membership(p_society_id);
  INSERT INTO public.amenity_programme_alerts (
    society_id, session_id, membership_id, user_id, requested_seats,
    status, notified_at, client_request_id
  ) VALUES (
    p_society_id, p_session_id, membership.id, auth.uid(), p_requested_seats,
    CASE WHEN p_stop THEN 'stopped' ELSE 'watching' END, NULL,
    p_client_request_id
  )
  ON CONFLICT (society_id, session_id, membership_id)
  DO UPDATE SET
    requested_seats = excluded.requested_seats,
    status = CASE WHEN p_stop THEN 'stopped' ELSE 'watching' END,
    notified_at = NULL
  RETURNING id INTO result_id;
  INSERT INTO public.audit_logs (
    society_id, actor_id, actor_role, action, entity_type, entity_id,
    "after", request_id
  ) VALUES (
    p_society_id, auth.uid(), 'resident', 'amenity.programme_alert.set',
    'amenity_programme_alert', result_id::text,
    jsonb_build_object('stop', p_stop, 'requested_seats', p_requested_seats),
    p_request_id
  );
  RETURN result_id;
END;
$$;
REVOKE ALL ON FUNCTION public.amenity_programme_alert_set(
  uuid, uuid, integer, boolean, uuid, text
) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.amenity_programme_alert_set(
  uuid, uuid, integer, boolean, uuid, text
) TO authenticated;
