import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { calendarFile, fold, icsFeed } from "../src/ics.ts";
import { relay } from "../src/server.ts";

const venue = JSON.parse(readFileSync(new URL("fixtures/venue.json", import.meta.url), "utf8"));
const NOW = Date.UTC(2027, 0, 8, 12);
const row = (change: object = {}) => ({ id: "0123456789ab", status: "pending", link: "https://relay.example.com/r/0123456789ab?k=abc", side: "buy", units: 5, market: "SOL", limitPrice: 150, notBefore: NOW, notAfter: NOW + 3_600_000, ...change });
const unfold = (s: string) => s.replace(/\r\n /g, "");

test("lines fold at 75 bytes without splitting a character, and unfold to the original", () => {
  for (const line of ["a".repeat(75), "a".repeat(200), `X:${"é€😀".repeat(40)}`]) {
    const folded = fold(line);
    for (const part of folded.split("\r\n")) {
      assert.ok(Buffer.byteLength(part) <= 75);
      assert.ok(!part.includes("�") && part.isWellFormed());
    }
    assert.equal(unfold(folded), line);
  }
  assert.equal(fold("a".repeat(75)), "a".repeat(75));
});

test("text is escaped, and an event is titled with its order, the status under it", () => {
  const file = unfold(calendarFile([row({ link: "https://x/r/1?a=1;b,c\\d\ne" })], NOW));
  assert.ok(file.includes("DESCRIPTION:https://x/r/1?a=1\\;b\\,c\\\\d\\ne\r\n"));
  const plain = unfold(calendarFile([row({})], NOW));
  assert.ok(plain.includes("UID:ca10123456789ab@caltab\r\n"));
  assert.ok(plain.includes("SUMMARY:Buy 5 SOL at 150 or better\r\nLOCATION:Caltab · due\\, sign\r\n"));
  assert.ok(plain.includes("DTSTART:20270108T120000Z\r\nDTEND:20270108T130000Z\r\n"));
  assert.doesNotMatch(plain, /ATTENDEE|ORGANIZER|METHOD/);
});

test("statuses, the 7-day cut and short windows follow the Google mirror", () => {
  for (const [change, says] of [[{ status: "filled" }, "filled"], [{ status: "missed" }, "missed"], [{ status: "cancelled" }, "cancelled"], [{ status: "missed", ran: true }, "done"]] as const) {
    const file = calendarFile([row(change)], NOW);
    assert.ok(file.includes(`LOCATION:Caltab · ${says}\r\n`));
    assert.ok(!file.includes("VALARM"));
  }
  const old = row({ notBefore: NOW - 9 * 86_400_000, notAfter: NOW - 8 * 86_400_000 });
  const short = row({ notAfter: NOW + 600_000 });
  assert.doesNotMatch(calendarFile([old, short], NOW), /VEVENT/);
});

test("only this relay's feed key opens the feed, and a deleted row leaves it", async () => {
  const token = "t".repeat(32);
  const server = relay(token, async () => ({}), { linkSecret: "s".repeat(32) }).listen(0);
  const base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  const auth = { headers: { authorization: `Bearer ${token}` } };
  const start = Date.now() + 600_000;
  server.rows.put("0123456789ab", { wallet: "FJ8kac6JtZHot1CVCj2JqqRy4DtJE1Usj16J5tqmoQdN", market: "SOL", side: "buy", units: 0.1, limitPrice: 60, notBefore: start, notAfter: start + 3_600_000, mode: "sign", reduceOnly: false }, venue, () => 60);

  assert.equal((await fetch(`${base}/v1/ics`)).status, 401);
  const { url } = (await (await fetch(`${base}/v1/ics`, auth)).json()) as { url: string };
  const feed = `${base}${new URL(url).pathname}`;
  // another relay's feed key, and a row's own link key
  assert.equal((await fetch(icsFeed("o".repeat(32), base, () => []).url)).status, 404);
  const rowKey = new URL(server.rows.list()[0].link).searchParams.get("k");
  assert.equal((await fetch(`${base}/v1/ics/${rowKey}.ics`)).status, 404);
  assert.equal((await fetch(feed, { method: "POST" })).status, 401);

  const read = await fetch(feed);
  assert.equal(read.headers.get("content-type"), "text/calendar; charset=utf-8");
  const body = unfold(await read.text());
  assert.match(body, /UID:ca10123456789ab@caltab/);
  assert.ok(body.includes(`URL:${server.rows.list()[0].link}`));
  server.rows.delete("0123456789ab");
  assert.doesNotMatch(await (await fetch(feed)).text(), /VEVENT/);
  server.close();
});

test("a new feed version retires the old feed address but not the row links", async () => {
  const token = "t".repeat(32);
  const start = Date.now() + 600_000;
  const open = (icsFeedVersion?: string) => {
    const server = relay(token, async () => ({}), { linkSecret: "s".repeat(32), icsFeedVersion }).listen(0);
    server.rows.put("0123456789ab", { wallet: "FJ8kac6JtZHot1CVCj2JqqRy4DtJE1Usj16J5tqmoQdN", market: "SOL", side: "buy", units: 0.1, limitPrice: 60, notBefore: start, notAfter: start + 3_600_000, mode: "sign", reduceOnly: false }, venue, () => 60);
    return { server, base: `http://127.0.0.1:${(server.address() as { port: number }).port}` };
  };
  const feed = async ({ base }: { base: string }) =>
    (await (await fetch(`${base}/v1/ics`, { headers: { authorization: `Bearer ${token}` } })).json()) as { url: string; note: string };
  const [before, after] = [open(), open("2")];
  const [old, now] = [await feed(before), await feed(after)];
  assert.match(old.note, /only your wallet can sign/);
  const path = (u: string) => new URL(u).pathname;
  assert.notEqual(path(old.url), path(now.url));
  assert.equal((await fetch(after.base + path(old.url))).status, 404);
  assert.equal((await fetch(after.base + path(now.url))).status, 200);
  assert.equal(after.server.rows.list()[0].link, before.server.rows.list()[0].link);
  before.server.close();
  after.server.close();
});
