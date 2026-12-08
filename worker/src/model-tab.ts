// The ModelCells tab (not "Model", which is often the user's own): named cells the worker computes itself, so no cell of it is ever flipped.
import { TEMPLATES } from "../template/gallery.ts";
import { LAYOUT as L } from "../template/template.ts";
import { model, run } from "./engine.ts";
import type { Cell, Sheets, Write } from "./google.ts";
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

/** Writes a chosen template into an empty ModelCells; the choice is cleared either way. */
export async function loadTemplate(s: Sheets, choice: string) {
  const name = choice.trim().toLowerCase();
  const tabs = (await s.meta()).sheets.map((x: any) => x.properties.title);
  const rows = Object.hasOwn(TEMPLATES, name) ? TEMPLATES[name] : null;
  let note = `loaded "${name}": see ModelCells`;
  if (!rows) note = `no template "${choice}": choose ${Object.keys(TEMPLATES).join(", ")}`;
  else if (!tabs.includes("ModelCells")) note = "there is no ModelCells tab here yet";
  // formulas too: a cell showing an empty text is still the user's
  else if ((await s.get([L.model], "FORMULA"))[0].some((r) => r.some((v) => v !== ""))) note = "ModelCells is not empty: clear A2:G201, then choose again";
  const writes: Write[] = [[L.template, [[""]]], [L.templateNote, [[note]]]];
  // one write, so the choice is never cleared without the model
  if (note.startsWith("loaded")) writes.push([`ModelCells!A2:G${rows!.length + 1}`, rows!]);
  await s.set(writes);
}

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
