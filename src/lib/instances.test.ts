import test from "node:test";
import assert from "node:assert/strict";
import { goneIds, nextName, parseInstances, MAX_INSTANCES } from "./instances.ts";

test("several AIs of one kind get numbered names", () => {
  const a = parseInstances([{ id: "a", ai: "claude", name: "Claude" }]);
  assert.equal(nextName(a, "claude"), "Claude 2");
  assert.equal(nextName([...a, { id: "b", ai: "claude", name: "Claude 2" }], "claude"), "Claude 3");
  assert.equal(nextName(a, "codex"), "Codex");
});

test("parseInstances upgrades old saves and drops junk", () => {
  const p = parseInstances(["claude", "claude", "nope", { id: "x y", ai: "claude", name: "bad id" }, { id: "w1", ai: "chatgpt", name: "  Work <b>GPT</b> " }]);
  assert.deepEqual(p.map((i) => i.name), ["Claude", "Claude 2", "Work bGPT/b"]);
  assert.equal(new Set(p.map((i) => i.id)).size, p.length);
  assert.equal(parseInstances(Array.from({ length: 20 }, (_, i) => ({ id: `i${i}`, ai: "codex", name: "" }))).length, MAX_INSTANCES);
  assert.deepEqual(parseInstances(null), []);
  assert.deepEqual(parseInstances([{ id: "u", ai: "claude", name: "C", uses: ["sales", "hacking", "sales"] }])[0].uses, ["sales"]);
});

test("guessAi reads the app name", async () => {
  const { guessAi } = await import("./instances.ts");
  assert.equal(guessAi("Claude Code"), "claude-code");
  assert.equal(guessAi("claude.ai"), "claude");
  assert.equal(guessAi("x", "https://chatgpt.com"), "chatgpt");
  assert.equal(guessAi("Some tool"), undefined);
});

test("a full report removes only what this AI no longer has", () => {
  const had = [
    { plugin_id: "1", slug: "stripe", instance_id: "a" },
    { plugin_id: "2", slug: "wix", instance_id: "a" },
    { plugin_id: "3", slug: "notion", instance_id: "b" },
  ];
  assert.deepEqual(goneIds(had, new Set(["stripe"]), "a"), ["2"]); // partial list: wix dropped, other AI's notion kept
  assert.deepEqual(goneIds(had, new Set(), "a"), []); // nothing matched: keep everything
  assert.deepEqual(goneIds(had, new Set(["stripe"]), "c"), []); // another instance touches nothing
});

test("consent: the return address, not the name, decides which AI an app is", async () => {
  const { returnTo, cleanClient } = await import("./instances.ts");
  assert.equal(returnTo("http://localhost:48172/callback", "claude-code").fits, true);
  assert.equal(returnTo("http://localhost:48172/callback", "claude-code").local, true);
  assert.equal(returnTo("https://evil.example/cb", "claude").fits, false);
  assert.equal(returnTo("https://claude.ai/api/mcp/auth_callback", "claude").fits, true);
  assert.equal(returnTo("https://claude.ai/other/redirect", "claude").fits, false);
  assert.equal(returnTo("https://chatgpt.com/connector_platform_oauth_redirect", "chatgpt").fits, true);
  assert.deepEqual(returnTo("http://evil.example/cb", "claude-code"), { fits: false, local: false, where: "evil.example" });
  assert.equal(returnTo("https://localhost/cb", "claude-code").fits, false);
  assert.equal(returnTo("cursor://anysphere.cursor-retrieval/cb", "grok-build").fits, true);
  assert.equal(returnTo("javascript:alert(1)", "claude").fits, false);
  assert.equal(returnTo("http://localhost:1/cb").fits, false);
  assert.equal(cleanClient("Claude Code (sparkle)"), "Claude Code");
  assert.equal(cleanClient("  "), "An app");
  assert.equal(cleanClient('Evil "Claude"'), "Evil Claude");
});
