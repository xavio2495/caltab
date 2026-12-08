import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { onceAddress } from "../src/once.ts";
import { nonceAddress, plan, stepTransaction, type Step } from "../src/steps.ts";

const venue = JSON.parse(readFileSync(new URL("fixtures/venue.json", import.meta.url), "utf8"));
const wallet = "FJ8kac6JtZHot1CVCj2JqqRy4DtJE1Usj16J5tqmoQdN";
const row = { id: "0123456789ab", wallet, market: "SOL", side: "buy" as const, units: "0.5", limit: "59.5", notBefore: 1_800_000_000, notAfter: 1_800_000_600, reduceOnly: false };
const base = { row, venue, nonceAccount: await nonceAddress(wallet, row.id), blockhash: "4NCYB3kRT8sCNodPNuCZo8VUh4xqpBQxsxed2wd9xaD4", lastValidBlockHeight: "1", lamports: "1447680", nonce: "4NCYB3kRT8sCNodPNuCZo8VUh4xqpBQxsxed2wd9xaD4" };
const steps = ["setup", "order", "cancel", "reclaim"] as const;

test("the run-once refund offers exactly its bytes, from the row's own account", async () => {
  const s: Step = { ...base, step: "refund", nonceAccount: await onceAddress(wallet, row.id), lamports: "1000000" };
  const p = await plan(s);
  assert.deepEqual(p.problems, []);
  assert.deepEqual(p.bytes, await bytes(s));
  assert.equal((await plan({ ...s, nonceAccount: base.nonceAccount })).bytes, null);
});
const bytes = async (s: Step) => new Uint8Array((await stepTransaction(s)).messageBytes);

test("each step shows its decoded transaction and offers exactly its bytes", async () => {
  for (const step of steps) {
    const p = await plan({ ...base, step });
    assert.deepEqual(p.problems, [], step);
    assert.deepEqual(p.bytes, await bytes({ ...base, step }), step);
    assert.ok(p.lines.length);
  }
});

test("nothing is offered when the transaction differs from the row", async () => {
  const otherRow = { ...row, units: "5" };
  for (const step of steps) {
    const real = { ...base, step };
    const wrong: [string, Promise<Awaited<ReturnType<typeof plan>>>][] = [
      ["another order's bytes", plan(real, await bytes({ ...real, row: otherRow, lamports: "1500000", blockhash: base.nonce.replace("4", "5"), nonce: base.nonce.replace("4", "5") }))],
      ["another step's bytes", plan(real, await bytes({ ...base, step: step === "cancel" ? "setup" : "cancel" }))],
      ["a foreign nonce account", plan({ ...real, nonceAccount: await nonceAddress(wallet, "ffffffffffff") })],
    ];
    for (const [why, p] of wrong) {
      const got = await p;
      assert.equal(got.bytes, null, `${step}: ${why}`);
      assert.ok(got.problems.length, `${step}: ${why}`);
    }
  }
  assert.equal((await plan({ ...base, step: "setup", lamports: "1000000000" })).bytes, null);
});

test("the built page script has no remote code or eval", () => {
  const js = readFileSync(new URL("../public/sign.js", import.meta.url), "utf8");
  assert.doesNotMatch(js, /\beval\(|new Function\(|importScripts|import\(\s*["']https?:/);
  console.log(`sign.js ${Math.round(js.length / 1024)} KB`);
});
