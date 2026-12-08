// One order transaction: (nonce advance,) time window guard, the order, a memo receipt.
import { getAddMemoInstruction } from "@solana-program/memo";
import {
  appendTransactionMessageInstructions,
  createTransactionMessage,
  setTransactionMessageFeePayerSigner,
  setTransactionMessageLifetimeUsingBlockhash,
  setTransactionMessageLifetimeUsingDurableNonce,
  type Address,
  type Blockhash,
  type Instruction,
  type Nonce,
  type TransactionSigner,
} from "@solana/kit";
import { getAssertSysvarClockInstruction, IntegerOperator } from "lighthouse-sdk";

// A durable nonce keeps signed bytes valid until the nonce moves; a blockhash is for signing now.
export type Lifetime = { nonceAccount: Address; nonce: string } | { blockhash: string; lastValidBlockHeight: bigint };

export type Guarded = {
  owner: TransactionSigner;
  lifetime: Lifetime;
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

export function guardedMessage(g: Guarded) {
  const base = setTransactionMessageFeePayerSigner(g.owner, createTransactionMessage({ version: 0 }));
  const l = g.lifetime;
  const timed =
    "nonce" in l
      ? // Puts AdvanceNonceAccount first.
        setTransactionMessageLifetimeUsingDurableNonce(
          { nonce: l.nonce as Nonce, nonceAccountAddress: l.nonceAccount, nonceAuthorityAddress: g.owner.address },
          base,
        )
      : setTransactionMessageLifetimeUsingBlockhash({ ...l, blockhash: l.blockhash as Blockhash }, base);
  return appendTransactionMessageInstructions(
    [...windowGuard(g.notBefore, g.notAfter), ...g.order, getAddMemoInstruction({ memo: g.memo })],
    timed,
  );
}
