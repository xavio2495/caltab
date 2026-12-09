import Image from "next/image";
import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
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
      <Link href="/app" className={cn(buttonVariants({ variant: "outline" }), "order-2 md:order-3")}>Open dashboard</Link>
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
    <footer className="border-t">
      <p className="mx-auto max-w-6xl px-5 py-6 text-sm text-muted-foreground">{WARNING} <Legal /></p>
    </footer>
  );
}

/** A text page: header, one centred title and line, then the content. */
export function Page({ title, line, children }: { title: string; line: string; children: React.ReactNode }) {
  return (
    <>
      <Header />
      <main className="mx-auto w-full max-w-4xl flex-1 space-y-16 px-5 py-12 md:py-20">
        <div className="space-y-4 text-center">
          <h1 className="text-4xl font-semibold tracking-tight text-balance md:text-5xl">{title}</h1>
          <p className="mx-auto max-w-xl text-lg text-balance text-muted-foreground">{line}</p>
        </div>
        {children}
      </main>
      <Footer />
    </>
  );
}
