import {NextResponse} from "next/server";
import {adminClient} from "@/lib/admin";
export async function GET(request:Request){
 const c=adminClient(request);
 if("error" in c)return NextResponse.json({error:c.error},{status:c.status});
 const [term,corrections]=await Promise.all([
  c.sb.from("terms").select("id,session,term,is_active,is_locked,is_published").eq("is_active",true).limit(1),
  c.sb.from("published_score_corrections").select("id",{count:"exact",head:true}).eq("status","pending")
 ]);
 const current=term.error?null:term.data?.[0]??null;
 const approvals=current?await c.sb.from("score_submissions").select("id",{count:"exact",head:true}).eq("term_id",current.id).eq("status","submitted"):null;
 return NextResponse.json({current,termError:!!term.error,corrections:corrections.error?null:corrections.count,approvals:approvals?.error?null:approvals?.count??null},{headers:{"Cache-Control":"private, no-store"}});
}
