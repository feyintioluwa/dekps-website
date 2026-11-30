"use client";
import QuestionMath from "./QuestionMath";
import { useState } from "react";
import type { ParsedQuestion } from "@/lib/cbt-question-parser";
export default function QuestionImportPreview({result}:{result:{qs:ParsedQuestion[];errors:string[]}}){
  const [expanded,setExpanded]=useState(false);
  const {qs,errors}=result;
  return <section className="dk-cbt-card" style={{marginBottom:12}} aria-label="Question import validation">
    <h3>Import validation</h3>
    <div className="dk-cbt-stats">
      <div><strong>{qs.length}</strong><span>Valid questions</span></div>
      <div><strong>{errors.length}</strong><span>Issues</span></div>
      <div><strong style={{fontSize:"1rem"}}>{errors.length?"Blocked":qs.length?"Ready":"Empty"}</strong><span>Import status</span></div>
    </div>
    <p role="status">{errors.length?"Correct every issue before saving. No questions will be imported while errors remain.":qs.length?"Review your questions and correct answers before adding them.":"Enter questions to begin."}</p>
    {!!errors.length && <ul style={{color:"#a12626",maxHeight:240,overflowY:"auto",paddingLeft:22,overflowWrap:"anywhere"}}>{errors.map((error,i)=><li key={i}>{error}</li>)}</ul>}
    {!!qs.length && <button type="button" aria-expanded={expanded} onClick={()=>setExpanded(v=>!v)}>{expanded?"Hide import preview":"Review "+qs.length+" valid questions"}</button>}
    {expanded && <div style={{maxHeight:"55vh",overflowY:"auto"}}>
      {qs.map((q,i)=><article key={i} className="dk-cbt-card" style={{marginBottom:8,overflowWrap:"anywhere"}}>
        <strong style={{whiteSpace:"pre-wrap"}}>Valid question {i+1}: <QuestionMath text={q.question}/></strong>
        {(["a","b","c","d"] as const).filter(l=>q[l]).map(l=><p key={l} style={{fontWeight:q.correct===l.toUpperCase()?700:400,color:q.correct===l.toUpperCase()?"#176339":undefined}}>{l.toUpperCase()}) <QuestionMath text={q[l]}/> {q.correct===l.toUpperCase()?" — Correct answer":""}</p>)}
      </article>)}
    </div>}
  </section>;
}
