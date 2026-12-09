"use client";

import { useState } from "react";
import { Copy } from "@/components/copy";
import { card, Load, time } from "@/components/dashboard-parts";
import { link } from "@/components/site";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { api, type Connection, type Kind } from "@/lib/api";
import { useLive } from "@/lib/live";
import { canSeal, seal } from "@/lib/seal";
import { TEMPLATE_URL } from "@/lib/site";
import { cn } from "@/lib/utils";

const SERVICE_ACCOUNT = process.env.NEXT_PUBLIC_SERVICE_ACCOUNT_EMAIL;

const KINDS: Record<Kind, { name: string; ref: string; proof: (code: string) => string }> = {
  sheet: { name: "Google Sheet", ref: "Spreadsheet link", proof: (code) => `Share it as an editor, add a tab named "Caltab code" and put ${code} in cell A1.` },
  calendar: { name: "Google Calendar", ref: "Calendar ID", proof: (code) => `Share it with edit rights and create an event titled "Caltab code ${code}" on it.` },
  notion: { name: "Notion page", ref: "Page link", proof: (code) => `Add a line "Caltab code ${code}" to the page you shared.` },
};

function Card({ c, remove }: { c: Connection; remove: () => void }) {
  return (
    <li className={card}>
      <div className="flex items-center justify-between gap-3">
        <h2 className="font-semibold">{KINDS[c.kind].name}</h2>
        <span className={cn("text-sm", c.status === "active" ? "font-medium text-green" : c.status === "error" ? "text-destructive" : "text-muted-foreground")}>
          {c.status === "active" ? "Connected" : c.status === "pending" ? "Waiting for your code" : "Problem"}
        </span>
      </div>
      <p className="mt-1 text-sm break-all text-muted-foreground">{c.ref}</p>
      {c.status === "pending" && <p className="mt-2 text-sm">{KINDS[c.kind].proof(c.code)}</p>}
      {c.status !== "active" && c.error && <p className="mt-2 text-sm">{c.error}</p>}
      <p className="mt-3 flex items-center justify-between gap-2 text-sm text-muted-foreground">
        <span>{c.status === "active" && c.lastTickAt ? `Last refreshed ${time(c.lastTickAt)}` : c.checkedAt ? `Checked ${time(c.checkedAt)}` : "Not checked yet"}</span>
        <Button variant="ghost" size="sm" onClick={remove}>Disconnect</Button>
      </p>
    </li>
  );
}

function Add({ reload }: { reload: () => void }) {
  const [kind, setKind] = useState<Kind>("sheet");
  const [ref, setRef] = useState("");
  const [token, setToken] = useState("");
  const [said, setSaid] = useState("");
  const blocked = kind === "notion" && !api.sample && !canSeal;
  async function add(e: React.FormEvent) {
    e.preventDefault();
    try {
      const tokenBox = kind === "notion" && token && canSeal ? await seal(token.trim()) : undefined;
      await api.connect({ kind, ref: ref.trim(), ...(tokenBox && { tokenBox }) });
      setRef("");
      setToken("");
      setSaid("Added. Now put the code in it to show that it is yours.");
      reload();
    } catch (error) {
      setSaid((error as Error).message);
    }
  }
  return (
    <form onSubmit={add} className={cn(card, "space-y-3")}>
      <h2 className="font-semibold">Add a connection</h2>
      <label className="flex flex-col gap-1 text-sm text-muted-foreground">
        What
        <select value={kind} onChange={(e) => setKind(e.target.value as Kind)} className="rounded-3xl border bg-background px-3 py-2 text-foreground">
          {Object.entries(KINDS).map(([id, k]) => <option key={id} value={id}>{k.name}</option>)}
        </select>
      </label>
      <label className="flex flex-col gap-1 text-sm text-muted-foreground">
        {KINDS[kind].ref}
        <Input required value={ref} onChange={(e) => setRef(e.target.value)} />
      </label>
      {kind === "notion" ? (
        <label className="flex flex-col gap-1 text-sm text-muted-foreground">
          Notion integration token (encrypted here; only the worker can open it)
          {/* a preview takes no secret at all */}
          <Input type="password" autoComplete="off" required={!api.sample} disabled={api.sample || blocked} value={token} onChange={(e) => setToken(e.target.value)} />
        </label>
      ) : (
        SERVICE_ACCOUNT && <div className="space-y-1 text-sm text-muted-foreground"><p>Share it with</p><Copy value={SERVICE_ACCOUNT} label="the service account address" /></div>
      )}
      {kind === "sheet" && TEMPLATE_URL && <a href={TEMPLATE_URL} className={cn(buttonVariants({ variant: "outline", size: "sm" }))}>Make a copy of the template</a>}
      <div><Button type="submit" disabled={blocked}>Add</Button></div>
      <p role="status" className="text-sm">{blocked ? "Notion can be added once this site has the worker's key." : said}</p>
    </form>
  );
}

function Excel() {
  const [made, setMade] = useState<{ token: string; url: string } | null>(null);
  const [problem, setProblem] = useState("");
  async function make() {
    try {
      const { token } = await api.makeToken("Excel");
      // the service's own address, told only to its signed-in user
      const { url } = await api.quickPage();
      setMade({ token, url: url ? new URL(url).origin : "" });
    } catch (e) {
      setProblem((e as Error).message);
    }
  }
  return (
    <div className={cn(card, "space-y-3 text-sm")}>
      <h2 className="text-base font-semibold">Excel</h2>
      <p className="text-muted-foreground">Add the add-in with <a href="/excel/manifest.xml" className={link}>its manifest</a>, then paste the address and a token into it.</p>
      {made ? (
        <>
          {made.url && <div className="space-y-1"><p>Relay address</p><Copy value={made.url} label="the relay address" /></div>}
          <div className="space-y-1"><p>Token, shown this once</p><Copy value={made.token} label="the token" /></div>
        </>
      ) : (
        <Button variant="outline" onClick={make}>Make a token for Excel</Button>
      )}
      <p role="alert" className="text-destructive">{problem}</p>
    </div>
  );
}

function Connector() {
  return (
    <div className={cn(card, "space-y-3 text-sm")}>
      <h2 className="text-base font-semibold">Your AI</h2>
      <p className="text-muted-foreground">Add this address as a connector in Claude or another assistant that takes MCP connectors. It reads, drafts and watches; you sign.</p>
      <Load read={api.connector}>
        {({ url }) =>
          url ? <Copy value={url} label="the connector address" /> : <p>{api.sample ? "The address appears here once you sign in to the hosted service." : "Ask the operator for the address, or run Caltab yourself."}</p>
        }
      </Load>
    </div>
  );
}

export function Connections() {
  const [problem, setProblem] = useState("");
  // refreshed with the rest, so a proven connection turns to Connected by itself
  const { connections: list, refresh: reload } = useLive();
  return (
    <div className="space-y-3">
        {!list ? <p className="text-muted-foreground">Loading…</p> : (
          <>
            <ul data-tour="connections" className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
              {list.map((c) => <Card key={c.id} c={c} remove={() => confirm("Disconnect it?") && api.disconnect(c.id).then(reload, (e: Error) => setProblem(e.message))} />)}
              {!list.length && <li className="text-muted-foreground">Nothing connected yet.</li>}
              <li><Add reload={reload} /></li>
            </ul>
            <p role="alert" className="text-sm text-destructive">{problem}</p>
          </>
        )}
      <div className="grid items-start gap-3 xl:grid-cols-2">
        <Excel />
        <Connector />
      </div>
    </div>
  );
}
