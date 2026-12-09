import type { Metadata } from "next";
import Link from "next/link";
import { SetupChooser } from "@/components/setup-chooser";
import { link, Page, Tile } from "@/components/site";
import { REPO } from "@/lib/site";

export const metadata: Metadata = { title: "Get started with Caltab" };

export default function GetStarted() {
  return (
    <Page title="Get started" line="Set up only what you use. Sign in with your wallet and keep your key.">
      {!process.env.NEXT_PUBLIC_SERVICE_ACCOUNT_EMAIL && <p role="status" className="rounded-3xl border bg-white/80 p-4 text-center text-sm md:col-span-6">Hosted sign-up is not open yet. You can look around, or run Caltab yourself today.</p>}
      <Tile className="md:col-span-6">
        <SetupChooser />
      </Tile>
      <Tile className="md:col-span-3">
        <h2 className="text-xl font-semibold tracking-tight">Your key stays yours</h2>
        <p className="text-muted-foreground">Signing in is a message your wallet signs. It moves nothing. <Link href="/security" className={link}>How it is kept safe</Link>.</p>
      </Tile>
      <Tile className="md:col-span-3">
        <h2 className="text-xl font-semibold tracking-tight">Prefer your own servers?</h2>
        <p className="text-muted-foreground"><a href={REPO} className={link}>Run the same containers yourself</a>.</p>
      </Tile>
    </Page>
  );
}
