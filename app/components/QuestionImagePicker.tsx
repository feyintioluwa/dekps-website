"use client";
import { useEffect, useState } from "react";

type Props = {
  file: File | null;
  onChange: (file: File | null) => void;
  disabled?: boolean;
  uploading?: boolean;
};

export default function QuestionImagePicker({file,onChange,disabled,uploading}:Props) {
  const [preview,setPreview] = useState("");
  const [error,setError] = useState("");
  useEffect(()=>{
    if(!file){setPreview("");return;}
    const url=URL.createObjectURL(file);
    setPreview(url);
    return ()=>URL.revokeObjectURL(url);
  },[file]);
  return <div style={{margin:"12px 0",minWidth:0}}>
    <label>Question image or diagram (optional)
      <input type="file" accept="image/png,image/jpeg,image/webp" disabled={disabled||uploading}
        onChange={e=>{
          const next=e.target.files?.[0];
          e.target.value="";
          if(!next)return;
          if(!["image/png","image/jpeg","image/webp"].includes(next.type)||!next.size||next.size>4*1024*1024){
            setError("Choose a JPEG, PNG or WebP image up to 4 MB.");return;
          }
          setError("");onChange(next);
        }} style={{width:"100%",minHeight:44}}/>
    </label>
    {error&&<p role="alert">{error}</p>}
    {file&&<div style={{marginTop:8,minWidth:0}}>
      {preview&&<img src={preview} alt="Selected question diagram preview" style={{display:"block",maxWidth:"100%",maxHeight:280,objectFit:"contain",margin:"0 auto"}}/>}
      <p style={{overflowWrap:"anywhere"}}>{file.name}</p>
      <button type="button" disabled={disabled||uploading} onClick={()=>{onChange(null);setError("");}} style={{minHeight:44}}>Remove image</button>
    </div>}
    {uploading&&<p role="status">Uploading image…</p>}
    <small>JPEG, PNG or WebP. Maximum 4 MB. Images remain private.</small>
  </div>;
}
