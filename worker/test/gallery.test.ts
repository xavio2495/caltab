import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { csv, TEMPLATES } from "../template/gallery.ts";
import { run } from "../src/engine.ts";
import type { Cell, Sheets } from "../src/google.ts";
import { loadTemplate, modelTab } from "../src/model-tab.ts";

const markets = { SOL: { lotSize: 0.01 }, BTC: { lotSize: 0.0001 }, ETH: { lotSize: 0.001 }, GOLD: { lotSize: 0.001 }, EURUSD: { lotSize: 1 } };
const deep = async () => ({ bids: [[1, 1e9]] as [number, number][], asks: [[1, 1e9]] as [number, number][] });

function sheet(model: Cell[][] = []) {
  const written: [string, Cell[][]][] = [];
  const s = {
    meta: async () => ({ sheets: [{ properties: { title: "ModelCells" } }] }),
    get: async () => [model],
    set: async (data: [string, Cell[][]][]) => void written.push(...data),
  } as unknown as Sheets;
  return { s, written };
}

test("every template loads into an empty ModelCells and sizes each driver", async () => {
  for (const [name, rows] of Object.entries(TEMPLATES)) {
    const empty = sheet();
    await loadTemplate(empty.s, name);
    const [, cells] = empty.written.find(([range]) => range.startsWith("ModelCells!"))!;
    assert.deepEqual(cells, rows);
    // read back as the sheet would give them
    const loaded = sheet(cells);
    const hedges = await modelTab(loaded.s, markets, (async () => deep()) as any);
    assert.equal(hedges.length, rows.filter((r) => r[1] === "driver").length, name);
    assert.deepEqual(hedges.map((h) => h.status), hedges.map(() => "ok"), name);
    assert.ok(hedges.every((h) => h.units !== 0), name);
    assert.equal(csv(rows).split("\n").length, rows.length + 2);
  }
  const units = (await run(TEMPLATES.treasury.map(([n, role, value, formula, market, kind, bump]) => ({
    name: n, role: role as any, ...(value === "" ? { formula } : { value }), market, kind: kind as any, ...(bump === "" ? {} : { bump }),
  })), markets, deep))[0].units;
  assert.ok(Math.abs(units! + 25) < 0.011, `half of 50 SOL is sold, got ${units}`);
});

test("a template never goes over the user's cells, and a wrong name writes nothing", async () => {
  for (const [model, choice, why] of [[[["mine"]], "treasury", /not empty/], [[], "constructor", /no template/]] as const) {
    const w = sheet(model as unknown as Cell[][]);
    await loadTemplate(w.s, choice);
    assert.ok(!w.written.some(([range]) => range.startsWith("ModelCells!")));
    assert.deepEqual(w.written[0], ["Settings!B6", [[""]]]);
    assert.match(String(w.written[1][1][0][0]), why);
  }
});

test("the printing commands end there, with no environment set", () => {
  const main = fileURLToPath(new URL("../src/main.ts", import.meta.url));
  for (const args of [["functions"], ["template", "treasury"]]) {
    const got = spawnSync(process.execPath, [main, ...args], { env: {}, encoding: "utf8", timeout: 20_000 });
    assert.equal(got.status, 0, got.stderr);
    assert.ok(got.stdout.length > 100);
  }
});
