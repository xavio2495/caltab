import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { markets } from "../../relay/src/state.ts";
import { CONTENT } from "../../worker/template/template.ts";
import { excelSheets } from "../src/excel-sheets.ts";
import { session } from "../src/session.ts";
import { fakeExcel } from "./fake-excel.ts";

const fx = JSON.parse(readFileSync(new URL("../../relay/test/fixtures/phoenix.json", import.meta.url), "utf8"));
const MADE = ["Settings", "Drivers", "Orders", "Audit", "_caltab"];
const OTHERS = ["Recurring", "ModelCells", "Odds", "Intents", "Watches", "Alerts", "Policy"];

const relay = async (path: string) => {
  if (path === "/v1/rows") return { rows: [] };
  if (path === "/v1/watches") return { watches: [{ id: "a".repeat(12), market: "SOL", condition: "price_above", value: 1, cooldownMinutes: 15, paused: false, action: { kind: "notify" } }] };
  if (path.startsWith("/v1/pm/")) return { status: "live", yes: 0.4, no: 0.6, question: "q", time: 1 };
  if (path === "/v1/policy") return { policy: {}, today: { day: "d", totalUsd: 0, markets: {} } };
  if (path.startsWith("/v1/state")) return { asOf: Date.now(), markets: markets(fx.markets, fx.stats, null, Date.now()), account: null };
  return {};
};

// cells that would set each writer going, under headings of the user's own choosing
async function run(ourHeadings: boolean) {
  const x = fakeExcel([...MADE, ...OTHERS]);
  for (const tab of OTHERS) {
    const head = CONTENT.find(([r]) => r.startsWith(`${tab}!A1`))![1][0];
    // "id" and "market" are headings a user might well have, so only the first cell matches
    head.forEach((h, i) => x.put(`${tab}!${String.fromCharCode(65 + i)}1`, ourHeadings || i === 0 ? (h as string) : "mine"));
  }
  x.put("Odds!A2", "POLY-1");
  x.put("Intents!A2", "buy 1 SOL at 59");
  x.put("ModelCells!A2", "price");
  x.put("ModelCells!C2", 1);
  x.put("Recurring!B2", "SOL");
  const before = x.writes.length;
  const live = session(excelSheets(x), () => relay, () => true);
  await live.refresh();
  // a watch is logged when it starts to hold, which takes a refresh after the one that first sees it
  await live.refresh();
  return { written: x.writes.slice(before).map((w) => w.split("!")[0]), notice: live.notice() };
}

test("a user's own tab with one of these names is never written", async () => {
  const { written, notice } = await run(false);
  assert.deepEqual(written.filter((t) => OTHERS.includes(t)), []);
  for (const tab of OTHERS) assert.ok(notice.includes(tab), `the pane names ${tab}`);
});

test("the same tabs with Caltab's headings are written as before", async () => {
  const { written, notice } = await run(true);
  assert.equal(notice, "");
  for (const tab of OTHERS) assert.ok(written.includes(tab), tab);
});
