-- Store neutral Away action evidence without trip details in gate reports.

CREATE TABLE public.away_actions (
  id uuid PRIMARY KEY DEFAULT extensions.gen_random_uuid(),
  society_id uuid NOT NULL,
  schedule_id uuid NOT NULL,
  unit_id uuid NOT NULL,
  action text NOT NULL CHECK (action IN (
    'scheduled', 'started', 'returned', 'cancelled', 'turnover'
  )),
  actor_id uuid REFERENCES public.profiles (id) ON DELETE RESTRICT,
  occurred_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  request_id text NOT NULL CHECK (char_length(request_id) BETWEEN 1 AND 128),
  CONSTRAINT away_action_schedule_fkey
    FOREIGN KEY (society_id, schedule_id)
    REFERENCES public.away_schedules (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT away_action_unit_fkey
    FOREIGN KEY (society_id, unit_id)
    REFERENCES public.units (society_id, id) ON DELETE RESTRICT
);
CREATE INDEX away_action_schedule_idx
  ON public.away_actions (society_id, schedule_id, occurred_at DESC);
CREATE INDEX away_action_unit_idx
  ON public.away_actions (society_id, unit_id, occurred_at DESC);
CREATE INDEX away_action_actor_idx
  ON public.away_actions (actor_id);

ALTER TABLE public.away_actions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.away_actions
  FROM PUBLIC, anon, authenticated, service_role;
CREATE POLICY away_action_private
  ON public.away_actions FOR ALL TO authenticated USING (false) WITH CHECK (false);
CREATE TRIGGER away_action_no_change
  BEFORE UPDATE OR DELETE ON public.away_actions
  FOR EACH ROW EXECUTE FUNCTION private.reject_append_only_mutation();

CREATE FUNCTION private.away_schedule_action_record()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO public.away_actions (
      society_id, schedule_id, unit_id, action, actor_id, request_id
    ) VALUES (
      NEW.society_id, NEW.id, NEW.unit_id, 'scheduled',
      NEW.created_by, NEW.request_id
    );
  ELSIF OLD.status IS DISTINCT FROM NEW.status
    AND NEW.status IN ('cancelled', 'ended')
  THEN
    INSERT INTO public.away_actions (
      society_id, schedule_id, unit_id, action, actor_id, request_id
    ) VALUES (
      NEW.society_id, NEW.id, NEW.unit_id,
      CASE WHEN NEW.status = 'cancelled' THEN 'cancelled' ELSE 'returned' END,
      COALESCE(NEW.cancelled_by, NEW.created_by),
      NEW.request_id
    );
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION private.away_schedule_action_record()
  FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER away_schedule_action
  AFTER INSERT OR UPDATE OF status ON public.away_schedules
  FOR EACH ROW EXECUTE FUNCTION private.away_schedule_action_record();
