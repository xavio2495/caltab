#!/bin/sh
# Starts the relay. With LITESTREAM_BUCKET set, the row database is first restored from that bucket
# (if this machine has none) and then replicated to it for as long as the relay runs.
set -eu
run="node --dns-result-order=ipv4first src/server.ts"
[ -n "${LITESTREAM_BUCKET:-}" ] || exec $run

dir="${DATA_DIR:-data}"
mkdir -p "$dir"
replica="gcs://$LITESTREAM_BUCKET/rows"
# A failed restore stops the start: serving an empty database would replace the rows in the bucket.
litestream restore -if-db-not-exists -if-replica-exists -o "$dir/rows.db" "$replica"
exec litestream replicate -exec "$run" "$dir/rows.db" "$replica"
