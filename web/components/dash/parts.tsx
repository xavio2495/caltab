import { link } from "@/components/site";
import { Skeleton } from "@/components/ui/skeleton";
import type { Row } from "@/lib/api";
import { tx } from "@/lib/site";
import { cn } from "@/lib/utils";

export const usd = (n: number | null | undefined, digits = 2) => (n === null || n === undefined ? "–" : `$${n.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits })}`);
export const signed = (n: number | null | undefined) => (n === null || n === undefined ? "–" : `${n < 0 ? "−" : "+"}${usd(Math.abs(n))}`);
export const tone = (n: number | null | undefined) => (!n ? "" : n > 0 ? "text-green" : "text-destructive");
export const clock = (ms: number) => new Date(ms).toISOString().slice(5, 16).replace("T", " ");
export const words = (r: Row) => `${r.side === "buy" ? "Buy" : "Sell"} ${r.units} ${r.market} at ${r.limitPrice}`;
export const orderLink = (r: Row) => (r.link ? <a href={r.link} className={link}>{words(r)}</a> : words(r));
export const fillLink = (r: Row) =>
  r.fill && r.fill.signature !== "sample" ? <a href={r.fill.url ?? tx(r.fill.signature)} className={link}>{r.fill.signature.slice(0, 6)}…</a> : "–";

export const SOURCES: Record<string, string> = { sheet: "Sheets", excel: "Excel", calendar: "Calendar", notion: "Notion", dashboard: "Dashboard", ai: "AI", quick: "Quick trades", watch: "Watches" };
export const sourceOf = (r: Row) => SOURCES[r.surface ?? ""] ?? (r.mode === "tap" ? "Quick trades" : "Other");

const STATUS: Record<string, string> = { filled: "text-green", missed: "text-destructive", pending: "text-foreground font-medium" };
export const status = (s: string) => <span className={STATUS[s]}>{s}</span>;

/** A titled box of the console. */
export function Panel({ title, side, className, children, ...rest }: { title: string; side?: React.ReactNode } & React.ComponentProps<"section">) {
  return (
    <section className={cn("min-w-0 rounded-xl border bg-card", className)} {...rest}>
      <header className="flex items-center justify-between gap-3 border-b px-3 py-2">
        <h2 className="text-sm font-semibold">{title}</h2>
        <div className="text-xs text-muted-foreground">{side}</div>
      </header>
      {children}
    </section>
  );
}

/** A tight table; skeleton rows until the data is there. */
export function Grid({ head, rows, empty }: { head: string[]; rows?: React.ReactNode[][]; empty: string }) {
  if (!rows) return <div className="space-y-2 p-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-4" />)}</div>;
  if (!rows.length) return <p className="px-3 py-4 text-sm text-muted-foreground">{empty}</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-[13px] whitespace-nowrap tabular-nums">
        <thead className="text-left text-xs text-muted-foreground">
          <tr>{head.map((h) => <th key={h} className="px-3 py-1.5 font-normal">{h}</th>)}</tr>
        </thead>
        <tbody>
          {rows.map((cells, i) => (
            <tr key={i} className="border-t hover:bg-muted/50">{cells.map((c, j) => <td key={j} className="px-3 py-1.5">{c}</td>)}</tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
