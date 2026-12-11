import "server-only";
import { readdirSync } from "node:fs";
import { join } from "node:path";
import { cache } from "react";
import { PLUGINS } from "@/data/plugins";
import { allRows, db, fromRow, hasDb, type Row } from "./db";
import { fresh } from "./fresh";
import { isListable } from "./install";
import { MERGED } from "./merged";
import type { Plugin, Stats } from "./types";

// One catalog read per process per minute: the build renders ~2000 pages in ~20 workers, and re-reading 2000 rows
// for every page made Supabase return cut-off bodies. Pages revalidate hourly anyway, so a minute old is fine.
// The catalog read takes ~5 s; serve the last copy and refresh it in the background once a minute old (lib/fresh.ts).
const catalog = fresh(() => allRows<Row>((a, b) => db().from("plugins").select("*").eq("status", "approved").is("claim_of", null).order("slug").range(a, b)));
/** Admin changes call this so an approved listing shows up at once. */
export const forgetCatalog = () => catalog.forget();
const readPlugins = () => catalog.get();

// PlugBarn's own skills and prompts wear the designer's avatars (PlugBarn/design/skill-avatars/make.mts → public/skills);
// only slugs with a file, so a new listing without one keeps the niche icon instead of a broken image
const OWN = new Set((() => { try { return readdirSync(join(process.cwd(), "public/skills")); } catch { return []; } })());
const ownLogo = (p: Plugin): Plugin => (p.maker === "PlugBarn" && !p.logo && OWN.has(`${p.slug}.svg`) ? { ...p, logo: `/skills/${p.slug}.svg` } : p);

// A row with nothing to install, copy or buy can't render; keep it out of the public site.
export const getPlugins = cache(async (): Promise<Plugin[]> => (hasDb() ? (await readPlugins()).map(fromRow) : PLUGINS).filter((p) => isListable(p) && !MERGED[p.slug]).map(ownLogo));


export const getPlugin = async (slug: string) => (await getPlugins()).find((p) => p.slug === slug);

// stats feed /api/aiprofile on every /my visit too; a minute old is fine for sorting
const statsCache = fresh(() => readStats());
export const getStats = cache(async (): Promise<Stats> => (hasDb() ? statsCache.get() : {}));

async function readStats(): Promise<Stats> {
  const [{ data: stats }, { data: votes }, ids] = await Promise.all([
    db().from("plugin_stats").select("*"),
    db().from("plugin_votes").select("*"),
    readPlugins(),
  ]);
  const slugOf = new Map(ids.map((r) => [r.id, r.slug]));
  const out: Stats = {};
  // a merged duplicate's installs count for the listing it now points at
  for (const s of stats ?? []) {
    const k = slugOf.get(s.plugin_id);
    if (!k) continue;
    const to = MERGED[k] ?? k, o = out[to];
    out[to] = { ...o, total: (o?.total ?? 0) + s.total, last30: (o?.last30 ?? 0) + s.last30 };
  }
  // votes view is missing until migration 0003 runs; then data is null and nothing breaks
  for (const v of votes ?? []) {
    const raw = slugOf.get(v.plugin_id), k = raw && (MERGED[raw] ?? raw);
    if (k) out[k] = { ...(out[k] ?? { total: 0, last30: 0 }), worked: (out[k]?.worked ?? 0) + v.worked, failed: (out[k]?.failed ?? 0) + v.failed };
  }
  return out;
}
