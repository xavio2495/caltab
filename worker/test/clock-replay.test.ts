import assert from "node:assert/strict";
import { test } from "node:test";
import { differs, hidden, last, seeded, turned, twap } from "../scripts/clock-replay.ts";

// flat, a hair above the strike: any push below it turns a rule that sees enough of the push
const flat = [100, ...Array(299).fill(100.001)];

test("a push turns the last print however short, and an average only once it covers enough", () => {
  assert.equal(turned([flat], last, 5, 1), 100);
  assert.equal(turned([flat], twap(60), 5, 1), 0);
  assert.equal(turned([flat], twap(60), 5, 50), 100);
});

test("hidden instants are the same for the same seed, and a push over all of them turns the window", () => {
  const a = seeded(7), b = seeded(7);
  assert.deepEqual([a(), a()], [b(), b()]);
  assert.equal(turned([flat], hidden(9, 60), 5, 60), 100);
  assert.equal(turned([flat], hidden(9, 60), 5, 0.5), 0);
  assert.equal(differs([flat], hidden(5, 60)), 0);
});
