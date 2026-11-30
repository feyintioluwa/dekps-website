// Node 22+: node --experimental-strip-types --test tests/cbt-marks.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import {assessmentMarks,splitCombinedScore,combineTwentyMarkTests,EXTENDED_CBT_MARKS_READY} from "../lib/cbt-marks.ts";
test("legacy maximum marks and validation",()=>{
 assert.deepEqual(assessmentMarks("test1",20),{kind:"test1",max_score:20});
 assert.deepEqual(assessmentMarks("test1",40),{kind:"test1",max_score:40});
 assert.deepEqual(assessmentMarks("exam",20),{kind:"exam",max_score:60});
 assert.equal(assessmentMarks("test1",100),null);
 assert.equal(assessmentMarks("unknown",40),null);
});
test("extended types",()=>{
 assert.deepEqual(assessmentMarks("test2",20),{kind:"test2",max_score:20});
 assert.deepEqual(assessmentMarks("combined",40),{kind:"combined",max_score:100});
 assert.equal(assessmentMarks("test2",40),null);
 assert.equal(EXTENDED_CBT_MARKS_READY,false);
});
test("all integer combined scores preserve total and caps",()=>{
 for(let total=0;total<=100;total++){
  const {ca,exam}=splitCombinedScore(total);
  assert.equal(ca+exam,total);assert.ok(ca>=0&&ca<=40);assert.ok(exam>=0&&exam<=60);
 }
 assert.deepEqual(splitCombinedScore(85),{ca:34,exam:51});
 assert.deepEqual(splitCombinedScore(90),{ca:36,exam:54});
 assert.deepEqual(splitCombinedScore(75),{ca:30,exam:45});
});
test("two 20 mark tests accumulate",()=>{
 assert.equal(combineTwentyMarkTests(16,20),36);
 assert.equal(combineTwentyMarkTests(20,20),40);
 assert.throws(()=>combineTwentyMarkTests(21,20));
});
