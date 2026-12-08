"use client";

import { useState } from "react";
import { Connections } from "@/components/connections";
import { card, Load, Table, time } from "@/components/dashboard-parts";
import { SettingsView } from "@/components/settings";
import { link } from "@/components/site";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { api, type Limits, type Row } from "@/lib/api";
import type { Section } from "@/components/app-sidebar";

const words = (r: Row) => `${r.side === "buy" ? "Buy" : "Sell"} ${r.units} ${r.market} at ${r.limitPrice}`;
const linked = (r: Row) => (r.link ? <a href={r.link} className={link}>{words(r)}</a> : words(r));

const overview = () => Promise.all([api.rows(), api.connections(), api.limits()]);

function Overview() {
  return (
    <Load read={overview}>
      {([rows, connections, { policy, today }]) => (
        <dl className="grid gap-4 sm:grid-cols-3">
          {[
            ["Waiting for you", String(rows.filter((r) => r.status === "pending").length), "#orders"],
            ["Connected", String(connections.filter((c) => c.status === "active").length), "#connections"],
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

const orders = () => Promise.all([api.rows(), api.events()]);

function Orders() {
  return (
    <Load read={orders}>
      {([rows, events]) => (
        <div data-tour="orders" className="space-y-8">
          <Table head={["Order", "Window opens", "Signing", "Status"]} empty="No orders yet." rows={rows.map((r) => [linked(r), time(r.notBefore), r.mode, r.status])} />
          <section aria-labelledby="log">
            <h2 id="log" className="font-semibold">Log</h2>
            <ul className="mt-2 divide-y text-sm">
              {events.map((e, i) => (
                <li key={i} className="flex flex-wrap justify-between gap-2 py-2">
                  {/* a settings change carries its raw value, which is not for reading */}
                  <span>{e.text.startsWith("{") ? `${e.kind} saved` : e.text}</span>
                  <span className="text-muted-foreground tabular-nums">{time(e.at)}</span>
                </li>
              ))}
              {!events.length && <li className="py-2 text-muted-foreground">Nothing yet.</li>}
            </ul>
          </section>
        </div>
      )}
    </Load>
  );
}

const quick = () => Promise.all([api.rows(), api.quickPage()]);

function Quick() {
  return (
    <Load read={quick}>
      {([rows, page]) => (
        <div data-tour="quick" className="space-y-4">
          <p className="text-muted-foreground">Signed once, then one tap runs it. Each holds a small deposit that returns to your wallet.</p>
          <Table head={["Button", "Expires", "Status"]} empty="No quick trades." rows={rows.filter((r) => r.mode === "tap").map((r) => [linked(r), time(r.notAfter), r.status])} />
          {page.url && <p><a href={page.url} className={link}>Open your tap page</a></p>}
          <p className="text-sm text-muted-foreground">{page.note}</p>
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
    const policy = { perDayUsd: amount(day), markets: Object.fromEntries(markets.map((m) => [m.market, { perOrderUsd: amount(m.order), perDayUsd: amount(m.day) }])) };
    await api.saveLimits(policy).then(() => setSaid(api.sample ? "Saved in this preview only." : "Saved."), (e: Error) => setSaid(e.message));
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

export function View({ section }: { section: Section }) {
  switch (section) {
    case "overview": return <Overview />;
    case "connections": return <Connections />;
    case "orders": return <Orders />;
    case "quick": return <Quick />;
    case "limits": return <Load read={api.limits}>{({ policy, today }) => <LimitsForm policy={policy} used={today.markets} />}</Load>;
    case "watches": return <Watches />;
    case "settings": return <SettingsView />;
  }
}
