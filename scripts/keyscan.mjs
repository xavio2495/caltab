// Fails if any file holds something that could move funds: a Solana secret key (base58 or a
// 64-number keypair array), a BIP39 seed phrase, or a PEM / service-account private key.
// Usage: node scripts/keyscan.mjs [paths...]  (default: every file git tracks)
// Needs the BIP39 word list: npm install --no-save --prefix scripts @scure/bip39
import { execFileSync } from "node:child_process";
import { readFileSync, statSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { wordlist } from "@scure/bip39/wordlists/english.js";

const words = new Set(wordlist);
const B58 = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";

const base58Length = (s) => {
  let n = 0n;
  for (const c of s) n = n * 58n + BigInt(B58.indexOf(c));
  let bytes = n === 0n ? 0 : n.toString(16).length / 2;
  for (const c of s) if (c === "1") bytes++; else break;
  return Math.ceil(bytes);
};

export function findings(text) {
  const out = [];
  for (const m of text.matchAll(/[1-9A-HJ-NP-Za-km-z]{86,90}/g))
    if (base58Length(m[0]) === 64) out.push("base58 64-byte secret key");
  for (const m of text.matchAll(/\[\s*(\d{1,3}\s*,\s*){63}\d{1,3}\s*\]/g))
    if (m[0].match(/\d+/g).every((d) => Number(d) < 256)) out.push("64-byte keypair array");
  for (const m of text.matchAll(/\b[a-z]{3,8}(?:[\s,]+[a-z]{3,8}){11,23}\b/g)) {
    const run = m[0].split(/[\s,]+/);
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
