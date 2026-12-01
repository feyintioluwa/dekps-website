import { isComponentMark } from "./assessment-components";
export const COMPONENT_WORKBOOK_VERSION = "DKPS_COMPONENTS_V1";
export const COMPONENT_WORKBOOK_HEADERS = ["Student ID", "Login ID", "Student", "Component", "Maximum", "Original score", "New score"] as const;
export type WorkbookRow = {studentId:string;loginId:string;name:string;component:string;max:number;original:number|null};
export type WorkbookChange = {studentId:string;component:string;score:number};
const rowKey=(studentId:string,component:string)=>`${studentId}|${component}`;
export function makeComponentSheet(planId:string,termId:string,rows:WorkbookRow[]):unknown[][] {
  return [[COMPONENT_WORKBOOK_VERSION,planId,termId],[...COMPONENT_WORKBOOK_HEADERS],...rows.map(r=>[r.studentId,r.loginId,r.name,r.component,r.max,r.original??"",r.original??""])];
}
export function parseComponentSheet(grid:unknown[][],planId:string,termId:string,allowed:WorkbookRow[]):WorkbookChange[] {
  if(grid[0]?.[0]!==COMPONENT_WORKBOOK_VERSION||grid[0]?.[1]!==planId||grid[0]?.[2]!==termId)throw Error("Workbook belongs to a different assessment or term.");
  if(COMPONENT_WORKBOOK_HEADERS.some((h,i)=>grid[1]?.[i]!==h))throw Error("Workbook headers were changed.");
  const known=new Map(allowed.map(r=>[rowKey(r.studentId,r.component),r]));
  const seen=new Set<string>(); const changes:WorkbookChange[]=[];
  for(const [index,cells] of grid.slice(2).entries()){
    if(cells.every(v=>v===""||v==null))continue;
    const [studentId,loginId,,component,max,original,newScore]=cells;
    const key=rowKey(String(studentId),String(component));const row=known.get(key);
    if(!row||String(loginId)!==row.loginId||max!==row.max||seen.has(key))throw Error(`Invalid or duplicate entry on row ${index+3}.`);
    seen.add(key);
    const expected=original===""||original==null?null:original;
    if(expected!==row.original)throw Error(`Original score changed on row ${index+3}. Download a fresh workbook.`);
    if(newScore===""||newScore==null)continue; // blanks never delete a saved mark
    if(!isComponentMark(newScore,row.max))throw Error(`Invalid score on row ${index+3} (maximum ${row.max}).`);
    if(newScore!==expected)changes.push({studentId:row.studentId,component:row.component,score:newScore});
  }
  if(changes.length>400)throw Error("Workbook contains more than 400 changes. Split the workbook before saving.");
  return changes;
}
