import assert from "node:assert/strict";
import { test } from "node:test";
import { excelSheets } from "../src/excel-sheets.ts";
import { session } from "../src/session.ts";
import { ready, setup } from "../src/setup.ts";
import { fakeExcel } from "./fake-excel.ts";

test("a recurring line in the workbook becomes one order, put to the relay once", async () => {
  const x = fakeExcel();
  await setup(x);
  const now = new Date(Date.now() + 10 * 60_000);
  const line = { B: "SOL", C: "buy", D: 1, E: "daily", F: (now.getUTCHours() * 60 + now.getUTCMinutes()) / 1440, G: 60, H: 60, I: 1, J: "sign", L: true };
  x.put("Settings!B1", "W".repeat(32));
  for (const [c, v] of Object.entries(line)) x.put(`Recurring!${c}2`, v);
  const rows: any[] = [];
  const live = session(excelSheets(x), () => async (path, method) => {
    if (path.startsWith("/v1/hedges/")) return {};
    if (method === "PUT") {
      rows.push({ id: path.split("/").pop(), status: "pending", link: "https://relay/r/1", fill: null });
      return rows.at(-1);
    }
    if (path === "/v1/rows") return { rows };
    return { asOf: Date.now(), markets: { SOL: { mark: 100, tickSizeUsd: 0.01, lotSize: 0.1 } }, account: { positions: [] } };
  }, () => true);
  await live.refresh();
  await live.refresh();
  assert.equal(rows.length, 1);
  assert.equal(x.value("Orders!A2"), rows[0].id);
  assert.equal(x.value("Orders!T2"), x.value("Recurring!A2"));
  assert.equal(x.value("Orders!A3"), "");
  x.writes.length = 0;
  await live.refresh();
  assert.deepEqual(x.writes, []);
});

test("a workbook without the Recurring tab stays usable", async () => {
  const x = fakeExcel();
  await setup(x);
  x.sheets.delete("Recurring");
  assert.equal(await ready(x), true);
});
