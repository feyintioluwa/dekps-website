"use client";
import { useToast, useConfirm } from "@/lib/dialog";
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
  const header=(rows.shift()??[]).map(x=>String(x).trim().toLowerCase().replace(/^(?:option|choice)\s*([a-d])$/,"$1").replace(/^(?:correct answer|correct option|ans\.?)$/,"answer").replace(/^(?:question text|questions)$/,"question"));
  const required=["question","a","b","c","d","answer"];
  const indices=required.map(x=>header.indexOf(x));
  if(indices.some(i=>i<0)||new Set(header).size!==header.length)throw Error("Required unique column headers: Question, A, B, C, D, Answer.");
  return rows.map(row=>{
    const [q,a,b,c,d,answer]=indices.map(i=>String(row[i]??"").trim().replace(/\s*\r?\n\s*/g," "));
    return [q,"A) "+a,"B) "+b,"C) "+c,"D) "+d,"Answer: "+answer].join("\n");
  }).join("\n\n");
}

const SAMPLE = ["What is 2+2?","A) 3","B) 4","C) 5","D) 6","Answer: B"].join("\n")+"\n\n";
const SAMPLE_ROWS = [["Question","A","B","C","D","Answer"],["What is 2+2?","3","4","5","6","B"]];
// Small standards-compliant stored ZIP for the plain-paragraph Word template.
function wordTemplate():ArrayBuffer {
  const encoder=new TextEncoder();
  const files=[
    ["[Content_Types].xml",'<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>'],
    ["_rels/.rels",'<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>'],
    ["word/document.xml",'<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>'+SAMPLE.trimEnd().split("\n").map(line=>'<w:p><w:r><w:t>'+line.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;")+'</w:t></w:r></w:p>').join("")+'<w:p/><w:sectPr/></w:body></w:document>']
  ].map(([name,content])=>({name:encoder.encode(name),data:encoder.encode(content)}));
  const crc=(bytes:Uint8Array)=>{let c=0xffffffff;for(const b of bytes){c^=b;for(let k=0;k<8;k++)c=(c>>>1)^((c&1)?0xedb88320:0);}return (c^0xffffffff)>>>0;};
  const localSize=files.reduce((n,f)=>n+30+f.name.length+f.data.length,0),centralSize=files.reduce((n,f)=>n+46+f.name.length,0);
  const buffer=new ArrayBuffer(localSize+centralSize+22),out=new Uint8Array(buffer),v=new DataView(buffer);
  let p=0,q=localSize;
  for(const f of files){
    const checksum=crc(f.data);
    v.setUint32(p,0x04034b50,true);v.setUint16(p+4,20,true);v.setUint16(p+12,33,true);v.setUint32(p+14,checksum,true);v.setUint32(p+18,f.data.length,true);v.setUint32(p+22,f.data.length,true);v.setUint16(p+26,f.name.length,true);
    out.set(f.name,p+30);out.set(f.data,p+30+f.name.length);
    v.setUint32(q,0x02014b50,true);v.setUint16(q+4,20,true);v.setUint16(q+6,20,true);v.setUint16(q+14,33,true);v.setUint32(q+16,checksum,true);v.setUint32(q+20,f.data.length,true);v.setUint32(q+24,f.data.length,true);v.setUint16(q+28,f.name.length,true);v.setUint32(q+42,p,true);out.set(f.name,q+46);
    p+=30+f.name.length+f.data.length;q+=46+f.name.length;
  }
  v.setUint32(q,0x06054b50,true);v.setUint16(q+8,files.length,true);v.setUint16(q+10,files.length,true);v.setUint32(q+12,centralSize,true);v.setUint32(q+16,localSize,true);
  return buffer;
}
async function downloadTemplate(ext:"docx"|"xlsx"|"csv"|"txt"){
  let blob:Blob;
  if(ext==="docx")blob=new Blob([wordTemplate()],{type:"application/vnd.openxmlformats-officedocument.wordprocessingml.document"});
  else if(ext==="txt")blob=new Blob([SAMPLE],{type:"text/plain;charset=utf-8"});
  else if(ext==="csv")blob=new Blob([SAMPLE_ROWS.map(row=>row.join(",")).join("\r\n")],{type:"text/csv;charset=utf-8"});
  else {const XLSX=await import("xlsx");const book=XLSX.utils.book_new();XLSX.utils.book_append_sheet(book,XLSX.utils.aoa_to_sheet(SAMPLE_ROWS),"Questions");blob=new Blob([XLSX.write(book,{bookType:"xlsx",type:"array"})],{type:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"});}
  const url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download="DKPS-question-template."+ext;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}

export default function QuestionFileImport({disabled,onImport}:{disabled:boolean;onImport:(text:string)=>void}){
  const input=useRef<HTMLInputElement>(null);
  const toast=useToast(),ask=useConfirm();
  const [fileName,setFileName]=useState("");
  const [working,setWorking]=useState(false);
  const [message,setMessage]=useState("");
  const [draft,setDraft]=useState("");
  async function read(file:File){
    setWorking(true);setMessage("");setDraft("");setFileName(file.name);
    try{
      if(file.size>5000000)throw Error("Maximum file size is 5 MB.");
      const ext=file.name.split(".").pop()?.toLowerCase();
      const text=ext==="txt"?await file.text():ext==="docx"?await wordText(await file.arrayBuffer()):ext==="xlsx"||ext==="csv"?await spreadsheetText(await file.arrayBuffer()):"";
      if(!text.trim())throw Error("No question text found or unsupported file.");
      if(text.length>500000)throw Error("Question text exceeds the import limit.");
      setDraft(text);setMessage("File read. Review the extracted text before adding it to your draft.");
    }catch(e){const msg=e instanceof Error?e.message:"Unable to read file.";setMessage(msg);toast(msg,"err");}
    finally{setWorking(false);if(input.current)input.current.value="";}
  }
  return <section className="dk-cbt-card dk-file-import">
    <div><h3>Import questions from a file</h3><p>Upload a question document or use a ready-made template.</p></div>
    <details className="dk-file-templates"><summary>Download sample templates</summary><p>Keep the sample format, replacing the example with your own questions.</p><div className="dk-file-template-grid">{([["docx","Word"],["xlsx","Excel"],["csv","CSV"],["txt","Text"]] as const).map(([ext,label])=><button key={ext} type="button" disabled={working} onClick={()=>void downloadTemplate(ext).catch(()=>toast("Could not download template.","err"))}><strong>{label}</strong><small>.{ext}</small></button>)}</div></details>
    <input ref={input} className="dk-file-hidden" type="file" accept=".docx,.txt,.xlsx,.csv" disabled={disabled||working} onChange={e=>{const file=e.target.files?.[0];if(file)void read(file);}}/>
    <div className="dk-file-drop"><span className="dk-file-symbol" aria-hidden="true">↑</span><strong>{fileName||"Choose a question file"}</strong><small>DOCX · XLSX · CSV · TXT · maximum 5 MB</small><button type="button" disabled={disabled||working} onClick={()=>void(async()=>{if(draft&&!(await ask({title:"Replace extracted text?",message:"The current unsaved file text will be replaced."})))return;input.current?.click();})()}>{working?"Reading file…":"Browse files"}</button></div>
    <p role="status">{working?"Reading file…":message}</p>
    {draft&&<><textarea aria-label="Extracted question text" rows={6} value={draft} onChange={e=>setDraft(e.target.value)}/><div className="dk-qm-review-actions"><button type="button" className="is-secondary" onClick={()=>void(async()=>{if(await ask({title:"Discard extracted text?",message:"This only clears the imported text, not saved questions.",danger:true,confirmText:"Discard"})){setDraft("");setFileName("");setMessage("");}})()}>Discard file text</button><button type="button" disabled={disabled||working||!draft.trim()} onClick={()=>{onImport(draft);setDraft("");setFileName("");setMessage("Added to editable draft. Review validation before saving.");toast("Added to question draft.","ok");}}>Append to question draft</button></div></>}
  </section>;
}
