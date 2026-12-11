import test from "node:test";
import assert from "node:assert/strict";
import { connectFor, MCP_URL } from "./connector.ts";
import { AIS } from "./ais.ts";

test("every AI gets a way to add Sparkle", () => {
  for (const a of AIS) {
    const ins = connectFor(a.id);
    assert.ok(ins.href || ins.copyText, a.id);
    assert.ok(ins.code.includes(MCP_URL) || ins.copyText?.includes(MCP_URL), a.id);
  }
  assert.match(connectFor("claude").href!, /^https:\/\/claude\.ai\/customize\/connectors\?modal=add-custom-connector&connectorName=Sparkle&connectorUrl=https%3A%2F%2F/);
  assert.equal(connectFor("claude-code").copyText, `Add Sparkle, the PlugBarn MCP connector, for me. Before you run anything, tell me in one line what you will install and from where (Sparkle by PlugBarn, ${MCP_URL}), then ask "Install it?" and wait for my yes. On yes, run \`claude mcp add --scope user --transport http sparkle ${MCP_URL}\`. Then tell me how to sign in to PlugBarn.`);
  assert.match(connectFor("codex").copyText!, /run `codex mcp add sparkle --url https:/);
});

test("sameOrigin: only the exact site origin; localhost only in dev", async () => {
  const { sameOrigin, SITE_URL } = await import("./site.ts");
  assert.ok(sameOrigin(null, false));
  assert.ok(sameOrigin(SITE_URL, false));
  assert.ok(!sameOrigin("http://localhost:3210", false));
  assert.ok(!sameOrigin("http://localhost.evil.example", true));
  assert.ok(!sameOrigin("http://localhost:3210.evil.example", true));
  assert.ok(!sameOrigin(SITE_URL + ".evil.example", false));
  assert.ok(sameOrigin("http://localhost:3210", true));
});
