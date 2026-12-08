// Quick-trade buttons: orders signed ahead of time that only go out when tapped. The page has its own
// key, because a tap trades and the row links sit in the sheet, the calendar and the calendar feed.
import { createHmac, timingSafeEqual } from "node:crypto";
import type { Rpc, SolanaRpcApi } from "@solana/kit";
import { RowError, type rowStore } from "./rows.ts";
import { sendIfSimulates } from "./send.ts";

/** A signed order someone else could trigger should not live long. */
export const MAX_TAP_SECONDS = 86_400;
/** How long a tapped order is resent before its button comes back. A tap means now, not later. */
export const TAP_SECONDS = 60;

export function quickTrade(linkSecret: string, publicUrl: string, rows: ReturnType<typeof rowStore>, version = "1", tenant = "") {
  // a new version retires the old address without touching the row links
  const key = createHmac("sha256", linkSecret).update(`quick-trade:${version}${tenant && `:${tenant}`}`).digest("base64url");
  const check = (given: string) => {
    const [want, got] = [Buffer.from(key), Buffer.from(given)];
    if (got.length !== want.length || !timingSafeEqual(got, want)) throw new RowError(404, "no such page");
  };
  return {
    url: `${publicUrl}/quick?${tenant && `t=${tenant}&`}k=${key}`,
    note: "anyone with this link can send your signed quick-trade orders: keep it on your own phone, and never put it in a sheet or calendar",
    check,
    list(k: string, mark: (market: string) => number | undefined) {
      check(k);
      return rows.taps().map((r) => ({
        id: r.id, status: r.status, wallet: r.wallet, market: r.market, side: r.side, units: r.units, limit: r.limit,
        notBefore: r.notBefore, notAfter: r.notAfter, reduceOnly: r.reduceOnly, mark: mark(r.market) ?? null, key: r.key,
      }));
    },
    async tap(k: string, id: string, rpc: Rpc<SolanaRpcApi> | null, now = Math.floor(Date.now() / 1000)) {
      check(k);
      const row = rows.get(id);
      if (!row || row.mode !== "tap") throw new RowError(404, "no such button");
      // a second tap while the first is on its way changes nothing
      if (row.status === "sent") return { status: "sent", signature: row.signed!.signature, message: "already sent, watching" };
      if (row.status !== "signed") throw new RowError(409, `this button is ${row.status}`);
      if (now < row.notBefore) throw new RowError(409, "its window has not opened yet");
      if (now > row.notAfter) throw new RowError(409, "its window is over");
      if (!rpc) throw new RowError(409, "no testnet venue");
      const over = rows.overPolicy(row, now);
      if (over) throw new RowError(409, over);
      // recorded first: if the answer is lost, the watcher still follows the order
      if (!rows.save(id, "signed", { status: "sent", tappedAt: now }, row.v)) throw new RowError(409, "the order changed; reload");
      const result = await sendIfSimulates(rpc, row.signed!.wire).catch(() => null);
      // an error can come after the broadcast left, so the row stays "sent" and the watcher finds out
      if (!result) return { status: "sent", signature: row.signed!.signature, message: "may have been sent, watching" };
      if (!result.sent) {
        rows.save(id, "sent", { status: "signed", tappedAt: undefined }, row.v);
        throw new RowError(409, "not sent: the network refused it in simulation (the price may be past your limit)");
      }
      return { status: "sent", signature: row.signed!.signature, message: "sent, watching" };
    },
  };
}
