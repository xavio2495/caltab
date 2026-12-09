// What an agent did under a mandate, found on chain. The relay only reads: it never holds the agent's key
// and never sends. An owner names the mandates to watch; each order of theirs that traded becomes a filled
// row with surface "agent", so receipts, export and notifications cover it like any other.
import { createHash } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import { address, getBase58Encoder, getBase64Encoder, getCompiledTransactionMessageDecoder, getTransactionDecoder, type Address, type Rpc, type Signature, type SolanaRpcApi } from "@solana/kit";
import { logEvent } from "./db.ts";
import { read } from "./mandate.ts";
import type { Venue } from "./order.ts";
import { RowError, type rowStore } from "./rows.ts";

const LOG = /^Program log: caltab-mandate agent=(\w+) mandate=(\w+) value=(\d+) base=(\d+)$/;
const FRAME = /^Program (\w+) (invoke \[(\d+)\]|success|failed.*)$/;
type Rows = ReturnType<typeof rowStore>;
export type Seen = {
  wire: string;
  logs: readonly string[];
  loaded?: { writable: readonly string[]; readonly: readonly string[] };
  inner?: readonly { index: number; instructions: readonly { programIdIndex: number; accounts: readonly number[]; data: string }[] }[];
};

/**
 * Every order an `execute` of the mandate program carried in one transaction, and what filled, from its instructions and
 * from the log lines the program itself wrote (a line printed under any other program's name is not read). The
 * transaction's own accounts include those loaded from lookup tables. `unread` counts executes whose line is missing,
 * as when the logs were cut short: that is not "nothing filled".
 */
export function fillsOf(tx: Seen, program: string, venue: Venue) {
  const message = getCompiledTransactionMessageDecoder().decode(getTransactionDecoder().decode(getBase64Encoder().encode(tx.wire)).messageBytes);
  const keys: string[] = [...message.staticAccounts, ...(tx.loaded?.writable ?? []), ...(tx.loaded?.readonly ?? [])];
  const text = (bytes: Uint8Array | readonly number[]) => Buffer.from(bytes as Uint8Array);
  const b58 = getBase58Encoder();
  // each invocation of the mandate program, in order, with the line it wrote and where its instruction is
  const calls: { top: number; depth: number; inner: number; line: RegExpExecArray | null }[] = [];
  const stack: { program: string; call?: number }[] = [];
  let top = -1;
  let inner = 0;
  for (const raw of tx.logs) {
    const frame = FRAME.exec(raw);
    if (frame) {
      if (frame[3]) {
        const depth = Number(frame[3]);
        if (depth === 1) [top, inner] = [top + 1, 0];
        const mine = frame[1] === program;
        if (mine) calls.push({ top, depth, inner: depth === 1 ? -1 : inner, line: null });
        if (depth > 1) inner++;
        stack.push({ program: frame[1], call: mine ? calls.length - 1 : undefined });
      } else stack.pop();
      continue;
    }
    const at = stack[stack.length - 1];
    if (at?.call !== undefined && !calls[at.call].line) calls[at.call].line = LOG.exec(raw);
  }
  const found: { id: number; market: string; side: "buy" | "sell"; units: number; price: number; limit: number; reduceOnly: boolean; mandate: string; agent: string }[] = [];
  let unread = 0;
  // a top-level execute with no frame in the logs: they were cut short, and nothing can be said of its fill
  message.instructions.forEach((ix, i) => {
    if (keys[ix.programAddressIndex] === program && ix.data?.[0] === 1 && !calls.some((c) => c.top === i && c.depth === 1)) unread++;
  });
  calls.forEach((call, id) => {
    const ix = call.depth === 1 ? message.instructions[call.top] : tx.inner?.find((x) => x.index === call.top)?.instructions[call.inner];
    if (!ix) return void unread++;
    const data = call.depth === 1 ? (ix as (typeof message.instructions)[number]).data : b58.encode((ix as { data: string }).data);
    const accounts = ((call.depth === 1 ? (ix as (typeof message.instructions)[number]).accountIndices : (ix as { accounts: number[] }).accounts) ?? []).map((n) => keys[n]);
    if (!data || data[0] !== 1) return; // some other instruction of the program
    if (!call.line) return void unread++; // at any depth: logs cut short must not read as no fill
    const hit = call.line;
    const order = text(data).subarray(1);
    const market = venue.markets.find((m) => m.marketPubkey === accounts[5 + 8]);
    // the line must be about this very instruction
    if (!market || order.length !== 65 || accounts.length < 14 || accounts[1] !== hit[2] || accounts[0] !== hit[1]) return;
    const [value, base] = [BigInt(hit[3]), BigInt(hit[4])];
    const dec = 10 ** market.baseLotsDecimals;
    found.push({
      id,
      market: market.symbol,
      side: order[9] === 0 ? "buy" : "sell",
      units: Number(base) / dec,
      // the average price: quote lots per base lot, over the quote lots a dollar is
      price: Number(value) / Number(base) / 10 ** (6 - market.baseLotsDecimals),
      limit: (Number(order.readBigUInt64LE(11)) * market.tickSize * dec) / 1e6,
      reduceOnly: (order[63] & 0x80) !== 0,
      mandate: hit[2],
      agent: hit[1],
    });
  });
  return { fills: found, unread };
}

/** The only fill, for a transaction known to hold one. */
export const fillOf = (tx: Seen, program: string, venue: Venue) => fillsOf(tx, program, venue).fills[0] ?? null;

const PER_TENANT = 20; // mandates one tenant may have watched
const IN_ALL = 500; // and all of them together
const PER_PASS = 200; // transactions read in one pass over every mandate, so one busy mandate cannot starve the rest
const PAGE = 1000; // signatures the network returns at most in one answer
const PAGES = 10; // pages read for one mandate at a time: more than that is junk or a flood, and is said so
const WAITING = 100_000; // signatures kept to read later, over every mandate: the relay is a small machine
const GIVE_UP = 20; // passes a transaction may come back empty before it is set aside

export function mandates(db: DatabaseSync, program: string, rpc: Rpc<SolanaRpcApi> | null, venue: Venue | null, rowsOf: (tenant: string) => Rows, home = "", limits: { page?: number; perPass?: number; waiting?: number } = {}) {
  const PAGE_SIZE = limits.page ?? PAGE;
  const list = (tenant: string) => db.prepare("SELECT address FROM mandates WHERE tenant = ?").all(tenant) as { address: string }[];
  // what goes out over HTTP, where a whole number too big for a double is a string
  const plain = (m: ReturnType<typeof read>) => m && Object.fromEntries(Object.entries(m).map(([k, v]) => [k, typeof v === "bigint" ? String(v) : v]));
  const state = async (key: string) => {
    const info = await rpc!.getAccountInfo(address(key), { encoding: "base64", commitment: "confirmed" }).send();
    return info.value && info.value.owner === program ? read(Buffer.from(info.value.data[0], "base64")) : null;
  };
  const empty = new Map<string, number>(); // a signature the network would not return yet
  const waiting = new Map<string, Signature[]>(); // what is left to read of a mandate's new signatures, oldest first
  return {
    program,
    async list(tenant: string) {
      return Promise.all(list(tenant).map(async ({ address: a }) => ({ address: a, mandate: rpc ? plain(await state(a).catch(() => null)) : null })));
    },
    // the owner names a mandate of theirs; the chain must agree it is theirs
    async add(tenant: string, key: string) {
      if (!rpc) throw new RowError(409, "no network to read mandates from");
      address(key);
      const found = await state(key);
      if (!found) throw new RowError(404, "no mandate of this program at that address");
      if (tenant && found.owner !== tenant && !(tenant === home && found.owner === home)) throw new RowError(403, "that mandate belongs to another wallet");
      const had = db.prepare("SELECT 1 FROM mandates WHERE tenant = ? AND address = ?").get(tenant, key);
      if (!had && (list(tenant).length >= PER_TENANT || (db.prepare("SELECT count(*) AS n FROM mandates").get() as { n: number }).n >= IN_ALL)) throw new RowError(409, `at most ${PER_TENANT} mandates can be watched`);
      db.prepare("INSERT OR IGNORE INTO mandates (tenant, address) VALUES (?, ?)").run(tenant, key);
      return plain(found);
    },
    forget(tenant: string, key: string) {
      if (!db.prepare("DELETE FROM mandates WHERE tenant = ? AND address = ?").run(tenant, key).changes) throw new RowError(404, "not watching this mandate");
    },
    // how many orders could not be read from their transaction's logs, for the owner to see
    unread(tenant: string) {
      return (db.prepare("SELECT count(*) AS n FROM events WHERE tenant = ? AND kind = 'unread'").get(tenant) as { n: number }).n;
    },
    // One pass over every watched mandate: its new transactions oldest first, each order recorded once by an id made from
    // the signature and the call's place in it. The cursor moves only past what was fully handled.
    async scan() {
      if (!rpc || !venue) return 0;
      let recorded = 0;
      const all = db.prepare("SELECT tenant, address, until FROM mandates").all() as { tenant: string; address: string; until: string | null }[];
      // each mandate has its own share, so one with a backlog, or with junk sent to it, cannot starve the others
      const share = Math.max(5, Math.floor((limits.perPass ?? PER_PASS) / Math.max(all.length, 1)));
      for (const { tenant, address: key, until } of all) {
        let budget = share;
        const slot = `${tenant}:${key}`;
        try {
          // what is left from the last pass, else every signature newer than the cursor, newest first, page by page
          let news = waiting.get(slot) ?? [];
          if (!news.length) {
            const found: { signature: Signature; err: unknown }[] = [];
            let pages = 0;
            for (let before: Signature | undefined; ; ) {
              const page = await rpc.getSignaturesForAddress(address(key), { limit: PAGE_SIZE, commitment: "confirmed", ...(until && { until: until as Signature }), ...(before && { before }) }).send();
              found.push(...page);
              if (page.length < PAGE_SIZE) break;
              if (++pages >= PAGES) {
                logEvent(db, tenant, "unread", key.slice(0, 12), `more than ${PAGES * PAGE_SIZE} new transactions on this mandate: only the newest were kept`);
                break;
              }
              before = page[page.length - 1].signature;
            }
            news = found.reverse() as never;
            // past the room all mandates share, only the newest are kept
            const others = [...waiting].reduce((n, [k, v]) => n + (k === slot ? 0 : v.length), 0);
            const room = Math.max((limits.waiting ?? WAITING) - others, 0);
            if (news.length > room) {
              logEvent(db, tenant, "unread", key.slice(0, 12), `too many new transactions waiting to be read: only the newest ${room} of this mandate's were kept`);
              news = news.slice(news.length - room);
            }
          }
          // the chain is asked who owns the mandate only when there is something to record
          let owner: string | undefined;
          let done: string | null = null;
          let used = 0;
          for (const s of news as { signature: Signature; err: unknown }[]) {
            if (budget <= 0) break;
            if (!s.err) {
              const tx = await rpc.getTransaction(s.signature, { encoding: "base64", commitment: "confirmed", maxSupportedTransactionVersion: 0 }).send();
              if (!tx) {
                // not returned yet: ask again next pass, but not for ever
                const tries = (empty.get(s.signature) ?? 0) + 1;
                empty.set(s.signature, tries);
                if (tries < GIVE_UP) break;
                logEvent(db, tenant, "unread", s.signature.slice(0, 12), "the network never returned a transaction on this mandate");
                empty.delete(s.signature);
              } else {
                empty.delete(s.signature);
                budget--;
                const { fills, unread } = fillsOf(
                  {
                    wire: tx.transaction[0], logs: tx.meta?.logMessages ?? [], loaded: tx.meta?.loadedAddresses,
                    inner: tx.meta?.innerInstructions as never,
                  },
                  program,
                  venue,
                );
                if (unread) logEvent(db, tenant, "unread", s.signature.slice(0, 12), `${unread} order(s) on this mandate could not be read from the logs`);
                const at = Number(tx.blockTime);
                for (const fill of fills.filter((f) => f.mandate === key)) {
                  owner ??= (await state(key).catch(() => null))?.owner ?? tenant;
                  if (rowsOf(tenant).record({
                    id: createHash("sha256").update(`${s.signature}:${fill.id}`).digest("hex").slice(0, 12),
                    wallet: owner!, market: fill.market, side: fill.side, units: String(fill.units), limit: String(fill.limit),
                    notBefore: at, notAfter: at, reduceOnly: fill.reduceOnly, mode: "sign", status: "filled", ran: true, account: key, surface: "agent", mandate: key, savedAt: at * 1000,
                    fill: { price: fill.price, units: fill.units, fee: 0, signature: s.signature, time: at * 1000, url: `https://explorer.solana.com/tx/${s.signature}?cluster=devnet` },
                  })) recorded++;
                }
              }
            }
            done = s.signature;
            used++;
          }
          waiting.set(slot, (news as { signature: Signature }[]).slice(used) as never);
          if (done) db.prepare("UPDATE mandates SET until = ? WHERE tenant = ? AND address = ?").run(done, tenant, key);
        } catch (e) {
          // one mandate's trouble, or one transaction's, must not end the pass for the others
          console.error(`mandates: ${(e as Error).name}`);
        }
      }
      return recorded;
    },
  };
}
