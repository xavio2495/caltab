// One piece of work run on each POST, never two at once. As a service the process stays warm between
// calls, so a once-a-minute task does not pay for a container start every time.
import { createServer } from "node:http";

export function onCall(work: () => Promise<void>) {
  let running = false;
  return createServer(async (req, res) => {
    const end = (status: number, text: string) => res.writeHead(status, { "content-type": "text/plain" }).end(text);
    if (req.method !== "POST") return void end(405, "POST runs it");
    // answered as fine: the run in hand does this call's work, and a retry would only pile up
    if (running) return void end(200, "already running");
    running = true;
    try {
      await work();
      end(200, "done");
    } catch (e) {
      console.error((e as Error).message);
      end(500, "failed");
    } finally {
      running = false;
    }
  });
}
