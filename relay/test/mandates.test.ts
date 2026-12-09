// What the relay reads from a transaction about an agent's orders: only the mandate program's own log lines, every
// execute, accounts from lookup tables, and a missing line told apart from no fill. Built by hand, no chain.
import assert from "node:assert/strict";
import { test } from "node:test";
import { getBase58Decoder, getBase64Decoder, getCompiledTransactionMessageEncoder, getTransactionEncoder, type Address } from "@solana/kit";
import { fillsOf } from "../src/mandates.ts";

const PROGRAM = "DHrouU1RTquP4jHNmTQXaGG38FmDBM6EAQELpJGpAg1A";
const MEMO = "MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr";
const WRAP = "SysvarC1ock11111111111111111111111111111111"; // stands for a program that calls ours
const AGENT = "7vKCPeQsW515wsJ5hpAirJkSwuZmXi7n1u4jCmhcvtw6";
const MANDATE = "8Wmic3GEfAa4npKmcES7WchYmcMQKy4Je3zdZP3GG6JF";
const OTHER = "2HEBQSPV5PeW9tLUxg1nid3ZkgTLNc2EtmKNEGqeMRdu";
const MARKET = "FQSpDfPNJgbZJTkizDYFXbrPzr7j1nFu17zMuTdA1vPG";
const VENUE_ID = "7Xj3eMxrxyMxYLcaepYGyfH791h471tABe3nS65L3RPt";
const venue = { exchange: { programId: VENUE_ID }, markets: [{ symbol: "SOL", marketPubkey: MARKET, splinePubkey: "x", tickSize: 100, baseLotsDecimals: 2, marketStatus: "active" }] } as never;

// accounts as loaded from a lookup table sit after the static ones
const ALL = [AGENT, PROGRAM, MEMO, WRAP, MANDATE, OTHER, VENUE_ID, "11111111111111111111111111111111", MARKET];
const at = (k: string) => ALL.indexOf(k);
const execute = (side = 0, lots = 10n, mandate = MANDATE) => {
  const data = Buffer.alloc(66);
  data[0] = 1;
  data[1 + 9] = side;
  data.writeBigUInt64LE(6000n, 1 + 11);
  data.writeBigUInt64LE(lots, 1 + 19);
  // agent, mandate, parent, venue, feed, then ten order accounts with the market eighth
  const order = [OTHER, OTHER, OTHER, mandate, OTHER, OTHER, OTHER, OTHER, MARKET, OTHER];
  return { programAddressIndex: at(PROGRAM), accountIndices: [AGENT, mandate, VENUE_ID, VENUE_ID, VENUE_ID, ...order].map(at), data };
};
const line = (agent = AGENT, mandate = MANDATE, value = 60000, base = 10) => `Program log: caltab-mandate agent=${agent} mandate=${mandate} value=${value} base=${base}`;
const ran = (program: string, ...logs: string[]) => [`Program ${program} invoke [1]`, ...logs, `Program ${program} success`];

function wire(instructions: ReturnType<typeof execute>[], lookup = true) {
  const messageBytes = getCompiledTransactionMessageEncoder().encode({
    version: 0,
    header: { numSignerAccounts: 1, numReadonlySignerAccounts: 0, numReadonlyNonSignerAccounts: 1 },
    staticAccounts: lookup ? [AGENT, PROGRAM, MEMO, WRAP] : (ALL as Address[]),
    lifetimeToken: "11111111111111111111111111111111",
    instructions,
    ...(lookup && { addressTableLookups: [{ lookupTableAddress: MARKET as Address, writableIndexes: [0], readonlyIndexes: [1, 2, 3, 4] }] }),
  } as never);
  const bytes = getTransactionEncoder().encode({ messageBytes, signatures: { [AGENT]: null } } as never);
  return getBase64Decoder().decode(bytes);
}
// the account keys a lookup table adds, in the order the network reports them
const loaded = { writable: [MANDATE], readonly: [OTHER, VENUE_ID, "11111111111111111111111111111111", MARKET] };
const memoIx = { programAddressIndex: at(MEMO), accountIndices: [], data: Buffer.from("x") };

test("an order whose accounts come from a lookup table is read", () => {
  const { fills, unread } = fillsOf({ wire: wire([execute()]), logs: ran(PROGRAM, line()), loaded }, PROGRAM, venue);
  assert.equal(unread, 0);
  assert.deepEqual(fills.map((f) => [f.market, f.side, f.units, f.mandate, f.agent]), [["SOL", "buy", 0.1, MANDATE, AGENT]]);
  assert.equal(fills[0].price, 6000 / 10 ** 4 / 1); // 60000 quote lots over 10 base lots, a dollar being 10^4 quote lots a base lot
});

test("a line another program printed is not read, even beside a real order", () => {
  const fake = ran(MEMO, line(AGENT, MANDATE, 999999999, 1));
  assert.deepEqual(fillsOf({ wire: wire([memoIx as never]), logs: fake, loaded }, PROGRAM, venue), { fills: [], unread: 0 });
  const both = fillsOf({ wire: wire([memoIx as never, execute()]), logs: [...fake, ...ran(PROGRAM, line())], loaded }, PROGRAM, venue);
  assert.deepEqual(both.fills.map((f) => f.units), [0.1]);
  assert.equal(both.fills[0].price, 0.6);
  // a fake line from a program the real one calls is not the program's either
  const called = fillsOf({ wire: wire([execute()]), logs: ["Program " + PROGRAM + " invoke [1]", `Program ${VENUE_ID} invoke [2]`, line(AGENT, MANDATE, 1, 1), `Program ${VENUE_ID} success`, `Program ${PROGRAM} success`], loaded }, PROGRAM, venue);
  assert.equal(called.fills.length, 0);
});

test("every execute in one transaction is read, each with its own ids", () => {
  const { fills } = fillsOf({ wire: wire([execute(0, 10n), execute(1, 4n)]), logs: [...ran(PROGRAM, line(AGENT, MANDATE, 60000, 10)), ...ran(PROGRAM, line(AGENT, MANDATE, 24000, 4))], loaded }, PROGRAM, venue);
  assert.deepEqual(fills.map((f) => [f.id, f.side, f.units]), [[0, "buy", 0.1], [1, "sell", 0.04]]);
});

test("a line about another mandate or agent than the instruction's is not taken", () => {
  assert.equal(fillsOf({ wire: wire([execute()]), logs: ran(PROGRAM, line(AGENT, OTHER)), loaded }, PROGRAM, venue).fills.length, 0);
  assert.equal(fillsOf({ wire: wire([execute()]), logs: ran(PROGRAM, line(OTHER, MANDATE)), loaded }, PROGRAM, venue).fills.length, 0);
});

test("logs cut short are flagged, not read as no fill", () => {
  const cut = fillsOf({ wire: wire([execute()]), logs: ["Log truncated"], loaded }, PROGRAM, venue);
  assert.deepEqual(cut, { fills: [], unread: 1 });
  const lost = fillsOf({ wire: wire([execute()]), logs: ran(PROGRAM, "Program log: something else"), loaded }, PROGRAM, venue);
  assert.equal(lost.fills.length, 0);
});

test("an order the program ran when another program called it is read from the inner instructions", () => {
  const call = execute();
  const inner = [{ index: 0, instructions: [{ programIdIndex: call.programAddressIndex, accounts: call.accountIndices, data: getBase58Decoder().decode(call.data) }] }];
  const logs = [`Program ${WRAP} invoke [1]`, `Program ${PROGRAM} invoke [2]`, line(), `Program ${PROGRAM} success`, `Program ${WRAP} success`];
  const wrapper = { programAddressIndex: at(WRAP), accountIndices: [], data: Buffer.from([9]) };
  const { fills, unread } = fillsOf({ wire: wire([wrapper as never]), logs, loaded, inner }, PROGRAM, venue);
  assert.equal(unread, 0);
  assert.deepEqual(fills.map((f) => [f.market, f.side, f.units]), [["SOL", "buy", 0.1]]);
});

const OTHER_MANDATE = OTHER;
// ---- scanning: paging, a transaction the network will not return, one failure among several, caps ----
import { getAddressEncoder } from "@solana/kit";
import { openDb } from "../src/db.ts";
import { mandates } from "../src/mandates.ts";
import { rowStore } from "../src/rows.ts";

const account = (owner: string) => {
  const d = Buffer.alloc(1000);
  d[0] = 1;
  Buffer.from(getAddressEncoder().encode(owner as Address)).copy(d, 1);
  return { value: { owner: PROGRAM, data: [d.toString("base64"), "base64"] } };
};
const sig = (n: number) => `sig${String(n).padStart(3, "0")}${"1".repeat(80)}`.slice(0, 88);

// a chain of transactions on one mandate, newest first; `tx(i)` says what the network returns for each
function fake(count: number, tx: (n: number) => unknown, mandate = MANDATE, base = 0) {
  const all = Array.from({ length: count }, (_, i) => sig(base + count - i)); // newest first: sig count … sig 1
  const calls = { signatures: 0, transactions: 0 };
  const rpc = {
    getAccountInfo: () => ({ send: async () => account(AGENT) }),
    getSignaturesForAddress: (_: string, o: { limit: number; before?: string; until?: string }) => ({
      send: async () => {
        calls.signatures++;
        let from = o.before ? all.indexOf(o.before) + 1 : 0;
        let to = o.until ? all.indexOf(o.until) : all.length;
        if (to < 0) to = all.length;
        from = Math.max(from, 0);
        return all.slice(from, to).slice(0, o.limit).map((signature) => ({ signature, err: null }));
      },
    }),
    getTransaction: (signature: string) => ({
      send: async () => {
        calls.transactions++;
        return tx(Number(signature.slice(3, 6)));
      },
    }),
  };
  return { rpc, calls, mandate };
}
const good = (n: number) => ({ transaction: [wire([execute(0, 10n)])], blockTime: 1_800_000_000 + n, meta: { logMessages: ran(PROGRAM, line()), loadedAddresses: loaded, innerInstructions: [] } });

function watch(rpc: unknown, limits = {}) {
  const db = openDb(":memory:");
  const store = rowStore(db, "l".repeat(32), "http://x", 2, false, AGENT);
  const watching = mandates(db, PROGRAM, rpc as never, venue, () => store, "", limits);
  return { db, store, watching };
}

test("more transactions than one answer holds are all read, oldest first, across passes", async () => {
  const { rpc, calls } = fake(12, good);
  const { watching, store } = watch(rpc, { page: 3, perPass: 4 });
  await watching.add(AGENT, MANDATE);
  assert.equal(await watching.scan(), 5); // the mandate's share of a pass, at least five
  const asked = calls.signatures;
  assert.equal(await watching.scan(), 5); // the rest of the list is kept, not asked for again
  assert.equal(calls.signatures, asked);
  assert.equal(await watching.scan(), 2); // none skipped
  assert.equal(await watching.scan(), 0);
  assert.equal(store.list().length, 12);
});

test("a transaction the network does not return yet holds the cursor, and is not lost", async () => {
  let ready = false;
  const { rpc } = fake(3, (n) => (n === 2 && !ready ? null : good(n)));
  const { watching, store } = watch(rpc);
  await watching.add(AGENT, MANDATE);
  assert.equal(await watching.scan(), 1); // sig 1 only: sig 2 is not there yet, so sig 3 waits behind it
  ready = true;
  assert.equal(await watching.scan(), 2);
  assert.equal(store.list().length, 3);
});

test("one mandate's failure does not end the pass for the others", async () => {
  const first = fake(2, good);
  const rpc = {
    ...first.rpc,
    getSignaturesForAddress: (key: string, o: never) => (key === OTHER_MANDATE ? { send: async () => Promise.reject(new Error("rpc down")) } : first.rpc.getSignaturesForAddress(key, o)),
  };
  const { watching } = watch(rpc);
  await watching.add(AGENT, OTHER_MANDATE); // watched first, and failing
  await watching.add(AGENT, MANDATE);
  assert.equal(await watching.scan(), 2); // the second mandate's, found as the first failed
});

test("a tenant watches at most twenty mandates", async () => {
  const { rpc } = fake(0, good);
  const { watching } = watch(rpc);
  const keys = Array.from({ length: 21 }, (_, i) => getAddressDecoder().decode(new Uint8Array(32).fill(i + 1)));
  for (const key of keys.slice(0, 20)) await watching.add(AGENT, key);
  await assert.rejects(watching.add(AGENT, keys[20]), /at most 20/);
  await watching.add(AGENT, keys[0]); // one already watched is not a new one
});
import { getAddressDecoder } from "@solana/kit";

import { relay } from "../src/server.ts";

test("the AI agent's token and the worker's token cannot name, list or drop a watched mandate", async () => {
  const { rpc } = fake(0, good);
  const [owner, agentToken, worker] = ["o".repeat(32), "a".repeat(32), "w".repeat(32)];
  const server = relay(owner, async () => ({ markets: [] }), { testVenue: venue, rpc: rpc as never, mandateProgram: PROGRAM, agent: { token: agentToken, wallet: AGENT, maxNotionalUsd: 100, draftsPerDay: 1, markets: null }, workerToken: worker }).listen(0);
  const base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  const call = async (token: string, method: string, path: string, extra: Record<string, string> = {}) => (await fetch(base + path, { method, headers: { authorization: `Bearer ${token}`, ...extra } })).status;
  try {
    assert.equal(await call(owner, "PUT", `/v1/mandates/${MANDATE}`), 200);
    for (const [token, extra] of [[agentToken, {}], [worker, { "x-tenant": AGENT }]] as const) {
      for (const method of ["PUT", "DELETE", "GET"]) assert.equal(await call(token, method, `/v1/mandates${method === "GET" ? "" : `/${MANDATE}`}`, extra), 403, `${method} by ${token[0]}`);
    }
    assert.equal(await call(owner, "DELETE", `/v1/mandates/${MANDATE}`), 200); // the owner can
  } finally {
    server.close();
  }
});

test("logs cut right after the program was called are flagged, at the top level too", () => {
  const cut = fillsOf({ wire: wire([execute()]), logs: [`Program ${PROGRAM} invoke [1]`, "Log truncated"], loaded }, PROGRAM, venue);
  assert.deepEqual(cut, { fills: [], unread: 1 });
});

test("a mandate with a backlog does not keep another from being read in the same pass", async () => {
  const OTHERS = OTHER; // the second mandate
  const tx = (mandate: string) => (n: number) => ({ transaction: [wire([execute(0, 10n, mandate)])], blockTime: 1_800_000_000 + n, meta: { logMessages: ran(PROGRAM, line(AGENT, mandate)), loadedAddresses: loaded, innerInstructions: [] } });
  const big = fake(30, tx(MANDATE));
  const small = fake(2, tx(OTHERS), OTHERS, 100);
  const rpc = { ...big.rpc, getSignaturesForAddress: (key: string, o: never) => (key === MANDATE ? big.rpc : small.rpc).getSignaturesForAddress(key, o), getTransaction: (s: string) => (Number(s.slice(3, 6)) > 100 ? small.rpc : big.rpc).getTransaction(s) };
  const { watching, store } = watch(rpc, { perPass: 10 });
  await watching.add(AGENT, MANDATE);
  await watching.add(AGENT, OTHERS);
  await watching.scan();
  const by = (m: string) => (store.list() as { account?: string }[]).length && store.list().filter((r: any) => store.get(r.id)?.mandate === m).length;
  assert.equal(by(OTHERS), 2); // all of the small one's, though the big one has thirty waiting
  assert.equal(by(MANDATE), 5); // and its share of the big one's
});

test("past the room kept for waiting signatures only the newest are read, and it is said", async () => {
  const { rpc } = fake(12, good);
  const { watching, store } = watch(rpc, { page: 3, waiting: 4 });
  await watching.add(AGENT, MANDATE);
  assert.equal(await watching.scan(), 4);
  assert.equal(store.list().length, 4);
  assert.ok(watching.unread(AGENT) >= 1);
});

test("the chain is asked who owns a mandate only when there is something to record", async () => {
  const { rpc } = fake(0, good);
  let asked = 0;
  const counting = { ...rpc, getAccountInfo: () => (asked++, rpc.getAccountInfo()) };
  const { watching } = watch(counting);
  await watching.add(AGENT, MANDATE); // once, to check it is theirs
  await watching.scan();
  await watching.scan();
  assert.equal(asked, 1);
});

test("the portal schema is valid JSON and describes the mandate routes", async () => {
  const { readFileSync } = await import("node:fs");
  const schema = JSON.parse(readFileSync(new URL("../schema/portal.schema.json", import.meta.url), "utf8"));
  assert.match(schema.description, /GET \/v1\/mandates/);
  assert.match(schema.description, /surface agent/);
});
