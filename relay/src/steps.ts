// The three things a pre-signed row asks a wallet to sign. The relay builds them, and the signing page
// rebuilds and decodes the same bytes before it will hand them to a wallet.
import {
  getAdvanceNonceAccountInstruction,
  getCreateAccountWithSeedInstruction,
  getInitializeNonceAccountInstruction,
  getNonceSize,
  getWithdrawNonceAccountInstruction,
  SYSTEM_PROGRAM_ADDRESS,
} from "@solana-program/system";
import {
  address,
  appendTransactionMessageInstructions,
  compileTransaction,
  createAddressWithSeed,
  createNoopSigner,
  createTransactionMessage,
  setTransactionMessageFeePayerSigner,
  setTransactionMessageLifetimeUsingBlockhash,
  type Address,
  type Blockhash,
} from "@solana/kit";
import { describe, differences } from "./decode.ts";
import { onceAddress, refundInstruction } from "./once.ts";
import { buildTransaction, type Row, type Venue } from "./order.ts";

const MAX_DEPOSIT = 2_000_000n; // lamports; a nonce account's rent is about 1.45 million

export type Step = {
  step: "setup" | "order" | "cancel" | "reclaim" | "refund" | "done";
  row: Row;
  venue: Venue;
  nonceAccount: Address;
  nonce?: string;
  blockhash?: string;
  lastValidBlockHeight?: string;
  lamports?: string;
};

const seed = (rowId: string) => `caltab:${rowId}`;

// Derived from the wallet, so creating it needs no key besides the wallet's.
export const nonceAddress = (wallet: string, rowId: string) =>
  createAddressWithSeed({ baseAddress: address(wallet), programAddress: SYSTEM_PROGRAM_ADDRESS, seed: seed(rowId) });

export async function stepTransaction(s: Step) {
  if (s.step === "order") return buildTransaction(s.row, s.venue, { nonceAccount: s.nonceAccount, nonce: s.nonce! });
  const owner = createNoopSigner(address(s.row.wallet));
  const instructions =
    s.step === "refund"
      ? [await refundInstruction(s.row.wallet, s.row.id, BigInt(s.lamports!))]
      : s.step === "setup"
      ? [
          getCreateAccountWithSeedInstruction({
            payer: owner,
            newAccount: s.nonceAccount,
            baseAccount: owner,
            base: owner.address,
            seed: seed(s.row.id),
            amount: BigInt(s.lamports!),
            space: BigInt(getNonceSize()),
            programAddress: SYSTEM_PROGRAM_ADDRESS,
          }),
          getInitializeNonceAccountInstruction({ nonceAccount: s.nonceAccount, nonceAuthority: owner.address }),
        ]
      : s.step === "cancel"
        ? [getAdvanceNonceAccountInstruction({ nonceAccount: s.nonceAccount, nonceAuthority: owner })]
        : // the whole balance, back to the wallet that paid it; this closes the account
          [getWithdrawNonceAccountInstruction({ nonceAccount: s.nonceAccount, recipientAccount: owner.address, nonceAuthority: owner, withdrawAmount: BigInt(s.lamports!) })];
  const message = setTransactionMessageLifetimeUsingBlockhash(
    { blockhash: s.blockhash as Blockhash, lastValidBlockHeight: BigInt(s.lastValidBlockHeight!) },
    setTransactionMessageFeePayerSigner(owner, createTransactionMessage({ version: 0 })),
  );
  return compileTransaction(appendTransactionMessageInstructions(instructions, message));
}

const same = (a: ArrayLike<number>, b: ArrayLike<number>) => a.length === b.length && Array.prototype.every.call(a, (x: number, i: number) => x === b[i]);

// What to show, and the bytes to sign. `bytes` is null whenever anything is off, so there is nothing to sign.
export async function plan(s: Step, offered: Uint8Array | null = null) {
  const lines: [string, string, string][] = [];
  const problems: string[] = [];
  const title = { setup: "Step 1: create the order's nonce account", order: "Step 2: sign the order", cancel: "Cancel the order", reclaim: "Get your deposit back", refund: "Get your deposit back", done: "Nothing to sign" }[s.step];
  if (s.step === "done") return { title, lines, problems, bytes: null };

  const expected = await stepTransaction(s);
  const messageBytes = offered ?? new Uint8Array(expected.messageBytes);
  if (!same(messageBytes, expected.messageBytes)) problems.push("bytes differ from this step");
  const derived = s.step === "refund" ? onceAddress : nonceAddress;
  if (s.nonceAccount !== (await derived(s.row.wallet, s.row.id))) problems.push("nonce account");

  if (s.step === "order") {
    const view = await describe({ ...expected, messageBytes: messageBytes as never }, s.venue).catch((e: Error) => void problems.push(e.message));
    const market = s.venue.markets.find((m) => m.symbol === s.row.market)!;
    if (view) {
      problems.push(...differences(view, s.row, (market.tickSize * 10 ** market.baseLotsDecimals) / 1e6));
      const utc = (t: number) => new Date(t * 1000).toISOString();
      for (const [label, key] of [["Market", "market"], ["Side", "side"], ["Units", "units"], ["Limit (USD)", "limit"], ["Reduce only", "reduceOnly"], ["Wallet", "wallet"]] as const)
        lines.push([label, String(s.row[key]), String(view[key])]);
      lines.push(["Not before", utc(s.row.notBefore), utc(view.notBefore)], ["Not after", utc(s.row.notAfter), utc(view.notAfter)]);
    }
  } else {
    lines.push(["Wallet", s.row.wallet, s.row.wallet], [s.step === "refund" ? "Run-once account" : "Nonce account", "yours, for this row", s.nonceAccount]);
    if (s.step === "setup") {
      if (BigInt(s.lamports!) > MAX_DEPOSIT) problems.push("deposit is too large");
      lines.push(["Deposit (SOL)", "refundable rent", String(Number(s.lamports) / 1e9)]);
    } else if (s.step === "cancel") lines.push(["Effect", "cancel", "the signed order can never be sent"]);
    else lines.push(["Returned to you (SOL)", "the account's whole balance", String(Number(s.lamports) / 1e9)]);
  }
  return { title, lines, problems, bytes: problems.length ? null : new Uint8Array(expected.messageBytes) };
}
