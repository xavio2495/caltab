// A Solana RPC client that waits out rate limits. Retrying is safe: a signed transaction runs once.
import { createDefaultRpcTransport, createSolanaRpcFromTransport, isSolanaError, SOLANA_ERROR__RPC__TRANSPORT_HTTP_ERROR } from "@solana/kit";
import { setTimeout as sleep } from "node:timers/promises";

export function patientRpc(url: string) {
  const transport = createDefaultRpcTransport({ url });
  return createSolanaRpcFromTransport((async (request) => {
    for (let wait = 500; ; wait *= 2) {
      try {
        return await transport(request);
      } catch (e) {
        if (!isSolanaError(e, SOLANA_ERROR__RPC__TRANSPORT_HTTP_ERROR) || e.context.statusCode !== 429 || wait > 8000) throw e;
        // a caller's deadline ends the waiting too
        await sleep(wait, undefined, { signal: request.signal });
      }
    }
  }) as typeof transport);
}

// Testnet endpoints: an explicit URL, else Helius when its key is set, else the public devnet.
// The Helius URL carries the key, so these are never logged.
export function endpoints(env: NodeJS.ProcessEnv) {
  const http = env.SOLANA_RPC_URL || (env.HELIUS_API_KEY ? `https://devnet.helius-rpc.com/?api-key=${env.HELIUS_API_KEY}` : "https://api.devnet.solana.com");
  return { http, ws: env.SOLANA_WS_URL || http.replace(/^http/, "ws") };
}
