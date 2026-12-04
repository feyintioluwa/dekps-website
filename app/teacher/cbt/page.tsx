"use client";
import { optimizeQuestionImage } from "@/app/components/optimizeQuestionImage";

import { useEffect, useState, useRef, useMemo } from "react";
import QuestionFormatGuide from "../../components/QuestionFormatGuide";
import QuestionMath from "../../components/QuestionMath";
import QuestionSupportingContent, {type SupportingContent} from "../../components/QuestionSupportingContent";
import ContentDialog from "@/lib/ContentDialog";
import QuestionContentEditor from "../../components/QuestionContentEditor";
import { parseQuestions as parse, appendQuestionDraft } from "@/lib/cbt-question-parser";
import DuplicateAssessment from "../../components/DuplicateAssessment";
import QuestionWorkspace, {type QuestionDraft} from "../../components/QuestionWorkspace";
import QuestionImportPreview from "../../components/QuestionImportPreview";
import "../../components/question-management.css";
import QuestionFileImport from "../../components/QuestionFileImport";
import QuestionBank, { RandomQuestionPull } from "../../components/QuestionBank";
import AssessmentFormatFields, { assessmentFormatLabel, canCreateFormat } from "./AssessmentFormatFields";
import AssessmentLanding, { assessmentLabel, termLabel, type Assessment } from "./AssessmentLanding";
import BulkAssessmentControls, { eligibleFor, type BulkAction } from "./BulkAssessmentControls";
import "../teacher.css";
import "../../admin/students/admin.css";
import "../teacher-dashboard-overview.css";
import "./cbt-landing.css";
import { DialogProvider, useConfirm, useToast } from "@/lib/dialog";

type Opt = { id: string; name: string };
type Asm = Assessment;
type Link = { class_id: string; subject_id: string };
type QRow = { id: string; position: number | null; question: string; option_a: string; option_b: string; option_c: string; option_d: string; correct: string; question_type: "obj" | "fill_blank" | "short_answer" | "essay"; accepted_answers: string[]; marks: number; passage_text: string | null; image_path: string | null; marking_guide?: string|null; pulled: boolean };
type MarkingQuestion = { id: string; question: string; marks: number; passage_text: string | null; marking_guide?: string|null; answer: string };
type MarkingData = { attemptId: string; studentName: string; questions: MarkingQuestion[] };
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
  const toast = useToast();
  const guardedActionInFlight = useRef(false);
  const [signedOut, setSignedOut] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [view, setView] = useState<"landing" | "create" | "manage">("landing");
  const [termId, setTermId] = useState("");
  const initialTermSet = useRef(false);
  const [lastDraft, setLastDraft] = useState("");
  const [creating, setCreating] = useState(false);
  const [setupStep, setSetupStep] = useState(1);
  const createInFlight = useRef(false);
  const selectedRef = useRef("");
  const questionSeq = useRef(0);
  const resultsSeq = useRef(0);
  const [classes, setClasses] = useState<Opt[]>([]);
  const [subjects, setSubjects] = useState<Opt[]>([]);
  const [links, setLinks] = useState<Link[]>([]);
  const [terms, setTerms] = useState<Record<string, unknown>[] | null>(null);
  const [asms, setAsms] = useState<Asm[]>([]);
  const [createdBatch, setCreatedBatch] = useState<string[]>([]);
  const [msg, setMsg] = useState("");
  const [f, setF] = useState({ termId: "", subjectId: "", kind: "test1", maxScore: "40", duration: "30", instructions: "" });
  const [classIds, setClassIds] = useState<string[]>([]);
  const [alsoSel, setAlsoSel] = useState<Set<string>>(new Set());
  const [sel, setSel] = useState("");
  const [preview, setPreview] = useState(false);
  const [support, setSupport] = useState<{assessmentId:string;items:SupportingContent[]}>({assessmentId:"",items:[]});
  const supportItems = support.assessmentId===sel?support.items:[];
  async function previewContent(id:string) {
    const form=new FormData();form.set("assessmentId",id);form.set("action","load");
    try {
      const r=await fetch("/api/teacher/cbt/content",{method:"POST",body:form});
      const d=await r.json();
      if(selectedRef.current!==id)return;
      if(r.ok)setSupport({assessmentId:id,items:d.items??[]});
      else if(r.status!==503)setMsg(d.error||"Could not load question content");
    }catch{if(selectedRef.current===id)setMsg("Could not load supporting question content");}
  }
  const [previewAnswers, setPreviewAnswers] = useState<Record<string,string>>({});
  const [qtext, setQtext] = useState("");
  const draftKey = (id:string) => "dkps.cbt.teacher.question-draft."+id;
  // Keep unsaved bulk text in this browser tab only, never on the server.
  useEffect(()=>{
    if(!sel)return;
    try{if(qtext.trim())sessionStorage.setItem(draftKey(sel),qtext);else sessionStorage.removeItem(draftKey(sel));}catch{/* private mode or quota */}
  },[sel,qtext]);
  function restoreQuestionDraft(id:string){
    try{return sessionStorage.getItem(draftKey(id))??"";}catch{return "";}
  }
  const importResult = useMemo(()=>qtext.trim()?parse(qtext):{qs:[],errors:[]},[qtext]);
  const [rows, setRows] = useState<Row[]>([]);
  const [qcount, setQcount] = useState(0);
  const [resultsFirst, setResultsFirst] = useState(false);
  const [resultsLoaded, setResultsLoaded] = useState(false);
  const [resultsError, setResultsError] = useState("");
  const [finalDeleteReady, setFinalDeleteReady] = useState(false);
  const [configuration,setConfiguration]=useState(false);
  const [qlist, setQlist] = useState<QRow[]>([]);
  const [editingQuestion, setEditingQuestion] = useState<QRow | null>(null);
  const [markingData, setMarkingData] = useState<MarkingData | null>(null);
  const [markValues, setMarkValues] = useState<Record<string,string>>({});
  const [editDur, setEditDur] = useState("");
  const [editInstr, setEditInstr] = useState("");
  const [busy, setBusy] = useState(false);
  const [questionSearch, setQuestionSearch] = useState("");
  const [workspaceOpen, setWorkspaceOpen] = useState(true);
  const [singleDirty,setSingleDirty]=useState(false);
  const [questionEntry, setQuestionEntry] = useState<"multiple" | "single">("multiple");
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
    setLoadError("");
    try {
      const r = await fetch(API, { cache: "no-store" });
      const d = await r.json().catch(() => ({}));
      if (r.status === 401) { setSignedOut(true); return; }
      if (!r.ok) throw new Error(d.error || "Failed to load assessments.");
      setSignedOut(false);
      setFinalDeleteReady(d.finalDeleteReady === true); setConfiguration(d.componentConfiguration === true);
      setClasses(d.classes); setSubjects(d.subjects); setLinks(d.classSubjects ?? []); setTerms(d.terms); setAsms(d.assessments);
      if (!initialTermSet.current && Array.isArray(d.terms)) {
        const active = d.terms.filter((t: Record<string, unknown>) => t.is_active === true);
        // Only automatically choose an unambiguous active term; never guess from dates.
        const id = active.length === 1 ? String(active[0].id) : "";
        setTermId(id); setF(p => ({ ...p, termId: id }));
        initialTermSet.current = true;
      }
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : "Could not reach the server. Check your internet and try again.");
    } finally {
      setLoaded(true);
    }
  }

  function toggleClass(id: string) {
    setClassIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
    setF((p) => ({ ...p, subjectId: "" }));
  }

  async function create() {
    if (createInFlight.current || busy || !f.termId || !classIds.length || !f.subjectId || !canCreateFormat(f, configuration)) return;
    createInFlight.current = true;
    setCreating(true);
    try {
      setMsg("Creating...");
      const d = await post({ action: "createMany", ...f, classIds });
      await load();
      selectAsm(d.ids[0], f.duration, f.instructions);
      setTermId(f.termId);
      setLastDraft(d.ids[0]);
      setView("manage");
      window.scrollTo({ top: 0 });
      setAlsoSel(new Set<string>(d.ids.slice(1)));
      setCreatedBatch(Array.isArray(d.ids) ? d.ids : []);
      setMsg(
        `Created for ${d.ids.length} class(es). Now add questions below.` +
        (d.skipped?.length ? ` Skipped (you do not teach this subject there): ${d.skipped.join(", ")}.` : "")
      );
    } catch (e) { setMsg("Could not create: " + (e as Error).message); }
    finally { createInFlight.current = false; setCreating(false); }
  }
  async function addQuestions() {
    const { qs, errors } = parse(qtext);
    if (errors.length) return setMsg(errors.join("; "));
    if (busy) return;
    setBusy(true);
    try {
      const d = await post({ action: "questions", assessmentId: sel, alsoIds: [...alsoSel], questions: qs });
      setMsg(`${d.added} questions added to ${d.tests} test(s).` + (d.skipped ? ` ${d.skipped} skipped because students already started.` : ""));
      setQtext(""); setWorkspaceOpen(false); setShowQs(true); loadResults(); loadQuestions();
    } catch (e) { setMsg((e as Error).message); }
    finally { setBusy(false); }
  }
  // Bulk actions reuse the authorized single-assessment API, never bypass its checks.
  async function applyBulk(action: BulkAction, ids: string[]) {
    if (busy || creating || loadError || !termId) return;
    const picked = new Set(ids);
    const targets = Array.from(new Map(asms.filter(a => picked.has(a.id) && a.term_id === termId && eligibleFor(a, action)).map(a => [a.id, a])).values());
    if (!targets.length || (action==="finalDelete"&&!finalDeleteReady)) return;
    if ((action==="delete"||action==="finalDelete")&&(qtext.trim()||singleDirty)){toast("Save or clear unsaved questions first.","err");return;}
    if (action === "publish" && (qtext.trim()||singleDirty)) {
      toast("Save or clear your unsaved question draft before publishing.", "err"); return;
    }
    const verb = action==="finalDelete"?"Final Delete":action==="finalize"?"Finalize overdue":action[0].toUpperCase() + action.slice(1);
    const describe = (a: Asm) => `${name(subjects,a.subject_id)} · ${name(classes,a.class_id)} · ${assessmentLabel(a)} (${a.max_score} marks)`;
    const scope = targets.map(describe).join("; ");
    await guard(async () => {
      if (!(await ask({ title: `${verb} ${targets.length} assessment(s)?`, message: `${scope}. ${action==="finalDelete"?"PERMANENTLY removes student attempts, answers and matching CBT/component scores. Cannot be undone.":action==="delete"?"Only unused drafts are deleted; assessments with attempts or linked scores are rejected.":action==="finalize"?"Only expired, unsubmitted attempts with saved answers and no existing conflicting score will be finalized.":action === "lock" ? "New attempts will be blocked; existing attempts may continue." : action === "unlock" ? "Class access codes and scheduled windows still apply." : action === "unpublish" ? "Students will no longer be able to start these assessments; this may affect existing attempts." : "Saved questions and scoring configuration must be ready. Existing access settings remain in effect."} Each assessment is updated separately; any failures will be reported.`, confirmText: `${verb} (${targets.length})`, danger: ["lock","unpublish","delete","finalDelete","finalize"].includes(action), ...(action==="finalDelete"?{typeToConfirm:"DELETE"}:{}) }))) return;
      if (action === "publish") {
        const invalid: string[] = [];
        for (const a of targets) {
          try { const d = await post({ action: "listQuestions", assessmentId: a.id }); if (!Array.isArray(d.questions) || !d.questions.length) invalid.push(`${describe(a)}: no saved questions`); }
          catch (e) { invalid.push(`${describe(a)}: ${e instanceof Error ? e.message : "could not check questions"}`); }
        }
        if (invalid.length) throw new Error(`Nothing published. ${invalid.join("; ")}`);
      }
      const succeeded: string[] = [], failures: string[] = [];
      for (const a of targets) {
        try {
          const result=await post({ action: action==="delete"?"deleteAssessment":action==="finalDelete"?"deleteAll":action==="finalize"?"finalize":action === "lock" || action === "unlock" ? "assessmentLock" : "publish", assessmentId: a.id, value: action === "lock" || action === "publish", ...(action==="finalDelete"?{confirm:"DELETE"}:{}) });
          if(action==="finalize"&&result.failed)failures.push(`${describe(a)}: ${result.failed} attempts could not be finalized.`);
          succeeded.push(a.id);
        } catch (e) { failures.push(`${describe(a)}: ${e instanceof Error ? e.message : "Request failed"}`); }
      }
      const done = new Set(succeeded);
      if(action==="delete"||action==="finalDelete"){setAsms(prev=>prev.filter(a=>!done.has(a.id)));if(done.has(sel)){selectAsm("");setQtext("");setView("landing");}}else if(action!=="finalize")setAsms(prev => prev.map(a => !done.has(a.id) ? a : action === "lock" || action === "unlock" ? { ...a, is_start_locked: action === "lock" } : { ...a, is_published: action === "publish" }));
      await load();
      const message = `${verb}: ${succeeded.length} successful, ${failures.length} failed.${failures.length ? " " + failures.join("; ") : ""}`;
      setMsg(message); toast(message, failures.length ? "err" : "ok");
    });
  }

  async function changeAssessmentLock(value: boolean) {
    const assessment = asms.find(a => a.id === sel);
    if (busy || !assessment?.is_published || !!assessment.is_start_locked === value) return;
    await guard(async () => {
      if (!(await ask({
        title: value ? "Lock assessment?" : "Unlock assessment?",
        message: value
          ? "Students can still see this assessment, but nobody can start a new attempt. Students already taking it can finish."
          : "Eligible students may start this assessment again, subject to the class access code and its scheduled window.",
        confirmText: value ? "Lock assessment" : "Unlock assessment",
        cancelText: "Cancel",
        danger: value,
      }))) return;
      await post({ action: "assessmentLock", assessmentId: assessment.id, value });
      setAsms(previous => previous.map(a => a.id === assessment.id ? { ...a, is_start_locked: value } : a));
      const message = value ? "Assessment locked. Existing attempts can continue." : "Assessment unlocked.";
      toast(message, "ok");
      setMsg(message);
      await load();
    });
  }

  async function publish(v: boolean) {
    const assessment = asms.find((a) => a.id === sel);
    if (busy || !assessment || assessment.is_published === v) return;
    const assessmentId = assessment.id;
    if(v && (qtext.trim()||singleDirty)){toast("Save or clear the unsaved question draft before publishing.","err");return;}
    const label = `${name(subjects, assessment.subject_id)} · ${name(classes, assessment.class_id)} · ${assessmentLabel(assessment)}`;
    await guard(async () => {
      const savedQuestions=v?await post({action:"listQuestions",assessmentId}):null;
      if(v&&(!Array.isArray(savedQuestions?.questions)||!savedQuestions.questions.length))throw Error("Add at least one valid question before publishing.");
      const summary=v?`${savedQuestions.questions.length} saved questions · ${assessment.max_score} maximum marks · ${assessment.duration_minutes} minutes. `:"";
      if (!(await ask({
        title: v ? "Review & publish assessment" : "Unpublish assessment?",
        message: v
          ? `${label}. ${summary}Students will be able to access this assessment subject to its access settings. Confirm you reviewed the questions.`
          : `${label} will no longer be available for students to start. This may affect students with ongoing attempts. Are you sure?`,
        confirmText: v ? "Publish" : "Unpublish",
        cancelText: "Cancel",
        danger: !v,
      }))) return;
      await post({ action: "publish", assessmentId, value: v });
      const message = v ? "Published: students can see it." : "Unpublished.";
      toast(message, "ok");
      setMsg(message);
      await load();
    });
  }
  async function loadResults(id: string = sel) {
    if (!id) return;
    const seq = ++resultsSeq.current;
    setResultsError("");
    try { const d = await post({ action: "results", assessmentId: id }); if (selectedRef.current === id && seq === resultsSeq.current) { setRows(d.rows); setQcount(d.questionCount); setResultsLoaded(true); } }
    catch (e) { if (selectedRef.current === id && seq === resultsSeq.current) { setResultsError((e as Error).message); setMsg((e as Error).message); } }
  }
  async function finalize() {
    const assessment = asms.find((a) => a.id === sel);
    if (busy || !assessment) return;
    const assessmentId = assessment.id;
    const label = `${name(subjects, assessment.subject_id)} · ${name(classes, assessment.class_id)} · ${assessmentLabel(assessment)}`;
    await guard(async () => {
      if (!(await ask({
        title: "Finalize overdue attempts?",
        message: `${label}: only expired attempts with saved answers and no conflicting score will be finalized. Empty attempts, protected results and attempts with time remaining are skipped. Finalization cannot be undone here.`,
        confirmText: "Finalize",
        cancelText: "Cancel",
        danger: true,
      }))) return;
      const d = await post({ action: "finalize", assessmentId });
      const message = `${d.finalized} overdue attempt(s) finalized. ${d.skipped??0} skipped; ${d.failed??0} failed.`;
      toast(message, d.failed ? "err" : "ok");
      setMsg(message);
      await loadResults();
    });
  }

  async function loadQuestions(id: string = sel) {
    if (!id) return;
    const seq = ++questionSeq.current;
    try { const d = await post({ action: "listQuestions", assessmentId: id }); if (selectedRef.current === id && seq === questionSeq.current) setQlist(d.questions); }
    catch (e) { if (selectedRef.current === id && seq === questionSeq.current) setMsg((e as Error).message); }
  }
  function selectAsm(id: string, dur?: string, instr?: string) {
    setCreatedBatch([]);
    const a = asms.find((x) => x.id === id);
    selectedRef.current = id; questionSeq.current++; resultsSeq.current++;
    setPreview(false); setPreviewAnswers({});
    setSel(id); setRows([]); setQcount(0); setResultsFirst(false); setResultsLoaded(false); setResultsError(""); setQlist([]); setEditingQuestion(null); setMarkingData(null); setMarkValues({}); setAlsoSel(new Set()); setShowQs(false); setQuestionSearch(""); setSingleDirty(false); setWorkspaceOpen(true); setQuestionEntry("multiple"); setSrcSel(new Set());
    setEditDur(dur ?? String(a?.duration_minutes ?? ""));
    setEditInstr(instr ?? a?.instructions ?? "");
    if (id) loadQuestions(id);
  }
  async function guard(fn: () => Promise<void>) {
    if (busy || guardedActionInFlight.current) return;
    guardedActionInFlight.current = true;
    setBusy(true);
    try { await fn(); }
    catch (e) {
      const message = e instanceof Error ? e.message : "Something went wrong.";
      toast(message, "err");
      setMsg(message);
    } finally {
      guardedActionInFlight.current = false;
      setBusy(false);
    }
  }
  const duplicateAssessment=(termId:string,classId:string)=>guard(async()=>{
    if(configuration)throw new Error("Duplication is unavailable while component scoring is being configured.");
    if(!(await ask({title:"Duplicate assessment?",message:"Create a new unpublished draft from the saved assessment. No student results or attempts will be copied.",confirmText:"Duplicate"})))return;
    const d=await post({action:"duplicate",assessmentId:sel,termId,classId});
    await load();
    setMsg("Duplicate draft created. Open it from the assessment centre.");
  });
  const saveDetails = () => guard(async () => {
    await post({ action: "updateAssessment", assessmentId: sel, duration: editDur, instructions: editInstr });
    await load(); setMsg("Details saved.");
  });
  const deleteTest = () => guard(async () => {
    if (!(await ask({ title: "Delete this draft assessment?", message: "This removes a draft and its own questions only when no student has started it, no other exam uses its questions, and it is not linked to component scoring. For started or component-linked assessments, use Final Delete after reviewing its warning. Published assessments must be unpublished first.", confirmText: "Delete draft", danger: true }))) return;
    await post({ action: "deleteAssessment", assessmentId: sel });
    selectAsm(""); setQtext(""); setView("landing"); await load(); setMsg("Deleted.");
  });
  const finalDelete = () => guard(async () => {
    const a = asms.find(x => x.id === sel);
    if (!a || a.is_published || !finalDeleteReady) return;
    if (!(await ask({ title: "Final Delete?", message: `${name(subjects, a.subject_id)} · ${name(classes, a.class_id)}: permanently delete this ${assessmentLabel(a).toLowerCase()}, questions, student attempts and answers. Matching CBT scores and linked component scores will be removed from the broadsheet. Other component scores, including manually entered CA and Theory, are preserved. This cannot be undone.`, confirmText: "Final Delete", danger: true, typeToConfirm: "DELETE" }))) return;
    const d = await post({ action: "deleteAll", assessmentId: a.id, confirm: "DELETE" });
    selectAsm(""); setQtext(""); setView("landing"); await load(); setMsg(`Assessment and student work permanently deleted. ${d.removedScores} matching CBT/component score(s) removed from the broadsheet.`);
  });
  async function moveQuestion(id:string,direction:-1|1){
    await guard(async()=>{await post({action:"moveQuestion",assessmentId:sel,questionId:id,direction});await loadQuestions();setMsg("Question order updated.");});
  }
  async function saveStructuredQuestion(draft: QuestionDraft, imageFile: File | null, id?: string) {
    let saved = false;
    await guard(async () => {
      const imageFailures: string[] = [];
      let skippedSiblings = 0;
      let addedTo = 1;
      if (id) {
        await post({ action: "updateQuestion", question: { ...draft, id } });
        if (imageFile) {
          const form = new FormData();
          form.set("assessmentId", sel);
          form.set("action", "save");
          form.set("questionIds", JSON.stringify([id]));
          form.set("image",await optimizeQuestionImage(imageFile));
          const response = await fetch("/api/teacher/cbt/content", { method: "POST", body: form });
          const data = await response.json().catch(() => ({}));
          if (!response.ok) imageFailures.push(data.error || "Image upload failed");
        }
      } else {
        const created = await post({ action: "questions", assessmentId: sel, alsoIds: [...alsoSel], questions: [draft] });
        const mapping = (created.questionIdsByAssessment ?? {}) as Record<string,string[]>;
        skippedSiblings = Number(created.skipped ?? 0);
        addedTo = Number(created.tests ?? 1);
        if (imageFile) {
          for (const [assessmentId, ids] of Object.entries(mapping)) {
            if (!ids?.[0]) continue;
            const form = new FormData();
            form.set("assessmentId", assessmentId);
            form.set("action", "save");
            form.set("questionIds", JSON.stringify([ids[0]]));
            form.set("image",await optimizeQuestionImage(imageFile));
            const response = await fetch("/api/teacher/cbt/content", { method: "POST", body: form });
            const data = await response.json().catch(() => ({}));
            if (!response.ok) imageFailures.push(data.error || "Image upload failed");
          }
        }
      }
      saved = true;
      setWorkspaceOpen(false); setShowQs(true);
      setEditingQuestion(null);
      await Promise.all([loadQuestions(), loadResults(), previewContent(sel)]);
      setMsg(imageFailures.length
        ? "Question saved, but an image could not be uploaded. Use Manage saved images and passages to attach it."
        : id ? "Question updated." : "Question saved to " + addedTo + " assessment(s)." + (skippedSiblings ? " Some selected sibling drafts were skipped because they were unavailable or already started." : ""));
    });
    if (!saved) throw new Error("Question was not saved. Review the error message above and try again.");
  }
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
    if (busy || !sel || !cur || cur.kind !== "exam") return;
    const count = Number(pullN);
    const sourceIds = asms.filter(a => a.kind === "test1" && a.subject_id === cur.subject_id && a.id !== sel && srcSel.has(a.id)).map(a => a.id);
    if (!sourceIds.length || !/^\d+$/.test(pullN.trim()) || !Number.isInteger(count) || count < 1 || count > 200) return;
    await guard(async () => {
      const d = await post({ action: "pull", assessmentId: sel, sourceIds, count });
      setMsg(`${d.added} questions pulled into this exam (${d.available} were available).`);
      await Promise.all([loadResults(), loadQuestions()]);
    });
  }

  // Subjects the teacher teaches in at least one ticked class (the server skips the others)
  const classSubjects = subjects.filter((s) => classIds.some((cid) => links.some((l) => l.class_id === cid && l.subject_id === s.id)));
  const cur = asms.find((a) => a.id === sel);
  const selectedCreateClasses = classes.filter(c => classIds.includes(c.id));
  const createEligibleClassCount = f.subjectId ? classIds.filter(id => links.some(l => l.class_id === id && l.subject_id === f.subjectId)).length : classIds.length;
  const hasCreateClassMismatch = !!f.subjectId && classIds.length > 0 && createEligibleClassCount !== classIds.length;
  const selectedCreateTerm = terms?.find(t => String(t.id) === f.termId);
  const selectedCreateTermLabel = selectedCreateTerm ? termLabel(selectedCreateTerm) : "Not selected";
  const selectedCreateSubjectLabel = subjects.find(s => s.id === f.subjectId)?.name ?? "Not selected";
  const selectedCreateFormatLabel = assessmentFormatLabel(f);
  const selectedCreateClassLabel = selectedCreateClasses.length
    ? selectedCreateClasses.slice(0, 3).map(c => c.name).join(", ") + (selectedCreateClasses.length > 3 ? ` + ${selectedCreateClasses.length - 3} more` : "")
    : "No classes selected";
  // Other drafts of the same subject and kind: questions can be added to them in one go
  const siblings = cur ? asms.filter((a) => a.id !== sel && a.subject_id === cur.subject_id && a.kind === cur.kind && a.term_id === cur.term_id && a.max_score === cur.max_score && !a.is_published) : [];
  async function backToLanding() {
    if (busy || creating) return;
    const changed = view === "manage"
      ? !!(singleDirty || qtext.trim() || editingQuestion || (cur && (editDur !== String(cur.duration_minutes) || editInstr !== (cur.instructions ?? ""))))
      : !!(classIds.length || f.subjectId || f.instructions.trim() || f.duration !== "30" || f.kind !== "test1" || f.maxScore !== "40");
    if (changed && !(await ask({title:"Discard unsaved changes?",message:"Your unsaved changes will be lost if you return to the assessment centre.",confirmText:"Discard changes",danger:true}))) return;
    try{if(sel)sessionStorage.removeItem(draftKey(sel));}catch{/* optional storage */}
    selectAsm(""); setQtext(""); setView("landing"); setMsg(""); window.scrollTo({top:0});
  }
  function openAssessment(id: string, showResults = false) {
    if (busy || creating || guardedActionInFlight.current) return;
    if (!asms.some(a => a.id === id)) return;
    selectAsm(id); const recovered=asms.find(a=>a.id===id)?.is_published?"":restoreQuestionDraft(id); setQtext(recovered); setMsg(recovered?"Recovered your unsaved question draft.":"");
    if (!asms.find(a => a.id === id)?.is_published) setLastDraft(id);
    setView("manage"); window.scrollTo({top:0});
    if (showResults) { setResultsFirst(true); void loadResults(id); }
  }
  function startCreate(classId?: string, subjectId?: string) {
    setSetupStep(1);
    if (busy || creating || guardedActionInFlight.current) return;
    const active = terms?.filter(t => t.is_active === true);
    const current = active?.length === 1 ? String(active[0].id) : "";
    setF({termId:termId || current,subjectId:subjectId ?? "",kind:"test1",maxScore:"40",duration:"30",instructions:""});
    setClassIds(classId ? [classId] : []);
    setMsg(""); setView("create"); window.scrollTo({top:0});
  }

  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { load(); }, []);

  async function openEssayMarking(attemptId: string) {
    await guard(async () => {
      const data = await post({ action: "essayAnswers", assessmentId: sel, attemptId });
      const questions = (data.questions ?? []) as MarkingQuestion[];
      if (!questions.length) throw new Error("There are no pending written answers for this attempt.");
      setMarkingData({ attemptId, studentName: data.studentName ?? "", questions });
      setMarkValues(Object.fromEntries(questions.map(q => [q.id, ""])));
    });
  }
  async function saveEssayMarks() {
    if (!markingData || busy) return;
    await guard(async () => {
      const marks: Record<string,number> = {};
      for (const q of markingData.questions) {
        const raw = markValues[q.id] ?? "";
        if (!/^\\d+$/.test(raw) || Number(raw) > q.marks) throw new Error("Enter a whole mark from 0 to " + q.marks + " for every written answer.");
        marks[q.id] = Number(raw);
      }
      const result = await post({ action: "markEssayAnswers", assessmentId: sel, attemptId: markingData.attemptId, marks });
      setMarkingData(null);
      setMarkValues({});
      await loadResults();
      setMsg("Written answers marked. Final score: " + result.score + ".");
    });
  }

  const resultsPanel = <section aria-label="Assessment results">
    <h3>Results ({qcount} questions)</h3>
    {resultsError ? <p role="alert">{resultsError} <button type="button" onClick={() => void loadResults()}>Retry results</button></p> : !resultsLoaded ? <p>Loading results…</p> : !rows.length ? <p>No student attempts yet.</p> : <div className="cbt6-workspace-table" role="region" aria-label="Assessment results table" tabIndex={0}><table>
      <thead><tr><th>Name</th><th>Login ID</th><th>Status</th><th>Score</th><th>Action</th></tr></thead>
      <tbody>{rows.map(r => <tr key={r.id}><td>{r.name}</td><td>{r.loginId}</td><td>{r.submitted_at ? (r.score === null ? "Awaiting marking" : "Submitted") : "In progress"}</td><td>{r.score ?? (r.submitted_at ? "Pending" : "-")}</td><td>{r.submitted_at && r.score === null ? <button type="button" disabled={busy} onClick={() => void openEssayMarking(r.id)}>Mark written answers</button> : "—"}</td></tr>)}</tbody>
    </table></div>}
    {markingData && <section className="dk-cbt-marking" aria-label="Mark written answers">
      <div className="dk-cbt-marking-head"><div><h3>Mark written answers</h3><p>{markingData.studentName || "Student"} · Enter the marks awarded for each response.</p></div><button type="button" disabled={busy} onClick={() => setMarkingData(null)}>Close</button></div>
      {markingData.questions.map((q,i) => <article key={q.id} className="dk-cbt-marking-item">
        <div><strong>Question {i+1} · {q.marks} mark(s)</strong><p><QuestionMath text={q.question}/></p>{q.marking_guide&&<p><strong>Marking guide:</strong> {q.marking_guide}</p>}</div>
        {q.passage_text && <div className="dk-cbt-marking-passage"><strong>Shared passage</strong><p>{q.passage_text}</p></div>}
        <div className="dk-cbt-marking-answer"><strong>Student's answer</strong><p>{q.answer}</p></div>
        <label>Marks awarded (0–{q.marks})<input type="number" min={0} max={q.marks} step={1} inputMode="numeric" value={markValues[q.id] ?? ""} disabled={busy} onChange={e => setMarkValues(p => ({...p,[q.id]:e.target.value}))}/></label>
      </article>)}
      <button type="button" disabled={busy || !markingData.questions.length} onClick={() => void saveEssayMarks()}>{busy ? "Saving marks…" : "Save marks and calculate result"}</button>
    </section>}
  </section>;

  const labelStyle = { display: "block", fontSize: ".85rem", color: "#687385", marginBottom: 4 } as const;
  const chk = { width: "auto", marginRight: 8 } as const;

  return (
    <div className="tch cbt6-page">
      <header className="tch-header">
        <div className="tch-header-in">
          <div className="tch-brand">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/assets/kps-logo.png" alt="School logo" />
            <div><strong>DE KINGS PERFECTION PRIVATE SCHOOL</strong><small>TEACHER PORTAL</small></div>
          </div>
        </div>
      </header>
      <main className="tch-main cbt6-shell">
        {view === "landing" || signedOut ? <a href="/teacher" className="tch-link tch-back cbt6-back">← Back to dashboard</a> : null}
      {msg && <div className="cbt6-feedback" role="status">{msg}</div>}
      {loadError && classes.length > 0 && !signedOut && <div className="cbt6-notice" role="alert">{loadError} <button type="button" className="tch-link tch-back cbt6-back" onClick={() => void load()}>Retry loading</button></div>}
      {signedOut ? <section className="adm tch-card"><h1>Session ended</h1><p><a href="/teacher">Sign in again</a>.</p></section> : !loaded ? <section className="adm tch-card" aria-busy="true"><p>Loading your assessments…</p></section> : loadError && !classes.length ? <section className="adm tch-card"><p role="alert">{loadError}</p><button type="button" onClick={() => void load()}>Try again</button></section> : !classes.length ? <section className="adm tch-card"><h1>Tests &amp; Exams</h1><p>You have no assigned classes or subjects yet. Please see the school admin.</p><a href="/teacher">Back to dashboard</a></section> : view === "landing" ? (
        <>
<AssessmentLanding classes={classes} subjects={subjects} links={links} terms={terms} assessments={asms} termId={termId} onTerm={setTermId} onOpen={openAssessment} onCreate={startCreate} lastDraft={lastDraft} bulkBusy={busy || creating || !!loadError} onBulkApply={applyBulk} finalDeleteReady={finalDeleteReady}/>
</>
      ) : (
        <>
          <button className="tch-link tch-back cbt6-back" type="button" disabled={busy || creating} onClick={() => void backToLanding()}>← Assessment centre</button>
          <section className={"adm tch-card cbt6-form-workspace"+(view==="create"?" cbt6-setup-active":"")}>
          {view === "create" ? (
            <>
              <div className="cbt6-create-intro">
            <div>
              <span className="cbt6-create-eyebrow">ASSESSMENT SETUP</span>
              <h1>New assessment</h1>
              <p>Choose the term, classes and subject. You can add your questions after creating the assessment.</p>
            </div>
            <span className="cbt6-create-step">STEP {setupStep > 2 ? 2 : setupStep} OF 4</span>
          </div>

          <div hidden={setupStep !== 1}>
          <label className="cbt6-field-label cbt6-context-field">Academic term{terms ? (
            <select aria-label="Academic term" value={f.termId} onChange={(e) => setF({ ...f, termId: e.target.value })}>
              <option value="">Select term</option>
              {terms.map((t) => <option key={String(t.id)} value={String(t.id)}>{termLabel(t)}{t.is_active === true ? " (Current)" : ""}</option>)}
            </select>
          ) : (
            <input placeholder="Term ID (uuid)" value={f.termId} onChange={(e) => setF({ ...f, termId: e.target.value })} />
          )}</label>

          <div className="cbt6-class-picker" role="group" aria-labelledby="cbt6-classes-label">
            <div className="cbt6-class-picker-head">
              <div><strong id="cbt6-classes-label">Classes</strong><small>Select one or more classes for this assessment.</small></div>
              <span className="cbt6-selected-count">{classIds.length} selected</span>
            </div>
            <div className="cbt6-class-picker-actions">
              <button type="button" className="cbt6-picker-action is-primary" disabled={classIds.length === classes.length} onClick={() => { setClassIds(classes.map((c) => c.id)); setF(p => ({ ...p, subjectId: "" })); }}>Select all</button>
              <button type="button" className="cbt6-picker-action" disabled={!classIds.length} onClick={() => { setClassIds([]); setF(p => ({ ...p, subjectId: "" })); }}>Clear</button>
            </div>
            <div className="cbt6-class-grid">
              {classes.map((c) => (
                <label key={c.id} className={`cbt6-class-option${classIds.includes(c.id) ? " is-selected" : ""}`}>
                  <input type="checkbox" checked={classIds.includes(c.id)} onChange={() => toggleClass(c.id)} />
                  <span>{c.name}</span>
                </label>
              ))}
            </div>
          </div>

          <label className="cbt6-field-label cbt6-context-field">Subject<select aria-label="Subject" value={f.subjectId} onChange={(e) => setF({ ...f, subjectId: e.target.value })}>
            <option value="">{!classIds.length ? "Select classes first" : classSubjects.length ? "Select subject" : "No subjects available for these classes"}</option>
            {classSubjects.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select></label>
          {hasCreateClassMismatch && <p className={`cbt6-class-availability${configuration ? " is-blocked" : ""}`} role={configuration ? "alert" : "status"}>
            {selectedCreateSubjectLabel} is offered in {createEligibleClassCount} of {classIds.length} selected classes. {configuration ? "Remove classes that do not offer this subject before creating." : "Classes that do not offer this subject will be skipped."}
          </p>}

          </div>
          <div hidden={setupStep !== 2}>
          <AssessmentFormatFields value={f} onChange={patch => setF(prev => ({ ...prev, ...patch }))} configuration={configuration} />
          </div>

          <section hidden={setupStep === 1} className="cbt6-create-summary" aria-label="Assessment summary">
            <div className="cbt6-create-summary-head">
              <div><span>QUICK REVIEW</span><strong>Assessment summary</strong></div>
              <small>Updates as you make selections</small>
            </div>
            <div className="cbt6-create-summary-grid">
              <div><small>Academic term</small><strong>{selectedCreateTermLabel}</strong></div>
              <div><small>Classes</small><strong>{classIds.length} selected</strong><span>{selectedCreateClassLabel}</span></div>
              <div><small>Subject</small><strong>{selectedCreateSubjectLabel}</strong></div>
              <div><small>Format</small><strong>{selectedCreateFormatLabel}</strong></div>
              <div><small>Maximum marks</small><strong>{f.maxScore ? `${f.maxScore} marks` : "Not set"}</strong></div>
              <div><small>Duration</small><strong>{f.duration ? `${f.duration} minutes` : "Not set"}</strong></div>
            </div>
          </section>

          <div className="cbt6-create-actions">
            {setupStep > 1 && <button type="button" disabled={creating || busy} className="cbt6-secondary-action" onClick={()=>setSetupStep(n=>n-1)}>Back</button>}
            {setupStep < 2 ? <button type="button" disabled={busy || !f.termId || !classIds.length || !f.subjectId || (configuration && hasCreateClassMismatch) || (setupStep===2 && !canCreateFormat(f, configuration))} onClick={()=>setSetupStep(n=>n+1)}>Continue</button> : <button type="button" disabled={creating || busy || !f.termId || !classIds.length || !f.subjectId || !canCreateFormat(f, configuration) || (configuration && hasCreateClassMismatch)} onClick={create}>
              {creating ? "Creating…" : createEligibleClassCount > 1 ? `Create for ${createEligibleClassCount} classes` : "Create draft & add questions"}
            </button>}
          </div>
            </>
          ) : sel ? (
                <>
                  {cur&&!cur.is_published&&<span className="cbt6-create-step">STEP 3 OF 4 · QUESTIONS</span>}
<h1>{cur ? name(subjects, cur.subject_id) : "Assessment"}</h1>
                  {cur && <p>{name(classes, cur.class_id)} · {assessmentLabel(cur)} · {cur.max_score} marks · {cur.is_published ? (cur.is_start_locked ? "Published · Locked" : "Published · Unlocked") : "Draft"}</p>}
                  <div className="adm-row" style={{ margin: "8px 0" }}>
                    <button disabled={busy || !cur} onClick={() => publish(!cur?.is_published)}>{cur?.is_published ? "Unpublish" : "Review & publish"}</button>
                {cur?.is_published && <button type="button" className="dkps-assessment-lock-button" style={{ background: cur.is_start_locked ? "#176448" : "#8a5218", color: "#fff" }} disabled={busy} onClick={() => void changeAssessmentLock(!cur.is_start_locked)}>{cur.is_start_locked ? "Unlock assessment" : "Lock assessment"}</button>}
                    <button disabled={busy} onClick={() => void loadResults()}>View results</button>
                    <button disabled={busy || !cur} onClick={finalize}>Finalize overdue</button>
                  </div>
                  {createdBatch.length > 1 && createdBatch.includes(sel) && cur && <BulkAssessmentControls
                    key={createdBatch.join("|")}
                    title="Publish or manage newly created classes"
                    label={assessmentLabel} items={asms.filter(a => createdBatch.includes(a.id) && a.term_id === cur.term_id && a.subject_id === cur.subject_id)}
                    classes={classes} subjects={subjects} busy={busy || creating || !!loadError}
                    onApply={applyBulk} finalDeleteReady={finalDeleteReady} initiallyOpen initiallySelected />}
                  {resultsFirst && resultsPanel}
                  <h3>Test details</h3>
                  <div className="adm-row">
                    <div style={{ flex: 1 }}>
                      <label style={labelStyle}>Time allowed (minutes)</label>
                      <input value={editDur} onChange={(e) => setEditDur(e.target.value)} />
                    </div>
                  </div>
                  <label className="cbt6-field-label cbt6-context-field">Instructions (optional)<textarea rows={3} placeholder="Enter assessment instructions…" value={editInstr} onChange={(e) => setEditInstr(e.target.value)} /></label>
                  <div className="adm-row">
                    <button disabled={busy} onClick={saveDetails}>Save details</button>
                    <button
                      style={{ background: "#9e1824" }}
                      disabled={busy || !!cur?.is_published}
                      title={cur?.is_published ? "Unpublish it first" : ""}
                      onClick={deleteTest}
                    >
                      Delete this assessment
                    </button>
                  </div>
                  <p style={{ fontSize: ".8rem", color: "#687385" }}>
                    {cur?.is_published
                      ? "To delete, press Unpublish first."
                      : "You can only delete a test that no student has started."}
                  </p>

                  <div className="cbt6-danger-zone">
                    <h3>Danger zone</h3>
                    <p>Final Delete removes student attempts, answers and their matching CBT/component scores. Other component scores, including manual CA and Theory, are preserved.</p>
                    <button type="button" style={{ background: "#5c0f17" }} disabled={busy || !cur || !!cur.is_published || !finalDeleteReady} onClick={finalDelete}>Final Delete</button>
                    {!finalDeleteReady ? <p>Final Delete requires database verification before teacher access is enabled.</p> : cur?.is_published ? <p>Unpublish the assessment first.</p> : null}
                  </div>

                  <details className="dk-qw-import" open={workspaceOpen} onToggle={e=>setWorkspaceOpen(e.currentTarget.open)}>
                    <summary>Question Workspace — add or edit questions</summary>
<div role="group" aria-label="Question entry mode" style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:8,margin:"12px 0"}}>{(["multiple","single"] as const).map(mode=><button type="button" key={mode} aria-pressed={questionEntry===mode} style={{minHeight:44,background:questionEntry===mode?"#071f3d":"#e8edf4",color:questionEntry===mode?"#fff":"#071f3d"}} onClick={()=>setQuestionEntry(mode)}>{mode==="multiple"?"Multiple Questions":"Single Question"}</button>)}</div>
<div hidden={questionEntry!=="multiple" || !!editingQuestion}>
                    <QuestionBank key={"bank-" + sel} disabled={busy} sources={asms.filter(a=>a.id!==sel&&a.subject_id===cur?.subject_id)} label={a=>{const source=asms.find(x=>x.id===a.id);const term=terms?.find(t=>String(t.id)===source?.term_id);return [name(classes,a.class_id),source?assessmentLabel(source):"Assessment",source?`${source.max_score} marks`:"",term?termLabel(term):"Term unavailable",a.is_published?"Published":"Draft"].filter(Boolean).join(" · ");}} load={async id=>(await post({action:"listQuestions",assessmentId:id})).questions} onAdd={block=>setQtext(prev=>appendQuestionDraft(prev,block))} onCopy={async (sourceId,questionIds) => { let completed=false; await guard(async () => { const copied=await post({action:"copyQuestions",sourceAssessmentId:sourceId,assessmentId:sel,alsoIds:[...alsoSel],questionIds}); await Promise.all([loadQuestions(),loadResults(),previewContent(sel)]); setMsg(`${copied.added} question(s) copied with their associated passages and image references.`+(copied.skipped?` ${copied.skipped} sibling draft(s) skipped.`:"")); completed=true; }); if(!completed) throw new Error("The selected questions were not copied. Review the error message above and try again."); }} />
                    <QuestionFileImport key={"file-" + sel} disabled={busy||!!cur?.is_published} onImport={block=>setQtext(prev=>appendQuestionDraft(prev,block))} />
                    <p style={{fontSize:".82rem",color:"#687385"}}>Paste traditional A–D blocks or explicit typed blocks using the formatting guide. Excel and CSV templates are for OBJ; attach images after saving.</p>
                    <QuestionFormatGuide />
                    <textarea rows={8} value={qtext} onChange={e=>setQtext(e.target.value)} placeholder={"One OBJ question per block:\nWhat is 2+2?\nA) 3\nB) 4\nC) 5\nD) 6\nAnswer: B"} />
                    {qtext.trim() && <QuestionImportPreview result={importResult} draft={qtext} onChange={setQtext}/>}
                    <button disabled={!importResult.qs.length || !!importResult.errors.length || busy || !!cur?.is_published} onClick={addQuestions}>{busy?"Adding…":"Add validated questions"}</button>
                  </div>
<div hidden={questionEntry!=="single" && !editingQuestion}>
                  <QuestionWorkspace
                    key={editingQuestion ? "edit-" + editingQuestion.id : "new-" + sel}
                    disabled={busy || !!cur?.is_published}
                    initial={editingQuestion ? {
                      id: editingQuestion.id,
                      question_type: editingQuestion.question_type ?? "obj",
                      question: editingQuestion.question,
                      a: editingQuestion.option_a,
                      b: editingQuestion.option_b,
                      c: editingQuestion.option_c,
                      d: editingQuestion.option_d,
                      correct: editingQuestion.correct,
                      accepted_answers: editingQuestion.accepted_answers ?? [],
                      marks: editingQuestion.marks ?? 1,
                      passage_text: editingQuestion.passage_text,
                      marking_guide: editingQuestion.marking_guide,
                    } : undefined}
                    onDirtyChange={setSingleDirty} onSave={saveStructuredQuestion}
                    onCancelEdit={() => setEditingQuestion(null)}
                  />
</div>

                  </details>

                  <div className="dk-qm-toolbar">
                    <h3 id="dk-cbt-questions">Question Management ({qlist.length})</h3>
                    <button type="button" onClick={() => setShowQs(v => !v)}>{showQs ? "Hide questions" : "Show questions"}</button>
                  </div>
                  <button type="button" disabled={!qlist.length || busy} onClick={() => { setPreview(v => !v); setPreviewAnswers({}); if (!preview) void previewContent(sel); }}>{preview ? "Close preview" : "Preview assessment"}</button>

                  {siblings.length > 0 && (
                    <div className="dk-qw-siblings">
                      <strong>Also add new questions to selected sibling drafts</strong>
                      <div>{siblings.map(a => <label key={a.id}><input type="checkbox" checked={alsoSel.has(a.id)} disabled={busy} onChange={() => { const next = new Set(alsoSel); if (next.has(a.id)) next.delete(a.id); else next.add(a.id); setAlsoSel(next); }} />{name(classes,a.class_id)}</label>)}</div>
                    </div>
                  )}

                  {cur&&(cur.kind==="test1"||(cur.kind==="exam"&&cur.max_score===60))&&<DuplicateAssessment key={"duplicate-"+sel} source={cur} classes={classes.filter(c=>links.some(l=>l.class_id===c.id&&l.subject_id===cur.subject_id))} terms={(terms??[]).map(t=>({id:String(t.id),name:termLabel(t)}))} disabled={busy||creating||configuration} onDuplicate={duplicateAssessment}/>}

                  <QuestionContentEditor key={"content-" + sel} assessmentId={sel} questions={qlist} endpoint="/api/teacher/cbt/content" disabled={busy} published={!!cur?.is_published} items={supportItems} onContent={items => { if (selectedRef.current === sel) setSupport({assessmentId:sel,items}); }} />

                  {preview && <ContentDialog title="Student question preview" description="Preview only. Answers are not submitted or saved." wide onClose={()=>setPreview(false)}>
                    {qlist.map((q,i) => <fieldset key={q.id} style={{border:"1px solid #dfe4ea",borderRadius:10,padding:12,marginBottom:12,minWidth:0}}>
                      <legend style={{whiteSpace:"pre-wrap",overflowWrap:"anywhere",maxWidth:"100%"}}>{i+1}. <QuestionMath text={q.question}/> · {q.marks ?? 1} mark(s)</legend>
                      <QuestionSupportingContent content={supportItems.find(x=>x.id===q.id) ?? q} showPassage={!q.passage_text || i===0 || qlist[i-1]?.passage_text!==q.passage_text}/>
                      {q.question_type === "obj" ? (["A","B","C","D"] as const).map(L => {
                        const option = q[`option_${L.toLowerCase()}` as "option_a"];
                        return option ? <label key={L} style={{display:"flex",alignItems:"center",gap:8,minHeight:44}}><input style={{width:"auto",margin:0}} type="radio" name={`preview-${q.id}`} checked={previewAnswers[q.id]===L} onChange={()=>setPreviewAnswers(p=>({...p,[q.id]:L}))}/>{L}) <QuestionMath text={option}/></label> : null;
                      }) : <div className="dk-qw-preview-answer">{q.question_type==="essay" ? "Student writes a longer response · Teacher marking" : q.question_type==="fill_blank" ? "Student types the missing word or phrase" : "Student types a short answer"}</div>}
                    </fieldset>)}
                  </ContentDialog>}

<div className="dk-qm-management-scroll" hidden={!showQs}>
                  {showQs && <input aria-label="Search questions" placeholder="Search question number or text" value={questionSearch} onChange={e=>setQuestionSearch(e.target.value)} />}
                  {showQs && qlist.length === 0 && <p>No questions yet.</p>}
                  {showQs && qlist.map((q,i) => ({q,i})).filter(({q,i})=>!questionSearch.trim() || String(i+1)===questionSearch.trim() || q.question.toLowerCase().includes(questionSearch.trim().toLowerCase())).map(({q,i}) => <details key={q.id} className="dk-qm-question">
                    <summary className="dk-qm-question-head">
                      <span className="dk-qm-number">{i+1}</span>
                      <p><QuestionMath text={q.question}/></p>
                      <span className="dk-qm-source">{q.question_type==="obj"?"OBJ":q.question_type==="fill_blank"?"Fill gap":q.question_type==="short_answer"?"Short answer":"Essay"} · {q.marks ?? 1} mark(s)</span>
                      {q.pulled && <span className="dk-qm-source">Question bank</span>}
                    </summary>
                    {q.question_type === "obj" ? (["A","B","C","D"] as const).map(L => {
                      const option = q[`option_${L.toLowerCase()}` as "option_a"];
                      return option ? <div key={L} className={"dk-qm-option" + (q.correct===L?" is-correct":"")}><span className="dk-qm-letter">{L}</span><span className="dk-qm-option-text"><QuestionMath text={option}/></span>{q.correct===L && <span className="dk-qm-correct">Correct</span>}</div> : null;
                    }) : q.question_type === "essay" ? <p className="dk-qw-preview-answer">Teacher marks this written response.</p> : <p className="dk-qw-preview-answer">Accepted answers: {(q.accepted_answers ?? []).join(" · ")}</p>}
                    {q.marking_guide && <p className="dk-qw-meta">Marking guide: {q.marking_guide}</p>}
                    {q.passage_text && <p className="dk-qw-meta">Shared comprehension passage attached</p>}
                    {q.image_path && <p className="dk-qw-meta">Diagram attached</p>}
                    <div className="adm-row dk-qm-actions">
{!q.pulled&&<QuestionContentEditor key={"image-" + sel + q.id} questionId={q.id} onSaved={()=>loadQuestions()} assessmentId={sel} questions={qlist} endpoint="/api/teacher/cbt/content" disabled={busy} published={!!cur?.is_published} items={supportItems} onContent={items => { if (selectedRef.current === sel) setSupport({assessmentId:sel,items}); }} />}

{!q.pulled&&!cur?.is_published&&<><button type="button" disabled={busy||!qlist.slice(0,i).some(x=>!x.pulled)} onClick={()=>void moveQuestion(q.id,-1)}>Move up</button><button type="button" disabled={busy||!qlist.slice(i+1).some(x=>!x.pulled)} onClick={()=>void moveQuestion(q.id,1)}>Move down</button></>}
                      {!q.pulled && <button disabled={busy || !!cur?.is_published} onClick={() => { setWorkspaceOpen(true); setQuestionEntry("single"); setEditingQuestion(q); document.getElementById("dk-question-workspace")?.scrollIntoView({behavior:"smooth",block:"start"}); }}>Edit</button>}
                      {q.pulled
                        ? <button style={{background:"#9e1824"}} disabled={busy||!!cur?.is_published} onClick={() => removePulled(q.id)}>Remove from exam</button>
                        : <button style={{background:"#9e1824"}} disabled={busy||!!cur?.is_published} onClick={() => deleteQuestion(q.id)}>Delete</button>}
                    </div>
                  </details>)}
</div>




                  {cur?.kind === "exam" && (
                    <RandomQuestionPull key={"random-pull-"+sel}
                      sources={asms.filter(a=>a.kind==="test1"&&a.subject_id===cur.subject_id&&a.id!==sel)}
                      label={a=>{const source=asms.find(x=>x.id===a.id);const term=terms?.find(t=>String(t.id)===source?.term_id);return [name(classes,a.class_id),source?assessmentLabel(source):"Assessment",source?`${source.max_score} marks`:"",term?termLabel(term):"Term unavailable",a.is_published?"Published":"Draft"].filter(Boolean).join(" · ");}}
                      disabled={busy} selected={srcSel} onSelect={setSrcSel}
                      count={pullN} onCount={setPullN} onPull={pull} />
                  )}

                  {!resultsFirst && resultsLoaded && resultsPanel}
{cur&&!cur.is_published&&<div className="cbt6-draft-actions"><button type="button" disabled={busy||creating} className="cbt6-secondary-action" onClick={()=>void backToLanding()}>Back</button><button type="button" disabled={busy||creating} onClick={()=>{if(singleDirty){setWorkspaceOpen(true);setQuestionEntry("single");requestAnimationFrame(()=>document.getElementById("dk-qw-save")?.click());}else if(qtext.trim()){void addQuestions();}else{setMsg("Your saved questions are already in this draft.");}}}>Save draft</button><button type="button" disabled={busy||creating} onClick={()=>void publish(true)}>Review & publish</button></div>}
                </>
          ) : <p>Select an assessment from the assessment centre.</p>}
          </section>
        </>
      )}
      </main>
    </div>
  );
}
