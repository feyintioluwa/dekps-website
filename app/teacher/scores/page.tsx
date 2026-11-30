"use client";

import { ChangeEvent, useEffect, useState, useMemo } from "react";

import { saveTeacherDraft, readTeacherDraft, clearTeacherDraft, type DraftScope } from "@/lib/teacher-offline-drafts";

import * as XLSX from "xlsx";

import "../../admin/students/admin.css";

import "../teacher.css";

import { DialogProvider } from "@/lib/dialog";

type Opt = { id: string; name: string };

type Stu = { id: string; login_id: string; name: string };

type TermInfo = { id: string; label: string; locked: boolean } | null;

type Data = {

  term: TermInfo;

  students: Stu[]; subjects: Opt[];

  studentSubjects: { student_id: string; subject_id: string }[];

  scores: { student_id: string; subject_id: string; kind: string; score: number }[];

};

type Row = { loginId: string; scores: { subjectId: string; kind: string; score: number; expected?: number | null }[] };

type Group = { classId: string; className: string; rows: Row[] };

const API = "/api/teacher/scores";

// Compare names/subjects ignoring capitals and extra spaces

const norm = (v: unknown) => String(v ?? "").toUpperCase().replace(/\s+/g, " ").trim();

export default function TeacherScoresPage() {

  return (

    <DialogProvider watchMessages>

      <TeacherScores />

    </DialogProvider>

  );

}

function TeacherScores() {

  const [signedOut, setSignedOut] = useState(false);

  const [loaded, setLoaded] = useState(false);

  const [term, setTerm] = useState<TermInfo>(null);

  const [classes, setClasses] = useState<Opt[]>([]);

  const [classId, setClassId] = useState("all");

  const [msg, setMsg] = useState("");

  const [busy, setBusy] = useState(false);

  const [pending, setPending] = useState<Group[]>([]);

  const [teacherId, setTeacherId] = useState("");

  const [restore, setRestore] = useState<{ groups: Group[]; savedAt: number } | null>(null);

  const [storageWarning, setStorageWarning] = useState("");

  const [online, setOnline] = useState(true);

  const [uncertain, setUncertain] = useState(false);

  const draftScope = useMemo<DraftScope | null>(() =>

    teacherId && term?.id ? { teacherId, termId: term.id, mode: "excel" } : null,

    [teacherId, term?.id]

  );

  useEffect(() => {

    const update = () => setOnline(navigator.onLine);

    update(); window.addEventListener("online", update); window.addEventListener("offline", update);

    return () => { window.removeEventListener("online", update); window.removeEventListener("offline", update); };

  }, []);

  useEffect(() => {

    if (!draftScope) return;

    const draft = readTeacherDraft<{ groups: Group[] }>(draftScope);

    if (!draft) return;

    const groups = draft.payload?.groups;

    if (!Array.isArray(groups) || !groups.every(g => typeof g.classId === "string" && Array.isArray(g.rows) &&

      g.rows.every(r => typeof r.loginId === "string" && Array.isArray(r.scores) && r.scores.every(s =>

        typeof s.subjectId === "string" && (s.kind === "ca" || s.kind === "exam") &&

        Number.isInteger(s.score) && Number.isInteger(s.expected ?? 0))))) {

      setStorageWarning("An invalid saved Excel draft was found. Please discard it."); return;

    }

    if (groups.length) setRestore({ groups, savedAt: draft.savedAt });

  }, [draftScope]);

  function persist(groups: Group[]) {

    if (draftScope && !saveTeacherDraft(draftScope, { groups }))

      setStorageWarning("Could not back up uploaded scores in this browser. Keep your Excel file safe.");

  }



  useEffect(() => {

    (async () => {

      try {

        const r = await fetch(API);

        const d = await r.json().catch(() => ({}));

        if (r.status === 401) { setSignedOut(true); return; }

        if (!r.ok) { setMsg(d.error || "Something went wrong."); return; }

        setTerm(d.term); setClasses(d.classes);

        const me = await fetch("/api/teacher/me", { cache: "no-store" });

        const identity = await me.json().catch(() => ({}));

        if (!me.ok || typeof identity.teacher?.id !== "string") {

          setStorageWarning("Teacher identity unavailable. Local recovery is disabled.");

        } else setTeacherId(identity.teacher.id);

      } catch {

        setMsg("Could not reach the server. Check your internet and try again.");

      } finally {

        setLoaded(true);

      }

    })();

  }, []);

  const targets = () => (classId === "all" ? classes : classes.filter((c) => c.id === classId));

  const ready = !!term && !term.locked;

  async function fetchClass(cid: string): Promise<Data | null> {

    const r = await fetch(`${API}?classId=${encodeURIComponent(cid)}`, { cache: "no-store" });

    const d = await r.json().catch(() => ({}));

    if (r.status === 401) { setSignedOut(true); return null; }

    if (!r.ok) { setMsg(d.error || "Could not load the class."); return null; }

    return d;

  }

  const allowed = (d: Data, st: Stu, subId: string) => {

    const mine = d.studentSubjects.filter((x) => x.student_id === st.id);

    return mine.length === 0 || mine.some((x) => x.subject_id === subId);

  };

  // ---------- Template: CA (out of 40) and Exam (out of 60) for YOUR subjects ----------

  async function template() {
    setBusy(true); setMsg("Preparing template…");
    try {
      const { Workbook } = await import("exceljs");
      const wb = new Workbook();
      for (const c of targets()) {
        const d = await fetchClass(c.id);
        if (!d) return;
        if (!d.students.length || !d.subjects.length) continue;
        const ws = wb.addWorksheet(c.name.slice(0, 31), {
          views: [{ state: "frozen", xSplit: 1, ySplit: 2, showGridLines: false }],
        });
        const navy = "FF0B203B", gold = "FFD4AD58", pale = "FFF3E7C9";
        const count = 1 + d.subjects.length * 2;
        ws.getColumn(1).width = 32;
        for (let col = 2; col <= count; col++) ws.getColumn(col).width = 12;
        ws.getCell(1, 1).value = "Subject";
        ws.getCell(2, 1).value = "Name/Score";
        d.subjects.forEach((subject, i) => {
          const col = 2 + i * 2;
          ws.mergeCells(1, col, 1, col + 1);
          ws.getCell(1, col).value = subject.name;
          ws.getCell(2, col).value = 40;
          ws.getCell(2, col + 1).value = 60;
          ws.getCell(2, col).numFmt = '0 "marks"';
          ws.getCell(2, col + 1).numFmt = '0 "marks"';
        });
        const marks = new Map(d.scores.map(x => [`${x.student_id}|${x.subject_id}|${x.kind}`, x.score]));
        d.students.forEach((st, i) => {
          const row = i + 3;
          ws.getCell(row, 1).value = st.name;
          d.subjects.forEach((subject, j) => {
            if (!allowed(d, st, subject.id)) return;
            const col = 2 + j * 2;
            ws.getCell(row, col).value = marks.get(`${st.id}|${subject.id}|ca`) ?? null;
            ws.getCell(row, col + 1).value = marks.get(`${st.id}|${subject.id}|exam`) ?? null;
          });
        });
        for (let r = 1; r <= d.students.length + 2; r++) {
          ws.getRow(r).height = r === 1 ? 36 : r === 2 ? 32 : 30;
          for (let col = 1; col <= count; col++) {
            const cell = ws.getCell(r, col);
            const bg = r === 1 ? navy : r === 2 ? (col === 1 ? gold : pale) : r % 2 === 1 ? "FFEFF4FA" : "FFFFFFFF";
            cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: bg } };
            cell.font = { name: "Arial", size: r === 2 ? 11 : 12, bold: true, color: { argb: r === 1 ? "FFFFFFFF" : navy } };
            cell.alignment = { vertical: "middle", horizontal: col === 1 ? "left" : "center", wrapText: r === 1, indent: col === 1 ? 1 : 0 };
            cell.border = { bottom: { style: r <= 2 ? "thin" : "dotted", color: { argb: r <= 2 ? gold : "FFD9E2EE" } }, right: { style: "thin", color: { argb: r <= 2 ? bg : "FFE4EAF2" } } };
          }
        }
      }
      if (!wb.worksheets.length) { setMsg("No students or subjects found to put in the template."); return; }
      const label = classId === "all" ? "My-Classes" : targets()[0]?.name ?? "Class";
      const buffer = await wb.xlsx.writeBuffer();
      const bytes = new Uint8Array(buffer);
      const url = URL.createObjectURL(new Blob([bytes], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
      const link = document.createElement("a");
      link.href = url; link.download = `${label}-scores.xlsx`;
      document.body.appendChild(link); link.click(); link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      setMsg(`Template downloaded (${wb.worksheets.length} sheets). Fill CA (out of 40) and Exam (out of 60). Leave a box empty for no score. Do not change student names, subject headings or tab names.`);
    } catch (error) {
      setMsg(error instanceof Error ? error.message : "Could not prepare the Excel template.");
    } finally { setBusy(false); }
  }

  // ---------- Upload: reads CA/Exam pairs under each subject heading ----------

  async function onFile(e: ChangeEvent<HTMLInputElement>) {

    const file = e.target.files?.[0];

    e.target.value = "";

    if (!file) return;

    setBusy(true); setMsg("Reading file…");

    const wb = XLSX.read(await file.arrayBuffer());

    const groups: Group[] = [];

    const errors: string[] = [];

    const skipped: string[] = [];

    const notFound: string[] = [];

    for (const sheetName of wb.SheetNames) {

      const cls = classId === "all"

        ? classes.find((c) => norm(c.name) === norm(sheetName))

        : classes.find((c) => c.id === classId);

      if (!cls || (classId !== "all" && sheetName !== wb.SheetNames[0])) { skipped.push(sheetName); continue; }

      const d = await fetchClass(cls.id);

      if (!d) { setBusy(false); return; }

      const grid = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[sheetName], { header: 1, defval: "" });

      const head = grid[0] ?? [];

      const maxRow = grid[1] ?? [];

      // Find each subject group from the headings (merged cell value sits in its first column)

      const bySubject = new Map(d.subjects.map((s) => [norm(s.name), s]));

      const cols: { s: Opt; ca: number; exam: number; caMax: number; exMax: number }[] = [];

      for (let c = 1; c < head.length; c++) {

        const t = norm(head[c]);

        if (!t) continue;

        const s = bySubject.get(t);

        if (!s) { errors.push(`${cls.name}: "${String(head[c]).trim()}" is not one of your subjects in this class`); continue; }

        const caMax = Number(maxRow[c]) > 0 ? Number(maxRow[c]) : 40;

        const exMax = Number(maxRow[c + 1]) > 0 ? Number(maxRow[c + 1]) : 60;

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

        if (!nm) continue;

        const found = byName.get(nm);

        if (!found) { notFound.push(`${cls.name}: ${String(line[0]).trim()}`); continue; }

        if (found.length > 1) { errors.push(`${cls.name}: two students are named "${String(line[0]).trim()}"`); continue; }

        const st = found[0];

        const scores: Row["scores"] = [];

        for (const col of cols) {

          for (const [at, kind, mx, label] of [

            [col.ca, "ca", col.caMax, "CA"],

            [col.exam, "exam", col.exMax, "Exam"],

          ] as const) {

            const raw = line[at];

            if (raw === "" || raw === undefined || raw === null) continue;

            const n = Math.round(Number(raw));

            const limit = kind === "ca" ? 40 : 60; // the server checks this again

            if (Number.isNaN(n) || n < 0 || n > Math.min(mx, limit)) errors.push(`${cls.name} ${st.name}: ${col.s.name} ${label} = "${raw}" (max ${Math.min(mx, limit)})`);

            else {

              const old = d.scores.find(x => x.student_id === st.id && x.subject_id === col.s.id && x.kind === kind);

              scores.push({ subjectId: col.s.id, kind, score: n, expected: old?.score ?? null });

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

    setUncertain(false);

    persist(groups);

    const n = groups.reduce((a, g) => a + g.rows.length, 0);

    setMsg(

      `${n} students read from ${groups.length} class${groups.length === 1 ? "" : "es"}.` +

      (skipped.length ? ` Skipped tabs (not one of your classes): ${skipped.join(", ")}.` : "") +

      (notFound.length ? ` Names NOT found on the website (not saved): ${notFound.slice(0, 12).join("; ")}${notFound.length > 12 ? ` … and ${notFound.length - 12} more` : ""}.` : "") +

      " Press Save scores."

    );

  }

  async function save() {

    if (!draftScope || !online || uncertain || !pending.length || !ready) return;

    setBusy(true);

    let saved = 0;

    const unknown: string[] = [];

    // Split into atomic protected transactions of <= 400 score entries.

    const batches: Group[] = [];

    for (const g of pending) {

      let rows: Row[] = [];

      let count = 0;

      for (const row of g.rows) {

        for (const score of row.scores) {

          if (count === 400) { batches.push({ ...g, rows }); rows = []; count = 0; }

          rows.push({ loginId: row.loginId, scores: [score] });

          count++;

        }

      }

      if (rows.length) batches.push({ ...g, rows });

    }

    // Retain all remaining work after each confirmed batch; uncertain requests are never retried blindly.

    let remaining = batches;

    persist(remaining);

    try {

      for (const batch of batches) {

        let response: Response;

        try {

          response = await fetch(API, {

            method: "POST", headers: { "Content-Type": "application/json" },

            body: JSON.stringify({ action: "save-protected", classId: batch.classId, rows: batch.rows }),

          });

        } catch {

          setUncertain(true);

          throw new Error("Connection lost during save. Some scores may have reached the server. Do not retry this upload. Reconnect, download a fresh template, verify marks, and upload again.");

        }

        const result = await response.json().catch(() => null);

        if (response.status === 401) { setSignedOut(true); throw new Error("Session expired. Sign in again."); }

        if (!response.ok) throw new Error(result?.error || "Scores were not saved. Review term locks, approvals, and conflicts.");

        saved += Number(result?.saved ?? 0);

        unknown.push(...(Array.isArray(result?.unknown) ? result.unknown : []));

        remaining = remaining.slice(1);

        setPending(remaining);

        if (remaining.length) persist(remaining);

        else clearTeacherDraft(draftScope);

      }

      setMsg(`${saved} score entries saved safely.${unknown.length ? " Unknown students: " + unknown.join(", ") : ""} The school admin will publish results.`);

    } catch (error) {

      setMsg(error instanceof Error ? error.message : "Could not save scores.");

      setPending(remaining);

    } finally { setBusy(false); }

  }



  return (

    <>

      {!online && <p role="status">Offline. You can keep working in Excel, but saving requires an internet connection.</p>}

      {storageWarning && <p role="status">{storageWarning}</p>}

      {restore && <div role="status" style={{ padding: 12, border: "1px solid #c7a35c", marginBottom: 12 }}>

        Unsaved Excel upload found ({new Date(restore.savedAt).toLocaleString()}). Restoring does not save to the server.

        <button type="button" onClick={() => { setPending(restore.groups); setRestore(null); setUncertain(false); }}>Restore upload</button>

        <button type="button" onClick={() => { if (draftScope) clearTeacherDraft(draftScope); setRestore(null); }}>Discard upload</button>

      </div>}

      {uncertain && <p role="alert">Save status uncertain. Download a fresh template and verify server marks before uploading again.</p>}

      <div className="tch" style={{ minHeight: 0, background: "transparent" }}>

        <header className="tch-header">

          <div className="tch-header-in">

            <div className="tch-brand">

              {/* eslint-disable-next-line @next/next/no-img-element */}

              <img src="/assets/kps-logo.png" alt="School logo" />

              <div>

                <strong>DE KINGS PERFECTION PRIVATE SCHOOL</strong>

                <small>TEACHER PORTAL</small>

              </div>

            </div>

            <a className="tch-btn tch-light" href="/teacher" style={{ display: "inline-flex", alignItems: "center", textDecoration: "none" }}>

              ← Back to dashboard

            </a>

          </div>

        </header>

      </div>

      <main style={{ maxWidth: 1100, margin: "0 auto", padding: "20px 16px 60px" }}>

        <div className="adm">

          <h1>Scores — upload CA & Exam</h1>

          {msg && <p className="adm-msg">{msg}</p>}

          {signedOut && <p>Your session ended. <a href="/teacher">Sign in again</a>.</p>}

          {!signedOut && !loaded && <p>Loading...</p>}

          {!signedOut && loaded && classes.length === 0 && <p>You have no classes or subjects yet. Please see the school admin.</p>}

          {!signedOut && loaded && classes.length > 0 && (

            <>

              {!term && <p className="adm-msg">No current term has been set. Please see the school admin.</p>}

              {term && term.locked && <p className="adm-msg">{term.label} is locked, so scores cannot be changed now.</p>}

              {term && !term.locked && <p style={{ fontWeight: 600 }}>Current term: {term.label}</p>}

              <select value={classId} onChange={(e) => { setClassId(e.target.value); }}>

                <option value="all">All my classes (one file, a tab per class)</option>

                {classes.map((c) => <option key={c.id} value={c.id}>{c.name} only</option>)}

              </select>

              <h2>1. Download template</h2>

              <button disabled={busy || !ready} onClick={template}>{busy ? "Working…" : "Download Excel template"}</button>

              <p style={{ fontSize: ".85rem", color: "#687385", marginTop: 10 }}>

                The sheet has only your subjects. A class teacher gets every subject of their class. Scores already saved are filled in.

              </p>

              <h2>2. Upload filled file</h2>

              <input type="file" accept=".xlsx,.xls" onChange={onFile} disabled={busy || !ready} />

              <button disabled={!pending.length || busy || !ready || !online || uncertain || !!restore || !draftScope} onClick={save}>Save scores</button>

              <p style={{ fontSize: ".85rem", color: "#687385", marginTop: 10 }}>

                CA is out of 40 and Exam is out of 60, regardless of the maximum marks of an individual CBT. Enter the complete CA total, including practical or other manual marks (for example, 16 CBT + 20 practical = 36 CA). Saving replaces the current score; it does not add to it. Refresh the scores after CBT submissions before preparing an upload. Results are published by the school admin.

              </p>

            </>

          )}

        </div>

      </main>

    </>

  );

}
