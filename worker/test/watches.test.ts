import assert from "node:assert/strict";
import { test } from "node:test";
import { ApiError } from "../src/google.ts";
import type { Relay } from "../src/orders.ts";
import { watches } from "../src/watches.ts";
import { fake } from "./fake.ts";

// The relay's watches as agreed: it stores them and enforces the cooldown.
function relayFake() {
  const store = new Map<string, any>();
  const fired: any[] = [];
  let clock = 0;
  const relay: Relay = async (path, method = "GET", body: any) => {
    const [, , , id, verb] = path.split("/");
    if (method === "GET") return { watches: [...store.values()] };
    if (method === "DELETE") return store.delete(id);
    if (method === "PUT") return store.set(id, { source: "sheet", lastFired: null, ...store.get(id), ...body, id }).get(id);
    assert.equal(verb, "fired");
    const w = store.get(id);
    if (w.lastFired && body.at - w.lastFired < w.cooldownMinutes * 60_000) throw new ApiError(409, "cooling down");
    w.lastFired = body.at;
    fired.push({ id, ...body });
    return w;
  };
  return { relay, store, fired, clock };
}

function setup() {
  const m = fake({ "Watches!B2": "SOL", "Watches!C2": "price_below", "Watches!D2": 58, "Watches!F2": 10, "Watches!H2": "cut" });
  m.sheets.meta = async () => ({ sheets: ["Watches", "Alerts"].map((title) => ({ properties: { title } })) });
  const r = relayFake();
  const alerts: string[] = [];
  const cal: any = { alert: async (key: string) => void alerts.push(key) };
  const run = (mark: number, minute: number) =>
    watches(m.sheets, r.relay, cal, { markets: { SOL: { mark } } }, [], "https://docs.google.com/spreadsheets/d/x", minute * 60_000);
  return { m, r, alerts, run };
}

test("a replayed price path fires on becoming true, and not inside the cooldown", async () => {
  const { m, r, alerts, run } = setup();
  const path = [59, 57.9, 57.5, 58.5, 57.8, 58.5, 59, 59, 59, 59, 59, 59, 57];
  for (const [minute, mark] of path.entries()) await run(mark, minute + 1);
  // minute 2 fires; minute 5 is inside the 10 minute cooldown; minute 13 fires again
  assert.deepEqual(r.fired.map((f) => [f.at / 60_000, f.value]), [[2, 57.9], [13, 57]]);
  assert.equal(alerts.length, 2);
  assert.match(String(m.cells.get("Alerts!C2")), /^price_below 58 SOL: now 57 \(cut\)$/);
  assert.match(String(m.cells.get("Alerts!C3")), /now 57\.9/);
});

test("the tab and the relay stay one list", async () => {
  const { m, r, run } = setup();
  await run(59, 1);
  const id = String(m.cells.get("Watches!A2"));
  assert.equal(r.store.get(id).value, 58);

  r.store.set("c0c0c0c0c0c0", { id: "c0c0c0c0c0c0", market: "SOL", condition: "price_above", value: 70, cooldownMinutes: 5, paused: false, source: "mcp", action: { kind: "draft" } });
  r.store.get(id).paused = true;
  await run(59, 2);
  assert.equal(m.cells.get("Watches!G2"), true);
  assert.deepEqual(["A3", "C3", "I3", "J3"].map((c) => m.cells.get(`Watches!${c}`)), ["c0c0c0c0c0c0", "price_above", "draft", "mcp"]);

  m.cells.set("Watches!D3", 80);
  await run(59, 3);
  assert.deepEqual([r.store.get("c0c0c0c0c0c0").value, r.store.get("c0c0c0c0c0c0").action], [80, { kind: "draft" }]);

  m.cells.set("Watches!B2", "");
  m.cells.set("Watches!C2", "");
  r.store.delete("c0c0c0c0c0c0");
  await run(59, 4);
  assert.equal(r.store.size, 0);
  assert.equal(m.cells.get("Watches!A3"), "");
});

test("a relay without watches leaves the tab alone", async () => {
  const { m } = setup();
  await watches(m.sheets, async () => Promise.reject(new ApiError(404, "not found")), null, { markets: {} }, [], "", 0);
  assert.equal(m.cells.get("Watches!A2"), undefined);
});

test("typing done while the tick runs is not written over, and is taken up next time", async () => {
  const { m, r } = setup();
  const slow: Relay = async (path, method, body) => {
    if (method === "PUT") await m.sheets.set([["Watches!D2", [[55]]]]);
    return r.relay(path, method, body);
  };
  const run = (relay: Relay) => watches(m.sheets, relay, null, { markets: { SOL: { mark: 60 } } }, [], "", 60_000);
  await run(slow);
  assert.equal(m.cells.get("Watches!D2"), 55);
  await run(r.relay);
  assert.equal(m.cells.get("Watches!D2"), 55);
  assert.deepEqual([...r.store.values()].map((w) => w.value), [55]);
});

test("an AI's watch not yet shown because of typing is not taken as removed", async () => {
  const { m, r } = setup();
  const run = (relay: Relay) => watches(m.sheets, relay, null, { markets: { SOL: { mark: 60 } } }, [], "", 60_000);
  await run(r.relay);
  r.store.set("abcabcabcabc", { id: "abcabcabcabc", market: "BTC", condition: "price_above", value: 1e9, cooldownMinutes: 15, paused: false, source: "mcp" });
  const typing: Relay = async (path, method, body) => {
    if (method === "GET" || !method) await m.sheets.set([["Watches!H2", [["typed meanwhile"]]]]);
    return r.relay(path, method, body);
  };
  await run(typing);
  assert.equal(m.cells.get("Watches!H2"), "typed meanwhile");
  await run(r.relay);
  await run(r.relay);
  assert.ok(r.store.has("abcabcabcabc"));
});
