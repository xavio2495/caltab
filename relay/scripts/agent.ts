// The agent's signer, run on the user's own machine. The key is read from the file named first, never from
// the environment or the relay; the order is sent only if it simulates cleanly.
//   node scripts/agent.ts <key file> <rpc url> <venue file> <mandate program> status <mandate>
//   node scripts/agent.ts <key file> <rpc url> <venue file> <mandate program> order <mandate> <market> <buy|sell> <units> <limit usd> [reduce] [parent=<mandate>] [feed=<hex feed id>]
import { readFileSync } from "node:fs";
import { address, appendTransactionMessageInstructions, createSolanaRpc, createTransactionMessage, getBase64EncodedWireTransaction, pipe, setTransactionMessageFeePayerSigner, setTransactionMessageLifetimeUsingBlockhash, signTransactionMessageWithSigners } from "@solana/kit";
import { loadAgentKey } from "../src/agent-key.ts";
import * as mandate from "../src/mandate.ts";
import { sendIfSimulates } from "../src/send.ts";

const [keyFile, rpcUrl, venueFile, program, command, mandateArg, ...more] = process.argv.slice(2);
if (!keyFile || !rpcUrl || !venueFile || !program || !mandateArg) throw new Error("usage: see the top of this file");
const agent = await loadAgentKey(keyFile);
const rpc = createSolanaRpc(rpcUrl);
const w = { program: address(program), venue: JSON.parse(readFileSync(venueFile, "utf8")) };
const key = address(mandateArg);
const account = await rpc.getAccountInfo(key, { encoding: "base64", commitment: "confirmed" }).send();
const state = account.value && mandate.read(Buffer.from(account.value.data[0], "base64"));
if (!state) throw new Error("no such mandate");
if (state.agent !== agent.address) throw new Error(`this mandate is for ${state.agent}, not this key (${agent.address})`);

if (command === "status") {
  console.log(JSON.stringify(state, (_, v) => (typeof v === "bigint" ? String(v) : v), 2));
} else if (command === "order") {
  const [symbol, side, units, limit, ...flags] = more;
  const option = (name: string) => flags.find((f) => f.startsWith(`${name}=`))?.slice(name.length + 1);
  const ix = await mandate.order(w, agent, key, address(state.traderAccount), { symbol, side: side as "buy" | "sell", units: Number(units), limitUsd: Number(limit), reduceOnly: flags.includes("reduce") }, { parent: option("parent") as never, feedId: option("feed") });
  const { value } = await rpc.getLatestBlockhash({ commitment: "confirmed" }).send();
  const tx = await signTransactionMessageWithSigners(pipe(createTransactionMessage({ version: 0 }), (m) => setTransactionMessageFeePayerSigner(agent, m), (m) => setTransactionMessageLifetimeUsingBlockhash(value, m), (m) => appendTransactionMessageInstructions([ix], m)));
  const result = await sendIfSimulates(rpc, getBase64EncodedWireTransaction(tx));
  console.log(result.sent ? `sent ${result.signature}` : `refused in simulation: ${JSON.stringify(result.err, (_, v) => (typeof v === "bigint" ? String(v) : v))}`);
} else throw new Error("the commands are status and order");
