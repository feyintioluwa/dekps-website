create or replace function public.dkps_recover_overdue_attempt(p_attempt uuid,p_student uuid,p_component_aware boolean)
returns boolean language plpgsql security invoker
set search_path=pg_catalog,public,pg_temp set lock_timeout='1s' as $$
declare at public.attempts%rowtype; a public.assessments%rowtype; p public.dkps_score_plans%rowtype; b public.dkps_assessment_bindings%rowtype;
begin
  select * into at from public.attempts where id=p_attempt and student_id=p_student for update;
  if not found or at.submitted_at is not null or at.deadline is null or at.deadline>=now()-interval '15 seconds' then return false; end if;
  select * into a from public.assessments where id=at.assessment_id;
  if not found then return false; end if;
  if not exists(select 1 from public.terms where id=a.term_id and is_active and not is_locked and not is_published) then return false; end if;
  if not exists(select 1 from public.answers where attempt_id=at.id and nullif(trim(chosen),'') is not null) then return false; end if;
  -- Serialize score changes briefly; fail rather than wait during concurrent marking.
  lock table public.scores,public.dkps_component_scores,public.score_submissions in share row exclusive mode nowait;
  if exists(select 1 from public.score_submissions where term_id=a.term_id and class_id=a.class_id and subject_id=a.subject_id and status in ('approved','submitted')) then return false; end if;
  select * into p from public.dkps_score_plans where term_id=a.term_id and class_id=a.class_id and subject_id=a.subject_id and enabled;
  if found then
    if not p_component_aware then return false; end if;
    select * into b from public.dkps_assessment_bindings where assessment_id=a.id and plan_id=p.id;
    if not found or exists(select 1 from public.dkps_component_scores where plan_id=p.id and student_id=p_student and component=b.component) then return false; end if;
    -- Component sync can update aggregate scores, so protect existing manually entered aggregates.
    if exists(select 1 from public.scores where term_id=a.term_id and student_id=p_student and subject_id=a.subject_id and kind=a.kind and source is distinct from 'cbt') then return false; end if;
  elsif exists(select 1 from public.scores where term_id=a.term_id and student_id=p_student and subject_id=a.subject_id and kind=a.kind) then return false;
  end if;
  if p_component_aware then perform public.dkps_submit_cbt_v2(p_attempt,p_student); else perform public.cbt_submit(p_attempt); end if;
  return exists(select 1 from public.attempts where id=p_attempt and submitted_at is not null);
end;
$$;
revoke all on function public.dkps_recover_overdue_attempt(uuid,uuid,boolean) from public,anon,authenticated;
grant execute on function public.dkps_recover_overdue_attempt(uuid,uuid,boolean) to service_role;