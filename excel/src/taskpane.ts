// The shared runtime: the task pane, the refresh loop and the custom functions.
import { binding } from "./bind.ts";
import { relayClient } from "../../worker/src/relay.ts";
import { excelSheets } from "./excel-sheets.ts";
import { register } from "./register.ts";
import { session } from "./session.ts";
import { settings } from "./settings.ts";
import { ready, setup } from "./setup.ts";

declare const Office: any, Excel: any, CustomFunctions: any;

const EVERY_MS = 15_000;
const sheets = excelSheets({ run: (...args: unknown[]) => Excel.run(...args) });
let store: ReturnType<typeof settings>;
let book: ReturnType<typeof binding>;
const live = session(sheets, () => {
  const { url, token } = store.load();
  if (!url || !token) throw new Error("enter the relay URL and token");
  return relayClient(url, token);
}, () => book.bound());
register(CustomFunctions, live);

const field = (id: string) => document.getElementById(id) as HTMLInputElement;
const status = (text: string) => (document.getElementById("status")!.textContent = text);

async function show(work: () => Promise<unknown>) {
  try {
    await work();
    status([`Updated ${new Date().toISOString().slice(11, 19)} UTC`, live.notice()].filter(Boolean).join(". "));
  } catch (e) {
    status((e as Error).message);
  }
}
const refresh = async () => {
  if (!(await ready(Excel))) throw new Error('press "Create tabs" to start in this workbook');
  await live.refresh();
};

Office.onReady(async () => {
  store = settings(localStorage, Office.context.partitionKey ?? "");
  book = binding(Office.context.document.settings, localStorage, Office.context.partitionKey ?? "");
  const { url, token } = store.load();
  field("url").value = url;
  field("token").value = token;

  document.getElementById("save")!.onclick = () =>
    show(async () => {
      store.save(field("url").value.trim(), field("token").value.trim());
      await refresh();
    });
  document.getElementById("connect")!.onclick = () =>
    show(async () => {
      await book.connect();
      // reopening this workbook starts the functions and the refresh by itself
      await Office.addin.setStartupBehavior(Office.StartupBehavior.load);
      await refresh();
    });
  document.getElementById("setup")!.onclick = () =>
    show(async () => {
      await setup(Excel);
      await refresh();
    });
  document.getElementById("run")!.onclick = () =>
    show(async () => {
      if (!(await ready(Excel))) throw new Error('press "Create tabs" first');
      await live.runSensitivities();
    });

  // a driver cell left flipped by a closed workbook is put back before anything else
  if (book.bound() && (await ready(Excel))) await show(() => live.recover());
  const loop = async () => {
    if (store.load().token) {
      // odds need no tabs, so they are read even before the workbook is set up
      await live.readMarkets().catch(() => {});
      await show(refresh);
    }
    setTimeout(loop, EVERY_MS);
  };
  loop();
});
