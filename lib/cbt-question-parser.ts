import { validQuestion } from "./cbt-question-validation";
export type ParsedQuestion = { question: string; a: string; b: string; c: string; d: string; correct: string; question_type?: "obj"|"fill_blank"|"short_answer"|"essay"; accepted_answers?: string[]; marks?: number; passage_text?: string|null; marking_guide?: string|null };
function parseObjective(text: string): { qs: ParsedQuestion[]; errors: string[] } {
  const qs: ParsedQuestion[] = [], errors: string[] = [];
  const lines = text.replace(/\r\n?/g,"\n").replace(/^\uFEFF/,"").split("\n");
  const key = new Map<number,string>();
  const blocks: {number:number; lines:string[]}[] = [];
  let current: string[] = [], number = 1, inKey = false, blank = false;
  const flush = () => { if(current.length) { blocks.push({number,lines:current}); current=[]; number=blocks.length+1; } };
  for(const raw of lines) {
    const line=raw.trim().replace(/^\(([a-d])\)\s*/i,"$1) ").replace(/^(?:ans\.?|correct answer)\s*[:=-]\s*/i,"Answer: ");
    if(!line){blank=true;continue;}
    if(/^(?:answer\s*key|answers|correct answers)\s*:?\s*$/i.test(line)){flush();inKey=true;continue;}
    if(inKey){
      const parts=line.split(/[,;]\s*|\s+(?=\d+\s*[.):=-])/).filter(Boolean);
      for(const part of parts){
        const m=part.match(/^(\d+)\s*[.):=-]\s*([a-d])\s*$/i);
        if(!m){errors.push("Invalid answer key entry: "+part);continue;}
        const n=Number(m[1]), a=m[2].toUpperCase();
        if(key.has(n)) errors.push("Duplicate answer key entry for question "+n);
        key.set(n,a);
      }
      continue;
    }
    const numbered=line.match(/^(\d+)[.)]\s+(.+)$/);
    const hasOptions=current.some(x=>/^[a-d][).:]\s*/i.test(x));
    if(numbered && (!current.length || hasOptions)){flush();number=Number(numbered[1]);current.push(numbered[2]);}
    else if((blank || current.some(x=>/^answer\s*[:=-]\s*[a-d][.)]?$/i.test(x))) && hasOptions && !/^(?:[a-d][).:]|answer\s*[:=-])/i.test(line)){flush();current.push(line);}
    else current.push(line);
    blank=false;
  }
  flush();
  const seen=new Set<number>();
  const seenText=new Set<string>();
  for(const block of blocks){
    const n=block.number;
    const q:ParsedQuestion={question:"",a:"",b:"",c:"",d:"",correct:""};
    const question:string[]=[];
    const issues:string[]=[];
    let last:"a"|"b"|"c"|"d"|null=null;
    const optionsSeen=new Set<string>();
    if(seen.has(n)) issues.push("duplicate question number");
    seen.add(n);
    for(const line of block.lines){
      const o=line.match(/^([a-d])[).:]\s*(.*)$/i);
      const a=line.match(/^answer\s*[:=-]\s*([a-d])(?:\s*[.)])?\s*$/i);
      if(a){if(q.correct)issues.push("multiple answers");q.correct=a[1].toUpperCase();last=null;}
      else if(/^answer\s*[:=-]/i.test(line)){issues.push("invalid answer");last=null;}
      else if(o){last=o[1].toLowerCase() as "a"|"b"|"c"|"d";if(optionsSeen.has(last))issues.push("duplicate option "+last.toUpperCase());optionsSeen.add(last);q[last]=o[2];}
      else if(last)q[last]+=" "+line;
      else if(q.correct)issues.push("unexpected text after answer");
      else question.push(line);
    }
    q.question=question.join("\n").trim();
    const keyed=key.get(n);
    if(keyed && q.correct && keyed!==q.correct)issues.push("inline answer conflicts with answer key");
    q.correct=q.correct||keyed||"";
    if(!q.question)issues.push("missing question text");
    if(!q.a.trim()||!q.b.trim()||!q.c.trim()||!q.d.trim())issues.push("all four options A–D are required");
    if(q.question.length>1500 || [q.a,q.b,q.c,q.d].some(x=>x.length>300))issues.push("question or option exceeds length limit");
    const signature=q.question.toLowerCase().replace(/\s+/g," ").trim();
    if(seenText.has(signature))issues.push("duplicate question text");
    seenText.add(signature);
    if(!q.correct)issues.push("missing correct answer");
    else if(!q[q.correct.toLowerCase() as "a"|"b"|"c"|"d"]?.trim())issues.push("correct answer points to an empty option");
    if(issues.length)errors.push("Question "+n+": "+issues.join(", "));
    else qs.push(q);
  }
  for(const n of key.keys())if(!seen.has(n))errors.push("Answer key references missing question "+n);
  if(blocks.length>200)errors.push("Add no more than 200 questions per batch");
  if(!blocks.length)errors.push("No questions detected");
  return {qs,errors};
}


// Explicit typed blocks can be mixed with traditional A–D blocks. Never infer
// a missing answer or change a teacher's answer key.
export function parseQuestions(text:string):{qs:ParsedQuestion[];errors:string[]}{
  const raw=text.replace(/\r\n?/g,"\n").trim();
  if(!/^Type\s*:/im.test(raw))return parseObjective(raw);
  const qs:ParsedQuestion[]=[],errors:string[]=[];
  const blocks=raw.split(/\n\s*\n/).filter(x=>x.trim());
  const seen=new Set<string>();
  for(const [index,block] of blocks.entries()){
    const n=index+1;
    const typed=block.match(/^Type\s*:\s*(obj|fill_blank|short_answer|essay)\s*\n/i);
    let q:ParsedQuestion|undefined;
    if(!typed){
      const result=parseObjective(block);
      if(result.errors.length||result.qs.length!==1){errors.push("Block "+n+": "+(result.errors.join(", ")||"expected one question"));continue;}
      q=result.qs[0];
    }else{
      const type=typed[1].toLowerCase() as NonNullable<ParsedQuestion["question_type"]>;
      const fields=new Map<string,string>();let invalid=false;
      for(const line of block.slice(typed[0].length).split("\n")){
        const m=line.match(/^(Question|A|B|C|D|Answer|Marks|Passage|Marking guide)\s*:\s*(.*)$/i);
        if(!m||fields.has(m[1].toLowerCase())){invalid=true;break;}
        fields.set(m[1].toLowerCase(),m[2].trim());
      }
      if(invalid){errors.push("Block "+n+": use one line per field; duplicate or unknown field");continue;}
      const question=fields.get("question")??"",answer=fields.get("answer")??"";
      q={question,a:fields.get("a")??"",b:fields.get("b")??"",c:fields.get("c")??"",d:fields.get("d")??"",correct:type==="obj"?answer.toUpperCase():"",question_type:type,accepted_answers:type==="fill_blank"||type==="short_answer"?answer.split("|").map(a=>a.trim()).filter(Boolean):[],marks:Number(fields.get("marks")??1),passage_text:fields.get("passage")??null,marking_guide:type==="essay"?(fields.get("marking guide")??null):null};
      if(!validQuestion(q)){errors.push("Block "+n+": check question, answer and marks");continue;}
    }
    const signature=q.question.toLowerCase().replace(/\s+/g," ").trim();
    if(seen.has(signature)){errors.push("Block "+n+": duplicate question text");continue;}
    seen.add(signature);qs.push(q);
  }
  if(blocks.length>200)errors.push("Add no more than 200 questions per batch");
  return {qs,errors};
}

// Convert independently valid drafts to unnumbered inline-answer blocks before
// combining them. This prevents a trailing answer key from swallowing new
// questions and prevents duplicate numbering from separate imported files.
export function appendQuestionDraft(existing:string,incoming:string):string {
  const canonical=(value:string)=>{
    const raw=value.trim();
    if(!raw)return "";
    const result=parseQuestions(raw);
    if(result.errors.length||!result.qs.length)return raw;
    return result.qs.map(q=>q.question_type?[`Type: ${q.question_type}`,`Question: ${q.question.replace(/\n/g," ")}`,...(q.question_type==="obj"?[`A: ${q.a}`,`B: ${q.b}`,`C: ${q.c}`,`D: ${q.d}`,`Answer: ${q.correct}`]:q.question_type==="essay"?[]:[`Answer: ${(q.accepted_answers??[]).join(" | ")}`]),`Marks: ${q.marks??1}`,...(q.marking_guide?[`Marking guide: ${q.marking_guide.replace(/\n/g," ")}`]:[]),...(q.passage_text?[`Passage: ${q.passage_text.replace(/\n/g," ")}`]:[])].join("\n"):[
      q.question,"A) "+q.a,"B) "+q.b,
      ...(q.c?["C) "+q.c]:[]),...(q.d?["D) "+q.d]:[]),
      "Answer: "+q.correct
    ].join("\n")).join("\n\n");
  };
  return [canonical(existing),canonical(incoming)].filter(Boolean).join("\n\n");
}
