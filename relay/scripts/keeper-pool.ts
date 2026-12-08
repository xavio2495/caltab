// Creates the keeper's bond pool on devnet and tops it up. Run by hand with the keeper key.
//   KEEPER_KEY_FILE=<key> DUTY_PROGRAM=<id> VENUE_FILE=venue/testnet.json node scripts/keeper-pool.ts
import { readFileSync } from "node:fs";
import {
  address, appendTransactionMessageInstructions, createKeyPairSignerFromBytes, createTransactionMessage, getBase64EncodedWireTransaction,
  getSignatureFromTransaction, setTransactionMessageFeePayerSigner, setTransactionMessageLifetimeUsingBlockhash, signTransactionMessageWithSigners,
} from "@solana/kit";
import { getTransferSolInstruction } from "@solana-program/system";
import { initPool, poolAddress, readPool } from "../src/duty.ts";
import { patientRpc } from "../src/rpc.ts";

const rpc = patientRpc("https://api.devnet.solana.com"); // fixed: devnet only
const keeper = await createKeyPairSignerFromBytes(Uint8Array.from(JSON.parse(readFileSync(process.env.KEEPER_KEY_FILE!, "utf8"))));
const program = address(process.env.DUTY_PROGRAM!);
const venue = address(JSON.parse(readFileSync(process.env.VENUE_FILE!, "utf8")).exchange.programId);
const pool = await poolAddress(program, keeper.address, venue);
const exists = (await rpc.getAccountInfo(pool, { encoding: "base64" }).send()).value;
const TARGET = 500_000_000n; // 0.5 SOL
const { value: balance } = await rpc.getBalance(pool).send();
const instructions = [
  ...(exists ? [] : [initPool(program, keeper, pool, venue, { maxPayout: 50_000_000n, fee: 100_000n, maxReserved: TARGET })]),
  ...(balance < TARGET ? [getTransferSolInstruction({ source: keeper, destination: pool, amount: (TARGET - balance) as never })] : []),
];
if (instructions.length) {
  const { value } = await rpc.getLatestBlockhash().send();
  const message = setTransactionMessageLifetimeUsingBlockhash(value, setTransactionMessageFeePayerSigner(keeper, createTransactionMessage({ version: 0 })));
  const tx = await signTransactionMessageWithSigners(appendTransactionMessageInstructions(instructions, message));
  await rpc.sendTransaction(getBase64EncodedWireTransaction(tx), { encoding: "base64" }).send();
  console.log("sent", getSignatureFromTransaction(tx));
  await new Promise((r) => setTimeout(r, 8000));
}
const account = (await rpc.getAccountInfo(pool, { encoding: "base64", commitment: "confirmed" }).send()).value!;
const p = readPool(Buffer.from(account.data[0], "base64"));
console.log("pool", pool, "lamports", String(account.lamports), "max payout", String(p.maxPayout), "fee", String(p.fee), "max reserved", String(p.maxReserved), "reserved", String(p.reserved));
