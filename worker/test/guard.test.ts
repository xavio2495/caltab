import assert from "node:assert/strict";
import { test } from "node:test";
import type { Cell } from "../src/google.ts";
import { parse, syncOrders, type Relay } from "../src/orders.ts";
import { fake } from "./fake.ts";

const wallet = "FJ8kac6JtZHot1CVCj2JqqRy4DtJE1Usj16J5tqmoQdN";
const row = (mode: string, guard: Cell, market = "SOL"): Cell[] => ["", market, "buy", 1, 59, 47_000, 47_000.05, mode, false, "", "", "", "", "", "", "", "", "", "", "", guard];

test("the guard column asks for the Pyth guard, and says so when it cannot apply", () => {
  assert.equal((parse(row("presigned", "yes"), wallet) as any).pyth, true);
  assert.equal((parse(row("tap", "YES"), wallet) as any).pyth, true);
  assert.equal("pyth" in (parse(row("presigned", ""), wallet) as object), false);
  assert.match(parse(row("sign", "yes"), wallet) as string, /price guard is for presigned/);
  assert.match(parse(row("presigned", "yes", "GOLD"), wallet) as string, /price guard is for presigned/);
});

test("a removed order's slot forgets its guard, and one typed ahead is left", async () => {
  const m = fake({});
  const relay: Relay = async (path, method = "GET") => (method === "GET" ? { rows: [] } : { id: path.split("/")[3], status: "pending", link: "https://relay.example/r", fill: null });
  // row 2: removed (its id is left behind); row 3: only the guard typed so far
  await m.sheets.set([["Orders!A2", [["abcabcabcabc"]]], ["Orders!U2", [["yes"]]], ["Orders!U3", [["yes"]]]]);
  await syncOrders(m.sheets, relay, null, wallet);
  assert.deepEqual([m.cells.get("Orders!U2"), m.cells.get("Orders!U3")], ["", "yes"]);
});
