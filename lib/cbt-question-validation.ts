export type QIn = {
  id?: string;
  question: string;
  a?: string;
  b?: string;
  c?: string;
  d?: string;
  correct?: string;
  question_type?: "obj" | "fill_blank" | "short_answer" | "essay";
  accepted_answers?: string[];
  marks?: number;
  passage_text?: string | null;
  marking_guide?: string | null;
};


const LETTERS = ["A","B","C","D"];
export function validQuestion(q: QIn): boolean {
  if (!q || typeof q.question !== "string" || !q.question.trim() || q.question.trim().length > 1500) return false;
  const type = q.question_type ?? "obj";
  const marks = Number(q.marks ?? 1);
  if (!["obj", "fill_blank", "short_answer", "essay"].includes(type)) return false;
  if (!Number.isInteger(marks) || marks < 1 || marks > 100) return false;
  if (String(q.passage_text ?? "").length > 12000) return false;
  if (q.marking_guide != null && (typeof q.marking_guide !== "string" || q.marking_guide.length > 4000)) return false;

  if (type === "obj") {
    if (![q.a,q.b,q.c,q.d].every(v=>typeof v==="string"&&v.trim().length>0&&v.trim().length<=300)) return false;
    if (!LETTERS.includes(String(q.correct ?? ""))) return false;
    const options: Record<string, string> = { A: q.a ?? "", B: q.b ?? "", C: q.c ?? "", D: q.d ?? "" };
    return !!String(options[String(q.correct)] ?? "").trim();
  }
  if (type === "fill_blank" || type === "short_answer") {
    const accepted = Array.isArray(q.accepted_answers) ? q.accepted_answers : [];
    return accepted.length > 0 && accepted.length <= 20
      && accepted.every(value => typeof value === "string" && value.trim().length > 0 && value.trim().length <= 250);
  }
  return true;
}


export function questionFields(q:QIn){
  const type=q.question_type??"obj";
  return {question:q.question.trim(),option_a:type==="obj"?q.a!.trim():"",option_b:type==="obj"?q.b!.trim():"",option_c:type==="obj"?q.c!.trim():"",option_d:type==="obj"?q.d!.trim():"",correct:type==="obj"?q.correct!:"",question_type:type,accepted_answers:type==="fill_blank"||type==="short_answer"?(q.accepted_answers??[]).map(a=>a.trim()):[],marks:Number(q.marks??1),passage_text:String(q.passage_text??"").trim()||null,marking_guide:type==="essay"?String(q.marking_guide??"").trim()||null:null};
}
