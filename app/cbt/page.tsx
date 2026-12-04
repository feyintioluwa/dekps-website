
"use client";
import QuestionMath from "../components/QuestionMath";
import { assessmentLabel } from "@/lib/cbt-marks";
import QuestionSupportingContent from "../components/QuestionSupportingContent";
import {
  FormEvent,
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { DialogProvider, useConfirm } from "@/lib/dialog";
import "./cbt.css";
import "../dashboard/dashboard.css";
import "./exam-workspace.css";
type Credentials = { loginId: string; pin: string };
type Student = { name: string; className: string };
type Item = {
  id: string;
  kind: string;
  subject: string;
  maxScore: number;
  duration: number | null;
  start: string | null;
  end: string | null;
  state: string;
  score: number | null;
};
const assessmentKind=(it:Item)=>it.kind==="combined"?"Combined CBT":it.kind==="exam"?(it.maxScore===20?"Objective examination":"Examination"):it.kind==="test2"?"Test 2":"Test";
type Question = {
  id: string;
  passage_text?: string | null;
  image_url?: string | null;
  image_unavailable?: boolean;
  question: string;
  option_a: string;
  option_b: string;
  option_c: string;
  option_d: string;
  question_type?: "obj" | "fill_blank" | "short_answer" | "essay";
  marks?: number;
};
type Active = {
  title: string;
  maxScore: number | null;
  attemptId: string;
  deadline: number;
  offset: number;
  questions: Question[];
  answers: Record<string, string>;
  instructions: string | null;
};
type Result = {
  score: number | null;
  max: number;
  correct: number;
  total: number;
  needsMarking?: boolean;
};
const STORE = "dkpsStudent";
const LETTERS = ["A", "B", "C", "D"] as const;
const nowMs = () => Date.now();
const fmt = (s: string | null) =>
  s ? new Date(s).toLocaleString() : "";
function mmss(ms: number) {
  const t = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  const s = t % 60;
  return (
    (h ? h + ":" : "") +
    String(m).padStart(h ? 2 : 1, "0") +
    ":" +
    String(s).padStart(2, "0")
  );
}
function shuffled<T>(arr: T[], seed: string): T[] {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  const rnd = () => {
    h += 0x6d2b79f5;
    let t = h;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
function shuffledWithPassages<T extends { passage_text?: string | null }>(questions: T[], seed: string): T[] {
  const groups = new Map<string, T[]>();
  questions.forEach((question, index) => {
    const passage = String(question.passage_text ?? "").trim();
    const key = passage ? "passage:" + passage : "question:" + index;
    const group = groups.get(key) ?? [];
    group.push(question);
    groups.set(key, group);
  });
  return shuffled([...groups.values()], seed).flat();
}
function statusLabel(state: string, score: number | null) {
  switch (state) {
    case "open": return "Available";
    case "assessment_locked": return "Locked";
    case "in_progress": return "In Progress";
    case "submitted": return score === null ? "Awaiting marking" : "Submitted";
    case "upcoming": return "Upcoming";
    case "expired": return "Expired";
    default: return "Closed";
  }
}
export default function CbtPage() {
  return (
    <DialogProvider>
      <CbtPageInner />
    </DialogProvider>
  );
}
// Keep the original mobile exam layout on phones and touch-first devices.
const DESKTOP_EXAM_QUERY = "(min-width: 1024px) and (hover: hover) and (pointer: fine)";
function subscribeDesktopExam(notify: () => void) {
  const media = window.matchMedia(DESKTOP_EXAM_QUERY);
  media.addEventListener("change", notify);
  return () => media.removeEventListener("change", notify);
}
function desktopExamSnapshot() {
  return window.matchMedia(DESKTOP_EXAM_QUERY).matches;
}
function serverDesktopExamSnapshot() {
  return false;
}

function CbtPageInner() {
  const ask = useConfirm();
  const router = useRouter();
  const [loginId, setLoginId] = useState("");
  const [pin, setPin] = useState("");
  const [creds, setCreds] = useState<Credentials | null>(null);
  const [me, setMe] = useState<Student | null>(null);
  const [items, setItems] = useState<Item[]>([]);
  const [locked, setLocked] = useState(false);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [checking, setChecking] = useState(true);
  const [active, setActive] = useState<Active | null>(null);
  const [idx, setIdx] = useState(0);
  const desktopWorkspace = useSyncExternalStore(subscribeDesktopExam, desktopExamSnapshot, serverDesktopExamSnapshot);
  // Keep the current question number visible without scrolling the document.
  const workspaceNavigator = useRef<HTMLDivElement | null>(null);
  const workspaceAttempt = active?.attemptId;
  useEffect(() => {
    if (!workspaceAttempt || !desktopWorkspace) return;
    const grid = workspaceNavigator.current;
    const button = grid?.querySelector<HTMLButtonElement>('[aria-current="step"]');
    if (!grid || !button) return;
    const outer = grid.getBoundingClientRect();
    const inner = button.getBoundingClientRect();
    if (inner.left < outer.left) grid.scrollLeft += inner.left - outer.left - 4;
    if (inner.right > outer.right) grid.scrollLeft += inner.right - outer.right + 4;
    if (inner.top < outer.top) grid.scrollTop += inner.top - outer.top - 4;
    if (inner.bottom > outer.bottom) grid.scrollTop += inner.bottom - outer.bottom + 4;
  }, [workspaceAttempt, idx, desktopWorkspace]);

  const [left, setLeft] = useState(0);
  const [result, setResult] = useState<Result | null>(null);
  const entered = useRef(false);
  const sessionVersion = useRef(0);
  const studentId = useRef<string | null>(null);
  const current = useCallback((version: number, id: string) => {
    if (sessionVersion.current !== version || studentId.current !== id) return false;
    try { return JSON.parse(sessionStorage.getItem(STORE) || "null")?.loginId === id; }
    catch { return false; }
  }, []);
  const clearStudent = useCallback(() => {
    setCreds(null); setMe(null); setItems([]); setLocked(false);
    setActive(null); activeRef.current = null; setIdx(0); setLeft(0);
    setResult(null); setMsg(""); setBusy(false);
    saving.current = []; submitting.current = false; confirming.current = false; savedAnswers.current={};submitRetryAt.current=0;
  }, []);
  const submitting = useRef(false);
  const confirming = useRef(false);
  const saving = useRef<Promise<unknown>[]>([]);
  const savedAnswers=useRef<Record<string,string>>({});
  const submitRetryAt=useRef(0);
  const activeRef = useRef<Active | null>(null);
  activeRef.current = active;
  // Preload only nearby diagrams, never delay the exam timer or answer saves.
  const imageCache=useRef(new Map<string,HTMLImageElement>());
  const attemptForImages=active?.attemptId;
  const questionsForImages=active?.questions;
  useEffect(()=>{imageCache.current.clear();return()=>{imageCache.current.clear();};},[attemptForImages]);
  useEffect(()=>{
    if(!attemptForImages||!questionsForImages)return;
    const cache=imageCache.current;
    const urls=[...new Set(questionsForImages.slice(idx+1,idx+7).map(q=>q.image_url).filter((u):u is string=>!!u))].slice(0,3);
    let stopped=false;
    const timer=window.setTimeout(()=>{
      for(const url of urls){
        if(stopped||cache.has(url))continue;
        const img=new Image();
        img.decoding="async";img.fetchPriority="low";
        img.onerror=()=>{if(cache.get(url)===img)cache.delete(url);};
        cache.set(url,img);img.src=url;
      }
      while(cache.size>12){const oldest=cache.keys().next().value;if(oldest===undefined)break;cache.delete(oldest);}
    },250);
    return()=>{stopped=true;window.clearTimeout(timer);};
  },[attemptForImages,questionsForImages,idx]);

  const call = useCallback(
    async (
      c: Credentials,
      body: Record<string, unknown>
    ) => {
      const res = await fetch("/api/cbt", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        cache: "no-store",
        body: JSON.stringify({ ...c, ...body }),
      });
      const data = await res.json();
      if (!res.ok && data?.status !== "assessment_locked") {
        throw new Error("Server request failed");
      }
      return data;
    },
    []
  );
  const errText = (s: string) =>
    ({
      locked: "Too many wrong attempts. Please wait 15 minutes.",
      invalid: "Invalid Login ID or PIN.",
      already_submitted: "You have already submitted this one.",
      expired: "Your time for this one has ended.",
      not_open: "This is not open yet.",
      closed: "This has closed.",
      not_allowed: "You cannot open this.",
      assessment_locked: "This assessment is locked. Ask your teacher to unlock it.",
      test_locked:
        "Tests are locked. Enter the code from your teacher on the dashboard.",
    } as Record<string, string>)[s] ??
    "Something went wrong. Try again.";
  useEffect(() => {
    if (!entered.current) {
      if (sessionStorage.getItem("dkpsVia") !== "/cbt") {
        router.replace("/dashboard"); return;
      }
      sessionStorage.removeItem("dkpsVia");
      entered.current = true;
    }
    const version = ++sessionVersion.current;
    let cancelled = false;
    studentId.current = null;
    let saved: Credentials | null = null;
    try { saved = JSON.parse(sessionStorage.getItem(STORE) || "null"); } catch { /* invalid */ }
    const run = async () => {
      if (saved?.loginId && saved?.pin) {
        try {
          const d = await call(saved, { action: "list" });
          if (cancelled || sessionVersion.current !== version) return;
          if (d.status === "ok" && JSON.parse(sessionStorage.getItem(STORE) || "null")?.loginId === saved.loginId) {
            studentId.current = saved.loginId;
            clearStudent(); setCreds(saved); setMe(d.student);
            setItems(d.items); setLocked(!!d.locked); setChecking(false);
            return;
          }
          if (JSON.parse(sessionStorage.getItem(STORE) || "null")?.loginId === saved.loginId)
            sessionStorage.removeItem(STORE);
        } catch { if (cancelled || sessionVersion.current !== version) return; }
      }
      if (!cancelled && sessionVersion.current === version) router.replace("/dashboard");
    };
    void run();
    return () => { cancelled = true; sessionVersion.current++; };
  }, [call, router, clearStudent]);
  async function login(e: FormEvent) {
    e.preventDefault(); setMsg("");
    const c = { loginId: loginId.trim(), pin: pin.trim() };
    if (!c.loginId || !/^\d{4}$/.test(c.pin)) { setMsg("Enter your Login ID and 4-digit PIN."); return; }
    const version = ++sessionVersion.current;
    studentId.current = null; clearStudent(); setBusy(true);
    sessionStorage.removeItem(STORE);
    try {
      const d = await call(c, { action: "list" });
      if (sessionVersion.current !== version) return;
      if (d.status !== "ok") { setMsg(errText(d.status)); return; }
      sessionStorage.setItem(STORE, JSON.stringify(c));
      studentId.current = c.loginId;
      setCreds(c); setMe(d.student); setItems(d.items);
      setLocked(!!d.locked); setChecking(false);
    } catch { if (sessionVersion.current === version) setMsg("Could not reach the server."); }
    finally { if (sessionVersion.current === version) setBusy(false); }
  }
  function logout() {
    sessionVersion.current++;
    studentId.current = null;
    sessionStorage.removeItem(STORE);
    sessionStorage.removeItem("dkpsVia");
    clearStudent(); setChecking(true);
    router.replace("/dashboard");
  }
  const refresh = useCallback(async () => {
    if (!creds) return;
    const version = sessionVersion.current;
    try {
      const d = await call(creds, { action: "list" });
      if (!current(version, creds.loginId)) return;
      if (d.status === "ok") { setItems(d.items); setLocked(!!d.locked); }
    } catch { if (current(version, creds.loginId)) setMsg("Could not refresh assessments."); }
  }, [creds, call, current]);
  async function start(id: string) {
    if (!creds || busy) return;
    const version = sessionVersion.current;
    setMsg(""); setBusy(true); setResult(null);
    try {
      const d = await call(creds, { action: "start", assessmentId: id });
      if (!current(version, creds.loginId)) return;
      if (d.status !== "ok") { setMsg(errText(d.status)); await refresh(); return; }
      submitting.current = false; confirming.current = false; saving.current = []; savedAnswers.current={...(d.answers??{})}; submitRetryAt.current=0;
      const item=items.find(i=>i.id===id);
      setActive({
        title:item?`${item.subject} · ${assessmentKind(item)}`:"Assessment",
        maxScore:item?.maxScore??null,
        attemptId: d.attemptId,
        deadline: new Date(d.deadline).getTime(),
        offset: d.serverNow - nowMs(),
        questions: shuffledWithPassages<Question>(d.questions, d.attemptId),
        answers: d.answers ?? {}, instructions: d.instructions,
      });
      setIdx(0);
    } catch { if (current(version, creds.loginId)) setMsg("Could not reach the server."); }
    finally { if (current(version, creds.loginId)) setBusy(false); }
  }
  const submit = useCallback(async () => {
    if (!creds || !active || submitting.current) return;
    const version = sessionVersion.current;
    submitting.current = true; setBusy(true); setMsg("");
    try {
      await Promise.allSettled([...saving.current]);
      if (!current(version, creds.loginId)) return;
      const unsaved=active.questions.filter(q=>String(active.answers[q.id]??"")!==String(savedAnswers.current[q.id]??""));
      const withinGrace=nowMs()+active.offset<=active.deadline+15000;
      if(withinGrace&&unsaved.length){
        for(let i=0;i<unsaved.length;i+=6){
          const batch=unsaved.slice(i,i+6);
          const results=await Promise.allSettled(batch.map(async q=>{
            const chosen=String(active.answers[q.id]??"").slice(0,10000);
            const res=await call(creds,{action:"save",attemptId:active.attemptId,questionId:q.id,chosen});
            if(res.status!=="ok")throw Error(res.status);
            savedAnswers.current[q.id]=chosen;
          }));
          if(results.some(result=>result.status==="rejected"))throw Error("Some answers have not synced yet.");
        }
      }
      if (!current(version, creds.loginId)) return;
      const d = await call(creds, { action: "submit", attemptId: active.attemptId });
      if (!current(version, creds.loginId)) return;
      if (d.status === "ok") { setResult(d); setActive(null); void refresh(); }
      else { submitting.current = false; submitRetryAt.current=nowMs()+3000; setMsg(errText(d.status)); }
    } catch {
      if (current(version, creds.loginId)) {
        submitting.current = false; submitRetryAt.current=nowMs()+3000;
        setMsg("Submission not confirmed. Check your connection. The system will retry after time expires.");
      }
    } finally { if (current(version, creds.loginId)) setBusy(false); }
  }, [creds, active, call, refresh, current]);
  useEffect(() => {
    if (!active) return;
    const tick = () => {
      const remaining =
        active.deadline - (nowMs() + active.offset);
      setLeft(remaining);
      if (remaining <= 0 && nowMs()>=submitRetryAt.current) {
        void submit();
      }
    };
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [active, submit]);
  const choose = useCallback(
    (q: Question, letter: string) => {
      const attempt = activeRef.current;
      const version = sessionVersion.current;
      if (
        !creds ||
        !attempt ||
        submitting.current ||
        confirming.current
      ) return;
      const option = q[
        `option_${letter.toLowerCase()}` as keyof Question
      ];
      if (!option) return;
      setActive((previous) => {
        if (!previous || !current(version, creds.loginId)) return previous;
        return {
          ...previous,
          answers: {
            ...previous.answers,
            [q.id]: letter,
          },
        };
      });
      const pending = call(creds, {
        action: "save",
        attemptId: attempt.attemptId,
        questionId: q.id,
        chosen: letter,
      })
        .then((d) => {
          if (!current(version, creds.loginId)) return;
          if (d.status !== "ok") {
            setMsg(
              "Your answer could not be saved. Check your connection."
            );
          } else {
            savedAnswers.current[q.id]=letter;
            setMsg("");
          }
        })
        .catch(() => {
          if (!current(version, creds.loginId)) return;
          setMsg(
            "Answer not saved yet. Check your connection."
          );
        });
      saving.current.push(pending);
      void pending.finally(() => {
        saving.current = saving.current.filter(
          (p) => p !== pending
        );
      });
    },
    [creds, call, current]
  );
  const saveTypedAnswer = useCallback((q: Question, value: string) => {
    const attempt = activeRef.current;
    const version = sessionVersion.current;
    if (!creds || !attempt || submitting.current || confirming.current) return Promise.resolve();
    const pending = call(creds, {
      action: "save",
      attemptId: attempt.attemptId,
      questionId: q.id,
      chosen: value.slice(0, 10000),
    }).then(d => {
      if (!current(version, creds.loginId)) return;
      if (d.status !== "ok") setMsg("Your typed answer could not be saved. Check your connection.");
      else {savedAnswers.current[q.id]=value.slice(0,10000);setMsg("");}
    }).catch(() => {
      if (current(version, creds.loginId)) setMsg("Answer not saved yet. Check your connection.");
    });
    saving.current.push(pending);
    void pending.finally(() => { saving.current = saving.current.filter(p => p !== pending); });
    return pending;
  }, [creds, call, current]);
  const confirmSubmit = useCallback(async () => {
    if (
      !active ||
      busy ||
      submitting.current ||
      confirming.current
    ) return;
    confirming.current = true;
    try {
      const answered = active.questions.filter(
        (q) => String(active.answers[q.id] ?? "").trim()
      ).length;
      const unanswered =
        active.questions.length - answered;
      const message = unanswered > 0
        ? `You have ${unanswered} unanswered question(s). You cannot change your answers after submitting.`
        : "You have answered all questions. You cannot change your answers after submitting.";
      const confirmed = await ask({
        title: "Submit examination?",
        message,
        confirmText: "Submit",
      });
      if (confirmed) {
        await submit();
      }
    } finally {
      confirming.current = false;
    }
  }, [active, busy, ask, submit]);
  useEffect(() => {
    if (!active) return;
    const handleKey = (e: KeyboardEvent) => {
      if (
        e.altKey ||
        e.ctrlKey ||
        e.metaKey ||
        e.repeat ||
        busy ||
        submitting.current ||
        confirming.current
      ) return;
      const target = e.target as HTMLElement | null;
      if (
        target?.closest(
          'input, textarea, select, [contenteditable="true"], [role="dialog"], [aria-modal="true"]'
        )
      ) return;
      const key = e.key.toUpperCase();
      if (["A", "B", "C", "D"].includes(key)) {
        const q = active.questions[idx];
        if (!q) return;
        e.preventDefault();
        choose(q, key);
      } else if (key === "N") {
        e.preventDefault();
        setIdx((i) =>
          Math.min(i + 1, active.questions.length - 1)
        );
      } else if (key === "P") {
        e.preventDefault();
        setIdx((i) => Math.max(0, i - 1));
      } else if (key === "S") {
        e.preventDefault();
        void confirmSubmit();
      }
    };
    window.addEventListener("keydown", handleKey);
    return () => {
      window.removeEventListener("keydown", handleKey);
    };
  }, [active, idx, busy, choose, confirmSubmit]);
  const header = (
    <header className="cbt-top cbt-premium-header">
      <div className="cbt-header-inner">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/assets/kps-logo.png"
          alt="DKPS logo"
          className="cbt-brand-logo"
        />
        <div className="cbt-brand-text">
          <strong>DKPS Student Portal</strong>
          <small>Tests & Examinations</small>
        </div>
        {me && (
          <div className="cbt-student-info">
            <strong>{me.name}</strong>
            <small>{me.className}</small>
          </div>
        )}
      </div>
    </header>
  );
  if (!checking && creds && active) {
    const q = active.questions[idx];
    const total = active.questions.length;
    const answered = active.questions.filter(question => String(active.answers[question.id] ?? "").trim()).length;
    const progress = total > 0 ? (answered / total) * 100 : 0;
    const urgent = left <= 5 * 60 * 1000;
    if (!desktopWorkspace) {
      return (
        <div className="cbt cbt-premium">
          {header}
          <main className="cbt-exam-container">
            <div className="cbt-exam-heading">
              <div>
                <span className="cbt-eyebrow">
                  ONLINE EXAMINATION
                </span>
                <h1>{active.title}</h1>{active.maxScore!==null&&<p className="cbt-exam-mark">Maximum {active.maxScore} marks</p>}
              </div>
              <div
                className={`cbt-clock ${
                  urgent ? "cbt-clock-urgent" : ""
                }`}
                role="timer"
                aria-label={`Time remaining ${mmss(left)}`}
              >
                <small>TIME REMAINING</small>
                <strong>{mmss(left)}</strong>
              </div>
            </div>
            <section className="cbt-live-progress" aria-label="Assessment progress"><div><strong>{answered} / {total} answered</strong><small>{total-answered} remaining</small></div><div className="cbt-progress-track" role="progressbar" aria-valuenow={answered} aria-valuemin={0} aria-valuemax={total||1}><div className="cbt-progress-fill" style={{width:`${progress}%`}}/></div></section>
            {msg && (
              <div className="cbt-alert cbt-alert-error" role="alert">
                {msg}
              </div>
            )}
            <div className="cbt-exam-layout">
              <div className="cbt-exam-main">
                {active.instructions && (
                  <section className="cbt-instructions">
                    <h2>Examination Instructions</h2>
                    <p>{active.instructions}</p>
                  </section>
                )}
                {q ? (
                  <section className="cbt-question-card">
                    <div className="cbt-question-top">
                      <span className="cbt-question-tag">QUESTION {idx + 1} OF {total} · {q.marks ?? 1} MARK(S)</span>
                      <span className="cbt-question-hint">{(q.question_type ?? "obj") === "obj" ? "Select one answer" : q.question_type === "essay" ? "Write your response" : "Type your answer"}</span>
                    </div>
                    <QuestionSupportingContent content={q} showPassage={!!q.passage_text && (idx === 0 || active.questions[idx - 1]?.passage_text !== q.passage_text)}/>
                    <h2 className="cbt-question-text"><QuestionMath text={q.question}/></h2>
                    {(q.question_type ?? "obj") === "obj" ? (
                      <div className="cbt-options" role="group" aria-label={`Answers for question ${idx + 1}`}>
                        {LETTERS.map((letter) => {
                          const option = q[`option_${letter.toLowerCase()}` as keyof Question] as string | undefined;
                          if (!option) return null;
                          const selected = active.answers[q.id] === letter;
                          return <button type="button" key={letter} className={`cbt-answer-option ${selected ? "selected" : ""}`} aria-pressed={selected} disabled={busy} onClick={() => choose(q, letter)}>
                            <span className="cbt-answer-letter">{letter}</span>
                            <span className="cbt-answer-text"><QuestionMath text={option}/></span>
                            {selected && <span className="cbt-answer-check" aria-hidden="true">✓</span>}
                          </button>;
                        })}
                      </div>
                    ) : (
                      <div className="cbt-typed-answer">
                        <label>
                          <span>{q.question_type === "fill_blank" ? "Type the missing word or phrase" : q.question_type === "essay" ? "Your written response" : "Your answer"}</span>
                          {q.question_type === "fill_blank" ? (
                            <input type="text" maxLength={10000} value={active.answers[q.id] ?? ""} disabled={busy} onChange={e => setActive(prev => prev ? {...prev,answers:{...prev.answers,[q.id]:e.target.value}} : prev)} onBlur={e => void saveTypedAnswer(q,e.currentTarget.value)} placeholder="Type your answer here…" />
                          ) : (
                            <textarea rows={q.question_type === "essay" ? 8 : 3} maxLength={10000} value={active.answers[q.id] ?? ""} disabled={busy} onChange={e => setActive(prev => prev ? {...prev,answers:{...prev.answers,[q.id]:e.target.value}} : prev)} onBlur={e => void saveTypedAnswer(q,e.currentTarget.value)} placeholder={q.question_type === "essay" ? "Write your response here…" : "Type your answer here…"}/>
                          )}
                        </label>
                        <small>{q.question_type === "essay" ? "Your written response will be marked by your teacher." : "Your answer is saved when you leave this field."}</small>
                      </div>
                    )}
                    <div className="cbt-question-actions">
                      <button
                        type="button"
                        className="cbt-action-secondary"
                        disabled={idx === 0 || busy}
                        onClick={() =>
                          setIdx((i) => Math.max(0, i - 1))
                        }
                      >
                        ← Previous
                      </button>
                      {idx < total - 1 ? (
                        <button
                          type="button"
                          className="cbt-action-primary"
                          disabled={busy}
                          onClick={() =>
                            setIdx((i) =>
                              Math.min(total - 1, i + 1)
                            )
                          }
                        >
                          Next Question →
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="cbt-action-primary"
                          disabled={busy}
                          onClick={() => void confirmSubmit()}
                        >
                          Submit Examination
                        </button>
                      )}
                    </div>
                  </section>
                ) : (
                  <section className="cbt-question-card">
                    <h2>No questions available</h2>
                    <p>
                      No questions have been added yet.
                      Contact your teacher.
                    </p>
                    <button
                      className="cbt-action-primary"
                      disabled={busy}
                      onClick={() => void submit()}
                    >
                      Leave
                    </button>
                  </section>
                )}
              </div>
              <aside className="cbt-exam-sidebar">
                <section className="cbt-side-card">
                  <div className="cbt-side-heading">
                    <h2>Exam Progress</h2>
                    <strong>{answered}/{total}</strong>
                  </div>
                  <div
                    className="cbt-progress-track"
                    role="progressbar"
                    aria-valuenow={answered}
                    aria-valuemin={0}
                    aria-valuemax={total}
                    aria-label="Questions answered"
                  >
                    <div
                      className="cbt-progress-fill"
                      style={{ width: `${progress}%` }}
                    />
                  </div>
                  <p>
                    {answered} answered · {total - answered} remaining
                  </p>
                </section>
                <section className="cbt-side-card">
                  <h2>Question Navigator</h2>
                  <p>Jump to any question.</p>
                  <div className="cbt-question-grid">
                    {active.questions.map((question, i) => {
                      const done = !!String(active.answers[question.id] ?? "").trim();
                      const current = i === idx;
                      return (
                        <button
                          type="button"
                          key={question.id}
                          className={`cbt-question-number ${
                            done ? "answered" : ""
                          } ${current ? "current" : ""}`}
                          aria-label={`Question ${i + 1}${
                            done ? ", answered" : ", unanswered"
                          }${current ? ", current" : ""}`}
                          aria-current={current ? "step" : undefined}
                          disabled={busy}
                          onClick={() => setIdx(i)}
                        >
                          {i + 1}
                        </button>
                      );
                    })}
                  </div>
                  <div className="cbt-legend">
                    <span><i className="legend-done" /> Answered</span>
                    <span><i className="legend-current" /> Current</span>
                    <span><i className="legend-empty" /> Unanswered</span>
                  </div>
                </section>
                <section className="cbt-side-card cbt-shortcuts">
                  <h2>Keyboard Shortcuts</h2>
                  <div><span>Select answer</span><strong>A – D</strong></div>
                  <div><span>Next question</span><strong>N</strong></div>
                  <div><span>Previous question</span><strong>P</strong></div>
                  <div><span>Submit exam</span><strong>S</strong></div>
                </section>
                <button
                  type="button"
                  className="cbt-submit-side"
                  disabled={busy}
                  onClick={() => void confirmSubmit()}
                >
                  Submit Examination
                </button>
              </aside>
            </div>
          </main>
        </div>
      );
    }
    return (
      <div className="cbt cbt-premium cbt-exam-workspace-v2">
        {header}
        <main className="cbt-exam-container cbt-ws">
          <div className="cbt-ws-heading">
            <div className="cbt-ws-title">
              <span className="cbt-eyebrow">ONLINE EXAMINATION</span>
              <h1 title={active.title}>{active.title}</h1>
              {active.maxScore !== null && <p className="cbt-exam-mark">{active.maxScore} marks</p>}
            </div>
            <div className={"cbt-clock" + (urgent ? " cbt-clock-urgent" : "")} role="timer" aria-label={"Time remaining " + mmss(left)}>
              <small>TIME REMAINING</small><strong>{mmss(left)}</strong>
            </div>
          </div>
          <section className="cbt-ws-progress" aria-label="Assessment progress">
            <div><strong>{answered} / {total} answered</strong><span>{total - answered} remaining</span></div>
            <div className="cbt-progress-track" role="progressbar" aria-label="Questions answered" aria-valuenow={answered} aria-valuemin={0} aria-valuemax={total || 1}>
              <div className="cbt-progress-fill" style={{width: progress + "%"}} />
            </div>
          </section>
          {msg && <div className="cbt-alert cbt-alert-error cbt-ws-alert" role="alert">{msg}</div>}
          <div className="cbt-ws-layout">
            <section className="cbt-ws-question" aria-label="Current question">
              <div className="cbt-question-top">
                <span className="cbt-question-tag">{q ? "QUESTION " + (idx + 1) + " OF " + total + " · " + (q.marks ?? 1) + " MARK(S)" : "ASSESSMENT"}</span>
                {q && <span className="cbt-question-hint">{(q.question_type ?? "obj") === "obj" ? "Select one answer" : q.question_type === "essay" ? "Write your response" : "Type your answer"}</span>}
              </div>
              <div className="cbt-ws-scroll" key={q?.id ?? "empty"} tabIndex={0} role="region" aria-label={q ? "Question " + (idx + 1) + " content" : "Assessment content"}>
                {active.instructions && <details className="cbt-ws-instructions">
                  <summary>Examination instructions</summary>
                  <p>{active.instructions}</p>
                </details>}
                {q ? <>
                  <QuestionSupportingContent content={q} showPassage={!!q.passage_text && (idx === 0 || active.questions[idx - 1]?.passage_text !== q.passage_text)}/>
                  <h2 className="cbt-question-text"><QuestionMath text={q.question}/></h2>
                  {(q.question_type ?? "obj") === "obj" ? (
                    <div className="cbt-options" role="group" aria-label={"Answers for question " + (idx + 1)}>
                      {LETTERS.map(letter => {
                        const option = q[("option_" + letter.toLowerCase()) as keyof Question] as string | undefined;
                        if (!option) return null;
                        const selected = active.answers[q.id] === letter;
                        return <button type="button" key={letter} className={"cbt-answer-option" + (selected ? " selected" : "")} aria-pressed={selected} disabled={busy} onClick={() => choose(q, letter)}>
                          <span className="cbt-answer-letter">{letter}</span>
                          <span className="cbt-answer-text"><QuestionMath text={option}/></span>
                          {selected && <span className="cbt-answer-check" aria-hidden="true">✓</span>}
                        </button>;
                      })}
                    </div>
                  ) : (
                    <div className="cbt-typed-answer">
                      <label>
                        <span>{q.question_type === "fill_blank" ? "Type the missing word or phrase" : q.question_type === "essay" ? "Your written response" : "Your answer"}</span>
                        {q.question_type === "fill_blank" ? (
                          <input type="text" maxLength={10000} value={active.answers[q.id] ?? ""} disabled={busy} onChange={e => setActive(prev => prev ? {...prev,answers:{...prev.answers,[q.id]:e.target.value}} : prev)} onBlur={e => void saveTypedAnswer(q,e.currentTarget.value)} placeholder="Type your answer here…"/>
                        ) : (
                          <textarea rows={q.question_type === "essay" ? 8 : 3} maxLength={10000} value={active.answers[q.id] ?? ""} disabled={busy} onChange={e => setActive(prev => prev ? {...prev,answers:{...prev.answers,[q.id]:e.target.value}} : prev)} onBlur={e => void saveTypedAnswer(q,e.currentTarget.value)} placeholder={q.question_type === "essay" ? "Write your response here…" : "Type your answer here…"}/>
                        )}
                      </label>
                      <small>{q.question_type === "essay" ? "Your written response will be marked by your teacher." : "Your answer is saved when you leave this field."}</small>
                    </div>
                  )}
                </> : <><h2>No questions available</h2><p>No questions have been added yet. Contact your teacher.</p></>}
              </div>
            </section>
            <aside className="cbt-ws-navigator" aria-label="Question navigator">
              <div className="cbt-ws-nav-head"><h2>Question navigator</h2><span>{q ? idx + 1 : 0} / {total}</span></div>
              <div className="cbt-question-grid cbt-ws-grid" ref={workspaceNavigator} role="group" aria-label="Jump to a question">
                {active.questions.map((question, i) => {
                  const done = !!String(active.answers[question.id] ?? "").trim();
                  const isCurrent = i === idx;
                  return <button type="button" key={question.id} className={"cbt-question-number" + (done ? " answered" : "") + (isCurrent ? " current" : "")} aria-label={"Question " + (i + 1) + (done ? ", answered" : ", unanswered") + (isCurrent ? ", current" : "")} aria-current={isCurrent ? "step" : undefined} disabled={busy} onClick={() => setIdx(i)}>{i + 1}</button>;
                })}
              </div>
              <div className="cbt-legend"><span><i className="legend-done"/> Answered</span><span><i className="legend-current"/> Current</span><span><i className="legend-empty"/> Unanswered</span></div>
              <div className="cbt-ws-shortcuts"><strong>Keyboard shortcuts</strong><span>A–D: answer · P: previous · N: next · S: submit</span></div>
            </aside>
          </div>
          <div className="cbt-ws-actions" aria-label="Examination controls">
            {q ? <>
              <button type="button" className="cbt-action-secondary" disabled={idx === 0 || busy} onClick={() => setIdx(i => Math.max(0, i - 1))}>← Previous</button>
              <button type="button" className="cbt-action-primary" disabled={idx >= total - 1 || busy} onClick={() => setIdx(i => Math.min(total - 1, i + 1))}>Next →</button>
              <button type="button" className="cbt-submit-side" disabled={busy} onClick={() => void confirmSubmit()}>{busy ? "Please wait…" : "Submit"}<span className="cbt-ws-submit-extra"> examination</span></button>
            </> : <button type="button" className="cbt-action-primary cbt-ws-leave" disabled={busy} onClick={() => void submit()}>Leave</button>}
          </div>
        </main>
      </div>
    );
  }
  if (!creds && checking) {
    return (
      <div className="cbt cbt-premium">
        {header}
        <main className="cbt-page-container">
          <div className="cbt-premium-card">
            Loading assessments…
          </div>
        </main>
      </div>
    );
  }
  if (!creds) {
    return (
      <div className="cbt cbt-premium">
        {header}
        <main className="cbt-page-container cbt-login-layout">
          <form className="cbt-premium-card cbt-login-card" onSubmit={login}>
            <span className="cbt-eyebrow">STUDENT ACCESS</span>
            <h1>Student Login</h1>
            <p>Enter your Student Login ID and 4-digit PIN.</p>
            <label htmlFor="cbt-login-id">Login ID</label>
            <input
              id="cbt-login-id"
              value={loginId}
              onChange={(e) =>
                setLoginId(e.target.value.toUpperCase())
              }
              autoComplete="off"
              autoCapitalize="characters"
              required
            />
            <label htmlFor="cbt-login-pin">4-digit PIN</label>
            <input
              id="cbt-login-pin"
              type="password"
              inputMode="numeric"
              maxLength={4}
              value={pin}
              onChange={(e) => setPin(e.target.value)}
              autoComplete="new-password"
              required
            />
            {msg && (
              <div className="cbt-alert cbt-alert-error" role="alert">
                {msg}
              </div>
            )}
            <button
              type="submit"
              className="cbt-action-primary"
              disabled={busy}
            >
              {busy ? "Checking…" : "Login"}
            </button>
            <Link href="/dashboard" className="cbt-back-link">
              ← Back to dashboard
            </Link>
          </form>
        </main>
      </div>
    );
  }
  const availableCount = items.filter(
    (it) => it.state === "open"
  ).length;
  const progressCount = items.filter(
    (it) => it.state === "in_progress"
  ).length;
  const completedCount = items.filter(
    (it) => it.state === "submitted"
  ).length;
  return (
    <div className="cbt cbt-premium">
      {header}
      <main className="cbt-page-container">
        <section className="cbt-hero">
          <span className="cbt-eyebrow">
            ONLINE ASSESSMENT CENTRE
          </span>
          <h1>Tests & Examinations</h1>
          <p>
            Access your scheduled assessments,
            monitor progress and complete your tests.
          </p>
        </section>
        <section className="cbt-summary">
          <div className="cbt-summary-card">
            <strong>{availableCount}</strong>
            <span>Available</span>
          </div>
          <div className="cbt-summary-card">
            <strong>{progressCount}</strong>
            <span>In Progress</span>
          </div>
          <div className="cbt-summary-card">
            <strong>{completedCount}</strong>
            <span>Completed</span>
          </div>
        </section>
        {result && (
          <div className="cbt-alert cbt-alert-success" role="status">
            <strong>Examination Submitted</strong>
            <p>
              {result.needsMarking
                ? "Your written responses have been received. Your teacher must mark them before your final score is available."
                : "Your answers have been received. Your teacher will give you your result."}
            </p>
          </div>
        )}
        {msg && (
          <div className="cbt-alert cbt-alert-error" role="alert">
            {msg}
          </div>
        )}
        {locked && (
          <div className="cbt-alert cbt-alert-warning">
            <strong>Assessments Locked</strong>
            <p>
              Return to the dashboard and enter
              the access code from your teacher.
            </p>
          </div>
        )}
        <h2 className="cbt-section-title">
          Your Assessments
        </h2>
        {!locked && items.length === 0 && (
          <div className="cbt-premium-card cbt-empty">
            Nothing is available for your class right now.
          </div>
        )}
        <section className="cbt-assessment-grid">
          {items.map((it) => (
            <article className="cbt-assessment-card" key={it.id}>
              <div className="cbt-assessment-top">
                <span
                  className={`cbt-status cbt-status-${it.state}`}
                >
                  {statusLabel(it.state, it.score)}
                </span>
                <span className="cbt-kind">
                  {assessmentKind(it)}
                </span>
              </div>
              <h3>{it.subject}</h3>
              <div className="cbt-assessment-meta">
                {it.duration && (
                  <span>◷ {it.duration} minutes</span>
                )}
                <span>◈ {it.maxScore} marks</span>
              </div>
              {it.end && (
                <p className="cbt-assessment-date">
                  Closes: {fmt(it.end)}
                </p>
              )}
              {it.state === "upcoming" && (
                <p className="cbt-assessment-date">
                  Opens: {fmt(it.start)}
                </p>
              )}
              {it.state === "submitted" && (
                <p className="cbt-completed-note">
                  ✓ Answers submitted successfully
                </p>
              )}
              {it.state === "assessment_locked" && (
                <div className="cbt-locked-note">
                  <span>Waiting for your teacher to unlock this assessment.</span>
                  <button type="button" className="cbt-action-secondary" disabled={busy} onClick={() => void refresh()}>Refresh access</button>
                </div>
              )}
              {it.state === "open" && (
                <button
                  className="cbt-action-primary"
                  disabled={busy}
                  onClick={() => void start(it.id)}
                >
                  Start {assessmentKind(it)}
                </button>
              )}
              {it.state === "in_progress" && (
                <button
                  className="cbt-action-resume"
                  disabled={busy}
                  onClick={() => void start(it.id)}
                >
                  Resume Assessment
                </button>
              )}
            </article>
          ))}
        </section>
        <div className="cbt-footer-actions">
          <Link
            href="/dashboard"
            className="cbt-action-secondary"
          >
            ← Back to Dashboard
          </Link>
          <button
            className="cbt-logout"
              onClick={logout}
          >
            Log out
          </button>
        </div>
      </main>
    </div>
  );
}
