"use client";
import Link from "next/link";
import {useEffect,useState} from "react";
import {useAdminKey} from "./AdminShell";
import ContentDialog from "@/lib/ContentDialog";
import ExamCompletionTracker from "../teacher/cbt/ExamCompletionTracker";
import "../teacher/cbt/exam-completion.css";
import "./admin-v2.css";
type Term={id:string;session:string;term:string;is_active:boolean;is_locked:boolean;is_published:boolean};
type Stats={students:number;teachers:number;classes:number;results:number;assessments:number;attempts:number;terms:Term[];active:Term|null;term:Term|null;currentStats:{results:number;assessments:number;attempts:number;published:number}|null};
type Notices={corrections:number|null;approvals:number|null;current:Term|null};
type Item={classId:string;subjectId:string;className:string;subjectName:string;teacherIds:string[];required:number;completed:number;outstanding:{name:string;missing:string[]}[]};
type Progress={required:number;completed:number;items:Item[];teachers:{id:string;name:string}[]};
const pct=(a:number,b:number)=>b?Math.min(100,Math.round(a/b*100)):0;
const groups=[
 {name:"Student & staff management",description:"Admissions, credentials and teacher assignments",tools:[["/admin/students","Students & PINs","♙"],["/admin/teachers","Teachers","♧"],["/admin/electives","SSS Subjects","▤"],["/admin/prefects","Prefects","☆"]]},
 {name:"Academic management",description:"Subjects, broadsheets and approvals",tools:[["/admin/subjects","Class Subjects","▤"],["/admin/broadsheet","Scores & Results","▥"],["/admin/score-submissions","Score Approvals","✓"],["/admin/published-corrections","Correction Requests","↺"]]},
 {name:"Examination management",description:"CBT creation, access and results",tools:[["/admin/cbt","Tests & Exams","✎"],["/admin/test-access","Test Access","▣"]]},
 {name:"School administration",description:"School operations and communication",tools:[["/admin/assignments","Assignments","☷"],["/admin/notices","Notices","◉"],["/admin/terms","Terms & Sessions","▦"]]}
];
export default function Dashboard(){
 const key=useAdminKey();
 const [stats,setStats]=useState<Stats|null>(null),[notices,setNotices]=useState<Notices|null>(null),[progress,setProgress]=useState<Progress|null>(null);
 const [termId,setTermId]=useState(""),[refresh,setRefresh]=useState(0),[err,setErr]=useState(""),[progressErr,setProgressErr]=useState(""),[loading,setLoading]=useState(true);
 const [view,setView]=useState(false),[examTeacher,setExamTeacher]=useState(""),[teacher,setTeacher]=useState(""),[query,setQuery]=useState(""),[onlyPending,setOnlyPending]=useState(true);
 const headers={"x-admin-key":key};
 useEffect(()=>{
  const ctl=new AbortController();setLoading(true);setErr("");setStats(null);setProgress(null);setProgressErr("");
  const get=async(url:string)=>{const r=await fetch(url,{headers:{"x-admin-key":key},cache:"no-store",signal:ctl.signal});const d=await r.json();if(!r.ok)throw Error(d.error??"Could not load dashboard");return d;};
  void get("/api/admin/stats"+(termId?"?termId="+encodeURIComponent(termId):"")).then(d=>{if(!ctl.signal.aborted)setStats(d);}).catch(e=>{if(!ctl.signal.aborted)setErr(e.message);}).finally(()=>{if(!ctl.signal.aborted)setLoading(false);});
  void get("/api/admin/dashboard-notices").then(d=>{if(!ctl.signal.aborted)setNotices(d);}).catch(()=>{if(!ctl.signal.aborted)setNotices(null);});
  // Independent progress request: overview and navigation stay available even if it is slow.
  void get("/api/admin/progress"+(termId?"?termId="+encodeURIComponent(termId):"")).then(d=>{if(!ctl.signal.aborted)setProgress(d);}).catch(e=>{if(!ctl.signal.aborted)setProgressErr(e.message);});
  return()=>ctl.abort();
 },[key,termId,refresh]);
 const selectedTerm=stats?.term;
 const scorePercent=progress?pct(progress.completed,progress.required):null;
 const items=(progress?.items??[]).filter(x=>(!teacher||x.teacherIds.includes(teacher))&&(!onlyPending||x.completed<x.required)&&(!query.trim()||(x.className+" "+x.subjectName+" "+x.outstanding.map(s=>s.name).join(" ")).toLowerCase().includes(query.trim().toLowerCase())));
 const counts=(progress?.teachers??[]).map(t=>{const own=progress!.items.filter(x=>x.teacherIds.includes(t.id));return {...t,required:own.reduce((n,x)=>n+x.required,0),completed:own.reduce((n,x)=>n+x.completed,0)};});
 async function examContext(){
  const response=await fetch("/api/admin/cbt",{headers,cache:"no-store"});const d=await response.json();if(!response.ok)throw Error(d.error??"Could not load exams");
  const term=(d.terms??[]).find((t:Term)=>termId?t.id===termId:t.is_active);
  const assigned=new Set((progress?.items??[]).filter(p=>p.teacherIds.includes(examTeacher)).map(p=>p.classId+"|"+p.subjectId));
  const assessments=(d.assessments??[]).filter((a:{class_id:string;subject_id:string})=>!examTeacher||assigned.has(a.class_id+"|"+a.subject_id));
  return {assessments,classes:d.classes??[],subjects:d.subjects??[],termId:term?.id??"",termName:term?term.term+" · "+term.session:"No active term",load:async(id:string)=>{const r=await fetch("/api/admin/cbt",{method:"POST",headers:{...headers,"Content-Type":"application/json"},body:JSON.stringify({action:"completion",assessmentId:id})});const body=await r.json();if(!r.ok)throw Error(body.error??"Could not load completion");return body.rows??[];}};
 }
 const display=(v:number|null|undefined)=>v==null?"—":v.toLocaleString();
 return <div className="adm2-dashboard">
   <section className="adm2-hero"><div><small>DKPS · SCHOOL MANAGEMENT</small><h2>Welcome, Admin</h2><p>Manage academics, people and examinations from one place.</p><div className="adm2-status"><span>{stats?.active?stats.active.term+" · "+stats.active.session:loading?"Loading academic term…":"No active term available"}</span>{stats?.active&&<span>{stats.active.is_locked?"Term locked":"Term active"} · {stats.active.is_published?"Results published":"Results not published"}</span>}</div></div><button type="button" onClick={()=>setRefresh(v=>v+1)} disabled={loading}>↻ Refresh</button></section>
   {err&&<div className="adm2-error" role="alert">{err} <button type="button" onClick={()=>setRefresh(v=>v+1)}>Retry</button></div>}
   <div className="adm2-section-head"><div><h2>School overview</h2><p>Current active student and staff records</p></div></div>
   <div className="adm2-metrics">{[["♙","Active students",stats?.students,"/admin/students"],["♧","Active teachers",stats?.teachers,"/admin/teachers"],["▦","Classes",stats?.classes,"/admin/subjects"],["✓","Submitted CBT attempts",stats?.currentStats?.attempts,"/admin/cbt"]].map(([icon,label,value,href])=><Link href={String(href)} key={String(label)} className="adm2-metric"><span aria-hidden="true">{icon}</span><strong>{display(value as number|undefined)}</strong><small>{label}</small></Link>)}</div>
   <div className="adm2-section-head"><div><h2>Academic monitoring</h2><p>Choose a term to inspect assessment and score records.</p></div><label className="adm2-term">Academic term<select value={termId} onChange={e=>{setTermId(e.target.value);setTeacher("");setExamTeacher("");setView(false);}}><option value="">Current term</option>{stats?.terms.map(t=><option key={t.id} value={t.id}>{t.term} · {t.session}</option>)}</select></label></div>
   <div className="adm2-term-metrics"><div>Assessments<strong>{display(stats?.currentStats?.assessments)}</strong></div><div>Published assessments<strong>{display(stats?.currentStats?.published)}</strong></div><div>Result records<strong>{display(stats?.currentStats?.results)}</strong></div></div>
   <div className="adm2-monitor">
    <section className="adm2-panel"><small className="adm2-eyebrow">SCORE ENTRY</small><h3>Score Entry Progress</h3><p>Saved marks for explicitly assigned subjects. Not the admin approval rate.</p><div className="adm2-percent"><strong>{scorePercent===null?"—":scorePercent+"%"}</strong><span>{progress?display(progress.completed)+" / "+display(progress.required)+" marks entered":progressErr||"Loading progress…"}</span></div><progress max={100} value={scorePercent??0} aria-label="Score entry progress"/><button type="button" className="adm2-primary" disabled={!progress} onClick={()=>setView(true)}>View teacher & subject details →</button>{progressErr&&<button type="button" onClick={()=>setRefresh(v=>v+1)}>Retry progress</button>}</section>
    <div className="adm2-exam-monitor"><label className="adm2-term">Examination scope<select value={examTeacher} onChange={e=>setExamTeacher(e.target.value)} disabled={!progress}><option value="">All school examinations</option>{counts.filter(t=>t.required>0).map(t=><option key={t.id} value={t.id}>{t.name}</option>)}</select></label><ExamCompletionTracker key={termId+":"+refresh+":"+examTeacher} variant="admin" loadContext={examContext}/></div>
   </div>
   <div className="adm2-section-head"><div><h2>Requires attention</h2><p>Current-term approvals and all pending correction requests</p></div></div>
   <section className="adm2-attention">{[["Score approvals",notices?.approvals,"/admin/score-submissions"],["Correction requests",notices?.corrections,"/admin/published-corrections"],["Outstanding score entries",progress?progress.required-progress.completed:null,"/admin/broadsheet"]].map(([label,n,href])=><Link href={String(href)} key={String(label)}><span>{label}</span><strong>{display(n as number|null)}</strong><span aria-hidden="true">›</span></Link>)}</section>
   <div className="adm2-section-head"><div><h2>Management tools</h2><p>All existing school administration features</p></div></div>
   {groups.map((g,i)=><details className="adm2-tool-group" key={g.name} open={i===0||i===1}><summary><span><strong>{g.name}</strong><small>{g.description}</small></span><span aria-hidden="true">⌄</span></summary><div className="adm2-tools">{g.tools.map(([href,label,icon])=><Link key={href} href={href}><span aria-hidden="true">{icon}</span><strong>{label}</strong><small>Open tool →</small></Link>)}</div></details>)}
   <p className="adm2-muted">Score progress uses the current active roster and teacher assignments, including when inspecting a previous term. Historical roster changes are not reconstructed.</p>
   {view&&progress&&<ContentDialog title="School-wide score entry progress" description={selectedTerm?selectedTerm.term+" · "+selectedTerm.session:"Selected academic term"} wide onClose={()=>setView(false)}>
     <div className="adm2-detail-filters"><label>Teacher<select value={teacher} onChange={e=>setTeacher(e.target.value)}><option value="">All assigned teachers</option>{counts.map(t=><option key={t.id} value={t.id}>{t.name} · {pct(t.completed,t.required)}%</option>)}</select></label><label>Search<input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Class, subject or student"/></label></div>
     <label className="adm2-check"><input type="checkbox" checked={onlyPending} onChange={e=>setOnlyPending(e.target.checked)}/> Outstanding only</label>
     <div className="adm2-detail-list">{items.map(x=><details key={x.classId+"|"+x.subjectId}><summary><span><strong>{x.subjectName}</strong><small>{x.className} · {counts.filter(t=>x.teacherIds.includes(t.id)).map(t=>t.name).join(", ")}</small></span><strong>{x.completed}/{x.required}</strong></summary><progress max={100} value={pct(x.completed,x.required)}/>{x.outstanding.length?x.outstanding.map((student,i)=><div className="adm2-student-row" key={i}><span>{student.name}</span><small>{student.missing.join(", ")}</small></div>):<p>No outstanding marks for this group.</p>}</details>)}{!items.length&&<p>No matching subjects.</p>}</div>
   </ContentDialog>}
 </div>;
}
