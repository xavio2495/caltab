import { CalendarClock, FileSpreadsheet, RefreshCw, Server, Wallet } from "lucide-react";
import { ThemeToggle } from "@/components/theme-toggle";
import { Button } from "@/components/ui/button";

const FORMULAS = [
  '=PERP_PRICE("SOL")',
  '=PERP_QUOTE("BTC")',
  '=FUNDING("GOLD")',
  "=POSITIONS(wallet)",
  '=LIQ_DISTANCE(wallet, "SOL")',
  '=HEDGE("sol treasury")',
  "=PM(market_id)",
];

function Frame({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <figure className="overflow-hidden rounded-lg border bg-card">
      <figcaption className="border-b bg-muted px-4 py-2 text-xs text-muted-foreground">{title}</figcaption>
      <div className="p-4 font-mono text-sm">{children}</div>
    </figure>
  );
}

function Cells({ rows }: { rows: string[][] }) {
  return (
    <table className="w-full border-collapse">
      <tbody>
        {rows.map((row) => (
          <tr key={row[0]}>
            {row.map((cell, i) => (
              <td key={i} className="border px-2 py-1.5">{cell}</td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

const SHEET = [
  {
    title: "Live Phoenix data in your cells",
    visual: (
      <Frame title="Sheet">
        <ul className="space-y-1.5">
          {FORMULAS.slice(0, 4).map((f) => (
            <li key={f} className="rounded border px-2 py-1.5">{f}</li>
          ))}
        </ul>
      </Frame>
    ),
  },
  {
    title: "A hedge sized from your model",
    visual: (
      <Frame title='Example: =HEDGE("sol treasury")'>
        <Cells rows={[["swing per $1", "$5,000"], ["SOL perp", "sell 5,000"], ["notional", "$294,050"], ["average fill", "$58.81"]]} />
      </Frame>
    ),
  },
  {
    title: "A risk tab that dates itself",
    visual: (
      <Frame title="Risk">
        <Cells rows={[["funding", "per day"], ["shocks %", "−10  −5  +5  +10"], ["weekend gap", "−8%"], ["old data", "marked after 10 min"]]} />
      </Frame>
    ),
  },
  {
    title: "Rolls that write their own rows",
    visual: (
      <Frame title="Example: Recurring">
        <Cells rows={[["market", "SOL"], ["action", "reduce 25%"], ["every", "Friday, UTC"], ["then", "a dated order row"]]} />
      </Frame>
    ),
  },
];

const FLOW = [
  {
    title: "A dated row becomes a reminder",
    visual: (
      <Frame title="Calendar">
        <div className="rounded border-l-4 border-foreground bg-muted px-3 py-3">
          <p>Caltab action a1b2 due</p>
          <p className="mt-1 text-muted-foreground underline">review and sign</p>
        </div>
      </Frame>
    ),
  },
  {
    title: "Sign at the time",
    visual: (
      <Frame title="Review page, Solana Pay">
        <Cells rows={[["order", "decoded for you"], ["deposit", "0.001 SOL"], ["returned", "after the window"]]} />
        <div className="mt-3 rounded-md bg-primary py-2 text-center text-primary-foreground">Open in wallet</div>
      </Frame>
    ),
  },
  {
    title: "Or sign ahead",
    visual: (
      <Frame title="Pre-signed order">
        <Cells rows={[["bound by", "durable nonce"], ["runs", "inside your window"], ["price", "your limit"], ["sent by", "your relay"]]} />
      </Frame>
    ),
  },
  {
    title: "The result comes back",
    visual: (
      <Frame title="Sheet and calendar">
        <Cells rows={[["[FILLED]", "explorer link"], ["[MISSED]", "window passed"], ["[CANCELLED]", "by you"], ["Audit", "re-read from chain"]]} />
      </Frame>
    ),
  },
];

function Steps({ label, steps }: { label: string; steps: { title: string; visual: React.ReactNode }[] }) {
  return (
    <section className="space-y-6">
      <h2 className="text-2xl font-semibold">{label}</h2>
      <ul className="grid gap-6 md:grid-cols-2 xl:grid-cols-4">
        {steps.map((step) => (
          <li key={step.title} className="min-w-0 space-y-3">
            <h3 className="font-medium">{step.title}</h3>
            {step.visual}
          </li>
        ))}
      </ul>
    </section>
  );
}

const PARTS = [
  { icon: FileSpreadsheet, name: "Sheet", holds: "your model and a public address" },
  { icon: CalendarClock, name: "Calendar", holds: "a code and a link" },
  { icon: RefreshCw, name: "Your worker", holds: "access to that sheet and calendar" },
  { icon: Server, name: "Your relay", holds: "orders and bytes you signed" },
  { icon: Wallet, name: "Your wallet", holds: "the only key" },
];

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

const TIMES = [
  ["5.8–8.3 s", "one sheet refresh"],
  ["0.6–0.8 s", "to record a fill after confirmation, devnet"],
  ["1.08–1.35 s", "to first send with 20 orders due together, local validator"],
];

function TxLinks({ label, ids }: { label: string; ids: string[] }) {
  return (
    <p className="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-sm">
      <span className="text-muted-foreground">{label}</span>
      {ids.map((id) => (
        <a key={id} href={tx(id)} className="font-mono underline underline-offset-4">{short(id)}</a>
      ))}
    </p>
  );
}

const ALSO = [
  { title: "Excel add-in", line: '=CALTAB.PERP_PRICE("SOL")', note: "The same functions and Orders tab. Tested on a simulated workbook." },
  { title: "Calendar feed", line: "subscribe (.ics)", note: "Read-only, for Outlook or Apple Calendar: a code and a link." },
  { title: "Prediction-market odds", line: "=PM(market_id)", note: "Yes, no and status from PREDICT or Jupiter, through the Odds tab." },
];

const NEXT = [
  { title: "MCP server", note: "Bring your own AI." },
  { title: "Plain-language intents", note: "From Calendar, an Intents tab or Notion." },
];

export default function Home() {
  return (
    <>
      <header className="flex items-center justify-between border-b px-6 py-3 md:px-10">
        <p className="font-semibold">Caltab</p>
        <div className="flex items-center gap-3">
          <span className="rounded-full border px-3 py-0.5 text-xs">Testnet</span>
          <ThemeToggle />
        </div>
      </header>

      <main className="flex-1 space-y-24 px-6 py-16 md:px-10">
        <section className="space-y-6">
          <h1 className="max-w-4xl text-4xl font-semibold tracking-tight md:text-6xl">Your risk sheet places the order. Your wallet signs it.</h1>
          <p className="max-w-2xl text-lg text-muted-foreground">Solana perps from Google Sheets and Calendar, on a server you run.</p>
          <div className="flex flex-wrap gap-2 font-mono text-sm">
            {FORMULAS.map((f) => (
              <code key={f} className="rounded-md border bg-muted px-2 py-1">{f}</code>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-4">
            {/* a link once the demo sheet is published */}
            <Button disabled size="lg">Make a copy: demo coming</Button>
            <span className="text-sm text-muted-foreground">Self-host: coming with the public repo</span>
          </div>
        </section>

        <Steps label="In the sheet" steps={SHEET} />
        <Steps label="From row to signature" steps={FLOW} />

        <section className="space-y-6">
          <h2 className="text-2xl font-semibold">Your key stays in your wallet</h2>
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
            {PARTS.map(({ icon: Icon, name, holds }) => (
              <li key={name} className="rounded-lg border p-6 last:border-foreground last:bg-primary last:text-primary-foreground">
                <Icon aria-hidden className="mb-4 size-8" />
                <p className="font-medium">{name}</p>
                <p className="text-sm opacity-70">{holds}</p>
              </li>
            ))}
          </ul>
          <p className="max-w-3xl">Internally reviewed: each developer checked code they did not write. Every high and medium code finding was fixed and re-tested.</p>
        </section>

        <section className="space-y-6">
          <h2 className="text-2xl font-semibold">Measured on testnet</h2>
          <div className="grid gap-10 lg:grid-cols-2">
            <div className="space-y-3">
              <table className="w-full text-sm">
                <caption className="pb-3 text-left text-muted-foreground">Six fills from a real Google Sheet, 8 December 2026, devnet SOL, signed by a test script.</caption>
                <thead>
                  <tr className="border-b-2 border-foreground text-left">
                    <th className="py-2 font-medium">Order</th>
                    <th className="py-2 font-medium">Size</th>
                    <th className="py-2 pr-2 text-right font-medium">Price</th>
                    <th className="py-2 text-right font-medium">Transaction</th>
                  </tr>
                </thead>
                <tbody className="tabular-nums">
                  {FILLS.map(([kind, size, price, id]) => (
                    <tr key={id} className="border-b">
                      <td className="py-2 pr-2">{kind}</td>
                      <td className="py-2 pr-2 whitespace-nowrap">{size}</td>
                      <td className="py-2 pr-2 text-right">{price}</td>
                      <td className="py-2 text-right">
                        <a href={tx(id)} className="font-mono underline underline-offset-4">{short(id)}</a>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <TxLinks label="Deposits returned" ids={RETURN_TX} />
            </div>
            <dl className="space-y-8">
              {TIMES.map(([value, label]) => (
                <div key={label} className="flex flex-col-reverse">
                  <dt className="text-muted-foreground">{label}</dt>
                  <dd className="text-4xl font-semibold tracking-tight tabular-nums md:text-5xl">{value}</dd>
                </div>
              ))}
            </dl>
          </div>
          <p className="text-sm text-muted-foreground">Testnet orders run on Caltab&apos;s test venue, built on Phoenix&apos;s order format.</p>
        </section>

        <section className="space-y-6">
          <h2 className="text-2xl font-semibold">Also built</h2>
          <ul className="grid gap-6 md:grid-cols-3">
            {ALSO.map(({ title, line, note }) => (
              <li key={title} className="min-w-0 space-y-3">
                <h3 className="font-medium">{title}</h3>
                <p className="overflow-x-auto rounded-lg border bg-muted px-4 py-3 font-mono text-sm">{line}</p>
                <p className="text-sm text-muted-foreground">{note}</p>
              </li>
            ))}
          </ul>
        </section>

        <section className="space-y-6">
          <h2 className="text-2xl font-semibold">Coming</h2>
          <ul className="grid gap-4 md:grid-cols-2">
            {NEXT.map(({ title, note }) => (
              <li key={title} className="border-t-2 border-foreground pt-3">
                <p className="font-medium">{title}</p>
                <p className="text-sm text-muted-foreground">{note}</p>
              </li>
            ))}
          </ul>
        </section>
      </main>

      <footer className="border-t px-6 py-6 text-sm text-muted-foreground md:px-10">
        Perpetual futures can lose your whole deposit, and rules differ by country: check yours. Not legal or financial advice.
      </footer>
    </>
  );
}
