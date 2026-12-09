#!/usr/bin/env bash
# Runs the agent mandate kill tests against a throwaway local validator with the stand-in venue.
set -euo pipefail
cd "$(dirname "$0")/.."
export TMPDIR="${TMPDIR:-$HOME/.cache/caltab-tmp}"
mkdir -p "$TMPDIR"
exec 9>"$HOME/.cache/caltab-tmp/validator.lock"
flock 9

(cd testvenue && CARGO_BUILD_JOBS=2 cargo build-sbf >/dev/null)
export VENUE_ID=$(solana address -k testvenue/target/deploy/caltab_test_venue-keypair.json)
(cd ../mandate && CARGO_BUILD_JOBS=2 cargo build-sbf >/dev/null)
export MANDATE_ID=$(solana address -k ../mandate/target/deploy/caltab_mandate-keypair.json)

LEDGER=$(mktemp -d "$TMPDIR/ledger.XXXXXX")
# stand-in Pyth accounts at made-up addresses, owned by the Pyth receiver: $1.00, and one broken each way
ACCOUNTS=$(node --input-type=module -e '
import { generateKeyPairSync } from "node:crypto";
import { writeFileSync } from "node:fs";
import { getAddressDecoder } from "@solana/kit";
const make = (name, { level = 1, expo = -8, conf = 1000n, published = 4_000_000_000n, owner = "rec5EKMGg6MxZYaMdyBfgwp4d5rB9T1VQH5pJv5LtFJ" }) => {
  const key = getAddressDecoder().decode(Buffer.from(generateKeyPairSync("ed25519").publicKey.export({ format: "jwk" }).x, "base64url"));
  const d = Buffer.alloc(134);
  d[40] = level;
  d.writeBigInt64LE(100_000_000n, 73);
  d.writeBigUInt64LE(conf, 81);
  d.writeInt32LE(expo, 89);
  d.writeBigInt64LE(published, 93);
  const file = `${process.argv[1]}.${name}.json`;
  writeFileSync(file, JSON.stringify({ pubkey: key, account: { lamports: 2_000_000, data: [d.toString("base64"), "base64"], owner, executable: false, rentEpoch: 0 } }));
  console.log(`export FEED_${name}=${key}; ACCOUNT_ARGS="$ACCOUNT_ARGS --account ${key} ${file}";`);
};
make("OK", {}); make("STALE", { published: 1000n }); make("WIDE", { conf: 5_000_000n }); make("LOWLEVEL", { level: 0 });
make("EXPO", { expo: -6 }); make("FOREIGN", { owner: "11111111111111111111111111111111" });
' "$LEDGER")
ACCOUNT_ARGS=""
eval "$ACCOUNTS"
export FEED_OK FEED_STALE FEED_WIDE FEED_LOWLEVEL FEED_EXPO FEED_FOREIGN
timeout 300 solana-test-validator --reset --quiet --ledger "$LEDGER" --limit-ledger-size 10000 \
  --rpc-port 18899 --faucet-port 19900 --bpf-program "$VENUE_ID" testvenue/target/deploy/caltab_test_venue.so --bpf-program "$MANDATE_ID" ../mandate/target/deploy/caltab_mandate.so $ACCOUNT_ARGS \
  >"$LEDGER.log" 2>&1 9>&- &
VALIDATOR=$!
trap 'kill $VALIDATOR 2>/dev/null; wait $VALIDATOR 2>/dev/null; rm -rf "$LEDGER" "$LEDGER.log" "$LEDGER".*.json' EXIT

RPC_URL=http://127.0.0.1:18899 timeout 240 node --dns-result-order=ipv4first --test-force-exit --test test/mandate.e2e.ts
# the day boundary needs a clock that can be moved: no validator, an in-process VM
MANDATE_SO="$PWD/../mandate/target/deploy/caltab_mandate.so" VENUE_SO="$PWD/testvenue/target/deploy/caltab_test_venue.so" node --dns-result-order=ipv4first --test-force-exit --test test/mandate-day.e2e.ts
