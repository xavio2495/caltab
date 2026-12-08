import assert from "node:assert/strict";
import { test } from "node:test";
import { notion, notionIntents } from "../src/notion.ts";
import { fake } from "./fake.ts";

const now = Date.parse("2026-12-08T10:00:00Z");
const state = { markets: { SOL: { mark: 59, lotSize: 0.01, tickSizeUsd: 0.01 } }, account: { positions: [] } };
const words = (s: string) => ({ title: [{ plain_text: s }] });

// Answers like the API: our updates make the integration the last editor.
function api(...pages: any[]) {
  const asked: string[] = [];
  const send = (async (url: string, init: any) => {
    asked.push(`${init.method} ${url.split("/v1")[1]} ${init.headers["notion-version"]}`);
    if (url.endsWith("/users/me")) return Response.json({ id: "bot" });
    if (url.includes("/query?")) return Response.json({ results: pages });
    if (url.endsWith("/data_sources/ds1")) return Response.json({ properties: { Intent: {}, "Row id": {} } });
    const page = pages.find((p) => url.endsWith(p.id));
    for (const [name, v] of Object.entries<any>(JSON.parse(init.body).properties)) {
      page.properties[name] = v.rich_text ? { rich_text: v.rich_text.map((t: any) => ({ plain_text: t.text.content })) } : v;
    }
    page.last_edited_by = { id: "bot" };
    return Response.json(page);
  }) as unknown as typeof fetch;
  return { n: notion("secret-token", "ds1", "me", send), asked };
}
const page = (id: string, intent: string, by = "me", edited = by) => ({
  id, created_by: { id: by }, last_edited_by: { id: edited }, properties: { Intent: words(intent), Create: { checkbox: false } } as any,
});
const count = (m: ReturnType<typeof fake>) => Array.from({ length: 5 }, (_, i) => m.cells.get(`Orders!B${i + 2}`)).filter(Boolean).length;

test("the owner's ticked page makes one pending row; others' words make none", async () => {
  const mine = page("p1", "buy 0.5 SOL at 59");
  const theirs = page("p2", "buy 9 SOL at 59", "stranger");
  const touched = page("p3", "buy 9 SOL at 59", "me", "stranger");
  for (const p of [mine, theirs, touched]) p.properties.Create.checkbox = true;
  const { n, asked } = api(mine, theirs, touched);
  const m = fake({});
  const run = () => notionIntents(m.sheets, async () => assert.fail("no extra reads"), n, "W", "testnet", state, now);
  await run();
  await run();
  assert.equal(count(m), 1);
  assert.equal(m.cells.get("Orders!T2"), "notion");
  assert.equal(mine.properties["Row id"].rich_text[0].plain_text, m.cells.get("Orders!A2"));
  assert.match(mine.properties.Readback.rich_text[0].plain_text, /^Buy 0\.5 SOL/);
  assert.equal(mine.properties.Create.checkbox, false);
  assert.deepEqual([theirs.properties.Readback, touched.properties.Readback], [undefined, undefined]);
  assert.equal(asked.find((a) => a.includes("query")), "POST /data_sources/ds1/query?filter_properties=Intent&filter_properties=Row%20id 2026-12-01");

  // after our write-back, a changed sentence needs the owner again
  mine.properties.Intent = words("buy 9 SOL at 59");
  mine.properties.Create.checkbox = true;
  await run();
  assert.equal(count(m), 1);
});

test("a bad token is refused without quoting it", () => {
  assert.throws(() => notion("abc\ndef", "d", "o"), (e: Error) => !e.message.includes("abc"));
});
