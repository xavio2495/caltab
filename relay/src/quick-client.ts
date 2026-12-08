// Runs on /quick. Signs the quick-trade orders together, and sends one per tap. It only ever asks a
// wallet to sign bytes that plan() has passed; the wallet never sends.
import { plan, type Step } from "./steps.ts";
import { el, signAll, table, wallets } from "./wallet-page.ts";

declare const document: any, location: any;

type Button = { id: string; status: string; wallet: string; market: string; side: string; units: string; limit: string; notBefore: number; notAfter: number; reduceOnly: boolean; mark: number | null; key: string };
const k = new URLSearchParams(location.search).get("k")!;
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function call(url: string, body?: object) {
  const res = await fetch(url, body && { method: "POST", body: JSON.stringify(body) });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error);
  return data;
}
const list = async (): Promise<Button[]> => (await call(`/quick/rows?k=${encodeURIComponent(k)}`)).rows;

/** The next step of every button whose step is one of `kinds`. */
async function steps(buttons: Button[], kinds: Step["step"][]) {
  const found: { button: Button; step: Step }[] = [];
  for (const button of buttons) {
    const step: Step = await call(`/sign/${button.id}/step?k=${button.key}`);
    if (kinds.includes(step.step)) found.push({ button, step });
  }
  return found;
}

// one prompt per wallet address; every transaction is checked against its row first
async function signAndSubmit(wallet: any, found: Awaited<ReturnType<typeof steps>>) {
  for (const address of new Set(found.map((f) => f.button.wallet))) {
    const mine = found.filter((f) => f.button.wallet === address);
    const plans = await Promise.all(mine.map((f) => plan(f.step)));
    const bad = plans.flatMap((p) => p.problems);
    if (bad.length) throw new Error(`Not signed. This differs from the row: ${bad.join(", ")}.`);
    const signed = await signAll(wallet, address, plans.map((p) => p.bytes!));
    for (const [i, { button, step }] of mine.entries()) {
      if (step.step === "order") await call(`/signed/${button.id}?k=${button.key}`, { transaction: signed[i], nonceAccount: step.nonceAccount, nonce: step.nonce });
      else await call(`/sign/${button.id}?k=${button.key}`, { transaction: signed[i], blockhash: step.blockhash, lastValidBlockHeight: step.lastValidBlockHeight });
    }
  }
}

const ACTIONS: [label: string, kinds: Step["step"][], then: Step["step"][]][] = [
  ["Sign all orders", ["setup", "order"], ["order"]],
  ["Cancel all", ["cancel"], []],
  ["Return deposits", ["reclaim"], []],
];

let busy = false;
let note = "";

async function act(work: () => Promise<unknown>) {
  if (busy) return;
  busy = true;
  note = "Working…";
  await show();
  try {
    await work();
    note = "Done.";
  } catch (e) {
    note = (e as Error).message;
  }
  busy = false;
  await show(true);
}

async function run(wallet: any, kinds: Step["step"][], then: Step["step"][]) {
  const buttons = await list();
  const first = await steps(buttons, kinds);
  if (!first.length) throw new Error("Nothing to sign for this.");
  const setups = first.filter((f) => f.step.step === "setup");
  await signAndSubmit(wallet, setups.length ? setups : first);
  if (!setups.length || !then.length) return;
  // the new accounts take a moment to appear
  await wait(5000);
  await signAndSubmit(wallet, await steps(buttons, then));
}

let actions: any;
async function show(redraw = false) {
  const buttons = await list();
  const out = document.getElementById("out");
  document.getElementById("title").textContent = "Quick trade";
  const nodes = [el("p", note, { role: "status" })];
  const now = Date.now() / 1000;
  for (const b of buttons) {
    const label = `${b.side === "buy" ? "Buy" : "Sell"} ${b.units} ${b.market}, limit ${b.limit}${b.reduceOnly ? ", reduce only" : ""}`;
    const ready = b.status === "signed" && now >= b.notBefore && now <= b.notAfter;
    const button = el("button", ready ? label : `${label} (${b.status === "pending" ? "not signed" : b.status === "signed" ? "window not open" : b.status})`);
    button.disabled = !ready || busy;
    button.addEventListener("click", () => act(() => call(`/quick/tap/${b.id}?k=${encodeURIComponent(k)}`, {})));
    const away = b.mark ? `${((Number(b.limit) / b.mark - 1) * 100).toFixed(2)}% from the mark ${b.mark}` : "mark unknown";
    nodes.push(button, el("p", `Limit ${away}. Until ${new Date(b.notAfter * 1000).toISOString().slice(0, 16).replace("T", " ")} UTC.`));
  }
  if (!buttons.length) nodes.push(el("p", 'No quick-trade orders. Add an order row with the mode "tap".'));
  // the wallet buttons and what they would sign are rebuilt only after an action: reading them costs RPC calls
  if (redraw || !actions) {
    actions = el("div");
    const waiting = await steps(buttons, ["order"]);
    for (const { step } of waiting) actions.append(table((await plan(step)).lines));
    for (const wallet of wallets)
      for (const [text, kinds, then] of ACTIONS) {
        const button = el("button", `${text} with ${wallet.name}`);
        button.addEventListener("click", () => act(() => run(wallet, kinds, then)));
        actions.append(button);
      }
    if (!wallets.length) actions.append(el("p", "To sign or cancel, open this page in your wallet's browser, or on a computer with its extension."));
  }
  out.replaceChildren(...nodes, actions);
}

const refresh = async () => {
  if (!busy) await show().catch((e) => (document.getElementById("title").textContent = e.message));
  setTimeout(refresh, 5000);
};
// wallets may register just after the page loads
setTimeout(refresh, 300);
