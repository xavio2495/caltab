// The per-day cap resets at the UTC day boundary and not a second before. A local validator's clock
// cannot be moved, so this runs in LiteSVM, which can.
import assert from "node:assert/strict";
import { test } from "node:test";
import { LiteSVM } from "litesvm";
import {
  address, appendTransactionMessageInstructions, compileTransaction, createTransactionMessage, generateKeyPairSigner, partiallySignTransaction,
  setTransactionMessageFeePayerSigner, setTransactionMessageLifetimeUsingBlockhash, type Address, type Instruction,
} from "@solana/kit";
import { createInstruction, executeInstruction, mandateAddress, Refused } from "./mandate-ix.ts";

const DAY = 86_400n;

async function world() {
  const vm = new LiteSVM();
  const program = (await generateKeyPairSigner()).address;
  const venue = (await generateKeyPairSigner()).address;
  vm.addProgramFromFile(program, process.env.MANDATE_SO!);
  vm.addProgramFromFile(venue, process.env.VENUE_SO!);
  const [owner, agent, authority] = await Promise.all([generateKeyPairSigner(), generateKeyPairSigner(), generateKeyPairSigner()]);
  for (const k of [owner, agent, authority]) vm.airdrop(k.address, 10_000_000_000n as never);
  const send = async (payer: typeof owner, instructions: Instruction[]) => {
    vm.expireBlockhash();
    const m = setTransactionMessageLifetimeUsingBlockhash({ blockhash: vm.latestBlockhash(), lastValidBlockHeight: 1_000_000n }, setTransactionMessageFeePayerSigner(payer, createTransactionMessage({ version: 0 })));
    const tx = await partiallySignTransaction([payer.keyPair], compileTransaction(appendTransactionMessageInstructions(instructions, m) as never));
    const result: any = vm.sendTransaction(tx);
    return typeof result.err === "function" ? `${result.err()} ${result.meta().logs().slice(-2).join(" ")}` : "";
  };
  // the venue's market account: its authority, then a price of 100 ticks
  const account = (await generateKeyPairSigner()).address;
  const market = (await generateKeyPairSigner()).address;
  const data = Buffer.alloc(40);
  Buffer.from((await import("@solana/kit")).getAddressEncoder().encode(authority.address)).copy(data);
  data.writeBigUInt64LE(100n, 32);
  vm.setAccount({ address: market, executable: false, lamports: 10_000_000n as never, programAddress: venue, data, space: 40n } as never);
  const at = (t: bigint) => {
    const clock = vm.getClock();
    clock.unixTimestamp = t;
    vm.setClock(clock);
  };
  return { vm, program, venue, owner, agent, market, account, send, at };
}

test("the day's cap resets exactly at the day boundary, not a second before", async () => {
  const { vm, program, venue, owner, agent, market, account, send, at } = await world();
  const w = { program, venue };
  const start = 1_800_000_000n - (1_800_000_000n % DAY) + 10n * 3600n; // ten in the morning, UTC
  at(start);
  assert.equal(await send(owner, [await createInstruction(w, owner, { id: 1, agent: agent.address, trader: account, order: 1500, day: 2500, total: 100_000, expires: Number(start + 10n * DAY), markets: [market] })]), "");
  const m = await mandateAddress(w, owner.address, agent.address, 1);
  const trade = (lots: number) => send(agent, [executeInstruction(w, agent, m, market, account, { lots })]);
  const counters = () => {
    const d = Buffer.from(vm.getAccount(m).data);
    return [d.readBigUInt64LE(137), d.readBigUInt64LE(145)];
  };
  assert.equal(await trade(10), ""); // 1000
  assert.equal(await trade(14), ""); // 2400
  assert.match(await trade(2), new RegExp(`custom program error: 0x${Refused.OverDay.toString(16)}`)); // 2600 > 2500
  const midnight = start - (start % DAY) + DAY;
  at(midnight - 1n);
  assert.match(await trade(2), new RegExp(`custom program error: 0x${Refused.OverDay.toString(16)}`)); // one second before: still the same day
  assert.deepEqual(counters(), [2400n, 2400n]);
  at(midnight);
  assert.equal(await trade(10), ""); // at the boundary the day's count starts again
  assert.deepEqual(counters(), [1000n, 3400n]); // the total keeps counting
  assert.equal(await trade(15), ""); // 2500, exactly the cap
  assert.match(await trade(1), new RegExp(`custom program error: 0x${Refused.OverDay.toString(16)}`));
});
