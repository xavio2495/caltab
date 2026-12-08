import { CalendarClock, FileSpreadsheet, RefreshCw, Server, Wallet } from "lucide-react";
import { SectionNav } from "@/app/section-nav";
import { Tile, Window } from "@/components/bento";
import { FillRates, WindowClock } from "@/components/charts";
import { ThemeToggle } from "@/components/theme-toggle";
import { Button } from "@/components/ui/button";

const SECTIONS: [string, string][] = [
  ["top", "Overview"],
  ["sheet", "Sheet"],
  ["sign", "Sign"],
  ["keys", "Keys"],
  ["results", "Results"],
  ["next", "Coming"],
];

const FORMULAS = [
  '=PERP_PRICE("SOL")',
  '=PERP_QUOTE("BTC")',
  '=FUNDING("GOLD")',
  "=POSITIONS(wallet)",
  '=LIQ_DISTANCE(wallet, "SOL")',
  '=HEDGE("sol treasury")',
  "=PM(market_id)",
];

const MARKETS = ["SOL", "BTC", "ETH", "GOLD", "SPY", "EURUSD"];

// signed by a test script, from a real Google Sheet
const FILLS = [
  ["Pre-signed", "buy 0.1", "59.13", "38fzizdafbG2BMXJ4efAEV8GSSDMALVBGUDNsKtcjMCzq94SaJoc1juVS2jbueoBBeVeJKtfrtu7avKYbXuxSWRi"],
  ["Sign at the time, from =HEDGE", "sell 2", "58.85", "xV5fggYHyHwQApRZ4TYrELj2Tgdob9YVseWK6FrB4KCNp9YASgQYnuZ4sy7BUE3YNjXJiw6uvR6Pi7erXTiXUk5"],
  ["Sign at the time, recurring line", "buy 0.1", "59.11", "4b8BdVA3tceyGSzF6WPVguRSgZCo4HWKDKgyUydTuww49DXJPEs3URftUtSnGxNU6njQjY26t3Tp1TETGKkVUpev"],
  ["Sign at the time, chain-clock check", "buy 0.1", "59.16", "4ppvXijWa6DX3N9QtzoJJkYzN6WsToF7cLQ1M7akzpkvLtB7FW8JCzG42cn1etkVnXByayBSfuno4fDraHFjCpX8"],
  ["Sign at the time, deposit returned", "buy 0.1", "60.96", "zN6JX9k6RnppqKUHiA8LyM8Y6ta5uxvo4FDN1ta39Xb9hq2Qct14UkLGChNqxxgFAK2CwMGRw1XLS1NiRgXLAPC"],
  ["Pre-signed, deposit returned", "buy 0.1", "60.96", "31sQfv3QpTNd8Zp6gSva2rB4ta8PNhQWPKBtP19ERjkZm9yHB8AW4D7xRhDBDG4ANvG68cmS86sk1NqaRpaLyvQC"],
];

const tx = (id: string) => `https://explorer.solana.com/tx/${id}?cluster=devnet`;
const short = (id: string) => `${id.slice(0, 6)}…${id.slice(-4)}`;
const RETURN_TX = [
  "5iRUeckjqndCJtLYYhJsoijCrSn7XGaW5giVp92QFTX8MUY6BSHiE617GXTfgQ3qDwy3uuHPDDcfcQpT88JyCDAq",
  "5GpPpS7KrB8cZJFWYC8CHEvK5aZiLhWVr9ekHMDXsGygWrB3FdrL4s3zv5NLiktyubfgzu55pnypzD6n5kR7W927",
];

const PARTS = [
  { icon: FileSpreadsheet, name: "Sheet", holds: "your model and a public address" },
  { icon: CalendarClock, name: "Calendar", holds: "a code and a link" },
  { icon: RefreshCw, name: "Your worker", holds: "access to that sheet and calendar" },
  { icon: Server, name: "Your relay", holds: "orders and bytes you signed" },
  { icon: Wallet, name: "Your wallet", holds: "the only key" },
];

function Section({ id, title, line, children }: { id: string; title: string; line: string; children: React.ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className="scroll-mt-6 space-y-8 px-5 py-14 md:px-10 md:py-20">
      <div className="grid gap-4 lg:grid-cols-2 lg:gap-16">
        <h2 id={`${id}-title`} className="max-w-xl text-3xl font-semibold tracking-tight text-balance md:text-5xl">{title}</h2>
        <p className="max-w-lg text-lg text-muted-foreground lg:pt-2">{line}</p>
      </div>
      {children}
    </section>
  );
}

function Pairs({ rows }: { rows: string[][] }) {
  return (
    <dl className="divide-y text-sm">
      {rows.map(([term, value]) => (
        <div key={term} className="flex justify-between gap-4 py-2.5">
          <dt className="opacity-60">{term}</dt>
          <dd className="text-right font-mono tabular-nums">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

const link = "font-mono underline underline-offset-4";

export default function Home() {
  return (
    <>
      <header className="flex items-center justify-between px-5 py-4 md:px-10">
        <p className="text-lg font-semibold tracking-tight">Caltab</p>
        <div className="flex items-center gap-3">
          <span className="rounded-full border px-3 py-0.5 text-xs">Testnet</span>
          <ThemeToggle />
        </div>
      </header>
      <SectionNav sections={SECTIONS} />

      <main className="flex-1">
        <section id="top" className="space-y-10 px-5 pt-10 pb-6 md:px-10 md:pt-16">
          <div className="flex flex-col justify-between gap-8 xl:flex-row xl:items-end">
            <div className="space-y-5">
              <h1 className="max-w-4xl text-4xl font-semibold tracking-tight text-balance md:text-6xl xl:text-7xl">Your risk sheet places the order. Your wallet signs it.</h1>
              <p className="text-lg text-muted-foreground">Solana perps from Google Sheets and Calendar, on a server you run.</p>
            </div>
            <div className="shrink-0 space-y-3 xl:text-right">
              {/* a link once the demo sheet is published */}
              <Button disabled size="lg">Make a copy: demo coming</Button>
              <p className="text-sm text-muted-foreground">Self-host: coming with the public repo</p>
            </div>
          </div>

          <Window title="Orders tab, redrawn from six devnet fills signed by a test script">
            <div className="overflow-x-auto">
              <table className="w-full text-sm tabular-nums">
                <thead className="bg-muted text-left text-muted-foreground">
                  <tr>
                    {["market", "order", "how it was signed", "status", "fill price", "transaction"].map((h, i) => (
                      <th key={h} className={`px-3 py-2.5 font-medium last:text-right md:px-5 ${i === 0 || i === 2 || i === 3 ? "hidden md:table-cell" : ""}`}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {FILLS.map(([kind, size, price, id]) => (
                    <tr key={id} className="border-t">
                      <td className="hidden px-5 py-3 font-medium md:table-cell">SOL</td>
                      <td className="px-3 py-3 whitespace-nowrap md:px-5">{size}</td>
                      <td className="hidden px-5 py-3 md:table-cell">{kind}</td>
                      <td className="hidden px-5 py-3 md:table-cell"><span className="rounded-full bg-foreground px-2.5 py-0.5 text-xs text-background">FILLED</span></td>
                      <td className="px-3 py-3 font-mono md:px-5">{price}</td>
                      <td className="px-3 py-3 text-right md:px-5"><a href={tx(id)} className={link}>{short(id)}</a></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Window>
        </section>

        <ul aria-label="Testnet markets" className="flex flex-wrap items-center justify-between gap-x-8 gap-y-2 px-5 py-8 text-2xl font-semibold tracking-tight text-muted-foreground md:px-10">
          {MARKETS.map((m) => (
            <li key={m}>{m}</li>
          ))}
        </ul>

        <Section id="sheet" title="Your model sizes the hedge" line="Prices, funding and positions land in your cells. =HEDGE() moves your driver, reads your target and puts the cell back.">
          <div className="grid gap-3 md:grid-cols-6 xl:grid-cols-12">
            <Tile tone="ink" className="md:col-span-6 xl:col-span-5">
              <p className="text-sm opacity-60">Example from a recorded SOL book: a treasury moving $5,000 per $1</p>
              <p className="mt-6 text-5xl font-semibold tracking-tight md:text-6xl">sell 5,000 SOL</p>
              <div className="mt-auto pt-6">
                <Pairs rows={[["notional", "$294,050"], ["average fill", "$58.81"]]} />
              </div>
            </Tile>
            <Tile className="md:col-span-3 xl:col-span-4">
              <h3 className="font-semibold">Seven formulas</h3>
              <ul className="mt-4 flex flex-wrap gap-2 font-mono text-sm">
                {FORMULAS.map((f) => (
                  <li key={f} className="rounded-lg border bg-card px-2.5 py-1.5">{f}</li>
                ))}
              </ul>
            </Tile>
            <Tile tone="line" className="md:col-span-3 xl:col-span-3">
              <h3 className="font-semibold">Risk tab</h3>
              <Pairs rows={[["funding", "per day"], ["shocks", "±5%, ±10%"], ["weekend gap", "−8%"], ["marked stale", "after 10 min"]]} />
            </Tile>
            <Tile tone="line" className="md:col-span-3 xl:col-span-3">
              <h3 className="font-semibold">Recurring rows</h3>
              <p className="mt-1 text-sm text-muted-foreground">An example line</p>
              <Pairs rows={[["market", "SOL"], ["action", "reduce 25%"], ["every", "Friday, UTC"], ["window", "set by you"], ["limit", "% past mark"], ["adds", "a dated row"], ["signed by", "you"]]} />
            </Tile>
            <Tile className="md:col-span-6 xl:col-span-9">
              <h3 className="font-semibold">How often a SOL limit still filled</h3>
              <p className="mb-5 text-sm text-muted-foreground">Replayed from past Phoenix candles and shown beside each open row. History, not a forecast.</p>
              <FillRates />
            </Tile>
          </div>
        </Section>

        <section id="sign" aria-labelledby="sign-title" className="scroll-mt-6 bg-neutral-950 px-5 py-14 text-neutral-50 md:px-10 md:py-20">
          <div className="grid items-center gap-10 lg:grid-cols-[1fr_16rem]">
            <div className="space-y-4">
              <h2 id="sign-title" className="max-w-3xl text-3xl font-semibold tracking-tight text-balance md:text-5xl">A dated row is an order with a time window</h2>
              <p className="max-w-xl text-lg text-neutral-400">It reaches your calendar as a code and a link. You sign when it is due, or ahead of time.</p>
            </div>
            <WindowClock className="w-48 justify-self-center lg:w-full" />
          </div>
          <ul className="mt-12 grid gap-8 md:grid-cols-2 xl:grid-cols-4">
            {[
              ["Reminder", [["calendar", "action a1b2 due"], ["carries", "a link"], ["size, price", "not shown"]]],
              ["Sign at the time", [["review", "decoded order"], ["wallet", "Solana Pay"], ["deposit", "0.001 SOL"], ["returned", "after window"]]],
              ["Or sign ahead", [["bound by", "durable nonce"], ["runs", "inside window"], ["price", "your limit"], ["sent by", "your relay"]]],
              ["Result", [["filled", "explorer link"], ["or", "missed"], ["or", "cancelled"], ["Audit tab", "re-reads chain"]]],
            ].map(([title, rows]) => (
              <li key={title as string} className="border-t border-neutral-700 pt-4 [&_dl]:divide-neutral-800">
                <h3 className="font-semibold">{title as string}</h3>
                <Pairs rows={rows as string[][]} />
              </li>
            ))}
          </ul>
        </section>

        <Section id="keys" title="Your key stays in your wallet" line="Internally reviewed: each developer checked code they did not write. Every high and medium code finding was fixed and re-tested.">
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            {PARTS.map(({ icon: Icon, name, holds }) => (
              <li key={name} className="rounded-3xl bg-muted p-6 last:bg-foreground last:text-background">
                <Icon aria-hidden className="mb-8 size-9" strokeWidth={1.25} />
                <p className="font-semibold">{name}</p>
                <p className="text-sm opacity-60">{holds}</p>
              </li>
            ))}
          </ul>
        </Section>

        <Section id="results" title="Measured on testnet" line="Six orders from a real Google Sheet on 8 December 2026, on devnet SOL, signed by a test script.">
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
            {[
              ["6", "fills, each linked above"],
              ["5.8–8.3 s", "one sheet refresh"],
              ["0.6–0.8 s", "to record a fill after confirmation, devnet"],
              ["1.08–1.35 s", "to first send with 20 orders due together, local validator"],
            ].map(([value, label], i) => (
              <Tile key={label} tone={i === 0 ? "ink" : "plain"} className="min-h-44 justify-between gap-6">
                <p className="text-5xl font-semibold tracking-tight tabular-nums">{value}</p>
                <p className="text-sm opacity-60">{label}</p>
              </Tile>
            ))}
          </div>
          <p className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
            <span className="text-muted-foreground">Deposits returned</span>
            {RETURN_TX.map((id) => (
              <a key={id} href={tx(id)} className={link}>{short(id)}</a>
            ))}
          </p>
          <p className="text-sm text-muted-foreground">Testnet orders run on Caltab&apos;s test venue, built on Phoenix&apos;s order format.</p>
        </Section>

        <Section id="next" title="Also built, and coming" line="The same work reaches Excel and other calendars. Next, your own AI.">
          <div className="grid gap-3 md:grid-cols-6">
            {[
              ["Excel add-in", '=CALTAB.PERP_PRICE("SOL")', "Tested on a simulated workbook."],
              ["Calendar feed", "subscribe (.ics)", "Read-only, for Outlook or Apple Calendar."],
              ["Prediction-market odds", "=PM(market_id)", "From PREDICT or Jupiter, through the Odds tab."],
            ].map(([title, line, note]) => (
              <Tile key={title} className="gap-4 md:col-span-2">
                <h3 className="font-semibold">{title}</h3>
                <p className="overflow-x-auto rounded-lg border bg-card px-3 py-2.5 font-mono text-sm">{line}</p>
                <p className="text-sm text-muted-foreground">{note}</p>
              </Tile>
            ))}
            {[
              ["MCP server", "Bring your own AI."],
              ["Plain-language intents", "From Calendar, an Intents tab or Notion."],
            ].map(([title, note]) => (
              <Tile key={title} tone="line" className="border-dashed md:col-span-3">
                <p className="text-sm text-muted-foreground">Coming</p>
                <h3 className="mt-6 text-2xl font-semibold tracking-tight">{title}</h3>
                <p className="text-muted-foreground">{note}</p>
              </Tile>
            ))}
          </div>
        </Section>
      </main>

      <footer className="space-y-6 overflow-hidden border-t px-5 pt-8 pb-6 md:px-10">
        <p aria-hidden className="text-[29vw] leading-[0.8] font-semibold tracking-tighter">Caltab</p>
        <p className="text-sm text-muted-foreground">
          Perpetual futures can lose your whole deposit, and rules differ by country: check yours. Not legal or financial advice.
        </p>
      </footer>
    </>
  );
}
