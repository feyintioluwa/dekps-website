"use client";
import { useEffect, useRef, useState } from "react";
import "./publication-review.css";
export type PublicationReviewData = {
    rows: {className:string; subjectName:string; status:string; reason:string}[];
    approvedCount:number; missingCount:number; skippedClasses:string[]; canPublish:boolean; blockedMessage:string;
};
function readableStatus(status:string) {
    const words = status.replaceAll("_", " ").trim();
    return words === "pending" ? "Awaiting approval" : words ? words[0].toUpperCase()+words.slice(1) : "Not approved";
}
function pageSize() {
    const height = window.visualViewport?.height ?? window.innerHeight;
    return height < 680 || window.innerWidth < 380 ? 1 : window.innerWidth < 700 ? 2 : 3;
}
export default function PublicationReview({ data, onDecision }: {data:PublicationReviewData; onDecision:(reason:string|null)=>void}) {
    const [page,setPage] = useState(0), [reason,setReason] = useState("");
    const [size,setSize] = useState(1), [confirming,setConfirming] = useState(false);
    const modal = useRef<HTMLDialogElement>(null), heading = useRef<HTMLHeadingElement>(null);
    const input = useRef<HTMLInputElement>(null), decisionMade = useRef(false);
    useEffect(()=>{
        const el = modal.current;
        if (!el) return;
        const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
        const previousOverflow = document.body.style.overflow;
        const resize = () => { setSize(pageSize()); el.style.setProperty("--dkps-pr-viewport", `${window.visualViewport?.height ?? window.innerHeight}px`); };
        resize();
        window.addEventListener("resize",resize);
        window.visualViewport?.addEventListener("resize",resize);
        document.body.style.overflow = "hidden";
        if (!el.open) el.showModal();
        heading.current?.focus({preventScroll:true});
        return ()=>{
            window.removeEventListener("resize",resize);
            window.visualViewport?.removeEventListener("resize",resize);
            if(el.open) el.close();
            document.body.style.overflow = previousOverflow;
            if(previous?.isConnected) previous.focus({preventScroll:true});
        };
    },[]);
    useEffect(()=>{heading.current?.focus({preventScroll:true});},[confirming]);
    function decide(value:string|null) {
        if(decisionMade.current) return;
        decisionMade.current = true;
        modal.current?.close();
        onDecision(value);
    }
    const totalPages = Math.max(1, Math.ceil(data.rows.length/size));
    const current = Math.min(page,totalPages-1), offset = current*size;
    return <dialog ref={modal} className="dkps-bs-card dkps-publication-review dkps-pr-modal" aria-labelledby="dkps-publication-review-title" aria-describedby="dkps-pr-description" onCancel={e=>{e.preventDefault();decide(null);}}>
        <div className="dkps-pr-heading"><span className="dkps-bs-kicker">PUBLICATION REVIEW</span><h2 ref={heading} tabIndex={-1} id="dkps-publication-review-title">{confirming ? "Confirm partial publication" : data.canPublish ? "Some subjects are outstanding" : "Publication blocked"}</h2><p id="dkps-pr-description">{confirming ? "Only approved, complete subjects will count toward results. Previously published subjects stay protected." : data.canPublish ? "Review subjects that will be excluded." : data.blockedMessage}</p></div>
        <div className="dkps-pr-summary"><div><strong>{data.approvedCount}</strong><span>Ready to publish</span></div><div><strong>{data.missingCount}</strong><span>Outstanding</span></div></div>
        {!confirming ? <>
            <div className="dkps-pr-list" aria-label="Outstanding subjects">{data.rows.slice(offset,offset+size).map((row,i)=><div className="dkps-pr-row" key={`${offset+i}`}><div><small>{row.className}</small><strong>{row.subjectName}</strong></div><div><span className="dkps-pr-status">{readableStatus(row.status)}</span>{row.reason && row.reason.trim().toLowerCase()!==row.status.replaceAll("_"," ").trim().toLowerCase() && !(row.reason.trim().toLowerCase()==="not approved" && row.status!=="approved") && <small>{row.reason}</small>}</div></div>)}</div>
            {totalPages>1 && <nav className="dkps-pr-pagination" aria-label="Outstanding subject pages"><button type="button" disabled={current===0} onClick={()=>setPage(current-1)}>Previous</button><span aria-live="polite">{current+1} / {totalPages}</span><button type="button" disabled={current+1>=totalPages} onClick={()=>setPage(current+1)}>Next</button></nav>}
            {data.skippedClasses.length>0 && <p className="dkps-pr-note">{data.skippedClasses.length} {data.skippedClasses.length===1?"class has":"classes have"} no eligible subjects{data.canPublish ? " and will be skipped." : "."}</p>}
            <div className="dkps-pr-actions"><button type="button" className="dkps-pr-secondary" onClick={()=>decide(null)}>{data.canPublish ? "Cancel" : "Close"}</button>{data.canPublish && <button type="button" onClick={()=>setConfirming(true)}>Continue</button>}</div>
        </> : <>
            {data.skippedClasses.length>0 && <p className="dkps-pr-note">{data.skippedClasses.length} {data.skippedClasses.length===1?"class will":"classes will"} be skipped.</p>}
            <form className="dkps-pr-form" onSubmit={e=>{e.preventDefault();if(reason.trim())decide(reason.trim());}}>
                <label>Reason for publishing now<input ref={input} type="text" value={reason} maxLength={1000} onChange={e=>setReason(e.target.value)} placeholder="Enter a reason" required/></label>
                <div className="dkps-pr-actions"><button type="button" className="dkps-pr-secondary" onClick={()=>setConfirming(false)}>Back</button><button type="submit" disabled={!reason.trim()}>Publish Anyway</button></div>
                <button type="button" className="dkps-pr-cancel" onClick={()=>decide(null)}>Cancel publication</button>
            </form>
        </>}
    </dialog>;
}
