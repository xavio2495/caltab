// A pre-signed order: nonce advance, time window guard, the order, a memo receipt.
import { getAddMemoInstruction } from "@solana-program/memo";
import {
  appendTransactionMessageInstructions,
  createTransactionMessage,
  pipe,
  setTransactionMessageFeePayerSigner,
  setTransactionMessageLifetimeUsingDurableNonce,
  type Instruction,
  type Nonce,
  type TransactionSigner,
} from "@solana/kit";
import { getAssertSysvarClockInstruction, IntegerOperator } from "lighthouse-sdk";

export type Guarded = {
  owner: TransactionSigner;
  nonceAccount: Parameters<typeof setTransactionMessageLifetimeUsingDurableNonce>[0]["nonceAccountAddress"];
  nonce: string;
  notBefore: bigint; // Unix seconds, chain clock
  notAfter: bigint;
  order: Instruction[];
  memo: string;
};

// Fails on chain unless notBefore <= clock <= notAfter.
export const windowGuard = (notBefore: bigint, notAfter: bigint) => [
  getAssertSysvarClockInstruction({
    assertion: { __kind: "UnixTimestamp", value: notBefore, operator: IntegerOperator.GreaterThanOrEqual },
  }),
  getAssertSysvarClockInstruction({
    assertion: { __kind: "UnixTimestamp", value: notAfter, operator: IntegerOperator.LessThanOrEqual },
  }),
];

export const guardedMessage = (g: Guarded) =>
  pipe(
    createTransactionMessage({ version: 0 }),
    (m) => setTransactionMessageFeePayerSigner(g.owner, m),
    // Puts AdvanceNonceAccount first.
    (m) =>
      setTransactionMessageLifetimeUsingDurableNonce(
        { nonce: g.nonce as Nonce, nonceAccountAddress: g.nonceAccount, nonceAuthorityAddress: g.owner.address },
        m,
      ),
    (m) =>
      appendTransactionMessageInstructions(
        [...windowGuard(g.notBefore, g.notAfter), ...g.order, getAddMemoInstruction({ memo: g.memo })],
        m,
      ),
  );
