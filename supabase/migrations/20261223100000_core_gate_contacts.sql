CREATE TABLE public.society_gate_contacts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  society_id uuid NOT NULL REFERENCES public.societies (id) ON DELETE RESTRICT,
  label text NOT NULL,
  phone text NOT NULL,
  sort_order integer NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid NOT NULL DEFAULT auth.uid()
    REFERENCES public.profiles (id) ON DELETE RESTRICT,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid NOT NULL DEFAULT auth.uid()
    REFERENCES public.profiles (id) ON DELETE RESTRICT,
  CONSTRAINT society_gate_contacts_label_check
    CHECK (char_length(label) = char_length(btrim(label))
      AND char_length(label) BETWEEN 1 AND 40),
  CONSTRAINT society_gate_contacts_phone_check
    CHECK (phone = btrim(phone)
      AND char_length(phone) <= 20
      AND phone ~ '^\+?[0-9][0-9 -]*[0-9]$'
      AND char_length(regexp_replace(phone, '[^0-9]', '', 'g'))
        BETWEEN 3 AND 15),
  CONSTRAINT society_gate_contacts_sort_order_check
    CHECK (sort_order BETWEEN 0 AND 2),
  UNIQUE (society_id, sort_order)
);

CREATE INDEX society_gate_contacts_society_id_idx
  ON public.society_gate_contacts (society_id);
CREATE INDEX society_gate_contacts_created_by_idx
  ON public.society_gate_contacts (created_by);
CREATE INDEX society_gate_contacts_updated_by_idx
  ON public.society_gate_contacts (updated_by);

ALTER TABLE public.society_gate_contacts ENABLE ROW LEVEL SECURITY;
CREATE POLICY society_gate_contacts_no_direct_access
  ON public.society_gate_contacts
  FOR ALL TO authenticated
  USING (false)
  WITH CHECK (false);

CREATE TRIGGER society_gate_contacts_set_updated_at
  BEFORE UPDATE ON public.society_gate_contacts
  FOR EACH ROW EXECUTE FUNCTION private.set_updated_at_and_actor();

REVOKE ALL ON TABLE public.society_gate_contacts
  FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.society_gate_contacts_get(
  p_society_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT private.has_role(
    p_society_id,
    ARRAY['admin', 'committee', 'resident', 'hk_supervisor']::text[]
  )
    OR NOT EXISTS (
      SELECT 1 FROM public.societies society
      WHERE society.id = p_society_id AND society.status <> 'archived'
    )
  THEN
    RAISE EXCEPTION 'Society gate contact access is required.'
      USING ERRCODE = '42501';
  END IF;
  RETURN COALESCE((
    SELECT jsonb_agg(
      jsonb_build_object(
        'label', contact.label,
        'phone', contact.phone,
        'sort_order', contact.sort_order
      )
      ORDER BY contact.sort_order
    )
    FROM public.society_gate_contacts contact
    WHERE contact.society_id = p_society_id
  ), '[]'::jsonb);
END;
$$;

CREATE OR REPLACE FUNCTION public.society_gate_contacts_save(
  p_society_id uuid,
  p_contacts jsonb,
  p_request_id text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  before_contacts jsonb;
  contact jsonb;
  contact_label text;
  contact_phone text;
  saved_contacts jsonb;
BEGIN
  PERFORM 1 FROM public.societies
  WHERE id = p_society_id AND status IN ('trial', 'active')
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Society administrator access is required.'
      USING ERRCODE = '42501';
  END IF;
  PERFORM 1 FROM public.memberships
  WHERE society_id = p_society_id
    AND user_id = auth.uid()
    AND status = 'active'
    AND roles && ARRAY['admin']::text[]
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Society administrator access is required.'
      USING ERRCODE = '42501';
  END IF;
  IF jsonb_typeof(p_contacts) IS DISTINCT FROM 'array'
    OR jsonb_array_length(p_contacts) > 3
    OR p_request_id IS NULL
    OR char_length(p_request_id) NOT BETWEEN 1 AND 128
  THEN
    RAISE EXCEPTION 'The gate contact list is invalid.'
      USING ERRCODE = '22023';
  END IF;
  FOR contact IN SELECT value FROM jsonb_array_elements(p_contacts)
  LOOP
    IF jsonb_typeof(contact) <> 'object'
      OR EXISTS (
        SELECT 1 FROM jsonb_object_keys(contact) key
        WHERE key NOT IN ('label', 'phone')
      )
      OR jsonb_typeof(contact -> 'label') <> 'string'
      OR jsonb_typeof(contact -> 'phone') <> 'string'
    THEN
      RAISE EXCEPTION 'The gate contact list is invalid.'
        USING ERRCODE = '22023';
    END IF;
    contact_label := btrim(COALESCE(contact ->> 'label', ''));
    contact_phone := btrim(COALESCE(contact ->> 'phone', ''));
    IF char_length(contact_label) NOT BETWEEN 1 AND 40
      OR char_length(contact_phone) > 20
      OR contact_phone !~ '^\+?[0-9][0-9 -]*[0-9]$'
      OR char_length(regexp_replace(contact_phone, '[^0-9]', '', 'g'))
        NOT BETWEEN 3 AND 15
    THEN
      RAISE EXCEPTION 'The gate contact list is invalid.'
        USING ERRCODE = '22023';
    END IF;
  END LOOP;
  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'label', label,
        'phone', phone,
        'sort_order', sort_order
      )
      ORDER BY sort_order
    ),
    '[]'::jsonb
  ) INTO before_contacts
  FROM public.society_gate_contacts
  WHERE society_id = p_society_id;

  DELETE FROM public.society_gate_contacts
  WHERE society_id = p_society_id;
  INSERT INTO public.society_gate_contacts (
    society_id, label, phone, sort_order, created_by, updated_by
  )
  SELECT
    p_society_id,
    btrim(contact_value ->> 'label'),
    btrim(contact_value ->> 'phone'),
    position - 1,
    auth.uid(),
    auth.uid()
  FROM jsonb_array_elements(p_contacts)
    WITH ORDINALITY AS contacts(contact_value, position);

  SELECT COALESCE(
    jsonb_agg(
      jsonb_build_object(
        'label', label,
        'phone', phone,
        'sort_order', sort_order
      )
      ORDER BY sort_order
    ),
    '[]'::jsonb
  ) INTO saved_contacts
  FROM public.society_gate_contacts
  WHERE society_id = p_society_id;

  INSERT INTO public.audit_logs (
    society_id, actor_id, actor_role, action, entity_type, entity_id,
    "before", "after", request_id
  )
  VALUES (
    p_society_id, auth.uid(), 'admin',
    'society.gate_contacts.updated', 'society', p_society_id::text,
    jsonb_build_object('contacts', before_contacts),
    jsonb_build_object('contacts', saved_contacts),
    p_request_id
  );
  RETURN saved_contacts;
END;
$$;

REVOKE ALL ON FUNCTION public.society_gate_contacts_get(uuid)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.society_gate_contacts_save(uuid, jsonb, text)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.society_gate_contacts_get(uuid)
  TO authenticated;
GRANT EXECUTE ON FUNCTION public.society_gate_contacts_save(uuid, jsonb, text)
  TO authenticated;
