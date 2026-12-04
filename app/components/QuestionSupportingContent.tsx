"use client";
import {useEffect,useState} from "react";
import QuestionMath from "./QuestionMath";
export type SupportingContent={id:string;passage_text:string|null;image_url:string|null;image_unavailable?:boolean};

function QuestionDiagram({url}:{url:string}){
 const [state,setState]=useState<"loading"|"loaded"|"failed">("loading");
 const [retry,setRetry]=useState(0);
 useEffect(()=>{
  if(state!=="failed"||retry!==0)return;
  const t=window.setTimeout(()=>{setState("loading");setRetry(1);},1200);
  return()=>window.clearTimeout(t);
 },[state,retry]);
 return <div style={{position:"relative",minWidth:0}}>
  {state==="loading"&&<p role="status" style={{textAlign:"center",color:"#536579",fontSize:13,margin:"8px 0"}}>Loading diagram…</p>}
  {state==="failed"?<div role="alert" style={{padding:10,border:"1px solid #dce4ed",borderRadius:8,fontSize:13}}>Diagram could not load. Check your connection. <button type="button" onClick={()=>{setState("loading");setRetry(v=>v+1);}}>Retry image</button></div>:
   <img key={retry} src={url} alt="Diagram for this question" decoding="async" loading="eager" onLoad={()=>setState("loaded")} onError={()=>setState("failed")} style={{display:"block",maxWidth:"100%",maxHeight:"min(480px, 55vh)",height:"auto",objectFit:"contain",margin:"8px auto"}}/>}
 </div>;
}
export default function QuestionSupportingContent({content,showPassage=true}:{content?:{passage_text?:string|null;image_url?:string|null;image_unavailable?:boolean};showPassage?:boolean}){
  if((!showPassage||!content?.passage_text)&&!content?.image_url&&!content?.image_unavailable)return null;
  return <div className="dk-cbt-supporting-content" style={{minWidth:0,maxWidth:"100%",margin:"12px 0",overflowWrap:"anywhere"}}>
    {showPassage&&content?.passage_text&&<section aria-label="Reading passage" style={{border:"1px solid #a0a8b5",borderRadius:10,padding:12,marginBottom:10}}>
      <strong>Reading passage</strong><div style={{whiteSpace:"pre-wrap",lineHeight:1.6,marginTop:8}}><QuestionMath text={content.passage_text}/></div>
    </section>}
    {content?.image_url?<QuestionDiagram key={content.image_url} url={content.image_url}/>:content?.image_unavailable?<p role="alert" style={{fontSize:13,color:"#98651b"}}>This question's diagram is temporarily unavailable. Notify your teacher.</p>:null}
  </div>;
}
