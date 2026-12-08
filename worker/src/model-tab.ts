// The ModelCells tab (not "Model", which is often the user's own): named cells the worker computes itself, so no cell of it is ever flipped.
import { LAYOUT as L } from "../template/template.ts";
import { model, run } from "./engine.ts";
import type { Cell, Sheets } from "./google.ts";
import type { Relay } from "./orders-core.ts";
import type { HedgeResult, ModelCell } from "./surface.ts";

/** One row, columns A to G, as a model cell; a value may itself be a sheet formula's result. */
const cellOf = ([name, role, value, formula, market, kind, bump]: Cell[]): ModelCell => ({
  name: String(name ?? ""),
  role: (["driver", "target", "hedge"].includes(String(role)) ? String(role) : "line") as ModelCell["role"],
  ...(typeof value === "number" ? { value } : {}),
  ...(typeof formula === "string" && formula ? { formula } : typeof formula === "number" ? { value: formula } : {}),
  market: String(market ?? ""),
  kind: kind === "binary" ? "binary" : "continuous",
  ...(typeof bump === "number" ? { bump } : {}),
});

export async function modelTab(s: Sheets, markets: any, relay: Relay): Promise<HedgeResult[]> {
  const tabs = (await s.meta()).sheets.map((x: any) => x.properties.title);
  if (!tabs.includes("ModelCells")) return [];
  const [rows] = await s.get([L.model]);
  if (!rows.some((r) => r[0])) return [];
  const cells = rows.map(cellOf);
  const out: Cell[][] = Array.from({ length: 200 }, () => ["", "", "", "", "", ""]);
  let hedges: HedgeResult[] = [];
  try {
    const m = model(cells);
    hedges = await run(cells, markets, (market) => relay(`/v1/book/${market}`));
    cells.forEach((c, i) => {
      if (!c.name) return;
      try {
        out[i][0] = m.value(c.name);
      } catch (e) {
        out[i][5] = (e as Error).message;
      }
      const h = hedges.find((x) => x.driver === c.name);
      if (h) out[i].splice(1, 5, h.units ?? "", h.notional ?? "", h.avgFill ?? "", h.residual ?? "", h.status);
    });
  } catch (e) {
    out[0][5] = (e as Error).message;
  }
  await s.set([[L.modelResults, out]]);
  return hedges;
}
