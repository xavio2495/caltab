"use client";

// The console's panels. The overview shows each in short; a section page shows its own in full.
import { useState } from "react";
import { PriceCard } from "@/components/dash/chart";
import { clock, fillLink, Grid, orderLink, Panel, signed, sourceOf, status, tone, usd } from "@/components/dash/parts";
import { link } from "@/components/site";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { api } from "@/lib/api";
import { useLive } from "@/lib/live";
import { cn } from "@/lib/utils";

const OPEN = ["pending", "signed", "sent"];
const more = (href: string) => <a href={href} className={link}>all</a>;

/** The markets held, ordered or watched; the two largest when there are none. */
function useMarkets() {
  const { state, rows, watches } = useLive();
  const wanted = [...(state?.account?.positions ?? []), ...(rows ?? []), ...(watches ?? [])].map((x) => x.market);
  const all = Object.keys(state?.markets ?? {});
  const mine = [...new Set(wanted)].filter((m) => all.includes(m));
  return { mine: [...new Set([...mine, ...["SOL", "BTC", "ETH"].filter((m) => all.includes(m))])].slice(0, Math.max(4, mine.length)), all };
}

function Charts({ symbols }: { symbols: string[] }) {
  const { state, history } = useLive();
  return (
    <div className="grid grid-cols-[repeat(auto-fit,minmax(15rem,1fr))] gap-3">
      {state ? symbols.map((s) => <PriceCard key={s} symbol={s} market={state.markets[s]} points={history[s] ?? []} />) : [0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-36" />)}
    </div>
  );
}

function Positions() {
  const { state } = useLive();
  return (
    <Panel title="Positions" side={state && `as of ${clock(state.asOf).slice(6)} UTC`}>
      <Grid
        head={["Market", "Size", "Entry", "Mark", "uPnL", "Funding", "Next funding"]}
        empty="No open positions."
        rows={state && (state.account?.positions ?? []).map((p) => {
          const m = state.markets[p.market];
          return [p.market, p.size ?? "–", usd(p.entry), usd(p.mark), <span key="p" className={tone(p.unrealizedPnl)}>{signed(p.unrealizedPnl)}</span>, m?.fundingRatePct == null ? "–" : `${m.fundingRatePct.toFixed(4)}%`, m ? `${clock(m.nextFundingTime).slice(6)} UTC` : "–"];
        })}
      />
    </Panel>
  );
}

function Upcoming() {
  const { rows, at } = useLive();
  return (
    <Panel title="Upcoming windows" side={more("#orders")}>
      <Grid
        head={["Order", "Opens (UTC)", "From", "Status"]}
        empty="Nothing waiting."
        rows={rows?.filter((r) => OPEN.includes(r.status) && r.mode !== "tap" && (r.notAfter > at || r.status === "pending")).sort((a, b) => a.notBefore - b.notBefore).slice(0, 6).map((r) => [orderLink(r), clock(r.notBefore), sourceOf(r), status(r.status)])}
      />
    </Panel>
  );
}

function BySource() {
  const { rows } = useLive();
  const groups = rows && Object.entries(Object.groupBy(rows, sourceOf));
  const count = (list: typeof rows, s: string[]) => list!.filter((r) => s.includes(r.status)).length || "–";
  return (
    <Panel title="Orders by source" side={more("#orders")}>
      <Grid head={["Source", "Waiting", "Signed", "Filled", "Missed", "All"]} empty="No orders yet." rows={groups?.map(([name, list]) => [name, count(list, ["pending"]), count(list, ["signed", "sent"]), count(list, ["filled"]), count(list, ["missed"]), list!.length])} />
    </Panel>
  );
}

function Fills({ full = false }: { full?: boolean }) {
  const { rows } = useLive();
  return (
    <Panel title="Recent fills" side={!full && more("#orders")}>
      <Grid
        head={["Time (UTC)", "Order", "Price", "Fee", "Transaction"]}
        empty="No fills yet."
        rows={rows?.filter((r) => r.fill).sort((a, b) => b.fill!.time - a.fill!.time).slice(0, full ? 100 : 6).map((r) => [clock(r.fill!.time), orderLink(r), usd(r.fill!.price), usd(r.fill!.fee, 3), fillLink(r)])}
      />
    </Panel>
  );
}

function Usage() {
  const { limits } = useLive();
  const lines = limits && [
    ["All markets", limits.today.totalUsd, limits.policy.perDayUsd] as const,
    ...Object.entries(limits.policy.markets ?? {}).map(([m, l]) => [m, limits.today.markets[m] ?? 0, l.perDayUsd] as const),
  ];
  return (
    <Panel title="Limits used today" side={<a href="#limits" className={link}>edit</a>}>
      <ul className="space-y-3 p-3 text-[13px] tabular-nums">
        {lines ? lines.map(([name, used, cap]) => (
          <li key={name}>
            <p className="flex justify-between gap-2"><span>{name}</span><span className="text-muted-foreground">{usd(used, 0)}{cap === undefined ? ", no limit" : ` of ${usd(cap, 0)}`}</span></p>
            <div aria-hidden className="mt-1 h-1.5 overflow-hidden rounded-full bg-muted">
              <div className={cn("h-full", cap !== undefined && used >= cap ? "bg-destructive" : "bg-foreground")} style={{ width: `${cap ? Math.min(100, (used / cap) * 100) : 0}%` }} />
            </div>
          </li>
        )) : <Skeleton className="h-10" />}
      </ul>
    </Panel>
  );
}

function Health() {
  const { connections } = useLive();
  return (
    <Panel title="Connection health" side={<a href="#connections" className={link}>manage</a>}>
      <Grid
        head={["Connection", "State", "Last refresh", "Problem"]}
        empty="Nothing connected yet."
        rows={connections?.map((c) => [
          { sheet: "Google Sheet", calendar: "Google Calendar", notion: "Notion page" }[c.kind],
          <span key="s" className={c.status === "active" ? "text-green" : c.status === "error" ? "text-destructive" : "text-muted-foreground"}>{c.status === "active" ? "connected" : c.status === "pending" ? "waiting for code" : "problem"}</span>,
          (c.lastTickAt ?? c.checkedAt) ? `${clock((c.lastTickAt ?? c.checkedAt)!)} UTC` : "–",
          <span key="e" className="block max-w-56 truncate" title={c.error}>{c.error || "–"}</span>,
        ])}
      />
    </Panel>
  );
}

function Stats() {
  const { rows, state, limits, connections } = useLive();
  const positions = state?.account?.positions ?? [];
  const sum = (f: (p: (typeof positions)[number]) => number) => positions.reduce((n, p) => n + f(p), 0);
  const pnl = sum((p) => p.unrealizedPnl ?? 0);
  const items: [string, React.ReactNode, string][] = [
    ["Waiting for you", rows?.filter((r) => r.status === "pending").length, "#orders"],
    ["Signed and live", rows?.filter((r) => (r.status === "signed" || r.status === "sent") && r.mode !== "tap").length, "#orders"],
    ["Open notional", state && usd(sum((p) => Math.abs((p.size ?? 0) * (p.mark ?? 0)))), "#markets"],
    ["Unrealised PnL", state && <span className={tone(pnl)}>{signed(pnl)}</span>, "#markets"],
    ["Used today", limits && usd(limits.today.totalUsd, 0), "#limits"],
    ["Connections", connections && `${connections.filter((c) => c.status === "active").length}/${connections.length} connected`, "#connections"],
  ];
  return (
    <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border bg-border sm:grid-cols-3 xl:grid-cols-6">
      {items.map(([name, value, href]) => (
        <div key={name} className="bg-card px-3 py-2">
          <dt className="text-xs text-muted-foreground"><a href={href} className="hover:underline">{name}</a></dt>
          <dd className="text-lg font-semibold tracking-tight tabular-nums">{value ?? <Skeleton className="my-1 h-5 w-16" />}</dd>
        </div>
      ))}
    </dl>
  );
}

export function Overview() {
  const { mine } = useMarkets();
  return (
    <>
      <Stats />
      <Charts symbols={mine} />
      <div className="grid gap-3 xl:grid-cols-2">
        <Positions />
        <Upcoming />
        <BySource />
        <Fills />
        <Health />
        <Usage />
      </div>
    </>
  );
}

export function Markets() {
  const { state } = useLive();
  const { all } = useMarkets();
  return (
    <>
      <Positions />
      <Charts symbols={all.slice(0, 12)} />
      <Panel title="All markets" side={state && `${all.length} listed`}>
        <Grid
          head={["Market", "Mark", "Index", "Funding", "Next funding", "State"]}
          empty="No markets."
          rows={state && all.map((s) => {
            const m = state.markets[s];
            return [s, usd(m.mark), usd(m.index), m.fundingRatePct === null ? "–" : `${m.fundingRatePct.toFixed(4)}%`, `${clock(m.nextFundingTime).slice(6)} UTC`, m.status];
          })}
        />
      </Panel>
    </>
  );
}

export function Orders() {
  const { rows, events } = useLive();
  const [only, setOnly] = useState("All");
  const sources = ["All", ...new Set((rows ?? []).map(sourceOf))];
  const shown = rows?.filter((r) => only === "All" || sourceOf(r) === only).sort((a, b) => b.notBefore - a.notBefore);
  return (
    <>
      <BySource />
      <div className="flex flex-wrap gap-1.5">
        {sources.map((s) => <Button key={s} size="sm" variant={only === s ? "default" : "outline"} aria-pressed={only === s} onClick={() => setOnly(s)}>{s}</Button>)}
      </div>
      <div className="grid gap-3 2xl:grid-cols-[3fr_1fr]">
        <Panel title="Orders" data-tour="orders" side={shown && `${shown.length}`}>
          <Grid
            head={["Order", "From", "Signing", "Opens (UTC)", "Closes (UTC)", "Status", "Fill", "Transaction"]}
            empty="No orders yet."
            rows={shown?.map((r) => [orderLink(r), sourceOf(r), r.mode, clock(r.notBefore), clock(r.notAfter), status(r.status), r.fill ? usd(r.fill.price) : "–", fillLink(r)])}
          />
        </Panel>
        <Panel title="Log">
          <ul className="max-h-[32rem] divide-y overflow-y-auto text-[13px]">
            {events?.map((e, i) => (
              <li key={i} className="px-3 py-1.5">
                <span className="mr-2 text-xs text-muted-foreground tabular-nums">{clock(e.at)}</span>
                {e.text}
              </li>
            ))}
            {!events?.length && <li className="px-3 py-4 text-muted-foreground">{events ? "Nothing yet." : "Loading…"}</li>}
          </ul>
        </Panel>
      </div>
      <Fills full />
    </>
  );
}

export function Quick() {
  const { rows } = useLive();
  const [page, setPage] = useState<{ url: string; note: string }>();
  const [problem, setProblem] = useState("");
  return (
    <Panel title="Quick trades" data-tour="quick" side="signed once, run with one tap">
      <Grid
        head={["Button", "From", "Expires (UTC)", "Status", "Transaction"]}
        empty="No quick trades. Make one from an order's own page."
        rows={rows?.filter((r) => r.mode === "tap").map((r) => [orderLink(r), sourceOf(r), clock(r.notAfter), status(r.status), fillLink(r)])}
      />
      <div className="space-y-2 border-t p-3 text-[13px]">
        <p className="text-muted-foreground">Each holds a small deposit that returns to your wallet.</p>
        {page ? (
          <p>{page.url && <a href={page.url} className={link}>Open your tap page</a>} <span className="text-muted-foreground">{page.note}</span></p>
        ) : (
          <Button size="sm" variant="outline" onClick={() => api.quickPage().then(setPage, (e: Error) => setProblem(e.message))}>Show my tap page</Button>
        )}
        <p role="alert" className="text-destructive">{problem}</p>
      </div>
    </Panel>
  );
}

export function Watches() {
  const { watches, state } = useLive();
  return (
    <>
      <Panel title="Watches" side="they tell you; they never trade by themselves">
        <Grid
          head={["Market", "Tells you when", "Level", "Mark now", "Away", "Last fired (UTC)", "State"]}
          empty="No watches. Add one from your sheet, Notion page or AI."
          rows={watches?.map((w) => {
            const mark = state?.markets[w.market]?.mark;
            const priced = w.condition.startsWith("price") && mark != null;
            return [w.market, w.condition.replaceAll("_", " "), w.condition === "time" ? clock(w.value) : w.value, usd(mark), priced ? `${(((w.value - mark) / mark) * 100).toFixed(2)}%` : "–", w.lastFired ? clock(w.lastFired) : "never", w.paused ? "paused" : "on"];
          })}
        />
      </Panel>
      <Charts symbols={[...new Set((watches ?? []).map((w) => w.market))].filter((m) => state?.markets[m])} />
    </>
  );
}

export { Usage };
