import { ApiError } from "./google.ts";
import type { Relay } from "./orders.ts";

export function relayClient(url: string, token: string, extra: Record<string, string> = {}): Relay {
  const base = url.trim().replace(/\/$/, "");
  const secret = token.trim();
  // checked here without quoting either: fetch would put a bad header value into its error
  if (!/^[\x21-\x7e]+$/.test(secret)) throw new Error("RELAY_TOKEN has characters a header cannot carry");
  if (!/^https:\/\/|^http:\/\/(localhost|127\.0\.0\.1)(:|\/|$)/.test(base)) throw new Error("RELAY_URL must be https (http only for localhost)");
  return async (path, method = "GET", body) => {
    const res = await fetch(base + path, {
      method,
      headers: { ...extra, authorization: `Bearer ${secret}`, "content-type": "application/json" },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(20_000),
    });
    if (!res.ok) throw new ApiError(res.status, ((await res.json().catch(() => ({}))) as { error?: string }).error ?? `relay ${res.status}`);
    return res.json();
  };
}
