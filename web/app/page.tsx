import Image from "next/image";
import { Hero } from "@/components/hero";
import { buttonVariants } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

const REPO = "https://github.com/xavio2495/caltab";
const NAV = [["#how", "How it works"], ["#start", "Get started"], ["#security", "Security"], [REPO, "GitHub"]];
// names with no logo file are shown as text alone
const WORKS_WITH: [name: string, logo?: string][] = [
  ["Google Sheets", "google-sheets.svg"], ["Excel"], ["Google Calendar", "google-calendar.svg"], ["Notion", "notion.svg"], ["Claude", "claude.svg"], ["ChatGPT"], ["Grok"],
  ["Phantom", "phantom.png"], ["Solflare", "solflare.png"], ["Phoenix", "phoenix.svg"], ["Solana", "solana.svg"],
];

const tx = (id: string) => `https://explorer.solana.com/tx/${id}?cluster=devnet`;
const short = (id: string) => `${id.slice(0, 4)}…${id.slice(-4)}`;

// six orders from a real Google Sheet, signed by a test script
const FILLS = [
  "38fzizdafbG2BMXJ4efAEV8GSSDMALVBGUDNsKtcjMCzq94SaJoc1juVS2jbueoBBeVeJKtfrtu7avKYbXuxSWRi",
  "xV5fggYHyHwQApRZ4TYrELj2Tgdob9YVseWK6FrB4KCNp9YASgQYnuZ4sy7BUE3YNjXJiw6uvR6Pi7erXTiXUk5",
  "4b8BdVA3tceyGSzF6WPVguRSgZCo4HWKDKgyUydTuww49DXJPEs3URftUtSnGxNU6njQjY26t3Tp1TETGKkVUpev",
  "4ppvXijWa6DX3N9QtzoJJkYzN6WsToF7cLQ1M7akzpkvLtB7FW8JCzG42cn1etkVnXByayBSfuno4fDraHFjCpX8",
  "zN6JX9k6RnppqKUHiA8LyM8Y6ta5uxvo4FDN1ta39Xb9hq2Qct14UkLGChNqxxgFAK2CwMGRw1XLS1NiRgXLAPC",
  "31sQfv3QpTNd8Zp6gSva2rB4ta8PNhQWPKBtP19ERjkZm9yHB8AW4D7xRhDBDG4ANvG68cmS86sk1NqaRpaLyvQC",
];
const RETURNS = [
  "5iRUeckjqndCJtLYYhJsoijCrSn7XGaW5giVp92QFTX8MUY6BSHiE617GXTfgQ3qDwy3uuHPDDcfcQpT88JyCDAq",
  "5GpPpS7KrB8cZJFWYC8CHEvK5aZiLhWVr9ekHMDXsGygWrB3FdrL4s3zv5NLiktyubfgzu55pnypzD6n5kR7W927",
];
// the bonded keeper: one order landed on time, one missed on purpose
const BONDED: [label: string, id: string][] = [
  ["Landed about 3 s after its window opened:", "2JRYv2hBY6FwKZkZPBazZRoo6BHA8ScxJJbM6ysHzbDKXfLQk8mniuvQK5tApEQsFCR82kkkHHMaXiytXyNtJAyc"],
  ["Keeper cut off on purpose, claim paid 0.02 SOL:", "Dkorhrv4HMBgyik4UtC8qopt451p4HwVRues1pUQDj3sFL7LPXztiG9RTLzHmadQWUmaHhQZGmm4WrCyKorH48o"],
];

const link = "rounded-sm underline underline-offset-4 outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-blue";

function TxLinks({ ids }: { ids: string[] }) {
  return (
    <ul className="flex flex-wrap gap-x-3 gap-y-1 text-xs tabular-nums text-muted-foreground">
      {ids.map((id) => (
        <li key={id}><a href={tx(id)} className={link}>{short(id)}</a></li>
      ))}
    </ul>
  );
}

function Shot({ src, width, height, alt }: { src: string; width: number; height: number; alt: string }) {
  return (
    <a href={src} className="block overflow-hidden rounded-2xl border bg-black outline-none focus-visible:ring-3 focus-visible:ring-blue">
      <Image src={src} width={width} height={height} alt={alt} sizes="(min-width: 1024px) 500px, 100vw" className="h-auto w-full" />
    </a>
  );
}

function SignCard() {
  return (
    <figure className="rounded-2xl border bg-card p-5">
      <p className="text-sm text-muted-foreground">Review, then sign</p>
      <p className="mt-2 text-lg font-semibold">Sell 2 SOL, at least 59.5</p>
      <p className="text-sm text-muted-foreground">23:00 to 23:30 UTC · devnet</p>
      <p aria-hidden className="mt-5 rounded-4xl bg-foreground py-2 text-center text-sm font-semibold text-background">Approve</p>
      <figcaption className="mt-3 text-xs text-muted-foreground">Illustration. Sign now with Solana Pay, or sign ahead. Tested with Solflare.</figcaption>
    </figure>
  );
}

const STEPS: { title: string; line: string; visual: React.ReactNode; wide?: boolean }[] = [
  {
    title: "Model it, or say it",
    line: "Your model sizes the hedge, or you write the order in plain words.",
    // a very wide table: full width, and scrolled sideways on a phone so it stays readable
    wide: true,
    visual: (
      <div tabIndex={0} role="region" aria-label="The model tab" className="overflow-x-auto rounded-2xl border bg-black outline-none focus-visible:ring-3 focus-visible:ring-blue">
        <Image src="/media/model-hedge.png" width={3284} height={354} sizes="1000px" alt="A model in the sheet: driver sol_price, target treasury, and the computed hedge of minus 40 SOL with status ok" className="h-auto w-full min-w-[46rem]" />
      </div>
    ),
  },
  {
    title: "Read back exact numbers",
    line: "Side, size, price and time window, before anything is signed.",
    visual: <Shot src="/media/notion.png" width={1030} height={544} alt="A Notion page titled sell 2 SOL at 59.5, with the order read back and status pending" />,
  },
  { title: "Sign in your own wallet", line: "The only key stays with you.", visual: <SignCard /> },
  {
    title: "It lands in its window",
    line: "FILLED returns to your row and your event. With a bonded keeper, a miss pays you.",
    visual: <Shot src="/media/calendar.png" width={1400} height={400} alt="Google Calendar events such as Sell 2 SOL at 58.39 or better, each marked Caltab filled" />,
  },
];

const START: { id: string; name: string; steps: React.ReactNode[] }[] = [
  {
    id: "sheets",
    name: "Google Sheets",
    steps: [
      <>Run the worker and relay yourself, from <a href={REPO} className={link}>the repository</a>.</>,
      "Share your sheet with your worker's service account.",
      "The worker sets up every tab, style and chart. Add your wallet's public address.",
      "A \"Make a copy\" template is coming.",
    ],
  },
  {
    id: "notion",
    name: "Notion",
    steps: ["Create a Notion integration and connect it to one page.", "Give your worker the integration and the page.", "The worker builds the databases. Write an order in words and tick Create."],
  },
  {
    id: "excel",
    name: "Excel",
    steps: [
      <>Download the <a href="/excel/manifest.xml" className={link}>add-in manifest</a> and sideload it.</>,
      "Enter your own relay's address and token in the task pane.",
      "Press Create tabs. Tested on a simulated workbook so far.",
    ],
  },
  {
    id: "ai",
    name: "Your AI",
    steps: ["Self-host the MCP server beside your relay.", "Add it as a connector and sign in with your wallet.", "Your AI can read, draft and watch. It can never sign."],
  },
  {
    id: "calendar",
    name: "Calendar",
    steps: [
      "Share a calendar with your worker.",
      <>Title an event <span className="text-foreground tabular-nums">Sell 2 SOL at 59.5 between 23:00 and 23:30 UTC</span>.</>,
      "Open the link in the event and sign. The status shows under the title.",
    ],
  },
];

const SECURITY = [
  { title: "No key outside your wallet", line: "Sheets, calendar, worker and relay hold no private key or seed phrase.", accent: "bg-purple" },
  { title: "The relay can't sign", line: "It builds your order and sends what you signed. The signature is only ever yours.", accent: "bg-blue" },
  { title: "On time, or the bond pays you", line: "A bonded keeper lands your order in its window, or its bond is yours. Proven on devnet with a landing and a deliberate miss.", accent: "bg-green" },
];

function Heading({ id, children }: { id: string; children: React.ReactNode }) {
  return <h2 id={id} className="mx-auto max-w-2xl text-center text-3xl font-semibold tracking-tight text-balance sm:text-4xl">{children}</h2>;
}

const section = "mx-auto w-full max-w-5xl scroll-mt-4 space-y-10 px-5 py-16 md:py-24";

export default function Home() {
  return (
    <>
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:z-10 focus:bg-foreground focus:p-3 focus:text-background">Skip to content</a>
      <header className="mx-auto flex w-full max-w-5xl flex-wrap items-center justify-between gap-x-6 gap-y-3 px-5 py-4">
        <a href="#main" className="flex items-center gap-2 font-semibold tracking-tight">
          <Image src="/caltab-icon.svg" width={28} height={28} alt="" />
          Caltab
        </a>
        <nav aria-label="Main" className="order-3 flex w-full justify-between gap-4 text-sm text-muted-foreground md:order-2 md:w-auto md:gap-8">
          {NAV.map(([href, label]) => (
            <a key={label} href={href} className="rounded-sm py-1 outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-blue">{label}</a>
          ))}
        </nav>
        <a href="#start" className={buttonVariants({ className: "order-2 md:order-3" })}>Get started</a>
      </header>

      <main id="main" className="flex-1">
        <Hero />

        <section aria-label="Works with" className="border-y">
          <div className="mx-auto flex max-w-5xl flex-col gap-4 px-5 py-8 md:flex-row md:items-center md:gap-10">
            <p className="shrink-0 text-sm text-muted-foreground">Works where you already work</p>
            <ul className="flex flex-wrap gap-x-6 gap-y-2 font-semibold tracking-tight">
              {WORKS_WITH.map(([name, logo]) => (
                <li key={name} className="flex items-center gap-2">
                  {/* one colour, so colour stays an accent on this page */}
                  {logo && <Image src={`/logos/${logo}`} width={18} height={18} alt="" unoptimized className={`size-[18px] object-contain ${logo.endsWith(".svg") ? "brightness-0 invert" : "rounded-sm grayscale"}`} />}
                  {name}
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section id="how" aria-labelledby="how-title" className={section}>
          <Heading id="how-title">How it works</Heading>
          <ol className="space-y-12 md:space-y-16">
            {STEPS.map(({ title, line, visual, wide }, i) => (
              <li key={title} className={`grid grid-cols-1 items-center gap-5 ${wide ? "" : "md:grid-cols-[2fr_3fr] md:gap-12"}`}>
                <div>
                  <p aria-hidden className="text-4xl font-semibold text-muted-foreground">{i + 1}</p>
                  <h3 className="mt-2 text-xl font-semibold">{title}</h3>
                  <p className="mt-1 text-muted-foreground">{line}</p>
                </div>
                {visual}
              </li>
            ))}
          </ol>
          <Shot src="/media/order-flow.png" width={3840} height={4600} alt="Flow diagram: from Sheets, Excel, Calendar, Notion or an AI agent, through your worker and relay, signed in your wallet, to Phoenix perps on Solana" />
        </section>

        <section id="start" aria-labelledby="start-title" className={section}>
          <Heading id="start-title">Get started</Heading>
          <Tabs defaultValue="sheets">
            <TabsList aria-label="Choose your tool">
              {START.map((t) => (
                <TabsTrigger key={t.id} value={t.id}>{t.name}</TabsTrigger>
              ))}
            </TabsList>
            {START.map((t) => (
              <TabsContent key={t.id} value={t.id} className="mx-auto w-full max-w-xl rounded-3xl border bg-card p-6">
                <ol className="space-y-4">
                  {t.steps.map((step, i) => (
                    <li key={i} className="flex gap-3">
                      <span aria-hidden className="flex size-6 shrink-0 items-center justify-center rounded-full bg-muted text-xs">{i + 1}</span>
                      <span className="min-w-0 break-words text-muted-foreground">{step}</span>
                    </li>
                  ))}
                </ol>
              </TabsContent>
            ))}
          </Tabs>
          <p className="text-center text-muted-foreground">
            Self-host: <a href={REPO} className={link}>run the same containers yourself</a>.
          </p>
        </section>

        <section id="security" aria-labelledby="security-title" className={section}>
          <Heading id="security-title">Your key stays in your wallet</Heading>
          <ul className="grid gap-8 md:grid-cols-3">
            {SECURITY.map(({ title, line, accent }) => (
              <li key={title}>
                <span aria-hidden className={`block h-1 w-10 rounded-full ${accent}`} />
                <h3 className="mt-4 text-lg font-semibold">{title}</h3>
                <p className="mt-1 text-muted-foreground">{line}</p>
              </li>
            ))}
          </ul>
          <ul className="flex flex-col items-center gap-2 text-center text-sm text-muted-foreground">
            {BONDED.map(([label, id]) => (
              <li key={id}>{label} <a href={tx(id)} className={`tabular-nums ${link}`}>{short(id)}</a></li>
            ))}
          </ul>
        </section>

        <section id="measured" aria-labelledby="measured-title" className={section}>
          <Heading id="measured-title">Measured on devnet</Heading>
          <dl className="grid gap-8 text-center md:grid-cols-3">
            {[
              { value: "6 fills", label: "from a real Google Sheet, signed by a test script", ids: FILLS },
              { value: "0.6–0.8 s", label: "to record a fill after confirmation", ids: [] },
              { value: "5.8–8.3 s", label: "for one full sheet refresh", ids: [] },
            ].map(({ value, label, ids }) => (
              <div key={label} className="flex flex-col items-center gap-2">
                <dt className="order-2 max-w-60 text-sm text-muted-foreground">{label}</dt>
                <dd className="order-1 text-4xl font-semibold tracking-tight tabular-nums">{value}</dd>
                {ids.length > 0 && <dd className="order-3 max-w-72 [&_ul]:justify-center"><TxLinks ids={ids} /></dd>}
              </div>
            ))}
          </dl>
          <div className="flex flex-col items-center gap-2 text-sm text-muted-foreground">
            <p>Deposits returned after the window:</p>
            <TxLinks ids={RETURNS} />
            <p className="mt-4 text-center">Devnet orders use a test venue in Phoenix&apos;s order format.</p>
          </div>
        </section>

        <section aria-labelledby="cta-title" className="border-t">
          <div className="space-y-8 px-5 py-20 text-center md:py-28">
            <Heading id="cta-title">Keep your model. Add the order.</Heading>
            <div className="flex flex-wrap justify-center gap-3">
              <a href="#start" className={buttonVariants({ size: "lg" })}>Get started</a>
              <a href={REPO} className={buttonVariants({ size: "lg", variant: "outline", className: "border-foreground/30!" })}>View on GitHub</a>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t">
        <div className="mx-auto max-w-5xl space-y-2 px-5 py-8 text-sm text-muted-foreground">
          <p>Perpetual futures can lose your whole deposit, and rules differ by country: check yours. Not legal or financial advice.</p>
          <p><a href={REPO} className={link}>GitHub</a></p>
        </div>
      </footer>
    </>
  );
}
