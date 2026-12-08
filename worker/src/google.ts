// Sheets REST calls as the worker's service account. No key file: Cloud Run uses the
// attached identity, a laptop impersonates it through gcloud. Tokens are never logged.
import { execFileSync } from "node:child_process";

const SCOPES = "https://www.googleapis.com/auth/spreadsheets";
let cached = { token: "", until: 0 };

async function token() {
  if (cached.until > Date.now()) return cached.token;
  if (process.env.K_SERVICE) {
    const res = await fetch(`http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token?scopes=${SCOPES}`, {
      headers: { "Metadata-Flavor": "Google" },
    });
    if (!res.ok) throw new Error(`metadata token ${res.status}`);
    const t = (await res.json()) as { access_token: string; expires_in: number };
    cached = { token: t.access_token, until: Date.now() + (t.expires_in - 60) * 1000 };
  } else {
    const account = process.env.CALTAB_SERVICE_ACCOUNT;
    if (!account) throw new Error("set CALTAB_SERVICE_ACCOUNT");
    const out = execFileSync("gcloud", ["auth", "print-access-token", `--impersonate-service-account=${account}`, `--scopes=${SCOPES}`], {
      stdio: ["ignore", "pipe", "pipe"],
    });
    cached = { token: out.toString().trim(), until: Date.now() + 30 * 60_000 };
  }
  return cached.token;
}

export type Cell = string | number | boolean;
export type Write = [range: string, values: Cell[][]];

export function sheets(id: string) {
  const call = async (path: string, body?: unknown): Promise<any> => {
    for (let attempt = 0; ; attempt++) {
      const res = await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(id)}${path}`, {
        method: body ? "POST" : "GET",
        headers: { authorization: `Bearer ${await token()}`, "content-type": "application/json" },
        body: body ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(60_000),
      });
      if (res.ok) return res.json();
      // The quota (60 reads and 60 writes a minute) refills every minute.
      if (res.status !== 429 || attempt === 6) throw new Error(`sheets ${res.status}: ${(await res.text()).slice(0, 300)}`);
      await new Promise((done) => setTimeout(done, Math.min(2 ** attempt, 30) * 1000));
    }
  };
  return {
    async get(ranges: string[], render: "UNFORMATTED_VALUE" | "FORMULA" = "UNFORMATTED_VALUE"): Promise<Cell[][][]> {
      const query = ranges.map((r) => `ranges=${encodeURIComponent(r)}`).join("&");
      const res = await call(`/values:batchGet?valueRenderOption=${render}&${query}`);
      return res.valueRanges.map((v: { values?: Cell[][] }) => v.values ?? []);
    },
    async set(data: Write[], input: "RAW" | "USER_ENTERED" = "RAW") {
      await call("/values:batchUpdate", { valueInputOption: input, data: data.map(([range, values]) => ({ range, values })) });
    },
    async clear(ranges: string[]) {
      await call("/values:batchClear", { ranges });
    },
    meta: () => call("?fields=sheets.properties"),
    update: (requests: unknown[]) => call(":batchUpdate", { requests }),
  };
}

export type Sheets = ReturnType<typeof sheets>;
