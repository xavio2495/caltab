// Sheets and Calendar REST calls as the worker's service account. No key file: Cloud Run uses the
// attached identity, a laptop impersonates it through gcloud. Tokens are never logged.
import { execFileSync } from "node:child_process";

const SCOPES = "https://www.googleapis.com/auth/spreadsheets,https://www.googleapis.com/auth/calendar.events";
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

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

/** What to log of a caught error. A hosted worker's logs carry no upstream text, which can quote cells. */
export const reason = (e: unknown) =>
  (globalThis as any).process?.env.WORKER_SERVICE_TOKEN ? String((e as { status?: number }).status ?? "failed") : (e as Error).message;

export async function api(method: string, url: string, body?: unknown): Promise<any> {
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(url, {
      method,
      headers: { authorization: `Bearer ${await token()}`, "content-type": "application/json" },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(60_000),
    });
    if (res.ok) return res.status === 204 ? null : res.json();
    // Quotas refill every minute.
    if (res.status !== 429 || attempt === 6) throw new ApiError(res.status, `google ${res.status}: ${(await res.text()).slice(0, 300)}`);
    await new Promise((done) => setTimeout(done, Math.min(2 ** attempt, 30) * 1000));
  }
}

export function sheets(id: string) {
  const call = (path: string, body?: unknown) =>
    api(body ? "POST" : "GET", `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(id)}${path}`, body);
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
    meta: (fields = "sheets.properties") => call(`?fields=${encodeURIComponent(fields)}`),
    update: (requests: unknown[]) => call(":batchUpdate", { requests }),
  };
}

export type Sheets = ReturnType<typeof sheets>;

/** The same sheet, reading its list of tabs once until something changes the tabs. For one tick. */
export function oneTick(s: Sheets): Sheets {
  let tabs: Promise<any> | undefined;
  return {
    ...s,
    meta: (fields?: string) => (fields ? s.meta(fields) : (tabs ??= s.meta())),
    update: async (requests: unknown[]) => {
      const done = await s.update(requests);
      tabs = undefined;
      return done;
    },
  };
}
