-- Add the required leading index for every public foreign key.
DO $$
DECLARE
  item record;
  column_list text;
  index_name text;
BEGIN
  FOR item IN
    SELECT fk.oid AS constraint_oid,
      fk.conkey,
      fk.conrelid,
      tbl.relname AS table_name,
      ns.nspname AS schema_name,
      fk.conname AS constraint_name
    FROM pg_catalog.pg_constraint AS fk
    JOIN pg_catalog.pg_class AS tbl ON tbl.oid = fk.conrelid
    JOIN pg_catalog.pg_namespace AS ns ON ns.oid = tbl.relnamespace
    WHERE ns.nspname = 'public'
      AND fk.contype = 'f'
      AND NOT EXISTS (
        SELECT 1
        FROM pg_catalog.pg_index AS idx
        WHERE idx.indrelid = fk.conrelid
          AND idx.indisvalid
          AND idx.indisready
          AND idx.indislive
          AND idx.indnkeyatts >= cardinality(fk.conkey)
          AND (
            SELECT array_agg(idx_col.attnum ORDER BY idx_col.position)
            FROM unnest(idx.indkey) WITH ORDINALITY
              AS idx_col(attnum, position)
            WHERE idx_col.position <= cardinality(fk.conkey)
          ) = fk.conkey
          AND idx.indpred IS NULL
      )
  LOOP
    SELECT string_agg(
      format('%I', attr.attname), ', ' ORDER BY key.position
    ) INTO column_list
    FROM unnest(item.conkey) WITH ORDINALITY AS key(attnum, position)
    JOIN pg_catalog.pg_attribute AS attr
      ON attr.attrelid = item.conrelid
      AND attr.attnum = key.attnum;
    index_name := 'homeish_fk_' || substr(
      md5(
        item.schema_name || '.' || item.table_name || '.' ||
        item.constraint_name || ':' || column_list
      ), 1, 24
    );
    EXECUTE format(
      'CREATE INDEX %I ON %I.%I (%s)',
      index_name, item.schema_name, item.table_name, column_list
    );
  END LOOP;
END;
$$;
