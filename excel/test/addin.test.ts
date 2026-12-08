import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { test } from "node:test";
import { dist, hosted } from "../build.mjs";
import { settings } from "../src/settings.ts";
import { ready, setup, TABS } from "../src/setup.ts";
import { fakeExcel } from "./fake-excel.ts";

test("setup adds the tabs once and keeps what the user typed", async () => {
  const x = fakeExcel(["Sheet1"]);
  assert.equal(await ready(x), false);
  await setup(x);
  assert.equal(x.value("Orders!B1"), "market");
  assert.ok(x.hidden.has("_caltab"));
  assert.equal(await ready(x), true);
  x.put("Settings!B1", "wallet");
  await setup(x);
  assert.equal(x.value("Settings!B1"), "wallet");
});

test("a user's own tab of the same name is never taken over", async () => {
  const x = fakeExcel(TABS);
  x.put("Orders!A1", "customer");
  assert.equal(await ready(x), false);
});

test("setup stops at a tab of the user's own with a Caltab name, and says which", async () => {
  for (const tab of ["ModelCells", "Orders", "Odds"]) {
    const x = fakeExcel(["Sheet1", tab]);
    x.put(`${tab}!A1`, "mine");
    await assert.rejects(setup(x), new RegExp(`own tab called "${tab}"`));
    assert.equal(x.sheets.size, 2);
  }
  // one added to a workbook already set up is not written into either
  const x = fakeExcel(["Sheet1"]);
  await setup(x);
  x.put("ModelCells!A1", "mine");
  assert.equal(await ready(x), false);
});

test("the relay URL and token are checked before they are kept", () => {
  const kept = new Map<string, string>();
  const s = settings({ getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => void kept.set(k, v) });
  const token = "t".repeat(32);
  assert.throws(() => s.save("http://relay.example.com", token), /https/);
  assert.throws(() => s.save("nonsense", token), /https/);
  assert.throws(() => s.save("https://relay.example.com", "short"), /32/);
  assert.equal(kept.size, 0);
  s.save("http://localhost:8787", token);
  assert.deepEqual(s.load(), { url: "http://localhost:8787", token });
});

test("the build serves every file the manifest points at", async () => {
  const dir = mkdtempSync(`${tmpdir()}/caltab-excel-`);
  await dist(dir);
  const built = readdirSync(dir);
  const manifest = readFileSync(new URL("../manifest.xml", import.meta.url), "utf8");
  for (const [, file] of manifest.matchAll(/https:\/\/localhost:3000\/([\w.-]+)/g)) assert.ok(built.includes(file), file);
});

test("a hosted build points its manifest only at where it is served", async () => {
  const dir = mkdtempSync(`${tmpdir()}/caltab-excel-`);
  await dist(dir, "https://example.com/excel/");
  const manifest = readFileSync(`${dir}/manifest.xml`, "utf8");
  assert.doesNotMatch(manifest, /localhost/);
  const built = readdirSync(dir);
  const files = [...manifest.matchAll(/https:\/\/example\.com\/excel\/([\w.-]+)/g)];
  assert.ok(files.length > 5);
  for (const [, file] of files) assert.ok(built.includes(file), file);
  await assert.rejects(dist(dir, "http://example.com/excel"), /https/);
});

test("the hosted manifest defaults to the site, and the address can be set at build time", () => {
  delete process.env.CALTAB_ADDIN_URL;
  assert.equal(hosted(), "https://caltab.xavio.dev/excel");
  process.env.CALTAB_ADDIN_URL = "https://example.com/x";
  assert.equal(hosted(), "https://example.com/x");
  delete process.env.CALTAB_ADDIN_URL;
});

test("the pane's font ships with the add-in", async () => {
  const dir = mkdtempSync(`${tmpdir()}/caltab-excel-`);
  await dist(dir);
  const page = readFileSync(`${dir}/taskpane.html`, "utf8");
  assert.match(page, /url\(inter\.woff2\)/);
  assert.match(page, /font-src 'self'/);
  assert.ok(readdirSync(dir).includes("inter.woff2"));
});
