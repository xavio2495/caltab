// The testnet venue: our stand-in program, described in the same shape as Phoenix's exchange snapshot.
import { AccountRole, address, getAddressEncoder, getProgramDerivedAddress, type Address, type TransactionSigner } from "@solana/kit";
import { getCreateAccountInstruction } from "@solana-program/system";
import type { Venue } from "./order.ts";

export const MARKET_SIZE = 40n;

export async function testVenue(programId: Address, markets: Omit<Venue["markets"][number], "splinePubkey" | "marketStatus">[]): Promise<Venue> {
  const pda = async (seed: string, extra?: Address) =>
    (await getProgramDerivedAddress({ programAddress: programId, seeds: extra ? [seed, getAddressEncoder().encode(extra)] : [seed] }))[0];
  return {
    exchange: {
      programId,
      globalConfig: await pda("global"),
      logAuthority: await pda("log"),
      perpAssetMap: await pda("assets"),
      globalTraderIndex: [await pda("traders")],
      activeTraderBuffer: [await pda("buffer")],
    },
    markets: await Promise.all(
      markets.map(async (m) => ({ ...m, splinePubkey: await pda("spline", address(m.marketPubkey)), marketStatus: "active" })),
    ),
  };
}

export function setPriceInstruction(programId: Address, authority: TransactionSigner, market: Address | TransactionSigner, ticks: bigint) {
  const data = Buffer.alloc(16);
  data.write("setprice");
  data.writeBigUInt64LE(ticks, 8);
  const isNew = typeof market !== "string";
  return {
    programAddress: programId,
    accounts: [
      { address: authority.address, role: AccountRole.READONLY_SIGNER, signer: authority },
      isNew
        ? { address: market.address, role: AccountRole.WRITABLE_SIGNER, signer: market }
        : { address: market, role: AccountRole.WRITABLE },
    ],
    data,
  };
}

// Creates a market account and posts its first price, in one transaction.
export const createMarketInstructions = (programId: Address, authority: TransactionSigner, market: TransactionSigner, rent: bigint, ticks: bigint) => [
  getCreateAccountInstruction({ payer: authority, newAccount: market, lamports: rent as never, space: MARKET_SIZE, programAddress: programId }),
  setPriceInstruction(programId, authority, market, ticks),
];
