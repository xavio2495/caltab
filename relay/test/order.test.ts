import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { getTransferSolInstruction } from "@solana-program/system";
import {
  AccountRole,
  address,
  appendTransactionMessageInstruction,
  compileTransaction,
  createNoopSigner,
  decompileTransactionMessage,
  getCompiledTransactionMessageDecoder,
  generateKeyPairSigner,
  partiallySignTransaction,
} from "@solana/kit";
import { describe as describeTx, differences } from "../src/decode.ts";
import { buildTransaction, invalid, matchesRow, orderInstruction, signedForRow, wire, type Row, type Venue } from "../src/order.ts";

const venue: Venue = JSON.parse(readFileSync(new URL("fixtures/venue.json", import.meta.url), "utf8"));
const wallet = (await generateKeyPairSigner()).address;
const row: Row = { id: "r1", wallet, market: "SOL", side: "buy", units: "0.1", limit: "60", notBefore: 1_800_000_000, notAfter: 1_800_000_600, reduceOnly: false };
const blockhash = { blockhash: "4NCYB3kRT8sCNodPNuCZo8VUh4xqpBQxsxed2wd9xaD4", lastValidBlockHeight: 1n };
const durable = { nonceAccount: address("SysvarC1ock11111111111111111111111111111111"), nonce: blockhash.blockhash };

const ALLOWED = [
  "11111111111111111111111111111111",
  "L2TExMFKdjpN9kozasaurPirfHy9P8sbXoAN1qA3S95",
  venue.exchange.programId,
  "MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr",
  "Memo4c2pN8afCj432Lb7RMVKi9PbQnnW7ewFFaV3oAH",
];

test("only allowed programs, one signer, for both lifetimes", async () => {
  for (const lifetime of [blockhash, durable]) {
    const tx = await buildTransaction(row, venue, lifetime);
    const compiled = getCompiledTransactionMessageDecoder().decode(tx.messageBytes);
    const programs = decompileTransactionMessage(compiled).instructions.map((i) => i.programAddress as string);
    assert.deepEqual(programs.filter((p) => !ALLOWED.includes(p)), []);
    assert.equal(programs.length, 5); // nonce advance, or the run-once account
    assert.deepEqual(Object.keys(tx.signatures), [wallet]);
    assert.ok(await matchesRow(wire(tx), row, venue, lifetime));
  }
});

test("order packet carries side, ticks, lots and reduce-only", async () => {
  // data: 8 byte tag, then packet kind, side, optional price in ticks, base lots
  const read = async (r: Row) => {
    const d = Buffer.from((await orderInstruction(r, venue)).data!);
    return { side: d[9], ticks: d.readBigUInt64LE(11), lots: d.readBigUInt64LE(19), hex: d.toString("hex") };
  };
  const buy = await read(row);
  assert.deepEqual([buy.side, buy.ticks, buy.lots], [0, 6000n, 10n]);
  const sell = await read({ ...row, side: "sell", units: "2.5", limit: "58.75" });
  assert.deepEqual([sell.side, sell.ticks, sell.lots], [1, 5875n, 250n]);
  assert.notEqual((await read({ ...row, reduceOnly: true })).hex, buy.hex);
});

test("every altered message byte is refused", async () => {
  const tx = await buildTransaction(row, venue, durable);
  const bytes = Buffer.from(wire(tx), "base64");
  for (let i = 65; i < bytes.length; i++) {
    const bad = Buffer.from(bytes);
    bad[i] ^= 1;
    assert.equal(await matchesRow(bad.toString("base64"), row, venue, durable), false, `byte ${i}`);
  }
});

test("a different row, nonce or an extra transfer is refused", async () => {
  const good = wire(await buildTransaction(row, venue, durable));
  for (const change of [{ units: "0.2" }, { limit: "61" }, { side: "sell" as const }, { market: "GOLD" }, { notAfter: row.notAfter + 1 }, { id: "r2" }, { reduceOnly: true }])
    assert.equal(await matchesRow(good, { ...row, ...change }, venue, durable), false, JSON.stringify(change));
  assert.equal(await matchesRow(good, row, venue, blockhash), false);

  const compiled = getCompiledTransactionMessageDecoder().decode((await buildTransaction(row, venue, blockhash)).messageBytes);
  const drain = appendTransactionMessageInstruction(
    getTransferSolInstruction({ source: createNoopSigner(address(wallet)), destination: address(venue.exchange.perpAssetMap), amount: 1n }),
    decompileTransactionMessage(compiled, { lastValidBlockHeight: 1n }),
  );
  assert.equal(await matchesRow(wire(compileTransaction(drain)), row, venue, blockhash), false);
});

test("random rows build and match themselves", async () => {
  let seed = 7;
  const rand = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
  for (let i = 0; i < 200; i++) {
    const m = venue.markets[rand(venue.markets.length)];
    const r: Row = { ...row, id: `p${i}`, market: m.symbol, side: rand(2) ? "buy" : "sell", units: ((1 + rand(100000)) / 10 ** m.baseLotsDecimals).toFixed(Math.max(0, m.baseLotsDecimals)), limit: ((100 + rand(1_000_000)) / 100).toFixed(2), reduceOnly: !!rand(2) };
    assert.ok(await matchesRow(wire(await buildTransaction(r, venue, durable)), r, venue, durable), JSON.stringify(r));
  }
});

test("only the row's wallet signature over the row's bytes is stored", async () => {
  const owner = await generateKeyPairSigner();
  const mine = { ...row, wallet: owner.address };
  const unsigned = await buildTransaction(mine, venue, durable);
  const signed = wire(await partiallySignTransaction([owner.keyPair], unsigned));
  assert.equal(await signedForRow(signed, mine, venue, durable), true);
  assert.equal(await signedForRow(wire(unsigned), mine, venue, durable), false);
  const forged = Buffer.from(signed, "base64");
  forged[10] ^= 1;
  assert.equal(await signedForRow(forged.toString("base64"), mine, venue, durable), false);
  assert.equal(await signedForRow(signed, { ...mine, units: "5" }, venue, durable), false);
});

test("row rules", () => {
  const ctx = { mark: 60, now: row.notBefore - 10, cap: 1, bandPct: 2 };
  assert.equal(invalid(row, venue, ctx), null);
  const bad: [Partial<Row>, RegExp][] = [
    [{ id: "a b" }, /row id/],
    [{ market: "NOPE" }, /unknown market/],
    [{ side: "long" as never }, /side/],
    [{ units: "0" }, /positive/],
    [{ units: "-1" }, /positive/],
    [{ units: "0.001" }, /step/],
    [{ units: "2" }, /cap/],
    [{ limit: "62" }, /from the mark/],
    [{ limit: "1e3" }, /limit/],
    [{ notAfter: row.notBefore + 299 }, /300/],
    [{ notBefore: row.notBefore - 1000, notAfter: row.notBefore - 100 }, /over/],
  ];
  for (const [change, why] of bad) assert.match(invalid({ ...row, ...change }, venue, ctx) ?? "", why, JSON.stringify(change));
});

test("a builder code routes the order through Flight, and only that exact code passes", async () => {
  const builder = (await generateKeyPairSigner()).address;
  const routed = { ...venue, builder };
  const tx = await buildTransaction(row, routed, durable);
  const view = await describeTx(tx, routed);
  assert.equal(view.builder, builder);
  assert.deepEqual(differences(view, row, 0.01), []);
  assert.ok(await matchesRow(wire(tx), row, routed, durable));
  assert.equal(await matchesRow(wire(tx), row, venue, durable), false);
  await assert.rejects(describeTx(tx, venue), /unexpected instructions/);
  await assert.rejects(describeTx(tx, { ...venue, builder: (await generateKeyPairSigner()).address }), /wrong builder/);
  await assert.rejects(describeTx(await buildTransaction(row, venue, durable), routed), /unexpected instructions/);
});

test("an added SPL transfer or approval is refused", async () => {
  const compiled = getCompiledTransactionMessageDecoder().decode((await buildTransaction(row, venue, blockhash)).messageBytes);
  const token = address("TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA");
  for (const tag of [3, 4]) { // Transfer, Approve
    const ix = { programAddress: token, accounts: [{ address: address(wallet), role: AccountRole.WRITABLE }], data: new Uint8Array([tag, 1, 0, 0, 0, 0, 0, 0, 0]) };
    const bad = compileTransaction(appendTransactionMessageInstruction(ix, decompileTransactionMessage(compiled, { lastValidBlockHeight: 1n })));
    assert.equal(await matchesRow(wire(bad), row, venue, blockhash), false);
    await assert.rejects(describeTx(bad, venue), /unexpected instructions/);
  }
});

test("a sign-at-time transaction carries this row's run-once account, and no other", async () => {
  const view = await describeTx(await buildTransaction(row, venue, blockhash), venue);
  assert.deepEqual(differences(view, row, 0.01), []);
  const compiled = getCompiledTransactionMessageDecoder().decode((await buildTransaction({ ...row, id: "r2" }, venue, blockhash)).messageBytes);
  const message = decompileTransactionMessage(compiled, { lastValidBlockHeight: 1n }) as any;
  const mine = decompileTransactionMessage(getCompiledTransactionMessageDecoder().decode((await buildTransaction(row, venue, blockhash)).messageBytes), { lastValidBlockHeight: 1n }) as any;
  const swapped = { ...mine, instructions: mine.instructions.map((ix: any, i: number) => (i === 2 ? message.instructions[2] : ix)) };
  await assert.rejects(describeTx(compileTransaction(swapped), venue), /run-once/);
  const without = { ...mine, instructions: mine.instructions.filter((_: unknown, i: number) => i !== 2) };
  await assert.rejects(describeTx(compileTransaction(without), venue), /unexpected instructions/);
});

test("the time checks run on Lighthouse's own address, and trailing order bytes are refused", async () => {
  const compiled = getCompiledTransactionMessageDecoder().decode((await buildTransaction(row, venue, durable)).messageBytes);
  const message = decompileTransactionMessage(compiled) as any;
  assert.deepEqual([message.instructions[1].programAddress, message.instructions[2].programAddress], Array(2).fill("L2TExMFKdjpN9kozasaurPirfHy9P8sbXoAN1qA3S95"));
  const padded = { ...message, instructions: message.instructions.map((ix: any, i: number) => (i === 3 ? { ...ix, data: new Uint8Array([...ix.data, 0]) } : ix)) };
  await assert.rejects(describeTx(compileTransaction(padded), venue), /unexpected bytes/);
});
