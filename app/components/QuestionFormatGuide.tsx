"use client";
import { useState } from "react";
const templates={
obj:"What is 2+2?\nA) 3\nB) 4\nC) 5\nD) 6\nAnswer: B",
weighted_obj:"Type: obj\nQuestion: What is 2+2?\nA: 3\nB: 4\nC: 5\nD: 6\nAnswer: B\nMarks: 2",
fill_blank:"Type: fill_blank\nQuestion: The capital of Nigeria is ____.\nAnswer: Abuja\nMarks: 2",
short_answer:"Type: short_answer\nQuestion: Name one vegetative propagation method.\nAnswer: Grafting | Layering | Cutting\nMarks: 2",
essay:"Type: essay\nQuestion: Explain two benefits of a nursery.\nMarks: 5\nMarking guide: Protect seedlings (2 marks); improve survival (3 marks).",
comprehension:"Type: obj\nQuestion: What does the passage describe?\nA: A nursery\nB: A factory\nC: A library\nD: A hospital\nAnswer: A\nMarks: 2\nPassage: Seedlings are raised in a protected area before transplanting."
};
const titles={obj:"Objective A–D",weighted_obj:"Objective with marks",fill_blank:"Fill in the gap",short_answer:"Short answer",essay:"Essay / Theory",comprehension:"Comprehension"};
type Kind=keyof typeof templates;
export default function QuestionFormatGuide(){
 const [kind,setKind]=useState<Kind>("obj"),[message,setMessage]=useState("");
 const prompt="Generate questions using exactly this format.\n\n"+templates[kind]+"\n\nSeparate questions with one blank line. Keep every field on one line. Do not include headings, explanations or numbering. "+(kind==="obj"||kind==="weighted_obj"||kind==="comprehension"?"Use all four options and exactly one correct answer letter.":kind==="essay"?"Do not include an Answer field. Provide a teacher-only marking guide with the expected points and marks.":"Separate acceptable alternatives using |. Never omit the correct answer.")+"\nUse whole-number marks where shown.";
 return <div className="dk-qw-format-guide" style={{margin:"12px 0"}}>
 <label>Question format<select value={kind} onChange={e=>{setKind(e.target.value as Kind);setMessage("");}}>{(Object.keys(titles) as Kind[]).map(k=><option key={k} value={k}>{titles[k]}</option>)}</select></label>
 <div style={{display:"flex",flexWrap:"wrap",alignItems:"center",gap:8,margin:"8px 0"}}><button type="button" style={{width:"auto",minHeight:36,padding:"6px 12px"}} onClick={async()=>{try{await navigator.clipboard.writeText(prompt);setMessage("Template copied. Paste into your AI tool.");}catch{setMessage("Open the formatting guide and copy the text manually.");}}}>Copy template</button><details style={{flex:"1 1 160px"}}><summary>Formatting guide</summary><pre style={{whiteSpace:"pre-wrap",overflowWrap:"anywhere",fontSize:12}}>{prompt}</pre><p>Use blank lines between questions, not inside a question. You can mix explicit Type blocks and traditional A–D blocks. For comprehension, repeat the same passage for related questions. Attach images after saving.</p></details></div>
 <small role="status">{message}</small>
 </div>;
}
