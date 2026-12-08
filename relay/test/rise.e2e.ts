import assert from "node:assert/strict";
import { test } from "node:test";
import { SdkLocalnetContext } from "@ellipsis-labs/rise/litesvm";
import { address, getBase64Encoder, getTransactionDecoder, partiallySignTransaction } from "@solana/kit";
import { getNonceDecoder } from "@solana-program/system";
import { describe, differences } from "../src/decode.ts";
import { buildTransaction, signedForRow, wire, type Row, type Venue } from "../src/order.ts";
import { nonceAddress, stepTransaction, type Step } from "../src/steps.ts";

const so = (name: string) => `${process.env.PROGRAMS}/${name}.so`;

test("a durable-nonce row with both time checks fills on Phoenix's own program, only inside its window", async () => {
  const context = await SdkLocalnetContext.builder({ phoenixEternal: so("eternal"), ember: so("ember"), hawkeye: so("hawkeye"), flight: so("flight") })
    .extraProgram({ programId: address("L2TExMFKdjpN9kozasaurPirfHy9P8sbXoAN1qA3S95"), path: so("lighthouse") })
    .extraProgram({ programId: address("Memo4c2pN8afCj432Lb7RMVKi9PbQnnW7ewFFaV3oAH"), path: so("memo") })
    .build();
  const metadata = await context.metadata();
  const taker = context.getActor("taker0");
  const signer = context.getSigner(taker.seed) as any;
  const wallet = taker.pubkey;
  const sol = metadata.markets.get("SOL")!;
  const keys = metadata.keys as any;
  const venue: Venue = {
    exchange: {
      programId: "EtrnLzgbS7nMMy5fbD42kXiUzGg8XQzJ972Xtk1cjWih",
      globalConfig: keys.globalConfig,
      perpAssetMap: keys.perpAssetMap,
      globalTraderIndex: keys.globalTraderIndex,
      activeTraderBuffer: keys.activeTraderBuffer,
    },
    markets: [{ symbol: "SOL", marketPubkey: sol.marketPubkey, splinePubkey: sol.splinePubkey, tickSize: Number(sol.tickSize), baseLotsDecimals: sol.baseLotDecimals, marketStatus: "active" }],
  };

  const vm = context.vm as any;
  const send = async (tx: any) => vm.sendTransaction((await partiallySignTransaction([signer.keyPair], tx)) as any);
  const failed = (r: any) => typeof r.err === "function";
  const why = (r: any) => (failed(r) ? `${r.err()} ${r.meta().logs().slice(-6).join("\n")}` : "");

  // the nonce account, created exactly as the signing page creates it
  const nonceAccount = await nonceAddress(wallet, "0123456789ab");
  const clock = () => vm.getClock();
  const now = Number(clock().unixTimestamp);
  const row: Row = { id: "0123456789ab", wallet, market: "SOL", side: "buy", units: "1", limit: "151", notBefore: now + 100, notAfter: now + 700, reduceOnly: false };
  const setup: Step = { step: "setup", row, venue, nonceAccount, blockhash: vm.latestBlockhash(), lastValidBlockHeight: "1000000", lamports: String(vm.minimumBalanceForRentExemption(80n)) };
  const made = await send(await stepTransaction(setup));
  assert.ok(!failed(made), why(made));
  const nonce = () => getNonceDecoder().decode(vm.getAccount(nonceAccount).data).blockhash as string;

  vm.expireBlockhash(); // a nonce cannot be spent in the block that set it
  const lifetime = { nonceAccount, nonce: nonce() };
  const unsigned = await buildTransaction(row, venue, lifetime);
  assert.deepEqual(differences(await describe(unsigned, venue), row, 0.01), []);
  const signed = wire(await partiallySignTransaction([signer.keyPair], unsigned));
  assert.ok(await signedForRow(signed, row, venue, lifetime));
  const bytes = () => getTransactionDecoder().decode(getBase64Encoder().encode(signed));

  const at = (seconds: number) => {
    const c = clock();
    c.unixTimestamp = BigInt(seconds);
    vm.setClock(c);
  };
  // the same signed bytes, before and after the window: refused by the time check, nothing filled
  for (const t of [row.notBefore - 1, row.notAfter + 1]) {
    at(t);
    const sim = vm.simulateTransaction(bytes());
    assert.ok(failed(sim), "must fail outside the window");
    assert.match(sim.meta().logs().join("\n"), /L2TExMFKdjpN9kozasaurPirfHy9P8sbXoAN1qA3S95 failed/);
  }
  const before = (await context.position(taker, "SOL")).baseLots;
  at(row.notBefore + 1);
  const landed = vm.sendTransaction(bytes());
  assert.ok(!failed(landed), why(landed));
  assert.equal((await context.position(taker, "SOL")).baseLots - before, 100n);
  assert.notEqual(nonce(), lifetime.nonce);
  assert.match(landed.logs().join("\n"), /caltab:0123456789ab/);
  console.log(`compute units ${landed.computeUnitsConsumed()}`);
});
