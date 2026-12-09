import type { Metadata } from "next";
import { Around, Sections } from "@/components/legal";
import { link, Page } from "@/components/site";
import { REPO, WARNING } from "@/lib/site";

export const metadata: Metadata = { title: "Caltab privacy" };

export default function Privacy() {
  return (
    <Page title="Privacy" line="What the hosted devnet demo stores and what it can open." around={<Around other="/terms" label="Read Terms" />}>
      <Sections
        items={[
          ["Never", <p key="a">Caltab never holds, asks for or stores a private key or seed phrase.</p>],
          [
            "What is stored",
            <ul key="b" className="list-disc pl-5">
              <li>Your wallet address.</li>
              <li>The ids of the things you connect.</li>
              <li>Your order rows and the transactions you signed.</li>
              <li>Your Notion token, encrypted so that only the worker can open it.</li>
              <li>Logs, without the contents of your cells.</li>
            </ul>,
          ],
          ["What is accessed", <p key="c">Only what you share with Caltab&apos;s service account or Notion integration.</p>],
          ["Deleting it", <p key="d">Disconnect and delete your data from the dashboard, under Settings. Orders that traded, are signed and live, or hold a deposit are kept and listed to you. What is already on the public chain stays there.</p>],
          ["Questions", <p key="e"><a href={`${REPO}/issues`} className={link}>Open an issue on GitHub</a>. {WARNING}</p>],
        ]}
      />
    </Page>
  );
}
