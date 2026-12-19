-- P75A: one repair with immutable report links and an independent request lifecycle.
CREATE TABLE public.request_repairs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  society_id uuid NOT NULL REFERENCES public.societies (id) ON DELETE RESTRICT,
  primary_request_id uuid NOT NULL,
  responsibility text NOT NULL,
  state text NOT NULL DEFAULT 'diagnosis',
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  current_estimate_revision integer NOT NULL DEFAULT 0 CHECK (current_estimate_revision >= 0),
  parent_repair_id uuid,
  warranty_terms text,
  warranty_end_date date,
  outcome text,
  ended_reason text,
  ended_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid REFERENCES public.profiles (id) ON DELETE RESTRICT,
  client_request_id uuid NOT NULL,
  CONSTRAINT request_repairs_primary_request_fkey
    FOREIGN KEY (society_id, primary_request_id)
    REFERENCES public.service_requests (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT request_repairs_parent_fkey
    FOREIGN KEY (society_id, parent_repair_id)
    REFERENCES public.request_repairs (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT request_repairs_society_id_id_key UNIQUE (society_id, id),
  CONSTRAINT request_repairs_retry_key
    UNIQUE (society_id, created_by, client_request_id),
  CONSTRAINT request_repairs_responsibility_check
    CHECK (responsibility IN ('private', 'society', 'contract', 'disputed')),
  CONSTRAINT request_repairs_state_check
    CHECK (state IN (
      'diagnosis', 'planning', 'awaiting_acceptance', 'active',
      'awaiting_check', 'unverified', 'closed', 'cancelled'
    )),
  CONSTRAINT request_repairs_warranty_check CHECK (
    (warranty_terms IS NULL AND warranty_end_date IS NULL)
    OR (
      warranty_terms IS NOT NULL
      AND char_length(btrim(warranty_terms)) BETWEEN 1 AND 1000
      AND warranty_end_date IS NOT NULL
    )
  ),
  CONSTRAINT request_repairs_end_check CHECK (
    (
      state IN ('closed', 'cancelled', 'unverified')
      AND outcome IS NOT NULL
      AND outcome IN ('closed', 'cancelled_unverified', 'cancelled')
      AND ended_reason IS NOT NULL
      AND char_length(btrim(ended_reason)) BETWEEN 2 AND 1000
      AND ended_at IS NOT NULL
    )
    OR (
      state NOT IN ('closed', 'cancelled', 'unverified')
      AND outcome IS NULL
      AND ended_reason IS NULL
      AND ended_at IS NULL
    )
  )
);

CREATE INDEX request_repairs_society_state_idx
  ON public.request_repairs (society_id, state, updated_at DESC);
CREATE INDEX request_repairs_primary_request_idx
  ON public.request_repairs (society_id, primary_request_id);
CREATE INDEX request_repairs_parent_idx
  ON public.request_repairs (society_id, parent_repair_id)
  WHERE parent_repair_id IS NOT NULL;

CREATE TABLE public.repair_report_links (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  society_id uuid NOT NULL REFERENCES public.societies (id) ON DELETE RESTRICT,
  repair_id uuid NOT NULL,
  request_id uuid NOT NULL,
  audience text NOT NULL CHECK (audience IN ('private', 'common')),
  linked_at timestamptz NOT NULL DEFAULT now(),
  linked_by uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  unlinked_at timestamptz,
  unlinked_by uuid REFERENCES public.profiles (id) ON DELETE RESTRICT,
  unlink_reason text,
  client_request_id uuid NOT NULL,
  CONSTRAINT repair_report_links_repair_fkey
    FOREIGN KEY (society_id, repair_id)
    REFERENCES public.request_repairs (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT repair_report_links_request_fkey
    FOREIGN KEY (society_id, request_id)
    REFERENCES public.service_requests (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT repair_report_links_society_id_id_key
    UNIQUE (society_id, id),
  CONSTRAINT repair_report_links_retry_key
    UNIQUE (society_id, linked_by, client_request_id),
  CONSTRAINT repair_report_links_unlink_check CHECK (
    (
      unlinked_at IS NULL
      AND unlinked_by IS NULL
      AND unlink_reason IS NULL
    )
    OR (
      unlinked_at IS NOT NULL
      AND unlinked_by IS NOT NULL
      AND char_length(btrim(unlink_reason)) BETWEEN 2 AND 500
    )
  )
);

CREATE UNIQUE INDEX repair_report_links_active_request_key
  ON public.repair_report_links (society_id, request_id)
  WHERE unlinked_at IS NULL;
CREATE INDEX repair_report_links_repair_idx
  ON public.repair_report_links (society_id, repair_id, linked_at);
CREATE UNIQUE INDEX repair_report_links_private_primary_key
  ON public.repair_report_links (society_id, repair_id)
  WHERE audience = 'private' AND unlinked_at IS NULL;

CREATE TABLE public.repair_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  society_id uuid NOT NULL REFERENCES public.societies (id) ON DELETE RESTRICT,
  repair_id uuid NOT NULL,
  request_id uuid,
  event_type text NOT NULL,
  actor_id uuid REFERENCES public.profiles (id) ON DELETE RESTRICT,
  effective_revision integer NOT NULL CHECK (effective_revision > 0),
  note text,
  data jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  client_request_id uuid,
  CONSTRAINT repair_events_repair_fkey
    FOREIGN KEY (society_id, repair_id)
    REFERENCES public.request_repairs (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT repair_events_request_fkey
    FOREIGN KEY (society_id, request_id)
    REFERENCES public.service_requests (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT repair_events_type_check CHECK (event_type IN (
    'triaged', 'report_linked', 'report_unlinked', 'participant_invited',
    'family_permission_changed', 'estimate_created', 'estimate_answered',
    'stages_planned', 'visit_proposed',     'visit_confirmed', 'visit_cancelled', 'visit_pass_linked',
    'stage_submitted', 'stage_checked', 'stock_linked', 'stock_adjusted',
    'contact_attempted', 'reminder_sent', 'ended_unverified',
    'warranty_followup_created', 'warranty_followup_closed', 'source_linked'
  )),
  CONSTRAINT repair_events_note_check
    CHECK (note IS NULL OR char_length(btrim(note)) BETWEEN 1 AND 1000),
  CONSTRAINT repair_events_data_check
    CHECK (pg_catalog.jsonb_typeof(data) = 'object'),
  CONSTRAINT repair_events_client_key
    UNIQUE (society_id, actor_id, client_request_id),
  CONSTRAINT repair_events_society_id_id_key
    UNIQUE (society_id, id)
);

CREATE INDEX repair_events_repair_idx
  ON public.repair_events (society_id, repair_id, created_at, id);
CREATE INDEX repair_events_request_idx
  ON public.repair_events (society_id, request_id)
  WHERE request_id IS NOT NULL;

CREATE TRIGGER request_repairs_set_updated_at
  BEFORE UPDATE ON public.request_repairs
  FOR EACH ROW EXECUTE FUNCTION private.set_updated_at_and_actor();

ALTER TABLE public.request_repairs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.repair_report_links ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.repair_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.request_repairs, public.repair_report_links, public.repair_events
  FROM PUBLIC, anon, authenticated, service_role;
CREATE POLICY request_repairs_no_direct_access
  ON public.request_repairs FOR ALL TO authenticated USING (false) WITH CHECK (false);
CREATE POLICY repair_report_links_no_direct_access
  ON public.repair_report_links FOR ALL TO authenticated USING (false) WITH CHECK (false);
CREATE POLICY repair_events_no_direct_access
  ON public.repair_events FOR ALL TO authenticated USING (false) WITH CHECK (false);
