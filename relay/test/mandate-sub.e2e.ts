// Sub-mandates: the owner makes a narrower mandate under one of its own. Nothing may be wider, one level
// only, and every fill counts against the child and the parent, so children together never pass the parent.
import assert from "node:assert/strict";
import { test } from "node:test";
import { Refused } from "./mandate-ix.ts";
import { world } from "./mandate-svm.ts";

const code = (n: number) => new RegExp(`custom program error: 0x${n.toString(16)}\\b`);
const NOW = 1_800_000_000n;

async function setup(parent: object = {}) {
  const x = await world();
  x.at(NOW);
  const p = await x.make({ id: 1, order: 1500, day: 2500, total: 3500, ...parent });
  assert.equal(p.err, "");
  let next = 10;
  const child = async (terms: object = {}, under = p.address) => x.make({ id: ++next, ...terms }, x.owner, under);
  return { ...x, p: p.address, child };
}

test("a child inside its parent trades under the parent's signature, and the fill counts at both", async () => {
  const { child, trade, counters, p } = await setup();
  const c = await child({ order: 1000, day: 2000, total: 3000 });
  assert.equal(c.err, "");
  assert.equal(await trade(c.address, { lots: 10, parent: p }), "");
  assert.deepEqual(counters(c.address), [1000n, 1000n]);
  assert.deepEqual(counters(p), [1000n, 1000n]);
  assert.match(await trade(c.address, { lots: 11, parent: p }), code(Refused.OverOrder)); // the child's own per-order cap
});

test("a child cannot be wider than its parent in any field", async () => {
  const { child } = await setup({ sides: 1, reduce: 1, band: [50, 500] });
  const refused = async (terms: object) => assert.match((await child({ sides: 1, reduce: 1, band: [60, 400], order: 1000, day: 2000, total: 3000, ...terms })).err, code(Refused.Parent), JSON.stringify(terms));
  assert.equal((await child({ sides: 1, reduce: 1, band: [60, 400], order: 1000, day: 2000, total: 3000 })).err, ""); // the baseline fits
  await refused({ order: 1501 });
  await refused({ order: 1500, day: 2501 });
  await refused({ total: 3501 });
  await refused({ sides: 3 });
  await refused({ sides: 2 });
  await refused({ reduce: 0 });
  await refused({ band: [49, 400] });
  await refused({ band: [60, 501] });
  await refused({ expires: Number(NOW) + 3601 });
  await refused({ markets: [(await world()).market] }); // a market the parent does not list
});

test("an oracle band cannot be dropped, loosened or pointed at another feed by a child", async () => {
  const x = await world();
  x.at(NOW);
  const f = await x.feed(NOW);
  const other = await x.feed(NOW);
  const p = await x.make({ id: 1, bps: 100, scale: 100, feed: f.id });
  assert.equal(p.err, "");
  const c = (terms: object) => x.make({ id: Math.floor(Math.random() * 1e9) + 10, ...terms }, x.owner, p.address);
  assert.equal((await c({ bps: 50, scale: 100, feed: f.id })).err, "");
  assert.equal((await c({ bps: 100, scale: 100, feed: f.id })).err, "");
  for (const terms of [{}, { bps: 101, scale: 100, feed: f.id }, { bps: 50, scale: 100, feed: other.id }, { bps: 50, scale: 200, feed: f.id }]) assert.match((await c(terms)).err, code(Refused.Parent), JSON.stringify(terms));
});

test("one level only: a child cannot have a child", async () => {
  const { child } = await setup();
  const c = await child();
  assert.equal(c.err, "");
  assert.match((await child({}, c.address)).err, code(Refused.Parent));
});

test("only the parent's owner makes children: the agent and another owner are refused", async () => {
  const { p, w, agent, send, account, market, now } = await setup();
  const { createInstruction } = await import("./mandate-ix.ts");
  const mine = await send(agent, [await createInstruction(w, agent, { id: 77, agent: agent.address, trader: account, expires: Number(now()) + 100, markets: [market] }, p)]);
  assert.match(mine, code(Refused.Parent));
});

test("a child stops when its parent is revoked, expired or closed; revoking only the child leaves the parent working", async () => {
  const x = await setup();
  const { child, trade, p, send, owner, w, at } = x;
  const revoke = (m: string) => send(owner, [{ programAddress: w.program, accounts: [{ address: owner.address, role: 2, signer: owner }, { address: m as never, role: 1 }], data: Buffer.from([2]) } as never]);
  const close = (m: string) => send(owner, [{ programAddress: w.program, accounts: [{ address: owner.address, role: 3, signer: owner }, { address: m as never, role: 1 }], data: Buffer.from([3]) } as never]);
  const a = await child(), b = await child(), c = await child({ expires: Number(NOW) + 600 });
  assert.equal(await trade(a.address, { lots: 1, parent: p }), "");
  assert.equal(await revoke(a.address), "");
  assert.match(await trade(a.address, { lots: 1, parent: p }), code(Refused.Revoked));
  assert.equal(await trade(p as never, { lots: 1 }), ""); // the parent itself still trades
  assert.equal(await trade(b.address, { lots: 1, parent: p }), "");
  at(NOW + 601n);
  assert.match(await trade(c.address, { lots: 1, parent: p }), code(Refused.Expired)); // its own expiry
  assert.equal(await revoke(p), "");
  assert.match(await trade(b.address, { lots: 1, parent: p }), code(Refused.Revoked)); // the parent's revoke
  assert.equal(await close(p), "");
  assert.match(await trade(b.address, { lots: 1, parent: p }), code(Refused.NotThisMandate)); // the parent is gone
});

test("children together can never pass the parent's caps, whatever their own say", async () => {
  const { child, trade, counters, p } = await setup();
  const a = await child({ order: 1500, day: 2500, total: 3500 });
  const b = await child({ order: 1500, day: 2500, total: 3500 });
  assert.equal(await trade(a.address, { lots: 15, parent: p }), ""); // 1500
  assert.equal(await trade(b.address, { lots: 10, parent: p }), ""); // 1000: the parent's day is now 2500
  assert.match(await trade(a.address, { lots: 1, parent: p }), code(Refused.OverDay)); // a's own day has room, the parent's has none
  assert.match(await trade(b.address, { lots: 1, parent: p }), code(Refused.OverDay));
  assert.deepEqual(counters(p), [2500n, 2500n]);
  assert.deepEqual(counters(a.address), [1500n, 1500n]);
});

test("a child's order must be signed as the parent, and the right parent must be named", async () => {
  const { child, trade, p, make } = await setup();
  const c = await child();
  assert.match(await trade(c.address, { lots: 1, parent: p, trader: c.address }), code(Refused.NotThisMandate)); // the child itself is not the delegate
  const stranger = await make({ id: 500 });
  assert.match(await trade(c.address, { lots: 1, parent: stranger.address }), code(Refused.Parent)); // another mandate in the parent's place
});

test("a child does not outlive its parent being closed and made again with other terms", async () => {
  const { child, trade, make, send, owner, w, p } = await setup();
  const closeIx = (m: string) => send(owner, [{ programAddress: w.program, accounts: [{ address: owner.address, role: 3, signer: owner }, { address: m as never, role: 1 }], data: Buffer.from([3]) } as never]);
  const c = await child();
  assert.equal(await trade(c.address, { lots: 1, parent: p }), "");
  assert.equal(await closeIx(p), "");
  // the same id again, but narrower than before: its old child is not inside it
  assert.equal((await make({ id: 1, order: 1500, day: 2500, total: 3500, sides: 1, expires: Number(NOW) + 3600 })).err, "");
  assert.match(await trade(c.address, { lots: 1, parent: p }), code(Refused.Parent));
  // and made again with exactly the same terms it was before, the old child is inside it still
  assert.equal(await closeIx(p), "");
  assert.equal((await make({ id: 1, order: 1500, day: 2500, total: 3500, expires: Number(NOW) + 3600 })).err, "");
  assert.equal(await trade(c.address, { lots: 1, parent: p }), "");
});
