import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { pmReader, predictMarket } from "../src/pm.ts";
import { relay } from "../src/server.ts";

// recorded from mainnet and from Jupiter's API
const f = JSON.parse(readFileSync(new URL("fixtures/pm.json", import.meta.url), "utf8"));
const schema = JSON.parse(readFileSync(new URL("../schema/pm.schema.json", import.meta.url), "utf8"));
const bytes = () => Buffer.from(f.predict.data, "base64");
// the recorded markets close on real dates; keep them open whenever the tests run
f.jupiter.market.closeTime = 4_000_000_000;
const RECORDED = 1_796_747_000_000;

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
  const read = await pmReader({}, venue().request)(f.predict.address);
  assert.equal(read.source, "predict");
  assert.deepEqual(Object.keys(read).sort(), [...schema.required].sort());
  const odds = predictMarket(bytes(), RECORDED);
  assert.equal(odds.status, "live");
  assert.equal(odds.question, "Will an 8.0+ magnitude earthquake hit anywhere in 2027?");
  assert.ok(odds.yes! > 0 && odds.yes! < 1);
  assert.equal(odds.yes! + odds.no!, 1);
  assert.equal(odds.sourceTime, Number(bytes().readBigInt64LE(240)) * 1000);
});

test("PREDICT gives a number only for a live price or a resolved outcome", () => {
  const end = Number(bytes().readBigInt64LE(184)) * 1000;
  const read = (change: (d: Buffer) => void, now = end - 1) => {
    const d = bytes();
    change(d);
    const { status, yes, no } = predictMarket(d, now);
    return [status, yes, no];
  };
  const fixed = (d: Buffer, at: number, v: bigint) => (d.writeBigUInt64LE((v << 48n) & 0xffffffffffffffffn, at), d.writeBigUInt64LE((v << 48n) >> 64n, at + 8));
  const equal = read((d) => (fixed(d, 208, 1_000_000n), fixed(d, 224, 1_000_000n)));
  assert.equal(equal[0], "live");
  assert.ok(Math.abs(Number(equal[1]) - 0.5) < 1e-6);
  assert.ok(Number(read((d) => (fixed(d, 208, 1_000n), fixed(d, 224, 2_000_000n)))[1]) > 0.5);
  assert.deepEqual(read(() => {}, end), ["expired", null, null]);
  assert.deepEqual(read((d) => d.fill(0, 208, 240)), ["unfunded", null, null]);
  assert.deepEqual(read((d) => ((d[312] = 1), (d[313] = 1)), end), ["resolved", 1, 0]);
  assert.deepEqual(read((d) => ((d[312] = 1), (d[313] = 2))), ["resolved", 0, 1]);
  assert.deepEqual(read((d) => ((d[312] = 1), (d[313] = 0))), ["closed", null, null]);
});

test("a closed, expired or resolved Jupiter market does not read as live odds", async () => {
  const read = async (change: object) => {
    const request = (async (url: string) => Response.json(url.includes("/markets/") ? { ...f.jupiter.market, ...change } : f.jupiter.event)) as typeof fetch;
    const { status, yes, no } = await pmReader({}, request)("POLY-1");
    return [status, yes, no];
  };
  assert.deepEqual(await read({ status: "closed" }), ["closed", null, null]);
  assert.deepEqual(await read({ status: "cancelled" }), ["closed", null, null]);
  assert.deepEqual(await read({ closeTime: 1 }), ["expired", null, null]);
  assert.deepEqual(await read({ status: "closed", result: "no" }), ["resolved", 0, 1]);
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
  const rpcError = (code: number) => (async () => Response.json({ error: { code } })) as typeof fetch;
  await assert.rejects(pmReader({}, rpcError(-32602))(f.predict.address), { status: 404 });
  await assert.rejects(pmReader({}, rpcError(-32005))(f.predict.address), { status: 502 });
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
