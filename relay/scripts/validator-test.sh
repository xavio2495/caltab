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
timeout 400 solana-test-validator --reset --quiet --ledger "$LEDGER" --limit-ledger-size 10000 \
  --rpc-port 18899 --faucet-port 19900 --bpf-program "$LIGHTHOUSE" "$TMPDIR/lighthouse.so" --bpf-program "$VENUE_ID" "$VENUE_SO" --bpf-program "$DUTY_ID" ../guard/target/deploy/caltab_duty.so \
  >"$LEDGER.log" 2>&1 9>&- &
VALIDATOR=$!
trap 'kill $VALIDATOR 2>/dev/null; wait $VALIDATOR 2>/dev/null; rm -rf "$LEDGER" "$LEDGER.log"' EXIT

RPC_URL=http://127.0.0.1:18899 timeout 330 node --dns-result-order=ipv4first --test test/validator.e2e.ts
