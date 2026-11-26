import { NextResponse } from "next/server";
import { getTeacher, teacherDenied } from "@/lib/teacher";

type Named = {
  id: string;
  name: string;
};

export async function GET() {
  const t = await getTeacher();

  if (t.status !== "ok") {
    return teacherDenied(t.status);
  }

  const {
    db,
    teacher,
    classTeacherIds,
    subjectLinks,
    allowedClassIds,
  } = t;

  const identity = {
    id: teacher.id,
    name: teacher.name,
    email: teacher.email,
  };

  if (allowedClassIds.length === 0) {
    return NextResponse.json({
      teacher: identity,
      classes: [],
    });
  }

  const [
    classes,
    subjects,
    classSubjects,
    students,
    allPositions,
    personalPositions,
  ] = await Promise.all([
    db
      .from("classes")
      .select("id, name, sort_order")
      .in("id", allowedClassIds)
      .order("sort_order"),

    db
      .from("subjects")
      .select("id, name")
      .order("name"),

    // Class teachers see every subject in their class.
    classTeacherIds.length
      ? db
          .from("class_subjects")
          .select("class_id, subject_id")
          .in("class_id", classTeacherIds)
      : Promise.resolve({
          data: [] as {
            class_id: string;
            subject_id: string;
          }[],
          error: null,
        }),

    db
      .from("students")
      .select("class_id")
      .in("class_id", allowedClassIds)
      .eq("is_active", true),

    // Existing school-wide class subject arrangement.
    db
      .from("class_subjects")
      .select("class_id, subject_id, position")
      .in("class_id", allowedClassIds),

    // Personal global subject arrangement.
    db
      .from("teacher_global_subject_order")
      .select("subject_id, position")
      .eq("teacher_id", teacher.id),
  ]);

  if (
    classes.error ||
    subjects.error ||
    classSubjects.error ||
    students.error ||
    allPositions.error ||
    personalPositions.error
  ) {
    console.error("teacher/me failed", {
      classes: classes.error,
      subjects: subjects.error,
      classSubjects: classSubjects.error,
      students: students.error,
      allPositions: allPositions.error,
      personalPositions: personalPositions.error,
    });

    return NextResponse.json(
      {
        error: "Something went wrong. Please try again.",
      },
      { status: 500 }
    );
  }

  const subjectName = new Map(
    ((subjects.data ?? []) as Named[]).map((s) => [
      s.id,
      s.name,
    ])
  );

  const sharedOrder = new Map(
    (allPositions.data ?? []).map((x) => [
      `${x.class_id}|${x.subject_id}`,
      x.position,
    ])
  );

  const personalOrder = new Map(
    (personalPositions.data ?? []).map((x) => [
      x.subject_id,
      x.position,
    ])
  );

  const counts = new Map<string, number>();

  for (const s of (students.data ?? []) as {
    class_id: string;
  }[]) {
    counts.set(
      s.class_id,
      (counts.get(s.class_id) ?? 0) + 1
    );
  }

  const result = ((classes.data ?? []) as Named[]).map(
    (c) => {
      const isClassTeacher = classTeacherIds.includes(
        c.id
      );

      const ids = new Set<string>(
        isClassTeacher
          ? (
              (classSubjects.data ?? []) as {
                class_id: string;
                subject_id: string;
              }[]
            )
              .filter((r) => r.class_id === c.id)
              .map((r) => r.subject_id)
          : []
      );

      // Include only subjects assigned to this teacher.
      for (const link of subjectLinks) {
        if (link.class_id === c.id) {
          ids.add(link.subject_id);
        }
      }

      const orderedSubjects = [...ids]
        .map((id) => ({
          id,
          name: subjectName.get(id) ?? "Subject",
        }))
        .sort((a, b) => {
          const pa = personalOrder.get(a.id);
          const pb = personalOrder.get(b.id);

          // Saved personal subjects come first.
          if (pa != null && pb != null) {
            if (pa !== pb) return pa - pb;
          }

          if (pa != null && pb == null) return -1;
          if (pa == null && pb != null) return 1;

          // Subjects without personal positions retain
          // the school's existing class arrangement.
          const sa =
            sharedOrder.get(`${c.id}|${a.id}`) ??
            Number.MAX_SAFE_INTEGER;

          const sb =
            sharedOrder.get(`${c.id}|${b.id}`) ??
            Number.MAX_SAFE_INTEGER;

          if (sa !== sb) return sa - sb;

          // Stable fallback for unarranged subjects.
          return (
            a.name.localeCompare(b.name) ||
            a.id.localeCompare(b.id)
          );
        });

      return {
        id: c.id,
        name: c.name,
        isClassTeacher,
        studentCount: counts.get(c.id) ?? 0,
        subjects: orderedSubjects,
      };
    }
  );

  return NextResponse.json({
    teacher: identity,
    classes: result,
  });
}