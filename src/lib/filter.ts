import type { AiId, Plugin, Stats } from "./types.ts";
import { AIS } from "./ais.ts";

export type Kind = "mcp" | "skill" | "prompt";

/** "9 of 11 people" — only from 3 votes up, so one stray vote never reads as a verdict. */
export const workedLabel = (s?: { worked?: number; failed?: number }) => {
  const n = (s?.worked ?? 0) + (s?.failed ?? 0);
  return n >= 3 ? `${s!.worked} of ${n} people` : "";
};
export type Filters = { q?: string; niche?: string; task?: string; ai?: AiId; price?: "free" | "paid"; kind?: Kind; /** only listings from the brand itself or PlugBarn */ official?: boolean };

/** Free to use: free listing and the service is free or has a free plan. Unknown service price is neither. */
export const isFreeToUse = (p: Plugin) => p.price === 0 && (p.cost?.model === "free" || p.cost?.model === "free-plan");
export const costsMoney = (p: Plugin) => p.price > 0 || ["paid", "trial", "usage"].includes(p.cost?.model ?? "");

/** Sitemap only lists strong pages (ours, hand-written use cases, or real adoption), so a new domain isn't judged on thin ones. */
export const inSitemap = (p: Plugin) =>
  // GitHub skill packs wait until each has its own text
  !p.pack && (/plugbarn/i.test(p.maker) || p.useCases.length >= 2 || (p.metrics?.stars ?? 0) >= 100 || (p.metrics?.downloads ?? 0) >= 1000);

/** Listed for Claude only (scripts/claude-directory.mjs): its server lets in Claude, so people add it from Claude's directory. */
export const claudeOnly = (p: Plugin) => !!p.remote && p.ais.length === 1 && p.ais[0] === "claude";

export const kindOf = (p: Plugin): Kind => (p.type === "skill" || p.type === "prompt" ? p.type : "mcp");
export type Sort = "trending" | "top" | "new";

const KIND_WORDS: Record<Kind, string> = { mcp: "connector plugin mcp server", skill: "skill", prompt: "prompt" };
const words = (q?: string) => q?.toLowerCase().split(/\s+/).filter(Boolean) ?? [];
const haystack = (p: Plugin) =>
  [p.name, p.maker, p.tagline, p.description, KIND_WORDS[kindOf(p)], ...p.tasks, ...p.niches, ...p.ais.map((a) => AIS.find((x) => x.id === a)?.label ?? a)]
    .join(" ")
    .toLowerCase();

/** Every word of the query must appear somewhere, in any order ("invoices chatgpt" works). */
export function filterPlugins(list: Plugin[], f: Filters): Plugin[] {
  const q = words(f.q);
  return list.filter(
    (p) =>
      (!f.niche || p.niches.includes(f.niche)) &&
      (!f.kind || kindOf(p) === f.kind) &&
      (!f.official || p.official) &&
      (!f.task || p.tasks.includes(f.task)) &&
      (!f.ai || p.ais.includes(f.ai)) &&
      (!f.price || (f.price === "free" ? isFreeToUse(p) : costsMoney(p))) &&
      (!q.length || ((h) => q.every((w) => h.includes(w)))(haystack(p))),
  );
}

/** With a query, name hits rise to the top; otherwise the given order stays (stable sort). */
export function rankBySearch(list: Plugin[], q?: string): Plugin[] {
  const ws = words(q);
  if (!ws.length) return list;
  const score = (p: Plugin) => {
    const name = p.name.toLowerCase(), line = [p.tagline, ...p.tasks].join(" ").toLowerCase();
    return ws.reduce((s, w) => s + (name.startsWith(w) ? 4 : name.includes(w) ? 3 : line.includes(w) ? 1 : 0), 0);
  };
  return [...list].sort((a, b) => score(b) - score(a));
}

const isFeatured = (p: Plugin, now: number) => !!p.featuredUntil && Date.parse(p.featuredUntil) > now;

// Hand-written listings (real use cases, known price) beat bulk registry ones until real installs decide.
// Beginner-first: well-known small-business apps, then browser-ready Business/Marketing/Sales tools.
export const STARTERS = ["stripe", "canva", "paypal", "square", "hubspot", "mailchimp", "klaviyo", "notion", "calendly", "airtable", "asana", "wix", "monday", "zapier"];
const BIZ = ["business", "marketing", "sales"];
const known = (p: Plugin) =>
  Number(p.useCases.length > 0) + Number(!!p.cost) + Number(p.official) +
  (STARTERS.includes(p.slug) ? 3 : 0) + Number(!!p.remote && p.niches.some((n) => BIZ.includes(n)));

/** Featured first (paid slot), then by the chosen sort; name breaks ties so the order is stable. */
// "Top": real installs, then checked listings, then GitHub stars
const stars = (p: Plugin) => p.metrics?.stars ?? 0;
export function sortPlugins(list: Plugin[], sort: Sort, stats: Stats, now = Date.now()): Plugin[] {
  const score = (p: Plugin) =>
    sort === "new" ? Date.parse(p.createdAt) : sort === "top" ? stats[p.slug]?.total ?? 0 : stats[p.slug]?.last30 ?? 0;
  const out = [...list].sort(
    (a, b) =>
      Number(isFeatured(b, now)) - Number(isFeatured(a, now)) || score(b) - score(a) || known(b) - known(a) || (sort === "top" ? stars(b) - stars(a) : 0) || a.name.localeCompare(b.name),
  );
  if (sort === "new") return out;
  // skills rank by GitHub stars (Zorian, 2026-12-11): reorder them inside the slots they already hold
  const slots = out.flatMap((p, i) => (p.type === "skill" ? [i] : []));
  const skills = slots.map((i) => out[i]).sort((a, b) => Number(isFeatured(b, now)) - Number(isFeatured(a, now)) || stars(b) - stars(a) || a.name.localeCompare(b.name));
  slots.forEach((i, j) => (out[i] = skills[j]));
  return out;
}

/** With no kind chosen, 1,986 connectors would bury every skill and prompt: weave the kinds 60/30/10,
 *  each keeping its own order. Featured stay first. */
const SHARE: Record<Kind, number> = { mcp: 0.6, skill: 0.3, prompt: 0.1 };
export function mixKinds(list: Plugin[], now = Date.now()): Plugin[] {
  const seen: Record<string, number> = {};
  const key = (p: Plugin) => (isFeatured(p, now) ? -1 : (seen[kindOf(p)] = (seen[kindOf(p)] ?? 0) + 1) / SHARE[kindOf(p)]);
  return list.map((p) => [key(p), p] as const).sort((a, b) => a[0] - b[0]).map(([, p]) => p);
}

/** Spec: no fake numbers; show installs only from 10 up. */
export const installLabel = (n = 0) => (n >= 10 ? `${n >= 1000 ? (n / 1000).toFixed(1) + "k" : n} installs` : null);

// Until real install numbers exist, the "Most popular" shelf leads with these well-known services.
const POPULAR = ["stripe", "github", "notion", "figma", "slack", "canva", "zapier", "hubspot", "supabase", "linear"];
// Our editors' picks fill the "Recommended" shelf after paid (Sponsored) listings.
const PICKS = ["invoice-chaser", "quote-builder", "review-replier", "context7", "playwright", "tally"];

/** Shelves under the search box: paid listings first in Recommended, real installs first in Most popular. */
export function shelves(list: Plugin[], stats: Stats, now = Date.now()) {
  const by = (slugs: string[]) => slugs.map((s) => list.find((p) => p.slug === s)).filter((p): p is Plugin => !!p);
  const paid = list.filter((p) => isFeatured(p, now)).sort((a, b) => Date.parse(b.featuredUntil!) - Date.parse(a.featuredUntil!));
  const recommended = [...new Set([...paid, ...by(PICKS)])].slice(0, 3);
  // from 10 installs, like the card label: a few test installs must not lead the shelf
  const installed = list.filter((p) => (stats[p.slug]?.total ?? 0) >= 10).sort((a, b) => stats[b.slug].total - stats[a.slug].total);
  const popular = [...new Set([...installed, ...by(POPULAR), ...list])].filter((p) => !recommended.includes(p)).slice(0, 3);
  return { recommended, popular };
}

export type Sug = { label: string; hint: string; href: string; task?: string };
const KIND_HINT: Record<Kind, string> = { mcp: "Connector", skill: "Skill", prompt: "Prompt" };

/** Search-box suggestions: niches, then tasks, then listings (official first). */
export function suggestItems(list: Plugin[]): Sug[] {
  const tasks = [...new Set(list.flatMap((p) => p.tasks))].sort();
  const niches = [...new Set(list.flatMap((p) => p.niches))].sort();
  const ps = [...list].sort((a, b) => Number(b.official) - Number(a.official) || a.name.localeCompare(b.name));
  return [
    ...niches.map((n) => ({ label: n[0].toUpperCase() + n.slice(1), hint: "Niche", href: `/niche/${n}` })),
    ...tasks.map((t) => ({ label: t, hint: "Task", href: `/?task=${encodeURIComponent(t)}#browse`, task: t })),
    ...ps.map((p) => ({ label: p.name, hint: KIND_HINT[kindOf(p)], href: `/plugins/${p.slug}` })),
  ];
}

/** Edit distance where swapping two neighbouring letters counts as one typo. */
function dist(a: string, b: string) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => Array.from({ length: b.length + 1 }, (_, j) => (i ? (j ? 0 : i) : j)));
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++) {
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
  return d[a.length][b.length];
}

/** Best matches for what's typed so far; forgives a typo or two in longer words ("stirpe" finds Stripe). */
export function suggest(items: Sug[], q: string, n = 7): Sug[] {
  const w = q.trim().toLowerCase();
  if (w.length < 2) return [];
  const typos = w.length >= 7 ? 2 : w.length >= 4 ? 1 : 0;
  const score = (s: Sug) => {
    const l = s.label.toLowerCase();
    if (l.startsWith(w)) return 4;
    if (l.split(/[\s\-.]+/).some((x) => x.startsWith(w))) return 3;
    if (l.includes(w)) return 2;
    return typos && l.split(/[\s\-.]+/).some((x) => dist(w, x.slice(0, w.length)) <= typos) ? 1 : 0;
  };
  return items.map((s, i) => [score(s), i, s] as const).filter(([sc]) => sc > 0).sort((a, b) => b[0] - a[0] || a[1] - b[1]).slice(0, n).map(([, , s]) => s);
}

const STOP = new Set(["the", "and", "for", "with", "from", "that", "this", "into", "your", "my", "our", "to", "of", "a", "an", "in", "on", "me", "i", "want", "need", "some", "find", "tool", "tools", "plugin", "plugins", "something"]);

/** Popularity for ranking only (never shown): real installs, and well-known services until installs exist. */
const popularity = (p: Plugin, stats: Stats) =>
  (POPULAR.includes(p.slug) ? 3 : 0) +
  Math.min(3, Math.log10((stats[p.slug]?.total ?? 0) + 1) * 1.5) +
  // GitHub stars and weekly downloads: 1k ≈ +1, 1M ≈ +2.5 (capped)
  Math.min(2.5, Math.log10((p.metrics?.stars ?? 0) + 1) / 2.4) +
  Math.min(2.5, Math.log10((p.metrics?.downloads ?? 0) + 1) / 2.4);

/** For AIs' longer phrasing: any word may match; matched words, all-word hits, name hits and popularity rank. */
export function searchLoose(list: Plugin[], q: string, stats: Stats = {}): Plugin[] {
  const ws = [...new Set(words(q).map((w) => w.replace(/[^\p{L}\p{N}-]/gu, "")).filter((w) => w.length > 1 && !STOP.has(w)))];
  if (!ws.length) return [];
  // crude stem so "invoices"/"invoicing" also hit "invoice"
  const stems = ws.map((w) => (w.length > 4 ? w.replace(/(ing|(?<!s)s)$/, "") : w));
  // whole words, plus up to 3 letters of ending ("invoices", "postgresql"), so "post" doesn't hit "postgres"
  const res = stems.map((w) => new RegExp(`(^|[^\\p{L}\\p{N}])${w}\\p{L}{0,3}($|[^\\p{L}\\p{N}])`, "u"));
  const scored = list.map((p) => {
    const h = haystack(p), name = p.name.toLowerCase();
    const found = res.map((r) => r.test(h));
    const score = res.reduce((s, r, i) => s + (r.test(name) ? 3 : 0) + (found[i] ? 2 : 0), 0);
    const hit = found.filter(Boolean).length;
    // popularity only lifts real matches (half the words or more), so a famous name can't ride on one word
    // the exact name ("github" → GitHub) beats listings that only mention it
    const bonus = (hit === stems.length ? 2 : 0) + (hit * 2 >= stems.length ? popularity(p, stats) : 0) + (name === q.trim().toLowerCase() ? 20 : 0);
    return { p, score: score && score + bonus };
  });
  // ties: official / hand-written listings first
  return scored.filter((x) => x.score > 0).sort((a, b) => b.score - a.score || known(b.p) - known(a.p)).map((x) => x.p);
}

/** 5680 → "5.7k" */
export const short = (n: number) => (n >= 1e6 ? `${(n / 1e6).toFixed(1).replace(/\.0$/, "")}M` : n >= 1e3 ? `${(n / 1e3).toFixed(1).replace(/\.0$/, "")}k` : String(n));

/** Only what cards, filters and search use: the home page sent the whole catalog (FAQ, install commands, Guard data), 3 MB.
 *  Keys are left out rather than set to undefined, which would still be sent. */
export const listView = (p: Plugin): Plugin => {
  const v = {
    slug: p.slug, name: p.name, maker: p.maker, tagline: p.tagline, type: p.type, niches: p.niches, tasks: p.tasks, ais: p.ais,
    official: p.official, useCases: p.useCases, price: p.price, faq: [], homepage: "",
    // search only needs the words; the registry boilerplate repeats on ~900 listings
    description: p.description.replace(/^A community MCP server by \S+ on GitHub, listed in the official MCP Registry\. /, "").slice(0, 200),
    checkedAt: p.checkedAt.slice(0, 10), createdAt: p.createdAt.slice(0, 10),
  } as Plugin;
  if (p.remote) v.remote = { url: "", transport: p.remote.transport };
  if (p.cost) v.cost = p.cost;
  if (p.logo) v.logo = p.logo;
  if (p.featuredUntil) v.featuredUntil = p.featuredUntil;
  if (p.metrics?.stars || p.metrics?.downloads) v.metrics = { stars: p.metrics.stars, downloads: p.metrics.downloads, downloadsFrom: p.metrics.downloadsFrom, at: "" };
  if (p.guard?.status === "ok" && p.guard.version) v.guard = { registry: p.guard.registry, pkg: "", status: "ok", version: p.guard.version, at: "" };
  return v;
};

/** What a catalog page ships in its HTML: the first page of cards as Browse sorts them with no filter, plus the shelves.
 *  The rest comes from /api/catalog in the browser (useCatalog). */
/** An official connector is the brand's own service: a repo's GitHub stars say nothing about it. */
export const showStars = (p: Plugin) => !!p.metrics?.stars && !(p.official && kindOf(p) === "mcp");

export function browseSeed(all: Plugin[], stats: Stats, niche?: string, n = 24): Plugin[] {
  // the catalog opens on everything: the server HTML shows the same cards, so nothing jumps after load
  const base = filterPlugins(all, { niche });
  const first = mixKinds(sortPlugins(base, "trending", stats)).slice(0, n);
  const { recommended, popular } = shelves(base, stats);
  return [...new Set([...first, ...recommended, ...popular])].map(listView);
}
