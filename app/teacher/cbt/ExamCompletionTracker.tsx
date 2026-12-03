"use client";
import { useEffect, useMemo, useState } from "react";
import { assessmentLabel, type Assessment, type Option } from "./AssessmentLanding";

type Entry = { studentId:string; student:string; status:string; assessmentId:string; classId:string; subjectId:string; exam:string };
const completed=(r:Entry)=>r.status==="Completed"||r.status==="Awaiting marking";
const csvCell=(value:string)=>'"'+(/^[=+@\-\t\r]/.test(value)?"'":"")+value.replace(/"/g,'""')+'"';

export default function ExamCompletionTracker({assessments,classes,subjects,termId,load,onOpen}:{assessments:Assessment[];classes:Option[];subjects:Option[];termId:string;load:(id:string)=>Promise<{studentId:string;student:string;status:string}[]>;onOpen:(id:string,results?:boolean)=>void}){
  const [open,setOpen]=useState(false),[mode,setMode]=useState<"student"|"exam">("student");
  const [classId,setClassId]=useState(""),[subjectId,setSubjectId]=useState(""),[status,setStatus]=useState("pending"),[query,setQuery]=useState("");
  const [data,setData]=useState<Entry[]>([]),[loading,setLoading]=useState(false),[error,setError]=useState(""),[refresh,setRefresh]=useState(0),[updated,setUpdated]=useState("");
  const targets=useMemo(()=>assessments.filter(a=>a.is_published&&a.term_id===termId&&(!classId||a.class_id===classId)&&(!subjectId||a.subject_id===subjectId)),[assessments,termId,classId,subjectId]);
  const targetKey=targets.map(a=>a.id).sort().join(",");
  // Refresh only while visible. Bounded concurrency prevents flooding the APIs.
  useEffect(()=>{
    if(!open||!termId)return;
    let cancelled=false;
    const run=async()=>{
      setLoading(true);setError("");
      try{
        const all:Entry[]=[];
        for(let i=0;i<targets.length;i+=4){
          if(cancelled)return;
          const batch=await Promise.all(targets.slice(i,i+4).map(async a=>(await load(a.id)).map(r=>({...r,assessmentId:a.id,classId:a.class_id,subjectId:a.subject_id,exam:assessmentLabel(a)}))));
          all.push(...batch.flat());
        }
        if(!cancelled){setData(all);setUpdated(new Date().toLocaleTimeString());}
      }catch(e){if(!cancelled){setData([]);setUpdated("");setError(e instanceof Error?e.message:"Unable to load completion data");}}
      finally{if(!cancelled)setLoading(false);}
    };
    setData([]);setUpdated("");void run();
    return()=>{cancelled=true;};
    // Stable target IDs identify the query; load is the authenticated portal callback.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[open,termId,targetKey,refresh]);
  useEffect(()=>{if(!open||!termId||loading)return;const timer=window.setTimeout(()=>setRefresh(v=>v+1),60000);return()=>window.clearTimeout(timer);},[open,termId,loading,refresh]);
  const name=(list:Option[],id:string)=>list.find(x=>x.id===id)?.name??"Unknown";
  const filtered=data.filter(r=>(status==="all"||(status==="pending"?!completed(r):status==="submitted"?completed(r):r.status===status))&&(!query.trim()||[r.student,name(classes,r.classId),name(subjects,r.subjectId),r.exam].join(" ").toLowerCase().includes(query.trim().toLowerCase())));
  const groups=new Map<string,Entry[]>();
  for(const row of filtered){const key=mode==="student"?row.studentId:row.assessmentId;const list=groups.get(key)??[];list.push(row);groups.set(key,list);}
  const done=data.filter(completed).length, pending=data.length-done;
  const pendingStudents=new Set(data.filter(r=>!completed(r)).map(r=>r.studentId)).size;
  function download(){
    const lines=[["Student","Class","Subject","Assessment","Status"],...filtered.map(r=>[r.student,name(classes,r.classId),name(subjects,r.subjectId),r.exam,r.status])];
    const url=URL.createObjectURL(new Blob(["\uFEFF"+lines.map(line=>line.map(csvCell).join(",")).join("\r\n")],{type:"text/csv;charset=utf-8"}));
    const a=document.createElement("a");a.href=url;a.download="dkps-exam-completion.csv";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  return <section className="dk-cbt-card dk-completion">
    <button type="button" className="tch-btn" aria-expanded={open} onClick={()=>setOpen(v=>!v)}>{open?"Hide Exam Completion Tracker":"Exam Completion Tracker"}</button>
    {open&&<div className="dk-completion-body">
      <h2>Exam Completion Tracker</h2>
      <p>Published assessments for the selected term, using current active class rosters and subject enrolment. Submitted written responses count as completed attempts.</p>
      {!termId?<p>Select an academic term above.</p>:<>
      <div className="dk-completion-filters">
        <label>Class<select value={classId} onChange={e=>setClassId(e.target.value)}><option value="">All classes</option>{classes.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
        <label>Subject<select value={subjectId} onChange={e=>setSubjectId(e.target.value)}><option value="">All subjects</option>{subjects.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
      </div>
      {loading?<p role="status">Loading completion records…</p>:error?<p role="alert">{error} <button onClick={()=>setRefresh(v=>v+1)}>Retry</button></p>:<>
      <div className="dk-completion-stats"><div>Expected exams<strong>{data.length}</strong></div><div>Submitted<strong>{done}</strong></div><div>Pending exams<strong>{pending}</strong></div></div>
      <p><strong>{pendingStudents}</strong> students with outstanding exams in this selection.</p>
      <progress aria-label="Exam completion" max={data.length||1} value={done}/><small>{data.length?Math.round(done/data.length*100):0}% complete · {targets.length} published assessments {updated&&"· Updated "+updated}</small>
      <div className="dk-completion-filters"><button type="button" aria-pressed={mode==="student"} onClick={()=>setMode("student")}>By student</button><button type="button" aria-pressed={mode==="exam"} onClick={()=>setMode("exam")}>By examination</button><label>Status<select value={status} onChange={e=>setStatus(e.target.value)}>{["pending","all","submitted","Not started","In progress","Overdue","Locked","Closed","Upcoming","Awaiting marking","Completed"].map(s=><option key={s} value={s}>{s}</option>)}</select></label><label>Search<input type="search" value={query} onChange={e=>setQuery(e.target.value)} placeholder="Student, subject or class"/></label></div>
      <div className="dk-completion-filters"><button type="button" onClick={()=>setRefresh(v=>v+1)}>Refresh</button><button type="button" disabled={!filtered.length} onClick={download}>Export filtered CSV</button></div>
      <div className="dk-completion-list">{!groups.size&&<p>No matching records.</p>}{Array.from(groups).map(([id,rows])=><details key={id} className="dk-qm-question"><summary><strong>{mode==="student"?rows[0].student:name(subjects,rows[0].subjectId)+" · "+rows[0].exam}</strong><small>{name(classes,rows[0].classId)} · {rows.length} record(s)</small></summary>{rows.map(r=><div className="dk-completion-row" key={r.studentId+":"+r.assessmentId}><span>{mode==="student"?name(subjects,r.subjectId)+" · "+r.exam:r.student}</span><strong>{r.status}</strong></div>)}{mode==="exam"&&<button type="button" onClick={()=>onOpen(id,true)}>View results</button>}</details>)}</div>
      </>}
      </>}
    </div>}
  </section>;
}
