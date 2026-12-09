// The per-day cap resets exactly at the UTC day boundary and not a second before. A local validator's
// clock cannot be moved, so this runs in LiteSVM, which can.
import assert from "node:assert/strict";
import { test } from "node:test";
import { Refused } from "./mandate-ix.ts";
import { world } from "./mandate-svm.ts";

const DAY = 86_400n;
const over = new RegExp(`custom program error: 0x${Refused.OverDay.toString(16)}`);

test("the day's cap resets exactly at the day boundary, not a second before", async () => {
  const { make, trade, counters, at } = await world();
  const start = 1_800_000_000n - (1_800_000_000n % DAY) + 10n * 3600n; // ten in the morning, UTC
  at(start);
  const m = await make({ id: 1, order: 1500, day: 2500, total: 100_000, expires: Number(start + 10n * DAY) });
  assert.equal(m.err, "");
  assert.equal(await trade(m.address, { lots: 10 }), ""); // 1000
  assert.equal(await trade(m.address, { lots: 14 }), ""); // 2400
  assert.match(await trade(m.address, { lots: 2 }), over); // 2600 > 2500
  const midnight = start - (start % DAY) + DAY;
  at(midnight - 1n);
  assert.match(await trade(m.address, { lots: 2 }), over); // one second before: still the same day
  assert.deepEqual(counters(m.address), [2400n, 2400n]);
  at(midnight);
  assert.equal(await trade(m.address, { lots: 10 }), ""); // at the boundary the day's count starts again
  assert.deepEqual(counters(m.address), [1000n, 3400n]); // the total keeps counting
  assert.equal(await trade(m.address, { lots: 15 }), ""); // 2500, exactly the cap
  assert.match(await trade(m.address, { lots: 1 }), over);
});
