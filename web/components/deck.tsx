"use client";

// The pitch and the demo in one: full screen slides told through pictures of the real thing.
import { ChevronLeft, ChevronRight } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { Chips, Stat, Tile } from "@/components/bento";
import { Blob } from "@/components/landing/art";
import { link } from "@/components/site";
import { Button, buttonVariants } from "@/components/ui/button";
import { PROOF } from "@/lib/proof";
import { REPO, short, tx, WARNING } from "@/lib/site";
import { cn } from "@/lib/utils";

/** A picture, or the part of it from (x0, y0) to (x1, y1), as large as its place allows. */
function Shot({ name, w, h, alt, part: [x0, y0, x1, y1] = [0, 0, 1, 1] }: { name: string; w: number; h: number; alt: string; part?: number[] }) {
  const ratio = (w * (x1 - x0)) / (h * (y1 - y0));
  return (
    <div className="@container-size grid min-h-0 flex-1 place-items-center">
      <a href={`/media/${name}.png`} target="_blank" className="relative block overflow-hidden rounded-xl border shadow-xl md:rounded-2xl" style={{ width: `min(100cqw, ${(100 * ratio).toFixed(2)}cqh)`, aspectRatio: ratio }}>
        <Image src={`/media/${name}.png`} width={w} height={h} alt={alt} sizes="100vw" priority className="absolute max-w-none" style={{ width: `${100 / (x1 - x0)}%`, left: `${(-100 * x0) / (x1 - x0)}%`, top: `${(-100 * y0) / (y1 - y0)}%` }} />
      </a>
    </div>
  );
}

const ORDER = [["Side", "Sell"], ["Size", "2 SOL"], ["Price", "at least 59.5"], ["Window", "23:00–23:30 UTC"]];

const SLIDES: { title: string; line: string; body: React.ReactNode }[] = [
  {
    title: "Perps ask you to watch a desk",
    line: "Your decision lives in a model, a calendar or a note. The order lives on another screen.",
    body: (
      <div className="grid min-h-0 flex-1 gap-5 md:grid-cols-4 md:grid-rows-[1fr_1fr]">
        <Tile join="right" className="hidden md:flex"><Chips items={["Sheets", "Excel", "Calendar", "Notion", "Your AI"]} /></Tile>
        <div data-tile className="flex min-h-0 flex-col md:col-span-2 md:row-span-2">
          <Shot name="trading-desk" w={1672} h={941} alt="A cartoon: a trader buried in screens, then resting while a sheet and a phone do the work" />
        </div>
        <Tile band="green" className="hidden md:flex"><Stat value="1" label="signature, in your own wallet" /></Tile>
        <Tile wedge="purple" join="right" className="hidden md:flex"><Blob tone="yellow" /><p className="mt-auto text-muted-foreground">Decide where you already are.</p></Tile>
        <Tile wedge="blue" className="hidden md:flex"><Stat value="6" label="fills from a real sheet on devnet, signed by a test script" /></Tile>
      </div>
    ),
  },
  {
    title: "Caltab puts the order where you work",
    line: "A sheet, a calendar event, a Notion line or your AI writes it. Your wallet signs it.",
    body: <Shot name="desk-to-caltab" w={3840} h={2160} alt="Six trading screens become Sheets, Calendar, Notion and an AI agent writing one order that you sign" />,
  },
  {
    title: "Six steps, two of them yours",
    line: "Model or say it, read back exact numbers, sign, and the fill comes back as proof.",
    body: <Shot name="order-flow" w={3840} h={4600} part={[0, 0.1, 1, 0.335]} alt="The six steps: model, say it, read back, sign, land, proof" />,
  },
  {
    title: "Google Sheets: your model sizes the hedge",
    line: "Positions, shocks, fills and =HEDGE() in one workbook. Excel gets an add-in, tested on a simulated workbook so far.",
    body: (
      <>
        <Shot name="model-hedge" w={3284} h={354} alt="A model sheet that sizes a sale of 40 SOL to hold a treasury steady" />
        <div className="flex min-h-0 flex-[3] flex-col">
          <Shot name="sheets" w={3284} h={2648} part={[0, 0, 1, 0.66]} alt="The Caltab workbook: positions, filled orders and price charts" />
        </div>
      </>
    ),
  },
  {
    title: "Calendar: orders are events",
    line: "The event is the time window. Its title says what happened to the order.",
    body: <Shot name="calendar" w={1400} h={400} alt="A Google Calendar schedule of orders marked filled" />,
  },
  {
    title: "Notion: orders in plain words",
    line: "Write a line, get the exact numbers back and a link to sign.",
    body: <Shot name="notion" w={1030} h={544} alt="A Notion order page with its read-back, sign link and status" />,
  },
  {
    title: "Your AI drafts and watches; you sign",
    line: "Claude or another assistant that takes MCP connectors. It has no way to sign.",
    body: <Shot name="ai-agent" w={3720} h={1760} part={[0.027, 0.085, 0.33, 0.975]} alt="A chat where Claude drafts an order that stays pending until you sign it" />,
  },
  {
    title: "Sign in your own wallet",
    line: "Scan with Solana Pay when it is due, or sign ahead and let the relay send it inside its window.",
    body: (
      <div className="m-auto w-full max-w-md space-y-4 rounded-3xl border bg-white p-6 text-xl shadow-xl md:p-8 md:text-2xl">
        <dl className="grid grid-cols-2 gap-y-2 tabular-nums">
          {ORDER.map(([k, v]) => (
            <div key={k} className="contents">
              <dt className="text-muted-foreground">{k}</dt>
              <dd className="text-right">{v}</dd>
            </div>
          ))}
        </dl>
        <p aria-hidden className="rounded-full bg-foreground py-2 text-center font-semibold text-background">Approve</p>
      </div>
    ),
  },
  {
    title: "On time, or the bond pays you",
    line: "A bonded keeper lands the order in its window. The relay holds no key.",
    body: <Shot name="architecture" w={3840} h={2400} part={[0, 0.15, 1, 0.9]} alt="Your tools, the worker and relay, your wallet, the keeper and Solana, and how an order moves between them" />,
  },
  {
    title: "Run on devnet, checkable by anyone",
    line: "Devnet orders use a test venue in Phoenix's order format.",
    body: (
      <ul className="m-auto w-full max-w-3xl divide-y rounded-3xl border bg-white px-6 md:text-xl">
        {PROOF.map(({ what, ids }) => (
          <li key={what} className="py-3 md:py-5">
            <p>{what}</p>
            <p className="flex flex-wrap gap-x-4 text-sm tabular-nums text-muted-foreground md:text-base">
              {ids.map((id) => <a key={id} href={tx(id)} className={link}>{short(id)}</a>)}
            </p>
          </li>
        ))}
      </ul>
    ),
  },
  {
    title: "One dashboard for all of it",
    line: "Prices, positions, orders by source, fills, limits and connections. Shown here with sample data.",
    body: <Shot name="dashboard" w={1600} h={900} alt="The Caltab dashboard overview with price charts, positions and orders" />,
  },
  {
    title: "Solana perps from the tools you already use",
    line: `Runs on Solana devnet. ${WARNING}`,
    body: (
      <div className="m-auto flex flex-wrap justify-center gap-3">
        <Link href="/get-started" className={cn(buttonVariants({ size: "lg" }), "h-14 px-8 text-lg")}>Get started</Link>
        <a href={REPO} className={cn(buttonVariants({ size: "lg", variant: "outline" }), "h-14 px-8 text-lg")}>Read the code</a>
      </div>
    ),
  },
];

export function Deck() {
  const [at, setAt] = useState(0);
  const touch = useRef<number | null>(null);
  const go = useCallback((to: (now: number) => number) => setAt((now) => Math.max(0, Math.min(SLIDES.length - 1, to(now)))), []);

  // the slide is in the address, so a reload or a shared link opens the same one
  useEffect(() => {
    const read = () => go(() => (Number(location.hash.slice(1)) || 1) - 1);
    const first = setTimeout(read, 0);
    window.addEventListener("hashchange", read);
    return () => {
      clearTimeout(first);
      window.removeEventListener("hashchange", read);
    };
  }, [go]);
  const turn = useCallback(
    (to: (now: number) => number) =>
      go((now) => {
        const next = Math.max(0, Math.min(SLIDES.length - 1, to(now)));
        history.replaceState(history.state, "", `#${next + 1}`);
        return next;
      }),
    [go],
  );

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      // space on a button or link presses it
      if (e.key === " " && (e.target as Element).closest("a, button")) return;
      const to = { ArrowRight: 1, ArrowDown: 1, PageDown: 1, " ": 1, ArrowLeft: -1, ArrowUp: -1, PageUp: -1, Home: -99, End: 99 }[e.key];
      if (!to) return;
      e.preventDefault();
      turn((now) => now + to);
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [turn]);

  const slide = SLIDES[at];
  return (
    <main
      data-page
      className="flex h-dvh flex-col overflow-hidden bg-[radial-gradient(ellipse_at_center,transparent_45%,#eef0f6_100%)]"
      onTouchStart={(e) => (touch.current = e.touches[0].clientX)}
      onTouchEnd={(e) => {
        const moved = e.changedTouches[0].clientX - (touch.current ?? e.changedTouches[0].clientX);
        if (Math.abs(moved) > 50) turn((now) => now - Math.sign(moved));
      }}
    >
      <div role="progressbar" aria-label="Slides seen" aria-valuemin={1} aria-valuemax={SLIDES.length} aria-valuenow={at + 1} className="h-1 bg-border">
        <div className="h-full bg-foreground transition-[width]" style={{ width: `${((at + 1) / SLIDES.length) * 100}%` }} />
      </div>
      <section key={at} aria-live="polite" className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-4 py-4 motion-safe:animate-in motion-safe:fade-in md:px-[4vw] md:py-[3vh]">
        <header className="space-y-2 text-center">
          <h1 className="text-[clamp(1.5rem,min(3.6vw,6vh),3.75rem)] leading-tight font-semibold tracking-tight text-balance">{slide.title}</h1>
          <p className="mx-auto max-w-4xl text-[clamp(0.95rem,min(1.5vw,2.6vh),1.5rem)] text-balance text-muted-foreground">{slide.line}</p>
        </header>
        <div className="flex min-h-0 flex-1 flex-col gap-3">{slide.body}</div>
      </section>
      <nav aria-label="Slides" className="flex items-center justify-between gap-3 px-4 pb-3">
        <Link href="/" className={cn(link, "text-sm text-muted-foreground")}>Caltab</Link>
        <div className="flex items-center gap-3">
          <Button variant="outline" size="icon" aria-label="Previous slide" disabled={at === 0} onClick={() => turn((n) => n - 1)}><ChevronLeft /></Button>
          <p className="min-w-14 text-center text-sm tabular-nums">{at + 1} / {SLIDES.length}</p>
          <Button variant="outline" size="icon" aria-label="Next slide" disabled={at === SLIDES.length - 1} onClick={() => turn((n) => n + 1)}><ChevronRight /></Button>
        </div>
      </nav>
    </main>
  );
}
