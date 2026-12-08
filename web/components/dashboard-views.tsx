"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { link } from "@/components/site";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { startTour } from "@/components/tour";
import { WalletSignIn } from "@/components/wallet-sign-in";
import { TEMPLATE_URL } from "@/lib/site";
import { cn } from "@/lib/utils";
import { api, type Limits, type Settings } from "@/lib/api";
import type { Section } from "@/components/app-sidebar";

/** One read from the API, with its problem if it fails. */
function Load<T>({ read, children }: { read: () => Promise<T>; children: (value: T, reload: () => void) => React.ReactNode }) {
  const [state, setState] = useState<{ value?: T; problem?: string }>({});
  const reload = useCallback(() => void read().then((value) => setState({ value }), (e: Error) => setState({ problem: e.message })), [read]);
  useEffect(reload, [reload]);
  if (state.problem) return <p role="alert" className="text-destructive">{state.problem}</p>;
  if (state.value === undefined) return <p className="text-muted-foreground">Loading…</p>;
  return children(state.value, reload);
}

const time = (ms: number) => `${new Date(ms).toISOString().slice(5, 16).replace("T", " ")} UTC`;
const card = "rounded-2xl border p-4";

function Table({ head, rows, empty }: { head: string[]; rows: React.ReactNode[][]; empty: string }) {
  if (!rows.length) return <p className="text-muted-foreground">{empty}</p>;
  return (
    <div className="overflow-x-auto rounded-2xl border">
      <table className="w-full text-sm whitespace-nowrap tabular-nums">
        <thead className="bg-muted text-left text-muted-foreground">
          <tr>{head.map((h) => <th key={h} className="px-4 py-2 font-medium">{h}</th>)}</tr>
        </thead>
        <tbody>
          {rows.map((cells, i) => (
            <tr key={i} className="border-t">{cells.map((c, j) => <td key={j} className="px-4 py-2.5">{c}</td>)}</tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const overview = () => Promise.all([api.orders(), api.connections(), api.limits()]);

function Overview() {
  return (
    <Load read={overview}>
      {([{ rows }, connections, { policy, today }]) => (
        <dl className="grid gap-4 sm:grid-cols-3">
          {[
            ["Waiting for you", String(rows.filter((r) => r.status === "pending").length), "#orders"],
            ["Connected", `${connections.filter((c) => c.connected).length} of ${connections.length}`, "#connections"],
            ["Used today", `$${today.totalUsd}${policy.perDayUsd === undefined ? "" : ` of $${policy.perDayUsd}`}`, "#limits"],
          ].map(([name, value, href]) => (
            <div key={name} className={card}>
              <dt className="text-sm text-muted-foreground"><a href={href} className={link}>{name}</a></dt>
              <dd className="mt-2 text-3xl font-semibold tracking-tight tabular-nums">{value}</dd>
            </div>
          ))}
        </dl>
      )}
    </Load>
  );
}

function Connections() {
  return (
    <Load read={api.connections}>
      {(list) => (
        <ul data-tour="connections" className="grid gap-4 md:grid-cols-2">
          {list.map((c) => (
            <li key={c.id} className={card}>
              <div className="flex items-center justify-between gap-3">
                <h2 className="font-semibold">{c.name}</h2>
                <span className={c.connected ? "text-sm font-medium text-green" : "text-sm text-muted-foreground"}>{c.connected ? "Connected" : "Not connected"}</span>
              </div>
              <p className="mt-1 text-sm text-muted-foreground">{c.detail}</p>
              {c.id === "sheet" && TEMPLATE_URL && <a href={TEMPLATE_URL} className={cn(buttonVariants({ variant: "outline", size: "sm" }), "mt-3")}>Make a copy of the template</a>}
              <p className="mt-3 text-sm">
                {c.id === "excel" ? <a href="/excel/manifest.xml" className={link}>Download the add-in manifest</a> : <Link href="/get-started" className={link}>How to connect</Link>}
              </p>
            </li>
          ))}
        </ul>
      )}
    </Load>
  );
}

function Orders() {
  return (
    <Load read={api.orders}>
      {({ rows, log }) => (
        <div data-tour="orders" className="space-y-8">
          <Table
            head={["Order", "Window opens", "Signing", "Status"]}
            empty="No orders yet."
            rows={rows.map((r) => [`${r.side === "buy" ? "Buy" : "Sell"} ${r.units} ${r.market} at ${r.limitPrice}`, time(r.notBefore), r.mode, r.status])}
          />
          <section aria-labelledby="log">
            <h2 id="log" className="font-semibold">Log</h2>
            <ul className="mt-2 divide-y text-sm">
              {log.map((l) => (
                <li key={l.at} className="flex flex-wrap justify-between gap-2 py-2">
                  <span>{l.text}</span>
                  <span className="text-muted-foreground tabular-nums">{time(l.at)}</span>
                </li>
              ))}
            </ul>
          </section>
        </div>
      )}
    </Load>
  );
}

function Quick() {
  return (
    <Load read={api.quickTrades}>
      {(list) => (
        <div data-tour="quick" className="space-y-4">
          <p className="text-muted-foreground">Signed once, then one tap runs it. Each holds a small deposit that returns to your wallet.</p>
          <Table
            head={["Button", "Expires", "Deposit"]}
            empty="No quick trades."
            rows={list.map((q) => [`${q.side === "buy" ? "Buy" : "Sell"} ${q.units} ${q.market} at ${q.limitPrice}`, time(q.expires), `${q.depositSol} SOL`])}
          />
        </div>
      )}
    </Load>
  );
}

// an empty box is no limit; 0 allows nothing
const amount = (v: string) => (v.trim() === "" ? undefined : Math.max(0, Number(v)));

function LimitsForm({ policy, used }: { policy: Limits; used: Record<string, number> }) {
  const [day, setDay] = useState(policy.perDayUsd?.toString() ?? "");
  const [markets, setMarkets] = useState(Object.entries(policy.markets ?? {}).map(([market, l]) => ({ market, order: l.perOrderUsd?.toString() ?? "", day: l.perDayUsd?.toString() ?? "" })));
  const [said, setSaid] = useState("");
  const set = (i: number, change: Partial<(typeof markets)[number]>) => setMarkets(markets.map((m, j) => (j === i ? { ...m, ...change } : m)));
  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (markets.some((m) => !/^[A-Z0-9]{1,16}$/.test(m.market))) return setSaid("Give each line a market symbol, like SOL.");
    await api.saveLimits({
      perDayUsd: amount(day),
      markets: Object.fromEntries(markets.map((m) => [m.market, { perOrderUsd: amount(m.order), perDayUsd: amount(m.day) }])),
    });
    setSaid(api.sample ? "Saved in this preview only." : "Saved.");
  }
  const field = (label: string, value: string, change: (v: string) => void, props: React.ComponentProps<"input"> = { type: "number", min: 0, step: "any" }) => (
    <label className="flex flex-col gap-1 text-sm text-muted-foreground">
      {label}
      <Input value={value} onChange={(e) => change(e.target.value)} {...props} />
    </label>
  );
  return (
    <form onSubmit={save} className="max-w-xl space-y-4">
      <p className="text-muted-foreground">Order value in USD, for every source. Empty means no limit; 0 allows nothing.</p>
      {field("All markets, per day", day, setDay)}
      {markets.map((m, i) => (
        <fieldset key={i} className={`${card} grid gap-3 sm:grid-cols-4 sm:items-end`}>
          <legend className="sr-only">Limit for {m.market || "a market"}</legend>
          {field("Market", m.market, (v) => set(i, { market: v.toUpperCase() }), { type: "text" })}
          {field("Per order", m.order, (v) => set(i, { order: v }))}
          {field(`Per day (used $${used[m.market] ?? 0})`, m.day, (v) => set(i, { day: v }))}
          <Button type="button" variant="ghost" onClick={() => setMarkets(markets.filter((_, j) => j !== i))}>Remove</Button>
        </fieldset>
      ))}
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" onClick={() => setMarkets([...markets, { market: "", order: "", day: "" }])}>Add a market</Button>
        <Button type="submit" data-tour="limits">Save limits</Button>
      </div>
      <p role="status" className="text-sm">{said}</p>
    </form>
  );
}

function Watches() {
  return (
    <Load read={api.watches}>
      {(list) => (
        <Table
          head={["Market", "Tells you when", "Last fired", "State"]}
          empty="No watches."
          rows={list.map((w) => [w.market, `${w.condition.replaceAll("_", " ")} ${w.value}`, w.lastFired ? time(w.lastFired) : "never", w.paused ? "paused" : "on"])}
        />
      )}
    </Load>
  );
}

function SettingsForm({ value, reload }: { value: Settings; reload: () => void }) {
  const [said, setSaid] = useState("");
  const save = (change: Partial<Settings>) => api.saveSettings({ ...value, ...change }).then(reload);
  return (
    <div className="max-w-xl space-y-6">
      <WalletSignIn />
      <label className="flex items-center justify-between gap-4">
        Show positions from
        <select value={value.positions} onChange={(e) => save({ positions: e.target.value as Settings["positions"] })} className="rounded-3xl border bg-background px-3 py-2">
          <option value="testnet">testnet</option>
          <option value="mainnet">mainnet (read only)</option>
        </select>
      </label>
      <label className="flex items-center justify-between gap-4">
        Share model values with my AI
        <input type="checkbox" checked={value.shareModelValues} onChange={(e) => save({ shareModelValues: e.target.checked })} className="size-5 accent-blue" />
      </label>
      <p className="text-sm text-muted-foreground">Orders go to devnet only.</p>
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" onClick={startTour}>Replay the tour</Button>
        <Button variant="destructive" onClick={() => confirm("Disconnect everything and delete your data?") && api.deleteData().then(() => setSaid(api.sample ? "This is a preview: there is nothing stored to delete." : "Your data is deleted."))}>
          Disconnect and delete my data
        </Button>
      </div>
      <p role="status" className="text-sm">{said}</p>
    </div>
  );
}

export function View({ section }: { section: Section }) {
  switch (section) {
    case "overview": return <Overview />;
    case "connections": return <Connections />;
    case "orders": return <Orders />;
    case "quick": return <Quick />;
    case "limits": return <Load read={api.limits}>{({ policy, today }) => <LimitsForm policy={policy} used={today.markets} />}</Load>;
    case "watches": return <Watches />;
    case "settings": return <Load read={api.settings}>{(value, reload) => <SettingsForm value={value} reload={reload} />}</Load>;
  }
}
