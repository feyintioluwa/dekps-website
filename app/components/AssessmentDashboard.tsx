"use client";
import { useState } from "react";
import { assessmentLabel } from "@/lib/cbt-marks";
import "./assessment-dashboard.css";

type Opt = { id: string; name: string };
type Assessment = { id: string; term_id: string; kind: string; class_id: string; subject_id: string; max_score: number; duration_minutes: number; is_published: boolean };
export default function AssessmentDashboard({ assessments, classes, subjects, terms, selected, disabled, onOpen }: {
  assessments: Assessment[]; classes: Opt[]; subjects: Opt[]; terms: Opt[]; selected: string; disabled: boolean;
  onOpen: (id: string, mode: "manage" | "questions" | "results") => void;
}) {
  const [query, setQuery] = useState("");
  const [classId, setClassId] = useState("");
  const [subjectId, setSubjectId] = useState("");
  const [status, setStatus] = useState("");
  const [termId,setTermId]=useState("");
  const name = (list: Opt[], id: string) => list.find(x => x.id === id)?.name ?? "Unknown";
  const published = assessments.filter(a => a.is_published).length;
  const filtered = assessments.filter(a =>
    (!termId || a.term_id === termId) &&
    (!classId || a.class_id === classId) &&
    (!subjectId || a.subject_id === subjectId) &&
    (!status || (status === "published" ? a.is_published : !a.is_published)) &&
    [name(classes,a.class_id), name(subjects,a.subject_id), assessmentLabel(a.kind), name(terms,a.term_id), String(a.max_score)].join(" ").toLowerCase().includes(query.trim().toLowerCase())
  );
  return <section className="dk-cbt-dashboard" aria-label="Assessment management">
    <div className="dk-cbt-stats">
      {[[ "Loaded assessments", assessments.length ], ["Published", published], ["Drafts", assessments.length-published]].map(([label,count]) =>
        <div key={label}><strong>{count}</strong><span>{label}</span></div>)}
    </div>
    <label className="dk-cbt-label">Search assessments<input type="search" value={query} onChange={e=>setQuery(e.target.value)} placeholder="Subject, class or assessment type" /></label>
    <div className="dk-cbt-filters">
      <label>Class<select value={classId} onChange={e=>setClassId(e.target.value)}><option value="">All classes</option>{classes.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
      <label>Subject<select value={subjectId} onChange={e=>setSubjectId(e.target.value)}><option value="">All subjects</option>{subjects.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
      <label>Term<select value={termId} onChange={e=>setTermId(e.target.value)}><option value="">All terms</option>{terms.map(t=><option key={t.id} value={t.id}>{t.name}</option>)}</select></label>
      <label>Status<select value={status} onChange={e=>setStatus(e.target.value)}><option value="">All statuses</option><option value="published">Published</option><option value="draft">Draft</option></select></label>
    </div>
    <p aria-live="polite">{filtered.length} of {assessments.length} loaded assessments</p>
    <div className="dk-cbt-cards">
      {filtered.map(a=><article key={a.id} className={"dk-cbt-card"+(selected===a.id?" is-selected":"")}>
        <div className="dk-cbt-card-head"><strong>{name(subjects,a.subject_id)}</strong><span className={a.is_published?"dk-cbt-published":"dk-cbt-draft"}>{a.is_published?"Published":"Draft"}</span></div>
        <p>{name(classes,a.class_id)} · {assessmentLabel(a.kind)}</p>
        <p>{name(terms,a.term_id)}</p>
        <p>{a.max_score} marks · {a.duration_minutes} minutes</p>
        <div className="dk-cbt-actions">{(["manage","questions","results"] as const).map(mode=><button key={mode} type="button" disabled={disabled} onClick={()=>onOpen(a.id,mode)}>{mode[0].toUpperCase()+mode.slice(1)}</button>)}</div>
      </article>)}
    </div>
    {!filtered.length && <p>No matching assessments.</p>}
  </section>;
}
