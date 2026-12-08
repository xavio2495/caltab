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
const OTHERS = ["Odds", "Intents", "Watches", "Alerts", "Policy"];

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
  const before = x.writes.length;
  await session(excelSheets(x), () => relay, () => true).refresh();
  return x.writes.slice(before).map((w) => w.split("!")[0]);
}

test("a user's own tab with one of these names is never written", async () => {
  const written = await run(false);
  assert.deepEqual(written.filter((t) => OTHERS.includes(t)), []);
});

test("the same tabs with Caltab's headings are written as before", async () => {
  const written = await run(true);
  for (const tab of ["Odds", "Intents", "Watches", "Policy"]) assert.ok(written.includes(tab), tab);
});
