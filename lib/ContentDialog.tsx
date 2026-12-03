"use client";
import { useEffect, useId, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import "./dialog.css";

/** Extended DKPS dialog for forms and read-only lists. Confirmations and notices
 * continue to use the existing DialogProvider. */
export default function ContentDialog({title,description,children,footer,onClose,wide=false,busy=false}:{title:string;description?:string;children:ReactNode;footer?:ReactNode;onClose:()=>void;wide?:boolean;busy?:boolean}){
  const id=useId();
  const ref=useRef<HTMLDivElement>(null);
  const closeRef=useRef(onClose);
  const busyRef=useRef(busy);
  closeRef.current=onClose;busyRef.current=busy;
  useEffect(()=>{
    const opener=document.activeElement instanceof HTMLElement?document.activeElement:null;
    const previous=document.body.style.overflow;
    document.body.style.overflow="hidden";
    ref.current?.focus();
    function key(e:KeyboardEvent){
      if(document.querySelector(".dk-overlay:not(.dk-content-overlay)"))return;
      const overlays=document.querySelectorAll(".dk-content-overlay");
      if(overlays[overlays.length-1]!==ref.current?.parentElement)return;
      if(e.key==="Escape"&&!busyRef.current){e.preventDefault();closeRef.current();}
      if(e.key==="Tab"){
        const nodes=Array.from(ref.current?.querySelectorAll<HTMLElement>('button:not(:disabled),input:not(:disabled),select:not(:disabled),textarea:not(:disabled),a[href],summary,[tabindex="0"]')??[]).filter(el=>el.getClientRects().length>0);
        if(!nodes.length){e.preventDefault();return;}
        const first=nodes[0],last=nodes[nodes.length-1];
        if(e.shiftKey&&(document.activeElement===first||document.activeElement===ref.current)){e.preventDefault();last.focus();}
        else if(!e.shiftKey&&(document.activeElement===last||document.activeElement===ref.current)){e.preventDefault();first.focus();}
      }
    }
    document.addEventListener("keydown",key);
    return()=>{document.removeEventListener("keydown",key);document.body.style.overflow=previous;if(opener?.isConnected)opener.focus();};
  },[]);
  if(typeof document==="undefined")return null;
  return createPortal(<div className="dk-overlay dk-content-overlay" onMouseDown={e=>{if(e.target===e.currentTarget&&!busy)onClose();}}>
    <div ref={ref} tabIndex={-1} className={"dk-card dk-content-card"+(wide?" is-wide":"")} role="dialog" aria-modal="true" aria-labelledby={id}>
      <header className="dk-content-head"><div><h3 id={id} className="dk-title">{title}</h3>{description&&<p className="dk-msg">{description}</p>}</div><button type="button" className="dk-content-close" aria-label="Close dialog" disabled={busy} onClick={onClose}>×</button></header>
      <div className="dk-content-body">{children}</div>
      <footer className="dk-content-footer">{footer??<button className="dk-btn cancel" type="button" disabled={busy} onClick={onClose}>Close</button>}</footer>
    </div>
  </div>,document.body);
}
