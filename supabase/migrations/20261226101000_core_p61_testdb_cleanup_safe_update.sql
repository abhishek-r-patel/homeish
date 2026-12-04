-- Add an explicit scope to the one-time cleanup update for hosted safe-update enforcement.
DO $rewrite$
DECLARE
  function_definition text;
  marker text := 'version = version + 1;';
  replacement text :=
    E'version = version + 1\n  WHERE society_id IS NOT NULL;';
BEGIN
  function_definition := pg_catalog.pg_get_functiondef(
    'public.demo_testdb_cleanup_apply(text,integer,text,integer,text,text,text,text,text)'::regprocedure
  );

  IF function_definition IS NULL
    OR coalesce(
      array_length(string_to_array(function_definition, marker), 1),
      0
    ) <> 2
  THEN
    RAISE EXCEPTION 'The cleanup update marker is not unique.'
      USING ERRCODE = '55000';
  END IF;

  function_definition := replace(
    function_definition,
    marker,
    replacement
  );
  IF function_definition LIKE '%' || marker || '%' THEN
    RAISE EXCEPTION 'The cleanup update was not safely scoped.'
      USING ERRCODE = '55000';
  END IF;

  EXECUTE function_definition;
END;
$rewrite$;
