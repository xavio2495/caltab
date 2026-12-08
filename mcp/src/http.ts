// The hosted form: Streamable HTTP, behind the owner's OAuth.
import { mcpAuthRouter, getOAuthProtectedResourceMetadataUrl } from "@modelcontextprotocol/sdk/server/auth/router.js";
import { requireBearerAuth } from "@modelcontextprotocol/sdk/server/auth/middleware/bearerAuth.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import express from "express";
import { ownerAuth, type Owner } from "./auth.ts";
import { relayClient, type Relay } from "./relay.ts";
import { tools } from "./tools.ts";

const ORIGINS = ["https://claude.ai", "https://claude.com"];
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const page = (body: string) => `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Caltab</title>
<style>body{font:16px/1.5 system-ui,sans-serif;max-width:30rem;margin:0 auto;padding:1.5rem}button{font:inherit;width:100%;padding:.8rem;background:#0a0a0a;color:#fff;border:0;border-radius:.5rem}</style>${body}</html>`;

export function app(owner: Owner, relay: Relay) {
  const auth = ownerAuth(owner);
  const web = express();
  web.disable("x-powered-by");
  web.set("trust proxy", 1);
  web.use((req, res, next) => {
    res.set({ "x-content-type-options": "nosniff", "referrer-policy": "no-referrer", "strict-transport-security": "max-age=31536000" });
    next();
  });
  web.use(mcpAuthRouter({
    provider: auth.provider,
    issuerUrl: new URL(owner.publicUrl),
    resourceServerUrl: new URL(auth.resource),
    resourceName: "Caltab",
    clientRegistrationOptions: { clientIdGeneration: false },
  }));
  web.get("/health", (_req, res) => void res.json({ ok: true }));

  const html = (res: express.Response, status: number, body: string) => {
    res.set({ "cache-control": "no-store", "x-frame-options": "DENY", "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'" });
    res.status(status).type("html").send(page(body));
  };
  web.get("/google/callback", async (req, res) => {
    const allowed = await auth.googleCallback(String(req.query.code ?? ""), String(req.query.state ?? "")).catch(() => null);
    if (!allowed) return html(res, 403, "<h1>Not allowed</h1><p>This server serves one account.</p>");
    html(res, 200, `<h1>Allow access to Caltab?</h1><p>The app at <strong>${esc(allowed.returnsTo)}</strong> asks to read your orders and positions, draft orders you must still sign, and keep watches. It cannot sign or move funds.</p>
<p>Press Allow only if you started this yourself.</p><form method="post" action="/consent"><input type="hidden" name="ticket" value="${esc(allowed.ticket)}"><button>Allow</button></form>`);
  });
  web.post("/consent", express.urlencoded({ extended: false, limit: "8kb" }), (req, res) => {
    const url = auth.consent(String(req.body?.ticket ?? ""));
    if (!url) return html(res, 400, "<h1>That took too long</h1><p>Start again from your app.</p>");
    res.redirect(url);
  });

  web.all(
    "/mcp",
    (req, res, next) => (req.headers.origin && !ORIGINS.includes(req.headers.origin) ? void res.status(403).end() : next()),
    requireBearerAuth({ verifier: auth.provider, resourceMetadataUrl: getOAuthProtectedResourceMetadataUrl(new URL(auth.resource)) }),
    express.json({ limit: "64kb" }),
    async (req, res) => {
      if (req.method !== "POST") return void res.status(405).set("allow", "POST").end();
      // no sessions: each request stands alone
      const server = tools(relay);
      const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
      res.on("close", () => void server.close());
      await server.connect(transport);
      await transport.handleRequest(req, res, req.body);
    },
  );
  return web;
}

if (import.meta.main) {
  const env = (name: string) => process.env[name] ?? "";
  const port = Number(process.env.PORT || 8788);
  const relay = relayClient(env("RELAY_URL"), env("RELAY_AGENT_TOKEN"));
  if (!env("RELAY_URL") || !env("RELAY_AGENT_TOKEN")) throw new Error("RELAY_URL and RELAY_AGENT_TOKEN are required");
  app({ secret: env("MCP_SECRET"), email: env("OWNER_EMAIL"), googleId: env("GOOGLE_CLIENT_ID"), googleSecret: env("GOOGLE_CLIENT_SECRET"), publicUrl: env("PUBLIC_URL") || `http://localhost:${port}`, version: env("MCP_TOKEN_VERSION") || "1" }, relay)
    .listen(port, () => console.log(`mcp on :${port}`));
}
