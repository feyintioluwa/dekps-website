import { NextResponse } from "next/server";
import { getTeacher, teacherDenied } from "@/lib/teacher";

export async function GET(request: Request) {
  const t = await getTeacher();

  if (t.status !== "ok") {
    return teacherDenied(t.status);
  }

  const classId =
    new URL(request.url).searchParams.get("classId") ?? "";

  if (!t.allowedClassIds.includes(classId)) {
    return NextResponse.json(
      { error: "You do not have access to that class." },
      { status: 403 }
    );
  }

  const [studentsResult, orderResult] = await Promise.all([
    t.db
      .from("students")
      .select("id,login_id,name,display_order")
      .eq("class_id", classId)
      .eq("is_active", true)
      .order("display_order", {
        ascending: true,
        nullsFirst: false,
      })
      .order("name", { ascending: true })
      .order("id", { ascending: true }),

    t.db
      .from("teacher_student_order")
      .select("student_id,position")
      .eq("teacher_id", t.teacher.id)
      .eq("class_id", classId)
      .order("position", { ascending: true }),
  ]);

  if (studentsResult.error || orderResult.error) {
    console.error(
      "teacher/students failed:",
      studentsResult.error?.message ??
        orderResult.error?.message
    );

    return NextResponse.json(
      { error: "Could not load the students." },
      { status: 500 }
    );
  }

  const positions = new Map<string, number>(
    (orderResult.data ?? []).map((row) => [
      row.student_id,
      row.position,
    ])
  );

  const students = [...(studentsResult.data ?? [])];

  // Personal arrangement takes priority.
  // Students without a personal position retain
  // their existing class order.
  students.sort((a, b) => {
    const positionA = positions.get(a.id);
    const positionB = positions.get(b.id);

    if (positionA !== undefined && positionB !== undefined) {
      return positionA - positionB;
    }

    if (positionA !== undefined) return -1;
    if (positionB !== undefined) return 1;

    return 0;
  });

  return NextResponse.json({
    students,
    canArrange: true,
  });
}

export async function POST(request: Request) {
  const t = await getTeacher();

  if (t.status !== "ok") {
    return teacherDenied(t.status);
  }

  const body: unknown = await request
    .json()
    .catch(() => null);

  if (!body || typeof body !== "object") {
    return NextResponse.json(
      { error: "Invalid arrangement." },
      { status: 400 }
    );
  }

  const { classId, studentIds } = body as {
    classId?: unknown;
    studentIds?: unknown;
  };

  if (
    typeof classId !== "string" ||
    !Array.isArray(studentIds) ||
    !studentIds.every((id) => typeof id === "string") ||
    new Set(studentIds).size !== studentIds.length
  ) {
    return NextResponse.json(
      { error: "Invalid arrangement." },
      { status: 400 }
    );
  }

  // Both class teachers and subject teachers may
  // arrange students in their assigned classes.
  if (!t.allowedClassIds.includes(classId)) {
    return NextResponse.json(
      { error: "You do not have access to that class." },
      { status: 403 }
    );
  }

  const { data: current, error: currentError } =
    await t.db
      .from("students")
      .select("id")
      .eq("class_id", classId)
      .eq("is_active", true);

  if (currentError) {
    return NextResponse.json(
      { error: "Could not verify the class list." },
      { status: 500 }
    );
  }

  const expected = new Set(
    (current ?? []).map((student) => student.id)
  );

  if (
    expected.size !== studentIds.length ||
    !studentIds.every((id) => expected.has(id))
  ) {
    return NextResponse.json(
      {
        error:
          "The class list has changed. Reload and try again.",
      },
      { status: 409 }
    );
  }

  // Save only this teacher's personal arrangement.
  // The existing shared student order is untouched.
  const { error } = await t.db.rpc(
    "dkps_save_teacher_student_order",
    {
      p_teacher_id: t.teacher.id,
      p_class_id: classId,
      p_student_ids: studentIds,
    }
  );

  if (error) {
    console.error(
      "teacher/students arrange failed:",
      error.message
    );

    if (error.message.includes("Student list changed")) {
      return NextResponse.json(
        {
          error:
            "The class list has changed. Reload and try again.",
        },
        { status: 409 }
      );
    }

    if (
      error.message.includes("Class access denied") ||
      error.message.includes("Teacher account unavailable")
    ) {
      return NextResponse.json(
        { error: "You do not have access to that class." },
        { status: 403 }
      );
    }

    return NextResponse.json(
      {
        error:
          "Could not save your personal student arrangement. Please try again.",
      },
      { status: 500 }
    );
  }

  return NextResponse.json({ ok: true });
}
