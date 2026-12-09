#!/bin/bash
# Moves the relay from Cloud Run to an always-free e2-micro VM, and back. Safe to run again.
# Run from this directory, signed in to gcloud as an owner of the project. No secret is read or
# printed here: the VM reads them itself.
#   ./vm.sh create     the VM, its identity and firewall; nothing live changes. Then set DNS.
#   ./vm.sh cutover    stop Cloud Run's relay, start the VM's from the same bucket, then `point`
#   ./vm.sh point      send the workers and MCP to the new address (cutover does this itself)
#   ./vm.sh update [image]  a new relay on the live VM; without an image, HEAD is built and pushed
#   ./vm.sh rollback   back to Cloud Run
#   ./vm.sh status
#   ./vm.sh drill      on the VM: restore the backup into a throwaway container and count what is in it
#   ./vm.sh keeper-check  on the VM: how many orders the keeper holds to send, and when it last looked
# The keeper runs on the VM too (KEEPER_ON_VM=no leaves it on Cloud Run): the same image as the relay, its settings copied
# from the Cloud Run service and its key read by the VM from Secret Manager into memory, for that container only.
# `update` deploys and rolls back both. The key's secret is NOT granted here: the project owner grants the VM's account
# the Secret Accessor role on it once, by hand.
set -euo pipefail
cd "$(dirname "$0")"

PROJECT=${PROJECT:-ether8-testnet}
REGION=${REGION:-asia-south1}          # where Cloud Run and the images are
KEEPER_ON_VM=${KEEPER_ON_VM:-yes}
ZONE=${ZONE:-us-central1-a}            # the free tier's e2-micro is only in a few US zones
VM=${VM:-caltab-relay}
RELAY_HOSTNAME=${RELAY_HOSTNAME:-relay.xavio.dev}
BUCKET=${BUCKET:-ether8-testnet-caltab-rows}
SERVICE=caltab-relay
KEEPER=caltab-keeper
CLIENTS="caltab-worker caltab-notion caltab-fleet caltab-mcp"
SA=caltab-relay-vm@$PROJECT.iam.gserviceaccount.com
OLD_SA=caltab-relay@$PROJECT.iam.gserviceaccount.com
ADDRESS_REGION=${ZONE%-*}

g() { gcloud --project "$PROJECT" --quiet "$@"; }
have() { g "$@" >/dev/null 2>&1; }
say() { printf '\n== %s\n' "$*"; }
on_vm() { g compute ssh "$VM" --zone "$ZONE" --tunnel-through-iap --command "$1"; }
# asked of Docker itself: the script already on the VM may be older than this one
vm_image() { on_vm "sudo docker inspect caltab-relay-1 --format '{{.Config.Image}}'"; }
keeper_json() { g run services describe "$KEEPER" --region "$REGION" --format=json; }
service_json() { g run services describe "$SERVICE" --region "$REGION" --format=json; }
run_url() { g run services describe "$SERVICE" --region "$REGION" --format='value(status.url)'; }
ip() { g compute addresses describe "$VM" --region "$ADDRESS_REGION" --format='value(address)'; }
redirecting() { g run services describe "$SERVICE" --region "$REGION" --format='value(spec.template.spec.containers[0].command)' | grep -q .; }
may_write() { g storage buckets add-iam-policy-binding "gs://$BUCKET" --member "serviceAccount:$1" --role roles/storage.objectAdmin >/dev/null; }
# Succeeds only when the bucket's own listing shows the account gone; a listing that fails proves nothing.
cannot_write() {
  g storage buckets remove-iam-policy-binding "gs://$BUCKET" --member "serviceAccount:$1" --role roles/storage.objectAdmin >/dev/null 2>&1 || true
  local policy
  policy=$(g storage buckets get-iam-policy "gs://$BUCKET" --format=json) || return 1
  [ -n "$policy" ] && ! grep -qF "\"serviceAccount:$1\"" <<<"$policy"
}

# the Cloud Run relay's current image and settings, copied to the VM
send_files() {
  local tmp
  tmp=$(mktemp -d)
  local json
  json=$(service_json)
  # K_SERVICE is how the relay knows to prove itself to the keeper with an ID token
  # its own address, so wallets are never sent through a redirect
  local keeper_url=()
  [ "$KEEPER_ON_VM" = yes ] && keeper_url=(KEEPER_URL=http://keeper:8789)
  python3 env.py spec K_SERVICE=vm "PUBLIC_URL=${PUBLIC_URL:-https://$RELAY_HOSTNAME}" "${keeper_url[@]}" <<<"$json" > "$tmp/spec"
  # after a cutover the service runs a redirect from the same image, so this stays right
  printf 'PROJECT=%q\nIMAGE=%q\nRELAY_HOSTNAME=%q\n' "$PROJECT" "${IMAGE:-$(python3 env.py image <<<"$json")}" "$RELAY_HOSTNAME" > "$tmp/vars"
  cp compose.yml env.py on-vm.sh "$tmp/"
  # the same image runs the keeper; its settings are the Cloud Run keeper's, with its orders kept on the VM's disk
  [ "$KEEPER_ON_VM" != yes ] || python3 env.py spec KEEPER_JOBS_FILE=/app/data/keeper-jobs.db PORT=8789 <<<"$(keeper_json)" > "$tmp/keeper-spec"
  on_vm 'mkdir -p ~/caltab'
  g compute scp --zone "$ZONE" --tunnel-through-iap "$tmp"/* "$VM:caltab/"
  rm -rf "$tmp"
}

# the VM reads each of the relay's secrets itself, so one added since it was made must be granted too
grant_secrets() {
  local s
  for s in $(python3 env.py spec <<<"$(service_json)" | awk -F'\t' '$2=="secret"{split($3,a,":"); print a[1]}' | sort -u); do
    g secrets add-iam-policy-binding "$s" --member "serviceAccount:$SA" --role roles/secretmanager.secretAccessor >/dev/null
  done
  # the keeper's settings too, but never a key: a secret that is a file stays the owner's to grant
  [ "$KEEPER_ON_VM" = yes ] || return 0
  for s in $(python3 env.py spec <<<"$(keeper_json)" | awk -F'\t' '$2=="secret" && $1 !~ /^file:/ {split($3,a,":"); print a[1]}' | sort -u); do
    g secrets add-iam-policy-binding "$s" --member "serviceAccount:$SA" --role roles/secretmanager.secretAccessor >/dev/null
  done
}

create() {
  say "APIs and the VM's own identity"
  g services enable compute.googleapis.com iap.googleapis.com
  have iam service-accounts describe "$SA" || g iam service-accounts create "${SA%@*}" --display-name 'Caltab relay VM'
  for _ in $(seq 30); do have iam service-accounts describe "$SA" && break; sleep 2; done

  say "What it may reach: the relay's secrets, the row bucket, the keeper, the images"
  grant_secrets
  g storage buckets add-iam-policy-binding "gs://$BUCKET" --member "serviceAccount:$SA" --role roles/storage.objectAdmin >/dev/null
  g run services add-iam-policy-binding "$KEEPER" --region "$REGION" --member "serviceAccount:$SA" --role roles/run.invoker >/dev/null
  g artifacts repositories add-iam-policy-binding caltab --location "$REGION" --member "serviceAccount:$SA" --role roles/artifactregistry.reader >/dev/null

  say "Address and firewall: 80 and 443 from anywhere, SSH only through Google's sign-in tunnel"
  have compute addresses describe "$VM" --region "$ADDRESS_REGION" || g compute addresses create "$VM" --region "$ADDRESS_REGION"
  have compute firewall-rules describe caltab-web || g compute firewall-rules create caltab-web --target-tags caltab-relay --allow tcp:80,tcp:443,udp:443 --source-ranges 0.0.0.0/0
  have compute firewall-rules describe caltab-iap-ssh || g compute firewall-rules create caltab-iap-ssh --target-tags caltab-relay --allow tcp:22 --source-ranges 35.235.240.0/20 --priority 800
  # the default network lets anyone try SSH; this closes that for this VM alone
  have compute firewall-rules describe caltab-no-open-ssh || g compute firewall-rules create caltab-no-open-ssh --target-tags caltab-relay --action DENY --rules tcp:22,tcp:3389 --source-ranges 0.0.0.0/0 --priority 900

  say "VM"
  have compute instances describe "$VM" --zone "$ZONE" || g compute instances create "$VM" --zone "$ZONE" --machine-type e2-micro \
    --image-family debian-13 --image-project debian-cloud --boot-disk-size 30GB --boot-disk-type pd-standard \
    --service-account "$SA" --scopes cloud-platform --tags caltab-relay --address "$(ip)"
  for _ in $(seq 30); do on_vm true >/dev/null 2>&1 && break; sleep 5; done

  say "Docker, the image and the settings (nothing is started)"
  send_files
  on_vm 'sudo ~/caltab/on-vm.sh install && sudo ~/caltab/on-vm.sh prepare'
  say "Ready. Set DNS now, before the cutover (nothing answers there yet):"
  echo "  vercel dns add xavio.dev relay A $(ip)"
}

# Stands where the Cloud Run relay was: sends every request on, so old order links keep working.
STUB='require("http").createServer((q,r)=>{r.writeHead(307,{location:"https://'"$RELAY_HOSTNAME"'"+q.url});r.end()}).listen(process.env.PORT)'

cutover() {
  if redirecting && [ "$(g compute instances describe "$VM" --zone "$ZONE" --format='value(status)')" = RUNNING ]; then
    # the VM may be the live relay: unreachable is not the same as stopped, so nothing is touched
    on_vm true >/dev/null 2>&1 || { echo "The VM is on but cannot be reached. Try again, or ./vm.sh rollback."; exit 1; }
    if on_vm 'sudo ~/caltab/on-vm.sh running' 2>/dev/null; then
      echo "The VM's relay is already running; nothing to do."
      return
    fi
  fi

  say "Clearing whatever an earlier run left on the VM, while it cannot write to the bucket"
  cannot_write "$SA" || { echo "Could not show that the VM cannot write to the bucket; nothing was changed."; exit 1; }
  echo "waiting 90 s for that to take effect"
  sleep 90
  g compute instances start "$VM" --zone "$ZONE" >/dev/null
  for _ in $(seq 30); do on_vm true >/dev/null 2>&1 && break; sleep 5; done
  send_files
  on_vm 'sudo ~/caltab/on-vm.sh wipe' || { echo "Could not clear the VM; Cloud Run's relay was not touched."; exit 1; }
  say "Checking the VM can start before anything live changes"
  on_vm 'sudo ~/caltab/on-vm.sh prepare'

  say "Cloud Run: the relay is replaced by a redirect, so it takes no more writes"
  g run services update "$SERVICE" --region "$REGION" --command=node "--args=^|^-e|$STUB" --min-instances=0 --cpu-throttling >/dev/null
  echo "waiting 90 s for the old instance to stop and Litestream to write its last changes"
  sleep 90
  local backup="gs://$BUCKET/backup-before-vm-$(date -u +%Y%m%dT%H%M%SZ)"
  g storage cp -r "gs://$BUCKET/rows" "$backup/" >/dev/null
  echo "copy of the database kept at $backup"
  # whatever of the old instance might linger can no longer write: never two writers
  if ! cannot_write "$OLD_SA"; then
    echo "Could not show that Cloud Run's relay can no longer write to the bucket; stopping here. Go back with: ./vm.sh rollback"
    exit 1
  fi
  # given by create, taken away above and by a rollback
  may_write "$SA"
  echo "waiting 90 s for that to take effect"
  sleep 90

  say "VM: restore from the bucket and start"
  on_vm 'sudo ~/caltab/on-vm.sh start' || { echo "It did not start. Go back with: ./vm.sh rollback"; exit 1; }

  say "The workers and MCP are refused until they are pointed at the new address; doing that now"
  for _ in $(seq 36); do
    curl -sf -m 10 "https://$RELAY_HOSTNAME/health" >/dev/null && { point; return; }
    sleep 5
  done
  echo "https://$RELAY_HOSTNAME does not answer yet. Set DNS to $(ip) and then run ./vm.sh point AT ONCE:"
  echo "until then the workers and MCP get 401 and do nothing."
  exit 1
}

set_clients() {
  for s in $CLIENTS; do
    g run services update "$s" --region "$REGION" --update-env-vars "RELAY_URL=$1" >/dev/null && echo "  $s -> $1"
  done
}

point() {
  say "Checking https://$RELAY_HOSTNAME"
  curl -sf -m 20 "https://$RELAY_HOSTNAME/health" || { echo; echo "Not answering yet: is DNS set to $(ip)? Caddy needs it to get a certificate."; exit 1; }
  echo
  say "Workers and MCP"
  set_clients "https://$RELAY_HOSTNAME"
  say "Last, the site's proxy (in web/):"
  echo "  vercel env rm RELAY_URL production -y; printf %s https://$RELAY_HOSTNAME | vercel env add RELAY_URL production; vercel --prod"
}

# Before Cloud Run may write again, the VM must be unable to: its access removed, or the machine off.
vm_off() {
  g compute instances stop "$VM" --zone "$ZONE" >/dev/null 2>&1 || true
  [ "$(g compute instances describe "$VM" --zone "$ZONE" --format='value(status)')" = TERMINATED ]
}

rollback() {
  say "VM: stop, letting Litestream write its last changes"
  local stopped=yes image
  # newer code may have written the database, so Cloud Run gets the image the VM runs
  image=$(vm_image 2>/dev/null) || image=
  on_vm 'sudo ~/caltab/on-vm.sh stop' || stopped=no
  sleep 20
  if cannot_write "$SA"; then
    # unreachable, it may still be serving: off it goes as well
    [ "$stopped" = yes ] || vm_off || echo "the VM could not be stopped; it can no longer write, but stop it by hand"
  elif ! vm_off; then
    echo "Could neither remove the VM's access to the bucket nor stop the VM. Nothing else was changed."
    exit 1
  fi
  say "Cloud Run: may write again, and runs the relay again"
  may_write "$OLD_SA"
  echo "waiting 90 s for both changes to take effect"
  sleep 90
  g run services update "$SERVICE" --region "$REGION" --command= --args= --min-instances=1 --no-cpu-throttling ${image:+--image="$image"} >/dev/null
  local url
  url=$(run_url)
  curl -sf -m 60 "$url/health" && echo
  say "Workers and MCP"
  set_clients "$url"
  say "Last, the site's proxy: set Vercel's RELAY_URL back to $url and redeploy"
}

# A few seconds without the relay, on the same VM and database: still one writer, nothing restored.
update() {
  redirecting && on_vm 'sudo ~/caltab/on-vm.sh running' 2>/dev/null || { echo "The VM is not the live relay; update only follows a cutover."; exit 1; }
  local image=${1:-} previous public
  previous=$(vm_image) || true
  [ -n "$previous" ] || { echo "Cannot read the image the VM runs now; nothing was changed."; exit 1; }
  local build=
  if [ -z "$image" ]; then
    [ -z "$(git status --porcelain -- ..)" ] || { echo "relay/ has uncommitted changes: commit them, or name an image."; exit 1; }
    image="$REGION-docker.pkg.dev/$PROJECT/caltab/relay:$(git rev-parse --short HEAD)"
    build=yes
  fi
  # building again under the running tag would overwrite the very image to go back to
  [ "$image" != "$previous" ] || { echo "The VM already runs $image; commit a change, or name another image."; exit 1; }
  if [ -n "$build" ]; then
    say "Building $image"
    g builds submit .. --tag "$image"
  fi
  # the address the VM already gives out stays, unless PUBLIC_URL says otherwise
  public=$(on_vm "awk -F'\t' '\$1 == \"PUBLIC_URL\" { print \$3 }' caltab/spec")
  PUBLIC_URL=${PUBLIC_URL:-$public}

  grant_secrets
  say "Fetching $image on the VM while the old relay keeps running"
  IMAGE=$image send_files
  if ! on_vm 'sudo ~/caltab/on-vm.sh prepare'; then
    IMAGE=$previous send_files
    echo "Could not fetch it; the relay was not touched."
    exit 1
  fi
  say "Swapping"
  if ! on_vm 'sudo ~/caltab/on-vm.sh swap'; then
    say "The new relay did not come up healthy: putting $previous back"
    IMAGE=$previous send_files
    on_vm 'sudo ~/caltab/on-vm.sh prepare && sudo ~/caltab/on-vm.sh swap' || echo "THE OLD ONE DID NOT COME UP EITHER: ./vm.sh rollback"
    exit 1
  fi
  # the redirect keeps the image too, so a rollback to Cloud Run runs code as new as the database
  g run services update "$SERVICE" --region "$REGION" --image "$image" >/dev/null ||
    echo "WARNING: Cloud Run still names an older image; before any rollback: gcloud run services update $SERVICE --region $REGION --project $PROJECT --image $image"
  say "Running $image. To go back: ./vm.sh update $previous"
}

status() {
  echo "VM relay:        $(on_vm 'sudo ~/caltab/on-vm.sh running' >/dev/null 2>&1 && echo running || echo 'not running')"
  echo "Cloud Run relay: $(redirecting && echo 'redirect only' || echo 'the relay')"
  echo "address:         $(ip 2>/dev/null || echo none)"
}

case "${1:-}" in
  create | cutover | point | rollback | status) "$1" ;;
  update) update "${2:-}" ;;
  # the VM's copy of the script may be older, so it is sent again; nothing running is changed
  keeper-check) IMAGE=$(vm_image) PUBLIC_URL=$(on_vm "awk -F'\t' '\$1 == \"PUBLIC_URL\" { print \$3 }' caltab/spec") send_files && on_vm 'sudo ~/caltab/on-vm.sh keeper-check' ;;
  drill) IMAGE=$(vm_image) PUBLIC_URL=$(on_vm "awk -F'\t' '\$1 == \"PUBLIC_URL\" { print \$3 }' caltab/spec") send_files && on_vm 'sudo ~/caltab/on-vm.sh drill' ;;
  *) sed -n '2,13p' "$0"; exit 1 ;;
esac
