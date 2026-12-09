// The agent's MCP server: what it will and will not do, and that no key text ever comes back.
import assert from "node:assert/strict";
import { generateKeyPairSync, randomBytes } from "node:crypto";
import { chmodSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { loadAgentKey } from "../../relay/src/agent-key.ts";
import { where } from "../../relay/src/agent-run.ts";
import { agentTools } from "../src/agent-tools.ts";

const venue = JSON.parse(readFileSync(new URL("../../relay/test/fixtures/venue.json", import.meta.url), "utf8"));
// any addresses the venue does not use will do for the mandate program and a mandate
const PROGRAM = "Stake11111111111111111111111111111111111111";
const MANDATE = "Vote111111111111111111111111111111111111111";

// a keypair in a private file; the secret is returned so tests can look for it
function keyFile() {
  const { publicKey, privateKey } = generateKeyPairSync("ed25519");
  const secret = new Uint8Array(privateKey.export({ format: "der", type: "pkcs8" })).slice(-32);
  const pub = Buffer.from(publicKey.export({ format: "jwk" }).x!, "base64url");
  const path = join(mkdtempSync(join(tmpdir(), "agent-mcp-")), "agent.json");
  writeFileSync(path, JSON.stringify([...secret, ...pub]));
  chmodSync(path, 0o600);
  return { path, secret, pub };
}

// a mandate account as the program lays it out, for `agent` (raw public key bytes)
function account(agent: Uint8Array) {
  const d = Buffer.alloc(1000);
  d[0] = 1;
  randomBytes(32).copy(d, 1); // owner
  Buffer.from(agent).copy(d, 33);
  d.writeBigUInt64LE(1500n, 105);
  d.writeBigUInt64LE(2500n, 113);
  d.writeBigUInt64LE(3500n, 121);
  d.writeBigInt64LE(4_000_000_000n, 153);
  d[162] = 3;
  randomBytes(32).copy(d, 166); // trader account
  return { value: { owner: PROGRAM, data: [d.toString("base64"), "base64"] } };
}

async function connect(opts: { agentBytes?: Uint8Array; simulate?: () => unknown; readOnly?: boolean } = {}) {
  const key = keyFile();
  const signer = await loadAgentKey(key.path);
  const calls = { simulated: 0, sent: 0 };
  const rpc = {
    getAccountInfo: () => ({ send: async () => account(opts.agentBytes ?? key.pub) }),
    getLatestBlockhash: () => ({ send: async () => ({ value: { blockhash: "4NCYB3kRT8sCNodPNuCZo8VUh4xqpBQxsxed2wd9xaD4", lastValidBlockHeight: 100n } }) }),
    simulateTransaction: () => ({ send: async () => (calls.simulated++, opts.simulate ? opts.simulate() : { value: { err: null, logs: [`Program log: caltab-mandate agent=${signer.address} mandate=${MANDATE} value=6000 base=10`] } }) }),
    sendTransaction: () => ({ send: async () => (calls.sent++, "5VERv8NMvzbJMEkV8xnXLxewnkgXG8YM9RCm1Dm1wQcnTTCgxmNzvbtPKs8mzLmm6KMs6kd1m77f2VXNGUiYBdZJ") }),
  };
  const server = agentTools({ rpc, w: where(PROGRAM, venue), signer, readOnly: opts.readOnly });
  const [a, b] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: "test", version: "1" });
  await Promise.all([server.connect(a), client.connect(b)]);
  const call = async (name: string, args: object) => {
    const r: any = await client.callTool({ name, arguments: args });
    return { text: r.content[0].text as string, isError: Boolean(r.isError) };
  };
  return { client, call, calls, key, signer };
}
const order = { mandate: MANDATE, market: "SOL", side: "buy", units: 1, limitUsd: 61 };

test("it offers reading, quoting and placing, and no way to revoke, close or take a key", async () => {
  const { client } = await connect();
  const names = (await client.listTools()).tools.map((t) => t.name).sort();
  assert.deepEqual(names, ["mandate_status", "place_order", "quote_order"]);
  for (const t of (await client.listTools()).tools) assert.doesNotMatch(JSON.stringify(t.inputSchema), /key|secret|seed/i);
});

test("an order the network would take is sent once, after being asked about; a quote sends nothing", async () => {
  const { call, calls } = await connect();
  const quote = JSON.parse((await call("quote_order", order)).text);
  assert.deepEqual([quote.allowed, quote.wouldFill], [true, { quoteLots: "6000", baseLots: "10" }]);
  assert.deepEqual(calls, { simulated: 1, sent: 0 });
  const placed = JSON.parse((await call("place_order", order)).text);
  assert.deepEqual([placed.sent, placed.signature.slice(0, 6)], [true, "5VERv8"]);
  assert.deepEqual(calls, { simulated: 2, sent: 1 });
});

test("a refused order says the program's reason and sends nothing", async () => {
  const { call, calls } = await connect({ simulate: () => ({ value: { err: { InstructionError: [0, { Custom: 10n }] }, logs: [] } }) });
  const out = JSON.parse((await call("place_order", order)).text);
  assert.deepEqual([out.sent, out.allowed, out.refused], [false, false, { code: 10, meaning: "over the per-order cap" }]);
  assert.equal(calls.sent, 0);
});

test("when asking the network fails, nothing is sent", async () => {
  const { call, calls } = await connect({ simulate: () => { throw new Error("rpc down"); } });
  const out = await call("place_order", order);
  assert.equal(out.isError, true);
  assert.equal(calls.sent, 0);
});

test("a mandate made for another agent key is refused, whatever is asked", async () => {
  const { call, calls } = await connect({ agentBytes: randomBytes(32) });
  for (const name of ["mandate_status", "quote_order", "place_order"]) {
    const out = await call(name, name === "mandate_status" ? { mandate: MANDATE } : order);
    assert.equal(out.isError, true, name);
    assert.match(out.text, /another agent key/);
  }
  assert.deepEqual(calls, { simulated: 0, sent: 0 });
});

test("no tool, answer or error ever contains the key", async () => {
  const { call, key, signer } = await connect();
  const texts: string[] = [];
  for (const [name, args] of [["mandate_status", { mandate: MANDATE }], ["quote_order", order], ["place_order", order], ["place_order", { ...order, units: -1 }], ["place_order", { ...order, mandate: "nope" }], ["quote_order", { ...order, key: "x" }], ["mandate_status", {}]] as const) texts.push((await call(name, args)).text);
  const file = readFileSync(key.path, "utf8");
  const forms = [Buffer.from(key.secret).toString("hex"), Buffer.from(key.secret).toString("base64"), Buffer.from(key.secret).toString("base64url"), key.secret.slice(0, 6).join(","), file.slice(1, 40)];
  for (const text of texts) for (const form of forms) assert.ok(!text.includes(form), `a tool answer holds ${form.slice(0, 8)}…`);
  assert.ok(texts[0].includes(signer.address)); // the public address is fine, and shown
});

test("a read-only server offers no way to place an order", async () => {
  const { client, call, calls } = await connect({ readOnly: true });
  assert.deepEqual((await client.listTools()).tools.map((t) => t.name).sort(), ["mandate_status", "quote_order"]);
  assert.equal((await call("place_order", order)).isError, true);
  assert.equal(calls.sent, 0);
});
