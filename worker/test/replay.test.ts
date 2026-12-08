import assert from "node:assert/strict";
import { test } from "node:test";
import { fillRate } from "../scripts/replay.ts";

test("counts a fill only when the later mark is inside the limit", () => {
  const marks = [100, 101, 100].map((markClose, i) => ({ time: i, markClose }));
  // +1%: the buy misses a 0.5% band, the sell fills. -0.99%: the reverse.
  assert.deepEqual(fillRate(marks, 1, 0.5), { rate: 50, samples: 2 });
  assert.equal(fillRate(marks, 1, 2)!.rate, 100);
  assert.equal(fillRate(marks, 9, 2), null);
});
