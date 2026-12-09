"use client";

// The console's pages. The overview is one read of its own; each other page reads what it shows.
import Link from "next/link";
import { useState } from "react";
import { PriceCard } from "@/components/dash/chart";
import { clock, fillLink, Grid, orderLink, Panel, Problem, signed, SOURCES, sourceOf, status, to, tone, usd } from "@/components/dash/parts";
import { link } from "@/components/site";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { Limits, Row, State, Today } from "@/lib/api";
import { useEvents, useHistory, useOverview, usePrices, useQuickPage, useReceipts, useRows, useSource, useWatches } from "@/lib/live";
import { cn } from "@/lib/utils";

function Charts({ state, symbols }: { state?: State; symbols: string[] }) {
  const listed = state ? symbols.filter((s) => state.markets[s]).slice(0, 10) : [];
  // all of them in one read
  const history = useHistory(listed).data;
  return (
    <div className="grid grid-cols-[repeat(auto-fit,minmax(15rem,1fr))] gap-4">
      {state ? listed.map((s) => <PriceCard key={s} symbol={s} market={state.markets[s]} asOf={state.asOf} past={history?.[s]} />) : [0, 1, 2].map((i) => <Skeleton key={i} className="h-36" />)}
    </div>
  );
}

function Positions({ state }: { state?: State }) {
  return (
    <Panel title="Positions" flush side={state && `${clock(state.asOf).slice(6)} UTC`}>
      <Grid
        head={["Market", "Size", "Entry", "Mark", "uPnL", "Funding"]}
        empty="No open positions."
        rows={state && (state.account?.positions ?? []).map((p) => {
          const rate = state.markets[p.market]?.fundingRatePct;
          return [p.market, p.size ?? "–", usd(p.entry), usd(p.mark), <span key="p" className={tone(p.unrealizedPnl)}>{signed(p.unrealizedPnl)}</span>, rate == null ? "–" : `${rate.toFixed(4)}%`];
        })}
      />
    </Panel>
  );
}

function Fills({ rows, side }: { rows?: Row[]; side?: React.ReactNode }) {
  return (
    <Panel title="Recent fills" flush side={side}>
      <Grid
        head={["Time (UTC)", "Order", "Price", "Fee", "Transaction"]}
        empty="No fills yet."
        rows={rows?.filter((r) => r.fill).sort((a, b) => b.fill!.time - a.fill!.time).map((r) => [clock(r.fill!.time), orderLink(r), usd(r.fill!.price), usd(r.fill!.fee, 3), fillLink(r)])}
      />
    </Panel>
  );
}

export function Usage({ limits }: { limits?: { policy: Limits; today: Today } }) {
  const lines = limits && [
    ["All markets", limits.today.totalUsd, limits.policy.perDayUsd] as const,
    ...Object.entries(limits.policy.markets ?? {}).map(([m, l]) => [m, limits.today.markets[m] ?? 0, l.perDayUsd] as const),
  ];
  return (
    <Panel title="Used today" side={to("limits", "limits")}>
      <ul className="space-y-3 text-sm tabular-nums">
        {lines ? lines.map(([name, used, cap]) => (
          <li key={name}>
            <p className="flex justify-between gap-2"><span>{name}</span><span className="text-muted-foreground">{usd(used, 0)}{cap === undefined ? "" : ` of ${usd(cap, 0)}`}</span></p>
            <div aria-hidden className="mt-1 h-1.5 overflow-hidden rounded-full bg-muted">
              <div className={cn("h-full", cap !== undefined && used >= cap ? "bg-destructive" : "bg-foreground")} style={{ width: `${cap ? Math.min(100, (used / cap) * 100) : 0}%` }} />
            </div>
          </li>
        )) : <Skeleton className="h-10" />}
      </ul>
    </Panel>
  );
}

const KIND = { sheet: "Google Sheets", calendar: "Google Calendar", notion: "Notion" };

export function Overview() {
  const { data: o, error } = useOverview();
  const prices = usePrices();
  const state = prices.data;
  const positions = state?.account?.positions ?? [];
  const sum = (f: (p: (typeof positions)[number]) => number) => positions.reduce((n, p) => n + f(p), 0);
  const pnl = sum((p) => p.unrealizedPnl ?? 0);
  const symbols = [...new Set([...positions, ...(o?.next ?? []), ...(o?.fills ?? [])].map((x) => x.market).concat("SOL", "BTC", "ETH"))].slice(0, 4);
  const stats: [string, React.ReactNode][] = [
    ["Waiting", o && (o.rows.byStatus.pending ?? 0)],
    ["Signed", o && (o.rows.byStatus.signed ?? 0) + (o.rows.byStatus.sent ?? 0)],
    ["Open notional", state && usd(sum((p) => Math.abs((p.size ?? 0) * (p.mark ?? 0))))],
    ["Unrealised PnL", state && <span className={tone(pnl)}>{signed(pnl)}</span>],
    ["Used today", o && usd(o.limits.today.totalUsd, 0)],
    ["Watches", o && o.watches.total - o.watches.paused],
  ];
  return (
    <>
      <Problem of={[error, prices.error]} />
      <dl className="grid grid-cols-2 gap-4 sm:grid-cols-3 xl:grid-cols-6">
        {stats.map(([name, value]) => (
          <Card key={name} size="sm">
            <CardContent>
              <dt className="text-xs text-muted-foreground">{name}</dt>
              <dd className="text-lg font-semibold tracking-tight tabular-nums">{value ?? <Skeleton className="my-1 h-5 w-16" />}</dd>
            </CardContent>
          </Card>
        ))}
      </dl>
      <Charts state={state} symbols={symbols} />
      <div className="grid gap-4 xl:grid-cols-2">
        <Positions state={state} />
        <Panel title="Next" flush side={to("orders", "orders")}>
          <Grid head={["Order", "Opens (UTC)", "From", "Status"]} empty="Nothing waiting." rows={o?.next.map((r) => [orderLink(r), clock(r.notBefore), sourceOf(r), status(r.status)])} />
        </Panel>
        <Fills rows={o?.fills} side={to("orders", "orders")} />
        <Panel title="Orders by source" flush>
          <Grid head={["Source", "Orders"]} empty="No orders yet." rows={o && Object.entries(o.rows.bySurface).map(([from, n]) => [SOURCES[from] ?? "Other", n])} />
        </Panel>
        <Panel title="Connections" flush side={to("connections", "manage")}>
          <Grid
            head={["Tool", "State", "Last refresh (UTC)"]}
            empty="Nothing connected."
            rows={o?.connections.map((c) => [KIND[c.kind], <span key="s" title={c.error} className={c.status === "active" ? "text-green" : c.status === "error" ? "text-destructive" : "text-muted-foreground"}>{c.status === "active" ? "connected" : c.status === "pending" ? "waiting for code" : "problem"}</span>, c.lastTickAt ? clock(c.lastTickAt) : "–"])}
          />
        </Panel>
        <Usage limits={o?.limits} />
      </div>
    </>
  );
}

/** Downloads from the signed-in account; a demo has nothing to download. */
function Export({ what }: { what: ("orders" | "fills" | "positions")[] }) {
  const { source } = useSource();
  const style = buttonVariants({ variant: "outline", size: "sm" });
  return (
    <div className="flex flex-wrap gap-2">
      {what.map((name) =>
        source.sample ? (
          <Button key={name} variant="outline" size="sm" disabled title="Sign in to export">Export {name} (CSV)</Button>
        ) : (
          <a key={name} href={`/api/export?what=${name === "orders" ? "rows" : name}&format=csv`} download={`caltab-${name}.csv`} className={style}>Export {name} (CSV)</a>
        ),
      )}
    </div>
  );
}

/** Orders and their receipts are two pages of one section. */
function OrderPages({ on }: { on: "orders" | "receipts" }) {
  return (
    <Tabs value={on}>
      <TabsList>
        <TabsTrigger value="orders" nativeButton={false} render={<Link href="/app/orders" />}>Orders</TabsTrigger>
        <TabsTrigger value="receipts" nativeButton={false} render={<Link href="/app/orders/receipts" />}>Receipts</TabsTrigger>
      </TabsList>
    </Tabs>
  );
}

export function Receipts() {
  const { data, error } = useReceipts();
  // the price guard is one of an order's terms, so the order says whether it has it
  const guarded = new Set(useRows().data?.filter((r) => r.pyth).map((r) => r.id));
  return (
    <>
      <OrderPages on="receipts" />
      <Problem of={[error]} />
      <Panel title="Receipts" flush>
        <Grid
          head={["Order", "From", "Status", "Fill", "Memo", "Bond", "Price guard", "On chain", ""]}
          empty="Nothing has traded yet."
          rows={data?.map((r) => {
            const name = `${r.side === "buy" ? "Buy" : "Sell"} ${r.units} ${r.market}`;
            return [
              r.link ? <a key="o" href={r.link} className={link}>{name}</a> : name,
              SOURCES[r.surface ?? ""] ?? "Other",
              status(r.status),
              r.fill ? usd(r.fill.price) : "–",
              r.memo,
              r.duty ? `${r.duty.state}, ${Number(r.duty.payout) / 1e9} SOL` : "–",
              guarded.has(r.id) ? "Pyth, 2%" : "–",
              r.tx ? <a key="t" href={r.tx} className={link}>explorer</a> : "–",
              r.claimLink ? <a key="c" href={r.claimLink} className={buttonVariants({ size: "sm" })}>Claim</a> : null,
            ];
          })}
        />
      </Panel>
    </>
  );
}

export function Markets() {
  const { data: state, error } = usePrices();
  const all = Object.keys(state?.markets ?? {});
  const held = (state?.account?.positions ?? []).map((p) => p.market);
  return (
    <>
      <Problem of={[error]} />
      <Charts state={state} symbols={[...new Set([...held, ...["SOL", "BTC", "ETH"]])]} />
      <Export what={["positions"]} />
      <Positions state={state} />
      <Panel title="All markets" flush side={state && `${all.length}`}>
        <Grid
          head={["Market", "Mark", "Index", "Funding", "Next funding (UTC)", "State"]}
          empty="No markets."
          rows={state && all.map((s) => {
            const m = state.markets[s];
            return [s, usd(m.mark), usd(m.index), m.fundingRatePct === null ? "–" : `${m.fundingRatePct.toFixed(4)}%`, clock(m.nextFundingTime).slice(6), m.status];
          })}
        />
      </Panel>
    </>
  );
}

export function Orders() {
  const { data: rows, error } = useRows();
  const events = useEvents();
  const [only, setOnly] = useState("All");
  const sources = ["All", ...new Set((rows ?? []).map(sourceOf))];
  const shown = rows?.filter((r) => only === "All" || sourceOf(r) === only).sort((a, b) => b.notBefore - a.notBefore);
  return (
    <>
      <Problem of={[error, events.error]} />
      <div className="flex flex-wrap items-center justify-between gap-4">
        <OrderPages on="orders" />
        <Export what={["orders", "fills"]} />
      </div>
      <Tabs value={only} onValueChange={setOnly}>
        <TabsList className="max-w-full justify-start overflow-x-auto">
          {sources.map((s) => <TabsTrigger key={s} value={s}>{s}</TabsTrigger>)}
        </TabsList>
      </Tabs>
      <Panel title="Orders" flush data-tour="orders" side={shown && `${shown.length}`}>
        <Grid
          head={["Order", "From", "Signing", "Opens (UTC)", "Closes (UTC)", "Status", "Fill", "Transaction"]}
          empty="No orders yet."
          rows={shown?.map((r) => [orderLink(r), sourceOf(r), r.mode, clock(r.notBefore), clock(r.notAfter), status(r.status), r.fill ? usd(r.fill.price) : "–", fillLink(r)])}
        />
      </Panel>
      <div className="grid items-start gap-4 xl:grid-cols-2">
        <Fills rows={shown} />
        <Panel title="Log" flush>
          <Grid head={["Time (UTC)", "What happened"]} empty="Nothing yet." rows={events.data?.map((e) => [clock(e.at), <span key="t" className="whitespace-normal">{e.text}</span>])} />
        </Panel>
      </div>
    </>
  );
}

export function Quick() {
  const { data: rows, error } = useRows();
  const page = useQuickPage();
  return (
    <>
      <Problem of={[error, page.error]} />
      <Panel title="Quick trades" flush data-tour="quick" side={page.data?.url && <a href={page.data.url} className={link}>tap page</a>}>
        <Grid
          head={["Button", "From", "Expires (UTC)", "Status", "Transaction"]}
          empty="None yet. Make one from an order's page."
          rows={rows?.filter((r) => r.mode === "tap").map((r) => [orderLink(r), sourceOf(r), clock(r.notAfter), status(r.status), fillLink(r)])}
        />
      </Panel>
    </>
  );
}

export function Watches() {
  const { data: watches, error } = useWatches();
  const { data: state } = usePrices();
  return (
    <>
      <Problem of={[error]} />
      <Panel title="Watches" flush side="they never trade">
        <Grid
          head={["Market", "Tells you when", "Level", "Mark", "Away", "Last fired (UTC)", "State"]}
          empty="No watches. Add one from your sheet, Notion or AI."
          rows={watches?.map((w) => {
            const mark = state?.markets[w.market]?.mark;
            const priced = w.condition.startsWith("price") && mark != null;
            return [w.market, w.condition.replaceAll("_", " "), w.condition === "time" ? clock(w.value) : w.value, usd(mark), priced ? `${(((w.value - mark) / mark) * 100).toFixed(2)}%` : "–", w.lastFired ? clock(w.lastFired) : "never", status(w.paused ? "paused" : "on")];
          })}
        />
      </Panel>
      <Charts state={state} symbols={[...new Set((watches ?? []).map((w) => w.market))]} />
    </>
  );
}

