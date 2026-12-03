import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { authClient, clearSession, serviceDb, writeSession } from "@/lib/teacher";
import { getTeacherHomeData } from "@/lib/teacher-home";

export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  const email = String(body?.email ?? "").trim().toLowerCase();
  const password = String(body?.password ?? "");
  if (!email || !password || email.length > 200 || password.length > 200) {
    return NextResponse.json({ error: "Enter your email and password." }, { status: 400 });
  }

  let auth;
  let db;
  try {
    auth = authClient();
    db = serviceDb();
  } catch {
    return NextResponse.json({ error: "Server not configured." }, { status: 500 });
  }

  const { data, error } = await auth.auth.signInWithPassword({ email, password });
  if (error || !data.session || !data.user) {
    return NextResponse.json({ error: "Wrong email or password." }, { status: 401 });
  }

  // Resolve the teacher identity from the already-verified sign-in response.
  // This avoids an additional auth.getUser round-trip immediately after login.
  const { data: teacher, error: teacherError } = await db
    .from("teachers")
    .select("id, name, email, is_active")
    .eq("auth_user_id", data.user.id)
    .maybeSingle();

  if (teacherError) {
    return NextResponse.json({ error: "Could not verify your teacher account." }, { status: 500 });
  }
  if (!teacher) {
    return NextResponse.json({ error: "This account is not set up as a teacher." }, { status: 403 });
  }
  if (!teacher.is_active) {
    return NextResponse.json(
      { error: "This teacher account has been deactivated. Please see the school admin." },
      { status: 403 },
    );
  }

  const [classLinks, subjectLinks] = await Promise.all([
    db.from("teacher_classes").select("class_id").eq("teacher_id", teacher.id),
    db.from("teacher_subjects").select("class_id, subject_id").eq("teacher_id", teacher.id),
  ]);
  if (classLinks.error || subjectLinks.error) {
    return NextResponse.json({ error: "Could not load your teacher assignments." }, { status: 500 });
  }

  try {
    const home = await getTeacherHomeData(
      db,
      { id: teacher.id, name: teacher.name, email: teacher.email },
      (classLinks.data ?? []).map((row) => row.class_id),
      (subjectLinks.data ?? []).map((row) => ({ class_id: row.class_id, subject_id: row.subject_id })),
    );

    writeSession(await cookies(), data.session);
    return NextResponse.json(
      { ok: true, ...home },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (error) {
    console.error("Teacher sign-in homepage load failed:", error);
    return NextResponse.json(
      { error: "Sign-in succeeded, but your homepage could not be loaded. Please try again." },
      { status: 500 },
    );
  }
}

export async function DELETE() {
  clearSession(await cookies());
  return NextResponse.json({ ok: true });
}
