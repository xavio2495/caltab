import assert from "node:assert/strict";
import { generateKeyPairSync, sign } from "node:crypto";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { getAddressDecoder } from "@solana/kit";
import { relay } from "../src/server.ts";

const venue = JSON.parse(readFileSync(new URL("fixtures/venue.json", import.meta.url), "utf8"));
const site = "https://caltab.example";
// a throwaway key, standing in for the user's wallet
function person() {
  const { publicKey, privateKey } = generateKeyPairSync("ed25519");
  const wallet = getAddressDecoder().decode(Buffer.from(publicKey.export({ format: "jwk" }).x!, "base64url"));
  return { wallet, sign: (text: string) => sign(null, Buffer.from(text), privateKey).toString("base64") };
}

function serve(options: object = {}) {
  const server = relay("o".repeat(32), async () => ({ markets: [{ symbol: "SOL", mark_price: 60 }] }), { testVenue: venue, site, ...options }).listen(0);
  const base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  const call = async (method: string, path: string, { body, cookie, origin = site, token }: { body?: unknown; cookie?: string; origin?: string; token?: string } = {}) => {
    const headers = { ...(origin && method !== "GET" && { origin }), ...(cookie && { cookie }), ...(token && { authorization: `Bearer ${token}` }) };
    const res = await fetch(base + path, { method, headers, body: body ? JSON.stringify(body) : undefined });
    return { status: res.status, body: (await res.json()) as any, set: res.headers.get("set-cookie") ?? "" };
  };
  const signIn = async (who: ReturnType<typeof person>) => {
    const { body } = await call("POST", "/v1/auth/challenge", { body: { wallet: who.wallet } });
    return call("POST", "/v1/auth/verify", { body: { ticket: body.ticket, signature: who.sign(body.message) } });
  };
  return { server, call, signIn };
}

const order = (wallet: string) => ({ wallet, mode: "sign", market: "SOL", side: "buy", units: 1, limitPrice: 60, notBefore: Date.now(), notAfter: Date.now() + 600_000, reduceOnly: false });

test("a wallet signature signs in once, for that wallet and this site", async () => {
  const { server, call, signIn } = serve();
  const ann = person();
  const eve = person();
  const { body: challenge } = await call("POST", "/v1/auth/challenge", { body: { wallet: ann.wallet } });
  assert.match(challenge.message, new RegExp(`^caltab\\.example wants you to sign in with your Solana account:\n${ann.wallet}\n`));
  assert.match(challenge.message, /moves no funds[\s\S]*Chain ID: devnet[\s\S]*Expiration Time/);
  const verify = (ticket: string, signature: string) => call("POST", "/v1/auth/verify", { body: { ticket, signature } });
  assert.equal((await verify(challenge.ticket, eve.sign(challenge.message))).status, 403);
  // a ticket edited to name another wallet is not ours
  assert.equal((await verify(challenge.ticket.replace(ann.wallet, eve.wallet), eve.sign(challenge.message.replace(ann.wallet, eve.wallet)))).status, 400);
  const done = await verify(challenge.ticket, ann.sign(challenge.message));
  assert.equal(done.status, 200);
  assert.match(done.set, /^__Host-caltab=[A-Za-z0-9_-]{43}; Path=\/; Secure; HttpOnly; SameSite=Strict; Max-Age=604800$/);
  assert.equal((await verify(challenge.ticket, ann.sign(challenge.message))).status, 400);
  assert.equal((await call("POST", "/v1/auth/challenge", { body: { wallet: ann.wallet }, origin: "https://evil.example" })).status, 403);
  assert.equal((await signIn(ann)).status, 200);
  server.close();
});

test("a session acts only for its own wallet, only from the site, and ends on sign-out", async () => {
  const { server, call, signIn } = serve();
  const ann = person();
  const bob = person();
  const a = (await signIn(ann)).set.split(";")[0];
  const b = (await signIn(bob)).set.split(";")[0];
  assert.deepEqual((await call("GET", "/v1/me", { cookie: a })).body, { wallet: ann.wallet, balanceLamports: null });
  assert.equal((await call("PUT", "/v1/rows/aaaaaaaaaaaa", { cookie: a, body: order(ann.wallet) })).status, 200);
  assert.equal((await call("PUT", "/v1/policy", { cookie: a, body: { perDayUsd: 100 } })).status, 200);
  assert.deepEqual((await call("GET", "/v1/rows", { cookie: b })).body, { rows: [] });
  assert.equal((await call("DELETE", "/v1/rows/aaaaaaaaaaaa", { cookie: b })).status, 404);
  for (const origin of ["https://evil.example", ""]) assert.equal((await call("PUT", "/v1/policy", { cookie: a, origin, body: {} })).status, 403);
  assert.equal((await call("GET", "/v1/me", { cookie: "__Host-caltab=" + "x".repeat(43) })).status, 401);

  const second = (await signIn(ann)).set.split(";")[0];
  assert.match((await call("POST", "/v1/auth/logout", { cookie: a, body: {} })).set, /Max-Age=0$/);
  assert.equal((await call("GET", "/v1/me", { cookie: a })).status, 401);
  assert.equal((await call("GET", "/v1/me", { cookie: second })).status, 200);
  await call("POST", "/v1/auth/logout", { cookie: second, body: { everywhere: true } });
  assert.equal((await call("GET", "/v1/me", { cookie: second })).status, 401);
  assert.equal((await call("GET", "/v1/me", { cookie: b })).status, 200);
  server.close();
});

test("a user's own token reaches orders but not limits or tokens, and stops when removed", async () => {
  const { server, call, signIn } = serve();
  const ann = person();
  const bob = person();
  const a = (await signIn(ann)).set.split(";")[0];
  const b = (await signIn(bob)).set.split(";")[0];
  const made = (await call("POST", "/v1/tokens", { cookie: a, body: { label: "Excel" } })).body;
  const token = made.token as string;
  assert.equal((await call("PUT", "/v1/rows/aaaaaaaaaaaa", { token, body: order(ann.wallet) })).status, 200);
  assert.equal((await call("GET", "/v1/rows", { token })).body.rows.length, 1);
  for (const [method, path] of [["PUT", "/v1/policy"], ["GET", "/v1/tokens"], ["GET", "/v1/quick"], ["GET", "/v1/me"]] as const)
    assert.equal((await call(method, path, { token, body: method === "PUT" ? {} : undefined })).status, 403, path);
  const listed = (await call("GET", "/v1/tokens", { cookie: a })).body.tokens;
  assert.deepEqual([listed.length, listed[0].label, "token" in listed[0], "hash" in listed[0]], [1, "Excel", false, false]);
  assert.equal((await call("DELETE", `/v1/tokens/${made.id}`, { cookie: b })).status, 404);
  for (let i = 0; i < 4; i++) await call("POST", "/v1/tokens", { cookie: a, body: { label: `n${i}` } });
  assert.equal((await call("POST", "/v1/tokens", { cookie: a, body: { label: "six" } })).status, 429);
  assert.equal((await call("DELETE", `/v1/tokens/${made.id}`, { cookie: a })).status, 200);
  assert.equal((await call("GET", "/v1/rows", { token })).status, 401);
  server.close();
});

test("who is signed in comes with the wallet's balance, read once in a while and never fatal", async () => {
  let reads = 0;
  let down = true;
  const rpc: any = { getBalance: () => ({ send: async () => {
    reads++;
    if (down) throw new Error("rpc is down");
    return { value: 1_500_000_000n };
  } }) };
  const { server, call, signIn } = serve({ rpc });
  const a = (await signIn(person())).set.split(";")[0];
  const balance = async () => (await call("GET", "/v1/me", { cookie: a })).body.balanceLamports;
  assert.equal(await balance(), null);
  down = false; // a failed read is not kept
  assert.equal(await balance(), 1_500_000_000);
  assert.equal(await balance(), 1_500_000_000);
  assert.equal(reads, 2);
  server.close();
});
