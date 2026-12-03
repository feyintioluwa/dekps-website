// DKPS partial publication integration v1
import { publicationLockColumns, type PublicationResultRow } from "@/lib/publication-staging-server";
import { buildPublicationLocks } from "@/lib/publication-locks";
import { NextResponse } from "next/server";
import { getTeacher, teacherDenied } from "@/lib/teacher";
import { componentScoringEnabled } from "@/lib/component-scoring-server";
import { isUuid } from "@/lib/cbt-types";

const fail = (error: string, status = 400) => NextResponse.json({ error }, { status });
export async function GET(request: Request) {
  const t = await getTeacher();
  if (t.status !== "ok") return teacherDenied(t.status);
  if (!componentScoringEnabled()) return fail("Component scoring is not enabled.", 404);
  const classId = new URL(request.url).searchParams.get("classId");
  if (!isUuid(classId) || !t.allowedClassIds.includes(classId)) return fail("Class access denied.", 403);
  const db = t.db;
  const term = await db.from("terms").select("id,term,session,is_locked").eq("is_active", true).maybeSingle();
  if (term.error || !term.data) return fail("No active term available.", 409);
  const activeTerm = term.data;
  const termId = activeTerm.id;
  const [subjects, students, plans, locks, studentOrder, subjectOrder] = await Promise.all([
    db.from("class_subjects").select("subject_id,position").eq("class_id", classId).order("position"),
    db.from("students").select("id,login_id,name,display_order").eq("class_id",classId).eq("is_active",true).order("display_order",{nullsFirst:false}).order("name").order("id"),
    db.from("dkps_score_plans").select("id,subject_id,ca_mode,exam_mode,combined").eq("term_id",termId).eq("class_id",classId).eq("enabled",true),
    db.from("score_submissions").select("subject_id,status").eq("term_id",termId).eq("class_id",classId).in("status",["pending","approved"]),
    db.from("teacher_student_order").select("student_id,position").eq("teacher_id",t.teacher.id).eq("class_id",classId),
    db.from("teacher_global_subject_order").select("subject_id,position").eq("teacher_id",t.teacher.id),
  ]);
  if ([subjects,students,plans,locks,studentOrder,subjectOrder].some(r=>r.error)) return fail("Could not load component scoring data.",500);
  const allowed = new Set((subjects.data??[]).filter(s=>t.classTeacherIds.includes(classId)||t.subjectLinks.some(l=>l.class_id===classId&&l.subject_id===s.subject_id)).map(s=>s.subject_id));
  const configured = (plans.data??[]).filter(p=>allowed.has(p.subject_id));
  const ids = configured.map(p=>p.id);
  const roster = students.data??[];
  const stuIds = roster.map(s=>s.id);
  const positions = new Map<string,number>((studentOrder.data??[]).map(s=>[s.student_id,s.position]));
  roster.sort((a,b)=>(positions.get(a.id)??Number.MAX_SAFE_INTEGER)-(positions.get(b.id)??Number.MAX_SAFE_INTEGER));
  if (!ids.length) return NextResponse.json({term:activeTerm,students:roster,plans:[],electives:[],marks:[],published:[]});
  const [names, fields] = await Promise.all([
    db.from("subjects").select("id,name").in("id",configured.map(p=>p.subject_id)),
    db.from("dkps_score_plan_components").select("plan_id,component,max_score,source").in("plan_id",ids),
  ]);
  if (names.error||fields.error) return fail("Could not load scoring components.",500);
  // Paginate all row sets that can exceed the Supabase response limit.
  const marks: {plan_id:string;student_id:string;component:string;score:number}[]=[];
  const electives: {student_id:string;subject_id:string}[]=[];
  const publishedRows: PublicationResultRow[]=[];
  for (let offset=0;stuIds.length;offset+=1000) {
    const result=await db.from("dkps_component_scores").select("plan_id,student_id,component,score").in("plan_id",ids).in("student_id",stuIds).order("plan_id").order("student_id").order("component").range(offset,offset+999);
    if(result.error) return fail("Could not load component marks.",500);
    marks.push(...(result.data??[])); if((result.data??[]).length<1000)break;
  }
  for(let offset=0;stuIds.length;offset+=1000){
    const result=await db.from("student_subjects").select("student_id,subject_id").in("student_id",stuIds).order("student_id").order("subject_id").range(offset,offset+999);
    if(result.error)return fail("Could not load electives.",500);
    electives.push(...(result.data??[]));if((result.data??[]).length<1000)break;
  }
  for(let offset=0;roster.length;offset+=1000){
    const result=await db.from("student_results").select(publicationLockColumns()).eq("term_id",termId).in("login_id",roster.map(s=>s.login_id)).order("login_id").range(offset,offset+999).returns<PublicationResultRow[]>();
    if(result.error)return fail("Could not verify published result locks.",500);
    publishedRows.push(...(result.data??[]));if((result.data??[]).length<1000)break;
  }
  const rank=new Map<string,number>((subjectOrder.data??[]).map(s=>[s.subject_id,s.position]));
  const defaultRank=new Map<string,number>((subjects.data??[]).map(s=>[s.subject_id,s.position]));
  const ordered=configured.map(p=>({...p,name:names.data?.find(n=>n.id===p.subject_id)?.name??"Subject",locked:!!activeTerm.is_locked||(locks.data??[]).some(l=>l.subject_id===p.subject_id),fields:(fields.data??[]).filter(f=>f.plan_id===p.id)})).sort((a,b)=>(rank.get(a.subject_id)??Number.MAX_SAFE_INTEGER)-(rank.get(b.subject_id)??Number.MAX_SAFE_INTEGER)||(defaultRank.get(a.subject_id)??0)-(defaultRank.get(b.subject_id)??0));
  return NextResponse.json({term:activeTerm,students:roster,plans:ordered,electives,marks,...buildPublicationLocks(publishedRows)});
}

export async function POST(request: Request) {
  const t=await getTeacher(); if(t.status!=="ok")return teacherDenied(t.status);
  if(!componentScoringEnabled())return fail("Component scoring is not enabled.",404);
  const body=await request.json().catch(()=>null);
  if(!body||!isUuid(body.planId)||!Array.isArray(body.rows)||body.rows.length<1||body.rows.length>400)return fail("Choose 1–400 component changes.");
  const plan=await t.db.from("dkps_score_plans").select("id,class_id,subject_id,term_id,enabled").eq("id",body.planId).maybeSingle();
  if(plan.error)return fail("Could not verify scoring plan.",500);
  const p=plan.data;
  if(body.expectedTermId!==undefined && p?.term_id!==body.expectedTermId)return fail("Academic term changed. Download a fresh workbook.",409);
  if(!p?.enabled||!(t.classTeacherIds.includes(p.class_id)||t.subjectLinks.some(l=>l.class_id===p.class_id&&l.subject_id===p.subject_id)))return fail("Scoring plan access denied.",403);
  // Keep ordinary manual saves on the existing transaction. Use the audited
  // CBT-edit transaction only when a configured CBT field is being changed.
  const fields=await t.db.from("dkps_score_plan_components").select("component,source").eq("plan_id",p.id);
  if(fields.error)return fail("Could not verify scoring fields.",500);
  const cbtFields=new Set((fields.data??[]).filter(f=>f.source==="cbt").map(f=>f.component));
  const editsCbt=body.rows.some((row: {component?: string} | null)=>!!row?.component&&cbtFields.has(row.component));
  const {data,error}=await t.db.rpc(editsCbt?"dkps_save_teacher_scores_and_sync":"dkps_save_manual_and_sync",{p_plan:p.id,p_teacher:t.teacher.id,p_rows:body.rows});
  if(error)return fail(error.message,409);
  return NextResponse.json({saved:Number(data??0)});
}
