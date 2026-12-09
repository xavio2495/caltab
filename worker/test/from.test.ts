import assert from "node:assert/strict";
import { test } from "node:test";
import type { Cell } from "../src/google.ts";
import { syncOrders, type Relay } from "../src/orders.ts";
import { fake } from "./fake.ts";

const wallet = "FJ8kac6JtZHot1CVCj2JqqRy4DtJE1Usj16J5tqmoQdN";

test("each order says where it was written, once, without looking changed afterwards", async () => {
  const m = fake({});
  const row = (line: string): Cell[] => ["", "SOL", "buy", 1, 59, 47_000, 47_000.05, "sign", false, "", "", "", "", "", "", "", "", "", "", line];
  await m.sheets.set([["Orders!A2:T6", [row(""), row("calendar:e1"), row("notion"), row("abcabcabcabc"), row("123123123123")]]]);
  // the first of the two recurring lines came from a repeating event
  await m.sheets.set([["_caltab!AJ1", [[JSON.stringify({ abcabcabcabc: "e2" })]]]]);
  const puts: any[] = [];
  const rows = new Map<string, any>();
  const relay: Relay = async (path, method = "GET", body: any) => {
    if (method === "GET") return { rows: [...rows.values()] };
    puts.push(body);
    const id = path.split("/")[3];
    return rows.set(id, { id, status: "pending", link: "https://relay.example/r", fill: null }).get(id);
  };
  await syncOrders(m.sheets, relay, null, wallet, {}, false, "excel");
  await syncOrders(m.sheets, relay, null, wallet, {}, false, "excel");
  assert.deepEqual(puts.map((p) => p.surface), ["excel", "calendar", "notion", "calendar", "excel"]);
});
