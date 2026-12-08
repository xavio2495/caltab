// Audit tab: every filled row, re-read from the chain through the relay and compared with
// what the sheet asked for. Lines are only ever added or re-checked.
import { LAYOUT as L } from "../template/template.ts";
import { ApiError, type Cell, type Sheets } from "./google.ts";
import type { Relay } from "./orders.ts";

/** "verified", or what differs. `want` is the row the relay accepted from this sheet. */
export function verdict(id: string, want: any, got: any, tickUsd: number) {
  if (got.memo !== `caltab:${id}`) return "MISMATCH: receipt does not name this row";
  if (!got.matches || !got.order) return "MISMATCH: the transaction is not this order, or it failed";
  if (!want) return "MISMATCH: this sheet has no record of the order";
  const wrong = ["wallet", "market", "side", "reduceOnly"].filter((k) => got.order[k] !== want[k]);
  if (Math.abs(got.order.units - want.units) > 1e-9) wrong.push("units");
  if (!(Math.abs(got.order.limitPrice - want.limitPrice) < tickUsd)) wrong.push("limit");
  return wrong.length ? `MISMATCH: ${wrong.join(", ")}` : "verified";
}

export async function audit(s: Sheets, relay: Relay, markets: any) {
  const [again, logged, stored, orders] = await s.get([L.reverify, L.audit, L.known, L.orderStatus]);
  const known = JSON.parse(String(stored[0]?.[0] || "{}"));
  const lines = new Map<string, Cell[]>(logged.filter((r) => r[0]).map((r) => [String(r[0]), r]));
  const redo = again[0]?.[0] === true;
  const filled = orders.filter((r) => r[10] === "filled").map((r) => String(r[0]));
  // the explorer link the relay gave with the fill
  const links = new Map(orders.map((r) => [String(r[0]), r[16]]));
  const todo = [...new Set([...(redo ? lines.keys() : []), ...filled.filter((id) => lines.get(id)?.[1] !== "verified")])];
  if (redo) await s.set([[L.reverify, [[false]]]]);
  if (!todo.length) return;

  for (const id of todo) {
    const old = lines.get(id) ?? [id];
    try {
      const got = await relay(`/v1/rows/${id}/audit`);
      const want = known[id];
      const o = got.order ?? {};
      lines.set(id, [
        id, verdict(id, want, got, markets[want?.market]?.tickSizeUsd ?? 0), o.market ?? "", o.side ?? "", o.units ?? "", o.limitPrice ?? "",
        links.get(id) || old[6] || got.signature, got.memo ?? "",
      ]);
    } catch (e) {
      // not a verdict either way: say it could not be checked
      lines.set(id, [id, `not checked: ${(e as ApiError).message}`, ...old.slice(2)]);
    }
  }
  await s.set([[L.audit, [...lines.values()].map((r) => Array.from({ length: 8 }, (_, i) => r[i] ?? ""))]]);
}
