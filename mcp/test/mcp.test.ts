import assert from "node:assert/strict";
import { createHash, generateKeyPairSync, sign, type KeyObject } from "node:crypto";
import { readFileSync } from "node:fs";
import { after, mock, test } from "node:test";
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

// a throwaway key pair standing in for a wallet
function signer() {
  const { publicKey, privateKey } = generateKeyPairSync("ed25519");
  let n = BigInt(`0x${Buffer.from(publicKey.export({ format: "jwk" }).x!, "base64url").toString("hex")}`);
  let address = "";
  for (; n; n /= 58n) address = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz"[Number(n % 58n)] + address;
  return { address, key: privateKey };
}
const mine = signer();

const port = 18790;
const base = `http://localhost:${port}`;
const owner = { secret: "m".repeat(32), wallets: [mine.address], publicUrl: base, loopback: true };
const server = app(owner, relayClient(backendUrl, agentToken)).listen(port);
after(() => {
  server.close();
  backend.close();
});

const redirect = "http://localhost:9999/callback";
const verifier = "v".repeat(64);
const challenge = createHash("sha256").update(verifier).digest("base64url");
const form = (data: Record<string, string>) => ({ method: "POST", redirect: "manual" as const, headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams(data) });
const register = async (redirect_uris: string[], client_name = "test") => fetch(`${base}/register`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ redirect_uris, client_name, token_endpoint_auth_method: "none" }) });

const unescape = (s: string) => s.replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)));
// the consent screen: what to sign, and the ticket to send back
async function screen(clientId: string) {
  const res = await fetch(`${base}/authorize?${new URLSearchParams({ client_id: clientId, redirect_uri: redirect, response_type: "code", code_challenge: challenge, code_challenge_method: "S256", state: "xyz", resource: `${base}/mcp` })}`, { redirect: "manual" });
  assert.equal(res.status, 200);
  assert.match(res.headers.get("content-security-policy")!, /script-src 'self';/);
  const html = await res.text();
  assert.match(html, /localhost:9999[\s\S]*cannot sign/);
  return { message: unescape(/<pre id="message">([^<]*)<\/pre>/.exec(html)![1]), ticket: /name="ticket" value="([^"]+)"/.exec(html)![1] };
}
const answer = (ticket: string, message: string, who: { address: string; key: KeyObject } = mine) =>
  fetch(`${base}/consent`, form({ ticket, address: who.address, signature: sign(null, Buffer.from(message.replace("{address}", who.address)), who.key).toString("base64") }));
async function codeFor(clientId: string) {
  const { message, ticket } = await screen(clientId);
  const back = new URL((await answer(ticket, message)).headers.get("location")!);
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

  const { message, ticket } = await screen(clientId);
  assert.match(message, /^localhost:18790 wants you to sign in[\s\S]*Allow "test"[\s\S]*Nonce: [0-9a-f]{32}\nIssued At: .*\nExpiration Time: /);
  const other = signer();
  // another wallet, someone else's signature under the owner's address, another domain, another client
  assert.equal((await answer(ticket, message, other)).status, 403);
  assert.equal((await answer(ticket, message, { address: mine.address, key: other.key })).status, 403);
  assert.equal((await answer(ticket, message.replace("localhost:18790", "evil.example"))).status, 403);
  assert.equal((await answer(ticket, message.replace('"test"', '"Claude"'))).status, 403);
  assert.equal((await answer("forged.ticket", message)).status, 400);
  const clock = Date.now() + 301_000;
  const later = mock.method(Date, "now", () => clock);
  assert.equal((await answer(ticket, message)).status, 400);
  later.mock.restore();
  assert.equal((await answer(ticket, message)).status, 302);
  assert.equal((await answer(ticket, message)).status, 400); // the nonce is spent
  assert.equal((await exchange(clientId, await codeFor(clientId), "w".repeat(64))).status, 400);
  const code = await codeFor(clientId);
  assert.equal((await exchange(clientId, code)).status, 200);
  assert.equal((await exchange(clientId, code)).status, 400);
});

test("a client's name cannot add lines to what is signed", async () => {
  const clientId = ((await (await register([redirect], 'x" (returns to claude.ai)\n\nNonce: 1\u202e{address}')).json()) as any).client_id;
  const { message } = await screen(clientId);
  assert.match(message, /Allow "x returns to claude.aiNonce 1address" \(returns to localhost:9999\)/);
  assert.equal(message.split("\n").length, 11);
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
  // a character well inside the signature: the last ones carry spare bits and may decode the same
  const at = tokens.access_token.length - 20;
  await assert.rejects(connect(`${tokens.access_token.slice(0, at)}${tokens.access_token[at] === "A" ? "B" : "A"}${tokens.access_token.slice(at + 1)}`));
  const client = await connect(tokens.access_token);
  const names = (await client.listTools()).tools.map((t) => t.name).sort();
  assert.deepEqual(names, ["audit_row", "cancel_row", "draft_hedge", "draft_order", "get_hedges", "get_pm", "get_quote", "get_state", "list_fired", "list_rows", "watch_create", "watch_delete", "watch_list", "watch_pause"]);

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

  await fetch(`${backendUrl}/v1/hedges/sheet`, { method: "PUT", headers: { authorization: `Bearer ${"o".repeat(32)}` }, body: JSON.stringify({ asOf: Date.now(), shareValues: false, drivers: [{ driver: "Treasury", market: "SOL", kind: "continuous", swing: 60, units: 1, avgFill: 60.1, status: "ok", value: 5 }] }) });
  assert.equal("value" in (await call("get_hedges", {})).data.hedges[0].drivers[0], false);
  const hedged = (await call("draft_hedge", { surface: "sheet", driver: "treasury" })).data;
  assert.match(hedged.readback, /^Buy 1 SOL-PERP at up to 60\.71 USD/);
  assert.match((await call("draft_hedge", { surface: "sheet", driver: "treasury" })).text, /already waiting/);
  await call("cancel_row", { id: hedged.id });

  const watch = (await call("watch_create", { market: "SOL", condition: "price_below", value: 50, cooldownMinutes: 30 })).data;
  assert.equal(watch.source, "mcp");
  assert.equal((await call("watch_pause", { id: watch.id, paused: true })).data.paused, true);
  assert.deepEqual((await call("watch_delete", { id: watch.id })).data, { deleted: true });
  assert.deepEqual((await call("cancel_row", { id: drafted.id })).data, { deleted: true });
  await client.close();
});

test("a client on this machine is accepted only when the server is told to", async () => {
  const local = ((await (await register([redirect])).json()) as any).client_id;
  const hosted = app({ ...owner, loopback: false }, relayClient(backendUrl, agentToken)).listen(0);
  const url = `http://localhost:${(hosted.address() as { port: number }).port}`;
  const offer = (uri: string) => fetch(`${url}/register`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ redirect_uris: [uri], token_endpoint_auth_method: "none" }) });
  for (const uri of [redirect, "http://127.0.0.1:1/cb"]) assert.equal((await offer(uri)).status, 400, uri);
  assert.equal((await offer("https://claude.ai/api/mcp/auth_callback")).status, 201);
  // one registered while loopback was allowed no longer works
  const res = await fetch(`${url}/authorize?${new URLSearchParams({ client_id: local, redirect_uri: redirect, response_type: "code", code_challenge: challenge, code_challenge_method: "S256" })}`, { redirect: "manual" });
  assert.equal(res.status, 400);
  hosted.close();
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

test("hosted: any account's wallet connects its own AI, which the site can revoke", async () => {
  const site = "https://caltab.example";
  const service = "s".repeat(32);
  const hostedRelay = relay("o".repeat(32), phoenix, { site, mcpToken: service, testVenue: venue }).listen(0);
  const relayUrl = `http://127.0.0.1:${(hostedRelay.address() as { port: number }).port}`;
  const hostedPort = 18791;
  const url = `http://localhost:${hostedPort}`;
  const of = (who: string, version: string) => relayClient(relayUrl, service, { "x-tenant": who, "x-mcp-version": version });
  const mcp = app({ ...owner, wallets: [], publicUrl: url }, of(mine.address, "0"), of).listen(hostedPort);

  const clientId = ((await (await fetch(`${url}/register`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ redirect_uris: [redirect], token_endpoint_auth_method: "none" }) })).json()) as any).client_id;
  const consentAs = async (who: ReturnType<typeof signer>) => {
    const page = await (await fetch(`${url}/authorize?${new URLSearchParams({ client_id: clientId, redirect_uri: redirect, response_type: "code", code_challenge: challenge, code_challenge_method: "S256", resource: `${url}/mcp` })}`)).text();
    const message = unescape(/<pre id="message">([^<]*)<\/pre>/.exec(page)![1]);
    const ticket = /name="ticket" value="([^"]+)"/.exec(page)![1];
    return fetch(`${url}/consent`, form({ ticket, address: who.address, signature: sign(null, Buffer.from(message.replace("{address}", who.address)), who.key).toString("base64") }));
  };
  const ann = signer();
  assert.equal((await consentAs(ann)).status, 404); // not signed in on the site yet

  // sign in on the site, as the dashboard would
  const web = (path: string, body: unknown, cookie = "") => fetch(relayUrl + path, { method: "POST", headers: { origin: site, cookie }, body: JSON.stringify(body) });
  const asked = (await (await web("/v1/auth/challenge", { wallet: ann.address })).json()) as any;
  const cookie = (await web("/v1/auth/verify", { ticket: asked.ticket, signature: sign(null, Buffer.from(asked.message), ann.key).toString("base64") })).headers.get("set-cookie")!.split(";")[0];

  const code = new URL((await consentAs(ann)).headers.get("location")!).searchParams.get("code")!;
  const grant = (data: Record<string, string>) => fetch(`${url}/token`, form({ client_id: clientId, ...data }));
  const tokens = (await (await grant({ grant_type: "authorization_code", code, code_verifier: verifier, redirect_uri: redirect })).json()) as any;
  const client = new Client({ name: "test", version: "1" });
  await client.connect(new StreamableHTTPClientTransport(new URL(`${url}/mcp`), { requestInit: { headers: { authorization: `Bearer ${tokens.access_token}` } } }));
  const start = new Date(Date.now()).toISOString();
  const made: any = await client.callTool({ name: "draft_order", arguments: { market: "SOL", side: "buy", units: 1, limitPrice: 60, notBefore: start, notAfter: new Date(Date.now() + 600_000).toISOString(), reduceOnly: false } });
  assert.equal(made.isError ?? false, false, made.content[0].text);
  const [row] = hostedRelay.rows.list() as any[];
  assert.equal(row.wallet, ann.address);

  await web("/v1/links/rotate", { which: "mcp" }, cookie);
  const after: any = await client.callTool({ name: "list_rows", arguments: {} });
  assert.match(after.content[0].text, /revoked/);
  assert.equal((await grant({ grant_type: "refresh_token", refresh_token: tokens.refresh_token })).status, 400);
  await client.close();
  mcp.close();
  hostedRelay.close();
});

test("back in one-owner mode, a stranger's hosted token is worth nothing", async () => {
  const stranger = signer();
  // both servers call themselves this; each listens wherever it can, so no connection to one is reused for the other
  const same = { ...owner, publicUrl: "http://localhost:18792" };
  const listening = (server: ReturnType<ReturnType<typeof app>["listen"]>) => `http://localhost:${(server.address() as { port: number }).port}`;
  // hosted: the stranger connects their own AI
  const of = () => (async () => ({ version: "0" })) as never;
  const hosted = app({ ...same, wallets: [] }, relayClient(backendUrl, agentToken), of).listen(0);
  const url = listening(hosted);
  const clientId = ((await (await fetch(`${url}/register`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ redirect_uris: [redirect], token_endpoint_auth_method: "none" }) })).json()) as any).client_id;
  const page = await (await fetch(`${url}/authorize?${new URLSearchParams({ client_id: clientId, redirect_uri: redirect, response_type: "code", code_challenge: challenge, code_challenge_method: "S256" })}`)).text();
  const message = unescape(/<pre id="message">([^<]*)<\/pre>/.exec(page)![1]);
  const back = await fetch(`${url}/consent`, form({ ticket: /name="ticket" value="([^"]+)"/.exec(page)![1], address: stranger.address, signature: sign(null, Buffer.from(message.replace("{address}", stranger.address)), stranger.key).toString("base64") }));
  const code = new URL(back.headers.get("location")!).searchParams.get("code")!;
  const grant = (data: Record<string, string>, to = url) => fetch(`${to}/token`, form({ client_id: clientId, ...data }));
  const tokens = (await (await grant({ grant_type: "authorization_code", code, code_verifier: verifier, redirect_uri: redirect })).json()) as any;
  hosted.close();

  const single = app(same, relayClient(backendUrl, agentToken)).listen(0);
  const res = await fetch(`${listening(single)}/mcp`, { method: "POST", headers: { authorization: `Bearer ${tokens.access_token}` }, body: "{}" });
  assert.equal(res.status, 401);
  assert.equal((await grant({ grant_type: "refresh_token", refresh_token: tokens.refresh_token }, listening(single))).status, 400);
  single.close();
});

test("a refresh token is good once", async () => {
  const clientId = ((await (await register([redirect])).json()) as any).client_id;
  const first = (await (await exchange(clientId, await codeFor(clientId))).json()) as any;
  const refresh = (token: string) => fetch(`${base}/token`, form({ client_id: clientId, grant_type: "refresh_token", refresh_token: token }));
  const second = (await (await refresh(first.refresh_token)).json()) as any;
  assert.ok(second.refresh_token && second.refresh_token !== first.refresh_token);
  assert.equal((await refresh(first.refresh_token)).status, 400);
  assert.equal((await refresh(second.refresh_token)).status, 200);
});
