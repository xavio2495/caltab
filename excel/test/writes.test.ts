import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { account, markets } from "../../relay/src/state.ts";
import { excelSheets } from "../src/excel-sheets.ts";
import { session } from "../src/session.ts";
import { setup } from "../src/setup.ts";
import { fakeExcel } from "./fake-excel.ts";

const read = (p: string) => JSON.parse(readFileSync(new URL(p, import.meta.url), "utf8"));
const fx = read("../../relay/test/fixtures/phoenix.json");

test("only cells that differ are written", async () => {
  const x = fakeExcel(["T"]);
  const s = excelSheets(x);
  x.put("T!A1", 0.123456789012345);
  x.put("T!B1", "=x");
  await s.set([["T!A1:C1", [[0.1234567890123451, "=x", ""]]]]);
  await s.clear(["T!C1"]);
  assert.deepEqual(x.writes, []);
  await s.set([["T!A1:C1", [[0.5, "=x", ""]]]]);
  assert.deepEqual(x.writes, ["T!0,0"]);
});

test("a refresh with nothing new to show writes no cell, though prices and time moved", async () => {
  const x = fakeExcel(["Model"]);
  await setup(x);
  x.put("Model!B1", 0.38);
  x.put("Model!B2", (v) => 500_000 - 110_000 * v("Model", "B1"));
  const typed = {
    "Settings!B1": fx.traderState.authority, "Settings!B2": true, "Drivers!A2": "tariff", "Drivers!B2": "Model!B1",
    "Drivers!C2": "binary", "Drivers!E2": "Model!B2", "Drivers!F2": 0.38, "Drivers!G2": "none",
    "Orders!B2": "SOL", "Orders!C2": "buy", "Orders!D2": 1, "Orders!E2": 150, "Orders!F2": 46_000, "Orders!G2": 46_000.5, "Orders!H2": "sign",
  };
  for (const [k, v] of Object.entries(typed)) x.put(k, v);
  let calls = 0;
  const rows: any[] = [];
  const live = session(excelSheets(x), () => async (path, method) => {
    if (method === "PUT") {
      const row = { id: path.split("/").pop(), status: "pending", link: "https://relay/r/1", fill: null };
      rows.push(row);
      return row;
    }
    if (path === "/v1/rows") return { rows };
    const asOf = 1_796_744_600_000 + calls++ * 15_000;
    return { asOf, markets: markets(fx.markets, fx.stats, null, asOf), account: account(fx.traderState, fx.markets, fx.stats) };
  }, () => true);
  await live.refresh();
  assert.equal(x.value("Drivers!O2"), "ok");
  x.writes.length = 0;
  await live.refresh();
  assert.deepEqual(x.writes, []);
  assert.equal(live.get()!.asOf, 1_796_744_615_000);
});

test("ModelCells is computed in the add-in: results only, and HEDGE shows them", async () => {
  const x = fakeExcel(["Sheet1"]);
  await setup(x);
  const typed = {
    "ModelCells!A2": "price", "ModelCells!B2": "driver", "ModelCells!C2": 150, "ModelCells!E2": "SOL", "ModelCells!F2": "continuous", "ModelCells!G2": 1,
    "ModelCells!A3": "treasury", "ModelCells!B3": "target", "ModelCells!D3": "2 * price",
  };
  for (const [k, v] of Object.entries(typed)) x.put(k, v);
  const asOf = 1_796_744_600_000;
  const live = session(excelSheets(x), () => async (path) => {
    if (path === "/v1/rows") return { rows: [] };
    if (path.startsWith("/v1/book/")) return { bids: [[150, 100]], asks: [[151, 100]] };
    return { asOf, markets: markets(fx.markets, fx.stats, null, asOf), account: null };
  }, () => true);
  await live.refresh();
  assert.deepEqual([x.value("ModelCells!H3"), x.value("ModelCells!I2"), x.value("ModelCells!M2")], [300, -2, "ok"]);
  for (const [k, v] of Object.entries(typed)) assert.equal(x.value(k), v);
  assert.deepEqual(live.get()!.hedges.get("price"), [-2, 300, 150, 0, "ok"]);
  x.writes.length = 0;
  await live.refresh();
  assert.deepEqual(x.writes, []);
});
