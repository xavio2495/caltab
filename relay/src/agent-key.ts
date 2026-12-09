// The agent's key lives in one file on the user's own machine. It is read from that path and from nowhere
// else: not an environment variable, not a command-line value, not the relay, not a request.
import { readFileSync, statSync } from "node:fs";
import { createKeyPairSignerFromBytes } from "@solana/kit";

export async function loadAgentKey(path: string) {
  const info = statSync(path);
  if (!info.isFile()) throw new Error("the agent key must be a file");
  // a key other users of this machine can read is not private; the same rule ssh applies
  if (info.mode & 0o077) throw new Error(`the agent key file is readable by others: chmod 600 ${path}`);
  const bytes = JSON.parse(readFileSync(path, "utf8"));
  if (!Array.isArray(bytes) || bytes.length !== 64 || bytes.some((b) => !Number.isInteger(b) || b < 0 || b > 255)) throw new Error("the agent key file must hold a 64-number keypair, as `solana-keygen` writes it");
  return createKeyPairSignerFromBytes(Uint8Array.from(bytes));
}
