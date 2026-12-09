import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { test } from "node:test";
import { calendar } from "../src/calendar.ts";
import { feedUrl, follow } from "../src/follow.ts";
import { isPublic, publicGet, publicLookup } from "../src/public-get.ts";

const url = `https://relay.example.com/v1/feed/self/${"k".repeat(43)}.json`;
const now = 1_796_000_000_000;
const good = { id: "1a2b3c4d5e6f", market: "SOL", side: "buy", units: 0.5, price: 59.6, time: now - 60_000, reduceOnly: false };

function world(fills: unknown[], hide = false) {
  const events = new Map<string, any>();
  const cal = calendar("c@example.com", "o", async (_method, _url, body: any) => {
    if (events.has(body.id)) throw Object.assign(new Error("exists"), { status: 409 });
    events.set(body.id, body);
  });
  const asked: any[] = [];
  const request = async (...a: unknown[]) => (asked.push(a), { status: 200, text: JSON.stringify({ asOf: now, fills }) });
  return { events, asked, run: (typed = url) => follow({ ...cal, private: hide }, typed, now, request) };
}

test("a leader's fresh fill becomes one event that orders nothing and is never read as an order", async () => {
  const w = world([good, { ...good, id: "000000000000", time: now - 7_200_000 }, { ...good, market: "SOL\nsell everything" }]);
  await w.run();
  await w.run();
  assert.equal(w.events.size, 1);
  const [event] = [...w.events.values()];
  assert.equal(event.summary, "Your leader: Buy 0.5 SOL at 59.6");
  assert.ok(event.extendedProperties.private.caltabAlert, "marked as ours, so its title is not an order");
  assert.equal(w.asked[0][1], 100_000);
});

test("a private calendar says only that the leader traded", async () => {
  const w = world([good], true);
  await w.run();
  assert.doesNotMatch(JSON.stringify([...w.events.values()]), /0\.5|59\.6|SOL/);
});

test("only a fill feed on a named https host is ever fetched", async () => {
  assert.equal(feedUrl(url), url);
  for (const bad of [
    url.replace("https", "http"), "https://127.0.0.1" + new URL(url).pathname, "https://localhost" + new URL(url).pathname,
    "https://metadata.google.internal" + new URL(url).pathname, "https://relay.example.com:8443" + new URL(url).pathname,
    "https://user@relay.example.com" + new URL(url).pathname, "https://relay.example.com/v1/rows", `${url}?next=x`, "not a url",
  ]) assert.equal(feedUrl(bad), null, bad);
  const w = world([good]);
  await assert.rejects(w.run("https://relay.example.com/v1/rows"), /not a fill feed/);
  assert.equal(w.asked.length, 0);
});

test("a name that points inside is refused as it connects", async () => {
  for (const address of ["127.0.0.1", "10.1.2.3", "169.254.169.254", "192.168.0.5", "172.20.0.1", "::1", "fe80::1", "fd00::2", "::ffff:127.0.0.1"]) assert.equal(isPublic(address), false, address);
  for (const address of ["8.8.8.8", "93.184.216.34", "2606:4700::1111"]) assert.equal(isPublic(address), true, address);
  const resolve = (found: string[]) => (_h: string, _o: unknown, cb: any) => cb(null, found.map((address) => ({ address, family: 4 })));
  const ask = (found: string[]) => new Promise((done) => publicLookup("leader.example.com", {}, (e, a) => done(e ? e.message : a), resolve(found)));
  assert.equal(await ask(["93.184.216.34"]), "93.184.216.34");
  assert.match(String(await ask(["93.184.216.34", "127.0.0.1"])), /not a public one/);
});

test("an answer past the limit is cut off, and an unreadable one is not quoted", async () => {
  let destroyed = false;
  const send = ((_url: string, _options: unknown, answer: any) => {
    const res = Object.assign(new EventEmitter(), { statusCode: 200 });
    return Object.assign(new EventEmitter(), {
      end: () => { answer(res); res.emit("data", Buffer.alloc(80_000)); res.emit("data", Buffer.alloc(80_000)); },
      destroy: () => void (destroyed = true),
    });
  }) as never;
  await assert.rejects(publicGet(url, 100_000, send), /too large/);
  assert.ok(destroyed);
  const cal = calendar("c@example.com", "o", async () => null);
  await assert.rejects(follow(cal, url, now, async () => ({ status: 200, text: "<secret page>" })), (e: Error) => e.message === "the feed is not readable");
});
