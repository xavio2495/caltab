// An OAuth 2.1 authorization server with exactly one user: the owner, who proves it with Google.
// Everything it hands out is signed with MCP_SECRET, so nothing needs a database;
// changing the secret signs every client out.
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import type { OAuthServerProvider } from "@modelcontextprotocol/sdk/server/auth/provider.js";
import { InvalidGrantError, InvalidRequestError, InvalidTokenError } from "@modelcontextprotocol/sdk/server/auth/errors.js";
import type { OAuthClientInformationFull } from "@modelcontextprotocol/sdk/shared/auth.js";

export type Owner = { version?: string; secret: string; email: string; googleId: string; googleSecret: string; publicUrl: string; fetch?: typeof fetch };

const CLAUDE = ["https://claude.ai/api/mcp/auth_callback", "https://claude.com/api/mcp/auth_callback"];
export const allowedRedirect = (uri: string) => {
  if (CLAUDE.includes(uri)) return true;
  const u = URL.canParse(uri) ? new URL(uri) : null;
  // a client on the user's own machine
  return u?.protocol === "http:" && ["localhost", "127.0.0.1"].includes(u.hostname);
};

export function ownerAuth(o: Owner) {
  if (o.secret.length < 32) throw new Error("MCP_SECRET must be at least 32 characters");
  if (!o.email || !o.googleId || !o.googleSecret) throw new Error("OWNER_EMAIL, GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET are required");
  const resource = new URL("/mcp", o.publicUrl).href;
  // raising the version signs every client out (refresh tokens last 30 days)
  const mac = (text: string) => createHmac("sha256", `${o.secret}:${o.version ?? "1"}`).update(text).digest();
  const seal = (kind: string, data: object, seconds: number) => {
    const body = Buffer.from(JSON.stringify({ ...data, kind, exp: Math.floor(Date.now() / 1000) + seconds })).toString("base64url");
    return `${body}.${mac(body).toString("base64url")}`;
  };
  const unseal = (kind: string, token: string): any => {
    const [body, sig] = String(token).split(".");
    const given = Buffer.from(sig ?? "", "base64url");
    if (!body || given.length !== 32 || !timingSafeEqual(given, mac(body))) return null;
    const data = JSON.parse(Buffer.from(body, "base64url").toString());
    return data.kind === kind && data.exp > Date.now() / 1000 ? data : null;
  };
  const used = new Set<string>(); // shortcut: one instance only; codes live 60 s

  const tokens = (clientId: string) => ({
    access_token: seal("access", { clientId }, 3600),
    token_type: "bearer",
    expires_in: 3600,
    refresh_token: seal("refresh", { clientId }, 30 * 86_400),
  });

  const provider: OAuthServerProvider = {
    clientsStore: {
      getClient(clientId) {
        const c = unseal("client", clientId);
        return c ? { client_id: clientId, redirect_uris: c.redirect_uris, client_name: c.client_name, token_endpoint_auth_method: "none" } : undefined;
      },
      registerClient(client) {
        if (!client.redirect_uris.length || !client.redirect_uris.every((u) => allowedRedirect(String(u))))
          throw new InvalidRequestError("this server only returns to Claude or to a client on your own machine");
        const info = { redirect_uris: client.redirect_uris.map(String), client_name: String(client.client_name ?? "").slice(0, 80) };
        return { ...info, client_id: seal("client", info, 365 * 86_400), token_endpoint_auth_method: "none" } as OAuthClientInformationFull;
      },
    },
    async authorize(client, params, res) {
      if (params.resource && params.resource.href.replace(/\/$/, "") !== resource) throw new InvalidRequestError("unknown resource");
      const state = seal("flow", { clientId: client.client_id, redirectUri: params.redirectUri, challenge: params.codeChallenge, state: params.state }, 600);
      const google = new URL("https://accounts.google.com/o/oauth2/v2/auth");
      google.search = String(new URLSearchParams({ client_id: o.googleId, redirect_uri: new URL("/google/callback", o.publicUrl).href, response_type: "code", scope: "openid email", prompt: "select_account", state }));
      res.redirect(google.href);
    },
    async challengeForAuthorizationCode(client, code) {
      const c = unseal("code", code);
      if (c?.clientId !== client.client_id) throw new InvalidGrantError("unknown code");
      return c.challenge;
    },
    async exchangeAuthorizationCode(client, code, _verifier, redirectUri) {
      const c = unseal("code", code);
      if (c?.clientId !== client.client_id || used.has(c.jti) || (redirectUri !== undefined && redirectUri !== c.redirectUri)) throw new InvalidGrantError("unknown or used code");
      used.add(c.jti);
      return tokens(client.client_id);
    },
    async exchangeRefreshToken(client, token) {
      if (unseal("refresh", token)?.clientId !== client.client_id) throw new InvalidGrantError("unknown refresh token");
      return tokens(client.client_id);
    },
    async verifyAccessToken(token) {
      const a = unseal("access", token);
      if (!a) throw new InvalidTokenError("invalid or expired token");
      return { token, clientId: a.clientId, scopes: [], expiresAt: a.exp, resource: new URL(resource) };
    },
  };

  // Google sends the browser back here. Only the owner gets further, to a screen that asks first.
  async function googleCallback(code: string, state: string) {
    const flow = unseal("flow", state);
    if (!flow || !code) return null;
    const res = await (o.fetch ?? fetch)("https://oauth2.googleapis.com/token", {
      method: "POST",
      body: new URLSearchParams({ code, client_id: o.googleId, client_secret: o.googleSecret, redirect_uri: new URL("/google/callback", o.publicUrl).href, grant_type: "authorization_code" }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) return null;
    // received directly from Google over TLS, so its claims need no separate signature check
    const { id_token } = (await res.json()) as { id_token?: string };
    const claims = JSON.parse(Buffer.from(id_token?.split(".")[1] ?? "", "base64url").toString() || "{}");
    const owner = ["https://accounts.google.com", "accounts.google.com"].includes(claims.iss) && claims.aud === o.googleId &&
      claims.exp > Date.now() / 1000 && claims.email_verified === true && String(claims.email).toLowerCase() === o.email.toLowerCase();
    return owner ? { returnsTo: new URL(flow.redirectUri).host, ticket: seal("ticket", flow, 300) } : null;
  }

  // The owner pressed Allow: send the client its one-time code.
  function consent(ticket: string) {
    const t = unseal("ticket", ticket);
    if (!t) return null;
    const url = new URL(t.redirectUri);
    url.searchParams.set("code", seal("code", { clientId: t.clientId, redirectUri: t.redirectUri, challenge: t.challenge, jti: randomBytes(12).toString("hex") }, 60));
    if (t.state !== undefined) url.searchParams.set("state", t.state);
    return url.href;
  }

  return { provider, googleCallback, consent, resource };
}
