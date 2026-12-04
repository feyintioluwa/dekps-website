import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { componentScoringEnabled } from "@/lib/component-scoring-server";

/** Called only after existing student/teacher/admin authorization.
 * The SQL function rechecks deadlines, answers, term and score conflicts. */
export async function finalizeOverdue(db:SupabaseClient,assessmentId:string,studentId?:string){
  let query=db.from("attempts").select("id,student_id").eq("assessment_id",assessmentId).is("submitted_at",null).lt("deadline",new Date(Date.now()-15000).toISOString()).order("id");
  if(studentId)query=query.eq("student_id",studentId);
  const {data,error}=await query.limit(200);
  if(error)throw Error("Could not check overdue attempts.");
  let finalized=0,skipped=0,failed=0;
  for(const row of data??[]){
    const r=await db.rpc("dkps_recover_overdue_attempt",{p_attempt:row.id,p_student:row.student_id,p_component_aware:componentScoringEnabled()});
    if(r.error){failed++;console.error("Overdue CBT recovery failed",r.error.code);}
    else if(r.data===true)finalized++;
    else skipped++;
  }
  return {finalized,skipped,failed};
}
