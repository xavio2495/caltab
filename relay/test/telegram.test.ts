import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { relay } from "../src/server.ts";

const venue = JSON.parse(readFileSync(new URL("fixtures/venue.json", import.meta.url), "utf8"));
const owner = "o".repeat(32);
const wallet = "FJ8kac6JtZHot1CVCj2JqqRy4DtJE1Usj16J5tqmoQdN";
const BOT = "123456:secret-bot-token";

function serve(token = BOT) {
  const chat = { updates: [] as any[], sent: [] as any[], status: 200, down: false };
  const request = (async (url: string, init: any) => {
    assert.ok(url.startsWith(`https://api.telegram.org/bot${BOT}/`));
    if (chat.down) throw new Error(`connect failed ${url}`);
    const body = JSON.parse(init.body);
    if (url.endsWith("/getUpdates")) return Response.json({ ok: true, result: chat.updates.splice(0).filter((u) => u.update_id >= body.offset) });
    chat.sent.push(body);
    return Response.json({ ok: chat.status === 200 }, { status: chat.status });
  }) as typeof fetch;
  const server = relay(owner, async () => ({ markets: [{ symbol: "SOL", mark_price: 60 }] }), { testVenue: venue, bot: { token, name: "caltab_test_bot", request } }).listen(0);
  const base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  const call = async (method: string, path: string, body?: unknown) => {
    const res = await fetch(base + path, { method, headers: { authorization: `Bearer ${owner}` }, body: body ? JSON.stringify(body) : undefined });
    return { status: res.status, body: (await res.json()) as any };
  };
  let n = 0;
  const message = (text: string, type = "private", id = 42) => chat.updates.push({ update_id: ++n, message: { text, chat: { id, type } } });
  return { server, call, chat, message };
}

const order = (change: object = {}) => ({ wallet, mode: "sign", market: "SOL", side: "buy", units: 1, limitPrice: 60, notBefore: Date.now() - 1000, notAfter: Date.now() + 600_000, reduceOnly: false, ...change });

test("without a bot token nothing is offered or sent", async () => {
  const t = serve("");
  assert.deepEqual((await t.call("GET", "/v1/telegram")).body, { available: false, linked: false, bot: null });
  assert.equal((await t.call("POST", "/v1/telegram/code")).status, 409);
  await t.server.telegram.notify();
  assert.deepEqual(t.chat.sent, []);
  t.server.close();
});

test("a chat is linked only by its own one-time code, in private, and told each thing once", async () => {
  const t = serve();
  await t.call("PUT", "/v1/rows/aaaaaaaaaaaa", order({ notBefore: Date.now() + 3_600_000, notAfter: Date.now() + 4_000_000 }));
  // one that filled before anyone linked
  await t.call("PUT", "/v1/rows/dddddddddddd", order());
  t.server.rows.save("dddddddddddd", "pending", { status: "filled", fill: { price: 60, units: 1, fee: 0, signature: "s", time: 1 } });
  const { code, url } = (await t.call("POST", "/v1/telegram/code")).body;
  assert.equal(url, `https://t.me/caltab_test_bot?start=${code}`);
  t.message("/start wrongwrong12");
  t.message(`/start ${code}`, "group");
  await t.server.telegram.receive(0);
  assert.equal((await t.call("GET", "/v1/telegram")).body.linked, false);
  t.message(`/start ${code}`);
  await t.server.telegram.receive(0);
  assert.equal((await t.call("GET", "/v1/telegram")).body.linked, true);
  t.message(`/start ${code}`, "private", 99); // used up
  await t.server.telegram.receive(0);
  t.chat.sent.length = 0;

  // what happened before linking is not sent
  await t.server.telegram.notify();
  assert.deepEqual(t.chat.sent, []);
  await t.call("PUT", "/v1/rows/bbbbbbbbbbbb", order());
  await t.server.telegram.notify();
  await t.server.telegram.notify();
  assert.equal(t.chat.sent.length, 1);
  assert.match(t.chat.sent[0].text, /^Ready to sign: buy 1 SOL at 60 or better\nhttp.*\/r\/bbbbbbbbbbbb\?k=/);
  assert.deepEqual([t.chat.sent[0].chat_id, t.chat.sent[0].link_preview_options], [42, { is_disabled: true }]);
  assert.doesNotMatch(JSON.stringify(t.chat.sent), /quick/);

  t.server.rows.save("bbbbbbbbbbbb", "pending", { status: "filled", fill: { price: 60, units: 1, fee: 0, signature: "s", time: 1 } });
  await t.call("PUT", "/v1/watches/cccccccccccc", { market: "SOL", condition: "price_above", value: 50, cooldownMinutes: 15, paused: false });
  await new Promise((r) => setTimeout(r, 5));
  await t.call("POST", "/v1/watches/cccccccccccc/fired", { at: Date.now(), value: 60 });
  t.chat.sent.length = 0;
  await t.server.telegram.notify();
  await t.server.telegram.notify();
  assert.deepEqual(t.chat.sent.map((m) => m.text.split("\n")[0]), ["Filled: buy 1 SOL at 60 or better", "Watch fired: SOL price above 50"]);

  t.message("/stop");
  await t.server.telegram.receive(0);
  assert.equal((await t.call("GET", "/v1/telegram")).body.linked, false);
  t.server.close();
});

test("a blocked bot is unlinked, and a failing request never logs the token", async (context) => {
  const logged: string[] = [];
  context.mock.method(console, "error", (...a: unknown[]) => void logged.push(a.join(" ")));
  const t = serve();
  const { code } = (await t.call("POST", "/v1/telegram/code")).body;
  t.message(`/start ${code}`);
  await t.server.telegram.receive(0);
  t.chat.status = 403;
  await t.call("PUT", "/v1/rows/aaaaaaaaaaaa", order());
  await t.server.telegram.notify();
  assert.equal((await t.call("GET", "/v1/telegram")).body.linked, false);
  t.chat.down = true;
  assert.equal(await t.server.telegram.receive(0), false);
  assert.ok(logged.length > 0 && logged.every((l) => !l.includes("secret-bot-token")), logged.join("|"));
  t.server.close();
});
