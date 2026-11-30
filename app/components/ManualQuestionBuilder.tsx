"use client";
import { useState } from "react";
const letters = ["A","B","C","D"] as const;
export default function ManualQuestionBuilder({disabled,onAdd}:{disabled:boolean;onAdd:(block:string)=>void}) {
  const [open,setOpen]=useState(false);
  const [question,setQuestion]=useState("");
  const [options,setOptions]=useState(["","","",""]);
  const [correct,setCorrect]=useState("");
  const valid=question.trim() && options.every(x=>x.trim()) && correct;
  return <section className="dk-cbt-card" style={{marginBottom:12}}>
    <button type="button" aria-expanded={open} onClick={()=>setOpen(v=>!v)}>{open?"Close manual builder":"+ Build a question"}</button>
    {open && <>
      <label>Question<textarea rows={3} value={question} onChange={e=>setQuestion(e.target.value)} placeholder="Enter your question"/></label>
      <p>Enter four options and select the correct answer.</p>
      {letters.map((letter,i)=><div key={letter} style={{display:"flex",gap:8,alignItems:"center"}}>
        <input aria-label={`Option ${letter} is correct`} type="radio" checked={correct===letter} onChange={()=>setCorrect(letter)} style={{width:"auto",margin:0}}/>
        <label style={{flex:1,minWidth:0}}>{letter}<input value={options[i]} onChange={e=>setOptions(p=>p.map((x,j)=>i===j?e.target.value:x))}/></label>
      </div>)}
      <p>Questions use the existing assessment scoring rules. Adding to the draft does not publish anything.</p>
      <button type="button" disabled={disabled||!valid} onClick={()=>{
        const clean=(s:string)=>s.trim().replace(/\s*\n\s*/g," ");
        onAdd([clean(question),...letters.map((l,i)=>l+") "+clean(options[i])),"Answer: "+correct].join("\n"));
        setQuestion("");setOptions(["","","",""]);setCorrect("");
      }}>Add to question draft</button>
    </>}
  </section>;
}
