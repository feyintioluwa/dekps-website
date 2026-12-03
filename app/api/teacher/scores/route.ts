import { componentScoringEnabled } from "@/lib/component-scoring-server";
import { publicationLockColumns, type PublicationResultRow } from "@/lib/publication-staging-server";
import { buildPublicationLocks } from "@/lib/publication-locks";


import { NextResponse } from "next/server";

import {

  getTeacher,

  teacherDenied,

  type TeacherCtx,

} from "@/lib/teacher";



type Pair = {

  class_id: string;

  subject_id: string;

};



type Term = {

  id: string;

  session: string;

  term: string;

  is_active: boolean;

  is_locked: boolean | null;

};



type ScoreInput = {

  subjectId: string;

  kind: string;

  score: number;

  expected?: number | null;

};



type StudentInput = {

  loginId: string;

  scores: ScoreInput[];

};



type SaveRow = {

  student_id: string;

  subject_id: string;

  kind: "test1" | "exam";

  score: number;

  expected?: number | null;

};



const LIMIT: Record<string, number> = {

  ca: 40,

  exam: 60,

};



const pk = (c: string, s: string) => `${c}|${s}`;



const fail = (message: string, status = 500) =>

  NextResponse.json({ error: message }, { status });



async function allowedPairs(t: TeacherCtx): Promise<Pair[]> {

  const out = new Map<string, Pair>();



  for (const link of t.subjectLinks) {

    out.set(pk(link.class_id, link.subject_id), link);

  }



  if (t.classTeacherIds.length) {

    const { data, error } = await t.db

      .from("class_subjects")

      .select("class_id, subject_id")

      .in("class_id", t.classTeacherIds);



    if (error) {

      throw new Error("Could not load class subjects.");

    }



    for (const link of (data ?? []) as Pair[]) {

      out.set(pk(link.class_id, link.subject_id), link);

    }

  }



  return [...out.values()];

}



async function currentTerm(t: TeacherCtx): Promise<Term | null> {

  const { data, error } = await t.db

    .from("terms")

    .select("id, session, term, is_active, is_locked")

    .eq("is_active", true)

    .limit(1);



  if (error) {

    throw new Error("Could not load the current term.");

  }



  return ((data ?? [])[0] as Term | undefined) ?? null;

}



// DKPS portal speed stage 2
export async function GET(request: Request) {

  const t = await getTeacher();



  if (t.status !== "ok") {

    return teacherDenied(t.status);

  }



  const { db } = t;



  try {

    const [term, pairs] = await Promise.all([currentTerm(t), allowedPairs(t)]);



    const termInfo = term

      ? {

          id: term.id,

          label: `${term.term} — ${term.session}`,

          locked: !!term.is_locked,

        }

      : null;





    const classIds = [...new Set(pairs.map((p) => p.class_id))];



    const url = new URL(request.url);
    const classId = url.searchParams.get("classId");
    const studentView = url.searchParams.get("view") === "student";
    const excelView = url.searchParams.get("view") === "excel";
    const unifiedView = excelView || url.searchParams.get("view") === "broadsheet";



    if (!classId) {

      if (!classIds.length) {

        return NextResponse.json({

          term: termInfo,

          classes: [],
          componentScoring: componentScoringEnabled(),

        });

      }



      const { data, error } = await db

        .from("classes")

        .select("id, name")

        .in("id", classIds)

        .order("sort_order");



      if (error) {

        return fail("Could not load your classes.");

      }



      return NextResponse.json({

        term: termInfo,

        classes: data ?? [],
        componentScoring: componentScoringEnabled(),

      });

    }



    if (!classIds.includes(classId)) {

      return fail("You do not have access to that class.", 403);

    }



    let subjectIds = pairs

      .filter((p) => p.class_id === classId)

      .map((p) => p.subject_id);



    const assignedIds = [...new Set(subjectIds)];
    const configuredIds = new Set<string>();
    if (componentScoringEnabled() && term) {
      const active = await db.from("dkps_score_plans").select("subject_id").eq("term_id",term.id).eq("class_id",classId).eq("enabled",true);
      if (active.error) return fail("Could not verify component scoring plans.");
      for (const p of active.data ?? []) configuredIds.add(p.subject_id);
      subjectIds = subjectIds.filter(id=>!configuredIds.has(id));
    }
    if (!unifiedView && componentScoringEnabled() && !subjectIds.length) return NextResponse.json({term:termInfo,students:[],subjects:[],studentSubjects:[],scores:[],editableSubjectIds:[],frozenSubjectIds:[]});
    const visibleSubjectIds = unifiedView ? assignedIds : subjectIds;
    const [students, cs, subs, studentOrder, subjectOrder, frozenResult] = await Promise.all([

      db

        .from("students")

        .select("id, login_id, name")

        .eq("class_id", classId)

        .eq("is_active", true)

        .order("display_order", { ascending: true, nullsFirst: false })

        .order("name", { ascending: true })

        .order("id", { ascending: true }),



      db

        .from("class_subjects")

        .select("subject_id, position")

        .eq("class_id", classId)

        .in("subject_id", visibleSubjectIds)

        .order("position"),



      db

        .from("subjects")

        .select("id, name")

        .in("id", visibleSubjectIds),


      db.from("teacher_student_order").select("student_id, position")
        .eq("teacher_id", t.teacher.id).eq("class_id", classId),
      db.from("teacher_global_subject_order").select("subject_id, position")
        .eq("teacher_id", t.teacher.id),
    
      (studentView || excelView) && term
      ? db.from("score_submissions").select("subject_id").eq("term_id", term.id).eq("class_id", classId).in("status", ["pending", "approved"])
      : null,
    ]);



    if (students.error || cs.error || subs.error) {

      console.error("teacher scores GET failed", {

        students: students.error?.message,

        classSubjects: cs.error?.message,

        subjects: subs.error?.message,

      });



      return fail("Could not load the class.");

    }



    const allClassSubjectIds = (cs.data ?? []).map(x => x.subject_id);
    const availableSubjects = subs.data ?? [];
    const subjects = (cs.data ?? [])
      .filter(x => studentView || subjectIds.includes(x.subject_id))

      .map((x) =>

        availableSubjects.find((s) => s.id === x.subject_id)

      )

      .filter(

        (s): s is { id: string; name: string } => Boolean(s)

      );



    // Personal orders apply to every school level, without changing permissions.
    if (studentOrder.error || subjectOrder.error) {
      return fail("Could not load your personal arrangement.");
    }
    const studentPositions = new Map((studentOrder.data ?? []).map(x => [x.student_id, x.position]));
    const subjectPositions = new Map((subjectOrder.data ?? []).map(x => [x.subject_id, x.position]));
    function comparePosition(a: string, b: string, positions: Map<string, number>) {
      const first = positions.get(a);
      const second = positions.get(b);
      if (first !== undefined && second !== undefined) return first - second;
      if (first !== undefined) return -1;
      if (second !== undefined) return 1;
      return 0;
    }
    const orderedStudents = [...(students.data ?? [])].sort((a, b) => comparePosition(a.id, b.id, studentPositions));
    subjects.sort((a, b) => comparePosition(a.id, b.id, subjectPositions));
    const assignedSubjects = unifiedView
      ? (cs.data ?? []).flatMap(row => {
          const subject = availableSubjects.find(s => s.id === row.subject_id);
          return subject ? [{ ...subject, component: configuredIds.has(subject.id) }] : [];
        }).sort((a, b) => comparePosition(a.id, b.id, subjectPositions))
      : undefined;

    const studentIds = (students.data ?? []).map((s) => s.id);



    const [studentSubjectsResult, scoresResult] =

      await Promise.all([

        studentIds.length

          ? db

              .from("student_subjects")

              .select("student_id, subject_id")

              .in("student_id", studentIds)

          : Promise.resolve({

              data: [] as {

                student_id: string;

                subject_id: string;

              }[],

              error: null,

            }),



        term && studentIds.length && (studentView ? allClassSubjectIds.length : subjectIds.length)

          ? db

              .from("scores")

              .select("student_id, subject_id, kind, score")

              .eq("term_id", term.id)

              .in("student_id", studentIds)

              .in("subject_id", studentView ? allClassSubjectIds : subjectIds)

          : Promise.resolve({

              data: [] as {

                student_id: string;

                subject_id: string;

                kind: string;

                score: number;

              }[],

              error: null,

            }),

      ]);



    if (studentSubjectsResult.error || scoresResult.error) {

      console.error("teacher scores GET failed", {

        studentSubjects: studentSubjectsResult.error?.message,

        scores: scoresResult.error?.message,

      });



      return fail("Could not load student scores.");

    }



    if (frozenResult?.error) return fail("Could not verify submission locks.");
    let excelLocks;
    if (excelView) {
      // Fail closed rather than generate an incomplete workbook if legacy REST
      // result limits are reached. Component marks have their own paginated API.
      if ((studentSubjectsResult.data??[]).length >= 1000 || (scoresResult.data??[]).length >= 1000 || orderedStudents.length >= 1000)
        return fail("Class data exceeds the safe Excel export limit. Contact Admin.",409);
      const publishedRows: PublicationResultRow[] = [];
      for (let offset=0;term && orderedStudents.length;offset+=1000) {
        const result=await db.from("student_results").select(publicationLockColumns()).eq("term_id",term.id)
          .in("login_id",orderedStudents.map(s=>s.login_id)).order("login_id").range(offset,offset+999).returns<PublicationResultRow[]>();
        if(result.error)return fail("Could not verify published result locks.");
        publishedRows.push(...(result.data??[]));if((result.data??[]).length<1000)break;
      }
      excelLocks=buildPublicationLocks(publishedRows);
    }
    return NextResponse.json({

      term: termInfo,
      assignedSubjects,
      editableSubjectIds: studentView ? subjectIds : undefined,
      frozenSubjectIds: studentView || excelView ? (frozenResult?.data ?? []).map(x => x.subject_id) : undefined,
      ...(excelLocks ?? {}),

      students: orderedStudents,

      subjects,

      studentSubjects: studentSubjectsResult.data ?? [],

      scores: (scoresResult.data ?? []).map((x) => ({

        ...x,

        kind: x.kind === "test1" ? "ca" : x.kind,

      })),

    });

  } catch (error) {

    console.error("Teacher scores GET error:", error);

    return fail("Could not load teacher scores.");

  }

}



export async function POST(request: Request) {

  const t = await getTeacher();



  if (t.status !== "ok") {

    return teacherDenied(t.status);

  }



  const { db } = t;



  try {

    const body = await request.json().catch(() => null);



    const protectedSave = body?.action === "save-protected";



    if (

      !body ||

      (body.action !== "save" && !protectedSave)

    ) {

      return fail("Unknown action.", 400);

    }



    const term = await currentTerm(t);



    if (!term) {

      return fail(

        "No current term has been set. Please see the school admin.",

        400

      );

    }



    if (body.expectedTermId !== undefined && body.expectedTermId !== term.id) return fail("Academic term changed. Download a fresh workbook.",409);
    if (term.is_locked) {

      return fail(

        `${term.term} — ${term.session} is locked, so scores cannot be changed.`,

        400

      );

    }



    const classId = String(body.classId ?? "");



    const pairs = await allowedPairs(t);



    const mine = new Set(

      pairs

        .filter((p) => p.class_id === classId)

        .map((p) => p.subject_id)

    );



    if (!mine.size) {

      return fail(

        "You do not have access to that class.",

        403

      );

    }



    // Stage 14: deny writes to pending/approved subjects on the server.
    // This is a request-time guard; see STAGE-14-README for DB-level hardening.
    const { data: frozen, error: frozenError } = await db.from("score_submissions")
      .select("subject_id,status").eq("term_id",term.id).eq("class_id",classId)
      .in("status",["pending","approved"]);
    if (frozenError) return fail("Could not verify score approval locks. Apply Stage 14 migration.",500);
    const frozenSubjects = new Set((frozen ?? []).map(x=>x.subject_id));

    const rows = (

      Array.isArray(body.rows) ? body.rows : []

    ) as StudentInput[];



    if (rows.length > 500) {

      return fail("Too many students in one upload.", 400);

    }



    const { data: students, error: studentsError } = await db

      .from("students")

      .select("id, login_id")

      .eq("class_id", classId)

      .eq("is_active", true);



    if (studentsError) {

      return fail("Could not verify the class students.");

    }



    const byLogin = new Map(

      (students ?? []).map((s) => [

        s.login_id as string,

        s.id as string,

      ])

    );



    const { data: studentSubjects, error: subjectsError } =

      students?.length

        ? await db

            .from("student_subjects")

            .select("student_id, subject_id")

            .in(

              "student_id",

              students.map((s) => s.id)

            )

        : {

            data: [] as {

              student_id: string;

              subject_id: string;

            }[],

            error: null,

          };



    if (subjectsError) {

      return fail("Could not verify student subjects.");

    }



    const electives = new Map<string, Set<string>>();



    for (const entry of studentSubjects ?? []) {

      if (!electives.has(entry.student_id)) {

        electives.set(entry.student_id, new Set());

      }



      electives.get(entry.student_id)!.add(entry.subject_id);

    }



    const out: SaveRow[] = [];

    const unknown: string[] = [];

    const bad: string[] = [];

    const seen = new Set<string>();



    let notTaking = 0;



    for (const row of rows) {

      const loginId = String(row?.loginId ?? "");

      const studentId = byLogin.get(loginId);



      if (!studentId) {

        unknown.push(loginId);

        continue;

      }



      const entries = Array.isArray(row.scores)

        ? row.scores

        : [];



      for (const scoreEntry of entries) {

        const subjectId = scoreEntry?.subjectId;

        const kind = scoreEntry?.kind;

        const score = scoreEntry?.score;



        if (!mine.has(subjectId)) {

          bad.push("a subject that is not yours");

          continue;

        }



        if (

          (kind !== "ca" && kind !== "exam") ||

          !Number.isInteger(score) ||

          score < 0

        ) {

          bad.push("an invalid score");

          continue;

        }



        if (score > LIMIT[kind]) {

          bad.push(

            `${kind === "ca" ? "CA" : "Exam"} ${score} (max ${LIMIT[kind]})`

          );

          continue;

        }



        const own = electives.get(studentId);



        if (own && own.size && !own.has(subjectId)) {

          notTaking++;

          continue;

        }



        const dbKind: "test1" | "exam" =

          kind === "ca" ? "test1" : "exam";



        const scoreKey = [

          studentId,

          subjectId,

          dbKind,

        ].join("|");



        if (protectedSave) {

          if (seen.has(scoreKey)) {

            bad.push("duplicate score entries");

            continue;

          }



          seen.add(scoreKey);



          const expected = scoreEntry.expected;

          if (
            !Object.prototype.hasOwnProperty.call(scoreEntry, "expected") ||
            !(
              expected === null ||
              (typeof expected === "number" &&
                Number.isInteger(expected) &&
                expected >= 0 &&
                expected <= LIMIT[kind])
            )
          ) {

            bad.push(

              "a missing or invalid original score"

            );

            continue;

          }



          out.push({

            student_id: studentId,

            subject_id: subjectId,

            kind: dbKind,

            score,

            expected,

          });

        } else {

          out.push({

            student_id: studentId,

            subject_id: subjectId,

            kind: dbKind,

            score,

          });

        }

      }

    }



    if (componentScoringEnabled() && out.length) {
      const active=await db.from("dkps_score_plans").select("subject_id").eq("term_id",term.id).eq("class_id",classId).eq("enabled",true);
      if(active.error)return fail("Could not verify component scoring plans.");
      const configured=new Set((active.data??[]).map(p=>p.subject_id));
      if(out.some(x=>configured.has(x.subject_id)))return fail("Use Assessment components for configured subjects. No marks saved.",409);
    }
    if (out.some(x=>frozenSubjects.has(x.subject_id))) {
      return fail("Scores for a submitted or approved subject are locked. Withdraw pending scores or ask Admin to return them.",409);
    }

    if (bad.length) {

      return fail(

        `Nothing saved. The upload contains ${[

          ...new Set(bad),

        ]

          .slice(0, 6)

          .join("; ")}.`,

        400

      );

    }



    // The protected function accepts at most 400 score entries.

    // A protected save must be atomic, so reject larger batches

    // instead of splitting them into separate transactions.

    if (protectedSave && out.length > 400) {

      return fail(

        "A protected save supports at most 400 score entries. Save a smaller selection.",

        400

      );

    }



    let saved = 0;



    const functionName = "teacher_save_scores_with_history";

const batchSize = 400;

for (let i = 0; i < out.length; i += batchSize) {
  const { data, error } = await db.rpc(functionName, {
    p_term: term.id,
    p_class: classId,
    p_rows: out.slice(i, i + batchSize),
    p_teacher_id: t.teacher.id,
    p_protected: protectedSave,
  });



      if (error) {

        console.error(`${functionName} failed:`, error.message);



        if (

          protectedSave &&

          error.message.includes("Score conflict")

        ) {

          return NextResponse.json(

            {

              error:

                "Another save changed one or more marks since you loaded the broadsheet. Your changes were not saved. Refresh the broadsheet before editing again.",

              code: "SCORE_CONFLICT",

            },

            { status: 409 }

          );

        }



        return fail(

          "Could not save the scores. " + error.message

        );

      }



      saved += Number(data ?? 0);

    }



    return NextResponse.json({

      ok: true,

      saved,

      unknown,

      notTaking,

    });

  } catch (error) {

    console.error("Teacher scores POST error:", error);

    return fail("Could not process the score upload.");

  }

}
