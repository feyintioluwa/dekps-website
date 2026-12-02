"use client";
import {useState} from "react";
import QuestionImagePicker from "./QuestionImagePicker";
import QuestionSupportingContent,{type SupportingContent} from "./QuestionSupportingContent";
type Q={id:string;question:string;pulled:boolean};
type Props={assessmentId:string;questions:Q[];endpoint:string;adminKey?:string;disabled:boolean;published:boolean;onContent:(items:SupportingContent[])=>void;items:SupportingContent[]};
export default function QuestionContentEditor({assessmentId,questions,endpoint,adminKey,disabled,published,onContent,items}:Props){
  const [open,setOpen]=useState(false);
  const [loading,setLoading]=useState(false);
  const [ready,setReady]=useState(false);
  const [msg,setMsg]=useState("");
  const [selected,setSelected]=useState<string[]>([]);
  const [passage,setPassage]=useState("");
  const [file,setFile]=useState<File|null>(null);
  const [setPassageEnabled,setSetPassageEnabled]=useState(false);
  const [remove,setRemove]=useState(false);
  const own=questions.filter(q=>!q.pulled);
  const selectedItem=selected.length===1?items.find(x=>x.id===selected[0]):undefined;
  async function call(form:FormData){
    form.set("assessmentId",assessmentId);
    const response=await fetch(endpoint,{method:"POST",headers:adminKey?{"x-admin-key":adminKey}:undefined,body:form});
    const data=await response.json().catch(()=>({}));
    if(!response.ok)throw new Error(data.error||"Could not reach question content service.");
    return data;
  }
  async function refresh(){
    const f=new FormData();f.set("action","load");
    const data=await call(f);
    onContent(data.items??[]);setReady(true);
  }
  async function toggle(){
    if(open){setOpen(false);return;}
    setOpen(true);setLoading(true);setMsg("");
    try{await refresh();}catch(e){setReady(false);setMsg((e as Error).message);}finally{setLoading(false);}
  }
  function select(id:string,checked:boolean){
    const next=checked?[...selected,id]:selected.filter(x=>x!==id);
    setSelected(next);setFile(null);setRemove(false);
    setPassage(next.length===1?items.find(x=>x.id===next[0])?.passage_text??"":"");
    setSetPassageEnabled(false);
  }
  async function save(){
    if(loading||disabled||published||!selected.length)return;
    setLoading(true);setMsg("");
    try{
      const f=new FormData();f.set("action","save");f.set("questionIds",JSON.stringify(selected));
      if(setPassageEnabled)f.set("passage",passage);
      if(file)f.set("image",file);
      if(remove)f.set("removeImage","true");
      await call(f);
      setFile(null);setRemove(false);setSetPassageEnabled(false);
      await refresh();setMsg("Question content saved.");
    }catch(e){setMsg((e as Error).message);}finally{setLoading(false);}
  }
  return <section className="dk-cbt-card dk-qm-support">
    <button type="button" onClick={()=>void toggle()} disabled={disabled||loading||!questions.length} aria-expanded={open}>{open?"Close images and passages":"Manage saved images and passages"}</button>
    {open&&<>
      <p>Use this to replace saved diagrams or update one passage across several existing questions. New questions can include images and a shared passage directly in the question workspace.</p>
      {msg&&<p role="status" style={{overflowWrap:"anywhere"}}>{msg}</p>}
      {loading&&<p role="status">Working…</p>}
      {ready&&<>
        {published?<p>Published assessments are read-only.</p>:<>
          <div style={{maxHeight:240,overflowY:"auto",minWidth:0}}>
            {own.map((q,i)=><label key={q.id} style={{display:"flex",alignItems:"center",gap:8,minHeight:44,overflowWrap:"anywhere"}}><input type="checkbox" checked={selected.includes(q.id)} disabled={loading||disabled} onChange={e=>select(q.id,e.target.checked)} style={{width:"auto",flexShrink:0}}/><span>{i+1}. {q.question}</span></label>)}
          </div>
          {!own.length&&<p>No directly owned questions to edit.</p>}
          {!!selected.length&&<>
            {selectedItem&&<QuestionSupportingContent content={selectedItem}/>}
            <label style={{display:"flex",alignItems:"center",gap:8,minHeight:44}}><input type="checkbox" style={{width:"auto"}} checked={setPassageEnabled} onChange={e=>setSetPassageEnabled(e.target.checked)} disabled={loading||disabled}/>Replace passage for {selected.length} selected question(s)</label>
            {setPassageEnabled&&<label>Comprehension passage (leave empty to remove)<textarea rows={6} value={passage} maxLength={12000} onChange={e=>setPassage(e.target.value)} disabled={loading||disabled}/></label>}
            {selected.length===1&&<>
              <QuestionImagePicker file={file} onChange={f=>{setFile(f);setRemove(false);}} disabled={loading||disabled} uploading={loading&&!!file}/>
              {selectedItem?.image_url&&<label style={{display:"flex",gap:8,alignItems:"center",minHeight:44}}><input type="checkbox" style={{width:"auto"}} checked={remove} onChange={e=>{setRemove(e.target.checked);if(e.target.checked)setFile(null);}} disabled={loading||disabled}/>Remove saved diagram</label>}
            </>}
            <button type="button" disabled={loading||disabled||(!setPassageEnabled&&!file&&!remove)} onClick={()=>void save()}>Save supporting content</button>
          </>}
        </>}
      </>}
    </>}
  </section>;
}
