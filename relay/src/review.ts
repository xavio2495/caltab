// Reads a transaction's bytes back into an order, without using the code that built them,
// and shows it beside the row. Any difference means no wallet link.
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
import QRCode from "qrcode";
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
    const data = Buffer.from(ixs.shift()!.data ?? []);
    if (data.length !== 4 || data.readUInt32LE(0) !== 4) throw new Error("a system instruction that is not a nonce advance");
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

const esc = (v: unknown) => String(v).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const utc = (s: number) => new Date(s * 1000).toISOString().replace("T", " ").replace(".000Z", " UTC");

export async function page(row: Row, view: View | null, problems: string[], walletUrl: string | null, note: string) {
  const lines: [string, unknown, unknown][] = [
    ["Market", row.market, view?.market],
    ["Side", row.side, view?.side],
    ["Units", row.units, view?.units],
    ["Limit (USD)", row.limit, view?.limit],
    ["Reduce only", row.reduceOnly, view?.reduceOnly],
    ["Not before", utc(row.notBefore), view && utc(view.notBefore)],
    ["Not after", utc(row.notAfter), view && utc(view.notAfter)],
    ["Wallet", row.wallet, view?.wallet],
  ];
  const wallet = walletUrl && !problems.length ? walletUrl : null;
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Caltab order ${esc(row.id)}</title>
<style>
body{font:16px/1.5 system-ui,sans-serif;background:#fff;color:#0a0a0a;max-width:36rem;margin:0 auto;padding:1.5rem}
table{width:100%;border-collapse:collapse}th,td{text-align:left;padding:.4rem .5rem;border-bottom:1px solid #e5e5e5;overflow-wrap:anywhere;vertical-align:top}
a.go{display:block;text-align:center;background:#0a0a0a;color:#fff;padding:.8rem;border-radius:.5rem;text-decoration:none;margin:1rem 0}
.bad{border:2px solid #b91c1c;color:#b91c1c;padding:1rem;border-radius:.5rem}svg{display:block;width:14rem;margin:auto}
</style>
<h1>Order ${esc(row.id)}</h1><p>Testnet</p>
${problems.length ? `<p class="bad" role="alert">Do not sign. This transaction differs from the row: ${esc(problems.join(", "))}.</p>` : ""}
<table><thead><tr><th scope="col"></th><th scope="col">Your row</th><th scope="col">Transaction</th></tr></thead><tbody>
${lines.map(([k, a, b]) => `<tr><th scope="row">${k}</th><td>${esc(a)}</td><td>${esc(b ?? "–")}</td></tr>`).join("\n")}
</tbody></table>
${wallet ? `<a class="go" href="${esc(wallet)}">Open in wallet</a><p>On a computer, scan with your phone wallet:</p>${await QRCode.toString(wallet, { type: "svg", margin: 1 })}` : ""}
<p>${esc(note)}</p></html>`;
}
