"use client";
import QuestionMath from "../../components/QuestionMath";
import { assessmentLabel, defaultMaxScore, EXTENDED_CBT_MARKS_READY } from "@/lib/cbt-marks";
import QuestionSupportingContent, {type SupportingContent} from "../../components/QuestionSupportingContent";
import QuestionContentEditor from "../../components/QuestionContentEditor";

import { useEffect, useState, useRef, useMemo } from "react";
import { parseQuestions as parse, appendQuestionDraft } from "@/lib/cbt-question-parser";
import TeacherAssessmentGroups from "../../components/TeacherAssessmentGroups";
import DuplicateAssessment from "../../components/DuplicateAssessment";
import ManualQuestionBuilder from "../../components/ManualQuestionBuilder";
import QuestionImportPreview from "../../components/QuestionImportPreview";
import QuestionFileImport from "../../components/QuestionFileImport";
import QuestionBank from "../../components/QuestionBank";
import "../../admin/students/admin.css";
import "../teacher.css";
import { DialogProvider, useConfirm } from "@/lib/dialog";

type Opt = { id: string; name: string };
type Asm = { id: string; term_id: string; kind: string; class_id: string; subject_id: string; max_score: number; duration_minutes: number; start_at: string | null; end_at: string | null; is_published: boolean; instructions: string | null };
type Link = { class_id: string; subject_id: string };
type QRow = { id: string; position: number | null; question: string; option_a: string; option_b: string; option_c: string; option_d: string; correct: string; pulled: boolean };
type Row = { id: string; name: string; loginId: string; submitted_at: string | null; score: number | null };

const API = "/api/teacher/cbt";

export default function TeacherCbtPage() {
  // watchMessages: the message at the top of the page also pops up as a toast
  return (
    <DialogProvider watchMessages>
      <TeacherCbt />
    </DialogProvider>
  );
}

function TeacherCbt() {
  const ask = useConfirm();
  const [signedOut, setSignedOut] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [classes, setClasses] = useState<Opt[]>([]);
  const [subjects, setSubjects] = useState<Opt[]>([]);
  const [links, setLinks] = useState<Link[]>([]);
  const [terms, setTerms] = useState<Record<string, unknown>[] | null>(null);
  const [asms, setAsms] = useState<Asm[]>([]);
  const [msg, setMsg] = useState("");
  const [f, setF] = useState({ termId: "", subjectId: "", kind: "test1", maxScore: "40", duration: "30", instructions: "" });
  const [classIds, setClassIds] = useState<string[]>([]);
  const [alsoSel, setAlsoSel] = useState<Set<string>>(new Set());
  const [sel, setSel] = useState("");
  const [showCreate, setShowCreate] = useState(false);
  const [createStep,setCreateStep]=useState(1);
  const [creating,setCreating]=useState(false);
  const [preview, setPreview] = useState(false);
  const [support, setSupport] = useState<{assessmentId:string;items:SupportingContent[]}>({assessmentId:"",items:[]});
  const supportItems = support.assessmentId===sel?support.items:[];
  async function previewContent(id:string) {
    const form=new FormData();form.set("assessmentId",id);form.set("action","load");
    try {
      const r=await fetch("/api/teacher/cbt/content",{method:"POST",body:form});
      const d=await r.json();
      if(activeId.current!==id)return;
      if(r.ok)setSupport({assessmentId:id,items:d.items??[]});
      else if(r.status!==503)setMsg(d.error||"Could not load question content");
    }catch{if(activeId.current===id)setMsg("Could not load supporting question content");}
  }
  const [previewAnswers, setPreviewAnswers] = useState<Record<string,string>>({});
  const activeId = useRef("");
  const requestSeq = useRef(0);
  const resultSeq = useRef(0);
  const [qtext, setQtext] = useState("");
  const importResult = useMemo(()=>qtext.trim()?parse(qtext):{qs:[],errors:[]},[qtext]);
  const [rows, setRows] = useState<Row[]>([]);
  const [qcount, setQcount] = useState(0);
  const [qlist, setQlist] = useState<QRow[]>([]);
  const [editQ, setEditQ] = useState<string | null>(null);
  const [editQText, setEditQText] = useState("");
  const [editDur, setEditDur] = useState("");
  const [editInstr, setEditInstr] = useState("");
  const [busy, setBusy] = useState(false);
  const [showQs, setShowQs] = useState(false); // question list is hidden until you open it
  const [srcSel, setSrcSel] = useState<Set<string>>(new Set());
  const [pullN, setPullN] = useState("20");

  const post = async (body: object) => {
    const r = await fetch(API, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const d = await r.json().catch(() => ({}));
    if (r.status === 401) { setSignedOut(true); throw new Error("Your session ended. Please sign in again."); }
    if (!r.ok) throw new Error(d.error || "Failed");
    return d;
  };
  const name = (list: Opt[], id: string) => list.find((x) => x.id === id)?.name ?? "?";

  async function load() {
    try {
      const r = await fetch(API);
      const d = await r.json().catch(() => ({}));
      if (r.status === 401) { setSignedOut(true); return; }
      if (!r.ok) return setMsg(d.error || "Failed");
      setClasses(d.classes); setSubjects(d.subjects); setLinks(d.classSubjects ?? []); setTerms(d.terms); setAsms(d.assessments);
    } catch {
      setMsg("Could not reach the server. Check your internet and try again.");
    } finally {
      setLoaded(true);
    }
  }

  function toggleClass(id: string) {
    setClassIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
    setF((p) => ({ ...p, subjectId: "" }));
  }

  async function create() {
    if (creating || !f.termId || !classIds.length || !f.subjectId || !Number.isInteger(Number(f.duration)) || Number(f.duration)<1 || Number(f.duration)>600) return;
    setCreating(true);
    try {
      setMsg("Creating...");
      const d = await post({ action: "createMany", ...f, classIds });
      await load();
      selectAsm(d.ids[0], f.duration, f.instructions);
      setShowCreate(false); setCreateStep(1);
      setAlsoSel(new Set<string>(d.ids.slice(1)));
      setMsg(
        `Created for ${d.ids.length} class(es). Now add questions below.` +
        (d.skipped?.length ? ` Skipped (you do not teach this subject there): ${d.skipped.join(", ")}.` : "")
      );
    } catch (e) { setMsg("Could not create: " + (e as Error).message); }
    finally { setCreating(false); }
  }
  async function addQuestions() {
    const { qs, errors } = parse(qtext);
    if (errors.length) return setMsg(errors.join("; "));
    if (busy) return;
    setBusy(true);
    try {
      const d = await post({ action: "questions", assessmentId: sel, alsoIds: [...alsoSel], questions: qs });
      setMsg(`${d.added} questions added to ${d.tests} test(s).` + (d.skipped ? ` ${d.skipped} skipped because students already started.` : ""));
      setQtext(""); loadResults(); loadQuestions();
    } catch (e) { setMsg((e as Error).message); }
    finally { setBusy(false); }
  }
  async function publish(v: boolean) {
    try { await post({ action: "publish", assessmentId: sel, value: v }); setMsg(v ? "Published: students can see it." : "Unpublished."); load(); }
    catch (e) { setMsg((e as Error).message); }
  }
  async function loadResults(id: string = sel) {
    if (!id) return;
    const seq = ++resultSeq.current;
    try { const d = await post({ action: "results", assessmentId: id }); if (activeId.current === id && seq === resultSeq.current) { setRows(d.rows); setQcount(d.questionCount); } }
    catch (e) { if(activeId.current===id && seq===resultSeq.current)setMsg((e as Error).message); }
  }
  async function finalize() {
    try { const d = await post({ action: "finalize", assessmentId: sel }); setMsg(`${d.finalized} overdue attempts finalized.`); loadResults(); }
    catch (e) { setMsg((e as Error).message); }
  }

  async function loadQuestions(id: string = sel) {
    if (!id) return;
    const seq = ++requestSeq.current;
    try { const d = await post({ action: "listQuestions", assessmentId: id }); if (activeId.current === id && seq === requestSeq.current) setQlist(d.questions); }
    catch (e) { if(activeId.current===id && seq===requestSeq.current)setMsg((e as Error).message); }
  }
  function selectAsm(id: string, dur?: string, instr?: string) {
    const a = asms.find((x) => x.id === id);
    activeId.current = id; resultSeq.current++; requestSeq.current++;
    setPreview(false); setPreviewAnswers({});
    setSel(id); setRows([]); setQcount(0); setQlist([]); setEditQ(null); setAlsoSel(new Set()); setShowQs(false); setSrcSel(new Set());
    setEditDur(dur ?? String(a?.duration_minutes ?? ""));
    setEditInstr(instr ?? a?.instructions ?? "");
    if (id) loadQuestions(id);
  }
  async function guard(fn: () => Promise<void>) {
    setBusy(true);
    try { await fn(); } catch (e) { setMsg((e as Error).message); } finally { setBusy(false); }
  }
  function startAssessmentFor(classId:string,subjectId:string){
    setClassIds([classId]);
    setF(previous=>({...previous,subjectId}));
    setAlsoSel(new Set());
    setShowCreate(true);
    setCreateStep(1);
    requestAnimationFrame(()=>document.getElementById("dk-cbt-create")?.scrollIntoView({behavior:"smooth",block:"start"}));
  }
  const duplicateAssessment=(termId:string,classId:string)=>guard(async()=>{
    if(!(await ask({title:"Duplicate assessment?",message:"Create a new unpublished draft from the saved assessment. No student results or attempts will be copied.",confirmText:"Duplicate"})))return;
    const d=await post({action:"duplicate",assessmentId:sel,termId,classId});
    await load();
    setMsg("Duplicate draft created. Open it from the assessment dashboard.");
  });
  const saveDetails = () => guard(async () => {
    await post({ action: "updateAssessment", assessmentId: sel, duration: editDur, instructions: editInstr });
    await load(); setMsg("Details saved.");
  });
  const deleteTest = () => guard(async () => {
    if (!(await ask({ title: "Delete this test/exam?", message: "This deletes the test/exam and all its questions. This cannot be undone. It only works if no student has started it.", confirmText: "Delete", danger: true }))) return;
    await post({ action: "deleteAssessment", assessmentId: sel });
    activeId.current = ""; setPreview(false); setSel(""); setQlist([]); setRows([]); await load(); setMsg("Deleted.");
  });
  const toText = (q: QRow) =>
    `${q.question}\nA) ${q.option_a}\nB) ${q.option_b}${q.option_c ? `\nC) ${q.option_c}` : ""}${q.option_d ? `\nD) ${q.option_d}` : ""}\nAnswer: ${q.correct}`;
  const saveQuestion = (id: string) => guard(async () => {
    const { qs, errors } = parse(editQText);
    if (errors.length || qs.length !== 1) { setMsg("Keep one question: the question, A) to D) lines, then Answer: B"); return; }
    await post({ action: "updateQuestion", question: { id, ...qs[0] } });
    setEditQ(null); await loadQuestions(); setMsg("Question saved.");
  });
  const deleteQuestion = (id: string) => guard(async () => {
    if (!(await ask({ title: "Delete this question?", message: "This cannot be undone.", confirmText: "Delete", danger: true }))) return;
    await post({ action: "deleteQuestion", questionId: id });
    await loadQuestions(); loadResults(); setMsg("Question deleted.");
  });
  const removePulled = (id: string) => guard(async () => {
    if (!(await ask({ title: "Remove from exam?", message: "The question stays in its original test.", confirmText: "Remove" }))) return;
    await post({ action: "removeFromExam", examId: sel, questionId: id });
    await loadQuestions(); loadResults(); setMsg("Removed from the exam.");
  });
  async function pull() {
    try {
      const d = await post({ action: "pull", assessmentId: sel, sourceIds: [...srcSel], count: Number(pullN) });
      setMsg(`${d.added} questions pulled into this exam (${d.available} were available).`); loadResults(); loadQuestions();
    } catch (e) { setMsg((e as Error).message); }
  }

  // Subjects the teacher teaches in at least one ticked class (the server skips the others)
  const classSubjects = subjects.filter((s) => classIds.some((cid) => links.some((l) => l.class_id === cid && l.subject_id === s.id)));
  const cur = asms.find((a) => a.id === sel);
  // Other drafts of the same subject and kind: questions can be added to them in one go
  const siblings = cur ? asms.filter((a) => a.id !== sel && a.subject_id === cur.subject_id && a.kind === cur.kind && a.term_id===cur.term_id && a.max_score===cur.max_score && !a.is_published) : [];
  const termLabel = (t: Record<string, unknown>) =>
    t.term && t.session ? `${t.term} — ${t.session}` : String(t.name ?? t.term ?? t.label ?? t.id);

  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { load(); }, []);

  const labelStyle = { display: "block", fontSize: ".85rem", color: "#687385", marginBottom: 4 } as const;
  const chk = { width: "auto", marginRight: 8 } as const;

  return (
    <>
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
        <div className="adm dk-cbt-page">
          <div className="dk-cbt-hero"><h1>Tests &amp; Exams (CBT)</h1><span>Assessment management</span><div><button type="button" disabled={!classes.length || busy} aria-expanded={showCreate} onClick={()=>setShowCreate(v=>!v)}>{showCreate?"Close creation form":"+ Create assessment"}</button></div></div>

          {msg && <p className="adm-msg">{msg}</p>}

          {signedOut && (
            <p>
              Your session ended. <a href="/teacher">Sign in again</a>.
            </p>
          )}
          {!signedOut && !loaded && <p>Loading...</p>}
          {!signedOut && loaded && classes.length === 0 && (
            <p>You have no classes or subjects yet. Please see the school admin.</p>
          )}

          {classes.length > 0 && (
            <>
              {showCreate && <section id="dk-cbt-create" className="dk-cbt-card"><h2>New test / exam</h2>
          <div className="dk-cbt-stats" aria-label="Creation steps">{["Details","Settings","Review"].map((label,i)=><div key={label} style={{borderColor:createStep===i+1?"#b58a37":undefined}} aria-current={createStep===i+1?"step":undefined}><strong>{i+1}</strong><span>{label}</span></div>)}</div>
          <div hidden={createStep!==1}>
              {terms ? (
                <select value={f.termId} onChange={(e) => setF({ ...f, termId: e.target.value })}>
                  <option value="">Select term</option>
                  {terms.map((t) => <option key={String(t.id)} value={String(t.id)}>{termLabel(t)}</option>)}
                </select>
              ) : (
                <input placeholder="Term ID (uuid)" value={f.termId} onChange={(e) => setF({ ...f, termId: e.target.value })} />
              )}

              <label style={labelStyle}>Classes (tick one or more)</label>
              <div style={{ border: "1px solid #dfe4ea", borderRadius: 10, padding: 12, marginBottom: 10 }}>
                <div className="adm-row" style={{ marginBottom: 8 }}>
                  <button type="button" onClick={() => { setClassIds(classes.map((c) => c.id)); setF({ ...f, subjectId: "" }); }}>Select all</button>
                  <button type="button" onClick={() => { setClassIds([]); setF({ ...f, subjectId: "" }); }}>Clear</button>
                </div>
                <div style={{ display: "flex", flexWrap: "wrap", gap: "6px 18px" }}>
                  {classes.map((c) => (
                    <label key={c.id} style={{ display: "flex", alignItems: "center" }}>
                      <input type="checkbox" style={chk} checked={classIds.includes(c.id)} onChange={() => toggleClass(c.id)} />
                      {c.name}
                    </label>
                  ))}
                </div>
              </div>

              <select value={f.subjectId} onChange={(e) => setF({ ...f, subjectId: e.target.value })}>
                <option value="">{!classIds.length ? "Tick a class first" : classSubjects.length ? "Select subject" : "No subjects of yours in these classes"}</option>
                {classSubjects.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
              <select value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value, maxScore: String(defaultMaxScore(e.target.value)) })}><option value="test1">Test (20 or 40 marks)</option><option value="exam">Exam (60 marks)</option><option value="test2" disabled={!EXTENDED_CBT_MARKS_READY}>Test 2 (20 marks)</option><option value="combined" disabled={!EXTENDED_CBT_MARKS_READY}>Combined assessment (100 marks)</option></select>
              </div>
          <div hidden={createStep!==2}>
          <div className="adm-row">
                <div style={{ flex: 1 }}>
                  <label style={labelStyle}>Maximum score (marks)</label>
              {!EXTENDED_CBT_MARKS_READY&&<small>Test 2 and combined assessment will be enabled after scoring migration verification.</small>}
                  {f.kind !== "test1" ? (
                    <input value={String(defaultMaxScore(f.kind))} readOnly aria-label="Fixed maximum marks" />
                  ) : (
                    <select value={f.maxScore} onChange={(e) => setF({ ...f, maxScore: e.target.value })}>
                      <option value="20">20 marks</option>
                      <option value="40">40 marks</option>
                    </select>
                  )}
                </div>
                <div style={{ flex: 1 }}>
                  <label style={labelStyle}>Time allowed (minutes)</label>
                  <input value={f.duration} onChange={(e) => setF({ ...f, duration: e.target.value })} />
                </div>
              </div>
              <textarea rows={2} placeholder="Instructions shown to students (optional)" value={f.instructions} onChange={(e) => setF({ ...f, instructions: e.target.value })} />
              </div>
          {createStep===3 && <div className="dk-cbt-card">
            <h3>Review assessment</h3>
            <p><strong>{name(subjects,f.subjectId)}</strong> · {assessmentLabel(f.kind)}</p>
            <p>{f.maxScore} marks · {f.duration} minutes</p>
            {f.kind==="combined"&&<p>Combined results split into CA (40) and Exam (60).</p>}
            <p>Classes: {classes.filter(x=>classIds.includes(x.id)).map(x=>x.name).join(", ")}</p>
            <p>Term: {terms?.find(t=>String(t.id)===f.termId)?termLabel(terms.find(t=>String(t.id)===f.termId)!):f.termId}</p>
            <p style={{whiteSpace:"pre-wrap"}}>Instructions: {f.instructions||"None"}</p>
            <p>Only eligible classes will receive a new unpublished draft. Add questions after creation, then publish when ready.</p>
          </div>}
          <div className="adm-row">
            {createStep>1 && <button type="button" disabled={creating} onClick={()=>setCreateStep(s=>s-1)}>Back</button>}
            {createStep<3 ? <button type="button" disabled={createStep===1?(!f.termId||!classIds.length||!f.subjectId):(!Number.isInteger(Number(f.duration))||Number(f.duration)<1||Number(f.duration)>600)} onClick={()=>setCreateStep(s=>s+1)}>Continue</button> : <button type="button" disabled={creating||busy} onClick={create}>{creating?"Creating…":"Create unpublished draft"}</button>}
          </div>

              </section>}
          <TeacherAssessmentGroups
            assessments={asms}
            classes={classes}
            subjects={subjects}
            links={links}
            terms={(terms??[]).map(t=>({id:String(t.id),name:termLabel(t)}))}
            selected={sel}
            disabled={busy||creating}
            onCreate={startAssessmentFor}
            onOpen={async (id,mode)=>{
              if (id !== sel && (qtext.trim() || editQ || (cur && (editDur !== String(cur.duration_minutes) || editInstr !== (cur.instructions ?? ""))))) {
                if (!(await ask({title:"Switch assessment?",message:"Unsaved question text or details will be discarded.",confirmText:"Switch"}))) return;
                setQtext("");
              }
              if (id !== sel) selectAsm(id);
              if (mode === "questions") setShowQs(true);
              if (mode === "results") void loadResults(id);
              requestAnimationFrame(()=>document.getElementById("dk-cbt-workspace")?.scrollIntoView({block:"start"}));
            }}
          />
          

              {sel && (
                <section id="dk-cbt-workspace" className="dk-cbt-workspace"><h2>{cur ? name(subjects,cur.subject_id)+" · "+name(classes,cur.class_id) : "Selected assessment"}</h2>
                  <div className="adm-row" style={{ margin: "8px 0" }}>
                    <button onClick={() => publish(!cur?.is_published)}>{cur?.is_published ? "Unpublish" : "Publish"}</button>
                    <button onClick={()=>loadResults()}>View results</button>
                    <button onClick={finalize}>Finalize overdue</button>
                  </div>
                  <h3>Test details</h3>
                  <div className="adm-row">
                    <div style={{ flex: 1 }}>
                      <label style={labelStyle}>Time allowed (minutes)</label>
                      <input value={editDur} onChange={(e) => setEditDur(e.target.value)} />
                    </div>
                  </div>
                  <textarea rows={2} placeholder="Instructions shown to students (optional)" value={editInstr} onChange={(e) => setEditInstr(e.target.value)} />
                  <div className="adm-row">
                    <button disabled={busy} onClick={saveDetails}>Save details</button>
                    <button
                      style={{ background: "#9e1824" }}
                      disabled={busy || !!cur?.is_published}
                      title={cur?.is_published ? "Unpublish it first" : ""}
                      onClick={deleteTest}
                    >
                      Delete this {assessmentLabel(cur?.kind??"").toLowerCase()}
                    </button>
                  </div>
                  <p style={{ fontSize: ".8rem", color: "#687385" }}>
                    {cur?.is_published
                      ? "To delete, press Unpublish first."
                      : "You can only delete a test that no student has started."}
                  </p>

                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
                    <h3 id="dk-cbt-questions">Questions ({qlist.length})</h3>
                    <button type="button" onClick={() => setShowQs((v) => !v)}>
                      {showQs ? "Hide questions" : "Show questions"}
                    </button>
                  </div>
                  <button type="button" disabled={!qlist.length || busy} onClick={()=>{setPreview(v=>!v);setPreviewAnswers({});if(!preview)void previewContent(sel);}}>{preview?"Close preview":"Preview assessment"}</button>
                  {preview && <section className="dk-cbt-card" aria-label="Read-only assessment preview">
                    <h3>Student question preview</h3>
                    <p>Preview only. Answers are not submitted or saved.</p>
                    {qlist.map((q,i)=><fieldset key={q.id} style={{border:"1px solid #dfe4ea",borderRadius:10,padding:12,marginBottom:12,minWidth:0}}>
                      <legend style={{whiteSpace:"pre-wrap",overflowWrap:"anywhere",maxWidth:"100%"}}>{i+1}. <QuestionMath text={q.question}/></legend>
                      <QuestionSupportingContent content={supportItems.find(x=>x.id===q.id)}/>
                      {(["A","B","C","D"] as const).map(L=>{const option=q[`option_${L.toLowerCase()}` as "option_a"];return option?<label key={L} style={{display:"flex",alignItems:"center",gap:8,minHeight:44}}><input style={{width:"auto",margin:0}} type="radio" name={`preview-${q.id}`} checked={previewAnswers[q.id]===L} onChange={()=>setPreviewAnswers(p=>({...p,[q.id]:L}))}/>{L}) <QuestionMath text={option}/></label>:null;})}
                    </fieldset>)}
                  </section>}
                  {showQs && qlist.length === 0 && <p>No questions yet.</p>}
                  {showQs && qlist.map((q, i) => (
                    <div key={q.id} style={{ border: "1px solid #dfe4ea", borderRadius: 10, padding: 12, marginBottom: 10 }}>
                      {editQ === q.id ? (
                        <>
                          <textarea rows={7} value={editQText} onChange={(e) => setEditQText(e.target.value)} />
                          <div className="adm-row">
                            <button disabled={busy} onClick={() => saveQuestion(q.id)}>Save question</button>
                            <button disabled={busy} onClick={() => setEditQ(null)}>Cancel</button>
                          </div>
                        </>
                      ) : (
                        <>
                          <p style={{ color: "#18212f", fontWeight: 600, whiteSpace: "pre-wrap" }}>{i + 1}. <QuestionMath text={q.question}/>{q.pulled ? " (pulled from a test)" : ""}</p>
                          {(["A", "B", "C", "D"] as const).map((L) => {
                            const t = q[`option_${L.toLowerCase()}` as "option_a"];
                            return t ? <p key={L} style={{ fontWeight: q.correct === L ? 700 : 400, color: q.correct === L ? "#1b7a3a" : "#687385" }}>{L}) <QuestionMath text={t}/>{q.correct === L ? " ✓" : ""}</p> : null;
                          })}
                          <div className="adm-row" style={{ marginTop: 8 }}>
                            {!q.pulled && <button disabled={busy} onClick={() => { setEditQ(q.id); setEditQText(toText(q)); }}>Edit</button>}
                            {q.pulled
                              ? <button style={{ background: "#9e1824" }} disabled={busy} onClick={() => removePulled(q.id)}>Remove from exam</button>
                              : <button style={{ background: "#9e1824" }} disabled={busy} onClick={() => deleteQuestion(q.id)}>Delete</button>}
                          </div>
                        </>
                      )}
                    </div>
                  ))}

                  {cur&&(cur.kind==="test1"||cur.kind==="exam")&&<DuplicateAssessment key={"duplicate-"+sel} source={cur} classes={classes.filter(c=>links.some(l=>l.class_id===c.id&&l.subject_id===cur.subject_id))} terms={(terms??[]).map(t=>({id:String(t.id),name:termLabel(t)}))} disabled={busy||creating} onDuplicate={duplicateAssessment}/>}
              <QuestionContentEditor key={sel} assessmentId={sel} questions={qlist} endpoint="/api/teacher/cbt/content" disabled={busy} published={!!cur?.is_published} items={supportItems} onContent={items=>{if(activeId.current===sel)setSupport({assessmentId:sel,items});}} />
              <h3>Add questions</h3>
                  <QuestionBank key={sel} disabled={busy} sources={asms.filter(a=>a.id!==sel&&a.subject_id===cur?.subject_id)} label={a=>name(classes,a.class_id)+" · "+assessmentLabel(a.kind)+" · "+(a.is_published?"Published":"Draft")} load={async id=>(await post({action:"listQuestions",assessmentId:id})).questions} onAdd={block=>setQtext(prev=>appendQuestionDraft(prev,block))} />
                  <QuestionFileImport key={sel} disabled={busy} onImport={block=>setQtext(prev=>appendQuestionDraft(prev,block))} />
                  <ManualQuestionBuilder key={sel} disabled={busy} onAdd={(block)=>setQtext(prev=>appendQuestionDraft(prev,block))} />
                  <p style={{ fontSize: ".85rem", color: "#687385" }}>One block per question, blank line between blocks:<br />What is 2+2?<br />A) 3<br />B) 4<br />C) 5<br />D) 6<br />Answer: B</p>

                  {siblings.length > 0 && (
                    <div style={{ border: "1px solid #dfe4ea", borderRadius: 10, padding: 12, marginBottom: 10 }}>
                      <p style={{ fontSize: ".85rem", color: "#687385", marginBottom: 6 }}>
                        Also add these questions to the same {assessmentLabel(cur?.kind??"").toLowerCase()} for:
                      </p>
                      <div style={{ display: "flex", flexWrap: "wrap", gap: "6px 18px" }}>
                        {siblings.map((a) => (
                          <label key={a.id} style={{ display: "flex", alignItems: "center" }}>
                            <input type="checkbox" style={chk} checked={alsoSel.has(a.id)}
                              onChange={() => { const n = new Set(alsoSel); if (n.has(a.id)) n.delete(a.id); else n.add(a.id); setAlsoSel(n); }} />
                            {name(classes, a.class_id)}
                          </label>
                        ))}
                      </div>
                    </div>
                  )}

                  <textarea rows={12} value={qtext} onChange={(e) => setQtext(e.target.value)} />
                  {qtext.trim() && <QuestionImportPreview result={importResult} />}
                  <button disabled={!importResult.qs.length || !!importResult.errors.length || busy} onClick={addQuestions}>{busy ? "Adding..." : "Add questions"}</button>

                  {cur?.kind === "exam" && (
                    <>
                      <h3>Build exam from tests (question bank)</h3>
                      <p style={{ fontSize: ".85rem", color: "#687385" }}>Tick your source tests, choose how many random questions to pull. Duplicates are skipped.</p>
                      {asms.filter((a) => a.kind === "test1" && a.subject_id === cur.subject_id).map((a) => (
                        <label key={a.id} style={{ display: "block" }}>
                          <input type="checkbox" style={chk} checked={srcSel.has(a.id)}
                            onChange={() => { const n = new Set(srcSel); if (n.has(a.id)) n.delete(a.id); else n.add(a.id); setSrcSel(n); }} />
                          {name(classes, a.class_id)} test
                        </label>
                      ))}
                      <div className="adm-row" style={{ marginTop: 8 }}>
                        <input value={pullN} onChange={(e) => setPullN(e.target.value)} placeholder="How many" />
                        <button disabled={!srcSel.size} onClick={pull}>Pull random questions</button>
                      </div>
                    </>
                  )}

                  {rows.length > 0 || qcount > 0 ? (
                    <>
                      <h3>Results ({qcount} questions)</h3>
                      <div className="dk-cbt-results-scroll" role="region" aria-label="Assessment results" tabIndex={0}><table>
                        <thead><tr><th>Name</th><th>Login ID</th><th>Status</th><th>Score</th></tr></thead>
                        <tbody>{rows.map((r) => <tr key={r.id}><td>{r.name}</td><td>{r.loginId}</td><td>{r.submitted_at ? "Submitted" : "In progress"}</td><td>{r.score ?? "-"}</td></tr>)}</tbody>
                      </table></div>
                    </>
                  ) : null}
                </section>
              )}
            </>
          )}
        </div>
      </main>
    </>
  );
}
