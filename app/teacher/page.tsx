"use client";

import "./teacher-profile-avatar.css";

import "./teacher-desktop-profile-menu.css";

import "./teacher-header-notifications.css";

import { FormEvent, useEffect, useRef, useState } from "react";

import "./teacher.css";

import "./teacher-continue.css";

import ContinueWorking from "./ContinueWorking";

import TeacherAvatar from "./TeacherAvatar";

import ContentDialog from "@/lib/ContentDialog";

import AcademicTermIndicator from "./AcademicTermIndicator";

import "./teacher-academic-term.css";

import "./teacher-quick-actions.css";
import "./teacher-groups.css";

import "./teacher-dashboard-overview.css";

import { fetchTeacherMe, announceTeacherAuth } from "./teacher-client";
import { TeacherHomeExamCompletionTracker } from "./cbt/ExamCompletionTracker";

import ClassCompletionTracker, {

  type CompletionItem,

} from "./ClassCompletionTracker";

import "./teacher-completion.css";

import "./cbt/exam-completion.css";

type Subject = { id: string; name: string };

type ClassCard = {

  id: string;

  name: string;

  isClassTeacher: boolean;

  studentCount: number;

  subjects: Subject[];

};

type Me = { teacher: { name: string; email: string }; classes: ClassCard[] };

type DashboardStats = { pendingTasks: number | null; missingScores: number | null; drafts?: number; unmarked?: number; noActiveTerm?: boolean; completion?: CompletionItem[] };

type Student = { id: string; login_id: string; name: string };

type Note = { id: string; assignmentId: string; student: string; className: string; subject: string; title: string; submittedAt: string; read: boolean };

const NETWORK = "Could not reach the server. Check your internet and try again.";

export default function TeacherPage() {

  const [checking, setChecking] = useState(true);

  const [me, setMe] = useState<Me | null>(null);

  const [msg, setMsg] = useState("");

  const [busy, setBusy] = useState(false);

  const [email, setEmail] = useState("");

  const [password, setPassword] = useState("");

  const [showPw, setShowPw] = useState(false);

  const [openClass, setOpenClass] = useState<ClassCard | null>(null);

  const [students, setStudents] = useState<Student[]>([]);

  const [loadingStudents, setLoadingStudents] = useState(false);

  const [q, setQ] = useState("");

  const [notes, setNotes] = useState<Note[]>([]);

  const [dashboardStats, setDashboardStats] = useState<DashboardStats | null>(null);

  const [statsError, setStatsError] = useState(false);

  async function loadMe(): Promise<boolean> {
    try {
      const result = await fetchTeacherMe();
      const d = result.data;
      if (result.ok && d.teacher && Array.isArray(d.classes)) {
        setDashboardStats(null);
        setStatsError(false);
        setMe(d as Me);
        announceTeacherAuth(d.teacher.email ?? null);
        return true;
      }
      setDashboardStats(null);
      setStatsError(false);
      setMe(null);
      announceTeacherAuth(null);
      if (result.status !== 401) setMsg(d.error || "Something went wrong.");
    } catch {
      announceTeacherAuth(null);
      setMsg(NETWORK);
    }
    return false;
  }

  useEffect(() => {

    (async () => {

      await loadMe();

      setChecking(false);

    })();

  }, []);

  // New submissions for this teacher (loaded once they are signed in)

  useEffect(() => {

    if (!me) return;

    const controller = new AbortController();

    fetch("/api/teacher/notifications", { signal: controller.signal, cache: "no-store" })

      .then(async (res) => {

        if (!res.ok) return null;

        return (await res.json()) as { items?: Note[] };

      })

      .then((data) => {

        if (!controller.signal.aborted && data) setNotes(data.items ?? []);

      })

      .catch(() => {});

    return () => controller.abort();

  }, [me]);

  useEffect(() => {

    if (!me) return;

    const controller = new AbortController();

    fetch("/api/teacher/dashboard-stats", { credentials: "same-origin", cache: "no-store", signal: controller.signal })

      .then(async (res) => {

        if (!res.ok) throw new Error("Stats request failed");

        return res.json() as Promise<DashboardStats>;

      })

      .then((data) => { if (!controller.signal.aborted) setDashboardStats(data); })

      .catch(() => { if (!controller.signal.aborted) setStatsError(true); });

    return () => controller.abort();

  }, [me]);

  function readNote(id: string) {

    setNotes((p) => p.map((n) => (n.id === id ? { ...n, read: true } : n)));

    fetch("/api/teacher/notifications", {

      method: "POST", keepalive: true,

      headers: { "Content-Type": "application/json" },

      body: JSON.stringify({ action: "read", id }),

    }).catch(() => {});

  }

  async function readAllNotes() {

    setNotes((p) => p.map((n) => ({ ...n, read: true })));

    await fetch("/api/teacher/notifications", {

      method: "POST",

      headers: { "Content-Type": "application/json" },

      body: JSON.stringify({ action: "readAll" }),

    }).catch(() => {});

  }

  const [showAll, setShowAll] = useState(false);

  const [notificationTab, setNotificationTab] = useState<"all" | "unread" | "read">("unread");

  const [showScoreOptions, setShowScoreOptions] = useState(false);

  const [showReviewOptions, setShowReviewOptions] = useState(false);

  const [profileMenuOpen, setProfileMenuOpen] = useState(false);

  const profileMenuRef = useRef<HTMLDivElement>(null);

  const [notificationMenuOpen, setNotificationMenuOpen] = useState(false);

  const notificationMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {

    if (!profileMenuOpen) return;

    const closeOutside = (event: PointerEvent) => {

      if (!profileMenuRef.current?.contains(event.target as Node)) {

        setProfileMenuOpen(false);

      }

    };

    const closeOnEscape = (event: KeyboardEvent) => {

      if (event.key === "Escape") setProfileMenuOpen(false);

    };

    document.addEventListener("pointerdown", closeOutside);

    document.addEventListener("keydown", closeOnEscape);

    return () => {

      document.removeEventListener("pointerdown", closeOutside);

      document.removeEventListener("keydown", closeOnEscape);

    };

  }, [profileMenuOpen]);

  useEffect(() => {

    if (!notificationMenuOpen) return;

    const closeOutside = (event: PointerEvent) => {

      if (!notificationMenuRef.current?.contains(event.target as Node)) setNotificationMenuOpen(false);

    };

    const closeOnEscape = (event: KeyboardEvent) => {

      if (event.key === "Escape") setNotificationMenuOpen(false);

    };

    document.addEventListener("pointerdown", closeOutside);

    document.addEventListener("keydown", closeOnEscape);

    return () => {

      document.removeEventListener("pointerdown", closeOutside);

      document.removeEventListener("keydown", closeOnEscape);

    };

  }, [notificationMenuOpen]);

  const totalStudents = me?.classes.reduce((total, c) => total + c.studentCount, 0) ?? 0;

  const unreadNotes = notes.filter((n) => !n.read);

  const unread = unreadNotes.length;

  const filteredNotes = notes.filter((n) =>

    notificationTab === "all" ? true : notificationTab === "unread" ? !n.read : n.read

  );

  const notificationTabs = (

    <div className="tch-notification-tabs" role="group" aria-label="Filter notifications">

      {(["all", "unread", "read"] as const).map((tab) => (

        <button key={tab} type="button" aria-pressed={notificationTab === tab}

          className={notificationTab === tab ? "active" : ""}

          onClick={() => setNotificationTab(tab)}>

          {tab === "all" ? `All (${notes.length})` : tab === "unread" ? `Unread (${unread})` : `Read (${notes.length - unread})`}

        </button>

      ))}

    </div>

  );

  const emptyNotificationMessage = notificationTab === "unread"

    ? "You are all caught up. Nothing new is waiting."

    : notificationTab === "read" ? "No read notifications yet." : "No notifications yet.";

  useEffect(() => {

    if (!showAll) return;

    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setShowAll(false); };

    window.addEventListener("keydown", onKey);

    return () => window.removeEventListener("keydown", onKey);

  }, [showAll]);

  const noteRow = (n: Note) => (

    <a

      key={n.id}

      href={`/teacher/assignments?open=${n.assignmentId}`}

      onClick={() => readNote(n.id)}

      style={{

        display: "block", marginTop: 8, padding: "10px 12px", borderRadius: 10, textDecoration: "none",

        color: "inherit", border: "1px solid #dfe4ea", background: n.read ? "#fff" : "#eef5ff",

      }}

    >

      <b>{n.student}</b> ({n.className}) submitted {n.subject}: {n.title}

      <div className="tch-muted" style={{ fontSize: ".8rem" }}>{new Date(n.submittedAt).toLocaleString()}</div>

    </a>

  );

  async function signIn(e: FormEvent<HTMLFormElement>) {

    e.preventDefault();

    setMsg("");

    if (!email.trim() || !password) return setMsg("Enter your email and password.");

    setBusy(true);

    try {

      const res = await fetch("/api/teacher/session", {

        method: "POST",

        headers: { "Content-Type": "application/json" },

        body: JSON.stringify({ email, password }),

      });

      const d = await res.json();

      if (res.ok && d.teacher && Array.isArray(d.classes)) {
        setPassword("");
        setDashboardStats(null);
        setStatsError(false);
        setMe({ teacher: d.teacher, classes: d.classes });
        announceTeacherAuth(d.teacher.email ?? null);
      } else {

        setMsg(d.error || "Could not sign in.");

      }

    } catch {

      setMsg(NETWORK);

    } finally {

      setBusy(false);

    }

  }

  async function signOut() {

    await fetch("/api/teacher/session", { method: "DELETE" }).catch(() => {});

    setMe(null);

    announceTeacherAuth(null);

    setNotes([]);

    setDashboardStats(null);

    setStatsError(false);

    setOpenClass(null);

    setStudents([]);

    setPassword("");

    setMsg("");

  }

  async function openStudents(c: ClassCard) {

    setOpenClass(c);

    setStudents([]);

    setQ("");

    setMsg("");

    setLoadingStudents(true);

    try {

      const res = await fetch(`/api/teacher/students?classId=${encodeURIComponent(c.id)}`);

      const d = await res.json();

      if (res.ok) setStudents(d.students);

      else if (res.status === 401) { setMe(null); announceTeacherAuth(null); setOpenClass(null); setMsg("Your session ended. Please sign in again."); }

      else setMsg(d.error || "Could not load the students.");

    } catch {

      setMsg(NETWORK);

    } finally {

      setLoadingStudents(false);

    }

  }

  const shown = students.filter((s) => {

    const t = q.trim().toLowerCase();

    return !t || s.name.toLowerCase().includes(t) || s.login_id.toLowerCase().includes(t);

  });

  return (

    <div className="tch">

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

          {me && (

            <div className="tch-me">

              <span>

                <b>{me.teacher.name}</b>

                <small>{me.teacher.email}</small>

              </span>

              <div className="tch-notification-menu-wrap" ref={notificationMenuRef}>

                <button

                  type="button"

                  className="tch-notification-trigger"

                  aria-label={unread > 0 ? `Notifications, ${unread} unread` : "Notifications, none unread"}

                  aria-expanded={notificationMenuOpen}

                  aria-controls="tch-notification-dropdown"

                  onClick={() => { setProfileMenuOpen(false); setNotificationMenuOpen((open) => !open); }}

                >

                  <span aria-hidden="true">🔔</span>

                  {unread > 0 && <span className="tch-notification-badge">{unread}</span>}

                </button>

                {notificationMenuOpen && (

                  <div id="tch-notification-dropdown" className="tch-notification-dropdown">

                    <div className="tch-notification-dropdown-head">

                      <strong>Notifications</strong>

                      {unread > 0 && <button type="button" onClick={() => void readAllNotes()}>Mark all as read</button>}

                    </div>

                    {notificationTabs}

                    <div className="tch-notification-dropdown-list">

                      {filteredNotes.length === 0 ? (

                        <p className="tch-muted">{emptyNotificationMessage}</p>

                      ) : (

                        filteredNotes.slice(0, 5).map(noteRow)

                      )}

                    </div>

                    {notes.length > 0 && (

                      <button type="button" className="tch-notification-view-all" onClick={() => { setNotificationMenuOpen(false); setShowAll(true); }}>

                        View all notifications

                      </button>

                    )}

                  </div>

                )}

              </div>

              <div className="tch-profile-menu-wrap" ref={profileMenuRef}>

                <button

                  type="button"

                  className="tch-profile-avatar tch-profile-menu-trigger"

                  aria-label="Open teacher account menu"

                  aria-haspopup="menu"

                  aria-expanded={profileMenuOpen}

                  aria-controls="tch-profile-menu"

                  onClick={() => { setNotificationMenuOpen(false); setProfileMenuOpen((open) => !open); }}

                >

                  <TeacherAvatar name={me.teacher.name} />

                </button>

                {profileMenuOpen && (

                  <div id="tch-profile-menu" className="tch-profile-dropdown" role="menu">

                    <a href="/teacher/profile" role="menuitem" onClick={() => setProfileMenuOpen(false)}>

                      Profile &amp; Settings

                    </a>

                    <button type="button" role="menuitem" onClick={() => { setProfileMenuOpen(false); void signOut(); }}>

                      Log out

                    </button>

                  </div>

                )}

              </div>

            </div>

          )}

        </div>

      </header>

      <main className="tch-main">

        {checking && <p className="tch-muted tch-center">Loading...</p>}

        {!checking && !me && (

          <section className="tch-card tch-narrow">

            <h1>Teacher Sign In</h1>

            <p className="tch-muted">Use the email and password the school gave you.</p>

            <form onSubmit={signIn}>

              <label htmlFor="t-email">Email address</label>

              <input

                id="t-email"

                type="email"

                autoComplete="username"

                value={email}

                onChange={(e) => setEmail(e.target.value)}

                placeholder="you@example.com"

                required

              />

              <label htmlFor="t-pw">Password</label>

              <div className="tch-pw">

                <input

                  id="t-pw"

                  type={showPw ? "text" : "password"}

                  autoComplete="current-password"

                  value={password}

                  onChange={(e) => setPassword(e.target.value)}

                  required

                />

                <button type="button" className="tch-link" onClick={() => setShowPw((v) => !v)}>

                  {showPw ? "Hide" : "Show"}

                </button>

              </div>

              <p className="tch-error" role="alert">{msg}</p>

              <button className="tch-btn" type="submit" disabled={busy}>

                {busy ? "Signing in..." : "Sign in"}

              </button>

            </form>

          </section>

        )}

        {!checking && me && !openClass && (

          <section>

            <h1>Welcome, {me.teacher.name}</h1>

            <p className="tch-muted">Your classes and subjects</p>

            {msg && <p className="tch-error" role="alert">{msg}</p>}

            <AcademicTermIndicator />

            <div className="tch-overview" aria-label="Teacher dashboard overview">

              <div className="tch-overview-item">

                <span className="tch-overview-label">My Classes</span>

                <strong className="tch-overview-number">{me.classes.length}</strong>

                <span className="tch-overview-detail">Assigned classes</span>

              </div>

              <div className="tch-overview-item">

                <span className="tch-overview-label">My Students</span>

                <strong className="tch-overview-number">{totalStudents}</strong>

                <span className="tch-overview-detail">Across my classes</span>

              </div>

              <div className="tch-overview-item">

                <span className="tch-overview-label">Pending Tasks</span>

                <strong className={dashboardStats?.pendingTasks != null ? "tch-overview-number" : "tch-overview-pending"}>

                  {statsError ? "Unavailable" : dashboardStats?.noActiveTerm ? "—" : dashboardStats?.pendingTasks ?? "Loading…"}

                </strong>

                <span className="tch-overview-detail">{statsError ? "Could not load task data" : dashboardStats?.noActiveTerm ? "No active term" : dashboardStats ? `${dashboardStats.drafts ?? 0} drafts · ${dashboardStats.unmarked ?? 0} unmarked submissions` : "Checking assignments and tests"}</span>

              </div>

              <div className="tch-overview-item">

                <span className="tch-overview-label">Missing Scores</span>

                <strong className={dashboardStats?.missingScores != null ? "tch-overview-number" : "tch-overview-pending"}>

                  {statsError ? "Unavailable" : dashboardStats?.noActiveTerm ? "—" : dashboardStats?.missingScores ?? "Loading…"}

                </strong>

                <span className="tch-overview-detail">{statsError ? "Could not load score data" : dashboardStats?.noActiveTerm ? "No active term" : "Outstanding CA and exam marks"}</span>

              </div>

            </div>

              <details className="tch-home-group" open>
              <summary><span className="tch-home-group-icon" aria-hidden="true">▤</span><span><strong>Academic Progress</strong><small>Score entry and examination completion</small></span><span className="tch-home-chevron" aria-hidden="true">⌄</span></summary>
              <div className="tch-home-group-body">
              <ClassCompletionTracker
                classes={me.classes}
                completion={dashboardStats?.completion ?? []}
                loading={!dashboardStats && !statsError}
                error={statsError}
                noActiveTerm={dashboardStats?.noActiveTerm}
              />

              <TeacherHomeExamCompletionTracker />

            </div></details>
            <ContinueWorking email={me.teacher.email} />

            {showAll && <ContentDialog title={`Notifications (${notes.length})`} onClose={()=>setShowAll(false)}>{unread>0&&<button type="button" className="dk-btn cancel" onClick={()=>void readAllNotes()}>Mark all as read</button>}{notificationTabs}<div>{filteredNotes.length?filteredNotes.map(noteRow):<p className="tch-muted">{emptyNotificationMessage}</p>}</div></ContentDialog>}
            {me.classes.length===0&&<div className="tch-card tch-empty"><h2>No classes yet</h2><p className="tch-muted">The school has not given you any class or subject yet. Please see the admin.</p></div>}
            <details className="tch-home-group" open>
              <summary><span className="tch-home-group-icon" aria-hidden="true">✎</span><span><strong>Teaching &amp; Assessment</strong><small>Teaching tools and student scores</small></span><span className="tch-home-chevron" aria-hidden="true">⌄</span></summary>
              <div className="tch-home-group-grid">
                <a href="/teacher/cbt"><span aria-hidden="true">✓</span><strong>Tests &amp; Exams</strong><small>Create and manage CBT</small></a>
                <a href="/teacher/assignments"><span aria-hidden="true">☷</span><strong>Assignments</strong><small>Tasks and submissions</small></a>
                <a href="/teacher/broadsheet"><span aria-hidden="true">▤</span><strong>Online Broadsheet</strong><small>Enter student scores</small></a>
                <button type="button" onClick={()=>setShowScoreOptions(true)}><span aria-hidden="true">↗</span><strong>Score Management</strong><small>Online or Excel broadsheet</small></button>
              </div>
            </details>
            <details className="tch-home-group">
              <summary><span className="tch-home-group-icon" aria-hidden="true">♙</span><span><strong>Class Management</strong><small>{me.classes.length} assigned classes</small></span><span className="tch-home-chevron" aria-hidden="true">⌄</span></summary>
              <div className="tch-home-group-grid">
                <a href="/teacher/classes"><span aria-hidden="true">♙</span><strong>My Classes</strong><small>Classes, students and subjects</small></a>
                <a href="/teacher/classes"><span aria-hidden="true">↕</span><strong>Names Arrangement</strong><small>Open class arrangement tools</small></a>
                <a href="/teacher/subject-arrangement"><span aria-hidden="true">☷</span><strong>Subject Arrangement</strong><small>Organize assigned subjects</small></a>
              </div>
            </details>
            <details className="tch-home-group">
              <summary><span className="tch-home-group-icon" aria-hidden="true">↺</span><span><strong>Records &amp; History</strong><small>Reviews, approval and corrections</small></span><span className="tch-home-chevron" aria-hidden="true">⌄</span></summary>
              <div className="tch-home-group-grid">
                <a href="/teacher/score-history"><span aria-hidden="true">↺</span><strong>Score Editing History</strong><small>Review score changes</small></a>
                <a href="/teacher/score-submissions"><span aria-hidden="true">✓</span><strong>Score Submissions</strong><small>Track admin approval</small></a>
                <a href="/teacher/published-corrections"><span aria-hidden="true">✎</span><strong>Published Result Corrections</strong><small>Request corrections</small></a>
                <button type="button" onClick={()=>setShowReviewOptions(true)}><span aria-hidden="true">▤</span><strong>Score Review</strong><small>Review and correction options</small></button>
              </div>
            </details>

          </section>

        )}

        {showScoreOptions && !checking && me && !openClass && <ContentDialog title="Choose Broadsheet" description="How would you like to manage scores?" onClose={()=>setShowScoreOptions(false)}><div className="tch-home-dialog-links"><a className="dk-btn go" href="/teacher/broadsheet">Online Broadsheet</a><a className="dk-btn cancel" href="/teacher/scores">Excel Broadsheet</a></div></ContentDialog>}
        {showReviewOptions && !checking && me && !openClass && <ContentDialog title="Score Review & Corrections" description="Choose an action." onClose={()=>setShowReviewOptions(false)}><div className="tch-home-dialog-links"><a className="dk-btn go" href="/teacher/score-submissions">Score Submissions & Approval</a><a className="dk-btn cancel" href="/teacher/published-corrections">Published Result Corrections</a></div></ContentDialog>}

        {!checking && me && openClass && (

          <section className="tch-card">

            <button className="tch-link tch-back" onClick={() => { setOpenClass(null); setMsg(""); }}>

              ← Back to my classes

            </button>

            <h1>{openClass.name}</h1>

            <p className="tch-muted">

              {students.length} student{students.length === 1 ? "" : "s"}

              {openClass.isClassTeacher ? " · You are the class teacher" : ""}

            </p>

            {msg && <p className="tch-error" role="alert">{msg}</p>}

            <input

              className="tch-search"

              type="search"

              placeholder="Search by name or Login ID"

              value={q}

              onChange={(e) => setQ(e.target.value)}

            />

            {loadingStudents ? (

              <p className="tch-muted">Loading students...</p>

            ) : shown.length === 0 ? (

              <p className="tch-muted">{students.length === 0 ? "No students in this class yet." : "No match."}</p>

            ) : (

              <div className="tch-table-wrap">

                <table className="tch-table">

                  <thead>

                    <tr><th>#</th><th>Name</th><th>Login ID</th></tr>

                  </thead>

                  <tbody>

                    {shown.map((s, i) => (

                      <tr key={s.id}>

                        <td>{i + 1}</td>

                        <td>{s.name}</td>

                        <td>{s.login_id}</td>

                      </tr>

                    ))}

                  </tbody>

                </table>

              </div>

            )}

          </section>

        )}

      </main>

    </div>

  );

}
