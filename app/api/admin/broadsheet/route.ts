// DKPS partial publication integration v1
import { buildPublicationLocks, isPublishedSubject } from "@/lib/publication-locks";
import { publicationLockColumns, type PublicationResultRow } from "@/lib/publication-staging-server";
import { partialPublicationEnabled } from "@/lib/publication-staging-server";
import { componentScoringEnabled } from "@/lib/component-scoring-server";
import { NextResponse } from "next/server";
import { adminClient } from "@/lib/admin";
// The page and Excel use "ca"; the scores table stores that kind as "test1".
const LIMIT: Record<string, number> = { ca: 40, exam: 60 };
export async function GET(request: Request) {
    const c = adminClient(request);
    if ("error" in c)
        return NextResponse.json({ error: c.error }, { status: c.status });
    const { sb } = c;
    const u = new URL(request.url);
    const classId = u.searchParams.get("classId");
    const termId = u.searchParams.get("termId");
    // ---------- Backup: every score of one term, with names ----------
    if (u.searchParams.get("export") === "1") {
        if (!termId)
            return NextResponse.json({ error: "Choose a term" }, { status: 400 });
        const scores: {
            student_id: string;
            subject_id: string;
            class_id: string;
            kind: string;
            score: number;
            source: string | null;
            updated_at: string | null;
        }[] = [];
        for (let from = 0;; from += 1000) {
            const { data, error } = await sb.from("scores")
                .select("student_id, subject_id, class_id, kind, score, source, updated_at")
                .eq("term_id", termId).order("id").range(from, from + 999);
            if (error)
                return NextResponse.json({ error: error.message }, { status: 500 });
            scores.push(...(data ?? []));
            if (!data || data.length < 1000)
                break;
        }
        const students: {
            id: string;
            login_id: string;
            name: string;
        }[] = [];
        for (let from = 0;; from += 1000) {
            const { data, error } = await sb.from("students").select("id, login_id, name").order("id").range(from, from + 999);
            if (error)
                return NextResponse.json({ error: error.message }, { status: 500 });
            students.push(...(data ?? []));
            if (!data || data.length < 1000)
                break;
        }
        const [classes, subjects] = await Promise.all([
            sb.from("classes").select("id, name, sort_order"),
            sb.from("subjects").select("id, name"),
        ]);
        const stu = new Map(students.map((s) => [s.id, s]));
        const cls = new Map((classes.data ?? []).map((x) => [x.id, x]));
        const sub = new Map((subjects.data ?? []).map((x) => [x.id, x.name as string]));
        const rows = scores
            .map((x) => ({
            order: cls.get(x.class_id)?.sort_order ?? 0,
            cls: (cls.get(x.class_id)?.name as string) ?? "",
            loginId: stu.get(x.student_id)?.login_id ?? "",
            name: stu.get(x.student_id)?.name ?? "",
            subject: sub.get(x.subject_id) ?? "",
            type: x.kind === "test1" ? "CA" : "Exam",
            score: x.score,
            source: x.source ?? "",
            updated: x.updated_at ?? "",
        }))
            .sort((a, b) => a.order - b.order || a.name.localeCompare(b.name) || a.subject.localeCompare(b.subject) || a.type.localeCompare(b.type))
            .map((x) => ({ cls: x.cls, loginId: x.loginId, name: x.name, subject: x.subject, type: x.type, score: x.score, source: x.source, updated: x.updated }));
        return NextResponse.json({ rows });
    }
    if (!classId) {
        const [classes, terms] = await Promise.all([
            sb.from("classes").select("id, name").order("sort_order"),
            sb.from("terms").select("*"),
        ]);
        return NextResponse.json({ classes: classes.data ?? [], terms: terms.error ? null : terms.data });
    }
    // Keep traditional and component subjects in the same class workbook.
    const pages = async <T,>(q: (from: number, to: number) => PromiseLike<{
        data: T[] | null;
        error: {
            message: string;
        } | null;
    }>): Promise<T[]> => {
        const out: T[] = [];
        for (let from = 0;; from += 500) {
            const r = await q(from, from + 499);
            if (r.error)
                throw Error(r.error.message);
            out.push(...(r.data ?? []));
            if ((r.data ?? []).length < 500)
                return out;
        }
    };
    try {
        const students = await pages<{
            id: string;
            login_id: string;
            name: string;
        }>((a, b) => sb.from("students").select("id,login_id,name").eq("class_id", classId).eq("is_active", true).order("login_id").order("id").range(a, b));
        const cs = await pages<{
            subject_id: string;
            position: number;
        }>((a, b) => sb.from("class_subjects").select("subject_id,position").eq("class_id", classId).order("position").order("subject_id").range(a, b));
        const names = await pages<{
            id: string;
            name: string;
        }>((a, b) => sb.from("subjects").select("id,name").order("id").range(a, b));
        const nameMap = new Map(names.map(x => [x.id, x]));
        const subjects = cs.map(x => nameMap.get(x.subject_id)).filter((x): x is {
            id: string;
            name: string;
        } => !!x);
        if (subjects.length !== cs.length)
            throw Error("Missing class subject information.");
        const studentSubjects: {
            student_id: string;
            subject_id: string;
        }[] = [];
        const publishedRows: PublicationResultRow[] = [];
        const scores: {
            student_id: string;
            subject_id: string;
            kind: string;
            score: number;
            source: string;
        }[] = [];
        const componentMarks: {
            plan_id: string;
            student_id: string;
            component: string;
            score: number;
        }[] = [];
        const componentPlans: {
            id: string;
            subject_id: string;
            ca_mode: string;
            exam_mode: string;
            combined: boolean;
            fields: {
                component: string;
                max_score: number;
                source: string;
            }[];
        }[] = [];
        let lockedSubjects: string[] = [], termLocked = true;
        let legacyCbt: {
            subject_id: string;
            kind: string;
        }[] = [];
        if (termId) {
            const term = await sb.from("terms").select("is_active,is_locked").eq("id", termId).single();
            if (term.error || !term.data)
                throw Error("Could not verify academic term.");
            termLocked = !term.data.is_active || !!term.data.is_locked;
            const locks = await pages<{
                subject_id: string;
            }>((a, b) => sb.from("score_submissions").select("subject_id").eq("term_id", termId).eq("class_id", classId).in("status", ["pending", "approved"]).order("subject_id").range(a, b));
            lockedSubjects = locks.map(x => x.subject_id);
            legacyCbt = await pages<{
                subject_id: string;
                kind: string;
            }>((a, b) => sb.from("assessments").select("subject_id,kind").eq("term_id", termId).eq("class_id", classId).eq("mode", "cbt").order("id").range(a, b));
            if (componentScoringEnabled()) {
                const plans = await pages<Omit<(typeof componentPlans)[number], "fields">>((a, b) => sb.from("dkps_score_plans").select("id,subject_id,ca_mode,exam_mode,combined").eq("term_id", termId).eq("class_id", classId).eq("enabled", true).order("id").range(a, b));
                for (const p of plans) {
                    if (!nameMap.has(p.subject_id) || !cs.some(s => s.subject_id === p.subject_id))
                        throw Error("Configured subject is not assigned to its class.");
                    const fields = await pages<{
                        component: string;
                        max_score: number;
                        source: string;
                    }>((a, b) => sb.from("dkps_score_plan_components").select("component,max_score,source").eq("plan_id", p.id).order("component").range(a, b));
                    componentPlans.push({ ...p, fields });
                    componentMarks.push(...await pages<(typeof componentMarks)[number]>((a, b) => sb.from("dkps_component_scores").select("plan_id,student_id,component,score").eq("plan_id", p.id).order("student_id").order("component").range(a, b)));
                }
            }
        }
        for (let i = 0; i < students.length; i += 100) {
            const batch = students.slice(i, i + 100), ids = batch.map(s => s.id);
            studentSubjects.push(...await pages<(typeof studentSubjects)[number]>((a, b) => sb.from("student_subjects").select("student_id,subject_id").in("student_id", ids).order("student_id").order("subject_id").range(a, b)));
            if (termId) {
                scores.push(...await pages<(typeof scores)[number]>((a, b) => sb.from("scores").select("student_id,subject_id,kind,score,source").eq("term_id", termId).eq("class_id", classId).in("student_id", ids).order("id").range(a, b)));
                const rows = await pages<PublicationResultRow>((a, b) => sb.from("student_results").select(publicationLockColumns()).eq("term_id", termId).in("login_id", batch.map(s => s.login_id)).order("login_id").range(a, b).returns<PublicationResultRow[]>());
                publishedRows.push(...rows);
            }
        }
        return NextResponse.json({ students, subjects, studentSubjects, scores: scores.map(x => ({ ...x, kind: x.kind === "test1" ? "ca" : x.kind })), componentPlans, componentMarks, lockedSubjects, ...buildPublicationLocks(publishedRows), termLocked, legacyCbt });
    }
    catch (error) {
        return NextResponse.json({ error: error instanceof Error ? error.message : "Could not load workbook data." }, { status: 500 });
    }
}
export async function POST(request: Request) {
    const c = adminClient(request);
    if ("error" in c)
        return NextResponse.json({ error: c.error }, { status: c.status });
    const { sb } = c;
    const b = await request.json().catch(() => null);
    const fail = (m: string, s = 500) => NextResponse.json({ error: m }, { status: s });
    if (!b?.termId || !b?.classId)
        return fail("Choose a term and class", 400);
    if (b.action === "save") {
        const rows = (b.rows ?? []) as {
            loginId: string;
            scores: {
                subjectId: string;
                kind: string;
                score: number;
                expected?: number | null;
            }[];
        }[];
        const { data: studs, error: rosterError } = await sb.from("students").select("id, login_id").eq("class_id", b.classId).eq("is_active", true);
        if (rosterError)
            return fail("Could not verify the class roster.");
        const map = new Map((studs ?? []).map((s) => [s.login_id, s.id]));
        const out: {
            student_id: string;
            subject_id: string;
            kind: string;
            score: number;
        }[] = [];
        const expected = new Map<string, number | null>();
        const scoreKey = (student: string, subject: string, kind: string) => `${student}|${subject}|${kind}`;
        const unknown: string[] = [];
        const tooHigh: string[] = [];
        for (const r of rows) {
            const sid = map.get(r.loginId);
            if (!sid) {
                unknown.push(r.loginId);
                continue;
            }
            for (const s of r.scores) {
                if (!["ca", "exam"].includes(s.kind) || !Number.isInteger(s.score) || s.score < 0)
                    continue;
                if (s.score > LIMIT[s.kind]) {
                    tooHigh.push(`${r.loginId} ${s.kind === "ca" ? "CA" : "Exam"} ${s.score} (max ${LIMIT[s.kind]})`);
                    continue;
                }
                const kind = s.kind === "ca" ? "test1" : "exam";
                if (s.expected !== undefined)
                    expected.set(scoreKey(sid, s.subjectId, kind), s.expected);
                out.push({ student_id: sid, subject_id: s.subjectId, kind, score: s.score });
            }
        }
        if (tooHigh.length) {
            return fail(`Nothing saved. Scores above the limit: ${tooHigh.slice(0, 8).join("; ")}${tooHigh.length > 8 ? ` … and ${tooHigh.length - 8} more` : ""}`, 400);
        }
        if (componentScoringEnabled() && out.length) {
            const active = await sb.from("dkps_score_plans").select("subject_id").eq("term_id", b.termId).eq("class_id", b.classId).eq("enabled", true);
            if (active.error)
                return fail("Could not verify scoring plans.");
            const configured = new Set((active.data ?? []).map(p => p.subject_id));
            if (out.some(x => configured.has(x.subject_id)))
                return fail("This workbook includes component-scored subjects. No scores saved. Use the Hybrid assessment Excel workbook.", 409);
        }
        // Check the current scope and protected marks again on the server.
        // Legacy writes still use the existing admin_save_scores RPC; this is a preflight,
        // not a replacement for database-level concurrent-write protection.
        if (out.length) {
            const [term, assigned, locks, assessments] = await Promise.all([
                sb.from("terms").select("is_active,is_locked").eq("id", b.termId).single(),
                sb.from("class_subjects").select("subject_id").eq("class_id", b.classId),
                sb.from("score_submissions").select("subject_id").eq("term_id", b.termId).eq("class_id", b.classId).in("status", ["pending", "approved"]),
                sb.from("assessments").select("subject_id,kind").eq("term_id", b.termId).eq("class_id", b.classId).eq("mode", "cbt"),
            ]);
            if (term.error || assigned.error || locks.error || assessments.error)
                return fail("Could not verify score protections.");
            if (!term.data?.is_active || term.data.is_locked)
                return fail("This term is locked or inactive.", 409);
            const subjects = new Set((assigned.data ?? []).map(x => x.subject_id));
            const locked = new Set((locks.data ?? []).map(x => x.subject_id));
            if (out.some(x => !subjects.has(x.subject_id) || locked.has(x.subject_id) || (assessments.data ?? []).some(a => a.subject_id === x.subject_id && (a.kind === x.kind || a.kind === "combined" || (x.kind === "test1" && a.kind === "test2")))))
                return fail("Workbook contains a protected or unassigned subject. Download a fresh workbook.", 409);
            const students = [...new Set(out.map(x => x.student_id))];
            for (let i = 0; i < students.length; i += 50) {
                const ids = students.slice(i, i + 50), logins = (studs ?? []).filter(x => ids.includes(x.id)).map(x => x.login_id);
                const [pub, elec, marks] = await Promise.all([
                    sb.from("student_results").select(publicationLockColumns()).eq("term_id", b.termId).in("login_id", logins).limit(1000).returns<PublicationResultRow[]>(),
                    sb.from("student_subjects").select("student_id,subject_id").in("student_id", ids).limit(1000),
                    sb.from("scores").select("student_id,subject_id,kind,score,source").eq("term_id", b.termId).eq("class_id", b.classId).in("student_id", ids).limit(1000),
                ]);
                if (pub.error || elec.error || marks.error || [pub, elec, marks].some(r => (r.data ?? []).length >= 1000))
                    return fail("Could not verify all current score protections; split the import.", 409);
                const publicationLocks = buildPublicationLocks(pub.data ?? []);
                for (const x of out.filter(x => ids.includes(x.student_id))) {
                    const login = (studs ?? []).find(st => st.id === x.student_id)?.login_id;
                    if (!login || isPublishedSubject(publicationLocks, login, x.subject_id)) return fail("Published subject scores require the correction workflow.", 409);
                    const electives = (elec.data ?? []).filter(e => e.student_id === x.student_id);
                    if (electives.length && !electives.some(e => e.subject_id === x.subject_id))
                        return fail("Workbook contains a subject not offered by a student.", 409);
                    const old = (marks.data ?? []).find(m => m.student_id === x.student_id && m.subject_id === x.subject_id && m.kind === x.kind);
                    if (old?.source === "cbt")
                        return fail("Automatic CBT marks cannot be overwritten.", 409);
                    const key = scoreKey(x.student_id, x.subject_id, x.kind);
                    if (expected.has(key) && (old?.score ?? null) !== expected.get(key))
                        return fail("Saved marks changed since workbook review. Download a fresh workbook.", 409);
                }
            }
        }
        let saved = 0;
        for (let i = 0; i < out.length; i += 400) {
            const { data, error } = await sb.rpc("admin_save_scores", { p_term: b.termId, p_class: b.classId, p_rows: out.slice(i, i + 400) });
            if (error)
                return fail(error.message);
            saved += Number(data);
        }
        return NextResponse.json({ ok: true, saved, unknown });
    }
    // DKPS: named publication blockers
    // DKPS partial publication staging: no client request can bypass the database's checks.
    if (partialPublicationEnabled() && (b.action === "publishCheck" || b.action === "publishPartial")) {
        const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
        if (typeof b.termId !== "string" || !uuid.test(b.termId) || typeof b.classId !== "string" || !uuid.test(b.classId)) return fail("Invalid term or class.", 400);
        if (b.action === "publishCheck") {
            const { data, error } = await sb.rpc("dkps_result_publication_readiness", { p_term: b.termId, p_class: b.classId });
            if (error || !Array.isArray(data)) return fail(error?.message || "Could not verify publication readiness.", 409);
            const subjects = data as { subject_id: string; subject_name: string; approval_status: string; required_count: number; complete_count: number; ready: boolean; reason: string }[];
            if (!subjects.length) return fail("No subjects assigned to this class.", 409);
            return NextResponse.json({ ok: true, partialAvailable: true, subjects, missingSubjects: subjects.filter(s => !s.ready).map(s => s.subject_name) });
        }
        if (typeof b.reason !== "string" || !b.reason.trim() || b.reason.trim().length > 1000 || typeof b.termLabel !== "string" || !b.termLabel.trim() || typeof b.session !== "string" || !b.session.trim() || !Array.isArray(b.expectedSubjects) || !b.expectedSubjects.length || b.expectedSubjects.some((id: unknown) => typeof id !== "string" || !uuid.test(id))) return fail("Review the eligible subjects and enter an override reason.", 400);
        const { data, error } = await sb.rpc("dkps_partial_publish_results", { p_term: b.termId, p_class: b.classId, p_term_label: b.termLabel, p_session: b.session, p_reason: b.reason.trim(), p_expected_subjects: [...new Set(b.expectedSubjects)] });
        if (error) return fail(error.message, 409);
        return NextResponse.json({ ok: true, published: data, partial: true });
    }
    if (b.action === "publish" || b.action === "publishCheck") {
        // Both the preflight and actual publication use the same approval guard.
        const { data: assigned, error: assignmentError } = await sb.from("class_subjects")
            .select("subject_id").eq("class_id", b.classId);
        if (assignmentError)
            return fail("Could not verify class subjects", 500);
        const { data: submissions, error: submissionError } = await sb.from("score_submissions")
            .select("subject_id,status").eq("term_id", b.termId).eq("class_id", b.classId);
        if (submissionError)
            return fail("Could not verify score approvals. Apply Stage 14 migration.", 500);
        const approved = new Set((submissions ?? []).filter(x => x.status === "approved").map(x => x.subject_id));
        const missing = [...new Set((assigned ?? []).filter(x => !approved.has(x.subject_id)).map(x => x.subject_id))];
        let missingSubjects: string[] = [];
        if (missing.length) {
            const { data: subjectRows, error: subjectError } = await sb.from("subjects").select("id,name").in("id", missing);
            if (subjectError) return fail("Could not load the names of unapproved subjects. Publication blocked.", 500);
            const names = new Map<string, string>((subjectRows ?? []).map(s => [String(s.id), String(s.name || "")]));
            missingSubjects = missing.map(id => names.get(String(id)) || ("Unknown subject (" + id + ")")).sort((a, z) => a.localeCompare(z));
        }
        if (b.action === "publishCheck")
            return NextResponse.json({ ok: true, missingSubjects });
        if (missingSubjects.length)
            return NextResponse.json({ error: missingSubjects.length + " subject(s) not approved: " + missingSubjects.join(", ") + ". Review Score Approvals before publishing.", missingSubjects }, { status: 409 });
        if (!b.termLabel || !b.session)
            return fail("Enter the term name and session", 400);
        const { data, error } = await sb.rpc("admin_publish_results", {
            p_term: b.termId, p_class: b.classId, p_term_label: b.termLabel, p_session: b.session,
        });
        if (error)
            return fail(error.message);
        return NextResponse.json({ ok: true, published: data });
    }
    if (b.action === "remarks") {
        const { data, error } = await sb.rpc("admin_fill_remarks", { p_term: b.termId, p_class: b.classId });
        if (error)
            return fail(error.message);
        return NextResponse.json({ ok: true, filled: data });
    }
    if (b.action === "unpublish") {
        const { data, error } = await sb.rpc("admin_unpublish_results", { p_term: b.termId, p_class: b.classId });
        if (error)
            return fail(error.message);
        return NextResponse.json({ ok: true, removed: data });
    }
    return fail("Unknown action", 400);
}
