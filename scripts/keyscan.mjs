// Fails if any file holds something that could move funds: a Solana secret key (base58, hex, base64
// or a list of 64 numbers), a BIP39 seed phrase, or a PEM / service-account private key.
// Out of its reach: byte arrays written as 0x.., line-wrapped base64, base64 right after a "/", and a
// bare 32-byte seed, which looks like any other 32 bytes.
// Usage: node scripts/keyscan.mjs [paths...]  (default: every file git tracks)
// Needs the BIP39 word list: npm install --no-save --prefix scripts @scure/bip39
import { execFileSync } from "node:child_process";
import { readFileSync, statSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { createPrivateKey, createPublicKey } from "node:crypto";
import { wordlist } from "@scure/bip39/wordlists/english.js";

const words = new Set(wordlist);
const B58 = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";

const base58Bytes = (s) => {
  let n = 0n;
  for (const c of s) n = n * 58n + BigInt(B58.indexOf(c));
  const hex = n === 0n ? "" : n.toString(16);
  const body = Buffer.from(hex.length % 2 ? "0" + hex : hex, "hex");
  let zeros = 0;
  for (const c of s) if (c === "1") zeros++; else break;
  return Buffer.concat([Buffer.alloc(zeros), body]);
};

// A Solana secret key is a 32-byte ed25519 seed followed by its own public key. Signatures and
// other 64-byte values fail this check, so they are not reported.
const PKCS8 = Buffer.from("302e020100300506032b657004220420", "hex");
const isKeypair = (b) => {
  if (b.length !== 64) return false;
  const pub = createPublicKey(createPrivateKey({ key: Buffer.concat([PKCS8, b.subarray(0, 32)]), format: "der", type: "pkcs8" }));
  return pub.export({ format: "der", type: "spki" }).subarray(-32).equals(b.subarray(32));
};

export function findings(text) {
  const out = [];
  for (const m of text.matchAll(/[1-9A-HJ-NP-Za-km-z]{86,90}/g))
    if (isKeypair(base58Bytes(m[0]))) out.push("base58 secret key");
  for (const m of text.matchAll(/(?<![0-9a-f])[0-9a-f]{128}(?![0-9a-f])/gi))
    if (isKeypair(Buffer.from(m[0], "hex"))) out.push("hex secret key");
  // 64 bytes in base64 or base64url, padded or not
  for (const m of text.matchAll(/(?<![\w+/-])[\w+/-]{86}(?:==)?(?![\w+/=-])/g))
    if (isKeypair(Buffer.from(m[0], "base64"))) out.push("base64 secret key");
  // with or without brackets
  for (const m of text.matchAll(/(?<![\d,])(\d{1,3}\s*,\s*){63}\d{1,3}(?![\d,])/g)) {
    const bytes = m[0].match(/\d+/g).map(Number);
    if (bytes.every((d) => d < 256) && isKeypair(Buffer.from(bytes))) out.push("keypair byte array");
  }
  // words may be quoted, numbered, hyphenated, or set out as a list or a table
  for (const m of text.matchAll(/\b[a-z]{3,8}(?:[\s,"'`.):;|#*{}\[\]\d-]+[a-z]{3,8}){11,}\b/gi)) {
    const run = m[0].toLowerCase().split(/[\s,"'`.):;|#*{}\[\]\d-]+/);
    let streak = 0;
    for (const w of run) if ((streak = words.has(w) ? streak + 1 : 0) >= 12) { out.push("BIP39 seed phrase"); break; }
  }
  if (/-----BEGIN [A-Z ]*PRIVATE KEY-----/.test(text)) out.push("PEM private key");
  if (/"private_key"\s*:\s*"-----BEGIN/.test(text)) out.push("service-account key file");
  return out;
}

const walk = (p) => (statSync(p).isDirectory() ? readdirSync(p).flatMap((f) => walk(join(p, f))) : [p]);

if (import.meta.main) {
  const args = process.argv.slice(2);
  const files = args.length
    ? args.flatMap(walk)
    : execFileSync("git", ["ls-files", "-z"]).toString().split("\0").filter(Boolean);
  let bad = 0;
  for (const f of files) {
    if (/package-lock\.json$|\.(png|ico|svg|jpg|webp|so)$/.test(f)) continue;
    // never print the match itself: it may be a real secret
    for (const what of findings(readFileSync(f, "utf8"))) (bad++, console.error(`${f}: ${what}`));
  }
  if (bad) process.exit(1);
  console.log(`keyscan: ${files.length} files clean`);
}
