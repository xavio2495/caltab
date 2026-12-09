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
timeout 300 solana-test-validator --reset --quiet --ledger "$LEDGER" --limit-ledger-size 10000 \
  --rpc-port 18899 --faucet-port 19900 --bpf-program "$VENUE_ID" testvenue/target/deploy/caltab_test_venue.so --bpf-program "$MANDATE_ID" ../mandate/target/deploy/caltab_mandate.so \
  >"$LEDGER.log" 2>&1 9>&- &
VALIDATOR=$!
trap 'kill $VALIDATOR 2>/dev/null; wait $VALIDATOR 2>/dev/null; rm -rf "$LEDGER" "$LEDGER.log"' EXIT

RPC_URL=http://127.0.0.1:18899 timeout 240 node --dns-result-order=ipv4first --test-force-exit --test test/mandate.e2e.ts
# the day boundary and the oracle's age need a clock that can be moved: no validator, an in-process VM
MANDATE_SO="$PWD/../mandate/target/deploy/caltab_mandate.so" VENUE_SO="$PWD/testvenue/target/deploy/caltab_test_venue.so" node --dns-result-order=ipv4first --test-force-exit --test test/mandate-day.e2e.ts test/mandate-oracle.e2e.ts test/mandate-sub.e2e.ts
