"use client";

export type FormatValues = { kind: string; maxScore: string; duration: string; instructions: string };
const formats = [
  { id: "ca20", kind: "test1", maxScore: "20", label: "CA Test", description: "20 CBT marks with a separate practical component when configured." },
  { id: "ca40", kind: "test1", maxScore: "40", label: "Full CA", description: "A 40-mark continuous assessment." },
  { id: "obj", kind: "obj", maxScore: "20", label: "OBJ Examination", description: "20 objective marks, with theory entered separately." },
  { id: "exam", kind: "exam", maxScore: "60", label: "Full CBT Examination", description: "A 60-mark computer-based examination." },
  { id: "combined", kind: "combined", maxScore: "100", label: "Combined CBT", description: "A combined 100-mark CA and examination." },
] as const;

export function assessmentFormatLabel(value: Pick<FormatValues, "kind" | "maxScore">) {
  const item = formats.find(f => f.kind === value.kind && f.maxScore === value.maxScore);
  return item ? `${item.label} · ${item.maxScore} marks` : "Choose an assessment format";
}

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
  const restricted = (kind: string) => (kind === "obj" || kind === "combined") && !configuration;
  return (
    <div className="cbt6-format-fields">
      <div className="cbt6-format-label">Assessment format</div>
      <div className="cbt6-format-options" role="group" aria-label="Assessment format">
        {formats.map(item => {
          const active = selected?.id === item.id;
          const unavailable = restricted(item.kind);
          return (
            <button key={item.id} type="button"
              className={`cbt6-format-card${active ? " is-selected" : ""}${unavailable ? " is-unavailable" : ""}`}
              aria-pressed={active}
              aria-label={`${item.label}, ${item.maxScore} marks${unavailable ? ", unavailable until component scoring is configured" : ""}`}
              disabled={unavailable}
              onClick={() => onChange({ kind: item.kind, maxScore: item.maxScore })}>
              <span className="cbt6-format-card-top">
                <strong>{item.label}</strong>
                <span className="cbt6-format-card-marks">{item.maxScore}</span>
              </span>
              <small>{item.description}</small>
              <span className="cbt6-format-card-state">{active ? "Selected" : unavailable ? "Unavailable" : "Choose format"}</span>
            </button>
          );
        })}
      </div>
      {!configuration && <p className="cbt6-format-note">OBJ 20 and Combined CBT require component-scoring configuration. Formats that would change a subject's existing scoring setup may also need administrator review.</p>}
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