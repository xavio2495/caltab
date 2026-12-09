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
  getAddressEncoder,
  getBase64EncodedWireTransaction,
  getProgramDerivedAddress,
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
import { createMarketInstructions, MARKET_SIZE, setPriceInstruction } from "../src/testvenue.ts";

const rpc = createSolanaRpc(process.env.RPC_URL!);
const VENUE = address(process.env.VENUE_ID!);
const PROGRAM = address(process.env.MANDATE_ID!);
const PLACE = Buffer.from([0x5a, 0x76, 0xc0, 0xfc, 0xc0, 0x63, 0x27, 0x91]);
const enc = getAddressEncoder();
const Refused = { Terms: 1, Signer: 2, NotThisMandate: 3, Expired: 4, Revoked: 5, Market: 6, Side: 7, NotAnOrder: 8, NoFill: 9, OverOrder: 10, OverDay: 11, OverTotal: 12, NotTheVenue: 13 };

let owner: KeyPairSigner; // owns the mandates and is the venue market's authority
let agent: KeyPairSigner;
let market: KeyPairSigner;
let other: KeyPairSigner; // a market the mandates do not list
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
const u64 = (n: bigint | number) => Buffer.from(new BigUint64Array([BigInt(n)]).buffer);

type Terms = { id?: number; order?: bigint | number; day?: bigint | number; total?: bigint | number; expires?: number; sides?: number; markets?: Address[]; agent?: Address };
async function mandateAddress(who: Address, id: number, forAgent = agent.address) {
  return (await getProgramDerivedAddress({ programAddress: PROGRAM, seeds: ["mandate", enc.encode(who), enc.encode(forAgent), u64(id)] }))[0];
}
async function create(t: Terms = {}, signer: KeyPairSigner = owner) {
  const id = t.id ?? ++ids;
  const mandate = await mandateAddress(signer.address, id, t.agent);
  const markets = t.markets ?? [market.address];
  const data = Buffer.concat([
    Buffer.from([0]), u64(id), Buffer.from(enc.encode(t.agent ?? agent.address)), Buffer.from(enc.encode(VENUE)),
    u64(t.order ?? 1500), u64(t.day ?? 2500), u64(t.total ?? 3500), Buffer.from(new BigInt64Array([BigInt(t.expires ?? (await chainTime()) + 3600)]).buffer),
    Buffer.from([t.sides ?? 3]), ...markets.map((m) => Buffer.from(enc.encode(m))),
  ]);
  await send([{ programAddress: PROGRAM, accounts: [{ address: signer.address, role: AccountRole.WRITABLE_SIGNER, signer }, { address: mandate, role: AccountRole.WRITABLE }, { address: SYSTEM_PROGRAM_ADDRESS, role: AccountRole.READONLY }], data }], signer);
  return mandate;
}

// A market order of `lots` at the venue's posted price; `sell` picks the side.
function execute(mandate: Address, o: { lots: number; sell?: boolean; market?: Address; signer?: KeyPairSigner; venue?: Address; trader?: Address; data?: Buffer }): Instruction {
  const signer = o.signer ?? agent;
  const data = o.data ?? Buffer.concat([PLACE, Buffer.from([2, o.sell ? 1 : 0, 1]), u64(o.sell ? 1 : 1_000_000), u64(o.lots), Buffer.from([0]), u64(0)]);
  const dummy = (i: number) => ({ address: address(["11111111111111111111111111111111", "SysvarC1ock11111111111111111111111111111111", "SysvarRent111111111111111111111111111111111", "", "Sysvar1nstructions1111111111111111111111111", "SysvarRecentB1ockHashes11111111111111111111", "SysvarS1otHashes111111111111111111111111111", "Stake11111111111111111111111111111111111111", "", "Vote111111111111111111111111111111111111111"][i] || mandate), role: AccountRole.READONLY });
  const order = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((i) =>
    i === 3 ? { address: o.trader ?? mandate, role: AccountRole.WRITABLE } : i === 8 ? { address: o.market ?? market.address, role: AccountRole.WRITABLE } : dummy(i),
  );
  return {
    programAddress: PROGRAM,
    accounts: [{ address: signer.address, role: AccountRole.READONLY_SIGNER, signer }, { address: mandate, role: AccountRole.WRITABLE }, { address: o.venue ?? VENUE, role: AccountRole.READONLY }, ...order],
    data: Buffer.concat([Buffer.from([1]), data]),
  } as Instruction;
}

async function read(mandate: Address) {
  const info = await rpc.getAccountInfo(mandate, { encoding: "base64", commitment: "confirmed" }).send();
  if (!info.value) return null;
  const d = Buffer.from(info.value.data[0], "base64");
  return { live: d[0], spentDay: d.readBigUInt64LE(137), spentTotal: d.readBigUInt64LE(145), revoked: d[161], lamports: info.value.lamports, owner: info.value.owner };
}

const price = (ticks: number) => send([setPriceInstruction(VENUE, owner, market.address, BigInt(ticks))], owner);
const spent = async (m: Address) => (({ spentDay, spentTotal }) => [spentDay, spentTotal])((await read(m))!);
const revoke = (m: Address, who: KeyPairSigner = owner) => send([{ programAddress: PROGRAM, accounts: [{ address: who.address, role: AccountRole.READONLY_SIGNER, signer: who }, { address: m, role: AccountRole.WRITABLE }], data: Buffer.from([2]) }], who);
const withdraw = (m: Address, who: KeyPairSigner = owner) => send([{ programAddress: PROGRAM, accounts: [{ address: who.address, role: AccountRole.WRITABLE_SIGNER, signer: who }, { address: m, role: AccountRole.WRITABLE }], data: Buffer.from([3]) }], who);

before(async () => {
  await until("validator", () => rpc.getHealth().send());
  await until("first slots", async () => (await rpc.getSlot({ commitment: "confirmed" }).send()) > 1n);
  [owner, agent, market, other] = await Promise.all([generateKeyPairSigner(), generateKeyPairSigner(), generateKeyPairSigner(), generateKeyPairSigner()]);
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
  await refused(withdraw(foreign, owner), Refused.Signer);
  await send([execute(mine, { lots: 1 })]);
});

test("withdraw is the owner's alone and ends the mandate", async () => {
  const m = await create();
  const before = (await read(m))!;
  await refused(withdraw(m, agent), Refused.Signer);
  assert.equal((await read(m))!.lamports, before.lamports);
  const owned = (await rpc.getBalance(owner.address, { commitment: "confirmed" }).send()).value;
  await withdraw(m);
  assert.equal(await read(m), null);
  assert((await rpc.getBalance(owner.address, { commitment: "confirmed" }).send()).value > owned); // the rent came back, less one fee
  await assert.rejects(send([execute(m, { lots: 1 })]));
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
  await assert.rejects(create({ id: 77 })); // the same mandate twice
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
    } else await assert.rejects(attempt);
    assert.deepEqual(await spent(m), [BigInt(day), BigInt(total)]);
    assert(day <= caps.day && total <= caps.total);
  }
});
