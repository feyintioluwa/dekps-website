"use client";
import QuestionMath from "./QuestionMath";
import { useId, useState } from "react";
import { parseQuestions, type ParsedQuestion } from "@/lib/cbt-question-parser";
import "./question-management.css";

export default function QuestionImportPreview({result,draft,onChange}:{result:{qs:ParsedQuestion[];errors:string[]};draft?:string;onChange?:(text:string)=>void}){
  const [expanded,setExpanded]=useState(false);
  const [correcting,setCorrecting]=useState(false);
  const panelId=useId();
  const {qs,errors}=result;
  const status=errors.length?"Blocked":qs.length?"Ready":"Empty";
  return <section className="dk-cbt-card dk-qm-import" aria-label="Question import validation">
    <div className="dk-qm-import-head"><h3>Import validation</h3><span className={"dk-qm-import-status "+(errors.length?"is-blocked":qs.length?"is-ready":"")}>{status}</span></div>
    <div className="dk-qm-stats">
      <div><span>Valid questions</span><strong>{qs.length}</strong></div>
      <div><span>Question marks*</span><strong>{qs.reduce((n,q)=>n+(q.marks??1),0)}</strong></div>
      <div><span>Issues</span><strong className={errors.length?"is-blocked":""}>{errors.length}</strong></div>
    </div>
    <p className="dk-qm-import-note" role="status">{errors.length?"Correct every issue before saving. No questions will be imported while errors remain.":qs.length?"Review your questions and correct answers before adding them.":"Enter questions to begin."}</p>
    <small>* Raw question weight before assessment scoring.</small>
    {!!errors.length && <ul className="dk-qm-issues">{errors.map((error,i)=><li key={i}>{error}</li>)}</ul>}
    {draft&&onChange&&<><button type="button" className="dk-qm-review-btn" aria-expanded={correcting} onClick={()=>setCorrecting(v=>!v)}>{correcting?"Hide block editor":"Correct individual question blocks"}</button>
    {correcting&&<div className="dk-qm-import-list">{draft.split(/\n\s*\n/).map((block,i,blocks)=><label key={i} className="dk-qm-question">Block {i+1}<textarea rows={6} value={block} onChange={e=>onChange(blocks.map((b,j)=>i===j?e.target.value:b).join("\n\n"))}/>{!/^answer\s*key|^answers\s*:/im.test(draft)&&parseQuestions(block).errors.map((err,j)=><small key={j} className="dk-qm-issues">{err}</small>)}</label>)}</div>}</>}
    {!!qs.length && <button className="dk-qm-review-btn" type="button" aria-expanded={expanded} aria-controls={panelId} onClick={()=>setExpanded(v=>!v)}>{expanded?"Hide import preview":"Review "+qs.length+" valid questions"}</button>}
    {expanded && !!qs.length && <div id={panelId} className="dk-qm-import-list">
      {qs.map((q,i)=><article key={i} className="dk-qm-question">
        <div className="dk-qm-question-head"><span className="dk-qm-number">{i+1}</span><p><QuestionMath text={q.question}/></p><small>{q.question_type??"obj"} · {q.marks??1} mark(s)</small></div>
        {q.passage_text&&<p>{q.passage_text}</p>}
        {(q.question_type==="fill_blank"||q.question_type==="short_answer")&&<p>Accepted answers: {q.accepted_answers?.join(" · ")}</p>}
        {q.question_type==="essay"&&<p>Teacher-marked response</p>}
        {(["a","b","c","d"] as const).filter(l=>q[l]).map(l=><div key={l} className={"dk-qm-option"+(q.correct===l.toUpperCase()?" is-correct":"")}><span className="dk-qm-letter">{l.toUpperCase()}</span><span className="dk-qm-option-text"><QuestionMath text={q[l]}/></span>{q.correct===l.toUpperCase()&&<span className="dk-qm-correct">Correct</span>}</div>)}
      </article>)}
    </div>}
  </section>;
}
