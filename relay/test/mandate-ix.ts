// Instruction builders for the mandate program, shared by the validator and LiteSVM tests.
import { AccountRole, address, getAddressEncoder, getProgramDerivedAddress, type Address, type Instruction, type KeyPairSigner } from "@solana/kit";
import { SYSTEM_PROGRAM_ADDRESS } from "@solana-program/system";

export const PLACE = Buffer.from([0x5a, 0x76, 0xc0, 0xfc, 0xc0, 0x63, 0x27, 0x91]);
export const Refused = { Terms: 1, Signer: 2, NotThisMandate: 3, Expired: 4, Revoked: 5, Market: 6, Side: 7, NotAnOrder: 8, NoFill: 9, OverOrder: 10, OverDay: 11, OverTotal: 12, NotTheVenue: 13, WrongAccount: 14, Price: 15, Oracle: 16, OffOracle: 17, Parent: 18 };
const enc = getAddressEncoder();
export const u64 = (n: bigint | number) => Buffer.from(new BigUint64Array([BigInt(n)]).buffer);

export type Where = { program: Address; venue: Address };
export type Terms = { id: number; agent: Address; trader: Address; order?: bigint | number; day?: bigint | number; total?: bigint | number; expires: number; sides?: number; reduce?: number; markets: Address[]; band?: [bigint | number, bigint | number]; bps?: number; feed?: Uint8Array; scale?: bigint | number }; // feed: the Pyth feed id

export async function mandateAddress({ program }: Where, owner: Address, agent: Address, id: number) {
  return (await getProgramDerivedAddress({ programAddress: program, seeds: ["mandate", enc.encode(owner), enc.encode(agent), u64(id)] }))[0];
}

// With `parent`, the sub-mandate instruction: the same terms, made under the owner's own mandate.
export async function createInstruction(w: Where, owner: KeyPairSigner, t: Terms, parent?: Address): Promise<Instruction> {
  const mandate = await mandateAddress(w, owner.address, t.agent, t.id);
  const data = Buffer.concat([
    Buffer.from([parent ? 4 : 0]), u64(t.id), Buffer.from(enc.encode(t.agent)), Buffer.from(enc.encode(w.venue)), Buffer.from(enc.encode(t.trader)),
    u64(t.order ?? 1500), u64(t.day ?? 2500), u64(t.total ?? 3500), Buffer.from(new BigInt64Array([BigInt(t.expires)]).buffer),
    Buffer.from([t.sides ?? 3, t.reduce ?? 0]), Buffer.from(new Uint16Array([t.bps ?? 0]).buffer),
    ...t.markets.map((m) => Buffer.concat([Buffer.from(enc.encode(m)), u64(t.band?.[0] ?? 1), u64(t.band?.[1] ?? 1_000_000), Buffer.from(t.feed ?? new Uint8Array(32)), u64(t.scale ?? 0)])),
  ]);
  const signing = { address: owner.address, role: AccountRole.WRITABLE_SIGNER, signer: owner };
  const rest = [{ address: mandate, role: AccountRole.WRITABLE }, { address: SYSTEM_PROGRAM_ADDRESS, role: AccountRole.READONLY }];
  return { programAddress: w.program, accounts: parent ? [signing, { address: parent, role: AccountRole.READONLY }, ...rest] : [signing, ...rest], data } as Instruction;
}

// The venue's order packet as Phoenix's own encoder lays it out: 65 bytes, the reduce-only flag at byte 63.
export const packet = (lots: number, flags: number, sell = false, silent = false) =>
  Buffer.concat([PLACE, Buffer.from([2, sell ? 1 : 0, 1]), u64(sell ? 1 : 1_000_000), u64(lots), Buffer.from([0]), u64(silent ? 2n ** 64n - 1n : 0), u64(0), Buffer.alloc(1 + 1 + 16 + 1), Buffer.from([flags, 0])]);

// A market order of `lots` at the venue's posted price; `sell` picks the side.
export function executeInstruction(w: Where, agent: KeyPairSigner, mandate: Address, market: Address, trader: Address, o: { lots: number; parent?: Address; feed?: Address; traderAccount?: Address; sell?: boolean; market?: Address; signer?: KeyPairSigner; venue?: Address; trader?: Address; data?: Buffer }): Instruction {
  const signer = o.signer ?? agent;
  const data = o.data ?? packet(o.lots, 0, o.sell);
  const dummy = (i: number) => ({ address: address(["11111111111111111111111111111111", "SysvarC1ock11111111111111111111111111111111", "SysvarRent111111111111111111111111111111111", "", "Sysvar1nstructions1111111111111111111111111", "SysvarRecentB1ockHashes11111111111111111111", "SysvarS1otHashes111111111111111111111111111", "Stake11111111111111111111111111111111111111", "", "Vote111111111111111111111111111111111111111"][i] || mandate), role: AccountRole.READONLY });
  const order = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((i) =>
    i === 3 ? { address: o.trader ?? o.parent ?? mandate, role: AccountRole.WRITABLE } : i === 4 ? { address: o.traderAccount ?? trader, role: AccountRole.WRITABLE } : i === 8 ? { address: o.market ?? market, role: AccountRole.WRITABLE } : dummy(i),
  );
  return {
    programAddress: w.program,
    accounts: [{ address: signer.address, role: AccountRole.READONLY_SIGNER, signer }, { address: mandate, role: AccountRole.WRITABLE }, { address: o.parent ?? market, role: o.parent ? AccountRole.WRITABLE : AccountRole.READONLY }, { address: o.venue ?? w.venue, role: AccountRole.READONLY }, { address: o.feed ?? market, role: AccountRole.READONLY }, ...order],
    data: Buffer.concat([Buffer.from([1]), data]),
  } as Instruction;
}
