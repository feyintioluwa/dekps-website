import { uploadCbtImage } from "@/lib/cbt-images";
import { NextResponse } from "next/server";

const fail = (error: string, status = 400) => NextResponse.json({error}, {status});
import { getTeacher, teacherDenied } from "@/lib/teacher";
export async function POST(request: Request) {
  const auth = await getTeacher();
  if (auth.status !== "ok") return teacherDenied(auth.status);
  const db = auth.db;
  const form = await request.formData().catch(() => null);
  const id = form?.get("assessmentId");
  const file = form?.get("image");
  if (typeof id !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id) || !(file instanceof File)) return fail("Choose an assessment and image");
  const {data:assessment,error} = await db.from("assessments").select("id,class_id,subject_id,is_published").eq("id",id).maybeSingle();
  if (error) return fail("Could not verify assessment",500);
  if (!assessment) return fail("Assessment not found",404);
  const assigned = auth.subjectLinks.some(l => l.class_id === assessment.class_id && l.subject_id === assessment.subject_id);
  if (!assigned) {
    if (!auth.classTeacherIds.includes(assessment.class_id)) return fail("Assessment not found",404);
    const link = await db.from("class_subjects").select("class_id").eq("class_id",assessment.class_id).eq("subject_id",assessment.subject_id).maybeSingle();
    if (link.error || !link.data) return fail("Assessment not found",404);
  }
  if (assessment.is_published) return fail("Unpublish the assessment before uploading images",409);
  const attempts = await db.from("attempts").select("id",{count:"exact",head:true}).eq("assessment_id",id);
  if (attempts.error || attempts.count === null) return fail("Could not verify assessment attempts",500);
  if (attempts.count > 0) return fail("Students have already started this assessment",409);
  try {
    const path = await uploadCbtImage(db,id,file);
    return NextResponse.json({path});
  } catch (e) {
    return fail(e instanceof Error ? e.message : "Upload failed");
  }
}
