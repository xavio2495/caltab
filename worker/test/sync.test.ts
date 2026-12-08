import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { account, markets } from "../../relay/src/state.ts";
import type { Cell, Sheets } from "../src/google.ts";
import { restore, sensitivity } from "../src/sensitivity.ts";
import { tick } from "../src/sync.ts";

const read = (p: string) => JSON.parse(readFileSync(new URL(p, import.meta.url), "utf8"));

const col = (s: string) => [...s].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0);
const name = (n: number): string => (n > 26 ? name(Math.floor((n - 1) / 26)) : "") + String.fromCharCode(65 + ((n - 1) % 26));
const range = (r: string) => {
  const [tab, a, b] = r.replaceAll("'", "").split(/[!:]/);
  const [, c1, r1] = a.match(/([A-Z]+)(\d+)/)!;
  const [, c2, r2] = (b ?? a).match(/([A-Z]+)(\d+)/)!;
  return { tab, c1: col(c1), r1: +r1, c2: col(c2), r2: +r2 };
};

// A tiny spreadsheet: constants, plus formulas given as functions of other cells.
function fake(constants: Record<string, Cell>, formulas: Record<string, (v: (c: string) => number) => number> = {}) {
  const cells = new Map<string, Cell>(Object.entries(constants));
  const value = (key: string): Cell => (formulas[key] && !cells.has(key) ? formulas[key]((c) => Number(value(c))) : (cells.get(key) ?? ""));
  const sheets: Sheets = {
    async get(ranges, render) {
      return ranges.map((r) => {
        if (!r.includes("!")) {
          const tab = r.replaceAll("'", "");
          return [[...cells, ...Object.keys(formulas).map((k) => [k, "=f"])].filter(([k]) => String(k).startsWith(`${tab}!`)).map((e) => e[1] as Cell)];
        }
        const { tab, c1, r1, c2, r2 } = range(r);
        return Array.from({ length: r2 - r1 + 1 }, (_, i) =>
          Array.from({ length: c2 - c1 + 1 }, (_, j) => {
            const key = `${tab}!${name(c1 + j)}${r1 + i}`;
            return render === "FORMULA" && formulas[key] && !cells.has(key) ? "=f" : value(key);
          }),
        );
      });
    },
    async set(data) {
      for (const [r, values] of data) {
        const { tab, c1, r1 } = range(r);
        values.forEach((row, i) => row.forEach((v, j) => cells.set(`${tab}!${name(c1 + j)}${r1 + i}`, v)));
      }
    },
    async clear(ranges) {
      for (const r of ranges) cells.delete(r);
    },
    meta: async () => ({ sheets: ["Settings", "Drivers", "Model"].map((title) => ({ properties: { title } })) }),
    update: async () => ({}),
  };
  return { sheets, cells, value };
}

const fx = read("../../relay/test/fixtures/phoenix.json");
const book = read("./fixtures/book.json");
const wallet = fx.traderState.authority;
const relay = async (path: string) =>
  path.startsWith("/v1/book/")
    ? book
    : { asOf: 1_796_744_600_000, markets: markets(fx.markets, fx.stats, null, 1_796_744_600_000), account: account(fx.traderState, fx.markets, fx.stats) };

// V2: a tariff flag swings EBITDA by -110k; the hedge line sits outside the target.
const model = (circular: boolean) =>
  fake(
    { "Model!B1": 0.38, "Model!B3": 0 },
    { "Model!B2": (v) => 500_000 - 110_000 * v("Model!B1") + (circular ? v("Model!B3") : 0) },
  );

test("a binary sensitivity restores the driver and sizes the V2 hedge", async () => {
  const m = model(false);
  for (const [k, v] of Object.entries({ "Settings!B1": wallet, "Settings!B2": true, "Drivers!A2": "tariff", "Drivers!B2": "Model!B1", "Drivers!C2": "binary", "Drivers!E2": "Model!B2", "Drivers!F2": 0.38, "Drivers!G2": "Model!B3" }))
    m.cells.set(k, v);
  await tick(m.sheets, relay);
  assert.equal(m.cells.get("Model!B1"), 0.38);
  assert.equal(m.cells.get("Model!B3"), 0);
  assert.equal(m.cells.get("Settings!B2"), false);
  assert.equal(m.cells.get("Drivers!K2"), 110_000);
  assert.equal(Math.round(Number(m.cells.get("Drivers!L2"))), 41_800);
  assert.equal(m.cells.get("Drivers!O2"), "ok");
  assert.equal(m.cells.get("_caltab!J5"), wallet);
  assert.ok(Number(m.cells.get("_caltab!B5")) > 0);

  // editing the model marks the hedge stale
  m.cells.set("Model!C1", 7);
  await tick(m.sheets, relay);
  assert.match(String(m.cells.get("Drivers!O2")), /^stale/);
  assert.equal(m.cells.get("Drivers!K2"), "");
});

test("a target that includes the hedge line is refused", async () => {
  const m = model(true);
  await assert.rejects(
    sensitivity(m.sheets, { name: "t", cell: "Model!B1", kind: "binary", bump: 0, target: "Model!B2", hedgeLine: "Model!B3" }),
    /circular/,
  );
  assert.equal(m.cells.get("Model!B1"), 0.38);
  assert.equal(m.cells.get("Model!B3"), 0);
});

test("a continuous driver is bumped, read and restored, formula included", async () => {
  const m = fake({}, { "Model!A1": () => 60, "Model!A2": (v) => 1000 * v("Model!A1") });
  const got = await sensitivity(m.sheets, { name: "sol", cell: "Model!A1", kind: "continuous", bump: 1, target: "Model!A2", hedgeLine: "" });
  assert.deepEqual(got, { swing: 2000, move: 2 });
});

test("after a crash the journal restores the driver, but not over a user's edit", async () => {
  const m = fake({ "Model!B1": 1, "Model!B2": 99 });
  m.cells.set("_caltab!AF1", JSON.stringify([{ cell: "Model!B1", original: 0.38, written: [0, 1] }, { cell: "Model!B2", original: 5, written: [0, 1] }]));
  await restore(m.sheets);
  assert.equal(m.cells.get("Model!B1"), 0.38);
  assert.equal(m.cells.get("Model!B2"), 99);
});
