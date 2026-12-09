import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { relay } from "../src/server.ts";

const venue = JSON.parse(readFileSync(new URL("fixtures/venue.json", import.meta.url), "utf8"));
const token = "t".repeat(32);

function serve(options: object = {}) {
  const server = relay(token, async () => ({ markets: [{ symbol: "SOL", mark_price: 60 }] }), { testVenue: venue, ...options }).listen(0);
  return { server, base: `http://127.0.0.1:${(server.address() as { port: number }).port}` };
}

test("every answer refuses framing and loads nothing it did not name", async () => {
  const { server, base } = serve();
  const auth = { authorization: `Bearer ${token}` };
  const put = await fetch(`${base}/v1/rows/aaaaaaaaaaaa`, { method: "PUT", headers: auth, body: JSON.stringify({ wallet: "FJ8kac6JtZHot1CVCj2JqqRy4DtJE1Usj16J5tqmoQdN", mode: "sign", market: "SOL", side: "buy", units: 1, limitPrice: 60, notBefore: Date.now(), notAfter: Date.now() + 600_000, reduceOnly: false }) });
  const page = new URL(((await put.json()) as { link: string }).link);
  const quick = new URL(((await (await fetch(`${base}/v1/quick`, { headers: auth })).json()) as { url: string }).url);
  for (const path of ["/health", "/v1/rows", "/nowhere", "/icon.svg", "/inter.woff2", page.pathname + page.search, quick.pathname + quick.search]) {
    const res = await fetch(base + path);
    const csp = res.headers.get("content-security-policy")!;
    for (const rule of ["default-src 'none'", "frame-ancestors 'none'", "base-uri 'none'", "form-action 'none'"]) assert.ok(csp.includes(rule), `${path}: ${rule}`);
    assert.deepEqual([res.headers.get("x-frame-options"), res.headers.get("x-content-type-options"), res.headers.get("referrer-policy")], ["DENY", "nosniff", "no-referrer"], path);
    await res.arrayBuffer();
  }
  server.close();
});

test("one address is limited, but not the operator's services or the health check", async () => {
  const { server, base } = serve({ ipLimit: 5, workerToken: "w".repeat(32) });
  const status = async (path: string, headers = {}) => (await fetch(base + path, { headers })).status;
  for (let i = 0; i < 12; i++) await status("/v1/rows", { authorization: "Bearer guess" });
  // within a minute window: the count may have just turned over, so ask once more than the limit
  const after: number[] = [];
  for (let i = 0; i < 6; i++) after.push(await status("/quick?k=guess"));
  assert.equal(after.includes(429), true);
  assert.equal(await status("/health"), 200);
  assert.equal(await status("/v1/rows", { authorization: `Bearer ${token}` }), 200);
  assert.equal(await status("/v1/rows", { authorization: `Bearer ${"w".repeat(32)}`, "x-tenant": "FJ8kac6JtZHot1CVCj2JqqRy4DtJE1Usj16J5tqmoQdN" }), 200);
  server.close();
});
