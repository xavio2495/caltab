// For self-hosters: the same tools over stdio, next to their own relay.
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { relayClient } from "./relay.ts";
import { tools } from "./tools.ts";

const { RELAY_URL = "http://localhost:8787", RELAY_AGENT_TOKEN } = process.env;
if (!RELAY_AGENT_TOKEN) throw new Error("RELAY_AGENT_TOKEN is required");
await tools(relayClient(RELAY_URL, RELAY_AGENT_TOKEN)).connect(new StdioServerTransport());
