// Adds the worker's tabs to a sheet shared with it. Existing tabs are left untouched.
import { CONTENT, NAMED_FUNCTIONS, TABS } from "../template/template.ts";
import type { Sheets } from "./google.ts";

export async function setup(s: Sheets) {
  const existing: string[] = (await s.meta()).sheets.map((x: any) => x.properties.title);
  const missing = TABS.filter((t) => !existing.includes(t));
  if (missing.length) {
    await s.update([
      { updateSpreadsheetProperties: { properties: { timeZone: "Etc/GMT" }, fields: "timeZone" } },
      ...missing.map((title) => ({
        addSheet: { properties: { title, hidden: title === "_caltab", gridProperties: { rowCount: 320, columnCount: 32 } } },
      })),
    ]);
    // only into tabs we just created, so a second run never resets the wallet or the shocks
    await s.set(CONTENT.filter(([range]) => missing.includes(range.split("!")[0])), "USER_ENTERED");
    if (missing.includes("Settings")) {
      const id = (await s.meta()).sheets.find((x: any) => x.properties.title === "Settings").properties.sheetId;
      await s.update([
        { setDataValidation: { range: { sheetId: id, startRowIndex: 1, endRowIndex: 2, startColumnIndex: 1, endColumnIndex: 2 }, rule: { condition: { type: "BOOLEAN" } } } },
      ]);
    }
  }
  console.log("Named functions (Data > Named functions, once per template):");
  for (const f of NAMED_FUNCTIONS) console.log(`\n${f.name}(${f.args.join(", ")})\n${f.formula}`);
}
