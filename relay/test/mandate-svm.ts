// An in-process VM (LiteSVM, whose clock can be moved) with the mandate program and the stand-in venue.
import { LiteSVM } from "litesvm";
import {
  address, appendTransactionMessageInstructions, compileTransaction, createTransactionMessage, generateKeyPairSigner, getAddressEncoder, getProgramDerivedAddress, partiallySignTransaction,
  setTransactionMessageFeePayerSigner, setTransactionMessageLifetimeUsingBlockhash, type Address, type Instruction, type KeyPairSigner,
} from "@solana/kit";
import { createInstruction, executeInstruction, mandateAddress, type Terms } from "./mandate-ix.ts";

export const PYTH_RECEIVER = address("rec5EKMGg6MxZYaMdyBfgwp4d5rB9T1VQH5pJv5LtFJ");
const PYTH_PUSH_ORACLE = address("pythWSnswVUd12oZpeFP8e9CVaEqJg25g1Vtc2biRsT");

export async function world() {
  const vm = new LiteSVM();
  const program = (await generateKeyPairSigner()).address;
  const venue = (await generateKeyPairSigner()).address;
  vm.addProgramFromFile(program, process.env.MANDATE_SO!);
  vm.addProgramFromFile(venue, process.env.VENUE_SO!);
  const [owner, agent, authority] = await Promise.all([generateKeyPairSigner(), generateKeyPairSigner(), generateKeyPairSigner()]);
  for (const k of [owner, agent, authority]) vm.airdrop(k.address, 10_000_000_000n as never);
  const w = { program, venue };
  // "" when it worked, else the error and the program's last log lines
  const send = async (payer: KeyPairSigner, instructions: Instruction[]) => {
    vm.expireBlockhash();
    const m = setTransactionMessageLifetimeUsingBlockhash({ blockhash: vm.latestBlockhash(), lastValidBlockHeight: 1_000_000n }, setTransactionMessageFeePayerSigner(payer, createTransactionMessage({ version: 0 })));
    const result: any = vm.sendTransaction(await partiallySignTransaction([payer.keyPair], compileTransaction(appendTransactionMessageInstructions(instructions, m) as never)));
    return typeof result.err === "function" ? `${result.err()} ${result.meta().logs().slice(-3).join(" ")}` : "";
  };
  const account = (await generateKeyPairSigner()).address;
  const market = (await generateKeyPairSigner()).address;
  // the venue's market account: its authority, then a price in ticks
  const price = (ticks: number) => {
    const data = Buffer.alloc(40);
    Buffer.from(getAddressEncoder().encode(authority.address)).copy(data);
    data.writeBigUInt64LE(BigInt(ticks), 32);
    vm.setAccount({ address: market, executable: false, lamports: 10_000_000n as never, programAddress: venue, data, space: 40n } as never);
  };
  price(100);
  const at = (t: bigint) => {
    const clock = vm.getClock();
    clock.unixTimestamp = t;
    vm.setClock(clock);
  };
  const now = () => vm.getClock().unixTimestamp;
  // a Pyth sponsored price account for a fresh feed id, at the address derived from it: $1.00, stamped
  // `published`, and broken the way `o` says
  const feed = async (published: bigint, o: { level?: number; expo?: number; conf?: bigint; price?: bigint; owner?: Address; tag?: number[]; inside?: Uint8Array } = {}) => {
    const id = new Uint8Array(32).map(() => Math.floor(Math.random() * 256));
    const key = (await getProgramDerivedAddress({ programAddress: PYTH_PUSH_ORACLE, seeds: [new Uint8Array([0, 0]), id] }))[0];
    const d = Buffer.alloc(134);
    Buffer.from(o.tag ?? [34, 241, 35, 99, 157, 126, 244, 205]).copy(d);
    Buffer.from(o.inside ?? id).copy(d, 41);
    d[40] = o.level ?? 1;
    d.writeBigInt64LE(o.price ?? 100_000_000n, 73);
    d.writeBigUInt64LE(o.conf ?? 1000n, 81);
    d.writeInt32LE(o.expo ?? -8, 89);
    d.writeBigInt64LE(published, 93);
    vm.setAccount({ address: key, executable: false, lamports: 2_000_000n as never, programAddress: o.owner ?? PYTH_RECEIVER, data: d, space: 134n } as never);
    return { id, key };
  };
  const make = async (t: Partial<Terms> & { id: number }, signer = owner, parent?: Address) => {
    const err = await send(signer, [await createInstruction(w, signer, { agent: agent.address, trader: account, expires: Number(now()) + 3600, markets: [market], ...t }, parent)]);
    return { err, address: await mandateAddress(w, signer.address, t.agent ?? agent.address, t.id) };
  };
  const trade = (m: Address, o: Parameters<typeof executeInstruction>[5]) => send(agent, [executeInstruction(w, agent, m, market, account, o)]);
  const counters = (m: Address) => {
    const d = Buffer.from(vm.getAccount(m).data);
    return [d.readBigUInt64LE(137), d.readBigUInt64LE(145)];
  };
  return { vm, w, owner, agent, market, account, send, price, at, now, feed, make, trade, counters };
}
