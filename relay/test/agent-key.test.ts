import assert from "node:assert/strict";
import { chmodSync, mkdtempSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { generateKeyPairSigner } from "@solana/kit";
import { loadAgentKey } from "../src/agent-key.ts";

async function keyFile(mode: number, content?: unknown, raw?: string) {
  const signer = await generateKeyPairSigner(true);
  const bytes = new Uint8Array(await crypto.subtle.exportKey("pkcs8", signer.keyPair.privateKey)).slice(-32);
  const pub = new Uint8Array(await crypto.subtle.exportKey("raw", signer.keyPair.publicKey));
  const path = join(mkdtempSync(join(tmpdir(), "agent-key-")), "agent.json");
  writeFileSync(path, raw ?? JSON.stringify(content ?? [...bytes, ...pub]));
  chmodSync(path, mode);
  return { path, address: signer.address };
}

test("a private key file loads, and gives the address of its public half", async () => {
  const { path, address } = await keyFile(0o600);
  assert.equal((await loadAgentKey(path)).address, address);
});

test("a key file others can read, or that is not a keypair, is refused", async () => {
  await assert.rejects(loadAgentKey((await keyFile(0o644)).path), /readable by others/);
  await assert.rejects(loadAgentKey((await keyFile(0o640)).path), /readable by others/);
  await assert.rejects(loadAgentKey((await keyFile(0o600, [1, 2, 3])).path), /64-number keypair/);
  await assert.rejects(loadAgentKey((await keyFile(0o600, "not a key")).path), /64-number keypair/);
  await assert.rejects(loadAgentKey("/nonexistent/agent.json"));
});

test("a file that is not JSON is refused without quoting any of it", async () => {
  const text = "[1,2,77,88,99,]";
  await assert.rejects(loadAgentKey((await keyFile(0o600, undefined, text)).path), (e: Error) => e.message === "the key file is not valid JSON" && !/77|88|99/.test(e.message));
});

test("a link to a key file is not followed", async () => {
  const { path } = await keyFile(0o600);
  const link = `${path}.link`;
  symlinkSync(path, link);
  await assert.rejects(loadAgentKey(link), /ELOOP|symbolic/i);
});

test("a keypair that is not one is refused without quoting it, for any user of the loader", async () => {
  const { parseKeypair } = await import("../src/agent-key.ts");
  await assert.rejects(parseKeypair("[1,2,77,88,99,]"), (e: Error) => e.message === "the key file is not valid JSON");
  await assert.rejects(parseKeypair("[1,2,3]"), /64-number keypair/);
});
