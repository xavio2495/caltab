import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { rowStore } from "../src/rows.ts";
import { tick } from "../src/watch.ts";

const venue = JSON.parse(readFileSync(new URL("fixtures/venue.json", import.meta.url), "utf8"));
const wallet = "FJ8kac6JtZHot1CVCj2JqqRy4DtJE1Usj16J5tqmoQdN";
const sends = <T>(value: T) => () => ({ send: async () => value });

test("a moved nonce is a cancel only after it has looked that way for a minute", async () => {
  const rows = rowStore(":memory:", "s".repeat(32), "", 5);
  const start = Date.now() - 60_000;
  rows.put("0123456789ab", { wallet, market: "SOL", side: "buy", units: 0.5, limitPrice: 60, notBefore: start, notAfter: start + 600_000, mode: "presigned", reduceOnly: false }, venue, () => 60);
  rows.save("0123456789ab", "pending", { status: "signed", signed: { wire: "AA==" as never, nonceAccount: wallet, nonce: "A", signature: "s" as never } });
  const nonce = null; // account not visible
  const rpc: any = {
    getSignatureStatuses: sends({ value: [null] }),
    getMultipleAccounts: () => ({ send: async () => ({ context: { slot: 1n }, value: [nonce] }) }),
    getTransaction: sends(null),
    simulateTransaction: sends({ value: { err: "x" } }),
  };
  await tick(rows, rpc, venue);
  assert.equal(rows.get("0123456789ab")!.status, "signed");
  // seconds apart, as a venue log notice would trigger: still not a cancel
  const seen = rows.get("0123456789ab")!.movedAt!;
  await tick(rows, rpc, venue, seen + 5);
  await tick(rows, rpc, venue, seen + 59);
  assert.equal(rows.get("0123456789ab")!.status, "signed");
  await tick(rows, rpc, venue, seen + 60);
  assert.equal(rows.get("0123456789ab")!.status, "cancelled");
});

test("a fill behind thousands of newer transactions is still found, and an unfinished search marks nothing", async () => {
  const rows = rowStore(":memory:", "s".repeat(32), "", 5);
  const start = Math.floor(Date.now() / 1000) - 600;
  rows.put("0123456789ab", { wallet, market: "SOL", side: "buy", units: 0.5, limitPrice: 60, notBefore: start * 1000, notAfter: (start + 900) * 1000, mode: "sign", reduceOnly: false }, venue, () => 60);
  let pages = 0;
  const page = (n: number) => Array.from({ length: 1000 }, (_, i) => ({ signature: `${n}-${i}`, err: null, memo: null, blockTime: BigInt(start + 100) }));
  const rpc: any = { getSignaturesForAddress: (_: string, o: { before?: string }) => ({ send: async () => (pages++, page(pages)) }) };
  await tick(rows, rpc, venue, start + 2000);
  assert.equal(pages, 5);
  assert.equal(rows.get("0123456789ab")!.status, "pending");
  // history that reaches back past the window start, with nothing for the row: missed
  pages = 0;
  rpc.getSignaturesForAddress = () => ({ send: async () => (++pages === 1 ? page(1) : [{ signature: "old", err: null, memo: null, blockTime: BigInt(start - 500) }]) });
  await tick(rows, rpc, venue, start + 2000);
  assert.equal(pages, 2);
  assert.equal(rows.get("0123456789ab")!.status, "missed");
});
