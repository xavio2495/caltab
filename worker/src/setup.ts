// Adds and styles the worker's tabs in a sheet shared with it. Safe to run again: it only
// writes into cells that are empty, and replaces the formatting it added before.
import { DASHBOARD, styleRequests } from "../template/style.ts";
import { CONTENT, GRID, LAYOUT, TABS, VERSION } from "../template/template.ts";
import type { Cell, Sheets, Write } from "./google.ts";

const DETAILS = "sheets(properties,conditionalFormats,bandedRanges,protectedRanges,charts.chartId)";
const column = (letters: string) => [...letters].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0);
const letters = (n: number): string => (n > 26 ? letters(Math.floor((n - 1) / 26)) : "") + String.fromCharCode(65 + ((n - 1) % 26));

/** Runs setup when tabs are missing or the layout is older; true when it did. */
export async function ensure(s: Sheets) {
  const titles: string[] = (await s.meta()).sheets.map((x: any) => x.properties.title);
  if (TABS.every((t) => titles.includes(t)) && Number((await s.get([LAYOUT.version]))[0][0]?.[0]) >= VERSION) return false;
  await setup(s);
  return true;
}

export async function setup(s: Sheets) {
  const found: any[] = (await s.meta()).sheets.map((x: any) => x.properties);
  const existing: string[] = found.map((p) => p.title);
  const missing = TABS.filter((t) => !existing.includes(t));
  const structure: unknown[] = [
    // every minute, or NOW() would not move once the worker stops and nothing would read as stale
    { updateSpreadsheetProperties: { properties: { timeZone: "Etc/GMT", autoRecalc: "MINUTE" }, fields: "timeZone,autoRecalc" } },
    // grows a worker tab that is too small; nothing is ever shrunk
    ...found
      .filter((p) => TABS.includes(p.title) && p.gridProperties && (p.gridProperties.rowCount < GRID.rowCount || p.gridProperties.columnCount < GRID.columnCount))
      .map((p) => ({
        updateSheetProperties: {
          properties: { sheetId: p.sheetId, gridProperties: { rowCount: Math.max(p.gridProperties.rowCount, GRID.rowCount), columnCount: Math.max(p.gridProperties.columnCount, GRID.columnCount) } },
          fields: "gridProperties(rowCount,columnCount)",
        },
      })),
    ...missing.map((title) => ({ addSheet: { properties: { title, hidden: title === "_caltab", gridProperties: GRID } } })),
  ];
  await s.update(structure);

  // new tabs get everything; older ones only the cells still empty, so nothing typed is replaced
  const writes: Write[] = CONTENT.filter(([range]) => missing.includes(range.split("!")[0]));
  const older = CONTENT.filter(([range]) => !missing.includes(range.split("!")[0]));
  if (older.length) {
    const now = await s.get(older.map(([range]) => range), "FORMULA");
    older.forEach(([range, values], k) => {
      const [tab, start] = range.split("!");
      const [, c, r] = start.match(/^([A-Z]+)(\d+)/)!;
      values.forEach((row, i) => row.forEach((value: Cell, j) => {
        if (value !== "" && (now[k][i]?.[j] ?? "") === "") writes.push([`${tab}!${letters(column(c) + j)}${Number(r) + i}`, [[value]]]);
      }));
    });
  }
  // the Dashboard is the worker's own, and is rewritten
  await s.set([...writes, ...DASHBOARD], "USER_ENTERED");

  await s.update(styleRequests((await s.meta(DETAILS)).sheets));
  await s.set([[LAYOUT.version, [[VERSION]]]]);
}
