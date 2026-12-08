import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { parseIntent, understand, type Parsed } from "../src/intent.ts";
import { modelTab } from "../src/model-tab.ts";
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
