import assert from "node:assert/strict";
import { test } from "node:test";
import { onCall } from "../src/on-call.ts";

test("work never overlaps, and a failed run leaves the next one free", async (t) => {
  t.mock.method(console, "error", () => {});
  let runs = 0;
  let release: (fail?: Error) => void;
  const server = onCall(() => {
    runs++;
    return new Promise((done, fail) => (release = (e) => (e ? fail(e) : done())));
  }).listen(0);
  const url = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  const call = async () => {
    const res = await fetch(url, { method: "POST" });
    return `${res.status} ${await res.text()}`;
  };
  const started = async (n: number) => {
    while (runs < n) await new Promise((r) => setImmediate(r));
  };
  const first = call();
  await started(1);
  assert.equal(await call(), "200 already running");
  assert.equal(runs, 1);
  release!(new Error("rpc is down"));
  assert.equal(await first, "500 failed");
  const second = call();
  await started(2);
  release!();
  assert.equal(await second, "200 done");
  assert.equal((await fetch(url)).status, 405);
  assert.equal(runs, 2);
  server.close();
});
