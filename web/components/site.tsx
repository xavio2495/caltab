import Image from "next/image";
import Link from "next/link";
import { Account } from "@/components/account";
import { REPO, WARNING } from "@/lib/site";
import { cn } from "@/lib/utils";

export const focus = "rounded-sm outline-none focus-visible:ring-3 focus-visible:ring-blue";
export const link = cn(focus, "underline underline-offset-4 hover:text-foreground");

const NAV = [["/how-it-works", "How it works"], ["/security", "Security"], ["/get-started", "Get started"]];

export function Header() {
  return (
    <header className="relative mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-x-6 gap-y-2 px-5 py-3">
      {/* on one baseline: the name stands on the line the icon stands on */}
      <Link href="/" className={cn(focus, "flex items-baseline gap-2.5 text-[1.75rem] leading-none font-semibold tracking-tight")}>
        <Image src="/caltab-icon.svg" width={34} height={34} alt="" className="invert" />
        Caltab
      </Link>
      <nav aria-label="Main" className="order-3 flex w-full justify-between gap-4 text-sm text-muted-foreground md:order-2 md:w-auto md:gap-8">
        {NAV.map(([href, label]) => (
          <Link key={href} href={href} className={cn(focus, "py-1 hover:text-foreground")}>{label}</Link>
        ))}
        <a href={REPO} className={cn(focus, "py-1 hover:text-foreground")}>GitHub</a>
      </nav>
      <Account className="order-2 md:order-3" />
    </header>
  );
}

export function Legal() {
  return (
    <span className="whitespace-nowrap">
      <Link href="/terms" className={link}>Terms</Link> · <Link href="/privacy" className={link}>Privacy</Link>
    </span>
  );
}

export function Footer() {
  return (
    <footer>
      <p className="mx-auto max-w-6xl px-5 py-6 text-sm text-muted-foreground">{WARNING} <Legal /></p>
    </footer>
  );
}

/** One tile of a bento grid. The grid is six wide, so a tile takes 2, 3, 4 or all 6. */
export function Tile({ className, children, ...props }: React.ComponentProps<"section">) {
  return (
    <section data-tile className={cn("flex min-w-0 flex-col gap-3 rounded-3xl border bg-white/80 p-6 shadow-sm backdrop-blur-sm md:p-8", className)} {...props}>
      {children}
    </section>
  );
}

/** A text page: header, then one grid of tiles that opens with the title. */
export function Page({ title, line, children }: { title: string; line: string; children: React.ReactNode }) {
  return (
    <>
      <Header />
      <main data-page className="mx-auto grid w-full max-w-6xl flex-1 content-start gap-3 px-5 py-6 md:grid-cols-6">
        <Tile className="justify-end md:col-span-6 md:min-h-56">
          <h1 className="text-4xl font-semibold tracking-tight text-balance md:text-6xl">{title}</h1>
          <p className="max-w-xl text-lg text-balance text-muted-foreground">{line}</p>
        </Tile>
        {children}
      </main>
      <Footer />
    </>
  );
}
