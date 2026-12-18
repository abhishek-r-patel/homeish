-- Add gate parcel custody records without changing legacy Delivery rows.
CREATE TABLE public.delivery_desks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  society_id uuid NOT NULL REFERENCES public.societies (id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid REFERENCES public.profiles (id) ON DELETE RESTRICT,
  name text NOT NULL,
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  archived_at timestamptz,
  CONSTRAINT delivery_desks_name_check
    CHECK (char_length(btrim(name)) BETWEEN 1 AND 60),
  CONSTRAINT delivery_desks_society_id_id_key UNIQUE (society_id, id)
);
CREATE UNIQUE INDEX delivery_desks_active_name_idx
  ON public.delivery_desks (society_id, lower(btrim(name)))
  WHERE archived_at IS NULL;

CREATE TABLE public.delivery_shelves (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  society_id uuid NOT NULL REFERENCES public.societies (id) ON DELETE RESTRICT,
  desk_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid REFERENCES public.profiles (id) ON DELETE RESTRICT,
  name text NOT NULL,
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  archived_at timestamptz,
  CONSTRAINT delivery_shelves_name_check
    CHECK (char_length(btrim(name)) BETWEEN 1 AND 60),
  CONSTRAINT delivery_shelves_society_id_id_key UNIQUE (society_id, id),
  CONSTRAINT delivery_shelves_desk_same_society_fkey
    FOREIGN KEY (society_id, desk_id)
    REFERENCES public.delivery_desks (society_id, id) ON DELETE RESTRICT
);
CREATE UNIQUE INDEX delivery_shelves_active_name_idx
  ON public.delivery_shelves (society_id, desk_id, lower(btrim(name)))
  WHERE archived_at IS NULL;

ALTER TABLE public.delivery_entries
  ADD COLUMN custody_format_version smallint,
  ADD COLUMN physical_reference text,
  ADD COLUMN current_desk_id uuid,
  ADD COLUMN current_shelf_id uuid,
  ADD COLUMN receiving_guard_id uuid,
  ADD COLUMN received_condition text,
  ADD COLUMN refusal_reason text,
  ADD COLUMN custody_version integer NOT NULL DEFAULT 0,
  ADD COLUMN collected_choice text,
  ADD COLUMN collector_name text,
  ADD COLUMN helper_window_ends_at timestamptz;

ALTER TABLE public.delivery_entries
  ADD CONSTRAINT delivery_entries_physical_reference_check
    CHECK (
      physical_reference IS NULL
      OR char_length(btrim(physical_reference)) BETWEEN 3 AND 24
    ),
  ADD CONSTRAINT delivery_entries_refusal_reason_check
    CHECK (
      refusal_reason IS NULL
      OR char_length(btrim(refusal_reason)) BETWEEN 1 AND 500
    ),
  ADD CONSTRAINT delivery_entries_custody_version_check
    CHECK (custody_version >= 0),
  ADD CONSTRAINT delivery_entries_physical_desk_fkey
    FOREIGN KEY (society_id, current_desk_id)
    REFERENCES public.delivery_desks (society_id, id) ON DELETE RESTRICT,
  ADD CONSTRAINT delivery_entries_physical_shelf_fkey
    FOREIGN KEY (society_id, current_shelf_id)
    REFERENCES public.delivery_shelves (society_id, id) ON DELETE RESTRICT,
  ADD CONSTRAINT delivery_entries_receiving_guard_fkey
    FOREIGN KEY (society_id, receiving_guard_id)
    REFERENCES public.guard_roster (society_id, id) ON DELETE RESTRICT;

CREATE UNIQUE INDEX delivery_entries_reference_society_idx
  ON public.delivery_entries (society_id, physical_reference)
  WHERE physical_reference IS NOT NULL;
CREATE INDEX delivery_entries_stock_idx
  ON public.delivery_entries (society_id, current_desk_id, received_at)
  WHERE custody_format_version = 1
    AND status = 'left_at_gate';

CREATE TABLE public.delivery_household_members (
  society_id uuid NOT NULL,
  entry_id uuid NOT NULL,
  occupant_id uuid NOT NULL,
  membership_id uuid NOT NULL,
  user_id uuid NOT NULL,
  snapshot_at timestamptz NOT NULL DEFAULT now(),
  eligible boolean NOT NULL DEFAULT true,
  revoked_at timestamptz,
  PRIMARY KEY (entry_id, occupant_id),
  CONSTRAINT delivery_household_entry_fkey
    FOREIGN KEY (society_id, entry_id)
    REFERENCES public.delivery_entries (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT delivery_household_occupant_fkey
    FOREIGN KEY (society_id, occupant_id)
    REFERENCES public.unit_occupants (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT delivery_household_membership_fkey
    FOREIGN KEY (membership_id)
    REFERENCES public.memberships (id) ON DELETE RESTRICT,
  CONSTRAINT delivery_household_user_fkey
    FOREIGN KEY (society_id, user_id)
    REFERENCES public.memberships (society_id, user_id) ON DELETE RESTRICT,
  CONSTRAINT delivery_household_revoked_check
    CHECK ((eligible AND revoked_at IS NULL) OR (NOT eligible AND revoked_at IS NOT NULL))
);
CREATE INDEX delivery_household_user_idx
  ON public.delivery_household_members (society_id, user_id, eligible)
  WHERE eligible;

CREATE TABLE public.delivery_pickups (
  entry_id uuid PRIMARY KEY,
  society_id uuid NOT NULL,
  pickup_number text NOT NULL,
  generation integer NOT NULL DEFAULT 1 CHECK (generation > 0),
  helper_ends_at timestamptz,
  failure_count integer NOT NULL DEFAULT 0 CHECK (failure_count BETWEEN 0 AND 3),
  locked_at timestamptz,
  generated_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT delivery_pickups_number_check
    CHECK (pickup_number ~ '^[0-9]{6}$'),
  CONSTRAINT delivery_pickups_entry_fkey
    FOREIGN KEY (society_id, entry_id)
    REFERENCES public.delivery_entries (society_id, id) ON DELETE RESTRICT
);
CREATE UNIQUE INDEX delivery_pickups_current_number_idx
  ON public.delivery_pickups (society_id, pickup_number);
CREATE INDEX delivery_pickups_expiry_idx
  ON public.delivery_pickups (helper_ends_at)
  WHERE helper_ends_at IS NOT NULL;

CREATE TABLE public.delivery_pickup_number_history (
  society_id uuid NOT NULL,
  entry_id uuid NOT NULL,
  pickup_number text NOT NULL CHECK (pickup_number ~ '^[0-9]{6}$'),
  generation integer NOT NULL CHECK (generation > 0),
  retired_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (entry_id, generation),
  CONSTRAINT delivery_number_history_entry_fkey
    FOREIGN KEY (society_id, entry_id)
    REFERENCES public.delivery_entries (society_id, id) ON DELETE RESTRICT
);

CREATE TABLE public.delivery_pickup_checks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  society_id uuid NOT NULL,
  entry_id uuid NOT NULL,
  guard_id uuid NOT NULL,
  session_digest text NOT NULL,
  entry_version integer NOT NULL,
  generation integer NOT NULL,
  desk_id uuid NOT NULL,
  handle_digest text NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL,
  consumed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT delivery_pickup_checks_entry_fkey
    FOREIGN KEY (society_id, entry_id)
    REFERENCES public.delivery_entries (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT delivery_pickup_checks_guard_fkey
    FOREIGN KEY (society_id, guard_id)
    REFERENCES public.guard_roster (society_id, id) ON DELETE RESTRICT
);
CREATE INDEX delivery_pickup_checks_expiry_idx
  ON public.delivery_pickup_checks (expires_at)
  WHERE consumed_at IS NULL;

CREATE TABLE public.delivery_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  society_id uuid NOT NULL,
  entry_id uuid NOT NULL,
  action text NOT NULL,
  actor_id uuid REFERENCES public.profiles (id) ON DELETE RESTRICT,
  guard_id uuid,
  before_location jsonb,
  after_location jsonb,
  entry_version integer NOT NULL,
  client_request_id uuid,
  result_reference text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT delivery_events_action_check
    CHECK (char_length(btrim(action)) BETWEEN 1 AND 80),
  CONSTRAINT delivery_events_result_reference_check
    CHECK (char_length(result_reference) BETWEEN 1 AND 128),
  CONSTRAINT delivery_events_entry_fkey
    FOREIGN KEY (society_id, entry_id)
    REFERENCES public.delivery_entries (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT delivery_events_guard_fkey
    FOREIGN KEY (society_id, guard_id)
    REFERENCES public.guard_roster (society_id, id) ON DELETE RESTRICT
);
CREATE INDEX delivery_events_entry_time_idx
  ON public.delivery_events (entry_id, created_at DESC);
CREATE UNIQUE INDEX delivery_events_terminal_idx
  ON public.delivery_events (entry_id, action)
  WHERE action IN ('collected', 'returned', 'disposed', 'refused', 'lost');
CREATE UNIQUE INDEX delivery_events_request_idx
  ON public.delivery_events (entry_id, client_request_id)
  WHERE client_request_id IS NOT NULL;

CREATE TABLE public.delivery_cases (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  society_id uuid NOT NULL REFERENCES public.societies (id) ON DELETE RESTRICT,
  entry_id uuid,
  kind text NOT NULL,
  state text NOT NULL DEFAULT 'open',
  assigned_admin_id uuid,
  summary text,
  findings text,
  outcome text,
  return_reference text,
  contact_attempts jsonb NOT NULL DEFAULT '[]'::jsonb,
  version integer NOT NULL DEFAULT 1,
  opened_at timestamptz NOT NULL DEFAULT now(),
  resolved_at timestamptz,
  CONSTRAINT delivery_cases_society_id_id_key UNIQUE (society_id, id),
  CONSTRAINT delivery_cases_kind_check CHECK (kind IN (
    'damage', 'return', 'disposal', 'issue', 'loss', 'count_missing', 'count_extra'
  )),
  CONSTRAINT delivery_cases_state_check
    CHECK (state IN ('open', 'investigating', 'resolved')),
  CONSTRAINT delivery_cases_entry_fkey
    FOREIGN KEY (society_id, entry_id)
    REFERENCES public.delivery_entries (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT delivery_cases_admin_fkey
    FOREIGN KEY (society_id, assigned_admin_id)
    REFERENCES public.memberships (society_id, user_id) ON DELETE RESTRICT
);
CREATE INDEX delivery_cases_open_idx
  ON public.delivery_cases (society_id, assigned_admin_id, opened_at)
  WHERE state <> 'resolved';

CREATE TABLE public.delivery_damage_files (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  society_id uuid NOT NULL REFERENCES public.societies (id) ON DELETE RESTRICT,
  entry_id uuid NOT NULL,
  case_id uuid,
  object_path text NOT NULL,
  content_type text NOT NULL,
  size_bytes integer NOT NULL,
  created_by uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz,
  removed_at timestamptz,
  removal_claim uuid,
  CONSTRAINT delivery_damage_files_size_check
    CHECK (size_bytes BETWEEN 1 AND 5242880),
  CONSTRAINT delivery_damage_files_type_check
    CHECK (content_type IN ('image/jpeg', 'image/png')),
  CONSTRAINT delivery_damage_files_entry_fkey
    FOREIGN KEY (society_id, entry_id)
    REFERENCES public.delivery_entries (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT delivery_damage_files_case_fkey
    FOREIGN KEY (society_id, case_id)
    REFERENCES public.delivery_cases (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT delivery_damage_files_path_check
    CHECK (object_path ~ ('^' || society_id::text || '/damage/' || entry_id::text || '/'))
);
CREATE UNIQUE INDEX delivery_damage_files_object_idx
  ON public.delivery_damage_files (society_id, object_path);

CREATE TABLE public.delivery_custody_cutovers (
  society_id uuid PRIMARY KEY REFERENCES public.societies (id) ON DELETE RESTRICT,
  cutover_at timestamptz NOT NULL DEFAULT now(),
  activated_by uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  version smallint NOT NULL DEFAULT 1 CHECK (version = 1)
);

ALTER TABLE public.delivery_desks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.delivery_shelves ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.delivery_household_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.delivery_pickups ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.delivery_pickup_number_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.delivery_pickup_checks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.delivery_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.delivery_cases ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.delivery_damage_files ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.delivery_custody_cutovers ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE table_name text;
BEGIN
  FOREACH table_name IN ARRAY ARRAY[
    'delivery_desks', 'delivery_shelves', 'delivery_household_members',
    'delivery_pickups', 'delivery_pickup_number_history', 'delivery_pickup_checks', 'delivery_events',
    'delivery_cases', 'delivery_damage_files', 'delivery_custody_cutovers'
  ]
  LOOP
    EXECUTE format(
      'REVOKE ALL ON TABLE public.%I FROM PUBLIC, anon, authenticated, service_role',
      table_name
    );
    EXECUTE format(
      'GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.%I TO service_role',
      table_name
    );
  END LOOP;
END;
$$;

CREATE TRIGGER delivery_desks_set_updated_at
  BEFORE UPDATE ON public.delivery_desks
  FOR EACH ROW EXECUTE FUNCTION private.set_updated_at_and_actor();
CREATE TRIGGER delivery_shelves_set_updated_at
  BEFORE UPDATE ON public.delivery_shelves
  FOR EACH ROW EXECUTE FUNCTION private.set_updated_at_and_actor();
