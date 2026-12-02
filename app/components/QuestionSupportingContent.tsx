"use client";
import {useState} from "react";
import QuestionMath from "./QuestionMath";
export type SupportingContent={id:string;passage_text:string|null;image_url:string|null};
export default function QuestionSupportingContent({content,showPassage=true}:{content?:{passage_text?:string|null;image_url?:string|null};showPassage?:boolean}){
  const [failed,setFailed]=useState("");
  if((!showPassage||!content?.passage_text)&&!content?.image_url)return null;
  return <div className="dk-cbt-supporting-content" style={{minWidth:0,maxWidth:"100%",margin:"12px 0",overflowWrap:"anywhere"}}>
    {showPassage&&content.passage_text&&<section aria-label="Reading passage" style={{border:"1px solid #a0a8b5",borderRadius:10,padding:12,marginBottom:10}}>
      <strong>Reading passage</strong><div style={{whiteSpace:"pre-wrap",lineHeight:1.6,marginTop:8}}><QuestionMath text={content.passage_text}/></div>
    </section>}
    {content.image_url&&(failed===content.image_url?<p role="alert">Diagram could not load. Reopen the assessment to refresh it.</p>:<img src={content.image_url} alt="Diagram for this question" onError={()=>setFailed(content.image_url??"")} style={{display:"block",maxWidth:"100%",maxHeight:"min(480px, 55vh)",height:"auto",objectFit:"contain",margin:"8px auto"}}/>)}
  </div>;
}
