-- Read-only verification. Run on development database first.
BEGIN READ ONLY;
SELECT column_name,data_type,is_nullable FROM information_schema.columns
WHERE table_schema='public' AND table_name='questions' AND column_name IN ('image_path','passage_text');
SELECT id,public,file_size_limit,allowed_mime_types FROM storage.buckets WHERE id='cbt-images';
SELECT routine_schema,routine_name,grantee,privilege_type FROM information_schema.routine_privileges
WHERE routine_schema='public' AND routine_name='dkps_save_question_content';
SELECT schemaname,tablename,policyname,roles,cmd,qual,with_check FROM pg_policies
WHERE schemaname='storage' AND tablename='objects';
SELECT count(*) AS questions_with_passages FROM public.questions WHERE passage_text IS NOT NULL;
SELECT count(*) AS questions_with_images FROM public.questions WHERE image_path IS NOT NULL;
-- Expect zero missing references, and manually review all storage policies.
SELECT count(*) AS missing_image_objects FROM public.questions q
WHERE q.image_path IS NOT NULL AND NOT EXISTS
(SELECT 1 FROM storage.objects o WHERE o.bucket_id='cbt-images' AND o.name=q.image_path);
ROLLBACK;
