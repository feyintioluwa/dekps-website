import { validQuestion, questionFields, type QIn } from "@/lib/cbt-question-validation";
import { completionRows } from "@/lib/cbt-completion";
import { submitAssessment, componentConfigurationEnabled, componentScoringEnabled, boundCbtFormat } from "@/lib/component-scoring-server";
import { NextResponse } from "next/server";
import { assessmentMarks, EXTENDED_CBT_MARKS_READY } from "@/lib/cbt-marks";
import { adminClient } from "@/lib/admin";
import type { SupabaseClient } from "@supabase/supabase-js";

// Admin bulk draft deletion uses the same atomic safety checks as individual deletion.
async function removeIfSafe(sb: SupabaseClient, id: string): Promise<{ status: "deleted" | "started" | "used" | "error"; message?: string }> {
  const { error } = await sb.rpc("dkps_delete_draft_assessment", { p_id: id });
  if (!error) return { status: "deleted" };
  const message = error.message || "Could not safely delete this draft.";
  if (/already started|student has already started/i.test(message)) return { status: "started", message };
  if (/another exam|component scoring|protected/i.test(message)) return { status: "used", message };
  return { status: "error", message };
}

function client(request: Request) {
  return adminClient(request);
}

export async function GET(request: Request) {
  const c = client(request);
  if ("error" in c) return NextResponse.json({ error: c.error }, { status: c.status });
  const { sb } = c;
  const [classes, subjects, terms, classSubjects] = await Promise.all([
    sb.from("classes").select("id, name").order("sort_order"),
    sb.from("subjects").select("id, name").order("name"),
    sb.from("terms").select("*"),
    sb.from("class_subjects").select("class_id, subject_id"),
  ]);
  const error = classes.error ?? subjects.error ?? classSubjects.error;
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  // The admin landing counts all loaded assessments, including earlier terms.
  // Read bounded pages rather than silently hiding everything after the first 60.
  const assessments: Record<string, unknown>[] = [];
  const pageSize = 200;
  for (let offset = 0; ; offset += pageSize) {
    const page = await sb.from("assessments")
      .select("id, kind, class_id, subject_id, term_id, max_score, duration_minutes, start_at, end_at, is_published, is_start_locked, instructions, created_at")
      .order("created_at", { ascending: false }).order("id", { ascending: true })
      .range(offset, offset + pageSize - 1);
    if (page.error) return NextResponse.json({ error: page.error.message }, { status: 500 });
    assessments.push(...(page.data ?? []));
    if ((page.data?.length ?? 0) < pageSize) break;
  }
  return NextResponse.json({
    classes: classes.data ?? [],
    subjects: subjects.data ?? [],
    classSubjects: classSubjects.data ?? [],
    terms: terms.error ? null : terms.data,
    assessments,
    componentConfiguration: componentConfigurationEnabled(),
    finalDeleteReady: process.env.DKPS_TEACHER_FINAL_DELETE_VERIFIED === "true",
  });
}

export async function POST(request: Request) {
  const c = client(request);
  if ("error" in c) return NextResponse.json({ error: c.error }, { status: c.status });
  const { sb } = c;
  const b = await request.json().catch(() => null);
  if (!b) return NextResponse.json({ error: "Bad request" }, { status: 400 });
  const fail = (m: string, s = 500) => NextResponse.json({ error: m }, { status: s });

  if (b.action === "duplicate") {
    if(componentConfigurationEnabled()||componentScoringEnabled())return fail("Assessment duplication is unavailable while component scoring is enabled.",409);
    if(!b.assessmentId||!b.termId||!b.classId)return fail("Select a source, target term and class",400);
    const result=await sb.rpc("dkps_duplicate_assessment",{p_source:b.assessmentId,p_term:b.termId,p_class:b.classId});
    if(result.error)return fail(result.error.code==="PGRST202"?"Assessment duplication migration is not installed.":result.error.message,409);
    return NextResponse.json({ok:true,id:result.data});
  }


  if(b.action === "preparePlan"){
    if(!componentConfigurationEnabled())return fail("Scoring configuration is not enabled.",409);
    if(typeof b.combined!=="boolean")return fail("Choose an assessment structure.",400);
    const r=await sb.rpc("dkps_prepare_new_plan",{p_term:b.termId,p_class:b.classId,p_subject:b.subjectId,p_ca:b.combined?null:b.caMode,p_exam:b.combined?null:b.examMode,p_combined:b.combined});
    if(r.error)return fail(r.error.message,409);
    return NextResponse.json({ok:true,planId:r.data});
  }
  if (b.action === "createMany") {
    if(!Number.isInteger(Number(b.duration))||Number(b.duration)<1||Number(b.duration)>600)return fail("Time allowed must be between 1 and 600 minutes",400);
    const classIds = ((b.classIds ?? []) as string[]).map(String);
    if (!b.termId || !b.subjectId || !classIds.length) return fail("Choose a term, at least one class and a subject", 400);
    const { data: lk } = await sb.from("class_subjects").select("class_id").eq("subject_id", b.subjectId).in("class_id", classIds);
    const ok = new Set((lk ?? []).map((r) => String(r.class_id)));
    const good = classIds.filter((id) => ok.has(id));
    const bad = classIds.filter((id) => !ok.has(id));
    if (!good.length) return fail("None of the ticked classes take that subject", 400);
    const format = boundCbtFormat(b.kind, b.maxScore);
    const requestedDuration = Number(b.duration);
    if (!format || !Number.isInteger(requestedDuration) || requestedDuration < 1 || requestedDuration > 600) {
      return fail("Choose a valid assessment format and duration.", 400);
    }
    if (componentConfigurationEnabled()) {
      if (bad.length) return fail("Every selected class must offer this subject and be accessible.", 403);
      const result = await sb.rpc("dkps_create_cbt_auto", {
        p_term: b.termId, p_classes: [...new Set(good)], p_subject: b.subjectId,
        p_kind: format.kind, p_max: format.max, p_duration: requestedDuration,
        p_instructions: String(b.instructions ?? ""),
      });
      if (result.error) {
        console.error("Automatic CBT creation failed:", result.error.message);
        if (/subject already has assessment records/i.test(result.error.message ?? "")) {
          return fail("This subject has existing results. To protect those marks, an administrator must review the selected format before creation. No marks were changed.", 409);
        }
        return fail(result.error.code === "P0001" ? result.error.message : "Could not create the assessment. Check that it does not already exist, or contact the school administrator.", 409);
      }
      return NextResponse.json({ ok: true, ids: result.data ?? [], skipped: [] });
    }
    if (b.kind === "obj" || b.kind === "combined" || b.bound === true) {
      return fail("This assessment format is not available yet.", 409);
    }
    if (componentScoringEnabled()) {
      const planned = await sb.from("dkps_score_plans").select("id").eq("term_id", b.termId).eq("subject_id", b.subjectId).in("class_id", good).limit(1);
      if (planned.error) return fail("Could not verify assessment configuration.", 500);
      if (planned.data?.length) return fail("Assessment creation is temporarily unavailable for these classes.", 409);
    }
    const marks=assessmentMarks(b.kind,b.maxScore);
    if(!marks)return fail("Invalid assessment type or marks",400);
    if(!EXTENDED_CBT_MARKS_READY && (marks.kind==="test2"||marks.kind==="combined"))return fail("Extended assessment scoring is not enabled yet",409);
    const rows = good.map((class_id) => ({
      term_id: b.termId, class_id, subject_id: b.subjectId,
      ...marks,
      mode: "cbt",
      duration_minutes: Number(b.duration),
      start_at: b.startAt || null, end_at: b.endAt || null,
      opens_at: b.startAt || null, closes_at: b.endAt || null,
      instructions: b.instructions || null,
      is_published: false,
    }));
    const { data, error } = await sb.from("assessments").insert(rows).select("id");
    if (error) return fail(error.message);
    const { data: cl } = bad.length ? await sb.from("classes").select("id, name").in("id", bad) : { data: [] as { id: string; name: string }[] };
    return NextResponse.json({ ok: true, ids: (data ?? []).map((r) => r.id), skipped: (cl ?? []).map((c) => c.name) });
  }

  if (b.action === "create") {
    if(componentConfigurationEnabled()||componentScoringEnabled())return fail("Use the class-selection creation form.",400);
    const marks=assessmentMarks(b.kind,b.maxScore);
    if(!marks)return fail("Invalid assessment type or marks",400);
    if(!EXTENDED_CBT_MARKS_READY && (marks.kind==="test2"||marks.kind==="combined"))return fail("Extended assessment scoring is not enabled yet",409);
    if(!Number.isInteger(Number(b.duration))||Number(b.duration)<1||Number(b.duration)>600)return fail("Time allowed must be between 1 and 600 minutes",400);
    const row = {
      term_id: b.termId, class_id: b.classId, subject_id: b.subjectId,
      ...marks,
      mode: "cbt",
      duration_minutes: Number(b.duration),
      start_at: b.startAt || null, end_at: b.endAt || null,
      opens_at: b.startAt || null, closes_at: b.endAt || null,
      instructions: b.instructions || null,
      is_published: false,
    };
    const { data, error } = await sb.from("assessments").insert(row).select("id").single();
    if (error) return fail(error.message);
    return NextResponse.json({ ok: true, id: data.id });
  }

  if (b.action === "questions") {
    const qs = Array.isArray(b.questions) ? b.questions as QIn[] : [];
    if (!b.assessmentId || !qs.length || qs.length>200 || !qs.every(validQuestion)) return fail("Enter 1–200 valid questions with complete answers and marks.", 400);
    const main=String(b.assessmentId);
    const primary=await sb.from("assessments").select("id,subject_id,term_id,kind,max_score,is_published").eq("id",main).maybeSingle();
    if(primary.error||!primary.data)return fail("Assessment not found",404);
    const targets=[...new Set([main,...(Array.isArray(b.alsoIds)?b.alsoIds.map(String):[])])];
    const questionIdsByAssessment:Record<string,string[]>={};
    let tests=0,skipped=0;
    for(const id of targets){
      const target=id===main?primary:await sb.from("assessments").select("id,subject_id,term_id,kind,max_score,is_published").eq("id",id).maybeSingle();
      const a=target.data;
      const tries=await sb.from("attempts").select("id",{count:"exact",head:true}).eq("assessment_id",id);
      if(target.error||!a||a.is_published||tries.error||tries.count||a.subject_id!==primary.data.subject_id||a.term_id!==primary.data.term_id||a.kind!==primary.data.kind||a.max_score!==primary.data.max_score){
        if(id===main)return fail("Only unpublished assessments without attempts can be edited.",409);
        skipped++;continue;
      }
      const last=await sb.from("questions").select("position").eq("assessment_id",id).order("position",{ascending:false}).limit(1);
      if(last.error)return fail("Could not prepare question order.");
      let pos=Number(last.data?.[0]?.position??0);
      const result=await sb.from("questions").insert(qs.map(q=>({assessment_id:id,position:++pos,...questionFields(q)}))).select("id");
      if(result.error||!result.data)return fail("Could not save questions. Review any saved sibling drafts before retrying.",409);
      questionIdsByAssessment[id]=result.data.map(q=>q.id);tests++;
    }
    return NextResponse.json({ok:true,added:qs.length,tests,skipped,questionIdsByAssessment});
  }

  if(b.action==="copyQuestions"){
    const ids:string[]=Array.isArray(b.questionIds)?[...new Set<string>(b.questionIds.map(String))]:[];
    if(!ids.length||ids.length>200)return fail("Select 1–200 source questions.",400);
    const cols="id,subject_id,term_id,kind,max_score,is_published";
    const [source,target]=await Promise.all([sb.from("assessments").select(cols).eq("id",b.sourceAssessmentId).single(),sb.from("assessments").select(cols).eq("id",b.assessmentId).single()]);
    if(source.error||target.error||!source.data||!target.data||source.data.id===target.data.id||source.data.subject_id!==target.data.subject_id)return fail("Choose source and target assessments in the same subject.",400);
    const primary=target.data;
    const [own,linked,questions]=await Promise.all([
      sb.from("questions").select("id").eq("assessment_id",source.data.id).in("id",ids),
      sb.from("exam_questions").select("question_id").eq("exam_id",source.data.id).in("question_id",ids),
      sb.from("questions").select("id,question,option_a,option_b,option_c,option_d,correct,question_type,accepted_answers,marks,passage_text,image_path,marking_guide").in("id",ids)
    ]);
    if(own.error||linked.error||questions.error||questions.data?.length!==ids.length)return fail("Some source questions are unavailable.",409);
    const allowed=new Set([...(own.data??[]).map(q=>q.id),...(linked.data??[]).map(q=>q.question_id)]);
    if(ids.some(id=>!allowed.has(id)))return fail("A selected question does not belong to the source.",403);
    const targets=[...new Set([primary.id,...(Array.isArray(b.alsoIds)?b.alsoIds.map(String):[])])];let copied=0,skipped=0;
    for(const id of targets){
      const a=id===primary.id?target:await sb.from("assessments").select(cols).eq("id",id).single();
      const tries=await sb.from("attempts").select("id",{count:"exact",head:true}).eq("assessment_id",id);
      if(a.error||!a.data||a.data.is_published||tries.error||tries.count||a.data.subject_id!==primary.subject_id||a.data.term_id!==primary.term_id||a.data.kind!==primary.kind||a.data.max_score!==primary.max_score){
        if(id===primary.id)return fail("Only an unused draft can receive questions.",409);skipped++;continue;
      }
      const last=await sb.from("questions").select("position").eq("assessment_id",id).order("position",{ascending:false}).limit(1);
      if(last.error)return fail("Could not prepare question order.");
      let pos=Number(last.data?.[0]?.position??0);
      const result=await sb.from("questions").insert(questions.data.map(({id:sourceId,...q})=>({...q,assessment_id:id,position:++pos})));
      if(result.error)return fail("Could not copy questions. Review any saved sibling drafts before retrying.",409);
      copied+=questions.data.length;
    }
    return NextResponse.json({ok:true,added:ids.length,copied,skipped});
  }

  if (b.action === "pull") {
    const sources = (b.sourceIds ?? []) as string[];
    const count = Math.max(1, Number(b.count) || 10);
    if (!b.assessmentId || !sources.length) return fail("Choose an exam and source tests", 400);
    const [target,tries]=await Promise.all([sb.from("assessments").select("kind,subject_id,is_published").eq("id",b.assessmentId).single(),sb.from("attempts").select("id",{count:"exact",head:true}).eq("assessment_id",b.assessmentId)]);
    if(target.error||tries.error||target.data?.kind!=="exam"||target.data.is_published||tries.count)return fail("Only unused draft exams can receive questions.",409);
    const sourceRows=await sb.from("assessments").select("id").eq("kind","test1").eq("subject_id",target.data.subject_id).in("id",sources);
    if(sourceRows.error||sourceRows.data?.length!==new Set(sources).size)return fail("Choose source tests in the same subject.",400);
    const { data: pool } = await sb.from("questions").select("id").in("assessment_id", sources);
    const { data: have } = await sb.from("exam_questions").select("question_id, position").eq("exam_id", b.assessmentId);
    const taken = new Set((have ?? []).map((r) => r.question_id));
    const ids = (pool ?? []).map((r) => r.id).filter((id) => !taken.has(id));
    for (let i = ids.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [ids[i], ids[j]] = [ids[j], ids[i]]; }
    const pick = ids.slice(0, count);
    let pos = Math.max(0, ...(have ?? []).map((r) => r.position ?? 0));
    const rows = pick.map((question_id) => ({ exam_id: b.assessmentId, question_id, position: ++pos }));
    if (rows.length) {
      const { error } = await sb.from("exam_questions").insert(rows);
      if (error) return fail(error.message);
    }
    return NextResponse.json({ ok: true, added: rows.length, available: ids.length });
  }

  // Independent manual start lock. Does not change publication or attempts.
  if (b.action === "assessmentLock") {
    if (typeof b.value !== "boolean" || typeof b.assessmentId !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(b.assessmentId)) {
      return fail("Invalid assessment lock request.", 400);
    }
    const assessmentId = b.assessmentId;
    const result = await sb.from("assessments")
      .update({ is_start_locked: b.value })
      .eq("id", assessmentId)
      .eq("is_published", true)
      .select("id, is_start_locked").maybeSingle();
    if (result.error) return fail("Could not update assessment access.", 500);
    if (!result.data) return fail("Publish this assessment before changing access.", 409);
    return NextResponse.json({ ok: true, locked: result.data.is_start_locked });
  }

  if (b.action === "publish") {
    if(typeof b.value!=="boolean")return fail("Invalid publication request.",400);
    if(b.value){
      const [direct,pulled]=await Promise.all([sb.from("questions").select("id",{count:"exact",head:true}).eq("assessment_id",b.assessmentId),sb.from("exam_questions").select("question_id",{count:"exact",head:true}).eq("exam_id",b.assessmentId)]);
      if(direct.error||pulled.error)return fail("Could not verify saved questions.",500);
      if(!(Number(direct.count??0)+Number(pulled.count??0)))return fail("Add questions before publishing.",409);
      const formatRow=await sb.from("assessments").select("kind,max_score").eq("id",b.assessmentId).maybeSingle();
      if(formatRow.error||!formatRow.data)return fail("Could not verify assessment type",404);
      const extended=formatRow.data.kind==="combined"||(formatRow.data.kind==="exam"&&Number(formatRow.data.max_score)===20);
      if(formatRow.data.kind==="test2"&&!EXTENDED_CBT_MARKS_READY)return fail("Extended assessment scoring is not enabled yet",409);
      if(extended&&!componentScoringEnabled())return fail("This assessment is not ready for publication yet. Contact the school administrator.",409);
      if(componentConfigurationEnabled()||componentScoringEnabled()){
        const binding=await sb.from("dkps_assessment_bindings").select("plan_id").eq("assessment_id",b.assessmentId).maybeSingle();
        if(binding.error)return fail("Could not verify assessment binding.",500);
        if(extended&&!binding.data)return fail("This assessment is not bound to its scoring configuration.",409);
        if(binding.data){const plan=await sb.from("dkps_score_plans").select("enabled").eq("id",binding.data.plan_id).single();if(plan.error||!plan.data?.enabled||!componentScoringEnabled())return fail("This assessment is not ready for publication yet. Contact the school administrator.",409);}
      }
    }
    if(!b.value){
      const active=await sb.from("attempts").select("id",{count:"exact",head:true}).eq("assessment_id",b.assessmentId).is("submitted_at",null).gt("deadline",new Date().toISOString());
      if(active.error)return fail("Could not check active attempts.",500);
      if(active.count)return fail("Students still have active attempts. Lock new starts and let active attempts finish first.",409);
    }
    const { error } = await sb.from("assessments").update({ is_published: !!b.value }).eq("id", b.assessmentId);
    if (error) return fail(error.message);
    return NextResponse.json({ ok: true });
  }

  if (b.action === "completion") {
    
    try { return NextResponse.json({ rows: await completionRows(sb, String(b.assessmentId ?? "")) }); }
    catch { return fail("Could not load assessment completion.", 500); }
  }

  if (b.action === "results") {
    const { data: atts, error } = await sb.from("attempts").select("id, student_id, submitted_at, score, deadline").eq("assessment_id", b.assessmentId);
    if (error) return fail(error.message);
    const ids = (atts ?? []).map((a) => a.student_id);
    const { data: studs } = ids.length ? await sb.from("students").select("id, name, login_id").in("id", ids) : { data: [] as { id: string; name: string; login_id: string }[] };
    const { count } = await sb.from("questions").select("id", { count: "exact", head: true }).eq("assessment_id", b.assessmentId);
    return NextResponse.json({
      questionCount: count ?? 0,
      rows: (atts ?? []).map((a) => ({
        ...a,
        name: studs?.find((s) => s.id === a.student_id)?.name ?? "",
        loginId: studs?.find((s) => s.id === a.student_id)?.login_id ?? "",
      })),
    });
  }

  // Finalize attempts whose time is up but were never submitted (e.g. closed browser)
  if (b.action === "finalize") {
    const { data: atts } = await sb.from("attempts").select("id, deadline, student_id").eq("assessment_id", b.assessmentId).is("submitted_at", null);
    let n = 0;
    for (const a of atts ?? []) {
      if (a.deadline && new Date(a.deadline).getTime() < Date.now()) {
        const { error } = await submitAssessment(sb, a.id, a.student_id);
        if (!error) n++;
      }
    }
    return NextResponse.json({ ok: true, finalized: n });
  }

  // ---- Edit / delete (admin) ----
  if (b.action === "listQuestions") {
    const cols = "id, position, question, option_a, option_b, option_c, option_d, correct, question_type, accepted_answers, marks, passage_text, image_path, marking_guide";
    const own = await sb.from("questions").select(cols).eq("assessment_id", b.assessmentId).order("position");
    if (own.error) return fail(own.error.message);
    const { data: links } = await sb.from("exam_questions").select("question_id").eq("exam_id", b.assessmentId);
    const ids = (links ?? []).map((l) => l.question_id);
    let pulled: typeof own.data = [];
    if (ids.length) { const r = await sb.from("questions").select(cols).in("id", ids); pulled = r.data ?? []; }
    return NextResponse.json({
      questions: [
        ...(own.data ?? []).map((q) => ({ ...q, pulled: false })),
        ...(pulled ?? []).map((q) => ({ ...q, pulled: true })),
      ],
    });
  }

  if (b.action === "updateAssessment") {
    const dur = Math.floor(Number(b.duration));
    if (!b.assessmentId || !(dur > 0)) return fail("Time allowed must be a number above 0", 400);
    const { error } = await sb.from("assessments").update({ duration_minutes: dur, instructions: b.instructions || null }).eq("id", b.assessmentId);
    if (error) return fail(error.message);
    return NextResponse.json({ ok: true });
  }

  if (b.action === "deleteAssessment") {
    const id = String(b.assessmentId ?? "");
    if (!id) return fail("Select an assessment to delete.", 400);
    const { error } = await sb.rpc("dkps_delete_draft_assessment", { p_id: id });
    if (error) {
      console.error("Admin CBT draft delete failed", { assessmentId: id, code: error.code, message: error.message });
      return fail(error.message || "Could not delete this assessment. Refresh and try again.", 409);
    }
    return NextResponse.json({ ok: true });
  }

  if (b.action === "updateQuestion") {
    const q=b.question as QIn|undefined;
    if(!q?.id||!validQuestion(q))return fail("Check the question text, options, accepted answers and marks.",400);
    const existing=await sb.from("questions").select("assessment_id,passage_text").eq("id",q.id).maybeSingle();
    if(existing.error||!existing.data)return fail("Question not found",404);
    const [a,tries,answers,used]=await Promise.all([
      sb.from("assessments").select("is_published").eq("id",existing.data.assessment_id).single(),
      sb.from("attempts").select("id",{count:"exact",head:true}).eq("assessment_id",existing.data.assessment_id),
      sb.from("answers").select("question_id",{count:"exact",head:true}).eq("question_id",q.id),
      sb.from("exam_questions").select("question_id",{count:"exact",head:true}).eq("question_id",q.id)
    ]);
    if(a.error||tries.error||answers.error||used.error||a.data?.is_published||tries.count||answers.count||used.count)return fail("This question is published, used in another exam or has student attempts.",409);
    const {error}=await sb.from("questions").update(questionFields(q)).eq("id",q.id);
    if(error)return fail("Could not update question",409);
    return NextResponse.json({ok:true});
  }

  if (b.action === "moveQuestion") {
    if(![-1,1].includes(b.direction))return fail("Invalid question direction.",400);
    const result=await sb.rpc("dkps_move_draft_question",{p_assessment:String(b.assessmentId??""),p_question:String(b.questionId??""),p_direction:b.direction});
    if(result.error)return fail(result.error.message||"Could not move question.",409);
    return NextResponse.json({ok:true});
  }

  if (b.action === "deleteQuestion") {
    if (!b.questionId) return fail("Missing question", 400);
    const existing=await sb.from("questions").select("assessment_id").eq("id",b.questionId).maybeSingle();
    if(existing.error||!existing.data)return fail("Question not found",404);
    const [a,tries]=await Promise.all([sb.from("assessments").select("is_published").eq("id",existing.data.assessment_id).single(),sb.from("attempts").select("id",{count:"exact",head:true}).eq("assessment_id",existing.data.assessment_id)]);
    if(a.error||tries.error||a.data?.is_published||tries.count)return fail("Only unused draft questions can be deleted.",409);
    const { count: answered, error: answeredError } = await sb.from("answers").select("question_id", { count: "exact", head: true }).eq("question_id", b.questionId);
    if (answeredError || answered) return fail("Students have already answered this question, so it cannot be deleted.", 400);
    const { count: used, error: usedError } = await sb.from("exam_questions").select("question_id", { count: "exact", head: true }).eq("question_id", b.questionId);
    if (usedError || used) return fail("This question is used in an exam. Remove it from that exam first.", 400);
    const { error } = await sb.from("questions").delete().eq("id", b.questionId);
    if (error) return fail(error.message);
    return NextResponse.json({ ok: true });
  }

  if (b.action === "removeFromExam") {
    if (!b.examId || !b.questionId) return fail("Missing exam or question", 400);
    const a=await sb.from("assessments").select("is_published").eq("id",b.examId).single();
    if(a.error||a.data?.is_published)return fail("Only draft exams can be edited.",409);
    const { count: tries, error: triesError } = await sb.from("attempts").select("id", { count: "exact", head: true }).eq("assessment_id", b.examId);
    if (triesError || tries) return fail("Students have already started this exam, so its questions cannot be changed.", 400);
    const { error } = await sb.from("exam_questions").delete().eq("exam_id", b.examId).eq("question_id", b.questionId);
    if (error) return fail(error.message);
    return NextResponse.json({ ok: true });
  }

  if (b.action === "deleteDrafts") {
    const { data: drafts, error } = await sb.from("assessments").select("id, kind").or("is_published.eq.false,is_published.is.null");
    if (error) return fail(error.message);
    // exams first, so tests whose questions they borrowed can be removed afterwards
    const ordered = [...(drafts ?? [])].sort((x, y) => (x.kind === "exam" ? 0 : 1) - (y.kind === "exam" ? 0 : 1));
    let deleted = 0, skipped = 0;
    for (const d of ordered) {
      const r = await removeIfSafe(sb, d.id);
      if (r.status === "deleted") deleted++;
      else if (r.status === "error") return fail(r.message ?? "Failed");
      else skipped++;
    }
    return NextResponse.json({ ok: true, deleted, skipped });
  }

  if (b.action === "deleteAll") {
    const id = String(b.assessmentId ?? "");
    if (!id) return fail("Missing test", 400);
    const { data: a } = await sb.from("assessments").select("id, is_published").eq("id", id).maybeSingle();
    if (!a) return fail("Test or exam not found", 404);
    if (a.is_published) return fail("Unpublish it first, then delete it.", 400);
    if (String(b.confirm ?? "").trim().toUpperCase() !== "DELETE") {
      return fail("Type DELETE to confirm. Nothing was deleted.", 400);
    }
    if (process.env.DKPS_TEACHER_FINAL_DELETE_VERIFIED !== "true") {
      return fail("Final Delete requires database verification before access is enabled.", 503);
    }
    const { data, error } = await sb.rpc("dkps_final_delete_assessment", {
      p_id: id, p_teacher_id: null, p_confirm: "DELETE",
    });
    if (error) {
      console.error("Admin CBT final delete failed", { assessmentId: id, error });
      return fail(error.code === "P0001" ? error.message : "Final Delete could not complete. Refresh before retrying.", 409);
    }
    return NextResponse.json({ ok: true, removedScores: Number(data) });
  }

  return fail("Unknown action", 400);
}