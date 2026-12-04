"use client";

import { useState, useMemo, useEffect } from "react";
import BulkAssessmentControls, { type BulkAction } from "./BulkAssessmentControls";

export type Option = { id: string; name: string };
export type Assessment = { id: string; kind: string; class_id: string; subject_id: string; term_id: string; max_score: number; duration_minutes: number; start_at: string | null; end_at: string | null; is_published: boolean; is_start_locked?: boolean; instructions: string | null; created_at?: string };
export type Pair = { class_id: string; subject_id: string };
export type Term = Record<string, unknown>;
export const termLabel = (t: Term) => t.term && t.session ? `${t.term} · ${t.session}` : String(t.name ?? t.term ?? t.label ?? "Academic term");
export const assessmentLabel = (a: Assessment) => a.kind === "exam" ? (a.max_score===20 ? "Objective examination" : "Examination") : a.kind === "test1" ? "Test" : a.kind === "test2" ? "Test 2" : a.kind === "combined" ? "Combined assessment" : a.kind;
type Filter = "all" | "published" | "draft";

type Props = {
  classes: Option[]; subjects: Option[]; links: Pair[]; terms: Term[] | null; assessments: Assessment[];
  role?: "teacher" | "admin"; termId: string; onTerm: (id: string) => void; onCreate: (classId?: string, subjectId?: string) => void;
  onOpen: (id: string, showResults?: boolean) => void; lastDraft: string;
  finalDeleteReady?: boolean; bulkBusy: boolean; onBulkApply: (action: BulkAction, ids: string[]) => Promise<void>;
};

const normalize = (s: string) => s.trim().replace(/\s+/g, " ").toLowerCase();


function Icon({ name }: { name: "book" | "calendar" | "plus" | "total" | "check" | "draft" | "search" | "chevron" | "arrow" }) {
  const paths = {
    book: "M4 19V5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0 0 4h13M7 7h8M7 11h8",
    calendar: "M5 5h14a2 2 0 0 1 2 2v13H3V7a2 2 0 0 1 2-2ZM7 2v6M17 2v6M3 10h18",
    plus: "M12 5v14M5 12h14",
    total: "M8 5H5v16h14V5h-3M9 3h6v4H9zM8 12h8M8 16h8",
    check: "M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0ZM7 12l3 3 7-7",
    draft: "M13 3H5v18h14V9l-6-6ZM13 3v6h6M8 14h8M8 17h5",
    search: "M21 21l-5-5M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0Z",
    chevron: "m6 9 6 6 6-6",
    arrow: "M4 12h15m-6-6 6 6-6 6",
  };
  return <svg aria-hidden="true" width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d={paths[name]} /></svg>;
}

export default function AssessmentLanding({ classes, subjects, links, terms, assessments, termId, onTerm, onCreate, onOpen, lastDraft, bulkBusy, onBulkApply, finalDeleteReady=false, role = "teacher" }: Props) {
  const storeKey = role === "admin" ? "dkps.cbt.v2.admin.subject" : "dkps.cbt.v2.subject";
  const [filter, setFilter] = useState<Filter>("all");
  const [query, setQuery] = useState("");
  const [expanded, setExpanded] = useState("");
  const [openClass, setOpenClass] = useState("");
  const [desktopClasses, setDesktopClasses] = useState<Record<string, string>>({});
  useEffect(() => {
    try { setExpanded(sessionStorage.getItem(storeKey) ?? ""); } catch { /* Storage may be unavailable. */ }
  }, [storeKey]);
  function toggleSubject(id: string) {
    const next = expanded === id ? "" : id;
    setExpanded(next); setOpenClass("");
    try { sessionStorage.setItem(storeKey, next); } catch { /* optional preference */ }
  }
  const termAssessments = useMemo(() => {
    const allowed = new Set(links.map(l => `${l.class_id}:${l.subject_id}`));
    return Array.from(new Map(assessments.filter(a => (role === "admin" || allowed.has(`${a.class_id}:${a.subject_id}`)) && (!termId || a.term_id === termId)).map(a => [a.id, a])).values());
  }, [assessments, links, termId, role]);
  const published = termAssessments.filter(a => a.is_published).length;
  const drafts = termAssessments.filter(a => !a.is_published);
  const resume = drafts.find(a => a.id === lastDraft) ?? drafts[0];
  const needle = normalize(query);
  const groups = useMemo(() => {
    // Retain the order supplied by the teacher's personal subject arrangement.
    // Never combine different database subject IDs for write operations.
    return subjects.filter((s, i) => subjects.findIndex(x => x.id === s.id) === i).map(subject => {
      const subjectMatch = !needle || normalize(subject.name).includes(needle);
      const assignedClasses = classes.filter(c => links.some(l => l.class_id === c.id && l.subject_id === subject.id) || (role === "admin" && termAssessments.some(a => a.class_id === c.id && a.subject_id === subject.id)));
      const classGroups = assignedClasses.map(c => {
        const matches = termAssessments.filter(a => a.class_id === c.id && a.subject_id === subject.id && (filter === "all" || (filter === "published" ? a.is_published : !a.is_published)));
        const classMatch = subjectMatch || normalize(c.name).includes(needle);
        const items = classMatch ? matches : matches.filter(a => normalize(assessmentLabel(a)).includes(needle));
        return { ...c, canCreate: links.some(l => l.class_id === c.id && l.subject_id === subject.id), key: `${subject.id}:${c.id}`, items, visible: (classMatch && filter === "all") || items.length > 0 };
      }).filter(c => c.visible);
      return { ...subject, classes: classGroups, total: classGroups.reduce((n, c) => n + c.items.length, 0) };
    }).filter(s => s.classes.length > 0);
  }, [subjects, classes, links, termAssessments, filter, needle, role]);
  const selectedTerm = terms?.find(t => String(t.id) === termId);
  return <div className="cbt6-landing">
    <header className="cbt6-heading">
      <h1>Tests &amp; Exams (CBT)</h1>
      <p className="tch-muted">{role === "admin" ? "Create and manage assessments across the school." : "Create and manage your assessments."}</p>
      <label className="cbt6-term"><Icon name="calendar" /><span className="cbt6-sr">Academic term</span><select value={termId} disabled={bulkBusy} onChange={e => onTerm(e.target.value)} aria-label="Academic term"><option value="">All terms</option>{(terms ?? []).map(t => <option key={String(t.id)} value={String(t.id)}>{termLabel(t)}{t.is_active === true ? " (Current)" : ""}</option>)}</select></label>
      {!selectedTerm && <small>{terms === null ? "Terms unavailable; showing all loaded assessments." : "No current term selected. Choose a term to focus your view."}</small>}
    </header>
    <div className="tch-overview cbt6-stats" aria-label="Assessment summary">
      <div className="tch-overview-item"><span className="tch-overview-label">Total</span><strong className="tch-overview-number">{termAssessments.length}</strong></div>
      <div className="tch-overview-item"><span className="tch-overview-label">Published</span><strong className="tch-overview-number">{published}</strong></div>
      <div className="tch-overview-item"><span className="tch-overview-label">Drafts</span><strong className="tch-overview-number">{drafts.length}</strong></div>
    </div>
    <button type="button" className="tch-btn cbt6-primary" onClick={() => onCreate()}><Icon name="plus" /> Create assessment</button>
    {termId ? <BulkAssessmentControls key={"all-"+termId} title={role === "admin" ? "School-wide assessment access" : "All my subjects · assessment access"} label={assessmentLabel} items={termAssessments} classes={classes} subjects={subjects} busy={bulkBusy} onApply={onBulkApply} finalDeleteReady={finalDeleteReady} accessOnly /> : <p className="cbt6-empty-inline">Choose an academic term to use bulk assessment controls.</p>}
    {resume && <section className="cbt6-resume" aria-label="Continue working">
      <h2>Continue working</h2>
      <button type="button" className="tch-card cbt6-resume-card" onClick={() => onOpen(resume.id)}>
        <span className="cbt6-resume-copy"><strong>{subjects.find(s => s.id === resume.subject_id)?.name ?? "Subject"}</strong><small>{classes.find(c => c.id === resume.class_id)?.name ?? "Class"} · {assessmentLabel(resume)} · {resume.max_score} marks</small><span className="cbt6-resume-action">Continue editing <Icon name="arrow" /></span></span>
        <span className="cbt6-status draft">Draft</span>
      </button>
    </section>}
    <section className="cbt6-subjects" aria-label={role === "admin" ? "All subjects" : "My subjects"}>
      <div className="cbt6-section-head"><h2>{role === "admin" ? "All subjects" : "My subjects"}</h2><span>{groups.length} {groups.length === 1 ? "subject" : "subjects"}</span></div>
      <label className="cbt6-search"><Icon name="search" /><input type="search" placeholder="Search subject, class or test" aria-label="Search assessments" value={query} onChange={e => setQuery(e.target.value)} /></label>
      <div className="cbt6-filters" role="group" aria-label="Assessment status">{(["all", "published", "draft"] as const).map(f => <button key={f} type="button" aria-pressed={filter === f} onClick={() => setFilter(f)}>{f === "all" ? "All" : f === "published" ? "Published" : "Drafts"}</button>)}</div>
      {!groups.length && <div className="cbt6-empty">No matching subjects or assessments. {filter !== "all" || query ? <button type="button" onClick={() => {setFilter("all"); setQuery("");}}>Clear filters</button> : role === "admin" ? "Subjects linked to classes will appear here." : "Your assigned subjects will appear here."}</div>}
      <div className="cbt6-group-grid">{groups.map(subject => {
        const isOpen = expanded === subject.id || !!needle;
        const selectedClass = subject.classes.find(c => c.key === desktopClasses[subject.id]) ?? subject.classes[0];
        return <article key={subject.id} className={`tch-card cbt6-group${isOpen ? " cbt6-group-expanded" : ""}`}>
          <button type="button" className="cbt6-group-toggle" aria-expanded={isOpen} onClick={() => toggleSubject(subject.id)}><span className="cbt6-book"><Icon name="book" /></span><span className="cbt6-group-copy"><strong>{subject.name}</strong><small>{subject.classes.length} {subject.classes.length === 1 ? "class" : "classes"} · {subject.total} {subject.total === 1 ? "assessment" : "assessments"}</small></span><span className={isOpen ? "cbt6-chevron open" : "cbt6-chevron"}><Icon name="chevron" /></span></button>
          {isOpen && termId && <div className="dkps-bulk-subject"><BulkAssessmentControls key={termId+":"+subject.id} title={subject.name + " · bulk management"} label={assessmentLabel} items={termAssessments.filter(a=>a.subject_id===subject.id)} classes={classes} subjects={subjects} busy={bulkBusy} onApply={onBulkApply} finalDeleteReady={finalDeleteReady} showSubject={false} /></div>}
          {isOpen && <div className="cbt6-class-list">{subject.classes.map(c => {
            const classOpen = openClass === c.key || !!needle;
            return <div className="cbt6-class" key={c.key}>
              <button type="button" className="cbt6-class-toggle" aria-expanded={classOpen} onClick={() => setOpenClass(classOpen ? "" : c.key)}><span><strong>{c.name}</strong><small>{c.items.length ? `${c.items.length} ${c.items.length === 1 ? "assessment" : "assessments"}` : "No assessments yet"}</small></span><span className={classOpen ? "cbt6-chevron open" : "cbt6-chevron"}><Icon name="chevron" /></span></button>
              {classOpen && <div className="cbt6-class-body">
                {c.items.map(a => <button type="button" key={a.id} className="cbt6-assessment" onClick={() => onOpen(a.id)}><span><strong>{assessmentLabel(a)}</strong><small>{a.max_score} marks · {a.duration_minutes} min{!termId ? ` · ${terms?.find(t => String(t.id) === a.term_id) ? termLabel(terms.find(t => String(t.id) === a.term_id)!) : "Academic term"}` : ""}</small></span><span className={`cbt6-status ${a.is_published ? (a.is_start_locked ? "locked" : "published") : "draft"}`}>{a.is_published ? (a.is_start_locked ? "Locked" : "Published") : "Draft"}</span><Icon name="arrow" /></button>)}
                {!c.items.length && <p className="cbt6-empty-inline">No assessments in this term.</p>}
                {c.canCreate && <button type="button" className="cbt6-create-class" onClick={() => onCreate(c.id, subject.id)}><Icon name="plus" /> Create for {c.name}</button>}
              </div>}
            </div>;
          })}</div>}
          {isOpen && selectedClass && <div className="cbt6-desktop-detail">
            <nav className="cbt6-desktop-classes" aria-label={`${subject.name} classes`}>
              <span className="cbt6-desktop-label">Select class</span>
              {subject.classes.map(c => <button key={c.key} type="button" className="cbt6-desktop-class" aria-pressed={selectedClass.key === c.key} onClick={() => setDesktopClasses(prev => ({...prev, [subject.id]: c.key}))}>
                <span><strong>{c.name}</strong><small>{c.items.length} {c.items.length === 1 ? "assessment" : "assessments"}</small></span><span className="cbt6-desktop-chevron"><Icon name="chevron" /></span>
              </button>)}
            </nav>
            <section className="cbt6-desktop-assessments" aria-label={`${selectedClass.name} assessments`}>
              <div className="cbt6-desktop-head"><h3>{selectedClass.name}</h3>{selectedClass.canCreate && <button type="button" className="cbt6-create-class" onClick={() => onCreate(selectedClass.id, subject.id)}><Icon name="plus" /> Create assessment</button>}</div>
              {selectedClass.items.map(a => <article key={a.id} className="cbt6-desktop-assessment">
                <div className="cbt6-desktop-head"><div className="cbt6-desktop-copy"><strong>{assessmentLabel(a)}</strong><small>{a.max_score} marks · {a.duration_minutes} min{!termId ? ` · ${terms?.find(t => String(t.id) === a.term_id) ? termLabel(terms.find(t => String(t.id) === a.term_id)!) : "Academic term"}` : ""}</small></div><span className={`cbt6-status ${a.is_published ? (a.is_start_locked ? "locked" : "published") : "draft"}`}>{a.is_published ? (a.is_start_locked ? "Locked" : "Published") : "Draft"}</span></div>
                <div className="cbt6-desktop-actions"><button type="button" className="tch-btn" onClick={() => onOpen(a.id)}>Manage</button><button type="button" className="cbt6-create-class" onClick={() => onOpen(a.id, true)}>Results</button></div>
              </article>)}
              {!selectedClass.items.length && <div className="cbt6-empty">No assessments match this class and the selected filters.</div>}
            </section>
          </div>}
        </article>;
      })}</div>
    </section>
  </div>;
}
