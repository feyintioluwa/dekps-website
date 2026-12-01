-- Stage 6.2 — read-only database inspection. No student rows or secrets.
-- Return the result sets before installing any component-scoring migration.
select p.proname, pg_get_function_identity_arguments(p.oid) as arguments,
       p.proacl as privileges, pg_get_functiondef(p.oid) as definition
from pg_catalog.pg_proc p
join pg_catalog.pg_namespace n on n.oid=p.pronamespace
where n.nspname='public' and p.proname in (
  'cbt_submit','teacher_save_scores','teacher_save_scores_protected',
  'teacher_save_scores_with_history','admin_save_scores','admin_publish_results',
  'admin_delete_assessment','dkps_final_delete_assessment',
  'stage14_teacher_transition','stage14_admin_transition',
  'admin_decide_published_score_correction'
) order by p.proname, arguments;

select table_name,column_name,data_type,udt_name,is_nullable,column_default
from information_schema.columns
where table_schema='public' and table_name in (
  'assessments','attempts','answers','questions','exam_questions','scores',
  'score_submissions','terms','class_subjects','student_subjects','student_results'
) order by table_name,ordinal_position;

select c.conrelid::regclass as table_name,c.conname,pg_get_constraintdef(c.oid) as definition
from pg_catalog.pg_constraint c
where c.connamespace='public'::regnamespace and c.conrelid::regclass::text in (
  'assessments','attempts','answers','questions','exam_questions','scores',
  'score_submissions','terms','class_subjects','student_subjects','student_results'
) order by table_name,c.conname;

select event_object_table,trigger_name,action_timing,event_manipulation,action_statement
from information_schema.triggers
where event_object_schema='public' and event_object_table in (
  'assessments','attempts','answers','scores','score_submissions','terms'
) order by event_object_table,trigger_name,event_manipulation;

select kind,mode,max_score,count(*) as assessments
from public.assessments group by kind,mode,max_score order by kind,mode,max_score;
select kind,source,count(*) as score_rows,min(score) as minimum,max(score) as maximum
from public.scores group by kind,source order by kind,source;
-- Count legacy CBT marks that differ from submitted attempts; never assume these
-- are errors or replace them automatically. They may be manual adjustments.
select a.kind,a.max_score,count(*) as mismatches
from public.assessments a join public.attempts t on t.assessment_id=a.id
join public.scores s on s.term_id=a.term_id and s.class_id=a.class_id
  and s.subject_id=a.subject_id and s.student_id=t.student_id and s.kind=a.kind
where t.submitted_at is not null and s.score is distinct from t.score
group by a.kind,a.max_score order by a.kind,a.max_score;
