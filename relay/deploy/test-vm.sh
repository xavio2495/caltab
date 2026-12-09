#!/bin/bash
# vm.sh against a stand-in gcloud: the two places where writing twice must be impossible.
set -u
cd "$(dirname "$0")"
T=$(mktemp -d)
mkdir "$T/bin"
cat > "$T/bin/gcloud" <<'F'
#!/bin/bash
a="$*"; a="${a#--project ether8-testnet --quiet }"
echo "$a" >> "$LOG"
case "$a" in
  "run services describe caltab-relay"*format=json) echo '{"spec":{"template":{"spec":{"containers":[{"image":"x/relay:1","env":[{"name":"PUBLIC_URL","value":"https://old.example"},{"name":"NEW_TOKEN","valueFrom":{"secretKeyRef":{"name":"caltab-new-secret","key":"latest"}}}]}]}}}}' ;;
  "run services describe caltab-keeper"*format=json) echo '{"spec":{"template":{"spec":{"containers":[{"image":"x/relay:1","env":[{"name":"KEEPER_TOKEN","valueFrom":{"secretKeyRef":{"name":"caltab-keeper-token","key":"1"}}},{"name":"KEEPER_MAX_PER_WALLET","value":"2"}],"volumeMounts":[{"name":"k","mountPath":"/secrets"}]}],"volumes":[{"name":"k","secret":{"secretName":"caltab-keeper-key","items":[{"key":"1","path":"keeper.json"}]}}]}}}}' ;;
  *"containers[0].command"*) echo "${REDIRECT:-}" ;;
  *"value(status.url)"*) echo https://old.run.app ;;
  "compute addresses describe"*) echo 203.0.113.5 ;;
  "compute instances describe"*) echo "${VM_STATUS:-TERMINATED}" ;;
  "compute scp"*) for f in "$@"; do case "$f" in */spec) cp "$f" "$LOG.spec" ;; */keeper-spec) cp "$f" "$LOG.keeper" ;; */vars) grep ^IMAGE= "$f" >> "$LOG.images" ;; esac; done ;;
  # the script left on the VM by the cutover has no `image`: it says nothing and succeeds
  *"on-vm.sh image"*) ;;
  *"docker inspect"*) echo x/relay:old ;;
  *"awk -F"*) echo https://kept.example ;;
  *"on-vm.sh running"*) exit "${RUNNING:-1}" ;;
  *"on-vm.sh prepare && "*) exit 0 ;;
  *"on-vm.sh prepare"*) exit "${PULL_FAILS:-0}" ;;
  *"on-vm.sh swap"*) exit "${SWAP_FAILS:-0}" ;;
  "builds submit"*) exit 0 ;;
  *"on-vm.sh stop"*) exit "${UNREACHABLE:-0}" ;;
  *"on-vm.sh wipe"*) exit "${WIPE_FAILS:-0}" ;;
  *"--command true") exit "${UNREACHABLE:-0}" ;;
  *get-iam-policy*) [ -n "${LISTING_FAILS:-}" ] && exit 1; echo "{\"members\":[\"serviceAccount:${STILL:-nobody}@ether8-testnet.iam.gserviceaccount.com\"]}" ;;
esac
F
printf '#!/bin/bash\n' > "$T/bin/sleep"
printf '#!/bin/bash\necho "{}"\n' > "$T/bin/curl"
chmod +x "$T"/bin/*
failed=0
run() { : > "$T/log"; : > "$T/log.images"; env PATH="$T/bin:$PATH" LOG="$T/log" "$@" > "$T/out" 2>&1; code=$?; }
count() { grep -c -- "$1" "$T/log"; }
check() { if [ "$2" = "$3" ]; then echo "ok  $1"; else echo "FAIL $1: $2, wanted $3"; failed=1; fi; }

run ./vm.sh cutover
check "cutover succeeds, starts the VM and points the clients" "$code/$(count 'on-vm.sh start')/$(count 'update caltab-mcp ')" 0/1/1
check "cutover gives the VM its write back" "$(count 'add-iam-policy-binding gs://.*relay-vm@')" 1
check "the VM's public address is its own" "$(grep -c 'PUBLIC_URL.*https://relay.xavio.dev' "$T/log.spec")" 1
run LISTING_FAILS=1 ./vm.sh cutover
check "cutover: a failed listing starts nothing" "$code/$(count 'on-vm.sh start')" 1/0
run STILL=caltab-relay ./vm.sh cutover
check "cutover: Cloud Run still able to write starts nothing" "$code/$(count 'on-vm.sh start')" 1/0

order() { grep -nE 'remove-iam-policy-binding.*relay-vm@|compute instances start|on-vm.sh wipe|update caltab-relay .*--command=node|add-iam-policy-binding.*relay-vm@|on-vm.sh start' "$T/log" | sed -E 's/.*(remove-iam|instances start|wipe|--command=node|add-iam|on-vm.sh start).*/\1/' | paste -sd'>'; }
run ./vm.sh cutover
check "cutover clears the VM while it cannot write, before anything live" "$(order)" 'remove-iam>instances start>wipe>--command=node>add-iam>on-vm.sh start'
run WIPE_FAILS=1 ./vm.sh cutover
check "cutover: a VM that cannot be cleared leaves Cloud Run alone" "$code/$(count 'command=node')/$(count 'on-vm.sh start')" 1/0/0
run REDIRECT=node VM_STATUS=RUNNING UNREACHABLE=1 ./vm.sh cutover
check "cutover: a live VM that cannot be reached is not touched" "$code/$(count 'iam-policy-binding')/$(count 'wipe')" 1/0/0

cloud_writes() { count 'add-iam-policy-binding gs://.*caltab-relay@'; }
run ./vm.sh rollback
check "rollback removes the VM's write and restores Cloud Run's" "$code/$(count 'remove-iam-policy-binding.*relay-vm@')/$(cloud_writes)" 0/1/1
run UNREACHABLE=1 VM_STATUS=RUNNING ./vm.sh rollback
check "rollback: unreachable VM, but its write is removed" "$code/$(count 'compute instances stop')/$(cloud_writes)" 0/1/1
run STILL=caltab-relay-vm ./vm.sh rollback
check "rollback: write not removed, but the machine is off" "$code/$(cloud_writes)" 0/1
run LISTING_FAILS=1 UNREACHABLE=1 VM_STATUS=RUNNING ./vm.sh rollback
check "rollback: neither possible changes nothing" "$code/$(cloud_writes)/$(count 'run services update')" 1/0/0
sent() { sed 's/IMAGE=//' "$T/log.images" | paste -sd'>'; }
live=(REDIRECT=node RUNNING=0)
run "${live[@]}" ./vm.sh update x/relay:new
check "update swaps in the new image without wiping or rebuilding" "$code/$(sent)/$(count 'on-vm.sh swap')/$(count 'wipe')/$(count 'on-vm.sh start')/$(count 'builds submit')" 0/x/relay:new/1/0/0/0
check "update keeps the VM's public address and says how to go back" "$(grep -c 'PUBLIC_URL.*https://kept.example' "$T/log.spec")/$(grep -c 'vm.sh update x/relay:old' "$T/out")" 1/1
run "${live[@]}" PULL_FAILS=1 ./vm.sh update x/relay:new
check "update: an image that cannot be fetched touches nothing" "$code/$(sent)/$(count 'on-vm.sh swap')" '1/x/relay:new>x/relay:old/0'
run "${live[@]}" SWAP_FAILS=1 ./vm.sh update x/relay:new
check "update: an unhealthy image is replaced by the previous one" "$code/$(sent)/$(count 'prepare && ')" '1/x/relay:new>x/relay:old/1'
run RUNNING=0 ./vm.sh update x/relay:new
check "update: refused while Cloud Run is still the relay" "$code/$(count 'compute scp')" 1/0

run "${live[@]}" ./vm.sh update x/relay:new
check "update gives Cloud Run the same image, for a later rollback" "$(count 'update caltab-relay .*--image x/relay:new')" 1
run "${live[@]}" SWAP_FAILS=1 ./vm.sh update x/relay:new
check "update: a failed one leaves Cloud Run's image alone" "$(count 'update caltab-relay .*--image')" 0
run "${live[@]}" ./vm.sh update x/relay:old
check "update: the running image is not replaced by itself" "$code/$(count 'compute scp')/$(count 'builds submit')" 1/0/0
run ./vm.sh rollback
check "rollback runs the VM's current image on Cloud Run" "$(count 'update caltab-relay .*--command= .*--image=x/relay:old')" 1

run "${live[@]}" ./vm.sh drill
check "drill only sends the scripts and runs the drill" "$code/$(count 'on-vm.sh drill')/$(count 'swap')/$(count 'wipe')/$(sent)" 0/1/0/0/x/relay:old

run "${live[@]}" ./vm.sh update x/relay:new
check "update lets the VM read a secret added since it was made" "$(count 'secrets add-iam-policy-binding caltab-new-secret .*relay-vm@')" 1

run "${live[@]}" ./vm.sh update x/relay:new
check "update sends the keeper's settings, with its jobs on the VM's disk and the key as a file" "$(grep -c 'KEEPER_JOBS_FILE.*plain.*/app/data/keeper-jobs.db' "$T/log.keeper")/$(grep -c 'file:keeper.json.*secret.*caltab-keeper-key:1' "$T/log.keeper")/$(grep -c 'KEEPER_TOKEN.*secret' "$T/log.keeper")" 1/1/1
check "update points the relay at the keeper beside it" "$(grep -c 'KEEPER_URL.*plain.*http://keeper:8789' "$T/log.spec")" 1
check "update lets the VM read the keeper's token but never grants its key" "$(count 'secrets add-iam-policy-binding caltab-keeper-token')/$(count 'caltab-keeper-key')" 1/0
run "${live[@]}" KEEPER_ON_VM=no ./vm.sh update x/relay:new
check "KEEPER_ON_VM=no leaves the keeper where it is" "$(grep -c 'KEEPER_URL.*http://keeper' "$T/log.spec")/$(count 'describe caltab-keeper')" 0/0
run "${live[@]}" ./vm.sh keeper-check
check "keeper-check only sends the scripts and asks the keeper" "$code/$(count 'on-vm.sh keeper-check')/$(count 'swap')/$(count 'wipe')" 0/1/0/0

rm -rf "$T"
exit $failed
