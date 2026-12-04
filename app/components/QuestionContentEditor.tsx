"use client";
import { optimizeQuestionImage } from "@/app/components/optimizeQuestionImage";
import {useState} from "react";
import ContentDialog from "@/lib/ContentDialog";
import {useConfirm,useToast} from "@/lib/dialog";
import QuestionImagePicker from "./QuestionImagePicker";
import QuestionSupportingContent,{type SupportingContent} from "./QuestionSupportingContent";
type Q={id:string;question:string;pulled:boolean;image_path?:string|null};
type Props={assessmentId:string;questions:Q[];endpoint:string;adminKey?:string;disabled:boolean;published:boolean;onContent:(items:SupportingContent[])=>void;items:SupportingContent[];questionId?:string;onSaved?:()=>void|Promise<void>};
export default function QuestionContentEditor({assessmentId,questions,endpoint,adminKey,disabled,published,onContent,items,questionId,onSaved}:Props){
 const [open,setOpen]=useState(false),[loading,setLoading]=useState(false),[ready,setReady]=useState(false),[msg,setMsg]=useState("");
 const [selected,setSelected]=useState<string[]>([]),[passage,setPassage]=useState(""),[file,setFile]=useState<File|null>(null),[remove,setRemove]=useState(false);
 const [current,setCurrent]=useState<SupportingContent[]>([]);
 const ask=useConfirm(),toast=useToast();
 const own=questions.filter(q=>!q.pulled),target=own.find(q=>q.id===questionId),existing=current.find(x=>x.id===questionId);
 const dirty=questionId?!!file||remove:!!selected.length;
 async function call(form:FormData){
  form.set("assessmentId",assessmentId);
  const response=await fetch(endpoint,{method:"POST",headers:adminKey?{"x-admin-key":adminKey}:undefined,body:form});
  const data=await response.json().catch(()=>({}));if(!response.ok)throw Error(data.error||"Could not load question content.");return data;
 }
 async function load(){
  const form=new FormData();form.set("action","load");const data=await call(form);const next=(data.items??[]) as SupportingContent[];setCurrent(next);onContent(next);return next;
 }
 async function start(){
  setOpen(true);setLoading(true);setReady(false);setMsg("");setSelected(questionId?[questionId]:[]);setFile(null);setRemove(false);setPassage("");
  try{await load();setReady(true);}catch(e){setMsg((e as Error).message);}finally{setLoading(false);}
 }
 async function close(){if(loading)return;if(dirty&&!(await ask({title:"Discard unsaved content?",message:"Your changes to this question content have not been saved.",danger:true,confirmText:"Discard"})))return;setOpen(false);}
 function select(id:string,checked:boolean){
  const next=checked?[...selected,id]:selected.filter(x=>x!==id);setSelected(next);
  if(next.length===1)setPassage(current.find(x=>x.id===next[0])?.passage_text??"");
 }
 async function save(){
  if(loading||disabled||published||!ready||!selected.length||!dirty)return;
  if(!(await ask({title:questionId?(remove?"Remove question image?":"Save question image?"):"Save shared passage?",message:questionId?"This changes the image for this question only.":`This replaces or clears the passage on ${selected.length} selected question(s).`,danger:remove,confirmText:"Save"})))return;
  setLoading(true);setMsg("");
  try{
   const form=new FormData();form.set("action","save");form.set("questionIds",JSON.stringify(selected));
   if(questionId){if(file)form.set("image",await optimizeQuestionImage(file));if(remove)form.set("removeImage","true");}else form.set("passage",passage);
   await call(form);setFile(null);setRemove(false);setSelected([]);setOpen(false);toast("Question content saved.","ok");
   try{await load();await onSaved?.();}catch{toast("Content saved, but the preview could not refresh. Reopen the assessment.","info");}
  }catch(e){setMsg((e as Error).message);toast((e as Error).message,"err");}finally{setLoading(false);}
 }
 if(questionId&&!target)return null;
 return <>
  <button className={questionId?"dk-qm-image-action":"dk-qm-passage-action"} type="button" disabled={disabled||published||!own.length||loading} onClick={()=>void start()}>{questionId?(target?.image_path||items.find(x=>x.id===questionId)?.image_url?"Replace / remove image":"Add image"):"Manage shared passage"}</button>
  {open&&<ContentDialog title={questionId?"Question image":"Shared comprehension passage"} description={questionId?target?.question:"Select saved questions that should share the same reading passage."} busy={loading} wide={!questionId} onClose={()=>void close()} footer={<><button className="dk-btn cancel" type="button" disabled={loading} onClick={()=>void close()}>Cancel</button><button className="dk-btn go" type="button" disabled={loading||disabled||published||!ready||!selected.length||!dirty} onClick={()=>void save()}>{loading?"Working…":"Save changes"}</button></>}>
   {msg&&<p role="alert" className="dk-qm-issues">{msg}</p>}{loading&&<p role="status">Working…</p>}
   {ready&&(questionId?<><QuestionSupportingContent content={existing} showPassage={false}/><QuestionImagePicker file={file} onChange={f=>{setFile(f);setRemove(false);}} disabled={loading||disabled} uploading={loading&&!!file}/>{existing?.image_url&&<label className="dk-content-check"><input type="checkbox" checked={remove} disabled={loading||disabled} onChange={e=>{setRemove(e.target.checked);if(e.target.checked)setFile(null);}}/>Remove saved image</label>}</>:<>
    <div className="dk-content-question-list">{own.map((q,i)=><label className="dk-content-check" key={q.id}><input type="checkbox" checked={selected.includes(q.id)} disabled={loading||disabled} onChange={e=>select(q.id,e.target.checked)}/><span>{i+1}. {q.question}</span></label>)}</div>
    {!!selected.length&&<label>Passage (leave empty to remove)<textarea rows={7} maxLength={12000} value={passage} disabled={loading||disabled} onChange={e=>setPassage(e.target.value)}/></label>}
   </>)}
  </ContentDialog>}
 </>;
}
