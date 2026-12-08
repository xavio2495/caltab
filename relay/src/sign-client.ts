// Runs on /sign/. It only ever asks a wallet to sign bytes that plan() has passed; the wallet never sends.
import { plan, type Step } from "./steps.ts";

declare const window: any, document: any, location: any;

const wallets: any[] = [];
const register = (...found: any[]) => {
  wallets.push(...found.filter((w) => w.features["solana:signTransaction"]));
  return () => {};
};
window.addEventListener("wallet-standard:register-wallet", (e: any) => e.detail({ register }));
window.dispatchEvent(new CustomEvent("wallet-standard:app-ready", { detail: { register } }));

const el = (tag: string, text = "", attrs: Record<string, string> = {}) => {
  const node = document.createElement(tag);
  node.textContent = text;
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  return node;
};
const k = new URLSearchParams(location.search).get("k")!;
const id = location.pathname.split("/")[2];

async function call(path: string, body?: object) {
  const res = await fetch(`${path}?k=${encodeURIComponent(k)}`, body && { method: "POST", body: JSON.stringify(body) });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error);
  return data;
}

// one signature slot, empty, in front of the message
const unsigned = (message: Uint8Array) => {
  const tx = new Uint8Array(65 + message.length);
  tx[0] = 1;
  tx.set(message, 65);
  return tx;
};

async function sign(wallet: any, step: Step, bytes: Uint8Array) {
  const { accounts } = await wallet.features["standard:connect"].connect();
  const account = accounts.find((a: any) => a.address === step.row.wallet);
  if (!account) throw new Error(`Switch the wallet to ${step.row.wallet}`);
  const [{ signedTransaction }] = await wallet.features["solana:signTransaction"].signTransaction({ account, transaction: unsigned(bytes), chain: "solana:devnet" });
  const transaction = btoa(String.fromCharCode(...signedTransaction));
  if (step.step === "order") await call(`/signed/${id}`, { transaction, nonceAccount: step.nonceAccount, nonce: step.nonce });
  else await call(`/sign/${id}`, { transaction, blockhash: step.blockhash, lastValidBlockHeight: step.lastValidBlockHeight });
}

async function show(message = "") {
  const step: Step = await call(`/sign/${id}/step`);
  const { title, lines, problems, bytes } = await plan(step);
  const out = document.getElementById("out");
  document.getElementById("title").textContent = title;
  out.replaceChildren();
  if (message) out.append(el("p", message));
  if (problems.length) out.append(el("p", `Do not sign. This differs from the row: ${problems.join(", ")}.`, { class: "bad", role: "alert" }));
  const table = el("table");
  for (const [i, cells] of [["", "Your row", "Transaction"], ...lines].entries()) {
    const tr = el("tr");
    tr.append(...cells.map((c, j) => el(i === 0 || j === 0 ? "th" : "td", c)));
    table.append(tr);
  }
  if (lines.length) out.append(table);
  if (!bytes) return;
  if (!wallets.length) out.append(el("p", "No wallet found here. Open this page in your wallet's browser, or on a computer with its extension."));
  for (const wallet of wallets) {
    const button = el("button", `Sign with ${wallet.name}`);
    button.addEventListener("click", async () => {
      button.disabled = true;
      try {
        await sign(wallet, step, bytes);
        // give the network a moment before asking what comes next
        await new Promise((r) => setTimeout(r, 3000));
        await show("Signed.");
      } catch (e) {
        await show((e as Error).message);
      }
    });
    out.append(button);
  }
}

// wallets may register just after the page loads
setTimeout(() => show().catch((e) => (document.getElementById("title").textContent = e.message)), 300);
