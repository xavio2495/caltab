import type { Metadata } from "next";
import { link, Page } from "@/components/site";
import { short, tx } from "@/lib/site";

export const metadata: Metadata = { title: "Caltab security" };

const HOLDS = [
  { title: "No key outside your wallet", line: "Sheets, calendar, worker and relay hold no private key or seed phrase of yours.", accent: "bg-purple" },
  { title: "The relay can't sign", line: "It builds your order and sends what you signed. The signature is only ever yours.", accent: "bg-blue" },
  { title: "On time, or the bond pays you", line: "A bonded keeper lands your order in its window, or its bond is yours.", accent: "bg-green" },
];

const PROOF: { what: string; ids: string[] }[] = [
  { what: "Bonded keeper landed an order about 3 s after its window opened", ids: ["2JRYv2hBY6FwKZkZPBazZRoo6BHA8ScxJJbM6ysHzbDKXfLQk8mniuvQK5tApEQsFCR82kkkHHMaXiytXyNtJAyc"] },
  { what: "Keeper cut off on purpose: nothing landed, and the claim paid 0.02 SOL", ids: ["Dkorhrv4HMBgyik4UtC8qopt451p4HwVRues1pUQDj3sFL7LPXztiG9RTLzHmadQWUmaHhQZGmm4WrCyKorH48o"] },
  {
    what: "Six fills from a real Google Sheet, signed by a test script",
    ids: [
      "38fzizdafbG2BMXJ4efAEV8GSSDMALVBGUDNsKtcjMCzq94SaJoc1juVS2jbueoBBeVeJKtfrtu7avKYbXuxSWRi",
      "xV5fggYHyHwQApRZ4TYrELj2Tgdob9YVseWK6FrB4KCNp9YASgQYnuZ4sy7BUE3YNjXJiw6uvR6Pi7erXTiXUk5",
      "4b8BdVA3tceyGSzF6WPVguRSgZCo4HWKDKgyUydTuww49DXJPEs3URftUtSnGxNU6njQjY26t3Tp1TETGKkVUpev",
      "4ppvXijWa6DX3N9QtzoJJkYzN6WsToF7cLQ1M7akzpkvLtB7FW8JCzG42cn1etkVnXByayBSfuno4fDraHFjCpX8",
      "zN6JX9k6RnppqKUHiA8LyM8Y6ta5uxvo4FDN1ta39Xb9hq2Qct14UkLGChNqxxgFAK2CwMGRw1XLS1NiRgXLAPC",
      "31sQfv3QpTNd8Zp6gSva2rB4ta8PNhQWPKBtP19ERjkZm9yHB8AW4D7xRhDBDG4ANvG68cmS86sk1NqaRpaLyvQC",
    ],
  },
  {
    what: "Deposits returned after the window",
    ids: [
      "5iRUeckjqndCJtLYYhJsoijCrSn7XGaW5giVp92QFTX8MUY6BSHiE617GXTfgQ3qDwy3uuHPDDcfcQpT88JyCDAq",
      "5GpPpS7KrB8cZJFWYC8CHEvK5aZiLhWVr9ekHMDXsGygWrB3FdrL4s3zv5NLiktyubfgzu55pnypzD6n5kR7W927",
    ],
  },
];

export default function Security() {
  return (
    <Page title="Your key stays in your wallet" line="Caltab prepares orders. Only you can sign them.">
      <ul className="grid gap-8 md:grid-cols-3">
        {HOLDS.map(({ title, line, accent }) => (
          <li key={title}>
            <span aria-hidden className={`block h-1 w-10 rounded-full ${accent}`} />
            <h2 className="mt-4 text-lg font-semibold">{title}</h2>
            <p className="mt-1 text-muted-foreground">{line}</p>
          </li>
        ))}
      </ul>
      <section aria-labelledby="proof" className="space-y-6">
        <h2 id="proof" className="text-2xl font-semibold tracking-tight">Measured on devnet</h2>
        <dl className="grid grid-cols-2 gap-4">
          {[["0.6–0.8 s", "to record a fill after confirmation"], ["5.8–8.3 s", "for one full sheet refresh"]].map(([value, label]) => (
            <div key={label} className="flex flex-col rounded-2xl border p-5">
              <dt className="order-2 text-sm text-muted-foreground">{label}</dt>
              <dd className="text-3xl font-semibold tracking-tight tabular-nums">{value}</dd>
            </div>
          ))}
        </dl>
        <ul className="divide-y border-y">
          {PROOF.map(({ what, ids }) => (
            <li key={what} className="space-y-1 py-4">
              <p>{what}</p>
              <p className="flex flex-wrap gap-x-3 text-sm tabular-nums text-muted-foreground">
                {ids.map((id) => (
                  <a key={id} href={tx(id)} className={link}>{short(id)}</a>
                ))}
              </p>
            </li>
          ))}
        </ul>
        <p className="text-sm text-muted-foreground">Devnet orders use a test venue in Phoenix&apos;s order format.</p>
      </section>
    </Page>
  );
}
