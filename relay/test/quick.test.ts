import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { getNonceEncoder, NonceState, NonceVersion } from "@solana-program/system";
import { relay } from "../src/server.ts";
import { tick } from "../src/watch.ts";

const venue = JSON.parse(readFileSync(new URL("fixtures/venue.json", import.meta.url), "utf8"));
const token = "t".repeat(32);
const wallet = "FJ8kac6JtZHot1CVCj2JqqRy4DtJE1Usj16J5tqmoQdN";
const ID = "0123456789ab";
const NONCE = "4NCYB3kRT8sCNodPNuCZo8VUh4xqpBQxsxed2wd9xaD4";
const nonce = (blockhash: string) =>
  Buffer.from(getNonceEncoder().encode({ version: NonceVersion.Current, state: NonceState.Initialized, authority: wallet as never, blockhash: blockhash as never, lamportsPerSignature: 5000n })).toString("base64");
const sends = <T>(value: () => T) => () => ({ send: async () => value() });

async function start() {
  const chain = { refuses: false, drops: false, sent: 0 };
  const rpc: any = {
    simulateTransaction: sends(() => ({ value: { err: chain.refuses ? "InstructionError" : null } })),
    sendTransaction: sends(() => {
      chain.sent++;
      if (chain.drops) throw new Error("timeout");
      return "sig";
    }),
    getSignatureStatuses: sends(() => ({ value: [null] })),
    getMultipleAccounts: () => ({ send: async () => ({ context: { slot: 1n }, value: [null] }) }),
    getBalance: sends(() => ({ value: 0n })),
  };
  const server = relay(token, async () => ({ markets: [{ symbol: "SOL", mark_price: 60 }] }), { testVenue: venue, rpc }).listen(0);
  const base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  const call = async (method: string, path: string, body?: unknown, auth = token) => {
    const res = await fetch(base + path, { method, headers: { authorization: `Bearer ${auth}` }, body: body ? JSON.stringify(body) : undefined });
    return { status: res.status, body: (await res.json()) as any };
  };
  const now = Math.floor(Date.now() / 1000);
  const order = (change = {}) => ({ wallet, market: "SOL", side: "buy", units: 0.5, limitPrice: 60, notBefore: (now - 60) * 1000, notAfter: (now + 3600) * 1000, mode: "tap", reduceOnly: false, ...change });
  const quick = new URL((await call("GET", "/v1/quick")).body.url);
  const k = quick.searchParams.get("k")!;
  const tap = () => call("POST", `/quick/tap/${ID}?k=${k}`, {}, "");
  // as if the wallet had signed it
  const signed = () => server.rows.save(ID, "pending", { status: "signed", signed: { wire: "AA==" as never, nonceAccount: wallet, nonce: NONCE, signature: "s" as never } });
  // the nonce account still holds the signed nonce
  const holding = { data: [nonce(NONCE), "base64"], executable: false, lamports: 1_447_680n, owner: "11111111111111111111111111111111", space: 80n, rentEpoch: 0n };
  rpc.getMultipleAccounts = () => ({ send: async () => ({ context: { slot: 1n }, value: [holding] }) });
  const pass = (at: number) => tick(server.rows, rpc, venue, at);
  return { server, call, order, k, tap, signed, chain, pass, now };
}

test("the quick-trade link is its own key, given only to the relay token", async () => {
  const t = await start();
  assert.equal((await t.call("GET", "/v1/quick", undefined, "wrong")).status, 401);
  await t.call("PUT", `/v1/rows/${ID}`, t.order());
  const rowKey = new URL((await t.call("GET", "/v1/rows")).body.rows[0].link).searchParams.get("k")!;
  for (const k of [rowKey, "", token]) {
    assert.equal((await t.call("GET", `/quick/rows?k=${k}`, undefined, "")).status, 404);
    assert.equal((await t.call("POST", `/quick/tap/${ID}?k=${k}`, {}, "")).status, 404);
  }
  const rows = (await t.call("GET", `/quick/rows?k=${t.k}`, undefined, "")).body.rows;
  assert.equal(rows[0].key, rowKey);
  // never part of what the sheet and calendar read
  assert.doesNotMatch(JSON.stringify((await t.call("GET", "/v1/rows")).body), new RegExp(t.k));
  t.server.close();
});

test("a quick-trade order lasts at most a day", async () => {
  const t = await start();
  const long = await t.call("PUT", `/v1/rows/${ID}`, t.order({ notAfter: (t.now + 90_000) * 1000 }));
  assert.equal(long.status, 400);
  assert.match(long.body.error, /24 hours/);
  t.server.close();
});

test("a signed button goes out only when tapped, once", async () => {
  const t = await start();
  await t.call("PUT", `/v1/rows/${ID}`, t.order());
  assert.equal((await t.tap()).status, 409); // not signed yet
  t.signed();
  await t.pass(t.now);
  assert.equal(t.chain.sent, 0);
  assert.equal((await t.tap()).status, 200);
  assert.equal(t.chain.sent, 1);
  assert.equal((await t.tap()).status, 200);
  assert.equal(t.chain.sent, 1);
  assert.equal(t.server.rows.get(ID)!.status, "sent");
  t.server.close();
});

test("a tapped order that does not land is not sent again later by itself", async () => {
  const t = await start();
  await t.call("PUT", `/v1/rows/${ID}`, t.order());
  t.signed();
  await t.tap();
  await t.pass(t.now + 30);
  assert.equal(t.chain.sent, 2); // resent while the tap is fresh
  await t.pass(t.now + 70);
  await t.pass(t.now + 75);
  assert.equal(t.chain.sent, 2);
  assert.equal(t.server.rows.get(ID)!.status, "signed");
  t.server.close();
});

test("a tap the network refuses leaves the button usable", async () => {
  const t = await start();
  await t.call("PUT", `/v1/rows/${ID}`, t.order());
  t.signed();
  t.chain.refuses = true;
  assert.equal((await t.tap()).status, 409);
  assert.equal(t.chain.sent, 0);
  assert.equal(t.server.rows.get(ID)!.status, "signed");
  t.server.close();
});

test("a send that fails without an answer may have gone out, and says so", async () => {
  const t = await start();
  await t.call("PUT", `/v1/rows/${ID}`, t.order());
  t.signed();
  t.chain.drops = true;
  const answer = await t.tap();
  assert.equal(answer.status, 200);
  assert.equal(answer.body.message, "may have been sent, watching");
  assert.equal(t.server.rows.get(ID)!.status, "sent");
  t.server.close();
});

test("taps are rate limited like the row pages", async () => {
  const t = await start();
  await t.call("PUT", `/v1/rows/${ID}`, t.order());
  const seen = new Set<number>();
  // the limit counts by clock minute: enough taps that one side of a minute change is still over it
  for (let i = 0; i < 250; i++) seen.add((await t.tap()).status);
  assert.deepEqual([...seen], [409, 429]);
  t.server.close();
});

test("a tap over the treasury policy sends nothing and leaves the button", async () => {
  const t = await start();
  await t.call("PUT", `/v1/rows/${ID}`, t.order());
  t.signed();
  await t.call("PUT", "/v1/policy", { perDayUsd: 10 });
  const refused = await t.tap();
  assert.deepEqual([refused.status, t.chain.sent, t.server.rows.get(ID)!.status], [409, 0, "signed"]);
  assert.match(refused.body.error, /^policy: all markets per day limit is 10 USD/);
  await t.call("PUT", "/v1/policy", {});
  assert.equal((await t.tap()).status, 200);
  assert.equal(t.chain.sent, 1);
  t.server.close();
});
