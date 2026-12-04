"use client";

import { useId, useState } from "react";
import ContentDialog from "@/lib/ContentDialog";
import "./bulk-assessments.css";
import type { Assessment, Option } from "./AssessmentLanding";

export type BulkAction = "lock" | "unlock" | "publish" | "unpublish" | "finalize" | "delete" | "finalDelete";
export function eligibleFor(a: Assessment, action: BulkAction) {
  if(action==="delete"||action==="finalDelete")return !a.is_published;
  if(action==="finalize")return true;
  if (action === "publish") return !a.is_published;
  if (action === "unpublish") return a.is_published;
  return a.is_published && !!a.is_start_locked !== (action === "lock");
}

type Props = {
  title: string;
  label: (a: Assessment) => string;
  items: Assessment[];
  classes: Option[];
  subjects: Option[];
  busy: boolean;
  onApply: (action: BulkAction, ids: string[]) => Promise<void>;
  accessOnly?: boolean;
  initiallyOpen?: boolean;
  initiallySelected?: boolean;
  showSubject?: boolean;
  finalDeleteReady?: boolean;
};

const actions: BulkAction[] = ["lock", "unlock", "publish", "unpublish", "finalize", "delete", "finalDelete"];
const labels: Record<BulkAction, string> = {
  lock: "Lock selected", unlock: "Unlock selected",
  publish: "Publish selected", unpublish: "Unpublish selected",
  finalize:"Finalize overdue",delete:"Delete selected drafts",finalDelete:"Final Delete selected",
};

export default function BulkAssessmentControls({ title, label, items, classes, subjects, busy, onApply, accessOnly = false, initiallyOpen = false, initiallySelected = false, showSubject = true, finalDeleteReady = false }: Props) {
  const id = useId();
  const [open, setOpen] = useState(initiallyOpen);
  const [actionDialog,setActionDialog]=useState<"all"|"selected"|null>(null);
  const [selected, setSelected] = useState(() => new Set(initiallySelected ? items.map(a => a.id) : []));
  const available = Array.from(new Map(items.map(a => [a.id, a])).values());
  const chosen = available.filter(a => selected.has(a.id));
  const name = (options: Option[], value: string) => options.find(o => o.id === value)?.name ?? "Unknown";
  const all = available.length > 0 && chosen.length === available.length;
  return <section className="dkps-bulk" aria-labelledby={`${id}-title`}>
    <div className="dkps-bulk-head">
      <div><h3 id={`${id}-title`}>{title}</h3><p>{available.length} assessment{available.length === 1 ? "" : "s"} · {available.filter(a => a.is_published && a.is_start_locked).length} locked</p></div>
      {!!available.length && <button type="button" className="dkps-bulk-toggle" disabled={busy} aria-expanded={open} aria-controls={`${id}-body`} onClick={() => setOpen(v => !v)}>{open ? "Hide controls" : accessOnly ? "Choose assessments" : "Manage together"}</button>}
    </div>
    {accessOnly && !!available.length && <div className="dkps-bulk-action-launch"><button type="button" disabled={busy} onClick={()=>setActionDialog("all")}>Quick actions for all ({available.length})</button></div>}
    {!available.length ? <p className="dkps-bulk-empty">{accessOnly ? "No assessments in this term." : "No assessments available in this group."}</p> : open && <div className="dkps-bulk-body" id={`${id}-body`}>
      <div className="dkps-bulk-select"><label><input type="checkbox" checked={all} disabled={busy} onChange={e => setSelected(e.target.checked ? new Set(available.map(a => a.id)) : new Set())}/> Select all ({available.length})</label><span role="status">{chosen.length} selected</span></div>
      <div className="dkps-bulk-list" aria-label="Choose assessments">
        {available.map(a => <label className="dkps-bulk-item" key={a.id}>
          <input type="checkbox" checked={selected.has(a.id)} disabled={busy} onChange={e => { const checked = e.target.checked; setSelected(old => { const next = new Set(old); if (checked) next.add(a.id); else next.delete(a.id); return next; }); }}/>
          <span className="dkps-bulk-copy"><strong>{name(classes,a.class_id)}</strong>{showSubject&&<small className="dkps-bulk-subject-name">{name(subjects,a.subject_id)}</small>}</span>
          <span className={`dkps-bulk-state ${!a.is_published ? "draft" : a.is_start_locked ? "locked" : "published"}`}>{!a.is_published ? "Draft" : a.is_start_locked ? "Locked" : "Unlocked"}</span>
          <span className="dkps-bulk-meta"><strong>{label(a)}</strong><span>{a.max_score} marks · {a.duration_minutes} min</span>{a.created_at&&<span>{new Date(a.created_at).toLocaleDateString("en-GB",{day:"numeric",month:"short",year:"numeric"})}</span>}</span>
        </label>)}
      </div>
      <div className="dkps-bulk-action-launch"><strong role="status">{chosen.length} selected</strong><button type="button" disabled={busy||!chosen.length} onClick={()=>setActionDialog("selected")}>Selected actions ({chosen.length})</button></div>
    </div>}
    {actionDialog&&<ContentDialog title={actionDialog==="all"?"Quick assessment actions":"Selected assessment actions"} description={actionDialog==="all"?`${available.length} assessments in this group. Deletion requires explicit selection.`:`${chosen.length} assessments selected. Only eligible assessments will be affected.`} busy={busy} onClose={()=>setActionDialog(null)}>
      <div className="dkps-bulk-dialog-actions">{actions.map(action=>{
        const targets=(actionDialog==="all"?available:chosen).filter(a=>eligibleFor(a,action));
        const pickOnly=actionDialog==="all"&&(action==="delete"||action==="finalDelete");
        const title=pickOnly?(action==="delete"?"Choose drafts to delete":"Choose Final Delete"):actionDialog==="all"&&["lock","unlock","publish","unpublish"].includes(action)?action[0].toUpperCase()+action.slice(1)+" all":labels[action];
        return <button key={action} type="button" className={`is-${action}`} disabled={busy||!targets.length||(action==="finalDelete"&&!finalDeleteReady)} onClick={()=>{if(pickOnly){setSelected(new Set());setOpen(true);setActionDialog(null);return;}void onApply(action,targets.map(a=>a.id));}}>{title} ({targets.length})</button>;
      })}</div>
      <p className="dkps-bulk-dialog-note">Locking prevents new attempts, not ongoing attempts. Delete is for unused drafts. Final Delete requires unpublishing and typed confirmation.</p>
    </ContentDialog>}
  </section>;
}
