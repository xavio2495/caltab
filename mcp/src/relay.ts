// The relay, with the limited agent token. Its limits are enforced there, not here.
export type Relay = (path: string, method?: string, body?: unknown) => Promise<any>;

// `as`: on a hosted relay, whose account this is and which of its AI sign-ins
export function relayClient(url: string, token: string, as: Record<string, string> = {}): Relay {
  const base = url.replace(/\/$/, "");
  return async (path, method = "GET", body) => {
    const res = await fetch(base + path, {
      method,
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json", ...as },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(20_000),
    });
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    if (!res.ok) throw new Error(data.error ?? `relay ${res.status}`);
    return data;
  };
}
