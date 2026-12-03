import { validQuestion, type QIn } from "@/lib/cbt-question-validation";
import { completionRows } from "@/lib/cbt-completion";
import { submitAssessment, componentConfigurationEnabled, componentScoringEnabled, boundCbtFormat } from "@/lib/component-scoring-server";
import { NextResponse } from "next/server";
import { assessmentMarks, EXTENDED_CBT_MARKS_READY } from "@/lib/cbt-marks";
import { getTeacher, teacherDenied, type TeacherCtx } from "@/lib/teacher";

type Pair = {
  class_id: string;
  subject_id: string;
};

type Asm = {
  id: string;
  kind: string;
  class_id: string;
  subject_id: string;
  is_published: boolean | null;
};

type Named = {
  id: string;
  name: string;
};

type Student = {
  id: string;
  name: string;
  login_id: string;
  display_order: number | null;
};

const pk = (c: string, s: string) => `${c}|${s}`;
const LETTERS = ["A", "B", "C", "D"];
const LAST = Number.MAX_SAFE_INTEGER;

function comparePersonal(
  a: string,
  b: string,
  positions: Map<string, number>
) {
  return (
    (positions.get(a) ?? LAST) -
    (positions.get(b) ?? LAST)
  );
}

/**
 * Every (class, subject) this teacher may work on:
 * - Subject teacher: assigned subjects.
 * - Class teacher: every subject their class takes.
 */
async function allowedPairs(t: TeacherCtx): Promise<Pair[]> {
  const out = new Map<string, Pair>();

  for (const l of t.subjectLinks) {
    out.set(pk(l.class_id, l.subject_id), l);
  }

  if (t.classTeacherIds.length) {
    const { data } = await t.db
      .from("class_subjects")
      .select("class_id, subject_id")
      .in("class_id", t.classTeacherIds);

    for (const l of (data ?? []) as Pair[]) {
      out.set(pk(l.class_id, l.subject_id), l);
    }
  }

  return [...out.values()];
}

/**
 * Checks that a question has options A and B,
 * a valid answer, and a non-empty correct option.
 */
export async function GET() {
  const t = await getTeacher();

  if (t.status !== "ok") {
    return teacherDenied(t.status);
  }

  const { db, teacher } = t;

  const pairs = await allowedPairs(t);

  const classIds = [
    ...new Set(pairs.map((p) => p.class_id)),
  ];

  const subjectIds = [
    ...new Set(pairs.map((p) => p.subject_id)),
  ];

  if (!classIds.length) {
    return NextResponse.json({
      classes: [],
      subjects: [],
      classSubjects: [],
      terms: [],
      assessments: [],
    });
  }

  const ok = new Set(
    pairs.map((p) => pk(p.class_id, p.subject_id))
  );

  const [
    classes,
    subjects,
    terms,
    assessments,
    personalPositions,
    sharedPositions,
  ] = await Promise.all([
    db
      .from("classes")
      .select("id, name")
      .in("id", classIds)
      .order("sort_order"),

    db
      .from("subjects")
      .select("id, name")
      .in("id", subjectIds)
      .order("name"),

    db.from("terms").select("*"),

    db
      .from("assessments")
      .select(
        "id, kind, class_id, subject_id, term_id, max_score, duration_minutes, start_at, end_at, is_published, is_start_locked, instructions, created_at"
      )
      .in("class_id", classIds)
      .in("subject_id", subjectIds)
      .order("created_at", { ascending: false })
      .limit(200),

    // Teacher's personal global subject arrangement.
    db
      .from("teacher_global_subject_order")
      .select("subject_id, position")
      .eq("teacher_id", teacher.id),

    // School subject arrangement used as fallback.
    db
      .from("class_subjects")
      .select("class_id, subject_id, position")
      .in("class_id", classIds),
  ]);

  if (
    classes.error ||
    subjects.error ||
    assessments.error ||
    personalPositions.error ||
    sharedPositions.error
  ) {
    console.error("Teacher CBT load failed", {
      classes: classes.error,
      subjects: subjects.error,
      assessments: assessments.error,
      personalPositions: personalPositions.error,
      sharedPositions: sharedPositions.error,
    });

    return NextResponse.json(
      { error: "Could not load your tests and exams." },
      { status: 500 }
    );
  }

  const personalOrder = new Map<string, number>();

  for (const row of personalPositions.data ?? []) {
    personalOrder.set(row.subject_id, row.position);
  }

  const sharedOrder = new Map<string, number>();

  for (const row of sharedPositions.data ?? []) {
    if (row.position == null) continue;

    sharedOrder.set(
      pk(row.class_id, row.subject_id),
      row.position
    );
  }

  const availableSubjects = (subjects.data ?? []) as Named[];

  // Stable fallback using the school's class and subject order.
  const fallbackOrder = new Map<string, number>();
  let fallbackPosition = 0;

  for (const cls of classes.data ?? []) {
    const eligible = new Set(
      pairs
        .filter((p) => p.class_id === cls.id)
        .map((p) => p.subject_id)
    );

    const classSubjects = availableSubjects
      .filter((s) => eligible.has(s.id))
      .sort((a, b) => {
        const pa =
          sharedOrder.get(pk(cls.id, a.id)) ?? LAST;

        const pb =
          sharedOrder.get(pk(cls.id, b.id)) ?? LAST;

        return (
          pa - pb ||
          a.name.localeCompare(b.name) ||
          a.id.localeCompare(b.id)
        );
      });

    for (const subject of classSubjects) {
      if (!fallbackOrder.has(subject.id)) {
        fallbackOrder.set(
          subject.id,
          fallbackPosition++
        );
      }
    }
  }

  const orderedSubjects = [...availableSubjects].sort(
    (a, b) => {
      const personal = comparePersonal(
        a.id,
        b.id,
        personalOrder
      );

      if (personal !== 0) return personal;

      const fa = fallbackOrder.get(a.id) ?? LAST;
      const fb = fallbackOrder.get(b.id) ?? LAST;

      return (
        fa - fb ||
        a.name.localeCompare(b.name) ||
        a.id.localeCompare(b.id)
      );
    }
  );

  // Retain the existing assessment order and permissions.
  const list = (
    (assessments.data ?? []) as (
      Asm & Record<string, unknown>
    )[]
  ).filter((a) =>
    ok.has(pk(a.class_id, a.subject_id))
  );

  return NextResponse.json({
    classes: classes.data ?? [],
    subjects: orderedSubjects,
    classSubjects: pairs,
    terms: terms.error ? null : terms.data,
    assessments: list,
    componentConfiguration: componentConfigurationEnabled(),
    finalDeleteReady: process.env.DKPS_TEACHER_FINAL_DELETE_VERIFIED === "true",
  });
}

export async function POST(request: Request) {
  const t = await getTeacher();

  if (t.status !== "ok") {
    return teacherDenied(t.status);
  }

  const { db: sb, teacher } = t;

  const b = await request.json().catch(() => null);

  if (!b) {
    return NextResponse.json(
      { error: "Bad request" },
      { status: 400 }
    );
  }

  const fail = (m: string, s = 500) =>
    NextResponse.json(
      { error: m },
      { status: s }
    );

  const pairs = await allowedPairs(t);

  const ok = new Set(
    pairs.map((p) => pk(p.class_id, p.subject_id))
  );

  // Load a test/exam only when the teacher has permission.
  async function own(id: unknown): Promise<Asm | null> {
    const aid = String(id ?? "");

    if (!aid) return null;

    const { data } = await sb
      .from("assessments")
      .select(
        "id, kind, class_id, subject_id, is_published"
      )
      .eq("id", aid)
      .maybeSingle();

    const a = data as Asm | null;

    return a &&
      ok.has(pk(a.class_id, a.subject_id))
      ? a
      : null;
  }

  const started = async (assessmentId: string) => {
    const { count, error } = await sb
      .from("attempts")
      .select("id", {
        count: "exact",
        head: true,
      })
      .eq("assessment_id", assessmentId);

    return !!error || !!count;
  };

  // A question may only be touched through an owned test.
  async function ownQuestion(
    questionId: unknown
  ): Promise<{
    id: string;
    assessment_id: string;
  } | null> {
    const qid = String(questionId ?? "");

    if (!qid) return null;

    const { data } = await sb
      .from("questions")
      .select("id, assessment_id")
      .eq("id", qid)
      .maybeSingle();

    const q = data as {
      id: string;
      assessment_id: string;
    } | null;

    if (!q || !(await own(q.assessment_id))) {
      return null;
    }

    return q;
  }

  if(b.action==="duplicate"){
    if(componentConfigurationEnabled()||componentScoringEnabled())return fail("Assessment duplication is unavailable while component scoring is enabled.",409);
    const source=await own(b.assessmentId);
    if(!source)return fail("Assessment not found",404);
    if(!b.termId||!b.classId||!ok.has(pk(String(b.classId),source.subject_id)))return fail("Choose an authorized destination class and term",403);
    const result=await sb.rpc("dkps_duplicate_assessment",{p_source:source.id,p_term:b.termId,p_class:b.classId});
    if(result.error)return fail(result.error.code==="PGRST202"?"Assessment duplication migration is not installed.":result.error.message,409);
    return NextResponse.json({ok:true,id:result.data});
  }

  // Create tests/exams for selected eligible classes.
  if (b.action === "createMany") {
    const classIds = (
      (b.classIds ?? []) as string[]
    ).map(String);

    const subjectId = String(b.subjectId ?? "");

    if (
      !b.termId ||
      !subjectId ||
      !classIds.length
    ) {
      return fail(
        "Choose a term, at least one class and a subject",
        400
      );
    }

    const duration = Math.floor(Number(b.duration));

    if (!(duration > 0 && duration <= 600)) {
      return fail(
        "Time allowed must be between 1 and 600 minutes",
        400
      );
    }

    const good = classIds.filter((id) =>
      ok.has(pk(id, subjectId))
    );

    const bad = classIds.filter(
      (id) => !ok.has(pk(id, subjectId))
    );

    if (!good.length) {
      return fail(
        "You do not teach that subject in the ticked classes",
        400
      );
    }

    const format = boundCbtFormat(b.kind, b.maxScore);
    const requestedDuration = Number(b.duration);
    if (!format || !Number.isInteger(requestedDuration) || requestedDuration < 1 || requestedDuration > 600) {
      return fail("Choose a valid assessment format and duration.", 400);
    }
    if (componentConfigurationEnabled()) {
      if (bad.length) return fail("Every selected class must offer this subject and be accessible.", 403);
      const result = await sb.rpc("dkps_create_cbt_auto", {
        p_term: b.termId, p_classes: [...new Set(good)], p_subject: b.subjectId,
        p_kind: format.kind, p_max: format.max, p_duration: requestedDuration,
        p_instructions: String(b.instructions ?? ""),
      });
      if (result.error) {
        console.error("Automatic CBT creation failed:", result.error.message);
        const reason = result.error.message ?? "";
        if (/subject already has assessment records/i.test(reason)) {
          return fail("This subject has existing results. To protect those marks, an administrator must review the selected format before creation. No marks were changed.", 409);
        }
        return fail(result.error.code === "P0001" ? reason : "Could not create the assessment. Check that it does not already exist, or contact the school administrator.", 409);
      }
      return NextResponse.json({ ok: true, ids: result.data ?? [], skipped: [] });
    }
    if (b.kind === "obj" || b.kind === "combined" || b.bound === true) {
      return fail("This format requires the school's component-scoring configuration. It is not enabled for production yet. Existing marks are protected; ask the administrator to review the subject setup before creating OBJ 20 or Combined CBT.", 409);
    }
    if (componentScoringEnabled()) {
      const planned = await sb.from("dkps_score_plans").select("id").eq("term_id", b.termId).eq("subject_id", b.subjectId).in("class_id", good).limit(1);
      if (planned.error) return fail("Could not verify assessment configuration.", 500);
      if (planned.data?.length) return fail("Assessment creation is temporarily unavailable for these classes.", 409);
    }
    const marks=assessmentMarks(b.kind,b.maxScore);
    if(!marks)return fail("Invalid assessment type or marks",400);
    if(!EXTENDED_CBT_MARKS_READY && (marks.kind==="test2"||marks.kind==="combined"))return fail("Extended assessment scoring is not enabled yet",409);
    const rows = good.map((class_id) => ({
      term_id: b.termId,
      class_id,
      subject_id: subjectId,
      ...marks,
      mode: "cbt",
      duration_minutes: duration,
      start_at: null,
      end_at: null,
      opens_at: null,
      closes_at: null,
      instructions:
        String(b.instructions ?? "")
          .trim()
          .slice(0, 3000) || null,
      is_published: false,
    }));

    const { data, error } = await sb
      .from("assessments")
      .insert(rows)
      .select("id");

    if (error) {
      console.error(
        "teacher cbt createMany failed:",
        error.message
      );

      return fail("Could not create the test.");
    }

    const { data: cl } = bad.length
      ? await sb
          .from("classes")
          .select("id, name")
          .in("id", bad)
      : {
          data: [] as {
            id: string;
            name: string;
          }[],
        };

    return NextResponse.json({
      ok: true,
      ids: (data ?? []).map((r) => r.id),
      skipped: (cl ?? []).map((c) => c.name),
    });
  }

  // Add mixed question types to a draft assessment. Passages and marks are saved with each question.
  if (b.action === "questions") {
    const qs = (b.questions ?? []) as QIn[];
    if (!b.assessmentId || !qs.length) return fail("Nothing to add", 400);
    if (qs.length > 200) return fail("Add at most 200 questions at a time", 400);
    if (!qs.every(validQuestion)) return fail("Check each question, accepted answer, mark value and any shared passage.", 400);

    const main = String(b.assessmentId);
    const mainAssessment = await own(main);
    if (!mainAssessment) return fail("Test not found", 404);
    if (mainAssessment.is_published) return fail("Unpublish the assessment before changing its questions.", 409);
    if (await started(main)) return fail("Students have already started this one, so questions cannot be added.", 400);

    const targets = [...new Set([main, ...((b.alsoIds ?? []) as string[]).map(String)])];
    const questionIdsByAssessment: Record<string, string[]> = {};
    let tests = 0;
    let skipped = 0;

    for (const id of targets) {
      const target = id === main ? mainAssessment : await own(id);
      if (!target || target.subject_id !== mainAssessment.subject_id || target.is_published || (id !== main && await started(id))) {
        if (id === main) return fail("The selected assessment is not an editable draft.", 409);
        skipped++;
        continue;
      }

      const { data: last, error: lastError } = await sb.from("questions").select("position").eq("assessment_id", id).order("position", { ascending: false }).limit(1);
      if (lastError) return fail("Could not prepare the question order.", 500);
      let position = Number(last?.[0]?.position ?? 0);
      const rows = qs.map(q => {
        const type = q.question_type ?? "obj";
        return {
          assessment_id: id,
          position: ++position,
          question: String(q.question).trim().slice(0, 1500),
          option_a: type === "obj" ? String(q.a ?? "").trim().slice(0, 300) : "",
          option_b: type === "obj" ? String(q.b ?? "").trim().slice(0, 300) : "",
          option_c: type === "obj" ? String(q.c ?? "").trim().slice(0, 300) : "",
          option_d: type === "obj" ? String(q.d ?? "").trim().slice(0, 300) : "",
          correct: type === "obj" ? String(q.correct ?? "") : "",
          question_type: type,
          accepted_answers: type === "fill_blank" || type === "short_answer" ? (q.accepted_answers ?? []).map(value => value.trim()).filter(Boolean) : [],
          marks: Number(q.marks ?? 1),
          marking_guide: type === "essay" ? String(q.marking_guide ?? "").trim() || null : null,
          passage_text: String(q.passage_text ?? "").trim().slice(0, 12000) || null,
        };
      });
      const inserted = await sb.from("questions").insert(rows).select("id");
      if (inserted.error || !inserted.data) {
        console.error("Teacher CBT mixed question insert failed", inserted.error?.message);
        return fail("Could not add the questions. Check that the mixed-question database migration is installed.", 409);
      }
      questionIdsByAssessment[id] = inserted.data.map(row => row.id);
      tests++;
    }

    return NextResponse.json({ ok: true, added: qs.length, tests, skipped, questionIdsByAssessment });
  }

  // Copy saved questions with their type, marking rules, shared passage and image reference.
  if (b.action === "copyQuestions") {
    const source = await own(b.sourceAssessmentId);
    const target = await own(b.assessmentId);
    const ids = Array.isArray(b.questionIds) ? [...new Set(b.questionIds.map(String))] : [];
    if (!source || !target || source.id === target.id || source.subject_id !== target.subject_id) return fail("Choose two accessible assessments in the same subject.", 400);
    if (target.is_published || await started(target.id)) return fail("The destination must be an unpublished draft with no student attempts.", 409);
    if (!ids.length || ids.length > 200) return fail("Select between 1 and 200 questions to copy.", 400);

    const sourceRows = await sb.from("questions")
      .select("id,question,option_a,option_b,option_c,option_d,correct,question_type,accepted_answers,marks,passage_text,image_path,marking_guide")
      .in("id", ids);
    const [ownedQuestions, linkedQuestions] = await Promise.all([
      sb.from("questions").select("id").eq("assessment_id", source.id).in("id", ids),
      sb.from("exam_questions").select("question_id").eq("exam_id", source.id).in("question_id", ids),
    ]);
    if (sourceRows.error || ownedQuestions.error || linkedQuestions.error || sourceRows.data?.length !== ids.length) return fail("Some selected questions are no longer available in the source assessment.", 409);
    const allowedIds = new Set([...(ownedQuestions.data ?? []).map(q => q.id), ...(linkedQuestions.data ?? []).map(q => q.question_id)]);
    if (ids.some(id => !allowedIds.has(id))) return fail("One or more selected questions do not belong to the source assessment.", 403);

    const targets = [...new Set([target.id, ...((b.alsoIds ?? []) as string[]).map(String)])];
    let copied = 0, skipped = 0;
    for (const id of targets) {
      const destination = id === target.id ? target : await own(id);
      if (!destination || destination.subject_id !== target.subject_id || destination.is_published || (id !== target.id && await started(id))) {
        if (id === target.id) return fail("The destination assessment is no longer editable.", 409);
        skipped++;
        continue;
      }
      const { data: last, error: lastError } = await sb.from("questions").select("position").eq("assessment_id", id).order("position", { ascending: false }).limit(1);
      if (lastError) return fail("Could not prepare the question order.", 500);
      let position = Number(last?.[0]?.position ?? 0);
      const rows = sourceRows.data.map(q => ({
        assessment_id: id,
        position: ++position,
        question: q.question,
        option_a: q.option_a,
        option_b: q.option_b,
        option_c: q.option_c,
        option_d: q.option_d,
        correct: q.correct,
        question_type: q.question_type,
        accepted_answers: q.accepted_answers,
        marks: q.marks,
        passage_text: q.passage_text,
        image_path: q.image_path,
        marking_guide: q.marking_guide,
      }));
      const inserted = await sb.from("questions").insert(rows);
      if (inserted.error) return fail("Could not copy the selected questions and their supporting content.", 409);
      copied += rows.length;
    }
    return NextResponse.json({ ok: true, added: sourceRows.data.length, copied, skipped });
  }

  // Build an exam from existing tests of the same subject.
  if (b.action === "pull") {
    const exam = await own(b.assessmentId);

    if (!exam) {
      return fail("Exam not found", 404);
    }

    if (exam.kind !== "exam") {
      return fail(
        "Only an exam can be built from tests",
        400
      );
    }

    if (exam.is_published) return fail("Unpublish the assessment before changing its questions.", 409);

    if (exam.is_published || await started(exam.id)) {
      return fail(
        "Students have already started this exam, so its questions cannot be changed.",
        400
      );
    }

    const asked = (
      (b.sourceIds ?? []) as string[]
    ).map(String);

    const count = Math.max(
      1,
      Math.min(200, Number(b.count) || 10)
    );

    if (!asked.length) {
      return fail("Choose source tests", 400);
    }

    const { data: src } = await sb
      .from("assessments")
      .select(
        "id, kind, class_id, subject_id, is_published"
      )
      .in("id", asked);

    const sources = (
      (src ?? []) as Asm[]
    ).filter(
      (a) =>
        a.kind === "test1" &&
        a.subject_id === exam.subject_id &&
        ok.has(pk(a.class_id, a.subject_id))
    );

    if (!sources.length) {
      return fail(
        "Choose tests of this subject that you teach",
        400
      );
    }

    const { data: pool } = await sb
      .from("questions")
      .select("id")
      .in(
        "assessment_id",
        sources.map((s) => s.id)
      );

    const { data: have } = await sb
      .from("exam_questions")
      .select("question_id, position")
      .eq("exam_id", exam.id);

    const taken = new Set(
      (have ?? []).map((r) => r.question_id)
    );

    const ids = (pool ?? [])
      .map((r) => r.id as string)
      .filter((id) => !taken.has(id));

    // Preserve the existing random question selection.
    for (let i = ids.length - 1; i > 0; i--) {
      const j = Math.floor(
        Math.random() * (i + 1)
      );

      [ids[i], ids[j]] = [ids[j], ids[i]];
    }

    const pick = ids.slice(0, count);

    let pos = Math.max(
      0,
      ...(have ?? []).map(
        (r) => (r.position as number | null) ?? 0
      )
    );

    const rows = pick.map((question_id) => ({
      exam_id: exam.id,
      question_id,
      position: ++pos,
    }));

    if (rows.length) {
      const { error } = await sb
        .from("exam_questions")
        .insert(rows);

      if (error) {
        console.error(
          "teacher cbt pull failed:",
          error.message
        );

        return fail("Could not pull the questions.");
      }
    }

    return NextResponse.json({
      ok: true,
      added: rows.length,
      available: ids.length,
    });
  }

  // Publish or unpublish.
  // Independent manual start lock. Does not change publication or attempts.
  if (b.action === "assessmentLock") {
    if (typeof b.value !== "boolean" || typeof b.assessmentId !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(b.assessmentId)) {
      return fail("Invalid assessment lock request.", 400);
    }
    const a = await own(b.assessmentId);
    if (!a) return fail("Assessment not found or not assigned to you.", 403);
    const assessmentId = a.id;
    const result = await sb.from("assessments")
      .update({ is_start_locked: b.value })
      .eq("id", assessmentId)
      .eq("is_published", true)
      .select("id, is_start_locked").maybeSingle();
    if (result.error) return fail("Could not update assessment access.", 500);
    if (!result.data) return fail("Publish this assessment before changing access.", 409);
    return NextResponse.json({ ok: true, locked: result.data.is_start_locked });
  }

  if (b.action === "publish") {
    if (typeof b.value !== "boolean") return fail("Invalid publication request.", 400);
    const a = await own(b.assessmentId);

    if (!a) {
      return fail("Test not found", 404);
    }


    if(b.value){
      const [direct,pulled]=await Promise.all([sb.from("questions").select("id",{count:"exact",head:true}).eq("assessment_id",b.assessmentId),sb.from("exam_questions").select("question_id",{count:"exact",head:true}).eq("exam_id",b.assessmentId)]);
      if(direct.error||pulled.error)return fail("Could not verify saved questions.",500);
      if(!(Number(direct.count??0)+Number(pulled.count??0)))return fail("Add questions before publishing.",409);
      const formatRow=await sb.from("assessments").select("kind,max_score").eq("id",b.assessmentId).maybeSingle();
      if(formatRow.error||!formatRow.data)return fail("Could not verify assessment type",404);
      const extended=formatRow.data.kind==="combined"||(formatRow.data.kind==="exam"&&Number(formatRow.data.max_score)===20);
      if(formatRow.data.kind==="test2"&&!EXTENDED_CBT_MARKS_READY)return fail("Extended assessment scoring is not enabled yet",409);
      if(extended&&!componentScoringEnabled())return fail("This assessment is not ready for publication yet. Contact the school administrator.",409);
      if(componentConfigurationEnabled()||componentScoringEnabled()){
        const binding=await sb.from("dkps_assessment_bindings").select("plan_id").eq("assessment_id",b.assessmentId).maybeSingle();
        if(binding.error)return fail("Could not verify assessment binding.",500);
        if(extended&&!binding.data)return fail("This assessment is not bound to its scoring configuration.",409);
        if(binding.data){const plan=await sb.from("dkps_score_plans").select("enabled").eq("id",binding.data.plan_id).single();if(plan.error||!plan.data?.enabled||!componentScoringEnabled())return fail("This assessment is not ready for publication yet. Contact the school administrator.",409);}
      }
    }
    if(!b.value){
      const active=await sb.from("attempts").select("id",{count:"exact",head:true}).eq("assessment_id",b.assessmentId).is("submitted_at",null).gt("deadline",new Date().toISOString());
      if(active.error)return fail("Could not check active attempts.",500);
      if(active.count)return fail("Students still have active attempts. Lock new starts and let active attempts finish first.",409);
    }
    const { error } = await sb
      .from("assessments")
      .update({
        is_published: !!b.value,
      })
      .eq("id", a.id);

    if (error) {
      return fail("Could not update the test.");
    }

    return NextResponse.json({ ok: true });
  }

  // Results follow the teacher's personal student arrangement.
  if (b.action === "completion") {
    const assessment = await own(b.assessmentId); if (!assessment) return fail("Assessment not found", 404);
    try { return NextResponse.json({ rows: await completionRows(sb, String(b.assessmentId ?? "")) }); }
    catch { return fail("Could not load assessment completion.", 500); }
  }

  if (b.action === "results") {
    const a = await own(b.assessmentId);
    if (!a) return fail("Test not found", 404);

    const { data: atts, error } = await sb
      .from("attempts")
      .select("id, student_id, submitted_at, score, deadline")
      .eq("assessment_id", a.id);
    if (error) return fail("Could not load the results.");

    const ids = [...new Set((atts ?? []).map(x => x.student_id))];
    const [studentsResult, personalPositions, questionsResult, pulledResult] = await Promise.all([
      ids.length ? sb.from("students").select("id,name,login_id,display_order").in("id", ids) : Promise.resolve({data: [] as Student[], error: null}),
      sb.from("teacher_student_order").select("student_id,position").eq("teacher_id", teacher.id).eq("class_id", a.class_id),
      sb.from("questions").select("id", {count:"exact",head:true}).eq("assessment_id", a.id),
      sb.from("exam_questions").select("question_id", {count:"exact",head:true}).eq("exam_id", a.id),
    ]);
    if (studentsResult.error || personalPositions.error) {
      console.error("Teacher CBT results failed", {students:studentsResult.error,personalPositions:personalPositions.error});
      return fail("Could not load the results.");
    }
    const personalOrder = new Map<string,number>();
    for (const row of personalPositions.data ?? []) personalOrder.set(row.student_id,row.position);
    const studentMap = new Map<string,Student>();
    for (const student of studentsResult.data ?? []) studentMap.set(student.id,student);
    const orderedAttempts = [...(atts ?? [])].sort((x,y) => {
      const personal = comparePersonal(x.student_id,y.student_id,personalOrder);
      if (personal !== 0) return personal;
      const sx = studentMap.get(x.student_id), sy = studentMap.get(y.student_id);
      const px = sx?.display_order ?? LAST, py = sy?.display_order ?? LAST;
      return px-py || (sx?.name ?? "").localeCompare(sy?.name ?? "") || x.student_id.localeCompare(y.student_id) || x.id.localeCompare(y.id);
    });
    return NextResponse.json({
      questionCount: (questionsResult.count ?? 0) + (pulledResult.count ?? 0),
      rows: orderedAttempts.map(x => ({
        ...x,
        name: studentMap.get(x.student_id)?.name ?? "",
        loginId: studentMap.get(x.student_id)?.login_id ?? "",
      })),
    });
  }

  // Finalize attempts whose time has expired.
  if (b.action === "finalize") {
    const a = await own(b.assessmentId);
    if (!a) return fail("Test not found", 404);
    const { data: atts } = await sb.from("attempts").select("id,deadline,student_id").eq("assessment_id", a.id).is("submitted_at", null);
    let n = 0;
    for (const x of atts ?? []) {
      if (x.deadline && new Date(x.deadline).getTime() < Date.now()) {
        const { error } = await submitAssessment(sb,x.id,x.student_id);
        if (!error) n++;
      }
    }
    return NextResponse.json({ok:true,finalized:n});
  }

  // List existing and pulled questions.
  if (b.action === "listQuestions") {
    const a = await own(b.assessmentId);

    if (!a) {
      return fail("Test not found", 404);
    }

    const cols =
      "id, position, question, option_a, option_b, option_c, option_d, correct, question_type, accepted_answers, marks, passage_text, image_path, marking_guide";

    const mine = await sb
      .from("questions")
      .select(cols)
      .eq("assessment_id", a.id)
      .order("position");

    if (mine.error) {
      return fail("Could not load the questions.");
    }

    const { data: links } = await sb
      .from("exam_questions")
      .select("question_id")
      .eq("exam_id", a.id);

    const ids = (links ?? []).map(
      (l) => l.question_id
    );

    let pulled: typeof mine.data = [];

    if (ids.length) {
      const r = await sb
        .from("questions")
        .select(cols)
        .in("id", ids);

      pulled = r.data ?? [];
    }

    return NextResponse.json({
      questions: [
        ...(mine.data ?? []).map((q) => ({
          ...q,
          pulled: false,
        })),

        ...(pulled ?? []).map((q) => ({
          ...q,
          pulled: true,
        })),
      ],
    });
  }

  // Update test/exam details.
  if (b.action === "updateAssessment") {
    const a = await own(b.assessmentId);

    if (!a) {
      return fail("Test not found", 404);
    }

    const dur = Math.floor(Number(b.duration));

    if (!(dur > 0 && dur <= 600)) {
      return fail(
        "Time allowed must be between 1 and 600 minutes",
        400
      );
    }

    const { error } = await sb
      .from("assessments")
      .update({
        duration_minutes: dur,
        instructions:
          String(b.instructions ?? "")
            .trim()
            .slice(0, 3000) || null,
      })
      .eq("id", a.id);

    if (error) {
      return fail("Could not save the details.");
    }

    return NextResponse.json({ ok: true });
  }

  // The database performs score matching, authorization and deletion atomically.
  if (b.action === "deleteAll") {
    const a = await own(b.assessmentId);
    if (!a) return fail("Test not found", 404);
    if (b.confirm !== "DELETE") return fail("Type DELETE to confirm. Nothing was deleted.", 400);
    if (a.is_published !== false) return fail("Unpublish it first, then delete it.", 400);
    if (process.env.DKPS_TEACHER_FINAL_DELETE_VERIFIED !== "true") {
      return fail("Final Delete requires database verification before access is enabled.", 503);
    }
    const { data, error } = await sb.rpc("dkps_final_delete_assessment", {
      p_id: a.id, p_teacher_id: teacher.id, p_confirm: b.confirm,
    });
    if (error) {
      console.error("Teacher CBT final delete failed", { assessmentId: a.id, error });
      return fail(error.code === "P0001" ? error.message : "Final Delete could not be confirmed. Refresh before retrying. Contact the school admin if needed.", 409);
    }
    return NextResponse.json({ ok: true, removedScores: Number(data) });
  }

  // Safe draft deletion is atomic and distinguishes own question links from reuse by another exam.
  if (b.action === "deleteAssessment") {
    const a = await own(b.assessmentId);
    if (!a) return fail("Test not found", 404);
    const { error } = await sb.rpc("dkps_delete_draft_assessment", { p_id: a.id });
    if (error) {
      console.error("Teacher CBT draft delete failed", { assessmentId: a.id, code: error.code, message: error.message });
      return fail(error.message || "Could not delete this assessment. Refresh and try again.", 409);
    }
    return NextResponse.json({ ok: true });
  }

  // Edit an existing mixed question before any student has answered it.
  if (b.action === "updateQuestion") {
    const q = b.question as (QIn & { id: string }) | undefined;
    if (!q || !validQuestion(q)) return fail("Check the question type, text, options, accepted answers and marks.", 400);
    const oq = await ownQuestion(q.id);
    if (!oq) return fail("Question not found", 404);

    const existing = await sb.from("questions").select("assessment_id,passage_text").eq("id", oq.id).maybeSingle();
    if (existing.error || !existing.data) return fail("Question not found", 404);
    const assessment = await own(existing.data.assessment_id);
    if (!assessment || assessment.is_published) return fail("Only questions in an unpublished assessment can be edited.", 409);

    const [answers, attempts, used] = await Promise.all([
      sb.from("answers").select("question_id", { count: "exact", head: true }).eq("question_id", oq.id),
      sb.from("attempts").select("id", { count: "exact", head: true }).eq("assessment_id", existing.data.assessment_id),
      sb.from("exam_questions").select("question_id",{count:"exact",head:true}).eq("question_id",oq.id),
    ]);
    if (answers.error || attempts.error || used.error) return fail("Could not verify whether this question has been used.", 500);
    if (answers.count || attempts.count || used.count) return fail("Students have already started or answered this assessment, so its questions cannot be changed.", 409);

    const type = q.question_type ?? "obj";
    const patch = {
      question: String(q.question).trim().slice(0, 1500),
      option_a: type === "obj" ? String(q.a ?? "").trim().slice(0, 300) : "",
      option_b: type === "obj" ? String(q.b ?? "").trim().slice(0, 300) : "",
      option_c: type === "obj" ? String(q.c ?? "").trim().slice(0, 300) : "",
      option_d: type === "obj" ? String(q.d ?? "").trim().slice(0, 300) : "",
      correct: type === "obj" ? String(q.correct ?? "") : "",
      question_type: type,
      accepted_answers: type === "fill_blank" || type === "short_answer" ? (q.accepted_answers ?? []).map(value => value.trim()).filter(Boolean) : [],
      marks: Number(q.marks ?? 1),
      marking_guide: type === "essay" ? String(q.marking_guide ?? "").trim() || null : null,
    };
    const { error } = await sb.from("questions").update(patch).eq("id", oq.id);
    if (error) return fail("Could not save the question.", 409);

    const nextPassage = String(q.passage_text ?? "").trim().slice(0, 12000) || null;
    const oldPassage = existing.data.passage_text;
    if (oldPassage && oldPassage !== nextPassage) {
      const groupUpdate = await sb.from("questions").update({ passage_text: nextPassage }).eq("assessment_id", existing.data.assessment_id).eq("passage_text", oldPassage);
      if (groupUpdate.error) return fail("Question saved, but the shared passage could not be updated. Use the saved-content editor to finish the passage change.", 409);
    } else if (!oldPassage && nextPassage) {
      const passageUpdate = await sb.from("questions").update({ passage_text: nextPassage }).eq("id", oq.id);
      if (passageUpdate.error) return fail("Question saved, but the passage could not be attached.", 409);
    }
    return NextResponse.json({ ok: true });
  }

  // Load written responses awaiting teacher marking.
  if (b.action === "essayAnswers") {
    const a = await own(b.assessmentId);
    if (!a) return fail("Assessment not found", 404);
    const attemptId = String(b.attemptId ?? "");
    const attempt = await sb.from("attempts").select("id,student_id,submitted_at,score").eq("id", attemptId).eq("assessment_id", a.id).maybeSingle();
    if (attempt.error || !attempt.data || !attempt.data.submitted_at) return fail("Submitted attempt not found.", 404);
    if (attempt.data.score !== null) return fail("This attempt has already been marked.", 409);

    const answers = await sb.from("answers").select("question_id,chosen,awarded_marks").eq("attempt_id", attemptId);
    if (answers.error) return fail("Could not load the student's written answers.", 500);
    const answerMap = new Map((answers.data ?? []).map(row => [row.question_id, row]));
    const ids = (answers.data ?? []).filter(row => String(row.chosen ?? "").trim()).map(row => row.question_id);
    if (!ids.length) return NextResponse.json({ attemptId, studentName: "", questions: [] });

    const questions = await sb.from("questions").select("id,position,question,marks,passage_text,question_type,marking_guide").in("id", ids).eq("question_type", "essay").order("position");
    if (questions.error) return fail("Could not load written questions.", 500);
    const student = await sb.from("students").select("name").eq("id", attempt.data.student_id).maybeSingle();
    return NextResponse.json({
      attemptId,
      studentName: student.data?.name ?? "",
      questions: (questions.data ?? []).map(q => ({
        id: q.id,
        question: q.question,
        marks: q.marks,
        passage_text: q.passage_text,
        marking_guide: q.marking_guide,
        answer: answerMap.get(q.id)?.chosen ?? "",
      })),
    });
  }

  // Award manual marks and synchronize the final assessment score.
  if (b.action === "markEssayAnswers") {
    const a = await own(b.assessmentId);
    if (!a) return fail("Assessment not found", 404);
    const attemptId = String(b.attemptId ?? "");
    if (!attemptId || !b.marks || typeof b.marks !== "object" || Array.isArray(b.marks)) return fail("Enter marks for the written responses.", 400);
    const attempt = await sb.from("attempts").select("id,submitted_at,score").eq("id", attemptId).eq("assessment_id", a.id).maybeSingle();
    if (attempt.error || !attempt.data || !attempt.data.submitted_at) return fail("Submitted attempt not found.", 404);
    if (attempt.data.score !== null) return fail("This attempt has already been marked.", 409);
    const { data, error } = await sb.rpc("dkps_mark_cbt_attempt", {
      p_attempt: attemptId,
      p_teacher_id: teacher.id,
      p_marks: b.marks,
    });
    if (error) {
      console.error("Teacher CBT essay marking failed", { assessmentId: a.id, attemptId, error: error.message });
      return fail(error.message || "Could not save the written marks.", 409);
    }
    return NextResponse.json({ ok: true, score: data });
  }

  // Delete an existing question safely.
  if (b.action === "moveQuestion") {
    const a=await own(b.assessmentId);
    if(!a||a.is_published||![-1,1].includes(b.direction))return fail("Select an editable draft question.",409);
    const result=await sb.rpc("dkps_move_draft_question",{p_assessment:a.id,p_question:String(b.questionId??""),p_direction:b.direction});
    if(result.error)return fail(result.error.message||"Could not move question.",409);
    return NextResponse.json({ok:true});
  }

  if (b.action === "deleteQuestion") {
    const oq = await ownQuestion(b.questionId);

    if (!oq) {
      return fail("Question not found", 404);
    }

    const a=await own(oq.assessment_id);
    if(!a||a.is_published||await started(a.id))return fail("Only unused draft questions can be deleted.",409);
    const { count: answered, error: answeredError } = await sb
      .from("answers")
      .select("question_id", {
        count: "exact",
        head: true,
      })
      .eq("question_id", oq.id);

    if (answeredError || answered) {
      return fail(
        "Students have already answered this question, so it cannot be deleted.",
        400
      );
    }

    const { count: used, error: usedError } = await sb
      .from("exam_questions")
      .select("question_id", {
        count: "exact",
        head: true,
      })
      .eq("question_id", oq.id);

    if (usedError || used) {
      return fail(
        "This question is used in an exam. Remove it from that exam first.",
        400
      );
    }

    const { error } = await sb
      .from("questions")
      .delete()
      .eq("id", oq.id);

    if (error) {
      return fail("Could not delete the question.");
    }

    return NextResponse.json({ ok: true });
  }

  // Remove a pulled question without deleting its source.
  if (b.action === "removeFromExam") {
    const exam = await own(b.examId);

    if (!exam || !b.questionId) {
      return fail("Exam not found", 404);
    }

    if (await started(exam.id)) {
      return fail(
        "Students have already started this exam, so its questions cannot be changed.",
        400
      );
    }

    const { error } = await sb
      .from("exam_questions")
      .delete()
      .eq("exam_id", exam.id)
      .eq(
        "question_id",
        String(b.questionId)
      );

    if (error) {
      return fail("Could not remove the question.");
    }

    return NextResponse.json({ ok: true });
  }

  return fail("Unknown action", 400);
}