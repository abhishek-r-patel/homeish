-- Add event-linked or standalone voluntary-fund campaigns with frozen audience terms.

CREATE TABLE public.event_campaigns (
  id uuid PRIMARY KEY DEFAULT extensions.gen_random_uuid(),
  society_id uuid NOT NULL REFERENCES public.societies (id) ON DELETE RESTRICT,
  event_id uuid,
  title text NOT NULL
    CHECK (title = btrim(title) AND char_length(title) BETWEEN 1 AND 150),
  purpose text NOT NULL
    CHECK (purpose = btrim(purpose) AND char_length(purpose) BETWEEN 3 AND 2000),
  audience_scope text NOT NULL
    CHECK (audience_scope IN ('event', 'all', 'blocks')),
  target_paise bigint CHECK (target_paise BETWEEN 1 AND 9007199254740991),
  budget_paise bigint NOT NULL
    CHECK (budget_paise BETWEEN 0 AND 9007199254740991),
  restricted_terms text NOT NULL
    CHECK (
      restricted_terms = btrim(restricted_terms)
      AND char_length(restricted_terms) BETWEEN 3 AND 2000
    ),
  venue_label text
    CHECK (
      venue_label IS NULL
      OR (venue_label = btrim(venue_label) AND char_length(venue_label) <= 200)
    ),
  status text NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft', 'published', 'closed', 'cancelled')),
  published_at timestamptz,
  closed_at timestamptz,
  version integer NOT NULL DEFAULT 1 CHECK (version > 0),
  client_request_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  created_by uuid NOT NULL REFERENCES public.profiles (id) ON DELETE RESTRICT,
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_by uuid REFERENCES public.profiles (id) ON DELETE RESTRICT,
  CONSTRAINT event_campaigns_event_fkey
    FOREIGN KEY (society_id, event_id)
    REFERENCES public.events (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT event_campaigns_event_audience_check CHECK (
    audience_scope <> 'event' OR event_id IS NOT NULL
  ),
  CONSTRAINT event_campaigns_state_check CHECK (
    (status = 'draft' AND published_at IS NULL AND closed_at IS NULL)
    OR (status = 'published' AND published_at IS NOT NULL AND closed_at IS NULL)
    OR (status IN ('closed', 'cancelled') AND published_at IS NOT NULL AND closed_at IS NOT NULL)
  ),
  UNIQUE (society_id, id),
  UNIQUE (society_id, created_by, client_request_id)
);

CREATE INDEX event_campaigns_society_status_idx
  ON public.event_campaigns (society_id, status, created_at DESC);
CREATE INDEX event_campaigns_event_idx
  ON public.event_campaigns (society_id, event_id);
CREATE INDEX event_campaigns_created_by_idx
  ON public.event_campaigns (created_by);
CREATE INDEX event_campaigns_updated_by_idx
  ON public.event_campaigns (updated_by);

CREATE TABLE public.event_campaign_audience_blocks (
  society_id uuid NOT NULL,
  campaign_id uuid NOT NULL,
  block_id uuid NOT NULL,
  CONSTRAINT event_campaign_audience_blocks_campaign_fkey
    FOREIGN KEY (society_id, campaign_id)
    REFERENCES public.event_campaigns (society_id, id) ON DELETE RESTRICT,
  CONSTRAINT event_campaign_audience_blocks_block_fkey
    FOREIGN KEY (society_id, block_id)
    REFERENCES public.blocks (society_id, id) ON DELETE RESTRICT,
  PRIMARY KEY (society_id, campaign_id, block_id)
);

CREATE INDEX event_campaign_audience_blocks_block_idx
  ON public.event_campaign_audience_blocks (society_id, block_id);

ALTER TABLE public.event_campaigns ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.event_campaign_audience_blocks ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE
  public.event_campaigns,
  public.event_campaign_audience_blocks
FROM PUBLIC, anon, authenticated, service_role;
CREATE POLICY event_campaigns_no_direct_access
  ON public.event_campaigns FOR ALL TO authenticated
  USING (false) WITH CHECK (false);
CREATE POLICY event_campaign_audience_blocks_no_direct_access
  ON public.event_campaign_audience_blocks FOR ALL TO authenticated
  USING (false) WITH CHECK (false);
CREATE TRIGGER event_campaigns_set_updated_at
  BEFORE UPDATE ON public.event_campaigns
  FOR EACH ROW EXECUTE FUNCTION private.set_updated_at_and_actor();
CREATE TRIGGER event_campaigns_no_delete
  BEFORE DELETE ON public.event_campaigns
  FOR EACH ROW EXECUTE FUNCTION private.reject_append_only_mutation();

CREATE FUNCTION private.event_campaign_visible(
  p_society_id uuid,
  p_campaign_id uuid
) RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  campaign public.event_campaigns;
BEGIN
  SELECT * INTO campaign
  FROM public.event_campaigns
  WHERE society_id = p_society_id AND id = p_campaign_id;
  IF NOT FOUND OR campaign.status = 'draft' THEN
    RETURN false;
  END IF;
  IF private.has_role(p_society_id, ARRAY['admin', 'committee']::text[]) THEN
    RETURN true;
  END IF;
  IF NOT private.has_role(p_society_id, ARRAY['resident']::text[]) THEN
    RETURN false;
  END IF;
  IF campaign.audience_scope = 'all' THEN
    RETURN true;
  END IF;
  IF campaign.audience_scope = 'event' THEN
    RETURN EXISTS (
      SELECT 1
      FROM private.event_audience_units(p_society_id, campaign.event_id) AS audience
      JOIN public.unit_occupants AS occupant
        ON occupant.society_id = p_society_id
        AND occupant.unit_id = audience.unit_id
      JOIN public.memberships AS membership
        ON membership.society_id = occupant.society_id
        AND membership.id = occupant.membership_id
      WHERE occupant.status = 'active'
        AND membership.status = 'active'
        AND membership.user_id = auth.uid()
    );
  END IF;
  RETURN EXISTS (
    SELECT 1
    FROM public.event_campaign_audience_blocks AS chosen
    JOIN public.units AS unit
      ON unit.society_id = chosen.society_id
      AND unit.block_id = chosen.block_id
    JOIN public.unit_occupants AS occupant
      ON occupant.society_id = unit.society_id
      AND occupant.unit_id = unit.id
    JOIN public.memberships AS membership
      ON membership.society_id = occupant.society_id
      AND membership.id = occupant.membership_id
    WHERE chosen.society_id = p_society_id
      AND chosen.campaign_id = p_campaign_id
      AND occupant.status = 'active'
      AND membership.status = 'active'
      AND membership.user_id = auth.uid()
  );
END;
$$;
REVOKE ALL ON FUNCTION private.event_campaign_visible(uuid, uuid)
  FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION public.event_campaign_save(
  p_society_id uuid,
  p_campaign_id uuid,
  p_event_id uuid,
  p_title text,
  p_purpose text,
  p_audience_scope text,
  p_block_ids uuid[],
  p_target_paise bigint,
  p_budget_paise bigint,
  p_restricted_terms text,
  p_venue_label text,
  p_expected_version integer,
  p_client_request_id uuid,
  p_request_id text
) RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  campaign public.event_campaigns;
  result_id uuid;
  block_id uuid;
  replayed boolean := false;
BEGIN
  PERFORM private.event_write_begin(
    p_society_id, ARRAY['admin']::text[], p_request_id
  );
  IF p_campaign_id IS NULL AND p_expected_version IS NOT NULL
    OR p_campaign_id IS NOT NULL AND p_expected_version IS NULL
  THEN
    RAISE EXCEPTION 'Refresh the campaign before editing.' USING ERRCODE = '22023';
  END IF;
  IF p_event_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.events
    WHERE society_id = p_society_id AND id = p_event_id
      AND status <> 'cancelled'
  ) THEN
    RAISE EXCEPTION 'Choose an available event.' USING ERRCODE = '22023';
  END IF;
  IF p_audience_scope = 'blocks'
    AND (COALESCE(cardinality(p_block_ids), 0) < 1
      OR cardinality(p_block_ids) > 500)
  THEN
    RAISE EXCEPTION 'Choose 1 to 500 active blocks.' USING ERRCODE = '22023';
  END IF;
  IF COALESCE(cardinality(p_block_ids), 0) > 0 AND EXISTS (
    SELECT 1
    FROM unnest(COALESCE(p_block_ids, ARRAY[]::uuid[])) AS chosen(block_id)
    LEFT JOIN public.blocks AS block
      ON block.society_id = p_society_id
      AND block.id = chosen.block_id
      AND block.active
    WHERE block.id IS NULL
  ) THEN
    RAISE EXCEPTION 'Every selected block must be active.' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO campaign
  FROM public.event_campaigns
  WHERE society_id = p_society_id AND id = p_campaign_id
  FOR UPDATE;
  IF p_campaign_id IS NOT NULL THEN
    IF NOT FOUND OR campaign.version IS DISTINCT FROM p_expected_version
      OR campaign.status <> 'draft'
    THEN
      RAISE EXCEPTION 'Campaign changed or is no longer a draft.'
        USING ERRCODE = '40001';
    END IF;
  END IF;
  IF p_campaign_id IS NULL THEN
    INSERT INTO public.event_campaigns (
      society_id, event_id, title, purpose, audience_scope, target_paise,
      budget_paise, restricted_terms, venue_label, client_request_id,
      created_by, updated_by
    ) VALUES (
      p_society_id, p_event_id, btrim(p_title), btrim(p_purpose),
      p_audience_scope, p_target_paise, COALESCE(p_budget_paise, 0),
      btrim(p_restricted_terms), NULLIF(btrim(p_venue_label), ''),
      p_client_request_id, auth.uid(), auth.uid()
    )
    ON CONFLICT (society_id, created_by, client_request_id) DO NOTHING
    RETURNING id INTO result_id;
    IF result_id IS NULL THEN
      SELECT id INTO result_id
      FROM public.event_campaigns
      WHERE society_id = p_society_id
        AND created_by = auth.uid()
        AND client_request_id = p_client_request_id;
      replayed := true;
    END IF;
  ELSE
    UPDATE public.event_campaigns
    SET
      event_id = p_event_id,
      title = btrim(p_title),
      purpose = btrim(p_purpose),
      audience_scope = p_audience_scope,
      target_paise = p_target_paise,
      budget_paise = COALESCE(p_budget_paise, 0),
      restricted_terms = btrim(p_restricted_terms),
      venue_label = NULLIF(btrim(p_venue_label), ''),
      version = version + 1,
      updated_at = clock_timestamp(),
      updated_by = auth.uid()
    WHERE society_id = p_society_id AND id = p_campaign_id
    RETURNING id INTO result_id;
  END IF;
  IF replayed THEN
    RETURN result_id;
  END IF;
  DELETE FROM public.event_campaign_audience_blocks
  WHERE society_id = p_society_id AND campaign_id = result_id;
  IF p_audience_scope = 'blocks' THEN
    FOREACH block_id IN ARRAY p_block_ids
    LOOP
      INSERT INTO public.event_campaign_audience_blocks (
        society_id, campaign_id, block_id
      ) VALUES (p_society_id, result_id, block_id);
    END LOOP;
  END IF;
  INSERT INTO public.audit_logs (
    society_id, actor_id, actor_role, action, entity_type, entity_id,
    "after", request_id
  ) VALUES (
    p_society_id, auth.uid(), 'admin', 'event.campaign.save',
    'event_campaign', result_id::text,
    jsonb_build_object(
      'event_id', p_event_id,
      'audience_scope', p_audience_scope,
      'target_paise', p_target_paise,
      'budget_paise', p_budget_paise
    ),
    p_request_id
  );
  RETURN result_id;
END;
$$;
REVOKE ALL ON FUNCTION public.event_campaign_save(
  uuid, uuid, uuid, text, text, text, uuid[], bigint, bigint, text,
  text, integer, uuid, text
) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.event_campaign_save(
  uuid, uuid, uuid, text, text, text, uuid[], bigint, bigint, text,
  text, integer, uuid, text
) TO authenticated;

CREATE FUNCTION public.event_campaign_publish(
  p_society_id uuid,
  p_campaign_id uuid,
  p_expected_version integer,
  p_request_id text
) RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  campaign public.event_campaigns;
  next_version integer;
BEGIN
  PERFORM private.event_write_begin(
    p_society_id, ARRAY['admin']::text[], p_request_id
  );
  SELECT * INTO campaign
  FROM public.event_campaigns
  WHERE society_id = p_society_id AND id = p_campaign_id
  FOR UPDATE;
  IF NOT FOUND OR campaign.status <> 'draft'
    OR campaign.version IS DISTINCT FROM p_expected_version
  THEN
    RAISE EXCEPTION 'Campaign changed. Refresh and retry.' USING ERRCODE = '40001';
  END IF;
  IF campaign.event_id IS NOT NULL AND NOT EXISTS (
    SELECT 1
    FROM public.events
    WHERE society_id = p_society_id
      AND id = campaign.event_id
      AND status = 'published'
  ) THEN
    RAISE EXCEPTION 'Publish the event before this campaign.' USING ERRCODE = '22023';
  END IF;
  next_version := campaign.version + 1;
  UPDATE public.event_campaigns
  SET
    status = 'published',
    published_at = clock_timestamp(),
    version = next_version,
    updated_at = clock_timestamp(),
    updated_by = auth.uid()
  WHERE society_id = p_society_id AND id = p_campaign_id;
  INSERT INTO public.audit_logs (
    society_id, actor_id, actor_role, action, entity_type, entity_id,
    "after", request_id
  ) VALUES (
    p_society_id, auth.uid(), 'admin', 'event.campaign.publish',
    'event_campaign', p_campaign_id::text,
    jsonb_build_object('version', next_version), p_request_id
  );
  RETURN next_version;
END;
$$;
REVOKE ALL ON FUNCTION public.event_campaign_publish(
  uuid, uuid, integer, text
) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.event_campaign_publish(
  uuid, uuid, integer, text
) TO authenticated;

CREATE FUNCTION public.event_campaigns_get(
  p_society_id uuid
) RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  PERFORM private.event_authorize(
    p_society_id, ARRAY['admin', 'committee', 'resident']::text[], false
  );
  RETURN jsonb_build_object(
    'can_manage', private.has_role(p_society_id, ARRAY['admin']::text[]),
    'campaigns', COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object(
          'id', campaign.id,
          'event_id', campaign.event_id,
          'title', campaign.title,
          'purpose', campaign.purpose,
          'audience_scope', campaign.audience_scope,
          'target_paise', campaign.target_paise::text,
          'budget_paise', campaign.budget_paise::text,
          'restricted_terms', campaign.restricted_terms,
          'venue_label', campaign.venue_label,
          'status', campaign.status,
          'version', campaign.version,
          'published_at', campaign.published_at
        ) ORDER BY campaign.created_at DESC, campaign.id
      )
      FROM public.event_campaigns AS campaign
      WHERE campaign.society_id = p_society_id
        AND (
          private.has_role(p_society_id, ARRAY['admin', 'committee']::text[])
          OR private.event_campaign_visible(p_society_id, campaign.id)
        )
    ), '[]'::jsonb),
    'audienceBlocks', COALESCE((
      SELECT jsonb_agg(
        jsonb_build_object(
          'campaign_id', audience.campaign_id,
          'block_id', audience.block_id
        )
      )
      FROM public.event_campaign_audience_blocks AS audience
      JOIN public.event_campaigns AS campaign
        ON campaign.society_id = audience.society_id
        AND campaign.id = audience.campaign_id
      WHERE audience.society_id = p_society_id
        AND (
          private.has_role(p_society_id, ARRAY['admin', 'committee']::text[])
          OR private.event_campaign_visible(p_society_id, campaign.id)
        )
    ), '[]'::jsonb)
  );
END;
$$;
REVOKE ALL ON FUNCTION public.event_campaigns_get(uuid)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.event_campaigns_get(uuid) TO authenticated;
