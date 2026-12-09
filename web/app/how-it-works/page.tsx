import type { Metadata } from "next";
import Link from "next/link";
import { SetupChooser } from "@/components/setup-chooser";
import { Bars, Chips, Feature, Stat, Tile } from "@/components/bento";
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

// wide and narrow take turns, so no two rows break in the same place
const SPANS = ["md:col-span-4", "md:col-span-2", "md:col-span-2", "md:col-span-4"];

export default function HowItWorks() {
  return (
    <Page
      title="From your sheet to a filled order"
      line="Four steps, and you only do the first and the third."
      around={
        <>
          <Tile wedge="green" join={["right", "down"]} className="md:col-start-1"><Stat value="5" label="places to write an order from" /></Tile>
          <Tile join={["left", "down"]} className="md:col-start-5"><Chips items={["Sheets", "Excel", "Calendar", "Notion", "Your AI"]} /></Tile>
          <Tile band="blue" join={["right", "down"]} className="md:col-start-1"><Bars label="Your model sizes the hedge" /></Tile>
          <Tile join={["left", "down"]} className="md:col-start-5"><Feature tone="yellow" title="Your wallet signs" line="Every order waits for you." /></Tile>
        </>
      }
    >
      {STEPS.map(({ title, line, drawing }, i) => (
        <Tile key={title} join={i % 2 ? "down" : ["right", "down"]} className={`justify-between ${SPANS[i]} ${i < 1 ? "md:pt-20" : ""}`}>
          <div>
            <p aria-hidden className="text-sm text-muted-foreground">Step {i + 1}</p>
            <h2 className="text-2xl font-semibold tracking-tight">{title}</h2>
            <p className="mt-2 text-muted-foreground">{line}</p>
          </div>
          {drawing}
        </Tile>
      ))}
      <Tile aria-labelledby="path" join="down" className="md:col-span-6">
        <h2 id="path" className="text-2xl font-semibold tracking-tight">The path of one order</h2>
        <ol className="grid gap-2 md:grid-cols-5">
          {PATH.map(([name, does], i) => (
            <li key={name} className={`${box} flex flex-col`}>
              <p aria-hidden className="text-muted-foreground">{i + 1}</p>
              <p className="font-semibold">{name}</p>
              <p className="text-muted-foreground">{does}</p>
            </li>
          ))}
        </ol>
      </Tile>
      <Tile aria-labelledby="setup" className="md:col-span-6">
        <h2 id="setup" className="text-2xl font-semibold tracking-tight">Use only what you need</h2>
        <SetupChooser />
      </Tile>
      <p className="py-4 text-center md:col-span-6">
        <Link href="/get-started" className={buttonVariants({ size: "lg" })}>Get started</Link>
      </p>
    </Page>
  );
}
