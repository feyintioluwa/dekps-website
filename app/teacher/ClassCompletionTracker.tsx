"use client";

import ContentDialog from "@/lib/ContentDialog";
import TeacherProgressCard from "./TeacherProgressCard";
import {
  useMemo,
  useState,
  useSyncExternalStore,
} from "react";

type Subject = {
  id: string;
  name: string;
};

type ClassCard = {
  id: string;
  name: string;
  subjects: Subject[];
};

export type CompletionItem = {
  classId: string;
  subjectId: string;
  completed: number;
  required: number;
  remaining: number;
  percentage: number;
};

type Props = {
  classes: ClassCard[];
  completion: CompletionItem[];
  loading?: boolean;
  error?: boolean;
  noActiveTerm?: boolean;
  onRetry?:()=>void;
};

type Filter = "pending" | "completed" | "all";

const RING_RADIUS = 36;
const RING_LENGTH = 2 * Math.PI * RING_RADIUS;

const DESKTOP_QUERY = "(min-width: 1024px)";

function subscribeDesktop(callback: () => void) {
  const media = window.matchMedia(DESKTOP_QUERY);
  media.addEventListener("change", callback);

  return () =>
    media.removeEventListener("change", callback);
}

function getDesktopSnapshot() {
  return window.matchMedia(DESKTOP_QUERY).matches;
}

function getServerSnapshot() {
  return false;
}

function safeCount(value: number): number {
  return Number.isFinite(value)
    ? Math.max(0, Math.floor(value))
    : 0;
}

function calculatePercentage(
  completed: number,
  required: number
): number {
  if (required <= 0 || completed <= 0) return 0;
  if (completed >= required) return 100;

  return Math.min(
    99,
    Math.max(1, Math.round((completed / required) * 100))
  );
}

export default function ClassCompletionTracker({
  classes,
  completion,
  loading = false,
  error = false,
  noActiveTerm = false,
  onRetry,
}: Props) {
  const [filter, setFilter] = useState<Filter>("pending");
  const [search, setSearch] = useState("");
  const [expanded, setExpanded] = useState(false);
  const [detailsOpen,setDetailsOpen]=useState(false);

  const isDesktop = useSyncExternalStore(
    subscribeDesktop,
    getDesktopSnapshot,
    getServerSnapshot
  );

  const previewCount = isDesktop ? 4 : 2;

  const items = useMemo(() => {
    const classNames = new Map(
      classes.map((item) => [item.id, item.name])
    );

    const subjectNames = new Map<string, string>();

    for (const item of classes) {
      for (const subject of item.subjects) {
        subjectNames.set(
          `${item.id}|${subject.id}`,
          subject.name
        );
      }
    }

    return completion.map((item) => {
      const required = safeCount(item.required);
      const completed = Math.min(
        required,
        safeCount(item.completed)
      );
      const remaining = required - completed;

      return {
        ...item,
        required,
        completed,
        remaining,
        percentage: calculatePercentage(
          completed,
          required
        ),
        className:
          classNames.get(item.classId) ??
          "Assigned Class",
        subjectName:
          subjectNames.get(
            `${item.classId}|${item.subjectId}`
          ) ?? "Assigned Subject",
        isComplete:
          required > 0 && remaining === 0,
      };
    });
  }, [classes, completion]);

  const completedCount = items.filter(
    (item) => item.isComplete
  ).length;

  const pendingCount =
    items.length - completedCount;

  const totalRequired = items.reduce(
    (total, item) => total + item.required,
    0
  );

  const totalCompleted = items.reduce(
    (total, item) => total + item.completed,
    0
  );

  const totalRemaining = Math.max(
    0,
    totalRequired - totalCompleted
  );

  const overallPercentage = calculatePercentage(
    totalCompleted,
    totalRequired
  );

  const filteredItems = useMemo(() => {
    const query = search.trim().toLowerCase();

    return items.filter((item) => {
      if (filter === "pending" && item.isComplete)
        return false;

      if (filter === "completed" && !item.isComplete)
        return false;

      if (!query) return true;

      return `${item.subjectName} ${item.className}`
        .toLowerCase()
        .includes(query);
    });
  }, [items, filter, search]);

  const visibleItems = expanded
    ? filteredItems
    : filteredItems.slice(0, previewCount);

  function changeFilter(next: Filter) {
    setFilter(next);
    setExpanded(false);
  }

  return (<>
    <TeacherProgressCard title="Score Entry Progress" description="Saved marks for your assigned subjects" completed={totalCompleted} required={totalRequired} loading={loading} error={error?"Could not load progress.":""} empty={noActiveTerm?"No active academic term.":"No required scores yet."} detail={totalRequired>0?`${completedCount} of ${items.length} class-subject groups completed`:undefined} onRetry={onRetry} onOpen={()=>{setExpanded(false);setDetailsOpen(true);}}/>
    {detailsOpen&&<ContentDialog title="Score Entry Progress" description="Saved assessment marks by assigned class and subject." wide onClose={()=>setDetailsOpen(false)}>
    <section
      className="tch-completion tch2-score-dialog"
      aria-labelledby="tch-completion-title"
    >
      <div className="tch-completion-header">
        <div>
          <h2 id="tch-completion-title">
            Score Entry Progress
          </h2>

          <p>
            Track saved assessment marks for your
            assigned subjects and classes.
          </p>
        </div>

        {!loading &&
          !error &&
          !noActiveTerm &&
          items.length > 0 && (
            <span className="tch-completion-summary">
              {completedCount} of {items.length} completed
            </span>
          )}
      </div>

      {loading ? (
        <p className="tch-completion-message">
          Loading score completion...
        </p>
      ) : error ? (
        <p
          className="tch-completion-message"
          role="alert"
        >
          Completion data is currently unavailable.
        </p>
      ) : noActiveTerm ? (
        <p className="tch-completion-message">
          No active academic term.
        </p>
      ) : items.length === 0 ? (
        <p className="tch-completion-message">
          No assigned subjects to track yet.
        </p>
      ) : (
        <>
          <div className="tch-completion-overview">
            <div className="tch-completion-overview-top">
              <div>
                <span className="tch-completion-eyebrow">
                  Overall completion
                </span>

                <strong
                  className="tch-completion-overall-value"
                  style={{ display: "block", marginBottom: 14 }}
                >
                  {overallPercentage}%
                </strong>
              </div>

              <div className="tch-completion-overview-counts">
                <span>
                  <strong>{completedCount}</strong>{" "}
                  completed
                </span>

                <span>
                  <strong>{pendingCount}</strong>{" "}
                  remaining
                </span>
              </div>
            </div>

            <div
              className="tch-completion-overall-track"
              role="progressbar"
              aria-label="Overall score entry progress"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={overallPercentage}
              aria-valuetext={
                `${totalCompleted} of ${totalRequired} ` +
                "required score entries saved"
              }
              style={{ marginBottom: 12 }}
            >
              <div
                className="tch-completion-overall-fill"
                style={{
                  width: `${overallPercentage}%`,
                }}
              />
            </div>

            <p
              className="tch-completion-overview-note"
              style={{ marginTop: 8 }}
            >
              {totalRequired > 0 ? (
                <>
                  <strong>{totalCompleted}</strong>
                  {" of "}
                  <strong>{totalRequired}</strong>
                  {" required score entries saved"}
                  {" · "}
                  {totalRemaining} remaining.
                </>
              ) : (
                "No required score entries yet."
              )}
            </p>
          </div>

          <div className="tch-completion-controls">
            <div
              className="tch-completion-filters"
              role="group"
              aria-label="Filter score entry progress"
            >
              <button
                type="button"
                className={
                  filter === "pending" ? "is-active" : ""
                }
                aria-pressed={filter === "pending"}
                onClick={() => changeFilter("pending")}
              >
                Pending ({pendingCount})
              </button>

              <button
                type="button"
                className={
                  filter === "completed" ? "is-active" : ""
                }
                aria-pressed={filter === "completed"}
                onClick={() => changeFilter("completed")}
              >
                Completed ({completedCount})
              </button>

              <button
                type="button"
                className={
                  filter === "all" ? "is-active" : ""
                }
                aria-pressed={filter === "all"}
                onClick={() => changeFilter("all")}
              >
                All ({items.length})
              </button>
            </div>

            <label className="tch-completion-search">
              <span className="tch-completion-sr-only">
                Search subjects or classes
              </span>

              <input
                type="search"
                value={search}
                onChange={(event) => {
                  setSearch(event.target.value);
                  setExpanded(false);
                }}
                placeholder="Search subject or class..."
              />
            </label>
          </div>

          {filteredItems.length === 0 ? (
            <div className="tch-completion-empty">
              {search.trim()
                ? "No subjects or classes match your search."
                : filter === "completed"
                  ? "No completed subjects yet."
                  : filter === "pending"
                    ? "All assigned subjects are completed."
                    : "No subjects available."}
            </div>
          ) : (
            <>
              <div
                id="tch-completion-subjects"
                className="tch-completion-list"
                style={
                  isDesktop
                    ? {
                        gridTemplateColumns: `repeat(${Math.min(
                          4,
                          visibleItems.length
                        )}, minmax(0, 1fr))`,
                      }
                    : undefined
                }
              >
                {visibleItems.map((item) => {
                  const percent = item.percentage;

                  const status = item.isComplete
                    ? "is-complete"
                    : percent === 0
                      ? "is-not-started"
                      : "is-progress";

                  const offset =
                    RING_LENGTH *
                    (1 - percent / 100);

                  return (
                    <article
                      className={`tch-completion-item ${status}`}
                      key={`${item.classId}|${item.subjectId}`}
                    >
                      <div
                        className="tch-completion-ring"
                        role="progressbar"
                        aria-label={`${item.subjectName} in ${item.className}`}
                        aria-valuemin={0}
                        aria-valuemax={100}
                        aria-valuenow={percent}
                      >
                        <svg
                          viewBox="0 0 90 90"
                          aria-hidden="true"
                          focusable="false"
                        >
                          <circle
                            className="tch-completion-ring-track"
                            cx="45"
                            cy="45"
                            r={RING_RADIUS}
                          />

                          {percent > 0 && (
                            <circle
                              className="tch-completion-ring-fill"
                              cx="45"
                              cy="45"
                              r={RING_RADIUS}
                              strokeDasharray={RING_LENGTH}
                              strokeDashoffset={offset}
                              transform="rotate(-90 45 45)"
                            />
                          )}
                        </svg>

                        <strong
                          className="tch-completion-percent"
                          aria-hidden="true"
                        >
                          {percent}%
                        </strong>
                      </div>

                      <div className="tch-completion-item-info">
                        <h3>{item.subjectName}</h3>
                        <p>{item.className}</p>
                      </div>

                      <div className="tch-completion-footer">
                        <span>
                          {item.completed}/{item.required} entered
                        </span>

                        <span
                          className={
                            item.isComplete
                              ? "tch-completion-done"
                              : "tch-completion-remaining"
                          }
                        >
                          {item.required === 0
                            ? "No required scores yet"
                            : item.isComplete
                              ? "Completed"
                              : `${item.remaining} remaining`}
                        </span>
                      </div>
                    </article>
                  );
                })}
              </div>

              {filteredItems.length > previewCount && (
                <button
                  type="button"
                  className="tch-completion-more"
                  aria-expanded={expanded}
                  aria-controls="tch-completion-subjects"
                  onClick={() =>
                    setExpanded((value) => !value)
                  }
                >
                  {expanded
                    ? "Show less"
                    : `View all ${filteredItems.length} subjects`}

                  <svg
                    className={
                      expanded
                        ? "tch-completion-chevron is-expanded"
                        : "tch-completion-chevron"
                    }
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <path d="m6 9 6 6 6-6" />
                  </svg>
                </button>
              )}
            </>
          )}
        </>
      )}
    </section></ContentDialog>}
  </>);
}