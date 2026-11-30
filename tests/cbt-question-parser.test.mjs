// Node 22+: node --experimental-strip-types --test tests/cbt-question-parser.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import {parseQuestions,appendQuestionDraft} from "../lib/cbt-question-parser.ts";
const inline="What is 2+2?\nA) 3\nB) 4\nC) 5\nD) 6\nAnswer: B";
const keyed="1. What is 3+3?\nA) 6\nB) 7\n\nAnswer Key:\n1. A";
test("existing inline format remains valid",()=>{
  const r=parseQuestions(inline);
  assert.deepEqual(r.errors,[]);assert.equal(r.qs[0].correct,"B");
});
test("separate answer key is parsed",()=>{
  const r=parseQuestions(keyed);
  assert.deepEqual(r.errors,[]);assert.equal(r.qs[0].correct,"A");
});
test("append after an answer key",()=>{
  const r=parseQuestions(appendQuestionDraft(keyed,inline));
  assert.deepEqual(r.errors,[]);assert.deepEqual(r.qs.map(q=>q.correct),["A","B"]);
});
test("append two independently numbered imports",()=>{
  const r=parseQuestions(appendQuestionDraft(keyed,keyed));
  assert.deepEqual(r.errors,[]);assert.equal(r.qs.length,2);
});
test("duplicate empty option is rejected",()=>{
  const r=parseQuestions("Question?\nA)\nA) yes\nB) no\nAnswer: A");
  assert.match(r.errors.join(" "),/duplicate option A/);
});
test("conflicting inline and separate answer keys are rejected",()=>{
  const r=parseQuestions(inline+"\n\nAnswer Key:\n1. A");
  assert.match(r.errors.join(" "),/conflicts/);
});
test("invalid existing draft remains editable",()=>{
  const bad="Question without options";
  assert.ok(appendQuestionDraft(bad,inline).startsWith(bad));
});
test("mathematical markup is preserved",()=>{
  const r=parseQuestions("Solve [[frac:4|2]].\nA) 2\nB) 3\nAnswer: A");
  assert.deepEqual(r.errors,[]);assert.equal(r.qs[0].question,"Solve [[frac:4|2]].");
});
