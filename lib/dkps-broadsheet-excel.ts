import type { WorkBook } from 'xlsx';
import { gridFor, parseLayout, META_SHEET, WORKBOOK_VERSION, type Layout, type Change } from './dkps-broadsheet-model';
export type Snapshot = {
    sheet: string;
    layout: Layout;
};
const color = (argb: string) => ({ argb: `FF${argb}` });
const navy = '071F3D', gold = 'D4AD58', pale = 'F4E8CB', light = 'F2F6FB', border = 'DCE5F0';
export async function downloadBroadsheet(layouts: Layout[], termId: string, filename: string) {
    const ExcelJS = (await import('exceljs')).default;
    const wb = new ExcelJS.Workbook();
    wb.creator = 'De Kings Perfection Private School';
    wb.subject = 'Assessment scores';
    const snapshots: Snapshot[] = [];
    const used = new Set([META_SHEET.toLowerCase()]);
    for (const layout of layouts) {
        if (!layout.students.length || !layout.groups.length)
            continue;
        const base = (layout.className.replace(/[\\/?*\[\]:]/g, ' ').replace(/^'+|'+$/g, '').trim() || 'Class').slice(0, 31);
        let name = base;
        for (let i = 2; used.has(name.toLowerCase()); i++)
            name = `${base.slice(0, 26)}-${i}`;
        used.add(name.toLowerCase());
        const ws = wb.addWorksheet(name, { views: [{ state: 'frozen', xSplit: 1, ySplit: 2, topLeftCell: 'B3' }], pageSetup: { orientation: 'landscape', paperSize: 9, fitToPage: true, fitToWidth: 1, fitToHeight: 0 }, properties: { defaultRowHeight: 30 } });
        const grid = gridFor(layout);
        ws.addRows(grid as (string | number)[][]);
        ws.getColumn(1).width = 38;
        ws.getRow(1).height = 38;
        ws.getRow(2).height = 33;
        let column = 2;
        const fields = layout.groups.flatMap(g => g.fields);
        for (const g of layout.groups) {
            if (g.fields.length > 1)
                ws.mergeCells(1, column, 1, column + g.fields.length - 1);
            for (const f of g.fields) {
                ws.getColumn(column).width = g.planId ? (f.source === 'cbt' ? 21 : 16) : 14;
                if (!g.planId)
                    ws.getCell(2, column).numFmt = '0" marks"';
                column++;
            }
        }
        for (let col = 1; col < column; col++) {
            const top = ws.getCell(1, col), sub = ws.getCell(2, col);
            top.fill = { type: 'pattern', pattern: 'solid', fgColor: color(navy) };
            top.font = { name: 'Aptos', size: 12, bold: true, color: color('FFFFFF') };
            top.alignment = { horizontal: col === 1 ? 'left' : 'center', vertical: 'middle', wrapText: true, indent: col === 1 ? 1 : 0 };
            top.border = { bottom: { style: 'medium', color: color(gold) } };
            sub.fill = { type: 'pattern', pattern: 'solid', fgColor: color(col === 1 ? gold : pale) };
            sub.font = { name: 'Aptos', size: 11, bold: true, color: color(navy) };
            sub.alignment = { horizontal: col === 1 ? 'left' : 'center', vertical: 'middle', wrapText: true, indent: col === 1 ? 1 : 0 };
            sub.border = { bottom: { style: 'medium', color: color(gold) } };
        }
        layout.students.forEach((_, i) => {
            const row = ws.getRow(i + 3);
            row.height = 32;
            const n = row.getCell(1);
            n.font = { name: 'Aptos', size: 13, bold: true, color: color(navy) };
            n.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
            n.fill = { type: 'pattern', pattern: 'solid', fgColor: color(i % 2 ? 'FFFFFF' : light) };
            n.border = { bottom: { style: 'hair', color: color(border) }, right: { style: 'thin', color: color(gold) } };
            layout.cells[i].forEach((v, j) => { const cell = row.getCell(j + 2); cell.font = { name: 'Aptos', size: 12, color: color(navy) }; cell.alignment = { horizontal: 'center', vertical: 'middle' }; cell.fill = { type: 'pattern', pattern: 'solid', fgColor: color(!v.editable ? 'E9EDF2' : i % 2 ? 'FFFFFF' : light) }; cell.border = { bottom: { style: 'hair', color: color(border) }, right: { style: 'hair', color: color(border) } }; cell.protection = { locked: !v.editable }; if (v.editable)
                cell.dataValidation = { type: 'whole', operator: 'between', allowBlank: true, showErrorMessage: true, errorStyle: 'stop', errorTitle: 'Invalid score', error: `Enter a whole-number score from 0 to ${fields[j].max}.`, formulae: [0, fields[j].max] }; });
        });
        ws.pageSetup.horizontalCentered = true;
        ws.pageSetup.printTitlesRow = '1:2';
        await ws.protect('', { spinCount: 1, selectLockedCells: true, selectUnlockedCells: true }); // accidental-edit protection, not authentication
        snapshots.push({ sheet: name, layout });
    }
    if (!snapshots.length)
        throw Error('No students or subjects found.');
    const meta = wb.addWorksheet(META_SHEET);
    meta.state = 'veryHidden';
    meta.addRow([WORKBOOK_VERSION, termId]);
    const json = JSON.stringify(snapshots);
    for (let i = 0; i < json.length; i += 15000)
        meta.addRow([json.slice(i, i + 15000)]);
    const buf = await wb.xlsx.writeBuffer();
    const url = URL.createObjectURL(new Blob([buf as BlobPart], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export async function readSnapshots(wb: WorkBook, termId: string): Promise<Snapshot[] | null> {
    const XLSX = await import('xlsx');
    const meta = wb.Sheets[META_SHEET];
    if (!meta)
        return null;
    for (const ws of Object.values(wb.Sheets))
        if (Object.keys(ws).some(k => !k.startsWith('!') && ws[k]?.f))
            throw Error('Formulas are not allowed in score workbooks.');
    const rows = XLSX.utils.sheet_to_json<unknown[]>(meta, { header: 1, defval: '', raw: true });
    if (rows[0]?.[0] !== WORKBOOK_VERSION || rows[0]?.[1] !== termId)
        throw Error('Workbook belongs to a different term or version.');
    const parsed = JSON.parse(rows.slice(1).map(r => String(r[0] ?? '')).join('')) as Snapshot[];
    if (!Array.isArray(parsed) || !parsed.length || parsed.length > 200 || parsed.some(s => !s || typeof s.sheet !== 'string' || !s.layout || typeof s.layout.classId !== 'string') || new Set(parsed.map(s => s.sheet)).size !== parsed.length || new Set(parsed.map(s => s.layout.classId)).size !== parsed.length)
        throw Error('Invalid workbook metadata.');
    if (wb.SheetNames.length !== parsed.length + 1 || parsed.some(s => s.sheet === META_SHEET || !wb.Sheets[s.sheet]))
        throw Error('Workbook tabs were changed.');
    return parsed;
}
export async function readChanges(wb: WorkBook, snapshot: Snapshot, current: Layout): Promise<Change[]> {
    const XLSX = await import('xlsx');
    return parseLayout(XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[snapshot.sheet], { header: 1, defval: '', raw: true }), snapshot.layout, current);
}
