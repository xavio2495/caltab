#!/usr/bin/env bash
# The duty program against Phoenix's own programs, copied from mainnet into an in-process VM.
set -euo pipefail
cd "$(dirname "$0")/.."
export TMPDIR="${TMPDIR:-$HOME/.cache/caltab-tmp}"
(cd ../guard && CARGO_BUILD_JOBS=4 cargo build-sbf >/dev/null)
export DUTY="$PWD/../guard/target/deploy/caltab_duty.so"
TEST_FILE=test/duty.e2e.ts exec scripts/rise-test.sh
