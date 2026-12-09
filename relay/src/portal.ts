// What a hosted relay keeps about a tenant besides orders: its settings, and which of its documents the
// hosted worker may serve. A document is served only after the worker has found, inside it, the code
// shown to the tenant here.
import { createHash, randomBytes, randomInt } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import { RowError } from "./rows.ts";

export type Settings = {
  created: number;
  agent?: { maxNotionalUsd?: number; draftsPerDay?: number; markets?: string[] };
  // what the surfaces use where their own settings are empty
  prefs?: { positions: "testnet" | "mainnet"; shareModelValues: boolean };
  // raised to retire the calendar feed, the quick-trade page or the AI's sign-ins
  ics?: number;
  quick?: number;
  mcp?: number;
  // the public list of recent fills, for copy trading: off unless turned on
  feedOn?: boolean;
  feed?: number;
};

const NEW_A_DAY = 3;

export function tenants(db: DatabaseSync, cap: number) {
  const read = (tenant: string) => {
    const hit = db.prepare("SELECT body FROM tenants WHERE tenant = ?").get(tenant) as { body: string } | undefined;
    return hit ? (JSON.parse(hit.body) as Settings) : null;
  };
  const write = (tenant: string, s: Settings) => db.prepare("INSERT OR REPLACE INTO tenants (tenant, body) VALUES (?, ?)").run(tenant, JSON.stringify(s));
  return {
    read,
    /** Records a tenant signing in for the first time; refuses once the relay is full. */
    join(tenant: string, ip: string) {
      if (read(tenant)) return;
      // wallets are free, so new accounts are counted by address, and only accounts in use fill the relay
      const from = createHash("sha256").update(ip).digest("hex");
      db.prepare("DELETE FROM joins WHERE at < ?").run(Date.now() - 86_400_000);
      if ((db.prepare("SELECT count(*) AS n FROM joins WHERE ip = ?").get(from) as { n: number }).n >= NEW_A_DAY)
        throw new RowError(429, "too many new accounts from this address today");
      const used = ["rows", "watches", "connections", "tokens"].map((t) => `SELECT tenant FROM ${t}`).join(" UNION ");
      if ((db.prepare(`SELECT count(*) AS n FROM tenants WHERE tenant IN (${used})`).get() as { n: number }).n >= cap) throw new RowError(503, "this relay is not taking new accounts");
      db.prepare("INSERT INTO joins (ip, at) VALUES (?, ?)").run(from, Date.now());
      write(tenant, { created: Date.now() });
    },
    update(tenant: string, change: Partial<Settings>) {
      write(tenant, { created: Date.now(), ...read(tenant), ...change });
    },
    rotate(tenant: string, which: unknown) {
      if (which !== "ics" && which !== "quick" && which !== "mcp" && which !== "feed") throw new RowError(400, "which is ics, quick, mcp or feed");
      this.update(tenant, { [which]: (read(tenant)?.[which] ?? 0) + 1 });
      return { rotated: which };
    },
    setAgent(tenant: string, body: any) {
      const { maxNotionalUsd, draftsPerDay, markets, ...rest } = body ?? {};
      const amount = (v: unknown, max: number) => v === undefined || (typeof v === "number" && v >= 0 && v <= max);
      if (Object.keys(rest).length || !amount(maxNotionalUsd, 1e9) || !amount(draftsPerDay, 100) ||
        !(markets === undefined || (Array.isArray(markets) && markets.length <= 50 && markets.every((m) => /^[A-Z0-9]{1,16}$/.test(m)))))
        throw new RowError(400, "the AI's limits are maxNotionalUsd, draftsPerDay (up to 100) and markets (upper-case symbols; none means any)");
      this.update(tenant, { agent: { maxNotionalUsd, draftsPerDay, markets } });
      return { agent: read(tenant)!.agent };
    },
    prefs: (tenant: string) => read(tenant)?.prefs ?? { positions: "testnet", shareModelValues: false },
    setPrefs(tenant: string, body: any) {
      const { positions, shareModelValues, ...rest } = body ?? {};
      if (Object.keys(rest).length || !["testnet", "mainnet"].includes(positions) || typeof shareModelValues !== "boolean")
        throw new RowError(400, "settings are positions (testnet or mainnet) and shareModelValues (true or false)");
      this.update(tenant, { prefs: { positions, shareModelValues } });
      return this.prefs(tenant);
    },
    setFeed(tenant: string, body: any) {
      if (typeof body?.on !== "boolean" || Object.keys(body).length !== 1) throw new RowError(400, "send on: true or false");
      const was = read(tenant);
      // turning it off retires the address, so turning it on again does not revive old followers
      this.update(tenant, { feedOn: body.on, ...(!body.on && was?.feedOn && { feed: (was.feed ?? 0) + 1 }) });
    },
    // What was retired stays retired: an account made afresh must not bring back an old link or AI sign-in.
    retire(tenant: string) {
      const { ics = 0, quick = 0, mcp = 0, feed = 0 } = read(tenant) ?? {};
      write(tenant, { created: Date.now(), ics: ics + 1, quick: quick + 1, mcp: mcp + 1, feed: feed + 1 });
    },
  };
}

const KINDS = ["sheet", "calendar", "notion"] as const;
const MAX_CONNECTIONS = 5; // one tenant's are served one after another
const BASE32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

/** One spelling for a document, however it was pasted, so two claims on it are seen as the same. */
export function canonical(kind: string, ref: unknown): string {
  const text = typeof ref === "string" && ref.length <= 500 ? ref.trim() : "";
  const found =
    kind === "sheet" ? (text.match(/\/spreadsheets\/d\/([A-Za-z0-9_-]{20,100})/)?.[1] ?? text.match(/^[A-Za-z0-9_-]{20,100}$/)?.[0])
    : kind === "calendar" ? text.toLowerCase().match(/^[^\s@/]{1,150}@[a-z0-9.-]{3,100}$/)?.[0]
    // a page id, alone or at the end of its address, with or without dashes
    : text.toLowerCase().split(/[?#]/)[0].replace(/-/g, "").match(/([0-9a-f]{32})\/?$/)?.[1];
  if (!found) throw new RowError(400, `that is not a ${kind === "sheet" ? "spreadsheet link or id" : kind === "calendar" ? "calendar id" : "Notion page link or id"}`);
  return found;
}

type Connection = {
  id: string; tenant: string; kind: (typeof KINDS)[number]; ref: string; code: string; status: "pending" | "active" | "error"; note: string;
  owner: string | null; lastTickAt: number | null; nextAt: number | null; error: string; checkedAt: number | null; tokenBox?: string;
};

export function connections(db: DatabaseSync) {
  const all = () => (db.prepare("SELECT body FROM connections ORDER BY rowid").all() as { body: string }[]).map((x) => JSON.parse(x.body) as Connection);
  const save = (c: Connection) => db.prepare("INSERT OR REPLACE INTO connections (id, tenant, body) VALUES (?, ?, ?)").run(c.id, c.tenant, JSON.stringify(c));
  // the token box is for the worker alone
  const shown = ({ tokenBox, ...rest }: Connection) => rest;
  return {
    forWorker: all,
    list: (tenant: string) => all().filter((c) => c.tenant === tenant).map(shown),
    add(tenant: string, body: any) {
      const { kind, ref, note = "", tokenBox, ...rest } = body ?? {};
      if (Object.keys(rest).length || !KINDS.includes(kind)) throw new RowError(400, "a connection has kind (sheet, calendar or notion), ref and note");
      if (typeof note !== "string" || note.length > 200) throw new RowError(400, "note is at most 200 characters");
      if (tokenBox !== undefined && !(kind === "notion" && typeof tokenBox === "string" && /^[A-Za-z0-9+/=]{1,1000}$/.test(tokenBox)))
        throw new RowError(400, "tokenBox is the sealed Notion token, base64");
      const at = canonical(kind, ref);
      const mine = all().filter((c) => c.tenant === tenant);
      if (mine.some((c) => c.kind === kind && c.ref === at)) throw new RowError(409, "already added");
      if (mine.length >= MAX_CONNECTIONS) throw new RowError(429, `at most ${MAX_CONNECTIONS} connections; remove one first`);
      const made: Connection = {
        id: randomBytes(6).toString("hex"), tenant, kind, ref: at, code: Array.from({ length: 8 }, () => BASE32[randomInt(32)]).join(""),
        status: "pending", note, owner: null, lastTickAt: null, nextAt: null, error: "", checkedAt: null, ...(tokenBox && { tokenBox }),
      };
      save(made);
      return shown(made);
    },
    remove(tenant: string, id: string) {
      if (!db.prepare("DELETE FROM connections WHERE id = ? AND tenant = ?").run(id, tenant).changes) throw new RowError(404, "no such connection");
      return { deleted: true };
    },
    // the worker's word on what it found
    report(tenant: string, id: string, body: any) {
      const c = all().find((x) => x.id === id && x.tenant === tenant);
      if (!c) throw new RowError(404, "no such connection");
      const { status, owner, lastTickAt, nextAt, error, ...rest } = body ?? {};
      const time = (v: unknown) => v === undefined || v === null || Number.isFinite(v);
      if (Object.keys(rest).length || !(status === undefined || ["pending", "active", "error"].includes(status)) || !time(lastTickAt) || !time(nextAt) ||
        !(owner === undefined || owner === null || (typeof owner === "string" && owner.length <= 200)) || !(error === undefined || (typeof error === "string" && error.length <= 300)))
        throw new RowError(400, "a report has status, owner, lastTickAt, nextAt and error (up to 300)");
      // an unproven claim blocks nobody; a proven one is the only one served
      if (status === "active" && all().some((x) => x.tenant !== tenant && x.kind === c.kind && x.ref === c.ref && x.status === "active"))
        throw new RowError(409, "another account already serves this document");
      const next = { ...c, ...Object.fromEntries(Object.entries({ status, owner, lastTickAt, nextAt, error }).filter(([, v]) => v !== undefined)), checkedAt: Date.now() } as Connection;
      save(next);
      return shown(next);
    },
  };
}
