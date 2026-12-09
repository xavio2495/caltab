// The oracle band, in LiteSVM so the chain clock can be set against a feed's timestamp.
import assert from "node:assert/strict";
import { test } from "node:test";
import { Refused } from "./mandate-ix.ts";
import type { Address } from "@solana/kit";
import { world } from "./mandate-svm.ts";

const code = (n: number) => new RegExp(`custom program error: 0x${n.toString(16)}\\b`);
const NOW = 1_800_000_000n;

test("the average fill must be within the owner's basis points of the Pyth price, for buys and sells", async () => {
  const { make, trade, price, at, feed, counters } = await world();
  at(NOW);
  const f = await feed(NOW);
  const m = (await make({ id: 1, order: 100_000, day: 100_000, total: 100_000, bps: 100, scale: 100, feed: f })).address;
  for (const [ticks, ok] of [[100, true], [101, true], [99, true], [102, false], [98, false], [90, false], [110, false]] as const) {
    price(ticks);
    for (const sell of [false, true]) {
      const r = await trade(m, { lots: 10, sell, feed: f });
      if (ok) assert.equal(r, "", `${ticks} ticks`);
      else assert.match(r, code(Refused.OffOracle), `${ticks} ticks`);
    }
  }
  assert.equal(counters(m)[0] > 0n, true);
});

test("the feed's age: 60 seconds old is fine, 61 is not; up to 5 seconds ahead is fine, 6 is not", async () => {
  const { make, trade, at, feed } = await world();
  at(NOW);
  let id = 0;
  for (const [age, ok] of [[0n, true], [60n, true], [61n, false], [-5n, true], [-6n, false], [-4_000_000_000n, false]] as const) {
    const f = await feed(NOW - age);
    const m = (await make({ id: ++id, bps: 100, scale: 100, feed: f })).address;
    const r = await trade(m, { lots: 10, feed: f });
    if (ok) assert.equal(r, "", `age ${age}`);
    else assert.match(r, code(Refused.Oracle), `age ${age}`);
  }
});

test("a feed that is not the named one, not Pyth's, not fully verified, the wrong exponent or too wide is refused", async () => {
  const { make, trade, at, feed } = await world();
  at(NOW);
  let id = 100;
  for (const broken of [{ level: 0 }, { expo: -6 }, { conf: 5_000_000n }, { owner: "11111111111111111111111111111111" as Address }]) {
    const f = await feed(NOW, broken);
    const m = (await make({ id: ++id, bps: 100, scale: 100, feed: f })).address;
    assert.match(await trade(m, { lots: 10, feed: f }), code(Refused.Oracle), JSON.stringify(broken, (_, v) => typeof v === "bigint" ? String(v) : v));
  }
  const good = await feed(NOW);
  const other = await feed(NOW);
  const m = (await make({ id: ++id, bps: 100, scale: 100, feed: good })).address;
  assert.match(await trade(m, { lots: 10, feed: other }), code(Refused.Oracle)); // another real feed in its place
  assert.match(await trade(m, { lots: 10 }), code(Refused.Oracle)); // none at all
  assert.equal(await trade(m, { lots: 10, feed: good }), "");
  assert.equal((await make({ id: ++id })).err, ""); // no oracle asked, none checked
  assert.equal(await trade((await make({ id: ++id })).address, { lots: 10 }), "");
  assert.match((await make({ id: ++id, bps: 100 })).err, code(Refused.Terms)); // an oracle band needs a feed and a scale
  assert.match((await make({ id: ++id, bps: 10_001, feed: good, scale: 100 })).err, code(Refused.Terms));
});
