import { AIS, NICHES, aiById } from "./ais.ts";
import type { AiId } from "./types.ts";

/** One of your own AIs: "Work Claude", "Claude 2". Several per kind are fine. */
export type Instance = { id: string; ai: AiId; name: string; uses?: string[] };
/** What you said this AI is for: catalog niches only. */
export const cleanUses = (u: unknown) => (Array.isArray(u) ? [...new Set(u.filter((x): x is string => (NICHES as readonly string[]).includes(x)))] : []);
export const MAX_INSTANCES = 12;

const isAi = (a: unknown): a is AiId => AIS.some((x) => x.id === a);
export const cleanName = (s: unknown) => String(s ?? "").replace(/[<>]/g, "").replace(/\s+/g, " ").trim().slice(0, 40);

/** "Claude", then "Claude 2", "Claude 3"… */
export function nextName(list: Instance[], ai: AiId) {
  const base = aiById(ai)!.short;
  const taken = new Set(list.map((i) => i.name));
  if (!taken.has(base)) return base;
  for (let n = 2; ; n++) if (!taken.has(`${base} ${n}`)) return `${base} ${n}`;
}

/** Anything stored or sent becomes a valid list; old saves were plain AI ids. */
export function parseInstances(raw: unknown): Instance[] {
  const out: Instance[] = [];
  for (const x of Array.isArray(raw) ? raw : []) {
    if (out.length >= MAX_INSTANCES) break;
    if (isAi(x)) out.push({ id: `legacy-${x}-${out.length}`, ai: x, name: nextName(out, x) });
    else if (x && typeof x === "object" && isAi((x as Instance).ai) && /^[\w-]{1,64}$/.test(String((x as Instance).id)) && !out.some((o) => o.id === (x as Instance).id))
    {
      const uses = cleanUses((x as Instance).uses);
      out.push({ id: String((x as Instance).id), ai: (x as Instance).ai, name: cleanName((x as Instance).name) || nextName(out, (x as Instance).ai), ...(uses.length ? { uses } : {}) });
    }
  }
  return out;
}

/** Best guess of which AI an app is, from the name/site it registered with. */
export function guessAi(name: string, uri = ""): AiId | undefined {
  const s = `${name} ${uri}`.toLowerCase();
  if (/claude[\s-]?code/.test(s)) return "claude-code";
  if (/claude|anthropic/.test(s)) return "claude";
  if (/chatgpt|openai/.test(s)) return "chatgpt";
  if (/cursor|grok/.test(s)) return "grok-build";
  if (/vs ?code|copilot|visual studio/.test(s)) return "vscode";
  if (/gemini/.test(s)) return "gemini-cli";
  if (/codex/.test(s)) return "codex";
}

/** Confirmed rows a new full report no longer lists. Nothing matched means a bad report, not an empty AI: keep everything. */
export function goneIds(had: { plugin_id: string; slug?: string; instance_id: string | null }[], found: Set<string>, instance: string | null): string[] {
  if (!found.size) return [];
  return had.filter((r) => (r.instance_id ?? null) === instance && !found.has(r.slug ?? "")).map((r) => r.plugin_id);
}

/** "Claude Code (sparkle)" → "Claude Code". The name is chosen by the app, so it is only a label, never proof. */
export const cleanClient = (n = "") => n.replace(/\s*\((?:sparkle|plugbarn)[^)]*\)\s*$/i, "").replace(/[<>"“”]/g, "").replace(/\s+/g, " ").trim().slice(0, 60) || "An app";

const LOCAL_AIS: AiId[] = ["claude-code", "gemini-cli", "codex", "vscode", "grok-build"];
// shortcut: web callbacks from the AIs' docs (only Claude Code's loopback is seen in our DB so far); confirm each with one real connect. An unlisted app gets the warning, which is safe.
const WEB: Partial<Record<AiId, RegExp>> = {
  claude: /^https:\/\/(claude\.ai|claude\.com)\/api\/mcp\/auth_callback$/,
  chatgpt: /^https:\/\/(chatgpt\.com|chat\.openai\.com)\/connector_platform_oauth_redirect$/,
};
const SCHEMES: Partial<Record<AiId, string[]>> = { "grok-build": ["cursor:"], vscode: ["vscode:", "vscode-insiders:"] };

/** Where Allow sends you, and whether that address fits the AI the app claims to be. Decided from the address, never the name. */
export function returnTo(uri: string, kind?: AiId): { fits: boolean; local: boolean; where: string } {
  let u: URL;
  try {
    u = new URL(uri);
  } catch {
    return { fits: false, local: false, where: uri.slice(0, 80) };
  }
  if (u.protocol === "http:" && /^(localhost|127\.0\.0\.1|\[::1\])$/.test(u.hostname)) return { fits: !!kind && LOCAL_AIS.includes(kind), local: true, where: u.host };
  if (u.protocol === "http:" || u.protocol === "https:") return { fits: !!kind && !!WEB[kind]?.test(`${u.origin}${u.pathname}`), local: false, where: u.hostname };
  return { fits: !!kind && !!SCHEMES[kind]?.includes(u.protocol), local: true, where: u.protocol };
}
