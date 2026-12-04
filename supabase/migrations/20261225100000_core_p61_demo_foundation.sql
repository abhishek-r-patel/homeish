-- Add the database boundary for synthetic P61 demo data and resets.
ALTER TABLE public.societies
  ADD COLUMN is_demo boolean NOT NULL DEFAULT false;

CREATE TABLE private.demo_operation_context (
  transaction_id bigint NOT NULL,
  backend_pid integer NOT NULL,
  operation text NOT NULL,
  CONSTRAINT demo_operation_context_operation_check
    CHECK (operation IN ('seed', 'reset')),
  PRIMARY KEY (transaction_id, backend_pid, operation)
);

ALTER TABLE private.demo_operation_context ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE private.demo_operation_context
  FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION private.demo_operation_begin(p_operation text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF p_operation NOT IN ('seed', 'reset') THEN
    RAISE EXCEPTION 'Unknown demo operation.' USING ERRCODE = '22023';
  END IF;
  INSERT INTO private.demo_operation_context (
    transaction_id,
    backend_pid,
    operation
  )
  VALUES (pg_catalog.txid_current(), pg_catalog.pg_backend_pid(), p_operation)
  ON CONFLICT DO NOTHING;
END;
$$;

CREATE FUNCTION private.demo_operation_end(p_operation text)
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path = ''
AS $$
  DELETE FROM private.demo_operation_context
  WHERE transaction_id = pg_catalog.txid_current()
    AND backend_pid = pg_catalog.pg_backend_pid()
    AND operation = p_operation
$$;

CREATE FUNCTION private.demo_operation_active(p_operation text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM private.demo_operation_context
    WHERE transaction_id = pg_catalog.txid_current()
      AND backend_pid = pg_catalog.pg_backend_pid()
      AND operation = p_operation
  )
$$;

REVOKE ALL ON FUNCTION private.demo_operation_begin(text)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.demo_operation_end(text)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION private.demo_operation_active(text)
  FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION private.guard_demo_society_label()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF TG_OP = 'INSERT' AND NEW.is_demo
    AND NOT private.demo_operation_active('seed')
  THEN
    RAISE EXCEPTION 'Only the demo seed may label a society as demo.'
      USING ERRCODE = '42501';
  END IF;

  IF TG_OP = 'UPDATE' AND NEW.is_demo IS DISTINCT FROM OLD.is_demo THEN
    RAISE EXCEPTION 'A society demo label cannot change.'
      USING ERRCODE = '55000';
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION private.guard_demo_society_label()
  FROM PUBLIC, anon, authenticated, service_role;

CREATE TRIGGER societies_guard_demo_label
  BEFORE INSERT OR UPDATE ON public.societies
  FOR EACH ROW EXECUTE FUNCTION private.guard_demo_society_label();

CREATE FUNCTION private.demo_seed_create_society(
  p_name text,
  p_slug text,
  p_address text,
  p_city text,
  p_created_by uuid,
  p_gate_login_mode text DEFAULT 'individual',
  p_guard_identification text DEFAULT 'pick_name'
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  society_id uuid;
BEGIN
  PERFORM private.demo_operation_begin('seed');
  INSERT INTO public.societies (
    name,
    slug,
    address,
    city,
    status,
    created_by,
    gate_login_mode,
    guard_identification,
    is_demo
  )
  VALUES (
    p_name,
    p_slug,
    p_address,
    p_city,
    'active',
    p_created_by,
    p_gate_login_mode,
    p_guard_identification,
    true
  )
  RETURNING id INTO society_id;
  PERFORM private.demo_operation_end('seed');
  RETURN society_id;
END;
$$;

REVOKE ALL ON FUNCTION private.demo_seed_create_society(
  text, text, text, text, uuid, text, text
) FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION private.valid_demo_schedule_weekdays(p_weekdays smallint[])
RETURNS boolean
LANGUAGE sql
IMMUTABLE
SET search_path = ''
AS $$
  SELECT coalesce(
    cardinality(p_weekdays) BETWEEN 1 AND 7
    AND p_weekdays <@ ARRAY[1, 2, 3, 4, 5, 6, 7]::smallint[]
    AND cardinality(p_weekdays) = (
      SELECT count(DISTINCT weekday)
      FROM unnest(p_weekdays) AS weekday
    ),
    false
  )
$$;

REVOKE ALL ON FUNCTION private.valid_demo_schedule_weekdays(smallint[])
  FROM PUBLIC, anon, authenticated, service_role;

CREATE TABLE public.demo_settings (
  id boolean PRIMARY KEY DEFAULT true,
  schedule_enabled boolean NOT NULL DEFAULT true,
  schedule_weekdays smallint[] NOT NULL DEFAULT ARRAY[1]::smallint[],
  last_run_at timestamptz,
  last_run_result text,
  last_run_message text,
  CONSTRAINT demo_settings_singleton_check CHECK (id),
  CONSTRAINT demo_settings_schedule_weekdays_check
    CHECK (private.valid_demo_schedule_weekdays(schedule_weekdays)),
  CONSTRAINT demo_settings_last_run_result_check
    CHECK (last_run_result IN ('succeeded', 'failed', 'stopped')),
  CONSTRAINT demo_settings_last_run_message_check
    CHECK (last_run_message IS NULL OR char_length(last_run_message) <= 500)
);

INSERT INTO public.demo_settings (id) VALUES (true);

ALTER TABLE public.demo_settings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.demo_settings
  FROM PUBLIC, anon, authenticated, service_role;
CREATE POLICY demo_settings_no_direct_access
  ON public.demo_settings
  FOR ALL TO anon, authenticated
  USING (false)
  WITH CHECK (false);

CREATE FUNCTION private.guard_demo_membership()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  society_is_demo boolean;
  account_email text;
  email_is_reserved boolean;
BEGIN
  SELECT society.is_demo
  INTO society_is_demo
  FROM public.societies AS society
  WHERE society.id = NEW.society_id;

  IF NOT FOUND THEN
    RETURN NEW;
  END IF;

  IF NEW.user_id IS NOT NULL THEN
    SELECT profile.email::text
    INTO account_email
    FROM public.profiles AS profile
    WHERE profile.id = NEW.user_id;
  ELSE
    account_email := NEW.invited_email::text;
  END IF;

  email_is_reserved := coalesce(
    account_email ~* '@demo[.]homeish[.]invalid$',
    false
  );

  IF society_is_demo AND NOT email_is_reserved THEN
    RAISE EXCEPTION 'Demo societies accept reserved demo accounts only.'
      USING ERRCODE = '23514';
  END IF;

  IF NOT society_is_demo AND email_is_reserved THEN
    RAISE EXCEPTION 'Reserved demo accounts may join demo societies only.'
      USING ERRCODE = '23514';
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION private.guard_demo_membership()
  FROM PUBLIC, anon, authenticated, service_role;

CREATE TRIGGER memberships_guard_demo_account
  BEFORE INSERT OR UPDATE OF society_id, user_id, invited_email
  ON public.memberships
  FOR EACH ROW EXECUTE FUNCTION private.guard_demo_membership();

CREATE FUNCTION private.guard_demo_profile_email()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  email_is_reserved boolean;
BEGIN
  IF NEW.email IS NOT DISTINCT FROM OLD.email THEN
    RETURN NEW;
  END IF;

  email_is_reserved := NEW.email::text ~* '@demo[.]homeish[.]invalid$';

  IF EXISTS (
    SELECT 1
    FROM public.memberships AS membership
    JOIN public.societies AS society ON society.id = membership.society_id
    WHERE membership.user_id = NEW.id
      AND society.is_demo
  ) THEN
    RAISE EXCEPTION 'Demo account email addresses cannot change.'
      USING ERRCODE = '42501';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.memberships AS membership
    JOIN public.societies AS society ON society.id = membership.society_id
    WHERE membership.user_id = NEW.id
      AND society.is_demo <> email_is_reserved
  ) THEN
    RAISE EXCEPTION 'The account address does not match its society type.'
      USING ERRCODE = '23514';
  END IF;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION private.guard_demo_profile_email()
  FROM PUBLIC, anon, authenticated, service_role;

CREATE TRIGGER profiles_guard_demo_email
  BEFORE UPDATE OF email ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION private.guard_demo_profile_email();

CREATE FUNCTION private.demo_reset_delete_allowed(p_society_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT p_society_id IS NOT NULL
    AND private.demo_operation_active('reset')
    AND EXISTS (
      SELECT 1
      FROM public.societies AS society
      WHERE society.id = p_society_id
        AND society.is_demo
    )
$$;

REVOKE ALL ON FUNCTION private.demo_reset_delete_allowed(uuid)
  FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION private.reject_append_only_mutation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  row_society_id uuid;
BEGIN
  IF auth.role() = 'service_role'
    AND pg_catalog.current_setting('homeish.retention_purge', true) = 'on'
  THEN
    RETURN OLD;
  END IF;

  IF TG_OP = 'DELETE' AND TG_LEVEL = 'ROW' THEN
    row_society_id := (pg_catalog.to_jsonb(OLD) ->> 'society_id')::uuid;
    IF private.demo_reset_delete_allowed(row_society_id) THEN
      RETURN OLD;
    END IF;
  END IF;

  RAISE EXCEPTION 'Append-only records cannot be changed.'
    USING ERRCODE = '55000';
END;
$$;

CREATE OR REPLACE FUNCTION private.reject_billing_history_mutation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF TG_OP = 'DELETE'
    AND private.demo_reset_delete_allowed(OLD.society_id)
  THEN
    RETURN OLD;
  END IF;
  RAISE EXCEPTION 'Billing history is immutable.'
    USING ERRCODE = '42501';
END;
$$;

CREATE OR REPLACE FUNCTION private.billing_payment_mutation_guard()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF private.demo_reset_delete_allowed(OLD.society_id) THEN
      RETURN OLD;
    END IF;
    RAISE EXCEPTION 'Payment history is immutable.'
      USING ERRCODE = '42501';
  END IF;
  IF current_setting('homeish.billing_payment_mutation', true)
    IS DISTINCT FROM 'on'
  THEN
    RAISE EXCEPTION 'Payment history can only be changed through billing functions.'
      USING ERRCODE = '42501';
  END IF;
  IF OLD.status <> 'awaiting_confirmation'
    OR (NEW.id, NEW.society_id, NEW.unit_id, NEW.mode, NEW.source,
        NEW.reference, NEW.paid_on, NEW.proof_path, NEW.submitted_by,
        NEW.client_request_id, NEW.created_at, NEW.created_by)
       IS DISTINCT FROM
       (OLD.id, OLD.society_id, OLD.unit_id, OLD.mode, OLD.source,
        OLD.reference, OLD.paid_on, OLD.proof_path, OLD.submitted_by,
        OLD.client_request_id, OLD.created_at, OLD.created_by)
    OR NEW.status NOT IN ('confirmed', 'rejected')
  THEN
    RAISE EXCEPTION 'Payment history is immutable.'
      USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION private.housekeeping_reject_history_mutation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF TG_OP = 'DELETE'
    AND private.demo_reset_delete_allowed(OLD.society_id)
  THEN
    RETURN OLD;
  END IF;
  RAISE EXCEPTION 'Stock transactions are immutable; add an adjustment with a reason.'
    USING ERRCODE = '23514';
END;
$$;

CREATE OR REPLACE FUNCTION private.amenity_booking_immutable()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF private.demo_reset_delete_allowed(OLD.society_id) THEN
      RETURN OLD;
    END IF;
    RAISE EXCEPTION 'Booking history is immutable.' USING ERRCODE = '42501';
  END IF;
  IF row(
    NEW.id,
    NEW.society_id,
    NEW.amenity_id,
    NEW.slot_id,
    NEW.unit_id,
    NEW.booked_by,
    NEW.starts_at,
    NEW.ends_at,
    NEW.amenity_name,
    NEW.capacity,
    NEW.guest_count,
    NEW.fee_paise,
    NEW.rules_snapshot,
    NEW.rules_accepted,
    NEW.created_at,
    NEW.client_request_id
  ) IS DISTINCT FROM row(
    OLD.id,
    OLD.society_id,
    OLD.amenity_id,
    OLD.slot_id,
    OLD.unit_id,
    OLD.booked_by,
    OLD.starts_at,
    OLD.ends_at,
    OLD.amenity_name,
    OLD.capacity,
    OLD.guest_count,
    OLD.fee_paise,
    OLD.rules_snapshot,
    OLD.rules_accepted,
    OLD.created_at,
    OLD.client_request_id
  )
    OR current_setting('homeish.amenity_mutation', true)
      IS DISTINCT FROM 'on'
  THEN
    RAISE EXCEPTION 'Booking snapshots are immutable.'
      USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION private.expense_entries_guard()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  opening date;
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF private.demo_reset_delete_allowed(OLD.society_id) THEN
      RETURN OLD;
    END IF;
    RAISE EXCEPTION 'Book entries are append-only. Record a reversal instead.'
      USING ERRCODE = '55000';
  END IF;
  IF TG_OP <> 'INSERT' THEN
    RAISE EXCEPTION 'Book entries are append-only. Record a reversal instead.'
      USING ERRCODE = '55000';
  END IF;
  PERFORM private.expense_lock_books(NEW.society_id);
  SELECT opening_on INTO opening FROM public.expense_accounts
  WHERE society_id = NEW.society_id AND id = NEW.account_id;
  IF NEW.entry_date < opening THEN
    RAISE EXCEPTION 'Entries cannot precede the account opening date.'
      USING ERRCODE = '23514';
  END IF;
  IF private.expense_month_closed(NEW.society_id, NEW.entry_date) THEN
    RAISE EXCEPTION 'This month is closed.' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION private.poll_vote_guard()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF NEW.society_id IS DISTINCT FROM OLD.society_id
      OR NEW.id IS DISTINCT FROM OLD.id
      OR NEW.voting_type IS DISTINCT FROM OLD.voting_type
      OR (NEW.status IS DISTINCT FROM OLD.status
        AND pg_catalog.current_setting('poll.lifecycle_write', true)
          IS DISTINCT FROM 'on')
      OR (OLD.status <> 'draft' AND (
        NEW.title IS DISTINCT FROM OLD.title
        OR NEW.instructions IS DISTINCT FROM OLD.instructions
        OR NEW.selection_mode IS DISTINCT FROM OLD.selection_mode
        OR NEW.selection_limit IS DISTINCT FROM OLD.selection_limit
        OR NEW.tenant_voting_override IS DISTINCT FROM OLD.tenant_voting_override
        OR (NEW.opens_at IS DISTINCT FROM OLD.opens_at
          AND pg_catalog.current_setting('poll.schedule_withdraw', true)
            IS DISTINCT FROM 'on')
        OR (NEW.closes_at IS DISTINCT FROM OLD.closes_at
          AND pg_catalog.current_setting('poll.deadline_extension', true)
            IS DISTINCT FROM 'on')
      ))
    THEN
      RAISE EXCEPTION 'Poll configuration is frozen.'
        USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
  END IF;
  IF private.demo_reset_delete_allowed(OLD.society_id) THEN
    RETURN OLD;
  END IF;
  IF pg_catalog.current_setting('poll.allow_delete', true)
    IS DISTINCT FROM 'on'
  THEN
    RAISE EXCEPTION 'Poll records cannot be deleted.'
      USING ERRCODE = '55000';
  END IF;
  RETURN OLD;
END;
$$;

CREATE OR REPLACE FUNCTION private.poll_config_child_guard()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  parent_society uuid := CASE
    WHEN TG_OP = 'DELETE' THEN OLD.society_id
    ELSE NEW.society_id
  END;
  parent_vote uuid := CASE
    WHEN TG_OP = 'DELETE' THEN OLD.vote_id
    ELSE NEW.vote_id
  END;
  parent_status text;
BEGIN
  IF TG_OP = 'DELETE'
    AND private.demo_reset_delete_allowed(parent_society)
  THEN
    RETURN OLD;
  END IF;
  SELECT status INTO parent_status
  FROM public.poll_votes
  WHERE society_id = parent_society AND id = parent_vote;
  IF parent_status IS DISTINCT FROM 'draft' THEN
    RAISE EXCEPTION 'Poll configuration is frozen.'
      USING ERRCODE = '23514';
  END IF;
  IF TG_OP = 'DELETE'
    AND pg_catalog.current_setting('poll.allow_delete', true)
      IS DISTINCT FROM 'on'
  THEN
    RAISE EXCEPTION 'Poll records cannot be deleted.'
      USING ERRCODE = '55000';
  END IF;
  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END;
$$;

CREATE OR REPLACE FUNCTION private.poll_frozen_child_guard()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF TG_OP = 'DELETE'
    AND private.demo_reset_delete_allowed(OLD.society_id)
  THEN
    RETURN OLD;
  END IF;
  IF TG_OP = 'DELETE'
    AND pg_catalog.current_setting('poll.allow_delete', true) = 'on'
  THEN
    RETURN OLD;
  END IF;
  RAISE EXCEPTION 'Frozen poll records cannot be changed.'
    USING ERRCODE = '55000';
END;
$$;

CREATE OR REPLACE FUNCTION private.meeting_guard()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF private.demo_reset_delete_allowed(OLD.society_id) THEN
      RETURN OLD;
    END IF;
    IF OLD.status <> 'draft' THEN
      RAISE EXCEPTION 'Only draft meetings can be deleted.'
        USING ERRCODE = '55000';
    END IF;
    RETURN OLD;
  END IF;
  IF NEW.society_id IS DISTINCT FROM OLD.society_id
    OR NEW.id IS DISTINCT FROM OLD.id
    OR NEW.client_request_id IS DISTINCT FROM OLD.client_request_id
    OR NEW.created_by IS DISTINCT FROM OLD.created_by
    OR NEW.created_at IS DISTINCT FROM OLD.created_at
    OR (NEW.meeting_type IS DISTINCT FROM OLD.meeting_type
      AND OLD.status <> 'draft')
    OR OLD.status IN ('held', 'cancelled')
  THEN
    RAISE EXCEPTION 'This meeting record is frozen.'
      USING ERRCODE = '55000';
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION private.meeting_plan_child_guard()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  parent_status text;
BEGIN
  IF TG_OP = 'DELETE'
    AND private.demo_reset_delete_allowed(OLD.society_id)
  THEN
    RETURN OLD;
  END IF;
  SELECT status INTO parent_status
  FROM public.meetings
  WHERE society_id = CASE
      WHEN TG_OP = 'DELETE' THEN OLD.society_id
      ELSE NEW.society_id
    END
    AND id = CASE
      WHEN TG_OP = 'DELETE' THEN OLD.meeting_id
      ELSE NEW.meeting_id
    END;
  IF parent_status IS NULL OR parent_status NOT IN ('draft', 'scheduled')
    OR (
      TG_OP = 'UPDATE'
      AND (
        NEW.society_id <> OLD.society_id
        OR NEW.meeting_id <> OLD.meeting_id
      )
    )
  THEN
    RAISE EXCEPTION 'This meeting plan is frozen.'
      USING ERRCODE = '55000';
  END IF;
  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END;
$$;

CREATE OR REPLACE FUNCTION private.meeting_invited_guard()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  parent_status text;
BEGIN
  IF TG_OP = 'DELETE'
    AND private.demo_reset_delete_allowed(OLD.society_id)
  THEN
    RETURN OLD;
  END IF;
  IF TG_OP = 'UPDATE' THEN
    RAISE EXCEPTION 'Invitee snapshots cannot be changed.'
      USING ERRCODE = '55000';
  END IF;
  SELECT status INTO parent_status
  FROM public.meetings
  WHERE society_id = CASE
      WHEN TG_OP = 'DELETE' THEN OLD.society_id
      ELSE NEW.society_id
    END
    AND id = CASE
      WHEN TG_OP = 'DELETE' THEN OLD.meeting_id
      ELSE NEW.meeting_id
    END;
  IF parent_status IS DISTINCT FROM 'scheduled' THEN
    RAISE EXCEPTION 'Meeting invitees are frozen.'
      USING ERRCODE = '55000';
  END IF;
  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END;
$$;

CREATE OR REPLACE FUNCTION private.meeting_minutes_guard()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF private.demo_reset_delete_allowed(OLD.society_id) THEN
      RETURN OLD;
    END IF;
    RAISE EXCEPTION 'Meeting minutes cannot be deleted.'
      USING ERRCODE = '55000';
  END IF;
  IF NEW.society_id IS DISTINCT FROM OLD.society_id
    OR NEW.meeting_id IS DISTINCT FROM OLD.meeting_id
    OR NEW.drafted_by IS DISTINCT FROM OLD.drafted_by
    OR NEW.created_at IS DISTINCT FROM OLD.created_at
  THEN
    RAISE EXCEPTION 'Meeting minutes identity cannot change.'
      USING ERRCODE = '55000';
  END IF;
  IF OLD.status = 'published' AND (
    NEW.body IS DISTINCT FROM OLD.body
    OR NEW.status IS DISTINCT FROM OLD.status
    OR NEW.version IS DISTINCT FROM OLD.version
    OR NEW.updated_by IS DISTINCT FROM OLD.updated_by
    OR NEW.updated_at IS DISTINCT FROM OLD.updated_at
    OR NEW.published_by IS DISTINCT FROM OLD.published_by
    OR NEW.published_at IS DISTINCT FROM OLD.published_at
    OR (NEW.document_id IS DISTINCT FROM OLD.document_id
      AND OLD.document_id IS NOT NULL)
  ) THEN
    RAISE EXCEPTION 'Published minutes are immutable.'
      USING ERRCODE = '55000';
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION private.event_guard()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF private.demo_reset_delete_allowed(OLD.society_id) THEN
      RETURN OLD;
    END IF;
    IF OLD.status <> 'draft' THEN
      RAISE EXCEPTION 'Only draft events can be deleted.'
        USING ERRCODE = '55000';
    END IF;
    RETURN OLD;
  END IF;
  IF NEW.society_id IS DISTINCT FROM OLD.society_id
    OR NEW.id IS DISTINCT FROM OLD.id
    OR NEW.client_request_id IS DISTINCT FROM OLD.client_request_id
    OR NEW.created_by IS DISTINCT FROM OLD.created_by
    OR NEW.created_at IS DISTINCT FROM OLD.created_at
    OR OLD.status = 'cancelled'
    OR (
      OLD.status <> 'draft'
      AND (
        NEW.contribution_type IS DISTINCT FROM OLD.contribution_type
        OR NEW.contribution_paise IS DISTINCT FROM OLD.contribution_paise
        OR NEW.published_at IS DISTINCT FROM OLD.published_at
        OR NEW.published_by IS DISTINCT FROM OLD.published_by
        OR NEW.status = 'draft'
      )
    )
  THEN
    RAISE EXCEPTION 'This event record is frozen.'
      USING ERRCODE = '55000';
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION private.event_audience_guard()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_status text;
BEGIN
  IF TG_OP = 'DELETE'
    AND private.demo_reset_delete_allowed(OLD.society_id)
  THEN
    RETURN OLD;
  END IF;
  IF TG_OP = 'UPDATE' THEN
    RAISE EXCEPTION 'Audience rows cannot be changed; replace them instead.'
      USING ERRCODE = '55000';
  END IF;
  SELECT status INTO v_status
  FROM public.events
  WHERE society_id = CASE
      WHEN TG_OP = 'DELETE' THEN OLD.society_id
      ELSE NEW.society_id
    END
    AND id = CASE
      WHEN TG_OP = 'DELETE' THEN OLD.event_id
      ELSE NEW.event_id
    END;
  IF v_status IS NULL OR v_status NOT IN ('draft', 'published') THEN
    RAISE EXCEPTION 'This event audience is frozen.'
      USING ERRCODE = '55000';
  END IF;
  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END;
$$;

CREATE OR REPLACE FUNCTION private.event_rsvp_guard()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF private.demo_reset_delete_allowed(OLD.society_id) THEN
      RETURN OLD;
    END IF;
    RAISE EXCEPTION 'Event RSVPs cannot be deleted.'
      USING ERRCODE = '55000';
  END IF;
  IF NEW.society_id IS DISTINCT FROM OLD.society_id
    OR NEW.id IS DISTINCT FROM OLD.id
    OR NEW.event_id IS DISTINCT FROM OLD.event_id
    OR NEW.unit_id IS DISTINCT FROM OLD.unit_id
    OR NEW.created_at IS DISTINCT FROM OLD.created_at
  THEN
    RAISE EXCEPTION 'Event RSVP identity cannot change.'
      USING ERRCODE = '55000';
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION private.billing_payment_plan_bill_guard()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF private.demo_reset_delete_allowed(OLD.society_id) THEN
      RETURN OLD;
    END IF;
    RAISE EXCEPTION 'Payment-plan bill history is retained.'
      USING ERRCODE = '42501';
  END IF;
  IF TG_OP = 'UPDATE' THEN
    IF (
      NEW.society_id,
      NEW.plan_id,
      NEW.bill_id,
      NEW.unit_id,
      NEW.snapshot_remaining_paise,
      NEW.created_at
    ) IS DISTINCT FROM (
      OLD.society_id,
      OLD.plan_id,
      OLD.bill_id,
      OLD.unit_id,
      OLD.snapshot_remaining_paise,
      OLD.created_at
    )
      OR (
        OLD.released_at IS NOT NULL
        AND NEW.released_at IS DISTINCT FROM OLD.released_at
      )
      OR (
        OLD.released_at IS DISTINCT FROM NEW.released_at
        AND current_setting('homeish.billing_payment_plan_mutation', true)
          IS DISTINCT FROM 'on'
      )
    THEN
      RAISE EXCEPTION 'Payment-plan bill links are immutable.'
        USING ERRCODE = '42501';
    END IF;
    RETURN NEW;
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION private.expense_control_append_only_guard()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF TG_OP = 'DELETE'
    AND private.demo_reset_delete_allowed(OLD.society_id)
  THEN
    RETURN OLD;
  END IF;
  IF TG_OP <> 'INSERT' THEN
    RAISE EXCEPTION 'P42 history is append-only.'
      USING ERRCODE = '55000';
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION private.poll_election_append_only()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF TG_OP = 'DELETE'
    AND private.demo_reset_delete_allowed(OLD.society_id)
  THEN
    RETURN OLD;
  END IF;
  IF TG_OP <> 'INSERT' THEN
    RAISE EXCEPTION 'Official election history is append-only.'
      USING ERRCODE = '55000';
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION private.document_case_cleanup_guard()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF TG_OP = 'DELETE'
    AND private.demo_reset_delete_allowed(OLD.society_id)
  THEN
    RETURN OLD;
  END IF;
  IF current_setting('homeish.case_evidence_cleanup', true) = 'on' THEN
    IF TG_TABLE_NAME = 'document_versions' AND EXISTS (
      SELECT 1
      FROM public.document_official_case_evidence evidence
      WHERE evidence.society_id = OLD.society_id
        AND evidence.version_id = OLD.id
    ) THEN
      RETURN OLD;
    END IF;
    IF TG_TABLE_NAME = 'documents'
      AND EXISTS (
        SELECT 1
        FROM public.document_folders folder
        WHERE folder.society_id = OLD.society_id
          AND folder.id = OLD.folder_id
          AND folder.audience = 'admin_only'
          AND folder.case_evidence_eligible
      )
      AND NOT EXISTS (
        SELECT 1
        FROM public.document_versions version
        WHERE version.society_id = OLD.society_id
          AND version.document_id = OLD.id
      )
    THEN
      RETURN OLD;
    END IF;
  END IF;
  RAISE EXCEPTION 'Document history is permanent outside approved case cleanup.'
    USING ERRCODE = '55000';
END;
$$;

CREATE OR REPLACE FUNCTION private.expense_vouchers_guard()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF TG_OP = 'DELETE'
    AND private.demo_reset_delete_allowed(OLD.society_id)
  THEN
    RETURN OLD;
  END IF;
  RAISE EXCEPTION 'Voucher numbers are permanent.' USING ERRCODE = '55000';
END;
$$;

CREATE OR REPLACE FUNCTION private.expense_statement_items_guard()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF TG_OP = 'DELETE'
    AND private.demo_reset_delete_allowed(OLD.society_id)
  THEN
    RETURN OLD;
  END IF;
  RAISE EXCEPTION 'Statement items are kept. Cancel an item instead.'
    USING ERRCODE = '55000';
END;
$$;

CREATE OR REPLACE FUNCTION private.expense_cash_counts_guard()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF TG_OP = 'DELETE'
    AND private.demo_reset_delete_allowed(OLD.society_id)
  THEN
    RETURN OLD;
  END IF;
  RAISE EXCEPTION 'Cash counts are permanent. Record a new count instead.'
    USING ERRCODE = '55000';
END;
$$;

CREATE OR REPLACE FUNCTION private.expense_report_record_guard()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF TG_OP = 'DELETE'
    AND private.demo_reset_delete_allowed(OLD.society_id)
  THEN
    RETURN OLD;
  END IF;
  RAISE EXCEPTION 'P41 report records are permanent.'
    USING ERRCODE = '55000';
END;
$$;

CREATE OR REPLACE FUNCTION private.unit_handover_no_delete()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF TG_OP = 'DELETE'
    AND private.demo_reset_delete_allowed(OLD.society_id)
  THEN
    RETURN OLD;
  END IF;
  RAISE EXCEPTION 'Unit handover records are permanent.'
    USING ERRCODE = '55000';
END;
$$;

CREATE OR REPLACE FUNCTION public.daily_job_societies()
RETURNS TABLE (id uuid)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF auth.role() IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'Daily job society discovery requires service role.'
      USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  SELECT society.id
  FROM public.societies AS society
  WHERE society.status IN ('trial', 'active')
    AND NOT society.is_demo
  ORDER BY society.id;
END;
$$;

REVOKE ALL ON FUNCTION public.daily_job_societies()
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.daily_job_societies()
  TO service_role;

CREATE OR REPLACE FUNCTION public.daily_job_health_summary()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  result jsonb;
BEGIN
  IF auth.uid() IS NOT NULL AND NOT private.is_developer() THEN
    RAISE EXCEPTION 'Developer access is required.'
      USING ERRCODE = '42501';
  END IF;

  WITH active_societies AS (
    SELECT society.id
    FROM public.societies AS society
    WHERE society.status IN ('trial', 'active')
      AND NOT society.is_demo
  ),
  required_jobs(job_name) AS (
    VALUES
      ('billing.late_fees'),
      ('billing.reminders'),
      ('billing.stale_payments'),
      ('visitor.expire'),
      ('service_request.auto_close')
  ),
  expected_runs AS (
    SELECT society.id AS society_id, job.job_name
    FROM active_societies AS society
    CROSS JOIN required_jobs AS job
  ),
  latest_runs AS (
    SELECT run.society_id, run.job_name, max(run.completed_at) AS completed_at
    FROM public.job_run_keys AS run
    JOIN active_societies AS society ON society.id = run.society_id
    WHERE run.completed_at IS NOT NULL
    GROUP BY run.society_id, run.job_name
  ),
  society_coverage AS (
    SELECT
      count(*)::integer AS expected_count,
      count(*) FILTER (
        WHERE run.completed_at >= now() - interval '36 hours'
      )::integer AS recent_count
    FROM expected_runs AS expected
    LEFT JOIN latest_runs AS run
      ON run.society_id = expected.society_id
      AND run.job_name = expected.job_name
  ),
  global_run AS (
    SELECT max(run.completed_at) AS completed_at
    FROM public.job_run_keys AS run
    WHERE run.job_name = 'housekeeping.retention'
  ),
  all_completed AS (
    SELECT run.completed_at
    FROM expected_runs AS expected
    JOIN latest_runs AS run
      ON run.society_id = expected.society_id
      AND run.job_name = expected.job_name
    UNION ALL
    SELECT completed_at FROM global_run
  ),
  summary AS (
    SELECT
      coverage.expected_count,
      coverage.recent_count,
      global_run.completed_at AS global_completed_at,
      (SELECT min(completed_at) FROM all_completed) AS last_completed_at
    FROM society_coverage AS coverage
    CROSS JOIN global_run
  )
  SELECT pg_catalog.jsonb_build_object(
    'lastDailyRunAt', summary.last_completed_at,
    'ageHours', CASE
      WHEN summary.last_completed_at IS NULL THEN NULL
      ELSE floor(extract(epoch FROM (now() - summary.last_completed_at)) / 3600)::integer
    END,
    'staleAfterHours', 36,
    'missingTaskCount',
      summary.expected_count - summary.recent_count
      + CASE
          WHEN summary.expected_count > 0
            AND summary.global_completed_at < now() - interval '36 hours'
          THEN 1
          WHEN summary.expected_count > 0
            AND summary.global_completed_at IS NULL
          THEN 1
          ELSE 0
        END,
    'isFresh',
      summary.expected_count = 0
      OR (
        summary.expected_count = summary.recent_count
        AND summary.global_completed_at >= now() - interval '36 hours'
      )
  )
  INTO result
  FROM summary;

  RETURN result;
END;
$$;

REVOKE ALL ON FUNCTION public.daily_job_health_summary()
  FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.daily_job_health_summary()
  TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.developer_usage_overview_get()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT private.is_developer() THEN
    RAISE EXCEPTION 'Developer access is required.' USING ERRCODE = '42501';
  END IF;
  RETURN COALESCE((
    SELECT jsonb_agg(
      jsonb_build_object(
        'societyId', usage.society_id,
        'societyName', society.name,
        'peopleJoined', usage.people_joined,
        'visitors30d', usage.visitors_30d,
        'requests30d', usage.requests_30d,
        'bills30d', usage.bills_30d,
        'notices30d', usage.notices_30d,
        'modulesOn', usage.modules_on
      ) ORDER BY society.name, usage.society_id
    )
    FROM (
      SELECT society.id AS society_id,
        (
          SELECT count(DISTINCT membership.user_id)::integer
          FROM public.memberships AS membership
          WHERE membership.society_id = society.id
            AND membership.status = 'active'
            AND membership.user_id IS NOT NULL
        ) AS people_joined,
        (
          SELECT count(*)::integer
          FROM public.visitor_entries AS entry
          WHERE entry.society_id = society.id
            AND entry.created_at >= now() - interval '30 days'
        ) AS visitors_30d,
        (
          SELECT count(*)::integer
          FROM public.service_requests AS request
          WHERE request.society_id = society.id
            AND request.created_at >= now() - interval '30 days'
        ) AS requests_30d,
        (
          SELECT count(*)::integer
          FROM public.billing_bills AS bill
          WHERE bill.society_id = society.id
            AND bill.created_at >= now() - interval '30 days'
        ) AS bills_30d,
        (
          SELECT count(*)::integer
          FROM public.notices AS notice
          WHERE notice.society_id = society.id
            AND notice.created_at >= now() - interval '30 days'
        ) AS notices_30d,
        (
          SELECT count(*)::integer
          FROM public.module_configs AS config
          WHERE config.society_id = society.id
            AND config.enabled
            AND config.module_key <> 'core'
        ) AS modules_on
      FROM public.societies AS society
      WHERE NOT society.is_demo
    ) AS usage
    JOIN public.societies AS society ON society.id = usage.society_id
  ), '[]'::jsonb);
END;
$$;

REVOKE ALL ON FUNCTION public.developer_usage_overview_get()
  FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION public.developer_usage_overview_get()
  TO authenticated;
