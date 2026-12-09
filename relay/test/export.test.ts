import assert from "node:assert/strict";
import { generateKeyPairSync, sign } from "node:crypto";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { getAddressDecoder } from "@solana/kit";
import { csv } from "../src/export.ts";
import { relay } from "../src/server.ts";

const venue = JSON.parse(readFileSync(new URL("fixtures/venue.json", import.meta.url), "utf8"));
const site = "https://caltab.example";
const owner = "o".repeat(32);
const mcp = "m".repeat(32);

function serve() {
  const get = async (path: string) => (path.includes("stats") ? { markets: [{ symbol: "SOL", mark_price: 62 }] } : []);
  const server = relay(owner, get, { testVenue: venue, site, mcpToken: mcp }).listen(0);
  const base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  const call = async (method: string, path: string, body?: unknown, headers: Record<string, string> = {}) => {
    const res = await fetch(base + path, { method, headers: { origin: site, ...headers }, body: body ? JSON.stringify(body) : undefined });
    const text = await res.text();
    return { status: res.status, type: res.headers.get("content-type")!, text, body: res.headers.get("content-type")?.includes("json") ? JSON.parse(text) : null, set: res.headers.get("set-cookie") ?? "" };
  };
  const join = async () => {
    const { publicKey, privateKey } = generateKeyPairSync("ed25519");
    const wallet = getAddressDecoder().decode(Buffer.from(publicKey.export({ format: "jwk" }).x!, "base64url"));
    const asked = (await call("POST", "/v1/auth/challenge", { wallet })).body;
    const cookie = (await call("POST", "/v1/auth/verify", { ticket: asked.ticket, signature: sign(null, Buffer.from(asked.message), privateKey).toString("base64") })).set.split(";")[0];
    return { wallet, as: (method: string, path: string, body?: unknown) => call(method, path, body, { cookie }) };
  };
  return { server, base, call, join };
}

const order = (wallet: string, change: object = {}) => ({ wallet, mode: "sign", market: "SOL", side: "buy", units: 2, limitPrice: 61, notBefore: Date.now(), notAfter: Date.now() + 600_000, reduceOnly: false, ...change });
const fill = (time: number, signature = "sig") => ({ price: 60, units: 2, fee: 0, signature, time });

test("a spreadsheet cannot be made to run anything from an export", () => {
  const out = csv(["a", "b", "time"], [{ a: "=HYPERLINK(1)", b: -1.5, time: 0 }, { a: '@x "y"', b: "+cmd", time: 1000 }, { a: "\tz", b: null, time: 0 }]);
  assert.deepEqual(out.split("\r\n"), [
    '"a","b","time"',
    '"\'=HYPERLINK(1)","-1.5","1970-01-01T00:00:00.000Z"',
    '"\'@x ""y""","\'+cmd","1970-01-01T00:00:01.000Z"',
    '"\'\tz","","1970-01-01T00:00:00.000Z"',
    "",
  ]);
});

test("export gives a tenant its own rows, fills and positions, without links; the AI gets none", async () => {
  const { server, call, join } = serve();
  const ann = await join();
  const bob = await join();
  await ann.as("PUT", "/v1/rows/aaaaaaaaaaaa", order(ann.wallet));
  server.rows.save("aaaaaaaaaaaa", "pending", { status: "filled", fill: fill(Date.now()) }, undefined, ann.wallet);
  const token = (await ann.as("POST", "/v1/tokens", { label: "BI" })).body.token;
  const get = (what: string, format = "json") => call("GET", `/v1/export?what=${what}&format=${format}`, undefined, { authorization: `Bearer ${token}` });
  assert.deepEqual(Object.keys((await get("rows")).body.rows[0]), ["id", "surface", "market", "side", "units", "limitPrice", "notBefore", "notAfter", "mode", "status", "reduceOnly"]);
  assert.equal((await get("fills")).body.fills[0].signature, "sig");
  assert.deepEqual((await get("positions")).body.positions, [{ market: "SOL", size: 2, entry: 60, mark: 62, unrealizedPnl: 4 }]);
  const sheet = await get("fills", "csv");
  assert.match(sheet.type, /^text\/csv/);
  assert.match(sheet.text, /^"id","market","side","units","price","fee","time","signature"\r\n"aaaaaaaaaaaa"/);
  for (const out of [sheet, await get("rows", "csv")]) assert.doesNotMatch(out.text, /\/r\/|k=/);
  assert.deepEqual((await bob.as("GET", "/v1/export?what=rows")).body, { rows: [] });
  assert.equal((await get("secrets")).status, 400);
  assert.equal((await call("GET", "/v1/export", undefined, { authorization: `Bearer ${mcp}`, "x-tenant": ann.wallet })).status, 403);
  server.close();
});

test("the fills feed is off until turned on, says only what traded, and its address can be retired", async () => {
  const { server, base, call, join } = serve();
  const ann = await join();
  for (const [id, age] of [["aaaaaaaaaaaa", 0], ["bbbbbbbbbbbb", 8 * 86_400_000]] as const) {
    await ann.as("PUT", `/v1/rows/${id}`, order(ann.wallet));
    server.rows.save(id, "pending", { status: "filled", fill: fill(Date.now() - age) }, undefined, ann.wallet);
  }
  await ann.as("PUT", "/v1/rows/cccccccccccc", order(ann.wallet));
  assert.deepEqual((await ann.as("GET", "/v1/feed")).body, { on: false, url: null });
  const path = (url: string) => new URL(url).pathname;
  const on = (await ann.as("PUT", "/v1/feed", { on: true })).body;
  const seen = (await call("GET", path(on.url))).body;
  assert.deepEqual(seen.fills.map((f: any) => f.id), ["aaaaaaaaaaaa"]);
  assert.deepEqual(Object.keys(seen.fills[0]), ["id", "market", "side", "units", "price", "time", "reduceOnly"]);
  assert.equal((await call("GET", path(on.url).replace(/.{6}\.json$/, "AAAAAA.json"))).status, 404);
  await ann.as("PUT", "/v1/feed", { on: false });
  assert.equal((await call("GET", path(on.url))).status, 404);
  const again = (await ann.as("PUT", "/v1/feed", { on: true })).body;
  assert.notEqual(again.url, on.url);
  await ann.as("POST", "/v1/links/rotate", { which: "feed" });
  assert.equal((await call("GET", path(again.url))).status, 404);
  const last = (await ann.as("GET", "/v1/feed")).body.url;
  await ann.as("DELETE", "/v1/me");
  assert.equal((await call("GET", path(last))).status, 404);

  // self-hosted, the owner token does the same for the one owner
  const mine = await call("PUT", "/v1/feed", { on: true }, { authorization: `Bearer ${owner}` });
  assert.match(mine.body.url, /\/v1\/feed\/self\//);
  assert.equal((await fetch(base + path(mine.body.url))).status, 200);
  server.close();
});

test("receipts list what traded or was bonded, newest first, each with its memo and transaction", async () => {
  const { server, join } = serve();
  const ann = await join();
  for (const id of ["aaaaaaaaaaaa", "bbbbbbbbbbbb", "cccccccccccc"]) await ann.as("PUT", `/v1/rows/${id}`, order(ann.wallet));
  server.rows.save("aaaaaaaaaaaa", "pending", { status: "filled", fill: { ...fill(1000), url: "https://explorer.example/tx/1" } }, undefined, ann.wallet);
  server.rows.save("bbbbbbbbbbbb", "pending", { status: "missed", duty: { account: ann.wallet, payout: "20000000", state: "claimed" } }, undefined, ann.wallet);
  const { receipts } = (await ann.as("GET", "/v1/receipts")).body;
  assert.deepEqual(receipts.map((r: any) => [r.id, r.memo]), [["bbbbbbbbbbbb", "caltab:bbbbbbbbbbbb"], ["aaaaaaaaaaaa", "caltab:aaaaaaaaaaaa"]]);
  assert.deepEqual(receipts[0].duty, { state: "claimed", payout: "20000000", claimable: false });
  assert.deepEqual([receipts[0].claimLink, receipts[1].tx], [null, "https://explorer.example/tx/1"]);
  server.close();
});

test("with a site, every address a person is handed is the site's, not the relay's", async () => {
  const server = relay(owner, async () => ({ markets: [{ symbol: "SOL", mark_price: 62 }] }), { testVenue: venue, site: `${site}/`, publicUrl: "https://relay.example" }).listen(0);
  const base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  const call = async (method: string, path: string, body?: unknown) => (await fetch(base + path, { method, headers: { authorization: `Bearer ${owner}` }, body: body ? JSON.stringify(body) : undefined })).json() as Promise<any>;
  const row = await call("PUT", "/v1/rows/aaaaaaaaaaaa", order("FJ8kac6JtZHot1CVCj2JqqRy4DtJE1Usj16J5tqmoQdN"));
  await call("PUT", "/v1/feed", { on: true });
  const handed = [row.link, (await call("GET", "/v1/ics")).url, (await call("GET", "/v1/quick")).url, (await call("GET", "/v1/feed")).url];
  for (const url of handed) assert.ok(url.startsWith(`${site}/`) && !url.slice(8).includes("//"), url);
  server.close();
});
