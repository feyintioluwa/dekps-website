import type { SupabaseClient } from "@supabase/supabase-js";

// Server-side rollout switch. Do not enable before the activation migration.
export const componentScoringEnabled = () => process.env.DKPS_COMPONENT_SCORING === "true";

export async function submitAssessment(db: SupabaseClient, attemptId: string, studentId: string) {
  if (!componentScoringEnabled()) return db.rpc("cbt_submit", { p_attempt: attemptId });
  return db.rpc("dkps_submit_cbt_v2", { p_attempt: attemptId, p_student: studentId });
}

// Configuration rollout is separate from scoring activation. Both default off.
export const componentConfigurationEnabled = () => process.env.DKPS_COMPONENT_CONFIGURATION === "true";
export function boundCbtFormat(kind: unknown, max: unknown) {
  if(kind === "obj" && Number(max)===20) return {kind:"exam",max:20};
  if(kind === "combined" && Number(max)===100) return {kind:"combined",max:100};
  if(kind === "exam" && Number(max)===60) return {kind:"exam",max:60};
  if(kind === "test1" && (Number(max)===20||Number(max)===40))return {kind:"test1",max:Number(max)};
  return null;
}
export async function isBoundAssessment(db:SupabaseClient,id:string){
  if(!componentConfigurationEnabled()&&!componentScoringEnabled())return false;
  const r=await db.from("dkps_assessment_bindings").select("assessment_id").eq("assessment_id",id).maybeSingle();
  if(r.error)throw Error("Could not verify assessment binding.");return !!r.data;
}
