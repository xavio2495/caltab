// Refuses to go on unless every endpoint answers with devnet's own genesis hash. An address can carry a
// key, so only the endpoint's name is ever put in the error.
import { createSolanaRpc } from "@solana/kit";

const DEVNET = "EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG";

export async function devnetOnly(endpoints: [name: string, url: string][], genesis = (url: string) => createSolanaRpc(url).getGenesisHash().send() as Promise<string>) {
  for (const [name, url] of endpoints) {
    const hash = await genesis(url).catch(() => null);
    if (hash !== DEVNET) throw new Error(`not devnet, or no answer: the ${name} endpoint`);
  }
}
