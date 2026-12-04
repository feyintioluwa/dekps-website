import {NextResponse} from "next/server";
import {getTeacher,teacherDenied} from "@/lib/teacher";
import {completionRows} from "@/lib/cbt-completion";

export const maxDuration=60;
export async function GET(){
 const t=await getTeacher();
 if(t.status!=="ok")return teacherDenied(t.status);
 const db=t.db;
 try{
  const [term,shared]=await Promise.all([
   db.from("terms").select("id").eq("is_active",true).limit(1),
   t.classTeacherIds.length?db.from("class_subjects").select("class_id,subject_id").in("class_id",t.classTeacherIds):Promise.resolve({data:[],error:null})
  ]);
  if(term.error||shared.error)throw Error("Could not verify term or assignments");
  const termId=term.data?.[0]?.id;
  if(!termId)return NextResponse.json({required:0,completed:0,pendingStudents:0,noActiveTerm:true},{headers:{"Cache-Control":"private, no-store"}});
  // Same scope as the authenticated teacher CBT completion endpoint.
  const pairs=[...t.subjectLinks,...(shared.data??[])];
  const allowed=new Set(pairs.map(p=>p.class_id+"|"+p.subject_id));
  const classIds=[...new Set(pairs.map(p=>p.class_id))];
  const targets:string[]=[];
  if(classIds.length)for(let offset=0;;offset+=200){
    const r=await db.from("assessments").select("id,class_id,subject_id").eq("term_id",termId).eq("is_published",true).in("kind",["exam","combined"]).in("class_id",classIds).order("id").range(offset,offset+199);
    if(r.error)throw r.error;
    for(const a of r.data??[])if(allowed.has(a.class_id+"|"+a.subject_id))targets.push(a.id);
    if((r.data??[]).length<200)break;
  }
  let required=0,completed=0;
  const outstanding=new Set<string>();
  for(let i=0;i<targets.length;i+=4){
    const rows=(await Promise.all(targets.slice(i,i+4).map(id=>completionRows(db,id)))).flat();
    required+=rows.length;
    for(const row of rows){if(row.status==="Completed"||row.status==="Awaiting marking")completed++;else outstanding.add(row.studentId);}
  }
  return NextResponse.json({required,completed,pendingStudents:outstanding.size,assessmentCount:targets.length},{headers:{"Cache-Control":"private, no-store"}});
 }catch(e){console.error("Teacher exam summary unavailable",e);return NextResponse.json({error:"Could not load exam progress."},{status:500});}
}
