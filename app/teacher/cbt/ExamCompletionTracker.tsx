"use client";

import ContentDialog from "@/lib/ContentDialog";
import TeacherProgressCard from "../TeacherProgressCard";
import { useEffect, useMemo, useRef, useState } from "react";
import { assessmentLabel, termLabel, type Assessment, type Option, type Term } from "./AssessmentLanding";

type Entry = {
  studentId: string;
  student: string;
  status: string;
  assessmentId: string;
  classId: string;
  subjectId: string;
  exam: string;
};
type Rows = { studentId: string; student: string; status: string }[];
type TrackerContext = {
  assessments: Assessment[];
  classes: Option[];
  subjects: Option[];
  termId: string;
  termName?: string;
  load: (id: string) => Promise<Rows>;
};
type ExamSummary={required:number;completed:number;pendingStudents:number;noActiveTerm?:boolean};
type Props = {
  homeSummary?: ExamSummary|null;
  homeLoading?: boolean;
  homeError?: string;
  onSummaryRefresh?:()=>void;
  variant?: "admin" | "teacher";
  assessments?: Assessment[];
  classes?: Option[];
  subjects?: Option[];
  termId?: string;
  load?: (id: string) => Promise<Rows>;
  onOpen?: (id: string, results?: boolean) => void;
  loadContext?: () => Promise<TrackerContext>;
};

const completed = (row: Entry) => row.status === "Completed" || row.status === "Awaiting marking";
const csvCell = (value: string) => '"' + (/^[=+@\-\t\r]/.test(value) ? "'" : "") + value.replace(/"/g, '""') + '"';

export default function ExamCompletionTracker({
  variant = "admin",
  homeSummary,homeLoading,homeError,onSummaryRefresh,
  assessments = [],
  classes = [],
  subjects = [],
  termId = "",
  load,
  onOpen,
  loadContext,
}: Props) {
  const [open, setOpen] = useState(false);
  const [context, setContext] = useState<TrackerContext | null>(null);
  const [contextLoading, setContextLoading] = useState(false);
  const [contextError, setContextError] = useState("");
  const [mode, setMode] = useState<"student" | "exam">("student");
  const [classId, setClassId] = useState("");
  const [subjectId, setSubjectId] = useState("");
  const [status, setStatus] = useState("pending");
  const [kind,setKind]=useState<"exam"|"test1"|"all">("exam");
  const [query, setQuery] = useState("");
  const [data, setData] = useState<Entry[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [refresh, setRefresh] = useState(0);
  const [updated, setUpdated] = useState("");
  const loadRef = useRef(load);
  const contextLoadRef = useRef(loadContext);
  loadRef.current = context?.load ?? load;
  contextLoadRef.current = loadContext;

  const currentAssessments = context?.assessments ?? assessments;
  const currentClasses = context?.classes ?? classes;
  const currentSubjects = context?.subjects ?? subjects;
  const currentTermId = context?.termId ?? termId;
  const currentTermName = context?.termName ?? (variant === "admin" ? "Selected academic term" : "Current academic term");

  const targets = useMemo(
    () => currentAssessments.filter((a) =>
      a.is_published &&
      a.term_id === currentTermId &&
      (kind==="all"||(kind==="exam"?(a.kind==="exam"||a.kind==="combined"):a.kind==="test1")) &&
      (!classId || a.class_id === classId) &&
      (!subjectId || a.subject_id === subjectId)
    ),
    [currentAssessments, currentTermId, classId, subjectId,kind],
  );
  const targetKey = targets.map((a) => a.id).sort().join(",");

  async function reloadContext() {
    if(!contextLoadRef.current){setRefresh(v=>v+1);return;}
    setContextLoading(true);setContextError("");
    try{setContext(await contextLoadRef.current());setRefresh(v=>v+1);}
    catch(reason){setContextError(reason instanceof Error?reason.message:"Could not refresh assessments.");}
    finally{setContextLoading(false);}
  }
  async function openTracker() {
    setOpen(true);setError("");await reloadContext();
  }

  useEffect(() => {
    if (!open || contextLoading || contextError || !currentTermId) return;
    let cancelled = false;
    const run = async () => {
      const loadRows = loadRef.current;
      if (!loadRows) {
        setError("Completion data is not available. Close and reopen the tracker.");
        return;
      }
      setLoading(true);
      setError("");
      try {
        const all: Entry[] = [];
        for (let i = 0; i < targets.length; i += 4) {
          if (cancelled) return;
          const batch = await Promise.all(targets.slice(i, i + 4).map(async (assessment) => {
            const rows = await loadRows(assessment.id);
            return rows.map((row) => ({
              ...row,
              assessmentId: assessment.id,
              classId: assessment.class_id,
              subjectId: assessment.subject_id,
              exam: assessmentLabel(assessment),
            }));
          }));
          all.push(...batch.flat());
        }
        if (!cancelled) {
          setData(all);
          setUpdated(new Date().toLocaleTimeString());
        }
      } catch (reason) {
        if (!cancelled) {
          setData([]);
          setUpdated("");
          setError(reason instanceof Error ? reason.message : "Unable to load completion data.");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    setData([]);
    setUpdated("");
    void run();
    return () => { cancelled = true; };
    // The current callback is kept in a ref; targetKey is the stable request identity.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, currentTermId, targetKey, refresh, contextLoading, contextError]);

  useEffect(() => {
    if (!open || !currentTermId || loading || contextLoading || contextError) return;
    const timer = window.setTimeout(() => void reloadContext(), 60000);
    return () => window.clearTimeout(timer);
  }, [open, currentTermId, loading, contextLoading, contextError, refresh]);

  const name = (list: Option[], id: string) => list.find((item) => item.id === id)?.name ?? "Unknown";
  const filtered = data.filter((row) => {
    const statusMatch =
      status === "all" ||
      (status === "pending" ? !completed(row) : status === "submitted" ? completed(row) : row.status === status);
    const queryMatch = !query.trim() ||
      [row.student, name(currentClasses, row.classId), name(currentSubjects, row.subjectId), row.exam]
        .join(" ").toLowerCase().includes(query.trim().toLowerCase());
    return statusMatch && queryMatch;
  });

  const groups = new Map<string, Entry[]>();
  for (const row of filtered) {
    const key = mode === "student" ? row.studentId : row.assessmentId;
    const list = groups.get(key) ?? [];
    list.push(row);
    groups.set(key, list);
  }

  const submitted = data.filter(completed).length;
  const pending = data.length - submitted;
  const pendingStudents = new Set(data.filter((row) => !completed(row)).map((row) => row.studentId)).size;
  const percentage = data.length ? Math.round((submitted / data.length) * 100) : 0;

  function download() {
    const lines = [
      ["Student", "Class", "Subject", "Assessment", "Status"],
      ...filtered.map((row) => [
        row.student,
        name(currentClasses, row.classId),
        name(currentSubjects, row.subjectId),
        row.exam,
        row.status,
      ]),
    ];
    const url = URL.createObjectURL(new Blob(
      ["\uFEFF" + lines.map((line) => line.map(csvCell).join(",")).join("\r\n")],
      { type: "text/csv;charset=utf-8" },
    ));
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "dkps-exam-completion.csv";
    anchor.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return (
    <>
      {variant==="teacher"&&homeSummary!==undefined?<TeacherProgressCard title="Exam Completion Tracker" description="Published examinations · assigned classes and subjects" completed={homeSummary?.completed} required={homeSummary?.required} loading={homeLoading} error={homeError} detail={homeSummary&&homeSummary.required>0?`${homeSummary.pendingStudents} students with pending exams`:undefined} empty={homeSummary?.noActiveTerm?"No active academic term.":"No published examinations to track."} onOpen={()=>void openTracker()} onRetry={onSummaryRefresh}/>:(
      <section className={`dk-exam-card ${variant === "teacher" ? "is-teacher" : "is-admin"}`}>
        <div className="dk-exam-card-heading">
          <span className="dk-exam-card-icon" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <rect x="5" y="3" width="14" height="18" rx="2" />
              <path d="M9 7h6M9 11h6M9 15h3M16 15l1.5 1.5L20 13" />
            </svg>
          </span>
          <div className="dk-exam-card-copy">
            <span className="dk-exam-card-eyebrow">{variant === "teacher" ? "STUDENT EXAM MONITORING" : "SCHOOL-WIDE CBT MONITORING"}</span>
            <h2>Exam Completion Tracker</h2>
            <p>{variant === "teacher"
              ? "See which of your students have started, submitted or still have examinations pending."
              : "Monitor examination attempts and outstanding students across the school."}</p>
          </div>
          <span className="dk-exam-card-accent" aria-hidden="true">CBT</span>
        </div>
        <div className="dk-exam-card-footer">
          <span>Not started · In progress · Submitted · Awaiting marking</span>
          <button type="button" onClick={() => void openTracker()}>
            View completion details
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12h14m-6-6 6 6-6 6" /></svg>
          </button>
        </div>
      </se)}
ction>

      {open && <ContentDialog title="Exam Completion Tracker" description={currentTermName} wide onClose={()=>{setOpen(false);onSummaryRefresh?.();}} footer={<><span className="dk-exam-updated">{updated ? `Updated ${updated}` : "Refreshes every minute while open."}</span><button className="dk-btn cancel" type="button" disabled={loading||contextLoading} onClick={()=>void reloadContext()}>Refresh</button><button className="dk-btn cancel" type="button" onClick={()=>{setOpen(false);onSummaryRefresh?.();}}>Close</button><button className="dk-btn go" type="button" disabled={loading||contextLoading||!!contextError||!filtered.length} onClick={download}>Export CSV</button></>}>
            <div className="dk-exam-modal-body">
              {contextLoading ? (
                <p className="dk-exam-state" role="status">Preparing your assigned examinations…</p>
              ) : contextError ? (
                <div className="dk-exam-error" role="alert">
                  <p>{contextError}</p>
                  <button type="button" onClick={() => { setContext(null); setContextError(""); void openTracker(); }}>Try again</button>
                </div>
              ) : !currentTermId ? (
                <p className="dk-exam-state">There is no active academic term to track.</p>
              ) : (
                <>
                  <div className="dk-exam-filter-grid">
                    <label>Assessment type<select value={kind} onChange={e=>setKind(e.target.value as typeof kind)}><option value="exam">Examinations</option><option value="test1">CA tests</option><option value="all">All assessments</option></select></label>
                    <label>Class
                      <select value={classId} onChange={(event) => setClassId(event.target.value)}>
                        <option value="">All classes</option>
                        {currentClasses.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
                      </select>
                    </label>
                    <label>Subject
                      <select value={subjectId} onChange={(event) => setSubjectId(event.target.value)}>
                        <option value="">All subjects</option>
                        {currentSubjects.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
                      </select>
                    </label>
                  </div>

                  {loading ? (
                    <p className="dk-exam-state" role="status">Loading examination completion records…</p>
                  ) : error ? (
                    <div className="dk-exam-error" role="alert">
                      <p>{error}</p>
                      <button type="button" onClick={() => setRefresh((value) => value + 1)}>Retry</button>
                    </div>
                  ) : (
                    <>
                      <div className="dk-exam-stats">
                        <div><span>Expected</span><strong>{data.length}</strong></div>
                        <div><span>Submitted</span><strong className="is-done">{submitted}</strong></div>
                        <div><span>Pending</span><strong className="is-pending">{pending}</strong></div>
                      </div>
                      <div className="dk-exam-progress">
                        <div><strong>{percentage}%</strong><span>completion</span><span className="dk-exam-pending-people">{pendingStudents} students with pending {kind==="exam"?"exams":kind==="test1"?"CA tests":"assessments"}</span></div>
                        <div className="dk-exam-progress-track"><span style={{ width: `${percentage}%` }} /></div>
                      </div>

                      <div className="dk-exam-list-tools">
                        <div className="dk-exam-mode" role="group" aria-label="Group completion by">
                          <button type="button" aria-pressed={mode === "student"} onClick={() => setMode("student")}>By student</button>
                          <button type="button" aria-pressed={mode === "exam"} onClick={() => setMode("exam")}>By examination</button>
                        </div>
                        <label>Status
                          <select value={status} onChange={(event) => setStatus(event.target.value)}>
                            {[
                              ["pending", "Pending assessments"],
                              ["all", "All statuses"],
                              ["submitted", "Submitted"],
                              ["Not started", "Not started"],
                              ["In progress", "In progress"],
                              ["Overdue", "Overdue"],
                              ["Locked", "Locked"],
                              ["Closed", "Closed"],
                              ["Upcoming", "Upcoming"],
                              ["Awaiting marking", "Awaiting marking"],
                              ["Completed", "Completed"],
                            ].map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                          </select>
                        </label>
                        <label className="dk-exam-search">Search
                          <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Student, subject or class" />
                        </label>
                      </div>

                      <div className="dk-exam-list-heading">
                        <strong>{filtered.length} matching records</strong>
                        <span>{targets.length} published assessments</span>
                      </div>
                      <div className="dk-exam-record-list">
                        {!groups.size && <p className="dk-exam-state">No matching examination records.</p>}
                        {Array.from(groups).map(([id, rows]) => (
                          <details key={id} className="dk-exam-record">
                            <summary>
                              <span>
                                <strong>{mode === "student" ? rows[0].student : `${name(currentSubjects, rows[0].subjectId)} · ${rows[0].exam}`}</strong>
                                <small>{name(currentClasses, rows[0].classId)} · {rows.length} record(s)</small>
                              </span>
                              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
                            </summary>
                            <div className="dk-exam-record-details">
                              {rows.map((row) => (
                                <div className="dk-exam-record-row" key={row.studentId + ":" + row.assessmentId}>
                                  <span>{mode === "student" ? `${name(currentSubjects, row.subjectId)} · ${row.exam}` : row.student}</span>
                                  <strong className={completed(row) ? "is-done" : "is-pending"}>{row.status}</strong>
                                </div>
                              ))}
                              {mode === "exam" && onOpen && (
                                <button type="button" className="dk-exam-results" onClick={() => {setOpen(false);onOpen(id, true);}}>View results</button>
                              )}
                            </div>
                          </details>
                        ))}
                      </div>
                    </>
                  )}
                </>
              )}
            </div>

      </ContentDialog>}
    </>
  );
}

export function TeacherHomeExamCompletionTracker({enabled=true,refreshKey=0}:{enabled?:boolean;refreshKey?:number}) {
  const [summary,setSummary]=useState<ExamSummary|null>(null);
  const [summaryLoading,setSummaryLoading]=useState(true);
  const [summaryError,setSummaryError]=useState("");
  const [summaryRefresh,setSummaryRefresh]=useState(0);
  useEffect(()=>{
    if(!enabled)return;
    const controller=new AbortController();setSummaryLoading(true);setSummaryError("");
    fetch("/api/teacher/exam-summary",{cache:"no-store",credentials:"same-origin",signal:controller.signal}).then(async res=>{const d=await res.json();if(!res.ok)throw Error(d.error??"Could not load exam progress.");if(!controller.signal.aborted)setSummary(d);}).catch(e=>{if(!controller.signal.aborted){setSummary(null);setSummaryError(e instanceof Error?e.message:"Could not load exam progress.");}}).finally(()=>{if(!controller.signal.aborted)setSummaryLoading(false);});
    return()=>controller.abort();
  },[enabled,summaryRefresh,refreshKey]);
  const loadContext = async (): Promise<TrackerContext> => {
    const response = await fetch("/api/teacher/cbt", {
      credentials: "same-origin",
      cache: "no-store",
    });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(body.error || "Could not load your assigned examinations.");

    const terms = (body.terms ?? []) as (Term & { id?: string; is_active?: boolean })[];
    const activeTerm = terms.find((term) => term.is_active === true);
    const currentTermId = activeTerm?.id ? String(activeTerm.id) : "";

    return {
      assessments: (body.assessments ?? []) as Assessment[],
      classes: (body.classes ?? []) as Option[],
      subjects: (body.subjects ?? []) as Option[],
      termId: currentTermId,
      termName: activeTerm ? termLabel(activeTerm) : "No active academic term",
      load: async (assessmentId: string) => {
        const result = await fetch("/api/teacher/cbt", {
          method: "POST",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "completion", assessmentId }),
        });
        const data = await result.json().catch(() => ({}));
        if (!result.ok) throw new Error(data.error || "Could not load completion records.");
        return (data.rows ?? []) as Rows;
      },
    };
  };

  return <ExamCompletionTracker variant="teacher" loadContext={loadContext} homeSummary={summary} homeLoading={!enabled||summaryLoading} homeError={summaryError} onSummaryRefresh={()=>setSummaryRefresh(n=>n+1)} />;
}
