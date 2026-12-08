// Prints this relay's odds next to each venue's page, to compare by eye at read time.
// node scripts/pm-check.ts <id>...   (PREDICT_RPC=https://api.devnet.solana.com for the devnet app)
import { randomBytes } from "node:crypto";
import { relay } from "../src/server.ts";

const token = randomBytes(24).toString("hex");
const server = relay(token).listen(0);
const base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
for (const id of process.argv.slice(2)) {
  const res = await fetch(`${base}/v1/pm/${id}`, { headers: { authorization: `Bearer ${token}` } });
  const odds: any = await res.json();
  const page = odds.source === "jupiter" ? "https://jup.ag/prediction (search the question)" : process.env.PREDICT_RPC?.includes("devnet") ? `https://pm-amm-devnet.vercel.app/market/${id}` : `https://explorer.solana.com/address/${id} (the venue's web app shows devnet only)`;
  console.log(`${id}\n  ${JSON.stringify(odds)}\n  ${page}`);
  // keyless Jupiter allows one request every two seconds
  await new Promise((done) => setTimeout(done, 4500));
}
server.close();
