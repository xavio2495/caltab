import Image from "next/image";
import Link from "next/link";
import { Loop, Trail } from "@/components/landing-cards";
import { Header, Legal } from "@/components/site";
import { buttonVariants } from "@/components/ui/button";
import { WARNING } from "@/lib/site";
import { cn } from "@/lib/utils";

// where an order goes and what holds it to its terms
const PARTS: { name: string; does?: string; logo?: string }[] = [
  { name: "Phoenix", does: "perps", logo: "phoenix.svg" },
  { name: "Solana", logo: "solana.svg" },
  { name: "Solana Pay" },
  { name: "Durable nonces" },
  { name: "Lighthouse", does: "time guard" },
  { name: "Memo" },
  { name: "Jupiter", does: "odds" },
  { name: "PREDICT", does: "odds" },
];

export default function Home() {
  return (
    // one screen; it scrolls only where text is zoomed or the window is tiny
    <div className="flex h-dvh flex-col overflow-y-auto">
      <Header />
      <main className="relative flex flex-1 flex-col items-center justify-center px-5 py-4 text-center">
        <div className="relative mx-auto flex h-full w-full max-w-6xl flex-1 flex-col items-center justify-center">
          <Loop />
          <h1 className="max-w-3xl text-4xl leading-[1.05] font-semibold tracking-tight text-balance sm:text-5xl lg:text-6xl">Solana perps from the tools you already use.</h1>
          <p className="mt-5 max-w-md text-base text-balance text-muted-foreground sm:text-lg">Sheets, Excel, Calendar, Notion or your AI. Your wallet signs.</p>
          <div className="relative mt-7 flex flex-wrap justify-center gap-3">
            <Link href="/get-started" className={buttonVariants({ size: "lg" })}>Get started</Link>
            <Link href="/how-it-works" className={cn(buttonVariants({ size: "lg", variant: "outline" }))}>See how it works</Link>
          </div>
          <Trail />
        </div>
      </main>
      <footer className="border-t px-5 py-3 text-center">
        <ul aria-label="Where orders go" className="mx-auto flex max-w-6xl flex-wrap justify-center gap-x-6 gap-y-1 text-sm font-medium">
          {PARTS.map(({ name, does, logo }) => (
            <li key={name} className="flex items-center gap-1.5">
              {logo && <Image src={`/logos/${logo}`} width={16} height={16} alt="" unoptimized className="size-4 object-contain brightness-0" />}
              {name}
              {does && <span className="font-normal text-muted-foreground">{does}</span>}
            </li>
          ))}
        </ul>
        <p className="mt-2 text-xs text-muted-foreground">Runs on Solana devnet. {WARNING} <Legal /></p>
      </footer>
    </div>
  );
}
