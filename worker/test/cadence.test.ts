import assert from "node:assert/strict";
import { test } from "node:test";
import { notionTyped, open, paced, rowsNow, sheetTyped } from "../src/cadence.ts";
import { nextRun } from "../src/recurring.ts";
import { fake } from "./fake.ts";

function world() {
  const w = { now: 0, typed: "a", busy: false, fail: false, runs: 0 };
  const run = paced(
    async () => {
      if (w.fail) throw new Error("down");
      w.runs++;
    },
    async () => w.typed,
    async () => w.busy,
    () => w.now,
  );
  const minutes = async (n: number) => {
    const before = w.runs;
    for (let i = 0; i < n; i++, w.now += 60_000) await run().catch(() => {});
    return w.runs - before;
  };
  return { w, minutes };
}

test("idle: every five minutes; with something open: every minute", async () => {
  const { w, minutes } = world();
  assert.equal(await minutes(15), 3);
  w.busy = true;
  assert.equal(await minutes(10), 10);
});

test("typing is acted on at the next wake-up, and a failed refresh is retried then", async () => {
  const { w, minutes } = world();
  await minutes(2);
  w.typed = "b";
  assert.equal(await minutes(1), 1);
  assert.equal(await minutes(3), 0);
  w.fail = true;
  w.typed = "c";
  await minutes(1);
  w.fail = false;
  assert.equal(await minutes(1), 1);
});

test("something typed while a refresh ran is looked at again a minute later", async () => {
  let typed = "a";
  let now = 0;
  let runs = 0;
  const run = paced(async () => void (runs++ === 0 && (typed = "typed meanwhile")), async () => typed, async () => false, () => now);
  await run();
  now += 60_000;
  assert.equal(await run(), true);
});

test("what counts as open, and as typing", async () => {
  const relay = (rows: string[], watches: boolean[]) => async (path: string) =>
    path === "/v1/rows" ? { rows: rows.map((status) => ({ status })) } : { watches: watches.map((paused) => ({ paused })) };
  assert.equal(await open(relay(["filled", "missed"], [true])), false);
  assert.equal(await open(relay(["sent"], [])), true);
  assert.equal(await open(relay([], [false])), true);
  const pending = (minutesAhead: number) => async (path: string) => (path === "/v1/rows" ? { rows: [{ status: "pending", notBefore: 1_000_000 + minutesAhead * 60_000 }] } : { watches: [] });
  for (const [ahead, active] of [[-5, true], [29, true], [31, false], [10_000, false]] as const) assert.equal(await open(pending(ahead), 1_000_000), active, `${ahead} minutes ahead`);

  const m = fake({ "Orders!B2": "SOL" });
  const first = await sheetTyped(m.sheets);
  await m.sheets.set([["Orders!K2", [["filled"]]], ["_caltab!B1", [[5]]]]);
  assert.equal(await sheetTyped(m.sheets), first);
  await m.sheets.set([["Orders!D2", [[1]]]]);
  assert.notEqual(await sheetTyped(m.sheets), first);

  const edit = (id: string, by: string, at: string) => ({ id, last_edited_by: { id: by }, last_edited_time: at });
  assert.equal(await notionTyped(async () => ({ results: [edit("p2", "bot", "12:01"), edit("p1", "me", "12:00")] }), "me"), "p1 12:00");
});

test("a recurring line about to make its order keeps the worker at every minute", async () => {
  let now = 0;
  let runs = 0;
  const run = paced(async () => (runs++, 8 * 60_000), async () => "a", async () => false, () => now);
  for (let i = 0; i < 6; i++, now += 60_000) await run();
  assert.equal(runs, 6);

  const day = 20_000 * 86_400_000;
  // daily 12:00 UTC, made 15 minutes before: today's until it is done, then tomorrow's
  assert.equal(nextRun("daily", 720, 10, 15, 0, day), day + 705 * 60_000);
  assert.equal(nextRun("daily", 720, 10, 15, 20_000, day + 706 * 60_000), day + 86_400_000 + 705 * 60_000);
});

test("rows the relay made or moved on are noticed; far-off signed orders are idle", async () => {
  const rows = [{ id: "a", status: "pending", notBefore: 10_000_000_000 }];
  const relay = async (path: string) => (path === "/v1/rows" ? { rows } : { watches: [] });
  const before = await rowsNow(relay);
  rows[0].status = "signed";
  assert.notEqual(await rowsNow(relay), before);
  assert.equal(await open(relay, 0), false);
  assert.equal(await open(relay, 10_000_000_000 - 60_000), true);
});
