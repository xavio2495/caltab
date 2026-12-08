import { CalendarClock, FileSpreadsheet, Server, Wallet } from "lucide-react";
import { ThemeToggle } from "@/components/theme-toggle";

const FORMULAS = ['=PERP_PRICE("SOL")', '=FUNDING("GOLD")', "=POSITIONS(wallet)", '=LIQ_DISTANCE(wallet, "SOL")', '=HEDGE("sol treasury")'];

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

const STEPS = [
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
    title: "A hedge sized from your own model",
    visual: (
      <Frame title='Example: =HEDGE("sol treasury")'>
        <Cells rows={[["swing per $1", "$5,000"], ["SOL perp", "sell 5,000"], ["notional", "$294,050"], ["average fill", "$58.81"]]} />
      </Frame>
    ),
  },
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
    title: "Check it, sign it in your wallet",
    visual: (
      <Frame title="Review page">
        <Cells rows={[["market", "SOL"], ["side", "sell"], ["limit", "set by you"], ["window", "set by you"]]} />
        <div className="mt-3 rounded-md bg-primary py-2 text-center text-primary-foreground">Open in wallet</div>
      </Frame>
    ),
  },
];

const PARTS = [
  { icon: FileSpreadsheet, name: "Sheet", holds: "your model" },
  { icon: CalendarClock, name: "Calendar", holds: "a code and a link" },
  { icon: Server, name: "Your relay", holds: "orders, never keys" },
  { icon: Wallet, name: "Your wallet", holds: "the only key" },
];

const HOSTING = [
  ["Start the relay", "docker compose up"],
  ["Share a sheet and a calendar", "with your own service account"],
  ["Set up the tabs", "npm run setup"],
  ["Run the worker", "it refreshes the sheet and the calendar"],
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
          <p className="max-w-2xl text-lg text-muted-foreground">Solana perps from Google Sheets and Calendar. Self-hosted and open source.</p>
          <div className="flex flex-wrap gap-2 font-mono text-sm">
            {FORMULAS.map((f) => (
              <code key={f} className="rounded-md border bg-muted px-2 py-1">{f}</code>
            ))}
          </div>
        </section>

        <section aria-label="How it works">
          <ol className="grid gap-6 md:grid-cols-2 xl:grid-cols-4">
            {STEPS.map((step, i) => (
              <li key={step.title} className="space-y-3">
                <h2 className="font-medium">{i + 1}. {step.title}</h2>
                {step.visual}
              </li>
            ))}
          </ol>
          <p className="mt-4 text-sm text-muted-foreground">Testnet orders run on Caltab&apos;s test venue, built on Phoenix&apos;s order format.</p>
        </section>

        <section className="space-y-6">
          <h2 className="text-2xl font-semibold">Your key stays in your wallet</h2>
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {PARTS.map(({ icon: Icon, name, holds }) => (
              <li key={name} className="rounded-lg border p-6 last:border-foreground last:bg-primary last:text-primary-foreground">
                <Icon aria-hidden className="mb-4 size-8" />
                <p className="font-medium">{name}</p>
                <p className="text-sm opacity-70">{holds}</p>
              </li>
            ))}
          </ul>
        </section>

        <section className="space-y-6">
          <h2 className="text-2xl font-semibold">Run it yourself</h2>
          <ol className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {HOSTING.map(([title, detail], i) => (
              <li key={title} className="border-t-2 border-foreground pt-3">
                <p className="font-medium">{i + 1}. {title}</p>
                <p className="font-mono text-sm text-muted-foreground">{detail}</p>
              </li>
            ))}
          </ol>
        </section>
      </main>

      <footer className="border-t px-6 py-6 text-sm text-muted-foreground md:px-10">
        Not for US persons. Perpetual futures can lose your whole deposit, and rules differ by country: check yours. Not legal or financial advice.
      </footer>
    </>
  );
}
