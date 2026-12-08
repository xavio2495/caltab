// The transactions of a bonded row. The relay builds them, the signing page rebuilds them to compare,
// and the keeper service rebuilds them again before it will sign anything.
import { getAddMemoInstruction } from "@solana-program/memo";
import { getAdvanceNonceAccountInstruction } from "@solana-program/system";
import {
  address,
  appendTransactionMessageInstructions,
  compileTransaction,
  createNoopSigner,
  createTransactionMessage,
  getPublicKeyFromAddress,
  setTransactionMessageFeePayerSigner,
  setTransactionMessageLifetimeUsingBlockhash,
  setTransactionMessageLifetimeUsingDurableNonce,
  verifySignature,
  type Address,
  type Instruction,
  type Transaction,
} from "@solana/kit";
import { cancel, claim, dutyAddress, land, openDuty, orderHash, poolAddress } from "./duty.ts";
import { orderInstruction, type Row, type Venue } from "./order.ts";

export type Bond = { program: string; keeper: string; payout: string; venue: string }; // lamports; venue program
export type Latest = { blockhash: string; lastValidBlockHeight: string | bigint };

const MAX_SLA = 3600;
// the window the keeper is bound to: from the row's start, for as long as the row asks, at most an hour
export const sla = (row: Row) => Math.min(row.notAfter - row.notBefore, MAX_SLA);

export async function accounts(row: Row, bond: Bond, nonceAccount: Address, nonce: string) {
  const program = address(bond.program);
  return { program, keeper: address(bond.keeper), pool: await poolAddress(program, address(bond.keeper), address(bond.venue)), duty: await dutyAddress(program, nonceAccount, nonce) };
}

const onBlockhash = (payer: string, latest: Latest, instructions: Instruction[]) => {
  const message = setTransactionMessageLifetimeUsingBlockhash(
    { blockhash: latest.blockhash as never, lastValidBlockHeight: BigInt(latest.lastValidBlockHeight) },
    setTransactionMessageFeePayerSigner(createNoopSigner(address(payer)), createTransactionMessage({ version: 0 })),
  );
  return compileTransaction(appendTransactionMessageInstructions(instructions, message));
};

// Opens the duty. The user pays the fee and rent; the keeper's signature is its acceptance.
export async function openTransaction(row: Row, venue: Venue, bond: Bond, nonceAccount: Address, nonce: string, latest: Latest) {
  const a = await accounts(row, bond, nonceAccount, nonce);
  const order = await orderInstruction(row, venue, true);
  return onBlockhash(row.wallet, latest, [
    openDuty(a.program, {
      user: createNoopSigner(address(row.wallet)),
      keeper: createNoopSigner(a.keeper),
      pool: a.pool,
      duty: a.duty,
      nonceAccount,
      instant: BigInt(row.notBefore),
      sla: BigInt(sla(row)),
      payout: BigInt(bond.payout),
      hash: await orderHash(order),
    }),
  ]);
}

// The order itself, signed ahead. The keeper pays its fee and so must sign it before it can run.
export async function landTransaction(row: Row, venue: Venue, bond: Bond, nonceAccount: Address, nonce: string) {
  const a = await accounts(row, bond, nonceAccount, nonce);
  const user = createNoopSigner(address(row.wallet));
  const keeper = createNoopSigner(a.keeper);
  const message = setTransactionMessageLifetimeUsingDurableNonce(
    { nonce: nonce as never, nonceAccountAddress: nonceAccount, nonceAuthorityAddress: user.address },
    setTransactionMessageFeePayerSigner(keeper, createTransactionMessage({ version: 0 })),
  );
  return compileTransaction(
    appendTransactionMessageInstructions(
      [land(a.program, { keeper, user, pool: a.pool, duty: a.duty, order: await orderInstruction(row, venue, true) }), getAddMemoInstruction({ memo: `caltab:${row.id}` })],
      message,
    ),
  );
}

export async function cancelTransaction(row: Row, bond: Bond, nonceAccount: Address, nonce: string, latest: Latest) {
  const a = await accounts(row, bond, nonceAccount, nonce);
  const user = createNoopSigner(address(row.wallet));
  return onBlockhash(row.wallet, latest, [
    getAdvanceNonceAccountInstruction({ nonceAccount, nonceAuthority: user }),
    cancel(a.program, a.duty, a.pool, nonceAccount, user),
  ]);
}

export async function claimTransaction(row: Row, bond: Bond, nonceAccount: Address, nonce: string, latest: Latest) {
  const a = await accounts(row, bond, nonceAccount, nonce);
  return onBlockhash(row.wallet, latest, [claim(a.program, a.duty, a.pool, address(row.wallet), nonceAccount)]);
}

// True if `tx` is exactly `expected` and carries `signer`'s valid signature over it.
export async function carries(tx: Transaction, expected: Transaction, signer: string) {
  const a = new Uint8Array(tx.messageBytes);
  const b = new Uint8Array(expected.messageBytes);
  if (a.length !== b.length || a.some((x, i) => x !== b[i])) return false;
  const signature = tx.signatures[signer as Address];
  return Boolean(signature) && verifySignature(await getPublicKeyFromAddress(address(signer)), signature!, tx.messageBytes);
}
