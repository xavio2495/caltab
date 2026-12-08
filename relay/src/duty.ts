// Instructions and account layouts of the duty program (guard/).
import { createHash } from "node:crypto";
import { AccountRole, getAddressDecoder, getAddressEncoder, getProgramDerivedAddress, type Address, type Instruction, type TransactionSigner } from "@solana/kit";
import { SYSTEM_PROGRAM_ADDRESS } from "@solana-program/system";

export const STATES = ["", "open", "landed", "late", "early", "cancelled", "claimed", "released"] as const;

const u64 = (...values: bigint[]) => {
  const b = Buffer.alloc(values.length * 8);
  values.forEach((v, i) => b.writeBigInt64LE(v, i * 8));
  return b;
};
const ix = (program: Address, tag: number, accounts: Instruction["accounts"], ...data: Uint8Array[]) => ({ programAddress: program, accounts, data: new Uint8Array(Buffer.concat([Buffer.from([tag]), ...data])) });
const w = (address: Address) => ({ address, role: AccountRole.WRITABLE });
const r = (address: Address) => ({ address, role: AccountRole.READONLY });
const sw = (signer: TransactionSigner) => ({ address: signer.address, role: AccountRole.WRITABLE_SIGNER, signer });
const sr = (signer: TransactionSigner) => ({ address: signer.address, role: AccountRole.READONLY_SIGNER, signer });
const pda = async (program: Address, seeds: (string | Uint8Array)[]) => (await getProgramDerivedAddress({ programAddress: program, seeds: seeds as never }))[0];
const bytes = (a: Address) => getAddressEncoder().encode(a) as Uint8Array;

export const poolAddress = (program: Address, keeper: Address) => pda(program, ["pool", bytes(keeper)]);
export const dutyAddress = (program: Address, nonceAccount: Address, nonce: string) => pda(program, ["duty", bytes(nonceAccount), bytes(nonce as Address)]);

// What a duty binds: the venue, the order's accounts and its bytes.
export const orderHash = (order: Instruction) =>
  createHash("sha256").update(bytes(order.programAddress)).update(Buffer.concat(order.accounts!.map((a) => bytes(a.address)))).update(order.data as Uint8Array).digest();

export const initPool = (program: Address, keeper: TransactionSigner, pool: Address, t: { maxPayout: bigint; fee: bigint; maxReserved: bigint }) =>
  ix(program, 0, [sw(keeper), w(pool), r(SYSTEM_PROGRAM_ADDRESS)], u64(t.maxPayout, t.fee, t.maxReserved));
export const withdraw = (program: Address, keeper: TransactionSigner, pool: Address, amount: bigint) => ix(program, 1, [sw(keeper), w(pool)], u64(amount));
export const openDuty = (
  program: Address,
  d: { user: TransactionSigner; keeper: TransactionSigner; pool: Address; duty: Address; nonceAccount: Address; instant: bigint; sla: bigint; payout: bigint; order: Instruction },
) => ix(program, 2, [sw(d.user), sr(d.keeper), w(d.pool), w(d.duty), r(d.nonceAccount), r(SYSTEM_PROGRAM_ADDRESS)], u64(d.instant, d.sla, d.payout), orderHash(d.order));
// the venue order, wrapped: its accounts keep their roles
export const land = (program: Address, d: { keeper: TransactionSigner; user: TransactionSigner; pool: Address; duty: Address; order: Instruction }) =>
  ix(program, 3, [sr(d.keeper), sr(d.user), w(d.pool), w(d.duty), r(d.order.programAddress), ...d.order.accounts!.map((a) => (a.address === d.user.address ? { ...a, signer: d.user } : a))], d.order.data as Uint8Array);
export const claim = (program: Address, duty: Address, pool: Address, user: Address, nonceAccount: Address) => ix(program, 4, [w(duty), w(pool), w(user), r(nonceAccount)]);
export const release = (program: Address, duty: Address, pool: Address, nonceAccount: Address) => ix(program, 5, [w(duty), w(pool), r(nonceAccount)]);
export const cancel = (program: Address, duty: Address, pool: Address, nonceAccount: Address, user: TransactionSigner) => ix(program, 6, [w(duty), w(pool), r(nonceAccount), sr(user)]);
export const closeDuty = (program: Address, duty: Address, user: Address) => ix(program, 7, [w(duty), w(user)]);

export function readPool(data: Uint8Array) {
  const d = Buffer.from(data);
  return { keeper: getAddressDecoder().decode(d.subarray(0, 32)), maxPayout: d.readBigUInt64LE(32), fee: d.readBigUInt64LE(40), maxReserved: d.readBigUInt64LE(48), reserved: d.readBigUInt64LE(56) };
}
export function readDuty(data: Uint8Array) {
  const d = Buffer.from(data);
  return {
    state: STATES[d[0]],
    instant: d.readBigInt64LE(129),
    sla: d.readBigInt64LE(137),
    payout: d.readBigUInt64LE(145),
    fee: d.readBigUInt64LE(153),
    baseLots: d.readBigUInt64LE(193),
    quoteLots: d.readBigUInt64LE(201),
  };
}
