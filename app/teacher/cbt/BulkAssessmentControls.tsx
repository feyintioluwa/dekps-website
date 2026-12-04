"use client";

import { useId, useState } from "react";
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
    {accessOnly && !!available.length && <div className="dkps-bulk-actions" aria-label="Quick actions for this term">{(["lock", "unlock","publish","unpublish","finalize","delete","finalDelete"] as const).map(action => {
      const targets = available.filter(a => eligibleFor(a, action));
      return <button key={action} type="button" className={`dkps-bulk-action is-${action}`} disabled={busy || !targets.length || (action==="finalDelete"&&!finalDeleteReady)} onClick={() => {if(action==="delete"||action==="finalDelete"){setSelected(new Set());setOpen(true);return;}void onApply(action, targets.map(a => a.id));}}>{action==="delete"?"Choose drafts to delete":action==="finalDelete"?"Choose Final Delete":action==="finalize"?"Finalize overdue":action[0].toUpperCase()+action.slice(1)+" all"} ({targets.length})</button>;
    })}</div>}
    {!available.length ? <p className="dkps-bulk-empty">{accessOnly ? "No assessments in this term." : "No assessments available in this group."}</p> : open && <div className="dkps-bulk-body" id={`${id}-body`}>
      <div className="dkps-bulk-select"><label><input type="checkbox" checked={all} disabled={busy} onChange={e => setSelected(e.target.checked ? new Set(available.map(a => a.id)) : new Set())}/> Select all ({available.length})</label><span role="status">{chosen.length} selected</span></div>
      <div className="dkps-bulk-list" aria-label="Choose assessments">
        {available.map(a => <label className="dkps-bulk-item" key={a.id}>
          <input type="checkbox" checked={selected.has(a.id)} disabled={busy} onChange={e => { const checked = e.target.checked; setSelected(old => { const next = new Set(old); if (checked) next.add(a.id); else next.delete(a.id); return next; }); }}/>
          <span className="dkps-bulk-copy"><strong>{name(classes, a.class_id)}{showSubject ? ` · ${name(subjects, a.subject_id)}` : ""}</strong><small>{label(a)} · {a.max_score} marks · {a.duration_minutes} min{a.created_at ? ` · ${new Date(a.created_at).toLocaleDateString()}` : ""}</small></span>
          <span className={`dkps-bulk-state ${!a.is_published ? "draft" : a.is_start_locked ? "locked" : "published"}`}>{!a.is_published ? "Draft" : a.is_start_locked ? "Locked" : "Unlocked"}</span>
        </label>)}
      </div>
      <div className="dkps-bulk-actions">{actions.map(action => {
        const targets = chosen.filter(a => eligibleFor(a, action));
        return <button key={action} type="button" className={`dkps-bulk-action is-${action}`} disabled={busy || !targets.length || (action==="finalDelete"&&!finalDeleteReady)} onClick={() => void onApply(action, targets.map(a => a.id))}>{labels[action]} ({targets.length})</button>;
      })}</div>
      <p className="dkps-bulk-hint">Only eligible selected assessments are affected. Locking prevents new attempts, not ongoing attempts.{" Save questions before publishing. Delete is for unused drafts; Final Delete requires unpublishing and typed confirmation."}</p>
    </div>}
  </section>;
}
