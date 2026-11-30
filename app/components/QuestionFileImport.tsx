"use client";
import { useRef, useState } from "react";

async function wordText(buffer:ArrayBuffer){
  const v=new DataView(buffer);
  let end=-1;
  for(let i=v.byteLength-22;i>=Math.max(0,v.byteLength-65557);i--)if(v.getUint32(i,true)===0x06054b50){end=i;break;}
  if(end<0)throw Error("Invalid Word archive.");
  let p=v.getUint32(end+16,true);
  const count=v.getUint16(end+10,true);
  const decoder=new TextDecoder();
  for(let i=0;i<count;i++){
    if(v.getUint32(p,true)!==0x02014b50)throw Error("Invalid Word directory.");
    const method=v.getUint16(p+10,true),size=v.getUint32(p+20,true),plain=v.getUint32(p+24,true);
    const n=v.getUint16(p+28,true),extra=v.getUint16(p+30,true),comment=v.getUint16(p+32,true),offset=v.getUint32(p+42,true);
    const name=decoder.decode(new Uint8Array(buffer,p+46,n));
    p+=46+n+extra+comment;
    if(name!=="word/document.xml")continue;
    if(plain>4000000)throw Error("Word document is too large.");
    if(v.getUint32(offset,true)!==0x04034b50)throw Error("Invalid Word entry.");
    const start=offset+30+v.getUint16(offset+26,true)+v.getUint16(offset+28,true);
    const bytes=new Uint8Array(buffer,start,size);
    let xml:string;
    if(method===0)xml=decoder.decode(bytes);
    else if(method===8){
      const stream=new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
      const reader=stream.getReader();let total=0;const chunks:Uint8Array[]=[];
      while(true){const {done,value}=await reader.read();if(done)break;total+=value.byteLength;if(total>4000000){await reader.cancel();throw Error("Word document is too large.");}chunks.push(value);}
      xml=chunks.map((chunk,i)=>decoder.decode(chunk,{stream:i<chunks.length-1})).join("");
    }else throw Error("Unsupported Word compression.");
    const doc=new DOMParser().parseFromString(xml,"application/xml");
    if(doc.getElementsByTagName("parsererror").length)throw Error("Invalid Word document.");
    const ns="http://schemas.openxmlformats.org/wordprocessingml/2006/main";
    if(doc.getElementsByTagNameNS(ns,"drawing").length||doc.getElementsByTagNameNS(ns,"tbl").length||doc.getElementsByTagNameNS("*","oMath").length)throw Error("Word import currently supports plain paragraphs only. Remove tables, images and equations or paste their text manually.");
    return Array.from(doc.getElementsByTagNameNS(ns,"p")).map(p=>Array.from(p.getElementsByTagNameNS(ns,"t")).map(t=>t.textContent??"").join("")).join("\n");
  }
  throw Error("Word document text not found.");
}
async function spreadsheetText(buffer:ArrayBuffer){
  const XLSX=await import("xlsx");
  const book=XLSX.read(buffer,{type:"array",sheetRows:1002});
  if(book.SheetNames.length!==1)throw Error("Use a workbook containing one question sheet.");
  const rows=XLSX.utils.sheet_to_json<unknown[]>(book.Sheets[book.SheetNames[0]],{header:1,defval:"",blankrows:false});
  if(rows.length>1001)throw Error("Maximum 1000 questions per file.");
  const header=(rows.shift()??[]).map(x=>String(x).trim().toLowerCase());
  const required=["question","a","b","c","d","answer"];
  const indices=required.map(x=>header.indexOf(x));
  if(indices.some(i=>i<0)||new Set(header).size!==header.length)throw Error("Required unique column headers: Question, A, B, C, D, Answer.");
  return rows.map(row=>{
    const [q,a,b,c,d,answer]=indices.map(i=>String(row[i]??"").trim().replace(/\s*\r?\n\s*/g," "));
    return [q,"A) "+a,"B) "+b,"C) "+c,"D) "+d,"Answer: "+answer].join("\n");
  }).join("\n\n");
}
export default function QuestionFileImport({disabled,onImport}:{disabled:boolean;onImport:(text:string)=>void}){
  const input=useRef<HTMLInputElement>(null);
  const [working,setWorking]=useState(false);
  const [message,setMessage]=useState("");
  const [draft,setDraft]=useState("");
  async function read(file:File){
    setWorking(true);setMessage("");setDraft("");
    try{
      if(file.size>5000000)throw Error("Maximum file size is 5 MB.");
      const ext=file.name.split(".").pop()?.toLowerCase();
      const text=ext==="txt"?await file.text():ext==="docx"?await wordText(await file.arrayBuffer()):ext==="xlsx"||ext==="csv"?await spreadsheetText(await file.arrayBuffer()):"";
      if(!text.trim())throw Error("No question text found or unsupported file.");
      if(text.length>500000)throw Error("Question text exceeds the import limit.");
      setDraft(text);setMessage("File read. Review the extracted text before adding it to your draft.");
    }catch(e){setMessage(e instanceof Error?e.message:"Unable to read file.");}
    finally{setWorking(false);if(input.current)input.current.value="";}
  }
  return <section className="dk-cbt-card" style={{marginBottom:12}}>
    <h3>Import questions from a file</h3>
    <p>Word (.docx) and text (.txt): use the DKPS question format. Excel (.xlsx) and CSV: use columns Question, A, B, C, D, Answer.</p>
    <input ref={input} type="file" accept=".docx,.txt,.xlsx,.csv" disabled={disabled||working} onChange={e=>{const file=e.target.files?.[0];if(file)void read(file);}}/>
    <p role="status">{working?"Reading file…":message}</p>
    {draft && <><textarea aria-label="Extracted question text" rows={6} value={draft} onChange={e=>setDraft(e.target.value)}/><button type="button" disabled={disabled||working||!draft.trim()} onClick={()=>{onImport(draft);setDraft("");setMessage("Added to editable draft. Review validation before saving.");}}>Append to question draft</button><button type="button" onClick={()=>{setDraft("");setMessage("");}}>Discard file text</button></>}
  </section>;
}
