// Instructions and account layouts of the duty program (guard/).
import { AccountRole, getAddressDecoder, getAddressEncoder, getProgramDerivedAddress, type Address, type Instruction, type TransactionSigner } from "@solana/kit";
import { SYSTEM_PROGRAM_ADDRESS } from "@solana-program/system";

export const DUTY_SIZE = 209n;
export const STATES = ["", "open", "landed", "late", "early", "cancelled", "claimed", "released"] as const;

const concat = (...parts: ArrayLike<number>[]) => new Uint8Array(parts.flatMap((p) => Array.from(p)));
const u64 = (...values: bigint[]) => {
  const b = new Uint8Array(values.length * 8);
  const view = new DataView(b.buffer);
  values.forEach((v, i) => view.setBigUint64(i * 8, BigInt.asUintN(64, v), true));
  return b;
};
const ix = (program: Address, tag: number, accounts: Instruction["accounts"], ...data: Uint8Array[]) => ({ programAddress: program, accounts, data: concat([tag], ...data) });
const w = (address: Address) => ({ address, role: AccountRole.WRITABLE });
const r = (address: Address) => ({ address, role: AccountRole.READONLY });
const sw = (signer: TransactionSigner) => ({ address: signer.address, role: AccountRole.WRITABLE_SIGNER, signer });
const sr = (signer: TransactionSigner) => ({ address: signer.address, role: AccountRole.READONLY_SIGNER, signer });
const pda = async (program: Address, seeds: (string | Uint8Array)[]) => (await getProgramDerivedAddress({ programAddress: program, seeds: seeds as never }))[0];
const bytes = (a: Address) => getAddressEncoder().encode(a) as Uint8Array;

export const poolAddress = (program: Address, keeper: Address, venue: Address) => pda(program, ["pool", bytes(keeper), bytes(venue)]);
export const dutyAddress = (program: Address, nonceAccount: Address, nonce: string) => pda(program, ["duty", bytes(nonceAccount), bytes(nonce as Address)]);

// What a duty binds: the venue, the order's accounts and its bytes.
export const orderHash = async (order: Instruction) =>
  new Uint8Array(await crypto.subtle.digest("SHA-256", concat(bytes(order.programAddress), ...order.accounts!.map((a) => bytes(a.address)), order.data!)));

export const initPool = (program: Address, keeper: TransactionSigner, pool: Address, venue: Address, t: { maxPayout: bigint; fee: bigint; maxReserved: bigint }) =>
  ix(program, 0, [sw(keeper), w(pool), r(SYSTEM_PROGRAM_ADDRESS), r(venue)], u64(t.maxPayout, t.fee, t.maxReserved));
export const withdraw = (program: Address, keeper: TransactionSigner, pool: Address, amount: bigint) => ix(program, 1, [sw(keeper), w(pool)], u64(amount));
export const openDuty = (
  program: Address,
  d: { user: TransactionSigner; keeper: TransactionSigner; pool: Address; duty: Address; nonceAccount: Address; instant: bigint; sla: bigint; payout: bigint; hash: Uint8Array },
) => ix(program, 2, [sw(d.user), sr(d.keeper), w(d.pool), w(d.duty), r(d.nonceAccount), r(SYSTEM_PROGRAM_ADDRESS)], u64(d.instant, d.sla, d.payout), d.hash);
// the venue order, wrapped: its accounts keep their roles
export const land = (program: Address, d: { keeper: TransactionSigner; user: TransactionSigner; pool: Address; duty: Address; order: Instruction }) =>
  ix(program, 3, [sr(d.keeper), sr(d.user), w(d.pool), w(d.duty), r(d.order.programAddress), ...d.order.accounts!.map((a) => (a.address === d.user.address ? { ...a, signer: d.user } : a))], d.order.data as Uint8Array);
export const claim = (program: Address, duty: Address, pool: Address, user: Address, nonceAccount: Address) => ix(program, 4, [w(duty), w(pool), w(user), r(nonceAccount)]);
export const release = (program: Address, duty: Address, pool: Address, nonceAccount: Address) => ix(program, 5, [w(duty), w(pool), r(nonceAccount)]);
export const cancel = (program: Address, duty: Address, pool: Address, nonceAccount: Address, user: TransactionSigner) => ix(program, 6, [w(duty), w(pool), r(nonceAccount), sr(user)]);
export const closeDuty = (program: Address, duty: Address, user: Address) => ix(program, 7, [w(duty), w(user)]);

const view = (d: Uint8Array) => new DataView(d.buffer, d.byteOffset, d.byteLength);

export function readPool(data: Uint8Array) {
  const v = view(data);
  return { keeper: getAddressDecoder().decode(data.subarray(0, 32)), maxPayout: v.getBigUint64(32, true), fee: v.getBigUint64(40, true), maxReserved: v.getBigUint64(48, true), reserved: v.getBigUint64(56, true), venue: getAddressDecoder().decode(data.subarray(64, 96)) };
}
export function readDuty(data: Uint8Array) {
  const v = view(data);
  return {
    state: STATES[data[0]],
    instant: v.getBigInt64(129, true),
    sla: v.getBigInt64(137, true),
    payout: v.getBigUint64(145, true),
    fee: v.getBigUint64(153, true),
    baseLots: v.getBigUint64(193, true),
    quoteLots: v.getBigUint64(201, true),
  };
}
