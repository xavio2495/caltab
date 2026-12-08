// What one tick costs against the real APIs, and the quota headroom at a 1-minute refresh.
// Needs the same environment as the worker. It runs real ticks on the configured sheet.
// usage: npm run measure [ticks]; tick "run sensitivities" first to measure that run too.
import { calendar } from "../src/calendar.ts";
import { sheets } from "../src/google.ts";
import { relayClient } from "../src/relay.ts";
import { tick } from "../src/sync.ts";

type Kind = "sheets read" | "sheets write" | "calendar" | "relay" | "429";
// Per minute, for one service account.
const QUOTA: Partial<Record<Kind, number>> = { "sheets read": 60, "sheets write": 60 };

export function kind(url: string, method: string): Kind | null {
  const host = new URL(url).host;
  if (host === "sheets.googleapis.com") return method === "GET" ? "sheets read" : "sheets write";
  if (host === "www.googleapis.com" && url.includes("/calendar/")) return "calendar";
  return host === "metadata.google.internal" ? null : "relay";
}

async function main(ticks: number) {
  const need = (name: string) => {
    const v = process.env[name];
    if (!v) throw new Error(`set ${name}`);
    return v;
  };
  const sheet = sheets(need("CALTAB_SHEET_ID"));
  const relay = relayClient(need("RELAY_URL"), need("RELAY_TOKEN"));
  const cal = process.env.CALTAB_CALENDAR_ID ? calendar(process.env.CALTAB_CALENDAR_ID, need("CALTAB_SHEET_ID")) : null;

  let count: Record<string, number> = {};
  const real = globalThis.fetch;
  globalThis.fetch = async (input, init) => {
    const k = kind(String(input), init?.method ?? "GET");
    const res = await real(input, init);
    if (k) count[k] = (count[k] ?? 0) + 1;
    if (res.status === 429) count["429"] = (count["429"] ?? 0) + 1;
    return res;
  };

  console.log("| tick | seconds | sheets reads | sheets writes | calendar | relay | 429 |");
  const peak: Record<string, number> = {};
  for (let i = 1; i <= ticks; i++) {
    count = {};
    const start = performance.now();
    await tick(sheet, relay, cal);
    const seconds = (performance.now() - start) / 1000;
    for (const [k, n] of Object.entries(count)) peak[k] = Math.max(peak[k] ?? 0, n);
    console.log(`| ${i} | ${seconds.toFixed(1)} | ${["sheets read", "sheets write", "calendar", "relay", "429"].map((k) => count[k] ?? 0).join(" | ")} |`);
    if (i < ticks) await new Promise((done) => setTimeout(done, Math.max(0, 60_000 - seconds * 1000)));
  }
  for (const [k, limit] of Object.entries(QUOTA)) console.log(`${k}: peak ${peak[k] ?? 0} of ${limit} a minute`);
}

if (import.meta.main) await main(Number(process.argv[2]) || 5);
