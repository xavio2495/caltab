import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { rowStore } from "../src/rows.ts";
import { tick } from "../src/watch.ts";

const venue = JSON.parse(readFileSync(new URL("fixtures/venue.json", import.meta.url), "utf8"));
const wallet = "FJ8kac6JtZHot1CVCj2JqqRy4DtJE1Usj16J5tqmoQdN";
const sends = <T>(value: T) => () => ({ send: async () => value });

test("one sighting of a moved nonce does not cancel a row", async () => {
  const rows = rowStore(":memory:", "s".repeat(32), "", 5);
  const start = Date.now() - 60_000;
  rows.put("0123456789ab", { wallet, market: "SOL", side: "buy", units: 0.5, limitPrice: 60, notBefore: start, notAfter: start + 600_000, mode: "presigned", reduceOnly: false }, venue, () => 60);
  rows.save("0123456789ab", "pending", { status: "signed", signed: { wire: "AA==" as never, nonceAccount: wallet, nonce: "A", signature: "s" as never } });
  let nonce: string | null = null; // account not visible: one stale answer
  const rpc: any = {
    getSignatureStatuses: sends({ value: [null] }),
    getMultipleAccounts: () => ({ send: async () => ({ context: { slot: 1n }, value: [nonce] }) }),
    getTransaction: sends(null),
    simulateTransaction: sends({ value: { err: "x" } }),
  };
  await tick(rows, rpc, venue);
  assert.equal(rows.get("0123456789ab")!.status, "signed");
  assert.equal(rows.get("0123456789ab")!.moved, true);
});
