"use client";
import QuestionMath from "./QuestionMath";
import { useId, useState } from "react";
import type { ParsedQuestion } from "@/lib/cbt-question-parser";
import "./question-management.css";

export default function QuestionImportPreview({result}:{result:{qs:ParsedQuestion[];errors:string[]}}){
  const [expanded,setExpanded]=useState(false);
  const panelId=useId();
  const {qs,errors}=result;
  const status=errors.length?"Blocked":qs.length?"Ready":"Empty";
  return <section className="dk-cbt-card dk-qm-import" aria-label="Question import validation">
    <div className="dk-qm-import-head"><h3>Import validation</h3><span className={"dk-qm-import-status "+(errors.length?"is-blocked":qs.length?"is-ready":"")}>{status}</span></div>
    <div className="dk-qm-stats">
      <div><span>Valid questions</span><strong>{qs.length}</strong></div>
      <div><span>Issues</span><strong className={errors.length?"is-blocked":""}>{errors.length}</strong></div>
    </div>
    <p className="dk-qm-import-note" role="status">{errors.length?"Correct every issue before saving. No questions will be imported while errors remain.":qs.length?"Review your questions and correct answers before adding them.":"Enter questions to begin."}</p>
    {!!errors.length && <ul className="dk-qm-issues">{errors.map((error,i)=><li key={i}>{error}</li>)}</ul>}
    {!!qs.length && <button className="dk-qm-review-btn" type="button" aria-expanded={expanded} aria-controls={panelId} onClick={()=>setExpanded(v=>!v)}>{expanded?"Hide import preview":"Review "+qs.length+" valid questions"}</button>}
    {expanded && !!qs.length && <div id={panelId} className="dk-qm-import-list">
      {qs.map((q,i)=><article key={i} className="dk-qm-question">
        <div className="dk-qm-question-head"><span className="dk-qm-number">{i+1}</span><p><QuestionMath text={q.question}/></p></div>
        {(["a","b","c","d"] as const).filter(l=>q[l]).map(l=><div key={l} className={"dk-qm-option"+(q.correct===l.toUpperCase()?" is-correct":"")}><span className="dk-qm-letter">{l.toUpperCase()}</span><span className="dk-qm-option-text"><QuestionMath text={q[l]}/></span>{q.correct===l.toUpperCase()&&<span className="dk-qm-correct">Correct</span>}</div>)}
      </article>)}
    </div>}
  </section>;
}
