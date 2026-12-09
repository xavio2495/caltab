// The client library against Phoenix's own programs: everything a user's tools do, using only src/mandate.ts.
import assert from "node:assert/strict";
import { test } from "node:test";
import { SdkLocalnetContext } from "@ellipsis-labs/rise/litesvm";
import {
  appendTransactionMessageInstructions, compileTransaction, createTransactionMessage, generateKeyPairSigner, partiallySignTransaction,
  setTransactionMessageFeePayerSigner, setTransactionMessageLifetimeUsingBlockhash, type Address, type Instruction,
} from "@solana/kit";
import * as mandate from "../src/mandate.ts";
import { REFUSED } from "../src/mandate.ts";
import { FEEDS } from "../src/pyth.ts";

const so = (n: string) => `${process.env.PROGRAMS}/${n}.so`;
const SOL_FEED = "ef0d8b6fda2ceba41da15d4095d1da392a0d2f8ed0c6c7bc0f4cfac8c280b56d";

async function world() {
  const program = (await generateKeyPairSigner()).address;
  const context: any = await SdkLocalnetContext.builder({ phoenixEternal: so("eternal"), ember: so("ember"), hawkeye: so("hawkeye"), flight: so("flight") }).extraProgram({ programId: program, path: process.env.MANDATE! }).build();
  const vm = context.vm as any;
  const meta = await context.metadata();
  const keys = meta.keys as any;
  const sol = meta.markets.get("SOL")!;
  const venue = {
    exchange: { programId: keys.programId, globalConfig: keys.globalConfig, perpAssetMap: keys.perpAssetMap, globalTraderIndex: keys.globalTraderIndex, activeTraderBuffer: keys.activeTraderBuffer },
    markets: [{ symbol: "SOL", marketPubkey: sol.marketPubkey, splinePubkey: sol.splinePubkey, tickSize: Number(sol.tickSize), baseLotsDecimals: sol.baseLotDecimals, marketStatus: "active" }],
  };
  const actor = context.getActor("taker0");
  const owner = context.getSigner(actor.seed) as any;
  await context.addSigner("agent", 10_000_000_000n);
  const agent = context.getSigner("agent") as any;
  const w = { program, venue };
  const send = async (payer: any, instructions: Instruction[]) => {
    vm.expireBlockhash();
    const m = setTransactionMessageLifetimeUsingBlockhash({ blockhash: vm.latestBlockhash(), lastValidBlockHeight: 1_000_000n }, setTransactionMessageFeePayerSigner(payer, createTransactionMessage({ version: 0 })));
    const result = vm.sendTransaction(await partiallySignTransaction([payer.keyPair], compileTransaction(appendTransactionMessageInstructions(instructions, m) as never)));
    return typeof result.err === "function" ? `${result.err()} ${result.meta().logs().join(" ")}` : "";
  };
  const why = (log: string) => REFUSED[Number(/custom program error: 0x([0-9a-f]+)/.exec(log)?.[1] && parseInt(/custom program error: 0x([0-9a-f]+)/.exec(log)![1], 16))] ?? "";
  const position = async () => (await context.position(actor, "SOL")).baseLots as bigint;
  const terms = (id: number, more: Partial<mandate.Terms> = {}): mandate.Terms => ({
    id, agent: agent.address, traderAccount: actor.traderAccount, maxOrder: 400_000_000n, maxDay: 1_000_000_000n, maxTotal: 1_000_000_000n, expires: Number(vm.getClock().unixTimestamp) + 3600,
    sides: ["buy", "sell"], reduceOnly: false, markets: [{ symbol: "SOL", lowest: 100n * mandate.scaleOf(venue, "SOL"), highest: 250n * mandate.scaleOf(venue, "SOL") }], ...more,
  });
  return { context, vm, w, venue, actor, owner, agent, send, why, position, terms };
}

test("make, delegate, trade, read back, revoke: the client's own instructions work end to end", async () => {
  const x = await world();
  const m = await mandate.mandateAddress(x.w, x.owner.address, x.agent.address, 1);
  assert.equal(await x.send(x.owner, [await mandate.make(x.w, x.owner, x.terms(1)), mandate.delegate(x.w, x.owner, m, x.actor.traderAccount)]), "");
  const buy = await mandate.order(x.w, x.agent, m, x.actor.traderAccount, { symbol: "SOL", side: "buy", units: 1, limitUsd: 151 });
  assert.equal(await x.send(x.agent, [buy]), "");
  assert.equal(await x.position(), 100n);
  const state = mandate.read(x.vm.getAccount(m).data)!;
  assert.deepEqual([state.owner, state.agent, state.spentTotal, state.revoked, state.sides, state.traderAccount], [x.owner.address, x.agent.address, 150_150_000n, false, ["buy", "sell"], x.actor.traderAccount]);
  assert.equal(await x.send(x.owner, [mandate.revoke(x.w, x.owner, m)]), "");
  assert.equal(x.why(await x.send(x.agent, [buy])), "revoked");
});

test("the client's order is the one shape the program takes, for buys, sells and reduce-only", async () => {
  const x = await world();
  const m = await mandate.mandateAddress(x.w, x.owner.address, x.agent.address, 1);
  assert.equal(await x.send(x.owner, [await mandate.make(x.w, x.owner, x.terms(1, { reduceOnly: false })), mandate.delegate(x.w, x.owner, m, x.actor.traderAccount)]), "");
  const o = (side: "buy" | "sell", limitUsd: number, reduceOnly = false) => mandate.order(x.w, x.agent, m, x.actor.traderAccount, { symbol: "SOL", side, units: 1, limitUsd, reduceOnly });
  assert.equal(await x.send(x.agent, [await o("buy", 151)]), "");
  assert.equal(await x.send(x.agent, [await o("sell", 100, true)]), "");
  assert.equal(await x.position(), 0n);
  const only = await mandate.mandateAddress(x.w, x.owner.address, x.agent.address, 2);
  assert.equal(await x.send(x.owner, [await mandate.make(x.w, x.owner, x.terms(2, { reduceOnly: true })), mandate.delegate(x.w, x.owner, only, x.actor.traderAccount)]), "");
  assert.equal(x.why(await x.send(x.agent, [await mandate.order(x.w, x.agent, only, x.actor.traderAccount, { symbol: "SOL", side: "buy", units: 1, limitUsd: 151 })])), "not the one order shape"); // the owner asked for reduce-only
});

test("a sub-mandate trades under its parent through the client, and the oracle account is derived from the feed id", async () => {
  const x = await world();
  assert.equal(await mandateAddress(SOL_FEED), FEEDS.SOL);
  const parent = await mandate.mandateAddress(x.w, x.owner.address, x.agent.address, 1);
  const child = await mandate.mandateAddress(x.w, x.owner.address, x.agent.address, 2);
  assert.equal(await x.send(x.owner, [await mandate.make(x.w, x.owner, x.terms(1)), mandate.delegate(x.w, x.owner, parent, x.actor.traderAccount)]), "");
  assert.equal(await x.send(x.owner, [await mandate.make(x.w, x.owner, x.terms(2, { maxOrder: 200_000_000n, maxDay: 200_000_000n, maxTotal: 200_000_000n }), parent)]), "");
  const o = (units: number) => mandate.order(x.w, x.agent, child, x.actor.traderAccount, { symbol: "SOL", side: "buy", units, limitUsd: 151 }, { parent });
  assert.equal(await x.send(x.agent, [await o(1)]), "");
  assert.equal(x.why(await x.send(x.agent, [await o(1)])), "over the total cap"); // the child's own cap of one SOL, day and total equal, so the total reports first
  // a wider child is refused
  assert.equal(x.why(await x.send(x.owner, [await mandate.make(x.w, x.owner, x.terms(3, { maxOrder: 500_000_000n }), parent)])), "not inside its parent");
});
async function mandateAddress(feedId: string) {
  return mandate.pythAccount(feedId);
}

test("close ends the mandate AND takes the delegation back: the agent is refused at the venue, the owner trades again", async () => {
  const x = await world();
  const m = await mandate.mandateAddress(x.w, x.owner.address, x.agent.address, 1);
  assert.equal(await x.send(x.owner, [await mandate.make(x.w, x.owner, x.terms(1)), mandate.delegate(x.w, x.owner, m, x.actor.traderAccount)]), "");
  const buy = await mandate.order(x.w, x.agent, m, x.actor.traderAccount, { symbol: "SOL", side: "buy", units: 1, limitUsd: 151 });
  assert.equal(await x.send(x.agent, [buy]), "");
  assert.equal(await x.send(x.owner, await mandate.close(x.w, x.owner, m, x.actor.traderAccount, { delegated: true })), "");
  assert.equal(x.vm.getAccount(m).exists, false);
  // the mandate is gone, and made again under the same id it still cannot trade: the delegation is not its any more
  assert.equal(await x.send(x.owner, [await mandate.make(x.w, x.owner, x.terms(1))]), "");
  const again = await x.send(x.agent, [buy]);
  assert.notEqual(again, "");
  assert.doesNotMatch(again, /custom program error: 0x(?!0*$)[0-9a-f]+\b.*caltab-mandate agent/);
  // the owner is the position authority again, and can trade on the account itself
  assert.equal(await x.send(x.owner, [await x.context.marketOrderWith(x.actor, "SOL", 0, { kind: "baseUnits", value: 1 }, 151)]), "");
  assert.equal(await x.position(), 200n);
});

test("closing an old mandate does not cut off the one the delegation moved to", async () => {
  const x = await world();
  const [m1, m2] = [await mandate.mandateAddress(x.w, x.owner.address, x.agent.address, 1), await mandate.mandateAddress(x.w, x.owner.address, x.agent.address, 2)];
  assert.equal(await x.send(x.owner, [await mandate.make(x.w, x.owner, x.terms(1)), mandate.delegate(x.w, x.owner, m1, x.actor.traderAccount)]), "");
  assert.equal(await x.send(x.owner, [await mandate.make(x.w, x.owner, x.terms(2)), mandate.delegate(x.w, x.owner, m2, x.actor.traderAccount)]), ""); // the delegation moves to the second
  assert.equal(await x.send(x.owner, await mandate.close(x.w, x.owner, m1, x.actor.traderAccount)), ""); // the first, no longer the delegate
  const buy = await mandate.order(x.w, x.agent, m2, x.actor.traderAccount, { symbol: "SOL", side: "buy", units: 1, limitUsd: 151 });
  assert.equal(await x.send(x.agent, [buy]), ""); // the second still trades
  assert.equal(await x.position(), 100n);
});

test("a feed id is 64 hex characters, with or without 0x, and nothing else is guessed at", async () => {
  assert.equal(await mandate.pythAccount(`0x${SOL_FEED}`), await mandate.pythAccount(SOL_FEED));
  assert.equal(await mandate.pythAccount(SOL_FEED.toUpperCase()), await mandate.pythAccount(SOL_FEED));
  await assert.rejects(mandate.pythAccount(SOL_FEED.slice(2)), /64 hex/);
  await assert.rejects(mandate.pythAccount(`${SOL_FEED}00`), /64 hex/);
  await assert.rejects(mandate.pythAccount(`${SOL_FEED.slice(0, 63)}g`), /64 hex/);
});
