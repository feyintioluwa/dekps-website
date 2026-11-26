"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import {
  DialogProvider,
  useConfirm,
  useNotice,
} from "@/lib/dialog";

import "../teacher.css";
import "../classes/classes-heading.css";
import "./subject-arrangement.css";

type Subject = {
  id: string;
  name: string;
};

type ResponseData = {
  subjects: Subject[];
  canArrange: boolean;
  scope: "personal";
  className: string;
  classCount: number;
  subjectCount: number;
};

type PopupProps = {
  onClose: () => void;
};

export function SubjectArrangementPopup({
  onClose,
}: PopupProps) {
  const confirm = useConfirm();
  const showNotice = useNotice();

  const [items, setItems] = useState<Subject[]>([]);
  const [original, setOriginal] = useState<Subject[]>([]);
  const [classCount, setClassCount] = useState(0);
  const [canArrange, setCanArrange] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);

  const modalRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);

  const dirty =
    items.length !== original.length ||
    items.some(
      (subject, index) =>
        subject.id !== original[index]?.id
    );

  useEffect(() => {
    const controller = new AbortController();

    setLoading(true);
    setError("");
    setCanArrange(false);

    fetch("/api/teacher/subject-arrangement", {
      cache: "no-store",
      credentials: "same-origin",
      signal: controller.signal,
    })
      .then(async (response) => {
        const data = await response.json();

        if (!response.ok) {
          throw new Error(
            data.error || "Could not load subjects."
          );
        }

        return data as ResponseData;
      })
      .then((data) => {
        if (controller.signal.aborted) return;

        setItems(data.subjects ?? []);
        setOriginal(data.subjects ?? []);
        setClassCount(data.classCount ?? 0);
        setCanArrange(data.canArrange === true);
      })
      .catch((err) => {
        if (controller.signal.aborted) return;

        setError(
          err instanceof Error
            ? err.message
            : "Could not load subjects."
        );
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      });

    return () => controller.abort();
  }, [retry]);

  useEffect(() => {
    const previousFocus =
      document.activeElement as HTMLElement | null;

    const previousOverflow =
      document.body.style.overflow;

    document.body.style.overflow = "hidden";

    const frame = requestAnimationFrame(() => {
      closeRef.current?.focus();
    });

    return () => {
      cancelAnimationFrame(frame);
      document.body.style.overflow = previousOverflow;
      previousFocus?.focus();
    };
  }, []);

  useEffect(() => {
    if (!dirty) return;

    function warn(event: BeforeUnloadEvent) {
      event.preventDefault();
      event.returnValue = "";
    }

    window.addEventListener("beforeunload", warn);

    return () => {
      window.removeEventListener("beforeunload", warn);
    };
  }, [dirty]);

  async function closePopup() {
    if (saving || confirming) return;

    if (!dirty) {
      onClose();
      return;
    }

    setConfirming(true);

    try {
      const discard = await confirm({
        title: "Unsaved arrangement",
        message:
          "You have unsaved changes to your subject arrangement. Do you want to discard them?",
        confirmText: "Discard changes",
        cancelText: "Keep editing",
        danger: true,
      });

      if (discard) {
        onClose();
      }
    } finally {
      setConfirming(false);
    }
  }

  function moveSubject(
    subjectId: string,
    direction: -1 | 1
  ) {
    if (
      saving ||
      loading ||
      confirming ||
      !canArrange
    ) {
      return;
    }

    setItems((previous) => {
      const index = previous.findIndex(
        (subject) => subject.id === subjectId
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
      !canArrange ||
      !dirty ||
      saving ||
      loading ||
      confirming
    ) {
      return;
    }

    setSaving(true);
    setError("");

    try {
      const response = await fetch(
        "/api/teacher/subject-arrangement",
        {
          method: "POST",
          credentials: "same-origin",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            order: items.map((subject) => subject.id),
          }),
        }
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(
          data.error || "Could not save subject order."
        );
      }
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : "Could not save subject order.";

      setError(message);
      setConfirming(true);

      try {
        await showNotice({
          title: "Unable to save arrangement",
          message,
          kind: "err",
          buttonText: "Okay",
        });
      } finally {
        setConfirming(false);
        setSaving(false);
      }

      return;
    }

    setOriginal([...items]);
    setSaving(false);
    onClose();

    await showNotice({
      title: "Arrangement saved",
      message:
        "Your personal subject arrangement has been saved successfully.",
      kind: "ok",
      buttonText: "Done",
    });
  }

  return createPortal(
    <div className="tch-na-overlay">
      <div
        ref={modalRef}
        className="tch-na-modal is-arranging tch-sa-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="tch-sa-title"
        onKeyDown={(event) => {
          if (confirming) return;

          if (event.key === "Escape") {
            event.preventDefault();
            void closePopup();
            return;
          }

          if (event.key !== "Tab") return;

          const controls = Array.from(
            modalRef.current?.querySelectorAll<HTMLElement>(
              'button:not(:disabled), [tabindex="0"]'
            ) ?? []
          );

          const first = controls[0];
          const last = controls[controls.length - 1];

          if (!first || !last) {
            event.preventDefault();
            return;
          }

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
            <span
              className="tch-na-heading-icon"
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

            <div>
              <h2 id="tch-sa-title">
                Arrange Subjects
              </h2>

              <p>Your personal subject order</p>
            </div>
          </div>

          <button
            ref={closeRef}
            className="tch-na-close"
            type="button"
            aria-label="Close subject arrangement"
            disabled={saving || confirming}
            onClick={() => void closePopup()}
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

        <div
          className="tch-na-body"
          aria-busy={loading}
        >
          {error && (
            <div className="tch-na-error" role="alert">
              {error}
            </div>
          )}

          {loading ? (
            <div
              className="tch-na-loading"
              role="status"
            >
              Loading your subjects...
            </div>
          ) : (
            <>
              <div className="tch-na-summary">
                <div>
                  <strong>All assigned classes</strong>

                  <span>
                    {classCount} class
                    {classCount === 1 ? "" : "es"}
                    {" · "}
                    {items.length} subject
                    {items.length === 1 ? "" : "s"}
                  </span>
                </div>

                <span className="tch-sa-personal">
                  Personal
                </span>
              </div>

              <div className="tch-na-info">
                <span aria-hidden="true">ⓘ</span>

                <p>
                  Arrange your preferred subject order
                  across your assigned classes.
                  Subjects unavailable in a particular
                  class will be skipped. This does not
                  affect the admin or other teachers.
                </p>
              </div>

              {error && !canArrange ? (
                <div className="tch-sa-retry">
                  <button
                    type="button"
                    className="tch-na-btn secondary"
                    onClick={() =>
                      setRetry((value) => value + 1)
                    }
                  >
                    Try again
                  </button>
                </div>
              ) : items.length === 0 ? (
                <div className="tch-na-empty">
                  You do not have any assigned subjects
                  to arrange yet.
                </div>
              ) : (
                <div
                  className="tch-na-list"
                  aria-label="Personal subject order"
                >
                  {items.map((subject, index) => (
                    <article
                      key={subject.id}
                      className="tch-na-row tch-sa-row"
                    >
                      <span className="tch-na-position">
                        {index + 1}
                      </span>

                      <div className="tch-na-student">
                        <strong>{subject.name}</strong>
                      </div>

                      <div className="tch-na-movement">
                        <button
                          type="button"
                          className="tch-na-arrow"
                          title="Move up"
                          aria-label={`Move ${subject.name} up`}
                          disabled={
                            saving ||
                            confirming ||
                            !canArrange ||
                            index === 0
                          }
                          onClick={() =>
                            moveSubject(subject.id, -1)
                          }
                        >
                          <Arrow direction="up" />
                        </button>

                        <button
                          type="button"
                          className="tch-na-arrow"
                          title="Move down"
                          aria-label={`Move ${subject.name} down`}
                          disabled={
                            saving ||
                            confirming ||
                            !canArrange ||
                            index === items.length - 1
                          }
                          onClick={() =>
                            moveSubject(subject.id, 1)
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
          {!loading && canArrange && (
            <div
              className={`tch-na-status ${
                dirty ? "is-dirty" : ""
              }`}
              aria-live="polite"
            >
              <span />

              {dirty
                ? "Unsaved changes"
                : "No unsaved changes"}
            </div>
          )}

          <div className="tch-na-actions">
            <button
              type="button"
              className="tch-na-btn secondary"
              disabled={saving || confirming}
              onClick={() => void closePopup()}
            >
              Cancel
            </button>

            <button
              type="button"
              className="tch-na-btn primary"
              disabled={
                loading ||
                saving ||
                confirming ||
                !canArrange ||
                !dirty
              }
              onClick={() => void saveOrder()}
            >
              {saving ? "Saving..." : "Save order"}
            </button>
          </div>
        </footer>
      </div>
    </div>,
    document.body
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

/*
 * Reusable trigger for My Classes.
 * Uses the existing DKPS DialogProvider.
 */

export function SubjectArrangementButton({
  disabled = false,
}: {
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <button
        type="button"
        className="tch-subject-arrange-link"
        aria-haspopup="dialog"
        aria-expanded={open}
        disabled={disabled || open}
        onClick={() => setOpen(true)}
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
      </button>

      {open && (
        <SubjectArrangementPopup
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}

/*
 * Legacy route retained for existing links.
 */

export default function SubjectArrangementPage() {
  return (
    <DialogProvider>
      <SubjectArrangementContent />
    </DialogProvider>
  );
}

function SubjectArrangementContent() {
  return (
    <div className="tch">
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
        </div>
      </header>

      <main className="tch-main tch-sa-fallback">
        <Link
          href="/teacher/classes"
          className="tch-link tch-back"
        >
          ← Back to my classes
        </Link>

        <section className="tch-card tch-sa-fallback-card">
          <h1>Subject Arrangement</h1>

          <p className="tch-muted">
            Manage your personal subject order across
            your assigned classes.
          </p>

          <SubjectArrangementButton />
        </section>
      </main>
    </div>
  );
}
