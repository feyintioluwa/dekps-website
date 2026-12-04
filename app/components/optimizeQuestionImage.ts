"use client";
// Optimize before upload, without changing the server's file validation or private storage.
const pending=new WeakMap<File,Promise<File>>();
export function optimizeQuestionImage(file:File):Promise<File>{
  const previous=pending.get(file);if(previous)return previous;
  const job=(async()=>{
    if(file.size<=220*1024||typeof document==="undefined"||!["image/jpeg","image/png","image/webp"].includes(file.type))return file;
    let bitmap:ImageBitmap|undefined;
    try{
      bitmap=await createImageBitmap(file);
      const scale=Math.min(1,2400/Math.max(bitmap.width,bitmap.height));
      const canvas=document.createElement("canvas");
      canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale));
      const ctx=canvas.getContext("2d");if(!ctx)return file;
      ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);
      const blob=await new Promise<Blob|null>(resolve=>canvas.toBlob(resolve,"image/webp",0.92));
      if(!blob||blob.type!=="image/webp"||blob.size>=file.size*.85)return file;
      return new File([blob],file.name.replace(/\.[^.]+$/,"")+".webp",{type:blob.type,lastModified:file.lastModified});
    }catch{return file;}finally{bitmap?.close();}
  })();
  pending.set(file,job);return job;
}
