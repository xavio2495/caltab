// The mandate program against Phoenix's own programs (copied from mainnet into an in-process VM).
// The mandate is the DELEGATE (position authority) of the owner's own trader account: the owner's
// collateral never leaves the owner's account. Measured here on the real programs.
import assert from "node:assert/strict";
import { test } from "node:test";
import { buildTransferCollateralIx, buildWithdrawFundsIx, resolvePhoenixInstructionAddresses, SelfTradeBehavior, Side } from "@ellipsis-labs/rise";
import { orderSizeBaseUnits, SdkLocalnetContext } from "@ellipsis-labs/rise/litesvm";
import {
  AccountRole, appendTransactionMessageInstructions, compileTransaction, createTransactionMessage, generateKeyPairSigner, partiallySignTransaction,
  setTransactionMessageFeePayerSigner, setTransactionMessageLifetimeUsingBlockhash, type Address, type Instruction,
} from "@solana/kit";
import { createInstruction, mandateAddress, PLACE, Refused } from "./mandate-ix.ts";

const so = (n: string) => `${process.env.PROGRAMS}/${n}.so`;

async function world() {
  const program = (await generateKeyPairSigner()).address;
  const context: any = await SdkLocalnetContext.builder({ phoenixEternal: so("eternal"), ember: so("ember"), hawkeye: so("hawkeye"), flight: so("flight") })
    .extraProgram({ programId: program, path: process.env.MANDATE! })
    .build();
  const vm = context.vm as any;
  const keys = (await context.metadata()).keys as any;
  const sol = (await context.metadata()).markets.get("SOL")!;
  const actor = context.getActor("taker0");
  const owner = context.getSigner(actor.seed) as any;
  await context.addSigner("agent", 10_000_000_000n);
  const agent = context.getSigner("agent") as any;
  const w = { program, venue: keys.programId as Address };
  const send = async (payer: any, instructions: Instruction[]) => {
    vm.expireBlockhash();
    const m = setTransactionMessageLifetimeUsingBlockhash({ blockhash: vm.latestBlockhash(), lastValidBlockHeight: 1_000_000n }, setTransactionMessageFeePayerSigner(payer, createTransactionMessage({ version: 0 })));
    const result = vm.sendTransaction(await partiallySignTransaction([payer.keyPair], compileTransaction(appendTransactionMessageInstructions(instructions, m) as never)));
    return typeof result.err === "function" ? `${result.err()} ${result.meta().logs().join(" ")}` : "";
  };
  // a mandate for `actor`: the quote caps are in quote lots (1 SOL at about 150 is 150 million), the band per base lot
  async function mandate(t: { id: number; order?: number; day?: number; total?: number; reduce?: number; band?: [number, number] }) {
    const m = await mandateAddress(w, owner.address, agent.address, t.id);
    assert.equal(await send(owner, [await createInstruction(w, owner, { agent: agent.address, trader: actor.traderAccount, expires: Number(vm.getClock().unixTimestamp) + 3600, markets: [sol.marketPubkey], order: 400_000_000, day: 1_000_000_000, total: 1_000_000_000, band: [1_000_000, 2_500_000], ...t })]), "");
    await context.delegatePositionAuthority(actor, m); // the owner's account now answers to the mandate
    return m;
  }
  // the venue's own order, signed for by `signer`, wrapped the way the agent sends it
  async function order(m: Address, o: { side?: Side; units?: number; reduceOnly?: boolean; limit?: number; of?: any; selfTradeBehavior?: SelfTradeBehavior; cancelExisting?: boolean } = {}) {
    // the SDK's default self-trade behaviour cuts the owner's own resting orders; an agent's order must abort
    const ix = await context.marketOrderWith(o.of ?? actor, "SOL", o.side ?? Side.Bid, orderSizeBaseUnits(o.units ?? 1), o.limit ?? 151, { signer: m, reduceOnly: o.reduceOnly, selfTradeBehavior: o.selfTradeBehavior ?? SelfTradeBehavior.Abort, cancelExisting: o.cancelExisting ?? false });
    const wrapped = {
      programAddress: w.program,
      accounts: [{ address: agent.address, role: AccountRole.READONLY_SIGNER, signer: agent }, { address: m, role: AccountRole.WRITABLE }, { address: w.venue, role: AccountRole.READONLY }, { address: w.venue, role: AccountRole.READONLY }, { address: w.venue, role: AccountRole.READONLY },
        ...ix.accounts.map((a: any, i: number) => (i === 3 ? { address: m, role: AccountRole.WRITABLE } : { address: a.address, role: a.role }))],
      data: Buffer.concat([Buffer.from([1]), Buffer.from(ix.data)]),
    } as Instruction;
    return { ix, wrapped };
  }
  const counters = (m: Address) => {
    const d = Buffer.from(vm.getAccount(m).data);
    return [d.readBigUInt64LE(137), d.readBigUInt64LE(145)];
  };
  const code = (n: number) => new RegExp(`custom program error: 0x${n.toString(16)}\\b`);
  return { context, vm, keys, sol, actor, owner, agent, w, send, mandate, order, counters, code };
}

test("Phoenix's order puts the delegate that signs at slot 3, the owner's trader account at 4, the market at 8", async () => {
  const x = await world();
  const m = await x.mandate({ id: 1 });
  const { ix } = await x.order(m);
  assert.equal(ix.accounts[3].address, m);
  assert.equal(ix.accounts[3].role, AccountRole.READONLY_SIGNER);
  assert.equal(ix.accounts[4].address, x.actor.traderAccount);
  assert.equal(ix.accounts[8].address, x.sol.marketPubkey);
  assert.equal(Buffer.from(ix.data.subarray(0, 8)).toString("hex"), PLACE.toString("hex"));
  assert.equal(ix.data.length, 65);
});

test("the agent trades the owner's real account through the mandate, inside its caps and band", async () => {
  const x = await world();
  const m = await x.mandate({ id: 1 });
  const before = (await x.context.position(x.actor, "SOL")).baseLots;
  assert.equal(await x.send(x.agent, [(await x.order(m)).wrapped]), "");
  assert.equal((await x.context.position(x.actor, "SOL")).baseLots - before, 100n);
  const [day, total] = x.counters(m);
  console.log(`measured: 1 SOL bought, quote counted ${day}, average ${day / 100n} quote lots per base lot`);
  assert.equal(day, total);
  assert.ok(day > 0n);
  // the same order again, over the per-order cap
  const small = await x.mandate({ id: 2, order: 100_000_000 });
  assert.match(await x.send(x.agent, [(await x.order(small)).wrapped]), x.code(Refused.OverOrder));
  // and a band the real fill is outside of
  const narrow = await x.mandate({ id: 3, band: [1_000_000, 1_400_000] });
  assert.match(await x.send(x.agent, [(await x.order(narrow)).wrapped]), x.code(Refused.Price));
});

test("only a place-market-order goes through: a withdraw instruction from the agent is refused", async () => {
  const x = await world();
  const m = await x.mandate({ id: 1 });
  const k = x.keys;
  const withdraw: any = buildWithdrawFundsIx({ ...resolvePhoenixInstructionAddresses(), programAddress: k.programId, trader: m, traderAccount: x.actor.traderAccount, mint: k.canonicalMint, perpAssetMap: k.perpAssetMap, destinationTokenAccount: x.actor.fakeUsdcTokenAccount, globalVault: k.globalVault, withdrawQueue: k.withdrawQueue, globalTraderIndex: k.globalTraderIndex, activeTraderBuffer: k.activeTraderBuffer, amount: 1_000_000n } as never);
  const wrapped = { programAddress: x.w.program, accounts: [{ address: x.agent.address, role: AccountRole.READONLY_SIGNER, signer: x.agent }, { address: m, role: AccountRole.WRITABLE }, { address: x.w.venue, role: AccountRole.READONLY }, { address: x.w.venue, role: AccountRole.READONLY }, { address: x.w.venue, role: AccountRole.READONLY }, ...withdraw.accounts.map((a: any, i: number) => (a.address === m ? { address: m, role: AccountRole.WRITABLE } : { address: a.address, role: a.role }))], data: Buffer.concat([Buffer.from([1]), Buffer.from(withdraw.data)]) } as Instruction;
  assert.match(await x.send(x.agent, [wrapped]), x.code(Refused.NotAnOrder));
});

test("a delegate (position authority) cannot withdraw or move collateral to another owner; it can between the owner's own accounts", async () => {
  const x = await world();
  const me = x.context.getActor("taker1");
  const other = x.actor;
  const delegate = await x.context.addSigner("delegate", 1_000_000_000n);
  await x.context.delegatePositionAuthority(me, delegate);
  const k = x.keys;
  const common = { ...resolvePhoenixInstructionAddresses(), programAddress: k.programId, trader: delegate, perpAssetMap: k.perpAssetMap, globalTraderIndex: k.globalTraderIndex, activeTraderBuffer: k.activeTraderBuffer };
  const attempt = async (ix: any) => {
    try {
      await x.context.trySendAs([ix], "delegate");
      return "allowed";
    } catch (e: any) {
      return String(e.message);
    }
  };
  assert.match(await attempt(buildWithdrawFundsIx({ ...common, traderAccount: me.traderAccount, mint: k.canonicalMint, destinationTokenAccount: me.fakeUsdcTokenAccount, globalVault: k.globalVault, withdrawQueue: k.withdrawQueue, amount: 1_000_000n } as never)), /IncorrectAuthority/);
  assert.match(await attempt(buildTransferCollateralIx({ ...common, srcTraderAccount: me.traderAccount, dstTraderAccount: other.traderAccount, amount: 1_000_000n } as never)), /IncorrectAuthority/);
  const child = await x.context.openFundedChild(me, 1, 100);
  const own = await attempt(buildTransferCollateralIx({ ...common, srcTraderAccount: me.traderAccount, dstTraderAccount: child.traderAccount, amount: 1_000_000n } as never));
  console.log("measured: a delegate moving collateral between the owner's own subaccounts:", own);
  assert.equal(own, "allowed");
});

test("reduce-only: Phoenix refuses an order that would open a position, and the mandate lets a closing one through", async () => {
  const x = await world();
  const flat = x.context.getActor("taker1");
  // directly, by the owner: nothing to reduce
  for (const side of [Side.Bid, Side.Ask]) {
    const ix = await x.context.marketOrderWith(flat, "SOL", side, orderSizeBaseUnits(1), side === Side.Bid ? 151 : 100, { reduceOnly: true });
    await assert.rejects(x.context.trySendAs([ix], flat.seed), (e: any) => (console.log("measured: reduce-only from flat refused:", String(e.message).slice(0, 160)), true));
  }
  // through a mandate that requires the flag
  const m = await x.mandate({ id: 1, reduce: 1 });
  assert.equal(await x.send(x.agent, [(await x.order(m, { side: Side.Bid, reduceOnly: false })).wrapped]).then((r) => r.includes(`0x${Refused.NotAnOrder.toString(16)}`)), true); // no flag: the mandate refuses
  // the owner opens, then the agent may only close
  await x.context.trySendAs([await x.context.marketOrderWith(x.actor, "SOL", Side.Bid, orderSizeBaseUnits(1), 151)], x.actor.seed);
  assert.equal((await x.context.position(x.actor, "SOL")).baseLots, 100n);
  assert.equal(await x.send(x.agent, [(await x.order(m, { side: Side.Ask, reduceOnly: true, limit: 100 })).wrapped]), "");
  assert.equal((await x.context.position(x.actor, "SOL")).baseLots, 0n);
  const again = await x.send(x.agent, [(await x.order(m, { side: Side.Ask, reduceOnly: true, limit: 100 })).wrapped]);
  assert.notEqual(again, ""); // flat again: Phoenix itself refuses to open a short
  assert.doesNotMatch(again, x.code(Refused.NotAnOrder));
});

test("revoking, or taking the delegation away at the venue, ends the agent; the owner's account is untouched", async () => {
  const x = await world();
  const m = await x.mandate({ id: 1 });
  assert.equal(await x.send(x.agent, [(await x.order(m)).wrapped]), "");
  const held = (await x.context.margin(x.actor)) && (await x.context.position(x.actor, "SOL")).baseLots;
  await x.send(x.owner, [{ programAddress: x.w.program, accounts: [{ address: x.owner.address, role: AccountRole.READONLY_SIGNER, signer: x.owner }, { address: m, role: AccountRole.WRITABLE }], data: Buffer.from([2]) } as Instruction]);
  assert.match(await x.send(x.agent, [(await x.order(m)).wrapped]), x.code(Refused.Revoked));
  const m2 = await x.mandate({ id: 2 }); // delegating again moves the authority to the new mandate
  assert.equal(await x.send(x.agent, [(await x.order(m2)).wrapped]), "");
  await x.context.resetPositionAuthority(x.actor);
  const gone = await x.send(x.agent, [(await x.order(m2)).wrapped]);
  assert.notEqual(gone, "");
  assert.doesNotMatch(gone, x.code(Refused.Revoked));
  assert.ok((await x.context.position(x.actor, "SOL")).baseLots >= held);
});

test("the agent cannot cut or cancel the owner's own resting orders", async () => {
  const x = await world();
  const m = await x.mandate({ id: 1 });
  // the owner rests an ask at the price the agent will buy at
  await x.context.trySendAs([await x.context.postOnlyOrder(x.actor, "SOL", Side.Ask, 1, 151)], x.actor.seed);
  // a buy that would trade against it, told to decrement or cancel the resting order instead of aborting
  for (const behavior of [SelfTradeBehavior.DecrementTake, SelfTradeBehavior.CancelProvide]) {
    const r = await x.send(x.agent, [(await x.order(m, { limit: 152, selfTradeBehavior: behavior })).wrapped]);
    assert.match(r, x.code(Refused.NotAnOrder));
  }
  // and one that asks the venue to cancel the owner's resting orders when the margin check fails
  assert.match(await x.send(x.agent, [(await x.order(m, { cancelExisting: true })).wrapped]), x.code(Refused.NotAnOrder));
  // the same order with the venue told to abort on a self-trade is a shape the mandate accepts
  assert.doesNotMatch(await x.send(x.agent, [(await x.order(m, { limit: 152 })).wrapped]), x.code(Refused.NotAnOrder));
});
