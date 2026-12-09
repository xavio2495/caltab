import assert from "node:assert/strict";
import { generateKeyPairSync, sign } from "node:crypto";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { generateKeyPairSigner, getAddressDecoder, getAddressEncoder } from "@solana/kit";
import { relay } from "../src/server.ts";
import type { Bonded } from "../src/watch.ts";

const venue = JSON.parse(readFileSync(new URL("fixtures/venue.json", import.meta.url), "utf8"));
const site = "https://caltab.example";

async function serve(bondedTenants: string[], lamports = 1_000_000_000n) {
  const keeper = (await generateKeyPairSigner()).address;
  const pool = Buffer.alloc(96);
  pool.set(getAddressEncoder().encode(keeper), 0);
  [50_000_000n, 100_000n, 500_000_000n, 40_000_000n].forEach((v, i) => pool.writeBigUInt64LE(v, 32 + i * 8));
  const reads = { n: 0 };
  const rpc: any = {
    getAccountInfo: () => ({ send: async () => (reads.n++, { value: { data: [pool.toString("base64"), "base64"], lamports } }) }),
    getMinimumBalanceForRentExemption: () => ({ send: async () => 1_000_000n }),
  };
  const bonded = { program: (await generateKeyPairSigner()).address, keeper, venue: venue.exchange.programId, payout: "20000000" } as unknown as Bonded;
  const server = relay("o".repeat(32), async () => ({ markets: [{ symbol: "SOL", mark_price: 60 }] }), { testVenue: venue, site, rpc, bonded, bondedTenants, maxBondsPerWallet: 2 }).listen(0);
  const base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  const call = async (method: string, path: string, body?: unknown, cookie = "") => {
    const res = await fetch(base + path, { method, headers: { origin: site, cookie }, body: body ? JSON.stringify(body) : undefined });
    return { status: res.status, body: (await res.json()) as any, set: res.headers.get("set-cookie") ?? "" };
  };
  const { publicKey, privateKey } = generateKeyPairSync("ed25519");
  const wallet = getAddressDecoder().decode(Buffer.from(publicKey.export({ format: "jwk" }).x!, "base64url"));
  const asked = (await call("POST", "/v1/auth/challenge", { wallet })).body;
  const cookie = (await call("POST", "/v1/auth/verify", { ticket: asked.ticket, signature: sign(null, Buffer.from(asked.message), privateKey).toString("base64") })).set.split(";")[0];
  const terms = async () => (await call("GET", "/v1/bond", undefined, cookie)).body;
  const order = () => call("PUT", "/v1/rows/aaaaaaaaaaaa", { wallet, mode: "bonded", market: "SOL", side: "buy", units: 1, limitPrice: 60, notBefore: Date.now() + 60_000, notAfter: Date.now() + 600_000, reduceOnly: false }, cookie);
  return { server, terms, order, keeper, reads };
}

test("bonded orders are for named tenants, or everyone with a star, and their terms are shown first", async () => {
  const closed = await serve([]);
  assert.deepEqual(await closed.terms(), { available: false });
  assert.equal((await closed.order()).status, 400);
  closed.server.close();

  const open = await serve(["*"]);
  assert.deepEqual(await open.terms(), { available: true, keeper: open.keeper, payoutLamports: "20000000", feeLamports: "100000", room: 23, maxPerWallet: 2, minWindowSeconds: 300 });
  assert.equal((await open.order()).status, 200);
  await open.terms();
  assert.equal(open.reads.n, 1); // asked again at once, the pool is not read again
  open.server.close();

  // a pool that cannot cover one more says so
  const full = await serve(["*"], 41_000_000n);
  assert.deepEqual([(await full.terms()).available, (await full.terms()).room], [false, 0]);
  full.server.close();
});
