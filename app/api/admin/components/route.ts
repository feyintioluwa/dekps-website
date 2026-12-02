// DKPS partial publication integration v1
import { publicationLockColumns, type PublicationResultRow } from "@/lib/publication-staging-server";
import { buildPublicationLocks, isPublishedSubject } from "@/lib/publication-locks";
import { NextResponse } from "next/server";
import { adminClient } from "@/lib/admin";
import { componentScoringEnabled } from "@/lib/component-scoring-server";
import { isUuid } from "@/lib/cbt-types";
import type { WorkbookRow } from "@/lib/component-workbook";

const fail = (error: string, status = 400) =>
  NextResponse.json({ error }, { status });

export async function GET(req: Request) {
  const c = adminClient(req);

  if ("error" in c)
    return fail(
      c.error ?? "Admin authentication failed.",
      c.status ?? 500
    );

  if (!componentScoringEnabled())
    return fail("Component scoring is not enabled.", 404);

  const u = new URL(req.url),
    term = u.searchParams.get("termId"),
    classId = u.searchParams.get("classId"),
    planId = u.searchParams.get("planId");

  if (!isUuid(term) || !isUuid(classId))
    return fail("Choose one class and a term.");

  const db = c.sb;

  const plans = await db
    .from("dkps_score_plans")
    .select("id,subject_id")
    .eq("term_id", term)
    .eq("class_id", classId)
    .eq("enabled", true);

  if (plans.error) return fail(plans.error.message, 500);

  if (!planId) {
    const ids = (plans.data ?? []).map((p) => p.subject_id);

    if (!ids.length)
      return NextResponse.json({ plans: [] });

    const names = await db
      .from("subjects")
      .select("id,name")
      .in("id", ids);

    if (names.error)
      return fail(names.error.message, 500);

    return NextResponse.json({
      plans: (plans.data ?? []).map((p) => ({
        id: p.id,
        name:
          names.data?.find((s) => s.id === p.subject_id)
            ?.name ?? "Subject",
      })),
    });
  }

  const plan = plans.data?.find((p) => p.id === planId);

  if (!plan)
    return fail("Scoring plan unavailable.", 404);

  const [fields, roster, termState, sub] =
    await Promise.all([
      db
        .from("dkps_score_plan_components")
        .select("component,max_score")
        .eq("plan_id", planId)
        .eq("source", "manual"),

      db
        .from("students")
        .select("id,login_id,name")
        .eq("class_id", classId)
        .eq("is_active", true)
        .order("name")
        .order("id")
        .limit(1000),

      db
        .from("terms")
        .select("is_active,is_locked")
        .eq("id", term)
        .single(),

      db
        .from("score_submissions")
        .select("status")
        .eq("term_id", term)
        .eq("class_id", classId)
        .eq("subject_id", plan.subject_id)
        .in("status", ["pending", "approved"]),
    ]);

  if (
    fields.error ||
    roster.error ||
    termState.error ||
    sub.error
  )
    return fail("Could not load workbook data.", 500);

  if ((roster.data ?? []).length >= 1000)
    return fail(
      "Roster too large for a single workbook.",
      409
    );

  const students = roster.data ?? [],
    ids = students.map((s) => s.id);

  const electives: {
    student_id: string;
    subject_id: string;
  }[] = [];

  const marks: {
    student_id: string;
    component: string;
    score: number;
  }[] = [];

  const publishedRows: PublicationResultRow[] = [];

  for (let offset = 0; ids.length; offset += 500) {
    const r = await db
      .from("student_subjects")
      .select("student_id,subject_id")
      .in("student_id", ids)
      .order("student_id")
      .order("subject_id")
      .range(offset, offset + 499);

    if (r.error) return fail(r.error.message, 500);

    electives.push(...(r.data ?? []));

    if ((r.data ?? []).length < 500) break;
  }

  for (let offset = 0; ids.length; offset += 500) {
    const r = await db
      .from("dkps_component_scores")
      .select("student_id,component,score")
      .eq("plan_id", planId)
      .in("student_id", ids)
      .order("student_id")
      .order("component")
      .range(offset, offset + 499);

    if (r.error) return fail(r.error.message, 500);

    marks.push(...(r.data ?? []));

    if ((r.data ?? []).length < 500) break;
  }

  for (
    let offset = 0;
    students.length;
    offset += 500
  ) {
    const r = await db
      .from("student_results").select(publicationLockColumns())
      .eq("term_id", term)
      .in(
        "login_id",
        students.map((s) => s.login_id)
      )
      .order("login_id").range(offset, offset+499).returns<PublicationResultRow[]>();

    if (r.error) return fail(r.error.message, 500);

    publishedRows.push(...(r.data ?? []));

    if ((r.data ?? []).length < 500) break;
  }

  const publicationLocks = buildPublicationLocks(publishedRows);
  const rows: WorkbookRow[] = [];

  for (const s of students) {
    const mine = electives.filter(
      (e) => e.student_id === s.id
    );

    if (
      isPublishedSubject(publicationLocks, s.login_id, plan.subject_id) ||
      (mine.length &&
        !mine.some(
          (e) => e.subject_id === plan.subject_id
        ))
    )
      continue;

    for (const f of fields.data ?? [])
      rows.push({
        studentId: s.id,
        loginId: s.login_id,
        name: s.name,
        component: f.component,
        max: f.max_score,
        original:
          marks.find(
            (m) =>
              m.student_id === s.id &&
              m.component === f.component
          )?.score ?? null,
      });
  }

  return NextResponse.json({
    rows,
    locked:
      !termState.data?.is_active ||
      !!termState.data?.is_locked ||
      !!sub.data?.length,
  });
}

export async function POST(req: Request) {
  const c = adminClient(req);

  if ("error" in c)
    return fail(
      c.error ?? "Admin authentication failed.",
      c.status ?? 500
    );

  if (!componentScoringEnabled())
    return fail("Component scoring is not enabled.", 404);

  const b = await req.json().catch(() => null);

  if (
    !b ||
    !isUuid(b.planId) ||
    !Array.isArray(b.rows) ||
    b.rows.length < 1 ||
    b.rows.length > 400
  )
    return fail("Select 1–400 workbook changes.");

  const r = await c.sb.rpc(
    "dkps_admin_import_components",
    {
      p_plan: b.planId,
      p_rows: b.rows,
    }
  );

  if (r.error)
    return fail(r.error.message, 409);

  return NextResponse.json({
    saved: Number(r.data ?? 0),
  });
}