import type { Metadata } from "next";
import Link from "next/link";
import { Copy } from "@/components/copy";
import { link, Page } from "@/components/site";
import { buttonVariants } from "@/components/ui/button";
import { WalletSignIn } from "@/components/wallet-sign-in";
import { REPO } from "@/lib/site";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Get started with Caltab" };

// set at build time once the hosted service can take new users
const SERVICE_ACCOUNT = process.env.NEXT_PUBLIC_SERVICE_ACCOUNT_EMAIL;

const STEPS: { title: string; body: React.ReactNode }[] = [
  { title: "Sign in with your wallet", body: <><p>You sign a short message. It is not a transaction and costs nothing.</p><WalletSignIn /></> },
  {
    title: "Share your Google Sheet and Calendar",
    body: (
      <>
        <p>Share them, as an editor, with Caltab&apos;s service account. To show they are yours, put the code from your dashboard in cell A1 of a tab named &quot;Caltab code&quot;, and in an event titled &quot;Caltab code X&quot; on that calendar. Caltab then sets up the tabs and charts.</p>
        {SERVICE_ACCOUNT ? <Copy value={SERVICE_ACCOUNT} label="the service account address" /> : <p className="font-medium text-foreground">The address appears here when hosted sign-up opens.</p>}
      </>
    ),
  },
  { title: "Connect Notion", body: <p>Share one page with Caltab, then add a line &quot;Caltab code X&quot; to it, with the code from your dashboard. It builds the databases there.</p> },
  { title: "Add the connector to your AI", body: <p>Your dashboard shows your connector address. Your AI can read, draft and watch. It can never sign.</p> },
  { title: "Set it all from one dashboard", body: <p><Link href="/app" className={cn(buttonVariants({ variant: "outline" }))}>Open dashboard</Link></p> },
];

export default function GetStarted() {
  return (
    <Page title="Get started" line="Sign in with your wallet, share your tools, and keep your key.">
      {!SERVICE_ACCOUNT && <p role="status" className="rounded-2xl border p-4 text-center text-sm">Hosted sign-up is not open yet. You can look around, or run Caltab yourself today.</p>}
      <ol className="mx-auto max-w-xl">
        {STEPS.map(({ title, body }, i) => (
          <li key={title} className="relative flex gap-4 pb-8 last:pb-0">
            {i < STEPS.length - 1 && <span aria-hidden className="absolute top-8 bottom-0 left-4 w-px bg-border" />}
            <span aria-hidden className="flex size-8 shrink-0 items-center justify-center rounded-full border text-sm">{i + 1}</span>
            <div className="min-w-0 space-y-3 text-muted-foreground">
              <h2 className="pt-1 text-lg font-semibold text-foreground">{title}</h2>
              {body}
            </div>
          </li>
        ))}
      </ol>
      <p className="text-center text-muted-foreground">
        Prefer your own servers? <a href={REPO} className={link}>Run the same containers yourself</a>.
      </p>
    </Page>
  );
}
