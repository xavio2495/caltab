// Creates the testnet venue's markets, or reposts their prices, from Phoenix's public marks.
// Run by hand with the devnet venue key; the relay never sees that key.
//   node scripts/devnet-venue.ts <program id> <venue file> [SOL,GOLD,...]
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
import { patientRpc } from "../src/rpc.ts";
import { createMarketInstructions, MARKET_SIZE, setPriceInstruction, testVenue } from "../src/testvenue.ts";

const [programArg, file, list = "SOL,BTC,ETH,GOLD,SPY,EURUSD"] = process.argv.slice(2);
if (!programArg || !file) throw new Error("usage: devnet-venue.ts <program id> <venue file> [markets]");
const rpc = patientRpc("https://api.devnet.solana.com"); // fixed: this script only ever writes to devnet
const keyFile = `${homedir()}/.cache/caltab-keys/deployer.json`;
const authority = await createKeyPairSignerFromBytes(Uint8Array.from(JSON.parse(readFileSync(keyFile, "utf8"))));
const programId = address(programArg);

async function send(instructions: Instruction[]) {
  const { value } = await rpc.getLatestBlockhash().send();
  let message: any = setTransactionMessageFeePayerSigner(authority, createTransactionMessage({ version: 0 }));
  message = setTransactionMessageLifetimeUsingBlockhash(value, message);
  const tx = await signTransactionMessageWithSigners(appendTransactionMessageInstructions(instructions, message) as typeof message);
  await rpc.sendTransaction(getBase64EncodedWireTransaction(tx), { encoding: "base64" }).send();
  const signature = getSignatureFromTransaction(tx);
  for (let i = 0; i < 60; i++) {
    const [s] = (await rpc.getSignatureStatuses([signature]).send()).value;
    if (s?.err) throw new Error(`failed: ${signature}`);
    if (s && s.confirmationStatus !== "processed") return signature;
    await sleep(1000);
  }
  throw new Error(`not confirmed: ${signature}`);
}

const phoenix = async (path: string) => (await fetch(`https://perp-api.phoenix.trade${path}`)).json() as Promise<any>;
const [snapshot, stats] = await Promise.all([phoenix("/v1/exchange/snapshot"), phoenix("/v1/markets/stats/latest")]);
const known: any[] = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")).markets : [];
const markets = [];

for (const symbol of list.split(",")) {
  const m: any = Object.values(snapshot.markets).find((x: any) => x.symbol === symbol);
  const mark = stats.markets.find((s: any) => s.symbol === symbol)?.mark_price;
  if (!m || !(mark > 0)) throw new Error(`no market or mark for ${symbol}`);
  const ticks = BigInt(Math.round((mark * 1e6) / (m.tickSize * 10 ** m.baseLotsDecimals)));
  let marketPubkey = known.find((x) => x.symbol === symbol)?.marketPubkey;
  if (marketPubkey) await send([setPriceInstruction(programId, authority, address(marketPubkey), ticks)]);
  else {
    const market = await generateKeyPairSigner();
    const rent = await rpc.getMinimumBalanceForRentExemption(MARKET_SIZE).send();
    await send(createMarketInstructions(programId, authority, market, rent, ticks));
    marketPubkey = market.address;
  }
  markets.push({ symbol, marketPubkey, tickSize: m.tickSize, baseLotsDecimals: m.baseLotsDecimals });
  console.log(symbol, mark);
  writeFileSync(file, JSON.stringify(await testVenue(programId, [...markets, ...known.filter((x) => !markets.some((y) => y.symbol === x.symbol))]), null, 1) + "\n");
}
