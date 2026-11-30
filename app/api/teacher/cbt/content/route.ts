import { getTeacher,teacherDenied } from "@/lib/teacher";
import { handleQuestionContent,isCbtId } from "@/lib/cbt-question-content";
export async function POST(request:Request) {
  const auth=await getTeacher();
  if(auth.status!=="ok") return teacherDenied(auth.status);
  const form=await request.formData().catch(()=>null);
  const id=form?.get("assessmentId");
  if(!form||!isCbtId(id)) return Response.json({error:"Invalid assessment"},{status:400});
  const a=await auth.db.from("assessments").select("class_id,subject_id").eq("id",id).maybeSingle();
  if(a.error||!a.data) return Response.json({error:"Assessment unavailable"},{status:404});
  const assessment=a.data;
  if(!auth.subjectLinks.some(l=>l.class_id===assessment.class_id&&l.subject_id===assessment.subject_id)){
    if(!auth.classTeacherIds.includes(a.data.class_id)) return Response.json({error:"Not allowed"},{status:403});
    const link=await auth.db.from("class_subjects").select("class_id").eq("class_id",a.data.class_id).eq("subject_id",a.data.subject_id).maybeSingle();
    if(link.error||!link.data) return Response.json({error:"Not allowed"},{status:403});
  }
  return handleQuestionContent(auth.db,form,id);
}
