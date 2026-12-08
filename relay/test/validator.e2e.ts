import assert from "node:assert/strict";
import { before, test } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";
import {
  fetchNonce,
  getAdvanceNonceAccountInstruction,
  getCreateAccountInstruction,
  getInitializeNonceAccountInstruction,
  getNonceSize,
  SYSTEM_PROGRAM_ADDRESS,
} from "@solana-program/system";
import {
  address,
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
import { buildTransaction, signedForRow, wire, type Row } from "../src/order.ts";
import { describe, differences } from "../src/review.ts";
import { sendIfSimulates } from "../src/send.ts";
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

async function createNonce() {
  const nonceAccount = await generateKeyPairSigner();
  const space = BigInt(getNonceSize());
  const rent = await rpc.getMinimumBalanceForRentExemption(space).send();
  await sendNow([
    getCreateAccountInstruction({ payer: owner, newAccount: nonceAccount, lamports: rent, space, programAddress: SYSTEM_PROGRAM_ADDRESS }),
    getInitializeNonceAccountInstruction({ nonceAccount: nonceAccount.address, nonceAuthority: owner.address }),
  ]);
  const read = async () => (await fetchNonce(rpc, nonceAccount.address, { commitment: "confirmed" })).data.blockhash as string;
  return { nonceAccount: nonceAccount.address, nonce: await read(), read, rent };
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
