import type { Metadata } from "next";
import Link from "next/link";
import { SetupChooser } from "@/components/setup-chooser";
import { Page } from "@/components/site";
import { buttonVariants } from "@/components/ui/button";

export const metadata: Metadata = { title: "How Caltab works" };

const box = "rounded-2xl border bg-card p-4 text-sm tabular-nums";

const STEPS = [
  {
    title: "Model it, or say it",
    line: "Your model sizes the hedge, or you write the order in plain words in a cell, an event, a Notion line or a chat.",
    drawing: (
      <div className={box}>
        <p>=HEDGE(&quot;sol&quot;)</p>
        <p className="font-semibold">sell 40 SOL</p>
        <p className="mt-3 border-t pt-3">sell 2 SOL at 59.5 between 23:00 and 23:30 UTC</p>
      </div>
    ),
  },
  {
    title: "Read back exact numbers",
    line: "Side, size, price and time window come back before anything is signed.",
    drawing: (
      <dl className={`${box} grid grid-cols-2 gap-y-1`}>
        {[["Side", "Sell"], ["Size", "2 SOL"], ["Price", "at least 59.5"], ["Window", "23:00–23:30 UTC"], ["Status", "pending"]].map(([k, v]) => (
          <div key={k} className="contents">
            <dt className="text-muted-foreground">{k}</dt>
            <dd className="text-right">{v}</dd>
          </div>
        ))}
      </dl>
    ),
  },
  {
    title: "Sign in your own wallet",
    line: "Scan with Solana Pay when it is due, or sign ahead and let the relay send it inside its window.",
    drawing: (
      <div className={box}>
        <p className="font-semibold">Sell 2 SOL, at least 59.5</p>
        <p aria-hidden className="mt-3 rounded-4xl bg-foreground py-1.5 text-center font-semibold text-background">Approve</p>
      </div>
    ),
  },
  {
    title: "It lands in its window",
    line: "The fill returns to your row and your calendar event. With a bonded keeper, a miss pays you.",
    drawing: (
      <div className={box}>
        <p className="font-semibold">Sell 2 SOL at 58.39 or better</p>
        <p className="text-green">Caltab · filled</p>
      </div>
    ),
  },
];

const PATH = [
  ["Your tools", "Sheets, Excel, Calendar, Notion, AI"],
  ["Worker", "keeps them in step"],
  ["Relay", "builds and sends, holds no key"],
  ["Your wallet", "the only signature"],
  ["Solana", "Phoenix order, time guard, memo"],
];

export default function HowItWorks() {
  return (
    <Page title="From your sheet to a filled order" line="Four steps, and you only do the first and the third.">
      <ol className="space-y-10">
        {STEPS.map(({ title, line, drawing }, i) => (
          <li key={title} className="grid items-center gap-4 md:grid-cols-2 md:gap-12">
            <div>
              <p aria-hidden className="text-sm text-muted-foreground">Step {i + 1}</p>
              <h2 className="text-2xl font-semibold tracking-tight">{title}</h2>
              <p className="mt-2 text-muted-foreground">{line}</p>
            </div>
            {drawing}
          </li>
        ))}
      </ol>
      <section aria-labelledby="path" className="space-y-6">
        <h2 id="path" className="text-center text-2xl font-semibold tracking-tight">The path of one order</h2>
        <ol className="mx-auto flex max-w-sm flex-col items-center">
          {PATH.map(([name, does], i) => (
            <li key={name} className="flex w-full flex-col items-center">
              {i > 0 && <span aria-hidden className="h-6 w-px bg-foreground/25" />}
              <div className={`${box} w-full text-center`}>
                <p className="font-semibold">{name}</p>
                <p className="text-muted-foreground">{does}</p>
              </div>
            </li>
          ))}
        </ol>
      </section>
      <section aria-labelledby="setup" className="space-y-6">
        <h2 id="setup" className="text-center text-2xl font-semibold tracking-tight">Use only what you need</h2>
        <SetupChooser />
      </section>
      <p className="text-center">
        <Link href="/get-started" className={buttonVariants({ size: "lg" })}>Get started</Link>
      </p>
    </Page>
  );
}
