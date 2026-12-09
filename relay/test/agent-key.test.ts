import assert from "node:assert/strict";
import { chmodSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { generateKeyPairSigner } from "@solana/kit";
import { loadAgentKey } from "../src/agent-key.ts";

async function keyFile(mode: number, content?: unknown) {
  const signer = await generateKeyPairSigner(true);
  const bytes = new Uint8Array(await crypto.subtle.exportKey("pkcs8", signer.keyPair.privateKey)).slice(-32);
  const pub = new Uint8Array(await crypto.subtle.exportKey("raw", signer.keyPair.publicKey));
  const path = join(mkdtempSync(join(tmpdir(), "agent-key-")), "agent.json");
  writeFileSync(path, JSON.stringify(content ?? [...bytes, ...pub]));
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
