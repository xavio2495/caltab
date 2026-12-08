// Adds the worker's tabs to a sheet shared with it. Existing tabs are left untouched.
import { CONTENT, GRID, paste, TABS } from "../template/template.ts";
import type { Sheets } from "./google.ts";

export async function setup(s: Sheets) {
  const found: any[] = (await s.meta()).sheets.map((x: any) => x.properties);
  const existing: string[] = found.map((p) => p.title);
  // grows a worker tab that is too small; nothing is ever shrunk
  const small = found.filter((p) => TABS.includes(p.title) && p.gridProperties && (p.gridProperties.rowCount < GRID.rowCount || p.gridProperties.columnCount < GRID.columnCount));
  if (small.length) {
    await s.update(small.map((p) => ({
      updateSheetProperties: {
        properties: { sheetId: p.sheetId, gridProperties: { rowCount: Math.max(p.gridProperties.rowCount, GRID.rowCount), columnCount: Math.max(p.gridProperties.columnCount, GRID.columnCount) } },
        fields: "gridProperties(rowCount,columnCount)",
      },
    })));
  }
  const missing = TABS.filter((t) => !existing.includes(t));
  if (missing.length) {
    await s.update([
      // every minute, or NOW() would not move once the worker stops and nothing would read as stale
      { updateSpreadsheetProperties: { properties: { timeZone: "Etc/GMT", autoRecalc: "MINUTE" }, fields: "timeZone,autoRecalc" } },
      ...missing.map((title) => ({
        addSheet: { properties: { title, hidden: title === "_caltab", gridProperties: GRID } },
      })),
    ]);
    // only into tabs we just created, so a second run never resets the wallet or the shocks
    await s.set(CONTENT.filter(([range]) => missing.includes(range.split("!")[0])), "USER_ENTERED");
    const ids = new Map<string, number>((await s.meta()).sheets.map((x: any) => [x.properties.title, x.properties.sheetId]));
    // zero-based, end exclusive
    const range = (tab: string, row: number, rows: number, col: number, cols = 1) => ({
      sheetId: ids.get(tab), startRowIndex: row, endRowIndex: row + rows, startColumnIndex: col, endColumnIndex: col + cols,
    });
    const checkbox = { condition: { type: "BOOLEAN" } };
    const requests: unknown[] = [];
    if (missing.includes("Settings")) requests.push({ setDataValidation: { range: range("Settings", 1, 1, 1), rule: checkbox } });
    if (missing.includes("Settings")) {
      const oneOf = { type: "ONE_OF_LIST", values: [{ userEnteredValue: "testnet" }, { userEnteredValue: "mainnet" }] };
      requests.push({ setDataValidation: { range: range("Settings", 2, 1, 1), rule: { condition: oneOf, strict: true, showCustomUi: true } } });
    }
    if (missing.includes("Drivers")) requests.push({ setDataValidation: { range: range("Drivers", 1, 50, 15), rule: checkbox } });
    if (missing.includes("Intents")) requests.push({ setDataValidation: { range: range("Intents", 1, 50, 3), rule: checkbox } });
    if (missing.includes("Watches")) {
      requests.push({ setDataValidation: { range: range("Watches", 1, 50, 6), rule: checkbox } });
      requests.push({ repeatCell: { range: range("Watches", 1, 50, 10), cell: { userEnteredFormat: { numberFormat: { type: "DATE_TIME", pattern: "yyyy-mm-dd hh:mm" } } }, fields: "userEnteredFormat.numberFormat" } });
    }
    if (missing.includes("Alerts")) {
      requests.push({ repeatCell: { range: range("Alerts", 1, 200, 0), cell: { userEnteredFormat: { numberFormat: { type: "DATE_TIME", pattern: "yyyy-mm-dd hh:mm" } } }, fields: "userEnteredFormat.numberFormat" } });
    }
    if (missing.includes("Recurring")) {
      const format = (col: number, type: string, pattern: string) => ({
        repeatCell: { range: range("Recurring", 1, 50, col), cell: { userEnteredFormat: { numberFormat: { type, pattern } } }, fields: "userEnteredFormat.numberFormat" },
      });
      requests.push({ setDataValidation: { range: range("Recurring", 1, 50, 11), rule: checkbox } }, format(5, "TIME", "hh:mm"), format(12, "DATE_TIME", "yyyy-mm-dd hh:mm"));
    }
    if (missing.includes("Risk")) {
      requests.push({
        addConditionalFormatRule: {
          index: 0,
          rule: {
            ranges: [range("Risk", 0, 320, 0, 21)],
            booleanRule: {
              condition: { type: "CUSTOM_FORMULA", values: [{ userEnteredValue: "=NOW()-$B$1>10/1440" }] },
              format: { backgroundColor: { red: 0.85, green: 0.85, blue: 0.85 }, textFormat: { foregroundColor: { red: 0.5, green: 0.5, blue: 0.5 }, strikethrough: true } },
            },
          },
        },
      });
    }
    if (missing.includes("Audit")) {
      requests.push({ setDataValidation: { range: range("Audit", 0, 1, 1), rule: checkbox } });
      for (const [formula, red, green] of [['=$B3="verified"', 0.82, 0.93], ['=LEFT($B3,8)="MISMATCH"', 0.96, 0.8]] as const) {
        requests.push({
          addConditionalFormatRule: {
            index: 0,
            rule: {
              ranges: [range("Audit", 2, 998, 0, 8)],
              booleanRule: { condition: { type: "CUSTOM_FORMULA", values: [{ userEnteredValue: formula }] }, format: { backgroundColor: { red, green, blue: 0.82 } } },
            },
          },
        });
      }
    }
    if (missing.includes("Orders")) {
      const format = (col: number, cols: number) => ({
        repeatCell: { range: range("Orders", 1, 100, col, cols), cell: { userEnteredFormat: { numberFormat: { type: "DATE_TIME", pattern: "yyyy-mm-dd hh:mm" } } }, fields: "userEnteredFormat.numberFormat" },
      });
      requests.push(
        { setDataValidation: { range: range("Orders", 1, 100, 8), rule: checkbox } },
        format(5, 2),
        format(17, 1),
        {
          addConditionalFormatRule: {
            index: 0,
            rule: {
              ranges: [range("Orders", 1, 100, 0, 18)],
              booleanRule: { condition: { type: "CUSTOM_FORMULA", values: [{ userEnteredValue: '=$K2="refused"' }] }, format: { backgroundColor: { red: 0.96, green: 0.8, blue: 0.8 } } },
            },
          },
        },
      );
    }
    if (requests.length) await s.update(requests);
  }
  // dates are written as numbers; this only sets how the "as of" cell shows, so it is safe to repeat
  const risk = (await s.meta()).sheets.find((x: any) => x.properties.title === "Risk")?.properties.sheetId;
  await s.update([{
    repeatCell: {
      range: { sheetId: risk, startRowIndex: 0, endRowIndex: 1, startColumnIndex: 1, endColumnIndex: 2 },
      cell: { userEnteredFormat: { numberFormat: { type: "DATE_TIME", pattern: "yyyy-mm-dd hh:mm:ss" } } },
      fields: "userEnteredFormat.numberFormat",
    },
  }]);
  console.log(`Named functions (Data > Named functions > Add new function), once per template:\n\n${paste()}`);
}
