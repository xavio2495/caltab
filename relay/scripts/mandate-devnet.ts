// The mandate flow on devnet against the testnet stand-in venue, with devnet SOL only: the owner makes a
// mandate, the agent (its own key file, run through scripts/agent.ts) trades, the owner revokes, the agent is
// refused, the owner closes. The stand-in venue has no delegation to set, so there is no delegate step here.
// Devnet only, unaudited, and the venue holds no funds.
//   node scripts/mandate-devnet.ts <mandate program id> <venue file> [owner key file] [agent key file]
// With RELAY=<url> (PREFIX=/api when it is the site, whose proxy maps /api/x to /v1/x) and SITE=<site origin> it also signs in to that relay as the owner and checks that the relay watches the
// mandate and records the agent's order: the watch, a filled row with surface agent, a receipt, the audit, and the watch removed.
import { spawnSync } from "node:child_process";
import { createPrivateKey, sign } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { homedir } from "node:os";
import { setTimeout as sleep } from "node:timers/promises";
import { address, appendTransactionMessageInstructions, createTransactionMessage, generateKeyPairSigner, getBase64EncodedWireTransaction, getSignatureFromTransaction, pipe, setTransactionMessageFeePayerSigner, setTransactionMessageLifetimeUsingBlockhash, signTransactionMessageWithSigners, type Instruction, type TransactionSigner } from "@solana/kit";
import { getTransferSolInstruction } from "@solana-program/system";
import { loadAgentKey } from "../src/agent-key.ts";
import * as mandate from "../src/mandate.ts";
import { REFUSED } from "../src/mandate.ts";
import { patientRpc } from "../src/rpc.ts";
import { sendIfSimulates } from "../src/send.ts";
import { devnetOnly } from "./devnet-only.ts";

const [programId, venueFile, ownerFile = `${homedir()}/.cache/caltab-keys/tester.json`, agentFile = `${homedir()}/.cache/caltab-keys/agent-devnet.json`] = process.argv.slice(2);
if (!programId || !venueFile) throw new Error("usage: see the top of this file");
const url = "https://api.devnet.solana.com";
await devnetOnly([["devnet", url]]);
const rpc = patientRpc(url);
const venue = JSON.parse(readFileSync(venueFile, "utf8"));
const w = { program: address(programId), venue };
const owner = await loadAgentKey(ownerFile); // the same checks as for the agent: a private file, no links, no key text in an error

// the agent's key: made once, in a private file, and never printed
mkdirSync(dirname(agentFile), { recursive: true, mode: 0o700 });
const made = await generateKeyPairSigner(true);
const secret = new Uint8Array(await crypto.subtle.exportKey("pkcs8", made.keyPair.privateKey)).slice(-32);
try {
  // "wx": never over an existing file, and never through a link someone left there
  writeFileSync(agentFile, JSON.stringify([...secret, ...new Uint8Array(await crypto.subtle.exportKey("raw", made.keyPair.publicKey))]), { flag: "wx", mode: 0o600 });
} catch (e) {
  if ((e as NodeJS.ErrnoException).code !== "EEXIST") throw e;
}
const agent = await loadAgentKey(agentFile);

async function send(payer: TransactionSigner, instructions: Instruction[], what: string) {
  const { value } = await rpc.getLatestBlockhash({ commitment: "confirmed" }).send();
  const tx = await signTransactionMessageWithSigners(pipe(createTransactionMessage({ version: 0 }), (m) => setTransactionMessageFeePayerSigner(payer, m), (m) => setTransactionMessageLifetimeUsingBlockhash(value, m), (m) => appendTransactionMessageInstructions(instructions, m)));
  const result = await sendIfSimulates(rpc, getBase64EncodedWireTransaction(tx));
  if (!result.sent) throw new Error(`${what} refused in simulation: ${JSON.stringify(result.err, (_, v) => (typeof v === "bigint" ? String(v) : v))}`);
  for (let i = 0; i < 60; i++) {
    const [s] = (await rpc.getSignatureStatuses([getSignatureFromTransaction(tx)]).send()).value;
    if (s?.confirmationStatus === "confirmed" || s?.confirmationStatus === "finalized") {
      if (s.err) throw new Error(`${what} failed on chain`);
      console.log(`${what}: ${result.signature}`);
      return result.signature;
    }
    await sleep(1000);
  }
  throw new Error(`${what}: not confirmed`);
}

// the relay, when asked for: a session of the owner's own, by signing in with the owner's key
const relay = process.env.RELAY;
let cookie = "";
const ask = async (method: string, path: string, body?: unknown) => {
  const res = await fetch(`${relay}${path.replace(/^\/v1/, process.env.PREFIX ?? "/v1")}`, { method, headers: { origin: process.env.SITE ?? "", ...(cookie && { cookie }) }, body: body ? JSON.stringify(body) : undefined });
  return { status: res.status, body: (await res.json().catch(() => ({}))) as any, res };
};
if (relay) {
  const seed = Uint8Array.from(JSON.parse(readFileSync(ownerFile, "utf8"))).slice(0, 32);
  const key = createPrivateKey({ key: Buffer.concat([Buffer.from("302e020100300506032b657004220420", "hex"), Buffer.from(seed)]), format: "der", type: "pkcs8" });
  const challenge = (await ask("POST", "/v1/auth/challenge", { wallet: owner.address })).body;
  const done = await ask("POST", "/v1/auth/verify", { ticket: challenge.ticket, signature: sign(null, Buffer.from(challenge.message), key).toString("base64") });
  cookie = (done.res.headers.get("set-cookie") ?? "").split(";")[0];
  console.log(`relay: signed in as ${owner.address}: ${done.status}`);
  console.log(`relay: GET /v1/mandates before: ${JSON.stringify((await ask("GET", "/v1/mandates")).body)}`);
}

const cli = (...args: string[]) => {
  const r = spawnSync("node", ["--dns-result-order=ipv4first", "scripts/agent.ts", agentFile, url, venueFile, programId, ...args], { encoding: "utf8" });
  return { out: `${r.stdout}${r.stderr}`.trim(), ok: r.status === 0 };
};

// the agent pays its own fees
if ((await rpc.getBalance(agent.address).send()).value < 5_000_000n) await send(owner, [getTransferSolInstruction({ source: owner, destination: agent.address, amount: 10_000_000n })], "fund the agent with 0.01 SOL");
const sol = venue.markets.find((m: { symbol: string }) => m.symbol === "SOL");
const price = Buffer.from((await rpc.getAccountInfo(address(sol.marketPubkey), { encoding: "base64" }).send()).value!.data[0], "base64").readBigUInt64LE(32);
console.log(`venue price ${price} ticks (the stand-in counts quote as lots times ticks)`);

const id = Math.floor(Date.now() / 1000) % 1_000_000_000;
const terms: mandate.Terms = {
  id, agent: agent.address, traderAccount: await mandate.traderAccountOf(venue, owner.address),
  maxOrder: price * 100n, maxDay: price * 300n, maxTotal: price * 300n, expires: Math.floor(Date.now() / 1000) + 3600,
  sides: ["buy", "sell"], reduceOnly: false, markets: [{ symbol: "SOL", lowest: price / 2n || 1n, highest: price * 2n }],
};
const m = await mandate.mandateAddress(w, owner.address, agent.address, id);
await send(owner, [await mandate.make(w, owner, terms)], "make the mandate");
console.log(`mandate ${m}`);
console.log(cli("status", m).out);
if (relay) console.log(`relay: PUT /v1/mandates/${m}: ${(await ask("PUT", `/v1/mandates/${m}`)).status}`);

const order = (size: string) => cli("order", m, "SOL", "buy", size, String((Number(price) * sol.tickSize * 10 ** sol.baseLotsDecimals) / 1e6 * 1.5));
const first = order("0.1");
console.log(`agent order: ${first.out}`);
if (!first.out.startsWith("sent")) throw new Error("the agent's order was not sent");
if (relay) {
  // the relay reads every 15 s: wait for the row, up to a minute
  let row: any;
  for (let i = 0; i < 30 && !row; i++) {
    await sleep(2000);
    row = (await ask("GET", "/v1/rows")).body.rows?.find((r: any) => r.surface === "agent" && r.fill?.signature === first.out.split(" ")[1]);
  }
  console.log(`relay: row ${row?.id ?? "NOT FOUND"} ${row ? JSON.stringify({ market: row.market, side: row.side, units: row.units, status: row.status, surface: row.surface, fill: row.fill }) : ""}`);
  if (!row) throw new Error("the relay did not record the order within a minute");
  const receipt = (await ask("GET", "/v1/receipts")).body.receipts.find((r: any) => r.id === row.id);
  console.log(`relay: receipt ${receipt ? "found" : "MISSING"} surface=${receipt?.surface} tx=${receipt?.tx}`);
  console.log(`relay: audit ${JSON.stringify((await ask("GET", `/v1/rows/${row.id}/audit`)).body)}`);
}
await sleep(3000);
console.log(`counters after: ${cli("status", m).out.match(/"spentTotal": "(\d+)"/)?.[1]}`);

await send(owner, [mandate.revoke(w, owner, m)], "revoke");
const refused = order("0.1");
console.log(`agent order after revoke: ${refused.out}`);
if (refused.out.startsWith("sent")) throw new Error("the agent traded after revoke");
console.log(`(${REFUSED[5]} is the program's word for it)`);

await send(owner, await mandate.close(w, owner, m, terms.traderAccount), "close");
const gone = (await rpc.getAccountInfo(m, { encoding: "base64" }).send()).value;
console.log(gone ? "mandate still there" : "mandate closed, rent returned");
if (relay) console.log(`relay: DELETE the watch: ${(await ask("DELETE", `/v1/mandates/${m}`)).status}; list now ${JSON.stringify((await ask("GET", "/v1/mandates")).body)}`);
