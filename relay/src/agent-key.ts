// The agent's key lives in one file on the user's own machine. It is read from that path and from nowhere
// else: not an environment variable, not a command-line value, not the relay, not a request.
import { closeSync, constants, fstatSync, openSync, readFileSync } from "node:fs";
import { createKeyPairSignerFromBytes } from "@solana/kit";

/** A keypair from a file's text, as `solana-keygen` writes it. An error never quotes the text: it is a key. */
export async function parseKeypair(text: string) {
  let bytes: unknown;
  try {
    bytes = JSON.parse(text);
  } catch {
    // the parser's own message quotes the file, and this file is a key
    throw new Error("the key file is not valid JSON");
  }
  if (!Array.isArray(bytes) || bytes.length !== 64 || bytes.some((b) => !Number.isInteger(b) || b < 0 || b > 255)) throw new Error("the key file must hold a 64-number keypair, as `solana-keygen` writes it");
  return createKeyPairSignerFromBytes(Uint8Array.from(bytes));
}

export async function loadAgentKey(path: string) {
  // file modes and owners are how this file is kept private, and native Windows has neither
  if (!process.getuid) throw new Error("the agent key cannot be checked for privacy on native Windows: run the agent in WSL or Linux or macOS");
  // opened without following a link, and every check is made on the open file, so it cannot be swapped between them
  const fd = openSync(path, constants.O_RDONLY | constants.O_NOFOLLOW);
  let text: string;
  try {
    const info = fstatSync(fd);
    if (!info.isFile()) throw new Error("the agent key must be a file");
    // a key other users of this machine can read is not private; the same rule ssh applies
    if (info.mode & 0o077) throw new Error(`the agent key file is readable by others: chmod 600 ${path}`);
    if (info.uid !== process.getuid()) throw new Error("the agent key file belongs to another user");
    text = readFileSync(fd, "utf8");
  } finally {
    closeSync(fd);
  }
  return parseKeypair(text);
}
