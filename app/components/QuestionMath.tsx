import type { ReactNode } from "react";

// Explicit, limited notation. All content remains escaped React text.
export default function QuestionMath({text}:{text:string}){
  const parts=text.split(/(\[\[(?:frac|sqrt|pow|sub):[^\[\]\r\n]{1,240}\]\])/g);
  return <>{parts.map((part,i)=>{
    const match=part.match(/^\[\[(frac|sqrt|pow|sub):([^\[\]\r\n]+)\]\]$/);
    if(!match)return part;
    const [,kind,body]=match;
    const fields=body.split("|");
    if(kind==="sqrt"&&fields.length===1&&fields[0].trim())return <span key={i} style={{display:"inline-flex",alignItems:"baseline",maxWidth:"100%"}}><span>√</span><span style={{borderTop:"1px solid currentColor",paddingInline:2,overflowWrap:"anywhere"}}>{body}</span></span>;
    if(fields.length!==2||fields.some(x=>!x.trim()))return part;
    let node:ReactNode;
    if(kind==="frac")node=<span style={{display:"inline-flex",flexDirection:"column",verticalAlign:"middle",textAlign:"center",maxWidth:"100%",lineHeight:1.3,marginInline:3}}><span style={{borderBottom:"1px solid currentColor",padding:"1px 4px",overflowWrap:"anywhere"}}>{fields[0]}</span><span style={{padding:"1px 4px",overflowWrap:"anywhere"}}>{fields[1]}</span></span>;
    else if(kind==="pow")node=<>{fields[0]}<sup>{fields[1]}</sup></>;
    else if(kind==="sub")node=<>{fields[0]}<sub>{fields[1]}</sub></>;
    else return part;
    return <span key={i}>{node}</span>;
  })}</>;
}
