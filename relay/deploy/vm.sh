#!/bin/bash
# Moves the relay from Cloud Run to an always-free e2-micro VM, and back. Safe to run again.
# Run from this directory, signed in to gcloud as an owner of the project. No secret is read or
# printed here: the VM reads them itself.
#   ./vm.sh create     the VM, its identity and firewall; nothing live changes
#   ./vm.sh cutover    stop Cloud Run's relay, then start the VM's from the same bucket
#   ./vm.sh point      after DNS: send the workers and MCP to the new address
#   ./vm.sh rollback   back to Cloud Run
#   ./vm.sh status
set -euo pipefail
cd "$(dirname "$0")"

PROJECT=${PROJECT:-ether8-testnet}
REGION=${REGION:-asia-south1}          # where Cloud Run and the images are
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
service_json() { g run services describe "$SERVICE" --region "$REGION" --format=json; }
run_url() { g run services describe "$SERVICE" --region "$REGION" --format='value(status.url)'; }
ip() { g compute addresses describe "$VM" --region "$ADDRESS_REGION" --format='value(address)'; }

# the Cloud Run relay's current image and settings, copied to the VM
send_files() {
  local tmp
  tmp=$(mktemp -d)
  local json
  json=$(service_json)
  # K_SERVICE is how the relay knows to prove itself to the keeper with an ID token
  python3 env.py spec K_SERVICE=vm ${PUBLIC_URL:+PUBLIC_URL="$PUBLIC_URL"} <<<"$json" > "$tmp/spec"
  # after a cutover the service runs a redirect from the same image, so this stays right
  printf 'PROJECT=%q\nIMAGE=%q\nRELAY_HOSTNAME=%q\n' "$PROJECT" "${IMAGE:-$(python3 env.py image <<<"$json")}" "$RELAY_HOSTNAME" > "$tmp/vars"
  cp compose.yml env.py on-vm.sh "$tmp/"
  on_vm 'mkdir -p ~/caltab'
  g compute scp --zone "$ZONE" --tunnel-through-iap "$tmp"/* "$VM:caltab/"
  rm -rf "$tmp"
}

create() {
  say "APIs and the VM's own identity"
  g services enable compute.googleapis.com iap.googleapis.com
  have iam service-accounts describe "$SA" || g iam service-accounts create "${SA%@*}" --display-name 'Caltab relay VM'
  for _ in $(seq 30); do have iam service-accounts describe "$SA" && break; sleep 2; done

  say "What it may reach: the relay's secrets, the row bucket, the keeper, the images"
  local secrets
  secrets=$(python3 env.py spec <<<"$(service_json)" | awk -F'\t' '$2=="secret"{split($3,a,":"); print a[1]}' | sort -u)
  for s in $secrets; do
    g secrets add-iam-policy-binding "$s" --member "serviceAccount:$SA" --role roles/secretmanager.secretAccessor >/dev/null
  done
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
  say "Ready. Address for DNS:"
  echo "  vercel dns add xavio.dev relay A $(ip)"
}

# Stands where the Cloud Run relay was: sends every request on, so old order links keep working.
STUB='require("http").createServer((q,r)=>{r.writeHead(307,{location:"https://'"$RELAY_HOSTNAME"'"+q.url});r.end()}).listen(process.env.PORT)'

cutover() {
  if on_vm 'sudo ~/caltab/on-vm.sh running' 2>/dev/null; then
    echo "The VM's relay is already running; nothing to do."
    return
  fi
  say "Checking the VM can start before anything live changes"
  send_files
  on_vm 'sudo ~/caltab/on-vm.sh prepare'

  say "Cloud Run: the relay is replaced by a redirect, so it takes no more writes"
  g run services update "$SERVICE" --region "$REGION" --command=node "--args=^|^-e|$STUB" --min-instances=0 --cpu-throttling >/dev/null
  echo "waiting 90 s for the old instance to stop and Litestream to write its last changes"
  sleep 90
  local backup="gs://$BUCKET/backup-before-vm-$(date -u +%Y%m%dT%H%M%SZ)"
  g storage cp -r "gs://$BUCKET/rows" "$backup/" >/dev/null
  echo "copy of the database kept at $backup"
  # whatever of the old instance might linger can no longer write: never two writers
  g storage buckets remove-iam-policy-binding "gs://$BUCKET" --member "serviceAccount:$OLD_SA" --role roles/storage.objectAdmin >/dev/null 2>&1 || true
  if g storage buckets get-iam-policy "gs://$BUCKET" --format=json | grep -q "serviceAccount:$OLD_SA"; then
    echo "Cloud Run's relay can still write to the bucket; stopping here. Go back with: ./vm.sh rollback"
    exit 1
  fi
  echo "waiting 90 s for that to take effect"
  sleep 90

  say "VM: restore from the bucket and start"
  on_vm 'sudo ~/caltab/on-vm.sh start' || { echo "It did not start. Go back with: ./vm.sh rollback"; exit 1; }
  say "Now point DNS at it, wait a few minutes, then: ./vm.sh point"
  echo "  vercel dns add xavio.dev relay A $(ip)"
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

rollback() {
  say "VM: stop, letting Litestream write its last changes"
  on_vm 'sudo ~/caltab/on-vm.sh stop' || echo "could not reach the VM; make sure it is stopped before going on (Ctrl-C now)"
  sleep 20
  say "Cloud Run: may write again, and runs the relay again"
  g storage buckets add-iam-policy-binding "gs://$BUCKET" --member "serviceAccount:$OLD_SA" --role roles/storage.objectAdmin >/dev/null
  echo "waiting 90 s for that to take effect"
  sleep 90
  g run services update "$SERVICE" --region "$REGION" --command= --args= --min-instances=1 --no-cpu-throttling >/dev/null
  local url
  url=$(run_url)
  curl -sf -m 60 "$url/health" && echo
  say "Workers and MCP"
  set_clients "$url"
  say "Last, the site's proxy: set Vercel's RELAY_URL back to $url and redeploy"
}

status() {
  echo "VM relay:        $(on_vm 'sudo ~/caltab/on-vm.sh running' >/dev/null 2>&1 && echo running || echo 'not running')"
  echo "Cloud Run relay: $(g run services describe "$SERVICE" --region "$REGION" --format='value(spec.template.spec.containers[0].command)' | grep -q . && echo 'redirect only' || echo 'the relay')"
  echo "address:         $(ip 2>/dev/null || echo none)"
}

case "${1:-}" in
  create | cutover | point | rollback | status) "$1" ;;
  *) sed -n '2,10p' "$0"; exit 1 ;;
esac
