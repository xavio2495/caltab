// A sign-at-time order can be offered more than once (a second scan, a retry), and each offer is a valid
// transaction. So each also creates one small account whose address comes from the wallet and the row:
// the second one to land fails, because the account is already there. The wallet gets the deposit back
// after the window, when no offered transaction can run any more.
import { getCreateAccountWithSeedInstruction, getTransferSolWithSeedInstruction, SYSTEM_PROGRAM_ADDRESS } from "@solana-program/system";
import { address, createAddressWithSeed, createNoopSigner, lamports } from "@solana/kit";

// above rent exemption for an empty account on every cluster, and the same everywhere so bytes are fixed
export const ONCE_LAMPORTS = 1_000_000n;
export const onceSeed = (rowId: string) => `once:${rowId}`;
export const onceAddress = (wallet: string, rowId: string) =>
  createAddressWithSeed({ baseAddress: address(wallet), programAddress: SYSTEM_PROGRAM_ADDRESS, seed: onceSeed(rowId) });

export async function onceInstruction(wallet: string, rowId: string) {
  const owner = createNoopSigner(address(wallet));
  return getCreateAccountWithSeedInstruction({
    payer: owner,
    newAccount: await onceAddress(wallet, rowId),
    baseAccount: owner,
    base: owner.address,
    seed: onceSeed(rowId),
    amount: ONCE_LAMPORTS,
    space: 0n,
    programAddress: SYSTEM_PROGRAM_ADDRESS,
  });
}

export async function refundInstruction(wallet: string, rowId: string, amount: bigint) {
  const owner = createNoopSigner(address(wallet));
  return getTransferSolWithSeedInstruction({
    source: await onceAddress(wallet, rowId),
    baseAccount: owner,
    destination: owner.address,
    amount: lamports(amount),
    fromSeed: onceSeed(rowId),
    fromOwner: SYSTEM_PROGRAM_ADDRESS,
  });
}
