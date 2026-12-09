// The keeper: a separate small service holding the one key that accepts duties and signs their orders.
// The relay never sees that key. It asks; the keeper rebuilds the transaction from the order's terms
// and signs only an exact match, so a wrong relay cannot make it sign anything else.
//
// It keeps what it accepts and sends each order itself when its window opens, so the relay cannot make a
// bonded order go unsent by not asking. Only while this process is running: if it is down at the window the
// order is not sent, and the bond pays the user, so a down keeper costs the pool and never the user.
import { createHash, timingSafeEqual } from "node:crypto";
import { readFileSync, statSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { createServer, type IncomingMessage } from "node:http";
import {
  address,
  appendTransactionMessageInstructions,
  compileTransaction,
  createKeyPairSignerFromBytes,
  createNoopSigner,
  createTransactionMessage,
  setTransactionMessageFeePayerSigner,
  setTransactionMessageLifetimeUsingBlockhash,
  getBase64EncodedWireTransaction,
  getBase64Encoder,
  getSignatureFromTransaction,
  getTransactionDecoder,
  partiallySignTransaction,
  type Address,
  type KeyPairSigner,
  type Rpc,
  type SolanaRpcApi,
} from "@solana/kit";
import { fetchSysvarClock } from "@solana/sysvars";
import { fetchMaybeNonce } from "@solana-program/system";
import { parseKeypair } from "./agent-key.ts";
import { accounts, carries, landTransaction, openTransaction, sla, type Bond } from "./bonded.ts";
import { DUTY_SIZE, poolAddress, readDuty, release as releaseDuty } from "./duty.ts";
import { orderInstruction, type Row, type Venue } from "./order.ts";
import { endpoints, patientRpc } from "./rpc.ts";
import { nonceAddress } from "./steps.ts";

const MAX_AHEAD = 7 * 86_400; // seconds a duty may be opened before its window
const FORCE = 60; // in the window's last minute the order is sent even if it would fail

class Refused extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

const decode = (wire: unknown) => getTransactionDecoder().decode(getBase64Encoder().encode(String(wire)));

export function keeper({ signer, token, program, payout, venue, rpc, chainTime, maxPerWallet = 0, jobsFile = ":memory:" }: {
  signer: KeyPairSigner;
  token: string;
  program: string;
  payout: bigint;
  venue: Venue;
  rpc: Rpc<SolanaRpcApi>;
  chainTime?: () => Promise<number>;
  // open duties one wallet may hold at once; 0 is no limit. Wallets are free, so this shares the pool
  // out fairly and guards nothing: what bounds the pool's loss is its own balance, on chain.
  maxPerWallet?: number;
  // where accepted orders are kept to send, so a restart does not forget them; in memory by default
  jobsFile?: string;
}) {
  if (token.length < 32) throw new Error("KEEPER_TOKEN must be at least 32 characters");
  const want = createHash("sha256").update(`Bearer ${token}`).digest();
  const bond: Bond = { program, keeper: signer.address, payout: String(payout), venue: venue.exchange.programId };
  const clock = chainTime ?? (async () => Number((await fetchSysvarClock(rpc, { commitment: "confirmed" })).unixTimestamp));

  // Only these fields are read from the request, and the wallet's own nonce account is derived here.
  async function terms(body: any) {
    const r = body?.row ?? {};
    const row: Row = { id: String(r.id), wallet: String(r.wallet), market: String(r.market), side: r.side, units: String(r.units), limit: String(r.limit), notBefore: Number(r.notBefore), notAfter: Number(r.notAfter), reduceOnly: r.reduceOnly === true };
    if (!/^[0-9a-f]{12}$/.test(row.id) || (row.side !== "buy" && row.side !== "sell") || !Number.isInteger(row.notBefore) || !Number.isInteger(row.notAfter) || row.notAfter - row.notBefore < 300)
      throw new Refused(400, "bad order terms");
    return { row, nonceAccount: await nonceAddress(row.wallet, row.id) };
  }

  const heldNonce = async (account: ReturnType<typeof address>, wallet: string) => {
    const held = await fetchMaybeNonce(rpc, account, { commitment: "confirmed" });
    if (!held.exists || held.data.authority !== wallet) throw new Refused(409, "the wallet's nonce account is not ready");
    return held.data.blockhash as string;
  };

  // Simulated as it arrived, without our signature, so a signature leaves here only to be broadcast.
  async function send(tx: ReturnType<typeof decode>, force = false) {
    if (!force) {
      const { value } = await rpc.simulateTransaction(getBase64EncodedWireTransaction(tx), { encoding: "base64", sigVerify: false, commitment: "confirmed" }).send();
      if (value.err) throw new Refused(409, "simulation failed");
    }
    const signed = await partiallySignTransaction([signer.keyPair], tx);
    await rpc.sendTransaction(getBase64EncodedWireTransaction(signed), { encoding: "base64", skipPreflight: force, preflightCommitment: "confirmed" }).send();
    return getSignatureFromTransaction(signed);
  }

  // Would the venue take this order now? Its margin and market checks, with nothing signed.
  async function venueTakes(row: Row) {
    const message = setTransactionMessageLifetimeUsingBlockhash(
      (await rpc.getLatestBlockhash({ commitment: "confirmed" }).send()).value,
      setTransactionMessageFeePayerSigner(createNoopSigner(address(row.wallet)), createTransactionMessage({ version: 0 })),
    );
    const tx = compileTransaction(appendTransactionMessageInstructions([await orderInstruction(row, venue, true)], message));
    const { value } = await rpc.simulateTransaction(getBase64EncodedWireTransaction(tx), { encoding: "base64", sigVerify: false, commitment: "confirmed" }).send();
    return !value.err;
  }

  // openings sent but perhaps not yet visible on chain, so quick requests cannot slip past the cap.
  // This memory is one process's: with a cap set, run the keeper as a single instance.
  const sent = new Map<string, { wallet: string; until: number }>();
  const turns = new Map<string, Promise<unknown>>();
  async function underCap(row: Row, duty: string) {
    const pool = await poolAddress(program as Address, signer.address, venue.exchange.programId as Address);
    const held = await rpc
      .getProgramAccounts(program as Address, {
        encoding: "base64", commitment: "confirmed", dataSlice: { offset: 0, length: 0 },
        // an open duty (state 1) of this pool and this wallet
        filters: [{ dataSize: DUTY_SIZE }, { memcmp: { offset: 0n, bytes: "2" as never, encoding: "base58" } }, { memcmp: { offset: 1n, bytes: pool as never, encoding: "base58" } }, { memcmp: { offset: 33n, bytes: row.wallet as never, encoding: "base58" } }],
      })
      .send();
    const open = new Set<string>(held.map((a) => a.pubkey));
    for (const [account, s] of sent) {
      if (s.until < Date.now()) sent.delete(account);
      if (s.wallet !== row.wallet || !sent.has(account) || open.has(account)) continue;
      // Once its account exists the chain's own list speaks for it. One that appeared after that list was
      // read is counted this time too, if it is open, or it would be in neither.
      const { value } = await rpc.getAccountInfo(account as Address, { encoding: "base64", commitment: "confirmed", dataSlice: { offset: 0, length: 1 } }).send();
      if (!value || getBase64Encoder().encode(value.data[0])[0] === 1) open.add(account);
      if (value) sent.delete(account);
    }
    open.delete(duty);
    if (open.size >= maxPerWallet) throw new Refused(429, `this wallet already has ${maxPerWallet} bonded orders open`);
  }
  // one at a time for a wallet, so two requests cannot both see room for the last place
  function inTurn<T>(wallet: string, work: () => Promise<T>) {
    const next = (turns.get(wallet) ?? Promise.resolve()).catch(() => {}).then(work);
    turns.set(wallet, next);
    return next.finally(() => turns.get(wallet) === next && turns.delete(wallet));
  }

  // What was accepted and is still to send: kept on disk, so a restart in the middle of a window still sends.
  const jobs = new DatabaseSync(jobsFile);
  jobs.exec("CREATE TABLE IF NOT EXISTS jobs (duty TEXT PRIMARY KEY, body TEXT NOT NULL, notBefore INTEGER NOT NULL, deadline INTEGER NOT NULL)");
  const keep = (duty: string, body: any, row: Row) =>
    jobs.prepare("INSERT OR REPLACE INTO jobs (duty, body, notBefore, deadline) VALUES (?, ?, ?, ?)").run(duty, JSON.stringify({ row: body.row, landing: body.landing }), row.notBefore, row.notBefore + sla(row));
  const tried = new Map<string, number>();
  const notOpen = new Map<string, number>(); // passes in a row in which a duty was not seen open
  let lastTickAt: number | null = null;
  let ticking = false;
  // One pass: every kept order whose window is open on the chain's clock is sent, unless it was a moment ago. Orders
  // whose duty is closed, or whose window is long over, are forgotten.
  async function tick() {
    // the timer does not wait for a slow pass: two at once would send the same order twice
    if (ticking) return;
    ticking = true;
    try {
      await pass();
    } finally {
      ticking = false;
    }
  }
  async function pass() {
    const now = await clock();
    lastTickAt = Date.now();
    for (const job of jobs.prepare("SELECT duty, body, notBefore, deadline FROM jobs").all() as { duty: string; body: string; notBefore: number; deadline: number }[]) {
      if (now > job.deadline + 300) {
        jobs.prepare("DELETE FROM jobs WHERE duty = ?").run(job.duty);
        continue;
      }
      if (now < job.notBefore || (tried.get(job.duty) ?? 0) > Date.now() - 30_000) continue;
      try {
        // a landed or closed duty is finished: its nonce has moved, so asking run() would only say "not this order" for ever
        const { value } = await rpc.getAccountInfo(job.duty as Address, { encoding: "base64", commitment: "confirmed", dataSlice: { offset: 0, length: 1 } }).send();
        if (!value || getBase64Encoder().encode(value.data[0])[0] !== 1) {
          // a node that is behind can say "no such account" once: dropped only when two passes in a row agree
          const seen = (notOpen.get(job.duty) ?? 0) + 1;
          notOpen.set(job.duty, seen);
          if (seen >= 2) {
            jobs.prepare("DELETE FROM jobs WHERE duty = ?").run(job.duty);
            notOpen.delete(job.duty);
          }
          continue;
        }
        notOpen.delete(job.duty);
        await run(JSON.parse(job.body));
        tried.set(job.duty, Date.now());
      } catch (e) {
        // no open duty or a closed window: it is finished one way or another. Anything else is tried again next pass.
        if (e instanceof Refused && e.status === 409 && /no open duty|window is over/.test(e.message)) jobs.prepare("DELETE FROM jobs WHERE duty = ?").run(job.duty);
        else {
          console.error(`keeper send: ${e instanceof Refused ? e.message : (e as Error).name}`);
          // a failure that will not mend itself is not tried every two seconds: again in about eight
          tried.set(job.duty, Date.now() - 22_000);
        }
      }
    }
  }

  // Accept a duty: the user's signed opening and signed order, both exactly what these terms give.
  async function accept(body: any) {
    const { row, nonceAccount } = await terms(body);
    const now = await clock();
    if (row.notBefore <= now || row.notBefore - now > MAX_AHEAD) throw new Refused(400, "the window must start within the next 7 days");
    const nonce = await heldNonce(nonceAccount, row.wallet);
    const open = decode(body.open);
    const expected = await openTransaction(row, venue, bond, nonceAccount, nonce, { blockhash: body.blockhash, lastValidBlockHeight: body.lastValidBlockHeight });
    if (!(await carries(open, expected, row.wallet))) throw new Refused(400, "not this order's opening, signed by its wallet");
    if (!(await carries(decode(body.landing), await landTransaction(row, venue, bond, nonceAccount, nonce), row.wallet))) throw new Refused(400, "not this order, signed by its wallet");
    if (!(await venueTakes(row))) throw new Refused(409, "the venue would refuse this order now");
    const { duty } = await accounts(row, bond, nonceAccount, nonce);
    if (!maxPerWallet) {
      const signature = await send(open);
      keep(duty as string, body, row);
      return { signature };
    }
    return inTurn(row.wallet, async () => {
      // a refusal, so the relay knows nothing was sent: any other failure reads to it as "maybe opening"
      await underCap(row, duty).catch((e) => {
        if (e instanceof Refused) throw e;
        console.error(`cap check: ${(e as Error).name}`);
        throw new Refused(409, "the keeper could not count this wallet's bonds; try again shortly");
      });
      const signature = await send(open);
      sent.set(duty, { wallet: row.wallet, until: Date.now() + 150_000 });
      keep(duty as string, body, row);
      return { signature };
    });
  }

  // Run the order, only while its window is open on the chain's clock.
  async function run(body: any) {
    const { row, nonceAccount } = await terms(body);
    const nonce = await heldNonce(nonceAccount, row.wallet);
    const landing = decode(body.landing);
    if (!(await carries(landing, await landTransaction(row, venue, bond, nonceAccount, nonce), row.wallet))) throw new Refused(400, "not this order, signed by its wallet");
    const { duty } = await accounts(row, bond, nonceAccount, nonce);
    const { value } = await rpc.getAccountInfo(duty, { encoding: "base64", commitment: "confirmed" }).send();
    if (!value || value.owner !== program || readDuty(getBase64Encoder().encode(value.data[0]) as Uint8Array).state !== "open") throw new Refused(409, "no open duty for this order");
    const now = await clock();
    const deadline = row.notBefore + sla(row);
    if (now < row.notBefore) throw new Refused(425, "the window has not opened");
    if (now > deadline) throw new Refused(409, "the window is over");
    // An order that cannot run is sent anyway near the end: it fails and spends its nonce, so a user
    // cannot collect by making their own order fail.
    return { signature: await send(landing, now >= deadline - FORCE) };
  }

  // The user moved the nonce account away: the order cannot run, so the bond is released at once.
  // Left alone, they could move it back after the window and claim.
  async function release(body: any) {
    const { row, nonceAccount } = await terms(body);
    const { duty, pool } = await accounts(row, bond, nonceAccount, String(body.nonce));
    const message = setTransactionMessageLifetimeUsingBlockhash(
      (await rpc.getLatestBlockhash({ commitment: "confirmed" }).send()).value,
      setTransactionMessageFeePayerSigner(createNoopSigner(signer.address), createTransactionMessage({ version: 0 })),
    );
    // the program refuses this unless the nonce really is gone from the user, or spent and the window over
    return { signature: await send(compileTransaction(appendTransactionMessageInstructions([releaseDuty(address(program), duty, pool, nonceAccount)], message))) };
  }

  const server = createServer(async (req: IncomingMessage, res) => {
    const reply = (status: number, body: unknown) => {
      res.writeHead(status, { "content-type": "application/json", "cache-control": "no-store", "x-content-type-options": "nosniff" });
      res.end(JSON.stringify(body));
    };
    try {
      if (req.url === "/health") return reply(200, { ok: true, keeper: signer.address, program, payout: String(payout) });
      if (!timingSafeEqual(createHash("sha256").update(req.headers.authorization ?? "").digest(), want)) throw new Refused(401, "unauthorized");
      if (req.url === "/status" && req.method === "GET") return reply(200, { jobs: (jobs.prepare("SELECT count(*) AS n FROM jobs").get() as { n: number }).n, lastTickAt: lastTickAt && new Date(lastTickAt).toISOString() });
      const action = ({ "/accept": accept, "/land": run, "/release": release } as Record<string, (b: any) => Promise<unknown>>)[req.url ?? ""];
      if (req.method !== "POST" || !action) throw new Refused(404, "not found");
      let text = "";
      for await (const chunk of req) {
        text += chunk;
        if (text.length > 8192) throw new Refused(400, "body too large");
      }
      reply(200, await action(JSON.parse(text)));
    } catch (e) {
      const err = e as Refused;
      if (!err.status) console.error(err.message);
      reply(err.status ?? 502, { error: err.status ? err.message : "upstream error" });
    }
  });
  return Object.assign(server, { tick });
}

if (import.meta.main) {
  const env = (name: string) => process.env[name] ?? "";
  const keyFile = env("KEEPER_KEY_FILE");
  // a missing bind-mount source becomes a directory: say what that means rather than failing obscurely
  if (statSync(keyFile).isDirectory()) throw new Error(`${keyFile} is a directory: the key file is gone (the VM keeps it in memory, and a reboot clears it); run ./vm.sh update`);
  const signer = await parseKeypair(readFileSync(keyFile, "utf8"));
  const port = Number(process.env.PORT || 8789);
  const server = keeper({
    signer,
    token: env("KEEPER_TOKEN"),
    program: address(env("DUTY_PROGRAM")),
    payout: BigInt(env("KEEPER_PAYOUT_LAMPORTS") || "20000000"),
    maxPerWallet: Number(env("KEEPER_MAX_PER_WALLET") || 0),
    venue: JSON.parse(readFileSync(env("VENUE_FILE"), "utf8")),
    rpc: patientRpc(endpoints(process.env).http),
    jobsFile: env("KEEPER_JOBS_FILE") || ":memory:",
  });
  server.listen(port, () => console.log(`keeper ${signer.address} on :${port}`));
  // sends each accepted order itself when its window opens
  setInterval(() => void server.tick().catch((e: Error) => console.error(`keeper tick: ${e.name}`)), 2000);
}
