"use client";
import { useState } from "react";
export function WorkbookIcon({kind}:{kind:"download"|"upload"|"review"}) {
 const d=kind==="download"?"M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5":kind==="upload"?"M12 16V4m-5 5 5-5 5 5M4 16v5h16v-5":"M5 3h14v18H5zM8 8h8M8 12h8M8 16h5";
 return <span className="dkps-excel-icon"><svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d={d}/></svg></span>;
}
export default function WorkbookReview({lines}:{lines:string[]}) {
 const [page,setPage]=useState(0);
 const size=5, pages=Math.max(1,Math.ceil(lines.length/size)), current=Math.min(page,pages-1);
 if(!lines.length)return <p>No individual change details available.</p>;
 return <div className="dkps-excel-review-list"><ol start={current*size+1}>{lines.slice(current*size,(current+1)*size).map((line,i)=><li key={current*size+i}>{line}</li>)}</ol>{pages>1&&<nav aria-label="Workbook change pages"><button type="button" disabled={current===0} onClick={()=>setPage(current-1)}>Previous</button><span aria-live="polite">{current+1} / {pages}</span><button type="button" disabled={current+1>=pages} onClick={()=>setPage(current+1)}>Next</button></nav>}</div>;
}
