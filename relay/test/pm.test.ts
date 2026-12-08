import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { pmReader, predictMarket } from "../src/pm.ts";
import { relay } from "../src/server.ts";

// recorded from mainnet and from Jupiter's API
const f = JSON.parse(readFileSync(new URL("fixtures/pm.json", import.meta.url), "utf8"));
const schema = JSON.parse(readFileSync(new URL("../schema/pm.schema.json", import.meta.url), "utf8"));
const bytes = () => Buffer.from(f.predict.data, "base64");

function venue(account: unknown = { owner: f.predict.owner, data: [f.predict.data] }, status = 200) {
  const asked: { url: string; key?: string }[] = [];
  const request = (async (url: string, init: any) => {
    asked.push({ url, key: init.headers["x-api-key"] });
    if (status !== 200) return new Response("{}", { status });
    if (url.includes("/markets/")) return Response.json(f.jupiter.market);
    if (url.includes("/events/")) return Response.json(f.jupiter.event);
    return Response.json({ result: { value: account } });
  }) as typeof fetch;
  return { asked, request };
}

test("a recorded PREDICT market decodes, with the price between its bounds", async () => {
  const odds = await pmReader({}, venue().request)(f.predict.address);
  assert.equal(odds.source, "predict");
  assert.equal(odds.question, "Will an 8.0+ magnitude earthquake hit anywhere in 2027?");
  assert.ok(odds.yes! > 0 && odds.yes! < 1);
  assert.equal(odds.yes! + odds.no!, 1);
  assert.equal(odds.sourceTime, Number(bytes().readBigInt64LE(240)) * 1000);
  assert.deepEqual(Object.keys(odds).sort(), [...schema.required].sort());
});

test("PREDICT price follows reserves, resolution and the calibration before deposits", () => {
  const set = (change: (d: Buffer) => void) => {
    const d = bytes();
    change(d);
    return predictMarket(d, 0).yes;
  };
  const fixed = (d: Buffer, at: number, v: bigint) => (d.writeBigUInt64LE((v << 48n) & 0xffffffffffffffffn, at), d.writeBigUInt64LE((v << 48n) >> 64n, at + 8));
  const equal = set((d) => (fixed(d, 208, 1_000_000n), fixed(d, 224, 1_000_000n)));
  assert.ok(Math.abs(equal! - 0.5) < 1e-6);
  assert.ok(set((d) => (fixed(d, 208, 1_000n), fixed(d, 224, 2_000_000n)))! > 0.5);
  assert.equal(set((d) => ((d[312] = 1), (d[313] = 1))), 1);
  assert.equal(set((d) => ((d[312] = 1), (d[313] = 2))), 0);
  const empty = (d: Buffer) => d.fill(0, 208, 280);
  assert.equal(set((d) => (empty(d), d.writeUInt16LE(6000, 379))), 0.6);
  assert.equal(set((d) => (empty(d), d.writeUInt16LE(0, 379))), null);
});

test("Jupiter shows the buy prices and the event's question", async () => {
  const v = venue();
  const read = pmReader({ JUPITER_API_KEY: "k" }, v.request);
  const odds = await read(f.jupiter.market.marketId);
  assert.equal(odds.yes, f.jupiter.market.pricing.buyYesPriceUsd / 1e6);
  assert.equal(odds.no, f.jupiter.market.pricing.buyNoPriceUsd / 1e6);
  assert.equal(odds.question, `${f.jupiter.event.metadata.title} | ${f.jupiter.market.title}`);
  assert.equal(odds.sourceTime, null);
  await read(f.jupiter.market.marketId);
  assert.equal(v.asked.length, 2, "cached");
  assert.equal(v.asked[0].key, "k");
});

test("other accounts, missing markets and rate limits are errors, not numbers", async () => {
  await assert.rejects(pmReader({}, venue({ owner: "11111111111111111111111111111111", data: [f.predict.data] }).request)(f.predict.address), { status: 404 });
  await assert.rejects(pmReader({}, venue(null).request)(f.predict.address), { status: 404 });
  await assert.rejects(pmReader({}, venue(undefined, 429).request)("POLY-1"), { status: 429 });
  await assert.rejects(pmReader({}, venue(undefined, 500).request)("POLY-1"), { status: 502 });
});

test("the route needs the token and serves the odds", async () => {
  const token = "t".repeat(32);
  const server = relay(token, async () => ({}), { odds: pmReader({}, venue().request) }).listen(0);
  const url = `http://127.0.0.1:${(server.address() as { port: number }).port}/v1/pm/POLY-1339768`;
  const denied = await fetch(url);
  const ok = await fetch(url, { headers: { authorization: `Bearer ${token}` } });
  server.close();
  assert.equal(denied.status, 401);
  assert.equal(((await ok.json()) as any).source, "jupiter");
});
