import type { Metadata } from "next";
import { ShieldCheck } from "lucide-react";
import Link from "next/link";
import { Fragment } from "react";
import { SetupChooser } from "@/components/setup-chooser";
import { Bars, Chips, Feature, Stat, Tile } from "@/components/bento";
import { Page } from "@/components/site";
import { DEVNET, MORE, SOON } from "@/lib/more";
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

// the problem and the answer to it, in the README's words
const STORY: { heading: string; points: [string, string][] }[] = [
  {
    heading: "The problem",
    points: [
      ["A steep learning curve", "Wallets, order books, margin and funding, all at once."],
      ["Too many screens", "Charts, an order ticket, a risk model and a calendar, with numbers copied by hand."],
      ["No link to the work people already do", "Exposure is in a spreadsheet and plans in a calendar, but neither can trade."],
      ["Timing is memory", "Funding times, rolls and rebalances wait on someone remembering."],
      ["Automation means giving up the key", "Sheet and calendar bots keep exchange keys, or derive a wallet key from an id."],
    ],
  },
  {
    heading: "How Caltab solves it",
    points: [
      ["No new interface", "Sheets, Excel, Calendar and Notion become the trading layer."],
      ["Plain words, read back exactly", "One exact order, shown with its numbers before anything happens."],
      ["The work leads to the trade", "=HEDGE() sizes the offsetting perp from your own model and the order book."],
      ["Time is part of the order", "A window and a calendar reminder with a link."],
      ["One signature, in your own wallet", "The relay sends only bytes you signed."],
    ],
  },
];
// five tiles over six columns: three, then two
const FIVE = ["md:col-span-2", "md:col-span-2", "md:col-span-2", "md:col-span-3", "md:col-span-3"];

const TINTS = ["purple", "blue", "green", "red"] as const;
const SHAPES = ["corner", "arc", "mirror", "stripe"] as const;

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
          <Tile wedge="blue" cut="arc" join="right" className="md:col-start-1"><Bars label="Your model sizes the hedge" /></Tile>
          <Tile wedge="red" cut="mirror" join="left" className="md:col-start-5"><Feature tone="yellow" title="Your wallet signs" line="Every order waits for you." /></Tile>
        </>
      }
    >
      {STORY.map(({ heading, points }, s) => (
        <Fragment key={heading}>
          <h2 className={`text-center text-3xl font-semibold tracking-tight md:col-span-6 ${s ? "pt-8" : "pt-6 md:pt-20"}`}>{heading}</h2>
          {points.map(([title, line], i) => (
            <Tile key={title} join={i < 3 ? "down" : undefined} wedge={TINTS[(i + s) % 4]} cut={SHAPES[(i + s * 2) % 4]} className={FIVE[i]}>
              <h3 className="text-xl font-semibold tracking-tight">{title}</h3>
              <p className="text-muted-foreground">{line}</p>
            </Tile>
          ))}
        </Fragment>
      ))}
      <h2 className="pt-8 text-center text-3xl font-semibold tracking-tight md:col-span-6">And more</h2>
      {MORE.map(([title, line], i) => (
        <Tile key={title} join={i < 2 ? "down" : undefined} wedge={TINTS[(i + 1) % 4]} cut={SHAPES[(i + 2) % 4]} className="md:col-span-3">
          <h3 className="text-xl font-semibold tracking-tight">{title}</h3>
          <p className="text-muted-foreground">{line}</p>
        </Tile>
      ))}
      {SOON.map(([title, line]) => (
        <Tile key={title} className="items-start opacity-70 md:col-span-3">
          <p className="rounded-full border px-3 py-1 text-xs font-medium">Coming soon</p>
          <h3 className="text-xl font-semibold tracking-tight">{title}</h3>
          <p className="text-muted-foreground">{line}</p>
        </Tile>
      ))}
      <Tile className="items-start md:col-span-3">
        <p className="rounded-full border px-3 py-1 text-xs font-medium">On devnet</p>
        <h3 className="flex items-center gap-2 text-xl font-semibold tracking-tight"><ShieldCheck aria-hidden className="size-5" />{DEVNET[0]}</h3>
        <p className="text-muted-foreground">{DEVNET[1]}</p>
      </Tile>
      <h2 className="pt-8 text-center text-3xl font-semibold tracking-tight md:col-span-6">Four steps</h2>
      {STEPS.map(({ title, line, drawing }, i) => (
        <Tile key={title} join={i % 2 ? "down" : ["right", "down"]} className={`justify-between ${SPANS[i]}`}>
          <div>
            <p aria-hidden className="text-sm text-muted-foreground">Step {i + 1}</p>
            <h3 className="text-2xl font-semibold tracking-tight">{title}</h3>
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
