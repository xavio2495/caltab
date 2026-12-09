// The agent's signer, run on the user's own machine. The key is read from the file named first, never from
// the environment or the relay; the order is sent only if it simulates cleanly.
//   node scripts/agent.ts <key file> <rpc url> <venue file> <mandate program> status <mandate>
//   node scripts/agent.ts <key file> <rpc url> <venue file> <mandate program> order <mandate> <market> <buy|sell> <units> <limit usd> [reduce] [feed=<hex feed id>]
import { readFileSync } from "node:fs";
import { address, createSolanaRpc } from "@solana/kit";
import { loadAgentKey } from "../src/agent-key.ts";
import { place, status } from "../src/agent-run.ts";
import { devnetOnly } from "./devnet-only.ts";

const [keyFile, rpcUrl, venueFile, program, command, mandateArg, ...more] = process.argv.slice(2);
if (!keyFile || !rpcUrl || !venueFile || !program || !mandateArg) throw new Error("usage: see the top of this file");
// the program is unaudited and devnet only, and the agent's key pays fees on whatever chain this names
await devnetOnly([["rpc", rpcUrl]]);
const agent = await loadAgentKey(keyFile);
const rpc = createSolanaRpc(rpcUrl);
const w = { program: address(program), venue: JSON.parse(readFileSync(venueFile, "utf8")) };
const key = address(mandateArg);
const state = await status(rpc, w, agent, key);

if (command === "status") {
  console.log(JSON.stringify(state, (_, v) => (typeof v === "bigint" ? String(v) : v), 2));
} else if (command === "order") {
  const [symbol, side, units, limit, ...flags] = more;
  const option = (name: string) => flags.find((f) => f.startsWith(`${name}=`))?.slice(name.length + 1);
  const result = await place(rpc, w, agent, key, { symbol, side: side as "buy" | "sell", units: Number(units), limitUsd: Number(limit), reduceOnly: flags.includes("reduce"), feedId: option("feed") });
  console.log(result.sent ? `sent ${result.signature}` : `refused in simulation: ${JSON.stringify(result.refused)}`);
} else throw new Error("the commands are status and order");
