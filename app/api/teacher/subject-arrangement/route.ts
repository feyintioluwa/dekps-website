import { NextResponse } from "next/server";
import { getTeacher, teacherDenied } from "@/lib/teacher";

type SubjectOption = {
  id: string;
  name: string;
};

type TeacherContext = Extract<
  Awaited<ReturnType<typeof getTeacher>>,
  { status: "ok" }
>;

/**
 * Return all eligible subjects across the teacher's
 * assigned classes, without duplicate subjects.
 */
async function getEligibleSubjects(
  t: TeacherContext
): Promise<SubjectOption[]> {
  if (!t.allowedClassIds.length) {
    return [];
  }

  const [links, subjects] = await Promise.all([
    t.db
      .from("class_subjects")
      .select("class_id, subject_id, position")
      .in("class_id", t.allowedClassIds)
      .order("position", { ascending: true }),

    t.db
      .from("subjects")
      .select("id, name"),
  ]);

  if (links.error || subjects.error) {
    throw new Error("Could not load assigned subjects.");
  }

  const classTeacherIds = new Set(t.classTeacherIds);

  const assignedSubjects = new Set(
    t.subjectLinks.map(
      (link) => `${link.class_id}:${link.subject_id}`
    )
  );

  const names = new Map(
    (subjects.data ?? []).map(
      (subject) => [subject.id, subject.name]
    )
  );

  const eligible = new Map<string, SubjectOption>();

  for (const link of links.data ?? []) {
    const isClassTeacher = classTeacherIds.has(
      link.class_id
    );

    const isAssignedSubject = assignedSubjects.has(
      `${link.class_id}:${link.subject_id}`
    );

    if (!isClassTeacher && !isAssignedSubject) {
      continue;
    }

    if (eligible.has(link.subject_id)) {
      continue;
    }

    const name = names.get(link.subject_id);

    if (!name) {
      continue;
    }

    eligible.set(link.subject_id, {
      id: link.subject_id,
      name,
    });
  }

  return Array.from(eligible.values());
}

/**
 * Load the teacher's saved global subject order.
 * Newly assigned subjects are appended automatically.
 */
async function getPersonalOrder(
  t: TeacherContext,
  subjects: SubjectOption[]
): Promise<SubjectOption[]> {
  if (!subjects.length) {
    return [];
  }

  const { data, error } = await t.db
    .from("teacher_global_subject_order")
    .select("subject_id, position")
    .eq("teacher_id", t.teacher.id)
    .order("position", { ascending: true });

  if (error) {
    console.error(
      "Could not load personal subject order:",
      error.message
    );

    throw new Error(
      "Could not load your personal subject arrangement."
    );
  }

  const positions = new Map(
    (data ?? []).map(
      (row) => [row.subject_id, row.position]
    )
  );

  const fallback = new Map(
    subjects.map(
      (subject, index) => [subject.id, index]
    )
  );

  return [...subjects].sort((a, b) => {
    const aPosition = positions.get(a.id);
    const bPosition = positions.get(b.id);

    if (
      aPosition !== undefined &&
      bPosition !== undefined
    ) {
      return aPosition - bPosition;
    }

    if (aPosition !== undefined) {
      return -1;
    }

    if (bPosition !== undefined) {
      return 1;
    }

    return (
      (fallback.get(a.id) ?? 0) -
      (fallback.get(b.id) ?? 0)
    );
  });
}

/**
 * GET — Load one personal subject arrangement
 * across all assigned classes.
 */
export async function GET(request: Request) {
  const t = await getTeacher();

  if (t.status !== "ok") {
    return teacherDenied(t.status);
  }

  const classId = new URL(
    request.url
  ).searchParams.get("classId");

  if (
    classId &&
    !t.allowedClassIds.includes(classId)
  ) {
    return NextResponse.json(
      { error: "Access denied." },
      { status: 403 }
    );
  }

  try {
    const eligible = await getEligibleSubjects(t);

    const ordered = await getPersonalOrder(
      t,
      eligible
    );

    return NextResponse.json({
      subjects: ordered,
      canArrange: ordered.length > 0,
      scope: "personal",
      className: "All assigned classes",
      classCount: t.allowedClassIds.length,
      subjectCount: ordered.length,
    });
  } catch (error) {
    console.error(
      "Teacher subject arrangement GET failed:",
      error
    );

    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Could not load subjects.",
      },
      { status: 500 }
    );
  }
}

/**
 * POST — Save one personal subject order.
 *
 * Never modifies class_subjects or another teacher's
 * arrangement.
 */
export async function POST(request: Request) {
  const t = await getTeacher();

  if (t.status !== "ok") {
    return teacherDenied(t.status);
  }

  const body = (await request
    .json()
    .catch(() => null)) as {
    order?: unknown;
    classId?: unknown;
  } | null;

  if (
    !body ||
    !Array.isArray(body.order) ||
    !body.order.every(
      (id) => typeof id === "string"
    ) ||
    new Set(body.order).size !== body.order.length
  ) {
    return NextResponse.json(
      { error: "Invalid subject order." },
      { status: 400 }
    );
  }

  if (
    body.classId !== undefined &&
    (
      typeof body.classId !== "string" ||
      !t.allowedClassIds.includes(body.classId)
    )
  ) {
    return NextResponse.json(
      { error: "Access denied." },
      { status: 403 }
    );
  }

  const given = body.order as string[];

  try {
    const eligible = await getEligibleSubjects(t);

    const expected = new Set(
      eligible.map((subject) => subject.id)
    );

    if (!expected.size) {
      return NextResponse.json(
        {
          error:
            "You do not have any assigned subjects to arrange.",
        },
        { status: 403 }
      );
    }

    if (
      given.length !== expected.size ||
      !given.every((id) => expected.has(id))
    ) {
      return NextResponse.json(
        {
          error:
            "Your assigned subjects have changed. Reload and try again.",
        },
        { status: 409 }
      );
    }

    const { error } = await t.db.rpc(
      "dkps_save_teacher_global_subject_order",
      {
        p_teacher_id: t.teacher.id,
        p_subject_ids: given,
      }
    );

    if (error) {
      console.error(
        "Personal subject arrangement save failed:",
        error.message
      );

      return NextResponse.json(
        {
          error:
            "Could not save your personal subject order.",
        },
        { status: 500 }
      );
    }

    return NextResponse.json({
      ok: true,
      scope: "personal",
      message:
        "Your personal subject order has been saved.",
    });
  } catch (error) {
    console.error(
      "Teacher subject arrangement POST failed:",
      error
    );

    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Could not save subject order.",
      },
      { status: 500 }
    );
  }
}
