import type { SupabaseClient } from "@supabase/supabase-js";
import { componentConfigurationEnabled, componentScoringEnabled } from "@/lib/component-scoring-server";

// Read only. Caller must authenticate and authorize the assessment first.
export async function completionRows(sb: SupabaseClient, assessmentId: string) {
  const result = await sb.from("assessments").select("id,class_id,subject_id,term_id,is_published,is_start_locked,start_at,end_at,opens_at,closes_at").eq("id",assessmentId).maybeSingle();
  if(result.error || !result.data) throw Error("Assessment unavailable");
  const a=result.data;
  if(!a.is_published)return [];
  const roster: {id:string;name:string}[]=[];
  const attempts: {student_id:string;submitted_at:string|null;deadline:string|null;score:number|null}[]=[];
  for(let offset=0;;offset+=200){
    const r=await sb.from("students").select("id,name").eq("class_id",a.class_id).eq("is_active",true).order("id").range(offset,offset+199);
    if(r.error)throw Error("Could not load class roster");
    roster.push(...(r.data??[]));if((r.data??[]).length<200)break;
  }
  for(let offset=0;;offset+=200){
    const r=await sb.from("attempts").select("student_id,submitted_at,deadline,score").eq("assessment_id",a.id).order("id").range(offset,offset+199);
    if(r.error)throw Error("Could not load attempts");
    attempts.push(...(r.data??[]));if((r.data??[]).length<200)break;
  }
  const enrol=new Map<string,Set<string>>();
  for(let i=0;i<roster.length;i+=100){
    const ids=roster.slice(i,i+100).map(s=>s.id);
    for(let offset=0;;offset+=200){
      const r=await sb.from("student_subjects").select("student_id,subject_id").in("student_id",ids).order("student_id").order("subject_id").range(offset,offset+199);
      if(r.error)throw Error("Could not check subject enrolment");
      for(const e of r.data??[]){const set=enrol.get(e.student_id)??new Set<string>();set.add(e.subject_id);enrol.set(e.student_id,set);}
      if((r.data??[]).length<200)break;
    }
  }
  let newAttemptsAllowed=true, configured=false;
  if(componentConfigurationEnabled()||componentScoringEnabled()){
    const p=await sb.from("dkps_score_plans").select("id,enabled").eq("term_id",a.term_id).eq("class_id",a.class_id).eq("subject_id",a.subject_id).maybeSingle();
    if(p.error)throw Error("Could not verify assessment plan");
    if(p.data){
      configured=true;
      if(!componentScoringEnabled()||!p.data.enabled)return [];
      const [binding,term]=await Promise.all([sb.from("dkps_assessment_bindings").select("assessment_id").eq("assessment_id",a.id).eq("plan_id",p.data.id).maybeSingle(),sb.from("terms").select("is_active,is_locked").eq("id",a.term_id).single()]);
      if(binding.error||term.error)throw Error("Could not verify assessment eligibility");
      if(!binding.data)return [];
      newAttemptsAllowed=!!term.data?.is_active&&!term.data?.is_locked;
    }
  }
  const byStudent=new Map<string,(typeof attempts)[number]>();
  for(const t of attempts){const prior=byStudent.get(t.student_id);if(!prior||(!prior.submitted_at&&t.submitted_at))byStudent.set(t.student_id,t);}
  const now=Date.now();
  return roster.filter(s=>{
    const subjects=enrol.get(s.id);
    return (!subjects?.size||subjects.has(a.subject_id)) && (!configured||newAttemptsAllowed||byStudent.has(s.id));
  }).map(s=>{
    const t=byStudent.get(s.id);
    const end=a.end_at??a.closes_at, start=a.start_at??a.opens_at;
    const status=t?.submitted_at?(t.score===null?"Awaiting marking":"Completed"):t?(t.deadline&&new Date(t.deadline).getTime()>now?"In progress":"Overdue"):a.is_start_locked?"Locked":end&&new Date(end).getTime()<now?"Closed":start&&new Date(start).getTime()>now?"Upcoming":"Not started";
    return {studentId:s.id,student:s.name,status};
  });
}
