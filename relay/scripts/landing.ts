// How long does a durable-nonce transaction with a fixed priority fee take to land on devnet?
//   node scripts/landing.ts run <key file> <out.jsonl> [sends] [seconds apart]
//   node scripts/landing.ts report <out.jsonl>
// Sends through the public devnet endpoint and, with HELIUS_DEVNET_URL set, through that one too, at
// fee 0 and a small priority fee. Each is sent once and left to the endpoint's own rebroadcasting.
// Devnet cannot be made busy, so this says what quiet devnet does and nothing about congestion.
// Endpoint addresses carry keys: they are never printed, and errors are recorded by kind only.
import { appendFileSync, readFileSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";
import {
  address, appendTransactionMessageInstructions, createKeyPairSignerFromBytes, createSolanaRpc, createTransactionMessage, generateKeyPairSigner,
  getBase64EncodedWireTransaction, getSignatureFromTransaction, setTransactionMessageFeePayerSigner, setTransactionMessageLifetimeUsingBlockhash,
  setTransactionMessageLifetimeUsingDurableNonce, signTransactionMessageWithSigners, type Instruction, type KeyPairSigner,
} from "@solana/kit";
import { fetchNonce, getAdvanceNonceAccountInstruction, getCreateAccountInstruction, getInitializeNonceAccountInstruction, getNonceSize, getWithdrawNonceAccountInstruction, SYSTEM_PROGRAM_ADDRESS } from "@solana-program/system";
import { summary } from "./landing-report.ts";
import { devnetOnly } from "./devnet-only.ts";

const FEES = [0, 10_000]; // micro-lamports a compute unit
const GIVE_UP_MS = 90_000;

// SetComputeUnitPrice
const price = (microLamports: number): Instruction => {
  const data = new Uint8Array(9);
  data[0] = 3;
  new DataView(data.buffer).setBigUint64(1, BigInt(microLamports), true);
  return { programAddress: address("ComputeBudget111111111111111111111111111111"), data };
};
const kind = (e: unknown) => `${(e as Error).name}${(e as any)?.context?.statusCode ? ` ${(e as any).context.statusCode}` : ""}`;

async function run(keyFile: string, out: string, sends: number, apart: number) {
  const payer = await createKeyPairSignerFromBytes(Uint8Array.from(JSON.parse(readFileSync(keyFile, "utf8"))));
  const endpoints: [string, string][] = [["public", "https://api.devnet.solana.com"]];
  if (process.env.HELIUS_DEVNET_URL) endpoints.push(["helius", process.env.HELIUS_DEVNET_URL]);
  // before anything is signed: a mainnet address here would spend real SOL from the key file
  await devnetOnly(endpoints);
  const home = createSolanaRpc(endpoints.at(-1)![1]);

  const confirmed = async (signature: any) => {
    for (let i = 0; i < 60; i++) {
      const [s] = (await home.getSignatureStatuses([signature]).send()).value;
      if (s && s.confirmationStatus !== "processed") return s;
      await sleep(1000);
    }
    throw new Error("setup transaction not confirmed");
  };
  const setup = async (instructions: Instruction[]) => {
    const { value } = await home.getLatestBlockhash().send();
    let m: any = setTransactionMessageFeePayerSigner(payer, createTransactionMessage({ version: 0 }));
    m = setTransactionMessageLifetimeUsingBlockhash(value, appendTransactionMessageInstructions(instructions, m) as any);
    const tx = await signTransactionMessageWithSigners(m);
    await home.sendTransaction(getBase64EncodedWireTransaction(tx), { encoding: "base64" }).send();
    await confirmed(getSignatureFromTransaction(tx));
  };

  // one nonce account for each endpoint and fee
  const cells: { name: string; rpc: ReturnType<typeof createSolanaRpc>; fee: number; nonce: KeyPairSigner }[] = [];
  const rent = await home.getMinimumBalanceForRentExemption(BigInt(getNonceSize())).send();
  for (const [name, url] of endpoints)
    for (const fee of FEES) {
      const nonce = await generateKeyPairSigner();
      await setup([
        getCreateAccountInstruction({ payer, newAccount: nonce, lamports: rent, space: BigInt(getNonceSize()), programAddress: SYSTEM_PROGRAM_ADDRESS }),
        getInitializeNonceAccountInstruction({ nonceAccount: nonce.address, nonceAuthority: payer.address }),
      ]);
      cells.push({ name, rpc: createSolanaRpc(url), fee, nonce });
    }

  for (let i = 0; i < sends; i++) {
    const cell = cells[i % cells.length];
    const record: Record<string, unknown> = { at: new Date().toISOString(), endpoint: cell.name, fee: cell.fee };
    try {
      const { data } = await fetchNonce(home, cell.nonce.address, { commitment: "confirmed" });
      let m: any = setTransactionMessageFeePayerSigner(payer, createTransactionMessage({ version: 0 }));
      m = appendTransactionMessageInstructions([price(cell.fee)], m);
      m = setTransactionMessageLifetimeUsingDurableNonce({ nonce: data.blockhash as never, nonceAccountAddress: cell.nonce.address, nonceAuthorityAddress: payer.address }, m);
      const tx = await signTransactionMessageWithSigners(m);
      const from = await cell.rpc.getSlot({ commitment: "processed" }).send();
      const started = Date.now();
      await cell.rpc.sendTransaction(getBase64EncodedWireTransaction(tx), { encoding: "base64", skipPreflight: true }).send();
      record.landed = false;
      while (Date.now() - started < GIVE_UP_MS) {
        await sleep(400);
        const [s] = (await home.getSignatureStatuses([getSignatureFromTransaction(tx)]).send()).value;
        if (!s) continue;
        Object.assign(record, { landed: !s.err, slots: Number(s.slot - from), ms: Date.now() - started });
        break;
      }
      if (record.landed) await confirmed(getSignatureFromTransaction(tx));
    } catch (e) {
      record.error = kind(e);
    }
    appendFileSync(out, JSON.stringify(record) + "\n");
    await sleep(apart * 1000);
  }

  // the deposits come back
  for (const { nonce } of cells)
    await setup([getWithdrawNonceAccountInstruction({ nonceAccount: nonce.address, recipientAccount: payer.address, nonceAuthority: payer, withdrawAmount: rent })]).catch((e) => console.error(kind(e)));
  console.log(summary(readFileSync(out, "utf8")));
}

const [what, a, b, c, d] = process.argv.slice(2);
if (what === "report" && a) console.log(summary(readFileSync(a, "utf8")));
else if (what === "run" && a && b) await run(a, b, Number(c || 300), Number(d || 40)).catch((e) => { console.error((e as Error).message.startsWith("not devnet") ? (e as Error).message : kind(e)); process.exit(1); });
else throw new Error("usage: landing.ts run <key file> <out.jsonl> [sends] [seconds apart] | report <out.jsonl>");
