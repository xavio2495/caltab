import assert from "node:assert/strict";
import { test } from "node:test";
import { intents } from "../src/intents.ts";
import { fake } from "./fake.ts";

const now = Date.parse("2026-12-08T10:00:00Z");
const state = { markets: { SOL: { mark: 59, lotSize: 0.01, tickSizeUsd: 0.01 } }, account: { positions: [{ market: "SOL", size: -2 }] } };
const run = (m: ReturnType<typeof fake>) => intents(m.sheets, async () => assert.fail("testnet state is already here"), "W", "testnet", state, now);
const orders = (m: ReturnType<typeof fake>) => Array.from({ length: 5 }, (_, i) => m.cells.get(`Orders!B${i + 2}`)).filter(Boolean).length;

test("a sentence is read back; only the ticked box makes one pending row", async () => {
  const m = fake({ "Intents!A2": "buy 0.5 SOL at 59 between 14:00 and 14:30 UTC", "Intents!A3": "buy 5 SOL at 590", "Intents!A4": "close all SOL at market" });
  await run(m);
  assert.equal(m.cells.get("Intents!B2"), "Buy 0.5 SOL (about $29.50), at most 59, 2026-12-08 14:00 to 2026-12-08 14:30 UTC");
  assert.match(String(m.cells.get("Intents!B3")), /^\[NEEDS FIX\] limit 590/);
  assert.match(String(m.cells.get("Intents!B4")), /^Buy 2 SOL .*reduce only$/);
  assert.equal(orders(m), 0);

  m.cells.set("Intents!D2", true);
  m.cells.set("Intents!D3", true);
  await run(m);
  await run(m);
  assert.equal(orders(m), 1);
  assert.deepEqual(["B2", "C2", "D2", "H2", "T2"].map((c) => m.cells.get(`Orders!${c}`)), ["SOL", "buy", 0.5, "sign", "intent"]);
  assert.equal(m.cells.get("Orders!A2"), m.cells.get("Intents!E2"));
  assert.equal(m.cells.get("Intents!D2"), false);
});
