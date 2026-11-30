"use client";
import {useState} from "react";
type Opt={id:string;name:string};
type Props={source:{id:string;term_id:string;class_id:string;kind:string};classes:Opt[];terms:Opt[];disabled:boolean;onDuplicate:(termId:string,classId:string)=>Promise<void>};
export default function DuplicateAssessment({source,classes,terms,disabled,onDuplicate}:Props){
  const [open,setOpen]=useState(false);
  const [term,setTerm]=useState(source.term_id);
  const [cls,setCls]=useState(source.class_id);
  const valid=classes.some(c=>c.id===cls)&&terms.some(t=>t.id===term)&&(cls!==source.class_id||term!==source.term_id);
  return <section className="dk-cbt-card" style={{margin:"12px 0"}}>
    <button type="button" disabled={disabled} aria-expanded={open} onClick={()=>setOpen(v=>!v)}>{open?"Close duplication":"Duplicate assessment"}</button>
    {open&&<>
      <p>Copy the saved questions, diagrams, passages and settings to another class or term. The new assessment is unpublished. No results, attempts or opening dates are copied. Existing assessments are never replaced.</p>
      <label>Destination term<select value={term} onChange={e=>setTerm(e.target.value)} disabled={disabled}><option value="">Choose term</option>{terms.map(t=><option key={t.id} value={t.id}>{t.name}</option>)}</select></label>
      <label>Destination class<select value={cls} onChange={e=>setCls(e.target.value)} disabled={disabled}><option value="">Choose class</option>{classes.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
      {!valid&&<p>Select a different class or term.</p>}
      <button type="button" disabled={disabled||!valid} onClick={()=>void onDuplicate(term,cls)}>Create duplicate draft</button>
    </>}
  </section>;
}
