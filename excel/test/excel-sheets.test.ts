import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { build } from "esbuild";
import { createHash } from "node:crypto";
import { account, markets } from "../../relay/src/state.ts";
import { tick } from "../../worker/src/sync.ts";
import { options } from "../build.mjs";
import { excelSheets } from "../src/excel-sheets.ts";
import { fakeExcel } from "./fake-excel.ts";

const read = (p: string) => JSON.parse(readFileSync(new URL(p, import.meta.url), "utf8"));
const fx = read("../../relay/test/fixtures/phoenix.json");
const book = read("../../worker/test/fixtures/book.json");
const wallet = fx.traderState.authority;

test("text written raw never becomes a formula, and typed formulas stay formulas", async () => {
  const x = fakeExcel(["My Tab"]);
  const s = excelSheets(x);
  await s.set([["'My Tab'!A1:C1", [["=HYPERLINK(1)", "012", 5]]]]);
  assert.deepEqual((await s.get(["'My Tab'!A1:C1"]))[0], [["=HYPERLINK(1)", "012", 5]]);
});

test("spilled results are left out of a whole-tab read", async () => {
  const x = fakeExcel(["Model"]);
  x.put("Model!B2", () => 1);
  x.put("Model!C2", 2);
  x.spill("Model!B2", 1, 2);
  assert.deepEqual((await excelSheets(x).get(["'Model'"], "FORMULA"))[0], [["", "", ""], ["", "=f", ""]]);
});

test("the worker's tick sizes a hedge and puts an order row through the workbook", async () => {
  const x = fakeExcel(["Settings", "Drivers", "Orders", "Audit", "_caltab", "Model"]);
  x.put("Model!B1", 0.38);
  x.put("Model!B2", (v) => 500_000 - 110_000 * v("Model", "B1"));
  const typed = {
    "Settings!B1": wallet, "Settings!B2": true, "Drivers!A2": "tariff", "Drivers!B2": "Model!B1", "Drivers!C2": "binary",
    "Drivers!E2": "Model!B2", "Drivers!F2": 0.38, "Drivers!G2": "none",
    "Orders!B2": "SOL", "Orders!C2": "buy", "Orders!D2": 1, "Orders!E2": 150, "Orders!F2": 46_000, "Orders!G2": 46_000.5, "Orders!H2": "sign",
  };
  for (const [k, v] of Object.entries(typed)) x.put(k, v);
  const puts: any[] = [];
  const relay = async (path: string, method = "GET", body?: any) => {
    if (path.startsWith("/v1/hedges/")) return { stored: 0 };
    if (method === "PUT") {
      puts.push(body);
      return { id: path.split("/").pop(), status: "pending", link: "https://relay/r/1", fill: null };
    }
    if (path === "/v1/rows") return { rows: [] };
    if (path.startsWith("/v1/book/")) return book;
    return { asOf: 1_796_744_600_000, markets: markets(fx.markets, fx.stats, null, 1_796_744_600_000), account: account(fx.traderState, fx.markets, fx.stats) };
  };
  await tick(excelSheets(x), relay);
  assert.equal(x.value("Model!B1"), 0.38);
  assert.equal(x.value("Drivers!K2"), 110_000);
  assert.equal(x.value("Drivers!O2"), "ok");
  assert.equal(puts[0].wallet, wallet);
  assert.equal(x.value("Orders!K2"), "pending");
  assert.match(String(x.value("Orders!A2")), /^[0-9a-f]{12}$/);
});

test("the browser shims hash like Node and the worker bundles", async () => {
  const out = await build({ ...options, write: false, format: "esm", stdin: { contents: 'export { createHash, randomBytes } from "node:crypto"; export { tick } from "../worker/src/sync.ts";', resolveDir: new URL("..", import.meta.url).pathname } });
  const bundle = await import(`data:text/javascript,${encodeURIComponent(out.outputFiles[0].text)}`);
  assert.equal(bundle.createHash("sha256").update("[1,\"é\"]").digest("hex"), createHash("sha256").update("[1,\"é\"]").digest("hex"));
  assert.match(bundle.randomBytes(6).toString("hex"), /^[0-9a-f]{12}$/);
  assert.equal(typeof bundle.tick, "function");
});
