import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { address, getTransactionEncoder } from "@solana/kit";
import { describe, differences } from "../src/decode.ts";
import { buildTransaction, type Row } from "../src/order.ts";
import { FEEDS } from "../src/pyth.ts";
import { rowStore } from "../src/rows.ts";

const venue = JSON.parse(readFileSync(new URL("fixtures/venue.json", import.meta.url), "utf8"));
const wallet = "FJ8kac6JtZHot1CVCj2JqqRy4DtJE1Usj16J5tqmoQdN";
const nonce = { nonceAccount: address("SysvarC1ock11111111111111111111111111111111"), nonce: "4NCYB3kRT8sCNodPNuCZo8VUh4xqpBQxsxed2wd9xaD4" };
const row: Row = { id: "abababababab", wallet, market: "SOL", side: "buy", units: "0.5", limit: "60", notBefore: 2_000_000_000, notAfter: 2_000_000_600, reduceOnly: false, pyth: true };

test("the guard is read back from the signed bytes, and a transaction without it is not this order", async () => {
  const tx = await buildTransaction(row, venue, nonce);
  const view = await describe(tx, venue);
  assert.deepEqual(view.pyth, { account: FEEDS.SOL, low: 58.8, high: 61.2, confidence: 0.6, since: 1_999_999_940 });
  assert.deepEqual(differences(view, row, 0.01), []);
  const plain = await describe(await buildTransaction({ ...row, pyth: undefined }, venue, nonce), venue);
  assert.equal(plain.pyth, null);
  assert.deepEqual(differences(plain, row, 0.01), ["price guard"]);
  assert.deepEqual(differences(view, { ...row, pyth: undefined }, 0.01), ["price guard"]);
  // another market's price, or bounds from another limit, are not this row's guard
  assert.deepEqual(differences({ ...view, pyth: { ...view.pyth!, account: FEEDS.BTC } }, row, 0.01), ["price guard"]);
  assert.deepEqual(differences({ ...view, pyth: { ...view.pyth!, low: 1 } }, row, 0.01), ["price guard"]);
  // it still fits in a transaction
  assert.ok(getTransactionEncoder().encode(tx).length <= 1232);
  assert.ok(getTransactionEncoder().encode(await buildTransaction(row, venue, { blockhash: nonce.nonce, lastValidBlockHeight: 1n })).length <= 1232);
});

test("only pre-signed and quick orders in a market with a feed can ask for it", () => {
  const rows = rowStore(":memory:", "s".repeat(32), "", 5);
  const body = { wallet, market: "SOL", side: "buy", units: 0.5, limitPrice: 60, notBefore: Date.now(), notAfter: Date.now() + 600_000, mode: "presigned", reduceOnly: false, pyth: true };
  const put = (change: object) => rows.put("abababababab", { ...body, ...change }, venue, () => 60);
  assert.throws(() => put({ mode: "sign" }), /pre-signed and quick/);
  assert.throws(() => put({ pyth: "yes" }), /true or false/);
  assert.throws(() => put({ market: "GOLD" }), /no price feed|unknown market/);
  put({});
  assert.equal((rows.list()[0] as any).pyth, true);
  put({ pyth: false });
  assert.equal("pyth" in (rows.list()[0] as any), false);
});
