export type TeacherMePayload = {
  teacher?: { name?: string; email?: string };
  classes?: unknown[];
  error?: string;
};
type TeacherMeResult = { ok: boolean; status: number; data: TeacherMePayload };

let pendingTeacherMe: Promise<TeacherMeResult> | null = null;

/** Deduplicate the dashboard and mobile-nav session check when they mount together. */
export function fetchTeacherMe(): Promise<TeacherMeResult> {
  if (!pendingTeacherMe) {
    pendingTeacherMe = fetch("/api/teacher/me", {
      credentials: "same-origin",
      cache: "no-store",
    })
      .then(async (response) => ({
        ok: response.ok,
        status: response.status,
        data: (await response.json().catch(() => ({}))) as TeacherMePayload,
      }))
      .finally(() => {
        pendingTeacherMe = null;
      });
  }
  return pendingTeacherMe;
}

export function announceTeacherAuth(email: string | null) {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent("dkps:teacher-auth", { detail: { email } }));
}
