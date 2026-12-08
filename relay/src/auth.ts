// Who is asking, on a hosted relay: a wallet that signed a sign-in message (a session cookie, for the
// site), or a token that wallet made for a client it runs itself. Only hashes of either are kept, and
// nothing here ever holds or uses a wallet's key.
import { createHash, createHmac, createPublicKey, randomBytes, timingSafeEqual, verify } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import { address, getAddressEncoder } from "@solana/kit";
import { RowError } from "./rows.ts";

const COOKIE = "__Host-caltab";
const SESSION_MS = 7 * 86_400_000;
const SIGN_IN_MS = 5 * 60_000;
const MAX_TOKENS = 5;
const hash = (secret: string) => createHash("sha256").update(secret).digest("hex");

/** `site`: the origin people sign in on, e.g. https://example.org. */
export function accounts(db: DatabaseSync, secret: string, site: string) {
  const host = new URL(site).host;
  const mac = (text: string) => createHmac("sha256", `${secret}:sign-in`).update(text).digest();
  const wallet = (value: unknown) => {
    try {
      return address(value as string);
    } catch {
      throw new RowError(400, "bad wallet");
    }
  };
  // every line but the address comes from the sealed ticket, so a signature cannot be moved elsewhere
  const message = (who: string, nonce: string, issued: number) => `${host} wants you to sign in with your Solana account:
${who}

Sign in to Caltab. This signs no transaction and moves no funds.

URI: ${site}
Version: 1
Chain ID: devnet
Nonce: ${nonce}
Issued At: ${new Date(issued).toISOString()}
Expiration Time: ${new Date(issued + SIGN_IN_MS).toISOString()}`;

  const cookie = (value: string, seconds: number) => `${COOKIE}=${value}; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=${seconds}`;
  const sessionHash = (header = "") => {
    const value = header.match(new RegExp(`(?:^|;\\s*)${COOKIE}=([A-Za-z0-9_-]{43})(?:;|$)`))?.[1];
    return value ? hash(value) : null;
  };

  return {
    site,

    challenge(who: unknown) {
      const nonce = randomBytes(16).toString("hex");
      const issued = Date.now();
      const body = `${wallet(who)}.${nonce}.${issued}`;
      return { message: message(wallet(who), nonce, issued), ticket: `${body}.${mac(body).toString("base64url")}` };
    },

    // The wallet's signature over exactly that message, once: answers with the session cookie.
    signIn(ticket: unknown, signature: unknown) {
      const [who, nonce, issued, sig] = String(ticket).split(".");
      const given = Buffer.from(sig ?? "", "base64url");
      if (given.length !== 32 || !timingSafeEqual(given, mac(`${who}.${nonce}.${issued}`)) || Date.now() > Number(issued) + SIGN_IN_MS)
        throw new RowError(400, "this sign-in has expired; start again");
      const x = Buffer.from(getAddressEncoder().encode(address(who))).toString("base64url");
      const key = createPublicKey({ key: { kty: "OKP", crv: "Ed25519", x }, format: "jwk" });
      if (!verify(null, Buffer.from(message(who, nonce, Number(issued))), key, Buffer.from(String(signature), "base64")))
        throw new RowError(403, "that signature is not from this wallet");
      db.prepare("DELETE FROM nonces WHERE expires < ?").run(Date.now());
      if (!db.prepare("INSERT OR IGNORE INTO nonces (nonce, expires) VALUES (?, ?)").run(nonce, Number(issued) + SIGN_IN_MS).changes)
        throw new RowError(400, "this sign-in was already used; start again");
      db.prepare("DELETE FROM sessions WHERE expires < ?").run(Date.now());
      const value = randomBytes(32).toString("base64url");
      db.prepare("INSERT INTO sessions (hash, tenant, expires) VALUES (?, ?, ?)").run(hash(value), who, Date.now() + SESSION_MS);
      return { wallet: who, cookie: cookie(value, SESSION_MS / 1000) };
    },

    /** The wallet signed in by this Cookie header, or null. */
    session(header?: string): string | null {
      const key = sessionHash(header);
      const hit = key && (db.prepare("SELECT tenant FROM sessions WHERE hash = ? AND expires > ?").get(key, Date.now()) as { tenant: string } | undefined);
      return hit ? hit.tenant : null;
    },

    signOut(header: string | undefined, everywhere: boolean) {
      const tenant = this.session(header);
      if (tenant && everywhere) db.prepare("DELETE FROM sessions WHERE tenant = ?").run(tenant);
      else db.prepare("DELETE FROM sessions WHERE hash = ?").run(sessionHash(header) ?? "");
      return { cookie: cookie("", 0) };
    },

    // tokens for clients the user runs: the Excel add-in, their own scripts
    tokens: (tenant: string) => db.prepare("SELECT id, label, created FROM tokens WHERE tenant = ? ORDER BY created").all(tenant),
    makeToken(tenant: string, label: unknown) {
      if (typeof label !== "string" || !label.trim() || label.length > 60) throw new RowError(400, "name the token, up to 60 characters");
      if (this.tokens(tenant).length >= MAX_TOKENS) throw new RowError(429, `at most ${MAX_TOKENS} tokens; remove one first`);
      const id = randomBytes(6).toString("hex");
      const token = `ct_${randomBytes(32).toString("base64url")}`;
      db.prepare("INSERT INTO tokens (id, tenant, hash, label, created) VALUES (?, ?, ?, ?, ?)").run(id, tenant, hash(token), label.trim(), Date.now());
      // shown once
      return { id, token };
    },
    removeToken(tenant: string, id: string) {
      if (!db.prepare("DELETE FROM tokens WHERE id = ? AND tenant = ?").run(id, tenant).changes) throw new RowError(404, "no such token");
      return { deleted: true };
    },
    tokenTenant(authorization = ""): string | null {
      const token = authorization.match(/^Bearer (ct_[A-Za-z0-9_-]{43})$/)?.[1];
      const hit = token && (db.prepare("SELECT tenant FROM tokens WHERE hash = ?").get(hash(token)) as { tenant: string } | undefined);
      return hit ? hit.tenant : null;
    },
  };
}
