#!/bin/bash
# Runs on the relay VM, as root, from the directory vm.sh copied it into.
#   install | prepare | wipe | start | swap | stop | running | drill
set -euo pipefail
cd "$(dirname "$0")"
source ./vars
export IMAGE RELAY_HOSTNAME ENV_FILE=${ENV_FILE:-/run/caltab/env}

# secrets live in memory only; running containers keep their own copy across a restart
env_file() {
  install -d -m 700 "$(dirname "$ENV_FILE")"
  (umask 077 && python3 env.py resolve spec "$PROJECT" > "$ENV_FILE.new")
  mv "$ENV_FILE.new" "$ENV_FILE"
}
compose() { docker compose -f compose.yml "$@"; }
healthy() {
  for _ in $(seq 60); do
    compose exec -T relay node -e 'fetch("http://127.0.0.1:8787/health").then(r=>process.exit(r.ok?0:1),()=>process.exit(1))' 2>/dev/null && { echo healthy; return; }
    sleep 2
  done
  compose logs --tail 40 relay
  return 1
}

case "$1" in
  install)
    if ! { docker compose version && command -v python3 && command -v curl; } >/dev/null 2>&1; then
      apt-get update -qq
      DEBIAN_FRONTEND=noninteractive apt-get install -y -qq docker.io docker-cli docker-compose python3 curl >/dev/null
    fi
    systemctl enable --now docker >/dev/null 2>&1
    # 1 GB of memory is little: give it somewhere to spill
    if [ ! -f /swapfile ]; then
      fallocate -l 1G /swapfile && chmod 600 /swapfile && mkswap /swapfile >/dev/null && swapon /swapfile
      echo '/swapfile none swap sw 0 0' >> /etc/fstab
    fi
    ;;
  prepare)
    env_file
    # the sign-in to the image registry is kept in memory and only for this pull
    DOCKER_CONFIG=$(mktemp -d "$(dirname "$ENV_FILE")/docker.XXXXXX")
    export DOCKER_CONFIG
    trap 'rm -rf "$DOCKER_CONFIG"' EXIT
    curl -sf -H 'metadata-flavor: Google' http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token |
      python3 -c 'import json,sys; print(json.load(sys.stdin)["access_token"], end="")' |
      docker login -u oauth2accesstoken --password-stdin "https://${IMAGE%%/*}" >/dev/null 2>&1
    compose pull -q
    # one left in root's home by an earlier version of this script
    env -u DOCKER_CONFIG docker logout "https://${IMAGE%%/*}" >/dev/null 2>&1 || true
    ;;
  # a relay and database left from an earlier run must neither come back nor replace the bucket's
  wipe)
    env_file
    compose down -t 30
    docker volume rm -f caltab_rows >/dev/null
    ;;
  start)
    "./$(basename "$0")" wipe
    env_file
    compose up -d
    healthy
    ;;
  # the new image on the same database: the old relay stops cleanly before the new one starts
  swap)
    env_file
    compose up -d
    healthy
    ;;
  # a clean stop lets Litestream write its last changes
  stop) env_file && compose stop -t 30 ;;
  # Does the backup restore? Into a throwaway container with no volume, so the live database cannot be
  # touched; only the bucket is read, and only counts are printed.
  drill)
    env_file
    docker run --rm --env-file <(sed -E "s/^([A-Z0-9_]+)='(.*)'$/\1=\2/" "$ENV_FILE") \
      --add-host metadata.google.internal:169.254.169.254 --entrypoint sh "$IMAGE" -c '
        set -eu
        litestream restore -o /tmp/drill.db "gcs://$LITESTREAM_BUCKET/rows" >&2
        node -e "
          const { DatabaseSync } = require(\"node:sqlite\");
          const db = new DatabaseSync(\"/tmp/drill.db\", { readOnly: true });
          console.log(\"integrity:\", db.prepare(\"PRAGMA integrity_check\").get().integrity_check);
          for (const t of [\"rows\", \"watches\", \"tenants\", \"connections\", \"events\"]) console.log(t + \":\", db.prepare(\"SELECT count(*) AS n FROM \" + t).get().n);
          const last = db.prepare(\"SELECT max(at) AS at FROM events\").get().at;
          console.log(\"newest event:\", last ? new Date(last).toISOString() : \"none\");
        "'
    ;;
  running) [ -n "$(docker ps -q -f name=caltab-relay -f status=running)" ] ;;
esac
