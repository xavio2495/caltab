import assert from "node:assert/strict";
import { before, test } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";
import {
  fetchNonce,
  getAdvanceNonceAccountInstruction,
  getAuthorizeNonceAccountInstruction,
  getCreateAccountInstruction,
  getInitializeNonceAccountInstruction,
  getTransferSolInstruction,
  getNonceSize,
  SYSTEM_PROGRAM_ADDRESS,
} from "@solana-program/system";
import {
  getTransactionDecoder,
  address,
  type Address,
  appendTransactionMessageInstructions,
  createSolanaRpc,
  createTransactionMessage,
  generateKeyPairSigner,
  getBase64EncodedWireTransaction,
  getSignatureFromTransaction,
  lamports,
  partiallySignTransaction,
  pipe,
  setTransactionMessageFeePayerSigner,
  setTransactionMessageLifetimeUsingBlockhash,
  signTransactionMessageWithSigners,
  type Instruction,
  type KeyPairSigner,
  type Signature,
  type Transaction,
} from "@solana/kit";
import { buildTransaction, orderInstruction, signedForRow, wire, type Row } from "../src/order.ts";
import { describe, differences } from "../src/review.ts";
import { sendIfSimulates } from "../src/send.ts";
import { relay } from "../src/server.ts";
import { keeper } from "../src/keeper.ts";
import { initPool, poolAddress } from "../src/duty.ts";
import { nonceAddress, plan, stepTransaction, type Step } from "../src/steps.ts";
import { onceAddress } from "../src/once.ts";
import { run, tick } from "../src/watch.ts";
import { rowStore } from "../src/rows.ts";
import { createMarketInstructions, MARKET_SIZE, setPriceInstruction, testVenue } from "../src/testvenue.ts";
import { guardedMessage } from "../src/tx.ts";

const rpc = createSolanaRpc(process.env.RPC_URL!);
let owner: KeyPairSigner; // generated in memory, never written anywhere

async function until<T>(what: string, probe: () => Promise<T | undefined | null | false>): Promise<T> {
  for (let i = 0; i < 300; i++) {
    const got = await probe().catch(() => undefined);
    if (got) return got;
    await sleep(200);
  }
  throw new Error(`timed out waiting for ${what}`);
}

const confirmed = (sig: Signature) =>
  until("confirmation", async () => {
    const [s] = (await rpc.getSignatureStatuses([sig]).send()).value;
    return s && s.confirmationStatus !== "processed" ? s : null;
  });

async function send(tx: Transaction, skipPreflight = false) {
  const sig = getSignatureFromTransaction(tx);
  await rpc.sendTransaction(getBase64EncodedWireTransaction(tx), { encoding: "base64", skipPreflight, preflightCommitment: "confirmed" }).send();
  return { sig, err: (await confirmed(sig)).err };
}

async function sendNow(instructions: Instruction[]) {
  const { value } = await rpc.getLatestBlockhash({ commitment: "confirmed" }).send();
  const message = pipe(
    createTransactionMessage({ version: 0 }),
    (m) => setTransactionMessageFeePayerSigner(owner, m),
    (m) => setTransactionMessageLifetimeUsingBlockhash(value, m),
    (m) => appendTransactionMessageInstructions(instructions, m),
  );
  const { err } = await send(await signTransactionMessageWithSigners(message));
  assert.equal(err, null);
}

const chainTime = async () => (await rpc.getBlockTime(await rpc.getSlot({ commitment: "confirmed" }).send()).send()) as bigint;

// With a row id, the account the signing page would create; otherwise a fresh one.
async function createNonce(rowId?: string) {
  const space = BigInt(getNonceSize());
  const rent = await rpc.getMinimumBalanceForRentExemption(space).send();
  let account: Address;
  if (rowId) {
    account = await nonceAddress(owner.address, rowId);
    const latest = (await rpc.getLatestBlockhash({ commitment: "confirmed" }).send()).value;
    const setup = await stepTransaction({ step: "setup", row: { id: rowId, wallet: owner.address } as Row, venue: null as never, nonceAccount: account, lamports: String(rent), blockhash: latest.blockhash, lastValidBlockHeight: String(latest.lastValidBlockHeight) });
    assert.equal((await send((await partiallySignTransaction([owner.keyPair], setup)) as Transaction)).err, null);
  } else {
    const fresh = await generateKeyPairSigner();
    account = fresh.address;
    await sendNow([
      getCreateAccountInstruction({ payer: owner, newAccount: fresh, lamports: rent, space, programAddress: SYSTEM_PROGRAM_ADDRESS }),
      getInitializeNonceAccountInstruction({ nonceAccount: account, nonceAuthority: owner.address }),
    ]);
  }
  const read = async () => (await fetchNonce(rpc, account, { commitment: "confirmed" })).data.blockhash as string;
  return { nonceAccount: account, nonce: await read(), read, rent };
}

// One nonce account per order, and the signed bytes for a window given relative to the chain clock.
async function presign(fromNow: number, toNow: number) {
  const { nonceAccount, nonce, read, rent } = await createNonce();
  const now = await chainTime();
  const tx = await signTransactionMessageWithSigners(
    guardedMessage({
      owner,
      lifetime: { nonceAccount, nonce },
      notBefore: now + BigInt(fromNow),
      notAfter: now + BigInt(toNow),
      order: [], // the venue order goes here
      memo: "caltab row test",
    }),
  );
  return { tx, nonce, read, nonceAccount, rent };
}

const rejected = (p: Promise<unknown>, pattern: RegExp) =>
  assert.rejects(p, (e: any) => pattern.test(`${e.message} ${e.cause?.message} ${JSON.stringify(e.context, (_, v) => (typeof v === "bigint" ? String(v) : v))}`));

before(async () => {
  await until("validator", () => rpc.getHealth().send());
  await until("first slots", async () => (await rpc.getSlot({ commitment: "confirmed" }).send()) > 1n);
  owner = await generateKeyPairSigner();
  const sig = await rpc.requestAirdrop(owner.address, lamports(1_000_000_000n), { commitment: "confirmed" }).send();
  await confirmed(sig);
});

test("in window: lands, spends the nonce, carries the memo", async () => {
  const { tx, nonce, read, rent } = await presign(-30, 600);
  const { sig, err } = await send(tx);
  assert.equal(err, null);
  assert.notEqual(await read(), nonce);
  const landed = await until("transaction", () => rpc.getTransaction(sig, { commitment: "confirmed", encoding: "json", maxSupportedTransactionVersion: 0 }).send());
  const logs = landed.meta!.logMessages!.join("\n");
  assert.match(logs, /caltab row test/);
  console.log(`nonce rent ${rent} lamports; compute units ${landed.meta!.computeUnitsConsumed}; wire bytes ${Buffer.from(getBase64EncodedWireTransaction(tx), "base64").length}`);
  console.log(logs.split("\n").filter((l) => l.includes("consumed")).join("\n"));
  await rejected(send(tx), /already|processed|Blockhash|nonce/i);
});

test("early: preflight refuses and the bytes stay usable", async () => {
  const { tx, nonce, read } = await presign(600, 1200);
  await rejected(send(tx), /simulation failed|custom program error/i);
  assert.equal(await read(), nonce);
});

test("late: preflight refuses", async () => {
  const { tx } = await presign(-1200, -600);
  await rejected(send(tx), /simulation failed|custom program error/i);
});

test("early without preflight: fails on chain and burns the nonce", async () => {
  const { tx, nonce, read } = await presign(600, 1200);
  const { err } = await send(tx, true);
  assert.ok(err);
  assert.notEqual(await read(), nonce);
});

test("the sender never broadcasts an order whose simulation fails", async () => {
  let broadcasts = 0;
  const counting = { ...rpc, simulateTransaction: rpc.simulateTransaction, sendTransaction: (...args: Parameters<typeof rpc.sendTransaction>) => (broadcasts++, rpc.sendTransaction(...args)) };
  for (const [from, to] of [[600, 1200], [-1200, -600]]) {
    const { tx, nonce, read } = await presign(from, to);
    const result = await sendIfSimulates(counting as typeof rpc, getBase64EncodedWireTransaction(tx));
    assert.equal(result.sent, false);
    assert.equal(await read(), nonce);
  }
  assert.equal(broadcasts, 0);
  const { tx } = await presign(-30, 600);
  assert.equal((await sendIfSimulates(counting as typeof rpc, getBase64EncodedWireTransaction(tx))).sent, true);
  assert.equal((await confirmed(getSignatureFromTransaction(tx))).err, null);
  assert.equal(broadcasts, 1);
});

test("cancelled: advancing the nonce kills the stored bytes", async () => {
  const { tx, nonceAccount } = await presign(-30, 600);
  await sendNow([getAdvanceNonceAccountInstruction({ nonceAccount, nonceAuthority: owner })]);
  await rejected(send(tx), /Blockhash not found|BlockhashNotFound|nonce/i);
});

test("a row signed ahead fills on the test venue, and not outside its limit", async () => {
  const programId = address(process.env.VENUE_ID!);
  const market = await generateKeyPairSigner();
  const marketRent = await rpc.getMinimumBalanceForRentExemption(MARKET_SIZE).send();
  await sendNow(createMarketInstructions(programId, owner, market, marketRent, 5900n));
  const venue = await testVenue(programId, [{ symbol: "SOL", marketPubkey: market.address, tickSize: 100, baseLotsDecimals: 2 }]);

  const sign = async (side: "buy" | "sell", limit: string) => {
    const { nonceAccount, nonce, read } = await createNonce();
    const now = Number(await chainTime());
    const row: Row = { id: "0123456789ab", wallet: owner.address, market: "SOL", side, units: "0.5", limit, notBefore: now - 30, notAfter: now + 600, reduceOnly: false };
    const lifetime = { nonceAccount, nonce };
    const unsigned = await buildTransaction(row, venue, lifetime);
    assert.deepEqual(differences(await describe(unsigned, venue), row, 0.01), []);
    const signed = wire(await partiallySignTransaction([owner.keyPair], unsigned));
    assert.ok(await signedForRow(signed, row, venue, lifetime));
    return { signed, nonce, read };
  };

  const under = await sign("buy", "58.5");
  assert.equal((await sendIfSimulates(rpc, under.signed)).sent, false);
  assert.equal(await under.read(), under.nonce);

  const good = await sign("sell", "58.5");
  const result = await sendIfSimulates(rpc, good.signed);
  assert.ok(result.sent);
  assert.equal((await confirmed(result.signature)).err, null);
  const landed = await until("transaction", () => rpc.getTransaction(result.signature, { commitment: "confirmed", encoding: "json", maxSupportedTransactionVersion: 0 }).send());
  const logs = landed.meta!.logMessages!.join("\n");
  assert.match(logs, new RegExp(`caltab-fill market=${market.address} side=1 lots=50 ticks=5900`));
  assert.match(logs, /caltab:0123456789ab/);

  // only the market's authority may move its price
  const stranger = await generateKeyPairSigner();
  await assert.rejects(sendNow([setPriceInstruction(programId, stranger, market.address, 1n)]));
  await sendNow([setPriceInstruction(programId, owner, market.address, 5800n)]);
});

test("the relay stores a signed row, sends it in its window, records the fill, and sees a cancel", async () => {
  const programId = address(process.env.VENUE_ID!);
  const market = await generateKeyPairSigner();
  await sendNow(createMarketInstructions(programId, owner, market, await rpc.getMinimumBalanceForRentExemption(MARKET_SIZE).send(), 5900n));
  const venue = await testVenue(programId, [{ symbol: "SOL", marketPubkey: market.address, tickSize: 100, baseLotsDecimals: 2 }]);
  const token = "t".repeat(32);
  const server = relay(token, async () => ({ markets: [{ symbol: "SOL", mark_price: 59 }] }), { testVenue: venue, rpc }).listen(0);
  const base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  const auth = { authorization: `Bearer ${token}` };

  // puts a row, signs it ahead and hands the bytes to the relay
  async function signedRow(id: string, mode: "presigned" | "sign" = "presigned") {
    const start = Number(await chainTime()) - 30;
    const put = await fetch(`${base}/v1/rows/${id}`, { method: "PUT", headers: auth, body: JSON.stringify({ wallet: owner.address, market: "SOL", side: "buy", units: 0.5, limitPrice: 59.5, notBefore: start * 1000, notAfter: (start + 600) * 1000, mode, reduceOnly: false }) });
    const k = new URL(((await put.json()) as { link: string }).link).searchParams.get("k");
    const row: Row = { id, wallet: owner.address, market: "SOL", side: "buy", units: "0.5", limit: "59.5", notBefore: start, notAfter: start + 600, reduceOnly: false };
    if (mode === "sign") return { row, nonceAccount: undefined };
    const { nonceAccount, nonce } = await createNonce(id);
    const transaction = wire(await partiallySignTransaction([owner.keyPair], await buildTransaction(row, venue, { nonceAccount, nonce })));
    const post = (body: object) => fetch(`${base}/signed/${id}?k=${k}`, { method: "POST", body: JSON.stringify(body) });
    assert.equal((await post({ transaction, nonceAccount, nonce: "11111111111111111111111111111111" })).status, 409);
    assert.equal((await post({ transaction, nonceAccount: owner.address, nonce })).status, 400);
    assert.equal((await post({ transaction, nonceAccount, nonce })).status, 200);
    return { row, nonceAccount };
  }
  const state = async (id: string) => ((await (await fetch(`${base}/v1/rows`, { headers: auth })).json()) as any).rows.find((r: any) => r.id === id);
  // a cancel needs the nonce to look moved for a minute, so those passes move the clock along
  let ahead = 0;
  const settle = (id: string, status: string) => until(status, async () => (await tick(server.rows, rpc, venue, Math.floor(Date.now() / 1000) + (status === "cancelled" ? (ahead += 31) : 0)), (await state(id)).status === status && (await state(id))));

  const first = await signedRow("aaaaaaaaaaaa");
  await tick(server.rows, rpc, venue, first.row.notBefore - 1);
  assert.equal((await state("aaaaaaaaaaaa")).status, "signed");
  const filled = await settle("aaaaaaaaaaaa", "filled");
  assert.deepEqual([filled.fill.price, filled.fill.units], [59, 0.5]);
  assert.equal(filled.fill.url, `https://explorer.solana.com/tx/${filled.fill.signature}?cluster=devnet`);
  assert.equal((await fetch(`${base}/v1/rows/aaaaaaaaaaaa`, { method: "DELETE", headers: auth })).status, 409);

  const second = await signedRow("bbbbbbbbbbbb");
  await sendNow([getAdvanceNonceAccountInstruction({ nonceAccount: second.nonceAccount!, nonceAuthority: owner })]);
  await settle("bbbbbbbbbbbb", "cancelled");

  // a row the wallet signs and sends itself is found by its receipt
  const third = await signedRow("cccccccccccc", "sign");
  const latest = (await rpc.getLatestBlockhash({ commitment: "confirmed" }).send()).value;
  const { err } = await send((await partiallySignTransaction([owner.keyPair], await buildTransaction(third.row, venue, latest))) as Transaction);
  assert.equal(err, null);
  await settle("cccccccccccc", "filled");

  const audit = (await (await fetch(`${base}/v1/rows/aaaaaaaaaaaa/audit`, { headers: auth })).json()) as any;
  assert.equal(audit.matches, true);
  assert.equal(audit.memo, "caltab:aaaaaaaaaaaa");
  assert.deepEqual([audit.order.market, audit.order.side, audit.order.units, audit.order.limitPrice], ["SOL", "buy", 0.5, 59.5]);
  assert.equal((await fetch(`${base}/v1/rows/bbbbbbbbbbbb/audit`, { headers: auth })).status, 404);
  assert.deepEqual(server.rows.positions(owner.address), [{ market: "SOL", size: 1, entry: 59 }]);
  server.close();
});

test("the signing page's three steps work against the relay", async () => {
  const programId = address(process.env.VENUE_ID!);
  const market = await generateKeyPairSigner();
  await sendNow(createMarketInstructions(programId, owner, market, await rpc.getMinimumBalanceForRentExemption(MARKET_SIZE).send(), 5900n));
  const venue = await testVenue(programId, [{ symbol: "SOL", marketPubkey: market.address, tickSize: 100, baseLotsDecimals: 2 }]);
  const token = "t".repeat(32);
  const server = relay(token, async () => ({ markets: [{ symbol: "SOL", mark_price: 59 }] }), { testVenue: venue, rpc }).listen(0);
  const base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  const start = Number(await chainTime()) + 3600;
  const id = "dddddddddddd";
  const put = await fetch(`${base}/v1/rows/${id}`, { method: "PUT", headers: { authorization: `Bearer ${token}` }, body: JSON.stringify({ wallet: owner.address, market: "SOL", side: "buy", units: 0.5, limitPrice: 59.5, notBefore: start * 1000, notAfter: (start + 600) * 1000, mode: "presigned", reduceOnly: false }) });
  const k = new URL(((await put.json()) as { link: string }).link).searchParams.get("k");
  assert.match((await (await fetch(`${base}/r/${id}?k=${k}`)).text()), /Sign ahead, cancel/);
  const reviewed = await (await fetch(`${base}/r/${id}?k=${k}`)).text();
  assert.match(reviewed, /https:\/\/solflare\.com\/ul\/v1\/browse\/http%3A[^"]*sign%2Fdddddddddddd/);
  assert.match(reviewed, /https:\/\/phantom\.com\/ul\/browse\//);
  const shell = await fetch(`${base}/sign/${id}?k=${k}`);
  assert.match(shell.headers.get("content-security-policy")!, /script-src 'self'; connect-src 'self'/);
  assert.doesNotMatch(await shell.text(), /<script(?![^>]*src="\/sign\.js")/);
  assert.equal((await fetch(`${base}/sign.js`)).status, 200);

  const next = async () => (await (await fetch(`${base}/sign/${id}/step?k=${k}`)).json()) as Step;
  // what the page does: plan, sign the passed bytes, post them back
  async function signStep(expected: string) {
    const step = await until(expected, async () => {
      const s = await next();
      return s.step === expected && s;
    });
    const { bytes, problems } = await plan(step);
    assert.deepEqual(problems, []);
    const signed = await partiallySignTransaction([owner.keyPair], { messageBytes: bytes as never, signatures: { [owner.address]: null } });
    const transaction = getBase64EncodedWireTransaction(signed as Transaction);
    const [path, body] = expected === "order"
      ? ["signed", { transaction, nonceAccount: step.nonceAccount, nonce: step.nonce }]
      : ["sign", { transaction, blockhash: step.blockhash, lastValidBlockHeight: step.lastValidBlockHeight }];
    assert.equal((await fetch(`${base}/${path}/${id}?k=${k}`, { method: "POST", body: JSON.stringify(body) })).status, 200, expected);
  }
  await signStep("setup");
  await signStep("order");
  await signStep("cancel");
  let later = start;
  await until("cancelled", async () => (await tick(server.rows, rpc, venue, (later += 31)), server.rows.list().find((r) => r.id === id)!.status === "cancelled"));
  const balance = async () => (await rpc.getBalance(owner.address, { commitment: "confirmed" }).send()).value;
  const before = await balance();
  await signStep("reclaim");
  await until("account closed", async () => (await next()).step === "done");
  // the whole rent comes back, less one signature fee
  assert.equal((await balance()) - before, (await rpc.getMinimumBalanceForRentExemption(BigInt(getNonceSize())).send()) - 5000n);
  server.close();
});

test("twenty rows due together: two reads per pass, and each is sent promptly", async () => {
  const programId = address(process.env.VENUE_ID!);
  const market = await generateKeyPairSigner();
  await sendNow(createMarketInstructions(programId, owner, market, await rpc.getMinimumBalanceForRentExemption(MARKET_SIZE).send(), 5900n));
  const venue = await testVenue(programId, [{ symbol: "SOL", marketPubkey: market.address, tickSize: 100, baseLotsDecimals: 2 }]);
  const store = rowStore(":memory:", "s".repeat(32), "", 100);
  const start = Number(await chainTime()) + 40;
  const ids = Array.from({ length: 20 }, (_, i) => `e${String(i).padStart(11, "0")}`);
  for (const id of ids) {
    store.put(id, { wallet: owner.address, market: "SOL", side: "buy", units: 0.1, limitPrice: 59.5, notBefore: start * 1000, notAfter: (start + 600) * 1000, mode: "presigned", reduceOnly: false }, venue, () => 59);
    const { nonceAccount, nonce } = await createNonce();
    const signedTx = await partiallySignTransaction([owner.keyPair], await buildTransaction(store.get(id)!, venue, { nonceAccount, nonce }));
    store.save(id, "pending", { status: "signed", signed: { wire: wire(signedTx), nonceAccount, nonce, signature: getSignatureFromTransaction(signedTx) } });
  }
  assert.ok(Date.now() / 1000 < start, "setup ran past the window start");

  const calls: Record<string, number> = {};
  const sentAt: number[] = [];
  const counted = new Proxy(rpc, {
    get: (target: any, name: string) => (...args: unknown[]) => {
      calls[name] = (calls[name] ?? 0) + 1;
      if (name === "sendTransaction") sentAt.push(Date.now());
      return target[name](...args);
    },
  }) as typeof rpc;
  await tick(store, counted, venue, start);
  assert.deepEqual([calls.getSignatureStatuses, calls.getMultipleAccounts], [1, 1]);
  // the loop the server runs, from the window start on
  while (store.list().some((r) => r.status !== "filled")) {
    const began = Date.now();
    await tick(store, counted, venue, Math.floor(Date.now() / 1000), false);
    await sleep(Math.max(0, 1000 - (Date.now() - began)));
    assert.ok(Date.now() / 1000 < start + 60, "rows did not fill");
  }
  const first = new Map<number, number>();
  sentAt.slice(0, 20).forEach((t, i) => first.set(i, t - start * 1000));
  assert.ok(Math.max(...first.values()) < 2000);
  console.log(`first sends after window start: ${Math.min(...first.values())}..${Math.max(...first.values())} ms`);
});

test("the websocket brings a wallet-sent fill into the row within two seconds of confirmation", async () => {
  const programId = address(process.env.VENUE_ID!);
  const market = await generateKeyPairSigner();
  await sendNow(createMarketInstructions(programId, owner, market, await rpc.getMinimumBalanceForRentExemption(MARKET_SIZE).send(), 5900n));
  const venue = await testVenue(programId, [{ symbol: "SOL", marketPubkey: market.address, tickSize: 100, baseLotsDecimals: 2 }]);
  const store = rowStore(":memory:", "s".repeat(32), "", 100);
  const start = Number(await chainTime()) - 30;
  // like Helius: the signature list carries no memo
  const noMemo = new Proxy(rpc, {
    get: (target: any, name: string) =>
      name === "getSignaturesForAddress"
        ? (...args: unknown[]) => ({ send: async () => (await target[name](...args).send()).map((s: any) => ({ ...s, memo: null })) })
        : (...args: unknown[]) => target[name](...args),
  }) as typeof rpc;
  const stop = run(store, noMemo, venue, "ws://127.0.0.1:18900");
  const took: number[] = [];
  for (const id of ["f00000000001", "f00000000002", "f00000000003"]) {
    store.put(id, { wallet: owner.address, market: "SOL", side: "buy", units: 0.1, limitPrice: 59.5, notBefore: start * 1000, notAfter: (start + 600) * 1000, mode: "sign", reduceOnly: false }, venue, () => 59);
    await sleep(1500); // let the timer's passes settle, so the notice is what finds the fill
    const latest = (await rpc.getLatestBlockhash({ commitment: "confirmed" }).send()).value;
    const { err } = await send((await partiallySignTransaction([owner.keyPair], await buildTransaction(store.get(id)!, venue, latest))) as Transaction);
    assert.equal(err, null);
    const confirmedAt = Date.now();
    while (store.get(id)!.status !== "filled") {
      assert.ok(Date.now() - confirmedAt < 5000, "not seen");
      await sleep(20);
    }
    took.push(Date.now() - confirmedAt);
  }
  stop();
  console.log(`row filled ${took.join(", ")} ms after confirmation`);
  assert.ok(Math.max(...took) < 2000);
});

test("a sign-at-time row can only run once, and its deposit comes back after the window", async () => {
  const programId = address(process.env.VENUE_ID!);
  const market = await generateKeyPairSigner();
  await sendNow(createMarketInstructions(programId, owner, market, await rpc.getMinimumBalanceForRentExemption(MARKET_SIZE).send(), 5900n));
  const venue = await testVenue(programId, [{ symbol: "SOL", marketPubkey: market.address, tickSize: 100, baseLotsDecimals: 2 }]);
  const now = Number(await chainTime());
  const row: Row = { id: "0a0a0a0a0a0a", wallet: owner.address, market: "SOL", side: "buy", units: "0.5", limit: "59.5", notBefore: now - 30, notAfter: now + 600, reduceOnly: false };
  const offer = async () => {
    const latest = (await rpc.getLatestBlockhash({ commitment: "confirmed" }).send()).value;
    return (await partiallySignTransaction([owner.keyPair], await buildTransaction(row, venue, latest))) as Transaction;
  };
  const first = await offer();
  await sleep(1500); // a later blockhash, as a second scan gets
  const second = await offer();
  assert.notEqual(getSignatureFromTransaction(first), getSignatureFromTransaction(second));
  assert.equal((await send(first)).err, null);
  assert.ok((await send(second, true)).err, "the second offer must fail on chain");
  // the refund, as the signing page builds it
  const latest = (await rpc.getLatestBlockhash({ commitment: "confirmed" }).send()).value;
  const account = await onceAddress(owner.address, row.id);
  const refund: Step = { step: "refund", row, venue, nonceAccount: account, lamports: "1000000", blockhash: latest.blockhash, lastValidBlockHeight: String(latest.lastValidBlockHeight) };
  const { bytes, problems } = await plan(refund);
  assert.deepEqual(problems, []);
  assert.equal((await send((await partiallySignTransaction([owner.keyPair], { messageBytes: bytes as never, signatures: { [owner.address]: null } })) as Transaction)).err, null);
  assert.equal((await rpc.getBalance(account, { commitment: "confirmed" }).send()).value, 0n);
});

test("a tap row stays put until tapped, then fills; a cancelled one cannot be tapped", async () => {
  const programId = address(process.env.VENUE_ID!);
  const market = await generateKeyPairSigner();
  await sendNow(createMarketInstructions(programId, owner, market, await rpc.getMinimumBalanceForRentExemption(MARKET_SIZE).send(), 5900n));
  const venue = await testVenue(programId, [{ symbol: "SOL", marketPubkey: market.address, tickSize: 100, baseLotsDecimals: 2 }]);
  const token = "t".repeat(32);
  const server = relay(token, async () => ({ markets: [{ symbol: "SOL", mark_price: 59 }] }), { testVenue: venue, rpc }).listen(0);
  const base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  const auth = { authorization: `Bearer ${token}` };
  const k = new URL(((await (await fetch(`${base}/v1/quick`, { headers: auth })).json()) as any).url).searchParams.get("k");
  const make = async (id: string) => {
    const start = Number(await chainTime()) - 30;
    await fetch(`${base}/v1/rows/${id}`, { method: "PUT", headers: auth, body: JSON.stringify({ wallet: owner.address, market: "SOL", side: "buy", units: 0.5, limitPrice: 59.5, notBefore: start * 1000, notAfter: (start + 600) * 1000, mode: "tap", reduceOnly: false }) });
    const { nonceAccount, nonce } = await createNonce(id);
    const transaction = wire(await partiallySignTransaction([owner.keyPair], await buildTransaction(server.rows.get(id)!, venue, { nonceAccount, nonce })));
    const key = new URL(server.rows.list().find((r) => r.id === id)!.link!).searchParams.get("k");
    assert.equal((await fetch(`${base}/signed/${id}?k=${key}`, { method: "POST", body: JSON.stringify({ transaction, nonceAccount, nonce }) })).status, 200);
    return nonceAccount;
  };
  await make("eeeeeeeeee01");
  const second = await make("eeeeeeeeee02");
  for (let i = 0; i < 3; i++) await tick(server.rows, rpc, venue);
  assert.equal(server.rows.get("eeeeeeeeee01")!.status, "signed");
  assert.equal((await fetch(`${base}/quick/tap/eeeeeeeeee01?k=${k}`, { method: "POST" })).status, 200);
  await until("filled", async () => (await tick(server.rows, rpc, venue), server.rows.get("eeeeeeeeee01")!.status === "filled"));
  await sendNow([getAdvanceNonceAccountInstruction({ nonceAccount: second, nonceAuthority: owner })]);
  let ahead = Math.floor(Date.now() / 1000);
  await until("cancelled", async () => (await tick(server.rows, rpc, venue, (ahead += 31)), server.rows.get("eeeeeeeeee02")!.status === "cancelled"));
  assert.equal((await fetch(`${base}/quick/tap/eeeeeeeeee02?k=${k}`, { method: "POST" })).status, 409);
  server.close();
});

test("the test venue matches Phoenix on minimum fill and answers with its matching response", async () => {
  const programId = address(process.env.VENUE_ID!);
  const market = await generateKeyPairSigner();
  await sendNow(createMarketInstructions(programId, owner, market, await rpc.getMinimumBalanceForRentExemption(MARKET_SIZE).send(), 5900n));
  const venue = await testVenue(programId, [{ symbol: "SOL", marketPubkey: market.address, tickSize: 100, baseLotsDecimals: 2 }]);
  const row = { id: "r", wallet: owner.address, market: "SOL", side: "buy" as const, units: "0.5", limit: "58", notBefore: 0, notAfter: 1, reduceOnly: false };
  const simulate = async (r: Row, allowNoFill: boolean) => {
    const { value } = await rpc.getLatestBlockhash({ commitment: "confirmed" }).send();
    const message = pipe(
      createTransactionMessage({ version: 0 }),
      (m) => setTransactionMessageFeePayerSigner(owner, m),
      (m) => setTransactionMessageLifetimeUsingBlockhash(value, m),
      async (m) => appendTransactionMessageInstructions([await orderInstruction(r, venue, allowNoFill)], m),
    );
    const tx = await signTransactionMessageWithSigners(await message);
    return (await rpc.simulateTransaction(getBase64EncodedWireTransaction(tx), { encoding: "base64", commitment: "confirmed" }).send()).value;
  };
  assert.ok((await simulate(row, false)).err, "below the price with a minimum: an error");
  const none = await simulate(row, true);
  assert.equal(none.err, null);
  const response = (v: any) => Buffer.from(v.returnData.data[0], "base64");
  assert.ok(!none.returnData || response(none).every((b) => b === 0));
  const buy = response(await simulate({ ...row, limit: "59.5" }, true));
  assert.deepEqual([buy.length, buy.readBigUInt64LE(40), buy.readBigUInt64LE(16)], [64, 50n, 50n * 5900n]);
  const sell = response(await simulate({ ...row, side: "sell", limit: "58" }, false));
  assert.deepEqual([sell.readBigUInt64LE(24), sell.readBigUInt64LE(32)], [50n, 50n * 5900n]);
});

test("bonded rows: the keeper accepts and runs the order; a stopped keeper leaves it unsent and claimable later", async () => {
  const programId = address(process.env.VENUE_ID!);
  const program = address(process.env.DUTY_ID!);
  const market = await generateKeyPairSigner();
  await sendNow(createMarketInstructions(programId, owner, market, await rpc.getMinimumBalanceForRentExemption(MARKET_SIZE).send(), 5900n));
  const venue = await testVenue(programId, [{ symbol: "SOL", marketPubkey: market.address, tickSize: 100, baseLotsDecimals: 2 }]);

  // the keeper's own wallet and pool
  const keeperSigner = await generateKeyPairSigner();
  await confirmed(await rpc.requestAirdrop(keeperSigner.address, lamports(2_000_000_000n), { commitment: "confirmed" }).send());
  const pool = await poolAddress(program, keeperSigner.address, programId);
  const latest = (await rpc.getLatestBlockhash({ commitment: "confirmed" }).send()).value;
  const init = pipe(createTransactionMessage({ version: 0 }), (m) => setTransactionMessageFeePayerSigner(keeperSigner, m), (m) => setTransactionMessageLifetimeUsingBlockhash(latest, m), (m) => appendTransactionMessageInstructions([initPool(program, keeperSigner, pool, programId, { maxPayout: 50_000_000n, fee: 100_000n, maxReserved: 500_000_000n }), getTransferSolInstruction({ source: keeperSigner, destination: pool, amount: lamports(500_000_000n) })], m));
  assert.equal((await send(await signTransactionMessageWithSigners(init))).err, null);

  const keeperToken = "k".repeat(32);
  const service = keeper({ signer: keeperSigner, token: keeperToken, program, payout: 20_000_000n, venue, rpc, maxPerWallet: 2 }).listen(0);
  const keeperUrl = `http://127.0.0.1:${(service.address() as { port: number }).port}`;
  let stopped = false;
  const bonded = {
    program, keeper: keeperSigner.address, payout: "20000000", venue: programId,
    ask: async (path: string, body: object) => {
      if (stopped && path === "/land") throw new Error("keeper is down");
      const res = await fetch(keeperUrl + path, { method: "POST", headers: { authorization: `Bearer ${keeperToken}` }, body: JSON.stringify(body) });
      const data = (await res.json()) as any;
      if (!res.ok) throw Object.assign(new Error(data.error), { status: res.status }); // as the real client does
      return data;
    },
  };
  const token = "t".repeat(32);
  const server = relay(token, async () => ({ markets: [{ symbol: "SOL", mark_price: 59 }] }), { testVenue: venue, rpc, bonded }).listen(0);
  const base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  const auth = { authorization: `Bearer ${token}` };

  // what the signing page does for a bonded row: nonce account, then the bond and the order together
  async function bondRow(id: string, ahead = 12) {
    const start = Number(await chainTime()) + ahead;
    const put = await fetch(`${base}/v1/rows/${id}`, { method: "PUT", headers: auth, body: JSON.stringify({ wallet: owner.address, market: "SOL", side: "buy", units: 0.5, limitPrice: 59.5, notBefore: start * 1000, notAfter: (start + 300) * 1000, mode: "bonded", reduceOnly: false }) });
    assert.equal(put.status, 200, JSON.stringify(await put.clone().json()));
    const k = new URL(((await put.json()) as { link: string }).link).searchParams.get("k");
    await createNonce(id);
    const step = (await (await fetch(`${base}/sign/${id}/step?k=${k}`)).json()) as Step;
    assert.equal(step.step, "bond");
    const planned = (await plan(step)) as { problems: string[]; bytes: Uint8Array; open: Uint8Array; lines: string[][] };
    assert.deepEqual(planned.problems, []);
    assert.ok(planned.lines.some((l) => l[0].startsWith("Paid to you") && l[2] === "0.02"));
    const signedBytes = async (message: Uint8Array) => {
      const n = message[1];
      const blank = new Uint8Array(1 + 64 * n + message.length);
      blank[0] = n;
      blank.set(message, 1 + 64 * n);
      return getBase64EncodedWireTransaction(await partiallySignTransaction([owner.keyPair], getTransactionDecoder().decode(blank)));
    };
    const res = await fetch(`${base}/signed/${id}?k=${k}`, { method: "POST", body: JSON.stringify({ open: await signedBytes(planned.open), landing: await signedBytes(planned.bytes), nonceAccount: step.nonceAccount, nonce: step.nonce, blockhash: step.blockhash, lastValidBlockHeight: step.lastValidBlockHeight }) });
    assert.equal(res.status, 200, JSON.stringify(await res.json()));
    return { k, start, step: async () => (await (await fetch(`${base}/sign/${id}/step?k=${k}`)).json()) as Step };
  }
  const row = (id: string) => server.rows.get(id)!;

  await bondRow("b0b0b0b0b001");
  await until("filled", async () => (await tick(server.rows, rpc, venue, undefined, false, bonded), row("b0b0b0b0b001").status === "filled"));
  assert.deepEqual([row("b0b0b0b0b001").fill!.units, row("b0b0b0b0b001").fill!.price, row("b0b0b0b0b001").duty!.state], [0.5, 59, "landed"]);

  // a keeper that does not send: after the window the row is missed, and the first thing offered is the claim
  stopped = true;
  const second = await bondRow("b0b0b0b0b002");
  await until("window", async () => Number(await chainTime()) >= second.start);
  await tick(server.rows, rpc, venue, undefined, false, bonded);
  assert.equal(row("b0b0b0b0b002").status, "signed");
  // a minute and more past the window, by the clock the watcher is told
  await tick(server.rows, rpc, venue, second.start + 400, false, bonded);
  assert.deepEqual([row("b0b0b0b0b002").status, row("b0b0b0b0b002").duty!.state], ["missed", "open"]);
  // by the chain's own clock the window is still open, so no claim yet: only the deposit would be at stake
  assert.notEqual((await second.step()).step, "claim");

  // D1: the user moves the nonce authority away before the window; the watcher releases at once
  const third = await bondRow("b0b0b0b0b003", 120);
  // two duties of this wallet are now open (the unsent one and this): the keeper takes no third
  await assert.rejects(bondRow("b0b0b0b0b004", 120), /already has 2 bonded orders open/);
  assert.equal(row("b0b0b0b0b004").status, "pending");
  const nonceAccount = await nonceAddress(owner.address, "b0b0b0b0b003");
  const other = await generateKeyPairSigner();
  await sendNow([getAuthorizeNonceAccountInstruction({ nonceAccount, nonceAuthority: owner, newNonceAuthority: other.address })]);
  await until("released", async () => (await tick(server.rows, rpc, venue, undefined, false, bonded), row("b0b0b0b0b003").status === "missed"));
  assert.equal(row("b0b0b0b0b003").duty!.state, "released");
  assert.ok(Number(await chainTime()) < third.start, "released before the window even opened");
  // and with one released there is room again
  await bondRow("b0b0b0b0b005", 120);
  server.close();
  service.close();
});

test("the price guard lets an order run only while Pyth's price is near its limit and fresh", async () => {
  const programId = address(process.env.VENUE_ID!);
  const accounts = [await generateKeyPairSigner(), await generateKeyPairSigner()];
  for (const market of accounts) await sendNow(createMarketInstructions(programId, owner, market, await rpc.getMinimumBalanceForRentExemption(MARKET_SIZE).send(), 5900n));
  // the validator holds stand-in price accounts at Pyth's addresses: SOL's says 59 and is fresh, BTC's is old
  const venue = await testVenue(programId, [
    { symbol: "SOL", marketPubkey: accounts[0].address, tickSize: 100, baseLotsDecimals: 2 },
    { symbol: "BTC", marketPubkey: accounts[1].address, tickSize: 100, baseLotsDecimals: 2 },
  ]);
  const run = async (id: string, market: string, limit: string) => {
    const now = Number(await chainTime());
    await createNonce(id);
    const nonceAccount = await nonceAddress(owner.address, id);
    const row = { id, wallet: owner.address, market, side: "buy" as const, units: "0.1", limit, notBefore: now - 5, notAfter: now + 600, reduceOnly: false, pyth: true };
    const tx = await buildTransaction(row, venue, { nonceAccount, nonce: (await fetchNonce(rpc, nonceAccount, { commitment: "confirmed" })).data.blockhash });
    const wire = getBase64EncodedWireTransaction(await partiallySignTransaction([owner.keyPair], tx));
    const { value } = await rpc.simulateTransaction(wire, { encoding: "base64", sigVerify: true, commitment: "confirmed" }).send();
    return value.err;
  };
  assert.equal(await run("f0f0f0f0f001", "SOL", "59.5"), null);
  // the venue would take a limit of 61.5, but the price is more than 2% under it
  assert.notEqual(await run("f0f0f0f0f002", "SOL", "61.5"), null);
  assert.notEqual(await run("f0f0f0f0f003", "BTC", "59.5"), null);
});
