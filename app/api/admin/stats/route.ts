import { NextResponse } from "next/server";
import { adminClient } from "@/lib/admin";

export async function GET(request: Request) {
  const c = adminClient(request);
  if ("error" in c) return NextResponse.json({ error: c.error }, { status: c.status });
  const { sb } = c;
  const count = async (q: PromiseLike<{ count: number | null;error:unknown }>) => {const r=await q;if(r.error||r.count===null)throw Error("Count unavailable");return r.count;};
  try{
    const [students,classes,teachers,results,assessments,attempts,terms]=await Promise.all([
      count(sb.from("students").select("id",{count:"exact",head:true}).eq("is_active",true)),
      count(sb.from("classes").select("id",{count:"exact",head:true})),
      count(sb.from("teachers").select("id",{count:"exact",head:true}).eq("is_active",true)),
      count(sb.from("student_results").select("id",{count:"exact",head:true})),
      count(sb.from("assessments").select("id",{count:"exact",head:true})),
      count(sb.from("attempts").select("id",{count:"exact",head:true}).not("submitted_at","is",null)),
      sb.from("terms").select("id,session,term,is_active,is_locked,is_published").order("session",{ascending:false})
    ]);
    if(terms.error)throw terms.error;
    const active=terms.data?.find(t=>t.is_active)??null;
    const requested=new URL(request.url).searchParams.get("termId");
    const term=requested?terms.data?.find(t=>t.id===requested):active;
    if(requested&&!term)return NextResponse.json({error:"Unknown academic term"},{status:400});
    let currentStats=null;
    if(term){
      const [termResults,termAssessments,submitted,published]=await Promise.all([
        count(sb.from("student_results").select("id",{count:"exact",head:true}).eq("term_id",term.id)),
        count(sb.from("assessments").select("id",{count:"exact",head:true}).eq("term_id",term.id)),
        count(sb.from("attempts").select("id,assessments!inner(term_id)",{count:"exact",head:true}).eq("assessments.term_id",term.id).not("submitted_at","is",null)),
        count(sb.from("assessments").select("id",{count:"exact",head:true}).eq("term_id",term.id).eq("is_published",true))
      ]);
      currentStats={results:termResults,assessments:termAssessments,attempts:submitted,published};
    }
    return NextResponse.json({students,classes,teachers,results,assessments,attempts,terms:terms.data??[],active,term:term??null,currentStats},{headers:{"Cache-Control":"private, no-store"}});
  }catch(error){console.error("Admin dashboard statistics unavailable",error);return NextResponse.json({error:"Could not load school statistics. Please retry."},{status:500});}
}
