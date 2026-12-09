import assert from "node:assert/strict";
import { generateKeyPairSync, sign } from "node:crypto";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { getAddressDecoder } from "@solana/kit";
import { canonical } from "../src/portal.ts";
import { relay } from "../src/server.ts";

const venue = JSON.parse(readFileSync(new URL("fixtures/venue.json", import.meta.url), "utf8"));
const site = "https://caltab.example";
const worker = "w".repeat(32);
const mcp = "m".repeat(32);
const proxy = "p".repeat(32);

function person() {
  const { publicKey, privateKey } = generateKeyPairSync("ed25519");
  const wallet = getAddressDecoder().decode(Buffer.from(publicKey.export({ format: "jwk" }).x!, "base64url"));
  return { wallet, sign: (text: string) => sign(null, Buffer.from(text), privateKey).toString("base64") };
}

function serve(options: object = {}) {
  const server = relay("o".repeat(32), async () => ({ markets: [{ symbol: "SOL", mark_price: 60 }] }), { testVenue: venue, site, workerToken: worker, mcpToken: mcp, proxySecret: proxy, ...options }).listen(0);
  const base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  const call = async (method: string, path: string, body?: unknown, headers: Record<string, string> = {}) => {
    const res = await fetch(base + path, { method, headers: { origin: site, ...headers }, body: body ? JSON.stringify(body) : undefined });
    return { status: res.status, body: (await res.json()) as any, set: res.headers.get("set-cookie") ?? "" };
  };
  // a signed-in person at the site, each from their own address
  let ip = 0;
  const join = async (address = `10.0.0.${++ip}`, who = person()) => {
    const from = { "x-caltab-proxy": proxy, "x-client-ip": address };
    const { body } = await call("POST", "/v1/auth/challenge", { wallet: who.wallet }, from);
    const done = await call("POST", "/v1/auth/verify", { ticket: body.ticket, signature: who.sign(body.message) }, from);
    const cookie = done.set.split(";")[0];
    const as = (method: string, path: string, body?: unknown) => call(method, path, body, { cookie });
    return { ...who, as, status: done.status, hosted: (method: string, path: string, body?: unknown, more = {}) => call(method, path, body, { authorization: `Bearer ${worker}`, "x-tenant": who.wallet, ...more }) };
  };
  return { server, base, call, join };
}

const order = (wallet: string, change: object = {}) => ({ wallet, mode: "sign", market: "SOL", side: "buy", units: 1, limitPrice: 60, notBefore: Date.now(), notAfter: Date.now() + 600_000, reduceOnly: false, ...change });
const SHEET = "1AbC".repeat(11);

test("a document has one spelling however it is pasted", () => {
  assert.equal(canonical("sheet", `https://docs.google.com/spreadsheets/d/${SHEET}/edit#gid=0`), SHEET);
  assert.equal(canonical("calendar", " ABC@group.calendar.google.com "), "abc@group.calendar.google.com");
  const id = "0123456789abcdef0123456789abcdef";
  for (const ref of [id, id.toUpperCase(), "01234567-89ab-cdef-0123-456789abcdef", `https://www.notion.so/My-Page-${id}?v=1`]) assert.equal(canonical("notion", ref), id, ref);
  for (const [kind, ref] of [["sheet", "short"], ["calendar", "no-at-sign"], ["notion", "xyz"], ["sheet", 5]] as const) assert.throws(() => canonical(kind, ref));
});

test("a connection is served only once proven, and only one account's claim on a document can be", async () => {
  const { server, call, join } = serve();
  const ann = await join();
  const eve = await join();
  const made = (await ann.as("POST", "/v1/connections", { kind: "sheet", ref: SHEET })).body;
  assert.match(made.code, /^[A-Z2-7]{8}$/);
  assert.equal(made.status, "pending");
  assert.equal((await ann.as("POST", "/v1/connections", { kind: "sheet", ref: SHEET })).status, 409);
  // an unproven claim by somebody else does not stop the real owner
  const squat = (await eve.as("POST", "/v1/connections", { kind: "sheet", ref: SHEET })).body;
  assert.equal((await ann.hosted("PUT", `/v1/connections/${made.id}`, { status: "active", owner: "a@x", lastTickAt: 1 })).body.status, "active");
  assert.equal((await eve.hosted("PUT", `/v1/connections/${squat.id}`, { status: "active" })).status, 409);
  assert.equal((await eve.hosted("PUT", `/v1/connections/${made.id}`, { status: "error" })).status, 404);
  assert.equal((await eve.as("DELETE", `/v1/connections/${made.id}`)).status, 404);

  const page = (await ann.as("POST", "/v1/connections", { kind: "notion", ref: "0".repeat(32), tokenBox: "c2VhbGVk" })).body;
  assert.equal("tokenBox" in page, false);
  assert.equal("tokenBox" in (await ann.as("GET", "/v1/connections")).body.connections[1], false);
  const fleet = await call("GET", "/v1/connections", undefined, { authorization: `Bearer ${worker}` });
  assert.deepEqual([fleet.body.connections.length, fleet.body.connections.find((c: any) => c.id === page.id).tokenBox], [3, "c2VhbGVk"]);
  assert.equal((await call("GET", "/v1/connections", undefined, { authorization: `Bearer ${mcp}` })).status, 400);
  for (let i = 0; i < 3; i++) await ann.as("POST", "/v1/connections", { kind: "calendar", ref: `c${i}@x.example` });
  assert.equal((await ann.as("POST", "/v1/connections", { kind: "calendar", ref: "c9@x.example" })).status, 429);
  server.close();
});

test("the log, the AI's limits, link rotation and AI sign-in revocation are each tenant's own", async () => {
  const { server, call, join } = serve();
  const ann = await join();
  const bob = await join();
  await ann.as("PUT", "/v1/rows/aaaaaaaaaaaa", order(ann.wallet));
  await ann.hosted("PUT", "/v1/rows/bbbbbbbbbbbb", order(ann.wallet, { limitPrice: 99 }));
  await ann.hosted("PUT", "/v1/rows/bbbbbbbbbbbb", order(ann.wallet, { limitPrice: 99 }));
  await ann.as("PUT", "/v1/policy", { perDayUsd: 1000 });
  const log = (await ann.as("GET", "/v1/events")).body.events;
  assert.deepEqual(log.map((e: any) => e.kind), ["policy", "refused", "saved"]);
  assert.deepEqual((await bob.as("GET", "/v1/events")).body.events, []);

  const bot = (version = "0") => call("PUT", `/v1/rows/${version.padStart(12, "c")}`, { market: "SOL", side: "buy", units: 1, limitPrice: 60, notBefore: Date.now(), notAfter: Date.now() + 600_000, reduceOnly: false }, { authorization: `Bearer ${mcp}`, "x-tenant": ann.wallet, "x-mcp-version": version });
  assert.equal((await ann.as("PUT", "/v1/agent", { maxNotionalUsd: 10 })).status, 200);
  assert.match((await bot()).body.error, /limit of 10 USD/);
  assert.equal((await ann.as("PUT", "/v1/agent", { draftsPerDay: 1000 })).status, 400);
  await ann.as("PUT", "/v1/agent", { maxNotionalUsd: 100 });
  assert.equal((await bot()).status, 200);
  await ann.as("POST", "/v1/links/rotate", { which: "mcp" });
  assert.equal((await bot()).status, 401);
  assert.equal((await call("GET", "/v1/mcp-version", undefined, { authorization: `Bearer ${mcp}`, "x-tenant": ann.wallet })).body.version, "1");

  const url = async () => (await ann.as("GET", "/v1/quick")).body.url;
  const before = await url();
  await ann.as("POST", "/v1/links/rotate", { which: "quick" });
  assert.notEqual(await url(), before);
  server.close();
});

test("deleting an account removes everything but what the chain still knows about", async () => {
  const { server, join } = serve();
  const ann = await join();
  const bob = await join();
  for (const [who, id] of [[ann, "aaaaaaaaaaaa"], [ann, "bbbbbbbbbbbb"], [bob, "aaaaaaaaaaaa"]] as const) await who.as("PUT", `/v1/rows/${id}`, order(who.wallet));
  await ann.as("PUT", "/v1/watches/aaaaaaaaaaaa", { market: "SOL", condition: "price_above", value: 1, cooldownMinutes: 15, paused: false });
  await ann.as("PUT", "/v1/policy", { perDayUsd: 1000 });
  await ann.as("POST", "/v1/connections", { kind: "sheet", ref: SHEET });
  await ann.as("POST", "/v1/tokens", { label: "Excel" });
  server.rows.save("bbbbbbbbbbbb", "pending", { status: "filled" }, undefined, ann.wallet);

  const done = await ann.as("DELETE", "/v1/me");
  assert.deepEqual([done.body.removed, done.body.kept.map((k: any) => k.id)], [1, ["bbbbbbbbbbbb"]]);
  assert.match(done.set, /Max-Age=0$/);
  assert.equal((await ann.as("GET", "/v1/me")).status, 401);
  const left = (await ann.hosted("GET", "/v1/watches")).body.watches.length + (await ann.hosted("GET", "/v1/rows")).body.rows.length;
  assert.equal(left, 1);
  assert.deepEqual((await ann.hosted("GET", "/v1/policy")).body.policy, {});
  assert.equal((await bob.as("GET", "/v1/rows")).body.rows.length, 1);
  server.close();
});

test("sign-in is limited by address, accounts by number, and a tenant by orders and watches", async () => {
  const { server, call, join } = serve({ tenantCap: 2 });
  const from = (ip: string, secret = proxy) => call("POST", "/v1/auth/challenge", { wallet: person().wallet }, { "x-caltab-proxy": secret, "x-client-ip": ip });
  for (let i = 0; i < 20; i++) assert.equal((await from("1.1.1.1")).status, 200);
  assert.equal((await from("1.1.1.1")).status, 429);
  assert.equal((await from("2.2.2.2")).status, 200);
  // without the proxy's secret the claimed address is ignored
  for (let i = 0; i < 20; i++) await from(`9.9.9.${i}`, "wrong");
  assert.equal((await from("3.3.3.3", "wrong")).status, 429);

  // from one address, three new accounts a day; accounts that hold nothing do not fill the relay
  for (const status of [200, 200, 200, 429]) assert.equal((await join("4.4.4.4")).status, status);
  const ann = await join();
  const bob = await join();
  for (const who of [ann, bob]) assert.equal((await who.as("POST", "/v1/tokens", { label: "x" })).status, 200);
  assert.equal((await join()).status, 503);
  // an account that exists signs in whatever the count
  assert.equal((await join("4.4.4.4", ann)).status, 200);
  assert.equal((await call("GET", "/v1/rows", undefined, { authorization: `Bearer ${worker}`, "x-tenant": person().wallet })).status, 403);
  let last = 200;
  for (let i = 0; i < 51; i++) last = (await ann.as("PUT", `/v1/rows/${String(i).padStart(12, "0")}`, order(ann.wallet))).status;
  assert.equal(last, 429);
  for (let i = 0; i < 21; i++) last = (await bob.as("PUT", `/v1/watches/${String(i).padStart(12, "0")}`, { market: "SOL", condition: "price_above", value: 1, cooldownMinutes: 15, paused: false })).status;
  assert.equal(last, 429);
  server.close();
});

test("a retired link stays retired after the account's data is deleted", async () => {
  const { server, base, join } = serve();
  const ann = await join();
  const links = async (who: typeof ann) => [(await who.as("GET", "/v1/quick")).body.url, (await who.as("GET", "/v1/ics")).body.url] as string[];
  const first = await links(ann);
  await ann.as("POST", "/v1/links/rotate", { which: "quick" });
  const second = await links(ann);
  await ann.as("DELETE", "/v1/me");
  const back = await join("5.5.5.5", ann);
  const now = await links(back);
  for (const old of [...first, ...second]) assert.equal(now.includes(old), false, old);
  const path = (url: string) => url.slice(url.indexOf("/", 8));
  assert.equal((await fetch(base + path(first[0]).replace("/quick?", "/quick/rows?"))).status, 404);
  assert.equal((await fetch(base + path(first[1]))).status, 404);
  assert.equal((await fetch(base + path(now[0]).replace("/quick?", "/quick/rows?"))).status, 200);
  server.close();
});

test("the hosted worker's requests do not use up the dashboard's", async () => {
  const { server, join } = serve();
  const ann = await join();
  for (let i = 0; i < 300; i++) await ann.hosted("GET", "/v1/watches");
  assert.equal((await ann.hosted("GET", "/v1/watches")).status, 429);
  assert.equal((await ann.as("GET", "/v1/watches")).status, 200);
  server.close();
});

test("settings are written by the person and read by the worker; the AI address and policy log read plainly", async () => {
  const { server, call, join } = serve({ mcpUrl: "https://mcp.example/mcp" });
  const ann = await join();
  assert.deepEqual((await ann.as("GET", "/v1/settings")).body, { positions: "testnet", shareModelValues: false });
  assert.equal((await ann.as("PUT", "/v1/settings", { positions: "mainnet", shareModelValues: true })).status, 200);
  assert.deepEqual((await ann.hosted("GET", "/v1/settings")).body, { positions: "mainnet", shareModelValues: true });
  assert.equal((await ann.hosted("PUT", "/v1/settings", { positions: "testnet", shareModelValues: false })).status >= 400, true);
  assert.equal((await call("GET", "/v1/settings", undefined, { authorization: `Bearer ${mcp}`, "x-tenant": ann.wallet })).status, 403);
  for (const bad of [{ positions: "devnet", shareModelValues: true }, { positions: "testnet" }, { positions: "testnet", shareModelValues: false, extra: 1 }])
    assert.equal((await ann.as("PUT", "/v1/settings", bad)).status, 400);
  assert.deepEqual((await ann.as("GET", "/v1/mcp")).body, { url: "https://mcp.example/mcp" });
  assert.equal((await ann.hosted("GET", "/v1/mcp")).status >= 400, true);

  await ann.as("PUT", "/v1/policy", { perDayUsd: 20000, markets: { SOL: { perDayUsd: 5000, perOrderUsd: 500 } } });
  await ann.as("PUT", "/v1/policy", {});
  assert.deepEqual((await ann.as("GET", "/v1/events")).body.events.map((e: any) => e.text), ["Limits removed", "Limits set: all markets 20,000 USD a day; SOL 500 USD an order, 5,000 USD a day"]);
  server.close();
});

test("each order says which surface made it, and one call gives the dashboard its first view", async () => {
  const candles = [{ time: 1000, markClose: 60 }, { time: 2000, markClose: 61 }];
  const asked: string[] = [];
  const get = async (path: string) => (asked.push(path), path.startsWith("/v1/candles/") ? candles : path.includes("stats") || path.includes("snapshot") ? { markets: [{ symbol: "SOL", mark_price: 60 }] } : []);
  const server = relay("o".repeat(32), get, { testVenue: venue, site, workerToken: worker, mcpToken: mcp, proxySecret: proxy }).listen(0);
  const base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  const call = async (method: string, path: string, body?: unknown, headers: Record<string, string> = {}) => {
    const res = await fetch(base + path, { method, headers: { origin: site, ...headers }, body: body ? JSON.stringify(body) : undefined });
    return { status: res.status, body: (await res.json()) as any, set: res.headers.get("set-cookie") ?? "" };
  };
  const who = person();
  const { body: challenge } = await call("POST", "/v1/auth/challenge", { wallet: who.wallet });
  const cookie = (await call("POST", "/v1/auth/verify", { ticket: challenge.ticket, signature: who.sign(challenge.message) })).set.split(";")[0];
  const me = (method: string, path: string, body?: unknown) => call(method, path, body, { cookie });
  const hosted = (method: string, path: string, body?: unknown) => call(method, path, body, { authorization: `Bearer ${worker}`, "x-tenant": who.wallet });

  const sheet = (await me("POST", "/v1/connections", { kind: "sheet", ref: SHEET })).body;
  await hosted("PUT", `/v1/connections/${sheet.id}`, { status: "active", lastTickAt: 5 });
  const token = (await me("POST", "/v1/tokens", { label: "Excel" })).body.token;
  assert.equal((await hosted("PUT", "/v1/rows/aaaaaaaaaaaa", order(who.wallet, { surface: "sheet", connection: sheet.id }))).status, 200);
  assert.equal((await hosted("PUT", "/v1/rows/bbbbbbbbbbbb", order(who.wallet, { surface: "notion", connection: "ffffffffffff" }))).status, 200);
  await call("PUT", "/v1/rows/cccccccccccc", order(who.wallet), { authorization: `Bearer ${token}` });
  await me("PUT", "/v1/rows/dddddddddddd", order(who.wallet, { mode: "tap" }));
  await me("PUT", "/v1/rows/aaaaaaaaaaaa", order(who.wallet, { units: 2 })); // edited at the dashboard: still the sheet's
  const { surface: _drop, mode: _mode, wallet: _wallet, ...terms } = order(who.wallet) as any;
  await call("PUT", "/v1/rows/eeeeeeeeeeee", terms, { authorization: `Bearer ${mcp}`, "x-tenant": who.wallet });
  assert.equal((await hosted("PUT", "/v1/rows/abababababab", order(who.wallet, { surface: "ai" }))).status, 400);

  const rows = (await me("GET", "/v1/rows")).body.rows;
  assert.deepEqual(rows.map((r: any) => [r.id[0], r.surface, r.connection === sheet.id]), [["a", "sheet", true], ["b", "notion", false], ["c", "excel", false], ["d", "quick", false], ["e", "ai", false]]);
  server.rows.save("bbbbbbbbbbbb", "pending", { status: "filled", fill: { price: 60, units: 1, fee: 0, signature: "s", time: 7 } }, undefined, who.wallet);

  const view = (await me("GET", "/v1/overview")).body;
  assert.deepEqual(view.rows.byStatus, { pending: 4, filled: 1 });
  assert.deepEqual(view.rows.bySurface, { sheet: 1, notion: 1, excel: 1, quick: 1, ai: 1 });
  assert.equal(view.next.length, 4);
  assert.equal(view.fills[0].id, "bbbbbbbbbbbb");
  assert.deepEqual([view.connections[0].status, view.connections[0].lastTickAt, view.watches.total, view.limits.today.markets.SOL > 0], ["active", 5, 0, true]);
  assert.equal((await hosted("GET", "/v1/overview")).status, 403);

  // positions for the signed-in wallet, from its own filled orders
  const state = (await me("GET", `/v1/state?network=testnet&wallet=${who.wallet}`)).body;
  assert.deepEqual(state.account.positions.map((p: any) => [p.market, p.size]), [["SOL", 1]]);
  // a session need not name itself; a token client still does
  assert.deepEqual((await me("GET", "/v1/state?network=testnet")).body.account, state.account);
  assert.equal((await hosted("GET", "/v1/state?network=testnet")).body.account, null);

  assert.deepEqual((await me("GET", "/v1/markets/history?market=SOL&span=24h")).body, { market: "SOL", span: "24h", points: [[1000, 60], [2000, 61]] });
  await me("GET", "/v1/markets/history?market=SOL&span=24h");
  assert.deepEqual(asked.filter((p) => p.startsWith("/v1/candles/")), ["/v1/candles/SOL?timeframe=5m&limit=288"]);
  assert.deepEqual((await me("GET", "/v1/markets/history?markets=SOL,BTC&span=2h")).body, { span: "2h", series: { SOL: [[1000, 60], [2000, 61]], BTC: [[1000, 60], [2000, 61]] } });
  for (const query of [`markets=${Array(11).fill("SOL").join()}`, "markets=SOL,btc", "markets=", "market=sol", "market=SOL&span=7d", ""]) assert.equal((await me("GET", `/v1/markets/history?${query}`)).status, 400, query);
  server.close();
});
