-- Review against actual schema before applying. Not an automatic migration.
BEGIN;
ALTER TABLE public.questions ADD COLUMN IF NOT EXISTS image_path text;
ALTER TABLE public.questions ADD COLUMN IF NOT EXISTS passage_text text;
-- Passage text is stored with each question so copying and shuffling preserve context.
-- Shared passage editing must explicitly update selected questions, never active attempts.
COMMIT;
