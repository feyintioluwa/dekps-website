import { NextResponse } from "next/server";
import { getTeacher, teacherDenied } from "@/lib/teacher";
import { getTeacherHomeData } from "@/lib/teacher-home";

export async function GET() {
  const t = await getTeacher();
  if (t.status !== "ok") return teacherDenied(t.status);

  try {
    return NextResponse.json(
      await getTeacherHomeData(t.db, t.teacher, t.classTeacherIds, t.subjectLinks),
      { headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (error) {
    console.error("teacher/me failed:", error);
    return NextResponse.json(
      { error: "Could not load your teacher homepage. Please try again." },
      { status: 500, headers: { "Cache-Control": "private, no-store" } },
    );
  }
}
