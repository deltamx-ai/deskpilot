CREATE OR REPLACE FUNCTION guard_current_published_version()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.current_published_version_id IS NOT NULL THEN
    IF NOT EXISTS (
      SELECT 1
      FROM document_versions
      WHERE id = NEW.current_published_version_id
        AND document_id = NEW.id
    ) THEN
      RAISE EXCEPTION 'current_published_version_id must belong to the same document'
        USING ERRCODE = '23514';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS documents_current_published_version_guard ON documents;
CREATE TRIGGER documents_current_published_version_guard
BEFORE INSERT OR UPDATE OF current_published_version_id ON documents
FOR EACH ROW
EXECUTE FUNCTION guard_current_published_version();
