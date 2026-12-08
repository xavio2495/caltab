// Runs on /quick. Signs the quick-trade orders together, and sends one per tap. It only ever asks a
// wallet to sign bytes that plan() has passed and that are on the screen; the wallet never sends.
import { plan, type Step } from "./steps.ts";
import { el, signAll, table, wallets } from "./wallet-page.ts";

declare const document: any, location: any;

type Button = { id: string; status: string; wallet: string; market: string; side: string; units: string; limit: string; notBefore: number; notAfter: number; reduceOnly: boolean; mark: number | null; key: string };
const query = new URLSearchParams(location.search);
const k = query.get("k")!;
// whose buttons, on a relay with more than one owner
const whose = query.get("t") ? `t=${encodeURIComponent(query.get("t")!)}&` : "";
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function call(url: string, body?: object) {
  const res = await fetch(url, body && { method: "POST", body: JSON.stringify(body) });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error);
  return data;
}
const list = async (): Promise<Button[]> => (await call(`/quick/rows?${whose}k=${encodeURIComponent(k)}`)).rows;

/** The next step of every button whose step is one of `kinds`. */
async function steps(buttons: Button[], kinds: Step["step"][]) {
  const found: { button: Button; step: Step }[] = [];
  for (const button of buttons) {
    const step: Step = await call(`/sign/${button.id}/step?k=${button.key}`);
    if (kinds.includes(step.step)) found.push({ button, step });
  }
  return found;
}

const ACTIONS: [label: string, kinds: Step["step"][]][] = [
  ["Sign all orders", ["setup", "order"]],
  ["Cancel all", ["cancel"]],
  ["Return deposits", ["reclaim"]],
];

// what is on the screen, waiting for the second press
type Review = { wallet: any; label: string; kinds: Step["step"][]; items: { button: Button; step: Step; plan: Awaited<ReturnType<typeof plan>> }[] };
let review: Review | null = null;
let busy = false;
let note = "";

/** Reads what `label` would sign, to be shown. Nothing is sent to the wallet here. */
async function prepare(wallet: any, label: string, kinds: Step["step"][]) {
  let found = await steps(await list(), kinds);
  if (!found.length) throw new Error("Nothing to sign for this.");
  // accounts are made first; the orders that use them are shown once they exist
  if (found.some((f) => f.step.step === "setup")) found = found.filter((f) => f.step.step === "setup");
  const items = await Promise.all(found.map(async (f) => ({ ...f, plan: await plan(f.step) })));
  review = { wallet, label, kinds, items };
  note = "Read what you are about to sign.";
}

// exactly the bytes that were shown, in one prompt per wallet address
async function signShown({ wallet, label, kinds, items }: Review) {
  review = null;
  for (const address of new Set(items.map((i) => i.button.wallet))) {
    const mine = items.filter((i) => i.button.wallet === address);
    const signed = await signAll(wallet, address, mine.map((i) => i.plan.bytes!));
    for (const [n, { button, step }] of mine.entries()) {
      if (step.step === "order") await call(`/signed/${button.id}?k=${button.key}`, { transaction: signed[n], nonceAccount: step.nonceAccount, nonce: step.nonce });
      else await call(`/sign/${button.id}?k=${button.key}`, { transaction: signed[n], blockhash: step.blockhash, lastValidBlockHeight: step.lastValidBlockHeight });
    }
  }
  note = "Done.";
  if (items.some((i) => i.step.step === "setup")) {
    // the new accounts take a moment to appear; then the orders are shown for their own press
    await wait(5000);
    await prepare(wallet, label, kinds);
  }
}

async function act(work: () => Promise<unknown>) {
  if (busy) return;
  busy = true;
  note = "Working…";
  await show();
  try {
    await work();
  } catch (e) {
    note = (e as Error).message;
  }
  busy = false;
  await show();
}

function reviewNodes(r: Review) {
  const nodes = r.items.flatMap(({ plan: p }) => [
    el("h2", p.title),
    ...(p.problems.length ? [el("p", `Do not sign. This differs from the row: ${p.problems.join(", ")}.`, { class: "bad", role: "alert" })] : []),
    table(p.lines),
  ]);
  const go = el("button", `Sign these ${r.items.length} with ${r.wallet.name}`);
  go.disabled = busy || r.items.some((i) => !i.plan.bytes);
  go.addEventListener("click", () => act(() => signShown(r)));
  const back = el("button", "Back");
  back.addEventListener("click", () => {
    review = null;
    note = "";
    void show();
  });
  return [...nodes, go, back];
}

function walletNodes() {
  if (!wallets.length) return [el("p", "To sign or cancel, open this page in your wallet's browser, or on a computer with its extension.")];
  return wallets.flatMap((wallet) =>
    ACTIONS.map(([label, kinds]) => {
      const button = el("button", `${label} with ${wallet.name}`);
      button.disabled = busy;
      button.addEventListener("click", () => act(() => prepare(wallet, label, kinds)));
      return button;
    }),
  );
}

async function show() {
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
    button.addEventListener("click", () => act(async () => (note = (await call(`/quick/tap/${b.id}?${whose}k=${encodeURIComponent(k)}`, {})).message)));
    const away = b.mark ? `${((Number(b.limit) / b.mark - 1) * 100).toFixed(2)}% from the mark ${b.mark}` : "mark unknown";
    nodes.push(button, el("p", `Limit ${away}. Until ${new Date(b.notAfter * 1000).toISOString().slice(0, 16).replace("T", " ")} UTC.`));
  }
  if (!buttons.length) nodes.push(el("p", 'No quick-trade orders. Add an order row with the mode "tap".'));
  else nodes.push(el("p", "After a tap, the order can still land later inside its window, at its limit. Only Cancel all, or the end of the window, stops that."));
  out.replaceChildren(...nodes, ...(review ? reviewNodes(review) : walletNodes()));
}

const refresh = async () => {
  if (!busy && !review) await show().catch((e) => (document.getElementById("title").textContent = e.message));
  setTimeout(refresh, 5000);
};
// wallets may register just after the page loads
setTimeout(refresh, 300);
