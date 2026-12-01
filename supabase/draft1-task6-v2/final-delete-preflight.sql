-- READ ONLY. Review in Supabase SQL Editor; no schema or data changes.
-- Return these definitions for review before enabling teacher Final Delete.
select n.nspname as schema_name, p.proname, pg_get_function_identity_arguments(p.oid) as args,
       p.prosecdef as security_definer, p.proacl as privileges,
       pg_get_functiondef(p.oid) as definition
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public' and p.proname in ('admin_delete_assessment', 'cbt_submit', 'teacher_save_scores_with_history')
order by p.proname;

select table_name, column_name, data_type, is_nullable
from information_schema.columns
where table_schema = 'public' and table_name in
('assessments','attempts','answers','questions','exam_questions','scores','score_submissions','terms')
order by table_name, ordinal_position;

select c.conrelid::regclass as table_name, c.conname, pg_get_constraintdef(c.oid) as definition
from pg_constraint c
where c.connamespace = 'public'::regnamespace
and c.conrelid::regclass::text in ('assessments','attempts','answers','questions','exam_questions','scores','score_submissions','terms')
order by table_name, c.conname;

select event_object_table, trigger_name, action_timing, event_manipulation, action_statement
from information_schema.triggers where event_object_schema = 'public'
and event_object_table in ('assessments','attempts','answers','questions','exam_questions','scores','score_submissions')
order by event_object_table, trigger_name;
