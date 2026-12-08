// What a place the user works in (Notion, a spreadsheet) gives the core and gets back.
// The core computes everything; a surface only reads the owner's input and shows results.
// Times are Unix milliseconds. null means "no value", never zero.

/** One named cell of the user's model. */
export type ModelCell = {
  /** letters, digits, _ and spaces; unique, compared without case */
  name: string;
  /** driver: bumped or flipped. line: computed. target: what the hedge protects. hedge: the hedge's own line. */
  role: "driver" | "line" | "target" | "hedge";
  /** a typed number; a cell has either this or a formula */
  value?: number;
  /** e.g. "revenue - 5000 * [SOL price]"; names with spaces go in [brackets] */
  formula?: string;
  /** drivers only: the Phoenix market to hedge with, or for a binary driver the YES price as text */
  market?: string;
  kind?: "binary" | "continuous";
  /** continuous drivers: how far to move it each way */
  bump?: number;
};

export type Settings = {
  /** public addresses; orders are for the first */
  wallets: string[];
  /** which network positions are shown from; orders are always testnet */
  positions: "testnet" | "mainnet";
};

/** Words the owner wrote. A surface returns only the owner's own, never anyone else's. */
export type Intent = {
  /** stable id of the object that holds the words (a page id) */
  id: string;
  words: string;
  /** when the surface itself says when */
  window?: { from: number; to: number };
  /** the owner asked for it to become an order */
  create: boolean;
  /** the order already made from it */
  rowId?: string;
};

export type MarketView = { symbol: string; mark: number | null; index: number | null; fundingRatePct: number | null; nextFundingTime: number | null };

export type PositionView = {
  wallet: string;
  market: string;
  size: number | null;
  entry: number | null;
  mark: number | null;
  unrealizedPnl: number | null;
  liquidationPrice: number | null;
};

/** One driver's hedge. Numbers are null unless status is "ok". units: + buy, - sell. */
export type HedgeResult = {
  driver: string;
  market: string;
  swing: number | null;
  units: number | null;
  notional: number | null;
  avgFill: number | null;
  residual: number | null;
  status: string;
};

export type OrderView = {
  id: string;
  market: string;
  side: "buy" | "sell";
  units: number;
  limit: number;
  from: number;
  to: number;
  status: string;
  /** review-and-sign page */
  link: string;
  /** explorer page of the run, once there is one */
  tx: string;
};

export type AuditLine = { id: string; verdict: string; tx: string; memo: string };

/** What was understood from one intent, and the order made from it. */
export type Answer = { id: string; readback: string; status: string; rowId?: string; link?: string; tx?: string };

export type Published = {
  asOf: number;
  markets: MarketView[];
  positions: PositionView[];
  hedges: HedgeResult[];
  orders: OrderView[];
  audit: AuditLine[];
  answers: Answer[];
};

export interface Surface {
  /** shown in order rows as where they came from */
  name: string;
  settings(): Promise<Settings>;
  model(): Promise<ModelCell[]>;
  intents(): Promise<Intent[]>;
  /** drivers whose "place the hedge" the owner ticked */
  placements(): Promise<string[]>;
  /**
   * Shows the results, writing only what changed. For an answer with a rowId, the "create" tick is
   * cleared in the same write that records the rowId; ticked placements are cleared here too.
   * A repeat is harmless: order ids are derived from the intent, so nothing is ordered twice.
   */
  publish(state: Published): Promise<void>;
}
