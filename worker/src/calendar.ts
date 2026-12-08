// Mirrors order rows into the user's calendar. Events carry an action code and a link only,
// have no attendees, and nothing is ever read back from them.
import { api, ApiError } from "./google.ts";

export type Action = { id: string; status: string; link: string; receipt?: string; notBefore: number; notAfter: number };

/** Shorter windows are too tight for a calendar reminder. */
const MIN_WINDOW_MS = 15 * 60_000;
const PREFIX: Record<string, string> = { filled: "[FILLED] ", missed: "[MISSED] ", cancelled: "[CANCELLED] ", "ran on chain, fill not read": "[DONE] " };

export type Calendar = ReturnType<typeof calendar>;

/** `owner` marks this sheet's events, so two sheets on one calendar leave each other's alone. */
/** `person` is the only author whose event titles are read as orders; without it none are. */
export function calendar(calendarId: string, owner: string, call = api, person = "") {
  const events = `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events`;
  return {
    async list() {
      const out: any[] = [];
      let page = "";
      do {
        const res = await call("GET", `${events}?privateExtendedProperty=caltab%3D${encodeURIComponent(owner)}&maxResults=2500${page && `&pageToken=${page}`}`);
        out.push(...res.items);
        page = res.nextPageToken ?? "";
      } while (page);
      return out;
    },
    async put(draft: { id: string }) {
      const event = { ...draft, extendedProperties: { private: { caltab: owner } } };
      try {
        await call("POST", events, event);
      } catch (e) {
        // the id exists already, possibly as a deleted event: overwrite revives it
        if ((e as ApiError).status !== 409) throw e;
        await call("PUT", `${events}/${event.id}`, event);
      }
    },
    remove: (id: string) => call("DELETE", `${events}/${id}`),
    /** Events the person wrote on this calendar themselves, or null when none are read. */
    async written(since: number): Promise<Written[] | null> {
      if (!person) return null;
      const out: any[] = [];
      let page = "";
      do {
        const res = await call("GET", `${events}?maxResults=2500&timeMin=${new Date(since).toISOString()}${page && `&pageToken=${page}`}`);
        out.push(...res.items);
        page = res.nextPageToken ?? "";
      } while (page);
      const me = person.toLowerCase();
      const here = [me, calendarId.toLowerCase()];
      // invitations, other people's events and our own mirror events are not the person's words
      return out.filter(
        (e) =>
          e.status !== "cancelled" && !e.attendees?.length && !e.recurringEventId && !e.extendedProperties?.private?.caltab && !e.extendedProperties?.private?.caltabAlert &&
          e.creator?.email?.toLowerCase() === me && here.includes(String(e.organizer?.email).toLowerCase()),
      );
    },
    /** false only once the event is deleted: one that gained a guest is still there, though no longer read. */
    async exists(id: string) {
      try {
        return (await call("GET", `${events}/${encodeURIComponent(id)}`)).status !== "cancelled";
      } catch (e) {
        if ([404, 410].includes((e as ApiError).status)) return false;
        throw e;
      }
    },
    change: (id: string, body: object) => call("PATCH", `${events}/${id}`, body),
    /** A one-off "something fired" event, starting now so the calendar's default notification rings. */
    async alert(key: string, now: number, link: string) {
      try {
        await call("POST", events, {
          id: `ca2${key}`,
          summary: "Caltab watch fired",
          description: link,
          start: { dateTime: new Date(now + 60_000).toISOString() },
          end: { dateTime: new Date(now + 16 * 60_000).toISOString() },
          reminders: { useDefault: true },
          transparency: "transparent",
          extendedProperties: { private: { caltabAlert: owner } },
        });
      } catch (e) {
        if ((e as ApiError).status !== 409) throw e;
      }
    },
  };
}

const eventId = (id: string) => `ca1${id}`;

const eventFor = (a: Action) => ({
  id: eventId(a.id),
  status: "confirmed",
  summary: `${PREFIX[a.status] ?? ""}Caltab action ${a.id.slice(0, 4)} due`,
  // links only: the explorer page of the run is added once there is one
  description: a.receipt ? `${a.link}\n${a.receipt}` : a.link,
  start: { dateTime: new Date(a.notBefore).toISOString() },
  end: { dateTime: new Date(a.notAfter).toISOString() },
  // reminders are per person, so the user's own calendar defaults apply
  reminders: { useDefault: true },
  transparency: "transparent",
});

const same = (a: ReturnType<typeof eventFor>, b: any) =>
  a.summary === b.summary &&
  a.description === b.description &&
  Date.parse(a.start.dateTime) === Date.parse(b.start?.dateTime) &&
  Date.parse(a.end.dateTime) === Date.parse(b.end?.dateTime);

/** `actions` and `keep` (ids whose events are left as they are) must be complete: other events are deleted. */
export async function mirror(cal: Calendar, actions: Action[], keep: string[] = []) {
  const existing = new Map((await cal.list()).map((e) => [e.id, e]));
  for (const id of keep) existing.delete(eventId(id));
  for (const a of actions) {
    if (a.notAfter - a.notBefore < MIN_WINDOW_MS) continue;
    const event = eventFor(a);
    const old = existing.get(event.id);
    existing.delete(event.id);
    if (!old || !same(event, old)) await cal.put(event);
  }
  for (const id of existing.keys()) await cal.remove(id);
}

export type Written = {
  id: string;
  summary?: string;
  description?: string;
  start?: { dateTime?: string; date?: string };
  end?: { dateTime?: string; date?: string };
  recurrence?: string[];
  extendedProperties?: { private?: Record<string, string> };
};

const TAG: Record<string, string> = { pending: "PENDING", signed: "SIGNED", sent: "SENT", ...Object.fromEntries(Object.entries(PREFIX).map(([k, v]) => [k, v.slice(1, -2)])) };
const MARK = "\n— Caltab —\n";

export const words = (title = "") => title.replace(/^\[[A-Z ]+\] /, "");

/** The person's own event with its status in the title and Caltab's lines under their text. */
export function annotated(e: Written, tag: string, lines: string[]) {
  const [theirs] = (e.description ?? "").split(MARK.trim());
  const summary = `[${tag}] ${words(e.summary)}`;
  const description = `${theirs.trimEnd()}${MARK}${lines.filter(Boolean).join("\n")}`;
  return summary === e.summary && description === e.description ? null : { summary, description };
}

export const tagFor = (status: string) => TAG[status] ?? "PENDING";
