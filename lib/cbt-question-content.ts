import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import { uploadCbtImage } from "@/lib/cbt-images";

export const isCbtId = (v: unknown): v is string => typeof v === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
export async function signQuestionImage(db: SupabaseClient, path: string | null, seconds: number) {
  if (!path) return null;
  if (!/^[0-9a-f-]{36}\/[0-9a-f-]{36}\.(png|jpg|webp)$/i.test(path)) throw new Error("Invalid stored image reference");
  const { data, error } = await db.storage.from("cbt-images").createSignedUrl(path, Math.max(1, Math.min(36000, Math.ceil(seconds))));
  if (error || !data?.signedUrl) throw new Error("Could not load question image");
  return data.signedUrl;
}
const fail = (error:string,status=400) => NextResponse.json({error},{status});
export async function handleQuestionContent(db: SupabaseClient, form: FormData, id: string) {
  const action = form.get("action");
  if (action === "load") {
    const direct = await db.from("questions").select("id").eq("assessment_id",id);
    const links = await db.from("exam_questions").select("question_id").eq("exam_id",id);
    if (direct.error || links.error) return fail("Could not load question references",500);
    const ids = [...new Set([...(direct.data??[]).map(q=>q.id),...(links.data??[]).map(q=>q.question_id)])];
    if (!ids.length) return NextResponse.json({items:[]});
    const rows = await db.from("questions").select("id,image_path,passage_text").in("id",ids);
    if (rows.error) return fail("Question content is unavailable. Check the deferred SQL migration.",503);
    try {
      const items = await Promise.all((rows.data??[]).map(async q=>({id:q.id,passage_text:q.passage_text,image_url:await signQuestionImage(db,q.image_path,900)})));
      return NextResponse.json({items});
    } catch { return fail("Could not load question images",500); }
  }
  if (action !== "save") return fail("Invalid action");
  let ids: unknown;
  try { ids=JSON.parse(String(form.get("questionIds")??"")); } catch { return fail("Invalid question selection"); }
  if (!Array.isArray(ids)||!ids.length||ids.length>200||!ids.every(isCbtId)||new Set(ids).size!==ids.length) return fail("Invalid question selection");
  const passage = form.get("passage");
  const setPassage = typeof passage === "string";
  if (setPassage && passage.length>12000) return fail("Passage must be at most 12000 characters");
  const file = form.get("image");
  const remove = form.get("removeImage")==="true";
  const setImage = file instanceof File || remove;
  if ((!setPassage&&!setImage)||(setImage&&ids.length!==1)||(file instanceof File&&remove)) return fail("Invalid content changes");
  const a = await db.from("assessments").select("is_published").eq("id",id).maybeSingle();
  const own = await db.from("questions").select("id").eq("assessment_id",id).in("id",ids);
  const attempts = await db.from("attempts").select("id",{count:"exact",head:true}).eq("assessment_id",id);
  const links = await db.from("exam_questions").select("question_id",{count:"exact",head:true}).in("question_id",ids);
  if(a.error||own.error||attempts.error||links.error||attempts.count===null||links.count===null) return fail("Could not verify draft",500);
  if(!a.data||a.data.is_published||own.data?.length!==ids.length||attempts.count||links.count) return fail("Only unused draft questions not linked to an exam can be changed",409);
  let imagePath:string|null=null;
  try {
    if(file instanceof File) imagePath=await uploadCbtImage(db,id,file);
    const result=await db.rpc("dkps_save_question_content",{p_assessment_id:id,p_question_ids:ids,p_set_passage:setPassage,p_passage:setPassage?passage:null,p_set_image:setImage,p_image_path:imagePath});
    if(result.error) {
      if(imagePath) await db.storage.from("cbt-images").remove([imagePath]);
      return fail("Could not save content. Check migration and draft status.",409);
    }
    return NextResponse.json({saved:result.data});
  } catch(e) { return fail(e instanceof Error?e.message:"Could not save content"); }
}
