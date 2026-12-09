// Both videos, scene by scene. Seconds are the scene's own length; scenes overlap by TRANSITION.
// The voice-over script follows these ids and lengths (about 2.4 spoken words per second).
export const TRANSITION = 15; // frames

export type SceneId = string;
// vo: the [from, to] seconds of the recorded voice-over this scene speaks
export type Entry = { id: SceneId; seconds: number; vo?: [number, number]; owner: string; brief: string; cut?: "fade" | "slide" | "wipe" | "dust" | "none" };

export const PITCH: Entry[] = [
  { id: "p1-hook", seconds: 12, vo: [0.0, 11.39], owner: "charlie", brief: "Sphere, five named pointers fly in; a spreadsheet cell types =HEDGE and a calendar event and a sentence appear: 'What if the tools you already use could trade?'" },
  { id: "p2-problem", seconds: 24, vo: [11.39, 35.35], owner: "charlie", brief: "The problem: steep learning curve (jargon wall), too many screens (terminal chaos), no link to the work people do, timing is memory, automation means giving up the key (a key derived from a sheet id, crossed out)." },
  { id: "p3-meet", seconds: 15, vo: [35.35, 47.41], owner: "charlie", brief: "Caltab wordmark + tagline; the four tools and the wallet converge: 'Solana perps from the tools you already use. Your wallet signs.'" },
  { id: "p4-how", seconds: 45, vo: [47.41, 88.57], owner: "charlie", brief: "Three beats carried by pointers: 1 write it where you work (cell, dated row, event title, Notion line, AI chat) 2 it is read back as one exact order (side, size, price, window) 3 one signature in your own wallet; then FILLED comes back to the row and the event." },
  { id: "p5-where", seconds: 25.5, vo: [88.57, 113.83], owner: "developer-X", brief: "Real screenshots, fast cuts: Sheets live cells + =HEDGE, Calendar events answering FILLED, Notion orders in words, AI drafting through MCP, Excel." },
  { id: "p6-trust", seconds: 25, vo: [113.83, 135.63], owner: "developer-Y", brief: "Trust: no key in the sheet, calendar or relay; bonded keeper lands a pre-signed order on time or its bond pays you (real devnet txs); agent mandates with caps, markets, expiry, revoke at once." },
  { id: "p7-solana", seconds: 15, vo: [135.63, 150.51], owner: "developer-Y", brief: "Why Solana: durable nonce (sign today for next week), one atomic transaction with time check + order + memo, Solana Pay to the phone wallet, Phoenix order format, Pyth price guard." },
  { id: "p8-proof", seconds: 12, vo: [150.51, 161.47], owner: "lead", brief: "Who it is for (treasurers, finance teams, small desks, DAOs) and proof: live on devnet, 300/300 landings, every feature with code and test." },
  { id: "p9-cta", seconds: 9, vo: [161.47, 170.2], owner: "charlie", brief: "caltab.xavio.dev, Get started; the frame morphs into the landing page; the five pointers gather on the button." },
];

export const TECH: Entry[] = [
  { id: "t1-open", seconds: 8, owner: "developer-Y", brief: "3D cold open: the tools as floating panes around the sphere, one order travelling as a lit wire to a Solana block." },
  { id: "t2-arch", seconds: 22.3, vo: [0.87, 22.85], owner: "developer-Y", brief: "Architecture builds up: Sheets/Calendar/Notion/Excel/MCP -> worker (Cloud Run service account) -> relay (VM, SQLite, Litestream backups) -> Phoenix-format venue on devnet; keeper + duty program; site + dashboard. Badge: no component holds a user key." },
  { id: "t3-order", seconds: 40.3, vo: [22.85, 62.83], owner: "developer-X", brief: "One order end to end: dated row -> relay builds an unsigned tx (time check, order, caltab memo; a durable nonce only for a signed-ahead order) shown as exploded instructions -> calendar event with readback and sign link -> Solana Pay on the phone -> wallet signs -> lands in window -> row and event FILLED -> Audit tab re-reads the chain." },
  { id: "t4-hedge", seconds: 14, vo: [62.83, 75.39], owner: "developer-X", brief: "=HEDGE(): moves the model's driver, reads the result, restores the cell, sizes the offsetting perp from the order book; one tick places it." },
  { id: "t5-keeper", seconds: 25, vo: [75.39, 99.51], owner: "developer-Y", brief: "Bonded keeper: open_duty / land / claim; on time -> landed (real tx 2JRYv2...); missed -> user claims the payout (real tx Dkorhr...); T9: 300/300 devnet landings, p50 4 slots; keeper sends by itself." },
  { id: "t6-mandate", seconds: 27, vo: [99.51, 126.25], owner: "developer-Y", brief: "Agent mandates: PDA as delegate of the owner's own Phoenix account; caps per order/day/total on filled value, markets, sides, price band, Pyth band, expiry, revoke; sub-mandates; agent key only on the user's machine; recorded as Agent rows with audit. Devnet only, unaudited." },
  { id: "t7-mcp", seconds: 13.3, vo: [126.25, 139.15], owner: "developer-X", brief: "MCP: Claude/ChatGPT/Grok read, quote, watch and draft inside caps; never hold a key; real screenshot." },
  { id: "t8-hosted", seconds: 18.1, vo: [139.15, 156.95], owner: "developer-X", brief: "Hosted and hardened: wallet sign-in, one-time proof codes per connection, shared-surface guard, sealed Notion token, CSP + rate limits, private calendar mode, receipts and audit in the dashboard." },
  { id: "t9-proof", seconds: 15.6, vo: [156.95, 172.4], owner: "lead", brief: "Proof and reproduce: test suites and counts, feature -> code -> test, devnet program ids and txs, open source AGPL, caltab.xavio.dev." },
];

export const length = (list: Entry[]) => list.reduce((n, e) => n + Math.round(e.seconds * 30), 0) - (list.length - 1) * TRANSITION;
