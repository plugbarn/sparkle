import test from "node:test";
import assert from "node:assert/strict";
import { parseSet, setAis, setInstall, SET_MAX, mergeSets, queueText, QUEUE_AIS } from "./set.ts";
import type { Plugin } from "./types.ts";

const base = { maker: "M", tagline: "", description: "", niches: ["business"], tasks: [], official: true, useCases: [], faq: [], homepage: "https://x.dev", price: 0, checkedAt: "2026-12-01", createdAt: "2026-12-01" };
const remote = { ...base, slug: "stripe", name: "Stripe", type: "connector", ais: ["claude", "claude-code", "vscode"], remote: { url: "https://mcp.stripe.com", transport: "http" } } as unknown as Plugin;
const local = { ...base, slug: "eleven", name: "ElevenLabs", type: "connector", ais: ["claude-code", "vscode"], local: { command: "uvx", args: ["elevenlabs-mcp"], env: { ELEVENLABS_API_KEY: "" } }, guard: { registry: "pypi", pkg: "elevenlabs-mcp", status: "ok", version: "0.12.2", at: "" } } as unknown as Plugin;
const skill = { ...base, slug: "brief", name: "Brief", type: "skill", ais: ["claude", "claude-code"], content: "x" } as unknown as Plugin;

test("parseSet keeps valid unique slugs and caps the size", () => {
  assert.deepEqual(parseSet("a,b,a,../x,B, c "), ["a", "b", "c"]);
  assert.equal(parseSet(Array.from({ length: 30 }, (_, i) => `p${i}`).join(",")).length, SET_MAX);
  assert.deepEqual(parseSet(undefined), []);
});

test("Claude Code gets one chat message with a line per server, pinned", () => {
  const s = setInstall([remote, local, skill], "claude-code");
  assert.equal(s.code.split("\n").filter((l) => l.startsWith("claude mcp add")).length, 2);
  assert.match(s.code, /^Add these MCP servers to Claude Code for me\./);
  assert.match(s.code, /"Install it\?" and wait for my yes\. On yes, run each command:/);
  assert.match(s.code, /ask me for that key first/);
  assert.match(s.code, /claude mcp add --scope user --transport http stripe https:\/\/mcp\.stripe\.com/);
  assert.match(s.code, /elevenlabs-mcp==0\.12\.2/);
  assert.deepEqual(s.manual.map((p) => p.slug), ["brief"]);
});

test("config AIs merge into one file; unsupported plugins are listed", () => {
  const s = setInstall([remote, local, skill], "vscode");
  const cfg = JSON.parse(s.code);
  assert.deepEqual(Object.keys(cfg.servers), ["stripe", "eleven"]);
  assert.deepEqual(s.unsupported.map((p) => p.slug), ["brief"]);
});

test("web AIs list connector addresses only", () => {
  const s = setInstall([remote, skill], "claude");
  assert.equal(s.code, "Stripe: https://mcp.stripe.com");
  assert.equal(s.manual.length, 1);
});

test("setAis puts AIs most servers support first", () => {
  assert.deepEqual(setAis([remote, local]).slice(0, 2).sort(), ["claude-code", "vscode"]);
});

test("mergeSets keeps the account's order, adds the device's new ones, caps the size", () => {
  assert.deepEqual(mergeSets(["a", "b"], ["b", "c"]), ["a", "b", "c"]);
  assert.deepEqual(mergeSets([], ["x"]), ["x"]);
  assert.equal(mergeSets(Array.from({ length: 15 }, (_, i) => `a${i}`), Array.from({ length: 15 }, (_, i) => `d${i}`)).length, SET_MAX);
});

test("queueText tells the AI what waits, what to skip and the next move", () => {
  assert.match(queueText([], "claude-code", "L"), /empty/);
  const cc = queueText([remote, local, skill], "claude-code", "L");
  assert.match(cc, /as Claude Code \(ai: claude-code\)/);
  assert.match(cc, /1\. Stripe \(slug: stripe\)/);
  assert.match(cc, /You wanted Stripe from PlugBarn\. Shall I install it now\?/);
  assert.match(cc, /ai=claude-code/);
  assert.match(cc, /run the install command yourself after the user approves/);
  assert.match(cc, /call report_installed only if they say yes/);
  const web = queueText([remote, local], "claude", "L");
  assert.match(web, /don't work in Claude, so skip them: ElevenLabs/);
  assert.match(web, /Claude can't add connectors by itself/);
  assert.doesNotMatch(web, /run the install command yourself/);
  assert.match(queueText([remote], undefined, "L"), /get_install/);
  assert.deepEqual(QUEUE_AIS, ["claude-code", "codex", "gemini-cli"]);
});
