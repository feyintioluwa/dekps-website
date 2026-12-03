import type { SupabaseClient } from "@supabase/supabase-js";

type Teacher = { id: string; name: string; email: string };
type Pair = { class_id: string; subject_id: string };
type Named = { id: string; name: string };
type Position = { class_id: string; subject_id: string; position: number | null };
type PersonalPosition = { subject_id: string; position: number };

const pairKey = (classId: string, subjectId: string) => `${classId}|${subjectId}`;

/** Build the small, permission-scoped teacher homepage payload. */
export async function getTeacherHomeData(
  db: SupabaseClient,
  teacher: Teacher,
  classTeacherIds: string[],
  subjectLinks: Pair[],
) {
  const allowedClassIds = [...new Set([...classTeacherIds, ...subjectLinks.map((row) => row.class_id)])];
  if (!allowedClassIds.length) return { teacher, classes: [] };

  const [classes, subjects, students, allPositions, personalPositions] = await Promise.all([
    db.from("classes").select("id, name, sort_order").in("id", allowedClassIds).order("sort_order"),
    db.from("subjects").select("id, name").order("name"),
    db.from("students").select("class_id").in("class_id", allowedClassIds).eq("is_active", true),
    db.from("class_subjects").select("class_id, subject_id, position").in("class_id", allowedClassIds),
    db.from("teacher_global_subject_order").select("subject_id, position").eq("teacher_id", teacher.id),
  ]);

  if (classes.error || subjects.error || students.error || allPositions.error || personalPositions.error) {
    console.error("teacher homepage data failed", {
      classes: classes.error?.message,
      subjects: subjects.error?.message,
      students: students.error?.message,
      allPositions: allPositions.error?.message,
      personalPositions: personalPositions.error?.message,
    });
    throw new Error("Could not load your teacher homepage.");
  }

  const subjectName = new Map(((subjects.data ?? []) as Named[]).map((subject) => [subject.id, subject.name]));
  const sharedOrder = new Map(
    ((allPositions.data ?? []) as Position[]).map((row) => [pairKey(row.class_id, row.subject_id), row.position]),
  );
  const personalOrder = new Map(
    ((personalPositions.data ?? []) as PersonalPosition[]).map((row) => [row.subject_id, row.position]),
  );
  const counts = new Map<string, number>();
  for (const student of (students.data ?? []) as { class_id: string }[]) {
    counts.set(student.class_id, (counts.get(student.class_id) ?? 0) + 1);
  }

  const result = ((classes.data ?? []) as Named[]).map((classRow) => {
    const isClassTeacher = classTeacherIds.includes(classRow.id);
    const ids = new Set<string>(
      isClassTeacher
        ? ((allPositions.data ?? []) as Position[])
            .filter((row) => row.class_id === classRow.id)
            .map((row) => row.subject_id)
        : [],
    );
    for (const link of subjectLinks) {
      if (link.class_id === classRow.id) ids.add(link.subject_id);
    }

    const orderedSubjects = [...ids]
      .map((id) => ({ id, name: subjectName.get(id) ?? "Subject" }))
      .sort((a, b) => {
        const pa = personalOrder.get(a.id);
        const pb = personalOrder.get(b.id);
        if (pa != null && pb != null && pa !== pb) return pa - pb;
        if (pa != null && pb == null) return -1;
        if (pa == null && pb != null) return 1;
        const sa = sharedOrder.get(pairKey(classRow.id, a.id)) ?? Number.MAX_SAFE_INTEGER;
        const sb = sharedOrder.get(pairKey(classRow.id, b.id)) ?? Number.MAX_SAFE_INTEGER;
        return sa - sb || a.name.localeCompare(b.name) || a.id.localeCompare(b.id);
      });

    return {
      id: classRow.id,
      name: classRow.name,
      isClassTeacher,
      studentCount: counts.get(classRow.id) ?? 0,
      subjects: orderedSubjects,
    };
  });

  return { teacher, classes: result };
}
