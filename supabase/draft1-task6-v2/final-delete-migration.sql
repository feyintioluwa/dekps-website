-- Stage 6.1 V2: install in an isolated test database first.
-- This migration creates a NEW RPC. It does not delete any student data,
-- change cbt_submit, or replace the old production admin deletion RPC.
-- Keep DKPS_TEACHER_FINAL_DELETE_VERIFIED unset until tested.
begin;
create or replace function public.dkps_final_delete_assessment(
  p_id uuid, p_teacher_id uuid, p_confirm text
) returns integer
language plpgsql security definer
set search_path = public, pg_temp
set lock_timeout = '2s'
as $function$
declare
  v_a public.assessments%rowtype;
  v_locked boolean;
  v_removed integer;
begin
  if p_confirm is distinct from 'DELETE' then
    raise exception 'Type DELETE to confirm.';
  end if;
  -- Fail fast if a writer is active. These short transaction-scoped locks
  -- prevent changes to assessment, attempts, scores, approvals and links
  -- between verification and deletion, including newly inserted rows.
  lock table public.assessments, public.attempts, public.answers,
    public.questions, public.exam_questions, public.scores,
    public.score_submissions in share row exclusive mode nowait;
  select * into v_a from public.assessments where id = p_id for update;
  if not found then raise exception 'Assessment not found.'; end if;
  if v_a.is_published is distinct from false or v_a.mode is distinct from 'cbt' then
    raise exception 'Unpublish the CBT assessment first.';
  end if;
  if p_teacher_id is not null then
    lock table public.teachers, public.teacher_subjects, public.teacher_classes,
      public.class_subjects in share mode nowait;
    if not exists(select 1 from public.teachers where id = p_teacher_id and is_active)
      or not (exists(select 1 from public.teacher_subjects ts
        where ts.teacher_id = p_teacher_id and ts.class_id = v_a.class_id
          and ts.subject_id = v_a.subject_id)
        or exists(select 1 from public.teacher_classes tc
          join public.class_subjects cs on cs.class_id = tc.class_id
          where tc.teacher_id = p_teacher_id and tc.class_id = v_a.class_id
            and cs.subject_id = v_a.subject_id)) then
      raise exception 'Teacher is not assigned to this class and subject.';
    end if;
  end if;
  select is_locked into v_locked from public.terms where id = v_a.term_id for share nowait;
  if not found or v_locked is distinct from false then
    raise exception 'The academic term is locked or unavailable.';
  end if;
  if exists(select 1 from public.score_submissions s where s.term_id = v_a.term_id
    and s.class_id = v_a.class_id and s.subject_id = v_a.subject_id
    and s.status in ('pending','approved')) then
    raise exception 'Scores are pending approval or approved. Resolve the approval first.';
  end if;
  -- Protect students still working even after an assessment is unpublished.
  if exists(select 1 from public.attempts a where a.assessment_id = p_id
    and a.submitted_at is null and (a.deadline is null or a.deadline > now() - interval '15 seconds')) then
    raise exception 'Students still have active attempts. Finalize or let the attempts expire first.';
  end if;
  if exists(select 1 from public.exam_questions eq join public.questions q on q.id = eq.question_id
    where q.assessment_id = p_id and eq.exam_id <> p_id) then
    raise exception 'Another exam uses questions from this assessment.';
  end if;
  -- The legacy scores table has no assessment_id. Require a matching
  -- submitted attempt, score value and timestamp before removing a CBT row.
  -- The unique assessment key also prevents two current assessments of this
  -- kind sharing this class/subject/term. Refuse ambiguous legacy rows.
  if exists(select 1 from public.scores s where s.term_id = v_a.term_id
    and s.class_id = v_a.class_id and s.subject_id = v_a.subject_id
    and s.kind = v_a.kind and s.source = 'cbt'
    and not exists(select 1 from public.attempts a where a.assessment_id = p_id
      and a.student_id = s.student_id and a.submitted_at is not null
      and a.score = s.score and s.updated_at >= a.submitted_at)) then
    raise exception 'Some CBT scores cannot be matched safely to submitted attempts. Review the broadsheet first.';
  end if;
  -- cbt_submit historically matched scores without class_id, so refuse
  -- cross-class CBT rows for the same submitted student rather than guessing.
  if exists(select 1 from public.scores s join public.attempts a
    on a.student_id = s.student_id and a.assessment_id = p_id and a.submitted_at is not null
    where s.term_id = v_a.term_id and s.subject_id = v_a.subject_id
      and s.kind = v_a.kind and s.source = 'cbt' and s.class_id <> v_a.class_id) then
    raise exception 'A submitted student has a CBT score associated with another class. Review the broadsheet first.';
  end if;
  -- Do not silently cascade deletion or nullification into score history or
  -- another dependent table. Restrictive foreign keys can also reject safely.
  if exists(select 1 from pg_catalog.pg_constraint c where c.contype = 'f'
    and c.confrelid = 'public.scores'::regclass and c.confdeltype in ('c','n','d')) then
    raise exception 'A score deletion has cascading dependencies. Review the database before proceeding.';
  end if;
  delete from public.scores s where s.term_id = v_a.term_id
    and s.class_id = v_a.class_id and s.subject_id = v_a.subject_id
    and s.kind = v_a.kind and s.source = 'cbt'
    and exists(select 1 from public.attempts a where a.assessment_id = p_id
      and a.student_id = s.student_id and a.submitted_at is not null
      and a.score = s.score and s.updated_at >= a.submitted_at);
  get diagnostics v_removed = row_count;
  -- Verified original RPC removes answers, attempts, links, own questions
  -- and assessment. Any error rolls back score deletion too.
  perform public.admin_delete_assessment(p_id);
  return v_removed;
end;
$function$;
revoke all on function public.dkps_final_delete_assessment(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.dkps_final_delete_assessment(uuid, uuid, text) to service_role;
commit;
-- Installation verification only; does not execute deletion.
select p.proname, pg_get_function_identity_arguments(p.oid) as arguments, p.proacl
from pg_catalog.pg_proc p join pg_catalog.pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public' and p.proname = 'dkps_final_delete_assessment';
