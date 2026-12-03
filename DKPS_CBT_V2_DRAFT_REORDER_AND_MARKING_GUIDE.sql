-- CBT 2.0: teacher-only marking notes and safe draft reordering.
-- Additive only; existing questions, scores and attempts remain unchanged.
alter table public.questions add column if not exists marking_guide text;
create or replace function public.dkps_move_draft_question(p_assessment uuid,p_question uuid,p_direction integer)
returns void
language plpgsql
security invoker
set search_path = pg_catalog, public, pg_temp
set lock_timeout = '2s'
as $$
declare
  v_a public.assessments%rowtype;
  v_q public.questions%rowtype;
  v_other public.questions%rowtype;
  v_tmp integer;
begin
  if p_direction not in (-1,1) then raise exception 'Invalid question direction'; end if;
  -- A short, nonwaiting lock prevents conflicting edits and new attempts.
  lock table public.assessments,public.attempts,public.questions,public.exam_questions in share row exclusive mode nowait;
  select * into v_a from public.assessments where id=p_assessment for update;
  if not found or v_a.is_published is true then raise exception 'Only unpublished drafts can be reordered'; end if;
  if exists(select 1 from public.attempts where assessment_id=p_assessment) then raise exception 'Students have already started this assessment'; end if;
  select * into v_q from public.questions where id=p_question and assessment_id=p_assessment;
  if not found then raise exception 'Question is not owned by this assessment'; end if;
  if p_direction=-1 then
    select * into v_other from public.questions where assessment_id=p_assessment and position<v_q.position order by position desc limit 1;
  else
    select * into v_other from public.questions where assessment_id=p_assessment and position>v_q.position order by position asc limit 1;
  end if;
  if not found then return; end if;
  select coalesce(max(position),0)+1 into v_tmp from public.questions where assessment_id=p_assessment;
  update public.questions set position=v_tmp where id=v_q.id;
  update public.questions set position=v_q.position where id=v_other.id;
  update public.questions set position=v_other.position where id=v_q.id;
exception when lock_not_available then
  raise exception 'Another assessment action is in progress. Try again.' using errcode='55P03';
end;
$$;
revoke all on function public.dkps_move_draft_question(uuid,uuid,integer) from public,anon,authenticated;
grant execute on function public.dkps_move_draft_question(uuid,uuid,integer) to service_role;
