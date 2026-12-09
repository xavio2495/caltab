import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { generateKeyPairSigner, getBase64EncodedWireTransaction, partiallySignTransaction } from "@solana/kit";
import { getNonceEncoder, getNonceSize, NonceState, NonceVersion, SYSTEM_PROGRAM_ADDRESS } from "@solana-program/system";
import { accounts, landTransaction, openTransaction } from "../src/bonded.ts";
import { keeper } from "../src/keeper.ts";
import { nonceAddress } from "../src/steps.ts";

const venue = JSON.parse(readFileSync(new URL("fixtures/venue.json", import.meta.url), "utf8"));
const NONCE = "4NCYB3kRT8sCNodPNuCZo8VUh4xqpBQxsxed2wd9xaD4";
const sends = <T>(value: () => T) => () => ({ send: async () => value() });

// a keeper capped at one open duty a wallet, over a chain the test controls
async function world() {
  const signer = await generateKeyPairSigner();
  const user = await generateKeyPairSigner();
  const program = (await generateKeyPairSigner()).address;
  const bond = { program, keeper: signer.address, payout: "1", venue: venue.exchange.programId };
  const chain = { listing: (): any[] => [], exists: new Set<string>(), broadcast: 0 };
  const nonce = Buffer.from(getNonceEncoder().encode({ version: NonceVersion.Current, state: NonceState.Initialized, authority: user.address, blockhash: NONCE as never, lamportsPerSignature: 5000n })).toString("base64");
  const nonces = new Set<string>();
  const rpc: any = {
    getAccountInfo: (account: string) => ({ send: async () => ({ value: nonces.has(account)
      ? { data: [nonce, "base64"], executable: false, lamports: 1n, owner: SYSTEM_PROGRAM_ADDRESS, space: BigInt(getNonceSize()), rentEpoch: 0n }
      : chain.exists.has(account) ? { data: [Buffer.from([1]).toString("base64"), "base64"] } : null }) }),
    getProgramAccounts: () => ({ send: async () => chain.listing() }),
    getLatestBlockhash: sends(() => ({ value: { blockhash: NONCE, lastValidBlockHeight: 9n } })),
    simulateTransaction: sends(() => ({ value: { err: null } })),
    sendTransaction: sends(() => (chain.broadcast++, "sig")),
  };
  const server = keeper({ signer, token: "k".repeat(32), program, payout: 1n, venue, rpc, chainTime: async () => 1000, maxPerWallet: 1 }).listen(0);
  const url = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  const accept = async (id: string) => {
    const row = { id, wallet: user.address, market: "SOL", side: "buy" as const, units: "0.5", limit: "60", notBefore: 2000, notAfter: 2400, reduceOnly: false };
    const nonceAccount = await nonceAddress(user.address, id);
    nonces.add(nonceAccount);
    const latest = { blockhash: NONCE, lastValidBlockHeight: "9" };
    const sign = async (tx: any) => getBase64EncodedWireTransaction(await partiallySignTransaction([user.keyPair], tx));
    const body = { row, open: await sign(await openTransaction(row, venue, bond, nonceAccount, NONCE, latest as never)), landing: await sign(await landTransaction(row, venue, bond, nonceAccount, NONCE)), ...latest };
    const res = await fetch(`${url}/accept`, { method: "POST", headers: { authorization: `Bearer ${"k".repeat(32)}` }, body: JSON.stringify(body) });
    return { status: res.status, body: (await res.json()) as any, duty: (await accounts(row, bond, nonceAccount, NONCE)).duty };
  };
  return { server, chain, accept };
}

test("a count the keeper cannot make is a refusal, so nothing is thought to be on its way", async (t) => {
  t.mock.method(console, "error", () => {});
  const w = await world();
  w.chain.listing = () => {
    throw new Error("getProgramAccounts is not available");
  };
  const res = await w.accept("aaaaaaaaaaaa");
  assert.deepEqual([res.status, w.chain.broadcast], [409, 0]);
  assert.match(res.body.error, /could not count/);
  w.server.close();
});

test("an opening that lands while the count is being made still counts", async () => {
  const w = await world();
  const first = await w.accept("aaaaaaaaaaaa");
  assert.equal(first.status, 200, first.body.error);
  // the listing was read before it landed; by the time its account is asked for, it is there
  w.chain.listing = () => (w.chain.exists.add(first.duty), []);
  const second = await w.accept("bbbbbbbbbbbb");
  assert.deepEqual([second.status, w.chain.broadcast], [429, 1]);
  w.server.close();
});
