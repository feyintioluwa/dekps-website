import { componentScoringEnabled } from "@/lib/component-scoring-server";

import { NextResponse } from "next/server";
import { getTeacher, teacherDenied } from "@/lib/teacher";

type Pair = {
  class_id: string;
  subject_id: string;
};

type Assignment = {
  id: string;
  class_id: string;
  subject_id: string;
  is_published: boolean;
};

type Assessment = {
  class_id: string;
  subject_id: string;
  is_published: boolean;
};

type Submission = {
  assignment_id: string;
  score: number | null;
};

type Student = {
  id: string;
  class_id: string;
};

type Enrollment = {
  student_id: string;
  subject_id: string;
};

type Score = {
  student_id: string;
  subject_id: string;
  kind: string;
};

type CompletionItem = {
  classId: string;
  subjectId: string;
  completed: number;
  required: number;
  remaining: number;
  percentage: number;
};

const key = (c: string, s: string) => `${c}|${s}`;

export async function GET() {
  const t = await getTeacher();

  if (t.status !== "ok") {
    return teacherDenied(t.status);
  }

  try {
    const db = t.db;

    const [{ data: active, error: termError }, classSubjects] = await Promise.all([
      db.from("terms").select("id,term,session,is_locked").eq("is_active", true).limit(1),
      t.classTeacherIds.length
        ? db.from("class_subjects").select("class_id, subject_id").in("class_id", t.classTeacherIds)
        : Promise.resolve({ data: [] as Pair[], error: null }),
    ]);

    if (termError) throw termError;

    const termId = active?.[0]?.id;
    const termInfo=active?.[0]?{id:active[0].id,label:`${active[0].term} · ${active[0].session}`,locked:!!active[0].is_locked}:null;

    if (!termId) {
      return NextResponse.json({
        term: null,
        noActiveTerm: true,
        pendingTasks: null,
        missingScores: null,
        drafts: 0,
        unmarked: 0,
        completion: [],
      });
    }

    // Preserve existing teacher permissions for dashboard statistics.
    const pairs = new Map<string, Pair>();

    for (const p of t.subjectLinks) {
      pairs.set(key(p.class_id, p.subject_id), p);
    }

    if (classSubjects.error) throw classSubjects.error;
    for (const p of (classSubjects.data ?? []) as Pair[]) pairs.set(key(p.class_id, p.subject_id), p);

    const allowed = new Set(pairs.keys());

    const classIds = [
      ...new Set(
        [...pairs.values()].map((p) => p.class_id)
      ),
    ];

    if (!classIds.length) {
      return NextResponse.json({
        term:termInfo,
        pendingTasks: 0,
        missingScores: 0,
        drafts: 0,
        unmarked: 0,
        completion: [],
      });
    }

    // Page through results because Supabase commonly caps
    // responses at 1,000 rows.
    async function pages<T>(
      makeQuery: (
        from: number,
        to: number
      ) => PromiseLike<{
        data: T[] | null;
        error: { message: string } | null;
      }>
    ): Promise<T[]> {
      const result: T[] = [];

      for (let start = 0; ; start += 1000) {
        const { data, error } = await makeQuery(
          start,
          start + 999
        );

        if (error) {
          throw new Error(error.message);
        }

        result.push(...(data ?? []));

        if (!data || data.length < 1000) {
          return result;
        }
      }
    }

    const [assignments, assessments, students] =
      await Promise.all([
        pages<Assignment>((a, b) =>
          db
            .from("assignments")
            .select(
              "id, class_id, subject_id, is_published"
            )
            .eq("term_id", termId)
            .in("class_id", classIds)
            .order("id")
            .range(a, b)
        ),

        pages<Assessment>((a, b) =>
          db
            .from("assessments")
            .select(
              "class_id, subject_id, is_published"
            )
            .eq("term_id", termId)
            .in("class_id", classIds)
            .order("id")
            .range(a, b)
        ),

        pages<Student>((a, b) =>
          db
            .from("students")
            .select("id, class_id")
            .in("class_id", classIds)
            .eq("is_active", true)
            .order("id")
            .range(a, b)
        ),
      ]);

    const ownAssignments = assignments.filter((x) =>
      allowed.has(key(x.class_id, x.subject_id))
    );

    const drafts =
      ownAssignments.filter((x) => !x.is_published).length +
      assessments.filter(
        (x) =>
          allowed.has(key(x.class_id, x.subject_id)) &&
          !x.is_published
      ).length;

    // Independent workloads: overlap them while each retains its existing bounded batches.
    async function loadUnmarked() {
      let unmarked = 0;

      const publishedIds = ownAssignments
        .filter((x) => x.is_published)
        .map((x) => x.id);

      for (let i = 0; i < publishedIds.length; i += 50) {
        const ids = publishedIds.slice(i, i + 50);

        const rows = await pages<Submission>((a, b) =>
          db
            .from("assignment_submissions")
            .select("assignment_id, score")
            .in("assignment_id", ids)
            .order("id")
            .range(a, b)
        );

        unmarked += rows.filter(
          (r) => r.score == null
        ).length;
      }
      return unmarked;
    }
    async function loadStudentMarks() {
      const studentIds = students.map((s) => s.id);

      const enrollments: Enrollment[] = [];
      const scores: Score[] = [];

      for (let i = 0; i < studentIds.length; i += 100) {
        const ids = studentIds.slice(i, i + 100);

        const [enrolled, marked] = await Promise.all([
          pages<Enrollment>((a, b) =>
            db
              .from("student_subjects")
              .select("student_id, subject_id")
              .in("student_id", ids)
              .order("student_id")
              .order("subject_id")
              .range(a, b)
          ),

          pages<Score>((a, b) =>
            db
              .from("scores")
              .select("student_id, subject_id, kind")
              .eq("term_id", termId)
              .in("student_id", ids)
              .in("kind", ["test1", "exam"])
              .order("student_id")
              .order("subject_id")
              .order("kind")
              .range(a, b)
          ),
        ]);

        enrollments.push(...enrolled);
        scores.push(...marked);
      }
      return { enrollments, scores };
    }
    async function loadComponents() {
      // For configured subjects count saved components, not just the synchronized aggregate.
      type Plan={id:string;class_id:string;subject_id:string};
      type Field={plan_id:string;component:string;max_score:number};
      type ComponentMark={plan_id:string;student_id:string;component:string;score:number};
      const activePlans=new Map<string,Plan>();
      const fieldsByPlan=new Map<string,Field[]>();
      const componentMarks=new Map<string,number>();
      if(componentScoringEnabled()){
        const plans=await pages<Plan>((a,b)=>db.from("dkps_score_plans").select("id,class_id,subject_id").eq("term_id",termId).eq("enabled",true).in("class_id",classIds).order("id").range(a,b));
        for(const p of plans)if(allowed.has(key(p.class_id,p.subject_id)))activePlans.set(key(p.class_id,p.subject_id),p);
        const ids=[...activePlans.values()].map(p=>p.id);
        for(let i=0;i<ids.length;i+=50){const batch=ids.slice(i,i+50);
          const [fields,marks]=await Promise.all([
            pages<Field>((a,b)=>db.from("dkps_score_plan_components").select("plan_id,component,max_score").in("plan_id",batch).order("plan_id").order("component").range(a,b)),
            pages<ComponentMark>((a,b)=>db.from("dkps_component_scores").select("plan_id,student_id,component,score").in("plan_id",batch).order("plan_id").order("student_id").order("component").range(a,b))]);
          for(const f of fields)fieldsByPlan.set(f.plan_id,[...(fieldsByPlan.get(f.plan_id)??[]),f]);
          for(const m of marks)componentMarks.set(`${m.plan_id}|${m.student_id}|${m.component}`,m.score);
        }
      }
      return { activePlans, fieldsByPlan, componentMarks };
    }
    const [unmarked, { enrollments, scores }, { activePlans, fieldsByPlan, componentMarks }] = await Promise.all([
      loadUnmarked(), loadStudentMarks(), loadComponents(),
    ]);

    const enrolledByStudent = new Map<
      string,
      Set<string>
    >();

    for (const row of enrollments) {
      if (!enrolledByStudent.has(row.student_id)) {
        enrolledByStudent.set(
          row.student_id,
          new Set()
        );
      }

      enrolledByStudent
        .get(row.student_id)!
        .add(row.subject_id);
    }

    const saved = new Set(
      scores.map(
        (s) =>
          `${s.student_id}|${s.subject_id}|${s.kind}`
      )
    );

    const byClass = new Map<string, string[]>();

    for (const p of pairs.values()) {
      if (!byClass.has(p.class_id)) {
        byClass.set(p.class_id, []);
      }

      byClass.get(p.class_id)!.push(p.subject_id);
    }

    // Stage 18: Class Completion Tracking.
    // Track only subjects explicitly assigned to this teacher.
    // Class-teacher permissions remain unchanged elsewhere.
    const ownSubjectKeys = new Set(
      t.subjectLinks.map((p) =>
        key(p.class_id, p.subject_id)
      )
    );

    const completionMap = new Map<
      string,
      CompletionItem
    >();

    for (const p of t.subjectLinks) {
      const pairKey = key(
        p.class_id,
        p.subject_id
      );

      if (!completionMap.has(pairKey)) {
        completionMap.set(pairKey, {
          classId: p.class_id,
          subjectId: p.subject_id,
          completed: 0,
          required: 0,
          remaining: 0,
          percentage: 0,
        });
      }
    }

    let missingScores = 0;

    for (const student of students) {
      const enrolled = enrolledByStudent.get(
        student.id
      );

      for (
        const subjectId of
        byClass.get(student.class_id) ?? []
      ) {
        // Match existing scores API:
        // no enrollment rows means all class subjects.
        if (
          enrolled?.size &&
          !enrolled.has(subjectId)
        ) {
          continue;
        }

        const pair=key(student.class_id,subjectId);
        const plan=activePlans.get(pair);
        if(plan){
          const fields=fieldsByPlan.get(plan.id)??[];
          if(!fields.length)throw Error("Configured scoring plan has no components.");
          const completed=fields.filter(f=>{const score=componentMarks.get(`${plan.id}|${student.id}|${f.component}`);return score!==undefined&&Number.isInteger(score)&&score>=0&&score<=f.max_score;}).length;
          missingScores+=fields.length-completed;
          const item=completionMap.get(pair);
          if(item&&ownSubjectKeys.has(pair)){item.required+=fields.length;item.completed+=completed;}
          continue;
        }
        const test1Saved = saved.has(
          `${student.id}|${subjectId}|test1`
        );

        const examSaved = saved.has(
          `${student.id}|${subjectId}|exam`
        );

        // Preserve existing missing-scores calculation.
        if (!test1Saved) missingScores++;
        if (!examSaved) missingScores++;

        // Completion is restricted to explicitly assigned subjects.
        const pairKey = key(
          student.class_id,
          subjectId
        );

        if (!ownSubjectKeys.has(pairKey)) {
          continue;
        }

        const item = completionMap.get(pairKey);

        if (!item) continue;

        // Each student requires test1 and exam.
        item.required += 2;

        if (test1Saved) {
          item.completed++;
        }

        if (examSaved) {
          item.completed++;
        }
      }
    }

    const completion = [
      ...completionMap.values(),
    ].map((item) => {
      const remaining = Math.max(
        0,
        item.required - item.completed
      );

      return {
        ...item,
        remaining,
        percentage:
          item.required > 0
            ? Math.round(
                (item.completed / item.required) * 100
              )
            : 0,
      };
    });

    return NextResponse.json({
      term:termInfo,
      pendingTasks: drafts + unmarked,
      missingScores,
      drafts,
      unmarked,
      completion,
    });
  } catch (error) {
    console.error(
      "Teacher dashboard stats error:",
      error
    );

    return NextResponse.json(
      {
        error:
          "Could not load dashboard statistics.",
      },
      { status: 500 }
    );
  }
}
