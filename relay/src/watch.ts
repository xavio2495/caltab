// Moves rows forward from what the chain shows: sends signed bytes inside their window, records fills.
import { fetchNonce } from "@solana-program/system";
import {
  address,
  decompileTransactionMessage,
  getBase64Encoder,
  getCompiledTransactionMessageDecoder,
  getTransactionDecoder,
  type Rpc,
  type Signature,
  type SolanaRpcApi,
} from "@solana/kit";
import { orderInstruction, type Venue } from "./order.ts";
import type { rowStore, Stored } from "./rows.ts";
import { sendIfSimulates } from "./send.ts";

const GRACE = 60; // seconds after the window before a row with nothing on chain is closed

// The fill in a landed transaction, or null unless it is this row's order signed by this row's wallet.
export async function readFill(rpc: Rpc<SolanaRpcApi>, signature: Signature, row: Stored, venue: Venue) {
  const tx = await rpc.getTransaction(signature, { commitment: "confirmed", encoding: "base64", maxSupportedTransactionVersion: 0 }).send();
  if (!tx?.meta || tx.meta.err) return null;
  const { messageBytes } = getTransactionDecoder().decode(getBase64Encoder().encode(tx.transaction[0]));
  const message = decompileTransactionMessage(getCompiledTransactionMessageDecoder().decode(messageBytes), { lastValidBlockHeight: 0n });
  if (message.feePayer.address !== row.wallet) return null;
  const want = await orderInstruction(row, venue);
  const same = (a: ArrayLike<number> | undefined) => Buffer.from(a as Uint8Array).equals(Buffer.from(want.data as Uint8Array));
  const ordered = message.instructions.some(
    (i) => i.programAddress === want.programAddress && same(i.data) && i.accounts!.map((a) => a.address).join() === want.accounts!.map((a) => a.address).join(),
  );
  const memo = message.instructions.some((i) => new TextDecoder().decode(i.data as Uint8Array) === `caltab:${row.id}`);
  if (!ordered || !memo) return null;

  // only a line the venue itself logged counts
  const logs = tx.meta.logMessages ?? [];
  const start = logs.indexOf(`Program ${venue.exchange.programId} invoke [1]`);
  const hit = start < 0 ? null : logs[start + 1]?.match(/^Program log: caltab-fill market=\w+ side=\d lots=(\d+) ticks=(\d+)$/);
  if (!hit) return null;
  const m = venue.markets.find((x) => x.symbol === row.market)!;
  return {
    price: (Number(hit[2]) * m.tickSize * 10 ** m.baseLotsDecimals) / 1e6,
    units: Number(hit[1]) / 10 ** m.baseLotsDecimals,
    fee: 0, // the test venue charges none
    signature: signature as string,
    time: Number(tx.blockTime) * 1000,
  };
}

async function step(row: Stored, rpc: Rpc<SolanaRpcApi>, venue: Venue, now: number): Promise<Partial<Stored> | null> {
  if (now < row.notBefore) return null;
  const over = now > row.notAfter + GRACE;

  if (row.status === "pending") {
    // signed and sent by the user's own wallet: find it by its receipt
    const recent = await rpc.getSignaturesForAddress(address(row.wallet), { limit: 50, commitment: "confirmed" }).send();
    for (const s of recent) {
      if (s.err || !s.memo?.endsWith(`caltab:${row.id}`)) continue;
      const fill = await readFill(rpc, s.signature, row, venue);
      if (fill) return { status: "filled", fill };
    }
    return over ? { status: "missed" } : null;
  }

  const signed = row.signed!;
  const [seen] = (await rpc.getSignatureStatuses([signed.signature], { searchTransactionHistory: true }).send()).value;
  if (seen && seen.confirmationStatus !== "processed") {
    const fill = seen.err ? null : await readFill(rpc, signed.signature, row, venue);
    return fill ? { status: "filled", fill } : seen.err ? { status: "missed" } : null;
  }
  // The nonce moved and our transaction is nowhere: the user cancelled.
  const { data } = await fetchNonce(rpc, address(signed.nonceAccount), { commitment: "confirmed" });
  if (data.blockhash !== signed.nonce) return seen ? null : { status: "cancelled", signed: undefined }; // drop the dead bytes
  if (now > row.notAfter) return over ? { status: "missed" } : null;
  const result = await sendIfSimulates(rpc, signed.wire);
  return result.sent && row.status !== "sent" ? { status: "sent" } : null;
}

export async function tick(rows: ReturnType<typeof rowStore>, rpc: Rpc<SolanaRpcApi>, venue: Venue, now = Math.floor(Date.now() / 1000)) {
  for (const row of rows.active()) {
    try {
      const change = await step(row, rpc, venue, now);
      if (change) rows.save(row.id, row.status, change);
    } catch (e) {
      console.error(`row ${row.id}: ${(e as Error).message}`);
    }
  }
}
