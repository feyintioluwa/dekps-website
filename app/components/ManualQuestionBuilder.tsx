"use client";
import QuestionMath from "./QuestionMath";
import { useState } from "react";
const letters = ["A","B","C","D"] as const;
export default function ManualQuestionBuilder({disabled,onAdd}:{disabled:boolean;onAdd:(block:string)=>void}) {
  const [open,setOpen]=useState(false);
  const [question,setQuestion]=useState("");
  const [options,setOptions]=useState(["","","",""]);
  const [correct,setCorrect]=useState("");
  const [target,setTarget]=useState("question");
  const symbols=["×","÷","±","−","²","³","√","∛","π","θ","α","β","≤","≥","≠","≈","∞","°","½","¼","¾","∑","∫","Δ","→","₀","₁","₂","₃"];
  function insertSymbol(symbol:string){
    if(target==="question")setQuestion(p=>p+symbol);
    else setOptions(p=>p.map((x,i)=>String(i)===target?x+symbol:x));
  }
  const valid=question.trim() && options.every(x=>x.trim()) && correct;
  return <section className="dk-cbt-card" style={{marginBottom:12}}>
    <button type="button" aria-expanded={open} onClick={()=>setOpen(v=>!v)}>{open?"Close manual builder":"+ Build a question"}</button>
    {open && <>
      <label>Question<textarea rows={3} value={question} onChange={e=>setQuestion(e.target.value)} placeholder="Enter your question"/></label>
      <div style={{margin:"12px 0"}}>
        <label>Insert mathematical symbol into
          <select value={target} onChange={e=>setTarget(e.target.value)} disabled={disabled}>
            <option value="question">Question</option>
            {letters.map((l,i)=><option key={l} value={String(i)}>Option {l}</option>)}
          </select>
        </label>
        <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(44px,1fr))",gap:6,marginTop:8}}>
          {symbols.map(s=><button key={s} type="button" disabled={disabled} aria-label={"Append "+s} onClick={()=>insertSymbol(s)} style={{minHeight:44,minWidth:0,padding:4,fontSize:"1.1rem"}}>{s}</button>)}
        </div>
        <small>Symbols are appended to the selected question or option.</small>
        <p>Formatted expressions: replace the sample values after inserting a template.</p>
        <div style={{display:"flex",flexWrap:"wrap",gap:6}}>
          {["[[frac:2x+5|3]]","[[sqrt:x+1]]","[[pow:x|2]]","[[sub:H|2]]"].map((s,i)=><button key={s} type="button" disabled={disabled} onClick={()=>insertSymbol(s)}>{["Fraction","Root","Power","Subscript"][i]}</button>)}
        </div>
        <p style={{whiteSpace:"pre-wrap",overflowWrap:"anywhere"}}>Preview: <QuestionMath text={target==="question"?question:options[Number(target)]}/></p>
      </div>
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
