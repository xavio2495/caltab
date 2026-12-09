// Reads a transaction's bytes back into an order, without using the code that built them.
import { flight, getPlaceMarketOrderDecoder, getPlaceMarketOrderEncoder, getPhoenixTraderAddress, OrderFlags, Side } from "@ellipsis-labs/rise";
import { MEMO_PROGRAM_ADDRESS } from "@solana-program/memo";
import {
  decompileTransactionMessage,
  type Address,
  getCompiledTransactionMessageDecoder,
  type Instruction,
  type Transaction,
} from "@solana/kit";
import { parseCreateAccountWithSeedInstruction, SYSTEM_PROGRAM_ADDRESS } from "@solana-program/system";
import {
  IntegerOperator,
  parseAssertAccountDataMultiInstruction,
  parseAssertSysvarClockInstruction,
} from "lighthouse-sdk";
import { ONCE_LAMPORTS, onceAddress, onceSeed } from "./once.ts";
import type { Row, Venue } from "./order.ts";
import { AT, BAND, CONFIDENCE, FEEDS, STALE_SECONDS } from "./pyth.ts";
import { LIGHTHOUSE } from "./tx.ts";

// The venue order itself: which market, which way, how much, at what limit, for which account.
export async function orderView(ix: Instruction, wallet: Address, venue: Venue) {
  let accounts = ix.accounts!.map((a) => a.address as string);
  let data = ix.data as Uint8Array;
  if (venue.builder) {
    // Flight's proxy: its own 8-byte tag and 6 accounts, then the venue order unchanged
    const tag = [0x18, 0x9a, 0x38, 0x68, 0x6a, 0x08, 0x23, 0x07];
    const collector = await getPhoenixTraderAddress(venue.builder as never, 0, 0, venue.exchange.programId as never);
    if (tag.some((b, i) => data[i] !== b)) throw new Error("not a plain builder-routed order");
    if (accounts[1] !== venue.exchange.programId || accounts[2] !== venue.builder || accounts[3] !== collector) throw new Error("wrong builder");
    accounts = accounts.slice(6);
    data = data.subarray(8);
  }
  const packet = getPlaceMarketOrderDecoder().decode(data);
  // the packet must be all of the data, and each account in its place
  const encoded = getPlaceMarketOrderEncoder().encode(packet);
  if (data.length !== encoded.length || data.some((b, i) => b !== encoded[i])) throw new Error("unexpected bytes in the order");
  const market = venue.markets.find((m) => accounts[8] === m.marketPubkey);
  if (!market) throw new Error("unknown market account");
  const trader = await getPhoenixTraderAddress(wallet as never, 0, 0, venue.exchange.programId as never);
  if (accounts[3] !== wallet || accounts[4] !== trader) throw new Error("order is not for this wallet's account");
  if (packet.priceInTicks === null || packet.numQuoteLots !== null) throw new Error("order has no price limit");
  if (packet.orderFlags !== OrderFlags.None && packet.orderFlags !== OrderFlags.ReduceOnly) throw new Error("unexpected order flags");
  return {
    market: market.symbol,
    side: packet.side === Side.Bid ? ("buy" as const) : ("sell" as const),
    units: Number(packet.numBaseLots) / 10 ** market.baseLotsDecimals,
    // a tick is tickSize quote millionths per base lot
    limit: (Number(packet.priceInTicks) * market.tickSize * 10 ** market.baseLotsDecimals) / 1e6,
    reduceOnly: packet.orderFlags === OrderFlags.ReduceOnly,
  };
}

// The price guard's checks, read back: which price account, and the bounds it must be inside.
function guardView(ix: Instruction) {
  const parsed = parseAssertAccountDataMultiInstruction(ix as never);
  const list = parsed.data.assertions as unknown as { offset: number; assertion: { __kind: string; value: bigint | number; operator: IntegerOperator } }[];
  const { Equal, GreaterThanOrEqual: atLeast, LessThanOrEqual: atMost } = IntegerOperator;
  const shape = [[AT.level, "U8", Equal], [AT.exponent, "I32", Equal], [AT.price, "I64", atLeast], [AT.price, "I64", atMost], [AT.confidence, "U64", atMost], [AT.published, "I64", atLeast]] as const;
  if (list.length !== shape.length || shape.some(([offset, kind, operator], i) => list[i].offset !== offset || list[i].assertion.__kind !== kind || list[i].assertion.operator !== operator))
    throw new Error("unexpected price checks");
  const value = (i: number) => Number(list[i].assertion.value);
  if (value(0) !== 1 || value(1) !== -8) throw new Error("unexpected price checks");
  return { account: parsed.accounts.targetAccount.address as string, low: value(2) / 1e8, high: value(3) / 1e8, confidence: value(4) / 1e8, since: value(5) };
}

// Throws on anything that is not: nonce advance, or after the clock checks the run-once account;
// two clock checks, perhaps a price guard, one venue order, one memo.
export async function describe(tx: Transaction, venue: Venue) {
  const message = decompileTransactionMessage(getCompiledTransactionMessageDecoder().decode(tx.messageBytes), {
    lastValidBlockHeight: 0n,
  });
  const ixs = [...message.instructions] as Instruction[];
  const wallet = message.feePayer.address;
  if (Object.keys(tx.signatures).join() !== wallet) throw new Error("another signer is required");

  const durable = ixs[0]?.programAddress === SYSTEM_PROGRAM_ADDRESS;
  if (durable) {
    const data = ixs.shift()!.data ?? new Uint8Array();
    if (data.length !== 4 || data[0] !== 4 || data[1] || data[2] || data[3]) throw new Error("a system instruction that is not a nonce advance");
  }
  let once: Instruction | undefined;
  if (!durable) {
    if (ixs[2]?.programAddress !== SYSTEM_PROGRAM_ADDRESS) throw new Error("unexpected instructions");
    [once] = ixs.splice(2, 1);
  }
  // a third Lighthouse instruction can only be the price guard
  const guard = ixs.length === 5 && ixs[2].programAddress === LIGHTHOUSE ? ixs.splice(2, 1)[0] : null;
  const programs = [LIGHTHOUSE, LIGHTHOUSE, venue.builder ? flight.FLIGHT_PROGRAM_ADDRESS : venue.exchange.programId, MEMO_PROGRAM_ADDRESS];
  if (ixs.map((i) => i.programAddress).join() !== programs.join()) throw new Error("unexpected instructions");

  const clock = (i: number, operator: IntegerOperator) => {
    const { assertion } = parseAssertSysvarClockInstruction(ixs[i] as never).data;
    if (assertion.__kind !== "UnixTimestamp" || assertion.operator !== operator) throw new Error("unexpected time check");
    return Number(assertion.value);
  };
  const order = await orderView(ixs[2], wallet, venue);

  const memo = new TextDecoder().decode(ixs[3].data as Uint8Array);
  if (once) {
    const { data, accounts: a } = parseCreateAccountWithSeedInstruction(once as never);
    const rowId = memo.replace(/^caltab:/, "");
    const ok =
      data.discriminator === 3 && data.base === wallet && a.payer.address === wallet && data.seed === onceSeed(rowId) &&
      data.amount === ONCE_LAMPORTS && data.space === 0n && data.programAddress === SYSTEM_PROGRAM_ADDRESS &&
      a.newAccount.address === (await onceAddress(wallet, rowId));
    if (!ok) throw new Error("a system instruction that is not this row's run-once account");
  }

  return {
    wallet: wallet as string,
    ...order,
    notBefore: clock(0, IntegerOperator.GreaterThanOrEqual),
    notAfter: clock(1, IntegerOperator.LessThanOrEqual),
    builder: venue.builder ?? null,
    pyth: guard ? guardView(guard) : null,
    // lamports a sign-at-time transaction sets aside, returned after the window
    deposit: once ? Number(ONCE_LAMPORTS) : 0,
    memo,
  };
}

export type View = Awaited<ReturnType<typeof describe>>;

// the bounds the row's limit asks for, to the price feed's own precision
const guards = (g: NonNullable<View["pyth"]>, row: Row) => {
  const limit = Number(row.limit);
  const near = (a: number, b: number) => Math.abs(a - b) < 2e-8;
  return g.account === FEEDS[row.market] && near(g.low, limit * (1 - BAND)) && near(g.high, limit * (1 + BAND)) && near(g.confidence, limit * CONFIDENCE) && g.since === row.notBefore - STALE_SECONDS;
};

// The names of the fields where the transaction is not the row.
export function differences(view: View, row: Row, tickUsd: number): string[] {
  const limit = Number(row.limit);
  const checks: [string, boolean][] = [
    ["wallet", view.wallet === row.wallet],
    ["market", view.market === row.market],
    ["side", view.side === row.side],
    ["units", Math.abs(view.units - Number(row.units)) < 1e-9],
    // rounding to a tick may only make the price better for the user
    ["limit", row.side === "buy" ? view.limit <= limit + 1e-9 && view.limit > limit - tickUsd : view.limit >= limit - 1e-9 && view.limit < limit + tickUsd],
    ["reduce only", view.reduceOnly === row.reduceOnly],
    ["not before", view.notBefore === row.notBefore],
    ["not after", view.notAfter === row.notAfter],
    ["receipt", view.memo === `caltab:${row.id}`],
    ["price guard", row.pyth ? Boolean(view.pyth) && guards(view.pyth!, row) : !view.pyth],
  ];
  return checks.filter(([, ok]) => !ok).map(([name]) => name);
}
