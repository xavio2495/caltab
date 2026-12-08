import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { fill, size, type Level } from "../src/hedge.ts";

const book = JSON.parse(readFileSync(new URL("./fixtures/book.json", import.meta.url), "utf8")) as { bids: Level[]; asks: Level[] };

// Brute-force reference: search the lot count that leaves the smallest spread between the
// two outcome states, without using the closed form.
function reference(states: [target: number, price: number][], lot: number) {
  const spread = (k: number) => {
    const v = states.map(([t, p]) => t + k * lot * p);
    return Math.max(...v) - Math.min(...v);
  };
  let lo = -1e12;
  let hi = 1e12;
  while (hi - lo > 2) {
    const a = lo + Math.floor((hi - lo) / 3);
    const b = hi - Math.floor((hi - lo) / 3);
    if (spread(a) <= spread(b)) hi = b;
    else lo = a;
  }
  let best = lo;
  for (let k = lo; k <= hi; k++) if (spread(k) < spread(best)) best = k;
  return { units: best * lot, residual: spread(best) };
}

// Cost by cumulative depth, independent of the walk in fill().
function referenceCost(units: number, side: Level[]) {
  let before = 0;
  let cost = 0;
  for (const [price, available] of side) {
    cost += Math.min(Math.max(Math.abs(units) - before, 0), available) * price;
    before += available;
  }
  return cost;
}

test("V2: a $110k binary swing at p = 0.38 is 110,000 shares, $41,800", () => {
  const { units, residual } = size(-110_000, 1, 1);
  assert.equal(units, 110_000);
  assert.equal(Math.round(units * 0.38), 41_800);
  assert.equal(residual, 0);
});

test("matches the brute-force reference on 10,000 random models", () => {
  let seed = 1;
  const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  for (let i = 0; i < 10_000; i++) {
    const lot = [1, 0.1, 0.01, 0.001][i % 4];
    const binary = i % 3 === 0;
    const price = binary ? 0 : 1 + rnd() * 500;
    const bump = binary ? 0.5 : price * (0.001 + rnd() * 0.05);
    const mid = binary ? 0.5 : price;
    // linear, or with a kink between the two states
    const slope = (rnd() - 0.5) * 20_000;
    const kink = i % 2 ? (rnd() - 0.5) * 20_000 : 0;
    const target = (d: number) => 1e6 + slope * d + kink * Math.max(d - mid, 0);
    const down = mid - bump;
    const up = mid + bump;
    const got = size(target(up) - target(down), up - down, lot);
    const want = reference([[target(down), down], [target(up), up]], lot);
    const m = `model ${i}: ${got.units} vs ${want.units}`;
    assert.ok(Math.abs(got.units - want.units) <= lot * 1.000001, m);
    assert.ok(got.residual <= want.residual + 1e-6, m);
  }
});

test("walks a real Phoenix book", () => {
  for (const units of [1, 138.03, 5_000, -20_000]) {
    const got = fill(units, book);
    assert.ok(Math.abs(got.notional - referenceCost(units, units > 0 ? book.asks : book.bids)) < 1e-6);
    assert.ok(units > 0 ? got.avgFill >= book.asks[0][0] - 1e-9 : got.avgFill <= book.bids[0][0] + 1e-9);
  }
  assert.throws(() => fill(1e9, book), /book too thin/);
});
