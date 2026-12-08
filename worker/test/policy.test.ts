import assert from "node:assert/strict";
import { test } from "node:test";
import type { Cell, Sheets } from "../src/google.ts";
import { syncOrders } from "../src/orders.ts";
import { policyLines, policyTab } from "../src/policy.ts";
import { relayClient } from "../src/relay.ts";
import { fake } from "./fake.ts";

const wallet = "FJ8kac6JtZHot1CVCj2JqqRy4DtJE1Usj16J5tqmoQdN";
const REFUSED = "policy: SOL per day limit is 300 USD on 2026-12-08 UTC, 60 USD left; this order is 120 USD";

test("a refusal over the policy shows the relay's rule and what is left in the order's row", async (t) => {
  t.mock.method(globalThis, "fetch", async (_url: string, init: any) =>
    (init?.method ?? "GET") === "GET" ? Response.json({ rows: [] }) : Response.json({ error: REFUSED }, { status: 400 }));
  const m = fake({});
  await m.sheets.set([["Orders!A2", [["", "SOL", "buy", 2, 60, 47_000, 47_000.05, "sign", false, ""]]]]);
  await syncOrders(m.sheets, relayClient("https://relay.example", "x".repeat(32)), null, wallet);
  assert.equal(m.cells.get("Orders!K2"), "refused");
  assert.equal(m.cells.get("Orders!L2"), REFUSED);
});

const answer = { policy: { perDayUsd: 500, markets: { SOL: { perOrderUsd: 200, perDayUsd: 100 } } }, today: { day: "2026-12-08", totalUsd: 180, markets: { SOL: 120, BTC: 60 } } };

test("each market's limit is shown beside today's use; unlimited stays empty", async () => {
  const { lines } = await policyLines(async () => answer);
  assert.deepEqual(lines.map((l) => [l.market, l.perOrderUsd, l.perDayUsd, l.usedUsd, l.leftUsd]), [
    ["all markets", null, 500, 180, 320],
    ["BTC", null, null, 60, 320],
    ["SOL", 200, 100, 120, 0],
  ]);
});

test("limits that cannot be read leave no old numbers, and do not fail the refresh", async () => {
  const written: [string, Cell[][]][] = [];
  const s = {
    meta: async () => ({ sheets: [{ properties: { title: "Policy" } }] }),
    get: async () => [[["market", "per order limit USD"]]],
    set: async (data: [string, Cell[][]][]) => void written.push(...data),
  } as unknown as Sheets;
  await policyTab(s, async () => Promise.reject(Object.assign(new Error("no such path"), { status: 404 })));
  assert.ok(written[0][1].every((r) => r.every((v) => v === "")));
  assert.equal(written[1][1][0][0], "this relay has no treasury limits");
});

test("what is left of a market never exceeds what is left over all markets", async () => {
  const { lines } = await policyLines(async () => ({ policy: { perDayUsd: 200, markets: { SOL: { perDayUsd: 100 } } }, today: { day: "d", totalUsd: 150, markets: { SOL: 20 } } }));
  assert.deepEqual(lines.map((l) => l.leftUsd), [50, 50]);
});

test("a tab called Policy without our headings is never written", async () => {
  const s = {
    meta: async () => ({ sheets: [{ properties: { title: "Policy" } }] }),
    get: async () => [[["market", "owner"]]],
    set: async () => assert.fail("written"),
  } as unknown as Sheets;
  await policyTab(s, async () => answer);
});
