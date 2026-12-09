-- P68 (D-105): optional "plan you're interested in" on public website enquiries.
ALTER TABLE public.website_enquiries
  ADD COLUMN interested_plan text,
  ADD CONSTRAINT website_enquiries_interested_plan_check
    CHECK (
      interested_plan IS NULL
      OR interested_plan IN ('basic', 'standard', 'plus', 'pro', 'ultra')
    );

-- The argument list and returned columns change, so both functions are replaced.
DROP FUNCTION public.website_enquiry_create(
  text, text, text, text, integer, text, text, text
);
DROP FUNCTION public.developer_website_enquiries_get();

CREATE FUNCTION public.website_enquiry_create(
  p_request_id text,
  p_full_name text,
  p_society_name text,
  p_city text,
  p_flat_count integer,
  p_email text,
  p_phone text,
  p_message text,
  p_interested_plan text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  enquiry_id uuid;
BEGIN
  IF p_request_id IS NULL OR char_length(p_request_id) NOT BETWEEN 1 AND 128
    OR p_full_name IS NULL
    OR char_length(btrim(p_full_name)) NOT BETWEEN 1 AND 120
    OR (
      p_society_name IS NOT NULL
      AND char_length(btrim(p_society_name)) NOT BETWEEN 1 AND 160
    )
    OR (p_city IS NOT NULL AND char_length(btrim(p_city)) NOT BETWEEN 1 AND 120)
    OR (p_flat_count IS NOT NULL AND p_flat_count NOT BETWEEN 1 AND 100000)
    OR (p_email IS NULL AND p_phone IS NULL)
    OR (
      p_email IS NOT NULL
      AND (
        char_length(btrim(p_email)) NOT BETWEEN 3 AND 254
        OR p_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
      )
    )
    OR (
      p_phone IS NOT NULL
      AND btrim(p_phone) !~ '^\+?[0-9]{10,15}$'
    )
    OR (
      p_message IS NOT NULL
      AND char_length(btrim(p_message)) NOT BETWEEN 1 AND 2000
    )
    OR (
      p_interested_plan IS NOT NULL
      AND p_interested_plan NOT IN ('basic', 'standard', 'plus', 'pro', 'ultra')
    )
  THEN
    RAISE EXCEPTION 'The enquiry details are invalid.'
      USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.website_enquiries (
    request_id,
    full_name,
    society_name,
    city,
    flat_count,
    email,
    phone,
    message,
    interested_plan
  )
  VALUES (
    p_request_id,
    btrim(p_full_name),
    NULLIF(btrim(p_society_name), ''),
    NULLIF(btrim(p_city), ''),
    p_flat_count,
    NULLIF(lower(btrim(p_email)), '')::extensions.citext,
    NULLIF(btrim(p_phone), ''),
    NULLIF(btrim(p_message), ''),
    p_interested_plan
  )
  ON CONFLICT (request_id) DO UPDATE
  SET request_id = EXCLUDED.request_id
  RETURNING id INTO enquiry_id;
  RETURN enquiry_id;
END;
$$;

CREATE FUNCTION public.developer_website_enquiries_get()
RETURNS TABLE (
  id uuid,
  full_name text,
  society_name text,
  city text,
  flat_count integer,
  email text,
  phone text,
  message text,
  interested_plan text,
  status text,
  submitted_at timestamptz,
  handled_at timestamptz
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT private.is_developer() THEN
    RAISE EXCEPTION 'Developer MFA access is required.' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
  SELECT
    enquiry.id,
    enquiry.full_name,
    enquiry.society_name,
    enquiry.city,
    enquiry.flat_count,
    enquiry.email::text,
    enquiry.phone,
    enquiry.message,
    enquiry.interested_plan,
    enquiry.status,
    enquiry.submitted_at,
    enquiry.handled_at
  FROM public.website_enquiries AS enquiry
  ORDER BY enquiry.status = 'handled', enquiry.submitted_at DESC
  LIMIT 500;
END;
$$;

REVOKE ALL ON FUNCTION public.website_enquiry_create(
  text, text, text, text, integer, text, text, text, text
) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.developer_website_enquiries_get()
  FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.website_enquiry_create(
  text, text, text, text, integer, text, text, text, text
) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.developer_website_enquiries_get()
  TO authenticated;
