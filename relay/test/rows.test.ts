import { openDb } from "../src/db.ts";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { relay } from "../src/server.ts";
import { rowStore } from "../src/rows.ts";

const read = (p: string) => JSON.parse(readFileSync(new URL(p, import.meta.url), "utf8"));
const venue = read("fixtures/venue.json");
const schema = read("../schema/rows.schema.json");
const token = "t".repeat(32);
const get = async (path: string) => (path.includes("snapshot") ? venue : { markets: [{ symbol: "SOL", mark_price: 60 }] });

test("put, list and delete a row", async () => {
  const server = relay(token, get, { publicUrl: "https://relay.example" }).listen(0);
  const base = `http://127.0.0.1:${(server.address() as { port: number }).port}/v1/rows`;
  const call = async (method: string, path = "", body?: unknown) => {
    const res = await fetch(base + path, { method, headers: { authorization: `Bearer ${token}` }, body: body === undefined ? undefined : JSON.stringify(body) });
    return { status: res.status, body: (await res.json()) as any };
  };
  const start = Date.now() + 60_000;
  const row = { wallet: "FJ8kac6JtZHot1CVCj2JqqRy4DtJE1Usj16J5tqmoQdN", market: "SOL", side: "buy", units: 0.1, limitPrice: 60, notBefore: start, notAfter: start + 600_000, mode: "sign", reduceOnly: false };
  const id = "/0123456789ab";

  const put = await call("PUT", id, row);
  assert.equal(put.status, 200);
  assert.deepEqual(Object.keys(put.body), schema.$defs.rowState.required);
  assert.equal(put.body.status, "pending");
  assert.match(put.body.link, /^https:\/\/relay\.example\/r\/0123456789ab\?k=[\w-]{43}$/);
  assert.deepEqual((await call("PUT", id, row)).body, put.body);
  assert.equal((await call("GET")).body.rows.length, 1);

  for (const [change, why] of [[{ units: 2, maxUnits: 1 }, /cap/], [{ limitPrice: 70 }, /mark/], [{ notAfter: start + 1000 }, /300/], [{ market: "NOPE" }, /unknown market/], [{ wallet: "x" }, /wallet/], [{ units: "1" }, /number/], [{ mode: "now" }, /mode/], [{ secretKey: "x" }, /unknown field/]] as const) {
    const bad = await call("PUT", "/ffffffffffff", { ...row, ...change });
    assert.equal(bad.status, 400);
    assert.match(bad.body.error, why);
  }
  assert.equal((await call("PUT", "/not-an-id", row)).status, 405);
  assert.deepEqual((await call("DELETE", id)).body, { deleted: true });
  assert.equal((await call("DELETE", id)).status, 404);
  server.close();
});

test("testnet positions net the fills at average entry", () => {
  const rows = rowStore(":memory:", token, "", 100);
  const v = venue;
  const wallet = "FJ8kac6JtZHot1CVCj2JqqRy4DtJE1Usj16J5tqmoQdN";
  let n = 0;
  const fill = (side: "buy" | "sell", units: number, price: number) => {
    const id = String(++n).padStart(12, "0");
    rows.put(id, { wallet, market: "SOL", side, units, limitPrice: 60, notBefore: Date.now(), notAfter: Date.now() + 600_000, mode: "sign", reduceOnly: false }, v, () => 60);
    rows.save(id, "pending", { status: "filled", fill: { price, units, fee: 0, signature: id, time: n } });
    return rows.positions(wallet);
  };
  fill("buy", 1, 50);
  assert.deepEqual(fill("buy", 1, 70), [{ market: "SOL", size: 2, entry: 60 }]);
  assert.deepEqual(fill("sell", 0.5, 90), [{ market: "SOL", size: 1.5, entry: 60 }]);
  assert.deepEqual(fill("sell", 2.5, 40), [{ market: "SOL", size: -1, entry: 40 }]);
  assert.deepEqual(fill("buy", 1, 10), []);
});

test("row links survive a token change and die with the link secret", async () => {
  const link = async (token: string, linkSecret: string) => {
    const server = relay(token, get, { linkSecret }).listen(0);
    const start = Date.now() + 60_000;
    const res = await fetch(`http://127.0.0.1:${(server.address() as { port: number }).port}/v1/rows/0123456789ab`, { method: "PUT", headers: { authorization: `Bearer ${token}` }, body: JSON.stringify({ wallet: "FJ8kac6JtZHot1CVCj2JqqRy4DtJE1Usj16J5tqmoQdN", market: "SOL", side: "buy", units: 0.1, limitPrice: 60, notBefore: start, notAfter: start + 600_000, mode: "sign", reduceOnly: false }) });
    server.close();
    return ((await res.json()) as { link: string }).link;
  };
  const first = await link("a".repeat(32), "s".repeat(32));
  assert.equal(await link("b".repeat(32), "s".repeat(32)), first);
  assert.notEqual(await link("a".repeat(32), "z".repeat(32)), first);
});

test("a change made from a stale read is dropped", () => {
  const rows = rowStore(":memory:", token, "", 100);
  const start = Date.now() + 60_000;
  const body = { wallet: "FJ8kac6JtZHot1CVCj2JqqRy4DtJE1Usj16J5tqmoQdN", market: "SOL", side: "buy", units: 0.1, limitPrice: 60, notBefore: start, notAfter: start + 600_000, mode: "presigned", reduceOnly: false };
  rows.put("0123456789ab", body, venue, () => 60);
  const read = rows.get("0123456789ab")!;
  rows.put("0123456789ab", { ...body, units: 0.2 }, venue, () => 60); // edited while signed bytes were on their way
  assert.equal(rows.save("0123456789ab", "pending", { status: "signed" }, read.v), false);
  assert.equal(rows.get("0123456789ab")!.status, "pending");
  assert.equal(rows.save("0123456789ab", "pending", { status: "signed" }, rows.get("0123456789ab")!.v), true);
});

test("the watcher is given only the rows it still has to follow, found by the database", () => {
  const db = openDb(":memory:");
  const rows = rowStore(db, "s".repeat(32), "", 5);
  const put = (id: string, body: object) => db.prepare("INSERT INTO rows (id, body) VALUES (?, ?)").run(id, JSON.stringify({ id, notAfter: 0, ...body }));
  for (const [id, body] of Object.entries({
    a: { status: "signed", mode: "presigned" }, b: { status: "sent", mode: "tap" }, c: { status: "pending", mode: "sign" },
    d: { status: "missed", mode: "bonded", duty: { state: "open" } }, e: { status: "missed", mode: "bonded", duty: { state: "spent" } },
    f: { status: "pending", mode: "presigned" }, g: { status: "filled", mode: "sign" }, h: { status: "missed", mode: "bonded", duty: { state: "released" } }, i: { status: "missed", mode: "sign" },
  })) put(id, body);
  assert.deepEqual(rows.active().map((r) => r.id).sort(), ["a", "b", "c", "d", "e"]);
});
