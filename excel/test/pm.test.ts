import assert from "node:assert/strict";
import { test } from "node:test";
import { excelSheets } from "../src/excel-sheets.ts";
import { register } from "../src/register.ts";
import { session } from "../src/session.ts";
import { fakeExcel } from "./fake-excel.ts";

test("PM streams the relay's odds, shows nulls empty, and stops asking when removed", async () => {
  const asked: string[] = [];
  let fail = false;
  const live = session(excelSheets(fakeExcel()), () => async (path) => {
    asked.push(path);
    if (fail) throw new Error("jupiter 429");
    return { source: "jupiter", status: "live", question: "Q", yes: 0.4, no: null, time: Date.now(), sourceTime: null };
  }, () => true);
  const handlers: Record<string, (...a: any[]) => void> = {};
  class CellError {
    code: string;
    message: string;
    constructor(code: string, message: string) {
      this.code = code;
      this.message = message;
    }
  }
  register({ associate: (n: string, h: any) => (handlers[n] = h), Error: CellError, ErrorCode: { notAvailable: "#N/A" } }, live);
  const results: any[] = [];
  const invocation: any = { setResult: (v: unknown) => results.push(v) };
  handlers.PM("POLY-1", invocation);
  await new Promise((done) => setImmediate(done));
  assert.ok(results[0] instanceof CellError);
  const [yes, no, status, question, time, source] = results[1][0];
  assert.deepEqual([yes, no, status, question, source], [0.4, "", "live", "Q", "jupiter"]);
  assert.equal(typeof time, "number");
  assert.deepEqual(asked, ["/v1/pm/POLY-1"]);

  // a failed read keeps the last answer
  fail = true;
  await live.readMarkets();
  assert.equal(results.at(-1)[0][0], 0.4);

  invocation.onCanceled();
  await live.readMarkets();
  assert.equal(asked.length, 2);
});
