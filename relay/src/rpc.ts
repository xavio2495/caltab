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
        await sleep(wait);
      }
    }
  }) as typeof transport);
}
