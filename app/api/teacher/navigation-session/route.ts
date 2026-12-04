import {NextResponse} from "next/server";
import {getTeacher,teacherDenied} from "@/lib/teacher";
export async function GET(){
 const t=await getTeacher();
 if(t.status!=="ok")return teacherDenied(t.status);
 return NextResponse.json({teacher:{email:t.teacher.email}},{headers:{"Cache-Control":"private, no-store"}});
}
