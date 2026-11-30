"use client";
import {useMemo,useState} from "react";
import "./teacher-assessment-groups.css";

type Opt={id:string;name:string};
type Assessment={id:string;class_id:string;subject_id:string;term_id:string;kind:string;max_score:number;duration_minutes:number;is_published:boolean};
type Link={class_id:string;subject_id:string};
type SubjectGroup={key:string;name:string;subjectIds:string[];classes:{id:string;name:string;subjectIds:string[];assessments:Assessment[]}[]};
type Props={
  assessments:Assessment[];classes:Opt[];subjects:Opt[];links:Link[];terms:Opt[];
  selected:string;disabled:boolean;
  onOpen:(id:string,mode:"questions"|"results"|"manage")=>void;
  onCreate:(classId:string,subjectId:string)=>void;
};
const normalize=(value:string)=>value.trim().normalize("NFKC").replace(/\s+/g," ").toLocaleLowerCase();

export default function TeacherAssessmentGroups({assessments,classes,subjects,links,terms,selected,disabled,onOpen,onCreate}:Props){
  const [termId,setTermId]=useState("");
  const groups=useMemo<SubjectGroup[]>(()=>{
    const byName=new Map<string,{name:string;subjectIds:Set<string>}>();
    const subjectById=new Map(subjects.map(s=>[s.id,s]));
    for(const link of links){
      const subject=subjectById.get(link.subject_id);
      if(!subject)continue;
      const key=normalize(subject.name);
      if(!key)continue;
      const group=byName.get(key)??{name:subject.name.trim(),subjectIds:new Set<string>()};
      group.subjectIds.add(subject.id);byName.set(key,group);
    }
    const uniqueAssessments=Array.from(new Map(assessments.map(a=>[a.id,a])).values());
    return Array.from(byName.entries()).map(([key,group])=>{
      const ids=Array.from(group.subjectIds);
      const classIds=Array.from(new Set(links.filter(l=>ids.includes(l.subject_id)).map(l=>l.class_id)));
      const groupedClasses=classIds.map(classId=>{
        const classSubjectIds=Array.from(new Set(links.filter(l=>l.class_id===classId&&ids.includes(l.subject_id)).map(l=>l.subject_id)));
        const items=uniqueAssessments.filter(a=>a.class_id===classId&&classSubjectIds.includes(a.subject_id)&&(!termId||a.term_id===termId));
        return {id:classId,name:classes.find(c=>c.id===classId)?.name??"Class",subjectIds:classSubjectIds,assessments:items};
      }).filter(c=>classes.some(x=>x.id===c.id)).sort((a,b)=>a.name.localeCompare(b.name));
      return {key,name:group.name,subjectIds:ids,classes:groupedClasses};
    }).filter(g=>g.classes.length>0).sort((a,b)=>a.name.localeCompare(b.name));
  },[assessments,classes,subjects,links,termId]);
  const total=groups.reduce((n,g)=>n+g.classes.reduce((m,c)=>m+c.assessments.length,0),0);
  const termName=(id:string)=>terms.find(t=>t.id===id)?.name??"Academic term";
  return <section className="teacher-assessment-groups" aria-label="Assessments grouped by subject">
    <div className="teacher-assessment-groups__head">
      <div><h2>My assessments</h2><p>Choose a subject, then a class, to see the tests and examinations you have created.</p></div>
      <label>Academic term<select value={termId} onChange={e=>setTermId(e.target.value)}><option value="">All terms</option>{terms.map(t=><option key={t.id} value={t.id}>{t.name}</option>)}</select></label>
    </div>
    <div className="teacher-assessment-groups__summary">{groups.length} subject{groups.length===1?"":"s"} <span>·</span> {total} assessment{total===1?"":"s"}</div>
    {!groups.length?<div className="teacher-assessment-groups__empty">No assigned subjects are available for assessment management.</div>:groups.map(group=>{
      const groupAssessments=group.classes.reduce((n,c)=>n+c.assessments.length,0);
      const selectedInGroup=group.classes.some(c=>c.assessments.some(a=>a.id===selected));
      return <details className="teacher-assessment-groups__subject" key={group.key} open={selectedInGroup}>
        <summary>
          <span className="teacher-assessment-groups__subject-name">{group.name}</span>
          <span className="teacher-assessment-groups__meta">{group.classes.length} class{group.classes.length===1?"":"es"} <span>·</span> {groupAssessments} assessment{groupAssessments===1?"":"s"}</span>
          <span className="teacher-assessment-groups__chevron" aria-hidden="true">⌄</span>
        </summary>
        <div className="teacher-assessment-groups__subject-body">
          {group.classes.map(classGroup=>{
            const selectedHere=classGroup.assessments.some(a=>a.id===selected);
            return <details className="teacher-assessment-groups__class" key={classGroup.id} open={selectedHere}>
              <summary><span>{classGroup.name}</span><span className="teacher-assessment-groups__meta">{classGroup.assessments.length} assessment{classGroup.assessments.length===1?"":"s"}</span><span className="teacher-assessment-groups__chevron" aria-hidden="true">⌄</span></summary>
              <div className="teacher-assessment-groups__class-body">
                <div className="teacher-assessment-groups__class-actions">
                  <span>Assessments for {classGroup.name}</span>
                  <button type="button" disabled={disabled||classGroup.subjectIds.length!==1} title={classGroup.subjectIds.length!==1?"Duplicate subject records need review in Manage Subjects":""} onClick={()=>onCreate(classGroup.id,classGroup.subjectIds[0])}>+ Create assessment</button>
                </div>
                {classGroup.subjectIds.length>1&&<p className="teacher-assessment-groups__duplicate-note">More than one matching subject record is assigned to this class. Review the duplicates in Manage Subjects before creating a new assessment.</p>}
                {!classGroup.assessments.length?<p className="teacher-assessment-groups__empty-inline">No assessments created for this class yet.</p>:classGroup.assessments.map(a=><article className={`teacher-assessment-groups__assessment ${selected===a.id?"is-selected":""}`} key={a.id}>
                  <div className="teacher-assessment-groups__assessment-copy">
                    <strong>{a.kind==="exam"?"Examination":a.kind==="test2"?"Test 2":a.kind==="combined"?"Combined assessment":"Test"}</strong>
                    <span>{termName(a.term_id)} · {a.max_score} marks · {a.duration_minutes} min</span>
                  </div>
                  <span className={`teacher-assessment-groups__status ${a.is_published?"is-published":"is-draft"}`}>{a.is_published?"Published":"Draft"}</span>
                  <button type="button" disabled={disabled} aria-pressed={selected===a.id} onClick={()=>onOpen(a.id,"manage")}>{selected===a.id?"Selected":"Manage"}</button>
                </article>)}
              </div>
            </details>;
          })}
        </div>
      </details>;
    })}
  </section>;
}
