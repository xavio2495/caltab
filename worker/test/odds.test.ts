import assert from "node:assert/strict";
import { test } from "node:test";
import { odds } from "../src/odds.ts";
import { ApiError } from "../src/google.ts";
import { fake } from "./fake.ts";

test("each listed id gets its reading, a bad one says why, a missing price stays empty", async () => {
  const m = fake({ "Odds!A2": "POLY-1", "Odds!A3": "nope", "Odds!A5": "POLY-2" });
  m.sheets.meta = async () => ({ sheets: [{ properties: { title: "Odds" } }] });
  await odds(m.sheets, async (path) => {
    if (path.endsWith("nope")) throw new ApiError(404, "unknown market");
    const closed = path.endsWith("POLY-2");
    return { status: closed ? "closed" : "live", yes: closed ? null : 0.38, no: closed ? null : 0.63, question: "Q?", time: 0 };
  });
  assert.deepEqual(["B2", "C2", "D2", "E2"].map((c) => m.cells.get(`Odds!${c}`)), ["live", 0.38, 0.63, "Q?"]);
  assert.equal(m.cells.get("Odds!B3"), "error: unknown market");
  assert.equal(m.cells.get("Odds!B5"), "closed");
  assert.equal(m.cells.get("Odds!C5"), "");
});

test("a sheet without the tab is left alone", async () => {
  const m = fake({});
  await odds(m.sheets, async () => assert.fail("nothing to read"));
});
