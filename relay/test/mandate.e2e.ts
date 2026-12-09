// Kill tests for the agent mandate program, on a local validator with the stand-in venue.
// The venue holds no funds, so what is proved here is who may trade what, how much and until when.
import assert from "node:assert/strict";
import { before, test } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";
import {
  AccountRole,
  address,
  appendTransactionMessageInstructions,
  createSolanaRpc,
  createTransactionMessage,
  generateKeyPairSigner,
  getBase64EncodedWireTransaction,
  getSignatureFromTransaction,
  lamports,
  pipe,
  setTransactionMessageFeePayerSigner,
  setTransactionMessageLifetimeUsingBlockhash,
  signTransactionMessageWithSigners,
  type Address,
  type Instruction,
  type KeyPairSigner,
} from "@solana/kit";
import { SYSTEM_PROGRAM_ADDRESS } from "@solana-program/system";
import { createInstruction, executeInstruction, mandateAddress, packet, PLACE, Refused, u64 } from "./mandate-ix.ts";
import { createMarketInstructions, MARKET_SIZE, setPriceInstruction, testVenue } from "../src/testvenue.ts";
import { relay } from "../src/server.ts";

const rpc = createSolanaRpc(process.env.RPC_URL!);
const VENUE = address(process.env.VENUE_ID!);
const PROGRAM = address(process.env.MANDATE_ID!);

let owner: KeyPairSigner; // owns the mandates and is the venue market's authority
let agent: KeyPairSigner;
let market: KeyPairSigner;
let other: KeyPairSigner; // a market the mandates do not list
let account: KeyPairSigner; // stands for the owner's venue trader account
let ids = 0;

async function until<T>(what: string, probe: () => Promise<T | undefined | null | false>): Promise<T> {
  for (let i = 0; i < 300; i++) {
    const got = await probe().catch(() => undefined);
    if (got) return got;
    await sleep(200);
  }
  throw new Error(`timed out waiting for ${what}`);
}

async function send(instructions: Instruction[], payer: KeyPairSigner = agent) {
  const { value } = await rpc.getLatestBlockhash({ commitment: "confirmed" }).send();
  const tx = await signTransactionMessageWithSigners(
    pipe(
      createTransactionMessage({ version: 0 }),
      (m) => setTransactionMessageFeePayerSigner(payer, m),
      (m) => setTransactionMessageLifetimeUsingBlockhash(value, m),
      (m) => appendTransactionMessageInstructions(instructions, m),
    ),
  );
  const sig = getSignatureFromTransaction(tx);
  await rpc.sendTransaction(getBase64EncodedWireTransaction(tx), { encoding: "base64", preflightCommitment: "confirmed" }).send();
  const status = await until("confirmation", async () => {
    const [s] = (await rpc.getSignatureStatuses([sig]).send()).value;
    return s && s.confirmationStatus !== "processed" ? s : null;
  });
  assert.equal(status.err, null);
}

const text = (e: any) => `${e.message} ${e.cause?.message} ${JSON.stringify(e.context, (_, v) => (typeof v === "bigint" ? String(v) : v))}`;
// the program's own refusal, by its code
const refused = (p: Promise<unknown>, code: number) => assert.rejects(p, (e: any) => new RegExp(`custom program error: 0x${code.toString(16)}\\b|"code":${code}\\b`).test(text(e)));

const chainTime = async () => Number(await rpc.getBlockTime(await rpc.getSlot({ commitment: "confirmed" }).send()).send());

type Made = { id?: number; order?: bigint | number; day?: bigint | number; total?: bigint | number; expires?: number; sides?: number; reduce?: number; markets?: Address[]; agent?: Address; band?: [bigint | number, bigint | number]; bps?: number; feed?: Address; scale?: bigint | number };
const where = { program: PROGRAM, venue: VENUE };
async function create(t: Made = {}, signer: KeyPairSigner = owner) {
  const id = t.id ?? ++ids;
  const forAgent = t.agent ?? agent.address;
  await send([await createInstruction(where, signer, { ...t, id, agent: forAgent, trader: account.address, expires: t.expires ?? (await chainTime()) + 3600, markets: t.markets ?? [market.address] })], signer);
  return mandateAddress(where, signer.address, forAgent, id);
}
const execute = (mandate: Address, o: Parameters<typeof executeInstruction>[4]) => executeInstruction(where, agent, mandate, market.address, account.address, o);

async function read(mandate: Address) {
  const info = await rpc.getAccountInfo(mandate, { encoding: "base64", commitment: "confirmed" }).send();
  if (!info.value) return null;
  const d = Buffer.from(info.value.data[0], "base64");
  return { live: d[0], spentDay: d.readBigUInt64LE(137), spentTotal: d.readBigUInt64LE(145), revoked: d[161], lamports: info.value.lamports, owner: info.value.owner };
}

const price = (ticks: number) => send([setPriceInstruction(VENUE, owner, market.address, BigInt(ticks))], owner);
const spent = async (m: Address) => (({ spentDay, spentTotal }) => [spentDay, spentTotal])((await read(m))!);
const revoke = (m: Address, who: KeyPairSigner = owner) => send([{ programAddress: PROGRAM, accounts: [{ address: who.address, role: AccountRole.READONLY_SIGNER, signer: who }, { address: m, role: AccountRole.WRITABLE }], data: Buffer.from([2]) }], who);
const close = (m: Address, who: KeyPairSigner = owner) => send([{ programAddress: PROGRAM, accounts: [{ address: who.address, role: AccountRole.WRITABLE_SIGNER, signer: who }, { address: m, role: AccountRole.WRITABLE }], data: Buffer.from([3]) }], who);

before(async () => {
  await until("validator", () => rpc.getHealth().send());
  await until("first slots", async () => (await rpc.getSlot({ commitment: "confirmed" }).send()) > 1n);
  [owner, agent, market, other, account] = await Promise.all([generateKeyPairSigner(), generateKeyPairSigner(), generateKeyPairSigner(), generateKeyPairSigner(), generateKeyPairSigner()]);
  for (const k of [owner, agent]) {
    const sig = await rpc.requestAirdrop(k.address, lamports(2_000_000_000n), { commitment: "confirmed" }).send();
    await until("airdrop", async () => (await rpc.getSignatureStatuses([sig]).send()).value[0]?.confirmationStatus === "finalized" || (await rpc.getBalance(k.address, { commitment: "confirmed" }).send()).value > 0n);
  }
  const rent = await rpc.getMinimumBalanceForRentExemption(MARKET_SIZE).send();
  await send(createMarketInstructions(VENUE, owner, market, rent, 100n), owner);
  await send(createMarketInstructions(VENUE, owner, other, rent, 100n), owner);
});

test("inside its terms the agent trades, and the counters follow the fill", async () => {
  const m = await create();
  await send([execute(m, { lots: 10 })]); // 10 lots at 100 ticks
  assert.deepEqual(await spent(m), [1000n, 1000n]);
  await price(50); // a better fill is counted at what was filled
  await send([execute(m, { lots: 10 })]);
  assert.deepEqual(await spent(m), [1500n, 1500n]);
  await price(100);
  await send([execute(m, { lots: 10, sell: true })]); // sells count too
  assert.deepEqual(await spent(m), [2500n, 2500n]);
});

test("over the per-order, per-day or total cap fails the whole transaction", async () => {
  const m = await create();
  await refused(send([execute(m, { lots: 20 })]), Refused.OverOrder); // 2000 > 1500
  assert.deepEqual(await spent(m), [0n, 0n]);
  await send([execute(m, { lots: 10 })]);
  await send([execute(m, { lots: 14 })]); // 2400 so far
  await refused(send([execute(m, { lots: 2 })]), Refused.OverDay); // 2600 > 2500
  assert.deepEqual(await spent(m), [2400n, 2400n]);
  const t = await create({ order: 1500, day: 2500, total: 2500 }) // equal, so the total is the one that stops it; a day rolling over is not testable here;
  await send([execute(t, { lots: 10 })]);
  await send([execute(t, { lots: 10 })]);
  await refused(send([execute(t, { lots: 10 })]), Refused.OverTotal);
  assert.deepEqual(await spent(t), [2000n, 2000n]);
});

test("a market or side that is not listed is refused", async () => {
  const m = await create({ sides: 1 });
  await refused(send([execute(m, { lots: 1, market: other.address })]), Refused.Market);
  await refused(send([execute(m, { lots: 1, sell: true })]), Refused.Side);
  await send([execute(m, { lots: 1 })]);
});

test("after expiry and after revoke nothing trades, and only the owner revokes", async () => {
  const soon = await create({ expires: (await chainTime()) + 6 });
  await send([execute(soon, { lots: 1 })]);
  await until("the chain clock to pass the expiry", async () => (await chainTime()) >= (await readExpiry(soon)));
  await refused(send([execute(soon, { lots: 1 })]), Refused.Expired);
  const m = await create();
  await assert.rejects(revoke(m, agent)); // the agent is not the owner
  await refused(revoke(m, agent), Refused.Signer);
  await send([execute(m, { lots: 1 })]);
  await revoke(m);
  await refused(send([execute(m, { lots: 1 })]), Refused.Revoked);
});

async function readExpiry(m: Address) {
  const info = await rpc.getAccountInfo(m, { encoding: "base64", commitment: "confirmed" }).send();
  return Number(Buffer.from(info.value!.data[0], "base64").readBigInt64LE(153));
}

test("only the named agent signs, only a market order goes to the pinned venue, only as the mandate", async () => {
  const m = await create();
  const stranger = await generateKeyPairSigner();
  await refused(send([execute(m, { lots: 1, signer: stranger })], owner), Refused.Signer);
  await refused(send([execute(m, { lots: 1, venue: SYSTEM_PROGRAM_ADDRESS })]), Refused.NotTheVenue);
  await refused(send([execute(m, { lots: 1, trader: agent.address })]), Refused.NotThisMandate);
  // any other venue instruction: here the one that sets a price
  await refused(send([execute(m, { lots: 1, data: Buffer.concat([Buffer.from("setprice"), u64(1)]) })]), Refused.NotAnOrder);
  // a market order's other kinds
  await refused(send([execute(m, { lots: 1, data: Buffer.concat([PLACE, Buffer.from([1, 0, 1]), u64(1), u64(1), Buffer.from([0]), u64(0)]) })]), Refused.NotAnOrder);
  assert.deepEqual(await spent(m), [0n, 0n]);
});

test("another account in the mandate's place, and another owner's mandate, are refused", async () => {
  const mine = await create();
  const theirs = await generateKeyPairSigner();
  await refused(send([execute(agent.address, { lots: 1 })]), Refused.NotThisMandate);
  await refused(send([execute(owner.address, { lots: 1 })]), Refused.NotThisMandate);
  // a mandate made by someone else for the same agent is theirs, and this owner's key cannot touch it
  await rpc.requestAirdrop(theirs.address, lamports(1_000_000_000n), { commitment: "confirmed" }).send();
  await until("airdrop", async () => (await rpc.getBalance(theirs.address, { commitment: "confirmed" }).send()).value > 0n);
  const foreign = await create({}, theirs);
  await refused(revoke(foreign, owner), Refused.Signer);
  await refused(close(foreign, owner), Refused.Signer);
  await send([execute(mine, { lots: 1 })]);
});

test("close is the owner's alone, returns the rent, and the same mandate can be made again", async () => {
  const m = await create({ id: 500 });
  const before = (await read(m))!;
  await refused(close(m, agent), Refused.Signer);
  assert.equal((await read(m))!.lamports, before.lamports);
  const owned = (await rpc.getBalance(owner.address, { commitment: "confirmed" }).send()).value;
  await revoke(m);
  await close(m);
  assert.equal(await read(m), null);
  assert((await rpc.getBalance(owner.address, { commitment: "confirmed" }).send()).value > owned); // the rent came back, less one fee
  await refused(send([execute(m, { lots: 1 })]), Refused.NotThisMandate);
  await create({ id: 500 }); // nothing is left behind that blocks it
});

test("the agent trades only for the owner's account named in the mandate", async () => {
  const m = await create();
  await send([execute(m, { lots: 1 })]);
  await refused(send([execute(m, { lots: 1, traderAccount: other.address })]), Refused.WrongAccount);
  assert.deepEqual(await spent(m), [100n, 100n]);
});

test("reduce-only: the order must carry the venue's flag, in the one packet shape where it can be read", async () => {
  const m = await create({ reduce: 1 });
  await send([execute(m, { lots: 1, data: packet(1, 0x80) })]);
  await refused(send([execute(m, { lots: 1, data: packet(1, 0) })]), Refused.NotAnOrder);
  await refused(send([execute(m, { lots: 1, data: packet(1, 0x7f) })]), Refused.NotAnOrder); // other flags are not it
  const shifted = Buffer.concat([packet(1, 0x80)]);
  shifted[27] = 1; // a quote size moves everything after it
  await refused(send([execute(m, { lots: 1, data: shifted })]), Refused.NotAnOrder);
  await refused(send([execute(m, { lots: 1, data: packet(1, 0x80).subarray(0, 36) })]), Refused.NotAnOrder);
  const free = await create();
  await send([execute(free, { lots: 1, data: packet(1, 0) })]); // not asked for, not required
});

test("nothing rides along in the order: no self-trade cut, no cancel-existing, no stop bits, and a zero fill is not an order", async () => {
  const m = await create();
  const with_ = (at: number, value: number) => {
    const data = Buffer.from(packet(1, 0));
    data[at] = value;
    return execute(m, { lots: 1, data });
  };
  for (const [at, value] of [[44, 1], [44, 2], [64, 1], [63, 0x10], [63, 0x20], [63, 0x40], [45, 1], [62, 1]]) await refused(send([with_(at, value)]), Refused.NotAnOrder);
  await send([execute(m, { lots: 1 })]);
  await price(0); // a venue price of nothing: the order succeeds and fills nothing
  await refused(send([execute(m, { lots: 1 })]), Refused.NoFill);
  await price(100);
  assert.deepEqual(await spent(m), [100n, 100n]);
});

test("the average fill price must sit inside the owner's band, for buys and sells", async () => {
  const m = await create({ band: [90, 110], order: 100_000, day: 100_000, total: 100_000 });
  await price(100);
  await send([execute(m, { lots: 10 })]);
  await send([execute(m, { lots: 10, sell: true })]);
  for (const ticks of [1, 89, 111, 150]) {
    await price(ticks); // a big size for almost no quote is the attack this stops
    await refused(send([execute(m, { lots: 1000 })]), Refused.Price);
    await refused(send([execute(m, { lots: 1000, sell: true })]), Refused.Price);
  }
  await price(100);
  assert.deepEqual(await spent(m), [2000n, 2000n]);
  await refused(create({ band: [0, 10] }), Refused.Terms);
  await refused(create({ band: [20, 10] }), Refused.Terms);
});

test("a venue that answers nothing is not a fill, even after an earlier fill left an answer", async () => {
  const m = await create();
  await refused(send([execute(m, { lots: 1, data: packet(1, 0, false, true) })]), Refused.NoFill);
  // the same transaction, with a genuine fill before it: that answer must not be read for this order
  await refused(send([execute(m, { lots: 1 }), execute(m, { lots: 1, data: packet(1, 0, false, true) })]), Refused.NoFill);
  assert.deepEqual(await spent(m), [0n, 0n]);
});

test("terms that make no sense are not created", async () => {
  await refused(create({ order: 3000, day: 2500 }), Refused.Terms);
  await refused(create({ day: 5000, total: 4000 }), Refused.Terms);
  await refused(create({ expires: (await chainTime()) - 1 }), Refused.Terms);
  await refused(create({ sides: 0 }), Refused.Terms);
  await refused(create({ sides: 4 }), Refused.Terms);
  await refused(create({ markets: [] }), Refused.Terms);
  await refused(create({ markets: Array(9).fill(market.address) }), Refused.Terms);
  await refused(create({ order: 0 }), Refused.Terms);
  const m = await create({ id: 77 });
  await assert.rejects(create({ id: 77 }), (e: any) => /already in use|already initialized|custom program error: 0x3\b/i.test(text(e))); // the same mandate twice
  assert.equal((await read(m))!.live, 1);
});

test("a counter that would overflow fails, it does not wrap", async () => {
  const max = 2n ** 64n - 1n;
  const m = await create({ order: max, day: max, total: max });
  await price(2);
  await send([execute(m, { lots: 2 ** 62 })]); // 2^63 filled
  await assert.rejects(send([execute(m, { lots: 2 ** 62 })]), (e: any) => /rithmetic|overflow/i.test(text(e))); // 2^64 would wrap
  assert.deepEqual(await spent(m), [2n ** 63n, 2n ** 63n]);
});

test("random orders never take the counters past the caps, and every count matches the fills", async () => {
  const caps = { order: 3000, day: 7000, total: 12000 };
  const m = await create(caps);
  let day = 0;
  let total = 0;
  let current = 100;
  await price(100); // an earlier test may have left another price
  for (let i = 0; i < 40; i++) {
    const ticks = [50, 100, 150][Math.floor(Math.random() * 3)];
    if (ticks !== current) await price((current = ticks));
    const lots = 1 + Math.floor(Math.random() * 80);
    const value = lots * ticks;
    const allowed = value <= caps.order && day + value <= caps.day && total + value <= caps.total;
    const attempt = send([execute(m, { lots, sell: Math.random() < 0.5 })]);
    if (allowed) {
      await attempt;
      day += value;
      total += value;
    } else await assert.rejects(attempt, (e: any) => /custom program error: 0x(a|b|c)\b/.test(text(e)));
    assert.deepEqual(await spent(m), [BigInt(day), BigInt(total)]);
    assert(day <= caps.day && total <= caps.total);
  }
});

test("the relay finds what the agent did on chain and records it as filled rows with surface agent, reading only", async () => {
  const venue = await testVenue(VENUE, [{ symbol: "SOL", marketPubkey: market.address, tickSize: 10, baseLotsDecimals: 2 }]);
  const token = "t".repeat(32);
  const server = relay(token, async () => ({ markets: [] }), { testVenue: venue, rpc: rpc as never, mandateProgram: PROGRAM, db: ":memory:", linkSecret: "l".repeat(32) }).listen(0);
  const base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  const call = async (method: string, path: string) => {
    const res = await fetch(base + path, { method, headers: { authorization: `Bearer ${token}` } });
    return { status: res.status, body: (await res.json()) as any };
  };
  try {
    await price(100);
    const m = await create();
    const added = await call("PUT", `/v1/mandates/${m}`);
    assert.equal(added.status, 200, JSON.stringify(added.body));
    assert.equal((await call("PUT", `/v1/mandates/${market.address}`)).status, 404); // not a mandate
    await send([execute(m, { lots: 10 })]);
    await send([execute(m, { lots: 4, sell: true })]);
    await refused(send([execute(m, { lots: 30 })]), Refused.OverOrder); // refused: never lands, never recorded
    assert.equal(await server.mandates!.scan(), 2);
    assert.equal(await server.mandates!.scan(), 0); // nothing twice
    await send([execute(m, { lots: 2 })]);
    assert.equal(await server.mandates!.scan(), 1);
    // two orders in one transaction, behind a memo that prints a made-up fill line: both are read, the memo's line is not
    const memo = { programAddress: address("MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr"), accounts: [], data: Buffer.from(`caltab-mandate agent=${agent.address} mandate=${m} value=999999999 base=1`) } as Instruction;
    await send([memo, execute(m, { lots: 1 }), execute(m, { lots: 1, sell: true })]);
    assert.equal(await server.mandates!.scan(), 2);
    const rows = (await call("GET", "/v1/rows")).body.rows.filter((r: any) => r.surface === "agent");
    assert.deepEqual(rows.map((r: any) => [r.market, r.side, r.units, r.status]).sort(), [["SOL", "buy", 0.01, "filled"], ["SOL", "buy", 0.02, "filled"], ["SOL", "buy", 0.1, "filled"], ["SOL", "sell", 0.01, "filled"], ["SOL", "sell", 0.04, "filled"]]);
    const receipts = (await call("GET", "/v1/receipts")).body.receipts.filter((r: any) => r.surface === "agent");
    assert.equal(receipts.length, 5);
    assert.ok(receipts.every((r: any) => r.fill.price === 0.01 && r.fill.signature));
    const audit = (await call("GET", `/v1/rows/${receipts[0].id}/audit`)).body;
    assert.equal(audit.matches, true);
    assert.equal((await call("GET", "/v1/mandates")).body.mandates[0].mandate.spentTotal, "1800");
    assert.equal((await call("DELETE", `/v1/mandates/${m}`)).status, 200);
  } finally {
    server.close();
  }
});
