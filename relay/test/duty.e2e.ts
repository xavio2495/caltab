import assert from "node:assert/strict";
import { test } from "node:test";
import { buildMarketOrderPacketFromMarketParams, buildPlaceMarketOrderIx, resolvePhoenixInstructionAddresses, Side } from "@ellipsis-labs/rise";
import { SdkLocalnetContext } from "@ellipsis-labs/rise/litesvm";
import {
  address, appendTransactionMessageInstructions, compileTransaction, createTransactionMessage, generateKeyPairSigner, partiallySignTransaction,
  setTransactionMessageFeePayerSigner, setTransactionMessageLifetimeUsingBlockhash, setTransactionMessageLifetimeUsingDurableNonce, type Address, type Instruction,
} from "@solana/kit";
import { getAdvanceNonceAccountInstruction, getAuthorizeNonceAccountInstruction, getCreateAccountInstruction, getInitializeNonceAccountInstruction, getNonceDecoder, getTransferSolInstruction, getWithdrawNonceAccountInstruction, SYSTEM_PROGRAM_ADDRESS } from "@solana-program/system";
import * as duty from "../src/duty.ts";

const so = (n: string) => `${process.env.PROGRAMS}/${n}.so`;
const P = 5_000_000n; // payout
const F = 50_000n; // fee

async function world() {
  const program = (await generateKeyPairSigner()).address;
  const context = await SdkLocalnetContext.builder({ phoenixEternal: so("eternal"), ember: so("ember"), hawkeye: so("hawkeye"), flight: so("flight") })
    .extraProgram({ programId: program, path: process.env.DUTY! })
    .build();
  const vm = context.vm as any;
  const meta = await context.metadata();
  const keys = meta.keys as any;
  const sol = meta.markets.get("SOL")!;
  const taker = context.getActor("taker0");
  const user = context.getSigner(taker.seed) as any;
  await context.addSigner("keeper", 10_000_000_000n);
  const keeper = context.getSigner("keeper") as any;
  await context.addSigner("stranger", 10_000_000_000n);
  const stranger = context.getSigner("stranger") as any;

  const sign = async (feePayer: any, instructions: Instruction[], signers: any[], nonce?: { account: Address; value: string }) => {
    let m: any = setTransactionMessageFeePayerSigner(feePayer, createTransactionMessage({ version: 0 }));
    m = nonce
      ? setTransactionMessageLifetimeUsingDurableNonce({ nonce: nonce.value as never, nonceAccountAddress: nonce.account, nonceAuthorityAddress: user.address }, m)
      : setTransactionMessageLifetimeUsingBlockhash({ blockhash: vm.latestBlockhash(), lastValidBlockHeight: 1_000_000n }, m);
    return partiallySignTransaction(signers.map((s) => s.keyPair), compileTransaction(appendTransactionMessageInstructions(instructions, m) as any));
  };
  const submit = (tx: any) => {
    const result = vm.sendTransaction(tx);
    const failed = typeof result.err === "function";
    return { ok: !failed, why: failed ? `${result.err()} ${result.meta().logs().slice(-3).join(" / ")}` : "" };
  };
  const send = async (instructions: Instruction[], signers: any[] = [keeper]) => {
    vm.expireBlockhash();
    return submit(await sign(signers[0], instructions, signers));
  };
  const ok = async (instructions: Instruction[], signers?: any[]) => {
    const r = await send(instructions, signers);
    assert.ok(r.ok, r.why);
  };
  const no = async (instructions: Instruction[], signers?: any[], why = /./) => {
    const r = await send(instructions, signers);
    assert.ok(!r.ok, "must be refused");
    assert.match(r.why, why);
  };
  const lamports = (a: Address): bigint => BigInt(vm.getBalance(a) ?? 0n);
  const now = (): bigint => vm.getClock().unixTimestamp;
  const at = (t: bigint) => {
    const clock = vm.getClock();
    clock.unixTimestamp = t;
    vm.setClock(clock);
  };

  const order = (units: string, limit = "151", extra: object = {}) =>
    buildPlaceMarketOrderIx({
      ...resolvePhoenixInstructionAddresses(), programAddress: keys.programId, globalConfiguration: keys.globalConfig,
      trader: user.address, traderAccount: taker.traderAccount, perpAssetMap: keys.perpAssetMap, orderbook: sol.marketPubkey, splineCollection: sol.splinePubkey,
      activeTraderBuffer: keys.activeTraderBuffer, globalTraderIndex: keys.globalTraderIndex,
      orderPacket: buildMarketOrderPacketFromMarketParams({ side: Side.Bid, baseUnits: units, priceLimitUsd: limit, minBaseUnitsToFill: 0, minQuoteLotsToFill: 0n as never, ...extra }, { tickSize: Number(sol.tickSize), baseLotsDecimals: sol.baseLotDecimals }),
    } as never) as unknown as Instruction;

  const venueProgram = keys.programId as Address;
  const pool = await duty.poolAddress(program, keeper.address, venueProgram);
  await ok([duty.initPool(program, keeper, pool, venueProgram, { maxPayout: P, fee: F, maxReserved: 20n * P }), getTransferSolInstruction({ source: keeper, destination: pool, amount: (10n * P) as never })]);
  const rent = BigInt(vm.minimumBalanceForRentExemption(96n));
  const reserved = () => duty.readPool(vm.getAccount(pool).data).reserved;
  // the pool always holds every reservation
  const covered = () => assert.ok(reserved() <= lamports(pool) - rent, "reserved more than the pool holds");

  // one bonded order: nonce account, duty, and the pre-signed transaction the keeper holds
  async function bond(o: Instruction = order("1"), { instant = now() + 100n, sla = 60n, payout = P } = {}) {
    const nonceAccount = await generateKeyPairSigner();
    await ok(
      [
        getCreateAccountInstruction({ payer: user, newAccount: nonceAccount, lamports: BigInt(vm.minimumBalanceForRentExemption(80n)) as never, space: 80n, programAddress: SYSTEM_PROGRAM_ADDRESS }),
        getInitializeNonceAccountInstruction({ nonceAccount: nonceAccount.address, nonceAuthority: user.address }),
      ],
      [user, nonceAccount],
    );
    vm.expireBlockhash();
    const value = () => getNonceDecoder().decode(vm.getAccount(nonceAccount.address).data).blockhash as string;
    const nonce = value();
    const account = await duty.dutyAddress(program, nonceAccount.address, nonce);
    const opening = duty.openDuty(program, { user, keeper, pool, duty: account, nonceAccount: nonceAccount.address, instant, sla, payout, hash: await duty.orderHash(o) });
    await ok([opening], [user, keeper]);
    const landing = await sign(keeper, [duty.land(program, { keeper, user, pool, duty: account, order: o })], [keeper, user], { account: nonceAccount.address, value: nonce });
    const state = () => duty.readDuty(vm.getAccount(account).data);
    const claim = () => duty.claim(program, account, pool, user.address, nonceAccount.address);
    return { nonceAccount: nonceAccount.address, nonce, value, account, landing, state, claim, instant, sla, o, opening };
  }

  const position = async () => (await context.position(taker, "SOL")).baseLots;
  return { program, context, vm, user, keeper, stranger, pool, order, bond, ok, no, send, sign, submit, lamports, now, at, reserved, covered, position };
}

test("landed in time: it trades, records the fill, frees the bond and owes nothing", async () => {
  const w = await world();
  const b = await w.bond();
  const before = await w.position();
  w.at(b.instant + 1n);
  const r = w.submit(b.landing);
  assert.ok(r.ok, r.why);
  assert.deepEqual([b.state().state, b.state().baseLots], ["landed", 100n]);
  assert.ok(b.state().quoteLots > 0n);
  assert.equal((await w.position()) - before, 100n);
  assert.equal(w.reserved(), 0n);
  w.at(b.instant + 500n);
  await w.no([b.claim()], undefined, /0x6/);
  w.covered();
});

test("late or early: nothing trades, the send still succeeds, and the user is paid once", async () => {
  const w = await world();
  for (const [name, when] of [["late", (b: any) => b.instant + b.sla + 1n], ["early", (b: any) => b.instant - 5n]] as const) {
    const b = await w.bond();
    const before = await w.position();
    w.at(when(b));
    const r = w.submit(b.landing);
    assert.ok(r.ok, r.why);
    assert.equal(b.state().state, name);
    assert.equal(await w.position(), before);
    assert.notEqual(b.value(), b.nonce);
    const had = w.lamports(w.user.address);
    await w.ok([b.claim()], [w.stranger]); // anyone may send it
    assert.equal(w.lamports(w.user.address) - had, P);
    assert.equal(b.state().state, "claimed");
    await w.no([b.claim()], [w.stranger]);
    w.covered();
  }
});

test("never sent: payable only after the window, only to the user", async () => {
  const w = await world();
  const b = await w.bond();
  w.at(b.instant + 1n);
  await w.no([b.claim()], undefined, /0x6/);
  w.at(b.instant + b.sla + 1n);
  await w.no([duty.claim(w.program, b.account, w.pool, w.stranger.address, b.nonceAccount)], [w.stranger]);
  await w.no([duty.release(w.program, b.account, w.pool, b.nonceAccount)], undefined, /0x7/); // an honest duty cannot be dropped
  const had = w.lamports(w.user.address);
  await w.ok([b.claim()], [w.stranger]);
  assert.equal(w.lamports(w.user.address) - had, P);
  w.covered();
});

test("the venue refusing the order is the gap no bond covers: nonce spent, nothing recorded, no payout", async () => {
  const w = await world();
  const b = await w.bond(w.order("100000")); // far past the account's margin
  const before = await w.position();
  w.at(b.instant + 1n);
  const r = w.submit(b.landing);
  assert.ok(!r.ok, "the venue should refuse");
  assert.equal(b.state().state, "open");
  assert.equal(await w.position(), before);
  assert.notEqual(b.value(), b.nonce); // a failed durable transaction still spends the nonce
  w.at(b.instant + b.sla + 1n);
  await w.no([b.claim()], undefined, /0x6/);
  await w.ok([duty.release(w.program, b.account, w.pool, b.nonceAccount)], [w.stranger]);
  assert.deepEqual([b.state().state, w.reserved()], ["released", 0n]);
  w.covered();
});

test("cancel and a withdrawn nonce account end a duty without payout", async () => {
  const w = await world();
  const b = await w.bond();
  await w.no([duty.cancel(w.program, b.account, w.pool, b.nonceAccount, w.user)], [w.user], /0x7/); // the order is still alive
  await w.ok([getAdvanceNonceAccountInstruction({ nonceAccount: b.nonceAccount, nonceAuthority: w.user }), duty.cancel(w.program, b.account, w.pool, b.nonceAccount, w.user)], [w.user]);
  assert.equal(b.state().state, "cancelled");
  w.at(b.instant + b.sla + 1n);
  await w.no([b.claim()]);
  const had = w.lamports(w.user.address);
  await w.ok([duty.closeDuty(w.program, b.account, w.user.address)], [w.stranger]);
  assert.ok(w.lamports(w.user.address) > had);

  const c = await w.bond(w.order("1"), { instant: w.now() + 100n });
  w.vm.expireBlockhash();
  await w.ok([getWithdrawNonceAccountInstruction({ nonceAccount: c.nonceAccount, recipientAccount: w.user.address, nonceAuthority: w.user, withdrawAmount: w.lamports(c.nonceAccount) as never })], [w.user]);
  await w.ok([duty.release(w.program, c.account, w.pool, c.nonceAccount)], [w.stranger]); // at once: the user took it away
  assert.deepEqual([c.state().state, w.reserved()], ["released", 0n]);
  w.covered();
});

test("an emptied wallet cannot make its own order unsendable: the keeper pays the fee", async () => {
  const w = await world();
  const b = await w.bond();
  // everything the user holds is taken away after the duty opens
  w.vm.expireBlockhash();
  await w.ok([getTransferSolInstruction({ source: w.user, destination: w.stranger.address, amount: w.lamports(w.user.address) as never })], [w.keeper, w.user]);
  assert.equal(w.lamports(w.user.address), 0n);
  const before = await w.position();
  w.at(b.instant + 1n);
  const r = w.submit(b.landing);
  assert.ok(r.ok, r.why);
  assert.deepEqual([b.state().state, w.reserved()], ["landed", 0n]);
  assert.equal((await w.position()) - before, 100n);
  w.covered();
});

test("neither side can cheat the other", async () => {
  const w = await world();
  const b = await w.bond();
  // F2: a duty needs the keeper's signature
  const unsigned = { ...b.opening, accounts: b.opening.accounts!.map((a, i) => (i === 1 ? { address: a.address, role: 0 } : a)) };
  await w.no([unsigned], [w.user]);
  // a user cannot run their own order early to make the keeper pay
  const own = duty.land(w.program, { keeper: w.stranger, user: w.user, pool: w.pool, duty: b.account, order: b.o });
  await w.no([own], [w.stranger, w.user], /0x1/);
  // the keeper cannot land other bytes than the ones accepted
  w.at(b.instant + 1n);
  await w.no([duty.land(w.program, { keeper: w.keeper, user: w.user, pool: w.pool, duty: b.account, order: w.order("2") })], [w.keeper, w.user], /0x5/);
  // reserved money stays; free money can leave
  const rent = BigInt(w.vm.minimumBalanceForRentExemption(96n));
  const free = w.lamports(w.pool) - rent - w.reserved();
  await w.no([duty.withdraw(w.program, w.keeper, w.pool, free + 1n)], [w.keeper], /0x8/);
  await w.no([duty.withdraw(w.program, w.stranger, w.pool, 1n)], [w.stranger], /0x1/);
  await w.ok([duty.withdraw(w.program, w.keeper, w.pool, free)], [w.keeper]);
  // an empty pool accepts nothing it cannot pay
  await assert.rejects(w.bond(w.order("1"), { instant: w.now() + 100n }), /0x3|PoolFull|must be refused|InstructionError/);
  w.covered();
});

// B7: whatever happens in whatever order, the pool holds every reserved payout
test("the pool invariant holds under random sequences", async () => {
  const w = await world();
  let seed = 11;
  const rand = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
  const open: Awaited<ReturnType<typeof w.bond>>[] = [];
  const counts: Record<string, number> = {};
  const rent = BigInt(w.vm.minimumBalanceForRentExemption(96n));
  for (let step = 0; step < 400; step++) {
    const what = ["bond", "land", "claim", "release", "cancel", "withdraw", "time", "fund", "abandon"][rand(9)];
    const b = open[rand(open.length || 1)];
    let done = false;
    if (what === "bond") {
      try {
        open.push(await w.bond(w.order("0.1"), { instant: w.now() + BigInt(1 + rand(50)), sla: BigInt(30 + rand(60)), payout: BigInt(1 + rand(Number(P))) }));
        done = true;
      } catch { /* a full pool refuses */ }
    } else if (what === "land" && b) done = w.submit(b.landing).ok;
    else if (what === "claim" && b) done = (await w.send([b.claim()])).ok;
    else if (what === "release" && b) done = (await w.send([duty.release(w.program, b.account, w.pool, b.nonceAccount)])).ok;
    else if (what === "cancel" && b) done = (await w.send([getAdvanceNonceAccountInstruction({ nonceAccount: b.nonceAccount, nonceAuthority: w.user }), duty.cancel(w.program, b.account, w.pool, b.nonceAccount, w.user)], [w.user])).ok;
    else if (what === "abandon" && b && w.lamports(b.nonceAccount) > 0n) done = (await w.send([getWithdrawNonceAccountInstruction({ nonceAccount: b.nonceAccount, recipientAccount: w.user.address, nonceAuthority: w.user, withdrawAmount: w.lamports(b.nonceAccount) as never })], [w.user])).ok;
    else if (what === "withdraw") done = (await w.send([duty.withdraw(w.program, w.keeper, w.pool, BigInt(rand(Number(3n * P))))], [w.keeper])).ok;
    else if (what === "time") { w.at(w.now() + BigInt(rand(60))); done = true; }
    else if (what === "fund") done = (await w.send([getTransferSolInstruction({ source: w.keeper, destination: w.pool, amount: BigInt(rand(Number(P))) as never })], [w.keeper])).ok;
    if (done) counts[what] = (counts[what] ?? 0) + 1;
    w.covered();
    // reserved is exactly what the unfinished duties promise
    const owed = open.reduce((sum, x) => sum + (["open", "late", "early"].includes(x.state().state) ? x.state().payout : 0n), 0n);
    assert.equal(w.reserved(), owed, `step ${step}: ${what}`);
    assert.ok(w.lamports(w.pool) >= rent);
  }
  console.log("done:", JSON.stringify(counts));
  assert.ok(["bond", "land", "claim", "release", "cancel", "withdraw"].every((k) => counts[k]), `not every action happened: ${JSON.stringify(counts)}`);
});

// charlie's D1: the authority moved away and back leaves the nonce value, so "never sent" looks true
test("moving the nonce authority away and back wins a claim only if nobody releases meanwhile", async () => {
  const w = await world();
  const away = async (b: any, from: any, to: Address) => {
    w.vm.expireBlockhash();
    await w.ok([getAuthorizeNonceAccountInstruction({ nonceAccount: b.nonceAccount, nonceAuthority: from, newNonceAuthority: to })], [w.keeper, from]);
  };
  for (const defended of [false, true]) {
    const b = await w.bond(w.order("1"), { instant: w.now() + 100n });
    await away(b, w.user, w.stranger.address);
    w.at(b.instant + 1n);
    assert.ok(!w.submit(b.landing).ok, "the order cannot run while the authority is away");
    if (defended) await w.ok([duty.release(w.program, b.account, w.pool, b.nonceAccount)], [w.stranger]);
    w.at(b.instant + b.sla + 1n);
    await away(b, w.stranger, w.user.address);
    assert.equal(b.value(), b.nonce);
    const claim = await w.send([b.claim()], [w.stranger]);
    assert.equal(claim.ok, !defended, claim.why);
    assert.equal(b.state().state, defended ? "released" : "claimed");
    w.covered();
  }
});

test("an order for any other program than the pool's venue is refused", async () => {
  const w = await world();
  const b = await w.bond({ ...w.order("1"), programAddress: SYSTEM_PROGRAM_ADDRESS });
  w.at(b.instant + 1n);
  const r = w.submit(b.landing);
  assert.ok(!r.ok);
  assert.match(r.why, /0x5/);
});

test("Phoenix's answer to an order: quote in and base out at 16 and 40 for a buy, base in and quote out at 24 and 32 for a sell", async () => {
  // the duty and mandate programs read these offsets; measured on Phoenix's own programs, 1 SOL at about 150
  const w = await world();
  const answer = async (extra: object, limit: string) => {
    const result: any = w.vm.sendTransaction(await w.sign(w.user, [w.order("1", limit, extra)], [w.user]));
    assert.notEqual(typeof result.err, "function", "the order failed");
    w.vm.expireBlockhash();
    const data = Buffer.from(result.returnData().data());
    assert.equal(data.length, 64);
    return [0, 8, 16, 24, 32, 40, 48, 56].map((o) => data.readBigUInt64LE(o));
  };
  const buy = await answer({}, "151");
  assert.deepEqual([buy[2] > 0n, buy[3], buy[4], buy[5]], [true, 0n, 0n, 100n]);
  const sell = await answer({ side: Side.Ask }, "100");
  assert.deepEqual([sell[2], sell[3], sell[4] > 0n, sell[5]], [0n, 100n, true, 0n]);
});
