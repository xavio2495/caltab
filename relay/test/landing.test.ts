import assert from "node:assert/strict";
import { test } from "node:test";
import { devnetOnly } from "../scripts/devnet-only.ts";
import { percentile, summary } from "../scripts/landing-report.ts";

test("the landing table counts what landed, what did not, and request errors apart", () => {
  assert.deepEqual([1, 50, 95, 100].map((p) => percentile([1, 2, 3, 4], p)), [1, 2, 4, 4]);
  assert.equal(percentile([], 99), null);
  const at = "2026-12-09T00:00:00Z";
  const table = summary([
    { at, endpoint: "public", fee: 0, landed: true, slots: 2, ms: 900 },
    { at, endpoint: "public", fee: 0, landed: false },
    { at, endpoint: "public", fee: 0, error: "SolanaError 429" },
  ].map((r) => JSON.stringify(r)).join("\n"));
  assert.match(table, /\| public fee 0 \| 2 \| 1 \| 1 \| 1 \| 2 \/ 2 \/ 2 \/ 2 \| 900 \/ 900 \|/);
  assert.match(table, /cannot be made busy/);
});

test("nothing is sent unless every endpoint proves it is devnet, and no address reaches the error", async () => {
  const urls: [string, string][] = [["public", "https://a.example"], ["helius", "https://b.example/?api-key=secret"]];
  const devnet = "EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG";
  await devnetOnly(urls, async () => devnet);
  for (const second of [async () => "5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d", async () => Promise.reject(new Error("https://b.example/?api-key=secret is down"))]) {
    await assert.rejects(devnetOnly(urls, (url) => (url.includes("b.example") ? second() : Promise.resolve(devnet))), (e: Error) => /the helius endpoint$/.test(e.message) && !e.message.includes("secret"));
  }
});
