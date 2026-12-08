// `functions` prints the Named functions, `setup` prepares a shared sheet, `once` runs one tick, no argument serves POST /tick.
import { createServer } from "node:http";
import { paste } from "../template/template.ts";
import { calendar } from "./calendar.ts";
import { sheets } from "./google.ts";
import { notion } from "./notion.ts";
import { ensure, setup } from "./setup.ts";
import { relayClient } from "./relay.ts";
import { tick } from "./sync.ts";

const need = (name: string) => {
  const v = process.env[name];
  if (!v) throw new Error(`set ${name}`);
  return v;
};

if (process.argv[2] === "functions") {
  console.log(paste());
  process.exit(0);
}

const sheet = sheets(need("CALTAB_SHEET_ID"));

if (process.argv[2] === "setup") {
  await setup(sheet);
  console.log(`Named functions (Data > Named functions > Add new function), once per template:\n\n${paste()}`);
} else {
  const relay = relayClient(need("RELAY_URL"), need("RELAY_TOKEN"));
  const sheetUrl = `https://docs.google.com/spreadsheets/d/${need("CALTAB_SHEET_ID")}`;
  const { NOTION_TOKEN, NOTION_DATA_SOURCE_ID, NOTION_OWNER_ID } = process.env;
  const pages = NOTION_TOKEN && NOTION_DATA_SOURCE_ID && NOTION_OWNER_ID ? notion(NOTION_TOKEN, NOTION_DATA_SOURCE_ID, NOTION_OWNER_ID) : null;
  // set HIDE_ROW_LINKS=1 for a sheet that others can view
  const hide = process.env.HIDE_ROW_LINKS === "1";
  const cal = process.env.CALTAB_CALENDAR_ID ? calendar(process.env.CALTAB_CALENDAR_ID, need("CALTAB_SHEET_ID"), undefined, process.env.CALTAB_OWNER_EMAIL) : null;
  if (process.argv[2] === "once") await ensure(sheet), await tick(sheet, relay, cal, hide, sheetUrl, pages);
  else {
    // Ticks must not overlap: two at once would flip the same driver cell.
    // Run with one instance only.
    let running = false;
    createServer(async (req, res) => {
      if (req.method !== "POST" || req.url !== "/tick") return res.writeHead(404).end();
      if (running) return res.writeHead(409).end();
      running = true;
      try {
        // a sheet just shared, or left by an older worker, is set up first
        await ensure(sheet);
        await tick(sheet, relay, cal, hide, sheetUrl, pages);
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
