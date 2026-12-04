"use client";
import {useId} from "react";

export default function TeacherProgressCard({title,description,completed,required,loading=false,error="",onOpen,onRetry,detail,empty="No records to track yet."}:{title:string;description:string;completed?:number;required?:number;loading?:boolean;error?:string;onOpen:()=>void;onRetry?:()=>void;detail?:string;empty?:string}){
 const id=useId();
 const hasData=!loading&&!error&&completed!=null&&required!=null;
 const total=hasData?Math.max(0,required!):0;
 const done=hasData?Math.max(0,Math.min(total,completed!)):0;
 const percent=total?done>=total?100:Math.min(99,Math.round(done/total*100)):0;
 return <section className="tch2-progress-card" aria-labelledby={id}>
   <div className="tch2-progress-top"><div className="tch2-progress-ring" role="img" aria-label={hasData&&total?percent+" percent complete":"Progress not available"}>
    <svg viewBox="0 0 84 84" aria-hidden="true"><circle cx="42" cy="42" r="34" fill="none" stroke="#e8edf4" strokeWidth="7"/>{hasData&&total>0&&<circle cx="42" cy="42" r="34" fill="none" stroke={percent===100?"#16734f":"#d4ad58"} strokeWidth="7" strokeLinecap="round" strokeDasharray={2*Math.PI*34} strokeDashoffset={2*Math.PI*34*(1-percent/100)} transform="rotate(-90 42 42)"/>}</svg>
    <strong>{hasData&&total?percent+"%":"—"}</strong>
   </div><div className="tch2-progress-copy"><h2 id={id}>{title}</h2><p>{description}</p><small role={error?"alert":"status"}>{loading?"Loading progress…":error||(!total?empty:done+" / "+total+" completed")}</small>{hasData&&total>0&&<span>{total-done} outstanding</span>}</div></div>
   {detail&&hasData&&<p className="tch2-progress-detail">{detail}</p>}
   <div className="tch2-progress-actions"><button type="button" onClick={onOpen}>View completion details <span aria-hidden="true">›</span></button>{error&&onRetry&&<button type="button" className="tch2-retry" onClick={onRetry}>Retry</button>}</div>
 </section>;
}
