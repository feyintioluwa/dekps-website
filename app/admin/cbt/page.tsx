"use client";
import { optimizeQuestionImage } from "@/app/components/optimizeQuestionImage";

import ExamCompletionTracker from "../../teacher/cbt/ExamCompletionTracker";

import { useEffect, useState, useRef, useMemo } from "react";

import "../../teacher/cbt/exam-completion.css";
import QuestionFormatGuide from "../../components/QuestionFormatGuide";
import QuestionMath from "../../components/QuestionMath";
import QuestionSupportingContent, {type SupportingContent} from "../../components/QuestionSupportingContent";
import ContentDialog from "@/lib/ContentDialog";
import QuestionContentEditor from "../../components/QuestionContentEditor";
import { parseQuestions as parse, appendQuestionDraft } from "@/lib/cbt-question-parser";
import DuplicateAssessment from "../../components/DuplicateAssessment";
import QuestionWorkspace, { type QuestionDraft } from "../../components/QuestionWorkspace";
import QuestionImportPreview from "../../components/QuestionImportPreview";
import "../../components/question-management.css";
import QuestionFileImport from "../../components/QuestionFileImport";
import QuestionBank, { RandomQuestionPull } from "../../components/QuestionBank";
import AssessmentFormatFields, { assessmentFormatLabel, canCreateFormat } from "../../teacher/cbt/AssessmentFormatFields";
import "../students/admin.css";
import AssessmentLanding, { assessmentLabel, termLabel, type Assessment } from "../../teacher/cbt/AssessmentLanding";
import BulkAssessmentControls, { eligibleFor, type BulkAction } from "../../teacher/cbt/BulkAssessmentControls";
import "../../teacher/cbt/cbt-landing.css";
import "./admin-cbt.css";
import { useAdminKey } from "../AdminShell";
import { useConfirm, useToast } from "../Dialog";

type Opt = { id: string; name: string };
type Asm = Assessment;
type Link = { class_id: string; subject_id: string };
type QRow = { id: string; position: number | null; question: string; option_a: string; option_b: string; option_c: string; option_d: string; correct: string; question_type: QuestionDraft["question_type"]; accepted_answers: string[]; marks: number; passage_text: string|null; image_path: string|null; marking_guide?: string|null; pulled: boolean };
type Row = { id: string; name: string; loginId: string; submitted_at: string | null; score: number | null };

export default function AdminCbt() {
  const key = useAdminKey();
  const ask = useConfirm();
  const toast = useToast();
  const guardedActionInFlight = useRef(false);
  const [view, setView] = useState<"landing" | "create" | "manage">("landing");
  const [termId, setTermId] = useState("");
  const initialTermSet = useRef(false);
  const [lastDraft, setLastDraft] = useState("");
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [creating, setCreating] = useState(false);
  const [setupStep, setSetupStep] = useState(1);
  const createInFlight = useRef(false);
  const selectedRef = useRef("");
  const questionSeq = useRef(0);
  const resultsSeq = useRef(0);
  const [resultsFirst, setResultsFirst] = useState(false);
  const [resultsLoaded, setResultsLoaded] = useState(false);
  const [resultsError, setResultsError] = useState("");
  const [classes, setClasses] = useState<Opt[]>([]);
  const [subjects, setSubjects] = useState<Opt[]>([]);
  const [links, setLinks] = useState<Link[]>([]);
  const [terms, setTerms] = useState<Record<string, unknown>[] | null>(null);
  const [asms, setAsms] = useState<Asm[]>([]);
  const [createdBatch, setCreatedBatch] = useState<string[]>([]);
  const [msg, setMsg] = useState("");
  const [f, setF] = useState({ termId: "", subjectId: "", kind: "test1", maxScore: "40", duration: "30", startAt: "", endAt: "", instructions: "" });
  const [classIds, setClassIds] = useState<string[]>([]);
  const [alsoSel, setAlsoSel] = useState<Set<string>>(new Set());
  const [sel, setSel] = useState("");
  const [preview, setPreview] = useState(false);
  const [support, setSupport] = useState<{assessmentId:string;items:SupportingContent[]}>({assessmentId:"",items:[]});
  const supportItems = support.assessmentId===sel?support.items:[];
  async function previewContent(id:string) {
    const form=new FormData();form.set("assessmentId",id);form.set("action","load");
    try {
      const r=await fetch("/api/admin/cbt/content",{method:"POST",headers:{"x-admin-key":key},body:form});
      const d=await r.json();
      if(selectedRef.current!==id)return;
      if(r.ok)setSupport({assessmentId:id,items:d.items??[]});
      else if(r.status!==503)setMsg(d.error||"Could not load question content");
    }catch{if(selectedRef.current===id)setMsg("Could not load supporting question content");}
  }
  const [previewAnswers, setPreviewAnswers] = useState<Record<string,string>>({});
  const [qtext, setQtext] = useState("");
  const draftKey = (id:string) => "dkps.cbt.admin.question-draft."+id;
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
  const [qlist, setQlist] = useState<QRow[]>([]);
  const [editQ, setEditQ] = useState<string | null>(null);
  const [editDur, setEditDur] = useState("");
  const [editInstr, setEditInstr] = useState("");
  const [busy, setBusy] = useState(false);
  const [finalDeleteReady, setFinalDeleteReady] = useState(false);
  const [configuration,setConfiguration]=useState(false);
  const [questionSearch, setQuestionSearch] = useState("");
  const [workspaceOpen, setWorkspaceOpen] = useState(true);
  const [singleDirty,setSingleDirty]=useState(false);
  const [questionEntry, setQuestionEntry] = useState<"multiple" | "single">("multiple");
  const [showQs, setShowQs] = useState(false); // question list is hidden until you open it

  const h = { "Content-Type": "application/json", "x-admin-key": key };
  const post = async (body: object) => {
    const r = await fetch("/api/admin/cbt", { method: "POST", headers: h, body: JSON.stringify(body) });
    const d = await r.json();
    if (!r.ok) throw new Error(d.error || "Failed");
    return d;
  };
  const name = (list: Opt[], id: string) => list.find((x) => x.id === id)?.name ?? "?";

  async function load() {
    setLoadError("");
    try {
      const r = await fetch("/api/admin/cbt", { headers: h, cache: "no-store" });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || "Failed to load assessments.");
      setClasses(d.classes); setSubjects(d.subjects); setLinks(d.classSubjects ?? []); setTerms(d.terms); setAsms(d.assessments); setFinalDeleteReady(d.finalDeleteReady === true); setConfiguration(d.componentConfiguration === true);
      if (!initialTermSet.current && Array.isArray(d.terms)) {
        const active = d.terms.filter((t: Record<string, unknown>) => t.is_active === true);
        const id = active.length === 1 ? String(active[0].id) : "";
        setTermId(id); setF(p => ({ ...p, termId: id })); initialTermSet.current = true;
      }
    } catch (e) { setLoadError(e instanceof Error ? e.message : "Could not load assessments."); }
    finally { setLoaded(true); }
  }

  function toggleClass(id: string) {
    setClassIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
    setF((p) => ({ ...p, subjectId: "" }));
  }

  async function create() {
    if (createInFlight.current || busy || !f.termId || !classIds.length || !f.subjectId || !canCreateFormat(f, configuration)) return;
    createInFlight.current = true; setCreating(true);
    try {
      setMsg("Creating...");
      const d = await post({ action: "createMany", ...f, classIds });
      await load();
      selectAsm(d.ids[0], f.duration, f.instructions);
      setTermId(f.termId); setLastDraft(d.ids[0]); setView("manage"); window.scrollTo({top: 0});
      setAlsoSel(new Set<string>(d.ids.slice(1)));
      setCreatedBatch(Array.isArray(d.ids) ? d.ids : []);
      setMsg(
        `Created for ${d.ids.length} class(es). Now add questions below.` +
        (d.skipped?.length ? ` Skipped (they do not take this subject): ${d.skipped.join(", ")}.` : "")
      );
    } catch (e) { setMsg("Could not create: " + (e as Error).message); }
    finally { createInFlight.current = false; setCreating(false); }
  }
  async function addQuestions() {
    const { qs, errors } = parse(qtext);
    if (errors.length) return setMsg(errors.join("; "));
    if (busy || guardedActionInFlight.current) return;
    guardedActionInFlight.current = true; setBusy(true);
    try {
      const d = await post({ action: "questions", assessmentId: sel, alsoIds: [...alsoSel], questions: qs });
      setMsg(`${d.added} questions added to ${d.tests} test(s).` + (d.skipped ? ` ${d.skipped} skipped because students already started.` : ""));
      setQtext(""); setWorkspaceOpen(false); setShowQs(true); loadResults(); loadQuestions();
    } catch (e) { setMsg((e as Error).message); }
    finally { guardedActionInFlight.current = false; setBusy(false); }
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
    setSel(id); setRows([]); setQcount(0); setResultsFirst(false); setResultsLoaded(false); setResultsError(""); setQlist([]); setEditQ(null); setAlsoSel(new Set()); setShowQs(false); setQuestionSearch(""); setSingleDirty(false); setWorkspaceOpen(true); setQuestionEntry("multiple"); setSrcSel(new Set());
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
  const deleteEverything = () => guard(async () => {
    const a = asms.find(x => x.id === sel);
    if (!a || a.is_published || !finalDeleteReady) return;
    if (!(await ask({
      title: "Final Delete?",
      message: `${name(subjects, a.subject_id)} · ${name(classes, a.class_id)}: permanently delete this assessment, its questions, and ALL student attempts and answers. Matching CBT scores and linked component scores will be removed from the broadsheet. Other component scores, including manually entered CA and Theory, are preserved. This cannot be undone.`,
      confirmText: "Final Delete",
      danger: true,
      typeToConfirm: "DELETE",
    }))) return;
    const d = await post({ action: "deleteAll", assessmentId: a.id, confirm: "DELETE" });
    selectAsm(""); setQtext(""); setView("landing"); setEditQ(null);
    await load();
    setMsg(`Assessment and student work permanently deleted. ${d.removedScores} matching CBT/component score(s) removed from the broadsheet.`);
  });
  const clearDrafts = () => guard(async () => {
    if (!(await ask({ title: "Delete all school-wide draft tests/exams?", message: "This applies to every term and class, not just the current filters. Drafts with student attempts or questions used in another exam are intended to be kept. This cannot be undone.", confirmText: "Delete drafts", danger: true }))) return;
    const d = await post({ action: "deleteDrafts" });
    selectAsm(""); setQtext(""); setView("landing"); setEditQ(null);
    await load();
    setMsg(`${d.deleted} draft(s) deleted` + (d.skipped ? `, ${d.skipped} kept (started by students or used in an exam).` : "."));
  });
  async function moveQuestion(id:string,direction:-1|1){
    await guard(async()=>{await post({action:"moveQuestion",assessmentId:sel,questionId:id,direction});await loadQuestions();setMsg("Question order updated.");});
  }
  async function saveStructuredQuestion(draft:QuestionDraft,image:File|null,id?:string){
    let saved=false;
    await guard(async()=>{
      let mapping:Record<string,string[]>={};
      if(id){await post({action:"updateQuestion",question:{...draft,id}});mapping[sel]=[id];}
      else {const result=await post({action:"questions",assessmentId:sel,alsoIds:[...alsoSel],questions:[draft]});mapping=result.questionIdsByAssessment??{};}
      saved=true;
      let failed=0;
      if(image)for(const [assessmentId,ids] of Object.entries(mapping)){
        if(!ids.length)continue;
        try{
          const form=new FormData();form.set("assessmentId",assessmentId);form.set("action","save");form.set("questionIds",JSON.stringify(ids));form.set("image",await optimizeQuestionImage(image));
          const response=await fetch("/api/admin/cbt/content",{method:"POST",headers:{"x-admin-key":key},body:form});
          if(!response.ok)failed++;
        }catch{failed++;}
      }
      setEditQ(null);setWorkspaceOpen(false);setShowQs(true);
      await Promise.all([loadQuestions(),loadResults(),previewContent(sel)]);
      setMsg(failed?"Question saved; attach the image again in saved content.":"Question saved.");
    });
    if(!saved)throw Error("Question was not saved. Review the error and try again.");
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

  const [srcSel, setSrcSel] = useState<Set<string>>(new Set());
  const [pullN, setPullN] = useState("20");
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

  // Subjects taken by at least one ticked class (the server skips classes that don't take it)
  const classSubjects = subjects.filter((s) => links.some((l) => classIds.includes(l.class_id) && l.subject_id === s.id));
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
      ? !!(singleDirty || qtext.trim() || editQ || (cur && (editDur !== String(cur.duration_minutes) || editInstr !== (cur.instructions ?? ""))))
      : !!(classIds.length || f.subjectId || f.instructions.trim() || f.duration !== "30" || f.kind !== "test1" || f.maxScore !== "40");
    if (changed && !(await ask({title:"Discard unsaved changes?",message:"Your unsaved changes will be lost if you return to the assessment centre.",confirmText:"Discard changes",danger:true}))) return;
    try{if(sel)sessionStorage.removeItem(draftKey(sel));}catch{/* optional storage */}
    selectAsm(""); setQtext(""); setView("landing"); setMsg(""); window.scrollTo({top:0});
  }
  function openAssessment(id: string, showResults = false) {
    if (busy || creating || guardedActionInFlight.current) return;
    if (busy || guardedActionInFlight.current || loadError || !asms.some(a => a.id === id)) return;
    selectAsm(id); const recovered=asms.find(a=>a.id===id)?.is_published?"":restoreQuestionDraft(id); setQtext(recovered); setMsg(recovered?"Recovered your unsaved question draft.":"");
    if (!asms.find(a => a.id === id)?.is_published) setLastDraft(id);
    setView("manage"); window.scrollTo({top:0});
    if (showResults) { setResultsFirst(true); void loadResults(id); }
  }
  function startCreate(classId?: string, subjectId?: string) {
    setSetupStep(1);
    if (busy || creating || guardedActionInFlight.current) return;
    if (busy || guardedActionInFlight.current || loadError) return;
    const active = terms?.filter(t => t.is_active === true);
    const current = active?.length === 1 ? String(active[0].id) : "";
    setF({termId:termId || current,subjectId:subjectId ?? "",kind:"test1",maxScore:"40",duration:"30",instructions:"",startAt:"",endAt:""});
    setClassIds(classId ? [classId] : []);
    setMsg(""); setView("create"); window.scrollTo({top:0});
  }

  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { load(); }, []);

  const resultsPanel = <section aria-label="Assessment results">
    <h3>Results ({qcount} questions)</h3>
    {resultsError ? <p role="alert">{resultsError} <button type="button" onClick={() => void loadResults()}>Retry results</button></p> : !resultsLoaded ? <p>Loading results…</p> : !rows.length ? <p>No student attempts yet.</p> : <div className="cbt6-workspace-table" role="region" aria-label="Assessment results table" tabIndex={0}><table>
      <thead><tr><th>Name</th><th>Login ID</th><th>Status</th><th>Score</th></tr></thead>
      <tbody>{rows.map(r => <tr key={r.id}><td>{r.name}</td><td>{r.loginId}</td><td>{r.submitted_at ? "Submitted" : "In progress"}</td><td>{r.score ?? "-"}</td></tr>)}</tbody>
    </table></div>}
  </section>;

  const labelStyle = { display: "block", fontSize: ".85rem", color: "#687385", marginBottom: 4 } as const;
  const chk = { width: "auto", marginRight: 8 } as const;

  return (
    <div className="cbt6-page cbt6-admin">
      {view !== "landing" && <button className="cbt6-admin-back" type="button" disabled={busy || creating} onClick={() => void backToLanding()}>← Assessment centre</button>}

      {msg && <p className="adm-msg" role="status">{msg}</p>}

      {loadError && <div className="cbt6-notice" role="alert">{loadError} <button type="button" onClick={() => void load()}>Retry loading</button></div>}
      {!loaded ? <section className="adm" aria-busy="true"><p>Loading assessments…</p></section> : view === "landing" ? (
        <>
          <>
<ExamCompletionTracker key={termId} variant="admin" loadContext={async()=>{const response=await fetch("/api/admin/cbt",{headers:h,cache:"no-store"});const d=await response.json();if(!response.ok)throw Error(d.error||"Could not refresh assessments.");return {assessments:d.assessments??[],classes:d.classes??[],subjects:d.subjects??[],termId,load:async id=>(await post({action:"completion",assessmentId:id})).rows};}} assessments={asms} classes={classes} subjects={subjects} termId={termId} load={async id=>(await post({action:"completion",assessmentId:id})).rows} onOpen={openAssessment}/>
<AssessmentLanding role="admin" classes={classes} subjects={subjects} links={links} terms={terms} assessments={asms} termId={termId} onTerm={setTermId} onOpen={openAssessment} onCreate={startCreate} lastDraft={lastDraft} bulkBusy={busy || creating || !!loadError} onBulkApply={applyBulk} finalDeleteReady={finalDeleteReady} />
</>
          {asms.some(a => !a.is_published) && <section className="adm cbt6-admin-tools"><h2>Admin tools</h2><p>Clear unpublished drafts across all terms and classes. Assessments with student attempts are kept.</p><button style={{ background: "#9e1824" }} disabled={busy || !!loadError} onClick={clearDrafts}>Clear all drafts</button></section>}
        </>
      ) : <section className={"adm cbt6-admin-workspace cbt6-form-workspace"+(view==="create"?" cbt6-setup-active":"")}>
        {view === "create" ? <>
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
        </> : sel ? <>
              {cur&&!cur.is_published&&<span className="cbt6-create-step">STEP 3 OF 4 · QUESTIONS</span>}
<h1>{cur ? name(subjects, cur.subject_id) : "Assessment"}</h1>
              {cur && <p>{name(classes, cur.class_id)} · {assessmentLabel(cur)} · {cur.max_score} marks · {cur.is_published ? (cur.is_start_locked ? "Published · Locked" : "Published · Unlocked") : "Draft"}</p>}
              <div className="adm-row" style={{ margin: "8px 0" }}>
                <button disabled={busy || !cur} onClick={() => publish(!cur?.is_published)}>{cur?.is_published ? "Unpublish" : "Review & publish"}</button>
                {cur?.is_published && <button type="button" className="dkps-assessment-lock-button" style={{ background: cur.is_start_locked ? "#176448" : "#8a5218", color: "#fff" }} disabled={busy} onClick={() => void changeAssessmentLock(!cur.is_start_locked)}>{cur.is_start_locked ? "Unlock assessment" : "Lock assessment"}</button>}
                <button disabled={busy || !cur} onClick={() => { setResultsFirst(true); void loadResults(); }}>View results</button>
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
                <button style={{ background: "#9e1824" }} disabled={busy || !cur || !!cur.is_published} onClick={deleteTest}>Delete this assessment</button>
              </div>
              <div className="cbt6-danger-zone"><h3>Danger zone</h3><p>Permanent deletion removes student attempts and matching CBT scores.</p>
                <button
                  style={{ background: "#5c0f17" }}
                  disabled={busy || !cur || !!cur?.is_published || !finalDeleteReady}
                  title={!finalDeleteReady ? "Database verification required" : cur?.is_published ? "Unpublish it first" : "Permanently delete student work and matching CBT scores"}
                  onClick={deleteEverything}
                >
                  Final Delete
                </button>
              </div>
              {!finalDeleteReady && <p style={{ fontSize: ".8rem", color: "#687385" }}>Final Delete requires database verification before access is enabled.</p>}
              {cur?.is_published && (
                <p style={{ fontSize: ".8rem", color: "#687385" }}>To delete with student work, unpublish it first.</p>
              )}

              <details className="dk-qw-import" open={workspaceOpen} onToggle={e=>setWorkspaceOpen(e.currentTarget.open)}><summary>Question Workspace — add questions</summary>
<div role="group" aria-label="Question entry mode" style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:8,margin:"12px 0"}}>{(["multiple","single"] as const).map(mode=><button type="button" key={mode} aria-pressed={questionEntry===mode} style={{minHeight:44,background:questionEntry===mode?"#071f3d":"#e8edf4",color:questionEntry===mode?"#fff":"#071f3d"}} onClick={()=>setQuestionEntry(mode)}>{mode==="multiple"?"Multiple Questions":"Single Question"}</button>)}</div>
<div hidden={questionEntry!=="single"&&!editQ}>{(()=>{const q=qlist.find(x=>x.id===editQ);return <QuestionWorkspace key={q?.id??sel} disabled={busy||!!cur?.is_published} initial={q?{id:q.id,question_type:q.question_type??"obj",question:q.question,a:q.option_a,b:q.option_b,c:q.option_c,d:q.option_d,correct:q.correct,accepted_answers:q.accepted_answers??[],marks:q.marks??1,passage_text:q.passage_text??null,marking_guide:q.marking_guide}:undefined} onDirtyChange={setSingleDirty} onSave={saveStructuredQuestion} onCancelEdit={()=>setEditQ(null)}/>;})()}</div>
<div hidden={questionEntry!=="multiple"||!!editQ}>
                  <QuestionBank key={"bank-" + sel} disabled={busy} sources={asms.filter(a=>a.id!==sel&&a.subject_id===cur?.subject_id)} label={a=>{const source=asms.find(x=>x.id===a.id);const term=terms?.find(t=>String(t.id)===source?.term_id);return [name(classes,a.class_id),source?assessmentLabel(source):"Assessment",source?`${source.max_score} marks`:"",term?termLabel(term):"Term unavailable",a.is_published?"Published":"Draft"].filter(Boolean).join(" · ");}} load={async id=>(await post({action:"listQuestions",assessmentId:id})).questions} onAdd={block=>setQtext(prev=>appendQuestionDraft(prev,block))} onCopy={async(sourceId,questionIds)=>{let saved=false;await guard(async()=>{const result=await post({action:"copyQuestions",sourceAssessmentId:sourceId,assessmentId:sel,alsoIds:[...alsoSel],questionIds});saved=true;setWorkspaceOpen(false);setShowQs(true);await Promise.all([loadQuestions(),loadResults(),previewContent(sel)]);setMsg(result.added+" questions copied."+(result.skipped?" Some sibling drafts skipped.":""));});if(!saved)throw Error("Questions were not copied.");}} />
                  <QuestionFileImport key={"file-" + sel} disabled={busy||!!cur?.is_published} onImport={block=>setQtext(prev=>appendQuestionDraft(prev,block))} />

              <p style={{ fontSize: ".85rem", color: "#687385" }}>One block per question, blank line between blocks:<br />What is 2+2?<br />A) 3<br />B) 4<br />C) 5<br />D) 6<br />Answer: B</p>

              {siblings.length > 0 && (
                <div style={{ border: "1px solid #dfe4ea", borderRadius: 10, padding: 12, marginBottom: 10 }}>
                  <p style={{ fontSize: ".85rem", color: "#687385", marginBottom: 6 }}>
                    Also add these questions to the same {(cur ? assessmentLabel(cur).toLowerCase() : "assessment")} for:
                  </p>
                  <div style={{ display: "flex", flexWrap: "wrap", gap: "6px 18px" }}>
                    {siblings.map((a) => (
                      <label key={a.id} style={{ display: "flex", alignItems: "center" }}>
                        <input type="checkbox" style={chk} checked={alsoSel.has(a.id)}
                          onChange={() => { const n = new Set(alsoSel); n.has(a.id) ? n.delete(a.id) : n.add(a.id); setAlsoSel(n); }} />
                        {name(classes, a.class_id)}
                      </label>
                    ))}
                  </div>
                </div>
              )}

                    <QuestionFormatGuide />
                    <textarea rows={12} value={qtext} onChange={(e) => setQtext(e.target.value)} />
              {qtext.trim() && <QuestionImportPreview result={importResult} draft={qtext} onChange={setQtext}/>}
                  <button disabled={!importResult.qs.length || !!importResult.errors.length || busy || !!cur?.is_published} onClick={addQuestions}>{busy ? "Adding..." : "Add questions"}</button>

              </div>
              </details>

              <div className="dk-qm-toolbar">
                <h3 id="dk-cbt-questions">Question Management ({qlist.length})</h3>
                <button type="button" onClick={() => setShowQs((v) => !v)}>
                  {showQs ? "Hide questions" : "Show questions"}
                </button>
              </div>
              <button type="button" disabled={!qlist.length || busy} onClick={()=>{setPreview(v=>!v);setPreviewAnswers({});if(!preview)void previewContent(sel);}}>{preview?"Close preview":"Preview assessment"}</button>
              <QuestionContentEditor key={"content-" + sel} assessmentId={sel} questions={qlist} endpoint="/api/admin/cbt/content" adminKey={key} disabled={busy} published={!!cur?.is_published} items={supportItems} onContent={items=>{if(selectedRef.current===sel)setSupport({assessmentId:sel,items});}} />
                  {preview && <ContentDialog title="Student question preview" description="Preview only. Answers are not submitted or saved." wide onClose={()=>setPreview(false)}>
                    {qlist.map((q,i)=><fieldset key={q.id} style={{border:"1px solid #dfe4ea",borderRadius:10,padding:12,marginBottom:12,minWidth:0}}>
                      <legend style={{whiteSpace:"pre-wrap",overflowWrap:"anywhere",maxWidth:"100%"}}>{i+1}. <QuestionMath text={q.question}/> · {q.marks??1} mark(s)</legend>
                      <QuestionSupportingContent content={supportItems.find(x=>x.id===q.id)??q} showPassage={!q.passage_text||i===0||qlist[i-1]?.passage_text!==q.passage_text}/>
                      {(!q.question_type||q.question_type==="obj")?(["A","B","C","D"] as const).map(L=>{const option=q[`option_${L.toLowerCase()}` as "option_a"];return option?<label key={L} style={{display:"flex",alignItems:"center",gap:8,minHeight:44}}><input style={{width:"auto",margin:0}} type="radio" name={`preview-${q.id}`} checked={previewAnswers[q.id]===L} onChange={()=>setPreviewAnswers(p=>({...p,[q.id]:L}))}/>{L}) <QuestionMath text={option}/></label>:null;}):<div className="dk-qw-preview-answer">{q.question_type==="essay"?"Student writes a response · Teacher marking":"Student types an answer"}</div>}
                    </fieldset>)}
                  </ContentDialog>}
<div className="dk-qm-management-scroll" hidden={!showQs}>
                  {showQs && <input aria-label="Search questions" placeholder="Search question number or text" value={questionSearch} onChange={e=>setQuestionSearch(e.target.value)} />}
                  {showQs && qlist.length === 0 && <p>No questions yet.</p>}
              {showQs && qlist.map((q,i) => ({q,i})).filter(({q,i})=>!questionSearch.trim() || String(i+1)===questionSearch.trim() || q.question.toLowerCase().includes(questionSearch.trim().toLowerCase())).map(({q,i}) => (
                <details key={q.id} className="dk-qm-question">
                  <summary className="dk-qm-question-head"><span className="dk-qm-number">{i+1}</span><span><QuestionMath text={q.question}/></span></summary>
                  <p>{q.question_type??"obj"} · {q.marks??1} mark(s)</p>
                  {q.pulled&&<span className="dk-qm-source">Question bank</span>}
                  {(!q.question_type||q.question_type==="obj")?(["A","B","C","D"] as const).map(L=>{const value=q[`option_${L.toLowerCase()}` as "option_a"];return value?<div key={L} className={"dk-qm-option"+(q.correct===L?" is-correct":"")}><strong>{L}</strong> <QuestionMath text={value}/>{q.correct===L?" · Correct":""}</div>:null;}):q.question_type==="essay"?<p>Teacher marking required</p>:<p>Accepted answers: {(q.accepted_answers??[]).join(" · ")}</p>}
                  {q.marking_guide&&<p>Marking guide: {q.marking_guide}</p>}{q.passage_text&&<p>Shared comprehension passage</p>}{q.image_path&&<p>Image attached</p>}
                  <div className="adm-row dk-qm-actions">
{!q.pulled&&<QuestionContentEditor key={"image-" + sel + q.id} questionId={q.id} onSaved={()=>loadQuestions()} assessmentId={sel} questions={qlist} endpoint="/api/admin/cbt/content" adminKey={key} disabled={busy} published={!!cur?.is_published} items={supportItems} onContent={items=>{if(selectedRef.current===sel)setSupport({assessmentId:sel,items});}} />}

{!q.pulled&&!cur?.is_published&&<><button type="button" disabled={busy||!qlist.slice(0,i).some(x=>!x.pulled)} onClick={()=>void moveQuestion(q.id,-1)}>Move up</button><button type="button" disabled={busy||!qlist.slice(i+1).some(x=>!x.pulled)} onClick={()=>void moveQuestion(q.id,1)}>Move down</button></>}
                    {!q.pulled&&<button disabled={busy||!!cur?.is_published} onClick={()=>{setEditQ(q.id);setQuestionEntry("single");setWorkspaceOpen(true);requestAnimationFrame(()=>document.getElementById("dk-question-workspace")?.scrollIntoView({behavior:"smooth",block:"start"}));}}>Edit</button>}
                    <button disabled={busy||!!cur?.is_published} className="dk-qm-delete" onClick={()=>q.pulled?removePulled(q.id):deleteQuestion(q.id)}>{q.pulled?"Remove from exam":"Delete"}</button>
                  </div>
                </details>
              ))}
</div>


              {cur&&(cur.kind==="test1"||(cur.kind==="exam"&&cur.max_score===60))&&<DuplicateAssessment key={"duplicate-"+sel} source={cur} classes={classes.filter(c=>links.some(l=>l.class_id===c.id&&l.subject_id===cur.subject_id))} terms={(terms??[]).map(t=>({id:String(t.id),name:termLabel(t)}))} disabled={busy||creating||configuration} onDuplicate={duplicateAssessment}/>}
              {cur?.kind === "exam" && (
                    <RandomQuestionPull key={"random-pull-"+sel}
                      sources={asms.filter(a=>a.kind==="test1"&&a.subject_id===cur.subject_id&&a.id!==sel)}
                      label={a=>{const source=asms.find(x=>x.id===a.id);const term=terms?.find(t=>String(t.id)===source?.term_id);return [name(classes,a.class_id),source?assessmentLabel(source):"Assessment",source?`${source.max_score} marks`:"",term?termLabel(term):"Term unavailable",a.is_published?"Published":"Draft"].filter(Boolean).join(" · ");}}
                      disabled={busy} selected={srcSel} onSelect={setSrcSel}
                      count={pullN} onCount={setPullN} onPull={pull} />
                  )}

              {!resultsFirst && (resultsLoaded || resultsError) && resultsPanel}
{cur&&!cur.is_published&&<div className="cbt6-draft-actions"><button type="button" disabled={busy||creating} className="cbt6-secondary-action" onClick={()=>void backToLanding()}>Back</button><button type="button" disabled={busy||creating} onClick={()=>{if(singleDirty){setWorkspaceOpen(true);setQuestionEntry("single");requestAnimationFrame(()=>document.getElementById("dk-qw-save")?.click());}else if(qtext.trim()){void addQuestions();}else{setMsg("Your saved questions are already in this draft.");}}}>Save draft</button><button type="button" disabled={busy||creating} onClick={()=>void publish(true)}>Review & publish</button></div>}
            </> : <p>Select an assessment from the assessment centre.</p>}
        </section>}
    </div>
  );
}
