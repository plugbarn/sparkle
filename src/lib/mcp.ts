import "server-only";
import { AIS, aiById } from "./ais";
import { db, hasDb } from "./db";
import { filterPlugins, kindOf, searchLoose, showStars, type Kind } from "./filter";
import { askWhat, installFor, howTo } from "./install";
import { goneIds, parseInstances } from "./instances";
import { SET_MAX, queueText } from "./set";
import { SITE_URL } from "./site";
import { getPlugin, getPlugins, getStats } from "./store";
import type { AiId, Plugin, Stats } from "./types";

/** Who is calling: the PlugBarn user and the AI app (OAuth client) they allowed. */
export type Caller = { userId: string; clientId?: string };
type Args = Record<string, unknown>;
type Result = { content: { type: "text"; text: string }[]; isError?: boolean };

const AI_IDS = AIS.map((a) => a.id);
const text = (t: string, isError = false): Result => ({ content: [{ type: "text", text: t }], ...(isError ? { isError } : {}) });
const page = (p: Plugin) => `${SITE_URL}/plugins/${p.slug}`;
const plain = (s: string) => s.replace(/\*\*/g, "");
const slugOk = (s: unknown): s is string => typeof s === "string" && /^[a-z0-9-]{1,80}$/.test(s);
const aiOk = (s: unknown): s is AiId => AI_IDS.includes(s as AiId);
const num = (n: number) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${(n / 1e3).toFixed(1)}k` : String(n));
/** Real public numbers only: GitHub stars and weekly downloads. */
export function facts(p: Plugin): string {
  const out: string[] = [];
  if (showStars(p)) out.push(`GitHub stars: ${num(p.metrics!.stars!)}`);
  if (p.metrics?.downloads !== undefined) out.push(`Downloads: ${num(p.metrics.downloads)}/week on ${p.metrics.downloadsFrom}`);
  return out.join(". ");
}

export const INSTRUCTIONS =
  "You are Sparkle, the connector of PlugBarn. PlugBarn is a catalog of MCP connectors, skills and prompts for ChatGPT, Claude, Claude Code, Grok Build (Cursor), VS Code, Gemini CLI and Codex. " +
  "The user may have a PlugBarn list: connectors they pressed Connect on at plugbarn.com. When the user asks about their PlugBarn list or asks to install it, call my_set. " +
  "Use search_plugins when the user wants a tool for a job, get_install for exact install steps in their AI, and add_to_set or remove_from_set when the user asks to change the list. " +
  "Before you install or run anything, tell the user what and from where, and wait for their yes; if you can't add connectors yourself, tell the user the one step they do. " +
  "Call report_installed only when the user asks to update their PlugBarn account, and send only the connectors they agree to share.";
// directories (Claude, ChatGPT) want every hint on every tool; Sparkle only touches PlugBarn's own data, so never open-world
const READ = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };

export const TOOLS = [
  {
    name: "search_plugins",
    title: "Search PlugBarn",
    description: "Find connectors, skills and prompts for a job, e.g. 'send invoices' or 'postgres'. Each result has its GitHub stars and weekly downloads when known. Optionally only ones that work in one AI.",
    inputSchema: {
      type: "object",
      properties: {
        query: { type: "string", description: "What the user wants to do or the tool name" },
        ai: { type: "string", enum: AI_IDS, description: "Only plugins that work in this AI" },
        kind: { type: "string", enum: ["mcp", "skill", "prompt"] },
        limit: { type: "integer", minimum: 1, maximum: 20, default: 10 },
      },
      required: ["query"],
    },
    annotations: READ,
  },
  {
    name: "get_install",
    title: "Install steps",
    description: "Exact steps (and the command or config) to install one plugin in one AI. Versions of local servers are pinned by PlugBarn Guard.",
    inputSchema: { type: "object", properties: { slug: { type: "string" }, ai: { type: "string", enum: AI_IDS } }, required: ["slug", "ai"] },
    annotations: READ,
  },
  {
    name: "my_ais",
    title: "My AIs",
    description: "The AIs the user added on PlugBarn and the AI apps connected to their account.",
    inputSchema: { type: "object", properties: {} },
    annotations: READ,
  },
  {
    name: "my_plugins",
    title: "My plugins",
    description: "Plugins the user installed through PlugBarn or that an AI reported, grouped by AI.",
    inputSchema: { type: "object", properties: {} },
    annotations: READ,
  },
  {
    name: "my_set",
    title: "My PlugBarn list",
    description: "The user's PlugBarn list: connectors they pressed Connect on at plugbarn.com and want installed. Call it when the user asks about their PlugBarn list or asks to install it. Says which ones work in this AI and what to do next.",
    inputSchema: { type: "object", properties: {} },
    annotations: READ,
  },
  {
    name: "add_to_set",
    title: "Add to my list",
    description: "Add a plugin to the user's PlugBarn list (the same list the Connect button on plugbarn.com fills).",
    inputSchema: { type: "object", properties: { slug: { type: "string" } }, required: ["slug"] },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  },
  {
    name: "remove_from_set",
    title: "Remove from my list",
    description: "Remove a plugin from the user's PlugBarn list.",
    inputSchema: { type: "object", properties: { slug: { type: "string" } }, required: ["slug"] },
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false },
  },
  {
    name: "report_installed",
    title: "Report what I have installed",
    description:
      "Use only when the user asks to update their PlugBarn account. Saves the MCP servers/connectors this AI has connected and working right now (names, package names or URLs) that the user agreed to share. Leave out servers that need sign-in, failed to connect or are turned off: the user would see them as installed. Send the full list: it replaces the list PlugBarn has for this AI, the user's account marks them Already have, and they leave the user's PlugBarn list. Only report what you actually have.",
    inputSchema: { type: "object", properties: { servers: { type: "array", items: { type: "string" }, maxItems: 100 } }, required: ["servers"] },
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false }, // replaces the AI's reported list
  },
] as const;

async function prefsOf(userId: string) {
  const { data } = await db().from("user_prefs").select("instances, set_slugs").eq("user_id", userId).maybeSingle();
  return { instances: parseInstances(data?.instances), set: (data?.set_slugs ?? []) as string[] };
}
async function connectionOf(c: Caller) {
  if (!c.clientId) return null;
  const { data } = await db().from("user_connections").select("id, ai, instance_id, client_name").eq("user_id", c.userId).eq("client_id", c.clientId).maybeSingle();
  return data;
}

/** Plugins a reported name/package/URL most likely means. */
export function matchReported(list: Plugin[], raw: string): Plugin | undefined {
  const s = raw.trim().toLowerCase();
  if (!s) return;
  return (
    list.find((p) => p.slug === s || p.name.toLowerCase() === s) ??
    list.find((p) => !!p.remote && s.includes(p.remote.url.toLowerCase().replace(/\/$/, ""))) ??
    list.find((p) => !!p.guard?.pkg && (s === p.guard.pkg.toLowerCase() || s.includes(` ${p.guard.pkg.toLowerCase()}`) || s.startsWith(`${p.guard.pkg.toLowerCase()}@`)))
  );
}

export async function callTool(name: string, args: Args, c: Caller): Promise<Result> {
  switch (name) {
    case "search_plugins": {
      const q = String(args.query ?? "").slice(0, 200);
      const ai = aiOk(args.ai) ? args.ai : undefined;
      const kind = ["mcp", "skill", "prompt"].includes(String(args.kind)) ? (args.kind as Kind) : undefined;
      const limit = Math.min(20, Math.max(1, Number(args.limit) || 10));
      const all = await getPlugins();
      const pool = filterPlugins(all, { ai, kind });
      // AIs write whole sentences: score every word, popular plugins first among close matches
      const stats = await getStats();
      const top = searchLoose(pool, q, stats).slice(0, limit);
      if (!top.length) return text(`Nothing on PlugBarn matches "${q}". Try other words.`);
      return text(
        top.map((p, i) => `${i + 1}. ${p.name} (slug: ${p.slug}) by ${p.maker}${p.official ? ", official" : ""}: ${p.tagline}\n   Kind: ${kindOf(p)}. Works with: ${p.ais.map((a) => aiById(a)!.short).join(", ")}.${facts(p) ? `\n   ${facts(p)}.` : ""} ${page(p)}`).join("\n"),
      );
    }
    case "get_install": {
      if (!slugOk(args.slug) || !aiOk(args.ai)) return text("Give a plugin slug from search_plugins and one of: " + AI_IDS.join(", "), true);
      const p = await getPlugin(args.slug);
      if (!p) return text(`No plugin "${args.slug}" on PlugBarn.`, true);
      if (!p.ais.includes(args.ai)) return text(`${p.name} doesn't work in ${aiById(args.ai)!.short}. It works with: ${p.ais.map((a) => aiById(a)!.short).join(", ")}.`, true);
      const ins = installFor(p, args.ai);
      const parts = [
        howTo(p, args.ai),
        facts(p) && facts(p) + ".",
        ins.requirement ? `Requirement: ${ins.requirement}` : "",
        // Zorian, 2026-12-11: the AI always asks before it installs anything
        `For the AI: before you install or run anything, tell the user in one line what you will install and from where (${askWhat(p)}), ask "Install it?", and do nothing until they say yes.`,
        // the AI does the connecting: Claude Code can run the command itself instead of sending the user to a terminal
        args.ai === "claude-code" && ins.codeLabel === "Message for Claude Code"
          ? "For the AI: if you are Claude Code, you can do this for the user instead of sending them to a terminal. Run the command in the message below only after they say yes; ask them for any YOUR_ values first. The steps after it are for a person doing it by hand."
          : "",
        ins.code ? `${ins.codeLabel}:\n${ins.code}` : "",
        ins.href && ins.method !== "copy" ? `Link: ${ins.href.startsWith("/") ? SITE_URL + ins.href : ins.href}` : "",
        "Steps:\n" + ins.steps.map((s, i) => `${i + 1}. ${plain(s)}`).join("\n"),
        p.guard?.status === "ok" && p.guard.version ? `PlugBarn Guard pinned version ${p.guard.version}${p.guard.scripts ? ". Note: this package runs its own setup script when installed; check the repo first." : "."}` : "",
        `Page: ${SITE_URL}/install/${p.slug}/${args.ai}`,
      ];
      return text(parts.filter(Boolean).join("\n\n"));
    }
    case "my_ais": {
      if (!hasDb()) return text("Accounts are off.");
      const [{ instances }, conns] = await Promise.all([prefsOf(c.userId), db().from("user_connections").select("client_name, ai, instance_id, connected_at, client_id").eq("user_id", c.userId).then((r) => r.data ?? [])]);
      const lines = instances.map((i) => {
        const con = conns.filter((x) => x.instance_id === i.id);
        return `- ${i.name} (${aiById(i.ai)!.short})${con.length ? `, connected through ${con.map((x) => x.client_name ?? "an app").join(", ")}` : ", not connected"}`;
      });
      return text(lines.length ? lines.join("\n") : "No AIs added yet. The user can add them under their avatar on plugbarn.com.");
    }
    case "my_plugins": {
      if (!hasDb()) return text("Accounts are off.");
      const [{ instances }, { data }] = await Promise.all([prefsOf(c.userId), db().from("user_installs").select("ai, instance_id, source, plugins(slug, name)").eq("user_id", c.userId).order("at", { ascending: false })]);
      const rows = (data ?? []) as unknown as { ai: string; instance_id: string | null; source: string; plugins: { slug: string; name: string } | null }[];
      if (!rows.length) return text("No plugins recorded yet.");
      const groups = new Map<string, string[]>();
      for (const r of rows) {
        if (!r.plugins) continue;
        const k = instances.find((i) => i.id === r.instance_id)?.name ?? aiById(r.ai)?.short ?? r.ai;
        groups.set(k, [...(groups.get(k) ?? []), `${r.plugins.name} (${r.plugins.slug}, ${r.source === "connector" ? "reported by the AI" : "installed via PlugBarn"})`]);
      }
      return text([...groups].map(([k, v]) => `${k}:\n${v.map((x) => `- ${x}`).join("\n")}`).join("\n\n"));
    }
    case "my_set": {
      const [{ set }, con, all] = await Promise.all([prefsOf(c.userId), connectionOf(c), getPlugins()]);
      const plugins = set.map((s) => all.find((p) => p.slug === s)).filter((p) => !!p);
      return text(queueText(plugins, aiOk(con?.ai) ? con.ai : undefined, `${SITE_URL}/set?p=${set.join(",")}`));
    }
    case "add_to_set":
    case "remove_from_set": {
      if (!slugOk(args.slug)) return text("Give a plugin slug from search_plugins.", true);
      const p = await getPlugin(args.slug);
      if (!p) return text(`No plugin "${args.slug}" on PlugBarn.`, true);
      const { set } = await prefsOf(c.userId);
      const next = name === "add_to_set" ? [...new Set([...set, p.slug])] : set.filter((s) => s !== p.slug);
      if (next.length > SET_MAX) return text(`The PlugBarn list holds up to ${SET_MAX} plugins.`, true);
      await db().from("user_prefs").upsert({ user_id: c.userId, set_slugs: next, updated_at: new Date().toISOString() });
      return text(`${name === "add_to_set" ? "Added" : "Removed"} ${p.name}. The PlugBarn list has ${next.length}: ${SITE_URL}/set?p=${next.join(",")}`);
    }
    case "report_installed": {
      const servers = Array.isArray(args.servers) ? args.servers.slice(0, 100).map((s) => String(s).slice(0, 300)) : [];
      if (!servers.length) return text("Send the list of installed servers.", true);
      const con = await connectionOf(c);
      if (!con) return text("This app isn't linked to a PlugBarn AI. Reconnect it from plugbarn.com.", true);
      if (!aiOk(con.ai)) return text("This app isn't linked to one of the user's AIs, so PlugBarn can't save its tools. To link it: disconnect it on plugbarn.com/settings, connect again and pick the AI.", true);
      const all = await getPlugins();
      const found = new Map<string, Plugin>();
      const unknown: string[] = [];
      for (const s of servers) {
        const p = matchReported(all, s);
        if (p) found.set(p.slug, p);
        else unknown.push(s);
      }
      if (found.size) {
        const { data: ids } = await db().from("plugins").select("id, slug").in("slug", [...found.keys()]);
        const at = new Date().toISOString();
        await db().from("user_installs").upsert((ids ?? []).map((r) => ({ user_id: c.userId, plugin_id: r.id, ai: con.ai, instance_id: con.instance_id, source: "connector", at })));
      }
      // the full list replaces the last one: connectors this AI no longer has lose their mark
      // shortcut: the table key is (user, plugin, ai), so two AIs of one kind share a row; put instance_id in the key when people run several
      const { data: had } = await db().from("user_installs").select("plugin_id, instance_id, plugins(slug)").eq("user_id", c.userId).eq("ai", con.ai).eq("source", "connector");
      const rows = ((had ?? []) as unknown as { plugin_id: string; instance_id: string | null; plugins: { slug: string } | null }[]).map((r) => ({ ...r, slug: r.plugins?.slug }));
      const gone = goneIds(rows, new Set(found.keys()), con.instance_id ?? null);
      if (gone.length) await db().from("user_installs").delete().eq("user_id", c.userId).eq("ai", con.ai).eq("source", "connector").in("plugin_id", gone);
      // installed: off the PlugBarn list (the Connect queue)
      // shortcut: the list has no AI per item, so any AI reporting it clears it for all; store the AI per item if people queue one connector for two AIs
      const { set } = await prefsOf(c.userId);
      const done = set.filter((s) => found.has(s));
      if (done.length) await db().from("user_prefs").update({ set_slugs: set.filter((s) => !found.has(s)), updated_at: new Date().toISOString() }).eq("user_id", c.userId);
      return text(
        `Saved ${found.size} to the user's PlugBarn account${found.size ? `: ${[...found.values()].map((p) => p.name).join(", ")}` : ""}.` +
          (done.length ? `\nDone and off the user's PlugBarn list: ${done.map((s) => found.get(s)!.name).join(", ")}.` : "") +
          (unknown.length ? `\nNot in the PlugBarn catalog: ${unknown.join(", ")}.` : ""),
      );
    }
  }
  return text(`Unknown tool ${name}.`, true);
}
