// The agent's MCP server, to run on the user's own machine (Claude Desktop, Cursor and the like start it over stdio):
//   node src/agent-stdio.ts <config file>
// The config file is JSON: { "keyFile": "/home/me/.caltab/agent.json", "rpcUrl": "https://api.devnet.solana.com",
//   "venueFile": "/home/me/.caltab/venue.json", "mandateProgram": "<program id>" }. The key is read from keyFile and from
// nowhere else; the file must be private (chmod 600). Devnet only, unaudited.
import { readFileSync } from "node:fs";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { loadAgentKey } from "../../relay/src/agent-key.ts";
import { patientRpc } from "../../relay/src/rpc.ts";
import { where } from "../../relay/src/agent-run.ts";
import { agentTools } from "./agent-tools.ts";

const path = process.argv[2];
if (!path) throw new Error("usage: node src/agent-stdio.ts <config file>");
const config = JSON.parse(readFileSync(path, "utf8"));
for (const k of ["keyFile", "rpcUrl", "venueFile", "mandateProgram"]) if (typeof config[k] !== "string" || !config[k]) throw new Error(`the config file needs ${k}`);
const signer = await loadAgentKey(config.keyFile);
const w = where(config.mandateProgram, JSON.parse(readFileSync(config.venueFile, "utf8")));
await agentTools({ rpc: patientRpc(config.rpcUrl), w, signer }).connect(new StdioServerTransport());
