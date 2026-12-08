// The two node:crypto calls the worker makes, for the browser bundle.
import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex, utf8ToBytes } from "@noble/hashes/utils.js";

export const createHash = () => {
  let text = "";
  const hash = { update: (s) => ((text += s), hash), digest: () => bytesToHex(sha256(utf8ToBytes(text))) };
  return hash;
};
export const randomBytes = (n) => {
  const bytes = crypto.getRandomValues(new Uint8Array(n));
  return { toString: () => bytesToHex(bytes) };
};
