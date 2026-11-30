import { adminClient } from "@/lib/admin";
import { handleQuestionContent,isCbtId } from "@/lib/cbt-question-content";
export async function POST(request:Request) {
  const auth=adminClient(request);
  if("error" in auth) return Response.json({error:auth.error},{status:auth.status});
  const form=await request.formData().catch(()=>null);
  const id=form?.get("assessmentId");
  if(!form||!isCbtId(id)) return Response.json({error:"Invalid assessment"},{status:400});
  const a=await auth.sb.from("assessments").select("id").eq("id",id).maybeSingle();
  if(a.error||!a.data) return Response.json({error:"Assessment unavailable"},{status:404});
  return handleQuestionContent(auth.sb,form,id);
}
