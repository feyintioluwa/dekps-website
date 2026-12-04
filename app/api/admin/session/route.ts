import {NextResponse} from "next/server";
import {adminClient} from "@/lib/admin";

export async function GET(request:Request){
 const c=adminClient(request);
 if("error" in c)return NextResponse.json({error:c.error},{status:c.status});
 return NextResponse.json({ok:true},{headers:{"Cache-Control":"private, no-store"}});
}
