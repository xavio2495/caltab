import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { account, markets } from "../../relay/src/state.ts";
import type { Cell } from "../src/google.ts";
import { fake } from "./fake.ts";
import { restore, sensitivity } from "../src/sensitivity.ts";
import { tick } from "../src/sync.ts";

const read = (p: string) => JSON.parse(readFileSync(new URL(p, import.meta.url), "utf8"));

const fx = read("../../relay/test/fixtures/phoenix.json");
const book = read("./fixtures/book.json");
const wallet = fx.traderState.authority;
const relay = async (path: string) =>
  path === "/v1/rows"
    ? { rows: [] }
    : path.startsWith("/v1/book/")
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
  m.cells.set("_caltab!AF1", JSON.stringify({ cells: [{ cell: "Model!B1", original: 0.38, last: 1 }, { cell: "Model!B2", original: 5, last: 1 }] }));
  await restore(m.sheets);
  assert.equal(m.cells.get("Model!B1"), 0.38);
  assert.equal(m.cells.get("Model!B2"), 99);
});

test("positions come from the network chosen in Settings, testnet unless it says mainnet", async () => {
  for (const [cell, want] of [["", "testnet"], ["mainnet", "mainnet"], ["Mainet", "testnet"]]) {
    const m = fake({ "Settings!B1": wallet, "Settings!B3": cell });
    const asked: string[] = [];
    await tick(m.sheets, async (path) => (asked.push(path), relay(path)));
    assert.equal(asked[0], `/v1/state?network=${want}&wallet=${wallet}`);
  }
});

test("a driver without a hedge line answer is refused; \"none\" is an answer", async () => {
  for (const [line, status] of [["", /name the hedge line/], ["none", /^ok$/]] as const) {
    const m = model(false);
    for (const [k, v] of Object.entries({ "Settings!B2": true, "Drivers!A2": "tariff", "Drivers!B2": "Model!B1", "Drivers!C2": "binary", "Drivers!E2": "Model!B2", "Drivers!F2": 0.38, "Drivers!G2": line }))
      m.cells.set(k, v);
    await tick(m.sheets, relay);
    assert.match(String(m.cells.get("Drivers!O2")), status);
  }
});

test("several wallets share one position table, each row naming its wallet", async () => {
  const other = "11111111111111111111111111111111";
  const m = fake({ "Settings!B1": `${wallet}, ${other}` });
  await tick(m.sheets, relay);
  const column = Array.from({ length: 100 }, (_, i) => m.cells.get(`_caltab!J${i + 5}`)).filter(Boolean);
  assert.deepEqual(new Set(column), new Set([wallet, other]));
});

test("another run's fresh journal is left alone; an old one is undone", async () => {
  const journal = (at: number) => JSON.stringify({ run: "aaaaaaaaaaaa", at, cells: [{ cell: "Model!B1", original: 0.38, last: 1 }] });
  const m = fake({ "Model!B1": 1, "_caltab!AF1": journal(Date.now()) });
  await assert.rejects(restore(m.sheets), /another run/);
  assert.equal(m.cells.get("Model!B1"), 1);
  m.cells.set("_caltab!AF1", journal(Date.now() - 3_600_000));
  assert.deepEqual(await restore(m.sheets), ["Model!B1"]);
  assert.equal(m.cells.get("Model!B1"), 0.38);
});
