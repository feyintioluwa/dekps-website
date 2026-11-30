-- DEFERRED: review and test in a development project before production.
-- Server-side authorized upload and signed URL endpoints are required.
-- Do not grant anonymous or authenticated clients direct bucket access.
BEGIN;
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('cbt-images', 'cbt-images', false, 5242880, ARRAY['image/jpeg','image/png','image/webp'])
ON CONFLICT (id) DO NOTHING;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM storage.buckets WHERE id='cbt-images' AND public=false AND file_size_limit=5242880 AND allowed_mime_types @> ARRAY['image/jpeg','image/png','image/webp'] AND allowed_mime_types <@ ARRAY['image/jpeg','image/png','image/webp']) THEN
    RAISE EXCEPTION 'Existing CBT bucket configuration differs; review manually';
  END IF;
END $$;
-- Existing broad storage policies must be reviewed separately before use.
COMMIT;
