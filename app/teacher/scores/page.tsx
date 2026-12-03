"use client";

import { ChangeEvent, useEffect, useState, useMemo } from "react";

import { saveTeacherDraft, readTeacherDraft, clearTeacherDraft, type DraftScope } from "@/lib/teacher-offline-drafts";

import * as XLSX from "xlsx";
import { groupForPlan, META_SHEET, type Layout, type Plan, type Change, type SubjectGroup } from "@/lib/dkps-broadsheet-model";
import { downloadBroadsheet, readSnapshots, readChanges } from "@/lib/dkps-broadsheet-excel";
import { isPublishedSubject } from "@/lib/publication-locks";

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

type ComponentRow = { student_id: string; component: string; score: number; expected: number | null };
type Group = { classId: string; className: string; rows: Row[]; componentPlanId?: string; componentRows?: ComponentRow[] };
type ExcelData = Data & { assignedSubjects: (Opt & { component: boolean })[]; frozenSubjectIds: string[]; published: string[]; publishedSubjects?: Record<string,string[]> };
type ComponentData = { term: { id: string }; plans: (Plan & { locked: boolean })[]; marks: {plan_id:string;student_id:string;component:string;score:number}[]; published:string[]; publishedSubjects?: Record<string,string[]> };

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

      (g.componentPlanId === undefined ? g.componentRows === undefined : typeof g.componentPlanId === "string" && g.rows.length === 0 && Array.isArray(g.componentRows) && g.componentRows.every(r => typeof r.student_id === "string" && typeof r.component === "string" && Number.isInteger(r.score) && (r.expected === null || Number.isInteger(r.expected)))) &&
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

  // The new workbook uses the same assigned subject list and component
  // permissions as the online broadsheet. The old CA/Exam upload remains below.
  async function fetchLayout(cls: Opt): Promise<Layout> {
    if (!term) throw Error("No active academic term.");
    const r=await fetch(`${API}?classId=${encodeURIComponent(cls.id)}&view=excel`,{cache:"no-store"});
    const d=await r.json();
    if(r.status===401)setSignedOut(true);
    if(!r.ok)throw Error(d.error || "Could not load Excel scores.");
    const data=d as ExcelData;
    if(data.term?.id!==term.id || !Array.isArray(data.assignedSubjects) || !Array.isArray(data.frozenSubjectIds) || !Array.isArray(data.published))throw Error("Term or score configuration changed. Refresh the page.");
    let comp: ComponentData | null=null;
    if(data.assignedSubjects.some(s=>s.component)){
      const res=await fetch(`/api/teacher/components?classId=${encodeURIComponent(cls.id)}`,{cache:"no-store"});
      const body=await res.json();
      if(res.status===401)setSignedOut(true);
      if(!res.ok)throw Error(body.error || "Could not load assessment components.");
      comp=body as ComponentData;
      if(comp.term.id!==term.id || !Array.isArray(comp.plans) || !Array.isArray(comp.marks) || !Array.isArray(comp.published))throw Error("Component configuration changed. Refresh the page.");
    }
    const plans=new Map((comp?.plans??[]).map(plan=>[plan.subject_id,plan]));
    const groups=data.assignedSubjects.map((s):SubjectGroup=>{
      if(s.component){
        const plan=plans.get(s.id);
        if(!plan)throw Error(`Scoring plan for ${s.name} changed. Refresh the page.`);
        return groupForPlan(plan,s.name);
      }
      if(plans.has(s.id))throw Error("Scoring configuration changed. Refresh the page.");
      return {id:s.id,name:s.name,planId:null,fields:[{id:"ca",label:"CA",max:40,source:"manual"},{id:"exam",label:"Exam",max:60,source:"manual"}]};
    });
    const legacy=new Map(data.scores.map(s=>[`${s.student_id}|${s.subject_id}|${s.kind}`,s.score]));
    const marks=new Map((comp?.marks??[]).map(s=>[`${s.student_id}|${s.plan_id}|${s.component}`,s.score]));
    const cells=data.students.map(st=>groups.flatMap(g=>g.fields.map(f=>{
      const eligible=allowed(data,st,g.id);
      const value=eligible?(g.planId?marks.get(`${st.id}|${g.planId}|${f.id}`):legacy.get(`${st.id}|${g.id}|${f.id}`))??null:null;
      if(value!==null&&(!Number.isInteger(value)||value<0||value>f.max))throw Error(`Invalid saved mark for ${g.name}.`);
      const locked=!!data.term?.locked||data.frozenSubjectIds.includes(g.id)||isPublishedSubject(data,st.login_id,g.id)||!!plans.get(g.id)?.locked||isPublishedSubject(comp,st.login_id,g.id);
      return {value,eligible,editable:eligible&&!locked&&(f.source==="manual"||!!g.planId&&value!==null)};
    })));
    return {allowRecordedCbt:true,classId:cls.id,className:cls.name,students:data.students,groups,cells};
  }
  async function template() {
    if(!term)return;
    setBusy(true);setMsg("Preparing template…");
    try{
      const layouts:Layout[]=[];
      for(const cls of targets())layouts.push(await fetchLayout(cls));
      await downloadBroadsheet(layouts,term.id,`${classId==="all"?"My-Classes":targets()[0]?.name??"Class"}-scores.xlsx`);
      setMsg("Template downloaded. Edit manual or recorded CBT marks in unlocked cells. Grey cells are protected. Keep student names and headings unchanged.");
    }catch(error){setMsg(error instanceof Error?error.message:"Could not prepare the Excel template.");}
    finally{setBusy(false);}
  }

  function groupChanges(cls:Opt, changes:Change[]):Group[]{
    const legacy:Group={classId:cls.id,className:cls.name,rows:[]};
    const plans=new Map<string,Group>();
    for(const row of changes){
      if(row.planId){
        let group=plans.get(row.planId);
        if(!group){group={classId:cls.id,className:cls.name,rows:[],componentPlanId:row.planId,componentRows:[]};plans.set(row.planId,group);}
        group.componentRows!.push({student_id:row.studentId,component:row.component,score:row.score,expected:row.expected});
      }else{
        if(row.component!=="ca"&&row.component!=="exam")throw Error("Invalid CA/Exam field.");
        legacy.rows.push({loginId:row.loginId,scores:[{subjectId:row.subjectId,kind:row.component,score:row.score,expected:row.expected}]});
      }
    }
    return [...(legacy.rows.length?[legacy]:[]),...plans.values()];
  }

  async function importModern(wb:XLSX.WorkBook){
    if(!term)throw Error("No active term.");
    const snapshots=await readSnapshots(wb,term.id);
    if(!snapshots)throw Error("Workbook metadata is missing.");
    const groups:Group[]=[];
    let count=0;
    for(const snapshot of snapshots){
      const cls=targets().find(c=>c.id===snapshot.layout.classId);
      if(!cls)throw Error("The workbook includes a class outside your selection.");
      const layout=await fetchLayout(cls);
      const changes=await readChanges(wb,snapshot,layout);
      count+=changes.length;
      groups.push(...groupChanges(cls,changes));
    }
    setPending(groups);setUncertain(false);
    if(groups.length)persist(groups);else if(draftScope)clearTeacherDraft(draftScope);
    setMsg(count?`${count} changed marks ready for review. Press Save scores. Nothing has been saved yet.`:"No changed marks found in the workbook.");
  }

  // ---------- Upload: reads CA/Exam pairs under each subject heading ----------

  async function onFile(e: ChangeEvent<HTMLInputElement>) {

    const file = e.target.files?.[0];

    e.target.value = "";

    if (!file) return;

    setBusy(true); setMsg("Reading file…");

    try {
    if(file.size>15*1024*1024)throw Error("Choose a workbook under 15 MB.");
    const wb = XLSX.read(await file.arrayBuffer());
    if(wb.Sheets[META_SHEET]){await importModern(wb);return;}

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
    }catch(error){setPending([]);setMsg(error instanceof Error?error.message:"Could not read workbook.");}
    finally{setBusy(false);}
  }

  async function save() {

    if (!draftScope || !online || uncertain || !pending.length || !ready) return;

    setBusy(true);

    let saved = 0;

    const unknown: string[] = [];

    // Split into atomic protected transactions of <= 400 score entries.

    const batches: Group[] = [];

    for (const g of pending) {
      if(g.componentPlanId){
        const componentRows=g.componentRows??[];
        for(let i=0;i<componentRows.length;i+=400)batches.push({...g,rows:[],componentRows:componentRows.slice(i,i+400)});
        continue;
      }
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

          response = await fetch(batch.componentPlanId ? "/api/teacher/components" : API, {

            method: "POST", headers: { "Content-Type": "application/json" },

            body: JSON.stringify(batch.componentPlanId ? {planId:batch.componentPlanId,rows:batch.componentRows,expectedTermId:term?.id} : { action: "save-protected", classId: batch.classId, rows: batch.rows, expectedTermId:term?.id }),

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

          <h1>Excel Broadsheet — scores</h1>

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

                The sheet includes all your assigned subjects and their configured assessment fields. Recorded CBT marks and manual fields are editable before submission; protected cells are grey. Download a new workbook before editing.

              </p>

              <h2>2. Upload filled file</h2>

              <input type="file" accept=".xlsx,.xls" onChange={onFile} disabled={busy || !ready} />

              <button disabled={!pending.length || busy || !ready || !online || uncertain || !!restore || !draftScope} onClick={save}>Save scores</button>

              <p style={{ fontSize: ".85rem", color: "#687385", marginTop: 10 }}>

                Enter whole marks within each column’s limit. Use the new workbook for CBT, Practical and Theory; blank CBT cells stay protected until a completed attempt exists. Leave blanks unchanged. Changes are checked against the downloaded marks and saved through the existing score rules. Multiple classes or subjects save in separate batches. Results are published by the school admin.

              </p>

            </>

          )}

        </div>

      </main>

    </>

  );

}
