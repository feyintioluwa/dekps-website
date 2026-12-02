"use client";

import { useId, useRef, useState } from "react";

type Source = {
  id: string;
  subject_id: string;
  class_id: string;
  kind: string;
  is_published: boolean;
};
type Question = {
  id: string;
  question: string;
  option_a: string;
  option_b: string;
  option_c: string | null;
  option_d: string | null;
  correct: string;
  question_type?: string;
  marks?: number;
  passage_text?: string | null;
  image_path?: string | null;
  accepted_answers?: string[];
};
type SourceProps = {
  sources: Source[];
  label: (a: Source) => string;
  disabled: boolean;
};

function uniqueSources(sources: Source[]) {
  return Array.from(new Map(sources.map(a => [a.id, a])).values());
}

function EmptyState({ title, description }: { title: string; description: string }) {
  return (
    <div className="dk-bank-empty" role="status">
      <span className="dk-bank-empty-icon" aria-hidden="true">
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
          <path d="M4 5h6a2 2 0 0 1 2 2v13a3 3 0 0 0-3-3H4zM20 5h-6a2 2 0 0 0-2 2v13a3 3 0 0 1 3-3h5z" />
        </svg>
      </span>
      <div><strong>{title}</strong><p>{description}</p></div>
    </div>
  );
}

export default function QuestionBank({ sources, label, load, onAdd, onCopy, disabled }: SourceProps & {
  load: (id: string) => Promise<Question[]>;
  onAdd: (text: string) => void;
  onCopy?: (sourceId: string, questionIds: string[]) => Promise<void>;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [source, setSource] = useState("");
  const [query, setQuery] = useState("");
  const [questions, setQuestions] = useState<Question[]>([]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const seq = useRef(0);
  const available = uniqueSources(sources);
  const validSource = available.some(a => a.id === source) ? source : "";
  const visible = validSource ? questions.filter(q => (onCopy || ((q.question_type ?? "obj") === "obj" && /^[ABCD]$/.test(q.correct))) && q.question.toLowerCase().includes(query.trim().toLowerCase())) : [];
  const selection = validSource ? questions.filter(q => selected.has(q.id)) : [];

  async function choose(next: string) {
    const n = ++seq.current;
    setSource(next); setQuestions([]); setSelected(new Set());
    setQuery(""); setMessage(""); setError(""); setLoading(!!next);
    if (!next) return;
    try {
      const q = await load(next);
      if (seq.current === n) setQuestions(Array.from(new Map(q.map(item => [item.id, item])).values()));
    } catch (e) {
      if (seq.current === n) setError(e instanceof Error ? e.message : "Unable to load questions.");
    } finally {
      if (seq.current === n) setLoading(false);
    }
  }

  async function copy() {
    if (disabled || loading || !selection.length) return;
    setError("");
    try {
      if (onCopy) {
        await onCopy(validSource, selection.map(q => q.id));
        setSelected(new Set());
        setMessage(`${selection.length} question${selection.length === 1 ? "" : "s"} copied with their question type, marks, passages and saved image references.`);
        return;
      }
      const clean = (value: string | null) => String(value ?? "").trim().replace(/\\s*\\n\\s*/g, " ");
      const blocks = selection.filter(q => (q.question_type ?? "obj") === "obj" && /^[ABCD]$/.test(q.correct)).map(q => [
        clean(q.question), "A) " + clean(q.option_a), "B) " + clean(q.option_b),
        ...(q.option_c ? ["C) " + clean(q.option_c)] : []),
        ...(q.option_d ? ["D) " + clean(q.option_d)] : []),
        "Answer: " + q.correct,
      ].join("\\n"));
      if (!blocks.length) throw new Error("This question bank can only copy OBJ questions through the text importer.");
      onAdd(blocks.join("\\n\\n"));
      setSelected(new Set());
      setMessage(`${blocks.length} OBJ question${blocks.length === 1 ? "" : "s"} copied to draft. Review validation before saving.`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not copy the selected questions.");
    }
  }

  return (
    <section className="dk-bank" aria-labelledby={`${id}-heading`}>
      <div className="dk-bank-head">
        <div>
          <h3 id={`${id}-heading`}>Question bank</h3>
          <p>Reuse questions from other accessible assessments in this subject.</p>
        </div>
        {!!available.length && <button className="dk-bank-secondary" type="button" aria-expanded={open} aria-controls={`${id}-body`} onClick={() => setOpen(v => !v)}>{open ? "Close question bank" : "Browse question bank"}</button>}
      </div>
      {!available.length ? <EmptyState title="No previous assessments" description="Questions from other assessments in this subject will appear here once available." /> : open && (
        <div className="dk-bank-body" id={`${id}-body`}>
          <p className="dk-bank-note">{onCopy ? "Copies preserve question type, marks, accepted answers, shared passages and saved image references." : "This question bank can copy standard OBJ questions. Use the teacher question workspace for typed answers, images and comprehension passages."}</p>
          <label className="dk-bank-field">
            Source assessment
            <select value={validSource} disabled={disabled} onChange={e => void choose(e.target.value)}>
              <option value="">Choose source assessment</option>
              {available.map(a => <option key={a.id} value={a.id}>{label(a)}</option>)}
            </select>
          </label>
          {!validSource ? <p className="dk-bank-note">Select an assessment to browse its saved questions.</p> : loading ? <p role="status" className="dk-bank-note">Loading questions…</p> : error ? (
            <div className="dk-bank-error" role="alert"><p>{error}</p><button type="button" className="dk-bank-secondary" disabled={disabled} onClick={() => void choose(validSource)}>Try again</button></div>
          ) : !questions.length ? <EmptyState title="No saved questions" description="This assessment does not contain any questions to reuse yet." /> : (
            <>
              <label className="dk-bank-field">
                Search questions
                <input type="search" placeholder="Search question text" value={query} disabled={disabled} onChange={e => setQuery(e.target.value)} />
              </label>
              <div className="dk-bank-tools">
                <span className="dk-bank-count" role="status">{selection.length} selected · {visible.length} shown</span>
                <div className="dk-bank-actions">
                  <button type="button" className="dk-bank-secondary" disabled={disabled || !visible.length || visible.every(q => selected.has(q.id))} onClick={() => setSelected(p => new Set([...p, ...visible.map(q => q.id)]))}>Select visible</button>
                  <button type="button" className="dk-bank-secondary" disabled={disabled || !selection.length} onClick={() => setSelected(new Set())}>Clear selection</button>
                </div>
              </div>
              {visible.length ? <div className="dk-bank-list" aria-label="Questions to copy">
                {visible.map(q => <label className="dk-bank-check" key={q.id}>
                  <input type="checkbox" checked={selected.has(q.id)} disabled={disabled} onChange={e => { const checked = e.target.checked; setSelected(p => { const next = new Set(p); if (checked) next.add(q.id); else next.delete(q.id); return next; }); }} />
                  <span className="dk-bank-check-copy"><span>{q.question}</span><small>{(q.question_type ?? "obj") === "obj" ? "Multiple choice" : q.question_type === "fill_blank" ? "Fill in the gap" : q.question_type === "short_answer" ? "Short answer" : "Essay"} · {q.marks ?? 1} mark(s){q.passage_text ? " · Passage" : ""}{q.image_path ? " · Image" : ""}</small></span>
                </label>)}
              </div> : <p className="dk-bank-note" role="status">No questions match your search.</p>}
              <div className="dk-bank-footer">
                <button type="button" className="dk-bank-primary" disabled={disabled || !selection.length} onClick={() => void copy()}>{selection.length ? (onCopy ? `Copy ${selection.length} question${selection.length === 1 ? "" : "s"} with content` : `Copy ${selection.length} OBJ question${selection.length === 1 ? "" : "s"} to draft`) : "Copy questions to draft"}</button>
                {message && <p role="status" className="dk-bank-note">{message}</p>}
              </div>
            </>
          )}
        </div>
      )}
    </section>
  );
}

export function RandomQuestionPull({ sources, label, disabled, selected, onSelect, count, onCount, onPull }: SourceProps & {
  selected: Set<string>;
  onSelect: (ids: Set<string>) => void;
  count: string;
  onCount: (count: string) => void;
  onPull: () => void | Promise<void>;
}) {
  const id = useId();
  const available = uniqueSources(sources);
  const activeSelection = available.filter(a => selected.has(a.id));
  const n = Number(count);
  const valid = /^\d+$/.test(count.trim()) && Number.isInteger(n) && n >= 1 && n <= 200;
  return (
    <section className="dk-bank" aria-labelledby={`${id}-heading`}>
      <div className="dk-bank-head"><div>
        <h3 id={`${id}-heading`}>Build exam from tests</h3>
        <p>Pull random questions from existing tests in this subject. Previously linked questions are skipped.</p>
      </div></div>
      {!available.length ? <EmptyState title="No source tests available" description="Create a test for this subject before pulling random questions." /> : (
        <div className="dk-bank-body">
          <fieldset className="dk-bank-fieldset">
            <legend>Choose source tests</legend>
            <div className="dk-bank-list" aria-label="Source tests">
              {available.map(a => <label key={a.id} className="dk-bank-check">
                <input type="checkbox" checked={selected.has(a.id)} disabled={disabled} onChange={e => { const next = new Set(activeSelection.map(item => item.id)); if (e.target.checked) next.add(a.id); else next.delete(a.id); onSelect(next); }} />
                <span>{label(a)}</span>
              </label>)}
            </div>
          </fieldset>
          <p className="dk-bank-count" role="status">{activeSelection.length} source test{activeSelection.length === 1 ? "" : "s"} selected</p>
          {!!activeSelection.length && <>
            <div className="dk-bank-pull-row">
              <label className="dk-bank-field">Number of questions
                <input type="number" inputMode="numeric" min={1} max={200} step={1} value={count} disabled={disabled} onChange={e => onCount(e.target.value)} aria-invalid={!valid} />
              </label>
              <button className="dk-bank-primary" type="button" disabled={disabled || !valid} onClick={() => { if (!disabled && valid) void onPull(); }}>Pull random questions</button>
            </div>
            {!valid && <p className="dk-bank-error" role="status">Enter a whole number from 1 to 200.</p>}
          </>}
        </div>
      )}
    </section>
  );
}
