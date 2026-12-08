import assert from "node:assert/strict";
import { test } from "node:test";
import { calendar, mirror, type Action } from "../src/calendar.ts";
import { ApiError } from "../src/google.ts";

// Keeps events the way the API does: a deleted id stays taken.
function fake() {
  const store = new Map<string, any>();
  const calls: string[] = [];
  const cal = calendar("c@group.calendar.google.com", "sheet-1", async (method, url, body: any) => {
    calls.push(method);
    const id = url.split("/events/")[1];
    if (method === "GET") return { items: [...store.values()].filter((e) => e.status !== "cancelled") };
    if (method === "POST" && store.has(body.id)) throw new ApiError(409, "duplicate");
    if (method === "DELETE") store.get(id).status = "cancelled";
    else store.set(body.id, structuredClone(body));
    return null;
  });
  const live = () => [...store.values()].filter((e) => e.status !== "cancelled");
  return { cal, calls, live };
}

const row: Action = { id: "a1b2c3d4e5f6", status: "pending", link: "https://relay.example/r/xyz", order: { side: "buy", units: 0.1, market: "SOL", limitPrice: 59.64 }, notBefore: 1_800_000_000_000, notAfter: 1_800_003_600_000 };

test("create, move, retitle, delete and revive one event per row", async () => {
  const { cal, calls, live } = fake();
  await mirror(cal, [row]);
  assert.equal(live().length, 1);
  assert.deepEqual([live()[0].summary, live()[0].location], ["Buy 0.1 SOL at 59.64 or better", "Caltab · due, sign"]);
  assert.equal(live()[0].description, row.link);
  assert.equal(live()[0].attendees, undefined);

  calls.length = 0;
  await mirror(cal, [row]);
  assert.deepEqual(calls, ["GET"]);

  await mirror(cal, [{ ...row, notBefore: row.notBefore + 60_000, status: "filled" }]);
  assert.deepEqual([live()[0].summary, live()[0].location], ["Buy 0.1 SOL at 59.64 or better", "Caltab · filled"]);
  assert.equal(Date.parse(live()[0].start.dateTime), row.notBefore + 60_000);

  await mirror(cal, []);
  assert.equal(live().length, 0);
  await mirror(cal, [row]);
  assert.equal(live().length, 1);
});

test("a window under 15 minutes gets no event", async () => {
  const { cal, live } = fake();
  await mirror(cal, [{ ...row, notAfter: row.notBefore + 600_000 }]);
  assert.equal(live().length, 0);
});
