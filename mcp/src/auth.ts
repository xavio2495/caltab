// An OAuth 2.1 authorization server for the owner's wallets only, proved by signing a message.
// Everything it hands out is signed with MCP_SECRET, so nothing needs a database;
// changing the secret signs every client out.
import { createHmac, createPublicKey, randomBytes, timingSafeEqual, verify } from "node:crypto";
import type { OAuthServerProvider } from "@modelcontextprotocol/sdk/server/auth/provider.js";
import { InvalidGrantError, InvalidRequestError, InvalidTokenError } from "@modelcontextprotocol/sdk/server/auth/errors.js";
import type { OAuthClientInformationFull } from "@modelcontextprotocol/sdk/shared/auth.js";

export type Owner = {
  version?: string; secret: string; wallets: string[]; publicUrl: string; loopback?: boolean;
  // hosted: any wallet may sign in, and the relay says which round of its sign-ins is current
  current?: (wallet: string) => Promise<string>;
};
export type Consent = { message: string; ticket: string; returnsTo: string };

const BASE58 = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
// a wallet address is the ed25519 public key in base58
function publicKey(address: string) {
  let n = 0n;
  for (const c of address) n = n * 58n + BigInt(BASE58.indexOf(c));
  const hex = n.toString(16);
  const bytes = Buffer.concat([Buffer.alloc(/^1*/.exec(address)![0].length), Buffer.from(n ? "0".repeat(hex.length % 2) + hex : "", "hex")]);
  if (![...address].every((c) => BASE58.includes(c)) || bytes.length !== 32) throw new Error(`OWNER_WALLET: not a wallet address: ${address}`);
  return createPublicKey({ key: { kty: "OKP", crv: "Ed25519", x: bytes.toString("base64url") }, format: "jwk" });
}

const CLAUDE = ["https://claude.ai/api/mcp/auth_callback", "https://claude.com/api/mcp/auth_callback"];
// A signature can be asked for on any site, and whoever started the flow gets the code. So by default it
// only goes back to Claude; a client on this machine is allowed when the server runs there too.
export const allowedRedirect = (uri: string, loopback = false) => {
  if (CLAUDE.includes(uri)) return true;
  if (!loopback) return false;
  const u = URL.canParse(uri) ? new URL(uri) : null;
  return u?.protocol === "http:" && ["localhost", "127.0.0.1"].includes(u.hostname);
};

export function ownerAuth(o: Owner, show: (res: any, consent: Consent) => void) {
  if (o.secret.length < 32) throw new Error("MCP_SECRET must be at least 32 characters");
  if (!o.wallets.length && !o.current) throw new Error("OWNER_WALLET is required");
  // who may sign in, unless hosted
  const owners = new Map(o.wallets.map((w) => [w, publicKey(w)]));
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
  // Hosted tokens name their wallet. Should this server go back to one owner with the same secret, a
  // stranger's must not reach the owner's relay; tokens from before they named one are the owner's.
  const welcome = (t: any) => Boolean(o.current ? t.sub : !t.sub || owners.has(t.sub));
  const used = new Set<string>(); // shortcut: one instance and its lifetime only; after a restart a used refresh token works once more

  // what the wallet signs; every line comes from the sealed ticket, except the address
  const message = (t: any, address: string) => `${new URL(o.publicUrl).host} wants you to sign in with your Solana account:
${address}

Allow "${t.name}" (returns to ${new URL(t.redirectUri).host}) to read your orders and positions, draft orders you must still sign, and keep watches. This signs no transaction and moves no funds.

URI: ${resource}
Version: 1
Chain ID: devnet
Nonce: ${t.nonce}
Issued At: ${new Date(t.issued * 1000).toISOString()}
Expiration Time: ${new Date((t.issued + 300) * 1000).toISOString()}`;

  const tokens = (clientId: string, who: { sub: string; v: string }) => ({
    access_token: seal("access", { clientId, ...who }, 3600),
    token_type: "bearer",
    expires_in: 3600,
    refresh_token: seal("refresh", { clientId, ...who, jti: randomBytes(12).toString("hex") }, 30 * 86_400),
  });

  const provider: OAuthServerProvider = {
    clientsStore: {
      getClient(clientId) {
        const c = unseal("client", clientId);
        // checked again here, so switching loopback off also ends the clients registered while it was on
        return c?.redirect_uris.every((u: string) => allowedRedirect(u, o.loopback)) ? { client_id: clientId, redirect_uris: c.redirect_uris, client_name: c.client_name, token_endpoint_auth_method: "none" } : undefined;
      },
      registerClient(client) {
        if (!client.redirect_uris.length || !client.redirect_uris.every((u) => allowedRedirect(String(u), o.loopback)))
          throw new InvalidRequestError(o.loopback ? "this server only returns to Claude or to a client on your own machine" : "this server only returns to Claude");
        const info = { redirect_uris: client.redirect_uris.map(String), client_name: String(client.client_name ?? "").slice(0, 80) };
        return { ...info, client_id: seal("client", info, 365 * 86_400), token_endpoint_auth_method: "none" } as OAuthClientInformationFull;
      },
    },
    async authorize(client, params, res) {
      if (params.resource && params.resource.href.replace(/\/$/, "") !== resource) throw new InvalidRequestError("unknown resource");
      const flow = {
        clientId: client.client_id, redirectUri: params.redirectUri, challenge: params.codeChallenge, state: params.state,
        // the client chose its name: nothing in it may pass for another line of the message
        name: (client.client_name ?? "").replace(/[^\p{L}\p{N} ._-]/gu, "").trim() || "an unnamed app",
        nonce: randomBytes(16).toString("hex"),
        issued: Math.floor(Date.now() / 1000),
      };
      show(res, { message: message(flow, "{address}"), ticket: seal("ticket", flow, 300), returnsTo: new URL(params.redirectUri).host });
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
      return tokens(client.client_id, { sub: c.sub, v: c.v });
    },
    async exchangeRefreshToken(client, token) {
      const r = unseal("refresh", token);
      if (r?.clientId !== client.client_id || !welcome(r)) throw new InvalidGrantError("unknown refresh token");
      if (o.current && (await o.current(r.sub)) !== r.v) throw new InvalidGrantError("this sign-in was revoked");
      // each is good once; marked after the await above, so two at once cannot both pass
      const one = r.jti ?? token;
      if (used.has(one)) throw new InvalidGrantError("this refresh token was already used");
      used.add(one);
      return tokens(client.client_id, { sub: r.sub, v: r.v });
    },
    async verifyAccessToken(token) {
      const a = unseal("access", token);
      if (!a || !welcome(a)) throw new InvalidTokenError("invalid or expired token");
      return { token, clientId: a.clientId, scopes: [], expiresAt: a.exp, resource: new URL(resource), extra: { sub: a.sub, v: a.v } };
    },
  };

  // An owner signed the message: send the client its one-time code.
  async function consent(ticket: string, address: string, signature: string) {
    const t = unseal("ticket", ticket);
    if (!t || used.has(t.nonce)) return { error: 400 as const };
    let key = owners.get(address);
    try {
      if (o.current) key = publicKey(address);
    } catch {
      return { error: 403 as const };
    }
    if (!key || !verify(null, Buffer.from(message(t, address)), key, Buffer.from(signature, "base64"))) return { error: 403 as const };
    let v = "0";
    if (o.current) {
      try {
        v = await o.current(address);
      } catch {
        return { error: 404 as const };
      }
    }
    if (used.has(t.nonce)) return { error: 400 as const };
    used.add(t.nonce);
    const url = new URL(t.redirectUri);
    url.searchParams.set("code", seal("code", { sub: address, v, clientId: t.clientId, redirectUri: t.redirectUri, challenge: t.challenge, jti: randomBytes(12).toString("hex") }, 60));
    if (t.state !== undefined) url.searchParams.set("state", t.state);
    return { url: url.href };
  }

  return { provider, consent, resource };
}
