#!/usr/bin/env bash
# Runs a pre-signed row against Phoenix's real programs, copied from mainnet into an in-process VM.
set -euo pipefail
cd "$(dirname "$0")/.."
export TMPDIR="${TMPDIR:-$HOME/.cache/caltab-tmp}"
DIR="$TMPDIR/programs"
mkdir -p "$DIR"
for p in EtrnLzgbS7nMMy5fbD42kXiUzGg8XQzJ972Xtk1cjWih:eternal EMBERpYNE6ehWmXymZZS2skiFmCa9V5dp14e1iduM5qy:ember \
         RiSeVw3ZjNfsaXPRb4mgaqYaEEt41pNNJoDvVh7pgQj:hawkeye F1ightu9cujFYo34k9CabifLrJT8qzfDVM2Q7BqhJn2W:flight \
         L2TExMFKdjpN9kozasaurPirfHy9P8sbXoAN1qA3S95:lighthouse Memo4c2pN8afCj432Lb7RMVKi9PbQnnW7ewFFaV3oAH:memo; do
  out="$DIR/${p#*:}.so"
  [ -f "$out" ] && continue
  # program dump insists on a signer; this one is empty and deleted at once
  solana-keygen new -s --no-bip39-passphrase -f -o "$TMPDIR/dump-signer.json" >/dev/null
  solana program dump -u mainnet-beta -k "$TMPDIR/dump-signer.json" "${p%:*}" "$out"
  rm -f "$TMPDIR/dump-signer.json"
  sleep 3
done
PROGRAMS="$DIR" NODE_OPTIONS=--max-old-space-size=2048 timeout 300 node --test --test-force-exit "${TEST_FILE:-test/rise.e2e.ts}"
