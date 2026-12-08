// How the relay calls the keeper service. On Cloud Run the keeper admits only the relay's own service
// identity, proved with an ID token from the metadata server, sent beside the shared token.
const METADATA = "http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/identity";

export function keeperClient(url: string, token: string, onCloudRun: boolean, request: typeof fetch = fetch) {
  const base = url.replace(/\/$/, "");
  let identity: { value: string; until: number } | null = null;

  async function idToken() {
    if (!onCloudRun) return null; // compose and self-hosting: the shared token alone
    if (!identity || identity.until < Date.now()) {
      const res = await request(`${METADATA}?audience=${encodeURIComponent(base)}`, { headers: { "metadata-flavor": "Google" }, signal: AbortSignal.timeout(5_000) });
      if (!res.ok) throw new Error(`no identity token (${res.status})`);
      identity = { value: await res.text(), until: Date.now() + 50 * 60_000 }; // they last an hour
    }
    return identity.value;
  }

  return async (path: "/accept" | "/land" | "/release", body: object) => {
    const id = await idToken();
    const res = await request(base + path, {
      method: "POST",
      // Cloud Run reads its check from this header and leaves Authorization to the keeper itself
      headers: { authorization: `Bearer ${token}`, ...(id && { "x-serverless-authorization": `Bearer ${id}` }) },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(20_000),
    });
    const data = (await res.json().catch(() => ({}))) as { signature: string; error?: string };
    // the status tells the keeper's own refusal (4xx) from an answer we cannot trust
    if (!res.ok) throw Object.assign(new Error(data.error ?? `keeper ${res.status}`), { status: res.status });
    return data;
  };
}
