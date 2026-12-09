#!/usr/bin/env bash
# The mandate program against Phoenix's own programs, copied from mainnet into an in-process VM.
set -euo pipefail
cd "$(dirname "$0")/.."
export TMPDIR="${TMPDIR:-$HOME/.cache/caltab-tmp}"
(cd ../mandate && CARGO_BUILD_JOBS=4 cargo build-sbf >/dev/null)
export MANDATE="$PWD/../mandate/target/deploy/caltab_mandate.so"
TEST_FILE="test/mandate-phoenix.e2e.ts test/mandate-client.e2e.ts" exec scripts/rise-test.sh
