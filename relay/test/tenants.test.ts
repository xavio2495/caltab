import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { openDb } from "../src/db.ts";
import { relay } from "../src/server.ts";

const venue = JSON.parse(readFileSync(new URL("fixtures/venue.json", import.meta.url), "utf8"));
const owner = "o".repeat(32);
const worker = "w".repeat(32);
const mcp = "m".repeat(32);
const A = "FJ8kac6JtZHot1CVCj2JqqRy4DtJE1Usj16J5tqmoQdN";
const B = "7vKCPeQsW515wsJ5hpAirJkSwuZmXi7n1u4jCmhcvtw6";
const get = async () => ({ markets: [{ symbol: "SOL", mark_price: 60 }] });

function serve(options: object = {}) {
  const server = relay(owner, get, { testVenue: venue, workerToken: worker, mcpToken: mcp, ...options }).listen(0);
  const base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  const call = async (token: string, tenant: string, method: string, path: string, body?: unknown) => {
    const res = await fetch(base + path, { method, headers: { authorization: `Bearer ${token}`, ...(tenant && { "x-tenant": tenant }) }, body: body ? JSON.stringify(body) : undefined });
    const text = await res.text();
    return { status: res.status, body: res.headers.get("content-type")?.includes("json") ? JSON.parse(text) : (text as any) };
  };
  return { server, base, call };
}

const order = (wallet: string, change: object = {}) => ({ wallet, mode: "sign", market: "SOL", side: "buy", units: 1, limitPrice: 60, notBefore: Date.now(), notAfter: Date.now() + 600_000, reduceOnly: false, ...change });
const watch = { market: "SOL", condition: "price_above", value: 1, cooldownMinutes: 15, paused: false };
const hedges = (driver: string) => ({ asOf: Date.now(), shareValues: false, drivers: [{ driver, market: "SOL", kind: "continuous", swing: 1, units: 1, avgFill: 60, status: "ok" }] });

test("one tenant can neither see nor change another's anything, on any route", async () => {
  const { server, call } = serve();
  const a = (method: string, path: string, body?: unknown) => call(worker, A, method, path, body);
  const b = (method: string, path: string, body?: unknown) => call(worker, B, method, path, body);
  const bot = (method: string, path: string, body?: unknown) => call(mcp, B, method, path, body);
  assert.equal((await a("PUT", "/v1/rows/aaaaaaaaaaaa", order(A))).status, 200);
  assert.equal((await a("PUT", "/v1/watches/aaaaaaaaaaaa", watch)).status, 200);
  assert.equal((await a("PUT", "/v1/hedges/sheet", hedges("a's driver"))).status, 200);
  assert.equal((await a("POST", "/v1/watches/aaaaaaaaaaaa/fired", { at: Date.now(), value: 2 })).status, 200);

  for (const who of [b, bot]) {
    assert.deepEqual((await who("GET", "/v1/rows")).body, { rows: [] });
    assert.deepEqual((await who("GET", "/v1/watches")).body, { watches: [] });
    assert.deepEqual((await who("GET", "/v1/watches/fired")).body, { fired: [] });
    assert.deepEqual((await who("GET", "/v1/hedges")).body, { hedges: [] });
    assert.deepEqual((await who("GET", "/v1/policy")).body.today.totalUsd, 0);
    assert.equal((await who("GET", "/v1/rows/aaaaaaaaaaaa/audit")).status, 404);
    assert.deepEqual((await who("GET", `/v1/state?network=testnet&wallet=${A}`)).body.account?.positions ?? [], []);
    for (const path of ["/v1/rows/aaaaaaaaaaaa", "/v1/watches/aaaaaaaaaaaa"]) assert.equal((await who("DELETE", path)).status >= 400, true, path);
  }
  assert.equal((await bot("PUT", "/v1/rows/aaaaaaaaaaaa", { market: "SOL" })).status >= 400, true);
  assert.equal((await b("POST", "/v1/watches/aaaaaaaaaaaa/fired", { at: Date.now(), value: 2 })).status, 404);
  assert.equal((await bot("PUT", "/v1/rows/bbbbbbbbbbbb", { hedge: { surface: "sheet", driver: "a's driver" } })).status, 404);
  assert.equal((await b("PUT", "/v1/rows/bbbbbbbbbbbb", order(A))).body.error, `this account takes orders for its own wallet ${B} only, not ${A}: change the wallet, or sign in as that one`);
  // the same ids are B's own: each keeps its row, and each link opens only its own
  const [mine] = (await a("GET", "/v1/rows")).body.rows;
  assert.equal((await b("PUT", "/v1/rows/aaaaaaaaaaaa", order(B, { units: 2 }))).status, 200);
  assert.equal((await b("PUT", "/v1/watches/aaaaaaaaaaaa", { ...watch, value: 9 })).status, 200);
  const [theirs] = (await b("GET", "/v1/rows")).body.rows;
  assert.notEqual(theirs.link, mine.link);
  const opened = (link: string) => server.rows.open("aaaaaaaaaaaa", new URL(link).searchParams.get("k")!);
  assert.deepEqual([opened(mine.link).wallet, opened(theirs.link).wallet], [A, B]);
  // a change through one link or tenant stays there
  assert.equal(server.rows.save("aaaaaaaaaaaa", "pending", { status: "cancelled" }, undefined, B), true);
  assert.deepEqual([opened(mine.link).status, opened(theirs.link).status], ["pending", "cancelled"]);
  assert.equal(server.rows.save("aaaaaaaaaaaa", "pending", { status: "cancelled" }), false);
  assert.equal((await b("DELETE", "/v1/rows/aaaaaaaaaaaa")).status, 200);
  assert.equal((await a("GET", "/v1/rows")).body.rows.length, 1);
  assert.equal((await a("GET", "/v1/watches")).body.watches[0].value, 1);
  server.close();
});

test("service tokens must name a tenant and stay inside their roles", async () => {
  const { server, call } = serve();
  assert.equal((await call(worker, "", "GET", "/v1/rows")).status, 400);
  assert.equal((await call(mcp, "not a wallet", "GET", "/v1/rows")).status, 400);
  assert.equal((await call("x".repeat(32), A, "GET", "/v1/rows")).status, 401);
  for (const [method, path] of [["PUT", "/v1/policy"], ["GET", "/v1/ics"], ["GET", "/v1/quick"]] as const) {
    assert.equal((await call(worker, A, method, path, method === "PUT" ? {} : undefined)).status, 403, path);
    assert.equal((await call(mcp, A, method, path, method === "PUT" ? {} : undefined)).status, 403, path);
  }
  assert.equal((await call(mcp, A, "PUT", "/v1/hedges/sheet", hedges("x"))).status, 403);
  // the owner's own token cannot be pointed at a tenant
  await call(worker, A, "PUT", "/v1/rows/aaaaaaaaaaaa", order(A));
  assert.deepEqual((await call(owner, A, "GET", "/v1/rows")).body, { rows: [] });
  assert.throws(() => relay(owner, get, { workerToken: owner }), /differ/);
  server.close();
});

test("each tenant's policy, calendar feed and quick-trade page are its own", async () => {
  const { server, base, call } = serve({ home: A });
  await call(owner, "", "PUT", "/v1/policy", { perDayUsd: 10 });
  // the owner's limit is not B's
  assert.equal((await call(worker, B, "PUT", "/v1/rows/bbbbbbbbbbbb", order(B))).status, 200);
  assert.match((await call(worker, A, "PUT", "/v1/rows/aaaaaaaaaaaa", order(A))).body.error, /policy/);
  assert.equal((await call(owner, "", "PUT", "/v1/rows/cccccccccccc", order(B))).status, 400);

  const feed = new URL((await call(owner, "", "GET", "/v1/ics")).body.url);
  assert.doesNotMatch(await (await fetch(base + feed.pathname)).text(), /bbbbbbbbbbbb/);
  assert.equal((await fetch(base + feed.pathname.replace("/v1/ics/", `/v1/ics/${B}/`))).status, 404);
  const quick = new URL((await call(owner, "", "GET", "/v1/quick")).body.url);
  assert.equal((await fetch(`${base}/quick/rows?t=${B}&k=${quick.searchParams.get("k")}`)).status, 404);
  server.close();
});

test("data from before tenants goes to the home tenant once, with a copy kept", () => {
  const dir = mkdtempSync(join(tmpdir(), "tenants-"));
  const file = join(dir, "rows.db");
  const old = new DatabaseSync(file);
  old.exec("CREATE TABLE rows (id TEXT PRIMARY KEY, body TEXT NOT NULL); CREATE TABLE hedges (surface TEXT PRIMARY KEY, body TEXT NOT NULL); CREATE TABLE policy (id INTEGER PRIMARY KEY, body TEXT NOT NULL)");
  old.exec("INSERT INTO rows VALUES ('aaaaaaaaaaaa', '{}'); INSERT INTO hedges VALUES ('sheet', '{}'); INSERT INTO policy VALUES (1, '{}')");
  old.close();
  const tenants = (db: DatabaseSync) => ["rows", "hedges", "policy"].map((t) => db.prepare(`SELECT tenant FROM ${t}`).all().map((r: any) => r.tenant).join());
  const first = openDb(file, A);
  assert.deepEqual(tenants(first), [A, A, A]);
  first.close();
  assert.equal(existsSync(`${file}.before-tenants`), true);
  // and a database from the first tenant layout, keyed by id alone, is rekeyed without loss
  const one = join(dir, "one.db");
  const before = new DatabaseSync(one);
  before.exec("CREATE TABLE rows (id TEXT PRIMARY KEY, body TEXT NOT NULL, tenant TEXT NOT NULL DEFAULT '')");
  before.prepare("INSERT INTO rows VALUES ('aaaaaaaaaaaa', '{}', ?)").run(B);
  before.close();
  const after = openDb(one);
  after.prepare("INSERT INTO rows (id, body, tenant) VALUES ('aaaaaaaaaaaa', '{}', ?)").run(A);
  assert.deepEqual(after.prepare("SELECT tenant FROM rows ORDER BY tenant").all().map((r: any) => r.tenant), [B, A].sort());
  assert.deepEqual(tenants(openDb(file, A)), [A, A, A]);
  rmSync(dir, { recursive: true });
});
