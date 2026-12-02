"use client";

// DKPS partial publication integration v1
import { isPublishedSubject } from "@/lib/publication-locks";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";

import {
  DialogProvider,
  useConfirm,
  useToast,
} from "@/lib/dialog";

import "../teacher.css";
import "./corrections.css";

type Option = {
  id: string;
  name: string;
};

type Student = Option & {
  login_id: string;
};

type Kind = "test1" | "exam";

type Field = {
  plan_id: string;
  component: string;
  max_score: number;
  source: string;
};

type Plan = {
  id: string;
  subject_id: string;
  name: string;
  fields: Field[];
};

type ComponentMark = {
  plan_id: string;
  student_id: string;
  component: string;
  score: number;
};

type LegacyMark = {
  student_id: string;
  subject_id: string;
  kind: string;
  score: number;
};

type Elective = {
  student_id: string;
  subject_id: string;
};

type ScoreOption = {
  id: string;
  label: string;
  kind: Kind | null;
  max: number;
  component?: string;
  current: number | null;
  protected: boolean;
};

type Draft = {
  id: number;
  studentId: string;
  subjectId: string;
  scoreType: string;
  mark: string;
  reason: string;
  error?: string;
};

type Correction = {
  id: string;
  created_at: string;
  status: string;
  kind: string;
  old_score: number;
  proposed_score: number;
  component?: string | null;
  old_component_score?: number | null;
  proposed_component_score?: number | null;
  reason: string;
  decision_note: string | null;
  student_id: string;
  subject_id: string;
  class_id: string;
};

const COMPONENT_LABELS: Record<string, string> = {
  ca: "CA",
  cbt_ca: "CBT Test",
  test1: "Test 1",
  test2: "Test 2",
  practical: "Practical",
  exam: "Exam",
  cbt_exam: "CBT Examination",
  obj: "OBJ (CBT)",
  theory: "Theory",
  combined: "Combined CBT",
};

const COMPONENT_ORDER = [
  "ca",
  "cbt_ca",
  "test1",
  "test2",
  "practical",
  "exam",
  "cbt_exam",
  "obj",
  "theory",
  "combined",
];

function componentLabel(component: string) {
  return (
    COMPONENT_LABELS[component] ??
    component.replace(/_/g, " ")
  );
}

function componentKind(
  component: string
): Kind | null {
  if (
    ["ca", "test1", "test2", "practical"].includes(
      component
    )
  ) {
    return "test1";
  }

  if (["exam", "theory"].includes(component)) {
    return "exam";
  }

  return null;
}

function newDraft(id: number): Draft {
  return {
    id,
    studentId: "",
    subjectId: "",
    scoreType: "",
    mark: "",
    reason: "",
  };
}

async function json(r: Response) {
  const raw = await r.text();
  let data: Record<string, any> = {};

  if (raw) {
    try {
      data = JSON.parse(raw);
    } catch {
      throw new Error(
        `Invalid server response (${r.status})`
      );
    }
  }

  if (!r.ok) {
    throw new Error(
      typeof data.error === "string"
        ? data.error
        : `Request failed (${r.status})`
    );
  }

  return data;
}

async function jsonFetch(url: string) {
  return json(
    await fetch(url, {
      cache: "no-store",
    })
  );
}

function getStatus(status: string) {
  return status === "approved"
    ? "Approved"
    : status === "rejected"
      ? "Rejected"
      : "Pending";
}

function correctionType(item: Correction) {
  if (item.component) {
    return componentLabel(item.component);
  }

  return item.kind === "test1" ||
    item.kind === "ca"
    ? "CA"
    : "Exam";
}

function correctionChange(item: Correction) {
  if (
    item.component &&
    item.old_component_score != null &&
    item.proposed_component_score != null
  ) {
    return (
      `${item.old_component_score} → ` +
      `${item.proposed_component_score}`
    );
  }

  return `${item.old_score} → ${item.proposed_score}`;
}

function aggregateChange(item: Correction) {
  if (!item.component) return "";

  const label =
    item.kind === "test1" ||
    item.kind === "ca"
      ? "CA /40"
      : "Exam /60";

  return (
    `${label}: ${item.old_score} → ` +
    `${item.proposed_score}`
  );
}

function CorrectionsContent() {
  const toast = useToast();
  const confirm = useConfirm();

  const operation = useRef(false);
  const nextId = useRef(2);

  const [classes, setClasses] = useState<Option[]>(
    []
  );

  const [students, setStudents] = useState<
    Student[]
  >([]);

  const [subjects, setSubjects] = useState<
    Option[]
  >([]);

  const [plans, setPlans] = useState<Plan[]>([]);

  const [componentMarks, setComponentMarks] =
    useState<ComponentMark[]>([]);

  const [legacyMarks, setLegacyMarks] = useState<
    LegacyMark[]
  >([]);

  const [electives, setElectives] = useState<
    Elective[]
  >([]);

  const [published, setPublished] = useState<
    string[]
  >([]);
  const [publishedSubjects,setPublishedSubjects] = useState<Record<string,string[]> | undefined>(undefined);

  const [studentNames, setStudentNames] =
    useState<Record<string, string>>({});

  const [subjectNames, setSubjectNames] =
    useState<Record<string, string>>({});

  const [componentEnabled, setComponentEnabled] =
    useState(false);

  const [term, setTerm] = useState("");
  const [cls, setCls] = useState("");

  const [rows, setRows] = useState<Draft[]>([
    newDraft(1),
  ]);

  const [items, setItems] = useState<Correction[]>(
    []
  );

  const [loading, setLoading] = useState(true);
  const [classLoading, setClassLoading] =
    useState(false);

  const [busy, setBusy] = useState(false);
  const [pageError, setPageError] = useState("");
  const [classError, setClassError] = useState("");

  const refresh = useCallback(async () => {
    const d = await jsonFetch(
      "/api/teacher/published-corrections"
    );

    setItems(
      Array.isArray(d.items) ? d.items : []
    );
  }, []);

  useEffect(() => {
    let active = true;

    Promise.all([
      jsonFetch("/api/teacher/scores"),
      jsonFetch(
        "/api/teacher/published-corrections"
      ),
    ])
      .then(([scores, corrections]) => {
        if (!active) return;

        setTerm(scores.term?.id ?? "");
        setClasses(scores.classes ?? []);

        setComponentEnabled(
          scores.componentScoring === true
        );

        setItems(corrections.items ?? []);
      })
      .catch((e) => {
        if (active) {
          setPageError(
            e instanceof Error
              ? e.message
              : "Could not load corrections."
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;

    setStudents([]);
    setSubjects([]);
    setPlans([]);
    setLegacyMarks([]);
    setComponentMarks([]);
    setElectives([]);
    setPublished([]);
    setClassError("");
    setRows([newDraft(1)]);

    nextId.current = 2;

    if (!cls || !term) {
      setClassLoading(false);
      return;
    }

    setClassLoading(true);

    const query = encodeURIComponent(cls);

    Promise.all([
      jsonFetch(
        `/api/teacher/scores?classId=${query}`
      ),

      componentEnabled
        ? jsonFetch(
            `/api/teacher/components?classId=${query}`
          )
        : Promise.resolve(null),
    ])
      .then(([legacy, component]) => {
        if (!active) return;

        if (
          legacy.term?.id !== term ||
          (component &&
            component.term?.id !== term)
        ) {
          throw new Error(
            "The active term has changed. Refresh this page."
          );
        }

        const configured: Plan[] =
          component?.plans ?? [];

        const allStudents = new Map<
          string,
          Student
        >();

        const allSubjects = new Map<
          string,
          Option
        >();

        const legacyStudents: Student[] =
          legacy.students ?? [];

        const configuredStudents: Student[] =
          component?.students ?? [];

        for (const student of legacyStudents) {
          allStudents.set(student.id, student);
        }

        for (const student of configuredStudents) {
          allStudents.set(student.id, student);
        }

        const legacySubjects: Option[] =
          legacy.subjects ?? [];

        for (const subject of legacySubjects) {
          allSubjects.set(subject.id, subject);
        }

        for (const plan of configured) {
          allSubjects.set(plan.subject_id, {
            id: plan.subject_id,
            name: plan.name,
          });
        }

        const roster = [...allStudents.values()];
        const subjectList = [
          ...allSubjects.values(),
        ];

        setStudents(roster);
        setSubjects(subjectList);
        setPlans(configured);

        setLegacyMarks(legacy.scores ?? []);

        setComponentMarks(
          component?.marks ?? []
        );

        setPublished(
          component?.published ?? []
        );
        setPublishedSubjects(component?.publishedSubjects);

        const mergedElectives = new Map<
          string,
          Elective
        >();

        const allElectives: Elective[] = [
          ...(legacy.studentSubjects ?? []),
          ...(component?.electives ?? []),
        ];

        for (const entry of allElectives) {
          mergedElectives.set(
            `${entry.student_id}|${entry.subject_id}`,
            entry
          );
        }

        setElectives([
          ...mergedElectives.values(),
        ]);

        setStudentNames((previous) => ({
          ...previous,
          ...Object.fromEntries(
            roster.map((s) => [s.id, s.name])
          ),
        }));

        setSubjectNames((previous) => ({
          ...previous,
          ...Object.fromEntries(
            subjectList.map((s) => [
              s.id,
              s.name,
            ])
          ),
        }));
      })
      .catch((e) => {
        if (!active) return;

        const message =
          e instanceof Error
            ? e.message
            : "Could not load class scores.";

        setClassError(message);
        toast(message, "err");
      })
      .finally(() => {
        if (active) setClassLoading(false);
      });

    return () => {
      active = false;
    };
  }, [cls, term, componentEnabled, toast]);

  function offeredSubjects(studentId: string) {
    if (!studentId) return subjects;

    const enrolled = electives.filter(
      (x) => x.student_id === studentId
    );

    if (!enrolled.length) return subjects;

    const allowed = new Set(
      enrolled.map((x) => x.subject_id)
    );

    return subjects.filter((s) =>
      allowed.has(s.id)
    );
  }

  function getScoreOptions(
    studentId: string,
    subjectId: string
  ): ScoreOption[] {
    if (!studentId || !subjectId) return [];

    const plan = plans.find(
      (p) => p.subject_id === subjectId
    );

    if (!plan) {
      const ca = legacyMarks.find(
        (m) =>
          m.student_id === studentId &&
          m.subject_id === subjectId &&
          ["test1", "ca"].includes(m.kind)
      );

      const exam = legacyMarks.find(
        (m) =>
          m.student_id === studentId &&
          m.subject_id === subjectId &&
          m.kind === "exam"
      );

      return [
        {
          id: "legacy-ca",
          label: "CA / 40",
          kind: "test1",
          max: 40,
          current: ca?.score ?? null,
          protected: false,
        },
        {
          id: "legacy-exam",
          label: "Exam / 60",
          kind: "exam",
          max: 60,
          current: exam?.score ?? null,
          protected: false,
        },
      ];
    }

    return [...plan.fields]
      .sort(
        (a, b) =>
          COMPONENT_ORDER.indexOf(
            a.component
          ) -
          COMPONENT_ORDER.indexOf(
            b.component
          )
      )
      .map((field) => {
        const current =
          componentMarks.find(
            (m) =>
              m.plan_id === plan.id &&
              m.student_id === studentId &&
              m.component === field.component
          )?.score ?? null;

        const kind = componentKind(
          field.component
        );

        const isProtected =
          field.source !== "manual" ||
          kind === null;

        return {
          id: `component-${field.component}`,
          label:
            `${componentLabel(field.component)} / ` +
            `${field.max_score}`,
          kind,
          max: field.max_score,
          component: field.component,
          current,
          protected: isProtected,
        };
      });
  }

  function update(
    id: number,
    patch: Partial<Draft>
  ) {
    setRows((previous) =>
      previous.map((row) =>
        row.id === id
          ? {
              ...row,
              ...patch,
              error: undefined,
            }
          : row
      )
    );
  }

  function changeStudent(
    row: Draft,
    studentId: string
  ) {
    const subjectAvailable = offeredSubjects(
      studentId
    ).some((s) => s.id === row.subjectId);

    update(row.id, {
      studentId,
      subjectId: subjectAvailable
        ? row.subjectId
        : "",
      scoreType: "",
      mark: "",
    });
  }

  function changeSubject(
    row: Draft,
    subjectId: string
  ) {
    update(row.id, {
      subjectId,
      scoreType: "",
      mark: "",
    });
  }

  function add() {
    const id = nextId.current++;

    setRows((previous) => [
      ...previous,
      newDraft(id),
    ]);
  }

  function remove(id: number) {
    setRows((previous) =>
      previous.filter((r) => r.id !== id)
    );
  }

  async function changeClass(classId: string) {
    if (busy || operation.current) return;

    const hasChanges = rows.some(
      (r) => r.mark.trim() || r.reason.trim()
    );

    if (hasChanges) {
      const ok = await confirm({
        title: "Change class?",
        message:
          "Your unfinished correction requests will be cleared.",
        confirmText: "Change class",
      });

      if (!ok) return;
    }

    setClassLoading(!!classId);
    setCls(classId);
  }

  async function submit(e: FormEvent) {
    e.preventDefault();

    if (operation.current || busy) return;

    if (
      !term ||
      !cls ||
      classLoading ||
      classError
    ) {
      toast(
        "Select a class with available scores.",
        "err"
      );
      return;
    }

    const seen = new Set<string>();

    const checked = rows.map((row) => {
      const scoreOption = getScoreOptions(
        row.studentId,
        row.subjectId
      ).find((f) => f.id === row.scoreType);

      const value = Number(row.mark);
      let error = "";

      if (
        !row.studentId ||
        !row.subjectId ||
        !scoreOption ||
        row.mark.trim() === "" ||
        !row.reason.trim()
      ) {
        error = "Complete all fields.";
      } else if (
        scoreOption.protected ||
        !scoreOption.kind
      ) {
        error =
          "Automatic CBT marks cannot be manually corrected.";
      } else if (
        !offeredSubjects(row.studentId).some(
          (s) => s.id === row.subjectId
        )
      ) {
        error =
          "This student does not offer the selected subject.";
      } else if (
        !/^\d+$/.test(row.mark.trim()) ||
        !Number.isInteger(value) ||
        value < 0 ||
        value > scoreOption.max
      ) {
        error =
          `Enter a whole mark between 0 and ` +
          `${scoreOption.max}.`;
      } else if (
        scoreOption.component &&
        scoreOption.current === null
      ) {
        error =
          "The existing component mark is unavailable.";
      } else if (
        scoreOption.component &&
        !isPublishedSubject({published,publishedSubjects}, students.find((s)=>s.id===row.studentId)?.login_id ?? "", row.subjectId)
      ) {
        error =
          "This student's result has not been published.";
      } else if (
        scoreOption.current !== null &&
        value === scoreOption.current
      ) {
        error =
          "The corrected mark must differ from the current mark.";
      } else if (
        row.reason.trim().length < 10 ||
        row.reason.trim().length > 1000
      ) {
        error =
          "Reason must contain 10–1000 characters.";
      }

      const key =
        `${row.studentId}|${row.subjectId}|` +
        `${scoreOption?.kind ?? ""}`;

      if (!error && seen.has(key)) {
        error =
          "Submit one correction per CA or Exam group at a time for this student and subject.";
      }

      if (!error) seen.add(key);

      return {
        ...row,
        error,
      };
    });

    if (checked.some((r) => r.error)) {
      setRows(checked);

      toast(
        "Please correct the highlighted requests.",
        "err"
      );

      return;
    }

    operation.current = true;
    setBusy(true);

    try {
      const ok = await confirm({
        title: "Submit correction requests?",
        message:
          `Send ${checked.length} correction ` +
          `request${checked.length === 1 ? "" : "s"} ` +
          "to School Admin? Marks will change only after approval.",
        confirmText: "Submit requests",
      });

      if (!ok) return;

      const failures: Record<number, string> = {};
      let sent = 0;

      for (const row of checked) {
        try {
          const option = getScoreOptions(
            row.studentId,
            row.subjectId
          ).find(
            (f) => f.id === row.scoreType
          );

          if (
            !option ||
            option.protected ||
            !option.kind
          ) {
            throw new Error(
              "This score cannot be corrected."
            );
          }

          const payload = {
            termId: term,
            classId: cls,
            studentId: row.studentId,
            subjectId: row.subjectId,
            kind: option.kind,
            proposedScore: Number(row.mark),
            reason: row.reason.trim(),

            ...(option.component
              ? {
                  component: option.component,
                  expectedComponentScore:
                    option.current,
                  proposedComponentScore:
                    Number(row.mark),
                }
              : {}),
          };

          await json(
            await fetch(
              "/api/teacher/published-corrections",
              {
                method: "POST",
                headers: {
                  "Content-Type":
                    "application/json",
                },
                body: JSON.stringify(payload),
              }
            )
          );

          sent++;
        } catch (e) {
          failures[row.id] =
            e instanceof Error
              ? e.message
              : "Request failed.";
        }
      }

      const remaining = checked
        .filter((row) => failures[row.id])
        .map((row) => ({
          ...row,
          error: failures[row.id],
        }));

      if (remaining.length) {
        setRows(remaining);
      } else {
        setRows([
          newDraft(nextId.current++),
        ]);
      }

      try {
        await refresh();
      } catch (e) {
        toast(
          e instanceof Error
            ? e.message
            : "Could not refresh requests.",
          "err"
        );
      }

      if (sent) {
        toast(
          `${sent} correction request` +
            `${sent === 1 ? "" : "s"} submitted.` +
            (remaining.length
              ? ` ${remaining.length} failed; review the highlighted requests.`
              : ""),
          remaining.length ? "info" : "ok"
        );
      } else {
        toast(
          "No requests were submitted. Review the highlighted errors.",
          "err"
        );
      }
    } finally {
      operation.current = false;
      setBusy(false);
    }
  }

  function getStudentName(id: string) {
    return studentNames[id] ?? "—";
  }

  function getSubjectName(id: string) {
    return subjectNames[id] ?? "—";
  }

  return (
    <main className="tch">
      <div className="tch-main pc-page">
        <a className="pc-back" href="/teacher">
          ← Back to Teacher Dashboard
        </a>

        <div className="pc-heading">
          <div>
            <span className="pc-eyebrow">
              TEACHER PORTAL / RESULTS
            </span>

            <h1>
              Published Result Corrections
            </h1>

            <p className="tch-muted">
              Request changes to published scores.
              School Admin reviews every request
              before any mark is updated.
            </p>
          </div>

          <span
            className="pc-heading-icon"
            aria-hidden="true"
          >
            ✎
          </span>
        </div>

        <div className="pc-note">
          <strong>Approval required</strong>

          <span>
            Manual assessment marks can be
            corrected after admin approval.
            Automatic CBT marks remain protected.
          </span>
        </div>

        {pageError && (
          <p className="pc-error" role="alert">
            {pageError}
          </p>
        )}

        {classError && (
          <p className="pc-error" role="alert">
            {classError}
          </p>
        )}

        <form
          className="tch-card pc-form"
          onSubmit={submit}
        >
          <div className="pc-section-title">
            <div>
              <h2>New correction requests</h2>

              <p className="tch-muted">
                Select a class, student, subject
                and the assessment mark you need
                to correct.
              </p>
            </div>

            <span className="pc-counter">
              {rows.length}{" "}
              {rows.length === 1
                ? "request"
                : "requests"}
            </span>
          </div>

          <div className="pc-class-field">
            <label htmlFor="pc-class">
              Class
            </label>

            <select
              id="pc-class"
              required
              value={cls}
              disabled={busy || loading}
              onChange={(e) =>
                void changeClass(e.target.value)
              }
            >
              <option value="">
                Select a class
              </option>

              {classes.map((c) => (
                <option
                  key={c.id}
                  value={c.id}
                >
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          {classLoading && (
            <p
              className="tch-muted"
              role="status"
            >
              Loading students and assessment
              formats…
            </p>
          )}

          {rows.map((row, index) => {
            const scoreOptions =
              getScoreOptions(
                row.studentId,
                row.subjectId
              );

            const selected =
              scoreOptions.find(
                (f) => f.id === row.scoreType
              );

            const isConfigured = plans.some(
              (p) =>
                p.subject_id === row.subjectId
            );

            const hasManualOption =
              scoreOptions.some(
                (f) => !f.protected
              );

            return (
              <section
                className="pc-row"
                key={row.id}
                aria-label={`Correction ${index + 1}`}
              >
                <div className="pc-row-head">
                  <strong>
                    <span className="pc-number">
                      {index + 1}
                    </span>

                    Correction {index + 1}
                  </strong>

                  {rows.length > 1 && (
                    <button
                      className="pc-remove"
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        remove(row.id)
                      }
                    >
                      Remove
                    </button>
                  )}
                </div>

                <div className="pc-fields">
                  <div className="pc-field">
                    <label
                      htmlFor={`student-${row.id}`}
                    >
                      Student
                    </label>

                    <select
                      id={`student-${row.id}`}
                      required
                      value={row.studentId}
                      disabled={
                        !cls ||
                        classLoading ||
                        busy ||
                        !!classError
                      }
                      onChange={(e) =>
                        changeStudent(
                          row,
                          e.target.value
                        )
                      }
                    >
                      <option value="">
                        Select student
                      </option>

                      {students.map((s) => (
                        <option
                          key={s.id}
                          value={s.id}
                        >
                          {s.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="pc-field">
                    <label
                      htmlFor={`subject-${row.id}`}
                    >
                      Subject
                    </label>

                    <select
                      id={`subject-${row.id}`}
                      required
                      value={row.subjectId}
                      disabled={
                        !row.studentId ||
                        classLoading ||
                        busy ||
                        !!classError
                      }
                      onChange={(e) =>
                        changeSubject(
                          row,
                          e.target.value
                        )
                      }
                    >
                      <option value="">
                        Select subject
                      </option>

                      {offeredSubjects(
                        row.studentId
                      ).map((s) => (
                        <option
                          key={s.id}
                          value={s.id}
                        >
                          {s.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="pc-field">
                    <label
                      htmlFor={`kind-${row.id}`}
                    >
                      Score type
                    </label>

                    <select
                      id={`kind-${row.id}`}
                      required
                      value={row.scoreType}
                      disabled={
                        busy ||
                        classLoading ||
                        !row.studentId ||
                        !row.subjectId ||
                        !scoreOptions.length
                      }
                      onChange={(e) =>
                        update(row.id, {
                          scoreType:
                            e.target.value,
                          mark: "",
                        })
                      }
                    >
                      <option value="">
                        Select score type
                      </option>

                      {scoreOptions.map(
                        (field) => (
                          <option
                            key={field.id}
                            value={field.id}
                            disabled={
                              field.protected
                            }
                          >
                            {field.label}
                            {field.protected
                              ? " — Protected"
                              : ""}
                          </option>
                        )
                      )}
                    </select>

                    {selected &&
                      selected.current !==
                        null && (
                        <small className="tch-muted">
                          Current score:{" "}
                          <strong>
                            {selected.current}/
                            {selected.max}
                          </strong>
                        </small>
                      )}
                  </div>

                  <div className="pc-field">
                    <label
                      htmlFor={`mark-${row.id}`}
                    >
                      Corrected mark
                    </label>

                    <input
                      id={`mark-${row.id}`}
                      type="text"
                      inputMode="numeric"
                      autoComplete="off"
                      required
                      value={row.mark}
                      placeholder={
                        selected
                          ? `0–${selected.max}`
                          : "Select score type"
                      }
                      disabled={
                        busy ||
                        classLoading ||
                        !selected ||
                        selected.protected
                      }
                      maxLength={3}
                      onChange={(e) => {
                        if (
                          /^\d{0,3}$/.test(
                            e.target.value
                          )
                        ) {
                          update(row.id, {
                            mark: e.target.value,
                          });
                        }
                      }}
                    />
                  </div>

                  {isConfigured && (
                    <div className="pc-field pc-full">
                      <small className="tch-muted">
                        {hasManualOption
                          ? "Only manual assessment components can be corrected. CBT scores are automatically calculated and protected."
                          : "This subject uses automatic CBT scoring only. No manual score correction is available."}
                      </small>
                    </div>
                  )}

                  {selected?.component &&
                    selected.current === null && (
                      <div className="pc-field pc-full">
                        <p
                          className="pc-row-error"
                          role="alert"
                        >
                          The existing component
                          mark is unavailable.
                          Refresh the page before
                          requesting a correction.
                        </p>
                      </div>
                    )}

                  <div className="pc-field pc-full">
                    <label
                      htmlFor={`reason-${row.id}`}
                    >
                      Reason for correction
                    </label>

                    <textarea
                      id={`reason-${row.id}`}
                      required
                      minLength={10}
                      maxLength={1000}
                      rows={2}
                      placeholder="Explain why this mark needs to be corrected (at least 10 characters)"
                      value={row.reason}
                      disabled={busy}
                      onChange={(e) =>
                        update(row.id, {
                          reason: e.target.value,
                        })
                      }
                    />
                  </div>
                </div>

                {row.error && (
                  <p
                    className="pc-row-error"
                    role="alert"
                  >
                    {row.error}
                  </p>
                )}
              </section>
            );
          })}

          <div className="pc-actions">
            <button
              type="button"
              className="pc-add"
              onClick={add}
              disabled={
                busy ||
                !cls ||
                classLoading ||
                !!classError
              }
            >
              + Add another correction
            </button>

            <button
              type="submit"
              className="tch-btn"
              disabled={
                busy ||
                !term ||
                !cls ||
                classLoading ||
                loading ||
                !!classError
              }
            >
              {busy
                ? "Submitting requests…"
                : `Submit ${rows.length} request${
                    rows.length === 1 ? "" : "s"
                  } for approval`}
            </button>
          </div>
        </form>

        <section className="tch-card pc-history">
          <div className="pc-section-title">
            <div>
              <h2>My correction requests</h2>

              <p className="tch-muted">
                Track approval decisions and
                feedback from School Admin.
              </p>
            </div>

            <button
              type="button"
              className="pc-refresh"
              disabled={busy}
              onClick={() =>
                void refresh().catch((e) =>
                  toast(e.message, "err")
                )
              }
            >
              ↻ Refresh
            </button>
          </div>

          {items.length > 0 ? (
            <>
              <div className="pc-history-table tch-table-wrap">
                <table className="tch-table">
                  <thead>
                    <tr>
                      <th>Date</th>
                      <th>Student</th>
                      <th>Subject</th>
                      <th>Type</th>
                      <th>Score change</th>
                      <th>Status</th>
                      <th>Admin note</th>
                    </tr>
                  </thead>

                  <tbody>
                    {items.map((item) => (
                      <tr key={item.id}>
                        <td>
                          {new Date(
                            item.created_at
                          ).toLocaleDateString()}
                        </td>

                        <td>
                          {getStudentName(
                            item.student_id
                          )}
                        </td>

                        <td>
                          {getSubjectName(
                            item.subject_id
                          )}
                        </td>

                        <td>
                          {correctionType(item)}
                        </td>

                        <td>
                          <strong>
                            {correctionChange(
                              item
                            )}
                          </strong>

                          {item.component && (
                            <small
                              className="pc-component-change"
                              style={{
                                display: "block",
                                marginTop: 4,
                              }}
                            >
                              {aggregateChange(
                                item
                              )}
                            </small>
                          )}
                        </td>

                        <td>
                          <span
                            className={`pc-status pc-${item.status}`}
                          >
                            {getStatus(
                              item.status
                            )}
                          </span>
                        </td>

                        <td>
                          {item.decision_note ||
                            "—"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="pc-history-cards">
                {items.map((item) => (
                  <article
                    className="pc-history-card"
                    key={item.id}
                  >
                    <div className="pc-history-card-head">
                      <div className="pc-history-card-title">
                        <strong>
                          {getSubjectName(
                            item.subject_id
                          )}
                        </strong>

                        <span>
                          {getStudentName(
                            item.student_id
                          )}
                        </span>
                      </div>

                      <span
                        className={`pc-status pc-${item.status}`}
                      >
                        {getStatus(item.status)}
                      </span>
                    </div>

                    <div className="pc-history-card-grid">
                      <div className="pc-history-detail">
                        <span>Score type</span>

                        <strong>
                          {correctionType(item)}
                        </strong>
                      </div>

                      <div className="pc-history-detail">
                        <span>Score change</span>

                        <strong>
                          {correctionChange(
                            item
                          )}
                        </strong>

                        {item.component && (
                          <small className="pc-component-change">
                            {aggregateChange(
                              item
                            )}
                          </small>
                        )}
                      </div>

                      <div className="pc-history-detail">
                        <span>Date</span>

                        <strong>
                          {new Date(
                            item.created_at
                          ).toLocaleDateString()}
                        </strong>
                      </div>
                    </div>

                    {item.decision_note && (
                      <div className="pc-history-card-note">
                        <span>Admin note</span>

                        <p>
                          {item.decision_note}
                        </p>
                      </div>
                    )}
                  </article>
                ))}
              </div>
            </>
          ) : (
            <div className="pc-empty">
              {loading
                ? "Loading requests…"
                : "No correction requests submitted yet."}
            </div>
          )}
        </section>
      </div>
    </main>
  );
}

export default function PublishedCorrections() {
  return (
    <DialogProvider>
      <CorrectionsContent />
    </DialogProvider>
  );
}