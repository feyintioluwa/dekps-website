"use client";
import {useState,useRef} from "react";
type Source={id:string;subject_id:string;class_id:string;kind:string;is_published:boolean};
type Question={id:string;question:string;option_a:string;option_b:string;option_c:string|null;option_d:string|null;correct:string};
export default function QuestionBank({sources,label,load,onAdd,disabled}:{sources:Source[];label:(a:Source)=>string;load:(id:string)=>Promise<Question[]>;onAdd:(text:string)=>void;disabled:boolean}){
 const [open,setOpen]=useState(false),[source,setSource]=useState(""),[query,setQuery]=useState(""),[questions,setQuestions]=useState<Question[]>([]),[selected,setSelected]=useState<Set<string>>(new Set()),[message,setMessage]=useState(""),[loading,setLoading]=useState(false);
 const seq=useRef(0);
 async function choose(id:string){
  const n=++seq.current;setSource(id);setQuestions([]);setSelected(new Set());setMessage("");setLoading(!!id);
  if(!id)return;
  try{const q=await load(id);if(seq.current===n){setQuestions(q);setMessage(q.length?"Select questions to reuse.":"No questions found.");}}
  catch(e){if(seq.current===n)setMessage(e instanceof Error?e.message:"Unable to load questions.");}
  finally{if(seq.current===n)setLoading(false);}
 }
 const visible=questions.filter(q=>q.question.toLowerCase().includes(query.toLowerCase()));
 return <section className="dk-cbt-card" style={{marginBottom:12}}>
 <button type="button" aria-expanded={open} onClick={()=>setOpen(v=>!v)}>{open?"Close question bank":"Browse question bank"}</button>
 {open&&<>
 <p>Reuse questions from accessible assessments in the same subject. Copies contain question text, options and answers only. Images and passages must be added separately after saving.</p>
 <select aria-label="Source assessment" value={source} disabled={disabled} onChange={e=>void choose(e.target.value)}><option value="">Choose source assessment</option>{sources.map(a=><option key={a.id} value={a.id}>{label(a)}</option>)}</select>
 <p role="status">{loading?"Loading questions…":message}</p>
 <input type="search" placeholder="Search question text" value={query} onChange={e=>setQuery(e.target.value)}/>
 <button type="button" disabled={loading||!visible.length} onClick={()=>setSelected(p=>new Set([...p,...visible.map(q=>q.id)]))}>Select visible</button>
 <button type="button" onClick={()=>setSelected(new Set())}>Clear selection</button>
 <div style={{maxHeight:"45vh",overflowY:"auto"}}>
 {visible.map(q=><label key={q.id} style={{display:"flex",alignItems:"flex-start",gap:8,padding:8,minHeight:44,overflowWrap:"anywhere"}}><input type="checkbox" style={{width:"auto",margin:0,flexShrink:0}} checked={selected.has(q.id)} onChange={()=>setSelected(p=>{const s=new Set(p);if(s.has(q.id))s.delete(q.id);else s.add(q.id);return s;})}/><span>{q.question}</span></label>)}
 </div>
 <button type="button" disabled={disabled||loading||!selected.size} onClick={()=>{const clean=(s:string|null)=>String(s??"").trim().replace(/\s*\n\s*/g," ");const blocks=questions.filter(q=>selected.has(q.id)).map(q=>[clean(q.question),"A) "+clean(q.option_a),"B) "+clean(q.option_b),...(q.option_c?["C) "+clean(q.option_c)]:[]),...(q.option_d?["D) "+clean(q.option_d)]:[]),"Answer: "+q.correct].join("\n"));onAdd(blocks.join("\n\n"));setSelected(new Set());setMessage("Questions copied to draft. Review validation before saving.");}}>Copy {selected.size} questions to draft</button>
 </>}
 </section>;
}
