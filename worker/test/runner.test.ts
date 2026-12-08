import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import type { Calendar } from "../src/calendar.ts";
import type { Relay } from "../src/orders-core.ts";
import { runSurface } from "../src/runner.ts";
import type { Answer, Intent, Published, Surface } from "../src/surface.ts";

const book = JSON.parse(readFileSync(new URL("./fixtures/book.json", import.meta.url), "utf8"));
const wallet = "FJ8kac6JtZHot1CVCj2JqqRy4DtJE1Usj16J5tqmoQdN";
const now = Date.parse("2026-12-08T10:00:00Z");

// A relay that answers rows with all their order fields, and a surface with no spreadsheet.
function world() {
  const rows = new Map<string, any>();
  const puts: string[] = [];
  const relay: Relay = async (path, method = "GET", body: any) => {
    if (path.startsWith("/v1/state")) return { asOf: now, markets: { SOL: { mark: 58.8, index: 58.8, lotSize: 0.01, tickSizeUsd: 0.01, fundingRatePct: 0.001, nextFundingTime: now } }, account: { positions: [] } };
    if (path.startsWith("/v1/book/")) return book;
    if (path === "/v1/rows") return { rows: [...rows.values()] };
    if (path.endsWith("/audit")) return { memo: `caltab:${path.split("/")[3]}`, matches: true, order: rows.get(path.split("/")[3]) };
    if (method === "DELETE") return rows.delete(path.split("/")[3]);
    assert.equal(method, "PUT");
    const id = path.split("/")[3];
    puts.push(id);
    rows.set(id, { ...body, id, status: "pending", link: `https://relay.example/r/${id}`, fill: null });
    return rows.get(id);
  };
  const intents = new Map<string, Intent>([
    ["p1", { id: "p1", words: "buy 0.5 SOL at 59", create: true }],
    ["p2", { id: "p2", words: "buy 0.5 SOL at 590", create: true }],
  ]);
  const answers = new Map<string, Answer>();
  const placements = new Set(["SOL price"]);
  const notes: string[] = [];
  let shown!: Published;
  let memory = "";
  // pages of the Orders database: those answered with an order, and those publish made
  const pages = new Set<string>();
  const surface: Surface = {
    name: "notion",
    settings: async () => ({ wallets: [wallet], positions: "testnet" }),
    model: async () => [
      { name: "SOL price", role: "driver", value: 58.8, kind: "continuous", bump: 1, market: "SOL" },
      { name: "treasury", role: "target", formula: "2 * [SOL price]" },
    ],
    intents: async () => [...intents.values()].map((i) => ({ ...i })),
    answer: async (id, a) => {
      answers.set(id, a);
      if (a.rowId) Object.assign(intents.get(id)!, { rowId: a.rowId, create: false }), pages.add(a.rowId);
    },
    placements: async () => [...placements],
    clearPlacement: async (driver, note) => void (placements.delete(driver), notes.push(note)),
    publish: async (p) => void ((shown = p), p.orders.forEach((o) => pages.add(o.id))),
    orderPages: async () => [...pages],
    memory: async () => memory,
    remember: async (v) => void (memory = v),
  };
  const events = new Map<string, any>();
  const cal = { list: async () => [...events.values()], put: async (e: any) => void events.set(e.id, e), remove: async (id: string) => events.delete(id) } as unknown as Calendar;
  return { relay, surface, cal, rows, puts, intents, answers, notes, events, pages, shown: () => shown };
}

test("from words and a model to pending orders on the relay, with no spreadsheet", async () => {
  const w = world();
  await runSurface(w.surface, w.relay, w.cal, now);
  await runSurface(w.surface, w.relay, w.cal, now + 60_000);
  assert.equal(w.puts.length, 2, "one from the intent, one from the placed hedge");
  assert.equal(w.answers.get("p1")!.status, "pending");
  assert.match(w.answers.get("p2")!.readback, /^\[NEEDS FIX\] limit 590/);
  assert.match(w.notes[0], /^Hedge sol price: Sell 2 SOL/);
  const { orders, hedges } = w.shown();
  assert.deepEqual(orders.map((o) => [o.side, o.units, o.status]).sort(), [["buy", 0.5, "pending"], ["sell", 2, "pending"]]);
  assert.deepEqual([hedges[0].units, hedges[0].status], [-2, "ok"]);
  assert.equal(w.events.size, 2);

  const id = w.answers.get("p1")!.rowId!;
  Object.assign(w.rows.get(id), { status: "filled", fill: { price: 58.8 } });
  await runSurface(w.surface, w.relay, w.cal, now + 120_000);
  assert.equal(w.answers.get("p1")!.status, "filled");
  assert.deepEqual(w.shown().audit.map((a) => a.verdict), ["verified"]);
});

test("an order the relay no longer knows is never offered again from the same words", async () => {
  const w = world();
  // a timed sentence names one order; one without a time means a new order each time it is ticked
  w.intents.get("p1")!.words = "buy 0.5 SOL at 59 at 14:00";
  await runSurface(w.surface, w.relay, w.cal, now);
  w.rows.clear();
  w.puts.length = 0;
  await runSurface(w.surface, w.relay, w.cal, now + 1000);
  w.intents.get("p1")!.create = true;
  await runSurface(w.surface, w.relay, w.cal, now + 2000);
  assert.deepEqual(w.puts, []);
  assert.equal(w.answers.get("p1")!.status, "unknown to this relay");
});

test("a removed page withdraws its unsigned order, and only that", async () => {
  const w = world();
  await runSurface(w.surface, w.relay, w.cal, now);
  const id = w.answers.get("p1")!.rowId!;
  w.intents.delete("p1");
  w.pages.delete(id);
  await runSurface(w.surface, w.relay, w.cal, now + 1000);
  assert.equal(w.rows.has(id), false);
  assert.equal(w.rows.size, 1);
});

test("untrusted settings draft nothing and say why; computed model values are published", async () => {
  const w = world();
  w.surface.settings = async () => Promise.reject(new Error("a setting was last edited by someone else"));
  await runSurface(w.surface, w.relay, w.cal, now);
  assert.deepEqual(w.puts, []);
  assert.match(w.shown().status, /someone else/);
  assert.deepEqual(w.shown().model, [{ name: "SOL price", value: 58.8 }, { name: "treasury", value: 117.6 }]);
});

test("the owner's event title becomes one order on that event; deleting it withdraws it", async () => {
  const w = world();
  w.intents.clear();
  w.surface.placements = async () => [];
  const at = (min: number) => ({ dateTime: new Date(now + min * 60_000).toISOString() });
  const written = new Map<string, any>([["e1", { id: "e1", summary: "Sell 2 SOL", start: at(60), end: at(90) }]]);
  Object.assign(w.cal, {
    written: async () => [...written.values()].filter((e) => !e.attendees),
    exists: async (id: string) => written.has(id),
    change: async (id: string, body: any) => void Object.assign(written.get(id), body),
  });
  await runSurface(w.surface, w.relay, w.cal, now);
  await runSurface(w.surface, w.relay, w.cal, now + 1000);
  assert.equal(w.puts.length, 1);
  assert.equal(written.get("e1").summary, "[PENDING] Sell 2 SOL");
  assert.equal(w.events.size, 0, "no second event");
  // a guest takes the event out of what is read; the order stays
  written.get("e1").attendees = [{}];
  await runSurface(w.surface, w.relay, w.cal, now + 2000);
  assert.deepEqual([w.rows.size, w.events.size], [1, 0]);
  written.clear();
  await runSurface(w.surface, w.relay, w.cal, now + 3000);
  assert.equal(w.rows.size, 0);
});

test("memory that cannot be trusted withdraws nothing, is reported once and replaced", async () => {
  const w = world();
  await runSurface(w.surface, w.relay, w.cal, now);
  const before = w.rows.size;
  w.pages.clear();
  w.intents.clear();
  const good = w.surface.memory;
  w.surface.memory = async () => Promise.reject(new Error("the Caltab memory line was changed or cut, so it was ignored"));
  await runSurface(w.surface, w.relay, w.cal, now + 1000);
  assert.equal(w.rows.size, before);
  assert.match(w.shown().status, /ignored/);
  w.surface.memory = good;
  await runSurface(w.surface, w.relay, w.cal, now + 2000);
  assert.equal(w.shown().status, "");
});

test("the events remembered do not grow with finished orders, and none gets a second event", async () => {
  const w = world();
  w.intents.clear();
  w.surface.placements = async () => [];
  const at = (min: number) => ({ dateTime: new Date(now + min * 60_000).toISOString() });
  const written = new Map<string, any>([["e1", { id: "e1", summary: "Sell 2 SOL", start: at(60), end: at(90) }]]);
  Object.assign(w.cal, { written: async () => [...written.values()], exists: async (id: string) => written.has(id), change: async (id: string, body: any) => void Object.assign(written.get(id), body) });
  await runSurface(w.surface, w.relay, w.cal, now);
  assert.match(await w.surface.memory(), /e1/);
  for (const row of w.rows.values()) row.status = "filled";
  written.clear(); // two days later the event is no longer listed
  await runSurface(w.surface, w.relay, w.cal, now + 2 * 86_400_000);
  await runSurface(w.surface, w.relay, w.cal, now + 2 * 86_400_000 + 1000);
  assert.doesNotMatch(await w.surface.memory(), /e1/);
  assert.equal(w.events.size, 0);
});

test("what could not be read this time is not published as empty", async () => {
  const w = world();
  w.surface.model = async () => Promise.reject(new Error("notion 502"));
  w.surface.settings = async () => Promise.reject(new Error("notion 502"));
  await runSurface(w.surface, w.relay, w.cal, now);
  assert.deepEqual([w.shown().hedges, w.shown().positions], [null, null]);
});
