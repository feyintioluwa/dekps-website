import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { componentScoringEnabled, componentConfigurationEnabled } from "@/lib/component-scoring-server";

const bad = (status: string, code = 400) => NextResponse.json({ status }, { status: code });

type Soon = { kind: "test" | "exam" | "assignment"; subject: string; title: string; at: string; label: "opens" | "closes" | "due" };

export async function POST(request: Request) {
  let body: { loginId?: string; pin?: string };
  try { body = await request.json(); } catch { return bad("invalid"); }
  const loginId = String(body.loginId ?? "").trim();
  const pin = String(body.pin ?? "").trim();
  if (!loginId || loginId.length > 50 || !/^\d{4}$/.test(pin)) return bad("invalid");

  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!url || !key) return bad("error", 500);
  const sb = createClient(url, key, { auth: { persistSession: false } });

  const { data: auth, error: aerr } = await sb.rpc("cbt_login", { p_login: loginId, p_pin: pin });
  if (aerr) { console.error("cbt_login failed:", aerr.message); return bad("error", 500); }
  const me = auth?.[0];
  if (!me || me.o_status !== "ok") return NextResponse.json({ status: me?.o_status ?? "invalid" });
  const studentId: string = me.o_student_id;
  const classId: string = me.o_class_id;
  const now = Date.now();

  // DKPS dashboard performance: only start queries after verified student login.
  // Independent reads run concurrently; dependent reads use the verified scope.
  const nowIso = new Date(now).toISOString();
  const [termResult, noticeResult, assessmentResult, assignmentResult, studentResult, classSubjectResult, enrolmentResult, accessResult, unlockResult] = await Promise.all([
    sb.from("terms").select("id, term, session, is_locked").eq("is_active", true).maybeSingle(),
    sb.from("notices").select("id, title, body, created_at")
      .or(`class_id.is.null,class_id.eq.${classId}`)
      .or(`hide_after.is.null,hide_after.gt.${nowIso}`)
      .order("created_at", { ascending: false }).limit(3),
    sb.from("assessments").select("id, kind, subject_id, term_id, max_score, duration_minutes, start_at, end_at, opens_at, closes_at, is_start_locked")
      .eq("class_id", classId).eq("is_published", true),
    sb.from("assignments").select("id, subject_id, title, due_at, max_score")
      .eq("class_id", classId).eq("is_published", true).order("created_at", { ascending: false }),
    sb.from("students").select("previous_login_id").eq("login_id", loginId).maybeSingle(),
    sb.from("class_subjects").select("subject_id, position").eq("class_id", classId).order("position"),
    sb.from("student_subjects").select("subject_id").eq("student_id", studentId),
    sb.from("class_test_access").select("is_open,code").eq("class_id",classId).maybeSingle(),
    sb.from("test_access_unlock").select("code").eq("student_id",studentId).eq("class_id",classId).maybeSingle(),
  ]);
  if([termResult,noticeResult,assessmentResult,assignmentResult,studentResult,classSubjectResult,enrolmentResult,accessResult,unlockResult].some(r=>r.error))return bad("error",500);
  const cur=termResult.data,nts=noticeResult.data,stu=studentResult.data,cs=classSubjectResult.data,mine=enrolmentResult.data;
  const mySet=new Set((mine??[]).map(x=>x.subject_id));
  const classOpen=!!(accessResult.data?.is_open&&accessResult.data.code);
  const unlocked=classOpen&&unlockResult.data?.code===accessResult.data?.code;
  const offered=(subjectId:string)=>!mySet.size||mySet.has(subjectId);
  let asmList=(assessmentResult.data??[]).filter(a=>a.term_id===cur?.id&&offered(a.subject_id));
  const asgList=(assignmentResult.data??[]).filter(a=>offered(a.subject_id));
  const componentAware=componentScoringEnabled()||componentConfigurationEnabled();
  if(componentAware&&cur&&asmList.length){
    const plans=await sb.from("dkps_score_plans").select("id,subject_id,enabled").eq("term_id",cur.id).eq("class_id",classId);
    if(plans.error)return bad("error",500);
    const configured=new Map((plans.data??[]).map(p=>[p.subject_id,p]));
    const bindings=await sb.from("dkps_assessment_bindings").select("assessment_id,plan_id").in("assessment_id",asmList.map(a=>a.id));
    if(bindings.error)return bad("error",500);
    const bound=new Set((bindings.data??[]).map(b=>b.assessment_id+"|"+b.plan_id));
    asmList=asmList.filter(a=>{const p=configured.get(a.subject_id);return !p||(componentScoringEnabled()&&p.enabled&&bound.has(a.id+"|"+p.id));});
  }
  const ids = [loginId];
  if (stu?.previous_login_id) ids.push(stu.previous_login_id);
  const [prefectResult, attemptResult, submissionResult, resultResult] = await Promise.all([
    cur?.session
      ? sb.from("prefects").select("role").eq("student_id", studentId).eq("session", cur.session).maybeSingle()
      : Promise.resolve({ data: null }),
    asmList.length
      ? sb.from("attempts").select("assessment_id, submitted_at, deadline").eq("student_id", studentId).in("assessment_id", asmList.map(a => a.id))
      : Promise.resolve({ data: [] as { assessment_id: string; submitted_at: string | null; deadline:string|null }[] }),
    asgList.length
      ? sb.from("assignment_submissions").select("assignment_id, score").eq("student_id", studentId).in("assignment_id", asgList.map(a => a.id))
      : Promise.resolve({ data: [] as { assignment_id: string; score: number | null }[] }),
    sb.from("student_results").select("term, session, grade, average, teacher_remark, school_remark")
      .in("login_id", ids).order("created_at", { ascending: false }),
  ]);
  if([prefectResult,attemptResult,submissionResult,resultResult].some(r=>"error" in r&&r.error))return bad("error",500);
  const pf=prefectResult.data,atts=attemptResult.data,subs=submissionResult.data,res=resultResult.data;
  const prefect = cur?.session && pf?.role ? { role: pf.role, session: cur.session } : null;
  const attemptByAssessment = new Map<string, { assessment_id: string; submitted_at: string | null; deadline:string|null }>();
  for (const attempt of atts ?? []) if (!attemptByAssessment.has(attempt.assessment_id)) attemptByAssessment.set(attempt.assessment_id, attempt);
  const submittedAssignments = new Set((subs ?? []).map(s => s.assignment_id));
  const openTests = asmList.filter((a) => {
    const att = attemptByAssessment.get(a.id);
    if (att) return false;
    if (cur?.is_locked || a.is_start_locked) return false;
    const start = a.start_at ?? a.opens_at;
    const end = a.end_at ?? a.closes_at;
    if (start && new Date(start).getTime() > now) return false;
    if (end && new Date(end).getTime() < now) return false;
    return true;
  });
  // Tests not yet submitted and not yet over (open now or opening later), for the Coming up list
  const liveTests = asmList.filter((a) => {
    const att = attemptByAssessment.get(a.id);
    if (att?.submitted_at) return false;
    const end = a.end_at ?? a.closes_at;
    return !(end && new Date(end).getTime() < now);
  });

  const todo = asgList.filter((a) => {
    if (submittedAssignments.has(a.id)) return false;
    return !(a.due_at && new Date(a.due_at).getTime() < now);
  });
  // Nearest deadline first; no deadline goes last
  const dueMs = (d: string | null) => (d ? new Date(d).getTime() : Number.MAX_SAFE_INTEGER);
  const todoByDeadline = [...todo].sort((x, y) => dueMs(x.due_at) - dueMs(y.due_at));
  const markedCount = (subs ?? []).filter((s) => s.score !== null && s.score !== undefined).length;

  // Student elective filtering remains unchanged.

  const classSubIds = (cs ?? []).map((x) => x.subject_id).filter((id) => mySet.size === 0 || mySet.has(id));

  const subjIds = [...new Set([
    ...openTests.map((a) => a.subject_id), ...liveTests.map((a) => a.subject_id),
    ...asmList.map(a=>a.subject_id), ...asgList.map(a=>a.subject_id), ...classSubIds,
  ])];
  const { data: subjects } = subjIds.length
    ? await sb.from("subjects").select("id, name").in("id", subjIds)
    : { data: [] as { id: string; name: string }[] };
  const sname = (id: string) => (subjects ?? []).find((s) => s.id === id)?.name ?? "";
  const subjectList = classSubIds.map(sname).filter(Boolean);

  // Coming up: tests opening or closing, and assignment deadlines, soonest first
  const soon: Soon[] = [];
  for (const a of liveTests) {
    const start = a.start_at ?? a.opens_at;
    const end = a.end_at ?? a.closes_at;
    const kind = a.kind === "exam" ? "exam" : "test";
    if (start && new Date(start).getTime() > now) soon.push({ kind, subject: sname(a.subject_id), title: kind === "exam" ? "Exam" : "Test", at: start, label: "opens" });
    else if (end) soon.push({ kind, subject: sname(a.subject_id), title: kind === "exam" ? "Exam" : "Test", at: end, label: "closes" });
  }
  for (const a of todo) {
    if (a.due_at) soon.push({ kind: "assignment", subject: sname(a.subject_id), title: a.title, at: a.due_at, label: "due" });
  }
  soon.sort((x, y) => new Date(x.at).getTime() - new Date(y.at).getTime());

  const testDetails=asmList.map(a=>{
    const att=attemptByAssessment.get(a.id);
    const start=a.start_at??a.opens_at,end=a.end_at??a.closes_at;
    const state=att?.submitted_at?"submitted":att?(att.deadline&&new Date(att.deadline).getTime()>now?"in_progress":"expired"):cur?.is_locked||a.is_start_locked?"locked":start&&new Date(start).getTime()>now?"upcoming":end&&new Date(end).getTime()<now?"closed":unlocked?"available":"locked";
    return {id:a.id,subject:sname(a.subject_id),kind:a.kind,state,maxScore:a.max_score,duration:a.duration_minutes,end};
  });
  const submissionById=new Map((subs??[]).map(s=>[s.assignment_id,s]));
  const assignmentDetails=[...asgList].sort((a,b)=>dueMs(a.due_at)-dueMs(b.due_at)).map(a=>{
    const submission=submissionById.get(a.id);
    return {id:a.id,title:a.title,subject:sname(a.subject_id),dueAt:a.due_at,state:submission?(submission.score==null?"submitted":"marked"):a.due_at&&new Date(a.due_at).getTime()<now?"closed":"pending",score:submission?.score??null,maxScore:a.max_score};
  });
  const latest = res?.[0];
  return NextResponse.json({
    status: "ok",
    student: { name: me.o_name, className: me.o_class_name, loginId },
    prefect,
    term: cur ? { term: cur.term, session: cur.session } : null,
    notices: (nts ?? []).map((x) => ({ id: x.id, title: x.title, body: x.body, postedAt: x.created_at })),
    subjects: subjectList,
    soon: soon.slice(0, 6),
    access:{locked:!unlocked,classOpen},
    tests: {
      details:testDetails,
      count: openTests.length,
      items: openTests.slice(0, 5).map((a) => ({ subject: sname(a.subject_id), kind: a.kind, end: a.end_at ?? a.closes_at })),
    },
    assignments: {
      details:assignmentDetails,
      submittedCount:assignmentDetails.filter(a=>a.state==="submitted").length,
      todoCount: todo.length,
      markedCount,
      items: todoByDeadline.slice(0, 20).map((a) => ({ title: a.title, subject: sname(a.subject_id), dueAt: a.due_at })),
    },
    results: {
      history:(res??[]).map(r=>({term:r.term,session:r.session,grade:r.grade??null,average:r.average==null?null:Number(r.average)})),
      count: (res ?? []).length,
      latest: latest ? `${latest.term} — ${latest.session}` : null,
      grade: latest?.grade ?? null,
      average: latest?.average != null ? Number(latest.average) : null,
      teacherRemark: latest?.teacher_remark ?? null,
    },
  });
}