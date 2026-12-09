#!/usr/bin/env bash
# Runs the on-chain window and cancel checks against a throwaway local validator.
set -euo pipefail
cd "$(dirname "$0")/.."
export TMPDIR="${TMPDIR:-$HOME/.cache/caltab-tmp}"
mkdir -p "$TMPDIR"
exec 9>"$HOME/.cache/caltab-tmp/validator.lock"
flock 9

LIGHTHOUSE=L2TExMFKdjpN9kozasaurPirfHy9P8sbXoAN1qA3S95
if [ ! -f "$TMPDIR/lighthouse.so" ]; then
  # program dump insists on a signer; this one is empty and deleted at once
  solana-keygen new -s --no-bip39-passphrase -f -o "$TMPDIR/dump-signer.json" >/dev/null
  solana program dump -u mainnet-beta -k "$TMPDIR/dump-signer.json" "$LIGHTHOUSE" "$TMPDIR/lighthouse.so"
  rm -f "$TMPDIR/dump-signer.json"
fi

VENUE_SO=testvenue/target/deploy/caltab_test_venue.so
(cd testvenue && CARGO_BUILD_JOBS=2 cargo build-sbf >/dev/null)
export VENUE_ID=$(solana address -k testvenue/target/deploy/caltab_test_venue-keypair.json)
(cd ../guard && CARGO_BUILD_JOBS=4 cargo build-sbf >/dev/null)
export DUTY_ID=$(solana address -k ../guard/target/deploy/caltab_duty-keypair.json)

LEDGER=$(mktemp -d "$TMPDIR/ledger.XXXXXX")
# stand-in Pyth price accounts at the real addresses: SOL 59.00 published far ahead, BTC the same but old
PRICES=$(node --input-type=module -e '
import { writeFileSync } from "node:fs";
import { FEEDS } from "./src/pyth.ts";
for (const [market, published] of [["SOL", 4_000_000_000n], ["BTC", 1000n]]) {
  const d = Buffer.alloc(134);
  d[40] = 1;
  d.writeBigInt64LE(5_900_000_000n, 73);
  d.writeBigUInt64LE(1_000_000n, 81);
  d.writeInt32LE(-8, 89);
  d.writeBigInt64LE(published, 93);
  const file = `${process.argv[1]}.${market}.json`;
  writeFileSync(file, JSON.stringify({ pubkey: FEEDS[market], account: { lamports: 2_000_000, data: [d.toString("base64"), "base64"], owner: "rec5EKMGg6MxZYaMdyBfgwp4d5rB9T1VQH5pJv5LtFJ", executable: false, rentEpoch: 0 } }));
  console.log(`--account ${FEEDS[market]} ${file}`);
}
' "$LEDGER")
timeout 400 solana-test-validator --reset --quiet --ledger "$LEDGER" --limit-ledger-size 10000 \
  --rpc-port 18899 --faucet-port 19900 --bpf-program "$LIGHTHOUSE" "$TMPDIR/lighthouse.so" --bpf-program "$VENUE_ID" "$VENUE_SO" --bpf-program "$DUTY_ID" ../guard/target/deploy/caltab_duty.so $PRICES \
  >"$LEDGER.log" 2>&1 9>&- &
VALIDATOR=$!
trap 'kill $VALIDATOR 2>/dev/null; wait $VALIDATOR 2>/dev/null; rm -rf "$LEDGER" "$LEDGER.log" "$LEDGER".*.json' EXIT

RPC_URL=http://127.0.0.1:18899 timeout 330 node --dns-result-order=ipv4first --test test/validator.e2e.ts
