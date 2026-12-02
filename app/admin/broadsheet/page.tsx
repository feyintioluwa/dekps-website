"use client";
// DKPS partial publication integration v1
import { isPublishedSubject } from "@/lib/publication-locks";
// DKPS compact publication review v1
import PublicationReview, { type PublicationReviewData } from "./PublicationReview";
import { ChangeEvent, useEffect, useRef, useState } from "react";
import * as XLSX from "xlsx";
import { buildAdminLayout, type ClassData, type Change, type Layout } from "@/lib/dkps-broadsheet-model";
import { downloadBroadsheet, readSnapshots, readChanges } from "@/lib/dkps-broadsheet-excel";
import "../students/admin.css";
import "./broadsheet-workspace.css";
import ComponentWorkbook from "./ComponentWorkbook";
import WorkbookReview, { WorkbookIcon } from "./WorkbookReview";
import "./excel-workspace-v3.css";
import { useAdminKey } from "../AdminShell";
import { useConfirm } from "../Dialog";
type Opt = {
    id: string;
    name: string;
};
type Stu = {
    id: string;
    login_id: string;
    name: string;
};
type Data = ClassData;
type Row = {
    loginId: string;
    scores: {
        subjectId: string;
        kind: string;
        score: number;
        expected?: number | null;
    }[];
};
type Group = {
    classId: string;
    className: string;
    rows: Row[];
    components?: Change[];
    preview?: string[];
};
// Compare names/subjects ignoring capitals and extra spaces
const norm = (v: unknown) => String(v ?? "").toUpperCase().replace(/\s+/g, " ").trim();
export default function Broadsheet() {
    const key = useAdminKey();
    const ask = useConfirm();
    const [publicationReview,setPublicationReview] = useState<PublicationReviewData | null>(null);
    const reviewDecision = useRef<((reason:string|null)=>void) | null>(null);
    function finishReview(reason:string|null) { const resolve=reviewDecision.current; reviewDecision.current=null; setPublicationReview(null); resolve?.(reason); }
    useEffect(()=>()=>{reviewDecision.current?.(null);reviewDecision.current=null;},[]);
    const publicationInFlight = useRef(false);
    const [classes, setClasses] = useState<Opt[]>([]);
    const [terms, setTerms] = useState<Record<string, unknown>[] | null>(null);
    const [classId, setClassId] = useState("all");
    const [termId, setTermId] = useState("");
    const [termLabel, setTermLabel] = useState("First Term");
    const [session, setSession] = useState("2026/2027");
    const [msg, setMsg] = useState("");
    const [busy, setBusy] = useState(false);
    const [pending, setPending] = useState<Group[]>([]);
    const [overwrites, setOverwrites] = useState<string[]>([]);
    const [componentDirty, setComponentDirty] = useState(false), [componentBusy, setComponentBusy] = useState(false);
    async function changeScope(field: "term" | "class", value: string) { if (busy || componentBusy)
        return; if ((pending.length || componentDirty) && !await ask({ title: "Discard workbook changes?", message: "Switching the academic context will discard unsaved workbook changes.", confirmText: "Discard and switch" }))
        return; setPending([]); setOverwrites([]); setComponentDirty(false); if (field === "term")
        setTermId(value);
    else
        setClassId(value); }
    const h = { "Content-Type": "application/json", "x-admin-key": key };
    async function unlock() {
        const r = await fetch("/api/admin/broadsheet", { headers: h });
        const d = await r.json();
        if (!r.ok)
            return setMsg(d.error);
        setClasses(d.classes);
        setTerms(d.terms);
        setMsg("");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
    useEffect(() => { unlock(); }, []);
    const targets = () => (classId === "all" ? classes : classes.filter((c) => c.id === classId));
    async function fetchClass(cid: string): Promise<Data | null> {
        const r = await fetch(`/api/admin/broadsheet?classId=${cid}&termId=${termId}`, { headers: h });
        const d = await r.json();
        if (!r.ok) {
            setMsg(d.error);
            return null;
        }
        return d;
    }
    const allowed = (d: Data, st: Stu, subId: string) => {
        const mine = d.studentSubjects.filter((x) => x.student_id === st.id);
        return mine.length === 0 || mine.some((x) => x.subject_id === subId);
    };
    // Export every assigned subject with its current assessment components.
    async function template() {
        if (!termId)
            return setMsg("Choose the term first.");
        setBusy(true);
        setMsg("Preparing styled template…");
        try {
            const layouts: Layout[] = [];
            for (const c of targets()) {
                const d = await fetchClass(c.id);
                if (!d)
                    return;
                layouts.push(buildAdminLayout(d, c.id, c.name));
            }
            await downloadBroadsheet(layouts, termId, `${classId === "all" ? "All-Classes" : targets()[0]?.name ?? "Class"}-broadsheet.xlsx`);
            setMsg("Template downloaded. Grey cells are protected; edit manual marks only. Blank marks are not deleted. Do not change names, headings or tabs.");
        }
        catch (e) {
            setMsg(e instanceof Error ? e.message : "Could not prepare template.");
        }
        finally {
            setBusy(false);
        }
    }
    // ---------- Upload: reads CA/Exam pairs under each subject heading ----------
    async function onFile(e: ChangeEvent<HTMLInputElement>) {
        const file = e.target.files?.[0];
        e.target.value = "";
        if (!file)
            return;
        if (file.size > 20 * 1024 * 1024)
            return setMsg("Choose an Excel workbook under 20 MB.");
        if (!termId)
            return setMsg("Choose the term first.");
        setBusy(true);
        setMsg("Reading file…");
        setPending([]);
        setOverwrites([]);
        try {
            const wb = XLSX.read(await file.arrayBuffer());
            const snapshots = await readSnapshots(wb, termId);
            if (snapshots) {
                const groups: Group[] = [];
                const over: string[] = [];
                for (const snapshot of snapshots) {
                    const cls = targets().find(c => c.id === snapshot.layout.classId);
                    if (!cls)
                        throw Error("Workbook contains a class outside the selected scope.");
                    const d = await fetchClass(cls.id);
                    if (!d)
                        return;
                    const current = buildAdminLayout(d, cls.id, cls.name);
                    const changes = await readChanges(wb, snapshot, current);
                    const legacy = new Map<string, Row>();
                    const componentChanges = changes.filter(x => x.planId !== null);
                    for (const x of changes.filter(x => x.planId === null)) {
                        const row = legacy.get(x.loginId) ?? { loginId: x.loginId, scores: [] };
                        row.scores.push({ subjectId: x.subjectId, kind: x.component, score: x.score, expected: x.expected });
                        legacy.set(x.loginId, row);
                        if (d.scores.some(s => s.student_id === x.studentId && s.subject_id === x.subjectId && s.kind === x.component && s.source === "teacher"))
                            over.push(`${cls.name}: ${x.loginId} — ${d.subjects.find(s => s.id === x.subjectId)?.name ?? x.subjectId} ${x.component}`);
                    }
                    if (legacy.size || componentChanges.length)
                        groups.push({ classId: cls.id, className: cls.name, rows: [...legacy.values()], components: componentChanges, preview: changes.map(x => `${cls.name} · ${d.students.find(s => s.id === x.studentId)?.name ?? x.loginId} · ${d.subjects.find(s => s.id === x.subjectId)?.name ?? x.subjectId} ${x.component}: ${x.expected ?? "—"} → ${x.score}`) });
                }
                setPending(groups);
                setOverwrites(over);
                setMsg(groups.length ? `${groups.reduce((n, g) => n + g.rows.reduce((a, r) => a + r.scores.length, 0) + (g.components?.length ?? 0), 0)} changed marks across ${groups.length} classes ready for review. Press Save scores to confirm.` : "No manual score changes detected.");
                return;
            }
            // Legacy workbooks may still be imported for traditional subjects only.
            if (Object.values(wb.Sheets).some(ws => Object.keys(ws).some(k => !k.startsWith("!") && ws[k]?.f)))
                throw Error("Formulas are not allowed in score workbooks.");
            const groups: Group[] = [];
            const errors: string[] = [];
            const skipped: string[] = [];
            const notFound: string[] = [];
            const over: string[] = [];
            for (const sheetName of wb.SheetNames) {
                const cls = classId === "all"
                    ? classes.find((c) => norm(c.name) === norm(sheetName))
                    : classes.find((c) => c.id === classId);
                if (!cls || (classId !== "all" && sheetName !== wb.SheetNames[0])) {
                    skipped.push(sheetName);
                    continue;
                }
                const d = await fetchClass(cls.id);
                if (!d) {
                    setBusy(false);
                    return;
                }
                const grid = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[sheetName], { header: 1, defval: "" });
                const head = grid[0] ?? [];
                const maxRow = grid[1] ?? [];
                // Find each subject group from the headings (merged cell value sits in its first column)
                const bySubject = new Map(d.subjects.filter(s => !d.componentPlans.some(p => p.subject_id === s.id)).map((s) => [norm(s.name), s]));
                const cols: {
                    s: Opt;
                    ca: number;
                    exam: number;
                    caMax: number;
                    exMax: number;
                }[] = [];
                for (let c = 1; c < head.length; c++) {
                    const t = norm(head[c]);
                    if (!t)
                        continue;
                    const s = bySubject.get(t);
                    if (!s) {
                        errors.push(`${cls.name}: subject "${String(head[c]).trim()}" is not one of this class's subjects`);
                        continue;
                    }
                    const caMax = 40;
                    const exMax = 60;
                    if (Number(maxRow[c]) !== 40 || Number(maxRow[c + 1]) !== 60) {
                        errors.push(`${cls.name}: ${s.name} needs the original 40/60 headings. Download a fresh workbook.`);
                        continue;
                    }
                    cols.push({ s, ca: c, exam: c + 1, caMax, exMax });
                }
                // Match students by name
                const byName = new Map<string, Stu[]>();
                for (const st of d.students) {
                    const k = norm(st.name);
                    byName.set(k, [...(byName.get(k) ?? []), st]);
                }
                const rows: Row[] = [];
                for (let i = 2; i < grid.length; i++) {
                    const line = grid[i];
                    const nm = norm(line[0]);
                    if (!nm)
                        continue;
                    const found = byName.get(nm);
                    if (!found) {
                        notFound.push(`${cls.name}: ${String(line[0]).trim()}`);
                        continue;
                    }
                    if (found.length > 1) {
                        errors.push(`${cls.name}: two students are named "${String(line[0]).trim()}"`);
                        continue;
                    }
                    const st = found[0];
                    const scores: Row["scores"] = [];
                    for (const col of cols) {
                        for (const [at, kind, mx, label] of [
                            [col.ca, "ca", col.caMax, "CA"],
                            [col.exam, "exam", col.exMax, "Exam"],
                        ] as const) {
                            const raw = line[at];
                            if (raw === "" || raw === undefined || raw === null)
                                continue;
                            const n = Number(raw);
                            const existing = d.scores.find(x => x.student_id === st.id && x.subject_id === col.s.id && x.kind === kind);
                            if (existing?.score === n)
                                continue;
                            if (!allowed(d, st, col.s.id) || d.termLocked || isPublishedSubject(d, st.login_id, col.s.id) || d.lockedSubjects.includes(col.s.id) || existing?.source === "cbt" || d.legacyCbt.some(a => a.subject_id === col.s.id && (a.kind === (kind === "ca" ? "test1" : "exam") || a.kind === "combined" || (kind === "ca" && a.kind === "test2")))) {
                                errors.push(`${cls.name} ${st.name}: ${col.s.name} ${label} is protected.`);
                                continue;
                            }
                            if (typeof raw !== "number" || !Number.isInteger(n) || n < 0 || n > mx)
                                errors.push(`${cls.name} ${st.name}: ${col.s.name} ${label} = "${raw}" (max ${mx})`);
                            else {
                                scores.push({ subjectId: col.s.id, kind, score: n, expected: existing?.score ?? null });
                                // Was this score entered by a teacher, and does the file change it?
                                if (d.scores.some((x) => x.student_id === st.id && x.subject_id === col.s.id && x.kind === kind && x.source === "teacher" && x.score !== n)) {
                                    over.push(`${cls.name} ${st.name}: ${col.s.name} ${label}`);
                                }
                            }
                        }
                    }
                    rows.push({ loginId: st.login_id, scores });
                }
                groups.push({ classId: cls.id, className: cls.name, rows });
            }
            setBusy(false);
            if (errors.length) {
                setPending([]);
                return setMsg(`Fix these and re-upload: ${errors.slice(0, 8).join("; ")}${errors.length > 8 ? ` … and ${errors.length - 8} more` : ""}`);
            }
            setPending(groups);
            setOverwrites(over);
            const n = groups.reduce((a, g) => a + g.rows.length, 0);
            setMsg(`${n} students read from ${groups.length} class${groups.length === 1 ? "" : "es"}.` +
                (skipped.length ? ` Skipped tabs (no matching class): ${skipped.join(", ")}.` : "") +
                (notFound.length ? ` Names NOT found on the website (not saved): ${notFound.slice(0, 12).join("; ")}${notFound.length > 12 ? ` … and ${notFound.length - 12} more` : ""}.` : "") +
                (over.length ? ` ${over.length} score${over.length === 1 ? "" : "s"} entered by teachers will be replaced (you will be asked to confirm).` : "") +
                " Press Save scores.");
        }
        catch (e) {
            setPending([]);
            setOverwrites([]);
            setMsg(e instanceof Error ? e.message : "Workbook rejected.");
        }
        finally {
            setBusy(false);
        }
    }
    async function post(cid: string, body: object) {
        const r = await fetch("/api/admin/broadsheet", { method: "POST", headers: h, body: JSON.stringify({ termId, classId: cid, ...body }) });
        const d = await r.json();
        if (!r.ok)
            throw new Error(d.error);
        return d;
    }
    async function save() {
        if (busy || componentBusy || !pending.length)
            return;
        const count = pending.reduce((n, g) => n + g.rows.reduce((a, r) => a + r.scores.length, 0) + (g.components?.length ?? 0), 0);
        if (!(await ask({ title: overwrites.length ? "Replace saved scores?" : "Save workbook changes?", message: `Save ${count} changed manual marks?${overwrites.length ? ` ${overwrites.length} teacher marks will be replaced.` : ""} Component scores are checked against their downloaded values. Each class or plan saves separately.`, confirmText: "Save scores", danger: overwrites.length > 0 })))
            return;
        setBusy(true);
        let saved = 0;
        try {
            for (const g of pending) {
                if (g.rows.some(r => r.scores.length)) {
                    const d = await post(g.classId, { action: "save", rows: g.rows });
                    saved += Number(d.saved ?? 0);
                }
                const batches = new Map<string, Change[]>();
                for (const x of g.components ?? []) {
                    if (!x.planId)
                        throw Error("Missing component plan.");
                    const list = batches.get(x.planId) ?? [];
                    list.push(x);
                    batches.set(x.planId, list);
                }
                for (const [planId, list] of batches) {
                    for (let i = 0; i < list.length; i += 400) {
                        const r = await fetch("/api/admin/components", { method: "POST", headers: h, body: JSON.stringify({ planId, rows: list.slice(i, i + 400).map(x => ({ student_id: x.studentId, component: x.component, score: x.score, expected: x.expected })) }) });
                        const d = await r.json();
                        if (!r.ok)
                            throw Error(d.error || "Component import failed.");
                        saved += Number(d.saved ?? 0);
                    }
                }
            }
            setMsg(`${saved} scores saved.`);
        }
        catch (e) {
            setMsg(`${saved} scores saved before import stopped. ${e instanceof Error ? e.message : "Import failed."} Download a fresh workbook before retrying.`);
        }
        finally {
            setPending([]);
            setOverwrites([]);
            setBusy(false);
        }
    }
    async function fillRemarks() {
        if (!termId)
            return setMsg("Choose the term first.");
        setBusy(true);
        try {
            const lines: string[] = [];
            for (const c of targets()) {
                const d = await post(c.id, { action: "remarks" });
                lines.push(`${c.name}: ${d.filled}`);
            }
            setMsg(`Remarks filled (students per class) — ${lines.join(", ")}. Remarks already written were kept.`);
        }
        catch (e) {
            setMsg((e as Error).message);
        }
        setBusy(false);
    }
    // DKPS: named publication blockers
    // DKPS partial publication: review every class before requesting any write.
    async function publish() {
        if (busy || componentBusy || publicationInFlight.current) return;
        if (!termId) return setMsg("Choose the term first.");
        const selectedClasses = targets();
        if (!selectedClasses.length) return setMsg("Choose a class first.");
        if (!termLabel.trim() || !session.trim()) return setMsg("Enter the term name and session.");
        publicationInFlight.current = true;
        setBusy(true);
        setMsg("Checking score approvals…");
        type Readiness = { subject_id: string; subject_name: string; ready: boolean; approval_status: string; reason: string; required_count: number; complete_count: number };
        type ClassCheck = { cls: Opt; partialAvailable: boolean; missing: string[]; subjects: Readiness[] };
        const checks: ClassCheck[] = [];
        const lines: string[] = [];
        const skipped: string[] = [];
        let checkingClass = "";
        let publishing = false;
        try {
            for (const cls of selectedClasses) {
                checkingClass = cls.name;
                const d = await post(cls.id, { action: "publishCheck" });
                if (!Array.isArray(d.missingSubjects) || !d.missingSubjects.every((name: unknown) => typeof name === "string")) throw Error("Could not verify the approval check. Update the server before publishing.");
                const partialAvailable = d.partialAvailable === true;
                const subjects: Readiness[] = partialAvailable ? d.subjects : [];
                if (partialAvailable && (!Array.isArray(subjects) || !subjects.length || subjects.some(s => !s || typeof s.subject_id !== "string" || typeof s.subject_name !== "string" || typeof s.ready !== "boolean" || typeof s.reason !== "string" || typeof s.approval_status !== "string"))) throw Error("Invalid publication readiness response.");
                checks.push({ cls, partialAvailable, missing: d.missingSubjects, subjects });
            }
            const blockers = checks.filter(c => c.missing.length);
            let reason = "";
            if (blockers.length) {
                const unavailable = checks.some(c => !c.partialAvailable);
                const approvedCount = checks.reduce((n,c)=>n+c.subjects.filter(s=>s.ready).length,0);
                const missingCount = blockers.reduce((n,c)=>n+c.missing.length,0);
                const rows = blockers.flatMap(c => c.partialAvailable
                    ? c.subjects.filter(s=>!s.ready).map(s=>({ className:c.cls.name, subjectName:s.subject_name, status:s.approval_status, reason:s.reason }))
                    : c.missing.map(subjectName=>({ className:c.cls.name, subjectName, status:"not approved", reason:"Review Score Approvals" })));
                const skippedClasses = checks.filter(c=>c.partialAvailable && !c.subjects.some(s=>s.ready)).map(c=>c.cls.name);
                const canPublish = !unavailable && approvedCount > 0;
                setMsg("");
                const answer = await new Promise<string | null>(resolve => {
                    reviewDecision.current = resolve;
                    setPublicationReview({ rows, approvedCount, missingCount, skippedClasses, canPublish,
                        blockedMessage: unavailable ? "Publication requires approval of every subject." : "No approved, complete subjects are ready." });
                });
                if (answer === null || !canPublish) { setMsg(canPublish ? "Publication cancelled. No changes made." : "Publication blocked. No changes made."); return; }
                reason = answer.trim();
                if (!reason || reason.length > 1000) { setMsg("Enter an override reason of 1–1000 characters."); return; }
                if (!await ask({ title: "Publish incomplete results?", message: "Only approved, complete subjects will be published. Existing published marks stay protected.", confirmText: "Publish Anyway", cancelText: "Cancel", danger: true })) {
                    setMsg("Publication cancelled. No changes made."); return;
                }
            } else if (!await ask({ title: classId === "all" ? "Publish results for ALL classes?" : "Publish results for this class?", message: "All selected classes passed the approval check. Students will be able to see these results.", confirmText: "Publish" })) {
                setMsg("Publication cancelled. No changes made."); return;
            }
            publishing = true;
            for (const c of checks) {
                checkingClass = c.cls.name;
                if (c.missing.length && !c.subjects.some(s=>s.ready)) { skipped.push(c.cls.name); continue; }
                const d = c.missing.length ? await post(c.cls.id, { action: "publishPartial", termLabel, session, reason, expectedSubjects: c.subjects.filter(s=>s.ready).map(s=>s.subject_id) }) : await post(c.cls.id, { action: "publish", termLabel, session });
                lines.push(`${c.cls.name}: ${d.published} student result(s)${c.missing.length ? " (partial)" : ""}`);
            }
            setMsg(`Published — ${lines.join("; ")}${skipped.length ? `\nSkipped (no eligible subjects): ${skipped.join(", ")}.` : ""}`);
        } catch (e) {
            const prefix = publishing ? (lines.length ? `Publication confirmed: ${lines.join("; ")}.\n` : "No publication confirmed.\n") : "Approval check failed. No publication requested.\n";
            setMsg(`${prefix}${checkingClass ? `${checkingClass}: ` : ""}${e instanceof Error ? e.message : "Unexpected error."}${publishing ? " Refresh to verify publication before retrying." : ""}`);
        } finally { publicationInFlight.current = false; setBusy(false); }
    }
    async function unpublish() {
        if (!termId)
            return setMsg("Choose the term first.");
        if (!(await ask({
            title: classId === "all" ? "Unpublish results for ALL classes?" : "Unpublish results for this class?",
            message: "Students will no longer be able to see these results. Scores and remarks are kept, and you can publish again at any time.",
            confirmText: "Unpublish",
            danger: true,
        })))
            return;
        setBusy(true);
        try {
            const lines: string[] = [];
            for (const c of targets()) {
                const d = await post(c.id, { action: "unpublish" });
                lines.push(`${c.name}: ${d.removed}`);
            }
            setMsg(`Unpublished — ${lines.join(", ")}`);
        }
        catch (e) {
            setMsg((e as Error).message);
        }
        setBusy(false);
    }
    // ---------- Backup: every saved score for the chosen term, all classes ----------
    async function backup() {
        if (!termId)
            return setMsg("Choose the term first.");
        setBusy(true);
        setMsg("Preparing backup…");
        try {
            const r = await fetch(`/api/admin/broadsheet?export=1&termId=${termId}`, { headers: h });
            const d = await r.json();
            if (!r.ok) {
                setMsg(d.error || "Could not prepare the backup.");
                setBusy(false);
                return;
            }
            const term = terms?.find((t) => String(t.id) === termId);
            const termName = term ? label(term) : termId;
            const head = ["Class", "Login ID", "Name", "Subject", "Type", "Score", "Source", "Last updated"];
            const lines = (d.rows as {
                cls: string;
                loginId: string;
                name: string;
                subject: string;
                type: string;
                score: number;
                source: string;
                updated: string;
            }[]).map((x) => [
                x.cls, x.loginId, x.name, x.subject, x.type, x.score, x.source, x.updated ? new Date(x.updated).toLocaleString() : "",
            ]);
            const wb = XLSX.utils.book_new();
            const ws = XLSX.utils.aoa_to_sheet([head, ...lines]);
            ws["!cols"] = [{ wch: 12 }, { wch: 16 }, { wch: 30 }, { wch: 28 }, { wch: 7 }, { wch: 7 }, { wch: 9 }, { wch: 20 }];
            XLSX.utils.book_append_sheet(wb, ws, "Scores");
            XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([
                ["Term", termName],
                ["Exported", new Date().toLocaleString()],
                ["Scores in this file", lines.length],
            ]), "Info");
            const day = new Date().toISOString().slice(0, 10);
            XLSX.writeFile(wb, `Scores-backup-${termName.replace(/[^A-Za-z0-9]+/g, "-")}-${day}.xlsx`);
            setMsg(`Backup downloaded: ${lines.length} scores. Keep the file somewhere safe (for example Google Drive or email it to yourself).`);
        }
        catch {
            setMsg("Could not prepare the backup.");
        }
        setBusy(false);
    }
    const label = (t: Record<string, unknown>) => t.term && t.session ? `${t.term} — ${t.session}` : String(t.name ?? t.term ?? t.label ?? t.id);
    return (<div className="adm dkps-bs-workspace">
      <header className="dkps-bs-hero"><span className="dkps-bs-kicker">ACADEMICS / RESULTS</span><h1>Broadsheet workspace</h1><p>Manage score workbooks, publish results and maintain backups. Online score entry remains with teachers.</p></header>
      {msg && <p className="adm-msg" role="status" style={{whiteSpace:"pre-line",overflowWrap:"anywhere"}}>{msg}</p>}
      {classes.length > 0 && <>
        <section className="dkps-bs-card dkps-bs-context"><h2>Academic context</h2><div className="dkps-bs-fields">
          <label>Term{terms ? <select value={termId} disabled={busy || componentBusy} onChange={e => void changeScope("term", e.target.value)}><option value="">Select term</option>{terms.map(t => <option key={String(t.id)} value={String(t.id)}>{label(t)}</option>)}</select> : <input value={termId} disabled={busy || componentBusy} onChange={e => void changeScope("term", e.target.value)} placeholder="Term ID (uuid)"/>}</label>
          <label>Class<select value={classId} disabled={busy || componentBusy} onChange={e => void changeScope("class", e.target.value)}><option value="all">All classes</option>{classes.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
        </div></section>
        <div className="dkps-bs-grid dkps-excel-grid">
          <section className="dkps-bs-card dkps-excel-card"><div className="dkps-excel-head"><WorkbookIcon kind="download"/><div><span className="dkps-bs-kicker">STEP 01</span><h2>Download broadsheet</h2></div></div><p>Get the original DKPS Excel workbook for {classId === "all" ? "all classes" : classes.find(c => c.id === classId)?.name ?? "this class"}, including configured assessment components.</p><p className="dkps-excel-note">Edit manual marks only. Grey cells are protected.</p><div className="dkps-excel-actions"><button type="button" disabled={busy || componentBusy || !termId} onClick={template}>{busy ? "Working…" : "Download Excel template"}</button></div></section>
          <section className="dkps-bs-card dkps-excel-card"><div className="dkps-excel-head"><WorkbookIcon kind="upload"/><div><span className="dkps-bs-kicker">STEP 02</span><h2>Upload completed workbook</h2></div></div><p>Choose your edited workbook. Scores are reviewed before they are saved.</p><label className="dkps-excel-picker">Choose Excel file<input type="file" accept=".xlsx,.xls" onChange={onFile} disabled={busy || componentBusy || !termId}/><small>.xlsx or .xls · Maximum 20 MB</small></label><p className="dkps-excel-note" role="status">{pending.length ? `${pending.reduce((n, g) => n + g.rows.reduce((a, r) => a + r.scores.length, 0) + (g.components?.length ?? 0), 0)} manual mark changes ready to save.` : "No changes awaiting review."}</p></section>
        </div>
        {!!pending.length && <section className="dkps-bs-card dkps-excel-review"><div className="dkps-excel-head"><WorkbookIcon kind="review"/><div><span className="dkps-bs-kicker">STEP 03</span><h2>Review and save marks</h2></div></div><div className="dkps-excel-summary"><div><strong>{pending.reduce((n,g)=>n+g.rows.reduce((a,r)=>a+r.scores.length,0)+(g.components?.length??0),0)}</strong><small>Changed marks</small></div><div><strong>{pending.length}</strong><small>Classes</small></div></div>{!!overwrites.length && <p className="dkps-excel-warning">{overwrites.length} existing teacher marks will be replaced if you confirm.</p>}<WorkbookReview lines={pending.flatMap(g=>g.preview?.length?g.preview:g.rows.map(r=>`${g.className} · ${r.loginId} · ${r.scores.length} mark changes (legacy workbook)`))} /><div className="dkps-excel-actions"><button type="button" disabled={busy || componentBusy} onClick={save}>Save scores</button></div></section>}
        <ComponentWorkbook key={`${termId}|${classId}`} termId={termId} classId={classId} className={classes.find(c => c.id === classId)?.name ?? "Class"} adminKey={key} onDirtyChange={setComponentDirty} onBusyChange={setComponentBusy} disabled={busy}/>
        <section className="dkps-bs-card"><span className="dkps-bs-kicker">03 / PUBLICATION</span><h2>Publish to student portal</h2><div className="dkps-bs-fields"><label>Term label<input value={termLabel} disabled={busy || componentBusy} onChange={e => setTermLabel(e.target.value)} placeholder="First Term"/></label><label>Session<input value={session} disabled={busy || componentBusy} onChange={e => setSession(e.target.value)} placeholder="Session"/></label></div><div className="dkps-bs-actions"><button disabled={busy || componentBusy || !termId} onClick={publish}>{classId === "all" ? "Publish all classes" : "Publish this class"}</button><button className="dkps-bs-danger" disabled={busy || componentBusy || !termId} onClick={unpublish}>{classId === "all" ? "Unpublish all classes" : "Unpublish this class"}</button></div><p>Totals, average and grade are calculated from CA + Exam. Re-publishing updates existing results.</p></section>
        {publicationReview && <PublicationReview data={publicationReview} onDecision={finishReview}/>}
        <section className="dkps-bs-card"><span className="dkps-bs-kicker">04 / BACKUP</span><h2>Download term backup</h2><p>Keep a copy of saved CA and Exam totals before a large import or publication.</p><button disabled={busy || componentBusy || !termId} onClick={backup}>Download scores backup</button></section>
      </>}
    </div>);
}
