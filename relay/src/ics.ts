// A read-only calendar feed of the order rows, for Outlook, Apple and other calendar apps.
// Events carry an action code and the row link only: no size, no price, no attendees, no METHOD.
import { createHmac, timingSafeEqual } from "node:crypto";
import { RowError } from "./rows.ts";

type Scheduled = { id: string; status: string; link: string; notBefore: number; notAfter: number };

// the same rules as the worker's Google Calendar mirror
const MIN_WINDOW_MS = 15 * 60_000;
const PREFIX: Record<string, string> = { filled: "[FILLED] ", missed: "[MISSED] ", cancelled: "[CANCELLED] " };
const KEEP_MS = 7 * 86_400_000;

const text = (s: string) => s.replace(/[\\;,]/g, "\\$&").replace(/\r?\n/g, "\\n");
const stamp = (ms: number) => new Date(ms).toISOString().replace(/[-:]|\.\d{3}/g, "");

/** Lines of at most 75 bytes, continued with a space, never splitting a character. */
export function fold(line: string) {
  const parts = [""];
  let bytes = 0;
  for (const char of line) {
    const size = Buffer.byteLength(char);
    if (bytes + size > 75) {
      parts.push(" ");
      bytes = 1;
    }
    parts[parts.length - 1] += char;
    bytes += size;
  }
  return parts.join("\r\n");
}

export function calendarFile(rows: Scheduled[], now: number) {
  const events = rows
    .filter((r) => r.notAfter - r.notBefore >= MIN_WINDOW_MS && r.notAfter >= now - KEEP_MS)
    .flatMap((r) => {
      const title = text(`${PREFIX[r.status] ?? ""}Caltab action ${r.id.slice(0, 4)} due`);
      return [
        "BEGIN:VEVENT", `UID:ca1${r.id}@caltab`, `DTSTAMP:${stamp(now)}`, `DTSTART:${stamp(r.notBefore)}`, `DTEND:${stamp(r.notAfter)}`,
        `SUMMARY:${title}`, `DESCRIPTION:${text(r.link)}`, `URL:${r.link}`, "TRANSP:TRANSPARENT",
        // a finished row has nothing left to be reminded of
        ...(PREFIX[r.status] ? [] : ["BEGIN:VALARM", "ACTION:DISPLAY", `DESCRIPTION:${title}`, "TRIGGER:PT0M", "END:VALARM"]),
        "END:VEVENT",
      ];
    });
  return [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Caltab//Order rows//EN", "CALSCALE:GREGORIAN", "X-WR-CALNAME:Caltab (Testnet)",
    "REFRESH-INTERVAL;VALUE=DURATION:PT15M", "X-PUBLISHED-TTL:PT15M", ...events, "END:VCALENDAR", "",
  ].map(fold).join("\r\n");
}

/** Calendar apps send no header, so the address carries its own key, made like the row links. */
export function icsFeed(linkSecret: string, publicUrl: string, rows: () => Scheduled[], version = "1") {
  // a new version retires the old address without touching the row links
  const key = createHmac("sha256", linkSecret).update(`ics-feed:${version}`).digest("base64url");
  return {
    url: `${publicUrl}/v1/ics/${key}.ics`,
    note: "this link opens every order's review page; anyone with it can see your orders, but only your wallet can sign them",
    read(given: string) {
      const [want, got] = [Buffer.from(key), Buffer.from(given)];
      if (got.length !== want.length || !timingSafeEqual(got, want)) throw new RowError(404, "no such feed");
      return calendarFile(rows(), Date.now());
    },
  };
}
