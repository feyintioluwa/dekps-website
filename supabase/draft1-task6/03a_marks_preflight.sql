-- Read only. Required before writing the scoring migration.
BEGIN TRANSACTION READ ONLY;
SELECT table_name,column_name,data_type,udt_name,is_nullable,column_default
FROM information_schema.columns
WHERE table_schema='public' AND table_name IN ('assessments','attempts','answers','questions','exam_questions','scores','score_submissions')
ORDER BY table_name,ordinal_position;
SELECT c.relname,k.conname,pg_get_constraintdef(k.oid) AS definition
FROM pg_constraint k JOIN pg_class c ON c.oid=k.conrelid
JOIN pg_namespace n ON n.oid=c.relnamespace
WHERE n.nspname='public' AND c.relname IN ('assessments','attempts','scores','score_submissions')
ORDER BY c.relname,k.conname;
SELECT tablename,indexname,indexdef FROM pg_indexes
WHERE schemaname='public' AND tablename IN ('assessments','attempts','scores','score_submissions');
SELECT t.typname,e.enumlabel FROM pg_type t JOIN pg_enum e ON t.oid=e.enumtypid
JOIN pg_namespace n ON n.oid=t.typnamespace WHERE n.nspname='public' ORDER BY t.typname,e.enumsortorder;
-- Inspect privately; function definitions may contain sensitive configuration.
SELECT p.proname,pg_get_function_identity_arguments(p.oid) AS arguments,pg_get_functiondef(p.oid) AS definition
FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace
WHERE n.nspname='public' AND p.prokind='f' AND
(p.proname IN ('cbt_submit','teacher_save_scores_with_history','admin_delete_assessment') OR
 p.proname ILIKE '%score%' OR p.proname ILIKE '%assessment%')
ORDER BY p.proname;
SELECT event_object_table,trigger_name,action_timing,event_manipulation,action_statement
FROM information_schema.triggers WHERE event_object_schema='public'
AND event_object_table IN ('assessments','attempts','scores','score_submissions');
SELECT kind,max_score,count(*) FROM public.assessments GROUP BY kind,max_score ORDER BY kind,max_score;
SELECT kind,source,count(*) FROM public.scores GROUP BY kind,source ORDER BY kind,source;
ROLLBACK;
