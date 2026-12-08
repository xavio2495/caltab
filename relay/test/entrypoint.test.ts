import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { chmodSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";

const root = new URL("..", import.meta.url).pathname;

// Runs the image's start command until the relay answers, with a stand-in litestream that records its calls.
async function start(env: Record<string, string>, port: number, restoreExit = 0) {
  const dir = mkdtempSync(join(tmpdir(), "entry-"));
  const calls = join(dir, "calls");
  writeFileSync(join(dir, "litestream"), `#!/bin/sh
printf '%s\\n' "$*" >> ${calls}
[ "$1" = restore ] && exit ${restoreExit}
exec $3
`);
  chmodSync(join(dir, "litestream"), 0o755);
  const child = spawn("sh", ["entrypoint.sh"], {
    cwd: root,
    env: { PATH: `${dir}:${process.env.PATH}`, PORT: String(port), DATA_DIR: join(dir, "data"), RELAY_TOKEN: "t".repeat(32), LINK_SECRET: "s".repeat(32), ...env },
    stdio: "ignore",
  });
  const exited = new Promise<number | null>((r) => child.on("exit", r));
  let health = false;
  for (let i = 0; i < 100 && child.exitCode === null && !health; i++) {
    await sleep(100);
    health = await fetch(`http://127.0.0.1:${port}/health`).then((r) => r.ok, () => false);
  }
  child.kill();
  await exited;
  const log = () => {
    try {
      return readFileSync(calls, "utf8").trim().split("\n");
    } catch {
      return [];
    }
  };
  return { health, calls: log(), db: join(dir, "data", "rows.db") };
}

test("without a bucket the relay starts and litestream is never called", async () => {
  const got = await start({}, 18791);
  assert.equal(got.health, true);
  assert.deepEqual(got.calls, []);
});

test("with a bucket it restores before starting, then replicates around the relay", async () => {
  const got = await start({ LITESTREAM_BUCKET: "some-bucket" }, 18792);
  assert.equal(got.health, true);
  assert.deepEqual(got.calls, [
    `restore -if-db-not-exists -if-replica-exists -o ${got.db} gcs://some-bucket/rows`,
    `replicate -exec node --dns-result-order=ipv4first src/server.ts ${got.db} gcs://some-bucket/rows`,
  ]);
});

test("a failed restore stops the start", async () => {
  const got = await start({ LITESTREAM_BUCKET: "some-bucket" }, 18793, 1);
  assert.equal(got.health, false);
  assert.equal(got.calls.length, 1);
});
