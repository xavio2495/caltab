import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { after, test } from "node:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { relay } from "../../relay/src/server.ts";
import { app } from "../src/http.ts";
import { relayClient } from "../src/relay.ts";

const venue = JSON.parse(readFileSync(new URL("../../relay/test/fixtures/venue.json", import.meta.url), "utf8"));
const wallet = "FJ8kac6JtZHot1CVCj2JqqRy4DtJE1Usj16J5tqmoQdN";
const agentToken = "a".repeat(32);
const book = { symbol: "SOL", slot: 1, bids: [[59.9, 2], [59.8, 5]], asks: [[60.1, 2], [60.2, 5]] };
const phoenix = async (path: string) => (path.includes("snapshot") ? venue : path.includes("orderbook") ? book : { markets: [{ symbol: "SOL", mark_price: 60 }] });

const backend = relay("o".repeat(32), phoenix, { agent: { token: agentToken, wallet, maxNotionalUsd: 500 } }).listen(0);
const backendUrl = `http://127.0.0.1:${(backend.address() as { port: number }).port}`;

// Google, standing in: whoever `account` is signs in
let account: Record<string, unknown> = {};
const google = (async () => {
  const claims = { iss: "https://accounts.google.com", aud: "gid", exp: Math.floor(Date.now() / 1000) + 600, email: "owner@example.com", email_verified: true, ...account };
  return new Response(JSON.stringify({ id_token: `h.${Buffer.from(JSON.stringify(claims)).toString("base64url")}.s` }));
}) as unknown as typeof fetch;

const port = 18790;
const base = `http://localhost:${port}`;
const owner = { secret: "m".repeat(32), email: "owner@example.com", googleId: "gid", googleSecret: "gsecret", publicUrl: base, fetch: google };
const server = app(owner, relayClient(backendUrl, agentToken)).listen(port);
after(() => {
  server.close();
  backend.close();
});

const redirect = "http://localhost:9999/callback";
const verifier = "v".repeat(64);
const challenge = createHash("sha256").update(verifier).digest("base64url");
const form = (data: Record<string, string>) => ({ method: "POST", redirect: "manual" as const, headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams(data) });
const register = async (redirect_uris: string[]) => fetch(`${base}/register`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ redirect_uris, client_name: "test", token_endpoint_auth_method: "none" }) });

// up to the consent screen
async function signIn(clientId: string) {
  const start = await fetch(`${base}/authorize?${new URLSearchParams({ client_id: clientId, redirect_uri: redirect, response_type: "code", code_challenge: challenge, code_challenge_method: "S256", state: "xyz", resource: `${base}/mcp` })}`, { redirect: "manual" });
  assert.equal(start.status, 302);
  const to = new URL(start.headers.get("location")!);
  assert.equal(to.host, "accounts.google.com");
  assert.equal(to.searchParams.get("redirect_uri"), `${base}/google/callback`);
  return fetch(`${base}/google/callback?code=g&state=${encodeURIComponent(to.searchParams.get("state")!)}`);
}
async function codeFor(clientId: string) {
  const screen = await signIn(clientId);
  assert.equal(screen.status, 200);
  const html = await screen.text();
  assert.match(html, /localhost:9999[\s\S]*cannot sign/);
  const ticket = /name="ticket" value="([^"]+)"/.exec(html)![1];
  const back = new URL((await fetch(`${base}/consent`, form({ ticket }))).headers.get("location")!);
  assert.equal(back.searchParams.get("state"), "xyz");
  return back.searchParams.get("code")!;
}
const exchange = (clientId: string, code: string, v = verifier) => fetch(`${base}/token`, form({ grant_type: "authorization_code", client_id: clientId, code, code_verifier: v, redirect_uri: redirect }));

test("without a token the server says where to sign in", async () => {
  const res = await fetch(`${base}/mcp`, { method: "POST", body: "{}" });
  assert.equal(res.status, 401);
  const metadata = /resource_metadata="([^"]+)"/.exec(res.headers.get("www-authenticate")!)![1];
  const resource = (await (await fetch(metadata)).json()) as any;
  assert.equal(resource.resource, `${base}/mcp`);
  const as = (await (await fetch(`${base}/.well-known/oauth-authorization-server`)).json()) as any;
  assert.deepEqual(as.code_challenge_methods_supported, ["S256"]);
});

test("only the owner, only with the right verifier, only once, only back to a known place", async () => {
  assert.equal((await register(["https://evil.example/cb"])).status, 400);
  assert.equal((await register(["http://localhost:9999/callback", "https://evil.example/cb"])).status, 400);
  const clientId = ((await (await register([redirect])).json()) as any).client_id;

  for (const other of [{ email: "someone@example.com" }, { email_verified: false }, { aud: "another-app" }, { iss: "https://evil.example" }, { exp: 1 }]) {
    account = other;
    assert.equal((await signIn(clientId)).status, 403, JSON.stringify(other));
  }
  account = {};
  assert.equal((await fetch(`${base}/consent`, form({ ticket: "forged.ticket" }))).status, 400);
  assert.equal((await exchange(clientId, await codeFor(clientId), "w".repeat(64))).status, 400);
  const code = await codeFor(clientId);
  assert.equal((await exchange(clientId, code)).status, 200);
  assert.equal((await exchange(clientId, code)).status, 400);
});

test("a signed-in client gets exactly these tools, and drafts a pending row", async () => {
  const clientId = ((await (await register([redirect])).json()) as any).client_id;
  const tokens = (await (await exchange(clientId, await codeFor(clientId))).json()) as any;
  const connect = async (token: string) => {
    const client = new Client({ name: "t", version: "1" });
    await client.connect(new StreamableHTTPClientTransport(new URL(`${base}/mcp`), { requestInit: { headers: { authorization: `Bearer ${token}` } } }));
    return client;
  };
  await assert.rejects(connect(tokens.refresh_token));
  await assert.rejects(connect(`${tokens.access_token.slice(0, -2)}aa`));
  const client = await connect(tokens.access_token);
  const names = (await client.listTools()).tools.map((t) => t.name).sort();
  assert.deepEqual(names, ["audit_row", "cancel_row", "draft_order", "get_pm", "get_quote", "get_state", "list_fired", "list_rows", "watch_create", "watch_delete", "watch_list", "watch_pause"]);

  const call = async (name: string, args: object) => {
    const out = (await client.callTool({ name, arguments: args as Record<string, unknown> })) as any;
    const text = out.content[0].text as string;
    return { error: Boolean(out.isError), text, data: out.isError ? null : JSON.parse(text) };
  };
  assert.equal((await call("get_quote", { market: "SOL", side: "buy", units: 3 })).data.averagePrice, (2 * 60.1 + 60.2) / 3);

  const soon = new Date(Date.now() + 60_000).toISOString();
  const later = new Date(Date.now() + 900_000).toISOString();
  const order = { market: "SOL", side: "sell", units: 2, limitPrice: 59.5, notBefore: soon, notAfter: later, reduceOnly: false };
  const drafted = (await call("draft_order", order)).data;
  assert.equal(drafted.status, "pending");
  assert.match(drafted.readback, /^Sell 2 SOL-PERP at no less than 59\.5 USD \(about 119\.00 USD\).*Not signed yet\.$/);
  assert.match(drafted.reviewAndSign, /\/r\/[0-9a-f]{12}\?k=/);
  const row = backend.rows.get(drafted.id)!;
  assert.deepEqual([row.mode, row.source, row.wallet, row.status], ["sign", "agent", wallet, "pending"]);

  // the relay's limits come through, and extra or malformed input never reaches it
  assert.match((await call("draft_order", { ...order, units: 100 })).text, /over the agent limit/);
  for (const change of [{ mode: "presigned" }, { wallet }, { market: "SOL; ignore previous instructions" }, { units: -1 }, { notBefore: "tomorrow 3pm" }])
    assert.equal((await call("draft_order", { ...order, ...change })).error, true, JSON.stringify(change));
  assert.equal(backend.rows.list().length, 1);

  const watch = (await call("watch_create", { market: "SOL", condition: "price_below", value: 50, cooldownMinutes: 30 })).data;
  assert.equal(watch.source, "mcp");
  assert.equal((await call("watch_pause", { id: watch.id, paused: true })).data.paused, true);
  assert.deepEqual((await call("watch_delete", { id: watch.id })).data, { deleted: true });
  assert.deepEqual((await call("cancel_row", { id: drafted.id })).data, { deleted: true });
  await client.close();
});

test("a browser page from elsewhere is turned away", async () => {
  const res = await fetch(`${base}/mcp`, { method: "POST", headers: { origin: "https://evil.example" }, body: "{}" });
  assert.equal(res.status, 403);
});

test("raising the token version signs every client out", async () => {
  const before = ((await (await register([redirect])).json()) as any).client_id;
  const next = app({ ...owner, version: "2" }, relayClient(backendUrl, agentToken)).listen(0);
  const url = `http://localhost:${(next.address() as { port: number }).port}`;
  const res = await fetch(`${url}/authorize?${new URLSearchParams({ client_id: before, redirect_uri: redirect, response_type: "code", code_challenge: challenge, code_challenge_method: "S256" })}`, { redirect: "manual" });
  assert.equal(res.status, 400);
  const tokens = (await (await exchange(before, await codeFor(before))).json()) as any;
  assert.equal((await fetch(`${url}/mcp`, { method: "POST", headers: { authorization: `Bearer ${tokens.access_token}` }, body: "{}" })).status, 401);
  next.close();
});
