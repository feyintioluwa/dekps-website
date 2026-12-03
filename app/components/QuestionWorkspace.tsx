"use client";

import { useEffect, useState } from "react";
import QuestionImagePicker from "./QuestionImagePicker";

export type QuestionDraft = {
  question_type: "obj" | "fill_blank" | "short_answer" | "essay";
  question: string;
  a: string;
  b: string;
  c: string;
  d: string;
  correct: string;
  accepted_answers: string[];
  marks: number;
  passage_text: string | null;
  marking_guide?: string | null;
};
export type ExistingQuestionDraft = QuestionDraft & { id: string };

type Props = {
  disabled: boolean;
  initial?: ExistingQuestionDraft;
  onSave: (question: QuestionDraft, image: File | null, id?: string) => Promise<void>;
  onCancelEdit?: () => void;
  onDirtyChange?: (dirty:boolean)=>void;
};

const TYPES: Array<{ id: QuestionDraft["question_type"]; title: string; description: string }> = [
  { id: "obj", title: "Multiple choice", description: "Select an option" },
  { id: "fill_blank", title: "Fill in the gap", description: "Complete the sentence" },
  { id: "short_answer", title: "Short answer", description: "Type a brief answer" },
  { id: "essay", title: "Essay", description: "Teacher-marked answer" },
];

export default function QuestionWorkspace({ disabled, initial, onSave, onCancelEdit, onDirtyChange }: Props) {
  const [type, setType] = useState<QuestionDraft["question_type"]>(initial?.question_type ?? "obj");
  const [question, setQuestion] = useState(initial?.question ?? "");
  const [a, setA] = useState(initial?.a ?? "");
  const [b, setB] = useState(initial?.b ?? "");
  const [c, setC] = useState(initial?.c ?? "");
  const [d, setD] = useState(initial?.d ?? "");
  const [correct, setCorrect] = useState(initial?.correct ?? "A");
  const [acceptedText, setAcceptedText] = useState(initial?.accepted_answers?.join("\n") ?? "");
  const [guide,setGuide]=useState(initial?.marking_guide??"");
  const [marks, setMarks] = useState(String(initial?.marks ?? 1));
  const [passageEnabled, setPassageEnabled] = useState(!!initial?.passage_text);
  const [passage, setPassage] = useState(initial?.passage_text ?? "");
  const [image, setImage] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const dirty=!!initial||!!(question.trim()||a.trim()||b.trim()||c.trim()||d.trim()||acceptedText.trim()||guide.trim()||image);
  useEffect(()=>{onDirtyChange?.(dirty);},[dirty,onDirtyChange]);
  useEffect(()=>()=>onDirtyChange?.(false),[onDirtyChange]);

  async function save() {
    if (disabled || saving) return;
    const markValue = Number(marks);
    const accepted = acceptedText.split(/\r?\n/).map(value => value.trim()).filter(Boolean);
    if (!question.trim()) return setError("Enter the question first.");
    if (!Number.isInteger(markValue) || markValue < 1 || markValue > 100) return setError("Marks must be a whole number from 1 to 100.");
    if (type === "obj") {
      if (!a.trim() || !b.trim() || !c.trim() || !d.trim()) return setError("Enter all four options A–D.");
      const selected = ({ A: a, B: b, C: c, D: d } as Record<string, string>)[correct];
      if (!selected?.trim()) return setError("Choose a correct answer whose option has been filled in.");
    }
    if ((type === "fill_blank" || type === "short_answer") && !accepted.length) return setError("Add at least one accepted answer. Put each alternative on a new line.");
    if (accepted.some(value => value.length > 250)) return setError("Each accepted answer must be 250 characters or fewer.");
    if (passageEnabled && !passage.trim()) return setError("Enter the shared passage or turn off the passage option.");
    if (passage.length > 12000) return setError("The passage must be 12,000 characters or fewer.");

    const payload: QuestionDraft = {
      question_type: type,
      question: question.trim(),
      a: type === "obj" ? a.trim() : "",
      b: type === "obj" ? b.trim() : "",
      c: type === "obj" ? c.trim() : "",
      d: type === "obj" ? d.trim() : "",
      correct: type === "obj" ? correct : "",
      accepted_answers: type === "fill_blank" || type === "short_answer" ? accepted : [],
      marks: markValue,
      passage_text: passageEnabled ? passage.trim() : null,
      marking_guide: type==="essay"?guide.trim()||null:null,
    };

    setSaving(true);
    setError("");
    try {
      await onSave(payload, image, initial?.id);
      if (initial) onCancelEdit?.();
      else {
        setQuestion(""); setA(""); setB(""); setC(""); setD("");
        setCorrect("A"); setAcceptedText(""); setGuide(""); setMarks("1"); setImage(null);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save this question.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="dk-qw" id="dk-question-workspace" aria-labelledby="dk-qw-title">
      <div className="dk-qw-head">
        <div>
          <span className="dk-qw-kicker">QUESTION BUILDER</span>
          <h3 id="dk-qw-title">{initial ? "Edit question" : "Question workspace"}</h3>
          <p>Create ordinary questions, typed answers, diagrams and comprehension questions together in this assessment.</p>
        </div>
        <span className="dk-qw-count">Mixed question types</span>
      </div>

      <div className="dk-qw-section">
        <strong className="dk-qw-label">Choose question type</strong>
        <div className="dk-qw-type-grid" role="group" aria-label="Choose question type">
          {TYPES.map(item => (
            <button key={item.id} type="button" className={"dk-qw-type" + (type === item.id ? " is-active" : "")} aria-pressed={type === item.id} disabled={disabled || saving} onClick={() => { setType(item.id); setError(""); }}>
              <span className="dk-qw-type-top" aria-hidden="true">
                <span className="dk-qw-type-icon">{item.id === "obj" ? "A–D" : item.id === "fill_blank" ? "___" : item.id === "short_answer" ? "Aa" : "¶"}</span>
                <span className="dk-qw-type-indicator">{type === item.id ? "✓" : ""}</span>
              </span>
              <strong>{item.title}</strong>
              <small>{item.description}</small>
            </button>
          ))}
        </div>
      </div>

      <div className="dk-qw-fields">
        <label className="dk-qw-field dk-qw-question">
          <span>Question</span>
          <textarea rows={3} maxLength={1500} value={question} disabled={disabled || saving} onChange={e => setQuestion(e.target.value)} placeholder={type === "fill_blank" ? "Example: The capital of Nigeria is ______." : "Type the question here…"} />
        </label>
        <label className="dk-qw-field dk-qw-marks">
          <span>Marks</span>
          <input type="number" min={1} max={100} step={1} inputMode="numeric" value={marks} disabled={disabled || saving} onChange={e => setMarks(e.target.value)} />
        </label>
      </div>

      {type === "obj" ? (
        <fieldset className="dk-qw-options">
          <legend>Answer options and correct answer</legend>
          <div className="dk-qw-option-grid">
            {(["A", "B", "C", "D"] as const).map(letter => {
              const value = ({ A: a, B: b, C: c, D: d })[letter];
              const setter = ({ A: setA, B: setB, C: setC, D: setD })[letter];
              return (
                <label className={"dk-qw-option" + (correct === letter ? " is-correct" : "")} key={letter}>
                  <span className="dk-qw-option-letter">{letter}</span>
                  <input type="text" maxLength={300} value={value} disabled={disabled || saving} onChange={e => setter(e.target.value)} placeholder={"Option " + letter} />
                  <input type="radio" name="dk-qw-correct" checked={correct === letter} disabled={disabled || saving || !value.trim()} onChange={() => setCorrect(letter)} aria-label={"Mark option " + letter + " as correct"} />
                </label>
              );
            })}
          </div>
          <small>Select the radio button beside the correct option. All four options are required.</small>
        </fieldset>
      ) : type === "fill_blank" || type === "short_answer" ? (
        <label className="dk-qw-field">
          <span>{type === "fill_blank" ? "Accepted missing word(s) or phrase(s)" : "Accepted answer(s)"}</span>
          <textarea rows={3} maxLength={3000} value={acceptedText} disabled={disabled || saving} onChange={e => setAcceptedText(e.target.value)} placeholder={"Photosynthesis\nPhotosynthesis process"} />
          <small>Enter one accepted answer per line. Matching ignores letter case and extra spaces. Add spelling variants where appropriate.</small>
        </label>
      ) : (
        <div className="dk-qw-manual-note" role="note">
          <strong>Teacher marking required</strong>
          <span>Students will type a response. Their final score stays pending until an assigned teacher awards marks in Results.</span>
          <label className="dk-qw-field">Marking guide (teachers only, optional)<textarea rows={4} maxLength={4000} value={guide} disabled={disabled||saving} onChange={e=>setGuide(e.target.value)} placeholder="Expected points and partial marks"/></label>
        </div>
      )}

      <div className="dk-qw-passage">
        <label className="dk-qw-toggle">
          <input type="checkbox" checked={passageEnabled} disabled={disabled || saving} onChange={e => { setPassageEnabled(e.target.checked); setError(""); }} />
          <span><strong>Attach a shared comprehension passage</strong><small>Keep this enabled while adding several questions that use the same passage. Turn it off for ordinary questions.</small></span>
        </label>
        {passageEnabled && (
          <label className="dk-qw-field">
            <span>Comprehension passage</span>
            <textarea rows={7} maxLength={12000} value={passage} disabled={disabled || saving} onChange={e => setPassage(e.target.value)} placeholder="Paste or type the passage here. Add the related questions one after another while this passage remains selected." />
            <small>The passage is saved with each question added while this option is enabled.</small>
          </label>
        )}
      </div>

      <div className="dk-qw-image">
        <div><strong>Image or diagram (optional)</strong><small>Attach a diagram to this question. For a diagram that belongs to a shared passage, attach it to the first question in that passage.</small></div>
        <QuestionImagePicker file={image} onChange={setImage} disabled={disabled || saving} uploading={saving && !!image} />
        {initial && <small>To replace or remove an existing image, use “Manage saved images and passages” below.</small>}
      </div>

      {error && <p className="dk-qw-error" role="alert">{error}</p>}
      <div className="dk-qw-footer">
        {initial && <button type="button" className="dk-qw-secondary" disabled={disabled || saving} onClick={onCancelEdit}>Cancel edit</button>}
        <button id="dk-qw-save" type="button" className="dk-qw-primary" disabled={disabled || saving} onClick={() => void save()}>{saving ? "Saving question…" : initial ? "Update question" : "Save question"}</button>
      </div>
    </section>
  );
}
