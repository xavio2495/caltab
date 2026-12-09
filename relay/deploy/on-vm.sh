#!/bin/bash
# Runs on the relay VM, as root, from the directory vm.sh copied it into.
#   install | prepare | wipe | start | swap | stop | running | drill | keeper-check
set -euo pipefail
cd "$(dirname "$0")"
source ./vars
export IMAGE RELAY_HOSTNAME ENV_FILE=${ENV_FILE:-/run/caltab/env}
export KEEPER_ENV_FILE=${KEEPER_ENV_FILE:-/run/caltab/keeper.env} KEEPER_FILES=${KEEPER_FILES:-/run/caltab/keeper-files}

# secrets live in memory only; running containers keep their own copy across a restart
env_file() {
  install -d -m 700 "$(dirname "$ENV_FILE")"
  (umask 077 && python3 env.py resolve spec "$PROJECT" > "$ENV_FILE.new")
  mv "$ENV_FILE.new" "$ENV_FILE"
  # the keeper's settings and its key, when this VM runs one: a failure here stops the update before anything is swapped
  if [ -f keeper-spec ]; then
    # into a new directory first, so a failure leaves the running keeper's key where it is
    rm -rf "$KEEPER_FILES.new"
    (umask 077 && python3 env.py resolve keeper-spec "$PROJECT" "$KEEPER_FILES.new" > "$KEEPER_ENV_FILE.new")
    [ -s "$KEEPER_FILES.new/keeper.json" ] || { echo "the keeper's key was not read"; exit 1; }
    # the container's user (node, 1000) must read it; the directory stays root's alone, so nobody else can reach it
    chown 1000:1000 "$KEEPER_FILES.new/keeper.json"
    rm -rf "$KEEPER_FILES.old"
    [ ! -e "$KEEPER_FILES" ] || mv "$KEEPER_FILES" "$KEEPER_FILES.old"
    mv "$KEEPER_FILES.new" "$KEEPER_FILES"
    rm -rf "$KEEPER_FILES.old"
    mv "$KEEPER_ENV_FILE.new" "$KEEPER_ENV_FILE"
  fi
}
compose() { docker compose -f compose.yml $([ -f keeper-spec ] && echo --profile keeper) "$@"; }
healthy() {
  for _ in $(seq 60); do
    compose exec -T relay node -e 'fetch("http://127.0.0.1:8787/health").then(r=>process.exit(r.ok?0:1),()=>process.exit(1))' 2>/dev/null && { echo healthy; return; }
    sleep 2
  done
  compose logs --tail 40 relay
  return 1
}
keeper_healthy() {
  [ -f keeper-spec ] || return 0
  for _ in $(seq 30); do
    compose exec -T keeper node -e 'fetch("http://127.0.0.1:8789/health").then(r=>process.exit(r.ok?0:1),()=>process.exit(1))' 2>/dev/null &&
      compose exec -T keeper node -e 'require("fs").accessSync("/secrets/keeper.json", require("fs").constants.R_OK)' 2>/dev/null && { echo "keeper healthy, key readable"; return; }
    sleep 2
  done
  compose logs --tail 40 keeper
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
    keeper_healthy
    ;;
  # the new image on the same database: the old relay stops cleanly before the new one starts
  swap)
    env_file
    compose up -d
    healthy
    keeper_healthy
    ;;
  # how many orders the keeper is holding to send, and when it last looked, with no secret printed
  keeper-check)
    [ -f keeper-spec ] || { echo "this VM runs no keeper"; exit 1; }
    docker ps -q -f name=caltab-keeper -f status=running | grep -q . || { echo "the keeper is not running. After a reboot its key (kept in memory) is gone: run ./vm.sh update"; exit 1; }
    compose exec -T keeper node -e 'fetch("http://127.0.0.1:8789/status",{headers:{authorization:`Bearer ${process.env.KEEPER_TOKEN}`}}).then(async r=>{console.log(await r.text());process.exit(r.ok?0:1)},()=>process.exit(1))'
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
