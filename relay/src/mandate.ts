// Client for the agent mandate program: builds the owner's instructions (make, narrow, revoke, close) and the
// agent's orders in the one packet shape the program accepts. It signs nothing and holds no key.
import {
  buildDelegateTraderIx,
  buildMarketOrderPacketFromMarketParams,
  buildPlaceMarketOrderIx,
  getPhoenixTraderAddress,
  OrderFlags,
  resolvePhoenixInstructionAddresses,
  SelfTradeBehavior,
  Side,
} from "@ellipsis-labs/rise";
import { AccountRole, address, getAddressDecoder, getAddressEncoder, getProgramDerivedAddress, type Address, type Instruction, type TransactionSigner } from "@solana/kit";
import type { Venue } from "./order.ts";

const SYSTEM = address("11111111111111111111111111111111");
const PUSH_ORACLE = address("pythWSnswVUd12oZpeFP8e9CVaEqJg25g1Vtc2biRsT");
const enc = getAddressEncoder();
const u64 = (n: bigint | number) => Buffer.from(new BigUint64Array([BigInt(n)]).buffer);

// the program's refusals, by code
export const REFUSED = ["", "terms", "signer", "not this mandate", "expired", "revoked", "market not listed", "side not allowed", "not the one order shape", "no fill", "over the per-order cap", "over the day cap", "over the total cap", "not the pinned venue", "not the pinned trader account", "average price outside the band", "oracle account unusable", "average price off the oracle", "not inside its parent"];

export type Where = { program: Address; venue: Venue };

export type Terms = {
  id: number;
  agent: Address;
  traderAccount: Address; // the owner's venue trader account the agent may trade for
  // caps on FILLED value, in the venue's quote lots (1 SOL at $150 is 150,000,000)
  maxOrder: bigint;
  maxDay: bigint; // per UTC day: up to twice this can be spent within seconds of 00:00 UTC
  maxTotal: bigint;
  expires: number; // unix seconds
  sides: ("buy" | "sell")[];
  reduceOnly: boolean;
  markets: { symbol: string; lowest: bigint; highest: bigint; feedId?: string }[]; // average fill price band, quote lots per base lot
  bandBps?: number; // when set, every market needs a feedId (hex): the fill must be within this of Pyth's price
};

/** Quote lots per base lot for one dollar, so a band can be written in dollars. */
export const scaleOf = (venue: Venue, symbol: string) => 10n ** BigInt(6 - market(venue, symbol).baseLotsDecimals);

function market(venue: Venue, symbol: string) {
  const m = venue.markets.find((x) => x.symbol === symbol);
  if (!m) throw new Error(`unknown market ${symbol}`);
  return m;
}

export async function mandateAddress({ program }: Where, owner: Address, agent: Address, id: number) {
  return (await getProgramDerivedAddress({ programAddress: program, seeds: ["mandate", enc.encode(owner), enc.encode(agent), u64(id)] }))[0];
}

/** The venue trader account of a wallet, the one a mandate trades for. */
export const traderAccountOf = (venue: Venue, owner: Address) => getPhoenixTraderAddress(owner as never, 0, 0, address(venue.exchange.programId) as never) as Promise<Address>;

/** A Pyth feed id as 32 bytes: 64 hex characters, with or without 0x. Anything else is an error, not a guess. */
export function feedBytes(feedId: string) {
  const hex = feedId.replace(/^0x/i, "");
  if (!/^[0-9a-fA-F]{64}$/.test(hex)) throw new Error("a Pyth feed id is 64 hex characters");
  return Buffer.from(hex, "hex");
}

/** The sponsored Pyth price account for a feed id (hex), derived, never taken from anyone. */
export async function pythAccount(feedId: string): Promise<Address> {
  return (await getProgramDerivedAddress({ programAddress: PUSH_ORACLE, seeds: [new Uint8Array([0, 0]), feedBytes(feedId)] }))[0];
}

/** Makes a mandate, or with `parent` a narrower one under it. The owner must also make the mandate the trader account's delegate (`delegate`). */
export async function make(w: Where, owner: TransactionSigner, t: Terms, parent?: Address): Promise<Instruction> {
  if (t.bandBps && t.markets.some((m) => !m.feedId)) throw new Error("an oracle band needs a feed id for every market");
  const mandate = await mandateAddress(w, owner.address, t.agent, t.id);
  const data = Buffer.concat([
    Buffer.from([parent ? 4 : 0]), u64(t.id), Buffer.from(enc.encode(t.agent)), Buffer.from(enc.encode(address(w.venue.exchange.programId))), Buffer.from(enc.encode(t.traderAccount)),
    u64(t.maxOrder), u64(t.maxDay), u64(t.maxTotal), Buffer.from(new BigInt64Array([BigInt(t.expires)]).buffer),
    Buffer.from([(t.sides.includes("buy") ? 1 : 0) | (t.sides.includes("sell") ? 2 : 0), t.reduceOnly ? 1 : 0]), Buffer.from(new Uint16Array([t.bandBps ?? 0]).buffer),
    ...t.markets.map((m) => Buffer.concat([Buffer.from(enc.encode(address(market(w.venue, m.symbol).marketPubkey))), u64(m.lowest), u64(m.highest), m.feedId ? feedBytes(m.feedId) : Buffer.alloc(32), u64(t.bandBps ? scaleOf(w.venue, m.symbol) : 0)])),
  ]);
  const signing = { address: owner.address, role: AccountRole.WRITABLE_SIGNER, signer: owner };
  const rest = [{ address: mandate, role: AccountRole.WRITABLE }, { address: SYSTEM, role: AccountRole.READONLY }];
  return { programAddress: w.program, accounts: parent ? [signing, { address: parent, role: AccountRole.READONLY }, ...rest] : [signing, ...rest], data } as Instruction;
}

const owned = (w: Where, owner: TransactionSigner, mandate: Address, tag: number) =>
  ({ programAddress: w.program, accounts: [{ address: owner.address, role: AccountRole.WRITABLE_SIGNER, signer: owner }, { address: mandate, role: AccountRole.WRITABLE }], data: Buffer.from([tag]) }) as Instruction;

/** Stops the mandate from the next transaction on. The delegation at the venue stays until `close` or `undelegate`. */
export const revoke = (w: Where, owner: TransactionSigner, mandate: Address) => owned(w, owner, mandate, 2);

/** Gives the trader account to a mandate as its delegate (position authority): the owner signs. */
export const delegate = (w: Where, owner: TransactionSigner, mandate: Address, traderAccount: Address) =>
  buildDelegateTraderIx({ ...resolvePhoenixInstructionAddresses(), programAddress: address(w.venue.exchange.programId), traderWallet: owner.address, traderAccount, newPositionAuthority: mandate } as never) as unknown as Instruction;

/** Takes the delegation back to the owner. The mandate stays inert until it is delegated to again. */
export const undelegate = (w: Where, owner: TransactionSigner, traderAccount: Address) => delegate(w, owner, owner.address, traderAccount);

/**
 * Ends a mandate and returns its rent. Closing does not touch the venue's delegation. Say `delegated: true` only when this
 * mandate is the trader account's CURRENT delegate: the delegation is then taken back in the same transaction. Closing an
 * old mandate after the delegation moved to another must not cut that one off, so the default leaves it alone.
 */
export const close = (w: Where, owner: TransactionSigner, mandate: Address, traderAccount: Address, { delegated = false } = {}) => [owned(w, owner, mandate, 3), ...(delegated ? [undelegate(w, owner, traderAccount)] : [])];

export type Order = { symbol: string; side: "buy" | "sell"; units: number; limitUsd: number; reduceOnly?: boolean };

/**
 * The agent's order: Phoenix's place-market-order in the fixed shape (a limit price, self-trade Abort, no cancel-existing,
 * no match limit), signed for by the delegate (the top-level mandate), wrapped for the program.
 * `parent` names the top-level mandate when `mandate` is a sub-mandate; `feedId` the oracle account when its band is on.
 */
export async function order(w: Where, agent: TransactionSigner, mandate: Address, traderAccount: Address, o: Order, extra: { parent?: Address; feedId?: string } = {}): Promise<Instruction> {
  const m = market(w.venue, o.symbol);
  const x = w.venue.exchange;
  const packet = buildMarketOrderPacketFromMarketParams(
    { side: o.side === "buy" ? Side.Bid : Side.Ask, baseUnits: o.units, priceLimitUsd: o.limitUsd, orderFlags: o.reduceOnly ? OrderFlags.ReduceOnly : OrderFlags.None, selfTradeBehavior: SelfTradeBehavior.Abort, cancelExisting: false },
    { tickSize: m.tickSize, baseLotsDecimals: m.baseLotsDecimals },
  );
  const root = extra.parent ?? mandate;
  const venueIx = buildPlaceMarketOrderIx({
    ...resolvePhoenixInstructionAddresses(), programAddress: address(x.programId), ...(x.logAuthority && { logAuthority: address(x.logAuthority) }),
    globalConfiguration: x.globalConfig, trader: root, traderAccount, perpAssetMap: x.perpAssetMap, orderbook: m.marketPubkey, splineCollection: m.splinePubkey,
    activeTraderBuffer: x.activeTraderBuffer, globalTraderIndex: x.globalTraderIndex, orderPacket: packet,
  } as never) as unknown as { accounts: { address: Address; role: AccountRole }[]; data: Uint8Array };
  const venue = address(x.programId);
  const slot = (i: number, a: { address: Address; role: AccountRole }) => (i === 3 ? { address: root, role: AccountRole.WRITABLE } : { address: a.address, role: a.role }); // the delegate signs inside the program, not here
  return {
    programAddress: w.program,
    accounts: [
      { address: agent.address, role: AccountRole.READONLY_SIGNER, signer: agent },
      { address: mandate, role: AccountRole.WRITABLE },
      { address: extra.parent ?? venue, role: extra.parent ? AccountRole.WRITABLE : AccountRole.READONLY },
      { address: venue, role: AccountRole.READONLY },
      { address: extra.feedId ? await pythAccount(extra.feedId) : venue, role: AccountRole.READONLY },
      ...venueIx.accounts.map((a, i) => slot(i, a)),
    ],
    data: Buffer.concat([Buffer.from([1]), Buffer.from(venueIx.data)]),
  } as Instruction;
}

/** What a mandate account holds. */
export function read(data: Uint8Array) {
  const d = Buffer.from(data);
  if (d[0] !== 1) return null;
  return {
    owner: keyOf(d.subarray(1, 33)), agent: keyOf(d.subarray(33, 65)), id: Number(d.readBigUInt64LE(65)), venue: keyOf(d.subarray(73, 105)),
    maxOrder: d.readBigUInt64LE(105), maxDay: d.readBigUInt64LE(113), maxTotal: d.readBigUInt64LE(121),
    day: d.readBigInt64LE(129), spentToday: d.readBigUInt64LE(137), spentTotal: d.readBigUInt64LE(145), expires: Number(d.readBigInt64LE(153)),
    revoked: d[161] === 1, sides: [...(d[162] & 1 ? ["buy"] : []), ...(d[162] & 2 ? ["sell"] : [])], reduceOnly: d[165] === 1,
    traderAccount: keyOf(d.subarray(166, 198)), bandBps: d.readUInt16LE(198), parent: d.subarray(200, 232).some((b) => b) ? keyOf(d.subarray(200, 232)) : null,
  };
}
const keyOf = (bytes: Uint8Array): Address => getAddressDecoder().decode(bytes);
