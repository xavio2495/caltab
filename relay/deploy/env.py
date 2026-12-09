# The Cloud Run relay's settings, carried to another host without any secret passing through here.
#   spec NAME=VALUE...   on the operator's machine: stdin is `gcloud run services describe --format=json`,
#                        out is one line per setting: its value, or which secret version holds it
#   image                the same input, out is the image it runs
#   resolve SPEC PROJECT [FILES_DIR]
#                        on the VM: reads each secret with the VM's own identity and writes an env file. A secret the
#                        service mounts as a file is written to FILES_DIR instead (mode 0600), never into the env file
import base64, json, os, sys, urllib.error, urllib.request

def container(service):
    return service["spec"]["template"]["spec"]["containers"][0]

def spec(service, overrides):
    lines = {}
    for e in container(service).get("env", []):
        ref = e.get("valueFrom", {}).get("secretKeyRef")
        lines[e["name"]] = ("secret", f"{ref['name']}:{ref['key']}") if ref else ("plain", e.get("value", ""))
    # a secret mounted as a file, such as a key: its destination name, and the secret that holds it
    mounts = {m["name"]: m["mountPath"] for m in container(service).get("volumeMounts", [])}
    for v in service["spec"]["template"]["spec"].get("volumes", []):
        for item in v.get("secret", {}).get("items", []):
            if v["name"] in mounts:
                lines[f"file:{item['path']}"] = ("secret", f"{v['secret']['secretName']}:{item['key']}")
    for pair in overrides:
        name, _, value = pair.partition("=")
        lines[name] = ("plain", value)
    return "".join(f"{name}\t{kind}\t{value}\n" for name, (kind, value) in lines.items())

def get(url, headers, what="a secret"):
    try:
        with urllib.request.urlopen(urllib.request.Request(url, headers=headers), timeout=20) as r:
            return json.load(r)
    except urllib.error.HTTPError as e:
        # the address names the secret, never its value
        sys.exit(f"cannot read {what} ({e.code}, no access or no such secret or version): the VM's service account needs the Secret Manager Secret Accessor role on it, and the version must exist")

def resolve(path, project, files=None):
    metadata = os.environ.get("METADATA", "http://metadata.google.internal")
    secrets = os.environ.get("SECRETS_API", "https://secretmanager.googleapis.com")
    token = None
    for line in open(path):
        name, kind, value = line.rstrip("\n").split("\t", 2)
        if kind == "secret":
            token = token or get(f"{metadata}/computeMetadata/v1/instance/service-accounts/default/token", {"metadata-flavor": "Google"})["access_token"]
            secret, version = value.split(":")
            data = get(f"{secrets}/v1/projects/{project}/secrets/{secret}/versions/{version}:access", {"authorization": f"Bearer {token}"}, f"secret {secret}")
            value = base64.b64decode(data["payload"]["data"]).decode().strip()
            if name.startswith("file:"):
                if not files:
                    sys.exit(f"{name}: no directory given for files")
                os.makedirs(files, mode=0o700, exist_ok=True)
                target = os.path.join(files, os.path.basename(name[5:]))
                # created private, never written world-readable and then changed
                fd = os.open(target, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
                with os.fdopen(fd, "w") as f:
                    f.write(value)
                continue
        # single quotes keep Compose from reading $ inside a value
        if "'" in value or "\n" in value:
            sys.exit(f"{name}: a value with a quote or a line break cannot go in an env file")
        yield f"{name}='{value}'\n"

if __name__ == "__main__":
    if sys.argv[1] == "spec":
        sys.stdout.write(spec(json.load(sys.stdin), sys.argv[2:]))
    elif sys.argv[1] == "image":
        print(container(json.load(sys.stdin))["image"])
    else:
        sys.stdout.write("".join(resolve(sys.argv[2], sys.argv[3], sys.argv[4] if len(sys.argv) > 4 else None)))
