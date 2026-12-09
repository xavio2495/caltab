# env.py against a stand-in metadata server and Secret Manager: a secret mounted as a file goes to a private file,
# never into the env file, and a secret the VM may not read stops everything with a clear message.
import base64, json, os, stat, sys, tempfile, threading, unittest
from http.server import BaseHTTPRequestHandler, HTTPServer
import env

SECRETS = {"caltab-keeper-token": "tok", "caltab-keeper-key": "[1,2,3]"}

class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        if "service-accounts/default/token" in self.path:
            return self.reply(200, {"access_token": "t"})
        name = self.path.split("/secrets/")[1].split("/")[0]
        if name == "caltab-denied":
            return self.reply(403, {})
        self.reply(200, {"payload": {"data": base64.b64encode(SECRETS[name].encode()).decode()}})
    def reply(self, code, body):
        self.send_response(code); self.send_header("content-type", "application/json"); self.end_headers()
        self.wfile.write(json.dumps(body).encode())
    def log_message(self, *a): pass

class Test(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.server = HTTPServer(("127.0.0.1", 0), Handler)
        threading.Thread(target=cls.server.serve_forever, daemon=True).start()
        os.environ["METADATA"] = os.environ["SECRETS_API"] = f"http://127.0.0.1:{cls.server.server_port}"
    @classmethod
    def tearDownClass(cls): cls.server.shutdown()

    service = {"spec": {"template": {"spec": {
        "containers": [{"image": "x", "env": [{"name": "KEEPER_TOKEN", "valueFrom": {"secretKeyRef": {"name": "caltab-keeper-token", "key": "1"}}}, {"name": "DUTY", "value": "d"}], "volumeMounts": [{"name": "v", "mountPath": "/secrets"}]}],
        "volumes": [{"name": "v", "secret": {"secretName": "caltab-keeper-key", "items": [{"key": "1", "path": "keeper.json"}]}}]}}}}

    def spec(self, service=None):
        path = tempfile.mktemp()
        open(path, "w").write(env.spec(service or self.service, []))
        return path

    def test_a_file_secret_goes_to_a_private_file_and_not_the_env_file(self):
        files = tempfile.mkdtemp()
        out = "".join(env.resolve(self.spec(), "p", files))
        self.assertEqual(out, "KEEPER_TOKEN='tok'\nDUTY='d'\n")
        self.assertNotIn("1,2,3", out)
        target = os.path.join(files, "keeper.json")
        self.assertEqual(open(target).read(), "[1,2,3]")
        self.assertEqual(stat.S_IMODE(os.stat(target).st_mode), 0o600)

    def test_a_secret_the_vm_cannot_read_stops_with_a_clear_message(self):
        service = json.loads(json.dumps(self.service))
        service["spec"]["template"]["spec"]["volumes"][0]["secret"]["secretName"] = "caltab-denied"
        with self.assertRaises(SystemExit) as raised:
            "".join(env.resolve(self.spec(service), "p", tempfile.mkdtemp()))
        self.assertIn("Secret Accessor", str(raised.exception))
        self.assertIn("caltab-denied", str(raised.exception))

if __name__ == "__main__":
    unittest.main()
