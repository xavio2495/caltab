import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { relay } from "../src/server.ts";

const venue = JSON.parse(readFileSync(new URL("fixtures/venue.json", import.meta.url), "utf8"));
const get = async (path: string) => (path.includes("snapshot") ? venue : { markets: [{ symbol: "SOL", mark_price: 60 }, { symbol: "GOLD", mark_price: 3000 }] });
const owner = "o".repeat(32);
const agentToken = "a".repeat(32);
const wallet = "FJ8kac6JtZHot1CVCj2JqqRy4DtJE1Usj16J5tqmoQdN";
const order = (change: object = {}) => ({ market: "SOL", side: "buy", units: 1, limitPrice: 60, notBefore: Date.now() + 60_000, notAfter: Date.now() + 900_000, reduceOnly: false, ...change });

function serve(limits: object = {}) {
  const server = relay(owner, get, { agent: { token: agentToken, wallet, maxNotionalUsd: 200, draftsPerDay: 3, markets: ["SOL"], ...limits } }).listen(0);
  const base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  const call = (token: string) => async (method: string, path: string, body?: unknown) => {
    const res = await fetch(base + path, { method, headers: { authorization: `Bearer ${token}` }, body: body ? JSON.stringify(body) : undefined });
    return { status: res.status, body: (await res.json()) as any };
  };
  return { server, agent: call(agentToken), user: call(owner) };
}

test("an agent drafts only new sign-at-time rows for its one wallet, inside its limits", async () => {
  const { server, agent, user } = serve();
  const made = await agent("PUT", "/v1/rows/000000000001", order());
  assert.equal(made.status, 200);
  assert.deepEqual([made.body.status, made.body.source, made.body.wallet, made.body.units], ["pending", "agent", wallet, 1]);
  assert.equal(server.rows.get("000000000001")!.mode, "sign");
  for (const [change, status, why] of [
    [{ wallet: "11111111111111111111111111111112" }, 400, /may not set wallet/],
    [{ mode: "presigned" }, 400, /may not set mode/],
    [{ maxUnits: 99 }, 400, /may not set maxUnits/],
    [{ market: "GOLD", units: 0.01, limitPrice: 3000 }, 403, /may not trade GOLD/],
    [{ units: 4 }, 403, /over the agent limit/],
    [{ units: "1" }, 400, /number/],
    [{ limitPrice: 90 }, 400, /from the mark/],
  ] as const) {
    const refused = await agent("PUT", "/v1/rows/000000000002", order(change));
    assert.equal(refused.status, status, JSON.stringify(change));
    assert.match(refused.body.error, why);
  }
  assert.equal((await agent("PUT", "/v1/rows/000000000001", order())).status, 409);
  // the daily allowance does not come back when a draft is removed
  assert.equal((await agent("PUT", "/v1/rows/000000000002", order())).status, 200);
  assert.deepEqual((await agent("DELETE", "/v1/rows/000000000002")).body, { deleted: true });
  assert.equal((await agent("PUT", "/v1/rows/000000000003", order())).status, 200);
  assert.equal((await agent("PUT", "/v1/rows/000000000004", order())).status, 429);

  // the owner's rows are out of reach, and an owner's edit keeps the row marked as a draft
  await user("PUT", "/v1/rows/0000000000aa", { ...order(), wallet, mode: "sign" });
  assert.equal((await agent("DELETE", "/v1/rows/0000000000aa")).status, 403);
  assert.equal((await user("PUT", "/v1/rows/000000000001", { ...order({ units: 0.5 }), wallet, mode: "sign" })).body.source, "agent");
  server.close();
});

test("the agent token reaches nothing else", async () => {
  const { server, agent, user } = serve();
  for (const [method, path] of [["GET", "/v1/ics"], ["POST", "/v1/watches/000000000001/fired"], ["POST", "/v1/rows/000000000001"], ["PUT", "/v1/state"], ["GET", "/v1/anything"]])
    assert.equal((await agent(method, path, method === "GET" ? undefined : {})).status, 403, `${method} ${path}`);
  assert.equal((await agent("GET", "/v1/rows")).status, 200);
  assert.equal((await user("GET", "/v1/ics")).status, 200);
  server.close();
  assert.throws(() => relay(owner, get, { agent: { token: owner, wallet } }), /differ/);
  assert.throws(() => relay(owner, get, { agent: { token: agentToken, wallet: "" } }));
});

test("watches: who may change them, the cooldown, and drafts that stay inside the limits", async () => {
  const { server, agent, user } = serve();
  const watch = (change: object = {}) => ({ market: "SOL", condition: "price_below", value: 55, cooldownMinutes: 60, paused: false, ...change });
  const draft = { kind: "draft", order: { side: "buy", units: 1, limitPrice: 60, windowMinutes: 5, reduceOnly: false } };
  assert.equal((await user("PUT", "/v1/watches/00000000000a", watch())).body.source, "sheet");
  assert.equal((await agent("PUT", "/v1/watches/00000000000b", watch({ action: draft }))).body.source, "mcp");
  assert.equal((await agent("PUT", "/v1/watches/00000000000a", watch({ paused: true }))).status, 403);
  assert.equal((await agent("DELETE", "/v1/watches/00000000000a")).status, 403);
  for (const change of [{ condition: "x" }, { value: "55" }, { cooldownMinutes: 0 }, { condition: "liq_below" }, { action: { kind: "agent", brief: "go" } }, { action: { kind: "draft", order: { ...draft.order, windowMinutes: 1 } } }, { extra: 1 }])
    assert.equal((await user("PUT", "/v1/watches/00000000000c", watch(change))).status, 400, JSON.stringify(change));

  const fire = (id: string) => user("POST", `/v1/watches/${id}/fired`, { at: Date.now(), value: 54 });
  const fired = await fire("00000000000b");
  assert.equal(fired.status, 200);
  const row = server.rows.get(fired.body.rowId)!;
  assert.deepEqual([row.source, row.wallet, row.mode, row.status], ["agent", wallet, "sign", "pending"]);
  assert.equal((await fire("00000000000b")).status, 409);
  assert.equal((await fire("00000000000a")).body.rowId, null);
  assert.equal((await user("GET", "/v1/watches/fired?since=0")).body.fired.length, 2);

  // an agent's watch cannot draft past the agent's limit
  await agent("PUT", "/v1/watches/00000000000d", watch({ action: { ...draft, order: { ...draft.order, units: 50 } } }));
  const over = await fire("00000000000d");
  assert.equal(over.body.rowId, null);
  assert.match(over.body.draftError, /over the agent limit/);
  server.close();
});

test("the agent sees links and may delete only for what it drafted and the owner left alone", async () => {
  const { server, agent, user } = serve({ draftsPerDay: 10 });
  const put = (id: string, change: object = {}) => user("PUT", `/v1/rows/${id}`, { ...order(change), wallet, mode: "sign" });
  const rowsFor = async (who: typeof agent) => Object.fromEntries(((await who("GET", "/v1/rows")).body.rows as any[]).map((r) => [r.id, r]));
  const terms = order();
  await agent("PUT", "/v1/rows/000000000001", terms);
  await put("0000000000aa"); // the owner's own row
  await user("PUT", "/v1/watches/00000000000a", { market: "SOL", condition: "price_below", value: 55, wallet, cooldownMinutes: 1, paused: false, action: { kind: "draft", order: { side: "buy", units: 1, limitPrice: 60, windowMinutes: 10, reduceOnly: false } } });
  const sheetDraft = (await user("POST", "/v1/watches/00000000000a/fired", { at: Date.now(), value: 54 })).body.rowId;

  let seen = await rowsFor(agent);
  assert.ok(seen["000000000001"].link);
  assert.equal(seen["0000000000aa"].link, undefined);
  assert.equal(seen[sheetDraft].link, undefined);
  assert.equal(seen[sheetDraft].source, "agent"); // the worker still imports it
  assert.ok((await rowsFor(user))["0000000000aa"].link);
  assert.equal((await agent("DELETE", `/v1/rows/${sheetDraft}`)).status, 403);

  // the worker putting the same terms back changes nothing; different terms make it the owner's
  const same = (await rowsFor(user))["000000000001"];
  await user("PUT", "/v1/rows/000000000001", { market: same.market, side: same.side, units: same.units, limitPrice: same.limitPrice, notBefore: same.notBefore, notAfter: same.notAfter, reduceOnly: same.reduceOnly, wallet, mode: "sign" });
  assert.ok((await rowsFor(agent))["000000000001"].link);
  await put("000000000001", { units: 0.5 });
  seen = await rowsFor(agent);
  assert.equal(seen["000000000001"].link, undefined);
  assert.equal((await agent("DELETE", "/v1/rows/000000000001")).status, 403);
  server.close();
});

test("an empty market list allows all, and an agent's windows and watches are bounded", async () => {
  const { server, agent, user } = serve({ markets: [""], maxNotionalUsd: 100_000 });
  assert.equal((await agent("PUT", "/v1/rows/000000000001", order({ market: "GOLD", units: 0.01, limitPrice: 3000 }))).status, 200);
  const start = Date.now() + 60_000;
  const long = await agent("PUT", "/v1/rows/000000000002", order({ notBefore: start, notAfter: start + 8 * 86_400_000 }));
  assert.equal(long.status, 403);
  assert.match(long.body.error, /7 days/);
  const watch = (cooldownMinutes: number) => ({ market: "SOL", condition: "price_below", value: 55, cooldownMinutes, paused: false });
  assert.equal((await agent("PUT", "/v1/watches/000000000100", watch(14))).status, 400);
  for (let i = 0; i < 20; i++) assert.equal((await agent("PUT", `/v1/watches/0000000002${String(i).padStart(2, "0")}`, watch(15))).status, 200);
  assert.equal((await agent("PUT", "/v1/watches/000000000300", watch(15))).status, 429);
  assert.equal((await agent("PUT", "/v1/watches/000000000200", watch(30))).status, 200); // changing one is fine
  assert.equal((await user("PUT", "/v1/watches/000000000400", watch(1))).status, 200);
  server.close();
});

test("the owner reads every row's terms; the agent sees what it saw before", async () => {
  const { server, agent, user } = serve();
  const mine = order({ units: 0.5, reduceOnly: true });
  await user("PUT", "/v1/rows/0000000000aa", { ...mine, wallet, mode: "presigned" });
  await agent("PUT", "/v1/rows/000000000001", order());
  const list = async (who: typeof agent) => Object.fromEntries(((await who("GET", "/v1/rows")).body.rows as any[]).map((r) => [r.id, r]));
  const owned = (await list(user))["0000000000aa"];
  assert.deepEqual(
    [owned.wallet, owned.market, owned.side, owned.units, owned.limitPrice, owned.reduceOnly, owned.mode, owned.source],
    [wallet, "SOL", "buy", 0.5, 60, true, "presigned", undefined],
  );
  assert.deepEqual([owned.notBefore, owned.notAfter], [Math.ceil(mine.notBefore / 1000) * 1000, Math.floor(mine.notAfter / 1000) * 1000]);
  assert.equal((await list(user))["000000000001"].mode, "sign");
  const seen = await list(agent);
  assert.deepEqual(Object.keys(seen["0000000000aa"]).sort(), ["fill", "id", "status"]);
  assert.equal(seen["000000000001"].mode, undefined);
  assert.equal(seen["000000000001"].units, 1);
  server.close();
});

const result = (change: object = {}) => ({ driver: "SOL treasury", market: "SOL", kind: "continuous", swing: -100, units: -2.0004, notional: 120, avgFill: 59.999, residual: 0, status: "ok", value: 7, target: { name: "Model!B2", value: 900 }, ...change });
const upload = (drivers: object[], change: object = {}) => ({ asOf: Date.now(), shareValues: false, drivers, ...change });

test("hedge results: only the owner publishes them, and model values are kept only if shared", async () => {
  const { server, agent, user } = serve();
  assert.equal((await agent("PUT", "/v1/hedges/sheet", upload([result()]))).status, 403);
  assert.equal((await user("PUT", "/v1/hedges/sheet", upload([result()]))).body.stored, 1);
  for (const who of [agent, user]) {
    const [set] = (await who("GET", "/v1/hedges")).body.hedges;
    assert.deepEqual([set.surface, set.drivers[0].units, "value" in set.drivers[0], "target" in set.drivers[0]], ["sheet", -2.0004, false, false]);
  }
  await user("PUT", "/v1/hedges/sheet", upload([result()], { shareValues: true }));
  assert.deepEqual((await agent("GET", "/v1/hedges")).body.hedges[0].drivers[0].target, { name: "Model!B2", value: 900 });
  for (const body of [upload([result({ extra: 1 })]), upload([result({ units: "2" })]), upload([result({ kind: "other" })]), upload([result()], { shareValues: "yes" }), upload(Array(251).fill(result())), upload([result()], { asOf: Date.now() + 3_600_000 })])
    assert.equal((await user("PUT", "/v1/hedges/sheet", body)).status, 400);
  assert.equal((await user("PUT", "/v1/hedges/slack", upload([]))).status, 404);
  server.close();
});

test("a hedge is drafted only when it is current, tradable and not already waiting", async () => {
  const { server, agent, user } = serve({ draftsPerDay: 10, maxNotionalUsd: 500 });
  let n = 0;
  const draft = (driver: string, change: object = {}) => agent("PUT", `/v1/rows/${String(++n).padStart(12, "0")}`, { hedge: { surface: "sheet", driver }, ...change });
  const publish = (drivers: object[], change: object = {}) => user("PUT", "/v1/hedges/sheet", upload(drivers, change));

  await publish([result()], { asOf: Date.now() - 11 * 60_000 });
  assert.match((await draft("SOL treasury")).body.error, /older than 10 minutes/);
  await publish([result({ driver: "stale", status: "stale: model changed" }), result({ driver: "binary", kind: "binary", market: "0.38" }), result({ driver: "zero", units: 0 }), result({ driver: "gold", market: "NOPE" }), result({ driver: "big", units: -100 })]);
  for (const [driver, why] of [["stale", /stale: model changed/], ["binary", /binary/], ["zero", /nothing to trade/], ["gold", /not a listed market/], ["big", /over the agent limit/], ["missing", /no hedge result/]] as const)
    assert.match((await draft(driver)).body.error, why, driver);

  await publish([result()]);
  const made = await draft("  sol   TREASURY ");
  assert.equal(made.status, 200, made.body.error);
  // sell, floored to the lot, limit 1% under the average fill, on the tick
  assert.deepEqual([made.body.side, made.body.units, made.body.limitPrice, made.body.source], ["sell", 2, 59.39, "agent"]);
  assert.equal(server.rows.get(made.body.id)!.mode, "sign");
  assert.match((await draft("SOL treasury")).body.error, /already waiting/);
  assert.deepEqual((await agent("DELETE", `/v1/rows/${made.body.id}`)).body, { deleted: true });
  const again = await draft("SOL treasury", { slippagePct: 0, windowMinutes: 5 });
  assert.equal(again.body.limitPrice, 59.99);
  assert.equal(again.body.notAfter - again.body.notBefore >= 300_000, true);
  for (const change of [{ slippagePct: 3 }, { windowMinutes: 4 }, { wallet }, { units: 9 }])
    assert.equal((await draft("SOL treasury", change)).status, 400, JSON.stringify(change));
  server.close();
});

test("one exposure is hedged once, whichever surface reports it, until its swing really changes", async () => {
  const { server, agent, user } = serve({ draftsPerDay: 20 });
  let n = 0;
  const draft = (surface: string) => agent("PUT", `/v1/rows/${String(++n).padStart(12, "0")}`, { hedge: { surface, driver: "SOL treasury" } });
  const publish = (surface: string, swing: number) => user("PUT", `/v1/hedges/${surface}`, upload([result({ swing })]));
  await publish("sheet", -100);
  await publish("notion", -100);
  const first = await draft("sheet");
  assert.equal(first.status, 200, first.body.error);
  assert.match((await draft("notion")).body.error, /already waiting/);

  const fill = { price: 59, units: 2, fee: 0, signature: "s", time: Date.now() };
  server.rows.save(first.body.id, "pending", { status: "filled", fill });
  for (const [surface, swing] of [["sheet", -100], ["notion", -100], ["sheet", -100.9], ["sheet", -99.1]] as const) {
    await publish(surface, swing);
    assert.match((await draft(surface)).body.error, /already hedged at this swing/, `${surface} ${swing}`);
  }
  await publish("sheet", -102);
  const next = await draft("sheet");
  assert.equal(next.status, 200, next.body.error);

  // one that ran on chain counts as well, and cannot be removed
  server.rows.ran(next.body.id, null, wallet);
  server.rows.save(next.body.id, "pending", { status: "missed" });
  assert.match((await draft("sheet")).body.error, /already hedged/);
  assert.equal((await user("DELETE", `/v1/rows/${next.body.id}`)).status, 409);
  assert.equal((await user("DELETE", `/v1/rows/${first.body.id}`)).status, 409);
  server.close();
});

test("the treasury policy holds for every source and names the rule and what is left", async () => {
  const { server, agent, user } = serve({ draftsPerDay: 50, maxNotionalUsd: 100_000 });
  // noon tomorrow, so no run of this test straddles a UTC day
  const noon = (Math.floor(Date.now() / 86_400_000) + 1.5) * 86_400_000;
  const row = (id: string, who: typeof user, change: object = {}) => {
    const start = noon;
    const body = { market: "SOL", side: "buy", units: 2, limitPrice: 60, notBefore: start, notAfter: start + 600_000, reduceOnly: false };
    return who("PUT", `/v1/rows/${id.padStart(12, "0")}`, { ...body, ...(who === user && { wallet, mode: "sign" }), ...change });
  };
  const policy = { perDayUsd: 500, markets: { SOL: { perOrderUsd: 200, perDayUsd: 300 } } };
  assert.equal((await agent("PUT", "/v1/policy", policy)).status, 403);
  for (const bad of [{ perDay: 1 }, { perDayUsd: -1 }, { markets: { sol: {} } }, { markets: { SOL: { perOrderUsd: "5" } } }, []])
    assert.equal((await user("PUT", "/v1/policy", bad)).status, 400, JSON.stringify(bad));
  assert.equal((await user("PUT", "/v1/policy", policy)).status, 200);

  assert.equal((await row("1", user, { units: 4 })).body.error, "policy: SOL per order limit is 200 USD; this order is 240 USD");
  assert.equal((await row("1", user)).status, 200);
  assert.equal((await row("2", agent)).status, 200);
  assert.match((await row("3", agent)).body.error, /^policy: SOL per day limit is 300 USD on \d{4}-\d\d-\d\d UTC, 60 USD left; this order is 120 USD$/);
  // reducing is never limited or counted; a row saved again does not count itself
  assert.equal((await row("4", user, { reduceOnly: true, units: 50, side: "sell" })).status, 200);
  assert.equal((await row("1", user, { limitPrice: 60.5 })).status, 200);
  // another day has its own allowance
  const later = noon + 86_400_000;
  assert.equal((await row("5", user, { notBefore: later, notAfter: later + 600_000 })).status, 200);
  const seen = (await agent("GET", "/v1/policy")).body;
  assert.deepEqual(seen.policy, policy);
  assert.equal(seen.today.totalUsd, 0); // all of these open on later days

  // lowering a limit keeps what is saved, including when the surface sends it again
  await user("PUT", "/v1/policy", { markets: { SOL: { perOrderUsd: 0 } } });
  assert.equal((await row("1", user, { limitPrice: 60.5, notBefore: server.rows.get("000000000001")!.notBefore * 1000, notAfter: server.rows.get("000000000001")!.notAfter * 1000 })).status, 200);
  assert.match((await row("1", user, { limitPrice: 60 })).body.error, /per order limit is 0 USD/);

  // a cancelled or removed row gives its share back
  await user("PUT", "/v1/policy", policy);
  assert.equal((await user("DELETE", "/v1/rows/000000000002")).status, 200);
  assert.equal((await row("6", agent)).status, 200);
  server.close();
});

test("a quick-trade button counts against the day it is tapped, not when it is set up", async () => {
  const { server, user } = serve();
  await user("PUT", "/v1/policy", { markets: { SOL: { perDayUsd: 150 } } });
  const start = Date.now() - 1000;
  const body = { wallet, mode: "tap", market: "SOL", side: "buy", units: 2, limitPrice: 60, notBefore: start, notAfter: start + 600_000, reduceOnly: false };
  for (const id of ["00000000000a", "00000000000b"]) assert.equal((await user("PUT", `/v1/rows/${id}`, body)).status, 200);
  assert.equal((await user("GET", "/v1/policy")).body.today.totalUsd, 0);

  const now = Math.floor(Date.now() / 1000);
  assert.equal(server.rows.overPolicy(server.rows.get("00000000000a")!, now), null);
  server.rows.save("00000000000a", "pending", { status: "sent", tappedAt: now });
  assert.equal((await user("GET", "/v1/policy")).body.today.totalUsd, 120);
  assert.match(server.rows.overPolicy(server.rows.get("00000000000b")!, now)!, /30 USD left/);
  server.close();
});

test("a window opened in the past counts on the day the row is saved", async () => {
  const { server, agent, user } = serve({ draftsPerDay: 10 });
  await user("PUT", "/v1/policy", { perDayUsd: 150 });
  const now = Date.now();
  const body = (daysAgo: number) => ({ market: "SOL", side: "buy", units: 2, limitPrice: 60, notBefore: now - daysAgo * 86_400_000, notAfter: now + 600_000, reduceOnly: false });
  assert.equal((await agent("PUT", "/v1/rows/000000000001", body(0))).status, 200);
  for (const days of [1, 2, 3]) assert.match((await agent("PUT", `/v1/rows/00000000001${days}`, body(days))).body.error, /30 USD left/);
  assert.match((await user("PUT", "/v1/rows/000000000002", { ...body(5), wallet, mode: "sign" })).body.error, /30 USD left/);
  assert.equal((await user("GET", "/v1/policy")).body.today.totalUsd, 120);
  server.close();
});

test("firings older than a week are dropped as new ones arrive", async () => {
  const { server, user } = serve();
  await user("PUT", "/v1/watches/0000000000f0", { market: "SOL", condition: "price_above", value: 1, cooldownMinutes: 1, paused: false });
  server.rows.db.prepare("INSERT INTO fired (watch, at, value, row, tenant) VALUES ('old', ?, 1, NULL, '')").run(Date.now() - 8 * 86_400_000);
  server.rows.db.prepare("INSERT INTO fired (watch, at, value, row, tenant) VALUES ('recent', ?, 1, NULL, '')").run(Date.now() - 6 * 86_400_000);
  assert.equal((await user("POST", "/v1/watches/0000000000f0/fired", { at: Date.now(), value: 2 })).status, 200);
  assert.deepEqual((await user("GET", "/v1/watches/fired")).body.fired.map((f: any) => f.watchId), ["recent", "0000000000f0"]);
  server.close();
});
