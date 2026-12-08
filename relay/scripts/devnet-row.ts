// One real pre-signed row on devnet, through the relay's own HTTP routes, signed by a throwaway
// tester key. Does what the signing page does, then lets the scheduler send it in its window.
//   node scripts/devnet-row.ts <venue file>
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { setTimeout as sleep } from "node:timers/promises";
import { createKeyPairSignerFromBytes, getBase64EncodedWireTransaction, partiallySignTransaction, type Transaction } from "@solana/kit";
import { patientRpc } from "../src/rpc.ts";
import { relay } from "../src/server.ts";
import { plan, type Step } from "../src/steps.ts";
import { tick } from "../src/watch.ts";

const venue = JSON.parse(readFileSync(process.argv[2], "utf8"));
const rpc = patientRpc("https://api.devnet.solana.com"); // fixed: devnet only
const owner = await createKeyPairSignerFromBytes(Uint8Array.from(JSON.parse(readFileSync(`${homedir()}/.cache/caltab-keys/tester.json`, "utf8"))));
const token = "devnet-row-token-".padEnd(32, "0");
const phoenix = async (path: string) => (await fetch(`https://perp-api.phoenix.trade${path}`)).json();
const server = relay(token, phoenix, { testVenue: venue, rpc, linkSecret: "devnet-row-link-".padEnd(32, "0") }).listen(0);
const base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
const id = Date.now().toString(16).padStart(12, "0").slice(-12);
const auth = { authorization: `Bearer ${token}` };
const ok = async (res: Response) => {
  const body = (await res.json()) as any;
  if (!res.ok) throw new Error(`${res.status} ${body.error}`);
  return body;
};

const mark = ((await phoenix("/v1/market/SOL/mark-price")) as any).markPrice.price;
const start = Date.now() + 45_000;
const row = await ok(await fetch(`${base}/v1/rows/${id}`, { method: "PUT", headers: auth, body: JSON.stringify({ wallet: owner.address, market: "SOL", side: "buy", units: 0.1, limitPrice: Number((mark * 1.01).toFixed(2)), notBefore: start, notAfter: start + 600_000, mode: "presigned", reduceOnly: false }) }));
const k = new URL(row.link).searchParams.get("k");
console.log("row", id, "window opens", new Date(start).toISOString());

async function signStep(name: Step["step"]) {
  let step: Step;
  while ((step = await ok(await fetch(`${base}/sign/${id}/step?k=${k}`))).step !== name) await sleep(2000);
  const { bytes, problems } = await plan(step);
  if (!bytes) throw new Error(`refused: ${problems}`);
  const transaction = getBase64EncodedWireTransaction((await partiallySignTransaction([owner.keyPair], { messageBytes: bytes as never, signatures: { [owner.address]: null } })) as Transaction);
  const out =
    name === "order"
      ? await ok(await fetch(`${base}/signed/${id}?k=${k}`, { method: "POST", body: JSON.stringify({ transaction, nonceAccount: step.nonceAccount, nonce: step.nonce }) }))
      : await ok(await fetch(`${base}/sign/${id}?k=${k}`, { method: "POST", body: JSON.stringify({ transaction, blockhash: step.blockhash, lastValidBlockHeight: step.lastValidBlockHeight }) }));
  console.log(name, out.signature ?? out.status, "nonce account", step.nonceAccount);
}

await signStep("setup");
await signStep("order");
let state: any;
do {
  await tick(server.rows, rpc, venue);
  await sleep(1000);
  state = (await ok(await fetch(`${base}/v1/rows`, { headers: auth }))).rows[0];
} while (!["filled", "missed", "cancelled"].includes(state.status) && Date.now() < start + 120_000);
console.log("status", state.status, JSON.stringify(state.fill), "sent after window start (s):", state.fill ? (state.fill.time - start) / 1000 : "-");
console.log("audit", JSON.stringify(await ok(await fetch(`${base}/v1/rows/${id}/audit`, { headers: auth }))));
await signStep("reclaim");
server.close();
