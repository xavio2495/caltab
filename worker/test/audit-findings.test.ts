// Reproductions of audit findings H1, M1 and M2 in the sensitivity journal.
// They state what must hold, not how to get there.
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Sheets } from "../src/google.ts";
import { JOURNAL } from "../src/sensitivity.ts";
import { tick } from "../src/sync.ts";
import { fake } from "./fake.ts";

const relay = async (path: string) => (path === "/v1/rows" ? { rows: [] } : { asOf: 0, markets: {}, account: null });
// a tick that fails is the next tick's problem, as on the server
const run = (s: Sheets) => tick(s, relay).catch(() => {});

/** Two continuous drivers (B1 = 100, C1 = 7) of one target, with a run requested. */
function model() {
  const driver = (row: number, name: string, cell: string, bump: number) => ({
    [`Drivers!A${row}`]: name, [`Drivers!B${row}`]: cell, [`Drivers!C${row}`]: "continuous", [`Drivers!D${row}`]: bump,
    [`Drivers!E${row}`]: "Model!B9", [`Drivers!G${row}`]: "none",
  });
  return fake(
    { "Model!B1": 100, "Model!C1": 7, "Settings!B2": true, ...driver(2, "a", "Model!B1", 10), ...driver(3, "b", "Model!C1", 1) },
    { "Model!B9": (v) => v("Model!B1") + v("Model!C1") },
  );
}

/** One binary driver (B1 = 0.38) with a hedge line (B3 = 5) outside the target. */
function binary() {
  return fake(
    {
      "Model!B1": 0.38, "Model!B3": 5, "Settings!B2": true, "Drivers!A2": "flag", "Drivers!B2": "Model!B1", "Drivers!C2": "binary",
      "Drivers!E2": "Model!B2", "Drivers!F2": 0.4, "Drivers!G2": "Model!B3",
    },
    { "Model!B2": (v) => 1000 - 100 * v("Model!B1") },
  );
}

/** The sheet, with `before` and `after` around every write of one value to one cell. */
function watched(s: Sheets, before: (range: string, value: unknown) => void, after: (range: string, value: unknown) => void = () => {}): Sheets {
  return {
    ...s,
    set: async (data, input) => {
      for (const [range, values] of data) before(range, values[0][0]);
      await s.set(data, input);
      for (const [range, values] of data) after(range, values[0][0]);
    },
  };
}

test("H1: a failed restore is retried to the original, and no new run starts while a journal is set", async () => {
  const m = model();
  let down = true;
  const early: unknown[] = [];
  const s = watched(m.sheets, (range, value) => {
    // putting B1 back fails for the whole first tick
    if (down && range === "Model!B1" && value === 100) throw new Error("google 500");
    const journal = String(m.cells.get(JOURNAL) ?? "");
    if (range === "Model!C1" && journal.includes("Model!B1")) early.push(value);
    if (range === JOURNAL && journal.includes("Model!B1") && !String(value).includes("Model!B1")) early.push("journal overwritten");
  });
  await run(s);
  down = false;
  await run(s);
  assert.deepEqual(early, [], "another driver ran while the first was still flipped");
  assert.equal(m.cells.get("Model!B1"), 100);
  assert.equal(m.cells.get("Model!C1"), 7);
  assert.equal(m.cells.get(JOURNAL) ?? "", "");
});

test("M1: a value typed into the driver cell during a run is kept", async () => {
  const m = model();
  let typed = false;
  const s = watched(m.sheets, () => {}, (range) => {
    if (range === "Model!B1" && !typed) {
      typed = true;
      m.cells.set("Model!B1", 42);
    }
  });
  await run(s);
  assert.equal(m.cells.get("Model!B1"), 42);
  assert.notEqual(m.cells.get("Drivers!O2"), "ok", "a swing measured across an edit must not be used");
});

test("M1: a value typed into the hedge line during a run is kept", async () => {
  const m = binary();
  let typed = false;
  const s = watched(m.sheets, () => {}, (range) => {
    if (range === "Model!B3" && !typed) {
      typed = true;
      m.cells.set("Model!B3", 42);
    }
  });
  await run(s);
  assert.equal(m.cells.get("Model!B3"), 42);
  assert.equal(m.cells.get("Model!B1"), 0.38);
});

/** The worker dies just before this write: nothing after it reaches the sheet. */
async function crashBefore(m: ReturnType<typeof fake>, at: (range: string, value: unknown) => boolean) {
  let dead = false;
  const s = watched(m.sheets, (range, value) => {
    dead ||= at(range, value);
    if (dead) throw new Error("killed");
  });
  await run({
    ...s,
    clear: async (ranges) => {
      if (dead) throw new Error("killed");
      await m.sheets.clear(ranges);
    },
  });
  assert.ok(dead);
}

test("M2: after a crash, a value the worker had not written yet is the user's", async () => {
  const m = binary();
  // only 0 has been written to the driver, and nothing to the hedge line
  await crashBefore(m, (range, value) => range === "Model!B1" && value === 1);
  assert.equal(m.cells.get("Model!B1"), 0);
  m.cells.set("Model!B1", 1);
  m.cells.set("Model!B3", 0);
  await run(m.sheets);
  assert.equal(m.cells.get("Model!B1"), 1);
  assert.equal(m.cells.get("Model!B3"), 0);
});

// passes today; keeps a fix from losing the recovery itself
test("M2 guard: after a crash, a cell nobody touched goes back to its original", async () => {
  const m = binary();
  await crashBefore(m, (range, value) => range === "Model!B1" && value === 1);
  await run(m.sheets);
  assert.equal(m.cells.get("Model!B1"), 0.38);
  assert.equal(m.cells.get("Model!B3"), 5);
});
