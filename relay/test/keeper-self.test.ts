// The keeper sends an accepted order by itself when its window opens, without the relay asking.
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { generateKeyPairSigner, getBase64EncodedWireTransaction, partiallySignTransaction } from "@solana/kit";
import { getNonceEncoder, getNonceSize, NonceState, NonceVersion, SYSTEM_PROGRAM_ADDRESS } from "@solana-program/system";
import { landTransaction, openTransaction, sla } from "../src/bonded.ts";
import { keeper } from "../src/keeper.ts";
import { nonceAddress } from "../src/steps.ts";

const venue = JSON.parse(readFileSync(new URL("fixtures/venue.json", import.meta.url), "utf8"));
const NONCE = "4NCYB3kRT8sCNodPNuCZo8VUh4xqpBQxsxed2wd9xaD4";
const sends = <T>(value: () => T) => () => ({ send: async () => value() });
const ROW = { id: "aaaaaaaaaaaa", market: "SOL", side: "buy" as const, units: "0.5", limit: "60", notBefore: 2000, notAfter: 2400, reduceOnly: false };

async function world() {
  const signer = await generateKeyPairSigner();
  const user = await generateKeyPairSigner();
  const program = (await generateKeyPairSigner()).address;
  const bond = { program, keeper: signer.address, payout: "1", venue: venue.exchange.programId };
  const chain = { now: 1000, duty: "open" as "open" | "landed", sent: [] as string[], attempts: 0, fail: false, delay: 0, spent: false };
  const nonceOf = (value: string) => Buffer.from(getNonceEncoder().encode({ version: NonceVersion.Current, state: NonceState.Initialized, authority: user.address, blockhash: value as never, lamportsPerSignature: 5000n })).toString("base64");
  const nonce = nonceOf(NONCE);
  // once an order has landed, the wallet's nonce account holds a new value
  const moved = nonceOf("5NCYB3kRT8sCNodPNuCZo8VUh4xqpBQxsxed2wd9xaD4");
  const row = { ...ROW, wallet: user.address };
  const nonceAccount = await nonceAddress(user.address, row.id);
  const rpc: any = {
    getAccountInfo: (account: string) => ({ send: async () => (await new Promise((done) => setTimeout(done, chain.delay)), { value: account === nonceAccount
      ? { data: [chain.spent ? moved : nonce, "base64"], executable: false, lamports: 1n, owner: SYSTEM_PROGRAM_ADDRESS, space: BigInt(getNonceSize()), rentEpoch: 0n }
      // the duty: 209 bytes, state 1 open or 2 landed
      : { owner: program, data: [Buffer.concat([Buffer.from([chain.duty === "open" ? 1 : 2]), Buffer.alloc(208)]).toString("base64"), "base64"] } }) }),
    getProgramAccounts: () => ({ send: async () => [] }),
    getLatestBlockhash: sends(() => ({ value: { blockhash: NONCE, lastValidBlockHeight: 9n } })),
    simulateTransaction: sends(() => ({ value: { err: null } })),
    sendTransaction: (wire: string) => ({ send: async () => { chain.attempts++; if (chain.fail) throw new Error("venue refused"); chain.sent.push(wire); return "sig"; } }),
  };
  const jobsFile = join(mkdtempSync(join(tmpdir(), "keeper-")), "jobs.db");
  const start = () => keeper({ signer, token: "k".repeat(32), program, payout: 1n, venue, rpc, chainTime: async () => chain.now, jobsFile }).listen(0);
  const first = start();
  const url = `http://127.0.0.1:${(first.address() as { port: number }).port}`;
  const latest = { blockhash: NONCE, lastValidBlockHeight: "9" };
  const sign = async (tx: any) => getBase64EncodedWireTransaction(await partiallySignTransaction([user.keyPair], tx));
  const body = { row, open: await sign(await openTransaction(row, venue, bond, nonceAccount, NONCE, latest as never)), landing: await sign(await landTransaction(row, venue, bond, nonceAccount, NONCE)), ...latest };
  const res = await fetch(`${url}/accept`, { method: "POST", headers: { authorization: `Bearer ${"k".repeat(32)}` }, body: JSON.stringify(body) });
  assert.equal(res.status, 200, JSON.stringify(await res.json()));
  return { first, chain, start, row, landing: body.landing };
}

test("an accepted order is sent by the keeper itself inside its window, once, and not before or after", async () => {
  const w = await world();
  assert.equal(w.chain.sent.length, 1); // the opening
  await w.first.tick();
  assert.equal(w.chain.sent.length, 1); // the window has not opened
  w.chain.now = 2000;
  await w.first.tick();
  assert.equal(w.chain.sent.length, 2); // the landing, with no request from the relay
  assert.ok(Buffer.from(w.chain.sent[1], "base64").length > 0);
  await w.first.tick();
  assert.equal(w.chain.sent.length, 2); // not again within the same half minute
  w.first.close();
});

test("a keeper restarted inside the window still sends what it had accepted", async () => {
  const w = await world();
  w.first.close();
  const again = w.start(); // a new process on the same file
  w.chain.now = 2100;
  await again.tick();
  assert.equal(w.chain.sent.length, 2);
  again.close();
});

test("an order whose duty has finished, or whose window is long over, is forgotten and never sent", async () => {
  const done = await world();
  done.chain.duty = "landed";
  done.chain.now = 2100;
  await done.first.tick(); // not seen open once: kept, in case the node was behind
  await done.first.tick(); // twice: finished, dropped
  const afterDone = done.chain.sent.length;
  done.chain.duty = "open";
  await done.first.tick();
  assert.equal(done.chain.sent.length, afterDone);
  done.first.close();
  const late = await world();
  late.chain.now = ROW.notBefore + sla(late.row as never) + 301;
  await late.first.tick();
  late.chain.duty = "open";
  await late.first.tick();
  assert.equal(late.chain.sent.length, 1); // only the opening
  late.first.close();
});

test("the keeper says how many orders it holds and when it last looked, to its caller only", async () => {
  const w = await world();
  const url = `http://127.0.0.1:${(w.first.address() as { port: number }).port}/status`;
  const ask = (token?: string) => fetch(url, { headers: token ? { authorization: `Bearer ${token}` } : {} });
  assert.equal((await ask()).status, 401);
  assert.deepEqual(await (await ask("k".repeat(32))).json(), { jobs: 1, lastTickAt: null });
  await w.first.tick();
  const after = (await (await ask("k".repeat(32))).json()) as { jobs: number; lastTickAt: string };
  assert.equal(after.jobs, 1);
  assert.ok(Date.now() - Date.parse(after.lastTickAt) < 5000);
  w.first.close();
});

test("two passes never run at once, so a slow chain does not make the same order go out twice", async () => {
  const w = await world();
  w.chain.now = 2000;
  w.chain.delay = 150;
  await Promise.all([w.first.tick(), w.first.tick(), w.first.tick()]);
  assert.equal(w.chain.sent.length, 2); // the opening and one landing
  w.first.close();
});

test("a send that fails is not tried again for a few seconds", async (t) => {
  t.mock.method(console, "error", () => {});
  const w = await world();
  w.chain.now = 2000;
  w.chain.fail = true;
  const before = w.chain.attempts;
  await w.first.tick();
  await w.first.tick();
  assert.equal(w.chain.attempts - before, 1);
  w.first.close();
});

test("once the order has landed and the nonce has moved, the job is dropped and nothing is asked of the order again", async (t) => {
  const errors = t.mock.method(console, "error", () => {});
  const w = await world();
  w.chain.now = 2100;
  w.chain.duty = "landed";
  w.chain.spent = true;
  await w.first.tick();
  await w.first.tick();
  const url = `http://127.0.0.1:${(w.first.address() as { port: number }).port}/status`;
  assert.equal(((await (await fetch(url, { headers: { authorization: `Bearer ${"k".repeat(32)}` } })).json()) as { jobs: number }).jobs, 0);
  assert.equal(errors.mock.callCount(), 0);
  w.first.close();
});

test("a duty read as not open once, by a node that was behind, does not cost the keeper the order", async () => {
  const w = await world();
  w.chain.now = 2100;
  w.chain.duty = "landed"; // what the lagging node says
  await w.first.tick();
  w.chain.duty = "open"; // the next answer is right
  await w.first.tick();
  assert.equal(w.chain.sent.length, 2); // the opening, and the landing the keeper still sends
  w.first.close();
});
