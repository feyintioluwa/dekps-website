/** Stage 6.2A: pure component-scoring model. Not wired to production writes yet.
 * Legacy scores remain test1 (CA /40) and exam (Exam /60).
 */
export type CaMode = 'manual40' | 'cbt40' | 'twoTests20' | 'cbtPractical20';
export type ExamMode = 'manual60' | 'cbt60' | 'objTheory';
export type ScorePlan = { ca: CaMode; exam: ExamMode } | { combined: true };
export type ComponentId = 'ca' | 'cbt_ca' | 'test1' | 'test2' | 'practical' | 'exam' | 'cbt_exam' | 'obj' | 'theory' | 'combined';
export type ScoreComponent = { id: ComponentId; label: string; max: number; group: 'ca' | 'exam' | 'combined'; source: 'manual' | 'cbt' };
export type ComponentValues = Partial<Record<ComponentId, number | null>>;

export function components(plan: ScorePlan): ScoreComponent[] {
  if ('combined' in plan) return [{ id: 'combined', label: 'Combined CBT', max: 100, group: 'combined', source: 'cbt' }];
  const ca: Record<CaMode, ScoreComponent[]> = {
    manual40: [{ id: 'ca', label: 'CA', max: 40, group: 'ca', source: 'manual' }],
    cbt40: [{ id: 'cbt_ca', label: 'CBT test', max: 40, group: 'ca', source: 'cbt' }],
    twoTests20: [{ id: 'test1', label: 'Test 1', max: 20, group: 'ca', source: 'manual' }, { id: 'test2', label: 'Test 2', max: 20, group: 'ca', source: 'manual' }],
    cbtPractical20: [{ id: 'cbt_ca', label: 'CBT test', max: 20, group: 'ca', source: 'cbt' }, { id: 'practical', label: 'Practical', max: 20, group: 'ca', source: 'manual' }],
  };
  const exam: Record<ExamMode, ScoreComponent[]> = {
    manual60: [{ id: 'exam', label: 'Exam', max: 60, group: 'exam', source: 'manual' }],
    cbt60: [{ id: 'cbt_exam', label: 'CBT examination', max: 60, group: 'exam', source: 'cbt' }],
    objTheory: [{ id: 'obj', label: 'OBJ (CBT)', max: 20, group: 'exam', source: 'cbt' }, { id: 'theory', label: 'Theory', max: 40, group: 'exam', source: 'manual' }],
  };
  return [...ca[plan.ca], ...exam[plan.exam]];
}

export function isComponentMark(value: unknown, max: number): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= max;
}

export function summarizeComponents(plan: ScorePlan, values: ComponentValues) {
  const fields = components(plan);
  const invalid = fields.filter(f => values[f.id] != null && !isComponentMark(values[f.id], f.max)).map(f => f.id);
  const missing = fields.filter(f => values[f.id] == null).map(f => f.id);
  const sum = (group: 'ca' | 'exam'): number | null => {
    const groupFields = fields.filter(f => f.group === group);
    if (!groupFields.length || groupFields.some(f => !isComponentMark(values[f.id], f.max))) return null;
    return groupFields.reduce((total, f) => total + (values[f.id] as number), 0);
  };
  let ca = sum('ca'), exam = sum('exam');
  if ('combined' in plan && isComponentMark(values.combined, 100)) {
    // Round CA once and assign the remainder to Exam so total is conserved.
    ca = Math.round(values.combined * 0.4);
    exam = values.combined - ca;
  }
  return { ca, exam, total: ca !== null && exam !== null ? ca + exam : null, missing, invalid, complete: !missing.length && !invalid.length };
}

/** UI validation only; production authorization and source locks must be server-side. */
export function acceptsManualComponent(plan: ScorePlan, id: ComponentId, value: unknown): boolean {
  const field = components(plan).find(f => f.id === id);
  return !!field && field.source === 'manual' && isComponentMark(value, field.max);
}
