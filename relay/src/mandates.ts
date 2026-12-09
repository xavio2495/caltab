// What an agent did under a mandate, found on chain. The relay only reads: it never holds the agent's key
// and never sends. An owner names the mandates to watch; each order of theirs that traded becomes a filled
// row with surface "agent", so receipts, export and notifications cover it like any other.
import { createHash } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import { address, getBase64Encoder, getCompiledTransactionMessageDecoder, getTransactionDecoder, type Address, type Rpc, type Signature, type SolanaRpcApi } from "@solana/kit";
import { read } from "./mandate.ts";
import type { Venue } from "./order.ts";
import { RowError, type rowStore } from "./rows.ts";

const LOG = /caltab-mandate agent=(\w+) mandate=(\w+) value=(\d+) base=(\d+)/;
type Rows = ReturnType<typeof rowStore>;

/** The order an `execute` carried and what filled, from the transaction and its logs. Null if it holds no such fill. */
export function fillOf(wire: string, logs: readonly string[], program: string, venue: Venue) {
  const hit = logs.map((l) => LOG.exec(l)).find(Boolean);
  if (!hit) return null;
  const message = getCompiledTransactionMessageDecoder().decode(getTransactionDecoder().decode(getBase64Encoder().encode(wire)).messageBytes);
  const keys = message.staticAccounts;
  // the program's execute: tag 1; accounts are agent, mandate, parent, venue, feed, then the venue's order accounts
  const ix = message.instructions.find((i) => keys[i.programAddressIndex] === program && i.data?.[0] === 1 && keys[i.accountIndices![1]] === hit[2]);
  if (!ix?.data || !ix.accountIndices || ix.accountIndices.length < 14) return null;
  const order = Buffer.from(ix.data).subarray(1);
  const market = venue.markets.find((m) => m.marketPubkey === keys[ix.accountIndices[5 + 8]]);
  if (!market || order.length !== 65) return null;
  const [value, base] = [BigInt(hit[3]), BigInt(hit[4])];
  const dec = 10 ** market.baseLotsDecimals;
  return {
    market: market.symbol,
    side: order[9] === 0 ? ("buy" as const) : ("sell" as const),
    units: Number(base) / dec,
    // the average price: quote lots per base lot, over the quote lots a dollar is
    price: Number(value) / Number(base) / 10 ** (6 - market.baseLotsDecimals),
    limit: (Number(order.readBigUInt64LE(11)) * market.tickSize * dec) / 1e6,
    reduceOnly: (order[63] & 0x80) !== 0,
    mandate: hit[2],
    agent: hit[1],
  };
}

export function mandates(db: DatabaseSync, program: string, rpc: Rpc<SolanaRpcApi> | null, venue: Venue | null, rowsOf: (tenant: string) => Rows, home = "") {
  const list = (tenant: string) => db.prepare("SELECT address FROM mandates WHERE tenant = ?").all(tenant) as { address: string }[];
  // what goes out over HTTP, where a whole number too big for a double is a string
  const plain = (m: ReturnType<typeof read>) => m && Object.fromEntries(Object.entries(m).map(([k, v]) => [k, typeof v === "bigint" ? String(v) : v]));
  const state = async (key: string) => {
    const info = await rpc!.getAccountInfo(address(key), { encoding: "base64", commitment: "confirmed" }).send();
    return info.value && info.value.owner === program ? read(Buffer.from(info.value.data[0], "base64")) : null;
  };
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
      db.prepare("INSERT OR IGNORE INTO mandates (tenant, address) VALUES (?, ?)").run(tenant, key);
      return plain(found);
    },
    forget(tenant: string, key: string) {
      if (!db.prepare("DELETE FROM mandates WHERE tenant = ? AND address = ?").run(tenant, key).changes) throw new RowError(404, "not watching this mandate");
    },
    // One pass over every watched mandate: new transactions oldest first, each recorded once by a row id made from its signature.
    async scan() {
      if (!rpc || !venue) return 0;
      let recorded = 0;
      for (const { tenant, address: key, until } of db.prepare("SELECT tenant, address, until FROM mandates").all() as { tenant: string; address: string; until: string | null }[]) {
        const seen = await rpc.getSignaturesForAddress(address(key), { limit: 50, commitment: "confirmed", ...(until && { until: until as Signature }) }).send();
        for (const s of [...seen].reverse()) {
          if (s.err) continue;
          const tx = await rpc.getTransaction(s.signature, { encoding: "base64", commitment: "confirmed", maxSupportedTransactionVersion: 0 }).send();
          const fill = tx && fillOf(tx.transaction[0], tx.meta?.logMessages ?? [], program, venue);
          if (!tx || !fill) continue;
          const at = Number(tx.blockTime);
          if (rowsOf(tenant).record({
            id: createHash("sha256").update(s.signature).digest("hex").slice(0, 12),
            wallet: (await state(key).catch(() => null))?.owner ?? tenant, market: fill.market, side: fill.side, units: String(fill.units), limit: String(fill.limit),
            notBefore: at, notAfter: at, reduceOnly: fill.reduceOnly, mode: "sign", status: "filled", ran: true, account: key, surface: "agent", mandate: key, savedAt: at * 1000,
            fill: { price: fill.price, units: fill.units, fee: 0, signature: s.signature, time: at * 1000 },
          })) recorded++;
        }
        if (seen[0]) db.prepare("UPDATE mandates SET until = ? WHERE tenant = ? AND address = ?").run(seen[0].signature, tenant, key);
      }
      return recorded;
    },
  };
}
