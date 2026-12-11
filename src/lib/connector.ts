import { AIS, aiById } from "./ais.ts";
import { ASK_FIRST, installFor, claudeCodeCmd, type Install } from "./install.ts";
import { SITE_URL } from "./site.ts";
import type { AiId, Plugin } from "./types.ts";

export const MCP_URL = `${SITE_URL}/mcp`;
const TERMINAL: AiId[] = ["claude-code", "codex", "gemini-cli"];

// Sparkle, PlugBarn's own connector, described like a catalog listing so each AI gets the same install method as any remote MCP.
const PLUGBARN = { slug: "sparkle", name: "Sparkle", maker: "PlugBarn", type: "connector", ais: AIS.map((a) => a.id), remote: { url: MCP_URL, transport: "http" }, price: 0 } as unknown as Plugin;

/** How to add Sparkle (PlugBarn's connector) to one AI. */
export function connectFor(ai: AiId): Install {
  const ins = installFor(PLUGBARN, ai);
  if (TERMINAL.includes(ai)) {
    // Agents in a terminal run commands themselves, so hand them a chat message instead of a raw command.
    const name = aiById(ai)!.short;
    // the Claude Code card already carries a chat message; this one asks about PlugBarn sign-in, so start from the bare command
    const cmd = ai === "claude-code" ? claudeCodeCmd(PLUGBARN) : ins.copyText!;
    const msg = `Add Sparkle, the PlugBarn MCP connector, for me. ${ASK_FIRST(`Sparkle by PlugBarn, ${MCP_URL}`)} On yes, run \`${cmd}\`. Then tell me how to sign in to PlugBarn.`;
    return {
      ...ins,
      copyText: msg,
      button: "Copy message",
      note: `Paste it into your ${name} chat; it runs the command after you OK it.`,
      code: msg,
      codeLabel: `Message for ${name}`,
      steps: [`Paste the copied message into your **${name}** chat and allow the command.`, "Sign in to PlugBarn when asked and press **Allow**.", `Or run it yourself in a terminal: \`${cmd}\``],
    };
  }
  if (ai !== "claude") return ins;
  // shortcut: link format from Claude's docs for unlisted connectors (not checked signed in yet); falls back to the steps below.
  return {
    ...ins,
    method: "deeplink",
    href: `https://claude.ai/customize/connectors?modal=add-custom-connector&connectorName=Sparkle&connectorUrl=${encodeURIComponent(MCP_URL)}`,
    copyText: undefined,
    note: "Opens Claude with Sparkle filled in. Press Add, then Allow on the PlugBarn page.",
    steps: ["Press **Add** in the Claude window that opened.", "Press **Connect**, then **Allow** on the PlugBarn page.", "If the window didn't open: **Customize → Connectors → Add custom connector**, paste the address."],
  };
}
