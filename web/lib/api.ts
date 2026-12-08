// What the dashboard needs from the hosted service. The shapes follow the relay's rows, policy and
// watches; `api` is a mock with sample data until the wallet-session API exists.

export type Row = {
  id: string;
  market: string;
  side: "buy" | "sell";
  units: number;
  limitPrice: number;
  notBefore: number;
  notAfter: number;
  mode: "sign" | "presigned" | "tap" | "bonded";
  status: "pending" | "signed" | "sent" | "filled" | "missed" | "cancelled";
};
export type LogLine = { at: number; text: string };
export type Connection = { id: "sheet" | "calendar" | "notion" | "excel" | "ai"; name: string; connected: boolean; detail: string };
export type QuickTrade = { id: string; market: string; side: "buy" | "sell"; units: number; limitPrice: number; expires: number; depositSol: number };
export type Limits = { perDayUsd?: number; markets?: Record<string, { perOrderUsd?: number; perDayUsd?: number }> };
export type Today = { day: string; totalUsd: number; markets: Record<string, number> };
export type Watch = { id: string; market: string; condition: string; value: number; paused: boolean; lastFired: number | null };
export type Settings = { positions: "testnet" | "mainnet"; shareModelValues: boolean };

export interface CaltabApi {
  /** true while nothing is stored or sent anywhere */
  readonly sample: boolean;
  /** the text the wallet is asked to sign, made by the service so its nonce is used once */
  challenge(address: string): Promise<string>;
  signIn(address: string, message: string, signature: Uint8Array): Promise<void>;
  orders(): Promise<{ rows: Row[]; log: LogLine[] }>;
  connections(): Promise<Connection[]>;
  quickTrades(): Promise<QuickTrade[]>;
  limits(): Promise<{ policy: Limits; today: Today }>;
  saveLimits(policy: Limits): Promise<void>;
  watches(): Promise<Watch[]>;
  settings(): Promise<Settings>;
  saveSettings(settings: Settings): Promise<void>;
  /** disconnects everything and removes what the service stores for this wallet */
  deleteData(): Promise<void>;
}

const HOUR = 3_600_000;
const at = (hours: number) => Date.UTC(2026, 11, 8, 22) + hours * HOUR;

function mock(): CaltabApi {
  let policy: Limits = { perDayUsd: 5000, markets: { SOL: { perOrderUsd: 500, perDayUsd: 2000 } } };
  let settings: Settings = { positions: "testnet", shareModelValues: false };
  const row = (id: string, side: Row["side"], units: number, limitPrice: number, from: number, status: Row["status"], mode: Row["mode"] = "sign"): Row => ({
    id, market: "SOL", side, units, limitPrice, notBefore: at(from), notAfter: at(from + 0.5), mode, status,
  });
  return {
    sample: true,
    challenge: async (address) =>
      `${location.host} wants you to sign in with your Solana account:\n${address}\n\nSign in to Caltab. This is not a transaction and costs nothing.\n\nURI: ${location.origin}\nVersion: 1\nChain ID: devnet\nNonce: ${crypto.randomUUID().replaceAll("-", "")}\nIssued At: ${new Date().toISOString()}`,
    signIn: async () => {},
    orders: async () => ({
      rows: [row("000000000001", "sell", 2, 59.5, 1, "pending"), row("000000000002", "buy", 0.1, 60.82, -2, "filled"), row("000000000003", "buy", 0.1, 58, -5, "missed", "presigned")],
      log: [
        { at: at(0), text: "Drafted from a Notion line: sell 2 SOL" },
        { at: at(-1.9), text: "Filled: buy 0.1 SOL" },
        { at: at(-4.5), text: "Missed: the price stayed past the limit" },
      ],
    }),
    connections: async () => [
      { id: "sheet", name: "Google Sheet", connected: true, detail: "Sample risk sheet" },
      { id: "calendar", name: "Google Calendar", connected: true, detail: "Sample calendar" },
      { id: "notion", name: "Notion", connected: false, detail: "Add a line 'Caltab code X' to the page you shared" },
      { id: "excel", name: "Excel", connected: false, detail: "Sideload the add-in" },
      { id: "ai", name: "AI (MCP)", connected: false, detail: "Your AI can read, draft and watch. It never signs." },
    ],
    quickTrades: async () => [{ id: "000000000004", market: "SOL", side: "sell", units: 0.5, limitPrice: 58, expires: at(20), depositSol: 0.001 }],
    limits: async () => ({ policy, today: { day: "2026-12-08", totalUsd: 119, markets: { SOL: 119 } } }),
    saveLimits: async (next) => void (policy = next),
    watches: async () => [
      { id: "000000000005", market: "SOL", condition: "price_below", value: 55, paused: false, lastFired: null },
      { id: "000000000006", market: "BTC", condition: "funding_above", value: 0.01, paused: true, lastFired: at(-30) },
    ],
    settings: async () => settings,
    saveSettings: async (next) => void (settings = next),
    deleteData: async () => {},
  };
}

export const api: CaltabApi = mock();
