// Adds the tabs the worker reads and writes. Existing tabs are left untouched.
import { checkOurs } from "../../worker/src/setup.ts";
import { CONTENT } from "../../worker/template/template.ts";
import { excelSheets } from "./excel-sheets.ts";

// Risk is left out: its formulas are written for Google Sheets.
export const TABS = ["Settings", "Drivers", "Orders", "Audit", "_caltab", "Recurring", "ModelCells"];
// workbooks made before these tabs keep working without them; the refresh checks their headings
const OPTIONAL = ["Recurring", "ModelCells"];

export async function setup(excel: any) {
  // the worker's code writes to any tab by a Caltab name, so a user's own one stops the setup
  const sheets = excelSheets(excel);
  await checkOurs(sheets, (await sheets.meta()).sheets.map((s: any) => s.properties.title));
  await excel.run({ delayForCellEdit: true }, async (context: any) => {
    const list = context.workbook.worksheets;
    list.load("items/name");
    await context.sync();
    const existing: string[] = list.items.map((s: any) => s.name);
    for (const tab of TABS.filter((t) => !existing.includes(t))) {
      const sheet = list.add(tab);
      for (const [ref, values] of CONTENT) {
        if (ref.split("!")[0] !== tab) continue;
        sheet.getRange(ref.split("!")[1].split(":")[0]).getResizedRange(values.length - 1, values[0].length - 1).values = values;
      }
      if (tab === "Orders") {
        // not before, not after, filled at (UTC)
        for (const [ref, cols] of [["F2:G101", 2], ["R2:R101", 1]] as const)
          sheet.getRange(ref).numberFormat = Array.from({ length: 100 }, () => Array(cols).fill("yyyy-mm-dd hh:mm"));
      }
      if (tab === "Recurring") {
        sheet.getRange("F2:F51").numberFormat = Array.from({ length: 50 }, () => ["hh:mm"]);
        sheet.getRange("M2:M51").numberFormat = Array.from({ length: 50 }, () => ["yyyy-mm-dd hh:mm"]);
      }
      if (tab === "_caltab") sheet.visibility = "Hidden";
    }
    await context.sync();
  });
}

/** True only for tabs this add-in or the worker made, so a user's own "Orders" tab is never written. */
export async function ready(excel: any): Promise<boolean> {
  return excel.run({ delayForCellEdit: true }, async (context: any) => {
    const list = context.workbook.worksheets;
    list.load("items/name");
    await context.sync();
    const names: string[] = list.items.map((s: any) => s.name);
    if (!TABS.every((t) => OPTIONAL.includes(t) || names.includes(t))) return false;
    const heads = CONTENT.filter(([ref]) => /^(Settings|Drivers|Orders|Audit)!A1/.test(ref) && names.includes(ref.split("!")[0])).map(([ref, values]) => {
      const range = list.getItem(ref.split("!")[0]).getRange("A1");
      range.load("values");
      return { range, want: values[0][0] };
    });
    await context.sync();
    return heads.every(({ range, want }) => range.values[0][0] === want);
  });
}
