import type { AiId, Plugin } from "./types.ts";
import { installFor, serverConfig, claudeCodeCmd, CC_CHAT_STEPS, ASK_FIRST } from "./install.ts";
import { aiById } from "./ais.ts";

/** One install for many plugins in one AI. MCP servers merge into one command block or one config file;
 *  skills and prompts can't be merged, so they come back as `manual` (do each on its own page). */
export type SetInstall = { code: string; codeLabel: string; steps: string[]; manual: Plugin[]; unsupported: Plugin[] };

export const SET_MAX = 20;

/** AIs that get the Connect button: the connector goes on the PlugBarn list and the AI installs it itself.
 *  Claude and ChatGPT can't add connectors themselves (and Claude Free has one custom slot), so they keep their own button;
 *  Grok Build and VS Code keep their one-click install link (Zorian, 2026-12-10). */
export const QUEUE_AIS: AiId[] = ["claude-code", "codex", "gemini-cli"];
/** These run the install command themselves after the user approves it; the others tell the user the one step. */
export const RUNS_COMMANDS: AiId[] = ["claude-code", "codex", "gemini-cli"];

/** After sign-in: the account's list first, then what this device added while signed out. */
export const mergeSets = (account: string[], device: string[]) => [...new Set([...account, ...device])].slice(0, SET_MAX);

/** What my_set tells the AI: what waits, what works here, and the next move. `ai` is the AI the caller connected as. */
export function queueText(plugins: Plugin[], ai: AiId | undefined, link: string): string {
  if (!plugins.length) return "The user's PlugBarn list is empty. Nothing waits to be installed.";
  const label = ai && aiById(ai)!.label;
  const ok = ai ? plugins.filter((p) => p.ais.includes(ai)) : plugins;
  const no = ai ? plugins.filter((p) => !p.ais.includes(ai)) : [];
  const out = [
    label ? `You are connected to PlugBarn as ${label} (ai: ${ai}).` : "",
    "Waiting in the user's PlugBarn list (they pressed Connect on plugbarn.com):",
    ...ok.map((p, i) => `${i + 1}. ${p.name} (slug: ${p.slug}) by ${p.maker}`),
    no.length ? `These don't work in ${label}, so skip them: ${no.map((p) => p.name).join(", ")}.` : "",
  ];
  if (ok.length && ai)
    out.push(
      `Ask the user once, in one line, e.g. "You wanted ${ok[0].name} from PlugBarn. Shall I install it now?" On yes, call get_install with its slug and ai=${ai} and follow it.` +
        (RUNS_COMMANDS.includes(ai)
          ? " You can run the install command yourself after the user approves it."
          : ` ${label} can't add connectors by itself, so tell the user the one step they do.`) +
        " After installing, you can offer to update their PlugBarn account; call report_installed only if they say yes, with the connectors that are connected and working right now (none that need sign-in, failed to connect or are turned off). What you installed leaves the PlugBarn list. If they say no or later, don't ask again in this chat." +
        " Skip any you already have (their tools are available to you). If one is added but waits for sign-in, tell the user to sign in (in Claude Code: /mcp) instead of installing it again. The user can remove items at plugbarn.com/account.",
    );
  else if (ok.length) out.push("Call get_install with a slug and the user's AI to get the steps.");
  out.push(`One install for all of them: ${link}`);
  return out.filter(Boolean).join("\n");
}

/** Slugs from ?p=a,b,c: known format only, no repeats, at most SET_MAX. */
export const parseSet = (raw: unknown) =>
  [...new Set(String(raw ?? "").split(",").map((s) => s.trim()).filter((s) => /^[a-z0-9-]{1,80}$/.test(s)))].slice(0, SET_MAX);

/** The AIs every MCP in the set supports first, then the ones most of them support. */
export function setAis(plugins: Plugin[]): AiId[] {
  const mcps = plugins.filter((p) => p.type !== "skill" && p.type !== "prompt");
  const count = new Map<AiId, number>();
  for (const p of mcps.length ? mcps : plugins) for (const a of p.ais) count.set(a, (count.get(a) ?? 0) + 1);
  return [...count.keys()].sort((a, b) => count.get(b)! - count.get(a)!);
}

export function setInstall(plugins: Plugin[], ai: AiId): SetInstall {
  const unsupported = plugins.filter((p) => !p.ais.includes(ai));
  const usable = plugins.filter((p) => p.ais.includes(ai));
  const manual = usable.filter((p) => p.type === "skill" || p.type === "prompt");
  const mcps = usable.filter((p) => p.type !== "skill" && p.type !== "prompt");
  const out = (code: string, codeLabel: string, steps: string[]) => ({ code, codeLabel, steps, manual, unsupported });
  if (!mcps.length) return out("", "", []);

  switch (ai) {
    case "claude-code": {
      const cmds = mcps.map(claudeCodeCmd).join("\n");
      const keys = mcps.some((p) => p.local?.env) ? "If a command has a YOUR_ placeholder, ask me for that key first and don't repeat it back to me. " : "";
      return out(`Add these MCP servers to Claude Code for me. ${ASK_FIRST(mcps.map((p) => `${p.name} by ${p.maker}`).join("; ") + ", with the commands below")} On yes, run each command:\n${cmds}\n${keys}When you're done, tell me to start a new Claude Code chat and type /mcp to sign in where it asks.`, "Message for Claude Code", [
        ...CC_CHAT_STEPS,
        "Start a new Claude Code chat and type **/mcp** to check they are connected. Sign in where it asks.",
        "Prefer the terminal? Paste only the `claude mcp add` lines into it.",
      ]);
    }
    case "gemini-cli":
    case "codex": {
      const tool = ai === "gemini-cli" ? "gemini" : "codex";
      return out(mcps.map((p) => installFor(p, ai).copyText!).join("\n"), "Terminal commands", [
        "Open a terminal in your project folder.",
        "Paste all the lines at once and press **Enter**. Each line adds one server.",
        `Start \`${tool}\` and type **/mcp** to check they are connected. Sign in where it asks.`,
      ]);
    }
    case "grok-build":
      return out(JSON.stringify({ mcpServers: Object.fromEntries(mcps.map((p) => [p.slug, serverConfig(p)])) }, null, 2), "Paste into .cursor/mcp.json", [
        "Open (or create) **.cursor/mcp.json** in your project. If it already has servers, add these inside its mcpServers.",
        "Paste the JSON and save.",
        "In Grok Build open **Settings → MCP**, turn the servers on and fill in any keys they ask for.",
      ]);
    case "vscode":
      return out(JSON.stringify({ servers: Object.fromEntries(mcps.map((p) => [p.slug, serverConfig(p, true)])) }, null, 2), "Paste into .vscode/mcp.json", [
        "Open (or create) **.vscode/mcp.json** in your project. If it already has servers, add these inside its servers.",
        "Paste the JSON and save.",
        "In Copilot Chat switch to **Agent** mode and press **Start** on each server.",
      ]);
    case "claude":
    case "chatgpt": {
      // web apps take connectors one by one; no file or command can add several
      const where = ai === "claude" ? "**Customize → Connectors → Add custom connector**" : "**Settings → Apps** (Developer mode on) → **Create**";
      return out(mcps.filter((p) => p.remote).map((p) => `${p.name}: ${p.remote!.url}`).join("\n"), "Connector addresses", [
        `For each line: open ${where}, give it the name and paste the address.`,
        "Sign in to each service when asked.",
      ]);
    }
  }
}
