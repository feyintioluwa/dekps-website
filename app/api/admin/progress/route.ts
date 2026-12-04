import { NextResponse } from "next/server";
import { adminClient } from "@/lib/admin";
import { componentScoringEnabled } from "@/lib/component-scoring-server";

type Pair={class_id:string;subject_id:string};
type TeacherLink=Pair&{teacher_id:string};
type Named={id:string;name:string};
type Student={id:string;class_id:string;name:string};
type Enrollment={student_id:string;subject_id:string};
type Score={student_id:string;subject_id:string;kind:string;score:number|null};
type Plan=Pair&{id:string};
type Field={plan_id:string;component:string;max_score:number};
type Mark={plan_id:string;student_id:string;component:string;score:number};
const pair=(c:string,s:string)=>c+"|"+s;
async function pages<T>(query:(a:number,b:number)=>PromiseLike<{data:T[]|null;error:unknown}>){
 const rows:T[]=[];
 for(let n=0;;n+=500){const r=await query(n,n+499);if(r.error)throw r.error;rows.push(...r.data??[]);if((r.data?.length??0)<500)return rows;}
}
export async function GET(request:Request){
 const c=adminClient(request);if("error" in c)return NextResponse.json({error:c.error},{status:c.status});
 const db=c.sb;
 try{
  const terms=await db.from("terms").select("id,is_active");
  if(terms.error)throw terms.error;
  const requested=new URL(request.url).searchParams.get("termId");
  const term=terms.data?.find(t=>requested?t.id===requested:t.is_active);
  if(requested&&!term)return NextResponse.json({error:"Unknown academic term"},{status:400});
  if(!term)return NextResponse.json({termId:null,items:[],teachers:[],required:0,completed:0});
  const [classes,subjects,teachers,links,students,enrolled,scores]=await Promise.all([
    pages<Named>((a,b)=>db.from("classes").select("id,name").order("id").range(a,b)),
    pages<Named>((a,b)=>db.from("subjects").select("id,name").order("id").range(a,b)),
    pages<Named>((a,b)=>db.from("teachers").select("id,name").eq("is_active",true).order("id").range(a,b)),
    pages<TeacherLink>((a,b)=>db.from("teacher_subjects").select("teacher_id,class_id,subject_id").order("teacher_id").order("class_id").order("subject_id").range(a,b)),
    pages<Student>((a,b)=>db.from("students").select("id,class_id,name").eq("is_active",true).order("id").range(a,b)),
    pages<Enrollment>((a,b)=>db.from("student_subjects").select("student_id,subject_id").order("student_id").order("subject_id").range(a,b)),
    pages<Score>((a,b)=>db.from("scores").select("student_id,subject_id,kind,score").eq("term_id",term.id).in("kind",["test1","exam"]).order("student_id").order("subject_id").order("kind").range(a,b))
  ]);
  const plans=componentScoringEnabled()?await pages<Plan>((a,b)=>db.from("dkps_score_plans").select("id,class_id,subject_id").eq("term_id",term.id).eq("enabled",true).order("id").range(a,b)):[];
  const fields:Field[]=[],marks:Mark[]=[];
  for(let i=0;i<plans.length;i+=50){const ids=plans.slice(i,i+50).map(p=>p.id);const [f,m]=await Promise.all([
    pages<Field>((a,b)=>db.from("dkps_score_plan_components").select("plan_id,component,max_score").in("plan_id",ids).order("plan_id").order("component").range(a,b)),
    pages<Mark>((a,b)=>db.from("dkps_component_scores").select("plan_id,student_id,component,score").in("plan_id",ids).order("plan_id").order("student_id").order("component").range(a,b))
  ]);fields.push(...f);marks.push(...m);}
  const activeIds=new Set(teachers.map(t=>t.id)),classNames=new Map(classes.map(c=>[c.id,c.name])),subjectNames=new Map(subjects.map(s=>[s.id,s.name]));
  const enrollment=new Map<string,Set<string>>();
  for(const e of enrolled){const set=enrollment.get(e.student_id)??new Set<string>();set.add(e.subject_id);enrollment.set(e.student_id,set);}
  const saved=new Set(scores.filter(s=>s.score!==null).map(s=>s.student_id+"|"+s.subject_id+"|"+s.kind));
  const planMap=new Map(plans.map(p=>[pair(p.class_id,p.subject_id),p.id]));
  const markMap=new Map(marks.map(m=>[m.plan_id+"|"+m.student_id+"|"+m.component,m.score]));
  const pairs=new Map<string,TeacherLink[]>();
  for(const l of links){if(!activeIds.has(l.teacher_id))continue;const k=pair(l.class_id,l.subject_id);pairs.set(k,[...pairs.get(k)??[],l]);}
  const items=[...pairs.entries()].map(([k,ls])=>{
    const {class_id,subject_id}=ls[0];
    const roster=students.filter(s=>s.class_id===class_id&&(!enrollment.get(s.id)?.size||enrollment.get(s.id)?.has(subject_id)));
    const plan=planMap.get(k),components=fields.filter(f=>f.plan_id===plan);
    if(plan&&!components.length)throw Error("Configured score plan has no components");
    let required=0,completed=0;
    const outstanding=roster.flatMap(s=>{
      const missing:string[]=[];
      if(plan){for(const f of components){required++;const m=markMap.get(plan+"|"+s.id+"|"+f.component);if(m!==undefined&&Number.isInteger(m)&&m>=0&&m<=f.max_score)completed++;else missing.push(f.component);}}
      else for(const kind of ["test1","exam"]){required++;if(saved.has(s.id+"|"+subject_id+"|"+kind))completed++;else missing.push(kind==="test1"?"CA":"Exam");}
      return missing.length?[{name:s.name,missing}]:[];
    });
    return {classId:class_id,subjectId:subject_id,className:classNames.get(class_id)??"Class",subjectName:subjectNames.get(subject_id)??"Subject",teacherIds:[...new Set(ls.map(l=>l.teacher_id))],required,completed,outstanding};
  });
  const required=items.reduce((n,r)=>n+r.required,0),completed=items.reduce((n,r)=>n+r.completed,0);
  return NextResponse.json({termId:term.id,items,teachers,required,completed},{headers:{"Cache-Control":"private, no-store"}});
 }catch(e){console.error("Admin score monitoring unavailable",e);return NextResponse.json({error:"Could not load score entry progress."},{status:500});}
}
