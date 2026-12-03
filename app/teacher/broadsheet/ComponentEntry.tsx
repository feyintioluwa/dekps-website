"use client";
// DKPS partial publication integration v1
import { isPublishedSubject } from "@/lib/publication-locks";
import { useEffect, useMemo, useState } from "react";
import { useConfirm, useNotice, useInputDialog } from "@/lib/dialog";
import { components, summarizeComponents, isComponentMark, type CaMode, type ExamMode, type ComponentId, type ComponentValues, type ScorePlan } from "@/lib/assessment-components";
import "./component-entry.css";
import { groupForPlan, type Layout } from "@/lib/dkps-broadsheet-model";
import { downloadBroadsheet, readSnapshots, readChanges } from "@/lib/dkps-broadsheet-excel";
type Student = {
    id: string;
    name: string;
    login_id: string;
};
type Plan = {
    id: string;
    subject_id: string;
    name: string;
    ca_mode: CaMode;
    exam_mode: ExamMode;
    combined: boolean;
    locked: boolean;
    fields: {
        component: ComponentId;
        max_score: number;
        source: string;
    }[];
};
type Data = {
    students: Student[];
    plans: Plan[];
    marks: {
        plan_id: string;
        student_id: string;
        component: ComponentId;
        score: number;
    }[];
    electives: {
        student_id: string;
        subject_id: string;
    }[];
    published: string[];
    publishedSubjects?: Record<string,string[]>;
    term: {
        id: string;
        term: string;
        session: string;
        is_locked: boolean;
    };
};
type Draft = Record<string, string>;
const api = "/api/teacher/components";
const key = (p: string, s: string, c: string) => `${p}|${s}|${c}`;
const model = (p: Plan): ScorePlan => p.combined ? { combined: true } : { ca: p.ca_mode, exam: p.exam_mode };
function eligible(d: Data, p: Plan, s: Student) { const own = d.electives.filter(x => x.student_id === s.id); return !own.length || own.some(x => x.subject_id === p.subject_id); }
function build(d: Data): Draft { return Object.fromEntries(d.marks.map(m => [key(m.plan_id, m.student_id, m.component), String(m.score)])); }
export default function ComponentEntry({ classes, selection, onDirtyChange, onBusyChange }: {
    classes: {
        id: string;
        name: string;
    }[];
    selection?: { classId: string; subjectId: string };
    onDirtyChange: (v: boolean) => void;
    onBusyChange: (v: boolean) => void;
}) {
    const ask = useConfirm(), notice = useNotice(), inputDialog = useInputDialog();
    const [classId, setClassId] = useState(selection?.classId ?? "");
    const [data, setData] = useState<Data | null>(null);
    const [mode, setMode] = useState<"subject" | "student">("subject");
    const [planId, setPlanId] = useState("");
    const [studentId, setStudentId] = useState("");
    const [draft, setDraft] = useState<Draft>({});
    const [original, setOriginal] = useState<Draft>({});
    const [busy, setBusy] = useState(false);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState("");
    const [stale, setStale] = useState(false);
    const [search, setSearch] = useState("");
    const [online, setOnline] = useState(true);
    const dirty = useMemo(() => Object.keys(draft).some(k => draft[k] !== (original[k] ?? "")), [draft, original]);
    useEffect(() => { onDirtyChange(dirty); return () => onDirtyChange(false); }, [dirty, onDirtyChange]);
    useEffect(() => { onBusyChange(busy || loading); return () => onBusyChange(false); }, [busy, loading, onBusyChange]);
    useEffect(() => { const check = () => setOnline(navigator.onLine); check(); window.addEventListener("online", check); window.addEventListener("offline", check); return () => { window.removeEventListener("online", check); window.removeEventListener("offline", check); }; }, []);
    useEffect(() => { if (!dirty)
        return; const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ""; }; window.addEventListener("beforeunload", warn); return () => window.removeEventListener("beforeunload", warn); }, [dirty]);
    async function fetchData(id: string) { const r = await fetch(`${api}?classId=${encodeURIComponent(id)}`, { cache: "no-store" }); const d = await r.json(); if (!r.ok)
        throw Error(d.error || "Could not load scores."); return d as Data; }
    function accept(d: Data) { const next = build(d); setData(d); setOriginal(next); setDraft(next); setPlanId(p => d.plans.some(x => x.id === p) ? p : d.plans[0]?.id ?? ""); setStudentId(s => d.students.some(x => x.id === s) ? s : d.students[0]?.id ?? ""); setStale(false); }
    useEffect(() => { if (!classId) {
        setData(null);
        return;
    } let alive = true; setLoading(true); setError(""); setData(null); fetchData(classId).then(d => { if (alive)
        accept(d); }).catch(e => { if (alive)
        setError(e.message); }).finally(() => { if (alive)
        setLoading(false); }); return () => { alive = false; }; }, [classId]);
    async function confirmDiscard() { return !dirty || await ask({ title: "Unsaved component marks", message: "Discard unsaved changes before continuing?", confirmText: "Discard and continue", cancelText: "Stay" }); }
    async function refresh() { if (!classId || busy || loading || !(await confirmDiscard()))
        return; setLoading(true); setError(""); try {
        accept(await fetchData(classId));
    }
    catch (e) {
        setError(e instanceof Error ? e.message : "Refresh failed.");
    }
    finally {
        setLoading(false);
    } }
    function locked(p: Plan, s: Student) { return p.locked || isPublishedSubject(data, s.login_id, p.subject_id); }
    function fieldList(p: Plan) { return components(model(p)); }
    function configurationValid(p: Plan) { const f = fieldList(p); return f.length === p.fields.length && f.every(x => p.fields.some(y => y.component === x.id && y.max_score === x.max && y.source === x.source)); }
    function values(p: Plan, s: Student) { const v: ComponentValues = {}; for (const f of fieldList(p)) {
        const raw = draft[key(p.id, s.id, f.id)] ?? "";
        v[f.id] = raw === "" ? null : Number(raw);
    } return v; }
    function workbookLayout(p: Plan): Layout {
        if (!data)
            throw Error("No scoring data available.");
        const group = groupForPlan(p, p.name), students = data.students.filter(s => eligible(data!, p, s));
        return { allowRecordedCbt: true, classId, className: classes.find(c => c.id === classId)?.name ?? "Class", students: students.map(s => ({ id: s.id, login_id: s.login_id, name: s.name })), groups: [group], cells: students.map(s => group.fields.map(f => { const v = original[key(p.id, s.id, f.id)]; return { value: v === undefined || v === "" ? null : Number(v), eligible: true, editable: (f.source === "manual" || (f.source === "cbt" && v !== undefined && v !== "")) && !locked(p, s) }; })) };
    }
    async function downloadWorkbook(p: Plan) { if (!data || !configurationValid(p) || busy || loading)
        return; setBusy(true); try {
        await downloadBroadsheet([workbookLayout(p)], data.term.id, `DKPS-${p.name}-components.xlsx`);
    }
    catch (e) {
        await notice({ title: "Download failed", message: e instanceof Error ? e.message : "Could not create workbook", kind: "err" });
    }
    finally {
        setBusy(false);
    } }
    async function importWorkbook(p: Plan, file: File) { if (!data || busy || loading || stale || p.locked || !configurationValid(p) || !file)
        return; if (file.size > 15 * 1024 * 1024) {
        await notice({ title: "File too large", message: "Choose a workbook under 15 MB.", kind: "err" });
        return;
    } if (!(await confirmDiscard()))
        return; setBusy(true); try {
        const XLSX = await import("xlsx");
        const wb = XLSX.read(await file.arrayBuffer());
        const snapshots = await readSnapshots(wb, data.term.id);
        if (!snapshots || snapshots.length !== 1)
            throw Error("Use the new DKPS subject workbook downloaded from this page.");
        const changes = await readChanges(wb, snapshots[0], workbookLayout(p));
        if (changes.length > 400)
            throw Error("Save at most 400 changed marks per import.");
        const next = { ...original };
        for (const row of changes)
            next[key(p.id, row.studentId, row.component)] = String(row.score);
        setDraft(next);
        await notice({ title: "Workbook loaded", message: `${changes.length} changed marks are ready for review. Nothing has been saved yet.`, kind: "ok" });
    }
    catch (e) {
        await notice({ title: "Workbook rejected", message: e instanceof Error ? e.message : "Invalid workbook.", kind: "err" });
    }
    finally {
        setBusy(false);
    } }
    function canEditField(p: Plan, s: Student, f: ReturnType<typeof components>[number]) {
        return f.source === "manual" || (f.source === "cbt" && original[key(p.id, s.id, f.id)] !== undefined && original[key(p.id, s.id, f.id)] !== "");
    }
    function rowsFor(p: Plan, onlyStudent?: string) { if (!data)
        return []; return data.students.filter(s => eligible(data, p, s) && (!onlyStudent || s.id === onlyStudent)).flatMap(s => fieldList(p).filter(f => canEditField(p, s, f)).flatMap(f => { const k = key(p.id, s.id, f.id), v = draft[k] ?? "", old = original[k] ?? ""; return v !== old ? [{ student_id: s.id, component: f.id, score: v === "" ? null : Number(v), expected: old === "" ? null : Number(old), max: f.max, locked: locked(p, s) }] : []; })); }
    async function save(p: Plan, onlyStudent?: string) {
        if (busy || loading || stale || !online || !configurationValid(p))
            return;
        const rows = rowsFor(p, onlyStudent);
        if (!rows.length)
            return;
        if (rows.length > 400 || rows.some(r => r.locked || !isComponentMark(r.score, r.max))) {
            await notice({ title: "Check marks", message: "Use whole marks within each limit (clearing saved marks is not supported). Save at most 400 changes at once.", kind: "err" });
            return;
        }
        if (!(await ask({ title: "Save component scores?", message: `Save ${rows.length} changed marks for ${p.name}? Existing CBT marks can be adjusted directly; changes update the recorded result and are logged.`, confirmText: "Save scores", cancelText: "Cancel" })))
            return;
        setBusy(true);
        setError("");
        try {
            const r = await fetch(api, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ planId: p.id, rows: rows.map(({ student_id, component, score, expected }) => ({ student_id, component, score, expected })) }) });
            const body = await r.json();
            if (!r.ok)
                throw Error(body.error || "Save failed.");
            // Keep edits in other subjects; verify the saved subject before allowing further writes.
            try {
                const fresh = await fetchData(classId);
                const next = build(fresh);
                setData(fresh);
                const savedKeys = new Set(rows.map(row => key(p.id, row.student_id, row.component)));
                const otherEdits = Object.entries(draft).filter(([k, v]) => !savedKeys.has(k) && v !== (original[k] ?? ""));
                const refreshedOriginal = { ...next };
                for (const [k] of otherEdits) {
                    if (original[k] === undefined)
                        delete refreshedOriginal[k];
                    else
                        refreshedOriginal[k] = original[k];
                }
                setOriginal(refreshedOriginal);
                setDraft({ ...next, ...Object.fromEntries(otherEdits) });
                if (rows.some(row => next[key(p.id, row.student_id, row.component)] !== String(row.score)))
                    throw Error("Save could not be verified.");
            }
            catch {
                setStale(true);
                throw Error("Save accepted, but verification failed. Refresh before further edits.");
            }
            await notice({ title: "Scores saved", message: `${body.saved} component marks saved for ${p.name}. Results have not been published.`, kind: "ok" });
        }
        catch (e) {
            setError(e instanceof Error ? e.message : "Save failed.");
            await notice({ title: "Could not complete save", message: e instanceof Error ? e.message : "Save failed.", kind: "err" });
        }
        finally {
            setBusy(false);
        }
    }
    const plan = data?.plans.find(p => selection ? p.subject_id === selection.subjectId : p.id === planId), student = data?.students.find(s => s.id === studentId);
    async function requestCorrection(p: Plan, s: Student, f: ReturnType<typeof components>[number]) { if (!data || busy || !online || f.source !== "manual" || !isPublishedSubject(data, s.login_id, p.subject_id) || dirty)
        return; const old = original[key(p.id, s.id, f.id)]; if (old == null || old === "")
        return; const value = await inputDialog({ title: `Correct ${f.label}`, message: `${s.name} · ${p.name} · current score ${old}/${f.max}`, placeholder: `New score (0–${f.max})`, required: true }); if (value === null)
        return; if (!/^\d+$/.test(value.trim()) || !isComponentMark(Number(value), f.max) || Number(value) === Number(old)) {
        await notice({ title: "Invalid correction", message: "Enter a different whole score within the component limit.", kind: "err" });
        return;
    } const reason = await inputDialog({ title: "Correction reason", message: "Explain why this published component score needs changing (10–1000 characters).", required: true }); if (reason === null)
        return; if (reason.trim().length < 10 || reason.trim().length > 1000) {
        await notice({ title: "Invalid reason", message: "Provide a reason of 10–1000 characters.", kind: "err" });
        return;
    } if (!(await ask({ title: "Request published correction?", message: "The mark will change only after admin approval.", confirmText: "Submit request" })))
        return; setBusy(true); try {
        const r = await fetch("/api/teacher/published-corrections", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ termId: data.term.id, classId, studentId: s.id, subjectId: p.subject_id, kind: f.group === "ca" ? "test1" : "exam", component: f.id, expectedComponentScore: Number(old), proposedComponentScore: Number(value), proposedScore: Number(value), reason: reason.trim() }) });
        const body = await r.json();
        if (!r.ok)
            throw Error(body.error || "Request failed.");
        await notice({ title: "Correction requested", message: "Admin approval is required before the published result changes.", kind: "ok" });
    }
    catch (e) {
        await notice({ title: "Could not request correction", message: e instanceof Error ? e.message : "Request failed.", kind: "err" });
    }
    finally {
        setBusy(false);
    } }
    function card(p: Plan, s: Student) { const summary = summarizeComponents(model(p), values(p, s)); const disabled = busy || loading || stale || locked(p, s) || !configurationValid(p); return <article className="ce-card" key={`${p.id}|${s.id}`}><div className="ce-card-head"><div><h3>{mode === "subject" ? s.name : p.name}</h3><small>{mode === "subject" ? s.login_id : s.login_id}</small></div><span className="ce-status">{locked(p, s) ? "Locked" : summary.invalid.length ? "Invalid marks" : summary.complete ? "Complete" : "Incomplete"}</span></div><div className="ce-fields">{fieldList(p).map(f => { const k = key(p.id, s.id, f.id); return <label key={f.id}><span>{f.label} /{f.max}</span><input type="text" inputMode="numeric" aria-label={`${s.name} ${p.name} ${f.label}`} value={draft[k] ?? ""} placeholder="—" readOnly={!canEditField(p, s, f)} disabled={disabled} onChange={e => { if (canEditField(p, s, f) && /^\d{0,3}$/.test(e.target.value))
        setDraft(prev => ({ ...prev, [k]: e.target.value })); }} aria-invalid={summary.invalid.includes(f.id)}/><small>{f.source === "cbt" ? (canEditField(p, s, f) ? "CBT · editable before submission" : "Awaiting completed CBT") : "Manual entry"}</small>{isPublishedSubject(data, s.login_id, p.subject_id) && f.source === "manual" && original[k] !== undefined && <button type="button" disabled={busy || loading || !online || stale || dirty} onClick={() => void requestCorrection(p, s, f)}>Request correction</button>}</label>; })}</div><div className="ce-totals">{([["CA /40", summary.ca], ["Exam /60", summary.exam], ["Total /100", summary.total]] as const).map(([label, value]) => <div key={label}><span>{label}</span><strong>{value ?? "—"}</strong></div>)}</div>{!configurationValid(p) && <p role="alert">Assessment configuration does not match the scoring model. Contact Admin.</p>}</article>; }
    function subjectTable(p: Plan, students: Student[]) {
        const fields = fieldList(p);
        return <div className="ce-table-wrap"><table className="ce-table"><thead><tr><th scope="col">Student</th>{fields.map(f => <th key={f.id} scope="col">{f.label} /{f.max}<small>{f.source === "cbt" ? "CBT · editable when recorded" : "Manual entry"}</small></th>)}<th scope="col">Total /100</th><th scope="col">Status</th></tr></thead><tbody>{students.map(s => {
            const summary = summarizeComponents(model(p), values(p, s));
            const disabled = busy || loading || stale || locked(p, s) || !configurationValid(p);
            return <tr key={s.id}><th scope="row">{s.name}<small>{s.login_id}</small></th>{fields.map(f => {
                const k = key(p.id, s.id, f.id);
                return <td key={f.id}><input type="text" inputMode="numeric" aria-label={`${s.name} ${p.name} ${f.label}`} value={draft[k] ?? ""} placeholder="—" readOnly={!canEditField(p, s, f)} disabled={disabled} aria-invalid={summary.invalid.includes(f.id)} onChange={e => { if (canEditField(p, s, f) && /^\d{0,3}$/.test(e.target.value)) setDraft(prev => ({ ...prev, [k]: e.target.value })); }} />{isPublishedSubject(data, s.login_id, p.subject_id) && f.source === "manual" && original[k] !== undefined && <button type="button" disabled={busy || loading || !online || stale || dirty} onClick={() => void requestCorrection(p, s, f)}>Request correction</button>}</td>;
            })}<td>{summary.total ?? "—"}</td><td>{locked(p, s) ? "Locked" : summary.invalid.length ? "Invalid marks" : summary.complete ? "Complete" : "Incomplete"}</td></tr>;
        })}{!students.length && <tr><td colSpan={fields.length + 3}>No eligible students match your search.</td></tr>}</tbody></table></div>;
    }
    function saveButton(p: Plan, onlyStudent?: string) { const changes = rowsFor(p, onlyStudent).length; return <button type="button" className="ce-primary" disabled={!changes || p.locked || busy || loading || stale || !online || !configurationValid(p)} onClick={() => void save(p, onlyStudent)}>{busy ? "Saving…" : `Save ${p.name} (${changes})`}</button>; }
    return <section className="ce"><div className="bs-panel ce-toolbar"><h2>{selection ? (plan?.name ?? "Assessment scores") : "Assessment component scores"}</h2><p>{selection ? "Enter manual marks or adjust recorded CBT marks before submitting scores. Blank CBT marks remain protected." : "For configured subjects only. Recorded CBT marks can be adjusted before submission. Normal subjects remain in the original By Subject and By Student tabs."}</p>{!selection && <><div className="ce-switch"><button type="button" disabled={busy || loading} aria-pressed={mode === "subject"} onClick={() => setMode("subject")}>By Subject</button><button type="button" disabled={busy || loading} aria-pressed={mode === "student"} onClick={() => setMode("student")}>By Student</button></div><div className="ce-selects"><label>Class<select value={classId} disabled={busy || loading} onChange={async (e) => { const id = e.target.value; if (await confirmDiscard()) {
        setDraft({});
        setOriginal({});
        setClassId(id);
    } }}><option value="">Select class</option>{classes.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>{mode === "subject" ? <label>Subject<select value={planId} disabled={busy || loading || !data} onChange={e => setPlanId(e.target.value)}>{data?.plans.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label> : <label>Student<select value={studentId} disabled={busy || loading || !data} onChange={e => setStudentId(e.target.value)}>{data?.students.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>}</div></>}{mode === "subject" && plan && <label>Find student<input type="search" value={search} placeholder="Name or login ID" onChange={e => setSearch(e.target.value)}/></label>}<div className="ce-actions"><span role="status">{dirty ? "Unsaved changes" : "No unsaved changes"}{!online ? " · Offline" : ""}</span><button type="button" disabled={!classId || busy || loading || !online} onClick={() => void refresh()}>Refresh scores</button></div></div>{error && <p className="bs-notice" role="alert">{error}</p>}{loading && <p className="bs-empty">Loading assessment components…</p>}{data && (selection ? !plan : !data.plans.length) && <p className="bs-empty">{selection ? "This subject’s scoring configuration changed or is no longer available. Refresh the broadsheet before entering marks." : "No active component scoring plans for your assigned subjects."}</p>}{data && mode === "subject" && plan && <><div className="bs-panel ce-workbook"><h3>Offline Excel workbook</h3><p>Recorded CBT and manual marks are editable before submission. Grey cells are protected, including missing CBT marks. Leave blanks unchanged. Review imported marks before saving.</p><div className="ce-actions ce-workbook-actions"><button type="button" disabled={busy || loading || !configurationValid(plan) || !data.students.some(s => eligible(data, plan, s))} onClick={() => void downloadWorkbook(plan)}>Download Excel</button><label>Import completed workbook<input type="file" accept=".xlsx" disabled={busy || loading || stale || plan.locked || !configurationValid(plan)} onChange={e => { const file = e.currentTarget.files?.[0]; e.currentTarget.value = ""; if (file)
        void importWorkbook(plan, file); }}/></label></div></div>{selection && subjectTable(plan, data.students.filter(s => eligible(data, plan, s) && `${s.name} ${s.login_id}`.toLowerCase().includes(search.toLowerCase())))}<div className={selection ? "ce-list ce-embedded-mobile" : "ce-list"}>{data.students.filter(s => eligible(data, plan, s) && `${s.name} ${s.login_id}`.toLowerCase().includes(search.toLowerCase())).map(s => card(plan, s))}</div><div className="ce-save">{saveButton(plan)}</div></>}{data && mode === "student" && student && <div className="ce-list">{data.plans.filter(p => eligible(data, p, student)).map(p => <section key={p.id}>{card(p, student)}<div className="ce-save">{saveButton(p, student.id)}</div></section>)}</div>}</section>;
}
