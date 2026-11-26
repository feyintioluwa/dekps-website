"use client";

import { useEffect, useRef, useState } from "react";

import { createPortal } from "react-dom";

import { DialogProvider, useConfirm, useNotice } from "@/lib/dialog";

import { SubjectArrangementPopup } from "../subject-arrangement/SubjectArrangement";

import "../teacher.css";

import "./teacher-arrangement.css";

import "./classes-heading.css";

type Subject = {

  id: string;

  name: string;

};

type ClassCard = {

  id: string;

  name: string;

  isClassTeacher: boolean;

  studentCount: number;

  subjects: Subject[];

};

type Me = {

  teacher: {

    name: string;

    email: string;

  };

  classes: ClassCard[];

};

type Student = {

  id: string;

  login_id: string;

  name: string;

  display_order?: number | null;

};

export default function TeacherClassesPage() {

  return (

    <DialogProvider>

      <TeacherClassesContent />

    </DialogProvider>

  );

}

function TeacherClassesContent() {

  const confirm = useConfirm();

  const showNotice = useNotice();

  const [me, setMe] = useState<Me | null>(null);

  const [checking, setChecking] = useState(true);

  const [error, setError] = useState("");

  const [selected, setSelected] = useState<ClassCard | null>(null);

  const [students, setStudents] = useState<Student[]>([]);

  const [canArrange, setCanArrange] = useState(false);

  const [loadingStudents, setLoadingStudents] = useState(false);

  const [search, setSearch] = useState("");

  const [modalOpen, setModalOpen] = useState(false);

  const [subjectOpen, setSubjectOpen] = useState(false);

  const [pickedClassId, setPickedClassId] = useState("");

  const [arrangeClass, setArrangeClass] = useState<ClassCard | null>(null);

  const [arrangeStudents, setArrangeStudents] = useState<Student[]>([]);

  const [original, setOriginal] = useState<Student[]>([]);

  const [modalLoading, setModalLoading] = useState(false);

  const [modalError, setModalError] = useState("");

  const [saving, setSaving] = useState(false);

  const [confirming, setConfirming] = useState(false);

  const modalRef = useRef<HTMLDivElement>(null);

  const closeRef = useRef<HTMLButtonElement>(null);

  const changed =

    arrangeStudents.length !== original.length ||

    arrangeStudents.some(

      (student, index) => student.id !== original[index]?.id

    );

  const dirty = modalOpen && !!arrangeClass && changed;

  const [subjectRefresh, setSubjectRefresh] = useState(0);

  useEffect(() => {

    const controller = new AbortController();
    setError("");

    fetch("/api/teacher/me", {

      cache: "no-store",

      credentials: "same-origin",

      signal: controller.signal,

    })

      .then(async (response) => {

        if (!response.ok) {

          throw new Error(

            response.status === 401

              ? "Please sign in to the Teacher Portal."

              : "Could not load your classes."

          );

        }

        return response.json() as Promise<Me>;

      })

      .then((data) => {

        if (!controller.signal.aborted) {
          setMe(data);
          setSelected((previous) => previous
            ? data.classes.find((c) => c.id === previous.id) ?? previous
            : null);
        }

      })

      .catch((err: Error) => {

        if (!controller.signal.aborted) setError(err.message);

      })

      .finally(() => {

        if (!controller.signal.aborted) setChecking(false);

      });

    return () => controller.abort();

  }, [subjectRefresh]);

  useEffect(() => {

    if (!dirty) return;

    function warn(event: BeforeUnloadEvent) {

      event.preventDefault();

      event.returnValue = "";

    }

    window.addEventListener("beforeunload", warn);

    return () => window.removeEventListener("beforeunload", warn);

  }, [dirty]);

  useEffect(() => {

    if (!modalOpen) return;

    const previousFocus =

      document.activeElement as HTMLElement | null;

    const previousOverflow = document.body.style.overflow;

    document.body.style.overflow = "hidden";

    const frame = requestAnimationFrame(() => {

      closeRef.current?.focus();

    });

    return () => {

      cancelAnimationFrame(frame);

      document.body.style.overflow = previousOverflow;

      previousFocus?.focus();

    };

  }, [modalOpen]);

  async function fetchStudents(classId: string) {

    const response = await fetch(

      `/api/teacher/students?classId=${encodeURIComponent(classId)}`,

      {

        cache: "no-store",

        credentials: "same-origin",

      }

    );

    const data = await response.json();

    if (!response.ok) {

      throw new Error(data.error || "Could not load students.");

    }

    return {

      students: (data.students ?? []) as Student[],

      canArrange: data.canArrange === true,

    };

  }

  async function openStudents(c: ClassCard) {

    if (loadingStudents || modalOpen) return;

    setSelected(c);

    setStudents([]);

    setCanArrange(false);

    setSearch("");

    setError("");

    setLoadingStudents(true);

    try {

      const data = await fetchStudents(c.id);

      setStudents(data.students);

      setCanArrange(data.canArrange);

    } catch (err) {

      const message =

        err instanceof Error

          ? err.message

          : "Could not load students.";

      setError(message);

      await showNotice({

        title: "Unable to load students",

        message,

        kind: "err",

        buttonText: "Okay",

      });

    } finally {

      setLoadingStudents(false);

    }

  }

  function openClassPicker() {

    if (

      !me?.classes.length ||

      saving ||

      loadingStudents ||

      modalOpen

    ) {

      return;

    }

    setPickedClassId(selected?.id ?? me.classes[0].id);

    setArrangeClass(null);

    setArrangeStudents([]);

    setOriginal([]);

    setModalError("");

    setModalOpen(true);

  }

  async function loadArrangement(c: ClassCard) {

    if (modalLoading || saving) return;

    setModalLoading(true);

    setModalError("");

    try {

      const data = await fetchStudents(c.id);

      if (!data.canArrange) {

        throw new Error(

          "You do not have permission to arrange this class."

        );

      }

      setArrangeStudents(data.students);

      setOriginal(data.students);

      setArrangeClass(c);

      setPickedClassId(c.id);

    } catch (err) {

      const message =

        err instanceof Error

          ? err.message

          : "Could not load student arrangement.";

      setModalError(message);

    } finally {

      setModalLoading(false);

    }

  }

  async function openDirectArrangement(c: ClassCard) {

    if (modalOpen || loadingStudents) return;

    setPickedClassId(c.id);

    setArrangeClass(null);

    setArrangeStudents([]);

    setOriginal([]);

    setModalError("");

    setModalOpen(true);

    await loadArrangement(c);

  }

  async function continueArrangement() {

    const c = me?.classes.find(

      (item) => item.id === pickedClassId

    );

    if (!c) return;

    await loadArrangement(c);

  }

  function resetModal() {

    setModalOpen(false);

    setArrangeClass(null);

    setArrangeStudents([]);

    setOriginal([]);

    setModalError("");

  }

  async function allowDiscard() {

    if (!dirty) return true;

    setConfirming(true);

    try {

      return await confirm({

        title: "Unsaved arrangement",

        message:

          "You have unsaved changes to your student arrangement. Do you want to discard them?",

        confirmText: "Discard changes",

        cancelText: "Keep editing",

        danger: true,

      });

    } finally {

      setConfirming(false);

    }

  }

  async function closeModal() {

    if (saving || modalLoading || confirming) return;

    if (!(await allowDiscard())) return;

    resetModal();

  }

  async function changeArrangementClass() {

    if (saving || modalLoading || confirming) return;

    if (!(await allowDiscard())) return;

    setArrangeClass(null);

    setArrangeStudents([]);

    setOriginal([]);

    setModalError("");

  }

  function moveStudent(studentId: string, direction: -1 | 1) {

    if (saving || confirming) return;

    setArrangeStudents((previous) => {

      const index = previous.findIndex(

        (student) => student.id === studentId

      );

      const nextIndex = index + direction;

      if (

        index < 0 ||

        nextIndex < 0 ||

        nextIndex >= previous.length

      ) {

        return previous;

      }

      const next = [...previous];

      [next[index], next[nextIndex]] = [

        next[nextIndex],

        next[index],

      ];

      return next;

    });

  }

  async function saveOrder() {

    if (

      !arrangeClass ||

      saving ||

      confirming ||

      modalLoading ||

      !changed

    ) {

      return;

    }

    setSaving(true);

    setModalError("");

    try {

      const response = await fetch(

        "/api/teacher/students",

        {

          method: "POST",

          credentials: "same-origin",

          headers: {

            "Content-Type": "application/json",

          },

          body: JSON.stringify({

            classId: arrangeClass.id,

            studentIds: arrangeStudents.map(

              (student) => student.id

            ),

          }),

        }

      );

      const data = await response.json();

      if (!response.ok) {

        throw new Error(

          data.error || "Could not save arrangement."

        );

      }

      if (selected?.id === arrangeClass.id) {

        setStudents([...arrangeStudents]);

      }

      resetModal();

      await showNotice({

        title: "Arrangement saved",

        message:

          "Your personal student arrangement has been saved successfully.",

        kind: "ok",

        buttonText: "Done",

      });

    } catch (err) {

      const message =

        err instanceof Error

          ? err.message

          : "Could not save arrangement.";

      setModalError(message);

      await showNotice({

        title: "Unable to save arrangement",

        message,

        kind: "err",

        buttonText: "Okay",

      });

    } finally {

      setSaving(false);

    }

  }

  function backToClasses() {

    if (loadingStudents || modalOpen) return;

    setSelected(null);

    setStudents([]);

    setCanArrange(false);

    setSearch("");

    setError("");

  }

  const shown = students.filter((student) => {

    const query = search.trim().toLowerCase();

    return (

      !query ||

      student.name.toLowerCase().includes(query) ||

      student.login_id.toLowerCase().includes(query)

    );

  });

  return (

    <div className="tch">

      <div inert={modalOpen || subjectOpen}>

        <header className="tch-header">

          <div className="tch-header-in">

            <div className="tch-brand">

              {/* eslint-disable-next-line @next/next/no-img-element */}

              <img

                src="/assets/kps-logo.png"

                alt="School logo"

              />

              <div>

                <strong>

                  DE KINGS PERFECTION PRIVATE SCHOOL

                </strong>

                <small>TEACHER PORTAL</small>

              </div>

            </div>

            {me && (

              <div className="tch-me">

                <span>

                  <b>{me.teacher.name}</b>

                  <small>{me.teacher.email}</small>

                </span>

              </div>

            )}

          </div>

        </header>

        <main className="tch-main">

          <a

            href="/teacher"

            className="tch-link tch-back"

            style={{

              display: "inline-block",

              textDecoration: "none",

            }}

          >

            ← Back to dashboard

          </a>

          <div className="tch-classes-heading">

            <div className="tch-classes-heading-copy">

              <h1>My Classes</h1>

              <p className="tch-muted">

                Your assigned classes, subjects, and student lists.

              </p>

            </div>

            <div className="tch-classes-heading-actions">

              <button

                type="button"

                className="tch-subject-arrange-link"

                disabled={

                  checking ||

                  !me?.classes.length ||

                  loadingStudents ||

                  saving

                }

                aria-haspopup="dialog"

                onClick={openClassPicker}

              >

                <span

                  className="tch-subject-arrange-icon"

                  aria-hidden="true"

                >

                  <svg

                    viewBox="0 0 24 24"

                    fill="none"

                    stroke="currentColor"

                    strokeWidth="1.8"

                    strokeLinecap="round"

                    strokeLinejoin="round"

                  >

                    <path d="M9 6h11M9 12h11M9 18h11" />

                    <path d="M4 4v4M3 4h1M3 10h2l-2 4h2M3 16h2v4H3" />

                  </svg>

                </span>

                <span>Arrange Student Names</span>

                <Chevron />

              </button>

              <button

                type="button"

                aria-haspopup="dialog"

                aria-expanded={subjectOpen}

                disabled={checking || !me?.classes.length || loadingStudents || saving || modalOpen}

                onClick={() => setSubjectOpen(true)}

                className="tch-subject-arrange-link"

              >

                <span

                  className="tch-subject-arrange-icon"

                  aria-hidden="true"

                >

                  <svg

                    viewBox="0 0 24 24"

                    fill="none"

                    stroke="currentColor"

                    strokeWidth="1.8"

                    strokeLinecap="round"

                    strokeLinejoin="round"

                  >

                    <path d="M8 4v16m0-16L5 7m3-3 3 3M16 20V4m0 16-3-3m3 3 3-3" />

                  </svg>

                </span>

                <span>Arrange Subjects</span>

                <Chevron />

              </button>

            </div>

          </div>

          {checking && (

            <p className="tch-muted tch-center">

              Loading classes...

            </p>

          )}

          {error && (

            <p className="tch-error" role="alert">

              {error}

            </p>

          )}

          {!checking && me && !selected && (

            me.classes.length === 0 ? (

              <div className="tch-card tch-empty">

                <h2>No classes yet</h2>

                <p className="tch-muted">

                  Please contact the school admin for class assignments.

                </p>

              </div>

            ) : (

              <div className="tch-grid">

                {me.classes.map((c) => (

                  <article className="tch-card" key={c.id}>

                    <div className="tch-class-top">

                      <h2>{c.name}</h2>

                      {c.isClassTeacher && (

                        <span className="tch-badge">

                          Class teacher

                        </span>

                      )}

                    </div>

                    <p className="tch-muted">

                      {c.studentCount} student

                      {c.studentCount === 1 ? "" : "s"}

                    </p>

                    <div className="tch-chips">

                      {c.subjects.length ? (

                        c.subjects.map((subject) => (

                          <span

                            className="tch-chip"

                            key={subject.id}

                          >

                            {subject.name}

                          </span>

                        ))

                      ) : (

                        <span className="tch-muted">

                          No subjects

                        </span>

                      )}

                    </div>

                    <button

                      className="tch-btn"

                      type="button"

                      onClick={() => void openStudents(c)}

                    >

                      View students

                    </button>

                  </article>

                ))}

              </div>

            )

          )}

          {!checking && me && selected && (

            <section

              className="tch-card"

              style={{ marginTop: 18 }}

            >

              <button

                type="button"

                className="tch-link tch-back"

                disabled={loadingStudents}

                onClick={backToClasses}

              >

                ← Back to my classes

              </button>

              <h1>{selected.name}</h1>

              <p className="tch-muted">

                {selected.studentCount} students

                {selected.isClassTeacher

                  ? " · You are the class teacher"

                  : ""}

              </p>

              {!loadingStudents && canArrange && (

                <div className="tch-arrange-toolbar">

                  <button

                    className="tch-btn"

                    type="button"

                    onClick={() =>

                      void openDirectArrangement(selected)

                    }

                  >

                    Arrange students

                  </button>

                </div>

              )}

              <input

                className="tch-search"

                type="search"

                placeholder="Search by name or Login ID"

                aria-label="Search students"

                value={search}

                onChange={(event) =>

                  setSearch(event.target.value)

                }

              />

              {loadingStudents ? (

                <p className="tch-muted">

                  Loading students...

                </p>

              ) : shown.length === 0 ? (

                <p className="tch-muted">

                  {students.length === 0

                    ? "No students in this class yet."

                    : "No match."}

                </p>

              ) : (

                <div className="tch-table-wrap">

                  <table className="tch-table">

                    <thead>

                      <tr>

                        <th>#</th>

                        <th>Name</th>

                        <th>Login ID</th>

                      </tr>

                    </thead>

                    <tbody>

                      {shown.map((student) => (

                        <tr key={student.id}>

                          <td>

                            {students.indexOf(student) + 1}

                          </td>

                          <td>{student.name}</td>

                          <td>{student.login_id}</td>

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

      {subjectOpen && !modalOpen && (

        <SubjectArrangementPopup onClose={() => {
          setSubjectOpen(false);
          setSubjectRefresh((previous) => previous + 1);
        }} />

      )}

      {modalOpen && me && createPortal(

        <div className="tch-na-overlay">

          <div

            ref={modalRef}

            className={`tch-na-modal ${

              arrangeClass ? "is-arranging" : ""

            }`}

            role="dialog"

            aria-modal="true"

            aria-labelledby="tch-na-title"

            onKeyDown={(event) => {

              if (confirming) return;

              if (event.key === "Escape") {

                event.preventDefault();

                void closeModal();

              }

              if (event.key !== "Tab") return;

              const controls = Array.from(

                modalRef.current?.querySelectorAll<HTMLElement>(

                  'button:not(:disabled), select:not(:disabled), [tabindex="0"]'

                ) ?? []

              );

              const first = controls[0];

              const last = controls[controls.length - 1];

              if (!first || !last) return;

              if (

                event.shiftKey &&

                document.activeElement === first

              ) {

                event.preventDefault();

                last.focus();

              } else if (

                !event.shiftKey &&

                document.activeElement === last

              ) {

                event.preventDefault();

                first.focus();

              }

            }}

          >

            <header className="tch-na-header">

              <div className="tch-na-heading">

                <span className="tch-na-heading-icon">

                  <svg

                    viewBox="0 0 24 24"

                    fill="none"

                    stroke="currentColor"

                    strokeWidth="1.8"

                    strokeLinecap="round"

                    strokeLinejoin="round"

                    aria-hidden="true"

                  >

                    <path d="M9 6h11M9 12h11M9 18h11" />

                    <path d="M4 4v4M3 4h1M3 10h2l-2 4h2M3 16h2v4H3" />

                  </svg>

                </span>

                <div>

                  <h2 id="tch-na-title">

                    Arrange Student Names

                  </h2>

                  <p>

                    {arrangeClass

                      ? arrangeClass.name

                      : "Choose your class"}

                  </p>

                </div>

              </div>

              <button

                ref={closeRef}

                className="tch-na-close"

                type="button"

                aria-label="Close arrangement"

                disabled={saving || modalLoading || confirming}

                onClick={() => void closeModal()}

              >

                <svg

                  viewBox="0 0 24 24"

                  fill="none"

                  stroke="currentColor"

                  strokeWidth="2"

                  strokeLinecap="round"

                  aria-hidden="true"

                >

                  <path d="m6 6 12 12M18 6 6 18" />

                </svg>

              </button>

            </header>

            <div className="tch-na-body">

              {modalError && (

                <div className="tch-na-error" role="alert">

                  {modalError}

                </div>

              )}

              {!arrangeClass ? (

                <div className="tch-na-picker">

                  <p className="tch-na-description">

                    Select the class you want to arrange.

                  </p>

                  <label className="tch-na-field">

                    <span>Select class</span>

                    <select

                      value={pickedClassId}

                      disabled={modalLoading}

                      onChange={(event) =>

                        setPickedClassId(event.target.value)

                      }

                    >

                      {me.classes.map((c) => (

                        <option key={c.id} value={c.id}>

                          {c.name}

                        </option>

                      ))}

                    </select>

                  </label>

                  <div className="tch-na-info">

                    <span aria-hidden="true">ⓘ</span>

                    <p>

                      Your arrangement is personal and will not

                      affect another teacher's student order.

                    </p>

                  </div>

                  {modalLoading && (

                    <p className="tch-na-loading" role="status">

                      Loading students...

                    </p>

                  )}

                </div>

              ) : (

                <>

                  <div className="tch-na-summary">

                    <div>

                      <strong>{arrangeClass.name}</strong>

                      <span>

                        {arrangeStudents.length} students

                      </span>

                    </div>

                    <button

                      type="button"

                      className="tch-na-change-class"

                      disabled={saving || confirming}

                      onClick={() =>

                        void changeArrangementClass()

                      }

                    >

                      Change class

                    </button>

                  </div>

                  <div className="tch-na-info">

                    <span aria-hidden="true">↕</span>

                    <p>

                      Use the arrows to move students up or down,

                      then save your preferred order.

                    </p>

                  </div>

                  {arrangeStudents.length === 0 ? (

                    <div className="tch-na-empty">

                      No students in this class yet.

                    </div>

                  ) : (

                    <div

                      className="tch-na-list"

                      aria-label="Student arrangement"

                    >

                      {arrangeStudents.map((student, index) => (

                        <article

                          className="tch-na-row"

                          key={student.id}

                        >

                          <span className="tch-na-position">

                            {index + 1}

                          </span>

                          <div className="tch-na-student">

                            <strong>{student.name}</strong>

                            <span>{student.login_id}</span>

                          </div>

                          <div className="tch-na-movement">

                            <button

                              type="button"

                              className="tch-na-arrow"

                              title="Move up"

                              aria-label={`Move ${student.name} up`}

                              disabled={

                                saving ||

                                confirming ||

                                index === 0

                              }

                              onClick={() =>

                                moveStudent(student.id, -1)

                              }

                            >

                              <Arrow direction="up" />

                            </button>

                            <button

                              type="button"

                              className="tch-na-arrow"

                              title="Move down"

                              aria-label={`Move ${student.name} down`}

                              disabled={

                                saving ||

                                confirming ||

                                index === arrangeStudents.length - 1

                              }

                              onClick={() =>

                                moveStudent(student.id, 1)

                              }

                            >

                              <Arrow direction="down" />

                            </button>

                          </div>

                        </article>

                      ))}

                    </div>

                  )}

                </>

              )}

            </div>

            <footer className="tch-na-footer">

              {arrangeClass && (

                <div

                  className={`tch-na-status ${

                    changed ? "is-dirty" : ""

                  }`}

                  aria-live="polite"

                >

                  <span />

                  {changed

                    ? "Unsaved changes"

                    : "No unsaved changes"}

                </div>

              )}

              <div className="tch-na-actions">

                <button

                  type="button"

                  className="tch-na-btn secondary"

                  disabled={saving || modalLoading || confirming}

                  onClick={() => void closeModal()}

                >

                  Cancel

                </button>

                {!arrangeClass ? (

                  <button

                    type="button"

                    className="tch-na-btn primary"

                    disabled={!pickedClassId || modalLoading}

                    onClick={() => void continueArrangement()}

                  >

                    {modalLoading

                      ? "Loading..."

                      : "Continue →"}

                  </button>

                ) : (

                  <button

                    type="button"

                    className="tch-na-btn primary"

                    disabled={!changed || saving || confirming}

                    onClick={() => void saveOrder()}

                  >

                    {saving ? "Saving..." : "Save order"}

                  </button>

                )}

              </div>

            </footer>

          </div>

        </div>,

        document.body

      )}

    </div>

  );

}

function Chevron() {

  return (

    <svg

      className="tch-subject-arrange-chevron"

      viewBox="0 0 24 24"

      fill="none"

      stroke="currentColor"

      strokeWidth="2"

      strokeLinecap="round"

      strokeLinejoin="round"

      aria-hidden="true"

    >

      <path d="m9 18 6-6-6-6" />

    </svg>

  );

}

function Arrow({

  direction,

}: {

  direction: "up" | "down";

}) {

  return (

    <svg

      viewBox="0 0 24 24"

      fill="none"

      stroke="currentColor"

      strokeWidth="2"

      strokeLinecap="round"

      strokeLinejoin="round"

      aria-hidden="true"

    >

      <path

        d={

          direction === "up"

            ? "m6 15 6-6 6 6"

            : "m6 9 6 6 6-6"

        }

      />

    </svg>

  );

}
