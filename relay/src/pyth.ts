// An optional price guard inside a pre-signed order: it runs only while Pyth's own price for the market
// is near the order's limit, certain enough, and was published about the time the window opened. Against
// a price dislocation on the venue the limit alone still fills; this does not. Lighthouse reads the
// price account, so the checks are fixed in the signed bytes. A failed check fails the whole
// transaction on chain, which would spend the nonce, so it is only ever sent after a simulation passes.
import { address } from "@solana/kit";
import { getAssertAccountDataMultiInstruction, IntegerOperator } from "lighthouse-sdk";
import type { Row } from "./order.ts";
import { LIGHTHOUSE } from "./tx.ts";

// Pyth's push-oracle accounts for these feeds (the same addresses on devnet and mainnet)
export const FEEDS: Record<string, string> = {
  SOL: "7UVimffxr9ow1uXYxsr4LHAcV58mLzhmwaeKvJ1pjLiE",
  BTC: "4cSM2e6rvbGQUFiJbqytoVMi5GgghSMr8LwVrT9VPSPo",
  ETH: "42amVS4KgzR9rA28tkVYqVXjq9Qa8dcZQMbH5EYFX6XC",
};
export const BAND = 0.02; // of the limit, either side
export const CONFIDENCE = 0.01; // of the limit
export const STALE_SECONDS = 60; // before the window opens
// where a fully verified price update keeps each value
export const AT = { level: 40, price: 73, confidence: 81, exponent: 89, published: 93 };
const SCALE = 1e8; // these feeds quote with exponent -8

export function priceGuard(row: Row) {
  const limit = Number(row.limit);
  const units = (usd: number) => BigInt(Math.round(usd * SCALE));
  const { Equal } = IntegerOperator;
  const atLeast = IntegerOperator.GreaterThanOrEqual;
  const atMost = IntegerOperator.LessThanOrEqual;
  return getAssertAccountDataMultiInstruction(
    {
      targetAccount: address(FEEDS[row.market]),
      assertions: [
        { offset: AT.level, assertion: { __kind: "U8", value: 1, operator: Equal } },
        { offset: AT.exponent, assertion: { __kind: "I32", value: -8, operator: Equal } },
        { offset: AT.price, assertion: { __kind: "I64", value: units(limit * (1 - BAND)), operator: atLeast } },
        { offset: AT.price, assertion: { __kind: "I64", value: units(limit * (1 + BAND)), operator: atMost } },
        { offset: AT.confidence, assertion: { __kind: "U64", value: units(limit * CONFIDENCE), operator: atMost } },
        { offset: AT.published, assertion: { __kind: "I64", value: BigInt(row.notBefore - STALE_SECONDS), operator: atLeast } },
      ],
    },
    { programAddress: LIGHTHOUSE },
  );
}
