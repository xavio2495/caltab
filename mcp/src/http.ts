import { readFileSync } from "node:fs";
// The hosted form: Streamable HTTP, behind the owner's OAuth.
import { mcpAuthRouter, getOAuthProtectedResourceMetadataUrl } from "@modelcontextprotocol/sdk/server/auth/router.js";
import { requireBearerAuth } from "@modelcontextprotocol/sdk/server/auth/middleware/bearerAuth.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import express from "express";
import { fileURLToPath } from "node:url";
import { ownerAuth, type Owner } from "./auth.ts";
import { relayClient, type Relay } from "./relay.ts";
import { tools } from "./tools.ts";

const FONT = readFileSync(new URL(import.meta.resolve("@fontsource-variable/inter/files/inter-latin-wght-normal.woff2")));
const ORIGINS = ["https://claude.ai", "https://claude.com"];
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const page = (body: string) => `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Caltab</title>
<style>@font-face{font-family:Inter;src:url(/inter.woff2) format("woff2");font-weight:100 900;font-display:swap}body{font:16px/1.5 Inter,ui-sans-serif,system-ui,sans-serif;color:#0a0a0a;background:#fff;max-width:30rem;margin:0 auto;padding:1.5rem}pre{font:inherit;white-space:pre-wrap;overflow-wrap:anywhere;background:#f4f4f4;padding:.8rem;border-radius:.5rem}button{font:inherit;width:100%;margin:.4rem 0;padding:.8rem;background:#0a0a0a;color:#fff;border:0;border-radius:.5rem}</style>${body}</html>`;

// `relay` is one account's; `of` makes the relay of whoever signed in, on a hosted server.
export function app(owner: Owner, relay: Relay, of?: (wallet: string, version: string) => Relay) {
  const html = (res: express.Response, status: number, body: string) => {
    res.set({ "cache-control": "no-store", "x-frame-options": "DENY", "content-security-policy": "default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; font-src 'self'; base-uri 'none'; frame-ancestors 'none'" });
    res.status(status).type("html").send(page(body));
  };
  const current = of && (async (wallet: string) => String((await of(wallet, "0")("/v1/mcp-version")).version));
  const auth = ownerAuth({ ...owner, current }, (res, c) =>
    html(res, 200, `<h1>Allow access to Caltab?</h1><p>The app at <strong>${esc(c.returnsTo)}</strong> asks to read your orders and positions, draft orders you must still sign, and keep watches. It cannot sign or move funds.</p>
<p>Sign only if you started this yourself. This is the message your wallet will show:</p><pre id="message">${esc(c.message)}</pre>
<form method="post" action="/consent"><input type="hidden" name="ticket" value="${esc(c.ticket)}"><input type="hidden" name="address"><input type="hidden" name="signature"></form>
<div id="wallets"></div><p id="status" role="status"></p><script src="/consent.js"></script>`),
  );
  const web = express();
  web.disable("x-powered-by");
  web.set("trust proxy", 1);
  web.use((req, res, next) => {
    res.set({ "x-content-type-options": "nosniff", "referrer-policy": "no-referrer", "strict-transport-security": "max-age=31536000" });
    next();
  });
  web.get("/inter.woff2", (_req, res) => {
    res.type("font/woff2").send(FONT);
  });
  web.use(mcpAuthRouter({
    provider: auth.provider,
    issuerUrl: new URL(owner.publicUrl),
    resourceServerUrl: new URL(auth.resource),
    resourceName: "Caltab",
    clientRegistrationOptions: { clientIdGeneration: false },
  }));
  web.get("/health", (_req, res) => void res.json({ ok: true }));

  web.get("/consent.js", (_req, res) => void res.sendFile(fileURLToPath(new URL("consent.js", import.meta.url))));
  web.post("/consent", express.urlencoded({ extended: false, limit: "8kb" }), async (req, res) => {
    const result = await auth.consent(String(req.body?.ticket ?? ""), String(req.body?.address ?? ""), String(req.body?.signature ?? ""));
    if (result.url) return res.redirect(result.url);
    if (result.error === 404) return html(res, 404, "<h1>No account yet</h1><p>Sign in on the Caltab site with this wallet first, then start again from your app.</p>");
    if (result.error === 403 && of) return html(res, 403, "<h1>Not allowed</h1><p>That signature is not from the wallet shown. Start again from your app. A hardware wallet that signs only the off-chain message format will not work here.</p>");
    if (result.error === 403) return html(res, 403, "<h1>Not allowed</h1><p>This server serves one wallet. Switch the wallet to it and start again from your app. A hardware wallet that signs only the off-chain message format will not work here.</p>");
    html(res, 400, "<h1>That took too long, or was already used</h1><p>Start again from your app.</p>");
  });

  web.all(
    "/mcp",
    (req, res, next) => (req.headers.origin && !ORIGINS.includes(req.headers.origin) ? void res.status(403).end() : next()),
    requireBearerAuth({ verifier: auth.provider, resourceMetadataUrl: getOAuthProtectedResourceMetadataUrl(new URL(auth.resource)) }),
    express.json({ limit: "64kb" }),
    async (req, res) => {
      if (req.method !== "POST") return void res.status(405).set("allow", "POST").end();
      // no sessions: each request stands alone
      const who = req.auth!.extra as { sub: string; v: string };
      const server = tools(of ? of(who.sub, who.v) : relay);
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
  // with a service token this server serves every account of a hosted relay; otherwise one owner's
  const service = env("MCP_SERVICE_TOKEN");
  if (!env("RELAY_URL") || !(service || env("RELAY_AGENT_TOKEN"))) throw new Error("RELAY_URL and MCP_SERVICE_TOKEN or RELAY_AGENT_TOKEN are required");
  const relay = relayClient(env("RELAY_URL"), service || env("RELAY_AGENT_TOKEN"));
  const of = service ? (wallet: string, version: string) => relayClient(env("RELAY_URL"), service, { "x-tenant": wallet, "x-mcp-version": version }) : undefined;
  app({ secret: env("MCP_SECRET"), wallets: env("OWNER_WALLET").split(",").map((w) => w.trim()).filter(Boolean), publicUrl: env("PUBLIC_URL") || `http://localhost:${port}`, version: env("MCP_TOKEN_VERSION") || "1", loopback: env("MCP_ALLOW_LOOPBACK") === "1" }, relay, of)
    .listen(port, () => console.log(`mcp on :${port}`));
}
