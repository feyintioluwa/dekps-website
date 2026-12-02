-- DKPS mixed CBT question types, typed answers, shared passages and teacher essay marking.
-- This migration has been applied to the connected DKPS Supabase project.
-- It is retained here so the production schema changes are version-controlled.

alter table public.questions
  add column if not exists question_type text not null default 'obj',
  add column if not exists accepted_answers text[] not null default '{}'::text[],
  add column if not exists marks integer not null default 1;

alter table public.answers
  add column if not exists awarded_marks integer,
  add column if not exists marked_at timestamptz,
  add column if not exists marked_by uuid;

alter table public.questions drop constraint if exists questions_correct_check;
alter table public.questions drop constraint if exists questions_question_type_check;
alter table public.questions drop constraint if exists questions_marks_check;
alter table public.questions drop constraint if exists questions_typed_answers_check;
alter table public.questions
  add constraint questions_question_type_check
    check (question_type in ('obj','fill_blank','short_answer','essay')),
  add constraint questions_marks_check
    check (marks between 1 and 100),
  add constraint questions_correct_check
    check (
      (question_type = 'obj' and correct = any (array['A','B','C','D']::text[]))
      or
      (question_type in ('fill_blank','short_answer','essay') and correct = '')
    ),
  add constraint questions_typed_answers_check
    check (
      (question_type in ('fill_blank','short_answer') and cardinality(accepted_answers) > 0)
      or
      (question_type in ('obj','essay') and cardinality(accepted_answers) = 0)
    );

alter table public.answers drop constraint if exists answers_awarded_marks_check;
alter table public.answers
  add constraint answers_awarded_marks_check
    check (awarded_marks is null or awarded_marks >= 0);

-- OBJ responses remain restricted by the authenticated API. Typed responses
-- are stored as text, with a safe maximum length.
alter table public.answers drop constraint if exists answers_chosen_check;
alter table public.answers
  add constraint answers_chosen_check check (length(chosen) <= 10000);

create or replace function public.dkps_cbt_mark_auto_answers(p_attempt uuid)
returns void
language plpgsql
security definer
set search_path to 'pg_catalog', 'public', 'pg_temp'
as $function$
begin
  if not exists (select 1 from public.attempts where id = p_attempt) then
    raise exception 'CBT attempt not found';
  end if;

  update public.answers an
  set awarded_marks = case
        when q.question_type = 'obj'
          and upper(btrim(an.chosen)) = upper(btrim(q.correct))
          then q.marks
        when q.question_type in ('fill_blank','short_answer')
          and exists (
            select 1
            from unnest(q.accepted_answers) accepted(answer)
            where lower(regexp_replace(btrim(accepted.answer), '[[:space:]]+', ' ', 'g'))
              = lower(regexp_replace(btrim(an.chosen), '[[:space:]]+', ' ', 'g'))
          )
          then q.marks
        when q.question_type = 'essay'
          and length(btrim(coalesce(an.chosen,''))) = 0
          then 0
        else 0
      end,
      marked_at = case
        when q.question_type = 'essay'
          and length(btrim(coalesce(an.chosen,''))) > 0
          then null
        else now()
      end,
      marked_by = null
  from public.questions q
  where an.question_id = q.id
    and an.attempt_id = p_attempt
    and (
      q.question_type <> 'essay'
      or length(btrim(coalesce(an.chosen,''))) = 0
    );
end;
$function$;

create or replace function public.dkps_cbt_calculate_attempt(p_attempt uuid)
returns table (
  o_score integer,
  o_max integer,
  o_correct integer,
  o_total integer,
  o_pending boolean
)
language sql
security definer
set search_path to 'pg_catalog', 'public', 'pg_temp'
as $function$
  with attempt_context as (
    select a.assessment_id, asm.max_score
    from public.attempts a
    join public.assessments asm on asm.id = a.assessment_id
    where a.id = p_attempt
  ),
  assigned_questions as (
    select
      q.id,
      q.marks,
      q.question_type,
      q.correct,
      q.accepted_answers,
      an.chosen,
      an.awarded_marks,
      case
        when an.awarded_marks is not null then an.awarded_marks
        when q.question_type = 'obj'
          and upper(btrim(coalesce(an.chosen,''))) = upper(btrim(q.correct))
          then q.marks
        when q.question_type in ('fill_blank','short_answer')
          and exists (
            select 1 from unnest(q.accepted_answers) accepted(answer)
            where lower(regexp_replace(btrim(accepted.answer), '[[:space:]]+', ' ', 'g'))
              = lower(regexp_replace(btrim(coalesce(an.chosen,'')), '[[:space:]]+', ' ', 'g'))
          )
          then q.marks
        when q.question_type = 'essay'
          and length(btrim(coalesce(an.chosen,''))) = 0
          then 0
        else 0
      end as effective_marks
    from attempt_context ac
    join public.questions q
      on q.assessment_id = ac.assessment_id
      or exists (
        select 1 from public.exam_questions eq
        where eq.exam_id = ac.assessment_id and eq.question_id = q.id
      )
    left join public.answers an
      on an.question_id = q.id and an.attempt_id = p_attempt
  ),
  totals as (
    select
      coalesce(sum(marks),0)::integer as possible_marks,
      coalesce(sum(effective_marks),0)::integer as awarded_marks,
      count(*)::integer as total_questions,
      count(*) filter (where effective_marks >= marks)::integer as correct_questions,
      coalesce(bool_or(
        question_type = 'essay'
        and length(btrim(coalesce(chosen,''))) > 0
        and awarded_marks is null
      ),false) as pending_marking
    from assigned_questions
  )
  select
    case when totals.pending_marking or totals.possible_marks = 0 then null
      else round(totals.awarded_marks::numeric * attempt_context.max_score / totals.possible_marks)::integer
    end,
    attempt_context.max_score,
    totals.correct_questions,
    totals.total_questions,
    totals.pending_marking
  from attempt_context cross join totals;
$function$;

create or replace function public.cbt_submit(p_attempt uuid)
returns table(o_score integer, o_max integer, o_correct integer, o_total integer)
language plpgsql
security definer
set search_path to 'public', 'extensions'
as $function$
declare
  v_attempt public.attempts%rowtype;
  v_assessment public.assessments%rowtype;
  v_calculated record;
  v_score integer;
begin
  select * into v_attempt
  from public.attempts
  where id = p_attempt
  for update;

  if not found then
    raise exception 'Attempt not found';
  end if;

  select * into v_assessment
  from public.assessments
  where id = v_attempt.assessment_id;

  if not found then
    raise exception 'Assessment not found';
  end if;

  if v_attempt.submitted_at is null or v_attempt.score is null then
    perform public.dkps_cbt_mark_auto_answers(p_attempt);

    select * into v_calculated
    from public.dkps_cbt_calculate_attempt(p_attempt);

    if coalesce(v_calculated.o_total,0) = 0 then
      raise exception 'Assessment contains no questions';
    end if;

    v_score := v_calculated.o_score;

    update public.attempts
    set submitted_at = coalesce(submitted_at, now()),
        score = v_score
    where id = p_attempt;
  else
    v_score := v_attempt.score;
    select * into v_calculated
    from public.dkps_cbt_calculate_attempt(p_attempt);
  end if;

  if v_score is not null and v_assessment.kind in ('exam','test1') then
    update public.scores
    set score = v_score,
        source = 'cbt',
        updated_at = now()
    where term_id = v_assessment.term_id
      and student_id = v_attempt.student_id
      and subject_id = v_assessment.subject_id
      and kind = v_assessment.kind;

    if not found then
      insert into public.scores(
        term_id, student_id, class_id, subject_id, kind, score, source
      ) values (
        v_assessment.term_id, v_attempt.student_id, v_assessment.class_id,
        v_assessment.subject_id, v_assessment.kind, v_score, 'cbt'
      );
    end if;
  end if;

  o_score := v_score;
  o_max := v_assessment.max_score;
  o_correct := coalesce(v_calculated.o_correct,0);
  o_total := coalesce(v_calculated.o_total,0);
  return next;
end;
$function$;

create or replace function public.dkps_cbt_submit_component(p_attempt uuid)
returns table(o_score integer, o_max integer, o_correct integer, o_total integer)
language plpgsql
security definer
set search_path to 'pg_catalog', 'public', 'pg_temp'
as $function$
declare
  v_attempt public.attempts%rowtype;
  v_assessment public.assessments%rowtype;
  v_binding public.dkps_assessment_bindings%rowtype;
  v_plan public.dkps_score_plans%rowtype;
  v_calculated record;
  v_score integer;
  v_expected_kind text;
begin
  select * into v_attempt
  from public.attempts
  where id = p_attempt
  for update;

  if not found then raise exception 'CBT attempt not found'; end if;

  select * into v_binding
  from public.dkps_assessment_bindings
  where assessment_id = v_attempt.assessment_id;
  if not found then raise exception 'CBT assessment is not bound'; end if;

  select * into v_plan
  from public.dkps_score_plans
  where id = v_binding.plan_id
  for update;
  if not found then raise exception 'Scoring plan not found'; end if;
  if v_plan.enabled is not true then raise exception 'Scoring plan is not active'; end if;

  select * into v_assessment
  from public.assessments
  where id = v_attempt.assessment_id
  for share;
  if not found then raise exception 'Assessment not found'; end if;

  if v_assessment.mode is distinct from 'cbt'
     or v_assessment.max_score is distinct from v_binding.max_score
     or v_assessment.term_id is distinct from v_plan.term_id
     or v_assessment.class_id is distinct from v_plan.class_id
     or v_assessment.subject_id is distinct from v_plan.subject_id
  then raise exception 'Invalid assessment configuration'; end if;

  v_expected_kind := case v_binding.component
    when 'cbt_ca' then 'test1'
    when 'cbt_exam' then 'exam'
    when 'obj' then 'exam'
    when 'combined' then 'combined'
    else null
  end;
  if v_expected_kind is null or v_assessment.kind is distinct from v_expected_kind then
    raise exception 'Incorrect CBT assessment type';
  end if;

  if v_attempt.submitted_at is null or v_attempt.score is null then
    perform public.dkps_cbt_mark_auto_answers(p_attempt);
    select * into v_calculated
    from public.dkps_cbt_calculate_attempt(p_attempt);
    if coalesce(v_calculated.o_total,0) = 0 then raise exception 'Assessment contains no questions'; end if;
    v_score := v_calculated.o_score;
    update public.attempts
    set submitted_at = coalesce(submitted_at, now()), score = v_score
    where id = p_attempt;
  else
    v_score := v_attempt.score;
    select * into v_calculated
    from public.dkps_cbt_calculate_attempt(p_attempt);
  end if;

  if v_score is not null then
    perform public.dkps_record_cbt_component(p_attempt);
  end if;

  o_score := v_score;
  o_max := v_assessment.max_score;
  o_correct := coalesce(v_calculated.o_correct,0);
  o_total := coalesce(v_calculated.o_total,0);
  return next;
end;
$function$;

create or replace function public.dkps_cbt_submit_and_sync(p_attempt uuid)
returns table(o_score integer, o_max integer, o_correct integer, o_total integer)
language plpgsql
security definer
set search_path to 'pg_catalog', 'public', 'pg_temp'
as $function$
declare
  v_result record;
  v_calculated record;
  v_plan public.dkps_score_plans%rowtype;
  v_student uuid;
  v_plan_id uuid;
  v_expected_ca integer;
  v_expected_exam integer;
  v_lock_rows jsonb;
  v_previous_editor text;
begin
  select * into v_result
  from public.dkps_cbt_submit_component(p_attempt);

  if v_result.o_score is null then
    o_score := null;
    o_max := v_result.o_max;
    o_correct := v_result.o_correct;
    o_total := v_result.o_total;
    return next;
    return;
  end if;

  select a.student_id, b.plan_id
  into v_student, v_plan_id
  from public.attempts a
  join public.dkps_assessment_bindings b on b.assessment_id = a.assessment_id
  where a.id = p_attempt;
  if not found then raise exception 'CBT scoring configuration not found'; end if;

  select * into v_plan
  from public.dkps_score_plans
  where id = v_plan_id
  for update;
  if not found then raise exception 'Scoring plan not found'; end if;

  select * into v_calculated
  from public.dkps_calculate_scores(v_plan_id, v_student);

  if v_calculated.complete is true then
    v_lock_rows := jsonb_build_array(
      jsonb_build_object('student_id', v_student, 'subject_id', v_plan.subject_id, 'kind', 'test1'),
      jsonb_build_object('student_id', v_student, 'subject_id', v_plan.subject_id, 'kind', 'exam')
    );
    perform public.dkps_lock_score_keys(v_plan.term_id, v_lock_rows);

    select score into v_expected_ca
    from public.scores
    where term_id = v_plan.term_id and student_id = v_student
      and subject_id = v_plan.subject_id and kind = 'test1'
    for update;

    select score into v_expected_exam
    from public.scores
    where term_id = v_plan.term_id and student_id = v_student
      and subject_id = v_plan.subject_id and kind = 'exam'
    for update;

    v_previous_editor := current_setting('dkps.editor_teacher_id', true);
    perform set_config('dkps.editor_teacher_id', '', true);
    perform public.dkps_sync_legacy_scores(v_plan_id, v_student, v_expected_ca, v_expected_exam);
    perform set_config('dkps.editor_teacher_id', coalesce(v_previous_editor,''), true);
  end if;

  o_score := v_result.o_score;
  o_max := v_result.o_max;
  o_correct := v_result.o_correct;
  o_total := v_result.o_total;
  return next;
end;
$function$;

create or replace function public.dkps_mark_cbt_attempt(
  p_attempt uuid,
  p_teacher_id uuid,
  p_marks jsonb
)
returns integer
language plpgsql
security definer
set search_path to 'pg_catalog', 'public', 'pg_temp'
set lock_timeout = '2s'
as $function$
declare
  v_attempt public.attempts%rowtype;
  v_assessment public.assessments%rowtype;
  v_term public.terms%rowtype;
  v_question record;
  v_mark_text text;
  v_mark integer;
  v_expected integer := 0;
  v_provided integer := 0;
  v_calculated record;
  v_has_binding boolean;
begin
  if p_marks is null or jsonb_typeof(p_marks) <> 'object' then
    raise exception 'Marks must be supplied for each written response.';
  end if;

  lock table
    public.attempts, public.assessments, public.answers, public.questions,
    public.terms, public.scores, public.score_submissions,
    public.dkps_score_plans, public.dkps_assessment_bindings, public.dkps_component_scores,
    public.teachers, public.teacher_subjects, public.teacher_classes, public.class_subjects
  in share row exclusive mode nowait;

  select * into v_attempt from public.attempts where id = p_attempt for update;
  if not found or v_attempt.submitted_at is null then raise exception 'Submitted attempt not found.'; end if;
  if v_attempt.score is not null then raise exception 'This attempt has already been marked.'; end if;

  select * into v_assessment from public.assessments where id = v_attempt.assessment_id for update;
  if not found or v_assessment.is_published is true then raise exception 'This assessment is unavailable for marking.'; end if;

  select * into v_term from public.terms where id = v_assessment.term_id for share;
  if not found or v_term.is_locked is true or v_term.is_active is not true then
    raise exception 'The academic term is locked or inactive.';
  end if;

  if not exists (select 1 from public.teachers where id = p_teacher_id and is_active = true)
    or not (
      exists (select 1 from public.teacher_subjects ts where ts.teacher_id = p_teacher_id and ts.class_id = v_assessment.class_id and ts.subject_id = v_assessment.subject_id)
      or exists (
        select 1 from public.teacher_classes tc
        join public.class_subjects cs on cs.class_id = tc.class_id
        where tc.teacher_id = p_teacher_id and tc.class_id = v_assessment.class_id and cs.subject_id = v_assessment.subject_id
      )
    )
  then raise exception 'You are not assigned to this class and subject.'; end if;

  if exists (
    select 1 from public.score_submissions ss
    where ss.term_id = v_assessment.term_id and ss.class_id = v_assessment.class_id
      and ss.subject_id = v_assessment.subject_id and ss.status in ('pending','approved')
  ) then raise exception 'Scores are pending approval or approved. Ask the administrator to review them.'; end if;

  if public.dkps_subject_is_published(v_assessment.term_id, v_attempt.student_id, v_assessment.subject_id) then
    raise exception 'Published results require administrator correction.';
  end if;

  for v_question in
    select q.id, q.marks
    from public.answers an join public.questions q on q.id = an.question_id
    where an.attempt_id = p_attempt and q.question_type = 'essay'
      and length(btrim(coalesce(an.chosen,''))) > 0
    order by q.position
  loop
    v_expected := v_expected + 1;
    v_mark_text := p_marks ->> v_question.id::text;
    if v_mark_text is null or v_mark_text !~ '^[0-9]+$' then
      raise exception 'Enter a valid mark for every written response.';
    end if;
    v_mark := v_mark_text::integer;
    if v_mark < 0 or v_mark > v_question.marks then
      raise exception 'A mark is outside the allowed range for a question.';
    end if;
    update public.answers
    set awarded_marks = v_mark, marked_at = now(), marked_by = p_teacher_id
    where attempt_id = p_attempt and question_id = v_question.id;
  end loop;

  select count(*)::integer into v_provided from jsonb_object_keys(p_marks);
  if v_expected = 0 or v_provided <> v_expected then
    raise exception 'No pending written answers were found, or the marking list changed. Refresh and try again.';
  end if;

  perform public.dkps_cbt_mark_auto_answers(p_attempt);
  select * into v_calculated from public.dkps_cbt_calculate_attempt(p_attempt);
  if v_calculated.o_pending is true or v_calculated.o_score is null then
    raise exception 'Some written answers still need marking.';
  end if;

  update public.attempts set score = v_calculated.o_score where id = p_attempt;

  select exists (select 1 from public.dkps_assessment_bindings where assessment_id = v_assessment.id)
  into v_has_binding;

  if v_has_binding then
    perform 1 from public.dkps_cbt_submit_and_sync(p_attempt);
  elsif v_assessment.kind in ('test1','exam') then
    insert into public.scores(term_id,student_id,class_id,subject_id,kind,score,source)
    values(v_assessment.term_id,v_attempt.student_id,v_assessment.class_id,v_assessment.subject_id,v_assessment.kind,v_calculated.o_score,'cbt')
    on conflict (term_id,student_id,subject_id,kind)
    do update set class_id=excluded.class_id,score=excluded.score,source='cbt',updated_at=now();
  else
    raise exception 'This assessment needs a configured scoring plan before its written score can be synchronized.';
  end if;

  return v_calculated.o_score;
exception
  when lock_not_available then
    raise exception 'Another CBT or score-entry action is in progress. Refresh and try again.'
      using errcode = '55P03';
end;
$function$;

revoke all on function public.dkps_cbt_mark_auto_answers(uuid) from public, anon, authenticated;
revoke all on function public.dkps_cbt_calculate_attempt(uuid) from public, anon, authenticated;
revoke all on function public.dkps_mark_cbt_attempt(uuid,uuid,jsonb) from public, anon, authenticated;
grant execute on function public.dkps_cbt_mark_auto_answers(uuid) to service_role;
grant execute on function public.dkps_cbt_calculate_attempt(uuid) to service_role;
grant execute on function public.dkps_mark_cbt_attempt(uuid,uuid,jsonb) to service_role;
