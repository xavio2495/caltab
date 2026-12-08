import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { audit, verdict } from "../src/audit.ts";
import { ApiError } from "../src/google.ts";
import { fake } from "./fake.ts";

const id = "a1b2c3d4e5f6";
const order = { wallet: "W", market: "SOL", side: "sell", units: 2, limitPrice: 58.5, reduceOnly: false };

test("a filled row is verified once, re-checked on request, and a changed order shows", async () => {
  const m = fake({ "Orders!A2": id, "Orders!K2": "filled", "Orders!Q2": "https://explorer.example/tx/sig", "_caltab!AH1": JSON.stringify({ [id]: order }) });
  let onChain: object = order;
  let calls = 0;
  let down = false;
  const relay = async () => {
    calls++;
    if (down) throw new ApiError(502, "upstream error");
    return { signature: "sig", memo: `caltab:${id}`, matches: true, order: onChain };
  };
  const run = () => audit(m.sheets, relay, { SOL: { tickSizeUsd: 0.01 } });
  await run();
  await run();
  assert.equal(calls, 1);
  assert.equal(m.cells.get("Audit!B3"), "verified");

  onChain = { ...order, units: 3 };
  m.cells.set("Audit!B1", true);
  await run();
  assert.equal(m.cells.get("Audit!B3"), "MISMATCH: units");
  assert.equal(m.cells.get("Audit!B1"), false);

  down = true;
  await run();
  assert.equal(m.cells.get("Audit!B3"), "not checked: upstream error");
  assert.equal(m.cells.get("Audit!G3"), "https://explorer.example/tx/sig");
});

// Recorded from the relay's audit of a real devnet fill.
test("a real testnet fill verifies, and not against a different order", () => {
  const { id, put, audit: got } = JSON.parse(readFileSync(new URL("./fixtures/audit.json", import.meta.url), "utf8"));
  assert.equal(verdict(id, put, got, 0.01), "verified");
  assert.equal(verdict(id, { ...put, units: 1 }, got, 0.01), "MISMATCH: units");
  assert.equal(verdict("000000000000", put, got, 0.01), "MISMATCH: receipt does not name this row");
});
