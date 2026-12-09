import assert from "node:assert/strict";
import { test } from "node:test";
import { tick } from "../src/sync.ts";
import { fake } from "./fake.ts";
import { annotated, mirror, type Calendar } from "../src/calendar.ts";

const action = { id: "1a2b3c4d5e6f", status: "filled", link: "https://relay.example/r/1a2b3c4d5e6f?k=x", receipt: "https://explorer.example/tx/abc", order: { side: "sell", units: 12.5, market: "SOL", limitPrice: 58.6 }, notBefore: 0, notAfter: 3_600_000 };

const store = () => {
  const events = new Map<string, any>();
  let puts = 0;
  const cal = { private: true, list: async () => [...events.values()], put: async (e: any) => void (puts++, events.set(e.id, e)), remove: async (id: string) => events.delete(id) } as unknown as Calendar;
  return { cal, events, puts: () => puts };
};

test("a private calendar's event has a code, the status and the signing page, and nothing of the trade", async () => {
  const w = store();
  await mirror(w.cal, [action]);
  await mirror(w.cal, [action]);
  const [event] = [...w.events.values()];
  assert.deepEqual([event.summary, event.location, event.description], ["Caltab order 1a2b", "Caltab · filled", action.link]);
  assert.doesNotMatch(JSON.stringify(event), /12\.5|58\.6|SOL|explorer/);
  assert.equal(w.puts(), 1, "unchanged events are not written again");
});

test("on the person's own event only the status and the signing page are added", () => {
  const mine = { id: "e", summary: "Sell 12.5 SOL at 58.6" };
  const change = annotated(mine, "PENDING", ["Sell 12.5 SOL, at least 58.6", action.link, action.receipt], true)!;
  assert.equal(change.summary, mine.summary);
  assert.doesNotMatch(change.description, /at least|explorer/);
  assert.ok(change.description.includes(action.link));
  assert.equal(annotated({ ...mine, ...change }, "PENDING", ["other readback", action.link], true), null);
});

test("the sheet's Private calendar row turns it on", async () => {
  for (const [cell, hidden] of [["yes", true], ["", false]] as const) {
    const m = fake({ "Settings!B1": "FJ8kac6JtZHot1CVCj2JqqRy4DtJE1Usj16J5tqmoQdN", "Settings!B7": cell });
    await m.sheets.set([["Orders!A2:J2", [["", "SOL", "sell", 12.5, 58.6, 47_000, 47_000.05, "sign", false, ""]]]]);
    const w = store();
    delete (w.cal as { private?: boolean }).private;
    await tick(m.sheets, async (path, method) =>
      path === "/v1/rows" ? { rows: [] } : path === "/v1/watches" ? { watches: [] } : method === "PUT" ? { id: path.split("/")[3], status: "pending", link: "https://relay.example/r/x", fill: null }
        : { asOf: 1, markets: {}, account: null }, w.cal);
    assert.equal(/12\.5/.test(JSON.stringify([...w.events.values()])), !hidden);
    assert.equal(w.events.size, 1);
  }
});
