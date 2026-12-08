// The relay, with the limited agent token. Its limits are enforced there, not here.
export type Relay = (path: string, method?: string, body?: unknown) => Promise<any>;

export function relayClient(url: string, token: string): Relay {
  const base = url.replace(/\/$/, "");
  return async (path, method = "GET", body) => {
    const res = await fetch(base + path, {
      method,
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(20_000),
    });
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    if (!res.ok) throw new Error(data.error ?? `relay ${res.status}`);
    return data;
  };
}
