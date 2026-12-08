import { ApiError } from "./google.ts";
import type { Relay } from "./orders.ts";

export function relayClient(url: string, token: string): Relay {
  const base = url.replace(/\/$/, "");
  return async (path, method = "GET", body) => {
    const res = await fetch(base + path, {
      method,
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(20_000),
    });
    if (!res.ok) throw new ApiError(res.status, ((await res.json().catch(() => ({}))) as { error?: string }).error ?? `relay ${res.status}`);
    return res.json();
  };
}
