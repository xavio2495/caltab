"use client";

import { useState } from "react";
import { Copy } from "@/components/copy";
import { card, Load, time } from "@/components/dashboard-parts";
import { startTour } from "@/components/tour";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { WalletSignIn } from "@/components/wallet-sign-in";
import { api, type AgentLimits, type Deleted, type Private, type Settings } from "@/lib/api";
import { forget, signOut, useAddress } from "@/lib/wallet";
import { cn } from "@/lib/utils";

const box = cn(card, "space-y-3 text-sm");

function Agent({ value }: { value: AgentLimits }) {
  const [max, setMax] = useState(value.maxNotionalUsd?.toString() ?? "");
  const [drafts, setDrafts] = useState(value.draftsPerDay?.toString() ?? "");
  const [markets, setMarkets] = useState(value.markets?.join(", ") ?? "");
  const [said, setSaid] = useState("");
  const amount = (v: string) => (v.trim() === "" ? undefined : Math.max(0, Number(v)));
  function save(e: React.FormEvent) {
    e.preventDefault();
    const list = markets.toUpperCase().split(/[\s,]+/).filter(Boolean);
    api.saveAgent({ maxNotionalUsd: amount(max), draftsPerDay: amount(drafts), markets: list.length ? list : undefined })
      .then(() => setSaid(api.sample ? "Saved in this preview only." : "Saved."), (error: Error) => setSaid(error.message));
  }
  const field = (label: string, v: string, set: (v: string) => void, props: React.ComponentProps<"input">) => (
    <label className="flex flex-col gap-1 text-muted-foreground">{label}<Input value={v} onChange={(e) => set(e.target.value)} {...props} /></label>
  );
  return (
    <form onSubmit={save} className={box}>
      <h2 className="text-base font-semibold">What your AI may draft</h2>
      {field("Largest order, USD", max, setMax, { type: "number", min: 0, step: "any" })}
      {field("Drafts per day, up to 100", drafts, setDrafts, { type: "number", min: 0, max: 100 })}
      {field("Markets (empty means any)", markets, setMarkets, { type: "text" })}
      <Button type="submit">Save</Button>
      <p role="status">{said}</p>
    </form>
  );
}

function Sheet({ value, reload }: { value: Settings; reload: () => void }) {
  const [problem, setProblem] = useState("");
  const save = (change: Partial<Settings>) => api.saveSettings({ ...value, ...change }).then(reload, (e: Error) => setProblem(e.message));
  return (
    <div className={box}>
      <h2 className="text-base font-semibold">Your sheet and Notion page</h2>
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
      <p className="text-muted-foreground">A value typed in your sheet&apos;s or Notion&apos;s Settings wins over this.</p>
      <p className="text-muted-foreground">Existing sheets: clear Settings B5 to let this switch apply.</p>
      <p role="alert" className="text-destructive">{problem}</p>
    </div>
  );
}

function Address({ title, read, which }: { title: string; read: () => Promise<Private>; which: "ics" | "quick" }) {
  const [problem, setProblem] = useState("");
  return (
    <Load read={read}>
      {(link, reload) => (
        <div className="space-y-1">
          <p className="font-medium">{title}</p>
          {link.url && <Copy value={link.url} label={title} />}
          <p className="text-muted-foreground">{link.note}</p>
          {link.url && <Button variant="outline" size="sm" onClick={() => confirm("Replace it? The old address stops working.") && api.rotate(which).then(() => (setProblem(""), reload()), (e: Error) => setProblem(`Not replaced, the old address still works: ${e.message}`))}>Replace</Button>}
          <p role="alert" className="text-destructive">{problem}</p>
        </div>
      )}
    </Load>
  );
}

function Tokens() {
  const [problem, setProblem] = useState("");
  return (
    <Load read={api.tokens}>
      {(tokens, reload) => (
        <div className={box}>
          <h2 className="text-base font-semibold">Tokens</h2>
          {!tokens.length && <p className="text-muted-foreground">None. Excel gets one under Connections.</p>}
          {tokens.map((t) => (
            <p key={t.id} className="flex items-center justify-between gap-2">
              <span>{t.label} <span className="text-muted-foreground">made {time(t.created)}</span></span>
              <Button variant="ghost" size="sm" onClick={() => api.removeToken(t.id).then(() => (setProblem(""), reload()), (e: Error) => setProblem(`Not removed, it still works: ${e.message}`))}>Remove</Button>
            </p>
          ))}
          <p role="alert" className="text-destructive">{problem}</p>
        </div>
      )}
    </Load>
  );
}

function Leave() {
  const [done, setDone] = useState<Deleted | null>(null);
  const [problem, setProblem] = useState("");
  const failed = (e: Error) => setProblem(e.message);
  return (
    <div className={box}>
      <h2 className="text-base font-semibold">Leaving</h2>
      {done ? (
        <div role="status" className="space-y-2">
          <p>{api.sample ? "This is a preview: there is nothing stored to delete." : `Your connections and settings are deleted, with ${done.removed} order${done.removed === 1 ? "" : "s"}. You are signed out.`}</p>
          {done.kept.length > 0 && (
            <>
              <p>Kept:</p>
              <ul className="list-disc pl-5">{done.kept.map((k) => <li key={k.id}>{k.id}: {k.why}</li>)}</ul>
            </>
          )}
          {!api.sample && <Button variant="outline" onClick={forget}>Done</Button>}
        </div>
      ) : (
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => signOut(true).catch(failed)}>Sign out everywhere</Button>
          <Button variant="outline" onClick={() => confirm("Disconnect your AI everywhere?") && api.rotate("mcp").catch(failed)}>Disconnect my AI</Button>
          <Button variant="destructive" onClick={() => confirm("Disconnect everything and delete your data?") && api.deleteData().then(setDone, failed)}>Disconnect and delete my data</Button>
        </div>
      )}
      <p role="alert" className="text-destructive">{problem}</p>
    </div>
  );
}

export function SettingsView() {
  const address = useAddress();
  return (
    <div className="grid items-start gap-3 xl:grid-cols-2">
      <div className="xl:col-span-2"><WalletSignIn /></div>
      {(api.sample || address) && (
        <>
          <Load read={api.settings}>{(value, reload) => <Sheet value={value} reload={reload} />}</Load>
          <Load read={api.agent}>{(value) => <Agent value={value} />}</Load>
          <div className={box}>
            <h2 className="text-base font-semibold">Private addresses</h2>
            <Address title="Calendar feed" read={api.calendarFeed} which="ics" />
            <Address title="Quick-trade page" read={api.quickPage} which="quick" />
          </div>
          <Tokens />
          <Leave />
        </>
      )}
      <Button variant="outline" className="justify-self-start" onClick={startTour}>Replay the tour</Button>
      <p className="text-sm text-muted-foreground">Orders go to devnet only.</p>
    </div>
  );
}
