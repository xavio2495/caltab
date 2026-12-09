import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes, generateKeyPairSync } from "node:crypto";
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
  const { privateKey, publicKey } = generateKeyPairSync("ed25519");
  const secret = Buffer.concat([
    privateKey.export({ format: "der", type: "pkcs8" }).subarray(-32),
    publicKey.export({ format: "der", type: "spki" }).subarray(-32),
  ]);
  assert.deepEqual(findings(`k = "${base58(secret)}"`), ["base58 secret key"]);
  assert.deepEqual(findings(JSON.stringify([...secret])), ["keypair byte array"]);
  assert.deepEqual(findings(`seed: ${generateMnemonic(wordlist)}`), ["BIP39 seed phrase"]);
  assert.deepEqual(findings("-----BEGIN " + "PRIVATE KEY-----"), ["PEM private key"]);
});

test("catches a key or seed however it is written down", () => {
  const { privateKey, publicKey } = generateKeyPairSync("ed25519");
  const secret = Buffer.concat([
    privateKey.export({ format: "der", type: "pkcs8" }).subarray(-32),
    publicKey.export({ format: "der", type: "spki" }).subarray(-32),
  ]);
  const seed = generateMnemonic(wordlist).split(" ");
  assert.deepEqual(findings(JSON.stringify(seed)), ["BIP39 seed phrase"]);
  assert.deepEqual(findings(seed.map((w, i) => `${i + 1}. ${w}`).join("\n")), ["BIP39 seed phrase"]);
  assert.deepEqual(findings(seed.map((w, i) => `${i + 1}) ${w}`).join("\n")), ["BIP39 seed phrase"]);
  assert.deepEqual(findings(seed.join(" ").toUpperCase()), ["BIP39 seed phrase"]);
  for (const written of [
    seed.map((w) => `- ${w}`).join("\n"),
    seed.map((w, i) => `${i + 1}: ${w}`).join("\n"),
    JSON.stringify(Object.fromEntries(seed.map((w, i) => [i + 1, w]))),
    seed.join("-"),
    seed.map((w, i) => `| ${i + 1} | ${w} |`).join("\n"),
  ])
    assert.deepEqual(findings(written), ["BIP39 seed phrase"]);
  assert.deepEqual(findings(`KEY=${[...secret].join(",")}`), ["keypair byte array"]);
  assert.deepEqual(findings(`k=${secret.toString("hex")}`), ["hex secret key"]);
  assert.deepEqual(findings(`k=0x${secret.toString("hex").toUpperCase()}`), ["hex secret key"]);
  assert.deepEqual(findings(`k=${secret.toString("base64")}`), ["base64 secret key"]);
  assert.deepEqual(findings(`"${secret.toString("base64url")}"`), ["base64 secret key"]);
  const other = randomBytes(64);
  assert.deepEqual(findings(`${other.toString("hex")} ${other.toString("base64")}`), []);
});

test("leaves public keys, signatures-free text and short word runs alone", () => {
  assert.deepEqual(findings("L2TExMFKdjpN9kozasaurPirfHy9P8sbXoAN1qA3S95"), []);
  assert.deepEqual(findings(JSON.stringify([...randomBytes(32)])), []);
  // a transaction signature is 64 bytes too, but not a seed followed by its public key
  const signature = randomBytes(64);
  assert.deepEqual(findings(`sig "${base58(signature)}"`), []);
  assert.deepEqual(findings(JSON.stringify([...signature])), []);
  assert.deepEqual(findings("the order fills when the window opens and the guard passes"), []);
});
