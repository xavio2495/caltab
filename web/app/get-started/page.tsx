import type { Metadata } from "next";
import { SetupChooser } from "@/components/setup-chooser";
import { link, Page } from "@/components/site";
import { REPO } from "@/lib/site";

export const metadata: Metadata = { title: "Get started with Caltab" };

export default function GetStarted() {
  return (
    <Page title="Get started" line="Set up only what you use. Sign in with your wallet and keep your key.">
      {!process.env.NEXT_PUBLIC_SERVICE_ACCOUNT_EMAIL && <p role="status" className="rounded-2xl border p-4 text-center text-sm">Hosted sign-up is not open yet. You can look around, or run Caltab yourself today.</p>}
      <SetupChooser />
      <p className="text-center text-muted-foreground">
        Prefer your own servers? <a href={REPO} className={link}>Run the same containers yourself</a>.
      </p>
    </Page>
  );
}
