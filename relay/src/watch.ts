// Moves rows forward from what the chain shows: sends signed bytes inside their window, records fills.
import { MEMO_PROGRAM_ADDRESS } from "@solana-program/memo";
import { fetchAllMaybeNonce } from "@solana-program/system";
import {
  address,
  createSolanaRpcSubscriptions,
  decompileTransactionMessage,
  getBase64Encoder,
  getCompiledTransactionMessageDecoder,
  getTransactionDecoder,
  type Rpc,
  type Signature,
  type SolanaRpcApi,
} from "@solana/kit";
import { setTimeout as sleep } from "node:timers/promises";
import type { Bond } from "./bonded.ts";
import { readDuty } from "./duty.ts";
import { ONCE_LAMPORTS, onceAddress } from "./once.ts";
import { orderInstruction, type Venue } from "./order.ts";
import type { rowStore, Stored } from "./rows.ts";
import { TAP_SECONDS } from "./quick.ts";
import { sendIfSimulates } from "./send.ts";

const GRACE = 60; // seconds after the window before a row with nothing on chain is closed
const SETTLE = 60; // seconds a nonce must look moved, with nothing on chain, before that is a cancel
const PAGE = 1000;
const PAGES = 5; // shortcut: 5,000 transactions since the window opened, then the row stays open

// The fill in a landed transaction, or null unless it is this row's order signed by this row's wallet.
export async function readFill(rpc: Rpc<SolanaRpcApi>, signature: Signature, row: Stored, venue: Venue) {
  const tx = await rpc.getTransaction(signature, { commitment: "confirmed", encoding: "base64", maxSupportedTransactionVersion: 0 }).send();
  if (!tx?.meta) return undefined; // not served yet, so nothing is known about it
  if (tx.meta.err) return null;
  const { messageBytes } = getTransactionDecoder().decode(getBase64Encoder().encode(tx.transaction[0]));
  const message = decompileTransactionMessage(getCompiledTransactionMessageDecoder().decode(messageBytes), { lastValidBlockHeight: 0n });
  if (message.feePayer.address !== row.wallet) return null;
  const want = await orderInstruction(row, venue);
  const same = (a: ArrayLike<number> | undefined) => Buffer.from(a as Uint8Array).equals(Buffer.from(want.data as Uint8Array));
  const ordered = message.instructions.some(
    (i) => i.programAddress === want.programAddress && same(i.data) && i.accounts!.map((a) => a.address).join() === want.accounts!.map((a) => a.address).join(),
  );
  const memo = message.instructions.some((i) => i.programAddress === MEMO_PROGRAM_ADDRESS && new TextDecoder().decode(i.data as Uint8Array) === `caltab:${row.id}`);
  if (!ordered || !memo) return null;

  // only a line the venue itself logged counts
  const logs = tx.meta.logMessages ?? [];
  const start = logs.indexOf(`Program ${venue.exchange.programId} invoke [1]`);
  const hit = start < 0 ? null : logs[start + 1]?.match(/^Program log: caltab-fill market=\w+ side=\d lots=(\d+) ticks=(\d+)$/);
  if (!hit) return null;
  const m = venue.markets.find((x) => x.symbol === row.market)!;
  return {
    price: (Number(hit[2]) * m.tickSize * 10 ** m.baseLotsDecimals) / 1e6,
    units: Number(hit[1]) / 10 ** m.baseLotsDecimals,
    fee: 0, // the test venue charges none
    signature: signature as string,
    url: `https://explorer.solana.com/tx/${signature}?cluster=devnet`,
    time: Number(tx.blockTime) * 1000,
  };
}

// Everything the signed rows need from the chain, in two requests however many rows there are.
async function look(rpc: Rpc<SolanaRpcApi>, signed: Stored[]) {
  const seen = new Map<string, any>();
  const nonces = new Map<string, string | null>();
  // the RPC takes 256 signatures and 100 accounts at a time
  for (let i = 0; i < signed.length; i += 100) {
    const part = signed.slice(i, i + 100);
    const [statuses, accounts] = await Promise.all([
      rpc.getSignatureStatuses(part.map((r) => r.signed!.signature), { searchTransactionHistory: true }).send(),
      fetchAllMaybeNonce(rpc, part.map((r) => address(r.signed!.nonceAccount)), { commitment: "confirmed" }),
    ]);
    part.forEach((r, j) => {
      seen.set(r.id, statuses.value[j]);
      const a = accounts[j];
      nonces.set(r.id, a.exists ? (a.data.blockhash as string) : null);
    });
  }
  return { seen, nonces };
}

const others = new Set<string>();

// A row the user's own wallet signs and sends: find it by its receipt. `complete` is false when the
// history was not searched far enough to say there is none.
export async function findFill(row: Stored, rpc: Rpc<SolanaRpcApi>, venue: Venue) {
  // page back to the window's start, so downtime or a busy wallet cannot hide the fill
  let before: Signature | undefined;
  for (let page = 0; page < PAGES; page++) {
    const found = await rpc.getSignaturesForAddress(address(row.wallet), { limit: PAGE, commitment: "confirmed", ...(before && { before }) }).send();
    for (const s of found) {
      // Some RPC providers leave the memo out of this list. Then every transaction from the order's
      // window is opened and checked; one that is not this order's is remembered and not opened again.
      const time = Number(s.blockTime ?? 0);
      const wanted = s.memo ? s.memo.endsWith(`caltab:${row.id}`) : time >= row.notBefore - GRACE && time <= row.notAfter + GRACE;
      const seen = `${row.id}:${row.v}:${s.signature}`;
      if (s.err || !wanted || others.has(seen)) continue;
      const fill = await readFill(rpc, s.signature, row, venue);
      if (fill) return { fill, complete: true };
      if (fill === null) others.add(seen);
      if (others.size > 10_000) others.clear();
    }
    const last = found.at(-1);
    if (found.length < PAGE || (last?.blockTime != null && Number(last.blockTime) < row.notBefore - GRACE)) return { fill: null, complete: true };
    before = last!.signature;
  }
  return { fill: null, complete: false };
}

async function scan(row: Stored, rpc: Rpc<SolanaRpcApi>, venue: Venue, over: boolean): Promise<Partial<Stored> | null> {
  const { fill, complete } = await findFill(row, rpc, venue);
  if (fill) return { status: "filled", fill };
  if (!complete || !over) return null;
  // the row's run-once account exists only if one of its transactions ran
  const account = await onceAddress(row.wallet, row.id);
  const { value } = await rpc.getBalance(account, { commitment: "confirmed" }).send();
  return value >= ONCE_LAMPORTS ? { status: "missed", ran: true, account } : { status: "missed" };
}

async function advance(row: Stored, rpc: Rpc<SolanaRpcApi>, venue: Venue, now: number, seen: any, nonce: string | null) {
  const signed = row.signed!;
  const over = now > row.notAfter + GRACE;
  if (seen && seen.confirmationStatus !== "processed") {
    const fill = seen.err ? null : await readFill(rpc, signed.signature, row, venue);
    return fill ? { status: "filled", fill } : seen.err ? { status: "missed" } : null;
  }
  // The nonce moved, or its account is gone. Either our order landed or the user cancelled, and a lagging
  // node can show the nonce before the transaction: look for it again, and believe a cancel only once it
  // has looked that way for a while.
  if (nonce !== signed.nonce) {
    if (seen) return null;
    const fill = await readFill(rpc, signed.signature, row, venue);
    if (fill) return { status: "filled", fill };
    if (row.movedAt === undefined) return { movedAt: now };
    return now - row.movedAt >= SETTLE ? { status: "cancelled", signed: undefined } : null; // drop the dead bytes
  }
  if (row.movedAt !== undefined) return { movedAt: undefined };
  if (now > row.notAfter) return over ? { status: "missed" } : null;
  // a quick-trade order goes out only on a tap, and stops being resent soon after it
  if (row.mode === "tap") {
    if (row.status !== "sent") return null;
    if (now - row.tappedAt! >= TAP_SECONDS) return { status: "signed", tappedAt: undefined };
  }
  const result = await sendIfSimulates(rpc, signed.wire);
  return result.sent && row.status !== "sent" ? { status: "sent" } : null;
}

// The relay's side of the keeper service: the address and terms it builds with, and the two requests.
export type Bonded = Bond & { fee?: string; ask: (path: "/accept" | "/land" | "/release", body: object) => Promise<{ signature: string }> };

export async function dutyState(rpc: Rpc<SolanaRpcApi>, account: string) {
  const { value } = await rpc.getAccountInfo(address(account), { encoding: "base64", commitment: "confirmed" }).send();
  return value ? readDuty(getBase64Encoder().encode(value.data[0]) as Uint8Array) : null;
}

async function settle(row: Stored, rows: ReturnType<typeof rowStore>, rpc: Rpc<SolanaRpcApi>, venue: Venue, now: number, bonded: Bonded) {
  const signed = row.signed!;
  const save = (change: Partial<Stored>) => rows.save(row.id, row.status, change, row.v);
  const duty = await dutyState(rpc, row.duty!.account);
  if (!duty) return;
  const seen = (state: string) => ({ duty: { ...row.duty!, state } });
  const deadline = Number(duty.instant + duty.sla);

  if (duty.state === "landed") {
    const m = venue.markets.find((x) => x.symbol === row.market)!;
    if (duty.baseLots === 0n) return save({ ...seen("landed"), status: "missed" }); // tried in time; the price was past the limit
    // the transaction's log has the price; the duty has the size
    const tx = signed.signature ? await rpc.getTransaction(signed.signature, { commitment: "confirmed", encoding: "base64", maxSupportedTransactionVersion: 0 }).send() : null;
    const ticks = tx?.meta?.logMessages?.map((l) => l.match(/^Program log: caltab-fill market=\w+ side=\d lots=\d+ ticks=(\d+)$/)).find(Boolean)?.[1];
    if (!ticks) return; // not served yet
    return save({
      ...seen("landed"),
      status: "filled",
      fill: {
        price: (Number(ticks) * m.tickSize * 10 ** m.baseLotsDecimals) / 1e6,
        units: Number(duty.baseLots) / 10 ** m.baseLotsDecimals,
        fee: 0,
        signature: signed.signature,
        url: `https://explorer.solana.com/tx/${signed.signature}?cluster=devnet`,
        time: Number(tx!.blockTime) * 1000,
      },
    });
  }
  if (duty.state === "cancelled") return save({ ...seen("cancelled"), status: "cancelled" });
  if (duty.state !== "open") return save({ ...seen(duty.state), status: "missed" });

  const nonce = (await fetchAllMaybeNonce(rpc, [address(signed.nonceAccount)], { commitment: "confirmed" }))[0];
  // Watched from signing to the window's end: a nonce taken from the user means the order cannot run,
  // and the bond must be released before it can be handed back and claimed against.
  const theirs = nonce.exists && nonce.data.authority === row.wallet;
  if (!theirs && now <= deadline) {
    await bonded.ask("/release", { row, nonceAccount: signed.nonceAccount, nonce: signed.nonce }).catch((e: Error) => console.error(`row ${row.id}: release: ${e.message}`));
    return;
  }
  const held = theirs && nonce.data.blockhash === signed.nonce;
  // never sent, or the venue refused it: closed once the window and a grace are over
  if (now > deadline + GRACE) return save({ ...seen(held ? "open" : "spent"), status: "missed" });
  if (!held || now < row.notBefore || now > deadline) return;
  const answer = await bonded.ask("/land", { row, nonceAccount: signed.nonceAccount, landing: signed.wire }).catch((e: Error) => {
    console.error(`row ${row.id}: keeper: ${e.message}`);
    return null;
  });
  if (answer) save({ status: "sent", signed: { ...signed, signature: answer.signature as Signature } });
}

// One pass. `scanWallets` also looks through wallet histories, which costs a request per waiting row.
export async function tick(
  rows: ReturnType<typeof rowStore>,
  rpc: Rpc<SolanaRpcApi>,
  venue: Venue,
  now = Math.floor(Date.now() / 1000),
  scanWallets = true,
  bonded: Bonded | null = null,
) {
  const all = rows.active();
  const due = all.filter((r) => r.mode !== "bonded" && now >= r.notBefore);
  // a bonded order goes out through its keeper, and its duty account says what happened
  if (bonded) await Promise.all(all.filter((r) => r.mode === "bonded").map((row) => settle(row, rows, rpc, venue, now, bonded).catch((e) => console.error(`row ${row.id}: ${e.message}`))));
  const signed = due.filter((r) => r.status !== "pending");
  const chain = signed.length ? await look(rpc, signed) : null;
  const work = scanWallets ? due : signed;
  // together, so one slow row does not hold up another's send
  await Promise.all(
    work.map(async (row) => {
      try {
        const change =
          row.status === "pending"
            ? await scan(row, rpc, venue, now > row.notAfter + GRACE)
            : await advance(row, rpc, venue, now, chain!.seen.get(row.id), chain!.nonces.get(row.id)!);
        if (change) rows.save(row.id, row.status, change as Partial<Stored>, row.v);
      } catch (e) {
        console.error(`row ${row.id}: ${(e as Error).message}`);
      }
    }),
  );
}

// Runs the passes. A websocket notice of any venue transaction triggers one at once, so a fill is seen
// when it is confirmed; the one-second timer sends due orders and covers a dropped socket.
export function run(rows: ReturnType<typeof rowStore>, rpc: Rpc<SolanaRpcApi>, venue: Venue, wsUrl: string, bonded: Bonded | null = null) {
  const stop = new AbortController();
  let pass = 0;
  let busy = false;
  let again = false;
  let timer: NodeJS.Timeout | undefined;

  async function go(woken: boolean) {
    if (busy) {
      again ||= woken;
      return;
    }
    busy = true;
    clearTimeout(timer);
    try {
      // wallet histories cost a request per waiting row: on a notice, else every fifth pass
      await tick(rows, rpc, venue, undefined, woken || pass++ % 5 === 0, bonded);
    } catch (e) {
      console.error(`watch: ${(e as Error).message}`);
    }
    busy = false;
    if (stop.signal.aborted) return;
    if (again) {
      again = false;
      void go(true);
    } else timer = setTimeout(go, 1000, false);
  }

  async function listen() {
    const subscriptions = createSolanaRpcSubscriptions(wsUrl);
    while (!stop.signal.aborted) {
      try {
        const notices = await subscriptions
          .logsNotifications({ mentions: [address(venue.exchange.programId)] }, { commitment: "confirmed" })
          .subscribe({ abortSignal: stop.signal });
        for await (const _ of notices) void go(true);
      } catch {
        if (!stop.signal.aborted) console.error("watch: websocket dropped, retrying");
      }
      await sleep(5000, undefined, { signal: stop.signal }).catch(() => {});
    }
  }

  void listen();
  void go(false);
  return () => {
    stop.abort();
    clearTimeout(timer);
  };
}
