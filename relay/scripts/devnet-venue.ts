// Posts Phoenix's public marks to the testnet venue; creates any market asked for that does not exist
// yet. Runs apart from the relay, which never sees the venue key. It runs once and exits, or, with
// PRICER_SERVE=1, listens on PORT and runs once for each POST (keep that behind a sign-in).
//   VENUE_KEY_FILE=<key file> node scripts/devnet-venue.ts <venue file> [markets to add] [program id]
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import {
  address,
  appendTransactionMessageInstructions,
  createKeyPairSignerFromBytes,
  createTransactionMessage,
  generateKeyPairSigner,
  getBase64EncodedWireTransaction,
  getSignatureFromTransaction,
  setTransactionMessageFeePayerSigner,
  setTransactionMessageLifetimeUsingBlockhash,
  signTransactionMessageWithSigners,
  type Instruction,
} from "@solana/kit";
import { setTimeout as sleep } from "node:timers/promises";
import { onCall } from "../src/on-call.ts";
import { patientRpc } from "../src/rpc.ts";
import { createMarketInstructions, MARKET_SIZE, setPriceInstruction, testVenue } from "../src/testvenue.ts";

const [file, list, programArg] = process.argv.slice(2);
if (!file) throw new Error("usage: devnet-venue.ts <venue file> [markets to add] [program id]");
const rpc = patientRpc("https://api.devnet.solana.com"); // fixed: this script only ever writes to devnet
const keyFile = process.env.VENUE_KEY_FILE || `${homedir()}/.cache/caltab-keys/deployer.json`;
const authority = await createKeyPairSignerFromBytes(Uint8Array.from(JSON.parse(readFileSync(keyFile, "utf8"))));
const read = () => (existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : null);
const programId = address(programArg ?? read()?.exchange.programId);

async function send(instructions: Instruction[], abortSignal: AbortSignal) {
  const { value } = await rpc.getLatestBlockhash().send({ abortSignal });
  let message: any = setTransactionMessageFeePayerSigner(authority, createTransactionMessage({ version: 0 }));
  message = setTransactionMessageLifetimeUsingBlockhash(value, message);
  const tx = await signTransactionMessageWithSigners(appendTransactionMessageInstructions(instructions, message) as typeof message);
  await rpc.sendTransaction(getBase64EncodedWireTransaction(tx), { encoding: "base64" }).send({ abortSignal });
  const signature = getSignatureFromTransaction(tx);
  for (let i = 0; i < 60; i++) {
    const [s] = (await rpc.getSignatureStatuses([signature]).send({ abortSignal })).value;
    if (s?.err) throw new Error(`failed: ${signature}`);
    if (s && s.confirmationStatus !== "processed") return signature;
    await sleep(1000, undefined, { signal: abortSignal });
  }
  throw new Error(`not confirmed: ${signature}`);
}

const phoenix = async (path: string, signal: AbortSignal) => (await fetch(`https://perp-api.phoenix.trade${path}`, { signal })).json() as Promise<any>;

async function post() {
  // one limit over the whole run, so a hung call cannot leave later ones answered "already running"
  const deadline = AbortSignal.timeout(50_000);
  const venue = read();
  const [snapshot, stats] = await Promise.all([phoenix("/v1/exchange/snapshot", deadline), phoenix("/v1/markets/stats/latest", deadline)]);
  const known: any[] = venue?.markets ?? [];
  const symbols = [...new Set([...known.map((m) => m.symbol), ...(list?.split(",") ?? [])])];

  const reprice: Instruction[] = [];
  const created = [];
  for (const symbol of symbols) {
    const m: any = Object.values(snapshot.markets).find((x: any) => x.symbol === symbol);
    const mark = stats.markets.find((s: any) => s.symbol === symbol)?.mark_price;
    if (!m || !(mark > 0)) throw new Error(`no market or mark for ${symbol}`);
    const ticks = BigInt(Math.round((mark * 1e6) / (m.tickSize * 10 ** m.baseLotsDecimals)));
    const existing = known.find((x) => x.symbol === symbol)?.marketPubkey;
    if (existing) reprice.push(setPriceInstruction(programId, authority, address(existing), ticks));
    else {
      const market = await generateKeyPairSigner();
      const rent = await rpc.getMinimumBalanceForRentExemption(MARKET_SIZE).send({ abortSignal: deadline });
      await send(createMarketInstructions(programId, authority, market, rent, ticks), deadline);
      created.push({ symbol, marketPubkey: market.address, tickSize: m.tickSize, baseLotsDecimals: m.baseLotsDecimals });
      // written after each one, so a failed run does not forget a paid-for market
      writeFileSync(file, JSON.stringify(await testVenue(programId, [...known, ...created]), null, 1) + "\n");
    }
    console.log(symbol, mark);
  }
  // all existing markets in one transaction: one signature fee per run
  if (reprice.length) console.log("repriced", await send(reprice, deadline));
}

if (process.env.PRICER_SERVE === "1") onCall(post).listen(Number(process.env.PORT || 8080), () => console.log("pricer waiting for calls"));
else await post();
