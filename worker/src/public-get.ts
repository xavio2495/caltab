// A GET of an address somebody typed, for a worker that serves others: only public machines, no
// redirects, and no more of the answer than is wanted.
import { lookup } from "node:dns";
import { request } from "node:https";
import { BlockList } from "node:net";

const PRIVATE: [string, number, "ipv4" | "ipv6"][] = [
  ["0.0.0.0", 8, "ipv4"], ["10.0.0.0", 8, "ipv4"], ["100.64.0.0", 10, "ipv4"], ["127.0.0.0", 8, "ipv4"], ["169.254.0.0", 16, "ipv4"], ["172.16.0.0", 12, "ipv4"],
  ["192.0.0.0", 24, "ipv4"], ["192.0.2.0", 24, "ipv4"], ["192.168.0.0", 16, "ipv4"], ["198.18.0.0", 15, "ipv4"], ["198.51.100.0", 24, "ipv4"], ["203.0.113.0", 24, "ipv4"], ["224.0.0.0", 3, "ipv4"],
  ["::", 128, "ipv6"], ["::1", 128, "ipv6"], ["64:ff9b::", 96, "ipv6"], ["100::", 64, "ipv6"], ["2001:db8::", 32, "ipv6"], ["2002::", 16, "ipv6"], ["fc00::", 7, "ipv6"], ["fe80::", 10, "ipv6"], ["ff00::", 8, "ipv6"],
];

/** Whether an address is one anybody on the internet could reach: not this machine or its network. */
export function isPublic(address: string) {
  const blocked = new BlockList();
  for (const [net, bits, family] of PRIVATE) blocked.addSubnet(net, bits, family);
  return !blocked.check(address, address.includes(":") ? "ipv6" : "ipv4");
}

/** Resolves as usual, but refuses a name with any address that is not public: checked as it connects. */
export function publicLookup(hostname: string, options: any, done: (error: Error | null, address?: any, family?: number) => void, resolve: any = lookup) {
  resolve(hostname, { all: true }, (error: Error | null, found: { address: string; family: number }[]) => {
    if (error) return done(error);
    if (!found.length || found.some((a) => !isPublic(a.address))) return done(new Error("that address is not a public one"));
    if (options?.all) done(null, found);
    else done(null, found[0].address, found[0].family);
  });
}

export function publicGet(url: string, limit: number, send: typeof request = request): Promise<{ status: number; text: string }> {
  return new Promise((done, failed) => {
    const req = send(url, { lookup: publicLookup as never, signal: AbortSignal.timeout(5_000) }, (res) => {
      const chunks: Buffer[] = [];
      let size = 0;
      res.on("data", (chunk: Buffer) => {
        size += chunk.length;
        if (size <= limit) return void chunks.push(chunk);
        failed(new Error("the feed is too large"));
        req.destroy();
      });
      res.on("end", () => done({ status: res.statusCode ?? 0, text: Buffer.concat(chunks).toString("utf8") }));
      res.on("error", failed);
    });
    req.on("error", failed);
    req.end();
  });
}
