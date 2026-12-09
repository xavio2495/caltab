import assert from "node:assert/strict";
import { test } from "node:test";
import { calendar } from "../src/calendar.ts";
import { feedUrl, follow } from "../src/follow.ts";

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
  const request = (async (...a: unknown[]) => (asked.push(a), Response.json({ asOf: now, fills }))) as unknown as typeof fetch;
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
  assert.deepEqual(w.asked[0][1].redirect, "error");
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
