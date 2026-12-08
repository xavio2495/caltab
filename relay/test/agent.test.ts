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
