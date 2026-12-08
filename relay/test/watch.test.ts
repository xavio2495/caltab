import { getNonceEncoder, NonceState, NonceVersion } from "@solana-program/system";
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
  const rpc: any = { getTransaction: () => ({ send: async () => ({ meta: { err: "not ours" } }) }), getBalance: () => ({ send: async () => ({ value: 0n }) }), getSignaturesForAddress: (_: string, o: { before?: string }) => ({ send: async () => (pages++, page(pages)) }) };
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

test("a ran row says so, a late-found fill wins over missed, and a ran row is never offered again", async () => {
  const rows = rowStore(":memory:", "s".repeat(32), "", 5);
  const start = Math.floor(Date.now() / 1000) - 600;
  const body = { wallet, market: "SOL", side: "buy", units: 0.5, limitPrice: 60, notBefore: start * 1000, notAfter: (start + 900) * 1000, mode: "sign", reduceOnly: false };
  rows.put("0123456789ab", body, venue, () => 60);
  const rpc: any = {
    getSignaturesForAddress: () => ({ send: async () => [] }),
    getBalance: () => ({ send: async () => ({ value: 1_000_000n }) }),
  };
  await tick(rows, rpc, venue, start + 2000);
  const [listed] = rows.list() as any[];
  assert.deepEqual([listed.status, listed.ran, listed.account.length > 30], ["missed", true, true]);
  assert.equal(rows.offered("0123456789ab", rows.get("0123456789ab")!.v), false);

  const fill = { price: 59, units: 0.5, fee: 0, signature: "s", time: 1 };
  rows.ran("0123456789ab", fill, listed.account);
  const [after] = rows.list() as any[];
  assert.deepEqual([after.status, after.fill, "ran" in after], ["filled", fill, false]);

  rows.put("ffffffffffff", body, venue, () => 60);
  rows.ran("ffffffffffff", null, listed.account);
  assert.equal(rows.offered("ffffffffffff", rows.get("ffffffffffff")!.v), false);
});

test("a provider that lists no memo: window transactions are opened once each", async () => {
  const rows = rowStore(":memory:", "s".repeat(32), "", 5);
  const start = Math.floor(Date.now() / 1000) - 60;
  rows.put("abababababab", { wallet, market: "SOL", side: "buy", units: 0.5, limitPrice: 60, notBefore: start * 1000, notAfter: (start + 600) * 1000, mode: "sign", reduceOnly: false }, venue, () => 60);
  const opened: string[] = [];
  const listed = [
    { signature: "inWindow", err: null, memo: null, blockTime: BigInt(start + 10) },
    { signature: "before", err: null, memo: null, blockTime: BigInt(start - 500) },
    { signature: "otherMemo", err: null, memo: "[5] hello", blockTime: BigInt(start + 10) },
    { signature: "failed", err: "x", memo: null, blockTime: BigInt(start + 10) },
  ];
  const rpc: any = {
    getSignaturesForAddress: () => ({ send: async () => listed }),
    getTransaction: (signature: string) => ({ send: async () => (opened.push(signature), { meta: { err: "not ours" } }) }),
  };
  await tick(rows, rpc, venue);
  await tick(rows, rpc, venue);
  assert.deepEqual(opened, ["inWindow"]);
});

test("a waiting pre-signed order is tried every pass at first, then every fifth second", async () => {
  let tries = 0;
  const NONCE = "4NCYB3kRT8sCNodPNuCZo8VUh4xqpBQxsxed2wd9xaD4";
  const account = { data: [Buffer.from(getNonceEncoder().encode({ version: NonceVersion.Current, state: NonceState.Initialized, authority: wallet as never, blockhash: NONCE as never, lamportsPerSignature: 5000n })).toString("base64"), "base64"], executable: false, lamports: 1n, owner: "11111111111111111111111111111111", space: 80n, rentEpoch: 0n };
  const rpc: any = {
    getSignatureStatuses: () => ({ send: async () => ({ value: [null] }) }),
    getMultipleAccounts: () => ({ send: async () => ({ context: { slot: 1n }, value: [account] }) }),
    simulateTransaction: () => ({ send: async () => (tries++, { value: { err: "past the limit" } }) }),
  };
  const rows = rowStore(":memory:", "s".repeat(32), "", 5);
  const start = Math.floor(Date.now() / 1000);
  rows.put("abababababab", { wallet, market: "SOL", side: "buy", units: 0.5, limitPrice: 60, notBefore: start * 1000, notAfter: (start + 3600) * 1000, mode: "presigned", reduceOnly: false }, venue, () => 60);
  rows.save("abababababab", "pending", { status: "signed", signed: { wire: "AA==" as never, nonceAccount: wallet, nonce: NONCE, signature: "s" as never } });
  for (let s = 0; s <= 40; s++) await tick(rows, rpc, venue, start + s);
  // eleven in the first ten seconds, then one at 11, 16, 21, 26, 31 and 36
  assert.equal(tries, 17);
});
