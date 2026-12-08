import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { parseIntent, understand, type Parsed } from "../src/intent.ts";
import { modelTab } from "../src/model-tab.ts";
import { share } from "../src/share.ts";
import { tick } from "../src/sync.ts";
import { fake } from "./fake.ts";

const book = JSON.parse(readFileSync(new URL("./fixtures/book.json", import.meta.url), "utf8"));
const markets = { SOL: { mark: 58.8, lotSize: 0.01, tickSizeUsd: 0.01 } };

test("the Model tab is computed without changing it, and \"hedge <driver>\" orders the result", async () => {
  const typed = { "ModelCells!A2": "SOL price", "ModelCells!B2": "driver", "ModelCells!C2": 58.8, "ModelCells!E2": "SOL", "ModelCells!F2": "continuous", "ModelCells!G2": 1, "ModelCells!A3": "treasury", "ModelCells!B3": "target", "ModelCells!D3": "2 * [SOL price] + 100" };
  const m = fake(typed);
  m.sheets.meta = async () => ({ sheets: [{ properties: { title: "ModelCells" } }] });
  const hedges = await modelTab(m.sheets, markets, async () => book);
  assert.deepEqual(["I2", "M2", "H3"].map((c) => m.cells.get(`ModelCells!${c}`)), [-2, "ok", 217.6]);
  for (const [cell, value] of Object.entries(typed)) assert.equal(m.cells.get(cell), value);

  const world = { markets, hedges: new Map([["sol price", hedges[0]]]) };
  const now = Date.parse("2026-12-08T10:00:00Z");
  const said = (text: string) => understand(parseIntent(text, { now, markets: ["SOL"] }) as Parsed, world, async () => 0);
  const order = (await said("hedge SOL price at 14:00")) as any;
  assert.deepEqual([order.side, order.units, order.limit, order.reduceOnly], ["sell", 2, 58.22, false]);
  assert.match(order.readback, /^Hedge sol price: Sell 2 SOL/);
  assert.match(((await said("hedge my gold")) as any).fix, /no driver called "gold"/);
});

test("a driver named in both places means the Drivers tab", async () => {
  const m = fake({
    "Drivers!A2": "SOL price", "Drivers!F2": "SOL", "Intents!A2": "hedge SOL price", "Settings!B1": "W",
    "ModelCells!A2": "SOL price", "ModelCells!B2": "driver", "ModelCells!C2": 58.8, "ModelCells!E2": "SOL", "ModelCells!G2": 1, "ModelCells!A3": "t", "ModelCells!B3": "target", "ModelCells!D3": "2*[SOL price]",
  });
  m.sheets.meta = async () => ({ sheets: ["Drivers", "ModelCells", "Intents"].map((title) => ({ properties: { title } })) });
  const relay = async (path: string) =>
    path === "/v1/rows" ? { rows: [] } : path === "/v1/watches" ? { watches: [] } : path.startsWith("/v1/book/") ? book : { asOf: 0, markets, account: null };
  await tick(m.sheets, relay);
  assert.match(String(m.cells.get("Intents!B2")), /not ready: run sensitivities first/);
});

test("each tick hands the results to the relay; cell values only when sharing is on", async () => {
  for (const sharing of [false, true]) {
    const m = fake({
      "Settings!B5": sharing, "Drivers!A2": "flip", "Drivers!B2": "Model!B1", "Drivers!E2": "Model!B2", "Drivers!F2": "SOL", "Model!B1": 58.8, "Model!B2": 999,
      "ModelCells!A2": "SOL price", "ModelCells!B2": "driver", "ModelCells!C2": 58.8, "ModelCells!E2": "SOL", "ModelCells!G2": 1, "ModelCells!A3": "t", "ModelCells!B3": "target", "ModelCells!D3": "2*[SOL price]",
    });
    m.sheets.meta = async () => ({ sheets: ["Drivers", "ModelCells", "Model"].map((title) => ({ properties: { title } })) });
    let sent: any;
    await tick(m.sheets, async (path, method, body: any) => {
      if (path === "/v1/hedges/sheet") return assert.equal(method, "PUT"), (sent = body);
      return path === "/v1/rows" ? { rows: [] } : path === "/v1/watches" ? { watches: [] } : path.startsWith("/v1/book/") ? book : { asOf: 5, markets, account: null };
    });
    assert.deepEqual([sent.asOf, sent.shareValues], [5, sharing]);
    assert.deepEqual(sent.drivers.map((d: any) => [d.driver, d.status, d.units, d.kind]), [["flip", "run sensitivities first", null, "continuous"], ["SOL price", "ok", -2, "continuous"]]);
    assert.deepEqual(sent.drivers.map((d: any) => [d.value, d.target?.value]), sharing ? [[58.8, 999], [58.8, 117.6]] : [[undefined, undefined], [undefined, undefined]]);
    const allowed = ["driver", "market", "kind", "swing", "units", "notional", "avgFill", "residual", "status", "value", "target"];
    assert.ok(sent.drivers.every((d: any) => Object.keys(d).every((k) => allowed.includes(k))), "nothing the schema refuses");
  }
});

const relayFor = (sent: any[]) => async (path: string, _method?: string, body?: any) =>
  path.startsWith("/v1/hedges/") ? sent.push(body)
  : path === "/v1/rows" ? { rows: [] } : path === "/v1/watches" ? { watches: [] } : path.startsWith("/v1/book/") ? book : { asOf: 5, markets, account: null };

test("a driver pointing at a tab that is not there leaves the tick running", async () => {
  const m = fake({ "Settings!B5": true, "Drivers!A2": "bad", "Drivers!B2": "Typo!B1", "Drivers!E2": "Model!B2", "Model!B2": 7, "Drivers!F2": "SOL" });
  const get = m.sheets.get;
  m.sheets.get = async (ranges, render) => {
    if (ranges.some((r) => r.startsWith("Typo!"))) throw new Error("google 400: Unable to parse range");
    return get(ranges, render);
  };
  const sent: any[] = [];
  await tick(m.sheets, relayFor(sent));
  assert.deepEqual([sent[0].drivers[0].value, sent[0].drivers[0].target], [null, { name: "Model!B2", value: 7 }]);
});

test("switching sharing off or emptying the model clears what was shared; long fields do not sink the rest", async () => {
  const sent: any[] = [];
  await tick(fake({}).sheets, relayFor(sent));
  assert.deepEqual([sent[0].shareValues, sent[0].drivers], [false, []]);

  const long = { market: "SOL", swing: null, units: null, notional: null, avgFill: null, residual: null };
  await share(relayFor(sent), "sheet", 1, true, [
    { ...long, driver: "x".repeat(101), status: "ok" },
    { ...long, driver: "fine", status: "e".repeat(500), value: 1, target: { name: "t".repeat(101), value: 2 } },
  ]);
  const [d] = sent[1].drivers;
  assert.deepEqual([sent[1].drivers.length, d.driver, d.status.length, d.value, d.target], [1, "fine", 300, 1, undefined]);
});
