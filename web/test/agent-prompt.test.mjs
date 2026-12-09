// The text sent to assistants is the README's "For AI agents" block, word for word, and nothing private.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const source = readFileSync(new URL("../lib/agent-prompt.ts", import.meta.url), "utf8");
const readme = readFileSync(new URL("../../README.md", import.meta.url), "utf8");

test("the prompt is the README's agent block", () => {
  const mine = source.match(/AGENT_PROMPT = `([^`]*)`/)[1];
  const theirs = readme.match(/### For AI agents[\s\S]*?```text\n([\s\S]*?)\n```/)[1];
  assert.equal(mine, theirs);
});

test("it names the public connector and no private address", () => {
  const mine = source.match(/AGENT_PROMPT = `([^`]*)`/)[1];
  assert.match(mine, /https:\/\/caltab-mcp-[a-z0-9-]+\.a\.run\.app\/mcp/);
  assert.doesNotMatch(mine, /\/v1\/ics|quick\?t=|ct_[A-Za-z0-9_-]{10}|run\.app\/v1/);
});
