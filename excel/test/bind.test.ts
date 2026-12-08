import assert from "node:assert/strict";
import { test } from "node:test";
import { binding, type Doc } from "../src/bind.ts";
import { excelSheets } from "../src/excel-sheets.ts";
import { session } from "../src/session.ts";
import { setup } from "../src/setup.ts";
import { fakeExcel } from "./fake-excel.ts";

function device() {
  const kept = new Map<string, string>();
  return { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v) };
}
function file(saved = new Map<string, unknown>(), status = "succeeded"): Doc {
  return { get: (n) => saved.get(n), set: (n, v) => void saved.set(n, v), saveAsync: (done) => done({ status }) };
}

test("a workbook is bound only by connecting it on this device", async () => {
  const mine = device();
  const saved = new Map<string, unknown>();
  const book = binding(file(saved), mine);
  assert.equal(book.bound(), false);
  await book.connect();
  assert.equal(book.bound(), true);
  assert.equal(binding(file(saved), mine).bound(), true); // reopened
  assert.equal(binding(file(), mine).bound(), false); // another file
  assert.equal(binding(file(saved), device()).bound(), false); // another device
});

test("an id that came with a file is replaced, never trusted", async () => {
  const mine = device();
  const sent = new Map<string, unknown>([["caltab.workbook", "chosen-by-sender"]]);
  await binding(file(sent), mine).connect();
  assert.equal(binding(file(new Map([["caltab.workbook", "chosen-by-sender"]])), mine).bound(), false);
});

test("a workbook that cannot be marked is not bound", async () => {
  const book = binding(file(new Map(), "failed"), device());
  await assert.rejects(book.connect(), /could not mark/);
  assert.equal(book.bound(), false);
});

test("an unconnected workbook is not synced, restored or run", async () => {
  const x = fakeExcel();
  await setup(x);
  x.put("Settings!B2", false);
  // a journal someone else put in their file
  x.put("_caltab!AF1", JSON.stringify([{ cell: "Settings!B1", original: "theirs", written: [0] }]));
  x.put("Settings!B1", 0);
  let calls = 0;
  const live = session(excelSheets(x), () => async () => void calls++, () => false);
  for (const work of [() => live.refresh(), () => live.runSensitivities(), () => live.recover()]) await assert.rejects(work, /Connect this workbook/);
  assert.equal(calls, 0);
  assert.equal(x.value("Settings!B1"), 0);
  assert.equal(x.value("Settings!B2"), false);
});
