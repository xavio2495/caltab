import assert from "node:assert/strict";
import { test } from "node:test";
import { keeperClient } from "../src/keeper-client.ts";

function fake() {
  const calls: { url: string; headers: Record<string, string> }[] = [];
  const request = (async (url: string, init: RequestInit) => {
    calls.push({ url, headers: init.headers as Record<string, string> });
    return url.startsWith("http://metadata") ? new Response("idtoken") : new Response(JSON.stringify({ signature: "sig" }));
  }) as unknown as typeof fetch;
  return { calls, request };
}

test("on Cloud Run the keeper gets an identity token for its own address, fetched once, beside the shared token", async () => {
  const { calls, request } = fake();
  const ask = keeperClient("https://keeper.run.app/", "shared", true, request);
  assert.equal((await ask("/land", {})).signature, "sig");
  await ask("/accept", {});
  assert.equal(calls.filter((c) => c.url.startsWith("http://metadata")).length, 1);
  assert.equal(calls[0].url.split("audience=")[1], encodeURIComponent("https://keeper.run.app"));
  assert.equal(calls[0].headers["metadata-flavor"], "Google");
  assert.deepEqual([calls[1].url, calls[1].headers.authorization, calls[1].headers["x-serverless-authorization"]], ["https://keeper.run.app/land", "Bearer shared", "Bearer idtoken"]);
});

test("elsewhere only the shared token is sent and no metadata server is asked", async () => {
  const { calls, request } = fake();
  await keeperClient("http://keeper:8789", "shared", false, request)("/release", {});
  assert.equal(calls.length, 1);
  assert.equal(calls[0].headers["x-serverless-authorization"], undefined);
});
