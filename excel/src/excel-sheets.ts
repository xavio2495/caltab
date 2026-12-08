// The worker's Sheets interface over the open Excel workbook.
import type { Cell, Sheets, Write } from "../../worker/src/google.ts";

/** "'My Tab'!A1:B2" or "'My Tab'". */
function split(ref: string) {
  const bang = ref.lastIndexOf("!");
  const tab = bang < 0 ? ref : ref.slice(0, bang);
  return { tab: tab.replace(/^'(.*)'$/, "$1").replaceAll("''", "'"), address: bang < 0 ? "" : ref.slice(bang + 1) };
}

/** Text stays text: never run as a formula, never turned into a number or date (ids, memos, errors). */
const literal = (v: Cell) => (typeof v === "string" && v !== "" ? `'${v}` : v);

export function excelSheets(excel: any): Sheets {
  // waits while the user is typing in a cell instead of failing
  const run = <T>(work: (context: any) => Promise<T>): Promise<T> => excel.run({ delayForCellEdit: true }, work);
  const at = (context: any, ref: string) => {
    const { tab, address } = split(ref);
    return context.workbook.worksheets.getItem(tab).getRange(address);
  };

  /** A whole tab's formulas from A1. Spilled results are blanked: they move with live data. */
  async function wholeTab(context: any, ref: string): Promise<Cell[][]> {
    const sheet = context.workbook.worksheets.getItem(split(ref).tab);
    const used = sheet.getUsedRangeOrNullObject(true);
    await context.sync();
    if (used.isNullObject) return [];
    const range = sheet.getRange("A1").getBoundingRect(used);
    range.load("formulas");
    await context.sync();
    const grid: Cell[][] = range.formulas.map((row: Cell[]) => [...row]);
    const spills: { i: number; j: number; area: any }[] = [];
    grid.forEach((row, i) => row.forEach((v, j) => {
      if (typeof v !== "string" || !v.startsWith("=")) return;
      const area = range.getCell(i, j).getSpillingToRangeOrNullObject();
      area.load("rowCount,columnCount");
      spills.push({ i, j, area });
    }));
    await context.sync();
    for (const { i, j, area } of spills) {
      if (area.isNullObject) continue;
      for (let r = i; r < Math.min(i + area.rowCount, grid.length); r++)
        for (let c = j; c < Math.min(j + area.columnCount, grid[r].length); c++) if (r !== i || c !== j) grid[r][c] = "";
    }
    return grid;
  }

  const recalculate = (context: any) => context.workbook.application.calculate("Recalculate");

  return {
    get: (ranges, render) =>
      run(async (context) => {
        const field = render === "FORMULA" ? "formulas" : "values";
        const out: Cell[][][] = [];
        for (const ref of ranges) {
          if (!ref.includes("!")) {
            out.push(await wholeTab(context, ref));
            continue;
          }
          const range = at(context, ref);
          range.load(field);
          await context.sync();
          out.push(range[field]);
        }
        return out;
      }),
    set: (data: Write[], input = "RAW") =>
      run(async (context) => {
        for (const [ref, values] of data) {
          // the written block may be smaller than the named range
          const first = at(context, ref).getCell(0, 0);
          const range = first.getResizedRange(values.length - 1, values[0].length - 1);
          range.values = input === "RAW" ? values.map((row) => row.map(literal)) : values;
        }
        // so a driver flip is read back recalculated, in manual calculation mode too
        recalculate(context);
        await context.sync();
      }),
    clear: (ranges) =>
      run(async (context) => {
        for (const ref of ranges) at(context, ref).clear("Contents");
        recalculate(context);
        await context.sync();
      }),
    meta: () =>
      run(async (context) => {
        const list = context.workbook.worksheets;
        list.load("items/name");
        await context.sync();
        return { sheets: list.items.map((s: any) => ({ properties: { title: s.name } })) };
      }),
    // Google batchUpdate requests have no meaning here; setup.ts makes the tabs.
    update: async () => {
      throw new Error("not supported in Excel");
    },
  };
}
