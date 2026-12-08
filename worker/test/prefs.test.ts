import assert from "node:assert/strict";
import { test } from "node:test";
import { tick } from "../src/sync.ts";
import type { Prefs } from "../src/surface.ts";
import { fake } from "./fake.ts";

const wallet = "FJ8kac6JtZHot1CVCj2JqqRy4DtJE1Usj16J5tqmoQdN";

async function run(cells: Record<string, string | boolean>, prefs?: Prefs) {
  const m = fake({ "Settings!B1": wallet, ...cells });
  const asked: string[] = [];
  const shared: any[] = [];
  await tick(m.sheets, async (path, method, body) => {
    asked.push(path);
    if (path.startsWith("/v1/hedges/") && method === "PUT") shared.push(body);
    return path === "/v1/rows" ? { rows: [] } : path === "/v1/watches" ? { watches: [] } : { asOf: 1, markets: {}, account: null };
  }, null, false, "", null, "sheet", prefs);
  return { says: m.cells.get("Settings!C5"), network: m.cells.get("_caltab!D1"), asked: asked.find((p) => p.startsWith("/v1/state"))!, share: shared[0].shareValues };
}

const dashboard: Prefs = { positions: "mainnet", shareModelValues: true };

test("the dashboard's settings apply only where the sheet leaves its own empty", async () => {
  const empty = await run({}, dashboard);
  assert.deepEqual([empty.network, empty.share], ["mainnet", true]);
  assert.match(empty.asked, /network=mainnet/);
  const typed = await run({ "Settings!B3": "testnet", "Settings!B5": false }, dashboard);
  assert.deepEqual([typed.network, typed.share], ["testnet", false]);
  const alone = await run({});
  assert.deepEqual([alone.network, alone.share], ["testnet", false]);
});

test("the cell beside the setting says what is actually shared, however it was chosen", async () => {
  for (const [cell, prefs, shared] of [["", dashboard, true], ["no", dashboard, false], ["YES", undefined, true], [true, undefined, true], ["maybe", dashboard, false]] as const) {
    const got = await run({ "Settings!B5": cell }, prefs);
    assert.deepEqual([got.share, got.says], [shared, shared ? "in use: shared" : "in use: not shared"], String(cell));
  }
});
