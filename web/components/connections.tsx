"use client";

// Every tool Caltab joins to, as cards. A card opens the way to connect it.
import { Bot, ShieldCheck } from "lucide-react";
import { useState } from "react";
import { Copy, middle } from "@/components/copy";
import { clock, Confirm, Problem } from "@/components/dash/parts";
import { link } from "@/components/site";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Separator } from "@/components/ui/separator";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import type { Connection, Kind } from "@/lib/api";
import { useConnections, useConnector, useSource, useTelegram } from "@/lib/live";
import { MARKS } from "@/lib/marks";
import { canSeal, seal } from "@/lib/seal";
import { TEMPLATE_URL } from "@/lib/site";
import { cn } from "@/lib/utils";

const SERVICE_ACCOUNT = process.env.NEXT_PUBLIC_SERVICE_ACCOUNT_EMAIL;

// `proof` says what to do; `text` is what to put there, which is copied
const KINDS: Record<Kind, { ref: string; proof: (code: string) => string; text: (code: string) => string }> = {
  sheet: { ref: "Spreadsheet link", proof: () => `Share as editor, then put the code in cell A1 of a tab named "Caltab code".`, text: (code) => code },
  calendar: { ref: "Calendar ID", proof: () => "Share with edit rights, then add an event with this title.", text: (code) => `Caltab code ${code}` },
  notion: { ref: "Page link", proof: () => "Add this line to the page.", text: (code) => `Caltab code ${code}` },
};

type Tool = Kind | "excel" | "ai" | "telegram";
const TOOLS: [Tool, string][] = [["sheet", "Google Sheets"], ["calendar", "Google Calendar"], ["notion", "Notion"], ["excel", "Excel"], ["ai", "Your AI (MCP)"]];
const SOON: [keyof typeof MARKS, string][] = [["slack", "Slack"], ["jira", "Jira"], ["discord", "Discord"]];
const isKind = (tool: Tool): tool is Kind => tool in KINDS;

function Mark({ tool }: { tool: Tool | keyof typeof MARKS }) {
  if (tool === "ai") return <Bot aria-hidden className="size-8" />;
  return (
    <svg aria-hidden viewBox="0 0 24 24" className="size-8 fill-current">
      <path d={MARKS[tool]} />
    </svg>
  );
}

function Existing({ c, remove }: { c: Connection; remove: () => void }) {
  return (
    <li className="flex flex-col gap-2 text-sm">
      <p title={c.ref}>{middle(c.ref, 40)}</p>
      {c.status === "pending" && (
        <div className="flex flex-col gap-2">
          {c.kind !== "notion" && SERVICE_ACCOUNT && <Copy value={SERVICE_ACCOUNT} label="the service account address" />}
          <p>{KINDS[c.kind].proof(c.code)}</p>
          <Copy value={KINDS[c.kind].text(c.code)} label="the code" />
        </div>
      )}
      {c.status !== "active" && c.error && <p className="text-destructive">{c.error}</p>}
      <div className="flex items-center justify-between gap-2 text-muted-foreground">
        <span>{c.status === "active" && c.lastTickAt ? `Refreshed ${clock(c.lastTickAt)} UTC` : c.checkedAt ? `Checked ${clock(c.checkedAt)} UTC` : "Not checked yet"}</span>
        <Confirm ask="Disconnect it?" yes="Disconnect" onYes={remove} variant="ghost" size="sm">Disconnect</Confirm>
      </div>
      <Separator />
    </li>
  );
}

function Add({ kind }: { kind: Kind }) {
  const { source, reload } = useSource();
  const [ref, setRef] = useState("");
  const [token, setToken] = useState("");
  const [said, setSaid] = useState("");
  const blocked = kind === "notion" && !source.sample && !canSeal;
  async function add(e: React.FormEvent) {
    e.preventDefault();
    try {
      const tokenBox = kind === "notion" && token && canSeal ? await seal(token.trim()) : undefined;
      await source.connect({ kind, ref: ref.trim(), ...(tokenBox && { tokenBox }) });
      setRef("");
      setToken("");
      setSaid("Added. Now put the code in it.");
      reload("connections");
    } catch (error) {
      setSaid((error as Error).message);
    }
  }
  return (
    <form onSubmit={add} className="flex flex-col gap-4 text-sm">
      {kind !== "notion" && SERVICE_ACCOUNT && !source.sample && <div className="flex flex-col gap-1"><p className="text-muted-foreground">Share it with</p><Copy value={SERVICE_ACCOUNT} label="the service account address" /></div>}
      {kind === "sheet" && TEMPLATE_URL && <a href={TEMPLATE_URL} className={cn(buttonVariants({ variant: "outline", size: "sm" }), "self-start")}>Copy the template</a>}
      <label className="flex flex-col gap-1 text-muted-foreground">
        {KINDS[kind].ref}
        <Input required value={ref} onChange={(e) => setRef(e.target.value)} />
      </label>
      {kind === "notion" && (
        <label className="flex flex-col gap-1 text-muted-foreground">
          Integration token (encrypted here)
          {/* a demo takes no secret at all */}
          <Input type="password" autoComplete="off" required={!source.sample} disabled={source.sample || blocked} value={token} onChange={(e) => setToken(e.target.value)} />
        </label>
      )}
      <Button type="submit" className="self-start" disabled={blocked}>Connect</Button>
      <p role="status">{blocked ? "This site has no key for Notion yet." : said}</p>
    </form>
  );
}

/** Once one is joined the way on is its next step; another can still be added. */
function More({ kind, has }: { kind: Kind; has: boolean }) {
  const [adding, setAdding] = useState(false);
  if (has && !adding) return <Button variant="outline" size="sm" className="self-start" onClick={() => setAdding(true)}>Add another</Button>;
  return <Add kind={kind} />;
}

function Excel() {
  const { source, reload } = useSource();
  const [made, setMade] = useState<{ token: string; url: string } | null>(null);
  const [problem, setProblem] = useState("");
  async function make() {
    try {
      const { token } = await source.makeToken("Excel");
      reload("tokens");
      // the service's own address, told only to its signed-in user
      const { url } = await source.quickPage();
      setMade({ token, url: url ? new URL(url).origin : "" });
    } catch (e) {
      setProblem((e as Error).message);
    }
  }
  return (
    <div className="flex flex-col gap-4 text-sm">
      <p>Add <a href="/excel/manifest.xml" className={link}>the add-in</a>, then paste in the address and a token.</p>
      {made ? (
        <>
          {made.url && <div className="flex flex-col gap-1"><p className="text-muted-foreground">Relay address</p><Copy value={made.url} label="the relay address" /></div>}
          <div className="flex flex-col gap-1"><p className="text-muted-foreground">Token, shown once</p><Copy value={made.token} label="the token" /></div>
        </>
      ) : (
        <Button className="self-start" onClick={make}>Make a token</Button>
      )}
      <Problem of={[problem]} />
    </div>
  );
}

function Ai() {
  const { source } = useSource();
  const { data, error } = useConnector();
  return (
    <div className="flex flex-col gap-4 text-sm">
      <p>Add as a connector in Claude or another assistant that takes MCP connectors. It drafts and watches; you sign.</p>
      {data?.url ? <Copy value={data.url} label="the connector address" /> : <p className="text-muted-foreground">{source.sample ? "Sign in to see your address." : data ? "No address on this deployment." : "Loading…"}</p>}
      <Problem of={[error]} />
    </div>
  );
}

function Telegram() {
  const { source, reload } = useSource();
  const [url, setUrl] = useState("");
  const [problem, setProblem] = useState("");
  // after the code is out, look until the chat has pressed Start
  const { data, error } = useTelegram(url !== "");
  const failed = (e: Error) => setProblem(e.message);
  const connect = () =>
    source.telegramCode().then((got) => {
      // only ever a Telegram address
      if (!got.url.startsWith("https://t.me/")) throw new Error("The service sent something that is not a Telegram link");
      setUrl(got.url);
    }).catch(failed);
  return (
    <div className="flex flex-col items-start gap-4 text-sm">
      <p>Hear of orders to sign, fills, misses and watches.</p>
      {data?.linked ? (
        <>
          <p className="text-green">Linked{data.bot ? ` to @${data.bot}` : ""}</p>
          <p className="text-muted-foreground">Messages include size, price and the order link, and pass through Telegram.</p>
          <Button variant="outline" onClick={() => source.unlinkTelegram().then(() => (setUrl(""), reload("telegram")), failed)}>Unlink</Button>
        </>
      ) : url ? (
        <>
          <a href={url} target="_blank" rel="noreferrer" className={buttonVariants()}>Open Telegram</a>
          <p className="text-muted-foreground">Press Start there.</p>
        </>
      ) : (
        <Button onClick={connect}>Connect</Button>
      )}
      <Problem of={[error, problem]} />
    </div>
  );
}

export function Connections() {
  const { source, reload } = useSource();
  const [open, setOpen] = useState<Tool | null>(null);
  const telegram = useTelegram().data;
  // a card of its own only where this deployment has a bot
  const tools: [Tool, string][] = telegram?.available ? [...TOOLS, ["telegram", "Telegram"]] : TOOLS;
  const soon: [keyof typeof MARKS, string][] = telegram?.available ? SOON : [...SOON, ["telegram", "Telegram"]];
  const [problem, setProblem] = useState("");
  const [waiting, setWaiting] = useState(false);
  // while one waits for its code, look again now and then so that it turns to Connected by itself
  const { data: list, error } = useConnections(waiting);
  const pending = !!list?.some((c) => c.status === "pending");
  if (pending !== waiting) setWaiting(pending);

  const of = (tool: Tool) => (isKind(tool) ? (list?.filter((c) => c.kind === tool) ?? []) : []);
  const badge = (tool: Tool) => {
    const mine = of(tool);
    // nothing is called unconnected before the list has said so
    if (isKind(tool) && !list) return <Skeleton className="h-5 w-20" />;
    if (tool === "telegram" && telegram?.linked) return <Badge variant="secondary" className="text-green">Linked</Badge>;
    if (mine.some((c) => c.status === "error")) return <Badge variant="destructive">Problem</Badge>;
    if (mine.some((c) => c.status === "pending")) return <Badge variant="outline">Waiting for code</Badge>;
    if (mine.length) {
      const last = Math.max(0, ...mine.map((c) => c.lastTickAt ?? 0));
      return (
        <span className="flex flex-col items-start gap-1">
          <Badge variant="secondary" className="text-green">Connected</Badge>
          <span className="text-xs text-muted-foreground">{last ? `Refreshed ${clock(last)} UTC` : "Not refreshed yet"}</span>
        </span>
      );
    }
    return <Badge variant="outline">Connect</Badge>;
  };
  const card = "flex flex-col items-start gap-3";
  return (
    <>
      <Problem of={[error, problem]} />
      <ul data-tour="connections" className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-5">
        {tools.map(([tool, name]) => (
          <li key={tool}>
            <button onClick={() => setOpen(tool)} className="h-full w-full rounded-3xl text-left outline-none focus-visible:ring-3 focus-visible:ring-blue">
              <Card className="h-full transition-colors hover:bg-muted/50">
                <CardContent className={card}>
                  <Mark tool={tool} />
                  <span className="font-medium">{name}</span>
                  {badge(tool)}
                  {(of(tool).length > 0 || (tool === "telegram" && telegram?.linked)) && <span className="text-sm underline underline-offset-4">Manage</span>}
                </CardContent>
              </Card>
            </button>
          </li>
        ))}
        {soon.map(([tool, name]) => (
          <li key={tool}>
            <Card className="text-muted-foreground opacity-60">
              <CardContent className={card}>
                <Mark tool={tool} />
                <span className="font-medium">{name}</span>
                <Badge variant="outline">Coming soon</Badge>
              </CardContent>
            </Card>
          </li>
        ))}
        <li>
          <Card className="h-full text-muted-foreground opacity-60">
            <CardContent className={card}>
              <ShieldCheck aria-hidden className="size-8" />
              <span className="font-medium">Agent mandates</span>
              <span className="text-sm">Let your AI trade up to a limit you set, revocable any time.</span>
              <Badge variant="outline">Coming soon</Badge>
            </CardContent>
          </Card>
        </li>
      </ul>
      <Sheet open={open !== null} onOpenChange={(now) => !now && setOpen(null)}>
        <SheetContent className="overflow-y-auto">
          {open && (
            <>
              <SheetHeader>
                <SheetTitle>{tools.find(([tool]) => tool === open)?.[1]}</SheetTitle>
              </SheetHeader>
              <div className="flex flex-col gap-4 px-4 pb-4">
                {isKind(open) ? (
                  <>
                    {of(open).length > 0 && <ul className="flex flex-col gap-4">{of(open).map((c) => <Existing key={c.id} c={c} remove={() => source.disconnect(c.id).then(() => reload("connections"), (e: Error) => setProblem(e.message))} />)}</ul>}
                    <More key={open} kind={open} has={of(open).length > 0} />
                  </>
                ) : open === "excel" ? <Excel /> : open === "ai" ? <Ai /> : <Telegram />}
              </div>
            </>
          )}
        </SheetContent>
      </Sheet>
    </>
  );
}
