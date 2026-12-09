// The mandate program reads an order by position. These pin those positions to what Phoenix's own
// instruction builder emits, so a change in the SDK shows up here and not as a wrong check on chain.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { orderInstruction } from "../src/order.ts";

const venue = JSON.parse(readFileSync(new URL("fixtures/venue.json", import.meta.url), "utf8"));
const wallet = "11111111111111111111111111111112";
const build = async (reduceOnly: boolean, side = "buy") => (await orderInstruction({ id: "0123456789ab", wallet, market: "SOL", side, units: 1, limit: 100, reduceOnly, notBefore: 1, notAfter: 2 } as never, venue, true)) as any;

test("trader at slot 3 and market at slot 8, as the mandate program expects", async () => {
  const ix = await build(false);
  assert.equal(ix.accounts[3].address, wallet);
  assert.equal(ix.accounts[8].address, venue.markets[0].marketPubkey);
  assert.equal(ix.accounts.length, 10);
});

test("the order tag, kind, side and the reduce-only flag sit where the program reads them", async () => {
  for (const [reduceOnly, side] of [[false, "buy"], [true, "buy"], [true, "sell"]] as const) {
    const { data } = await build(reduceOnly, side);
    assert.equal(Buffer.from(data.subarray(0, 8)).toString("hex"), "5a76c0fcc0632791");
    assert.equal(data.length, 65);
    assert.equal(data[8], 2); // immediate or cancel
    assert.equal(data[9], side === "buy" ? 0 : 1);
    assert.equal(data[10], 1); // a limit price
    assert.equal(data[27], 0); // no quote size
    assert.equal(data[44], 0); // abort on a self-trade
    assert.equal(data[45], 0); // no match limit
    assert.equal(data[62], 0); // no last valid slot
    assert.equal(data[63], reduceOnly ? 0x80 : 0);
    assert.equal(data[64], 0); // do not cancel existing orders
  }
});
