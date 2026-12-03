// DKPS partial publication integration v1
import { isPublishedSubject } from "./publication-locks";
import { components, isComponentMark, type CaMode, type ExamMode } from './assessment-components';
export type Student = {
    id: string;
    login_id: string;
    name: string;
};
export type Plan = {
    id: string;
    subject_id: string;
    ca_mode: CaMode;
    exam_mode: ExamMode;
    combined: boolean;
    fields: {
        component: string;
        max_score: number;
        source: string;
    }[];
};
export type ClassData = {
    students: Student[];
    subjects: {
        id: string;
        name: string;
    }[];
    studentSubjects: {
        student_id: string;
        subject_id: string;
    }[];
    scores: {
        student_id: string;
        subject_id: string;
        kind: string;
        score: number;
        source: string;
    }[];
    componentPlans: Plan[];
    componentMarks: {
        plan_id: string;
        student_id: string;
        component: string;
        score: number;
    }[];
    lockedSubjects: string[];
    published: string[];
    publishedSubjects?: Record<string, string[]>;
    termLocked: boolean;
    legacyCbt: {
        subject_id: string;
        kind: string;
    }[];
};
export type Field = {
    id: string;
    label: string;
    max: number;
    source: 'manual' | 'cbt';
};
export type SubjectGroup = {
    id: string;
    name: string;
    planId: string | null;
    fields: Field[];
};
export type Cell = {
    value: number | null;
    editable: boolean;
    eligible: boolean;
};
export type Layout = {
    allowRecordedCbt?: boolean;
    classId: string;
    className: string;
    students: Student[];
    groups: SubjectGroup[];
    cells: Cell[][];
};
export type Change = {
    studentId: string;
    loginId: string;
    subjectId: string;
    planId: string | null;
    component: string;
    score: number;
    expected: number | null;
};
export const WORKBOOK_VERSION = 'DKPS_BROADSHEET_V2';
export const META_SHEET = '__DKPS_METADATA';
export const cellKey = (student: string, subject: string, component: string) => `${student}|${subject}|${component}`;
const blank = (v: unknown) => v === null || v === undefined || v === '';
export function groupForPlan(p: Plan, name: string): SubjectGroup {
    const fields = components(p.combined ? { combined: true } : { ca: p.ca_mode, exam: p.exam_mode });
    if (fields.length !== p.fields.length || !fields.every(f => p.fields.some(x => x.component === f.id && x.max_score === f.max && x.source === f.source)))
        throw Error(`Invalid scoring configuration for ${name}.`);
    return { id: p.subject_id, name, planId: p.id, fields };
}
export function buildAdminLayout(data: ClassData, classId: string, className: string, subjectId?: string): Layout {
    const plans = new Map(data.componentPlans.map(p => [p.subject_id, p]));
    const groups = data.subjects.filter(s => !subjectId || s.id === subjectId).map((s): SubjectGroup => {
        const p = plans.get(s.id);
        if (p)
            return groupForPlan(p, s.name);
        const cbt = (kind: string) => data.legacyCbt.some(a => a.subject_id === s.id && (a.kind === kind || a.kind === 'combined' || (kind === 'test1' && a.kind === 'test2')));
        return { id: s.id, name: s.name, planId: null, fields: [{ id: 'ca', label: 'CA', max: 40, source: cbt('test1') ? 'cbt' : 'manual' }, { id: 'exam', label: 'Exam', max: 60, source: cbt('exam') ? 'cbt' : 'manual' }] };
    });
    const marks = new Map(data.scores.map(s => [cellKey(s.student_id, s.subject_id, s.kind), s]));
    const comp = new Map(data.componentMarks.map(m => [cellKey(m.student_id, m.plan_id, m.component), m.score]));
    const electives = new Map<string, Set<string>>();
    for (const e of data.studentSubjects) {
        const set = electives.get(e.student_id) ?? new Set<string>();
        set.add(e.subject_id);
        electives.set(e.student_id, set);
    }
    const cells = data.students.map(st => groups.flatMap(g => g.fields.map(f => {
        const own = electives.get(st.id), eligible = !own?.size || own.has(g.id);
        const legacy = marks.get(cellKey(st.id, g.id, f.id));
        const value = eligible ? (g.planId ? comp.get(cellKey(st.id, g.planId, f.id)) : legacy?.score) ?? null : null;
        if (value !== null && !isComponentMark(value, f.max))
            throw Error(`Invalid saved mark for ${g.name}.`);
        return { value, eligible, editable: eligible && !data.termLocked && !data.lockedSubjects.includes(g.id) && !isPublishedSubject(data, st.login_id, g.id) && f.source === 'manual' && (!!g.planId || legacy?.source !== 'cbt') };
    })));
    return { classId, className, students: data.students, groups, cells };
}
export function headers(layout: Layout): unknown[][] {
    const top: unknown[] = ['Subject'], bottom: unknown[] = ['Name/Score'];
    for (const g of layout.groups)
        g.fields.forEach((f, i) => { top.push(i === 0 ? g.name : ''); bottom.push(g.planId ? `${f.label} /${f.max}${f.source === 'cbt' ? (layout.allowRecordedCbt ? ' (CBT)' : ' (locked)') : ''}` : f.max); });
    return [top, bottom];
}
export function gridFor(layout: Layout): unknown[][] {
    return [...headers(layout), ...layout.students.map((s, i) => [s.name, ...layout.cells[i].map(c => c.value ?? '')])];
}
export function parseLayout(grid: unknown[][], snapshot: Layout, current: Layout): Change[] {
    if (!!snapshot.allowRecordedCbt !== !!current.allowRecordedCbt) throw Error('Score editing permissions changed. Download a fresh workbook.');
    if (snapshot.classId !== current.classId || snapshot.className !== current.className || JSON.stringify(snapshot.students) !== JSON.stringify(current.students) || JSON.stringify(snapshot.groups) !== JSON.stringify(current.groups))
        throw Error('Class roster or assessment configuration changed. Download a fresh workbook.');
    const head = headers(current);
    const width = head[0].length;
    if (!Array.isArray(snapshot.cells) || snapshot.cells.length !== current.students.length)
        throw Error('Workbook metadata is incomplete.');
    for (let r = 0; r < 2; r++) {
        for (let c = 0; c < width; c++)
            if ((grid[r]?.[c] ?? '') !== head[r][c])
                throw Error('Workbook headings were changed.');
    }
    if (grid.slice(current.students.length + 2).some(row => row.some(x => !blank(x))) || grid.some(row => row.slice(width).some(x => !blank(x))))
        throw Error('Unexpected extra rows or columns.');
    const fields = current.groups.flatMap(g => g.fields.map(f => ({ g, f })));
    const changes: Change[] = [];
    current.students.forEach((st, i) => {
        const row = grid[i + 2];
        if (!row || row[0] !== st.name)
            throw Error('Student names or row order changed. Download a fresh workbook.');
        if (!Array.isArray(snapshot.cells[i]) || snapshot.cells[i].length !== fields.length)
            throw Error('Workbook metadata is incomplete.');
        fields.forEach(({ g, f }, j) => {
            const old = snapshot.cells[i][j], now = current.cells[i][j];
            const raw = row[j + 1];
            if (!old || typeof old.editable !== 'boolean' || typeof old.eligible !== 'boolean' || (old.value !== null && !isComponentMark(old.value, f.max)))
                throw Error('Invalid workbook metadata.');
            const value = blank(raw) ? null : raw;
            if (value === old.value)
                return;
            // CBT permission is opt-in by the live teacher layout, never by metadata alone.
            const recordedCbt = !!current.allowRecordedCbt && !!snapshot.allowRecordedCbt && !!g.planId && old.value !== null && now.value !== null;
            if (!old.editable || !now.editable || !old.eligible || !now.eligible || (f.source === 'cbt' && !recordedCbt))
                throw Error(`${st.name}: ${g.name} ${f.label} is protected.`);
            if (value === null)
                return; // Blank never deletes an existing score.
            if (!isComponentMark(value, f.max))
                throw Error(`${st.name}: ${g.name} ${f.label} must be a whole mark from 0 to ${f.max}.`);
            if (now.value !== old.value)
                throw Error(`${st.name}: ${g.name} ${f.label} changed since download. Download a fresh workbook.`);
            changes.push({ studentId: st.id, loginId: st.login_id, subjectId: g.id, planId: g.planId, component: f.id, score: value, expected: old.value });
        });
    });
    return changes;
}
