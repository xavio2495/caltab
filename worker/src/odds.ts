// Odds tab: the user lists prediction-market ids, the worker writes the relay's reading beside
// each one. Read only: nothing here can place an order.
import { LAYOUT as L } from "../template/template.ts";
import type { Cell, Sheets } from "./google.ts";
import type { Relay } from "./orders.ts";

export async function odds(s: Sheets, relay: Relay) {
  const tabs = (await s.meta()).sheets.map((x: any) => x.properties.title);
  if (!tabs.includes("Odds")) return;
  const [ids] = await s.get([L.oddsIds]);
  if (!ids.length) return;
  const out: Cell[][] = [];
  for (let i = 0; i < 50; i++) {
    const id = String(ids[i]?.[0] ?? "").trim();
    let row: Cell[] = ["", "", "", "", ""];
    if (id) {
      try {
        const m = await relay(`/v1/pm/${encodeURIComponent(id)}`);
        // a null price stays empty: it is not a price of zero
        row = [m.status, m.yes ?? "", m.no ?? "", m.question ?? "", m.time / 86_400_000 + 25_569];
      } catch (e) {
        row = [`error: ${(e as Error).message}`, "", "", "", ""];
      }
    }
    out.push(row);
  }
  await s.set([[L.odds, out]]);
}
