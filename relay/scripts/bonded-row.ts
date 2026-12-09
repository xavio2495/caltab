// One bonded order on a hosted relay with the throwaway tester key, on devnet, then it waits for the fill and says when it came
// ROW=<id> START=<ms> only watches a row already made. (To be read beside the keeper's own job count: `vm.sh keeper-check` before the window and after).
//   node scripts/bonded-row.ts <relay url> <site origin>   (WINDOW_IN seconds before the window opens, default 420)
import { createPrivateKey, sign } from "node:crypto";
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { setTimeout as sleep } from "node:timers/promises";
import { createKeyPairSignerFromBytes, getBase64EncodedWireTransaction, getCompiledTransactionMessageDecoder, partiallySignTransaction, type Transaction } from "@solana/kit";
import { plan, type Step } from "../src/steps.ts";

const [relay, site] = process.argv.slice(2);
const bytes = Uint8Array.from(JSON.parse(readFileSync(`${homedir()}/.cache/caltab-keys/tester.json`, "utf8")));
const owner = await createKeyPairSignerFromBytes(bytes);
const pkcs8 = Buffer.concat([Buffer.from("302e020100300506032b657004220420", "hex"), Buffer.from(bytes.subarray(0, 32))]);
const signText = (text: string) => sign(null, Buffer.from(text), createPrivateKey({ key: pkcs8, format: "der", type: "pkcs8" })).toString("base64");

let cookie = "";
const call = async (method: string, path: string, body?: unknown) => {
  const res = await fetch(relay + path, { method, headers: { origin: site, ...(cookie && { cookie }) }, body: body ? JSON.stringify(body) : undefined });
  return { status: res.status, body: (await res.json().catch(() => ({}))) as any, res };
};
const challenge = (await call("POST", "/v1/auth/challenge", { wallet: owner.address })).body;
const done = await call("POST", "/v1/auth/verify", { ticket: challenge.ticket, signature: signText(challenge.message) });
cookie = (done.res.headers.get("set-cookie") ?? "").split(";")[0];
console.log("signed in", owner.address, done.status);
console.log("GET /v1/bond", JSON.stringify((await call("GET", "/v1/bond")).body));

let id = process.env.ROW ?? "";
let start = Number(process.env.START ?? 0);
if (!id) {
const mark = ((await (await fetch("https://perp-api.phoenix.trade/v1/market/SOL/mark-price")).json()) as any).markPrice.price;
start = Date.now() + Number(process.env.WINDOW_IN ?? 420) * 1000;
id = (Date.now()).toString(16).padStart(12, "0").slice(-12);
const put = await call("PUT", `/v1/rows/${id}`, { wallet: owner.address, market: "SOL", side: "buy", units: 0.1, limitPrice: Number((mark * 1.01).toFixed(2)), notBefore: start, notAfter: start + 600_000, mode: "bonded", reduceOnly: false });
if (put.status >= 300) throw new Error(`refused at creation ${put.status} ${put.body.error}`);
const k = new URL(put.body.link).searchParams.get("k");
const stepUrl = `${relay}/sign/${id}/step?k=${k}`;
// every signer the message needs gets a slot; the keeper's stays empty
const sendTx = async (message: Uint8Array) => {
  const m = getCompiledTransactionMessageDecoder().decode(message);
  const signatures = Object.fromEntries(m.staticAccounts.slice(0, m.header.numSignerAccounts).map((a) => [a, null]));
  return getBase64EncodedWireTransaction((await partiallySignTransaction([owner.keyPair], { messageBytes: message as never, signatures } as never)) as Transaction);
};
for (let guard = 0; guard < 20; guard++) {
  const step = (await (await fetch(stepUrl)).json()) as Step & { error?: string };
  if (step.error) throw new Error(`step error ${step.error}`);
  const p = await plan(step);
  if (!p.bytes) throw new Error(`plan refused ${p.problems}`);
  if (step.step === "setup") {
    const r = await fetch(`${relay}/sign/${id}?k=${k}`, { method: "POST", body: JSON.stringify({ transaction: await sendTx(p.bytes), blockhash: step.blockhash, lastValidBlockHeight: step.lastValidBlockHeight }) });
    console.log("setup", r.status);
    await sleep(4000);
  } else if (step.step === "bond") {
    const r = await fetch(`${relay}/signed/${id}?k=${k}`, { method: "POST", body: JSON.stringify({ open: await sendTx(p.open as Uint8Array), landing: await sendTx(p.bytes), nonceAccount: step.nonceAccount, nonce: step.nonce, blockhash: step.blockhash, lastValidBlockHeight: step.lastValidBlockHeight }) });
    console.log("bond", r.status, JSON.stringify(await r.json()));
    break;
  } else throw new Error(`unexpected step ${step.step}`);
}
console.log(`row ${id}, window opens ${new Date(start).toISOString()}, now ${new Date().toISOString()}`);
}
// wait for the fill and say when it came
for (let i = 0; i < 400; i++) {
  const row = (await call("GET", "/v1/rows")).body.rows?.find((r: any) => r.id === id);
  if (row?.fill) {
    console.log(`filled ${new Date(row.fill.time).toISOString()}, ${((row.fill.time - start) / 1000).toFixed(1)} s after the window opened, tx ${row.fill.signature}`);
    process.exit(0);
  }
  if (row && ["missed", "cancelled"].includes(row.status)) {
    console.log("row is", row.status);
    process.exit(1);
  }
  await sleep(2000);
}
console.log("no fill seen");
