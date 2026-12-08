// Reproductions of audit findings M1 to M3. They state what must hold, not how to get there.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import {
  decompileTransactionMessage,
  generateKeyPairSigner,
  getBase64EncodedWireTransaction,
  getBase64Encoder,
  getCompiledTransactionMessageDecoder,
  getSignatureFromTransaction,
  getTransactionDecoder,
  signTransaction,
} from "@solana/kit";
import { getNonceEncoder, getNonceSize, NonceState, NonceVersion, SYSTEM_PROGRAM_ADDRESS } from "@solana-program/system";
import { buildTransaction } from "../src/order.ts";
import { rowStore } from "../src/rows.ts";
import { relay } from "../src/server.ts";
import { nonceAddress } from "../src/steps.ts";
import { tick } from "../src/watch.ts";

const venue = JSON.parse(readFileSync(new URL("fixtures/venue.json", import.meta.url), "utf8"));
const token = "t".repeat(32);
const ID = "0123456789ab";
const WALLET = "FJ8kac6JtZHot1CVCj2JqqRy4DtJE1Usj16J5tqmoQdN";
const NONCE = "4NCYB3kRT8sCNodPNuCZo8VUh4xqpBQxsxed2wd9xaD4";
const MOVED = "5NCYB3kRT8sCNodPNuCZo8VUh4xqpBQxsxed2wd9xaD4";

const sends = <T>(value: () => T) => ({ send: async () => value() });
const nonceData = (authority: string, blockhash: string) => ({
  data: [
    Buffer.from(
      getNonceEncoder().encode({ version: NonceVersion.Current, state: NonceState.Initialized, authority: authority as never, blockhash: blockhash as never, lamportsPerSignature: 5000n }),
    ).toString("base64"),
    "base64",
  ],
  executable: false,
  lamports: 1_447_680n,
  owner: SYSTEM_PROGRAM_ADDRESS,
  space: BigInt(getNonceSize()),
  rentEpoch: 0n,
});

const order = (wallet: string, change: object = {}) => {
  const start = Date.now() - 60_000;
  return { wallet, market: "SOL", side: "buy", units: 0.5, limitPrice: 60, notBefore: start, notAfter: start + 1_200_000, mode: "sign", reduceOnly: false, ...change };
};

function serve(options: object = {}) {
  let hashes = 0;
  const server = relay(token, async () => ({ markets: [{ symbol: "SOL", mark_price: 60 }] }), {
    testVenue: venue,
    // every call is a new blockhash, as on a live network
    blockhash: async () => ({ blockhash: [NONCE, MOVED][hashes++ % 2], lastValidBlockHeight: 100n }),
    chainTime: async () => Math.floor(Date.now() / 1000),
    ...options,
  }).listen(0);
  const base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  const call = async (method: string, path: string, body?: unknown) => {
    const res = await fetch(base + path, { method, headers: { authorization: `Bearer ${token}` }, body: body ? JSON.stringify(body) : undefined });
    return { status: res.status, body: (await res.json()) as any };
  };
  const put = (body: object) => call("PUT", `/v1/rows/${ID}`, body);
  const key = () => new URL(server.rows.list()[0].link).searchParams.get("k")!;
  return { server, call, put, key };
}

/** The durable nonce a served transaction uses, or null when it only has a blockhash. */
function durable(base64: string) {
  const { messageBytes } = getTransactionDecoder().decode(getBase64Encoder().encode(base64));
  const compiled = getCompiledTransactionMessageDecoder().decode(messageBytes) as any;
  const first = decompileTransactionMessage(compiled, { lastValidBlockHeight: 0n }).instructions[0];
  return first.programAddress === SYSTEM_PROGRAM_ADDRESS && first.data?.[0] === 4 ? `${first.accounts![0].address} ${compiled.lifetimeToken}` : null;
}

/** The account a served transaction must create, so that it fails once any other has run; or null. */
function creates(base64: string) {
  const { messageBytes } = getTransactionDecoder().decode(getBase64Encoder().encode(base64));
  const compiled = getCompiledTransactionMessageDecoder().decode(messageBytes) as any;
  const ix = decompileTransactionMessage(compiled, { lastValidBlockHeight: 0n }).instructions.find(
    (i) => i.programAddress === SYSTEM_PROGRAM_ADDRESS && i.data?.[0] === 3, // CreateAccountWithSeed
  );
  return ix ? (ix.accounts![1].address as string) : null;
}

// Two transactions for one row are only safe if the network lets at most one of them run:
// the same durable nonce, or both creating the same account.
const atMostOneRuns = (first: string, second: string) =>
  assert.ok(
    (durable(first) !== null && durable(first) === durable(second)) || (creates(first) !== null && creates(first) === creates(second)),
    "two transactions for one row, and both can execute",
  );

test("M1: a second request does not get a second transaction that can also execute", async () => {
  const { server, call, put, key } = serve();
  await put(order(WALLET));
  const pay = () => call("POST", `/pay/${ID}?k=${key()}`, { account: WALLET });
  const first = await pay();
  assert.equal(first.status, 200, first.body.error);
  const second = await pay();
  server.close();
  if (second.status === 200) atMostOneRuns(first.body.transaction, second.body.transaction);
});

test("M1: editing a served row does not offer another transaction beside the first", async () => {
  const { server, call, put, key } = serve();
  await put(order(WALLET));
  const pay = () => call("POST", `/pay/${ID}?k=${key()}`, { account: WALLET });
  const first = await pay();
  assert.equal(first.status, 200, first.body.error);
  const edited = await put(order(WALLET, { units: 0.4 }));
  const second = await pay();
  server.close();
  if (edited.status === 200 && second.status === 200) atMostOneRuns(first.body.transaction, second.body.transaction);
});

/** A pre-signed row the watcher holds, and a network that shows what `chain` says. */
async function presigned(chain: { landed: boolean; statusLag: number }) {
  const owner = await generateKeyPairSigner();
  const rows = rowStore(":memory:", token, "http://relay", 2);
  rows.put(ID, order(owner.address, { mode: "presigned" }), venue, () => 60);
  const nonceAccount = await nonceAddress(owner.address, ID);
  const signed = await signTransaction([owner.keyPair], await buildTransaction(rows.get(ID)!, venue, { nonceAccount, nonce: NONCE }));
  const wire = getBase64EncodedWireTransaction(signed);
  rows.save(ID, "pending", { status: "signed", signed: { wire, nonceAccount, nonce: NONCE, signature: getSignatureFromTransaction(signed) } });
  let asked = 0;
  const visible = () => chain.landed && asked > chain.statusLag;
  const rpc: any = {
    getSignatureStatuses: () => sends(() => (asked++, { value: [visible() ? { confirmationStatus: "confirmed", err: null } : null] })),
    // the nonce has already moved
    getMultipleAccounts: () => sends(() => ({ context: { slot: 1n }, value: [nonceData(owner.address, MOVED)] })),
    getTransaction: () =>
      sends(() =>
        chain.landed
          ? {
              blockTime: BigInt(Math.floor(Date.now() / 1000)),
              meta: { err: null, logMessages: [`Program ${venue.exchange.programId} invoke [1]`, "Program log: caltab-fill market=SOL side=0 lots=50 ticks=6000"] },
              transaction: [wire, "base64"],
            }
          : null,
      ),
    simulateTransaction: () => sends(() => ({ value: { err: "BlockhashNotFound" } })),
  };
  const passes = async (n: number) => {
    // half a minute of chain time between passes
    for (let i = 0; i < n; i++) await tick(rows, rpc, venue, Math.floor(Date.now() / 1000) + i * 30);
    return rows.get(ID)!.status;
  };
  return { passes };
}

test("M2: a landed order whose status lags behind its nonce ends filled, not cancelled", async () => {
  const { passes } = await presigned({ landed: true, statusLag: 1 });
  assert.equal(await passes(4), "filled");
});

// passes today; keeps a fix for M2 from losing real cancellations
test("M2 guard: a nonce moved with nothing on chain still ends cancelled", async () => {
  const { passes } = await presigned({ landed: false, statusLag: 0 });
  assert.equal(await passes(4), "cancelled");
});

/** A pre-signed row after step 1: its nonce account exists and holds the wallet's deposit. */
async function deposited() {
  const nonceAccount = await nonceAddress(WALLET, ID);
  const account = (address: string) => (address === nonceAccount ? nonceData(WALLET, NONCE) : null);
  const rpc: any = {
    getAccountInfo: (address: string) => sends(() => ({ context: { slot: 1n }, value: account(address) })),
    getMultipleAccounts: (list: string[]) => sends(() => ({ context: { slot: 1n }, value: list.map(account) })),
    getBalance: (address: string) => sends(() => ({ value: account(address)?.lamports ?? 0n })),
    getLatestBlockhash: () => sends(() => ({ value: { blockhash: NONCE, lastValidBlockHeight: 100n } })),
    getMinimumBalanceForRentExemption: () => sends(() => 1_447_680n),
  };
  const app = serve({ rpc });
  await app.put(order(WALLET, { mode: "presigned" }));
  const k = app.key();
  const step = () => app.call("GET", `/sign/${ID}/step?k=${k}`);
  assert.equal((await step()).body.step, "order");
  /** The change is refused, or the page can still return the deposit to the wallet that paid it. */
  const recoverable = async (changed: { status: number }) => {
    const next = await step();
    app.server.close();
    if (changed.status !== 200) return;
    assert.equal(next.status, 200, `the deposit page is gone: ${next.body.error}`);
    assert.equal(next.body.step, "reclaim");
    assert.equal(next.body.row.wallet, WALLET);
    assert.equal(next.body.nonceAccount, nonceAccount);
  };
  return { ...app, recoverable };
}

test("M3: deleting a row does not strand its deposit", async () => {
  const { call, recoverable } = await deposited();
  await recoverable(await call("DELETE", `/v1/rows/${ID}`));
});

test("M3: switching a row to sign-at-time does not strand its deposit", async () => {
  const { put, recoverable } = await deposited();
  await recoverable(await put(order(WALLET)));
});

test("M3: moving a row to another wallet does not strand its deposit", async () => {
  const { put, recoverable } = await deposited();
  await recoverable(await put(order("11111111111111111111111111111112", { mode: "presigned" })));
});
