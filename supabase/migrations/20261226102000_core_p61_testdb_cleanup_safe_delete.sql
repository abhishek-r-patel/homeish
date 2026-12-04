-- Add explicit predicates to one-time cleanup deletes for hosted safe-update enforcement.
DO $rewrite$
DECLARE
  function_definition text;
  rewrite record;
BEGIN
  function_definition := pg_catalog.pg_get_functiondef(
    'public.demo_testdb_cleanup_apply(text,integer,text,integer,text,text,text,text,text)'::regprocedure
  );

  FOR rewrite IN
    SELECT *
    FROM (
      VALUES
        (
          'DELETE FROM public.societies;',
          'DELETE FROM public.societies WHERE id IS NOT NULL;'
        ),
        (
          'DELETE FROM public.auth_code_challenges;',
          'DELETE FROM public.auth_code_challenges WHERE email_key IS NOT NULL;'
        ),
        (
          'DELETE FROM public.rate_limits;',
          'DELETE FROM public.rate_limits WHERE key IS NOT NULL;'
        )
    ) AS item(marker, replacement)
  LOOP
    IF function_definition IS NULL
      OR coalesce(
        array_length(
          string_to_array(function_definition, rewrite.marker),
          1
        ),
        0
      ) <> 2
    THEN
      RAISE EXCEPTION 'The cleanup delete marker is not unique: %.',
        rewrite.marker
        USING ERRCODE = '55000';
    END IF;
    function_definition := replace(
      function_definition,
      rewrite.marker,
      rewrite.replacement
    );
  END LOOP;

  EXECUTE function_definition;
END;
$rewrite$;
