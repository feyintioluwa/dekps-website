"use client";

export type FormatValues = { kind: string; maxScore: string; duration: string; instructions: string };
const formats = [
  { id: "ca20", kind: "test1", maxScore: "20", label: "CA Test — 20 marks" },
  { id: "ca40", kind: "test1", maxScore: "40", label: "Full CA — 40 marks" },
  { id: "obj", kind: "obj", maxScore: "20", label: "Examination (OBJ) — 20 marks" },
  { id: "exam", kind: "exam", maxScore: "60", label: "Full CBT Examination — 60 marks" },
  { id: "combined", kind: "combined", maxScore: "100", label: "Combined CBT — 100 marks" },
] as const;

export function canCreateFormat(value: FormatValues, configuration: boolean) {
  const format = formats.find(f => f.kind === value.kind && f.maxScore === value.maxScore);
  return !!format &&
    (!(value.kind === "obj" || value.kind === "combined") || configuration) &&
    /^\d+$/.test(value.duration) && Number(value.duration) >= 1 && Number(value.duration) <= 600;
}

export default function AssessmentFormatFields({ value, onChange, configuration }: {
  value: FormatValues;
  onChange: (patch: Partial<FormatValues>) => void;
  configuration: boolean;
}) {
  const selected = formats.find(f => f.kind === value.kind && f.maxScore === value.maxScore);
  const advancedReady = configuration;
  const restricted = (kind: string) => (kind === "obj" || kind === "combined") && !advancedReady;
  return (
    <div className="cbt6-format-fields">
      <label className="cbt6-field-label">Assessment format
        <select value={selected?.id ?? ""} onChange={e => {
          const next = formats.find(f => f.id === e.target.value);
          if (next && !restricted(next.kind)) onChange({ kind: next.kind, maxScore: next.maxScore });
        }}>
          {!selected && <option value="" disabled>Select assessment format</option>}
          {formats.map(f => <option key={f.id} value={f.id} disabled={restricted(f.kind)}>{f.label}{restricted(f.kind) ? " (unavailable)" : ""}</option>)}
        </select>
      </label>
      {value.kind === "test1" && value.maxScore === "20" && configuration && <p className="cbt6-format-note">20 CBT marks and 20 practical marks for newly configured subjects.</p>}
      {value.kind === "obj" && <p className="cbt6-format-note">20 objective marks and 40 theory marks entered separately.</p>}
      {value.kind === "combined" && <p className="cbt6-format-note">The system allocates the CBT result to CA /40 and Exam /60.</p>}
      <div className="cbt6-format-pair">
        <label className="cbt6-field-label">Maximum marks<input value={selected ? `${selected.maxScore} marks` : "—"} readOnly /></label>
        <label className="cbt6-field-label">Duration (minutes)<input type="text" inputMode="numeric" value={value.duration} onChange={e => onChange({ duration: e.target.value })} /></label>
      </div>
      <label className="cbt6-field-label">Instructions (optional)<textarea rows={3} placeholder="Enter assessment instructions…" value={value.instructions} onChange={e => onChange({ instructions: e.target.value })} /></label>
    </div>
  );
}
