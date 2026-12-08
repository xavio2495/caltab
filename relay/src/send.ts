// The only way pre-signed bytes leave the relay. A transaction that lands and fails still spends its
// nonce, so nothing is broadcast unless it simulates cleanly first, and preflight is never skipped.
import type { Base64EncodedWireTransaction, Rpc, SolanaRpcApi } from "@solana/kit";

export async function sendIfSimulates(rpc: Rpc<SolanaRpcApi>, wire: Base64EncodedWireTransaction) {
  const { value } = await rpc.simulateTransaction(wire, { encoding: "base64", sigVerify: true, commitment: "confirmed" }).send();
  if (value.err) return { sent: false as const, err: value.err };
  const signature = await rpc.sendTransaction(wire, { encoding: "base64", preflightCommitment: "confirmed" }).send();
  return { sent: true as const, signature };
}
