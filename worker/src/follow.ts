// Following a leader: their public list of recent fills becomes events in the follower's calendar.
// Nothing is ordered and nothing signed: the event says what to write to copy the trade.
import type { Calendar } from "./calendar.ts";

/** A fill older than this is not worth proposing. */
const FRESH_MS = 3_600_000;
const FEED = /^\/v1\/feed\/([1-9A-HJ-NP-Za-km-z]{32,44}|self)\/[A-Za-z0-9_-]{43}\.json$/;

/**
 * The address as typed, only if it is a Caltab fill feed on a public https host: a hosted worker
 * fetches what a stranger typed, so nothing else is ever asked for.
 */
export function feedUrl(typed: string) {
  try {
    const url = new URL(typed.trim());
    const named = /^[a-z0-9-]+(\.[a-z0-9-]+)+$/i.test(url.hostname) && !/^[\d.]+$/.test(url.hostname) && !/\.(internal|local|localhost)$/i.test(url.hostname);
    return url.protocol === "https:" && named && !url.username && !url.port && !url.search && FEED.test(url.pathname) ? url.href : null;
  } catch {
    return null;
  }
}

type Fill = { id: string; market: string; side: "buy" | "sell"; units: number; price: number; time: number; reduceOnly: boolean };

/** Only what has the expected shape: none of a stranger's text can reach the calendar. */
const fill = (f: any): f is Fill =>
  /^[0-9a-f]{12}$/.test(f?.id) && /^[A-Z0-9]{1,16}$/.test(f.market) && (f.side === "buy" || f.side === "sell") &&
  Number.isFinite(f.units) && f.units > 0 && Number.isFinite(f.price) && f.price > 0 && Number.isFinite(f.time);

export async function follow(cal: Calendar, typed: string, now: number, request: typeof fetch = fetch) {
  const url = feedUrl(typed);
  if (!url) throw new Error("that is not a fill feed address");
  // a redirect could lead anywhere, so none is followed
  const res = await request(url, { redirect: "error", signal: AbortSignal.timeout(5_000) });
  if (!res.ok) throw new Error(res.status === 404 ? "the leader's feed is off or its address was replaced" : `the feed answered ${res.status}`);
  const text = await res.text();
  if (text.length > 100_000) throw new Error("the feed is too large");
  const fills: Fill[] = (JSON.parse(text).fills ?? []).filter(fill).filter((f: Fill) => f.time > now - FRESH_MS && f.time <= now + 60_000).slice(0, 5);
  for (const f of fills) {
    const trade = `${f.side === "buy" ? "Buy" : "Sell"} ${f.units} ${f.market} at ${f.price}`;
    await cal.propose!(
      `${url}\n${f.id}`,
      now,
      cal.private ? "Caltab: your leader traded" : `Your leader: ${trade}${f.reduceOnly ? " (reducing)" : ""}`,
      cal.private
        ? "Open your leader's feed to see it. Nothing was ordered."
        : `Nothing was ordered. To copy it, make your own event at the time you want, titled:\n${trade}\nChange the size to yours. You still sign in your wallet.`,
    );
  }
}
