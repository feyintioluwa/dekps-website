"use client";
import { useEffect, useState, useRef } from "react";
import * as XLSX from "xlsx";
import { buildAdminLayout, type ClassData, type Change } from "@/lib/dkps-broadsheet-model";
import { downloadBroadsheet, readSnapshots, readChanges } from "@/lib/dkps-broadsheet-excel";
import { useConfirm, useToast } from "../Dialog";
import WorkbookReview, { WorkbookIcon } from "./WorkbookReview";
export default function ComponentWorkbook({ termId, classId, className, adminKey, onDirtyChange, onBusyChange, disabled }: {
    termId: string;
    classId: string;
    className: string;
    adminKey: string;
    onDirtyChange: (value: boolean) => void;
    onBusyChange: (value: boolean) => void;
    disabled: boolean;
}) {
    const [data, setData] = useState<ClassData | null>(null), [subject, setSubject] = useState(""), [pending, setPending] = useState<Change[]>([]), [busy, setBusy] = useState(false), [error, setError] = useState("");
    const seq = useRef(0), ask = useConfirm(), toast = useToast();
    const url = `/api/admin/broadsheet?termId=${encodeURIComponent(termId)}&classId=${encodeURIComponent(classId)}`;
    useEffect(() => { onDirtyChange(pending.length > 0); return () => onDirtyChange(false); }, [pending.length, onDirtyChange]);
    useEffect(() => { onBusyChange(busy); return () => onBusyChange(false); }, [busy, onBusyChange]);
    async function fetchData() { const r = await fetch(url, { headers: { "x-admin-key": adminKey }, cache: "no-store" }); const d = await r.json(); if (!r.ok)
        throw Error(d.error || "Could not load workbook."); return d as ClassData; }
    useEffect(() => { const id = ++seq.current; setData(null); setSubject(""); setPending([]); setError(""); if (!termId || classId === "all")
        return; void fetchData().then(d => { if (id === seq.current)
        setData(d); }).catch(e => { if (id === seq.current)
        setError(String(e.message)); }); return () => { seq.current++; }; }, [url, adminKey, termId, classId]);
    const plans = (data?.subjects ?? []).filter(s => data?.componentPlans.some(p => p.subject_id === s.id));
    const plan = data?.componentPlans.find(p => p.subject_id === subject);
    if (!error && !plans.length)
        return null;
    const locked = !data || data.termLocked || data.lockedSubjects.includes(subject);
    function layout() { if (!data || !plan)
        throw Error("Select a configured subject."); return buildAdminLayout(data, classId, className, subject); }
    async function download() { if (busy || disabled || !plan)
        return; setBusy(true); try {
        await downloadBroadsheet([layout()], termId, `DKPS-${plans.find(p => p.id === subject)?.name ?? "Subject"}-components.xlsx`);
    }
    catch (e) {
        setError(e instanceof Error ? e.message : "Download failed.");
    }
    finally {
        setBusy(false);
    } }
    async function loadFile(file: File) { if (busy || disabled || locked || !plan)
        return; if (pending.length && !await ask({ title: "Replace workbook review?", message: "Unsaved workbook changes will be discarded.", confirmText: "Replace workbook" }))
        return; setBusy(true); setPending([]); setError(""); try {
        const wb = XLSX.read(await file.arrayBuffer());
        const snapshots = await readSnapshots(wb, termId);
        if (!snapshots || snapshots.length !== 1)
            throw Error("Use the new DKPS subject workbook downloaded from this page.");
        const changes = await readChanges(wb, snapshots[0], layout());
        if (changes.length > 400)
            throw Error("Save at most 400 changed marks per import.");
        setPending(changes);
        toast(`${changes.length} changes ready for review.`, "info");
    }
    catch (e) {
        setError(e instanceof Error ? e.message : "Invalid workbook.");
    }
    finally {
        setBusy(false);
    } }
    async function save() { if (!pending.length || busy || locked || disabled || !plan)
        return; if (!await ask({ title: "Import component scores?", message: `Save ${pending.length} manual score changes? CBT marks cannot be edited.`, confirmText: "Import scores" }))
        return; setBusy(true); try {
        const r = await fetch("/api/admin/components", { method: "POST", headers: { "x-admin-key": adminKey, "Content-Type": "application/json" }, body: JSON.stringify({ planId: plan.id, rows: pending.map(x => ({ student_id: x.studentId, component: x.component, score: x.score, expected: x.expected })) }) });
        const d = await r.json();
        if (!r.ok)
            throw Error(d.error || "Import failed");
        setPending([]);
        toast(`${d.saved} component marks saved.`, "ok");
        setData(await fetchData());
        setError("");
    }
    catch (e) {
        setError(e instanceof Error ? e.message : "Import failed");
    }
    finally {
        setBusy(false);
    } }
    return <section className="dkps-bs-card dkps-component-workbook dkps-excel-card">
  <div className="dkps-excel-head"><WorkbookIcon kind="download"/><div><span className="dkps-bs-kicker">OPTIONAL · SINGLE SUBJECT</span><h2>Assessment component Excel</h2></div></div>
  <p>Use a separate workbook for one configured subject. Only manual fields can be changed.</p>
  {error && <p role="alert" className="dkps-excel-warning">{error}</p>}
  <label>Subject<select value={subject} disabled={busy || disabled} onChange={async (e) => { const next = e.target.value; if (pending.length && !await ask({ title: "Discard workbook review?", message: "Unsaved workbook changes will be discarded.", confirmText: "Discard" }))
        return; setPending([]); setSubject(next); }}><option value="">Choose subject</option>{plans.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
  <div className="dkps-component-actions dkps-excel-component-actions"><div className="dkps-excel-actions"><button type="button" disabled={!plan || busy || disabled} onClick={() => void download()}>Download workbook</button></div><label className="dkps-excel-picker">Import workbook<input type="file" accept=".xlsx" disabled={!plan || busy || locked || disabled} onChange={e => { const f = e.target.files?.[0]; e.target.value = ""; if (f)
        void loadFile(f); }}/><small>.xlsx workbook</small></label></div>
  {plan && locked && <p className="dkps-excel-note">Read-only workbook: scores have been submitted, approved or locked.</p>}
  {!!pending.length && <><p>{pending.length} changed marks. Review before importing.</p><WorkbookReview lines={pending.map(p=>`${data?.students.find(r => r.id === p.studentId)?.name ?? p.loginId} · ${p.component}: ${p.expected ?? "—"} → ${p.score}`)}/><div className="dkps-excel-actions"><button type="button" disabled={busy || locked || disabled} onClick={() => void save()}>Confirm workbook import</button></div></>}
 </section>;
}
