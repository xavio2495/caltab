// `setup` prepares a shared sheet, `once` runs one tick, no argument serves POST /tick.
import { createServer } from "node:http";
import { calendar } from "./calendar.ts";
import { ApiError, sheets } from "./google.ts";
import { setup } from "./setup.ts";
import type { Relay } from "./orders.ts";
import { tick } from "./sync.ts";

const need = (name: string) => {
  const v = process.env[name];
  if (!v) throw new Error(`set ${name}`);
  return v;
};

const sheet = sheets(need("CALTAB_SHEET_ID"));

if (process.argv[2] === "setup") await setup(sheet);
else {
  const url = need("RELAY_URL").replace(/\/$/, "");
  const token = need("RELAY_TOKEN");
  const relay: Relay = async (path, method = "GET", body) => {
    const res = await fetch(url + path, {
      method,
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(20_000),
    });
    if (!res.ok) throw new ApiError(res.status, ((await res.json().catch(() => ({}))) as { error?: string }).error ?? `relay ${res.status}`);
    return res.json();
  };
  const cal = process.env.CALTAB_CALENDAR_ID ? calendar(process.env.CALTAB_CALENDAR_ID) : null;
  if (process.argv[2] === "once") await tick(sheet, relay, cal);
  else {
    // Ticks must not overlap: two at once would flip the same driver cell.
    // Run with one instance only.
    let running = false;
    createServer(async (req, res) => {
      if (req.method !== "POST" || req.url !== "/tick") return res.writeHead(404).end();
      if (running) return res.writeHead(409).end();
      running = true;
      try {
        await tick(sheet, relay, cal);
        res.writeHead(204).end();
      } catch (e) {
        console.error((e as Error).message);
        res.writeHead(502).end();
      } finally {
        running = false;
      }
    }).listen(Number(process.env.PORT || 8080));
  }
}
