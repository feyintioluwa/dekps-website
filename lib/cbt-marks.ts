export type CbtKind = "test1" | "test2" | "exam" | "combined";
export const assessmentLabel = (kind:string) =>
  kind==="combined"?"Combined assessment":kind==="exam"?"Examination":kind==="test2"?"Test 2":kind==="test1"?"Test":"Assessment";
export const defaultMaxScore = (kind:string) => kind==="combined"?100:kind==="exam"?60:kind==="test2"?20:40;
export function assessmentMarks(kind:unknown,maxScore:unknown):{kind:CbtKind;max_score:number}|null {
  if(kind==="combined")return {kind,max_score:100};
  if(kind==="exam")return {kind,max_score:60};
  if(kind==="test2")return Number(maxScore)===20?{kind,max_score:20}:null;
  if(kind==="test1"||kind==null||kind===""){
    const max=Number(maxScore??40);
    return max===20||max===40?{kind:"test1",max_score:max}:null;
  }
  return null;
}
// Existing teacher score entry accepts integers. Round CA once, then use
// the remainder for exam to preserve the original total exactly.
export function splitCombinedScore(total:number){
  if(!Number.isInteger(total)||total<0||total>100)throw new Error("Combined score must be an integer from 0 to 100");
  const ca=Math.round(total*40/100);
  return {ca,exam:total-ca};
}
export function combineTwentyMarkTests(first:number,second:number){
  if(![first,second].every(x=>Number.isInteger(x)&&x>=0&&x<=20))throw new Error("Each test must be an integer from 0 to 20");
  return first+second;
}
// Fail closed until the actual cbt_submit implementation, uniqueness rules,
// score history and manual adjustment protection have been migrated and tested.
export const EXTENDED_CBT_MARKS_READY = false;
