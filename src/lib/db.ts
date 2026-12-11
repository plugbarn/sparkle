import { createClient } from "@supabase/supabase-js";
import type { Plugin } from "./types.ts";

/** Shortcut (spec): with no Supabase env the site runs on data/plugins.ts and submissions are closed. */
export const hasDb = () => !!(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY);

/** Service-role client: server code only (every importer is a server file). */
export const db = () =>
  createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
    auth: { persistSession: false },
  });

export type Row = Record<string, any>;

export const toRow = (p: Plugin, status = "approved"): Row => ({
  slug: p.slug,
  name: p.name,
  maker: p.maker,
  tagline: p.tagline,
  description: p.description,
  type: p.type,
  niches: p.niches,
  tasks: p.tasks,
  ais: p.ais,
  transport: p.remote ? "remote" : p.local ? "local" : null,
  official: p.official,
  install: { remote: p.remote, local: p.local, requirements: p.requirements, content: p.content, cost: p.cost, pack: p.pack },
  use_cases: p.useCases,
  faq: p.faq,
  homepage: p.homepage,
  repo: p.repo ?? null,
  affiliate_url: p.affiliateUrl ?? null,
  price: p.price,
  checkout_url: p.checkoutUrl ?? null,
  featured_until: p.featuredUntil ?? null,
  status,
  checked_at: p.checkedAt,
  created_at: p.createdAt,
});

export const fromRow = (r: Row): Plugin => ({
  slug: r.slug,
  name: r.name,
  maker: r.maker,
  tagline: r.tagline,
  description: r.description,
  type: r.type,
  niches: r.niches ?? [],
  tasks: r.tasks ?? [],
  ais: r.ais ?? [],
  official: r.official,
  remote: r.install?.remote ?? undefined,
  local: r.install?.local ?? undefined,
  content: r.install?.content ?? undefined,
  requirements: r.install?.requirements ?? undefined,
  cost: r.install?.cost ?? undefined,
  useCases: r.use_cases ?? [],
  faq: r.faq ?? [],
  homepage: r.homepage ?? "",
  repo: r.repo ?? undefined,
  metrics: r.metrics ?? undefined,
  logo: r.install?.logo ?? undefined,
  pack: r.install?.pack ?? undefined,
  affiliateUrl: r.affiliate_url ?? undefined,
  price: Number(r.price ?? 0),
  checkoutUrl: r.checkout_url ?? undefined,
  featuredUntil: r.featured_until ?? undefined,
  checkedAt: r.checked_at ?? r.created_at,
  createdAt: r.created_at,
  guard: r.guard ?? undefined,
});

/** Supabase returns at most 1,000 rows per request; read every page. Pages are small because whole-catalog bodies
 *  (with skill texts) came back cut off during the build, from ~20 workers at once. */
export async function allRows<T>(page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>): Promise<T[]> {
  const SIZE = 250;
  const rows: T[] = [];
  for (let from = 0; ; from += SIZE) {
    let res = await page(from, from + SIZE - 1);
    for (let i = 0; res.error && i < 5; i++) {
      await new Promise((r) => setTimeout(r, 400 * (i + 1) + Math.random() * 400));
      res = await page(from, from + SIZE - 1);
    }
    const { data, error } = res;
    if (error) throw new Error(`plugins: ${error.message.slice(0, 200)}`);
    rows.push(...(data ?? []));
    if (!data || data.length < SIZE) return rows;
  }
}
