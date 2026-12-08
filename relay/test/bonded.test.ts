import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";
import { getNonceEncoder, getNonceSize, NonceState, NonceVersion, SYSTEM_PROGRAM_ADDRESS } from "@solana-program/system";
import { rowStore } from "../src/rows.ts";
import { relay } from "../src/server.ts";
import { tick, type Bonded } from "../src/watch.ts";
import { landTransaction, openTransaction } from "../src/bonded.ts";
import { nonceAddress } from "../src/steps.ts";
import { generateKeyPairSigner, getBase64EncodedWireTransaction, partiallySignTransaction } from "@solana/kit";

const venue = JSON.parse(readFileSync(new URL("fixtures/venue.json", import.meta.url), "utf8"));
const ID = "0123456789ab";
const NONCE = "4NCYB3kRT8sCNodPNuCZo8VUh4xqpBQxsxed2wd9xaD4";
const OTHER = "5NCYB3kRT8sCNodPNuCZo8VUh4xqpBQxsxed2wd9xaD4";
const sends = <T>(value: () => T) => ({ send: async () => value() });

// a chain showing one duty and one nonce account, as `world` says
function chain(world: { duty: string | null; instant: number; authority: string; nonce: string; height: bigint; history: number }) {
  const duty = () => {
    const d = Buffer.alloc(209);
    d[0] = ["", "open", "landed", "late", "early", "cancelled", "claimed", "released"].indexOf(world.duty!);
    d.writeBigInt64LE(BigInt(world.instant), 129);
    d.writeBigInt64LE(300n, 137);
    return d.toString("base64");
  };
  const nonce = () => Buffer.from(getNonceEncoder().encode({ version: NonceVersion.Current, state: NonceState.Initialized, authority: world.authority as never, blockhash: world.nonce as never, lamportsPerSignature: 5000n })).toString("base64");
  return {
    getAccountInfo: () => sends(() => ({ value: world.duty ? { data: [duty(), "base64"], owner: "x" } : null })),
    getMultipleAccounts: () => sends(() => ({ context: { slot: 1n }, value: [{ data: [nonce(), "base64"], executable: false, lamports: 1n, owner: SYSTEM_PROGRAM_ADDRESS, space: BigInt(getNonceSize()), rentEpoch: 0n }] })),
    getBlockHeight: () => sends(() => world.height),
    getSignaturesForAddress: () => sends(() => Array(world.history).fill({ signature: "s", err: null })),
  } as any;
}

async function bondedRow(over: Partial<Parameters<typeof chain>[0]> = {}) {
  const rows = rowStore(":memory:", "s".repeat(32), "", 5, true);
  const owner = await generateKeyPairSigner();
  const instant = Math.floor(Date.now() / 1000) + 60;
  rows.put(ID, { wallet: owner.address, market: "SOL", side: "buy", units: 0.5, limitPrice: 60, notBefore: instant * 1000, notAfter: (instant + 301) * 1000, mode: "bonded", reduceOnly: false }, venue, () => 60);
  rows.save(ID, "pending", { status: "signed", duty: { account: owner.address, payout: "1", state: "open", openUntil: "100" }, signed: { wire: "AA==" as never, nonceAccount: owner.address, nonce: NONCE, signature: "" as never } });
  const world = { duty: "open" as string | null, instant, authority: owner.address as string, nonce: NONCE, height: 50n, history: 0, ...over };
  const asked: string[] = [];
  let answer: () => Promise<{ signature: string }> = async () => ({ signature: "sig" });
  const bonded = { program: "x", keeper: "x", payout: "1", venue: "x", ask: (path: string) => (asked.push(path), answer()) } as unknown as Bonded;
  const pass = async (now: number) => {
    await tick(rows, chain(world), venue, now, false, bonded);
    await sleep(5); // the keeper calls run beside the pass
  };
  return { rows, world, asked, pass, instant, row: () => rows.get(ID)!, answers: (f: typeof answer) => (answer = f) };
}

test("K2: the keeper is still asked past the deadline, since it goes by the chain clock", async () => {
  const t = await bondedRow();
  t.answers(async () => { throw new Error("the window has not opened"); });
  await t.pass(t.instant + 300 + 90);
  assert.deepEqual(t.asked, ["/land"]);
  assert.equal(t.row().status, "missed");
  await t.pass(t.instant + 300 + 200); // a missed row whose duty is still open is still followed
  assert.deepEqual(t.asked, ["/land", "/land"]);
});

test("K3: a nonce taken from the user is released at any time, until the duty is finished", async () => {
  const t = await bondedRow({ authority: "11111111111111111111111111111112" });
  for (const now of [t.instant - 30, t.instant + 5000]) await t.pass(now);
  assert.deepEqual(t.asked, ["/release", "/release"]);
  t.world.duty = "released";
  await t.pass(t.instant + 5001);
  assert.equal(t.row().duty!.state, "released");
  await t.pass(t.instant + 5002);
  assert.equal(t.asked.length, 2);
});

test("K4: a spent but open duty is released once the window is over", async () => {
  const t = await bondedRow({ nonce: OTHER });
  await t.pass(t.instant + 100);
  assert.deepEqual(t.asked, []);
  await t.pass(t.instant + 301);
  assert.deepEqual(t.asked, ["/release"]);
});

test("a slow keeper call holds up no pass and is not repeated while it runs", async () => {
  const t = await bondedRow();
  let finish!: (v: { signature: string }) => void;
  t.answers(() => new Promise((r) => (finish = r)));
  await t.pass(t.instant + 1);
  await t.pass(t.instant + 2);
  assert.deepEqual(t.asked, ["/land"]);
  finish({ signature: "late-answer" });
  await sleep(5);
  assert.equal(t.row().status, "sent");
});

test("K1: with no duty on chain the order is dropped only once its opening can no longer land", async () => {
  const t = await bondedRow({ duty: null, height: 100n });
  await t.pass(t.instant - 30);
  assert.equal(t.row().status, "signed");
  t.world.height = 101n;
  await t.pass(t.instant - 20);
  assert.deepEqual([t.row().status, t.row().signed], ["pending", undefined]);
});

test("K1: a lost or slow keeper answer keeps the signed order; only its refusal drops it", async () => {
  for (const [error, kept] of [[new Error("timeout"), true], [Object.assign(new Error("bad gateway"), { status: 502 }), true], [Object.assign(new Error("no"), { status: 409 }), false]] as const) {
    const owner = await generateKeyPairSigner();
    const bonded = { program: "L2TExMFKdjpN9kozasaurPirfHy9P8sbXoAN1qA3S95", keeper: owner.address, payout: "20000000", venue: venue.exchange.programId, ask: async () => { throw error; } };
    const rpc = { getBlockHeight: () => sends(() => 1000n) } as never;
    const server = relay("t".repeat(32), async () => ({ markets: [{ symbol: "SOL", mark_price: 60 }] }), { testVenue: venue, bonded, rpc }).listen(0);
    const instant = Math.floor(Date.now() / 1000) + 600;
    const user = await generateKeyPairSigner();
    const put = server.rows.put(ID, { wallet: user.address, market: "SOL", side: "buy", units: 0.5, limitPrice: 60, notBefore: instant * 1000, notAfter: (instant + 301) * 1000, mode: "bonded", reduceOnly: false }, venue, () => 60);
    const row = server.rows.get(ID)!;
    const nonceAccount = await nonceAddress(user.address, ID);
    const latest = { blockhash: NONCE, lastValidBlockHeight: "0" }; // M2: whatever the page sends
    const sign = async (tx: any) => getBase64EncodedWireTransaction(await partiallySignTransaction([user.keyPair], tx));
    const body = { open: await sign(await openTransaction(row, venue, bonded, nonceAccount, NONCE, latest)), landing: await sign(await landTransaction(row, venue, bonded, nonceAccount, NONCE)), nonceAccount, nonce: NONCE, ...latest };
    const k = new URL(put.link).searchParams.get("k");
    const res = await fetch(`http://127.0.0.1:${(server.address() as { port: number }).port}/signed/${ID}?k=${k}`, { method: "POST", body: JSON.stringify(body) });
    assert.equal(res.status, kept ? 200 : 409, error.message);
    assert.equal(server.rows.get(ID)!.status, kept ? "signed" : "pending", error.message);
    assert.equal(Boolean(server.rows.get(ID)!.signed), kept);
    if (kept) assert.equal(server.rows.get(ID)!.duty!.openUntil, "1160");
    server.close();
  }
});

test("M1: an opening that confirms while the relay is looking is not taken for a closed bond", async () => {
  // the first look finds nothing; the transaction is already in the account's history
  const t = await bondedRow({ duty: null, height: 90n, history: 1 });
  await t.pass(t.instant - 30);
  assert.deepEqual([t.row().status, t.row().duty!.state], ["signed", "open"]);
  // past its expiry, but the second look finds it: followed as open
  t.world.height = 101n;
  let looks = 0;
  Object.defineProperty(t.world, "duty", { get: () => (looks++ ? "open" : null), configurable: true });
  await t.pass(t.instant - 20);
  assert.deepEqual([t.row().status, t.row().duty!.state], ["signed", "open"]);
});

test("a bond seen in history but gone after its expiry is closed; a failed opening is not history", async () => {
  const closed = await bondedRow({ duty: null, height: 101n, history: 1 });
  await closed.pass(closed.instant - 30);
  assert.deepEqual([closed.row().status, closed.row().duty!.state], ["missed", "closed"]);
  const failed = await bondedRow({ duty: null, height: 101n, history: 0 });
  await failed.pass(failed.instant - 30);
  assert.equal(failed.row().status, "pending");
});

test("the deposit is not offered back while an unsent bonded order may still be claimed", async () => {
  const owner = await generateKeyPairSigner();
  const nonceAccount = await nonceAddress(owner.address, ID);
  const dutyAccount = (await generateKeyPairSigner()).address;
  const instant = Math.floor(Date.now() / 1000) + 60;
  const world = { duty: "open" as string | null, instant, authority: owner.address as string, nonce: NONCE, height: 50n, history: 0 };
  const fake = chain(world);
  const rpc = {
    ...fake,
    getAccountInfo: (a: string) => (a === nonceAccount ? sends(() => ({ value: { data: [Buffer.from(getNonceEncoder().encode({ version: NonceVersion.Current, state: NonceState.Initialized, authority: owner.address, blockhash: world.nonce as never, lamportsPerSignature: 5000n })).toString("base64"), "base64"], executable: false, lamports: 1_500_000n, owner: SYSTEM_PROGRAM_ADDRESS, space: BigInt(getNonceSize()), rentEpoch: 0n } })) : fake.getAccountInfo()),
    getBalance: () => sends(() => ({ value: 1_500_000n })),
    getLatestBlockhash: () => sends(() => ({ value: { blockhash: NONCE, lastValidBlockHeight: 9n } })),
  };
  const bonded = { program: (await generateKeyPairSigner()).address, keeper: owner.address, venue: venue.exchange.programId, payout: "1", ask: async () => ({ signature: "s" }) } as unknown as Bonded;
  // the chain's clock has not reached the deadline, though ours has
  const server = relay("t".repeat(32), async () => ({}), { testVenue: venue, rpc: rpc as never, bonded, chainTime: async () => instant }).listen(0);
  server.rows.put(ID, { wallet: owner.address, market: "SOL", side: "buy", units: 0.5, limitPrice: 60, notBefore: instant * 1000, notAfter: (instant + 301) * 1000, mode: "bonded", reduceOnly: false }, venue, () => 60);
  server.rows.save(ID, "pending", { status: "missed", duty: { account: dutyAccount, payout: "1", state: "open" }, signed: { wire: "AA==" as never, nonceAccount, nonce: NONCE, signature: "" as never } });
  const base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  const k = new URL((server.rows.list()[0] as any).link).searchParams.get("k");
  const step = async () => ((await (await fetch(`${base}/sign/${ID}/step?k=${k}`)).json()) as any).step;
  assert.equal(await step(), "done");
  world.nonce = OTHER; // spent for nothing: no claim is possible, so the deposit is the user's to take
  assert.equal(await step(), "reclaim");
  world.nonce = NONCE;
  world.duty = "claimed";
  assert.equal(await step(), "reclaim");
  server.close();
});

test("a missed bonded row with an unsettled bond cannot be saved over", async () => {
  const t = await bondedRow();
  const row = t.row();
  const again = () => t.rows.put(ID, { wallet: row.wallet, market: "SOL", side: "buy", units: 0.5, limitPrice: 60, notBefore: Date.now() + 120_000, notAfter: Date.now() + 600_000, mode: "bonded", reduceOnly: false }, venue, () => 60);
  let from = "signed";
  for (const state of ["open", "spent", "late", "early"]) {
    t.rows.save(ID, from, { status: "missed", duty: { ...row.duty!, state } });
    from = "missed";
    assert.throws(again, /has a bond on chain/, state);
  }
  t.rows.save(ID, "missed", { duty: { ...row.duty!, state: "released" } });
  assert.equal(again().status, "pending");
});
