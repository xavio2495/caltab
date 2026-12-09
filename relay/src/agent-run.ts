// What the agent's own machine does with a mandate: read it, ask the network what an order would do, send it
// only if that asks cleanly. Shared by the command line and the stdio MCP server. The key is a signer handed in
// by the caller; nothing here reads, keeps or prints it.
import { address, appendTransactionMessageInstructions, createTransactionMessage, getBase64EncodedWireTransaction, pipe, setTransactionMessageFeePayerSigner, setTransactionMessageLifetimeUsingBlockhash, signTransactionMessageWithSigners, type Address, type Rpc, type SolanaRpcApi, type TransactionSigner } from "@solana/kit";
import * as mandate from "./mandate.ts";
import { REFUSED } from "./mandate.ts";

export type Where = mandate.Where;
export type OrderInput = mandate.Order & { feedId?: string };

const plain = (v: unknown) => JSON.parse(JSON.stringify(v, (_, x) => (typeof x === "bigint" ? String(x) : x)));
const FILLED = /caltab-mandate agent=\w+ mandate=\w+ value=(\d+) base=(\d+)/;

/** The program's refusal in words, from a simulation or send error. */
export function refusal(err: unknown) {
  const custom = (err as { InstructionError?: [unknown, { Custom?: number | bigint | string }] })?.InstructionError?.[1]?.Custom;
  const code = custom === undefined ? NaN : Number(custom); // the network's client may hand it back as a bigint
  return Number.isInteger(code) ? { code, meaning: REFUSED[code] ?? "refused by the program" } : { code: null, meaning: "the network refused it", detail: plain(err) };
}

/** The mandate as the chain has it, if this signer is its agent. */
export async function status(rpc: Rpc<SolanaRpcApi>, w: Where, signer: TransactionSigner, key: string) {
  const info = await rpc.getAccountInfo(address(key), { encoding: "base64", commitment: "confirmed" }).send();
  const state = info.value && info.value.owner === w.program ? mandate.read(Buffer.from(info.value.data[0], "base64")) : null;
  if (!state) throw new Error("no mandate of this program at that address");
  if (state.agent !== signer.address) throw new Error("this mandate is for another agent key than the one loaded here");
  return state;
}

/** Builds the order, signs it with the agent's key, and asks the network what it would do. Sends nothing. */
export async function ask(rpc: Rpc<SolanaRpcApi>, w: Where, signer: TransactionSigner, key: string, o: OrderInput) {
  const state = await status(rpc, w, signer, key);
  // a sub-mandate trades under the parent it was made with, as the chain says
  const ix = await mandate.order(w, signer, address(key), address(state.traderAccount), o, { parent: (state.parent ?? undefined) as Address | undefined, feedId: o.feedId });
  const { value } = await rpc.getLatestBlockhash({ commitment: "confirmed" }).send();
  const tx = await signTransactionMessageWithSigners(pipe(createTransactionMessage({ version: 0 }), (m) => setTransactionMessageFeePayerSigner(signer, m), (m) => setTransactionMessageLifetimeUsingBlockhash(value, m), (m) => appendTransactionMessageInstructions([ix], m)));
  const wire = getBase64EncodedWireTransaction(tx);
  const { value: sim } = await rpc.simulateTransaction(wire, { encoding: "base64", sigVerify: true, commitment: "confirmed" }).send();
  const fill = sim.logs?.map((l) => FILLED.exec(l)).find(Boolean);
  return {
    wire,
    summary: {
      mandate: key, market: o.symbol, side: o.side, units: o.units, limitUsd: o.limitUsd, reduceOnly: Boolean(o.reduceOnly),
      // what the program will count against the caps, in the venue's quote lots, when the simulation filled
      wouldFill: fill ? { quoteLots: fill[1], baseLots: fill[2] } : null,
      allowed: !sim.err,
      ...(sim.err ? { refused: refusal(sim.err) } : {}),
    },
  };
}

/** Asks first, and sends only an order the network said it would take. */
export async function place(rpc: Rpc<SolanaRpcApi>, w: Where, signer: TransactionSigner, key: string, o: OrderInput) {
  const { wire, summary } = await ask(rpc, w, signer, key, o);
  if (!summary.allowed) return { sent: false as const, ...summary };
  const signature = await rpc.sendTransaction(wire as never, { encoding: "base64", preflightCommitment: "confirmed" }).send();
  return { sent: true as const, signature, ...summary };
}

/** The program and venue a mandate lives in, as the other functions here take them. */
export const where = (program: string, venue: unknown): Where => ({ program: address(program), venue: venue as Where["venue"] });
