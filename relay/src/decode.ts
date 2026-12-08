// Reads a transaction's bytes back into an order, without using the code that built them.
import { getPlaceMarketOrderDecoder, getPhoenixTraderAddress, OrderFlags, Side } from "@ellipsis-labs/rise";
import { MEMO_PROGRAM_ADDRESS } from "@solana-program/memo";
import {
  decompileTransactionMessage,
  getCompiledTransactionMessageDecoder,
  type Instruction,
  type Transaction,
} from "@solana/kit";
import { SYSTEM_PROGRAM_ADDRESS } from "@solana-program/system";
import {
  IntegerOperator,
  LIGHTHOUSE_PROGRAM_ADDRESS,
  parseAssertSysvarClockInstruction,
} from "lighthouse-sdk";
import type { Row, Venue } from "./order.ts";

// Throws on anything that is not: [nonce advance], two clock checks, one venue order, one memo.
export async function describe(tx: Transaction, venue: Venue) {
  const message = decompileTransactionMessage(getCompiledTransactionMessageDecoder().decode(tx.messageBytes), {
    lastValidBlockHeight: 0n,
  });
  const ixs = [...message.instructions] as Instruction[];
  const wallet = message.feePayer.address;
  if (Object.keys(tx.signatures).join() !== wallet) throw new Error("another signer is required");

  if (ixs[0]?.programAddress === SYSTEM_PROGRAM_ADDRESS) {
    const data = ixs.shift()!.data ?? new Uint8Array();
    if (data.length !== 4 || data[0] !== 4 || data[1] || data[2] || data[3]) throw new Error("a system instruction that is not a nonce advance");
  }
  const programs = [LIGHTHOUSE_PROGRAM_ADDRESS, LIGHTHOUSE_PROGRAM_ADDRESS, venue.exchange.programId, MEMO_PROGRAM_ADDRESS];
  if (ixs.map((i) => i.programAddress).join() !== programs.join()) throw new Error("unexpected instructions");

  const clock = (i: number, operator: IntegerOperator) => {
    const { assertion } = parseAssertSysvarClockInstruction(ixs[i] as never).data;
    if (assertion.__kind !== "UnixTimestamp" || assertion.operator !== operator) throw new Error("unexpected time check");
    return Number(assertion.value);
  };
  const order = ixs[2];
  const accounts = order.accounts!.map((a) => a.address as string);
  const packet = getPlaceMarketOrderDecoder().decode(order.data as Uint8Array);
  const market = venue.markets.find((m) => accounts.includes(m.marketPubkey));
  if (!market) throw new Error("unknown market account");
  const trader = await getPhoenixTraderAddress(wallet as never, 0, 0, venue.exchange.programId as never);
  if (!accounts.includes(wallet) || !accounts.includes(trader)) throw new Error("order is not for this wallet's account");
  if (packet.priceInTicks === null || packet.numQuoteLots !== null) throw new Error("order has no price limit");
  if (packet.orderFlags !== OrderFlags.None && packet.orderFlags !== OrderFlags.ReduceOnly) throw new Error("unexpected order flags");

  return {
    wallet: wallet as string,
    market: market.symbol,
    side: packet.side === Side.Bid ? ("buy" as const) : ("sell" as const),
    units: Number(packet.numBaseLots) / 10 ** market.baseLotsDecimals,
    // a tick is tickSize quote millionths per base lot
    limit: (Number(packet.priceInTicks) * market.tickSize * 10 ** market.baseLotsDecimals) / 1e6,
    reduceOnly: packet.orderFlags === OrderFlags.ReduceOnly,
    notBefore: clock(0, IntegerOperator.GreaterThanOrEqual),
    notAfter: clock(1, IntegerOperator.LessThanOrEqual),
    memo: new TextDecoder().decode(ixs[3].data as Uint8Array),
  };
}

export type View = Awaited<ReturnType<typeof describe>>;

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
  ];
  return checks.filter(([, ok]) => !ok).map(([name]) => name);
}
