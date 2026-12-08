# The Cloud Run relay's settings, carried to another host without any secret passing through here.
#   spec NAME=VALUE...   on the operator's machine: stdin is `gcloud run services describe --format=json`,
#                        out is one line per setting: its value, or which secret version holds it
#   image                the same input, out is the image it runs
#   resolve SPEC PROJECT on the VM: reads each secret with the VM's own identity and writes an env file
import base64, json, os, sys, urllib.request

def container(service):
    return service["spec"]["template"]["spec"]["containers"][0]

def spec(service, overrides):
    lines = {}
    for e in container(service).get("env", []):
        ref = e.get("valueFrom", {}).get("secretKeyRef")
        lines[e["name"]] = ("secret", f"{ref['name']}:{ref['key']}") if ref else ("plain", e.get("value", ""))
    for pair in overrides:
        name, _, value = pair.partition("=")
        lines[name] = ("plain", value)
    return "".join(f"{name}\t{kind}\t{value}\n" for name, (kind, value) in lines.items())

def get(url, headers):
    with urllib.request.urlopen(urllib.request.Request(url, headers=headers), timeout=20) as r:
        return json.load(r)

def resolve(path, project):
    metadata = os.environ.get("METADATA", "http://metadata.google.internal")
    secrets = os.environ.get("SECRETS_API", "https://secretmanager.googleapis.com")
    token = None
    for line in open(path):
        name, kind, value = line.rstrip("\n").split("\t", 2)
        if kind == "secret":
            token = token or get(f"{metadata}/computeMetadata/v1/instance/service-accounts/default/token", {"metadata-flavor": "Google"})["access_token"]
            secret, version = value.split(":")
            data = get(f"{secrets}/v1/projects/{project}/secrets/{secret}/versions/{version}:access", {"authorization": f"Bearer {token}"})
            value = base64.b64decode(data["payload"]["data"]).decode().strip()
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
        sys.stdout.write("".join(resolve(sys.argv[2], sys.argv[3])))
