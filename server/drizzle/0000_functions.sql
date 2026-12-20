-- Joins an array of author names into one string for the books.search generated column.
-- Marked IMMUTABLE (array_to_string itself is only STABLE), which generated columns require.
CREATE OR REPLACE FUNCTION nook_join(text[]) RETURNS text
  LANGUAGE sql IMMUTABLE PARALLEL SAFE
  AS $$ SELECT coalesce(array_to_string($1, ' '), '') $$;
