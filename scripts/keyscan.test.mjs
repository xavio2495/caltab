import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { generateMnemonic } from "@scure/bip39";
import { wordlist } from "@scure/bip39/wordlists/english.js";
import { findings } from "./keyscan.mjs";

const B58 = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
const base58 = (b) => {
  let n = BigInt("0x" + b.toString("hex")), s = "";
  while (n > 0n) (s = B58[Number(n % 58n)] + s), (n /= 58n);
  for (const x of b) if (x === 0) s = "1" + s; else break;
  return s;
};

test("catches every key shape", () => {
  const secret = randomBytes(64);
  assert.deepEqual(findings(`k = "${base58(secret)}"`), ["base58 64-byte secret key"]);
  assert.deepEqual(findings(JSON.stringify([...secret])), ["64-byte keypair array"]);
  assert.deepEqual(findings(`seed: ${generateMnemonic(wordlist)}`), ["BIP39 seed phrase"]);
  assert.deepEqual(findings("-----BEGIN " + "PRIVATE KEY-----"), ["PEM private key"]);
});

test("leaves public keys, signatures-free text and short word runs alone", () => {
  assert.deepEqual(findings("L2TExMFKdjpN9kozasaurPirfHy9P8sbXoAN1qA3S95"), []);
  assert.deepEqual(findings(JSON.stringify([...randomBytes(32)])), []);
  assert.deepEqual(findings("the order fills when the window opens and the guard passes"), []);
});
